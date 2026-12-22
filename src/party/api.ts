import { createClient, RealtimeChannel } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';

/**
 * Christmas party data, on the Supabase WAGER project (tables `xmas_*`).
 * Everyone reads everything; writes go through RPCs that check the phone's
 * token or the organiser PIN (see supabase/migrations/20261222_xmas_party.sql).
 * The publishable key is meant to ship in the browser.
 */
const SUPABASE_URL = import.meta.env.VITE_XMAS_SUPABASE_URL || 'https://zlpjnhyzbkeexlczsqht.supabase.co';
const SUPABASE_KEY = import.meta.env.VITE_XMAS_SUPABASE_KEY || 'sb_publishable_vm2jFWeBwq2h8EoMkAip0Q_jC_avEt_';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  realtime: { params: { eventsPerSecond: 20 } },
});

export type Game = 'fifa' | 'pool';
export const GAMES: Game[] = ['fifa', 'pool'];
export type GameStatus = 'signup' | 'live' | 'done';
export type MatchStatus = 'waiting' | 'ready' | 'live' | 'done';

export interface XPlayer {
  id: string;
  game: Game | 'tip';
  device_id: string;
  name: string;
  photo: string | null;
  created_at: string;
}
export interface XMatch {
  id: string;
  game: Game;
  round: number;
  slot: number;
  a_id: string | null;
  b_id: string | null;
  winner_id: string | null;
  score_a: number;
  score_b: number;
  status: MatchStatus;
  bye: boolean;
  started_at: string | null;
  finished_at: string | null;
}
export interface XVote {
  match_id: string;
  device_id: string;
  pick_id: string;
  created_at: string;
}
export interface XPoll {
  id: string;
  game: Game;
  question: string;
  options: string[];
  created_at: string;
  closes_at: string;
}
export interface XPollVote {
  poll_id: string;
  device_id: string;
  option: number;
}
export type CueKind = 'draw' | 'versus' | 'callup' | 'goal' | 'upset' | 'knockout' | 'champion' | 'poll' | 'tipsters';
export interface XCue {
  id: number;
  game: Game;
  kind: CueKind;
  payload: Record<string, unknown>;
  created_at: string;
}
export interface Tipster {
  device_id: string;
  name: string | null;
  photo: string | null;
  right_calls: number;
  wrong_calls: number;
}

export const GAME_INFO: Record<Game, { title: string; short: string; emoji: string; station: string; pitch: string }> = {
  fifa: { title: 'FIFA bajnokság', short: 'FIFA', emoji: '🎮', station: 'konzol', pitch: 'EA Sports FC 25, egyenes kieséses' },
  pool: { title: 'Biliárdbajnokság', short: 'Biliárd', emoji: '🎱', station: 'asztal', pitch: '8-ball, egyenes kieséses' },
};

export const PARTY_STARTS_AT = Date.parse('2026-12-22T17:00:00+01:00');

/* ---------------------------------------------------------------- */
/* This phone                                                        */
/* ---------------------------------------------------------------- */

const TOKEN_KEY = 'xmas_token';

/** A random secret for this phone. Only its hash is stored on the server. */
export function deviceToken(): string {
  try {
    const saved = localStorage.getItem(TOKEN_KEY);
    if (saved && saved.length >= 32) return saved;
  } catch {
    /* private mode: a fresh token per visit is the best we can do */
  }
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore */
  }
  return token;
}

const ERRORS: Record<string, string> = {
  bad_name: 'Írd be a neved.',
  name_taken: 'Ez a név már foglalt ebben a bajnokságban. Írj mellé valamit.',
  closed: 'Ebben a bajnokságban már megvolt a sorsolás. Szurkolóként még beszállhatsz.',
  bad_photo: 'A kép nem sikerült. Próbáld újra.',
  vote_closed: 'Erre a meccsre már nem lehet tippelni.',
  own_match: 'A saját meccsedre nem tippelhetsz.',
  not_joined: 'Előbb jelentkezz.',
  poll_closed: 'Ez a szavazás már lezárult.',
  bad_pin: 'Hibás PIN.',
  locked: 'Túl sok hibás próbálkozás. Várj 10 percet.',
  too_few: 'Legalább 2 jelentkező kell a sorsoláshoz.',
  not_signup: 'Itt már megvolt a sorsolás.',
  busy: 'Már fut egy meccs ebben a játékban. Előbb zárd le.',
  not_ready: 'Ez a meccs még nem indítható.',
  not_live: 'Ez a meccs most nem fut.',
  next_started: 'A következő meccs már elindult, ezt nem lehet visszanyitni.',
  poll_open: 'Már fut egy szavazás.',
  no_player: 'Ez a profil már nincs meg.',
  bad_score: 'Adj meg két számot 0 és 99 között.',
};

