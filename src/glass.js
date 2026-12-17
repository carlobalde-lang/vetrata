// Vetrata — generatore di vetrate (Voronoi + piombi) e atlante di 3 pannelli
export const PW = 384, PH = 768, KX = 384 / 3.4, KY = 768 / 7; // unita' legacy per metro di finestra
export const PALETTE = [
  ['Red', '#c8191f'], ['Orange', '#e8661a'], ['Amber', '#f2a620'], ['Yellow', '#f3d535'],
  ['Green', '#2f9e44'], ['Teal', '#12a594'], ['Sky blue', '#3aa0e0'], ['Blue', '#1c3fae'],
  ['Indigo', '#4a2fa8'], ['Violet', '#8a2bb0'], ['Magenta', '#c2307d'], ['Pink', '#ec7fa0'],
  ['Clear', '#f4ecd8'], ['Smoke', '#7a6450'], ['Black', '#050505']
];
export const BLACK = 14; // vetro opaco: non lascia passare luce (serve per le zone al buio)
export const PAL_RGB = PALETTE.map(p => [1, 3, 5].map(i => parseInt(p[1].slice(i, i + 2), 16)));
export const MASKS = ['arch', 'rose', 'rect'];

function rnd(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function hash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v;
}

export function newDesign(mask) { return { seeds: [], shapes: [], lead: 0.5, mask: mask || 'arch' }; }

// ---- preset ----
export function preset(name, seedN) {
  const r = rnd(seedN || (Math.random() * 1e9) | 0), d = newDesign('arch'), S = d.seeds;
  const pick = (pool) => pool[(r() * pool.length) | 0];
  const warm = [0, 1, 2, 3, 10, 11], cool = [4, 5, 6, 7, 8, 9], all = PALETTE.map((_, i) => i).filter(i => i !== BLACK);
  if (name === 'rose') {
    d.mask = 'rose';
    S.push({ x: .5, y: .5, c: 3 });
    for (let ring = 1; ring <= 3; ring++) {
      const n = ring === 1 ? 6 : ring === 2 ? 12 : 18, rad = ring * 0.14;
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2 + (ring % 2) * Math.PI / n;
        S.push({ x: .5 + Math.cos(a) * rad * 1.0, y: .5 + Math.sin(a) * rad * 0.5, c: ring === 1 ? pick([0, 1, 2]) : ring === 2 ? pick([6, 7, 8]) : pick([0, 9, 10, 4]) });
      }
    }
    S.forEach(s => { s.y = .5 + (s.y - .5) * 1.0; });
    d.lead = 0.6;
  } else if (name === 'shards') {
    for (let i = 0; i < 26; i++) S.push({ x: r(), y: r(), c: pick(all.filter(k => k !== 12)) });
    d.lead = 0.45;
  } else if (name === 'mosaic') {
    const nx = 5, ny = 11;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const x = (i + .5 + (j % 2 ? .5 : 0)) / (nx + .5) + (r() - .5) * .02, y = (j + .5) / ny + (r() - .5) * .02;
      const t = j / ny; S.push({ x: Math.min(.98, x), y, c: t < .33 ? pick([6, 7, 8]) : t < .66 ? pick([9, 10, 0]) : pick([1, 2, 3, 4]) });
    }
    d.lead = 0.4;
  } else if (name === 'floral') {
    for (let k = 0; k < 3; k++) {
      const cx = .5 + (k - 1) * .0, cy = .22 + k * .28;
      S.push({ x: cx, y: cy, c: pick([2, 3]) });
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; S.push({ x: cx + Math.cos(a) * .2, y: cy + Math.sin(a) * .1, c: pick([0, 10, 11]) }); }
    }
    for (let i = 0; i < 14; i++) S.push({ x: r(), y: r(), c: pick([4, 5, 7]) });
    d.lead = 0.55;
  } else { // random
    const n = 14 + ((r() * 22) | 0), pool = r() < .5 ? all.filter(k => k !== 12) : (r() < .5 ? warm : cool).concat([pick(all)]);
    for (let i = 0; i < n; i++) S.push({ x: r(), y: r(), c: pick(pool) });
    d.mask = pick(['arch', 'arch', 'rose', 'rect']); d.lead = .35 + r() * .5;
  }
  S.forEach(s => { s.x = Math.min(.99, Math.max(.01, s.x)); s.y = Math.min(.99, Math.max(.01, s.y)); });
  return d;
}

