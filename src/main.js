import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PW, PH, KX, KY, PALETTE, PAL_RGB, MASKS, preset, renderPanel, nearestSeed, newDesign, shapeAt, cleanShape, imageToDesign } from './glass.js';
import { ROOM, SURF_VS, SURF_FS, WIN_VS, WIN_FS, SKY_VS, SKY_FS, RAY_VS, RAY_FS } from './shaders.js';
import { I18N } from './i18n.js';
import { CHALLENGES } from './challenges.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const A = window.VAudio || { ensure() {}, bloom() {}, place() {}, click() {}, remove() {}, win() {}, setEnergy() {}, setMuted() {}, isMuted: () => false };

// ---------- stato salvato ----------
const SAVE_KEY = 'vetrata.v1';
let save = { lang: null, stars: {}, studio: null, muted: false };
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { }
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { } }
let lang = save.lang || 'en';
const t = (k, ...a) => { let s = (I18N[lang] && I18N[lang][k]) || I18N.en[k] || k; a.forEach((v, i) => s = s.replace('{' + i + '}', v)); return s; };
function applyI18n() {
  $$('[data-i18n]').forEach(e => e.textContent = t(e.dataset.i18n));
  $$('[data-i18n-title]').forEach(e => e.title = t(e.dataset.i18nTitle));
  document.documentElement.lang = lang;
  $('#b-lang').textContent = lang.toUpperCase();
}

// ---------- renderer ----------
const canvas = $('#cv');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
camera.position.set(0, 9.5, 19.5);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 3.2, 0);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 5; controls.maxDistance = 32; controls.minPolarAngle = 0.15; controls.maxPolarAngle = 1.5;
controls.autoRotateSpeed = 0.35;
controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };

// ---------- atlante delle vetrate ----------
const SLOTS = 20, AC = 4, AR = 5, CELL = 768, MAXW = 48, WD = 16, ROOF0 = 16, WH_MIN = 1.5, WW_MIN = 1.2, WW_MAX = 8, ROWS = 4;
const WLIM = (matchMedia('(pointer:coarse)').matches || innerWidth < 700) ? WD : MAXW; // su telefono max 16 finestre
const designs = Array.from({ length: SLOTS }, (_, i) => preset(['rose', 'mosaic', 'floral', 'shards', 'random'][i < 3 ? i : i % 5 === 0 ? 3 : 4], [11, 5, 7][i] || 21 + i * 11));
const slotXY = (i) => [(i % AC) * CELL, Math.floor(i / AC) * CELL];
const ED = { w: PW, h: PH }; let edT = 0; let dimsReady = false; const slotKey = new Array(SLOTS).fill(''), slotWH = Array.from({ length: SLOTS }, () => [PW, PH]);
function panelDim(slot) { // dimensioni del pannello (unita' legacy) e densita' di pixel in base alla finestra / al pannello del tetto
  let w = 3.4, h = 7; if (dimsReady) { if (slot < ROOF0) { const wn = wins[slot] || wins[0]; if (wn) { w = wn.w; h = wn.h; } } else if (rg.pw) { w = rg.pw; h = rg.pd; } }
  const lw = w * KX, lh = h * KY, ps = Math.min(1, CELL / Math.max(lw, lh)); return { lw, lh, ps, W: Math.max(8, Math.round(lw * ps)), H: Math.max(8, Math.round(lh * ps)) };
}
for (let i = ROOF0; i < SLOTS; i++) designs[i].mask = 'rect';
designs[0].mask = 'arch';
const atlas = document.createElement('canvas'); atlas.width = CELL * AC; atlas.height = CELL * AR;
const actx = atlas.getContext('2d', { willReadFrequently: false });
const atlasTex = new THREE.CanvasTexture(atlas);
atlasTex.colorSpace = THREE.SRGBColorSpace; atlasTex.generateMipmaps = true; atlasTex.minFilter = THREE.LinearMipmapLinearFilter; atlasTex.magFilter = THREE.LinearFilter;
atlasTex.premultiplyAlpha = false; atlasTex.anisotropy = 4;
const low = document.createElement('canvas'); low.width = 96 * AC; low.height = 192 * AR;
const lctx = low.getContext('2d', { willReadFrequently: true });
let lowData = null, lightDirty = true;

const uSR = Array.from({ length: SLOTS }, () => new THREE.Vector2(PW / CELL, PH / CELL));
function blitSlot(i, img, dim, fast) { // scrive il pannello nello slot (angolo in alto a sinistra della cella) e aggiorna il rettangolo usato
  const [sx, sy] = slotXY(i); actx.save(); actx.globalCompositeOperation = 'copy'; actx.beginPath(); actx.rect(sx, sy, CELL, CELL); actx.clip(); actx.clearRect(sx, sy, CELL, CELL); actx.globalCompositeOperation = 'source-over';
  if (img.width === dim.W && img.height === dim.H) actx.putImageData(img, sx, sy);
  else { const tmp = blitSlot.tmp || (blitSlot.tmp = document.createElement('canvas')); tmp.width = img.width; tmp.height = img.height; tmp.getContext('2d').putImageData(img, 0, 0); actx.drawImage(tmp, sx, sy, dim.W, dim.H); }
  actx.restore(); uSR[i].set(dim.W / CELL, dim.H / CELL); slotKey[i] = fast ? 'fast' : dim.W + 'x' + dim.H; slotWH[i] = [dim.W, dim.H]; atlasTex.needsUpdate = true; lightDirty = true;
}
function paintAtlas(i, fast) {
  const dim = panelDim(i), img = renderPanel(designs[i], fast ? 0.5 : 1, dim); blitSlot(i, img, dim, fast);
  return img;
}
let syncT = 0, syncQ = [];
function syncSlots() { // se la finestra e' cambiata di dimensioni/proporzioni, ridisegna il suo pannello (a blocchi, per non bloccare l'interfaccia)
  if (!dimsReady) return; clearTimeout(syncT);
  syncT = setTimeout(() => {
    syncQ = []; for (let i = 0; i < SLOTS; i++) { if (i >= WD && !(roof.on && i - ROOF0 < roof.cols * roof.rows)) continue; if (i < WD && i >= wins.length) continue; const d = panelDim(i); if (slotKey[i] !== d.W + 'x' + d.H) syncQ.push(i); }
    const step = () => { const i = syncQ.shift(); if (i == null) return; paintAtlas(i, false); setTimeout(step, 16); }; step();
  }, 220);
}
function refreshLow() {
  lctx.clearRect(0, 0, 96 * AC, 192 * AR);
  for (let i = 0; i < SLOTS; i++) { const [sx, sy] = slotXY(i), [w, h] = slotWH[i]; lctx.drawImage(atlas, sx, sy, w, h, (i % AC) * 96, Math.floor(i / AC) * 192, 96, 192); }
  lowData = lctx.getImageData(0, 0, 96 * AC, 192 * AR).data;
}
designs.forEach((_, i) => paintAtlas(i, false));

// ---------- uniformi condivise ----------
const U = {
  uAtlas: { value: atlasTex }, uL: { value: new THREE.Vector3(0, -0.5, 0.8) }, uSun: { value: new THREE.Vector3(1, 1, 1) },
  uBlur: { value: 1.1 }, uFl: { value: Array.from({ length: 16 }, () => new THREE.Vector3()) }, uTime: { value: 0 }, uAmb: { value: new THREE.Vector3(.2, .2, .2) }, uGlow: { value: new THREE.Vector3(2, 2, 2) },
  uCam: { value: camera.position }
};
const MAXO = 24, MAXB = 24;
// stanza: larghezza (x), profondita' (z) e altezza variabili; finestre (1-8) su fino a 3 file orizzontali
const room = { w: 16, d: 16, h: 10.5 };
const DEF = () => [{ w: 3.4, h: 7, row: 0 }, { w: 3.4, h: 7, row: 0 }, { w: 3.4, h: 7, row: 0 }];
let wins = DEF(), winZ = -8.3, objsReady = false;
const uWin = Array.from({ length: MAXW }, () => new THREE.Vector4());
U.uSR = { value: uSR }; U.uNW = { value: 3 }; U.uWin = { value: uWin }; U.uWinZ = { value: winZ }; U.uRoomMin = { value: new THREE.Vector3(-8, 0, -8) }; U.uRoomMax = { value: new THREE.Vector3(8, 10.5, 8) };
// tetto di vetrate: griglia colonne x righe di pannelli orizzontali (4 disegni a rotazione: slot 8-11)
const roof = { on: false, cols: 2, rows: 2 }; const RM = 0.5, RG2 = 0.3;
const rg = { x0: 0, z0: 0, px: 1, pz: 1, pw: 1, pd: 1 };
U.uRoofOn = { value: 0 }; U.uRoofY = { value: 10.5 }; U.uRoofA = { value: new THREE.Vector4() }; U.uRoofB = { value: new THREE.Vector4() };
function layoutRoof() {
  rg.pw = (room.w - 2 * RM - (roof.cols - 1) * RG2) / roof.cols; rg.pd = (room.d - 2 * RM - (roof.rows - 1) * RG2) / roof.rows;
  rg.x0 = -room.w / 2 + RM; rg.z0 = -room.d / 2 + RM; rg.px = rg.pw + RG2; rg.pz = rg.pd + RG2;
  U.uRoofOn.value = roof.on ? 1 : 0; U.uRoofY.value = room.h; U.uRoofA.value.set(rg.x0, rg.z0, rg.px, rg.pz); U.uRoofB.value.set(rg.pw, rg.pd, roof.cols, roof.rows);
}
function roofCell(x, z) { // cella del tetto che contiene (x,z): {c, r, u, v} oppure null
  const c = Math.floor((x - rg.x0) / rg.px), r = Math.floor((z - rg.z0) / rg.pz); if (c < 0 || r < 0 || c >= roof.cols || r >= roof.rows) return null;
  const u = (x - (rg.x0 + c * rg.px)) / rg.pw, v = (z - (rg.z0 + r * rg.pz)) / rg.pd; return u >= 0 && u <= 1 && v >= 0 && v <= 1 ? { c, r, u, v } : null;
}
const limX = () => room.w / 2 - 0.8, limZ = () => room.d / 2 - 0.8;
function layoutWins() { // file dal basso verso l'alto; in ogni fila le finestre sono distribuite in orizzontale (indice = slot nell'atlante)
  winZ = -room.d / 2 - 0.3; U.uWinZ.value = winZ;
  const rows = [...new Set(wins.map(w => w.row))].sort((a, b) => a - b), RG = 0.5, avail = room.h - 0.5 - ROOM.winY0;
  const hmax = rows.map(r => Math.max(...wins.filter(w => w.row === r).map(w => w.h)));
  let tot = hmax.reduce((s, v) => s + v, 0) + RG * (rows.length - 1);
  if (tot > avail) { const k = (avail - RG * (rows.length - 1)) / (tot - RG * (rows.length - 1)); wins.forEach(w => w.h = Math.max(WH_MIN, w.h * k)); rows.forEach((r, i) => hmax[i] = Math.max(...wins.filter(w => w.row === r).map(w => w.h))); }
  let y = ROOM.winY0;
  rows.forEach((r, ri) => {
    const rw = wins.filter(w => w.row === r), N = rw.length, maxSum = room.w - 1 - (N + 1) * 0.3; let sum = rw.reduce((s, w) => s + w.w, 0);
    if (sum > maxSum) { const k = maxSum / sum; rw.forEach(w => w.w = Math.max(WW_MIN, w.w * k)); sum = rw.reduce((s, w) => s + w.w, 0); }
    const gap = (room.w - 1 - sum) / (N + 1); let x = -room.w / 2 + gap + 0.5; // 3 finestre da 3.4 in 16 -> centri -4.6, 0, 4.6 come prima
    rw.forEach(w => { w.cx = x + w.w / 2; x += w.w + gap; w.y0 = y; });
    y += hmax[ri] + RG;
  });
  wins.forEach((w, i) => uWin[i].set(w.cx, w.w, w.h, w.y0));
  U.uNW.value = wins.length;
}
const V4 = () => Array.from({ length: MAXO }, () => new THREE.Vector4());
const objA = V4(), beamA = V4(), beamB = V4(), beamC = V4();
U.uN = { value: 0 }; U.uObjA = { value: objA }; U.uNB = { value: 0 }; U.uBeamA = { value: beamA }; U.uBeamB = { value: beamB }; U.uBeamC = { value: beamC }; const beamD = V4(); U.uBeamD = { value: beamD };
const floorMat = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: SURF_VS, fragmentShader: SURF_FS, defines: { FLOOR: 1 } });
const wallMat = new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: SURF_VS, fragmentShader: SURF_FS });

