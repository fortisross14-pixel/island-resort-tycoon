import './style.css';
import { Game } from './game';
import { openStore } from './store';
import { watchInstall } from './ui/install';

watchInstall();

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
// Saves are read first; that takes a few milliseconds and never fails.
void openStore().then(() => {
  // Handy for poking at the sim from the console during playtests.
  (window as unknown as { game: Game }).game = new Game(canvas, hud);
});

// Installable and playable offline (production builds only, so dev reloads stay fresh).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* no offline mode; the game still works */
    });
  });
}
