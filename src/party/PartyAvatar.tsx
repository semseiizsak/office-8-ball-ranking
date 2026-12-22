import React from 'react';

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
export const PartyAvatar: React.FC<{ name: string; src: string | null; size?: number | string; className?: string }> = ({
  name,
  src,
  size,
  className = '',
}) => (
  <span className={`av ${className}`} style={size ? { width: size, height: size } : undefined} aria-hidden="true">
    {src ? <img src={src} alt="" /> : monogram(name)}
  </span>
);
