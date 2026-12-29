"use client";

// The site in 3D, built from the same layout as the map. It stays mounted
// while the layout changes, so trying another design never moves the camera.
// OrbitControls comes straight from three.js rather than through another
// library.

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Ground } from "@/engine/ground";
import type { Levels } from "@/engine/levels";
import type { BNGPoint, BNGPolygon, LayoutResult } from "@/engine/types";
import { easeInOut, lessMotion } from "@/ui/motion";
import type { ClearLand } from "./drawing/land";
import { buildScene, carShape, crownShape, type Copies } from "./scene3d/buildScene";
import { captureGroundTexture } from "./scene3d/captureGroundTexture";
import { bngToScene, extentCenter, polygonExtent, type Extent, type SceneOrigin } from "./scene3d/coords";
import { rising, setClock, SHADOWS, STOOD_MS, TILT_MS, type Clock } from "./scene3d/rise";
import { LEVEL_LAND, sheet, terrainOf, type Terrain } from "./scene3d/terrain";
import { boardPicture, brickPicture, DAY_HAZE, EVENING_HAZE, groundPicture, poolPicture, skyPicture, tilePicture } from "./scene3d/textures";
import { SUN } from "./drawing/homes";
import { mapPalette } from "./palette";

interface Site3D {
  boundary: BNGPolygon;
  layout: LayoutResult | null;
  zones: ClearLand[];
  theme: "light" | "dark";
  /** The real ground and the layout's levels on it. null = drawn flat. */
  ground: Ground | null;
  levels: Levels | null;
}

/** What the plan was showing when 3D was opened. */
export interface PlanView {
  center: BNGPoint;
  /** m a pixel. */
  resolution: number;
}

interface Scene3DProps extends Site3D {
  /** Where to start from, so the plan itself seems to tilt back. */
  from: PlanView | null;
  /** The first picture is up, so the plan underneath can go. */
  onShown: () => void;
}

interface CameraFrame {
  target: THREE.Vector3;
  /** What has to fit in the picture, from the target. */
  points: THREE.Vector3[];
  /** Longer up the map than across it. */
  isTall: boolean;
  /** How big that is across, m. */
  span: number;
  minDistance: number;
}

const acrossOf = (e: Extent) => Math.max(e.maxX - e.minX, e.maxY - e.minY, 20);

function computeDefaultFrame(layout: LayoutResult | null, boundary: BNGPolygon, origin: SceneOrigin, land: Terrain): CameraFrame {
  const built: BNGPoint[] = [...(layout?.plots ?? []).flatMap((p) => p.plotBng), ...(layout?.roads ?? []).flatMap((r) => r.centerlineBng)];
  // The whole site, unless what's built is only a corner of it and would be a speck.
  const show = built.length > 0 && acrossOf(polygonExtent(boundary)) > 1.6 * acrossOf(polygonExtent(built)) ? built : boundary;
  const e = polygonExtent(show);
  const at = (p: BNGPoint) => {
    const [x, z] = bngToScene(p, origin);
    return new THREE.Vector3(x, land.built(p), z);
  };
  const target = at([(e.minX + e.maxX) / 2, (e.minY + e.maxY) / 2]);
  return { target, points: show.map((p) => at(p).sub(target)), isTall: e.maxY - e.minY > e.maxX - e.minX, span: acrossOf(e), minDistance: 12 };
}

const FOV = 40;
/** How far above the ground the view ends up looking from: low enough to see the sky. */
const LOOK_DOWN = THREE.MathUtils.degToRad(22);
/** The site sits this far below the middle of the picture, as a share of its height, to leave room for the sky. */
const SKY_ROOM = 0.11;

