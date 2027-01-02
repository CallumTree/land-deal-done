// The land there is to choose from, drawn over the map before there's a
// site. From far off each piece is a blue dot, so the whole country lights up
// where councils have set land aside. Close to, it's the outline with a
// village in it (litLand.ts), or a pin where the council's outline isn't ours
// to use.

import type Layer from "ol/layer/Layer";
import * as geo from "@/engine/geometry";
import type { BNGPoint, BNGPolygon } from "@/engine/types";
import { allocated, everyDot, homesSaid, inFigures, insideOf, landIn, setAsideAt, type Brownfield, type Inside, type Listed, type SetAside, type Square } from "@/lib/find/land";
import { pathOf } from "./answerLayer";
import { litLand } from "./litLand";
import type { MapPalette } from "./palette";

/** Metres per pixel. Further out than this it's all dots. */
const OUTLINES_FROM = 30;
/** And nobody wants what's inside them until they're this close. */
const INSIDES_FROM = 10;
/** An outline smaller than this many pixels is still a dot. */
const TOO_SMALL_PX = 9;
/** How near a finger has to land to a dot. */
const TOUCH_PX = 20;

export interface Tapped {
  at: BNGPoint;
  set?: SetAside;
  brown?: Brownfield;
  listed?: Listed;
}

export interface FindLayer {
  layer: Layer;
  /** The outline that has been picked, if any, and whether it's one of the council's. */
  show: (picked: BNGPolygon[] | null, set: SetAside | null, colours: MapPalette, dark: boolean) => void;
  /** Fetch what's in view. */
  look: (box: number[], resolution: number) => void;
  tapped: (at: BNGPoint, resolution: number) => Tapped;
}

const widthOf = (ring: BNGPolygon) => {
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
};
const middleOf = (ring: BNGPolygon): BNGPoint => {
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
};

/** Where its name goes: under the widest part, off what's drawn inside. */
function underneath(ring: BNGPolygon): BNGPoint {
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  const [w, s, e, n] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  let [heart, room] = [middleOf(ring), -1];
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
    const p: BNGPoint = [w + ((i + 0.5) * (e - w)) / 12, s + ((j + 0.5) * (n - s)) / 12];
    if (!geo.pointInPolygon(p, ring)) continue;
    const r = Math.min(...ring.map((a, k) => geo.distancePointToSegment(p, a, ring[(k + 1) % ring.length])));
    if (r > room) [heart, room] = [p, r];
  }
  let y = heart[1];
  ring.forEach((a, k) => {
    const b = ring[(k + 1) % ring.length];
    if (a[0] > heart[0] !== b[0] > heart[0]) y = Math.min(y, a[1] + ((heart[0] - a[0]) * (b[1] - a[1])) / (b[0] - a[0]));
  });
  return [heart[0], y];
}

