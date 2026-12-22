import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';

/**
 * Christmas party, one page with four views:
 *   /party.html              phone: sign up, tip, react, polls
 *   /party.html?view=admin   organiser phone, behind a PIN
 *   /party.html?view=wall    LED wall, split FIFA and pool
 *   /party.html?view=demo    demo reel of the wall moments, fake players
 *   /party.html?view=faces   try-out of the face gestures, saves nothing
 * Each view loads only its own code and styles.
 */
const params = new URLSearchParams(window.location.search);
// Short links (rewritten to party.html on Vercel): /fal, /szervezo, /arcok, /buli.
const SHORT: Record<string, string> = { '/fal': 'wall', '/szervezo': 'admin', '/arcok': 'faces' };
const view = params.get('demo') === '1' ? 'demo' : (SHORT[window.location.pathname.replace(/\/$/, '')] ?? params.get('view'));
const root = createRoot(document.getElementById('root')!);

const load =
  view === 'wall'
    ? import('./wall/WallApp.tsx').then((m) => m.WallApp)
    : view === 'admin'
      ? import('./phone/AdminApp.tsx').then((m) => m.AdminApp)
      : view === 'faces'
        ? import('./face/FaceDemo.tsx').then((m) => m.FaceDemo)
        : view === 'demo'
        ? import('./show/ShowReel.tsx').then((m) => m.ShowReel)
        : import('./phone/PhoneApp.tsx').then((m) => m.PhoneApp);

load
  .then((View) =>
    root.render(
      <StrictMode>
        <ErrorBoundary>
          <View />
        </ErrorBoundary>
      </StrictMode>,
    ),
  )
  .catch((error: unknown) => {
    console.error('Failed to load the party page:', error);
    document.getElementById('root')!.textContent = 'Nem sikerült betölteni. Töltsd újra az oldalt.';
  });