// ---------- diorama ----------
const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), floorMat); scene.add(floor);
const base = new THREE.Mesh(new THREE.BoxGeometry(1, 0.9, 1), new THREE.MeshBasicMaterial({ color: 0x0a0908 })); base.position.y = -0.46; scene.add(base);
let backWall = null; const sideWalls = [-1, 1].map(() => { const w = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wallMat); scene.add(w); return w; });
function rebuildRoom() { // dimensioni della stanza: pavimento, basamento, pareti laterali; poi la parete di fondo con le aperture
  const hx = room.w / 2, hz = room.d / 2;
  floor.scale.set(room.w + .6, 1, room.d + .6); base.scale.set(room.w + 1.4, 1, room.d + 1.4);
  sideWalls.forEach((w, i) => { const s = i ? 1 : -1; w.scale.set(0.6, room.h, room.d + .6); w.position.set(s * (hx + 0.3), room.h / 2, 0); });
  U.uRoomMin.value.set(-hx, 0, -hz); U.uRoomMax.value.set(hx, room.h, hz);
  if (backWall) { scene.remove(backWall); backWall.geometry.dispose(); }
  const sh = new THREE.Shape(); sh.moveTo(-hx - .3, 0); sh.lineTo(hx + .3, 0); sh.lineTo(hx + .3, room.h); sh.lineTo(-hx - .3, room.h); sh.closePath();
  wins.forEach(w => { const p = new THREE.Path(); const x0 = w.cx - w.w / 2, x1 = w.cx + w.w / 2, y0 = w.y0, y1 = w.y0 + w.h; p.moveTo(x0, y0); p.lineTo(x0, y1); p.lineTo(x1, y1); p.lineTo(x1, y0); p.closePath(); sh.holes.push(p); });
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false }); g.translate(0, 0, -hz - 0.6);
  backWall = new THREE.Mesh(g, wallMat); scene.add(backWall);
}
const winMats = [], winMeshes = [];
for (let i = 0; i < MAXW; i++) {
  const m = new THREE.ShaderMaterial({ uniforms: { uAtlas: U.uAtlas, uSlot: { value: i % WD }, uSR: U.uSR, uGlow: U.uGlow, uAmb: U.uAmb, uSel: { value: 0 } }, vertexShader: WIN_VS, fragmentShader: WIN_FS });
  winMats.push(m); const p = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m); scene.add(p); winMeshes.push(p);
}
const applyWins0 = () => applyWins();
const roofMats = [0, 1, 2, 3].map(k => ROOF0 + k).map(i => new THREE.ShaderMaterial({ uniforms: { uAtlas: U.uAtlas, uSlot: { value: i }, uSR: U.uSR, uGlow: U.uGlow, uAmb: U.uAmb, uSel: { value: 0 } }, vertexShader: WIN_VS, fragmentShader: WIN_FS }));
const roofGeo = new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2); // normale verso il basso: visibile solo dall'interno
const roofMeshes = []; for (let i = 0; i < 16; i++) { const p = new THREE.Mesh(roofGeo, roofMats[i % 4]); p.visible = false; scene.add(p); roofMeshes.push(p); }
let roofFrame = null;
function rebuildRoofMesh() {
  if (roofFrame) { scene.remove(roofFrame); roofFrame.geometry.dispose(); roofFrame = null; }
  layoutRoof(); roofMeshes.forEach(p => p.visible = false); if (!roof.on) return;
  const hx = room.w / 2, hz = room.d / 2, sh = new THREE.Shape(); sh.moveTo(-hx - .3, -hz - .6); sh.lineTo(hx + .3, -hz - .6); sh.lineTo(hx + .3, hz + .3); sh.lineTo(-hx - .3, hz + .3); sh.closePath();
  for (let r = 0; r < roof.rows; r++) for (let c = 0; c < roof.cols; c++) {
    const x0 = rg.x0 + c * rg.px, z0 = rg.z0 + r * rg.pz, p = new THREE.Path(); p.moveTo(x0, z0); p.lineTo(x0, z0 + rg.pd); p.lineTo(x0 + rg.pw, z0 + rg.pd); p.lineTo(x0 + rg.pw, z0); p.closePath(); sh.holes.push(p);
    const k = r * roof.cols + c, m = roofMeshes[k]; m.visible = true; m.material = roofMats[k % 4]; m.scale.set(rg.pw, 1, rg.pd); m.position.set(x0 + rg.pw / 2, room.h - 0.02, z0 + rg.pd / 2);
  }
  const g = new THREE.ShapeGeometry(sh).rotateX(Math.PI / 2); // (x,y)->(x,0,y), normale verso il basso
  roofFrame = new THREE.Mesh(g, wallMat); roofFrame.position.y = room.h; scene.add(roofFrame);
}
function applyWins() {
  layoutWins(); rebuildRoom();
  winMeshes.forEach((p, i) => { const w = wins[i]; p.visible = !!w; if (w) { p.scale.set(w.w, w.h, 1); p.position.set(w.cx, w.y0 + w.h / 2, winZ); } });
  rebuildRoofMesh(); controls.maxDistance = Math.max(32, Math.max(room.w, room.d, room.h) * 2.2);
  syncSlots(); edRefresh();
  if (objsReady) { objs.forEach(o => { o.x = clamp(o.x, -limX(), limX()); o.z = clamp(o.z, -limZ(), limZ()); o.y0 = Math.min(o.y0, Math.max(0, room.h - 2.5)); syncObj(o); }); if (selected) select(selected); }
  lightDirty = true;
}
function distribute() { // ripartisce le finestre in modo uniforme su piu' file, con larghezze comode
  const N = wins.length, aw = Math.max(2.4, wins.reduce((s, w) => s + w.w, 0) / N), perRow = Math.max(1, Math.floor((room.w - 1) / (aw + 0.3))), rn = Math.min(ROWS, Math.ceil(N / perRow)), per = Math.ceil(N / rn);
  wins.forEach((w, i) => { w.row = Math.min(ROWS - 1, Math.floor(i / per)); });
}
function addWin(row) { // aggiunge una finestra nella fila indicata; se e' piena passa alla fila successiva
  if (wins.length >= WLIM) return -1;
  while (row < ROWS - 1 && (room.w - 1 - (wins.filter(w => w.row === row).length + 2) * 0.3) / (wins.filter(w => w.row === row).length + 1) < 2.2) row++; const n = wins.filter(w => w.row === row).length + 1, wmax = (room.w - 1 - (n + 1) * 0.3) / n;
  wins.forEach(w => { if (w.row === row) w.w = Math.min(w.w, Math.max(WW_MIN, wmax)); });
  wins.push({ w: Math.min(3.4, Math.max(WW_MIN, wmax)), h: wins.length ? Math.min(7, room.h - 3.5) : 7, row }); { const pr = Math.max(1, Math.floor((room.w - 1) / 2.7)); if (wins.length > 3 && Math.max(...[0, 1, 2, 3].map(r => wins.filter(w => w.row === r).length)) > pr) distribute(); } applyWins(); return wins.length - 1;
}
applyWins0(); dimsReady = true; syncSlots();
const skyU = { uTop: { value: new THREE.Vector3() }, uHor: { value: new THREE.Vector3() }, uSunDir: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Vector3() }, uStars: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false }));
sky.renderOrder = -1; scene.add(sky);
const pm = new THREE.PMREMGenerator(renderer);
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.5;

