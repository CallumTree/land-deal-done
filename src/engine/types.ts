// Plot Line layout engine — shared types.
//
// Pure TypeScript, no React/DOM/Supabase imports anywhere in src/engine.
// Must stay callable from a plain Node script (scripts/run-fixtures.ts)
// and later from a Web Worker, unchanged.

import type { Ground } from "./ground";
import type { GroundRates } from "./levels";
import type { DesignLabel, WorkedOut } from "./options";
import type { MarketBand } from "../rules/jurisdictions/types";
import type { SizeTier } from "./sizeTiers";

/** A point in British National Grid (EPSG:27700) metres: [easting, northing]. */
export type BNGPoint = [number, number];

/** Closed or open ring of BNG points describing a polygon boundary. */
export type BNGPolygon = BNGPoint[];

/** "hard": nothing may be built inside it, enforced by the engine. "soft": recorded and shown, but NOT YET enforced — a future pass may add partial/discretionary handling; for now a soft restriction has zero effect on placement. */
export type RestrictionHardness = "hard" | "soft";

/**
 * What a hard restriction actually keeps out:
 * "buildings" — only a house footprint/garage may not stand inside it.
 * Roads, turning heads, driveways, gardens and open space may freely
 * cross or run along it — the right model for a sewer/drain easement,
 * where the legal/physical requirement is "don't build ON it," not
 * "don't go near it at all." The UI's plain-English choice for this is
 * "No homes here" and it's the default.
 * "everything" — nothing may be built or placed inside it at all (no
 * plot, no road, no turning head) — the right model for trees, an
 * ecology buffer, or a flood zone, where the land itself is excluded,
 * not just its buildings. The UI's plain-English choice for this is
 * "Nothing here".
 */
export type RestrictionBars = "buildings" | "everything";

/**
 * Why this land is set aside, for the UI's plain-English framing and for
 * anyone auditing a layout later — never used by the engine to decide
 * enforcement (hardness alone decides that):
 * "law" — a statutory easement/corridor (e.g. a sewer/drain easement).
 * "physical" — can't literally build there (e.g. a watercourse, a steep bank).
 * "policy" — a planning-policy buffer (e.g. an ecology/landscape buffer).
 * "choice" — the user drew it themselves: land they're choosing to set
 * aside, with no external legal/physical/policy requirement behind it.
 */
export type RestrictionReason = "law" | "physical" | "policy" | "choice";

/**
 * A generic "keep clear" zone — land a layout must not build on (hard) or
 * should ideally avoid (soft, not yet enforced). Deliberately typology-
 * agnostic: nothing here or in how the engine enforces it names a house
 * type, a plot, a garden, or any other housing concept — a non-
 * residential typology built on the same core would reuse this
 * unchanged (see the engine/appraise split's own typology-plug-in note).
 *
 * Geometry is assumed CONVEX for the overlap/containment checks the
 * engine runs against it (geometry.ts's SAT-based
 * convexPolygonsOverlap/convexPolygonFullyInside) — a non-convex
 * restriction polygon isn't guaranteed to be caught correctly by those
 * checks. Real easements/buffers/corridors/open-space parcels are
 * overwhelmingly simple convex strips or rectangles, so this is a known,
 * stated limitation, not a silent assumption likely to bite in practice.
 */
export interface Restriction {
  /** BNG polygon, same coordinate frame as the site boundary. */
  polygon: BNGPolygon;
  /** Plain-English label shown to the user, e.g. "Keep clear: sewer easement". */
  label: string;
  hardness: RestrictionHardness;
  reason: RestrictionReason;
  /**
   * What this restriction keeps out — see RestrictionBars' own doc
   * comment. Defaults to "everything" when omitted (the stricter,
   * previously-only behaviour — any Restriction written before this
   * field existed is read exactly as before: nothing may be placed
   * inside it at all), so this field is additive, not a breaking change.
   */
  bars?: RestrictionBars;
  /** Optional citation/evidence for where this restriction comes from (a drawing, a planning condition, a survey). */
  source?: string;
}

