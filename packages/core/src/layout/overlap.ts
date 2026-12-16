import type { EpochMs, Interval } from '@prime/contracts';

export type OverlapItem = {
  id: string;
  from: EpochMs;
  to: EpochMs;
  busy?: boolean;
  free?: boolean;
  done?: boolean;
};

export type PackedItem = {
  id: string;
  from: EpochMs;
  to: EpochMs;
  lane: number;
  lanes: number;
  hidden: boolean;
  hiddenCount: number;
};

export type PackLayout = {
  items: PackedItem[];
  hiddenCount: number;
};

/**
 * Column packing: at most `maxVisible` lanes are drawn; any item
 * beyond them is marked hidden and surfaced through a single +N stack chip.
 */
export function packColumn(items: OverlapItem[], maxVisible = 3): PackLayout {
  const sorted = [...items].sort((a, b) => a.from - b.from || a.to - b.to);

  const clusters: OverlapItem[][] = [];
  let current: OverlapItem[] = [];
  let curEnd = -Infinity;
  for (const it of sorted) {
    if (current.length === 0 || it.from < curEnd) {
      current.push(it);
      curEnd = Math.max(curEnd, it.to);
    } else {
      clusters.push(current);
      current = [it];
      curEnd = it.to;
    }
  }
  if (current.length > 0) clusters.push(current);

  const result: PackedItem[] = [];
  let hiddenTotal = 0;
  for (const cluster of clusters) {
    const visible = Math.min(cluster.length, maxVisible);
    const hiddenInCluster = Math.max(0, cluster.length - visible);
    const lanes = assignLanes(cluster);
    for (const it of cluster) {
      const lane = lanes.get(it.id) ?? 0;
      const hidden = lane >= maxVisible;
      result.push({
        id: it.id,
        from: it.from,
        to: it.to,
        lane: hidden ? visible : lane,
        lanes: visible,
        hidden,
        hiddenCount: hiddenInCluster,
      });
      if (hidden) hiddenTotal++;
    }
  }
  return { items: result, hiddenCount: hiddenTotal };
}

function assignLanes(cluster: OverlapItem[]): Map<string, number> {
  const byStart = [...cluster].sort((a, b) => a.from - b.from || a.to - b.to);
  const active: { end: EpochMs; lane: number }[] = [];
  const lanes = new Map<string, number>();
  for (const it of byStart) {
    for (let i = active.length - 1; i >= 0; i--) {
      const a = active[i];
      if (a && a.end <= it.from) active.splice(i, 1);
    }
    const used = new Set(active.map((a) => a.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    lanes.set(it.id, lane);
    active.push({ end: it.to, lane });
  }
  return lanes;
}

/** Merged overlap regions between busy, non-free, non-done items (danger rail). */
export function conflictRanges(items: OverlapItem[]): Interval[] {
  const relevant = items.filter((i) => i.busy && !i.free && !i.done);
  const raw: Interval[] = [];
  for (let i = 0; i < relevant.length; i++) {
    for (let j = i + 1; j < relevant.length; j++) {
      const a = relevant[i];
      const b = relevant[j];
      if (!a || !b) continue;
      const from = Math.max(a.from, b.from);
      const to = Math.min(a.to, b.to);
      if (from < to) raw.push({ from, to });
    }
  }
  raw.sort((x, y) => x.from - y.from || x.to - y.to);
  const merged: Interval[] = [];
  for (const r of raw) {
    const last = merged[merged.length - 1];
    if (last && r.from <= last.to) last.to = Math.max(last.to, r.to);
    else merged.push({ from: r.from, to: r.to });
  }
  return merged;
}