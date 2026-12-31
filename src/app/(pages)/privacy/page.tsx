import type { Metadata } from "next";
import { LegalPage, legalMetadata } from "@/components/content/LegalPage";
import { AnalyticsSwitch } from "@/components/site/AnalyticsSwitch";

const PATH = "/privacy";

export function generateMetadata(): Promise<Metadata> {
  return legalMetadata(PATH);
}

export default function Page() {
  return (
    <LegalPage path={PATH}>
      <AnalyticsSwitch />
    </LegalPage>
  );
}
