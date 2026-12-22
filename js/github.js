// Canlı sitede yapılan ayar değişikliklerini GitHub'daki config.json dosyasına yazar.
// Anahtar (token) koda yazılmaz; yalnızca senin tarayıcında saklanır.
const API = 'https://api.github.com/repos/sekvandyn/oyunwebkod/contents/project-data/config.json';
const KEY = 'yilimiz_github_token';

let timer = null;
let pending = null;
let queue = Promise.resolve();

// Adresin sonuna ?github ekleyince anahtar sorulur (boş bırakıp Tamam = sil)
if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('github')) {
    const value = prompt('GitHub anahtarını yapıştır (silmek için boş bırak):');
    if (value !== null) {
        if (value.trim()) localStorage.setItem(KEY, value.trim());
        else localStorage.removeItem(KEY);
    }
    history.replaceState(null, '', location.pathname);
}

export function hasGitHubToken() {
    try { return Boolean(localStorage.getItem(KEY)); } catch { return false; }
}

async function call(options = {}) {
    const res = await fetch(options.method ? API : `${API}?v=${Date.now()}`, {
        ...options,
        cache: 'no-store',
        headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${localStorage.getItem(KEY)}`
        }
    });
    if (!res.ok) throw new Error(`GitHub hatası ${res.status}`);
    return res.json();
}

const toBase64 = (text) => {
    let bin = '';
    for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
    return btoa(bin);
};
const fromBase64 = (data) => new TextDecoder().decode(
    Uint8Array.from(atob(data.replace(/\s/g, '')), (c) => c.charCodeAt(0))
);

export async function readGitHubConfig() {
    return JSON.parse(fromBase64((await call()).content));
}

function showStatus(text) {
    let el = document.getElementById('gh-status');
    if (!el) {
        el = document.createElement('div');
        el.id = 'gh-status';
        el.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:99999;padding:8px 12px;border-radius:8px;background:#221d33;color:#fff;font:14px sans-serif';
        document.body.appendChild(el);
    }
    el.textContent = text;
}

function flush() {
    const text = pending;
    pending = null;
    timer = null;
    queue = queue.then(async () => {
        try {
            const { sha } = await call();
            await call({
                method: 'PUT',
                body: JSON.stringify({ message: 'Panelden güncelleme', content: toBase64(text), sha })
            });
            if (!pending) showStatus('✅ GitHub’a kaydedildi');
        } catch (err) {
            showStatus(`❌ Kaydedilemedi: ${err.message}`);
        }
    });
}

// Her tuşta ayrı kayıt olmasın diye yazma bitince 3 saniye bekler
export function scheduleGitHubSave(config) {
    pending = JSON.stringify(config, null, 2);
    showStatus('⏳ GitHub’a kaydedilecek…');
    clearTimeout(timer);
    timer = setTimeout(flush, 3000);
}

// Kayıt bitmeden sayfa kapatılırsa uyar
if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', (e) => {
        if (pending) { e.preventDefault(); e.returnValue = ''; }
    });
}
