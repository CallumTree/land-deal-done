// What's found on the land, turned into calls to make: who does it, roughly
// what they charge, and when it can be done. Ten problems are usually four
// people, and that's what makes the list short enough to start on.
//
// Prices are rough and come from published guides, read 29 Dec 2026:
// PlanWatch and Subito (trees), Fortress Associates (flooding and
// drainage), Domus and Mayfair Studio (ecology, architects, consultants,
// roads, surveys), PF & Co (ground). Real quotes from Callum's own jobs
// would beat every one of them.

import type { Finding } from "@/lib/siteChecks/what";
import type { CheckId, Nation } from "@/lib/siteChecks/types";

export type Person = "ecologist" | "council" | "solicitor" | "consultant" | "drainage" | "trees" | "heritage" | "landscape" | "soil" | "ground" | "land" | "roads" | "architect" | "you";

/** Ten homes makes a scheme "major" in both countries, and the reports get longer. */
const MAJOR_HOMES = 10;
type Range = [from: number, to: number];
const PEOPLE: Record<Person, { name: string; small?: Range; major?: Range }> = {
  ecologist: { name: "Ecologist", small: [400, 3000], major: [1500, 4000] },
  council: { name: "The council" },
  solicitor: { name: "Solicitor" },
  consultant: { name: "Planning consultant", small: [2500, 8000], major: [2500, 8000] },
  drainage: { name: "Drainage engineer", small: [750, 2500], major: [2500, 12000] },
  trees: { name: "Tree surveyor", small: [400, 1500], major: [800, 6000] },
  heritage: { name: "Heritage consultant", small: [500, 2000], major: [500, 2000] },
  landscape: { name: "Landscape architect" },
  soil: { name: "Soil surveyor" },
  ground: { name: "Ground engineer", small: [500, 1500], major: [8000, 20000] },
  land: { name: "Land surveyor", small: [600, 1500] },
  roads: { name: "Highways engineer", small: [2500, 6000], major: [3000, 8000] },
  architect: { name: "Architect", small: [3000, 12000], major: [3000, 12000] },
  you: { name: "You" },
};
export const PRICES_FROM = "PlanWatch, Fortress Associates, Domus and other published guides, 2026";

export function priceOf(who: Person, homes: number): string | undefined {
  const range = PEOPLE[who][homes >= MAJOR_HOMES ? "major" : "small"];
  return range && `£${range[0].toLocaleString("en-GB")} to £${range[1].toLocaleString("en-GB")}`;
}

const WHO: Record<CheckId, Person> = {
  "flooding": "drainage",
  "buildings": "solicitor",
  "nitrogen": "council",
  "phosphorus": "council",
  "water-source": "drainage",
  "wildlife-europe": "ecologist",
  "wildlife-uk": "ecologist",
  "ancient-woodland": "trees",
  "protected-trees": "trees",
  "monument": "heritage",
  "listed": "heritage",
  "conservation-area": "heritage",
  "historic-park": "heritage",
  "national-park": "landscape",
  "national-landscape": "landscape",
  "green-belt": "consultant",
  "best-farmland": "soil",
  "common-land": "solicitor",
  "old-landfill": "ground",
  "coal": "ground",
  "titles": "solicitor",
  "radon": "you",
  "trees": "trees",
  "bats": "ecologist",
  "newts": "ecologist",
};

/**
 * Surveys that only count at one time of year. Bats: Natural Resources
 * Wales, May to September. Newts, by testing pond water: Natural Resources
 * Wales and Natural England, 15 April to 30 June. Months from 1.
 */
const SEASONS: Partial<Record<CheckId, { from: [month: number, day: number]; to: [month: number, day: number] }>> = {
  bats: { from: [5, 1], to: [9, 30] },
  newts: { from: [4, 15], to: [6, 30] },
};
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const dateOf = ([month, day]: [number, number]) => `${day} ${MONTHS[month - 1]}`;

export interface Job {
  finding: Finding;
  /** Only when it can't be done today. */
  when?: string;
}

export function whenOf(f: Finding, today: Date): string | undefined {
  const season = SEASONS[f.id];
  if (!season) return f.wait;
  const now = (today.getMonth() + 1) * 100 + today.getDate();
  const [from, to] = [season.from, season.to].map(([m, d]) => m * 100 + d);
  return now >= from && now <= to ? `Surveys until ${dateOf(season.to)}` : `Surveys from ${dateOf(season.from)}`;
}

export interface Call {
  who: Person;
  name: string;
  price?: string;
  jobs: Job[];
}

/** One call for each person. Whoever has a season to catch comes first, because missing it costs a year; then whatever has no date; then the order the findings came in. */
export function callsToMake(found: Finding[], homes: number, today: Date): Call[] {
  const calls = new Map<Person, Call>();
  for (const finding of found) {
    if (!finding.needs || finding.couldStop) continue;
    const who = WHO[finding.id];
    const call = calls.get(who) ?? { who, name: PEOPLE[who].name, price: priceOf(who, homes), jobs: [] };
    call.jobs.push({ finding, when: whenOf(finding, today) });
    calls.set(who, call);
  }
  const urgency = (c: Call) => (c.jobs.some((j) => SEASONS[j.finding.id]) ? 0 : c.jobs.some((j) => j.when) ? 1 : 2);
  return [...calls.values()].sort((a, b) => urgency(a) - urgency(b));
}

/**
 * What the council charges to look at a full application for new homes.
 * England: the fee regulations in force from 8 December 2026. Wales: from
 * 1 December 2025, and going up every 1 April from 2027, so look again then.
 */
export function planningFee(nation: Nation | null, homes: number): number | null {
  if (homes < 1) return null;
  if (nation === "E") return Math.min(513512, homes < 10 ? homes * 752 : Math.min(homes, 49) * 818 + Math.max(0, homes - 49) * 236);
  if (nation === "W") return Math.min(406761, Math.min(homes, 25) * 667 + Math.max(0, homes - 25) * 154);
  return null;
}
