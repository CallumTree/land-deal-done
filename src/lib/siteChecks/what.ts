// What each thing found on the land means, in plain words. Only what a
// source says; a cost is given only where someone has published one.

import * as geo from "@/engine/geometry";
import type { BNGPolygon, Restriction } from "@/engine/types";
import type { Building } from "@/lib/roads/types";
import type { CheckId, Hit, MapId, Nation, SiteChecks } from "./types";

export interface Finding {
  id: CheckId;
  title: string;
  /** Permission can't be given, or is normally refused, until this is dealt with. */
  couldStop: boolean;
  means: string;
  /** What to get, and who from. Goes on the list of surveys and reports. */
  needs?: string;
  /** Why it can't be finished yet, in a word or two, when nobody can say how long. */
  wait?: string;
  cost?: string;
  source: { name: string; url: string };
}

/**
 * £ a home to cancel out nitrogen or phosphorus. The councils of west Wales
 * put England's credits at £2,500 to £7,000 and give no Welsh price (Marine
 * and Estuarine DIN Mitigation Handbook, March 2026). The middle is allowed
 * for until there's a real one.
 */
export const CREDITS = { least: 2500, usual: 4750, most: 7000 };
export const needsCredits = (hits: Hit[]) => hits.some((h) => h.id === "nitrogen" || h.id === "phosphorus");

/** Homes, gardens and roads all keep off these. */
const KEEP_OFF: MapId[] = ["wildlife-europe", "wildlife-uk", "ancient-woodland", "monument", "common-land"];

export const keepOffLand = (hits: Hit[]): Restriction[] =>
  hits.flatMap((h) =>
    KEEP_OFF.includes(h.id) ? (h.cover ?? []).map((polygon: BNGPolygon) => ({ polygon, label: `Nothing here: ${TITLES[h.id].toLowerCase()}`, hardness: "hard" as const, reason: "policy" as const, bars: "everything" as const })) : []
  );

export const TITLES: Record<CheckId, string> = {
  "buildings": "Buildings already here",
  "flooding": "Flooding",
  "nitrogen": "Nitrogen limits",
  "phosphorus": "Phosphorus limits",
  "water-source": "Drinking water source",
  "wildlife-europe": "Protected wildlife site",
  "wildlife-uk": "Site of special scientific interest",
  "ancient-woodland": "Ancient woodland",
  "protected-trees": "Protected trees",
  "monument": "Ancient monument",
  "listed": "Listed building",
  "conservation-area": "Conservation area",
  "historic-park": "Historic park or garden",
  "national-park": "National park",
  "national-landscape": "National landscape",
  "green-belt": "Green belt",
  "best-farmland": "Good farmland",
  "common-land": "Common land",
  "old-landfill": "Old landfill",
  "coal": "Old coal workings",
  "titles": "More than one title",
  "radon": "Radon gas",
  "trees": "Trees",
  "bats": "Bats",
  "newts": "Newts",
};

/** Worst first, which is also the order they're shown in. */
export const ORDER: CheckId[] = [
  "flooding", "buildings", "nitrogen", "phosphorus", "green-belt", "common-land", "wildlife-europe", "wildlife-uk", "ancient-woodland", "monument", "trees", "protected-trees",
  "national-park", "national-landscape", "conservation-area", "listed", "historic-park", "coal", "old-landfill", "best-farmland", "water-source", "bats", "newts", "titles", "radon",
];

const listed = (names: string[]) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const nature = (n: Nation) => (n === "W" ? "Natural Resources Wales" : "Natural England");
const heritage = (n: Nation) => (n === "W" ? "Cadw" : "Historic England");

const WALES_MAPS = "https://datamap.gov.wales";
const PLANNING_DATA = { name: "Planning Data, gov.uk", url: "https://www.planning.data.gov.uk" };
const welshOr = (n: Nation, name: string) => (n === "W" ? { name, url: WALES_MAPS } : PLANNING_DATA);

