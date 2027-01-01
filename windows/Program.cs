// EPIC PDF — Windows shell.
// Hosts the editor (web\) in WebView2 (built into Windows 10/11) and adds Save dialogs,
// PDF page import (Windows.Data.Pdf), PDF export and printing, and the installed-font list.

using System.Diagnostics;
using System.Drawing.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Windows.Data.Pdf;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

namespace EpicPDF;

static class Program
{
    [STAThread]
    static void Main(string[] args)
    {
        ApplicationConfiguration.Initialize();
        // EpicPDF.exe --script file.js [--out folder] [key=value ...]: run a script with no window
        if (args.Length >= 2 && args[0] == "--script")
        {
            AttachConsole(-1);
            var script = Path.GetFullPath(args[1]);
            var outDir = Path.Combine(Path.GetDirectoryName(script) ?? ".", "out");
            var kv = new Dictionary<string, string>();
            for (var i = 2; i < args.Length; i++)
            {
                if (args[i] == "--out" && i + 1 < args.Length) { outDir = Path.GetFullPath(args[++i]); continue; }
                var eq = args[i].IndexOf('=');
                if (eq > 0) kv[args[i][..eq]] = args[i][(eq + 1)..];
            }
            Application.Run(new MainForm(Array.Empty<string>()) { ScriptFile = script, ScriptOut = outDir, ScriptArgs = kv });
            return;
        }
        Application.Run(new MainForm(args));
    }

    [System.Runtime.InteropServices.DllImport("kernel32.dll")]
    static extern bool AttachConsole(int processId);
}

sealed class MainForm : Form
{
    readonly WebView2 web = new() { Dock = DockStyle.Fill };
    public CoreWebView2 Page => web.CoreWebView2;
    readonly string[] startFiles;
    CoreWebView2Environment env;
    SearchForm searchForm;
    // script mode
    public string ScriptFile;                       // set = run this script with no window, then quit
    public string ScriptOut = Path.GetTempPath();   // the one folder a script may write into
    public Dictionary<string, string> ScriptArgs = new();
    string scriptData;                              // throw-away profile for a no-window run
    bool Headless => ScriptFile != null;

    public MainForm(string[] args)
    {
        startFiles = args;
        Text = "EPIC PDF";
        Width = 1440; Height = 900; MinimumSize = new Size(980, 620);
        StartPosition = FormStartPosition.CenterScreen;
        try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        // the window opens in the editor's own night colour, not white, until the editor has drawn
        BackColor = Color.FromArgb(18, 12, 20);
        try { web.DefaultBackgroundColor = BackColor; } catch { }
        Controls.Add(web);
        Load += async (_, _) => await Start();
    }

    async Task Start()
    {
        try
        {
            var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EpicPDF");
            scriptRun = Headless;
            if (Headless)
            {
                // nobody sees the window, and nothing of the owner's saved designs or settings is read or changed
                data = scriptData = Path.Combine(Path.GetTempPath(), "EpicPDF-script-" + Guid.NewGuid().ToString("N"));
                ShowInTaskbar = false; Opacity = 0; StartPosition = FormStartPosition.Manual; Location = new Point(-32000, -32000);
                var limit = new System.Windows.Forms.Timer { Interval = 600000 };
                limit.Tick += (_, _) => FinishScript(2, "SCRIPT FAILED: still running after 10 minutes");
                limit.Start();
            }
            var opts = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
            env = await CoreWebView2Environment.CreateAsync(null, data, opts);
            await web.EnsureCoreWebView2Async(env);
        }
        catch (Exception ex) when (ex is not WebView2RuntimeNotFoundException)
        {
            if (Headless) { FinishScript(2, "SCRIPT FAILED: the editor could not start: " + ex.Message); return; }
            MessageBox.Show("EPIC PDF could not start its editor.\n\n" + ex.Message + "\n\nClose every EPIC PDF window and open it again. If that does not help, restart the PC.",
                "EPIC PDF", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
            return;
        }
        catch (WebView2RuntimeNotFoundException)
        {
            if (Headless) { FinishScript(2, "SCRIPT FAILED: the WebView2 Runtime is not installed"); return; }
            MessageBox.Show("EPIC PDF needs the WebView2 Runtime (already on most Windows 10/11 PCs).\n\nGet it free from the Windows download site by searching \"WebView2 Runtime\", then open EPIC PDF again.",
                "EPIC PDF", MessageBoxButtons.OK, MessageBoxIcon.Information);
            Close();
            return;
        }
        var core = web.CoreWebView2;
        // the editor is told when Windows' light/dark setting changes; it follows only if the person asked it to (2.6).
        // A static event: unhooked again when the window closes.
        Microsoft.Win32.SystemEvents.UserPreferenceChanged += OnSystemPrefs;
        FormClosed += (_, _) => Microsoft.Win32.SystemEvents.UserPreferenceChanged -= OnSystemPrefs;
        var root = Path.Combine(AppContext.BaseDirectory, "web");
        core.SetVirtualHostNameToFolderMapping("app.epicpdf", root, CoreWebView2HostResourceAccessKind.Allow);
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDefaultContextMenusEnabled = true;
        core.WebMessageReceived += OnMessage;
        core.DocumentTitleChanged += (_, _) => Text = core.DocumentTitle;
        // a slideshow (or anything) asking for full screen takes the whole monitor, not just the window's inside
        core.ContainsFullScreenElementChanged += (_, _) => SetFullScreen(core.ContainsFullScreenElement);
        var first = true;
        core.NavigationCompleted += async (_, _) =>
        {
            if (!first) return;
            first = false;
            if (!Headless) Chose(startFiles.Where(File.Exists));    // opened with EPIC PDF: the person chose these files
            foreach (var f in startFiles) OpenInEditor(f);
            if (Headless)
            {
                string src;
                try { src = await File.ReadAllTextAsync(ScriptFile); }
                catch { FinishScript(1, "SCRIPT FAILED: could not read " + ScriptFile); return; }
                await RunScriptText(src, Path.GetFileName(ScriptFile), false);
            }
        };
        // A script run is a test and skips the first-start agreement. A copy put in by Setup has the agreement
        // accepted there already (Setup notes the version under HKCU\Software\EPIC PDF).
        var pre = Headless ? "window.EPIC_TEST = true;" : "";
        try
        {
            using var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\EPIC PDF");
            if (k?.GetValue("TermsVersion") is int tv) pre += "window.EPIC_TERMS_OK = " + tv + ";";
        }
        catch { }
        if (pre.Length > 0) await core.AddScriptToExecuteOnDocumentCreatedAsync(pre);
        core.Navigate("https://app.epicpdf/index.html");
    }

    async void OpenInEditor(string path)
    {
        try
        {
            var b64 = Convert.ToBase64String(await File.ReadAllBytesAsync(path));
            await web.CoreWebView2.ExecuteScriptAsync($"EpicOpenFile({JsonSerializer.Serialize(Path.GetFileName(path))}, '{b64}', {JsonSerializer.Serialize(path)})");
        }
        catch { }
    }

    async void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        var msg = JsonNode.Parse(e.WebMessageAsJson)!.AsObject();
        var id = msg["id"]?.GetValue<int>() ?? 0;
        var cmd = msg["cmd"]?.GetValue<string>() ?? "";
        var a = msg["args"]?.AsObject() ?? new JsonObject();
        lastHeard = DateTime.UtcNow;
        if (cmd == "scriptDone") { ScriptDone(a); return; }
        if (cmd == "quitAnswer") { if (Num(a, "ask", 0) == quitAsk) quitAnswer?.TrySetResult(a); return; }
        JsonObject reply;
        callsRunning++;
        try { reply = new JsonObject { ["id"] = id, ["ok"] = true, ["data"] = await RunCommand(cmd, a) }; }
        catch (Exception ex) { reply = new JsonObject { ["id"] = id, ["ok"] = false, ["error"] = ex.Message }; }
        finally { callsRunning--; lastHeard = DateTime.UtcNow; }
        try { web.CoreWebView2?.PostWebMessageAsJson(reply.ToJsonString()); } catch (Exception) when (IsDisposed || Disposing) { }
    }

