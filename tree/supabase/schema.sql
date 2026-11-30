-- Family tree (tree.albushra.app) — Supabase project "fazat-dam", tables prefixed tree_.
-- Everyone can READ (the tree is shared with the family by link).
-- Nobody can write to the tables directly: every change goes through a
-- SECURITY DEFINER function that checks the editing PIN (bcrypt hash in
-- tree_secrets, which no client role can read). 10 wrong PINs lock editing
-- for 10 minutes.
-- The PIN is set once with:
--   insert into public.tree_secrets(id, pin_hash) values (1, extensions.crypt('<PIN>', extensions.gen_salt('bf')))
--   on conflict (id) do update set pin_hash = excluded.pin_hash;

create table if not exists public.tree_people (
  id text primary key check (id ~ '^[a-z0-9-]{1,48}$'),
  data jsonb not null default '{}'::jsonb check (pg_column_size(data) < 20000),
  photo text check (photo is null or (photo like 'data:image/%' and length(photo) < 400000)),
  sort int not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.tree_photos (
  id uuid primary key default gen_random_uuid(),
  person_id text not null references public.tree_people(id) on delete cascade,
  img text not null check (img like 'data:image/%' and length(img) < 1500000),
  caption text not null default '' check (length(caption) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists tree_photos_person_idx on public.tree_photos(person_id, created_at);

create table if not exists public.tree_secrets (
  id int primary key default 1 check (id = 1),
  pin_hash text not null,
  fails int not null default 0,
  locked_until timestamptz
);

alter table public.tree_people enable row level security;
alter table public.tree_photos enable row level security;
alter table public.tree_secrets enable row level security;

drop policy if exists tree_people_read on public.tree_people;
create policy tree_people_read on public.tree_people for select to anon, authenticated using (true);
drop policy if exists tree_photos_read on public.tree_photos;
create policy tree_photos_read on public.tree_photos for select to anon, authenticated using (true);
-- tree_secrets: no policies at all (invisible to clients).

revoke insert, update, delete, truncate on public.tree_people, public.tree_photos from anon, authenticated;
revoke all on public.tree_secrets from anon, authenticated;

-- PIN check. Returns false instead of raising so the failure counter is kept.
create or replace function public.tree_pin_ok(p_pin text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare s public.tree_secrets;
begin
  select * into s from public.tree_secrets where id = 1 for update;
  if not found then return false; end if;
  if s.locked_until is not null and s.locked_until > now() then return false; end if;
  if p_pin is not null and length(p_pin) between 4 and 32 and extensions.crypt(p_pin, s.pin_hash) = s.pin_hash then
    update public.tree_secrets set fails = 0, locked_until = null where id = 1;
    return true;
  end if;
  update public.tree_secrets
     set fails = case when s.fails + 1 >= 10 then 0 else s.fails + 1 end,
         locked_until = case when s.fails + 1 >= 10 then now() + interval '10 minutes' else null end
   where id = 1;
  return false;
end $$;
revoke all on function public.tree_pin_ok(text) from public, anon, authenticated;

create or replace function public.tree_denied() returns jsonb language sql immutable as $$
  select jsonb_build_object('ok', false, 'error', 'pin')
$$;

create or replace function public.tree_check_pin(p_pin text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.tree_pin_ok(p_pin) then return public.tree_denied(); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.tree_save_person(p_pin text, p_id text, p_data jsonb, p_sort int default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.tree_pin_ok(p_pin) then return public.tree_denied(); end if;
  insert into public.tree_people(id, data, sort, updated_at)
  values (p_id, p_data, coalesce(p_sort, (select coalesce(max(sort), 0) + 1 from public.tree_people)), now())
  on conflict (id) do update set data = excluded.data, sort = coalesce(p_sort, public.tree_people.sort), updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.tree_set_photo(p_pin text, p_id text, p_photo text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.tree_pin_ok(p_pin) then return public.tree_denied(); end if;
  update public.tree_people set photo = p_photo, updated_at = now() where id = p_id;
  return jsonb_build_object('ok', found);
end $$;

create or replace function public.tree_delete_person(p_pin text, p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.tree_pin_ok(p_pin) then return public.tree_denied(); end if;
  delete from public.tree_people where id = p_id;
  return jsonb_build_object('ok', found);
end $$;

create or replace function public.tree_add_photo(p_pin text, p_person text, p_img text, p_caption text default '')
returns jsonb language plpgsql security definer set search_path = public as $$
declare new_id uuid;
begin
  if not public.tree_pin_ok(p_pin) then return public.tree_denied(); end if;
  insert into public.tree_photos(person_id, img, caption) values (p_person, p_img, coalesce(p_caption, ''))
  returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id);
end $$;

create or replace function public.tree_update_photo(p_pin text, p_photo uuid, p_caption text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.tree_pin_ok(p_pin) then return public.tree_denied(); end if;
  update public.tree_photos set caption = coalesce(p_caption, '') where id = p_photo;
  return jsonb_build_object('ok', found);
end $$;

create or replace function public.tree_delete_photo(p_pin text, p_photo uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.tree_pin_ok(p_pin) then return public.tree_denied(); end if;
  delete from public.tree_photos where id = p_photo;
  return jsonb_build_object('ok', found);
end $$;

create or replace function public.tree_change_pin(p_pin text, p_new text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.tree_pin_ok(p_pin) then return public.tree_denied(); end if;
  if p_new is null or p_new !~ '^[0-9]{4,12}$' then return jsonb_build_object('ok', false, 'error', 'format'); end if;
  update public.tree_secrets set pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf')) where id = 1;
  return jsonb_build_object('ok', true);
end $$;

grant execute on function public.tree_check_pin(text), public.tree_save_person(text, text, jsonb, int),
  public.tree_set_photo(text, text, text), public.tree_delete_person(text, text),
  public.tree_add_photo(text, text, text, text), public.tree_update_photo(text, uuid, text),
  public.tree_delete_photo(text, uuid), public.tree_change_pin(text, text) to anon, authenticated;