export function errorText(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error);
  const key = Object.keys(ERRORS).find((k) => raw.includes(k));
  if (key) return ERRORS[key];
  if (/fetch|network|Failed/i.test(raw)) return 'Nincs kapcsolat. Próbáld újra.';
  return 'Valami nem sikerült. Próbáld újra.';
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const whoami = () => rpc<string>('xmas_whoami', { p_token: deviceToken() });
export const joinGame = (game: Game | 'tip', name: string, photo: string | null) =>
  rpc<string>('xmas_join', { p_token: deviceToken(), p_game: game, p_name: name, p_photo: photo });
export const leaveGame = (playerId: string) => rpc<void>('xmas_leave', { p_token: deviceToken(), p_player: playerId });
export const vote = (matchId: string, pickId: string) =>
  rpc<void>('xmas_vote', { p_token: deviceToken(), p_match: matchId, p_pick: pickId });
export const pollVote = (pollId: string, option: number) =>
  rpc<void>('xmas_poll_vote', { p_token: deviceToken(), p_poll: pollId, p_option: option });
export const maybePoll = (game: Game) => rpc<string | null>('xmas_maybe_poll', { p_game: game });
/** Links this phone to an existing profile, e.g. after switching phones. Returns that profile's device. */
export const claimProfile = (playerId: string) => rpc<string>('xmas_claim', { p_token: deviceToken(), p_player: playerId });
/** Final score in one go, no goal moments on the wall. */
export async function setScore(pin: string, matchId: string, a: number, b: number): Promise<void> {
  const result = await rpc<{ ok?: boolean; error?: string }>('xmas_set_score', { p_pin: pin, p_match: matchId, p_a: a, p_b: b });
  if (result?.error) throw new Error(result.error);
}
export async function setLate(pin: string, game: Game, open: boolean): Promise<void> {
  const result = await rpc<{ ok?: boolean; error?: string }>('xmas_set_late', { p_pin: pin, p_game: game, p_open: open });
  if (result?.error) throw new Error(result.error);
}
/** Can someone still sign up for this game right now? */
export const canJoin = (data: PartyData, game: Game) => data.games[game] === 'signup' || (data.games[game] === 'live' && data.late[game]);
export async function showTipsters(pin: string): Promise<void> {
  const result = await rpc<{ ok?: boolean; error?: string }>('xmas_show_tipsters', { p_pin: pin });
  if (result?.error) throw new Error(result.error);
}

export type AdminAction = 'ping' | 'draw' | 'start' | 'callup' | 'score' | 'finish' | 'reopen' | 'poll' | 'kick' | 'reset';
export async function admin(pin: string, action: AdminAction, args: Record<string, unknown> = {}): Promise<void> {
  const result = await rpc<{ ok?: boolean; error?: string }>('xmas_admin', { p_pin: pin, p_action: action, p_args: args });
  if (result?.error) throw new Error(result.error);
}

/* ---------------------------------------------------------------- */
/* Live data                                                         */
/* ---------------------------------------------------------------- */

export interface PartyData {
  ready: boolean;
  online: boolean;
  games: Record<Game, GameStatus>;
  /** Late sign-up allowed while the game runs. */
  late: Record<Game, boolean>;
  players: XPlayer[];
  matches: XMatch[];
  votes: XVote[];
  polls: XPoll[];
  pollVotes: XPollVote[];
  tipsters: Tipster[];
}

const EMPTY: PartyData = {
  ready: false,
  online: true,
  games: { fifa: 'signup', pool: 'signup' },
  late: { fifa: true, pool: true },
  players: [],
  matches: [],
  votes: [],
  polls: [],
  pollVotes: [],
  tipsters: [],
};

type TableKey = 'players' | 'matches' | 'votes' | 'polls' | 'pollVotes';
const TABLES: Record<TableKey, { table: string; key: (row: Record<string, unknown>) => string; order?: string }> = {
  players: { table: 'xmas_players', key: (r) => String(r.id), order: 'created_at' },
  matches: { table: 'xmas_matches', key: (r) => String(r.id) },
  votes: { table: 'xmas_votes', key: (r) => `${r.match_id}:${r.device_id}` },
  polls: { table: 'xmas_polls', key: (r) => String(r.id), order: 'created_at' },
  pollVotes: { table: 'xmas_poll_votes', key: (r) => `${r.poll_id}:${r.device_id}` },
};

