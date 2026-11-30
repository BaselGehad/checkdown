// CheckDown boot + hash router + PDF loading + import flow.
import { t, setLang, getLang } from './i18n.js?v=32';
import { store, settings, applySettings } from './store.js?v=32';
import { parseFile } from './parser.js?v=32';
import * as V from './views.js?v=32';

applySettings();

// ---------- tiny dom helper ----------
export function el(tag, attrs, ...kids) {
  const n = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    if (k === 'class') n.className = attrs[k];
    else if (k === 'html') n.innerHTML = attrs[k];
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), attrs[k]);
    else n.setAttribute(k, attrs[k]);
  }
  for (const kid of kids.flat(9)) if (kid != null) n.append(kid.nodeType ? kid : document.createTextNode(kid));
  return n;
}
export function toast(msg) {
  const d = el('div', { class: 'toast' }, msg);
  document.body.append(d);
  setTimeout(() => d.remove(), 2200);
}
const ICONS = {
  back: '<svg viewBox="0 0 24 24"><path d="M15.5 4.5 8 12l7.5 7.5-1.8 1.8L4.4 12l9.3-9.3z"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M9.5 16.2 5.8 12.5l-1.4 1.4 5.1 5.1 10-10-1.4-1.4z"/></svg>',
  cross: '<svg viewBox="0 0 24 24"><path d="M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7l1.4-1.4 6.3 6.3 6.3-6.3z"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M9 5.5 15.5 12 9 18.5l1.8 1.8 8.3-8.3-8.3-8.3z"/></svg>',
  spool: '<svg viewBox="0 0 24 24"><path d="M4 8h12a4 4 0 0 1 0 8H4v-2h12a2 2 0 0 0 0-4H4zM3 6h2v12H3z"/></svg>',
  weld: '<svg viewBox="0 0 24 24"><path d="M13 2 5 13h5l-1 9 8-11h-5z"/></svg>',
  valve: '<svg viewBox="0 0 24 24"><path d="M11 3h2v4h-2zM8 5h8v2H8zM4 11h16l-3 8H7z"/></svg>',
  fitting: '<svg viewBox="0 0 24 24"><path d="M4 10h8a4 4 0 0 1 4 4v6h-4v-6a1 1 0 0 0-1-1H4z"/></svg>',
  support: '<svg viewBox="0 0 24 24"><path d="M11 3h2v8h-2zM5 11h14v3H5zM7 14h2v7H7zm8 0h2v7h-2z"/></svg>',
  blind: '<svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zm8 0h4v16h-4z"/></svg>',
  report: '<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6zm8 1.5V8h4.5zM8 12h8v2H8zm0 4h8v2H8z"/></svg>',
  lang: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm7 9h-3a15 15 0 0 0-1.2-5.3A8 8 0 0 1 19 11zM12 4a13 13 0 0 1 1.7 7h-3.4A13 13 0 0 1 12 4zM5 13h3c.2 2.3.7 4 1.2 5.3A8 8 0 0 1 5 13zm3-2H5a8 8 0 0 1 4.2-5.3A15 15 0 0 0 8 11zm4 9a13 13 0 0 1-1.7-7h3.4A13 13 0 0 1 12 20zm2.8-1.7c.5-1.3 1-3 1.2-5.3h3a8 8 0 0 1-4.2 5.3z"/></svg>',
  theme: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 9 9c0-.5-.5-1-1-1a3 3 0 0 1-3-3c0-.5-.5-1-1-1a4 4 0 0 1-4-4z"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 3l5 5h-3v6h-4V8H7zM5 19h14v2H5z"/></svg>',
  data: '<svg viewBox="0 0 24 24"><path d="M12 3C7 3 4 5 4 7v10c0 2 3 4 8 4s8-2 8-4V7c0-2-3-4-8-4zm0 2c4.4 0 6 1.3 6 2s-1.6 2-6 2-6-1.3-6-2 1.6-2 6-2zm-6 6.2C7 12.3 9.3 13 12 13s5-.7 6-1.8V15c0 .7-1.6 2-6 2s-6-1.3-6-2z"/></svg>',
  info: '<svg viewBox="0 0 24 24"><path d="M11 10h2v8h-2zm0-6h2v2h-2zm1-2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"/></svg>',
  reverse: '<svg viewBox="0 0 24 24"><path d="M7 7h10v3l4-4-4-4v3H5v2zm10 10H7v-3l-4 4 4 4v-3h12v-2z"/></svg>',
};
export const icon = n => ICONS[n] || '';