// ---------- ora del giorno ----------
// h, elev, az, sunRGB, I, topRGB, horRGB, ambRGB, stars
const KEYS = [
  [0, 40, -25, [.55, .68, 1], .9, [.01, .02, .07], [.04, .07, .16], [.035, .05, .11], 1],
  [4.5, 14, -45, [.5, .55, 1], .3, [.02, .04, .12], [.12, .12, .25], [.05, .06, .11], .6],
  [5.5, 11, -55, [1, .4, .28], .8, [.1, .14, .4], [1, .45, .3], [.1, .09, .13], .1],
  [6.5, 16, -50, [1, .58, .36], 1.7, [.14, .24, .6], [1, .6, .4], [.14, .12, .15], 0],
  [8, 28, -35, [1, .82, .62], 2.4, [.14, .3, .7], [.75, .78, .85], [.2, .22, .27], 0],
  [12, 62, 0, [1, .96, .88], 3.2, [.12, .32, .78], [.55, .72, .95], [.24, .28, .34], 0],
  [16, 38, 30, [1, .88, .68], 2.6, [.12, .3, .72], [.75, .75, .8], [.22, .23, .27], 0],
  [18.5, 14, 50, [1, .62, .38], 2.0, [.12, .2, .55], [1, .6, .38], [.16, .13, .15], 0],
  [19.5, 9, 55, [1, .35, .2], 1.4, [.08, .1, .35], [1, .38, .22], [.1, .08, .12], 0],
  [21, 12, 40, [.7, .5, .9], .5, [.03, .05, .18], [.3, .18, .35], [.06, .06, .13], .5],
  [22.5, 40, -25, [.55, .68, 1], .9, [.01, .02, .07], [.04, .07, .16], [.035, .05, .11], 1],
  [24, 40, -25, [.55, .68, 1], .9, [.01, .02, .07], [.04, .07, .16], [.035, .05, .11], 1]
];
const sun = { hour: 17, az: null, dir: new THREE.Vector3(), col: new THREE.Vector3(), I: 1 };
function lerpArr(a, b, k) { return a.map((v, i) => lerp(v, b[i], k)); }
function applyTime(hour, azOverride) {
  let i = 0; while (i < KEYS.length - 2 && hour >= KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = clamp((hour - a[0]) / (b[0] - a[0]), 0, 1), s = k * k * (3 - 2 * k);
  const elev = lerp(a[1], b[1], s) * Math.PI / 180;
  const az = (azOverride != null ? azOverride : lerp(a[2], b[2], s)) * Math.PI / 180;
  const col = lerpArr(a[3], b[3], s), I = lerp(a[4], b[4], s);
  const top = lerpArr(a[5], b[5], s), hor = lerpArr(a[6], b[6], s), amb = lerpArr(a[7], b[7], s), stars = lerp(a[8], b[8], s);
  const S = new THREE.Vector3(Math.sin(az) * Math.cos(elev), Math.sin(elev), -Math.cos(az) * Math.cos(elev));
  U.uL.value.copy(S).negate();
  U.uSun.value.set(col[0] * I, col[1] * I, col[2] * I);
  U.uAmb.value.set(amb[0] * .55, amb[1] * .55, amb[2] * .55);
  U.uGlow.value.set(col[0] * I * .6 + hor[0] + .15, col[1] * I * .6 + hor[1] + .15, col[2] * I * .6 + hor[2] + .15);
  skyU.uTop.value.set(...top); skyU.uHor.value.set(...hor); skyU.uSunDir.value.copy(S); skyU.uSunCol.value.set(col[0], col[1], col[2]); skyU.uStars.value = stars;
  scene.environmentIntensity = 0.18 + 0.5 * clamp(I / 3, 0, 1);
  sun.hour = hour; sun.dir.copy(S); sun.col.set(col[0], col[1], col[2]); sun.I = I; sun.azDeg = az * 180 / Math.PI;
  lightDirty = true;
}

// ---------- oggetti di vetro ----------
const TYPES = {
  sphere: { r: 0.62, h: 0.62, ior: 1.5, th: 1.2, focus: 1.0, geo: () => new THREE.SphereGeometry(0.55, 48, 32) },
  gem: { r: 0.62, h: 0.58, ior: 2.1, th: 0.9, focus: 0.8, geo: () => new THREE.IcosahedronGeometry(0.62, 0) },
  pane: { r: 0.85, h: 0.85, ior: 1.5, th: 0.15, focus: 0.0, geo: () => new THREE.BoxGeometry(1.3, 1.7, 0.1) },
  prism: { r: 0.7, h: 0.75, ior: 1.6, th: 1.0, focus: 0.5, geo: () => new THREE.CylinderGeometry(0.62, 0.62, 1.5, 3) },
  lens: { r: 0.85, h: 0.34, ior: 1.5, th: 0.7, focus: 1.0, geo: () => new THREE.SphereGeometry(0.8, 48, 24).scale(1, 0.42, 1) },
  concave: { r: 0.85, h: 0.2, ior: 1.5, th: 0.3, focus: -1.0, geo: () => { const R = 0.8, c = 0.03, e = 0.15, pts = [], N = 16; for (let i = 0; i <= N; i++) { const r = R * i / N; pts.push(new THREE.Vector2(r, c + (e - c) * (r / R) ** 2)); } for (let i = N; i >= 0; i--) { const r = R * i / N; pts.push(new THREE.Vector2(r, -(c + (e - c) * (r / R) ** 2))); } return new THREE.LatheGeometry(pts, 48); } },
  water: { r: 0.95, h: 0.12, ior: 1.33, th: 0.4, focus: 1.6, geo: () => new THREE.CylinderGeometry(0.95, 0.95, 0.22, 48) }
};
const geoCache = {}; const matCache = {};
function glassMat(type, tint) {
  const key = type + ':' + tint; if (matCache[key]) return matCache[key];
  const T = TYPES[type];
  const c = tint < 0 ? new THREE.Color(0xffffff) : new THREE.Color(PALETTE[tint][1]);
  const m = new THREE.MeshPhysicalMaterial({
    color: tint < 0 ? 0xffffff : c.clone().lerp(new THREE.Color(0xffffff), 0.55), transmission: 1, thickness: T.th, ior: type === 'water' ? 1.33 : T.ior,
    roughness: type === 'water' ? 0.05 : 0.02, metalness: 0, dispersion: type === 'gem' || type === 'prism' ? 1.4 : 0.5,
    attenuationColor: c, attenuationDistance: tint < 0 ? 100 : 2.2, specularIntensity: 1, envMapIntensity: 1.4, clearcoat: 0, flatShading: type === 'gem'
  });
  if (type === 'gem') m.flatShading = true;
  return (matCache[key] = m);
}
const objs = []; const objGroup = new THREE.Group(); scene.add(objGroup);
let selected = null; objsReady = true; applyWins();
const selRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false }));
selRing.visible = false; selRing.position.y = 0.03; scene.add(selRing);
const Y0 = { sphere: 0.9, gem: 1.0, pane: 0, prism: 1.5, lens: 1.8, concave: 1.8, water: 0 };
function addObj(type, x, z, tint, rot, scl, y0, rx, rz) {
  if (objs.length >= MAXO) return null;
  const T = TYPES[type]; geoCache[type] = geoCache[type] || T.geo();
  const mesh = new THREE.Mesh(geoCache[type], glassMat(type, tint));
  const o = { type, x, z, tint, rot: rot || 0, rx: rx || 0, rz: rz || 0, scl: scl || 1, y0: y0 == null ? Y0[type] : y0, mesh };
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), new THREE.MeshBasicMaterial({ color: 0xd8d0c0, transparent: true, opacity: 0.35, depthWrite: false })); stalk.userData.obj = o; o.stalk = stalk; objGroup.add(stalk);
  mesh.userData.obj = o; objGroup.add(mesh); objs.push(o); syncObj(o); lightDirty = true; return o;
}
function syncObj(o) {
  const T = TYPES[o.type]; const cy = o.y0 + (o.type === 'gem' ? 0.5 : T.h) * o.scl; o.mesh.position.set(o.x, cy, o.z); o.mesh.scale.setScalar(o.scl); o.mesh.rotation.set(o.rx, o.rot, o.rz, 'YXZ');
  o.stalk.visible = o.y0 > 0.05; o.stalk.scale.y = Math.max(0.01, cy); o.stalk.position.set(o.x, cy / 2, o.z);
  o.mesh.material = glassMat(o.type, o.tint);
}
function removeObj(o) { const i = objs.indexOf(o); if (i < 0) return; objs.splice(i, 1); objGroup.remove(o.mesh); objGroup.remove(o.stalk); if (selected === o) select(null); lightDirty = true; }
function select(o) { selected = o; $('#objbar').hidden = !o; selRing.visible = !!o; if (o) { selRing.position.x = o.x; selRing.position.z = o.z; selRing.scale.setScalar(TYPES[o.type].r * o.scl * 1.25); } }
function clearObjs() { [...objs].forEach(removeObj); }
function tintRGB(tint) { if (tint < 0) return [.93, .95, .96]; const c = PAL_RGB[tint]; return [.25 + .75 * c[0] / 255, .25 + .75 * c[1] / 255, .25 + .75 * c[2] / 255]; }
const rotY = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return new THREE.Vector3(v.x * c + v.z * s, v.y, -v.x * s + v.z * c); };
const SPEC = [[1, .08, .04], [1, .55, .05], [.55, 1, .1], [.1, .85, .8], [.15, .35, 1], [.6, .12, .95]];
let beams = [];
const objQ = (o) => new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx, o.rot, o.rz, 'YXZ'));
function objCenterY(o) { return o.y0 + (o.type === 'gem' ? 0.5 : TYPES[o.type].h) * o.scl; }
// quanta luce delle vetrate colpisce l'oggetto (5 campioni) e di che colore
function sampleLit(o) {
  const L = U.uL.value, R = TYPES[o.type].r * o.scl, cy = objCenterY(o);
  const u = new THREE.Vector3().crossVectors(L, new THREE.Vector3(0, 1, 0)).normalize(), v = new THREE.Vector3().crossVectors(u, L).normalize();
  const pts = [[0, 0], [.6, 0], [-.6, 0], [0, .6], [0, -.6]]; let n = 0; const c = [0, 0, 0];
  pts.forEach(p => { const x = o.x + (u.x * p[0] + v.x * p[1]) * R, y = cy + (u.y * p[0] + v.y * p[1]) * R, z = o.z + (u.z * p[0] + v.z * p[1]) * R; const col = lightCPU(x, Math.max(y, 0.01), z); if (col) { n++; c[0] += col[0]; c[1] += col[1]; c[2] += col[2]; } });
  if (!n) return { f: 0, c };
  return { f: n / 5, c: [c[0] / n * sun.col.x, c[1] / n * sun.col.y, c[2] / n * sun.col.z] };
}
// ---- prisma: rifrazione 3D vera su facce verticali + calotte, Fresnel, riflessione totale interna ----
const FLINT = [1.608, 1.613, 1.620, 1.627, 1.636, 1.652]; // indice per le 6 bande, rosso -> violetto (flint, ~)
let dispGain = save.disp === 0 ? 1 : 3; // 1 = dispersione reale, 3 = spettro esagerato per leggibilita'
const SPECS = SPEC.reduce((s, c) => [s[0] + c[0], s[1] + c[1], s[2] + c[2]], [0, 0, 0]);
const SPECN = SPEC.map(c => [c[0] / SPECS[0], c[1] / SPECS[1], c[2] / SPECS[2]]); // somma delle bande = bianco
function fres(n1, n2, ci, ct) { const rs = (n1 * ci - n2 * ct) / (n1 * ci + n2 * ct), rp = (n1 * ct - n2 * ci) / (n1 * ct + n2 * ci); return (rs * rs + rp * rp) / 2; }
function refr(I, Nag, eta) { // Nag: normale rivolta contro I. ritorna {d, T} oppure null (riflessione totale)
  const ci = -I.dot(Nag), s2 = eta * eta * (1 - ci * ci); if (s2 >= 1) return null; const ct = Math.sqrt(1 - s2);
  const d = I.clone().multiplyScalar(eta).addScaledVector(Nag, eta * ci - ct);
  const n1 = eta < 1 ? 1 : 1 / eta, n2 = eta < 1 ? 1 / eta : 1; // eta = n1/n2
  const R = eta < 1 ? fres(1, 1 / eta, ci, ct) : fres(eta, 1, ci, ct);
  return { d: d.normalize(), T: 1 - R };
}
function prismTrace(o, Din, nIdx, off) {
  const T0 = TYPES.prism, rho = T0.r * o.scl * 0.62 / 0.7, Hh = 0.75 * o.scl, C = new THREE.Vector3(o.x, objCenterY(o), o.z);
  const q = objQ(o), faces = []; for (let i = 0; i < 3; i++) { const th = i * 2 * Math.PI / 3; faces.push({ n: new THREE.Vector3(-Math.sin(th), 0, -Math.cos(th)).applyQuaternion(q), h: rho / 2 }); }
  faces.push({ n: new THREE.Vector3(0, 1, 0).applyQuaternion(q), h: Hh }, { n: new THREE.Vector3(0, -1, 0).applyQuaternion(q), h: Hh }); // orientamento 3D completo
  const d0 = Din.clone().normalize(), lat = new THREE.Vector3(d0.z, 0, -d0.x).normalize(), P0 = C.clone().addScaledVector(lat, (off || 0) * rho).addScaledVector(d0, -20);
  let tIn = -1e9, fIn = -1;
  faces.forEach((f, j) => { const dn = f.n.dot(d0); if (dn < -1e-6) { const t = (f.h - f.n.dot(P0.clone().sub(C))) / dn; if (t > tIn) { tIn = t; fIn = j; } } });
  if (fIn < 0) return null;
  let P = P0.clone().addScaledVector(d0, tIn), r = refr(d0, faces[fIn].n, 1 / nIdx); if (!r) return null;
  let d = r.d, T = r.T;
  for (let k = 0; k < 8; k++) {
    let tE = 1e9, fE = -1; faces.forEach((f, j) => { const dn = f.n.dot(d); if (dn > 1e-6) { const t = (f.h - f.n.dot(P.clone().sub(C))) / dn; if (t < tE) { tE = t; fE = j; } } });
    if (fE < 0) return null; P = P.clone().addScaledVector(d, tE);
    const ex = refr(d, faces[fE].n.clone().negate(), nIdx);
    if (ex) { return { P, d: ex.d, T: T * ex.T, bounces: k }; }
    d = d.clone().addScaledVector(faces[fE].n, -2 * d.dot(faces[fE].n)).normalize(); // riflessione interna totale
  }
  return null; // luce intrappolata
}
// il fascio ha una larghezza: si lanciano 9 raggi paralleli, si prende il percorso piu' trasmesso (preferendo quelli senza riflessioni interne)
// e l'energia e' proporzionale alla frazione di fascio che segue quel percorso
function prismDirs(o, Din) {
  const offs = [-.85, -.64, -.43, -.21, 0, .21, .43, .64, .85];
  return FLINT.map((n) => {
    const nn = 1.625 + (n - 1.625) * dispGain, rs = offs.map(f => prismTrace(o, Din, nn, f)).filter(Boolean); if (!rs.length) return null;
    let best = null, bs = -1; rs.forEach(r => { const s = r.T * (r.bounces === 0 ? 1 : 0.3); if (s > bs) { bs = s; best = r; } });
    const share = rs.filter(r => r.bounces === best.bounces).length / offs.length; best.T *= share; best.share = share; return best;
  });
}
function matT(o) { const n = { sphere: 1.5, gem: 2.1, lens: 1.5, concave: 1.5, pane: 1.5, water: 1.33, prism: 1.6 }[o.type]; const R = ((n - 1) / (n + 1)) ** 2; return (1 - R) * (1 - R); }
// lenti: l'asse ottico e' la verticale locale dell'oggetto ruotato. Inclinandola rispetto alla verticale il fascio viene deviato (modello semplificato)
// e l'apertura efficace si riduce con il coseno dell'angolo tra asse e luce
function lensAxis(o, L) { const a = new THREE.Vector3(0, 1, 0).applyQuaternion(objQ(o)); return a; }
function steer(o, L) { const a = lensAxis(o, L), t = a.clone().sub(new THREE.Vector3(0, 1, 0)); t.addScaledVector(L, -t.dot(L)); return L.clone().addScaledVector(t, 0.8).normalize(); }
function apert(o, L) { const a = lensAxis(o, L), up = new THREE.Vector3(0, 1, 0); const c0 = Math.abs(up.dot(L)), c = Math.abs(a.dot(L)); return clamp(Math.sqrt(c / Math.max(0.2, c0)), 0.5, 1.2); }
function emit(o, Din, col, frac) {
  const T = TYPES[o.type], R = T.r * o.scl, O = new THREE.Vector3(o.x, objCenterY(o), o.z), tc = tintRGB(o.tint);
  const tm = matT(o), base = [col[0] * tc[0] * frac * tm, col[1] * tc[1] * frac * tm, col[2] * tc[2] * frac * tm], list = [];
  const push = (D, r0, f, spread, c, mult) => list.push({ O, D: D.clone().normalize(), r0, f, spread, len: 40, c: c.map(v => v * mult), src: o });
  const L = Din;
  if (o.type === 'pane') push(L, R * 0.9, 0, 0, base, 1);
  else if (o.type === 'water') push(L, R * 0.85, -1, 0.05, base, 0.8);
  else if (o.type === 'sphere') push(L, R * 0.8, R * 1.5, 0, base, 1);
  else if (o.type === 'lens') push(steer(o, L), R * 0.8 * apert(o, L), 2.6 * o.scl, 0, base, 1);
  else if (o.type === 'concave') push(steer(o, L), R * 0.8 * apert(o, L), 0, (R * 0.8) / (2.2 * o.scl), base, 1); // lente divergente: fuoco virtuale a 2.2 dietro, il fascio si apre
  else if (o.type === 'prism') {
    const rho = T.r * o.scl * 0.62 / 0.7, dirs = prismDirs(o, L);
    dirs.forEach((tr, k) => { if (!tr) return; const sp = SPECN[k], g = 3, E = tr.T; // g: guadagno di visibilita' delle 6 bande (rappresentano uno spettro continuo)
      const b = { O: tr.P.clone().addScaledVector(tr.d, 0.02), D: tr.d.clone(), r0: rho * 0.3, f: 0, spread: 0.015, len: 40, c: [col[0] * tc[0] * frac * sp[0] * E * g, col[1] * tc[1] * frac * sp[1] * E * g, col[2] * tc[2] * frac * sp[2] * E * g], src: o };
      list.push(b); });
  } else if (o.type === 'gem') {
    // il flusso della sezione (R^2) si ripartisce: 4 scintille da 15% e il resto dritto; irradianza = flusso / area del fascio
    const fan = [-55, -25, 25, 55];
    fan.forEach((deg, k) => { const sp = SPECN[(k * 2 + 1) % 6], r0 = R * 0.18, e = Math.min(3, 0.15 * (R * R) / (r0 * r0)); push(rotY(L, o.rot + deg * Math.PI / 180), r0, 0, 0.03, [(base[0] * .5 + base[0] * sp[0] * 3 * .5) * e, (base[1] * .5 + base[1] * sp[1] * 3 * .5) * e, (base[2] * .5 + base[2] * sp[2] * 3 * .5) * e], 1); });
    push(L, R * 0.3, 0, 0.02, base, Math.min(3, 0.4 * (R * R) / (R * R * 0.09)) * 0.3);
  }
  return list;
}
// primo oggetto colpito da un raggio (asse): restituisce {o, s} oppure null
function firstHit(b) {
  let best = null;
  objs.forEach(j => {
    if (j === b.src) return; const Rj = TYPES[j.type].r * j.scl, w = new THREE.Vector3(j.x, objCenterY(j), j.z).sub(b.O), s = w.dot(b.D); if (s < 0.2) return;
    const dp = w.addScaledVector(b.D, -s).length(); if (dp > Rj * 0.85) return; const sh = s - Math.sqrt(Math.max(0, Rj * Rj - dp * dp)) * 0.9; if (!best || sh < best.s) best = { o: j, s: Math.max(0.1, sh) };
  });
  return best;
}
function buildBeams() {
  beams = []; const L = U.uL.value.clone(), q = [];
  objs.forEach(o => { o.lit = 0; const lit = sampleLit(o); if (lit.f >= 0.01) { o.lit = lit.f; q.push({ o, D: L, col: lit.c, frac: lit.f, depth: 0 }); } });
  while (q.length && beams.length < MAXB) {
    const it = q.shift(), list = emit(it.o, it.D, it.col, it.frac);
    list.forEach(b => {
      if (beams.length >= MAXB) return;
      const h = it.depth < 3 ? firstHit(b) : null;
      if (h) { b.len = h.s; h.o.lit = Math.max(h.o.lit, 0.6); q.push({ o: h.o, D: b.D, col: b.c.map(v => v * 0.8), frac: 1, depth: it.depth + 1 }); }
      beams.push(b);
    });
  }
}
function beamCPU(x, y, z) {
  const out = [0, 0, 0];
  beams.forEach(b => {
    const dx = x - b.O.x, dy = y - b.O.y, dz = z - b.O.z, s = dx * b.D.x + dy * b.D.y + dz * b.D.z; if (s < 0 || s > b.len) return;
    const px = dx - b.D.x * s, py = dy - b.D.y * s, pz = dz - b.D.z * s, rho = Math.hypot(px, py, pz);
    const r = (b.f > 0 ? b.r0 * Math.abs(1 - s / b.f) : b.r0) + 0.05 + b.spread * s, k = Math.min(8, (b.r0 * b.r0) / (r * r)), q = clamp((rho / r - 0.55) / 0.45, 0, 1), w = 1 - q * q * (3 - 2 * q);
    out[0] += b.c[0] * k * w; out[1] += b.c[1] * k * w; out[2] += b.c[2] * k * w;
  });
  return out;
}
function blockedCPU(x, y, z) {
  const L = U.uL.value;
  for (const o of objs) { const R = TYPES[o.type].r * o.scl, dx = x - o.x, dy = y - objCenterY(o), dz = z - o.z, s = dx * L.x + dy * L.y + dz * L.z; if (s < 0) continue; if (Math.hypot(dx - L.x * s, dy - L.y * s, dz - L.z * s) < R * 0.85) return true; }
  return false;
}
function updateBounce() { // colore della luce sul pavimento (griglia 4x4) per la luce rimbalzata su pareti e soffitto
  const f = U.uFl.value, k = sun.I;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const x = (-1 + (i + .5) / 2) * room.w / 2, z = (-1 + (j + .5) / 2) * room.d / 2, c = blockedCPU(x, 0.01, z) ? null : lightCPU(x, 0, z), v = f[j * 4 + i];
    if (c) v.set(c[0] * sun.col.x * k, c[1] * sun.col.y * k, c[2] * sun.col.z * k); else v.set(0, 0, 0);
  }
}
function updateObjUniforms() {
  objs.forEach((o, i) => objA[i].set(o.x, objCenterY(o), o.z, TYPES[o.type].r * o.scl));
  U.uN.value = objs.length;
  if (lightDirty) { refreshLow(); buildBeams(); updateBounce(); }
  const I = sun.I; U.uNB.value = beams.length;
  beams.forEach((b, i) => { beamD[i].set(b.len, 0, 0, 0); beamA[i].set(b.O.x, b.O.y, b.O.z, b.r0); beamB[i].set(b.D.x, b.D.y, b.D.z, b.f); beamC[i].set(b.c[0] * I, b.c[1] * I, b.c[2] * I, b.spread); });
}

