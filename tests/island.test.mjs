import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';

import {
  DEFAULT_ISLAND_CONFIG,
  applySessionEvent,
  assistantMessageText,
  claudeActivityMindmap,
  claudeSidecarPath,
  createSessionRecord,
  extractMindmapBlock,
  createUsageStore,
  islandPriority,
  isPeakNow,
  mountIsland,
  normalizeIslandConfig,
  normalizePricing,
} from '../host/island.js';
import { createPerfSampler, findLhmDir, normalizeHardware } from '../host/island-perf.js';
import { backgroundImage, clearBackground, readBackgroundMeta, saveBackground } from '../host/island-background.js';

const NOW = 1_800_000_000_000;

function recordFor(id = 's1') {
  return createSessionRecord({ id, cwd: 'C:/work/demo', createdAt: NOW - 10_000 }, NOW - 10_000);
}

test('session reducer follows the turn lifecycle and records usage', () => {
  const record = recordFor();

  applySessionEvent(record, { type: 'turn/start', data: { turn: 1 }, time: NOW }, { now: NOW });
  assert.equal(record.status, 'thinking');
  assert.equal(record.turn, 1);
  assert.equal(record.completedAt, null);

  applySessionEvent(record, { type: 'tool/call', data: { turn: 1, step: 0, callId: 'c1', name: 'bash', arguments: JSON.stringify({ command: 'rm -rf build' }) }, time: NOW + 10 }, { now: NOW + 10 });
  assert.equal(record.status, 'tool_running');
  assert.equal(record.usage.toolCallCount, 1);
  assert.equal(record.recentTools.length, 1);
  assert.equal(record.recentTools[0].status, 'running');
  assert.equal(record.recentTools[0].detail.kind, 'command');
  assert.equal(record.recentTools[0].detail.text, 'rm -rf build');

  applySessionEvent(record, {
    type: 'tool/result',
    data: { turn: 1, step: 0, message: { toolCallId: 'c1', isError: true }, error: { name: 'BashError' } },
    time: NOW + 20,
  }, { now: NOW + 20 });
  assert.equal(record.status, 'thinking');
  assert.equal(record.recentTools[0].status, 'error');
  assert.equal(record.recentTools[0].error, 'BashError');

  applySessionEvent(record, {
    type: 'assistant/message',
    data: { turn: 1, step: 0, usage: { inputTokens: 1000, cacheReadTokens: 4000, cacheWriteTokens: 500, outputTokens: 250 } },
    time: NOW + 30,
  }, { now: NOW + 30 });
  assert.deepEqual(
    { ...record.usage },
    { uncachedInputTokens: 1000, cacheReadTokens: 4000, cacheWriteTokens: 500, outputTokens: 250, toolCallCount: 1 },
  );

  applySessionEvent(record, {
    type: 'approval/asked',
    data: { id: 'a1', toolName: 'bash', callId: 'c1', reason: 'run the tests' },
    time: NOW + 40,
  }, { now: NOW + 40 });
  assert.equal(record.status, 'awaiting_approval');
  assert.equal(record.approval.toolName, 'bash');
  assert.equal(record.approval.detail.kind, 'command');
  assert.equal(record.approval.detail.text, 'rm -rf build');
  assert.equal(record.approval.detail.truncated, false);

  applySessionEvent(record, { type: 'approval/decided', data: { id: 'a1', outcome: 'rejected' }, time: NOW + 50 }, { now: NOW + 50 });
  assert.equal(record.status, 'thinking');
  assert.equal(record.approval, null);

  applySessionEvent(record, { type: 'turn/end', data: { turn: 1, reason: { error: { message: 'boom' } } }, time: NOW + 60 }, { now: NOW + 60 });
  assert.equal(record.status, 'failed');
  assert.equal(record.error, 'boom');
  assert.equal(record.completedAt, NOW + 60);
});

