import React from 'react';
import { monogram, PartyData, playerById, XMatch, XPlayer } from '../api';
import '@phosphor-icons/web/regular';
import '@phosphor-icons/web/fill';
import '../ds/tokens.css';
import '../ds/components.css';
import './phone.css';

/** Phosphor icon, sized by the DS `[data-i]` rule. */
export const Icon: React.FC<{ n: string; fill?: boolean; className?: string }> = ({ n, fill, className }) => (
  <i data-i="" className={`${fill ? 'ph-fill' : 'ph'} ph-${n}${className ? ` ${className}` : ''}`} aria-hidden="true" />
);

export const Avatar: React.FC<{ player: Pick<XPlayer, 'name' | 'photo'> | null; size?: 'xs' | 'sm' | 'lg' | 'xl' }> = ({ player, size }) => {
  const cls = `av${size ? ` ${size}` : ''}${player?.photo ? ' ph' : ''}`;
  if (!player) return <span className={`av n${size ? ` ${size}` : ''}`}>?</span>;
  return <span className={cls}>{player.photo ? <img src={player.photo} alt="" /> : monogram(player.name)}</span>;
};

export const Logo: React.FC = () => <img className="logo" src="/party/logo-green.png" alt="Simon's Burger" />;

export const matchPlayers = (data: PartyData, match: XMatch) => ({
  a: playerById(data, match.a_id),
  b: playerById(data, match.b_id),
});

/**
 * Opens the camera (front on phones) and returns a 320 px square JPEG data URL,
 * small enough to live in the database and travel over realtime.
 */
export async function squarePhoto(file: File, size = 320): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('bad_photo'));
      el.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.72);
  } finally {
    URL.revokeObjectURL(url);
  }
}
