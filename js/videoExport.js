// Freeze-free, sharp HD 9:16 vertical phone video exporter (720x1280 @ 25fps, 4.5 Mbps)
// Design guarantees:
//  - Renders straight into the VISIBLE #export-preview-canvas inside #export-overlay
//    (keeps BOTH canvas & video elements genuinely IN-VIEWPORT so Chrome & iOS Safari never throttle them!)
//  - Uses standard canvas.captureStream(25) (eliminates Chromium/Safari captureStream(0)+requestFrame() freezes!)
//  - Uses crisp 720x1280 @ 4.5 Mbps H.264 Main L3.1 / VP8 (matches native video resolution, zero encoder stalls!)
//  - Monotonic elapsedMediaTime clock with clamped dt (NEVER jumps past slides or stalls on 13 Ocak / 14 Nisan!)
//  - Pre-rendered Polaroid card canvases + pre-baked 160x160 heart tiles
//  - Fresh in-viewport <video> per video slide with clean Web Audio routing (silent videos keep song playing!)
//  - Single-pass recorder.start() (no timeslice) + EBML fixWebmDuration fallback for exact playable duration!
import { getMonthName } from './data.js';
import { drawScenePlaceholder } from './sprites.js';
import {
  getMediaUrl,
  getMediaRecord,
  getMediaMeta,
  getMediaThumbUrl,
  convertWebmToMp4OnServer
} from './storage.js';

// ==================== PURE-JS WEBM DURATION PATCHER ====================
function fixWebmDuration(blob, durationMs) {
  if (!blob || !Number.isFinite(durationMs) || durationMs <= 0) return Promise.resolve(blob);
  return blob.arrayBuffer().then((buf) => {
    try {
      const bytes = new Uint8Array(buf);

      const readVint = (offset, keepMarker = false) => {
        if (offset >= bytes.length) return null;
        const first = bytes[offset];
        let mask = 0x80;
        let len = 1;
        while (len <= 8 && (first & mask) === 0) {
          mask >>= 1;
          len++;
        }
        if (len > 8 || offset + len > bytes.length) return null;
        let val = keepMarker ? first : (first & (mask - 1));
        for (let i = 1; i < len; i++) {
          val = val * 256 + bytes[offset + i];
        }
        const unknown = !keepMarker && val === Math.pow(2, 7 * len) - 1;
        return { value: val, length: len, unknown };
      };

      const writeUintBE = (arr, offset, val, len) => {
        let v = Math.floor(val);
        for (let i = len - 1; i >= 0; i--) {
          arr[offset + i] = v & 0xff;
          v = Math.floor(v / 256);
        }
      };

      const searchLimit = Math.min(bytes.length - 16, 4096);
      let segSizeOffset = -1;
      let segSizeInfo = null;
      let infoPos = -1;
      for (let i = 0; i < searchLimit; i++) {
        if (bytes[i] === 0x18 && bytes[i + 1] === 0x53 && bytes[i + 2] === 0x80 && bytes[i + 3] === 0x67) {
          segSizeOffset = i + 4;
          segSizeInfo = readVint(segSizeOffset, false);
        }
        if (bytes[i] === 0x15 && bytes[i + 1] === 0x49 && bytes[i + 2] === 0xa9 && bytes[i + 3] === 0x66) {
          infoPos = i;
          break;
        }
      }
      if (infoPos < 0) return blob;

      const infoSizeOffset = infoPos + 4;
      const infoSize = readVint(infoSizeOffset, false);
      if (!infoSize || infoSize.unknown) return blob;

      const infoDataStart = infoSizeOffset + infoSize.length;
      const infoEnd = infoDataStart + infoSize.value;
      if (infoEnd > bytes.length) return blob;

      let timecodeScale = 1_000_000;
      let durPos = -1;
      let durDataLen = 0;
      let p = infoDataStart;
      while (p < infoEnd) {
        const id = readVint(p, true);
        if (!id) break;
        const sz = readVint(p + id.length, false);
        if (!sz || sz.unknown) break;
        const dStart = p + id.length + sz.length;
        if (id.value === 0x2ad7b1 && sz.value >= 1 && sz.value <= 8) {
          let ts = 0;
          for (let k = 0; k < sz.value; k++) ts = ts * 256 + bytes[dStart + k];
          if (ts > 0) timecodeScale = ts;
        } else if (id.value === 0x4489) {
          durPos = dStart;
          durDataLen = sz.value;
        }
        p = dStart + sz.value;
      }

      const scaledDur = (durationMs * 1_000_000) / timecodeScale;

      if (durPos >= 0 && (durDataLen === 4 || durDataLen === 8)) {
        const out = new Uint8Array(buf.slice(0));
        const dv = new DataView(out.buffer);
        if (durDataLen === 8) dv.setFloat64(durPos, scaledDur, false);
        else dv.setFloat32(durPos, scaledDur, false);
        return new Blob([out], { type: blob.type || 'video/webm' });
      }

      const insert = new Uint8Array(11);
      insert[0] = 0x44;
      insert[1] = 0x89;
      insert[2] = 0x88;
      new DataView(insert.buffer).setFloat64(3, scaledDur, false);

      const newInfoSize = infoSize.value + insert.length;
      if (newInfoSize > Math.pow(2, 7 * infoSize.length) - 2) return blob;

      const out = new Uint8Array(bytes.length + insert.length);
      out.set(bytes.subarray(0, infoEnd), 0);
      out.set(insert, infoEnd);
      out.set(bytes.subarray(infoEnd), infoEnd + insert.length);

      const marker = bytes[infoSizeOffset] & (0xff << (8 - infoSize.length));
      writeUintBE(out, infoSizeOffset, newInfoSize, infoSize.length);
      out[infoSizeOffset] = (out[infoSizeOffset] & ((1 << (8 - infoSize.length)) - 1)) | marker;

      if (segSizeOffset >= 0 && segSizeInfo && !segSizeInfo.unknown) {
        const newSegSize = segSizeInfo.value + insert.length;
        if (newSegSize <= Math.pow(2, 7 * segSizeInfo.length) - 2) {
          const sMarker = bytes[segSizeOffset] & (0xff << (8 - segSizeInfo.length));
          writeUintBE(out, segSizeOffset, newSegSize, segSizeInfo.length);
          out[segSizeOffset] = (out[segSizeOffset] & ((1 << (8 - segSizeInfo.length)) - 1)) | sMarker;
        }
      }

      return new Blob([out], { type: blob.type || 'video/webm' });
    } catch {
      return blob;
    }
  });
}

// ==================== DRAWING HELPERS ====================
function drawImageCover(ctx, img, x, y, w, h) {
  const iw = img.videoWidth || img.naturalWidth || img.width || 1;
  const ih = img.videoHeight || img.naturalHeight || img.height || 1;
  const ir = iw / ih;
  const tr = w / h;
  let sx = 0, sy = 0, sw = iw, sh = ih;
  if (ir > tr) {
    sw = ih * tr;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / tr;
    sy = (ih - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function downscaleToCanvas(img, maxDim = 820) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDim / Math.max(iw, ih));
  const cw = Math.max(1, Math.round(iw * scale));
  const ch = Math.max(1, Math.round(ih * scale));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  const cx = c.getContext('2d');
  cx.imageSmoothingEnabled = true;
  cx.imageSmoothingQuality = 'high';
  cx.drawImage(img, 0, 0, cw, ch);
  return c;
}

function makeSquareThumbCanvas(img, size = 160) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const cx = c.getContext('2d');
  cx.imageSmoothingEnabled = true;
  cx.imageSmoothingQuality = 'high';
  drawImageCover(cx, img, 0, 0, size, size);
  return c;
}

