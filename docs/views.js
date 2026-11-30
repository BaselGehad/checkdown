// CheckDown views: home/upload, pack, sub-area, ISO, sheet checklist, punch report.
import { t, isRTL } from './i18n.js?v=33';
import { store, settings } from './store.js?v=33';
import { el, toast, icon, header, importFiles, saveBatch } from './main.js?v=33';
import { orderItems, isoFromFileName } from './parser.js?v=33';

const enc = encodeURIComponent;
const itemKey = (sheetN, it, idx) => `${sheetN}|${it.kind}|${it.label}|${idx}`;
// Short ISO label: drop the area/project prefix when the id has one, but keep
// the whole id when the number came straight from the file name.
const shortIso = id => { const p = String(id || '').split('-'); return p.length > 2 ? p.slice(2).join('-') : id; };

// ---------- progress helpers ----------
function isoProgress(iso, rev) {
  let done = 0, bad = 0, total = 0;
  iso.sheets.forEach(s => s.items.forEach((it, i) => {
    total++;
    const m = rev.items[itemKey(s.n, it, i)];
    if (m && m.status && m.status !== 'pending') { done++; if (m.status !== 'match') bad++; }
  }));
  return { done, bad, total, pct: total ? Math.round(done / total * 100) : 0 };
}

// ---------- home: packs + upload ----------
export async function home(app) {
  app.append(header({ title: t('appName'), sub: t('tagline') }));
  const c = el('div', { class: 'content' });
  const tabs = await store.allTabs();
  const isos = await store.allIsos();
  const reviews = Object.fromEntries((await store.allReviews()).map(r => [r.id, r]));

  const up = el('button', { class: 'upload-zone', html: icon('upload') },
    el('span', { class: 'uz-title' }, t('upload')),
    el('span', { class: 'uz-sub' }, t('uploadHint')));
  up.onclick = pickFiles;
  c.append(up);

  if (!tabs.length) {
    c.append(el('div', { class: 'empty' }, el('img', { src: 'logo.svg', alt: '' }), el('div', {}, t('noTabs'))));
  }
  for (const tab of tabs.sort((a, b) => b.createdAt - a.createdAt)) {
    const tabIsos = tab.isoIds.map(id => isos.find(i => i.id === id)).filter(Boolean);
    let done = 0, total = 0, bad = 0;
    for (const iso of tabIsos) {
      const p = isoProgress(iso, reviews[iso.id] || { items: {} });
      done += p.done; total += p.total; bad += p.bad;
    }
    const row = el('button', { class: 'list-row', onclick: () => location.hash = '#/tab/' + tab.id },
      el('div', { class: 'grow' },
        el('div', { class: 'title' }, tab.name),
        el('div', { class: 'sub num' }, `${t('isoCount', { n: tabIsos.length })}${total ? ' · ' + t('itemsChecked', { done, total, bad }) : ''}`)),
      total && done === total ? el('span', { class: 'badge ok' }, '✓') : null,
      el('span', { class: 'chev', html: icon('chev') }));
    c.append(row);
  }
  app.append(c);
}

export function pickFiles() {
  const inp = el('input', { type: 'file', accept: '.pdf,application/pdf', multiple: '' });
  inp.onchange = () => { if (inp.files.length) runImport([...inp.files]); inp.remove(); };
  // Keep the input in the document: some mobile browsers ignore a click on a
  // detached file input, and it lets a test drive the import.
  inp.style.display = 'none';
  document.body.append(inp);
  inp.click();
}

async function runImport(files) {
  const app = document.getElementById('app');
  app.innerHTML = '';
  app.append(header({ title: t('parsing') }));
  const c = el('div', { class: 'content' });
  const stepEl = el('div', { class: 'card', style: 'text-align:center' }, '…');
  const fill = el('div', { class: 'progress-fill', style: 'width:0%' });
  c.append(el('div', { class: 'spin' }), stepEl, el('div', { class: 'progress-track' }, fill));
  app.append(c);
  // Real progress: page N of M, plus OCR's own percentage within that page.
  const batch = await importFiles(files, (p, n, phase, frac) => {
    const ocr = phase === 'ocr';
    const pct = ocr ? Math.round((frac || 0) * 100) : null;
    const label = t(ocr ? 'ocrStep' : 'parseStep', { n: p, total: n }).replace(/\s*…$/, '');
    stepEl.textContent = pct != null ? `${label} · ${pct}%` : `${label}…`;
    fill.style.width = `${Math.round(((p - 1 + (ocr ? (frac || 0) : 0)) / n) * 100)}%`;
  });
  confirmView(app, batch, files);
}

// ---------- confirm what was parsed (R4) ----------
// Tab name rules (Bassel, 05:42): a test pack names the tab, a single ISO names
// it after the ISO, and a multi-ISO upload gets an empty field for him to type.
// Creating never blocks: an empty name falls back to the first ISO number.
function defaultTabName(batch) {
  if (batch.packName) return batch.packName;
  if (batch.isos.length === 1) return batch.isos[0].id || '';
  return '';
}

function warnInfo(w) {
  switch (w.key) {
    case 'ocrLow': return { title: t('ocrLow'), hint: t('warnOcrLow') };
    case 'scanned': return { title: t('scannedMsg'), hint: t('warnScanned') };
    case 'noTitle': return { title: t('noTitleMsg'), hint: t('warnNoTitle') };
    case 'fromFileName': return { title: t('fromFileName'), hint: '' };
    case 'noBom': return { title: t('warnNoBom'), hint: '' };
    case 'noItems': return { title: t('noItemsTitle'), hint: t('warnNoItems') };
    case 'packNameMissing': return { title: t('packNameMissing'), hint: t('warnPack') };
    default: return { title: w.msg || w.key, hint: '' };
  }
}

