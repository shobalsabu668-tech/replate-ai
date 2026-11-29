param(
  [Parameter(Mandatory = $true)][string]$Action,
  [int]$ProcId = 0,
  [int]$X = 0,
  [int]$Y = 0,
  [string]$Text = ""
)
# Small window helper for the demo recorder: find the Brave window of one process,
# keep it on top, read its visible bounds, and park the mouse pointer.
Add-Type @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class W {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc f, IntPtr p);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint f);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out RECT r, int size);
  public static IntPtr Find(uint want) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, p) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid != want || !IsWindowVisible(h)) return true;
      var c = new StringBuilder(256); GetClassName(h, c, 256);
      var t = new StringBuilder(512); GetWindowText(h, t, 512);
      if (c.ToString() == "Chrome_WidgetWin_1" && t.Length > 0) { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@

function Get-Bounds($h) {
  $r = New-Object W+RECT
  [void][W]::DwmGetWindowAttribute($h, 9, [ref]$r, 16) # DWMWA_EXTENDED_FRAME_BOUNDS
  return "$($r.L),$($r.T),$($r.R),$($r.B)"
}

switch ($Action) {
  "cursor" { [void][W]::SetCursorPos($X, $Y); "ok" }
  "fg" { "{0}" -f [W]::GetForegroundWindow() }
  default {
    $h = [W]::Find([uint32]$ProcId)
    if ($h -eq [IntPtr]::Zero) { "none"; break }
    if ($Action -eq "top") {
      # HWND_TOPMOST = -1; SWP_NOMOVE|SWP_NOSIZE|SWP_SHOWWINDOW = 0x2|0x1|0x40
      [void][W]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x43)
      [void][W]::SetForegroundWindow($h)
      Start-Sleep -Milliseconds 150
    }
    if ($Action -eq "untop") { [void][W]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x43) }
    if ($Action -eq "type") {
      # Type into Brave's address bar like a person: Ctrl+L, the text, Enter.
      # Every key is sent only while this Brave window is the foreground window.
      Add-Type -AssemblyName System.Windows.Forms
      $rnd = New-Object System.Random
      $keys = @("^l") + ($Text.ToCharArray() | ForEach-Object {
        $c = [string]$_
        if ("+^%~(){}[]".Contains($c)) { "{" + $c + "}" } else { $c }
      }) + @("{ENTER}")
      $i = 0
      foreach ($k in $keys) {
        if ([W]::GetForegroundWindow() -ne $h) { "abort at $i"; exit 3 }
        [System.Windows.Forms.SendKeys]::SendWait($k)
        $i++
        if ($k -eq "^l") { Start-Sleep -Milliseconds 350 }
        elseif ($k -eq "{ENTER}") { }
        else { Start-Sleep -Milliseconds ($rnd.Next(70, 150)) }
        if ($i -eq $keys.Count - 1) { Start-Sleep -Milliseconds 450 }
      }
      "typed $i"
      break
    }
    $fg = [W]::GetForegroundWindow()
    "hwnd={0} fg={1} bounds={2}" -f $h, ($fg -eq $h), (Get-Bounds $h)
  }
}
