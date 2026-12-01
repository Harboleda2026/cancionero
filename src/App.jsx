import { useState, useEffect, useLayoutEffect, useRef } from 'react';

/* ============ Constantes, Liturgia e i18n ============ */
const KEY = 'cancionero_cloud_v1';
const DEFAULT_CLOUD = ''; // pega tu URL de Firebase en Ajustes de cada dispositivo

const LAT_SH = ['DO','DO#','RE','RE#','MI','FA','FA#','SOL','SOL#','LA','LA#','SI'];
const LAT_FL = ['DO','REb','RE','MIb','MI','FA','SOLb','SOL','LAb','LA','SIb','SI'];
const AM_SH = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const AM_FL = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const BASE = { DO:0, RE:2, MI:4, FA:5, SOL:7, LA:9, SI:11, C:0, D:2, E:4, F:5, G:7, A:9, B:11 };
const ROOT = /^(DO|Do|RE|Re|MI|Mi|FA|Fa|SOL|Sol|LA|La|SI|Si|[A-G])([#b])?/;
const REST = /^(?:m|im|maj|M|min|dim|aug|sus|add|\d|[#b+\-º°()])*$/;
const TIEMPOS = ['ORDINARIO','OTROS','ADVIENTO','NAVIDAD','CUARESMA','PASCUA'];
const MOMENTOS = ['ENTRADA','PIEDAD','GLORIA','ALELUYA','OFRENDAS','SANTO','PAZ','CORDERO','COMUNIÓN','VIRGEN MARÍA','SALIDA'];
const OTROS_CATS = ['ADORACIÓN','DIFUNTOS','MATRIMONIO','PRIMERA COMUNIÓN','BAUTIZO'];

const THEMES = [
  ['nocturno','Atril Oliva','Verde oliva profundo y suave'],
  ['escenario','Modo Escenario','Azul profundo con cian y lima'],
  ['misal','Misal Editorial','Crema luminosa con rosa y naranja'],
  ['estudio','Modo Estudio','Claro y fresco con índigo y turquesa'],
];

const I18N = {
  es: {
    brand: 'Mi Cancionero', sub: 'Atril Litúrgico Digital', home: 'Catálogo', sets: 'Repertorios',
    settings: 'Ajustes y Nube', catalogTitle: 'Catálogo Litúrgico', recent: 'Recientes', favs: 'Favoritas',
    allSongs: 'Catálogo de cantos', searchPlaceholder: 'Buscar por título, letra, tiempo, tono o autor...',
    filters: 'Filtros', onlyFavs: 'Solo favoritas', clear: 'Limpiar', liturgicalTimes: 'TIEMPOS LITÚRGICOS',
    massMoments: 'MOMENTOS DE LA MISA', continueWhere: 'CONTINUAR DONDE QUEDASTE', open: 'Abrir',
    playSetlist: 'Iniciar Misa', newSetlist: 'Nuevo repertorio', guide: 'Guía rápida',
    seasonBanner: 'Tiempo litúrgico actual sugerido:', filterSeason: 'Ver cantos del tiempo',
  },
  en: {
    brand: 'My Songbook', sub: 'Digital Liturgical Stand', home: 'Catalog', sets: 'Setlists',
    settings: 'Settings & Cloud', catalogTitle: 'Liturgical Catalog', recent: 'Recent', favs: 'Favorites',
    allSongs: 'Song Catalog', searchPlaceholder: 'Search by title, lyrics, season, key or artist...',
    filters: 'Filters', onlyFavs: 'Favorites only', clear: 'Clear', liturgicalTimes: 'LITURGICAL SEASONS',
    massMoments: 'MASS PARTS', continueWhere: 'CONTINUE WHERE YOU LEFT OFF', open: 'Open',
    playSetlist: 'Start Mass', newSetlist: 'New Setlist', guide: 'Quick Guide',
    seasonBanner: 'Current suggested season:', filterSeason: 'Filter season songs',
  }
};

const SYNC_TXT = { local:'Local: guardado', busy:'Sincronizando…', ok:'Nube: Sincronizada', err:'Error de sincronización' };
const BADGE_TXT = { local:'Guardado local', busy:'Sincronizando…', ok:'Sincronizado', err:'Error de nube' };

const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
function getCurrentLiturgicalSeason(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if ((m === 12 && d >= 25) || (m === 1 && d <= 12)) return { key: 'NAVIDAD', color: '#E9B949', label: 'Tiempo de Navidad' };
  const adv = new Date(y, 11, 25 - (new Date(y, 11, 25).getDay() || 7) - 21);
  if (new Date(y, m - 1, d) >= adv && (m === 11 || (m === 12 && d <= 24))) return { key: 'ADVIENTO', color: '#A78BFA', label: 'Tiempo de Adviento' };
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d1 = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d1 - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m1 = Math.floor((a + 11 * h + 22 * l) / 451);
  const easterMonth = Math.floor((h + l - 7 * m1 + 114) / 31);
  const easterDay = ((h + l - 7 * m1 + 114) % 31) + 1;
  const easter = new Date(y, easterMonth - 1, easterDay);
  const diffDays = Math.round((date - easter) / (1000 * 60 * 60 * 24));
  if (diffDays >= -46 && diffDays < 0) return { key: 'CUARESMA', color: '#7E22CE', label: 'Tiempo de Cuaresma' };
  if (diffDays >= 0 && diffDays <= 49) return { key: 'PASCUA', color: '#F3EFE3', label: 'Tiempo de Pascua' };
  return { key: 'ORDINARIO', color: '#34B35F', label: 'Tiempo Ordinario' };
}

/* ============ Motor de Acordes ============ */
const parsePart = (t) => {
  const m = ROOT.exec(t);
  if (!m) return null;
  const rest = t.slice(m[0].length);
  return REST.test(rest) ? { root: m[1], acc: m[2] || '', rest } : null;
};

const parseChord = (t) => {
  const [a, b, ...x] = t.split('/');
  if (x.length) return null;
  const p = parsePart(a);
  if (!p) return null;
  let bass = null;
  if (b !== undefined) {
    bass = parsePart(b);
    if (!bass || (bass.rest && !/^\d$/.test(bass.rest))) return null;
  }
  return { p, bass };
};

const isChordLine = (line) => {
  if (!line.trim()) return false;
  const tk = line.trim().split(/\s+/);
  if (tk.length === 1 && /^(Do|Re|Mi|Fa|Sol|La|Si)$/.test(tk[0])) return false;
  return tk.every((t) => parseChord(t.replace(/^\(+|\)+$/g, '')));
};

const fmtRoot = (p, steps, mode) => {
  const b = BASE[p.root.toUpperCase()];
  const idx = (b + (p.acc === '#' ? 1 : p.acc === 'b' ? -1 : 0) + steps + 120) % 12;
  const flat = p.acc === 'b';
  const latin = mode === 'lat' || (mode === 'orig' && p.root.length > 1);
  if (!latin) return (flat ? AM_FL : AM_SH)[idx];
  const n = (flat ? LAT_FL : LAT_SH)[idx];
  const upper = p.root.length > 1 && p.root === p.root.toUpperCase();
  return upper ? n : n[0] + n.slice(1).replace(/^[A-Z]+/, (s) => s.toLowerCase());
};

const fmtChord = (t, steps, mode) => {
  const pre = t.match(/^\(*/)[0], post = t.match(/\)*$/)[0];
  if (pre || post) return pre.length + post.length >= t.length ? t : pre + fmtChord(t.slice(pre.length, t.length - post.length), steps, mode) + post;
  const c = parseChord(t);
  if (!c) return t;
  let rest = c.p.rest;
  const latinOut = mode === 'lat' || (mode === 'orig' && c.p.root.length > 1);
  if (!latinOut && rest.startsWith('im') && !/^i?m?(dim)/.test(rest)) rest = 'm' + rest.slice(2);
  let out = fmtRoot(c.p, steps, mode) + rest;
  if (c.bass) out += '/' + fmtRoot(c.bass, steps, mode) + c.bass.rest;
  return out;
};

const convLine = (line, steps, mode) => {
  let drift = 0, out = '', m;
  const re = /(\S+)(\s*)/g;
  while ((m = re.exec(line))) {
    const n = fmtChord(m[1], steps, mode);
    drift += n.length - m[1].length;
    let gap = m[2];
    if (gap.length && drift) {
      const g = Math.max(1, gap.length - drift);
      drift -= gap.length - g;
      gap = ' '.repeat(g);
    }
    out += n + gap;
  }
  return line.match(/^\s*/)[0] + out;
};

/* ============ Limpieza de Texto y Auto-Relleno ============ */
function cleanAndExtractSongText(rawText) {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  for (let line of lines) {
    if (/\[([A-Za-z#b0-9/]+)\]/.test(line)) {
      let chordLine = '';
      let lyricLine = '';
      let lastIdx = 0;
      const re = /\[([^\]]+)\]/g;
      let match;
      while ((match = re.exec(line)) !== null) {
        lyricLine += line.slice(lastIdx, match.index);
        while (chordLine.length < lyricLine.length) chordLine += ' ';
        chordLine += match[1] + ' ';
        lastIdx = re.lastIndex;
      }
      lyricLine += line.slice(lastIdx);
      if (chordLine.trim()) out.push(chordLine.trimEnd());
      out.push(lyricLine.trimEnd());
    } else {
      out.push(line.replace(/\t/g, '    ').trimEnd());
    }
  }
  return out.join('\n');
}

function snapChordsToLyrics(body) {
  const L = String(body || '').split('\n');
  for (let i = 0; i < L.length - 1; i++) {
    if (!isChordLine(L[i]) || !L[i + 1].trim() || isChordLine(L[i + 1])) continue;
    const lyric = L[i + 1];
    const starts = [];
    for (let k = 0; k < lyric.length; k++) if (lyric[k] !== ' ' && (k === 0 || lyric[k - 1] === ' ')) starts.push(k);
    if (!starts.length) continue;
    let line = '';
    for (const m of L[i].matchAll(/\S+/g)) {
      let col = starts.reduce((b, c) => (Math.abs(c - m.index) < Math.abs(b - m.index) ? c : b), starts[0]);
      if (line.length && col <= line.length) col = line.length + 1;
      line = line.padEnd(col) + m[0];
    }
    L[i] = line;
  }
  return L.join('\n');
}

const isSectionLabel = (l) => /^\s*(los de |coro\b|estribillo\b|verso\b|estrofa\b|puente\b|intro\b|final\b|solista\b|todos\b|\d+[.)]?\s*$|\[.*\]\s*$|.*:\s*$)/i.test(l);

function autoFillMissingChords(bodyText) {
  const blocks = String(bodyText || '').trim().split(/\n\s*\n/);
  if (blocks.length < 2) return bodyText;
  let slots = null;
  for (const bl of blocks) {
    const lines = bl.split('\n');
    if (!lines.some(isChordLine)) continue;
    slots = [];
    let prev = null;
    for (const l of lines) { if (isChordLine(l)) prev = l; else { slots.push(prev); prev = null; } }
    break;
  }
  if (!slots || !slots.some(Boolean)) return bodyText;
  const chords = slots.filter(Boolean);
  return blocks.map((bl) => {
    const lines = bl.split('\n');
    if (lines.some(isChordLine)) return bl;
    const same = lines.filter((l) => l.trim()).length === slots.length;
    const out = [];
    let k = 0, c = 0;
    for (const l of lines) {
      if (!l.trim()) { out.push(l); continue; }
      let ch = null;
      if (same) ch = slots[k];
      else if (!isSectionLabel(l)) ch = chords[c++ % chords.length];
      k++;
      if (ch) out.push(ch);
      out.push(l);
    }
    return out.join('\n');
  }).join('\n\n');
}

/* ============ Lector PDF con alineación por coordenadas ============ */
let pdfjsLibInstance = null;
async function getPdfJs() {
  if (pdfjsLibInstance) return pdfjsLibInstance;
  if (window.pdfjsLib) {
    pdfjsLibInstance = window.pdfjsLib;
    return pdfjsLibInstance;
  }
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = () => {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      pdfjsLibInstance = window.pdfjsLib;
      res();
    };
    s.onerror = rej;
    document.head.appendChild(s);
  });
  return pdfjsLibInstance;
}

const rowText = (r) => r.items.map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim();
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const rowChars = (r, cw) => {
  const xs = []; let text = '', end = null;
  for (const it of r.items) {
    if (end !== null && it.x - end > cw * 0.4 && !text.endsWith(' ') && !it.s.startsWith(' ')) { text += ' '; xs.push(end); }
    for (let k = 0; k < it.s.length; k++) { text += it.s[k]; xs.push(it.x + it.w * (k / it.s.length)); }
    end = it.x + it.w;
  }
  return { text, xs };
};

async function pdfToSong(file) {
  const pdfjs = await getPdfJs();
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const tc = await (await pdf.getPage(p)).getTextContent();
    const rows = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const y = it.transform[5];
      let row = rows.find((r) => Math.abs(r.y - y) <= 2.5);
      if (!row) rows.push((row = { y, items: [] }));
      row.items.push({ x: it.transform[4], w: it.width, s: it.str });
    }
    rows.forEach((r) => r.items.sort((a, b) => a.x - b.x));
    pages.push(rows.sort((a, b) => b.y - a.y));
  }
  const all = pages.flat();
  if (!all.length) throw new Error('sin-texto');
  const cw = median(all.flatMap((r) => r.items).filter((i) => i.s.length > 2).map((i) => i.w / i.s.length)) || 5;
  const lines = [];
  pages.forEach((rows, pi) => {
    const mg = median(rows.slice(1).map((r, i) => rows[i].y - r.y)) || 12;
    const xmin = Math.min(...rows.map((r) => r.items[0].x));
    for (let i = 0; i < rows.length; i++) {
      if (i && rows[i - 1].y - rows[i].y > mg * 1.7) lines.push('');
      const r = rows[i];
      if (!isChordLine(rowText(r))) { lines.push(rowChars(r, cw).text.trimEnd()); continue; }
      const next = rows[i + 1];
      const lyric = next && !isChordLine(rowText(next)) ? rowChars(next, cw) : null;
      let line = '';
      for (const it of r.items) {
        for (const m of it.s.matchAll(/\S+/g)) {
          const x = it.x + it.w * (m.index / it.s.length);
          let col = lyric && lyric.xs.length
            ? lyric.xs.reduce((b, cx, k) => (Math.abs(cx - x) < Math.abs(lyric.xs[b] - x) ? k : b), 0)
            : Math.round((x - xmin) / cw);
          col = Math.max(col, line.length ? line.length + 1 : 0);
          line = line.padEnd(col) + m[0];
        }
      }
      lines.push(line);
    }
    if (pi < pages.length - 1) lines.push('');
  });
  const body = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const ls = body.split('\n');
  const ti = ls.findIndex((l) => l.trim() && !isChordLine(l));
  const hasTitle = ti === 0 && !/^\d+[.)]\s/.test(ls[0]);
  const rest = hasTitle ? ls.filter((_, i) => i !== ti).join('\n').trim() : body;
  const first = rest.split('\n').find(isChordLine)?.trim().split(/\s+/)[0];
  const c = first && parseChord(first);
  return {
    title: hasTitle ? ls[ti].trim() : file.name.replace(/\.pdf$/i, ''),
    body: rest,
    originalKey: c ? fmtRoot(c.p, 0, 'lat').toUpperCase() + (/^(m(?!aj)|im)/.test(c.p.rest) ? 'm' : '') : '',
  };
}