function confirmView(app, batch, files) {
  app.innerHTML = '';
  app.append(header({ title: t('confirmTitle'), back: '#/' }));
  const c = el('div', { class: 'content' });

  const subs = {};
  for (const iso of batch.isos) (subs[iso.subArea || '?'] = subs[iso.subArea || '?'] || []).push(iso);

  const typeTxt = batch.type === 'pack' ? t('typePack') : batch.type === 'group' ? t('typeGroup') : t('typeSingle');
  c.append(el('div', { class: 'card' },
    el('dl', { class: 'kv' },
      el('dt', {}, t('confirmType')), el('dd', {}, typeTxt),
      el('dt', {}, t('totalIsos', { n: '' }).replace(': ', '')), el('dd', { class: 'num' }, String(batch.isos.length)))));

  const nameInp = el('input', { type: 'text', value: defaultTabName(batch), placeholder: t('tabNamePrompt') });
  c.append(el('div', { class: 'card' },
    el('div', { class: 'section-label' }, t('tabNamePrompt')), nameInp));

  if (batch.isos.length) {
    c.append(el('div', { class: 'section-label' }, t('subAreas')));
    for (const sub of Object.keys(subs).sort()) {
      const list = subs[sub];
      c.append(el('div', { class: 'card flat' },
        el('div', { style: 'font-weight:700' }, el('span', { class: 'num' }, sub)),
        el('div', { class: 'sub num', style: 'font-size:.82rem;color:var(--ink-soft)' },
          list.map(i => {
            const items = i.sheets.reduce((a, sh) => a + sh.items.length, 0);
            return `${shortIso(i.id)} (${t('sheetCount', { n: i.sheets.length }).replace(':', '')}${i.bom.totalSpools ? ', ' + t('spoolCount', { n: i.bom.totalSpools }).replace(':', '') : ''}, ${t('itemsRead', { n: items }).replace(':', '')})`;
          }).join(' · '))));
    }
  }

  // warnings: collapsed by default, each one says what to do about it
  const warns = [];
  for (const w of batch.warnings) warns.push({ where: `${w.file}${w.page ? ' p.' + w.page : ''}: `, ...warnInfo(w) });
  for (const iso of batch.isos) for (const w of iso.warnings)
    warns.push(w.key === 'spoolCount'
      ? { where: iso.id + ': ', title: `${t('spools')} ${w.found}/${w.stated}`, hint: t('warnSpool') }
      : { where: iso.id + ': ', ...warnInfo(w) });
  if (warns.length) {
    const det = el('details', { class: 'card flat warn-box' });
    det.append(el('summary', {}, `${t('warnings')} (${warns.length})`));
    const ul = el('ul', { class: 'warn-list' });
    for (const w of warns) ul.append(el('li', {},
      el('div', {}, w.where + w.title),
      w.hint ? el('div', { class: 'warn-hint' }, t('warnHelp') + ': ' + w.hint) : null));
    det.append(ul);
    c.append(det);
  }

  // actions: this screen always ends with something to tap
  const bottom = el('div', { class: 'sticky-bottom' });
  if (batch.isos.length) {
    const go = el('button', { class: 'big-btn' }, t('createTab'));
    go.onclick = async () => {
      const name = nameInp.value.trim() || defaultTabName(batch) || (batch.isos[0] && batch.isos[0].id) || 'Pack';
      const tabId = await saveBatch(batch, name);
      location.hash = '#/tab/' + tabId;
    };
    bottom.append(go);
  } else {
    c.append(el('div', { class: 'empty' }, t('noIsoRead')));
    const manual = el('button', { class: 'big-btn' }, t('addIsoManual'));
    manual.onclick = () => manualIsoSheet(batch, files, app);
    bottom.append(manual);
    if (files && files.length) {
      const retry = el('button', { class: 'big-btn secondary' }, t('retry'));
      retry.onclick = () => runImport(files);
      bottom.append(retry);
    }
    const back = el('button', { class: 'link-btn' }, t('back'));
    back.onclick = () => location.hash = '#/';
    bottom.append(back);
  }
  c.append(bottom);
  app.append(c);
}

// ISO number typed by hand: the file may be unreadable, or the title block may
// not match, but he still needs a place to record the punches.
function manualIsoSheet(batch, files, app) {
  const root = document.getElementById('overlay-root');
  const close = () => root.innerHTML = '';
  const firstName = (files && files[0] && files[0].name) || (batch.isos[0] && batch.isos[0].fileName) || '';
  const guess = isoFromFileName(firstName);
  const inp = el('input', { type: 'text', class: 'num', placeholder: t('isoNoHint') });
  inp.value = guess ? guess.isoId : '';
  const save = el('button', { class: 'big-btn' }, t('save'));
  save.onclick = () => {
    const id = inp.value.trim().toUpperCase();
    if (!id) { inp.focus(); return; }
    if (!batch.isos.some(x => x.id === id)) {
      batch.isos.push({
        id, fileName: firstName, subArea: (guess && guess.isoId === id && guess.subArea) || (id.match(/^([A-Z0-9]+)-/) || [])[1] || '',
        lineNo: null, rev: null, sheetCount: null, header: {}, bom: { rows: [], totalSpools: null },
        sheets: [{ n: 1, items: [], conts: [] }], warnings: [], manual: true,
      });
      batch.type = batch.isos.length > 1 ? 'group' : 'single';
    }
    close();
    confirmView(app, batch, files);
  };
  const box = el('div', { class: 'sheet' }, el('div', { class: 'grab' }),
    el('h2', {}, t('manualIsoTitle')),
    el('div', { class: 'sub', style: 'font-size:.82rem;color:var(--ink-soft);margin-bottom:8px' }, t('manualIsoNote')),
    inp,
    el('div', { class: 'btn-row' }, save, el('button', { class: 'big-btn secondary', onclick: close }, t('cancel'))));
  root.append(el('div', { class: 'sheet-backdrop', onclick: close }, box));
}