function explain(h: Hit, n: Nation): Omit<Finding, "id" | "title"> {
  const named = h.names.length > 0 ? listed(h.names) : null;
  const near = `within ${h.withinM} m`;
  switch (h.id) {
    case "buildings": {
      const [all, homes = 0] = (h.grade ?? "").split(",").map(Number);
      const one = all === 1;
      const source = { name: "Ordnance Survey, National Geographic Database", url: "https://www.ordnancesurvey.co.uk" };
      if (h.names[0] === BUILT_SINCE) return { couldStop: false, means: `This is a real scheme that’s already been approved, and today’s map shows ${homes === 1 ? "a home" : `${homes} homes`} on it. The layout is what we’d have drawn on the bare land.`, source };
      return {
        couldStop: homes > 0,
        means: `${one ? "A building already stands" : `${all} buildings already stand`} on this land${homes === 0 ? "" : homes === all ? (one ? ", and it’s a home" : ", all homes") : `, ${homes} of them ${homes === 1 ? "a home" : "homes"}`}. The layout is drawn over ${one ? "it" : "them"}, and knocking ${one ? "it" : "them"} down isn’t in the costs. If ${one ? "it isn’t" : "they aren’t"} part of the deal, move the red line round ${one ? "it" : "them"}.`,
        needs: `The right to clear ${one ? "it" : "them"}, and a bat survey first.`,
        source,
      };
    }
    case "nitrogen":
    case "phosphorus": {
      const what = h.id === "nitrogen" ? (n === "W" ? "nitrogen" : "nitrogen or phosphorus") : "phosphorus";
      // Read 29 Dec 2026 (Pembrokeshire Herald, 9 Nov 2026). Look again in February 2027.
      const pembrokeshire = h.id === "nitrogen" && h.names.some((x) => x.includes("Milford Haven Inner"));
      return {
        // It holds homes up until it's paid for or cancelled out. It doesn't rule the land out, so it's a job to do and not a stop sign (Callum, 29 Dec 2026).
        couldStop: false,
        means: `Water from here drains to ${named ?? "a protected river or estuary"}, which already has too much ${what} in it. The council can’t approve new homes unless they add none overall.`,
        needs: `A nutrient budget for the homes, and an agreed way to cancel out what they add. ${
          pembrokeshire ? "Pembrokeshire’s council plans to sell credits for this and hopes to start taking developers’ names in January 2027, so get yours down." : "Ask the council what it accepts before you buy."
        }`,
        wait: pembrokeshire ? "No date yet" : undefined,
        cost: n === "W" ? "Credits have cost about £2,500 to £7,000 a home in England, and Wales has no published price yet. We’ve allowed £4,750 a home." : "Credits have cost about £2,500 to £7,000 a home. We’ve allowed £4,750.",
        source: n === "W" ? { name: h.id === "nitrogen" ? "Natural Resources Wales, marine catchments needing nitrogen neutrality" : "Natural Resources Wales, phosphorus sensitive catchments", url: WALES_MAPS } : PLANNING_DATA,
      };
    }
    case "water-source": {
      const inner = h.grade === "1";
      return {
        couldStop: false,
        means: inner
          ? "This is the inner zone round a public water supply. Rain and waste from the site mustn’t reach it, so soakaways, deep piling and septic tanks may be refused."
          : "The ground here feeds a public water supply further off, so where rain drains to will be looked at closely.",
        needs: "A drainage design that says how the water is cleaned before it soaks away, and how the ground is protected while you build.",
        source: n === "W" ? { name: "Natural Resources Wales, source protection zones", url: WALES_MAPS } : { name: "Environment Agency, source protection zones", url: "https://environment.data.gov.uk" },
      };
    }
    case "wildlife-europe":
    case "wildlife-uk":
      return h.onSite
        ? {
            couldStop: true,
            means: `Part of the site is in ${named ?? "a protected wildlife site"}. The design keeps off it. Building next to it can still be refused if it does harm.`,
            needs: `An ecologist’s report on the effect, agreed with ${nature(n)}.`,
            source: welshOr(n, "Natural Resources Wales, protected sites"),
          }
        : {
            couldStop: false,
            means: `${named ?? "A protected wildlife site"} is ${near}. ${nature(n)} will want to know that building here won’t harm it.`,
            needs: `An ecologist’s report that covers the effect on it, drainage included.`,
            source: welshOr(n, "Natural Resources Wales, protected sites"),
          };
    case "ancient-woodland":
      return {
        couldStop: false,
        means: h.onSite
          ? "Some of the site is ancient woodland, which can’t be replaced, so building on it is nearly always refused. The design keeps at least 15 m away."
          : `There’s ancient woodland ${near}. Homes, gardens and roads need to stay at least 15 m from it, and further where roots or drainage could suffer.`,
        needs: "A tree survey that shows the roots and the gap you’re leaving.",
        source: welshOr(n, "Natural Resources Wales, ancient woodland inventory 2021"),
      };
    case "protected-trees":
      return {
        couldStop: false,
        means: "Trees here have a preservation order. They can’t be cut back or felled without the council’s consent. Mark them as “Nothing here” so the design goes round them.",
        needs: "A tree survey, with the roots drawn on the layout.",
        source: PLANNING_DATA,
      };
    case "monument":
      return {
        couldStop: h.onSite,
        means: h.onSite
          ? `${named ?? "An ancient monument"} is on the site. It’s a crime to disturb it without consent. The design keeps off it.`
          : `${named ?? "An ancient monument"} is ${near}. What you can see from it, and of it, counts when the council decides.`,
        needs: `An archaeologist’s report. ${heritage(n)} will be asked for its view.`,
        source: welshOr(n, "Cadw, scheduled monuments"),
      };
    case "listed":
      return {
        couldStop: false,
        means: h.onSite
          ? `${named ?? "A listed building"} is on the site. Changing or removing it needs its own consent.`
          : `${named ?? "A listed building"} ${h.names.length > 1 ? "are" : "is"} ${near}. The council has to give weight to how the homes affect ${h.names.length > 1 ? "their" : "its"} setting.`,
        needs: "A heritage statement.",
        source: welshOr(n, "Cadw, listed buildings"),
      };
    case "conservation-area":
      return {
        couldStop: false,
        means: h.onSite ? `The site is in the ${named ?? "local"} conservation area. New homes have to suit it, so materials and design get far more attention.` : `The ${named ?? "local"} conservation area is ${near}, so the look of the homes will matter more than usual.`,
        needs: h.onSite ? "A heritage statement, and drawings of how the homes will look from the street." : undefined,
        source: welshOr(n, "Welsh councils, conservation areas"),
      };
    case "historic-park":
      return {
        couldStop: false,
        means: `${named ?? "A registered historic park or garden"} is ${h.onSite ? "on the site" : near}. The council will look at the effect on it.`,
        needs: "A heritage statement.",
        source: welshOr(n, "Cadw, registered parks and gardens"),
      };
    case "national-park":
      return {
        couldStop: false,
        means: `The site is in ${named ?? "a national park"}. The park decides applications, not the council, and it has its own plan and rules. Big schemes are normally refused.`,
        needs: "A landscape report, and a talk with the park’s planners first.",
        source: welshOr(n, "Natural Resources Wales, national parks"),
      };
    case "national-landscape":
      return {
        couldStop: false,
        means: `The site is in ${named ?? "a national landscape"}. Its natural beauty carries great weight, and big schemes are normally refused.`,
        needs: "A landscape report.",
        source: welshOr(n, "Natural Resources Wales, areas of outstanding natural beauty"),
      };
    case "green-belt":
      return {
        couldStop: true,
        means: "The site is in the green belt, where new homes are normally refused. There are exceptions, such as filling a gap in a village or building on “grey belt”.",
        needs: "A planning consultant’s view on whether an exception fits, before you spend anything else.",
        source: PLANNING_DATA,
      };
    case "best-farmland":
      return {
        couldStop: false,
        means: `Wales’s map predicts some of this is its best farmland (grade ${h.grade}). Councils try to build on poorer land first, unless the site is already in the local plan for homes.`,
        needs: "A soil survey to find the true grade.",
        source: { name: "Welsh Government, predictive farmland map", url: WALES_MAPS },
      };
    case "common-land":
      return {
        couldStop: true,
        means: "Some of the site is registered common land. People have rights over it and it can’t be built on without a separate consent. The design keeps off it.",
        needs: "A solicitor’s check of the commons register.",
        source: { name: "Rural Payments Wales, common land", url: WALES_MAPS },
      };
    case "old-landfill":
      return {
        couldStop: false,
        means: `${named ? `An old tip (${named})` : "An old tip"} is ${h.onSite ? "on the site" : near}. Gas can travel through the ground from buried waste.`,
        needs: "A ground and gas investigation. It may mean gas-proof floors, or waste to dig out.",
        source: { name: "Natural Resources Wales, historic landfill sites", url: WALES_MAPS },
      };
    case "coal":
      return {
        couldStop: false,
        means: "Some of this land is in a high risk area for old coal mining, with shafts, shallow workings or old opencast digs known or likely. You’ll have to show the homes will be safe. Filling old workings isn’t in the costs.",
        needs: "A coal mining risk assessment, which goes in with the application. Get it before you agree a price: it may call for drilling.",
        source: { name: "Mining Remediation Authority, development high risk area", url: "https://www.gov.uk/government/publications/coal-mining-data-development-high-risk-areas" },
      };
    case "titles": {
      const [titles, unregistered] = h.grade!.split(",").map(Number);
      const gap = unregistered >= LOOSE_PCT ? `about ${Math.round(unregistered / 5) * 5}% of it isn’t in ${titles === 1 ? "it" : "any of them"}, and that part’s owner may have to be proved from old deeds` : null;
      return {
        couldStop: false,
        means:
          titles === 0
            ? "HM Land Registry’s map shows no registered freehold here, so whoever sells it may have to prove it’s theirs from old deeds."
            : titles === 1
              ? `One registered title covers this land, but ${gap}.`
              : `${titles} registered titles cover this land, so there may be more than one owner to deal with.${gap ? ` And ${gap}.` : ""}`,
        needs: titles === 0 ? "The seller’s deeds, checked before you agree a price." : `The title register and plan ${titles === 1 ? "" : "for each "}from HM Land Registry, £7 a copy. They show who owns it, what’s owed on it and any limits on building.`,
        source: { name: "HM Land Registry, index polygons", url: "https://www.gov.uk/search-property-information-land-registry" },
      };
    }
    case "radon": {
      const full = h.grade === "10 to 30%" || h.grade === "over 30%";
      const basic = h.grade === "3 to 5%" || h.grade === "5 to 10%";
      return {
        couldStop: false,
        means: `${h.grade === "over 30%" ? "More than 30%" : `Up to ${h.grade!.replace(/^.* to /, "")}`} of homes round here have too much of this natural gas. ${
          full ? "New homes need full protection: a sealed floor, and a sump that can be switched on." : basic ? "New homes need basic protection: a sealed floor." : "New homes don’t normally need protection at that level."
        }`,
        needs: full || basic ? "A radon report for the exact site, which building control will ask for." : undefined,
        source: { name: "British Geological Survey and UK Health Security Agency, radon map", url: "https://www.ukradon.org" },
      };
    }
  }
}

