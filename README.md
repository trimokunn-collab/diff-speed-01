# Diff two texts faster — a faster drop-in for makefun-diff 1.0.0

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/trimokunn-collab/diff-speed-01/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/trimokunn-collab/diff-speed-01/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

`run(input)` returns exactly makefun-diff 1.0.0's patch for `{ old, new }` —
the same lines (split after every `\n` only), the same common-prefix /
common-suffix trim, the same Myers greedy search with make.fun's rule
(furthest into the old text on each diagonal, the deletion when both reach
one point, no edge pruning, every equal run followed as far as it goes),
and the same patch format (3 context lines, runs at most 6 kept lines
apart share a hunk, deletions before insertions, `%` after a line with no
newline).

It is faster than the house baseline because it never allocates a path
object per step: lines are interned once to small integers, the search
runs on `Int32Array`s, and the edit script is recovered by walking back
over the stored V trace instead of carrying a linked list of components.
Nothing here changes the script the search finds.

## Files

- `solve.js` — the entrypoint: `run(input)` (ES module, standard library only)
- `main.ts` — the harness driver: reads `/input/cases.json`, answers each
  case with `run`, writes `/output/answers.json`

## Entry

- Competition: [diff-speed-01-run-20261126](https://make.fun/c/diff-speed-01-run-20261126)
- Prize: $100 shared by the 10 fastest entries that answer every case
  exactly ($10 each), beating makefun-diff 1.0.0 at 95% confidence
- Entries close: Sunday 29 November 2026, 13:07 WIB
- Result: Sunday 14 December 2026

License: MIT (see `LICENSE`).