/**
 * Every HouseTypeId the engine can actually place. User-facing UI should
 * not expose this list directly — see src/engine/sizeTiers.ts for the
 * simplified Small/Medium/Large/XL (+ bungalow toggle) view the user
 * actually picks from; the engine chooses which of these real types to
 * build. "Pro view" means showing this full breakdown (Metrics.mix),
 * one level deeper than the simplified tiers.
 */
export type HouseTypeId =
  | "2-bed-terrace"
  | "2-bed-semi"
  | "2-bed-detached"
  | "3-bed-terrace"
  | "3-bed-semi"
  | "3-bed-detached"
  | "3-bed-bungalow"
  | "4-bed-terrace"
  | "4-bed-semi"
  | "4-bed-detached"
  | "5-bed-detached";

export interface EngineInputs {
  /**
   * "likely": build the mix that has been built nearby
   * (builtNearby.ts). "most" (the default): the council's evidence mix,
   * which has no bungalows and so fits more homes. A mix picked by hand
   * wins over both, and "likely" falls back to "most" where we hold no
   * evidence (Metrics.mixFrom says which was used).
   */
  scheme?: "likely" | "most";
  /**
   * Pro/advanced override: relative weight per REAL house type, e.g.
   * { "2-bed-terrace": 1, "3-bed-semi": 1, "4-bed-detached": 1 }. Missing
   * types default to 0. Takes priority over `sizeMix` when both are
   * given — this is the "pick the exact form yourself" escape hatch.
   */
  mix?: Partial<Record<HouseTypeId, number>>;
  /**
   * User-facing simplified mix: relative weight per SIZE TIER (Small=2-
   * bed .. XL=5-bed — see sizeTiers.ts). The engine distributes each
   * tier's weight across its candidate forms (terrace/semi/detached) and
   * then picks whichever form actually fits at each position. Ignored if
   * `mix` is also given.
   */
  sizeMix?: Partial<Record<SizeTier, number>>;
  /** Weight for bungalows beside the sizes in `sizeMix`, on the same scale. */
  bungalows?: number;
  /**
   * Aim for this many homes, such as the number a council has set land aside
   * for: the least road that gets there, and the rest of the land left open.
   * Where fewer fit, as many as do. `spare`: plots these roads had room for
   * beyond that when they were designed. They stay spare as a road is moved
   * about, so a nudge doesn't add homes, but a longer road does.
   */
  aim?: { homes: number; spare?: number };
  /** A single garage beside every detached house and bungalow. Off unless asked for: of two approved schemes measured, one has them and one had them all taken out. */
  garages?: boolean;
  /** Off-street parking spaces required per unit. Overrides rules.ts default. */
  parkingRatioPerUnit?: number;
  /** Minimum private garden depth in metres. Overrides rules.ts default. */
  minGardenDepthM?: number;
  /** Minimum distance between facing habitable room windows. Overrides rules.ts default. */
  backToBackM?: number;
  /** Floor area per house type, m². Overrides rules.ts homeGiaM2. */
  ndssMinGiaM2?: Partial<Record<HouseTypeId, number>>;
  /**
   * "market" (the default): homes the size really built nearby. "social":
   * homes at the space standard's figure for the usual household. Only set
   * "social" on real evidence, such as a housing association applicant.
   */
  tenure?: "market" | "social";
  /** Which council's local rules pack to resolve against (src/rules/jurisdictions). Defaults to "pembrokeshire" — the only pack implemented so far. Unknown/unset councils fall back to the national baseline alone. */
  localAuthority?: string;
  /** Local market value band (1=lowest..4=highest), a council-specific concept (see src/rules/jurisdictions/types.ts). Defaults to the resolved local pack's own defaultMarketBand. */
  marketBand?: MarketBand;
  /**
   * Settlement tier for the resolved jurisdiction's minimum-density policy
   * (LocalPlanningRules.minGrossDensityDphByTier — e.g. "town",
   * "service centre", "service village" for Pembrokeshire). NOT the same
   * concept as a house-size tier (see sizeTiers.ts). Left unset by
   * default: the engine has no settlement-tier lookup of its own, so an
   * unset tier produces a plain-English "couldn't check" compliance
   * warning rather than silently skipping the rule or guessing a tier.
   */
  settlementTier?: string;
  /** What homes sell for per m², as an average over all of them, in place of ours. */
  gdvPerSqm?: number;
  /** What each kind of new home sells for per m² in this council (rules/soldPrices.ts), used in place of the price area. */
  soldPerSqm?: Record<"detached" | "semi" | "terrace", number>;
  /** How prices right where the site is compare with the council's, as a multiplier (rules/wherePrices.ts). Makes no difference to gdvPerSqm. */
  priceHere?: number;
  /** Share of homes sold as affordable, 0 to 100, overriding the council's own figure. */
  affordablePercent?: number;
  /** Target profit as a % of sales value, overriding the council's own figure. */
  profitPercent?: number;
  /** £ per m² used to estimate build cost, overriding the resolved jurisdiction's own sourced default for this scheme-size band. */
  buildCostPerSqm?: number;
  /** £ for each metre of new road with its pavements. Omit for ours (rules/roadRates.ts). */
  roadCostPerM?: number;
  /** The real ground. The search prefers roads that suit it, and puts the green low where that costs nothing. Omit for a flat site. */
  ground?: Ground;
  /** What the levels need (levels.ts), to be priced with the rest. Omit for none. */
  groundworks?: { wallM2: number; cutM3: number; fillM3: number };
  /** £ rates for them. Omit any for ours (rules/groundRates.ts). */
  groundRates?: Partial<GroundRates>;
  /** £ a home for anything the user knows of that the sums don’t cover. Omit for none. */
  extraPerHome?: number;
  /** The user's own rates for the smaller lines. Omit any for the council's. */
  otherRates?: Partial<OtherRates>;
  /** How many road designs to try, and for how long. Omit for the defaults. Scripts lift the time limit so a slow machine gets the same answer. */
  effort?: {
    tries: number;
    timeBudgetMs: number;
    /** Searches with different numbers look in different places, so several can run side by side. */
    seed?: number;
    /** And which of how many this is, so they share out the patterns every search starts with. */
    part?: { nth: number; of: number };
    /** Time counted in looks instead of on the clock, about one a millisecond, so a test gets the same answer on any machine. */
    counted?: boolean;
  };
  /** Homes may face a road outside the site, each with its own drive. Omit = yes. The user says no where it's a main road, say. */
  faceExistingRoad?: boolean;
  /** Stretches of the red line with a road right against them (lib/roads/besideRoad.ts), each along one side of the boundary. Omit to take the whole side the entrance is on as having one. */
  roadsOutside?: [BNGPoint, BNGPoint][];
  /** Roads somebody has set, for a search to add to. It never moves or drops one of them. Without `roadEnd`. */
  keep?: RoadPlan;
  /**
   * A design to carry on from, and the land it was made for. A quick preview
   * keeps its roads, fitted to the land as it is now. A full search tries it
   * alongside everything else and only moves off it for something clearly better.
   */
  startFrom?: { plan: RoadPlan; boundary: BNGPolygon; entrance: BNGPoint; arrangement?: EngineOutput["arrangement"] };
  /**
   * "full" (default): search every candidate position at the normal
   * 0.5m step, trying every house type's fallback cascade at each one —
   * the best layout this engine can find. "draft": a coarser, faster
   * search for use WHILE the user is actively dragging a vertex/entrance
   * (a bigger position step, and no fallback-to-other-types search — only
   * the mix cycle's preferred type is tried at each position, with that
   * type's own block-size fallback only). Draft can therefore place
   * FEWER units than full (it's a strict subset of what full would try),
   * but every unit it DOES place passes the exact same hard-rule checks
   * (NDSS, garden depth, back-to-back, frontage, overlap, block rules) —
   * draft is never less correct, only less exhaustive. Intended use:
   * draft while dragging, one final full recalculation on release.
   */
  quality?: "draft" | "full";
  /**
   * Plain-English "design standard" control for the gap between
   * separate blocks (terrace run / semi pair / detached) along the
   * street — see rules.ts's SIDE_GAP_TIER_M for sourcing. Defaults to
   * "tighter", i.e. today's existing SIDE_GAP_M — omitting this field
   * entirely reproduces identical behaviour to before it existed.
   * Never relaxes a hard rule: all three tiers only ever widen the gap,
   * never narrow it below the sourced ~1m minimum.
   */
  sideGapTier?: "tighter" | "typical" | "roomier";
  /**
   * "Keep clear" zones — see Restriction's own doc comment. Only
   * `hardness: "hard"` entries are enforced (plots, road corridors and
   * turning heads must not overlap them, in every topology); "soft"
   * entries are stored on the output for display/audit but have no
   * effect on placement yet. Omit or leave empty for no restrictions at
   * all — identical behaviour to before this field existed.
   */
  restrictions?: Restriction[];
  /** A second place a road comes in, on the boundary. With no roads placed by hand, the engine uses it only if that gives a better layout. */
  secondEntrance?: BNGPoint;
  /** Places a real road meets the red line, where a second way in could go. The engine picks one, or none. It never makes one up. */
  otherWaysIn?: BNGPoint[];
  /**
   * The far end of a road the user has placed by hand: one straight road
   * from the entrance to exactly this point, turning bay included.
   * The engine never moves it. If the position breaks a rule, the result
   * has no homes, the road as placed, and a plain reason
   * (Metrics.zeroHomesCause "road-breaks-rule"). Omit to let the engine
   * choose the road.
   */
  roadEnd?: BNGPoint;
  /** Only with roadEnd: a point the middle of the main road bends through. Omit for a straight road. */
  roadBend?: BNGPoint;
  /** Only with roadEnd: side roads the user added. The engine never adds, moves or drops one. */
  sideRoads?: SideRoad[];
}

