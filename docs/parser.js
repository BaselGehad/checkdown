// CheckDown ISO parser. Pure functions over pdf.js text items: {s, x, y, w, h} (PDF coords, y up).
// Works in the browser (app) and in Node (tests). No DOM, no pdf.js here.

const RX = {
  isoFull: /^(\d?[A-Z0-9]{3,})-?([A-Z]{2,4})-?(\d?[A-Z]{0,3}\d{5,})-?(\d{4})$/,
  isoRefSame: /^[A-Z]{2,4}-\d?[A-Z]{0,3}\d{5,}-\d{4}$/,          // INA-1B03618717-0001
  isoRefOther: /^\d[A-Z0-9]{3,}-[A-Z]{2,4}-\d?[A-Z]{0,3}\d{5,}-\d{4}$/, // 1B03A02-INA-...
  spoolLabel: /SP(\d{3})$/,
  support: /\bMG\d{2}-\d+-SS\b/,
  vent: /\bV[HN]\d+-PC\b/,
  int: /^\d{1,2}$/,
  coord: /^[WN]$|^EL\./,
  rev: /^\d{1,2}[A-Z]?$/,
};
const BOM = { posX: [1130, 1160], descX: [1155, 1175], identX: [1465, 1500], diaX: [1550, 1575], qtyX: [1595, 1620], minX: 1120 };
const SKETCH_MAX_X = 1120;

const near = (a, b, dx, dy) => Math.abs(a.x - b.x) <= dx && Math.abs(a.y - b.y) <= dy;
const isInt = s => /^\d+$/.test(s);

