// How a site stands up in 3D. It opens flat, looking just like the plan it
// came from. Then the view tilts back, the homes grow up out of the ground
// from the entrance outwards, and the lights come on along the streets.
//
// It all runs off one clock on the graphics card: nothing is rebuilt.

import type * as THREE from "three";

/** ms, all on the same clock. Each part starts before the last one has finished. */
export const TILT_MS = 1150;
const HOMES = { from: 260, spread: 620, each: 460 };
const LIGHTS = { from: 950, spread: 800, each: 90 };
export const SHADOWS = { from: 850, to: 1450 };
export const STOOD_MS = Math.max(HOMES.from + HOMES.spread + HOMES.each, LIGHTS.from + LIGHTS.spread + LIGHTS.each, SHADOWS.to);

/** Everything's height at the start: enough to keep a roof above its walls. */
const FLAT = 0.03;
/** A window or a lamp before it comes on, as light. */
const UNLIT = "vec3(0.033, 0.058, 0.078)";

export interface Clock {
  value: number;
}
export const setClock = (clock: Clock, at: number) => {
  clock.value = Math.min(STOOD_MS, at);
};

/** When something rises and when its light comes on, both 0 (first) to 1 (last), and the height of the ground it stands on. */
export type When = [rise: number, light: number, ground: number];
/** The land itself starts flat like the plan, and takes its shape as the view tilts. */
const LAND = `(1.0 - pow(1.0 - clamp(uClock / ${TILT_MS.toFixed(1)}, 0.0, 1.0), 3.0))`;

const ms = (n: number) => n.toFixed(1);
const share = (when: string, { from, spread, each }: typeof HOMES) => `clamp((uClock - ${ms(from)} - ${when} * ${ms(spread)}) / ${ms(each)}, 0.0, 1.0)`;

/** `ground` only takes its shape. `solid` things grow. `light` ones are dark until their time comes. `pool` is light on the ground, so there's nothing there before it. */
export type Kind = "ground" | "solid" | "light" | "pool";

/** What a material needs to follow the clock. */
export function rising(clock: Clock, kind: Kind) {
  return {
    customProgramCacheKey: () => `rising ${kind}`,
    onBeforeCompile: (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uClock = clock;
      const lit = kind === "light" || kind === "pool";
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>\nattribute vec3 when;\nuniform float uClock;\n${lit ? "varying float vLit;" : ""}`)
        .replace(
          "#include <project_vertex>",
          `vec4 mvPosition = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            mvPosition = instanceMatrix * mvPosition;
          #endif
          mvPosition.y = when.z * ${LAND} + (mvPosition.y - when.z)${kind === "ground" ? "" : ` * mix(${FLAT}, 1.0, 1.0 - pow(1.0 - ${share("when.x", HOMES)}, 3.0))`};
          ${lit ? `vLit = ${share("when.y", LIGHTS)};` : ""}
          mvPosition = modelViewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;`
        );
      if (!lit) return;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vLit;")
        .replace("#include <color_fragment>", `#include <color_fragment>\n${kind === "pool" ? "diffuseColor.a *= vLit;" : `diffuseColor.rgb = mix(${UNLIT}, diffuseColor.rgb, vLit);`}`);
    },
  };
}
