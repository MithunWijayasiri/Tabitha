# Real mouse and keyboard for chrome.js. One command per stdin line, one reply per stdout line.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class U {
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
  [DllImport("user32.dll")] static extern ushort MapVirtualKey(uint code, uint type);
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, I[] i, int size);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int t, uint f);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p);
  // Win32 INPUT, x64 layout: mouse and keyboard fields share the union at offset 8.
  [StructLayout(LayoutKind.Explicit, Size = 40)] public struct I {
    [FieldOffset(0)] public uint type;
    [FieldOffset(8)] public int dx; [FieldOffset(12)] public int dy; [FieldOffset(20)] public uint mouseFlags;
    [FieldOffset(8)] public ushort key; [FieldOffset(10)] public ushort scan; [FieldOffset(12)] public uint keyFlags;
  }
  // One SendInput call is atomic: the user's own mouse and keys cannot land between its events.
  static void Send(I[] events) {
    if (SendInput((uint)events.Length, events, 40) != events.Length) throw new Exception("SendInput was blocked");
  }
  static I Mouse(int x, int y, uint flags) {
    int left = GetSystemMetrics(76), top = GetSystemMetrics(77), w = GetSystemMetrics(78), h = GetSystemMetrics(79);
    I i = new I();
    i.dx = (int)(((x - left) * 65536L + 32768) / w);
    i.dy = (int)(((y - top) * 65536L + 32768) / h);
    i.mouseFlags = 0xC000 | flags;
    return i;
  }
  public static void Move(int x, int y) { Send(new[] { Mouse(x, y, 1) }); }
  // down is the button's press flag; its release flag is the next bit.
  public static void Click(int x, int y, uint down) {
    Send(new[] { Mouse(x, y, 1), Mouse(x, y, 1 | down), Mouse(x, y, 1 | down << 1) });
  }
  static I Key(ushort key, ushort scan, uint flags) {
    I i = new I(); i.type = 1; i.key = key; i.scan = scan; i.keyFlags = flags;
    return i;
  }
  public static void Keys(ushort[] keys) {
    I[] events = new I[keys.Length * 2];
    for (int n = 0; n < keys.Length; n++) {
      // The page's KeyboardEvent.code comes from the scan code; Delete and arrows are extended keys.
      uint extended = keys[n] >= 33 && keys[n] <= 46 ? 1u : 0u;
      events[n] = Key(keys[n], MapVirtualKey(keys[n], 0), extended);
      events[events.Length - 1 - n] = Key(keys[n], MapVirtualKey(keys[n], 0), extended | 2);
    }
    Send(events);
  }
  public static void Type(string text) {
    I[] events = new I[text.Length * 2];
    for (int n = 0; n < text.Length; n++) {
      events[2 * n] = Key(0, text[n], 4);
      events[2 * n + 1] = Key(0, text[n], 6);
    }
    Send(events);
  }
  public static uint Pid(IntPtr h) { uint p; GetWindowThreadProcessId(h, out p); return p; }
}
'@
[void][U]::SetProcessDPIAware()
$zero = [IntPtr]::Zero
$chromePid = 0
$ui = [Windows.Automation.AutomationElement]

function Invoke-Click($x, $y, $down) {
  $p = New-Object U+P
  $p.x = $x
  $p.y = $y
  if ([U]::Pid([U]::WindowFromPoint($p)) -ne $chromePid) { throw 'click target is not the test Chrome window' }
  $before = New-Object U+P
  [void][U]::GetCursorPos([ref]$before)
  [U]::Click($x, $y, $down)
  Start-Sleep -Milliseconds 60
  [void][U]::SetCursorPos($before.x, $before.y)
}

function Get-Text($base64) { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($base64)) }

function Assert-Focus {
  if ([U]::Pid([U]::GetForegroundWindow()) -ne $chromePid) { throw 'test Chrome window lost focus; rerun' }
}

# A context menu is a native window, out of the page's reach: UI Automation locates its items.
function Find-MenuItem($name) {
  $ownProcess = New-Object Windows.Automation.PropertyCondition($ui::ProcessIdProperty, [int]$chromePid)
  $item = New-Object Windows.Automation.AndCondition(
    (New-Object Windows.Automation.PropertyCondition($ui::NameProperty, $name)),
    (New-Object Windows.Automation.PropertyCondition($ui::ControlTypeProperty, [Windows.Automation.ControlType]::MenuItem)))
  for ($i = 0; $i -lt 30; $i++) {
    foreach ($window in $ui::RootElement.FindAll('Children', $ownProcess)) {
      $found = $window.FindFirst('Descendants', $item)
      if ($found) { return $found }
    }
    Start-Sleep -Milliseconds 100
  }
  throw "menu item not found: $name"
}

function Get-Center($element) {
  $r = $element.Current.BoundingRectangle
  @{ x = [int]($r.X + $r.Width / 2); y = [int]($r.Y + $r.Height / 2) }
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
  $a = $line.Split(' ')
  $reply = 'ok'
  try {
    switch ($a[0]) {
      'attach' {
        $chromePid = [uint32]$a[1]
        $h = $zero
        for ($i = 0; $i -lt 50 -and $h -eq $zero; $i++) {
          $h = (Get-Process -Id $chromePid).MainWindowHandle
          if ($h -eq $zero) { Start-Sleep -Milliseconds 100 }
        }
        if ($h -eq $zero) { throw 'Chrome window not found' }
        # Topmost, so another window cannot cover it and receive the clicks.
        [void][U]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 3)
      }
      'top' {
        Assert-Focus
        [void][U]::SetWindowPos([U]::GetForegroundWindow(), [IntPtr](-1), 0, 0, 0, 0, 3)
      }
      'click' { Invoke-Click ([int]$a[1]) ([int]$a[2]) ([uint32]$a[3]) }
      'move' { [U]::Move([int]$a[1], [int]$a[2]) }
      'keys' { Assert-Focus; [U]::Keys([uint16[]]$a[1].Split(',')) }
      'type' { Assert-Focus; [U]::Type((Get-Text $a[1])) }
      'menu' {
        # Hover, not click: the cursor has to stay on the parent for its submenu to stay open.
        $parent = Get-Center (Find-MenuItem (Get-Text $a[1]))
        [U]::Move($parent.x, $parent.y)
        $item = Get-Center (Find-MenuItem (Get-Text $a[2]))
        Invoke-Click $item.x $item.y 2
      }
      default { throw "unknown command: $($a[0])" }
    }
  } catch {
    $reply = 'ERR ' + $_.Exception.Message.Replace("`r", '').Replace("`n", ' ')
  }
  [Console]::Out.WriteLine($reply)
}
