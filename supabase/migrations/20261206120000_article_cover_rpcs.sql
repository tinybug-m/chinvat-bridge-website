-- Article covers drawn by the SEO automation (its migration 010_article_covers.sql creates the tables
-- seo.article_covers and seo.article_cover_files and grants content_reader SELECT on them).
--
-- Same rules as the other public read functions (20261123121000_published_content_rpcs.sql): owned
-- by content_reader, SECURITY DEFINER, and they only ever return covers of PUBLISHED articles. A cover
-- is identified by the first 16 hex digits of its content hash, so a new drawing gets new URLs.

-- Covers of published articles: [{slug, hash, alt}], the newest ready cover per article.
create or replace function public.published_article_covers()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('slug', x.slug, 'hash', x.hash, 'alt', x.alt) order by x.slug), '[]'::jsonb)
    into result
    from (
      select distinct on (a.id) a.live_slug as slug, left(c.content_hash, 16) as hash, c.alt
        from editorial.articles a
        join seo.article_covers c on c.article_id = a.automation_article_id and c.status = 'ready'
       where a.status = 'published' and a.live_slug is not null
       order by a.id, c.created_at desc, c.id desc
    ) x;
  return result;
end;
$$;

-- One cover file of a published article: {contentType, data (base64)}, or NULL.
-- p_variant: '' (1600 × 900), '-1200', '-800', '-og', '-4x3' or '-1x1'.
create or replace function public.published_article_cover_file(p_hash text, p_variant text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if p_hash !~ '^[0-9a-f]{16}$' then
    return null;
  end if;
  select jsonb_build_object('contentType', f.content_type, 'data', encode(f.bytes, 'base64'))
    into result
    from seo.article_covers c
    join seo.article_cover_files f on f.cover_id = c.id and f.variant = p_variant
   where left(c.content_hash, 16) = p_hash
     and c.status = 'ready'
     and exists (select 1 from editorial.articles a
                  where a.automation_article_id = c.article_id and a.status = 'published')
   limit 1;
  return result;
end;
$$;

do $$
declare
  fn text;
begin
  grant create on schema public to content_reader;
  foreach fn in array array[
    'public.published_article_covers()',
    'public.published_article_cover_file(text, text)'
  ] loop
    execute format('alter function %s owner to content_reader', fn);
    execute format('revoke all on function %s from public', fn);
    execute format('grant execute on function %s to anon, authenticated, service_role', fn);
  end loop;
  revoke create on schema public from content_reader;
end
$$;
