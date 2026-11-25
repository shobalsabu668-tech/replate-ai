-- =============================================================================
-- REPLATE AI — 0700 Storage
-- Creates the private `listing-images` bucket on Supabase. Objects are written
-- and read only by the application server (after it has authorised the user
-- against food_listings / food_images RLS) and are served through short-lived
-- signed URLs, so no storage.objects policies are granted to end users.
-- On the local embedded database there is no `storage` schema and this
-- migration is a no-op (the local disk storage adapter is used instead).
-- =============================================================================
do $$
begin
  if exists (
    select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets'
  ) then
    execute $sql$
      insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('listing-images', 'listing-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
      on conflict (id) do nothing
    $sql$;
  end if;
end
$$;
