import { COVER_SIZE, type Cover } from "@/lib/insight-covers";
import { cn } from "@/lib/utils";

interface InsightCoverProps {
  cover: Cover;
  /** The `sizes` attribute: how wide the image is drawn at each breakpoint. */
  sizes: string;
  /** The article page's lead image is the LCP element: load it at once. Lists load lazily. */
  priority?: boolean;
  /** Empty alt for a cover beside a link whose text already names the article (lists). */
  decorative?: boolean;
  className?: string;
}

/*
 * An article's cover, as a plain <img> with real file URLs (public/images/insights/), so search
 * engines index the same URL the sitemap, Open Graph and structured data name. The files are
 * pre-sized WebP (800, 1200, 1600 wide); width and height reserve the space, so nothing shifts.
 */
export function InsightCover({ cover, sizes, priority = false, decorative = false, className }: InsightCoverProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- pre-optimised static files with their own srcset
    <img
      src={cover.src}
      srcSet={cover.srcSet}
      sizes={sizes}
      width={COVER_SIZE.width}
      height={COVER_SIZE.height}
      alt={decorative ? "" : cover.alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding={priority ? "sync" : "async"}
      className={cn("block aspect-[16/9] h-auto w-full bg-paper-raised object-cover", className)}
    />
  );
}
