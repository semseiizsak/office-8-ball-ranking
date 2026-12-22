/**
 * Where the face sits in every party photo. The camera guide puts the eyes and
 * mouth on these spots (fractions of the square photo), so the wall can move
 * them for small gestures without any face detection.
 */
export const FACE = {
  eyeL: { x: 0.37, y: 0.42 },
  eyeR: { x: 0.63, y: 0.42 },
  mouth: { x: 0.5, y: 0.7 },
  oval: { x: 0.5, y: 0.5, rx: 0.3, ry: 0.4 },
} as const;

export type Mood = 'idle' | 'smile' | 'laugh' | 'cry' | 'shock' | 'wink' | 'smirk' | 'kiss' | 'angry' | 'yawn' | 'skeptic' | 'love' | 'cool' | 'nervous';

export const MOODS: { mood: Mood; label: string }[] = [
  { mood: 'smile', label: 'Mosoly' },
  { mood: 'laugh', label: 'Nevetés' },
  { mood: 'cry', label: 'Sírás' },
  { mood: 'shock', label: 'Döbbenet' },
  { mood: 'wink', label: 'Kacsintás' },
  { mood: 'smirk', label: 'Félmosoly' },
  { mood: 'kiss', label: 'Puszi' },
  { mood: 'love', label: 'Szerelmes' },
  { mood: 'cool', label: 'Laza' },
  { mood: 'nervous', label: 'Izgulós' },
  { mood: 'skeptic', label: 'Gyanakvó' },
  { mood: 'angry', label: 'Mérges' },
  { mood: 'yawn', label: 'Ásítás' },
  { mood: 'idle', label: 'Pislogás' },
];

/** A drawn sample face on the same spots, for trying the gestures without a camera. */
export function sampleFace(): string {
  const p = (v: number) => Math.round(v * 320);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320">
<rect width="320" height="320" fill="#0EA650"/>
<ellipse cx="160" cy="${p(0.52)}" rx="${p(0.31)}" ry="${p(0.4)}" fill="#F2C9A0"/>
<ellipse cx="160" cy="${p(0.16)}" rx="${p(0.33)}" ry="${p(0.15)}" fill="#111111"/>
<ellipse cx="${p(FACE.eyeL.x)}" cy="${p(FACE.eyeL.y)}" rx="16" ry="11" fill="#FFFFFF"/>
<ellipse cx="${p(FACE.eyeR.x)}" cy="${p(FACE.eyeR.y)}" rx="16" ry="11" fill="#FFFFFF"/>
<circle cx="${p(FACE.eyeL.x)}" cy="${p(FACE.eyeL.y)}" r="7" fill="#111111"/>
<circle cx="${p(FACE.eyeR.x)}" cy="${p(FACE.eyeR.y)}" r="7" fill="#111111"/>
<rect x="${p(FACE.eyeL.x) - 18}" y="${p(FACE.eyeL.y) - 36}" width="36" height="6" rx="3" fill="#6B4A2E"/>
<rect x="${p(FACE.eyeR.x) - 18}" y="${p(FACE.eyeR.y) - 36}" width="36" height="6" rx="3" fill="#6B4A2E"/>
<ellipse cx="160" cy="${p(0.56)}" rx="9" ry="14" fill="#E3B288"/>
<rect x="${160 - 30}" y="${p(FACE.mouth.y) - 7}" width="60" height="14" rx="7" fill="#B23A3A"/>
</svg>`;
  return 'data:image/svg+xml;base64,' + btoa(svg);
}
