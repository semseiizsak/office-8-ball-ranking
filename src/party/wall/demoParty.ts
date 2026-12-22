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

    const draw = (game: Game) => {
      const ids = state.players.filter((p) => p.game === game).map((p) => p.id).sort(() => Math.random() - 0.5);
      let sizeN = 2;
      while (sizeN < ids.length) sizeN *= 2;
      const rounds = Math.log2(sizeN);
      for (let r = 1; r <= rounds; r++)
        for (let s = 0; s < sizeN / 2 ** r; s++)
          state.matches.push({
            id: id('m'), game, round: r, slot: s, a_id: null, b_id: null, winner_id: null, score_a: 0, score_b: 0,
            status: 'waiting', bye: false, started_at: null, finished_at: null,
          });
      const half = sizeN / 2;
      const byes = sizeN - ids.length;
      let k = 0;
      for (let s = 0; s < half; s++) {
        const pos = s % 2 === 0 ? s / 2 : Math.floor((half + 1) / 2) + Math.floor(s / 2);
        const m = state.matches.find((x) => x.game === game && x.round === 1 && x.slot === s)!;
        if (pos < byes) {
          Object.assign(m, { a_id: ids[k], winner_id: ids[k], status: 'done', bye: true });
          k++;
          advance(m);
        } else {
          Object.assign(m, { a_id: ids[k], b_id: ids[k + 1], status: 'ready' });
          k += 2;
        }
      }
      state.games = { ...state.games, [game]: 'live' };
      const pairs = state.matches.filter((m) => m.game === game && m.round === 1).sort((a, b) => a.slot - b.slot).map((m) => ({ a: m.a_id, b: m.b_id }));
      cue(game, 'draw', { pairs });
    };

    const advance = (m: XMatch) => {
      const rounds = Math.max(...state.matches.filter((x) => x.game === m.game).map((x) => x.round));
      if (m.round === rounds) {
        state.games = { ...state.games, [m.game]: 'done' };
        cue(m.game, 'champion', { player: m.winner_id });
        return;
      }
      const next = state.matches.find((x) => x.game === m.game && x.round === m.round + 1 && x.slot === Math.floor(m.slot / 2))!;
      if (m.slot % 2 === 0) next.a_id = m.winner_id;
      else next.b_id = m.winner_id;
      if (next.a_id && next.b_id && next.status === 'waiting') next.status = 'ready';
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
        const final = m.round === Math.max(...state.matches.filter((x) => x.game === game).map((x) => x.round));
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
