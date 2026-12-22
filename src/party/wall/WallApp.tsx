import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  countdownTo,
  fieldOf,
  entrantsPerRound,
  finalMatch,
  Game,
  GAME_INFO,
  GAMES,
  matchesOf,
  PARTY_STARTS_AT,
  PartyData,
  phoneUrl,
  playerById,
  playersOf,
  Reaction,
  REACTIONS,
  roundLabel,
  roundsOf,
  useCues,
  useNow,
  usePartyData,
  useReactions,
  voteSplit,
  XCue,
  XMatch,
  XPlayer,
} from '../api';
import { Confetti, ConfettiHandle, Snow } from '../effects';
import { PartyAvatar } from '../PartyAvatar';
import { useDemoParty } from './demoParty';
import type { Mood } from '../face/face';
import { CallUp, Champion, drawEvery, DrawPair, FifaDraw, Goal, KnockedOut, PoolDraw, ShowPlayer, Upset, Versus } from '../show/ShowScenes';
import '../party.css';
import '../party-wall.css';
import '../show/party-show.css';
import './wall.css';

/**
 * The LED wall: FIFA on the left, pool on the right, all night long.
 * Sign-up QR codes first, then each game's bracket with the live match lit up
 * and the crowd's tips on it. Show moments play full screen as the server
 * writes them (draw, kick-off, goal, upset, knockout, champion), and the tip
 * kings only when the organiser sends them.
 *
 * Keys: Enter or double-click fullscreen, T plays a test moment, K shows the
 * tip kings locally (only on this screen).
 */

const toShow = (p: XPlayer | null, fallback = '?'): ShowPlayer => ({
  id: p?.id ?? fallback,
  name: p?.name ?? fallback,
  avatarUrl: p?.photo ?? null,
});

/* ---------------------------------------------------------------- */
/* QR codes                                                          */
/* ---------------------------------------------------------------- */

