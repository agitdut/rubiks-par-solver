// coords.ts — Kociemba coordinates, their move tables and pruning tables.
//
// Coordinates (all read off a cubie state):
//   twist   corner orientation, base 3 over the first 7 corners (0..2186)
//   flip    edge orientation, base 2 over the first 11 edges (0..2047)
//   frToBr  where the 4 middle-slice edges are and in what order
//           (combination of 4 positions out of 12 x order of the 4: 0..11879)
//   slice   the combination part of frToBr (0..494)
//   sliceP  the order part of frToBr, the permutation of the slice edges
//           among the 4 slice positions (0..23); only meaningful inside H
//   urfToDlf corners 0..5: combination of their positions x their order (0..20159)
//   urToDf  edges 0..5 among the 8 non-slice positions (0..20159); only
//           defined inside H, built at a phase-1 leaf by merging the two
//           3-edge coordinates urToUl / ubToDf (each 0..1319 over 12
//           positions, 0..335 when restricted to H)
//   parity  parity of the corner permutation (0..1)
//
// Phase 1 (to the subgroup H = <U, D, R2, F2, L2, B2>) is pruned by
// max(sliceFlip, sliceTwist); phase 2 (inside H) by max of the two
// (coordinate, sliceP, parity) tables. Every table is a breadth-first
// distance in its abstract coordinate space, hence a lower bound on the
// true distance; every coordinate tuple a real cube can hold is reached
// by the BFS, so no real state is ever pruned wrongly.

import type { CubieState } from './geometry.ts';
import { MOVES_18, identityState } from './geometry.ts';

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE = 495;
export const N_FRTOBR = 11880;
export const N_URFTODLF = 20160;
export const N_URTODF = 20160; // edges 0..5 among the 8 non-slice positions: only defined inside H
export const N_URTOUL = 1320; // edges 0..2 among all 12 positions
export const N_UBTODF = 1320; // edges 3..5 among all 12 positions
export const N_MERGE = 336; // either 3-edge coordinate restricted to H: C(8,3) x 3!
export const N_SLICEP = 24;

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2 (move numbers). */
export const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800, 479001600];

export function cnk(n: number, k: number): number {
  if (!Number.isFinite(n) || !Number.isFinite(k) || n < k || k < 0) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
}

// ---------------------------------------------------------------- twist / flip

export function twistOf(co: number[]): number {
  let v = 0;
  for (let i = 0; i <= 6; i++) v = 3 * v + co[i];
  return v;
}

export function twistToCo(v: number): number[] {
  const co = [0, 0, 0, 0, 0, 0, 0, 0];
  let parity = 0;
  for (let i = 6; i >= 0; i--) {
    co[i] = v % 3;
    v = (v / 3) | 0;
    parity += co[i];
  }
  co[7] = (3 - (parity % 3)) % 3;
  return co;
}

export function flipOf(eo: number[]): number {
  let v = 0;
  for (let i = 0; i <= 10; i++) v = 2 * v + eo[i];
  return v;
}

export function flipToEo(v: number): number[] {
  const eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    eo[i] = v % 2;
    v = (v / 2) | 0;
    parity += eo[i];
  }
  eo[11] = (2 - (parity % 2)) % 2;
  return eo;
}

// ---------------------------------------------------------------- permutation coordinates

/**
 * Combination + Lehmer index of a set of labelled cubies inside a
 * permutation array: which positions hold them (combination) and in what
 * order (Lehmer over the labels, sorted). coord = comb * k! + perm.
 */
export function permCoord(arr: number[], items: number[]): number {
  const set = new Set(items);
  const positions: number[] = [];
  const order: number[] = [];
  for (let i = 0; i < arr.length; i++) {
    if (set.has(arr[i])) {
      positions.push(i);
      order.push(arr[i]);
    }
  }
  const k = items.length;
  let comb = 0;
  for (let j = 0; j < k; j++) comb += cnk(positions[j], j + 1);
  let perm = 0;
  const remaining = items.slice();
  for (let j = 0; j < k; j++) {
    const r = remaining.indexOf(order[j]);
    perm += r * FACT[k - 1 - j];
    remaining.splice(r, 1);
  }
  return comb * FACT[k] + perm;
}

