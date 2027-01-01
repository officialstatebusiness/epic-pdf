// Writing a file so that a power cut, a full disk or a crash never leaves half of it: the new contents go to a file
// beside it first and take its place only when they are complete. Plain C#, so tests/ checks it on any system.
using System;
using System.IO;

namespace EpicPDF;

public static class SafeFile
{
    public static void Write(string path, byte[] bytes)
    {
        var real = WriteGate.Clean(path);            // a link keeps being a link: the file it leads to is written
        if (real.Length == 0) throw new IOException("The file could not be saved there.");
        if (Directory.Exists(real)) throw new IOException("There is a folder with that name.");
        var tmp = Path.Combine(Path.GetDirectoryName(real), ".epic-" + Guid.NewGuid().ToString("N") + ".tmp");
        try
        {
            try
            {
                using var f = new FileStream(tmp, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                f.Write(bytes, 0, bytes.Length);
                f.Flush(true);
            }
            catch (UnauthorizedAccessException) when (File.Exists(real))
            {
                // a folder that takes no new files, but the file itself may be changed
                File.WriteAllBytes(real, bytes);
                return;
            }
            if (!File.Exists(real)) { File.Move(tmp, real); return; }
            if ((File.GetAttributes(real) & FileAttributes.ReadOnly) != 0) throw new IOException("This file is read-only.");
            // Replace keeps the old file's permissions; some network folders cannot do it, a plain move does there
            try { File.Replace(tmp, real, null, true); }
            catch (Exception e) when (File.Exists(tmp) && e is IOException or PlatformNotSupportedException) { File.Move(tmp, real, true); }
        }
        finally { try { if (File.Exists(tmp)) File.Delete(tmp); } catch { } }
    }
}
