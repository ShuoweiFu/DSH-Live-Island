/**
 * Dynamic Island canvas (画板) host half.
 *
 * The island card only lists saved canvases; real drawing happens in a separate
 * WebView2 window sized to half of the DeepSeek Harness window. Canvases are
 * stored as JSON (PNG data URL) under ~/.dsh/island-canvases; local open/save
 * use native file dialogs through PowerShell.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { prepareWebView2Lib } from './island-tools.js';

const STORE_DIR = join(homedir(), '.dsh', 'island-canvases');
const CANVAS_W = 1280;
const CANVAS_H = 800;

function ensureStore() {
  try {
    mkdirSync(STORE_DIR, { recursive: true });
  } catch {
    /* best-effort */
  }
}

function itemPath(id) {
  return join(STORE_DIR, String(id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) + '.json');
}

function readItem(id) {
  try {
    const raw = JSON.parse(readFileSync(itemPath(id), 'utf8'));
    if (raw && typeof raw === 'object' && raw.id) return raw;
  } catch {
    /* missing */
  }
  return null;
}

function writeItem(item) {
  ensureStore();
  try {
    writeFileSync(itemPath(item.id), JSON.stringify(item));
    return true;
  } catch {
    return false;
  }
}

function metaOf(item) {
  return {
    id: item.id,
    name: item.name || '未命名画板',
    updatedAt: Number(item.updatedAt) || 0,
    createdAt: Number(item.createdAt) || 0,
    width: Number(item.width) || CANVAS_W,
    height: Number(item.height) || CANVAS_H,
    hasImage: Boolean(item.image),
  };
}

export function canvasList() {
  ensureStore();
  const items = [];
  try {
    for (const name of readdirSync(STORE_DIR)) {
      if (!name.endsWith('.json')) continue;
      try {
        const item = JSON.parse(readFileSync(join(STORE_DIR, name), 'utf8'));
        if (item && typeof item === 'object' && item.id) items.push(metaOf(item));
      } catch {
        /* skip corrupt file */
      }
    }
  } catch {
    /* empty */
  }
  items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return items;
}

export function canvasCreate(name) {
  const now = Date.now();
  const item = {
    id: randomUUID().slice(0, 12),
    name: String(name || '').trim().slice(0, 40) || '画板 ' + new Date(now).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
    createdAt: now,
    updatedAt: now,
    width: CANVAS_W,
    height: CANVAS_H,
    image: '',
  };
  writeItem(item);
  return item;
}

export function canvasGet(id) {
  return readItem(id);
}

export function canvasSave({ id, name, image }) {
  const existing = id ? readItem(id) : null;
  const now = Date.now();
  const item = existing || canvasCreate(name);
  if (typeof name === 'string' && name.trim()) item.name = name.trim().slice(0, 40);
  if (typeof image === 'string' && image.startsWith('data:image/')) item.image = image;
  item.updatedAt = now;
  writeItem(item);
  return item;
}

export function canvasDelete(id) {
  try {
    unlinkSync(itemPath(id));
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------- dialogs --------------------------------- */
function runPS(script, env = {}, timeoutMs = 120000) {
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    let child;
    try {
      child = spawn('powershell.exe', ['-NoProfile', '-Sta', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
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
      } catch {}
      finish({ ok: false, out: out.trim(), error: 'timeout' });
    }, timeoutMs);
    child.stdout?.on('data', (chunk) => {
      out += String(chunk);
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      finish({ ok: false, out: out.trim(), error: String(error?.message || error) });
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      finish({ ok: code === 0, out: out.trim(), error: code === 0 ? '' : 'exit ' + code });
    });
  });
}

const SAVE_DIALOG_SCRIPT = String.raw`
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName PresentationFramework
$dlg = New-Object Microsoft.Win32.SaveFileDialog
$dlg.Title = '画板另存为'
$dlg.Filter = 'PNG 图片 (*.png)|*.png'
$dlg.FileName = $env:DSH_CANVAS_NAME
if ($dlg.ShowDialog() -eq $true) { Write-Output $dlg.FileName }
`;