test('PTC approval detail comes from the inner dispatch arguments', () => {
  const record = recordFor('ptc');
  applySessionEvent(record, { type: 'turn/start', data: { turn: 1 }, time: NOW }, { now: NOW });
  applySessionEvent(record, {
    type: 'tool/call',
    data: { callId: 'root-1', name: 'run_code', arguments: JSON.stringify({ code: 'await tools.pwsh({command: "npm test"})' }) },
    time: NOW + 1,
  }, { now: NOW + 1 });
  applySessionEvent(record, {
    type: 'tool/ptc-dispatch-start',
    data: {
      rootCallId: 'root-1',
      parentCallId: 'root-1',
      subCallId: 'root-1:ptc:1',
      name: 'pwsh',
      arguments: { description: 'Run tests', command: 'npm test', sandbox_permissions: 'workspace-write' },
    },
    time: NOW + 2,
  }, { now: NOW + 2 });
  assert.equal(record.label, 'pwsh');
  assert.equal(record.usage.toolCallCount, 1);

  applySessionEvent(record, {
    type: 'approval/asked',
    data: { id: 'a-ptc', toolName: 'pwsh', callId: 'root-1:ptc:1', reason: 'escalate sandbox' },
    time: NOW + 3,
  }, { now: NOW + 3 });
  assert.equal(record.approval.detail.kind, 'command');
  assert.equal(record.approval.detail.text, 'npm test');
});

test('edit approval detail includes the path plus old and new text', () => {
  const record = recordFor('ptc-edit');
  applySessionEvent(record, {
    type: 'tool/ptc-dispatch-start',
    data: {
      subCallId: 'root-2:ptc:1',
      name: 'edit',
      arguments: {
        file_path: 'D:/work/demo/app.js',
        old_string: 'const answer = 1;',
        new_string: 'const answer = 2;',
      },
    },
    time: NOW + 1,
  }, { now: NOW + 1 });
  applySessionEvent(record, {
    type: 'approval/asked',
    data: { id: 'a-edit', toolName: 'edit', callId: 'root-2:ptc:1', reason: 'workspace write' },
    time: NOW + 2,
  }, { now: NOW + 2 });
  assert.equal(record.approval.detail.kind, 'code');
  assert.match(record.approval.detail.text, /D:\/work\/demo\/app\.js/);
  assert.match(record.approval.detail.text, /const answer = 1;/);
  assert.match(record.approval.detail.text, /const answer = 2;/);
});

test('recent tool ring respects the configured capacity', () => {
  const record = recordFor();
  for (let index = 0; index < 4; index += 1) {
    applySessionEvent(record, {
      type: 'tool/call',
      data: { callId: 'c' + index, name: 'tool' + index },
      time: NOW + index,
    }, { capacity: 2, now: NOW + index });
  }
  assert.deepEqual(record.recentTools.map((item) => item.callId), ['c2', 'c3']);
});

test('turn/end maps abort and max-tokens to cancelled and completed', () => {
  const aborted = recordFor('aborted');
  applySessionEvent(aborted, { type: 'turn/end', data: { turn: 1, reason: { aborted: { reason: 'user' } } }, time: NOW }, { now: NOW });
  assert.equal(aborted.status, 'cancelled');

  const maxed = recordFor('maxed');
  applySessionEvent(maxed, { type: 'turn/end', data: { turn: 1, reason: 'max-tokens' }, time: NOW }, { now: NOW });
  assert.equal(maxed.status, 'completed');
  assert.equal(maxed.error, 'max-tokens');

  // Current DSH (0.2/0.3) emits discriminated TurnEndReason objects.
  const done = recordFor('done-kind');
  applySessionEvent(done, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } }, time: NOW + 1 }, { now: NOW + 1 });
  assert.equal(done.status, 'completed');
  assert.equal(done.label, 'Completed');
  assert.equal(done.error, null);

  const maxedKind = recordFor('maxed-kind');
  applySessionEvent(maxedKind, { type: 'turn/end', data: { turn: 1, reason: { kind: 'max-tokens' } }, time: NOW + 2 }, { now: NOW + 2 });
  assert.equal(maxedKind.status, 'completed');
  assert.equal(maxedKind.error, 'max-tokens');

  const failedKind = recordFor('failed-kind');
  applySessionEvent(failedKind, { type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: { message: 'rate limited', code: 'RATE_LIMIT' } } }, time: NOW + 3 }, { now: NOW + 3 });
  assert.equal(failedKind.status, 'failed');
  assert.equal(failedKind.error, 'rate limited');

  const abortedKind = recordFor('aborted-kind');
  applySessionEvent(abortedKind, { type: 'turn/end', data: { turn: 1, reason: { kind: 'aborted', reason: { kind: 'user' } } }, time: NOW + 4 }, { now: NOW + 4 });
  assert.equal(abortedKind.status, 'cancelled');
});

