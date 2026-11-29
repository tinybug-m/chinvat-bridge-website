-- No password sign-in (security audit M-1, reproduced on Supabase Auth v2.196.0).
--
-- The site signs people in only by email link or Google, but Supabase's email provider still accepts
-- /auth/v1/signup with a password from anyone holding the public anon key. That let an attacker
-- register a customer's (or a future administrator's) address with a password of their choosing;
-- the account stayed unconfirmed until the real owner signed in by email link, which confirmed it
-- with the attacker's password still set, and the attacker could then sign in as the owner.
--
-- This Custom Access Token hook refuses to issue a session for a password sign-in, so a password on
-- any account is inert. Every other method (email link, OTP, Google, token refresh) is unchanged.
-- It takes effect once the hook is enabled: [auth.hook.custom_access_token] in supabase/config.toml
-- locally, and Authentication > Hooks in the hosted project (or `supabase config push`).

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if event ->> 'authentication_method' = 'password' then
    return jsonb_build_object(
      'error', jsonb_build_object('http_code', 403, 'message', 'Password sign-in is not available. Use an email link or Google.')
    );
  end if;
  return jsonb_build_object('claims', event -> 'claims');
end;
$$;

comment on function public.custom_access_token_hook(jsonb) is
  'Supabase Auth Custom Access Token hook: refuses sessions for password sign-in (the site has none). Auth only.';

-- Only Supabase Auth may call it.
revoke all on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
