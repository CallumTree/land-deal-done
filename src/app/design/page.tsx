import type { Metadata } from "next";
import { Workspace } from "@/workspace/Workspace";

export const metadata: Metadata = { title: "Design" };

export default function DesignPage() {
  return <Workspace />;
}
