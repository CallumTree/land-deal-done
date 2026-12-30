// How dense approved estates nearby really are: homes per hectare of the
// whole site. Only schemes whose decision notice we have read. In our own tests this
// is a better guide to what gets approved than the most that fits (see
// test-sites/LIKELY-SCHEME-TEST.md), so the app shows it beside every layout.

export interface ApprovedDensity {
  low: number;
  high: number;
  schemes: number;
  source: string;
}

export const APPROVED_DENSITY: Record<string, ApprovedDensity> = {
  pembrokeshire: {
    low: 18,
    high: 27,
    schemes: 4,
    source: "Decision notices for Slade Lane (27.2, its 10 flats counted), Pond Bridge (27.0), Beaconing Fields (19.9) and Fern Rise (17.6). Left out: Meads, where a third of the homes are flats, and Nant y Dderwen, Sageston and Gibbas Way, where no decision notice has been seen.",
  },
};