/** A side road: a dead end at `end`, or a way through to another road. */
export interface SideRoad {
  /** The road it leaves: 0 = the main road, n = the nth side road, always an earlier one. SECOND_ENTRANCE (-1) = none: it comes in from outside at EngineInputs.secondEntrance. */
  from: number;
  /** How far along that road it leaves, 0 to 1. */
  at: number;
  /** Where it stops. When it `joins` another road, that road decides, and this is only where that came to. */
  end: BNGPoint;
  /** A point the middle of the road bends through; none = straight. */
  bend?: BNGPoint;
  /** The road its far end runs into, and how far along that is, 0 to 1. Never one that leaves this road, directly or by way of others. */
  joins?: { road: number; at: number };
}

/** Roads exactly as EngineInputs takes them, so a design can be handed straight back to be dragged or shared. */
export type RoadPlan = Required<Pick<EngineInputs, "roadEnd">> & Pick<EngineInputs, "roadBend" | "sideRoads" | "secondEntrance">;

/** One of the engine's own road designs. */
export interface DesignOption extends WorkedOut {
  label: DesignLabel;
  /** Null for no new road: every home on the one outside. */
  plan: RoadPlan | null;
}

export interface PlacedPlot {
  id: string;
  houseType: HouseTypeId;
  /** Whole plot boundary (driveway/parking + house footprint + garden), BNG polygon. */
  plotBng: BNGPolygon;
  /** House footprint, BNG polygon. */
  footprintBng: BNGPolygon;
  /** Garage beside the house, when it has one. */
  garageBng?: BNGPolygon;
  /** Private garden area, BNG polygon, or null if none could be fitted. */
  gardenBng: BNGPolygon | null;
  /** Gross internal area, m². */
  giaM2: number;
  /** Id shared by every unit placed in the same attached block (terrace run, semi pair, or a lone detached unit). */
  blockId: string;
  /** This plot's position within its block, 0-indexed from the block's first unit. */
  blockPosition: number;
  /** Total number of units in this plot's block. */
  blockSize: number;
}