// ---------- pack view: sub-areas ----------
export async function tabView(app, tabId) {
  const tab = await store.getTab(tabId);
  if (!tab) return home(app);
  const isos = (await Promise.all(tab.isoIds.map(id => store.getIso(id)))).filter(Boolean);
  const reviews = Object.fromEntries((await Promise.all(tab.isoIds.map(id => store.getReview(id)))).map(r => [r.id, r]));
  let done = 0, total = 0, bad = 0;
  const subs = {};
  for (const iso of isos) {
    const p = isoProgress(iso, reviews[iso.id] || { items: {} });
    done += p.done; total += p.total; bad += p.bad;
    (subs[iso.subArea || '?'] = subs[iso.subArea || '?'] || []).push({ iso, p });
  }
  app.append(header({
    title: tab.name, back: '#/',
    progress: total ? { pct: Math.round(done / total * 100), label: t('itemsChecked', { done, total, bad }) } : null,
  }));
  const c = el('div', { class: 'content' });
  c.append(el('div', { class: 'card flat num', style: 'font-size:.85rem;color:var(--ink-soft)' }, t('totalIsos', { n: isos.length })));
  for (const sub of Object.keys(subs).sort()) {
    const list = subs[sub];
    const sd = list.reduce((a, x) => a + x.p.done, 0), st = list.reduce((a, x) => a + x.p.total, 0);
    c.append(el('button', { class: 'list-row', onclick: () => location.hash = `#/sub/${tabId}/${enc(sub)}` },
      el('span', { class: 'dot' + (st && sd === st ? ' ok' : '') }),
      el('div', { class: 'grow' },
        el('div', { class: 'title num' }, sub),
        el('div', { class: 'sub num' }, `${t('isoCount', { n: list.length })} · ${sd}/${st}`)),
      el('span', { class: 'chev', html: icon('chev') })));
  }
  // pack-level report + delete
  const rep = el('button', { class: 'big-btn secondary', html: icon('report') }, t('punchReport'));
  rep.onclick = () => location.hash = '#/report/' + enc('tab:' + tabId);
  const del = el('button', { class: 'big-btn danger' }, t('deleteTab'));
  del.onclick = async () => {
    if (!confirm(t('deleteTabSure'))) return;
    for (const id of tab.isoIds) { await store.delIso(id); await store.delReview(id); }
    await store.delTab(tabId); location.hash = '#/';
  };
  c.append(rep, del);
  app.append(c);
}

// ---------- sub-area: ISO list + search (R8) ----------
export async function subView(app, tabId, sub) {
  const tab = await store.getTab(tabId);
  const isos = (await Promise.all(tab.isoIds.map(id => store.getIso(id)))).filter(i => i && (i.subArea || '?') === sub);
  const reviews = Object.fromEntries((await Promise.all(isos.map(i => store.getReview(i.id)))).map(r => [r.id, r]));
  app.append(header({ title: sub, sub: t('isoCount', { n: isos.length }), back: '#/tab/' + tabId }));
  const c = el('div', { class: 'content' });
  const search = el('input', { type: 'search', placeholder: t('searchIso'), class: 'num' });
  const listEl = el('div', { style: 'display:flex;flex-direction:column;gap:10px' });
  const render = () => {
    const q = search.value.trim();
    listEl.innerHTML = '';
    const hits = isos.filter(i => !q || i.id.includes(q));
    if (!hits.length) listEl.append(el('div', { class: 'empty' }, t('noResults')));
    for (const iso of hits.sort((a, b) => a.id.localeCompare(b.id))) {
      const p = isoProgress(iso, reviews[iso.id] || { items: {} });
      listEl.append(el('button', { class: 'list-row', onclick: () => location.hash = '#/draw/' + enc(iso.id) },
        el('span', { class: 'dot' + (p.total && p.done === p.total ? ' ok' : p.bad ? ' bad' : '') }),
        el('div', { class: 'grow' },
          el('div', { class: 'title num' }, iso.id),
          el('div', { class: 'sub num' }, `${t('sheetCount', { n: iso.sheets.length })} · ${t('spoolCount', { n: iso.bom.totalSpools || '—' })} · ${p.done}/${p.total}`)),
        el('span', { class: 'chev', html: icon('chev') })));
    }
  };
  search.oninput = render;
  c.append(search, listEl);
  render();
  app.append(c);
}

// ---------- ISO view: header info + sheets ----------
export async function isoView(app, isoId) {
  const iso = await store.getIso(isoId);
  if (!iso) { toast(t('noResults')); return home(app); }
  const rev = await store.getReview(isoId);
  const p = isoProgress(iso, rev);
  app.append(header({
    title: iso.id, back: '#/', sub: t('rev', { n: iso.rev || '0' }) + ' · ' + t('sheetCount', { n: iso.sheets.length }),
    progress: { pct: p.pct, label: t('itemsChecked', { done: p.done, total: p.total, bad: p.bad }) },
  }));
  const c = el('div', { class: 'content' });
  const H = iso.header || {};
  const info = [
    [t('isoNo'), iso.id], [t('lineNo'), iso.lineNo], [t('subArea'), iso.subArea],
    [t('pid'), H.pid], [t('spec'), H.spec], [t('material'), H.material], [t('rating'), H.rating],
  ].filter(x => x[1]);
  c.append(el('div', { class: 'card' }, el('div', { class: 'section-label' }, t('isoInfo')),
    el('dl', { class: 'kv num' }, info.flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]))));

  if (!iso.sheets.some(sh => sh.items.length)) {
    const first = iso.sheets[0] && iso.sheets[0].n;
    const go = el('button', { class: 'big-btn' }, t('openAndAdd'));
    go.onclick = () => location.hash = `#/sheet/${enc(iso.id)}/${first || 1}`;
    c.append(el('div', { class: 'card' },
      el('div', { style: 'font-weight:700;margin-bottom:4px' }, t('noItemsTitle')),
      el('div', { class: 'sub', style: 'font-size:.82rem;color:var(--ink-soft);margin-bottom:10px' }, t('warnNoItems')),
      go));
  }
  c.append(el('div', { class: 'section-label' }, t('sheets')));
  for (const s of iso.sheets) {
    const sr = rev.sheets[s.n] || {};
    let sd = 0; s.items.forEach((it, i) => { const m = rev.items[itemKey(s.n, it, i)]; if (m && m.status && m.status !== 'pending') sd++; });
    const spools = s.items.filter(i => i.kind === 'spool').length;
    c.append(el('button', { class: 'list-row', onclick: () => location.hash = `#/sheet/${enc(iso.id)}/${s.n}` },
      el('span', { class: 'dot' + (sr.reviewed ? ' ok' : '') }),
      el('div', { class: 'grow' },
        el('div', { class: 'title' }, t('sheet', { n: s.n })),
        el('div', { class: 'sub num' }, `${t('spoolCount', { n: spools })} · ${sd}/${s.items.length}`)),
      sr.reviewed ? el('span', { class: 'badge ok' }, t('reviewed')) : null,
      el('span', { class: 'chev', html: icon('chev') })));
  }
  app.append(c);
}