const qrCache = new Map<string, string>();
function useQr(url: string) {
  const [src, setSrc] = useState(qrCache.get(url) ?? '');
  useEffect(() => {
    if (qrCache.has(url)) return setSrc(qrCache.get(url)!);
    let alive = true;
    QRCode.toDataURL(url, { margin: 1, width: 1024, errorCorrectionLevel: 'M', color: { dark: '#111111', light: '#FFFFFF' } })
      .then((data) => {
        qrCache.set(url, data);
        if (alive) setSrc(data);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [url]);
  return src;
}

const Qr: React.FC<{ url: string; className?: string }> = ({ url, className = '' }) => {
  const src = useQr(url);
  return src ? <img className={`wl-qr ${className}`} src={src} alt="QR kód a jelentkezéshez" /> : <span className={`wl-qr ${className}`} />;
};

/* ---------------------------------------------------------------- */
/* Sign-up half                                                      */
/* ---------------------------------------------------------------- */

const SignupHalf: React.FC<{ game: Game; data: PartyData; now: number; fresh: Set<string> }> = ({ game, data, now, fresh }) => {
  const players = playersOf(data, game);
  const [bump, setBump] = useState(0);
  const last = useRef(players.length);
  useEffect(() => {
    if (players.length > last.current) setBump((b) => b + 1);
    last.current = players.length;
  }, [players.length]);

  return (
    <div className="wl-sign">
      <div className="wl-sign-top">
        <div className="w-card wl-qr-card">
          <Qr url={phoneUrl(game)} />
        </div>
        <div className="w-card wl-sign-side">
          <div className="wl-count">
            <span key={bump} className={`n num${bump ? ' bump' : ''}`}>{players.length}</span>
            <span className="l">jelentkező</span>
          </div>
          <Countdown />
        </div>
      </div>
      <div className="w-card wl-ents">
        {players.length === 0 ? (
          <div className="w-empty">Még senki. Légy te az első 👀</div>
        ) : (
          <Pan>
            <div className={`wl-ent-grid${players.length <= 10 ? ' big' : ''}${players.length > 12 ? ' dense' : ''}${players.length > 24 ? ' tiny' : ''}`}>
              {players.map((p) => (
                <div key={p.id} className={`wl-ent${fresh.has(p.id) ? ' fresh' : ''}`}>
                  <EntrantFace name={p.name} src={p.photo} fresh={fresh.has(p.id)} />
                  <span className="nm">{p.name}</span>
                </div>
              ))}
            </div>
          </Pan>
        )}
      </div>
    </div>
  );
};

/**
 * An entrant on the sign-up wall: blinks, and now and then smiles, winks or
 * laughs. A newcomer laughs first.
 */
let activeGestures = 0;
const GESTURES: Mood[] = ['smile', 'wink', 'laugh', 'smirk', 'kiss', 'love', 'cool', 'skeptic', 'yawn', 'nervous', 'smile'];

const EntrantFace: React.FC<{ name: string; src: string | null; fresh: boolean }> = ({ name, src, fresh }) => {
  const [mood, setMood] = useState<Mood>(fresh ? 'laugh' : 'idle');
  useEffect(() => {
    if (!src) return;
    let timer = 0;
    let mine = false;
    const next = (gesture: boolean) => {
      timer = window.setTimeout(() => {
        if (gesture) {
          // Only two faces pull a face at the same time; the rest just blink.
          if (activeGestures < 2) {
            activeGestures++;
            mine = true;
            setMood(GESTURES[Math.floor(Math.random() * GESTURES.length)]);
          }
        } else {
          if (mine) activeGestures--;
          mine = false;
          setMood('idle');
        }
        next(!gesture);
      }, gesture ? 4000 + Math.random() * 7000 : 2600);
    };
    next(!fresh);
    return () => {
      window.clearTimeout(timer);
      if (mine) activeGestures--;
    };
  }, [src, fresh]);
  return <PartyAvatar name={name} src={src} mood={src ? mood : undefined} />;
};

/** The sign-up deadline, counting down to the millisecond. */
const SIGNUP_CLOSES_AT = Date.parse('2026-12-22T17:15:00+01:00');
const pad = (n: number, w = 2) => String(n).padStart(w, '0');

const Countdown: React.FC = () => {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const ms = Math.max(0, SIGNUP_CLOSES_AT - Date.now());
      const h = Math.floor(ms / 3_600_000);
      const m = Math.floor((ms % 3_600_000) / 60_000);
      const sec = Math.floor((ms % 60_000) / 1000);
      if (el.current) el.current.textContent = `${pad(h)}:${pad(m)}:${pad(sec)}.${pad(ms % 1000, 3)}`;
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, []);
  return <span ref={el} className="wl-clockdown num" aria-label="Hátralévő idő a jelentkezésből" />;
};

/**
 * When the content is taller than its box, pans slowly down and back up so
 * everyone gets their moment on the wall. Does nothing while it fits.
 */
const Pan: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  useEffect(() => {
    const measure = () => {
      if (!box.current || !inner.current) return;
      const over = inner.current.scrollHeight - box.current.clientHeight;
      setShift(over > 4 ? Math.ceil(over) : 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (box.current) observer.observe(box.current);
    if (inner.current) observer.observe(inner.current);
    return () => observer.disconnect();
  }, []);
  // About 40 px a second, never quicker than 8 s for a full pass.
  const seconds = Math.max(8, shift / 40);
  return (
    <div ref={box} className="wl-pan-box">
      <div
        ref={inner}
        className={`wl-pan${shift ? ' on' : ''}`}
        style={shift ? ({ '--pan': `${-shift}px`, '--pan-dur': `${seconds * 2 + 6}s` } as React.CSSProperties) : undefined}
      >
        {children}
      </div>
    </div>
  );
};

/* ---------------------------------------------------------------- */
/* Live and done half: the bracket                                   */
/* ---------------------------------------------------------------- */

const BoxRow: React.FC<{ player: XPlayer | null; score: number | null; state: 'win' | 'lose' | ''; empty?: string }> = ({
  player,
  score,
  state,
  empty,
}) => (
  <div className={`br-row ${state}`}>
    {player ? <PartyAvatar name={player.name} src={player.photo} className="br-av" /> : <span className="br-av br-av-empty" />}
    <span className={`br-nm${player ? '' : ' mute'}`}>{player?.name ?? empty ?? '?'}</span>
    {score !== null && <span className="br-sc num">{score}</span>}
  </div>
);

const BracketBox: React.FC<{ match: XMatch; data: PartyData; next: boolean }> = ({ match, data, next }) => {
  const a = playerById(data, match.a_id);
  const b = playerById(data, match.b_id);
  const live = match.status === 'live';
  // Pool keeps no score, only who won.
  const started = match.game === 'fifa' && !match.bye && (live || match.status === 'done');
  const state = (id: string | null): 'win' | 'lose' | '' => (match.winner_id ? (match.winner_id === id ? 'win' : 'lose') : '');
  const split = live ? voteSplit(data, match) : null;
  return (
    <div className={`br-box${live ? ' live' : ''}${match.bye ? ' bye' : ''}${next && !live ? ' next' : ''}`}>
      {live && <span className="w-pill live br-tag">Élőben</span>}
      {next && !live && <span className="w-pill soft br-tag">Következik</span>}
      <BoxRow player={a} score={started ? match.score_a : null} state={match.bye ? 'win' : state(match.a_id)} />
      <BoxRow player={b} score={started ? match.score_b : null} state={match.bye ? '' : state(match.b_id)} empty={match.bye ? 'Továbbjut' : undefined} />
      {split && (
        <div className="br-vote" aria-label="Tippek aránya">
          <span className="num">{split.a}</span>
          <span className="br-vote-bar">
            <span className="a" style={{ width: `${split.total ? split.pctA : 50}%` }} />
          </span>
          <span className="num">{split.b}</span>
        </div>
      )}
    </div>
  );
};

const Bracket: React.FC<{ game: Game; data: PartyData }> = ({ game, data }) => {
  const rounds = roundsOf(data, game);
  const all = matchesOf(data, game);
  const firstReady = all.find((m) => m.status === 'ready')?.id ?? null;
  const final = finalMatch(data, game);
  const champ = final?.status === 'done' ? playerById(data, final.winner_id) : null;
  // Option B for big fields (17+): the early rounds become a compact list of
  // the real matches, and the drawn bracket starts at the round of 16.
  const field = fieldOf(data, game);
  const perRound = entrantsPerRound(field);
  // Connector lines only make sense when every round halves cleanly.
  const clean = field > 0 && (field & (field - 1)) === 0;
  const start = rounds >= 5 ? rounds - 3 : 1;
  // Live first, then the ones up next, finished ones last, so the panning list
  // never hides the match that is on.
  const order = { live: 0, ready: 1, waiting: 2, done: 3 } as const;
  const early = start > 1
    ? all.filter((m) => m.round < start).sort((a, b) => order[a.status] - order[b.status] || Number(a.bye) - Number(b.bye) || a.round - b.round || a.slot - b.slot)
    : [];
  const firstRound = Math.max(all.filter((m) => m.round === start).length, Math.ceil((perRound[start - 1] ?? 2) / 2));
  const size = firstRound >= 5 ? 's3' : firstRound >= 3 ? 's2' : 's1';
  if (!rounds) return <div className="w-card wl-loading">A sorsolás után itt lesz az ágrajz</div>;
  return (
    <div className={`w-card br ${size}${champ ? ' has-champ' : ''}${start > 1 ? ' big' : ''}${clean ? '' : ' free'}`} style={{ '--n': Math.max(1, firstRound) } as React.CSSProperties}>
      {start > 1 && (
        <div className="br-col br-pre">
          <div className="br-head">{start === 2 ? '1. kör' : 'Selejtezők'}</div>
          {(() => {
            const row = (m) => {
                const a = playerById(data, m.a_id);
                const b = playerById(data, m.b_id);
                const cls = (pid: string | null) => (m.winner_id ? (m.winner_id === pid ? 'w' : 'l') : '');
                const isLive = m.status === 'live';
                const isNext = m.id === firstReady;
                const split = isLive ? voteSplit(data, m) : null;
                const face = (p: XPlayer | null, mood: Mood) =>
                  p ? <PartyAvatar name={p.name} src={p.photo} className="br-pre-av" mood={isLive ? mood : undefined} /> : null;
                return (
                  <div key={m.id} className={`br-pre-row ${m.status}${isNext ? ' next' : ''}`}>
                    {isLive && <span className="w-pill live br-tag">Élőben</span>}
                    <span className={`side ${cls(m.a_id)}`}>
                      {face(a, 'smile')}
                      <span className="nm">{a?.name ?? '?'}</span>
                    </span>
                    <span className="sc">{m.game === 'pool' || m.status === 'waiting' || m.status === 'ready' ? 'vs' : `${m.score_a}:${m.score_b}`}</span>
                    <span className={`side r ${cls(m.b_id)}`}>
                      <span className="nm">{m.bye ? 'Továbbjut' : b?.name ?? '?'}</span>
                      {face(b, 'nervous')}
                    </span>
                    {split && split.total > 0 && (
                      <span className="br-pre-vote">
                        <b>{split.a}</b>
                        <span className="br-vote-bar">
                          <span className="a" style={{ width: `${split.pctA}%` }} />
                        </span>
                        <b>{split.b}</b>
                      </span>
                    )}
                  </div>
                );
              };
            const pinned = early.filter((m) => m.status === 'live');
            const rest = early.filter((m) => m.status !== 'live');
            return (
              <>
                {pinned.length > 0 && <div className="br-pre-list pinned">{pinned.map(row)}</div>}
                <Pan>
                  <div className="br-pre-list">{rest.map(row)}</div>
                </Pan>
              </>
            );
          })()}
        </div>
      )}
      {Array.from({ length: rounds - start + 1 }, (_, i) => i + start).map((r) => {
        const made = all.filter((m) => m.round === r);
        // Rounds not created yet show empty boxes, as many as that round will have.
        const due = Math.ceil((perRound[r - 1] ?? 2) / 2);
        const list: XMatch[] = made.length
          ? made
          : Array.from({ length: due }, (_, i) => ({
              id: `ph-${game}-${r}-${i}`, game, round: r, slot: i, a_id: null, b_id: null, winner_id: null, score_a: 0, score_b: 0,
              status: 'waiting' as const, bye: false, started_at: null, finished_at: null,
            }));
        return (
          <div key={r} className="br-col">
            <div className="br-head">{roundLabel(r, rounds)}</div>
            <div className="br-body">
              {list.map((m) => (
                <div key={m.id} className={`br-cell${r > start ? ' in' : ''}${r < rounds || champ ? ' out' : ''}${r < rounds ? (m.slot % 2 === 0 ? ' top' : ' bot') : ''}`}>
                  <BracketBox match={m} data={data} next={m.id === firstReady} />
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {champ && (
        <div className="br-col champ">
          <div className="br-head">Bajnok</div>
          <div className="br-body">
            <div className="br-cell in">
              <div className="br-champ">
                <span className="br-trophy" aria-hidden="true">🏆</span>
                <PartyAvatar name={champ.name} src={champ.photo} className="br-champ-av" mood="laugh" />
                <b className="br-champ-nm">{champ.name}</b>
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="wl-mini-qr br-qr">
        <Qr url={phoneUrl()} />
        <span>Szállj be vagy tippelj</span>
      </div>
    </div>
  );
};

const LiveHalf: React.FC<{ game: Game; data: PartyData }> = ({ game, data }) => (
  <div className="wl-live">
    <Bracket game={game} data={data} />
  </div>
);

/** Where a reaction may rise: any bracket column except the live match's, so it stays readable. */
function reactionX(data: PartyData, game: Game): number {
  const rounds = roundsOf(data, game);
  const live = matchesOf(data, game).find((m) => m.status === 'live');
  if (!rounds || !live) return 6 + Math.random() * 84;
  const columns = rounds + (finalMatch(data, game)?.status === 'done' ? 1 : 0);
  const free = Array.from({ length: columns }, (_, i) => i).filter((i) => i !== live.round - 1);
  const k = free.length ? free[Math.floor(Math.random() * free.length)] : 0;
  return Math.min(88, ((k + 0.15 + Math.random() * 0.6) / columns) * 100);
}

/* ---------------------------------------------------------------- */
/* Tip kings, only when the organiser sends it                       */
/* ---------------------------------------------------------------- */

const TipsterBoard: React.FC<{ data: PartyData; burst: (x: number, y: number, n?: number) => void }> = ({ data, burst }) => {
  const list = data.tipsters.filter((t) => t.right_calls + t.wrong_calls > 0).slice(0, 10);
  useEffect(() => {
    const t = window.setTimeout(() => list.length && burst(0.5, 0.3, 160), 900);
    return () => window.clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length) return <div className="sh-moment"><div className="tk-empty">Még nincs lezárt meccs</div></div>;
  return (
    <div className="tk">
      <div className="tk-title">Tippkirályok 🔮</div>
      <ol className={`tk-list${list.length > 5 ? ' two' : ''}`}>
        {list.map((t, i) => (
          <li key={t.device_id} className={`tk-row${i === 0 ? ' first' : ''}`} style={{ animationDelay: `${300 + (list.length - 1 - i) * 220}ms` }}>
            <span className="tk-rk num">{i + 1}</span>
            <PartyAvatar name={t.name ?? '?'} src={t.photo} className="tk-av" mood="smile" />
            <span className="tk-nm">{t.name ?? 'Valaki'}</span>
            <span className="tk-sc">
              <b className="num">{t.right_calls}</b>
              <span className="num">talált, {t.wrong_calls} mellé</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
};

/* ---------------------------------------------------------------- */
/* Reactions floating up a half                                      */
/* ---------------------------------------------------------------- */

interface Floater {
  id: number;
  game: Game;
  emoji: string;
  name: string | null;
  x: number;
  dur: number;
}

const Floaters: React.FC<{ items: Floater[] }> = ({ items }) => (
  <div className="wl-rx" aria-hidden="true">
    {items.map((f) => (
      <span key={f.id} className="wl-rx-i" style={{ left: `${f.x}%`, animationDuration: `${f.dur}ms` }}>
        <span className="e">{f.emoji}</span>
        {f.name && <span className="n">{f.name}</span>}
      </span>
    ))}
  </div>
);

/* ---------------------------------------------------------------- */
/* Show moments                                                      */
/* ---------------------------------------------------------------- */

function cueDuration(cue: XCue): number {
  switch (cue.kind) {
    case 'draw': {
      const pairs = (cue.payload.pairs as { a: string | null; b: string | null }[] | undefined) ?? [];
      const n = pairs.reduce((sum, p) => sum + (p.a ? 1 : 0) + (p.b ? 1 : 0), 0);
      return 1200 + n * drawEvery(cue.game, n) + 6000;
    }
    case 'versus':
      return 6500;
    case 'callup':
      return 8000;
    case 'goal':
      return 5000;
    case 'upset':
      return 6500;
    case 'knockout':
      return 6000;
    case 'champion':
      return 15000;
    case 'tipsters':
      return 15000;
    default:
      return 0;
  }
}

const CueScene: React.FC<{ cue: XCue; data: PartyData; burst: (x: number, y: number, n?: number) => void }> = ({ cue, data, burst }) => {
  const p = cue.payload as Record<string, string | number | null | undefined | { a: string | null; b: string | null }[]>;
  const player = (key: string) => toShow(playerById(data, p[key] as string | null));
  const match = data.matches.find((m) => m.id === p.match) ?? null;
  switch (cue.kind) {
    case 'draw': {
      const raw = (p.pairs as { a: string | null; b: string | null }[] | undefined) ?? [];
      const pairs: DrawPair[] = raw
        .filter((r) => r.a)
        .map((r) => [toShow(playerById(data, r.a)), r.b ? toShow(playerById(data, r.b)) : null] as const);
      const order = pairs.flatMap(([a, b]) => (b ? [a, b] : [a]));
      return cue.game === 'pool' ? <PoolDraw players={order} pairs={pairs} burst={burst} /> : <FifaDraw players={order} pairs={pairs} burst={burst} />;
    }
    case 'versus': {
      const label = match ? `${roundLabel(match.round, roundsOf(data, cue.game))} ${GAME_INFO[cue.game].emoji}` : GAME_INFO[cue.game].title;
      return <Versus a={player('a')} b={player('b')} label={label} burst={burst} />;
    }
    case 'callup':
      return <CallUp a={player('a')} b={player('b')} game={cue.game} />;
    case 'goal': {
      const scorerIsA = match ? match.a_id === p.scorer : true;
      const sa = Number(p.score_a ?? 0);
      const sb = Number(p.score_b ?? 0);
      return <Goal scorer={player('scorer')} other={player('other')} game={cue.game} burst={burst} score={scorerIsA ? [sa, sb] : [sb, sa]} />;
    }
    case 'upset':
      return <Upset winner={player('winner')} loser={player('loser')} />;
    case 'knockout':
      return <KnockedOut player={player('player')} />;
    case 'champion':
      return <Champion player={player('player')} game={cue.game} burst={burst} />;
    case 'tipsters':
      return <TipsterBoard data={data} burst={burst} />;
    default:
      return null;
  }
};

/* ---------------------------------------------------------------- */
/* The wall                                                          */
/* ---------------------------------------------------------------- */

const STATUS_LABEL = { signup: 'Jelentkezés', live: 'Élőben', done: 'Vége' } as const;

/** `?sim=20` plays a pretend tournament in this tab only (see demoParty). */
const SIM = Number(new URLSearchParams(window.location.search).get('sim')) || 0;

export const WallApp: React.FC = () => {
  const live = usePartyData();
  const pushCueRef = useRef<(cue: XCue) => void>(() => undefined);
  const addReactionRef = useRef<(r: Reaction) => void>(() => undefined);
  const sim = useDemoParty(SIM, (c) => pushCueRef.current(c), (r) => addReactionRef.current(r));
  const data = SIM ? sim ?? { ...live, players: [], matches: [], votes: [], tipsters: [], games: { fifa: 'signup', pool: 'signup' }, late: { fifa: false, pool: false } } : live;
  const now = useNow(1000);
  const dataRef = useRef(data);
  dataRef.current = data;
  const confetti = useRef<ConfettiHandle>(null);
  const burst = useCallback((x: number, y: number, n?: number) => confetti.current?.burst(x, y, n), []);

  useEffect(() => {
    document.documentElement.style.background = '#0EA650';
    document.body.style.background = '#0EA650';
    document.body.style.margin = '0';
    document.body.style.overflow = 'hidden';
  }, []);

  /* Newcomers pop for a few seconds; whoever was there on load does not. */
  const known = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!data.ready) return;
    const ids = data.players.filter((p) => p.game !== 'tip').map((p) => p.id);
    if (!known.current) {
      known.current = new Set(ids);
      return;
    }
    const added = ids.filter((id) => !known.current!.has(id));
    if (!added.length) return;
    added.forEach((id) => known.current!.add(id));
    setFresh((f) => new Set([...f, ...added]));
    burst(0.5, 0.35, 90);
    const t = window.setTimeout(() => setFresh((f) => new Set([...f].filter((id) => !added.includes(id)))), 4500);
    return () => window.clearTimeout(t);
  }, [data.ready, data.players, burst]);

  /* Show moments: one at a time, in the order the server wrote them. */
  const [queue, setQueue] = useState<XCue[]>([]);
  const pushCue = (cue: XCue) => {
    // Fun polls are switched off; old cues of that kind are ignored.
    if (cue.kind === 'poll' || cueDuration(cue) === 0) return;
    setQueue((q) => [...q, cue]);
  };
  pushCueRef.current = pushCue;
  useCues((cue) => {
    if (!SIM) pushCue(cue);
  });
  const current = queue[0] ?? null;
  useEffect(() => {
    if (!current) return;
    // A long backlog plays a little quicker so the wall catches up.
    const ms = cueDuration(current) * (queue.length > 3 ? 0.6 : 1);
    const t = window.setTimeout(() => setQueue((q) => q.slice(1)), ms);
    return () => window.clearTimeout(t);
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Reactions from phones. */
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const floaterId = useRef(0);
  const addReaction = (r: Reaction) => {
    if (r.game !== 'fifa' && r.game !== 'pool') return;
    const emoji = REACTIONS.find((x) => x.kind === r.kind)?.emoji;
    if (!emoji) return;
    const id = ++floaterId.current;
    const dur = 3600 + Math.random() * 1800;
    const x = reactionX(dataRef.current, r.game);
    setFloaters((list) => [...list.slice(-39), { id, game: r.game, emoji, name: r.name, x, dur }]);
    window.setTimeout(() => setFloaters((list) => list.filter((f) => f.id !== id)), dur + 100);
  };
  addReactionRef.current = addReaction;
  useReactions((r) => {
    if (!SIM) addReaction(r);
  });

  /* Fullscreen, test moment, idle cursor, screen kept awake. */
  const [idle, setIdle] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    let idleTimer = window.setTimeout(() => setIdle(true), 3000);
    let hintTimer = 0;
    const toggleFull = () => {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      else void document.documentElement.requestFullscreen().catch(() => undefined);
    };
    const onMove = () => {
      setIdle(false);
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => setIdle(true), 3000);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') toggleFull();
      else if (e.key === 't' || e.key === 'T') {
        const d = dataRef.current;
        const game = GAMES.find((g) => playersOf(d, g).length >= 2) ?? 'fifa';
        const [a, b] = playersOf(d, game);
        setQueue((q) => [
          ...q,
          { id: -Date.now(), game, kind: 'versus', payload: { a: a?.id ?? null, b: b?.id ?? null }, created_at: new Date().toISOString() },
        ]);
        setHint('Próba: párosítás');
      } else if (e.key === 'k' || e.key === 'K') {
        setQueue((q) => [...q, { id: -Date.now(), game: 'fifa', kind: 'tipsters', payload: {}, created_at: new Date().toISOString() }]);
        setHint('Próba: tippkirályok');
      } else if (e.key === 'c' || e.key === 'C') {
        burst(0.5, 0.4, 200);
      } else return;
      window.clearTimeout(hintTimer);
      hintTimer = window.setTimeout(() => setHint(null), 1800);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('keydown', onKey);
    window.addEventListener('dblclick', toggleFull);
    return () => {
      window.clearTimeout(idleTimer);
      window.clearTimeout(hintTimer);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('dblclick', toggleFull);
    };
  }, [burst]);

  useEffect(() => {
    type Lock = { release: () => Promise<void> };
    let lock: Lock | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<Lock> } };
    const grab = () => {
      if (document.visibilityState === 'visible' && nav.wakeLock) void nav.wakeLock.request('screen').then((l) => (lock = l)).catch(() => undefined);
    };
    grab();
    document.addEventListener('visibilitychange', grab);
    return () => {
      document.removeEventListener('visibilitychange', grab);
      void lock?.release().catch(() => undefined);
    };
  }, []);

  const clock = new Date(now).toLocaleTimeString('hu-HU', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className={`ds wall split${idle ? ' idle' : ''}`}>
      <Snow />
      <div className="wl-screen">
        <header className="w-top">
          <img className="logo" src="/party/logo-white.png" alt="Simon's Burger" />
          <h1 className="w-title">Karácsonyi bajnokságok</h1>
          <div className="wl-clock num">{clock}</div>
        </header>

        <div className="wl-halves">
          {GAMES.map((game) => {
            const status = data.games[game];
            return (
              <section key={game} className={`wl-half ${game}`}>
                <div className="wl-half-head">
                  <span className="emo" aria-hidden="true">{GAME_INFO[game].emoji}</span>
                  <h2>{GAME_INFO[game].title}</h2>
                  <span className={`w-pill${status === 'live' ? ' live' : ''}`}>{STATUS_LABEL[status]}</span>
                </div>
                {!data.ready ? (
                  <div className="w-card wl-loading">Betöltés…</div>
                ) : status === 'signup' ? (
                  <SignupHalf game={game} data={data} now={now} fresh={fresh} />
                ) : (
                  <LiveHalf game={game} data={data} />
                )}
                <Floaters items={floaters.filter((f) => f.game === game)} />
              </section>
            );
          })}
        </div>

      </div>

      {current && (
        <div className="wl-cue">
          <div key={current.id} className="w-screen enter">
            <header className="w-top">
              <img className="logo" src="/party/logo-white.png" alt="Simon's Burger" />
              <h1 className="w-title">
                {current.kind === 'tipsters' ? (
                  'Karácsonyi bajnokságok'
                ) : (
                  <>
                    <span className="emo" aria-hidden="true">{GAME_INFO[current.game].emoji}</span>
                    {GAME_INFO[current.game].title}
                  </>
                )}
              </h1>
              <div className="wl-clock num">{clock}</div>
            </header>
            <main className="sh-main">
              <CueScene cue={current} data={data} burst={burst} />
            </main>
            <footer className="w-foot" />
          </div>
        </div>
      )}

      {!data.online && <span className="w-pill err wl-offline">Nincs kapcsolat, újrapróbálom</span>}
      {hint && <div className="w-keys">{hint}</div>}
      <Confetti ref={confetti} />
    </div>
  );
};
