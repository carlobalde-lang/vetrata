// Commissioni a puzzle. Ogni livello ha una sua idea:
//  tgt = anelli di luce sul pavimento (h: tinta | 'any' | 'dark'; t: ora del sole in cui devono essere accesi)
//  timeFree = il cursore dell'ora e' libero (il sole si sposta e la stessa vetrata proietta in punti diversi)
export const CHALLENGES = [
  // 1 - tutorial: tre anelli, due gia' accesi, uno da ridipingere
  { id: 'raggio', time: 6.4, seed: 101, start: ['mosaic', 'shards', 'floral'], objs: [],
    targets: [{ h: 'green', x: -1.2, z: -2.5, r: 0.55 }, { h: 'gold', x: -5.75, z: -2.5, r: 0.4 }, { h: 'blue', x: -4.7, z: -1, r: 0.55 }],
    req: [{ k: 'tgt', min: 3 }], bonus: [{ k: 'cov', min: 28 }, { k: 'hues', min: 5 }] },
  // 2 - ripitturare i vetri
  { id: 'semaforo', time: 10, seed: 707, start: ['shards', 'mosaic', 'shards'], objs: [],
    targets: [{ h: 'red', x: -4.5, z: -3, r: 0.6 }, { h: 'gold', x: 0, z: -4, r: 0.6 }, { h: 'green', x: 4.5, z: -2.5, r: 0.6 }],
    req: [{ k: 'tgt', min: 3 }], bonus: [{ k: 'cov', max: 16 }, { k: 'objcnt', max: 0 }] },
  // 3 - il sole si muove: ogni anello vale solo alla sua ora
  { id: 'meridiana', time: 12, timeFree: true, seed: 1001, start: ['shards', 'shards', 'shards'], objs: [],
    targets: [{ h: 'gold', x: -1, z: -5.5, r: 0.55, t: 12 }, { h: 'blue', x: -5.8, z: -5.2, r: 0.55, t: 12 },
      { h: 'gold', x: 0, z: 1, r: 0.55, t: 8 }, { h: 'violet', x: -1.25, z: -1.3, r: 0.55, t: 8 },
      { h: 'green', x: -4, z: -3, r: 0.55, t: 16 }, { h: 'red', x: 5, z: -1.5, r: 0.55, t: 16 }],
    req: [{ k: 'tgt', min: 6 }], bonus: [{ k: 'objcnt', max: 0 }, { k: 'hues', min: 5 }] },
  // 4 - tenere al buio la reliquia
  { id: 'reliquia', time: 10, seed: 808, start: ['rose', 'mosaic', 'rose'], objs: [],
    targets: [{ h: 'dark', x: 0, z: -3.5, r: 0.7 }, { h: 'gold', x: -4.5, z: -3.5, r: 0.6 }, { h: 'blue', x: 4.5, z: -4.5, r: 0.6 }, { h: 'red', x: 0, z: -5.5, r: 0.6 }],
    req: [{ k: 'tgt', min: 4 }], bonus: [{ k: 'hues', min: 4 }, { k: 'objcnt', max: 1 }] },
  // 5 - notte: luce fredda, anelli freddi e due vetri posati
  { id: 'notte', time: 23, seed: 203, start: ['floral', 'mosaic', 'shards'], objs: [],
    targets: [{ h: 'blue', x: 0, z: -0.5, r: 0.55 }, { h: 'violet', x: -5.2, z: -6, r: 0.55 }, { h: 'cyan', x: -5.8, z: -4, r: 0.5 }, { h: 'cyan', x: 5.3, z: -2.5, r: 0.5 }],
    req: [{ k: 'tgt', min: 4 }, { k: 'objcnt', min: 2 }], bonus: [{ k: 'cov', min: 22 }, { k: 'blue', min: 40 }] },
  // 6 - sei tinte, sei note
  { id: 'sinfonia', time: 9.5, seed: 917, start: ['shards', 'shards', 'mosaic'], objs: [],
    targets: [{ h: 'violet', x: -4.5, z: -5, r: 0.55 }, { h: 'red', x: -5.5, z: -3, r: 0.55 }, { h: 'green', x: -1, z: -5.5, r: 0.55 }, { h: 'blue', x: -1, z: -3.5, r: 0.55 }, { h: 'cyan', x: 4.5, z: -1, r: 0.55 }, { h: 'gold', x: -6, z: -1.5, r: 0.55 }],
    req: [{ k: 'tgt', min: 6 }], bonus: [{ k: 'cov', min: 30 }, { k: 'objcnt', max: 0 }] },
  // 7 - cattedrale: tanta luce e cinque anelli
  { id: 'cattedrale', time: 9, seed: 505, start: ['rose', 'mosaic', 'rose'], objs: [],
    targets: [{ h: 'red', x: -0.5, z: -5.5, r: 0.55 }, { h: 'green', x: -4.2, z: -3, r: 0.55 }, { h: 'blue', x: -0.8, z: 1.5, r: 0.55 }, { h: 'gold', x: 4.5, z: -1, r: 0.55 }, { h: 'violet', x: 3.8, z: -2.5, r: 0.55 }],
    req: [{ k: 'tgt', min: 5 }, { k: 'cov', min: 25 }], bonus: [{ k: 'hues', min: 7 }, { k: 'cov', min: 32 }] },
  // 8 - finale: sole in movimento e una reliquia che deve restare al buio a mezzogiorno
  { id: 'eclissi', time: 12, timeFree: true, seed: 1313, start: ['rose', 'shards', 'mosaic'], objs: [],
    targets: [{ h: 'dark', x: 0, z: -5, r: 0.55, t: 12 }, { h: 'gold', x: -5.3, z: -5, r: 0.55, t: 12 }, { h: 'red', x: 5.5, z: -5, r: 0.55, t: 12 },
      { h: 'blue', x: -5.5, z: -1.5, r: 0.55, t: 16 }, { h: 'cyan', x: 5.6, z: -1.5, r: 0.55, t: 16 }, { h: 'violet', x: 0, z: 1, r: 0.55, t: 8 }],
    req: [{ k: 'tgt', min: 6 }], bonus: [{ k: 'objcnt', max: 0 }, { k: 'hues', min: 6 }] },
  // 9 - arcobaleno: sei colori ad arco, due anelli per finestra
  { id: 'arcobaleno', time: 11, seed: 1111, start: ['rose', 'mosaic', 'shards'], objs: [],
    targets: [{ h: 'red', x: -5.6, z: -4.3, r: 0.55 }, { h: 'gold', x: -3.6, z: -5.3, r: 0.55 }, { h: 'green', x: -1, z: -6.2, r: 0.55 }, { h: 'cyan', x: 1, z: -6.2, r: 0.55 }, { h: 'blue', x: 3.6, z: -5.3, r: 0.55 }, { h: 'violet', x: 5.6, z: -4.3, r: 0.55 }],
    req: [{ k: 'tgt', min: 6 }], bonus: [{ k: 'hues', min: 7 }, { k: 'objcnt', max: 0 }] },
  // 10 - tre reliquie da tenere al buio (serve il vetro Nero)
  { id: 'reliquie', time: 10, seed: 1212, start: ['mosaic', 'rose', 'mosaic'], objs: [],
    targets: [{ h: 'dark', x: -4.6, z: -4.5, r: 0.7 }, { h: 'dark', x: 0, z: -3.5, r: 0.7 }, { h: 'dark', x: 4.6, z: -5, r: 0.7 }, { h: 'gold', x: -4.6, z: -2, r: 0.6 }, { h: 'blue', x: 0, z: -6, r: 0.6 }, { h: 'red', x: 4.6, z: -2.5, r: 0.6 }],
    req: [{ k: 'tgt', min: 6 }], bonus: [{ k: 'hues', min: 5 }, { k: 'objcnt', max: 0 }] },
  // 11 - quadrante: cinque ore, cinque colori; due anelli dividono la stessa finestra
  { id: 'quadrante', time: 12, timeFree: true, seed: 1414, start: ['shards', 'mosaic', 'shards'], objs: [],
    targets: [{ h: 'gold', x: -4.6, z: 2.04, r: 0.55, t: 8 }, { h: 'green', x: -0.7, z: -3.8, r: 0.55, t: 10 }, { h: 'red', x: 4.6, z: -5.64, r: 0.55, t: 12 }, { h: 'blue', x: 0.9, z: -4.27, r: 0.55, t: 14 }, { h: 'violet', x: -4.2, z: -4.46, r: 0.55, t: 16 }],
    req: [{ k: 'tgt', min: 5 }], bonus: [{ k: 'objcnt', max: 0 }, { k: 'hues', min: 6 }] },
  // 12 - luce precisa: cinque anelli ma quasi tutto il pavimento deve restare al buio
  { id: 'precisione', time: 10, seed: 1515, start: ['floral', 'shards', 'mosaic'], objs: [],
    targets: [{ h: 'red', x: -4.6, z: -3.2, r: 0.6 }, { h: 'violet', x: -4.4, z: -6.2, r: 0.6 }, { h: 'gold', x: 0, z: -4.5, r: 0.6 }, { h: 'green', x: 0.2, z: -1.8, r: 0.6 }, { h: 'blue', x: 4.6, z: -4, r: 0.6 }],
    req: [{ k: 'tgt', min: 5 }, { k: 'cov', max: 12 }], bonus: [{ k: 'cov', max: 7 }, { k: 'objcnt', max: 0 }] },
];
