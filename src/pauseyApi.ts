import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { CommandName, MockablePauseyApi, OverlaySnapshot, PauseyApi, PlatformEnvironment, Snapshot } from './pauseyTypes';
import { fallback } from './pauseyTypes';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const now = () => new Date().toISOString();

function progress(snapshot: Snapshot): Snapshot {
  const next = clone(snapshot);
  const { engine } = next;
  next.work_progress = engine.settings.work_seconds === 0 ? 1 : Math.min(1, engine.worked_seconds / engine.settings.work_seconds);
  next.break_progress = engine.settings.break_seconds === 0 ? 1 : Math.min(1, engine.break_counted_seconds / engine.settings.break_seconds);
  next.should_show_overlay = ['BreakRequired', 'BreakActive', 'BreakPaused'].includes(engine.phase);
  return next;
}

function audit(snapshot: Snapshot, kind: unknown, note: string) {
  snapshot.engine.audit.push({ at: now(), kind, note });
  snapshot.engine.audit = snapshot.engine.audit.slice(-40);
}

function createDemoSnapshot(): Snapshot {
  const snapshot = clone(fallback);
  snapshot.engine.settings = { work_seconds: 90, break_seconds: 120, warning_seconds: 20, max_emergency_bypasses_per_day: 2 };
  snapshot.engine.worked_seconds = 72;
  snapshot.engine.phase = 'Warning';
  audit(snapshot, 'DemoStarted', 'browser demo mode uses a mocked Pausey API');
  return progress(snapshot);
}

class MockPauseyApi implements PauseyApi {
  isTauri = false;
  isDemo = true;
  private snapshot = createDemoSnapshot();
  private platformEnv: PlatformEnvironment = {
    platform: 'web-preview',
    display_on: true,
    session_unlocked: true,
    system_awake: true,
    confidence: 'mocked',
    notes: ['React/TS preview only. Real topmost, focus, shortcut, and OS signals still require Tauri verification.'],
  };
  private overlaySnapshot: OverlaySnapshot = {
    monitors: [{ label: 'overlay-preview', name: 'Preview monitor', x: 0, y: 0, width: 1440, height: 900, scale_factor: 1 }],
    overlay_labels: [],
  };

  async invoke<T>(command: CommandName, args?: Record<string, unknown>, local?: () => T): Promise<T> {
    switch (command) {
      case 'get_state':
        return this.state<T>();
      case 'get_platform_environment':
        return clone(this.platformEnv) as T;
      case 'get_overlay_snapshot':
        return clone(this.overlaySnapshot) as T;
      case 'update_settings':
        this.snapshot.engine.settings.work_seconds = Number(args?.workSeconds ?? this.snapshot.engine.settings.work_seconds);
        this.snapshot.engine.settings.break_seconds = Number(args?.breakSeconds ?? this.snapshot.engine.settings.break_seconds);
        this.snapshot.engine.settings.warning_seconds = Number(args?.warningSeconds ?? this.snapshot.engine.settings.warning_seconds);
        audit(this.snapshot, 'SettingsChanged', 'demo settings updated');
        return this.state<T>();
      case 'force_break':
        this.requireBreak('demo force break');
        return this.state<T>();
      case 'show_overlay':
        this.overlaySnapshot.overlay_labels = ['overlay-preview'];
        this.snapshot.engine.environment.overlay_visible = true;
        if (this.snapshot.engine.phase === 'BreakRequired' || this.snapshot.engine.phase === 'BreakPaused') {
          this.snapshot.engine.phase = 'BreakActive';
        }
        audit(this.snapshot, 'OverlayShown', 'mock overlay opened');
        return clone(this.overlaySnapshot) as T;
      case 'hide_overlay':
        this.overlaySnapshot.overlay_labels = [];
        this.snapshot.engine.environment.overlay_visible = false;
        if (this.snapshot.should_show_overlay) this.snapshot.engine.phase = 'BreakPaused';
        audit(this.snapshot, 'OverlayHidden', 'mock overlay hidden');
        return clone(this.overlaySnapshot) as T;
      case 'simulate_environment':
        this.snapshot.engine.environment = {
          overlay_visible: Boolean(args?.overlayVisible ?? this.snapshot.engine.environment.overlay_visible),
          display_on: Boolean(args?.displayOn ?? this.snapshot.engine.environment.display_on),
          session_unlocked: Boolean(args?.sessionUnlocked ?? this.snapshot.engine.environment.session_unlocked),
          system_awake: Boolean(args?.systemAwake ?? this.snapshot.engine.environment.system_awake),
        };
        this.platformEnv = { ...this.platformEnv, ...this.snapshot.engine.environment };
        audit(this.snapshot, 'EnvironmentChanged', 'demo environment toggled');
        this.applyEnvironment();
        return this.state<T>();
      case 'emergency_bypass':
        if (this.snapshot.engine.emergency_bypasses_today >= this.snapshot.engine.settings.max_emergency_bypasses_per_day) {
          throw new Error('Demo bypass limit reached');
        }
        this.snapshot.engine.emergency_bypasses_today += 1;
        this.reset('EmergencyBypassed', String(args?.note ?? 'demo emergency bypass'));
        return this.state<T>();
      case 'safety_release':
        if (this.snapshot.engine.phase !== 'BreakPaused' || this.snapshot.engine.ignored_break_seconds < this.failSafeTimeoutSeconds()) {
          throw new Error('Safety release is only available after invalid rest conditions persist');
        }
        this.reset('SafetyReleased', String(args?.note ?? 'demo safety release'));
        return this.state<T>();
      default:
        if (local) return local();
        throw new Error(`Unsupported demo command: ${command}`);
    }
  }

