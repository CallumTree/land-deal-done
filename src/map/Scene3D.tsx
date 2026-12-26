"use client";

// The site in 3D, built from the same layout as the map. It stays mounted
// while the layout changes, so trying another design never moves the camera.
// OrbitControls comes straight from three.js rather than through another
// library.

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Component, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { BNGPolygon, LayoutResult } from "@/engine/types";
import type { ClearLand } from "./drawing/land";
import { buildScene, carShape, crownShape, type Copies } from "./scene3d/buildScene";
import { captureGroundTexture } from "./scene3d/captureGroundTexture";
import { bngToScene, extentCenter, polygonExtent, type Extent, type SceneOrigin } from "./scene3d/coords";
import { boardPicture, brickPicture, EVENING_HAZE, eveningPicture, groundPicture, poolPicture, tilePicture } from "./scene3d/textures";
import { SUN } from "./drawing/homes";
import { mapPalette } from "./palette";

interface Scene3DProps {
  boundary: BNGPolygon;
  layout: LayoutResult | null;
  zones: ClearLand[];
  theme: "light" | "dark";
}

interface CameraFrame {
  position: THREE.Vector3;
  target: THREE.Vector3;
  /** How big the site is across, m. */
  span: number;
  minDistance: number;
  maxDistance: number;
}

/** Frame what is built, not the whole site: a narrow scheme on a big plot would otherwise be a sliver. */
function layoutFocusExtent(layout: LayoutResult | null, boundary: BNGPolygon): Extent {
  const points: [number, number][] = [];
  for (const plot of layout?.plots ?? []) points.push(...plot.plotBng);
  for (const road of layout?.roads ?? []) points.push(...road.centerlineBng);
  if (points.length === 0) return polygonExtent(boundary);
  return polygonExtent(points);
}

function computeDefaultFrame(layout: LayoutResult | null, boundary: BNGPolygon, origin: SceneOrigin): CameraFrame {
  const focus = layoutFocusExtent(layout, boundary);
  const spanX = focus.maxX - focus.minX;
  const spanY = focus.maxY - focus.minY;
  const span = Math.max(spanX, spanY, 20);
  const distance = span * 1.2;
  const elevation = THREE.MathUtils.degToRad(36);
  const [targetX, targetZ] = bngToScene([(focus.minX + focus.maxX) / 2, (focus.minY + focus.maxY) / 2], origin);
  const target = new THREE.Vector3(targetX, 0, targetZ);

  // Look across the longer side, or a long thin site would be seen end-on.
  const horizontalOffset = spanY > spanX ? new THREE.Vector3(distance * Math.cos(elevation), 0, 0) : new THREE.Vector3(0, 0, distance * Math.cos(elevation));

  return {
    position: target.clone().add(horizontalOffset).add(new THREE.Vector3(0, distance * Math.sin(elevation), 0)),
    target,
    span,
    minDistance: 12,
    maxDistance: Math.max(distance * 4, polygonExtent(boundary).maxX - polygonExtent(boundary).minX), // never clamp zoom-out tighter than the full boundary, so the user can still pull back and see the whole site
  };
}

/** Turn, pan and zoom. Paints only while something is moving. */
function Controls({ frame }: { frame: CameraFrame }) {
  const { camera, gl, invalidate } = useThree();
  const controlsRef = useRef<OrbitControls | null>(null);
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minPolarAngle = THREE.MathUtils.degToRad(5);
    controls.maxPolarAngle = THREE.MathUtils.degToRad(85); // never below the ground
    controls.minDistance = frame.minDistance;
    controls.maxDistance = frame.maxDistance * 1.5;
    // Further back on a tall narrow screen, so the whole site still fits across it.
    const back = Math.max(1, 1.4 / ((camera as THREE.PerspectiveCamera).aspect || 1));
    camera.position.copy(frame.target).addScaledVector(frame.position.clone().sub(frame.target), back);
    controls.target.copy(frame.target);
    controls.addEventListener("change", () => invalidate());
    controls.update();
    controlsRef.current = controls;
    return () => controls.dispose();
    // The opening view only: an edit must not swing the camera round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, gl]);
  useFrame(({ scene }) => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.update();
    // Haze starts beyond the site however far back you stand, and hides where the ground ends.
    if (scene.fog instanceof THREE.Fog) {
      const away = controls.getDistance();
      scene.fog.near = away + frame.span;
      scene.fog.far = away * 1.6 + frame.span * 6;
    }
  });
  return null;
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