async function loadAll(): Promise<Omit<PartyData, 'ready' | 'online'>> {
  const [games, players, matches, votes, polls, pollVotes, tipsters] = await Promise.all([
    supabase.from('xmas_games').select('*'),
    supabase.from('xmas_players').select('*').order('created_at'),
    supabase.from('xmas_matches').select('*'),
    supabase.from('xmas_votes').select('*'),
    supabase.from('xmas_polls').select('*').order('created_at'),
    supabase.from('xmas_poll_votes').select('*'),
    supabase.rpc('xmas_tipsters'),
  ]);
  const failed = [games, players, matches, votes, polls, pollVotes, tipsters].find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);
  const status = { fifa: 'signup', pool: 'signup' } as Record<Game, GameStatus>;
  const late = { fifa: true, pool: true } as Record<Game, boolean>;
  for (const row of games.data ?? []) {
    status[row.game as Game] = row.status as GameStatus;
    late[row.game as Game] = row.late !== false;
  }
  return {
    games: status,
    late,
    players: (players.data ?? []) as XPlayer[],
    matches: (matches.data ?? []) as XMatch[],
    votes: (votes.data ?? []) as XVote[],
    polls: (polls.data ?? []) as XPoll[],
    pollVotes: (pollVotes.data ?? []) as XPollVote[],
    tipsters: (tipsters.data ?? []) as Tipster[],
  };
}

/**
 * Everything, kept live. Row changes are patched in from realtime; a full
 * reload runs on every (re)connect so nothing missed while offline sticks.
 */
export function usePartyData(): PartyData {
  const [data, setData] = useState<PartyData>(EMPTY);
  const tipTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    const reload = () =>
      loadAll()
        .then((fresh) => alive && setData({ ...fresh, ready: true, online: true }))
        .catch(() => alive && setData((d) => ({ ...d, online: false })));

    const refreshTipsters = () => {
      window.clearTimeout(tipTimer.current);
      tipTimer.current = window.setTimeout(() => {
        void supabase.rpc('xmas_tipsters').then(({ data: rows, error }) => {
          if (alive && !error) setData((d) => ({ ...d, tipsters: (rows ?? []) as Tipster[] }));
        });
      }, 400);
    };

    let channel: RealtimeChannel = supabase.channel('xmas-data');
    channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'xmas_games' }, (change) => {
      const row = change.new as { game?: Game; status?: GameStatus; late?: boolean };
      if (row?.game && row.status)
        setData((d) => ({
          ...d,
          games: { ...d.games, [row.game as Game]: row.status as GameStatus },
          late: { ...d.late, [row.game as Game]: row.late !== false },
        }));
    });
    (Object.keys(TABLES) as TableKey[]).forEach((key) => {
      const spec = TABLES[key];
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: spec.table }, (change) => {
        setData((d) => {
          const list = d[key] as unknown as Record<string, unknown>[];
          const next = list.filter((row) => {
            const gone = change.eventType === 'DELETE' ? change.old : change.new;
            return spec.key(row) !== spec.key(gone as Record<string, unknown>);
          });
          if (change.eventType !== 'DELETE') next.push(change.new as Record<string, unknown>);
          if (spec.order) next.sort((a, b) => String(a[spec.order!]).localeCompare(String(b[spec.order!])));
          return { ...d, [key]: next };
        });
        if (key === 'matches' || key === 'votes') refreshTipsters();
      });
    });
    channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') void reload();
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        if (alive) setData((d) => ({ ...d, online: false }));
      }
    });
    void reload();

    // A slow safety net in case a change slipped past realtime.
    const net = window.setInterval(() => void reload(), 60_000);
    const onVisible = () => document.visibilityState === 'visible' && void reload();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(net);
      window.clearTimeout(tipTimer.current);
      document.removeEventListener('visibilitychange', onVisible);
      void supabase.removeChannel(channel);
    };
  }, []);

  return data;
}

/** New show cues as the server writes them (the wall plays these). */
export function useCues(onCue: (cue: XCue) => void) {
  const handler = useRef(onCue);
  handler.current = onCue;
  useEffect(() => {
    const channel = supabase
      .channel('xmas-cues')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'xmas_cues' }, (change) => handler.current(change.new as XCue))
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, []);
}

/* ---------------------------------------------------------------- */
/* Reactions: broadcast only, nothing stored                         */
/* ---------------------------------------------------------------- */

export type ReactionKind = 'like' | 'clap' | 'support' | 'love' | 'idea' | 'fun';
export const REACTIONS: { kind: ReactionKind; icon: string; label: string; emoji: string }[] = [
  { kind: 'like', icon: 'thumbs-up', label: 'Tetszik', emoji: '👍' },
  { kind: 'clap', icon: 'hands-clapping', label: 'Taps', emoji: '👏' },
  { kind: 'love', icon: 'heart', label: 'Szív', emoji: '❤️' },
  { kind: 'fun', icon: 'smiley', label: 'Vicces', emoji: '😂' },
  { kind: 'support', icon: 'fire', label: 'Hajrá', emoji: '🔥' },
  { kind: 'idea', icon: 'lightning', label: 'Wow', emoji: '😱' },
];
export interface Reaction {
  game: Game;
  kind: ReactionKind;
  name: string | null;
}

