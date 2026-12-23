// Hybrid persistence layer:
//  1) Local File Mode (server.py running): reads/writes REAL files directly inside ./project-data/
//     - project-data/config.json
//     - project-data/media-index.json
//     - project-data/media/<id>.<ext>
//     Deleting an item deletes its real file on disk!
//  2) Live Static Mode (Vercel / static hosting): loads directly from ./project-data/config.json & ./project-data/media/*
//     so every visitor on every device sees the exact baked project with zero backend needed!
//  3) IndexedDB fallback & seamless auto-migration: if the user already has active edits in IndexedDB
//     when first launching server.py, all settings & media are migrated straight into ./project-data/ automatically.
import { getDefaultConfig, sortConfigChronologically } from './data.js';

const DB_NAME = 'yilimiz_game_db_v1';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const STORE_MEDIA = 'media';

let dbPromise = null;
const blobUrlCache = new Map();

let storageMode = 'idb'; // 'file' | 'static' | 'idb'
let modeDetected = false;
let fileHasFfmpeg = false;
let fileMediaIndex = {}; // id -> { fileName, type, size }
let staticConfigData = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
      if (!db.objectStoreNames.contains(STORE_MEDIA)) {
        db.createObjectStore(STORE_MEDIA);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export function mergeConfig(base, saved) {
  if (!saved || typeof saved !== 'object') return sortConfigChronologically(base);
  const merged = {
    ...base,
    ...saved,
    meta: { ...base.meta, ...(saved.meta || {}) },
    characters: Array.isArray(saved.characters) && saved.characters.length === 2
      ? saved.characters.map((c, i) => ({ ...base.characters[i], ...c }))
      : base.characters,
    months: Array.isArray(saved.months) && saved.months.length === 12
      ? saved.months.map((m, i) => ({
        ...base.months[i],
        ...m,
        memories: Array.isArray(m.memories) ? m.memories : base.months[i].memories,
        dayModes: (m.dayModes && typeof m.dayModes === 'object') ? { ...m.dayModes } : {}
      }))
      : base.months,
    trivia: Array.isArray(saved.trivia) ? saved.trivia : base.trivia,
    speechBubbles: Array.isArray(saved.speechBubbles) ? saved.speechBubbles : base.speechBubbles,
    audioTracks: Array.isArray(saved.audioTracks) ? saved.audioTracks : base.audioTracks
  };
  return sortConfigChronologically(merged);
}

export function collectReferencedMediaIds(config) {
  const ids = new Set();
  if (!config) return ids;
  if (config.meta?.musicUrlId) ids.add(config.meta.musicUrlId);
  if (config.meta?.exportMusicId) ids.add(config.meta.exportMusicId);
  if (Array.isArray(config.characters)) {
    for (const c of config.characters) {
      if (c?.customSpriteId) ids.add(c.customSpriteId);
    }
  }
  if (Array.isArray(config.months)) {
    for (const m of config.months) {
      if (!Array.isArray(m?.memories)) continue;
      for (const mem of m.memories) {
        if (mem?.mediaId) ids.add(mem.mediaId);
      }
    }
  }
  if (Array.isArray(config.trivia)) {
    for (const tr of config.trivia) {
      if (tr?.mediaId) ids.add(tr.mediaId);
    }
  }
  if (Array.isArray(config.audioTracks)) {
    for (const trk of config.audioTracks) {
      if (trk?.mediaId) ids.add(trk.mediaId);
    }
  }
  return ids;
}

export function getStorageModeInfo() {
  return {
    mode: storageMode,
    hasFfmpeg: fileHasFfmpeg,
    mediaCount: Object.keys(fileMediaIndex).length
  };
}

async function detectStorageMode() {
  if (modeDetected) return storageMode;
  modeDetected = true;

  // 1) Try local file-backed server API (server.py)
  try {
    const res = await fetch('/api/status', { cache: 'no-store' });
    if (res.ok) {
      const info = await res.json();
      if (info && info.ok && info.mode === 'file') {
        storageMode = 'file';
        fileHasFfmpeg = Boolean(info.hasFfmpeg);
        const idxRes = await fetch(`/api/media-index?v=${Date.now()}`, { cache: 'no-store' });
        if (idxRes.ok) {
          const idx = await idxRes.json();
          if (idx && typeof idx === 'object') fileMediaIndex = idx;
        }
        return storageMode;
      }
    }
  } catch { /* not running server.py */ }

  // 2) Try static deployed project-data/ folder (Vercel / Netlify / GitHub Pages)
  try {
    const bust = `v=${Date.now()}`;
    const cfgRes = await fetch(`./project-data/config.json?${bust}`, { cache: 'no-store' });
    if (cfgRes.ok) {
      const cfg = await cfgRes.json();
      if (cfg && typeof cfg === 'object') {
        staticConfigData = cfg;
        storageMode = 'static';
        try {
          const idxRes = await fetch(`./project-data/media-index.json?${bust}`, { cache: 'no-store' });
          if (idxRes.ok) {
            const idx = await idxRes.json();
            if (idx && typeof idx === 'object') fileMediaIndex = idx;
          }
        } catch { /* ignore */ }
        return storageMode;
      }
    }
  } catch { /* no static project-data/config.json yet */ }

  // 3) Fallback to IndexedDB
  storageMode = 'idb';
  return storageMode;
}

// ==================== INTERNAL IDB HELPERS ====================
async function idbLoadConfigRaw() {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get('config');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbSaveConfig(config) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).put(config, 'config');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* ignore */ }
}

