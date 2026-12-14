-- The audit route now saves a submission the moment it arrives (outcome 'started') and fills in
-- the result afterwards, so a run cut off part-way still leaves the website on record.
grant update on table public.seo_audit_submissions to service_role;
