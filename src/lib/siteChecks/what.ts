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
      if (h.names[0] === BUILT_SINCE) return { couldStop: false, means: `Already built: today’s map shows ${homes === 1 ? "a home" : `${homes} homes`} on it. The layout is what we’d have drawn on the bare land.`, source };
      return {
        couldStop: homes > 0,
        means: `${one ? "A building already stands" : `${all} buildings already stand`} on this land${homes === 0 ? "" : homes === all ? (one ? ", and it’s a home" : ", all homes") : `, ${homes} of them ${homes === 1 ? "a home" : "homes"}`}. The layout is drawn over ${one ? "it" : "them"}, and knocking ${one ? "it" : "them"} down isn’t in the costs.`,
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
        means: `Water from here drains to ${named ?? "a protected river or estuary"}, which has too much ${what} already. No homes get approved unless they add none overall.`,
        needs: `A nutrient budget, and credits to cancel out what the homes add. ${pembrokeshire ? "The council hopes to start taking names for them in January 2027, so get yours down." : "Ask the council which it accepts before you buy."}`,
        wait: pembrokeshire ? "No date yet" : undefined,
        cost: n === "W" ? "£4,750 a home allowed. Wales has no price yet; England’s run from about £2,500 to £7,000." : "£4,750 a home allowed. Credits run from about £2,500 to £7,000.",
        source: n === "W" ? { name: h.id === "nitrogen" ? "Natural Resources Wales, marine catchments needing nitrogen neutrality" : "Natural Resources Wales, phosphorus sensitive catchments", url: WALES_MAPS } : PLANNING_DATA,
      };
    }
    case "water-source": {
      const inner = h.grade === "1";
      return {
        couldStop: false,
        means: inner
          ? "In the inner zone round a public water supply, so soakaways, deep piling and septic tanks may be refused."
          : "The ground here feeds a public water supply, so where rain drains to gets a close look.",
        needs: "A drainage design that cleans the water before it soaks away.",
        source: n === "W" ? { name: "Natural Resources Wales, source protection zones", url: WALES_MAPS } : { name: "Environment Agency, source protection zones", url: "https://environment.data.gov.uk" },
      };
    }
    case "wildlife-europe":
    case "wildlife-uk":
      return h.onSite
        ? {
            couldStop: true,
            means: `Part of the site is in ${named ?? "a protected wildlife site"}. The design keeps off it, but building beside it can still be refused.`,
            needs: `An ecologist’s report on the effect, agreed with ${nature(n)}.`,
            source: welshOr(n, "Natural Resources Wales, protected sites"),
          }
        : {
            couldStop: false,
            means: `${named ?? "A protected wildlife site"} is ${near}, and ${nature(n)} will be asked.`,
            needs: `An ecologist’s report on the effect, drainage included.`,
            source: welshOr(n, "Natural Resources Wales, protected sites"),
          };
    case "ancient-woodland":
      return {
        couldStop: false,
        means: h.onSite
          ? "Some of the site is ancient woodland, where building is nearly always refused. The design keeps 15 m away."
          : `There’s ancient woodland ${near}. Everything has to stay at least 15 m from it.`,
        needs: "A tree survey showing the roots and the gap.",
        source: welshOr(n, "Natural Resources Wales, ancient woodland inventory 2021"),
      };
    case "protected-trees":
      return {
        couldStop: false,
        means: "Trees here can’t be cut or felled without the council’s consent. The design doesn’t keep off them yet.",
        needs: "A tree survey, with the roots drawn on the layout.",
        source: PLANNING_DATA,
      };
    case "monument":
      return {
        couldStop: h.onSite,
        means: h.onSite
          ? `${named ?? "An ancient monument"} is on the site, and it’s a crime to disturb it. The design keeps off it.`
          : `${named ?? "An ancient monument"} is ${near}. Views to and from it count.`,
        needs: `An archaeologist’s report. ${heritage(n)} will be asked.`,
        source: welshOr(n, "Cadw, scheduled monuments"),
      };
    case "listed":
      return {
        couldStop: false,
        means: h.onSite
          ? `${named ?? "A listed building"} is on the site. Changing or removing it needs its own consent.`
          : `${named ?? "A listed building"} ${h.names.length > 1 ? "are" : "is"} ${near}. The effect on ${h.names.length > 1 ? "their" : "its"} setting counts.`,
        needs: "A heritage statement.",
        source: welshOr(n, "Cadw, listed buildings"),
      };
    case "conservation-area":
      return {
        couldStop: false,
        means: h.onSite ? `In the ${named ?? "local"} conservation area, so design and materials get far more attention.` : `The ${named ?? "local"} conservation area is ${near}, so looks matter more than usual.`,
        needs: h.onSite ? "A heritage statement, and drawings of the homes from the street." : undefined,
        source: welshOr(n, "Welsh councils, conservation areas"),
      };
    case "historic-park":
      return {
        couldStop: false,
        means: `${named ?? "A registered historic park or garden"} is ${h.onSite ? "on the site" : near}. The effect on it counts.`,
        needs: "A heritage statement.",
        source: welshOr(n, "Cadw, registered parks and gardens"),
      };
    case "national-park":
      return {
        couldStop: false,
        means: `In ${named ?? "a national park"}. The park decides, not the council, by its own rules. Big schemes are normally refused.`,
        needs: "A talk with the park’s planners first, then a landscape report.",
        source: welshOr(n, "Natural Resources Wales, national parks"),
      };
    case "national-landscape":
      return {
        couldStop: false,
        means: `In ${named ?? "a national landscape"}, where big schemes are normally refused.`,
        needs: "A landscape report.",
        source: welshOr(n, "Natural Resources Wales, areas of outstanding natural beauty"),
      };
    case "green-belt":
      return {
        couldStop: true,
        means: "New homes are normally refused in the green belt. Filling a gap in a village and “grey belt” are exceptions.",
        needs: "A planning consultant’s view, before you spend anything else.",
        source: PLANNING_DATA,
      };
    case "best-farmland":
      return {
        couldStop: false,
        means: `Probably some of Wales’s best farmland (grade ${h.grade}). Councils build on poorer land first, unless this is in the local plan.`,
        needs: "A soil survey to find the true grade.",
        source: { name: "Welsh Government, predictive farmland map", url: WALES_MAPS },
      };
    case "common-land":
      return {
        couldStop: true,
        means: "Some of the site is common land, which needs a separate consent to build on. The design keeps off it.",
        needs: "A solicitor’s check of the commons register.",
        source: { name: "Rural Payments Wales, common land", url: WALES_MAPS },
      };
    case "old-landfill":
      return {
        couldStop: false,
        means: `${named ? `An old tip (${named})` : "An old tip"} is ${h.onSite ? "on the site" : near}. Buried waste gives off gas.`,
        needs: "A ground and gas investigation. It may mean gas-proof floors.",
        source: { name: "Natural Resources Wales, historic landfill sites", url: WALES_MAPS },
      };
    case "coal":
      return {
        couldStop: false,
        means: "In a high risk area for old coal mines. Filling old workings isn’t in the costs.",
        needs: "A coal mining risk assessment, before you agree a price.",
        source: { name: "Mining Remediation Authority, development high risk area", url: "https://www.gov.uk/government/publications/coal-mining-data-development-high-risk-areas" },
      };
    case "titles": {
      const [titles, unregistered] = h.grade!.split(",").map(Number);
      const gap = unregistered >= LOOSE_PCT ? `about ${Math.round(unregistered / 5) * 5}% isn’t registered to anybody` : null;
      return {
        couldStop: false,
        means:
          titles === 0
            ? "Not registered, so the seller may have to prove it’s theirs from old deeds."
            : titles === 1
              ? `One title, but ${gap}.`
              : `${titles} titles, so there may be more than one owner.${gap ? ` And ${gap}.` : ""}`,
        needs: titles === 0 ? "The seller’s deeds, checked before you agree a price." : `The title register and plan${titles === 1 ? "" : " for each"}, £7 a copy. They name the owner, debts on it and limits on building.`,
        source: { name: "HM Land Registry, index polygons", url: "https://www.gov.uk/search-property-information-land-registry" },
      };
    }
    case "radon": {
      const full = h.grade === "10 to 30%" || h.grade === "over 30%";
      const basic = h.grade === "3 to 5%" || h.grade === "5 to 10%";
      return {
        couldStop: false,
        means: `${h.grade === "over 30%" ? "More than 30%" : `Up to ${h.grade!.replace(/^.* to /, "")}`} of homes round here have too much of this gas. ${
          full ? "New ones need full protection: a sealed floor and a sump." : basic ? "New ones need basic protection: a sealed floor." : "New ones don’t normally need protection."
        }`,
        needs: full || basic ? "A radon report for the exact site." : undefined,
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
    means: `${share < 1 ? "Under 1%" : `${Math.round(share)}%`} of the site is in flood zone ${worst} from ${from(main)}${others.length === 0 ? "" : others.every((z) => main.some((m) => m.source === z.source)) ? ", and more at lower risk" : `, and more at lower risk from ${from(others)}`}. ${
      barred.length === 0
        ? nation === "E"
          ? "Homes only if there’s nowhere safer nearby."
          : "Homes only if they’re safe and don’t push water onto anyone else."
        : nation === "E"
          ? `Homes are only allowed in zone 3 when nowhere safer will do${homesOnIt ? ". You’ve let homes onto it." : ", so the design keeps off it."} The map ignores flood defences.`
          : `Wales doesn’t allow homes on open land there${homesOnIt ? ", and you’ve let homes onto it." : ", so the design keeps off it."}`
    }`,
    needs: nation === "E" ? "A flood risk assessment, and proof that no safer site is available." : "A flood consequences assessment.",
    source: nation === "E" ? { name: "Environment Agency, Flood Map for Planning", url: "https://flood-map-for-planning.service.gov.uk" } : { name: "Natural Resources Wales, Flood Map for Planning", url: WALES_MAPS },
  };
}

