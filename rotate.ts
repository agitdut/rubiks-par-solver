// rotate.ts — whole-cube rotations, derived from the same 3D facelet geometry.
//
// Solving a cube with a different pair of faces as the free (U/D) pair of
// the two-phase algorithm is done by rotating the whole cube, solving the
// rotated cube, and mapping the moves back. A rotation is a permutation of
// the 54 facelets (position and normal both rotate); the colours are then
// relabelled by the face permutation so the centres match their faces again.
// Three rotations are used: identity (U/D free), a quarter turn about the
// R axis (F/B free) and a quarter turn about the U axis (L/R free).

import { FACES, FACELET_INDEX, FACE_NORMALS, NORM, POS } from './geometry.ts';

type Vec = [number, number, number];

const key = (p: Vec, n: Vec): string =>
  p[0] + ',' + p[1] + ',' + p[2] + '|' + n[0] + ',' + n[1] + ',' + n[2];

export interface Rotation {
  /** perm[j] is the facelet that moves to position j. */
  perm: number[];
  /** sigma[f] = g: face f rotates to face position g. */
  sigma: number[];
  /** faceMap[g] = f: the face now at position g used to be face f. */
  faceMap: number[];
}

function makeRotation(rot: (p: Vec) => Vec): Rotation {
  const perm = new Array(54);
  for (let i = 0; i < 54; i++) {
    const j = FACELET_INDEX.get(key(rot(POS[i]), rot(NORM[i])));
    if (j === undefined) throw new Error('rotation does not map a facelet');
    perm[j] = i;
  }
  const sigma = new Array(6);
  for (let f = 0; f < 6; f++) {
    const nn = rot(FACE_NORMALS[f]);
    sigma[f] = FACE_NORMALS.findIndex(
      (n) => n[0] === nn[0] && n[1] === nn[1] && n[2] === nn[2],
    );
  }
  const faceMap = new Array(6);
  for (let f = 0; f < 6; f++) faceMap[sigma[f]] = f;
  return { perm, sigma, faceMap };
}

const ROT_X: (p: Vec) => Vec = (p) => [p[0], -p[2], p[1]];
const ROT_Z: (p: Vec) => Vec = (p) => [-p[1], p[0], p[2]];
const ROT_ID: (p: Vec) => Vec = (p) => p;

export const ROTATIONS: Rotation[] = [makeRotation(ROT_ID), makeRotation(ROT_X), makeRotation(ROT_Z)];

/** The facelet string of the cube rotated by `rot`, colours relabelled. */
export function rotateFacelets(s: string, rot: Rotation): string {
  const out: string[] = new Array(54);
  for (let j = 0; j < 54; j++) {
    const letter = s[rot.perm[j]];
    out[j] = FACES[rot.sigma[FACES.indexOf(letter)]];
  }
  return out.join('');
}

/** Map moves solved on the rotated cube back to moves on the original cube. */
export function mapMovesBack(moves: number[], rot: Rotation): number[] {
  return moves.map((m) => rot.faceMap[(m / 3) | 0] * 3 + (m % 3));
}
