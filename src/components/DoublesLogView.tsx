import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { DoublesMatchRecord, Player } from '../types';
import { calculateDoublesElo, teamRating } from '../utils/elo';
import { PlayerAvatar } from './ui';

interface DoublesLogViewProps {
  players: Player[];
  isSubmitting: boolean;
  /** Resolves with the stored game, or null when it could not be logged. */
  onRecord: (teamA: [string, string], teamB: [string, string], winner: 'A' | 'B') => Promise<DoublesMatchRecord | null>;
  onDone: () => void;
  /** Somebody already on the first team, usually whoever opened the sheet. */
  initialPlayerId?: string;
  /** The four are already decided, by the challenge being settled: only the winner is asked. */
  fixedTeams?: { teamA: [string, string]; teamB: [string, string] };
}

const first = (name: string) => name.split(' ')[0];

/**
 * Logging a doubles game: tap four players, the first two are one team and
 * the next two the other, then tap the team that won. Every card says what
 * the game is worth before it is logged, the same as singles.
 */
export const DoublesLogView: React.FC<DoublesLogViewProps> = ({ players, isSubmitting, onRecord, onDone, initialPlayerId, fixedTeams }) => {
  const [picked, setPicked] = useState<string[]>(fixedTeams ? [...fixedTeams.teamA, ...fixedTeams.teamB] : initialPlayerId && players.some((player) => player.id === initialPlayerId) ? [initialPlayerId] : []);
  const [logged, setLogged] = useState<DoublesMatchRecord | null>(null);
  const sorted = [...players].sort((a, b) => b.elo - a.elo);
  const byId = new Map(players.map((player) => [player.id, player]));

  const toggle = (id: string) =>
    setPicked((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : current.length < 4 ? [...current, id] : current));

  const four = picked.map((id) => byId.get(id)).filter(Boolean) as Player[];
  const ready = four.length === 4;
  const teamA = four.slice(0, 2);
  const teamB = four.slice(2, 4);
  const stakes = ready
    ? {
        A: calculateDoublesElo([teamA[0].elo, teamA[1].elo], [teamB[0].elo, teamB[1].elo], 'A'),
        B: calculateDoublesElo([teamA[0].elo, teamA[1].elo], [teamB[0].elo, teamB[1].elo], 'B'),
      }
    : null;

  const record = async (winner: 'A' | 'B') => {
    if (!ready || isSubmitting) return;
    const result = await onRecord([teamA[0].id, teamA[1].id], [teamB[0].id, teamB[1].id], winner);
    if (result) setLogged(result);
  };

  if (logged) {
    const winners = logged.winner === 'A' ? logged.teamA : logged.teamB;
    const losers = logged.winner === 'A' ? logged.teamB : logged.teamA;
    const row = (id: string, won: boolean) => (
      <div key={id} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-xl bg-card px-3 py-2.5">
        <PlayerAvatar player={byId.get(id) ?? { id, name: logged.names[id] ?? '?', avatarUrl: '' }} size={34} />
        <span className="truncate text-sm font-bold">{logged.names[id] ?? '?'}</span>
        <span className="text-right tabular-nums">
          <span className={`block text-sm font-extrabold ${won ? '' : 'text-white/55'}`}>{won ? '+' : '−'}{Math.abs((logged.eloAfter[id] ?? 0) - (logged.eloBefore[id] ?? 0))}</span>
          <span className="block text-[11px] font-semibold text-white/55">{logged.eloAfter[id]}</span>
        </span>
      </div>
    );
    return (
      <div className="anim-rise grid gap-3 pb-6">
        <div className="grid justify-items-center gap-2 pt-2 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-felt"><Check className="h-6 w-6" strokeWidth={2.5} /></span>
          <p className="font-display text-lg font-extrabold uppercase">{winners.map((id) => first(logged.names[id] ?? '?')).join(' and ')} won</p>
          {logged.isUpset && <p className="text-sm font-semibold text-white/70">An upset 😱</p>}
        </div>
        <div className="grid gap-0.5">
          {winners.map((id) => row(id, true))}
          {losers.map((id) => row(id, false))}
        </div>
        <button type="button" onClick={onDone} className="press h-12 rounded-full bg-white text-[13px] font-extrabold uppercase tracking-[0.06em] text-bg">Done</button>
      </div>
    );
  }

  const teamCard = (side: 'A' | 'B', team: Player[]) => {
    const stake = stakes?.[side];
    const lose = stakes?.[side === 'A' ? 'B' : 'A'];
    return (
      <button
        type="button"
        disabled={!ready || isSubmitting}
        onClick={() => void record(side)}
        className="press grid min-w-0 justify-items-center gap-2 rounded-2xl bg-card px-2 py-3.5 text-center disabled:cursor-default"
      >
        <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-white/55">Team {side}</span>
        <span className="flex -space-x-2">
          {[0, 1].map((index) =>
            team[index] ? (
              <PlayerAvatar key={team[index].id} player={team[index]} size={48} />
            ) : (
              <span key={index} className="grid h-12 w-12 place-items-center rounded-full bg-surface-alt text-sm font-extrabold text-white/40">?</span>
            )
          )}
        </span>
        <span className="max-w-full truncate text-[13px] font-bold">{team.length > 0 ? team.map((player) => first(player.name)).join(' and ') : 'Pick two'}</span>
        {team.length === 2 && (
          <span className="text-[11px] font-semibold tabular-nums text-white/55">Team rating {Math.round(teamRating([team[0].elo, team[1].elo]))}</span>
        )}
        {stake && lose && (
          <span className="grid w-full grid-cols-2 gap-1.5 pt-1 tabular-nums">
            <span className="rounded-xl bg-felt py-1.5 text-xs font-extrabold text-white">Win +{stake.delta}</span>
            <span className="rounded-xl bg-surface-alt py-1.5 text-xs font-extrabold">Lose −{lose.delta}</span>
          </span>
        )}
      </button>
    );
  };

  return (
    <div className="stagger grid gap-4 pb-6">
      <div className="grid gap-2">
        <span className="px-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-white/55">
          {ready ? (isSubmitting ? 'Logging' : 'Tap the team that won') : `Who played, ${4 - four.length} to pick`}
        </span>
        <div className="grid grid-cols-2 gap-2">
          {teamCard('A', teamA)}
          {teamCard('B', teamB)}
        </div>
        <p className="px-1 text-xs font-semibold text-white/55">
          Doubles counts on the same ladder at half weight. Each player on a team moves by the same amount, with no bounty and no streak.
        </p>
      </div>

      {!fixedTeams && <div className="no-scrollbar grid grid-cols-4 gap-1.5">
        {sorted.map((player) => {
          const slot = picked.indexOf(player.id);
          const on = slot >= 0;
          return (
            <button
              key={player.id}
              type="button"
              aria-pressed={on}
              disabled={isSubmitting || (!on && picked.length >= 4)}
              onClick={() => toggle(player.id)}
              className={`press relative grid min-w-0 justify-items-center gap-1.5 rounded-xl px-0.5 py-2.5 ${on ? 'bg-surface-alt shadow-[inset_0_0_0_1.5px_#fff]' : 'hover:bg-surface'} disabled:cursor-default disabled:[&>span]:text-white/40`}
            >
              {on && (
                <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-white text-[11px] font-black text-bg">{slot < 2 ? 'A' : 'B'}</span>
              )}
              <PlayerAvatar player={player} size={44} />
              <span className="max-w-full truncate text-xs font-bold">{first(player.name)}</span>
              <span className="text-[11px] font-semibold tabular-nums text-white/55">{player.elo}</span>
            </button>
          );
        })}
      </div>}
    </div>
  );
};