/** Inverse of permCoord: sorted positions holding the items, and the labels at them. */
export function permCoordPlacement(
  coord: number,
  n: number,
  items: number[],
): { positions: number[]; order: number[] } {
  const k = items.length;
  const f = FACT[k];
  let perm = coord % f;
  let rem = (coord / f) | 0;
  const positions = new Array(k);
  for (let j = k - 1; j >= 0; j--) {
    let p = j;
    while (cnk(p + 1, j + 1) <= rem) p++;
    positions[j] = p;
    rem -= cnk(p, j + 1);
  }
  const labels = items.slice();
  const order = new Array(k);
  for (let j = 0; j < k; j++) {
    const f2 = FACT[k - 1 - j];
    const q = (perm / f2) | 0;
    perm %= f2;
    order[j] = labels.splice(q, 1)[0];
  }
  return { positions, order };
}

// Position permutation of a move: posPerm[m][p] is the position the cubie
// currently at p moves to (the inverse of the move's cp/ep array).
function cornerPosPerm(m: number): number[] {
  const inv = new Array(8);
  for (let to = 0; to < 8; to++) inv[MOVES_18[m].cp[to]] = to;
  return inv;
}

function edgePosPerm(m: number): number[] {
  const inv = new Array(12);
  for (let to = 0; to < 12; to++) inv[MOVES_18[m].ep[to]] = to;
  return inv;
}

/**
 * Move table for a permutation coordinate, computed straight from the
 * placement: after a move the tracked cubies sit at the permuted positions,
 * in the order the move leaves them. No cubie state is built or applied.
 */
function permMoveTable(
  size: number,
  n: number,
  items: number[],
  posPerm: number[][],
  moves: number[],
): Int32Array {
  const table = new Int32Array(size * moves.length);
  const k = items.length;
  for (let v = 0; v < size; v++) {
    const { positions, order } = permCoordPlacement(v, n, items);
    for (let mi = 0; mi < moves.length; mi++) {
      const m = moves[mi];
      const pp = posPerm[m];
      const pairs: [number, number][] = [];
      for (let j = 0; j < k; j++) pairs.push([pp[positions[j]], order[j]]);
      pairs.sort((a, b) => a[0] - b[0]);
      let comb = 0;
      for (let j = 0; j < k; j++) comb += cnk(pairs[j][0], j + 1);
      let perm = 0;
      const remaining = items.slice();
      for (let j = 0; j < k; j++) {
        const r = remaining.indexOf(pairs[j][1]);
        perm += r * FACT[k - 1 - j];
        remaining.splice(r, 1);
      }
      table[v * moves.length + mi] = comb * FACT[k] + perm;
    }
  }
  return table;
}

/** A cubie state whose tracked edges are placed per coord; the rest sit in order. */
function stateFromEdgeCoord(coord: number, items: number[]): CubieState {
  const st = identityState();
  const { positions, order } = permCoordPlacement(coord, 12, items);
  const placed = new Set<number>();
  for (let j = 0; j < items.length; j++) {
    st.ep[positions[j]] = order[j];
    placed.add(positions[j]);
  }
  const rest = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter((x) => !items.includes(x));
  let r = 0;
  for (let i = 0; i < 12; i++) {
    if (!placed.has(i)) st.ep[i] = rest[r++];
  }
  return st;
}

/** Combination index of the positions holding the given edge labels (0..494 for 4 edges). */
function sliceCombOf(ep: number[]): number {
  let comb = 0;
  let j = 0;
  for (let i = 0; i < 12; i++) {
    if (ep[i] >= 8) {
      comb += cnk(i, j + 1);
      j++;
    }
  }
  return comb;
}