export interface RoadSegment {
  id: string;
  centerlineBng: BNGPoint[];
  widthM: number;
  /** Pavement along each side of the road, m. */
  pavementWidthM: number;
  /** This is the hand-placed road that breaks a rule (see Metrics.zeroHomesReason). */
  broken?: boolean;
}

export interface LayoutResult {
  plots: PlacedPlot[];
  roads: RoadSegment[];
  parkingSpacesBng: BNGPoint[];
  /** The turning bay at each dead end that needs one. Its first two corners are on the middle of the road: see turningBay.ts. */
  turningHeadsBng?: BNGPolygon[];
  /** Land kept as open space on purpose: the green first, then any plots given up for it. */
  greensBng?: BNGPolygon[];
}

/** The rates behind the smaller lines of the appraisal. A share is a %, the rest are £ a home. */
export interface OtherRates {
  /** Drives, gardens, fences and connections. */
  plotWorksPerHome: number;
  drainagePerHome: number;
  s106PerHome: number;
  /** Community Infrastructure Levy, for each m² of home for sale. */
  cilPerSqm: number;
  /** Of building costs. */
  designFeesPercent: number;
  /** Of building, roads and outside works. */
  contingencyPercent: number;
  /** Of open-market sales. */
  marketingPercent: number;
  legalPerHome: number;
  /** A year's interest on the costs. */
  financePercent: number;
  /** Of the land price. */
  landFeesPercent: number;
}