// ---------- header ----------
export function header({ title, sub, back, progress }) {
  const h = el('div', { class: 'app-header' });
  const row = el('div', { class: 'row' });
  if (back) row.append(el('button', { class: 'icon-btn back-btn', 'aria-label': t('back'), onclick: () => location.hash = back, html: icon('back') }));
  const tw = el('div', { class: 'grow', style: 'flex:1;min-width:0' });
  tw.append(el('h1', {}, title));
  if (sub) tw.append(el('div', { class: 'sub num' }, sub));
  row.append(tw);
  row.append(el('button', { class: 'icon-btn', 'aria-label': t('language'), onclick: () => { setLang(getLang() === 'ar' ? 'en' : 'ar'); route(); }, html: icon('lang') }));
  row.append(el('button', { class: 'icon-btn', 'aria-label': t('theme'), onclick: () => { settings.theme = settings.theme === 'dark' ? 'light' : 'dark'; }, html: icon('theme') }));
  row.append(el('button', { class: 'icon-btn', 'aria-label': t('menu'), onclick: openMenu, html: icon('menu') }));
  h.append(row);
  if (progress) {
    h.append(el('div', { class: 'progress-track' }, el('div', { class: 'progress-fill', style: `width:${progress.pct}%` })));
    h.append(el('div', { class: 'progress-label' }, progress.label));
  }
  return h;
}

// ---------- side menu ----------
function openMenu() {
  const root = document.getElementById('overlay-root');
  const close = () => root.innerHTML = '';
  const menuEl = el('div', { class: 'side-menu' },
    el('div', { class: 'menu-head' },
      el('img', { src: 'logo.svg', alt: 'CheckDown' }),
      el('div', {}, el('div', { style: 'font-weight:700' }, 'CheckDown'), el('div', { style: 'font-size:.78rem;opacity:.8' }, t('tagline')))),
    el('div', { class: 'menu-body' },
      el('button', { class: 'menu-item', onclick: () => { close(); V.pickFiles(); }, html: icon('upload') }, t('add')),
      window.__cdIso ? el('button', { class: 'menu-item', onclick: () => { close(); location.hash = '#/iso/' + encodeURIComponent(window.__cdIso); }, html: icon('data') }, t('itemsList')) : null,
      el('hr', { style: 'border:none;border-top:1px solid var(--line);margin:8px 0' }),
      el('button', { class: 'menu-item', onclick: () => { close(); exportBackup(); }, html: icon('data') }, t('exportData')),
      el('button', { class: 'menu-item', onclick: () => { close(); importBackup(); }, html: icon('upload') }, t('importData')),
      el('button', { class: 'menu-item', onclick: async () => { close(); if (confirm(t('clearSure'))) { await store.clearAll(); location.hash = '#/'; route(); } }, html: icon('cross') }, t('clearData')),
    ),
    el('div', { class: 'menu-footer', html: 'Made with all 💕 by <a href="https://baselgehad.github.io/" target="_blank" rel="noopener">Bassel Gehad</a><br>© 2026. All rights reserved.' }),
  );
  root.append(el('div', { class: 'menu-backdrop', onclick: close }), menuEl);
}

// ---------- first-run intro ----------
function showIntro() {
  if (localStorage.getItem('cd_intro_seen')) return;
  const root = document.getElementById('overlay-root');
  const close = () => { localStorage.setItem('cd_intro_seen', '1'); root.innerHTML = ''; };
  const steps = ['introS1', 'introS2', 'introS3', 'introS4'].map((k, i) =>
    el('div', { class: 'intro-step' }, el('span', { class: 'intro-num' }, String(i + 1)), el('div', {}, t(k))));
  root.append(
    el('div', { class: 'intro-backdrop' }),
    el('div', { class: 'intro-card' },
      el('img', { src: 'logo.svg', alt: 'CheckDown' }),
      el('div', { class: 'intro-title' }, t('introTitle')),
      ...steps,
      el('div', { class: 'intro-actions' },
        el('button', { class: 'big-btn', onclick: close }, t('introStart')),
        el('button', { class: 'link-btn', onclick: close }, t('introSkip')))));
}

