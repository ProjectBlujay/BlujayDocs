# Captures one program's own window to a PNG, never the desktop: starts the program, finds its visible top-level window
# by the process it started, waits for it to draw, and copies the window with PrintWindow's PW_RENDERFULLCONTENT, which
# includes Direct3D's content, cropped to its client area. Then it ends the program. A console program runs in a
# new Windows Terminal window of its own, found by its title, since the old console window draws box and graph
# characters wrongly, sized in pixels to the frame given so its picture matches the windowed demos'. Windows only;
# scripts/capture-demos.ts runs it.
#
#     powershell -File capture-window.ps1 -Program <exe> -Output <png> [-Arguments <text>] [-Frame 1920,1127] [-WaitMs 2500]
#     powershell -File capture-window.ps1 -Program <exe> -Output <png> -Terminal <title> [-Frame 1920,1127]
param(
    [Parameter(Mandatory)] [string] $Program,
    [Parameter(Mandatory)] [string] $Output,
    [string] $Terminal = '',
    [string] $Frame = '1920,1127',
    [string] $Arguments = '',
    [int] $WaitMs = 2500
)

$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class WindowCapture
{
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
    delegate bool EnumProc(IntPtr window, IntPtr parameter);

    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr parameter);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [StructLayout(LayoutKind.Sequential)] public struct Corner { public int X, Y; }
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr window, ref Corner corner);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr window, IntPtr dc, uint flags);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window, uint command);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out Rect rect, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, System.Text.StringBuilder text, int count);

    /// The visible top-level window whose title is the one given, or zero.
    public static IntPtr FindWindowTitled(string title)
    {
        IntPtr found = IntPtr.Zero;
        EnumWindows((window, _) =>
        {
            var text = new System.Text.StringBuilder(256);
            GetWindowText(window, text, text.Capacity);
            if (IsWindowVisible(window) && text.ToString() == title) { found = window; return false; }
            return true;
        }, IntPtr.Zero);
        return found;
    }

    /// Sizes the window so the frame the user sees (DWM's extended frame bounds, without the invisible resize borders)
    /// is the width and height given, in pixels.
    public static void Resize(IntPtr window, int width, int height)
    {
        Rect outer, frame;
        GetWindowRect(window, out outer);
        if (DwmGetWindowAttribute(window, 9, out frame, Marshal.SizeOf(typeof(Rect))) != 0) frame = outer;
        int borderX = (outer.Right - outer.Left) - (frame.Right - frame.Left);
        int borderY = (outer.Bottom - outer.Top) - (frame.Bottom - frame.Top);
        SetWindowPos(window, IntPtr.Zero, 0, 0, width + borderX, height + borderY, 0x0002 | 0x0004);   // No move, no z-order.
    }

    /// Asks the window to close, as its close button does.
    public static void Close(IntPtr window)
    {
        PostMessage(window, 0x0010, IntPtr.Zero, IntPtr.Zero);
    }

    /// The largest visible, unowned top-level window of any of the processes, or zero.
    public static IntPtr FindWindow(uint[] processIds)
    {
        var ids = new HashSet<uint>(processIds);
        IntPtr best = IntPtr.Zero;
        long bestArea = 0;
        EnumWindows((window, _) =>
        {
            uint id;
            GetWindowThreadProcessId(window, out id);
            if (!ids.Contains(id) || !IsWindowVisible(window) || GetWindow(window, 4) != IntPtr.Zero) return true;
            Rect rect;
            GetWindowRect(window, out rect);
            long area = (long)(rect.Right - rect.Left) * (rect.Bottom - rect.Top);
            if (area > bestArea) { best = window; bestArea = area; }
            return true;
        }, IntPtr.Zero);
        return best;
    }

    /// The window as drawn, cropped to what the program itself draws (its client area, without the title bar, since the
    /// site frames each picture as a window of its own), saved as a PNG. False
    /// when every pixel came out the same, as a window that drew nothing, or that PrintWindow couldn't read, does.
    public static bool Save(IntPtr window, string path)
    {
        Rect outer, client;
        var corner = new Corner();
        GetWindowRect(window, out outer);
        GetClientRect(window, out client);
        ClientToScreen(window, ref corner);
        int width = outer.Right - outer.Left, height = outer.Bottom - outer.Top;
        using (var full = new Bitmap(width, height, PixelFormat.Format32bppArgb))
        {
            using (var graphics = Graphics.FromImage(full))
            {
                IntPtr dc = graphics.GetHdc();
                PrintWindow(window, dc, 2);
                graphics.ReleaseHdc(dc);
            }
            var crop = new Rectangle(corner.X - outer.Left, corner.Y - outer.Top, client.Right, client.Bottom);
            using (var cropped = full.Clone(crop, PixelFormat.Format24bppRgb))
            {
                cropped.Save(path, ImageFormat.Png);
                Color first = cropped.GetPixel(0, cropped.Height / 2);
                for (int y = 0; y < cropped.Height; y += 7)
                    for (int x = 0; x < cropped.Width; x += 7)
                        if (cropped.GetPixel(x, y) != first) return true;
                return false;
            }
        }
    }
}
'@

