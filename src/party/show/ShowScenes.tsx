import React, { useEffect, useMemo, useState } from 'react';
import { PartyAvatar } from '../PartyAvatar';
import type { Game } from '../api';

type PartyGame = Game;

/**
 * The LED wall's show moments. Each scene is self-running: mount it and it
 * plays. They take plain players: the wall feeds them real ones from the
 * server's cues, the demo reel (`/party.html?view=demo`) made-up names.
 */

export interface ShowPlayer {
  id: string;
  name: string;
  avatarUrl: string | null;
  team?: string | null;
}

export type Burst = (x: number, y: number, count?: number) => void;

/** A drawn pair; b is null for a bye (the player goes through on their own). */
export type DrawPair = readonly [ShowPlayer, ShowPlayer | null | undefined];

/** Milliseconds between draws, quicker for a big field so the show stays short. */
export const drawEvery = (game: 'fifa' | 'pool', count: number) =>
  Math.round(Math.max(900, Math.min(game === 'fifa' ? 2600 : 1700, 34_000 / Math.max(1, count))));

const pairsOf = (players: ShowPlayer[], pairs?: DrawPair[]): DrawPair[] =>
  pairs ?? Array.from({ length: Math.ceil(players.length / 2) }, (_, i) => [players[i * 2], players[i * 2 + 1]] as const);

const PairList: React.FC<{ title: string; pairs: DrawPair[]; drawn: ShowPlayer[] }> = ({ title, pairs, drawn }) => (
  <div className={`w-card sh-pairs${pairs.length > 6 ? ' dense' : ''}${pairs.length > 12 ? ' tight' : ''}`}>
    <p className="sh-h">{title}</p>
    {pairs.map(([a, b], i) => {
      const aIn = drawn.includes(a);
      const bIn = !!b && drawn.includes(b);
      const bye = b === null;
      return (
        <div key={i} className={`sh-pair${aIn && (bIn || bye) ? ' done' : ''}`}>
          <Slot player={aIn ? a : null} />
          <span className="sh-vs">vs</span>
          {bye && aIn ? <span className="sh-slot empty r">Továbbjut</span> : <Slot player={bIn ? b! : null} right />}
        </div>
      );
    })}
  </div>
);

const useStep = (count: number, every: number, startAfter = 600) => {
  const [step, setStep] = useState(0);
  useEffect(() => {
    let timer: number;
    const start = window.setTimeout(() => {
      setStep(1);
      timer = window.setInterval(() => setStep((s) => (s >= count ? s : s + 1)), every);
    }, startAfter);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(timer);
    };
  }, [count, every, startAfter]);
  return step;
};

/** Stable pseudo-random from a string, so a player's goofy rating never changes. */
const hash = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return Math.abs(h);
};

/* ---------------------------------------------------------------- */
/* Pool draw: numbered balls rattle in a drum and pop out one by one */
/* ---------------------------------------------------------------- */