    // ---- script mode ----
    // A script is the body of an async function. The shell runs the text itself, between begin() and end()
    // (the page's own rules forbid turning text into code), and the page posts back what happened.
    async Task RunScriptText(string src, string name, bool report)
    {
        var js = "(async () => { await document.fonts.ready; const args = " + JsonSerializer.Serialize(ScriptArgs) + "; const name = " + JsonSerializer.Serialize(name) +
                 "; const epic = CC.Script.begin(args); let r; try { const __v = await (async () => { " + src +
                 "\n})(); r = CC.Script.end(true, __v); } catch (e) { r = CC.Script.end(false, e); } " +
                 (report ? "CC.Script.report(r, name); " : "") +
                 "window.chrome.webview.postMessage({ id: 0, cmd: 'scriptDone', args: r }); })()";
        var res = await web.CoreWebView2.ExecuteScriptWithResultAsync(js);
        if (res.Succeeded) return;
        // the text didn't even parse
        var why = res.Exception?.Message ?? "the script could not be read as JavaScript";
        if (Headless) FinishScript(1, "SCRIPT FAILED: " + why);
        else await web.CoreWebView2.ExecuteScriptAsync("CC.toast(" + JsonSerializer.Serialize(name + " stopped: " + why) + ", 7000)");
    }

    void ScriptDone(JsonObject r)
    {
        var ok = r["ok"] is JsonValue v && v.TryGetValue<bool>(out var b) && b;
        var written = (r["written"] as JsonArray)?.Select(x => x?.GetValue<string>() ?? "").ToList() ?? new List<string>();
        if (!Headless)
        {
            if (ok && written.Count > 0) try { Process.Start(new ProcessStartInfo(ScriptOut) { UseShellExecute = true }); } catch { }
            return;
        }
        foreach (var w in written) Console.WriteLine("wrote " + w);
        if (ok)
        {
            if (Str(r, "result") is string res) Console.WriteLine("result: " + res);
            FinishScript(0, $"SCRIPT OK: {written.Count} file(s)");
        }
        else FinishScript(1, "SCRIPT FAILED: " + (Str(r, "error") ?? "unknown error"));
    }

    void OnSystemPrefs(object sender, Microsoft.Win32.UserPreferenceChangedEventArgs e)
    {
        if (e.Category != Microsoft.Win32.UserPreferenceCategory.General || IsDisposed) return;
        BeginInvoke(new Action(async () => { try { if (web.CoreWebView2 != null) await web.CoreWebView2.ExecuteScriptAsync("EpicCommand('systemLook')"); } catch { } }));
    }

    void FinishScript(int code, string line)
    {
        Console.WriteLine(line);
        Console.Out.Flush();
        try { web.Dispose(); } catch { }
        try { if (scriptData != null) Directory.Delete(scriptData, true); } catch { }
        Environment.Exit(code);
    }

