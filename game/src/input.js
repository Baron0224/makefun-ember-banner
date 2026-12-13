// Mouse and keyboard input: converts raw browser events into game intents
// (tile clicks, button clicks, hotkeys) that main.js interprets.
import { CANVAS } from './config.js';

/**
 * Wire input on the canvas. Handlers receive canvas-space pixels (1280x800 logical),
 * so the game never cares how large the window is.
 */
export function createInput(canvas, handlers) {
  function toCanvasPixels(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      px: ((event.clientX - rect.left) / rect.width) * CANVAS.width,
      py: ((event.clientY - rect.top) / rect.height) * CANVAS.height,
    };
  }
  canvas.addEventListener('pointermove', (event) => {
    const { px, py } = toCanvasPixels(event);
    handlers.onPointerMove(px, py);
  });
  canvas.addEventListener('pointerdown', (event) => {
    const { px, py } = toCanvasPixels(event);
    handlers.onPointerDown(px, py);
  });
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') event.preventDefault();
    if (event.key === ' ') event.preventDefault();
    handlers.onKey(event.key);
  });
}