// distanza con segno dalla maschera (px, negativo = dentro)
function maskSDF(mask, x, y, PW, PH) {
  const m = 14;
  if (mask === 'rect') return Math.max(m - x, x - (PW - m), m - y, y - (PH - m));
  if (mask === 'rose') { const R = Math.min(PW, PH) / 2 - m; return Math.hypot(x - PW / 2, y - PH / 2) - R; }
  const rx = PW / 2 - m, ry = Math.min(rx, (PH - 2 * m) / 2), cy0 = m + ry; // arco: semicerchio, o semiellisse se la finestra e' bassa
  if (y < cy0) { const e = Math.hypot((x - PW / 2) / rx, (y - cy0) / ry); return (e - 1) * Math.min(rx, ry); }
  return Math.max(m - x, x - (PW - m), y - (PH - m));
}

// Render del pannello a scala (1 = 384x768). Restituisce ImageData; alpha=255 vetro/piombo, 0 pietra (rgb=0)
export function renderPanel(design, scale, dim) { // dim = {lw, lh, ps}: dimensioni in unita' 'legacy' e densita' di pixel (default 384x768)
  const LW = dim ? dim.lw : PW, LH = dim ? dim.lh : PH; scale = (scale || 1) * (dim ? dim.ps : 1);
  const W = Math.round(LW * scale), H = Math.round(LH * scale), img = new ImageData(W, H), px = img.data;
  const S = design.seeds, n = S.length, sx = new Float32Array(n), sy = new Float32Array(n), sc = new Uint8Array(n);
  for (let i = 0; i < n; i++) { sx[i] = S[i].x * LW; sy[i] = S[i].y * LH; sc[i] = S[i].c; }
  const shapes = design.shapes || [], inv = 1 / scale;
  // mappa delle forme a mano libera: scanline even-odd, la piu' recente copre le precedenti (-1 = nessuna)
  let sid = null;
  if (shapes.length) {
    sid = new Int16Array(W * H).fill(-1);
    shapes.forEach((sh, k) => {
      const P = sh.pts, m = P.length; if (m < 3) return;
      let y0 = 1e9, y1 = -1e9; P.forEach(p => { y0 = Math.min(y0, p[1] * LH); y1 = Math.max(y1, p[1] * LH); });
      const j0 = Math.max(0, Math.floor(y0 * scale - 0.5)), j1 = Math.min(H - 1, Math.ceil(y1 * scale - 0.5));
      for (let j = j0; j <= j1; j++) {
        const y = (j + .5) * inv / LH, xs = [];
        for (let a = 0, b = m - 1; a < m; b = a++) { const pa = P[a], pb = P[b]; if ((pa[1] > y) !== (pb[1] > y)) xs.push(pa[0] + (y - pa[1]) / (pb[1] - pa[1]) * (pb[0] - pa[0])); }
        xs.sort((p, q) => p - q);
        for (let q = 0; q + 1 < xs.length; q += 2) { const i0 = Math.max(0, Math.ceil(xs[q] * LW * scale - 0.5)), i1 = Math.min(W - 1, Math.floor(xs[q + 1] * LW * scale - 0.5)); for (let i = i0; i <= i1; i++) sid[j * W + i] = k; }
      }
    });
  }
  const leadW = (design.lead * 7 + 1.2), rl = Math.max(1, Math.round(leadW * 0.5 * scale));
  const cell = new Int32Array(W * H); // id cella: forma k -> k, seme k -> 1000+k (serve per i piombi tra forme)
  const gapA = sid ? new Float32Array(W * H) : null;
  for (let j = 0; j < H; j++) {
    const y = (j + .5) * inv;
    for (let i = 0; i < W; i++) {
      const x = (i + .5) * inv, o = (j * W + i) * 4, ix = j * W + i;
      const sd = maskSDF(design.mask, x, y, LW, LH);
      if (sd > 0) { px[o] = px[o + 1] = px[o + 2] = 0; px[o + 3] = 0; cell[ix] = -2; continue; }
      const f = sid ? sid[ix] : -1;
      if (f >= 0) {
        cell[ix] = f; const c = PAL_RGB[shapes[f].c];
        let sh = 1.04 + 0.1 * vnoise(x * 0.03 + f * 5.1, y * 0.03 + f * 2.3);
        sh *= 0.84 + 0.3 * vnoise(x * 0.045 + f * 7.3, y * 0.045 + f * 3.1); sh *= 0.9 + 0.1 * Math.min(1, -sd / 8);
        px[o] = Math.min(255, c[0] * sh); px[o + 1] = Math.min(255, c[1] * sh); px[o + 2] = Math.min(255, c[2] * sh); px[o + 3] = 255; gapA[ix] = 1e3; continue;
      }
      if (n === 0) { px[o] = px[o + 1] = px[o + 2] = 0; px[o + 3] = shapes.length ? 0 : 0; cell[ix] = -2; continue; }
      let d1 = 1e9, d2 = 1e9, k1 = 0;
      for (let k = 0; k < n; k++) {
        const dx = x - sx[k], dy = y - sy[k], d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; d1 = d; k1 = k; } else if (d < d2) d2 = d;
      }
      d1 = Math.sqrt(d1); d2 = Math.sqrt(d2);
      const gap = (d2 - d1) * 0.5; cell[ix] = 1000 + k1; if (gapA) gapA[ix] = gap;
      if (gap < leadW * 0.5 || -sd < leadW * 0.8) { px[o] = 22; px[o + 1] = 20; px[o + 2] = 22; px[o + 3] = 255; continue; }
      const c = PAL_RGB[sc[k1]];
      const q = d1 / Math.max(d2, 1e-3);
      let sh = 1.08 - 0.30 * q * q;
      sh *= 0.86 + 0.28 * vnoise(x * 0.045 + k1 * 7.3, y * 0.045 + k1 * 3.1);
      sh *= 0.9 + 0.1 * Math.min(1, gap / 6) * Math.min(1, -sd / 8);
      px[o] = Math.min(255, c[0] * sh); px[o + 1] = Math.min(255, c[1] * sh); px[o + 2] = Math.min(255, c[2] * sh); px[o + 3] = 255;
    }
  }
  if (sid) { // piombo lungo il contorno delle forme (cella diversa a distanza rl) e lungo il bordo della maschera
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const ix = j * W + i, c0 = cell[ix]; if (c0 === -2) continue;
      if (sid[ix] < 0 && c0 >= 1000) continue; // le celle Voronoi hanno gia' i propri piombi, qui solo il confine con le forme
      let edge = false;
      for (let dj = -rl; dj <= rl && !edge; dj += rl) for (let di = -rl; di <= rl; di += rl) {
        if (!di && !dj) continue; const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= W || jj >= H) { edge = true; break; }
        const c1 = cell[jj * W + ii]; if (c1 !== c0 && !(c1 >= 1000 && c0 >= 1000)) { edge = true; break; }
      }
      if (edge) { const o = ix * 4; px[o] = 22; px[o + 1] = 20; px[o + 2] = 22; px[o + 3] = 255; }
    }
    // celle Voronoi vicine a una forma: piombo anche sul lato esterno
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const ix = j * W + i; if (cell[ix] < 1000) continue; let near = false;
      for (let dj = -rl; dj <= rl && !near; dj += rl) for (let di = -rl; di <= rl; di += rl) { const ii = i + di, jj = j + dj; if (ii >= 0 && jj >= 0 && ii < W && jj < H && sid[jj * W + ii] >= 0) { near = true; break; } }
      if (near) { const o = ix * 4; px[o] = 22; px[o + 1] = 20; px[o + 2] = 22; px[o + 3] = 255; }
    }
  }
  // senza semi, l'area non coperta da forme e' pietra (alpha 0); il bordo della maschera resta piombo attorno alle forme
  return img;
}

