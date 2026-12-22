import { useEffect, useRef, useState } from 'react';
import {
  CueKind,
  Game,
  GameStatus,
  PartyData,
  Reaction,
  REACTIONS,
  supabase,
  Tipster,
  XCue,
  XMatch,
  XPlayer,
  XVote,
} from '../api';

/**
 * A pretend tournament for the wall: `/fal?demo=20` (FIFA field size; pool
 * gets a smaller one). Sign-ups, draw, matches, goals, upsets, knockouts, the
 * tipster screen and the champion all play by themselves, in this tab only.
 * Faces come from the photos of people already signed up; nothing is written.
 */

const NAMES = [
  'Bence', 'Dávid', 'Gergő', 'Máté', 'Kristóf', 'Levente', 'Ádám', 'Zoli', 'Réka', 'Nóra', 'Tamás', 'Kata',
  'Lili', 'Marcell', 'Vivi', 'Gabi', 'Dani', 'Peti', 'Anna', 'Balázs', 'Eszter', 'Robi', 'Zsófi', 'Ricsi',
  'Norbi', 'Dóri', 'Laci', 'Bogi', 'Andris', 'Fanni', 'Tibi', 'Hanna',
];

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
let seq = 0;
const id = (p: string) => `demo-${p}-${++seq}`;

