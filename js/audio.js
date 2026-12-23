// Rich Web Audio music-box, biome ambience, and complete retro SFX engine

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.delayNode = null;
    this.delayFeedback = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.volume = 0.85;
    try {
      const savedVol = localStorage.getItem('yilimiz_volume_v1');
      if (savedVol != null) {
        const parsed = parseFloat(savedVol);
        if (Number.isFinite(parsed)) this.volume = Math.max(0, Math.min(1, parsed));
      }
    } catch { /* ignore */ }
    this.started = false;

    this.bgmTimer = null;
    this.bgmStep = 0;
    this.customAudio = null;
    this.customUrl = null;
    this.disableDefaultBgm = false;

    // Month-range custom track state
    this.activeTrackId = null;
    this.trackAudio = null;
    this.trackUrl = null;
    this.videoDucked = false;
    this.finalePaused = false;

    // Ambient biome loop
    this.ambienceGain = null;
    this.ambienceFilter = null;
    this.ambienceSource = null;
    this.currentBiome = 'winter';
    this.birdTimer = null;
    this.lastTypeSound = 0;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = (this.muted || this.volume <= 0) ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      // Soft warm stereo-like echo bus for music-box & harp notes
      this.delayNode = this.ctx.createDelay(0.6);
      this.delayNode.delayTime.value = 0.28;
      this.delayFeedback = this.ctx.createGain();
      this.delayFeedback.gain.value = 0.28;
      const delayFilter = this.ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 2200;
      this.delayNode.connect(delayFilter);
      delayFilter.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delayNode);
      const wet = this.ctx.createGain();
      wet.gain.value = 0.24;
      delayFilter.connect(wet);
      wet.connect(this.masterGain);

      // Pre-build reusable 2s white noise buffer for wind, rain, shutter, confetti, fireworks
      const sr = this.ctx.sampleRate;
      const buf = this.ctx.createBuffer(1, sr * 2, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.started = true;
    return this.ctx;
  }

  getEffectiveVolume() {
    return this.muted ? 0 : this.volume;
  }

  setVolume(val) {
    const v = Math.max(0, Math.min(1, Number(val)));
    this.volume = Number.isFinite(v) ? v : 0.85;
    if (this.volume > 0 && this.muted) this.muted = false;
    try {
      localStorage.setItem('yilimiz_volume_v1', String(this.volume));
    } catch { /* ignore */ }
    this.applyVolume();
  }

  applyVolume() {
    const eff = this.getEffectiveVolume();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(eff, this.ctx.currentTime, 0.03);
    }
    if (this.customAudio) {
      this.customAudio.volume = Math.max(0, Math.min(1, eff * 0.9));
      this.customAudio.muted = (eff <= 0);
    }
    if (this.trackAudio) {
      this.trackAudio.volume = Math.max(0, Math.min(1, eff * 0.95));
      this.trackAudio.muted = (eff <= 0);
    }
  }

  setMuted(muted) {
    this.muted = muted;
    this.applyVolume();
    if (muted) {
      this.stopBgmLoop();
      this.stopAmbience();
      if (this.customAudio) this.customAudio.pause();
      if (this.trackAudio) this.trackAudio.pause();
    } else {
      this.syncMusicState();
      this.startAmbience();
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    if (!this.muted && this.volume <= 0.01) this.setVolume(0.75);
    if (!this.muted) this.playToggle(true);
    return this.muted;
  }

  setDisableDefaultBgm(disabled) {
    this.disableDefaultBgm = Boolean(disabled);
    this.syncMusicState();
  }

  setVideoDucking(ducked) {
    this.videoDucked = Boolean(ducked);
    this.syncMusicState();
  }

  setCustomMusic(url) {
    if (this.customAudio) {
      this.customAudio.pause();
      this.customAudio.src = '';
      this.customAudio = null;
    }
    this.customUrl = url || null;
    if (this.customUrl) {
      const a = new Audio();
      a.src = this.customUrl;
      a.preload = 'auto';
      a.loop = true;
      a.volume = Math.max(0, Math.min(1, this.getEffectiveVolume() * 0.9));
      a.muted = (this.getEffectiveVolume() <= 0);
      a.addEventListener('error', (e) => console.warn('Custom music load error:', e));
      try { a.load(); } catch { /* ignore */ }
      this.customAudio = a;
    }
    this.syncMusicState();
  }

  setMonthTrack(trackId, url) {
    const nextId = trackId || null;
    if (this.activeTrackId === nextId && this.trackUrl === (url || null)) {
      this.syncMusicState();
      return;
    }
    if (this.trackAudio) {
      this.trackAudio.pause();
      this.trackAudio.src = '';
      this.trackAudio = null;
    }
    this.activeTrackId = nextId;
    this.trackUrl = url || null;
    if (this.trackUrl) {
      const a = new Audio();
      a.src = this.trackUrl;
      a.preload = 'auto';
      a.loop = true; // Loops automatically if song is shorter than the time spent in those months!
      a.volume = Math.max(0, Math.min(1, this.getEffectiveVolume() * 0.95));
      a.muted = (this.getEffectiveVolume() <= 0);
      a.addEventListener('error', (e) => console.warn('Month track load error:', e));
      try { a.load(); } catch { /* ignore */ }
      this.trackAudio = a;
    }
    this.syncMusicState();
  }

  safePlayElement(el) {
    if (!el) return;
    const eff = this.getEffectiveVolume();
    el.muted = (eff <= 0);
    el.volume = Math.max(0, Math.min(1, eff * (el === this.trackAudio ? 0.95 : 0.9)));
    const p = el.play();
    if (p && p.catch) {
      p.catch((err) => {
        console.warn('Audio autoplay/play blocked, will retry on next gesture:', err?.name || err);
      });
    }
  }

  syncMusicState() {
    if (!this.started) return;
    if (this.muted || this.volume <= 0 || this.videoDucked || this.exportPaused || this.finalePaused) {
      this.stopBgmLoop();
      if (this.customAudio) this.customAudio.pause();
      if (this.trackAudio) this.trackAudio.pause();
      return;
    }

    // Priority 1: Active month-range custom song (pauses default/general background music)
    if (this.trackAudio) {
      this.stopBgmLoop();
      if (this.customAudio) this.customAudio.pause();
      this.safePlayElement(this.trackAudio);
      return;
    }

    // Priority 2: User's uploaded general custom background song (ALWAYS plays even if built-in synth is disabled!)
    if (this.customAudio) {
      this.stopBgmLoop();
      this.safePlayElement(this.customAudio);
      return;
    }

    // Priority 3: Built-in synth disabled by user
    if (this.disableDefaultBgm) {
      this.stopBgmLoop();
      return;
    }

    // Priority 4: Built-in cozy music-box synth
    this.startBgm();
  }

  setExportPaused(paused) {
    this.exportPaused = Boolean(paused);
    if (this.exportPaused) {
      this.stopBgmLoop();
      if (this.customAudio) this.customAudio.pause();
      if (this.trackAudio) this.trackAudio.pause();
    } else {
      this.syncMusicState();
    }
  }

  setFinalePaused(paused) {
    this.finalePaused = Boolean(paused);
    if (this.finalePaused) {
      this.stopBgmLoop();
      this.stopAmbience();
      if (this.customAudio) this.customAudio.pause();
      if (this.trackAudio) this.trackAudio.pause();
    } else {
      this.syncMusicState();
      if (!this.muted && this.volume > 0) this.startAmbience();
    }
  }

  // ==================== BGM MUSIC BOX (richer 64-step arrangement) ====================
  startBgm() {
    this.started = true;
    if (this.muted || this.volume <= 0 || this.videoDucked || this.exportPaused || this.finalePaused) return;
    if (this.trackAudio) {
      this.stopBgmLoop();
      if (this.customAudio) this.customAudio.pause();
      this.safePlayElement(this.trackAudio);
      return;
    }
    if (this.customAudio) {
      this.stopBgmLoop();
      this.safePlayElement(this.customAudio);
      return;
    }
    if (this.disableDefaultBgm) return;
    if (this.bgmTimer) return;
    const ctx = this.ensure();
    if (!ctx) return;

    // 4 chords x 16 steps = 64 steps loop (warm romantic Cmaj7 - G6 - Am7 - Fmaj7)
    const chords = [
      { bass: 130.81, pad: [261.63, 329.63, 392.00, 493.88], mel: [659.25, 0, 783.99, 659.25, 987.77, 0, 783.99, 659.25, 523.25, 0, 659.25, 783.99, 659.25, 587.33, 0, 0] },
      { bass: 98.00,  pad: [246.94, 293.66, 392.00, 493.88], mel: [587.33, 0, 783.99, 587.33, 880.00, 0, 783.99, 587.33, 493.88, 0, 587.33, 659.25, 587.33, 493.88, 0, 0] },
      { bass: 110.00, pad: [220.00, 261.63, 329.63, 392.00], mel: [523.25, 0, 659.25, 523.25, 783.99, 0, 659.25, 523.25, 440.00, 0, 523.25, 659.25, 587.33, 523.25, 0, 0] },
      { bass: 87.31,  pad: [220.00, 261.63, 349.23, 440.00], mel: [523.25, 0, 698.46, 659.25, 587.33, 0, 523.25, 440.00, 392.00, 0, 440.00, 523.25, 587.33, 523.25, 493.88, 0] }
    ];

    this.bgmTimer = setInterval(() => {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const bar = Math.floor(this.bgmStep / 16) % chords.length;
      const beat = this.bgmStep % 16;
      const ch = chords[bar];

      // Warm sustained pad at start of bar
      if (beat === 0) {
        this.tone(ch.bass, 2.8, 'sine', 0.042, 0.08, false);
        ch.pad.forEach((f, i) => {
          this.tone(f, 2.4, 'sine', 0.011, 0.35 + i * 0.04, true);
        });
      }
      // Subtle harp pulse on beats 4, 8, 12
      if (beat % 4 === 0 && beat > 0) {
        const pf = ch.pad[(beat / 4) % ch.pad.length] * 2;
        this.tone(pf, 0.55, 'triangle', 0.016, 0.015, true);
      }
      // Sparkling music-box melody
      const mel = ch.mel[beat];
      if (mel > 0) {
        this.tone(mel, 0.48, 'triangle', 0.028, 0.008, true);
        this.tone(mel * 2, 0.16, 'sine', 0.009, 0.005, true);
      }
      this.bgmStep++;
    }, 290);
  }

  stopBgmLoop() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  // ==================== SEASONAL AMBIENCE ====================
  startAmbience() {
    if (this.muted || this.ambienceSource) return;
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;

    const gain = ctx.createGain();
    gain.gain.value = 0.001;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.ambienceSource = src;
    this.ambienceFilter = filter;
    this.ambienceGain = gain;
    this.setBiome(this.currentBiome, true);

    // Occasional gentle birdsong in spring/summer
    if (!this.birdTimer) {
      this.birdTimer = setInterval(() => {
        if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
        if (this.currentBiome === 'spring' && Math.random() < 0.38) {
          this.playBirdChirp();
        } else if (this.currentBiome === 'summer' && Math.random() < 0.32) {
          this.playCricketChirp();
        }
      }, 2800);
    }
  }

  stopAmbience() {
    if (this.ambienceSource) {
      try { this.ambienceSource.stop(); } catch { /* ignore */ }
      this.ambienceSource = null;
      this.ambienceFilter = null;
      this.ambienceGain = null;
    }
    if (this.birdTimer) {
      clearInterval(this.birdTimer);
      this.birdTimer = null;
    }
  }

  setBiome(biome, force = false) {
    if (!force && this.currentBiome === biome) return;
    this.currentBiome = biome;
    if (!this.ctx || !this.ambienceFilter || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    if (biome === 'rain') {
      this.ambienceFilter.type = 'bandpass';
      this.ambienceFilter.frequency.setTargetAtTime(1600, now, 0.45);
      this.ambienceFilter.Q.setTargetAtTime(0.6, now, 0.4);
      this.ambienceGain.gain.setTargetAtTime(0.036, now, 0.45);
    } else if (biome === 'winter') {
      this.ambienceFilter.type = 'lowpass';
      this.ambienceFilter.frequency.setTargetAtTime(360, now, 0.5);
      this.ambienceGain.gain.setTargetAtTime(0.022, now, 0.5);
    } else if (biome === 'autumn') {
      this.ambienceFilter.type = 'bandpass';
      this.ambienceFilter.frequency.setTargetAtTime(620, now, 0.5);
      this.ambienceFilter.Q.setTargetAtTime(1.1, now, 0.5);
      this.ambienceGain.gain.setTargetAtTime(0.018, now, 0.5);
    } else {
      this.ambienceFilter.type = 'lowpass';
      this.ambienceFilter.frequency.setTargetAtTime(540, now, 0.5);
      this.ambienceGain.gain.setTargetAtTime(0.008, now, 0.5);
    }
  }

  playBirdChirp() {
    const base = 1850 + Math.random() * 550;
    this.toneSweep(base, base * 1.28, 0.08, 'sine', 0.014);
    setTimeout(() => this.toneSweep(base * 1.15, base * 1.45, 0.09, 'sine', 0.012), 110);
  }

  playCricketChirp() {
    const f = 3800 + Math.random() * 400;
    for (let i = 0; i < 3; i++) {
      setTimeout(() => this.tone(f, 0.03, 'sine', 0.008, 0.005, false), i * 55);
    }
  }

  // ==================== LOW-LEVEL SYNTH HELPERS ====================
  tone(freq, dur = 0.14, type = 'triangle', vol = 0.08, attack = 0.01, useEcho = false) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    if (useEcho && this.delayNode) gain.connect(this.delayNode);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  toneSweep(fStart, fEnd, dur = 0.18, type = 'sine', vol = 0.06, useEcho = false) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(this.masterGain);
    if (useEcho && this.delayNode) gain.connect(this.delayNode);
    osc.start(now);
    osc.stop(now + dur + 0.03);
  }

  noiseBurst(dur = 0.09, filterFreq = 1200, filterType = 'bandpass', vol = 0.06, q = 1.0) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuffer || !this.masterGain) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now, Math.random() * 0.8);
    src.stop(now + dur + 0.03);
  }

  // ==================== COMPLETE SFX CATALOG ====================
  playHover() {
    this.tone(880, 0.035, 'sine', 0.018, 0.004);
  }

  playClick() {
    this.tone(620, 0.055, 'triangle', 0.05, 0.005);
    setTimeout(() => this.tone(940, 0.045, 'sine', 0.025, 0.004), 25);
  }

  playToggle(on = true) {
    this.toneSweep(on ? 440 : 680, on ? 760 : 380, 0.09, 'triangle', 0.045);
  }

  playMenuToggle(open = true) {
    this.toneSweep(open ? 360 : 620, open ? 660 : 340, 0.1, 'sine', 0.04);
  }

  playStep(surface = 'dirt') {
    if (surface === 'snow') {
      // Soft snowy crunch
      this.noiseBurst(0.075, 1900 + Math.random() * 450, 'bandpass', 0.035, 1.4);
    } else if (surface === 'wood') {
      // Hollow wooden bridge knock
      this.toneSweep(220 + Math.random() * 35, 110, 0.065, 'triangle', 0.05);
    } else if (surface === 'paper') {
      // Cute quick tap on calendar grid
      this.noiseBurst(0.04, 2400 + Math.random() * 400, 'bandpass', 0.026, 2.2);
      this.tone(360 + Math.random() * 90, 0.035, 'sine', 0.022, 0.004);
    } else if (surface === 'rain') {
      this.noiseBurst(0.06, 1100 + Math.random() * 300, 'highpass', 0.028, 1.0);
    } else {
      // Warm soft dirt/grass step
      this.noiseBurst(0.05, 780 + Math.random() * 200, 'lowpass', 0.028, 0.8);
      this.tone(155 + Math.random() * 35, 0.04, 'triangle', 0.018);
    }
  }

  playGiftShake() {
    this.noiseBurst(0.06, 1600, 'bandpass', 0.025, 2.0);
    this.tone(520, 0.05, 'sine', 0.018);
  }

  playGiftOpen() {
    this.noiseBurst(0.18, 900, 'bandpass', 0.07, 0.8);
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    notes.forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.45, 'triangle', 0.07, 0.008, true), i * 75);
    });
  }

  playStart() {
    const notes = [392.0, 523.25, 659.25, 783.99];
    notes.forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.24, 'triangle', 0.055, 0.01, true), i * 65);
    });
  }

  playArriveChest() {
    this.tone(783.99, 0.14, 'sine', 0.036, 0.008, true);
    setTimeout(() => this.tone(1046.5, 0.2, 'sine', 0.032, 0.008, true), 70);
  }

  playBubble() {
    this.toneSweep(420, 680, 0.075, 'sine', 0.032);
  }

  playChestOpen() {
    this.noiseBurst(0.14, 520, 'bandpass', 0.06, 1.2);
    const notes = [392.0, 493.88, 587.33, 783.99, 987.77];
    notes.forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.36, 'triangle', 0.068, 0.008, true), i * 85);
    });
  }

  playChapterBanner() {
    this.noiseBurst(0.28, 380, 'lowpass', 0.055);
    this.tone(261.63, 0.7, 'sine', 0.05, 0.04, true);
    this.tone(392.0, 0.7, 'triangle', 0.04, 0.05, true);
    setTimeout(() => {
      this.tone(523.25, 0.65, 'triangle', 0.05, 0.03, true);
    }, 180);
  }

  playCalendarOpen() {
    this.noiseBurst(0.11, 2200, 'bandpass', 0.04, 1.3);
    this.toneSweep(380, 560, 0.12, 'triangle', 0.04);
  }

  playCalendarClose() {
    this.noiseBurst(0.08, 1600, 'bandpass', 0.032, 1.5);
    this.toneSweep(540, 340, 0.1, 'triangle', 0.035);
  }

  playShutter() {
    // Crisp retro camera snap for Polaroid photo!
    this.noiseBurst(0.045, 3400, 'highpass', 0.085, 0.9);
    setTimeout(() => this.noiseBurst(0.065, 1800, 'bandpass', 0.06, 1.2), 45);
    setTimeout(() => this.tone(1046.5, 0.16, 'sine', 0.035, 0.006, true), 90);
  }

  playPhotoPop() {
    this.playShutter();
  }

  playWhoosh() {
    this.noiseBurst(0.28, 950, 'bandpass', 0.055, 1.1);
    this.toneSweep(760, 340, 0.24, 'sine', 0.028);
  }

  playSeenDing() {
    this.tone(987.77, 0.13, 'triangle', 0.05, 0.006, true);
    setTimeout(() => this.tone(1318.51, 0.22, 'sine', 0.045, 0.006, true), 65);
  }

  playStamp() {
    // Satisfying rubber-stamp thud + victorious chord
    this.noiseBurst(0.09, 260, 'lowpass', 0.12);
    this.toneSweep(190, 75, 0.12, 'square', 0.065);
    const fanfare = [523.25, 659.25, 783.99, 1046.5];
    fanfare.forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.36, 'triangle', 0.068, 0.01, true), 110 + i * 75);
    });
  }

  playMystery() {
    const notes = [440, 523.25, 622.25, 587.33];
    notes.forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.26, 'sine', 0.05, 0.02, true), i * 110);
    });
  }

  playDevelopShimmer() {
    this.toneSweep(480, 960, 1.1, 'sine', 0.018, true);
  }

  playRight() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.26, 'triangle', 0.072, 0.008, true), i * 75);
    });
  }

  playWrong() {
    this.toneSweep(280, 210, 0.16, 'sawtooth', 0.04);
    setTimeout(() => this.toneSweep(210, 150, 0.22, 'sawtooth', 0.04), 120);
  }

  playTeleport() {
    this.playTeleportOut();
  }

  playTeleportOut() {
    // Ascending shimmering dematerialize whoosh
    this.noiseBurst(0.42, 1600, 'bandpass', 0.055, 1.4);
    this.toneSweep(240, 1280, 0.46, 'sine', 0.068, true);
    this.toneSweep(360, 1640, 0.42, 'triangle', 0.035, true);
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.22, 'sine', 0.028, 0.006, true), i * 65);
    });
  }

  playTeleportIn() {
    // Descending beam chime + gentle sparkly landing
    this.noiseBurst(0.32, 2200, 'bandpass', 0.05, 1.2);
    this.toneSweep(1380, 340, 0.36, 'sine', 0.062, true);
    [1046.5, 783.99, 659.25, 1046.5, 1318.51].forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.28, 'triangle', 0.042, 0.006, true), 50 + i * 58);
    });
  }

  playTick(pitch = 680) {
    this.tone(pitch, 0.032, 'square', 0.018, 0.003);
  }

  playHarpNote(idx = 0) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 987.77, 1046.5, 1174.66, 1318.51];
    const f = scale[idx % scale.length];
    this.tone(f, 0.42, 'triangle', 0.038, 0.006, true);
  }

  playTypeKey() {
    const now = performance.now();
    if (now - this.lastTypeSound < 42) return;
    this.lastTypeSound = now;
    this.noiseBurst(0.024, 2400 + Math.random() * 900, 'bandpass', 0.022, 2.5);
    this.tone(540 + Math.random() * 140, 0.02, 'triangle', 0.014, 0.002);
  }

  playFireworkLaunch() {
    this.toneSweep(360, 1450, 0.34, 'sine', 0.022);
  }

  playRocketWhoosh() {
    // Classic whistling incoming rocket falling toward target
    this.noiseBurst(0.55, 1100, 'bandpass', 0.05, 1.1);
    this.toneSweep(1280, 220, 0.62, 'sawtooth', 0.032, true);
    this.toneSweep(960, 180, 0.6, 'triangle', 0.04, true);
  }

  playRocketBoom() {
    // Punchy retro pixel explosion boom + crackling debris tail
    this.toneSweep(160, 38, 0.45, 'sawtooth', 0.14);
    this.toneSweep(110, 28, 0.52, 'triangle', 0.15);
    this.noiseBurst(0.55, 520, 'lowpass', 0.16, 0.6);
    setTimeout(() => this.noiseBurst(0.42, 950, 'bandpass', 0.07, 0.8), 90);
    setTimeout(() => this.noiseBurst(0.35, 1800, 'highpass', 0.04, 0.9), 180);
  }

  playFirework() {
    this.noiseBurst(0.28, 1200 + Math.random() * 900, 'bandpass', 0.068, 0.7);
    this.toneSweep(580 + Math.random() * 280, 180, 0.22, 'triangle', 0.032, true);
    setTimeout(() => this.noiseBurst(0.18, 2800, 'highpass', 0.03, 0.8), 70);
  }

  playSuccess() {
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((n, i) => {
      setTimeout(() => this.tone(n, 0.32, 'triangle', 0.055, 0.01, true), i * 80);
    });
  }
}

export const audio = new AudioEngine();