let reactionChannel: RealtimeChannel | null = null;
const reactionListeners = new Set<(reaction: Reaction) => void>();
function reactions() {
  if (!reactionChannel) {
    reactionChannel = supabase
      .channel('xmas-reactions', { config: { broadcast: { self: true } } })
      .on('broadcast', { event: 'r' }, ({ payload }) => reactionListeners.forEach((fn) => fn(payload as Reaction)));
    reactionChannel.subscribe();
  }
  return reactionChannel;
}

export function sendReaction(reaction: Reaction) {
  void reactions().send({ type: 'broadcast', event: 'r', payload: reaction });
}

export function useReactions(onReaction: (reaction: Reaction) => void) {
  const handler = useRef(onReaction);
  handler.current = onReaction;
  useEffect(() => {
    const listener = (reaction: Reaction) => handler.current(reaction);
    reactionListeners.add(listener);
    reactions();
    return () => void reactionListeners.delete(listener);
  }, []);
}

/* ---------------------------------------------------------------- */
/* Derived helpers                                                   */
/* ---------------------------------------------------------------- */

export const playersOf = (data: PartyData, game: Game) => data.players.filter((p) => p.game === game);
export const matchesOf = (data: PartyData, game: Game) =>
  data.matches.filter((m) => m.game === game).sort((a, b) => a.round - b.round || a.slot - b.slot);
/** How many players started: everyone in round 1, bye included. */
export const fieldOf = (data: PartyData, game: Game) =>
  matchesOf(data, game)
    .filter((m) => m.round === 1)
    .reduce((n, m) => n + (m.a_id ? 1 : 0) + (m.b_id ? 1 : 0), 0);

/** Players still in at the start of each round: everyone plays, an odd round gives one bye. */
export const entrantsPerRound = (field: number) => {
  const list: number[] = [];
  for (let n = field; n > 1; n = Math.ceil(n / 2)) list.push(n);
  return list;
};

/** Rounds the whole tournament will take; later rounds are created as earlier ones finish. */
export const roundsOf = (data: PartyData, game: Game) =>
  Math.max(entrantsPerRound(fieldOf(data, game)).length, ...matchesOf(data, game).map((m) => m.round), 0);

export function roundLabel(round: number, rounds: number): string {
  const left = rounds - round;
  if (left === 0) return 'Döntő';
  if (left === 1) return 'Elődöntő';
  if (left === 2) return 'Negyeddöntő';
  return `${round}. kör`;
}

export const liveMatch = (data: PartyData, game: Game) => matchesOf(data, game).find((m) => m.status === 'live') ?? null;
export const upcomingMatches = (data: PartyData, game: Game) => matchesOf(data, game).filter((m) => m.status === 'ready');
export const finalMatch = (data: PartyData, game: Game) => {
  const rounds = roundsOf(data, game);
  return matchesOf(data, game).find((m) => m.round === rounds && !m.bye) ?? null;
};

export function voteSplit(data: PartyData, match: XMatch) {
  const votes = data.votes.filter((v) => v.match_id === match.id);
  const a = votes.filter((v) => v.pick_id === match.a_id).length;
  const b = votes.filter((v) => v.pick_id === match.b_id).length;
  const total = a + b;
  return { a, b, total, pctA: total ? Math.round((a / total) * 100) : 50 };
}

/** Same rule as the server: open while waiting to start, and 3 minutes into the game. */
export function votingOpen(match: XMatch, now: number): boolean {
  if (!match.a_id || !match.b_id) return false;
  if (match.status === 'ready') return true;
  return match.status === 'live' && !!match.started_at && now - Date.parse(match.started_at) < 3 * 60_000;
}

export const activePoll = (data: PartyData, game: Game, now: number) =>
  [...data.polls].reverse().find((p) => p.game === game && Date.parse(p.closes_at) > now) ?? null;

export function pollSplit(data: PartyData, poll: XPoll) {
  const votes = data.pollVotes.filter((v) => v.poll_id === poll.id);
  const counts = poll.options.map((_, i) => votes.filter((v) => v.option === i).length);
  return { counts, total: votes.length };
}

export const playerById = (data: PartyData, id: string | null | undefined) =>
  (id && data.players.find((p) => p.id === id)) || null;

export const monogram = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';

export function countdownTo(target: number, now: number): string | null {
  const ms = target - now;
  if (ms <= 0) return null;
  const minutes = Math.ceil(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours > 0) return mins > 0 ? `${hours} óra ${mins} perc` : `${hours} óra`;
  return `${mins} perc`;
}

export const phoneUrl = (game?: Game, origin = window.location.origin) =>
  `${origin}/buli${game ? `?game=${game}` : ''}`;

export function useNow(every = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), every);
    return () => window.clearInterval(t);
  }, [every]);
  return now;
}
