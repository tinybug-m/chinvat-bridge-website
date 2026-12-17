import type { StaticImageData } from "next/image";
import benedictDesktop from "../../../public/work/film/benedict-desktop-start.jpg";
import benedictMobile from "../../../public/work/film/benedict-mobile-start.jpg";
import jaxDesktop from "../../../public/work/film/jax-desktop-start.jpg";
import jaxMobile from "../../../public/work/film/jax-mobile-start.jpg";
import naturaglowDesktop from "../../../public/work/film/naturaglow-desktop-start.jpg";
import naturaglowMobile from "../../../public/work/film/naturaglow-mobile-start.jpg";
import scornikDesktop from "../../../public/work/film/scornik-desktop-start.jpg";
import scornikMobile from "../../../public/work/film/scornik-mobile-start.jpg";

/** Each film's first frame. Imported, so a blurred preview ships with the page and a device is never an empty black screen. */
export const FIRST_FRAMES: Record<string, Record<"desktop" | "mobile", StaticImageData>> = {
  scornik: { desktop: scornikDesktop, mobile: scornikMobile },
  jax: { desktop: jaxDesktop, mobile: jaxMobile },
  benedict: { desktop: benedictDesktop, mobile: benedictMobile },
  naturaglow: { desktop: naturaglowDesktop, mobile: naturaglowMobile },
};
