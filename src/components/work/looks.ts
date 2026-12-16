import type { CSSProperties } from "react";
import type { CaseStudy, Shot } from "@/data/case-studies";

/* Each project's look: its own ground and light, and the parts of the design shown large. */

export interface Detail extends Shot {
  width: number;
  height: number;
  title: string;
  body: string;
}

export interface ProjectLook {
  /** The project's ground, and the text that sits on it. */
  ground: string;
  light: string;
  /** The phone's status bar over this site: its header's colour, and whether the icons are light. */
  bar: { bar: string; light: boolean };
  /** One sentence for the homepage film, and the idea behind the design for its own page. */
  line: string;
  story: string;
  details: Detail[];
}

export const PROJECT_LOOKS: Record<CaseStudy["slug"], ProjectLook> = {
  scornik: {
    ground: "#6d181d",
    light: "#f6e9e4",
    bar: { bar: "#ffffff", light: false },
    line: "A London law firm’s homepage, from 10 seconds to 2.9 on a phone.",
    story: "Ten seconds is a long time to wait for a lawyer. The new site opens in under three, and shows at a glance what makes the firm rare: English and Spanish law under one roof.",
    details: [
      {
        src: "/work/scornik/detail-laws.jpg", width: 1440, height: 800,
        alt: "The two legal systems section: solicitors and abogados, English common law and Spanish civil law, set either side of one line, with the time in London and Sotogrande.",
        title: "Two legal systems, one line between them",
        body: "The firm practises English and Spanish law. We put the two side by side, down to the time in each office.",
      },
      {
        src: "/work/scornik/detail-services.jpg", width: 1440, height: 900,
        alt: "The services section: a large list of practice areas beside a painting with details of the one selected.",
        title: "Every practice area, in plain sight",
        body: "The old menu showed three links and no practice areas. Now they are a list you can read in one look.",
      },
    ],
  },
  benedict: {
    ground: "#5d2b34",
    light: "#f7efe4",
    bar: { bar: "#1b1a17", light: true },
    line: "Help within one tap, for families on the hardest day.",
    story: "Most families arrive on a phone, often in the first hours after a death. So the first thing they see is a way to call.",
    details: [
      {
        src: "/work/benedict/detail-map.jpg", width: 1440, height: 850,
        alt: "The areas section: a drawn map of Bedfordshire and North Hertfordshire with the towns served around Henlow Camp.",
        title: "Every town they serve, on a real map",
        body: "Twenty-one towns, drawn around the funeral home, so a family can see at once that they are covered.",
      },
      {
        src: "/work/benedict/detail-steps.jpg", width: 1440, height: 669,
        alt: "The section for when someone has died: three short steps and a call button.",
        title: "What to do when someone has died",
        body: "Three short steps and a phone number. Nothing else competes with them.",
      },
    ],
  },
  naturaglow: {
    ground: "#442719",
    light: "#f8ecdf",
    bar: { bar: "#442719", light: true },
    line: "A skincare clinic where every path leads to a booking.",
    story: "The brief was premium but natural. So the page is warm and quiet, and always one step from a booking.",
    details: [
      {
        src: "/work/naturaglow/detail-services.jpg", width: 1440, height: 800,
        alt: "The services section: four treatments, each with a photo, a price and a booking link.",
        title: "A price and a booking link on every treatment",
        body: "Visitors can go from choosing a treatment to booking it without leaving the list.",
      },
      {
        src: "/work/naturaglow/detail-benefits.jpg", width: 1440, height: 832,
        alt: "The benefits section: an oval photo of a treatment room with two short benefits on each side.",
        title: "Room to breathe",
        body: "One photo, four short points and plenty of space, so the page feels like the clinic should.",
      },
    ],
  },
  jax: {
    ground: "#142c63",
    light: "#fff3c9",
    bar: { bar: "#0a1430", light: true },
    line: "A car dealership that opens with the cars.",
    story: "People come to see cars. So the page opens with four real ones, with their prices, before you scroll.",
    details: [
      {
        src: "/work/jax/detail-browse.jpg", width: 1440, height: 900,
        alt: "The browse section: large photo tiles for cars, SUVs, trucks and hatchbacks, each with the number in stock.",
        title: "Browse by the shape of the car",
        body: "Large photos of real stock, with the number of cars behind each one.",
      },
      {
        src: "/work/jax/detail-match.jpg", width: 1440, height: 760,
        alt: "Find your match: a price slider, body styles and makes beside a large count of the vehicles that match.",
        title: "Find your match",
        body: "Set a budget and a body style, and the count of matching cars updates as you go.",
      },
    ],
  },
};

/** Said wherever a concept is shown. */
export const statusOf = (study: CaseStudy) => (study.kind === "client" ? "Client project" : "Unofficial concept, not commissioned");

export const shortName = (study: CaseStudy) => study.name.replace(" LLP", "").replace(" Funeral Directors", "");

/** The project's colours, as the custom properties film.module.css and case-film.module.css read. */
export const groundOf = (study: CaseStudy) => ({ "--ground": PROJECT_LOOKS[study.slug].ground, "--light": PROJECT_LOOKS[study.slug].light }) as CSSProperties;