/** The nearest you can stand, looking down and round by this much, with every point still in the picture. */
function fitDistance(points: THREE.Vector3[], round: number, aspect: number): number {
  const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const back = new THREE.Vector3().setFromSphericalCoords(1, Math.PI / 2 - LOOK_DOWN, round);
  const right = new THREE.Vector3(Math.cos(round), 0, -Math.sin(round));
  const up = new THREE.Vector3().crossVectors(back, right);
  // A phone's panel covers the bottom of the picture.
  const [side, bottom] = aspect < 0.8 ? [0.94, 0.5] : [0.92, 0.86];
  return Math.max(20, ...points.map((p) => p.dot(back) + Math.max(Math.abs(p.dot(right)) / (side * aspect), -p.dot(up) / (bottom - 2 * SKY_ROOM)) / half));
}

/** Looking at `target` from `away` metres off, `down` from straight above (0) and `round` from the south. */
interface Stance {
  target: THREE.Vector3;
  away: number;
  down: number;
  round: number;
  low: number;
}

/**
 * Turn, pan and zoom, and the way in: from right above, over the same land
 * as the plan and as close, back to where the whole site can be seen
 * standing up. Paints only while something is moving. Touching it hands
 * the view over there and then.
 */
function Controls({ frame, from, clock, ready, quick, onShown }: { frame: CameraFrame; from: { target: THREE.Vector3; resolution: number } | null; clock: Clock; ready: boolean; quick: boolean; onShown: () => void }) {
  const { gl, invalidate } = useThree();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controlsRef = useRef<OrbitControls | null>(null);
  /** How the way in is going. `began` is null until the first picture is up: that one takes far longer than the rest. */
  const way = useRef<{ start: Stance; end: Stance; began: number | null; held: boolean } | null>(null);

  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = THREE.MathUtils.degToRad(85); // never below the ground
    controls.minDistance = frame.minDistance;
    controls.addEventListener("change", () => invalidate());
    controlsRef.current = controls;

    const aspect = camera.aspect || 1;
    // Look across the longer side, or a long thin site would be seen end-on. On a tall screen end-on fits better.
    const round = frame.isTall && aspect > 1 ? Math.PI / 2 : 0;
    const end: Stance = { target: frame.target, away: fitDistance(frame.points, round, aspect), down: Math.PI / 2 - LOOK_DOWN, round, low: SKY_ROOM };
    // Far enough to see the whole neighbourhood, never so far it's lost.
    controls.maxDistance = end.away * 5;
    const height = from ? (gl.domElement.clientHeight * from.resolution) / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) : Infinity;
    // Zoomed far out, the plan has nothing to match. Start right above the site instead.
    const start: Stance = from && height < end.away * 5 ? { target: from.target, away: height, down: 0, round: 0, low: 0 } : { ...end, down: 0, round: 0, low: 0 };
    way.current = { start, end, began: null, held: false };
    stand(camera, controls, start);

    const hold = () => {
      const w = way.current;
      if (!w || w.held) return;
      w.held = true;
      controls.minPolarAngle = THREE.MathUtils.degToRad(5);
    };
    const canvas = gl.domElement;
    canvas.addEventListener("pointerdown", hold, { capture: true });
    canvas.addEventListener("wheel", hold, { capture: true, passive: true });
    return () => {
      canvas.removeEventListener("pointerdown", hold, { capture: true });
      canvas.removeEventListener("wheel", hold, { capture: true });
      controls.dispose();
    };
    // The opening view only: an edit must not swing the camera round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, gl]);

  useEffect(() => {
    if (ready) invalidate();
  }, [ready, invalidate]);

  useFrame(({ scene }) => {
    const controls = controlsRef.current;
    const w = way.current;
    if (!controls || !w) return;
    if (ready && clock.value < STOOD_MS) {
      const still = lessMotion();
      if (w.began === null) {
        // This one is painted under the plan. The next is the first to move.
        w.began = 0;
        if (still) {
          setClock(clock, STOOD_MS);
          stand(camera, controls, w.end);
        }
        requestAnimationFrame(onShown);
      } else {
        w.began ||= performance.now();
        setClock(clock, (performance.now() - w.began) * (quick ? 1.7 : 1));
        const k = easeInOut(clock.value / TILT_MS);
        if (!w.held) {
          stand(camera, controls, between(w.start, w.end, k));
          if (k === 1) controls.minPolarAngle = THREE.MathUtils.degToRad(5);
        }
      }
      invalidate();
    }
    controls.update();
    for (const l of scene.children) if (l instanceof THREE.DirectionalLight) l.shadow.intensity = THREE.MathUtils.smoothstep(clock.value, SHADOWS.from, SHADOWS.to);
    focus(camera, controls.getDistance());
    // Haze starts beyond the site however far back you stand, and hides where the ground ends.
    if (scene.fog instanceof THREE.Fog) {
      const away = controls.getDistance();
      scene.fog.near = away + frame.span;
      scene.fog.far = away * 1.6 + frame.span * 6;
    }
  });
  return null;
}