/** Less of the site than this outside every title is only a wobbly line. */
export const LOOSE_PCT = 10;

/** Marks one of our own examples: of course there are homes on it. */
const BUILT_SINCE = "built since";

/** What stands on the site, from the map. Most of its corners have to be inside, so a neighbour's house clipped by a roughly drawn line doesn't count. */
export const isStandingOn = (b: Building, site: BNGPolygon) => b.outline.filter((p) => geo.pointInPolygon(p, site)).length > b.outline.length / 2;

export function standingOn(site: BNGPolygon, buildings: Building[], isExample = false): Hit | null {
  const here = buildings.filter((b) => isStandingOn(b, site));
  return here.length === 0 ? null : { id: "buildings", onSite: true, withinM: 0, names: isExample ? [BUILT_SINCE] : [], grade: `${here.length},${here.filter((b) => b.home).length}` };
}

export function findings(checks: SiteChecks): Finding[] {
  return checks.hits
    .filter((h) => !(h.id === "radon" && h.grade === "1 to 3%"))
    .sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id))
    .map((h) => ({ id: h.id, title: TITLES[h.id], ...explain(h, checks.nation) }));
}

/** From this much of the site in zone 3, it's the main thing about the land. Our judgement. */
const FLOOD_STOPS_PCT = 10;

