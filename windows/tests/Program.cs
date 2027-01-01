// dotnet run (from EpicPDF/windows/tests): the page may have a file written only where the person chose it, or
// inside EPIC PDF's own folders. Paths are built for the system the checks run on.
using EpicPDF;

var root = Path.Combine(Path.GetTempPath(), "epic-gate-" + Guid.NewGuid().ToString("N"));
string P(params string[] parts) => Path.Combine(new[] { root }.Concat(parts).ToArray());
var own = new[] { P("Documents", "EPIC PDF"), P("AppData", "EPIC PDF") };
var chosen = WriteGate.Remember(new List<string>(), new[] { P("Work", "Report.epic"), "relative.epic", "" });
int failed = 0, passed = 0;
void Need(bool ok, string what) { if (ok) passed++; else { failed++; Console.WriteLine("FAIL " + what); } }

Need(chosen.Count == 1, "only full paths are remembered");
Need(WriteGate.MayWrite(P("Work", "Report.epic"), chosen, own), "a chosen file");
Need(WriteGate.MayWrite(P("Work", ".", "Report.epic"), chosen, own), "a chosen file, spelled another way");
Need(WriteGate.MayWrite(P("Documents", "EPIC PDF", "New.epic"), chosen, own), "a file in the designs folder");
Need(WriteGate.MayWrite(P("AppData", "EPIC PDF", "copies", "a.json"), chosen, own), "a file deeper in the support folder");
Need(WriteGate.MayFill(P("Documents", "EPIC PDF"), own), "saving into the designs folder with no dialog");
Need(!WriteGate.MayWrite(P("Work", "Other.epic"), chosen, own), "another file beside a chosen one");
Need(!WriteGate.MayWrite(P("Documents", "EPIC PDF", "..", "Secrets.txt"), chosen, own), "'..' out of the designs folder");
Need(!WriteGate.MayWrite(P("Documents", "EPIC PDF 2", "a.epic"), chosen, own), "a folder whose name only starts the same");
Need(!WriteGate.MayWrite(P("Documents", "EPIC PDF"), chosen, own), "the designs folder itself");
Need(!WriteGate.MayWrite("Report.epic", chosen, own), "a relative path");
Need(!WriteGate.MayWrite(P(".profile"), chosen, own), "a file in the home folder");
Need(!WriteGate.MayWrite(null, chosen, own), "no path");
Need(!WriteGate.MayFill(P("Desktop"), own), "the Desktop with no dialog");
Need(!WriteGate.MayFill(P("Documents"), own), "Documents with no dialog");
Need(!WriteGate.MayFill(Path.GetPathRoot(root), new[] { Path.GetPathRoot(root) }), "a whole drive is never an own folder");
// links inside an own folder that lead out of it do not count as inside (a folder link to a new file and to an
// existing one, a file link, a link that leads nowhere); a chosen file reached through a link to its folder is the same
Directory.CreateDirectory(own[0]); Directory.CreateDirectory(P("Work"));
File.WriteAllText(P("Work", "Secret.txt"), "x");
Directory.CreateSymbolicLink(P("Documents", "EPIC PDF", "out"), P("Work"));
File.CreateSymbolicLink(P("Documents", "EPIC PDF", "notes.epic"), P("Work", "Secret.txt"));
File.CreateSymbolicLink(P("Documents", "EPIC PDF", "gone.epic"), P("nowhere", "x"));
Directory.CreateSymbolicLink(P("WorkLink"), P("Work"));
Need(!WriteGate.MayWrite(P("Documents", "EPIC PDF", "out", "x.epic"), chosen, own), "a folder link out of the designs folder, to a new file");
Need(!WriteGate.MayWrite(P("Documents", "EPIC PDF", "out", "Secret.txt"), chosen, own), "a folder link out of the designs folder, to a file that is there");
Need(!WriteGate.MayWrite(P("Documents", "EPIC PDF", "notes.epic"), chosen, own), "a file link out of the designs folder");
Need(!WriteGate.MayWrite(P("Documents", "EPIC PDF", "gone.epic"), chosen, own), "a link that leads nowhere");
Need(!WriteGate.MayFill(P("Documents", "EPIC PDF", "out"), own), "saving with no dialog into a folder link that leads out");
Need(WriteGate.MayWrite(P("WorkLink", "Report.epic"), chosen, own), "a chosen file reached through a link to its folder");
Need(WriteGate.Clean(P("Documents", "EPIC PDF", "out", "x.epic")) == WriteGate.Clean(P("Work", "x.epic")), "a link is followed to where it really leads");
// a link whose destination goes through more links: every one of them is followed
Directory.CreateDirectory(P("Work", "mid", "deep"));
Directory.CreateSymbolicLink(Path.Combine(own[0], "c"), P("Work"));
Directory.CreateSymbolicLink(Path.Combine(own[0], "b"), Path.Combine(own[0], "c", "mid"));
Directory.CreateSymbolicLink(Path.Combine(own[0], "a"), Path.Combine(own[0], "b", "deep"));
Need(!WriteGate.MayWrite(Path.Combine(own[0], "a", "x.epic"), chosen, own), "links leading on through more links out of the own folder");