/** From high up, the plan and the map under it are too close together to tell apart, unless what's right by the lens is left out. */
function focus(camera: THREE.PerspectiveCamera, away: number) {
  const near = Math.max(0.5, away / 40);
  if (Math.abs(near / camera.near - 1) < 0.05) return;
  camera.near = near;
  camera.updateProjectionMatrix();
}

function between(a: Stance, b: Stance, k: number): Stance {
  const mix = (x: number, y: number) => x + (y - x) * k;
  // Distances by proportion, so the zoom feels even.
  return { target: a.target.clone().lerp(b.target, k), away: a.away * (b.away / a.away) ** k, down: mix(a.down, b.down), round: mix(a.round, b.round), low: mix(a.low, b.low) };
}

function stand(camera: THREE.PerspectiveCamera, controls: OrbitControls, { target, away, down, round, low }: Stance) {
  controls.target.copy(target);
  // Never quite straight down: then there'd be no way up.
  camera.position.setFromSphericalCoords(away, Math.max(1e-4, down), round).add(target);
  // Measured in shares of the picture's height, so it holds at any size. It also sets the picture's shape, so that has to go in as it is.
  camera.setViewOffset(camera.aspect, 1, 0, -low, camera.aspect, 1);
  controls.update();
}

/** The map around the site: sharp close by, then a wider and coarser one that fades away before its edge can be seen. */
const FAR_SPANS = 7;

interface MapPatch {
  texture: THREE.CanvasTexture;
  size: number;
}

/** `solid` is the share of the way out from the middle, 0 to 1, before it starts to fade. */
async function mapPatch(boundary: BNGPolygon, dark: boolean, solid: number, spanM?: number): Promise<MapPatch | null> {
  const got = await captureGroundTexture(boundary, dark, { spanM });
  if (!got?.canvas) return null;
  const canvas = document.createElement("canvas");
  const px = (canvas.width = canvas.height = got.canvas.width);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(got.canvas, 0, 0, px, px);
  const fade = ctx.createRadialGradient(px / 2, px / 2, (px / 2) * solid, px / 2, px / 2, px / 2);
  fade.addColorStop(0, "#000");
  fade.addColorStop(1, "transparent");
  ctx.globalCompositeOperation = "destination-in";
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, px, px);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, size: got.halfWidth * 2 };
}