// ---------- backup ----------
async function exportBackup() {
  const data = { v: 1, at: new Date().toISOString(), tabs: await store.allTabs(), isos: await store.allIsos(), reviews: await store.allReviews() };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: 'checkdown-backup.json' });
  a.click(); toast(t('exportDone'));
}
function importBackup() {
  const inp = el('input', { type: 'file', accept: '.json' });
  inp.onchange = async () => {
    try {
      const data = JSON.parse(await inp.files[0].text());
      for (const tab of data.tabs || []) await store.putTab(tab);
      for (const iso of data.isos || []) await store.putIso(iso);
      for (const r of data.reviews || []) await store.putReview(r);
      toast(t('imported')); route();
    } catch (e) { alert(e.message); }
  };
  inp.click();
}

// ---------- PDF loading ----------
// OCR render budget. Measured on the real A3 scan: the title block survives at
// scale 3 (3572 px wide) but NOT at 2400 px - the ISO number comes back empty
// there, so a lower render saves ~1.4x time and loses the ISO. 3600 px keeps
// scale 3 for A3 sheets and only bounds genuinely huge sheets (A0) so an older
// phone cannot run out of memory on a 12000 px canvas.
const OCR_MAX_PX = 3600;
const OCR_RETRY_PX = 2200;
// An old phone cannot hold a 3600 px A3 canvas: the render throws, OCR never
// runs, and the page ends up with no text at all. Cap the first pass lower on
// small devices (and use a smaller page image) so the read still happens.
const SMALL_DEVICE = (typeof navigator !== 'undefined') &&
  ((navigator.deviceMemory || 8) <= 4 || /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || ''));
const OCR_FIRST_PX = SMALL_DEVICE ? 1800 : OCR_MAX_PX;
const OCR_SMALL_PX = 1300;

// A scanned A3 sheet cannot be OCR'd whole on a low-memory phone, but the
// title block (ISO number, sheet, rev) sits in one small corner. Read that
// corner on its own at high resolution - a small canvas the phone can hold -
// and read the rest of the page at whatever size it can manage.
const TB_RECT = { x0: 0.62, y0: 0.68, x1: 1, y1: 1 };   // fractions of the displayed page
const TB_CAP_PX = 3000;
// Debug knob: ?ocrpx=1200 forces the full-page pass to that width, to see what
// a weak phone would read.
const OCR_FORCE_PX = (() => {
  try { const v = +(new URLSearchParams(location.search).get('ocrpx') || 0); return v >= 600 ? v : 0; }
  catch (e) { return 0; }
})();
const OCR_IDLE_MS = 180000;

let tessWorkerPromise = null;
let tessIdleTimer = null;
let ocrLogger = null;

function loadTesseract() {
  if (!tessWorkerPromise) tessWorkerPromise = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@7/dist/tesseract.min.js';
    s.onload = async () => {
      try {
        // LSTM-only engine, and a logger so the screen can show real progress.
        res(await window.Tesseract.createWorker('eng', 1, {
          logger: m => { if (ocrLogger) ocrLogger(m); },
        }));
      } catch (e) { tessWorkerPromise = null; rej(e); }
    };
    s.onerror = () => { tessWorkerPromise = null; rej(new Error('OCR library could not load')); };
    document.head.append(s);
  });
  return tessWorkerPromise;
}
async function terminateTesseract() {
  clearTimeout(tessIdleTimer);
  if (!tessWorkerPromise) return;
  const w = tessWorkerPromise;
  tessWorkerPromise = null;
  try { (await w).terminate(); } catch (e) {}
}
// Keep the worker (engine + language data) warm between imports so the next
// scan skips the 3-8s init; release it after a few idle minutes or on hide.
function keepTesseractWarm() {
  clearTimeout(tessIdleTimer);
  tessIdleTimer = setTimeout(() => terminateTesseract(), OCR_IDLE_MS);
}
let importActive = false;
if (typeof document !== 'undefined') {
  // Free the worker when the tab is hidden, but never mid-import.
  document.addEventListener('visibilitychange', () => { if (document.hidden && !importActive) terminateTesseract(); });
  window.addEventListener('pagehide', () => terminateTesseract());
}

