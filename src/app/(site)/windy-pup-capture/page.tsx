import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PupCapture } from "@/components/windy-pop/PupCapture";
import { DEFAULT_LOOK } from "@/components/windy-pop/LookToggle";
import { LOOKS, type Look } from "@/components/windy-pop/looks";

// Dev-only: the hero dog alone on a transparent page, for scripts/windy-pop/capture-stills.mjs.
export const metadata: Metadata = { title: "Windy Pup capture", robots: { index: false, follow: false } };

export default async function WindyPupCapture({ searchParams }: { searchParams: Promise<{ ink?: string; h?: string; look?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { ink, h, look } = await searchParams;
  const skin: Look = look && look in LOOKS ? (look as Look) : DEFAULT_LOOK;
  return <PupCapture ink={ink === "1"} height={Number(h) || 350} look={skin} />;
}
