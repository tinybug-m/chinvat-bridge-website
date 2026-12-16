import type { CaseStudy } from "@/data/case-studies";
import { PROJECT_LOOKS } from "./looks";

/*
 * On a project's own page the site around it (menu, phone menu, footer, theme pill) wears the project's
 * colour: the site's tokens, re-mixed from it. The same shares for every project, a step stronger than the
 * page's own ground (case-film.module.css): pale by day, deep by night. Server-rendered, so there is no
 * flash, and it leaves with the page.
 */
export function SiteTint({ study }: { study: CaseStudy }) {
  const { ground, light } = PROJECT_LOOKS[study.slug];
  const mix = (color: string, share: number, into: string) => `color-mix(in oklab, ${color} ${share}%, ${into})`;
  const tokens = (values: Record<string, string>) =>
    Object.entries(values).map(([name, value]) => `--color-${name}:${value}`).join(";");

  const day = tokens({
    paper: mix(ground, 22, "white"),
    "paper-raised": mix(ground, 22, "white"),
    ink: mix(ground, 60, "black"),
    "ink-soft": mix(ground, 80, "black"),
    "ink-muted": mix(ground, 92, "white"),
    line: mix(ground, 34, "white"),
    "line-strong": mix(ground, 48, "white"),
    control: mix(ground, 70, "white"),
    "cobalt-700": ground,
    "cobalt-600": ground,
  });
  const night = tokens({
    paper: mix(ground, 48, "black"),
    "paper-raised": mix(ground, 48, "black"),
    ink: light,
    "ink-soft": mix(light, 86, ground),
    "ink-muted": mix(light, 72, ground),
    line: mix(light, 16, ground),
    "line-strong": mix(light, 32, ground),
    control: mix(light, 50, ground),
    "cobalt-700": light,
    "cobalt-600": light,
  });
  return <style>{`html:root:root{${day}}html:root:root[data-theme=dark]{${night}}`}</style>;
}