/** Flood zones come with their shapes, so the design can keep off them. This is the same news in the same words as the rest. */
export function flooding(nation: Nation, zones: { source: "rivers" | "sea" | "surface"; zone: 2 | 3; percent: number; keptOff: boolean }[]): Finding | null {
  if (zones.length === 0) return null;
  const NAMES = { rivers: "rivers", sea: "the sea", surface: "rain running off the land" };
  const from = (some: typeof zones) => listed([...new Set(some.map((z) => NAMES[z.source]))]);
  // Wales (TAN 15, March 2025) rules out homes on greenfield land in zone 3 from rivers or the sea. England (NPPF 2026, F5 and F6) wants everything else tried first.
  const barred = zones.filter((z) => z.zone === 3 && z.source !== "surface");
  const worst = Math.max(...zones.map((z) => z.zone));
  // What's said first is the flooding that matters most, with its own share and its own cause.
  const main = barred.length > 0 ? barred : zones.filter((z) => z.zone === worst);
  const others = zones.filter((z) => !main.includes(z));
  const share = Math.max(...main.map((z) => z.percent));
  const homesOnIt = barred.some((z) => !z.keptOff);
  return {
    id: "flooding",
    title: TITLES.flooding,
    // A corner the design already keeps off doesn't hold anybody up.
    couldStop: homesOnIt || (barred.length > 0 && share >= FLOOD_STOPS_PCT),
    means: `${share < 1 ? "Under 1%" : `${Math.round(share)}%`} of the site is in flood zone ${worst} from ${from(main)}. ${others.length === 0 ? "" : others.every((z) => main.some((m) => m.source === z.source)) ? "More of it is at lower risk. " : `Parts are also at lower risk from ${from(others)}. `}${
      barred.length === 0
        ? nation === "E"
          ? "Homes can be allowed, but the council has to be satisfied there’s nowhere safer nearby."
          : "Homes can be allowed, but you have to show they’ll be safe and won’t push water onto anyone else."
        : nation === "E"
          ? `New homes are only allowed in zone 3 when nowhere safer will do, and the safest parts of a site have to be used first${homesOnIt ? ". You’ve let homes onto it." : ", so the design keeps off it."} The map doesn’t count flood defences.`
          : `Wales doesn’t allow new homes on open land in zone 3 from rivers or the sea${homesOnIt ? ", and you’ve let homes onto it." : ", so the design keeps off it."}`
    }`,
    needs: nation === "E" ? "A flood risk assessment, and a search showing no safer site is available." : "A flood consequences assessment.",
    source: nation === "E" ? { name: "Environment Agency, Flood Map for Planning", url: "https://flood-map-for-planning.service.gov.uk" } : { name: "Natural Resources Wales, Flood Map for Planning", url: WALES_MAPS },
  };
}

