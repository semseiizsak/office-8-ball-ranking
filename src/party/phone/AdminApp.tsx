import React, { useEffect, useState } from 'react';
import {
  admin,
  AdminAction,
  errorText,
  Game,
  GAME_INFO,
  GAMES,
  matchesOf,
  PartyData,
  playerById,
  playersOf,
  roundLabel,
  roundsOf,
  setLate,
  setScore,
  showTipsters,
  usePartyData,
  voteSplit,
  XMatch,
} from '../api';
import { Avatar, Icon, Logo } from './ui';

const PIN_KEY = 'xmas_admin_pin';

/** Organiser remote: `/party.html?view=admin`. Every action is checked against the PIN on the server. */
export const AdminApp: React.FC = () => {
  const [pin, setPin] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(PIN_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    document.title = 'Szervező';
  }, []);

  if (!pin) {
    return (
      <PinScreen
        onOk={(p) => {
          try {
            sessionStorage.setItem(PIN_KEY, p);
          } catch {
            /* ignore */
          }
          setPin(p);
        }}
      />
    );
  }
  return (
    <Console
      pin={pin}
      onLogout={() => {
        try {
          sessionStorage.removeItem(PIN_KEY);
        } catch {
          /* ignore */
        }
        setPin(null);
      }}
    />
  );
};