// forma piu' vicina/contenente il punto (x,y normalizzati), per ricolorare o cancellare (piu' recente prima)
export function shapeAt(design, x, y) {
  const S = design.shapes || [];
  for (let k = S.length - 1; k >= 0; k--) { const P = S[k].pts; let ins = false; for (let a = 0, b = P.length - 1; a < P.length; b = a++) { if ((P[a][1] > y) !== (P[b][1] > y) && x < (P[b][0] - P[a][0]) * (y - P[a][1]) / (P[b][1] - P[a][1]) + P[a][0]) ins = !ins; } if (ins) return k; }
  return -1;
}
// semplifica (Douglas-Peucker) e arrotonda (Chaikin) un tracciato chiuso in coordinate normalizzate
export function cleanShape(raw) {
  const pts = raw.map(p => [p[0] * PW, p[1] * PH]); if (pts.length < 3) return null;
  const dp = (P, e) => { if (P.length < 3) return P; const a = P[0], b = P[P.length - 1]; let md = 0, mi = 0; const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1; for (let i = 1; i < P.length - 1; i++) { const d = Math.abs((P[i][0] - a[0]) * dy - (P[i][1] - a[1]) * dx) / L; if (d > md) { md = d; mi = i; } } if (md < e) return [a, b]; return dp(P.slice(0, mi + 1), e).slice(0, -1).concat(dp(P.slice(mi), e)); };
  let fi = 0, fd = 0; pts.forEach((p, i) => { const d = Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]); if (d > fd) { fd = d; fi = i; } }); if (fd < 8) return null; // chiuso: si divide nel punto piu' lontano dalla partenza
  const h1 = dp(pts.slice(0, fi + 1), 2.2), h2 = dp(pts.slice(fi).concat([pts[0]]), 2.2); let P = h1.slice(0, -1).concat(h2.slice(0, -1)); if (P.length < 3) return null;
  for (let it = 0; it < 2; it++) { const Q = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; Q.push([a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]); } P = Q; }
  let ar = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; ar += a[0] * b[1] - b[0] * a[1]; } if (Math.abs(ar) / 2 < 120) return null; // troppo piccola
  return P.map(p => [Math.min(.999, Math.max(.001, p[0] / PW)), Math.min(.999, Math.max(.001, p[1] / PH))]);
}