async function ocrPage(page, onProgress, capPx) {
  const worker = await loadTesseract();
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(3, Math.max(1.2, (capPx || OCR_MAX_PX) / Math.max(base.width, base.height)));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
  await page.render({ canvasContext: canvas.getContext('2d', { willReadFrequently: true }), viewport }).promise;
  ocrLogger = m => { if (m.status === 'recognizing text' && onProgress) onProgress(m.progress || 0); };
  let res;
  try { res = await worker.recognize(canvas, {}, { tsv: true, text: false, blocks: false }); }
  finally { ocrLogger = null; }
  const rows = (res.data.tsv || '').split('\n').slice(1).map(l => l.split('\t'));
  const words = rows.filter(r => r[0] === '5' && r[11] && r[11].trim());
  // Work in the displayed frame (rotation already applied by the viewport),
  // y measured from the bottom, then normalize to the 1684x1191 reference grid the parser is tuned to.
  const dispW = viewport.width / scale, dispH = viewport.height / scale;
  const fx = 1684 / dispW, fy = 1191 / dispH;
  const items = words.map(r => ({
    s: r[11].trim(),
    x: Math.round(+r[6] / scale * fx * 10) / 10,
    y: Math.round((dispH - (+r[7] + +r[9]) / scale) * fy * 10) / 10,
    w: Math.round(+r[8] / scale * fx * 10) / 10,
    h: Math.round(+r[9] / scale * fy * 10) / 10,
    conf: Math.max(0, +r[10]) / 100,
  }));
  const avg = items.length ? items.reduce((a, w) => a + w.conf, 0) / items.length : 0;
  return { items, avg, w: 1684, h: 1191 };


}

// Render one page to a JPEG data URL so the drawing screen can show the real
// ISO page without keeping the whole PDF around.
async function pageThumb(page, maxW = (SMALL_DEVICE ? 1100 : 1400)) {
  // A sheet without its image is useless: the drawing screen has nothing to
  // show. So never give up after one try - step down the size, which costs less
  // memory each time, and only return null when every size failed.
  let lastErr = null;
  for (const w of [maxW, 900, 640]) {
    try {
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(2, w / Math.max(base.width, base.height));
      const vp = page.getViewport({ scale });
      const c = document.createElement('canvas');
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const url = c.toDataURL('image/jpeg', 0.72);
      if (url && url.length > 800) return url;
    } catch (e) { lastErr = e; }
  }
  console.warn('[checkdown] page image failed:', lastErr && lastErr.message);
  return null;
}

