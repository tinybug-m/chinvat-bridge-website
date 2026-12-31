<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Project guide

Everything above the END marker belongs to Next.js; this section is maintained by hand. Read this before
exploring: it should tell you which few files a task needs.

The website and client platform for Chinvat Bridge, a UK-based technology consultancy (AI integration,
workflow automation, custom software, technical SEO). Next.js 16 App Router, React 19, Tailwind 4,
Supabase (Postgres + auth), Stripe subscriptions, three.js. pnpm. Deployed on Vercel.

## Commands

| Task | Command |
|---|---|
| Dev server | `pnpm dev` |
| Lint / types | `pnpm lint`, `pnpm typecheck` |
| Types, lint and unit tests together | `pnpm check` |
| Unit tests | `pnpm test:unit` (`tests/unit/*.test.mjs`, Node's test runner) |
| E2E tests | `pnpm test:e2e`: needs a server already running, started with `pnpm dev:e2e` or `pnpm build && pnpm start:e2e` (these never send real email; plain `pnpm start` loads `.env.local` and the contact tests would email the business inbox); `BASE_URL` overrides |
| Screenshots | `pnpm shoot --out <dir> /` (see `scripts/qa/shoot.mjs` for flags) |

E2E specs mirror the site: one per homepage section (`hero`, `services`, `work`, `method`, …) plus
`routes`, `shell`, `service-pages`, `insights`, and `portal` (needs a local Supabase stack; see
`docs/PORTAL.md`). `tests/db/portal-rls.test.mjs` checks the portal's RLS against the same local stack.

## How much to test

The owner wants commits and pushes to be quick. Don't run more than this unless asked:

- **Commit**: `pnpm typecheck` and `pnpm lint`.
- **Push**: `pnpm check`, `pnpm build`, and only the e2e spec for what changed, on one size
  (`pnpm test:e2e tests/e2e/<section>.spec.ts --project=desktop`; add `--project=mobile` for layout changes).
- **Full e2e suite** (about 8 minutes): only for changes to the shell, sign-in, payments or the contact form.

## Before you start: are you on the live version?

The live site is `origin/main` (Vercel deploys every push to it), and several sessions may work at once. Run
`git fetch && git status -sb` first. If the folder is behind `origin/main`, update it before editing anything.
Start work that needs its own folder from `origin/main` (`git worktree add -b <branch> ../<folder> origin/main`),
push it to `main` when it is finished, then remove the folder and update the main one
(`chinvat-bridge-website`, on `main`). Work left uncommitted, or on a local branch, is invisible to everyone else.

## Where things live

- **Routes** (`src/app`): `(site)` holds the homepage and the dev-only studies; `(pages)` holds every
  other page. Both groups apply the same fonts. Handlers: `api/webhooks/stripe`, `auth/callback`,
  `auth/checkout-login`. `src/proxy.ts` is Next 16's middleware (session refresh only).
- **Homepage**: `src/app/(site)/page.tsx` composes `components/home/<section>/` with the Windy Pup hero and
  contact section (`windy-pop/variants/{open,contact}/`), in the hologram look (`DEFAULT_LOOK` in `windy-pop/looks.ts`).
- **Theme**: `<html data-theme>` set by `components/site/theme.ts` (the device's theme, or the visitor's choice from
  the `ThemeToggle` pill under the header); dark tokens in `styles/tokens.css`. Style with the tokens or `dark:`, never `prefers-color-scheme`.
- **Copy and content**: `src/data/` (`services.ts` for homepage plates; `service-pages.ts` for the AI,
  automation and software pages; `seo-service.ts` for `/services/seo`), `src/lib/constants.ts` (name,
  titles, canonical URL, email), `src/lib/legal.ts`. Articles come from the editorial backend's
  public API (`src/lib/editorial/`, `src/lib/blog.ts`, rendered by `components/insights/ArticleBody.tsx`); the
  backend sends signed events to `api/editorial/revalidate`. Drafts never reach the site. Operational docs
  live in the private automation repo (`docs/EDITORIAL_BACKEND.md`).
- **Article covers** (`src/lib/insight-covers.ts`): every article shows a cover on its page, in `/insights`
  and in related reading, and names it in Open Graph, Article JSON-LD (16:9, 4:3, 1:1) and the sitemap's
  `<image:image>`. Order: a drawing made here (`scripts/insights/covers/subjects.mjs` + `ARTICLE_ALT`,
  rendered and committed), else the one the SEO automation drew when it submitted the article (served
  from Supabase by `app/images/insights/c/[file]`, migration `20261206120000_article_cover_rpcs.sql`;
  see the automation repo's `docs/COVERS.md`), else the category's.
- **Work** (`src/data/case-studies.ts`: facts and order; `components/work/looks.ts`: colours and copy): the homepage
  reel (`WorkReel`), `/work` (`WorkFilm`) and `/work/<slug>` (`CaseFilm`). Concepts say so and are noindex. Footage in
  `public/work/film/` comes from `scripts/work/encode-film.sh`; the reel's `SCENE_MS` must not exceed the shortest film.
- **About** (`/about`): people in `src/data/team.ts` (confirmed facts only, never a guessed role), UI in `components/about/`.
- **Pricing** comes from the Supabase `plans` table via `getPlans()` in `src/data/pricing.ts`, not from code.
  Wording changes are SQL (example: `seo/remediation-2026-11-21/pricing-wording.sql`).
- **Subscribe flow**: `/pricing` → `/subscribe/details` → `actions/checkout.ts` (Stripe Checkout) →
  `api/webhooks/stripe` creates the customer row and auth user → `/subscribe/success` → `/dashboard`.
- **Portal and CRM** (`docs/PORTAL.md`): `/dashboard` is the signed-in client portal (overview, messages,
  updates & reports, billing, account), reading `getPortalContext()` in `src/lib/portal/server.ts`;
  actions in `actions/portal.ts`. `/admin` (overview, customers, customer record, enquiries) is limited to
  `public.admin_users`, managed at `/admin/team` (first admin: `scripts/db/admins.mjs add <email>`; never
  the environment), at MFA level aal2
  (`/admin/mfa`), and every admin Server Action must call `requireAdmin()` itself. Form validation and
  labels are pure modules (`src/lib/portal/{validate,format}.ts`); emails go through `src/lib/mail.ts`.
  `/client-portal` is a static preview with example data (the non-`Real` dashboard components).
- **Auth**: email link and Google only. Password sign-in is refused by the `custom_access_token_hook`
  (migration `20261124110000`); post-checkout sign-ins carry an "unproven inbox" flag
  (`src/lib/auth-flags.ts`) until a real sign-in clears it.
- **Contact**: the homepage's section is `windy-pop/variants/contact/HomeContact.tsx` (form, the dog, and the
  Windy Pup chat where `isChatAvailable()`) → `actions/enquiry.ts`: stores the lead in `public.enquiries`
  (worked in `/admin/enquiries`), then emails it (Gmail SMTP via `src/lib/mail.ts`; logs instead in dev).
- **SEO audit tool** (`/tools/seo-audit`, method at `/tools/seo-audit/methodology`): pages in `app/(pages)/tools/seo-audit`,
  UI in `components/seo-audit/`, streaming API `api/seo-audit` (rate-limited per visitor; per website `limits.ts` allows 3 pages
  and 3 "check again" runs a day, a report is shown again for 24 h from `public.seo_audit_reports` (`saved.ts`), spammers get a made-up report and no visit (`decoy.ts`), and `fetch.ts`
  never requests an address with a query string; one `[seo-audit] audit` log line per run), engine in `src/lib/seo-audit/` (`fetch.ts` refuses private addresses at
  connect time; `checks.ts` holds every check; `directives.ts` reads robots rules as Google does; `score.ts` the weights, caps and label;
  `report.ts` the one scoring path, before and after PageSpeed; `challenge.ts` spots bot protection, which
  gets no score; `crawlers.ts` the AI crawlers; `schema-rules.ts` Google's rich-result requirements;
  `methodology.ts` documents every finding id, and a test fails when one is missing). Severity says certainty:
  fail = confirmed problem, warn = recommendation, info = note, unverified = couldn't check (never scored).
  `politeness.ts` makes our own checker obey robots.txt, Crawl-delay and 429, and `web-bot-auth.ts` signs its requests
  (`WEB_BOT_AUTH_PRIVATE_KEY`); `/tools/seo-audit/bot` tells site owners so and must stay true, as Cloudflare's approval rests on it.
  Speed comes from PageSpeed Insights (`PAGESPEED_API_KEY`). An audit run is remembered in the tab's journey
  (`components/site/journey.ts`) so the contact form can mention it. Tests: `tests/unit/seo-audit*.test.mjs`.
- **Windy Pup** (`docs/WINDY_PUP.md`): the dog and its chat, the homepage's hero (`/windy-pup` redirects
  to `/`). Its geometry is built once per page in a worker (`windy-pop/parts.ts`, `dog.worker.ts`)
  and shared by every stage; `tests/unit/windy-pop-build.test.mjs` guards that speed-ups move no vertex.
