// What councils ask for: the share of affordable homes above all, which moves
// the land value more than anything but sale prices. Read from each council's
// own papers; every entry says where and when.
//
// One share for the whole council is rare. Most go by part of the council, or
// by whether the land has been built on before. We can tell neither from the
// red line yet, so:
// - one share: it's used.
// - it only depends on greenfield or brownfield: greenfield, which is the
//   higher, with the other one tap away.
// - it depends on where: the user taps which, and the land value waits.

import type { PricedAt } from "./today";

export interface Ask {
  /** Which part of the council, or which kind of land. Null = everywhere. */
  where: string | null;
  /** From this many homes, this share. Smallest first. */
  steps: readonly (readonly [homes: number, percent: number])[];
  land?: "greenfield" | "brownfield";
}
export interface CouncilAsks {
  asks: readonly Ask[];
  /** Parts of the council are missing. */
  partial?: true;
  source: string;
  url: string;
  /** What else the council's own viability study says, where we've read it. */
  study?: {
    source: string;
    /** When its building costs are from. */
    from: PricedAt;
    /** £ per m², up to 50 homes and over. */
    build?: { upTo50?: number; over50: number };
    s106PerHome?: number;
    /** Community Infrastructure Levy, £ per m² of home for sale. */
    cilPerSqm?: number;
    /** The least an owner would sell a field for, £ a net acre. */
    landPerNetAcre?: number;
    /** Shares of building, of costs and of sales, as in the appraisal. */
    percents?: { fees: number; contingency: number; finance: number; marketing: number; profit: number };
    legalPerHome?: number;
    /** What rented affordable homes are worth, % of market value. */
    rentedWorth?: number;
  };
}

const all = (percent: number, from = 10): readonly Ask[] => [{ where: null, steps: [[from, percent]] }];
const by = (...parts: [where: string, percent: number, from?: number][]): readonly Ask[] => parts.map(([where, percent, from = 10]) => ({ where, steps: [[from, percent]] }));
const land = (greenfield: number, brownfield: number, from = 10): readonly Ask[] => [
  { where: "Greenfield", land: "greenfield", steps: [[from, greenfield]] },
  { where: "Built on before", land: "brownfield", steps: [[from, brownfield]] },
];

const SWDPR = { source: "South Worcestershire Development Plan Review, policy 19, adopted March 2026", url: "https://assets.publishing.service.gov.uk/media/6acf635ab8542d3693fd44bb/Q25_-_COMPLETE_SWDPR_-_Adopted_March_2026.pdf" };
const SOUTH_WORCESTERSHIRE: CouncilAsks = { asks: land(40, 30), ...SWDPR, study: { source: "South Worcestershire viability study, December 2024", from: "Feb 2025", cilPerSqm: 43.27 } };
const CENTRAL_LANCASHIRE: CouncilAsks = {
  asks: [
    { where: "Towns and city", steps: [[15, 30]] },
    { where: "Villages", steps: [[5, 35]] },
  ],
  source: "Central Lancashire Core Strategy, policy 7, 2012. A new plan was still being examined when we looked",
  url: "https://preston.gov.uk/article/1194/Central-Lancashire-Core-Strategy",
  study: { source: "Central Lancashire Local Plan viability report, February 2025", from: "Feb 2025", build: { upTo50: 1504, over50: 1328 }, s106PerHome: 9339, cilPerSqm: 104.62, landPerNetAcre: 100000, percents: { fees: 6.5, contingency: 3, finance: 7.5, marketing: 3, profit: 18 }, legalPerHome: 500, rentedWorth: 52 },
};

