/**
 * Host-side helpers for the optional Dynamic Island plugins that need the OS:
 *   - dsh-see-desktop: screenshot via PowerShell CopyFromScreen
 *   - 提权至系统: administrator probe
 *   - dsh-use-computer: SendKeys text injection into the focused window
 *
 * Everything is best-effort and reports { ok:false, error } instead of throwing.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ISLAND_DESKTOP_PAGE } from './island-desktop-page.js';
import { backgroundImage, readBackgroundMeta } from './island-background.js';

function runPowerShell(script, env = {}, timeoutMs = 15000) {
  return new Promise((resolve) => {
    let stdout = '';
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    let child;
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
        windowsHide: true,
        env: { ...process.env, ...env },
      });
    } catch (error) {
      finish({ ok: false, out: '', error: String(error?.message || error) });
      return;
    }
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* already gone */
      }
      finish({ ok: false, out: stdout.trim(), error: 'timeout' });
    }, timeoutMs);
    child.stdout?.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      finish({ ok: false, out: stdout.trim(), error: String(error?.message || error) });
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      finish({ ok: code === 0, out: stdout.trim(), error: code === 0 ? '' : 'exit ' + code });
    });
  });
}

const SHOT_SCRIPT = String.raw`
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Left, $b.Top, 0, 0, $bmp.Size)
$dir = Join-Path $env:USERPROFILE 'Pictures\DSH-Screenshots'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$p = Join-Path $dir ('shot-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.png')
$bmp.Save($p, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output $p
`;

const ADMIN_SCRIPT = String.raw`
$id = [Security.Principal.WindowsIdentity]::GetCurrent()
$pr = New-Object Security.Principal.WindowsPrincipal($id)
if ($pr.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Output 'admin' } else { Write-Output 'user' }
`;

const SENDKEYS_SCRIPT = String.raw`
Add-Type -AssemblyName System.Windows.Forms
Start-Sleep -Milliseconds 2600
$t = $env:DSH_ISLAND_TEXT
if ($t) { $e = [regex]::Replace($t, '([+^%~(){}\[\]])', '{$1}'); [System.Windows.Forms.SendKeys]::SendWait($e) }
Write-Output 'sent'
`;

export async function takeScreenshot() {
  const result = await runPowerShell(SHOT_SCRIPT, {}, 20000);
  if (!result.ok || !result.out) return { ok: false, error: result.error || 'no path' };
  const path = result.out.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).pop() || '';
  return { ok: Boolean(path), path };
}

export async function adminStatus() {
  const result = await runPowerShell(ADMIN_SCRIPT, {}, 8000);
  return { ok: result.ok, admin: result.ok && result.out.trim() === 'admin' };
}

export async function sendKeysText(text) {
  const value = String(text || '').slice(0, 400);
  if (!value) return { ok: false, error: 'empty' };
  const result = await runPowerShell(SENDKEYS_SCRIPT, { DSH_ISLAND_TEXT: value }, 12000);
  return { ok: result.ok, error: result.ok ? '' : result.error };
}