// ---------- sheet checklist ----------
export async function sheetView(app, isoId, sheetN, startKey) {
  const iso = await store.getIso(isoId);
  const rev = await store.getReview(isoId);
  const sheet = iso.sheets.find(s => s.n === sheetN);
  if (!sheet) return isoView(app, isoId);
  const sr = rev.sheets[sheetN] || (rev.sheets[sheetN] = {});

  // display order: default parsed order; ?rev flips; start from a continuation point
  let items = sheet.items.map((it, i) => ({ it, idx: i }));
  let reversed = sessionStorage.getItem(`cd.rev.${isoId}.${sheetN}`) === '1';
  if (startKey) {
    const cont = sheet.conts[+startKey];
    if (cont) {
      const ordered = orderItems(items.map(x => ({ x, pt: x.it })), null);
      items = ordered.map(o => o.x);
    }
  }
  if (reversed) items.reverse();

  const marks = () => {
    let done = 0, bad = 0;
    sheet.items.forEach((it, i) => { const m = rev.items[itemKey(sheetN, it, i)]; if (m && m.status && m.status !== 'pending') { done++; if (m.status !== 'match') bad++; } });
    return { done, bad, total: sheet.items.length };
  };
  const pr = marks();
  const spoolN = sheet.items.filter(i => i.kind === 'spool').length;
  app.append(header({
    title: `${shortIso(iso.id)}`, sub: `${t('sheetOf', { n: sheetN, total: iso.sheetCount || iso.sheets.length })} · ${t('spoolsOnSheet', { n: spoolN })}`,
    back: '#/draw/' + enc(isoId),
    progress: { pct: Math.round(pr.done / (pr.total || 1) * 100), label: t('itemsChecked', pr) },
  }));
  const c = el('div', { class: 'content' });

  // direction flip (P3b)
  const flip = el('button', { class: 'chip', html: icon('reverse') + ' ' }, t('reverseOrder'));
  flip.style.display = 'flex'; flip.style.alignItems = 'center'; flip.style.gap = '6px';
  flip.querySelector('svg').style.width = '16px';
  flip.onclick = () => { sessionStorage.setItem(`cd.rev.${isoId}.${sheetN}`, reversed ? '0' : '1'); rerender(); };
  c.append(el('div', { class: 'chips' }, flip));

  const listEl = el('div', { style: 'display:flex;flex-direction:column;gap:10px' });
  c.append(listEl);

  if (!sheet.items.length) c.append(el('div', { class: 'empty' }, t('itemsEmpty')));
  for (const { it, idx } of items) listEl.append(itemCard(iso, rev, sheet, it, idx, rerender));

  // manual items: OCR can miss one, or the ISO was typed in by hand
  const addBtn = el('button', { class: 'big-btn secondary' }, '+ ' + t('addItem'));
  addBtn.onclick = () => addItemSheet(iso, sheet, rerender);
  c.append(addBtn);

  // continuations at the bottom (R10)
  if (sheet.conts.length) {
    c.append(el('div', { class: 'section-label' }, t('contOn')));
    for (let ci = 0; ci < sheet.conts.length; ci++) {
      const cont = sheet.conts[ci];
      c.append(await contRow(iso, sheetN, cont, ci));
    }
  }

  // free comment saved with the sheet (R13)
  c.append(el('div', { class: 'section-label' }, t('pageComment')));
  const ta = el('textarea', { placeholder: t('pageCommentPlaceholder') });
  ta.value = sr.comment || '';
  ta.onchange = async () => { sr.comment = ta.value; await store.putReview(rev); };
  c.append(ta);

  // reviewed mark (R11)
  const rbtn = el('button', { class: 'big-btn' + (sr.reviewed ? '' : ' secondary'), html: sr.reviewed ? icon('check') : '' },
    sr.reviewed ? t('reviewedDone') : t('markReviewed'));
  rbtn.onclick = async () => { sr.reviewed = !sr.reviewed; await store.putReview(rev); rerender(); };
  c.append(el('div', { class: 'sticky-bottom' }, rbtn));

  app.append(c);
  function rerender() {
    const appEl = document.getElementById('app');
    appEl.innerHTML = '';
    sheetView(appEl, isoId, sheetN);
  }
}

