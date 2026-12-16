/*
 * The hero dog's stills (scripts/windy-pop/capture-stills.mjs), as the hero and the page loader show them.
 * Both must ask for the same file, or a page would fetch the dog twice: hence one `sizes` for the two.
 * On phones `sizes` is deliberately under the drawn width (about 380 CSS px), so that dense screens take
 * the 680 px file too: it is the page's largest paint, and the live dog replaces it within moments.
 */
const SIZES = "(min-width: 64rem) 630px, 226px";

export const STAND_INK = {
  src: "/windy-pop/duo/stand-ink.webp",
  srcSet: "/windy-pop/duo/stand-ink-680.webp 680w, /windy-pop/duo/stand-ink.webp 945w",
  sizes: SIZES,
  width: 945,
  height: 683,
} as const;

export const STAND_COLOUR = {
  src: "/windy-pop/duo/stand-colour.webp",
  srcSet: "/windy-pop/duo/stand-colour-680.webp 680w, /windy-pop/duo/stand-colour.webp 1260w",
  sizes: SIZES,
  width: 1260,
  height: 910,
} as const;
