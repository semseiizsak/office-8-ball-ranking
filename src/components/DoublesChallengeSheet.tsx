import React, { useRef, useState } from 'react';
import { Swords } from 'lucide-react';
import { ChallengeStakes, Player } from '../types';
import { doublesStakes } from '../utils/doubles';
import { teamRating } from '../utils/elo';
import { PlayerAvatar, Sheet } from './ui';

interface DoublesChallengeSheetProps {
  currentPlayer: Player;
  players: Player[];
  /** `challenge` sends a callout to answer later, `instant` puts the game on the table now. */
  mode?: 'challenge' | 'instant';
  onSend: (teamA: [Player, Player], teamB: [Player, Player], stakes: ChallengeStakes) => Promise<void>;
  onClose: () => void;
}

const first = (name: string) => name.split(' ')[0];

/**
 * Calling out a pair: pick your partner, then the two you are playing. The
 * stakes show before it is sent, the same as one on one.
 */
export const DoublesChallengeSheet: React.FC<DoublesChallengeSheetProps> = ({ currentPlayer, players, mode = 'challenge', onSend, onClose }) => {
  const instant = mode === 'instant';
  const others = [...players].filter((player) => player.id !== currentPlayer.id).sort((left, right) => right.elo - left.elo);
  /** In order: partner, then the two opponents. */
  const [picked, setPicked] = useState<string[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const sendingRef = useRef(false);

  const byId = new Map(players.map((player) => [player.id, player]));
  const chosen = picked.map((id) => byId.get(id)).filter(Boolean) as Player[];
  const partner = chosen[0] ?? null;
  const opponents = chosen.slice(1);
  const ready = chosen.length === 3;
  const teamA: [Player, Player] | null = partner ? [currentPlayer, partner] : null;
  const teamB: [Player, Player] | null = opponents.length === 2 ? [opponents[0], opponents[1]] : null;
  const stakes = teamA && teamB ? doublesStakes(teamA, teamB) : null;

  const toggle = (id: string) =>
    setPicked((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : current.length < 3 ? [...current, id] : current));

  const handleSend = async () => {
    if (!teamA || !teamB || !stakes || sendingRef.current) return;
    sendingRef.current = true;
    try {
      setIsSending(true);
      setError('');
      await onSend(teamA, teamB, stakes);
    } catch {
      setError(instant ? 'Could not start the match. Try again.' : 'Could not send that challenge. Try again.');
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  const prompt = !partner ? 'Pick your partner.' : !ready ? `Now pick who you are playing, ${3 - chosen.length} to go.` : 'Tap a player to take them out again.';

  const team = (label: string, pair: Array<Player | null>, win?: number, rating?: number) => (
    <div className="grid min-w-0 justify-items-center gap-2 rounded-2xl bg-card px-2 py-3.5 text-center">
      <span className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-white/55">{label}</span>
      <span className="flex -space-x-2">
        {pair.map((player, index) =>
          player ? (
            <PlayerAvatar key={player.id} player={player} size={48} />
          ) : (
            <span key={index} className="grid h-12 w-12 place-items-center rounded-full bg-surface-alt text-sm font-extrabold text-white/40">?</span>
          )
        )}
      </span>
      <span className="max-w-full truncate text-[13px] font-bold">
        {pair.filter(Boolean).map((player) => (player!.id === currentPlayer.id ? 'You' : first(player!.name))).join(' and ') || 'Pick two'}
      </span>
      {rating !== undefined && <span className="text-[11px] font-semibold tabular-nums text-white/55">Team rating {rating}</span>}
      {win !== undefined && <span className="w-full rounded-xl bg-felt py-1.5 text-xs font-extrabold tabular-nums text-white">Win +{win} each</span>}
    </div>
  );

  return (
    <Sheet
      title={instant ? "We're on the table" : 'Call out, doubles'}
      onClose={onClose}
      closeDisabled={isSending}
      z={59}
      footer={
        <button
          type="button"
          disabled={!ready || isSending}
          onClick={handleSend}
          className={`press flex h-12 w-full items-center justify-center gap-2 rounded-full text-[13px] font-extrabold uppercase tracking-[0.06em] disabled:opacity-40 ${instant ? 'bg-live text-white' : 'bg-white text-bg'}`}
        >
          {instant ? <span className="live-dot" /> : <Swords className="h-[18px] w-[18px]" strokeWidth={2.25} />}
          {isSending
            ? instant ? 'Starting' : 'Sending'
            : ready
              ? instant ? `Start vs ${opponents.map((player) => first(player.name)).join(' and ')}` : `Call ${opponents.map((player) => first(player.name)).join(' and ')} out`
              : 'Pick three'}
        </button>
      }
    >
      <p className="text-sm text-white/70">{prompt}</p>
      {others.length < 3 ? (
        <div className="grid justify-items-center gap-2 rounded-2xl bg-card px-4 py-7 text-center">
          <h3 className="text-lg">Not enough players</h3>
          <p className="text-sm text-white/70">Doubles needs four. Enrol somebody else first.</p>
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1.5">
          {others.map((player) => {
            const slot = picked.indexOf(player.id);
            const on = slot >= 0;
            return (
              <button
                key={player.id}
                type="button"
                aria-pressed={on}
                disabled={isSending || (!on && picked.length >= 3)}
                onClick={() => toggle(player.id)}
                className={`press relative grid min-w-0 justify-items-center gap-1.5 rounded-xl px-0.5 py-2.5 transition-colors ${on ? 'bg-surface-alt shadow-[inset_0_0_0_1.5px_#fff]' : 'hover:bg-surface'} disabled:cursor-default disabled:[&>span]:text-white/40`}
              >
                {on && (
                  <span className={`absolute right-1 top-1 grid h-5 place-items-center rounded-full px-1.5 text-[10px] font-black uppercase ${slot === 0 ? 'bg-felt text-white' : 'bg-white text-bg'}`}>
                    {slot === 0 ? 'With' : 'Vs'}
                  </span>
                )}
                <PlayerAvatar player={player} size={44} />
                <span className="max-w-full truncate text-xs font-bold">{first(player.name)}</span>
                <span className="text-[11px] font-semibold tabular-nums text-white/55">{player.elo}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {team('Your team', [currentPlayer, partner], stakes?.challengerWinDelta, teamA ? Math.round(teamRating([teamA[0].elo, teamA[1].elo])) : undefined)}
        {team('Them', [opponents[0] ?? null, opponents[1] ?? null], stakes?.opponentWinDelta, teamB ? Math.round(teamRating([teamB[0].elo, teamB[1].elo])) : undefined)}
      </div>

      {stakes && (
        <>
          <p className="text-sm text-white/70">
            Win and you both take {stakes.challengerWinDelta}. Lose and it costs you both {stakes.opponentWinDelta}.
            {stakes.challengerIsUnderdog ? " You're the underdogs, which is exactly why it pays more." : ''}
          </p>
          <p className="text-xs font-semibold text-white/55">
            {instant
              ? 'The office gets pinged and has four minutes to call it. Log the result from the same screen.'
              : 'Either of them can answer, and they get 24 hours. The office can call it right away.'}
          </p>
        </>
      )}

      {error && <p role="alert" className="rounded-xl bg-surface-alt p-3 text-sm font-semibold">{error}</p>}
    </Sheet>
  );
};