function wrapTextLines(ctx, text, maxWidth) {
  const raw = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!raw) return [];
  const paragraphs = raw.split('\n');
  const lines = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        if (ctx.measureText(word).width <= maxWidth) {
          current = word;
        } else {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function fitCaptionLayout(ctx, text, maxWidth, maxHeight) {
  const sizes = [26, 23, 21, 19, 17, 15];
  for (const fs of sizes) {
    ctx.font = `600 ${fs}px "Mali", "Fredoka", sans-serif`;
    const lh = Math.round(fs * 1.32);
    const lines = wrapTextLines(ctx, text, maxWidth);
    const totalH = lines.length * lh;
    if (totalH <= maxHeight || fs === sizes[sizes.length - 1]) {
      return { fontSize: fs, lineHeight: lh, lines, totalH };
    }
  }
  return { fontSize: 19, lineHeight: 25, lines: [], totalH: 0 };
}

function makeVideoPlaceholderCanvas(captionText) {
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 640;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, '#5695cc');
  g.addColorStop(1, '#7db2de');
  x.fillStyle = g;
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#f8de6e';
  x.fillRect(c.width - 76, 175, 42, 42);
  x.fillStyle = 'rgba(24, 20, 38, 0.55)';
  x.beginPath();
  x.arc(c.width / 2, c.height / 2, 48, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#fff';
  x.beginPath();
  x.moveTo(c.width / 2 - 14, c.height / 2 - 22);
  x.lineTo(c.width / 2 - 14, c.height / 2 + 22);
  x.lineTo(c.width / 2 + 24, c.height / 2);
  x.closePath();
  x.fill();
  if (captionText) {
    x.fillStyle = '#fff';
    x.font = '600 22px "Mali", sans-serif';
    x.textAlign = 'center';
    x.fillText('Örnek video', c.width / 2, 54);
  }
  return c;
}

/**
 * Pre-renders a complete 720x1280 Polaroid card ONCE onto an offscreen canvas!
 */
function buildSlideCardCanvas(sl, year) {
  const padX = 22;
  const padTop = 22;
  const gapBelowMedia = 18;
  const padBottom = 22;
  const maxFrameW = 652;
  const maxFrameH = 980;
  const maxTextAreaH = 220;

  const scratch = document.createElement('canvas');
  const sctx = scratch.getContext('2d');

  const ratio = Math.max(0.45, Math.min(2.1, sl.natW / Math.max(1, sl.natH)));
  const capInit = sl.caption
    ? fitCaptionLayout(sctx, sl.caption, maxFrameW - padX * 2 - 16, maxTextAreaH)
    : { fontSize: 22, lineHeight: 29, lines: [], totalH: 0 };

  const bottomInitH = sl.caption ? (gapBelowMedia + capInit.totalH + padBottom) : 38;
  const maxMediaH = Math.max(360, maxFrameH - padTop - bottomInitH);
  const maxMediaW = maxFrameW - padX * 2;

  let pw = maxMediaW;
  let ph = Math.round(pw / ratio);
  if (ph > maxMediaH) {
    ph = maxMediaH;
    pw = Math.round(ph * ratio);
  }

  const minContentW = sl.caption.length > 28 ? 550 : 440;
  const contentW = Math.max(pw, Math.min(maxMediaW, minContentW));
  const capInfo = sl.caption
    ? fitCaptionLayout(sctx, sl.caption, contentW - 14, maxTextAreaH)
    : { fontSize: 22, lineHeight: 29, lines: [], totalH: 0 };

  const finalBottomH = sl.caption ? (gapBelowMedia + capInfo.totalH + padBottom) : 38;
  const fw = contentW + padX * 2;
  const fh = padTop + ph + finalBottomH;

  const marginTop = 24;
  const marginSide = 18;
  const marginBottom = 24;

  const card = document.createElement('canvas');
  card.width = fw + marginSide * 2;
  card.height = fh + marginTop + marginBottom;
  const cctx = card.getContext('2d');
  cctx.imageSmoothingEnabled = true;
  cctx.imageSmoothingQuality = 'high';

  const ox = marginSide;
  const oy = marginTop;

  cctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
  cctx.fillRect(ox + 10, oy + 14, fw, fh);

  cctx.fillStyle = '#fdf9ef';
  cctx.strokeStyle = '#241d2e';
  cctx.lineWidth = 8;
  cctx.fillRect(ox, oy, fw, fh);
  cctx.strokeRect(ox, oy, fw, fh);

  cctx.save();
  cctx.translate(ox + fw / 2, oy);
  cctx.rotate(-0.03);
  cctx.fillStyle = 'rgba(235, 224, 168, 0.9)';
  cctx.fillRect(-62, -15, 124, 28);
  cctx.restore();

  const mediaX = ox + Math.round((fw - pw) / 2);
  const mediaY = oy + padTop;

  if (contentW > pw + 2) {
    cctx.fillStyle = '#231f2e';
    cctx.fillRect(ox + padX, mediaY, contentW, ph);
  }

  if (!sl.isRealVideo && sl.el) {
    cctx.drawImage(sl.el, mediaX, mediaY, pw, ph);
  }

  cctx.strokeStyle = '#2b2434';
  cctx.lineWidth = 3;
  cctx.strokeRect(mediaX, mediaY, pw, ph);

  if (!sl.isRealVideo) {
    cctx.font = '400 18px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
    const dWidth = Math.ceil(cctx.measureText(sl.date).width) + 22;
    const badgeX = mediaX + 10;
    const badgeY = mediaY + ph - 42;
    cctx.fillStyle = 'rgba(24, 22, 34, 0.88)';
    cctx.fillRect(badgeX, badgeY, dWidth, 32);
    cctx.fillStyle = '#fff';
    cctx.textAlign = 'left';
    cctx.textBaseline = 'middle';
    cctx.fillText(sl.date, badgeX + 11, badgeY + 16);
  }

  if (capInfo.lines.length > 0) {
    cctx.font = `600 ${capInfo.fontSize}px "Mali", "Fredoka", sans-serif`;
    cctx.fillStyle = '#261e2e';
    cctx.textAlign = 'center';
    cctx.textBaseline = 'top';
    const textStartY = mediaY + ph + gapBelowMedia;
    const centerX = ox + fw / 2;
    capInfo.lines.forEach((line, li) => {
      cctx.fillText(line, centerX, textStartY + li * capInfo.lineHeight);
    });
  }

  return {
    cardCanvas: card,
    cardW: card.width,
    cardH: card.height,
    mediaRelX: mediaX - card.width / 2,
    mediaRelY: mediaY - card.height / 2,
    mediaW: pw,
    mediaH: ph,
    headerMonth: `${sl.month.toLocaleUpperCase('tr-TR')} ${year}`
  };
}

function heartPoint(t) {
  return {
    x: 16 * Math.pow(Math.sin(t), 3),
    y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))
  };
}