    // What a running script may ask for: write into the output folder, read a file, print a line.
    async Task<JsonNode> ScriptCommand(JsonObject a)
    {
        switch (Str(a, "op"))
        {
            case "write":
            {
                var name = Str(a, "name") ?? "";
                var root = Path.GetFullPath(ScriptOut).TrimEnd(Path.DirectorySeparatorChar);
                var dest = Path.GetFullPath(Path.Combine(root, name.Replace('/', Path.DirectorySeparatorChar)));
                if (name.Length == 0 || Path.IsPathRooted(name) || !dest.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    throw new Exception("Scripts can only write inside the output folder: " + name);
                Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
                await File.WriteAllBytesAsync(dest, Convert.FromBase64String(Str(a, "b64") ?? ""));
                return dest;
            }
            case "read":
                return Convert.ToBase64String(await File.ReadAllBytesAsync(Str(a, "path") ?? throw new Exception("No file named.")));
            case "log":
                if (Headless) Console.WriteLine(Str(a, "text") ?? "");
                return null;
            default:
                throw new Exception("Unknown script command " + Str(a, "op"));
        }
    }

    // The command list's "Run a script…": pick a .js file; what it writes goes to an "out" folder beside it.
    async Task PickAndRunScript()
    {
        using var dlg = new OpenFileDialog { Filter = "Script (*.js)|*.js", Title = "Choose a script to run on EPIC PDF" };
        if (dlg.ShowDialog(this) != DialogResult.OK) return;
        ScriptOut = Path.Combine(Path.GetDirectoryName(dlg.FileName) ?? ".", "out");
        ScriptArgs = new();
        await RunScriptText(await File.ReadAllTextAsync(dlg.FileName), Path.GetFileName(dlg.FileName), true);
    }

    // Closing the window. Inside a tool (spreadsheet, video, photo editor) the close button goes back to Home, as on
    // the Mac. Otherwise the editor is asked first, so unsaved work is never dropped silently. It may be busy with a
    // big save: the window waits as long as the page shows signs of life (QuitWait.cs).
    bool quitChecked, quitAsking, edited;
    int callsRunning, quitAsk;
    DateTime lastHeard = DateTime.UtcNow;
    TaskCompletionSource<JsonObject> quitAnswer;
    protected override async void OnFormClosing(FormClosingEventArgs e)
    {
        base.OnFormClosing(e);
        if (quitChecked || e.Cancel || web?.CoreWebView2 == null) return;
        e.Cancel = true;
        if (quitAsking) return;
        quitAsking = true;
        JsonObject o;
        try { o = await AskPage(e.CloseReason == CloseReason.UserClosing); }
        catch { o = new JsonObject { ["state"] = edited ? "unsaved" : "ok" }; }
        finally { quitAsking = false; }
        var state = Str(o, "state") ?? "ok"; var title = Str(o, "title") ?? "this design";
        if (state == "stay") return;
        if (state != "unsaved") { quitChecked = true; Close(); return; }
        var ans = MessageBox.Show(this, $"Save “{title}” before closing?\n\nIt has changes that aren't saved to a file. (If you don't save, EPIC PDF still keeps a safety copy and reopens it next time.)", "EPIC PDF", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question);
        if (ans == DialogResult.No) { quitChecked = true; Close(); }
        else if (ans == DialogResult.Yes) await web.CoreWebView2.ExecuteScriptAsync("EpicCommand('saveThenQuit')");
    }

    // The page posts its answer when it has one: {state: ok | unsaved | stay, title}.
    async Task<JsonObject> AskPage(bool closeButton)
    {
        quitAnswer = new TaskCompletionSource<JsonObject>();
        var answer = quitAnswer.Task;
        quitAsk++;
        var since = DateTime.UtcNow;
        // not awaited: a stuck page would never come back from it
        _ = web.CoreWebView2.ExecuteScriptAsync("(() => { const say = (r) => window.chrome.webview.postMessage({ id: 0, cmd: 'quitAnswer', args: Object.assign({ ask: " + quitAsk + " }, r) }); " +
            (closeButton ? "if (window.EpicWindowClose && window.EpicWindowClose()) return say({ state: 'stay' }); " : "") +
            "if (!window.EpicBeforeQuit) return say({ state: 'ok' }); window.EpicBeforeQuit().then(say, () => say({ state: '" + (edited ? "unsaved" : "ok") + "' })); })()");
        while (true)
        {
            if (await Task.WhenAny(answer, Task.Delay(250)) == answer) return await answer;
            var heard = lastHeard > since ? lastHeard : since;
            switch (QuitWait.Next(callsRunning, DateTime.UtcNow - heard, edited))
            {
                case QuitWait.Step.MoveOn: return new JsonObject { ["state"] = "ok" };
                case QuitWait.Step.Ask:
                    var keep = new TaskDialogButton("Keep Waiting"); var go = new TaskDialogButton("Quit Anyway");
                    var pressed = TaskDialog.ShowDialog(this, new TaskDialogPage
                    {
                        Caption = "EPIC PDF", Heading = "“" + Text + "” is not answering", Icon = TaskDialogIcon.Warning, AllowCancel = true,
                        Text = "It has changes that aren't saved to a file, and it may still be working on them. EPIC PDF keeps its last safety copy either way.",
                        Buttons = { keep, go, TaskDialogButton.Cancel }, DefaultButton = keep,
                    });
                    if (answer.IsCompleted) return await answer;         // the page answered meanwhile
                    if (pressed == go) return new JsonObject { ["state"] = "ok" };
                    if (pressed != keep) return new JsonObject { ["state"] = "stay" };
                    since = DateTime.UtcNow;
                    break;
            }
        }
    }

    // ---- full screen: borderless and covering the monitor, then back exactly as before ----
    bool fullScreen; FormWindowState prevState; FormBorderStyle prevBorder; Rectangle prevBounds;
    void SetFullScreen(bool on)
    {
        if (on == fullScreen) return;
        fullScreen = on;
        if (on)
        {
            prevState = WindowState; prevBorder = FormBorderStyle; prevBounds = Bounds;
            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.None;
            Bounds = Screen.FromControl(this).Bounds;
            TopMost = true;
        }
        else
        {
            TopMost = false;
            FormBorderStyle = prevBorder;
            Bounds = prevBounds;
            WindowState = prevState;
        }
    }

    static string Str(JsonObject a, string k) => a[k] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
    static double Num(JsonObject a, string k, double d) => a[k] is JsonValue v && v.TryGetValue<double>(out var n) ? n : d;

    string AskSave(string name, string dir = null)
    {
        if (Headless)
        {
            // a script run has nobody to ask: it goes to the script's own output folder
            Directory.CreateDirectory(ScriptOut);
            var to = Path.Combine(ScriptOut, Path.GetFileName(name));
            Chose(new[] { to });
            return to;
        }
        var ext = Path.GetExtension(name).TrimStart('.');
        using var dlg = new SaveFileDialog { FileName = name, Filter = (ext.Length > 0 ? $"{ext.ToUpperInvariant()} file|*.{ext}|" : "") + "All files|*.*", OverwritePrompt = true };
        if (!string.IsNullOrEmpty(dir) && Directory.Exists(dir)) dlg.InitialDirectory = dir;
        if (dlg.ShowDialog(this) != DialogResult.OK) return null;
        Chose(new[] { dlg.FileName });
        return dlg.FileName;
    }

    // Files the person chose (Save and Open dialogs, opening a file with EPIC PDF), kept between runs so a design
    // opened last week can still be saved back to its own file. Only these, and EPIC PDF's own folder for designs, are written
    // to when the page asks (WriteGate.cs).
    static readonly string AppFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EPIC PDF");
    static readonly string ChosenList = Path.Combine(AppFolder, "chosen-files.txt");
    static List<string> chosen;
    static bool scriptRun;
    static List<string> Chosen()
    {
        if (chosen != null) return chosen;
        if (scriptRun) return chosen = new List<string>();       // a script run neither reads nor changes the person's list
        try { chosen = File.ReadAllLines(ChosenList).Where(l => l.Length > 0).ToList(); } catch { chosen = new List<string>(); }
        return chosen;
    }
    static void Chose(IEnumerable<string> paths)
    {
        WriteGate.Remember(Chosen(), paths);
        if (scriptRun) return;
        try { Directory.CreateDirectory(AppFolder); File.WriteAllLines(ChosenList, chosen); } catch { }
    }
    static string[] OwnFolders => new[] { EpicFolder };   // not AppFolder: the list of chosen files is in there
    /// A file that may be renamed or put in the Recycle Bin: an ordinary file (no folder, no link) that the person
    /// chose or that is in the designs folder.
    static string LooseFile(string? path)
    {
        if (path == null || !Path.IsPathFullyQualified(path) || !File.Exists(path)) throw new Exception("This file is no longer there.");
        if ((File.GetAttributes(path) & (FileAttributes.ReparsePoint | FileAttributes.Directory)) != 0 || !WriteGate.MayWrite(path, Chosen(), new[] { EpicFolder }))
            throw new Exception("EPIC PDF may not change this file. Open it once with File ▸ Open, then try again.");
        return path;
    }
    /// The name typed for a file, checked, with the ending it had (ending: with its dot, or empty).
    static string NewName(string typed, string ending)
    {
        var n = typed.Trim();
        if (ending.Length > 0 && n.EndsWith(ending, StringComparison.OrdinalIgnoreCase)) n = n[..^ending.Length].Trim();
        var stem = n.Split('.')[0].Trim().ToUpperInvariant();
        var reserved = stem is "CON" or "PRN" or "AUX" or "NUL" || (stem.Length == 4 && (stem.StartsWith("COM") || stem.StartsWith("LPT")) && char.IsDigit(stem[3]));
        if (n.Length == 0 || n.StartsWith('.') || n.EndsWith('.') || reserved || n.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || n.Length + ending.Length > 200) throw new Exception("That name cannot be used for a file.");
        return n + ending;
    }

    // EPIC PDF's own folder for designs (Documents\EPIC PDF), made the first time it is needed.
    static string EpicFolder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "EPIC PDF");
    static JsonObject Places()
    {
        Directory.CreateDirectory(EpicFolder);
        return new JsonObject
        {
            ["epic"] = EpicFolder,
            ["desktop"] = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
            ["documents"] = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments),
            ["downloads"] = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads"),
        };
    }
    static string FreeName(string path)
    {
        if (!File.Exists(path)) return path;
        string dir = Path.GetDirectoryName(path), stem = Path.GetFileNameWithoutExtension(path), ext = Path.GetExtension(path);
        for (int i = 2; ; i++) { var c = Path.Combine(dir, $"{stem} {i}{ext}"); if (!File.Exists(c)) return c; }
    }

    async Task<JsonNode> RunCommand(string cmd, JsonObject a)
    {
        switch (cmd)
        {
            case "saveFile":
            {
                // `text` (a design file, sent as it is) or `b64` (any bytes); written off the window's thread
                var text = Str(a, "text"); var b64 = Str(a, "b64") ?? "";
                var path = Str(a, "path");
                if (string.IsNullOrEmpty(path)) path = AskSave(Str(a, "name") ?? "Untitled", Str(a, "dir"));
                // straight back to its own file only when the person chose that file (or it is in EPIC PDF's own
                // folders); any other path: the Save dialog, ready at that place and name, so the person decides
                else if (!WriteGate.MayWrite(path, Chosen(), OwnFolders))
                    path = AskSave(Path.GetFileName(path), Path.IsPathFullyQualified(path) ? Path.GetDirectoryName(path) : null);
                if (path == null) throw new Exception("cancelled");
                await System.Threading.Tasks.Task.Run(() => SafeFile.Write(path, text != null ? new System.Text.UTF8Encoding(false).GetBytes(text) : Convert.FromBase64String(b64)));
                return path;
            }
            case "log":
            {
                // the speed log: timings and counts only. %LOCALAPPDATA%\EPIC PDF\speed.log, kept under half a megabyte
                var line = Str(a, "line");
                if (string.IsNullOrEmpty(line) || Headless) return null;
                _ = System.Threading.Tasks.Task.Run(() =>
                {
                    try
                    {
                        var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EPIC PDF");
                        Directory.CreateDirectory(dir);
                        var file = Path.Combine(dir, "speed.log");
                        if (File.Exists(file) && new FileInfo(file).Length > 500000) File.Move(file, Path.Combine(dir, "speed-old.log"), true);
                        File.AppendAllText(file, (line.Length > 600 ? line.Substring(0, 600) : line) + Environment.NewLine);
                    }
                    catch { }
                });
                return null;
            }
            case "places":
                return Places();
            case "saveTo":
            {
                var bytes = Convert.FromBase64String(Str(a, "b64") ?? "");
                var dir = Str(a, "dir") ?? throw new Exception("No folder.");
                var name = Path.GetFileName(Str(a, "name") ?? "Untitled");
                if (name.Length == 0 || name == "." || name == "..") throw new Exception("No name.");
                // with no dialog only into EPIC PDF's own folders; anywhere else (the Desktop …) the Save dialog opens
                // there with the name filled in, so one click saves and the person has chosen the place
                if (!WriteGate.MayFill(dir, OwnFolders))
                {
                    var picked = AskSave(name, dir) ?? throw new Exception("cancelled");
                    await Task.Run(() => SafeFile.Write(picked, bytes));
                    return new JsonObject { ["path"] = picked };
                }
                Directory.CreateDirectory(dir);
                var dest = Path.Combine(dir, name);
                var mode = Str(a, "mode") ?? "ask";
                if (File.Exists(dest))
                {
                    if (mode == "ask") return new JsonObject { ["exists"] = true, ["path"] = dest };
                    if (mode == "both") dest = FreeName(dest);
                }
                await Task.Run(() => SafeFile.Write(dest, bytes));
                return new JsonObject { ["path"] = dest };
            }
            case "openFiles":
            {
                if (Headless) throw new Exception("A script run has nobody to choose a file. Read one with epic.read(path) instead.");
                using var dlg = new OpenFileDialog { Multiselect = true, Filter = "All files|*.*" };
                var start = Str(a, "dir");
                if (!string.IsNullOrEmpty(start) && Directory.Exists(start)) dlg.InitialDirectory = start;
                if (dlg.ShowDialog(this) != DialogResult.OK) throw new Exception("cancelled");
                Chose(dlg.FileNames);
                var list = new JsonArray();
                foreach (var f in dlg.FileNames)
                    list.Add(new JsonObject { ["name"] = Path.GetFileName(f), ["path"] = f, ["b64"] = Convert.ToBase64String(await File.ReadAllBytesAsync(f)) });
                return list;
            }
            case "listDesigns":
            {
                Directory.CreateDirectory(EpicFolder);
                var list = new JsonArray();
                foreach (var f in new DirectoryInfo(EpicFolder).GetFiles().Where(f => new[] { ".epic", ".kristal", ".pdf", ".docx", ".epicsheet", ".xlsx", ".csv" }.Contains(f.Extension.ToLowerInvariant())).OrderByDescending(f => f.LastWriteTimeUtc))
                    list.Add(new JsonObject { ["name"] = f.Name, ["path"] = f.FullName, ["t"] = (double)new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds(), ["size"] = f.Length });
                return list;
            }
            case "openLink":   // a link in a document, opened in the person's own web browser or mail app
            {
                if (!Uri.TryCreate(Str(a, "url"), UriKind.Absolute, out var link) || (link.Scheme != "http" && link.Scheme != "https" && link.Scheme != "mailto")) throw new Exception("That is not a web or mail address");
                if (Headless) return new JsonObject { ["opened"] = false, ["url"] = link.AbsoluteUri };
                Process.Start(new ProcessStartInfo(link.AbsoluteUri) { UseShellExecute = true });
                return new JsonObject { ["opened"] = true };
            }
            case "clipText":   // only the words on the clipboard, for Paste without formatting
                return new JsonObject { ["text"] = Clipboard.ContainsText() ? Clipboard.GetText() : "" };
            case "reveal":
            {
                var target = Str(a, "path") ?? throw new Exception("No file");
                if (Directory.Exists(target)) Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
                else Process.Start(new ProcessStartInfo("explorer.exe", "/select,\"" + target + "\"") { UseShellExecute = false });
                return true;
            }
            case "fileInfo":
            {
                var f = new FileInfo(Str(a, "path") ?? throw new Exception("No file"));
                if (!f.Exists) return new JsonObject { ["exists"] = false };
                return new JsonObject { ["exists"] = true, ["size"] = (double)f.Length, ["created"] = (double)new DateTimeOffset(f.CreationTimeUtc).ToUnixTimeMilliseconds(), ["changed"] = (double)new DateTimeOffset(f.LastWriteTimeUtc).ToUnixTimeMilliseconds() };
            }
            case "renameFile":
            {
                // the page has checked that the file is not open: there is only one window here
                var from = LooseFile(Str(a, "path"));
                var to = Path.Combine(Path.GetDirectoryName(from)!, NewName(Str(a, "name") ?? "", Path.GetExtension(from)));
                if (!string.Equals(to, from, StringComparison.Ordinal))
                {
                    if (!string.Equals(to, from, StringComparison.OrdinalIgnoreCase) && (File.Exists(to) || Directory.Exists(to))) throw new Exception("There is already a file with that name in this folder.");
                    try { File.Move(from, to, false); } catch (Exception) { throw new Exception("The file could not be renamed."); }
                    Chose(new[] { to });
                }
                return new JsonObject { ["path"] = to, ["name"] = Path.GetFileName(to) };
            }
            case "copyFile":
            {
                // a second copy beside the first, "Letter 2"; outside EPIC PDF's own folders the Save dialog asks where
                var from = LooseFile(Str(a, "path"));
                var folder = Path.GetDirectoryName(from)!;
                var dest = FreeName(from);
                if (!WriteGate.MayFill(folder, OwnFolders))
                {
                    dest = AskSave(Path.GetFileName(dest), folder) ?? throw new Exception("cancelled");
                    if (string.Equals(Path.GetFullPath(dest), Path.GetFullPath(from), StringComparison.OrdinalIgnoreCase)) throw new Exception("The file could not be copied.");
                }
                try { var copy = await File.ReadAllBytesAsync(from); await Task.Run(() => SafeFile.Write(dest, copy)); } catch (Exception) { throw new Exception("The file could not be copied."); }
                Chose(new[] { dest });
                return new JsonObject { ["path"] = dest, ["name"] = Path.GetFileName(dest) };
            }
            case "trashFile":
            {
                var file = LooseFile(Str(a, "path"));
                try { Microsoft.VisualBasic.FileIO.FileSystem.DeleteFile(file, Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs, Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin); }
                catch (Exception) { throw new Exception("The file could not be moved to the Trash."); }
                return true;
            }
            case "quit":
                quitChecked = true;
                Close();
                return true;
            case "saveFiles":
            {
                var folder = ScriptOut;
                if (Headless) Directory.CreateDirectory(folder);
                else
                {
                    using var dlg = new FolderBrowserDialog { Description = "Choose a folder for the exported files", UseDescriptionForTitle = true };
                    if (dlg.ShowDialog(this) != DialogResult.OK) throw new Exception("cancelled");
                    folder = dlg.SelectedPath;
                }
                foreach (var f in a["files"]!.AsArray())
                {
                    var o = f!.AsObject();
                    var to = Path.Combine(folder, Path.GetFileName(Str(o, "name"))); var data = Convert.FromBase64String(Str(o, "b64"));
                    await Task.Run(() => SafeFile.Write(to, data));
                }
                if (!Headless) Process.Start(new ProcessStartInfo(folder) { UseShellExecute = true });
                return folder;
            }
            case "pdfImport":
                return await ReadPdf(Convert.FromBase64String(Str(a, "b64")), Num(a, "scale", 2));
            case "pdfFromHtml":
            {
                var path = AskSave(Str(a, "name") ?? "Design.pdf") ?? throw new Exception("cancelled");
                var first = a["pages"]?.AsArray().FirstOrDefault()?.AsObject() ?? new JsonObject();
                await HtmlToPdf(Str(a, "html"), path, Num(first, "w", 816), Num(first, "h", 1056), 0, mixed: Mixed(a));
                return path;
            }
            case "htmlToPdf":
            {
                var path = AskSave(Str(a, "name") ?? "Document.pdf") ?? throw new Exception("cancelled");
                await HtmlToPdf(Str(a, "html"), path, Num(a, "w", 816), Num(a, "h", 1056), Num(a, "margin", 96), Num(a, "left", Num(a, "margin", 96)), Num(a, "right", Num(a, "margin", 96)));
                return path;
            }
            case "docPreview":
            {
                // A written document exactly as its PDF comes out, as one picture per page (for Page view).
                var view = Path.Combine(Path.GetTempPath(), "epic-view-" + Guid.NewGuid().ToString("N") + ".pdf");
                try
                {
                    await HtmlToPdf(Str(a, "html"), view, Num(a, "w", 816), Num(a, "h", 1056), Num(a, "margin", 96), Num(a, "left", Num(a, "margin", 96)), Num(a, "right", Num(a, "margin", 96)));
                    return await ReadPdf(File.ReadAllBytes(view), Num(a, "scale", 1.5));
                }
                finally { try { File.Delete(view); } catch { } }
            }
            case "print":
            {
                // Make a PDF and hand it to the PC's PDF viewer, which has the full print dialog.
                var first = a["pages"]?.AsArray().FirstOrDefault()?.AsObject() ?? new JsonObject();
                if (Headless) Directory.CreateDirectory(ScriptOut);
                var tmp = Headless ? Path.Combine(ScriptOut, "print.pdf") : Path.Combine(Path.GetTempPath(), $"EPIC print {DateTime.Now:HHmmss}.pdf");
                await HtmlToPdf(Str(a, "html"), tmp, Num(first, "w", 816), Num(first, "h", 1056), Num(a, "margin", 0), Num(a, "left", Num(a, "margin", 0)), Num(a, "right", Num(a, "margin", 0)), Mixed(a));
                if (Headless) return true;
                Process.Start(new ProcessStartInfo(tmp) { UseShellExecute = true });
                return true;
            }
            case "pdfBytes":
            {
                var first = a["pages"]?.AsArray().FirstOrDefault()?.AsObject() ?? new JsonObject();
                var tmp = Path.Combine(Path.GetTempPath(), "epic-" + Guid.NewGuid().ToString("N") + ".pdf");
                try
                {
                    await HtmlToPdf(Str(a, "html"), tmp, Num(first, "w", 816), Num(first, "h", 1056), 0, mixed: Mixed(a));
                    return Convert.ToBase64String(await File.ReadAllBytesAsync(tmp));
                }
                finally { try { File.Delete(tmp); } catch { } }
            }
            case "iccProfile":
            {
                var icc = Path.Combine(Environment.SystemDirectory, "spool", "drivers", "color", "sRGB Color Space Profile.icm");
                if (!File.Exists(icc)) throw new Exception("No sRGB profile on this PC.");
                return Convert.ToBase64String(await File.ReadAllBytesAsync(icc));
            }
            case "ocr":
                return await ReadText(Convert.FromBase64String(Str(a, "b64") ?? ""));
            case "readFile":
                return Convert.ToBase64String(await File.ReadAllBytesAsync(Str(a, "path") ?? throw new Exception("No file")));
            case "fullscreen":
                SetFullScreen(!fullScreen);
                return fullScreen;
            case "check":
                return new JsonArray(); // WebView2's own spell checker underlines words while typing
            case "checkMany":
            {
                // one empty list per piece of text: the editor's own grammar rules do the work on Windows
                var lists = new JsonArray();
                foreach (var _ in (a["texts"] as JsonArray) ?? new JsonArray()) lists.Add(new JsonArray());
                return lists;
            }
            case "webSearch":
            {
                // a window of its own for looking things up; a test run never opens one
                if (Headless) return new JsonObject { ["skipped"] = true };
                if (searchForm == null || searchForm.IsDisposed) searchForm = new SearchForm(env, this);
                searchForm.Open(Str(a, "query") ?? "", Str(a, "engine") ?? "");
                return new JsonObject { ["opened"] = true };
            }
            case "snap":
            {
                // a picture of one part of the window, exactly as it is drawn (for "snip and copy")
                double x = Num(a, "x", 0), y = Num(a, "y", 0), w = Num(a, "w", 0), h = Num(a, "h", 0);
                if (w < 2 || h < 2) throw new Exception("Nothing to capture");
                using var all = new MemoryStream();
                await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, all);
                all.Position = 0;
                using var full = new Bitmap(all);
                // the capture is in screen dots; the page measures in its own units (`vw` is the page's width in those)
                double k = full.Width / Math.Max(1.0, Num(a, "vw", full.Width));
                var want = new Rectangle((int)Math.Round(x * k), (int)Math.Round(y * k), (int)Math.Round(w * k), (int)Math.Round(h * k));
                want.Intersect(new Rectangle(0, 0, full.Width, full.Height));
                if (want.Width < 1 || want.Height < 1) throw new Exception("Nothing to capture");
                using var part = full.Clone(want, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
                using var png = new MemoryStream();
                part.Save(png, System.Drawing.Imaging.ImageFormat.Png);
                return new JsonObject { ["image"] = "data:image/png;base64," + Convert.ToBase64String(png.ToArray()), ["w"] = want.Width, ["h"] = want.Height };
            }
            case "copyImage":
            {
                // a picture onto the clipboard: as PNG (keeps see-through parts where the other app reads it) and as a plain bitmap
                if (Headless) return new JsonObject { ["skipped"] = true };
                var bytes = Convert.FromBase64String(Str(a, "b64") ?? "");
                using var src = new MemoryStream(bytes);
                using var bmp = new Bitmap(src);
                var data = new DataObject();
                data.SetData("PNG", false, new MemoryStream(bytes));
                data.SetImage(new Bitmap(bmp));
                Clipboard.SetDataObject(data, true);
                return true;
            }
            case "fonts":
            {
                using var fonts = new InstalledFontCollection();
                return new JsonArray(fonts.Families.Select(f => (JsonNode)f.Name).ToArray());
            }
            case "script":
                return await ScriptCommand(a);
            case "runScript":
                _ = PickAndRunScript();
                return null;
            case "title":
                Text = Str(a, "title") ?? "EPIC PDF";
                edited = a["edited"] is JsonValue ed && ed.TryGetValue<bool>(out var isEdited) && isEdited;
                return null;
            case "alive":      // the editor says it is still working on something long (see AskPage)
                return null;
            case "look":
            {
                // the editor's background: the window behind it takes the same colour
                var nums = System.Text.RegularExpressions.Regex.Matches(Str(a, "bg") ?? "", @"\d+(\.\d+)?");
                if (nums.Count >= 3)
                {
                    int ch(int i) => Math.Max(0, Math.Min(255, (int)Math.Round(double.Parse(nums[i].Value, System.Globalization.CultureInfo.InvariantCulture))));
                    BackColor = Color.FromArgb(ch(0), ch(1), ch(2));
                    try { web.DefaultBackgroundColor = BackColor; } catch { }
                }
                // the title bar goes dark with a dark editor (Windows 10 2004 and later; older ones just say no)
                int dark = a["dark"] is JsonValue dv && dv.TryGetValue<bool>(out var isDark) && isDark ? 1 : 0;
                try { DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int)); } catch { }
                return null;
            }
            case "systemDark":
            {
                // Windows' own app setting (Settings ▸ Personalisation ▸ Colours): 0 means dark (2.6)
                using var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
                return JsonValue.Create(k?.GetValue("AppsUseLightTheme") is int v && v == 0);
            }
            case "ready":
                return null;   // the Mac window waits for this before it shows the editor; nothing to do here
            // what only the Mac app can do: said plainly (the editor has its own way round, or shows these words)
            case "cutout":
                throw new Exception("Windows has no built-in tool for cutting out the subject of a picture.");
            case "convertDoc":
                throw new Exception("This kind of document opens in the Mac app only. Save it as .docx first, then open that.");
            case "shareStart": case "shareSend": case "shareAdmit": case "shareKick": case "shareStop":
                throw new Exception("Sharing is started from the Mac app. Other people need only a web browser.");
            case "newWindowId": case "openWindow": case "windows": case "showFile": case "gatherWindows": case "spreadOthers": case "closeSpare":
                throw new Exception("The Windows app has one window.");
            default:
                throw new Exception("Unknown command " + cmd);
        }
    }

    [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
    static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

    /// Pages of different sizes in one document.
    static bool Mixed(JsonObject a)
    {
        var sizes = (a["pages"] as JsonArray)?.OfType<JsonObject>().Select(p => (Num(p, "w", 0), Num(p, "h", 0))).Distinct().Count() ?? 0;
        return sizes > 1;
    }

    // ---- text recognition (Windows.Media.Ocr, on this PC) ----
    static async Task<JsonNode> ReadText(byte[] bytes)
    {
        var engine = OcrEngine.TryCreateFromUserProfileLanguages() ?? throw new Exception("Windows has no text-recognition language installed (Settings → Time & language → Language).");
        using var input = new InMemoryRandomAccessStream();
        using (var w = new DataWriter(input)) { w.WriteBytes(bytes); await w.StoreAsync(); w.DetachStream(); }
        input.Seek(0);
        var decoder = await BitmapDecoder.CreateAsync(input);
        uint W = decoder.PixelWidth, H = decoder.PixelHeight;
        var max = OcrEngine.MaxImageDimension;
        var transform = new BitmapTransform();
        if (W > max || H > max) { var k = Math.Min((double)max / W, (double)max / H); transform.ScaledWidth = (uint)(W * k); transform.ScaledHeight = (uint)(H * k); W = transform.ScaledWidth; H = transform.ScaledHeight; }
        using var bmp = await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Premultiplied, transform, ExifOrientationMode.IgnoreExifOrientation, ColorManagementMode.DoNotColorManage);
        var result = await engine.RecognizeAsync(bmp);
        var lines = new JsonArray();
        foreach (var line in result.Lines)
        {
            double x0 = double.MaxValue, y0 = double.MaxValue, x1 = 0, y1 = 0;
            foreach (var word in line.Words) { var r = word.BoundingRect; x0 = Math.Min(x0, r.X); y0 = Math.Min(y0, r.Y); x1 = Math.Max(x1, r.X + r.Width); y1 = Math.Max(y1, r.Y + r.Height); }
            if (x1 <= x0) continue;
            lines.Add(new JsonObject { ["text"] = line.Text, ["x"] = x0 / W, ["y"] = y0 / H, ["w"] = (x1 - x0) / W, ["h"] = (y1 - y0) / H, ["conf"] = 1 });
        }
        return lines;
    }

    // ---- PDF pages → pictures (Windows.Data.Pdf) ----
    static async Task<JsonNode> ReadPdf(byte[] bytes, double scale)
    {
        using var input = new InMemoryRandomAccessStream();
        using (var w = new DataWriter(input)) { w.WriteBytes(bytes); await w.StoreAsync(); w.DetachStream(); }
        input.Seek(0);
        PdfDocument pdf;
        try { pdf = await PdfDocument.LoadFromStreamAsync(input); }
        catch (Exception ex) { throw new Exception((ex.HResult & 0xFFFF) == 1323 ? "That PDF is password-protected." : "That PDF couldn't be read."); }   // 1323: wrong password
        var pages = new JsonArray();
        for (uint i = 0; i < pdf.PageCount; i++)
        {
            using var page = pdf.GetPage(i);
            var size = page.Size; // device-independent pixels = CSS pixels
            using var outS = new InMemoryRandomAccessStream();
            await page.RenderToStreamAsync(outS, new PdfPageRenderOptions
            {
                DestinationWidth = (uint)Math.Round(size.Width * scale),
                DestinationHeight = (uint)Math.Round(size.Height * scale),
                BitmapEncoderId = Windows.Graphics.Imaging.BitmapEncoder.JpegEncoderId,
            });
            var reader = new DataReader(outS.GetInputStreamAt(0));
            await reader.LoadAsync((uint)outS.Size);
            var img = new byte[outS.Size];
            reader.ReadBytes(img);
            pages.Add(new JsonObject
            {
                ["w"] = size.Width, ["h"] = size.Height,
                ["image"] = "data:image/jpeg;base64," + Convert.ToBase64String(img),
                ["lines"] = new JsonArray(),
            });
        }
        return new JsonObject { ["pages"] = pages };
    }

    // ---- HTML → PDF with a hidden WebView2 ----
    async Task HtmlToPdf(string html, string path, double wPx, double hPx, double marginPx, double? leftPx = null, double? rightPx = null, bool mixed = false)
    {
        var tmp = Path.Combine(Path.GetTempPath(), "epic-print-" + Guid.NewGuid().ToString("N") + ".html");
        await File.WriteAllTextAsync(tmp, html);
        var ctl = await env.CreateCoreWebView2ControllerAsync(Handle);
        try
        {
            ctl.IsVisible = false;
            var done = new TaskCompletionSource<bool>();
            ctl.CoreWebView2.NavigationCompleted += (_, e) => done.TrySetResult(e.IsSuccess);
            ctl.CoreWebView2.Navigate(new Uri(tmp).AbsoluteUri);
            await done.Task;
            await ctl.CoreWebView2.ExecuteScriptAsync("document.fonts.ready");
            await Task.Delay(400);
            if (mixed)
            {
                // the plain call gives every page one size; this one takes each page's own (named in its print rules)
                var got = await ctl.CoreWebView2.CallDevToolsProtocolMethodAsync("Page.printToPDF", "{\"printBackground\":true,\"preferCSSPageSize\":true,\"marginTop\":0,\"marginBottom\":0,\"marginLeft\":0,\"marginRight\":0}");
                await File.WriteAllBytesAsync(path, Convert.FromBase64String(JsonNode.Parse(got)?["data"]?.GetValue<string>() ?? throw new Exception("Couldn't make the PDF.")));
                return;
            }
            var s = env.CreatePrintSettings();
            s.PageWidth = wPx / 96.0; s.PageHeight = hPx / 96.0;
            s.MarginTop = s.MarginBottom = marginPx / 96.0;
            s.MarginLeft = (leftPx ?? marginPx) / 96.0; s.MarginRight = (rightPx ?? marginPx) / 96.0;
            s.ShouldPrintBackgrounds = true;
            s.ShouldPrintHeaderAndFooter = false;
            s.ScaleFactor = 1;
            if (!await ctl.CoreWebView2.PrintToPdfAsync(path, s)) throw new Exception("Couldn't make the PDF.");
        }
        finally
        {
            ctl.Close();
            try { File.Delete(tmp); } catch { }
        }
    }
}

