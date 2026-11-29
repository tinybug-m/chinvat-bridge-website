import type { CookieOptionsWithName } from "@supabase/ssr";

/**
 * Supabase session cookies (access and refresh token, PKCE verifier). @supabase/ssr defaults to
 * cookies scripts can read and that may travel over plain HTTP, because a browser Supabase client
 * needs them. This site has none: only the server reads them, so they are HttpOnly (an XSS cannot
 * steal a session) and, outside local development, Secure.
 */
export function supabaseCookieOptions(): CookieOptionsWithName {
  return { path: "/", sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" };
}