// OCR one rectangle of the page. The canvas holds only the crop, so the memory
// cost is the crop's, not the page's, which is what lets a phone read the
// title block at a resolution the full page could never fit.
async function ocrRegion(page, rect, capPx) {
  const worker = await loadTesseract();
  const base = page.getViewport({ scale: 1 });          // displayed frame, rotation applied
  const dispW = base.width, dispH = base.height;
  const cw = Math.max(1, (rect.x1 - rect.x0) * dispW);
  const ch = Math.max(1, (rect.y1 - rect.y0) * dispH);
  const scale = Math.min(7, Math.max(1, (capPx || TB_CAP_PX) / cw));
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(cw * scale); canvas.height = Math.round(ch * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Shift the render so the crop's top-left lands on the canvas origin.
  await page.render({ canvasContext: ctx, viewport: vp,
    transform: [1, 0, 0, 1, -rect.x0 * dispW * scale, -rect.y0 * dispH * scale] }).promise;
  let res;
  try { res = await worker.recognize(canvas, {}, { tsv: true, text: false, blocks: false }); }
  finally { ocrLogger = null; }
  const rows = (res.data.tsv || '').split('\n').slice(1).map(l => l.split('\t'));
  const words = rows.filter(r => r[0] === '5' && r[11] && r[11].trim());
  const fx = 1684 / dispW, fy = 1191 / dispH;
  const items = words.map(r => {
    const dx = rect.x0 * dispW + (+r[6]) / scale;
    const dy = rect.y0 * dispH + (+r[7]) / scale;
    return {
      s: r[11].trim(),
      x: Math.round(dx * fx * 10) / 10,
      y: Math.round((dispH - (dy + (+r[9]) / scale)) * fy * 10) / 10,
      w: Math.round((+r[8]) / scale * fx * 10) / 10,
      h: Math.round((+r[9]) / scale * fy * 10) / 10,
      conf: Math.max(0, +r[10]) / 100,
      tb: 1,
    };
  });
  const avg = items.length ? items.reduce((a, w) => a + w.conf, 0) / items.length : 0;
  return { items, avg };
}

async function readPdf(file, onStep) {
  const buf = await file.arrayBuffer();
  // standardFontDataUrl matters: the rev-0 ISOs use Arial/Tahoma/Courier
  // without embedding them, and pdf.js needs the standard font metrics to give
  // correct text widths. Without it the widths are guesses and label grouping
  // gets unreliable.
  const doc = await pdfjsLib.getDocument({
    data: buf,
    standardFontDataUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/standard_fonts/',
  }).promise;
  const pages = [];
  // A rev-0 ISO is a text-layer PDF: read every page from its text and never
  // run OCR on it. Only files with no real text layer anywhere are scanned.
  let textPages = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    const pg = await doc.getPage(p);
    const tc = await pg.getTextContent();
    if (tc.items.filter(i => i.str.trim()).length >= 40) textPages++;
  }
  const textBased = textPages > 0;
  for (let p = 1; p <= doc.numPages; p++) {
    onStep && onStep(p, doc.numPages, 'parse', 0);
    const page = await doc.getPage(p);
    // Text layer first: pages that already have text skip OCR entirely.
    const tc = await page.getTextContent();
    const items = tc.items.filter(i => i.str.trim()).map(i => ({
      s: i.str, x: Math.round(i.transform[4] * 10) / 10, y: Math.round(i.transform[5] * 10) / 10,
      w: Math.round(i.width * 10) / 10, h: Math.round(i.height * 10) / 10,
    }));
    if (items.length < 40 && !textBased) {
      try {
        onStep && onStep(p, doc.numPages, 'ocr', 0);
        // The first pass can throw outright on a low-memory phone (the canvas
        // never fits). That is not a dead end: try once at a smaller size
        // before falling back, and remember that it failed so the screen can
        // say so plainly instead of pretending the sheet is empty.
        // Title block first: it is small, so it survives on a phone that
        // cannot hold the whole sheet, and it is what names the ISO.
        // Step the crop size down until it reads: a big canvas can fail to
        // allocate on a phone, and a failed render throws inside pdf.js.
        let tbItems = [];
        for (const cap of [TB_CAP_PX, 2000, 1400]) {
          try {
            const tbr = await ocrRegion(page, TB_RECT, cap);
            if (tbr.items.length) { tbItems = tbr.items; break; }
            console.warn('[checkdown] title-block OCR read nothing at ' + cap + 'px on page ' + p);
          } catch (e) {
            console.warn('[checkdown] title-block OCR failed at ' + cap + 'px on page ' + p + ':', e && e.message);
          }
        }
        let o = null, ocrErr = null;
        const firstPx = OCR_FORCE_PX || OCR_FIRST_PX;
        try { o = await ocrPage(page, f => onStep && onStep(p, doc.numPages, 'ocr', f), firstPx); }
        catch (e) { ocrErr = e; }
        // A page that reads almost nothing is usually a render the phone could
        // not hold in memory. Retry once smaller and keep whichever read more.
        if (!o || o.items.length < 40) {
          try {
            const o2 = await ocrPage(page, f => onStep && onStep(p, doc.numPages, 'ocr', f), o ? OCR_RETRY_PX : OCR_SMALL_PX);
            if (!o || o2.items.length > o.items.length) o = o2;
          } catch (e) { ocrErr = ocrErr || e; }
        }
        const thumb = await pageThumb(page);
        if (o || tbItems.length) {
          // Title-block words come first: they are the ones that name the ISO,
          // and a low-resolution full-page read must not shadow them.
          const pageItems = tbItems.concat(o ? o.items : items);
          console.info('[checkdown] page ' + p + ': titleblock words ' + tbItems.length + ', page words ' + (o ? o.items.length : items.length));
          pages.push({ page: p, w: 1684, h: 1191, items: pageItems, ocr: true, ocrConf: o ? o.avg : 0,
            ocrWords: o ? o.items.length : 0, tbWords: tbItems.length, ocrFail: !o,
            img: thumb, rot: page.rotate || 0 });
          continue;
        }
        console.warn('[checkdown] OCR failed on page ' + p + ':', ocrErr && ocrErr.message);
      } catch (e) { console.warn('[checkdown] page ' + p + ' OCR branch failed:', e && e.message); }
    }
    const thumb = await pageThumb(page);
    pages.push({ page: p, w: page.view[2], h: page.view[3], items, img: thumb, rot: page.rotate || 0, noText: items.length < 40 });
  }
  return pages;
}

