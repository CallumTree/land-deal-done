// A made-up square of map in the form Ordnance Survey sends them, for tests.
// The real ones aren't ours to put in the repository. All of it is land, with
// a road across the middle, top to bottom, a tenth of the square wide.

const EXTENT = 4096;

function varint(n: number): number[] {
  const out: number[] = [];
  for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) + 128);
  return [...out, n];
}
const whole = (tag: number, n: number) => [...varint(tag * 8), ...varint(n)];
const bytes = (tag: number, b: number[]) => [...varint(tag * 8 + 2), ...varint(b.length), ...b];
const text = (tag: number, s: string) => bytes(tag, [...Buffer.from(s)]);
const zigzag = (n: number) => (n < 0 ? -n * 2 - 1 : n * 2);

/** One box, west to east and top to bottom, in a layer of its own. */
function layer(name: string, [w, n, e, s]: [number, number, number, number], says: Record<string, string> = {}): number[] {
  const steps = [1 * 8 + 1, zigzag(w), zigzag(n), 3 * 8 + 2, zigzag(e - w), zigzag(0), zigzag(0), zigzag(s - n), zigzag(w - e), zigzag(0), 1 * 8 + 7];
  const tags = Object.keys(says).flatMap((_, i) => [i, i]);
  const feature = [...(tags.length ? bytes(2, tags.flatMap(varint)) : []), ...whole(3, 3), ...bytes(4, steps.flatMap(varint))];
  return bytes(3, [
    ...whole(15, 2),
    ...text(1, name),
    ...bytes(2, feature),
    ...Object.keys(says).flatMap((k) => text(3, k)),
    ...Object.values(says).flatMap((v) => bytes(4, text(1, v))),
    ...whole(5, EXTENT),
  ]);
}

const all: [number, number, number, number] = [0, 0, EXTENT, EXTENT];
export const square = (detailed: boolean) =>
  Buffer.from([
    ...layer("Background", all),
    ...layer("GB_land", all),
    ...(detailed ? layer("trn_fts_roadtrackorpath", [EXTENT * 0.45, 0, EXTENT * 0.55, EXTENT].map(Math.round) as typeof all, { description: "Road" }) : []),
  ]);
