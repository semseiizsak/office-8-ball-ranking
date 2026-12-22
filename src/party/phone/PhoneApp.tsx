import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  countdownTo,
  canJoin,
  claimProfile,
  errorText,
  finalMatch,
  Game,
  GAME_INFO,
  GAMES,
  joinGame,
  leaveGame,
  liveMatch,
  matchesOf,
  PARTY_STARTS_AT,
  PartyData,
  playerById,
  playersOf,
  REACTIONS,
  roundLabel,
  roundsOf,
  sendReaction,
  upcomingMatches,
  usePartyData,
  useNow,
  vote,
  voteSplit,
  votingOpen,
  whoami,
  XMatch,
  XPlayer,
} from '../api';
import { Avatar, Icon, Logo, matchPlayers, squarePhoto } from './ui';

const isGame = (v: string | null): v is Game => v === 'fifa' || v === 'pool';

export const PhoneApp: React.FC = () => {
  const data = usePartyData();
  const now = useNow(1000);
  const [device, setDevice] = useState<string | null>(null);
  const [deviceError, setDeviceError] = useState('');
  const urlGame = new URLSearchParams(window.location.search).get('game');
  const [tab, setTab] = useState<Game>(isGame(urlGame) ? urlGame : 'fifa');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    document.title = 'Karácsonyi bajnokság';
    let alive = true;
    const ask = () =>
      whoami()
        .then((id) => alive && setDevice(id))
        .catch((e) => {
          if (!alive) return;
          setDeviceError(errorText(e));
          window.setTimeout(ask, 3000);
        });
    void ask();
    return () => {
      alive = false;
    };
  }, []);

  const mine = useMemo(() => data.players.filter((p) => p.device_id === device), [data.players, device]);
  const me = mine.find((p) => p.game !== 'tip') ?? mine[0] ?? null;

  if (!data.ready || !device) {
    return (
      <div className="xp">
        <header className="xp-top">
          <Logo />
        </header>
        <div className="xp-body">
          {deviceError || !data.online ? (
            <div className="alert dk" role="status">
              <Icon n="wifi-slash" />
              <div className="tx">
                <b>Nincs kapcsolat</b>
                Próbálkozunk újra.
              </div>
            </div>
          ) : (
            <>
              <span className="sk" style={{ height: 32, width: '60%' }} />
              <span className="sk" style={{ height: 220 }} />
              <span className="sk" style={{ height: 120 }} />
            </>
          )}
        </div>
      </div>
    );
  }

  if (!me || adding) {
    return (
      <JoinScreen
        data={data}
        device={device}
        mine={mine}
        initial={isGame(urlGame) ? urlGame : null}
        onCancel={me ? () => setAdding(false) : null}
        onDone={(g) => {
          if (g !== 'tip') setTab(g);
          setAdding(false);
        }}
        onClaimed={(id) => {
          setDevice(id);
          setAdding(false);
        }}
      />
    );
  }

  return (
    <div className="xp">
      <header className="xp-top">
        <Logo />
        <span className="grow" />
        <Avatar player={me} size="sm" />
      </header>
      <div className="xp-body">
        <div className="seg c" role="group" aria-label="Bajnokság" style={{ alignSelf: 'stretch' }}>
          {GAMES.map((g) => (
            <button key={g} type="button" aria-pressed={tab === g} onClick={() => setTab(g)} style={{ flex: 1 }}>
              {GAME_INFO[g].short} {GAME_INFO[g].emoji}
            </button>
          ))}
        </div>
        {!data.online && (
          <div className="alert dk" role="status">
            <Icon n="wifi-slash" />
            <div className="tx">
              <b>Nincs kapcsolat</b>
              Amint visszajön, frissítünk.
            </div>
          </div>
        )}
        <MyTips data={data} device={device} />
        <GameView data={data} game={tab} device={device} mine={mine} now={now} onJoin={() => setAdding(true)} />
      </div>
      <Reactions game={tab} name={me.name} />
    </div>
  );
};