function Surroundings({ boundary, dark, land, origin, clock, onMap }: { boundary: BNGPolygon; dark: boolean; land: Terrain; origin: SceneOrigin; clock: Clock; onMap: () => void }) {
  const [patches, setPatches] = useState<{ near: MapPatch | null; far: MapPatch | null }>({ near: null, far: null });
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let cancelled = false;
    const e = polygonExtent(boundary);
    const [w, h] = [e.maxX - e.minX, e.maxY - e.minY];
    const put = (which: "near" | "far") => (patch: MapPatch | null) => {
      if (cancelled) return patch?.texture.dispose();
      setPatches((had) => ({ ...had, [which]: patch }));
      if (which === "near") onMap();
      invalidate();
    };
    // Wide enough for the whole site to sit inside the part that hasn't begun to fade.
    mapPatch(boundary, dark, 0.8, Math.max(60, Math.hypot(w, h) * 1.35)).then(put("near"));
    mapPatch(boundary, dark, 0.35, Math.max(400, Math.max(w, h) * FAR_SPANS)).then(put("far"));
    return () => {
      cancelled = true;
    };
  }, [boundary, dark, invalidate, onMap]);
  useEffect(() => () => patches.near?.texture.dispose(), [patches.near]);
  useEffect(() => () => patches.far?.texture.dispose(), [patches.far]);

  const sheets = useMemo(
    () => [patches.far, patches.near].map((p, i) => p && { ...p, shape: sheet(p.size, p.size, [origin.x, origin.y], origin, land.natural, i ? -0.05 : -0.8, 110) }),
    [patches, land, origin]
  );
  useEffect(() => () => sheets.forEach((p) => p?.shape.dispose()), [sheets]);
  // Nothing under the map may come up through it, however far the land falls away.
  const deep = useMemo(() => Math.min(0, ...boundary.map(land.natural), ...boundary.map(land.built)) - 14, [boundary, land]);
  const kind = useMemo(() => rising(clock, "ground"), [clock]);
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, land === LEVEL_LAND ? -1.6 : deep, 0]} renderOrder={-3}>
        <planeGeometry args={[20000, 20000]} />
        <meshBasicMaterial color={dark ? "#141519" : "#e6ebec"} depthWrite={false} />
      </mesh>
      {sheets.map((p, i) => p && (
        <mesh key={p.texture.uuid} geometry={p.shape} renderOrder={i - 2}>
          <meshBasicMaterial map={p.texture} transparent depthWrite={false} toneMapped={false} {...kind} />
        </mesh>
      ))}
    </>
  );
}

const MATTE = { vertexColors: true, side: THREE.DoubleSide } as const;

/** The plan, laid on the ground. */
function SitePlan({ boundary, layout, zones, theme, land, origin, clock }: Pick<Site3D, "boundary" | "layout" | "zones" | "theme"> & { land: Terrain; origin: SceneOrigin; clock: Clock }) {
  const max = useThree((s) => Math.min(s.gl.capabilities.maxTextureSize, window.innerWidth < 768 ? 2048 : 4096));
  const picture = useMemo(() => groundPicture(boundary, layout, zones, theme, max), [boundary, layout, zones, theme, max]);
  useEffect(() => () => picture?.texture.dispose(), [picture]);
  const shape = useMemo(() => picture && sheet(picture.widthM, picture.heightM, [origin.x, origin.y], origin, land.built, 0.02, land === LEVEL_LAND ? 1 : 220, land.levels?.walls), [picture, land, origin]);
  useEffect(() => () => shape?.dispose(), [shape]);
  const kind = useMemo(() => rising(clock, "ground"), [clock]);
  if (!picture || !shape) return null;
  return (
    <mesh geometry={shape} receiveShadow>
      <meshLambertMaterial key={picture.texture.uuid} map={picture.texture} alphaTest={0.5} {...kind} />
    </mesh>
  );
}

/** Many of the same thing, drawn in one go. */
function Many({ of, shape, casts = true, children }: { of: Copies; shape: THREE.BufferGeometry; casts?: boolean; children: ReactNode }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    of.matrices.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, of.colours[i]);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.geometry.setAttribute("when", new THREE.InstancedBufferAttribute(new Float32Array(of.whens.flat()), 3));
    mesh.computeBoundingSphere();
    invalidate();
  }, [of, invalidate]);
  if (of.matrices.length === 0) return null;
  return (
    <instancedMesh key={of.matrices.length} ref={ref} args={[shape, undefined, of.matrices.length]} castShadow={casts} receiveShadow={casts}>
      {children}
    </instancedMesh>
  );
}

