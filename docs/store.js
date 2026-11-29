// CheckDown store: IndexedDB for parsed packs + review state, localStorage for settings.
const DB_NAME = 'checkdown';
const DB_VER = 1;

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('tabs', { keyPath: 'id' });
      db.createObjectStore('isos', { keyPath: 'id' });
      db.createObjectStore('review', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function op(store, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, mode);
    const out = fn(tx.objectStore(store));
    tx.oncomplete = () => res(out && out.result !== undefined ? out.result : out._val);
    tx.onerror = () => rej(tx.error);
  });
}
function reqVal(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

export const store = {
  async putTab(tab) { return op('tabs', 'readwrite', s => s.put(tab)); },
  async getTab(id) { const db = await open(); return reqVal(db.transaction('tabs').objectStore('tabs').get(id)); },
  async allTabs() { const db = await open(); return reqVal(db.transaction('tabs').objectStore('tabs').getAll()); },
  async delTab(id) { return op('tabs', 'readwrite', s => s.delete(id)); },

  async putIso(iso) { return op('isos', 'readwrite', s => s.put(iso)); },
  async getIso(id) { const db = await open(); return reqVal(db.transaction('isos').objectStore('isos').get(id)); },
  async allIsos() { const db = await open(); return reqVal(db.transaction('isos').objectStore('isos').getAll()); },
  async delIso(id) { return op('isos', 'readwrite', s => s.delete(id)); },

  async getReview(isoId) {
    const db = await open();
    const r = await reqVal(db.transaction('review').objectStore('review').get(isoId));
    return r || { id: isoId, items: {}, sheets: {} };
  },
  async putReview(rev) { return op('review', 'readwrite', s => s.put(rev)); },
  async allReviews() { const db = await open(); return reqVal(db.transaction('review').objectStore('review').getAll()); },
  async delReview(id) { return op('review', 'readwrite', s => s.delete(id)); },

  async clearAll() {
    const db = await open();
    for (const name of ['tabs', 'isos', 'review'])
      await reqVal(db.transaction(name, 'readwrite').objectStore(name).clear());
  },
};

// ---- settings ----
export const settings = {
  get theme() { return localStorage.getItem('cd.theme') || 'light'; },
  set theme(v) { localStorage.setItem('cd.theme', v); document.documentElement.dataset.theme = v; },
  get palette() { return localStorage.getItem('cd.palette') || 'instinct'; },
  set palette(v) { localStorage.setItem('cd.palette', v); document.documentElement.dataset.palette = v; },
  get categories() {
    try { return JSON.parse(localStorage.getItem('cd.categories')) || ['A1', 'A', 'B']; }
    catch { return ['A1', 'A', 'B']; }
  },
  set categories(v) { localStorage.setItem('cd.categories', JSON.stringify(v)); },
};
export function applySettings() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.dataset.palette = settings.palette;
}
