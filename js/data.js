// Default game data matching the recorded demo (12 months, 32 memories, 2 trivia surprises)

export const TR_MONTHS = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'
];

export const TR_MONTHS_UPPER = [
  'OCAK', 'ŞUBAT', 'MART', 'NİSAN', 'MAYIS', 'HAZİRAN',
  'TEMMUZ', 'AĞUSTOS', 'EYLÜL', 'EKİM', 'KASIM', 'ARALIK'
];

export const TR_MONTHS_SHORT = [
  'OCA', 'ŞUB', 'MAR', 'NİS', 'MAY', 'HAZ',
  'TEM', 'AĞU', 'EYL', 'EKİ', 'KAS', 'ARA'
];

export function getMonthName(config, monthIdx) {
  const custom = config?.months?.[monthIdx]?.name;
  if (typeof custom === 'string' && custom.trim()) return custom.trim();
  return TR_MONTHS[monthIdx] || '';
}

export function getMonthUpper(config, monthIdx) {
  return getMonthName(config, monthIdx).toLocaleUpperCase('tr-TR');
}

export function getMonthShort(config, monthIdx) {
  const custom = config?.months?.[monthIdx]?.name;
  if (typeof custom === 'string' && custom.trim()) {
    const clean = custom.trim().toLocaleUpperCase('tr-TR');
    return clean.length <= 4 ? clean : clean.slice(0, 3);
  }
  return TR_MONTHS_SHORT[monthIdx] || '';
}

export const TR_WEEKDAYS = [
  'Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'
];

export const MONTH_DAYS_2026 = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function formatTrDate(year, monthIdx, day) {
  const d = new Date(year, monthIdx, day);
  const wd = TR_WEEKDAYS[d.getDay()];
  return `${day} ${TR_MONTHS[monthIdx]}, ${wd}`;
}

export function getMonthShortDate(monthIdx, day) {
  return `${day} ${TR_MONTHS[monthIdx]}`;
}

export function getFirstWeekdayMonday(year, monthIdx) {
  const d = new Date(year, monthIdx, 1).getDay(); // 0=Sun..6=Sat
  return (d + 6) % 7; // 0=Mon..6=Sun
}

export const TR_TRIGGER_ORDER = {
  before: 0,
  arrive: 1,
  after: 2,
  between: 3
};

/**
 * Sorts ALL editable lists chronologically:
 *  - months[i].memories by day
 *  - speechBubbles by (monthIndex, before/arrive/after/between)
 *  - trivia by afterMonth
 *  - audioTracks by (startMonth, endMonth)
 */