/* ============ Lector de imágenes y fotos (OCR) ============ */
let tessInstance = null;
async function getTesseract() {
  if (tessInstance) return tessInstance;
  if (!window.Tesseract) {
    await new Promise((res, rej) => {
      const sc = document.createElement('script');
      sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      sc.onload = res;
      sc.onerror = rej;
      document.head.appendChild(sc);
    });
  }
  tessInstance = window.Tesseract;
  return tessInstance;
}
const fixChordTok = (t) => {
  const core = t.replace(/^\(+|\)+$/g, '');
  for (const c of [core, core.replace(/[l|]/g, 'I'), core.replace(/[l|]/g, 'I').replace(/0/g, 'O')]) if (c && parseChord(c)) return t.replace(core, c);
  return t;
};

async function imageToSong(file) {
  const T = await getTesseract();
  const worker = await T.createWorker('spa');
  let words;
  try {
    const { data } = await worker.recognize(file);
    words = (data.words || []).filter((w) => w.text && w.text.trim() && w.confidence > 10)
      .map((w) => ({ s: w.text.trim(), x: w.bbox.x0, w: w.bbox.x1 - w.bbox.x0, y: (w.bbox.y0 + w.bbox.y1) / 2, h: w.bbox.y1 - w.bbox.y0 }));
  } finally { await worker.terminate(); }
  if (!words.length) throw new Error('sin-texto');
  const th = median(words.map((w) => w.h)) * 0.5;
  const rows = [];
  for (const w of [...words].sort((a, b) => a.y - b.y)) {
    const r = rows[rows.length - 1];
    if (r && Math.abs(w.y - r.y) <= th) { r.items.push(w); r.y = (r.y * (r.items.length - 1) + w.y) / r.items.length; }
    else rows.push({ y: w.y, items: [w] });
  }
  rows.forEach((r) => {
    r.items.sort((a, b) => a.x - b.x);
    const fx = r.items.map((i) => ({ ...i, s: fixChordTok(i.s) }));
    r.chord = isChordLine(fx.map((i) => i.s).join(' '));
    if (r.chord) r.items = fx;
  });
  const cw = median(rows.filter((r) => !r.chord).flatMap((r) => r.items).filter((i) => i.s.length > 2).map((i) => i.w / i.s.length)) || 7;
  const xmin = Math.min(...rows.map((r) => r.items[0].x));
  const mg = median(rows.slice(1).map((r, i) => r.y - rows[i].y)) || 18;
  const lines = [];
  for (let i = 0; i < rows.length; i++) {
    if (i && rows[i].y - rows[i - 1].y > mg * 1.7) lines.push('');
    const r = rows[i];
    if (!r.chord) { lines.push(rowChars(r, cw).text.trimEnd()); continue; }
    const next = rows[i + 1];
    const lyric = next && !next.chord ? rowChars(next, cw) : null;
    let line = '';
    for (const it of r.items) {
      let col = lyric && lyric.xs.length
        ? lyric.xs.reduce((b, cx, k) => (Math.abs(cx - it.x) < Math.abs(lyric.xs[b] - it.x) ? k : b), 0)
        : Math.round((it.x - xmin) / cw);
      col = Math.max(col, line.length ? line.length + 1 : 0);
      line = line.padEnd(col) + it.s;
    }
    lines.push(line);
  }
  const body = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const ls = body.split('\n');
  const hasTitle = ls.length > 1 && !isChordLine(ls[0]) && !/^\d+[.)]\s/.test(ls[0]) && (!ls[1].trim() || isChordLine(ls[1]));
  const rest = hasTitle ? ls.slice(1).join('\n').trim() : body;
  const first = rest.split('\n').find(isChordLine)?.trim().split(/\s+/)[0];
  const c = first && parseChord(first.replace(/^\(+/, ''));
  return {
    title: hasTitle ? ls[0].trim() : 'Sin título',
    body: rest,
    originalKey: c ? fmtRoot(c.p, 0, 'lat').toUpperCase() + (/^(m(?!aj)|im)/.test(c.p.rest) ? 'm' : '') : '',
  };
}
const fileToSong = (file) => (file.type.startsWith('image/') ? imageToSong(file) : pdfToSong(file));