function Model({ boundary, layout, zones, theme, land, origin, clock, onMap }: Omit<Site3D, "ground" | "levels"> & { land: Terrain; origin: SceneOrigin; clock: Clock; onMap: () => void }) {
  const dark = theme === "dark";
  const parts = useMemo(() => buildScene(layout, boundary, origin, mapPalette(theme), zones, dark, land), [layout, boundary, zones, theme, origin, dark, land]);
  useEffect(
    () => () => {
      for (const g of [parts.walls, parts.brick, parts.openings, parts.fences, parts.roofs, parts.extras, parts.siteLine, parts.lights]) g?.dispose();
    },
    [parts]
  );
  const kit = useMemo(() => ({ crown: crownShape(), trunk: new THREE.CylinderGeometry(0.7, 1, 1, 7), car: carShape(), tiles: tilePicture(), bricks: brickPicture(), boards: boardPicture(), flat: new THREE.PlaneGeometry(1, 1), pool: poolPicture() }), []);
  useEffect(
    () => () => {
      for (const k of Object.values(kit)) k?.dispose();
    },
    [kit]
  );
  // The sun doesn't move, so its shadows are worked out once for each layout.
  const { gl, invalidate } = useThree();
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, parts, invalidate]);
  const { ground, solid, light, pool } = useMemo(() => ({ ground: rising(clock, "ground"), solid: rising(clock, "solid"), light: rising(clock, "light"), pool: rising(clock, "pool") }), [clock]);
  const reach = useMemo(() => {
    const e = polygonExtent(boundary);
    return Math.hypot(e.maxX - e.minX, e.maxY - e.minY) / 2 + 10;
  }, [boundary]);

  return (
    <>
      <Sky dark={dark} />
      <hemisphereLight args={[dark ? "#aebfec" : "#fdfdff", dark ? "#2a2830" : "#b9c4b0", dark ? 1.25 : 1.45]} />
      {/* The same sun as the plan, so its shadows fall the same way. After dark it's only the last of the light. */}
      <directionalLight
        position={[SUN[0] * reach * 1.3, reach * 1.35, -SUN[1] * reach * 1.3]}
        intensity={dark ? 0.75 : 2.3}
        color={dark ? "#ffc9ae" : "#fff3e0"}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-far={reach * 5}
        shadow-normalBias={0.12}
        shadow-bias={-0.0004}
      />
      <Surroundings boundary={boundary} dark={dark} land={land} origin={origin} clock={clock} onMap={onMap} />
      <SitePlan boundary={boundary} layout={layout} zones={zones} theme={theme} land={land} origin={origin} clock={clock} />
      {[
        { g: parts.walls, map: null },
        { g: parts.extras, map: null },
        { g: parts.brick, map: kit.bricks },
        { g: parts.fences, map: kit.boards },
        { g: parts.roofs, map: kit.tiles },
      ].map(({ g, map }, i) => g && (
        <mesh key={i} geometry={g} castShadow receiveShadow>
          <meshLambertMaterial {...MATTE} {...solid} map={map} />
        </mesh>
      ))}
      {/* Flat on the walls, so a shadow on them would only flicker. */}
      {parts.openings && (
        <mesh geometry={parts.openings}>
          <meshLambertMaterial {...MATTE} {...solid} />
        </mesh>
      )}
      <Many of={parts.crowns} shape={kit.crown}>
        <meshLambertMaterial {...solid} />
      </Many>
      <Many of={parts.trunks} shape={kit.trunk}>
        <meshLambertMaterial {...solid} />
      </Many>
      <Many of={parts.cars} shape={kit.car}>
        <meshLambertMaterial {...MATTE} {...solid} />
      </Many>
      {parts.lights && (
        <mesh geometry={parts.lights}>
          <meshBasicMaterial {...MATTE} {...light} fog={false} />
        </mesh>
      )}
      <Many of={parts.pools} shape={kit.flat} casts={false}>
        <meshBasicMaterial {...pool} map={kit.pool} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </Many>
      {parts.siteLine && (
        <mesh geometry={parts.siteLine}>
          <meshBasicMaterial {...MATTE} {...ground} />
        </mesh>
      )}
    </>
  );
}