/** Parity (0 even, 1 odd) of a permutation given as an array. */
function permParity(p: number[]): number {
  let s = 0;
  for (let i = 1; i < p.length; i++) {
    for (let j = 0; j < i; j++) if (p[j] > p[i]) s++;
  }
  return s % 2;
}

export function cornerParityOf(st: CubieState): number {
  return permParity(st.cp);
}

// ---------------------------------------------------------------- tables

export interface Tables {
  twistMove: Int32Array;
  flipMove: Int32Array;
  frToBrMove: Int32Array;
  sliceCombMove: Int32Array;
  urfToDlfMove: Int32Array;
  urToDfMove: Int32Array; // H-only, [urToDf * 10 + moveIndexIntoMOVES2]
  urToUlMove: Int32Array; // [urToUl * 18 + m]
  ubToDfMove: Int32Array; // [ubToDf * 18 + m]
  merge336: Int32Array; // [urToUlRestricted * 336 + ubToDfRestricted] -> urToDf, -1 if overlapping
  slicePermMove: Int32Array; // [sliceP * 10 + moveIndexIntoMOVES2]
  parityDelta: number[]; // [18]
  sliceFlip: Uint8Array; // [flip * 495 + slice]
  sliceTwist: Uint8Array; // [twist * 495 + slice]
  p2Corners: Uint8Array; // [(urfToDlf * 24 + sliceP) * 2 + parity]
  p2Edges: Uint8Array; // [(urToDf * 24 + sliceP) * 2 + parity]
}

let TABLES: Tables | null = null;