function titleBlock(page) {
  const its = page.items;
  // OCR splits the label as often as not ("ISOMETRIC" and "ID" as two words),
  // so accept the split form too instead of losing the whole ISO.
  let idLabel = its.find(i => /ISOMETRIC\s*ID/i.test(i.s));
  if (!idLabel) {
    const lab = its.find(i => /ISOMETRIC/i.test(i.s) &&
      its.some(o => /^ID\b/i.test(o.s) && Math.abs(o.y - i.y) < 8 && o.x > i.x && o.x - i.x < 110));
    if (lab) idLabel = { ...lab, s: lab.s + ' ID' };
  }
  if (!idLabel) {
    // Last resort for a cropped title block: the ISO number has a fixed shape
    // and sits in that block, so take the best match there.
    const cand = its.filter(i => i.tb && /^[A-Z0-9]{2,}-[A-Z0-9-]*\d{4,}/.test(i.s.replace(/\s/g, '')));
    if (!cand.length) return null;
    const isoId = cand[0].s.replace(/\s/g, '');
    return { isoId, lineNo: null, unit: null, service: null, seq: null, subline: null, sheet: null, sheets: null, rev: null };
  }
  const idVal = its.find(i => i.x > idLabel.x && near(i, idLabel, 400, 4) && /-/.test(i.s) && /\d{5,}/.test(i.s));
  // label row: UNIT SERVICE SEQUENCE SUBLINE SHEET OF SHEETS REV (y below id), values row below it
  const labRow = its.filter(i => /^(UNIT|SERVICE|SEQUENCE|SEQUENCE N\. SUBLINE|SUBLINE|SHEET|OF SHEETS|REV)$/i.test(i.s) && i.y < idLabel.y - 8 && i.y > idLabel.y - 45);
  const rowY = labRow.length ? Math.min(...labRow.map(i => i.y)) : idLabel.y - 30;
  const valY = rowY - 16;
  const vals = its.filter(i => Math.abs(i.y - valY) < 12 && i.x > 1350).sort((a, b) => a.x - b.x);
  const lab = n => labRow.find(i => i.s.toUpperCase().startsWith(n));
  const valUnder = label => {
    if (!label) return null;
    const c = vals.filter(v => Math.abs(v.x - label.x) < 40)
      .sort((a, b) => Math.abs(a.x - label.x) - Math.abs(b.x - label.x));
    return c.length ? c[0].s : null;
  };
  // values row is x-ordered: unit, service, seq, subline, sheet, ofSheets, rev (Technip template).
  // Anchor on the 4-digit subline value and read around it (labels merge as 'SEQUENCE N. SUBLINE').
  const k = vals.findIndex(v => /^\d{4}$/.test(v.s));
  const sublineVal = k >= 0 ? vals[k].s : null;
  const pick = off => (k >= 0 && vals[k + off]) ? vals[k + off].s : null;
  const line = its.find(i => /"-[A-Z]{2,4}-/.test(i.s) && near(i, idLabel, 420, 6));
  return {
    isoId: idVal ? idVal.s.replace(/\s/g, '') : null,
    lineNo: line ? line.s.trim() : null,
    unit: pick(-3) || valUnder(lab('UNIT')), service: pick(-2) || valUnder(lab('SERVICE')),
    seq: pick(-1) || valUnder(lab('SEQUENCE')), subline: sublineVal,
    sheet: +(pick(1) || valUnder(lab('SHEET')) || 0) || null,
    sheets: +(pick(2) || valUnder(lab('OF SHEETS')) || 0) || null,
    rev: pick(3) || valUnder(lab('REV')),
  };
}

function headerInfo(page) {
  // top band: P&ID / SPEC / SPEC MAT / RATING / pressures ... values row
  const its = page.items.filter(i => i.y > page.h - 90);
  const pid = its.find(i => /PID/i.test(i.s));
  if (!pid) return {};
  const row = its.filter(i => Math.abs(i.y - pid.y) < 8).sort((a, b) => a.x - b.x);
  const txt = row.map(i => i.s.trim());
  const join = txt.join(' ').replace(/\s+/g, ' ');
  const grab = (rx) => { const m = join.match(rx); return m ? m[0] : null; };
  // second row (some sheets split into two visual rows)
  const row2 = its.filter(i => Math.abs(i.y - pid.y - 9) < 5).sort((a, b) => a.x - b.x).map(i => i.s.trim()).join(' ');
  const all = (join + ' ' + row2).replace(/\s+/g, ' ');
  return {
    pid: pid.s.replace(/\s/g, ''),
    spec: grab(/AS\d{2}A\d{2,}/) || null,
    material: grab(/SS\s?\d{3}\s?\/\s?\d{3}L?|CS|A\d{3}\s?Gr\.?\s?[A-Z0-9]+/i) || null,
    rating: grab(/\d{3,4}\s?lbs/i) || null,
    raw: all,
  };
}

function bom(page) {
  const its = page.items.filter(i => !i.tb && i.x >= BOM.minX && i.y > 240 && i.y < page.h - 95);
  const posIts = its.filter(i => RX.int.test(i.s) && i.x >= BOM.posX[0] && i.x <= BOM.posX[1]);
  const rows = [];
  for (const p of posIts) {
    const band = its.filter(i => Math.abs(i.y - p.y) < 4).sort((a, b) => a.x - b.x);
    const at = (r) => { const c = band.filter(i => i.x >= r[0] && i.x <= r[1]); return c.length ? c.map(i => i.s).join(' ') : null; };
    const desc = at(BOM.descX);
    if (desc && /TOTAL|SPOOLS/i.test(desc)) continue;
    if (!desc && !at(BOM.identX)) continue;
    rows.push({ pos: +p.s, desc: desc || '', ident: at(BOM.identX), dia: at(BOM.diaX), qty: at(BOM.qtyX), y: p.y });
  }
  // wrapped description lines: desc column text below a row, above the next row
  rows.sort((a, b) => b.y - a.y);
  for (let i = 0; i < rows.length; i++) {
    const top = rows[i].y, bot = i + 1 < rows.length ? rows[i + 1].y : 240;
    const extra = page.items.filter(i => i.x >= BOM.descX[0] && i.x < 1560 && i.y < top - 5 && i.y > bot + 2 && !/^\d+$/.test(i.s))
      .sort((a, b) => b.y - a.y).map(i => i.s);
    if (extra.length) rows[i].desc = (rows[i].desc + ' ' + extra.join(' ')).replace(/\s+/g, ' ').trim();
  }
  const totL = page.items.find(i => /TOTAL NUMBER OF SPOOLS/i.test(i.s));
  let totalSpools = null;
  if (totL) {
    const v = page.items.find(i => i.x > totL.x && near(i, totL, 200, 5) && isInt(i.s));
    if (v) totalSpools = +v.s;
  }
  return { rows: rows.sort((a, b) => a.pos - b.pos), totalSpools };
}

function kindOf(desc) {
  const d = desc.toLowerCase();
  if (/gat |gate|globe|ball |chk|check v|butterfly|needle|plug v/.test(d)) return 'valve';
  if (/gasket|^gk|camprofile/.test(d)) return 'gasket';
  if (/blt|bolt|nut/.test(d)) return 'bolting';
  if (/spect|blind|\bsb\b/.test(d)) return 'blind';
  if (/pipes? \(length|nipple|^nip/.test(d)) return 'pipe';
  return 'fitting'; // elbow, tee, coupling, swage, cap, flange, reducer...
}

function shortDesc(desc) {
  // first phrase of a BOM description, humanized
  const first = desc.split(',')[0].replace(/\+$/, '').trim();
  return first.length > 40 ? first.slice(0, 40) : first;
}

function sketch(page, bomRows) {
  // Title-block crop words are for naming the ISO, not for the punch list.
  const its = page.items.filter(i => !i.tb && i.x < SKETCH_MAX_X && i.y > 200 && i.y < page.h - 80 && i.s.length < 60);
  const used = new Set();
  const items = [], conts = [];

  // spool labels
  for (const i of its) {
    const m = i.s.match(RX.spoolLabel);
    if (m) { items.push({ kind: 'spool', label: 'SP' + m[1], sub: i.s, x: i.x, y: i.y, conf: 1 }); used.add(i); }
  }
  // continuations / connections
  for (const i of its) {
    if (!/^(CONT|CONN)\.?$/i.test(i.s)) continue;
    const block = its.filter(o => near(o, i, 120, 75) && o.y <= i.y + 20).sort((a, b) => b.y - a.y || a.x - b.x);
    block.forEach(o => used.add(o));
    const txt = block.map(o => o.s);
    const coords = {};
    for (let k = 0; k < txt.length; k++) {
      if (/^W$/.test(txt[k]) && isInt(txt[k + 1] || '')) coords.w = txt[k + 1];
      if (/^N$/.test(txt[k]) && isInt(txt[k + 1] || '')) coords.n = txt[k + 1];
      if (/^EL\./.test(txt[k])) coords.el = txt[k];
    }
    if (/^CONN/i.test(i.s)) {
      const equip = txt.find(s => /^\d?[A-Z0-9]{2,}-[A-Z]{2}-\d+/.test(s));
      const nz = txt.findIndex(s => /^Nozzle:?$/i.test(s));
      conts.push({ type: 'conn', equipment: equip || null, nozzle: nz >= 0 ? txt[nz + 1] : null, coords, x: i.x, y: i.y });
    } else {
      const other = txt.find(s => RX.isoRefOther.test(s));
      const same = txt.find(s => RX.isoRefSame.test(s));
      conts.push({ type: 'cont', target: other || same || null, otherIso: !!other, coords, x: i.x, y: i.y });
    }
  }
  // welds: FW label + nearest small integer
  for (const i of its) {
    if (used.has(i) || !/^FW[A-Z]*$/i.test(i.s)) continue;
    used.add(i);
    let num = null, best = 1e9;
    for (const o of its) {
      if (used.has(o) || !isInt(o.s) || +o.s > 99) continue;
      const d = Math.hypot(o.x - i.x, o.y - i.y);
      if (d < 75 && d < best) { best = d; num = o; }
    }
    if (num) used.add(num);
    items.push({ kind: 'weld', label: i.s.toUpperCase() + (num ? '-' + num.s : ''), sub: 'field weld', x: i.x, y: i.y, conf: num ? 1 : 0.5 });
  }
  // supports and vents
  for (const i of its) {
    if (used.has(i)) continue;
    if (RX.support.test(i.s)) {
      used.add(i);
      const tag = its.find(o => !used.has(o) && /^S\d{1,2}$/.test(o.s) && Math.hypot(o.x - i.x, o.y - i.y) < 90);
      if (tag) used.add(tag);
      items.push({ kind: 'support', label: tag ? tag.s : i.s, sub: i.s, x: i.x, y: i.y, conf: 0.8 });
    } else if (RX.vent.test(i.s)) {
      used.add(i);
      items.push({ kind: 'valve', label: i.s, sub: 'vent', x: i.x, y: i.y, conf: 0.9 });
    }
  }
  // BOM callouts in sketch
  const maxPos = bomRows.length ? Math.max(...bomRows.map(r => r.pos)) : 0;
  for (const i of its) {
    if (used.has(i) || !isInt(i.s)) continue;
    const pos = +i.s;
    if (pos < 1 || pos > maxPos) continue;
    const row = bomRows.find(r => r.pos === pos);
    if (!row) continue;
    const k = kindOf(row.desc);
    if (k === 'pipe' || k === 'gasket' || k === 'bolting') continue; // parts of joints, not walkdown items
    used.add(i);
    items.push({ kind: k === 'valve' || k === 'blind' ? k : 'fitting', label: shortDesc(row.desc), sub: (row.dia ? row.dia + '"' : '') + (row.ident ? ' · ' + row.ident : ''), pos, x: i.x, y: i.y, conf: 0.75 });
  }
  return { items, conts };
}

// nearest-neighbor path from an endpoint, for flow order
export function orderItems(points, startAt) {
  if (points.length < 3) return points.slice();
  const cx = points.reduce((a, p) => a + p.x, 0) / points.length;
  const cy = points.reduce((a, p) => a + p.y, 0) / points.length;
  let start = points[0], best = -1;
  for (const p of points) {
    const d = startAt ? Math.hypot(p.x - startAt.x, p.y - startAt.y)
      : -Math.hypot(p.x - cx, p.y - cy); // farthest from centroid = an end
    if (d > best) { best = d; start = p; }
  }
  const out = [start], rest = points.filter(p => p !== start);
  while (rest.length) {
    const last = out[out.length - 1];
    let ni = 0; best = 1e18;
    for (let k = 0; k < rest.length; k++) {
      const d = Math.hypot(rest[k].x - last.x, rest[k].y - last.y);
      if (d < best) { best = d; ni = k; }
    }
    out.push(rest.splice(ni, 1)[0]);
  }
  return out;
}

// Clean an OCR-read ISO id: strip junk prefixes ("ID.|", box borders), fix O->0 in digit-heavy segments.
function cleanOcrId(s) {
  if (!s) return s;
  s = s.replace(/\s/g, '');
  const m = s.match(/[0-9A-Z][0-9A-Z]{2,}[0-9A-Z]?-[0-9A-Z]{2,4}-[0-9A-Z]{5,}/i);
  if (m) s = m[0];
  return s.split('-').map(seg => {
    const digits = (seg.match(/\d/g) || []).length;
    return digits >= seg.length / 2 ? seg.replace(/O/g, '0') : seg;
  }).join('-').toUpperCase();
}

// Join OCR word tokens into short same-line phrases so label regexes ("OF SHEETS", "ISOMETRIC ID") can match.
function expandOcrItems(items) {
  const lines = new Map();
  for (const it of items) {
    const key = Math.round(it.y / 4);
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key).push(it);
  }
  const out = items.slice();
  for (const line of lines.values()) {
    line.sort((a, b) => a.x - b.x);
    for (let i = 0; i < line.length; i++) {
      let phrase = line[i].s, endX = line[i].x + line[i].w;
      for (let j = i + 1; j < Math.min(i + 4, line.length); j++) {
        const gap = line[j].x - endX;
        if (gap > 8 || gap < -2) break;
        phrase += ' ' + line[j].s;
        endX = line[j].x + line[j].w;
        out.push({ s: phrase, x: line[i].x, y: line[i].y, w: endX - line[i].x, h: line[i].h, conf: line[i].conf });
      }
    }
  }
  return out;
}

// Group key for OCR pages: OCR noise changes the id per page, so group by the stable parts:
// first segment (area) + the longest digit run (the unique serial).
function ocrGroupKey(fullNo) {
  // Only the serial and the sheet group decide identity. The area segment is
  // the noisiest part of an OCR read ("1B03A02" comes back as "11B03A02"), and
  // keying on it split one ISO into two separate entries.
  const clean = String(fullNo || '').replace(/[^A-Z0-9-]/gi, '').replace(/-+/g, '-').replace(/-$/, '');
  const segs = clean.split('-');
  let serial = '';
  for (const s of segs) { const d = (s.match(/\d/g) || []).length; if (d >= 5 && d > (serial.match(/\d/g) || []).length) serial = s; }
  const tail = (clean.match(/-(\d{4})$/) || [])[1] || '';
  return (serial || segs[0]) + '|' + tail;
}

// OCR of the same ISO number differs page to page by a stray character
// ("1B03A02" -> "11B03A02"), which used to split one ISO into several entries.
// Compare the digits only, and allow a couple of edits.
function digitsOf(s) { return String(s || '').replace(/\D/g, ''); }
function editDistance(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  let prev = new Array(n + 1), cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    const t = prev; prev = cur; cur = t;
  }
  return prev[n];
}
function sameIsoDigits(a, b) {
  const da = digitsOf(a), db = digitsOf(b);
  if (da.length < 8 || db.length < 8) return da === db;
  return editDistance(da, db) <= 2;
}

