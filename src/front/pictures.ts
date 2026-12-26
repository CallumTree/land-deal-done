// The front page's pictures. Each is the same made-up field, laid out by
// Arnor's own engine and photographed in 3D: see scripts/pictures. `wide`
// is for a screen on its side, `tall` for a phone.

import type { StaticImageData } from "next/image";
import aboveTall from "./pictures/above-tall.webp";
import aboveWide from "./pictures/above-wide.webp";
import fieldTall from "./pictures/field-tall.webp";
import fieldWide from "./pictures/field-wide.webp";
import homesTall from "./pictures/homes-tall.webp";
import homesWide from "./pictures/homes-wide.webp";
import linesTall from "./pictures/lines-tall.webp";
import linesWide from "./pictures/lines-wide.webp";
import planTall from "./pictures/plan-tall.webp";
import planWide from "./pictures/plan-wide.webp";
import streetTall from "./pictures/street-tall.webp";
import streetWide from "./pictures/street-wide.webp";

export interface Picture {
  wide: StaticImageData;
  tall: StaticImageData;
  /** What it shows, for anyone who can't see it. */
  alt: string;
}

export const PICTURES = {
  field: { wide: fieldWide, tall: fieldTall, alt: "An empty field by an estuary at sunset, with a glowing red line round its edge" },
  plan: { wide: planWide, tall: planTall, alt: "The same field at dusk, with its new roads, plots and homes drawn on the grass in lines of light" },
  homes: { wide: homesWide, tall: homesTall, alt: "The same field after dark, now a street of homes with their windows lit" },
  lines: { wide: linesWide, tall: linesTall, alt: "The layout from straight above, drawn in lines of light: roads, turning circles, plots and homes" },
  above: { wide: aboveWide, tall: aboveTall, alt: "The same view with the homes built: roofs, gardens, parked cars and street lamps" },
  street: { wide: streetWide, tall: streetTall, alt: "The new street from just above the rooftops at nightfall, its windows lit" },
} satisfies Record<string, Picture>;