test('priority makes pending decisions outrank failures and recency', () => {
  const weights = { ...DEFAULT_ISLAND_CONFIG.weights };
  const approval = islandPriority({ status: 'awaiting_approval', lastActivityAt: NOW }, NOW, weights);
  const question = islandPriority({ status: 'awaiting_input', lastActivityAt: NOW }, NOW, weights);
  const failure = islandPriority({ status: 'failed', lastActivityAt: NOW }, NOW, weights);
  const idle = islandPriority({ status: 'idle', lastActivityAt: NOW }, NOW, weights);
  assert.equal(approval, weights.approval + weights.recency);
  assert.equal(question, weights.approval + weights.recency);
  assert.equal(failure, weights.failure + weights.recency);
  assert.ok(approval > failure);
  assert.ok(failure > idle);
  assert.ok(islandPriority({ status: 'idle', lastActivityAt: NOW }, NOW, weights)
    > islandPriority({ status: 'idle', lastActivityAt: NOW - 600_000 }, NOW, weights));

  const boosted = islandPriority({
    status: 'idle',
    lastActivityAt: NOW,
    subagentCount: 3,
    workspaceId: 'D:/work/demo',
  }, NOW, { ...weights, activeWorkspacePath: 'D:/work/demo' });
  assert.ok(boosted > idle);
  assert.equal(boosted - idle, weights.workspace + weights.subagents * Math.log1p(3));
});

test('config normalization clamps ranges and drops unknown keys', () => {
  const config = normalizeIslandConfig({
    heartbeatIntervalMs: 1,
    approvalTimeoutMs: 1,
    recentToolsCapacity: 100,
    contextWarnRatio: 2,
    contextCriticalRatio: 0,
    weights: { approval: 5000, tau: 123 },
    systemProbe: { enabled: false },
    pricing: { cacheHitPerMillion: 1, cacheMissPerMillion: 2, outputPerMillion: 3, currency: 'CNY' },
    unknown: 'dropped',
  });
  assert.equal(config.heartbeatIntervalMs, 250);
  assert.equal(config.approvalTimeoutMs, 5000);
  assert.equal(config.recentToolsCapacity, 64);
  assert.equal(config.contextWarnRatio, 0.99);
  assert.equal(config.contextCriticalRatio, 0.1);
  assert.equal(config.weights.approval, 5000);
  assert.equal(config.weights.recencyTauMs, DEFAULT_ISLAND_CONFIG.weights.recencyTauMs);
  assert.equal(config.systemProbe.enabled, false);
  assert.equal(config.pricing.currency, 'CNY');
  assert.equal(config.unknown, undefined);
});

test('pricing is disabled unless every rate is present', () => {
  assert.equal(normalizePricing(null), null);
  assert.equal(normalizePricing({ cacheHitPerMillion: 1 }), null);
  assert.deepEqual(normalizePricing({ cacheHitPerMillion: 1, cacheMissPerMillion: 2, outputPerMillion: 3 }), {
    currency: 'USD',
    cacheHitPerMillion: 1,
    cacheMissPerMillion: 2,
    outputPerMillion: 3,
    peakMultiplier: 1,
    peakWindows: [],
  });
});