async function idbPutMediaBlob(id, blob, explicitType = '') {
  const mime = explicitType || blob.type || '';
  const safeBlob = (blob.type || !mime) ? blob : new Blob([blob], { type: mime });
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_MEDIA, 'readwrite');
    tx.objectStore(STORE_MEDIA).put({ id, blob: safeBlob, type: mime, updatedAt: Date.now() }, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetMediaRecord(id) {
  if (!id) return null;
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function idbListAllMedia() {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function idbDeleteMedia(id) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      tx.objectStore(STORE_MEDIA).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* ignore */ }
}

async function idbClearMedia() {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MEDIA, 'readwrite');
      tx.objectStore(STORE_MEDIA).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch { /* ignore */ }
}

// ==================== PUBLIC API ====================
export function clearMediaCache() {
  for (const url of blobUrlCache.values()) {
    if (typeof url === 'string' && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
  }
  blobUrlCache.clear();
}

export async function clearMediaStore() {
  await detectStorageMode();
  if (storageMode === 'file') {
    await fetch('/api/media-clear', { method: 'POST' });
    fileMediaIndex = {};
  }
  await idbClearMedia();
  clearMediaCache();
}

export async function loadConfig() {
  const base = getDefaultConfig();
  await detectStorageMode();

  if (storageMode === 'file') {
    try {
      const res = await fetch(`/api/config?v=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        const diskCfg = await res.json();
        return mergeConfig(base, diskCfg);
      }
    } catch (err) {
      console.warn('File config load warning:', err);
    }

    // First run with server.py: auto-migrate any existing IndexedDB project straight into ./project-data/!
    const existingCfg = await idbLoadConfigRaw();
    const existingMedia = await idbListAllMedia();
    if (existingCfg || existingMedia.length > 0) {
      console.info(`Migrating active IndexedDB project (${existingMedia.length} media files) into ./project-data/...`);
      for (const rec of existingMedia) {
        if (rec && rec.id && rec.blob) {
          try {
            await uploadMediaToServer(rec.id, rec.blob, rec.type || rec.blob.type || '');
          } catch (err) {
            console.warn('Migration media failed:', rec.id, err);
          }
        }
      }
      const migrated = mergeConfig(base, existingCfg || base);
      await saveConfig(migrated);
      return migrated;
    }

    return sortConfigChronologically(base);
  }

  if (storageMode === 'static' && staticConfigData) {
    // Always treat project-data/config.json as the single source of truth so stale IndexedDB copies never mask edits!
    return mergeConfig(base, staticConfigData);
  }

  const saved = await idbLoadConfigRaw();
  return mergeConfig(base, saved);
}

export async function saveConfig(config) {
  sortConfigChronologically(config);
  config._savedAt = Date.now();
  await detectStorageMode();

  let savedToDisk = false;
  if (storageMode === 'file') {
    const res = await fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config)
    });
    if (!res.ok) {
      throw new Error('Ayarlar project-data/config.json dosyasına yazılamadı');
    }
    savedToDisk = true;
  }
  // Always keep a quiet mirror in IndexedDB for safety
  await idbSaveConfig(config);
  return { mode: storageMode, savedToDisk };
}

export async function loadSeenSet() {
  try {
    const raw = localStorage.getItem('yilimiz_seen_v1');
    if (!raw) return new Set();
    return new Set(JSON.parse(raw));
  } catch {
    return new Set();
  }
}

export function saveSeenSet(set) {
  try {
    localStorage.setItem('yilimiz_seen_v1', JSON.stringify([...set]));
  } catch { /* ignore */ }
}

export async function loadAnsweredTrivia() {
  try {
    const raw = localStorage.getItem('yilimiz_trivia_v1');
    if (!raw) return new Set();
    return new Set(JSON.parse(raw));
  } catch {
    return new Set();
  }
}

export function saveAnsweredTrivia(set) {
  try {
    localStorage.setItem('yilimiz_trivia_v1', JSON.stringify([...set]));
  } catch { /* ignore */ }
}

async function uploadMediaToServer(id, blob, explicitType = '', fileName = '') {
  const mime = explicitType || blob.type || 'application/octet-stream';
  const headers = { 'Content-Type': mime };
  if (fileName) headers['X-File-Name'] = encodeURIComponent(fileName);
  const res = await fetch(`/api/media/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers,
    body: blob
  });
  if (!res.ok) {
    throw new Error(`Dosya kaydedilemedi: ${id}`);
  }
  const info = await res.json();
  fileMediaIndex[id] = {
    fileName: info.fileName,
    type: info.type || mime,
    size: info.size || blob.size || 0,
    ...(info.thumb ? { thumb: info.thumb } : {}),
    ...(typeof info.hasAudio === 'boolean' ? { hasAudio: info.hasAudio } : {}),
    ...(info.width ? { width: info.width } : {}),
    ...(info.height ? { height: info.height } : {}),
    ...(info.duration ? { duration: info.duration } : {})
  };
  return `${info.url}?v=${Date.now()}`;
}

export async function putMediaBlob(id, blob, explicitType = '', fileName = '') {
  await detectStorageMode();
  const mime = explicitType || blob.type || '';
  const origName = fileName || (blob && blob.name ? blob.name : '');

  // Always cache/mirror in IndexedDB safely
  await idbPutMediaBlob(id, blob, mime);

  if (storageMode === 'file') {
    const url = await uploadMediaToServer(id, blob, mime, origName);
    blobUrlCache.set(id, url);
    return url;
  }

  if (blobUrlCache.has(id)) {
    const old = blobUrlCache.get(id);
    if (typeof old === 'string' && old.startsWith('blob:')) URL.revokeObjectURL(old);
    blobUrlCache.delete(id);
  }
  const safeBlob = (blob.type || !mime) ? blob : new Blob([blob], { type: mime });
  const url = URL.createObjectURL(safeBlob);
  blobUrlCache.set(id, url);
  return url;
}

export async function getMediaRecord(id) {
  if (!id) return null;
  await detectStorageMode();

  if (storageMode === 'file' || storageMode === 'static') {
    const entry = fileMediaIndex[id];
    if (entry && entry.fileName) {
      try {
        const res = await fetch(`./project-data/media/${encodeURIComponent(entry.fileName)}`, { cache: 'no-cache' });
        if (res.ok) {
          const blob = await res.blob();
          const mime = entry.type || blob.type || 'application/octet-stream';
          const typedBlob = (blob.type || !mime) ? blob : new Blob([blob], { type: mime });
          return { id, blob: typedBlob, type: mime, fileName: entry.fileName };
        }
      } catch { /* fall through to IDB */ }
    }
  }

  return idbGetMediaRecord(id);
}

export async function getMediaUrl(id) {
  if (!id) return null;
  await detectStorageMode();

  if (blobUrlCache.has(id)) return blobUrlCache.get(id);

  if (storageMode === 'file' || storageMode === 'static') {
    const entry = fileMediaIndex[id];
    if (entry && entry.fileName) {
      const url = `./project-data/media/${encodeURIComponent(entry.fileName)}`;
      blobUrlCache.set(id, url);
      return url;
    }
  }

  const rec = await idbGetMediaRecord(id);
  if (!rec || !rec.blob) return null;
  const url = URL.createObjectURL(rec.blob);
  blobUrlCache.set(id, url);
  return url;
}

export async function getMediaMeta(id) {
  if (!id) return null;
  await detectStorageMode();
  if (storageMode === 'file' || storageMode === 'static') {
    return fileMediaIndex[id] || null;
  }
  return null;
}

export async function getMediaThumbUrl(id) {
  if (!id) return null;
  await detectStorageMode();
  if (storageMode === 'file' || storageMode === 'static') {
    const entry = fileMediaIndex[id];
    if (entry && entry.thumb) {
      return `./${entry.thumb.replace(/^\.?\//, '')}`;
    }
  }
  return null;
}

export async function deleteMedia(id) {
  if (!id) return;
  await detectStorageMode();

  if (storageMode === 'file') {
    try {
      await fetch(`/api/media/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch (err) {
      console.warn('File delete warning:', err);
    }
    delete fileMediaIndex[id];
  }

  await idbDeleteMedia(id);

  if (blobUrlCache.has(id)) {
    const old = blobUrlCache.get(id);
    if (typeof old === 'string' && old.startsWith('blob:')) URL.revokeObjectURL(old);
    blobUrlCache.delete(id);
  }
}

export async function listAllMedia() {
  await detectStorageMode();

  if (storageMode === 'file' || storageMode === 'static') {
    const out = [];
    for (const [id, entry] of Object.entries(fileMediaIndex)) {
      if (!entry || !entry.fileName) continue;
      try {
        const res = await fetch(`./project-data/media/${encodeURIComponent(entry.fileName)}`, { cache: 'no-cache' });
        if (res.ok) {
          const blob = await res.blob();
          const mime = entry.type || blob.type || 'application/octet-stream';
          const typedBlob = (blob.type || !mime) ? blob : new Blob([blob], { type: mime });
          out.push({ id, blob: typedBlob, type: mime, fileName: entry.fileName });
        }
      } catch { /* skip unreadable */ }
    }
    return out;
  }

  return idbListAllMedia();
}

export async function convertWebmToMp4OnServer(webmBlob) {
  await detectStorageMode();
  if (storageMode !== 'file' || !fileHasFfmpeg) return null;
  try {
    const res = await fetch('/api/convert-mp4', {
      method: 'POST',
      headers: { 'Content-Type': 'video/webm' },
      body: webmBlob
    });
    if (!res.ok) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

export const FALLBACK_RECAP_URL = './project-data/yilimiz-2026-9x16%20(1).mp4';

export async function getPrebuiltRecapInfo() {
  const candidates = ['./project-data/recap.mp4', FALLBACK_RECAP_URL];
  for (const cand of candidates) {
    try {
      const res = await fetch(`${cand}?v=${Date.now()}`, { method: 'HEAD', cache: 'no-store' });
      if (res.ok) {
        const len = Number(res.headers.get('Content-Length') || '0');
        return { exists: true, url: cand, size: Number.isFinite(len) ? len : 0 };
      }
    } catch { /* try next candidate */ }
  }
  return { exists: false, url: null, size: 0 };
}

export async function uploadPrebuiltRecap(blob) {
  await detectStorageMode();
  if (storageMode !== 'file') {
    throw new Error('Hazır videoyu project-data klasörüne kaydetmek için baslat.bat çalışıyor olmalıdır.');
  }
  const res = await fetch('/api/recap', {
    method: 'POST',
    headers: { 'Content-Type': blob.type || 'video/mp4' },
    body: blob
  });
  if (!res.ok) throw new Error('recap.mp4 sunucuya kaydedilemedi');
  return await res.json();
}

export async function deletePrebuiltRecap() {
  await detectStorageMode();
  if (storageMode !== 'file') return false;
  const res = await fetch('/api/recap', { method: 'DELETE' });
  return res.ok;
}

export async function resetAllData() {
  await detectStorageMode();
  if (storageMode === 'file') {
    try {
      await fetch('/api/reset-all', { method: 'POST' });
    } catch { /* ignore */ }
    fileMediaIndex = {};
  }
  const db = await openDB();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([STORE_KV, STORE_MEDIA], 'readwrite');
    tx.objectStore(STORE_KV).clear();
    tx.objectStore(STORE_MEDIA).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  clearMediaCache();
  localStorage.removeItem('yilimiz_seen_v1');
  localStorage.removeItem('yilimiz_trivia_v1');
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl, fallbackMime = '') {
  if (typeof dataUrl !== 'string') {
    throw new Error('Geçersiz medya verisi');
  }
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Bozuk dataURL formatı');
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^data:([^;,]+)/i);
  const mime = (mimeMatch && mimeMatch[1]) || fallbackMime || 'application/octet-stream';
  const isBase64 = /;base64$/i.test(header);

  if (isBase64) {
    const binStr = atob(body);
    const len = binStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

export function makeId(prefix = 'id') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
