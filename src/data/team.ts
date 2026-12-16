/*
 * The people on /about, in the order the page lists them. Real people: only facts they have confirmed
 * go here, so a role or note stays out until its owner supplies it.
 */

export interface TeamMember {
  name: string;
  /** Job title, e.g. "Software engineer". */
  role?: string;
  /** One plain sentence: what they do here, or what they study. */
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
    role: "Co-founder and Chief Executive Officer",
    note: "Started Chinvat Bridge with Arshia, and leads our marketing.",
    profile: { label: "LinkedIn", href: "https://www.linkedin.com/in/artin-khodarahmi-0937a0445/" },
  },
  {
    name: "Arshia Ranjbar",
    founder: true,
    role: "Co-founder and Chief Technology Officer",
    note: "Builds software, AI and automation, and signs the articles in Insights.",
    profile: { label: "LinkedIn", href: "https://www.linkedin.com/in/aliranjbardev/" },
  },
  { name: "Erik Jeferson", role: "SEO specialist", note: "Looks after search, and lends a hand wherever the team needs one." },
  {
    name: "Alireza Keivanimehr",
    role: "Chief AI Officer",
    note: "Leads our AI work, including how businesses show up in AI answers. Also a PhD student at Ulster University, researching AI that helps protect financial markets from fraud and money laundering.",
    profile: { label: "LinkedIn", href: "https://www.linkedin.com/in/ali-reza-keivanimehr-7ba049191/" },
    affiliation: "Ulster University",
  },
];