  tick(seconds = 1) {
    const { engine } = this.snapshot;
    if (engine.phase === 'Working' || engine.phase === 'Warning') {
      engine.worked_seconds = Math.min(engine.settings.work_seconds, engine.worked_seconds + seconds);
      if (engine.worked_seconds + engine.settings.warning_seconds >= engine.settings.work_seconds && engine.worked_seconds < engine.settings.work_seconds) {
        engine.phase = 'Warning';
      }
      if (engine.worked_seconds >= engine.settings.work_seconds) this.requireBreak('demo work interval elapsed');
      this.snapshot = progress(this.snapshot);
      return;
    }

    if (engine.phase === 'BreakRequired' || engine.phase === 'BreakActive' || engine.phase === 'BreakPaused') {
      if (engine.environment.overlay_visible && engine.environment.display_on && engine.environment.session_unlocked && engine.environment.system_awake) {
        engine.phase = 'BreakActive';
        engine.break_counted_seconds = Math.min(engine.settings.break_seconds, engine.break_counted_seconds + seconds);
        if (engine.break_counted_seconds >= engine.settings.break_seconds) this.reset('BreakCompleted', 'demo break completed');
      } else {
        engine.phase = 'BreakPaused';
        engine.ignored_break_seconds += seconds;
        if (engine.ignored_break_seconds >= this.failSafeTimeoutSeconds()) {
          this.reset('SafetyReleased', 'demo invalid rest timeout released control');
        }
      }
      this.snapshot = progress(this.snapshot);
    }
  }

  private state<T>(): T {
    return progress(this.snapshot) as T;
  }

  private requireBreak(note: string) {
    this.snapshot.engine.phase = 'BreakRequired';
    this.snapshot.engine.worked_seconds = this.snapshot.engine.settings.work_seconds;
    this.snapshot.engine.break_counted_seconds = 0;
    this.snapshot.engine.ignored_break_seconds = 0;
    audit(this.snapshot, 'BreakRequired', note);
  }

  private applyEnvironment() {
    const env = this.snapshot.engine.environment;
    if (this.snapshot.should_show_overlay && (!env.overlay_visible || !env.display_on || !env.session_unlocked || !env.system_awake)) {
      this.snapshot.engine.phase = 'BreakPaused';
    }
    this.snapshot = progress(this.snapshot);
  }

  private failSafeTimeoutSeconds() {
    return Math.min(300, Math.max(60, this.snapshot.engine.settings.break_seconds * 2));
  }

  private reset(kind: 'EmergencyBypassed' | 'SafetyReleased' | 'BreakCompleted', note: string) {
    audit(this.snapshot, kind, note);
    this.snapshot.engine.phase = 'Working';
    this.snapshot.engine.worked_seconds = 0;
    this.snapshot.engine.break_counted_seconds = 0;
    this.snapshot.engine.ignored_break_seconds = 0;
    this.snapshot.engine.environment.overlay_visible = false;
    this.overlaySnapshot.overlay_labels = [];
    this.snapshot = progress(this.snapshot);
  }
}

class TauriPauseyApi implements PauseyApi {
  isTauri = true;
  isDemo = false;

  async invoke<T>(command: CommandName, args?: Record<string, unknown>, local?: () => T): Promise<T> {
    try {
      return await tauriInvoke<T>(command, args);
    } catch (error) {
      if (local) return local();
      throw error;
    }
  }
}

class BrowserPreviewApi implements PauseyApi {
  isTauri = false;
  isDemo = false;

  async invoke<T>(command: CommandName, _args?: Record<string, unknown>, local?: () => T): Promise<T> {
    if (local) return local();
    throw new Error(`Tauri command unavailable in browser preview: ${command}`);
  }
}

export function createPauseyApi(): PauseyApi {
  const params = new URLSearchParams(location.search);
  if (params.has('demo')) return new MockPauseyApi();
  if ('__TAURI_INTERNALS__' in window) return new TauriPauseyApi();
  return new BrowserPreviewApi();
}

export function isMockPauseyApi(api: PauseyApi): api is MockablePauseyApi {
  return api.isDemo;
}
