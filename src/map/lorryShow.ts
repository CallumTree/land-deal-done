// The bin lorry on its round, drawn to true size on the plan. Behind it is
// all the ground it covered and the line of each wheel: what a highways
// officer looks for. When it has gone, that and the number of moves stay.

import * as geo from "@/engine/geometry";
import type { BNGPolygon, LayoutResult } from "@/engine/types";
import type { Round, Stop } from "@/lib/lorry/drive";
import { AHEAD_M, BEHIND_M, groundCovered, LORRY, wheelAt, WHEELS, type Pose } from "@/lib/lorry/lorry";
import { verdictOf } from "@/lib/lorry/result";
import { plural } from "@/ui/format";
import { easeOut } from "@/ui/motion";
import { roadShapes } from "./drawing/land";
import { light, pathOf, shade, type Answer, type Sheet } from "./answerLayer";
import { inkOn, writer } from "./proof";

const SHADE_MS = 260;
const SHADE = 0.6;
/** Metres a second on the screen, not on the road: a real one takes ten minutes. */
const ROAD_SPEED = 62;
const TURN_SPEED = 19;
/** However big the site, nobody should have to watch for longer than this. */
const LONGEST_MS = 15000;
/** A tick, an exclamation mark, a cross. */
const MARK = { pass: [[[-3.2, 0.3], [-0.9, 2.6], [3.4, -2.4]]], warn: [[[0, -3.4], [0, 0.8]], [[0, 3.2], [0, 3.3]]], fail: [[[-2.6, -2.6], [2.6, 2.6]], [[2.6, -2.6], [-2.6, 2.6]]] } as const;
const STATUS = { dark: { pass: "#4fc892", warn: "#e9a94b", fail: "#ff6b6b" }, light: { pass: "#12754b", warn: "#8f5200", fail: "#c91d2b" } };

/** When the lorry is at each spot, ms. Quick along the roads, slower in the turns, nearly still as it changes direction. */
export function timesOf({ poses, stops }: Round): number[] {
  const turning = new Uint8Array(poses.length);
  for (const s of stops) turning.fill(1, s.from, s.to + 1);
  const gap = (i: number) => Math.hypot(poses[i].x - poses[i - 1].x, poses[i].y - poses[i - 1].y);
  // How far it is to the nearest change of direction, looking both ways.
  const near = poses.map(() => Infinity);
  for (let i = 1; i < poses.length; i++) near[i] = poses[i].back !== poses[i - 1].back ? 0 : near[i - 1] + gap(i);
  for (let i = poses.length - 2; i >= 0; i--) near[i] = Math.min(near[i], near[i + 1] + gap(i + 1));
  const speed = poses.map((_, i) => Math.min(turning[i] ? TURN_SPEED : ROAD_SPEED, 5 + 3 * near[i]));
  // Eases from one speed to the other, both ways.
  const EASE = 4;
  for (let i = 1; i < speed.length; i++) speed[i] = Math.min(speed[i], speed[i - 1] + EASE * gap(i));
  for (let i = speed.length - 2; i >= 0; i--) speed[i] = Math.min(speed[i], speed[i + 1] + EASE * gap(i + 1));
  const out = [0];
  for (let i = 1; i < poses.length; i++) out.push(out[i - 1] + (1000 * gap(i)) / speed[i]);
  return out;
}

export function showLorry(rounds: Round[], layout: LayoutResult, site: BNGPolygon, dark: boolean, then: () => void): Answer {
  const origin = site[0];
  const flat = (x: number, y: number): [number, number] => [x - origin[0], origin[1] - y];
  const sitePath = pathOf([geo.ensureCCW(site)], origin);
  const { tarmac, pavement } = roadShapes(layout, site);
  const roadPath = pathOf([...pavement, ...tarmac], origin);

  // One after another where a site has two ways in.
  const natural = rounds.map(timesOf);
  const total = natural.reduce((t, r) => t + (r[r.length - 1] ?? 0), 0);
  const squash = Math.min(1, LONGEST_MS / Math.max(1, total));
  let began = SHADE_MS;
  const runs = rounds.map((round, i) => {
    const times = natural[i].map((t) => began + t * squash);
    began = times[times.length - 1] ?? began;
    return { round, times };
  });

  // The ground it has covered, added to as it goes.
  const ground = new Path2D();
  const wheels = new Path2D();
  const stretches = rounds.map((r) => groundCovered(r.poses));
  const laid = runs.map(() => 0);
  const layTo = (r: number, to: number) => {
    const covered = stretches[r];
    for (; laid[r] < covered.length && covered[laid[r]].to <= to; laid[r]++) {
      const { to: end, ring } = covered[laid[r]];
      const { poses } = runs[r].round;
      const start = laid[r] > 0 ? covered[laid[r] - 1].to : 0;
      pathOf([geo.ensureCCW(ring)], origin, ground);
      for (const w of WHEELS) {
        wheels.moveTo(...flat(...wheelAt(poses[start], w)));
        for (let i = start + 1; i <= end; i++) wheels.lineTo(...flat(...wheelAt(poses[i], w)));
      }
    }
  };

  const ms = began + 220;
  return {
    origin,
    ms,
    then,
    paint: (sheet, t) => {
      const { ctx, mPerPx } = sheet;
      const ink = inkOn(dark);
      shade(sheet, sitePath, dark, SHADE * Math.min(1, t / SHADE_MS));
      light(sheet, roadPath);
      let lorry: Pose | null = null;
      const done: { stop: Stop; at: number }[] = [];
      runs.forEach(({ round, times }, r) => {
        const last = round.poses.length - 1;
        if (last < 0 || t < times[0]) return;
        let lo = 0;
        for (let hi = last; lo < hi; ) {
          const mid = (lo + hi + 1) >> 1;
          if (times[mid] <= t) lo = mid;
          else hi = mid - 1;
        }
        layTo(r, lo);
        if (lo < last) lorry = along(round.poses[lo], round.poses[lo + 1], (t - times[lo]) / (times[lo + 1] - times[lo] || 1));
        for (const stop of round.stops) if (t >= times[Math.min(stop.to, last)]) done.push({ stop, at: times[Math.min(stop.to, last)] });
      });
      ctx.globalAlpha = dark ? 0.2 : 0.16;
      ctx.fillStyle = ink.ink;
      ctx.fill(ground);
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = ink.ink;
      ctx.lineWidth = Math.max(0.12, 0.8 * mPerPx);
      ctx.stroke(wheels);
      ctx.globalAlpha = 1;
      const write = writer(sheet, ink);
      for (const { stop, at } of done) sign(sheet, stop, flat(...stop.at), easeOut((t - at) / 220), dark, write);
      if (lorry) drawLorry(sheet, lorry, flat, dark);
    },
  };
}