/** Stays the same distance off however far you go. In the evening the sun went down where the plan's sun is. */
function Sky({ dark }: { dark: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const picture = useMemo(() => skyPicture(dark, (Math.atan2(-SUN[1], SUN[0]) / (2 * Math.PI) + 1.5) % 1), [dark]);
  useEffect(() => () => picture?.dispose(), [picture]);
  useFrame(({ camera }) => ref.current?.position.copy(camera.position));
  return (
    <mesh ref={ref} renderOrder={-10}>
      <sphereGeometry args={[7000, 48, 24]} />
      <meshBasicMaterial key={picture?.uuid} map={picture} side={THREE.BackSide} fog={false} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Not every browser can draw 3D, and one that can may still refuse. Neither should take the page down. */
function canDraw3D() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

export function Scene3D(props: Scene3DProps) {
  const [ok] = useState(canDraw3D);
  const sorry = <p className="absolute inset-0 grid place-items-center px-8 text-center"><span className="rounded-md bg-sheet px-4 py-3">This browser can’t draw 3D. The plan has everything else.</span></p>;
  return ok ? (
    <Catch fallback={sorry}>
      <View3D {...props} />
    </Catch>
  ) : (
    sorry
  );
}

class Catch extends Component<{ fallback: ReactNode; children: ReactNode }, { broke: boolean }> {
  state = { broke: false };
  static getDerivedStateFromError() {
    return { broke: true };
  }
  render() {
    return this.state.broke ? this.props.fallback : this.props.children;
  }
}

/** How long to wait for the map round the site before going without it, ms. It's nearly always here already. */
const MAP_WAIT_MS = 700;
/** The last site to have made its full entrance. After that it's quicker: nobody wants to wait for the same show twice. */
let lastStood = "";

function View3D({ from, onShown, ground, levels, ...site }: Scene3DProps) {
  const { boundary, layout, theme } = site;
  const origin = useMemo<SceneOrigin>(() => extentCenter(polygonExtent(boundary)), [boundary]);
  // Levels belong to one layout. For the moment it takes to work out new ones, the homes stand on the land as it is.
  const fits = levels !== null && levels.homes.length === (layout?.plots.length ?? 0);
  const land = useMemo(() => (ground ? terrainOf(ground, fits ? levels : null, origin) : LEVEL_LAND), [ground, levels, fits, origin]);
  // Where the view opens is settled once.
  const [opening] = useState(() => {
    const place = JSON.stringify(origin);
    const quick = lastStood === place;
    const [x, z] = from ? bngToScene(from.center, origin) : [0, 0];
    return { place, quick, frame: computeDefaultFrame(layout, boundary, origin, land), from: from && { target: new THREE.Vector3(x, 0, z), resolution: from.resolution } };
  });
  const haze = theme === "dark" ? EVENING_HAZE : DAY_HAZE;
  const [clock] = useState<Clock>(() => ({ value: 0 }));
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(false);
  const begin = useCallback(() => setReady(true), []);
  useEffect(() => {
    const t = setTimeout(begin, MAP_WAIT_MS);
    return () => clearTimeout(t);
  }, [begin]);
  const show = useCallback(() => {
    lastStood = opening.place;
    setShown(true);
    onShown();
  }, [opening, onShown]);
  return (
    <div role="img" aria-label="The site in 3D" className={`absolute inset-0 touch-none transition-opacity duration-200 ${shown ? "" : "opacity-0"}`} style={{ background: haze }}>
      <Canvas shadows="percentage" frameloop="demand" camera={{ fov: FOV, near: 1, far: 8000 }} dpr={[1, 2]} gl={{ antialias: true }} flat>
        <fog attach="fog" args={[haze, 500, 2200]} />
        <Controls frame={opening.frame} from={opening.from} clock={clock} ready={ready} quick={opening.quick} onShown={show} />
        <Model {...site} land={land} origin={origin} clock={clock} onMap={begin} />
      </Canvas>
    </div>
  );
}
