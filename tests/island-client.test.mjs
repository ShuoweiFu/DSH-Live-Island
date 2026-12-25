import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const SOURCE_PATH = fileURLToPath(new URL('../client/src/16-island.js', import.meta.url));
const source = readFileSync(SOURCE_PATH, 'utf8');
const context = vm.createContext({ console });
vm.runInContext(
  source +
    '\n;globalThis.__island = { islandRows, islandPriorityOf, islandCollapseRank, islandCounts, islandFocusConfig, islandMaterialConfig, islandWallpaperRects, islandWallpaperExpandedSize, islandLayoutConfig, islandThemeConfig, islandCpuModelName, islandGpuModelName, islandNetName, islandPerfGb, islandPerfMb, islandPerfByteRate, islandPerfBitRate, islandPerfView, islandClaudeBandFit, islandDayKey, islandDailyFortune, islandMineBoard, islandMineOpen, islandMemoryDeck, islandAudioView, islandAudioClock, islandPeakNow, islandPeakSchedule, islandPeakWaitText, islandShort, islandFormatTokens, islandApprovalDetailFromArguments, islandApprovalDetailFromChatCall, islandApprovalCommandFromChatCall, islandFindChatToolCall, islandFindChatToolCallInSnapshot, islandApprovalDetailKind, islandApprovalDetailStore, islandCollapsedDecisionPreview, islandToolInnerKind, islandStepDiff, islandDiffLines, islandDecodeLiteral }; ',
  context,
  { filename: SOURCE_PATH }
);
const island = context.__island;
const NOW = 1_800_000_000_000;
const weights = { approval: 1000, failure: 120, recency: 25, subagents: 8, workspace: 15, recencyTauMs: 300000 };

function hostSession(id, patch = {}) {
  return {
    sessionId: id,
    title: id,
    workspaceId: 'C:/work/demo',
    cwd: 'C:/work/demo',
    status: 'idle',
    displayStatus: 'idle',
    startedAt: NOW - 60_000,
    lastActivityAt: NOW,
    completedAt: 0,
    turn: 1,
    step: 0,
    currentStep: null,
    recentTools: [],
    context: null,
    usage: null,
    subagents: [],
    subagentCount: 0,
    approval: null,
    question: null,
    pendingInteraction: null,
    error: null,
    origin: null,
    parentSessionId: null,
    ...patch
  };
}

test('client island rows fold subagents, prefer live pending decisions, and rank decisions first', () => {
  const pending = { kind: 'approval', toolName: 'Bash', answer() {} };
  const sessionList = {
    ids: ['s1', 's2', 'sub'],
    byId: {
      s1: { displayTitle: 'Alpha', cwd: 'C:/work/demo', retainedBy: { mainView: 1 }, updatedAt: NOW },
      s2: { displayTitle: 'Beta', cwd: 'C:/work/demo', retainedBy: {}, updatedAt: NOW - 1000 },
      sub: { displayTitle: 'Child', cwd: 'C:/work/demo', origin: 'subagent', retainedBy: {}, updatedAt: NOW }
    }
  };
  const statusMap = new Map([
    ['s1', { running: true, pendingInteraction: pending, completionUnread: false }],
    ['s2', { running: false, pendingInteraction: null, completionUnread: true }]
  ]);
  const hostState = {
    config: { weights },
    sessions: [
      hostSession('s1', { status: 'tool_running', pendingInteraction: 'approval' }),
      hostSession('s2', { status: 'completed', completedAt: NOW - 1000 }),
      hostSession('s3', { status: 'thinking' }),
      hostSession('s4', { status: 'completed', completedAt: NOW - 20 * 60000 }),
      hostSession('s5', { status: 'idle' }),
      hostSession('sub', { status: 'thinking', origin: 'subagent' })
    ]
  };
  const rows = island.islandRows({
    hostState,
    sessionList,
    statusMap,
    now: NOW,
    currentSessionId: 's1',
    activeWorkspacePath: 'C:/work/demo'
  });
  assert.equal(rows.map((row) => row.id).join(','), 's1,s3,s2');
  assert.equal(rows[0].status, 'awaiting_approval');
  assert.equal(rows[0].pending, pending);
  assert.equal(rows[0].isCurrent, true);
  assert.equal(rows[1].status, 'thinking');
  assert.equal(rows[2].status, 'completed');
  assert.equal(rows[2].completionUnread, true);
  assert.equal(rows.some((row) => row.id === 'sub'), false);
  assert.equal(rows.some((row) => row.id === 's4'), false);
  assert.equal(rows.some((row) => row.id === 's5'), false);
  assert.ok(rows[0].rank > rows[1].rank);
  assert.ok(rows[1].rank > rows[2].rank);
});

