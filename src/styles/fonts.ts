import localFont from "next/font/local";

// Applied to <body> by the root layout, so every route has them.

// Archivo carries the brand: one variable file, so display type can run expanded while body text stays at
// normal width. The file holds only what the site uses, weights 400-700 and widths 100-112%: a weight or width
// outside that is clamped, so cut the file again from upstream (fontTools varLib.instancer) before using one.
export const archivo = localFont({
  src: "./fonts/Archivo-latin-wdth-wght.woff2",
  variable: "--font-brand",
  weight: "400 700",
  style: "normal",
  display: "swap",
  // The stand-in is hand-tuned per stretch and weight in base.css.
  adjustFontFallback: false,
  declarations: [{ prop: "font-stretch", value: "100% 112%" }],
});

// Martian Mono labels technical detail in articles and reports. Not preloaded: nothing at the top of a page uses it.
export const martianMono = localFont({
  src: "./fonts/MartianMono-latin-wght.woff2",
  variable: "--font-brand-mono",
  weight: "100 800",
  style: "normal",
  display: "swap",
  preload: false,
});