test('peak windows default to DeepSeek Beijing time without a pricing table', () => {
  // Beijing wall times as UTC instants (Asia/Shanghai = UTC+8).
  // 2026-12-12 Sat / 2026-12-13 Sun / 2026-12-14 Mon (Beijing).
  const at = (day, hour, minute) => new Date(Date.UTC(2026, 11, day, hour - 8, minute));
  // Weekends are off-peak all day, whatever the hour or the configured windows.
  assert.equal(isPeakNow(null, at(12, 12, 0)), false); // Saturday noon → off-peak
  assert.equal(isPeakNow(null, at(13, 3, 0)), false); // Sunday small hours → off-peak
  assert.equal(isPeakNow(null, at(13, 23, 0)), false); // Sunday late night → off-peak
  // Monday follows the 00:30-08:30 off-peak window.
  assert.equal(isPeakNow(null, at(14, 0, 10)), true); // 00:10 → peak (off-peak starts at 00:30)
  assert.equal(isPeakNow(null, at(14, 0, 30)), false); // 00:30 → off-peak starts
  assert.equal(isPeakNow(null, at(14, 8, 29)), false); // 08:29 → still off-peak
  assert.equal(isPeakNow(null, at(14, 8, 30)), true); // boundary → peak
  assert.equal(isPeakNow(null, at(14, 12, 0)), true); // noon → peak
  assert.equal(isPeakNow(null, at(14, 23, 59)), true); // late night → peak
  const pricing = normalizePricing({
    cacheHitPerMillion: 1,
    cacheMissPerMillion: 2,
    outputPerMillion: 3,
    peakWindows: [{ startHour: 9, endHour: 17 }],
  });
  assert.equal(isPeakNow(pricing, at(14, 12, 0)), true); // custom window honoured on weekdays
  assert.equal(isPeakNow(pricing, at(14, 8, 0)), false);
  assert.equal(isPeakNow(pricing, at(13, 12, 0)), false); // weekend overrides custom windows
  assert.equal(isPeakNow(normalizePricing({ cacheHitPerMillion: 1, cacheMissPerMillion: 2, outputPerMillion: 3 }), at(14, 12, 0)), true); // empty windows fall back to the default
});

test('usage store persists daily buckets and computes cost only with pricing', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'island-usage-'));
  t.after(async () => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'usage.json');
  const usageNow = Date.now();
  const store = createUsageStore(file, () => null);
  await store.load();
  store.record({ inputTokens: 100, cacheReadTokens: 50, cacheWriteTokens: 10, outputTokens: 20 }, usageNow);
  store.recordToolCall(usageNow);
  const snapshot = store.snapshot(usageNow);
  assert.equal(snapshot.today.uncachedInputTokens, 100);
  assert.equal(snapshot.today.cacheReadTokens, 50);
  assert.equal(snapshot.today.cacheWriteTokens, 10);
  assert.equal(snapshot.today.outputTokens, 20);
  assert.equal(snapshot.today.toolCallCount, 1);
  assert.equal(snapshot.today.cacheHitRatio, 50 / 160);
  assert.equal(snapshot.today.estimatedCost, null);
  store.flushSync();

  const reloaded = createUsageStore(file, () => null);
  await reloaded.load();
  assert.equal(reloaded.snapshot(usageNow).today.uncachedInputTokens, 100);
  assert.equal(reloaded.snapshot(usageNow).today.toolCallCount, 1);
});

test('usage store prices cache hits, misses and output separately', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'island-cost-'));
  t.after(async () => rm(dir, { recursive: true, force: true }));
  const pricing = { currency: 'USD', cacheHitPerMillion: 0.5, cacheMissPerMillion: 2, outputPerMillion: 8, peakMultiplier: 1, peakWindows: [] };
  const store = createUsageStore(join(dir, 'usage.json'), () => pricing);
  await store.load();
  store.record({ inputTokens: 1_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 0, outputTokens: 1_000_000 }, NOW);
  const snapshot = store.snapshot(NOW);
  assert.equal(snapshot.today.estimatedCost, 0.5 + 2 + 8);
  assert.equal(snapshot.today.currency, 'USD');
});

