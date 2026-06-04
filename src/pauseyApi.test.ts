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

  it('auto-saves settings changes without requiring a save button step', async () => {
    const { createPauseyApi } = await importFreshApi('?demo=1');
    const api = createPauseyApi();

    const updated = await api.invoke<Snapshot>('update_settings', { workSeconds: 180, breakSeconds: 75, warningSeconds: 15 });

    expect(updated.engine.settings.work_seconds).toBe(180);
    expect(updated.engine.settings.break_seconds).toBe(75);
    expect(updated.engine.settings.warning_seconds).toBe(15);
    expect(updated.engine.audit[updated.engine.audit.length - 1]?.kind).toBe('SettingsChanged');
  });

  it('does not allow safety release during a normal valid forced break', async () => {
    const { createPauseyApi } = await importFreshApi('?demo=1');
    const api = createPauseyApi();

    await api.invoke('force_break');
    await api.invoke('show_overlay');

    await expect(api.invoke('safety_release', { note: 'ordinary escape attempt' })).rejects.toThrow('Safety release is only available after invalid rest conditions persist');

    const snapshot = await api.invoke<Snapshot>('get_state');
    expect(snapshot.engine.phase).toBe('BreakActive');
    expect(snapshot.engine.emergency_bypasses_today).toBe(0);
  });

  it('keeps emergency bypass quota separate from invalid-rest fail-safe release', async () => {
    const { createPauseyApi, isMockPauseyApi } = await importFreshApi('?demo=1');
    const api = createPauseyApi();

    if (!isMockPauseyApi(api)) throw new Error('Expected demo mode to expose tick()');
    await api.invoke('update_settings', { workSeconds: 60, breakSeconds: 30, warningSeconds: 10 });
    await api.invoke('force_break');
    await api.invoke('emergency_bypass', { note: 'real demo emergency' });
    await api.invoke('force_break');
    await api.invoke('emergency_bypass', { note: 'second real demo emergency' });

    await expect(api.invoke('emergency_bypass', { note: 'third emergency blocked' })).rejects.toThrow('Demo bypass limit reached');

    await api.invoke('force_break');
    await api.invoke('show_overlay');
    await api.invoke('simulate_environment', { overlayVisible: false, displayOn: true, sessionUnlocked: true, systemAwake: true });
    api.tick(60);
    const released = await api.invoke<Snapshot>('get_state');

    expect(released.engine.phase).toBe('Working');
    expect(released.engine.emergency_bypasses_today).toBe(2);
    expect(released.engine.audit[released.engine.audit.length - 1]?.kind).toBe('SafetyReleased');
  });

  it('counts down while the forced overlay is visible and rest conditions are valid', async () => {
    const { createPauseyApi, isMockPauseyApi } = await importFreshApi('?demo=1');
    const api = createPauseyApi();

    if (!isMockPauseyApi(api)) throw new Error('Expected demo mode to expose tick()');
    await api.invoke('update_settings', { workSeconds: 60, breakSeconds: 30, warningSeconds: 10 });
    await api.invoke('force_break');
    await api.invoke('show_overlay');

    api.tick(5);
    const snapshot = await api.invoke<Snapshot>('get_state');

    expect(snapshot.engine.phase).toBe('BreakActive');
    expect(snapshot.engine.break_counted_seconds).toBe(5);
    expect(snapshot.break_progress).toBeCloseTo(5 / 30);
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
