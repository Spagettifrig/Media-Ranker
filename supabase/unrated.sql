-- ===================================================================
-- Game Ranker - unrated and "play next" titles on every device
--
-- Run this once in the Supabase SQL editor. It is idempotent: running it
-- again is safe and will not drop data. It needs none of the other files.
--
-- Why not the reviews table: a review is something other people may read.
-- Friends' profiles, community scores and the awards all query it, and app
-- versions from before this file would show a review with no score as a 50.
-- A backlog is nobody else's business, so it gets a table only its owner can
-- see, and nothing that reads reviews has to know it exists.
--
-- A removed title leaves an emptied row with `deleted_at` set, so the other
-- devices learn it was removed instead of putting it back.
-- ===================================================================
create table if not exists public.unrated_items (
  user_id     uuid        not null references auth.users (id) on delete cascade,
  id          text        not null,
  library_key text        not null,
  item        jsonb       not null default '{}',
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  primary key (user_id, id),
  constraint unrated_items_size check (octet_length(item::text) <= 200000)
);

alter table public.unrated_items enable row level security;

drop policy if exists "own unrated items only" on public.unrated_items;
create policy "own unrated items only"
  on public.unrated_items for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.unrated_items from anon;
grant select, insert, update, delete on public.unrated_items to authenticated;