// ---------- post-processing ----------
const COARSE = matchMedia('(pointer:coarse)').matches;
let composer = null, rayPass = null, bloom = null, quality = COARSE ? 1 : 2, rays = true;
const QS = [{ pr: 0.75, steps: 10, bloom: false }, { pr: 1, steps: 16, bloom: true }, { pr: 1.25, steps: 24, bloom: true }, { pr: 1.5, steps: 32, bloom: true }];
function buildComposer() {
  const q = QS[quality]; const w = Math.max(2, Math.floor(innerWidth)), h = Math.max(2, Math.floor(innerHeight));
  const pr = Math.min(devicePixelRatio || 1, COARSE ? Math.min(q.pr, 1) : q.pr);
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = w / h < 1.3 ? Math.min(85, 2 * Math.atan(Math.tan(20 * Math.PI / 180) * 1.0 / (w / h)) * 180 / Math.PI) : 40; camera.updateProjectionMatrix();
  const W = Math.floor(w * pr), Hh = Math.floor(h * pr);
  const rt = new THREE.WebGLRenderTarget(W, Hh, { type: THREE.HalfFloatType, samples: 0 });
  rt.depthTexture = new THREE.DepthTexture(W, Hh);
  if (composer) { composer.renderTarget1.dispose(); composer.renderTarget2.dispose(); }
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...U, tDiffuse: { value: null }, tDepth: { value: null }, uInvVP: { value: new THREE.Matrix4() }, uSteps: { value: q.steps }, uSigma: { value: 0.032 }, uRays: { value: rays ? 1 : 0 } },
    vertexShader: RAY_VS, fragmentShader: RAY_FS
  });
  rayPass = new ShaderPass(mat);
  const r0 = rayPass.render.bind(rayPass);
  rayPass.render = function (renderer_, wb, rb, dt, ma) { this.uniforms.tDepth.value = rb.depthTexture; r0(renderer_, wb, rb, dt, ma); };
  composer.addPass(rayPass);
  bloom = new UnrealBloomPass(new THREE.Vector2(W, Hh), 0.62, 0.75, 0.82); bloom.enabled = q.bloom; composer.addPass(bloom);
  composer.addPass(new OutputPass());
}
let rsz = 0; addEventListener('resize', () => { cancelAnimationFrame(rsz); rsz = requestAnimationFrame(buildComposer); });

// ---------- luce lato CPU (specchio dello shader) per le metriche ----------
function lowPx(slot, u, v) { // colore (premoltiplicato) dallo slot a bassa risoluzione; u,v in [0,1], v verso l'alto
  const bx = (slot % AC) * 96, by = Math.floor(slot / AC) * 192, px = Math.min(95, Math.floor(u * 96)) + bx, py = Math.min(191, Math.floor((1 - v) * 192)) + by, o = (py * 96 * AC + px) * 4, a = lowData[o + 3] / 255;
  return [lowData[o] / 255 * a, lowData[o + 1] / 255 * a, lowData[o + 2] / 255 * a];
}
function lightCPU(x, y, z) {
  const L = U.uL.value; let out = null; const add = (c) => { if (!out) out = [0, 0, 0]; out[0] += c[0]; out[1] += c[1]; out[2] += c[2]; };
  const tt = (z - winZ) / L.z;
  if (tt >= 0) {
    const qx = x - L.x * tt, qy = y - L.y * tt;
    for (let i = 0; i < wins.length; i++) {
      const w = wins[i], v = (qy - w.y0) / w.h; if (v < 0 || v > 1) continue;
      const u = (qx - (w.cx - w.w / 2)) / w.w; if (u >= 0 && u <= 1) { add(lowPx(i % WD, u, v)); break; }
    }
  }
  if (roof.on && L.y < -0.02) { const tr = (y - room.h) / L.y; if (tr > 0) { const q = roofCell(x - L.x * tr, z - L.z * tr); if (q) add(lowPx(ROOF0 + (q.r * roof.cols + q.c) % 4, q.u, q.v)); } }
  return out;
}
// ---------- bersagli di luce (commissioni a puzzle) ----------
function floorSample(x, z) { // colore della luce sul pavimento in (x,z): sole filtrato dal vetro + raggi degli oggetti
  const c = blockedCPU(x, 0.01, z) ? null : lightCPU(x, 0, z);
  const s = c ? [c[0] * sun.col.x, c[1] * sun.col.y, c[2] * sun.col.z] : [0, 0, 0], bm = beamCPU(x, 0, z); s[0] += bm[0]; s[1] += bm[1]; s[2] += bm[2];
  return s;
}
const HUEDEF = { red: [340, 20, 0xff4a3a], gold: [25, 70, 0xffc83a], green: [75, 165, 0x4ade6a], cyan: [165, 200, 0x3ad8e8], blue: [200, 260, 0x4a78ff], violet: [260, 340, 0xb45cff] };
function hueDeg(s) {
  const mx = Math.max(s[0], s[1], s[2]), mn = Math.min(s[0], s[1], s[2]), d = mx - mn; if (mx <= 0 || d / mx <= 0.3) return -1;
  let hh; if (mx === s[0]) hh = ((s[1] - s[2]) / d + 6) % 6; else if (mx === s[1]) hh = (s[2] - s[0]) / d + 2; else hh = (s[0] - s[1]) / d + 4; return hh * 60;
}
function inHue(hh, n) { const [a, b] = HUEDEF[n]; return hh >= 0 && (a < b ? (hh >= a && hh < b) : (hh >= a || hh < b)); }
const tgtGroup = new THREE.Group(); scene.add(tgtGroup); tgtGroup.visible = false; let tgts = [];
function glowTexture() {
  if (glowTexture.t) return glowTexture.t;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.45)'); g.addColorStop(.6, 'rgba(255,255,255,.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return glowTexture.t = new THREE.CanvasTexture(c);
}
function makeRelic(grp, r) { // piedistallo di pietra + reliquia che brilla di luce propria (il sole diretto la spegne)
  const k = r / 0.7, rel = new THREE.Group(); rel.scale.setScalar(k);
  const stone = new THREE.MeshStandardMaterial({ color: 0x8b8378, roughness: 0.85, metalness: 0.05 });
  const part = (geo, y) => { const m = new THREE.Mesh(geo, stone); m.position.y = y; rel.add(m); return m; };
  part(new THREE.CylinderGeometry(0.40, 0.44, 0.10, 8), 0.05);
  part(new THREE.CylinderGeometry(0.30, 0.34, 0.08, 8), 0.14);
  part(new THREE.CylinderGeometry(0.20, 0.24, 0.62, 8), 0.49);
  part(new THREE.CylinderGeometry(0.30, 0.22, 0.10, 8), 0.85);
  part(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 8), 0.92);
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.17, 0).scale(0.8, 1.5, 0.8), new THREE.MeshBasicMaterial({ color: 0xd8ccff, toneMapped: false }));
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.013, 8, 40), new THREE.MeshBasicMaterial({ color: 0xffd98a, toneMapped: false }));
  const halo2 = halo.clone(); halo2.rotation.x = Math.PI / 2;
  const orb = new THREE.Group(); orb.add(core, halo, halo2); orb.position.y = 1.28; rel.add(orb);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xb9a8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glow.scale.set(2.6, 2.6, 1); glow.position.y = 1.28; rel.add(glow);
  const light = new THREE.PointLight(0xb9a8ff, 0, 5, 2); light.position.y = 1.3; rel.add(light);
  grp.add(rel); return { orb, core, glow, light, halo, halo2 };
}
function setTargets(list) {
  tgts.forEach(g => { tgtGroup.remove(g.grp); g.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); });
  tgts = (list || []).map(d => {
    const dark = d.h === 'dark', col = dark ? 0xb9a8ff : d.h === 'any' ? 0xffffff : HUEDEF[d.h][2];
    const grp = new THREE.Group(); grp.position.set(d.x, 0.04, d.z);
    const mat = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(d.r * 0.68, d.r, 56).rotateX(-Math.PI / 2), mat(col, 0.9));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(d.r * 0.68, 56).rotateX(-Math.PI / 2), mat(dark ? 0x000000 : col, dark ? 0.55 : 0.12));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(d.r * 0.55, d.r * 0.55, 3.4, 28, 1, true), mat(col, 0)); beam.position.y = 1.7;
    grp.add(disc, ring, beam);
    if (dark) [Math.PI / 4, -Math.PI / 4].forEach(a => { const x = new THREE.Mesh(new THREE.PlaneGeometry(d.r * 1.1, d.r * 0.09).rotateX(-Math.PI / 2), mat(col, 0.8)); x.rotation.y = a; x.position.y = 0.01; grp.add(x); });
    if (d.t != null) { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, 8, 128, 48); x.font = 'bold 36px sans-serif'; x.textAlign = 'center'; x.fillStyle = '#fff'; const hh = Math.floor(d.t), mm = Math.round((d.t - hh) * 60); x.fillText(String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'), 64, 44);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthTest: false })); sp.scale.set(1.5, 0.75, 1); sp.position.y = 0.9; sp.renderOrder = 10; grp.add(sp); }
    const relic = dark ? makeRelic(grp, d.r) : null;
    tgtGroup.add(grp); return Object.assign({}, d, { grp, ring, disc, beam, col, dark, relic, score: 0, ok: false, k: 0, armed: false });
  });
}
function evalOneTarget(g, gi) {
  const pts = [[0, 0]]; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; pts.push([Math.cos(a) * g.r * 0.7, Math.sin(a) * g.r * 0.7]); }
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; pts.push([Math.cos(a) * g.r * 0.35, Math.sin(a) * g.r * 0.35]); }
  let pass = 0;
  pts.forEach(p => {
    const s = floorSample(g.x + p[0], g.z + p[1]), lit = (.3 * s[0] + .59 * s[1] + .11 * s[2]) >= 0.045;
    if (g.dark) { if (!lit) pass++; } else if (lit && (g.h === 'any' || inHue(hueDeg(s), g.h))) pass++;
  });
  g.score = pass / pts.length; const was = g.ok; g.ok = g.score >= (g.dark ? 0.92 : 0.6);
  if (g.ok && !was && g.armed) A.bloom(gi * 2 + 1); g.armed = true;
}
function evalTargets() { // i bersagli con orario (t) si valutano con il sole a quell'ora; poi si ripristina l'ora corrente
  const hrs = [...new Set(tgts.map(g => g.t == null ? -1 : g.t))], keep = { h: sun.hour, az: +$('#az').value, dirty: lightDirty };
  hrs.forEach(h => {
    if (h >= 0) { applyTime(h, keep.az); buildBeams(); }
    tgts.forEach((g, gi) => { if ((g.t == null ? -1 : g.t) === h) evalOneTarget(g, gi); });
  });
  if (hrs.some(h => h >= 0)) { applyTime(keep.h, keep.az); buildBeams(); lightDirty = keep.dirty; }
  return tgts.filter(g => g.ok).length;
}
function animTargets(now, dt) {
  tgtGroup.visible = mode === 'chal' && tgts.length > 0; if (!tgtGroup.visible) return;
  const p = 0.5 + 0.5 * Math.sin(now * 0.004);
  tgts.forEach((g, i) => {
    g.k += ((g.ok ? 1 : 0) - g.k) * Math.min(1, dt * 6);
    const bad = g.dark && !g.ok, dim = g.t != null && Math.abs(sun.hour - g.t) > 0.45 ? 0.45 : 1;
    g.ring.material.color.setHex(bad ? 0xff3a3a : g.col);
    g.ring.material.opacity = bad ? 0.6 + 0.4 * p : g.ok ? 0.9 + 0.1 * p : 0.8 + 0.2 * Math.sin(now * 0.003 + i);
    g.disc.material.opacity = g.dark ? 0.5 : 0.1 + 0.55 * g.score * g.k + 0.15 * g.score;
    if (g.relic) { // brilla piano quando e' al buio (ok), si affievolisce e sfarfalla se il sole la raggiunge
      const R = g.relic, tt = now * 0.001, lit = g.ok ? 1 : 0.22 + 0.1 * Math.sin(now * 0.021) * Math.sin(now * 0.013);
      R.orb.position.y = 1.28 + 0.06 * Math.sin(tt * 1.8); R.orb.rotation.y = tt * 0.9; R.halo.rotation.z = tt * 1.3; R.halo2.rotation.y = -tt * 1.1;
      R.glow.material.opacity = (0.55 + 0.15 * p) * lit; R.light.intensity = 1.6 * lit; R.core.material.color.setHex(g.ok ? 0xe6dcff : 0x7a6fa8);
    }
    g.beam.material.opacity = (g.dark ? 0.05 : 0.07 + g.k * (0.2 + 0.1 * p)) * dim; g.ring.material.opacity *= dim; g.grp.scale.setScalar(1 + 0.04 * g.k * p);
  });
}
function computeMetrics() {
  refreshLow(); buildBeams();
  const NX = 36, NZ = 24; let lit = 0, total = 0, warm = 0, cool = 0, red = 0, green = 0, blue = 0; const bins = new Array(12).fill(0);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = (-1 + 2 * (i + .5) / NX) * (room.w / 2 - 0.4), z = (-1 + 2 * (j + .5) / NZ) * (room.d / 2 - 0.4); total++;
    const s = floorSample(x, z);
    const lum = .3 * s[0] + .59 * s[1] + .11 * s[2];
    if (lum < 0.045) continue; lit++;
    const mx = Math.max(s[0], s[1], s[2]), mn = Math.min(s[0], s[1], s[2]), d = mx - mn;
    if (s[0] > s[2] * 1.3) warm++; if (s[2] > s[0] * 1.15) cool++;
    if (d / mx > 0.3) {
      let hh; if (mx === s[0]) hh = ((s[1] - s[2]) / d + 6) % 6; else if (mx === s[1]) hh = (s[2] - s[0]) / d + 2; else hh = (s[0] - s[1]) / d + 4; hh *= 60;
      bins[Math.floor(hh / 30) % 12]++; if (hh < 15 || hh >= 345) red++; if (hh >= 75 && hh < 165) green++; if (hh >= 195 && hh < 255) blue++;
    }
  }
  const m = {
    cov: lit / total * 100, warm: lit ? warm / lit * 100 : 0, cool: lit ? cool / lit * 100 : 0,
    red: lit ? red / lit * 100 : 0, green: lit ? green / lit * 100 : 0, blue: lit ? blue / lit * 100 : 0,
    hues: bins.filter(b => lit && b / lit >= 0.03).length, objs: objs.filter(o => o.lit > 0.15).length, objcnt: objs.length, tgt: tgts.length ? evalTargets() : 0
  };
  return m;
}
let metrics = computeMetrics();

