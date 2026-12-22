import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  activePoll,
  countdownTo,
  finalMatch,
  Game,
  GAME_INFO,
  GAMES,
  liveMatch,
  maybePoll,
  PARTY_STARTS_AT,
  PartyData,
  phoneUrl,
  playerById,
  playersOf,
  pollSplit,
  REACTIONS,
  roundLabel,
  roundsOf,
  upcomingMatches,
  useCues,
  useNow,
  usePartyData,
  useReactions,
  voteSplit,
  votingOpen,
  XCue,
  XMatch,
  XPlayer,
  XPoll,
} from '../api';
import { Confetti, ConfettiHandle, Snow } from '../effects';
import { PartyAvatar } from '../PartyAvatar';
import { CallUp, Champion, drawEvery, DrawPair, FifaDraw, Goal, KnockedOut, PoolDraw, ShowPlayer, Upset, Versus } from '../show/ShowScenes';
import '../party.css';
import '../party-wall.css';
import '../show/party-show.css';
import './wall.css';

/**
 * The LED wall: FIFA on the left, pool on the right, all night long.
 * Sign-up QR codes first, then the live match with the crowd's tips, the next
 * match and the fun polls. Show moments play full screen as the server writes
 * them (draw, kick-off, goal, upset, knockout, champion).
 *
 * Keys: Enter or double-click fullscreen, T plays a test moment.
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
  const countdown = countdownTo(PARTY_STARTS_AT, now);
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
          <div className="wl-cta">
            <span className="wl-when">{countdown ? `Kezdés ${countdown} múlva` : 'Hamarosan sorsolás 🎲'}</span>
          </div>
        </div>
      </div>
      <div className="w-card wl-ents">
        {players.length === 0 ? (
          <div className="w-empty">Még senki. Légy te az első 👀</div>
        ) : (
          <Pan>
            <div className={`wl-ent-grid${players.length > 12 ? ' dense' : ''}${players.length > 24 ? ' tiny' : ''}`}>
              {players.map((p) => (
                <div key={p.id} className={`wl-ent${fresh.has(p.id) ? ' fresh' : ''}`}>
                  <PartyAvatar name={p.name} src={p.photo} />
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
/* Live half                                                         */
/* ---------------------------------------------------------------- */

const Side: React.FC<{ player: XPlayer | null; right?: boolean; winner?: boolean }> = ({ player, right, winner }) => (
  <div className={`wl-side${right ? ' r' : ''}${winner ? ' win' : ''}`}>
    <PartyAvatar name={player?.name ?? '?'} src={player?.photo ?? null} className="wl-side-av" />
    <span className="wl-side-nm">{player?.name ?? '?'}</span>
  </div>
);

const MatchCard: React.FC<{ game: Game; match: XMatch; data: PartyData; now: number; next?: boolean }> = ({ game, match, data, now, next }) => {
  const a = playerById(data, match.a_id);
  const b = playerById(data, match.b_id);
  const split = voteSplit(data, match);
  const open = votingOpen(match, now);
  const live = match.status === 'live';
  return (
    <div className={`w-card wl-match${live ? ' live' : ''}`}>
      <div className="wl-match-head">
        <span className={`w-pill${live ? ' live' : ' soft'}`}>{live ? 'Élőben' : next ? 'Következik' : 'Várakozik'}</span>
        <span className="wl-round">{roundLabel(match.round, roundsOf(data, game))}</span>
      </div>
      <div className="wl-match-row">
        <Side player={a} />
        <span key={`${match.score_a}:${match.score_b}`} className={`wl-score num${live ? ' pop' : ''}`}>
          {live ? `${match.score_a} : ${match.score_b}` : 'vs'}
        </span>
        <Side player={b} right />
      </div>
      <div className="wl-bar" aria-label="Tippek aránya">
        <span className="a" style={{ width: `${split.total ? split.pctA : 50}%` }}>
          <b className="num">{split.total ? `${split.pctA}%` : ''}</b>
          <span className="num">{split.a} tipp</span>
        </span>
        <span className="b">
          <span className="num">{split.b} tipp</span>
          <b className="num">{split.total ? `${100 - split.pctA}%` : ''}</b>
        </span>
      </div>
      <div className="wl-tipline">{open ? 'Ki nyer? Tippelj a telefonodon 📱' : 'Tippelés lezárva 🔒'}</div>
    </div>
  );
};

const SmallMatch: React.FC<{ game: Game; match: XMatch; data: PartyData }> = ({ game, match, data }) => {
  const a = playerById(data, match.a_id);
  const b = playerById(data, match.b_id);
  return (
    <div className="w-card wl-small">
      <span className="wl-small-t">Utána jön, {roundLabel(match.round, roundsOf(data, game)).toLowerCase()}</span>
      <div className="wl-small-row">
        <PartyAvatar name={a?.name ?? '?'} src={a?.photo ?? null} />
        <span className="nm">{a?.name ?? '?'}</span>
        <span className="vs">vs</span>
        <span className="nm r">{b?.name ?? '?'}</span>
        <PartyAvatar name={b?.name ?? '?'} src={b?.photo ?? null} />
      </div>
    </div>
  );
};