export function nearestSeed(design, x, y, W0 = PW, H0 = PH) {
  let b = -1, bd = 1e9;
  design.seeds.forEach((s, i) => { const d = (s.x - x) * (s.x - x) * (W0 * W0) + (s.y - y) * (s.y - y) * (H0 * H0); if (d < bd) { bd = d; b = i; } });
  return { i: b, d: Math.sqrt(bd) };
}

// ---- immagine -> vetrata ----
// Semplifica una foto in pezzi di vetro: i semi Voronoi si addensano dove l'immagine ha dettagli (bordi), restano radi nelle zone piatte,
// e ogni pezzo prende il colore di vetro della palette piu' vicino al colore medio della sua cella.
function rgb2lab(r, g, b) {
  const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const R = f(r), G = f(g), B = f(b), g3 = (t) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const X = g3((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047), Y = g3(R * 0.2126 + G * 0.7152 + B * 0.0722), Z = g3((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}
const PAL_LAB = PAL_RGB.map(c => rgb2lab(c[0], c[1], c[2]));
function palIndex(L, a, b) {
  let best = 0, bd = 1e9;
  for (let k = 0; k < PAL_LAB.length; k++) { if (k === BLACK) continue; const p = PAL_LAB[k], dl = L - p[0], da = a - p[1], db = b - p[2], d = dl * dl * 0.5 + da * da + db * db; if (d < bd) { bd = d; best = k; } }
  return best;
}

// src: ImageBitmap / canvas / img; lw, lh: proporzioni della finestra; opt: {pieces, mask, lead, seed}
export function imageToDesign(src, lw, lh, opt) {
  opt = opt || {};
  const N = Math.max(6, Math.min(160, opt.pieces | 0 || 60)), mask = opt.mask || 'arch', rr = rnd(opt.seed || 7);
  const sc = 128 / Math.max(lw, lh), gw = Math.max(8, Math.round(lw * sc)), gh = Math.max(8, Math.round(lh * sc)), P = gw * gh;
  // ritaglio "cover" centrato, ridotto sulla griglia di lavoro
  const cv = document.createElement('canvas'); cv.width = gw; cv.height = gh; const cx = cv.getContext('2d', { willReadFrequently: true });
  const k = Math.max(gw / src.width, gh / src.height), dw = src.width * k, dh = src.height * k;
  cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'; cx.fillStyle = '#fff'; cx.fillRect(0, 0, gw, gh);
  cx.drawImage(src, (gw - dw) * (opt.fx == null ? .5 : opt.fx), (gh - dh) * (opt.fy == null ? .5 : opt.fy), dw, dh);
  const rgba = cx.getImageData(0, 0, gw, gh).data, lab = new Float32Array(P * 3), ok = new Uint8Array(P), idx = [];
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const p = j * gw + i, o = p * 4, l = rgb2lab(rgba[o], rgba[o + 1], rgba[o + 2]);
    lab[p * 3] = l[0]; lab[p * 3 + 1] = l[1] * 1.3; lab[p * 3 + 2] = l[2] * 1.3; // piu' croma: il vetro colorato e' saturo
    if (maskSDF(mask, (i + .5) / gw * lw, (j + .5) / gh * lh, lw, lh) < -3) { ok[p] = 1; idx.push(p); }
  }
  if (idx.length < 20) return null;
  // livelli: allunga la luminosita' tra 2° e 98° percentile
  const Ls = idx.map(p => lab[p * 3]).sort((a, b) => a - b), lo = Ls[Math.floor(Ls.length * .02)], hi = Ls[Math.floor(Ls.length * .98)];
  if (hi - lo > 12) for (const p of idx) lab[p * 3] = Math.max(0, Math.min(100, (lab[p * 3] - lo) / (hi - lo) * 92 + 4));
  // importanza = gradiente (L e croma), normalizzata sul 95° percentile
  const wgt = new Float32Array(P), at = (i, j, c) => lab[(Math.min(gh - 1, Math.max(0, j)) * gw + Math.min(gw - 1, Math.max(0, i))) * 3 + c];
  for (const p of idx) { const i = p % gw, j = (p / gw) | 0; let g = 0; for (let c = 0; c < 3; c++) g += Math.hypot(at(i + 1, j, c) - at(i - 1, j, c), at(i, j + 1, c) - at(i, j - 1, c)) * (c ? 0.5 : 0.8); wgt[p] = g; }
  const gs = idx.map(p => wgt[p]).sort((a, b) => a - b), g95 = Math.max(1, gs[Math.floor(gs.length * .95)]);
  for (const p of idx) wgt[p] = 0.12 + Math.min(1, wgt[p] / g95);
  // semi iniziali: k-means++ pesato
  const sx = new Float32Array(N), sy = new Float32Array(N), sL = new Float32Array(N), sA = new Float32Array(N), sB = new Float32Array(N), dmin = new Float32Array(P).fill(1e9);
  let ns = 0;
  const addSeed = (p) => { sx[ns] = p % gw; sy[ns] = (p / gw) | 0; sL[ns] = lab[p * 3]; sA[ns] = lab[p * 3 + 1]; sB[ns] = lab[p * 3 + 2]; for (const q of idx) { const dx = (q % gw) - sx[ns], dy = ((q / gw) | 0) - sy[ns], d = dx * dx + dy * dy; if (d < dmin[q]) dmin[q] = d; } ns++; };
  addSeed(idx[(rr() * idx.length) | 0]);
  while (ns < N) { let tot = 0; for (const q of idx) tot += dmin[q] * wgt[q]; let t = rr() * tot, pick = idx[idx.length - 1]; for (const q of idx) { t -= dmin[q] * wgt[q]; if (t <= 0) { pick = q; break; } } addSeed(pick); }
  // SLIC: assegnazione per colore + posizione, poi baricentri (posizione pesata dai dettagli)
  const S2 = idx.length / N, lam = opt.compact == null ? 1.6 : opt.compact, CN2 = 16 * 16, lab2 = new Int16Array(P);
  for (let it = 0; it < 12; it++) {
    for (const q of idx) {
      const x = q % gw, y = (q / gw) | 0, L = lab[q * 3], a = lab[q * 3 + 1], b = lab[q * 3 + 2]; let bd = 1e18, bk = 0;
      for (let s = 0; s < N; s++) { const dx = x - sx[s], dy = y - sy[s], dl = L - sL[s], da = a - sA[s], db = b - sB[s], d = (dl * dl * 0.5 + da * da + db * db) / CN2 + lam * (dx * dx + dy * dy) / S2; if (d < bd) { bd = d; bk = s; } }
      lab2[q] = bk;
    }
    const aw = new Float64Array(N), ax = new Float64Array(N), ay = new Float64Array(N), an = new Float64Array(N), aL = new Float64Array(N), aA = new Float64Array(N), aB = new Float64Array(N);
    for (const q of idx) { const s = lab2[q], w = wgt[q]; aw[s] += w; ax[s] += w * (q % gw); ay[s] += w * ((q / gw) | 0); an[s]++; aL[s] += lab[q * 3]; aA[s] += lab[q * 3 + 1]; aB[s] += lab[q * 3 + 2]; }
    for (let s = 0; s < N; s++) if (an[s]) { sx[s] = ax[s] / aw[s]; sy[s] = ay[s] / aw[s]; sL[s] = aL[s] / an[s]; sA[s] = aA[s] / an[s]; sB[s] = aB[s] / an[s]; }
  }
  // colore finale = media sulla cella Voronoi vera (solo distanza spaziale, e' quella che viene disegnata)
  const cnt = new Float64Array(N), mL = new Float64Array(N), mA = new Float64Array(N), mB = new Float64Array(N);
  for (const q of idx) {
    const x = q % gw + .5, y = ((q / gw) | 0) + .5; let bd = 1e18, bk = 0;
    for (let s = 0; s < N; s++) { const dx = x - sx[s] - .5, dy = y - sy[s] - .5, d = dx * dx + dy * dy; if (d < bd) { bd = d; bk = s; } }
    cnt[bk]++; mL[bk] += lab[q * 3]; mA[bk] += lab[q * 3 + 1]; mB[bk] += lab[q * 3 + 2];
  }
  const d = newDesign(mask); d.lead = opt.lead == null ? 0.35 : opt.lead;
  for (let s = 0; s < N; s++) if (cnt[s]) d.seeds.push({ x: Math.min(.99, Math.max(.01, (sx[s] + .5) / gw)), y: Math.min(.99, Math.max(.01, (sy[s] + .5) / gh)), c: palIndex(mL[s] / cnt[s], mA[s] / cnt[s], mB[s] / cnt[s]) });
  return d;
}
