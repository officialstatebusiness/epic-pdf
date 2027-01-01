using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace EpicPDF;

/// Not every version of the web engine can print pages of different sizes into one PDF. So they are all printed on a
/// sheet that fits the largest, each page in the sheet's top left corner, and this gives every page its own size
/// afterwards. The file is only added to, as the format allows: nothing that was printed is rewritten.
static class PdfSizes
{
    public const double Pt = 72.0 / 96.0;   // points in a CSS pixel

    /// `sizes` are in CSS pixels, one for each page in order.
    public static byte[] Set(byte[] pdf, IReadOnlyList<(double w, double h)> sizes)
    {
        var s = Encoding.Latin1.GetString(pdf);          // one char per byte, so places in the text are places in the file
        var at = long.Parse(Need(Regex.Match(s, @"startxref\s+(\d+)\s+%%EOF\s*$"), "its end").Groups[1].Value);
        var (offsets, trailer) = Table(s, (int)at);
        string Obj(int n)
        {
            var start = offsets.TryGetValue(n, out var o) ? o : throw Odd("object " + n);
            var head = Need(new Regex(@"\G\s*" + n + @" 0 obj\s*").Match(s, start), "object " + n);
            var end = s.IndexOf("endobj", head.Index + head.Length, StringComparison.Ordinal);
            return end < 0 ? throw Odd("object " + n) : s[(head.Index + head.Length)..end].TrimEnd();
        }
        int Ref(string dict, string key) => int.Parse(Need(Regex.Match(dict, "/" + key + @"\s+(\d+) 0 R"), key).Groups[1].Value);

        var pages = new List<(int n, string dict)>();
        void Walk(int n, int depth)
        {
            if (depth > 40) throw Odd("its page list");
            var d = Obj(n);
            if (!Regex.IsMatch(d, @"/Type\s*/Pages\b")) { pages.Add((n, d)); return; }
            var kids = Need(Regex.Match(d, @"/Kids\s*\[([^\]]*)\]"), "its page list").Groups[1].Value;
            foreach (Match k in Regex.Matches(kids, @"(\d+) 0 R")) Walk(int.Parse(k.Groups[1].Value), depth + 1);
        }
        Walk(Ref(Obj(Ref(trailer, "Root")), "Pages"), 0);
        if (pages.Count != sizes.Count) throw new Exception($"The PDF came out with {pages.Count} pages instead of {sizes.Count}.");

        var add = new StringBuilder("\n");
        var rows = new SortedDictionary<int, int>();
        var box = new Regex(@"/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]");
        for (var i = 0; i < pages.Count; i++)
        {
            var (n, d) = pages[i];
            var m = Need(box.Match(d), "a page's size");
            double left = Number(m.Groups[1].Value), top = Number(m.Groups[4].Value);
            var own = $"/MediaBox [{Text(left)} {Text(top - sizes[i].h * Pt)} {Text(left + sizes[i].w * Pt)} {Text(top)}]";
            rows[n] = pdf.Length + add.Length;
            add.Append(n).Append(" 0 obj\n").Append(d.Remove(m.Index, m.Length).Insert(m.Index, own)).Append("\nendobj\n");
        }
        var table = pdf.Length + add.Length;
        add.Append("xref\n");
        foreach (var (n, o) in rows) add.Append(n).Append(" 1\n").Append(o.ToString("D10")).Append(" 00000 n \n");
        var tail = Regex.Replace(trailer, @"/Prev\s+\d+", "");
        add.Append("trailer\n").Append(tail.Insert(tail.LastIndexOf(">>", StringComparison.Ordinal), "\n/Prev " + at)).Append("\nstartxref\n").Append(table).Append("\n%%EOF\n");
        return pdf.Concat(Encoding.Latin1.GetBytes(add.ToString())).ToArray();
    }

    static (Dictionary<int, int>, string) Table(string s, int at)
    {
        var offsets = new Dictionary<int, int>();
        var p = at < s.Length ? new Regex(@"\Gxref\s+").Match(s, at) : Match.Empty;
        var i = Need(p, "its table").Index + p.Length;
        var part = new Regex(@"\G(\d+) (\d+)\s+");
        var row = new Regex(@"\G(\d{10}) \d{5} ([nf])\s+");
        for (var m = part.Match(s, i); m.Success; m = part.Match(s, i))
        {
            i += m.Length;
            int first = int.Parse(m.Groups[1].Value), count = int.Parse(m.Groups[2].Value);
            for (var k = 0; k < count; k++)
            {
                var r = Need(row.Match(s, i), "its table");
                i += r.Length;
                if (r.Groups[2].Value == "n") offsets[first + k] = int.Parse(r.Groups[1].Value);
            }
        }
        var t = Need(new Regex(@"\Gtrailer\s*(<<.*?>>)\s*startxref", RegexOptions.Singleline).Match(s, i), "its trailer");
        return (offsets, t.Groups[1].Value);
    }

    static double Number(string t) => double.Parse(t, CultureInfo.InvariantCulture);
    static string Text(double v) => Math.Round(v, 3).ToString("0.###", CultureInfo.InvariantCulture);
    static Match Need(Match m, string what) => m.Success ? m : throw Odd(what);
    static Exception Odd(string what) => new("The PDF could not be given its page sizes (" + what + " was not as expected).");
}