function buildMoveTables(): Omit<Tables, 'sliceFlip' | 'sliceTwist' | 'p2Corners' | 'p2Edges'> {
  // Twist: newco[to] = (oldco[m.cp[to]] + m.co[to]) % 3, co read off the twist.
  const twistMove = new Int32Array(N_TWIST * 18);
  for (let v = 0; v < N_TWIST; v++) {
    const co = twistToCo(v);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES_18[m];
      const nc = new Array(8);
      for (let to = 0; to < 8; to++) nc[to] = (co[mv.cp[to]] + mv.co[to]) % 3;
      twistMove[v * 18 + m] = twistOf(nc);
    }
  }
  // Flip: neweo[to] = (oldeo[m.ep[to]] + m.eo[to]) % 2.
  const flipMove = new Int32Array(N_FLIP * 18);
  for (let v = 0; v < N_FLIP; v++) {
    const eo = flipToEo(v);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES_18[m];
      const ne = new Array(12);
      for (let to = 0; to < 12; to++) ne[to] = (eo[mv.ep[to]] + mv.eo[to]) % 2;
      flipMove[v * 18 + m] = flipOf(ne);
    }
  }
  // frToBr / urfToDlf move tables, straight from the placements.
  const cornerPP: number[][] = [];
  const edgePP: number[][] = [];
  for (let m = 0; m < 18; m++) {
    cornerPP.push(cornerPosPerm(m));
    edgePP.push(edgePosPerm(m));
  }
  const all18: number[] = [];
  for (let m = 0; m < 18; m++) all18.push(m);
  const frToBrMove = permMoveTable(N_FRTOBR, 12, [8, 9, 10, 11], edgePP, all18);
  const urfToDlfMove = permMoveTable(N_URFTODLF, 8, [0, 1, 2, 3, 4, 5], cornerPP, all18);
  // Edges 0..5 among all 12 positions, tracked through phase 1 as two
  // 3-edge coordinates; the 6-edge coordinate itself only exists inside H.
  const urToUlMove = permMoveTable(N_URTOUL, 12, [0, 1, 2], edgePP, all18);
  const ubToDfMove = permMoveTable(N_UBTODF, 12, [3, 4, 5], edgePP, all18);
  // Inside H, edges 0..5 sit among positions 0..7, so the 6-edge coordinate
  // is C(8,6) x 6! = 20160; it is built from the two 3-edge coordinates
  // restricted to H (each C(8,3) x 3! = 336).
  const urToDfMove = permMoveTable(N_URTODF, 8, [0, 1, 2, 3, 4, 5], edgePP, MOVES2);
  const merge336 = new Int32Array(N_MERGE * N_MERGE).fill(-1);
  for (let x = 0; x < N_MERGE; x++) {
    for (let y = 0; y < N_MERGE; y++) {
      const a = permCoordPlacement(x, 8, [0, 1, 2]);
      const b = permCoordPlacement(y, 8, [3, 4, 5]);
      const arr = new Array(8).fill(-1);
      let overlap = false;
      for (let j = 0; j < 3; j++) {
        if (arr[a.positions[j]] !== -1) overlap = true;
        arr[a.positions[j]] = a.order[j];
      }
      for (let j = 0; j < 3; j++) {
        if (arr[b.positions[j]] !== -1) overlap = true;
        arr[b.positions[j]] = b.order[j];
      }
      if (!overlap) merge336[x * N_MERGE + y] = permCoord(arr, [0, 1, 2, 3, 4, 5]);
    }
  }
  // Slice combination: the move permutes edge positions; the set of slice
  // positions after the move depends only on the set before it.
  const invEp: number[][] = [];
  for (let m = 0; m < 18; m++) {
    const inv = new Array(12);
    for (let to = 0; to < 12; to++) inv[MOVES_18[m].ep[to]] = to;
    invEp.push(inv);
  }
  const sliceCombMove = new Int32Array(N_SLICE * 18);
  for (let v = 0; v < N_SLICE; v++) {
    const { positions } = permCoordPlacement(v * FACT[4], 12, [8, 9, 10, 11]);
    for (let m = 0; m < 18; m++) {
      const np = positions.map((p) => invEp[m][p]).sort((a, b) => a - b);
      let comb = 0;
      for (let j = 0; j < 4; j++) comb += cnk(np[j], j + 1);
      sliceCombMove[v * 18 + m] = comb;
    }
  }
  // Slice permutation under phase-2 moves only (they keep slice edges in the slice).
  const slicePermMove = new Int32Array(N_SLICEP * 10);
  for (let v = 0; v < N_SLICEP; v++) {
    const st = stateFromEdgeCoord(494 * FACT[4] + v, [8, 9, 10, 11]);
    for (let mi = 0; mi < MOVES2.length; mi++) {
      const c = cloneApply(st, MOVES_18[MOVES2[mi]]);
      slicePermMove[v * 10 + mi] = permCoord(c.ep.slice(8, 12), [8, 9, 10, 11]);
    }
  }
  // Parity delta of each move: parity of its corner permutation.
  const parityDelta = MOVES_18.map((mv) => permParity(mv.cp));
  return {
    twistMove,
    flipMove,
    frToBrMove,
    sliceCombMove,
    urfToDlfMove,
    urToDfMove,
    urToUlMove,
    ubToDfMove,
    merge336,
    slicePermMove,
    parityDelta,
  };
}

function cloneApply(st: CubieState, mv: CubieState): CubieState {
  const cp = new Array(8);
  const co = new Array(8);
  for (let to = 0; to < 8; to++) {
    const from = mv.cp[to];
    cp[to] = st.cp[from];
    co[to] = (st.co[from] + mv.co[to]) % 3;
  }
  const ep = new Array(12);
  const eo = new Array(12);
  for (let to = 0; to < 12; to++) {
    const from = mv.ep[to];
    ep[to] = st.ep[from];
    eo[to] = (st.eo[from] + mv.eo[to]) % 2;
  }
  return { cp, co, ep, eo };
}

/** Breadth-first distances over an abstract coordinate space. `root` is the
 * solved state's index in that space. */
