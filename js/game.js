// Core interactive game engine matching the exact recorded flow
import {
  TR_MONTHS,
  TR_MONTHS_UPPER,
  TR_MONTHS_SHORT,
  MONTH_DAYS_2026,
  formatTrDate,
  getMonthShortDate,
  getFirstWeekdayMonday,
  getMonthName,
  getMonthUpper,
  getMonthShort
} from './data.js';
import {
  saveSeenSet,
  saveAnsweredTrivia,
  getMediaUrl,
  getMediaThumbUrl,
  getPrebuiltRecapInfo,
  FALLBACK_RECAP_URL
} from './storage.js';
import {
  drawGiftBox,
  drawScenePlaceholder,
  renderCoupleBadge,
  preloadCharacterSprites
} from './sprites.js';
import { WORLD_W, buildWorldLayout, getPathY, renderWorld } from './world.js';
import { audio } from './audio.js';
import { exportRecapVideo } from './videoExport.js';

export class YilimizGame {
  constructor(config, seenSet, answeredTrivia, onOpenAdmin) {
    this.config = config;
    this.seenSet = seenSet;
    this.answeredTrivia = answeredTrivia;
    this.onOpenAdmin = onOpenAdmin;

    this.world = buildWorldLayout();
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.stageEl = document.getElementById('stage');

    this.mode = 'gift'; // gift | title | play | finale
    this.viewW = 1280;
    this.viewH = 720;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);

    this.coupleX = this.world.startX;
    this.coupleY = this.world.startY;
    this.targetX = this.world.startX;
    this.facing = 1;
    this.isWalking = false;
    this.walkPhase = 0;
    this.stepSoundTimer = 0;
    this.pathDots = [];
    this.keys = { left: false, right: false };

    this.camX = this.world.startX + 180;
    this.camY = this.world.startY - 12;
    this.zoom = 1.15;
    this.portrait = false;
    this.frame = 0;
    this.lastTs = 0;
    this.time = 0;

    this.speechText = this.config.meta.startSpeech;
    this.speechSpeaker = 'both';
    this.speechTimer = 0;
    this.speechIsAuto = false;
    this.triggeredBubbles = new Set();
    this.activeStationIdx = -1;
    this.atFinalGift = false;
    this.openCalendarMonth = -1;
    this.openPolaroidMem = null;
    this.pendingWalkTarget = null;
    this.pendingTrivia = null;
    this.teleportBeam = null;
    this.teleportSeq = null;
    this.coupleAlpha = 1;
    this.coupleScaleX = 1;
    this.coupleScaleY = 1;
    this.particles = [];
    this.rockets = [];
    this.p1HeadClicks = 0;
    this.p1ClickTimer = null;
    this.screenShake = 0;
    this.blastFlash = 0;
    this.currentAudioMonth = -1;
    this.currentTrackKey = '';
    this.lastAudioSyncTime = 0;
    this.lastAtChest = -1;
    this.lastAtFinal = false;

    // Calendar walking couple state
    this.calCurrentDay = 1;
    this.calWalkerEl = null;
    this.calWalkerCanvas = null;
    this.calWalkRaf = null;
    this.calWalking = false;
    this.calWalkFacing = 1;

    this.thumbImages = new Map();
    this.completedMonths = new Set();
    this.recomputeCompletedMonths();

    // Finale state
    this.finalePhase = 0;
    this.finaleTimer = null;
    this.tourMode = false;
    this.activeTourIdx = -1;
    this.tourX = this.world.startX;
    this.typeTimer = null;
    this.fireworks = [];
    this.fwRunning = false;

    this.bindDOM();
    this.initStars('gift-stars', { snow: true });
    this.initStars('finale-stars', { snow: false });
    this.drawGiftStatic(0);
    this.applyConfigToUI();
    this.resize();
    this.preloadThumbnails();
    preloadCharacterSprites(this.config.characters);

