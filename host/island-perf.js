/**
 * Windows hardware sampler for the island's Performance Monitor plugin
 * (concept sketch #8: 性能监控 — CPU / GPU / 内存 / 网络 / 硬盘).
 *
 * Sensor data comes from LibreHardwareMonitor (LibreHardwareMonitorLib.dll):
 * real CPU package / core temperatures (MSR/EC, not the bogus ACPI thermal
 * zone), per-core sensors, iGPU 3D load and shared GPU memory, NVMe/SSD
 * temperatures. Disk read/write throughput and network bytes still come from
 * Windows performance counters (LHM's storage throughput is empty on NVMe).
 *
 * One long-lived Windows PowerShell child prints one compact JSON line per
 * tick. The DLLs are copied once into a cache folder with the Mark-of-the-Web
 * (Zone.Identifier ADS) stripped: Windows PowerShell 5.1 refuses LoadFrom on
 * zone-identified assemblies (0x80131515).
 *
 * Everything is best-effort: the sampler never throws into the host, and
 * snapshot() simply reports nulls until the first tick arrives. The host
 * starts it only while a client demands it (island state requests carry
 * `perf=1`) and stops it again after the demand goes idle.
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Where to look for LibreHardwareMonitorLib.dll (first hit wins). */
export function lhmCandidates(env = process.env) {
  const list = [];
  if (env.DSH_LHM_DIR) list.push(env.DSH_LHM_DIR);
  list.push('D:\\ForzaHorzion\\ForzaHorzionDesktop\\LibreHardwareMonitor.Windows.Forms');
  if (env.ProgramFiles) list.push(join(env.ProgramFiles, 'LibreHardwareMonitor'));
  list.push('C:\\Program Files\\LibreHardwareMonitor');
  list.push('C:\\Program Files (x86)\\LibreHardwareMonitor');
  if (env.LOCALAPPDATA) list.push(join(env.LOCALAPPDATA, 'LibreHardwareMonitor'));
  return list;
}

export function findLhmDir(candidates) {
  for (const dir of candidates || lhmCandidates()) {
    try {
      if (dir && existsSync(join(dir, 'LibreHardwareMonitorLib.dll'))) return dir;
    } catch {
      /* try the next candidate */
    }
  }
  return '';
}

/**
 * Copy the LHM DLLs into a stable cache folder and strip Zone.Identifier from
 * each copy (Node's copyFileSync copies alternate streams, so the block would
 * follow the file otherwise). Returns the cache folder, or '' on failure.
 */
export function prepareLhmLib(sourceDir, cacheDir) {
  if (!sourceDir) return '';
  const target = cacheDir || join(homedir(), '.dsh', 'island-lhm-lib');
  try {
    mkdirSync(target, { recursive: true });
    let copied = 0;
    for (const name of readdirSync(sourceDir)) {
      if (!/\.dll$/i.test(name)) continue;
      const src = join(sourceDir, name);
      const dst = join(target, name);
      let need = true;
      try {
        const a = statSync(src);
        const b = statSync(dst);
        need = a.size !== b.size || a.mtimeMs > b.mtimeMs;
      } catch {
        need = true;
      }
      if (need) copyFileSync(src, dst);
      try {
        unlinkSync(dst + ':Zone.Identifier');
      } catch {
        /* no zone stream */
      }
      copied += 1;
    }
    if (!copied || !existsSync(join(target, 'LibreHardwareMonitorLib.dll'))) return '';
    return target;
  } catch {
    return '';
  }
}

const PS_SCRIPT = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$lib = $env:DSH_ISLAND_LHM
if (-not $lib) { exit 1 }
Set-Location -LiteralPath $lib
[void][Reflection.Assembly]::LoadFrom((Join-Path $lib 'LibreHardwareMonitorLib.dll'))