// ---------- sfide ----------
let mode = 'menu'; // menu | studio | chal
let chal = null;
function reqOk(r, m) { const v = m[r.k]; return r.max != null ? v <= r.max : v >= r.min; }
function fmtVal(k, v) { return (k === 'hues' || k === 'objs' || k === 'objcnt' || k === 'tgt') ? String(Math.round(v)) : Math.round(v) + '%'; }
function renderChal() {
  if (!chal) return;
  const ul = $('#chal-reqs'); ul.innerHTML = '';
  let all = true;
  chal.req.forEach(r => {
    const ok = reqOk(r, metrics); all = all && ok;
    const li = document.createElement('li'); li.className = ok ? 'ok' : '';
    const tgt = r.max != null ? '≤ ' + fmtVal(r.k, r.max) : '≥ ' + fmtVal(r.k, r.min);
    li.innerHTML = `<i>${ok ? '✓' : '○'}</i><span>${t('req.' + r.k)}</span><b>${fmtVal(r.k, metrics[r.k])} <small>/ ${tgt}</small></b>`;
    ul.appendChild(li);
  });
  const bs = chal.bonus.map(r => reqOk(r, metrics));
  $('#chal-bonus').textContent = '★'.repeat(1) + '  ' + chal.bonus.map((r, i) => (bs[i] ? '★' : '☆') + ' ' + t('req.' + r.k) + (r.max != null ? ' ≤ ' : ' ≥ ') + fmtVal(r.k, r.max != null ? r.max : r.min)).join('   ');
  const b = $('#b-deliver'); b.disabled = !all; b.title = all ? '' : t('deliver.no');
  chal.allOk = all; chal.bonusN = bs.filter(Boolean).length;
}
function startChal(id) {
  chal = CHALLENGES.find(c => c.id === id); mode = 'chal';
  Object.assign(room, { w: 16, d: 16, h: 10.5 }); Object.assign(roof, { on: false, cols: 2, rows: 2 }); wins = DEF(); applyWins();
  chal.start.forEach((p, i) => { designs[i] = preset(p, chal.seed + i * 13); paintAtlas(i, false); });
  clearObjs(); select(null); setTargets(chal.targets);
  chal.objs.forEach(o => addObj(o[0], o[1], o[2], o[3], 0, 1, o[4]));
  $('#time').value = chal.time; $('#time').disabled = !chal.timeFree; $('#time-lock').hidden = !!chal.timeFree; $('#az').value = 0;
  applyTime(chal.time, 0);
  enterGame(); $('#chal').hidden = false; $('#chal-name').textContent = t('ch.' + chal.id); $('#chal-brief').textContent = t('chb.' + chal.id);
  $('#mode').textContent = t('ch.' + chal.id);
  setHint(t('hint.chal')); lightDirty = true; metrics = computeMetrics(); renderChal(); updateTimeLabel(); resetHist();
}
function startStudio() {
  mode = 'studio'; chal = null; setTargets([]); $('#chal').hidden = true; $('#time').disabled = false; $('#time-lock').hidden = true;
  if (save.studio) { try { loadStudio(save.studio); } catch (e) { } } else { setDefaultScene(); }
  enterGame(); $('#mode').textContent = t('studio'); setHint(t('hint.studio')); updateTimeLabel(); resetHist();
}
function setDefaultScene() {
  Object.assign(room, { w: 16, d: 16, h: 10.5 }); Object.assign(roof, { on: false, cols: 2, rows: 2 }); wins = DEF(); applyWins();
  designs[0] = preset('rose', 11); designs[1] = preset('mosaic', 5); designs[2] = preset('floral', 7); for (let k = 3; k < ROOF0; k++) designs[k] = preset(k === 3 ? 'shards' : 'random', 21 + k * 11); for (let k = ROOF0; k < SLOTS; k++) { designs[k] = preset(['rose', 'mosaic', 'floral', 'shards'][k - ROOF0], 71 + k - ROOF0); designs[k].mask = 'rect'; }
  designs.forEach((_, i) => paintAtlas(i, false));
  clearObjs(); addObj('sphere', -4.4, -3.4, -1, 0, 1, 1.4); addObj('prism', 0, -3.0, -1, 0.9, 1, 1.6); addObj('lens', 4.3, -3.2, -1, 0, 1, 1.8); addObj('gem', 2.2, 0.6, 10, 0, 1, 0.9); addObj('pane', -2.4, 1.0, 2, 0.4);
  $('#time').value = 17; $('#az').value = 0; applyTime(17, 0);
}
function studioState() { return { v: 2, designs, wins: wins.map(w => [w.w, w.h, w.row]), room: [room.w, room.d, room.h], roof: [roof.on ? 1 : 0, roof.cols, roof.rows], objs: objs.map(o => [o.type, o.x, o.z, o.tint, o.rot, o.scl, o.y0, o.rx, o.rz]), time: +$('#time').value, az: +$('#az').value }; }
function loadStudio(s) {
  if (s.room) Object.assign(room, { w: s.room[0], d: s.room[1], h: s.room[2] }); else Object.assign(room, { w: 16, d: 16, h: 10.5 });
  if (s.roof) Object.assign(roof, { on: !!s.roof[0], cols: s.roof[1], rows: s.roof[2] }); else Object.assign(roof, { on: false, cols: 2, rows: 2 });
  wins = s.wins ? s.wins.slice(0, WLIM).map(w => ({ w: w[0], h: w[1], row: w[2] || 0 })) : DEF(); applyWins();
  s.designs.forEach((d, i) => { const k = !s.v && i >= 8 ? ROOF0 + i - 8 : i; if (k < SLOTS) { designs[k] = d; paintAtlas(k, false); } }); // salvataggi vecchi: i disegni del tetto erano negli slot 8-11
  clearObjs(); s.objs.forEach(o => addObj(...o)); // gli oggetti salvati restano entro la stanza
   $('#time').value = s.time; $('#az').value = s.az; applyTime(s.time, s.az);
}
let saveT = 0; function saveStudioSoon() { if (mode !== 'studio') return; clearTimeout(saveT); saveT = setTimeout(() => { save.studio = studioState(); persist(); }, 600); }

