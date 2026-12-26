const PAGE = 8000;
/** Below this, the whole screen is as cheap as describing what changed. */
const SMALL = 1500;

export function page(view: string, offset = 0) {
  const part = view.slice(offset, offset + PAGE);
  const left = view.length - offset - part.length;
  return left > 0
    ? part +
        `\n(${left} more characters. Continue with offset ${offset + part.length}.)`
    : part;
}
/** The lines that left and arrived, each in screen order. */
function diff(old: string[], now: string[]) {
  let start = 0;
  while (start < old.length && old[start] === now[start]) start++;
  let end = 0;
  const most = Math.min(old.length, now.length) - start;
  while (end < most && old.at(-1 - end) === now.at(-1 - end)) end++;
  const a = old.slice(start, old.length - end);
  const b = now.slice(start, now.length - end);
  if (a.length * b.length > 1e6) return { removed: old, added: now };
  // Longest common run of lines, so repeated rows are matched in place.
  const best = Array.from(
    { length: a.length + 1 },
    () => new Uint32Array(b.length + 1),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let k = b.length - 1; k >= 0; k--)
      best[i][k] =
        a[i] === b[k]
          ? best[i + 1][k + 1] + 1
          : Math.max(best[i + 1][k], best[i][k + 1]);
  const removed: number[] = [];
  const added: number[] = [];
  for (let i = 0, k = 0; i < a.length || k < b.length;) {
    if (i < a.length && k < b.length && a[i] === b[k]) {
      i++;
      k++;
    } else if (
      k >= b.length ||
      (i < a.length && best[i + 1][k] >= best[i][k + 1])
    )
      removed.push(start + i++);
    else added.push(start + k++);
  }
  return { removed: inRows(removed, old), added: inRows(added, now) };
}
const ROW = /^\s*- row[ :]/;
const depth = (line: string) => line.search(/\S/);
/** A changed cell means little without its row, so return the whole row. */
function inRows(changed: number[], lines: string[]) {
  const keep = new Set<number>();
  for (const i of changed) {
    keep.add(i);
    let top = i;
    while (
      top > 0 &&
      !(depth(lines[top]) < depth(lines[i]) && ROW.test(lines[top]))
    )
      top--;
    if (!ROW.test(lines[top])) continue;
    let end = top + 1;
    while (end < lines.length && depth(lines[end]) > depth(lines[top])) end++;
    if (i < end) for (let k = top; k < end; k++) keep.add(k);
  }
  return [...keep].sort((a, b) => a - b).map((i) => lines[i]);
}
/** After a step, say only what changed, unless most of the screen did. */
export function update(before: string | undefined, now: string) {
  if (before === now) return { changed: "nothing" as const };
  if (before === undefined || now.length < SMALL) return { view: page(now) };
  const lines = diff(before.split("\n"), now.split("\n"));
  const added = lines.added.join("\n");
  const removed = lines.removed.join("\n");
  if (added.length + removed.length > now.length * 0.4)
    return { view: page(now) };
  return {
    changed: { ...(added && { added }), ...(removed && { removed }) },
  };
}
