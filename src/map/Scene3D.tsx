"use client";

// The site in 3D, built from the same layout as the map. It stays mounted
// while the layout changes, so trying another design never moves the camera.
// OrbitControls comes straight from three.js rather than through another
// library.

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { BNGPolygon, LayoutResult } from "@/engine/types";
import { buildSceneGeometry } from "./scene3d/buildSceneGeometry";
import { captureGroundTexture } from "./scene3d/captureGroundTexture";
import { bngToScene, extentCenter, polygonExtent, type Extent, type SceneOrigin } from "./scene3d/coords";
import { mapPalette } from "./palette";

interface Scene3DProps {
  boundary: BNGPolygon;
  layout: LayoutResult | null;
  zones: BNGPolygon[];
  theme: "light" | "dark";
}

interface CameraFrame {
  position: THREE.Vector3;
  target: THREE.Vector3;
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
  const distance = span * 1.35;
  const elevation = THREE.MathUtils.degToRad(38);
  const [targetX, targetZ] = bngToScene([(focus.minX + focus.maxX) / 2, (focus.minY + focus.maxY) / 2], origin);
  const target = new THREE.Vector3(targetX, 0, targetZ);

  // Look across the longer side, or a long thin site would be seen end-on.
  const horizontalOffset = spanY > spanX ? new THREE.Vector3(distance * Math.cos(elevation), 0, 0) : new THREE.Vector3(0, 0, distance * Math.cos(elevation));

  return {
    position: target.clone().add(horizontalOffset).add(new THREE.Vector3(0, distance * Math.sin(elevation), 0)),
    target,
    minDistance: distance * 0.25,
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
    controls.maxDistance = frame.maxDistance;
    camera.position.copy(frame.position);
    controls.target.copy(frame.target);
    controls.addEventListener("change", () => invalidate());
    controls.update();
    controlsRef.current = controls;
    return () => controls.dispose();
    // The opening view only: an edit must not swing the camera round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, gl]);
  useFrame(() => {
    controlsRef.current?.update();
  });
  return null;
}

function Ground({ boundary, dark }: { boundary: BNGPolygon; dark: boolean }) {
  const [ground, setGround] = useState<{ texture: THREE.CanvasTexture; size: number } | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    let cancelled = false;
    captureGroundTexture(boundary, dark).then((result) => {
      if (cancelled || !result?.canvas) return;
      const texture = new THREE.CanvasTexture(result.canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      setGround({ texture, size: result.halfWidth * 2 });
      invalidate();
    });
    return () => {
      cancelled = true;
    };
  }, [boundary, dark, invalidate]);
  useEffect(() => () => ground?.texture.dispose(), [ground]);

  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.6, 0]}>
        <planeGeometry args={[6000, 6000]} />
        <meshBasicMaterial color={dark ? "#1c2a33" : "#e6ebec"} />
      </mesh>
      {ground && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
          <planeGeometry args={[ground.size, ground.size]} />
          <meshBasicMaterial map={ground.texture} toneMapped={false} />
        </mesh>
      )}
    </>
  );
}

const MATTE = { vertexColors: true, side: THREE.DoubleSide } as const;

function Model({ boundary, layout, zones, theme, origin }: Scene3DProps & { origin: SceneOrigin }) {
  const parts = useMemo(() => buildSceneGeometry(layout, boundary, origin, mapPalette(theme), zones), [layout, boundary, zones, theme, origin]);
  useEffect(
    () => () => {
      for (const g of Object.values(parts)) (g as THREE.BufferGeometry | null)?.dispose();
    },
    [parts]
  );
  const reach = useMemo(() => {
    const e = polygonExtent(boundary);
    return Math.hypot(e.maxX - e.minX, e.maxY - e.minY) / 2 + 10;
  }, [boundary]);

  return (
    <>
      <hemisphereLight args={["#ffffff", theme === "dark" ? "#2b3b44" : "#c9d2d5", theme === "dark" ? 1.2 : 1.5]} />
      {/* Morning sun from the south-east, so the sides facing the camera are lit. */}
      <directionalLight
        position={[reach * 0.9, reach * 1.1, reach * 0.7]}
        intensity={theme === "dark" ? 1.7 : 2}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-far={reach * 5}
        shadow-normalBias={0.4}
      />
      <Ground boundary={boundary} dark={theme === "dark"} />
      {[parts.gardens, parts.roads].map((g, i) => g && (
        <mesh key={i} geometry={g} receiveShadow>
          <meshLambertMaterial {...MATTE} />
        </mesh>
      ))}
      {parts.homes && (
        <mesh geometry={parts.homes} castShadow receiveShadow>
          <meshLambertMaterial {...MATTE} />
        </mesh>
      )}
      {parts.siteLine && (
        <mesh geometry={parts.siteLine}>
          <meshBasicMaterial {...MATTE} />
        </mesh>
      )}
      {parts.restrictions && (
        <mesh geometry={parts.restrictions}>
          <meshBasicMaterial {...MATTE} transparent opacity={0.45} />
        </mesh>
      )}
    </>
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
    <div className="absolute inset-0 touch-none">
      <Canvas shadows="percentage" frameloop="demand" camera={{ fov: 40, near: 1, far: 8000 }} dpr={[1, 2]} gl={{ antialias: true }} flat>
        <color attach="background" args={[theme === "dark" ? "#0e171c" : "#dfe8ec"]} />
        <fog attach="fog" args={[theme === "dark" ? "#0e171c" : "#dfe8ec", 600, 2500]} />
        <Controls frame={frame} />
        <Model {...props} origin={origin} />
      </Canvas>
    </div>
  );
}
