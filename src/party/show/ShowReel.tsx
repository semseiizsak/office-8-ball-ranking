import React, { useEffect, useRef, useState } from 'react';
import { GAME_INFO, Game } from '../api';
import { Confetti, ConfettiHandle, Snow } from '../effects';
import { CallUp, Champion, FifaDraw, Goal, KnockedOut, PoolDraw, ShowPlayer, Upset, Versus } from './ShowScenes';
import '../party.css';
import '../party-wall.css';
import './party-show.css';

/**
 * Demo reel of every show moment, with made-up players: `/party.html?view=demo`.
 * Plays through on its own; ← and → step, space pauses.
 */

const FAKE: ShowPlayer[] = [
  { id: 'd1', name: 'Gáspi', avatarUrl: null, team: 'Real Madrid' },
  { id: 'd2', name: 'Dave', avatarUrl: null, team: 'Liverpool' },
  { id: 'd3', name: 'Zsiga', avatarUrl: null, team: 'Ferencváros' },
  { id: 'd4', name: 'Kristóf', avatarUrl: null, team: 'Barcelona' },
  { id: 'd5', name: 'Marci', avatarUrl: null, team: 'Bayern' },
  { id: 'd6', name: 'Ármin', avatarUrl: null, team: 'Arsenal' },
  { id: 'd7', name: 'Simi', avatarUrl: null, team: 'Juventus' },
  { id: 'd8', name: 'Máté', avatarUrl: null, team: 'PSG' },
];

interface Scene {
  game: Game;
  title: string;
  ms: number;
  render: (burst: (x: number, y: number, n?: number) => void) => React.ReactNode;
}

const P = (i: number) => FAKE[i];

const SCENES: Scene[] = [
  { game: 'pool', title: 'Sorsolás, biliárd', ms: 16_500, render: (b) => <PoolDraw players={FAKE} burst={b} /> },
  { game: 'fifa', title: 'Sorsolás, FIFA walkout kártyák', ms: 22_500, render: (b) => <FifaDraw players={FAKE} burst={b} /> },
  { game: 'fifa', title: 'Párosítás', ms: 6_000, render: (b) => <Versus a={P(0)} b={P(1)} label="Negyeddöntő 🎮" burst={b} /> },
  { game: 'fifa', title: 'Szólítás', ms: 7_000, render: () => <CallUp a={P(0)} b={P(1)} game="fifa" /> },
  { game: 'fifa', title: 'Gól', ms: 6_000, render: (b) => <Goal scorer={P(0)} other={P(1)} game="fifa" burst={b} score={[2, 1]} /> },
  { game: 'pool', title: 'Meglepetés', ms: 6_000, render: () => <Upset winner={P(5)} loser={P(2)} /> },
  { game: 'pool', title: 'Kiesés', ms: 6_000, render: () => <KnockedOut player={P(3)} /> },
  { game: 'fifa', title: 'Bajnok', ms: 11_000, render: (b) => <Champion player={P(0)} game="fifa" burst={b} /> },
];

export const ShowReel: React.FC = () => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [run, setRun] = useState(0);
  const confetti = useRef<ConfettiHandle>(null);
  const scene = SCENES[index];
  const burst = (x: number, y: number, n?: number) => confetti.current?.burst(x, y, n);

  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(() => {
      setIndex((i) => (i + 1) % SCENES.length);
      setRun((r) => r + 1);
    }, scene.ms);
    return () => window.clearTimeout(timer);
  }, [index, paused, run, scene.ms]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        setIndex((i) => (i + 1) % SCENES.length);
        setRun((r) => r + 1);
      } else if (e.key === 'ArrowLeft') {
        setIndex((i) => (i - 1 + SCENES.length) % SCENES.length);
        setRun((r) => r + 1);
      } else if (e.key === ' ') {
        setPaused((p) => !p);
      } else if (e.key === 'r') {
        setRun((r) => r + 1);
      } else if (e.key === 'Enter') {
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
        else void document.documentElement.requestFullscreen().catch(() => undefined);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const info = GAME_INFO[scene.game];

  return (
    <div className="ds wall">
      <Snow />
      <div key={`${index}-${run}`} className="w-screen enter">
        <header className="w-top">
          <img className="logo" src="/party/logo-white.png" alt="Simon's Burger" />
          <h1 className="w-title">
            <span className="emo" aria-hidden="true">{info.emoji}</span>
            {info.title}
          </h1>
          <div className="w-when">
            Karácsonyi buli
            <br />
            December 22. 17:00
          </div>
        </header>
        <main className="sh-main">{scene.render(burst)}</main>
        <footer className="w-foot">
          <span className="w-pill">
            🎬 Bemutató {index + 1}/{SCENES.length}: {scene.title}
          </span>
          <span>{paused ? '⏸ Szünet. Szóköz: tovább' : '← → lépés   Szóköz: szünet   R: újra'}</span>
        </footer>
      </div>
      <Confetti ref={confetti} />
    </div>
  );
};