test('client priority mirrors the host formula and collapse rank', () => {
  const base = { lastActivityAt: NOW, subagentCount: 0, workspaceId: 'C:/other', isCurrent: false };
  const approval = island.islandPriorityOf({ ...base, status: 'awaiting_approval' }, NOW, weights, 'C:/work/demo');
  const failed = island.islandPriorityOf({ ...base, status: 'failed' }, NOW, weights, 'C:/work/demo');
  const idle = island.islandPriorityOf({ ...base, status: 'idle' }, NOW, weights, 'C:/work/demo');
  const workspace = island.islandPriorityOf({ ...base, status: 'idle', workspaceId: 'C:/work/demo' }, NOW, weights, 'C:/work/demo');
  const subagents = island.islandPriorityOf({ ...base, status: 'idle', subagentCount: 3 }, NOW, weights, 'C:/work/demo');
  const old = island.islandPriorityOf({ ...base, status: 'idle', lastActivityAt: NOW - 600000 }, NOW, weights, 'C:/work/demo');
  assert.equal(approval, 1025);
  assert.equal(failed, 145);
  assert.equal(idle, 25);
  assert.equal(workspace, 40);
  assert.ok(Math.abs(subagents - (25 + 8 * Math.log(4))) < 1e-9);
  assert.ok(old < idle);
  assert.ok(island.islandCollapseRank({ status: 'awaiting_approval', priority: 0 }) > island.islandCollapseRank({ status: 'failed', priority: 0 }));
  assert.ok(island.islandCollapseRank({ status: 'failed', priority: 0 }) > island.islandCollapseRank({ status: 'thinking', priority: 0 }));
  assert.equal(
    JSON.stringify(island.islandCounts([{ status: 'thinking', subagentCount: 2 }, { status: 'awaiting_input', subagentCount: 0 }])),
    JSON.stringify({ total: 2, active: 1, awaiting: 1, failed: 0, subagents: 2 })
  );
});

test('client focus config clamps preferences and formats values', () => {
  assert.equal(
    JSON.stringify(island.islandFocusConfig({ islandFocus: { enabled: false, idleMinutes: 0, autoRepeatMinutes: 99, strict: true } })),
    JSON.stringify({ enabled: false, idleMinutes: 1, autoRepeatMinutes: 10, strict: true })
  );
  assert.equal(
    JSON.stringify(island.islandFocusConfig({})),
    JSON.stringify({ enabled: true, idleMinutes: 15, autoRepeatMinutes: 2, strict: false })
  );
  assert.equal(island.islandFormatTokens(1500), '1.5k');
  assert.equal(island.islandShort('abcdefgh', 5), 'abcd…');
});

test('client island peak follows DeepSeek Beijing windows with weekend off-peak', () => {
  const at = (day, hour, minute) => new Date(Date.UTC(2026, 11, day, hour - 8, minute));
  assert.equal(island.islandPeakNow(at(12, 12, 0)), false); // Saturday → off-peak all day
  assert.equal(island.islandPeakNow(at(13, 15, 30)), false); // Sunday → off-peak all day
  assert.equal(island.islandPeakNow(at(14, 12, 0)), true); // Monday noon → peak
  assert.equal(island.islandPeakNow(at(14, 3, 0)), false); // Monday 03:00 → window off-peak
  assert.equal(island.islandPeakNow(at(14, 8, 29)), false);
  assert.equal(island.islandPeakNow(at(14, 8, 30)), true);
});