async function contRow(iso, sheetN, cont, ci) {
  if (cont.type === 'conn') {
    return el('div', { class: 'card flat' },
      el('div', { style: 'font-weight:650' }, t('connTo')),
      el('div', { class: 'sub num', style: 'font-size:.82rem;color:var(--ink-soft)' },
        `${cont.equipment || ''}${cont.nozzle ? ' · ' + t('nozzle') + ' ' + cont.nozzle : ''} · ${coordTxt(cont.coords)}`));
  }
  // CONT. ON: same ISO -> pair sheet by coords; other ISO -> open it if loaded
  let label, action = null, loaded = true;
  if (cont.otherIso) {
    const target = await store.getIso(cont.target);
    label = t('contOnIso', { iso: cont.target });
    loaded = !!target;
    if (target) {
      const sn = findContSheet(target, cont.coords) || (target.sheets[0] && target.sheets[0].n);
      action = () => location.hash = `#/sheet/${enc(target.id)}/${sn}`;
    }
  } else {
    const sn = findContSheet(iso, cont.coords, sheetN);
    label = t('contOnSheet', { n: sn || '?' });
    if (sn) action = () => location.hash = `#/sheet/${enc(iso.id)}/${sn}`;
  }
  return el('div', { class: 'card flat', style: 'display:flex;align-items:center;gap:10px' },
    el('div', { class: 'grow', style: 'flex:1' },
      el('div', { style: 'font-weight:650' }, label),
      el('div', { class: 'sub num', style: 'font-size:.8rem;color:var(--ink-soft)' }, coordTxt(cont.coords))),
    action ? el('button', { class: 'chip on', onclick: action }, t('openThere'))
      : el('span', { class: 'badge info' }, t('contNotLoaded')));
}
function coordTxt(coords = {}) { return [coords.w && 'W ' + coords.w, coords.n && 'N ' + coords.n, coords.el].filter(Boolean).join(' · '); }
function findContSheet(iso, coords, exceptSheet) {
  for (const s of iso.sheets) {
    if (s.n === exceptSheet) continue;
    for (const c of s.conts) {
      if (c.coords && coords && c.coords.w === coords.w && c.coords.n === coords.n && c.coords.el === coords.el) return s.n;
    }
  }
  return null;
}

// ---------- one checklist item ----------
function itemCard(iso, rev, sheet, it, idx, rerender) {
  const key = itemKey(sheet.n, it, idx);
  const m = rev.items[key] || {};
  const status = m.status || 'pending';
  const card = el('div', { class: `item-card st-${status}` },
    el('div', { class: 'ic', html: icon(it.kind === 'blind' ? 'blind' : it.kind) }),
    el('div', { class: 'grow' },
      el('div', { class: 'title num' }, prettyLabel(it)),
      it.sub ? el('div', { class: 'sub num' }, it.sub) : null,
      m.text ? el('div', { class: 'punch-note' }, m.text) : null,
      m.category ? el('div', { class: 'punch-note num' }, m.category) : null),
    el('div', { class: 'mark-btns' },
      el('button', { class: 'mark-btn' + (status === 'match' ? ' on-yes' : ''), 'aria-label': t('match'), html: icon('check'), onclick: async () => { rev.items[key] = { status: 'match' }; await store.putReview(rev); rerender(); } }),
      el('button', { class: 'mark-btn' + (status !== 'pending' && status !== 'match' ? ' on-no' : ''), 'aria-label': t('notMatch'), html: icon('cross'), onclick: () => punchSheet(iso, rev, sheet, it, idx, rerender) })));
  return card;
}
function prettyLabel(it) {
  if (it.kind === 'spool') return it.label;
  if (it.kind === 'weld') return it.label;
  return it.label;
}

// ---------- add an item by hand ----------
function addItemSheet(iso, sheet, rerender) {
  const root = document.getElementById('overlay-root');
  const close = () => root.innerHTML = '';
  const kinds = ['spool', 'weld', 'valve', 'fitting', 'support', 'blind'];
  const labelFor = k => t(k === 'spool' ? 'kindSpool' : k === 'weld' ? 'kindWeld' : k === 'valve' ? 'kindValve'
    : k === 'fitting' ? 'kindFitting' : k === 'support' ? 'kindSupport' : 'kindBlind');
  const nextSpool = () => {
    const nums = sheet.items.filter(i => i.kind === 'spool')
      .map(i => +(((i.label || '').match(/\d+/) || [0])[0]));
    return 'SP' + String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0');
  };
  let kind = 'spool';
  const chips = el('div', { class: 'chips' });
  const inp = el('input', { type: 'text', class: 'num', placeholder: t('itemLabel') });
  inp.value = nextSpool();
  const renderKinds = () => {
    chips.innerHTML = '';
    for (const k of kinds) {
      const ch = el('button', { class: 'chip' + (k === kind ? ' on' : '') }, labelFor(k));
      ch.onclick = () => { kind = k; if (k === 'spool') inp.value = nextSpool(); renderKinds(); };
      chips.append(ch);
    }
  };
  renderKinds();
  const save = el('button', { class: 'big-btn' }, t('save'));
  save.onclick = async () => {
    const label = inp.value.trim().toUpperCase();
    if (!label) { inp.focus(); return; }
    sheet.items.push({ kind, label, x: 0, y: 0, w: 0, h: 0, manual: true });
    await store.putIso(iso);
    close(); rerender();
  };
  const box = el('div', { class: 'sheet' }, el('div', { class: 'grab' }),
    el('h2', {}, t('addItem')),
    el('div', { class: 'section-label' }, t('itemKind')),
    chips, inp,
    el('div', { class: 'btn-row' }, save, el('button', { class: 'big-btn secondary', onclick: close }, t('cancel'))));
  root.append(el('div', { class: 'sheet-backdrop', onclick: close }, box));
}