const PollCard: React.FC<{ poll: XPoll; data: PartyData; now: number }> = ({ poll, data, now }) => {
  const { counts, total } = pollSplit(data, poll);
  const left = Math.max(0, Math.ceil((Date.parse(poll.closes_at) - now) / 1000));
  const top = Math.max(...counts);
  return (
    <div key={poll.id} className="w-card wl-poll">
      <div className="wl-poll-head">
        <span className="w-pill amber">Szavazás 🗳️</span>
        <span className="wl-poll-left num">még {left} mp</span>
      </div>
      <b className="wl-poll-q">{poll.question}</b>
      <div className="wl-poll-opts">
        {poll.options.map((option, i) => {
          const pct = total ? Math.round((counts[i] / total) * 100) : 0;
          return (
            <div key={i} className={`wl-opt${total && counts[i] === top ? ' lead' : ''}`}>
              <span className="wl-opt-fill" style={{ width: `${pct}%` }} />
              <span className="wl-opt-t">{option}</span>
              <span className="wl-opt-n num">{counts[i]}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const LiveHalf: React.FC<{ game: Game; data: PartyData; now: number }> = ({ game, data, now }) => {
  const live = liveMatch(data, game);
  const upcoming = upcomingMatches(data, game);
  const main = live ?? upcoming[0] ?? null;
  const after = live ? upcoming[0] : upcoming[1];
  const poll = activePoll(data, game, now);
  return (
    <div className="wl-live">
      {main ? (
        <MatchCard game={game} match={main} data={data} now={now} next={!live} />
      ) : (
        <div className="w-card wl-match wl-wait">
          <b>A következő párosra várunk ⏳</b>
        </div>
      )}
      <div className={`wl-live-bottom${poll ? ' polling' : ''}`}>
        {poll ? <PollCard poll={poll} data={data} now={now} /> : after ? <SmallMatch game={game} match={after} data={data} /> : <div />}
        {!poll && (
          <div className="w-card wl-mini-qr">
            <Qr url={phoneUrl()} />
            <span>Tippelj te is</span>
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------------------------------------------------------------- */
/* Done half                                                         */
/* ---------------------------------------------------------------- */

const DoneHalf: React.FC<{ game: Game; data: PartyData }> = ({ game, data }) => {
  const final = finalMatch(data, game);
  const champ = playerById(data, final?.winner_id);
  const runner = final ? playerById(data, final.winner_id === final.a_id ? final.b_id : final.a_id) : null;
  const score = final ? (final.winner_id === final.a_id ? `${final.score_a} : ${final.score_b}` : `${final.score_b} : ${final.score_a}`) : '';
  return (
    <div className="w-card wl-done">
      <span className="wl-done-trophy" aria-hidden="true">🏆</span>
      <PartyAvatar name={champ?.name ?? '?'} src={champ?.photo ?? null} className="wl-done-av" />
      <b className="wl-done-name">{champ?.name ?? 'Bajnok'}</b>
      <span className="wl-done-s">{game === 'fifa' ? 'A 2026-os FIFA bajnok' : 'A 2026-os biliárdbajnok'}</span>
      {runner && (
        <span className="wl-done-f">
          A döntőben {runner.name} ellen, <span className="num">{score}</span>
        </span>
      )}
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
    default:
      return null;
  }
};

/* ---------------------------------------------------------------- */
/* The wall                                                          */
/* ---------------------------------------------------------------- */

const STATUS_LABEL = { signup: 'Jelentkezés', live: 'Élőben', done: 'Vége' } as const;

export const WallApp: React.FC = () => {
  const data = usePartyData();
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
  useCues((cue) => {
    if (cue.kind === 'poll') return;
    setQueue((q) => [...q, cue]);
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
  useReactions((r) => {
    if (r.game !== 'fifa' && r.game !== 'pool') return;
    const emoji = REACTIONS.find((x) => x.kind === r.kind)?.emoji;
    if (!emoji) return;
    const id = ++floaterId.current;
    const dur = 3600 + Math.random() * 1800;
    setFloaters((list) => [...list.slice(-39), { id, game: r.game, emoji, name: r.name, x: 6 + Math.random() * 84, dur }]);
    window.setTimeout(() => setFloaters((list) => list.filter((f) => f.id !== id)), dur + 100);
  });

  /* The server decides when a fun poll pops up; the wall just asks now and then. */
  useEffect(() => {
    const t = window.setInterval(() => {
      for (const game of GAMES) if (dataRef.current.games[game] === 'live') void maybePoll(game).catch(() => undefined);
    }, 30_000);
    return () => window.clearInterval(t);
  }, []);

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

  const tipsters = data.tipsters.filter((t) => t.right_calls + t.wrong_calls > 0).slice(0, 5);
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
                ) : status === 'live' ? (
                  <LiveHalf game={game} data={data} now={now} />
                ) : (
                  <DoneHalf game={game} data={data} />
                )}
                <Floaters items={floaters.filter((f) => f.game === game)} />
              </section>
            );
          })}
        </div>

        {tipsters.length > 0 && (
          <footer className="wl-tips">
            <span className="wl-tips-t">Tippkirályok 🔮</span>
            {tipsters.map((t, i) => (
              <span key={t.device_id} className={`wl-tip${i === 0 ? ' first' : ''}`}>
                <span className="rk num">{i + 1}</span>
                <PartyAvatar name={t.name ?? '?'} src={t.photo} />
                <span className="nm">{t.name ?? '?'}</span>
                <span className="sc num">
                  {t.right_calls} jó, {t.wrong_calls} rossz
                </span>
              </span>
            ))}
          </footer>
        )}
      </div>

      {current && (
        <div className="wl-cue">
          <div key={current.id} className="w-screen enter">
            <header className="w-top">
              <img className="logo" src="/party/logo-white.png" alt="Simon's Burger" />
              <h1 className="w-title">
                <span className="emo" aria-hidden="true">{GAME_INFO[current.game].emoji}</span>
                {GAME_INFO[current.game].title}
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