# Windows SMTC media sessions (音频监控): now-playing title / artist / status / position.
$smtcManager = $null
try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq ('IAsyncOperation' + [char]96 + '1') })[0]
  function AwaitOp($op, $type) { $asTaskGeneric.MakeGenericMethod($type).Invoke($null, @($op)).Result }
  [void][Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
  $smtcManager = AwaitOp ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
} catch { }

$static = $null
try {
  $vc = @(Get-CimInstance Win32_VideoController | Where-Object { $_.Name -and $_.Name -notmatch 'Basic Display|Remote|Parsec|Virtual' } | ForEach-Object { [string]$_.Name })
  $mem = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { [pscustomobject]@{ capacity = [int64]$_.Capacity; speed = [int]$_.Speed; configured = [int]$_.ConfiguredClockSpeed; type = [int]$_.SMBIOSMemoryType } })
  $disk = @(Get-CimInstance Win32_DiskDrive | Where-Object { $_.InterfaceType -ne 'USB' -and $_.Model -notmatch 'USB' } | Select-Object -First 1 | ForEach-Object { [pscustomobject]@{ model = [string]$_.Model; size = [int64]$_.Size } })
  $net = @(Get-NetAdapter -Physical | Where-Object { $_.Status -eq 'Up' } | Sort-Object Speed -Descending | Select-Object -First 1 | ForEach-Object { [pscustomobject]@{ name = [string]$_.InterfaceDescription; link = [int64]$_.Speed } })
  if ($vc.Count -gt 0 -or $mem.Count -gt 0 -or $disk.Count -gt 0 -or $net.Count -gt 0) {
    $static = [pscustomobject]@{ gpuNames = $vc; memory = $mem; disk = ($disk | Select-Object -First 1); net = ($net | Select-Object -First 1) }
  }
} catch { }

$computer = New-Object LibreHardwareMonitor.Hardware.Computer
$computer.IsCpuEnabled = $true
$computer.IsGpuEnabled = $true
$computer.IsMotherboardEnabled = $true
$computer.IsMemoryEnabled = $true
$computer.IsStorageEnabled = $true
$computer.IsNetworkEnabled = $true
$computer.IsControllerEnabled = $true
$computer.IsBatteryEnabled = $true
try { $computer.Open() } catch { }