/* ============ Audio por Canto (IndexedDB local) ============ */
const idb = () => new Promise((res, rej) => {
  const r = indexedDB.open('cancionero_audio', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('audios');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const idbRun = async (mode, fn) => {
  const db = await idb();
  return new Promise((res, rej) => {
    const tx = db.transaction('audios', mode);
    const req = fn(tx.objectStore('audios'));
    tx.oncomplete = () => res(req && req.result);
    tx.onerror = () => rej(tx.error);
  });
};
const audioPut = (id, blob) => idbRun('readwrite', (st) => st.put(blob, id));
const audioGet = (id) => idbRun('readonly', (st) => st.get(id));
const audioDel = (id) => idbRun('readwrite', (st) => st.delete(id));

const normalizeCloudUrl = (url) => {
  const clean = String(url || '').trim();
  if (!clean) return '';
  if (clean.endsWith('.json')) return clean;
  return clean.replace(/\/+$/, '') + '/cancionero.json';
};

/* ============ Datos iniciales y Catálogo ============ */
const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const normSong = (s) => {
  s = s && typeof s === 'object' ? s : {};
  return {
    id: String(s.id ?? Date.now() + Math.random().toString(36).slice(2, 6)),
    title: String(s.title || 'Sin título'),
    category: String(s.category || ''),
    liturgicalTime: (String(s.subcategory || '').toUpperCase() === 'ADORACIÓN' || String(s.liturgicalTime || '').toUpperCase() === 'OTROS') ? 'OTROS' : String(s.liturgicalTime || 'ORDINARIO').toUpperCase(),
    subcategory: String(s.subcategory || s.category || (String(s.liturgicalTime || '').toUpperCase() === 'OTROS' ? 'ADORACIÓN' : 'COMUNIÓN')).toUpperCase(),
    originalKey: String(s.originalKey || ''),
    artist: String(s.artist || ''),
    bpm: String(s.bpm ?? ''),
    notes: String(s.notes || ''),
    favorite: (s.favorite ?? false) === true,
    lastOpened: Number(s.lastOpened) || 0,
    updatedAt: Number(s.updatedAt) || 0,
    body: String(s.body || ''),
  };
};

const normData = (d) => {
  d = d && typeof d === 'object' ? d : {};
  return {
    app: 'cancionero',
    version: 1,
    songs: (Array.isArray(d.songs) ? d.songs : []).map(normSong),
    setlists: (Array.isArray(d.setlists) ? d.setlists : []).map((l) => ({
      id: String((l && l.id) || Date.now()),
      name: String((l && l.name) || 'Repertorio'),
      date: String((l && l.date) || ''),
      notes: String((l && l.notes) || ''),
      songIds: Array.isArray(l && l.songIds) ? l.songIds.map(String) : [],
      updatedAt: Number(l && l.updatedAt) || 0,
    })),
    audios: d.audios && typeof d.audios === 'object' ? d.audios : {},
    deleted: d.deleted && typeof d.deleted === 'object' ? d.deleted : {},
  };
};

const mergeList = (a, b, deleted) => {
  const m = new Map();
  for (const x of [...a, ...b]) { const o = m.get(x.id); if (!o || (x.updatedAt || 0) > (o.updatedAt || 0)) m.set(x.id, x); }
  return [...m.values()].filter((x) => !(deleted[x.id] >= (x.updatedAt || 0)));
};
const mergeData = (L, R) => {
  const deleted = { ...R.deleted };
  for (const [k, v] of Object.entries(L.deleted || {})) deleted[k] = Math.max(v, deleted[k] || 0);
  const songs = mergeList(L.songs, R.songs, deleted);
  const ids = new Set(songs.map((s) => s.id));
  const audios = Object.fromEntries(Object.entries({ ...R.audios, ...L.audios }).filter(([k, v]) => ids.has(k) && !(deleted['audio:' + k] >= ((v && v.updatedAt) || 0))));
  return { ...L, songs, setlists: mergeList(L.setlists, R.setlists, deleted), audios, deleted };
};

const MIME_EXT = { m4a: 'audio/mp4', mp4: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', aac: 'audio/aac', flac: 'audio/flac', webm: 'audio/webm' };
const dataToBlob = (data, name) => {
  const [head, b64] = String(data).split(',');
  let mime = (head.match(/:(.*?);/) || [])[1] || '';
  if (!/^audio\//.test(mime)) mime = MIME_EXT[String(name || '').split('.').pop().toLowerCase()] || 'audio/mpeg';
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type: mime });
};
/* Cada versión del audio se guarda como id_versión; así "Reemplazar audio" también viaja a los otros dispositivos */
const syncAudios = async (endpoint, audios, deleted) => {
  const base = endpoint.replace(/\.json$/, '') + '-audio';
  const res = await fetch(base + '.json?shallow=true');
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const remote = (await res.json()) || {};
  let changed = false;
  for (const id of Object.keys(audios)) {
    const ver = String((audios[id] && audios[id].updatedAt) || 0);
    const key = id + '_' + ver;
    const has = await audioGet(id).catch(() => null);
    const lv = await audioGet('v:' + id).catch(() => undefined);
    if (has && (lv === undefined || lv === ver) && !remote[key]) {
      if (has.size > 7e6) continue;
      const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(has); });
      const r = await fetch(base + '/' + key + '.json', { method: 'PUT', body: JSON.stringify(data) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      await audioPut('v:' + id, ver);
      for (const k of Object.keys(remote)) if (k === id || (k.startsWith(id + '_') && k !== key)) await fetch(base + '/' + k + '.json', { method: 'DELETE' });
    } else if (remote[key] && (!has || (lv !== undefined && lv !== ver))) {
      const r = await fetch(base + '/' + key + '.json');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      if (data) { await audioPut(id, dataToBlob(data, audios[id].name)); await audioPut('v:' + id, ver); changed = true; }
    } else if (has && lv === undefined && remote[key]) {
      await audioPut('v:' + id, ver);
    }
  }
  for (const k of Object.keys(remote)) {
    const id = k.includes('_') ? k.slice(0, k.lastIndexOf('_')) : k;
    if (!audios[id] && deleted && deleted['audio:' + id]) await fetch(base + '/' + k + '.json', { method: 'DELETE' });
  }
  return changed;
};

/* ---- Traducción al inglés de toda la interfaz (es -> en) ---- */
let LANG = 'es';
const EN = {};
const EN_PAIRS = [
  `Elige un tiempo litúrgico para ver los cantos`,`Pick a liturgical season to see the songs`,`También puedes buscar por título, letra, tono o autor.`,`You can also search by title, lyrics, key or artist.`,`Ver todo el catálogo`,`Show the whole catalog`,`Categoría`,`Category`,`Alinear acordes`,`Align chords`,`Acordes alineados con la letra`,`Chords aligned to the lyrics`,`Ajusta cada acorde al inicio de la palabra más cercana de la letra`,`Snaps each chord to the start of the nearest lyric word`,`Sincronizar audio`,`Sync audio`,`Sincronización terminada`,`Sync finished`,`Guardado local`,`Saved locally`,`Sincronizando…`,`Syncing…`,`Sincronizado`,`Synced`,`Error de nube`,`Cloud error`,`Local: guardado`,`Local: saved`,`Nube: Sincronizada`,`Cloud: synced`,`Error de sincronización`,`Sync error`,
  `Importar PDF`,`Import PDF`,`Descargar de Firebase`,`Download from Firebase`,`Subir a Firebase`,`Upload to Firebase`,`Sin autor`,`No author`,`Idioma`,`Language`,`Buscar`,`Search`,`Favorita`,`Favorite`,
  `Los cantos que abras aparecerán aquí.`,`Songs you open will appear here.`,`Marca la estrella de un canto para tenerlo a mano.`,`Tap the star on a song to keep it handy.`,`Ningún canto coincide con la búsqueda.`,`No songs match your search.`,`Aún no hay cantos. Crea uno con el botón +.`,`No songs yet. Create one with the + button.`,
  `Canto no encontrado.`,`Song not found.`,`Repertorio: `,`Setlist: `,` (`,` (`,` de `,` of `,`Anterior`,`Previous`,`Siguiente`,`Next`,`Repertorios`,`Setlists`,`Editar`,`Edit`,`Modo Atril`,`Stage mode`,`Salir de Atril`,`Exit stage mode`,`Modo Atril Completo`,`Full stage mode`,
  `Bajar medio tono`,`Down a semitone`,`Subir medio tono`,`Up a semitone`,`Semitonos`,`Semitones`,`Notación`,`Notation`,`Reducir letra`,`Smaller text`,`Aumentar letra`,`Larger text`,`Ajustar ancho`,`Fit width`,`Velocidad`,`Speed`,
  `Subir audio del canto`,`Upload song audio`,`Reemplazar audio`,`Replace audio`,`Quitar audio`,`Remove audio`,`Este audio se subió desde otro dispositivo; el audio se guarda solo donde lo subes. Súbelo de nuevo aquí.`,`This audio was uploaded from another device and has not synced yet. It will download automatically when the cloud is reachable.`,
  `Editar canto`,`Edit song`,`Nuevo canto`,`New song`,`Cargar desde PDF o imagen`,`Load from PDF or image`,`Importar PDF o imagen`,`Import PDF or image`,`Reconociendo la imagen… la primera vez puede tardar un poco`,`Recognizing the image… the first time may take a while`,`Leyendo PDF...`,`Reading PDF...`,`Importa acordes alineados automáticamente`,`Imports chords aligned automatically`,
  `Título del canto`,`Song title`,`Ej. Pescador de Hombres`,`E.g. Fishers of Men`,`Autor / Ministerio`,`Artist / Ministry`,`Ej. Cesáreo Gabaráin`,`E.g. Cesáreo Gabaráin`,`Tono original`,`Original key`,`Ej. DO, REm, SOL`,`E.g. C, Dm, G`,`BPM (Tempo)`,`BPM (Tempo)`,`Ej. 72`,`E.g. 72`,
  `Tiempo litúrgico`,`Liturgical season`,`Momento de la misa`,`Part of the Mass`,`Letra y acordes`,`Lyrics and chords`,`Limpiar PDF / [Acordes]`,`Clean PDF / [Chords]`,`Auto-rellenar acordes`,`Auto-fill chords`,
  `Limpia texto de PDF o convierte acordes entre [corchetes]`,`Cleans PDF text or converts [bracketed] chords`,`Copia los acordes de la 1ª estrofa al resto`,`Copies the first verse chords to the rest`,
  `Los acordes deben ir en su propia línea sobre la letra...`,`Chords go on their own line above the lyrics...`,`Notas de interpretación / Cejilla`,`Performance notes / Capo`,`Notas`,`Notes`,`Ej. Cejilla en 2º traste`,`E.g. Capo on 2nd fret`,
  `Eliminar`,`Delete`,`Cancelar`,`Cancel`,`Guardar canto`,`Save song`,`Editor de Canto`,`Song editor`,`Editor de Repertorio`,`Setlist editor`,
  `Editar Repertorio`,`Edit Setlist`,`Nuevo Repertorio`,`New Setlist`,`Nombre de la celebración`,`Service name`,`Ej. Misa Domingo 10:00 AM`,`E.g. Sunday Mass 10:00 AM`,`Fecha`,`Date`,`Ej. Coro Parroquial`,`E.g. Parish Choir`,
  `Seleccionar cantos (`,`Select songs (`,` elegidos)`,` selected)`,`Buscar por título o momento...`,`Search by title or part...`,` · Tono `,` · Key `,`✓ Incluido`,`✓ Included`,`+ Añadir`,`+ Add`,`Guardar repertorio`,`Save setlist`,
  `Crea un repertorio para ordenar los cantos de una celebración.`,`Create a setlist to order the songs of a celebration.`,`Editar lista`,`Edit list`,`Repertorio vacío. Usa "Editar lista" para elegir los cantos.`,`Empty setlist. Use "Edit list" to pick songs.`,
  `Tema visual`,`Visual theme`,`Atril Oliva`,`Olive Stand`,`Verde oliva profundo y suave`,`Deep, soft olive green`,`Modo Escenario`,`Stage Mode`,`Azul profundo con cian y lima`,`Deep blue with cyan and lime`,`Misal Editorial`,`Editorial Missal`,`Crema luminosa con rosa y naranja`,`Bright cream with pink and orange`,`Modo Estudio`,`Study Mode`,`Claro y fresco con índigo y turquesa`,`Fresh and light with indigo and teal`,
  `Nube (Firebase Realtime Database)`,`Cloud (Firebase Realtime Database)`,`Enlace de tu base de datos para sincronizar entre computador, tablet y celular:`,`Link to your database to sync between computer, tablet and phone:`,`URL de la nube`,`Cloud URL`,
  `Respaldo en archivo JSON`,`Backup as JSON file`,`Exporta o restaura tus cantos y repertorios mediante un archivo JSON local.`,`Export or restore your songs and setlists using a local JSON file.`,`Respaldo JSON`,`JSON backup`,`Exportar respaldo`,`Export backup`,`Importar desde el texto`,`Import from text`,`Importar archivo JSON`,`Import JSON file`,
  `Navegación móvil`,`Mobile navigation`,`Tema aplicado`,`Theme applied`,`Canto guardado`,`Song saved`,`Canto eliminado`,`Song deleted`,`Repertorio guardado`,`Setlist saved`,`Subido a Firebase correctamente`,`Uploaded to Firebase successfully`,`Respaldo copiado`,`Backup copied`,`Respaldo generado`,`Backup generated`,`El respaldo no es válido`,`The backup is not valid`,`Escribe primero la URL de Firebase`,`Enter the Firebase URL first`,
  `Audio del canto guardado`,`Song audio saved`,`Audio eliminado`,`Audio removed`,`No se pudo guardar el audio en el navegador`,`Could not save the audio in the browser`,`Audio muy grande: solo se guardará en este dispositivo (máximo 7 MB para la nube)`,`Audio too large: it will stay on this device only (7 MB max for the cloud)`,
  `Formato de acordes alineado`,`Chord format aligned`,`Acordes replicados en el resto de estrofas`,`Chords copied to the remaining verses`,`Procesando PDF con acordes...`,`Processing PDF with chords...`,`Canto importado del PDF con éxito`,`Song imported from PDF`,`El PDF no contiene texto seleccionable`,`The PDF has no selectable text`,`Error al procesar el PDF`,`Error processing the PDF`,`Leyendo PDF…`,`Reading PDF…`,`El PDF no tiene texto seleccionable`,`The PDF has no selectable text`,`No se pudo leer el PDF`,`Could not read the PDF`,
  `Tiempo de Navidad`,`Christmas Time`,`Tiempo de Adviento`,`Advent Season`,`Tiempo de Cuaresma`,`Lent Season`,`Tiempo de Pascua`,`Easter Season`,`Tiempo Ordinario`,`Ordinary Time`,
  `¿Eliminar este canto?`,`Delete this song?`,`¿Eliminar este repertorio?`,`Delete this setlist?`,`Tienes cambios sin guardar. ¿Cerrar sin guardar?`,`You have unsaved changes. Close without saving?`,
  `1. Toca + para crear un canto o pulsa "Importar PDF".\n2. En el atril puedes subir el audio MP3 del canto para ensayar.\n3. En Repertorios pulsa "Iniciar Misa" para pasar de canto en vivo.`,`1. Tap + to create a song or press "Import PDF".\n2. On the stand you can upload the song's MP3 to rehearse.\n3. In Setlists press "Start Mass" to move between songs live.`,
];
for (let i = 0; i < EN_PAIRS.length; i += 2) EN[EN_PAIRS[i]] = EN_PAIRS[i + 1];
const cap1 = (x) => x[0] + x.slice(1).toLowerCase();
Object.entries({ ORDINARIO: 'ORDINARY', ADVIENTO: 'ADVENT', NAVIDAD: 'CHRISTMAS', CUARESMA: 'LENT', PASCUA: 'EASTER', ENTRADA: 'ENTRANCE', PIEDAD: 'KYRIE', GLORIA: 'GLORIA', ALELUYA: 'ALLELUIA', OFRENDAS: 'OFFERTORY', SANTO: 'SANCTUS', PAZ: 'PEACE', CORDERO: 'LAMB OF GOD', 'COMUNIÓN': 'COMMUNION', 'ADORACIÓN': 'ADORATION', SALIDA: 'RECESSIONAL', OTROS: 'OTHER', DIFUNTOS: 'FUNERAL', MATRIMONIO: 'WEDDING', 'PRIMERA COMUNIÓN': 'FIRST COMMUNION', BAUTIZO: 'BAPTISM', 'VIRGEN MARÍA': 'VIRGIN MARY' })
  .forEach(([k, v]) => { EN[k] = v; EN[cap1(k)] = cap1(v); });
const EN_RULES = [
  [/^Tono (.+)$/, (m) => 'Key ' + m[1]],
  [/^Los cantos se sincronizaron, pero los audios no\.[\s\S]*$/, () => 'Songs synced, but audios did not. Check that your Firebase rules include the "-audio" node.'],
  [/^Sincronización automática falló: (.+)$/, (m) => 'Auto-sync failed: ' + m[1]],
  [/^Mostrando (.+)$/, (m) => 'Showing ' + (EN[m[1]] || m[1])],
  [/^Abrir (.+)$/, (m) => 'Open ' + m[1]],
  [/^Subir (.+)$/, (m) => 'Move up ' + m[1]],
  [/^Bajar (.+)$/, (m) => 'Move down ' + m[1]],
  [/^Quitar (.+)$/, (m) => 'Remove ' + m[1]],
  [/^Importados (\d+) cantos$/, (m) => 'Imported ' + m[1] + ' songs'],
  [/^Combinados: (\d+) cantos de Firebase$/, (m) => 'Merged: ' + m[1] + ' songs from Firebase'],
  [/^No se pudo subir: (.+)$/, (m) => 'Upload failed: ' + m[1]],
  [/^No se pudo descargar: (.+)$/, (m) => 'Download failed: ' + m[1]],
  [/^La nube tiene (\d+) cantos\.[\s\S]*$/, (m) => 'The cloud has ' + m[1] + ' songs. Merge them with the ones on this device? (the most recent edit wins)'],
];
const tr = (s) => {
  if (EN[s] !== undefined) return EN[s];
  const t = s.trim();
  if (!t) return s;
  let o = EN[t];
  if (o === undefined) for (const [re, f] of EN_RULES) { const m = t.match(re); if (m) { o = f(m); break; } }
  return o === undefined ? s : s.slice(0, s.indexOf(t)) + o + s.slice(s.indexOf(t) + t.length);
};
const trL = (s) => (LANG === 'en' ? tr(s) : s);
const REC = new WeakMap();
const i18nSync = (n, k, get, set, lang) => {
  const m = REC.get(n) || {};
  REC.set(n, m);
  const cur = get();
  const es = m[k] && cur === m[k].en ? m[k].es : cur;
  const out = lang === 'en' ? tr(es) : es;
  if (out !== cur) set(out);
  m[k] = { es, en: out };
};
const i18nWalk = (root, lang) => {
  const w = document.createTreeWalker(root, 5, { acceptNode: (n) => (n.nodeType === 1 && /^(PRE|STYLE|SCRIPT|TEXTAREA)$/.test(n.tagName) ? 2 : 1) });
  for (let n = w.currentNode; n; n = w.nextNode()) {
    if (n.nodeType === 3) i18nSync(n, 'v', () => n.nodeValue, (x) => { n.nodeValue = x; }, lang);
    else for (const a of ['placeholder', 'aria-label', 'title']) if (n.hasAttribute(a)) i18nSync(n, a, () => n.getAttribute(a), (x) => n.setAttribute(a, x), lang);
  }
};

const SEED = {
  songs: [
    {
      id: '1791515587314', title: 'IN PERSONA CHRISTI', category: 'Iglesia', liturgicalTime: 'ORDINARIO',
      subcategory: 'COMUNIÓN', originalKey: 'DO', artist: 'JESED', bpm: '63', favorite: true,
      lastOpened: Date.now(),
      body: `DO                 SOL/SI              LAm          LAm/SOL
Ya no soy yo quien vive, tú eres quien vive en mí
FA                  DO/MI             REm              SOL
mi vida la he perdido, pues todo lo vivo en ti.
LAm                MI/SOL#            DO/SOL           RE/FA#
Tú pronuncias con mis labios las palabras de tu boca
FA                 DO/MI              REm              SOL
y levantas en mis manos el misterio de tu cuerpo.

FA                 SOL                DO        SOL/SI    LAm
Tu espíritu mora en mí y mi espíritu mora en ti.

DO        SOL/SI      LAm     LAm/SOL   FA        DO/MI     REm       SOL
In persona Christi, In persona Christi, este es mi cuerpo, esta es mi sangre.
DO        SOL/SI      LAm     LAm/SOL   FA           SOL         DO
In persona Christi, In persona Christi, tomen y coman, tomen y beban.
FA                 SOL                MI7              LAm
Que este sacrificio sea agradable a Dios Padre,
FA                 SOL                DO
por la salvación del mundo entero.`,
    },
    {
      id: '1791515587315', title: 'Yo sé que estás aquí', category: 'Iglesia', liturgicalTime: 'ORDINARIO',
      subcategory: 'ADORACIÓN', originalKey: 'REm', artist: 'Renovación', bpm: '68', favorite: true,
      lastOpened: Date.now() - 10000,
      body: `REm                      SOLm
Yo sé que estás aquí, mi Señor,
DO                       FA       LA7
yo sé que estás aquí. (2)

REm                      SOLm
Y mi alma te alaba, y mi alma te alaba,
DO                       FA       LA7
y mi alma te alaba, porque sé que estás aquí. (2)`,
    },
    {
      id: '1791515587316', title: 'La Mano de Dios', category: 'Iglesia', liturgicalTime: 'ORDINARIO',
      subcategory: 'ADORACIÓN', originalKey: 'SOL', artist: 'Jon Carlo', bpm: '70', favorite: true,
      lastOpened: Date.now() - 20000,
      body: `SOL                     RE/FA#
Hay una mano que conmigo está
MIm                     RE
cuando no tengo fuerzas,
DO                      SOL/SI
y sin pensarlo me ha de levantar
LAm7                    RE
cuando llegan las pruebas.

SOL                     RE/FA#
Hay una mano que ayudó a Moisés
MIm                     RE
y el mar lo dividió en dos,
DO                      SOL/SI
y es la misma que hoy me acompaña,
LAm7        RE          SOL
es la mano de Dios.`,
    },
    {
      id: '1791515587317', title: 'CAMINANDO DESDE ORIENTE', category: 'Iglesia', liturgicalTime: 'NAVIDAD',
      subcategory: 'ENTRADA', originalKey: 'SOL', artist: 'Tradicional', bpm: '96', favorite: false,
      lastOpened: Date.now() - 30000,
      body: `SOL                               RE
Caminando desde Oriente se acercan ya los Reyes,
DO                  RE            SOL
caminando desde Oriente hacia Belén. (2)

SOL                               DO
Con incienso, oro y mirra quieren hoy adorar
RE                                SOL
al Niño que ha nacido en el portal.`,
    },
    {
      id: '1791515587318', title: 'ESTE ES EL MOMENTO', category: 'Iglesia', liturgicalTime: 'ORDINARIO',
      subcategory: 'OFRENDAS', originalKey: 'FA', artist: 'Liturgia', bpm: '74', favorite: false,
      lastOpened: Date.now() - 40000,
      body: `FA                      REm
Este es el momento de alegrar la mesa
SIb                     DO
con el vino y con el pan,
SOLm                    DO7
que consagraremos y que ofreceremos
FA                      DO7
y que hemos de comulgar.`,
    },
    {
      id: '1791515587319', title: 'JUNTOS NOS ACERCAMOS', category: 'Iglesia', liturgicalTime: 'ORDINARIO',
      subcategory: 'OFRENDAS', originalKey: 'DO', artist: 'Tradicional', bpm: '76', favorite: false,
      lastOpened: Date.now() - 50000,
      body: `DO                  SOL             LAm
Juntos nos acercamos a esta mesa para ofrecer
FA                  REm             SOL
todo lo que tenemos que es para Ti.
DO                  SOL             LAm
Es nuestra vida, nuestra esperanza, nuestro dolor y amor,
FA                  SOL             DO
deja que nuestras manos lleguen a Ti.`,
    },
    {
      id: '1791515587320', title: 'Te Entrego', category: 'Iglesia', liturgicalTime: 'ORDINARIO',
      subcategory: 'ADORACIÓN', originalKey: 'SOL', artist: 'Joan Sánchez', bpm: '66', favorite: true,
      lastOpened: Date.now() - 60000,
      body: `SOL                 DO
Haz lo que quieras conmigo,
SOL                 RE
haz lo que quieras de mí,
MIm                 DO
hoy yo te ofrezco mi vida,
LAm7                RE
hoy yo me rindo ante Ti.

SOL                 RE/FA#
Te entrego todo lo que soy, todo lo que tengo,
MIm                 RE
todo lo que quiero y todo lo que sueño
DO                  LAm7            RE
a Ti Señor Jesús.
SOL                 RE/FA#
Te entrego, mi vida y mi corazón
MIm                 DO              RE          SOL
para amarte a Ti, mi Señor.`,
    },
    {
      id: '1791515587321', title: 'Venimos a Adorar', category: 'Iglesia', liturgicalTime: 'ORDINARIO',
      subcategory: 'ADORACIÓN', originalKey: 'RE', artist: 'Ministerio', bpm: '70', favorite: false,
      lastOpened: Date.now() - 70000,
      body: `RE                  LA/DO#          SIm
El Rey del universo y Señor de la creación
SOL                 MIm             LA
se viene a hacer presente en medio de nosotros.

RE                  LA/DO#          SIm     SIm/LA
Venimos a adorar, venimos a cantar
SOL                 MIm             LA          RE
al Señor que está en el altar.`,
    },
  ],
  setlists: [
    {
      id: 'set-domingo',
      name: 'Misa Dominical',
      date: today(),
      notes: 'Celebración Eucarística Dominical',
      songIds: ['1791515587317', '1791515587318', '1791515587314', '1791515587320'],
    }
  ]
};

const load = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem('cancionero_v1') || 'null');
    if (raw && raw.data && Array.isArray(raw.data.songs) && raw.data.songs.length > 0) {
      return {
        data: normData(raw.data),
        theme: raw.theme || 'nocturno',
        cloud: String(raw.cloud || DEFAULT_CLOUD),
        lang: raw.lang || 'es',
      };
    }
  } catch { /* storage vacío */ }
  return { data: normData(SEED), theme: 'nocturno', cloud: DEFAULT_CLOUD, lang: 'es' };
};

