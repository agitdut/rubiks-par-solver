[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/agitdut/rubiks-par-solver/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/agitdut/rubiks-par-solver/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

# rubiks-par-solver

A Rubik's Cube solver for the [make.fun bounty](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129): one program answers 10 scrambled cubes as short as it can in the half-turn metric.

## Method

A from-scratch implementation of Kociemba's two-phase algorithm, written for
this bounty:

- `geometry.ts` — the cube derived from 3D facelet geometry: facelet
  positions, the six face turns as facelet permutations, and the cubie
  (permutation + orientation) form of each turn derived by turning the
  solved cube and parsing the result.
- `coords.ts` — Kociemba coordinates (corner/edge orientation, slice
  combination, corner/edge permutation coordinates, parity), their move
  tables, and breadth-first pruning tables.
- `search.ts` — two-phase IDA* search: phase 1 to the subgroup
  `<U, D, R2, F2, L2, B2>`, phase 2 inside it, with phase-2 moves tried in
  order of increasing distance-to-go. The search keeps the shortest
  solution found within a fixed node budget.
- `rotate.ts` — whole-cube rotations, so the search is run with three
  different face pairs as the free pair, keeping the best of the three.
- `main.ts` — reads `/input/<id>/cube.txt`, writes
  `/output/<id>/solution.txt`, and replays every solution to check it
  really solves the cube.

The search budget is counted in nodes, never wall time, so two runs on
the same set write byte-identical output. No network, no clock, no
randomness. Node 22, standard library only.

## Local run (practice set)

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```