function bfsPruning(
  size: number,
  moves: number[],
  next: (i: number, m: number) => number,
  root = 0,
): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  table[root] = 0;
  const queue = new Int32Array(size);
  queue[0] = root;
  let head = 0;
  let tail = 1;
  let done = 1;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i];
    for (const m of moves) {
      const j = next(i, m);
      if (table[j] === 255) {
        table[j] = d + 1;
        queue[tail++] = j;
        done++;
      }
    }
  }
  if (done !== size) {
    // Some tuples are never realised by a real cube (they would break the
    // cube's parity / orientation constraints); they keep 255 and are never
    // queried for a real state, since every real state's tuple is reached
    // by the same move sequence that reaches the state itself.
    UNREACHED.push([size, size - done]);
  }
  return table;
}

/** [tableSize, unreachedCount] pairs recorded by the pruning BFS runs. */
export const UNREACHED: [number, number][] = [];

export function initTables(): Tables {
  if (TABLES !== null) return TABLES;
  const mt = buildMoveTables();
  const all18: number[] = [];
  for (let m = 0; m < 18; m++) all18.push(m);
  // The solved state's slice combination is 494 (slice edges at positions
  // 8,9,10,11), so the phase-1 tables are rooted there, not at index 0.
  const SOLVED_SLICE = 494;
  const sliceFlip = bfsPruning(N_FLIP * N_SLICE, all18, (i, m) => {
    const slice = i % N_SLICE;
    const flip = (i / N_SLICE) | 0;
    return mt.flipMove[flip * 18 + m] * N_SLICE + mt.sliceCombMove[slice * 18 + m];
  }, SOLVED_SLICE);
  const sliceTwist = bfsPruning(N_TWIST * N_SLICE, all18, (i, m) => {
    const slice = i % N_SLICE;
    const twist = (i / N_SLICE) | 0;
    return mt.twistMove[twist * 18 + m] * N_SLICE + mt.sliceCombMove[slice * 18 + m];
  }, SOLVED_SLICE);
  const p2Moves: number[] = [];
  for (let mi = 0; mi < MOVES2.length; mi++) p2Moves.push(mi);
  const p2Size = N_URFTODLF * N_SLICEP * 2;
  const p2Corners = bfsPruning(p2Size, p2Moves, (i, mi) => {
    const m = MOVES2[mi];
    const parity = i % 2;
    const sliceP = ((i / 2) | 0) % N_SLICEP;
    const c = ((i / 2 / N_SLICEP) | 0);
    return (
      (mt.urfToDlfMove[c * 18 + m] * N_SLICEP + mt.slicePermMove[sliceP * 10 + mi]) * 2 +
      (parity ^ mt.parityDelta[m])
    );
  });
  const p2Edges = bfsPruning(p2Size, p2Moves, (i, mi) => {
    const m = MOVES2[mi];
    const parity = i % 2;
    const sliceP = ((i / 2) | 0) % N_SLICEP;
    const c = ((i / 2 / N_SLICEP) | 0);
    return (
      (mt.urToDfMove[c * 10 + mi] * N_SLICEP + mt.slicePermMove[sliceP * 10 + mi]) * 2 +
      (parity ^ mt.parityDelta[m])
    );
  });
  TABLES = { ...mt, sliceFlip, sliceTwist, p2Corners, p2Edges };
  return TABLES;
}

// ---------------------------------------------------------------- state -> coordinates

export function coordsOf(st: CubieState): {
  flip: number;
  twist: number;
  frToBr: number;
  slice: number;
  urfToDlf: number;
  urToUl: number;
  ubToDf: number;
  parity: number;
} {
  const frToBr = permCoord(st.ep, [8, 9, 10, 11]);
  return {
    flip: flipOf(st.eo),
    twist: twistOf(st.co),
    frToBr,
    slice: (frToBr / FACT[4]) | 0,
    urfToDlf: permCoord(st.cp, [0, 1, 2, 3, 4, 5]),
    urToUl: permCoord(st.ep, [0, 1, 2]),
    ubToDf: permCoord(st.ep, [3, 4, 5]),
    parity: cornerParityOf(st),
  };
}

export function sliceCombOfState(st: CubieState): number {
  return sliceCombOf(st.ep);
}
