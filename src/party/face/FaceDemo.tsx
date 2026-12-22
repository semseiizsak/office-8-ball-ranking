import React, { useEffect, useState } from 'react';
import { Icon, Logo } from '../phone/ui';
import { LiveFace } from './LiveFace';
import { FaceCam } from './FaceCam';
import { Mood, MOODS } from './face';
import { squarePhoto } from '../phone/ui';

/**
 * Try-out page for the face gestures: `/party.html?view=faces`.
 * Take a guided selfie (or use the drawn sample) and watch it pull faces.
 * Nothing is saved anywhere.
 */
export const FaceDemo: React.FC = () => {
  const [photo, setPhoto] = useState<string | null>(null);
  const [mood, setMood] = useState<Mood>('smile');
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    document.title = 'Arcok';
  }, []);

  useEffect(() => {
    if (!auto || !photo) return;
    const t = window.setInterval(() => {
      setMood((m) => MOODS[(MOODS.findIndex((x) => x.mood === m) + 1) % MOODS.length].mood);
    }, 3200);
    return () => window.clearInterval(t);
  }, [auto, photo]);

  return (
    <div className="xp" style={{ maxWidth: 1100 }}>
      <header className="xp-top">
        <Logo />
        <span className="grow" />
        <span className="pill nt">Próba, semmit nem mentünk</span>
      </header>
      <div className="xp-body" style={{ paddingBottom: 48 }}>
        <h1 className="xp-title">Arcok a falon</h1>
        <p className="xp-sub">A böngésző megkeresi a szemed és a szád, és a valódi arcodat mozgatja: mosolyog, nevet, sír, meglepődik, kacsint.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16, alignItems: 'start' }}>
          <div className="card">
            <b style={{ fontWeight: 500 }}>{photo ? 'A képed' : 'Szelfi'}</b>
            {photo ? (
              <>
                <div className="fc">
                  <img src={photo} alt="" />
                </div>
                <button className="btn s full" type="button" onClick={() => setPhoto(null)}>
                  <Icon n="arrows-clockwise" />
                  Új kép
                </button>
              </>
            ) : (
              <FaceCam onShot={setPhoto} />
            )}
            <label className="btn g full">
              <Icon n="image" />
              Kép feltöltése
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void squarePhoto(f, 512).then(setPhoto);
                }}
              />
            </label>
          </div>

          <div className="card" style={{ background: 'var(--green)', color: '#fff', alignItems: 'center' }}>
            {photo ? (
              <>
                <LiveFace src={photo} mood={mood} size={280} />
                <b style={{ fontSize: 28, fontWeight: 900 }}>{MOODS.find((m) => m.mood === mood)?.label}</b>
                <div className="chips" style={{ justifyContent: 'center' }}>
                  {MOODS.map((m) => (
                    <button
                      key={m.mood}
                      type="button"
                      className="chip"
                      aria-pressed={mood === m.mood}
                      style={mood === m.mood ? { background: 'var(--ink)', color: '#fff' } : undefined}
                      onClick={() => {
                        setAuto(false);
                        setMood(m.mood);
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <button className="btn s sm" type="button" onClick={() => setAuto((a) => !a)}>
                  {auto ? 'Megállítom' : 'Végigpörgetem'}
                </button>
              </>
            ) : (
              <div className="empty" style={{ color: '#fff' }}>
                <b>Előbb egy kép kell</b>
                <p style={{ color: '#fff' }}>Csinálj egy szelfit, vagy tölts fel egy képet.</p>
              </div>
            )}
          </div>
        </div>

        {photo && (
          <div className="card" style={{ background: 'var(--green)' }}>
            <b style={{ fontWeight: 500, color: '#fff' }}>Mind egyszerre</b>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, justifyContent: 'center' }}>
              {MOODS.map((m) => (
                <div key={m.mood} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, color: '#fff' }}>
                  <LiveFace src={photo} mood={m.mood} size={130} />
                  <span className="w500">{m.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