// ---------- salva / carica / reimposta la stanza (studio libero) ----------
function afterLoadScene() { select(null); ed.slot = 0; if (!$('#atelier').hidden) { buildAtelierUI(); markSlot(); drawEditor(false); } updateTimeLabel(); lightDirty = true; }
// ---------- annulla / ripeti: qualsiasi modifica a vetri, finestre, stanza e oggetti (ora e direzione restano com'e') ----------
const hist = { undo: [], redo: [], cur: null, pend: null, busy: false };
function histSnap(prev) {
  const s = studioState(), d = s.designs.map((x, i) => { const j = JSON.stringify(x); return prev && prev.d[i] === j ? prev.d[i] : j; });
  const r = JSON.stringify({ ...s, designs: 0, time: 0, az: 0 });
  return { d, r: prev && prev.r === r ? prev.r : r };
}
const histSame = (a, b) => a.r === b.r && a.d.length === b.d.length && a.d.every((x, i) => x === b.d[i]);
function updateHistUI() { ['#b-undo', '#b-undo2'].forEach(q => $(q).disabled = !hist.undo.length); ['#b-redo', '#b-redo2'].forEach(q => $(q).disabled = !hist.redo.length); }
function resetHist() { hist.cur = histSnap(); hist.undo = []; hist.redo = []; hist.pend = null; updateHistUI(); }
function histCommit(s) { hist.undo.push(hist.cur); if (hist.undo.length > 80) hist.undo.shift(); hist.cur = s; hist.redo = []; hist.pend = null; updateHistUI(); }
function histFlush() { if (!hist.cur) return; const s = histSnap(hist.cur); if (!histSame(s, hist.cur)) histCommit(s); hist.pend = null; }
setInterval(() => {
  if (hist.busy || !hist.cur || edDown || drag || gdrag || document.body.classList.contains('inmenu') || document.body.classList.contains('photo')) return;
  const s = histSnap(hist.cur);
  if (histSame(s, hist.cur)) { hist.pend = null; return; }
  if (hist.pend && histSame(s, hist.pend)) histCommit(s); else hist.pend = s;
}, 250);
function histApply(snap) {
  hist.busy = true;
  try {
    const s = { ...JSON.parse(snap.r), designs: snap.d.map(x => JSON.parse(x)) };
    Object.assign(room, { w: s.room[0], d: s.room[1], h: s.room[2] }); Object.assign(roof, { on: !!s.roof[0], cols: s.roof[1], rows: s.roof[2] });
    wins = s.wins.slice(0, WLIM).map(w => ({ w: w[0], h: w[1], row: w[2] || 0 })); applyWins();
    s.designs.forEach((d, k) => { if (k < SLOTS && JSON.stringify(designs[k]) !== snap.d[k]) { designs[k] = d; paintAtlas(k, false); } });
    clearObjs(); s.objs.forEach(o => addObj(...o)); select(null); lightDirty = true;
    if (!$('#atelier').hidden) { buildAtelierUI(); markSlot(); drawEditor(false); }
    hist.cur = histSnap(snap); hist.pend = null;
    if (mode === 'studio') saveStudioSoon();
  } finally { hist.busy = false; }
}
function histMove(from, to) { if (edDown || drag || gdrag) return; histFlush(); if (!hist[from].length) return; hist[to].push(hist.cur); const snap = hist[from].pop(); histApply(snap); updateHistUI(); A.remove(); }
const doUndo = () => histMove('undo', 'redo'), doRedo = () => histMove('redo', 'undo');
['#b-undo', '#b-undo2'].forEach(q => $(q).onclick = doUndo); ['#b-redo', '#b-redo2'].forEach(q => $(q).onclick = doRedo);
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))) return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); } else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); doRedo(); }
});
function stateCopy() { return JSON.parse(JSON.stringify(studioState())); }
function renderScene() {
  const box = $('#sc-slots'); box.innerHTML = ''; save.slots = save.slots || [null, null, null];
  for (let i = 0; i < 3; i++) {
    const sl = save.slots[i], row = document.createElement('div'); row.className = 'sc-row';
    const d = sl ? new Date(sl.t).toLocaleString(lang === 'it' ? 'it-IT' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' }) : t('sc.empty');
    row.innerHTML = `<div class="nm">${t('sc.slot')} ${i + 1}<small>${d}${sl ? ' · ' + sl.s.objs.length + ' ' + t('sc.objs') : ''}</small></div>`;
    const bs = document.createElement('button'); bs.className = 'btn small'; bs.textContent = t('sc.save'); bs.onclick = () => { save.slots[i] = { t: Date.now(), s: stateCopy() }; persist(); renderScene(); toast(t('sc.saved')); A.place(); };
    const bl = document.createElement('button'); bl.className = 'btn small'; bl.textContent = t('sc.load'); bl.disabled = !sl; bl.onclick = () => { loadStudio(JSON.parse(JSON.stringify(sl.s))); afterLoadScene(); saveStudioSoon(); $('#scene').hidden = true; toast(t('sc.loaded')); A.place(); };
    row.append(bs, bl); box.appendChild(row);
  }
}
function openScene() { renderScene(); const b = $('#sc-reset'); b.textContent = t('sc.reset'); b.classList.remove('warn'); $('#scene').hidden = false; }
$('#b-scene').onclick = openScene; $('#sc-close').onclick = () => $('#scene').hidden = true;
$('#sc-export').onclick = () => { const blob = new Blob([JSON.stringify({ app: 'vetrata', v: 1, state: stateCopy() })], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'vetrata-room.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
$('#sc-import').onclick = () => $('#sc-file').click();
$('#sc-file').addEventListener('change', () => {
  const f = $('#sc-file').files[0]; $('#sc-file').value = ''; if (!f) return;
  f.text().then(txt => { const j = JSON.parse(txt), s = j.state || j; if (!Array.isArray(s.designs) || !Array.isArray(s.objs)) throw 0; loadStudio(s); afterLoadScene(); saveStudioSoon(); $('#scene').hidden = true; toast(t('sc.loaded')); A.place(); }).catch(() => toast(t('sc.bad')));
});
let resetT = 0;
$('#sc-reset').onclick = () => { // doppio clic per confermare
  const b = $('#sc-reset');
  if (!b.classList.contains('warn')) { b.classList.add('warn'); b.textContent = t('sc.confirm'); clearTimeout(resetT); resetT = setTimeout(() => { b.classList.remove('warn'); b.textContent = t('sc.reset'); }, 3500); return; }
  clearTimeout(resetT); setDefaultScene(); afterLoadScene(); save.studio = null; saveStudioSoon(); $('#scene').hidden = true; toast(t('sc.done')); A.remove();
};
function enterGame() {
  $('#menu').hidden = true; $('#help').hidden = true; $('#result').hidden = true; document.body.classList.remove('inmenu');
  controls.autoRotate = false; document.body.classList.toggle('inchal', mode === 'chal'); document.body.classList.toggle('instudio', mode === 'studio');
  $('#chal').hidden = mode !== 'chal';
  lightDirty = true;
}
function showMenu() {
  mode = 'menu'; $('#menu').hidden = false; $('#scene').hidden = true; document.body.classList.remove('instudio'); document.body.classList.add('inmenu'); controls.autoRotate = true; closeAtelier(); setPhoto(false); buildLevelCards();
  if (!chal) { /* scena studio sullo sfondo */ if (!objs.length) setDefaultScene(); }
}
function buildLevelCards() {
  const box = $('#levels'); box.innerHTML = '';
  CHALLENGES.forEach((c, i) => {
    const s = save.stars[c.id] || 0; const locked = false;
    const b = document.createElement('button'); b.className = 'card'; b.innerHTML = `<span class="n">${i + 1}</span><b>${t('ch.' + c.id)}</b><small>${t('chs.' + c.id)}</small><span class="st">${'★'.repeat(s)}${'☆'.repeat(3 - s)}</span>`;
    b.onclick = () => { A.ensure(); A.click(); startChal(c.id); }; box.appendChild(b);
  });
}
function deliver() {
  if (!chal || !chal.allOk) return; const stars = 1 + chal.bonusN; A.win();
  save.stars[chal.id] = Math.max(save.stars[chal.id] || 0, stars); persist();
  $('#res-stars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars); $('#res-title').textContent = t('ch.' + chal.id);
  $('#res-sub').textContent = t('res.sub' + stars); $('#result').hidden = false;
  const idx = CHALLENGES.indexOf(chal); $('#b-next').hidden = idx >= CHALLENGES.length - 1;
}

// ---------- gizmo sugli oggetti: frecce = sposta (X/Y/Z), anelli = ruota (imbardata Y, beccheggio X, rollio Z) ----------
const gizmo = new THREE.Group(); gizmo.visible = false; scene.add(gizmo);
const GCOL = { x: 0xff6050, y: 0x7de07d, z: 0x5aa0ff };
const handles = [];
function gmat(c) { return new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false, toneMapped: false, fog: false }); }
function pickMat() { return new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false, depthWrite: false }); }
function addHandle(kind, ax, vis, pick, orient) {
  const g = new THREE.Group(); const mv = new THREE.Mesh(vis, gmat(GCOL[ax])), mp = new THREE.Mesh(pick, pickMat());
  mv.renderOrder = 999; mp.renderOrder = 998; mv.userData.h = mp.userData.h = { kind, ax, g, mv }; g.add(mv, mp); orient(g); gizmo.add(g); handles.push(mp); return g;
}
const rings = {}, arrows = {};
['x', 'y', 'z'].forEach(ax => {
  const o = (g) => { if (ax === 'x') g.rotation.z = -Math.PI / 2; else if (ax === 'z') g.rotation.x = Math.PI / 2; };
  const merged = mergeGeos([new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8).translate(0, 1.38, 0), new THREE.ConeGeometry(0.12, 0.3, 12).translate(0, 1.8, 0)]);
  arrows[ax] = addHandle('move', ax, merged, new THREE.CylinderGeometry(0.15, 0.15, 0.8, 8).translate(0, 1.55, 0), o);
  rings[ax] = addHandle('rot', ax, new THREE.TorusGeometry(1, 0.025, 8, 64), new THREE.TorusGeometry(1, 0.11, 6, 48), (g) => { if (ax === 'x') g.rotation.y = Math.PI / 2; else if (ax === 'y') g.rotation.x = Math.PI / 2; });
});
function mergeGeos(list) { const pos = [], idx = []; let off = 0; list.forEach(g => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i)); const ix = g.index; if (ix) for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off); off += p.count; }); const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); r.setIndex(idx); return r; }
function ringAxis(o, ax) { // asse di ogni anello nello schema di Eulero YXZ (anelli a cardano)
  if (ax === 'y') return new THREE.Vector3(0, 1, 0);
  const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), o.rot);
  if (ax === 'x') return new THREE.Vector3(1, 0, 0).applyQuaternion(qy);
  return new THREE.Vector3(0, 0, 1).applyQuaternion(objQ(o));
}
function updateGizmo() {
  const vis = !!selected && !document.body.classList.contains('photo') && $('#menu').hidden; gizmo.visible = vis; if (!vis) return;
  const o = selected, C = new THREE.Vector3(o.x, objCenterY(o), o.z); gizmo.position.copy(C);
  const s = camera.position.distanceTo(C) * 0.075; gizmo.scale.setScalar(s);
  // anelli orientati sui loro assi di cardano
  ['x', 'y', 'z'].forEach(ax => { const ra = ringAxis(o, ax); rings[ax].quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ra); });
  handles.forEach(h => { const d = h.userData.h; d.mv.material.opacity = (d === hot || (gdrag && gdrag.h === d)) ? 1 : 0.75; d.mv.material.color.setHex(GCOL[d.ax]).multiplyScalar((d === hot || (gdrag && gdrag.h === d)) ? 1.5 : 1); });
}
let hot = null, gdrag = null;
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
function axisParam(P0, A) { // parametro sull'asse (P0 + tA) del punto piu' vicino al raggio del mouse
  const D = ray.ray.direction, w0 = P0.clone().sub(ray.ray.origin), b = A.dot(D), d = A.dot(w0), e = D.dot(w0), den = 1 - b * b; if (den < 1e-3) return null; return (b * e - d) / den;
}
function ringAngle(C, ax) { const D = ray.ray.direction; if (Math.abs(D.dot(ax)) < 0.12) return null; const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(ax, C), p = new THREE.Vector3(); if (!ray.ray.intersectPlane(pl, p)) return null; p.sub(C); const u = Math.abs(ax.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(ax).normalize() : new THREE.Vector3(1, 0, 0).cross(ax).normalize(), v = new THREE.Vector3().crossVectors(ax, u); return Math.atan2(p.dot(v), p.dot(u)); }
function gizmoDown(e0) {
  if (!selected || !gizmo.visible) return false; const h = ray.intersectObjects(handles, false)[0]; if (!h) return false;
  const d = h.object.userData.h, o = selected, C = new THREE.Vector3(o.x, objCenterY(o), o.z);
  gdrag = { h: d, o, C, start: { x: o.x, y0: o.y0, z: o.z, rot: o.rot, rx: o.rx, rz: o.rz } };
  if (d.kind === 'move') { gdrag.s0 = axisParam(C, AX[d.ax]); } else {
    gdrag.axis = ringAxis(o, d.ax); gdrag.a0 = ringAngle(C, gdrag.axis);
    if (Math.abs(ray.ray.direction.dot(gdrag.axis)) < 0.35) { // anello visto di taglio: si ruota trascinando lungo la tangente sullo schermo
      const r = h.point.clone().sub(C), t = new THREE.Vector3().crossVectors(gdrag.axis, r).normalize(), sc = (p) => { const v = p.clone().project(camera); return new THREE.Vector2(v.x * innerWidth / 2, -v.y * innerHeight / 2); };
      const p0 = sc(C), p1 = sc(C.clone().add(r)), p2 = sc(C.clone().add(r).addScaledVector(t, 0.1)), tan = p2.sub(p1); const len = tan.length();
      const R = Math.max(30, sc(C.clone().add(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(gizmo.scale.x))).distanceTo(p0));
      gdrag.scr = { x: e0.x, y: e0.y, tx: tan.x / (len || 1), ty: tan.y / (len || 1), R };
      gdrag.a0 = null;
    }
  }
  controls.enabled = false; return true;
}
function gizmoMove(e) {
  const g = gdrag, o = g.o; if (g.h.kind === 'move') {
    const s = axisParam(g.C, AX[g.h.ax]); if (s == null || g.s0 == null) return; const dl = s - g.s0;
    if (g.h.ax === 'x') o.x = clamp(g.start.x + dl, -limX(), limX()); else if (g.h.ax === 'z') o.z = clamp(g.start.z + dl, -limZ(), limZ()); else o.y0 = clamp(g.start.y0 + dl, 0, 5);
  } else {
    let da; if (g.scr) da = ((e.clientX - g.scr.x) * g.scr.tx + (e.clientY - g.scr.y) * g.scr.ty) / g.scr.R; else { const a = ringAngle(g.C, g.axis); if (a == null || g.a0 == null) return; da = a - g.a0; da = Math.atan2(Math.sin(da), Math.cos(da)); } // continuo e normalizzato in [-pi, pi]
    const key = g.h.ax === 'x' ? 'rx' : g.h.ax === 'y' ? 'rot' : 'rz'; o[key] = g.start[key] + da; if (key !== 'rot') o[key] = clamp(o[key], -Math.PI, Math.PI);
  }
  syncObj(o); select(o); lightDirty = true;
}
function gizmoHover(e) { if (gdrag || !gizmo.visible) { hot = null; return; } setPtr(e); const h = ray.intersectObjects(handles, false)[0]; hot = h ? h.object.userData.h : null; canvas.style.cursor = hot ? 'pointer' : ''; }

// ---------- interazione 3D ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
let tool = 'sphere', tint = -1, drag = null, down = null;
function setPtr(e) { const r = canvas.getBoundingClientRect(); ptr.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ptr, camera); }
canvas.addEventListener('pointerdown', (e) => {
  if (!$('#menu').hidden) return; A.ensure(); setPtr(e); canvas.setPointerCapture(e.pointerId);
  down = { x: e.clientX, y: e.clientY, moved: false, btn: e.button };
  if (e.button !== 0 || document.body.classList.contains('photo')) return;
  if (gizmoDown(e)) return;
  const h = ray.intersectObjects(objGroup.children, false)[0];
  if (h) { const o = h.object.userData.obj; select(o); controls.enabled = false; ray.ray.intersectPlane(plane, hit); drag = { o, dx: o.x - hit.x, dz: o.z - hit.z }; }
});
canvas.addEventListener('pointermove', (e) => {
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) down.moved = true;
  if (gdrag) { setPtr(e); gizmoMove(e); return; }
  if (!down && e.pointerType === 'mouse') gizmoHover(e);
  if (!down && e.pointerType === 'mouse' && !hot && !$('#atelier').hidden) { setPtr(e); canvas.style.cursor = ray.intersectObjects(winMeshes.filter(m => m.visible), false).length ? 'pointer' : ''; }
  if (drag) { setPtr(e); if (ray.ray.intersectPlane(plane, hit)) { drag.o.x = clamp(hit.x + drag.dx, -limX(), limX()); drag.o.z = clamp(hit.z + drag.dz, -limZ(), limZ()); syncObj(drag.o); select(drag.o); lightDirty = true; } }
});
canvas.addEventListener('pointerup', (e) => {
  controls.enabled = true;
  if (gdrag) { gdrag = null; saveStudioSoon(); down = null; return; }
  if (drag) { drag = null; saveStudioSoon(); down = null; return; }
  if (down && !down.moved && down.btn === 0 && $('#menu').hidden && !document.body.classList.contains('photo')) {
    setPtr(e);
    if (!$('#atelier').hidden) { // con le vetrate aperte, un clic su una finestra (o su un pannello del tetto) la seleziona per la modifica
      const hw = ray.intersectObjects([...winMeshes.filter(m => m.visible), ...roofMeshes.filter(m => m.visible)], false)[0], fl = ray.ray.intersectPlane(plane, new THREE.Vector3());
      if (hw && (!fl || hw.distance < fl.distanceTo(ray.ray.origin))) {
        const wi = winMeshes.indexOf(hw.object); if (wi >= 0) { ed.win = wi; ed.slot = wi % WD; } else ed.slot = ROOF0 + (roofMeshes.indexOf(hw.object) % 4);
        markSlot(); drawEditor(false); A.click(); down = null; return;
      }
    }
    if (ray.ray.intersectPlane(plane, hit) && Math.abs(hit.x) < limX() + 0.2 && Math.abs(hit.z) < limZ() + 0.2) {
      const o = addObj(tool, hit.x, hit.z, tint, Math.random() * 6.28); if (o) { select(o); A.place(); saveStudioSoon(); } else toast(t('toast.max'));
    } else select(null);
  }
  down = null;
});
canvas.addEventListener('contextmenu', e => e.preventDefault());

// ---------- UI ----------
function setHint(s) { const h = $('#hint'); h.textContent = s; h.style.opacity = 1; clearTimeout(setHint.t); setHint.t = setTimeout(() => h.style.opacity = 0, 9000); }
function toast(s) { const e = $('#toast'); e.textContent = s; e.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => e.hidden = true, 2200); }
function updateTimeLabel() {
  const h = +$('#time').value; let hh = Math.floor(h), mm = Math.round((h - hh) * 60); if (mm === 60) { hh++; mm = 0; }
  const tt = $('#time-t'); if (document.activeElement !== tt) tt.value = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
  const lk = $('#time').disabled; tt.disabled = lk; $('#t-dec').disabled = lk; $('#t-inc').disabled = lk;
  $('#az-l').textContent = $('#az').value + '\u00b0';
}
function setHour(h) { if (!isFinite(h) || $('#time').disabled) { updateTimeLabel(); return; } h = Math.max(0, Math.min(24, Math.round(h * 60) / 60)); $('#time').value = h; applyTime(h, +$('#az').value); updateTimeLabel(); saveStudioSoon(); }
function parseHour(v) { v = v.trim().replace(',', '.'); let m = v.match(/^(\d{1,2})\s*[:hH]\s*(\d{1,2})?$/); if (m) return +m[1] + (m[2] ? +m[2] / 60 : 0); return /^\d{1,2}(\.\d+)?$/.test(v) ? +v : NaN; }
function buildToolbar() {
  const tb = $('#types'); tb.innerHTML = '';
  Object.keys(TYPES).forEach((k, i) => {
    const b = document.createElement('button'); b.className = 'tool' + (k === tool ? ' sel' : ''); b.dataset.k = k; b.innerHTML = `<kbd>${i + 1}</kbd><b>${t('t.' + k)}</b>`; b.onclick = () => { tool = k; A.click(); buildToolbar(); };
    tb.appendChild(b);
  });
  const sw = $('#tints'); sw.innerHTML = '';
  [-1, ...PALETTE.keys()].forEach(i => {
    const b = document.createElement('button'); b.className = 'sw' + (i === tint ? ' sel' : ''); b.title = i < 0 ? t('clear') : PALETTE[i][0]; b.style.background = i < 0 ? 'linear-gradient(135deg,#fff,#cfe3ff)' : PALETTE[i][1];
    b.onclick = () => { tint = i; if (selected) { selected.tint = i; syncObj(selected); lightDirty = true; saveStudioSoon(); } A.click(); buildToolbar(); }; sw.appendChild(b);
  });
}
$('#time').addEventListener('input', () => { applyTime(+$('#time').value, +$('#az').value); updateTimeLabel(); saveStudioSoon(); });
$('#t-dec').onclick = () => setHour(+$('#time').value - 1);
$('#t-inc').onclick = () => setHour(+$('#time').value + 1);
$('#time-t').addEventListener('keydown', e => { if (e.key === 'Enter') { setHour(parseHour(e.target.value)); e.target.blur(); } else if (e.key === 'Escape') { e.target.blur(); updateTimeLabel(); } e.stopPropagation(); });
$('#time-t').addEventListener('change', e => setHour(parseHour(e.target.value)));
$('#time-t').addEventListener('blur', () => updateTimeLabel());
$('#time-t').addEventListener('focus', e => e.target.select());
$('#az').addEventListener('input', () => { applyTime(+$('#time').value, +$('#az').value); updateTimeLabel(); saveStudioSoon(); });
$('#disp').checked = dispGain === 3;
$('#disp').addEventListener('change', () => { dispGain = $('#disp').checked ? 3 : 1; save.disp = dispGain === 3 ? 3 : 0; persist(); lightDirty = true; });
$('#rays').addEventListener('change', () => { rays = $('#rays').checked; if (rayPass) rayPass.uniforms.uRays.value = rays ? 1 : 0; });
$('#b-menu').onclick = () => { A.click(); showMenu(); };
$('#b-help').onclick = () => { $('#help').hidden = !$('#help').hidden; };
$('#help-close').onclick = () => { $('#help').hidden = true; };
$('#b-mute').onclick = () => { const m = !A.isMuted(); A.setMuted(m); save.muted = m; persist(); $('#b-mute').textContent = m ? '🔇' : '🔊'; };
$('#b-lang').onclick = () => { lang = lang === 'it' ? 'en' : 'it'; save.lang = lang; persist(); applyI18n(); buildToolbar(); buildLevelCards(); buildAtelierUI(); if (chal) { $('#chal-name').textContent = t('ch.' + chal.id); $('#chal-brief').textContent = t('chb.' + chal.id); renderChal(); } updateTimeLabel(); };
$('#m-studio').onclick = () => { A.ensure(); A.click(); startStudio(); };
$('#m-help').onclick = () => { $('#help').hidden = false; };
$('#b-deliver').onclick = deliver;
$('#b-retry').onclick = () => { $('#result').hidden = true; startChal(chal.id); };
$('#b-next').onclick = () => { $('#result').hidden = true; startChal(CHALLENGES[CHALLENGES.indexOf(chal) + 1].id); };
$('#b-res-menu').onclick = () => { $('#result').hidden = true; showMenu(); };
$('#b-res-photo').onclick = () => { $('#result').hidden = true; setPhoto(true); };
$('#b-photo').onclick = () => setPhoto(!document.body.classList.contains('photo'));
$('#b-shot').onclick = shot; $('#b-exitphoto').onclick = () => setPhoto(false);
function setPhoto(on) { document.body.classList.toggle('photo', !!on); if (on) { closeAtelier(); select(null); setHint(t('hint.photo')); } }
function shot() {
  composer.render(); canvas.toBlob(b => { if (!b) return; const a = document.createElement('a'); const d = new Date(), p = n => String(n).padStart(2, '0'); a.download = `vetrata-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`; a.href = URL.createObjectURL(b); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast(t('toast.shot')); }, 'image/png');
}
addEventListener('keydown', (e) => {
  if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.key !== 'Escape') return;
  const k = e.key.toLowerCase();
  if (k === 'escape') { if (document.body.classList.contains('photo')) setPhoto(false); else if (!$('#atelier').hidden) closeAtelier(); else if (!$('#help').hidden) $('#help').hidden = true; return; }
  if (!$('#menu').hidden) return;
  if (k >= '1' && k <= '7') { tool = Object.keys(TYPES)[+k - 1]; buildToolbar(); A.click(); }
  else if (k === 'p') setPhoto(!document.body.classList.contains('photo'));
  else if (k === 'v') { $('#atelier').hidden ? openAtelier() : closeAtelier(); }
  else if (k === 'h') $('#help').hidden = !$('#help').hidden;
  else if (k === 'g') { $('#rays').checked = !$('#rays').checked; $('#rays').dispatchEvent(new Event('change')); }
  else if (selected && (k === 'e' || k === 'q')) { selected.rot += (k === 'e' ? 1 : -1) * 0.2; syncObj(selected); lightDirty = true; saveStudioSoon(); }
  else if (selected && (k === '+' || k === '=' || k === ']')) { selected.scl = clamp(selected.scl * 1.1, .6, 1.8); syncObj(selected); select(selected); lightDirty = true; saveStudioSoon(); }
  else if (selected && (k === '-' || k === '[')) { selected.scl = clamp(selected.scl / 1.1, .6, 1.8); syncObj(selected); select(selected); lightDirty = true; saveStudioSoon(); }
  else if (selected && (k === 'r' || k === 'f')) { objAct(k === 'r' ? 'up' : 'dn'); }
  else if (selected && (k === 'delete' || k === 'backspace')) { removeObj(selected); A.remove(); saveStudioSoon(); }
});