if ($Terminal) {
    $since = Get-Date
    Start-Process -FilePath 'wt.exe' -ArgumentList @('-w', 'new', 'new-tab', '--title', $Terminal, '--suppressApplicationTitle', "`"$Program`"")
    try {
        $window = [IntPtr]::Zero
        $deadline = (Get-Date).AddSeconds(30)
        while ($window -eq [IntPtr]::Zero -and (Get-Date) -lt $deadline) {
            Start-Sleep -Milliseconds 250
            $window = [WindowCapture]::FindWindowTitled($Terminal)
        }
        if ($window -eq [IntPtr]::Zero) { throw "No Windows Terminal window titled $Terminal showed in 30 seconds." }

        $name = [IO.Path]::GetFileName($Program)
        $process = Get-CimInstance Win32_Process -Filter "Name = '$name'" | Where-Object { $_.CreationDate -ge $since.AddSeconds(-1) } | Select-Object -First 1
        if (-not $process) { throw "$name didn't start in the terminal." }

        $width, $height = $Frame.Split(',') | ForEach-Object { [int]$_ }
        [WindowCapture]::Resize($window, $width, $height)

        Start-Sleep -Milliseconds $WaitMs

        if (-not [WindowCapture]::Save($window, $Output)) { throw "The terminal window came out a single color: not used." }
    } finally {
        if ($process) { Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue }
        Start-Sleep -Milliseconds 300
        if ($window -ne [IntPtr]::Zero) { [WindowCapture]::Close($window) }
    }
    exit 0
}

$start = @{ FilePath = $Program; WorkingDirectory = (Split-Path $Program); PassThru = $true }
if ($Arguments) { $start.ArgumentList = $Arguments }
$started = Start-Process @start

# The program and everything it started.
function Get-Family([int] $Root) {
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId
    $family = @($Root)
    do {
        $count = $family.Count
        $family = @($family + ($all | Where-Object { $family -contains $_.ParentProcessId } | ForEach-Object { [int]$_.ProcessId }) | Sort-Object -Unique)
    } while ($family.Count -ne $count)
    return $family
}

try {
    $window = [IntPtr]::Zero
    $deadline = (Get-Date).AddSeconds(30)
    while ($window -eq [IntPtr]::Zero -and (Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 250
        if ($started.HasExited) { throw "$Program exited (code $($started.ExitCode)) before it showed a window." }
        $window = [WindowCapture]::FindWindow([uint32[]](Get-Family $started.Id))
    }
    if ($window -eq [IntPtr]::Zero) { throw "$Program showed no window in 30 seconds." }
    if ($PSBoundParameters.ContainsKey('Frame')) {
        $width, $height = $Frame.Split(',') | ForEach-Object { [int]$_ }
        [WindowCapture]::Resize($window, $width, $height)
    }

    Start-Sleep -Milliseconds $WaitMs

    if (-not [WindowCapture]::Save($window, $Output)) { throw "$Program's window came out a single color: not used." }
} finally {
    foreach ($id in (Get-Family $started.Id)) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
}
