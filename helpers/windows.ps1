# One long-lived helper per window. Reads a base64 JSON request per line and answers the same way.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TeaWindow {
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out System.Drawing.Rectangle r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
}
'@
[void][TeaWindow]::SetProcessDPIAware()
$A = [Windows.Automation.AutomationElement]
$all = [Windows.Automation.Condition]::TrueCondition
$below = [Windows.Automation.TreeScope]::Descendants
$handle = [IntPtr]::Zero
$owner = 0
$allowed = $null

$cache = [Windows.Automation.CacheRequest]::new()
foreach ($p in $A::NameProperty, $A::AutomationIdProperty, $A::ControlTypeProperty, $A::IsEnabledProperty, $A::IsOffscreenProperty, $A::IsPasswordProperty, $A::ProcessIdProperty,
  [Windows.Automation.ValuePattern]::ValueProperty, [Windows.Automation.TogglePattern]::ToggleStateProperty, [Windows.Automation.SelectionItemPattern]::IsSelectedProperty) { $cache.Add($p) }
$roles = @{ Edit = 'textbox'; Document = 'textbox'; Hyperlink = 'link'; RadioButton = 'radio'; TabItem = 'tab'; SplitButton = 'button'; Image = 'img'; Header = 'heading'; DataItem = 'row' }

function Test-Owner {
  [uint32]$now = 0
  [void][TeaWindow]::GetWindowThreadProcessId($handle, [ref]$now)
  if ($handle -eq [IntPtr]::Zero -or ![TeaWindow]::IsWindow($handle) -or $now -ne $owner) { throw 'The app window is gone' }
}
function Get-Controls {
  Test-Owner
  $scope = $cache.Activate()
  try { $found = $A::FromHandle($handle).FindAll($below, $all) } finally { $scope.Dispose() }
  foreach ($e in $found) {
    $c = $e.Cached
    if ($c.IsPassword -or ($allowed -and $allowed -notcontains $c.ProcessId)) { continue }
    $kind = $c.ControlType.ProgrammaticName -replace '^ControlType\.', ''
    $role = if ($roles[$kind]) { $roles[$kind] } else { $kind.ToLowerInvariant() }
    $state = $e.GetCachedPropertyValue([Windows.Automation.TogglePattern]::ToggleStateProperty, $true)
    $picked = $e.GetCachedPropertyValue([Windows.Automation.SelectionItemPattern]::IsSelectedProperty, $true)
    $value = $e.GetCachedPropertyValue([Windows.Automation.ValuePattern]::ValueProperty, $true)
    [pscustomobject]@{
      element = $e; name = $c.Name; role = $role; id = $c.AutomationId; enabled = $c.IsEnabled; hidden = $c.IsOffscreen
      on = ("$state" -eq 'On') -or ($picked -is [bool] -and $picked)
      value = if ($value -is [string]) { $value } else { $null }
    }
  }
}
function Find-Control($r) {
  $m = @(Get-Controls | Where-Object { $_.name -ceq $r.name -and (!$r.role -or $_.role -eq $r.role) -and (!$r.id -or $_.id -ceq $r.id) })
  $seen = @($m | Where-Object { !$_.hidden })
  if ($seen.Count) { $m = $seen }
  if ($r.nth) { if ($m.Count -lt $r.nth) { throw "Only $($m.Count) matches" }; return $m[$r.nth - 1] }
  if ($m.Count -ne 1) { throw "Expected one match, found $($m.Count)" }
  $m[0]
}
function Invoke-Control($r) {
  $c = Find-Control $r
  $e = $c.element; $p = $null
  if ($c.hidden) {
    if (!$e.TryGetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern, [ref]$p)) { throw 'The control is off screen' }
    $p.ScrollIntoView(); Start-Sleep -Milliseconds 350
    if ($e.Current.IsOffscreen) { throw 'The control is still off screen' }
  }
  if (!$e.Current.IsEnabled) { throw 'The control is disabled' }
  if ($r.op -eq 'fill') { $e.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue([string]$r.value) }
  elseif ($e.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke() }
  elseif ($e.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { $p.Select() }
  elseif ($e.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$p)) { $p.Toggle() }
  elseif ($e.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$p)) { if ($p.Current.ExpandCollapseState -eq 'Expanded') { $p.Collapse() } else { $p.Expand() } }
  else { throw 'The control has no supported action' }
}
function Get-Frame {
  Test-Owner
  if ([TeaWindow]::IsIconic($handle)) { throw 'The window is minimized' }
  $r = [Drawing.Rectangle]::Empty
  # GetWindowRect fills left, top, right, bottom, so Width and Height hold right and bottom.
  if (![TeaWindow]::GetWindowRect($handle, [ref]$r)) { throw 'No window bounds' }
  $bitmap = [Drawing.Bitmap]::new($r.Width - $r.X, $r.Height - $r.Y)
  $mem = [IO.MemoryStream]::new()
  try {
    $g = [Drawing.Graphics]::FromImage($bitmap); $dc = $g.GetHdc()
    $ok = [TeaWindow]::PrintWindow($handle, $dc, 2)
    $g.ReleaseHdc($dc); $g.Dispose()
    if (!$ok) { throw 'Window capture failed' }
    $bitmap.Save($mem, [Drawing.Imaging.ImageFormat]::Png)
    [Convert]::ToBase64String($mem.ToArray())
  } finally { $bitmap.Dispose(); $mem.Dispose() }
}
function Get-Titled($title) { @($A::RootElement.FindAll([Windows.Automation.TreeScope]::Children, $all) | Where-Object { $_.Current.Name -like $title }) }
function Open-App($r) {
  if ((Get-Titled $r.title).Count) { throw "A window titled '$($r.title)' is already open. Close it first, so TEA never drives your own copy." }
  $start = @{ FilePath = $r.file }
  if (@($r.args).Count) { $start.ArgumentList = @($r.args) }
  Start-Process @start
  $before = ''
  for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 250
    $w = Get-Titled $r.title
    if ($w.Count -gt 1) { throw 'More than one window opened' }
    if ($w.Count) {
      $handle = [IntPtr]$w[0].Current.NativeWindowHandle; $owner = $w[0].Current.ProcessId
      # Ready once the controls stop changing. Input sent earlier can get lost.
      $now = (Get-Controls | ForEach-Object { $_.role + $_.name + $_.enabled }) -join '|'
      if ($now -and $now -eq $before) { Start-Sleep -Milliseconds 700; return $handle, $owner }
      $before = $now
    }
  }
  throw "No usable window titled '$($r.title)' opened within 15 seconds"
}