test('client island peak schedule reports the wait until the next switch', () => {
  const at = (day, hour, minute) => new Date(Date.UTC(2026, 11, day, hour - 8, minute));
  const early = island.islandPeakSchedule(at(14, 0, 10)); // Monday 00:10 → peak until 00:30
  assert.equal(early.peak, true);
  assert.equal(early.nextMinutes, 20);
  const night = island.islandPeakSchedule(at(14, 1, 0)); // Monday 01:00 → off-peak until 08:30
  assert.equal(night.peak, false);
  assert.equal(night.nextMinutes, 450);
  const friday = island.islandPeakSchedule(at(18, 23, 30)); // Friday night → weekend off-peak at 00:00
  assert.equal(friday.peak, true);
  assert.equal(friday.nextMinutes, 30);
  const weekend = island.islandPeakSchedule(at(19, 12, 0)); // Saturday noon → Monday 00:30 peak
  assert.equal(weekend.peak, false);
  assert.equal(weekend.nextMinutes, 2190);
  assert.equal(island.islandPeakWaitText(20), '20m');
  assert.equal(island.islandPeakWaitText(60), '1h');
  assert.equal(island.islandPeakWaitText(450), '7h30m');
});

test('client island layout anchors, scales and clamps motion per concept', () => {
  assert.deepEqual(
    JSON.parse(JSON.stringify(island.islandLayoutConfig({}))),
    { position: 'center', size: 1, animation: 'full' }
  );
  assert.equal(island.islandLayoutConfig({ islandLayout: { position: 'left' } }).position, 'left');
  assert.equal(island.islandLayoutConfig({ islandLayout: { position: 'right' } }).position, 'right');
  assert.equal(island.islandLayoutConfig({ islandLayout: { position: 'top' } }).position, 'center');
  assert.equal(island.islandLayoutConfig({ islandLayout: { size: 0.5 } }).size, 0.85);
  assert.equal(island.islandLayoutConfig({ islandLayout: { size: 2 } }).size, 1.25);
  assert.equal(island.islandLayoutConfig({ islandLayout: { size: 'banana' } }).size, 1);
  assert.equal(island.islandLayoutConfig({ islandLayout: { animation: 'reduced' } }).animation, 'reduced');
  assert.equal(island.islandLayoutConfig({ islandLayout: { animation: 'off' } }).animation, 'off');
  assert.equal(island.islandLayoutConfig({ islandLayout: { animation: 'warp' } }).animation, 'full');
  assert.equal(island.islandLayoutConfig({ islandLayout: null }).position, 'center');
  assert.equal(island.islandLayoutConfig(null).animation, 'full');
});

test('client island performance plugin projects host system probe', () => {
  assert.equal(island.islandCpuModelName('12th Gen Intel(R) Core(TM) i7-12700H CPU'), 'Intel Core i7-12700H');
  assert.equal(island.islandCpuModelName('AMD Ryzen 7 5800H with Radeon Graphics'), 'AMD Ryzen 7 5800H with Radeon Graphics');
  assert.equal(island.islandCpuModelName(''), 'CPU');
  assert.equal(island.islandPerfView(null), null);
  assert.equal(island.islandPerfView({ enabled: false }), null);
  const view = island.islandPerfView({
    enabled: true,
    cpu: { usagePercent: 82.6, count: 16, model: '12th Gen Intel(R) Core(TM) i7-12700H CPU' },
    memory: { totalBytes: 17179869184, usedBytes: 10485760000, ratio: 0.61 },
    process: { rssBytes: 123456789 }
  });
  assert.equal(view.model, 'Intel Core i7-12700H');
  assert.equal(view.cpuPct, 83);
  assert.equal(view.coreCount, 16);
  assert.equal(view.memPct, 61);
  assert.equal(view.memTotal, 17179869184);
  assert.equal(view.rss, 123456789);
  const clamp = island.islandPerfView({ enabled: true, cpu: { usagePercent: 140 }, memory: { ratio: 3 } });
  assert.equal(clamp.cpuPct, 100);
  assert.equal(clamp.memPct, 100);
});