function along(a: Pose, b: Pose, k: number): Pose {
  const by = Math.atan2(Math.sin(b.turn - a.turn), Math.cos(b.turn - a.turn));
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, turn: a.turn + by * k, back: b.back };
}

/** Left at each turning place: met or not, and in how many moves. */
function sign({ ctx, mPerPx }: Sheet, stop: Stop, [x, y]: [number, number], k: number, dark: boolean, write: ReturnType<typeof writer>) {
  const verdict = verdictOf(stop.moves);
  ctx.save();
  ctx.globalAlpha = k;
  ctx.translate(x, y);
  ctx.scale(mPerPx * (0.7 + 0.3 * k), mPerPx * (0.7 + 0.3 * k));
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fillStyle = STATUS[dark ? "dark" : "light"][verdict];
  ctx.strokeStyle = dark ? "#000" : "#fff";
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  for (const [first, ...rest] of MARK[verdict]) {
    ctx.moveTo(first[0] * 1.3, first[1] * 1.3);
    for (const p of rest) ctx.lineTo(p[0] * 1.3, p[1] * 1.3);
  }
  ctx.stroke();
  ctx.restore();
  write(x, y + 19 * mPerPx, stop.moves === null ? "Can’t turn" : plural(stop.moves, "move"), 12, { how: k, must: true });
}

function drawLorry({ ctx, mPerPx }: Sheet, pose: Pose, flat: (x: number, y: number) => [number, number], dark: boolean) {
  ctx.save();
  ctx.translate(...flat(pose.x, pose.y));
  ctx.rotate(-pose.turn);
  const half = LORRY.widthM / 2;
  const box = (x0: number, x1: number, y0: number, y1: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  };
  // Headlights, or reversing lights: which way it's going, seen at a glance.
  const beam = (from: number, to: number, strength: number) => {
    const glow = ctx.createLinearGradient(from, 0, to, 0);
    glow.addColorStop(0, dark ? `rgba(255,240,205,${strength})` : `rgba(255,190,60,${strength})`);
    glow.addColorStop(1, "rgba(255,240,205,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.moveTo(from, -half * 0.8);
    ctx.lineTo(to, -half * 2.4);
    ctx.lineTo(to, half * 2.4);
    ctx.lineTo(from, half * 0.8);
    ctx.fill();
  };
  if (pose.back) beam(-BEHIND_M, -BEHIND_M - 7, 0.55);
  else beam(AHEAD_M, AHEAD_M + 12, 0.6);
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 1.6 / mPerPx;
  ctx.shadowOffsetX = 1 / mPerPx;
  ctx.shadowOffsetY = -0.8 / mPerPx;
  box(-BEHIND_M, AHEAD_M, -half, half, "#8d979c");
  ctx.shadowColor = "transparent";
  const cab = AHEAD_M - 2.4;
  box(-BEHIND_M + 1.5, cab - 0.25, -half, half, "#eef1f1");
  box(-BEHIND_M, -BEHIND_M + 1.5, -half * 0.9, half * 0.9, "#3a4449");
  box(cab, AHEAD_M, -half, half, "#f9faf9");
  box(AHEAD_M - 0.75, AHEAD_M - 0.2, -half * 0.86, half * 0.86, "#1d262b");
  if (mPerPx < 0.2) {
    ctx.strokeStyle = "#b9c1c4";
    ctx.lineWidth = 0.08;
    ctx.beginPath();
    for (let x = -BEHIND_M + 2.4; x < cab - 0.6; x += 1.15) {
      ctx.moveTo(x, -half);
      ctx.lineTo(x, half);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = "#20292e";
  ctx.lineWidth = Math.max(0.08, 1 * mPerPx);
  ctx.strokeRect(-BEHIND_M, -half, LORRY.lengthM, LORRY.widthM);
  ctx.restore();
}

