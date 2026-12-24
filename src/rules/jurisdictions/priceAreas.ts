// Which of the council's four price areas a site is in, from the community
// it stands in. The areas are the viability report's own (Appendix B, "Market
// Areas and Band Values", May 2024), which lists villages and towns. Each
// community here goes by the places it holds on that list. One that isn't on
// it is left out, and the app starts from the lower middle area.

import { WALES_RISE_IN_TWO_YEARS } from "../salePrices";
import type { MarketBand, MarketBandRow } from "./types";

/** The report's price per m² for an area, at today's prices. */
export const areaSalesPerSqm = (row: MarketBandRow): number => Math.round((row.salesPricePerSqm.value * WALES_RISE_IN_TWO_YEARS) / 10) * 10;
export const AREA_PRICE_RISE_SOURCE = `Moved from 2024 to 2026 by what new homes sell for in Wales, up ${((WALES_RISE_IN_TWO_YEARS - 1) * 100).toFixed(1)}% (Office for National Statistics)`;

const PEMBROKESHIRE: Record<MarketBand, string[]> = {
  1: [
    "Martletwy", "Boncath", "Clydau", "Crymych", "Eglwyswrw", "Manordeifi",
    "Ambleston", "Brawdy", "Fishguard and Goodwick", "Hayscastle", "Letterston", "Llanrhian", "Maenclochog", "Mathry", "Mynachlog-ddu", "Puncheston", "Scleddau", "Trecwn", "Wolfscastle",
    "Johnston", "Milford Haven", "Rosemarket", "Tiers Cross",
  ],
  2: [
    "Camrose", "Jeffreyston", "Lampeter Velfrey", "Llandissilio West", "Llawhaden", "Nolton and Roch", "Spittal", "Wiston",
    "Burton", "Freystrop", "Hook", "Llangwm", "Llanstadwell", "Neyland",
    "Cosheston", "Pembroke Dock", "Cilgerran", "St. Dogmaels",
  ],
  3: ["Clunderwen", "Haverfordwest", "Merlin's Bridge", "Rudbaxton", "Uzmaston and Boulston and Slebech", "Uzmaston, Boulston and Slebech", "Carew", "East Williamston", "Kilgetty/Begelly", "Hundleton", "Lamphey", "Pembroke"],
  4: ["Narberth", "Templeton", "Penally", "St. Florence", "St. Mary Out Liberty"],
};

const plain = (name: string) => name.toLowerCase().replace(/[^a-z]/g, "");
const BY_COMMUNITY = new Map(([1, 2, 3, 4] as const).flatMap((band) => PEMBROKESHIRE[band].map((name) => [plain(name), band] as const)));

export function priceAreaOf({ parish, ward }: { parish: string | null; ward: string | null }): MarketBand | null {
  if (!parish) return null;
  // Milford Haven is the lowest area, "excluding Steynton", which is most of its north ward.
  if (plain(parish) === "milfordhaven" && ward && /north/i.test(ward)) return 2;
  return BY_COMMUNITY.get(plain(parish)) ?? null;
}