/** What no open map can tell us, and who can. */
export function notChecked(nation: Nation): { what: string; ask: string; url?: string; /** The buyer's business, so not for the pack that goes to the council. */ private?: true }[] {
  return [
    ...(nation === "S" ? [] : [{ what: "Who owns it", private: true as const, ask: "Title register, £7", url: "https://www.gov.uk/search-property-information-land-registry" }]),
    { what: "Past planning applications", private: true as const, ask: "The council’s planning register." },
    { what: "Sewers and water mains", ask: `${nation === "W" ? "Welsh Water" : "The water company"} has the map.` },
    { what: "Gas, electric and phone cables", ask: "Free search", url: "https://www.lsbud.co.uk" },
    { what: "Gas pipelines and fuel depots", ask: "HSE’s hazard zones", url: "https://www.hse.gov.uk/landuseplanning/planning-advice-web-app.htm" },
    { what: "Public footpaths", ask: "The council." },
    ...(nation === "E" ? [] : [{ what: "Protected trees", ask: "The council." }]),
    { what: "Old mines that weren’t for coal", ask: "The council." },
    { what: "Badgers, dormice, birds and reptiles", ask: "An ecologist, on the land." },
    { what: "The ground itself", ask: "Trial holes." },
    ...(nation === "E" ? [{ what: "Common land and old landfill", ask: "The council." }, { what: "Green belt, trees and conservation areas", ask: "The council. Not all have put theirs online." }] : []),
    ...(nation === "S" ? [{ what: "Everything but radon, coal and buildings", ask: "We don’t read Scotland’s other maps yet." }] : []),
  ];
}
