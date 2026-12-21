export interface AllocatedInterval {
  startTimeMs: number;
  endTimeMs: number;
}

/**
 * Largest-remainder integer millisecond allocator.
 * Guarantees:
 * - Every interval stays strictly inside [startMs, endMs]
 * - Contiguous non-overlapping segments (next.startTimeMs === prev.endTimeMs)
 * - Sum of all segment durations equals exact (endMs - startMs)
 * - Final segment ends at exact endMs
 */
export function allocateProportionalTimings(
  weights: number[],
  startMs: number,
  endMs: number,
): AllocatedInterval[] {
  const count = weights.length;
  if (count === 0) return [];

  const safeStart = Math.max(0, Math.round(startMs));
  const safeEnd = Math.max(safeStart, Math.round(endMs));
  const totalDuration = safeEnd - safeStart;

  if (totalDuration <= 0) {
    return weights.map(() => ({startTimeMs: safeStart, endTimeMs: safeStart}));
  }

  const safeWeights = weights.map(w => Math.max(1, w));
  const totalWeight = safeWeights.reduce((acc, w) => acc + w, 0);

  const exact = safeWeights.map(w => (totalDuration * w) / totalWeight);
  const durations = exact.map(val => Math.floor(val));
  const assigned = durations.reduce((acc, d) => acc + d, 0);
  const remainder = totalDuration - assigned;

  if (remainder > 0) {
    const byFraction = exact
      .map((val, idx) => ({idx, frac: val - Math.floor(val)}))
      .sort((a, b) => b.frac - a.frac);

    for (let i = 0; i < remainder; i++) {
      const target = byFraction[i % count]!;
      durations[target.idx] = (durations[target.idx] ?? 0) + 1;
    }
  }

  const intervals: AllocatedInterval[] = [];
  let cursor = safeStart;
  for (let i = 0; i < count; i++) {
    const isLast = i === count - 1;
    const dur = durations[i] ?? 0;
    const segEnd = isLast ? safeEnd : cursor + dur;
    intervals.push({startTimeMs: cursor, endTimeMs: segEnd});
    cursor = segEnd;
  }

  return intervals;
}
