// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

async function renderOverlayRoute() {
  vi.resetModules();
  document.body.innerHTML = '<div id="root"></div>';
  window.history.replaceState(null, '', '/?demo=1&view=overlay');
  await import('./main');
  await vi.dynamicImportSettled();
  // React commit can land after module evaluation settles — wait for the gatekeeper tree.
  const started = Date.now();
  while (!document.querySelector('[data-overlay-countdown]') && Date.now() - started < 2000) {
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('Pausey overlay gatekeeper media', () => {
  it('renders configurable entry and loop video slots for the forced-break gatekeeper', async () => {
    await renderOverlayRoute();

    const entryVideo = document.querySelector<HTMLVideoElement>('video[data-gatekeeper-video="entry"]');
    const loopVideo = document.querySelector<HTMLVideoElement>('video[data-gatekeeper-video="loop"]');

    expect(entryVideo).not.toBeNull();
    expect(loopVideo).not.toBeNull();
    expect(entryVideo?.getAttribute('preload')).toBe('auto');
    expect(entryVideo?.muted).toBe(true);
    expect(loopVideo?.loop).toBe(true);
  });

  it('promotes the remaining break time into a dedicated screen-blocking countdown layer', async () => {
    await renderOverlayRoute();

    const countdown = document.querySelector<HTMLElement>('[data-overlay-countdown]');

    expect(countdown).not.toBeNull();
    expect(countdown?.textContent).toContain('left');
    expect(countdown?.closest('.overlay-card')).toBeNull();
  });
});