test('island custom wallpaper store validates, persists and clears data URLs', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'island-bg-'));
  const previous = process.env.DSH_ISLAND_BACKGROUND_PATH;
  process.env.DSH_ISLAND_BACKGROUND_PATH = join(dir, 'island-background.json');
  t.after(async () => {
    clearBackground();
    if (previous === undefined) delete process.env.DSH_ISLAND_BACKGROUND_PATH;
    else process.env.DSH_ISLAND_BACKGROUND_PATH = previous;
    await rm(dir, { recursive: true, force: true });
  });
  assert.deepEqual(readBackgroundMeta(), { present: false, rev: '', name: '', width: 0, height: 0 });
  assert.equal(backgroundImage(), null);
  assert.throws(() => saveBackground({ dataUrl: 'data:text/plain;base64,aGVsbG8=' }), /unsupported image/);
  assert.throws(() => saveBackground({ dataUrl: 'data:image/png;base64,AAAA', width: 10, height: 10 }), /empty image/);

  // Minimal 1x1 PNG bytes.
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const meta = saveBackground({ dataUrl: 'data:image/png;base64,' + png, name: 'wall.png', width: 1920, height: 1080 });
  assert.equal(meta.present, true);
  assert.ok(meta.rev);
  assert.equal(meta.name, 'wall.png');
  assert.equal(meta.width, 1920);
  assert.equal(meta.height, 1080);
  assert.equal(meta.kind, 'image');
  assert.deepEqual(readBackgroundMeta(), meta);
  const img = backgroundImage();
  assert.equal(img.mime, 'image/png');
  assert.ok(img.buffer.length > 10);
  assert.equal(img.rev, meta.rev);

  // Dynamic wallpaper: MP4/WebM video is stored the same way and reported as kind=video.
  const clip = Buffer.from('0123456789abcdefghijklmnopqrstuvwxyz').toString('base64');
  const videoMeta = saveBackground({ dataUrl: 'data:video/mp4;base64,' + clip, name: 'clip.mp4', width: 1920, height: 1080, kind: 'video' });
  assert.equal(videoMeta.kind, 'video');
  const video = backgroundImage();
  assert.equal(video.mime, 'video/mp4');
  assert.equal(video.kind, 'video');
  assert.equal(video.buffer.toString(), '0123456789abcdefghijklmnopqrstuvwxyz');

  const cleared = clearBackground();
  assert.equal(cleared.present, false);
  assert.equal(readBackgroundMeta().present, false);
  assert.equal(backgroundImage(), null);
});