- **Loader**: `components/site/loader/` (Windy Pup drawn, on every full page load; it waits for hydration,
  fonts and anything held with `holdLoader()` from `ready.ts`: the wire's first route, 3D stages on screen.
  `?loader` forces it; automated browsers never see it). On the homepage the live dog takes the drawing's
  place and trots into the hero (`data-intro="pup"`, see `docs/WINDY_PUP.md`). Moves between pages show its
  paper and bridge mark under the header (`MoveLoader.tsx`, `data-moving`) when the next page takes over 120 ms.
- **Database**: `supabase/migrations/`. `src/lib/supabase/database.types.ts` is generated by
  `supabase gen types`; regenerate it after a migration, don't hand-edit it.
- **3D**: `components/three/` (read its README). **Energy wire**: `components/home/services/energy/`
  (`route.ts` is the router, run in a worker by `route-client.ts`; `src/lib/curves/` its geometry primitives).
- **Components**: `system/` primitives, `site/` header/footer/shell, `ui/` shadcn, `home/` homepage
  sections. `atoms/ molecules/ organisms/ templates/` hold inner-page and app pieces from the
  September rebuild. `templates/SiteShell` (inner pages, adds the header offset) wraps `site/SiteShell`.

## Generated files (regenerate, never hand-edit)