test('client island performance plugin formats every device line', () => {
  assert.equal(island.islandGpuModelName('Intel(R) Iris(R) Xe Graphics'), 'Intel Iris Xe');
  assert.equal(island.islandNetName('Intel(R) Wi-Fi 6E AX211 160MHz'), 'AX211');
  assert.equal(island.islandPerfGb(2147483648), '2GB');
  assert.equal(island.islandPerfGb(17179869184), '16GB');
  assert.equal(island.islandPerfGb(3110000000), '2.9GB');
  assert.equal(island.islandPerfMb(1073741824), '1024MB');
  assert.equal(island.islandPerfByteRate(5242880), '5.0MB/s');
  assert.equal(island.islandPerfByteRate(1048576), '1.0MB/s');
  assert.equal(island.islandPerfBitRate(800e6), '800Mbps');
  assert.equal(island.islandPerfBitRate(2402000000), '2.4Gbps');
  const view = island.islandPerfView({
    enabled: true,
    cpu: { usagePercent: 80, count: 20, model: '12th Gen Intel(R) Core(TM) i7-12700H CPU' },
    memory: { totalBytes: 17179869184, usedBytes: 14258462720, ratio: 0.83 },
    temperatureC: 94,
    gpu: { usagePercent: 10, memoryUsedBytes: 3110000000, memoryTotalBytes: 8589934592, name: 'Intel(R) Iris(R) Xe Graphics', integrated: true, temperatureC: 63.4 },
    network: { bytesPerSec: 100e6, linkBitsPerSec: 1e9, name: 'Intel(R) Wi-Fi 6E AX211 160MHz' },
    disk: { readBytesPerSec: 5242880, writeBytesPerSec: 12582912, model: 'PCIe-8 SSD 512GB', sizeBytes: 512110190592, temperatureC: 55 },
    coreMaxC: 94, coreAvgC: 79.4, coreTemperatures: [{ name: 'P-Core #1', value: 88.2 }, { name: 'E-Core #1', value: 71 }],
    hardware: {
      gpuNames: ['Intel(R) Iris(R) Xe Graphics'],
      memory: { moduleCount: 8, moduleBytes: 2147483648, totalBytes: 17179869184, speedMhz: 6400, configuredMhz: 4800, type: 'LPDDR5' },
      disk: { model: 'PCIe-8 SSD 512GB', sizeBytes: 512110190592 },
      network: { name: 'Intel(R) Wi-Fi 6E AX211 160MHz', linkBitsPerSec: 1e9 }
    }
  });
  assert.equal(view.tempC, 94);
  assert.equal(view.hasGpu, true);
  assert.equal(view.gpuName, 'Intel Iris Xe');
  assert.equal(view.gpuPct, 10);
  assert.equal(view.gpuIntegrated, true);
  assert.equal(view.gpuMemPct, 36);
  assert.equal(view.gpuTempC, 63);
  assert.equal(view.diskTempC, 55);
  assert.equal(view.coreMaxC, 94);
  assert.equal(view.coreTemperatures.length, 2);
  assert.equal(view.hasNet, true);
  assert.equal(view.netName, 'AX211');
  assert.equal(view.netPct, 80);
  assert.equal(view.hasDisk, true);
  assert.equal(view.diskReadBps, 5242880);
  assert.equal(view.diskWriteBps, 12582912);
  assert.equal(view.memType, 'LPDDR5');
  assert.equal(view.memOnboard, true);
  assert.equal(view.memModuleCount, 8);
  assert.equal(view.memSpeedMhz, 6400);
  assert.equal(view.memConfiguredMhz, 4800);
});

