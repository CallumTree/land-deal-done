import type { Metadata } from "next";
import { MySites } from "@/account/MySites";

export const metadata: Metadata = { title: "My sites" };

export default function SitesPage() {
  return <MySites />;
}