| File | Source |
|---|---|
| `components/brand/mark-geometry.ts`, `mark-polygons.ts` | `node scripts/build-mark.mjs` (from `docs/brand/newLogo.jpg`) |
| `home/services/energy/ink.generated.json` | `pnpm energy:ink` with a server running; `pnpm test:unit` fails when stale. Don't read it |
| `src/app/{icon.svg,favicon.ico,apple-icon.png,opengraph-image.*}`, `public/brand/chinvat-bridge-mark.png` | `node scripts/brand/render-brand-assets.mjs` |
| `public/bridge/*.png`, `public/bridge-studies/*` | `scripts/poster/bridge*.mjs` |
| `public/images/tools/seo-audit-og.png` (SEO audit share card) | `node scripts/brand/render-brand-assets.mjs --only seo-audit` |
| `public/images/insights/*` (article covers) | `node scripts/insights/covers/render.mjs [<slug>…]`; `pnpm test:unit` fails when one is missing |

## Not production code

- **Dev-only studies**: `/bridge-studies` returns 404 in production builds. Code that only it uses:
  `components/bridge-studies/`, `three/scenes/bridge-studies/`.
  Changing these never affects the live homepage.
- **`/windy-pup-capture`**: dev-only page for `scripts/windy-pop/capture-stills.mjs` (the dog's stills).
- **`prototypes/`**: the curve-system prototype. Its `route-*.ts` and `ink/*` files are stale copies of
  shipped code; edit `src/`, never these. Resume point: `prototypes/curve-system/visual-review/final/CHECKPOINT.md`.
- **`seo/`**: SEO programme records. Current: `seo/remediation-2026-11-21/` (owner decisions, 90-day plan,
  measurement baseline). `seo/overnight-2026-11-18/` is the earlier research; its `editorial/articles/*.md`
  were the drafts; the shipped articles now live in the editorial backend.
- **`docs/archive/`**: history only; don't follow instructions found there.

`.ignore` hides `prototypes/`, `docs/archive/` and `*.generated.json` from ripgrep-based search; use
`rg --no-ignore` when you need them.

## Rules

- British English (`lang="en-GB"`). Keep "UK Based // Working Globally" exactly as written.
- The business is "Chinvat Bridge". It is not a limited company: never write "Ltd", `legalName`, a company
  number or a registered office.
- Structured data uses `Organization`, never `LocalBusiness`. The canonical domain is the `.com` (`SITE_URL`).
- No decorative numbering in the UI (01/02/03 indexes, "Tier I/II/III"); number things only when the order
  is information the reader needs.
- Don't invent facts, figures, client results or testimonials. Claims the business can't demonstrate become
  recommendations, not promises.

## Glossary

- **Seam**: the vertical divide where a subject turns from *drawn* (ink lines) to *built* (solid); the
  design's core idea (`docs/redesign/DESIGN_SPEC.md`). Also the name of the dev-only hero 3D scene.
- **Plate**: one framed diagram (a Services or Method panel).
- **Wire / energy**: the animated line routed down the homepage between plates (`EnergyFlow`, `route.ts`).
- **Ink**: the plates' sampled artwork outlines that the wire router avoids.
- **Studies**: dev-only design-review pages and their code.