export async function createFindLayer(zIndex: number): Promise<FindLayer> {
  const { default: Layer } = await import("ol/layer/Layer");
  const box = document.createElement("div");
  box.className = "find-land";
  const canvas = box.appendChild(document.createElement("canvas"));
  for (const e of [box, canvas]) Object.assign(e.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  box.style.pointerEvents = "none";
  const ctx = canvas.getContext("2d");
  let font = "";
  let dots: { set: number[]; brown: number[]; spot: number[] } | null = null;
  let land: Square = { set: [], brown: [], listed: [] };
  let looked = "";
  let insides = new Map<number, Inside>();
  let lookedInside = "";
  const lit = litLand();
  let picked: BNGPolygon[] | null = null;
  let pickedSet: SetAside | null = null;
  let c: MapPalette | null = null;
  let isDark = true;
  /** Worked out once for each piece: it's asked for on every frame. */
  const sizes = new Map<number, { width: number; middle: BNGPoint; under?: BNGPoint }>();
  const sizeOf = (a: SetAside) => {
    let s = sizes.get(a.id);
    if (!s) sizes.set(a.id, (s = { width: widthOf(a.rings[0]), middle: middleOf(a.rings[0]) }));
    return s;
  };

  const layer = new Layer({
    zIndex,
    render: ({ size: [w, h], pixelRatio: screen, viewState: { center, resolution } }) => {
      const ratio = Math.min(screen, 2);
      const [pw, ph] = [Math.round(w * ratio), Math.round(h * ratio)];
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      } else {
        ctx?.setTransform(1, 0, 0, 1, 0, 0);
        ctx?.clearRect(0, 0, pw, ph);
      }
      if (!ctx || !c) return box;
      ctx.setTransform(ratio, 0, 0, ratio, pw / 2, ph / 2);
      const x = (e: number) => (e - center[0]) / resolution;
      const y = (n: number) => (center[1] - n) / resolution;
      const seen = (px: number, py: number, room = 20) => Math.abs(px) < w / 2 + room && Math.abs(py) < h / 2 + room;
      const spot = (px: number, py: number, r: number, hollow: boolean) => {
        ctx.beginPath();
        ctx.arc(px, py, r, 0, 2 * Math.PI);
        if (hollow) {
          ctx.fillStyle = c!.handleRim;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          ctx.fillStyle = c!.handle;
          ctx.fill();
        }
      };

      if (resolution > OUTLINES_FROM) {
        if (!dots) return box;
        // Bigger as they come nearer, so they never crowd each other out.
        const r = Math.min(3.5, Math.max(1.1, 260 / resolution));
        ctx.fillStyle = c.handle;
        for (const [list, strength] of [[dots.brown, 0.45], [dots.set, 1], [dots.spot, 1]] as const) {
          ctx.globalAlpha = strength;
          for (let i = 0; i < list.length; i += 2) {
            const [px, py] = [x(list[i] * 100 + 50), y(list[i + 1] * 100 + 50)];
            if (seen(px, py)) ctx.fillRect(px - r, py - r, 2 * r, 2 * r);
          }
        }
        ctx.globalAlpha = 1;
        return box;
      }

      const words: { text: string; at: [number, number] }[] = [];
      // The picked one last, so its light falls on the others.
      for (const a of pickedSet ? [...land.set.filter((o) => o.id !== pickedSet!.id), pickedSet] : land.set) {
        const { width, middle } = sizeOf(a);
        const [px, py] = [x(middle[0]), y(middle[1])];
        const wide = width / resolution;
        if (!seen(px, py, wide)) continue;
        if (wide < TOO_SMALL_PX) {
          // Too small to show it's built, and a dot would only send somebody there.
          if (!a.built) {
            ctx.strokeStyle = c.handle;
            spot(px, py, 3.5, false);
          }
          continue;
        }
        ctx.save();
        ctx.translate(x(a.rings[0][0][0]), y(a.rings[0][0][1]));
        ctx.scale(1 / resolution, 1 / resolution);
        const isPicked = a.id === pickedSet?.id;
        lit.draw(ctx, a, { resolution, dark: isDark, as: isPicked ? "picked" : picked ? "faded" : null, inside: insides.get(a.id) });
        ctx.restore();
        // The council's number, never ours.
        if (wide > 64 && a.homes !== null && a.pieces === 1 && (!picked || isPicked)) {
          const under = (sizeOf(a).under ??= underneath(a.rings[0]));
          words.push({ text: a.built ? "Built" : `${allocated(a.plan)} ${inFigures(a.homes)}`, at: [x(under[0]), y(under[1]) + 15] });
        }
      }
      ctx.strokeStyle = c.handle;
      for (const b of land.brown) {
        const [px, py] = [x(b.at[0]), y(b.at[1])];
        if (seen(px, py)) spot(px, py, resolution > 12 ? 3 : 5, true);
      }
      for (const l of land.listed) {
        const [px, py] = [x(l.at[0]), y(l.at[1])];
        if (!seen(px, py)) continue;
        if (resolution <= 12) {
          ctx.fillStyle = c.handleRim;
          ctx.beginPath();
          ctx.arc(px, py, 9, 0, 2 * Math.PI);
          ctx.fill();
        }
        spot(px, py, resolution > 12 ? 4 : 7, false);
        if (resolution <= 12) words.push({ text: homesSaid(l.homes)!, at: [px, py + 20] });
      }

      if (picked && !pickedSet) {
        ctx.save();
        ctx.translate(x(picked[0][0][0]), y(picked[0][0][1]));
        ctx.scale(1 / resolution, 1 / resolution);
        const path = pathOf(picked, picked[0][0]);
        ctx.fillStyle = c.siteWash;
        ctx.fill(path, "evenodd");
        ctx.strokeStyle = c.siteLine;
        ctx.lineWidth = 3 * resolution;
        ctx.stroke(path);
        ctx.restore();
      }

      font ||= getComputedStyle(canvas).fontFamily || "sans-serif";
      ctx.font = `600 13px ${font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = isDark ? "rgba(0,0,0,0.75)" : "rgba(255,255,255,0.9)";
      ctx.fillStyle = isDark ? "#fff" : "#13212a";
      // Where two would run into each other, the first is enough until the map is closer.
      const taken: [number, number, number][] = [];
      for (const { text, at } of words) {
        const half = ctx.measureText(text).width / 2 + 3;
        if (taken.some(([tx, ty, th]) => Math.abs(tx - at[0]) < th + half && Math.abs(ty - at[1]) < 17)) continue;
        taken.push([...at, half]);
        ctx.strokeText(text, ...at);
        ctx.fillText(text, ...at);
      }
      return box;
    },
  });

  everyDot().then(
    (d) => {
      dots = d;
      layer.changed();
    },
    // Without the dots the map still works, and the outlines are asked for by themselves.
    () => {}
  );

  return {
    layer,
    show: (p, set, colours, dark) => {
      [picked, pickedSet, c, isDark] = [p, set, colours, dark];
      layer.changed();
    },
    look: (view, resolution) => {
      if (resolution > OUTLINES_FROM) return;
      const key = view.map((v) => Math.floor(v / 20_000)).join();
      if (resolution <= INSIDES_FROM && key !== lookedInside) {
        lookedInside = key;
        insideOf(view).then(
          (found) => {
            if (lookedInside !== key) return;
            insides = found;
            layer.changed();
          },
          // The outlines still say where the land is.
          () => {
            if (lookedInside === key) lookedInside = "";
          }
        );
      }
      if (key === looked) return;
      looked = key;
      landIn(view).then(
        (found) => {
          if (looked !== key) return;
          land = found;
          layer.changed();
        },
        () => {
          if (looked === key) looked = "";
        }
      );
    },
    tapped: (at, resolution) => {
      if (resolution > OUTLINES_FROM) return { at };
      const near = (p: BNGPoint) => Math.hypot(p[0] - at[0], p[1] - at[1]) / resolution;
      const nearest = <T extends { at: BNGPoint }>(list: T[]) => list.map((b) => ({ b, d: near(b.at) })).sort((a, b) => a.d - b.d).find(({ d }) => d < TOUCH_PX)?.b;
      const listed = nearest(land.listed);
      if (listed) return { at, listed };
      const brown = nearest(land.brown);
      if (brown) return { at, brown };
      const inside = setAsideAt(land, at);
      if (inside) return { at, set: inside };
      const small = land.set.filter((a) => !a.built && sizeOf(a).width / resolution < 2 * TOUCH_PX).map((a) => ({ a, d: near(sizeOf(a).middle) })).sort((a, b) => a.d - b.d)[0];
      return small && small.d < TOUCH_PX ? { at, set: small.a } : { at };
    },
  };
}