/** By council code. Looked up from 27 to 29 December 2026. */
export const COUNCIL_ASKS: Record<string, CouncilAsks> = {
  // Lancashire
  E07000123: CENTRAL_LANCASHIRE, // Preston
  E07000118: CENTRAL_LANCASHIRE, // Chorley
  E07000126: CENTRAL_LANCASHIRE, // South Ribble
  E07000119: { asks: all(30), source: "Fylde Local Plan, policy H4, in its April 2024 guide", url: "https://new.fylde.gov.uk/wp-content/uploads/2024/05/Affordable-Housing-SPD-April-2024.pdf" },
  E07000128: {
    asks: by(["Thornton, Cleveleys, Knott End, Preesall, Stalmine or Pilling, greenfield", 30], ["The same places, built on before", 10], ["Fleetwood", 0]),
    partial: true,
    source: "Wyre Local Plan, policy HP3, in its 2025 statement",
    url: "https://www.wyre.gov.uk/downloads/file/2316/affordable-housing-position-statement-2025",
  },
  E07000121: {
    // In the two protected landscapes it starts at fewer homes, and flats and the Morecambe town centre plan are let off.
    asks: [
      { where: "Lancaster, Carnforth or Rural West, greenfield", steps: [[10, 20], [15, 30]] },
      { where: "Lancaster, Carnforth or Rural West, built on before", steps: [[10, 20]] },
      { where: "Morecambe, Heysham or Overton, greenfield", steps: [[10, 15]] },
      { where: "Morecambe or Heysham, built on before", steps: [[10, 0]] },
      { where: "Rural East, greenfield", steps: [[10, 40]] },
      { where: "Rural East, built on before", steps: [[10, 30]] },
    ],
    partial: true,
    source: "Lancaster Local Plan, policy DM3, adopted January 2025",
    url: "https://lancaster.gov.uk/assets/attach/14311/2.Part-Two_DPD_DM_Adopted-FINAL.pdf",
  },
  E07000124: { asks: all(30), source: "Ribble Valley Core Strategy, key statement H3, 2014", url: "https://ribblevalley.gov.uk/downloads/file/1700/adopted-core-strategy" },
  E07000125: { asks: all(30), source: "Rossendale Local Plan, policy HS3, adopted December 2021", url: "https://www.rossendale.gov.uk/downloads/file/17076/rossendale-local-plan-2019-to-2036-written-statement" },
  E07000120: { asks: land(20, 10), source: "Hyndburn Local Plan 2040, policy SP10, adopted July 2026", url: "https://www.hyndburnbc.gov.uk/67313/" },
  E06000008: { asks: all(20), source: "Blackburn with Darwen Local Plan, policy CP4, adopted January 2024", url: "https://blackburn-darwen.org.uk/wp-content/uploads/Blackburn-with-Darwen-Local-Plan-2021-2037.pdf" },
  E06000009: {
    asks: by(["Outside the inner area", 30, 15], ["Inner area", 0]),
    source: "Blackpool Core Strategy, policy CS14, in its July 2023 guide. From 3 to 14 homes it asks for money instead, which isn’t in these figures",
    url: "https://www.blackpool.gov.uk/Residents/Planning-environment-and-community/Planning/Planning-policy/Blackpool-local-plan/Supplementary-planning-documents-and-guidance/Affordable-housing.aspx",
  },
  // Not in: Burnley sets no share, it's agreed site by site on what the scheme can stand (policy HS2). Pendle (policy DM23,
  // adopted December 2025) and West Lancashire (policy RS2) go by place and size, and we haven't read either table yet.
  // South Worcestershire
  E07000238: SOUTH_WORCESTERSHIRE, // Wychavon
  E07000235: SOUTH_WORCESTERSHIRE, // Malvern Hills
  E07000237: SOUTH_WORCESTERSHIRE, // Worcester
  // The rest of England's busiest
  E06000066: {
    asks: by(["South Somerset or West Somerset", 35], ["Mendip", 30], ["Sedgemoor", 30], ["Taunton Deane", 25]),
    source: "The old districts’ plans, as Somerset Council applies them",
    url: "https://somerset.gov.uk/housing-support/affordable-housing-in-somerset/affordable-housing-in-south-somerset",
  },
  E06000060: {
    asks: by(["Wycombe, greenfield", 48], ["Wycombe, anywhere else", 35], ["Chiltern or South Bucks", 40], ["Aylesbury Vale", 25, 11]),
    source: "The old districts’ plans. A plan for the whole county is in draft",
    url: "https://buckinghamshire.oc2.uk/document/101/2091",
  },
  E06000065: {
    asks: by(["Harrogate, greenfield", 40], ["Harrogate, built on before", 30], ["Craven", 30]),
    partial: true,
    source: "The old districts’ plans, still in use",
    url: "https://www.northyorks.gov.uk/planning-and-conservation/planning-policy/planning-policy-your-local-area",
  },
  E06000052: { asks: by(["Zone 1", 50, 11], ["Zone 2", 40, 11], ["Zone 3", 35, 11], ["Zone 4", 30, 11], ["Zone 5", 25, 11]), source: "Cornwall Local Plan, policy 8, 2016, which shows the zones", url: "https://www.cornwall.gov.uk/media/wcbpwukt/adopted-cornwall-local-plan-2016.pdf" },
  E06000054: { asks: by(["40% zone", 40], ["30% zone", 30]), source: "Wiltshire Core Strategy, policy 43, which shows the zones", url: "https://development.wiltshire.gov.uk/pr3/sfc/servlet.shepherd/version/download/068Q300000SYFUkIAP" },
  E08000003: { asks: all(20, 15), source: "Manchester Core Strategy, policy H8. A new plan in draft asks for 30%", url: "https://democracy.manchester.gov.uk/documents/s47173/139648%20-%20Clevedon%20FORMATTED.pdf" },
  E06000058: {
    asks: by(["Bournemouth", 40], ["Christchurch, greenfield", 50], ["Christchurch, anywhere else", 40]),
    partial: true,
    source: "The old councils’ plans, still in use",
    url: "https://www.bcpcouncil.gov.uk/documents/planning-and-building-control/Affordable-housing-SPD.pdf",
  },
  E06000059: {
    asks: by(["West Dorset or Weymouth", 35], ["Portland", 25], ["Purbeck, greenfield", 40], ["Purbeck, built on before", 30], ["East Dorset, greenfield", 50], ["East Dorset, anywhere else", 40]),
    partial: true,
    source: "The old districts’ plans, still in use",
    url: "https://dorsetcouncil.gov.uk/w/affordable-housing-in-purbeck",
  },
  E07000227: { asks: [{ where: null, steps: [[10, 20], [15, 35]] }], source: "Horsham District Planning Framework, policy 16. A new plan was still being examined when we looked", url: "https://www.horsham.gov.uk/__data/assets/pdf_file/0009/148986/Cabinet-Rpt-Appendix-2-Shaping-Development-in-Horsham-District.pdf" },
  E08000034: { asks: all(20, 11), source: "Kirklees Local Plan, policy LP11, in its March 2023 guide", url: "https://www.kirklees.gov.uk/beta/planning-policy/pdf/affordable-housing-housing-mix-spd.pdf" },
  E06000023: { asks: by(["North west, inner west or inner east", 40], ["Anywhere else", 30]), source: "Bristol’s affordable housing practice note. A new plan in draft asks for 35%", url: "https://www.bristol.gov.uk/files/documents/2685-affordable-housing-practice-note/file" },
  E07000130: { asks: land(30, 10), source: "Charnwood Local Plan, policy H4, adopted January 2026", url: "https://www.charnwood.gov.uk/pages/summary_charnwood_local_plan_2021_37", study: { source: "Charnwood viability report, October 2025", from: "May 2025", build: { upTo50: 1508, over50: 1333 }, s106PerHome: 15602, percents: { fees: 8, contingency: 3, finance: 8, marketing: 4.25, profit: 20 }, rentedWorth: 45 } },
  E06000047: { asks: by(["Highest value area", 25], ["High value area", 20], ["Medium value area", 15], ["Low value area", 10]), source: "County Durham Plan, policy 15, 2020, which shows the areas", url: "https://www.durham.gov.uk/media/34069/County-Durham-Plan-adopted-2020-/pdf/CountyDurhamPlanAdopted2020vDec2020.pdf" },
  E06000051: { asks: by(["South Shropshire or Shrewsbury", 20], ["North Shropshire", 10]), source: "Shropshire Council’s page for developers", url: "https://next.shropshire.gov.uk/affordable-housing/information-for-developers/open-market-sites/" },
  E07000077: {
    asks: all(35),
    source: "Uttlesford Local Plan, core policy 56, adopted March 2026",
    url: "https://www.uttlesford.gov.uk/article/10132/Local-Plan-2021-2041",
    study: { source: "Uttlesford Local Plan viability study, 2024", from: "May 2024", build: { over50: 1393 }, s106PerHome: 20000, landPerNetAcre: 126000, percents: { fees: 8, contingency: 3, finance: 6.5, marketing: 3, profit: 17.5 }, legalPerHome: 750 },
  },
  E08000039: { asks: by(["South, south west or north west", 30], ["Anywhere else", 10]), source: "The new Sheffield Plan, still being examined when we looked", url: "https://www.sheffield.gov.uk/news/2025/public-have-their-say-sheffields-local-plan-after-council-approves-proposal" },
  E08000035: { asks: by(["Outer north", 35], ["Outer south", 15], ["Inner area or city centre", 7]), source: "Leeds Core Strategy, policy H5, 2019", url: "https://www.leeds.gov.uk/Local%20Plans/Adopted%20Core%20Strategy/CSSR%20Polices%20Adoption%20Sept%202019%20Final.pdf" },
  E06000049: { asks: by(["Main towns", 30, 15], ["Anywhere else", 30, 11]), source: "Cheshire East Local Plan, policy SC 5", url: "https://www.cheshireeast.gov.uk/planning/spatial-planning/cheshire_east_local_plan/local-plan-strategy/policies/sc-5.aspx" },
  E07000040: { asks: by(["Sidmouth, Budleigh Salterton or the countryside", 50], ["Towns like Exmouth and Seaton", 25]), source: "East Devon Local Plan, strategy 34. A new plan is in draft", url: "https://eastdevon.gov.uk/housing-and-homelessness/find-a-home/affordable-housing-in-east-devon/what-you-need-to-know-about-affordable-housing-if-you-re-building-homes-in-east-devon/when-will-i-need-to-provide-affordable-housing/" },
};

