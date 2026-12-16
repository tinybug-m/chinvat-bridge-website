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
    job: "Marketing",
    role: "Co-founder and Chief Executive Officer",
    note: "Started Chinvat Bridge with Arshia.",
    profile: { label: "LinkedIn", href: "https://www.linkedin.com/in/artin-khodarahmi-0937a0445/" },
  },
  {
    name: "Arshia Ranjbar",
    founder: true,
    job: "Software, AI and automation",
    role: "Co-founder and Chief Technology Officer",
    note: "Signs the articles in Insights.",
    profile: { label: "LinkedIn", href: "https://www.linkedin.com/in/aliranjbardev/" },
  },
  { name: "Erik Jeferson", job: "Search engine optimisation", role: "SEO specialist", note: "Lends a hand wherever the team needs one." },
  {
    name: "Alireza Keivanimehr",
    job: "AI, and being found in AI answers",
    role: "Chief AI Officer",
    note: "PhD student at Ulster University, researching AI that helps protect financial markets from fraud and money laundering.",
    profile: { label: "LinkedIn", href: "https://www.linkedin.com/in/ali-reza-keivanimehr-7ba049191/" },
    affiliation: "Ulster University",
  },
];