test('mountIsland serves state, health, capabilities, config and jump', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'island-mount-'));
  t.after(async () => rm(dir, { recursive: true, force: true }));
  const configPath = join(dir, 'config.json');
  const usagePath = join(dir, 'usage.json');
  const routes = new Map();
  const handlers = new Map();
  const sessions = new Map();
  const ctx = {
    webServer: {
      register(route) { routes.set(route.path, route); return () => routes.delete(route.path); },
      getOrigin() { return 'http://127.0.0.1:28488'; },
    },
    on(name, fn) { handlers.set(name, fn); return () => handlers.delete(name); },
    get(name) {
      if (name === 'sessions') return { list: () => [...sessions.values()], get: (id) => sessions.get(id) };
      if (name === 'sessionProjections') return { async snapshot() { return { values: { userQuestions: { active: [] } } }; } };
      if (name === 'tokenMeter') return { contextPressure: () => ({ pressureTokens: 12000, contextWindow: 128000 }) };
      if (name === 'pluginManager') return { async listPlugins() { return [{ entryId: 'a', moduleName: 'alpha', enabled: true, fiberPhase: 'active' }]; } };
      return undefined;
    },
  };
  const dispose = mountIsland(ctx, { configPath, usagePath });
  t.after(() => dispose());
  await new Promise((resolve) => setTimeout(resolve, 30));

  assert.ok(routes.has('/liquid-glass/island/state'));
  assert.ok(routes.has('/liquid-glass/island/health'));
  assert.ok(routes.has('/liquid-glass/island/tools/background'));
  assert.ok(routes.has('/liquid-glass/island/background'));
  assert.ok(routes.has('/liquid-glass/island/background/image'));
  assert.ok(handlers.has('session/event'));

  const session = { header: { id: 'sess-1', createdAt: NOW - 5000, cwd: 'D:/work/demo' }, seq: 1 };
  sessions.set('sess-1', session);
  handlers.get('session/created')(session);
  handlers.get('session/event')(session, { type: 'turn/start', data: { turn: 1 }, time: NOW });
  handlers.get('session/event')(session, { type: 'tool/call', data: { turn: 1, step: 0, callId: 'c1', name: 'bash', arguments: JSON.stringify({ command: 'npm test' }) }, time: NOW + 1 });
  handlers.get('session/event')(session, {
    type: 'assistant/message',
    data: { turn: 1, step: 0, usage: { inputTokens: 1000, cacheReadTokens: 4000, cacheWriteTokens: 500, outputTokens: 250 } },
    time: NOW + 2,
  });
  handlers.get('session/event')(session, { type: 'approval/asked', data: { id: 'a1', toolName: 'bash', callId: 'c1', reason: 'run tests' }, time: NOW + 3 });

  const stateUrl = 'http://127.0.0.1:28488/liquid-glass/island/state';
  let response = await routes.get('/liquid-glass/island/state').resource(new Request(stateUrl));
  let state = await response.json();
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].status, 'awaiting_approval');
  assert.equal(state.sessions[0].approval.detail.kind, 'command');
  assert.equal(state.sessions[0].approval.detail.text, 'npm test');
  assert.equal(state.sessions[0].usage.inputTokens, 5500);
  assert.equal(state.sessions[0].context.used, 12000);
  assert.equal(state.sessions[0].context.health, 'green');

  handlers.get('session/event')(session, { type: 'approval/decided', data: { id: 'a1', outcome: 'allowed-once' }, time: NOW + 4 });
  handlers.get('session/event')(session, { type: 'tool/result', data: { turn: 1, step: 0, message: { toolCallId: 'c1', isError: false } }, time: NOW + 5 });
  handlers.get('session/event')(session, { type: 'turn/end', data: { turn: 1, reason: 'completed' }, time: NOW + 6 });
  state = await (await routes.get('/liquid-glass/island/state').resource(new Request(stateUrl))).json();
  assert.equal(state.sessions[0].status, 'completed');

  const token = state.token;
  async function callHandler(route, method, body, headers = {}) {
    const request = Readable.from([Buffer.from(JSON.stringify(body ?? {}))]);
    request.method = method;
    request.headers = headers;
    const reply = {
      status: 0,
      headers: {},
      body: '',
      writeHead(status, headersOut) { this.status = status; this.headers = headersOut; },
      end(text) { this.body = text; },
    };
    await route.handler(request, reply);
    return { status: reply.status, body: JSON.parse(reply.body || '{}') };
  }

  let out = await callHandler(routes.get('/liquid-glass/island/config'), 'POST', { recentToolsCapacity: 3 }, {
    'x-island-token': token,
    origin: 'http://127.0.0.1:28488',
  });
  assert.equal(out.status, 200);
  assert.equal(JSON.parse(await readFile(configPath, 'utf8')).recentToolsCapacity, 3);

  out = await callHandler(routes.get('/liquid-glass/island/config'), 'POST', { recentToolsCapacity: 4 }, {
    origin: 'http://127.0.0.1:28488',
  });
  assert.equal(out.status, 403);

  out = await callHandler(routes.get('/liquid-glass/island/jump'), 'POST', { sessionId: 'sess-1' }, {
    'x-island-token': token,
    origin: 'http://127.0.0.1:28488',
  });
  assert.equal(out.status, 202);
  assert.equal(out.body.jump.sessionId, 'sess-1');

  const health = await (await routes.get('/liquid-glass/island/health').resource(new Request('http://127.0.0.1:28488/liquid-glass/island/health'))).json();
  assert.equal(health.hostAlive, true);
  assert.equal(health.pendingApprovals, 0);

  const capabilities = await (await routes.get('/liquid-glass/island/capabilities').resource(new Request('http://127.0.0.1:28488/liquid-glass/island/capabilities'))).json();
  assert.ok(Array.isArray(capabilities.native));
  assert.equal(capabilities.plugins.length, 1);
  assert.equal(capabilities.plugins[0].status, 'running');
});

