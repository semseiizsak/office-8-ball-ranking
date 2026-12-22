import React from 'react';
import { LiveFace } from './face/LiveFace';
import type { Mood } from './face/face';

/** Two-letter monogram for someone without a photo. */
export const monogram = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase() || '?';

/** Design-system avatar: the photo if there is one, the monogram on neutral grey otherwise. */
/**
 * Design-system avatar: the photo if there is one, the monogram on neutral grey otherwise.
 * With a mood, a photo with a face in it pulls that face (see LiveFace).
 */
export const PartyAvatar: React.FC<{ name: string; src: string | null; size?: number | string; className?: string; mood?: Mood }> = ({
  name,
  src,
  size,
  className = '',
  mood,
}) => (
  <span className={`av ${className}`} style={size ? { width: size, height: size } : undefined} aria-hidden="true">
    {src && mood ? <LiveFace src={src} mood={mood} quiet /> : src ? <img src={src} alt="" /> : monogram(name)}
  </span>
);
