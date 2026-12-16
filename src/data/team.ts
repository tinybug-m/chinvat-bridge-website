/*
 * The people on /about, in the order the page lists them. Real people: only facts they have confirmed
 * go here, so a role or note stays out until its owner supplies it.
 */

export interface TeamMember {
  name: string;
  /** What they do here, in a few words: the line the page emphasises. */
  job: string;
  /** Job title, e.g. "Software engineer"; shown quietly under the job. */
  role?: string;
  /** One plain sentence more about them. */
  note?: string;
  /** A public profile the person is happy to have linked. */
  profile?: { label: string; href: string };
  /** Named as a founder in the site-wide Organization data (app/layout.tsx). */
  founder?: boolean;
  /** Where they study, for the page's structured data. */
  affiliation?: string;
}

export const TEAM: TeamMember[] = [
  {
    name: "Artin Khodarahmi",
    founder: true,
    job: "Leadership and marketing",
    role: "Co-founder and Chief Executive Officer",
    note: "Sets the direction of the business and leads its marketing.",
    profile: { label: "LinkedIn", href: "https://www.linkedin.com/in/artin-khodarahmi-0937a0445/" },
  },
  {
    name: "Arshia Ranjbar",
    founder: true,
    job: "Software, AI and automation",
    role: "Co-founder and Chief Technology Officer",
    note: "Leads our technical work, from the first design to the finished system.",
    profile: { label: "LinkedIn", href: "https://www.linkedin.com/in/aliranjbardev/" },
  },
  { name: "Erik Jeferson", job: "SEO and project delivery", role: "SEO specialist", note: "Leads our SEO work and supports delivery across our AI, automation and software projects." },
  {
    name: "Alireza Keivanimehr",
    job: "AI strategy, research and AI search",
    role: "Chief AI Officer",
    note: "Leads our AI work, from research to how businesses appear in AI-generated answers. PhD researcher at Ulster University.",
    profile: { label: "LinkedIn", href: "https://www.linkedin.com/in/ali-reza-keivanimehr-7ba049191/" },
    affiliation: "Ulster University",
  },
];
