// The Environment Agency's survey comes in squares of 5km, named the way
// Ordnance Survey names them: two letters for the 100km square, two digits
// for the 10km square in it, then which quarter of that.

const TILE_M = 5000;
/** The grid's alphabet: no I. */
const LETTERS = "ABCDEFGHJKLMNOPQRSTUVWXYZ";

export interface Tile {
  name: string;
  west: number;
  south: number;
}

export function tileAt(e: number, n: number): Tile {
  const [e100, n100] = [Math.floor(e / 100_000), Math.floor(n / 100_000)];
  // Lettered 5 by 5 from the top left, twice over: 500km squares, then 100km squares in them.
  const down = 19 - n100;
  const letters = LETTERS[down - (down % 5) + Math.floor((e100 + 10) / 5)] + LETTERS[((down * 5) % 25) + (e100 % 5)];
  const ten = (v: number) => Math.floor((v % 100_000) / 10_000);
  const quarter = (n % 10_000 >= TILE_M ? "n" : "s") + (e % 10_000 >= TILE_M ? "e" : "w");
  return { name: `${letters}${ten(e)}${ten(n)}${quarter}`, west: Math.floor(e / TILE_M) * TILE_M, south: Math.floor(n / TILE_M) * TILE_M };
}

/** Every tile a box touches, and the part of the box each one holds. Up to four for anything we ask about. */
export function tilesOver(w: number, s: number, e: number, n: number): { tile: Tile; w: number; s: number; e: number; n: number }[] {
  const parts = [];
  for (let y = Math.floor(s / TILE_M) * TILE_M; y < n; y += TILE_M) {
    for (let x = Math.floor(w / TILE_M) * TILE_M; x < e; x += TILE_M) {
      parts.push({ tile: tileAt(x, y), w: Math.max(w, x), s: Math.max(s, y), e: Math.min(e, x + TILE_M), n: Math.min(n, y + TILE_M) });
    }
  }
  return parts;
}