export const PoolDraw: React.FC<{ players: ShowPlayer[]; burst: Burst; pairs?: DrawPair[] }> = ({ players, burst, pairs: given }) => {
  const step = useStep(players.length, drawEvery('pool', players.length));
  const drawn = players.slice(0, step);
  const current = step > 0 ? players[step - 1] : null;
  const pairs = pairsOf(players, given);

  useEffect(() => {
    if (step > 0 && step % 2 === 0) window.setTimeout(() => burst(0.72, 0.2 + (step / 2 / pairs.length) * 0.5, 60), 900);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const balls = useMemo(
    () => players.map((p, i) => ({ n: i + 1, x: 18 + (hash(p.id) % 64), y: 22 + (hash(p.id + 'y') % 56), d: (hash(p.id + 'd') % 10) / 10 })),
    [players],
  );

  return (
    <div className="sh-draw">
      <div className="sh-drum-wrap">
        <div className="sh-drum">
          {balls.map((b, i) =>
            i < step ? null : (
              <span key={b.n} className="sh-ball rattle" style={{ left: `${b.x}%`, top: `${b.y}%`, animationDelay: `-${b.d}s` }}>
                <span>{b.n}</span>
              </span>
            ),
          )}
        </div>
        {current && (
          <div key={step} className="sh-out">
            <span className="sh-ball big">
              <span>{step}</span>
            </span>
            <PartyAvatar name={current.name} src={current.avatarUrl} className="sh-out-av" mood="smile" />
            <span className="sh-out-name">{current.name}</span>
          </div>
        )}
      </div>
      <PairList title="Sorsolás 🎱" pairs={pairs} drawn={drawn} />
    </div>
  );
};

const Slot: React.FC<{ player: ShowPlayer | null; right?: boolean }> = ({ player, right }) =>
  player ? (
    <span className={`sh-slot in${right ? ' r' : ''}`}>
      <PartyAvatar name={player.name} src={player.avatarUrl} />
      <span className="nm">{player.name}</span>
    </span>
  ) : (
    <span className={`sh-slot empty${right ? ' r' : ''}`}>?</span>
  );

/* ---------------------------------------------------------------- */
/* FIFA draw: a walkout card for everyone, with a goofy rating       */
/* ---------------------------------------------------------------- */

const GOOFY_STATS = ['Pizzaevés', 'Kifogáskeresés', 'Kontrollerdobás', 'Trash talk', 'Gólöröm', 'Szerencse', 'Bíróhibáztatás', 'Kanapétaktika'];
const POSITIONS = ['ST', 'CAM', 'LW', 'RW', 'CDM', 'CB', 'GK', 'CF'];

export const walkoutOf = (p: ShowPlayer) => {
  const h = hash(p.id);
  return {
    rating: 78 + (h % 22),
    position: POSITIONS[h % POSITIONS.length],
    stat: GOOFY_STATS[(h >> 3) % GOOFY_STATS.length],
    statValue: 90 + ((h >> 5) % 10),
  };
};

export const FifaDraw: React.FC<{ players: ShowPlayer[]; burst: Burst; pairs?: DrawPair[] }> = ({ players, burst, pairs: given }) => {
  const step = useStep(players.length, drawEvery('fifa', players.length));
  const current = step > 0 ? players[step - 1] : null;
  const drawn = players.slice(0, step);
  const pairs = pairsOf(players, given);

  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => burst(0.3, 0.45, walkoutOf(current).rating >= 95 ? 220 : 70), 1100);
    return () => window.clearTimeout(timer);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="sh-draw">
      <div className="sh-stage">
        {current && (
          <div key={step} className="sh-walkout">
            <span className="sh-rays" aria-hidden="true" />
            <WalkoutCard player={current} />
          </div>
        )}
      </div>
      <PairList title="Sorsolás 🎮" pairs={pairs} drawn={drawn} />
    </div>
  );
};

export const WalkoutCard: React.FC<{ player: ShowPlayer }> = ({ player }) => {
  const w = walkoutOf(player);
  return (
    <div className={`sh-card${w.rating >= 95 ? ' gold' : ''}`}>
      <div className="sh-card-back">?</div>
      <div className="sh-card-front">
        <div className="sh-card-top">
          <span className="r">{w.rating}</span>
          <span className="p">{w.position}</span>
        </div>
        <PartyAvatar name={player.name} src={player.avatarUrl} className="sh-card-av" mood="wink" />
        <span className="sh-card-name">{player.name}</span>
        {player.team && <span className="sh-card-team">{player.team}</span>}
        <span className="sh-card-stat">
          {w.stat} <b>{w.statValue}</b>
        </span>
      </div>
    </div>
  );
};

/* ---------------------------------------------------------------- */
/* Versus slam                                                       */
/* ---------------------------------------------------------------- */

