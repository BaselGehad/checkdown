// CheckDown views: home/upload, pack, sub-area, ISO, sheet checklist, punch report.
import { t, isRTL } from './i18n.js';
import { store, settings } from './store.js';
import { el, toast, icon, header, importFiles, saveBatch } from './main.js';
import { orderItems } from './parser.js';

const enc = encodeURIComponent;
const itemKey = (sheetN, it, idx) => `${sheetN}|${it.kind}|${it.label}|${idx}`;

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
  inp.onchange = () => inp.files.length && runImport([...inp.files]);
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
  confirmView(app, batch);
}

// ---------- confirm what was parsed (R4) ----------
function confirmView(app, batch) {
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

  const nameInp = el('input', { type: 'text', value: batch.packName || (batch.isos[0] ? batch.isos[0].subArea : '') });
  c.append(el('div', { class: 'card' },
    el('div', { class: 'section-label' }, t('tabNamePrompt')), nameInp));

  c.append(el('div', { class: 'section-label' }, t('subAreas')));
  for (const sub of Object.keys(subs).sort()) {
    const list = subs[sub];
    c.append(el('div', { class: 'card flat' },
      el('div', { style: 'font-weight:700' }, el('span', { class: 'num' }, sub)),
      el('div', { class: 'sub num', style: 'font-size:.82rem;color:var(--ink-soft)' },
        list.map(i => `${i.id.split('-').slice(2).join('-')} (${t('sheetCount', { n: i.sheets.length }).replace(':', '')}${i.bom.totalSpools ? ', ' + t('spoolCount', { n: i.bom.totalSpools }).replace(':', '') : ''})`).join(' · '))));
  }

  const warns = [];
  if (batch.cover && !batch.packName) warns.push(t('packNameMissing'));
  for (const w of batch.warnings) warns.push(`${w.file} p.${w.page}: ${t(w.key === 'scanned' ? 'scannedMsg' : w.key === 'ocrLow' ? 'ocrLow' : w.key === 'noTitle' ? 'noTitleMsg' : null) || w.msg || w.key}`);
  for (const iso of batch.isos) for (const w of iso.warnings)
    warns.push(w.key === 'spoolCount' ? `${iso.id}: ${t('spools')} ${w.found}/${w.stated}` : `${iso.id}: ${w.key}`);
  if (warns.length) c.append(el('div', { class: 'card flat' },
    el('div', { class: 'section-label' }, t('warnings')),
    el('ul', { class: 'warn-list' }, warns.map(w => el('li', {}, w)))));

  if (!batch.isos.length) {
    c.append(el('div', { class: 'empty' }, t('noIsoRead')));
    app.append(c); return;
  }
  const go = el('button', { class: 'big-btn' }, t('confirmGo'));
  go.onclick = async () => {
    const name = nameInp.value.trim() || batch.packName || 'Pack';
    const tabId = await saveBatch(batch, name);
    location.hash = '#/tab/' + tabId;
  };
  c.append(el('div', { class: 'sticky-bottom' }, go));
  app.append(c);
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
      listEl.append(el('button', { class: 'list-row', onclick: () => location.hash = '#/iso/' + enc(iso.id) },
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
    title: `${iso.id.split('-').slice(2).join('-')}`, sub: `${t('sheetOf', { n: sheetN, total: iso.sheetCount || iso.sheets.length })} · ${t('spoolsOnSheet', { n: spoolN })}`,
    back: '#/iso/' + enc(isoId),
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

  for (const { it, idx } of items) listEl.append(itemCard(iso, rev, sheet, it, idx, rerender));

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