export function sortConfigChronologically(config) {
  if (!config || typeof config !== 'object') return config;

  if (Array.isArray(config.months)) {
    for (const m of config.months) {
      if (Array.isArray(m?.memories)) {
        m.memories.sort((a, b) => {
          const da = Number(a.day) || 1;
          const db = Number(b.day) || 1;
          if (da !== db) return da - db;
          return String(a.id || '').localeCompare(String(b.id || ''));
        });
      }
    }
  }

  if (Array.isArray(config.speechBubbles)) {
    config.speechBubbles.sort((a, b) => {
      const ma = Number(a.monthIndex) || 0;
      const mb = Number(b.monthIndex) || 0;
      if (ma !== mb) return ma - mb;
      const ta = TR_TRIGGER_ORDER[a.trigger] ?? 1;
      const tb = TR_TRIGGER_ORDER[b.trigger] ?? 1;
      if (ta !== tb) return ta - tb;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  }

  if (Array.isArray(config.trivia)) {
    config.trivia.sort((a, b) => {
      const ma = Number(a.afterMonth) || 0;
      const mb = Number(b.afterMonth) || 0;
      if (ma !== mb) return ma - mb;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  }

  if (Array.isArray(config.audioTracks)) {
    config.audioTracks.sort((a, b) => {
      const sa = Math.min(Number(a.startMonth) || 0, Number(a.endMonth) || 0);
      const sb = Math.min(Number(b.startMonth) || 0, Number(b.endMonth) || 0);
      if (sa !== sb) return sa - sb;
      const ea = Math.max(Number(a.startMonth) || 0, Number(a.endMonth) || 0);
      const eb = Math.max(Number(b.startMonth) || 0, Number(b.endMonth) || 0);
      if (ea !== eb) return ea - eb;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  }

  return config;
}

export function getDefaultConfig() {
  return {
    version: 1,
    meta: {
      year: 2026,
      nextYear: 2027,
      giftTo: "Canım\nElif'e",
      giftFrom: "Emir'den",
      giftHint: 'hediyeye dokun',
      titleSub: 'bizim 2026 yılımızın oyunu',
      startSpeech: 'Yılımızı birlikte hatırlayalım mı?',
      endSpeech: 'Bütün yıl buydu...\nyoksa değil mi?',
      finalGiftSpeech: 'Bir hediye daha\nkaldı...',
      tourTitle: 'Bütün 2026 yılımız — tek haritada',
      heartTitle: 'İşte bizim',
      heartSuffix: 'yılımız',
      letterTitle: 'Sana bir mektup',
      letterBody:
        'Bu bir örnek mektup.\n\n' +
        'Buraya kendi sözleriniz gelecek: geride kalan yıl hakkında birkaç sıcak cümle, en çok neyi hatırladığınız ve önünüzde sizi neyin beklediği.\n\n' +
        'Her şey için teşekkür ederim. İyi ki varsın ♥',
      letterSign: '— seni seven',
      creditsMusic: '"kahkahalarımız"',
      creditsFx: 'sarılmalarımız',
      creditsThanks: 'her gün için',
      endKicker: 'DEVAMI GELECEK...',
      musicEnabled: true,
      disableDefaultBgm: false,
      musicUrlId: null,
      exportMusicId: null,
      exportMusicName: '',
      multiMemoryMode: 'sequential' // sequential | combined
    },
    characters: [
      {
        id: 'p1',
        name: 'Emir',
        skin: '#f2cbb0',
        hair: '#2a2433',
        hairStyle: 'short', // short | wavy | long | bun | curly | bob | ponytail | buzz
        top: '#3e7f7c',
        topShade: '#2a5a59',
        pants: '#444b6e',
        shoes: '#2b2434',
        blush: '#ef9aa6',
        accessory: 'none', // none | glasses | beanie | cap | bow | crown | scarf | catears
        accessoryColor: '#f28b82',
        customSpriteId: null
      },
      {
        id: 'p2',
        name: 'Elif',
        skin: '#f7d5be',
        hair: '#6f4832',
        hairStyle: 'long',
        top: '#ea7aa2',
        topShade: '#bd4f79',
        pants: '#4e5b88',
        shoes: '#30263a',
        blush: '#f59aa8',
        accessory: 'none',
        accessoryColor: '#ffe074',
        customSpriteId: null
      }
    ],
    months: [
      {
        index: 0,
        subtitle: 'Yeni yılın ilk günleri',
        season: 'winter',
        memories: [
          { id: 'm-0-1', day: 9, type: 'photo', caption: 'Soğuk bir akşam, iki kahve ve sen', mediaId: null, scene: 'winter' },
          { id: 'm-0-2', day: 18, type: 'photo', caption: 'Alışverişe çıktık, havalı olmaya karar verdik 😎', mediaId: null, scene: 'winter' },
          { id: 'm-0-3', day: 26, type: 'photo', caption: 'Evin asıl sahipleriyle bir selfie 🐾', mediaId: null, scene: 'winter' }
        ]
      },
      {
        index: 1,
        subtitle: 'Sevgililer ayı',
        season: 'winter',
        memories: [
          { id: 'm-1-1', day: 7, type: 'photo', caption: 'Gece yürüyüşü, sadece ikimiz', mediaId: null, scene: 'winter' },
          { id: 'm-1-2', day: 14, type: 'photo', caption: 'Sevgililer Günü — en güzel hediyem sensin ♥', mediaId: null, scene: 'winter' },
          { id: 'm-1-3', day: 22, type: 'photo', caption: 'Yoruldum dedi, ben de kucağıma aldım 😄', mediaId: null, scene: 'winter' }
        ]
      },
      {
        index: 2,
        subtitle: 'Bahar geliyor',
        season: 'spring',
        memories: [
          { id: 'm-2-1', day: 5, type: 'photo', caption: 'Şehir dışına küçük bir kaçamak', mediaId: null, scene: 'spring' },
          { id: 'm-2-2', day: 12, type: 'photo', caption: 'Hayatımın en lezzetli akşam yemeği', mediaId: null, scene: 'spring' }
        ]
      },
      {
        index: 3,
        subtitle: 'Çiçekler ve biz',
        season: 'spring',
        memories: [
          { id: 'm-3-1', day: 18, type: 'photo', caption: 'Seninle her yer güzel', mediaId: null, scene: 'spring' },
          { id: 'm-3-2', day: 19, type: 'photo', caption: 'Bu fotoğrafa her baktığımda gülümsüyorum', mediaId: null, scene: 'spring' },
          { id: 'm-3-3', day: 22, type: 'photo', caption: 'Bir gün buraya yine geleceğiz', mediaId: null, scene: 'spring' }
        ]
      },
      {
        index: 4,
        subtitle: 'Uzun yürüyüşler',
        season: 'spring',
        memories: [
          { id: 'm-4-1', day: 7, type: 'photo', caption: 'İlk kahvemizi birlikte içtiğimiz gün', mediaId: null, scene: 'spring' },
          { id: 'm-4-2', day: 14, type: 'photo', caption: 'Gülmekten karnımız ağrıdı', mediaId: null, scene: 'spring' },
          { id: 'm-4-3', day: 23, type: 'photo', caption: 'Güneşli bir öğleden sonra', mediaId: null, scene: 'spring' }
        ]
      },
      {
        index: 5,
        subtitle: 'Yazın ilk günleri',
        season: 'summer',
        memories: [
          { id: 'm-5-1', day: 15, type: 'photo', caption: 'Tesadüfen bulduğumuz o küçük kafe', mediaId: null, scene: 'summer' },
          { id: 'm-5-2', day: 26, type: 'photo', caption: 'Kadraja sığmayan gün batımı', mediaId: null, scene: 'summer' }
        ]
      },
      {
        index: 6,
        subtitle: 'Deniz kokusu',
        season: 'summer',
        memories: [
          { id: 'm-6-1', day: 4, type: 'photo', caption: 'Şehir dışına küçük bir kaçamak', mediaId: null, scene: 'summer' },
          { id: 'm-6-2', day: 5, type: 'video', caption: 'Örnek video — buraya sizin videonuz gelecek', mediaId: null, scene: 'summer' },
          { id: 'm-6-3', day: 6, type: 'photo', caption: 'Sadece biz', mediaId: null, scene: 'summer' }
        ]
      },
      {
        index: 7,
        subtitle: 'Tatil zamanı',
        season: 'summer',
        memories: [
          { id: 'm-7-1', day: 6, type: 'photo', caption: 'Seninle her yer güzel', mediaId: null, scene: 'summer' },
          { id: 'm-7-2', day: 8, type: 'photo', caption: 'Bu fotoğrafa her baktığımda gülümsüyorum', mediaId: null, scene: 'summer' },
          { id: 'm-7-3', day: 16, type: 'photo', caption: 'Bir gün buraya yine geleceğiz', mediaId: null, scene: 'summer' }
        ]
      },
      {
        index: 8,
        subtitle: 'Okula dönüş',
        season: 'autumn',
        memories: [
          { id: 'm-8-1', day: 10, type: 'photo', caption: 'İlk kahvemizi birlikte içtiğimiz gün', mediaId: null, scene: 'autumn' },
          { id: 'm-8-2', day: 26, type: 'photo', caption: 'Gülmekten karnımız ağrıdı', mediaId: null, scene: 'autumn' }
        ]
      },
      {
        index: 9,
        subtitle: 'Sonbahar renkleri',
        season: 'autumn',
        memories: [
          { id: 'm-9-1', day: 15, type: 'photo', caption: 'Tesadüfen bulduğumuz o küçük kafe', mediaId: null, scene: 'autumn' },
          { id: 'm-9-2', day: 16, type: 'photo', caption: 'Kadraja sığmayan gün batımı', mediaId: null, scene: 'autumn' },
          { id: 'm-9-3', day: 25, type: 'photo', caption: 'Hiçbir yere yetişmemiz gerekmeyen sabah', mediaId: null, scene: 'autumn' }
        ]
      },
      {
        index: 10,
        subtitle: 'Yağmurlu günler',
        season: 'rain',
        memories: [
          { id: 'm-10-1', day: 5, type: 'photo', caption: 'Şehir dışına küçük bir kaçamak', mediaId: null, scene: 'autumn' },
          { id: 'm-10-2', day: 14, type: 'photo', caption: 'Hayatımın en lezzetli akşam yemeği', mediaId: null, scene: 'autumn' }
        ]
      },
      {
        index: 11,
        subtitle: 'Yılın son ayı',
        season: 'winter',
        memories: [
          { id: 'm-11-1', day: 5, type: 'photo', caption: 'Seninle her yer güzel', mediaId: null, scene: 'winter' },
          { id: 'm-11-2', day: 6, type: 'photo', caption: 'Bu fotoğrafa her baktığımda gülümsüyorum', mediaId: null, scene: 'winter' },
          { id: 'm-11-3', day: 19, type: 'photo', caption: 'Bir gün buraya yine geleceğiz', mediaId: null, scene: 'winter' }
        ]
      }
    ],
    trivia: [
      {
        id: 'tr-1',
        afterMonth: 3, // Triggers walking from Nisan -> Mayıs
        intro: 'Dur! Yolda bir şey var...',
        photoCaption: 'Bu günü hatırlıyor musun?',
        question: 'O gün ne yaptık?',
        options: ['Sinemaya gittik', 'Piknik yaptık', 'Evde film izledik'],
        correctIndex: 1,
        rightMsg: 'Doğru! Sen her şeyi hatırlıyorsun 😊',
        wrongMsg: 'Emin misin? Bir daha düşün 😉',
        mediaId: null,
        scene: 'spring'
      },
      {
        id: 'tr-2',
        afterMonth: 8, // Triggers walking from Eylül -> Ekim
        intro: 'Dur! Biri sana bakıyor...',
        photoCaption: 'Tanıdık bir yüz, değil mi?',
        question: 'Seni en çok ne güldürür?',
        options: ['Benim şakalarım', 'Komik videolar', 'İkisi de değil'],
        correctIndex: 0,
        rightMsg: 'Biliyordum! 😎',
        wrongMsg: 'Emin misin? Bir daha düşün 😉',
        mediaId: null,
        scene: 'autumn'
      }
    ],
    speechBubbles: [
      {
        id: 'sb-1',
        enabled: true,
        trigger: 'arrive', // before | arrive | after | between
        monthIndex: 1,
        speaker: 'p2', // p1 | p2 | both
        text: 'Sevgililer ayı geldi! ♥'
      },
      {
        id: 'sb-2',
        enabled: true,
        trigger: 'between',
        monthIndex: 4,
        speaker: 'p1',
        text: 'Yaz kokusu gelmeye başladı!'
      },
      {
        id: 'sb-3',
        enabled: true,
        trigger: 'before',
        monthIndex: 10,
        speaker: 'p2',
        text: 'Şemsiyemizi aldık mı? ☔'
      }
    ],
    audioTracks: []
  };
}