// saving: whole files only, nothing left beside them, a link stays a link
var wd = P("Work", "save"); Directory.CreateDirectory(wd);
var doc = Path.Combine(wd, "a.epic");
SafeFile.Write(doc, new byte[] { 1, 2, 3 });
Need(File.ReadAllBytes(doc).SequenceEqual(new byte[] { 1, 2, 3 }), "a new file is written");
SafeFile.Write(doc, new byte[] { 9 });
Need(File.ReadAllBytes(doc).SequenceEqual(new byte[] { 9 }), "a shorter save takes the whole place of the old one");
File.CreateSymbolicLink(Path.Combine(wd, "link.epic"), doc);
SafeFile.Write(Path.Combine(wd, "link.epic"), new byte[] { 7, 7 });
Need(new FileInfo(Path.Combine(wd, "link.epic")).LinkTarget != null && File.ReadAllBytes(doc).SequenceEqual(new byte[] { 7, 7 }), "saving through a link writes the file it leads to");
var stopped = false; try { SafeFile.Write(Path.Combine(wd, "no-such-folder", "x"), new byte[] { 1 }); } catch (IOException) { stopped = true; }
Need(stopped, "a folder that is not there is an error");
stopped = false; try { SafeFile.Write(wd, new byte[] { 1 }); } catch (IOException) { stopped = true; }
Need(stopped && Directory.Exists(wd), "a folder is never replaced by a file");
Need(Directory.GetFiles(wd).Length == 2, "no half-written files are left behind");
try { Directory.Delete(root, true); } catch { }

// closing the window: waiting for the editor's answer
Need(QuitWait.Next(1, TimeSpan.FromMinutes(5), true) == QuitWait.Step.Wait, "a save being written is waited for, however long");
Need(QuitWait.Next(0, TimeSpan.FromSeconds(7.9), true) == QuitWait.Step.Wait, "a page heard from lately is waited for");
Need(QuitWait.Next(0, TimeSpan.FromSeconds(8), false) == QuitWait.Step.MoveOn, "a silent page with nothing unsaved is let go");
Need(QuitWait.Next(0, TimeSpan.FromSeconds(8), true) == QuitWait.Step.Ask, "a silent page with unsaved work: the person decides");

// remembering: newest last, no doubles, at most 2000
var many = WriteGate.Remember(new List<string>(), Enumerable.Range(0, 2100).Select(i => P("f" + i)));
WriteGate.Remember(many, new[] { P("f500") });
Need(many.Count == 2000 && many[^1] == WriteGate.Clean(P("f500")) && many.Count(x => x == WriteGate.Clean(P("f500"))) == 1, "remembered list: newest last, no doubles, 2000 at most");

// page sizes: every page gets its own, cut from the sheet's top left, and nothing already in the file is changed
string Pdf(params string[] objects)
{
    var b = new System.Text.StringBuilder("%PDF-1.4\n"); var at = new List<int>();
    for (var i = 0; i < objects.Length; i++) { at.Add(b.Length); b.Append($"{i + 1} 0 obj\n{objects[i]}\nendobj\n"); }
    var table = b.Length;
    b.Append($"xref\n0 {objects.Length + 1}\n0000000000 65535 f \n");
    foreach (var o in at) b.Append($"{o:D10} 00000 n \n");
    return b.Append($"trailer\n<</Size {objects.Length + 1}\n/Root 1 0 R>>\nstartxref\n{table}\n%%EOF\n").ToString();
}
string Sized(string pdf, params (double, double)[] sizes)
{
    try { return System.Text.Encoding.Latin1.GetString(PdfSizes.Set(System.Text.Encoding.Latin1.GetBytes(pdf), sizes)); }
    catch (Exception e) { return "ERROR " + e.Message; }
}
const string Sheet = "/MediaBox [0 0 600 525]";
var three = Pdf("<</Type /Catalog /Pages 2 0 R>>", "<</Type /Pages /Count 3 /Kids [3 0 R 6 0 R]>>", "<</Type /Pages /Count 2 /Kids [4 0 R 5 0 R]>>",
    $"<</Type /Page {Sheet} /Parent 3 0 R>>", $"<</Type /Page {Sheet} /Parent 3 0 R>>", $"<</Type /Page {Sheet} /Parent 2 0 R>>");
var cut = Sized(three, (800, 600), (400, 700), (333, 200.5));
Need(cut.StartsWith(three), "page sizes: the printed file is kept byte for byte");
var added = cut.StartsWith(three) ? cut[three.Length..] : "";
Need(added.Contains("4 0 obj\n<</Type /Page /MediaBox [0 75 600 525] /Parent 3 0 R>>"), "page sizes: a wide page");
Need(added.Contains("5 0 obj\n<</Type /Page /MediaBox [0 0 300 525] /Parent 3 0 R>>"), "page sizes: a tall page");
Need(added.Contains("6 0 obj\n<</Type /Page /MediaBox [0 374.625 249.75 525] /Parent 2 0 R>>"), "page sizes: a page that is not whole points");
Need(new[] { 4, 5, 6 }.All(n => added.Contains($"\n{n} 1\n{cut.LastIndexOf($"{n} 0 obj"):D10} 00000 n \n")), "page sizes: the new table points at the new pages");
Need(cut.EndsWith($"startxref\n{cut.LastIndexOf("\nxref\n") + 1}\n%%EOF\n") && added.Contains($"/Prev {three.LastIndexOf("\nxref\n") + 1}>>"), "page sizes: the end points at the new table, and that at the old");
Need(Sized(three, (800, 600), (400, 700)) == "ERROR The PDF came out with 3 pages instead of 2.", "page sizes: a spilled page is an error, not a wrong file");
Need(Sized("not a PDF", (1, 1), (2, 2)).StartsWith("ERROR The PDF could not be given its page sizes"), "page sizes: a file it does not understand is an error");

Console.WriteLine(failed == 0 ? $"PASS: write gate, {passed} checks" : $"FAIL: write gate, {passed} passed, {failed} failed");
return failed == 0 ? 0 : 1;
