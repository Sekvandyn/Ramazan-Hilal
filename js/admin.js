// Comprehensive Admin Panel for characters, monthly photos/videos, trivia, letter, and backups
import { TR_MONTHS, TR_MONTHS_SHORT, MONTH_DAYS_2026, getDefaultConfig, sortConfigChronologically, getMonthName, getMonthShort } from './data.js';
import {
  saveConfig,
  mergeConfig,
  collectReferencedMediaIds,
  clearMediaStore,
  getStorageModeInfo,
  putMediaBlob,
  getMediaUrl,
  deleteMedia,
  listAllMedia,
  blobToDataUrl,
  dataUrlToBlob,
  resetAllData,
  makeId,
  getPrebuiltRecapInfo,
  uploadPrebuiltRecap,
  deletePrebuiltRecap
} from './storage.js';
import { exportRecapVideo } from './videoExport.js';
import {
  drawCharacter,
  drawScenePlaceholder,
  invalidateCustomSprite,
  preloadCharacterSprites
} from './sprites.js';

const HAIR_STYLES = [
  ['short', 'Kısa Saç'],
  ['wavy', 'Dalgalı'],
  ['long', 'Uzun Düz'],
  ['bob', 'Küt (Bob)'],
  ['ponytail', 'At Kuyruğu'],
  ['bun', 'Topuz'],
  ['curly', 'Kıvırcık'],
  ['buzz', 'Çok Kısa']
];

const ACCESSORIES = [
  ['none', 'Yok'],
  ['glasses', 'Gözlük'],
  ['beanie', 'Bere'],
  ['cap', 'Şapka'],
  ['captain', 'Kaptan Şapkası'],
  ['bow', 'Kurdele'],
  ['crown', 'Taç'],
  ['scarf', 'Atkı'],
  ['catears', 'Kedi Kulağı']
];

const SCENES = [
  ['winter', 'Kış'],
  ['spring', 'Bahar'],
  ['summer', 'Yaz'],
  ['autumn', 'Sonbahar']
];

export class AdminPanel {
  constructor(config, onChange, onResetProgress, getSettings) {
    this.config = config;
    this.onChange = onChange;
    this.onResetProgress = onResetProgress;
    this.getSettings = getSettings || (() => null);
    this.activeTab = 'characters';
    this.selectedMonth = 0;
    this.previewRaf = null;
    this.previewFrame = 0;

    this.overlay = document.getElementById('admin-overlay');
    this.body = document.getElementById('admin-body');
    this.titleEl = document.getElementById('admin-tab-title');

    this.bindEvents();
  }