function objAct(a) {
  if (!selected) return;
  if (a === 'rst') { selected.rx = 0; selected.rz = 0; } else if (a === 'rl') selected.rot -= 0.2; else if (a === 'rr') selected.rot += 0.2;
  else if (a === 'sm') selected.scl = clamp(selected.scl / 1.05, .6, 1.8); else if (a === 'sp') selected.scl = clamp(selected.scl * 1.05, .6, 1.8);
  else if (a === 'up') selected.y0 = clamp(selected.y0 + 0.1, 0, 5); else if (a === 'dn') selected.y0 = clamp(selected.y0 - 0.1, 0, 5);
  else if (a === 'del') { removeObj(selected); A.remove(); saveStudioSoon(); return; }
  syncObj(selected); select(selected); lightDirty = true; saveStudioSoon();
}
$$('#objbar [data-a]').forEach(b => {
  let iv = 0; const stop = () => { clearInterval(iv); iv = 0; };
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); objAct(b.dataset.a); if (b.dataset.a !== 'del') iv = setInterval(() => objAct(b.dataset.a), 60); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop));
});
// ---------- atelier ----------
const ed = { slot: 0, win: 0, dragS: -1, tool: 'paint', color: 0, drag: -1, raf: 0, fast: true };
const edC = $('#ed'), edX = edC.getContext('2d');
function openAtelier() { if ($('#menu').hidden === false) return; $('#atelier').hidden = false; document.body.classList.add('atelier'); openFrame(); markSlot(); drawEditor(false); }
function closeAtelier() { if ($('#atelier').hidden) return; setBig(false); $('#atelier').hidden = true; document.body.classList.remove('atelier'); winMats.forEach(m => m.uniforms.uSel.value = 0); roofMats.forEach(m => m.uniforms.uSel.value = 0); lightDirty = true; saveStudioSoon(); }
let fly = null; function flyTo(p, tg) { fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: p, t1: tg, k: 0 }; }
function edRefresh() { if (!dimsReady || $('#atelier').hidden) return; const d = panelDim(ed.slot); if (d.W !== ED.w || d.H !== ED.h) { setEdCanvas(); fitEd(); drawEditor(true); clearTimeout(edT); edT = setTimeout(() => drawEditor(false), 260); } }
function setEdCanvas() { const d = panelDim(ed.slot), S = ed.S || 1; ED.w = d.W; ED.h = d.H; if (edC.width !== d.W * S || edC.height !== d.H * S) { edC.width = d.W * S; edC.height = d.H * S; } edX.setTransform(S, 0, 0, S, 0, 0); }
function setBig(b, z) { // zoom dell'anteprima: 1 = normale, poi a tutto schermo x1, x2, x3 (con scorrimento)
  ed.big = b; ed.z = b ? (z || 1) : 1; $('#atelier').classList.toggle('big', b); document.body.classList.toggle('edbig', b); ed.S = !b ? 1 : ed.z > 1 ? 3 : 2; setEdCanvas();
  $('#ed-zoom').textContent = !b ? '⤢' : ed.z > 1 ? '×' + ed.z : '⤡';
  if (!$('#atelier').hidden) { fitEd(); drawEditor(false); }
}
function fitEd() { // l'anteprima segue le proporzioni della finestra (o del pannello del tetto) selezionata
  if ($('#atelier').hidden) return; let a = 0.5; if (ed.slot < ROOF0) { const w = wins[ed.win]; if (w) a = w.w / w.h; } else if (roof.on) a = rg.pw / rg.pd;
  a = clamp(a, 0.2, 8);
  if (ed.big) { const col = edC.parentElement.getBoundingClientRect(), aw = col.width - 12, ah = col.height - 12; if (aw <= 0 || ah <= 0) return; const w = Math.min(aw, ah * a) * (ed.z || 1); edC.style.aspectRatio = ''; edC.style.width = Math.round(w) + 'px'; edC.style.height = Math.round(w / a) + 'px'; return; }
  edC.style.width = edC.style.height = ''; edC.style.aspectRatio = '1/2'; const H0 = edC.offsetHeight, W0 = H0 / 2; if (!H0) return;
  const w = Math.min(W0 * (a > 0.5 ? 1 : 1), H0 * a, a > 0.5 ? W0 : 1e9); edC.style.aspectRatio = ''; edC.style.width = Math.round(w) + 'px'; edC.style.height = Math.round(w / a) + 'px';
}
addEventListener('resize', fitEd);
function markSlot() { winMats.forEach((m, i) => m.uniforms.uSel.value = ed.slot < ROOF0 && i === ed.win ? 1 : 0); roofMats.forEach((m, k) => m.uniforms.uSel.value = ROOF0 + k === ed.slot ? 1 : 0); $$('#slots .tool').forEach(b => b.classList.toggle('sel', b.dataset.r ? +b.dataset.s === ed.slot : ed.slot < ROOF0 && +b.dataset.s === ed.win)); { const n = wins.length, aw = wins.reduce((s, x) => s + x.w, 0) / n, ah = wins.reduce((s, x) => s + x.h, 0) / n; $('#aww').max = Math.max(WW_MIN + 0.5, room.w - 1.6); $('#aww').value = aw; $('#awh').max = Math.max(WH_MIN + 0.5, room.h - 1.8); $('#awh').value = ah; $('#aww-l').textContent = aw.toFixed(1); $('#awh-l').textContent = ah.toFixed(1); $('#wcount').textContent = n + '/' + WLIM; } $('#roof-on').checked = roof.on; $('#roof-c').value = roof.cols; $('#roof-r').value = roof.rows; $('#roof-cl').textContent = roof.cols; $('#roof-rl').textContent = roof.rows; $('#lead').value = designs[ed.slot].lead; $('#mask').value = designs[ed.slot].mask; const w = ed.slot < ROOF0 ? wins[ed.win] : null; if (w) { $('#ww').max = Math.max(WW_MIN + 0.5, room.w - 1.6); $('#ww').value = w.w; $('#wh').max = Math.max(WH_MIN + 0.5, room.h - 1.8); $('#wh').value = w.h; $('#wrow').value = w.row; } $('#ww-l').textContent = w ? w.w.toFixed(1) : '–'; $('#wh-l').textContent = w ? w.h.toFixed(1) : '–'; $$('#ww,#wh,#wrow,#b-wdel').forEach(e => e.disabled = !w); $('#tool-hint').textContent = t('th.' + ed.tool); $('#rw').value = room.w; $('#rd').value = room.d; $('#rh').value = room.h; $('#rw-l').textContent = room.w.toFixed(1); $('#rd-l').textContent = room.d.toFixed(1); $('#rh-l').textContent = room.h.toFixed(1); $('#b-wadd').disabled = wins.length >= WLIM; if (w) $('#wrow-l').textContent = w.row + 1; $('#b-wdel').disabled = wins.length <= 1; setEdCanvas(); fitEd(); }
function drawEditor(fast) {
  setEdCanvas(); const d = designs[ed.slot], dim = panelDim(ed.slot); const img = renderPanel(d, ed.big ? (fast ? 0.75 : ed.z > 1 ? 2 : 1.5) : (fast ? 0.5 : 1), dim);
  const tmp = drawEditor.tmp || (drawEditor.tmp = document.createElement('canvas')); tmp.width = img.width; tmp.height = img.height; tmp.getContext('2d').putImageData(img, 0, 0);
  edX.fillStyle = '#322d28'; edX.fillRect(0, 0, ED.w, ED.h); edX.imageSmoothingEnabled = true; edX.drawImage(tmp, 0, 0, ED.w, ED.h);
  drawOverlay();
  blitSlot(ed.slot, img, dim, fast); // pannello nell'atlante per l'anteprima 3D
}
function drawOverlay() {
  const d = designs[ed.slot];
  if (ed.tool === 'move' && d.shapes) d.shapes.forEach((S, k) => { edX.beginPath(); S.pts.forEach((q, i) => i ? edX.lineTo(q[0] * ED.w, q[1] * ED.h) : edX.moveTo(q[0] * ED.w, q[1] * ED.h)); edX.closePath(); edX.lineWidth = k === ed.dragS ? 3 : 1.5; edX.setLineDash([5, 4]); edX.strokeStyle = 'rgba(255,255,255,.8)'; edX.stroke(); edX.setLineDash([]); });
  if (ed.tool !== 'free') d.seeds.forEach((s, i) => { edX.beginPath(); edX.arc(s.x * ED.w, s.y * ED.h, i === ed.drag ? 6 : 4, 0, 6.283); edX.fillStyle = 'rgba(255,255,255,.85)'; edX.fill(); edX.lineWidth = 1.5; edX.strokeStyle = 'rgba(0,0,0,.65)'; edX.stroke(); });
  if (ed.path && ed.path.length > 1) { // tracciato in corso: linea piena + chiusura tratteggiata verso il punto di partenza
    const P = ed.path; edX.lineJoin = edX.lineCap = 'round'; edX.lineWidth = 3; edX.strokeStyle = PALETTE[ed.color][1]; edX.beginPath(); edX.moveTo(P[0][0] * ED.w, P[0][1] * ED.h); P.forEach(p => edX.lineTo(p[0] * ED.w, p[1] * ED.h)); edX.stroke();
    edX.lineWidth = 1.5; edX.strokeStyle = '#fff'; edX.stroke(); edX.setLineDash([6, 6]); edX.beginPath(); edX.moveTo(P[P.length - 1][0] * ED.w, P[P.length - 1][1] * ED.h); edX.lineTo(P[0][0] * ED.w, P[0][1] * ED.h); edX.stroke(); edX.setLineDash([]);
    edX.beginPath(); edX.arc(P[0][0] * ED.w, P[0][1] * ED.h, 6, 0, 6.283); edX.fillStyle = '#fff'; edX.fill();
  }
}
function schedEditor(fast) { ed.fast = fast; if (ed.raf) return; ed.raf = requestAnimationFrame(() => { ed.raf = 0; drawEditor(ed.fast); }); }
function edPos(e) { const r = edC.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / r.width, 0, 1), y: clamp((e.clientY - r.top) / r.height, 0, 1), k: ED.w / r.width }; }
function edApply(p, first) {
  const d = designs[ed.slot], n = nearestSeed(d, p.x, p.y, ED.w, ED.h);
  const sk = (ed.tool === 'paint' || ed.tool === 'erase') ? shapeAt(d, p.x, p.y) : -1;
  if (ed.tool === 'paint' && sk >= 0) { if (d.shapes[sk].c !== ed.color) { d.shapes[sk].c = ed.color; A.bloom(ed.color); schedEditor(true); } }
  else if (ed.tool === 'erase' && sk >= 0) { if (first) { d.shapes.splice(sk, 1); A.remove(); schedEditor(true); } }
  else if (ed.tool === 'paint') { if (n.i >= 0 && d.seeds[n.i].c !== ed.color) { d.seeds[n.i].c = ed.color; A.bloom(ed.color); schedEditor(true); } }
  else if (ed.tool === 'move') { if (first) { ed.dragS = -1; if (n.i >= 0 && n.d < 16 * p.k) ed.drag = n.i; else { const k = shapeAt(d, p.x, p.y); if (k >= 0) { ed.dragS = k; ed.sl = [p.x, p.y]; } } } else if (ed.dragS >= 0) { const S = d.shapes[ed.dragS]; if (S) { let dx = p.x - ed.sl[0], dy = p.y - ed.sl[1]; const xs = S.pts.map(q => q[0]), ys = S.pts.map(q => q[1]); dx = clamp(dx, -Math.min(...xs), 1 - Math.max(...xs)); dy = clamp(dy, -Math.min(...ys), 1 - Math.max(...ys)); S.pts.forEach(q => { q[0] += dx; q[1] += dy; }); ed.sl = [ed.sl[0] + dx, ed.sl[1] + dy]; schedEditor(true); } } else if (ed.drag >= 0) { d.seeds[ed.drag].x = p.x; d.seeds[ed.drag].y = p.y; schedEditor(true); } }
  else if (ed.tool === 'add') { if (first && d.seeds.length < 90) { d.seeds.push({ x: p.x, y: p.y, c: ed.color }); ed.drag = d.seeds.length - 1; A.place(); schedEditor(true); } else if (ed.drag >= 0) { d.seeds[ed.drag].x = p.x; d.seeds[ed.drag].y = p.y; schedEditor(true); } }
  else if (ed.tool === 'erase') { if (first && n.i >= 0 && d.seeds.length > (d.shapes && d.shapes.length ? 0 : 2)) { d.seeds.splice(n.i, 1); A.remove(); schedEditor(true); } }
}
let edDown = false;
edC.addEventListener('pointerdown', (e) => { edC.setPointerCapture(e.pointerId); A.ensure(); edDown = true; const p = edPos(e); if (ed.tool === 'free') { ed.path = [[p.x, p.y]]; return; } edApply(p, true); });
edC.addEventListener('pointermove', (e) => {
  if (!edDown) return; const p = edPos(e);
  if (ed.tool === 'free' && ed.path) { const q = ed.path[ed.path.length - 1]; if (Math.hypot((p.x - q[0]) * ED.w, (p.y - q[1]) * ED.h) > 3) { ed.path.push([p.x, p.y]); redrawBase(); } return; }
  edApply(p, false);
});
function redrawBase() { const tmp = drawEditor.tmp; if (!tmp) return; edX.fillStyle = '#322d28'; edX.fillRect(0, 0, ED.w, ED.h); edX.drawImage(tmp, 0, 0, ED.w, ED.h); drawOverlay(); }
function endFree() { // chiude il tracciato (se non e' gia' vicino al punto iniziale lo chiude con una retta) e crea il vetro
  const P = ed.path; ed.path = null; const d = designs[ed.slot]; d.shapes = d.shapes || [];
  const s = P && P.length > 4 ? cleanShape(P) : null;
  if (!s) { toast(t('toast.shape')); drawEditor(false); return; }
  if (d.shapes.length >= 60) { toast(t('toast.maxshape')); drawEditor(false); return; }
  d.shapes.push({ pts: s, c: ed.color }); A.place(); drawEditor(false); saveStudioSoon();
}
edC.addEventListener('pointerup', () => { if (!edDown) return; edDown = false; if (ed.tool === 'free' && ed.path) { endFree(); return; } ed.drag = -1; if (ed.dragS >= 0) { ed.dragS = -1; saveStudioSoon(); } drawEditor(false); });
edC.addEventListener('pointercancel', () => { edDown = false; ed.path = null; drawEditor(false); });
function buildAtelierUI() {
  const s = $('#slots'); s.innerHTML = '';
  if (ed.win >= wins.length) ed.win = wins.length - 1; if (ed.slot < ROOF0) ed.slot = ed.win % WD; if (ed.slot >= ROOF0 && (!roof.on || ed.slot - ROOF0 >= roof.cols * roof.rows)) ed.slot = 0;
  wins.forEach((_, i) => { const b = document.createElement('button'); b.className = 'tool' + (ed.slot < ROOF0 && i === ed.win ? ' sel' : ''); b.dataset.s = i; b.innerHTML = `<b>${t('window')} ${i + 1}</b>`; b.onclick = () => { ed.win = i; ed.slot = i % WD; markSlot(); drawEditor(false); A.click(); }; s.appendChild(b); });
  if (roof.on) for (let k = 0; k < Math.min(4, roof.cols * roof.rows); k++) { const i = ROOF0 + k, b = document.createElement('button'); b.className = 'tool' + (i === ed.slot ? ' sel' : ''); b.dataset.s = i; b.dataset.r = 1; b.innerHTML = `<b>${t('roof')} ${k + 1}</b>`; b.onclick = () => { ed.slot = i; markSlot(); drawEditor(false); A.click(); }; s.appendChild(b); }
  const tl = $('#edtools'); tl.innerHTML = '';
  ['free', 'paint', 'move', 'add', 'erase'].forEach(k => { const b = document.createElement('button'); b.className = 'tool' + (k === ed.tool ? ' sel' : ''); b.innerHTML = `<b>${({ free: '✎', paint: '◐', move: '✥', add: '＋', erase: '✕' })[k]} ${t('ed.' + k)}</b>`; b.onclick = () => { ed.tool = k; buildAtelierUI(); A.click(); }; tl.appendChild(b); });
  const p = $('#edpal'); p.innerHTML = '';
  PALETTE.forEach((c, i) => { const b = document.createElement('button'); b.className = 'sw' + (i === ed.color ? ' sel' : ''); b.style.background = c[1]; b.title = c[0]; b.onclick = () => { ed.color = i; A.bloom(i); buildAtelierUI(); }; p.appendChild(b); });
  const pr = $('#edpre'); pr.innerHTML = '';
  ['rose', 'shards', 'mosaic', 'floral', 'random'].forEach(k => { const b = document.createElement('button'); b.className = 'btn small'; b.textContent = t('pre.' + k); b.onclick = () => { const m = designs[ed.slot].mask; designs[ed.slot] = preset(k, (Math.random() * 1e9) | 0); if (k === 'shards' || k === 'mosaic' || k === 'floral') designs[ed.slot].mask = m === 'rose' ? 'arch' : m; markSlot(); drawEditor(false); A.place(); }; pr.appendChild(b); });
  const mk = $('#mask'); if (!mk.options.length) MASKS.forEach(m => { const o = document.createElement('option'); o.value = m; o.textContent = t('mask.' + m); mk.appendChild(o); }); else [...mk.options].forEach(o => o.textContent = t('mask.' + o.value));
}
// ---- immagine -> vetrata ----
let imgSrc = null, imgId = 0, imgT = 0;
function genFromImage(first) {
  if (!imgSrc) return; const old = designs[ed.slot], dim = panelDim(ed.slot);
  const d = imageToDesign(imgSrc, dim.lw, dim.lh, { pieces: +$('#img-n').value, mask: old.mask, lead: first ? 0.35 : old.lead, seed: imgId * 31 + 7 });
  if (!d) return; d.imgId = imgId; designs[ed.slot] = d; markSlot(); drawEditor(false); if (first) { toast(t('toast.imgdone')); A.place(); } saveStudioSoon();
}
async function loadImageFile(f) {
  if (!f || !/^image\//.test(f.type)) { toast(t('toast.imgbad')); return; }
  try { imgSrc = await createImageBitmap(f); }
  catch (e) { try { imgSrc = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(f); }); } catch (e2) { toast(t('toast.imgbad')); return; } }
  imgId++; genFromImage(true);
}
$('#b-img').onclick = () => $('#img-file').click();
$('#img-file').addEventListener('change', (e) => { loadImageFile(e.target.files[0]); e.target.value = ''; });
$('#img-n').addEventListener('input', () => { $('#img-nl').textContent = $('#img-n').value; clearTimeout(imgT); imgT = setTimeout(() => { if (imgSrc && designs[ed.slot].imgId === imgId) genFromImage(false); }, 140); });
{ const c = $('#ed'); c.addEventListener('dragover', (e) => e.preventDefault()); c.addEventListener('drop', (e) => { e.preventDefault(); loadImageFile(e.dataTransfer.files[0]); }); }
$('#lead').addEventListener('input', () => { designs[ed.slot].lead = +$('#lead').value; schedEditor(true); });
$('#lead').addEventListener('change', () => drawEditor(false));
$('#mask').addEventListener('change', () => { designs[ed.slot].mask = $('#mask').value; drawEditor(false); });
$('#b-copy').onclick = () => { const d = JSON.parse(JSON.stringify(designs[ed.slot])); wins.forEach((_, i) => { if (i < WD && i !== ed.slot) { designs[i] = JSON.parse(JSON.stringify(d)); paintAtlas(i, false); } }); toast(t('toast.copied')); A.place(); saveStudioSoon(); };
$('#b-clrseeds').onclick = () => { const d = designs[ed.slot]; d.seeds = []; drawEditor(false); A.remove(); saveStudioSoon(); };
const cw = () => (ed.slot < ROOF0 ? wins[ed.win] : null);
function winChanged() { clearTimeout(edT); edT = setTimeout(() => drawEditor(false), 260);  $('#ww-l').textContent = wins[ed.win].w.toFixed(1); $('#wh-l').textContent = wins[ed.win].h.toFixed(1); applyWins(); markSlot(); drawEditor(true); lightDirty = true; saveStudioSoon(); }
$('#ww').addEventListener('input', () => { if (!cw()) return; wins[ed.win].w = +$('#ww').value; winChanged(); });
$('#wrow').addEventListener('input', () => { if (!cw()) return; wins[ed.win].row = +$('#wrow').value; winChanged(); });
function setTab(n) { ed.tab = n; $$('.tab').forEach(b => b.classList.toggle('sel', b.dataset.tab === n)); $$('.tabp').forEach(p => p.hidden = p.dataset.p !== n); }
$$('.tab').forEach(b => b.onclick = () => { setTab(b.dataset.tab); A.click(); });
function roofChanged() { roof.on = $('#roof-on').checked; roof.cols = +$('#roof-c').value; roof.rows = +$('#roof-r').value; applyWins(); buildAtelierUI(); markSlot(); drawEditor(false); saveStudioSoon(); }
['#roof-on', '#roof-c', '#roof-r'].forEach(id => $(id).addEventListener('input', roofChanged));
function roomChanged() { room.w = +$('#rw').value; room.d = +$('#rd').value; room.h = +$('#rh').value; wins.forEach(w => { w.h = Math.min(w.h, Math.max(WH_MIN, room.h - 1.8)); }); applyWins(); markSlot(); saveStudioSoon(); }
['#rw', '#rd', '#rh'].forEach(id => { $(id).addEventListener('input', roomChanged); $(id).addEventListener('change', () => { openFrame(); }); });
function openFrame() { const ty = Math.tan(camera.fov * Math.PI / 360), need = Math.max((room.w / 2 + 1.5) / (ty * camera.aspect), (room.h / 2 + 1) / ty) * 0.9; flyTo(new THREE.Vector3(0, room.h * 0.5, Math.max(room.d / 2 + 4.5, need - room.d / 2)), new THREE.Vector3(0, room.h * 0.4, -room.d * 0.25)); }
$('#wh').addEventListener('input', () => { if (!cw()) return; wins[ed.win].h = +$('#wh').value; winChanged(); });
$('#b-wadd').onclick = () => { if (wins.length >= WLIM) return; const r = cw() ? cw().row : 0; const k = addWin(r); if (k < 0) return; ed.win = k; ed.slot = k % WD; if (k < WD) paintAtlas(k, false); buildAtelierUI(); markSlot(); drawEditor(false); A.place(); saveStudioSoon(); };
$('#b-wdel').onclick = () => { if (wins.length <= 1 || ed.slot >= ROOF0) return; if (wins.length > WD) wins.splice(ed.win, 1); else { wins.splice(ed.win, 1); designs.splice(ed.win, 1); designs.splice(ROOF0 - 1, 0, preset('random', (Math.random() * 1e9) | 0)); } applyWins(); designs.forEach((_, i) => paintAtlas(i, false)); ed.win = Math.min(ed.win, wins.length - 1); ed.slot = ed.win % WD; buildAtelierUI(); markSlot(); drawEditor(false); A.remove(); saveStudioSoon(); };
$('#b-wdist').onclick = () => { distribute(); applyWins(); markSlot(); lightDirty = true; A.place(); saveStudioSoon(); };
$('#aww').addEventListener('input', () => { const v = +$('#aww').value; wins.forEach(w => w.w = v); applyWins(); markSlot(); lightDirty = true; saveStudioSoon(); });
$('#awh').addEventListener('input', () => { const v = +$('#awh').value; wins.forEach(w => w.h = v); applyWins(); markSlot(); lightDirty = true; saveStudioSoon(); });
$('#ed-zoom').onclick = () => { if (!ed.big) setBig(true, 1); else if (ed.z === 1) setBig(true, 2); else if (ed.z === 2) setBig(true, 3); else setBig(false); A.click(); };
$('#ed-close').onclick = closeAtelier; $('#b-atelier').onclick = () => { $('#atelier').hidden ? openAtelier() : closeAtelier(); };