function Ground({ boundary, dark }: { boundary: BNGPolygon; dark: boolean }) {
  const [patches, setPatches] = useState<{ near: MapPatch | null; far: MapPatch | null }>({ near: null, far: null });
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let cancelled = false;
    const e = polygonExtent(boundary);
    const [w, h] = [e.maxX - e.minX, e.maxY - e.minY];
    const put = (which: "near" | "far") => (patch: MapPatch | null) => {
      if (cancelled) return patch?.texture.dispose();
      setPatches((had) => ({ ...had, [which]: patch }));
      invalidate();
    };
    // Wide enough for the whole site to sit inside the part that hasn't begun to fade.
    mapPatch(boundary, dark, 0.8, Math.max(60, Math.hypot(w, h) * 1.35)).then(put("near"));
    mapPatch(boundary, dark, 0.35, Math.max(400, Math.max(w, h) * FAR_SPANS)).then(put("far"));
    return () => {
      cancelled = true;
    };
  }, [boundary, dark, invalidate]);
  useEffect(() => () => patches.near?.texture.dispose(), [patches.near]);
  useEffect(() => () => patches.far?.texture.dispose(), [patches.far]);

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.6, 0]}>
        <planeGeometry args={[20000, 20000]} />
        <meshBasicMaterial color={dark ? "#141519" : "#e6ebec"} />
      </mesh>
      {[patches.far, patches.near].map((p, i) => p && (
        <mesh key={p.texture.uuid} rotation={[-Math.PI / 2, 0, 0]} position={[0, i ? -0.05 : -0.8, 0]} renderOrder={i - 2}>
          <planeGeometry args={[p.size, p.size]} />
          <meshBasicMaterial map={p.texture} transparent depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </>
  );
}

const MATTE = { vertexColors: true, side: THREE.DoubleSide } as const;

/** The plan, laid on the ground. */
function SitePlan({ boundary, layout, zones, theme }: Scene3DProps) {
  const max = useThree((s) => Math.min(s.gl.capabilities.maxTextureSize, window.innerWidth < 768 ? 2048 : 4096));
  const picture = useMemo(() => groundPicture(boundary, layout, zones, theme, max), [boundary, layout, zones, theme, max]);
  useEffect(() => () => picture?.texture.dispose(), [picture]);
  if (!picture) return null;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
      <planeGeometry args={[picture.widthM, picture.heightM]} />
      <meshLambertMaterial key={picture.texture.uuid} map={picture.texture} alphaTest={0.5} />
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

function Model({ boundary, layout, zones, theme, origin }: Scene3DProps & { origin: SceneOrigin }) {
  const dark = theme === "dark";
  const parts = useMemo(() => buildScene(layout, boundary, origin, mapPalette(theme), zones, dark), [layout, boundary, zones, theme, origin, dark]);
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
  const reach = useMemo(() => {
    const e = polygonExtent(boundary);
    return Math.hypot(e.maxX - e.minX, e.maxY - e.minY) / 2 + 10;
  }, [boundary]);

  return (
    <>
      {dark && <EveningSky />}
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
      <Ground boundary={boundary} dark={dark} />
      <SitePlan boundary={boundary} layout={layout} zones={zones} theme={theme} />
      {[
        { g: parts.walls, map: null },
        { g: parts.extras, map: null },
        { g: parts.brick, map: kit.bricks },
        { g: parts.fences, map: kit.boards },
        { g: parts.roofs, map: kit.tiles },
      ].map(({ g, map }, i) => g && (
        <mesh key={i} geometry={g} castShadow receiveShadow>
          <meshLambertMaterial {...MATTE} map={map} />
        </mesh>
      ))}
      {/* Flat on the walls, so a shadow on them would only flicker. */}
      {parts.openings && (
        <mesh geometry={parts.openings}>
          <meshLambertMaterial {...MATTE} />
        </mesh>
      )}
      <Many of={parts.crowns} shape={kit.crown}>
        <meshLambertMaterial />
      </Many>
      <Many of={parts.trunks} shape={kit.trunk}>
        <meshLambertMaterial />
      </Many>
      <Many of={parts.cars} shape={kit.car}>
        <meshLambertMaterial {...MATTE} />
      </Many>
      {parts.lights && (
        <mesh geometry={parts.lights}>
          <meshBasicMaterial {...MATTE} fog={false} />
        </mesh>
      )}
      <Many of={parts.pools} shape={kit.flat} casts={false}>
        <meshBasicMaterial map={kit.pool} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </Many>
      {parts.siteLine && (
        <mesh geometry={parts.siteLine}>
          <meshBasicMaterial {...MATTE} />
        </mesh>
      )}
      {zones.map((z, i) => (
        <KeptClear key={i} level={i} ring={z.polygon} origin={origin} colour={mapPalette(theme).keepClear} />
      ))}
    </>
  );
}

/** Stays the same distance off however far you go. The sun went down where the plan's sun is. */
function EveningSky() {
  const ref = useRef<THREE.Mesh>(null);
  const picture = useMemo(() => eveningPicture((Math.atan2(-SUN[1], SUN[0]) / (2 * Math.PI) + 1.5) % 1), []);
  useEffect(() => () => picture?.dispose(), [picture]);
  useFrame(({ camera }) => ref.current?.position.copy(camera.position));
  return (
    <mesh ref={ref} renderOrder={-10}>
      <sphereGeometry args={[7000, 48, 24]} />
      <meshBasicMaterial map={picture} side={THREE.BackSide} fog={false} depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/** Land kept clear, as a flat see-through patch. */
function KeptClear({ ring, origin, colour, level }: { level: number; ring: BNGPolygon; origin: SceneOrigin; colour: string }) {
  const shape = useMemo(() => new THREE.Shape(ring.map((p) => new THREE.Vector2(p[0] - origin.x, p[1] - origin.y))), [ring, origin]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08 + level * 0.015, 0]}>
      <shapeGeometry args={[shape]} />
      <meshBasicMaterial color={colour} transparent opacity={0.4} side={THREE.DoubleSide} />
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
  const sorry = <p className="absolute inset-0 grid place-items-center px-8 text-center text-ink-2">This browser can’t draw 3D. The plan has everything else.</p>;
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

function View3D(props: Scene3DProps) {
  const { boundary, layout, theme } = props;
  const origin = useMemo<SceneOrigin>(() => extentCenter(polygonExtent(boundary)), [boundary]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const frame = useMemo(() => computeDefaultFrame(layout, boundary, origin), []);
  return (
    <div className="absolute inset-0 touch-none" style={{ background: theme === "dark" ? EVENING_HAZE : "linear-gradient(#8fb9d6, #e3ecef 45%)" }}>
      <Canvas shadows="percentage" frameloop="demand" camera={{ fov: 40, near: 1, far: 8000 }} dpr={[1, 2]} gl={{ antialias: true }} flat>
        <fog attach="fog" args={[theme === "dark" ? EVENING_HAZE : "#e3ecef", 500, 2200]} />
        <Controls frame={frame} />
        <Model {...props} origin={origin} />
      </Canvas>
    </div>
  );
}
