// geometry.ts — the cube, derived from 3D facelet geometry.
//
// A facelet is a (3D point, outward normal) pair. Faces are U, R, F, D, L, B
// with normals +y, +x, +z, -y, -x, -z. Within a face, facelets are read row by
// row as the face is seen from outside, U up for the side faces, F at the
// bottom of U's picture and at the top of D's. That fixes every facelet's 3D
// position; a face turn is a -90 degree rotation about the face normal
// (clockwise as seen from outside), which permutes facelets. The cubie
// (corner/edge permutation + orientation) form of each turn is derived from
// those facelet permutations by parsing the turned solved cube — nothing
// about the turns is taken from any table.

export const FACES = 'URFDLB';

// In-face (row, col) -> 3D position, one function per face.
const FACE_POS: ((r: number, c: number) => [number, number, number])[] = [
  (r, c) => [c - 1, 1, r - 1], // U: top row is the B side, bottom row the F side
  (r, c) => [1, 1 - r, 1 - c], // R: left column is the F side, right the B side
  (r, c) => [c - 1, 1 - r, 1], // F
  (r, c) => [c - 1, -1, 1 - r], // D: top row is the F side
  (r, c) => [-1, 1 - r, c - 1], // L: left column is the B side, right the F side
  (r, c) => [1 - c, 1 - r, -1], // B: left column is the R side, right the L side
];

// Face normals in FACES order: U, R, F, D, L, B.
export const FACE_NORMALS: [number, number, number][] = [
  [0, 1, 0],
  [1, 0, 0],
  [0, 0, 1],
  [0, -1, 0],
  [-1, 0, 0],
  [0, 0, -1],
];

export const POS: [number, number, number][] = [];
export const NORM: [number, number, number][] = [];
for (let f = 0; f < 6; f++) {
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      POS.push(FACE_POS[f](r, c));
      NORM.push(FACE_NORMALS[f]);
    }
  }
}

const faceletKey = (p: [number, number, number], n: [number, number, number]): string =>
  p[0] + ',' + p[1] + ',' + p[2] + '|' + n[0] + ',' + n[1] + ',' + n[2];

export const FACELET_INDEX = new Map<string, number>();
for (let i = 0; i < 54; i++) FACELET_INDEX.set(faceletKey(POS[i], NORM[i]), i);

const faceOfNormal = (n: [number, number, number]): string =>
  n[0] === 1 ? 'R' : n[0] === -1 ? 'L' : n[1] === 1 ? 'U' : n[1] === -1 ? 'D' : n[2] === 1 ? 'F' : 'B';

// Corner positions in order URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB.
export const CORNER_POS: [number, number, number][] = [
  [1, 1, 1], [-1, 1, 1], [-1, 1, -1], [1, 1, -1],
  [1, -1, 1], [-1, -1, 1], [-1, -1, -1], [1, -1, -1],
];
// Edge positions in order UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR.
export const EDGE_POS: [number, number, number][] = [
  [1, 1, 0], [0, 1, 1], [-1, 1, 0], [0, 1, -1],
  [1, -1, 0], [0, -1, 1], [-1, -1, 0], [0, -1, -1],
  [1, 0, 1], [-1, 0, 1], [-1, 0, -1], [1, 0, -1],
];

// Corner facelets: [primary U/D facelet, then the two side facelets in
// clockwise order as seen from outside the corner]. The clockwise cycles
// around the primary axis are B,R,F,L for U corners and F,R,B,L for D ones.
const CYCLE_U: [number, number, number][] = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
const CYCLE_D: [number, number, number][] = [[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]];

function cornerFacelets(p: [number, number, number]): [number, number, number] {
  const sy = Math.sign(p[1]);
  const cyc = sy === 1 ? CYCLE_U : CYCLE_D;
  const sides = cyc.filter(
    (n) => (n[0] !== 0 && Math.sign(p[0]) === n[0]) || (n[2] !== 0 && Math.sign(p[2]) === n[2]),
  );
  const same = (a: [number, number, number], b: [number, number, number]): boolean =>
    a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  // The two sides are consecutive in the cycle; order so sides[1] follows sides[0].
  let s0 = sides[0];
  let s1 = sides[1];
  const i0 = cyc.findIndex((n) => same(n, s0));
  if (!same(cyc[(i0 + 1) % 4], s1)) {
    s0 = sides[1];
    s1 = sides[0];
  }
  const at = (n: [number, number, number]): number => {
    const v = FACELET_INDEX.get(faceletKey(p, n));
    return v === undefined ? -1 : v;
  };
  return [at([0, sy, 0]), at(s0), at(s1)];
}

// Edge facelets: [primary facelet, other facelet]; primary is U/D when the
// edge touches U/D, else F/B (the middle-slice edges).
function edgeFacelets(p: [number, number, number]): [number, number] {
  const ns: [number, number, number][] = [];
  for (let a = 0; a < 3; a++) {
    if (p[a] !== 0) {
      const n: [number, number, number] = [0, 0, 0];
      n[a] = Math.sign(p[a]);
      ns.push(n);
    }
  }
  const prim = ns.find((n) => n[1] !== 0) || ns.find((n) => n[2] !== 0) || ns[0];
  const other = ns.find((n) => n !== prim) || ns[0];
  const at = (n: [number, number, number]): number => {
    const v = FACELET_INDEX.get(faceletKey(p, n));
    return v === undefined ? -1 : v;
  };
  return [at(prim), at(other)];
}

