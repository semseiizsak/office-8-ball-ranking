import React, { useEffect, useRef, useState } from 'react';
import Delaunator from 'delaunator';
import { detectFace, L, Pt } from './landmarks';
import type { Mood } from './face';
import './face.css';

/**
 * A photo that pulls real faces. MediaPipe finds the landmarks, the photo is
 * cut into triangles between them, and moving the landmarks warps the face:
 * the eyelids really close, the mouth corners really lift. Drawn on a canvas,
 * so it is smooth and needs no guide when the photo is taken.
 */

type Rig = {
  img: HTMLImageElement;
  src: Pt[]; // mesh points in photo pixels
  at: Map<number, number>; // landmark index → mesh point
  tris: Uint32Array;
  lm: Pt[]; // all landmarks
  d: number; // eye to eye, the unit for every movement
};

const ALL = [
  ...L.upperL, ...L.lowerL, ...L.upperR, ...L.lowerR, ...L.eyeCornersL, ...L.eyeCornersR, ...L.browL, ...L.browR,
  L.cornerL, L.cornerR, L.innerCornerL, L.innerCornerR, ...L.upperLipOut, ...L.lowerLipOut, ...L.upperLipIn, ...L.lowerLipIn,
  ...L.cheekL, ...L.cheekR, ...L.chin, ...L.nose, ...L.oval,
];

function buildRig(img: HTMLImageElement, lm: Pt[]): Rig {
  const ids = [...new Set(ALL)];
  const src: Pt[] = ids.map((i) => lm[i]);
  const at = new Map(ids.map((i, k) => [i, k]));
  // Fixed rings outside the face, so the warp fades out instead of tearing.
  const oval = L.oval.map((i) => lm[i]);
  const cx = oval.reduce((s, p) => s + p[0], 0) / oval.length;
  const cy = oval.reduce((s, p) => s + p[1], 0) / oval.length;
  for (const k of [1.18, 1.45]) for (const p of oval) src.push([cx + (p[0] - cx) * k, cy + (p[1] - cy) * k]);
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  for (const [x, y] of [[0, 0], [w / 2, 0], [w, 0], [w, h / 2], [w, h], [w / 2, h], [0, h], [0, h / 2]] as Pt[]) src.push([x, y]);
  const tris = Delaunator.from(src).triangles;
  const d = Math.hypot(lm[33][0] - lm[263][0], lm[33][1] - lm[263][1]);
  return { img, src, at, tris, lm, d };
}

type State = {
  smile: number; laugh: number; cry: number; shock: number; wink: number; blink: number;
  smirk: number; kiss: number; angry: number; yawn: number; skeptic: number; love: number; cool: number; nervous: number;
};
const ZERO: State = { smile: 0, laugh: 0, cry: 0, shock: 0, wink: 0, blink: 0, smirk: 0, kiss: 0, angry: 0, yawn: 0, skeptic: 0, love: 0, cool: 0, nervous: 0 };

/** What a mood wants; blinking is added separately, on its own clock. */
function targetFor(mood: Mood, t: number): State {
  const s = { ...ZERO };
  if (mood === 'smile') s.smile = 1;
  if (mood === 'laugh') s.laugh = 1;
  if (mood === 'cry') s.cry = 1;
  if (mood === 'shock') s.shock = 1;
  if (mood === 'wink') {
    s.smile = 0.55;
    s.wink = (t % 2.6) < 1.5 ? 1 : 0;
  }
  if (mood === 'smirk') s.smirk = 1;
  if (mood === 'kiss') s.kiss = 1;
  if (mood === 'angry') s.angry = 1;
  if (mood === 'yawn') s.yawn = 1;
  if (mood === 'skeptic') s.skeptic = 1;
  if (mood === 'love') s.love = 1;
  if (mood === 'cool') s.cool = 1;
  if (mood === 'nervous') s.nervous = 1;
  return s;
}

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const top = y - size * 0.5;
  ctx.beginPath();
  ctx.moveTo(x, top + size * 0.3);
  ctx.bezierCurveTo(x, top, x - size * 0.5, top, x - size * 0.5, top + size * 0.3);
  ctx.bezierCurveTo(x - size * 0.5, top + size * 0.6, x, top + size * 0.8, x, top + size);
  ctx.bezierCurveTo(x, top + size * 0.8, x + size * 0.5, top + size * 0.6, x + size * 0.5, top + size * 0.3);
  ctx.bezierCurveTo(x + size * 0.5, top, x, top, x, top + size * 0.3);
  ctx.fill();
}

