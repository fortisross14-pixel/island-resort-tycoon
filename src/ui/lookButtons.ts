import type { InteriorScene } from '../render/interiorScene';

const TURN = '<svg viewBox="0 0 24 24" class="ico"><path d="M12 4a8 8 0 0 1 7.7 6h2.1L18.5 14 15 10h2.6A6 6 0 1 0 18 14.5l1.9.6A8 8 0 1 1 12 4z"/></svg>';

/** The camera buttons of the two room editors. */
export const LOOK_BUTTONS = `<div class="int-zoom" role="group" aria-label="View">
  <button data-look="left" aria-label="Turn view left">${TURN}</button>
  <button data-look="right" class="mirror" aria-label="Turn view right">${TURN}</button>
  <button data-look="in" aria-label="Zoom in">+</button>
  <button data-look="out" aria-label="Zoom out">−</button>
  <button data-look="plan" class="words" aria-pressed="false">Plan</button>
</div>`;

/** Handles a tap on one of them. True if it was. */
export function onLook(t: HTMLElement, scene: InteriorScene | null): boolean {
  const b = t.closest<HTMLElement>('[data-look]');
  if (!b || !scene) return false;
  switch (b.dataset.look) {
    case 'left': scene.turn(-1); break;
    case 'right': scene.turn(1); break;
    case 'in': scene.zoomBy(1.35); break;
    case 'out': scene.zoomBy(0.74); break;
    case 'plan':
      scene.setPlan(!scene.plan);
      b.textContent = scene.plan ? '3D' : 'Plan';
      b.setAttribute('aria-pressed', String(scene.plan));
  }
  return true;
}

/**
 * Strokes on a canvas are the game's own. Left alone, the browser takes the end of a swipe for
 * a glide and swallows the next tap, wherever it lands.
 */
export function ownStrokes(canvas: HTMLCanvasElement): void {
  canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
}

/** Two fingers twisting: a small one is just a pinch, so it only counts once it's clearly meant. */
export class Twist {
  private last = 0;
  private sum = 0;

  start(angle: number): void {
    this.last = angle;
    this.sum = 0;
  }

  by(angle: number): number {
    let d = angle - this.last;
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    this.last = angle;
    this.sum += d;
    return Math.abs(this.sum) > 0.2 ? d : 0;
  }
}
