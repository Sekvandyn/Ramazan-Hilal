// Client-side animated year recap video exporter (MediaRecorder + Canvas 2D)
// Features:
//  - Real natural aspect ratio for photos & videos (no forced square crop)
//  - Live playback capture of uploaded video memories inside Polaroids
//  - Multi-line auto-wrapping captions with dynamic font scaling (never overflows)
//  - All memories included (no 18-slide cap)
//  - Closing heart Polaroid collage using ALL photos/videos with "Seni çook seviyorum ♥"
import { TR_MONTHS, getMonthShortDate } from './data.js';
import { drawScenePlaceholder } from './sprites.js';
import { getMediaUrl, getMediaRecord, getMediaMeta, getMediaThumbUrl, convertWebmToMp4OnServer } from './storage.js';

function downscaleToCanvas(img, maxDim = 980) {
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDim / Math.max(iw, ih));
  const cw = Math.max(1, Math.round(iw * scale));
  const ch = Math.max(1, Math.round(ih * scale));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  c.getContext('2d').drawImage(img, 0, 0, cw, ch);
  return c;
}

function makeSquareThumbCanvas(img, size = 180) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  drawImageCover(c.getContext('2d'), img, 0, 0, size, size);
  return c;
}

async function detectVideoHasAudibleAudio(blob, vidEl, probeCtx) {
  if (blob && probeCtx && blob.size > 0 && blob.size <= 12 * 1024 * 1024) {
    try {
      const ab = await blob.arrayBuffer();
      if (ab && ab.byteLength > 0) {
        // Race decodeAudioData against a 2.5s timeout so mobile/live exports can never hang
        const audioBuf = await Promise.race([
          probeCtx.decodeAudioData(ab.slice(0)),
          new Promise((_, rej) => setTimeout(() => rej(new Error('decode_timeout')), 2500))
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
    } catch {
      // No audio track, timeout, or unsupported container — check element flags below
    }
  }
  if (vidEl) {
    if (typeof vidEl.mozHasAudio === 'boolean') return vidEl.mozHasAudio;
    if (vidEl.audioTracks && vidEl.audioTracks.length > 0) return true;
    if (typeof vidEl.webkitAudioDecodedByteCount === 'number' && vidEl.webkitAudioDecodedByteCount > 0) return true;
  }
  return false;
}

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
        // Handle extremely long single words gracefully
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
  const sizes = [30, 26, 23, 20, 18, 16];
  for (const fs of sizes) {
    ctx.font = `600 ${fs}px "Mali", "Fredoka", sans-serif`;
    const lh = Math.round(fs * 1.32);
    const lines = wrapTextLines(ctx, text, maxWidth);
    const totalH = lines.length * lh;
    if (totalH <= maxHeight || fs === sizes[sizes.length - 1]) {
      return { fontSize: fs, lineHeight: lh, lines, totalH };
    }
  }
  return { fontSize: 20, lineHeight: 26, lines: [], totalH: 0 };
}

function makeVideoPlaceholderCanvas(captionText) {
  const c = document.createElement('canvas');
  c.width = 480;
  c.height = 360;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, '#5695cc');
  g.addColorStop(1, '#7db2de');
  x.fillStyle = g;
  x.fillRect(0, 0, c.width, c.height);
  // Warm sun square
  x.fillStyle = '#f8de6e';
  x.fillRect(c.width - 76, 175, 42, 42);
  // Play triangle badge in center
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

export async function exportRecapVideo(config, onProgress) {
  const width = 1080;
  const height = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Ensure webfonts (including Turkish pixel & hand fonts) are loaded before drawing
  if (document.fonts && document.fonts.ready) {
    try { await document.fonts.ready; } catch { /* ignore */ }
  }

  // Pre-render static night gradient once (avoids reallocating gradient every frame)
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

  // Track temporary Blob URLs so we cleanly free memory at the end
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

  // Collect flat list of all memories in chronological order
  const flatEntries = [];
  for (const m of config.months) {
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
      const pct = Math.max(1, Math.min(16, Math.round((loadedCount / Math.max(1, totalMems)) * 16)));
      onProgress(pct, `HAZIRLANIYOR (${loadedCount}/${totalMems})`);
    }
  };
  if (onProgress) onProgress(1, `HAZIRLANIYOR (0/${totalMems})`);

  // Helper to load a single image URL safely
  const loadImage = (url, timeoutMs = 6000) => new Promise((res) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const to = setTimeout(() => res(null), timeoutMs);
    img.onload = () => { clearTimeout(to); res(img.naturalWidth > 0 ? img : null); };
    img.onerror = () => { clearTimeout(to); res(null); };
    img.src = url;
  });

  // Temporary AudioContext & single reusable probe <video> ONLY for un-indexed local uploads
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

  // Prepare ONE memory item fast:
  //  - Indexed videos read width/height/duration/hasAudio/thumb straight from media-index.json (0 MB downloaded during prep!)
  //  - Photos are loaded in parallel & pre-downscaled ONCE to <=980px slide canvas + 180x180 thumb canvas (no 4032x3024 lag!)
  const prepareEntry = async ({ m, mem }) => {
    let el = null;
    let thumb = null;
    let blobUrl = null;
    let videoSrc = null;
    let isVideo = mem.type === 'video';
    let isRealVideo = false;
    let hasAudio = false;
    let natW = 480;
    let natH = 480;
    let vidDuration = 0;

    if (mem.mediaId && isVideo) {
      const meta = await getMediaMeta(mem.mediaId);
      const url = await getMediaUrl(mem.mediaId);
      const thumbUrl = await getMediaThumbUrl(mem.mediaId);
      if (thumbUrl) {
        const tImg = await loadImage(thumbUrl, 3500);
        if (tImg) thumb = makeSquareThumbCanvas(tImg, 180);
      }

      // FAST PATH: media-index.json already has exact dimensions, duration & audio flag!
      if (url && meta && meta.width > 0 && meta.height > 0 && meta.duration > 0.2) {
        natW = meta.width;
        natH = meta.height;
        vidDuration = meta.duration;
        hasAudio = Boolean(meta.hasAudio);
        videoSrc = url;
        isRealVideo = true;
      } else if (url) {
        // Fallback probe for freshly uploaded local videos not yet indexed
        ensureProbeTools();
        let rec = null;
        try {
          rec = await Promise.race([
            getMediaRecord(mem.mediaId),
            new Promise((res) => setTimeout(() => res(null), 10000))
          ]);
        } catch { rec = null; }
        const vUrl = (rec && rec.blob) ? makeBlobUrl(rec.blob) : url;
        probeVid.src = vUrl;
        await new Promise((res) => {
          const to = setTimeout(res, 6000);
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
            try { thumb = makeSquareThumbCanvas(probeVid, 180); } catch { /* ignore */ }
          }
        }
        try { probeVid.pause(); probeVid.removeAttribute('src'); probeVid.load(); } catch { /* ignore */ }
      }
      if (isRealVideo && !thumb) thumb = makeVideoPlaceholderCanvas('');
    } else if (mem.mediaId && !isVideo) {
      const thumbUrl = await getMediaThumbUrl(mem.mediaId);
      const url = await getMediaUrl(mem.mediaId);
      const [img, tImg] = await Promise.all([
        url ? loadImage(url, 8000) : Promise.resolve(null),
        thumbUrl ? loadImage(thumbUrl, 4000) : Promise.resolve(null)
      ]);
      if (img) {
        natW = img.naturalWidth;
        natH = img.naturalHeight;
        // Pre-downscale ONCE so drawing frames never resizes 12MP bitmaps!
        el = downscaleToCanvas(img, 960);
        thumb = tImg ? makeSquareThumbCanvas(tImg, 180) : makeSquareThumbCanvas(el, 180);
      }
    }

    if (!isRealVideo && !el) {
      if (isVideo) {
        const vph = makeVideoPlaceholderCanvas(mem.caption || '');
        el = vph;
        thumb = vph;
        natW = vph.width;
        natH = vph.height;
      } else {
        const ph = document.createElement('canvas');
        ph.width = 480;
        ph.height = 480;
        drawScenePlaceholder(ph, mem.scene || m.season, config.characters[0], config.characters[1]);
        el = ph;
        thumb = makeSquareThumbCanvas(ph, 180);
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
      month: TR_MONTHS[m.index],
      date: getMonthShortDate(m.index, mem.day),
      caption: mem.caption || ''
    };
  };

  // Run prep in parallel batches of 6 -> ~5x faster on live Vercel & localhost!
  const rawItems = new Array(flatEntries.length);
  const BATCH = 6;
  for (let i = 0; i < flatEntries.length; i += BATCH) {
    const slice = flatEntries.slice(i, i + BATCH);
    const results = await Promise.all(slice.map(prepareEntry));
    for (let j = 0; j < results.length; j++) {
      rawItems[i + j] = results[j];
    }
  }

  // Build slides grouped cleanly by month & day with shared day caption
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
        slides.push({ ...g, caption: dayCaption });
      }
    }
  }

  // Background video Blob prefetch queue (keeps the NEXT 2 videos ready in RAM so Temmuz–Kasım NEVER freeze!)
  const videoBlobCache = new Map(); // slideIdx -> blobUrl promise
  const prefetchVideoSlide = (slideIdx) => {
    const sl = slides[slideIdx];
    if (!sl || !sl.isRealVideo || !sl.mediaId) return;
    if (sl.blobUrl) {
      videoBlobCache.set(slideIdx, Promise.resolve(sl.blobUrl));
      return;
    }
    if (videoBlobCache.has(slideIdx)) return;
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
  };
  // Kick off prefetch for the FIRST video right away while intro plays!
  const firstVidIdx = slides.findIndex(s => s.isRealVideo);
  if (firstVidIdx >= 0) prefetchVideoSlide(firstVidIdx);

  // Build dynamic timeline so every photo & video plays nicely
  const introDur = 2.0;
  const basePhotoDur = slides.length > 0 ? Math.max(0.85, Math.min(1.45, 25 / slides.length)) : 1.0;

  let cursor = introDur;
  for (const sl of slides) {
    const extraRead = sl.caption.length > 65 ? 0.6 : (sl.caption.length > 35 ? 0.28 : 0);
    let dur = basePhotoDur + extraRead;
    if (sl.isRealVideo) {
      dur = Math.max(1.2, sl.vidDuration || 3.0);
    }
    sl.startAt = cursor;
    sl.dur = dur;
    sl.endAt = cursor + dur;
    cursor += dur;
  }

  if (probeCtx) {
    try { await probeCtx.close(); } catch { /* ignore */ }
    probeCtx = null;
  }

  const slidesEnd = cursor;
  const heartDur = 3.6; // Crisp, fast heart formation + "Seni çook seviyorum ♥" hold
  const totalDur = slidesEnd + heartDur;

  // Precompute closing heart positions for ALL individual memories along ONE single heart!
  const heartSources = rawItems.length > 0 ? rawItems : slides;
  const heartCount = Math.max(12, heartSources.length);
  const heartItems = [];
  const minDim = Math.min(width, height);
  let tileSize;
  if (heartCount <= 16) tileSize = 132;
  else if (heartCount <= 26) tileSize = 114;
  else if (heartCount <= 38) tileSize = 98;
  else if (heartCount <= 52) tileSize = 84;
  else if (heartCount <= 70) tileSize = 72;
  else tileSize = Math.max(48, Math.round(minDim * 0.056));
  const tileH = Math.round(tileSize * 1.12);

  // ALWAYS a single crisp heart curve (no second inner heart!)
  const baseScale = heartCount > 44 ? (minDim / 35.5) : (minDim / 38);
  const positions = buildEvenHeartPoints(heartCount, baseScale);

  for (let i = 0; i < heartCount; i++) {
    const src = heartSources.length > 0 ? heartSources[i % heartSources.length] : null;
    heartItems.push({
      thumb: src ? src.thumb : null,
      tx: width / 2 + positions[i].x,
      ty: height / 2 + positions[i].y + 18,
      rot: Math.sin(i * 2.7) * (heartCount > 40 ? 0.14 : 0.21),
      delay: (i / heartCount) * 0.95
    });
  }

  const fps = 24;
  // ONE single reusable active <video> element ATTACHED offscreen to document.body!
  // Detached <video> elements get aggressively throttled/frozen by Chrome & iOS Safari after a few seconds.
  const activeVidEl = document.createElement('video');
  activeVidEl.playsInline = true;
  activeVidEl.loop = false;
  activeVidEl.preload = 'auto';
  activeVidEl.muted = false;
  activeVidEl.setAttribute('aria-hidden', 'true');
  activeVidEl.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none;z-index:-1;';
  document.body.appendChild(activeVidEl);

  // Set up Web Audio mixing bus with a dedicated vidGain node (NEVER flip .muted on a MediaElementSource!)
  let mixCtx = null;
  let audioDest = null;
  let songBuffer = null;
  let songFallbackEl = null;
  let songGain = null;
  let vidGain = null;
  let songNode = null;
  let songOffset = 0;
  let songStartedAt = 0;
  let songPlaying = false;
  const hasAudibleVideos = slides.some(s => s.isRealVideo && s.hasAudio);

  // Pick export song: dedicated export song -> general custom song -> first enabled month track
  const firstMonthTrack = Array.isArray(config.audioTracks)
    ? config.audioTracks.find(t => t && t.enabled !== false && t.mediaId)
    : null;
  const musicId = config.meta.exportMusicId || config.meta.musicUrlId || (firstMonthTrack ? firstMonthTrack.mediaId : null);

  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && (musicId || hasAudibleVideos)) {
      mixCtx = new AC();
      if (mixCtx.state === 'suspended') {
        await Promise.race([
          mixCtx.resume().catch(() => {}),
          new Promise((res) => setTimeout(res, 1000))
        ]);
      }
      audioDest = mixCtx.createMediaStreamDestination();

      // Tiny silent keep-alive oscillator so MediaRecorder never drops the audio track during pauses/gaps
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
          // Try crisp Web Audio decoding first (with timeout); fallback to HTMLAudioElement source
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
              const to = setTimeout(res, 3000);
              au.addEventListener('canplay', () => { clearTimeout(to); res(); }, { once: true });
              au.addEventListener('error', () => { clearTimeout(to); res(); }, { once: true });
              try { au.load(); } catch { clearTimeout(to); res(); }
            });
            try {
              const elSrc = mixCtx.createMediaElementSource(au);
              elSrc.connect(songGain);
              songFallbackEl = au;
            } catch (srcErr) {
              console.warn('HTMLAudio fallback source failed:', srcErr);
            }
          }
        }
      }

      // Connect the SINGLE reusable activeVidEl ONCE to the audio bus through a dedicated GainNode!
      // Controlling volume via vidGain (instead of toggling .muted) prevents Chrome A/V pipeline stalls after July.
      if (hasAudibleVideos) {
        try {
          const srcNode = mixCtx.createMediaElementSource(activeVidEl);
          vidGain = mixCtx.createGain();
          vidGain.gain.value = 0;
          srcNode.connect(vidGain);
          vidGain.connect(audioDest);
        } catch (err) {
          console.warn('Single video audio route warning:', err);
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

  const videoStream = canvas.captureStream(fps);
  const combinedTracks = [...videoStream.getVideoTracks()];
  if (audioDest) {
    combinedTracks.push(...audioDest.stream.getAudioTracks());
  }
  const stream = new MediaStream(combinedTracks);

  // Prefer native MP4 (H.264 + AAC) in modern browsers; fall back to WebM (server.py converts via FFmpeg if installed)
  const mimeCandidates = audioDest
    ? [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4;codecs=h264,aac',
        'video/mp4',
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm'
      ]
    : [
        'video/mp4;codecs=avc1.42E01E',
        'video/mp4;codecs=avc1',
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm'
      ];
  const supportedMime = mimeCandidates.find(m => MediaRecorder.isTypeSupported(m)) || '';
  const isNativeMp4 = supportedMime.startsWith('video/mp4');

  const recOpts = { videoBitsPerSecond: 4_000_000 };
  if (supportedMime) recOpts.mimeType = supportedMime;
  const recorder = new MediaRecorder(stream, recOpts);
  const chunks = [];
  recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

  const done = new Promise((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: isNativeMp4 ? 'video/mp4' : (supportedMime || 'video/webm') }));
  });

  recorder.start();
  // Start export background song right away on intro!
  startSong();

  const p1 = (config.characters[0]?.name || '').toLocaleUpperCase('tr-TR');
  const p2 = (config.characters[1]?.name || '').toLocaleUpperCase('tr-TR');
  const stars = Array.from({ length: 120 }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    r: Math.random() < 0.25 ? 4 : 2.5,
    ph: Math.random() * Math.PI * 2
  }));
  const floatHearts = Array.from({ length: 18 }, () => ({
    x: 80 + Math.random() * (width - 160),
    y: Math.random() * height,
    sp: 28 + Math.random() * 44,
    sz: 12 + Math.random() * 14,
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

  let activeSlideIdx = -1;
  let videoReadyForSlide = false;
  let videoSlideStartedWall = 0;
  let lastVidTime = -1;
  let lastVidMoveWall = 0;
  let waitPausedMs = 0;
  let waitStartedWall = 0;
  const startWall = performance.now();

  const stopActiveVideo = () => {
    if (vidGain && mixCtx) {
      try { vidGain.gain.setValueAtTime(0, mixCtx.currentTime); } catch { /* ignore */ }
    }
    try {
      activeVidEl.pause();
      activeVidEl.removeAttribute('src');
      activeVidEl.load();
    } catch { /* ignore */ }
    videoReadyForSlide = false;
    lastVidTime = -1;
    lastVidMoveWall = 0;
  };

  await new Promise((resolveLoop) => {
    function tick() {
      const nowWall = performance.now();
      let t = (nowWall - startWall - waitPausedMs) / 1000;
      drawStars(t);

      if (t < introDur) {
        const a = Math.min(1, t / 0.65);
        const pop = 0.92 + Math.min(1, t / 0.55) * 0.08;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(width / 2, height / 2);
        ctx.scale(pop, pop);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffe27a';
        ctx.font = '400 50px "Press Start 2P", "Tiny5", "Pixelify Sans", monospace';
        ctx.fillText(`${p1} ♥ ${p2}`, 0, -24);
        ctx.fillStyle = '#fdf9ef';
        ctx.font = '600 36px "Mali", "Fredoka", sans-serif';
        ctx.fillText(config.meta.titleSub || `bizim ${config.meta.year} yılımız`, 0, 48);
        ctx.restore();
      } else if (t < slidesEnd && slides.length > 0) {
        let idx = slides.findIndex((s) => t >= s.startAt && t < s.endAt);
        if (idx < 0) idx = slides.length - 1;
        const sl = slides[idx];

        // Prefetch the next 2 upcoming video slides quietly while current slides play
        for (let k = idx + 1; k < slides.length && k <= idx + 6; k++) {
          if (slides[k].isRealVideo && !videoBlobCache.has(k)) {
            prefetchVideoSlide(k);
            break;
          }
        }

        // Start/stop video playback using the SINGLE DOM-attached activeVidEl (zero decoder leak, zero throttle!)
        if (idx !== activeSlideIdx) {
          stopActiveVideo();
          activeSlideIdx = idx;
          waitStartedWall = 0;
          if (sl.isRealVideo && (sl.blobUrl || sl.videoSrc)) {
            videoReadyForSlide = false;
            waitStartedWall = nowWall;
            videoSlideStartedWall = nowWall;
            lastVidTime = -1;
            lastVidMoveWall = nowWall;

            const startPlayWithUrl = (srcUrl) => {
              if (activeSlideIdx !== idx || !srcUrl) return;
              activeVidEl.src = srcUrl;
              activeVidEl.currentTime = 0;
              if (sl.hasAudio && vidGain && mixCtx) {
                pauseSong();
                try { vidGain.gain.setValueAtTime(0.95, mixCtx.currentTime); } catch { /* ignore */ }
              } else {
                startSong();
                if (vidGain && mixCtx) {
                  try { vidGain.gain.setValueAtTime(0, mixCtx.currentTime); } catch { /* ignore */ }
                }
              }
              if (!vidGain) activeVidEl.muted = !sl.hasAudio;
              const p = activeVidEl.play();
              if (p && p.catch) {
                p.catch(() => {
                  activeVidEl.muted = true;
                  activeVidEl.play().catch(() => {});
                });
              }
            };

            if (sl.blobUrl) {
              startPlayWithUrl(sl.blobUrl);
            } else if (videoBlobCache.has(idx)) {
              videoBlobCache.get(idx).then((u) => startPlayWithUrl(u || sl.videoSrc));
            } else {
              prefetchVideoSlide(idx);
              startPlayWithUrl(sl.videoSrc);
            }
          } else {
            startSong();
          }
        }

        // Wait cleanly up to 2.2s for video first frame; also detect/nudge any mid-playback stalls!
        if (sl.isRealVideo && !videoReadyForSlide) {
          if (activeVidEl.readyState >= 2 && activeVidEl.videoWidth > 0) {
            videoReadyForSlide = true;
            waitStartedWall = 0;
            lastVidMoveWall = nowWall;
            lastVidTime = activeVidEl.currentTime || 0;
          } else if (waitStartedWall > 0 && nowWall - waitStartedWall < 2200) {
            waitPausedMs += Math.round(1000 / fps);
            t = (nowWall - startWall - waitPausedMs) / 1000;
          } else {
            videoReadyForSlide = true;
            waitStartedWall = 0;
            lastVidMoveWall = nowWall;
          }
        } else if (sl.isRealVideo) {
          const curVT = activeVidEl.currentTime || 0;
          if (Math.abs(curVT - lastVidTime) > 0.01) {
            lastVidTime = curVT;
            lastVidMoveWall = nowWall;
          } else if (!activeVidEl.ended && nowWall - lastVidMoveWall > 1200) {
            // Video stalled mid-playback — gently nudge decoder & keep playing!
            try {
              activeVidEl.currentTime = Math.min(Math.max(0, sl.vidDuration - 0.1), curVT + 0.05);
              activeVidEl.play().catch(() => {});
            } catch { /* ignore */ }
            lastVidMoveWall = nowWall;
          }
          // If video finished naturally slightly early, advance smoothly to the next slide
          if (activeVidEl.ended && (nowWall - videoSlideStartedWall > 600) && t < sl.endAt - 0.15) {
            waitPausedMs -= Math.round((sl.endAt - t) * 1000);
            t = sl.endAt;
          }
        }

        const localT = Math.max(0, Math.min(1, (t - sl.startAt) / sl.dur));
        const enterEase = Math.min(1, localT * 3.8);
        const scale = 0.92 + Math.sin(enterEase * Math.PI * 0.5) * 0.08;
        const rot = ((idx % 2 === 0 ? -1 : 1) * 0.025) * (1 - localT * 0.35);

        ctx.save();
        ctx.translate(width / 2, height / 2);
        ctx.rotate(rot);
        ctx.scale(scale, scale);

        // Calculate wrapped caption FIRST so the Polaroid ALWAYS fits photo + full caption inside 1080x1080!
        const framePadX = 28;
        const framePadTop = 26;
        const gapBelowMedia = 24;
        const framePadBottom = 26;
        const maxFrameW = 920;
        const maxFrameH = 920;

        // First figure out photo natural width so caption knows its line width
        const ratio = Math.max(0.45, Math.min(2.2, sl.natW / Math.max(1, sl.natH)));
        const maxTextAreaH = 260;
        const capInfoInit = sl.caption
          ? fitCaptionLayout(ctx, sl.caption, maxFrameW - framePadX * 2 - 20, maxTextAreaH)
          : { fontSize: 26, lineHeight: 34, lines: [], totalH: 0 };

        const bottomAreaH = sl.caption ? (gapBelowMedia + capInfoInit.totalH + framePadBottom) : 44;
        const maxMediaH = Math.max(360, maxFrameH - framePadTop - bottomAreaH);
        const maxMediaW = maxFrameW - framePadX * 2;

        let pw = maxMediaW;
        let ph = Math.round(pw / ratio);
        if (ph > maxMediaH) {
          ph = maxMediaH;
          pw = Math.round(ph * ratio);
        }
        // Keep frame wide enough for comfortable multi-line captions
        const minContentW = sl.caption.length > 35 ? 640 : 480;
        const contentW = Math.max(pw, Math.min(maxMediaW, minContentW));

        // Re-wrap caption to exact frame content width
        const capInfo = sl.caption
          ? fitCaptionLayout(ctx, sl.caption, contentW - 18, maxTextAreaH)
          : { fontSize: 26, lineHeight: 34, lines: [], totalH: 0 };

        const finalBottomH = sl.caption ? (gapBelowMedia + capInfo.totalH + framePadBottom) : 44;
        const fw = contentW + framePadX * 2;
        const fh = framePadTop + ph + finalBottomH;

        // Soft drop shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.fillRect(-fw / 2 + 12, -fh / 2 + 16, fw, fh);

        // Polaroid cream card
        ctx.fillStyle = '#fdf9ef';
        ctx.strokeStyle = '#241d2e';
        ctx.lineWidth = 10;
        ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
        ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);

        // Washi tape accent on top
        ctx.save();
        ctx.rotate(-0.03);
        ctx.fillStyle = 'rgba(235, 224, 168, 0.88)';
        ctx.fillRect(-74, -fh / 2 - 18, 148, 34);
        ctx.restore();

        // Dark backdrop if photo is narrower than contentW (for ultra-tall portrait photos with long notes)
        const mediaY = -fh / 2 + framePadTop;
        if (contentW > pw + 2) {
          ctx.fillStyle = '#231f2e';
          ctx.fillRect(-contentW / 2, mediaY, contentW, ph);
        }

        // Draw photo or LIVE playing video frame from the single reusable decoder!
        if (sl.isRealVideo) {
          if (activeVidEl.readyState >= 2 && activeVidEl.videoWidth > 0) {
            ctx.drawImage(activeVidEl, -pw / 2, mediaY, pw, ph);
          } else if (sl.thumb) {
            ctx.drawImage(sl.thumb, -pw / 2, mediaY, pw, ph);
          }
        } else {
          ctx.drawImage(sl.el, -pw / 2, mediaY, pw, ph);
        }

        // Subtle media border
        ctx.strokeStyle = '#2b2434';
        ctx.lineWidth = 3;
        ctx.strokeRect(-pw / 2, mediaY, pw, ph);

        // Dynamic-width date badge
        ctx.font = '400 20px "Tiny5", "Press Start 2P", "Pixelify Sans", monospace';
        const dWidth = Math.ceil(ctx.measureText(sl.date).width) + 26;
        const badgeX = -pw / 2 + 12;
        const badgeY = mediaY + ph - 48;
        ctx.fillStyle = 'rgba(24, 22, 34, 0.88)';
        ctx.fillRect(badgeX, badgeY, dWidth, 36);
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(sl.date, badgeX + 13, badgeY + 19);

        // Small play icon pill on real videos
        if (sl.isRealVideo) {
          ctx.fillStyle = 'rgba(24, 22, 34, 0.78)';
          ctx.fillRect(pw / 2 - 48, mediaY + 12, 36, 32);
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.moveTo(pw / 2 - 35, mediaY + 20);
          ctx.lineTo(pw / 2 - 35, mediaY + 36);
          ctx.lineTo(pw / 2 - 21, mediaY + 28);
          ctx.closePath();
          ctx.fill();
        }

        // Multi-line wrapped caption — every single line visible!
        if (capInfo.lines.length > 0) {
          ctx.font = `600 ${capInfo.fontSize}px "Mali", "Fredoka", sans-serif`;
          ctx.fillStyle = '#261e2e';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          const textStartY = mediaY + ph + gapBelowMedia;
          capInfo.lines.forEach((line, li) => {
            ctx.fillText(line, 0, textStartY + li * capInfo.lineHeight);
          });
        }

        ctx.restore();
      } else {
        // Closing Heart Collage with "Seni çook seviyorum ♥"
        if (activeSlideIdx !== -2) {
          stopActiveVideo();
          activeSlideIdx = -2;
        }
        // Make sure export song resumes for the closing heart scene!
        startSong();
        const ht = Math.max(0, t - slidesEnd);

        // Smooth audio fade-out in final 0.8s
        if (songGain && mixCtx && t > totalDur - 0.8) {
          const remain = Math.max(0, totalDur - t) / 0.8;
          songGain.gain.setTargetAtTime(0.85 * remain, mixCtx.currentTime, 0.06);
        }

        // Soft floating hearts in background
        ctx.save();
        for (const fh of floatHearts) {
          const fy = ((fh.y - ht * fh.sp) % (height + 80) + (height + 80)) % (height + 80) - 40;
          const fx = fh.x + Math.sin(ht * 1.4 + fh.ph) * 20;
          ctx.globalAlpha = 0.22;
          ctx.fillStyle = '#ff99b8';
          ctx.font = `${fh.sz}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('♥', fx, fy);
        }
        ctx.restore();

        // Draw every Polaroid flying into its heart coordinate at a smooth, EVEN, constant pace!
        for (let i = 0; i < heartItems.length; i++) {
          const item = heartItems[i];
          const p = Math.max(0, Math.min(1, (ht - item.delay) / 0.48));
          if (p <= 0) continue;
          const ease = p; // Constant even speed (no fast-start/slow-end distortion)
          const x = width / 2 + (item.tx - width / 2) * ease;
          const y = height / 2 + (item.ty - height / 2) * ease;
          const sc = 0.25 + 0.75 * ease;

          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(item.rot * p);
          ctx.scale(sc, sc);
          ctx.fillStyle = '#fdf9ef';
          ctx.strokeStyle = '#241d2e';
          ctx.lineWidth = 3;
          ctx.fillRect(-tileSize / 2, -tileH / 2, tileSize, tileH);
          ctx.strokeRect(-tileSize / 2, -tileH / 2, tileSize, tileH);
          if (item.thumb) {
            const pad = 5;
            const imgSz = tileSize - pad * 2;
            drawImageCover(ctx, item.thumb, -imgSz / 2, -tileH / 2 + pad, imgSz, imgSz);
          }
          ctx.restore();
        }

        // Center romantic message inside the heart!
        const msgStart = 1.15;
        if (ht >= msgStart) {
          const mp = Math.min(1, (ht - msgStart) / 0.55);
          const mEase = 1 - Math.pow(1 - mp, 3);
          const pulse = 1 + Math.sin((ht - msgStart) * 3.5) * 0.03;

          ctx.save();
          ctx.globalAlpha = mEase;
          ctx.translate(width / 2, height / 2 + 12);
          ctx.scale((0.78 + mEase * 0.22) * pulse, (0.78 + mEase * 0.22) * pulse);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          const msgFont = heartCount > 44 ? 32 : 38;
          ctx.font = `700 ${msgFont}px "Mali", "Fredoka", sans-serif`;
          ctx.lineWidth = 7;
          ctx.strokeStyle = '#1b1428';

          ctx.strokeText('Seni çook', 0, -28);
          ctx.fillStyle = '#ffffff';
          ctx.fillText('Seni çook', 0, -28);

          ctx.strokeText('seviyorum', 0, 18);
          ctx.fillStyle = '#ffe588';
          ctx.fillText('seviyorum', 0, 18);

          ctx.font = `${msgFont + 6}px sans-serif`;
          ctx.fillStyle = '#ff85ad';
          ctx.fillText('♥', 0, 68);
          ctx.restore();
        }
      }

      if (onProgress) {
        const recPct = 18 + Math.round((t / totalDur) * 81);
        onProgress(Math.min(99, recPct), 'KAYDEDİLİYOR...');
      }
      if (t >= totalDur) {
        stopActiveVideo();
        pauseSong();
        recorder.stop();
        resolveLoop();
      } else {
        setTimeout(tick, Math.round(1000 / fps));
      }
    }
    tick();
  });

  let finalBlob = await done;
  let finalFormat = isNativeMp4 ? 'mp4' : 'webm';
  stopActiveVideo();
  try { activeVidEl.remove(); } catch { /* ignore */ }
  if (songFallbackEl) {
    try { songFallbackEl.pause(); songFallbackEl.src = ''; } catch { /* ignore */ }
  }
  if (mixCtx) {
    try { await mixCtx.close(); } catch { /* ignore */ }
  }
  cleanupBlobUrls();

  // If browser recorded WebM, try server-side FFmpeg conversion to MP4 (when available)
  if (!isNativeMp4) {
    try {
      const mp4Blob = await convertWebmToMp4OnServer(finalBlob);
      if (mp4Blob && mp4Blob.size > 0) {
        finalBlob = mp4Blob;
        finalFormat = 'mp4';
      } else {
        console.warn('Native MP4 unsupported and FFmpeg unavailable; downloading WebM fallback.');
      }
    } catch { /* keep WebM fallback */ }
  }

  if (onProgress) onProgress(100);
  const url = URL.createObjectURL(finalBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `yilimiz-${config.meta.year}.${finalFormat}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 6000);
  return { ok: true, format: finalFormat };
}
