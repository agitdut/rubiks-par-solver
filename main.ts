// main.ts — entrypoint: solve every cube of a set.
//
// Usage: node /bot/main.ts (reads /input/<id>/cube.txt, writes
// /output/<id>/solution.txt). MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR
// override the directories for local runs.
//
// Method: a from-scratch Kociemba two-phase search (see search.ts), run on
// the cube under three whole-cube rotations (see rotate.ts) with a fixed
// node budget per rotation, keeping the shortest solution that replays to
// a solved cube. The budget is counted in search nodes, never wall time,
// so two runs on the same set write byte-identical output.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  applyMoveInPlace,
  cloneState,
  isSolvedState,
  moveName,
  parseFacelets,
} from './geometry.ts';
import { MOVES_18 } from './geometry.ts';
import { solveCube } from './search.ts';
import { ROTATIONS, mapMovesBack, rotateFacelets } from './rotate.ts';

const NODES_PER_ROTATION = 3000000;
const NODES_RETRY = 30000000;

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Replay moves on a state; true when the cube ends up solved. */
function replaysToSolved(facelets: string, moves: number[]): boolean {
  const st = parseFacelets(facelets);
  if (st === null) return false;
  for (const m of moves) applyMoveInPlace(st, MOVES_18[m]);
  return isSolvedState(st);
}

function solveOne(facelets: string): number[] | null {
  const original = parseFacelets(facelets);
  if (original === null) return null;
  let best: number[] | null = null;
  for (const rot of ROTATIONS) {
    // Later rotations only need to beat the best so far: cap their search
    // at one move shorter, which prunes their phase-2 attempts hard.
    const cap = best === null ? 22 : best.length - 1;
    if (cap < 0) break;
    const rotated = rotateFacelets(facelets, rot);
    const st = parseFacelets(rotated);
    if (st === null) continue;
    const r = solveCube(st, NODES_PER_ROTATION, cap);
    if (r.moves === null) continue;
    const back = mapMovesBack(r.moves, rot);
    if (!replaysToSolved(facelets, back)) continue;
    if (best === null || back.length < best.length) best = back;
  }
  if (best === null) {
    // Fallback: one long search on the unrotated cube.
    const r = solveCube(original, NODES_RETRY);
    if (r.moves !== null && replaysToSolved(facelets, r.moves)) best = r.moves;
  }
  return best;
}

for (const id of readdirSync(INPUT_DIR).sort()) {
  const facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
  const moves = solveOne(facelets);
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(
    join(OUTPUT_DIR, id, 'solution.txt'),
    (moves === null ? [] : moves).map(moveName).join(' ') + '\n',
  );
}