function buildEvenHeartPoints(n, scaleFactor) {
  const SAMPLES = 720;
  const pts = [];
  const cum = [0];
  let prev = heartPoint(0);
  pts.push(prev);
  let total = 0;
  for (let s = 1; s <= SAMPLES; s++) {
    const cur = heartPoint((s / SAMPLES) * Math.PI * 2);
    total += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    cum.push(total);
    pts.push(cur);
    prev = cur;
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const target = (i / n) * total;
    let lo = 0, hi = SAMPLES;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const pt = pts[Math.min(SAMPLES, lo)];
    out.push({ x: pt.x * scaleFactor, y: pt.y * scaleFactor });
  }
  return out;
}

async function detectVideoHasAudibleAudio(blob, vidEl, probeCtx) {
  if (blob && probeCtx && blob.size > 0 && blob.size <= 12 * 1024 * 1024) {
    try {
      const ab = await blob.arrayBuffer();
      if (ab && ab.byteLength > 0) {
        const audioBuf = await Promise.race([
          probeCtx.decodeAudioData(ab.slice(0)),
          new Promise((_, rej) => setTimeout(() => rej(new Error('decode_timeout')), 2200))
        ]);
        const channels = audioBuf.numberOfChannels || 0;
        const length = audioBuf.length || 0;
        if (channels === 0 || length === 0) return false;
        const stride = Math.max(1, Math.floor(length / 8000));
        let peak = 0;
        for (let ch = 0; ch < channels; ch++) {
          const data = audioBuf.getChannelData(ch);
          for (let i = 0; i < length; i += stride) {
            const v = Math.abs(data[i]);
            if (v > peak) {
              peak = v;
              if (peak > 0.004) return true;
            }
          }
        }
        return false;
      }
    } catch { /* fall through */ }
  }
  if (vidEl) {
    if (typeof vidEl.mozHasAudio === 'boolean') return vidEl.mozHasAudio;
    if (vidEl.audioTracks && vidEl.audioTracks.length > 0) return true;
    if (typeof vidEl.webkitAudioDecodedByteCount === 'number' && vidEl.webkitAudioDecodedByteCount > 0) return true;
  }
  return false;
}