// Read an ISO number out of a file name like
// "9799-079254C-1B03A02-ISO-UTA-1B03618789-0001_0C.pdf" -> area 1B03A02, ISO 1B03618789-0001.
export function isoFromFileName(fileName) {
  const base = String(fileName || '').replace(/\.pdf$/i, '');
  let m = base.match(/([0-9][A-Z0-9]{3,8})-ISO-([A-Z]{2,5})-(.+?-\d{4})(?=[._]|$)/i);
  if (m) return { isoId: m[3].toUpperCase(), subArea: m[1].toUpperCase(), project: m[2].toUpperCase() };
  m = base.match(/([A-Z0-9]{4,}-\d{4})(?=[._]|$)/i);
  if (m) return { isoId: m[1].toUpperCase(), subArea: '', project: '' };
  return null;
}

// Parse one file's pages -> isos found in it. pages: [{page,w,h,items:[{s,x,y,w,h}]}]
export function parseFile(pages, fileName) {
  const warnings = [];
  const isos = new Map();
  let cover = null;
  for (let page of pages) {
    if (page.items.length < 40) { warnings.push({ page: page.page, key: 'scanned' }); continue; }
    if (page.ocr) {
      page = { ...page, items: expandOcrItems(page.items) };
      if ((page.ocrConf || 0) < 0.6) warnings.push({ page: page.page, key: 'ocrLow' });
    }
    // OCR words arrive split, so the title block is read from the joined
    // phrases; the sketch keeps the raw words so nothing is counted twice.
    const tbPage = page.ocr ? { ...page, items: expandOcrItems(page.items) } : page;
    const tb = titleBlock(tbPage);
    if (!tb || !tb.isoId) { if (!cover) cover = page; else warnings.push({ page: page.page, key: 'noTitle' }); continue; }
    if (page.ocr) tb.isoId = cleanOcrId(tb.isoId);
    if (!tb.isoId) { warnings.push({ page: page.page, key: 'noTitle' }); continue; }
    const fullNo = tb.isoId.includes('-') && tb.subline && !tb.isoId.endsWith(tb.subline)
      ? tb.isoId + '-' + tb.subline : tb.isoId;
    let key = page.ocr ? ocrGroupKey(fullNo) : fullNo;
    if (page.ocr && !isos.has(key)) {
      // The same ISO read slightly differently on another page: join that
      // entry instead of starting a second one.
      for (const k of isos.keys()) {
        if (k.startsWith('file:')) continue;
        const seen = isos.get(k);
        if (seen && sameIsoDigits(seen.id, fullNo)) { key = k; break; }
      }
    }
    if (!isos.has(key)) isos.set(key, {
      id: fullNo, fileName,
      subArea: (fullNo.match(/^([A-Z0-9]+)-/) || [])[1] || '',
      lineNo: tb.lineNo, rev: tb.rev, sheetCount: tb.sheets,
      header: headerInfo(page), bom: { rows: [], totalSpools: null }, sheets: [], warnings: [],
    });
    const iso = isos.get(key);
    if (page.ocr && !/-\d{4}$/.test(iso.id) && /-\d{4}$/.test(fullNo)) iso.id = fullNo;
    if (tb.sheets && (!iso.sheetCount || tb.sheets > iso.sheetCount)) iso.sheetCount = tb.sheets;
    const b = bom(page);
    if (b.rows.length > iso.bom.rows.length) iso.bom.rows = b.rows;
    if (b.totalSpools != null) iso.bom.totalSpools = b.totalSpools;
    const sk = sketch(page, iso.bom.rows);
    iso.sheets.push({ n: tb.sheet || iso.sheets.length + 1, items: sk.items, conts: sk.conts,
      pw: page.w, ph: page.h, rot: page.rot || 0, page: page.page, img: page.img || null });
  }
  for (const iso of isos.values()) {
    iso.sheets.sort((a, b) => a.n - b.n);
    for (const s of iso.sheets) {
      const anchors = s.items.map(it => ({ it, x: it.x, y: it.y }));
      const ordered = orderItems(anchors);
      s.items = ordered.map(a => a.it);
    }
    const labelSpools = new Set(iso.sheets.flatMap(s => s.items.filter(i => i.kind === 'spool').map(i => i.label)));
    if (iso.bom.totalSpools != null && labelSpools.size !== iso.bom.totalSpools)
      iso.warnings.push({ key: 'spoolCount', found: labelSpools.size, stated: iso.bom.totalSpools });
    if (!iso.bom.rows.length) iso.warnings.push({ key: 'noBom' });
    if (!iso.sheets.some(sh => sh.items.length)) iso.warnings.push({ key: 'noItems' });
  }
  // His file names carry the ISO number, so the file name is the primary source:
  // a single-ISO file takes its number from the name (the OCR'd title block is
  // noisier), and a file whose title block never matched still produces an ISO
  // instead of a dead end.
  const guess = isoFromFileName(fileName);
  if (guess && isos.size === 1) {
    const only = [...isos.values()][0];
    only.id = guess.isoId;
    if (guess.subArea) only.subArea = guess.subArea;
    only.fromFileName = true;
  }
  if (!isos.size) {
    if (guess) {
      isos.set('file:' + guess.isoId, {
        id: guess.isoId, fileName, subArea: guess.subArea, lineNo: null, rev: null,
        sheetCount: null, header: {}, bom: { rows: [], totalSpools: null },
        // Keep the page itself even when no title block was read: the drawing
        // screen must always have the sheet image, so the user can still look
        // at the drawing and add items by hand.
        sheets: (pages && pages.length
          ? pages.map((pg, i) => ({ n: i + 1, items: [], conts: [], pw: pg.w, ph: pg.h,
              rot: pg.rot || 0, page: pg.page, img: pg.img || null }))
          : [{ n: 1, items: [], conts: [] }]),
        warnings: [{ key: 'fromFileName' }, { key: 'noItems' }], manual: true,
      });
      warnings.push({ page: 1, key: 'fromFileName' });
    }
  }
  // pack name guess from cover page (far right of its bottom band)
  let packName = null;
  if (cover) {
    const right = cover.items.filter(i => i.x > 1200 && i.y < 200).map(i => i.s).join(' ');
    const m = right.match(/TP[-\s]?[A-Z0-9]+|TEST\s?PACK[-\s]?\w+/i);
    if (m) packName = m[0];
  }
  return { isos: [...isos.values()], cover: !!cover, packName, warnings };
}