/* ============ Iconos ============ */
const PATHS = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4',
  plus: 'M12 5v14M5 12h14',
  star: 'M12 2l3 6.9 7.4.7-5.6 5 1.7 7.3L12 18l-6.5 3.9 1.7-7.3-5.6-5 7.4-.7z',
  play: 'M6 4l14 8-14 8z',
  pause: 'M7 4v16M17 4v16',
  back: 'M15 18l-6-6 6-6',
  next: 'M9 18l6-6-6-6',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  expand: 'M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3',
  wand: 'M15 4V2m0 14v-2M8 9h2m10 0h2m-4.2-3.8L19 4m-1.2 9.8L19 15M3 21l9-9m.2-6.8L11 4',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 0c2.5 2.5 4 6 4 10s-1.5 7.5-4 10c-2.5-2.5-4-6-4-10s1.5-7.5 4-10zM2 12h20',
  music: 'M9 18V5l12-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm12 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  filePdf: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 15v-4h2a1.5 1.5 0 0 1 0 3H9',
};
const Icon = ({ n, size = 18, fill = 'none' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={PATHS[n]} />
  </svg>
);

/* ============ Componentes ============ */
function Card({ s, onOpen, onFav }) {
  return (
    <div className="card" data-testid="song-card" data-t={TIEMPOS.includes(s.liturgicalTime) ? s.liturgicalTime : undefined} onClick={() => onOpen(s.id)}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <button className="card-title" aria-label={`Abrir ${s.title}`}><b>{s.title}</b></button>
        <button className="ghost" data-testid="fav-btn" aria-label="Favorita" onClick={(e) => onFav(e, s)}
          style={{ border: 0, padding: 2, color: s.favorite ? 'var(--accent-primary)' : 'var(--mut)' }}>
          <Icon n="star" fill={s.favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="meta">{s.artist || 'Sin autor'}</div>
      {[s.liturgicalTime, s.subcategory, s.originalKey && 'Tono ' + s.originalKey, s.bpm && s.bpm + ' BPM']
        .filter(Boolean).map((t) => <span className="tag" key={t} data-t={TIEMPOS.includes(t) ? t : undefined}>{t}</span>)}
    </div>
  );
}

function Section({ id, title, list, empty, ...cardProps }) {
  return (
    <section data-testid={id}>
      <h2>{title}</h2>
      {list.length
        ? <div className="grid">{list.map((s) => <Card key={s.id} s={s} {...cardProps} />)}</div>
        : <div className="empty">{empty}</div>}
    </section>
  );
}

/* Reproductor de Audio para el Atril */
function AudioPanel({ song, meta, onMeta, toast, tick, onSync }) {
  const [url, setUrl] = useState(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let u = null, live = true;
    setUrl(null); setMissing(false);
    if (meta) {
      audioGet(song.id).then((b) => {
        if (b && live) {
          u = URL.createObjectURL(b);
          setUrl(u);
        } else if (live) setMissing(true);
      }).catch(() => {});
    }
    return () => { live = false; if (u) URL.revokeObjectURL(u); };
  }, [song.id, meta, tick]);

  const pick = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      await audioPut(song.id, file);
      onMeta({ name: file.name, size: file.size, type: file.type });
      toast('Audio del canto guardado');
      if (file.size > 7e6) toast('Audio muy grande: solo se guardará en este dispositivo (máximo 7 MB para la nube)');
    } catch {
      toast('No se pudo guardar el audio en el navegador');
    }
  };

  const remove = async () => {
    try { await audioDel(song.id); } catch { /* noop */ }
    onMeta(null);
    toast('Audio eliminado');
  };

  return (
    <div className="audio-box">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row" style={{ gap: 8 }}>
          <Icon n="music" size={18} />
          <label className="ghost row" style={{ border: '1px solid var(--bd2)', borderRadius: 'var(--ri)', padding: '6px 12px', cursor: 'pointer', fontSize: 13 }}>
            {meta ? 'Reemplazar audio' : 'Subir audio del canto'}
            <input type="file" accept="audio/*" style={{ display: 'none' }} onChange={pick} />
          </label>
          {meta && <span className="meta" style={{ margin: 0, fontSize: 12 }}>{meta.name}</span>}
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button className="ghost" style={{ fontSize: 12 }} onClick={onSync}>Sincronizar audio</button>
          {meta && <button className="ghost" style={{ fontSize: 12, color: '#EF4444' }} onClick={remove}>Quitar audio</button>}
        </div>
      </div>
      {meta && missing && <div className="meta">Este audio se subió desde otro dispositivo; el audio se guarda solo donde lo subes. Súbelo de nuevo aquí.</div>}
      {url && (
        <audio controls src={url} style={{ width: '100%', marginTop: 10, height: 36 }} />
      )}
    </div>
  );
}

/* Cajón Deslizante con Lector PDF y Asistente de Acordes */
function SongEditorDrawer({ init, edit, onSave, onClose, onDelete, onToast }) {
  const [s, setS] = useState(init);
  const taRef = useRef(null);
  const [fs, setFs] = useState(15);
  useLayoutEffect(() => {
    const el = taRef.current;
    if (!el) return;
    const longest = Math.max(1, ...s.body.split('\n').map((l) => l.length));
    setFs(Math.max(12, Math.min(15, Math.floor(((el.clientWidth - 28) / (longest * 0.6)) * 10) / 10)));
  }, [s.body]);
  const tryClose = () => (JSON.stringify(s) === JSON.stringify(init) || window.confirm(trL('Tienes cambios sin guardar. ¿Cerrar sin guardar?'))) && onClose();
  const [loadingPdf, setLoadingPdf] = useState(false);
  const set = (k) => (e) => setS((x) => ({ ...x, [k]: e.target.value }));
  const field = (k, label, placeholder = '') => (
    <div><label>{label}</label><input data-testid={`field-${k}`} aria-label={label} placeholder={placeholder} value={s[k]} onChange={set(k)} /></div>
  );

  const handleCleanText = () => {
    setS((x) => ({ ...x, body: cleanAndExtractSongText(x.body) }));
    onToast('Formato de acordes alineado');
  };

  const handleAutoFillChords = () => {
    setS((x) => ({ ...x, body: autoFillMissingChords(x.body) }));
    onToast('Acordes replicados en el resto de estrofas');
  };

  const handleSnap = () => {
    setS((x) => ({ ...x, body: snapChordsToLyrics(x.body) }));
    onToast('Acordes alineados con la letra');
  };

  const handlePaste = (e) => {
    const raw = e.clipboardData.getData('text');
    if (!raw) return;
    e.preventDefault();
    const clean = raw.replace(/\r\n?/g, '\n').replace(/[\u00a0\u2000-\u200b\u202f]/g, ' ').replace(/\t/g, '    ').replace(/ +$/gm, '');
    const el = e.target, a = el.selectionStart, b = el.selectionEnd;
    setS((x) => ({ ...x, body: x.body.slice(0, a) + clean + x.body.slice(b) }));
    requestAnimationFrame(() => el.setSelectionRange(a + clean.length, a + clean.length));
  };

  const handlePdfUpload = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setLoadingPdf(true);
    onToast(file.type.startsWith('image/') ? 'Reconociendo la imagen… la primera vez puede tardar un poco' : 'Procesando PDF con acordes...');
    try {
      const parsed = await fileToSong(file);
      setS((prev) => ({
        ...prev,
        title: prev.title === 'Sin título' || !prev.title ? parsed.title : prev.title,
        body: parsed.body,
        originalKey: parsed.originalKey || prev.originalKey,
      }));
      onToast('Canto importado del PDF con éxito');
    } catch (err) {
      onToast(err.message === 'sin-texto' ? 'El PDF no contiene texto seleccionable' : 'Error al procesar el PDF');
    } finally {
      setLoadingPdf(false);
    }
  };

  return (
    <div className="drawer-backdrop wide" onMouseDown={(e) => e.target === e.currentTarget && tryClose()}>
      <div className="drawer wide" role="dialog" aria-label="Editor de Canto">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{edit ? 'Editar canto' : 'Nuevo canto'}</h2>
          <button className="ghost" onClick={tryClose}>✕</button>
        </div>

        {/* Botón para importar PDF directamente dentro del editor */}
        <div className="pdf-bar">
          <label className="primary row" style={{ cursor: 'pointer', padding: '7px 12px', fontSize: 13, gap: 6 }}>
            <Icon n="filePdf" size={16} />{loadingPdf ? 'Leyendo PDF...' : 'Cargar desde PDF o imagen'}
            <input type="file" accept="application/pdf,image/*" style={{ display: 'none' }} disabled={loadingPdf} onChange={handlePdfUpload} />
          </label>
          <span className="meta" style={{ margin: 0, fontSize: 12 }}>Importa acordes alineados automáticamente</span>
        </div>

        {field('title', 'Título del canto', 'Ej. Pescador de Hombres')}
        <div className="two">
          {field('artist', 'Autor / Ministerio', 'Ej. Cesáreo Gabaráin')}
          {field('originalKey', 'Tono original', 'Ej. DO, REm, SOL')}
          {field('bpm', 'BPM (Tempo)', 'Ej. 72')}
          <div>
            <label>Tiempo litúrgico</label>
            <select data-testid="field-liturgicalTime" value={s.liturgicalTime} onChange={(e) => { const v = e.target.value; setS((x) => ({ ...x, liturgicalTime: v, subcategory: (x.liturgicalTime === 'OTROS') !== (v === 'OTROS') ? '' : x.subcategory })); }}>
              <option value="">—</option>
              {[...new Set([...TIEMPOS, s.liturgicalTime])].filter(Boolean).map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
        </div>
        <label>{s.liturgicalTime === 'OTROS' ? 'Categoría' : 'Momento de la misa'}</label>
        <select data-testid="field-subcategory" value={s.subcategory} onChange={set('subcategory')}>
          <option value="">—</option>
          {[...new Set([...(s.liturgicalTime === 'OTROS' ? OTROS_CATS : MOMENTOS), s.subcategory])].filter(Boolean).map((t) => <option key={t}>{t}</option>)}
        </select>

        <div className="row" style={{ justifyContent: 'space-between', marginTop: 14, marginBottom: 4 }}>
          <label style={{ margin: 0 }}>Letra y acordes</label>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="ghost" style={{ padding: '4px 9px', fontSize: 12 }} onClick={handleCleanText} title="Limpia texto de PDF o convierte acordes entre [corchetes]">
              Limpiar PDF / [Acordes]
            </button>
            <button type="button" className="ghost" style={{ padding: '4px 9px', fontSize: 12 }} onClick={handleSnap} title="Ajusta cada acorde al inicio de la palabra más cercana de la letra">Alinear acordes</button>
            <button type="button" className="ghost row" style={{ padding: '4px 9px', fontSize: 12, gap: 4 }} onClick={handleAutoFillChords} title="Copia los acordes de la 1ª estrofa al resto">
              <Icon n="wand" size={14} />Auto-rellenar acordes
            </button>
          </div>
        </div>
        <textarea data-testid="field-body" wrap="off" spellCheck={false} autoCorrect="off" autoCapitalize="off" onPaste={handlePaste} ref={taRef} style={{ whiteSpace: 'pre', overflowX: 'auto', fontSize: fs }} aria-label="Letra y acordes" placeholder="Los acordes deben ir en su propia línea sobre la letra..." value={s.body} onChange={set('body')} />
        <label>Notas de interpretación / Cejilla</label>
        <input data-testid="field-notes" aria-label="Notas" placeholder="Ej. Cejilla en 2º traste" value={s.notes} onChange={set('notes')} />

        <div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}>
          {edit && <button className="ghost" style={{ marginRight: 'auto', color: '#EF4444' }} onClick={() => onDelete(s.id)}>Eliminar</button>}
          <button className="ghost" onClick={tryClose}>Cancelar</button>
          <button className="primary" data-testid="save-song" onClick={() => onSave(s)}>Guardar canto</button>
        </div>
      </div>
    </div>
  );
}

