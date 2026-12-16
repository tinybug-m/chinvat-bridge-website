import type { HomePage } from "@/lib/content/schema";
import { WorkReel } from "@/components/work/WorkReel";
import { CASE_STUDIES } from "@/data/case-studies";

/*
 * Recent work as one reel of each project's site in use. The heading comes from the content block; the
 * projects and their order are code-owned (src/data/case-studies.ts), like their pages.
 */
export function Work({ content }: { content: HomePage["blocks"][2] }) {
  return <WorkReel heading={content.heading} studies={CASE_STUDIES} />;
}
