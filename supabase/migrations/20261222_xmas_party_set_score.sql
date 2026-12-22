-- Organiser: write a final score in one go, with no goal moments on the wall.
create function public.xmas_set_score(p_pin text, p_match uuid, p_a int, p_b int) returns jsonb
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
  if p_a is null or p_b is null or p_a < 0 or p_b < 0 or p_a > 99 or p_b > 99 then
    return jsonb_build_object('error', 'bad_score');
  end if;
  update xmas_matches set score_a = p_a, score_b = p_b where id = p_match and status in ('ready', 'live', 'done') and not bye;
  if not found then return jsonb_build_object('error', 'no_match'); end if;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.xmas_set_score(text, uuid, int, int) from public;
grant execute on function public.xmas_set_score(text, uuid, int, int) to anon, authenticated;