/* ---------------------------------------------------------------- */
/* Sign-up                                                           */
/* ---------------------------------------------------------------- */

const JoinScreen: React.FC<{
  data: PartyData;
  device: string;
  mine: XPlayer[];
  initial: Game | null;
  onCancel: (() => void) | null;
  onDone: (game: Game | 'tip') => void;
  onClaimed: (device: string) => void;
}> = ({ data, device, mine, initial, onCancel, onDone, onClaimed }) => {
  const [picking, setPicking] = useState(false);
  if (picking) return <PickProfile data={data} device={device} onBack={() => setPicking(false)} onClaimed={onClaimed} />;
  return <NewProfile data={data} mine={mine} initial={initial} onCancel={onCancel} onDone={onDone} onPick={mine.length ? null : () => setPicking(true)} />;
};

/** Someone already in (signed up on another phone, or the phone lost its data) picks themselves. */
const PickProfile: React.FC<{ data: PartyData; device: string; onBack: () => void; onClaimed: (device: string) => void }> = ({
  data,
  device,
  onBack,
  onClaimed,
}) => {
  const [chosen, setChosen] = useState<XPlayer | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // One row per person: their game entry if they have one, else the cheering one.
  const people = useMemo(() => {
    const byDevice = new Map<string, XPlayer>();
    for (const p of data.players) {
      if (p.device_id === device) continue;
      const seen = byDevice.get(p.device_id);
      if (!seen || (seen.game === 'tip' && p.game !== 'tip')) byDevice.set(p.device_id, p);
    }
    return [...byDevice.values()].sort((a, b) => a.name.localeCompare(b.name, 'hu'));
  }, [data.players, device]);
  const gamesOf = (p: XPlayer) =>
    data.players
      .filter((x) => x.device_id === p.device_id && x.game !== 'tip')
      .map((x) => GAME_INFO[x.game as Game].short)
      .join(' és ') || 'Szurkoló';

  return (
    <div className="xp">
      <header className="xp-top">
        <button className="ib wt" type="button" aria-label="Vissza" onClick={chosen ? () => setChosen(null) : onBack}>
          <Icon n="caret-left" />
        </button>
      </header>
      <div className="xp-body">
        <h1 className="xp-title">{chosen ? 'Ez vagy te?' : 'Válaszd ki magad'}</h1>
        {chosen ? (
          <div className="card xp-center" style={{ alignItems: 'center' }}>
            <Avatar player={chosen} size="xl" />
            <b style={{ fontSize: 20, fontWeight: 900 }}>{chosen.name}</b>
            <p className="lbl">{gamesOf(chosen)}</p>
            {error && <p className="lbl" style={{ color: 'var(--red)' }}>{error}</p>}
            <button
              className={`btn p lg full${busy ? ' loading' : ''}`}
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  onClaimed(await claimProfile(chosen.id));
                } catch (e) {
                  setError(errorText(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Igen, ez vagyok
            </button>
            <button className="btn g full" type="button" onClick={() => setChosen(null)}>
              Mégse
            </button>
          </div>
        ) : people.length === 0 ? (
          <div className="card">
            <div className="empty">
              <b>Még nincs kit választani</b>
              <p>Lépj vissza, és csinálj egy profilt.</p>
            </div>
          </div>
        ) : (
          <div className="card" style={{ padding: 8, gap: 0 }}>
            <div className="list">
              {people.map((p) => (
                <button key={p.id} type="button" className="li" onClick={() => setChosen(p)}>
                  <Avatar player={p} size="sm" />
                  <span className="tx">
                    <b>{p.name}</b>
                    <span>{gamesOf(p)}</span>
                  </span>
                  <Icon n="caret-right" className="mute" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const NewProfile: React.FC<{
  data: PartyData;
  mine: XPlayer[];
  initial: Game | null;
  onCancel: (() => void) | null;
  onDone: (game: Game | 'tip') => void;
  onPick: (() => void) | null;
}> = ({ data, mine, initial, onCancel, onDone, onPick }) => {
  const known = mine.find((p) => p.photo) ?? mine[0] ?? null;
  const open = GAMES.filter((g) => canJoin(data, g) && !mine.some((p) => p.game === g));
  const [name, setName] = useState(known?.name ?? '');
  const [photo, setPhoto] = useState<string | null>(known?.photo ?? null);
  const [picked, setPicked] = useState<Game[]>(initial && open.includes(initial) ? [initial] : open.length === 1 ? open : []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPhoto(await squarePhoto(file));
      setError('');
    } catch {
      setError('A kép nem sikerült. Próbáld újra.');
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!photo) return setError('Csinálj egy szelfit, így ismernek fel a falon.');
    if (!name.trim()) return setError('Írd be a neved.');
    const targets: (Game | 'tip')[] = picked.length ? picked : ['tip'];
    setBusy(true);
    setError('');
    try {
      for (const g of targets) await joinGame(g, name.trim(), photo);
      onDone(targets[0]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const allClosed = open.length === 0;
  const countdown = countdownTo(PARTY_STARTS_AT, Date.now());

  return (
    <div className="xp">
      <header className="xp-top">
        {onCancel ? (
          <button className="ib wt" type="button" aria-label="Vissza" onClick={onCancel}>
            <Icon n="caret-left" />
          </button>
        ) : (
          <Logo />
        )}
      </header>
      <form className="xp-body" onSubmit={submit} noValidate>
        <div>
          <h1 className="xp-title">Karácsonyi bajnokság</h1>
          <p className="xp-sub">
            {allClosed
              ? 'A sorsolás megvolt, de szurkolóként még beszállhatsz és tippelhetsz.'
              : countdown
                ? `FIFA és biliárd, egyenes kieséssel. Kezdés ${countdown} múlva.`
                : 'FIFA és biliárd, egyenes kieséssel.'}
          </p>
        </div>

        <div className="card">
          <div className={`xp-shot${tried && !photo ? ' err' : ''}`}>
            <button type="button" className="xp-shot-btn" aria-label={photo ? 'Új kép' : 'Szelfi készítése'} onClick={() => fileRef.current?.click()}>
              {photo ? <img src={photo} alt="" /> : <Icon n="camera" />}
              <span className="xp-shot-plus">
                <Icon n={photo ? 'arrows-clockwise' : 'plus'} />
              </span>
            </button>
            <span className="lbl">{photo ? 'Koppints, ha újat csinálnál' : 'Szelfi, ez kerül a falra'}</span>
            <input ref={fileRef} type="file" accept="image/*" capture="user" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
          </div>

          <label className="field">
            <span className="lbl">Neved</span>
            <span className={`inp${tried && !name.trim() ? ' err' : ''}`}>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} autoComplete="given-name" placeholder="Ahogy a falon látni akarod" />
            </span>
          </label>

          {!allClosed && (
            <div className="field">
              <span className="lbl">Mivel indulsz?</span>
              <div className="chips" role="group" aria-label="Bajnokságok">
                {open.map((g) => {
                  const on = picked.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      className="chip"
                      aria-pressed={on}
                      style={on ? { background: 'var(--green)', color: '#fff' } : undefined}
                      onClick={() => setPicked((p) => (on ? p.filter((x) => x !== g) : [...p, g]))}
                    >
                      {on && <Icon n="check" />}
                      {GAME_INFO[g].short} {GAME_INFO[g].emoji}
                    </button>
                  );
                })}
              </div>
              <span className="lbl">{picked.length ? 'Mindkettőre is jelentkezhetsz.' : 'Ha egyiket sem választod, szurkolóként tippelsz.'}</span>
            </div>
          )}
        </div>

        {error && (
          <div className="alert er" role="alert">
            <Icon n="warning-circle" />
            <div className="tx">{error}</div>
          </div>
        )}

        <button className={`btn p lg full${busy ? ' loading' : ''}`} type="submit" disabled={busy}>
          {busy ? 'Pillanat' : picked.length ? 'Jelentkezem' : 'Beszállok szurkolóként'}
        </button>
        {onPick && (
          <button className="btn s lg full" type="button" onClick={onPick}>
            Már bent vagyok, kiválasztom magam
          </button>
        )}
      </form>
    </div>
  );
};

/* ---------------------------------------------------------------- */
/* Per game                                                          */
/* ---------------------------------------------------------------- */

const GameView: React.FC<{ data: PartyData; game: Game; device: string; mine: XPlayer[]; now: number; onJoin: () => void }> = ({
  data,
  game,
  device,
  mine,
  now,
  onJoin,
}) => {
  const status = data.games[game];
  const entry = mine.find((p) => p.game === game) ?? null;
  const players = playersOf(data, game);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (status === 'signup') {
    return (
      <>
        <div className="card">
          <div className="row-f">
            <div className="grow">
              <b style={{ fontSize: 17, fontWeight: 500 }}>{GAME_INFO[game].title}</b>
              <p className="lbl">{GAME_INFO[game].pitch}</p>
            </div>
            <span className={`pill ${entry ? 'ok' : 'nt'}`}>
              {entry && <Icon n="check" />}
              {entry ? 'Bent vagy' : `${players.length} jelentkező`}
            </span>
          </div>
          <p className="xp-sub">A sorsolás a buli elején lesz, a falon élőben. Addig tippelni még nem lehet.</p>
          {entry ? (
            <button
              className={`btn s full${busy ? ' loading' : ''}`}
              type="button"
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await leaveGame(entry.id);
                } catch (e) {
                  setError(errorText(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Visszavonom a jelentkezést
            </button>
          ) : (
            <button className="btn p full" type="button" onClick={onJoin}>
              Jelentkezem erre is
            </button>
          )}
          {error && <p className="lbl" style={{ color: 'var(--red)' }}>{error}</p>}
        </div>
        <Entrants players={players} />
      </>
    );
  }

  const live = liveMatch(data, game);
  const upcoming = upcomingMatches(data, game);
  const lateJoin = !entry && canJoin(data, game) ? (
    <div className="card">
      <div className="row-f">
        <b className="grow" style={{ fontWeight: 500 }}>Még beszállhatsz</b>
        <span className="pill nt">{GAME_INFO[game].short}</span>
      </div>
      <p className="xp-sub">A bajnokság már megy, de még be tudunk sorolni a következő szabad helyre.</p>
      <button className="btn p full" type="button" onClick={onJoin}>
        Jelentkezem
      </button>
    </div>
  ) : null;
  const final = finalMatch(data, game);
  const champion = status === 'done' && final ? playerById(data, final.winner_id) : null;

  return (
    <>
      {champion && (
        <div className="card xp-center" style={{ alignItems: 'center' }}>
          <span className="pill ok">
            <Icon n="trophy" />
            Bajnok
          </span>
          <Avatar player={champion} size="xl" />
          <b style={{ fontSize: 22, fontWeight: 900 }}>{champion.name}</b>
          <p className="xp-sub">{game === 'fifa' ? 'A 2026-os FIFA bajnok.' : 'A 2026-os biliárdbajnok.'}</p>
        </div>
      )}
      {lateJoin}
      {live && <MatchCard data={data} match={live} device={device} mine={mine} now={now} title="Most megy" />}
      {upcoming.slice(0, 3).map((m, i) => (
        <MatchCard key={m.id} data={data} match={m} device={device} mine={mine} now={now} title={i === 0 && !live ? 'Következik' : 'Utána'} />
      ))}
      {!champion && !live && upcoming.length === 0 && (
        <div className="card">
          <div className="empty">
            <span className="ill">
              <Icon n="hourglass" />
            </span>
            <b>Mindjárt jön a következő meccs</b>
            <p>Amint kiderül, ki ki ellen játszik, itt tippelhetsz.</p>
          </div>
        </div>
      )}
      <Bracket data={data} game={game} />
    </>
  );
};

const Entrants: React.FC<{ players: XPlayer[] }> = ({ players }) =>
  players.length ? (
    <div className="card" style={{ padding: 8, gap: 0 }}>
      <div className="list">
        {players.map((p) => (
          <div key={p.id} className="li">
            <Avatar player={p} size="sm" />
            <span className="tx">
              <b>{p.name}</b>
            </span>
          </div>
        ))}
      </div>
    </div>
  ) : (
    <div className="card">
      <div className="empty">
        <span className="ill">
          <Icon n="user-plus" />
        </span>
        <b>Még senki</b>
        <p>Légy te az első.</p>
      </div>
    </div>
  );

/* ---------------------------------------------------------------- */
/* Tipping                                                           */
/* ---------------------------------------------------------------- */

const MatchCard: React.FC<{ data: PartyData; match: XMatch; device: string; mine: XPlayer[]; now: number; title: string }> = ({
  data,
  match,
  device,
  mine,
  now,
  title,
}) => {
  const { a, b } = matchPlayers(data, match);
  const split = voteSplit(data, match);
  const myVote = data.votes.find((v) => v.match_id === match.id && v.device_id === device) ?? null;
  const own = mine.some((p) => p.id === match.a_id || p.id === match.b_id);
  const open = votingOpen(match, now);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const rounds = roundsOf(data, match.game);

  const pick = async (id: string) => {
    setBusy(id);
    setError('');
    try {
      await vote(match.id, id);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const closesIn =
    match.status === 'live' && match.started_at ? Math.max(0, Math.ceil((Date.parse(match.started_at) + 180_000 - now) / 1000)) : null;

  return (
    <div className="card">
      <div className="row-f">
        <b className="grow" style={{ fontWeight: 500 }}>{title}</b>
        <span className={`pill ${match.status === 'live' ? 'ok' : 'nt'}`}>{roundLabel(match.round, rounds)}</span>
      </div>
      <div className="xp-vs">
        <div className="xp-side">
          <Avatar player={a} size="xl" />
          <b>{a?.name ?? '?'}</b>
        </div>
        {match.status === 'live' && match.game === 'fifa' ? (
          <span className="xp-score">
            {match.score_a}:{match.score_b}
          </span>
        ) : (
          <span className="xp-mid">vs</span>
        )}
        <div className="xp-side">
          <Avatar player={b} size="xl" />
          <b>{b?.name ?? '?'}</b>
        </div>
      </div>
      {split.total > 0 && (
        <div className="prog-row">
          <div className="xp-split" aria-label={`${split.a} tipp ${a?.name ?? ''}, ${split.b} tipp ${b?.name ?? ''}`}>
            <span className="a" style={{ width: `${split.pctA}%` }} />
            <span className="b" style={{ width: `${100 - split.pctA}%` }} />
          </div>
          <div className="xp-split-l">
            <span>{split.a} tipp</span>
            <span>{split.b} tipp</span>
          </div>
        </div>
      )}
      {own ? (
        <p className="lbl">Ez a te meccsed. Hajrá.</p>
      ) : open && a && b ? (
        <>
          <div className="xp-picks">
            {[a, b].map((p) => {
              const chosen = myVote?.pick_id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={`btn ${chosen ? 'p' : 's'}${busy === p.id ? ' loading' : ''}`}
                  aria-pressed={chosen}
                  onClick={() => void pick(p.id)}
                >
                  {chosen && <Icon n="check" />}
                  <span className="t">{p.name}</span>
                </button>
              );
            })}
          </div>
          <p className="lbl">
            {myVote ? 'Tippeltél. Még átírhatod.' : 'Ki nyer? Csak a jó tipp számít a rangsorban.'}
            {closesIn !== null ? ` A tippelés ${closesIn} mp múlva zárul.` : ''}
          </p>
        </>
      ) : (
        <p className="lbl">
          {myVote ? `A tipped: ${playerById(data, myVote.pick_id)?.name ?? ''}. A tippelés lezárult.` : 'A tippelés lezárult.'}
        </p>
      )}
      {error && <p className="lbl" style={{ color: 'var(--red)' }}>{error}</p>}
    </div>
  );
};

/** This phone's standing among the tipsters. */
const MyTips: React.FC<{ data: PartyData; device: string }> = ({ data, device }) => {
  const index = data.tipsters.findIndex((t) => t.device_id === device);
  if (index < 0) return null;
  const me = data.tipsters[index];
  const top = data.tipsters.slice(0, 3);
  return (
    <div className="card" style={{ gap: 12 }}>
      <div className="row-f">
        <b className="grow" style={{ fontWeight: 500 }}>Tippjeid</b>
        <span className="pill dk">{index + 1}. hely</span>
      </div>
      <div className="row-f" style={{ gap: 24 }}>
        <div>
          <span className="kpi-n md">{me.right_calls}</span>
          <p className="lbl">talált</p>
        </div>
        <div>
          <span className="kpi-n md">{me.wrong_calls}</span>
          <p className="lbl">mellé</p>
        </div>
      </div>
      <div className="list div">
        {top.map((t, i) => (
          <div key={t.device_id} className="li">
            <span className="num w500" style={{ width: 18 }}>{i + 1}</span>
            <Avatar player={{ name: t.name ?? '?', photo: t.photo }} size="sm" />
            <span className="tx">
              <b>{t.name ?? 'Valaki'}</b>
            </span>
            <span className="val">
              {t.right_calls}
              <span>{t.wrong_calls} mellé</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

const Bracket: React.FC<{ data: PartyData; game: Game }> = ({ data, game }) => {
  const rounds = roundsOf(data, game);
  const matches = matchesOf(data, game).filter((m) => !m.bye);
  if (!matches.length) return null;
  return (
    <div className="card" style={{ gap: 4 }}>
      <b style={{ fontWeight: 500 }}>Ágrajz</b>
      {Array.from({ length: rounds }, (_, i) => i + 1).map((r) => {
        const list = matches.filter((m) => m.round === r);
        if (!list.length) return null;
        return (
          <div key={r} className="xp-bracket">
            <p className="lbl" style={{ marginTop: 8 }}>{roundLabel(r, rounds)}</p>
            <div className="list div">
              {list.map((m) => {
                const a = playerById(data, m.a_id);
                const b = playerById(data, m.b_id);
                const cls = (id: string | null) => (m.winner_id ? (m.winner_id === id ? 'xp-win' : 'xp-lose') : '');
                return (
                  <div key={m.id} className="li">
                    <span className="tx" style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0 }}>
                      <span className={cls(m.a_id)}>{a?.name ?? '?'}</span>
                      <span className="lbl">vs</span>
                      <span className={cls(m.b_id)}>{b?.name ?? '?'}</span>
                    </span>
                    {m.status === 'live' && <span className="pill ok">Most</span>}
                    {m.status === 'done' && m.game === 'fifa' && (
                      <span className="val num">
                        {m.score_a}:{m.score_b}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* ---------------------------------------------------------------- */
/* Reactions                                                         */
/* ---------------------------------------------------------------- */

const Reactions: React.FC<{ game: Game; name: string }> = ({ game, name }) => {
  const last = useRef(0);
  return (
    <nav className="xp-rx" aria-label="Reakciók a falra">
      <div className="xp-rx-in">
        {REACTIONS.map((r) => (
          <button
            key={r.kind}
            type="button"
            aria-label={r.label}
            onClick={() => {
              const t = Date.now();
              if (t - last.current < 350) return;
              last.current = t;
              sendReaction({ game, kind: r.kind, name });
              navigator.vibrate?.(12);
            }}
          >
            <Icon n={r.icon} />
          </button>
        ))}
      </div>
    </nav>
  );
};
