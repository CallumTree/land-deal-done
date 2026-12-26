import { useMemo } from "react";
import { resolveJurisdiction } from "@/rules/jurisdictions";
import { appraisalProvenance, planningProvenance, type ProvenanceEntry } from "@/rules/jurisdictions/provenance";
import { schemeSizeBandForUnits } from "@/rules/jurisdictions/types";
import { COUNCIL_PACK } from "@/lib/siteEngineInputs";
import type { Site } from "./useSite";

/** Figures we hold but don’t use, and notes too long for a table. */
const SKIP = /^(density-emerging|ndss-status|plan-status|lifetime-homes)/;

export const SOURCE_KEY = "FVR is the Financial Viability Report for Pembrokeshire’s draft local plan (Burrows-Hutchinson, July 2024). LDP2 is that draft plan. ONS is the Office for National Statistics. Contains HM Land Registry data © Crown copyright and database right 2026.";

/** Where every figure in the design and the appraisal comes from. */
export function useSources(s: Site): ProvenanceEntry[] {
  const homes = s.homes;
  const { sold, here } = s.local;
  const band = s.site.money.band ?? s.local.band;
  return useMemo(() => {
    const j = resolveJurisdiction(COUNCIL_PACK);
    return [...appraisalProvenance(j, schemeSizeBandForUnits(homes), band, sold, here), ...planningProvenance(j).filter((e) => !SKIP.test(e.id))];
  }, [homes, band, sold, here]);
}