    window.addEventListener('resize', () => this.resize());
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.onKeyUp(e));

    this.lastTs = performance.now();
    requestAnimationFrame((ts) => this.loop(ts));
  }

  async refreshConfig(newConfig) {
    this.config = newConfig;
    this.triggeredBubbles.clear();
    await preloadCharacterSprites(this.config.characters);
    this.recomputeCompletedMonths();
    this.applyConfigToUI();
    await this.preloadThumbnails();
    if (this.config.meta.musicUrlId) {
      const mUrl = await getMediaUrl(this.config.meta.musicUrlId);
      audio.setCustomMusic(mUrl);
    } else {
      audio.setCustomMusic(null);
    }
    audio.setDisableDefaultBgm(Boolean(this.config.meta.disableDefaultBgm));
    this.currentTrackKey = '__dirty__';
    this.syncMonthAudio(this.getCurrentMonthIndex());
    if (this.mode !== 'gift') audio.syncMusicState();
    if (this.openCalendarMonth >= 0) {
      this.renderCalendarGrid(this.openCalendarMonth);
    }
    this.updateAudioUI?.();
  }

  getExportSettings() {
    return {
      volume: audio.volume,
      muted: audio.muted,
      portrait: this.portrait,
      seenIds: [...this.seenSet],
      answeredTriviaIds: [...this.answeredTrivia]
    };
  }

  applyRestoredSettings(settings) {
    if (!settings || typeof settings !== 'object') return;
    if (typeof settings.volume === 'number' && Number.isFinite(settings.volume)) {
      audio.setVolume(settings.volume);
    }
    if (typeof settings.muted === 'boolean') {
      audio.setMuted(settings.muted);
    }
    if (typeof settings.portrait === 'boolean') {
      this.portrait = settings.portrait;
      this.stageEl.classList.toggle('portrait', this.portrait);
      const orientBtn = document.getElementById('btn-orientation');
      if (orientBtn) orientBtn.textContent = this.portrait ? 'YATAY' : 'DİKEY';
      setTimeout(() => this.resize(), 180);
    }
    if (Array.isArray(settings.seenIds)) {
      this.seenSet.clear();
      settings.seenIds.forEach(id => this.seenSet.add(id));
      saveSeenSet(this.seenSet);
    }
    if (Array.isArray(settings.answeredTriviaIds)) {
      this.answeredTrivia.clear();
      settings.answeredTriviaIds.forEach(id => this.answeredTrivia.add(id));
      saveAnsweredTrivia(this.answeredTrivia);
    }
    this.recomputeCompletedMonths();
    this.updateAudioUI?.();
    this.updateNavHUD();
  }

  getCurrentMonthIndex() {
    if (this.openCalendarMonth >= 0) return this.openCalendarMonth;
    if (this.mode === 'finale' && this.tourMode && this.activeTourIdx >= 0) return this.activeTourIdx;
    let bestIdx = 0;
    let bestD = Infinity;
    for (const st of this.world.stations) {
      const d = Math.abs(this.coupleX - st.x);
      if (d < bestD) { bestD = d; bestIdx = st.index; }
    }
    return bestIdx;
  }

  async syncMonthAudio(monthIdx) {
    const tracks = Array.isArray(this.config.audioTracks) ? this.config.audioTracks : [];
    const matched = tracks.find(t => {
      if (!t || t.enabled === false || !t.mediaId) return false;
      const a = Math.min(Number(t.startMonth) || 0, Number(t.endMonth) || 0);
      const b = Math.max(Number(t.startMonth) || 0, Number(t.endMonth) || 0);
      return monthIdx >= a && monthIdx <= b;
    });
    const nextKey = matched ? `${matched.id}:${matched.mediaId}` : '';
    if (nextKey === this.currentTrackKey) return;
    this.currentTrackKey = nextKey;

    if (matched) {
      const url = await getMediaUrl(matched.mediaId);
      if (this.currentTrackKey === nextKey && url) {
        audio.setMonthTrack(matched.id, url);
        return;
      }
    }
    audio.setMonthTrack(null, null);
  }

  async preloadThumbnails() {
    const nextMap = new Map();
    for (const m of this.config.months) {
      const mems = Array.isArray(m.memories) ? m.memories : [];
      let loadedThumb = null;

      // 0) Special month with poem (either month-level poem OR a poem memory): show poem card on map & tour!
      const poemMem = mems.find(mem => mem.type === 'poem' && mem.poem && mem.poem.trim());
      const monthPoemText = (m.isSpecial && m.poem && m.poem.trim()) ? m.poem.trim() : (poemMem ? poemMem.poem.trim() : '');
      if (monthPoemText) {
        const pc = document.createElement('canvas');
        pc.width = 180;
        pc.height = 180;
        const cx = pc.getContext('2d');
        const g = cx.createLinearGradient(0, 0, 0, 180);
        g.addColorStop(0, '#fffdf4');
        g.addColorStop(1, '#fff0c2');
        cx.fillStyle = g;
        cx.fillRect(0, 0, 180, 180);
        cx.strokeStyle = '#196b3f';
        cx.lineWidth = 8;
        cx.strokeRect(4, 4, 172, 172);
        cx.strokeStyle = '#d4a33b';
        cx.lineWidth = 3;
        cx.strokeRect(10, 10, 160, 160);
        cx.fillStyle = '#196b3f';
        cx.fillRect(16, 16, 148, 22);
        cx.fillStyle = '#fff5cc';
        cx.font = 'bold 11px "Press Start 2P", monospace';
        cx.textAlign = 'center';
        const title = getMonthName(this.config, m.index).slice(0, 10);
        cx.fillText(`★ ${title} ★`, 90, 31);
        cx.fillStyle = '#3b2c2e';
        cx.font = 'italic 12px Georgia, serif';
        const rawLines = monthPoemText.split(/\r?\n/).filter(Boolean);
        rawLines.slice(0, 6).forEach((ln, idx) => {
          const clipped = ln.length > 22 ? `${ln.slice(0, 21)}…` : ln;
          cx.fillText(clipped, 90, 62 + idx * 18);
        });
        nextMap.set(m.index, pc);
        continue;
      }

      // 1) Prefer tiny pre-generated 220x220 thumbnail (fast on mobile & live sites!), then real photo
      const photos = mems.filter(mem => mem.mediaId && mem.type !== 'video');
      for (const photo of photos) {
        const thumbUrl = await getMediaThumbUrl(photo.mediaId);
        const url = thumbUrl || await getMediaUrl(photo.mediaId);
        if (!url) continue;
        const img = new Image();
        img.src = url;
        const ok = await new Promise(res => {
          const to = setTimeout(() => res(false), 4000);
          img.onload = () => { clearTimeout(to); res(img.naturalWidth > 0); };
          img.onerror = () => { clearTimeout(to); res(false); };
        });
        if (ok) {
          loadedThumb = img;
          break;
        }
      }

      // 2) If month has only uploaded videos, prefer pre-generated thumbnail; otherwise capture a frame
      if (!loadedThumb) {
        const videos = mems.filter(mem => mem.mediaId && mem.type === 'video');
        for (const vm of videos) {
          const thumbUrl = await getMediaThumbUrl(vm.mediaId);
          if (thumbUrl) {
            const img = new Image();
            img.src = thumbUrl;
            const ok = await new Promise(res => {
              const to = setTimeout(() => res(false), 3000);
              img.onload = () => { clearTimeout(to); res(img.naturalWidth > 0); };
              img.onerror = () => { clearTimeout(to); res(false); };
            });
            if (ok) { loadedThumb = img; break; }
          }
          const url = await getMediaUrl(vm.mediaId);
          if (!url) continue;
          const v = document.createElement('video');
          v.src = url;
          v.muted = true;
          v.playsInline = true;
          v.preload = 'auto';
          const ok = await new Promise(res => {
            const to = setTimeout(() => res(false), 4000);
            const done = () => { clearTimeout(to); res(v.videoWidth > 0 && v.videoHeight > 0); };
            v.addEventListener('loadeddata', done, { once: true });
            v.addEventListener('error', () => { clearTimeout(to); res(false); }, { once: true });
            try { v.load(); } catch { clearTimeout(to); res(false); }
          });
          if (ok) {
            try {
              const snap = document.createElement('canvas');
              snap.width = 160;
              snap.height = 160;
              const sctx = snap.getContext('2d');
              const iw = v.videoWidth, ih = v.videoHeight;
              const side = Math.min(iw, ih);
              sctx.drawImage(v, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, 160, 160);
              loadedThumb = snap;
              break;
            } catch { /* try next */ }
          }
        }
      }

      // 3) Fallback to seasonal pixel placeholder if no real media exists in this month
      if (!loadedThumb) {
        const c = document.createElement('canvas');
        c.width = 160;
        c.height = 160;
        drawScenePlaceholder(c, mems[0]?.scene || m.season, this.config.characters[0], this.config.characters[1]);
        loadedThumb = c;
      }

      nextMap.set(m.index, loadedThumb);
    }
    this.thumbImages = nextMap;
  }

  recomputeCompletedMonths() {
    this.completedMonths.clear();
    for (const m of this.config.months) {
      if (m.memories.length > 0 && m.memories.every(mem => this.seenSet.has(mem.id))) {
        this.completedMonths.add(m.index);
      }
    }
    this.updateMonthsDropdown();
  }

  getTotalMemories() {
    return this.config.months.reduce((sum, m) => sum + m.memories.length, 0);
  }

  applyConfigToUI() {
    const { meta, characters } = this.config;
    const p1 = characters[0]?.name || 'Emir';
    const p2 = characters[1]?.name || 'Elif';

    // Gift screen
    const toEl = document.getElementById('gift-tag-to');
    toEl.innerHTML = '';
    (meta.giftTo || '').split('\n').forEach((ln, i) => {
      if (i > 0) toEl.appendChild(document.createElement('br'));
      toEl.appendChild(document.createTextNode(ln));
    });
    document.getElementById('gift-tag-from').textContent = meta.giftFrom || '';
    document.getElementById('gift-hint').textContent = meta.giftHint || 'hediyeye dokun';

    // Title screen
    document.getElementById('title-p1').textContent = p2.toLocaleUpperCase('tr-TR');
    document.getElementById('title-p2').textContent = p1.toLocaleUpperCase('tr-TR');
    document.getElementById('title-sub').textContent = meta.titleSub || `bizim ${meta.year} yılımızın oyunu`;
    document.getElementById('title-footer').textContent = `${this.getTotalMemories()} anı yüklendi · 12 bölüm`;

    // HUD
    document.getElementById('hud-couple').textContent = `${p2} ♥ ${p1}`;
    this.updateMonthsDropdown();

    // Finale labels
    document.getElementById('finale-tour-title').textContent = meta.tourTitle || `Bütün ${meta.year} yılımız — tek haritada`;
    document.getElementById('heart-year').textContent = String(meta.year);
    document.getElementById('end-kicker').textContent = meta.endKicker || 'DEVAMI GELECEK...';
    document.getElementById('end-year').textContent = String(meta.nextYear || meta.year + 1);
  }

  bindDOM() {
    // Gift screen
    const giftTrigger = document.getElementById('gift-trigger');
    giftTrigger.addEventListener('click', () => this.openGiftIntro());
    giftTrigger.addEventListener('pointerenter', () => {
      if (this.mode === 'gift') audio.playGiftShake();
    });
    giftTrigger.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') this.openGiftIntro();
    });

    // Global gentle UI hover ticks
    document.addEventListener('pointerenter', (e) => {
      const target = e.target;
      if (target && target.matches && target.matches('.px-btn, .month-chip, .trivia-opt')) {
        audio.playHover();
      }
    }, true);

    // Title screen
    document.getElementById('btn-start').addEventListener('click', () => this.startGame());

    // HUD buttons
    document.getElementById('btn-months').addEventListener('click', (e) => {
      e.stopPropagation();
      const dd = document.getElementById('months-dropdown');
      const willOpen = dd.classList.contains('hidden');
      audio.playMenuToggle(willOpen);
      dd.classList.toggle('hidden');
      document.getElementById('hud-months-arrow').textContent = dd.classList.contains('hidden') ? '▾' : '▴';
    });

    document.addEventListener('click', (e) => {
      const wrap = document.querySelector('.hud-months-wrap');
      if (wrap && !wrap.contains(e.target)) {
        document.getElementById('months-dropdown').classList.add('hidden');
        document.getElementById('hud-months-arrow').textContent = '▾';
      }
    });

    document.getElementById('btn-orientation').addEventListener('click', () => {
      this.portrait = !this.portrait;
      audio.playToggle(this.portrait);
      this.stageEl.classList.toggle('portrait', this.portrait);
      document.getElementById('btn-orientation').textContent = this.portrait ? 'YATAY' : 'DİKEY';
      setTimeout(() => this.resize(), 260);
    });

    const fsBtn = document.getElementById('btn-fullscreen');
    const fsIcon = fsBtn.querySelector('.ico-fs');
    const appRoot = document.getElementById('app');
    const iosFsModal = document.getElementById('modal-ios-fs');
    const iosFsContinue = document.getElementById('btn-ios-fs-continue');
    const iosFsClose = document.getElementById('btn-ios-fs-close');

    const isIPhone = /iPhone|iPod/.test(navigator.userAgent);
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || Boolean(window.navigator.standalone);
    const fsApiSupported = Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
    const getNativeFsEl = () => document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement || null;
    const syncFsIcon = () => {
      const active = Boolean(getNativeFsEl()) || appRoot.classList.contains('ios-fullscreen');
      if (fsIcon) fsIcon.textContent = active ? '⤡' : '⤢';
      fsBtn.title = active ? 'Tam ekrandan çık' : 'Tam ekran';
    };
    document.addEventListener('fullscreenchange', () => { syncFsIcon(); setTimeout(() => this.resize(), 120); });
    document.addEventListener('webkitfullscreenchange', () => { syncFsIcon(); setTimeout(() => this.resize(), 120); });

    if (iosFsContinue) {
      iosFsContinue.addEventListener('click', () => {
        audio.playClick();
        iosFsModal?.classList.add('hidden');
        this.toggleIosFullscreen(appRoot, true);
        syncFsIcon();
      });
    }
    if (iosFsClose) {
      iosFsClose.addEventListener('click', () => {
        audio.playClick();
        iosFsModal?.classList.add('hidden');
      });
    }

    fsBtn.addEventListener('click', () => {
      audio.playClick();
      const fsEl = getNativeFsEl();
      if (fsEl) {
        const exit = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
        exit?.call(document)?.catch?.(() => {});
        return;
      }
      if (appRoot.classList.contains('ios-fullscreen')) {
        this.toggleIosFullscreen(appRoot, true);
        syncFsIcon();
        return;
      }

      const target = document.documentElement || this.stageEl;
      const reqFs = target.requestFullscreen || target.webkitRequestFullscreen || target.msRequestFullscreen ||
        this.stageEl.requestFullscreen || this.stageEl.webkitRequestFullscreen;

      // On iPhone Safari (non-standalone), Apple disables JS Fullscreen API — show clear 3-step guide!
      if ((isIPhone || (isIOS && !fsApiSupported)) && !isStandalone) {
        iosFsModal?.classList.remove('hidden');
        return;
      }

      if (reqFs) {
        try {
          const p = reqFs.call(target);
          if (p && typeof p.then === 'function') {
            p.then(() => { syncFsIcon(); setTimeout(() => this.resize(), 150); }).catch(() => {
              this.toggleIosFullscreen(appRoot, isStandalone);
              syncFsIcon();
            });
          } else {
            syncFsIcon();
            setTimeout(() => this.resize(), 150);
          }
          return;
        } catch { /* fall through */ }
      }

      this.toggleIosFullscreen(appRoot, isStandalone);
      syncFsIcon();
    });

    const audioBtn = document.getElementById('btn-audio');
    const audioPop = document.getElementById('audio-popover');
    const volSlider = document.getElementById('audio-vol-slider');
    const volVal = document.getElementById('audio-vol-val');
    const muteBtn = document.getElementById('btn-audio-mute');
    const icoAudio = document.getElementById('ico-audio');

    const updateAudioUI = () => {
      const pct = Math.round(audio.volume * 100);
      if (volSlider) volSlider.value = String(audio.muted ? 0 : pct);
      if (volVal) volVal.textContent = audio.muted ? '0%' : `${pct}%`;
      if (icoAudio) {
        if (audio.muted || pct === 0) icoAudio.textContent = '🔇';
        else if (pct < 45) icoAudio.textContent = '🔉';
        else icoAudio.textContent = '🔊';
      }
      if (muteBtn) {
        muteBtn.textContent = (audio.muted || pct === 0) ? '🔊 Sesi Aç' : '🔇 Sessize Al';
      }
      const polVid = document.getElementById('pol-video');
      if (polVid) polVid.volume = audio.muted ? 0 : audio.volume;
    };
    this.updateAudioUI = updateAudioUI;
    updateAudioUI();

    audioBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.ensure();
      const willOpen = audioPop.classList.contains('hidden');
      audioPop.classList.toggle('hidden');
      audio.playMenuToggle(willOpen);
      updateAudioUI();
    });

    if (volSlider) {
      volSlider.addEventListener('input', () => {
        const val = Number(volSlider.value) / 100;
        audio.setVolume(val);
        if (val > 0 && audio.muted) audio.setMuted(false);
        if (val === 0) audio.setMuted(true);
        else audio.syncMusicState();
        updateAudioUI();
      });
    }

    if (muteBtn) {
      muteBtn.addEventListener('click', () => {
        audio.toggleMute();
        updateAudioUI();
      });
    }

    document.addEventListener('click', (e) => {
      const aw = document.querySelector('.audio-wrap');
      if (aw && !aw.contains(e.target)) {
        audioPop.classList.add('hidden');
      }
    });

    // Secret Admin gear toggle: click top-left couple badge 6 times to SHOW, 6 more times to HIDE
    const coupleBadge = document.getElementById('hud-couple');
    const adminBtn = document.getElementById('btn-admin');
    const ADMIN_KEY = 'yilimiz_admin_unlocked_v1';
    const setAdminVisible = (visible) => {
      if (!adminBtn) return;
      adminBtn.classList.toggle('hidden', !visible);
      try {
        if (visible) localStorage.setItem(ADMIN_KEY, '1');
        else localStorage.removeItem(ADMIN_KEY);
      } catch { /* ignore */ }
    };

    try {
      setAdminVisible(localStorage.getItem(ADMIN_KEY) === '1');
    } catch {
      setAdminVisible(false);
    }

    if (adminBtn) {
      adminBtn.addEventListener('click', () => {
        audio.playClick();
        this.onOpenAdmin();
      });
    }

    let secretClicks = 0;
    let secretResetTimer = null;
    coupleBadge.addEventListener('click', () => {
      secretClicks++;
      if (secretResetTimer) clearTimeout(secretResetTimer);
      secretResetTimer = setTimeout(() => { secretClicks = 0; }, 2500);
      if (secretClicks >= 6) {
        secretClicks = 0;
        clearTimeout(secretResetTimer);
        const nowVisible = adminBtn ? adminBtn.classList.contains('hidden') : false;
        setAdminVisible(nowVisible);
        audio.playToggle(nowVisible);
      }
    });

    // Bottom navigation
    document.getElementById('btn-prev-month').addEventListener('click', () => this.stepStation(-1));
    document.getElementById('btn-next-month').addEventListener('click', () => this.stepStation(1));
    document.getElementById('btn-action').addEventListener('click', () => this.triggerStationAction());

    // Canvas click to walk
    this.canvas.addEventListener('pointerdown', (e) => this.onCanvasClick(e));

    // Calendar modal
    document.getElementById('btn-cal-close').addEventListener('click', () => this.closeCalendar());
    document.getElementById('btn-cal-map').addEventListener('click', () => this.closeCalendar());

    // Polaroid modal
    document.getElementById('btn-pol-close').addEventListener('click', () => this.closePolaroid());
    document.getElementById('btn-pol-prev').addEventListener('click', () => this.stepPolaroid(-1));
    document.getElementById('btn-pol-next').addEventListener('click', () => this.stepPolaroid(1));
    document.getElementById('btn-pol-expand').addEventListener('click', () => {
      audio.playClick();
      document.getElementById('pol-card').classList.toggle('expanded');
    });
    document.getElementById('modal-polaroid').addEventListener('click', (e) => {
      if (e.target.id === 'modal-polaroid') this.closePolaroid();
    });

    // Video controls in Polaroid
    document.getElementById('btn-vid-play').addEventListener('click', () => {
      const v = document.getElementById('pol-video');
      if (v.paused) {
        v.play().catch(() => {});
        document.getElementById('btn-vid-play').textContent = '⏸';
        audio.setVideoDucking(!v.muted);
      } else {
        v.pause();
        document.getElementById('btn-vid-play').textContent = '▶';
        audio.setVideoDucking(false);
      }
    });
    document.getElementById('btn-vid-mute').addEventListener('click', () => {
      const v = document.getElementById('pol-video');
      v.muted = !v.muted;
      v.volume = audio.muted ? 0 : audio.volume;
      document.getElementById('btn-vid-mute').textContent = v.muted ? '🔇' : '🔊';
      audio.setVideoDucking(!v.muted && !v.paused);
    });

    // Trivia continue
    document.getElementById('btn-trivia-continue').addEventListener('click', () => this.finishTrivia());

    // Finale controls
    document.getElementById('btn-finale-next').addEventListener('click', () => this.advanceFinale());
    document.getElementById('btn-replay').addEventListener('click', () => this.replayYear());
    document.getElementById('btn-save-video').addEventListener('click', () => this.handleSaveVideo());
  }

  resize() {
    const rect = this.stageEl.getBoundingClientRect();
    this.viewW = Math.max(300, Math.round(rect.width));
    this.viewH = Math.max(300, Math.round(rect.height));
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Responsive zoom so the world fills nicely in both desktop & portrait mode
    const baseZoom = Math.min(this.viewW / 920, this.viewH / 560);
    this.zoom = this.portrait ? Math.max(0.88, Math.min(1.05, this.viewH / 640)) : Math.max(0.95, Math.min(1.38, baseZoom));

    if (this.openCalendarMonth >= 0 && !this.calWalking) {
      this.positionCalWalkerAtDay(this.calCurrentDay, false, 0);
    }

    const fs = document.getElementById('finale-stars');
    if (fs) { fs.width = this.viewW; fs.height = this.viewH; }
    const gs = document.getElementById('gift-stars');
    if (gs) { gs.width = this.viewW; gs.height = this.viewH; }
    const fw = document.getElementById('fireworks-canvas');
    if (fw) { fw.width = this.viewW; fw.height = this.viewH; }
  }

  initStars(canvasId, opts = {}) {
    const { snow = false } = opts;
    const c = document.getElementById(canvasId);
    if (!c) return;
    const ctx = c.getContext('2d');
    const stars = Array.from({ length: 190 }, () => ({
      x: Math.random(),
      y: Math.random(),
      sz: Math.random() < 0.25 ? 3 : 2,
      ph: Math.random() * Math.PI * 2,
      sp: 1.4 + Math.random() * 2.2
    }));

    // Cozy layered pixel snowfall for the opening gift screen
    const flakes = snow ? Array.from({ length: 95 }, () => {
      const layer = Math.random(); // 0 = far/small/slow, 1 = near/big/bright
      return {
        x: Math.random(),
        y: Math.random(),
        sz: layer < 0.45 ? 2 : (layer < 0.8 ? 3 : 4),
        sp: 0.032 + layer * 0.068,
        swayAmp: 0.008 + Math.random() * 0.018,
        swayFreq: 0.55 + Math.random() * 0.85,
        ph: Math.random() * Math.PI * 2,
        alpha: 0.42 + layer * 0.52
      };
    }) : [];

    let lastTs = performance.now();
    const draw = (ts) => {
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) * 0.001));
      lastTs = ts;
      const w = c.width || window.innerWidth;
      const h = c.height || window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      const t = ts * 0.001;

      for (const s of stars) {
        const a = 0.25 + (Math.sin(t * s.sp + s.ph) * 0.5 + 0.5) * 0.72;
        ctx.fillStyle = `rgba(255, 250, 255, ${a})`;
        ctx.fillRect(Math.round(s.x * w), Math.round(s.y * h), s.sz, s.sz);
      }

      if (flakes.length > 0) {
        for (const f of flakes) {
          f.y += f.sp * dt;
          if (f.y > 1.03) {
            f.y = -0.03;
            f.x = Math.random();
          }
          const fx = ((f.x + Math.sin(t * f.swayFreq + f.ph) * f.swayAmp) % 1 + 1) % 1;
          const px = Math.round(fx * w);
          const py = Math.round(f.y * h);
          ctx.fillStyle = `rgba(244, 248, 255, ${f.alpha})`;
          ctx.fillRect(px, py, f.sz, f.sz);
          // Tiny cross glint on largest foreground snowflakes
          if (f.sz >= 4) {
            ctx.fillStyle = `rgba(255, 255, 255, ${f.alpha * 0.5})`;
            ctx.fillRect(px - 2, py + 1, 2, 2);
            ctx.fillRect(px + f.sz, py + 1, 2, 2);
          }
        }
      }

      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }

  drawGiftStatic(openProgress) {
    const c = document.getElementById('gift-canvas');
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    drawGiftBox(ctx, c.width / 2, c.height / 2 + 12, 5.2, openProgress);
  }

  openGiftIntro() {
    if (this.mode !== 'gift') return;
    const wrap = document.getElementById('gift-trigger');
    if (wrap.classList.contains('opening')) return;
    wrap.classList.add('opening');
    document.getElementById('gift-hint').style.opacity = '0';

    audio.ensure();
    audio.playGiftOpen();
    if (this.config.meta.musicEnabled !== false) {
      this.currentTrackKey = '__dirty__';
      this.syncMonthAudio(0);
      audio.syncMusicState();
      audio.startAmbience();
    }

    const start = performance.now();
    const anim = (ts) => {
      const p = Math.min(1, (ts - start) / 680);
      const eased = 1 - Math.pow(1 - p, 3);
      this.drawGiftStatic(eased);
      if (p < 1) {
        requestAnimationFrame(anim);
      }
    };
    requestAnimationFrame(anim);

    setTimeout(() => {
      document.getElementById('screen-gift').classList.remove('active');
      document.getElementById('screen-title').classList.add('active');
      this.mode = 'title';
    }, 1050);
  }

  startGame() {
    audio.ensure();
    audio.playStart();
    this.currentAudioMonth = 0;
    this.syncMonthAudio(0);
    audio.syncMusicState();
    audio.startAmbience();
    document.getElementById('screen-title').classList.remove('active');
    document.getElementById('hud').classList.remove('hidden');
    this.mode = 'play';
    this.speechText = this.config.meta.startSpeech;
    this.speechTimer = 6.5;
    setTimeout(() => audio.playBubble(), 260);
    this.updateNavHUD();
  }

  onKeyDown(e) {
    if (document.getElementById('admin-overlay').classList.contains('hidden') === false) return;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = true;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = true;
    if (e.key === 'Escape') {
      if (this.openPolaroidMem) this.closePolaroid();
      else if (this.openCalendarMonth >= 0) this.closeCalendar();
      return;
    }
    if (this.openPolaroidMem && this.openPolaroidMem.mode === 'sequential' && this.openPolaroidMem.items.length > 1) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); this.stepPolaroid(-1); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); this.stepPolaroid(1); return; }
    }
    if ((e.key === 'Enter' || e.key === ' ') && this.mode === 'play' && this.openCalendarMonth < 0 && !this.pendingTrivia) {
      if (this.activeStationIdx >= 0 || this.atFinalGift) {
        e.preventDefault();
        this.triggerStationAction();
      }
    }
  }

  onKeyUp(e) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = false;
  }

  onCanvasClick(e) {
    if (this.mode !== 'play' || this.teleportSeq) return;
    if (this.openCalendarMonth >= 0 || this.openPolaroidMem || this.pendingTrivia) return;
    audio.ensure();
    const rect = this.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const wx = (sx - this.viewW / 2) / this.zoom + this.camX;
    const wy = (sy - this.viewH / 2) / this.zoom + this.camY;
    const clampedX = Math.max(180, Math.min(this.world.finalX - 24, wx));

    // Fun harmless Easter egg: clicking the gift-giver (male / 1st character) head 4 times launches a rocket!
    const p1Pos = this.getCharacterWorldPos(0);
    if (
      this.coupleAlpha > 0.5 &&
      Math.abs(wx - p1Pos.x) <= 22 &&
      wy >= p1Pos.y - 68 &&
      wy <= p1Pos.y - 18
    ) {
      this.p1HeadClicks++;
      if (this.p1ClickTimer) clearTimeout(this.p1ClickTimer);
      this.p1ClickTimer = setTimeout(() => { this.p1HeadClicks = 0; }, 2200);
      // Tiny subtle tap sparkle so the user knows the click registered
      this.spawnSparkleBurst(p1Pos.x, p1Pos.y - 46, ['#ffe27a', '#ff9eb5'], 5);
      audio.playTick(540 + this.p1HeadClicks * 90);
      if (this.p1HeadClicks >= 4) {
        this.p1HeadClicks = 0;
        clearTimeout(this.p1ClickTimer);
        this.p1ClickTimer = null;
        this.launchRocketAtP1();
      }
      return;
    }

    // Only open final gift when clicking directly ON the gift box sprite while nearby
    if (
      Math.abs(wx - this.world.finalX) <= 42 &&
      wy >= this.world.finalY - 72 &&
      wy <= this.world.finalY + 14 &&
      Math.abs(this.coupleX - this.world.finalX) < 120
    ) {
      this.openFinalSequence();
      return;
    }

    // Only open a month when clicking directly ON its chest sprite while nearby
    // Clicking empty space around the chest only walks there (never opens the month)
    for (const st of this.world.stations) {
      if (
        Math.abs(wx - st.x) <= 32 &&
        wy >= st.chestY - 38 &&
        wy <= st.chestY + 20 &&
        Math.abs(this.coupleX - st.x) < 76
      ) {
        this.openMonthChapter(st.index);
        return;
      }
    }

    this.walkTo(clampedX);
  }

  getCharacterWorldPos(charIdx = 0) {
    const gap = 25;
    if (charIdx === 0) {
      return this.facing >= 0
        ? { x: this.coupleX - this.facing * gap, y: this.coupleY - 2 }
        : { x: this.coupleX + this.facing * (gap * 0.65), y: this.coupleY + 3 };
    }
    return this.facing >= 0
      ? { x: this.coupleX + this.facing * (gap * 0.65), y: this.coupleY + 3 }
      : { x: this.coupleX - this.facing * gap, y: this.coupleY - 2 };
  }

  launchRocketAtP1() {
    const p1 = this.getCharacterWorldPos(0);
    const tx = p1.x;
    const ty = p1.y - 36;
    const fromRight = this.facing >= 0 ? Math.random() < 0.72 : Math.random() < 0.28;
    const startX = tx + (fromRight ? 340 : -340);
    const startY = ty - 260;
    const dur = 0.68;
    this.rockets.push({
      x: startX,
      y: startY,
      tx,
      ty,
      vx: (tx - startX) / dur,
      vy: (ty - startY) / dur,
      life: dur,
      trailTick: 0,
      seed: Math.random() * 10
    });
    audio.playRocketWhoosh();
  }

  triggerRocketExplosion(x, y) {
    audio.playRocketBoom();
    this.screenShake = 1.0;
    this.blastFlash = 0.85;

    // Bright pixel fireball core & flying flame sparks
    const flameColors = ['#ffffff', '#fff380', '#ffb830', '#ff6a1a', '#e63922'];
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 28 + Math.random() * 145;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 14,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 42,
        life: 0.35 + Math.random() * 0.45,
        maxLife: 0.8,
        size: 5 + Math.random() * 8,
        color: flameColors[i % flameColors.length],
        gravity: 110
      });
    }

    // Thick billowing rising pixel smoke clouds (dissipate cleanly back to normal)
    const smokeColors = ['#3d3847', '#5a5566', '#7e788c', '#a9a3b5'];
    for (let i = 0; i < 32; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 34,
        y: y + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 52,
        vy: -48 - Math.random() * 78,
        life: 0.9 + Math.random() * 1.15,
        maxLife: 2.05,
        size: 9 + Math.random() * 13,
        color: smokeColors[i % smokeColors.length],
        gravity: -28
      });
    }
  }

  walkTo(x) {
    this.targetX = Math.max(180, Math.min(this.world.finalX - 42, x));
    if (!this.speechIsAuto) {
      this.speechTimer = 0;
      this.speechText = '';
    }
    this.rebuildPathDots();
  }

  showBubble(text, speaker = 'both', duration = 4.6, isAuto = false) {
    if (!text || !String(text).trim()) return;
    this.speechText = String(text);
    this.speechSpeaker = speaker || 'both';
    this.speechTimer = duration;
    this.speechIsAuto = isAuto;
    audio.playBubble();
  }

  getBubbleTriggerX(b) {
    const mIdx = Math.max(0, Math.min(11, Number(b.monthIndex) || 0));
    const st = this.world.stations[mIdx];
    if (!st) return null;
    if (b.trigger === 'before') return st.x - 135;
    if (b.trigger === 'after') return st.x + 135;
    if (b.trigger === 'between') {
      const next = this.world.stations[Math.min(11, mIdx + 1)];
      if (mIdx >= 11) return (st.x + this.world.finalX) / 2;
      return (st.x + next.x) / 2;
    }
    return st.x; // 'arrive'
  }

  checkSpeechBubbleTrigger(prevX, nextX) {
    const list = this.config.speechBubbles;
    if (!Array.isArray(list) || list.length === 0) return;
    for (const b of list) {
      if (b.enabled === false || !b.text) continue;
      const tx = this.getBubbleTriggerX(b);
      if (tx == null) continue;
      const crossed = (prevX < tx && nextX >= tx) || (prevX > tx && nextX <= tx);
      if (crossed && !this.triggeredBubbles.has(b.id)) {
        this.triggeredBubbles.add(b.id);
        this.showBubble(b.text, b.speaker || 'both', 4.6, true);
        break;
      }
      // Allow re-triggering if couple moves well away (> 280px) from the trigger point
      if (this.triggeredBubbles.has(b.id) && Math.abs(nextX - tx) > 280) {
        this.triggeredBubbles.delete(b.id);
      }
    }
  }

  rebuildPathDots() {
    this.pathDots = [];
    const dist = this.targetX - this.coupleX;
    if (Math.abs(dist) < 28) return;
    const step = 28 * Math.sign(dist);
    for (let x = this.coupleX + step; Math.sign(this.targetX - x) === Math.sign(dist); x += step) {
      this.pathDots.push({ x, y: getPathY(x) });
    }
    this.pathDots.push({ x: this.targetX, y: getPathY(this.targetX) });
  }

  stepStation(dir) {
    if (this.mode !== 'play') return;
    audio.playClick();
    // Find nearest station index
    let nearest = 0;
    let bestD = Infinity;
    this.world.stations.forEach((st, i) => {
      const d = Math.abs(st.x - this.coupleX);
      if (d < bestD) { bestD = d; nearest = i; }
    });
    if (this.coupleX > this.world.stations[11].x + 120) nearest = 12;

    const nextIdx = Math.max(0, Math.min(12, nearest + dir));
    if (nextIdx === 12) {
      this.walkTo(this.world.finalX - 58);
    } else {
      this.walkTo(this.world.stations[nextIdx].x);
    }
  }

  teleportToMonth(monthIdx) {
    document.getElementById('months-dropdown').classList.add('hidden');
    document.getElementById('hud-months-arrow').textContent = '▾';
    if (this.teleportSeq) return;
    const st = this.world.stations[monthIdx];
    if (!st) return;

    this.pathDots = [];
    this.isWalking = false;
    this.speechTimer = 0;
    this.speechText = '';
    this.speechIsAuto = false;

    const endX = st.x;
    const endY = getPathY(endX);

    // If already standing right there, play a gentle sparkle pop
    if (Math.abs(endX - this.coupleX) < 35) {
      audio.playTeleportIn();
      this.spawnSparkleBurst(this.coupleX, this.coupleY - 26, ['#ffe27a', '#d7b2ff', '#ffffff'], 16);
      this.finishTeleportSpeech(monthIdx);
      return;
    }

    audio.playTeleportOut();
    this.teleportSeq = {
      phase: 'vanish',
      t: 0,
      dur: 0.56,
      startX: this.coupleX,
      startY: this.coupleY,
      startCamX: this.camX,
      endX,
      endY,
      monthIdx,
      sparkTick: 0
    };
    this.spawnSparkleBurst(this.coupleX, this.coupleY - 24, ['#fff8d0', '#d7b2ff', '#ffe27a'], 14);
  }

  finishTeleportSpeech(monthIdx) {
    const arriveBubble = (this.config.speechBubbles || []).find(
      b => b.enabled !== false && b.trigger === 'arrive' && Number(b.monthIndex) === monthIdx && b.text
    );
    if (arriveBubble) {
      this.triggeredBubbles.add(arriveBubble.id);
      this.showBubble(arriveBubble.text, arriveBubble.speaker || 'both', 4.6, true);
    } else {
      this.speechText = this.config.months[monthIdx]?.subtitle || '';
      this.speechSpeaker = 'both';
      this.speechTimer = 3.2;
      this.speechIsAuto = false;
    }
    this.updateNavHUD();
  }

  spawnSparkleBurst(x, y, colors = ['#ffe27a', '#ff9eb5', '#ffffff'], count = 14) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const sp = 35 + Math.random() * 75;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 24,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        size: 3 + Math.random() * 3,
        color: colors[i % colors.length],
        gravity: 90
      });
    }
  }

  spawnFootPuff(x, y) {
    const surface = this.getSurfaceAt(x);
    const col = surface === 'snow' ? '#f0f5ff' : (surface === 'wood' ? '#d4b48a' : (surface === 'rain' ? '#bfd6f0' : '#dfd2b8'));
    for (let i = 0; i < 2; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + 2,
        vx: (Math.random() - 0.5) * 26 - this.facing * 12,
        vy: -14 - Math.random() * 18,
        life: 0.32 + Math.random() * 0.16,
        maxLife: 0.48,
        size: 3 + Math.random() * 2,
        color: col,
        gravity: 35
      });
    }
  }

  getSurfaceAt(x) {
    for (const st of this.world.streams) {
      if (Math.abs(x - st.x) < st.w * 0.65) return 'wood';
    }
    if (x < 1280 || x > 5340) return 'snow';
    if (x >= 4920 && x <= 5340) return 'rain';
    return 'dirt';
  }

  getBiomeAt(x) {
    if (x < 1320 || x > 5300) return 'winter';
    if (x < 2680) return 'spring';
    if (x < 3940) return 'summer';
    if (x < 4940) return 'autumn';
    return 'rain';
  }

  updateMonthsDropdown() {
    const label = document.getElementById('hud-months-label');
    if (label) label.textContent = `AYLAR ${this.completedMonths.size}/12`;
    const dd = document.getElementById('months-dropdown');
    if (!dd) return;
    dd.innerHTML = '';
    for (let i = 0; i < 12; i++) {
      const btn = document.createElement('button');
      const isDone = this.completedMonths.has(i);
      btn.className = 'month-chip' + (isDone ? ' done' : '');
      btn.textContent = `${getMonthShort(this.config, i)}${isDone ? ' ✓' : ''}`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.teleportToMonth(i);
      });
      dd.appendChild(btn);
    }
  }

  updateNavHUD() {
    if (this.mode !== 'play') return;
    let nearestIdx = -1;
    let nearestDist = Infinity;
    for (const st of this.world.stations) {
      const d = Math.abs(this.coupleX - st.x);
      if (d < nearestDist) { nearestDist = d; nearestIdx = st.index; }
    }

    const atChest = nearestDist < 72;
    this.activeStationIdx = atChest ? nearestIdx : -1;
    this.atFinalGift = Math.abs(this.coupleX - (this.world.finalX - 58)) < 90;

    if (atChest && this.lastAtChest !== nearestIdx) {
      audio.playArriveChest();
      const st = this.world.stations[nearestIdx];
      this.spawnSparkleBurst(st.x, st.chestY - 12, ['#ffe27a', '#d7b2ff', '#ffffff'], 10);
    }
    this.lastAtChest = atChest ? nearestIdx : -1;

    if (this.atFinalGift && !this.lastAtFinal) {
      audio.playArriveChest();
      this.spawnSparkleBurst(this.world.finalX, this.world.finalY - 24, ['#ffe27a', '#89e0b8', '#ffffff'], 16);
    }
    this.lastAtFinal = this.atFinalGift;

    // Prev / Next labels
    const prevWrap = document.getElementById('hud-prev-wrap');
    const nextWrap = document.getElementById('hud-next-wrap');
    const prevLabel = document.getElementById('hud-prev-label');
    const nextLabel = document.getElementById('hud-next-label');

    let prevIdx = -1;
    let nextIdx = -1;
    for (const st of this.world.stations) {
      if (st.x < this.coupleX - 75) prevIdx = st.index;
      if (nextIdx === -1 && st.x > this.coupleX + 75) nextIdx = st.index;
    }

    if (prevIdx >= 0) {
      prevWrap.classList.remove('disabled');
      prevLabel.textContent = getMonthShort(this.config, prevIdx);
    } else {
      prevWrap.classList.add('disabled');
      prevLabel.textContent = '';
    }

    if (nextIdx >= 0) {
      nextWrap.classList.remove('disabled');
      nextLabel.textContent = getMonthShort(this.config, nextIdx);
    } else if (this.coupleX < this.world.finalX - 95) {
      nextWrap.classList.remove('disabled');
      nextLabel.textContent = 'SON';
    } else {
      nextWrap.classList.add('disabled');
      nextLabel.textContent = '';
    }

    const hintEl = document.getElementById('hud-hint');
    const actBtn = document.getElementById('btn-action');

    if (this.atFinalGift) {
      hintEl.classList.add('hidden');
      actBtn.classList.remove('hidden');
      actBtn.textContent = '★ SON HEDİYEYİ AÇ';
    } else if (atChest) {
      hintEl.classList.add('hidden');
      actBtn.classList.remove('hidden');
      const mUpper = getMonthUpper(this.config, nearestIdx);
      const seen = this.completedMonths.has(nearestIdx);
      actBtn.textContent = seen ? `👁 ${mUpper} AYINA BAK` : `✦ ${mUpper} AYINI AÇ`;
    } else {
      actBtn.classList.add('hidden');
      hintEl.classList.remove('hidden');
    }
  }

  triggerStationAction() {
    if (this.atFinalGift) {
      this.openFinalSequence();
    } else if (this.activeStationIdx >= 0) {
      this.openMonthChapter(this.activeStationIdx);
    }
  }

  openMonthChapter(monthIdx) {
    audio.playChestOpen();
    const st = this.world.stations[monthIdx];
    if (st) this.spawnSparkleBurst(st.x, st.chestY - 16, ['#ffe27a', '#ffffff', '#ff9eb5'], 20);
    const banner = document.getElementById('chapter-banner');
    document.getElementById('chapter-tag').textContent = `BÖLÜM ${monthIdx + 1}`;
    document.getElementById('chapter-name').textContent = getMonthUpper(this.config, monthIdx);
    document.getElementById('chapter-sub').textContent = this.config.months[monthIdx]?.subtitle || '';

    banner.classList.remove('hidden', 'flashing', 'show');
    void banner.offsetWidth;
    banner.classList.add('show');
    setTimeout(() => audio.playChapterBanner(), 140);

    setTimeout(() => banner.classList.add('flashing'), 780);
    setTimeout(() => {
      banner.classList.add('hidden');
      banner.classList.remove('flashing', 'show');
      this.openCalendar(monthIdx);
    }, 1220);
  }

  openCalendar(monthIdx) {
    audio.playCalendarOpen();
    this.openCalendarMonth = monthIdx;
    this.calCurrentDay = 1;
    this.calWalking = false;
    const m = this.config.months[monthIdx];
    const calCard = document.getElementById('cal-card');
    if (calCard) calCard.classList.toggle('special-month', !!m.isSpecial);

    document.getElementById('cal-month').textContent = getMonthName(this.config, monthIdx);
    document.getElementById('cal-year').textContent = String(this.config.meta.year);
    document.getElementById('cal-subtitle').textContent = m.subtitle || '';
    document.getElementById('modal-calendar').classList.remove('hidden');

    const onlyPoem = !!(m.isSpecial && m.poem && m.poem.trim() && (!m.memories || m.memories.length === 0));
    const weekdaysEl = document.getElementById('cal-weekdays');
    const gridScrollEl = document.getElementById('cal-grid-scroll');
    const poemViewEl = document.getElementById('cal-poem-view');
    const poemTextEl = document.getElementById('cal-poem-text');

    if (onlyPoem) {
      if (weekdaysEl) weekdaysEl.classList.add('hidden');
      if (gridScrollEl) gridScrollEl.classList.add('hidden');
      if (poemViewEl) poemViewEl.classList.remove('hidden');
      if (poemTextEl) poemTextEl.textContent = m.poem;
      const progEl = document.getElementById('cal-progress');
      if (progEl) progEl.textContent = 'özel ay şiiri ✨';
      const stampEl = document.getElementById('cal-stamp');
      if (stampEl) stampEl.classList.remove('hidden');
    } else {
      if (weekdaysEl) weekdaysEl.classList.remove('hidden');
      if (gridScrollEl) gridScrollEl.classList.remove('hidden');
      if (poemViewEl) poemViewEl.classList.add('hidden');
      this.renderCalendarGrid(monthIdx);
    }
  }

  closeCalendar() {
    if (this.calWalkRaf) {
      cancelAnimationFrame(this.calWalkRaf);
      this.calWalkRaf = null;
    }
    this.calWalking = false;
    audio.playCalendarClose();
    document.getElementById('modal-calendar').classList.add('hidden');
    const prevMonth = this.openCalendarMonth;
    this.openCalendarMonth = -1;
    this.recomputeCompletedMonths();

    // If all 12 months completed, show the special line!
    if (this.completedMonths.size === 12 && prevMonth === 11) {
      this.speechText = this.config.meta.finalGiftSpeech || 'Bir hediye daha\nkaldı...';
      this.speechTimer = 7;
      audio.playBubble();
    }
    this.updateNavHUD();
  }

  getCalendarCellCenter(day) {
    const scrollEl = document.getElementById('cal-grid-scroll');
    const cell = document.querySelector(`.cal-cell[data-day="${day}"]`);
    if (!scrollEl || !cell) return null;
    const sr = scrollEl.getBoundingClientRect();
    const cr = cell.getBoundingClientRect();
    return {
      x: cr.left - sr.left + cr.width / 2,
      y: cr.top - sr.top + cr.height * 0.62
    };
  }

  ensureCalWalker() {
    const scrollEl = document.getElementById('cal-grid-scroll');
    if (!scrollEl) return;
    if (!this.calWalkerEl || !this.calWalkerEl.isConnected) {
      const wrap = document.createElement('div');
      wrap.className = 'cal-walker';
      const cv = document.createElement('canvas');
      cv.width = 76;
      cv.height = 60;
      wrap.appendChild(cv);
      scrollEl.appendChild(wrap);
      this.calWalkerEl = wrap;
      this.calWalkerCanvas = cv;
    }
    this.positionCalWalkerAtDay(this.calCurrentDay, false, 0);
  }

  positionCalWalkerAtDay(day, isWalking = false, walkPhase = 0) {
    const pos = this.getCalendarCellCenter(day);
    if (!pos || !this.calWalkerEl || !this.calWalkerCanvas) return;
    this.calWalkerEl.style.left = `${pos.x}px`;
    this.calWalkerEl.style.top = `${pos.y}px`;
    renderCoupleBadge(this.calWalkerCanvas, this.config.characters[1], this.config.characters[0], 1.45, {
      facing: this.calWalkFacing,
      isWalking,
      walkPhase,
      frame: this.frame
    });
  }

  walkCoupleOnCalendar(monthIdx, memOrList, targetCell) {
    if (this.calWalking) return;
    const first = Array.isArray(memOrList) ? memOrList[0] : memOrList;
    if (!first) return;
    const fromDay = Number(this.calCurrentDay) || 1;
    const targetDay = Number(first.day);
    const startPos = this.getCalendarCellCenter(fromDay);
    const endPos = this.getCalendarCellCenter(targetDay);

    if (!startPos || !endPos || fromDay === targetDay) {
      this.calCurrentDay = targetDay;
      this.openPolaroid(monthIdx, memOrList);
      return;
    }

    // Build sequential day-by-day waypoints (e.g. 1→2→3→4→5→...→17, wrapping week by week!)
    const step = targetDay > fromDay ? 1 : -1;
    const waypoints = [];
    for (let d = fromDay; d !== targetDay + step; d += step) {
      const pos = this.getCalendarCellCenter(d);
      if (pos) waypoints.push({ day: d, x: pos.x, y: pos.y });
    }
    if (waypoints.length < 2) {
      this.calCurrentDay = targetDay;
      this.openPolaroid(monthIdx, memOrList);
      return;
    }

    // Compute segment timings: brisk per-day slide, slightly softer hop when wrapping to a new week row
    const segments = [];
    let totalDur = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const a = waypoints[i];
      const b = waypoints[i + 1];
      const dy = Math.abs(b.y - a.y);
      const isRowWrap = dy > 18;
      const segDur = isRowWrap ? 105 : 68;
      segments.push({ a, b, isRowWrap, start: totalDur, dur: segDur, end: totalDur + segDur });
      totalDur += segDur;
    }

    this.calWalking = true;
    targetCell.classList.add('target-walk');
    const scrollEl = document.getElementById('cal-grid-scroll');
    const startTs = performance.now();
    let lastStepAt = 0;
    let lastTrailAt = 0;

    const tick = (ts) => {
      const elapsed = Math.min(totalDur, ts - startTs);
      let seg = segments[segments.length - 1];
      for (let i = 0; i < segments.length; i++) {
        if (elapsed <= segments[i].end) {
          seg = segments[i];
          break;
        }
      }
      const sp = seg.dur > 0 ? Math.min(1, (elapsed - seg.start) / seg.dur) : 1;
      const dx = seg.b.x - seg.a.x;
      const curX = seg.a.x + dx * sp;
      const curY = seg.a.y + (seg.b.y - seg.a.y) * sp;
      this.calWalkFacing = seg.isRowWrap ? step : (dx >= -2 ? 1 : -1);

      // Playful quick hop (higher arc when wrapping to next week row)
      const hop = Math.sin(sp * Math.PI) * (seg.isRowWrap ? -9 : -4);
      if (this.calWalkerEl && this.calWalkerCanvas) {
        this.calWalkerEl.style.left = `${curX}px`;
        this.calWalkerEl.style.top = `${curY + hop}px`;
        renderCoupleBadge(this.calWalkerCanvas, this.config.characters[1], this.config.characters[0], 1.45, {
          facing: this.calWalkFacing,
          isWalking: true,
          walkPhase: elapsed * 0.032,
          frame: this.frame
        });
      }

      if (ts - lastStepAt > 95) {
        lastStepAt = ts;
        audio.playStep('paper');
      }
      if (scrollEl && ts - lastTrailAt > 48 && elapsed < totalDur * 0.96) {
        lastTrailAt = ts;
        const dot = document.createElement('div');
        dot.className = 'cal-trail-dot';
        dot.style.left = `${curX}px`;
        dot.style.top = `${curY + 8}px`;
        scrollEl.appendChild(dot);
        setTimeout(() => dot.remove(), 920);
      }

      if (elapsed < totalDur) {
        this.calWalkRaf = requestAnimationFrame(tick);
      } else {
        this.calWalkRaf = null;
        this.calCurrentDay = targetDay;
        this.calWalking = false;
        targetCell.classList.remove('target-walk');
        if (this.calWalkerCanvas) {
          renderCoupleBadge(this.calWalkerCanvas, this.config.characters[1], this.config.characters[0], 1.45, {
            facing: this.calWalkFacing,
            isWalking: false,
            frame: this.frame
          });
        }
        this.openPolaroid(monthIdx, memOrList);
      }
    };

    this.calWalkRaf = requestAnimationFrame(tick);
  }

  getDayDisplayMode(month, day) {
    const dKey = String(day);
    if (month?.dayModes && month.dayModes[dKey]) return month.dayModes[dKey];
    return this.config.meta?.multiMemoryMode || 'sequential';
  }

  async renderCalendarGrid(monthIdx) {
    const m = this.config.months[monthIdx];
    const grid = document.getElementById('cal-grid');
    grid.innerHTML = '';

    const firstOffset = getFirstWeekdayMonday(this.config.meta.year, monthIdx);
    const totalDays = MONTH_DAYS_2026[monthIdx];
    const memsByDay = new Map();
    for (const mem of m.memories) {
      const d = Number(mem.day);
      if (!memsByDay.has(d)) memsByDay.set(d, []);
      memsByDay.get(d).push(mem);
    }

    // Leading empty cells
    for (let i = 0; i < firstOffset; i++) {
      const e = document.createElement('div');
      e.className = 'cal-cell empty';
      grid.appendChild(e);
    }

    let seenCount = 0;
    const makeThumbEl = (mem) => {
      if (mem.type === 'poem') {
        const pc = document.createElement('canvas');
        pc.className = 'cal-cell-thumb';
        pc.width = 120;
        pc.height = 100;
        const cx = pc.getContext('2d');
        const g = cx.createLinearGradient(0, 0, 0, 100);
        g.addColorStop(0, '#fffdf5');
        g.addColorStop(1, '#ffefc2');
        cx.fillStyle = g;
        cx.fillRect(0, 0, 120, 100);
        cx.strokeStyle = '#5c102e';
        cx.lineWidth = 6;
        cx.strokeRect(3, 3, 114, 94);
        cx.strokeStyle = '#d4a33b';
        cx.lineWidth = 2;
        cx.strokeRect(7, 7, 106, 86);
        cx.fillStyle = '#3b2c2e';
        cx.font = 'italic 9px Georgia, serif';
        cx.textAlign = 'center';
        const rawLines = String(mem.poem || '').split(/\r?\n/).filter(Boolean);
        if (rawLines.length > 0) {
          rawLines.slice(0, 4).forEach((ln, idx) => {
            const clipped = ln.length > 16 ? `${ln.slice(0, 15)}…` : ln;
            cx.fillText(clipped, 60, 28 + idx * 14);
          });
        } else {
          cx.font = 'bold 12px Georgia, serif';
          cx.fillText('📜 Şiir', 60, 54);
        }
        return pc;
      }
      if (mem.type === 'video' && !mem.mediaId) {
        const vb = document.createElement('div');
        vb.className = 'cal-cell-thumb';
        vb.style.background = 'linear-gradient(180deg,#5695cc,#7db2de)';
        return vb;
      } else if (mem.type === 'video' && mem.mediaId) {
        const v = document.createElement('video');
        v.className = 'cal-cell-thumb';
        v.muted = true;
        getMediaUrl(mem.mediaId).then(u => { if (u) v.src = u; });
        return v;
      } else if (mem.mediaId) {
        const img = document.createElement('img');
        img.className = 'cal-cell-thumb';
        getMediaUrl(mem.mediaId).then(u => { if (u) img.src = u; });
        return img;
      }
      const ph = document.createElement('canvas');
      ph.className = 'cal-cell-thumb';
      ph.width = 120;
      ph.height = 100;
      drawScenePlaceholder(ph, mem.scene || m.season, this.config.characters[0], this.config.characters[1]);
      return ph;
    };

    for (let d = 1; d <= totalDays; d++) {
      const cell = document.createElement('div');
      cell.className = 'cal-cell';
      cell.dataset.day = String(d);

      const num = document.createElement('span');
      num.className = 'cal-cell-day';
      num.textContent = String(d);
      cell.appendChild(num);

      const dayMems = memsByDay.get(d);
      if (dayMems && dayMems.length > 0) {
        const seenInDay = dayMems.filter(x => this.seenSet.has(x.id)).length;
        seenCount += seenInDay;
        const allSeen = seenInDay === dayMems.length;
        cell.classList.add('has-mem');
        if (dayMems.some(x => x.isSpecialDay)) {
          cell.classList.add('is-gift');
        }
        if (dayMems.some(x => x.type === 'poem')) {
          cell.classList.add('has-poem');
        }

        if (allSeen) {
          cell.classList.add('seen');
        }

        if (seenInDay > 0) {
          const tw = document.createElement('div');
          tw.className = 'cal-cell-thumb-wrap';
          const firstSeen = dayMems.find(x => this.seenSet.has(x.id)) || dayMems[0];
          tw.appendChild(makeThumbEl(firstSeen));
          if (firstSeen.type === 'video') {
            const vbadge = document.createElement('span');
            vbadge.className = 'cal-cell-video-badge';
            vbadge.textContent = '▶';
            tw.appendChild(vbadge);
          }

          if (allSeen) {
            const tag = document.createElement('div');
            tag.className = 'cal-cell-seen-tag';
            tag.textContent = '✓ GÖRÜLDÜ';
            tw.appendChild(tag);
          }
          cell.appendChild(tw);
        }

        if (dayMems.length > 1) {
          const cb = document.createElement('span');
          cb.className = 'cal-cell-count-badge';
          cb.textContent = `×${dayMems.length}`;
          cell.appendChild(cb);
        }

        cell.addEventListener('pointerenter', () => audio.playHover());
        cell.addEventListener('click', () => this.walkCoupleOnCalendar(monthIdx, dayMems, cell));
      }

      grid.appendChild(cell);
    }

    // Place the single animated walking couple at their current calendar day!
    requestAnimationFrame(() => this.ensureCalWalker());

    const totalMem = m.memories.length;
    const prog = document.getElementById('cal-progress');
    if (seenCount === 0) prog.textContent = 'fotoğraflı bir güne dokun';
    else prog.textContent = `${totalMem} anıdan ${seenCount} tanesi görüldü`;

    const stamp = document.getElementById('cal-stamp');
    const wasDone = !stamp.classList.contains('hidden');
    if (totalMem > 0 && seenCount === totalMem) {
      stamp.classList.remove('hidden');
      if (!wasDone) audio.playStamp();
    } else {
      stamp.classList.add('hidden');
    }
  }

  async openPolaroid(monthIdx, memOrList, startIdx = 0) {
    const items = Array.isArray(memOrList) ? memOrList : [memOrList];
    const first = items[0];
    if (!first) return;
    const index = Math.max(0, Math.min(items.length - 1, startIdx));
    // Always keep the day's design identical to single days — only show 1/2 switcher and keep the note fixed!
    const dayCaption = items.find(x => (x.caption || '').trim())?.caption || first.caption || '';

    audio.playPhotoPop();
    this.openPolaroidMem = { monthIdx, items, index, mode: 'sequential', dayCaption, mem: items[index] };

    document.getElementById('pol-card').classList.remove('expanded');
    document.getElementById('modal-polaroid').classList.remove('hidden');
    await this.renderPolaroidContent();
  }

  stepPolaroid(dir) {
    if (!this.openPolaroidMem) return;
    const st = this.openPolaroidMem;
    if (st.items.length < 2) return;
    const next = (st.index + dir + st.items.length) % st.items.length;
    st.index = next;
    st.mem = st.items[next];
    audio.playPhotoPop();
    this.seenSet.add(st.mem.id);
    saveSeenSet(this.seenSet);
    this.renderPolaroidContent();
  }

  async renderPolaroidContent() {
    const st = this.openPolaroidMem;
    if (!st) return;
    const { monthIdx, items, index, dayCaption } = st;
    const m = this.config.months[monthIdx];
    const mem = items[index];
    st.mem = mem;

    const imgEl = document.getElementById('pol-img');
    const vidEl = document.getElementById('pol-video');
    const phEl = document.getElementById('pol-placeholder');
    const combEl = document.getElementById('pol-combined');
    const poemViewEl = document.getElementById('pol-poem-view');
    const poemTextEl = document.getElementById('pol-poem-text');
    const vphEl = document.getElementById('pol-video-ph');
    const vctrl = document.getElementById('pol-video-controls');
    const seqNav = document.getElementById('pol-seq-nav');
    const seqCounter = document.getElementById('pol-seq-counter');

    imgEl.classList.add('hidden');
    vidEl.classList.add('hidden');
    phEl.classList.add('hidden');
    combEl.classList.add('hidden');
    if (poemViewEl) poemViewEl.classList.add('hidden');
    vphEl.classList.add('hidden');
    vctrl.classList.add('hidden');
    seqNav.classList.add('hidden');
    vidEl.pause();
    combEl.querySelectorAll('video').forEach(v => { try { v.pause(); } catch { /* ignore */ } });
    combEl.innerHTML = '';
    audio.setVideoDucking(false);

    document.getElementById('pol-date-badge').textContent = getMonthShortDate(monthIdx, mem.day);
    document.getElementById('pol-full-date').textContent = formatTrDate(this.config.meta.year, monthIdx, mem.day);

    // Same exact design as normal days: only show the bottom 1/2 button when there are 2+ items
    if (items.length > 1) {
      seqNav.classList.remove('hidden');
      seqCounter.textContent = `${index + 1} / ${items.length}`;
    }

    // Keep the note/caption fixed across photos/videos of the same day, but hide it for poems
    const captionEl = document.getElementById('pol-caption');
    if (mem.type === 'poem') {
      captionEl.textContent = '';
      captionEl.classList.add('hidden');
    } else {
      captionEl.classList.remove('hidden');
      captionEl.textContent = dayCaption;
    }

    if (mem.type === 'poem') {
      if (poemViewEl && poemTextEl) {
        poemTextEl.textContent = mem.poem || mem.caption || '';
        poemViewEl.classList.remove('hidden');
      }
    } else if (mem.type === 'video') {
      vctrl.classList.remove('hidden');
      if (mem.mediaId) {
        const url = await getMediaUrl(mem.mediaId);
        if (url) {
          vidEl.src = url;
          vidEl.volume = audio.muted ? 0 : audio.volume;
          vidEl.muted = false;
          vidEl.classList.remove('hidden');
          vidEl.play().then(() => {
            audio.setVideoDucking(!vidEl.muted);
            document.getElementById('btn-vid-mute').textContent = vidEl.muted ? '🔇' : '🔊';
          }).catch(() => {
            vidEl.muted = true;
            vidEl.play().catch(() => {});
            document.getElementById('btn-vid-mute').textContent = '🔇';
          });
          document.getElementById('btn-vid-play').textContent = '⏸';
        } else {
          document.getElementById('pol-video-ph-text').textContent = mem.caption || 'Örnek video';
          vphEl.classList.remove('hidden');
        }
      } else {
        document.getElementById('pol-video-ph-text').textContent = mem.caption || 'Örnek video — buraya sizin videonuz gelecek';
        vphEl.classList.remove('hidden');
      }
    } else if (mem.mediaId) {
      const url = await getMediaUrl(mem.mediaId);
      if (url) {
        imgEl.src = url;
        imgEl.classList.remove('hidden');
      } else {
        drawScenePlaceholder(phEl, mem.scene || m.season, this.config.characters[0], this.config.characters[1]);
        phEl.classList.remove('hidden');
      }
    } else {
      drawScenePlaceholder(phEl, mem.scene || m.season, this.config.characters[0], this.config.characters[1]);
      phEl.classList.remove('hidden');
    }
  }

  closePolaroid() {
    if (!this.openPolaroidMem) return;
    audio.playClick();
    const { monthIdx, items, mem } = this.openPolaroidMem;
    this.openPolaroidMem = null;

    const polCard = document.getElementById('pol-card');
    const srcRect = polCard.getBoundingClientRect();
    const vidEl = document.getElementById('pol-video');
    vidEl.pause();
    const combEl = document.getElementById('pol-combined');
    if (combEl) {
      combEl.querySelectorAll('video').forEach(v => { try { v.pause(); } catch { /* ignore */ } });
    }
    audio.setVideoDucking(false);

    document.getElementById('modal-polaroid').classList.add('hidden');

    // Mark seen: in 'combined' mode (or single) mark ALL; in 'sequential' mark viewed memory(ies)
    const dayMode = this.getDayDisplayMode(this.config.months[monthIdx], mem.day);
    const toMark = (dayMode === 'combined' || items.length === 1) ? items : [mem];
    let anyNew = false;
    for (const it of toMark) {
      if (!this.seenSet.has(it.id)) anyNew = true;
      this.seenSet.add(it.id);
    }
    saveSeenSet(this.seenSet);
    this.recomputeCompletedMonths();

    const targetCell = document.querySelector(`.cal-cell[data-day="${mem.day}"]`);
    if (targetCell) {
      audio.playWhoosh();
      const dstRect = targetCell.getBoundingClientRect();
      this.spawnFlyClone(srcRect, dstRect, mem, this.config.months[monthIdx]);
    }

    setTimeout(() => {
      if (anyNew) audio.playSeenDing();
      if (this.openCalendarMonth === monthIdx) {
        this.renderCalendarGrid(monthIdx);
      }
    }, 360);
  }

  async spawnFlyClone(srcRect, dstRect, mem, month) {
    const layer = document.getElementById('fly-layer');
    const clone = document.createElement('div');
    clone.className = 'fly-clone';
    clone.style.left = `${srcRect.left}px`;
    clone.style.top = `${srcRect.top}px`;
    clone.style.width = `${srcRect.width * 0.45}px`;
    clone.style.height = `${srcRect.height * 0.65}px`;
    clone.style.transform = 'rotate(-4deg)';

    if (mem.mediaId && mem.type !== 'video') {
      const img = document.createElement('img');
      getMediaUrl(mem.mediaId).then(u => { if (u) img.src = u; });
      clone.appendChild(img);
    } else if (mem.type === 'video' && !mem.mediaId) {
      clone.style.background = '#5f9cd1';
    } else {
      const ph = document.createElement('canvas');
      ph.width = 160;
      ph.height = 160;
      drawScenePlaceholder(ph, mem.scene || month.season, this.config.characters[0], this.config.characters[1]);
      clone.appendChild(ph);
    }

    layer.appendChild(clone);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        clone.style.left = `${dstRect.left}px`;
        clone.style.top = `${dstRect.top}px`;
        clone.style.width = `${dstRect.width}px`;
        clone.style.height = `${dstRect.height}px`;
        clone.style.transform = 'rotate(0deg)';
        clone.style.opacity = '0.2';
      });
    });
    setTimeout(() => clone.remove(), 650);
  }

  // ==================== TRIVIA SURPRISES ====================
  checkTriviaTrigger(prevX, nextX) {
    if (this.pendingTrivia || !this.config.trivia) return;
    for (const tr of this.config.trivia) {
      if (this.answeredTrivia.has(tr.id)) continue;
      const mIdx = Math.max(0, Math.min(10, Number(tr.afterMonth) || 0));
      const midX = (this.world.stations[mIdx].x + this.world.stations[mIdx + 1].x) / 2;
      if (prevX < midX && nextX >= midX) {
        this.openTrivia(tr);
        break;
      }
    }
  }

  async openTrivia(tr) {
    this.pendingTrivia = tr;
    this.pendingWalkTarget = this.targetX;
    this.isWalking = false;
    this.targetX = this.coupleX;
    this.pathDots = [];
    audio.playMystery();

    document.getElementById('trivia-intro').textContent = tr.intro || 'Dur! Yolda bir şey var...';
    document.getElementById('trivia-pol-caption').textContent = 'fotoğraf beliriyor...';
    document.getElementById('trivia-card').classList.add('hidden');
    document.getElementById('btn-trivia-continue').classList.add('hidden');
    document.getElementById('trivia-feedback').textContent = '';
    document.getElementById('trivia-feedback').className = 'trivia-feedback hand-text';

    const film = document.getElementById('trivia-film');
    film.classList.remove('developed');

    const imgEl = document.getElementById('trivia-img');
    const cEl = document.getElementById('trivia-canvas');
    if (tr.mediaId) {
      const url = await getMediaUrl(tr.mediaId);
      if (url) {
        imgEl.src = url;
        imgEl.classList.remove('hidden');
        cEl.classList.add('hidden');
      } else {
        imgEl.classList.add('hidden');
        cEl.classList.remove('hidden');
        drawScenePlaceholder(cEl, tr.scene || 'spring', this.config.characters[0], this.config.characters[1]);
      }
    } else {
      imgEl.classList.add('hidden');
      cEl.classList.remove('hidden');
      drawScenePlaceholder(cEl, tr.scene || 'spring', this.config.characters[0], this.config.characters[1]);
    }

    const optsWrap = document.getElementById('trivia-options');
    optsWrap.innerHTML = '';
    document.getElementById('trivia-question').textContent = tr.question || '';
    (tr.options || []).forEach((optText, idx) => {
      const b = document.createElement('button');
      b.className = 'trivia-opt';
      b.textContent = optText;
      b.addEventListener('click', () => this.answerTrivia(tr, idx, b));
      optsWrap.appendChild(b);
    });

    document.getElementById('modal-trivia').classList.remove('hidden');
    document.getElementById('modal-trivia').scrollTop = 0;
    const triviaStage = document.querySelector('#modal-trivia .trivia-stage');
    if (triviaStage) triviaStage.classList.remove('has-question');

    // Developing polaroid animation -> reveal question card
    setTimeout(() => {
      film.classList.add('developed');
      audio.playDevelopShimmer();
    }, 250);
    setTimeout(() => {
      document.getElementById('trivia-pol-caption').textContent = tr.photoCaption || 'Bu günü hatırlıyor musun?';
    }, 1800);
    setTimeout(() => {
      if (this.pendingTrivia?.id === tr.id) {
        if (triviaStage) triviaStage.classList.add('has-question');
        document.getElementById('trivia-card').classList.remove('hidden');
      }
    }, 2350);
  }

  answerTrivia(tr, idx, btn) {
    const fb = document.getElementById('trivia-feedback');
    if (idx === Number(tr.correctIndex)) {
      audio.playRight();
      btn.classList.add('right');
      fb.textContent = tr.rightMsg || 'Doğru! 😊';
      fb.className = 'trivia-feedback hand-text right';
      document.querySelectorAll('.trivia-opt').forEach(b => (b.disabled = true));
      const contBtn = document.getElementById('btn-trivia-continue');
      contBtn.classList.remove('hidden');
      setTimeout(() => contBtn.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' }), 80);
      this.answeredTrivia.add(tr.id);
      saveAnsweredTrivia(this.answeredTrivia);
    } else {
      audio.playWrong();
      btn.classList.remove('wrong');
      void btn.offsetWidth;
      btn.classList.add('wrong');
      fb.textContent = tr.wrongMsg || 'Emin misin? Bir daha düşün 😉';
      fb.className = 'trivia-feedback hand-text wrong';
    }
  }

  finishTrivia() {
    audio.playClick();
    document.getElementById('modal-trivia').classList.add('hidden');
    this.pendingTrivia = null;
    if (this.pendingWalkTarget != null) {
      this.walkTo(this.pendingWalkTarget);
      this.pendingWalkTarget = null;
    }
  }

  // ==================== FINALE SEQUENCE ====================
  openFinalSequence() {
    audio.setFinalePaused(true);
    audio.playGiftOpen();
    this.mode = 'finale';
    this.finalePhase = 0;
    document.getElementById('hud').classList.add('hidden');
    document.getElementById('screen-finale').classList.remove('hidden');
    document.getElementById('screen-finale').classList.add('active');
    this.showFinalePhase(0);
  }

  advanceFinale() {
    audio.playClick();
    if (this.finaleTimer) { clearTimeout(this.finaleTimer); this.finaleTimer = null; }
    if (this.typeTimer) { clearInterval(this.typeTimer); this.typeTimer = null; }
    if (this.finalePhase < 5) {
      this.showFinalePhase(this.finalePhase + 1);
    }
  }

  showFinalePhase(phase) {
    this.finalePhase = phase;
    const screen = document.getElementById('screen-finale');
    const nextBtn = document.getElementById('btn-finale-next');
    const ids = ['finale-tour', 'finale-stats', 'finale-heart', 'finale-letter', 'finale-credits', 'finale-end'];
    ids.forEach((id, i) => {
      document.getElementById(id).classList.toggle('hidden', i !== phase);
    });

    this.tourMode = (phase === 0);
    screen.classList.toggle('tour-mode', phase === 0);
    nextBtn.classList.toggle('hidden', phase === 5);

    if (phase === 0) {
      // Full map tour from Ocak -> Aralık
      this.tourX = this.world.startX;
      this.activeTourIdx = 0;
    } else if (phase === 1) {
      // Animated stat counters: 365 gün · N anı · 12 ay · 1 hikâye — bizim
      this.runStatCounters();
    } else if (phase === 2) {
      this.buildHeartCollage();
    } else if (phase === 3) {
      this.runTypewriterLetter();
    } else if (phase === 4) {
      this.buildCredits();
      this.finaleTimer = setTimeout(() => {
        if (this.mode === 'finale' && this.finalePhase === 4) this.showFinalePhase(5);
      }, 15200);
    } else if (phase === 5) {
      this.startFireworks();
    }
  }

  runStatCounters() {
    const items = ['stat-days', 'stat-mem', 'stat-months', 'stat-story'];
    items.forEach(id => document.getElementById(id).classList.remove('show'));

    const targets = [
      ['stat-days', 'stat-days-num', 365, 1100],
      ['stat-mem', 'stat-mem-num', this.getTotalMemories(), 900],
      ['stat-months', 'stat-months-num', 12, 800],
      ['stat-story', 'stat-story-num', 1, 500]
    ];

    targets.forEach(([wrapId, numId, target, dur], i) => {
      setTimeout(() => {
        document.getElementById(wrapId).classList.add('show');
        audio.playHarpNote(i * 2);
        const el = document.getElementById(numId);
        const start = performance.now();
        let lastVal = -1;
        const tick = (ts) => {
          const p = Math.min(1, (ts - start) / dur);
          const cur = Math.round(target * (1 - Math.pow(1 - p, 3)));
          el.textContent = String(cur);
          if (cur !== lastVal && p < 0.98 && cur % Math.max(1, Math.round(target / 10)) === 0) {
            audio.playTick(560 + p * 360);
            lastVal = cur;
          }
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, i * 550);
    });

    this.finaleTimer = setTimeout(() => {
      if (this.mode === 'finale' && this.finalePhase === 1) this.showFinalePhase(2);
    }, 4600);
  }

  async buildHeartCollage() {
    const container = document.getElementById('heart-collage');
    container.innerHTML = '';
    const centerTxt = document.getElementById('heart-center-text');
    centerTxt.classList.remove('show');

    // Collect ALL photos/memories AND special month poems (no artificial 20 or 32 cap!)
    const allMems = [];
    for (const m of this.config.months) {
      if (m.isSpecial && m.poem && m.poem.trim()) {
        allMems.push({
          mem: { id: `poem-${m.index}`, type: 'poem', poem: m.poem.trim(), caption: getMonthName(this.config, m.index) },
          month: m
        });
      }
      for (const mem of m.memories) {
        if (mem.type === 'video' && !mem.mediaId) continue;
        allMems.push({ mem, month: m });
      }
    }
    const rawCount = allMems.length;
    if (rawCount === 0) {
      centerTxt.classList.add('show');
      return;
    }

    // Repeat only if fewer than 12 so the heart shape is always recognizable
    const count = Math.max(12, rawCount);
    const cards = [];

    // Dynamically size square Polaroid tiles so ALL photos pack cleanly into ONE single heart!
    const w = container.clientWidth || 720;
    const h = container.clientHeight || 580;
    const minDim = Math.min(w, h);
    let tileSize;
    if (count <= 16) tileSize = minDim * 0.145;
    else if (count <= 26) tileSize = minDim * 0.125;
    else if (count <= 38) tileSize = minDim * 0.105;
    else if (count <= 52) tileSize = minDim * 0.088;
    else if (count <= 70) tileSize = minDim * 0.074;
    else tileSize = Math.max(26, minDim * 0.062);
    tileSize = Math.round(Math.max(24, Math.min(92, tileSize)));
    const tileH = Math.round(tileSize * 1.12); // Square photo area + slim Polaroid bottom lip

    // Sample high-res heart curve for uniform arc-length spacing
    const heartPt = (t) => ({
      x: 16 * Math.pow(Math.sin(t), 3),
      y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))
    });
    const buildEvenPoints = (n, scaleFactor) => {
      const SAMPLES = 1080;
      const pts = [];
      const cum = [0];
      let prev = heartPt(0);
      pts.push(prev);
      let total = 0;
      for (let s = 1; s <= SAMPLES; s++) {
        const cur = heartPt((s / SAMPLES) * Math.PI * 2);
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
    };

    // ALWAYS a single crisp heart curve — slightly expanded radius when there are many photos
    const baseScale = count > 44 ? (minDim / 36.5) : (minDim / 39);
    const positions = buildEvenPoints(count, baseScale);

    // Preload TINY 220x220 thumbnails (NEVER 4032x3024 raw images or live <video> elements!)
    // so zero decoding blocks happen during the animation — locked 60fps on desktop & iPhone!
    const uniqueEntries = [...new Map(allMems.map(e => [e.mem.id, e])).values()];
    const thumbCache = new Map();
    const makeSmallPlaceholder = (entry) => {
      const ph = document.createElement('canvas');
      ph.width = 160;
      ph.height = 160;
      drawScenePlaceholder(ph, entry.mem.scene || entry.month.season, this.config.characters[0], this.config.characters[1]);
      return ph;
    };

    const makePoemThumbCanvas = (entry) => {
      const c = document.createElement('canvas');
      c.width = 180;
      c.height = 180;
      const cx = c.getContext('2d');
      const g = cx.createLinearGradient(0, 0, 0, 180);
      g.addColorStop(0, '#fffdf4');
      g.addColorStop(1, '#fff1c9');
      cx.fillStyle = g;
      cx.fillRect(0, 0, 180, 180);
      cx.strokeStyle = '#d4a33b';
      cx.lineWidth = 6;
      cx.strokeRect(5, 5, 170, 170);
      cx.fillStyle = '#196b3f';
      cx.fillRect(14, 14, 152, 24);
      cx.fillStyle = '#fff5cc';
      cx.font = 'bold 12px "Press Start 2P", monospace';
      cx.textAlign = 'center';
      cx.fillText(`★ ${String(entry.mem.caption || 'ŞİİR').slice(0, 10)} ★`, 90, 31);
      cx.fillStyle = '#3b2c2e';
      cx.font = 'italic 12px Georgia, serif';
      const rawLines = String(entry.mem.poem || '').split(/\r?\n/).filter(Boolean);
      const maxLines = 6;
      rawLines.slice(0, maxLines).forEach((ln, idx) => {
        const clipped = ln.length > 22 ? `${ln.slice(0, 21)}…` : ln;
        cx.fillText(clipped, 90, 62 + idx * 18);
      });
      return c;
    };

    const loadThumbForEntry = async (entry) => {
      const mem = entry.mem;
      if (mem.type === 'poem') {
        thumbCache.set(mem.id, { kind: 'canvas', canvas: makePoemThumbCanvas(entry) });
        return;
      }
      if (mem.mediaId) {
        const preThumb = await getMediaThumbUrl(mem.mediaId);
        if (preThumb) {
          const im = new Image();
          im.decoding = 'async';
          im.src = preThumb;
          const ok = await new Promise((res) => {
            const to = setTimeout(() => res(false), 3000);
            im.onload = () => {
              if (im.decode) im.decode().then(() => { clearTimeout(to); res(true); }).catch(() => { clearTimeout(to); res(true); });
              else { clearTimeout(to); res(true); }
            };
            im.onerror = () => { clearTimeout(to); res(false); };
          });
          if (ok) {
            thumbCache.set(mem.id, { kind: 'img', src: preThumb });
            return;
          }
        }
        // Fallback for freshly uploaded local photo without server thumb: downscale ONCE to 180x180 canvas
        if (mem.type !== 'video') {
          const fullUrl = await getMediaUrl(mem.mediaId);
          if (fullUrl) {
            const im = new Image();
            im.src = fullUrl;
            const ok = await new Promise((res) => {
              const to = setTimeout(() => res(false), 3000);
              im.onload = () => { clearTimeout(to); res(im.naturalWidth > 0); };
              im.onerror = () => { clearTimeout(to); res(false); };
            });
            if (ok) {
              try {
                const c = document.createElement('canvas');
                c.width = 180; c.height = 180;
                const iw = im.naturalWidth, ih = im.naturalHeight;
                const side = Math.min(iw, ih);
                c.getContext('2d').drawImage(im, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, 180, 180);
                thumbCache.set(mem.id, { kind: 'img', src: c.toDataURL('image/jpeg', 0.8) });
                return;
              } catch { /* fall through */ }
            }
          }
        }
      }
      thumbCache.set(mem.id, { kind: 'canvas', canvas: makeSmallPlaceholder(entry) });
    };

    // Load all tiny thumbs in parallel BEFORE starting the animation (46 thumbs = ~500 KB total -> instant!)
    await Promise.all(uniqueEntries.map(loadThumbForEntry));
    if (this.mode !== 'finale' || this.finalePhase !== 2) return;

    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const entry = allMems[i % rawCount];
      const div = document.createElement('div');
      div.className = 'heart-polaroid';
      div.style.setProperty('--hp-w', `${tileSize}px`);
      div.style.setProperty('--hp-h', `${tileH}px`);

      const cached = thumbCache.get(entry.mem.id);
      if (cached && cached.kind === 'img') {
        const img = document.createElement('img');
        img.src = cached.src;
        img.alt = '';
        img.draggable = false;
        div.appendChild(img);
      } else {
        const ph = document.createElement('canvas');
        ph.width = 160; ph.height = 160;
        if (cached && cached.canvas) {
          ph.getContext('2d').drawImage(cached.canvas, 0, 0);
        } else {
          drawScenePlaceholder(ph, entry.mem.scene || entry.month.season, this.config.characters[0], this.config.characters[1]);
        }
        div.appendChild(ph);
      }
      frag.appendChild(div);
      cards.push(div);
    }
    container.appendChild(frag);

    // Pre-decode all card images so first paint has zero stutter
    const imgs = [...container.querySelectorAll('img')];
    await Promise.all(imgs.map(im => im.decode ? im.decode().catch(() => {}) : Promise.resolve()));
    if (this.mode !== 'finale' || this.finalePhase !== 2) return;

    // Smooth GPU-accelerated (translate3d) heart formation with EVEN, steady speed (locked 60fps!)
    const stepDelay = Math.max(38, Math.min(68, Math.round(2100 / count)));
    const targets = positions.map((pos, i) => ({
      dx: pos.x,
      dy: pos.y + 12,
      rot: Math.sin(i * 2.7) * (count > 40 ? 9 : 13),
      delayMs: 120 + i * stepDelay
    }));

    // Commit initial frame cleanly before launching animation
    container.getBoundingClientRect();
    await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));

    let nextIdx = 0;
    let lastHarpAt = 0;
    const animStart = performance.now();
    const pump = (now) => {
      if (this.mode !== 'finale' || this.finalePhase !== 2) return;
      const elapsed = now - animStart;
      // Release cards smoothly — at most 2 per frame so even if a tab briefly pauses, it stays even!
      let launched = 0;
      while (nextIdx < cards.length && elapsed >= targets[nextIdx].delayMs && launched < 2) {
        const card = cards[nextIdx];
        const t = targets[nextIdx];
        card.style.opacity = '1';
        card.style.transform = `translate3d(calc(-50% + ${t.dx.toFixed(1)}px), calc(-50% + ${t.dy.toFixed(1)}px), 0) rotate(${t.rot.toFixed(1)}deg) scale(1)`;
        if (now - lastHarpAt > 140) {
          audio.playHarpNote(nextIdx);
          lastHarpAt = now;
        }
        nextIdx++;
        launched++;
      }
      if (nextIdx < cards.length) {
        requestAnimationFrame(pump);
      } else {
        setTimeout(() => {
          if (this.mode === 'finale' && this.finalePhase === 2) {
            centerTxt.classList.add('show');
            audio.playGiftOpen();
          }
        }, 640);
      }
    };
    requestAnimationFrame(pump);
  }

  runTypewriterLetter() {
    if (this.typeTimer) clearInterval(this.typeTimer);
    document.getElementById('letter-title').textContent = this.config.meta.letterTitle || 'Sana bir mektup';
    const bodyEl = document.getElementById('letter-body');
    const signEl = document.getElementById('letter-sign');
    const text = this.config.meta.letterBody || '';
    signEl.textContent = '';
    bodyEl.textContent = '';
    let i = 0;

    this.typeTimer = setInterval(() => {
      if (i <= text.length) {
        const ch = text[i - 1];
        if (ch && ch !== ' ' && ch !== '\n') audio.playTypeKey();
        bodyEl.innerHTML = '';
        bodyEl.appendChild(document.createTextNode(text.slice(0, i)));
        const cur = document.createElement('span');
        cur.className = 'letter-cursor';
        bodyEl.appendChild(cur);
        i++;
      } else {
        clearInterval(this.typeTimer);
        this.typeTimer = null;
        signEl.textContent = this.config.meta.letterSign || '';
        bodyEl.textContent = text;
        audio.playSeenDing();
      }
    }, 36);
  }

  buildCredits() {
    const track = document.getElementById('credits-track');
    track.classList.remove('scrolling');
    const p1 = this.config.characters[0]?.name || 'Emir';
    const p2 = this.config.characters[1]?.name || 'Elif';

    const groups = [
      { kicker: 'BAŞROLLERDE', big: [p2, p1] },
      { kicker: 'SENARYO', lines: [`bizim ${this.config.meta.year}`] },
      { kicker: 'BÖLÜMLER', lines: this.config.months.map(m => m.subtitle) },
      { kicker: 'MÜZİK', lines: [this.config.meta.creditsMusic || '"kahkahalarımız"'] },
      { kicker: 'ÖZEL EFEKTLER', lines: [this.config.meta.creditsFx || 'sarılmalarımız'] },
      { kicker: 'TEŞEKKÜRLER', lines: [this.config.meta.creditsThanks || 'her gün için'] }
    ];

    track.innerHTML = '';
    for (const g of groups) {
      const div = document.createElement('div');
      div.className = 'credit-group';
      const k = document.createElement('div');
      k.className = 'credit-kicker';
      k.textContent = g.kicker;
      div.appendChild(k);
      if (g.big) {
        g.big.forEach(txt => {
          const b = document.createElement('div');
          b.className = 'credit-big';
          b.textContent = txt;
          div.appendChild(b);
        });
      }
      if (g.lines) {
        g.lines.forEach(txt => {
          const ln = document.createElement('div');
          ln.className = 'credit-line';
          ln.textContent = txt;
          div.appendChild(ln);
        });
      }
      track.appendChild(div);
    }

    void track.offsetWidth;
    track.classList.add('scrolling');
  }

  startFireworks() {
    if (this.fwRunning) return;
    this.fwRunning = true;
    const c = document.getElementById('fireworks-canvas');
    const ctx = c.getContext('2d');
    const colors = ['#ffe27a', '#ff8aa8', '#7ce8ff', '#a8ff9e', '#ffb36b', '#d9a6ff'];

    const spawn = () => {
      if (this.mode !== 'finale' || this.finalePhase !== 5) return;
      const fx = Math.random() * c.width * 0.8 + c.width * 0.1;
      const fy = Math.random() * c.height * 0.45 + c.height * 0.12;
      const col = colors[Math.floor(Math.random() * colors.length)];
      audio.playFireworkLaunch();
      setTimeout(() => audio.playFirework(), 160);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 + Math.random() * 0.2;
        const sp = 1.4 + Math.random() * 2.8;
        this.fireworks.push({
          x: fx, y: fy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: 1, col, sz: 4
        });
      }
    };

    const fwLoop = () => {
      if (this.mode !== 'finale' || this.finalePhase !== 5) {
        this.fwRunning = false;
        return;
      }
      ctx.clearRect(0, 0, c.width, c.height);
      if (Math.random() < 0.045) spawn();
      for (let i = this.fireworks.length - 1; i >= 0; i--) {
        const p = this.fireworks[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.04;
        p.life -= 0.016;
        if (p.life <= 0) {
          this.fireworks.splice(i, 1);
          continue;
        }
        ctx.fillStyle = p.col;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.sz, p.sz);
      }
      ctx.globalAlpha = 1;
      requestAnimationFrame(fwLoop);
    };
    spawn();
    requestAnimationFrame(fwLoop);
  }

  toggleIosFullscreen(appRoot, isStandalone) {
    const active = appRoot.classList.toggle('ios-fullscreen');
    if (active) {
      try { window.scrollTo(0, 1); } catch { /* ignore */ }
      if (!isStandalone) {
        this.showToast("iPhone Safari'de tam ekran için: Paylaş → Ana Ekrana Ekle");
      }
    }
    setTimeout(() => this.resize(), 180);
  }

  async handleSaveVideo() {
    const btn = document.getElementById('btn-save-video');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = 'HAZIRLANIYOR... %1';
    const overlay = document.getElementById('export-overlay');
    const titleEl = overlay?.querySelector('.export-title');
    const statusEl = document.getElementById('export-status');
    const barEl = document.getElementById('export-bar-fill');
    const actionsEl = document.getElementById('export-actions');
    const shareBtn = document.getElementById('btn-export-share');
    const dlLink = document.getElementById('btn-export-download');
    const closeBtn = document.getElementById('btn-export-close');
    const hintEl = document.getElementById('export-hint');

    if (overlay) overlay.classList.remove('hidden');
    if (titleEl) titleEl.textContent = 'VİDEO HAZIRLANIYOR';
    if (statusEl) statusEl.textContent = 'Hazırlanıyor...';
    if (barEl) barEl.style.width = '1%';
    if (actionsEl) actionsEl.classList.add('hidden');
    if (hintEl) hintEl.textContent = 'Lütfen bu pencereyi kapatmayın ve başka sekmeye geçmeyin.';

    // Create & unlock AudioContext SYNCHRONOUSLY inside the user tap gesture (required by iOS Safari!)
    let preAudioCtx = null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        preAudioCtx = new AC();
        if (preAudioCtx.state === 'suspended') {
          preAudioCtx.resume().catch(() => {});
        }
      }
    } catch { preAudioCtx = null; }

    audio.setExportPaused(true);
    let readyBlobUrl = null;
    try {
      let result = null;
      // FAST & 100% RELIABLE PATH FOR iPHONE: If pre-rendered project-data/recap.mp4 exists, download it directly!
      const prebuilt = await getPrebuiltRecapInfo();
      if (prebuilt.exists && prebuilt.url) {
        if (preAudioCtx) { try { preAudioCtx.close(); } catch { /* ignore */ } preAudioCtx = null; }
        const fileName = `yilimiz-${this.config.meta.year}-9x16.mp4`;
        const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
          (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const sizeMB = prebuilt.size ? (prebuilt.size / (1024 * 1024)).toFixed(1) : '';

        if (titleEl) titleEl.textContent = 'VİDEO HAZIR ♥';
        if (statusEl) {
          statusEl.textContent = isIOS
            ? `Hazır video bulundu (MP4${sizeMB ? `, ${sizeMB} MB` : ''}). İndirmek için aşağıdaki butona dokun.`
            : `Hazır video (MP4${sizeMB ? `, ${sizeMB} MB` : ''}) indiriliyor...`;
        }
        if (barEl) barEl.style.width = '100%';
        if (hintEl) {
          hintEl.textContent = isIOS
            ? 'iPhone\'da indirilen video Dosyalar → İndirilenler veya paylaş menüsünden Fotoğraflar\'a kaydedilir.'
            : 'Tekrar indirmek istersen aşağıdaki butonu kullanabilirsin.';
        }

        if (overlay && actionsEl && dlLink && closeBtn) {
          dlLink.href = prebuilt.url;
          dlLink.download = fileName;
          dlLink.textContent = `⬇ Videoyu İndir${sizeMB ? ` (${sizeMB} MB)` : ''}`;
          if (shareBtn) shareBtn.classList.add('hidden');
          actionsEl.classList.remove('hidden');

          // On desktop, trigger direct download cleanly (no double RAM buffering for 67MB file!)
          if (!isIOS) {
            const a = document.createElement('a');
            a.href = prebuilt.url;
            a.download = fileName;
            document.body.appendChild(a);
            a.click();
            a.remove();
          }

          closeBtn.onclick = () => {
            overlay.classList.add('hidden');
            actionsEl.classList.add('hidden');
          };
        }

        audio.setExportPaused(false);
        audio.playSuccess();
        this.showToast(isIOS ? 'Hazır video açıldı! İndir butonuna dokun.' : 'Video (.mp4) indiriliyor!');
        return;
      } else {
        result = await exportRecapVideo(this.config, (pct, phaseLabel) => {
          const prefix = phaseLabel || 'KAYDEDİLİYOR...';
          btn.textContent = `${prefix} %${pct}`;
          if (statusEl) statusEl.textContent = `${prefix} • %${pct}`;
          if (barEl) barEl.style.width = `${Math.max(1, Math.min(100, pct))}%`;
        }, { audioCtx: preAudioCtx });
      }
      audio.setExportPaused(false);
      audio.playSuccess();

      const fmt = result && result.format ? result.format.toUpperCase() : 'MP4';
      const fileName = result?.fileName || `yilimiz-${this.config.meta.year}-9x16.${fmt.toLowerCase()}`;
      const sizeMB = result?.blob ? (result.blob.size / (1024 * 1024)).toFixed(1) : '';

      if (result?.blob && overlay && actionsEl && dlLink && closeBtn) {
        readyBlobUrl = URL.createObjectURL(result.blob);
        dlLink.href = readyBlobUrl;
        dlLink.download = fileName;
        dlLink.textContent = `⬇ Videoyu İndir (${sizeMB ? sizeMB + ' MB' : fmt})`;

        // Show native iOS/Android Share button so user can tap "Save Video" straight into Photos!
        const fileObj = typeof File === 'function'
          ? new File([result.blob], fileName, { type: result.blob.type || 'video/mp4' })
          : null;
        const canShareFile = Boolean(fileObj && navigator.canShare && navigator.canShare({ files: [fileObj] }));
        if (shareBtn) {
          shareBtn.classList.toggle('hidden', !canShareFile);
          shareBtn.onclick = async () => {
            try {
              await navigator.share({ files: [fileObj], title: fileName });
            } catch { /* user cancelled */ }
          };
        }

        if (titleEl) titleEl.textContent = 'VİDEO HAZIR ♥';
        if (statusEl) {
          statusEl.textContent = result.isIOS
            ? `Hazır (${fmt}${sizeMB ? `, ${sizeMB} MB` : ''}). Kaydetmek için aşağıdaki butona dokun.`
            : `Video (${fmt}${sizeMB ? `, ${sizeMB} MB` : ''}) indirildi!`;
        }
        if (hintEl) hintEl.textContent = result.isIOS ? 'iPhone\'da "Galeriye Kaydet / Paylaş" ile doğrudan Fotoğraflar\'a kaydedebilirsin.' : 'Tekrar indirmek istersen aşağıdaki butonu kullanabilirsin.';
        if (barEl) barEl.style.width = '100%';
        actionsEl.classList.remove('hidden');

        closeBtn.onclick = () => {
          overlay.classList.add('hidden');
          actionsEl.classList.add('hidden');
          if (readyBlobUrl) {
            setTimeout(() => URL.revokeObjectURL(readyBlobUrl), 2000);
            readyBlobUrl = null;
          }
        };
      } else {
        if (overlay) overlay.classList.add('hidden');
      }

      this.showToast(result?.isIOS ? 'Video hazır! Kaydet butonuna dokun.' : (fmt === 'MP4' ? 'Video (.mp4) kaydedildi!' : 'Video (.webm) kaydedildi'));
    } catch (err) {
      console.error(err);
      audio.setExportPaused(false);
      // Guaranteed safety net: if live video export fails (e.g. on iPhone Safari), offer direct download of the pre-uploaded MP4!
      const fileName = `yilimiz-${this.config.meta.year}-9x16.mp4`;
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (overlay && actionsEl && dlLink && closeBtn) {
        if (titleEl) titleEl.textContent = 'HAZIR VİDEO İNDİR';
        if (statusEl) statusEl.textContent = 'Canlı kayıt yapılamadı, hazır video bağlantısı açıldı ♥';
        if (barEl) barEl.style.width = '100%';
        if (hintEl) hintEl.textContent = isIOS
          ? 'Aşağıdaki butona dokunarak hazır videoyu doğrudan indirebilirsin.'
          : 'Hazır MP4 videoyu indirmek için aşağıdaki butona tıkla.';
        dlLink.href = FALLBACK_RECAP_URL;
        dlLink.download = fileName;
        dlLink.textContent = '⬇ Hazır Videoyu İndir (MP4)';
        if (shareBtn) shareBtn.classList.add('hidden');
        actionsEl.classList.remove('hidden');
        closeBtn.onclick = () => {
          overlay.classList.add('hidden');
          actionsEl.classList.add('hidden');
        };
        if (!isIOS) {
          const a = document.createElement('a');
          a.href = FALLBACK_RECAP_URL;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        this.showToast('Hazır video indirme bağlantısı açıldı!');
      } else {
        if (overlay) overlay.classList.add('hidden');
        this.showToast(`Video oluşturulamadı${err?.message ? ': ' + err.message : ''}`);
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '🎬 VİDEOMUZU KAYDET';
    }
  }

  replayYear() {
    audio.playClick();
    if (this.finaleTimer) { clearTimeout(this.finaleTimer); this.finaleTimer = null; }
    if (this.typeTimer) { clearInterval(this.typeTimer); this.typeTimer = null; }
    document.getElementById('screen-finale').classList.remove('active', 'tour-mode');
    document.getElementById('screen-finale').classList.add('hidden');
    document.getElementById('hud').classList.remove('hidden');
    this.tourMode = false;
    this.mode = 'play';
    this.coupleX = this.world.startX;
    this.coupleY = this.world.startY;
    this.targetX = this.world.startX;
    this.pathDots = [];
    this.facing = 1;
    this.camX = this.world.startX + 160;
    this.speechText = this.completedMonths.size === 12
      ? (this.config.meta.endSpeech || 'Bütün yıl buydu...\nyoksa değil mi?')
      : this.config.meta.startSpeech;
    this.speechSpeaker = 'both';
    this.speechIsAuto = false;
    this.speechTimer = 6.5;
    this.triggeredBubbles.clear();
    audio.setFinalePaused(false);
    this.currentTrackKey = '__dirty__';
    this.syncMonthAudio(0);
    this.updateNavHUD();
  }

  showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    setTimeout(() => t.classList.add('hidden'), 2800);
  }

  // ==================== MAIN LOOP ====================
  loop(ts) {
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    this.time += dt;
    this.frame++;

    this.update(dt);
    this.render();
    requestAnimationFrame((nextTs) => this.loop(nextTs));
  }

  update(dt) {
    // Update world particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity || 0) * dt;
    }

    // Update harmless Easter-egg rockets
    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - dt * 2.8);
    if (this.blastFlash > 0) this.blastFlash = Math.max(0, this.blastFlash - dt * 3.4);
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const rk = this.rockets[i];
      // Track the character live so even if he walks, the rocket still hits him!
      const p1 = this.getCharacterWorldPos(0);
      rk.tx = p1.x;
      rk.ty = p1.y - 36;
      const remain = Math.max(0.016, rk.life);
      rk.vx = (rk.tx - rk.x) / remain;
      rk.vy = (rk.ty - rk.y) / remain;
      rk.x += rk.vx * dt;
      rk.y += rk.vy * dt;
      rk.life -= dt;
      rk.trailTick -= dt;
      if (rk.trailTick <= 0) {
        rk.trailTick = 0.024;
        this.particles.push({
          x: rk.x + (Math.random() - 0.5) * 6,
          y: rk.y + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 18,
          vy: -18 - Math.random() * 14,
          life: 0.45 + Math.random() * 0.25,
          maxLife: 0.7,
          size: 5 + Math.random() * 5,
          color: Math.random() < 0.45 ? '#ffaa33' : '#b8b2c4',
          gravity: -18
        });
      }
      if (rk.life <= 0) {
        this.triggerRocketExplosion(rk.tx, rk.ty);
        this.rockets.splice(i, 1);
      }
    }

    if (this.teleportSeq) {
      const sq = this.teleportSeq;
      sq.t += dt;
      const p = Math.min(1, sq.t / sq.dur);

      if (sq.phase === 'vanish') {
        const ease = p * p;
        this.coupleAlpha = 1 - ease;
        this.coupleScaleX = Math.max(0.1, 1 - ease * 0.9);
        this.coupleScaleY = 1 + ease * 0.75;
        this.teleportBeam = { x: sq.startX, y: sq.startY, phase: 'vanish', p, timer: 1 };
        sq.sparkTick -= dt;
        if (sq.sparkTick <= 0) {
          sq.sparkTick = 0.055;
          this.particles.push({
            x: sq.startX + (Math.random() - 0.5) * 42,
            y: sq.startY - Math.random() * 20,
            vx: (Math.random() - 0.5) * 28,
            vy: -95 - Math.random() * 75,
            life: 0.45,
            maxLife: 0.45,
            size: 3 + Math.random() * 3,
            color: Math.random() < 0.5 ? '#ffe27a' : '#d7b2ff',
            gravity: -30
          });
        }
        if (p >= 1) {
          sq.phase = 'travel';
          sq.t = 0;
          sq.dur = Math.max(0.42, Math.min(0.75, Math.abs(sq.endX - sq.startX) / 2800));
          this.coupleAlpha = 0;
          this.teleportBeam = null;
        }
      } else if (sq.phase === 'travel') {
        // Smooth camera glide with ease-in-out cubic + faint trail sparks
        const ease = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        this.camX = sq.startCamX + (sq.endX - sq.startCamX) * ease;
        this.camY = getPathY(this.camX) - 18;
        sq.sparkTick -= dt;
        if (sq.sparkTick <= 0) {
          sq.sparkTick = 0.04;
          this.particles.push({
            x: this.camX + (Math.random() - 0.5) * 90,
            y: this.camY + (Math.random() - 0.5) * 60,
            vx: (sq.endX > sq.startX ? -1 : 1) * 40,
            vy: (Math.random() - 0.5) * 20,
            life: 0.38,
            maxLife: 0.38,
            size: 3 + Math.random() * 2,
            color: '#fff6cc',
            gravity: 0
          });
        }
        if (p >= 1) {
          this.coupleX = sq.endX;
          this.coupleY = sq.endY;
          this.targetX = sq.endX;
          this.facing = sq.endX >= sq.startX ? 1 : -1;
          sq.phase = 'arrive';
          sq.t = 0;
          sq.dur = 0.62;
          sq.sparkTick = 0;
          audio.playTeleportIn();
          this.spawnSparkleBurst(sq.endX, sq.endY - 22, ['#ffffff', '#ffe27a', '#d7b2ff'], 22);
        }
      } else if (sq.phase === 'arrive') {
        // Smooth elastic materialize bounce
        const easeOut = 1 - Math.pow(1 - p, 3);
        const overshoot = Math.sin(p * Math.PI) * 0.14;
        this.coupleAlpha = Math.min(1, p * 1.45);
        this.coupleScaleX = Math.max(0.14, easeOut + overshoot);
        this.coupleScaleY = Math.max(0.86, 1.65 - easeOut * 0.65 - overshoot * 0.6);
        this.teleportBeam = { x: sq.endX, y: sq.endY, phase: 'arrive', p, timer: 1 };
        this.camX += (sq.endX - this.camX) * Math.min(1, dt * 8);
        this.camY += (sq.endY - 18 - this.camY) * Math.min(1, dt * 8);
        if (p >= 1) {
          const mIdx = sq.monthIdx;
          this.coupleAlpha = 1;
          this.coupleScaleX = 1;
          this.coupleScaleY = 1;
          this.teleportBeam = null;
          this.teleportSeq = null;
          this.finishTeleportSpeech(mIdx);
        }
      }
      return;
    }

    if (this.teleportBeam && this.teleportBeam.timer > 0) {
      this.teleportBeam.timer -= dt;
      if (this.teleportBeam.timer <= 0) this.teleportBeam = null;
    }

    if (this.mode === 'title') {
      this.camX += (this.world.startX + 185 - this.camX) * dt * 2;
      this.camY += (this.world.startY - 22 - this.camY) * dt * 2;
      return;
    }

    if (this.mode === 'finale' && this.tourMode) {
      // Smooth panoramic pan across all 12 months
      const speed = 480;
      this.tourX += speed * dt;
      this.camX += (this.tourX - this.camX) * Math.min(1, dt * 6);
      this.camY += (getPathY(this.tourX) - 24 - this.camY) * Math.min(1, dt * 4);
      let idx = -1;
      for (const st of this.world.stations) {
        if (this.tourX >= st.x - 10) idx = st.index;
      }
      if (idx !== this.activeTourIdx && idx >= 0) {
        audio.playHarpNote(idx);
      }
      this.activeTourIdx = idx;
      if (this.tourX >= this.world.finalX + 60) {
        this.showFinalePhase(1);
      }
      return;
    }

    if (this.mode !== 'play') return;

    audio.setBiome(this.getBiomeAt(this.coupleX));
    const curM = this.getCurrentMonthIndex();
    if (curM !== this.currentAudioMonth) {
      this.currentAudioMonth = curM;
      this.syncMonthAudio(curM);
    }

    if (this.speechTimer > 0) {
      this.speechTimer -= dt;
      if (this.speechTimer <= 0) {
        this.speechText = '';
        this.speechIsAuto = false;
      }
    }

    const canWalk = this.openCalendarMonth < 0 && !this.openPolaroidMem && !this.pendingTrivia;
    const prevX = this.coupleX;
    const speed = 225;

    if (canWalk) {
      if (this.keys.left) {
        this.targetX = Math.max(180, this.coupleX - 60);
        this.pathDots = [];
      } else if (this.keys.right) {
        this.targetX = Math.min(this.world.finalX - 42, this.coupleX + 60);
        this.pathDots = [];
      }

      const dx = this.targetX - this.coupleX;
      if (Math.abs(dx) > 4) {
        this.isWalking = true;
        this.facing = dx >= 0 ? 1 : -1;
        const move = Math.min(Math.abs(dx), speed * dt) * this.facing;
        this.coupleX += move;
        this.coupleY = getPathY(this.coupleX);
        this.walkPhase += dt * 11;
        this.stepSoundTimer -= dt;
        if (this.stepSoundTimer <= 0) {
          audio.playStep(this.getSurfaceAt(this.coupleX));
          this.spawnFootPuff(this.coupleX, this.coupleY);
          this.stepSoundTimer = 0.24;
        }
        // Trim passed path dots
        this.pathDots = this.pathDots.filter(d => (this.facing > 0 ? d.x > this.coupleX + 18 : d.x < this.coupleX - 18));
        this.checkTriviaTrigger(prevX, this.coupleX);
        this.checkSpeechBubbleTrigger(prevX, this.coupleX);
        this.updateNavHUD();
      } else {
        if (this.isWalking) {
          this.isWalking = false;
          this.pathDots = [];
          this.updateNavHUD();
        }
      }
    } else {
      this.isWalking = false;
    }

    // Smooth camera follow clamped within world bounds
    const halfViewW = this.viewW / (2 * this.zoom);
    const desiredCamX = Math.max(halfViewW, Math.min(WORLD_W - halfViewW, this.coupleX + this.facing * 40));
    const desiredCamY = this.coupleY - 18;
    this.camX += (desiredCamX - this.camX) * Math.min(1, dt * 4.5);
    this.camY += (desiredCamY - this.camY) * Math.min(1, dt * 4.5);
  }

  render() {
    renderWorld(this.ctx, this.world, {
      camX: this.camX,
      camY: this.camY,
      zoom: this.zoom,
      coupleX: this.coupleX,
      coupleY: this.coupleY,
      facing: this.facing,
      isWalking: this.isWalking,
      walkPhase: this.walkPhase,
      pathDots: this.pathDots,
      config: this.config,
      completedMonths: this.completedMonths,
      thumbImages: this.thumbImages,
      speechText: this.mode === 'play' ? this.speechText : '',
      speechSpeaker: this.speechSpeaker || 'both',
      teleportBeam: this.teleportBeam,
      coupleAlpha: this.coupleAlpha,
      coupleScaleX: this.coupleScaleX,
      coupleScaleY: this.coupleScaleY,
      frame: this.frame,
      tourMode: this.tourMode,
      activeTourIdx: this.activeTourIdx,
      particles: this.particles,
      rockets: this.rockets,
      screenShake: this.screenShake,
      blastFlash: this.blastFlash
    }, this.viewW, this.viewH, this.time);
  }
}
