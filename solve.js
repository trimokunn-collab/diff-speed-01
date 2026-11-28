// diff-speed-01: a faster drop-in for makefun-diff 1.0.0.
//
// This module returns exactly makefun-diff 1.0.0's patch for every input:
// the same tokenize, the same common-prefix / common-suffix trim, the same
// Myers greedy search with make.fun's rule (furthest into the old text on
// each diagonal, the deletion when both reach one point, no edge pruning,
// every equal run followed as far as it goes), and the same hunk rules
// (3 context lines, runs at most 6 kept lines apart share a hunk,
// deletions before insertions, "%" after a line with no newline).
//
// It is faster than the house baseline because it never allocates a path
// object per step: lines are interned once to small integers, the search
// runs on Int32Arrays, and the edit script is recovered by walking back
// over the stored V trace instead of carrying a linked list of components.
// Nothing here changes the script the search finds: the forward loop
// visits the same (d, k) pairs in the same order, applies the same
// candidate rules and the same tie-break, and stops at the first (d, k)
// that reaches both ends, exactly as makefun-diff's index.js does.

/** A text's lines, each with its "\n" (the last one without, when the text does not end in one). */
export function tokenize(text) {
  const parts = text.split('\n');
  const lines = [];
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines.push(`${parts[i]}\n`);
  if (parts[last] !== '') lines.push(parts[last]);
  return lines;
}

/** The op of a kept, a deleted and an inserted line. */
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/**
 * Intern the two texts' lines to small integers, one shared table so the
 * same line gets the same id in both: line equality becomes one integer
 * comparison, and the search's snakes run over Int32Arrays.
 */
function intern(oldLines, newLines) {
  const map = new Map();
  let next = 0;
  const a = new Int32Array(oldLines.length);
  for (let i = 0; i < oldLines.length; i++) {
    let id = map.get(oldLines[i]);
    if (id === undefined) {
      id = next++;
      map.set(oldLines[i], id);
    }
    a[i] = id;
  }
  const b = new Int32Array(newLines.length);
  for (let i = 0; i < newLines.length; i++) {
    let id = map.get(newLines[i]);
    if (id === undefined) {
      id = next++;
      map.set(newLines[i], id);
    }
    b[i] = id;
  }
  return { a, b };
}

/**
 * The runs of the edit script of a into b: [{ kind, count }], in order.
 * a and b are the middle slices (after the common prefix and suffix were
 * trimmed); kind is KEEP, DELETE or INSERT. The forward search is
 * makefun-diff's: for d = 0, 1, 2, ... and each diagonal k = x - y from
 * -d to d in steps of 2, the furthest x a path of d edits reaches on k is
 * one old line past the (d-1)-point on k - 1 (a deletion) or one new line
 * past the (d-1)-point on k + 1 (an insertion), whichever lies further
 * into the old text, and the deletion when both reach the same point; a
 * move past the end of either text is no candidate. From that point the
 * path follows every line equal in both as far as it goes. The first path
 * to reach both ends is the script. The trace keeps every depth's V so
 * the script is recovered by walking back from that (d, k).
 */
function myersRuns(a, b) {
  const n = a.length;
  const m = b.length;
  // d = 0: the snake from the first lines, diagonal 0.
  let x0 = 0;
  while (x0 < n && x0 < m && a[x0] === b[x0]) x0++;
  const trace = [new Int32Array([x0])];
  if (x0 >= n && x0 >= m) return x0 > 0 ? [{ kind: KEEP, count: x0 }] : [];
  const maxD = n + m;
  let D = -1;
  let K = 0;
  outer: for (let d = 1; d <= maxD; d++) {
    const cur = new Int32Array(2 * d + 1).fill(-1);
    const prev = trace[d - 1];
    for (let k = -d; k <= d; k += 2) {
      // The (d-1)-point on k - 1 (a deletion) and on k + 1 (an insertion);
      // -1 when that diagonal has no path at depth d - 1.
      let xDel = -1;
      let xIns = -1;
      if (k > -d) xDel = prev[k + d - 2];
      if (k < d) xIns = prev[k + d];
      const canRemove = xDel >= 0 && xDel < n;
      const canAdd = xIns >= 0 && xIns - 1 - k < m;
      if (!canRemove && !canAdd) continue;
      // make.fun's tie-break: further into the old text, deletion on a tie.
      const byDel = canRemove ? xDel : -2;
      const byIns = canAdd ? xIns - 1 : -2;
      let x = byDel >= byIns ? xDel + 1 : xIns;
      // Follow the run of lines equal in both as far as it goes.
      while (x < n && x - k < m && a[x] === b[x - k]) x++;
      cur[k + d] = x;
      if (x >= n && x - k >= m) {
        D = d;
        K = k;
        // The backtrack reads trace[D][K + D] for its starting point, so
        // this depth's V must be stored before breaking out: the push at
        // the end of the loop body is skipped by the break.
        trace.push(cur);
        break outer;
      }
    }
    trace.push(cur);
  }
  if (D < 0) throw new Error('diff: the search ended without reaching both ends');
  // Walk back from (D, K): at each depth the step is the one the forward
  // search took there, recomputed from the same (d-1) points and the same
  // tie-break, so the script is the forward search's own.
  const rev = [];
  let d = D;
  let k = K;
  let x = trace[D][K + D];
  while (d >= 1) {
    const prev = trace[d - 1];
    let xDel = -1;
    let xIns = -1;
    if (k > -d) xDel = prev[k + d - 2];
    if (k < d) xIns = prev[k + d];
    const canRemove = xDel >= 0 && xDel < n;
    const canAdd = xIns >= 0 && xIns - 1 - k < m;
    const byDel = canRemove ? xDel : -2;
    const byIns = canAdd ? xIns - 1 : -2;
    if (byDel >= byIns) {
      const s = x - (xDel + 1);
      if (s > 0) rev.push([KEEP, s]);
      rev.push([DELETE, 1]);
      k = k - 1;
      x = xDel;
    } else {
      const s = x - xIns;
      if (s > 0) rev.push([KEEP, s]);
      rev.push([INSERT, 1]);
      k = k + 1;
      x = xIns;
    }
    d--;
  }
  if (x > 0) rev.push([KEEP, x]);
  const runs = [];
  for (let i = rev.length - 1; i >= 0; i--) {
    const [kind, count] = rev[i];
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === kind) last.count += count;
    else runs.push({ kind, count });
  }
  return runs;
}

// ---------------------------------------------------------------- the patch

/** The patch's first word. */
export const FORMAT = 'makefun-diff/1';

/** The kept lines a hunk shows before and after each change run. */
export const CONTEXT = 3;

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

/** make.fun's own patch of input.old into input.new. */
export function diffPatch(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const oldLines = tokenize(input.old);
  const newLines = tokenize(input.new);
  const n = oldLines.length;
  const m = newLines.length;
  const { a, b } = intern(oldLines, newLines);
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const middle = myersRuns(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix));
  const runs = [];
  const push = (kind, count) => {
    if (count <= 0) return;
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === kind) last.count += count;
    else runs.push({ kind, count });
  };
  push(KEEP, prefix);
  for (const r of middle) push(r.kind, r.count);
  push(KEEP, suffix);

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }
  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', oldLines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', oldLines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', newLines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', oldLines[at]));
  }
  return out.join('');
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  return diffPatch(input);
}