/* Cajón de Creación/Edición de Repertorios */
function SetlistEditorDrawer({ init, songs, onSave, onClose }) {
  const [list, setList] = useState(init);
  const [search, setSearch] = useState('');

  const toggleSong = (sid) => {
    setList((prev) => ({
      ...prev,
      songIds: prev.songIds.includes(sid)
        ? prev.songIds.filter((id) => id !== sid)
        : [...prev.songIds, sid]
    }));
  };

  const filtered = songs.filter((s) => !search || norm(s.title).includes(norm(search)) || norm(s.subcategory).includes(norm(search)));

  return (
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="drawer" role="dialog" aria-label="Editor de Repertorio">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>{init.name ? 'Editar Repertorio' : 'Nuevo Repertorio'}</h2>
          <button className="ghost" onClick={onClose}>✕</button>
        </div>
        <label>Nombre de la celebración</label>
        <input value={list.name} placeholder="Ej. Misa Domingo 10:00 AM" onChange={(e) => setList({ ...list, name: e.target.value })} />
        <div className="two">
          <div>
            <label>Fecha</label>
            <input type="date" value={list.date || ''} onChange={(e) => setList({ ...list, date: e.target.value })} />
          </div>
          <div>
            <label>Notas</label>
            <input value={list.notes || ''} placeholder="Ej. Coro Parroquial" onChange={(e) => setList({ ...list, notes: e.target.value })} />
          </div>
        </div>
        <label style={{ marginTop: 14 }}>Seleccionar cantos ({list.songIds.length} elegidos)</label>
        <input type="search" placeholder="Buscar por título o momento..." value={search} onChange={(e) => setSearch(e.target.value)} style={{ marginBottom: 8 }} />
        <div style={{ maxHeight: 280, overflowY: 'auto', display: 'grid', gap: 6, paddingRight: 4 }}>
          {filtered.map((s) => {
            const active = list.songIds.includes(s.id);
            return (
              <div key={s.id} className="card" style={{ padding: '10px 12px', borderColor: active ? 'var(--accent-primary)' : undefined, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                onClick={() => toggleSong(s.id)}>
                <div>
                  <b style={{ fontSize: 15 }}>{s.title}</b>
                  <span className="meta">{s.subcategory} · Tono {s.originalKey || '—'}</span>
                </div>
                <span className="badge" style={{ opacity: active ? 1 : 0.25 }}>{active ? '✓ Incluido' : '+ Añadir'}</span>
              </div>
            );
          })}
        </div>
        <div className="row" style={{ marginTop: 18, justifyContent: 'flex-end' }}>
          <button className="ghost" onClick={onClose}>Cancelar</button>
          <button className="primary" onClick={() => list.name.trim() && onSave(list)}>Guardar repertorio</button>
        </div>
      </div>
    </div>
  );
}

/* ============ Aplicación Principal ============ */
export default function App() {
  const boot = useRef(null);
  if (!boot.current) boot.current = load();
  const [D, setD] = useState(boot.current.data);
  const [theme, setTheme] = useState(boot.current.theme);
  const [cloud, setCloud] = useState(boot.current.cloud);
  const [lang, setLang] = useState(boot.current.lang || 'es');
  const [view, setView] = useState('inicio');
  const [openId, setOpenId] = useState(null);
  const [activeSetlistId, setActiveSetlistId] = useState(null);
  const [f, setF] = useState({ q: '', key: '', time: '', moment: '', fav: false, show: false, all: false });
  const [modal, setModal] = useState(null);
  const [setlistModal, setSetlistModal] = useState(null);
  const [rd, setRd] = useState({ steps: 0, mode: 'orig', fs: 17, auto: false, speed: 2, stage: false });
  const [sync, setSync] = useState('local');
  const [toasts, setToasts] = useState([]);
  const [backup, setBackup] = useState('');
  const [panel, setPanel] = useState('');
  const main = useRef(null);
  const pos = useRef(0);
  const bodyRef = useRef(null);

  const T = I18N[lang] || I18N.es;
  const currentSeason = getCurrentLiturgicalSeason();
  LANG = lang;

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.title = 'Mi Cancionero';
    try { localStorage.setItem(KEY, JSON.stringify({ data: D, theme, cloud, lang })); } catch { /* sin storage */ }
  }, [D, theme, cloud, lang]);

  useEffect(() => {
    if (!rd.auto || view !== 'lector' || !main.current) return;
    let raf, last = performance.now();
    pos.current = main.current.scrollTop;
    const tick = (t) => {
      const el = main.current;
      if (el) {
        if (Math.abs(el.scrollTop - pos.current) > 2) pos.current = el.scrollTop;
        pos.current += rd.speed * 12 * (t - last) / 1000;
        el.scrollTop = pos.current;
      }
      last = t;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [rd.auto, rd.speed, view]);

  useEffect(() => {
    if (view !== 'lector' || !navigator.wakeLock) return;
    let lock, dead = false;
    const acquire = () => navigator.wakeLock.request('screen').then((l) => { if (dead) l.release(); else lock = l; }).catch(() => {});
    acquire();
    const onVis = () => document.visibilityState === 'visible' && acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => { dead = true; document.removeEventListener('visibilitychange', onVis); if (lock) lock.release(); };
  }, [view]);

  useEffect(() => {
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
  }, []);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const SEL = '.card,.primary:not(.fab),.chip,.fil,.nav';
    let cur = null;
    const reset = (el) => { if (el) { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); } };
    const move = (e) => {
      if (e.pointerType === 'touch') return;
      const el = e.target.closest ? e.target.closest(SEL) : null;
      if (cur && cur !== el) reset(cur);
      cur = el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.style.setProperty('--ry', ((x - 0.5) * 8).toFixed(2) + 'deg');
      el.style.setProperty('--rx', ((0.5 - y) * 8).toFixed(2) + 'deg');
      el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    };
    const leave = () => { reset(cur); cur = null; };
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', leave);
    return () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', leave); };
  }, []);

  /* Sincronización automática: sube 2,5 s tras cada cambio; descarga al abrir, cada minuto y al volver a la app */
  const Dref = useRef(D);
  Dref.current = D;
  const cloudRef = useRef(cloud);
  cloudRef.current = cloud;
  const sigOf = (d) => JSON.stringify([d.songs.map(({ lastOpened, ...x }) => x), d.setlists, d.deleted, d.audios]);
  const lastSig = useRef(sigOf(D));
  const busy = useRef(false);
  const audioFail = useRef(0);
  const errToast = useRef(0);
  const sig = sigOf(D);
  const [retry, setRetry] = useState(0);
  const [audioTick, setAudioTick] = useState(0);
  const runSync = async () => {
    const endpoint = normalizeCloudUrl(cloudRef.current);
    if (!endpoint || !navigator.onLine || busy.current) return;
    busy.current = true;
    setSync('busy');
    try {
      const g = await fetch(endpoint);
      if (!g.ok) throw new Error('HTTP ' + g.status);
      const raw = await g.json();
      const cur = Dref.current;
      const dirty = sigOf(cur) !== lastSig.current;
      const merged = raw ? mergeData(cur, normData(raw)) : cur;
      if (dirty || !raw) {
        const r = await fetch(endpoint, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...merged, exported: new Date().toISOString() }) });
        if (!r.ok) throw new Error('HTTP ' + r.status);
      }
      const ms = sigOf(merged);
      lastSig.current = ms;
      if (ms !== sigOf(cur)) setD((d) => mergeData(d, merged));
      setSync('ok');
      const hasAudio = Object.keys(merged.audios).length || Object.keys(merged.deleted || {}).some((k) => k.startsWith('audio:'));
      if (hasAudio && Date.now() - audioFail.current > 600000) {
        try { if (await syncAudios(endpoint, merged.audios, merged.deleted)) setAudioTick((n) => n + 1); }
        catch (e) { audioFail.current = Date.now(); toast('Los cantos se sincronizaron, pero los audios no. Revisa que las reglas de Firebase incluyan el nodo "-audio" (' + (e.message || 'error') + ')'); }
      }
    } catch (e) {
      setSync('err');
      if (Date.now() - errToast.current > 300000) { errToast.current = Date.now(); toast('Sincronización automática falló: ' + (e.message || 'error de red')); }
    } finally { busy.current = false; }
  };
  const runRef = useRef(runSync);
  runRef.current = runSync;
  const syncAudiosNow = async () => {
    if (!normalizeCloudUrl(cloudRef.current)) return toast('Escribe primero la URL de Firebase');
    audioFail.current = 0;
    toast('Sincronizando…');
    await runRef.current();
    toast('Sincronización terminada');
  };
  useEffect(() => {
    const on = () => setRetry((n) => n + 1);
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, []);
  useEffect(() => {
    if (!normalizeCloudUrl(cloud) || sig === lastSig.current) return;
    const t = setTimeout(() => runRef.current(), 2500);
    return () => clearTimeout(t);
  }, [sig, cloud, retry]);
  useEffect(() => {
    const go = () => { if (document.visibilityState === 'visible') runRef.current(); };
    const t0 = setTimeout(go, 1500);
    const i = setInterval(go, 60000);
    document.addEventListener('visibilitychange', go);
    return () => { clearTimeout(t0); clearInterval(i); document.removeEventListener('visibilitychange', go); };
  }, [cloud, retry]);

  /* Idioma: traduce toda la interfaz al vuelo (es <-> en) */
  useEffect(() => {
    document.documentElement.lang = lang;
    let raf = 0;
    const run = () => { raf = 0; i18nWalk(document.body, lang); };
    const sched = () => { if (!raf) raf = requestAnimationFrame(run); };
    run();
    const mo = new MutationObserver(sched);
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'aria-label', 'title'] });
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [lang]);

  const toast = (t) => {
    const id = Math.random();
    setToasts((x) => [...x, { id, t }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 2600);
  };
  const patchSong = (id, p, touch = true) => setD((d) => ({ ...d, songs: d.songs.map((s) => (s.id === id ? { ...s, ...p, ...(touch ? { updatedAt: Date.now() } : {}) } : s)) }));
  const go = (v) => { setView(v); setOpenId(null); setActiveSetlistId(null); setRd((r) => ({ ...r, auto: false, stage: false })); };

  const openSong = (id, setlistId = null) => {
    patchSong(id, { lastOpened: Date.now() }, false);
    setOpenId(id);
    setActiveSetlistId(setlistId);
    setView('lector');
    setRd((r) => ({ ...r, steps: 0, mode: 'orig', auto: false }));
    if (main.current) main.current.scrollTop = 0;
  };

  const toggleFav = (e, s) => { e.stopPropagation(); patchSong(s.id, { favorite: !s.favorite }); };
  const saveSong = (s) => {
    const n = normSong({ ...s, title: s.title.trim(), updatedAt: Date.now() });
    setD((d) => ({ ...d, songs: d.songs.some((x) => x.id === n.id) ? d.songs.map((x) => (x.id === n.id ? n : x)) : [n, ...d.songs] }));
    setModal(null); toast('Canto guardado');
  };
  const delSong = (id) => {
    if (!window.confirm(trL('¿Eliminar este canto?'))) return;
    audioDel(id).catch(() => {});
    setD((d) => ({
      ...d,
      deleted: { ...d.deleted, [id]: Date.now() },
      songs: d.songs.filter((s) => s.id !== id),
      audios: Object.fromEntries(Object.entries(d.audios || {}).filter(([k]) => k !== id)),
      setlists: d.setlists.map((l) => ({ ...l, songIds: l.songIds.filter((x) => x !== id) }))
    }));
    setModal(null); go('inicio'); toast('Canto eliminado');
  };

  const saveSetlist = (list0) => {
    const list = { ...list0, updatedAt: Date.now() };
    setD((d) => ({
      ...d,
      setlists: d.setlists.some((x) => x.id === list.id)
        ? d.setlists.map((x) => (x.id === list.id ? list : x))
        : [...d.setlists, list]
    }));
    setSetlistModal(null);
    toast('Repertorio guardado');
  };

  const patchList = (id, fn) => setD((d) => ({ ...d, setlists: d.setlists.map((l) => (l.id === id ? { ...l, songIds: fn(l.songIds), updatedAt: Date.now() } : l)) }));
  const moveInList = (lid, sid, dir) => patchList(lid, (ids) => {
    const i = ids.indexOf(sid), j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return ids;
    const c = [...ids]; [c[i], c[j]] = [c[j], c[i]]; return c;
  });

  /* Sincronización con Firebase Realtime Database */
  const pushToCloud = async () => {
    const endpoint = normalizeCloudUrl(cloud);
    if (!endpoint) return toast('Escribe primero la URL de Firebase');
    setCloud(endpoint);
    setSync('busy');
    try {
      const g = await fetch(endpoint);
      if (!g.ok) throw new Error('HTTP ' + g.status);
      const raw = await g.json();
      const merged = raw ? mergeData(D, normData(raw)) : D;
      const r = await fetch(endpoint, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...merged, exported: new Date().toISOString() }) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      setD(merged); setSync('ok'); toast('Subido a Firebase correctamente');
    } catch (e) { setSync('err'); toast('No se pudo subir: ' + (e.message || 'error de red')); }
  };

  const pullFromCloud = async () => {
    const endpoint = normalizeCloudUrl(cloud);
    if (!endpoint) return toast('Escribe primero la URL de Firebase');
    setCloud(endpoint);
    setSync('busy');
    try {
      const r = await fetch(endpoint);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = normData(await r.json());
      if (!d.songs.length && !d.setlists.length) throw new Error('la nube está vacía');
      if (!window.confirm(trL(`La nube tiene ${d.songs.length} cantos. ¿Combinarlos con los de este dispositivo? (gana la edición más reciente)`))) { setSync('local'); return; }
      const m = mergeData(D, d);
      setD(m); setSync('ok'); toast(`Combinados: ${m.songs.length} cantos de Firebase`);
    } catch (e) { setSync('err'); toast('No se pudo descargar: ' + (e.message || 'error de red')); }
  };

  const doImport = (txt) => {
    try {
      const d = normData(JSON.parse(txt));
      if (!d.songs.length && !d.setlists.length) throw new Error('vacío');
      setD(d); toast(`Importados ${d.songs.length} cantos`);
    } catch { toast('El respaldo no es válido'); }
  };

  const doExport = () => {
    const j = JSON.stringify({ ...D, exported: new Date().toISOString() }, null, 2);
    setBackup(j);
    try {
      const u = URL.createObjectURL(new Blob([j], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = u; a.download = 'cancionero-respaldo.json';
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(u), 1000);
    } catch { /* noop */ }
    navigator.clipboard?.writeText(j).then(() => toast('Respaldo copiado'), () => toast('Respaldo generado'));
  };

  /* ---- Derivados ---- */
  const q = norm(f.q);
  const all = D.songs.filter((s) =>
    (!f.time || s.liturgicalTime === f.time) && (!f.moment || s.subcategory === f.moment) && (!f.fav || s.favorite) && (!f.key || s.originalKey === f.key) &&
    (!q || [s.title, s.body, s.subcategory, s.liturgicalTime, s.originalKey, s.artist].some((x) => norm(x).includes(q))));
  const recent = all.filter((s) => s.lastOpened).sort((a, b) => b.lastOpened - a.lastOpened).slice(0, 6);
  const favs = all.filter((s) => s.favorite);
  const last = [...D.songs].filter((s) => s.lastOpened).sort((a, b) => b.lastOpened - a.lastOpened)[0];
  const times = [...new Set([...TIEMPOS, ...D.songs.map((s) => s.liturgicalTime)])].filter(Boolean);
  const moments = [...new Set([...MOMENTOS, ...D.songs.map((s) => s.subcategory)])].filter((m) => m && !OTROS_CATS.includes(m));
  const keys = [...new Set(D.songs.map((s) => s.originalKey).filter(Boolean))];
  const song = D.songs.find((s) => s.id === openId);
  const activeSetlist = D.setlists.find((l) => l.id === activeSetlistId);
  const setlistSongs = activeSetlist ? activeSetlist.songIds.map((id) => D.songs.find((s) => s.id === id)).filter(Boolean) : [];
  const currentSetIdx = setlistSongs.findIndex((s) => s.id === openId);

  const fitFont = () => {
    const el = bodyRef.current;
    if (!el || !song) return;
    const lines = song.body.split('\n').map((l) => (isChordLine(l) ? convLine(l, rd.steps, rd.mode) : l));
    const longest = Math.max(1, ...lines.map((l) => l.trimEnd().length));
    setRd((r) => ({ ...r, fs: Math.max(11, Math.min(40, Math.floor(el.clientWidth / (longest * 0.6)))) }));
  };

  const cardProps = { onOpen: (id) => openSong(id, null), onFav: toggleFav };

  const currentKeyLabel = song && song.originalKey
    ? (rd.steps !== 0 || rd.mode !== 'orig'
        ? `Tono ${song.originalKey} → ${fmtChord(song.originalKey, rd.steps, rd.mode)}`
        : `Tono ${song.originalKey}`)
    : '';

  const filBtn = (field, v) => (
    <button key={v} data-t={field === 'time' ? v : undefined} className={'fil' + (f[field] === v ? ' on' : '')}
      onClick={() => { setF({ ...f, [field]: f[field] === v ? '' : v }); setView('inicio'); setOpenId(null); }}>
      <span>{v[0] + v.slice(1).toLowerCase()}</span>
      <span>{D.songs.filter((s) => s[field === 'time' ? 'liturgicalTime' : 'subcategory'] === v && (field === 'time' || !f.time || s.liturgicalTime === f.time) && (field === 'moment' || !f.moment || s.subcategory === f.moment) && (!f.fav || s.favorite) && (!f.key || s.originalKey === f.key) && (!q || [s.title, s.body, s.subcategory, s.liturgicalTime, s.originalKey, s.artist].some((x) => norm(x).includes(q)))).length}</span>
    </button>
  );

  const nav = (v, icon, label) => (
    <button className={'nav' + ((view === v || (v === 'inicio' && view === 'lector')) ? ' on' : '')} onClick={() => go(v)}>
      <Icon n={icon} /><span>{label}</span>
    </button>
  );

  /* ---- Vistas ---- */
  const showCat = f.all || f.time || f.moment || f.key || f.fav || f.q.trim();
  const blank = (
    <div className="welcome">
      <b className="welcome-t">Elige un tiempo litúrgico para ver los cantos</b>
      <div className="chips" style={{ justifyContent: 'center' }}>
        {times.map((t) => (
          <button key={t} data-t={TIEMPOS.includes(t) ? t : undefined} className="chip big" onClick={() => setF({ ...f, time: t })}>{t[0] + t.slice(1).toLowerCase()}</button>
        ))}
      </div>
      <p className="meta">También puedes buscar por título, letra, tono o autor.</p>
      <button className="ghost" onClick={() => setF({ ...f, all: true })}>Ver todo el catálogo</button>
    </div>
  );

  const inicio = (
    <>
      <div className="head">
        <h1>{T.catalogTitle}</h1>
        <span className="badge" data-testid="sync-badge">{BADGE_TXT[sync]}</span>
        <span style={{ flex: 1 }} />
        <label className="ghost row" style={{ border: '1px solid var(--bd2)', borderRadius: 'var(--ri)', padding: '7px 12px', cursor: 'pointer', fontSize: 13, gap: 6 }}>
          <Icon n="filePdf" size={16} />Importar PDF o imagen
          <input type="file" accept="application/pdf,image/*" style={{ display: 'none' }} onChange={async (e) => {
            const file = e.target.files[0];
            e.target.value = '';
            if (!file) return;
            toast(file.type.startsWith('image/') ? 'Reconociendo la imagen… la primera vez puede tardar un poco' : 'Leyendo PDF…');
            try {
              const parsed = await fileToSong(file);
              setModal({ edit: false, song: normSong({ id: String(Date.now()), ...parsed }) });
            } catch (err) {
              toast(err.message === 'sin-texto' ? 'El PDF no tiene texto seleccionable' : 'No se pudo leer el PDF');
            }
          }} />
        </label>
        <button className="ghost row" onClick={() => setLang(lang === 'es' ? 'en' : 'es')} title="Idioma">
          <Icon n="globe" size={16} />{lang.toUpperCase()}
        </button>
        <button className="ghost" onClick={pullFromCloud}>Descargar de Firebase</button>
        <button className="ghost" onClick={() => window.alert(trL('1. Toca + para crear un canto o pulsa "Importar PDF".\n2. En el atril puedes subir el audio MP3 del canto para ensayar.\n3. En Repertorios pulsa "Iniciar Misa" para pasar de canto en vivo.'))}>{T.guide}</button>
      </div>

      <div className="season-banner" data-t={currentSeason.key}>
        <span className="season-dot" style={{ background: currentSeason.color }} />
        <div style={{ flex: 1 }}>
          <small style={{ color: 'var(--mut)', display: 'block', fontSize: 11 }}>{T.seasonBanner}</small>
          <b>{currentSeason.label}</b>
        </div>
        <button data-t={currentSeason.key} className={'chip' + (f.time === currentSeason.key ? ' on' : '')}
          onClick={() => setF({ ...f, time: f.time === currentSeason.key ? '' : currentSeason.key })}>
          {f.time === currentSeason.key ? 'Mostrando ' + currentSeason.key : T.filterSeason}
        </button>
      </div>

      <div className="search">
        <input type="search" data-testid="search-input" aria-label="Buscar" placeholder={T.searchPlaceholder}
          value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        <button className="ghost row" onClick={() => setF({ ...f, show: !f.show })}><Icon n="filter" size={16} />{T.filters}</button>
      </div>
      {f.show && (
        <div className="chips">
          <button className={'chip' + (f.fav ? ' on' : '')} onClick={() => setF({ ...f, fav: !f.fav })}>{T.onlyFavs}</button>
          {times.map((t) => <button key={t} data-t={t} className={'chip' + (f.time === t ? ' on' : '')} onClick={() => setF({ ...f, time: f.time === t ? '' : t })}>{t[0] + t.slice(1).toLowerCase()}</button>)}
          {moments.map((t) => <button key={t} className={'chip' + (f.moment === t ? ' on' : '')} onClick={() => setF({ ...f, moment: f.moment === t ? '' : t })}>{t[0] + t.slice(1).toLowerCase()}</button>)}
          {keys.map((k) => (
            <button key={k} className={'chip' + (f.key === k ? ' on' : '')}
              onClick={() => setF({ ...f, key: f.key === k ? '' : k })}>Tono {k}</button>
          ))}
          {(f.time || f.moment || f.fav || f.q || f.key) && <button className="chip" onClick={() => setF({ ...f, q: '', key: '', time: '', moment: '', fav: false, all: false })}>{T.clear}</button>}
        </div>
      )}
      <div className="chips quick">
        <button className={'chip' + (panel === 'favs' ? ' on' : '')} onClick={() => setPanel(panel === 'favs' ? '' : 'favs')}><Icon n="star" size={14} fill={panel === 'favs' ? 'currentColor' : 'none'} />{T.favs} ({favs.length})</button>
        <button className={'chip' + (panel === 'recent' ? ' on' : '')} onClick={() => setPanel(panel === 'recent' ? '' : 'recent')}>{T.recent} ({recent.length})</button>
        {showCat && <button className="chip" onClick={() => setF({ ...f, q: '', key: '', time: '', moment: '', fav: false, all: false })}>{T.clear}</button>}
      </div>
      {f.time === 'OTROS' && <div className="chips">{OTROS_CATS.map((c) => <button key={c} className={'chip' + (f.moment === c ? ' on' : '')} onClick={() => setF({ ...f, moment: f.moment === c ? '' : c })}>{c[0] + c.slice(1).toLowerCase()}</button>)}</div>}
      {panel === 'recent' && <Section id="sec-recientes" title={T.recent} list={recent} empty="Los cantos que abras aparecerán aquí." {...cardProps} />}
      {panel === 'favs' && <Section id="sec-favoritas" title={T.favs} list={favs} empty="Marca la estrella de un canto para tenerlo a mano." {...cardProps} />}
      {showCat ? <Section id="sec-catalogo" title={<>{T.allSongs} <span style={{ font: '14px DM Sans,sans-serif', color: 'var(--mut)' }}>({all.length})</span></>}
        list={all} empty={D.songs.length ? 'Ningún canto coincide con la búsqueda.' : 'Aún no hay cantos. Crea uno con el botón +.'} {...cardProps} /> : blank}
    </>
  );

  const lector = !song ? <p>Canto no encontrado.</p> : (
    <>
      {activeSetlist && setlistSongs.length > 0 && (
        <div className="setlist-player-bar">
          <div className="row" style={{ justifyContent: 'space-between', width: '100%' }}>
            <span style={{ fontSize: 13, color: 'var(--mut)' }}>
              Repertorio: <b style={{ color: 'var(--tx)' }}>{activeSetlist.name}</b> ({currentSetIdx + 1} de {setlistSongs.length})
            </span>
            <div className="row" style={{ gap: 6 }}>
              <button className="ghost row" disabled={currentSetIdx <= 0}
                onClick={() => openSong(setlistSongs[currentSetIdx - 1].id, activeSetlist.id)}>
                <Icon n="back" size={14} />Anterior
              </button>
              <button className="primary row" disabled={currentSetIdx >= setlistSongs.length - 1}
                onClick={() => openSong(setlistSongs[currentSetIdx + 1].id, activeSetlist.id)}>
                Siguiente<Icon n="next" size={14} />
              </button>
            </div>
          </div>
          <div className="chips" style={{ margin: '8px 0 0' }}>
            {setlistSongs.map((item, idx) => (
              <button key={item.id} className={'chip' + (item.id === song.id ? ' on' : '')}
                onClick={() => openSong(item.id, activeSetlist.id)}>
                {idx + 1}. {item.subcategory}: {item.title}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="tools">
        <div className="row">
          <button className="ghost row" onClick={() => go(activeSetlist ? 'sets' : 'inicio')}>
            <Icon n="back" size={16} />{activeSetlist ? 'Repertorios' : T.home}
          </button>
          <button className="ghost" data-testid="fav-toggle" aria-label="Favorita" onClick={(e) => toggleFav(e, song)}
            style={{ color: song.favorite ? 'var(--accent-primary)' : 'var(--mut)' }}><Icon n="star" fill={song.favorite ? 'currentColor' : 'none'} /></button>
          <button className="ghost" data-testid="edit-song" onClick={() => setModal({ edit: true, song })}>Editar</button>
          <button className={'ghost row' + (rd.stage ? ' primary' : '')} title="Modo Atril Completo" onClick={() => setRd({ ...rd, stage: !rd.stage })}>
            <Icon n="expand" size={16} />{rd.stage ? 'Salir de Atril' : 'Modo Atril'}
          </button>
          <span style={{ flex: 1 }} />
          <button className="ghost" data-testid="transpose-down" aria-label="Bajar medio tono" onClick={() => setRd({ ...rd, steps: ((rd.steps - 1 + 18) % 12) - 6 })}>− ½</button>
          <span className="val" data-testid="transpose-value" title="Semitonos">{rd.steps > 0 ? '+' + rd.steps : rd.steps}</span>
          <button className="ghost" data-testid="transpose-up" aria-label="Subir medio tono" onClick={() => setRd({ ...rd, steps: ((rd.steps + 1 + 18) % 12) - 6 })}>+ ½</button>
          {rd.steps !== 0 && <button className="ghost" onClick={() => setRd({ ...rd, steps: 0 })}>0</button>}
          <select data-testid="notation-select" aria-label="Notación" value={rd.mode} onChange={(e) => setRd({ ...rd, mode: e.target.value })}>
            <option value="orig">Original</option><option value="lat">DO-RE-MI</option><option value="am">C-D-E</option>
          </select>
        </div>
        <div className="row" style={{ marginTop: 8 }}>
          <button className="ghost" aria-label="Reducir letra" onClick={() => setRd({ ...rd, fs: Math.max(11, rd.fs - 2) })}>A−</button>
          <span className="val">{rd.fs}</span>
          <button className="ghost" aria-label="Aumentar letra" onClick={() => setRd({ ...rd, fs: Math.min(40, rd.fs + 2) })}>A+</button>
          <button className="ghost" onClick={fitFont}>Ajustar ancho</button>
          <span style={{ flex: 1 }} />
          <button className={(rd.auto ? 'primary' : 'ghost') + ' row'} onClick={() => setRd({ ...rd, auto: !rd.auto })}>
            <Icon n={rd.auto ? 'pause' : 'play'} size={14} />Auto-scroll</button>
          <label className="row" style={{ color: 'var(--mut)', fontSize: 13 }}>Velocidad
            <input type="range" min="1" max="8" value={rd.speed} style={{ width: 90 }} onChange={(e) => setRd({ ...rd, speed: +e.target.value })} /></label>
        </div>
      </div>
      <h1>{song.title}</h1>
      <div className="meta" style={{ marginBottom: 14 }}>
        {[song.artist, currentKeyLabel, song.bpm && song.bpm + ' BPM', song.liturgicalTime, song.subcategory].filter(Boolean).join(' · ')}
      </div>
      {song.notes && <p className="meta">{song.notes}</p>}

      {/* Reproductor de Audio del Canto */}
      <AudioPanel
        song={song}
        tick={audioTick}
        onSync={syncAudiosNow}
        meta={D.audios && D.audios[song.id]}
        toast={toast}
        onMeta={(m) => setD((d) => {
          const a = { ...(d.audios || {}) };
          if (m) a[song.id] = { ...m, updatedAt: Date.now() }; else delete a[song.id];
          return { ...d, audios: a, deleted: m ? d.deleted : { ...d.deleted, ['audio:' + song.id]: Date.now() } };
        })}
      />

      <pre className="body" ref={bodyRef} data-testid="song-body" style={{ '--fs': rd.fs + 'px' }}>
        {song.body.split('\n').map((l, i) => (
          <span key={i} className={isChordLine(l) ? 'ch' : undefined}>{isChordLine(l) ? convLine(l, rd.steps, rd.mode) : l}{'\n'}</span>
        ))}
      </pre>
    </>
  );

  const sets = (
    <>
      <div className="head">
        <h1>{T.sets}</h1>
        <span style={{ flex: 1 }} />
        <button className="primary row" onClick={() => setSetlistModal({ id: String(Date.now()), name: '', date: today(), notes: '', songIds: [] })}>
          <Icon n="plus" size={16} />{T.newSetlist}
        </button>
      </div>
      {!D.setlists.length && <p className="empty" style={{ marginTop: 20 }}>Crea un repertorio para ordenar los cantos de una celebración.</p>}
      {D.setlists.map((l) => {
        const items = l.songIds.map((id) => D.songs.find((s) => s.id === id)).filter(Boolean);
        return (
          <div key={l.id} className="setlist-box">
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
              <div>
                <h2 style={{ margin: 0 }}>{l.name}</h2>
                {(l.date || l.notes) && <div className="meta">{[l.date, l.notes].filter(Boolean).join(' · ')}</div>}
              </div>
              <div className="row">
                {items.length > 0 && (
                  <button className="primary row" onClick={() => openSong(items[0].id, l.id)}>
                    <Icon n="play" size={14} />{T.playSetlist}
                  </button>
                )}
                <button className="ghost" onClick={() => setSetlistModal(l)}>Editar lista</button>
                <button className="ghost" style={{ color: '#EF4444' }}
                  onClick={() => window.confirm(trL('¿Eliminar este repertorio?')) && setD((d) => ({ ...d, deleted: { ...d.deleted, [l.id]: Date.now() }, setlists: d.setlists.filter((x) => x.id !== l.id) }))}>
                  Eliminar
                </button>
              </div>
            </div>
            <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 10 }}>
              {items.map((s, i) => (
                <li className="row" key={s.id} data-testid="setlist-item">
                  <span className="val">{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Card s={s} onOpen={(id) => openSong(id, l.id)} onFav={toggleFav} />
                  </div>
                  <button className="ghost" data-testid="move-up" aria-label={`Subir ${s.title}`} disabled={i === 0} onClick={() => moveInList(l.id, s.id, -1)}>↑</button>
                  <button className="ghost" data-testid="move-down" aria-label={`Bajar ${s.title}`} disabled={i === items.length - 1} onClick={() => moveInList(l.id, s.id, 1)}>↓</button>
                  <button className="ghost" data-testid="remove-from-setlist" aria-label={`Quitar ${s.title}`} onClick={() => patchList(l.id, (ids) => ids.filter((x) => x !== s.id))}>✕</button>
                </li>
              ))}
            </ol>
            {!items.length && <div className="empty">Repertorio vacío. Usa "Editar lista" para elegir los cantos.</div>}
          </div>
        );
      })}
    </>
  );

  const ajustes = (
    <>
      <h1>{T.settings}</h1>
      <h2>Tema visual</h2>
      <div className="themes">
        {THEMES.map(([id, name, desc]) => (
          <button key={id} className="card" style={theme === id ? { borderColor: 'var(--accent-primary)' } : undefined}
            onClick={() => { setTheme(id); toast('Tema aplicado'); }}><b>{name}</b><div className="meta">{desc}</div></button>
        ))}
      </div>
      <h2>Nube (Firebase Realtime Database)</h2>
      <p className="meta">Enlace de tu base de datos para sincronizar entre computador, tablet y celular:</p>
      <input className="ta" data-testid="cloud-url" aria-label="URL de la nube" placeholder="https://TU-PROYECTO-default-rtdb.firebaseio.com/RUTA-SECRETA.json"
        value={cloud} onChange={(e) => setCloud(e.target.value.trim())} />
      <div className="row" style={{ marginTop: 10 }}>
        <button className="primary" data-testid="push-cloud" onClick={pushToCloud}>Subir a Firebase</button>
        <button data-testid="pull-cloud" onClick={pullFromCloud}>Descargar de Firebase</button>
      </div>
      <h2>Respaldo en archivo JSON</h2>
      <p className="meta">Exporta o restaura tus cantos y repertorios mediante un archivo JSON local.</p>
      <textarea className="ta" rows={8} data-testid="backup-text" aria-label="Respaldo JSON" placeholder="Respaldo JSON"
        style={{ font: "13px 'JetBrains Mono',monospace" }} value={backup} onChange={(e) => setBackup(e.target.value)} />
      <div className="row" style={{ marginTop: 10 }}>
        <button className="primary" data-testid="export-btn" onClick={doExport}>Exportar respaldo</button>
        <button data-testid="import-btn" onClick={() => doImport(backup)}>Importar desde el texto</button>
        <input type="file" accept=".json,application/json" data-testid="import-file" aria-label="Importar archivo JSON"
          onChange={(e) => { const file = e.target.files[0]; if (file) { const r = new FileReader(); r.onload = () => doImport(String(r.result)); r.readAsText(file); } }} />
      </div>
    </>
  );

  return (
    <>
      <style>{CSS}</style>
      <div className={'app' + (rd.stage && view === 'lector' ? ' stage' : '')}>
        {!(rd.stage && view === 'lector') && (
          <aside>
            <h1 className="brand">{T.brand}</h1>
            <p className="sub">{T.sub}</p>
            {nav('inicio', 'home', T.home)}
            {nav('sets', 'list', T.sets)}
            {nav('ajustes', 'gear', T.settings)}
            <div className="sidefil">
              <div className="sec">{T.liturgicalTimes}</div>{times.map((t) => [filBtn('time', t), t === 'OTROS' && f.time === 'OTROS' && <div key="otros-sub" className="subfil">{OTROS_CATS.map((c) => filBtn('moment', c))}</div>])}
              <div className="sec">{T.massMoments}</div>{moments.map((t) => filBtn('moment', t))}
            </div>
            <div className="sync">
              <span className="dot" style={sync === 'err' ? { background: '#EF4444', animation: 'none' } : undefined} />
              <span data-testid="sync-status">{SYNC_TXT[sync]}</span>
            </div>
          </aside>
        )}
        <main ref={main}>
          <svg className="mark" viewBox="0 0 100 200" fill="currentColor" aria-hidden="true">
            <path d="M52 8c-14 14-18 34-12 54 4 12 12 22 20 32 12 14 14 30 4 40-10 9-26 6-30-6-3-9 2-18 11-20 7-1 12 4 11 10-1 4-5 6-8 4 2 6 12 4 14-4 2-9-5-16-14-14-14 3-20 18-14 31 7 14 26 18 40 8 16-12 14-36 2-50-10-12-18-22-18-36 0-12 6-22 12-30 4-6 3-12-2-17-4-4-9-4-14-2z" />
          </svg>
          {view === 'lector' ? lector : view === 'sets' ? sets : view === 'ajustes' ? ajustes : inicio}
          {view !== 'lector' && last && (
            <div className="cont">
              <div style={{ flex: 1, minWidth: 0 }}><small>{T.continueWhere}</small><b>{last.title}</b></div>
              <button className="primary" onClick={() => openSong(last.id)}>{T.open}</button>
            </div>
          )}
          {view !== 'lector' && (
            <button className="primary fab" data-testid="fab-new" aria-label="Nuevo canto" onClick={() => setModal({ edit: false, song: normSong({ id: String(Date.now()) }) })}>
              <Icon n="plus" size={24} />
            </button>
          )}
        </main>

        {!(rd.stage && view === 'lector') && (
          <nav className="mobile-tabbar" aria-label="Navegación móvil">
            {nav('inicio', 'home', T.home)}
            {nav('sets', 'list', T.sets)}
            {nav('ajustes', 'gear', T.settings)}
          </nav>
        )}
      </div>

      {modal && <SongEditorDrawer key={modal.song.id} init={modal.song} edit={modal.edit} onSave={saveSong} onClose={() => setModal(null)} onDelete={delSong} onToast={toast} />}
      {setlistModal && <SetlistEditorDrawer init={setlistModal} songs={D.songs} onSave={saveSetlist} onClose={() => setSetlistModal(null)} />}
      <div id="toasts" aria-live="polite">{toasts.map((x) => <div className="toast" key={x.id}>{x.t}</div>)}</div>
    </>
  );
}

/* ============ Estilos ============ */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;700&family=JetBrains+Mono:wght@400;600&display=swap');
:root{--bg-app:#0C0F07;--bg-panel:#161D0D;--bd:rgba(200,220,150,.09);--bd2:rgba(200,220,150,.18);--tx:#EEF1DE;--mut:#96A27A;--accent-primary:#8FA83A;--accent-2:#C4C95A;--accent-3:#5A7320;--accent-4:#C9A24A;--ink:#10140A;--chord:#D4DE72;--ok:#7CC443;--g1:rgba(120,150,45,.28);--g2:rgba(80,105,30,.28);--r:20px;--ri:12px;--ease:cubic-bezier(.22,1,.36,1);color-scheme:dark}
:root[data-theme=escenario]{--bg-app:#06182B;--bg-panel:#0C2A47;--tx:#EAF7FF;--mut:#8FB4CF;--accent-primary:#22D3EE;--accent-2:#A3E635;--accent-3:#3B82F6;--accent-4:#F472B6;--ink:#04121F;--chord:#FDE047;--g1:rgba(34,211,238,.25);--g2:rgba(163,230,53,.18)}
:root[data-theme=misal]{--bg-app:#FFF4E6;--bg-panel:#FFFFFF;--bd:rgba(80,30,60,.12);--bd2:rgba(80,30,60,.2);--tx:#2B1238;--mut:#7B5C86;--accent-primary:#D6246E;--accent-2:#E8590C;--accent-3:#7C3AED;--accent-4:#0F766E;--ink:#fff;--chord:#C2185B;--ok:#0F9F6E;--g1:rgba(255,138,0,.22);--g2:rgba(214,36,110,.15);color-scheme:light}
:root[data-theme=estudio]{--bg-app:#EEF2FF;--bg-panel:#fff;--bd:rgba(30,27,75,.1);--bd2:rgba(30,27,75,.18);--tx:#1E1B4B;--mut:#6366A0;--accent-primary:#4F46E5;--accent-2:#0284C7;--accent-3:#DB2777;--accent-4:#059669;--ink:#fff;--chord:#4F46E5;--ok:#059669;--g1:rgba(79,70,229,.18);--g2:rgba(2,132,199,.15);color-scheme:light}
*,*::before,*::after{box-sizing:border-box}
html,body,#root{height:100%;margin:0}
body{background:var(--bg-app);color:var(--tx);font:15px/1.5 'DM Sans',Inter,system-ui,sans-serif;font-variant-numeric:tabular-nums;overflow:hidden}
button,input,select,textarea{font:inherit;color:inherit}
button{cursor:pointer;border:1px solid var(--bd2);background:transparent;border-radius:var(--ri);padding:8px 14px;transition:transform 150ms var(--ease),background 150ms var(--ease)}
button:active{transform:scale(.97)}
button:disabled{opacity:.35;cursor:default}
button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--accent-primary);outline-offset:2px}
.primary{background:var(--accent-primary);color:var(--ink);border-color:transparent;font-weight:600}
.ghost:hover{background:var(--bd)}
.app{display:grid;grid-template-columns:260px 1fr;height:100%}
.app.stage{grid-template-columns:1fr}
aside{background:var(--bg-panel);border-right:1px solid var(--bd);padding:22px 16px;display:flex;flex-direction:column;gap:6px;overflow-y:auto}
.brand{font:700 24px/1.1 'Bricolage Grotesque','DM Sans',sans-serif;margin:0}
.sub{color:var(--mut);font-size:13px;margin:2px 0 18px}
.nav{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:0;padding:10px 12px}
.nav.on{background:var(--accent-primary);color:var(--ink);font-weight:600}
.sec{color:var(--mut);font-size:12px;margin:18px 12px 4px;letter-spacing:.04em}
.fil{display:flex;justify-content:space-between;width:100%;border:0;text-align:left;padding:7px 12px;color:var(--mut)}
.fil.on{color:var(--tx);background:var(--bd)}
.sync{margin-top:auto;padding:12px;font-size:13px;color:var(--mut);display:flex;align-items:center;gap:8px}
.dot{width:8px;height:8px;border-radius:50%;background:var(--ok);animation:pulse 2s infinite}
@keyframes pulse{50%{opacity:.35}}
main{position:relative;overflow-y:auto;padding:26px clamp(16px,4vw,40px) 140px}
.mark{position:fixed;right:-4%;top:12%;width:min(60vw,420px);height:min(70vh,520px);opacity:.03;pointer-events:none;color:var(--tx);z-index:0}
h1,h2{font-family:'Bricolage Grotesque','DM Sans',sans-serif;font-weight:700;margin:0}
h1{font-size:32px}h2{font-size:22px;margin:30px 0 12px}
.head{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.badge{font-size:12px;color:var(--ok);border:1px solid color-mix(in srgb,var(--ok) 40%,transparent);border-radius:99px;padding:2px 10px}
.season-banner{display:flex;align-items:center;gap:12px;background:var(--bg-panel);border:1px solid var(--bd2);border-radius:var(--r);padding:12px 16px;margin-top:16px}
.season-dot{width:12px;height:12px;border-radius:50%;flex-shrink:0}
.search{display:flex;gap:10px;margin:16px 0 6px}
.search input{flex:1;background:var(--bg-panel);border:1px solid var(--bd2);border-radius:var(--ri);padding:11px 14px}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
.chip{border-radius:99px;padding:4px 12px;font-size:13px}
.chip.on{background:var(--accent-primary);color:var(--ink);border-color:transparent;font-weight:600}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.card{background:var(--bg-panel);border:1px solid var(--bd);border-radius:var(--r);padding:16px;text-align:left;display:block;width:100%;cursor:pointer}
.card:hover{border-color:var(--bd2)}
.card-title{border:0;padding:0;background:none;text-align:left;flex:1}.card-title:active{transform:none}
.card b{font:700 17px/1.25 'Bricolage Grotesque','DM Sans',sans-serif;display:block}
.meta{color:var(--mut);font-size:13px;margin-top:6px}
.tag{display:inline-block;border:1px solid var(--bd2);border-radius:99px;padding:0 8px;font-size:12px;margin:8px 6px 0 0;color:var(--mut)}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.fab{position:fixed;right:24px;bottom:24px;width:56px;height:56px;border-radius:50%;padding:0;display:grid;place-items:center;z-index:20;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.cont{position:fixed;left:284px;right:96px;bottom:20px;max-width:460px;background:var(--bg-panel);border:1px solid var(--bd2);border-radius:var(--r);padding:10px 12px 10px 16px;display:flex;align-items:center;gap:12px;z-index:15}
.cont small{display:block;color:var(--mut);font-size:11px;letter-spacing:.06em}
.cont b{font-family:'Bricolage Grotesque','DM Sans',sans-serif}
.setlist-box{background:var(--bg-panel);border:1px solid var(--bd);border-radius:var(--r);padding:18px;margin-top:18px}
.setlist-player-bar{background:var(--bg-panel);border:1px solid var(--bd2);border-radius:var(--r);padding:12px 16px;margin-bottom:14px}
.audio-box{background:var(--bg-panel);border:1px solid var(--bd2);border-radius:var(--r);padding:12px 16px;margin-bottom:18px}
.pdf-bar{display:flex;align-items:center;gap:10px;background:var(--bg-app);border:1px dashed var(--bd2);border-radius:var(--ri);padding:10px 12px;margin:12px 0}
.tools{position:sticky;top:-26px;z-index:5;background:var(--bg-app);padding:10px 0;border-bottom:1px solid var(--bd);margin-bottom:14px}
.val{min-width:34px;text-align:center;font-weight:600}
pre.body{font:400 var(--fs,16px)/1.65 'JetBrains Mono',ui-monospace,monospace;white-space:pre;overflow-x:auto;margin:0}
.ch{color:var(--chord);font-weight:600}
.drawer-backdrop{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;justify-content:flex-end;z-index:40;animation:fade 180ms var(--ease)}
@keyframes fade{from{opacity:0}}
.drawer{background:var(--bg-panel);border-left:1px solid var(--bd2);padding:24px;width:min(560px,100%);height:100%;overflow-y:auto;animation:slideIn 240ms var(--ease)}
@keyframes slideIn{from{transform:translateX(100%)}}
.drawer label{display:block;font-size:13px;color:var(--mut);margin:10px 0 4px}
.drawer input,.drawer select,.drawer textarea,.ta{width:100%;background:var(--bg-app);border:1px solid var(--bd2);border-radius:var(--ri);padding:9px 12px}
.drawer textarea{font-family:'JetBrains Mono',monospace;font-size:13px;min-height:200px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
#toasts{position:fixed;right:20px;bottom:96px;display:flex;flex-direction:column;gap:8px;z-index:60}
.toast{background:var(--bg-panel);border:1px solid var(--bd2);border-radius:var(--ri);padding:10px 14px;animation:fade 200ms var(--ease)}
.themes{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px}
.empty{color:var(--mut);padding:18px;border:1px dashed var(--bd2);border-radius:var(--r)}
.mobile-tabbar{display:none}
@media(max-width:1024px){.app{grid-template-columns:220px 1fr}.cont{left:244px}}
@media(max-width:700px){
  .app{grid-template-columns:1fr;grid-template-rows:1fr auto}
  aside{display:none}
  main{padding-bottom:160px}
  .mobile-tabbar{display:flex;justify-content:space-around;background:var(--bg-panel);border-top:1px solid var(--bd2);padding:6px 8px;z-index:25}
  .mobile-tabbar .nav{justify-content:center;flex-direction:column;gap:4px;font-size:12px;padding:8px;border-radius:var(--ri)}
  .cont{left:12px;right:84px;bottom:76px}
  .fab{bottom:76px;right:16px}
  .two{grid-template-columns:1fr}
}
body{background:radial-gradient(900px 520px at 6% -6%,var(--g1),transparent 60%),radial-gradient(820px 620px at 100% 100%,var(--g2),transparent 55%),var(--bg-app);background-attachment:fixed}
aside{background:linear-gradient(180deg,var(--bg-panel),color-mix(in srgb,var(--bg-panel) 72%,var(--accent-3) 28%))}
.brand{font-size:30px;font-weight:800;letter-spacing:-.02em;background:linear-gradient(90deg,var(--accent-primary),var(--accent-2));-webkit-background-clip:text;background-clip:text;color:transparent}
h1{font-weight:800;letter-spacing:-.02em;font-size:36px}
h2{display:flex;align-items:center;gap:10px;font-weight:800}
h2::before{content:'';width:10px;height:26px;border-radius:6px;flex-shrink:0;background:linear-gradient(var(--accent-primary),var(--accent-2))}
.drawer h2::before{display:none}
.primary,.nav.on{background:linear-gradient(135deg,var(--accent-primary),var(--accent-2));color:var(--ink);font-weight:700;border-color:transparent}
.primary{box-shadow:0 6px 18px color-mix(in srgb,var(--accent-primary) 38%,transparent)}
.nav,.fil{border-radius:999px}
.fil.on{background:color-mix(in srgb,var(--accent-primary) 24%,transparent)}
.card{background:linear-gradient(160deg,var(--bg-panel),color-mix(in srgb,var(--bg-panel) 84%,var(--accent-3) 16%));border-color:var(--bd2);position:relative;overflow:hidden;padding-left:22px;transition:transform 180ms var(--ease),box-shadow 180ms var(--ease)}
.card::before{content:'';position:absolute;left:0;top:0;bottom:0;width:7px;background:linear-gradient(180deg,var(--accent-primary),var(--accent-2))}
.card:hover{transform:translateY(-4px) rotate(-.4deg);box-shadow:0 14px 30px rgba(0,0,0,.25);border-color:var(--accent-primary)}
.tag{border:0;font-weight:700;color:var(--ink)}
.tag:nth-of-type(1){background:var(--accent-2)}.tag:nth-of-type(2){background:var(--accent-3);color:#fff}.tag:nth-of-type(3){background:var(--accent-4)}.tag:nth-of-type(4){background:var(--accent-primary)}
.season-banner{border:0;background:linear-gradient(120deg,color-mix(in srgb,var(--accent-3) 38%,var(--bg-panel)),color-mix(in srgb,var(--accent-primary) 38%,var(--bg-panel)))}
.season-dot{width:16px;height:16px;box-shadow:0 0 14px currentColor}
.chip{border-width:2px;font-weight:600}
.chip.on{background:linear-gradient(135deg,var(--accent-primary),var(--accent-2))}
.fab{background:linear-gradient(135deg,var(--accent-primary),var(--accent-2));box-shadow:0 10px 30px color-mix(in srgb,var(--accent-primary) 50%,transparent);transition:transform 220ms var(--ease)}
.fab:hover{transform:scale(1.1) rotate(90deg)}
.cont{border:0;background:linear-gradient(120deg,var(--bg-panel),color-mix(in srgb,var(--bg-panel) 70%,var(--accent-3) 30%));box-shadow:0 8px 24px rgba(0,0,0,.25)}
.drawer{border-left:4px solid var(--accent-primary)}
.toast{border-left:5px solid var(--accent-2)}
.badge,.ch{font-weight:700}
[data-t=ORDINARIO]{--tc:#34B35F;--tt:#06210F}
[data-t=ADVIENTO]{--tc:#A78BFA;--tt:#1E1038}
[data-t=NAVIDAD]{--tc:#E9B949;--tt:#2A1B00}
[data-t=CUARESMA]{--tc:#7E22CE;--tt:#fff}
[data-t=PASCUA]{--tc:#F3EFE3;--tt:#2A1B00}
.fil[data-t]{border-left:6px solid var(--tc);border-radius:12px;color:var(--tx)}
.fil[data-t].on{background:var(--tc);color:var(--tt);font-weight:700}
.chip[data-t]{border-color:var(--tc)}
.chip[data-t].on{background:var(--tc);color:var(--tt);border-color:var(--tc)}
.tag[data-t]{background:var(--tc);color:var(--tt)}
.season-banner[data-t]{background:linear-gradient(120deg,color-mix(in srgb,var(--tc) 42%,var(--bg-panel)),var(--bg-panel))}
.season-dot{box-shadow:0 0 14px var(--tc,currentColor)}
.brand{filter:drop-shadow(0 0 12px color-mix(in srgb,var(--accent-primary) 55%,transparent))}
.card{box-shadow:0 0 22px -8px color-mix(in srgb,var(--accent-primary) 45%,transparent)}
.card:hover{box-shadow:0 0 30px -4px color-mix(in srgb,var(--accent-primary) 55%,transparent)}
.card{background:linear-gradient(165deg,color-mix(in srgb,var(--bg-panel) 90%,#fff 10%),var(--bg-panel) 55%,color-mix(in srgb,var(--bg-panel) 86%,#000 14%));box-shadow:inset 0 1px 0 rgba(255,255,255,.14),inset 0 -2px 0 rgba(0,0,0,.28),0 2px 0 rgba(0,0,0,.25),0 10px 22px -8px rgba(0,0,0,.55),0 0 18px -8px color-mix(in srgb,var(--accent-primary) 35%,transparent)}
.card:hover{transform:translateY(-3px);box-shadow:inset 0 1px 0 rgba(255,255,255,.2),inset 0 -2px 0 rgba(0,0,0,.28),0 2px 0 rgba(0,0,0,.25),0 18px 30px -10px rgba(0,0,0,.6),0 0 26px -6px color-mix(in srgb,var(--accent-primary) 50%,transparent)}
.card:active{transform:translateY(0)}
.card[data-t]::before{background:linear-gradient(180deg,var(--tc),color-mix(in srgb,var(--tc) 55%,#000))}
.card::before{box-shadow:2px 0 8px color-mix(in srgb,var(--tc,var(--accent-primary)) 50%,transparent)}
.card .ghost{box-shadow:none}
.primary{box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -2px 0 rgba(0,0,0,.18),0 3px 0 color-mix(in srgb,var(--accent-primary) 55%,#000),0 10px 18px -6px color-mix(in srgb,var(--accent-primary) 55%,transparent)}
.primary:active{transform:translateY(2px);box-shadow:inset 0 1px 0 rgba(255,255,255,.4),0 1px 0 color-mix(in srgb,var(--accent-primary) 55%,#000)}
.ghost{box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 2px 0 rgba(0,0,0,.22)}
.ghost:active{box-shadow:none}
.fil[data-t],.chip{box-shadow:inset 0 1px 0 rgba(255,255,255,.12),0 2px 0 rgba(0,0,0,.2)}
.fil[data-t].on,.chip.on{box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 2px 0 color-mix(in srgb,var(--tc,var(--accent-primary)) 50%,#000)}
.card,.primary,.chip,.fil,.nav{--rx:0deg;--ry:0deg;--sc:1;--ty:0px;--tf:perspective(800px) translateY(var(--ty)) rotateX(var(--rx)) rotateY(var(--ry)) scale(var(--sc))}
.card,.card:hover,.card:active,.card:focus-within,
.primary:not(.fab),.primary:not(.fab):hover,.primary:not(.fab):active,.primary:not(.fab):focus-visible,
.chip,.chip:hover,.chip:active,.chip:focus-visible,.fil,.fil:hover,.fil:active,.fil:focus-visible,
.nav,.nav:hover,.nav:active,.nav:focus-visible{transform:var(--tf);transition:transform 340ms cubic-bezier(.2,.9,.25,1.12),box-shadow 320ms var(--ease),background 200ms,filter 200ms;will-change:transform}
.primary:not(.fab),.chip,.fil,.nav{position:relative}
.card:hover,.card:focus-within{--sc:1.035;--ty:-5px}
.primary:not(.fab):hover,.primary:not(.fab):focus-visible,.chip:hover,.chip:focus-visible,.fil:hover,.fil:focus-visible,.nav:hover,.nav:focus-visible{--sc:1.06;--ty:-2px;filter:brightness(1.07)}
.card:active,.primary:not(.fab):active,.chip:active,.fil:active,.nav:active{--sc:.97;--ty:0px;transition-duration:120ms}
.chip:hover,.fil:hover,.nav:hover{box-shadow:0 10px 20px -8px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.2)}
.card::after,.primary:not(.fab)::after,.chip::after,.fil::after,.nav::after{content:'';position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;background:radial-gradient(240px circle at var(--mx,50%) var(--my,0%),rgba(255,255,255,.2),transparent 62%);transition:opacity 260ms}
.card:hover::after,.card:focus-within::after,.primary:not(.fab):hover::after,.chip:hover::after,.fil:hover::after,.nav:hover::after{opacity:1}
.brand{filter:drop-shadow(0 0 8px color-mix(in srgb,var(--accent-primary) 28%,transparent))}
.welcome{display:grid;gap:16px;justify-items:center;text-align:center;padding:48px 12px}
.welcome-t{font:800 26px 'Bricolage Grotesque','DM Sans',sans-serif}
.chip.big{padding:12px 24px;font-size:16px;border-radius:16px}
.quick .chip{display:inline-flex;align-items:center;gap:6px}
[data-t=OTROS]{--tc:#4FB3BF;--tt:#04252B}
.subfil{margin:2px 0 6px 14px;display:grid;gap:2px}
.drawer-backdrop.wide{left:260px}
.drawer.wide{width:100%;max-width:none;padding:28px clamp(18px,4vw,56px)}
.drawer.wide textarea{min-height:52vh}
@media(min-width:1025px){.drawer.wide .two{grid-template-columns:repeat(4,1fr)}}
@media(max-width:1024px){.drawer-backdrop.wide{left:220px}}
@media(max-width:700px){.drawer-backdrop.wide{left:0}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;