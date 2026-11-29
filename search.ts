// search.ts — Kociemba two-phase search.
//
// Phase 1: iterative deepening over the number of moves to the subgroup
// H = <U, D, R2, F2, L2, B2>, pruned by max(sliceFlip, sliceTwist). At each
// phase-1 leaf (a state in H) phase 2 searches inside H, pruned by max of
// the two (coordinate, sliceP, parity) tables. Phase-2 candidate moves are
// tried in order of increasing distance-to-go, so the search finds short
// phase-2 completions first. The search keeps the shortest solution found
// and stops when a fixed node budget is spent, so it is deterministic:
// the same cube and budget always give the same answer, with no clock
// involved anywhere.

import type { CubieState } from './geometry.ts';
import {
  MOVES2,
  N_SLICEP,
  N_SLICE,
  coordsOf,
  initTables,
} from './coords.ts';
import type { Tables } from './coords.ts';

/** Moves allowed after a move of face f: no face twice running, and an
 * opposite-face pair only in the order U D, R L, F B (the two orders reach
 * the same states, so one is enough). Index 6 means "no previous move". */
function allowedMoves(moves: number[]): Int8Array[] {
  const out: Int8Array[] = [];
  for (let last = 0; last <= 6; last++) {
    const list: number[] = [];
    for (const m of moves) {
      const face = (m / 3) | 0;
      if (last === 6 || (face !== last && face !== last - 3)) list.push(m);
    }
    out.push(Int8Array.from(list));
  }
  return out;
}

const ALL18: number[] = [];
for (let m = 0; m < 18; m++) ALL18.push(m);
const NEXT1 = allowedMoves(ALL18);
const NEXT2 = allowedMoves(MOVES2);

const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

export interface SearchResult {
  moves: number[] | null;
  nodes: number;
}

/**
 * The shortest solution of `cube` found within `nodeBudget` search nodes
 * and at most `maxLen` moves (22 by default). {moves, nodes}; moves is
 * null when the budget ran out before any solution was found.
 */
export function solveCube(cube: CubieState, nodeBudget: number, maxLen = 22): SearchResult {
  const T: Tables = initTables();
  const start = coordsOf(cube);
  const parity0 = start.parity;
  const urf0 = start.urfToDlf;
  const urtoul0 = start.urToUl;
  const ubtodf0 = start.ubToDf;

  const path = new Int8Array(64);
  let best: number[] | null = null;
  let bestLen = maxLen + 1; // one more than the longest solution accepted
  let spent = 0;
  let stop = false;

  const dist1 = (flip: number, twist: number, slice: number): number => {
    const a = T.sliceFlip[flip * N_SLICE + slice];
    const b = T.sliceTwist[twist * N_SLICE + slice];
    return a > b ? a : b;
  };
  const dist2 = (urdf: number, urf: number, sliceP: number, parity: number): number => {
    const a = T.p2Edges[(urdf * N_SLICEP + sliceP) * 2 + parity];
    const b = T.p2Corners[(urf * N_SLICEP + sliceP) * 2 + parity];
    return a > b ? a : b;
  };

  // Phase 2: depth-first search inside H from the phase-1 leaf's
  // coordinates. Returns true when a completion of length `togo` exists.
  function phase2(
    depth: number,
    togo: number,
    urdf: number,
    urf: number,
    sliceP: number,
    parity: number,
    last: number,
  ): boolean {
    if (++spent > nodeBudget) {
      stop = true;
      return false;
    }
    if (togo === 0) return dist2(urdf, urf, sliceP, parity) === 0;
    if (dist2(urdf, urf, sliceP, parity) > togo) return false;
    const next = NEXT2[last];
    // Try the most promising moves first: order by the child's distance.
    const ord: number[] = [];
    const cu: number[] = [];
    const cc: number[] = [];
    const cs: number[] = [];
    const cp: number[] = [];
    const cd: number[] = [];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const mi = MOVES2.indexOf(m);
      const u2 = T.urToDfMove[urdf * 10 + mi];
      const c2 = T.urfToDlfMove[urf * 18 + m];
      const s2 = T.slicePermMove[sliceP * 10 + mi];
      const p2 = parity ^ T.parityDelta[m];
      ord.push(k);
      cu.push(u2);
      cc.push(c2);
      cs.push(s2);
      cp.push(p2);
      cd.push(dist2(u2, c2, s2, p2));
    }
    ord.sort((a, b) => cd[a] - cd[b] || next[a] - next[b]);
    for (const k of ord) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, cu[k], cc[k], cs[k], cp[k], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  // For a phase-1 prefix of length d1, try phase 2 with increasing depth.
  function startPhase2(d1: number): void {
    let urf = urf0;
    let frtobr = start.frToBr;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urf = T.urfToDlfMove[urf * 18 + m];
      frtobr = T.frToBrMove[frtobr * 18 + m];
      parity = parity ^ T.parityDelta[m];
      urtoul = T.urToUlMove[urtoul * 18 + m];
      ubtodf = T.ubToDfMove[ubtodf * 18 + m];
    }
    // Inside H both 3-edge coordinates are < 336; merge them into the
    // 6-edge coordinate. (-1 would mean the leaf is not in H after all.)
    const urdf = T.merge336[urtoul * 336 + ubtodf];
    if (urdf < 0) return;
    const sliceP = frtobr % N_SLICEP;
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urdf, urf, sliceP, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urdf, urf, sliceP, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  // Phase 1: depth-first search to H, iterative deepening on d1.
  function phase1(
    depth: number,
    togo: number,
    flip: number,
    twist: number,
    frtobr: number,
    last: number,
  ): void {
    if (++spent > nodeBudget) {
      stop = true;
      return;
    }
    if (togo === 0) {
      const slice = (frtobr / 24) | 0;
      if (
        dist1(flip, twist, slice) === 0 &&
        (depth === 0 || !IN_MOVES2[path[depth - 1]])
      ) {
        startPhase2(depth);
      }
      return;
    }
    const slice = (frtobr / 24) | 0;
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(
        depth + 1,
        togo - 1,
        T.flipMove[flip * 18 + m],
        T.twistMove[twist * 18 + m],
        T.frToBrMove[frtobr * 18 + m],
        (m / 3) | 0,
      );
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) {
    phase1(0, d1, start.flip, start.twist, start.frToBr, 6);
  }
  return { moves: best, nodes: Math.min(spent, nodeBudget) };
}