while ($true) {
  $cpuTemp = $null; $coreMax = $null; $coreAvg = $null; $cpuLoad = $null
  $gpu3d = $null; $gpuUsed = $null; $gpuTotal = $null; $gpuTemp = $null; $gpuName = ''
  $diskTemp = $null; $diskName = ''
  $coreTemps = @()
  $coreList = @()
  $pTemp = @{}; $eTemp = @{}; $cTemp = @{}; $pVolt = @{}; $eVolt = @{}; $coreVolt = $null
  $coreLoads = @{}
  $cpuDone = $false
  try {
    foreach ($h in $computer.Hardware) {
      $h.Update()
      foreach ($sub in $h.SubHardware) { $sub.Update() }
    }
    foreach ($h in $computer.Hardware) {
      $type = [string]$h.HardwareType
      if ($type -eq 'Cpu' -and -not $cpuDone) {
        $cpuDone = $true
        foreach ($s in $h.Sensors) {
          if ($null -eq $s.Value) { continue }
          $st = [string]$s.SensorType; $sn = [string]$s.Name; $val = [double]$s.Value
          if ($st -eq 'Temperature') {
            if ($sn -eq 'CPU Package') { $cpuTemp = $val }
            elseif ($sn -eq 'Core Max') { $coreMax = $val }
            elseif ($sn -eq 'Core Average') { $coreAvg = $val }
            elseif ($sn -match '^(P-Core|E-Core) #\d+$') {
              $coreTemps += [pscustomobject]@{ n = $sn; v = [math]::Round($val, 1) }
              if ($sn -match '^P-Core #(\d+)$') { $pTemp[[int]$Matches[1]] = $val }
              elseif ($sn -match '^E-Core #(\d+)$') { $eTemp[[int]$Matches[1]] = $val }
            } elseif ($sn -match '^CPU Core #(\d+)$') { $cTemp[[int]$Matches[1]] = $val }
          } elseif ($st -eq 'Load') {
            if ($sn -eq 'CPU Total') { $cpuLoad = $val }
            elseif ($sn -match '^CPU Core #(\d+)(?: Thread #\d+)?$') {
              $ci = [int]$Matches[1]
              if (-not $coreLoads.ContainsKey($ci)) { $coreLoads[$ci] = @(0.0, 0) }
              $coreLoads[$ci][0] += $val
              $coreLoads[$ci][1] += 1
            }
          } elseif ($st -eq 'Voltage') {
            if ($sn -eq 'CPU Core') { $coreVolt = $val }
            elseif ($sn -match '^P-Core #(\d+)$') { $pVolt[[int]$Matches[1]] = $val }
            elseif ($sn -match '^E-Core #(\d+)$') { $eVolt[[int]$Matches[1]] = $val }
          }
        }
        $pMax = 0
        foreach ($k in @($pTemp.Keys)) { if ([int]$k -gt $pMax) { $pMax = [int]$k } }
        foreach ($k in @($pVolt.Keys)) { if ([int]$k -gt $pMax) { $pMax = [int]$k } }
        $idxSet = @{}
        foreach ($k in @($coreLoads.Keys)) { $idxSet[[int]$k] = $true }
        foreach ($k in @($pTemp.Keys)) { $idxSet[[int]$k] = $true }
        foreach ($k in @($cTemp.Keys)) { $idxSet[[int]$k] = $true }
        foreach ($k in @($eTemp.Keys)) { if ($pMax -gt 0) { $idxSet[$pMax + [int]$k] = $true } else { $idxSet[[int]$k] = $true } }
        foreach ($ci in ($idxSet.Keys | Sort-Object)) {
          $ld = $null
          if ($coreLoads.ContainsKey([int]$ci)) {
            $pair = $coreLoads[[int]$ci]
            if ($pair[1] -gt 0) { $ld = [math]::Round($pair[0] / $pair[1], 1) }
          }
          $tp = $null
          if ($pTemp.ContainsKey([int]$ci)) { $tp = $pTemp[[int]$ci] }
          elseif ($cTemp.ContainsKey([int]$ci)) { $tp = $cTemp[[int]$ci] }
          elseif ($pMax -gt 0 -and $eTemp.ContainsKey([int]$ci - $pMax)) { $tp = $eTemp[[int]$ci - $pMax] }
          elseif ($pMax -eq 0 -and $eTemp.ContainsKey([int]$ci)) { $tp = $eTemp[[int]$ci] }
          $vt = $coreVolt
          if ($pVolt.ContainsKey([int]$ci)) { $vt = $pVolt[[int]$ci] }
          elseif ($pMax -gt 0 -and $eVolt.ContainsKey([int]$ci - $pMax)) { $vt = $eVolt[[int]$ci - $pMax] }
          elseif ($pMax -eq 0 -and $eVolt.ContainsKey([int]$ci)) { $vt = $eVolt[[int]$ci] }
          $tRounded = $null; if ($null -ne $tp) { $tRounded = [math]::Round($tp, 1) }
          $vRounded = $null; if ($null -ne $vt) { $vRounded = [math]::Round($vt, 3) }
          $coreList += [pscustomobject]@{ n = [int]$ci; l = $ld; t = $tRounded; v = $vRounded }
        }
      } elseif ($type -like 'Gpu*' -and -not $gpuName) {
        $gpuName = [string]$h.Name
        $dedUsed = $null; $dedTotal = $null; $shrUsed = $null; $shrTotal = $null
        foreach ($s in $h.Sensors) {
          if ($null -eq $s.Value) { continue }
          $st = [string]$s.SensorType; $sn = [string]$s.Name; $v = [double]$s.Value
          if ($st -eq 'Load' -and $sn -eq 'D3D 3D' -and $null -eq $gpu3d) { $gpu3d = $v }
          elseif ($st -eq 'Temperature' -and $null -eq $gpuTemp) { $gpuTemp = $v }
          elseif ($sn -eq 'D3D Dedicated Memory Used' -or $sn -eq 'GPU Memory Used') { $dedUsed = $v }
          elseif ($sn -eq 'D3D Dedicated Memory Total' -or $sn -eq 'GPU Memory Total') { $dedTotal = $v }
          elseif ($sn -eq 'D3D Shared Memory Used') { $shrUsed = $v }
          elseif ($sn -eq 'D3D Shared Memory Total') { $shrTotal = $v }
        }
        if ($null -ne $dedUsed -and $null -ne $dedTotal -and $dedTotal -gt 0) { $gpuUsed = $dedUsed; $gpuTotal = $dedTotal }
        elseif ($null -ne $shrUsed -and $null -ne $shrTotal) { $gpuUsed = $shrUsed; $gpuTotal = $shrTotal }
      } elseif ($type -eq 'Storage' -and -not $diskName) {
        $diskName = [string]$h.Name
        foreach ($s in $h.Sensors) {
          if ($null -eq $s.Value) { continue }
          if ([string]$s.SensorType -eq 'Temperature' -and -not $diskTemp) { $diskTemp = [double]$s.Value }
        }
      }
    }
  } catch { }
  if ($null -eq $cpuTemp) { $cpuTemp = $coreMax }

  $audio = $null
  try {
    if ($smtcManager) {
      $best = $null
      foreach ($s in $smtcManager.GetSessions()) {
        $info = $s.GetPlaybackInfo()
        if ([string]$info.PlaybackStatus -eq 'Playing') { $best = $s; break }
        if (-not $best) { $best = $s }
      }
      if ($best) {
        $info = $best.GetPlaybackInfo()
        $props = AwaitOp ($best.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        $tl = $best.GetTimelineProperties()
        $audio = [pscustomobject]@{ title = [string]$props.Title; artist = [string]$props.Artist; app = [string]$best.SourceAppUserModelId; status = [string]$info.PlaybackStatus; pos = [double]$tl.Position.TotalSeconds; dur = [double]$tl.EndTime.TotalSeconds }
      }
    }
  } catch { }

  $dr = 0; $dw = 0; $nb = 0
  try {
    $ctr = Get-Counter -Counter '\PhysicalDisk(_Total)\Disk Read Bytes/sec','\PhysicalDisk(_Total)\Disk Write Bytes/sec','\Network Interface(*)\Bytes Total/sec' -MaxSamples 1 -ErrorAction SilentlyContinue
    foreach ($x in $ctr.CounterSamples) {
      $p = $x.Path.ToLowerInvariant(); $v = [double]$x.CookedValue
      if ($p -like '*physicaldisk(_total)*disk read bytes/sec*') { $dr = $v }
      elseif ($p -like '*physicaldisk(_total)*disk write bytes/sec*') { $dw = $v }
      elseif ($p -like '*network interface*bytes total/sec*' -and $p -notlike '*loopback*' -and $p -notlike '*pseudo*' -and $p -notlike '*isatap*' -and $p -notlike '*teredo*') { $nb += $v }
    }
  } catch { }

  $obj = [pscustomobject]@{
    t = $gpu3d; gu = $gpuUsed; gt = $gpuTotal; gn = $gpuName; gtemp = $gpuTemp;
    temp = $cpuTemp; cmax = $coreMax; cavg = $coreAvg; cload = $cpuLoad; cores = $coreTemps; cm = $coreList; cv = $coreVolt;
    dt = $diskTemp; dn = $diskName;
    dr = $dr; dw = $dw; nb = $nb; audio = $audio;
    static = $static
  }
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 5))
  [Console]::Out.Flush()
  Start-Sleep -Milliseconds 600
}
`;

const SMBIOS_MEMORY_TYPES = new Map([
  [20, 'DDR'],
  [21, 'DDR2'],
  [24, 'DDR3'],
  [26, 'DDR4'],
  [27, 'LPDDR'],
  [28, 'LPDDR2'],
  [29, 'LPDDR3'],
  [30, 'LPDDR4'],
  [34, 'DDR5'],
  [35, 'LPDDR5'],
]);

function finiteNumber(value) {
  const n = Number(value);
  return value !== null && value !== undefined && Number.isFinite(n) ? n : null;
}

/** Keep only the fields the island needs from the PowerShell `static` blob. */
export function normalizeHardware(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const gpuNames = Array.isArray(raw.gpuNames)
    ? raw.gpuNames.map((name) => String(name || '').trim()).filter(Boolean)
    : [];
  const modules = Array.isArray(raw.memory) ? raw.memory : [];
  const capacities = modules.map((m) => Number(m && m.capacity)).filter((n) => Number.isFinite(n) && n > 0);
  const speeds = modules.map((m) => Number(m && m.speed)).filter((n) => Number.isFinite(n) && n > 0);
  const configured = modules.map((m) => Number(m && m.configured)).filter((n) => Number.isFinite(n) && n > 0);
  const typeCode = modules.length ? Number(modules[0].type) : NaN;
  const disk = raw.disk && typeof raw.disk === 'object' ? raw.disk : null;
  const net = raw.net && typeof raw.net === 'object' ? raw.net : null;
  return {
    gpuNames,
    memory: {
      moduleCount: modules.length,
      moduleBytes: capacities.length ? capacities[0] : 0,
      totalBytes: capacities.reduce((sum, n) => sum + n, 0),
      speedMhz: speeds.length ? Math.max(...speeds) : 0,
      configuredMhz: configured.length ? Math.max(...configured) : 0,
      type: SMBIOS_MEMORY_TYPES.get(typeCode) || '',
    },
    disk: {
      model: disk && disk.model ? String(disk.model).trim() : '',
      sizeBytes: disk && Number.isFinite(Number(disk.size)) ? Number(disk.size) : 0,
    },
    network: {
      name: net && net.name ? String(net.name).trim() : '',
      linkBitsPerSec: net && Number.isFinite(Number(net.link)) ? Number(net.link) : 0,
    },
  };
}

export function createPerfSampler(options = {}) {
  const spawnImpl = typeof options.spawn === 'function' ? options.spawn : spawn;
  const platform = options.platform || process.platform;
  const restartCooldownMs = Number.isFinite(options.restartCooldownMs) ? options.restartCooldownMs : 30000;
  const locate = typeof options.locate === 'function' ? options.locate : () => prepareLhmLib(findLhmDir(options.candidates));
  let child = null;
  let started = false;
  let latest = null;
  let hardware = null;
  let lastExitAt = 0;

  function handleLine(line) {
    const text = String(line || '').trim();
    if (!text || text[0] !== '{') return;
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      return;
    }
    if (!data || typeof data !== 'object') return;
    if (data.static && !hardware) {
      try {
        hardware = normalizeHardware(data.static);
      } catch {
        hardware = null;
      }
    }
    latest = {
      at: Date.now(),
      gpuPct: finiteNumber(data.t),
      gpuMemUsedBytes: finiteNumber(data.gu),
      gpuMemTotalBytes: finiteNumber(data.gt),
      gpuName: typeof data.gn === 'string' ? data.gn : '',
      gpuTempC: finiteNumber(data.gtemp),
      cpuTempC: finiteNumber(data.temp),
      coreMaxC: finiteNumber(data.cmax),
      coreAvgC: finiteNumber(data.cavg),
      cpuLoadPct: finiteNumber(data.cload),
      coreTemps: Array.isArray(data.cores)
        ? data.cores
            .filter((c) => c && typeof c === 'object' && c.n)
            .slice(0, 32)
            .map((c) => ({ name: String(c.n), value: finiteNumber(c.v) }))
            .filter((c) => c.value !== null)
        : [],
      coreList: Array.isArray(data.cm)
        ? data.cm
            .filter((c) => c && typeof c === "object" && Number.isFinite(Number(c.n)))
            .slice(0, 64)
            .map((c) => ({ n: Math.round(Number(c.n)), load: finiteNumber(c.l), temp: finiteNumber(c.t), volt: finiteNumber(c.v) }))
        : [],
      cpuVoltage: finiteNumber(data.cv),
      diskTempC: finiteNumber(data.dt),
      diskName: typeof data.dn === 'string' ? data.dn : '',
      diskReadBps: finiteNumber(data.dr),
      diskWriteBps: finiteNumber(data.dw),
      netBps: finiteNumber(data.nb),
      audio:
        data.audio && typeof data.audio === 'object'
          ? {
              title: String(data.audio.title || ''),
              artist: String(data.audio.artist || ''),
              app: String(data.audio.app || ''),
              status: String(data.audio.status || ''),
              positionSec: finiteNumber(data.audio.pos),
              durationSec: finiteNumber(data.audio.dur),
            }
          : null,
    };
  }

  function ensureStarted(now = Date.now()) {
    if (started || platform !== 'win32') return false;
    if (lastExitAt && now - lastExitAt < restartCooldownMs) return false;
    let libDir = '';
    try {
      libDir = locate() || '';
    } catch {
      libDir = '';
    }
    if (!libDir) return false;
    started = true;
    try {
      const proc = spawnImpl(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PS_SCRIPT],
        { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, DSH_ISLAND_LHM: libDir } }
      );
      child = proc;
      if (proc.stdout && typeof proc.stdout.setEncoding === 'function') proc.stdout.setEncoding('utf8');
      let carry = '';
      if (proc.stdout && typeof proc.stdout.on === 'function') {
        proc.stdout.on('data', (chunk) => {
          carry += String(chunk || '');
          let index;
          while ((index = carry.indexOf('\n')) >= 0) {
            handleLine(carry.slice(0, index));
            carry = carry.slice(index + 1);
          }
          if (carry.length > 4_000_000) carry = '';
        });
      }
      if (typeof proc.on === 'function') {
        proc.on('error', () => {
          if (child === proc) child = null;
          started = false;
          lastExitAt = Date.now();
        });
        proc.on('exit', () => {
          if (child === proc) child = null;
          started = false;
          lastExitAt = Date.now();
        });
      }
      return true;
    } catch {
      child = null;
      started = false;
      lastExitAt = Date.now();
      return false;
    }
  }

  function stop() {
    const proc = child;
    child = null;
    started = false;
    if (proc) {
      try {
        proc.kill();
      } catch {
        /* already gone */
      }
    }
  }

  function snapshot() {
    return {
      at: latest ? latest.at : 0,
      gpuPct: latest ? latest.gpuPct : null,
      gpuMemUsedBytes: latest ? latest.gpuMemUsedBytes : null,
      gpuMemTotalBytes: latest ? latest.gpuMemTotalBytes : null,
      gpuName: latest ? latest.gpuName : '',
      gpuTempC: latest ? latest.gpuTempC : null,
      cpuTempC: latest ? latest.cpuTempC : null,
      coreMaxC: latest ? latest.coreMaxC : null,
      coreAvgC: latest ? latest.coreAvgC : null,
      cpuLoadPct: latest ? latest.cpuLoadPct : null,
      coreTemps: latest ? latest.coreTemps : [],
      coreList: latest ? latest.coreList : [],
      cpuVoltage: latest ? latest.cpuVoltage : null,
      diskTempC: latest ? latest.diskTempC : null,
      diskName: latest ? latest.diskName : '',
      diskReadBps: latest ? latest.diskReadBps : null,
      diskWriteBps: latest ? latest.diskWriteBps : null,
      netBps: latest ? latest.netBps : null,
      audio: latest ? latest.audio : null,
      hardware,
    };
  }

  return {
    ensureStarted,
    stop,
    snapshot,
    isRunning: () => started,
    /** test hook: feed a stdout line without a child process */
    feed: handleLine,
  };
}
