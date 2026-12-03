import { Container } from "@/components/system/Container";
import { Section } from "@/components/system/Section";
import { SectionHeading } from "@/components/system/SectionHeading";
import { Reveal } from "@/components/motion/Reveal";
import type { ServicesCollection } from "@/lib/content/schema";
import { AiDiagram, AutomationDiagram, SeoDiagram, SoftwareDiagram } from "./diagrams";
import { PLATE_VIEWBOX } from "./crops";
import { ServicePlate, type PlateProps } from "./ServicePlate";
import { EnergyFlow } from "./energy/EnergyFlow";

/*
 * One entry per service key (collection:services). The plates vary
 * their placement (AI and Software on the left, Automation dropped below its
 * title on the right, SEO bleeding off the right edge; the section clips the
 * overhang) but every diagram draws at one scale: six columns on desktop
 * and a crop about 368 units wide (SEO's 400 includes its bleed), at most
 * 40rem on a phone. On a tablet (md) the stacked figures are held to about
 * half the page and set off to alternate sides of it (right, left, centre,
 * right), so they read as illustrations of the text above them, not as
 * full-width slabs. At lg the text takes five columns, four from xl, so it
 * never sets in a narrow strip. `tone` varies the text: title scale,
 * description size and how the link looks.
 *
 * `energy` is where the wire from the hero (EnergyFlow) meets each diagram,
 * on its END artwork: the AI graph's top or leftmost node, the automation
 * trigger and result, the browser window's edge, the SEO baseline, which the
 * energy runs along and leaves at the page edge, on its way down to the
 * Approach seam. The keepout is the artwork the wire must route around.
 */
type PlateConfig = Pick<PlateProps, "slug" | "Diagram" | "viewBox" | "draw" | "tone" | "energy" | "layout">;

const PLATES: Record<ServicesCollection["items"][number]["key"], PlateConfig> = {
  ai: {
    slug: "ai",
    Diagram: AiDiagram,
    viewBox: PLATE_VIEWBOX.ai,
    tone: { title: "heading", link: "text" },
    energy: {
      ins: [
        { x: 274, y: 34, dir: "down" },
        { x: 129, y: 126, dir: "right", penalty: 60 },
      ],
      outs: [{ x: 225, y: 287, dir: "down" }],
      keepout: [129, 34, 325, 287],
    },
    layout: {
      article: "mt-10 lg:mt-12",
      grid: "lg:items-end",
      text: "lg:col-span-5 lg:col-start-8 lg:pb-8 xl:col-span-4 xl:col-start-9",
      figure: "max-w-[40rem] md:max-w-[30rem] md:justify-self-end lg:col-span-6 lg:col-start-2 lg:max-w-none lg:justify-self-auto",
    },
  },
  automation: {
    slug: "automation",
    Diagram: AutomationDiagram,
    viewBox: PLATE_VIEWBOX.automation,
    tone: { title: "title", link: "text" },
    energy: {
      ins: [{ x: 28, y: 150, dir: "right" }],
      outs: [{ x: 354, y: 172, dir: "down" }],
      keepout: [28, 80, 376, 220],
    },
    layout: {
      article: "mt-24 lg:mt-36",
      grid: "lg:items-start",
      text: "lg:col-span-5 lg:col-start-1",
      figure: "max-w-[40rem] md:max-w-[34rem] lg:col-span-6 lg:col-start-7 lg:mt-32 lg:max-w-none",
    },
  },
  software: {
    slug: "software",
    Diagram: SoftwareDiagram,
    viewBox: PLATE_VIEWBOX.software,
    tone: { title: "heading", lede: true, link: "button", band: true },
    energy: {
      ins: [
        { x: 200, y: 48, dir: "down" },
        { x: 120, y: 160, dir: "right", penalty: 60 },
        // A phone's way in: there the full-width button covers the top port and the left lane runs too
        // close to the flush-left text, so the wire comes down the right margin into the window's edge.
        { x: 280, y: 160, dir: "left", penalty: 0, next: 1000 },
      ],
      outs: [{ x: 200, y: 264, dir: "down" }],
      keepout: [120, 48, 280, 264],
    },
    layout: {
      article: "mt-20 lg:mt-40",
      grid: "lg:items-center",
      text: "lg:col-span-5 lg:col-start-8 xl:col-span-4",
      figure: "max-w-[40rem] md:max-w-[28rem] md:justify-self-center lg:col-span-6 lg:col-start-1 lg:max-w-none lg:justify-self-auto",
    },
  },
  seo: {
    slug: "seo",
    Diagram: SeoDiagram,
    viewBox: PLATE_VIEWBOX.seo,
    tone: { title: "heading", link: "text" },
    energy: {
      ins: [{ x: 24, y: 256, dir: "right" }],
      outs: [{ x: 396, y: 256, dir: "down" }],
      keepout: [24, 70, 400, 258],
    },
    layout: {
      article: "mt-24 lg:mt-36",
      grid: "lg:items-start",
      text: "lg:col-span-5 lg:col-start-1 lg:pt-12 xl:col-span-4",
      figure: "svc-bleed-r md:max-w-[36rem] md:justify-self-end lg:col-span-6 lg:col-start-7 lg:max-w-none lg:justify-self-auto",
    },
  },
};

export function Services({ heading, services }: { heading: string; services: ServicesCollection["items"] }) {
  return (
    <Section id="services" labelledBy="services-title" className="overflow-x-clip">
      <EnergyFlow />
      <Container>
        <Reveal>
          <SectionHeading id="services-title" measure="max-w-[20ch]">
            {heading}
          </SectionHeading>
        </Reveal>
        <ol className="list-none">
          {services.map((service) => (
            <ServicePlate key={service.title} service={service} {...PLATES[service.key]} />
          ))}
        </ol>
      </Container>
    </Section>
  );
}