test('client island plugin helpers: fortune, minesweeper, memory, audio', () => {
  assert.equal(island.islandDayKey(new Date(2026, 11, 19)), '2026-12-19');
  const f1 = island.islandDailyFortune('2026-12-19');
  const f2 = island.islandDailyFortune('2026-12-19');
  assert.deepEqual(JSON.parse(JSON.stringify(f1)), JSON.parse(JSON.stringify(f2)));
  assert.ok(f1.luck >= 40 && f1.luck <= 100);
  assert.notEqual(f1.doAct, f1.avoidAct);
  const board = island.islandMineBoard(6, 6);
  assert.equal(board.length, 36);
  assert.equal(board.filter((c) => c.mine).length, 6);
  const mineIdx = board.findIndex((c) => c.mine);
  const opened = island.islandMineOpen(board, 6, mineIdx);
  assert.equal(opened[mineIdx].open, true);
  assert.equal(opened.filter((c) => c.open).length, 1);
  const safeIdx = board.findIndex((c) => !c.mine && c.adj === 0);
  if (safeIdx >= 0) {
    const flood = island.islandMineOpen(board, 6, safeIdx);
    assert.equal(flood.filter((c) => c.open && c.mine).length, 0);
    assert.ok(flood.filter((c) => c.open).length >= 1);
  }
  const deck = island.islandMemoryDeck();
  assert.equal(deck.length, 16);
  const counts = {};
  for (const c of deck) counts[c.sym] = (counts[c.sym] || 0) + 1;
  assert.equal(Object.values(counts).every((v) => v === 2), true);
  assert.equal(island.islandAudioClock(97), '1:37');
  assert.equal(island.islandAudioView(null), null);
  assert.equal(island.islandAudioView({ audio: { title: '', status: 'Playing' } }), null);
  const av = island.islandAudioView({ audio: { title: 'A MOMENT APART', artist: 'x', status: 'Playing', positionSec: 97, durationSec: 203 } });
  assert.equal(av.playing, true);
  assert.equal(av.durationSec, 203);
});

test('client island claude-style toolbar gap leaves the island inside the free band', () => {
  const rect = (left, right) => ({ left, right, width: right - left, height: 28, top: 0, bottom: 28 });
  const title = [{ getBoundingClientRect: () => rect(10, 320) }];
  const tabs = [{ getBoundingClientRect: () => rect(820, 1500) }];
  const body = {
    hasAttribute: (name) => name === 'data-dsh-claude-style',
    querySelectorAll: (sel) => (sel.includes('data-dsh-view-tabs') ? tabs : title),
  };
  context.document = { body, documentElement: { dataset: { lgClaudeStyle: 'on' } } };
  const fit = island.islandClaudeBandFit();
  assert.deepEqual(JSON.parse(JSON.stringify(fit)), { left: 330, right: 810, center: 570, maxWidth: 480 });
  // skin stamp missing → no fit, island keeps its default centred position
  context.document.documentElement.dataset.lgClaudeStyle = '';
  assert.equal(island.islandClaudeBandFit(), null);
  context.document.documentElement.dataset.lgClaudeStyle = 'on';
  // gap narrower than the capsule minimum → give up rather than overlap
  tabs[0] = { getBoundingClientRect: () => rect(380, 900) };
  assert.equal(island.islandClaudeBandFit(), null);
  // view tabs absent → null
  tabs.length = 0;
  assert.equal(island.islandClaudeBandFit(), null);
  delete context.document;
});

test('client island theme follows the app theme unless pinned', () => {
  assert.equal(island.islandThemeConfig({}, false), 'light');
  assert.equal(island.islandThemeConfig({}, true), 'dark');
  assert.equal(island.islandThemeConfig({ islandTheme: 'auto' }, true), 'dark');
  assert.equal(island.islandThemeConfig({ islandTheme: 'auto' }, false), 'light');
  assert.equal(island.islandThemeConfig({ islandTheme: 'light' }, true), 'light');
  assert.equal(island.islandThemeConfig({ islandTheme: 'dark' }, false), 'dark');
  assert.equal(island.islandThemeConfig({ islandTheme: 'banana' }, true), 'dark');
  assert.equal(island.islandThemeConfig(null, false), 'light');
});

