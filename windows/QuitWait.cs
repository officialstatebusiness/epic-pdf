// What the Windows app does while it waits for the editor's answer to "may I close?" The same rule as the Mac app's.
// Plain C#, so tests/ checks it on any system.
using System;

namespace EpicPDF;

public static class QuitWait
{
    public enum Step { Wait, MoveOn, Ask }
    public static readonly TimeSpan Quiet = TimeSpan.FromSeconds(8);

    /// A page with a desktop call running (a save being written), or heard from in the last 8 seconds, is working: wait,
    /// for as long as that takes. A silent page is stuck: with nothing unsaved it is let go, with unsaved work the
    /// person is asked.
    public static Step Next(int callsRunning, TimeSpan silentFor, bool edited) =>
        callsRunning > 0 || silentFor < Quiet ? Step.Wait : edited ? Step.Ask : Step.MoveOn;
}
