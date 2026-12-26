// What it costs to shape sloping ground, to start from. All three are the
// user's to change: they vary a lot with what's in the ground and how far
// the nearest tip is. Prices are before VAT.

import type { GroundRates } from "../engine/levels";

export const GROUND_RATES: GroundRates = { wallPerSqm: 320, earthPerM3: 12, awayPerM3: 45 };

export const GROUND_RATE_SOURCES: Record<keyof GroundRates, string> = {
  wallPerSqm: "Checkatrade, 2026: average for a blockwork or masonry retaining wall",
  earthPerM3: "Independent construction cost review for Dorset Council (EMRC, 2025): cut to fill, about £12 a m³",
  awayPerM3: "constructionrates.co.uk: clean soil taken off site £45 a m³, soil brought in £41",
};