export const CORNER_FACELET: [number, number, number][] = CORNER_POS.map(cornerFacelets);
export const EDGE_FACELET: [number, number][] = EDGE_POS.map(edgeFacelets);
export const CORNER_COLOR: string[] = CORNER_FACELET.map((f) =>
  f.map((j) => faceOfNormal(NORM[j])).join(''),
);
export const EDGE_COLOR: string[] = EDGE_FACELET.map((f) =>
  f.map((j) => faceOfNormal(NORM[j])).join(''),
);

export const SOLVED_FACELETS = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

/** A cube in cubie form: cp/co (8 corners), ep/eo (12 edges). */
export interface CubieState {
  cp: number[];
  co: number[];
  ep: number[];
  eo: number[];
}

export function identityState(): CubieState {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7],
    co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function cloneState(s: CubieState): CubieState {
  return { cp: s.cp.slice(), co: s.co.slice(), ep: s.ep.slice(), eo: s.eo.slice() };
}

export function isSolvedState(s: CubieState): boolean {
  for (let i = 0; i < 8; i++) if (s.cp[i] !== i || s.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (s.ep[i] !== i || s.eo[i] !== 0) return false;
  return true;
}

/** The facelet string of a cubie state. */
export function toFacelets(s: CubieState): string {
  const out: string[] = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) {
      out[CORNER_FACELET[i][(n + s.co[i]) % 3]] = CORNER_COLOR[s.cp[i]][n];
    }
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) {
      out[EDGE_FACELET[i][(n + s.eo[i]) % 2]] = EDGE_COLOR[s.ep[i]][n];
    }
  }
  return out.join('');
}

/** The cubie state a facelet string names, or null when it names no cube. */
export function parseFacelets(s: string): CubieState | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = identityState();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex(
      (cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2,
    );
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

// -90 degree rotation about a unit axis (clockwise as seen from outside,
// i.e. from the tip of the axis). One formula per axis direction.
function rotAbout(axis: [number, number, number]): (p: [number, number, number]) => [number, number, number] {
  if (axis[0] === 1) return (p) => [p[0], p[2], -p[1]];
  if (axis[0] === -1) return (p) => [p[0], -p[2], p[1]];
  if (axis[1] === 1) return (p) => [-p[2], p[1], p[0]];
  if (axis[1] === -1) return (p) => [p[2], p[1], -p[0]];
  if (axis[2] === 1) return (p) => [p[1], -p[0], p[2]];
  return (p) => [-p[1], p[0], p[2]];
}

/**
 * Facelet permutation of a clockwise quarter turn of face f: perm[j] is the
 * facelet that moves to position j. Facelets on the face plane (dot == 1)
 * rotate; the rest stay.
 */
export function turnFaceletPerm(f: number): number[] {
  const n = FACE_NORMALS[f];
  const rot = rotAbout(n);
  const perm: number[] = [];
  for (let i = 0; i < 54; i++) perm.push(i);
  for (let i = 0; i < 54; i++) {
    const p = POS[i];
    if (p[0] * n[0] + p[1] * n[1] + p[2] * n[2] === 1) {
      const j = FACELET_INDEX.get(faceletKey(rot(p), rot(NORM[i])));
      if (j !== undefined) perm[j] = i;
    }
  }
  return perm;
}

export function applyFaceletPerm(s: string, perm: number[]): string {
  const out: string[] = new Array(54);
  for (let j = 0; j < 54; j++) out[j] = s[perm[j]];
  return out.join('');
}

/** This state times move m (a cubie move in the same form): S <- S . M. */
export function applyMoveInPlace(s: CubieState, m: CubieState): CubieState {
  const cp = new Array(8);
  const co = new Array(8);
  for (let to = 0; to < 8; to++) {
    const from = m.cp[to];
    cp[to] = s.cp[from];
    co[to] = (s.co[from] + m.co[to]) % 3;
  }
  const ep = new Array(12);
  const eo = new Array(12);
  for (let to = 0; to < 12; to++) {
    const from = m.ep[to];
    ep[to] = s.ep[from];
    eo[to] = (s.eo[from] + m.eo[to]) % 2;
  }
  s.cp = cp;
  s.co = co;
  s.ep = ep;
  s.eo = eo;
  return s;
}

/**
 * The six clockwise quarter turns, derived by turning the solved cube's
 * facelets and parsing the result. The 18 moves are the quarter turn applied
 * once, twice or three times. Move number m = face * 3 + power (0 quarter,
 * 1 half, 2 counter-quarter).
 */
function deriveBasicMoves(): CubieState[] {
  const out: CubieState[] = [];
  for (let f = 0; f < 6; f++) {
    const turned = applyFaceletPerm(SOLVED_FACELETS, turnFaceletPerm(f));
    const parsed = parseFacelets(turned);
    if (parsed === null) throw new Error('derived turn of face ' + FACES[f] + ' does not parse');
    out.push(parsed);
  }
  return out;
}

export const BASIC_MOVES: CubieState[] = deriveBasicMoves();

export const MOVES_18: CubieState[] = (() => {
  const out: CubieState[] = [];
  for (let f = 0; f < 6; f++) {
    for (let p = 0; p < 3; p++) {
      const st = identityState();
      for (let k = 0; k <= p; k++) applyMoveInPlace(st, BASIC_MOVES[f]);
      out.push(st);
    }
  }
  return out;
})();

/** The name of move number m: U, U2, U', R, ... */
export function moveName(m: number): string {
  return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}
