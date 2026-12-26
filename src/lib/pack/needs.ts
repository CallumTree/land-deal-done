// What has to go in with a planning application that this pack can't
// supply. Three lots: what every application needs in that country, what
// this layout calls for, and what was found on the land.
//
// Sources, read 26 Dec 2026: Welsh Government, Development Management
// Manual section 7 annex, lists of validation requirements, May 2025;
// Planning Policy Wales 12, 6.2.12; Welsh Government, SuDS statutory
// guidance, 2019; Defra, biodiversity net gain changes, 6 August 2026.

import type { Finding } from "@/lib/siteChecks/what";
import type { Nation } from "@/lib/siteChecks/types";

export interface Need {
  what: string;
  why: string;
  who: string;
}

/** Major development, in both countries: this many homes. */
const MAJOR_HOMES = 10;
/** England's nature rule leaves out sites this small, from 6 August 2026. */
const NATURE_EXEMPT_HA = 0.2;

export function needsOf({ nation, homes, areaHa, found, newRoad, levels }: { nation: Nation | null; homes: number; areaHa: number; found: Finding[]; newRoad: boolean; levels: boolean }): { always: Need[]; land: Need[] } {
  // Wales also counts any site of a hectare or more.
  const major = homes >= MAJOR_HOMES || (nation === "W" && areaHa >= 1);
  const has = (...ids: Finding["id"][]) => found.some((f) => ids.includes(f.id));
  const always: Need[] = [
    { what: "Form, fee and ownership certificate", why: "The council won’t start without all three.", who: "You or your agent" },
    { what: "Location plan on a licensed Ordnance Survey map", why: "Ours shows what it has to show. Buy the licensed copy from a plan seller and put the same red line on it. Any other land you own nearby goes in blue.", who: "Online plan sellers" },
    { what: "Floor plans and elevations of each type of home", why: "This pack fixes where homes go and how big they are, not what they look like.", who: "Architect" },
    { what: "Ground survey", why: levels ? "Our heights come from a plane, good to about 15 cm on open ground and worse under trees and hedges." : "We have no ground heights here.", who: "Land surveyor" },
  ];
  if (major || has("conservation-area")) always.push({ what: "Design and access statement", why: major ? "Needed for a scheme this size. The rules sheet here is a start on it." : "Needed for new homes in a conservation area.", who: "Architect or planning consultant" });
  if (nation === "W") {
    if (major) always.push({ what: "Pre-application consultation report", why: "In Wales a scheme this size has to be shown to neighbours, the community council and others for 28 days before you apply, and the report says what they told you.", who: "Planning consultant" });
    always.push({ what: "Green infrastructure statement", why: "Every application in Wales needs one, showing how the scheme leaves nature better off.", who: "Ecologist or landscape architect" });
    always.push({ what: "Drainage approval (SAB)", why: "Separate from planning, and needed before work starts on more than one home, or on 100 m² or more. Agree it early, because ponds and swales take land.", who: "Drainage engineer" });
  } else if (nation === "E") {
    always.push(
      areaHa <= NATURE_EXEMPT_HA
        ? { what: "Reason for no biodiversity net gain", why: `Sites of ${NATURE_EXEMPT_HA} ha or less are let off, unless they hold a priority habitat. You still have to say so.`, who: "You or your agent" }
        : { what: "Biodiversity net gain figures", why: "The site has to end up at least 10% better for nature, on site or paid for elsewhere.", who: "Ecologist" },
      { what: "Drainage strategy", why: "Where rain goes and how fast. The council will want it to soak away or be held back on site.", who: "Drainage engineer" }
    );
  } else if (nation === "S") always.push({ what: "The council’s own checklist", why: "We don’t hold Scotland’s list yet, so ask for it.", who: "The council" });
  always.push({ what: "Ecology survey", why: "Most councils ask on any greenfield site. Bats, newts and birds can only be surveyed at certain times of year.", who: "Ecologist" });
  if (newRoad) always.push({ what: "A bin lorry’s path through the site", why: "Highways officers ask to see their own lorry get in, turn and get out.", who: "Highways engineer" });
  always.push({ what: "Ground investigation", why: "Whether rain will soak away, what the foundations need, and anything left behind from before.", who: "Ground engineer" });
  return { always, land: found.filter((f) => f.needs).map((f) => ({ what: f.title, why: f.needs!, who: f.source.name })) };
}