/** National policy: outside protected countryside, nobody is asked for affordable homes on fewer than this in England. */
export const MAJOR_HOMES = 10;
export const MAJOR_SOURCE = "National policy in England: not asked for on fewer than 10 homes, outside protected countryside";

export const percentFor = (ask: Ask, homes: number): number => ask.steps.reduce((found, [from, percent]) => (homes >= from ? percent : found), 0);
const most = (ask: Ask): number => ask.steps[ask.steps.length - 1][1];

/** The one share that applies without having to ask the user anything. Null when it depends on where in the council. */
export function theAsk(asks: readonly Ask[]): Ask | null {
  const candidates = asks.filter((a) => a.land !== "brownfield");
  if (candidates.length === 1) return candidates[0];
  // The same share everywhere, from a different number of homes: the smaller number, so none is missed.
  return candidates.every((a) => most(a) === most(candidates[0])) ? [...candidates].sort((a, b) => a.steps[0][0] - b.steps[0][0])[0] : null;
}

/** The share this many homes are asked for, or null when we can't say yet: a council we don't hold, or one where it depends on where. */
export function shareAskedFor(code: string, homes: number): number | null {
  const held = COUNCIL_ASKS[code];
  if (!held) return code.startsWith("E") && homes < MAJOR_HOMES ? 0 : null;
  const one = theAsk(held.asks);
  if (one) return percentFor(one, homes);
  const shares = held.asks.map((a) => percentFor(a, homes));
  // Too few homes for anywhere in the council to ask for any.
  return shares.every((p) => p === shares[0]) && !held.partial ? shares[0] : homes < MAJOR_HOMES && shares.every((p) => p === 0) ? 0 : null;
}