export const Versus: React.FC<{ a: ShowPlayer; b: ShowPlayer; label: string; burst: Burst }> = ({ a, b, label, burst }) => {
  useEffect(() => {
    const timer = window.setTimeout(() => burst(0.5, 0.5, 120), 1150);
    return () => window.clearTimeout(timer);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="sh-versus">
      <div className="sh-side l">
        <PartyAvatar name={a.name} src={a.avatarUrl} className="sh-vs-av" mood="smile" />
        <span className="sh-vs-name">{a.name}</span>
      </div>
      <div className="sh-side r">
        <PartyAvatar name={b.name} src={b.avatarUrl} className="sh-vs-av" mood="wink" />
        <span className="sh-vs-name">{b.name}</span>
      </div>
      <div className="sh-vs-badge">VS</div>
      <div className="sh-vs-label">{label}</div>
    </div>
  );
};

/* ---------------------------------------------------------------- */
/* Call-up: come to the console / table                              */
/* ---------------------------------------------------------------- */

export const CallUp: React.FC<{ a: ShowPlayer; b: ShowPlayer; game: PartyGame }> = ({ a, b, game }) => (
  <div className="sh-callup">
    <div className="w-card sh-callup-card">
      <p className="sh-callup-k">Következő meccs</p>
      <div className="sh-callup-row">
        <span className="sh-callup-p">
          <PartyAvatar name={a.name} src={a.avatarUrl} className="sh-callup-av" mood="nervous" />
          {a.name}
        </span>
        <span className="sh-vs">vs</span>
        <span className="sh-callup-p">
          <PartyAvatar name={b.name} src={b.avatarUrl} className="sh-callup-av" mood="nervous" />
          {b.name}
        </span>
      </div>
      <p className="sh-callup-go">{game === 'fifa' ? 'Gyertek a konzolhoz 🎮' : 'Gyertek az asztalhoz 🎱'}</p>
      <p className="sh-callup-t num">2 perc múlva walkover jár ⏱️</p>
    </div>
  </div>
);

/* ---------------------------------------------------------------- */
/* Moments: goal, upset, knocked out, champion                       */
/* ---------------------------------------------------------------- */

export const Goal: React.FC<{
  scorer: ShowPlayer;
  other: ShowPlayer;
  game: PartyGame;
  burst: Burst;
  /** The scorer's and the other side's score after this goal. */
  score?: [number, number];
}> = ({ scorer, other, game, burst, score: final = [2, 1] }) => {
  const [score, setScore] = useState<[number, number]>([Math.max(0, final[0] - 1), final[1]]);
  useEffect(() => {
    const t1 = window.setTimeout(() => {
      setScore(final);
      burst(0.5, 0.55, 260);
    }, 700);
    const t2 = window.setTimeout(() => burst(0.2, 0.7, 120), 1400);
    const t3 = window.setTimeout(() => burst(0.8, 0.7, 120), 1700);
    return () => [t1, t2, t3].forEach(window.clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="sh-moment">
      <div className="sh-goal">{game === 'fifa' ? 'Góóól ⚽' : 'Megvan a frame 🎱'}</div>
      <div className="w-card sh-score">
        <span className="sh-score-p">
          <PartyAvatar name={scorer.name} src={scorer.avatarUrl} className="sh-score-av" mood="laugh" />
          {scorer.name}
        </span>
        <span key={score[0]} className="sh-score-n num">
          {score[0]} : {score[1]}
        </span>
        <span className="sh-score-p r">
          {other.name}
          <PartyAvatar name={other.name} src={other.avatarUrl} className="sh-score-av" mood="shock" />
        </span>
      </div>
    </div>
  );
};

export const Upset: React.FC<{ winner: ShowPlayer; loser: ShowPlayer }> = ({ winner, loser }) => (
  <div className="sh-upset">
    <div className="sh-upset-stripes" aria-hidden="true" />
    <div className="sh-upset-in">
      <div className="sh-siren" aria-hidden="true">🚨</div>
      <div className="sh-upset-t">Meglepetés</div>
      <div className="sh-upset-faces">
        <PartyAvatar name={winner.name} src={winner.avatarUrl} className="sh-upset-av" mood="laugh" />
        <PartyAvatar name={loser.name} src={loser.avatarUrl} className="sh-upset-av" mood="shock" />
      </div>
      <div className="sh-upset-s">
        {winner.name} legyőzte a nagy esélyest: {loser.name}
      </div>
    </div>
  </div>
);

export const KnockedOut: React.FC<{ player: ShowPlayer }> = ({ player }) => (
  <div className="sh-moment">
    <div className="sh-ko">
      <PartyAvatar name={player.name} src={player.avatarUrl} className="sh-ko-av" mood="cry" />
      <span className="sh-ko-tromb" aria-hidden="true">🎺</span>
    </div>
    <div className="sh-ko-t">Viszlát, {player.name} 👋</div>
    <div className="sh-ko-s">Szép volt. Jövőre visszavágsz.</div>
  </div>
);

export const Champion: React.FC<{ player: ShowPlayer; game: PartyGame; burst: Burst }> = ({ player, game, burst }) => {
  useEffect(() => {
    const shots = [300, 900, 1500, 2300, 3200, 4300, 5600, 7000].map((at, i) =>
      window.setTimeout(() => burst(i % 2 ? 0.25 : 0.75, 0.6, 180), at),
    );
    return () => shots.forEach(window.clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="sh-moment sh-champ">
      <div className="sh-trophy" aria-hidden="true">🏆</div>
      <div className="sh-champ-av-wrap">
        <PartyAvatar name={player.name} src={player.avatarUrl} className="sh-champ-av" mood="laugh" />
        <span className="sh-crown" aria-hidden="true">👑</span>
      </div>
      <div className="sh-champ-name">{player.name}</div>
      <div className="sh-champ-s">{game === 'fifa' ? 'A 2026-os FIFA bajnok 🎮' : 'A 2026-os biliárdbajnok 🎱'}</div>
    </div>
  );
};
