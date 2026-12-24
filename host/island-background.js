/**
 * 灵动岛「自定义壁纸」持久化: 上传的图片以 dataURL 存在
 * ~/.dsh/island-background.json, 软件内(DSH 路由)与桌面回环服务共用同一份文件.
 * 这里只做格式校验 / 存取, 等比缩放与裁切几何在客户端计算.
 */
import { mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

function backgroundPath() {
  return process.env.DSH_ISLAND_BACKGROUND_PATH || join(homedir(), '.dsh', 'island-background.json');
}
const MAX_BYTES = 40 * 1024 * 1024;
const DATA_URL = /^data:(image\/(?:png|jpeg|jpg|webp|gif|bmp)|video\/(?:mp4|webm));base64,([A-Za-z0-9+/=\s]+)$/i;

let cache = { path: '', mtimeMs: -1, record: null };

function emptyMeta() {
  return { present: false, rev: '', name: '', width: 0, height: 0 };
}

function publicMeta(record) {
  if (!record || !record.dataUrl) return emptyMeta();
  const mime = String(record.mime || '');
  return {
    present: true,
    rev: String(record.rev || ''),
    name: String(record.name || ''),
    width: Math.max(0, Math.round(Number(record.width) || 0)),
    height: Math.max(0, Math.round(Number(record.height) || 0)),
    kind: record.kind === 'video' || /^video\//i.test(mime) ? 'video' : 'image',
  };
}

function loadRecord() {
  try {
    const file = backgroundPath();
    const stat = statSync(file);
    if (cache.record && cache.path === file && cache.mtimeMs === stat.mtimeMs) return cache.record;
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    if (!parsed || typeof parsed !== 'object' || typeof parsed.dataUrl !== 'string') {
      cache = { path: file, mtimeMs: stat.mtimeMs, record: null };
      return null;
    }
    cache = { path: file, mtimeMs: stat.mtimeMs, record: parsed };
    return parsed;
  } catch {
    cache = { path: '', mtimeMs: -1, record: null };
    return null;
  }
}

export function readBackgroundMeta() {
  return publicMeta(loadRecord());
}

export function backgroundImage() {
  const record = loadRecord();
  if (!record || typeof record.dataUrl !== 'string') return null;
  const match = DATA_URL.exec(record.dataUrl);
  if (!match) return null;
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  try {
    return { mime, buffer: Buffer.from(match[2].replace(/\s+/g, ''), 'base64'), rev: String(record.rev || ''), kind: record.kind === 'video' || /^video\//i.test(mime) ? 'video' : 'image' };
  } catch {
    return null;
  }
}

export function saveBackground(payload = {}) {
  const dataUrl = typeof payload.dataUrl === 'string' ? payload.dataUrl.trim() : '';
  const match = DATA_URL.exec(dataUrl);
  if (!match) throw new Error('unsupported image data');
  const base64 = match[2].replace(/\s+/g, '');
  const size = Math.floor((base64.length * 3) / 4);
  if (size > MAX_BYTES) throw new Error('file too large (max 40 MB)');
  if (size < 16) throw new Error('empty image');
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const width = Math.max(0, Math.min(20000, Math.round(Number(payload.width) || 0)));
  const height = Math.max(0, Math.min(20000, Math.round(Number(payload.height) || 0)));
  const kind = payload.kind === 'video' || /^video\//i.test(mime) ? 'video' : 'image';
  const record = {
    mime,
    kind,
    dataUrl: `data:${mime};base64,${base64}`,
    name: String(payload.name || 'wallpaper').slice(0, 160),
    width,
    height,
    size,
    rev: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
    updatedAt: Date.now(),
  };
  const file = backgroundPath();
  const dir = dirname(file);
  mkdirSync(dir, { recursive: true });
  const tmp = file + '.tmp-' + process.pid;
  writeFileSync(tmp, JSON.stringify(record), 'utf8');
  try {
    renameSync(tmp, file);
  } catch {
    try {
      writeFileSync(file, JSON.stringify(record), 'utf8');
    } finally {
      try {
        unlinkSync(tmp);
      } catch {
        /* already moved */
      }
    }
  }
  cache = { path: '', mtimeMs: -1, record: null };
  return readBackgroundMeta();
}

export function clearBackground() {
  try {
    unlinkSync(backgroundPath());
  } catch {
    /* absent */
  }
  cache = { path: '', mtimeMs: -1, record: null };
  return emptyMeta();
}

/** 带 HTTP Range 的图片/视频响应: 视频循环播放需要 206 分片支持. */
export function sendBackgroundImage(request, response, image) {
  const buffer = image.buffer;
  const headers = {
    'content-type': image.mime,
    'accept-ranges': 'bytes',
    'cache-control': 'no-store',
  };
  let start = 0;
  let end = buffer.length - 1;
  let status = 200;
  const rawRange = request && request.headers ? request.headers.range || request.headers.Range : '';
  if (typeof rawRange === 'string' && rawRange.trim()) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rawRange.trim());
    if (match) {
      if (match[1] === '' && match[2] !== '') {
        const suffix = Number(match[2]);
        start = Math.max(0, buffer.length - suffix);
      } else if (match[1] !== '') {
        start = Number(match[1]);
        if (match[2] !== '') end = Number(match[2]);
      }
      if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end && start < buffer.length) {
        end = Math.min(end, buffer.length - 1);
        status = 206;
        headers['content-range'] = 'bytes ' + start + '-' + end + '/' + buffer.length;
      } else {
        start = 0;
        end = buffer.length - 1;
      }
    }
  }
  const chunk = status === 206 ? buffer.subarray(start, end + 1) : buffer;
  headers['content-length'] = chunk.length;
  response.writeHead(status, headers);
  response.end(chunk);
}