// ---------- loop ----------
let last = performance.now(), tAcc = 0, fAcc = 0, fN = 0, metT = 0, firstFrame = true, qCool = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now; U.uTime.value += dt;
  if (fly) { fly.k = Math.min(1, fly.k + dt * 1.6); const s = fly.k * fly.k * (3 - 2 * fly.k); camera.position.lerpVectors(fly.p0, fly.p1, s); controls.target.lerpVectors(fly.t0, fly.t1, s); if (fly.k >= 1) fly = null; }
  controls.update();
  updateObjUniforms();
  updateGizmo();
  if (selected) { selRing.position.x = selected.x; selRing.position.z = selected.z; selRing.material.opacity = 0.35 + 0.2 * Math.sin(now * 0.005); }
  if (rayPass) { const m = rayPass.uniforms.uInvVP.value; camera.updateMatrixWorld(); m.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); }
  metT += dt;
  if (lightDirty && metT > 0.12) { lightDirty = false; metT = 0; metrics = computeMetrics(); if (chal && mode === 'chal') renderChal(); A.setEnergy(clamp(metrics.cov / 40, 0, 1)); }
  animTargets(now, dt);
  composer.render(dt);
  // qualita' adattiva
  fAcc += dt; fN++; qCool -= dt;
  if (fAcc > 2.5) { const fps = fN / fAcc; fAcc = 0; fN = 0; if (fps < 26 && quality > 0 && qCool <= 0) { quality--; buildComposer(); qCool = 4; window.__q = quality; } }
  if (firstFrame) { firstFrame = false; $('#loading').hidden = true; window.__ready = true; }
}

// ---------- avvio ----------
applyI18n(); buildToolbar(); buildAtelierUI();
A.setMuted(!!save.muted); $('#b-mute').textContent = save.muted ? '🔇' : '🔊';
applyTime(17, 0); updateTimeLabel();
setDefaultScene();
buildComposer();
refreshLow(); metrics = computeMetrics();
showMenu();
window.__vt = { floorSample, setTargets, get tgts() { return tgts; }, roof, room, addWin, cleanShape, shapeAt, get ed() { return ed; }, get wins() { return wins; }, applyWins, proj(x, y, z) { const v = new THREE.Vector3(x, y, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, get gz() { return { p: gizmo.position.clone(), s: gizmo.scale.x }; }, prismDirs, setDisp(g) { dispGain = g; lightDirty = true; }, THREE, get beams() { return beams; }, select, objAct, measure: () => (metrics = computeMetrics()), setDesign(i, d) { designs[i] = d; paintAtlas(i, false); }, preset, CHALLENGES, reqOk, designs, objs, get metrics() { return metrics; }, startChal, startStudio, setPhoto, openAtelier, applyTime, get quality() { return quality; }, setQuality(q) { quality = q; buildComposer(); }, shot, addObj, sun };
requestAnimationFrame(frame);