test('performance sampler normalizes static hardware and latest counters', () => {
  const hw = normalizeHardware({
    gpuNames: ['Intel(R) Iris(R) Xe Graphics'],
    memory: [
      { capacity: 2147483648, speed: 6400, configured: 4800, type: 35 },
      { capacity: 2147483648, speed: 6400, configured: 4800, type: 35 },
    ],
    disk: { model: 'PCIe-8 SSD 512GB', size: 512110190592 },
    net: { name: 'Intel(R) Wi-Fi 6E AX211 160MHz', link: 2402000000 },
  });
  assert.equal(hw.memory.type, 'LPDDR5');
  assert.equal(hw.memory.moduleCount, 2);
  assert.equal(hw.memory.moduleBytes, 2147483648);
  assert.equal(hw.memory.totalBytes, 4294967296);
  assert.equal(hw.memory.speedMhz, 6400);
  assert.equal(hw.memory.configuredMhz, 4800);
  assert.equal(hw.disk.model, 'PCIe-8 SSD 512GB');
  assert.equal(hw.network.linkBitsPerSec, 2402000000);
  assert.equal(findLhmDir(['Z:\no-such-lhm-dir', 'Z:\also-missing']), '');
  const sampler = createPerfSampler({ platform: 'linux' });
  assert.equal(sampler.ensureStarted(), false);
  sampler.feed('noise line');
  assert.equal(sampler.snapshot().at, 0);
  sampler.feed(JSON.stringify({ t: 12.5, gu: 100, gt: 900, gn: 'Intel(R) Iris(R) Xe Graphics', gtemp: 50, temp: 91, cmax: 94, cavg: 80, cload: 22, cores: [{ n: 'P-Core #1', v: 88 }], dt: 55, dn: 'PCIe-8 SSD 512GB', dr: 10, dw: 20, nb: 30, static: null }));
  const snap = sampler.snapshot();
  assert.equal(snap.gpuPct, 12.5);
  assert.equal(snap.gpuMemUsedBytes, 100);
  assert.equal(snap.gpuMemTotalBytes, 900);
  assert.equal(snap.gpuName, 'Intel(R) Iris(R) Xe Graphics');
  assert.equal(snap.gpuTempC, 50);
  assert.equal(snap.cpuTempC, 91);
  assert.equal(snap.coreMaxC, 94);
  assert.equal(snap.coreAvgC, 80);
  assert.equal(snap.coreTemps.length, 1);
  assert.equal(snap.coreTemps[0].name, 'P-Core #1');
  assert.equal(snap.diskTempC, 55);
  assert.equal(snap.diskName, 'PCIe-8 SSD 512GB');
  assert.equal(snap.diskReadBps, 10);
  assert.equal(snap.diskWriteBps, 20);
  assert.equal(snap.netBps, 30);
  assert.ok(snap.at > 0);
});