function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export async function exportRecapVideo(config, onProgress, opts = {}) {
  const skipAutoDownload = Boolean(opts.skipAutoDownload);
  const preUnlockedAudioCtx = opts.audioCtx || null;
  const forceVideoOnly = Boolean(opts.forceVideoOnly);
  // Crisp HD 9:16 phone resolution — matches uploaded video resolution (720x1280) with zero encoder overload!
  const width = 720;
  const height = 1280;

  // Render directly into the VISIBLE preview canvas inside #export-overlay so browsers NEVER throttle it!
  let canvas = document.getElementById('export-preview-canvas');
  const videoSlot = document.getElementById('export-video-slot');
  if (!canvas) {
    canvas = document.createElement('canvas');
  }
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.ready; } catch { /* ignore */ }
  }

  // Static starry night background painted once
  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = width;
  bgCanvas.height = height;
  const bgCtx = bgCanvas.getContext('2d');
  const bgGrad = bgCtx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#14122a');
  bgGrad.addColorStop(0.55, '#221c3c');
  bgGrad.addColorStop(1, '#302247');
  bgCtx.fillStyle = bgGrad;
  bgCtx.fillRect(0, 0, width, height);

  // Immediately show dark background on preview canvas
  ctx.drawImage(bgCanvas, 0, 0);

  const createdBlobUrls = [];
  const makeBlobUrl = (blob) => {
    const u = URL.createObjectURL(blob);
    createdBlobUrls.push(u);
    return u;
  };
  const cleanupBlobUrls = () => {
    for (const u of createdBlobUrls) {
      try { URL.revokeObjectURL(u); } catch { /* ignore */ }
    }
    createdBlobUrls.length = 0;
  };

  // Flat chronological list (including special month poems!)
  const flatEntries = [];
  for (const m of config.months) {
    if (m.isSpecial && m.poem && m.poem.trim()) {
      flatEntries.push({
        m,
        mem: {
          id: `poem-${m.index}`,
          day: 0,
          type: 'poem',
          poem: m.poem.trim(),
          caption: `${getMonthName(config, m.index)} — Özel Ay Şiiri ★`
        }
      });
    }
    const sortedMems = [...m.memories].sort((a, b) => Number(a.day) - Number(b.day));
    for (const mem of sortedMems) {
      flatEntries.push({ m, mem });
    }
  }
  const totalMems = flatEntries.length;
  let loadedCount = 0;
  const reportPrep = () => {
    loadedCount++;
    if (onProgress) {
      const pct = Math.max(1, Math.min(12, Math.round((loadedCount / Math.max(1, totalMems)) * 12)));
      onProgress(pct, `HAZIRLANIYOR (${loadedCount}/${totalMems})`);
    }
  };
  if (onProgress) onProgress(1, `HAZIRLANIYOR (0/${totalMems})`);

  const loadImage = (url, timeoutMs = 8000) => new Promise((res) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const to = setTimeout(() => res(null), timeoutMs);
    img.onload = () => { clearTimeout(to); res(img.naturalWidth > 0 ? img : null); };
    img.onerror = () => { clearTimeout(to); res(null); };
    img.src = url;
  });

  let probeCtx = null;
  let probeVid = null;
  const ensureProbeTools = () => {
    if (!probeCtx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) probeCtx = new AC();
      } catch { /* ignore */ }
    }
    if (!probeVid) {
      probeVid = document.createElement('video');
      probeVid.muted = true;
      probeVid.playsInline = true;
      probeVid.preload = 'metadata';
    }
  };

  const prepareEntry = async ({ m, mem }) => {
    let el = null;
    let thumb = null;
    let blobUrl = null;
    let videoSrc = null;
    let isVideo = mem.type === 'video';
    let isRealVideo = false;
    let hasAudio = false;
    let natW = 480;
    let natH = 640;
    let vidDuration = 0;
    const monthLabel = getMonthName(config, m.index);

    if (mem.mediaId && isVideo) {
      const meta = await getMediaMeta(mem.mediaId);
      const url = await getMediaUrl(mem.mediaId);
      const thumbUrl = await getMediaThumbUrl(mem.mediaId);
      if (thumbUrl) {
        const tImg = await loadImage(thumbUrl, 3500);
        if (tImg) thumb = makeSquareThumbCanvas(tImg, 160);
      }

      if (url && meta && meta.width > 0 && meta.height > 0 && meta.duration > 0.2) {
        natW = meta.width;
        natH = meta.height;
        vidDuration = meta.duration;
        hasAudio = Boolean(meta.hasAudio);
        videoSrc = url;
        isRealVideo = true;
      } else if (url) {
        ensureProbeTools();
        let rec = null;
        try {
          rec = await Promise.race([
            getMediaRecord(mem.mediaId),
            new Promise((res) => setTimeout(() => res(null), 9000))
          ]);
        } catch { rec = null; }
        const vUrl = (rec && rec.blob) ? makeBlobUrl(rec.blob) : url;
        probeVid.src = vUrl;
        await new Promise((res) => {
          const to = setTimeout(res, 5500);
          const done = () => {
            if (probeVid.readyState >= 1 && probeVid.videoWidth > 0) { clearTimeout(to); res(); }
          };
          probeVid.addEventListener('loadedmetadata', done);
          probeVid.addEventListener('loadeddata', done);
          probeVid.addEventListener('error', () => { clearTimeout(to); res(); }, { once: true });
          try { probeVid.load(); } catch { clearTimeout(to); res(); }
        });
        if (probeVid.videoWidth > 0 && probeVid.videoHeight > 0) {
          natW = probeVid.videoWidth;
          natH = probeVid.videoHeight;
          vidDuration = (Number.isFinite(probeVid.duration) && probeVid.duration > 0.2) ? probeVid.duration : 4.0;
          videoSrc = vUrl;
          blobUrl = (rec && rec.blob) ? vUrl : null;
          isRealVideo = true;
          hasAudio = await detectVideoHasAudibleAudio(rec?.blob || null, probeVid, probeCtx);
          if (!thumb) {
            try { thumb = makeSquareThumbCanvas(probeVid, 160); } catch { /* ignore */ }
          }
        }
        try { probeVid.pause(); probeVid.removeAttribute('src'); probeVid.load(); } catch { /* ignore */ }
      }
      if (isRealVideo && !thumb) thumb = makeSquareThumbCanvas(makeVideoPlaceholderCanvas(''), 160);
    } else if (mem.mediaId && !isVideo) {
      const thumbUrl = await getMediaThumbUrl(mem.mediaId);
      const url = await getMediaUrl(mem.mediaId);
      const [img, tImg] = await Promise.all([
        url ? loadImage(url, 8000) : Promise.resolve(null),
        thumbUrl ? loadImage(thumbUrl, 3500) : Promise.resolve(null)
      ]);
      if (img) {
        natW = img.naturalWidth;
        natH = img.naturalHeight;
        el = downscaleToCanvas(img, 820);
        thumb = tImg ? makeSquareThumbCanvas(tImg, 160) : makeSquareThumbCanvas(el, 160);
      }
    }

    if (!isRealVideo && !el) {
      if (mem.type === 'poem') {
        const pc = document.createElement('canvas');
        pc.width = 720;
        pc.height = 720;
        const px = pc.getContext('2d');
        const g = px.createLinearGradient(0, 0, 0, 720);
        g.addColorStop(0, '#fffdf4');
        g.addColorStop(1, '#ffefc2');
        px.fillStyle = g;
        px.fillRect(0, 0, 720, 720);
        // Emerald & gold ornate border
        px.strokeStyle = '#196b3f';
        px.lineWidth = 18;
        px.strokeRect(18, 18, 684, 684);
        px.strokeStyle = '#d4a33b';
        px.lineWidth = 6;
        px.strokeRect(36, 36, 648, 648);
        // Header ribbon
        px.fillStyle = '#196b3f';
        px.fillRect(110, 62, 500, 56);
        px.fillStyle = '#fff5cc';
        px.font = 'bold 26px Georgia, serif';
        px.textAlign = 'center';
        px.fillText(`★ ${monthLabel.toLocaleUpperCase('tr-TR')} ★`, 360, 100);
        // Poem lines with crisp wrapping
        px.fillStyle = '#3b2c2e';
        px.font = 'italic 28px Georgia, serif';
        const paragraphs = String(mem.poem || '').split(/\r?\n/);
        const lines = [];
        for (const p of paragraphs) {
          if (!p.trim()) { lines.push(''); continue; }
          const words = p.split(/\s+/);
          let cur = '';
          for (const w of words) {
            const test = cur ? `${cur} ${w}` : w;
            if (px.measureText(test).width > 560 && cur) {
              lines.push(cur);
              cur = w;
            } else {
              cur = test;
            }
          }
          if (cur) lines.push(cur);
        }
        const lineH = lines.length > 12 ? 32 : 40;
        const startY = Math.max(165, 390 - (lines.length * lineH) / 2);
        lines.slice(0, 15).forEach((ln, idx) => {
          px.fillText(ln, 360, startY + idx * lineH);
        });
        el = pc;
        thumb = makeSquareThumbCanvas(pc, 160);
        natW = 720;
        natH = 720;
      } else if (isVideo) {
        const vph = makeVideoPlaceholderCanvas(mem.caption || '');
        el = vph;
        thumb = makeSquareThumbCanvas(vph, 160);
        natW = vph.width;
        natH = vph.height;
      } else {
        const ph = document.createElement('canvas');
        ph.width = 480;
        ph.height = 480;
        drawScenePlaceholder(ph, mem.scene || m.season, config.characters[0], config.characters[1]);
        el = ph;
        thumb = makeSquareThumbCanvas(ph, 160);
        natW = 480;
        natH = 480;
      }
    }

    reportPrep();
    return {
      monthIdx: m.index,
      day: Number(mem.day),
      mediaId: mem.mediaId || null,
      el,
      thumb,
      videoSrc,
      blobUrl,
      isRealVideo,
      isVideo,
      hasAudio: Boolean(isRealVideo && hasAudio),
      natW,
      natH,
      vidDuration,
      month: monthLabel,
      date: mem.type === 'poem' ? `★ ${monthLabel} Şiiri` : `${Number(mem.day)} ${monthLabel}`,
      caption: mem.caption || ''
    };
  };

  // Parallel prep in batches of 8
  const rawItems = new Array(flatEntries.length);
  const BATCH = 8;
  for (let i = 0; i < flatEntries.length; i += BATCH) {
    const slice = flatEntries.slice(i, i + BATCH);
    const results = await Promise.all(slice.map(prepareEntry));
    for (let j = 0; j < results.length; j++) {
      rawItems[i + j] = results[j];
    }
  }

  if (probeCtx) {
    try { await probeCtx.close(); } catch { /* ignore */ }
    probeCtx = null;
  }
  probeVid = null;

  const p1 = (config.characters[0]?.name || '').toLocaleUpperCase('tr-TR');
  const p2 = (config.characters[1]?.name || '').toLocaleUpperCase('tr-TR');

  // Pre-render every Polaroid card canvas once
  const slides = [];
  for (const m of config.months) {
    const byDay = new Map();
    for (const item of rawItems) {
      if (item.monthIdx !== m.index) continue;
      if (!byDay.has(item.day)) byDay.set(item.day, []);
      byDay.get(item.day).push(item);
    }
    const sortedDays = [...byDay.keys()].sort((a, b) => a - b);
    for (const d of sortedDays) {
      const group = byDay.get(d);
      const dayCaption = group.find(g => (g.caption || '').trim())?.caption || group[0]?.caption || '';
      for (const g of group) {
        const sl = { ...g, caption: dayCaption };
        sl.card = buildSlideCardCanvas(sl, config.meta.year);
        slides.push(sl);
      }
    }
  }

  // Prefetch helper for video blobs (keeps next video ready in RAM with zero network stall!)
  const videoBlobCache = new Map();
  const prefetchVideoSlide = (slideIdx) => {
    const sl = slides[slideIdx];
    if (!sl || !sl.isRealVideo || !sl.videoSrc) return Promise.resolve(null);
    if (sl.blobUrl) {
      videoBlobCache.set(slideIdx, Promise.resolve(sl.blobUrl));
      return Promise.resolve(sl.blobUrl);
    }
    if (videoBlobCache.has(slideIdx)) return videoBlobCache.get(slideIdx);
    const prom = (async () => {
      try {
        const res = await fetch(sl.videoSrc);
        if (!res.ok) return sl.videoSrc;
        const blob = await res.blob();
        const bu = makeBlobUrl(blob);
        sl.blobUrl = bu;
        return bu;
      } catch {
        return sl.videoSrc;
      }
    })();
    videoBlobCache.set(slideIdx, prom);
    return prom;
  };
  const firstVidIdx = slides.findIndex(s => s.isRealVideo);
  if (firstVidIdx >= 0) await prefetchVideoSlide(firstVidIdx);

  // Build crisp timeline
  const introDur = 1.6;
  const basePhotoDur = slides.length > 0 ? Math.max(0.85, Math.min(1.2, 24 / slides.length)) : 1.0;

  let cursor = introDur;
  for (const sl of slides) {
    const extraRead = sl.caption.length > 65 ? 0.4 : (sl.caption.length > 35 ? 0.2 : 0);
    let dur = basePhotoDur + extraRead;
    if (sl.date && sl.date.includes('Şiiri')) {
      dur = Math.max(3.6, Math.min(6.0, 2.5 + sl.caption.length * 0.02));
    } else if (sl.isRealVideo) {
      dur = Math.max(1.2, sl.vidDuration || 3.0);
    }
    sl.startAt = cursor;
    sl.dur = dur;
    sl.endAt = cursor + dur;
    cursor += dur;
  }

  const slidesEnd = cursor;
  const heartDur = 3.5;
  const totalDur = slidesEnd + heartDur;

  // Pre-build polaroid heart tiles
  const heartSources = rawItems.length > 0 ? rawItems : slides;
  const heartCount = Math.max(12, heartSources.length);
  const heartItems = [];
  let tileSize;
  if (heartCount <= 16) tileSize = 96;
  else if (heartCount <= 26) tileSize = 84;
  else if (heartCount <= 38) tileSize = 72;
  else if (heartCount <= 52) tileSize = 62;
  else if (heartCount <= 70) tileSize = 54;
  else tileSize = 44;
  const tileH = Math.round(tileSize * 1.12);

  const baseScale = heartCount > 44 ? (width / 36.2) : (width / 38.5);
  const positions = buildEvenHeartPoints(heartCount, baseScale);

  const tileCanvasCache = new Map();
  const getTileCanvas = (src) => {
    const key = src ? (src.mediaId || src.date + src.caption) : '__empty__';
    if (tileCanvasCache.has(key)) return tileCanvasCache.get(key);
    const tc = document.createElement('canvas');
    tc.width = tileSize + 6;
    tc.height = tileH + 6;
    const tctx = tc.getContext('2d');
    tctx.fillStyle = '#fdf9ef';
    tctx.strokeStyle = '#241d2e';
    tctx.lineWidth = 2;
    tctx.fillRect(3, 3, tileSize, tileH);
    tctx.strokeRect(3, 3, tileSize, tileH);
    if (src && src.thumb) {
      const pad = 4;
      const imgSz = tileSize - pad * 2;
      drawImageCover(tctx, src.thumb, 3 + pad, 3 + pad, imgSz, imgSz);
    }
    tileCanvasCache.set(key, tc);
    return tc;
  };

  for (let i = 0; i < heartCount; i++) {
    const src = heartSources.length > 0 ? heartSources[i % heartSources.length] : null;
    heartItems.push({
      tile: getTileCanvas(src),
      tx: width / 2 + positions[i].x,
      ty: height / 2 + positions[i].y + 10,
      rot: Math.sin(i * 2.7) * (heartCount > 40 ? 0.13 : 0.19),
      delay: (i / heartCount) * 1.0
    });
  }

  // ==================== AUDIO MIXING BUS ====================
  const fps = 25;
  let mixCtx = null;
  let audioDest = null;
  let songBuffer = null;
  let songFallbackEl = null;
  let songGain = null;
  let songNode = null;
  let songOffset = 0;
  let songStartedAt = 0;
  let songPlaying = false;
  const hasAudibleVideos = slides.some(s => s.isRealVideo && s.hasAudio);

  const firstMonthTrack = Array.isArray(config.audioTracks)
    ? config.audioTracks.find(t => t && t.enabled !== false && t.mediaId)
    : null;
  const musicId = config.meta.exportMusicId || config.meta.musicUrlId || (firstMonthTrack ? firstMonthTrack.mediaId : null);

  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!forceVideoOnly && (preUnlockedAudioCtx || AC) && (musicId || hasAudibleVideos)) {
      mixCtx = preUnlockedAudioCtx || new AC();
      if (mixCtx.state === 'suspended') {
        await Promise.race([
          mixCtx.resume().catch(() => {}),
          new Promise((res) => setTimeout(res, 1000))
        ]);
      }
      // On iOS Safari, if AudioContext remained suspended (gesture lost), do NOT attach a dead audio track
      // to MediaRecorder because AVAssetWriter emits 0 bytes when an audio track has no samples!
      if (mixCtx.state === 'running' || !(/iPad|iPhone|iPod/.test(navigator.userAgent))) {
        audioDest = mixCtx.createMediaStreamDestination();
      } else {
        console.warn('iOS AudioContext remained suspended; falling back to video-only MediaRecorder.');
        audioDest = null;
      }

      if (audioDest) {
        const keepOsc = mixCtx.createOscillator();
        const keepGain = mixCtx.createGain();
        keepGain.gain.value = 0.00001;
        keepOsc.connect(keepGain);
        keepGain.connect(audioDest);
        keepOsc.start();

        songGain = mixCtx.createGain();
        songGain.gain.value = 0.85;
        songGain.connect(audioDest);

        if (musicId) {
          const rec = await Promise.race([
            getMediaRecord(musicId),
            new Promise((res) => setTimeout(() => res(null), 12000))
          ]);
          if (rec && rec.blob) {
            try {
              const ab = await rec.blob.arrayBuffer();
              songBuffer = await Promise.race([
                mixCtx.decodeAudioData(ab.slice(0)),
                new Promise((_, rej) => setTimeout(() => rej(new Error('song_decode_timeout')), 5000))
              ]);
            } catch (decodeErr) {
              console.warn('decodeAudioData fallback to HTMLAudioElement:', decodeErr);
              const url = makeBlobUrl(rec.blob);
              const au = new Audio();
              au.src = url;
              au.loop = true;
              au.preload = 'auto';
              await new Promise((res) => {
                const to = setTimeout(res, 2500);
                au.addEventListener('canplay', () => { clearTimeout(to); res(); }, { once: true });
                au.addEventListener('error', () => { clearTimeout(to); res(); }, { once: true });
                try { au.load(); } catch { clearTimeout(to); res(); }
              });
              try {
                const elSrc = mixCtx.createMediaElementSource(au);
                elSrc.connect(songGain);
                songFallbackEl = au;
              } catch { /* ignore */ }
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn('Video export audio mix unavailable:', err);
  }

  const startSong = () => {
    if (!mixCtx || songPlaying) return;
    if (songBuffer) {
      try {
        const node = mixCtx.createBufferSource();
        node.buffer = songBuffer;
        node.loop = true;
        node.connect(songGain);
        const off = songOffset % songBuffer.duration;
        node.start(0, off);
        songNode = node;
        songStartedAt = mixCtx.currentTime;
        songPlaying = true;
      } catch { /* ignore */ }
    } else if (songFallbackEl) {
      try {
        const p = songFallbackEl.play();
        if (p && p.catch) p.catch(() => {});
        songPlaying = true;
      } catch { /* ignore */ }
    }
  };

  const pauseSong = () => {
    if (!mixCtx || !songPlaying) return;
    if (songNode && songBuffer) {
      try {
        songOffset = (songOffset + (mixCtx.currentTime - songStartedAt)) % songBuffer.duration;
        songNode.stop();
        songNode.disconnect();
      } catch { /* ignore */ }
      songNode = null;
    } else if (songFallbackEl) {
      try { songFallbackEl.pause(); } catch { /* ignore */ }
    }
    songPlaying = false;
  };

  // Standard auto-sampled captureStream(fps) — NO captureStream(0)/requestFrame() stalls!
  const videoStream = canvas.captureStream(fps);
  const combinedTracks = [...videoStream.getVideoTracks()];
  if (audioDest) combinedTracks.push(...audioDest.stream.getAudioTracks());
  const stream = new MediaStream(combinedTracks);

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // Widely compatible 720p codecs — on iOS Safari prefer clean 'video/mp4' first so WebKit picks its native HW encoder!
  const mimeCandidates = isIOS
    ? [
        'video/mp4',
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1.4D401F,mp4a.40.2',
        'video/webm'
      ]
    : (audioDest
        ? [
            'video/mp4;codecs=avc1.4D401F,mp4a.40.2',
            'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
            'video/mp4',
            'video/webm;codecs=vp8,opus',
            'video/webm;codecs=vp9,opus',
            'video/webm'
          ]
        : [
            'video/mp4;codecs=avc1.4D401F',
            'video/mp4;codecs=avc1.42E01E',
            'video/mp4',
            'video/webm;codecs=vp8',
            'video/webm;codecs=vp9',
            'video/webm'
          ]);
  const supportedMime = mimeCandidates.find(m => {
    try { return MediaRecorder.isTypeSupported(m); } catch { return false; }
  }) || '';

  // Create MediaRecorder with safe fallbacks so iOS Safari never rejects bitrate/codec combinations
  let recorder;
  const recOpts = { videoBitsPerSecond: isIOS ? 3_500_000 : 4_500_000 };
  if (supportedMime) recOpts.mimeType = supportedMime;
  if (audioDest && !isIOS) recOpts.audioBitsPerSecond = 160_000;
  try {
    recorder = new MediaRecorder(stream, recOpts);
  } catch {
    try {
      recorder = supportedMime ? new MediaRecorder(stream, { mimeType: supportedMime }) : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }
  }
  const actualMime = (recorder.mimeType || supportedMime || (isIOS ? 'video/mp4' : 'video/webm')).toLowerCase();
  const isNativeMp4 = actualMime.startsWith('video/mp4') || (!actualMime.includes('webm') && isIOS);

  const chunks = [];
  let recordedBytes = 0;
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
      recordedBytes += e.data.size;
    }
  };

  const done = new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      // Wait 120ms so any final queued ondataavailable chunk lands before assembling Blob
      setTimeout(() => {
        const mimeOut = isNativeMp4 ? 'video/mp4' : (recorder.mimeType || supportedMime || 'video/webm');
        resolve(new Blob(chunks, { type: mimeOut }));
      }, 120);
    };
    recorder.onstop = finish;
    recorder.onerror = () => finish();
  });

  const finalizeRecorder = async () => {
    if (onProgress) onProgress(99, 'SONLANDIRILIYOR...');
    // IMPORTANT: Do NOT call requestData() or stop stream tracks BEFORE onstop fires!
    // Killing tracks early on iOS Safari aborts MP4 moov muxing and yields a 0-byte blob.
    try {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    } catch { /* ignore */ }

    const blob = await Promise.race([
      done,
      new Promise((resolve) => setTimeout(() => {
        const mimeOut = isNativeMp4 ? 'video/mp4' : (recorder.mimeType || supportedMime || 'video/webm');
        resolve(new Blob(chunks, { type: mimeOut }));
      }, 25000))
    ]);
    try { stream.getTracks().forEach(tr => tr.stop()); } catch { /* ignore */ }
    return blob;
  };

  // On iOS Safari, pass a 1000ms timeslice so chunks stream continuously (prevents 0-byte single-buffer loss on long videos!)
  // On desktop, start without timeslice for clean single-pass WebM/MP4 headers.
  if (isIOS) {
    recorder.start(1000);
  } else {
    recorder.start();
  }
  const recStartedWall = performance.now();
  startSong();

  const stars = Array.from({ length: 95 }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r: Math.random() < 0.25 ? 3 : 2,
    ph: Math.random() * Math.PI * 2
  }));
  const floatHearts = Array.from({ length: 16 }, () => ({
    x: 48 + Math.random() * (width - 96),
    y: Math.random() * height,
    sp: 32 + Math.random() * 44,
    sz: 14 + Math.random() * 14,
    ph: Math.random() * Math.PI * 2
  }));

  function drawStars(t) {
    ctx.drawImage(bgCanvas, 0, 0);
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const a = 0.28 + (Math.sin(t * 2.4 + s.ph) * 0.5 + 0.5) * 0.68;
      ctx.fillStyle = `rgba(255,250,255,${a.toFixed(2)})`;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), s.r, s.r);
    }
  }

  // Fresh IN-VIEWPORT <video> element inside #export-video-slot (right behind opaque preview canvas)
  // so Chrome & iOS Safari never throttle the video decoder!
  let currentVid = null;
  let currentVidSrcNode = null;
  let currentVidGainNode = null;
  let activeSlideIdx = -1;
  let videoReadyForSlide = false;
  let videoWaitStartedWall = 0;
  let lastVidTime = -1;
  let lastVidMoveWall = 0;
  let mediaTime = 0;
  let lastTickWall = performance.now();
  let lastProgAt = 0;

  const destroyCurrentVideo = () => {
    if (currentVidSrcNode) {
      try { currentVidSrcNode.disconnect(); } catch { /* ignore */ }
      currentVidSrcNode = null;
    }
    if (currentVidGainNode) {
      try { currentVidGainNode.disconnect(); } catch { /* ignore */ }
      currentVidGainNode = null;
    }
    if (currentVid) {
      try {
        currentVid.pause();
        currentVid.removeAttribute('src');
        currentVid.load();
        currentVid.remove();
      } catch { /* ignore */ }
      currentVid = null;
    }
    videoReadyForSlide = false;
    lastVidTime = -1;
    lastVidMoveWall = 0;
  };

  const spawnFreshVideoForSlide = (idx, sl) => {
    destroyCurrentVideo();
    const vid = document.createElement('video');
    vid.playsInline = true;
    vid.setAttribute('playsinline', '');
    vid.setAttribute('webkit-playsinline', '');
    vid.loop = false;
    vid.preload = 'auto';
    vid.muted = !sl.hasAudio;
    vid.setAttribute('aria-hidden', 'true');
    if (videoSlot) {
      videoSlot.appendChild(vid);
    } else {
      vid.style.cssText = 'position:fixed;left:0;top:0;width:120px;height:120px;opacity:0.01;pointer-events:none;z-index:-1;';
      document.body.appendChild(vid);
    }

    currentVid = vid;
    videoReadyForSlide = false;
    const now = performance.now();
    videoWaitStartedWall = now;
    lastVidTime = -1;
    lastVidMoveWall = now;

    // On iOS Safari, creating/disconnecting MediaElementSource mid-recording can stall WebKit's MediaRecorder!
    // Skip dynamic node rewiring on iOS so the video + song always finish cleanly without hanging at 99%.
    if (!isIOS && sl.hasAudio && mixCtx && audioDest) {
      pauseSong();
      try {
        const srcNode = mixCtx.createMediaElementSource(vid);
        const vGain = mixCtx.createGain();
        vGain.gain.value = 0.95;
        srcNode.connect(vGain);
        vGain.connect(audioDest);
        currentVidSrcNode = srcNode;
        currentVidGainNode = vGain;
      } catch { /* ignore */ }
    } else if (isIOS && sl.hasAudio) {
      vid.muted = true;
      startSong();
    } else {
      startSong();
    }

    const startWithUrl = (srcUrl) => {
      if (currentVid !== vid || activeSlideIdx !== idx || !srcUrl) return;
      vid.src = srcUrl;
      vid.addEventListener('error', () => {
        if (currentVid === vid) videoReadyForSlide = true;
      }, { once: true });
      const p = vid.play();
      if (p && p.catch) {
        p.catch(() => {
          vid.muted = true;
          vid.play().catch(() => {});
        });
      }
    };

    if (sl.blobUrl) {
      startWithUrl(sl.blobUrl);
    } else if (videoBlobCache.has(idx)) {
      videoBlobCache.get(idx).then((u) => startWithUrl(u || sl.videoSrc));
    } else {
      prefetchVideoSlide(idx);
      startWithUrl(sl.videoSrc);
    }
  };

  let stopped = false;
  let abortedForRetry = false;
  let timerId = null;
  const frameMs = Math.round(1000 / fps);

  await new Promise((resolveLoop) => {
    const tick = () => {
      if (stopped) return;
      const nowWall = performance.now();
      // Early iOS fail-safe: if MediaRecorder produced 0 bytes after 5.5s with an audio track,
      // abort immediately and auto-retry in safe video-only mode instead of making the user wait 2.5 minutes!
      if (isIOS && audioDest && !forceVideoOnly && recordedBytes === 0 && (nowWall - recStartedWall > 5500)) {
        abortedForRetry = true;
        stopped = true;
        destroyCurrentVideo();
        pauseSong();
        resolveLoop();
        return;
      }
      const rawDt = Math.max(0, (nowWall - lastTickWall) / 1000);
      lastTickWall = nowWall;
      // Clamped dt guarantees monotonic smooth progress (never skips a whole month!)
      const dt = Math.min(0.08, rawDt);

      // Peek current slide for video ready hold
      let peekIdx = -1;
      let peekSl = null;
      if (mediaTime >= introDur && mediaTime < slidesEnd && slides.length > 0) {
        peekIdx = slides.findIndex((s) => mediaTime >= s.startAt && mediaTime < s.endAt);
        if (peekIdx < 0) peekIdx = slides.length - 1;
        peekSl = slides[peekIdx];
      }

      // Advance timeline unless waiting briefly (<=2s) for a fresh video's very first decoded frame
      let holdTimeline = false;
      if (peekSl && peekSl.isRealVideo && peekIdx === activeSlideIdx && currentVid && !videoReadyForSlide) {
        if (currentVid.readyState >= 2 && currentVid.videoWidth > 0) {
          videoReadyForSlide = true;
          lastVidMoveWall = nowWall;
          lastVidTime = currentVid.currentTime || 0;
        } else if (nowWall - videoWaitStartedWall < 2000) {
          holdTimeline = true;
        } else {
          videoReadyForSlide = true;
          lastVidMoveWall = nowWall;
        }
      }
      if (!holdTimeline) {
        mediaTime += dt;
      }

      const t = mediaTime;
      drawStars(t);

      let labelForStatus = 'KAYDEDİLİYOR';

      if (t < introDur) {
        labelForStatus = 'GİRİŞ';
        const a = Math.min(1, t / 0.5);
        const pop = 0.92 + Math.min(1, t / 0.45) * 0.08;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(width / 2, height / 2);
        ctx.scale(pop, pop);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffe27a';
        ctx.font = '400 38px "Press Start 2P", "Tiny5", "Pixelify Sans", monospace';
        ctx.fillText(`${p1} ♥ ${p2}`, 0, -24);
        ctx.fillStyle = '#fdf9ef';
        ctx.font = '600 28px "Mali", "Fredoka", sans-serif';
        ctx.fillText(config.meta.titleSub || `bizim ${config.meta.year} yılımız`, 0, 38);
        ctx.restore();
      } else if (t < slidesEnd && slides.length > 0) {
        let idx = slides.findIndex((s) => t >= s.startAt && t < s.endAt);
        if (idx < 0) idx = slides.length - 1;
        const sl = slides[idx];
        labelForStatus = `${sl.date}${sl.isRealVideo ? ' 🎬' : ''}`;

        // Quietly prefetch next upcoming video blob in background
        for (let k = idx + 1; k < slides.length && k <= idx + 6; k++) {
          if (slides[k].isRealVideo && !videoBlobCache.has(k)) {
            prefetchVideoSlide(k);
            break;
          }
        }

        if (idx !== activeSlideIdx) {
          activeSlideIdx = idx;
          if (sl.isRealVideo && (sl.blobUrl || sl.videoSrc)) {
            spawnFreshVideoForSlide(idx, sl);
          } else {
            destroyCurrentVideo();
            startSong();
          }
        }

        // Gentle stall check during live video playback
        if (sl.isRealVideo && currentVid && videoReadyForSlide) {
          const curVT = currentVid.currentTime || 0;
          if (Math.abs(curVT - lastVidTime) > 0.015) {
            lastVidTime = curVT;
            lastVidMoveWall = nowWall;
          } else if (!currentVid.ended && nowWall - lastVidMoveWall > 1800) {
            try { currentVid.play().catch(() => {}); } catch { /* ignore */ }
            if (nowWall - lastVidMoveWall > 3600) {
              mediaTime = sl.endAt; // Skip only this single stalled video cleanly
            }
          }
          if (currentVid.ended && t - sl.startAt > 0.5 && t < sl.endAt - 0.1) {
            mediaTime = sl.endAt;
          }
        }

        // Top 9:16 couple & month header
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(255, 226, 122, 0.94)';
        ctx.font = '400 18px "Press Start 2P", "Tiny5", "Pixelify Sans", monospace';
        ctx.fillText(`${p1} ♥ ${p2}`, width / 2, 68);
        ctx.fillStyle = 'rgba(253, 249, 239, 0.78)';
        ctx.font = '600 17px "Tiny5", "Pixelify Sans", monospace';
        ctx.fillText(sl.card.headerMonth, width / 2, 100);

        const localT = Math.max(0, Math.min(1, (t - sl.startAt) / sl.dur));
        const enterEase = Math.min(1, localT * 4.5);
        const scale = 0.94 + Math.sin(enterEase * Math.PI * 0.5) * 0.06;
        const rot = ((idx % 2 === 0 ? -1 : 1) * 0.015) * (1 - localT * 0.35);

        ctx.save();
        ctx.translate(width / 2, height / 2 + 24);
        ctx.rotate(rot);
        ctx.scale(scale, scale);

        const c = sl.card;
        ctx.drawImage(c.cardCanvas, -c.cardW / 2, -c.cardH / 2);

        if (sl.isRealVideo) {
          if (currentVid && currentVid.readyState >= 2 && currentVid.videoWidth > 0) {
            ctx.drawImage(currentVid, c.mediaRelX, c.mediaRelY, c.mediaW, c.mediaH);
          } else if (sl.thumb) {
            ctx.drawImage(sl.thumb, c.mediaRelX, c.mediaRelY, c.mediaW, c.mediaH);
          }
          ctx.font = '400 18px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
          const dWidth = Math.ceil(ctx.measureText(sl.date).width) + 22;
          const bx = c.mediaRelX + 10;
          const by = c.mediaRelY + c.mediaH - 42;
          ctx.fillStyle = 'rgba(24, 22, 34, 0.88)';
          ctx.fillRect(bx, by, dWidth, 32);
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(sl.date, bx + 11, by + 16);

          ctx.fillStyle = 'rgba(24, 22, 34, 0.78)';
          ctx.fillRect(c.mediaRelX + c.mediaW - 44, c.mediaRelY + 10, 34, 30);
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.moveTo(c.mediaRelX + c.mediaW - 32, c.mediaRelY + 17);
          ctx.lineTo(c.mediaRelX + c.mediaW - 32, c.mediaRelY + 33);
          ctx.lineTo(c.mediaRelX + c.mediaW - 19, c.mediaRelY + 25);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      } else {
        labelForStatus = 'KAPANIŞ ♥';
        if (activeSlideIdx !== -2) {
          destroyCurrentVideo();
          activeSlideIdx = -2;
        }
        startSong();
        const ht = Math.max(0, t - slidesEnd);

        if (songGain && mixCtx && t > totalDur - 0.8) {
          const remain = Math.max(0, totalDur - t) / 0.8;
          songGain.gain.setTargetAtTime(0.85 * remain, mixCtx.currentTime, 0.06);
        }

        ctx.save();
        for (const fh of floatHearts) {
          const fy = ((fh.y - ht * fh.sp) % (height + 80) + (height + 80)) % (height + 80) - 40;
          const fx = fh.x + Math.sin(ht * 1.4 + fh.ph) * 18;
          ctx.globalAlpha = 0.22;
          ctx.fillStyle = '#ff99b8';
          ctx.font = `${fh.sz}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('♥', fx, fy);
        }
        ctx.restore();

        for (let i = 0; i < heartItems.length; i++) {
          const item = heartItems[i];
          const p = Math.max(0, Math.min(1, (ht - item.delay) / 0.48));
          if (p <= 0) continue;
          const x = width / 2 + (item.tx - width / 2) * p;
          const y = height / 2 + (item.ty - height / 2) * p;
          const sc = 0.28 + 0.72 * p;

          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(item.rot * p);
          ctx.scale(sc, sc);
          ctx.drawImage(item.tile, -item.tile.width / 2, -item.tile.height / 2);
          ctx.restore();
        }

        const msgStart = 1.2;
        if (ht >= msgStart) {
          const mp = Math.min(1, (ht - msgStart) / 0.45);
          const mEase = 1 - Math.pow(1 - mp, 3);
          const pulse = 1 + Math.sin((ht - msgStart) * 3.5) * 0.03;

          ctx.save();
          ctx.globalAlpha = mEase;
          ctx.translate(width / 2, height / 2 + 8);
          ctx.scale((0.8 + mEase * 0.2) * pulse, (0.8 + mEase * 0.2) * pulse);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          const msgFont = heartCount > 44 ? 26 : 31;
          ctx.font = `700 ${msgFont}px "Mali", "Fredoka", sans-serif`;
          ctx.lineWidth = 6;
          ctx.strokeStyle = '#1b1428';

          ctx.strokeText('Seni çook', 0, -24);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('Seni çook', 0, -24);

          ctx.strokeText('seviyorum', 0, 14);
          ctx.fillStyle = '#ffe588';
          ctx.fillText('seviyorum', 0, 14);

          ctx.font = `${msgFont + 4}px sans-serif`;
          ctx.fillStyle = '#ff85ad';
          ctx.fillText('♥', 0, 56);
          ctx.restore();
        }
      }

      if (onProgress && nowWall - lastProgAt > 200) {
        lastProgAt = nowWall;
        const recPct = 13 + Math.round((t / totalDur) * 86);
        const rem = Math.max(0, totalDur - t);
        onProgress(Math.min(99, recPct), `${labelForStatus} (${fmtTime(rem)})`);
      }

      if (t >= totalDur) {
        stopped = true;
        destroyCurrentVideo();
        pauseSong();
        resolveLoop();
      } else {
        timerId = setTimeout(tick, frameMs);
      }
    };
    tick();
  });

  if (timerId) clearTimeout(timerId);
  if (abortedForRetry) {
    destroyCurrentVideo();
    try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* ignore */ }
    try { stream.getTracks().forEach(tr => tr.stop()); } catch { /* ignore */ }
    if (songFallbackEl) { try { songFallbackEl.pause(); songFallbackEl.src = ''; } catch { /* ignore */ } }
    if (mixCtx) { try { await mixCtx.close(); } catch { /* ignore */ } }
    cleanupBlobUrls();
    console.warn('iOS MediaRecorder emitted 0 bytes with audio track; retrying automatically in video-only mode.');
    if (onProgress) onProgress(2, 'GÜVENLİ MOD...');
    return exportRecapVideo(config, onProgress, { ...opts, audioCtx: null, forceVideoOnly: true });
  }
  const actualDurationMs = Math.max(1000, Math.round(performance.now() - recStartedWall));
  let finalBlob = await finalizeRecorder();
  let finalFormat = isNativeMp4 ? 'mp4' : 'webm';
  destroyCurrentVideo();
  if (songFallbackEl) {
    try { songFallbackEl.pause(); songFallbackEl.src = ''; } catch { /* ignore */ }
  }
  if (mixCtx) {
    try { await mixCtx.close(); } catch { /* ignore */ }
  }
  cleanupBlobUrls();

  if (!isNativeMp4) {
    finalBlob = await fixWebmDuration(finalBlob, actualDurationMs);
    try {
      const mp4Blob = await convertWebmToMp4OnServer(finalBlob);
      if (mp4Blob && mp4Blob.size > 0) {
        finalBlob = mp4Blob;
        finalFormat = 'mp4';
      }
    } catch { /* keep fixed WebM */ }
  }

  if (!finalBlob || finalBlob.size === 0) {
    throw new Error('Videodan veri alınamadı (boş dosya).');
  }

  const fileName = `yilimiz-${config.meta.year}-9x16.${finalFormat}`;
  if (onProgress) onProgress(100, 'HAZIR');

  // On non-iOS browsers trigger automatic download right away (unless caller opted out);
  // iOS Safari blocks synthetic a.click() after long async work, so the overlay buttons handle it cleanly with a real tap!
  if (!isIOS && !skipAutoDownload) {
    const url = URL.createObjectURL(finalBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return { ok: true, format: finalFormat, blob: finalBlob, fileName, isIOS };
}