/** What no open map can tell us, and who can. */
export function notChecked(nation: Nation): { what: string; ask: string; url?: string; /** The buyer's business, so not for the pack that goes to the council. */ private?: true }[] {
  return [
    ...(nation === "S" ? [] : [{ what: "Who owns it", private: true as const, ask: "The title register names the owner, what’s owed on the land and any limits on building. £7 a copy.", url: "https://www.gov.uk/search-property-information-land-registry" }]),
    { what: "Past planning applications", private: true as const, ask: "Search the council’s planning register for the address. An old refusal tells you what has to be put right." },
    { what: "Sewers and water mains", ask: nation === "W" ? "Ask Welsh Water for its map of the site, then draw any pipes in above." : "Ask your water company for its map of the site, then draw any pipes in above." },
    { what: "Gas, electric and phone cables", ask: "Search is free.", url: "https://www.lsbud.co.uk" },
    { what: "Public footpaths", ask: "The council keeps the official map. A path can be moved, but only by an order." },
    ...(nation === "E" ? [] : [{ what: "Protected trees", ask: "Ask the council whether any have a preservation order." }]),
    { what: "Gas pipelines, fuel depots and other big hazards", ask: "HSE’s web app says whether the land is in a hazard zone, where it can advise against homes.", url: "https://www.hse.gov.uk/landuseplanning/planning-advice-web-app.htm" },
    { what: "Old mines that weren’t for coal", ask: "Ask the council what it knows of." },
    { what: "Badgers, dormice, birds and reptiles", ask: "Only an ecologist on the land can say, and surveys have seasons." },
    { what: "What the ground is like", ask: "Needs trial holes, which also show if rain will soak away." },
    ...(nation === "E" ? [{ what: "Green belt, trees and conservation areas in some councils", ask: "Not every English council has put its maps online yet, so ask." }, { what: "Common land and old landfill", ask: "Not on the maps we read for England yet." }] : []),
    ...(nation === "S" ? [{ what: "Everything but radon, coal and buildings", ask: "We don’t read Scotland’s other maps yet." }] : []),
  ];
}