function drawTri(ctx: CanvasRenderingContext2D, img: HTMLImageElement, s0: Pt, s1: Pt, s2: Pt, d0: Pt, d1: Pt, d2: Pt) {
  // Grow the clip a hair so neighbouring triangles leave no seam.
  const mx = (d0[0] + d1[0] + d2[0]) / 3;
  const my = (d0[1] + d1[1] + d2[1]) / 3;
  const grow = (p: Pt): Pt => {
    const dx = p[0] - mx;
    const dy = p[1] - my;
    const len = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / len) * 0.8, p[1] + (dy / len) * 0.8];
  };
  const [g0, g1, g2] = [grow(d0), grow(d1), grow(d2)];
  const sx1 = s1[0] - s0[0], sy1 = s1[1] - s0[1], sx2 = s2[0] - s0[0], sy2 = s2[1] - s0[1];
  const dx1 = d1[0] - d0[0], dy1 = d1[1] - d0[1], dx2 = d2[0] - d0[0], dy2 = d2[1] - d0[1];
  const det = sx1 * sy2 - sx2 * sy1;
  if (Math.abs(det) < 1e-6) return;
  const a = (dx1 * sy2 - dx2 * sy1) / det;
  const c = (dx2 * sx1 - dx1 * sx2) / det;
  const b = (dy1 * sy2 - dy2 * sy1) / det;
  const d = (dy2 * sx1 - dy1 * sx2) / det;
  const e = d0[0] - a * s0[0] - c * s0[1];
  const f = d0[1] - b * s0[0] - d * s0[1];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(g0[0], g0[1]);
  ctx.lineTo(g1[0], g1[1]);
  ctx.lineTo(g2[0], g2[1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

export const LiveFace: React.FC<{ src: string; mood: Mood; size?: number; className?: string; quiet?: boolean }> = ({
  src,
  mood,
  size: fixedSize,
  className,
  quiet,
}) => {
  const box = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState(0);
  useEffect(() => {
    if (fixedSize || !box.current) return;
    const el = box.current;
    const read = () => setMeasured(Math.round(el.clientWidth));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fixedSize]);
  const size = fixedSize ?? measured;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [rig, setRig] = useState<Rig | null>(null);
  const [failed, setFailed] = useState(false);
  const moodRef = useRef(mood);
  moodRef.current = mood;

  useEffect(() => {
    let alive = true;
    setRig(null);
    setFailed(false);
    const img = new Image();
    img.onload = () =>
      detectFace(src, img)
        .then((lm) => {
          if (!alive) return;
          if (lm) setRig(buildRig(img, lm));
          else setFailed(true);
        })
        .catch(() => alive && setFailed(true));
    img.onerror = () => alive && setFailed(true);
    img.src = src;
    return () => {
      alive = false;
    };
  }, [src]);

  useEffect(() => {
    if (!rig || !canvas.current || size < 4) return;
    const cv = canvas.current;
    // Small faces do not need retina pixels; keeps the wall light.
    const dpr = Math.min(size < 160 ? 1 : 1.5, window.devicePixelRatio || 1);
    cv.width = Math.round(size * dpr);
    cv.height = Math.round(size * dpr);
    const ctx = cv.getContext('2d')!;
    const { img, src: base, at, tris, lm, d } = rig;
    // Fit the photo like object-fit: cover, around the face centre.
    const scale = Math.max(cv.width / img.naturalWidth, cv.height / img.naturalHeight);
    const ox = (cv.width - img.naturalWidth * scale) / 2;
    const oy = (cv.height - img.naturalHeight * scale) / 2;
    const cur: State = { ...ZERO };
    // Real blinking: every 2 to 6 seconds, about 130 ms, now and then twice in a row.
    let nextBlink = 0.6 + Math.random() * 3;
    let blinkEnd = -1;
    const start = performance.now();
    let frame = 0;
    let last = '';
    let lastDraw = 0;

    const render = (now: number) => {
      const t = (now - start) / 1000;
      const goal = targetFor(moodRef.current, t);
      if (t >= nextBlink) {
        blinkEnd = t + 0.13;
        nextBlink = Math.random() < 0.18 ? t + 0.32 : t + 2 + Math.random() * 4;
      }
      goal.blink = t < blinkEnd ? 1 : 0;
      (Object.keys(cur) as (keyof State)[]).forEach((k) => {
        const speed = k === 'blink' ? 0.6 : k === 'wink' ? 0.45 : 0.14;
        cur[k] += (goal[k] - cur[k]) * speed;
      });

      // Idle faces cost nothing: draw again only when something moved.
      const busy = [cur.laugh, cur.cry, cur.shock, cur.kiss, cur.angry, cur.yawn, cur.love, cur.nervous].some((v) => v > 0.01);
      const key = busy ? String(now) : (Object.values(cur) as number[]).map((v) => v.toFixed(2)).join();
      // At most 20 redraws a second per face, and none while nothing moves.
      if (key === last || now - lastDraw < 50) {
        frame = requestAnimationFrame(render);
        return;
      }
      last = key;
      lastDraw = now;
      const dst: Pt[] = base.map((p) => [p[0], p[1]]);
      const move = (i: number, dx: number, dy: number) => {
        const k = at.get(i);
        if (k === undefined) return;
        dst[k][0] += dx;
        dst[k][1] += dy;
      };
      const P = (i: number) => lm[i];
      const midX = (P(L.cornerL)[0] + P(L.cornerR)[0]) / 2;
      const halfW = Math.abs(P(L.cornerR)[0] - P(L.cornerL)[0]) / 2 || 1;
      const side = (i: number) => Math.sign(P(i)[0] - midX); // -1 left of the mouth, +1 right
      const edge = (i: number) => Math.min(1, Math.abs(P(i)[0] - midX) / halfW); // 0 centre, 1 corner

      const S = cur.smile + cur.laugh * 0.9 + cur.love * 0.6;
      const C = cur.cry;
      const K = cur.shock;
      const Sm = cur.smirk + cur.cool * 0.7;
      const Ki = cur.kiss;
      const A = cur.angry;
      const Y = cur.yawn;
      const Sk = cur.skeptic;
      const N = cur.nervous;
      const jaw = K * 0.7 + cur.laugh * (0.42 + 0.28 * Math.sin(t * 15)) + Y * (0.55 + 0.08 * Math.sin(t * 1.6));
      const mouthY = (P(13)[1] + P(14)[1]) / 2;

      // mouth corners
      for (const [i, sgn] of [[L.cornerL, -1], [L.innerCornerL, -1], [L.cornerR, 1], [L.innerCornerR, 1]] as [number, number][]) {
        const real = Math.sign(P(i)[0] - midX) || sgn;
        move(
          i,
          real * d * (0.1 * S - 0.02 * C - 0.06 * K - 0.09 * Ki - 0.02 * A - 0.05 * Y + 0.1 * N + (real > 0 ? 0.06 * Sm : 0)),
          d * (-0.14 * S + 0.1 * C + 0.06 * jaw + 0.05 * A + 0.02 * N + (real > 0 ? -0.13 * Sm : 0.01 * Sm)),
        );
      }
      // smirk: only the right side of the mouth lifts
      for (const i of [...L.upperLipOut, ...L.upperLipIn, ...L.lowerLipOut, ...L.lowerLipIn]) {
        const w = edge(i);
        if (Sm > 0.01 && side(i) > 0) move(i, d * 0.04 * Sm * w, -d * 0.1 * Sm * w * w);
        // kiss: the lips gather towards the middle
        if (Ki > 0.01) move(i, (midX - P(i)[0]) * 0.32 * Ki, (mouthY - P(i)[1]) * 0.15 * Ki);
        // nervous: the lips stretch flat and wide
        if (N > 0.01) move(i, side(i) * d * 0.07 * N * w, (mouthY - P(i)[1]) * 0.35 * N);
      }
      for (const i of [...L.upperLipOut, ...L.upperLipIn]) {
        const w = edge(i);
        move(i, side(i) * d * 0.05 * S * w, d * (-0.07 * S * w * w + 0.02 * C * w));
      }
      for (const i of [...L.lowerLipOut, ...L.lowerLipIn]) {
        const w = edge(i);
        move(i, side(i) * d * 0.05 * S * w, d * (-0.08 * S * w * w + 0.08 * C * w - 0.04 * C * (1 - w) + 0.34 * jaw * (1 - 0.5 * w)));
      }
      for (const i of L.chin) {
        const near = 1 - Math.min(1, Math.abs(P(i)[0] - midX) / (halfW * 2.2));
        move(i, 0, d * (0.3 * jaw * near + 0.012 * C * Math.sin(t * 26)));
      }
      for (const i of [...L.cheekL, ...L.cheekR]) {
        move(i, side(i) * d * 0.025 * S, -d * 0.08 * S - (side(i) > 0 ? d * 0.06 * Sm : 0));
        if (Ki > 0.01) move(i, -side(i) * d * 0.035 * Ki, 0);
      }

      // brows
      const brow = (n: number) => d * (-0.15 * K - 0.05 * Y + (n >= 3 ? -0.1 * C + 0.1 * A - 0.08 * N : 0.03 * C - 0.02 * A + 0.02 * N) + 0.02 * cur.laugh);
      L.browL.forEach((i, n) => move(i, n >= 3 ? d * (0.02 * C + 0.03 * A) : 0, brow(n) + d * 0.05 * Sk));
      L.browR.forEach((i, n) => move(i, n >= 3 ? -d * (0.02 * C + 0.03 * A) : 0, brow(n) - d * 0.14 * Sk));

      // eyelids: the upper lid slides down onto the lower one
      const squint = 0.35 * C + 0.25 * S + 0.3 * A + 0.65 * Y + 0.15 * Sm;
      const closeL = Math.min(1, Math.max(cur.blink, cur.laugh * 0.85, squint + 0.4 * Sk));
      const closeR = Math.min(1, Math.max(cur.blink, cur.laugh * 0.85, cur.wink, squint));
      const lids = (upper: number[], lower: number[], close: number) =>
        upper.forEach((u, n) => {
          const lo = lower[n];
          const gapX = P(lo)[0] - P(u)[0];
          const gapY = P(lo)[1] - P(u)[1];
          move(u, gapX * close * 0.9, gapY * close * 0.9 - d * (0.03 * K + 0.02 * N));
          move(lo, -gapX * close * 0.1, -gapY * close * 0.1 + d * 0.015 * K);
        });
      lids(L.upperL, L.lowerL, closeL);
      lids(L.upperR, L.lowerR, closeR);

      // draw
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
      const tilt = cur.laugh * Math.sin(t * 15) * 0.04 - cur.wink * 0.06 + A * Math.sin(t * 32) * 0.02 + Sk * 0.06 - Y * 0.04 + N * Math.sin(t * 40) * 0.008;
      const lift = -K * Math.max(0, Math.sin(t * 2.6)) * 0.04 * cv.height;
      ctx.translate(cv.width / 2, cv.height * 0.85 + lift);
      ctx.rotate(tilt);
      ctx.translate(-cv.width / 2, -cv.height * 0.85);
      ctx.translate(ox, oy);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      for (let k = 0; k < tris.length; k += 3) {
        const a = tris[k], b = tris[k + 1], c = tris[k + 2];
        const moved =
          Math.abs(dst[a][0] - base[a][0]) + Math.abs(dst[a][1] - base[a][1]) +
          Math.abs(dst[b][0] - base[b][0]) + Math.abs(dst[b][1] - base[b][1]) +
          Math.abs(dst[c][0] - base[c][0]) + Math.abs(dst[c][1] - base[c][1]);
        if (moved < 0.2) continue;
        drawTri(ctx, img, base[a], base[b], base[c], dst[a], dst[b], dst[c]);
      }

      // the inside of an open mouth, with a hint of teeth when laughing
      const ring = [L.innerCornerL, ...L.upperLipIn, L.innerCornerR, ...[...L.lowerLipIn].reverse()];
      const gap = dst[at.get(14)!][1] - dst[at.get(13)!][1] - (base[at.get(14)!][1] - base[at.get(13)!][1]);
      if (gap > d * 0.015) {
        ctx.save();
        ctx.beginPath();
        ring.forEach((i, n) => {
          const p = dst[at.get(i)!];
          if (n) ctx.lineTo(p[0], p[1]);
          else ctx.moveTo(p[0], p[1]);
        });
        ctx.closePath();
        ctx.globalAlpha = Math.min(0.92, gap / (d * 0.08));
        const top = dst[at.get(13)!];
        const shade = ctx.createLinearGradient(top[0], top[1], top[0], top[1] + d * 0.35);
        shade.addColorStop(0, '#1A0709');
        shade.addColorStop(1, '#5A1E22');
        ctx.fillStyle = shade;
        ctx.fill();
        ctx.clip();
        if (cur.laugh > 0.2) {
          ctx.globalAlpha = 0.35 * Math.min(1, gap / (d * 0.08));
          ctx.fillStyle = '#D9D0C3';
          ctx.beginPath();
          L.upperLipIn.forEach((i, n) => {
            const p = dst[at.get(i)!];
            if (n) ctx.lineTo(p[0], p[1]);
            else ctx.moveTo(p[0], p[1]);
          });
          for (const i of [...L.upperLipIn].reverse()) {
            const p = dst[at.get(i)!];
            ctx.lineTo(p[0], p[1] + d * 0.022);
          }
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // cheeks and tears
      if (S > 0.05) {
        for (const i of [L.cheekL[0], L.cheekR[0]]) {
          const p = dst[at.get(i)!];
          const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], d * 0.28);
          g.addColorStop(0, `rgba(229,56,59,${0.1 * S})`);
          g.addColorStop(1, 'rgba(229,56,59,0)');
          ctx.fillStyle = g;
          ctx.fillRect(p[0] - d * 0.3, p[1] - d * 0.3, d * 0.6, d * 0.6);
        }
      }
      if (C > 0.3) {
        for (const [i, off] of [[145, 0], [374, 0.5], [145, 0.33], [374, 0.83]] as [number, number][]) {
          const p = dst[at.get(i)!];
          const phase = (t * 0.8 + off) % 1;
          const y = p[1] + d * 0.05 + phase * d * 0.75;
          ctx.globalAlpha = C * (phase < 0.12 ? phase / 0.12 : 1 - (phase - 0.12) / 0.88);
          ctx.fillStyle = '#2F6FEB';
          ctx.beginPath();
          ctx.ellipse(p[0], y, d * 0.03, d * 0.045, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
      // eye centres and the line between them, for glasses and heart eyes
      const eyeC = (a: number, b: number): Pt => {
        const p = dst[at.get(a)!];
        const q = dst[at.get(b)!];
        return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      };
      const eL = eyeC(33, 133);
      const eR = eyeC(263, 362);
      const eyeW = Math.hypot(P(33)[0] - P(133)[0], P(33)[1] - P(133)[1]);
      const angle = Math.atan2(eR[1] - eL[1], eR[0] - eL[0]);

      if (A > 0.05) {
        const nose = dst[at.get(1)!];
        const g = ctx.createRadialGradient(nose[0], nose[1], 0, nose[0], nose[1], d * 1.1);
        g.addColorStop(0, `rgba(229,56,59,${0.18 * A})`);
        g.addColorStop(1, 'rgba(229,56,59,0)');
        ctx.fillStyle = g;
        ctx.fillRect(nose[0] - d * 1.2, nose[1] - d * 1.2, d * 2.4, d * 2.4);
      }
      if (cur.love > 0.05) {
        ctx.globalAlpha = Math.min(1, cur.love * 1.4);
        ctx.fillStyle = '#E5383B';
        const pulse = 1 + 0.12 * Math.sin(t * 9);
        for (const e of [eL, eR]) heart(ctx, e[0], e[1], eyeW * 1.25 * pulse);
        ctx.globalAlpha = 1;
      }
      if (Ki > 0.3) {
        const m = dst[at.get(0)!];
        for (const off of [0, 0.5]) {
          const ph = (t * 0.7 + off) % 1;
          ctx.globalAlpha = Ki * (ph < 0.15 ? ph / 0.15 : 1 - (ph - 0.15) / 0.85);
          ctx.fillStyle = '#E5383B';
          heart(ctx, m[0] + d * 0.25 + ph * d * 0.35, m[1] - ph * d * 0.9, d * 0.22);
        }
        ctx.globalAlpha = 1;
      }
      if (cur.cool > 0.02) {
        // "Thug life" pixel glasses that drop in from above
        const rows = [
          'XXXXXXXXXXXXXXXXXXXXXXXXXX',
          '.XWWXXXXXXXX..XWWXXXXXXXX.',
          '.XXWWXXXXXXX..XXWWXXXXXXX.',
          '..XXXXXXXXX....XXXXXXXXX..',
          '...XXXXXXX......XXXXXXX...',
        ];
        const outerL = dst[at.get(33)!];
        const outerR = dst[at.get(263)!];
        const span = Math.hypot(outerR[0] - outerL[0], outerR[1] - outerL[1]) * 1.4;
        const cell = span / rows[0].length;
        const mid: Pt = [(eL[0] + eR[0]) / 2, (eL[1] + eR[1]) / 2];
        const drop = (1 - Math.min(1, cur.cool)) * d * 2.2;
        ctx.save();
        ctx.globalAlpha = Math.min(1, cur.cool * 2);
        ctx.translate(mid[0], mid[1] - cell * 1.2 - drop);
        ctx.rotate(angle);
        rows.forEach((row, y) =>
          [...row].forEach((ch, x) => {
            if (ch === '.') return;
            ctx.fillStyle = ch === 'W' ? '#FFFFFF' : '#111111';
            ctx.fillRect(-span / 2 + x * cell, y * cell, cell + 0.6, cell + 0.6);
          }),
        );
        ctx.restore();
      }
      if (N > 0.05) {
        // a big sweat drop sliding down the forehead, by the brow
        const brow = dst[at.get(L.browR[1])!];
        const ph = (t * 0.5) % 1;
        const x = brow[0];
        const y = brow[1] - d * 0.32 + ph * d * 0.5;
        const r = d * 0.13;
        ctx.globalAlpha = N * (ph < 0.12 ? ph / 0.12 : 1 - Math.max(0, ph - 0.7) / 0.3);
        ctx.fillStyle = '#2F6FEB';
        ctx.beginPath();
        ctx.moveTo(x, y - r * 1.9);
        ctx.bezierCurveTo(x + r * 0.35, y - r * 1.1, x + r, y - r * 0.4, x + r, y + r * 0.1);
        ctx.arc(x, y + r * 0.1, r, 0, Math.PI);
        ctx.bezierCurveTo(x - r, y - r * 0.4, x - r * 0.35, y - r * 1.1, x, y - r * 1.9);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,.75)';
        ctx.beginPath();
        ctx.ellipse(x - r * 0.4, y - r * 0.1, r * 0.18, r * 0.32, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      frame = requestAnimationFrame(render);
    };
    frame = requestAnimationFrame(render);
    return () => cancelAnimationFrame(frame);
  }, [rig, size]);

  const dims = fixedSize ? { width: fixedSize, height: fixedSize } : { width: '100%', height: '100%' };
  if (failed) {
    return (
      <div ref={box} className={`lf${className ? ` ${className}` : ''}`} style={dims}>
        <img src={src} alt="" />
        {!quiet && <span className="lf-note">Nem találtunk arcot</span>}
      </div>
    );
  }
  return (
    <div ref={box} className={`lf${className ? ` ${className}` : ''}`} style={dims}>
      {rig ? <canvas ref={canvas} /> : <img src={src} alt="" className={quiet ? undefined : 'lf-wait'} />}
    </div>
  );
};