// ---------- web search: a window of its own, with a card that shows where a link goes before it is opened ----------
// Its pages run in a private profile (nothing is kept after the window closes) and never get any of the editor's powers.
sealed class SearchForm : Form
{
    readonly CoreWebView2Environment env;
    readonly MainForm owner;
    readonly WebView2 view = new() { Dock = DockStyle.Fill };
    readonly TextBox field = new() { Dock = DockStyle.Fill, PlaceholderText = "Search words, or a web address" };
    readonly Label status = new() { Dock = DockStyle.Bottom, Height = 22, Text = Idle, AutoEllipsis = true, Padding = new Padding(8, 3, 8, 0) };
    readonly Button back = new() { Text = "◀", Width = 40, Dock = DockStyle.Left }, forward = new() { Text = "▶", Width = 40, Dock = DockStyle.Left }, again = new() { Text = "↻", Width = 40, Dock = DockStyle.Left }, go = new() { Text = "Search", Width = 84, Dock = DockStyle.Right };
    string engine = "";   // chosen by the person in the Search window; nothing is built in
    Form card;
    Task ready;
    const string Idle = "Click a result to see where it goes before you open it.";

    // Runs in every page of the search window: tells the window where a link really goes, and holds a click on a link
    // that leaves the site until the card has been shown.
    const string PageScript = @"(() => {
      if (window.__epicLinks || window.top !== window) return; window.__epicLinks = true;
      const unwrap = (href) => {
        try {
          const u = new URL(href, location.href);
          if (u.host !== location.host) return u.href;
          for (const [, v] of u.searchParams) {
            if (/^https?:\/\//i.test(v)) return v;
            if (/^a1[A-Za-z0-9_-]{8,}$/.test(v)) { try { const d = atob(v.slice(2).replace(/-/g, '+').replace(/_/g, '/')); if (/^https?:\/\//i.test(d)) return d; } catch (e) {} }
          }
          return u.href;
        } catch (e) { return href; }
      };
      const linkOf = (e) => { const a = e.target && e.target.closest ? e.target.closest('a[href]') : null; return a && /^https?:/i.test(a.href) ? a : null; };
      const say = (m) => { try { window.chrome.webview.postMessage(m); } catch (e) {} };
      let last = '';
      document.addEventListener('mouseover', (e) => { const a = linkOf(e); const d = a ? unwrap(a.href) : ''; if (d !== last) { last = d; say({ type: 'hover', href: d }); } }, true);
      document.addEventListener('click', (e) => {
        if (e.button !== 0) return;
        const a = linkOf(e); if (!a) return;
        const dest = unwrap(a.href);
        let other = true; try { other = new URL(dest).host !== location.host; } catch (x) {}
        if (!other) return;
        e.preventDefault(); e.stopPropagation();
        const r = a.getBoundingClientRect();
        say({ type: 'click', href: dest, text: (a.innerText || a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 200), x: r.left, y: r.bottom });
      }, true);
    })();";

    public SearchForm(CoreWebView2Environment env, MainForm owner)
    {
        this.env = env; this.owner = owner;
        Text = "Web search"; Width = 1040; Height = 760; MinimumSize = new Size(560, 420); StartPosition = FormStartPosition.CenterScreen;
        var bar = new Panel { Dock = DockStyle.Top, Height = 36, Padding = new Padding(6, 5, 6, 5) };
        bar.Controls.Add(field); bar.Controls.Add(again); bar.Controls.Add(forward); bar.Controls.Add(back); bar.Controls.Add(go);
        Controls.Add(view); Controls.Add(status); Controls.Add(bar);
        back.Click += (_, _) => { CloseCard(); if (view.CoreWebView2?.CanGoBack == true) view.CoreWebView2.GoBack(); };
        forward.Click += (_, _) => { CloseCard(); if (view.CoreWebView2?.CanGoForward == true) view.CoreWebView2.GoForward(); };
        again.Click += (_, _) => { CloseCard(); view.CoreWebView2?.Reload(); };
        go.Click += (_, _) => Submit();
        field.KeyDown += (_, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; Submit(); } };
        FormClosing += (_, e) => { if (e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; CloseCard(); Hide(); } };   // kept for next time; its pages are forgotten when the app quits
        Deactivate += (_, _) => { if (card != null && !card.ContainsFocus && Form.ActiveForm != card) BeginInvoke(() => { if (card != null && Form.ActiveForm != card && Form.ActiveForm != this) CloseCard(); }); };
    }

    async Task Start()
    {
        var opts = env.CreateCoreWebView2ControllerOptions();
        opts.IsInPrivateModeEnabled = true;
        await view.EnsureCoreWebView2Async(env, opts);
        var core = view.CoreWebView2;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsPasswordAutosaveEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        await core.AddScriptToExecuteOnDocumentCreatedAsync(PageScript);
        core.WebMessageReceived += (_, e) => OnPage(e);
        // only web pages load here: other kinds of address (mail, files, other apps) and downloads are refused
        core.NavigationStarting += (_, e) => { var u = e.Uri ?? ""; if (!(u.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || u.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || u.StartsWith("about:", StringComparison.OrdinalIgnoreCase))) e.Cancel = true; };
        core.NewWindowRequested += (_, e) => { e.Handled = true; var u = e.Uri ?? ""; if (u.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || u.StartsWith("http://", StringComparison.OrdinalIgnoreCase)) core.Navigate(u); };
        core.DownloadStarting += (_, e) => { e.Cancel = true; status.Text = "That link is a file to download. Use “Open in my browser” if you want it."; };
        core.PermissionRequested += (_, e) => { e.State = CoreWebView2PermissionState.Deny; };
        core.HistoryChanged += (_, _) => Bar();
        core.DocumentTitleChanged += (_, _) => Bar();
        core.NavigationCompleted += (_, e) => { if (!e.IsSuccess && e.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) status.Text = "Could not open that page (" + e.WebErrorStatus + ")."; Bar(); };
    }

    void Bar()
    {
        var core = view.CoreWebView2; if (core == null) return;
        back.Enabled = core.CanGoBack; forward.Enabled = core.CanGoForward;
        if (!field.Focused) field.Text = core.Source;
        Text = (string.IsNullOrEmpty(core.DocumentTitle) ? "" : core.DocumentTitle + " — ") + "Web search";
    }

    /// The address a search goes to. `engine` holds %s where the words go; anything that is not a plain https address is refused.
    static string SearchUrl(string engine, string query) =>
        engine != null && engine.StartsWith("https://", StringComparison.OrdinalIgnoreCase) && engine.Contains("%s") ? engine.Replace("%s", Uri.EscapeDataString(query ?? "")) : null;

    public async void Open(string query, string engineAddress)
    {
        try
        {
            if (SearchUrl(engineAddress, "x") != null) engine = engineAddress;
            Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate();
            ready ??= Start();
            await ready;
            var q = (query ?? "").Trim();
            field.Text = q;
            if (q.Length > 0) GoTo(q); else field.Focus();
        }
        catch (Exception ex) { status.Text = "The search window could not start: " + ex.Message; }
    }

    void Submit() { var t = field.Text.Trim(); if (t.Length > 0 && view.CoreWebView2 != null) GoTo(t); }

    // Words go to the chosen search address; something that reads as a web address is opened as one.
    void GoTo(string text)
    {
        CloseCard();
        string url = null;
        bool looksLikeAddress = !text.Contains(' ') && text.Contains('.') && !text.EndsWith(".");
        if (text.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || text.StartsWith("http://", StringComparison.OrdinalIgnoreCase)) url = text;
        else if (looksLikeAddress) url = "https://" + text;
        if (url == null || !Uri.TryCreate(url, UriKind.Absolute, out _)) url = SearchUrl(engine, text);
        if (url == null) { status.Text = "That search address does not work. Pick another one in the app."; return; }
        view.CoreWebView2.Navigate(url);
    }

    // The page says: the pointer is over a link, or a link that leaves this site was pressed.
    void OnPage(CoreWebView2WebMessageReceivedEventArgs e)
    {
        JsonObject m;
        try { m = JsonNode.Parse(e.WebMessageAsJson) as JsonObject; } catch { return; }
        if (m == null) return;
        string type = m["type"]?.GetValue<string>() ?? "", href = m["href"]?.GetValue<string>() ?? "";
        if (type == "hover") { status.Text = href.Length == 0 ? Idle : "Goes to: " + href; return; }
        if (type != "click" || !Uri.TryCreate(href, UriKind.Absolute, out var url) || (url.Scheme != Uri.UriSchemeHttps && url.Scheme != Uri.UriSchemeHttp)) return;
        double px = m["x"] is JsonValue vx && vx.TryGetValue<double>(out var dx) ? dx : 0, py = m["y"] is JsonValue vy && vy.TryGetValue<double>(out var dy) ? dy : 0;
        double k = view.DeviceDpi / 96.0;
        ShowCard(url, m["text"]?.GetValue<string>() ?? "", view.PointToScreen(new Point((int)(px * k), (int)(py * k) + 6)));
    }

    void CloseCard() { var c = card; card = null; if (c != null && !c.IsDisposed) c.Close(); }

    async void ShowCard(Uri url, string text, Point at)
    {
        CloseCard();
        const int W = 470, Pad = 12;
        var f = new Form { FormBorderStyle = FormBorderStyle.FixedToolWindow, Text = "Where this link goes", ShowInTaskbar = false, StartPosition = FormStartPosition.Manual, Width = W, Height = 470, Owner = this, MaximizeBox = false, MinimizeBox = false, KeyPreview = true };
        f.KeyDown += (_, e) => { if (e.KeyCode == Keys.Escape) CloseCard(); };
        var stack = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, Padding = new Padding(Pad), AutoScroll = false };
        Label Line(string t, float size, bool bold, Color color, int lines) => new Label { Text = t, AutoSize = false, Width = W - Pad * 2 - 18, Height = (int)(size * 1.75 * lines) + 2, Font = new Font(Font.FontFamily, size, bold ? FontStyle.Bold : FontStyle.Regular), ForeColor = color, AutoEllipsis = true, Margin = new Padding(0, 0, 0, 4) };
        stack.Controls.Add(Line(text.Length == 0 ? url.Host : text, 10.5f, true, SystemColors.ControlText, 2));
        stack.Controls.Add(Line("Goes to: " + url.Host, 9.5f, false, SystemColors.ControlText, 1));
        stack.Controls.Add(Line(url.AbsoluteUri, 8.5f, false, SystemColors.GrayText, 2));
        // warnings a careful reader would want before opening
        if (url.Scheme == Uri.UriSchemeHttp) stack.Controls.Add(Line("⚠ This address is not protected (http, not https).", 8.5f, true, Color.DarkOrange, 1));
        var said = System.Text.RegularExpressions.Regex.Match(text.ToLowerInvariant(), @"\b([a-z0-9-]+\.)+[a-z]{2,}\b");
        if (said.Success)
        {
            string h = url.Host.ToLowerInvariant(), sd = said.Value;
            bool same = h == sd || h.EndsWith("." + sd) || sd.EndsWith("." + h) || h == "www." + sd;
            if (!same) stack.Controls.Add(Line($"⚠ The link's words say “{sd}”, but it goes to “{url.Host}”.", 8.5f, true, Color.DarkOrange, 2));
        }
        // the look-ahead: the page itself, small, with its scripts switched off and no way to click into it
        var holder = new Panel { Width = W - Pad * 2 - 18, Height = 240, BorderStyle = BorderStyle.FixedSingle, Margin = new Padding(0, 4, 0, 4) };
        var look = new WebView2 { Dock = DockStyle.Fill, Enabled = false };
        holder.Controls.Add(look);
        stack.Controls.Add(holder);
        stack.Controls.Add(Line("A look ahead at the page (simplified: its scripts are off until you open it).", 8f, false, SystemColors.GrayText, 1));
        var row = new FlowLayoutPanel { Width = W - Pad * 2 - 18, Height = 34, FlowDirection = FlowDirection.LeftToRight, WrapContents = false, Margin = new Padding(0) };
        Button Btn(string t, Action act) { var b = new Button { Text = t, AutoSize = true, Height = 28, Margin = new Padding(0, 0, 6, 0) }; b.Click += (_, _) => act(); return b; }
        var open = Btn("Open here", () => { CloseCard(); view.CoreWebView2.Navigate(url.AbsoluteUri); });
        row.Controls.Add(open);
        row.Controls.Add(Btn("Add link to my document", async () =>
        {
            CloseCard();
            try
            {
                var r = await owner.Page.ExecuteScriptAsync($"(window.CC && CC.WebSearch ? CC.WebSearch.addLink({JsonSerializer.Serialize(url.AbsoluteUri)}, {JsonSerializer.Serialize(text)}) : 'none')");
                var where = (JsonSerializer.Deserialize<string>(r) ?? "none");
                status.Text = where != "none" ? $"Link added to your {where}." : "Could not add the link. Copy the address instead.";
            }
            catch { status.Text = "Could not add the link. Copy the address instead."; }
        }));
        row.Controls.Add(Btn("Copy address", () => { Clipboard.SetText(url.AbsoluteUri); status.Text = "Address copied."; CloseCard(); }));
        row.Controls.Add(Btn("Open in my browser", () => { CloseCard(); try { Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); } catch { status.Text = "Could not open your browser."; } }));
        stack.Controls.Add(row);
        f.Controls.Add(stack);
        f.AcceptButton = open;
        // keep the card on the screen the link is on
        var area = Screen.FromPoint(at).WorkingArea;
        f.Location = new Point(Math.Max(area.Left + 4, Math.Min(at.X, area.Right - f.Width - 4)), at.Y + f.Height > area.Bottom - 4 ? Math.Max(area.Top + 4, at.Y - f.Height - 30) : at.Y);
        card = f;
        f.Show(this);
        try
        {
            var opts = env.CreateCoreWebView2ControllerOptions();
            opts.IsInPrivateModeEnabled = true;
            await look.EnsureCoreWebView2Async(env, opts);
            if (card != f || f.IsDisposed) return;
            var core = look.CoreWebView2;
            core.Settings.IsScriptEnabled = false;
            core.Settings.AreHostObjectsAllowed = false; core.Settings.IsWebMessageEnabled = false; core.Settings.AreDefaultContextMenusEnabled = false; core.Settings.AreDevToolsEnabled = false;
            core.NewWindowRequested += (_, e) => { e.Handled = true; };
            core.DownloadStarting += (_, e) => { e.Cancel = true; };
            core.PermissionRequested += (_, e) => { e.State = CoreWebView2PermissionState.Deny; };
            core.NavigationStarting += (_, e) => { var u = e.Uri ?? ""; if (!(u.StartsWith("https://", StringComparison.OrdinalIgnoreCase) || u.StartsWith("http://", StringComparison.OrdinalIgnoreCase))) e.Cancel = true; };
            look.ZoomFactor = 0.5;
            core.Navigate(url.AbsoluteUri);
        }
        catch { /* no look-ahead on this computer: the card still shows where the link goes */ }
    }
}

