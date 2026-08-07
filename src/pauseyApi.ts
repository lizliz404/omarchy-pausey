import { invoke as tauriInvoke } from '@tauri-apps/api/core';
import type { CommandName, MockablePauseyApi, OverlaySnapshot, PauseyApi, PlatformEnvironment, Snapshot } from './pauseyTypes';
import { fallback } from './pauseyTypes';

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const now = () => new Date().toISOString();
const DEMO_SETTINGS_KEY = 'pausey.demo.settings';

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

function loadDemoSettings(): Partial<Snapshot['engine']['settings']> | null {
  try {
    const raw = localStorage.getItem(DEMO_SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Snapshot['engine']['settings']>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function persistDemoSettings(settings: Snapshot['engine']['settings']) {
  try {
    localStorage.setItem(DEMO_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota / private-mode failures; demo still works in-memory.
  }
}

function createDemoSnapshot(): Snapshot {
  const snapshot = clone(fallback);
  // Short intervals so the browser Agile loop is completable without waiting out a fake pomodoro.
  snapshot.engine.settings = {
    work_seconds: 60,
    break_seconds: 25,
    warning_seconds: 10,
    max_emergency_bypasses_per_day: 2,
  };
  const saved = loadDemoSettings();
  if (saved) {
    if (typeof saved.work_seconds === 'number' && saved.work_seconds > 0) snapshot.engine.settings.work_seconds = saved.work_seconds;
    if (typeof saved.break_seconds === 'number' && saved.break_seconds > 0) snapshot.engine.settings.break_seconds = saved.break_seconds;
    if (typeof saved.warning_seconds === 'number' && saved.warning_seconds >= 0) snapshot.engine.settings.warning_seconds = saved.warning_seconds;
    if (typeof saved.max_emergency_bypasses_per_day === 'number' && saved.max_emergency_bypasses_per_day >= 0) {
      snapshot.engine.settings.max_emergency_bypasses_per_day = saved.max_emergency_bypasses_per_day;
    }
  }
  // Start inside the warning window so the demo immediately shows "break coming".
  const warn = Math.max(1, snapshot.engine.settings.warning_seconds);
  snapshot.engine.worked_seconds = Math.max(0, snapshot.engine.settings.work_seconds - warn);
  snapshot.engine.phase = 'Warning';
  audit(snapshot, 'DemoStarted', 'browser demo mode uses a mocked Pausey API — not real OS enforcement');
  return progress(snapshot);
}

const BREAK_PHASES = new Set(['BreakRequired', 'BreakActive', 'BreakPaused']);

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
    notes: [
      'Interactive browser demo. Overlay visibility, lock, sleep, and topmost are simulated — not verified by the OS.',
      'Install the desktop app for real enforcement checks. This page exists so the product flow can be developed and dogfooded in the browser.',
    ],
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
      case 'update_settings': {
        const work = Number(args?.workSeconds ?? this.snapshot.engine.settings.work_seconds);
        const brk = Number(args?.breakSeconds ?? this.snapshot.engine.settings.break_seconds);
        const warn = Number(args?.warningSeconds ?? this.snapshot.engine.settings.warning_seconds);
        if (!Number.isFinite(work) || work < 5) throw new Error('Work interval must be at least 5 seconds');
        if (!Number.isFinite(brk) || brk < 5) throw new Error('Break must be at least 5 seconds');
        if (!Number.isFinite(warn) || warn < 0) throw new Error('Warning must be zero or more seconds');
        this.snapshot.engine.settings.work_seconds = Math.round(work);
        this.snapshot.engine.settings.break_seconds = Math.round(brk);
        this.snapshot.engine.settings.warning_seconds = Math.round(warn);
        persistDemoSettings(this.snapshot.engine.settings);
        audit(this.snapshot, 'SettingsChanged', 'demo settings updated');
        return this.state<T>();
      }
      case 'force_break':
        this.requireBreak('demo force break');
        // Web demo has no separate OS window manager — opening a break must surface the gatekeeper
        // or the countdown immediately pauses as "invalid rest" and feels broken.
        this.showOverlay('force break auto-opened mock overlay');
        return this.state<T>();
      case 'show_overlay':
        this.showOverlay('mock overlay opened');
        return clone(this.overlaySnapshot) as T;
      case 'hide_overlay':
        this.overlaySnapshot.overlay_labels = [];
        this.snapshot.engine.environment.overlay_visible = false;
        if (this.snapshot.should_show_overlay) {
          this.snapshot.engine.phase = 'BreakPaused';
          audit(this.snapshot, 'OverlayHidden', 'mock overlay hidden — rest no longer counts');
        } else {
          audit(this.snapshot, 'OverlayHidden', 'mock overlay hidden');
        }
        return clone(this.overlaySnapshot) as T;
      case 'simulate_environment':
        this.snapshot.engine.environment = {
          overlay_visible: Boolean(args?.overlayVisible ?? this.snapshot.engine.environment.overlay_visible),
          display_on: Boolean(args?.displayOn ?? this.snapshot.engine.environment.display_on),
          session_unlocked: Boolean(args?.sessionUnlocked ?? this.snapshot.engine.environment.session_unlocked),
          system_awake: Boolean(args?.systemAwake ?? this.snapshot.engine.environment.system_awake),
        };
        this.platformEnv = { ...this.platformEnv, ...this.snapshot.engine.environment };
        audit(this.snapshot, 'EnvironmentChanged', 'demo environment toggled (simulated signals only)');
        this.applyEnvironment();
        return this.state<T>();
      case 'emergency_bypass': {
        const note = String(args?.note ?? '').trim();
        if (note.length < 6) throw new Error('Emergency bypass needs a real reason (at least 6 characters)');
        if (!BREAK_PHASES.has(this.snapshot.engine.phase)) {
          throw new Error('Emergency bypass is only available during a required break');
        }
        if (this.snapshot.engine.emergency_bypasses_today >= this.snapshot.engine.settings.max_emergency_bypasses_per_day) {
          throw new Error('Demo bypass limit reached');
        }
        this.snapshot.engine.emergency_bypasses_today += 1;
        this.reset('EmergencyBypassed', note);
        return this.state<T>();
      }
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
        if (engine.phase !== 'Warning') audit(this.snapshot, 'Warning', 'work interval nearly elapsed');
        engine.phase = 'Warning';
      }
      if (engine.worked_seconds >= engine.settings.work_seconds) this.requireBreak('demo work interval elapsed');
      this.snapshot = progress(this.snapshot);
      return;
    }

    if (engine.phase === 'BreakRequired' || engine.phase === 'BreakActive' || engine.phase === 'BreakPaused') {
      if (engine.environment.overlay_visible && engine.environment.display_on && engine.environment.session_unlocked && engine.environment.system_awake) {
        if (engine.phase !== 'BreakActive') audit(this.snapshot, 'BreakActive', 'valid rest conditions — countdown running');
        engine.phase = 'BreakActive';
        engine.break_counted_seconds = Math.min(engine.settings.break_seconds, engine.break_counted_seconds + seconds);
        if (engine.break_counted_seconds >= engine.settings.break_seconds) this.reset('BreakCompleted', 'demo break completed — earned rest');
      } else {
        if (engine.phase !== 'BreakPaused') audit(this.snapshot, 'BreakPaused', 'invalid rest — countdown paused');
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

  private showOverlay(note: string) {
    this.overlaySnapshot.overlay_labels = ['overlay-preview'];
    this.snapshot.engine.environment.overlay_visible = true;
    if (this.snapshot.engine.phase === 'BreakRequired' || this.snapshot.engine.phase === 'BreakPaused') {
      this.snapshot.engine.phase = 'BreakActive';
    }
    this.snapshot = progress(this.snapshot);
    audit(this.snapshot, 'OverlayShown', note);
  }

  private requireBreak(note: string) {
    this.snapshot.engine.phase = 'BreakRequired';
    this.snapshot.engine.worked_seconds = this.snapshot.engine.settings.work_seconds;
    this.snapshot.engine.break_counted_seconds = 0;
    this.snapshot.engine.ignored_break_seconds = 0;
    audit(this.snapshot, 'BreakRequired', note);
    this.snapshot = progress(this.snapshot);
  }

  private applyEnvironment() {
    const env = this.snapshot.engine.environment;
    if (this.snapshot.should_show_overlay && (!env.overlay_visible || !env.display_on || !env.session_unlocked || !env.system_awake)) {
      this.snapshot.engine.phase = 'BreakPaused';
    } else if (
      this.snapshot.should_show_overlay
      && env.overlay_visible
      && env.display_on
      && env.session_unlocked
      && env.system_awake
      && this.snapshot.engine.phase === 'BreakPaused'
    ) {
      this.snapshot.engine.phase = 'BreakActive';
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
  // Desktop shell always wins — never mock inside Tauri.
  if ('__TAURI_INTERNALS__' in window) return new TauriPauseyApi();
  // Opt out of the interactive web demo (static marketing shell only).
  if (params.get('demo') === '0' || params.has('static')) return new BrowserPreviewApi();
  // Browser is the Agile battlefield: interactive mock by default (no ?demo=1 required).
  return new MockPauseyApi();
}

export function isMockPauseyApi(api: PauseyApi): api is MockablePauseyApi {
  return api.isDemo;
}
