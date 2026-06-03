export type Phase = 'Working' | 'Warning' | 'BreakRequired' | 'BreakActive' | 'BreakPaused' | 'BreakCompleted' | 'EmergencyBypassed' | 'SafetyReleased';

export type AuditEvent = { at: string; kind: unknown; note: string };
export type PlatformEnvironment = { platform: string; display_on: boolean; session_unlocked: boolean; system_awake: boolean; confidence: string; notes: string[] };
export type OverlaySnapshot = { monitors: { label: string; name?: string; x: number; y: number; width: number; height: number; scale_factor: number }[]; overlay_labels: string[] };

export type Snapshot = {
  engine: {
    phase: Phase;
    settings: {
      work_seconds: number;
      break_seconds: number;
      warning_seconds: number;
      max_emergency_bypasses_per_day: number;
    };
    environment: {
      overlay_visible: boolean;
      display_on: boolean;
      session_unlocked: boolean;
      system_awake: boolean;
    };
    worked_seconds: number;
    break_counted_seconds: number;
    ignored_break_seconds: number;
    emergency_bypasses_today: number;
    audit: AuditEvent[];
  };
  break_progress: number;
  work_progress: number;
  should_show_overlay: boolean;
};

export type CommandName =
  | 'get_state'
  | 'get_platform_environment'
  | 'get_overlay_snapshot'
  | 'update_settings'
  | 'force_break'
  | 'show_overlay'
  | 'hide_overlay'
  | 'simulate_environment'
  | 'emergency_bypass'
  | 'safety_release';

export interface PauseyApi {
  invoke<T>(command: CommandName, args?: Record<string, unknown>, local?: () => T): Promise<T>;
  isTauri: boolean;
  isDemo: boolean;
}

export interface MockablePauseyApi extends PauseyApi {
  isDemo: true;
  tick(seconds?: number): void;
}

export const fallback: Snapshot = {
  engine: {
    phase: 'Working',
    settings: { work_seconds: 1500, break_seconds: 120, warning_seconds: 30, max_emergency_bypasses_per_day: 2 },
    environment: { overlay_visible: false, display_on: true, session_unlocked: true, system_awake: true },
    worked_seconds: 0,
    break_counted_seconds: 0,
    ignored_break_seconds: 0,
    emergency_bypasses_today: 0,
    audit: [],
  },
  break_progress: 0,
  work_progress: 0,
  should_show_overlay: false,
};

export const fmt = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
export const pct = (value: number) => `${Math.round(value * 100)}%`;
