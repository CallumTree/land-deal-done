import type { HouseTypeId } from "@/engine/types";

/** "3-bed semi", "Bungalow". */
export function homeName(t: HouseTypeId): string {
  if (t === "3-bed-bungalow") return "Bungalow";
  const [beds, , form] = t.split("-");
  return `${beds}-bed ${form}`;
}
