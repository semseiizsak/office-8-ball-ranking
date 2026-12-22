import React from 'react';
import { FACE, Mood } from './face';
import './face.css';

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

/**
 * A party photo that can pull small faces. Copies of the eye and mouth spots
 * are stacked on the photo and moved with CSS; a patch of skin from just above
 * each eye slides over it to close it. Works only with photos taken with the
 * face guide (see FaceCam), since the spots are fixed.
 */
export const FaceAvatar: React.FC<{ src: string; mood: Mood; size?: string; className?: string }> = ({ src, mood, size, className }) => {
  const vars = {
    '--img': `url("${src}")`,
    '--ex1': pct(FACE.eyeL.x),
    '--ex2': pct(FACE.eyeR.x),
    '--ey': pct(FACE.eyeL.y),
    '--mx': pct(FACE.mouth.x),
    '--my': pct(FACE.mouth.y),
    ...(size ? { '--fa': size } : {}),
  } as React.CSSProperties;
  const e1 = { x: FACE.eyeL.x * 100, y: FACE.eyeL.y * 100 };
  const e2 = { x: FACE.eyeR.x * 100, y: FACE.eyeR.y * 100 };
  return (
    <div className={`fa m-${mood}${className ? ` ${className}` : ''}`} style={vars} role="img" aria-label={mood}>
      <div className="fa-head">
        <div className="fa-layer fa-base" />
        <div className="fa-layer fa-eye l" />
        <div className="fa-layer fa-eye r" />
        <div className="fa-layer fa-mouth" />
        <div className="fa-layer fa-lid l" />
        <div className="fa-layer fa-lid r" />
        <svg className="fa-draw" viewBox="0 0 100 100" aria-hidden="true">
          {/* closed eyes: happy arcs, and a flat line for a blink or wink */}
          <path className="arc l" d={`M ${e1.x - 7} ${e1.y + 1.5} Q ${e1.x} ${e1.y - 5} ${e1.x + 7} ${e1.y + 1.5}`} />
          <path className="arc r" d={`M ${e2.x - 7} ${e2.y + 1.5} Q ${e2.x} ${e2.y - 5} ${e2.x + 7} ${e2.y + 1.5}`} />
          <path className="shut l" d={`M ${e1.x - 7} ${e1.y} Q ${e1.x} ${e1.y + 3} ${e1.x + 7} ${e1.y}`} />
          <path className="shut r" d={`M ${e2.x - 7} ${e2.y} Q ${e2.x} ${e2.y + 3} ${e2.x + 7} ${e2.y}`} />
          <ellipse className="blush l" cx={e1.x - 3} cy={e1.y + 13} rx="7" ry="4" />
          <ellipse className="blush r" cx={e2.x + 3} cy={e2.y + 13} rx="7" ry="4" />
        </svg>
        <span className="fa-tear l" />
        <span className="fa-tear r" />
        <span className="fa-tear l d2" />
        <span className="fa-tear r d2" />
      </div>
    </div>
  );
};