export function useDemoParty(size: number, onCue: (cue: XCue) => void, onReaction: (r: Reaction) => void): PartyData | null {
  const [data, setData] = useState<PartyData | null>(null);
  const cueRef = useRef(onCue);
  cueRef.current = onCue;
  const reactRef = useRef(onReaction);
  reactRef.current = onReaction;

  useEffect(() => {
    if (!size) return;
    let alive = true;
    let cueId = 0;
    const state: PartyData = {
      ready: true,
      online: true,
      games: { fifa: 'signup', pool: 'signup' } as Record<Game, GameStatus>,
      late: { fifa: false, pool: false },
      players: [],
      matches: [],
      votes: [],
      polls: [],
      pollVotes: [],
      tipsters: [],
    };
    const push = () => alive && setData({ ...state, players: [...state.players], matches: [...state.matches], votes: [...state.votes] });
    const cue = (game: Game, kind: CueKind, payload: Record<string, unknown> = {}) =>
      alive && cueRef.current({ id: --cueId, game, kind, payload, created_at: new Date().toISOString() });

    const voters: { device: string; name: string; photo: string | null }[] = [];

    const tipsters = (): Tipster[] => {
      const rows = new Map<string, Tipster>();
      for (const v of state.votes) {
        const m = state.matches.find((x) => x.id === v.match_id);
        if (!m || m.status !== 'done' || !m.winner_id) continue;
        const who = voters.find((x) => x.device === v.device_id);
        const row = rows.get(v.device_id) ?? { device_id: v.device_id, name: who?.name ?? '?', photo: who?.photo ?? null, right_calls: 0, wrong_calls: 0 };
        if (v.pick_id === m.winner_id) row.right_calls++;
        else row.wrong_calls++;
        rows.set(v.device_id, row);
      }
      return [...rows.values()].sort((a, b) => b.right_calls - a.right_calls || a.wrong_calls - b.wrong_calls);
    };

    const blank = (game: Game, round: number, slot: number): XMatch => ({
      id: id('m'), game, round, slot, a_id: null, b_id: null, winner_id: null, score_a: 0, score_b: 0,
      status: 'waiting', bye: false, started_at: null, finished_at: null,
    });

    /** Everyone plays: pair up the list; an odd one out gets a bye (someone without one yet). */
    const buildRound = (game: Game, round: number, ids: string[]) => {
      let list = [...ids];
      let slot = 0;
      if (list.length % 2 === 1) {
        const hadBye = new Set(state.matches.filter((m) => m.game === game && m.bye).map((m) => m.a_id));
        const lucky = [...list].reverse().find((p) => !hadBye.has(p)) ?? list[list.length - 1];
        state.matches.push({ ...blank(game, round, slot++), a_id: lucky, winner_id: lucky, status: 'done', bye: true });
        list = list.filter((p) => p !== lucky);
      }
      for (let i = 0; i + 1 < list.length; i += 2) state.matches.push({ ...blank(game, round, slot++), a_id: list[i], b_id: list[i + 1], status: 'ready' });
    };

    const draw = (game: Game) => {
      const ids = state.players.filter((p) => p.game === game).map((p) => p.id).sort(() => Math.random() - 0.5);
      buildRound(game, 1, ids);
      state.games = { ...state.games, [game]: 'live' };
      const pairs = state.matches.filter((m) => m.game === game && m.round === 1).sort((a, b) => a.slot - b.slot).map((m) => ({ a: m.a_id, b: m.b_id }));
      cue(game, 'draw', { pairs });
    };

    const advance = (m: XMatch) => {
      const round = state.matches.filter((x) => x.game === m.game && x.round === m.round);
      if (round.some((x) => x.status !== 'done')) return;
      const winners = round.sort((a, b) => a.slot - b.slot).map((x) => x.winner_id!);
      if (winners.length <= 1) {
        state.games = { ...state.games, [m.game]: 'done' };
        cue(m.game, 'champion', { player: winners[0] });
        return;
      }
      buildRound(m.game, m.round + 1, winners);
    };

    const playGame = async (game: Game, field: number, photos: string[], delay: number) => {
      await wait(delay);
      // sign-ups trickle in
      for (let i = 0; i < field && alive; i++) {
        const name = NAMES[(i + (game === 'pool' ? 9 : 0)) % NAMES.length];
        const player: XPlayer = {
          id: id('p'), game, device_id: id('d'), name, photo: photos.length ? photos[i % photos.length] : null,
          created_at: new Date(Date.now() + i).toISOString(),
        };
        state.players.push(player);
        push();
        await wait(field > 12 ? 450 : 900);
      }
      await wait(4000);
      if (!alive) return;
      draw(game);
      push();
      await wait(field > 8 ? 24000 : 18000);

      let finished = 0;
      while (alive && state.games[game] === 'live') {
        const m = state.matches
          .filter((x) => x.game === game && x.status === 'ready')
          .sort((a, b) => a.round - b.round || a.slot - b.slot)[0];
        if (!m) break;
        if (finished % 3 === 0) {
          cue(game, 'callup', { match: m.id, a: m.a_id, b: m.b_id });
          await wait(7500);
        }
        // the crowd tips while the match is called and starts
        const lean = 0.2 + Math.random() * 0.6;
        for (const v of voters) {
          if (Math.random() < 0.75) {
            const vote: XVote = { match_id: m.id, device_id: v.device, pick_id: Math.random() < lean ? m.a_id! : m.b_id!, created_at: new Date().toISOString() };
            state.votes.push(vote);
          }
        }
        m.status = 'live';
        m.started_at = new Date().toISOString();
        push();
        cue(game, 'versus', { match: m.id, a: m.a_id, b: m.b_id });
        await wait(7000);
        // Pool keeps no score: the game just runs, then someone wins.
        const goals = game === 'fifa' ? 1 + Math.floor(Math.random() * 3) : 0;
        if (!goals) {
          for (let r = 0; r < 10 && alive; r++) {
            const kind = REACTIONS[Math.floor(Math.random() * REACTIONS.length)].kind;
            reactRef.current({ game, kind, name: voters[Math.floor(Math.random() * voters.length)]?.name ?? null });
            await wait(900);
          }
        }
        for (let g = 0; g < goals && alive; g++) {
          for (let r = 0; r < 4; r++) {
            const kind = REACTIONS[Math.floor(Math.random() * REACTIONS.length)].kind;
            reactRef.current({ game, kind, name: voters[Math.floor(Math.random() * voters.length)]?.name ?? null });
            await wait(700);
          }
          const sideA = Math.random() < 0.5;
          if (sideA) m.score_a++;
          else m.score_b++;
          push();
          cue(game, 'goal', { match: m.id, scorer: sideA ? m.a_id : m.b_id, other: sideA ? m.b_id : m.a_id, score_a: m.score_a, score_b: m.score_b });
          await wait(6500);
        }
        if (game === 'fifa' && m.score_a === m.score_b) m.score_a++;
        const winner = game === 'pool' ? (Math.random() < 0.5 ? m.a_id! : m.b_id!) : m.score_a > m.score_b ? m.a_id! : m.b_id!;
        const loser = winner === m.a_id ? m.b_id! : m.a_id!;
        Object.assign(m, { status: 'done', winner_id: winner, finished_at: new Date().toISOString() });
        const wv = state.votes.filter((v) => v.match_id === m.id && v.pick_id === winner).length;
        const lv = state.votes.filter((v) => v.match_id === m.id && v.pick_id === loser).length;
        const final = state.matches.filter((x) => x.game === game && x.round === m.round).length === 1;
        if (wv + lv >= 3 && wv < lv) cue(game, 'upset', { match: m.id, winner, loser });
        if (!final) cue(game, 'knockout', { match: m.id, player: loser, winner });
        advance(m);
        state.tipsters = tipsters();
        push();
        finished++;
        if (finished % 4 === 0 && game === 'fifa') cue(game, 'tipsters');
        await wait(final ? 14000 : 9000);
      }
    };

    void (async () => {
      const { data: rows } = await supabase.from('xmas_players').select('photo').not('photo', 'is', null).limit(40);
      const photos = [...new Set((rows ?? []).map((r) => r.photo as string).filter((p) => p.startsWith('data:image/jpeg') || p.startsWith('data:image/png')))];
      for (let i = 0; i < 14; i++) voters.push({ device: id('v'), name: NAMES[(i + 5) % NAMES.length], photo: photos[i % Math.max(1, photos.length)] ?? null });
      push();
      void playGame('fifa', size, photos, 0);
      void playGame('pool', Math.max(2, Math.min(size, Math.round(size * 0.45))), [...photos].reverse(), 20000);
    })();

    return () => {
      alive = false;
    };
  }, [size]);

  return size ? data : null;
}