/** One line of the appraisal, from sales value down to land. */
export interface CostLine {
  id: "build" | "roads" | "externals" | "walls" | "earth" | "away" | "drainage" | "s106" | "cil" | "extra" | "fees" | "marketing" | "legal" | "land-fees" | "contingency" | "finance" | "profit";
  label: string;
  /** Always quantity × rate, or that many % of it. */
  amount: number;
  /** For a share, the £ it's a share of. */
  quantity: number;
  per: "m²" | "m" | "m³" | "home" | "%";
  rate: number;
  /** What a share is a share of, in words. */
  of?: string;
}

export interface Metrics {
  totalUnits: number;
  mix: Record<HouseTypeId, number>;
  /** Dwellings per hectare over the developable (net) area — excludes roads/open space. */
  netDensityDph: number;
  /** Dwellings per hectare over the whole site boundary. */
  grossDensityDph: number;
  totalGiaM2: number;
  gdv: number;
  /** The part of gdv that comes from affordable homes. */
  affordableValue: number;
  buildCost: number;
  /** Target developer profit deducted in arriving at residualLandValue (not a cash cost line, but shown for transparency). */
  developerProfit: number;
  residualLandValue: number;
  /** Everything taken off the sales value to get to residualLandValue. They add up exactly. */
  costLines: CostLine[];
  /** What one home of each type on the layout sells for. */
  priceEach: Partial<Record<HouseTypeId, number>>;
  /** Every price, rate and share this appraisal really used. */
  assumptions: { salesPerSqm: number; buildPerSqm: number; affordablePercent: number; profitPercent: number; roadPerM: number; extraPerHome: number } & GroundRates & OtherRates;
  /** What the land has to be worth before an owner would sell, from the council's own evidence. Null without local evidence. */
  landValueNeeded: number | null;
  /** The council's own test: the target profit is met and what's left for the land is enough for the owner to sell. Null when there are no homes or no local evidence. */
  viable: boolean | null;
  /** Number of the totalUnits notionally treated as affordable, per the resolved jurisdiction's affordable-housing-% table. Note: v0's layout doesn't tag any specific physical plot as "affordable" — this is a financial overlay on the whole scheme, not a per-plot flag. */
  affordableUnits: number;
  /** The % actually used (0 if the resolved table had no on-site figure for this band/size, e.g. because the source says "off-site contribution" instead — see jurisdiction pack comments). */
  affordablePercentOnSite: number;
  /** Which council's rules were actually resolved and used for this calculation. */
  localAuthority: string;
  /** Which market band was actually used (input, or the local pack's own default). */
  marketBand: MarketBand;
  /** true when affordableUnits > 0 and the resolved jurisdiction approximates ACG (Acceptable Cost Guidance) as equal to OMV for the social-rent transfer value — this OVERSTATES gdv, developerProfit and residualLandValue, since real ACG rates are materially below OMV. Surface prominently in the UI whenever true; never hide it. */
  affordableValueOverstated: boolean;
  /** residualLandValue is always a simplified, single-point calculation (no real cash-flow model) — present so the UI doesn't need to hardcode that fact; always true in v0. */
  residualLandValueIndicative: true;
  /** "roads": homes along new roads. "frontage-ribbon": homes straight onto the road that's already there, no new road. */
  topologyUsed: "roads" | "frontage-ribbon" | "none";
  /**
   * Set WHENEVER totalUnits === 0 — a plain-English, one-line reason this
   * boundary/entrance placed nothing, in the exact style "Frontage is 9m:
   * a road and one plot need about 14m." Null whenever totalUnits > 0.
   * The engine never returns a silent zero: every zero-unit result comes
   * with this filled in, computed from the same numbers the "topology"
   * and "boundary-offset" ComplianceCheck entries already report in more
   * technical detail — this is the plain-English summary of the same
   * finding, not a separate guess.
   */
  zeroHomesReason: string | null;
  /**
   * Machine-readable version of zeroHomesReason, for grouping/reporting
   * (see scripts/fuzz-shapes.ts) rather than string-matching the prose.
   * Null whenever zeroHomesReason is null.
   */
  zeroHomesCause: "boundary-too-complex" | "turning-head-no-fit" | "frontage-too-narrow" | "area-too-small" | "restriction-blocks-road" | "mix-does-not-fit" | "road-breaks-rule" | "no-homes-along-road" | null;
  /** Whose mix this is: picked by hand, built nearby, the council's evidence, or none of those (an equal split). */
  mixFrom: "picked" | "nearby" | "council" | "none";
  /**
   * One plain-English sentence or two whenever the chosen mix doesn't
   * fully fit, e.g. "Only 7 of your bungalows fit." The engine never
   * swaps in a type the mix didn't ask for, so this is how a short count
   * is explained. Null when the mix fits, and in draft mode.
   */
  mixNote: string | null;
  /**
   * % of the gross site area set aside as a non-housing reserve (open
   * space, drainage/SuDS, landscape buffers) before any plot was placed,
   * sized from the resolved jurisdiction's own net-to-gross evidence by
   * scheme size. 0 when no local appraisal pack is resolved at all (there's
   * nothing jurisdiction-specific to size it from) — never a silent
   * assumption, just genuinely nothing applied. See generateLayout.ts's
   * reserve computation, right after the boundary erosion, for exactly
   * how the scheme-size band is estimated and the source cited.
   */
  nonHousingReservePercent: number;
  /** Where nonHousingReservePercent's underlying ratio came from — null iff nonHousingReservePercent is 0. */
  nonHousingReserveSource: string | null;
}

