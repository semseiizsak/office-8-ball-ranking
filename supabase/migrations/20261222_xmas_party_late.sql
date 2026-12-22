-- Late sign-ups while a game is running. The newcomer goes into the newest
-- round: they take the bye's empty seat if there is one, else they get the
-- bye themselves (and the next newcomer will play them).
alter table public.xmas_games add column late boolean not null default true;

create function public.xmas_late_entry(p_game text, p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_round int; v_bye xmas_matches; v_slot int;
begin
  select max(round) into v_round from xmas_matches where game = p_game;
  if v_round is null then return; end if;
  select * into v_bye from xmas_matches where game = p_game and round = v_round and bye for update limit 1;
  if v_bye.id is not null then
    update xmas_matches set b_id = p_player, winner_id = null, status = 'ready', bye = false, finished_at = null
      where id = v_bye.id;
  else
    select coalesce(max(slot), -1) + 1 into v_slot from xmas_matches where game = p_game and round = v_round;
    insert into xmas_matches (game, round, slot, a_id, winner_id, status, bye, finished_at)
      values (p_game, v_round, v_slot, p_player, p_player, 'done', true, now());
  end if;
end $$;
revoke all on function public.xmas_late_entry(text, uuid) from public, anon, authenticated;

create or replace function public.xmas_join(p_token text, p_game text, p_name text, p_photo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_dev uuid; v_name text := btrim(coalesce(p_name, '')); v_id uuid; g xmas_games; v_new boolean;
begin
  if p_game not in ('fifa', 'pool', 'tip') then raise exception 'bad_game'; end if;
  if p_game <> 'tip' then
    select * into g from xmas_games where game = p_game for update;
    if not (g.status = 'signup' or (g.status = 'live' and g.late)) then raise exception 'closed'; end if;
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 32 then raise exception 'bad_name'; end if;
  if p_photo is not null and (char_length(p_photo) > 300000 or p_photo not like 'data:image/%') then
    raise exception 'bad_photo';
  end if;
  v_dev := xmas_device(p_token);
  if p_game <> 'tip' and exists (
    select 1 from xmas_players where game = p_game and lower(name) = lower(v_name) and device_id <> v_dev
  ) then
    raise exception 'name_taken';
  end if;
  v_new := not exists (select 1 from xmas_players where game = p_game and device_id = v_dev);
  insert into xmas_players (game, device_id, name, photo) values (p_game, v_dev, v_name, p_photo)
    on conflict (game, device_id)
    do update set name = excluded.name, photo = coalesce(excluded.photo, xmas_players.photo)
    returning id into v_id;
  if v_new and p_game <> 'tip' and g.status = 'live' then perform xmas_late_entry(p_game, v_id); end if;
  return v_id;
end $$;

create function public.xmas_set_late(p_pin text, p_game text, p_open boolean) returns jsonb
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
  update xmas_games set late = p_open, updated_at = now() where game = p_game;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.xmas_set_late(text, text, boolean) from public;
grant execute on function public.xmas_set_late(text, text, boolean) to anon, authenticated;
