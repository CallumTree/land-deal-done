// How dense approved estates nearby really are: homes per hectare of the
// whole site, from the planning files in test-sites/. In our own tests this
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
    schemes: 7,
    source: "Approved plans: Pond Bridge (27.0), Slade Lane (24.8), Beaconing Fields (19.9), Nant y Dderwen (19.1), Sageston (18.5), Gibbas Way (18.5), Fern Rise (17.6). Schemes with flats left out.",
  },
};
