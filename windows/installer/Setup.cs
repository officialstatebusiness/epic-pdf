// EPIC PDF Setup — installs EPIC PDF for the current user (no administrator needed):
// copies the app to %LOCALAPPDATA%\Programs\EPIC PDF, adds Start menu and desktop shortcuts,
// opens .epic files with it, offers it for PDFs, and registers an uninstaller in Settings → Apps.
// The first page shows the User Agreement and Privacy Policy; nothing is installed until the box is ticked.
// Uses only public Windows APIs (registry, WScript.Shell shortcuts, SHChangeNotify).

using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

namespace EpicSetup
{
    static class Setup
    {
        const string Name = "EPIC PDF", Version = "2.11", Key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\EPICPDF";
        static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", Name);
        static readonly string Exe = Path.Combine(Dir, "EpicPDF.exe");
        static readonly string StartLink = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), Name + ".lnk");
        static readonly string DeskLink = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), Name + ".lnk");

        [DllImport("shell32.dll")] static extern void SHChangeNotify(int eventId, uint flags, IntPtr a, IntPtr b);

        [STAThread]
        static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            bool quiet = args.Any(a => a.Equals("/quiet", StringComparison.OrdinalIgnoreCase));
            try
            {
                if (args.Any(a => a.Equals("/uninstall", StringComparison.OrdinalIgnoreCase))) return Uninstall(quiet);
                return Install(quiet);
            }
            catch (Exception e)
            {
                if (!quiet) MessageBox.Show("Setup could not finish:\n\n" + e.Message, Name + " Setup", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 2;
            }
        }

        static void CloseRunning()
        {
            foreach (var p in Process.GetProcessesByName("EpicPDF"))
            {
                try { p.CloseMainWindow(); if (!p.WaitForExit(4000)) p.Kill(); } catch { }
            }
        }

        static int Install(bool quiet)
        {
            bool agreed = !quiet && Agree();
            if (!quiet && !agreed) return 1;
            CloseRunning();
            if (Directory.Exists(Dir)) foreach (var f in Directory.GetFiles(Dir)) { try { File.Delete(f); } catch { } }
            if (Directory.Exists(Path.Combine(Dir, "web"))) Directory.Delete(Path.Combine(Dir, "web"), true);
            Directory.CreateDirectory(Dir);
            using (var payload = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            using (var zip = new ZipArchive(payload, ZipArchiveMode.Read))
            {
                foreach (var e in zip.Entries)
                {
                    var dest = Path.GetFullPath(Path.Combine(Dir, e.FullName));
                    if (!dest.StartsWith(Path.GetFullPath(Dir), StringComparison.OrdinalIgnoreCase)) continue; // never write outside the folder
                    if (string.IsNullOrEmpty(e.Name)) { Directory.CreateDirectory(dest); continue; }
                    Directory.CreateDirectory(Path.GetDirectoryName(dest));
                    e.ExtractToFile(dest, true);
                }
            }
            var uninstaller = Path.Combine(Dir, "Uninstall EPIC PDF.exe");
            File.Copy(Assembly.GetExecutingAssembly().Location, uninstaller, true);

            Shortcut(StartLink, Exe);
            bool desk = quiet || MessageBox.Show("Put an EPIC PDF shortcut on the desktop?", Name + " Setup", MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes;
            if (desk) Shortcut(DeskLink, Exe);

            using (var k = Registry.CurrentUser.CreateSubKey(Key))
            {
                k.SetValue("DisplayName", Name);
                k.SetValue("DisplayVersion", Version);
                k.SetValue("Publisher", Name);
                k.SetValue("InstallLocation", Dir);
                k.SetValue("DisplayIcon", Exe);
                k.SetValue("UninstallString", $"\"{uninstaller}\" /uninstall");
                k.SetValue("QuietUninstallString", $"\"{uninstaller}\" /uninstall /quiet");
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
                k.SetValue("EstimatedSize", (int)(DirSize(Dir) / 1024), RegistryValueKind.DWord);
            }
            using (var c = Registry.CurrentUser.CreateSubKey(@"Software\Classes"))
            {
                c.CreateSubKey(".epic").SetValue("", "EPICPDF.Design");
                var d = c.CreateSubKey("EPICPDF.Design"); d.SetValue("", "EPIC PDF design");
                d.CreateSubKey("DefaultIcon").SetValue("", $"\"{Exe}\",0");
                d.CreateSubKey(@"shell\open\command").SetValue("", $"\"{Exe}\" \"%1\"");
                var p = c.CreateSubKey("EPICPDF.Document"); p.SetValue("", "PDF (EPIC PDF)");
                p.CreateSubKey("DefaultIcon").SetValue("", $"\"{Exe}\",0");
                p.CreateSubKey(@"shell\open\command").SetValue("", $"\"{Exe}\" \"%1\"");
                c.CreateSubKey(@".pdf\OpenWithProgids").SetValue("EPICPDF.Document", new byte[0], RegistryValueKind.None);
                var w = c.CreateSubKey("EPICPDF.Writing"); w.SetValue("", "Document (EPIC PDF)");
                w.CreateSubKey("DefaultIcon").SetValue("", $"\"{Exe}\",0");
                w.CreateSubKey(@"shell\open\command").SetValue("", $"\"{Exe}\" \"%1\"");
                foreach (var ext in new[] { ".docx", ".docm", ".dotx" }) c.CreateSubKey(ext + @"\OpenWithProgids").SetValue("EPICPDF.Writing", new byte[0], RegistryValueKind.None);
                // spreadsheets (2.11): EPIC's own kind opens here; the common kinds only gain an "Open with" entry
                c.CreateSubKey(".epicsheet").SetValue("", "EPICPDF.Sheet");
                var sh = c.CreateSubKey("EPICPDF.Sheet"); sh.SetValue("", "Spreadsheet (EPIC PDF)");
                sh.CreateSubKey("DefaultIcon").SetValue("", $"\"{Exe}\",0");
                sh.CreateSubKey(@"shell\open\command").SetValue("", $"\"{Exe}\" \"%1\"");
                foreach (var ext in new[] { ".xlsx", ".csv", ".tsv" }) c.CreateSubKey(ext + @"\OpenWithProgids").SetValue("EPICPDF.Sheet", new byte[0], RegistryValueKind.None);
            }
            // the agreement was accepted on the first page, so the app does not ask again
            // (a /quiet install shows no page: the app asks on its first start instead)
            if (agreed)
            {
                using (var t = Registry.CurrentUser.CreateSubKey(TermsKey))
                {
                    t.SetValue("TermsVersion", TermsVersion(), RegistryValueKind.DWord);
                    t.SetValue("TermsAcceptedAt", DateTime.UtcNow.ToString("o"));
                }
            }
            SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero); // file types changed

            if (!quiet && MessageBox.Show($"{Name} is installed. Open it now?", Name + " Setup", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                Process.Start(new ProcessStartInfo(Exe) { UseShellExecute = true });
            return 0;
        }

        const string TermsKey = @"Software\EPIC PDF";

        static string Resource(string name)
        {
            using (var st = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            using (var r = new StreamReader(st, System.Text.Encoding.UTF8)) return r.ReadToEnd();
        }

        static int TermsVersion()
        {
            int v; return int.TryParse(Resource("termsversion.txt").Trim(), out v) ? v : 1;
        }

        // The first page: what will be installed, the User Agreement and Privacy Policy to read, and a box to tick.
        static bool Agree()
        {
            var text = Resource("agreement.txt").Replace("\r\n", "\n").Replace("\n", "\r\n");
            using (var f = new Form())
            {
                f.Text = Name + " Setup";
                f.StartPosition = FormStartPosition.CenterScreen;
                f.FormBorderStyle = FormBorderStyle.FixedDialog;
                f.MinimizeBox = false; f.MaximizeBox = false;
                f.AutoScaleMode = AutoScaleMode.Dpi;
                f.Font = new System.Drawing.Font("Segoe UI", 9f);
                f.ClientSize = new System.Drawing.Size(700, 600);
                var head = new Label { Left = 16, Top = 14, Width = 668, Height = 26, Text = "Install " + Name + " " + Version, Font = new System.Drawing.Font("Segoe UI", 13f, System.Drawing.FontStyle.Bold) };
                var info = new Label { Left = 16, Top = 44, Width = 668, Height = 52, Text = "It is free and goes in:\r\n" + Dir + "\r\nNo administrator rights are needed. It uses the WebView2 runtime that is built into Windows 10 and 11." };
                var ask = new Label { Left = 16, Top = 102, Width = 668, Height = 20, Text = "Please read the User Agreement and the Privacy Policy:" };
                var box = new TextBox { Left = 16, Top = 124, Width = 668, Height = 376, Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical, Text = text, BackColor = System.Drawing.Color.White, TabStop = false };
                var tick = new CheckBox { Left = 16, Top = 510, Width = 668, Height = 24, Text = "I have read and agree to the User Agreement and the Privacy Policy" };
                var go = new Button { Left = 468, Top = 552, Width = 104, Height = 32, Text = "Install", Enabled = false, DialogResult = DialogResult.OK };
                var no = new Button { Left = 580, Top = 552, Width = 104, Height = 32, Text = "Cancel", DialogResult = DialogResult.Cancel };
                tick.CheckedChanged += (s, e) => go.Enabled = tick.Checked;
                f.Controls.AddRange(new Control[] { head, info, ask, box, tick, go, no });
                f.AcceptButton = go; f.CancelButton = no;
                f.Shown += (s, e) => { box.Select(0, 0); tick.Focus(); };
                return f.ShowDialog() == DialogResult.OK && tick.Checked;
            }
        }

        static int Uninstall(bool quiet)
        {
            if (!quiet && MessageBox.Show($"Remove {Name} from this PC?\n\nYour designs and PDFs are not touched.", Name, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 1;
            CloseRunning();
            foreach (var l in new[] { StartLink, DeskLink }) { try { File.Delete(l); } catch { } }
            Registry.CurrentUser.DeleteSubKeyTree(Key, false);
            Registry.CurrentUser.DeleteSubKeyTree(TermsKey, false);
            using (var c = Registry.CurrentUser.OpenSubKey(@"Software\Classes", true))
            {
                if (c != null)
                {
                    c.DeleteSubKeyTree("EPICPDF.Design", false);
                    c.DeleteSubKeyTree("EPICPDF.Document", false);
                    using (var e = c.OpenSubKey(".epic", true)) if (e != null && (e.GetValue("") as string) == "EPICPDF.Design") c.DeleteSubKeyTree(".epic", false);
                    using (var o = c.OpenSubKey(@".pdf\OpenWithProgids", true)) o?.DeleteValue("EPICPDF.Document", false);
                    c.DeleteSubKeyTree("EPICPDF.Writing", false);
                    foreach (var ext in new[] { ".docx", ".docm", ".dotx" }) using (var o = c.OpenSubKey(ext + @"\OpenWithProgids", true)) o?.DeleteValue("EPICPDF.Writing", false);
                    c.DeleteSubKeyTree("EPICPDF.Sheet", false);
                    using (var e = c.OpenSubKey(".epicsheet", true)) if (e != null && (e.GetValue("") as string) == "EPICPDF.Sheet") c.DeleteSubKeyTree(".epicsheet", false);
                    foreach (var ext in new[] { ".xlsx", ".csv", ".tsv" }) using (var o = c.OpenSubKey(ext + @"\OpenWithProgids", true)) o?.DeleteValue("EPICPDF.Sheet", false);
                }
            }
            SHChangeNotify(0x08000000, 0, IntPtr.Zero, IntPtr.Zero);
            // this program is inside the folder, so remove the folder a moment after it exits
            Process.Start(new ProcessStartInfo("cmd.exe", $"/c timeout /t 2 /nobreak >nul & rmdir /s /q \"{Dir}\"") { CreateNoWindow = true, UseShellExecute = false });
            if (!quiet) MessageBox.Show($"{Name} has been removed.", Name, MessageBoxButtons.OK, MessageBoxIcon.Information);
            return 0;
        }

        static void Shortcut(string link, string target)
        {
            var shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            dynamic shell = Activator.CreateInstance(shellType);
            dynamic s = shell.CreateShortcut(link);
            s.TargetPath = target;
            s.WorkingDirectory = Path.GetDirectoryName(target);
            s.IconLocation = target + ",0";
            s.Description = "Design, edit PDFs, write and present";
            s.Save();
        }

        static long DirSize(string d) => new DirectoryInfo(d).EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length);
    }
}
