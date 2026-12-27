// Resolves a site's jurisdiction: the national rules, plus what we hold for
// its council. Pembrokeshire has a pack of its own (pembrokeshire.ts). Any
// other council goes by its official code and gets one built from its own
// figures, its region's and the government's (anywhere.ts).

import { NATIONAL_APPRAISAL_BASELINE, NATIONAL_PLANNING_BASELINE } from "./national";
import { packFor } from "./anywhere";
import { PEMBROKESHIRE_APPRAISAL_DEFAULTS, PEMBROKESHIRE_PLANNING_RULES } from "./pembrokeshire";
import type { LocalAppraisalDefaults, LocalPlanningRules, NationalAppraisalBaseline, NationalPlanningBaseline } from "./types";

export const DEFAULT_LOCAL_AUTHORITY = "pembrokeshire";
/** Somewhere in Great Britain, when we can't tell which council. */
export const ANYWHERE = "anywhere";
/** Official codes: England, Scotland and Wales. */
const CODE = /^[ESW]\d{8}$/;

export interface ResolvedJurisdiction {
  /** "pembrokeshire", a council's official code, or "anywhere". */
  localAuthority: string;
  nationalPlanning: NationalPlanningBaseline;
  nationalAppraisal: NationalAppraisalBaseline;
  /** Null outside Pembrokeshire: we don't hold anyone else's planning rules yet. */
  localPlanning: LocalPlanningRules | null;
  localAppraisal: LocalAppraisalDefaults | null;
}

/** Packs are the same every time, and the engine asks often. */
const built = new Map<string, LocalAppraisalDefaults>();

export function resolveJurisdiction(localAuthority: string = DEFAULT_LOCAL_AUTHORITY): ResolvedJurisdiction {
  const national = { nationalPlanning: NATIONAL_PLANNING_BASELINE, nationalAppraisal: NATIONAL_APPRAISAL_BASELINE };
  if (localAuthority === DEFAULT_LOCAL_AUTHORITY) return { ...national, localAuthority, localPlanning: PEMBROKESHIRE_PLANNING_RULES, localAppraisal: PEMBROKESHIRE_APPRAISAL_DEFAULTS };
  if (localAuthority !== ANYWHERE && !CODE.test(localAuthority)) return { ...national, localAuthority, localPlanning: null, localAppraisal: null };
  if (!built.has(localAuthority)) built.set(localAuthority, packFor(localAuthority));
  return { ...national, localAuthority, localPlanning: null, localAppraisal: built.get(localAuthority)! };
}

export * from "./types";
