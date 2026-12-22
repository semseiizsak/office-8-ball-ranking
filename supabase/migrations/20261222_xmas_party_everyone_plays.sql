-- Everyone plays: each round pairs up everyone still in. An odd round gives
-- one bye, to someone who has not had one yet. The next round is created
-- once every match of the current one is finished.

create or replace function public.xmas_advance(p_match uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  m xmas_matches; v_left int; v_winners uuid[]; v_n int; v_bye uuid; v_slot int; v_i int;
begin
  select * into m from xmas_matches where id = p_match;
  select count(*) into v_left from xmas_matches where game = m.game and round = m.round and status <> 'done';
  if v_left > 0 then return; end if;
  -- the round is finished; never build the next one twice
  if exists (select 1 from xmas_matches where game = m.game and round = m.round + 1) then return; end if;

  select array_agg(winner_id order by slot) into v_winners from xmas_matches where game = m.game and round = m.round;
  v_n := coalesce(array_length(v_winners, 1), 0);
  if v_n <= 1 then
    update xmas_games set status = 'done', updated_at = now() where game = m.game;
    insert into xmas_cues (game, kind, payload) values (m.game, 'champion', jsonb_build_object('player', v_winners[1]));
    return;
  end if;

  v_slot := 0;
  if v_n % 2 = 1 then
    -- the bye goes to the last winner in order who has not had one yet
    select w into v_bye from unnest(v_winners) with ordinality as t(w, o)
      where not exists (select 1 from xmas_matches b where b.game = m.game and b.bye and b.a_id = t.w)
      order by o desc limit 1;
    if v_bye is null then v_bye := v_winners[v_n]; end if;
    insert into xmas_matches (game, round, slot, a_id, winner_id, status, bye, finished_at)
      values (m.game, m.round + 1, 0, v_bye, v_bye, 'done', true, now());
    v_winners := array_remove(v_winners, v_bye);
    v_slot := 1;
  end if;
  v_i := 1;
  while v_i < coalesce(array_length(v_winners, 1), 0) loop
    insert into xmas_matches (game, round, slot, a_id, b_id, status)
      values (m.game, m.round + 1, v_slot, v_winners[v_i], v_winners[v_i + 1], 'ready');
    v_slot := v_slot + 1;
    v_i := v_i + 2;
  end loop;
end $$;
revoke all on function public.xmas_advance(uuid) from public, anon, authenticated;

create or replace function public.xmas_admin(p_pin text, p_action text, p_args jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_hash text; v_game text; v_ids uuid[]; v_n int; v_k int; v_slot int; v_mid uuid;
  m xmas_matches; v_loser uuid; v_wv int; v_lv int; v_final boolean; v_pairs jsonb;
begin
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
    delete from xmas_matches where game = v_game;
    v_slot := 0;
    v_k := 1;
    if v_n % 2 = 1 then
      insert into xmas_matches (game, round, slot, a_id, winner_id, status, bye, finished_at)
        values (v_game, 1, 0, v_ids[1], v_ids[1], 'done', true, now());
      v_slot := 1;
      v_k := 2;
    end if;
    while v_k < v_n loop
      insert into xmas_matches (game, round, slot, a_id, b_id, status)
        values (v_game, 1, v_slot, v_ids[v_k], v_ids[v_k + 1], 'ready');
      v_slot := v_slot + 1;
      v_k := v_k + 2;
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
      -- the final is the only match of a round with no bye in it
      v_final := (select count(*) from xmas_matches where game = m.game and round = m.round) = 1;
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
      if exists (select 1 from xmas_matches where game = m.game and round > m.round and not bye and status in ('live', 'done')) then
        return jsonb_build_object('error', 'next_started');
      end if;
      delete from xmas_matches where game = m.game and round > m.round;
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
