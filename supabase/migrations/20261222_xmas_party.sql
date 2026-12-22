-- Christmas party 2026: FIFA and pool knockouts, live tips, fun polls, wall cues.
-- Lives in the shared WAGER project, so every object carries the xmas_ prefix.
-- Reads are public; every write goes through a security definer function that
-- checks either the device token (phones) or the organiser PIN.

create extension if not exists pgcrypto with schema extensions;

create table public.xmas_games (
  game text primary key check (game in ('fifa', 'pool')),
  status text not null default 'signup' check (status in ('signup', 'live', 'done')),
  updated_at timestamptz not null default now()
);
insert into public.xmas_games (game) values ('fifa'), ('pool');

-- A phone. Only the hash of its random token is kept, and nobody can read it.
create table public.xmas_devices (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  created_at timestamptz not null default now()
);

-- game 'tip' is someone who only tips (joined after the draw, or not playing).
create table public.xmas_players (
  id uuid primary key default gen_random_uuid(),
  game text not null check (game in ('fifa', 'pool', 'tip')),
  device_id uuid not null references public.xmas_devices (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 32),
  photo text check (photo is null or char_length(photo) <= 300000),
  created_at timestamptz not null default now(),
  unique (game, device_id)
);
create unique index xmas_players_name on public.xmas_players (game, lower(name)) where game <> 'tip';

create table public.xmas_matches (
  id uuid primary key default gen_random_uuid(),
  game text not null references public.xmas_games (game),
  round int not null,
  slot int not null,
  a_id uuid references public.xmas_players (id) on delete set null,
  b_id uuid references public.xmas_players (id) on delete set null,
  winner_id uuid references public.xmas_players (id) on delete set null,
  score_a int not null default 0,
  score_b int not null default 0,
  status text not null default 'waiting' check (status in ('waiting', 'ready', 'live', 'done')),
  bye boolean not null default false,
  started_at timestamptz,
  finished_at timestamptz,
  unique (game, round, slot)
);

create table public.xmas_votes (
  match_id uuid not null references public.xmas_matches (id) on delete cascade,
  device_id uuid not null references public.xmas_devices (id) on delete cascade,
  pick_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (match_id, device_id)
);

create table public.xmas_polls (
  id uuid primary key default gen_random_uuid(),
  game text not null references public.xmas_games (game),
  question text not null,
  options text[] not null,
  created_at timestamptz not null default now(),
  closes_at timestamptz not null
);

create table public.xmas_poll_votes (
  poll_id uuid not null references public.xmas_polls (id) on delete cascade,
  device_id uuid not null references public.xmas_devices (id) on delete cascade,
  option int not null,
  primary key (poll_id, device_id)
);

