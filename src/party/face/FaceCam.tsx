import React, { useEffect, useRef, useState } from 'react';
import { FACE } from './face';
import './face.css';

const SIZE = 320;

/**
 * Front camera with a face guide: an oval, two eye marks and a mouth line.
 * The shot is the centre square, mirrored like the preview, at 320 px, so the
 * eyes and mouth land on the FACE spots. Falls back to the photo picker when
 * the camera is not available.
 */
export const FaceCam: React.FC<{ onShot: (dataUrl: string) => void; onFallback?: () => void }> = ({ onShot, onFallback }) => {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let alive = true;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 960 } }, audio: false })
      .then((s) => {
        if (!alive) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().then(() => setReady(true));
        }
      })
      .catch(() => setError('Nem érjük el a kamerát. Engedélyezd a böngészőben, vagy válassz képet.'));
    if (!navigator.mediaDevices) setError('Ez a böngésző nem ad kamerát. Válassz képet.');
    return () => {
      alive = false;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // A short countdown so the face is still and centred when the shot is taken.
  useEffect(() => {
    if (count === null) return;
    if (count === 0) {
      const v = video.current;
      if (v && v.videoWidth) {
        const side = Math.min(v.videoWidth, v.videoHeight);
        const canvas = document.createElement('canvas');
        canvas.width = SIZE;
        canvas.height = SIZE;
        const ctx = canvas.getContext('2d')!;
        ctx.translate(SIZE, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
        onShot(canvas.toDataURL('image/jpeg', 0.78));
      }
      setCount(null);
      return;
    }
    const t = window.setTimeout(() => setCount((c) => (c === null ? null : c - 1)), 700);
    return () => window.clearTimeout(t);
  }, [count, onShot]);

  const o = FACE.oval;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="fc">
        <video ref={video} playsInline muted />
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <mask id="fc-hole">
              <rect width="100" height="100" fill="#fff" />
              <ellipse cx={o.x * 100} cy={o.y * 100} rx={o.rx * 100} ry={o.ry * 100} fill="#000" />
            </mask>
          </defs>
          <rect className="shade" width="100" height="100" mask="url(#fc-hole)" />
          <ellipse className="ring" cx={o.x * 100} cy={o.y * 100} rx={o.rx * 100} ry={o.ry * 100} />
          <circle className="mark" cx={FACE.eyeL.x * 100} cy={FACE.eyeL.y * 100} r="4.5" />
          <circle className="mark" cx={FACE.eyeR.x * 100} cy={FACE.eyeR.y * 100} r="4.5" />
          <line className="mark-l" x1={FACE.mouth.x * 100 - 9} x2={FACE.mouth.x * 100 + 9} y1={FACE.mouth.y * 100} y2={FACE.mouth.y * 100} />
          {count !== null && count > 0 && (
            <text x="50" y="56" textAnchor="middle" fontSize="22" fontWeight="900" fill="#fff">
              {count}
            </text>
          )}
        </svg>
        <span className="hint">{error || 'Szemed a két körbe, szád a vonalra. Egyenesen a kamerába.'}</span>
      </div>
      <button className="btn p lg full" type="button" disabled={!ready || count !== null} onClick={() => setCount(3)}>
        {count !== null ? 'Mosolyogj' : 'Fotó'}
      </button>
      {(error || onFallback) && onFallback && (
        <button className="btn g full" type="button" onClick={onFallback}>
          Kép választása
        </button>
      )}
    </div>
  );
};
