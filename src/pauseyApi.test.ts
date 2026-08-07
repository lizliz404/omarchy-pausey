// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Snapshot } from './pauseyTypes';

const importFreshApi = async (search: string) => {
  vi.resetModules();
  window.history.replaceState(null, '', `/${search}`);
  return import('./pauseyApi');
};

beforeEach(() => {
  localStorage.clear();
});

describe('Pausey preview API', () => {
  it('uses an interactive mock API in the browser by default', async () => {
    const { createPauseyApi } = await importFreshApi('');
    const api = createPauseyApi();

    expect(api.isDemo).toBe(true);
    expect(api.isTauri).toBe(false);

    let snapshot = await api.invoke<Snapshot>('get_state');
    expect(snapshot.engine.phase).toBe('Warning');

    await api.invoke('force_break');
    snapshot = await api.invoke<Snapshot>('get_state');

    expect(snapshot.engine.phase).toBe('BreakActive');
    expect(snapshot.engine.environment.overlay_visible).toBe(true);
    expect(snapshot.should_show_overlay).toBe(true);
  });

  it('can opt into a static non-interactive preview shell', async () => {
    const { createPauseyApi } = await importFreshApi('?static=1');
    const api = createPauseyApi();
    expect(api.isDemo).toBe(false);
    expect(api.isTauri).toBe(false);
    await expect(api.invoke('force_break')).rejects.toThrow(/unavailable in browser preview/i);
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

    // Quota is only consulted during a break phase (matches Rust). Outside a break, bypass is refused first.
    await api.invoke('force_break');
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

  it('rejects emergency bypass without a real reason or outside break phases', async () => {
    const { createPauseyApi } = await importFreshApi('');
    const api = createPauseyApi();

    await expect(api.invoke('emergency_bypass', { note: 'short' })).rejects.toThrow(/real reason/i);
    await expect(api.invoke('emergency_bypass', { note: 'not in a break yet' })).rejects.toThrow(/only available during a required break/i);

    await api.invoke('force_break');
    const bypassed = await api.invoke<Snapshot>('emergency_bypass', { note: 'dentist appointment now' });
    expect(bypassed.engine.phase).toBe('Working');
    expect(bypassed.engine.emergency_bypasses_today).toBe(1);
    expect(bypassed.engine.audit.some((event) => event.kind === 'EmergencyBypassed')).toBe(true);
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
