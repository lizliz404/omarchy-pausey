use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PlatformName {
    Macos,
    Windows,
    Linux,
    Unknown,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PlatformEnvironment {
    pub platform: PlatformName,
    pub display_on: bool,
    pub session_unlocked: bool,
    pub system_awake: bool,
    pub confidence: &'static str,
    pub notes: Vec<&'static str>,
}

impl PlatformEnvironment {
    pub fn current() -> Self {
        platform_environment()
    }
}

#[cfg(target_os = "macos")]
fn platform_environment() -> PlatformEnvironment {
    PlatformEnvironment {
        platform: PlatformName::Macos,
        display_on: true,
        session_unlocked: true,
        system_awake: true,
        confidence: "stub",
        notes: vec![
            "macOS adapter boundary exists but is not verified on hardware yet.",
            "Next: observe screen sleep/wake, session lock/unlock, Spaces/fullscreen behavior, and visible-on-all-workspaces handling.",
        ],
    }
}

#[cfg(target_os = "windows")]
fn platform_environment() -> PlatformEnvironment {
    PlatformEnvironment {
        platform: PlatformName::Windows,
        display_on: true,
        session_unlocked: true,
        system_awake: true,
        confidence: "stub",
        notes: vec![
            "Windows adapter boundary exists but requires local Windows validation.",
            "Next: test fullscreen/topmost across monitors, Win+L lock behavior, display-off behavior, DPI scaling, and virtual desktops.",
        ],
    }
}

#[cfg(target_os = "linux")]
fn platform_environment() -> PlatformEnvironment {
    PlatformEnvironment {
        platform: PlatformName::Linux,
        display_on: true,
        session_unlocked: true,
        system_awake: true,
        confidence: "headless-default",
        notes: vec![
            "Linux cloud environment cannot prove desktop overlay behavior.",
            "State-machine tests are valid; real topmost/fullscreen behavior needs a desktop session.",
        ],
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
fn platform_environment() -> PlatformEnvironment {
    PlatformEnvironment {
        platform: PlatformName::Unknown,
        display_on: true,
        session_unlocked: true,
        system_awake: true,
        confidence: "unsupported-stub",
        notes: vec!["Unsupported platform; no environment signals available."],
    }
}