export async function importFiles(files, onStep) {
  const batch = { isos: [], warnings: [], packName: null, cover: false, files: files.length };
  importActive = true;
  try { return await importFilesInner(files, onStep, batch); }
  finally { importActive = false; keepTesseractWarm(); }
}

async function importFilesInner(files, onStep, batch) {
  for (const f of files) {
    try {
      const pages = await readPdf(f, onStep);
      const r = parseFile(pages, f.name);
      batch.isos.push(...r.isos);
      batch.warnings.push(...r.warnings.map(w => ({ ...w, file: f.name })));
      if (r.cover) { batch.cover = true; if (r.packName) batch.packName = r.packName; }
    } catch (e) {
      batch.warnings.push({ file: f.name, key: 'readFail', msg: e.message });
    }
  }
  batch.type = batch.cover ? 'pack' : (files.length > 1 ? 'group' : 'single');
  return batch;
}

export async function saveBatch(batch, tabName) {
  const tabId = 'tab-' + Date.now();
  const isoIds = [];
  for (const iso of batch.isos) {
    iso.tabId = tabId;
    await store.putIso(iso);
    if (!(await store.getReview(iso.id)).sheets) await store.putReview({ id: iso.id, items: {}, sheets: {} });
    isoIds.push(iso.id);
  }
  await store.putTab({ id: tabId, name: tabName, createdAt: Date.now(), isoIds });
  return tabId;
}

// ---------- router ----------
const app = document.getElementById('app');
// Two hash events for one navigation used to run two renders at once, and both
// painted, leaving the screen twice over. Runs are serialised and coalesced.
let routing = false, routePending = false;
export async function route() {
  if (routing) { routePending = true; return; }
  routing = true;
  try {
    do {
      routePending = false;
      await renderRoute();
    } while (routePending);
  } finally { routing = false; }
}
async function renderRoute() {
  const hash = location.hash || '#/';
  const parts = hash.slice(2).split('/');
  app.innerHTML = '';
  try {
    if (parts[0] === '' ) await V.home(app);
    else if (parts[0] === 'tab') await V.tabView(app, parts[1]);
    else if (parts[0] === 'sub') await V.subView(app, parts[1], decodeURIComponent(parts[2] || ''));
    else if (parts[0] === 'iso') await V.isoView(app, decodeURIComponent(parts[1]));
    else if (parts[0] === 'draw') await V.drawingView(app, decodeURIComponent(parts[1]));
    else if (parts[0] === 'sheet') await V.sheetView(app, decodeURIComponent(parts[1]), +parts[2], parts[3]);
    else if (parts[0] === 'report') await V.reportView(app, decodeURIComponent(parts[1]));
    else await V.home(app);
  } catch (e) {
    app.append(el('div', { class: 'content' }, el('div', { class: 'card' }, 'Error: ' + e.message)));
    console.error(e);
  }
}
window.addEventListener('hashchange', route);
route();
showIntro();

