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
const MAX_BYTES = 20 * 1024 * 1024;
const DATA_URL = /^data:(image\/(?:png|jpeg|jpg|webp|gif|bmp));base64,([A-Za-z0-9+/=\s]+)$/i;

let cache = { path: '', mtimeMs: -1, record: null };

function emptyMeta() {
  return { present: false, rev: '', name: '', width: 0, height: 0 };
}

function publicMeta(record) {
  if (!record || !record.dataUrl) return emptyMeta();
  return {
    present: true,
    rev: String(record.rev || ''),
    name: String(record.name || ''),
    width: Math.max(0, Math.round(Number(record.width) || 0)),
    height: Math.max(0, Math.round(Number(record.height) || 0)),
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
    return { mime, buffer: Buffer.from(match[2].replace(/\s+/g, ''), 'base64'), rev: String(record.rev || '') };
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
  if (size > MAX_BYTES) throw new Error('image too large (max 20 MB)');
  if (size < 16) throw new Error('empty image');
  const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const width = Math.max(0, Math.min(20000, Math.round(Number(payload.width) || 0)));
  const height = Math.max(0, Math.min(20000, Math.round(Number(payload.height) || 0)));
  const record = {
    mime,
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