const OPEN_DIALOG_SCRIPT = String.raw`
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName PresentationFramework
$dlg = New-Object Microsoft.Win32.OpenFileDialog
$dlg.Title = '打开本地图片作为画板'
$dlg.Filter = '图片 (*.png;*.jpg;*.jpeg;*.bmp)|*.png;*.jpg;*.jpeg;*.bmp'
if ($dlg.ShowDialog() -eq $true) { Write-Output $dlg.FileName }
`;

function safeFileName(name) {
  return String(name || 'canvas').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'canvas';
}

/** Show Save-As dialog and write the PNG data URL to the chosen file. */
export async function canvasExportLocal(id) {
  const item = readItem(id);
  if (!item || !item.image) return { ok: false, error: '画板为空' };
  const picked = await runPS(SAVE_DIALOG_SCRIPT, { DSH_CANVAS_NAME: safeFileName(item.name) + '.png' }, 180000);
  const file = picked.out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '';
  if (!file) return { ok: false, error: 'cancelled' };
  try {
    const base64 = String(item.image).replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
    writeFileSync(file, Buffer.from(base64, 'base64'));
    return { ok: true, path: file };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}

/** Show Open dialog, read the picked image and create a new canvas from it. */
export async function canvasImportLocal() {
  const picked = await runPS(OPEN_DIALOG_SCRIPT, {}, 180000);
  const file = picked.out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '';
  if (!file) return { ok: false, error: 'cancelled' };
  try {
    const bytes = readFileSync(file);
    const ext = (/\.([a-z0-9]+)$/i.exec(file) || [])[1] || 'png';
    const mime = ext.toLowerCase() === 'jpg' || ext.toLowerCase() === 'jpeg' ? 'image/jpeg' : ext.toLowerCase() === 'bmp' ? 'image/bmp' : 'image/png';
    const base64 = bytes.toString('base64');
    const item = canvasCreate(String(file).split(/[\\/]/).pop().replace(/\.[^.]+$/, ''));
    item.image = 'data:' + mime + ';base64,' + base64;
    item.updatedAt = Date.now();
    writeItem(item);
    return { ok: true, item: metaOf(item) };
  } catch (error) {
    return { ok: false, error: String(error?.message || error) };
  }
}

/* ----------------------------- canvas window ----------------------------- */
const CANVAS_PAGE = String.raw`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>灵动岛画板</title>
<style>
  html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; background: #eef1f6; font-family: "Microsoft YaHei UI", "Segoe UI", sans-serif; }
  body { display: flex; flex-direction: column; }
  .bar { display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: #ffffff; border-bottom: 1px solid #d8dee9; flex-wrap: wrap; }
  .bar input[type="text"] { width: 160px; padding: 4px 8px; border: 1px solid #c9d2e0; border-radius: 6px; font-size: 12px; }
  .swatch { width: 20px; height: 20px; border-radius: 50%; border: 2px solid transparent; cursor: pointer; padding: 0; }
  .swatch[data-on="true"] { border-color: #1f2937; }
  .bar button { padding: 5px 10px; border: 1px solid #c9d2e0; border-radius: 6px; background: #f7f9fc; font-size: 12px; cursor: pointer; }
  .bar button.primary { background: #2f55d9; border-color: #2f55d9; color: #fff; }
  .bar label { font-size: 12px; color: #4b5563; display: inline-flex; align-items: center; gap: 4px; }
  .spacer { flex: 1 1 auto; }
  .status { font-size: 12px; color: #6b7280; }
  .stage { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 10px; box-sizing: border-box; }
  canvas { background: #fff; border-radius: 8px; box-shadow: 0 6px 24px rgba(15, 23, 42, 0.16); max-width: 100%; max-height: 100%; touch-action: none; cursor: crosshair; }
</style>
</head>
<body>
<div class="bar">
  <input type="text" id="name" placeholder="画板名称" maxlength="40">
  <button type="button" id="tool-pen" class="primary">画笔</button>
  <button type="button" id="tool-eraser">橡皮</button>
  <span id="swatches"></span>
  <label>粗细 <input type="range" id="size" min="1" max="40" value="4"></label>
  <button type="button" id="undo">撤销</button>
  <button type="button" id="clear">清空</button>
  <span class="spacer"></span>
  <button type="button" id="import">本地打开</button>
  <button type="button" id="export">另存为</button>
  <button type="button" id="save" class="primary">保存</button>
  <span class="status" id="status"></span>
</div>
<div class="stage"><canvas id="pad" width="1280" height="800"></canvas></div>
<script>
(function () {
  "use strict";
  var W = 1280, H = 800;
  var pad = document.getElementById("pad");
  var ctx = pad.getContext("2d");
  var nameInput = document.getElementById("name");
  var statusEl = document.getElementById("status");
  var swatchesEl = document.getElementById("swatches");
  var sizeInput = document.getElementById("size");
  var COLORS = ["#1f2937", "#2563eb", "#16a34a", "#f59e0b", "#dc2626", "#7c3aed", "#ffffff"];
  var state = { id: "", color: "#1f2937", size: 4, tool: "pen", drawing: false, lastX: 0, lastY: 0, undo: [] };
  function setStatus(text) { statusEl.textContent = text || ""; }
  function paintBase() {
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  function pushUndo() {
    try {
      state.undo.push(pad.toDataURL("image/png"));
      if (state.undo.length > 12) state.undo.shift();
    } catch (error) {}
  }
  function pos(event) {
    var r = pad.getBoundingClientRect();
    return { x: (event.clientX - r.left) * (W / r.width), y: (event.clientY - r.top) * (H / r.height) };
  }
  function stroke(from, to) {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = state.size;
    if (state.tool === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = "rgba(0,0,0,1)";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = state.color;
    }
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }
  function renderSwatches() {
    swatchesEl.innerHTML = "";
    COLORS.forEach(function (color) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "swatch";
      b.style.background = color;
      b.setAttribute("data-on", color === state.color ? "true" : "false");
      b.addEventListener("click", function () {
        state.color = color;
        state.tool = "pen";
        syncTools();
        renderSwatches();
      });
      swatchesEl.appendChild(b);
    });
  }
  function syncTools() {
    document.getElementById("tool-pen").className = state.tool === "pen" ? "primary" : "";
    document.getElementById("tool-eraser").className = state.tool === "eraser" ? "primary" : "";
  }
  document.getElementById("tool-pen").addEventListener("click", function () { state.tool = "pen"; syncTools(); });
  document.getElementById("tool-eraser").addEventListener("click", function () { state.tool = "eraser"; syncTools(); });
  sizeInput.addEventListener("input", function () { state.size = Number(sizeInput.value) || 4; });
  pad.addEventListener("pointerdown", function (event) {
    pad.setPointerCapture(event.pointerId);
    state.drawing = true;
    pushUndo();
    var p = pos(event);
    state.lastX = p.x;
    state.lastY = p.y;
    stroke(p, { x: p.x + 0.01, y: p.y + 0.01 });
  });
  pad.addEventListener("pointermove", function (event) {
    if (!state.drawing) return;
    var p = pos(event);
    stroke({ x: state.lastX, y: state.lastY }, p);
    state.lastX = p.x;
    state.lastY = p.y;
  });
  function endStroke() { state.drawing = false; }
  pad.addEventListener("pointerup", endStroke);
  pad.addEventListener("pointercancel", endStroke);
  document.getElementById("undo").addEventListener("click", function () {
    var prev = state.undo.pop();
    if (!prev) return;
    var img = new Image();
    img.onload = function () { paintBase(); ctx.drawImage(img, 0, 0, W, H); };
    img.src = prev;
  });
  document.getElementById("clear").addEventListener("click", function () {
    pushUndo();
    paintBase();
  });
  function api(op, payload) {
    return fetch("/api/" + op, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload || {}) }).then(function (r) { return r.json(); });
  }
  document.getElementById("save").addEventListener("click", function () {
    setStatus("保存中…");
    api("save", { id: state.id, name: nameInput.value, image: pad.toDataURL("image/png") }).then(function (d) {
      setStatus(d && d.ok ? "已保存" : "保存失败: " + String((d && d.error) || ""));
    }).catch(function (e) { setStatus("保存失败: " + String(e)); });
  });
  document.getElementById("export").addEventListener("click", function () {
    setStatus("等待选择保存位置…");
    api("export", { id: state.id, name: nameInput.value, image: pad.toDataURL("image/png") }).then(function (d) {
      setStatus(d && d.ok ? "已另存为 " + d.path : (d && d.error === "cancelled" ? "已取消" : "另存失败: " + String((d && d.error) || "")));
    }).catch(function (e) { setStatus("另存失败: " + String(e)); });
  });
  document.getElementById("import").addEventListener("click", function () {
    setStatus("等待选择图片…");
    api("import", {}).then(function (d) {
      if (d && d.ok && d.image) {
        pushUndo();
        var img = new Image();
        img.onload = function () {
          paintBase();
          var scale = Math.min(W / img.width, H / img.height, 1);
          var w = img.width * scale, h = img.height * scale;
          ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
          if (d.name) nameInput.value = d.name;
          setStatus("已打开本地图片");
        };
        img.src = d.image;
      } else {
        setStatus(d && d.error === "cancelled" ? "已取消" : "打开失败: " + String((d && d.error) || ""));
      }
    }).catch(function (e) { setStatus("打开失败: " + String(e)); });
  });
  function boot() {
    paintBase();
    renderSwatches();
    syncTools();
    var query = new URLSearchParams(location.search);
    state.id = query.get("id") || "";
    fetch("/api/state?id=" + encodeURIComponent(state.id), { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.ok && d.item) {
        nameInput.value = d.item.name || "";
        if (d.item.image) {
          var img = new Image();
          img.onload = function () {
            var scale = Math.min(W / img.width, H / img.height, 1);
            var w = img.width * scale, h = img.height * scale;
            ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
          };
          img.src = d.item.image;
        }
      }
    }).catch(function () {});
  }
  boot();
})();
</script>
</body>
</html>`;

const CANVAS_WINDOW_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml
$lib = $env:DSH_ISLAND_WV
if ($lib) {
  $env:PATH = $lib + ';' + $env:PATH
  Set-Location -LiteralPath $lib
  try { [void][Reflection.Assembly]::LoadFrom((Join-Path $lib 'Microsoft.Web.WebView2.Core.dll')) } catch { }
  try { [void][Reflection.Assembly]::LoadFrom((Join-Path $lib 'Microsoft.Web.WebView2.Wpf.dll')) } catch { }
}
$baseUrl = $env:DSH_CANVAS_URL.TrimEnd('/')
$bounds = $env:DSH_CANVAS_BOUNDS
$bx = 120; $by = 80; $bw = 760; $bh = 520
if ($bounds) {
  $p = $bounds.Split(',')
  if ($p.Length -ge 4) { $bx = [double]$p[0]; $by = [double]$p[1]; $bw = [double]$p[2]; $bh = [double]$p[3] }
}
$window = New-Object System.Windows.Window
$window.Title = '灵动岛画板'
$window.Width = [math]::Max(420, $bw)
$window.Height = [math]::Max(320, $bh)
$window.Left = $bx
$window.Top = $by
$window.WindowStartupLocation = 'Manual'
$window.Background = [System.Windows.Media.Brushes]::White
$grid = New-Object System.Windows.Controls.Grid
$wv = New-Object Microsoft.Web.WebView2.Wpf.WebView2
$wv.HorizontalAlignment = 'Stretch'
$wv.VerticalAlignment = 'Stretch'
try {
  $cp = New-Object Microsoft.Web.WebView2.Wpf.CoreWebView2CreationProperties
  $cp.UserDataFolder = (Join-Path $env:LOCALAPPDATA 'DSH-Island-WebView2')
  $wv.CreationProperties = $cp
} catch { }
[void]$grid.Children.Add($wv)
$window.Content = $grid
$wv.Add_CoreWebView2InitializationCompleted({
  param($sender, $evt)
  try {
    if (-not $evt.IsSuccess) { return }
    $cfg = $wv.CoreWebView2.Settings
    $cfg.IsStatusBarEnabled = $false
    $cfg.AreDevToolsEnabled = $false
    $cfg.IsZoomControlEnabled = $false
    $wv.CoreWebView2.Navigate($global:CanvasUrl)
  } catch { }
})
$global:CanvasUrl = $baseUrl + '/canvas.html?id=' + $env:DSH_CANVAS_ID
$window.Add_ContentRendered({
  try { $wv.EnsureCoreWebView2Async($null) | Out-Null } catch { }
})
[void]$window.ShowDialog()
`;

let canvasWindows = [];

export function stopCanvasWindows() {
  for (const entry of canvasWindows) {
    try {
      entry.child.kill();
    } catch {}
    try {
      entry.server.close();
    } catch {}
  }
  canvasWindows = [];
}

/** Ask Windows for the DeepSeek Harness main window bounds (DIP). */
function queryDshBounds() {
  const script = String.raw`
Add-Type -Namespace W9 -Name U -MemberDefinition @'
public struct RECT { public int L; public int T; public int R; public int B; }
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
'@
$p = Get-Process -Name 'DeepSeek Harness' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if ($p) {
  $r = New-Object W9.U+RECT
  [void][W9.U]::GetWindowRect($p.MainWindowHandle, [ref]$r)
  Write-Output (([int]$r.L).ToString() + ',' + ([int]$r.T).ToString() + ',' + ([int]($r.R - $r.L)).ToString() + ',' + ([int]($r.B - $r.T)).ToString())
}
`;
  return runPS(script, {}, 4000);
}

/**
 * Open the drawing window for one canvas. Sized to half of the DSH window
 * (bounds passed from the web island, or queried from the OS for the desktop
 * island) and centred over it.
 */
export async function openCanvasWindow(id, bounds) {
  const item = readItem(id);
  if (!item) return { ok: false, error: 'canvas not found' };
  const wvLib = prepareWebView2Lib();
  if (!wvLib) return { ok: false, error: 'WebView2 SDK not found' };
  let rect = bounds && Number(bounds.w) > 0 && Number(bounds.h) > 0
    ? { x: Number(bounds.x) || 0, y: Number(bounds.y) || 0, w: Number(bounds.w), h: Number(bounds.h) }
    : null;
  if (!rect) {
    const res = await queryDshBounds();
    const parts = (res.out || '').split(',').map(Number);
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n)) && parts[2] > 200 && parts[3] > 200) {
      rect = { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
    } else {
      rect = { x: 120, y: 80, w: 900, h: 700 };
    }
  }
  const width = Math.max(380, Math.round(rect.w / 2));
  const height = Math.max(300, Math.round(rect.h / 2));
  const x = Math.round(rect.x + (rect.w - width) / 2);
  const y = Math.round(rect.y + (rect.h - height) / 2);
  return new Promise((resolve) => {
    const server = createServer(async (request, response) => {
      const send = (status, value) => {
        try {
          const text = JSON.stringify(value);
          response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text), 'cache-control': 'no-store' });
          response.end(text);
        } catch {}
      };
      const readJson = async () => {
        let body = '';
        try {
          for await (const chunk of request) {
            body += String(chunk);
            if (body.length > 32 * 1024 * 1024) break;
          }
        } catch {}
        try {
          return JSON.parse(body || '{}');
        } catch {
          return {};
        }
      };
      try {
        const parsed = new URL(String(request.url || '/'), 'http://127.0.0.1');
        const pathname = parsed.pathname;
        if (pathname === '/canvas.html') {
          response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(CANVAS_PAGE), 'cache-control': 'no-store' });
          response.end(CANVAS_PAGE);
          return;
        }
        if (pathname === '/api/state') {
          const idParam = parsed.searchParams.get('id') || id;
          const it = readItem(idParam);
          send(200, it ? { ok: true, item: { id: it.id, name: it.name, image: it.image || '' } } : { ok: false, error: 'not found' });
          return;
        }
        if (pathname === '/api/save' && request.method === 'POST') {
          const body = await readJson();
          const saved = canvasSave({ id: body.id || id, name: body.name, image: body.image });
          send(200, { ok: true, item: metaOf(saved) });
          return;
        }
        if (pathname === '/api/export' && request.method === 'POST') {
          const body = await readJson();
          const targetId = body.id || id;
          if (typeof body.image === 'string' && body.image.startsWith('data:image/')) canvasSave({ id: targetId, name: body.name, image: body.image });
          send(200, await canvasExportLocal(targetId));
          return;
        }
        if (pathname === '/api/import' && request.method === 'POST') {
          const picked = await runPS(OPEN_DIALOG_SCRIPT, {}, 180000);
          const file = picked.out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).pop() || '';
          if (!file) {
            send(200, { ok: false, error: 'cancelled' });
            return;
          }
          try {
            const bytes = readFileSync(file);
            const ext = (/\.([a-z0-9]+)$/i.exec(file) || [])[1] || 'png';
            const low = ext.toLowerCase();
            const mime = low === 'jpg' || low === 'jpeg' ? 'image/jpeg' : low === 'bmp' ? 'image/bmp' : 'image/png';
            send(200, { ok: true, image: 'data:' + mime + ';base64,' + bytes.toString('base64'), name: String(file).split(/[\\/]/).pop().replace(/\.[^.]+$/, '') });
          } catch (error) {
            send(200, { ok: false, error: String(error?.message || error) });
          }
          return;
        }
        send(404, { ok: false });
      } catch (error) {
        send(500, { ok: false, error: String(error?.message || error) });
      }
    });
    server.once('error', (error) => resolve({ ok: false, error: String(error?.message || error) }));
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      try {
        const child = spawn(
          'powershell.exe',
          ['-NoProfile', '-Sta', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', CANVAS_WINDOW_SCRIPT],
          {
            windowsHide: true,
            env: {
              ...process.env,
              DSH_ISLAND_WV: wvLib,
              DSH_CANVAS_URL: 'http://127.0.0.1:' + port,
              DSH_CANVAS_ID: id,
              DSH_CANVAS_BOUNDS: x + ',' + y + ',' + width + ',' + height,
            },
          }
        );
        const entry = { child, server };
        canvasWindows.push(entry);
        const clear = () => {
          try {
            server.close();
          } catch {}
          canvasWindows = canvasWindows.filter((e) => e !== entry);
        };
        child.on('exit', clear);
        child.on('error', clear);
        resolve({ ok: true, running: true, width, height });
      } catch (error) {
        try {
          server.close();
        } catch {}
        resolve({ ok: false, error: String(error?.message || error) });
      }
    });
  });
}

/** Unified op dispatch used by the host HTTP route and the desktop loopback. */
export async function handleCanvasOp(op, payload) {
  const body = payload && typeof payload === 'object' ? payload : {};
  switch (String(op || '')) {
    case 'list':
      return { ok: true, items: canvasList() };
    case 'create': {
      const item = canvasCreate(body.name);
      return { ok: true, item: metaOf(item) };
    }
    case 'get': {
      const item = readItem(body.id);
      return item ? { ok: true, item: { ...metaOf(item), image: item.image || '' } } : { ok: false, error: 'not found' };
    }
    case 'save': {
      const item = canvasSave({ id: body.id, name: body.name, image: body.image });
      return { ok: true, item: metaOf(item) };
    }
    case 'delete':
      return { ok: canvasDelete(body.id) };
    case 'import':
      return await canvasImportLocal();
    case 'export':
      return await canvasExportLocal(body.id);
    case 'open': {
      let id = String(body.id || '');
      if (!id) {
        const item = canvasCreate(body.name);
        id = item.id;
      }
      if (!existsSync(itemPath(id))) return { ok: false, error: 'canvas not found' };
      return await openCanvasWindow(id, body.bounds);
    }
    default:
      return { ok: false, error: 'unknown canvas op' };
  }
}