test('client island material follows the theme mode with independent clamped knobs', () => {
  const liquid = island.islandMaterialConfig({
    module: 'glass',
    islandMaterial: { mode: 'auto', opacity: 0.66, blur: 30, saturation: 1.34, brightness: 1.02, highlight: 0.5, grain: 0.18 }
  });
  assert.equal(liquid.mode, 'liquid');
  assert.equal(liquid.requestedMode, 'auto');
  assert.equal(liquid.vars['--island-glass-pct'], '66.0%');
  assert.equal(liquid.vars['--island-glass-strong-pct'], '76.0%');
  assert.equal(liquid.vars['--island-material-blur'], '30px');
  assert.match(liquid.vars['--island-noise'], /^url\("data:image\/svg\+xml,/);
  assert.match(liquid.vars['--island-noise'], /feTurbulence/);

  assert.equal(island.islandMaterialConfig({ module: 'wallpaper' }).mode, 'frost');
  assert.equal(island.islandMaterialConfig({ module: 'elysia' }).mode, 'frost');
  assert.equal(island.islandMaterialConfig({ module: 'glass', islandMaterial: { mode: 'frost' } }).mode, 'frost');
  assert.equal(island.islandMaterialConfig({ module: 'wallpaper', islandMaterial: { mode: 'liquid' } }).mode, 'liquid');

  const clamped = island.islandMaterialConfig({
    module: 'glass',
    islandMaterial: { mode: 'nonsense', opacity: 99, blur: -5, saturation: 9, brightness: 0, highlight: 2, grain: 9 }
  });
  assert.equal(clamped.mode, 'liquid');
  assert.equal(clamped.requestedMode, 'auto');
  assert.equal(clamped.opacity, 0.95);
  assert.equal(clamped.strongOpacity, 0.97);
  assert.equal(clamped.blur, 0);
  assert.equal(clamped.saturation, 2.4);
  assert.equal(clamped.brightness, 0.75);
  assert.equal(clamped.highlight, 1);
  assert.equal(clamped.grain, 0.6);
  assert.equal(clamped.vars['--island-glass-pct'], '95.0%');
});

test('client custom wallpaper geometry matches DynamicIsland background_rects semantics', () => {
  // 16:9 wallpaper into a 16:9 panel: full image, no crop.
  const exact = island.islandWallpaperRects(1600, 900, 640, 360, 'cover', 0.5, 0.5, 1);
  assert.equal(exact.sx, 0);
  assert.equal(exact.sy, 0);
  assert.equal(exact.sw, 1600);
  assert.equal(exact.sh, 900);
  assert.equal(exact.x, 0);
  assert.equal(exact.y, 0);
  assert.equal(exact.w, 640);
  assert.equal(exact.h, 360);

  // 16:9 wallpaper into 640x620 (cover): crop horizontally around the anchor.
  const cover = island.islandWallpaperRects(1600, 900, 640, 620, 'cover', 0.5, 0.5, 1);
  const scale = 620 / 900;
  assert.ok(Math.abs(cover.sh - 900) < 1e-6);
  assert.ok(Math.abs(cover.sw - 640 / scale) < 1e-6);
  assert.ok(Math.abs(cover.sx - (1600 - cover.sw) / 2) < 1e-6);
  assert.equal(cover.sy, 0);
  assert.ok(Math.abs(cover.w - 640) < 1e-6);
  assert.ok(Math.abs(cover.h - 620) < 1e-6);
  // Anchor clamps to the image edge instead of exposing empty space.
  assert.equal(island.islandWallpaperRects(1600, 900, 640, 620, 'cover', 0, 0, 1).sx, 0);
  assert.ok(Math.abs(island.islandWallpaperRects(1600, 900, 640, 620, 'cover', 1, 1, 1).sx - (1600 - cover.sw)) < 1e-6);
  // Zoom 2 crops half as much source area.
  const zoomed = island.islandWallpaperRects(1600, 900, 640, 620, 'cover', 0.5, 0.5, 2);
  assert.ok(Math.abs(zoomed.sw - cover.sw / 2) < 1e-6);
  assert.ok(Math.abs(zoomed.sh - cover.sh / 2) < 1e-6);

  // Contain letterboxes the whole image and centres it.
  const contain = island.islandWallpaperRects(1600, 900, 640, 620, 'contain', 0.5, 0.5, 1);
  assert.equal(contain.sw, 1600);
  assert.equal(contain.sh, 900);
  assert.ok(Math.abs(contain.w - 640) < 1e-6);
  assert.ok(Math.abs(contain.h - 360) < 1e-6);
  assert.ok(Math.abs(contain.y - 130) < 1e-6);

  // Expanded island dimensions follow the wallpaper aspect ratio inside safe bounds.
  const wide = island.islandWallpaperExpandedSize({ width: 1600, height: 900 });
  assert.equal(wide.width, 640);
  assert.equal(wide.totalHeight, 360);
  assert.equal(wide.panelHeight, 314);
  const portrait = island.islandWallpaperExpandedSize({ width: 900, height: 1600 });
  assert.ok(portrait.width >= 360 && portrait.width <= 640);
  assert.ok(portrait.totalHeight >= 360 && portrait.totalHeight <= 666);
  assert.ok(Math.abs(portrait.width / portrait.totalHeight - 900 / 1600) < 0.02);

  const custom = island.islandMaterialConfig({
    module: 'glass',
    islandMaterial: {
      mode: 'custom',
      background: { present: true, rev: 'r1', name: 'wall.png', width: 1600, height: 900, fit: 'cover', dim: 45, zoom: 1, anchorX: 0.5, anchorY: 0.5 }
    }
  });
  assert.equal(custom.mode, 'custom');
  assert.equal(custom.backgroundActive, true);
  assert.equal(custom.vars['--island-expanded-w'], '640px');
  assert.equal(custom.vars['--island-panel-max-h'], '314px');
  const noImage = island.islandMaterialConfig({ islandMaterial: { mode: 'custom', background: { present: false } } });
  assert.equal(noImage.backgroundActive, false);
  assert.equal(noImage.vars['--island-expanded-w'], undefined);
});

test('island overlay feeds selector hooks a selector', () => {
  // The standard slot props are selector hooks: calling them with no
  // arguments reaches memoizedSelector(undefined) and crashes the whole
  // shell.overlay entry, leaving the backdrop but no island.
  for (const hook of ['useSessions', 'useSessionStatus', 'useWorkspaces']) {
    assert.match(source, new RegExp(hook + '\\(\\(state\\) => state\\)'));
    assert.doesNotMatch(source, new RegExp(hook + '\\(\\)'));
  }
});

test('approval bridge resolves nested PTC calls and publishes bounded details', () => {
  const root = {
    callId: 'call_root',
    name: 'run_code',
    phase: 'start',
    subCalls: [
      {
        callId: 'call_root:ptc:1',
        name: 'pwsh',
        phase: 'start',
        argsRaw: JSON.stringify({ command: 'npm test', workdir: 'D:/work/demo' })
      }
    ]
  };
  const call = island.islandFindChatToolCall(root, 'call_root:ptc:1');
  assert.equal(call && call.name, 'pwsh');
  const detail = island.islandApprovalDetailFromChatCall(call);
  assert.equal(detail.kind, 'command');
  assert.equal(detail.text, 'npm test');
  assert.equal(island.islandApprovalCommandFromChatCall(call), 'npm test');
  const snapshot = { nodes: new Map([['n1', { kind: 'tool-call', data: { root } }]]) };
  assert.equal(island.islandFindChatToolCallInSnapshot(snapshot, 'call_root:ptc:1').name, 'pwsh');
  assert.equal(island.islandFindChatToolCallInSnapshot(snapshot, 'missing'), null);

  const edit = island.islandApprovalDetailFromChatCall({
    callId: 'call_edit',
    name: 'edit',
    argsRaw: JSON.stringify({ file_path: 'D:/work/demo/app.js', old_string: 'const answer = 1;', new_string: 'const answer = 2;' })
  });
  assert.equal(edit.kind, 'code');
  assert.match(edit.text, /app\.js/);
  assert.match(edit.text, /--- old_string/);
  assert.match(edit.text, /\+\+\+ new_string/);

  const huge = 'x'.repeat(4500);
  const clipped = island.islandApprovalDetailFromArguments(JSON.stringify({ command: huge }), 'pwsh');
  assert.equal(clipped.text.length, 4000);
  assert.equal(clipped.truncated, true);

  island.islandApprovalDetailStore.publish('call_root:ptc:1', detail);
  assert.equal(island.islandApprovalDetailStore.get('call_root:ptc:1').text, 'npm test');
  island.islandApprovalDetailStore.publish('call_root:ptc:1', null);
  assert.equal(island.islandApprovalDetailStore.get('call_root:ptc:1'), null);
});


test('collapsed preview names the pending operation or question first', () => {
  const approval = island.islandCollapsedDecisionPreview(
    {
      status: 'awaiting_approval',
      approval: { detail: { kind: 'command', text: '\n  npm test -- island  \nsecond line' } },
      pending: null
    },
    false
  );
  assert.equal(JSON.stringify(approval), JSON.stringify({ kind: 'approval', text: 'npm test -- island' }));

  const question = island.islandCollapsedDecisionPreview(
    { status: 'awaiting_input', pending: { kind: 'question', questions: [{ question: 'Which branch should I use?' }] } },
    false
  );
  assert.equal(JSON.stringify(question), JSON.stringify({ kind: 'question', text: 'Which branch should I use?' }));

  assert.equal(island.islandCollapsedDecisionPreview({ status: 'thinking' }, false), null);
  assert.equal(island.islandCollapsedDecisionPreview({ status: 'awaiting_approval', approval: { detail: { text: 'x' } } }, true), null);
});

test('island material owns a dark tint and light ink instead of the page overlay', () => {
  const cssPath = fileURLToPath(new URL('../client/src/07-styles.js', import.meta.url));
  const css = readFileSync(cssPath, 'utf8');
  const start = css.indexOf('.lg-island-root[data-material] {');
  const end = css.indexOf('/* Fill and backdrop pass:', start);
  assert.ok(start > 0, 'material block must exist');
  assert.ok(end > start, 'material block must end before the fill pass');
  const block = css.slice(start, end);
  assert.match(block, /--island-glass: rgb\(18 22 31 \//);
  assert.match(block, /--island-glass-strong: rgb\(18 22 31 \//);
  assert.doesNotMatch(block, /--dsw-alias-bg-overlay/);
  assert.match(block, /--island-ink: rgba\(246, 248, 252, 0\.96\)/);
});


test('run_code edit steps read as edits and expose a real before/after diff', () => {
  const code = 'const e = await tools.edit({file_path:"client/src/a.js",old_string:"const a = 1;\\nconst b = 2;",new_string:"const a = 1;\\nconst b = 3;"});';
  assert.equal(island.islandToolInnerKind(code), 'edit');
  const tool = { name: 'run_code', detail: { kind: 'code', text: code } };
  // islandToolKind is not exported; stepDiff itself proves the inner edit path.
  const diff = island.islandStepDiff(tool);
  assert.equal(diff.kind, 'edit');
  assert.equal(diff.path, 'client/src/a.js');
  assert.equal(diff.before, 'const a = 1;\nconst b = 2;');
  assert.equal(diff.after, 'const a = 1;\nconst b = 3;');
  const view = island.islandDiffLines(diff.before, diff.after);
  assert.equal(view.added, 1);
  assert.equal(view.removed, 1);
  assert.ok(view.lines.some((line) => line.type === 'add' && line.text === 'const b = 3;'));
  assert.equal(island.islandDecodeLiteral('"a\\nb"'), 'a\nb');
});
