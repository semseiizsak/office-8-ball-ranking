-- A second phone can take over an existing profile: its token then points at
-- that profile's device, so tips, ranking and "own match" checks all follow.
create table public.xmas_tokens (
  token_hash text primary key,
  device_id uuid not null references public.xmas_devices (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.xmas_tokens enable row level security;

create or replace function public.xmas_device(p_token text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text; v_id uuid;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 128 then
    raise exception 'bad_token';
  end if;
  v_hash := encode(digest(p_token, 'sha256'), 'hex');
  select device_id into v_id from xmas_tokens where token_hash = v_hash;
  if v_id is not null then return v_id; end if;
  insert into xmas_devices (token_hash) values (v_hash) on conflict (token_hash) do nothing;
  select id into v_id from xmas_devices where token_hash = v_hash;
  return v_id;
end $$;

create function public.xmas_claim(p_token text, p_player uuid) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text; v_target uuid;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 128 then
    raise exception 'bad_token';
  end if;
  select device_id into v_target from xmas_players where id = p_player;
  if v_target is null then raise exception 'no_player'; end if;
  v_hash := encode(digest(p_token, 'sha256'), 'hex');
  insert into xmas_tokens (token_hash, device_id) values (v_hash, v_target)
    on conflict (token_hash) do update set device_id = excluded.device_id;
  return v_target;
end $$;
revoke all on function public.xmas_claim(text, uuid) from public;
grant execute on function public.xmas_claim(text, uuid) to anon, authenticated;

-- Organiser: put the tipster ranking on the wall.
create function public.xmas_show_tipsters(p_pin text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text;
begin
  if (select count(*) from xmas_admin_fails where at > now() - interval '10 minutes') >= 20 then
    return jsonb_build_object('error', 'locked');
  end if;
  select value into v_hash from xmas_settings where key = 'admin_pin';
  if v_hash is null or p_pin is null or crypt(p_pin, v_hash) <> v_hash then
    insert into xmas_admin_fails default values;
    return jsonb_build_object('error', 'bad_pin');
  end if;
  insert into xmas_cues (game, kind, payload) values ('fifa', 'tipsters', '{}');
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.xmas_show_tipsters(text) from public;
grant execute on function public.xmas_show_tipsters(text) to anon, authenticated;
