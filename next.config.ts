import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Supabase origin, for form-action only: Google sign-in is a form post that redirects through it.
function supabaseOrigin(): string | null {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : null;
  } catch {
    return null;
  }
}

// Pages are static/ISR, so no per-request nonce (it would force every page dynamic). Next's RSC payload
// and the app's own scripts are inline, hence 'unsafe-inline'; dev (React refresh) also needs eval.
// Fonts are self-hosted; the only third-party origins are Google Analytics' (gtag.js and its hits).
// blob:/data: cover three.js textures and canvas output; Chrome applies form-action to redirects
// after a form post, so Stripe Checkout, the Stripe billing portal and the Google sign-in hop are listed.
const GA_SCRIPT = "https://www.googletagmanager.com";
const GA_HITS = "https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com";

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${GA_SCRIPT}${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${GA_HITS}`,
  "font-src 'self' data:",
  `connect-src 'self' ${GA_HITS}${isProd ? "" : " ws: wss:"}`,
  "worker-src 'self' blob:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  `form-action ${["'self'", "https://checkout.stripe.com", "https://billing.stripe.com", supabaseOrigin(), "https://accounts.google.com"].filter(Boolean).join(" ")}`,
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const nextConfig: NextConfig = {
  // Keeps local screenshots clean; build and runtime errors still surface.
  devIndicators: false,
  // No X-Powered-By: it only tells a scanner which framework (and so which advisories) to try.
  poweredByHeader: false,
  async redirects() {
    return [
      // There is no services hub page; the homepage section is the hub, and the header's
      // "Services" link already goes there (owner, 21 Nov 2026).
      { source: "/services", destination: "/#services", permanent: true },
      // People type /contact; the form is on the homepage.
      { source: "/contact", destination: "/#contact", permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Prevents the site being framed by another origin (clickjacking) — relevant
          // here since the app has real login and payment forms.
          { key: "X-Frame-Options", value: "DENY" },
          // Stops browsers from MIME-sniffing a response away from its declared
          // Content-Type, which can otherwise turn an upload into executable script.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Sends the full URL as a referrer only for same-origin navigations; a
          // cross-origin request only gets the origin, not full paths/query strings
          // (some of which, like Stripe's session_id, are otherwise sensitive).
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Disables browser features this site never uses.
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          // Two years, subdomains, preload-eligible. Production only: localhost must stay on http.
          ...(isProd
            ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
            : []),
        ],
      },
      {
        // Checkout return and sign-in steps: never cached, never send their URL (which carries a
        // Stripe session id) as a referrer anywhere.
        source: "/subscribe/success",
        headers: [
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/auth/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        // Brand textures keep their file names, so revalidate daily rather than
        // pinning them immutable (a replaced texture must not stay stale for a year).
        source: "/windy-pop/openers/:file*.mp3",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        source: "/brand/:file*.webp",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        // The Work films also keep their file names.
        source: "/work/film/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
      {
        // Article covers drawn here keep their file names (re-rendered in place), so the same daily
        // policy. One segment only: /images/insights/c/* (server covers) are immutable, set by their route.
        source: "/images/insights/:file([^/]+)",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      },
    ];
  },
};

export default nextConfig;