const PinScreen: React.FC<{ onOk: (pin: string) => void }> = ({ onOk }) => {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="xp">
      <header className="xp-top">
        <Logo />
      </header>
      <form
        className="xp-body"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await admin(pin, 'ping');
            onOk(pin);
          } catch (err) {
            setError(errorText(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1 className="xp-title">Szervező</h1>
        <div className="card">
          <label className="field">
            <span className="lbl">PIN</span>
            <span className={`inp${error ? ' err' : ''}`}>
              <Icon n="lock-simple" />
              <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label="PIN" />
            </span>
          </label>
          {error && <p className="lbl" style={{ color: 'var(--red)' }}>{error}</p>}
          <button className={`btn p lg full${busy ? ' loading' : ''}`} type="submit" disabled={busy || pin.length < 6}>
            Belépés
          </button>
        </div>
      </form>
    </div>
  );
};

const Console: React.FC<{ pin: string; onLogout: () => void }> = ({ pin, onLogout }) => {
  const data = usePartyData();
  const [game, setGame] = useState<Game>('fifa');
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'er'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const run = async (key: string, action: AdminAction, args: Record<string, unknown>, done?: string) => {
    setBusy(key);
    setConfirm(null);
    try {
      await admin(pin, action, args);
      if (done) setToast({ kind: 'ok', text: done });
    } catch (e) {
      const text = errorText(e);
      setToast({ kind: 'er', text });
      if (text === 'Hibás PIN.') onLogout();
    } finally {
      setBusy(null);
    }
  };

  /** Two taps for anything that cannot be taken back easily. */
  const ask = (key: string, then: () => void) => (confirm === key ? then() : setConfirm(key));

  const status = data.games[game];
  const players = playersOf(data, game);
  const matches = matchesOf(data, game).filter((m) => !m.bye);
  const byes = matchesOf(data, game).filter((m) => m.bye && !matchesOf(data, game).some((x) => x.round > m.round));
  const rounds = roundsOf(data, game);
  const live = matches.find((m) => m.status === 'live') ?? null;
  const ready = matches.filter((m) => m.status === 'ready');
  const done = matches.filter((m) => m.status === 'done').reverse();
  const tipsterCount = new Set(data.players.map((p) => p.device_id)).size;

  return (
    <div className="xp">
      <header className="xp-top">
        <Logo />
        <span className="grow" />
        <a className="btn s sm" href="/fal" target="_blank" rel="noreferrer">
          <Icon n="monitor" />
          Fal
        </a>
        <button className="ib wt" type="button" aria-label="Kilépés" onClick={onLogout}>
          <Icon n="sign-out" />
        </button>
      </header>
      <div className="xp-body" style={{ paddingBottom: 48 }}>
        <div className="seg c" role="group" aria-label="Bajnokság" style={{ alignSelf: 'stretch' }}>
          {GAMES.map((g) => (
            <button key={g} type="button" aria-pressed={game === g} onClick={() => { setGame(g); setConfirm(null); }} style={{ flex: 1 }}>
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

        <div className="card" style={{ gap: 12 }}>
          <div className="row-f">
            <b className="grow" style={{ fontSize: 17, fontWeight: 500 }}>{GAME_INFO[game].title}</b>
            <span className={`pill ${status === 'live' ? 'ok' : status === 'done' ? 'dk' : 'nt'}`}>
              {status === 'signup' ? 'Jelentkezés' : status === 'live' ? 'Megy' : 'Vége'}
            </span>
          </div>
          <div className="row-f" style={{ gap: 24 }}>
            <div>
              <span className="kpi-n md">{players.length}</span>
              <p className="lbl">játékos</p>
            </div>
            <div>
              <span className="kpi-n md">{tipsterCount}</span>
              <p className="lbl">telefon összesen</p>
            </div>
          </div>
          {status === 'signup' && (
            <>
              <button
                className={`btn ${confirm === 'draw' ? 'd' : 'p'} lg full${busy === 'draw' ? ' loading' : ''}`}
                type="button"
                disabled={players.length < 2 || !!busy}
                onClick={() => ask('draw', () => void run('draw', 'draw', { game }, 'Sorsolás kész, megy a falon.'))}
              >
                <Icon n="shuffle" />
                {confirm === 'draw' ? 'Biztos? Ezután nem lehet jelentkezni' : 'Jelentkezés lezárása és sorsolás'}
              </button>
              {players.length < 2 && <p className="lbl">Legalább 2 jelentkező kell.</p>}
            </>
          )}
          {status === 'live' && (
            <button
              className={`btn ${data.late[game] ? 's' : 'd'} full${busy === 'late' ? ' loading' : ''}`}
              type="button"
              disabled={!!busy}
              onClick={async () => {
                setBusy('late');
                try {
                  await setLate(pin, game, !data.late[game]);
                  setToast({ kind: 'ok', text: data.late[game] ? 'Késői jelentkezés lezárva.' : 'Késői jelentkezés nyitva.' });
                } catch (e) {
                  setToast({ kind: 'er', text: errorText(e) });
                } finally {
                  setBusy(null);
                }
              }}
            >
              <Icon n={data.late[game] ? 'lock-simple-open' : 'lock-simple'} />
              {data.late[game] ? 'Késői jelentkezés nyitva, lezárom' : 'Késői jelentkezés zárva, kinyitom'}
            </button>
          )}
          {status !== 'signup' && (
            <button
              className={`btn s full${busy === 'tipsters' ? ' loading' : ''}`}
              type="button"
              disabled={!!busy}
              onClick={async () => {
                setBusy('tipsters');
                try {
                  await showTipsters(pin);
                  setToast({ kind: 'ok', text: 'Tippkirályok a falon.' });
                } catch (e) {
                  setToast({ kind: 'er', text: errorText(e) });
                } finally {
                  setBusy(null);
                }
              }}
            >
              <Icon n="crown-simple" />
              Tippkirályok a falra
            </button>
          )}
        </div>

        {status === 'signup' && (
          <div className="card" style={{ padding: 8, gap: 0 }}>
            {players.length === 0 ? (
              <div className="empty">
                <b>Még senki</b>
                <p>A QR a falon van.</p>
              </div>
            ) : (
              <div className="list">
                {players.map((p) => (
                  <div key={p.id} className="li">
                    <Avatar player={p} size="sm" />
                    <span className="tx">
                      <b>{p.name}</b>
                    </span>
                    <button
                      className={`btn ${confirm === `kick-${p.id}` ? 'r' : 'g'} sm${busy === `kick-${p.id}` ? ' loading' : ''}`}
                      type="button"
                      onClick={() => ask(`kick-${p.id}`, () => void run(`kick-${p.id}`, 'kick', { player: p.id }, `${p.name} törölve.`))}
                    >
                      {confirm === `kick-${p.id}` ? 'Törlés' : <Icon n="x" />}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {live && (
          <LiveControl
            data={data}
            match={live}
            label={roundLabel(live.round, rounds)}
            busy={busy}
            confirm={confirm}
            onScore={(side, delta) => void run(`score-${side}${delta}`, 'score', { match: live.id, side, delta })}
            onCallup={() => void run('callup', 'callup', { match: live.id }, 'Szólítás a falon.')}
            onFinish={(winner, name) => ask(`finish-${winner}`, () => void run(`finish-${winner}`, 'finish', { match: live.id, winner }, `${name} nyert.`))}
            onFinal={async (sa, sb) => {
              if (sa === sb) return setToast({ kind: 'er', text: 'Döntetlen nem lehet, valakinek tovább kell jutnia.' });
              const winner = sa > sb ? live.a_id : live.b_id;
              setBusy('final');
              try {
                await setScore(pin, live.id, sa, sb);
                await admin(pin, 'finish', { match: live.id, winner });
                setToast({ kind: 'ok', text: `Rögzítve: ${sa}:${sb}.` });
              } catch (e) {
                setToast({ kind: 'er', text: errorText(e) });
              } finally {
                setBusy(null);
              }
            }}
          />
        )}

        {byes.length > 0 && (
          <div className="card" style={{ gap: 8 }}>
            <b style={{ fontWeight: 500 }}>Továbbjut ebben a körben</b>
            <div className="list div">
              {byes.map((m) => {
                const p = playerById(data, m.a_id);
                return (
                  <div key={m.id} className="li">
                    <Avatar player={p} size="sm" />
                    <span className="tx">
                      <b>{p?.name ?? '?'}</b>
                      <span>Nincs ellenfele, a következő késő jelentkező ellene játszik</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {ready.length > 0 && (
          <div className="card" style={{ gap: 8 }}>
            <b style={{ fontWeight: 500 }}>Indítható meccsek</b>
            <div className="list div">
              {ready.map((m) => (
                <MatchRow key={m.id} data={data} match={m} label={roundLabel(m.round, rounds)}>
                  <button className={`btn g sm${busy === `call-${m.id}` ? ' loading' : ''}`} type="button" onClick={() => void run(`call-${m.id}`, 'callup', { match: m.id }, 'Szólítás a falon.')}>
                    <Icon n="megaphone" />
                  </button>
                  <button
                    className={`btn p sm${busy === `start-${m.id}` ? ' loading' : ''}`}
                    type="button"
                    disabled={!!live || !!busy}
                    onClick={() => void run(`start-${m.id}`, 'start', { match: m.id }, 'Meccs elindítva.')}
                  >
                    Indítás
                  </button>
                </MatchRow>
              ))}
            </div>
            {live && <p className="lbl">Előbb zárd le a futó meccset.</p>}
          </div>
        )}

        {done.length > 0 && (
          <div className="card" style={{ gap: 8 }}>
            <b style={{ fontWeight: 500 }}>Lejátszott meccsek</b>
            <div className="list div">
              {done.map((m) => (
                <MatchRow key={m.id} data={data} match={m} label={roundLabel(m.round, rounds)}>
                  <button
                    className={`btn ${confirm === `reopen-${m.id}` ? 'd' : 'g'} sm${busy === `reopen-${m.id}` ? ' loading' : ''}`}
                    type="button"
                    onClick={() => ask(`reopen-${m.id}`, () => void run(`reopen-${m.id}`, 'reopen', { match: m.id }, 'Meccs visszanyitva.'))}
                  >
                    {confirm === `reopen-${m.id}` ? 'Visszanyitom' : <Icon n="arrow-counter-clockwise" />}
                  </button>
                </MatchRow>
              ))}
            </div>
          </div>
        )}

        {status !== 'signup' && (
          <div className="card" style={{ gap: 8 }}>
            <b style={{ fontWeight: 500 }}>Újrakezdés</b>
            <p className="lbl">Törli az ágrajzot, a tippeket és a szavazásokat, a jelentkezők maradnak. Utána újra lehet sorsolni.</p>
            <button
              className={`btn ${confirm === 'reset' ? 'r' : 's'} full${busy === 'reset' ? ' loading' : ''}`}
              type="button"
              onClick={() => ask('reset', () => void run('reset', 'reset', { game }, 'Visszaállítva jelentkezésre.'))}
            >
              {confirm === 'reset' ? 'Biztos? Koppints újra' : 'Vissza jelentkezésre'}
            </button>
          </div>
        )}
      </div>

      {toast && (
        <div className="toasts" style={{ left: 16, right: 16, alignItems: 'center' }}>
          <div className={`toast ${toast.kind}`} role="status">
            <Icon n={toast.kind === 'ok' ? 'check-circle' : 'warning-circle'} />
            <div className="tx">
              <b>{toast.text}</b>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const MatchRow: React.FC<{ data: PartyData; match: XMatch; label: string; children: React.ReactNode }> = ({ data, match, label, children }) => {
  const a = playerById(data, match.a_id);
  const b = playerById(data, match.b_id);
  const name = (id: string | null, fallback: string) => {
    const n = playerById(data, id)?.name ?? fallback;
    return match.winner_id ? <span className={match.winner_id === id ? 'xp-win' : 'xp-lose'}>{n}</span> : n;
  };
  return (
    <div className="li">
      <span style={{ display: 'flex', flex: 'none' }}>
        <Avatar player={a} size="sm" />
        <span style={{ marginLeft: -8, boxShadow: '0 0 0 2px var(--card)', borderRadius: '50%', display: 'inline-flex' }}>
          <Avatar player={b} size="sm" />
        </span>
      </span>
      <span className="tx">
        <b>
          {name(match.a_id, a?.name ?? '?')} vs {name(match.b_id, b?.name ?? '?')}
        </b>
        <span>
          {label}
          {match.status === 'done' && match.game === 'fifa' ? `, ${match.score_a}:${match.score_b}` : ''}
        </span>
      </span>
      {children}
    </div>
  );
};

const LiveControl: React.FC<{
  data: PartyData;
  match: XMatch;
  label: string;
  busy: string | null;
  confirm: string | null;
  onScore: (side: 'a' | 'b', delta: number) => void;
  onCallup: () => void;
  onFinish: (winner: string, name: string) => void;
  onFinal: (a: number, b: number) => void;
}> = ({ data, match, label, busy, confirm, onScore, onCallup, onFinish, onFinal }) => {
  const [fa, setFa] = useState('');
  const [fb, setFb] = useState('');
  const a = playerById(data, match.a_id);
  const b = playerById(data, match.b_id);
  const split = voteSplit(data, match);
  const sides: { side: 'a' | 'b'; p: typeof a; score: number }[] = [
    { side: 'a', p: a, score: match.score_a },
    { side: 'b', p: b, score: match.score_b },
  ];
  return (
    <div className="card" style={{ boxShadow: 'inset 0 0 0 2px var(--green)' }}>
      <div className="row-f">
        <b className="grow" style={{ fontWeight: 500 }}>Most megy</b>
        <span className="pill ok">{label}</span>
      </div>
      {sides.map(({ side, p, score }) => (
        <div key={side} className="row-f" style={{ flexWrap: 'nowrap' }}>
          <Avatar player={p} size="lg" />
          <span className="grow">
            <b style={{ fontWeight: 500, display: 'block' }}>{p?.name ?? '?'}</b>
            <span className="lbl">{side === 'a' ? split.a : split.b} tipp</span>
          </span>
          {match.game === 'fifa' && (
            <>
              <button className="ib o" type="button" aria-label={`${p?.name ?? ''} gól le`} disabled={!!busy} onClick={() => onScore(side, -1)}>
                <Icon n="minus" />
              </button>
              <span className="kpi-n md" style={{ minWidth: 32, textAlign: 'center' }}>{score}</span>
              <button className="ib gr" type="button" aria-label={`${p?.name ?? ''} gól`} disabled={!!busy} onClick={() => onScore(side, 1)}>
                <Icon n="plus" />
              </button>
            </>
          )}
        </div>
      ))}
      <p className="lbl">{match.game === 'fifa' ? 'A plusz gomb gólt jelez a falon.' : 'Biliárdban nincs pontszám, csak a győztest jelöld.'}</p>
      <button className={`btn s full${busy === 'callup' ? ' loading' : ''}`} type="button" onClick={onCallup}>
        <Icon n="megaphone" />
        Szólítás újra
      </button>
      {match.game === 'fifa' && (
        <div className="tile" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <b className="w500">Végeredmény gólanimáció nélkül</b>
          <div className="row-f" style={{ flexWrap: 'nowrap' }}>
            <span className="inp" style={{ flex: 1 }}>
              <input inputMode="numeric" placeholder={a?.name ?? 'A'} value={fa} onChange={(e) => setFa(e.target.value.replace(/\D/g, '').slice(0, 2))} aria-label={`${a?.name ?? ''} gólok`} />
            </span>
            <span className="w500">:</span>
            <span className="inp" style={{ flex: 1 }}>
              <input inputMode="numeric" placeholder={b?.name ?? 'B'} value={fb} onChange={(e) => setFb(e.target.value.replace(/\D/g, '').slice(0, 2))} aria-label={`${b?.name ?? ''} gólok`} />
            </span>
          </div>
          <button
            className={`btn d full${busy === 'final' ? ' loading' : ''}`}
            type="button"
            disabled={!!busy || fa === '' || fb === ''}
            onClick={() => onFinal(Number(fa), Number(fb))}
          >
            Mentés és lezárás
          </button>
          <span className="lbl">A nagyobb pontszámú jut tovább. A gól animáció nem fut le.</span>
        </div>
      )}
      <div className="xp-picks">
        {sides.map(({ side, p }) =>
          p ? (
            <button
              key={side}
              type="button"
              className={`btn ${confirm === `finish-${p.id}` ? 'd' : 'p'}${busy === `finish-${p.id}` ? ' loading' : ''}`}
              onClick={() => onFinish(p.id, p.name)}
            >
              <span className="t">{confirm === `finish-${p.id}` ? 'Biztos?' : `${p.name} nyert`}</span>
            </button>
          ) : null,
        )}
      </div>
    </div>
  );
};
