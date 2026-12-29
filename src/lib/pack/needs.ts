// What has to go in with a planning application that this pack can't
// supply: what every application needs in that country, and what this
// layout calls for. What the land itself calls for is in siteChecks/what.ts.
//
// Sources, read 26 Dec 2026: Welsh Government, Development Management
// Manual section 7 annex, lists of validation requirements, May 2025;
// Planning Policy Wales 12, 6.2.12; Welsh Government, SuDS statutory
// guidance, 2019; Defra, biodiversity net gain changes, 6 August 2026.

import { planningFee, priceOf, type Person } from "./jobs";
import type { Finding } from "@/lib/siteChecks/what";
import type { Nation } from "@/lib/siteChecks/types";

export interface Need {
  what: string;
  why: string;
  who: string;
  /** What it costs or how long it takes, for the screen. The pack goes to a council, so it has no prices in it. */
  figure?: string;
}

/** Major development, in both countries: this many homes. */
const MAJOR_HOMES = 10;
/** England's nature rule leaves out sites this small, from 6 August 2026. */
const NATURE_EXEMPT_HA = 0.2;

export function needsOf({ nation, homes, areaHa, found, newRoad, levels }: { nation: Nation | null; homes: number; areaHa: number; found: Finding[]; newRoad: boolean; levels: boolean }): Need[] {
  // Wales also counts any site of a hectare or more.
  const major = homes >= MAJOR_HOMES || (nation === "W" && areaHa >= 1);
  const has = (...ids: Finding["id"][]) => found.some((f) => ids.includes(f.id));
  const price = (who: Person) => priceOf(who, homes);
  const fee = planningFee(nation, homes);
  const list: Need[] = [
    { what: "Form, fee and ownership certificate", why: "The council won’t start without all three.", who: "You or your agent", figure: fee === null ? undefined : `£${fee.toLocaleString("en-GB")}` },
    { what: "Location plan on a licensed Ordnance Survey map", why: "Ours shows what it has to show. Buy the licensed copy from a plan seller and put the same red line on it. Any other land you own nearby goes in blue.", who: "Online plan sellers" },
    { what: "Floor plans and elevations of each type of home", why: "The layout fixes where homes go and how big they are, not what they look like.", who: "Architect", figure: price("architect") },
    { what: "The water company’s map of its pipes", why: "Get this first. They object to any home within 3.5 m of the middle of a sewer or 4.5 m of a main, and moving a pipe takes months. Draw what you find on the plan and the homes keep clear.", who: "Water company" },
    { what: "Ground survey", why: levels ? "Our heights come from a plane, good to about 15 cm on open ground and worse under trees and hedges." : "We have no ground heights here.", who: "Land surveyor", figure: price("land") },
  ];
  if (major || has("conservation-area")) list.push({ what: "Design and access statement", why: major ? "Needed for a scheme this size. The rules sheet in the planning pack is a start on it." : "Needed for new homes in a conservation area.", who: "Architect or planning consultant" });
  if (nation === "W") {
    if (major) list.push({ what: "Pre-application consultation report", why: "In Wales a scheme this size has to be shown to neighbours, the community council and others for 28 days before you apply, and the report says what they told you.", who: "Planning consultant", figure: "28 days" });
    list.push({ what: "Green infrastructure statement", why: "Every application in Wales needs one, showing how the scheme leaves nature better off.", who: "Ecologist or landscape architect" });
    list.push({ what: "Drainage approval (SAB)", why: "Separate from planning, and needed before work starts on more than one home, or on 100 m² or more. None of the rain can go in the public sewer or onto the road. Agree it early, because ponds and swales take land.", who: "Drainage engineer", figure: price("drainage") });
  } else if (nation === "E") {
    list.push(
      areaHa <= NATURE_EXEMPT_HA
        ? { what: "Reason for no biodiversity net gain", why: `Sites of ${NATURE_EXEMPT_HA} ha or less are let off, unless they hold a priority habitat. You still have to say so.`, who: "You or your agent" }
        : { what: "Biodiversity net gain figures", why: "The site has to end up at least 10% better for nature, on site or paid for elsewhere.", who: "Ecologist" },
      { what: "Drainage strategy", why: "Where rain goes and how fast. The council will want it to soak away or be held back on site, not go in the sewer or onto the road.", who: "Drainage engineer", figure: price("drainage") }
    );
  } else if (nation === "S") list.push({ what: "The council’s own checklist", why: "We don’t hold Scotland’s list yet, so ask for it.", who: "The council" });
  list.push({ what: "Ecology survey", why: "Most councils ask on any greenfield site. Bats, newts and birds can only be surveyed at certain times of year.", who: "Ecologist", figure: price("ecologist") });
  list.push({ what: "Tree survey", why: `Every tree on the site or beside it, and which would go.${nation === "W" ? " In Wales you plant at least three for each one you take out." : ""}`, who: "Tree surveyor", figure: price("trees") });
  if (homes > 1) list.push({ what: "Planting and lighting plan", why: "What goes where and who looks after it for five years. Keep lamps low and off the hedges, so bats still use them.", who: "Landscape architect" });
  if (newRoad) list.push({ what: "Road details", why: "An engineer’s own drawing of the bin lorry’s path (ours is a head start), and dropped kerbs with bumpy paving wherever people cross.", who: "Highways engineer", figure: price("roads") });
  list.push({ what: "Bikes and car charging", why: "Where each home keeps bikes and where a car charges. A shed and a socket on the drive will usually do.", who: "Architect" });
  if (homes > 1) list.push({ what: "Building plan", why: "Lorry routes, working hours, parking, mud, noise and dust, with extra care next to a school.", who: "Your builder" });
  if (major) list.push({ what: "Agreement on what you’ll pay for (Section 106)", why: "Affordable homes, schools, open space and transport. Refusals do turn on this, so agree the figures before the council decides.", who: "Planning consultant and solicitor" });
  list.push({ what: "Ground investigation", why: "Whether rain will soak away, what the foundations need, and anything left behind from before.", who: "Ground engineer", figure: price("ground") });
  return list;
}