// ---------- punch bottom sheet ----------
function punchSheet(iso, rev, sheet, it, idx, rerender) {
  const key = itemKey(sheet.n, it, idx);
  const m = rev.items[key] || { status: 'notmatch' };
  const root = document.getElementById('overlay-root');
  const close = () => root.innerHTML = '';

  const box = el('div', { class: 'sheet' }, el('div', { class: 'grab' }),
    el('h2', { class: 'num' }, it.label),
    el('div', { class: 'sub', style: 'color:var(--ink-soft);font-size:.82rem' }, `${t('sheet', { n: sheet.n })} · ${iso.id}`));

  // reason presets per kind
  let presets = [];
  if (it.kind === 'weld') presets = ['FW', 'FWC1', 'FWC2', 'revert to shop', 'misalignment'];
  if (it.kind === 'spool') presets = ['missed'];
  if (presets.length) {
    const chips = el('div', { class: 'chips' });
    for (const pr of presets) {
      const on = (m.reasons || []).includes(pr);
      const chip = el('button', { class: 'chip' + (on ? ' on' : '') }, pr === 'missed' ? t('missed') : pr);
      chip.onclick = () => {
        m.reasons = m.reasons || [];
        const i = m.reasons.indexOf(pr);
        i >= 0 ? m.reasons.splice(i, 1) : m.reasons.push(pr);
        chip.classList.toggle('on');
      };
      chips.append(chip);
    }
    box.append(chips);
    if (it.kind === 'spool') box.append(el('div', { style: 'font-size:.78rem;color:var(--ink-soft)' }, t('missedExplain')));
  }

  const ta = el('textarea', { placeholder: t('punchPlaceholder') });
  ta.value = m.text || '';
  box.append(ta);

  // category chips (R12)
  box.append(el('div', { class: 'section-label' }, t('punchCategory')));
  const catChips = el('div', { class: 'chips' });
  const renderCats = () => {
    catChips.innerHTML = '';
    for (const cat of settings.categories) {
      const chip = el('button', { class: 'chip num' + (m.category === cat ? ' on' : '') }, cat);
      chip.onclick = () => { m.category = m.category === cat ? null : cat; renderCats(); };
      catChips.append(chip);
    }
    const plus = el('button', { class: 'chip' }, '+ ' + t('addCategory'));
    plus.onclick = () => {
      const name = prompt(t('newCategory'));
      if (name && name.trim()) {
        settings.categories = [...settings.categories, name.trim()];
        m.category = name.trim(); renderCats();
      }
    };
    catChips.append(plus);
  };
  renderCats();
  box.append(catChips);

  const save = el('button', { class: 'big-btn' }, t('save'));
  save.onclick = async () => {
    m.text = ta.value.trim() || null;
    m.status = (m.reasons || []).includes('missed') ? 'missed' : 'notmatch';
    if (!m.text && !(m.reasons || []).length && !m.category) m.status = 'notmatch';
    rev.items[key] = m;
    await store.putReview(rev);
    close(); rerender();
  };
  const clr = el('button', { class: 'big-btn secondary' }, t('clear'));
  clr.onclick = async () => { delete rev.items[key]; await store.putReview(rev); close(); rerender(); };
  const cancel = el('button', { class: 'big-btn secondary' }, t('cancel'));
  cancel.onclick = close;
  box.append(save, clr, cancel);
  root.append(el('div', { class: 'sheet-backdrop', onclick: close }), box);
}