const INPUT_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -Namespace Win32 -Name Input -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, System.UIntPtr extra);
'@
[void][Win32.Input]::SetProcessDPIAware()
$action = $env:DSH_INPUT_ACTION
$x = [int]$env:DSH_INPUT_X
$y = [int]$env:DSH_INPUT_Y
if ($action -eq 'move') { [void][Win32.Input]::SetCursorPos($x, $y) }
elseif ($action -eq 'click') {
  [void][Win32.Input]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 70
  [Win32.Input]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60
  [Win32.Input]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
} elseif ($action -eq 'double_click') {
  [void][Win32.Input]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 70
  foreach ($i in 1..2) {
    [Win32.Input]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 40
    [Win32.Input]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 70
  }
} elseif ($action -eq 'right_click') {
  [void][Win32.Input]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 70
  [Win32.Input]::mouse_event(8, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 50
  [Win32.Input]::mouse_event(16, 0, 0, 0, [UIntPtr]::Zero)
} elseif ($action -eq 'scroll') {
  [Win32.Input]::mouse_event(0x0800, 0, 0, [uint32]([int]$env:DSH_INPUT_DELTA), [UIntPtr]::Zero)
} elseif ($action -eq 'down') { [Win32.Input]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero) }
elseif ($action -eq 'up') { [Win32.Input]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
elseif ($action -eq 'type') {
  Add-Type -AssemblyName System.Windows.Forms
  $t = $env:DSH_INPUT_TEXT
  if ($t) { $e = [regex]::Replace($t, '([+^%~(){}\[\]])', '{$1}'); [System.Windows.Forms.SendKeys]::SendWait($e) }
} elseif ($action -eq 'key') {
  Add-Type -AssemblyName System.Windows.Forms
  $k = $env:DSH_INPUT_TEXT
  if ($k) { [System.Windows.Forms.SendKeys]::SendWait($k) }
} else { Write-Output ('unknown action ' + $action); exit 2 }
Write-Output 'ok'
`;

/**
 * Mouse / keyboard control for the /use command and the desktop_input tool.
 * Coordinates are physical screen pixels (the script calls SetProcessDPIAware).
 */
export async function desktopInput(params) {
  const input = params && typeof params === 'object' ? params : {};
  const action = String(input.action || '').trim().toLowerCase();
  const allowed = ['move', 'click', 'double_click', 'right_click', 'scroll', 'down', 'up', 'type', 'key'];
  if (!allowed.includes(action)) return { ok: false, error: 'unsupported action: ' + action };
  const clampCoord = (value) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(-10000, Math.min(20000, Math.round(n))) : 0;
  };
  const clamp = (value, min, max) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : 0;
  };
  const env = {
    DSH_INPUT_ACTION: action,
    DSH_INPUT_X: String(clampCoord(input.x)),
    DSH_INPUT_Y: String(clampCoord(input.y)),
    DSH_INPUT_DELTA: String(clamp(input.delta, -12000, 12000)),
    DSH_INPUT_TEXT: String(input.text !== undefined ? input.text : input.key !== undefined ? input.key : '').slice(0, 800),
  };
  const result = await runPowerShell(INPUT_SCRIPT, env, 15000);
  return { ok: result.ok && result.out.trim() === 'ok', error: result.ok ? '' : result.error || result.out.trim() };
}

/* ---------------------------------------------------------------------------
 * 提权至系统 = 桌面系统级灵动岛: 透明置顶的 WebView2 外壳(独立于 DSH 窗口)。
 * 页面由宿主回环服务托管, 直接加载真实的 client 包与岛样式 —— 桌面端与软件内
 * 是同一套灵动岛 UI, 不是另画一套。由宿主按需 spawn, 退出/宿主 dispose 时 kill。
 * ------------------------------------------------------------------------- */
const DESKTOP_ISLAND_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
# Desktop Dynamic Island = a transparent, always-on-top WPF shell hosting a
# WebView2 control. The page it loads is served by the host's loopback server
# and renders the exact same island UI as DSH itself (same client bundle, same
# stylesheet). This script only owns the window: size it to the page's reported
# content box and anchor it per the island layout setting.
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml, System.Drawing
$logDir = Join-Path $env:USERPROFILE '.dsh'
$logFile = Join-Path $logDir 'island-desktop.log'
function Write-Log([string]$msg) {
  try {
    if (-not (Test-Path -LiteralPath $logDir)) { New-Item -ItemType Directory -Force -Path $logDir | Out-Null }
    Add-Content -LiteralPath $logFile -Value ((Get-Date -Format 'HH:mm:ss') + ' ' + $msg)
  } catch { }
}
$baseUrl = $env:DSH_ISLAND_URL.TrimEnd('/')
$lib = $env:DSH_ISLAND_WV
if ($lib) {
  $env:PATH = $lib + ';' + $env:PATH
  Set-Location -LiteralPath $lib
  try { [void][Reflection.Assembly]::LoadFrom((Join-Path $lib 'Microsoft.Web.WebView2.Core.dll')) } catch { Write-Log ('core load: ' + $_.Exception.Message) }
  try { [void][Reflection.Assembly]::LoadFrom((Join-Path $lib 'Microsoft.Web.WebView2.Wpf.dll')) } catch { Write-Log ('wpf load: ' + $_.Exception.Message) }
}
Add-Type -Namespace Win32 -Name Hit -MemberDefinition @'
[DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
[DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);
[DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hAfter, int x, int y, int cx, int cy, uint flags);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
public struct POINT { public int X; public int Y; }
public struct RECT { public int L; public int T; public int R; public int B; }
'@
$script:anchor = 'center'
$script:hwnd = [IntPtr]::Zero
$script:interactive = $null
$script:activeRect = @{ x = 140; y = 12; w = 440; h = 48 }
$window = New-Object System.Windows.Window
$window.Title = 'Dynamic Island'
$window.WindowStyle = 'None'
$window.AllowsTransparency = $true
# A fully transparent layered window (AllowsTransparency=True) is skipped by Windows
# hit-testing: mouse input passes straight through to whatever is behind and WebView2
# never sees a click. Paint the window with a 1/255 black wash so the layered surface
# stays hit-testable while looking completely transparent.
try {
  $bgColor = [System.Windows.Media.Color]::FromArgb(1, 0, 0, 0)
  $window.Background = New-Object System.Windows.Media.SolidColorBrush -ArgumentList $bgColor
} catch {
  $window.Background = [System.Windows.Media.Brushes]::Transparent
}
$window.Topmost = $true
$window.ShowInTaskbar = $false
$window.ResizeMode = 'NoResize'
$window.WindowStartupLocation = 'Manual'
$window.Width = 720
$window.Height = 724
$window.Left = 200
$window.Top = 0
$grid = New-Object System.Windows.Controls.Grid
$wv = New-Object Microsoft.Web.WebView2.Wpf.WebView2
$wv.HorizontalAlignment = 'Stretch'
$wv.VerticalAlignment = 'Stretch'
try { $wv.DefaultBackgroundColor = [System.Drawing.Color]::Transparent } catch { Write-Log ('bg: ' + $_.Exception.Message) }
try {
  $cp = New-Object Microsoft.Web.WebView2.Wpf.CoreWebView2CreationProperties
  $udf = $env:DSH_ISLAND_WV_UD
  if (-not $udf) { $udf = Join-Path $env:LOCALAPPDATA 'DSH-Island-WebView2' }
  $cp.UserDataFolder = $udf
  $wv.CreationProperties = $cp
} catch { Write-Log ('creation props: ' + $_.Exception.Message) }
[void]$grid.Children.Add($wv)
$window.Content = $grid

function Set-HitState([bool]$inside) {
  try {
    if ($script:hwnd -eq [IntPtr]::Zero) { return }
    if ($script:interactive -eq $inside) { return }
    $script:interactive = $inside
    $ex = [Win32.Hit]::GetWindowLong($script:hwnd, -20)
    if ($inside) { $new = $ex -band (-bnot 0x20) } else { $new = $ex -bor 0x20 }
    [void][Win32.Hit]::SetWindowLong($script:hwnd, -20, $new)
    [void][Win32.Hit]::SetWindowPos($script:hwnd, [IntPtr]::Zero, 0, 0, 0, 0, 0x37)
  } catch { }
}

function Position-Window {
  $wa = [System.Windows.SystemParameters]::WorkArea
  $w = $window.Width
  if ($w -le 0) { $w = $window.ActualWidth }
  # The page centres the island inside the window with 40px side margins and a
  # 10px top margin, so the window edge is offset by that margin.
  if ($script:anchor -eq 'left') {
    $window.Left = $wa.Left + 12 - 40
  } elseif ($script:anchor -eq 'right') {
    $window.Left = $wa.Right - 12 - $w + 40
  } else {
    $window.Left = $wa.Left + [math]::Max(0, ($wa.Width - $w) / 2)
  }
  $window.Top = $wa.Top
}

$wv.Add_CoreWebView2InitializationCompleted({
  param($sender, $evt)
  try {
    Write-Log ('webview init success=' + $evt.IsSuccess + ' err=' + $evt.InitializationException)
    if (-not $evt.IsSuccess) { return }
    try { $wv.DefaultBackgroundColor = [System.Drawing.Color]::Transparent } catch { }
    $cfg = $wv.CoreWebView2.Settings
    $cfg.AreDefaultContextMenusEnabled = $false
    $cfg.IsStatusBarEnabled = $false
    $cfg.IsZoomControlEnabled = $false
    $cfg.AreDevToolsEnabled = $false
    $cfg.IsWebMessageEnabled = $true
    $cfg.IsBuiltInErrorPageEnabled = $false
    try { $cfg.AreBrowserAcceleratorKeysEnabled = $false } catch { }
    # 事件驱动的区域/锚点通道: 窗口固定 720×724 永不 resize(WebView2 resize 会整页重排卡顿);
    # 页面只上报灵动岛可见矩形, 外壳按光标是否在矩形内动态切换 WS_EX_TRANSPARENT,
    # 矩形外的透明区域点击穿透到后面的桌面, 进入矩形时再恢复交互.
    $wv.CoreWebView2.add_WebMessageReceived({
      param($s2, $m)
      try {
        $msg = $m.WebMessageAsJson | ConvertFrom-Json
        if ($msg.type -eq 'island-region') {
          $r = $msg.rect
          if ($r -and [int]$r.w -ge 4 -and [int]$r.h -ge 4) {
            $script:activeRect = @{ x = [int]$r.x; y = [int]$r.y; w = [int]$r.w; h = [int]$r.h }
          }
        } elseif ($msg.type -eq 'island-anchor') {
          $pos = [string]$msg.position
          if (($pos -eq 'left' -or $pos -eq 'right' -or $pos -eq 'center') -and $pos -ne $script:anchor) {
            $script:anchor = $pos
            Position-Window
          }
        }
      } catch { }
    })
    $wv.CoreWebView2.Navigate($baseUrl + '/island.html')
  } catch { Write-Log ('init handler: ' + $_.Exception.Message) }
})

$wv.Add_NavigationCompleted({
  param($sender, $evt)
  try { Write-Log ('nav completed ok=' + $evt.IsSuccess + ' webError=' + $evt.WebErrorStatus) } catch { }
})

$window.Add_ContentRendered({
  Position-Window
  try {
    $script:hwnd = (New-Object System.Windows.Interop.WindowInteropHelper -ArgumentList $window).Handle
    Set-HitState($false)
  } catch { }
  try { $wv.EnsureCoreWebView2Async($null) | Out-Null } catch { Write-Log ('ensure: ' + $_.Exception.Message) }
})

# 光标命中开关: 光标进入灵动岛可见矩形才让窗口响应鼠标, 否则整窗点击穿透.
$hitTimer = New-Object System.Windows.Threading.DispatcherTimer
$hitTimer.Interval = [TimeSpan]::FromMilliseconds(35)
$hitTimer.Add_Tick({
  try {
    if ($script:hwnd -eq [IntPtr]::Zero) { return }
    $pt = New-Object Win32.Hit+POINT
    [void][Win32.Hit]::GetCursorPos([ref]$pt)
    $wr = New-Object Win32.Hit+RECT
    [void][Win32.Hit]::GetWindowRect($script:hwnd, [ref]$wr)
    $winDip = [math]::Max(1, $window.Width)
    $scale = ($wr.R - $wr.L) / $winDip
    if ($scale -le 0) { $scale = 1 }
    $lx = ($pt.X - $wr.L) / $scale
    $ly = ($pt.Y - $wr.T) / $scale
    $r = $script:activeRect
    $inside = ($lx -ge ($r.x - 3)) -and ($lx -le ($r.x + $r.w + 3)) -and ($ly -ge ($r.y - 3)) -and ($ly -le ($r.y + $r.h + 3))
    $was = $script:interactive
    Set-HitState([bool]$inside)
    if ($was -ne $inside) {
      try {
        if ($inside) { $wv.CoreWebView2.PostWebMessageAsJson('{"type":"island-pointer-in"}') }
        else { $wv.CoreWebView2.PostWebMessageAsJson('{"type":"island-pointer-out"}') }
      } catch { }
    }
  } catch { }
})
$hitTimer.Start()

Write-Log ('start lib=' + $lib + ' url=' + $baseUrl)
[void]$window.ShowDialog()
`;

let desktopIslandChild = null;
let desktopIslandServer = null;
let desktopIslandStopping = false;
let desktopUiSize = { w: 560, h: 130 };
const desktopPageCache = { css: '', cssAt: 0, bundle: '', bundleAt: 0 };

function desktopClientFile(name) {
  return fileURLToPath(new URL('../client/' + name, import.meta.url));
}

export function prepareWebView2Lib() {
  const candidates = [
    process.env.DSH_WEBVIEW2_DIR,
    'C:\\Program Files\\Huawei\\PCManager',
    'C:\\Program Files (x86)\\Huawei\\PCManager',
  ].filter(Boolean);
  const files = ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.Wpf.dll', 'WebView2Loader.dll'];
  for (const dir of candidates) {
    try {
      if (!files.every((f) => existsSync(join(dir, f)))) continue;
      const cache = join(homedir(), '.dsh', 'island-webview-lib');
      mkdirSync(cache, { recursive: true });
      for (const f of files) {
        const src = join(dir, f);
        const dst = join(cache, f);
        let need = true;
        try {
          const a = statSync(src);
          const b = statSync(dst);
          need = a.size !== b.size;
        } catch {
          need = true;
        }
        if (need) copyFileSync(src, dst);
        try {
          unlinkSync(dst + ':Zone.Identifier');
        } catch {
          /* no zone stream */
        }
      }
      return cache;
    } catch {
      /* try next candidate */
    }
  }
  return '';
}

function desktopRequestHandler(getSnapshot, options = {}) {
  return async (request, response) => {
      const sendJson = (status, value) => {
        try {
          const text = JSON.stringify(value === undefined ? {} : value);
          response.writeHead(status, {
            'content-type': 'application/json; charset=utf-8',
            'content-length': Buffer.byteLength(text),
            'cache-control': 'no-store',
          });
          response.end(text);
        } catch {
          /* client went away */
        }
      };
      const readJson = async () => {
        let body = '';
        try {
          for await (const chunk of request) {
            body += String(chunk);
            if (body.length > 40 * 1024 * 1024) break;
          }
        } catch {
          /* ignore */
        }
        try {
          return JSON.parse(body || '{}');
        } catch {
          return {};
        }
      };
      try {
        const parsed = new URL(String(request.url || '/'), 'http://127.0.0.1');
        const pathname = parsed.pathname;

        if (pathname === '/island.html') {
          const html = ISLAND_DESKTOP_PAGE;
          response.writeHead(200, {
            'content-type': 'text/html; charset=utf-8',
            'content-length': Buffer.byteLength(html),
            'cache-control': 'no-store',
          });
          response.end(html);
          return;
        }
        if (pathname === '/island.css' || pathname === '/bundle.js') {
          const isCss = pathname === '/island.css';
          const file = desktopClientFile(isCss ? 'island-desktop.css' : 'client.js');
          const now = Date.now();
          let text = isCss ? desktopPageCache.css : desktopPageCache.bundle;
          const at = isCss ? desktopPageCache.cssAt : desktopPageCache.bundleAt;
          if (!text || now - at > 1000) {
            try {
              text = readFileSync(file, 'utf8');
            } catch {
              text = '';
            }
            if (isCss) {
              desktopPageCache.css = text;
              desktopPageCache.cssAt = now;
            } else {
              desktopPageCache.bundle = text;
              desktopPageCache.bundleAt = now;
            }
          }
          response.writeHead(200, {
            'content-type': isCss ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8',
            'content-length': Buffer.byteLength(text),
            'cache-control': 'no-store',
          });
          response.end(text);
          return;
        }
        if (pathname === '/size' && request.method === 'POST') {
          const body = await readJson();
          const w = Number(body && body.w);
          const h = Number(body && body.h);
          if (Number.isFinite(w) && Number.isFinite(h) && w >= 120 && w <= 4000 && h >= 40 && h <= 3000) {
            desktopUiSize = { w: Math.round(w), h: Math.round(h) };
            if (typeof options.onUiSize === 'function') {
              try {
                options.onUiSize(desktopUiSize);
              } catch {
                /* ignore */
              }
            }
          }
          sendJson(200, { ok: true });
          return;
        }
        if (pathname === '/log' && request.method === 'POST') {
          const body = await readJson();
          if (typeof options.onLog === 'function') {
            try {
              options.onLog(body);
            } catch {
              /* ignore */
            }
          }
          sendJson(200, { ok: true });
          return;
        }
        if (pathname === '/pos' && request.method === 'POST') {
          const pos = await readJson();
          if (typeof options.onPos === 'function') {
            try {
              options.onPos(pos);
            } catch {
              /* ignore */
            }
          }
          sendJson(200, { ok: true });
          return;
        }
        if (pathname === '/state' || pathname === '/liquid-glass/island/state') {
          if (parsed.searchParams.get('perf') === '1' && typeof options.onPerfDemand === 'function') {
            try {
              options.onPerfDemand();
            } catch {
              /* ignore */
            }
          }
          // 与真实 DSH 路由一致的 wait=1 长轮询: 状态没变就挂起最多 8 秒,
          // 页面不再每 ~700ms 无意义重渲染整棵灵动岛。
          if (parsed.searchParams.get('wait') === '1' && typeof options.waitForChange === 'function') {
            const since = Number(parsed.searchParams.get('since'));
            if (Number.isFinite(since)) {
              try {
                await options.waitForChange(since, 8000);
              } catch {
                /* ignore aborted wait */
              }
            }
          }
          let snapshot = null;
          try {
            snapshot = typeof getSnapshot === 'function' ? await getSnapshot() : null;
          } catch {
            snapshot = null;
          }
          const value = { ...(snapshot && typeof snapshot === 'object' ? snapshot : {}), uiSize: desktopUiSize };
          sendJson(200, value);
          return;
        }
        if (pathname === '/liquid-glass/island/jump/ack' && request.method === 'POST') {
          sendJson(200, { ok: true });
          return;
        }
        if (pathname === '/liquid-glass/island/capabilities') {
          sendJson(200, { native: [], plugins: [] });
          return;
        }
        if (pathname === '/liquid-glass/island/health') {
          sendJson(200, { heartbeatLagMs: 0, pendingApprovals: 0, pendingQuestions: 0, degradedReasons: [] });
          return;
        }
        if (pathname === '/liquid-glass/island/tools/desktop-island') {
          if (request.method === 'GET') {
            sendJson(200, { ok: true, running: true });
            return;
          }
          const body = await readJson();
          if (body && body.on === false) {
            sendJson(200, { ok: true, running: false });
            setTimeout(() => {
              try {
                if (typeof options.onDisable === 'function') options.onDisable();
              } catch {
                /* ignore */
              }
            }, 80);
            return;
          }
          sendJson(200, { ok: true, running: true });
          return;
        }
        if (pathname === '/liquid-glass/island/tools/desktop-settings' && request.method === 'POST') {
          const body = await readJson();
          const settings = body && body.settings && typeof body.settings === 'object' ? body.settings : body;
          if (settings && typeof settings === 'object' && typeof options.onSettings === 'function') {
            try {
              options.onSettings(settings);
            } catch {
              /* ignore */
            }
          }
          sendJson(200, { ok: true });
          return;
        }
        if (pathname === '/liquid-glass/island/tools/screenshot' && request.method === 'POST') {
          sendJson(200, await takeScreenshot());
          return;
        }
        if (pathname === '/liquid-glass/island/tools/sendkeys' && request.method === 'POST') {
          const body = await readJson();
          sendJson(200, await sendKeysText(body && body.text));
          return;
        }
        if (pathname === '/liquid-glass/island/tools/canvas') {
          const body = request.method === 'POST' ? await readJson() : {};
          const op = request.method === 'POST' ? String((body && body.op) || '') : 'list';
          if (typeof options.canvas === 'function') {
            try {
              sendJson(200, await options.canvas(op, body));
            } catch (error) {
              sendJson(200, { ok: false, error: String((error && error.message) || error) });
            }
          } else {
            sendJson(200, { ok: false, error: 'canvas unavailable' });
          }
          return;
        }
        if (pathname === '/liquid-glass/island/background') {
          sendJson(200, { ok: true, ...readBackgroundMeta() });
          return;
        }
        if (pathname === '/liquid-glass/island/background/image') {
          const image = backgroundImage();
          if (!image) {
            sendJson(404, { ok: false, error: 'no background image' });
            return;
          }
          response.writeHead(200, {
            'content-type': image.mime,
            'content-length': image.buffer.length,
            'cache-control': 'no-store',
          });
          response.end(image.buffer);
          return;
        }
        if (pathname.indexOf('/liquid-glass/island/lgj/') === 0) {
          const name = pathname.slice('/liquid-glass/island/lgj/'.length);
          if (/^[a-z0-9-]+\.js$/i.test(name)) {
            let text = '';
            try {
              text = readFileSync(desktopClientFile('liquid-glass-js/src/' + name), 'utf8');
            } catch {
              text = '';
            }
            if (text) {
              response.writeHead(200, {
                'content-type': 'text/javascript; charset=utf-8',
                'content-length': Buffer.byteLength(text),
                'cache-control': 'no-store',
              });
              response.end(text);
              return;
            }
          }
          sendJson(404, {});
          return;
        }
        if (pathname.indexOf('/liquid-glass/') === 0) {
          sendJson(200, {});
          return;
        }
        sendJson(404, {});
      } catch {
        sendJson(500, {});
      }
  };
}

export function desktopIslandStatus() {
  return { ok: true, running: Boolean(desktopIslandChild) };
}

/**
 * The desktop island is a WebView2 shell hosting a page served from this
 * loopback-only server. The page loads the real client bundle + island
 * stylesheet (same UI as the in-app island) and polls /liquid-glass/island/state
 * for its data, so the DSH web server (which rejects unauthenticated loopback
 * requests with 401) is never contacted directly.
 */
export async function startDesktopIsland(getSnapshot, options = {}) {
  if (desktopIslandChild) return { ok: true, running: true };
  const wvLib = prepareWebView2Lib();
  if (!wvLib) return { ok: false, running: false, error: 'WebView2 SDK not found' };
  desktopUiSize = { w: 560, h: 130 };
  return new Promise((resolve) => {
    const server = createServer(desktopRequestHandler(getSnapshot, options));
    server.once('error', (error) => {
      try {
        server.close();
      } catch {
        /* not listening */
      }
      resolve({ ok: false, running: false, error: String(error?.message || error) });
    });
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      try {
        const child = spawn(
          'powershell.exe',
          ['-NoProfile', '-Sta', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', DESKTOP_ISLAND_SCRIPT],
          {
            windowsHide: true,
            env: {
              ...process.env,
              ...(options.env || {}),
              DSH_ISLAND_WV: wvLib,
              DSH_ISLAND_URL: 'http://127.0.0.1:' + port,
            },
          }
        );
        desktopIslandChild = child;
        desktopIslandServer = server;
        desktopIslandStopping = false;
        const clear = () => {
          const wasCurrent = desktopIslandChild === child;
          if (wasCurrent) desktopIslandChild = null;
          if (desktopIslandServer === server) desktopIslandServer = null;
          try {
            server.close();
          } catch {
            /* already closed */
          }
          // The window closed itself (turned off from inside the island, task kill):
          // remember that the desktop island is now off. Host shutdown
          // (stopDesktopIsland) sets the stopping flag first and keeps the
          // persisted "enabled" state for next boot.
          if (wasCurrent && !desktopIslandStopping && typeof options.onExit === 'function') {
            try {
              options.onExit();
            } catch {
              /* ignore */
            }
          }
          if (wasCurrent) desktopIslandStopping = false;
        };
        child.on('exit', clear);
        child.on('error', clear);
        resolve({ ok: true, running: true });
      } catch (error) {
        if (desktopIslandServer === server) desktopIslandServer = null;
        try {
          server.close();
        } catch {
          /* not listening */
        }
        resolve({ ok: false, running: false, error: String(error?.message || error) });
      }
    });
  });
}

/** Test/debug entry: serve the desktop island page + loopback API without spawning the window. */
export function startDesktopPageServer(getSnapshot, options = {}) {
  desktopPageCache.cssAt = 0;
  desktopPageCache.bundleAt = 0;
  return new Promise((resolve) => {
    const server = createServer(desktopRequestHandler(getSnapshot, options));
    server.once('error', (error) => resolve({ ok: false, error: String(error?.message || error) }));
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({
        ok: true,
        port,
        url: 'http://127.0.0.1:' + port,
        close: () => server.close(),
        uiSize: () => desktopUiSize,
      });
    });
  });
}

export function stopDesktopIsland() {
  const child = desktopIslandChild;
  desktopIslandStopping = true;
  desktopIslandChild = null;
  if (child) {
    try {
      child.kill();
    } catch {
      /* already gone */
    }
  }
  const server = desktopIslandServer;
  desktopIslandServer = null;
  if (server) {
    try {
      server.close();
    } catch {
      /* already closed */
    }
  }
  return { ok: true, running: false };
}
