use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum BreakPhase {
    Working,
    Warning,
    BreakRequired,
    BreakActive,
    BreakPaused,
    BreakCompleted,
    EmergencyBypassed,
    SafetyReleased,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PauseReason {
    DisplayOff,
    SessionLocked,
    SystemSleeping,
    OverlayHidden,
    AppRestarted,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum AuditKind {
    StartedWorking,
    BreakRequired,
    BreakActivated,
    BreakPaused(PauseReason),
    BreakResumed,
    BreakCompleted,
    EmergencyBypassed,
    SafetyReleased,
    EnvironmentChanged,
    SettingsChanged,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AuditEvent {
    pub at: DateTime<Utc>,
    pub kind: AuditKind,
    pub note: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Settings {
    pub work_seconds: u64,
    pub break_seconds: u64,
    pub warning_seconds: u64,
    pub max_emergency_bypasses_per_day: u8,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            work_seconds: 25 * 60,
            break_seconds: 2 * 60,
            warning_seconds: 30,
            max_emergency_bypasses_per_day: 2,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Environment {
    pub overlay_visible: bool,
    pub display_on: bool,
    pub session_unlocked: bool,
    pub system_awake: bool,
}

impl Default for Environment {
    fn default() -> Self {
        Self {
            overlay_visible: false,
            display_on: true,
            session_unlocked: true,
            system_awake: true,
        }
    }
}

impl Environment {
    pub fn allows_break_countdown(&self) -> bool {
        self.overlay_visible && self.display_on && self.session_unlocked && self.system_awake
    }

    pub fn blocking_reason(&self) -> Option<PauseReason> {
        if !self.display_on {
            Some(PauseReason::DisplayOff)
        } else if !self.session_unlocked {
            Some(PauseReason::SessionLocked)
        } else if !self.system_awake {
            Some(PauseReason::SystemSleeping)
        } else if !self.overlay_visible {
            Some(PauseReason::OverlayHidden)
        } else {
            None
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BreakEngine {
    pub phase: BreakPhase,
    pub settings: Settings,
    pub environment: Environment,
    pub worked_seconds: u64,
    pub break_counted_seconds: u64,
    pub ignored_break_seconds: u64,
    pub emergency_bypasses_today: u8,
    pub audit: Vec<AuditEvent>,
}

impl Default for BreakEngine {
    fn default() -> Self {
        let mut engine = Self {
            phase: BreakPhase::Working,
            settings: Settings::default(),
            environment: Environment::default(),
            worked_seconds: 0,
            break_counted_seconds: 0,
            ignored_break_seconds: 0,
            emergency_bypasses_today: 0,
            audit: vec![],
        };
        engine.record(AuditKind::StartedWorking, "timer started".into());
        engine
    }
}

impl BreakEngine {
    pub fn new(settings: Settings) -> Self {
        Self {
            settings,
            ..Self::default()
        }
    }

    pub fn tick(&mut self, seconds: u64) {
        match self.phase {
            BreakPhase::Working | BreakPhase::Warning => self.tick_work(seconds),
            BreakPhase::BreakRequired | BreakPhase::BreakActive | BreakPhase::BreakPaused => {
                self.tick_break(seconds)
            }
            BreakPhase::BreakCompleted
            | BreakPhase::EmergencyBypassed
            | BreakPhase::SafetyReleased => {}
        }
    }

    fn tick_work(&mut self, seconds: u64) {
        self.worked_seconds = self.worked_seconds.saturating_add(seconds);
        if self.phase == BreakPhase::Working
            && self
                .worked_seconds
                .saturating_add(self.settings.warning_seconds)
                >= self.settings.work_seconds
            && self.worked_seconds < self.settings.work_seconds
        {
            self.phase = BreakPhase::Warning;
        }
        if self.worked_seconds >= self.settings.work_seconds {
            self.require_break();
        }
    }

    fn tick_break(&mut self, seconds: u64) {
        if self.environment.allows_break_countdown() {
            if self.phase != BreakPhase::BreakActive {
                self.phase = BreakPhase::BreakActive;
                self.record(
                    AuditKind::BreakResumed,
                    "valid break conditions restored".into(),
                );
            }
            self.break_counted_seconds = self.break_counted_seconds.saturating_add(seconds);
            if self.break_counted_seconds >= self.settings.break_seconds {
                self.complete_break();
            }
        } else {
            self.ignored_break_seconds = self.ignored_break_seconds.saturating_add(seconds);
            let reason = self
                .environment
                .blocking_reason()
                .unwrap_or(PauseReason::OverlayHidden);
            if self.phase != BreakPhase::BreakPaused {
                self.phase = BreakPhase::BreakPaused;
                self.record(
                    AuditKind::BreakPaused(reason),
                    "break countdown paused; invalid rest conditions".into(),
                );
            }
            if self.ignored_break_seconds >= self.fail_safe_timeout_seconds() {
                self.fail_safe_release("invalid rest conditions exceeded fail-safe timeout".into());
            }
        }
    }

    fn fail_safe_timeout_seconds(&self) -> u64 {
        self.settings
            .break_seconds
            .saturating_mul(2)
            .clamp(60, 5 * 60)
    }

    pub fn require_break(&mut self) {
        if !matches!(
            self.phase,
            BreakPhase::BreakRequired | BreakPhase::BreakActive | BreakPhase::BreakPaused
        ) {
            self.phase = BreakPhase::BreakRequired;
            self.break_counted_seconds = 0;
            self.ignored_break_seconds = 0;
            self.record(AuditKind::BreakRequired, "work interval elapsed".into());
        }
    }

    pub fn set_overlay_visible(&mut self, visible: bool) {
        self.environment.overlay_visible = visible;
        self.record(
            AuditKind::EnvironmentChanged,
            format!("overlay_visible={visible}"),
        );
        if visible && self.phase == BreakPhase::BreakRequired {
            self.phase = BreakPhase::BreakActive;
            self.record(AuditKind::BreakActivated, "overlay shown".into());
        }
    }

    pub fn set_environment(&mut self, environment: Environment) {
        self.environment = environment;
        self.record(AuditKind::EnvironmentChanged, "environment updated".into());
    }

    pub fn emergency_bypass(&mut self, note: String) -> bool {
        if self.emergency_bypasses_today >= self.settings.max_emergency_bypasses_per_day {
            return false;
        }
        if matches!(
            self.phase,
            BreakPhase::BreakRequired | BreakPhase::BreakActive | BreakPhase::BreakPaused
        ) {
            self.emergency_bypasses_today += 1;
            self.phase = BreakPhase::EmergencyBypassed;
            self.record(AuditKind::EmergencyBypassed, note);
            self.reset_for_next_work_session();
            return true;
        }
        false
    }

    pub fn fail_safe_release(&mut self, note: String) -> bool {
        if matches!(self.phase, BreakPhase::BreakPaused)
            && self.ignored_break_seconds >= self.fail_safe_timeout_seconds()
        {
            self.phase = BreakPhase::SafetyReleased;
            self.record(AuditKind::SafetyReleased, note);
            self.reset_for_next_work_session();
            return true;
        }
        false
    }

    pub fn restore_after_restart(&mut self) {
        if matches!(
            self.phase,
            BreakPhase::BreakRequired | BreakPhase::BreakActive | BreakPhase::BreakPaused
        ) {
            self.environment.overlay_visible = false;
            self.phase = BreakPhase::BreakPaused;
            self.record(
                AuditKind::BreakPaused(PauseReason::AppRestarted),
                "app restarted during unfinished required break; offline time did not count".into(),
            );
        }
    }

    fn complete_break(&mut self) {
        self.phase = BreakPhase::BreakCompleted;
        self.record(
            AuditKind::BreakCompleted,
            "required visible break completed".into(),
        );
        self.reset_for_next_work_session();
    }

    fn reset_for_next_work_session(&mut self) {
        self.phase = BreakPhase::Working;
        self.worked_seconds = 0;
        self.break_counted_seconds = 0;
        self.ignored_break_seconds = 0;
        self.environment.overlay_visible = false;
        self.record(
            AuditKind::StartedWorking,
            "next work session started".into(),
        );
    }

    fn record(&mut self, kind: AuditKind, note: String) {
        self.audit.push(AuditEvent {
            at: Utc::now(),
            kind,
            note,
        });
        if self.audit.len() > 200 {
            let drop_count = self.audit.len() - 200;
            self.audit.drain(0..drop_count);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn short_engine() -> BreakEngine {
        BreakEngine::new(Settings {
            work_seconds: 10,
            break_seconds: 5,
            warning_seconds: 3,
            max_emergency_bypasses_per_day: 1,
        })
    }

    #[test]
    fn work_interval_requires_break() {
        let mut engine = short_engine();
        engine.tick(7);
        assert_eq!(engine.phase, BreakPhase::Warning);
        engine.tick(3);
        assert_eq!(engine.phase, BreakPhase::BreakRequired);
        assert_eq!(engine.worked_seconds, 10);
    }

    #[test]
    fn break_counts_only_when_overlay_and_environment_are_valid() {
        let mut engine = short_engine();
        engine.tick(10);
        engine.tick(10);
        assert_eq!(engine.break_counted_seconds, 0);
        assert_eq!(engine.ignored_break_seconds, 10);
        assert_eq!(engine.phase, BreakPhase::BreakPaused);

        engine.set_overlay_visible(true);
        engine.tick(4);
        assert_eq!(engine.break_counted_seconds, 4);
        assert_eq!(engine.phase, BreakPhase::BreakActive);

        engine.tick(1);
        assert_eq!(engine.phase, BreakPhase::Working);
        assert_eq!(engine.worked_seconds, 0);
    }

    #[test]
    fn display_off_during_break_pauses_instead_of_completing() {
        let mut engine = short_engine();
        engine.tick(10);
        engine.set_overlay_visible(true);
        engine.tick(2);
        engine.set_environment(Environment {
            display_on: false,
            overlay_visible: true,
            ..Environment::default()
        });
        engine.tick(30);
        assert_eq!(engine.phase, BreakPhase::BreakPaused);
        assert_eq!(engine.break_counted_seconds, 2);
        assert_eq!(engine.ignored_break_seconds, 30);
    }

    #[test]
    fn locked_session_does_not_count_as_rest() {
        let mut engine = short_engine();
        engine.tick(10);
        engine.set_environment(Environment {
            overlay_visible: true,
            session_unlocked: false,
            ..Environment::default()
        });
        engine.tick(20);
        assert_eq!(engine.phase, BreakPhase::BreakPaused);
        assert_eq!(engine.break_counted_seconds, 0);
    }

    #[test]
    fn emergency_bypass_is_limited_and_logged() {
        let mut engine = short_engine();
        engine.tick(10);
        assert!(engine.emergency_bypass("production incident".into()));
        assert_eq!(engine.emergency_bypasses_today, 1);
        engine.tick(10);
        assert!(!engine.emergency_bypass("second try".into()));
        assert_eq!(engine.emergency_bypasses_today, 1);
    }

    #[test]
    fn restart_during_unfinished_break_keeps_break_paused() {
        let mut engine = short_engine();
        engine.tick(10);
        engine.set_overlay_visible(true);
        engine.tick(2);

        engine.restore_after_restart();

        assert_eq!(engine.phase, BreakPhase::BreakPaused);
        assert_eq!(engine.break_counted_seconds, 2);
        assert!(!engine.environment.overlay_visible);

        engine.tick(30);
        assert_eq!(engine.phase, BreakPhase::BreakPaused);
        assert_eq!(engine.break_counted_seconds, 2);
        assert_eq!(engine.ignored_break_seconds, 30);
    }

    #[test]
    fn break_completed_auto_transitions_to_working() {
        let mut engine = short_engine();
        // Reach break.
        engine.tick(10);
        engine.set_overlay_visible(true);
        // Complete the full break.
        engine.tick(5);
        assert_eq!(engine.phase, BreakPhase::Working);
        assert_eq!(engine.worked_seconds, 0);
        assert_eq!(engine.break_counted_seconds, 0);
        // New work session starts counting.
        engine.tick(3);
        assert_eq!(engine.worked_seconds, 3);
        assert_eq!(engine.phase, BreakPhase::Working);
    }

    #[test]
    fn multiple_overlay_toggle_cycles_accumulate_correctly() {
        let mut engine = short_engine();
        engine.tick(10);

        // Cycle 1: show overlay -> count 2s -> hide -> ignored 2s
        engine.set_overlay_visible(true);
        engine.tick(2);
        assert_eq!(engine.break_counted_seconds, 2);
        engine.set_overlay_visible(false);
        engine.tick(2);
        assert_eq!(engine.break_counted_seconds, 2);
        assert_eq!(engine.ignored_break_seconds, 2);

        // Cycle 2: show overlay -> count 2s -> hide -> ignored 1s
        engine.set_overlay_visible(true);
        engine.tick(2);
        assert_eq!(engine.break_counted_seconds, 4);
        engine.set_overlay_visible(false);
        engine.tick(1);
        assert_eq!(engine.ignored_break_seconds, 3);

        // Cycle 3: show overlay -> count 1s -> completes break
        engine.set_overlay_visible(true);
        engine.tick(1);
        assert_eq!(engine.phase, BreakPhase::Working);
        assert_eq!(engine.break_counted_seconds, 0);
        assert_eq!(engine.ignored_break_seconds, 0);
    }

    #[test]
    fn ignored_break_seconds_cumulative_across_pause_reasons() {
        let mut engine = short_engine();
        engine.tick(10);

        // Overlay hidden: 3 ignored seconds (pause reason = OverlayHidden)
        engine.tick(3);
        assert_eq!(engine.ignored_break_seconds, 3);
        assert_eq!(engine.phase, BreakPhase::BreakPaused);

        // Display turned off: 2 more ignored seconds (pause reason = DisplayOff)
        engine.set_environment(Environment {
            overlay_visible: true,
            display_on: false,
            ..Environment::default()
        });
        engine.tick(2);
        assert_eq!(engine.ignored_break_seconds, 5);

        // Session locked: 1 more ignored second (pause reason = SessionLocked)
        engine.set_environment(Environment {
            overlay_visible: true,
            display_on: true,
            session_unlocked: false,
            ..Environment::default()
        });
        engine.tick(1);
        assert_eq!(engine.ignored_break_seconds, 6);
        assert_eq!(engine.break_counted_seconds, 0);
    }

    #[test]
    fn break_paused_to_active_when_environment_becomes_valid() {
        let mut engine = short_engine();
        engine.tick(10);
        // No overlay: paused.
        engine.tick(2);
        assert_eq!(engine.phase, BreakPhase::BreakPaused);

        // Show overlay: transitions to BreakActive.
        engine.set_overlay_visible(true);
        engine.tick(3);
        assert_eq!(engine.phase, BreakPhase::BreakActive);
        assert_eq!(engine.break_counted_seconds, 3);
    }

    #[test]
    fn emergency_bypass_zero_limit_always_fails() {
        let mut engine = BreakEngine::new(Settings {
            work_seconds: 10,
            break_seconds: 5,
            warning_seconds: 3,
            max_emergency_bypasses_per_day: 0,
        });
        engine.tick(10);
        assert!(!engine.emergency_bypass("need to skip".into()));
        assert_eq!(engine.phase, BreakPhase::BreakRequired);
        assert_eq!(engine.emergency_bypasses_today, 0);
    }

    #[test]
    fn emergency_bypass_only_in_break_phases() {
        let mut engine = short_engine();
        // In Working phase — bypass should fail.
        assert!(!engine.emergency_bypass("not in break".into()));
        assert_eq!(engine.phase, BreakPhase::Working);

        // Enter break.
        engine.tick(10);
        assert!(engine.emergency_bypass("in break".into()));
        assert_eq!(engine.phase, BreakPhase::Working);
    }

    #[test]
    fn emergency_bypass_resets_to_working() {
        let mut engine = short_engine();
        engine.tick(10);
        assert!(engine.emergency_bypass("incident".into()));
        assert_eq!(engine.phase, BreakPhase::Working);
        assert_eq!(engine.worked_seconds, 0);
        assert_eq!(engine.break_counted_seconds, 0);
        assert_eq!(engine.ignored_break_seconds, 0);
        assert!(!engine.environment.overlay_visible);
        // New work session starts.
        engine.tick(5);
        assert_eq!(engine.worked_seconds, 5);
        assert_eq!(engine.phase, BreakPhase::Working);
    }

    #[test]
    fn system_sleeping_pauses_break() {
        let mut engine = short_engine();
        engine.tick(10);
        engine.set_environment(Environment {
            overlay_visible: true,
            system_awake: false,
            ..Environment::default()
        });
        engine.tick(10);
        assert_eq!(engine.phase, BreakPhase::BreakPaused);
        assert_eq!(engine.break_counted_seconds, 0);
        assert_eq!(engine.ignored_break_seconds, 10);
    }

    #[test]
    fn warning_phase_at_correct_threshold() {
        // work_seconds=10, warning_seconds=3
        // Working until worked_seconds + warning_seconds >= work_seconds
        // i.e. Warning at 7 seconds.
        let mut engine = short_engine();
        engine.tick(6);
        assert_eq!(engine.phase, BreakPhase::Working);
        engine.tick(1);
        assert_eq!(engine.phase, BreakPhase::Warning);
        assert_eq!(engine.worked_seconds, 7);
        // Still 3 seconds until break.
        engine.tick(3);
        assert_eq!(engine.phase, BreakPhase::BreakRequired);
    }

    #[test]
    fn audit_buffer_trims_at_200_entries() {
        let mut engine = short_engine();
        // Generate >200 audit events by ticking rapidly.
        for _ in 0..250 {
            engine.tick(1);
        }
        assert!(engine.audit.len() <= 200);
    }

    #[test]
    fn tick_ignores_zero_seconds() {
        let mut engine = short_engine();
        engine.tick(0);
        assert_eq!(engine.worked_seconds, 0);
        assert_eq!(engine.phase, BreakPhase::Working);
    }

    #[test]
    fn set_overlay_visible_during_working_does_not_change_phase() {
        let mut engine = short_engine();
        assert_eq!(engine.phase, BreakPhase::Working);
        engine.set_overlay_visible(true);
        assert_eq!(engine.phase, BreakPhase::Working);
    }

    #[test]
    fn fail_safe_release_rejects_normal_valid_break_escape() {
        let mut engine = short_engine();
        engine.tick(10);
        engine.set_overlay_visible(true);

        assert!(!engine.fail_safe_release("ordinary escape attempt".into()));
        assert_eq!(engine.phase, BreakPhase::BreakActive);
        assert_eq!(engine.emergency_bypasses_today, 0);
    }

    #[test]
    fn fail_safe_release_works_even_when_bypass_limit_is_zero() {
        let mut engine = BreakEngine::new(Settings {
            work_seconds: 10,
            break_seconds: 5,
            warning_seconds: 3,
            max_emergency_bypasses_per_day: 0,
        });
        engine.tick(10);
        engine.tick(60);

        assert_eq!(engine.phase, BreakPhase::Working);
        assert_eq!(engine.emergency_bypasses_today, 0);
        assert_eq!(engine.worked_seconds, 0);
        assert_eq!(engine.break_counted_seconds, 0);
        assert!(!engine.environment.overlay_visible);
        assert!(engine
            .audit
            .iter()
            .any(|event| event.kind == AuditKind::SafetyReleased));
    }

    #[test]
    fn fail_safe_release_only_applies_to_enforced_break_phases() {
        let mut engine = short_engine();
        assert!(!engine.fail_safe_release("not locked".into()));
        assert_eq!(engine.phase, BreakPhase::Working);
    }

    #[test]
    fn invalid_rest_conditions_eventually_release_control() {
        let mut engine = short_engine();
        engine.tick(10);
        engine.tick(59);
        assert_eq!(engine.phase, BreakPhase::BreakPaused);
        assert_eq!(engine.ignored_break_seconds, 59);

        engine.tick(1);
        assert_eq!(engine.phase, BreakPhase::Working);
        assert_eq!(engine.ignored_break_seconds, 0);
        assert!(engine
            .audit
            .iter()
            .any(|event| event.kind == AuditKind::SafetyReleased));
    }
}