// ---------- drawing view: the ISO page itself, tap an item ----------
// The hash can fire twice for one navigation, which used to draw the screen
// twice and leave two headers stacked. Only the newest render may paint.
let drawSeq = 0;
export async function drawingView(app, isoId) {
  const my = ++drawSeq;
  const iso = await store.getIso(isoId);
  if (my !== drawSeq) return;
  if (!iso || !iso.sheets || !iso.sheets.length) return isoView(app, isoId);
  app.innerHTML = '';
  window.__cdIso = iso.id;
  const rev = await store.getReview(iso.id);
  const sheets = iso.sheets;
  let idx = 0;
  try { const v = sessionStorage.getItem('cd.dwg.' + iso.id); if (v != null) idx = Math.min(sheets.length - 1, Math.max(0, +v)); } catch (e) {}

  const counts = () => {
    const allKeys = sheets.flatMap(s => s.items.map((it, i) => itemKey(s.n, it, i)));
    let done = 0, bad = 0;
    for (const k of allKeys) {
      const m = rev.items[k];
      if (m && m.status && m.status !== 'pending') { done++; if (m.status !== 'match') bad++; }
    }
    return { done, bad, total: allKeys.length };
  };

  const head = el('div');
  const wrap = el('div');
  // Own the screen outright: whatever earlier renders left behind is dropped,
  // so the drawing can never appear twice.
  app.replaceChildren(head, wrap);

  // The screen opened with one copy of the sheets; items can change under it
  // (added by hand, or the file read again), so re-read the ISO and repaint.
  const reload = async () => {
    try {
      const fresh = await store.getIso(iso.id);
      if (fresh && fresh.sheets && fresh.sheets.length) {
        sheets.length = 0; sheets.push(...fresh.sheets);
        idx = Math.min(idx, sheets.length - 1);
      }
    } catch (e) {}
    paint();
  };

  const paint = () => {
    app.replaceChildren(head, wrap);
    const sheet = sheets[idx];
    const c = counts();
    head.innerHTML = '';
    head.append(header({
      title: shortIso(iso.id),
      back: '#/',
      sub: `${t('sheet', { n: sheet.n })}/${iso.sheets.length} · ` +
        (c.total ? `${c.done}/${c.total}` + (c.bad ? ` · ${c.bad} ${t('wrong')}` : '') : t('noItemsShort')),
    }));

    wrap.innerHTML = '';
    const stage = el('div', { class: 'dwg-stage' });
    const paper = el('div', { class: 'dwg-paper' });
    if (sheet.img) paper.append(el('img', { src: sheet.img, alt: '' }));
    else paper.append(el('div', { class: 'dwg-noimg' },
      el('div', { class: 'dwg-noimg-t' }, t('noPageImage')),
      el('div', { class: 'dwg-noimg-h' }, t('noImageHint'))));
    // The stage takes the page's own shape, so the drawing fills the screen
    // instead of floating in an empty box.
    const fitStage = () => {
      const im = paper.querySelector('img');
      if (!im || !im.naturalWidth) return;
      const h = Math.round(stage.clientWidth * im.naturalHeight / im.naturalWidth);
      stage.style.height = h + 'px';
      paper.style.width = stage.clientWidth + 'px';
      paper.style.height = h + 'px';
    };
    const rot = sheet.rot || 0, pw = sheet.pw || 1684, ph = sheet.ph || 1191;
    const pos = it => {
      let x = it.x / pw, y = 1 - it.y / ph;
      if (rot === 90) { const q = x; x = y; y = 1 - q; }
      else if (rot === 180) { x = 1 - x; y = 1 - y; }
      else if (rot === 270) { const q = x; x = 1 - y; y = q; }
      return [x * 100, y * 100];
    };
    // Items added by hand carry no position on the drawing; park them in a
    // tidy row along the bottom edge so they are still tappable, never stacked
    // on top of each other in the corner.
    let manualSeen = 0;
    const manualPos = () => {
      const n = manualSeen++;
      return [((120 + (n % 8) * 190) / 1684) * 100, (1 - (90 + Math.floor(n / 8) * 80) / 1191) * 100];
    };
    sheet.items.forEach((it, i) => {
      const k = itemKey(sheet.n, it, i);
      const st = (rev.items[k] || {}).status || '';
      const [x, y] = it.manual ? manualPos() : pos(it);
      const b = el('button', {
        class: 'dwg-dot' + (st === 'match' ? ' ok' : (st ? ' bad' : '')),
        style: `left:${x.toFixed(2)}%;top:${y.toFixed(2)}%`,
        'aria-label': prettyLabel(it),
      }, String(i + 1));
      b.onclick = e => { e.stopPropagation(); openCard(sheet, it, i); };
      paper.append(b);
    });
    stage.append(paper);
    wrap.append(stage);
    // A sheet with no items must say so plainly and offer a way forward,
    // instead of showing a drawing and a silent 0/0.
    if (!sheet.items.length) {
      wrap.append(el('div', { class: 'dwg-empty' },
        el('div', { class: 'dwg-empty-t' }, t('noItemsSheet')),
        el('div', { class: 'dwg-empty-h' }, t('noItemsHint')),
        el('div', { class: 'dwg-empty-b' },
          el('button', { class: 'big-btn', onclick: () => addItemSheet(iso, sheet, reload) }, '+ ' + t('addManually')),
          el('button', { class: 'big-btn secondary', onclick: () => { location.hash = '#/iso/' + encodeURIComponent(iso.id); } }, t('itemsList')))));
    }
    const im = paper.querySelector('img');
    if (im) { if (im.complete) fitStage(); else im.onload = fitStage; }
    attachGestures(stage, paper);
    try { sessionStorage.setItem('cd.dwg.' + iso.id, String(idx)); } catch (e) {}
  };


  // Pinch to zoom, drag to pan, swipe to change sheet. A 40-item ISO page on a
  // phone is unreadable without it, and the dots need room to separate.
  let zs = 1, zx = 0, zy = 0;
  const applyZoom = paper => {
    paper.style.transform = `translate(${zx}px,${zy}px) scale(${zs})`;
    paper.style.setProperty('--inv', 1 / zs);
  };
  const clampZoom = stage => {
    const w = stage.clientWidth, h = stage.clientHeight;
    zx = Math.min(0, Math.max(w - w * zs, zx));
    zy = Math.min(0, Math.max(h - h * zs, zy));
  };
  const zoomAt = (stage, paper, f, cx, cy) => {
    const ns = Math.min(6, Math.max(1, zs * f)), k = ns / zs;
    zx = cx - (cx - zx) * k; zy = cy - (cy - zy) * k; zs = ns;
    clampZoom(stage); applyZoom(paper);
  };
  const attachGestures = (stage, paper) => {
    zs = 1; zx = 0; zy = 0; applyZoom(paper);
    const pts = new Map();
    let start = null, moved = false, t0 = 0, x0 = 0;
    stage.addEventListener('pointerdown', e => {
      stage.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) { start = { x: e.clientX - zx, y: e.clientY - zy }; moved = false; t0 = Date.now(); x0 = e.clientX; }
    });
    stage.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const prev = [...pts.values()];
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2) {
        const cur = [...pts.values()];
        const d0 = Math.hypot(prev[0].x - prev[1].x, prev[0].y - prev[1].y) || 1;
        const d1 = Math.hypot(cur[0].x - cur[1].x, cur[0].y - cur[1].y) || 1;
        const r = stage.getBoundingClientRect();
        zoomAt(stage, paper, d1 / d0, (cur[0].x + cur[1].x) / 2 - r.left, (cur[0].y + cur[1].y) / 2 - r.top);
        moved = true; start = null;
      } else if (start) {
        const nx = e.clientX - start.x, ny = e.clientY - start.y;
        if (Math.abs(nx - zx) > 6 || Math.abs(ny - zy) > 6) moved = true;
        zx = nx; zy = ny; clampZoom(stage); applyZoom(paper);
      }
    });
    const end = e => {
      pts.delete(e.pointerId);
      if (pts.size === 0) {
        const dx = e.clientX - x0;
        if (!moved && zs === 1 && Date.now() - t0 < 600 && Math.abs(dx) > 60) {
          const n = dx < 0 ? Math.min(sheets.length - 1, idx + 1) : Math.max(0, idx - 1);
          if (n !== idx) { idx = n; paint(); return; }
        }
        start = null;
      }
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', e => { pts.delete(e.pointerId); start = null; });
    stage.addEventListener('dblclick', e => {
      const r = stage.getBoundingClientRect();
      if (zs > 1.2) { zs = 1; zx = 0; zy = 0; applyZoom(paper); }
      else zoomAt(stage, paper, 2.4, e.clientX - r.left, e.clientY - r.top);
    });
  };

  const openCard = (sheet, it, i) => {
    const k = itemKey(sheet.n, it, i);
    const root = document.getElementById('overlay-root');
    const close = () => root.innerHTML = '';
    const mark = async st => {
      rev.items[k] = { ...(rev.items[k] || {}), status: st };
      await store.putReview(rev); close(); paint();
    };
    const card = el('div', { class: 'dwg-card' },
      el('div', { class: 'dwg-who' },
        el('div', { class: 'dwg-n num' }, String(i + 1)),
        el('div', { class: 'grow' },
          el('div', { class: 'dwg-l1 num' }, prettyLabel(it)),
          el('div', { class: 'dwg-l2 num' }, [it.sub, t('sheet', { n: sheet.n })].filter(Boolean).join(' · ')))),
      el('div', { class: 'dwg-two' },
        el('button', { class: 'dwg-big ok', onclick: () => mark('match') }, t('match')),
        el('button', { class: 'dwg-big bad', onclick: () => { close(); punchSheet(iso, rev, sheet, it, i, paint); } }, t('wrong'))),
      el('button', { class: 'dwg-more', onclick: () => { close(); punchSheet(iso, rev, sheet, it, i, paint); } }, t('more')));
    root.append(el('div', { class: 'sheet-backdrop', onclick: close }), card);
  };

  const chooseSheet = () => {
    const root = document.getElementById('overlay-root');
    const close = () => root.innerHTML = '';
    const box = el('div', { class: 'sheet' }, el('div', { class: 'grab' }),
      el('h2', {}, t('sheets')), el('div', { class: 'sub', style: 'color:var(--ink-soft);font-size:.8rem' }, shortIso(iso.id)));
    sheets.forEach((sh, n) => {
      let done = 0;
      sh.items.forEach((it, i) => { const m = rev.items[itemKey(sh.n, it, i)]; if (m && m.status && m.status !== 'pending') done++; });
      const b = el('button', { class: 'dwg-sheetrow' + (n === idx ? ' on' : '') },
        el('span', { class: 'num' }, `${t('sheet', { n: sh.n })}`),
        el('span', { class: 'num', style: 'color:var(--ink-soft)' }, `${done}/${sh.items.length}`));
      b.onclick = () => { idx = n; close(); paint(); };
      box.append(b);
    });
    root.append(el('div', { class: 'sheet-backdrop', onclick: close }), box);
  };

  paint();
}