while ($null -ne ($line = [Console]::ReadLine())) {
  $reply = @{}
  try {
    $r = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)) | ConvertFrom-Json
    switch ($r.op) {
      'open' { $handle, $owner = Open-App $r }
      'attach' {
        $owner = [int]$r.pid
        $handle = if ($r.hwnd) { [IntPtr][long]$r.hwnd } else { (Get-Process -Id $owner).MainWindowHandle }
        if ($r.only) { $allowed = @($r.only) }
        Test-Owner
      }
      'tree' { $reply.items = @(Get-Controls | Where-Object { !$_.hidden } | Select-Object name, role, id, enabled, on, value) }
      'read' {
        $found = @(Get-Controls | Where-Object { !$_.hidden -and $_.name -ceq $r.name -and (!$r.role -or $_.role -eq $r.role) -and (!$r.id -or $_.id -ceq $r.id) })
        if ($r.nth) { $found = @($found | Select-Object -Skip ($r.nth - 1) -First 1) }
        $reply.count = $found.Count
        if ($found.Count) { $reply.value = $found[0].value }
      }
      { $_ -in 'click', 'fill' } { Invoke-Control $r }
      'frame' { $reply.image = Get-Frame }
      'close' { if ([TeaWindow]::IsWindow($handle)) { Test-Owner; $A::FromHandle($handle).GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern).Close() } }
      default { throw 'Unknown operation' }
    }
    $reply.hwnd = [long]$handle; $reply.pid = $owner
  } catch { $reply = @{ error = "$($_.Exception.Message)".Trim() } }
  [Console]::WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $reply -Compress -Depth 4))))
}
