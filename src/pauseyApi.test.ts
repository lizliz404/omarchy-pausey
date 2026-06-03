// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { Snapshot } from './pauseyTypes';

const importFreshApi = async (search: string) => {
  vi.resetModules();
  window.history.replaceState(null, '', `/${search}`);
  return import('./pauseyApi');
};

describe('Pausey preview API', () => {
  it('uses an interactive mock API when demo=1 is present', async () => {
    const { createPauseyApi } = await importFreshApi('?demo=1');
    const api = createPauseyApi();

    expect(api.isDemo).toBe(true);
    expect(api.isTauri).toBe(false);

    let snapshot = await api.invoke<Snapshot>('get_state');
    expect(snapshot.engine.phase).toBe('Warning');

    await api.invoke('force_break');
    await api.invoke('show_overlay');
    snapshot = await api.invoke<Snapshot>('get_state');

    expect(snapshot.engine.phase).toBe('BreakActive');
    expect(snapshot.engine.environment.overlay_visible).toBe(true);
    expect(snapshot.should_show_overlay).toBe(true);
  });

  it('keeps safety release independent from emergency bypass quota', async () => {
    const { createPauseyApi } = await importFreshApi('?demo=1');
    const api = createPauseyApi();

    await api.invoke('update_settings', { workSeconds: 60, breakSeconds: 60, warningSeconds: 10 });
    await api.invoke('force_break');
    await api.invoke('emergency_bypass', { note: 'real demo emergency' });
    await api.invoke('force_break');
    await api.invoke('emergency_bypass', { note: 'second real demo emergency' });

    await expect(api.invoke('emergency_bypass', { note: 'third emergency blocked' })).rejects.toThrow('Demo bypass limit reached');

    await api.invoke('force_break');
    const released = await api.invoke<Snapshot>('safety_release', { note: 'keyboard fail-safe' });

    expect(released.engine.phase).toBe('Working');
    expect(released.engine.emergency_bypasses_today).toBe(2);
    expect(released.engine.audit[released.engine.audit.length - 1]?.kind).toBe('SafetyReleased');
  });

  it('pauses break countdown on invalid rest and auto releases after fail-safe timeout', async () => {
    const { createPauseyApi, isMockPauseyApi } = await importFreshApi('?demo=1');
    const api = createPauseyApi();

    if (!isMockPauseyApi(api)) throw new Error('Expected demo mode to expose tick()');
    await api.invoke('update_settings', { workSeconds: 60, breakSeconds: 30, warningSeconds: 10 });
    await api.invoke('force_break');
    await api.invoke('show_overlay');
    await api.invoke('simulate_environment', { overlayVisible: false, displayOn: true, sessionUnlocked: true, systemAwake: true });

    api.tick(59);
    let snapshot = await api.invoke<Snapshot>('get_state');
    expect(snapshot.engine.phase).toBe('BreakPaused');
    expect(snapshot.engine.break_counted_seconds).toBe(0);
    expect(snapshot.engine.ignored_break_seconds).toBe(59);

    api.tick(1);
    snapshot = await api.invoke<Snapshot>('get_state');
    expect(snapshot.engine.phase).toBe('Working');
    expect(snapshot.engine.audit[snapshot.engine.audit.length - 1]?.kind).toBe('SafetyReleased');
  });
});