// ---------- punch report ----------
export async function reportView(app, idRaw) {
  let title, isos = [];
  if (idRaw.startsWith('tab:')) {
    const tab = await store.getTab(idRaw.slice(4));
    title = tab.name;
    isos = (await Promise.all(tab.isoIds.map(id => store.getIso(id)))).filter(Boolean);
  } else {
    const iso = await store.getIso(idRaw);
    title = iso.id; isos = [iso];
  }
  app.append(header({ title: t('punchReport'), sub: title, back: '#/' }));
  const c = el('div', { class: 'content' });
  const punches = [];
  for (const iso of isos) {
    const rev = await store.getReview(iso.id);
    for (const s of iso.sheets) s.items.forEach((it, i) => {
      const m = rev.items[itemKey(s.n, it, i)];
      if (m && m.status && m.status !== 'pending' && m.status !== 'match')
        punches.push({ iso, sheet: s, it, m });
    });
  }
  c.append(el('div', { class: 'card flat num', style: 'font-size:.85rem;color:var(--ink-soft)' },
    `${title} · ${new Date().toLocaleDateString('en-GB')} · ${t('reportItems', { n: punches.length })}`));
  if (!punches.length) c.append(el('div', { class: 'empty' }, t('reportEmpty')));
  for (const p of punches) {
    c.append(el('div', { class: 'item-card st-notmatch' },
      el('div', { class: 'ic', html: icon(p.it.kind === 'blind' ? 'blind' : p.it.kind) }),
      el('div', { class: 'grow' },
        el('div', { class: 'title num' }, `${p.it.label} · ${t('sheet', { n: p.sheet.n })}`),
        el('div', { class: 'sub num' }, p.iso.id),
        p.m.status === 'missed' ? el('div', { class: 'punch-note' }, t('missed')) : null,
        (p.m.reasons || []).length ? el('div', { class: 'punch-note num' }, p.m.reasons.join(', ')) : null,
        p.m.text ? el('div', { class: 'punch-note' }, p.m.text) : null),
      p.m.category ? el('span', { class: 'badge bad num' }, p.m.category) : null));
  }
  const copyBtn = el('button', { class: 'big-btn secondary' }, t('copyText'));
  copyBtn.onclick = async () => {
    const lines = [t('punchReport') + ' — ' + title, new Date().toLocaleString('en-GB'), ''];
    for (const p of punches) lines.push(
      `# ${p.it.label} | ${p.iso.id} | sheet ${p.sheet.n} | ${p.m.status}${p.m.category ? ' | cat ' + p.m.category : ''}` +
      ((p.m.reasons || []).length ? ' | ' + p.m.reasons.join(', ') : '') + (p.m.text ? ' | ' + p.m.text : ''));
    await navigator.clipboard.writeText(lines.join('\n')).catch(() => {});
    toast(t('copied'));
  };
  const pdfBtn = el('button', { class: 'big-btn' }, t('sharePdf'));
  pdfBtn.onclick = () => { toast(t('printHint')); setTimeout(() => window.print(), 600); };
  c.append(el('div', { class: 'sticky-bottom' }, pdfBtn), copyBtn);
  app.append(c);
    }