test('assistant/message events extract the /mind mindmap block into the session record', () => {
  const record = recordFor('mind-1');
  const text = 'Here is the plan.\n```mindmap\n# 主题\n- 分支一\n  - 要点 A\n- 分支二\n```\nNow doing the work.';
  applySessionEvent(record, {
    type: 'assistant/message',
    data: { turn: 1, step: 0, message: { role: 'assistant', content: [{ type: 'text', text }] } },
    time: NOW + 20,
  }, { now: NOW + 20 });
  assert.ok(record.mindmap);
  assert.match(record.mindmap.raw, /# 主题/);
  assert.match(record.mindmap.raw, /- 分支二/);
  assert.equal(extractMindmapBlock('no block here'), null);
  // last block wins
  const two = '```mindmap\n# 旧\n- a\n```\ntext\n```mindmap\n# 新\n- b\n```';
  assert.equal(extractMindmapBlock(two), '# 新\n- b');
  assert.equal(assistantMessageText({ message: { content: [{ type: 'text', text: 'a' }, { type: 'reasoning', text: 'r' }, { type: 'text', text: 'b' }] } }), 'a\nb\n');
});

test('mountIsland registers /mind /see /use host commands and desktop tools', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'island-cmd-'));
  t.after(async () => rm(dir, { recursive: true, force: true }));
  const commands = new Map();
  const tools = new Map();
  const routes = new Map();
  const ctx = {
    webServer: {
      register(route) { routes.set(route.path, route); return () => routes.delete(route.path); },
      getOrigin() { return 'http://127.0.0.1:28488'; },
    },
    on() { return () => {}; },
    get(name) {
      if (name === 'commands') return { register(def) { commands.set(def.name, def); return () => commands.delete(def.name); } };
      if (name === 'tools') return { register(def) { tools.set(def.name, def); return () => tools.delete(def.name); } };
      return undefined;
    },
  };
  const dispose = mountIsland(ctx, { configPath: join(dir, 'config.json'), usagePath: join(dir, 'usage.json') });
  t.after(() => dispose());
  await new Promise((resolve) => setTimeout(resolve, 30));

  assert.deepEqual([...commands.keys()].sort(), ['mind', 'see', 'use']);
  assert.deepEqual([...tools.keys()].sort(), ['desktop_input', 'desktop_screenshot']);
  assert.ok(routes.has('/liquid-glass/island/tools/canvas'));
  assert.equal(commands.get('mind').input.hint, '<你的请求>');

  const sent = [];
  const injected = [];
  const agent = {
    followup(message) { sent.push(message); },
    inject(message) { injected.push(message); },
  };
  const mindResult = await commands.get('mind').handler({ agent, rawInput: ' 帮我重构模块', attachments: [], signal: new AbortController().signal });
  assert.equal(mindResult.kind, 'success');
  // 指令走注入上下文(折叠成一行, 不显示为用户气泡); 用户消息只含用户自己的输入
  assert.equal(injected.length, 1);
  assert.equal(injected[0].role, 'user');
  assert.notEqual(injected[0].source.kind, 'user');
  assert.equal(injected[0].source.form, 'notice');
  assert.ok(injected[0].source.summary);
  assert.match(injected[0].content[0].text, /mindmap/);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].role, 'user');
  assert.equal(sent[0].source.kind, 'user');
  assert.equal(sent[0].content[0].text, '帮我重构模块');
  const empty = await commands.get('mind').handler({ agent, rawInput: '   ', attachments: [], signal: new AbortController().signal });
  assert.equal(empty.kind, 'error');

  const seeResult = await commands.get('see').handler({ agent, rawInput: '这是什么页面', attachments: [], signal: new AbortController().signal });
  assert.equal(seeResult.kind, 'success');
  assert.equal(injected.length, 2);
  assert.match(injected[1].content[0].text, /desktop_screenshot/);
  assert.equal(sent[1].content[0].text, '这是什么页面');
  const useResult = await commands.get('use').handler({ agent, rawInput: '打开记事本', attachments: [], signal: new AbortController().signal });
  assert.equal(useResult.kind, 'success');
  assert.equal(injected.length, 3);
  assert.match(injected[2].content[0].text, /desktop_input/);
  assert.equal(sent[2].content[0].text, '打开记事本');
  // agent 没有 inject 时退回旧行为: 指令拼进用户消息
  const legacy = [];
  const legacyAgent = { followup(message) { legacy.push(message); } };
  await commands.get('mind').handler({ agent: legacyAgent, rawInput: '补全测试', attachments: [], signal: new AbortController().signal });
  assert.equal(legacy.length, 1);
  assert.match(legacy[0].content[0].text, /mindmap/);
  assert.match(legacy[0].content[0].text, /补全测试$/);

  assert.equal(tools.get('desktop_screenshot').output.render({}, 'ok').length, 1);
  assert.equal(tools.get('desktop_input').parameters.required[0], 'action');
});

test('dsh-claude sidecar activities yield the latest mindmap block', () => {
  const fence = '```';
  const map = (title, ...lines) => [fence + 'mindmap', '# ' + title, ...lines, fence].join('\n');
  const data = {
    activities: [
      { kind: 'text', phase: 'completed', text: '没有导图的一段回复' },
      { kind: 'thinking', text: map('思考不算', '- x') },
      { kind: 'text', phase: 'updated', text: '先看旧图\n' + map('旧图', '- a') },
      { kind: 'text', phase: 'completed', text: '新图如下\n' + map('壁纸预览与全网页液态玻璃改造', '- 壁纸预览图', '  - 本机 WE 预览图') + '\n继续干活' },
    ],
  };
  const raw = claudeActivityMindmap(data);
  assert.ok(raw);
  assert.match(raw, /^# 壁纸预览与全网页液态玻璃改造/);
  assert.match(raw, /- 本机 WE 预览图$/m);
  assert.equal(claudeActivityMindmap({ activities: [{ kind: 'text', text: '没有代码块' }] }), null);
  assert.equal(claudeActivityMindmap(null), null);
  const file = claudeSidecarPath('9ee0d5e1-9dc4-484d-ade7-ce58dc40fd60', '/tmp');
  assert.match(file, /c2Vzc2lvbi05ZWUwZDVlMS05ZGM0LTQ4NGQtYWRlNy1jZTU4ZGM0MGZkNjA\.json$/);
});
