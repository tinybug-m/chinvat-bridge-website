import { Mark } from "@/components/brand/Mark";
import "./loader.css";

/*
 * The loader that opens a full page load (loader-runtime.ts decides when it shows, tracks what the page
 * is still loading, and takes it away).
 *
 * Windy Pup, drawn: in ink, crossed by the seam into colour, again and again, over the wordmark. The
 * stills are the hero dog's own (scripts/windy-pop/capture-stills.mjs), framed as the hero frames it.
 * On the homepage the moment the 3D dog is drawn it stands exactly on the drawing, lifted over the paper
 * (DuoDog), and the drawing gives way to it; as the loader goes, the paper fades and the dog trots to its
 * place in the hero. Without 3D the drawing itself flies there. Other pages show the bridge mark instead
 * (flat, no image to fetch), its colour half breathing.
 *
 * It plays while the page is busiest, so everything that moves is an HTML layer animated only by
 * transform and opacity, which the compositor runs off the main thread.
 *
 * Server-rendered and static: hidden unless the runtime marks <html data-loading>, so it costs nothing on
 * client-side navigation, without JavaScript, or for search engines. The stills are lazy, so they are
 * fetched only when it shows.
 */
export function SiteLoader() {
  return (
    <div className="site-loader" data-loader="" aria-hidden="true">
      <span className="site-loader-paper" />
      <div className="site-loader-pup">
        <Mark variant="duo" className="site-loader-mark" />
        <div className="site-loader-pup-dog" data-pup-from="">
          <span className="site-loader-pup-ground" />
          <span className="site-loader-pup-drawing">
            {/* eslint-disable-next-line @next/next/no-img-element -- a fixed still in a static overlay */}
            <img className="ink-still" src="/windy-pop/duo/stand-ink.webp" width={945} height={683} alt="" loading="lazy" decoding="async" />
            <span className="site-loader-pup-built">
              <span className="site-loader-pup-clip">
                <span className="site-loader-pup-inner">
                  {/* eslint-disable-next-line @next/next/no-img-element -- as above */}
                  <img src="/windy-pop/duo/stand-colour.webp" width={1260} height={910} alt="" loading="lazy" decoding="async" />
                </span>
                <span className="site-loader-pup-seam" />
              </span>
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element -- as above: the whole dog in colour, for the flight */}
            <img className="site-loader-pup-whole" src="/windy-pop/duo/stand-colour.webp" width={1260} height={910} alt="" loading="lazy" decoding="async" />
          </span>
        </div>
        <div className="site-loader-pup-caption">
          <p className="site-loader-name font-display">Chinvat Bridge</p>
          <span className="site-loader-bar">
            <span />
          </span>
        </div>
      </div>
    </div>
  );
}