  bindEvents() {
    document.getElementById('btn-admin-close').addEventListener('click', () => this.close());
    document.getElementById('btn-admin-save-close').addEventListener('click', () => this.close());
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });

    document.querySelectorAll('.admin-nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.admin-nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.activeTab = btn.dataset.tab;
        this.renderTab();
      });
    });
  }

  open(tab = 'characters') {
    this.activeTab = tab;
    document.querySelectorAll('.admin-nav-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    this.overlay.classList.remove('hidden');
    this.renderTab();
  }

  async close() {
    this.stopPreviewAnim();
    this.overlay.classList.add('hidden');
    await this.flushPersist();
    await this.onChange(this.config);
  }

  schedulePersist(delayMs = 240) {
    if (this._persistTimer) clearTimeout(this._persistTimer);
    this._persistTimer = setTimeout(() => {
      this._persistTimer = null;
      this.persistNow();
    }, delayMs);
  }

  async flushPersist() {
    if (this._persistTimer) {
      clearTimeout(this._persistTimer);
      this._persistTimer = null;
    }
    await this.persistNow();
  }

  async persist() {
    // Immediate save for button actions (add/delete/upload), serialized so writes never overwrite each other
    await this.flushPersist();
  }

  updateSaveBadge(text, isOk = true) {
    let badge = document.getElementById('admin-save-status');
    if (!badge) {
      const hdr = this.titleEl?.parentElement;
      if (hdr) {
        badge = document.createElement('span');
        badge.id = 'admin-save-status';
        badge.style.cssText = 'font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;margin-left:auto;margin-right:10px;white-space:nowrap;';
        hdr.insertBefore(badge, hdr.lastElementChild);
      }
    }
    if (!badge) return;
    badge.textContent = text;
    if (isOk) {
      badge.style.background = '#e8f8ef';
      badge.style.color = '#1e6e49';
      badge.style.border = '1.5px solid #3da374';
    } else {
      badge.style.background = '#fff1f0';
      badge.style.color = '#7a1c1a';
      badge.style.border = '1.5px solid #d9534f';
    }
  }

  async persistNow() {
    sortConfigChronologically(this.config);
    const run = async () => {
      try {
        const res = await saveConfig(this.config);
        const ts = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        if (res && res.savedToDisk) {
          this.updateSaveBadge(`✓ config.json kaydedildi (${ts})`, true);
        } else {
          this.updateSaveBadge('⚠ Diske yazılmadı (baslat.bat kapalı)', false);
        }
      } catch (err) {
        console.error('persist error:', err);
        this.updateSaveBadge('⛔ Kayıt hatası!', false);
        alert('Değişiklikler diske kaydedilemedi! Lütfen "baslat.bat" penceresinin açık olduğundan emin olun.\n\n' + err.message);
      }
    };
    // Serialize all saves through a single promise chain so rapid edits always end with the latest state on disk
    this._persistChain = (this._persistChain || Promise.resolve()).then(run, run);
    return this._persistChain;
  }

  stopPreviewAnim() {
    if (this.previewRaf) {
      cancelAnimationFrame(this.previewRaf);
      this.previewRaf = null;
    }
  }

  renderTab() {
    this.stopPreviewAnim();
    this.body.innerHTML = '';

    const titles = {
      characters: 'Karakterler',
      months: 'Aylar & Anılar (Fotoğraf / Video)',
      music: 'Müzik & Sesler',
      bubbles: 'Konuşma Balonları',
      general: 'Hediye & Başlık',
      trivia: 'Yoldaki Sürpriz Sorular',
      finale: 'Mektup, Jenerik & Final',
      backup: 'Yedekle & Sıfırla'
    };
    this.titleEl.textContent = titles[this.activeTab] || 'Yönetici Paneli';

    // Always make storage mode crystal clear so edits are never accidentally made without server.py
    const smInfo = getStorageModeInfo();
    if (smInfo.mode !== 'file') {
      this.updateSaveBadge('⚠ Diske yazılmadı (baslat.bat kapalı)', false);
      const warn = document.createElement('div');
      warn.className = 'adm-card';
      warn.style.background = '#fff1f0';
      warn.style.borderColor = '#d9534f';
      warn.style.padding = '12px 14px';
      const wp = document.createElement('p');
      wp.className = 'adm-note';
      wp.style.color = '#7a1c1a';
      wp.style.fontWeight = '600';
      wp.style.margin = '0 0 8px 0';
      wp.style.lineHeight = '1.45';
      wp.innerHTML = '⛔ <strong>Şu an DİSKE KAYDEDİLMİYOR!</strong> (<code>server.py</code> / <code>baslat.bat</code> çalışmıyor)<br>Bu pencerede yaptığınız değişiklikler <code>project-data/config.json</code> dosyasına yazılmaz; yenilediğinizde eski hâline döner.<br>Kalıcı kaydetmek için projeyi <strong>baslat.bat</strong> ile açıp <strong>http://localhost:8080</strong> adresinden düzenleyin.';
      warn.appendChild(wp);

      const dlBtn = document.createElement('button');
      dlBtn.className = 'px-btn px-btn-coral px-btn-sm';
      dlBtn.textContent = '💾 Güncel config.json İndir (project-data içine at)';
      dlBtn.addEventListener('click', () => {
        sortConfigChronologically(this.config);
        this.config._savedAt = Date.now();
        const blob = new Blob([JSON.stringify(this.config, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'config.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      });
      warn.appendChild(dlBtn);
      this.body.appendChild(warn);
    } else {
      this.updateSaveBadge('📁 Klasör Modu Aktif', true);
      const okBar = document.createElement('div');
      okBar.style.cssText = 'background:#e8f8ef;border:2px solid #3da374;border-radius:6px;padding:7px 12px;font-size:12px;color:#1e6e49;font-weight:600;margin-bottom:4px;';
      okBar.textContent = '📁 Klasör Modu Aktif: Tüm değişiklikler doğrudan project-data/config.json ve project-data/media/ dosyalarına yazılıyor.';
      this.body.appendChild(okBar);
    }

    if (this.activeTab === 'characters') this.renderCharacters();
    else if (this.activeTab === 'months') this.renderMonths();
    else if (this.activeTab === 'music') this.renderMusic();
    else if (this.activeTab === 'bubbles') this.renderBubbles();
    else if (this.activeTab === 'general') this.renderGeneral();
    else if (this.activeTab === 'trivia') this.renderTrivia();
    else if (this.activeTab === 'finale') this.renderFinale();
    else if (this.activeTab === 'backup') this.renderBackup();
  }

  // ==================== TAB 1: CHARACTERS ====================
  renderCharacters() {
    const info = document.createElement('p');
    info.className = 'adm-note';
    info.textContent = 'İki karakterin ismini, saçını, tenini, kıyafet renklerini ve aksesuarlarını anlık önizlemeyle değiştirebilirsiniz. İsterseniz özel bir PNG/GIF görsel de yükleyebilirsiniz.';
    this.body.appendChild(info);

    const grid = document.createElement('div');
    grid.className = 'adm-grid-2';
    this.body.appendChild(grid);

    const previewCanvases = [];

    this.config.characters.forEach((ch, idx) => {
      const card = document.createElement('div');
      card.className = 'adm-card';
      const title = document.createElement('h3');
      title.textContent = idx === 0 ? '1. Karakter (Hediye Veren)' : '2. Karakter (Hediye Alan)';
      card.appendChild(title);

      // Live preview canvas (idle + walking)
      const pbox = document.createElement('div');
      pbox.className = 'adm-preview-box';
      const cIdle = document.createElement('canvas');
      cIdle.width = 110; cIdle.height = 130;
      const cWalk = document.createElement('canvas');
      cWalk.width = 110; cWalk.height = 130;
      pbox.appendChild(cIdle);
      pbox.appendChild(cWalk);
      card.appendChild(pbox);
      previewCanvases.push({ ch, cIdle, cWalk });

      // Name
      const nameF = this.makeField('İsim', 'text', ch.name, (val) => {
        ch.name = val;
        this.persist();
      });
      card.appendChild(nameF);

      // Hair style & Accessory row
      const row = document.createElement('div');
      row.className = 'adm-row';
      row.appendChild(this.makeSelect('Saç Stili', HAIR_STYLES, ch.hairStyle, (val) => {
        ch.hairStyle = val;
        this.persist();
      }));
      row.appendChild(this.makeSelect('Aksesuar', ACCESSORIES, ch.accessory, (val) => {
        ch.accessory = val;
        this.persist();
      }));
      card.appendChild(row);

      // Color pickers
      const colRow = document.createElement('div');
      colRow.className = 'adm-color-row';
      const colors = [
        ['hair', 'Saç'],
        ['skin', 'Ten'],
        ['top', 'Üst / Ceket'],
        ['pants', 'Alt'],
        ['shoes', 'Ayakkabı'],
        ['accessoryColor', 'Aksesuar'],
        ['blush', 'Yanak']
      ];
      colors.forEach(([key, label]) => {
        const wrap = document.createElement('label');
        wrap.className = 'adm-color-item';
        const inp = document.createElement('input');
        inp.type = 'color';
        inp.value = ch[key] || '#ffffff';
        inp.addEventListener('input', () => {
          ch[key] = inp.value;
          if (key === 'top') delete ch.topShade;
          this.persist();
        });
        wrap.appendChild(inp);
        const sp = document.createElement('span');
        sp.textContent = label;
        wrap.appendChild(sp);
        colRow.appendChild(wrap);
      });
      card.appendChild(colRow);

      // Custom sprite upload
      const actions = document.createElement('div');
      actions.className = 'adm-actions-inline';
      const upLabel = document.createElement('label');
      upLabel.className = 'adm-upload-btn';
      upLabel.textContent = ch.customSpriteId ? '🖼️ Özel Görseli Değiştir' : '🖼️ Özel PNG/GIF Yükle';
      const fileInp = document.createElement('input');
      fileInp.type = 'file';
      fileInp.accept = 'image/*';
      fileInp.addEventListener('change', async () => {
        const file = fileInp.files?.[0];
        if (!file) return;
        const id = ch.customSpriteId || makeId('sprite');
        await putMediaBlob(id, file, file.type, file.name);
        invalidateCustomSprite(id);
        ch.customSpriteId = id;
        await preloadCharacterSprites(this.config.characters);
        await this.persist();
        this.renderTab();
      });
      upLabel.appendChild(fileInp);
      actions.appendChild(upLabel);

      if (ch.customSpriteId) {
        const rmBtn = document.createElement('button');
        rmBtn.className = 'adm-btn-danger';
        rmBtn.textContent = 'Piksel Karaktere Dön';
        rmBtn.addEventListener('click', async () => {
          await deleteMedia(ch.customSpriteId);
          invalidateCustomSprite(ch.customSpriteId);
          ch.customSpriteId = null;
          await this.persist();
          this.renderTab();
        });
        actions.appendChild(rmBtn);
      }
      card.appendChild(actions);

      grid.appendChild(card);
    });

    // Animated preview loop
    const animate = () => {
      this.previewFrame++;
      const t = this.previewFrame * 0.08;
      for (const { ch, cIdle, cWalk } of previewCanvases) {
        const ctx1 = cIdle.getContext('2d');
        ctx1.clearRect(0, 0, cIdle.width, cIdle.height);
        drawCharacter(ctx1, ch, { x: 55, y: 112, scale: 3.1, facing: 1, isWalking: false, frame: this.previewFrame, showName: true });

        const ctx2 = cWalk.getContext('2d');
        ctx2.clearRect(0, 0, cWalk.width, cWalk.height);
        drawCharacter(ctx2, ch, { x: 55, y: 112, scale: 3.1, facing: 1, isWalking: true, walkPhase: t * 1.4, frame: this.previewFrame });
      }
      this.previewRaf = requestAnimationFrame(animate);
    };
    preloadCharacterSprites(this.config.characters).then(() => {
      this.previewRaf = requestAnimationFrame(animate);
    });
  }

  // ==================== TAB 2: MONTHS & PHOTOS ====================
  renderMonths() {
    const strip = document.createElement('div');
    strip.className = 'adm-months-strip';
    for (let i = 0; i < 12; i++) {
      const b = document.createElement('button');
      b.className = 'adm-month-pill' + (i === this.selectedMonth ? ' active' : '');
      b.textContent = `${getMonthShort(this.config, i)} (${this.config.months[i].memories.length})`;
      b.addEventListener('click', () => {
        this.selectedMonth = i;
        this.renderTab();
      });
      strip.appendChild(b);
    }
    this.body.appendChild(strip);

    const m = this.config.months[this.selectedMonth];
    const headerCard = document.createElement('div');
    headerCard.className = 'adm-card';
    const h3 = document.createElement('h3');
    h3.textContent = `${getMonthName(this.config, m.index)} ${this.config.meta.year} — Bölüm ${m.index + 1}`;
    headerCard.appendChild(h3);

    const topRow = document.createElement('div');
    topRow.className = 'adm-row';
    topRow.appendChild(this.makeField('Ay İsmi (Tabela / Takvim)', 'text', m.name || TR_MONTHS[m.index], (val) => {
      const trimmed = val.trim();
      m.name = (trimmed && trimmed !== TR_MONTHS[m.index]) ? trimmed : '';
      h3.textContent = `${getMonthName(this.config, m.index)} ${this.config.meta.year} — Bölüm ${m.index + 1}`;
      const pills = strip.querySelectorAll('.adm-month-pill');
      if (pills[m.index]) pills[m.index].textContent = `${getMonthShort(this.config, m.index)} (${m.memories.length})`;
      this.schedulePersist();
    }));
    topRow.appendChild(this.makeField('Ay Alt Başlığı', 'text', m.subtitle || '', (val) => {
      m.subtitle = val;
      this.schedulePersist();
    }));
    topRow.appendChild(this.makeSelect(
      'Varsayılan Çoklu Anı Görünümü',
      [
        ['sequential', 'Sırasıyla Göster (‹ ›)'],
        ['combined', 'Birleşik Göster (Tek Fotoğraf Gibi)']
      ],
      this.config.meta.multiMemoryMode || 'sequential',
      (val) => {
        this.config.meta.multiMemoryMode = val;
        this.persist();
        this.renderTab();
      }
    ));
    headerCard.appendChild(topRow);

    // Special month toggle & poem editor
    const specialRow = document.createElement('div');
    specialRow.className = 'adm-special-row';
    specialRow.style.marginTop = '10px';
    specialRow.style.padding = '10px 12px';
    specialRow.style.borderRadius = '8px';
    specialRow.style.background = m.isSpecial ? 'rgba(255, 224, 130, 0.16)' : 'rgba(255, 255, 255, 0.04)';
    specialRow.style.border = m.isSpecial ? '1px solid rgba(255, 210, 90, 0.55)' : '1px solid rgba(255, 255, 255, 0.1)';

    const specialLabel = document.createElement('label');
    specialLabel.style.display = 'flex';
    specialLabel.style.alignItems = 'center';
    specialLabel.style.gap = '8px';
    specialLabel.style.cursor = 'pointer';
    specialLabel.style.fontWeight = '600';
    const specialCb = document.createElement('input');
    specialCb.type = 'checkbox';
    specialCb.checked = !!m.isSpecial;
    specialCb.addEventListener('change', () => {
      m.isSpecial = specialCb.checked;
      this.persist();
      this.renderTab();
    });
    const specialSpan = document.createElement('span');
    specialSpan.textContent = '✨ Özel Ay Olarak İşaretle (Haritada ışık saçar, anı kutuları hediye kutusu olur, şiir eklenebilir)';
    specialLabel.appendChild(specialCb);
    specialLabel.appendChild(specialSpan);
    specialRow.appendChild(specialLabel);

    if (m.isSpecial) {
      const poemWrap = document.createElement('div');
      poemWrap.style.marginTop = '10px';
      poemWrap.appendChild(this.makeField(
        'Özel Ay Şiiri (Sadece şiir yazılıp fotoğraf/video eklenmezse takvim yerine şiir gözükür)',
        'textarea',
        m.poem || '',
        (val) => {
          m.poem = val;
          this.schedulePersist();
        }
      ));
      specialRow.appendChild(poemWrap);
    }
    headerCard.appendChild(specialRow);

    const addBar = document.createElement('div');
    addBar.className = 'adm-actions-inline';
    const addBtn = document.createElement('button');
    addBtn.className = 'px-btn px-btn-mint px-btn-sm';
    addBtn.textContent = '+ Yeni Anı Ekle';
    addBtn.addEventListener('click', async () => {
      const maxDay = MONTH_DAYS_2026[m.index];
      const used = new Set(m.memories.map(x => Number(x.day)));
      let pickDay = 1;
      for (let d = 1; d <= maxDay; d++) {
        if (!used.has(d)) { pickDay = d; break; }
      }
      m.memories.push({
        id: makeId(`m-${m.index}`),
        day: pickDay,
        type: 'photo',
        caption: 'Yeni bir anı ♥',
        mediaId: null,
        scene: m.season === 'rain' ? 'autumn' : m.season
      });
      await this.persist();
      this.renderTab();
    });
    addBar.appendChild(addBtn);

    const note = document.createElement('span');
    note.className = 'adm-note';
    const smInfo = getStorageModeInfo();
    note.textContent = smInfo.mode === 'file'
      ? '📁 Yüklenen tüm dosya ve değişiklikler doğrudan "project-data/" klasörüne kaydedilir ve silinince diskten silinir.'
      : (smInfo.mode === 'static'
        ? '🌐 Canlı mod: Veriler "project-data/" klasöründen okunuyor. Kalıcı kayıt için yerel sunucuyu (baslat.bat) kullanın.'
        : 'Yüklediğiniz fotoğraf ve videolar tarayıcınızda (IndexedDB) saklanır. Diske kaydetmek için baslat.bat ile açın.');
    addBar.appendChild(note);
    headerCard.appendChild(addBar);
    this.body.appendChild(headerCard);

    // Per-day display mode selector for days with 2+ memories!
    if (!m.dayModes || typeof m.dayModes !== 'object') m.dayModes = {};
    const dayCounts = new Map();
    for (const mem of m.memories) {
      const d = Number(mem.day);
      dayCounts.set(d, (dayCounts.get(d) || 0) + 1);
    }
    const multiDays = [...dayCounts.entries()].filter(([, c]) => c > 1).sort((a, b) => a[0] - b[0]);
    if (multiDays.length > 0) {
      const modeCard = document.createElement('div');
      modeCard.className = 'adm-card';
      modeCard.innerHTML = '<h3>Aynı Gündeki Çoklu Anı Ayarları</h3>';
      const mn = document.createElement('p');
      mn.className = 'adm-note';
      mn.textContent = 'Bu ayda aynı günde birden fazla anı bulunan günler için nasıl gösterileceğini seçebilirsiniz (hem takvimde hem indirilen videoda uygulanır).';
      modeCard.appendChild(mn);

      const mRow = document.createElement('div');
      mRow.className = 'adm-row';
      for (const [d, c] of multiDays) {
        const currentMode = m.dayModes[String(d)] || this.config.meta.multiMemoryMode || 'sequential';
        mRow.appendChild(this.makeSelect(
          `${d} ${TR_MONTHS[m.index]} (${c} anı)`,
          [
            ['sequential', 'Sırasıyla Göster (‹ ›)'],
            ['combined', 'Birleşik (Tek Fotoğraf Gibi)']
          ],
          currentMode,
          (val) => {
            m.dayModes[String(d)] = val;
            this.persist();
          }
        ));
      }
      modeCard.appendChild(mRow);
      this.body.appendChild(modeCard);
    }

    // Memory cards
    const list = document.createElement('div');
    list.className = 'adm-mem-list';

    m.memories.sort((a, b) => Number(a.day) - Number(b.day));
    m.memories.forEach((mem, mi) => {
      const card = document.createElement('div');
      card.className = 'adm-mem-card';

      const thumb = document.createElement('div');
      thumb.className = 'adm-mem-thumb';
      if (mem.type === 'poem') {
        thumb.style.background = 'linear-gradient(180deg,#fffdf4,#ffefc2)';
        thumb.style.color = '#3b2c2e';
        thumb.style.padding = '10px';
        thumb.style.textAlign = 'center';
        thumb.style.whiteSpace = 'pre-wrap';
        thumb.style.fontSize = '12px';
        thumb.style.border = '2px solid #c99223';
        thumb.textContent = mem.poem && mem.poem.trim()
          ? `📜 ${mem.poem.trim().slice(0, 72)}${mem.poem.trim().length > 72 ? '…' : ''}`
          : '📜 Şiir Anısı (Metin yazılmadı)';
      } else if (mem.mediaId && mem.type === 'video') {
        const v = document.createElement('video');
        v.muted = true; v.controls = true;
        getMediaUrl(mem.mediaId).then(u => { if (u) v.src = u; });
        thumb.appendChild(v);
      } else if (mem.mediaId) {
        const img = document.createElement('img');
        getMediaUrl(mem.mediaId).then(u => { if (u) img.src = u; });
        thumb.appendChild(img);
      } else if (mem.type === 'video') {
        thumb.style.background = 'linear-gradient(180deg,#5695cc,#7db2de)';
        thumb.textContent = '🎬 Örnek Video (Yüklenmemiş)';
      } else {
        const ph = document.createElement('canvas');
        ph.width = 240; ph.height = 150;
        drawScenePlaceholder(ph, mem.scene || (m.season === 'rain' ? 'autumn' : m.season), this.config.characters[0], this.config.characters[1]);
        ph.style.width = '100%';
        ph.style.height = '100%';
        ph.style.imageRendering = 'pixelated';
        thumb.appendChild(ph);
      }
      card.appendChild(thumb);

      // Upload & Remove actions (hidden for poem type)
      const act = document.createElement('div');
      act.className = 'adm-actions-inline';
      if (mem.type !== 'poem') {
        const up = document.createElement('label');
        up.className = 'adm-upload-btn';
        up.textContent = mem.type === 'video' ? '🎬 Video Yükle' : '📷 Fotoğraf Yükle';
        const finp = document.createElement('input');
        finp.type = 'file';
        finp.accept = mem.type === 'video' ? 'video/*' : 'image/*';
        finp.addEventListener('change', async () => {
          const file = finp.files?.[0];
          if (!file) return;
          const id = mem.mediaId || makeId('media');
          await putMediaBlob(id, file, file.type, file.name);
          mem.mediaId = id;
          if (file.type.startsWith('video/')) mem.type = 'video';
          else mem.type = 'photo';
          await this.persist();
          this.renderTab();
        });
        up.appendChild(finp);
        act.appendChild(up);

        if (mem.mediaId) {
          const clr = document.createElement('button');
          clr.className = 'adm-btn-secondary';
          clr.textContent = 'Kaldır';
          clr.addEventListener('click', async () => {
            await deleteMedia(mem.mediaId);
            mem.mediaId = null;
            await this.persist();
            this.renderTab();
          });
          act.appendChild(clr);
        }
      }

      const dupDayBtn = document.createElement('button');
      dupDayBtn.className = 'adm-btn-secondary';
      dupDayBtn.textContent = '+ Aynı Güne';
      dupDayBtn.title = 'Bu güne bir fotoğraf/anı daha ekle';
      dupDayBtn.addEventListener('click', async () => {
        m.memories.push({
          id: makeId(`m-${m.index}`),
          day: Number(mem.day),
          type: 'photo',
          caption: 'Aynı günden bir anı daha ♥',
          mediaId: null,
          scene: mem.scene || (m.season === 'rain' ? 'autumn' : m.season)
        });
        await this.persist();
        this.renderTab();
      });
      act.appendChild(dupDayBtn);

      const del = document.createElement('button');
      del.className = 'adm-btn-danger';
      del.textContent = 'Sil';
      del.addEventListener('click', async () => {
        if (mem.mediaId) await deleteMedia(mem.mediaId);
        m.memories.splice(mi, 1);
        await this.persist();
        this.renderTab();
      });
      act.appendChild(del);
      card.appendChild(act);

      // Day, Type, Scene
      const r = document.createElement('div');
      r.className = 'adm-row';
      r.appendChild(this.makeNumberField('Gün', mem.day, 1, MONTH_DAYS_2026[m.index], (val) => {
        mem.day = val;
        this.persist();
      }));
      r.appendChild(this.makeSelect('Tür', [['photo', 'Fotoğraf'], ['video', 'Video'], ['poem', 'Şiir']], mem.type, (val) => {
        mem.type = val;
        this.persist();
        this.renderTab();
      }));
      r.appendChild(this.makeSelect('Varsayılan Sahne', SCENES, mem.scene || 'spring', (val) => {
        mem.scene = val;
        this.persist();
        this.renderTab();
      }));
      card.appendChild(r);

      // Special day checkbox (gift box look on calendar even in normal months!)
      const spDayLabel = document.createElement('label');
      spDayLabel.style.display = 'flex';
      spDayLabel.style.alignItems = 'center';
      spDayLabel.style.gap = '8px';
      spDayLabel.style.margin = '6px 0';
      spDayLabel.style.cursor = 'pointer';
      spDayLabel.style.fontSize = '13px';
      spDayLabel.style.fontWeight = '600';
      const spDayCb = document.createElement('input');
      spDayCb.type = 'checkbox';
      spDayCb.checked = !!mem.isSpecialDay;
      spDayCb.addEventListener('change', () => {
        mem.isSpecialDay = spDayCb.checked;
        this.persist();
      });
      const spDayTxt = document.createElement('span');
      spDayTxt.textContent = '🎁 Özel Gün (Takvimde sürpriz hediye kutusu gibi görünür)';
      spDayLabel.appendChild(spDayCb);
      spDayLabel.appendChild(spDayTxt);
      card.appendChild(spDayLabel);

      if (mem.type === 'poem') {
        card.appendChild(this.makeTextarea('📜 Şiir Metni', mem.poem || '', (val) => {
          mem.poem = val;
          this.schedulePersist();
        }));
      } else {
        // Caption (hidden for poems)
        card.appendChild(this.makeTextarea('Anı Notu / Açıklama', mem.caption || '', (val) => {
          mem.caption = val;
          this.persist();
        }));
      }

      list.appendChild(card);
    });

    this.body.appendChild(list);
  }

  // ==================== TAB: MUSIC & SOUND ====================
  renderMusic() {
    const meta = this.config.meta;
    if (!Array.isArray(this.config.audioTracks)) this.config.audioTracks = [];

    // 1. Default Background Music Card
    const bgCard = document.createElement('div');
    bgCard.className = 'adm-card';
    bgCard.innerHTML = '<h3>1. Varsayılan Arka Plan Müziği</h3>';

    const bgToggle = document.createElement('label');
    bgToggle.style.display = 'inline-flex';
    bgToggle.style.alignItems = 'center';
    bgToggle.style.gap = '8px';
    bgToggle.style.fontSize = '13px';
    bgToggle.style.fontWeight = '500';
    bgToggle.style.cursor = 'pointer';
    const bgChk = document.createElement('input');
    bgChk.type = 'checkbox';
    bgChk.checked = Boolean(meta.disableDefaultBgm);
    bgChk.addEventListener('change', () => {
      meta.disableDefaultBgm = bgChk.checked;
      this.persist();
    });
    bgToggle.appendChild(bgChk);
    bgToggle.appendChild(document.createTextNode('Dahili müzik kutusu melodisini kapat (yüklediğim genel şarkı ve ay şarkıları çalmaya devam eder)'));
    bgCard.appendChild(bgToggle);

    const bgAct = document.createElement('div');
    bgAct.className = 'adm-actions-inline';
    const bgUp = document.createElement('label');
    bgUp.className = 'adm-upload-btn';
    bgUp.textContent = meta.musicUrlId ? '🎵 Genel Şarkıyı Değiştir' : '🎵 Genel Özel Müzik Yükle (MP3/WAV/OGG)';
    const bgInp = document.createElement('input');
    bgInp.type = 'file';
    bgInp.accept = 'audio/*';
    bgInp.addEventListener('change', async () => {
      const file = bgInp.files?.[0];
      if (!file) return;
      const id = meta.musicUrlId || makeId('music');
      await putMediaBlob(id, file, file.type, file.name);
      meta.musicUrlId = id;
      await this.persist();
      this.renderTab();
    });
    bgUp.appendChild(bgInp);
    bgAct.appendChild(bgUp);

    if (meta.musicUrlId) {
      const bgRm = document.createElement('button');
      bgRm.className = 'adm-btn-danger';
      bgRm.textContent = 'Varsayılan Müzik Kutusuna Dön';
      bgRm.addEventListener('click', async () => {
        await deleteMedia(meta.musicUrlId);
        meta.musicUrlId = null;
        await this.persist();
        this.renderTab();
      });
      bgAct.appendChild(bgRm);
    }
    bgCard.appendChild(bgAct);

    if (meta.musicUrlId) {
      const au = document.createElement('audio');
      au.controls = true;
      au.style.width = '100%';
      getMediaUrl(meta.musicUrlId).then(u => { if (u) au.src = u; });
      bgCard.appendChild(au);
    }
    this.body.appendChild(bgCard);

    // 2. Month-Range Tracks Card
    const rangeCard = document.createElement('div');
    rangeCard.className = 'adm-card';
    const rh = document.createElement('h3');
    rh.textContent = '2. Aylar Arası Özel Şarkılar';
    const addTrackBtn = document.createElement('button');
    addTrackBtn.className = 'px-btn px-btn-mint px-btn-sm';
    addTrackBtn.textContent = '+ Yeni Ay Şarkısı Ekle';
    addTrackBtn.addEventListener('click', async () => {
      this.config.audioTracks.push({
        id: makeId('trk'),
        enabled: true,
        name: 'Özel Şarkımız',
        startMonth: 0,
        endMonth: 2,
        mediaId: null,
        fileName: ''
      });
      await this.persist();
      this.renderTab();
    });
    rh.appendChild(addTrackBtn);
    rangeCard.appendChild(rh);

    const rNote = document.createElement('p');
    rNote.className = 'adm-note';
    rNote.textContent = 'Belirlediğiniz aylar arasına gelindiğinde arka plan müziği otomatik durdurulur ve yüklediğiniz şarkı çalar. Şarkı biterse otomatik başa sarar.';
    rangeCard.appendChild(rNote);

    const monthOpts = TR_MONTHS.map((n, i) => [String(i), `${i + 1}. ${n}`]);

    if (this.config.audioTracks.length === 0) {
      const emp = document.createElement('p');
      emp.className = 'adm-note';
      emp.textContent = 'Henüz aylar arası özel şarkı eklenmedi.';
      rangeCard.appendChild(emp);
    }

    // Keep month-range songs chronologically sorted
    sortConfigChronologically(this.config);

    this.config.audioTracks.forEach((tr, idx) => {
      const item = document.createElement('div');
      item.className = 'adm-mem-card';

      const ih = document.createElement('div');
      ih.style.display = 'flex';
      ih.style.alignItems = 'center';
      ih.style.justifyContent = 'space-between';
      ih.style.gap = '10px';
      const lbl = document.createElement('strong');
      lbl.style.fontSize = '13px';
      lbl.style.color = '#c8563f';
      const sM = Math.min(Number(tr.startMonth) || 0, Number(tr.endMonth) || 0);
      const eM = Math.max(Number(tr.startMonth) || 0, Number(tr.endMonth) || 0);
      lbl.textContent = `Şarkı #${idx + 1} • ${TR_MONTHS[sM]}${sM !== eM ? ` → ${TR_MONTHS[eM]}` : ''}`;
      ih.appendChild(lbl);

      const right = document.createElement('div');
      right.className = 'adm-actions-inline';
      const tog = document.createElement('label');
      tog.style.display = 'inline-flex';
      tog.style.alignItems = 'center';
      tog.style.gap = '5px';
      tog.style.fontSize = '12px';
      tog.style.cursor = 'pointer';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = tr.enabled !== false;
      chk.addEventListener('change', () => {
        tr.enabled = chk.checked;
        this.persist();
      });
      tog.appendChild(chk);
      tog.appendChild(document.createTextNode('Aktif'));
      right.appendChild(tog);

      const del = document.createElement('button');
      del.className = 'adm-btn-danger';
      del.textContent = 'Sil';
      del.addEventListener('click', async () => {
        if (tr.mediaId) await deleteMedia(tr.mediaId);
        this.config.audioTracks.splice(idx, 1);
        await this.persist();
        this.renderTab();
      });
      right.appendChild(del);
      ih.appendChild(right);
      item.appendChild(ih);

      const row = document.createElement('div');
      row.className = 'adm-row';
      row.appendChild(this.makeField('Şarkı Notu / Adı', 'text', tr.name || '', (v) => { tr.name = v; this.persist(); }));
      row.appendChild(this.makeSelect('Başlangıç Ayı', monthOpts, String(tr.startMonth ?? 0), async (v) => { tr.startMonth = Number(v); await this.persist(); this.renderTab(); }));
      row.appendChild(this.makeSelect('Bitiş Ayı', monthOpts, String(tr.endMonth ?? 0), async (v) => { tr.endMonth = Number(v); await this.persist(); this.renderTab(); }));
      item.appendChild(row);

      const act = document.createElement('div');
      act.className = 'adm-actions-inline';
      const up = document.createElement('label');
      up.className = 'adm-upload-btn';
      up.textContent = tr.mediaId ? `🔄 Değiştir${tr.fileName ? ` (${tr.fileName})` : ''}` : '🎵 Ses Dosyası Yükle';
      const finp = document.createElement('input');
      finp.type = 'file';
      finp.accept = 'audio/*';
      finp.addEventListener('change', async () => {
        const file = finp.files?.[0];
        if (!file) return;
        const id = tr.mediaId || makeId('trk-audio');
        await putMediaBlob(id, file, file.type, file.name);
        tr.mediaId = id;
        tr.fileName = file.name.slice(0, 28);
        await this.persist();
        this.renderTab();
      });
      up.appendChild(finp);
      act.appendChild(up);
      item.appendChild(act);

      if (tr.mediaId) {
        const au = document.createElement('audio');
        au.controls = true;
        au.style.width = '100%';
        getMediaUrl(tr.mediaId).then(u => { if (u) au.src = u; });
        item.appendChild(au);
      }

      rangeCard.appendChild(item);
    });
    this.body.appendChild(rangeCard);

    // 3. Exported Recap Video Song Card
    const expCard = document.createElement('div');
    expCard.className = 'adm-card';
    expCard.innerHTML = '<h3>3. İndirilen Video Müziği (VİDEOMUZU KAYDET)</h3>';
    const eNote = document.createElement('p');
    eNote.className = 'adm-note';
    eNote.textContent = 'Finaldeki "VİDEOMUZU KAYDET" ile indirilen videoya eklenecek şarkıyı buradan yükleyebilirsiniz. Videodaki gerçek video anılarına gelindiğinde bu şarkı otomatik durdurulup videonun kendi sesi çalar; video bitince fotoğraflarla birlikte şarkı kaldığı yerden devam eder.';
    expCard.appendChild(eNote);

    const eAct = document.createElement('div');
    eAct.className = 'adm-actions-inline';
    const eUp = document.createElement('label');
    eUp.className = 'adm-upload-btn';
    eUp.textContent = meta.exportMusicId ? `🎬 Video Müziğini Değiştir${meta.exportMusicName ? ` (${meta.exportMusicName})` : ''}` : '🎬 Video İçin Şarkı Yükle (MP3/WAV/OGG)';
    const eInp = document.createElement('input');
    eInp.type = 'file';
    eInp.accept = 'audio/*';
    eInp.addEventListener('change', async () => {
      const file = eInp.files?.[0];
      if (!file) return;
      const id = meta.exportMusicId || makeId('export-music');
      await putMediaBlob(id, file, file.type, file.name);
      meta.exportMusicId = id;
      meta.exportMusicName = file.name.slice(0, 28);
      await this.persist();
      this.renderTab();
    });
    eUp.appendChild(eInp);
    eAct.appendChild(eUp);

    if (meta.exportMusicId) {
      const eRm = document.createElement('button');
      eRm.className = 'adm-btn-danger';
      eRm.textContent = 'Kaldır';
      eRm.addEventListener('click', async () => {
        await deleteMedia(meta.exportMusicId);
        meta.exportMusicId = null;
        meta.exportMusicName = '';
        await this.persist();
        this.renderTab();
      });
      eAct.appendChild(eRm);
    }
    expCard.appendChild(eAct);

    if (meta.exportMusicId) {
      const au = document.createElement('audio');
      au.controls = true;
      au.style.width = '100%';
      getMediaUrl(meta.exportMusicId).then(u => { if (u) au.src = u; });
      expCard.appendChild(au);
    }
    this.body.appendChild(expCard);

    // 4. Pre-rendered Recap MP4 (Instant & 100% reliable download on iPhone!)
    const preCard = document.createElement('div');
    preCard.className = 'adm-card';
    preCard.innerHTML = '<h3>4. Hazır Final Videosu (iPhone İçin Sorunsuz İndirme)</h3>';
    const preNote = document.createElement('p');
    preNote.className = 'adm-note';
    preNote.textContent = 'iPhone Safari tarayıcıda uzun video kaydederken takılabiliyor. Videoyu bilgisayarınızda bir kez oluşturup "project-data/recap.mp4" olarak kaydederseniz, iPhone dahil tüm cihazlardan "VİDEOMUZU KAYDET" dendiğinde anında ve hatasız indirilir.';
    preCard.appendChild(preNote);

    const preStatus = document.createElement('p');
    preStatus.className = 'adm-note';
    preStatus.style.fontWeight = '600';
    preStatus.textContent = 'Kontrol ediliyor...';
    preCard.appendChild(preStatus);

    const preAct = document.createElement('div');
    preAct.className = 'adm-actions-inline';

    const genBtn = document.createElement('button');
    genBtn.className = 'px-btn px-btn-mint px-btn-sm';
    genBtn.textContent = '🎬 Bilgisayarda Oluştur & Klasöre Kaydet';
    genBtn.addEventListener('click', async () => {
      if (getStorageModeInfo().mode !== 'file') {
        alert('Bu özellik için projeyi baslat.bat ile açmış olmalısınız.');
        return;
      }
      genBtn.disabled = true;
      const overlay = document.getElementById('export-overlay');
      const statusEl = document.getElementById('export-status');
      const barEl = document.getElementById('export-bar-fill');
      const actionsEl = document.getElementById('export-actions');
      if (overlay) overlay.classList.remove('hidden');
      if (actionsEl) actionsEl.classList.add('hidden');
      try {
        const res = await exportRecapVideo(this.config, (pct, label) => {
          genBtn.textContent = `${label || 'HAZIRLANIYOR'} %${pct}`;
          if (statusEl) statusEl.textContent = `${label || 'HAZIRLANIYOR'} • %${pct}`;
          if (barEl) barEl.style.width = `${Math.max(1, Math.min(100, pct))}%`;
        }, { skipAutoDownload: true });
        if (res && res.blob) {
          preStatus.textContent = 'project-data/recap.mp4 dosyasına kaydediliyor...';
          await uploadPrebuiltRecap(res.blob);
          const mb = (res.blob.size / (1024 * 1024)).toFixed(1);
          preStatus.style.color = '#1e6e49';
          preStatus.textContent = `✓ Hazır video kaydedildi: project-data/recap.mp4 (${mb} MB). GitHub'a push ettiğinizde iPhone'dan anında indirilir!`;
        }
      } catch (err) {
        preStatus.style.color = '#b84230';
        preStatus.textContent = 'Hata: ' + err.message;
      } finally {
        if (overlay) overlay.classList.add('hidden');
        genBtn.disabled = false;
        genBtn.textContent = '🎬 Bilgisayarda Oluştur & Klasöre Kaydet';
      }
    });
    preAct.appendChild(genBtn);

    const upLbl = document.createElement('label');
    upLbl.className = 'adm-upload-btn';
    upLbl.textContent = '⬆ Hazır MP4 Yükle';
    const upInp = document.createElement('input');
    upInp.type = 'file';
    upInp.accept = 'video/mp4,video/*';
    upInp.addEventListener('change', async () => {
      const f = upInp.files?.[0];
      if (!f) return;
      try {
        await uploadPrebuiltRecap(f);
        this.renderTab();
      } catch (err) {
        alert(err.message);
      }
    });
    upLbl.appendChild(upInp);
    preAct.appendChild(upLbl);

    const delPreBtn = document.createElement('button');
    delPreBtn.className = 'adm-btn-danger hidden';
    delPreBtn.textContent = 'Hazır Videoyu Sil';
    delPreBtn.addEventListener('click', async () => {
      await deletePrebuiltRecap();
      this.renderTab();
    });
    preAct.appendChild(delPreBtn);
    preCard.appendChild(preAct);
    this.body.appendChild(preCard);

    getPrebuiltRecapInfo().then((info) => {
      if (info.exists) {
        const mb = info.size ? ` (${(info.size / (1024 * 1024)).toFixed(1)} MB)` : '';
        preStatus.style.color = '#1e6e49';
        preStatus.textContent = `✓ Hazır video mevcut: project-data/recap.mp4${mb} — iPhone ve tüm cihazlarda anında indirilir!`;
        delPreBtn.classList.remove('hidden');
      } else {
        preStatus.style.color = '#7a5210';
        preStatus.textContent = 'Henüz hazır video oluşturulmadı. Bilgisayarda bir kez oluşturmanız önerilir.';
      }
    });
  }

  // ==================== TAB: SPEECH BUBBLES ====================
  renderBubbles() {
    if (!Array.isArray(this.config.speechBubbles)) this.config.speechBubbles = [];

    const info = document.createElement('p');
    info.className = 'adm-note';
    info.textContent = 'Haritada yürürken hangi noktada, hangi karakterin ne söyleyeceğini buradan ayarlayabilirsiniz. "Kaydet ve Oyna" dediğinizde anında aktif olur.';
    this.body.appendChild(info);

    const addBtn = document.createElement('button');
    addBtn.className = 'px-btn px-btn-mint px-btn-sm';
    addBtn.textContent = '+ Yeni Konuşma Balonu Ekle';
    addBtn.style.alignSelf = 'flex-start';
    addBtn.addEventListener('click', async () => {
      this.config.speechBubbles.push({
        id: makeId('sb'),
        enabled: true,
        trigger: 'arrive',
        monthIndex: 0,
        speaker: 'p2',
        text: 'Buraya çok güzel bir anı yazalım! ♥'
      });
      await this.persist();
      this.renderTab();
    });
    this.body.appendChild(addBtn);

    const p1Name = this.config.characters[0]?.name || '1. Karakter';
    const p2Name = this.config.characters[1]?.name || '2. Karakter';
    const speakerOpts = [
      ['p1', p1Name],
      ['p2', p2Name],
      ['both', 'İkisi (Ortada)']
    ];
    const triggerOpts = [
      ['before', 'Bu aydan hemen önce'],
      ['arrive', 'Bu aya vardığımızda'],
      ['after', 'Bu aydan hemen sonra'],
      ['between', 'İki ayın tam ortasında']
    ];

    if (this.config.speechBubbles.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'adm-card';
      empty.innerHTML = '<p class="adm-note">Henüz konuşma balonu eklenmedi. Yukarıdaki butonla ekleyebilirsiniz.</p>';
      this.body.appendChild(empty);
      return;
    }

    // Keep speech bubbles strictly chronologically ordered (month -> before/arrive/after/between)
    sortConfigChronologically(this.config);
    const triggerBadge = {
      before: 'Öncesi',
      arrive: 'Varışta',
      after: 'Sonrası',
      between: 'Arasında'
    };

    this.config.speechBubbles.forEach((b, idx) => {
      const card = document.createElement('div');
      card.className = 'adm-card';

      const h = document.createElement('h3');
      const mIdx = Math.max(0, Math.min(11, Number(b.monthIndex) || 0));
      const locLabel = b.trigger === 'between'
        ? `${TR_MONTHS[mIdx]} ↔ ${mIdx < 11 ? TR_MONTHS[mIdx + 1] : 'Final'}`
        : `${TR_MONTHS[mIdx]} • ${triggerBadge[b.trigger] || 'Varışta'}`;
      h.textContent = `#${idx + 1} • ${locLabel}`;
      const right = document.createElement('div');
      right.className = 'adm-actions-inline';

      const tog = document.createElement('label');
      tog.style.display = 'inline-flex';
      tog.style.alignItems = 'center';
      tog.style.gap = '6px';
      tog.style.fontSize = '12px';
      tog.style.fontFamily = 'var(--font-ui)';
      tog.style.color = '#3b3248';
      tog.style.cursor = 'pointer';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = b.enabled !== false;
      chk.addEventListener('change', () => {
        b.enabled = chk.checked;
        this.persist();
      });
      tog.appendChild(chk);
      tog.appendChild(document.createTextNode('Aktif'));
      right.appendChild(tog);

      const del = document.createElement('button');
      del.className = 'adm-btn-danger';
      del.textContent = 'Sil';
      del.addEventListener('click', async () => {
        this.config.speechBubbles.splice(idx, 1);
        await this.persist();
        this.renderTab();
      });
      right.appendChild(del);
      h.appendChild(right);
      card.appendChild(h);

      const monthOpts = TR_MONTHS.map((name, i) => {
        if (b.trigger === 'between') {
          const nextLabel = i < 11 ? TR_MONTHS[i + 1] : 'Final';
          return [String(i), `${name} ↔ ${nextLabel} arası`];
        }
        return [String(i), `${i + 1}. ${name}`];
      });

      const row = document.createElement('div');
      row.className = 'adm-row';
      row.appendChild(this.makeSelect('Ne Zaman Çıksın?', triggerOpts, b.trigger || 'arrive', async (v) => {
        b.trigger = v;
        await this.persist();
        this.renderTab();
      }));
      row.appendChild(this.makeSelect('Hangi Ay / Konum?', monthOpts, String(b.monthIndex ?? 0), async (v) => {
        b.monthIndex = Number(v);
        await this.persist();
        this.renderTab();
      }));
      row.appendChild(this.makeSelect('Hangi Karakter Konuşsun?', speakerOpts, b.speaker || 'both', (v) => {
        b.speaker = v;
        this.persist();
      }));
      card.appendChild(row);

      card.appendChild(this.makeTextarea('Konuşma Balonu Yazısı (İsterseniz alt satır için Enter)', b.text || '', (v) => {
        b.text = v;
        this.schedulePersist();
      }));

      this.body.appendChild(card);
    });
  }

  // ==================== TAB 3: GENERAL ====================
  renderGeneral() {
    const meta = this.config.meta;
    const card = document.createElement('div');
    card.className = 'adm-card';
    card.innerHTML = '<h3>Hediye Kutusu &amp; Başlık Ayarları</h3>';

    const r1 = document.createElement('div');
    r1.className = 'adm-row';
    r1.appendChild(this.makeNumberField('Yıl', meta.year, 2000, 2100, (v) => { meta.year = v; this.persist(); }));
    r1.appendChild(this.makeNumberField('Gelecek Yıl (Final)', meta.nextYear, 2001, 2101, (v) => { meta.nextYear = v; this.persist(); }));
    card.appendChild(r1);

    const r2 = document.createElement('div');
    r2.className = 'adm-row';
    r2.appendChild(this.makeTextarea('Hediye Etiketi (Kime)', meta.giftTo, (v) => { meta.giftTo = v; this.persist(); }));
    r2.appendChild(this.makeField('Hediye Etiketi (Kimden)', 'text', meta.giftFrom, (v) => { meta.giftFrom = v; this.persist(); }));
    card.appendChild(r2);

    card.appendChild(this.makeField('Başlık Alt Yazısı', 'text', meta.titleSub, (v) => { meta.titleSub = v; this.persist(); }));
    card.appendChild(this.makeField('Açılış Konuşma Balonu', 'text', meta.startSpeech, (v) => { meta.startSpeech = v; this.persist(); }));
    card.appendChild(this.makeTextarea('Son Hediye Konuşma Balonu', meta.finalGiftSpeech, (v) => { meta.finalGiftSpeech = v; this.persist(); }));
    this.body.appendChild(card);

    const tip = document.createElement('div');
    tip.className = 'adm-card';
    tip.innerHTML = '<h3>Müzik Ayarları</h3><p class="adm-note">Varsayılan müzik, aylar arası özel şarkılar ve indirilen videonun şarkısı için sol menüdeki <strong>🎵 Müzik &amp; Sesler</strong> sekmesini kullanabilirsiniz.</p>';
    this.body.appendChild(tip);
  }

  // ==================== TAB 4: TRIVIA ====================
  renderTrivia() {
    const addBtn = document.createElement('button');
    addBtn.className = 'px-btn px-btn-mint px-btn-sm';
    addBtn.textContent = '+ Yeni Sürpriz Soru Ekle';
    addBtn.style.alignSelf = 'flex-start';
    addBtn.addEventListener('click', async () => {
      this.config.trivia.push({
        id: makeId('tr'),
        afterMonth: 1,
        intro: 'Dur! Yolda bir şey var...',
        photoCaption: 'Bu günü hatırlıyor musun?',
        question: 'Soru buraya gelecek?',
        options: ['Seçenek 1', 'Seçenek 2', 'Seçenek 3'],
        correctIndex: 0,
        rightMsg: 'Doğru bildin! 😊',
        wrongMsg: 'Emin misin? Bir daha düşün 😉',
        mediaId: null,
        scene: 'spring'
      });
      await this.persist();
      this.renderTab();
    });
    this.body.appendChild(addBtn);

    // Keep trivia strictly chronologically ordered by month transition
    sortConfigChronologically(this.config);

    this.config.trivia.forEach((tr, idx) => {
      const card = document.createElement('div');
      card.className = 'adm-card';
      const h = document.createElement('h3');
      const am = Math.max(0, Math.min(10, Number(tr.afterMonth) || 0));
      h.textContent = `Sürpriz #${idx + 1} • ${TR_MONTHS[am]} → ${TR_MONTHS[am + 1]}`;
      const del = document.createElement('button');
      del.className = 'adm-btn-danger';
      del.textContent = 'Sil';
      del.addEventListener('click', async () => {
        if (tr.mediaId) await deleteMedia(tr.mediaId);
        this.config.trivia.splice(idx, 1);
        await this.persist();
        this.renderTab();
      });
      h.appendChild(del);
      card.appendChild(h);

      const mOpts = TR_MONTHS.slice(0, 11).map((n, i) => [String(i), `${n} → ${TR_MONTHS[i + 1]} arası`]);
      card.appendChild(this.makeSelect('Hangi Aylar Arasında Çıksın?', mOpts, String(tr.afterMonth), async (v) => {
        tr.afterMonth = Number(v);
        await this.persist();
        this.renderTab();
      }));

      const r = document.createElement('div');
      r.className = 'adm-row';
      r.appendChild(this.makeField('Üst Yazı', 'text', tr.intro, (v) => { tr.intro = v; this.persist(); }));
      r.appendChild(this.makeField('Polaroid Alt Yazısı', 'text', tr.photoCaption, (v) => { tr.photoCaption = v; this.persist(); }));
      card.appendChild(r);

      card.appendChild(this.makeField('Soru', 'text', tr.question, (v) => { tr.question = v; this.persist(); }));

      const oRow = document.createElement('div');
      oRow.className = 'adm-row';
      for (let oi = 0; oi < 3; oi++) {
        oRow.appendChild(this.makeField(`Seçenek ${oi + 1}`, 'text', tr.options[oi] || '', (v) => {
          tr.options[oi] = v;
          this.persist();
        }));
      }
      card.appendChild(oRow);

      const cr = document.createElement('div');
      cr.className = 'adm-row';
      cr.appendChild(this.makeSelect('Doğru Cevap', [['0', '1. Seçenek'], ['1', '2. Seçenek'], ['2', '3. Seçenek']], String(tr.correctIndex), (v) => {
        tr.correctIndex = Number(v);
        this.persist();
      }));
      cr.appendChild(this.makeField('Doğru Mesajı', 'text', tr.rightMsg, (v) => { tr.rightMsg = v; this.persist(); }));
      cr.appendChild(this.makeField('Yanlış Mesajı', 'text', tr.wrongMsg, (v) => { tr.wrongMsg = v; this.persist(); }));
      card.appendChild(cr);

      // Photo upload for trivia
      const pAct = document.createElement('div');
      pAct.className = 'adm-actions-inline';
      const up = document.createElement('label');
      up.className = 'adm-upload-btn';
      up.textContent = tr.mediaId ? '📷 Sürpriz Fotoğrafı Değiştir' : '📷 Sürpriz Fotoğrafı Yükle';
      const finp = document.createElement('input');
      finp.type = 'file';
      finp.accept = 'image/*';
      finp.addEventListener('change', async () => {
        const file = finp.files?.[0];
        if (!file) return;
        const id = tr.mediaId || makeId('trivia');
        await putMediaBlob(id, file, file.type, file.name);
        tr.mediaId = id;
        await this.persist();
        this.renderTab();
      });
      up.appendChild(finp);
      pAct.appendChild(up);
      if (tr.mediaId) {
        const clr = document.createElement('button');
        clr.className = 'adm-btn-secondary';
        clr.textContent = 'Görseli Kaldır';
        clr.addEventListener('click', async () => {
          await deleteMedia(tr.mediaId);
          tr.mediaId = null;
          await this.persist();
          this.renderTab();
        });
        pAct.appendChild(clr);
      }
      card.appendChild(pAct);
      this.body.appendChild(card);
    });
  }

  // ==================== TAB 5: FINALE ====================
  renderFinale() {
    const meta = this.config.meta;
    const card = document.createElement('div');
    card.className = 'adm-card';
    card.innerHTML = '<h3>Mektup &amp; Kapanış</h3>';
    card.appendChild(this.makeField('Mektup Başlığı', 'text', meta.letterTitle, (v) => { meta.letterTitle = v; this.persist(); }));
    const bodyF = this.makeTextarea('Mektup İçeriği', meta.letterBody, (v) => { meta.letterBody = v; this.persist(); });
    bodyF.querySelector('textarea').style.minHeight = '160px';
    card.appendChild(bodyF);
    card.appendChild(this.makeField('İmza', 'text', meta.letterSign, (v) => { meta.letterSign = v; this.persist(); }));
    this.body.appendChild(card);

    const c2 = document.createElement('div');
    c2.className = 'adm-card';
    c2.innerHTML = '<h3>Final Turu &amp; Jenerik</h3>';
    c2.appendChild(this.makeField('Harita Turu Başlığı', 'text', meta.tourTitle, (v) => { meta.tourTitle = v; this.persist(); }));
    const cr = document.createElement('div');
    cr.className = 'adm-row';
    cr.appendChild(this.makeField('Jenerik: Müzik', 'text', meta.creditsMusic, (v) => { meta.creditsMusic = v; this.persist(); }));
    cr.appendChild(this.makeField('Jenerik: Özel Efektler', 'text', meta.creditsFx, (v) => { meta.creditsFx = v; this.persist(); }));
    cr.appendChild(this.makeField('Jenerik: Teşekkürler', 'text', meta.creditsThanks, (v) => { meta.creditsThanks = v; this.persist(); }));
    c2.appendChild(cr);
    c2.appendChild(this.makeField('Final Üst Yazı', 'text', meta.endKicker, (v) => { meta.endKicker = v; this.persist(); }));
    this.body.appendChild(c2);
  }

  // ==================== TAB 6: BACKUP ====================
  renderBackup() {
    // Storage mode status card (so user always knows whether files are written to disk)
    const smInfo = getStorageModeInfo();
    const modeCard = document.createElement('div');
    modeCard.className = 'adm-card';
    modeCard.style.background = smInfo.mode === 'file' ? '#eefaf3' : '#fff8e8';
    modeCard.style.borderColor = smInfo.mode === 'file' ? '#3da374' : '#e0a943';
    const modeTitle = document.createElement('h3');
    modeTitle.style.color = smInfo.mode === 'file' ? '#1e6e49' : '#946214';
    modeTitle.textContent = smInfo.mode === 'file'
      ? '📁 Klasör Modu Aktif (project-data/)'
      : (smInfo.mode === 'static' ? '🌐 Canlı Yayın Modu (project-data/ salt-okunur)' : '💾 Tarayıcı Modu (IndexedDB)');
    modeCard.appendChild(modeTitle);
    const modeNote = document.createElement('p');
    modeNote.className = 'adm-note';
    modeNote.textContent = smInfo.mode === 'file'
      ? `Tüm fotoğraf, video, şarkı, karakter, konuşma balonu ve sürpriz sorular doğrudan proje klasöründeki "project-data/" içine gerçek dosya olarak kaydediliyor (${smInfo.mediaCount} medya dosyası). Sildiğiniz dosyalar diskten de silinir. Canlıya (Vercel vb.) alırken bu klasörü birlikte yüklemeniz yeterlidir.`
      : (smInfo.mode === 'static'
        ? 'Şu an canlı (statik) modda çalışıyorsunuz; ziyaretçiler tüm dosyaları "project-data/" klasöründen görüyor. Düzenleme yapıp diske yazmak için yerel bilgisayarda "baslat.bat" dosyasını çalıştırın.'
        : 'Diske gerçek dosya kaydetmek için projeyi "baslat.bat" ile açın. "baslat.bat" ilk açılışta tarayıcıdaki mevcut tüm ayarlarınızı ve fotoğraflarınızı otomatik olarak "project-data/" klasörüne taşıyacaktır.');
    modeCard.appendChild(modeNote);
    this.body.appendChild(modeCard);

    const card = document.createElement('div');
    card.className = 'adm-card';
    card.innerHTML = '<h3>Tam Yedekle &amp; Geri Yükle (JSON)</h3>';
    const note = document.createElement('p');
    note.className = 'adm-note';
    note.textContent = 'Karakterler, tüm aylar, fotoğraflar, videolar, yüklenen tüm şarkılar (genel, aylar arası ve video müziği), konuşma balonları, sürpriz sorular, mektup, jenerik, ses seviyesi ve oyun ilerlemesi tek bir JSON dosyasına eksiksiz kaydedilir. Yedek yüklendiğinde tüm dosyalar otomatik olarak "project-data/" klasörüne işlenir.';
    card.appendChild(note);

    // Live backup summary box
    const summaryEl = document.createElement('div');
    summaryEl.className = 'adm-note';
    summaryEl.style.background = '#f5efe2';
    summaryEl.style.border = '2px solid #dfd3bc';
    summaryEl.style.borderRadius = '6px';
    summaryEl.style.padding = '10px 12px';

    const photoCount = this.config.months.reduce((s, m) => s + m.memories.filter(x => x.type !== 'video' && x.mediaId).length, 0);
    const videoCount = this.config.months.reduce((s, m) => s + m.memories.filter(x => x.type === 'video' && x.mediaId).length, 0);
    const totalMems = this.config.months.reduce((s, m) => s + m.memories.length, 0);
    const songCount =
      (this.config.meta.musicUrlId ? 1 : 0) +
      (this.config.meta.exportMusicId ? 1 : 0) +
      (this.config.audioTracks || []).filter(t => t.mediaId).length;
    const spriteCount = this.config.characters.filter(c => c.customSpriteId).length;
    const bubbleCount = (this.config.speechBubbles || []).length;
    const triviaCount = (this.config.trivia || []).length;
    const triviaPhotoCount = (this.config.trivia || []).filter(t => t.mediaId).length;
    const customDayModeCount = this.config.months.reduce((s, m) => s + Object.keys(m.dayModes || {}).length, 0);

    summaryEl.textContent =
      `Mevcut içerik: ${totalMems} anı (${photoCount} fotoğraf, ${videoCount} video), ${songCount} şarkı dosyası, ${spriteCount} özel karakter görseli, ${bubbleCount} konuşma balonu, ${triviaCount} sürpriz soru (${triviaPhotoCount} görsel), ${customDayModeCount} özel gün görünüm ayarı.`;
    card.appendChild(summaryEl);

    const statusEl = document.createElement('p');
    statusEl.className = 'adm-note';
    statusEl.style.fontWeight = '600';
    statusEl.style.color = '#2b6d4f';
    statusEl.classList.add('hidden');

    const act = document.createElement('div');
    act.className = 'adm-actions-inline';

    const expBtn = document.createElement('button');
    expBtn.className = 'px-btn px-btn-mint px-btn-sm';
    expBtn.textContent = '⬇ Tam Yedeği İndir (JSON)';
    expBtn.addEventListener('click', async () => {
      expBtn.disabled = true;
      expBtn.textContent = 'Hazırlanıyor...';
      statusEl.classList.remove('hidden');
      statusEl.style.color = '#5b5368';
      statusEl.textContent = 'Tüm ayarlar ve medya dosyaları paketleniyor...';

      try {
        // Persist latest edits before exporting
        await saveConfig(this.config);

        const records = await listAllMedia();
        const recMap = new Map(records.map(r => [r.id, r]));
        const referencedIds = collectReferencedMediaIds(this.config);

        // Include every referenced ID + any media record currently stored
        const allIds = [...new Set([...referencedIds, ...recMap.keys()])];
        const missingIds = [...referencedIds].filter(id => !recMap.has(id) || !recMap.get(id)?.blob);

        const settings = this.getSettings() || {};
        const headerObj = {
          backupVersion: 2,
          exportedAt: new Date().toISOString(),
          config: this.config,
          settings,
          mediaTypes: {}
        };
        for (const id of allIds) {
          const rec = recMap.get(id);
          if (rec && rec.blob) {
            headerObj.mediaTypes[id] = rec.type || rec.blob.type || 'application/octet-stream';
          }
        }

        // Build JSON via Blob array chunks so large songs/videos don't hit string limits
        const headerJson = JSON.stringify(headerObj).slice(0, -1); // remove trailing '}'
        const parts = [headerJson, ',"media":{'];
        let written = 0;
        const validIds = allIds.filter(id => recMap.get(id)?.blob);

        for (let i = 0; i < validIds.length; i++) {
          const id = validIds[i];
          const rec = recMap.get(id);
          statusEl.textContent = `Medya paketleniyor (${i + 1}/${validIds.length})...`;
          const dataUrl = await blobToDataUrl(rec.blob);
          if (written > 0) parts.push(',');
          parts.push(JSON.stringify(id));
          parts.push(':');
          parts.push(JSON.stringify(dataUrl));
          written++;
        }
        parts.push('}}');

        const blob = new Blob(parts, { type: 'application/json' });
        const sizeMB = (blob.size / (1024 * 1024)).toFixed(2);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `yilimiz-yedek-${this.config.meta.year}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 6000);

        statusEl.style.color = '#247855';
        statusEl.textContent = missingIds.length > 0
          ? `Yedek indirildi (${written} medya, ${sizeMB} MB). Not: ${missingIds.length} referanslı dosya tarayıcıda bulunamadı.`
          : `Tam yedek başarıyla indirildi! (${written} medya dosyası, ${sizeMB} MB)`;
      } catch (err) {
        statusEl.style.color = '#b84230';
        statusEl.textContent = 'Yedek oluşturulamadı: ' + err.message;
      } finally {
        expBtn.disabled = false;
        expBtn.textContent = '⬇ Tam Yedeği İndir (JSON)';
      }
    });
    act.appendChild(expBtn);

    const impLabel = document.createElement('label');
    impLabel.className = 'adm-upload-btn';
    impLabel.textContent = '⬆ Yedekten Yükle (JSON)';
    const finp = document.createElement('input');
    finp.type = 'file';
    finp.accept = 'application/json,.json';
    finp.addEventListener('change', async () => {
      const file = finp.files?.[0];
      if (!file) return;
      statusEl.classList.remove('hidden');
      statusEl.style.color = '#5b5368';
      statusEl.textContent = 'Yedek dosyası okunuyor...';

      try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!data || typeof data !== 'object' || (!data.config && !data.media)) {
          throw new Error('Bu dosya geçerli bir Yılımız yedeği değil.');
        }

        // Clean existing media store so removed items from before don't stay orphaned
        if (data.media && typeof data.media === 'object') {
          await clearMediaStore();
          const entries = Object.entries(data.media);
          const mediaTypes = (data.mediaTypes && typeof data.mediaTypes === 'object') ? data.mediaTypes : {};
          for (let i = 0; i < entries.length; i++) {
            const [id, dataUrl] = entries[i];
            if (typeof dataUrl !== 'string') continue;
            statusEl.textContent = `Medya yükleniyor (${i + 1}/${entries.length})...`;
            const blob = dataUrlToBlob(dataUrl, mediaTypes[id] || '');
            await putMediaBlob(id, blob, mediaTypes[id] || blob.type || '');
          }
        }

        // Normalize config against latest defaults so all new fields exist cleanly
        if (data.config && typeof data.config === 'object') {
          this.config = mergeConfig(getDefaultConfig(), data.config);
          await saveConfig(this.config);
        }

        invalidateCustomSprite();
        await this.onChange(this.config, data.settings || null);
        this.renderTab();

        const restoredCount = data.media ? Object.keys(data.media).length : 0;
        const smNow = getStorageModeInfo();
        const whereMsg = smNow.mode === 'file' ? ' Tüm dosyalar doğrudan "project-data/" klasörüne işlendi.' : '';
        const msg = `Yedek başarıyla yüklendi! (${restoredCount} medya dosyası, tüm ayarlar, şarkılar ve konuşmalar geri getirildi.${whereMsg})`;
        alert(msg);
      } catch (err) {
        statusEl.style.color = '#b84230';
        statusEl.textContent = 'Yedek yüklenemedi: ' + err.message;
        alert('Yedek dosyası okunamadı: ' + err.message);
      } finally {
        finp.value = '';
      }
    });
    impLabel.appendChild(finp);
    act.appendChild(impLabel);
    card.appendChild(act);
    card.appendChild(statusEl);
    this.body.appendChild(card);

    const rCard = document.createElement('div');
    rCard.className = 'adm-card';
    rCard.innerHTML = '<h3>Sıfırlama İşlemleri</h3>';
    const rAct = document.createElement('div');
    rAct.className = 'adm-actions-inline';

    const progBtn = document.createElement('button');
    progBtn.className = 'adm-btn-secondary';
    progBtn.textContent = 'Oyun İlerlemesini Sıfırla (Fotoğraflar Kalır)';
    progBtn.addEventListener('click', () => {
      if (confirm('Tüm GÖRÜLDÜ işaretleri ve cevaplanan sürpriz sorular sıfırlansın mı?')) {
        this.onResetProgress();
        alert('Oyun ilerlemesi sıfırlandı.');
      }
    });
    rAct.appendChild(progBtn);

    const hardBtn = document.createElement('button');
    hardBtn.className = 'adm-btn-danger';
    hardBtn.textContent = 'Her Şeyi Varsayılana Sıfırla';
    hardBtn.addEventListener('click', async () => {
      if (confirm('DİKKAT! Yüklediğiniz tüm fotoğraf, video ve karakter değişiklikleri silinecek. Emin misiniz?')) {
        await resetAllData();
        location.reload();
      }
    });
    rAct.appendChild(hardBtn);
    rCard.appendChild(rAct);
    this.body.appendChild(rCard);
  }

  // ==================== FORM HELPERS ====================
  makeField(label, type, value, onInput) {
    const f = document.createElement('div');
    f.className = 'adm-field';
    const l = document.createElement('label');
    l.textContent = label;
    const inp = document.createElement('input');
    inp.type = type;
    inp.value = value ?? '';
    inp.addEventListener('input', () => onInput(inp.value));
    f.appendChild(l);
    f.appendChild(inp);
    return f;
  }

  makeNumberField(label, value, min, max, onInput) {
    const f = document.createElement('div');
    f.className = 'adm-field';
    const l = document.createElement('label');
    l.textContent = label;
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.min = String(min);
    inp.max = String(max);
    inp.value = String(value ?? min);
    inp.addEventListener('input', () => {
      const v = Math.max(min, Math.min(max, Number(inp.value) || min));
      onInput(v);
    });
    f.appendChild(l);
    f.appendChild(inp);
    return f;
  }

  makeTextarea(label, value, onInput) {
    const f = document.createElement('div');
    f.className = 'adm-field';
    const l = document.createElement('label');
    l.textContent = label;
    const ta = document.createElement('textarea');
    ta.value = value ?? '';
    ta.addEventListener('input', () => onInput(ta.value));
    f.appendChild(l);
    f.appendChild(ta);
    return f;
  }

  makeSelect(label, options, value, onChange) {
    const f = document.createElement('div');
    f.className = 'adm-field';
    const l = document.createElement('label');
    l.textContent = label;
    const sel = document.createElement('select');
    options.forEach(([val, txt]) => {
      const opt = document.createElement('option');
      opt.value = val;
      opt.textContent = txt;
      if (String(val) === String(value)) opt.selected = true;
      sel.appendChild(opt);
    });
    sel.addEventListener('change', () => onChange(sel.value));
    f.appendChild(l);
    f.appendChild(sel);
    return f;
  }
}