-- Show moments for the wall, written by the server as the tournament moves.
create table public.xmas_cues (
  id bigint generated always as identity primary key,
  game text not null references public.xmas_games (game),
  kind text not null,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table public.xmas_settings (key text primary key, value text not null);
create table public.xmas_admin_fails (at timestamptz not null default now());

alter table public.xmas_games enable row level security;
alter table public.xmas_devices enable row level security;
alter table public.xmas_players enable row level security;
alter table public.xmas_matches enable row level security;
alter table public.xmas_votes enable row level security;
alter table public.xmas_polls enable row level security;
alter table public.xmas_poll_votes enable row level security;
alter table public.xmas_cues enable row level security;
alter table public.xmas_settings enable row level security;
alter table public.xmas_admin_fails enable row level security;

create policy xmas_games_read on public.xmas_games for select to anon, authenticated using (true);
create policy xmas_players_read on public.xmas_players for select to anon, authenticated using (true);
create policy xmas_matches_read on public.xmas_matches for select to anon, authenticated using (true);
create policy xmas_votes_read on public.xmas_votes for select to anon, authenticated using (true);
create policy xmas_polls_read on public.xmas_polls for select to anon, authenticated using (true);
create policy xmas_poll_votes_read on public.xmas_poll_votes for select to anon, authenticated using (true);
create policy xmas_cues_read on public.xmas_cues for select to anon, authenticated using (true);

alter publication supabase_realtime add table
  public.xmas_games, public.xmas_players, public.xmas_matches, public.xmas_votes,
  public.xmas_polls, public.xmas_poll_votes, public.xmas_cues;

-- ===== Internal helpers =====

create function public.xmas_device(p_token text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_hash text; v_id uuid;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 128 then
    raise exception 'bad_token';
  end if;
  v_hash := encode(digest(p_token, 'sha256'), 'hex');
  insert into xmas_devices (token_hash) values (v_hash) on conflict (token_hash) do nothing;
  select id into v_id from xmas_devices where token_hash = v_hash;
  return v_id;
end $$;

-- Moves a finished match's winner into the next round, or crowns the champion.
create function public.xmas_advance(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m xmas_matches; v_rounds int; v_next uuid;
begin
  select * into m from xmas_matches where id = p_match;
  select max(round) into v_rounds from xmas_matches where game = m.game;
  if m.round = v_rounds then
    update xmas_games set status = 'done', updated_at = now() where game = m.game;
    insert into xmas_cues (game, kind, payload)
      values (m.game, 'champion', jsonb_build_object('player', m.winner_id));
    return;
  end if;
  select id into v_next from xmas_matches where game = m.game and round = m.round + 1 and slot = m.slot / 2;
  if m.slot % 2 = 0 then
    update xmas_matches set a_id = m.winner_id where id = v_next;
  else
    update xmas_matches set b_id = m.winner_id where id = v_next;
  end if;
  update xmas_matches set status = 'ready'
    where id = v_next and a_id is not null and b_id is not null and status = 'waiting';
end $$;

-- Opens a fun poll. Without p_force it fires only sometimes, and never more
-- often than every four minutes per game.
create function public.xmas_new_poll(p_game text, p_force boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare m xmas_matches; a text; b text; t jsonb; v_list jsonb[]; v_id uuid;
begin
  if exists (select 1 from xmas_polls where game = p_game and closes_at > now()) then return null; end if;
  if not p_force then
    if (select status from xmas_games where game = p_game) <> 'live' then return null; end if;
    if exists (select 1 from xmas_polls where game = p_game and created_at > now() - interval '4 minutes') then return null; end if;
    if random() > 0.5 then return null; end if;
  end if;
  select * into m from xmas_matches where game = p_game and status = 'live' order by started_at desc limit 1;
  if m.id is null then
    select * into m from xmas_matches where game = p_game and status = 'ready' order by round, slot limit 1;
  end if;
  if m.id is not null then
    select name into a from xmas_players where id = m.a_id;
    select name into b from xmas_players where id = m.b_id;
  end if;
  if a is not null and b is not null then
    v_list := array[
      jsonb_build_object('q', 'Ki táncol jobban ma este?', 'o', jsonb_build_array(a, b)),
      jsonb_build_object('q', 'Ki eszik ma több burgert?', 'o', jsonb_build_array(a, b)),
      jsonb_build_object('q', 'Ki keres előbb kifogást?', 'o', jsonb_build_array(a, b)),
      jsonb_build_object('q', 'Ki kér visszavágót, ha kikap?', 'o', jsonb_build_array(a, b)),
      jsonb_build_object('q', 'Ki énekel ma karaokét?', 'o', jsonb_build_array(a, b)),
      jsonb_build_object('q', 'Ki a ma esti buli sztárja?', 'o', jsonb_build_array(a, b)),
      jsonb_build_object('q', 'Ki ünnepel hangosabban, ha nyer?', 'o', jsonb_build_array(a, b)),
      jsonb_build_object('q', 'Ki edzett titokban otthon?', 'o', jsonb_build_array(a, b))
    ];
  else
    v_list := array[]::jsonb[];
  end if;
  if p_game = 'fifa' then
    v_list := v_list || array[
      jsonb_build_object('q', 'Hány gól lesz ebben a meccsben?', 'o', jsonb_build_array('2 vagy kevesebb', '3 vagy 4', '5 vagy több')),
      jsonb_build_object('q', 'Lesz büntető?', 'o', jsonb_build_array('Igen', 'Nem')),
      jsonb_build_object('q', 'Mi a jobb a buliban?', 'o', jsonb_build_array('A FIFA', 'A burger', 'A társaság'))
    ];
  else
    v_list := v_list || array[
      jsonb_build_object('q', 'Bemegy a fekete elsőre?', 'o', jsonb_build_array('Igen', 'Nem')),
      jsonb_build_object('q', 'Hány golyó marad az asztalon a végén?', 'o', jsonb_build_array('1 vagy 2', '3 vagy 4', '5 vagy több')),
      jsonb_build_object('q', 'Mi a jobb a buliban?', 'o', jsonb_build_array('A biliárd', 'A burger', 'A társaság'))
    ];
  end if;
  t := v_list[1 + floor(random() * array_length(v_list, 1))::int];
  insert into xmas_polls (game, question, options, closes_at)
    values (p_game, t->>'q', array(select jsonb_array_elements_text(t->'o')), now() + interval '75 seconds')
    returning id into v_id;
  insert into xmas_cues (game, kind, payload) values (p_game, 'poll', jsonb_build_object('poll', v_id));
  return v_id;
end $$;

revoke all on function public.xmas_device(text) from public, anon, authenticated;
revoke all on function public.xmas_advance(uuid) from public, anon, authenticated;
revoke all on function public.xmas_new_poll(text, boolean) from public, anon, authenticated;

-- ===== Phone functions =====

create function public.xmas_whoami(p_token text) returns uuid
language sql security definer set search_path = public as $$ select xmas_device(p_token) $$;

create function public.xmas_join(p_token text, p_game text, p_name text, p_photo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_dev uuid; v_name text := btrim(coalesce(p_name, '')); v_id uuid;
begin
  if p_game not in ('fifa', 'pool', 'tip') then raise exception 'bad_game'; end if;
  if p_game <> 'tip' and (select status from xmas_games where game = p_game) <> 'signup' then
    raise exception 'closed';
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
  insert into xmas_players (game, device_id, name, photo) values (p_game, v_dev, v_name, p_photo)
    on conflict (game, device_id)
    do update set name = excluded.name, photo = coalesce(excluded.photo, xmas_players.photo)
    returning id into v_id;
  return v_id;
end $$;

create function public.xmas_leave(p_token text, p_player uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_dev uuid := xmas_device(p_token);
begin
  delete from xmas_players p
    where p.id = p_player and p.device_id = v_dev
      and (p.game = 'tip' or (select status from xmas_games g where g.game = p.game) = 'signup');
end $$;

create function public.xmas_vote(p_token text, p_match uuid, p_pick uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_dev uuid := xmas_device(p_token); m xmas_matches;
begin
  if not exists (select 1 from xmas_players where device_id = v_dev) then raise exception 'not_joined'; end if;
  select * into m from xmas_matches where id = p_match;
  if m.id is null or m.a_id is null or m.b_id is null then raise exception 'no_match'; end if;
  if not (m.status = 'ready' or (m.status = 'live' and m.started_at > now() - interval '3 minutes')) then
    raise exception 'vote_closed';
  end if;
  if p_pick is null or p_pick not in (m.a_id, m.b_id) then raise exception 'bad_pick'; end if;
  if exists (select 1 from xmas_players where id in (m.a_id, m.b_id) and device_id = v_dev) then
    raise exception 'own_match';
  end if;
  insert into xmas_votes (match_id, device_id, pick_id) values (p_match, v_dev, p_pick)
    on conflict (match_id, device_id) do update set pick_id = excluded.pick_id, created_at = now();
end $$;

create function public.xmas_poll_vote(p_token text, p_poll uuid, p_option int) returns void
language plpgsql security definer set search_path = public as $$
declare v_dev uuid := xmas_device(p_token); p xmas_polls;
begin
  if not exists (select 1 from xmas_players where device_id = v_dev) then raise exception 'not_joined'; end if;
  select * into p from xmas_polls where id = p_poll;
  if p.id is null or p.closes_at <= now() then raise exception 'poll_closed'; end if;
  if p_option is null or p_option < 0 or p_option >= array_length(p.options, 1) then raise exception 'bad_option'; end if;
  insert into xmas_poll_votes (poll_id, device_id, option) values (p_poll, v_dev, p_option)
    on conflict (poll_id, device_id) do update set option = excluded.option;
end $$;

-- Called by the wall every so often; decides by itself whether a poll pops up.
create function public.xmas_maybe_poll(p_game text) returns uuid
language sql security definer set search_path = public as $$
  select case when p_game in ('fifa', 'pool') then xmas_new_poll(p_game, false) end
$$;

-- Tip ranking: right and wrong calls on finished matches, nothing else counts.
create function public.xmas_tipsters()
returns table (device_id uuid, name text, photo text, right_calls int, wrong_calls int)
language sql stable security definer set search_path = public as $$
  select v.device_id,
    (select p.name from xmas_players p where p.device_id = v.device_id order by p.game = 'tip', p.created_at limit 1),
    (select p.photo from xmas_players p where p.device_id = v.device_id and p.photo is not null
       order by p.game = 'tip', p.created_at limit 1),
    (count(*) filter (where v.pick_id = m.winner_id))::int,
    (count(*) filter (where v.pick_id <> m.winner_id))::int
  from xmas_votes v
  join xmas_matches m on m.id = v.match_id
  where m.status = 'done' and not m.bye and m.winner_id is not null
  group by v.device_id
  order by 4 desc, 5 asc, 2
$$;

-- ===== Organiser =====

create function public.xmas_admin(p_pin text, p_action text, p_args jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_hash text; v_game text; v_ids uuid[]; v_n int; v_size int; v_rounds int; v_half int;
  v_byes int; v_k int; v_pos int; v_mid uuid; m xmas_matches; nxt xmas_matches;
  v_loser uuid; v_wv int; v_lv int; v_final boolean; v_pairs jsonb;
begin
  -- Failures are recorded without raising, so the row survives the call.
  if (select count(*) from xmas_admin_fails where at > now() - interval '10 minutes') >= 20 then
    return jsonb_build_object('error', 'locked');
  end if;
  select value into v_hash from xmas_settings where key = 'admin_pin';
  if v_hash is null or p_pin is null or crypt(p_pin, v_hash) <> v_hash then
    insert into xmas_admin_fails default values;
    return jsonb_build_object('error', 'bad_pin');
  end if;

  if p_action = 'ping' then
    return jsonb_build_object('ok', true);

  elsif p_action = 'draw' then
    v_game := p_args->>'game';
    perform 1 from xmas_games where game = v_game for update;
    if (select status from xmas_games where game = v_game) is distinct from 'signup' then
      return jsonb_build_object('error', 'not_signup');
    end if;
    select array_agg(id order by random()) into v_ids from xmas_players where game = v_game;
    v_n := coalesce(array_length(v_ids, 1), 0);
    if v_n < 2 then return jsonb_build_object('error', 'too_few'); end if;
    v_size := 2;
    while v_size < v_n loop v_size := v_size * 2; end loop;
    v_rounds := 0;
    while power(2, v_rounds) < v_size loop v_rounds := v_rounds + 1; end loop;
    delete from xmas_matches where game = v_game;
    for r in 1..v_rounds loop
      for s in 0..(v_size / power(2, r)::int) - 1 loop
        insert into xmas_matches (game, round, slot) values (v_game, r, s);
      end loop;
    end loop;
    v_half := v_size / 2;
    v_byes := v_size - v_n;
    v_k := 1;
    -- Byes go to even slots first, so two byes rarely meet in round two.
    for s in 0..v_half - 1 loop
      v_pos := case when s % 2 = 0 then s / 2 else (v_half + 1) / 2 + s / 2 end;
      select id into v_mid from xmas_matches where game = v_game and round = 1 and slot = s;
      if v_pos < v_byes then
        update xmas_matches set a_id = v_ids[v_k], winner_id = v_ids[v_k], status = 'done', bye = true,
          finished_at = now() where id = v_mid;
        v_k := v_k + 1;
        perform xmas_advance(v_mid);
      else
        update xmas_matches set a_id = v_ids[v_k], b_id = v_ids[v_k + 1], status = 'ready' where id = v_mid;
        v_k := v_k + 2;
      end if;
    end loop;
    update xmas_games set status = 'live', updated_at = now() where game = v_game;
    select jsonb_agg(jsonb_build_object('a', a_id, 'b', b_id) order by slot) into v_pairs
      from xmas_matches where game = v_game and round = 1;
    insert into xmas_cues (game, kind, payload) values (v_game, 'draw', jsonb_build_object('pairs', v_pairs));
    return jsonb_build_object('ok', true);

  elsif p_action in ('start', 'callup', 'score', 'finish', 'reopen') then
    select * into m from xmas_matches where id = (p_args->>'match')::uuid for update;
    if m.id is null then return jsonb_build_object('error', 'no_match'); end if;

    if p_action = 'start' then
      if m.status <> 'ready' then return jsonb_build_object('error', 'not_ready'); end if;
      if exists (select 1 from xmas_matches where game = m.game and status = 'live') then
        return jsonb_build_object('error', 'busy');
      end if;
      update xmas_matches set status = 'live', started_at = now(), score_a = 0, score_b = 0 where id = m.id;
      insert into xmas_cues (game, kind, payload)
        values (m.game, 'versus', jsonb_build_object('match', m.id, 'a', m.a_id, 'b', m.b_id));

    elsif p_action = 'callup' then
      if m.status not in ('ready', 'live') then return jsonb_build_object('error', 'not_ready'); end if;
      insert into xmas_cues (game, kind, payload)
        values (m.game, 'callup', jsonb_build_object('match', m.id, 'a', m.a_id, 'b', m.b_id));

    elsif p_action = 'score' then
      if m.status <> 'live' then return jsonb_build_object('error', 'not_live'); end if;
      if (p_args->>'side') = 'a' then
        update xmas_matches set score_a = greatest(0, score_a + (p_args->>'delta')::int) where id = m.id returning * into m;
      else
        update xmas_matches set score_b = greatest(0, score_b + (p_args->>'delta')::int) where id = m.id returning * into m;
      end if;
      if (p_args->>'delta')::int > 0 then
        insert into xmas_cues (game, kind, payload) values (m.game, 'goal', jsonb_build_object(
          'match', m.id,
          'scorer', case when p_args->>'side' = 'a' then m.a_id else m.b_id end,
          'other', case when p_args->>'side' = 'a' then m.b_id else m.a_id end,
          'score_a', m.score_a, 'score_b', m.score_b));
      end if;

    elsif p_action = 'finish' then
      if m.status not in ('live', 'ready') then return jsonb_build_object('error', 'not_live'); end if;
      if (p_args->>'winner')::uuid not in (m.a_id, m.b_id) then return jsonb_build_object('error', 'bad_winner'); end if;
      v_loser := case when (p_args->>'winner')::uuid = m.a_id then m.b_id else m.a_id end;
      update xmas_matches set status = 'done', winner_id = (p_args->>'winner')::uuid, finished_at = now(),
        started_at = coalesce(started_at, now()) where id = m.id returning * into m;
      select count(*) filter (where pick_id = m.winner_id), count(*) filter (where pick_id = v_loser)
        into v_wv, v_lv from xmas_votes where match_id = m.id;
      v_final := m.round = (select max(round) from xmas_matches where game = m.game);
      if v_wv + v_lv >= 3 and v_wv < v_lv then
        insert into xmas_cues (game, kind, payload) values (m.game, 'upset',
          jsonb_build_object('match', m.id, 'winner', m.winner_id, 'loser', v_loser, 'winner_votes', v_wv, 'loser_votes', v_lv));
      end if;
      if not v_final then
        insert into xmas_cues (game, kind, payload) values (m.game, 'knockout',
          jsonb_build_object('match', m.id, 'player', v_loser, 'winner', m.winner_id));
      end if;
      perform xmas_advance(m.id);

    elsif p_action = 'reopen' then
      if m.status <> 'done' or m.bye then return jsonb_build_object('error', 'not_done'); end if;
      select * into nxt from xmas_matches where game = m.game and round = m.round + 1 and slot = m.slot / 2;
      if nxt.id is not null then
        if nxt.status in ('live', 'done') then return jsonb_build_object('error', 'next_started'); end if;
        if m.slot % 2 = 0 then
          update xmas_matches set a_id = null, status = 'waiting' where id = nxt.id;
        else
          update xmas_matches set b_id = null, status = 'waiting' where id = nxt.id;
        end if;
      end if;
      update xmas_matches set status = 'live', winner_id = null, finished_at = null where id = m.id;
      update xmas_games set status = 'live', updated_at = now() where game = m.game;
    end if;
    return jsonb_build_object('ok', true);

  elsif p_action = 'poll' then
    v_game := p_args->>'game';
    if v_game not in ('fifa', 'pool') then return jsonb_build_object('error', 'bad_game'); end if;
    if xmas_new_poll(v_game, true) is null then return jsonb_build_object('error', 'poll_open'); end if;
    return jsonb_build_object('ok', true);

  elsif p_action = 'kick' then
    delete from xmas_players p where p.id = (p_args->>'player')::uuid
      and (p.game = 'tip' or (select status from xmas_games g where g.game = p.game) = 'signup');
    return jsonb_build_object('ok', true);

  elsif p_action = 'reset' then
    v_game := p_args->>'game';
    delete from xmas_matches where game = v_game;
    delete from xmas_polls where game = v_game;
    delete from xmas_cues where game = v_game;
    update xmas_games set status = 'signup', updated_at = now() where game = v_game;
    return jsonb_build_object('ok', true);
  end if;

  return jsonb_build_object('error', 'bad_action');
end $$;

revoke all on function public.xmas_whoami(text) from public;
revoke all on function public.xmas_join(text, text, text, text) from public;
revoke all on function public.xmas_leave(text, uuid) from public;
revoke all on function public.xmas_vote(text, uuid, uuid) from public;
revoke all on function public.xmas_poll_vote(text, uuid, int) from public;
revoke all on function public.xmas_maybe_poll(text) from public;
revoke all on function public.xmas_tipsters() from public;
revoke all on function public.xmas_admin(text, text, jsonb) from public;
grant execute on function public.xmas_whoami(text) to anon, authenticated;
grant execute on function public.xmas_join(text, text, text, text) to anon, authenticated;
grant execute on function public.xmas_leave(text, uuid) to anon, authenticated;
grant execute on function public.xmas_vote(text, uuid, uuid) to anon, authenticated;
grant execute on function public.xmas_poll_vote(text, uuid, int) to anon, authenticated;
grant execute on function public.xmas_maybe_poll(text) to anon, authenticated;
grant execute on function public.xmas_tipsters() to anon, authenticated;
grant execute on function public.xmas_admin(text, text, jsonb) to anon, authenticated;

-- This project does not grant table access to anon by default.
grant select on public.xmas_games, public.xmas_players, public.xmas_matches, public.xmas_votes,
  public.xmas_polls, public.xmas_poll_votes, public.xmas_cues to anon, authenticated;
