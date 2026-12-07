// ===== Cube model + CFOP solver (environment-agnostic) =====
const Cube = (() => {
  const FACES = 'URFDLB';
  // sticker geometry
  const POS = [], NRM = [];
  for (let f = 0; f < 6; f++) for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    let p, n;
    switch (f) {
      case 0: p = [c - 1, 1, r - 1]; n = [0, 1, 0]; break;      // U
      case 1: p = [1, 1 - r, 1 - c]; n = [1, 0, 0]; break;      // R
      case 2: p = [c - 1, 1 - r, 1]; n = [0, 0, 1]; break;      // F
      case 3: p = [c - 1, -1, 1 - r]; n = [0, -1, 0]; break;    // D
      case 4: p = [-1, 1 - r, c - 1]; n = [-1, 0, 0]; break;    // L
      case 5: p = [1 - c, 1 - r, -1]; n = [0, 0, -1]; break;    // B
    }
    POS.push(p); NRM.push(n);
  }
  const key = (p, n) => p.join(',') + '|' + n.join(',');
  const LOOK = {};
  for (let i = 0; i < 54; i++) LOOK[key(POS[i], NRM[i])] = i;
  const rotCW = (v, axis) => axis === 0 ? [v[0], v[2], -v[1]] : axis === 1 ? [-v[2], v[1], v[0]] : [v[1], -v[0], v[2]];
  function makePerm(axis, layers, quarterCW) {
    const to = new Array(54);
    for (let i = 0; i < 54; i++) {
      if (!layers.includes(POS[i][axis])) { to[i] = i; continue; }
      let p = POS[i], n = NRM[i];
      for (let k = 0; k < quarterCW; k++) { p = rotCW(p, axis); n = rotCW(n, axis); }
      to[i] = LOOK[key(p, n)];
    }
    return to;
  }
  // base move definitions: [axis, layers, cw-quarters for the clockwise move]
  const DEF = {
    U: [1, [1], 1], D: [1, [-1], 3], E: [1, [0], 3], u: [1, [1, 0], 1], d: [1, [-1, 0], 3], y: [1, [-1, 0, 1], 1],
    R: [0, [1], 1], L: [0, [-1], 3], M: [0, [0], 3], r: [0, [1, 0], 1], l: [0, [-1, 0], 3], x: [0, [-1, 0, 1], 1],
    F: [2, [1], 1], B: [2, [-1], 3], S: [2, [0], 1], f: [2, [1, 0], 1], b: [2, [-1, 0], 3], z: [2, [-1, 0, 1], 1],
  };
  const PERM = {};
  for (const m in DEF) {
    const [a, l, q] = DEF[m];
    PERM[m] = makePerm(a, l, q);
    PERM[m + '2'] = makePerm(a, l, (q * 2) % 4);
    PERM[m + "'"] = makePerm(a, l, (q * 3) % 4);
  }
  const norm = t => t.replace(/w/g, '').replace(/[’`]/g, "'").replace("2'", '2');
  const tokens = s => s.trim().split(/\s+/).filter(Boolean).map(t => {
    // Rw -> r style
    let m = t.replace(/[’`]/g, "'");
    if (/^[URFDLB]w/.test(m)) m = m[0].toLowerCase() + m.slice(2);
    return m.replace("2'", '2');
  });
  function apply(state, alg) {
    let s = state.slice();
    const list = Array.isArray(alg) ? alg : tokens(alg);
    for (const m of list) {
      const to = PERM[m];
      if (!to) throw new Error('Bad move ' + m);
      const n = new Array(54);
      for (let i = 0; i < 54; i++) n[to[i]] = s[i];
      s = n;
    }
    return s;
  }
  const SOLVED = Array.from({ length: 54 }, (_, i) => FACES[(i / 9) | 0]);
  const isSolved = s => { for (let f = 0; f < 6; f++) for (let k = 1; k < 9; k++) if (s[f * 9 + k] !== s[f * 9]) return false; return true; };
  const invert = alg => tokens(alg).reverse().map(m => m.endsWith("'") ? m.slice(0, -1) : m.endsWith('2') ? m : m + "'").join(' ');

  // piece structure
  const partners = i => { const res = []; for (let j = 0; j < 54; j++) if (j !== i && POS[j].join() === POS[i].join()) res.push(j); return res; };
  const EDGE_ST = [], CORN_ST = [];
  for (let i = 0; i < 54; i++) { const k = i % 9; if (k === 4) continue; (k % 2 ? EDGE_ST : CORN_ST).push(i); }
  const PART = []; for (let i = 0; i < 54; i++) PART[i] = partners(i);
  const eIdx = new Int16Array(54).fill(-1), cIdx = new Int16Array(54).fill(-1);
  EDGE_ST.forEach((s, k) => eIdx[s] = k); CORN_ST.forEach((s, k) => cIdx[s] = k);

  // search move set (face turns only)
  const FM = []; for (const f of 'URFDLB') for (const sfx of ['', '2', "'"]) FM.push(f + sfx);
  const EM = FM.map(m => EDGE_ST.map(s => eIdx[PERM[m][s]]));  // edge coord move tables
  const CM = FM.map(m => CORN_ST.map(s => cIdx[PERM[m][s]]));
  const faceOf = mi => (mi / 3) | 0; // 0U 1R 2F 3D 4L 5B
  const NO_D = FM.map((m, i) => i).filter(i => faceOf(i) !== 3);
  const ALL = FM.map((m, i) => i);
  const OPP = [3, 4, 5, 0, 1, 2];

  // find the sticker index (reference sticker) of the piece with given colors
  function findPiece(s, colors, ref) { // colors: array of face letters, ref: which colour is the reference
    for (let i = 0; i < 54; i++) {
      if (s[i] !== ref || i % 9 === 4) continue;
      const others = PART[i].map(j => s[j]).sort().join('');
      if (others === colors.filter(c => c !== ref).sort().join('') && PART[i].length === colors.length - 1) return i;
    }
    return -1;
  }
  const CROSS = [['D', 'F'], ['D', 'R'], ['D', 'B'], ['D', 'L']];
  const PAIRS = [ // corner colours, edge colours (edge ref = first)
    [['D', 'F', 'R'], ['F', 'R']], [['D', 'R', 'B'], ['B', 'R']], [['D', 'B', 'L'], ['B', 'L']], [['D', 'L', 'F'], ['F', 'L']],
  ];
  const crossCoords = s => CROSS.map(p => eIdx[findPiece(s, p, 'D')]);
  const pairCoords = s => PAIRS.map(([c, e]) => [cIdx[findPiece(s, c, 'D')], eIdx[findPiece(s, e, e[0])]]);
  const SOLVED_CROSS = crossCoords(SOLVED), SOLVED_PAIRS = pairCoords(SOLVED);

  // pruning tables
  let crossAll = null, crossNoD = null, pairTabs = null;
  function buildCross(moves) {
    const T = new Uint8Array(331776).fill(255);
    const idx = e => ((e[0] * 24 + e[1]) * 24 + e[2]) * 24 + e[3];
    let frontier = [SOLVED_CROSS.slice()]; T[idx(SOLVED_CROSS)] = 0; let d = 0;
    while (frontier.length) {
      const next = [];
      for (const e of frontier) for (const m of moves) {
        const n = [EM[m][e[0]], EM[m][e[1]], EM[m][e[2]], EM[m][e[3]]];
        const k = idx(n); if (T[k] === 255) { T[k] = d + 1; next.push(n); }
      }
      frontier = next; d++;
    }
    return T;
  }
  function buildPair(k, moves) {
    const T = new Uint8Array(576).fill(255);
    const [c0, e0] = SOLVED_PAIRS[k];
    let frontier = [[c0, e0]]; T[c0 * 24 + e0] = 0; let d = 0;
    while (frontier.length) {
      const next = [];
      for (const [c, e] of frontier) for (const m of moves) {
        const nc = CM[m][c], ne = EM[m][e];
        if (T[nc * 24 + ne] === 255) { T[nc * 24 + ne] = d + 1; next.push([nc, ne]); }
      }
      frontier = next; d++;
    }
    return T;
  }
  function init() {
    if (crossAll) return;
    crossAll = buildCross(ALL); crossNoD = buildCross(NO_D);
    pairTabs = [0, 1, 2, 3].map(k => buildPair(k, NO_D));
  }
  const cIndex = e => ((e[0] * 24 + e[1]) * 24 + e[2]) * 24 + e[3];

  function solveCross(s) {
    let e = crossCoords(s); const out = [];
    let d = crossAll[cIndex(e)];
    while (d > 0) {
      for (const m of ALL) {
        const n = e.map(x => EM[m][x]);
        if (crossAll[cIndex(n)] === d - 1) { out.push(FM[m]); e = n; d--; break; }
      }
    }
    return out;
  }

  // F2L: IDA* for one more pair, keeping cross + solved pairs
  function solveF2LStep(s, solvedSet, maxDepth = 14) {
    const cross0 = crossCoords(s), pairs0 = pairCoords(s);
    const remaining = [0, 1, 2, 3].filter(k => !solvedSet.includes(k));
    let nodes = 0;
    for (let depth = 0; depth <= maxDepth; depth++) {
      for (const target of remaining) {
        const goal = solvedSet.concat([target]);
        const path = [];
        const h = (cr, pr) => {
          let v = crossNoD[cIndex(cr)];
          for (const k of goal) { const t = pairTabs[k][pr[k][0] * 24 + pr[k][1]]; if (t > v) v = t; }
          return v;
        };
        const dfs = (cr, pr, g, lastFace) => {
          const hv = h(cr, pr);
          if (hv === 0) return true;
          if (g + hv > depth) return false;
          if (++nodes > 3e7) throw new Error('F2L search too long');
          for (const m of NO_D) {
            const f = faceOf(m);
            if (f === lastFace) continue;
            if (lastFace >= 0 && OPP[f] === lastFace && f > lastFace) continue;
            const ncr = [EM[m][cr[0]], EM[m][cr[1]], EM[m][cr[2]], EM[m][cr[3]]];
            const npr = pr.map(([c, e]) => [CM[m][c], EM[m][e]]);
            path.push(FM[m]);
            if (dfs(ncr, npr, g + 1, f)) return true;
            path.pop();
          }
          return false;
        };
        if (dfs(cross0, pairs0, 0, -1)) return { pair: target, moves: path.slice() };
      }
    }
    return null;
  }
  const isPairSolved = (s, k) => { const p = pairCoords(s)[k]; return p[0] === SOLVED_PAIRS[k][0] && p[1] === SOLVED_PAIRS[k][1]; };

  // Last-layer algorithm tables
  const OLL = {
    1: "R U2 R2 F R F' U2 R' F R F'", 2: "F R U R' U' F' f R U R' U' f'", 3: "f R U R' U' f' U' F R U R' U' F'", 4: "f R U R' U' f' U F R U R' U' F'",
    5: "r' U2 R U R' U r", 6: "r U2 R' U' R U' r'", 7: "r U R' U R U2 r'", 8: "r' U' R U' R' U2 r", 9: "R U R' U' R' F R2 U R' U' F'",
    10: "R U R' U R' F R F' R U2 R'", 11: "r U R' U R' F R F' R U2 r'", 12: "M' R' U' R U' R' U2 R U' R r'", 13: "F U R U' R2 F' R U R U' R'",
    14: "R' F R U R' F' R F U' F'", 15: "r' U' r R' U' R U r' U r", 16: "r U r' R U R' U' r U' r'", 17: "R U R' U R' F R F' U2 R' F R F'",
    18: "r U R' U R U2 r2 U' R U' R' U2 r", 19: "r' R U R U R' U' M' R' F R F'", 20: "r U R' U' M2 U R U' R' U' M'",
    21: "R U2 R' U' R U R' U' R U' R'", 22: "R U2 R2 U' R2 U' R2 U2 R", 23: "R2 D' R U2 R' D R U2 R", 24: "r U R' U' r' F R F'",
    25: "F' r U R' U' r' F R", 26: "R U2 R' U' R U' R'", 27: "R U R' U R U2 R'", 28: "r U R' U' r' R U R U' R'",
    29: "R U R' U' R U' R' F' U' F R U R'", 30: "F R' F R2 U' R' U' R U R' F2", 31: "R' U' F U R U' R' F' R", 32: "L U F' U' L' U L F L'",
    33: "R U R' U' R' F R F'", 34: "R U R2 U' R' F R U R U' F'", 35: "R U2 R2 F R F' R U2 R'", 36: "L' U' L U' L' U L U L F' L' F",
    37: "F R' F' R U R U' R'", 38: "R U R' U R U' R' U' R' F R F'", 39: "L F' L' U' L U F U' L'", 40: "R' F R U R' U' F' U R",
    41: "R U R' U R U2 R' F R U R' U' F'", 42: "R' U' R U' R' U2 R F R U R' U' F'", 43: "F' U' L' U L F", 44: "F U R U' R' F'",
    45: "F R U R' U' F'", 46: "R' U' R' F R F' U R", 47: "R' U' R' F R F' R' F R F' U R", 48: "F R U R' U' R U R' U' F'",
    49: "r U' r2 U r2 U r2 U' r", 50: "r' U r2 U' r2 U' r2 U r'", 51: "F U R U' R' U R U' R' F'", 52: "R U R' U R U' B U' B' R'",
    53: "r' U' R U' R' U R U' R' U2 r", 54: "r U R' U R U' R' U R U2 r'", 55: "R U2 R2 U' R U' R' U2 F R F'",
    56: "r U r' U R U' R' U R U' R' r U' r'", 57: "R U R' U' M' U R U' r'",
  };
  const PLL = {
    Aa: "x R' U R' D2 R U' R' D2 R2 x'", Ab: "x R2 D2 R U R' D2 R U' R x'", E: "x' R U' R' D R U R' D' R U R' D R U' R' D' x",
    F: "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R", Ga: "R2 U R' U R' U' R U' R2 U' D R' U R D'", Gb: "R' U' R U D' R2 U R' U R U' R U' R2 D",
    Gc: "R2 U' R U' R U R' U R2 U D' R U' R' D", Gd: "R U R' U' D R2 U' R U' R' U R' U R2 D'", H: "M2 U M2 U2 M2 U M2",
    Ja: "x R2 F R F' R U2 r' U r U2 x'", Jb: "R U R' F' R U R' U' R' F R2 U' R'", Na: "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
    Nb: "R' U R U' R' F' U' F R U R' F R' F' R U' R", Ra: "R U' R' U' R U R D R' U' R D' R' U2 R'", Rb: "R2 F R U R U' R' F' R U2 R' U2 R",
    T: "R U R' U' R' F R2 U' R' U' R U R' F'", Ua: "R U' R U R U R U' R' U' R2", Ub: "R2 U R U R' U' R' U' R' U R'",
    V: "R' U R' U' y R' F' R2 U' R' U R' F R F", Y: "F R U' R' U' R U R' F' R U R' U' R' F R F'", Z: "M' U M2 U M2 U M' U2 M2",
  };
  const AUF = ['', 'U', 'U2', "U'"];
  const ollDone = s => { for (let k = 0; k < 9; k++) if (s[k] !== s[4]) return false; return true; };
  // F2L intact check (bottom two layers solved relative to centres)
  const f2lDone = s => {
    for (let k = 27; k < 36; k++) if (s[k] !== s[31]) return false;
    for (const f of [1, 2, 4, 5]) for (let k = 3; k < 9; k++) if (s[f * 9 + k] !== s[f * 9 + 4]) return false;
    return true;
  };
  function solveOLL(s) {
    if (ollDone(s)) return { name: 'OLL skip', moves: [] };
    for (const a of AUF) for (const n in OLL) {
      const mv = (a ? a + ' ' : '') + OLL[n];
      if (ollDone(apply(s, mv))) return { name: 'OLL ' + n, moves: tokens(mv) };
    }
    return null;
  }
  function solvePLL(s) {
    for (const a of AUF) { if (isSolved(apply(s, a ? [a] : []))) return { name: a ? 'PLL skip (AUF only)' : 'PLL skip', moves: a ? [a] : [] }; }
    for (const a of AUF) for (const n in PLL) for (const b of AUF) {
      const mv = [a, PLL[n], b].filter(Boolean).join(' ');
      if (isSolved(apply(s, mv))) return { name: 'PLL ' + n, moves: tokens(mv) };
    }
    return null;
  }

  // merge adjacent same-layer moves inside a stage
  function simplify(list) {
    const out = [];
    const q = m => m.endsWith('2') ? 2 : m.endsWith("'") ? 3 : 1;
    for (const m of list) {
      const b = m.replace(/['2]/g, '');
      if (out.length && out[out.length - 1].replace(/['2]/g, '') === b) {
        const t = (q(out.pop()) + q(m)) % 4;
        if (t) out.push(b + ['', '', '2', "'"][t]);
      } else out.push(m);
    }
    return out;
  }

  // rotation that brings face X to D
  const TO_D = { D: '', U: 'x2', F: "x'", B: 'x', R: 'z', L: "z'" };

  // recolour state so stickers are named after the face whose centre has that colour
  function relabel(s) {
    const map = {}; for (let f = 0; f < 6; f++) map[s[f * 9 + 4]] = FACES[f];
    return s.map(c => map[c]);
  }

  // validate a state given as array of 54 colour labels (any 6 symbols)
  function validate(raw) {
    const errs = [];
    const counts = {}; raw.forEach(c => counts[c] = (counts[c] || 0) + 1);
    const centres = [0, 1, 2, 3, 4, 5].map(f => raw[f * 9 + 4]);
    if (new Set(centres).size !== 6) { errs.push('The six centre colours must all be different.'); return errs; }
    for (const c of centres) if (counts[c] !== 9) errs.push(`Colour ${c} appears ${counts[c] || 0} times (needs 9).`);
    if (errs.length) return errs;
    const s = relabel(raw);
    // cubie permutation / orientation
    const edgeNames = [], cornNames = [];
    const seen = new Set();
    for (let i = 0; i < 54; i++) {
      const k = i % 9; if (k === 4) continue;
      const pos = POS[i].join(); if (seen.has(pos)) continue; seen.add(pos);
      const st = [i, ...PART[i]]; const cols = st.map(j => s[j]);
      const name = cols.slice().sort().join('');
      if (new Set(cols).size !== cols.length || cols.some((c, idx) => cols.some((d, j2) => j2 !== idx && OPP[FACES.indexOf(c)] === FACES.indexOf(d))))
        { errs.push('A piece has impossible colour combination (' + cols.join('') + ').'); continue; }
      (st.length === 2 ? edgeNames : cornNames).push(name);
    }
    if (errs.length) return errs;
    const solvedE = new Set(), solvedC = new Set(); seen.clear();
    for (let i = 0; i < 54; i++) { if (i % 9 === 4) continue; const pos = POS[i].join(); if (seen.has(pos)) continue; seen.add(pos); const n = [i, ...PART[i]].map(j => SOLVED[j]).sort().join(''); (PART[i].length === 1 ? solvedE : solvedC).add(n); }
    const dupE = edgeNames.filter((n, i) => edgeNames.indexOf(n) !== i), dupC = cornNames.filter((n, i) => cornNames.indexOf(n) !== i);
    if (dupE.length || dupC.length || edgeNames.some(n => !solvedE.has(n)) || cornNames.some(n => !solvedC.has(n)))
      errs.push('Some pieces appear twice or are missing — check the colours.');
    if (errs.length) return errs;
    // orientation / parity via cubie arrays
    const cp = cubies(s);
    if (cp.co % 3) errs.push('A corner is twisted (corner orientation parity). Re-check stickers or the cube was reassembled wrongly.');
    if (cp.eo % 2) errs.push('An edge is flipped (edge orientation parity).');
    if (cp.ep !== cp.cpPar) errs.push('Two pieces are swapped (permutation parity).');
    return errs;
  }
  // corner/edge orientation sums and permutation parities
  function cubies(s) {
    const cornerSlots = [], edgeSlots = [];
    const seen = new Set();
    for (let i = 0; i < 54; i++) {
      if (i % 9 === 4) continue; const pos = POS[i].join(); if (seen.has(pos)) continue; seen.add(pos);
      const st = [i, ...PART[i]];
      (st.length === 2 ? edgeSlots : cornerSlots).push(st);
    }
    let co = 0, eo = 0; const cperm = [], eperm = [];
    const cNames = cornerSlots.map(st => st.map(j => SOLVED[j]).sort().join(''));
    const eNames = edgeSlots.map(st => st.map(j => SOLVED[j]).sort().join(''));
    for (const st of cornerSlots) {
      const ud = st.find(j => s[j] === 'U' || s[j] === 'D');
      const ref = st.find(j => SOLVED[j] === 'U' || SOLVED[j] === 'D');
      // twist: number of clockwise steps from ref sticker to ud sticker around corner
      if (ud !== ref) { co += twistDir(ref, ud); }
      cperm.push(cNames.indexOf(st.map(j => s[j]).sort().join('')));
    }
    for (const st of edgeSlots) {
      const cols = st.map(j => s[j]);
      // edge orientation: reference colour = U/D if present else F/B
      const refCol = cols.find(c => c === 'U' || c === 'D') || cols.find(c => c === 'F' || c === 'B');
      const refSlot = st.find(j => SOLVED[j] === 'U' || SOLVED[j] === 'D') ?? st.find(j => SOLVED[j] === 'F' || SOLVED[j] === 'B');
      if (s[refSlot] !== refCol) eo++;
      eperm.push(eNames.indexOf(cols.slice().sort().join('')));
    }
    const par = p => { let x = 0; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i] > p[j]) x ^= 1; return x; };
    return { co, eo, cpPar: par(cperm), ep: par(eperm) };
  }
  function twistDir(ref, other) {
    // clockwise order around corner (looking at the corner from outside): use triple product
    const p = POS[ref], a = NRM[ref], b = NRM[other];
    const cr = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = cr[0] * p[0] + cr[1] * p[1] + cr[2] * p[2];
    return dot > 0 ? 2 : 1;
  }

  // full CFOP solve. raw: 54 colour labels, crossFace: which face (by its centre colour label) to build cross on
  function solve(raw, crossColour) {
    init();
    let s = relabel(raw);
    const faceIdx = raw.findIndex((c, i) => i % 9 === 4 && c === crossColour);
    const crossFace = FACES[(faceIdx / 9) | 0];
    const stages = [];
    const rot = TO_D[crossFace];
    if (rot) { stages.push({ stage: 'Inspection', name: 'Hold cube: cross face down', moves: [rot] }); s = apply(s, rot); }
    s = relabel(s);
    const cross = solveCross(s);
    stages.push({ stage: 'Cross', name: 'Cross', moves: cross });
    s = apply(s, cross);
    const solved = [];
    for (let k = 0; k < 4; k++) if (isPairSolved(s, k)) solved.push(k);
    const slotNames = ['FR', 'BR', 'BL', 'FL'];
    let n = 1;
    while (solved.length < 4) {
      const r = solveF2LStep(s, solved);
      if (!r) throw new Error('F2L failed');
      s = apply(s, r.moves); solved.push(r.pair);
      for (let k = 0; k < 4; k++) if (!solved.includes(k) && isPairSolved(s, k)) solved.push(k);
      stages.push({ stage: 'F2L', name: `F2L pair ${n++} (${slotNames[r.pair]} slot)`, moves: simplify(r.moves) });
    }
    const o = solveOLL(s); if (!o) throw new Error('OLL case not found');
    s = apply(s, o.moves); stages.push({ stage: 'OLL', name: o.name, moves: simplify(o.moves) });
    const p = solvePLL(s); if (!p) throw new Error('PLL case not found');
    s = apply(s, p.moves); stages.push({ stage: 'PLL', name: p.name, moves: simplify(p.moves) });
    if (!isSolved(s)) throw new Error('Internal: not solved');
    const turnCount = stages.reduce((a, st) => a + st.moves.filter(m => !/^[xyz]/.test(m)).length, 0);
    return { stages, turnCount };
  }

  function randomScramble(n = 25) {
    const out = []; let last = -1;
    while (out.length < n) { const m = (Math.random() * 18) | 0; if (faceOf(m) === last) continue; last = faceOf(m); out.push(FM[m]); }
    return out.join(' ');
  }

  return { FACES, SOLVED, apply, tokens, invert, isSolved, solve, validate, randomScramble, init, OLL, PLL, ollDone, f2lDone, relabel, PERM };
})();
if (typeof module !== 'undefined') module.exports = Cube;