export interface ComplianceCheck {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  /** Where the rule comes from — a citation, not a magic number. */
  ruleRef: string;
  detail: string;
  /**
   * Set ONLY by checks that are genuinely per-plot (a specific home's
   * own GIA/garden/parking is under the minimum) rather than scheme-
   * structural (road/topology/turning-head) — the ids of PlacedPlot
   * entries this specific check actually failed for. Lets the UI report
   * a real "N homes affected" count instead of inventing one; absent
   * entirely on checks where "which plot" doesn't apply.
   */
  affectedPlotIds?: string[];
}

export interface EngineOutput {
  layout: LayoutResult;
  metrics: Metrics;
  compliance: ComplianceCheck[];
  /** The roads this layout was built on, ready to be taken over by hand. Absent when there are none. */
  plan?: RoadPlan;
  /** The engine's best designs, the one shown first. Absent when the roads were placed by hand. */
  options?: DesignOption[];
  /** What the search ranks designs by. Only comparable between designs for the same land and mix. */
  score?: number;
  /** How the roads were filled, so a preview can fill them the same way. */
  arrangement?: { sideRoadsFirst: boolean; heads: number[]; bungalowsAt?: number };
  /** With `aim`: homes that would also fit on these roads. Hand it back as `aim.spare` once the roads are somebody's own. */
  spare?: number;
}
