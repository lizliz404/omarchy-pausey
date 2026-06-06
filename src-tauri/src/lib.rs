mod core;
mod platform;

use crate::core::{BreakEngine, BreakPhase, Environment, Settings};
use crate::platform::PlatformEnvironment;
use serde::{Deserialize, Serialize};
use std::{collections::HashSet, fs, sync::Mutex, time::Duration};
use tauri::{
    Emitter, Manager, PhysicalPosition, PhysicalSize, Position, Size, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct AppSnapshot {
    engine: BreakEngine,
    break_progress: f64,
    work_progress: f64,
    should_show_overlay: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct MonitorSnapshot {
    label: String,
    name: Option<String>,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    scale_factor: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct OverlaySnapshot {
    monitors: Vec<MonitorSnapshot>,
    overlay_labels: Vec<String>,
}

struct AppState {
    engine: Mutex<BreakEngine>,
}

fn snapshot(engine: &BreakEngine) -> AppSnapshot {
    let break_progress = if engine.settings.break_seconds == 0 {
        1.0
    } else {
        engine.break_counted_seconds as f64 / engine.settings.break_seconds as f64
    };
    let work_progress = if engine.settings.work_seconds == 0 {
        1.0
    } else {
        engine.worked_seconds as f64 / engine.settings.work_seconds as f64
    };
    AppSnapshot {
        engine: engine.clone(),
        break_progress: break_progress.clamp(0.0, 1.0),
        work_progress: work_progress.clamp(0.0, 1.0),
        should_show_overlay: matches!(
            engine.phase,
            BreakPhase::BreakRequired | BreakPhase::BreakActive | BreakPhase::BreakPaused
        ),
    }
}

fn emit_state(app: &tauri::AppHandle, engine: &BreakEngine) {
    let _ = app.emit("pausey://state", snapshot(engine));
}

fn should_enforce_overlay(engine: &BreakEngine) -> bool {
    matches!(
        engine.phase,
        BreakPhase::BreakRequired | BreakPhase::BreakActive | BreakPhase::BreakPaused
    )
}

fn safety_release_engine(
    app: &tauri::AppHandle,
    state: &AppState,
    note: String,
) -> Result<AppSnapshot, String> {
    let mut engine = state.engine.lock().map_err(|err| err.to_string())?;
    let released = engine.fail_safe_release(note);
    if !released {
        return Err(
            "Safety release is only available after invalid rest conditions persist".into(),
        );
    }
    let _ = hide_overlay_windows(app);
    save_engine(app, &engine)?;
    emit_state(app, &engine);
    Ok(snapshot(&engine))
}

fn overlay_label(index: usize) -> String {
    format!("overlay-{index}")
}

fn monitor_snapshot(index: usize, monitor: &tauri::window::Monitor) -> MonitorSnapshot {
    MonitorSnapshot {
        label: overlay_label(index),
        name: monitor.name().map(ToOwned::to_owned),
        x: monitor.position().x,
        y: monitor.position().y,
        width: monitor.size().width,
        height: monitor.size().height,
        scale_factor: monitor.scale_factor(),
    }
}

fn monitor_snapshots(app: &tauri::AppHandle) -> Result<Vec<MonitorSnapshot>, String> {
    let monitors = app.available_monitors().map_err(|err| err.to_string())?;
    Ok(monitors
        .iter()
        .enumerate()
        .map(|(index, monitor)| monitor_snapshot(index, monitor))
        .collect())
}

fn apply_overlay_geometry(window: &WebviewWindow, monitor: &MonitorSnapshot) -> Result<(), String> {
    window
        .set_position(Position::Physical(PhysicalPosition::new(
            monitor.x, monitor.y,
        )))
        .map_err(|err| err.to_string())?;
    window
        .set_size(Size::Physical(PhysicalSize::new(
            monitor.width,
            monitor.height,
        )))
        .map_err(|err| err.to_string())?;
    window
        .set_always_on_top(true)
        .map_err(|err| err.to_string())?;
    window.set_fullscreen(true).map_err(|err| err.to_string())?;
    Ok(())
}

fn guard_overlay_close(window: &WebviewWindow) {
    window.on_window_event({
        let window = window.clone();
        move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_always_on_top(true);
                let _ = window.set_fullscreen(true);
                let _ = window.set_focus();
            }
        }
    });
}

fn state_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|err| err.to_string())?;
    fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
    Ok(dir.join("state.json"))
}

fn load_engine(app: &tauri::AppHandle) -> BreakEngine {
    let Ok(path) = state_path(app) else {
        return BreakEngine::default();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return BreakEngine::default();
    };
    let Ok(mut engine) = serde_json::from_str::<BreakEngine>(&raw) else {
        return BreakEngine::default();
    };
    engine.restore_after_restart();
    engine
}

fn save_engine(app: &tauri::AppHandle, engine: &BreakEngine) -> Result<(), String> {
    let path = state_path(app)?;
    let raw = serde_json::to_string_pretty(engine).map_err(|err| err.to_string())?;
    fs::write(path, raw).map_err(|err| err.to_string())
}

#[tauri::command]
fn get_state(state: tauri::State<AppState>) -> Result<AppSnapshot, String> {
    let engine = state.engine.lock().map_err(|err| err.to_string())?;
    Ok(snapshot(&engine))
}

#[tauri::command]
fn update_settings(
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
    work_seconds: u64,
    break_seconds: u64,
    warning_seconds: u64,
) -> Result<AppSnapshot, String> {
    let mut engine = state.engine.lock().map_err(|err| err.to_string())?;
    engine.settings = Settings {
        work_seconds: work_seconds.max(30),
        break_seconds: break_seconds.max(10),
        warning_seconds: warning_seconds.min(work_seconds.saturating_sub(1)),
        max_emergency_bypasses_per_day: engine.settings.max_emergency_bypasses_per_day,
    };
    save_engine(&app, &engine)?;
    let snap = snapshot(&engine);
    emit_state(&app, &engine);
    Ok(snap)
}

#[tauri::command]
fn tick(
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
    seconds: u64,
) -> Result<AppSnapshot, String> {
    advance_engine(&app, &state, seconds)
}

#[tauri::command]
fn force_break(
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
) -> Result<AppSnapshot, String> {
    let mut engine = state.engine.lock().map_err(|err| err.to_string())?;
    engine.require_break();
    save_engine(&app, &engine)?;
    let snap = snapshot(&engine);
    emit_state(&app, &engine);
    Ok(snap)
}

#[tauri::command]
fn set_overlay_visible(
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
    visible: bool,
) -> Result<AppSnapshot, String> {
    let mut engine = state.engine.lock().map_err(|err| err.to_string())?;
    engine.set_overlay_visible(visible);
    save_engine(&app, &engine)?;
    let snap = snapshot(&engine);
    emit_state(&app, &engine);
    Ok(snap)
}

#[tauri::command]
fn simulate_environment(
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
    overlay_visible: bool,
    display_on: bool,
    session_unlocked: bool,
    system_awake: bool,
) -> Result<AppSnapshot, String> {
    let mut engine = state.engine.lock().map_err(|err| err.to_string())?;
    engine.set_environment(Environment {
        overlay_visible,
        display_on,
        session_unlocked,
        system_awake,
    });
    save_engine(&app, &engine)?;
    let snap = snapshot(&engine);
    emit_state(&app, &engine);
    Ok(snap)
}

#[tauri::command]
fn emergency_bypass(
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
    note: String,
) -> Result<AppSnapshot, String> {
    let mut engine = state.engine.lock().map_err(|err| err.to_string())?;
    if !engine.emergency_bypass(note) {
        return Err("Emergency bypass unavailable for this state or daily limit reached".into());
    }
    save_engine(&app, &engine)?;
    let snap = snapshot(&engine);
    emit_state(&app, &engine);
    drop(engine);
    let _ = hide_overlay_windows(&app);
    Ok(snap)
}

#[tauri::command]
fn safety_release(
    app: tauri::AppHandle,
    state: tauri::State<AppState>,
    note: Option<String>,
) -> Result<AppSnapshot, String> {
    safety_release_engine(
        &app,
        &state,
        note.unwrap_or_else(|| "manual fail-safe release".into()),
    )
}

fn overlay_health(app: &tauri::AppHandle) -> Result<bool, String> {
    let monitors = monitor_snapshots(app)?;
    if monitors.is_empty() {
        return Ok(false);
    }
    for monitor in &monitors {
        let Some(window) = app.get_webview_window(&monitor.label) else {
            return Ok(false);
        };
        if !window.is_visible().map_err(|err| err.to_string())? {
            return Ok(false);
        }
        if window.is_minimized().map_err(|err| err.to_string())? {
            return Ok(false);
        }
    }
    Ok(true)
}

fn refresh_runtime_environment(app: &tauri::AppHandle, engine: &mut BreakEngine) {
    let platform = PlatformEnvironment::current();
    let overlay_visible = should_enforce_overlay(engine) && overlay_health(app).unwrap_or(false);
    engine.set_environment(Environment {
        overlay_visible,
        display_on: platform.display_on,
        session_unlocked: platform.session_unlocked,
        system_awake: platform.system_awake,
    });
}

fn show_overlay_windows(app: &tauri::AppHandle) -> Result<OverlaySnapshot, String> {
    let monitors = monitor_snapshots(app)?;
    if monitors.is_empty() {
        return Err("No monitors available; cannot create enforcement overlay".into());
    }

    let expected: HashSet<String> = monitors
        .iter()
        .map(|monitor| monitor.label.clone())
        .collect();
    for window in app.webview_windows().values() {
        let label = window.label().to_string();
        if label.starts_with("overlay-") && !expected.contains(&label) {
            let _ = window.destroy();
        }
    }

    let mut overlay_labels = Vec::with_capacity(monitors.len());
    for monitor in &monitors {
        let url = WebviewUrl::App(format!("/?view=overlay&monitor={}", monitor.label).into());
        let overlay = match app.get_webview_window(&monitor.label) {
            Some(window) => window,
            None => {
                let window = WebviewWindowBuilder::new(app, &monitor.label, url)
                    .title(format!("Pausey Break {}", monitor.label))
                    .decorations(false)
                    .resizable(false)
                    .always_on_top(true)
                    .skip_taskbar(true)
                    .fullscreen(true)
                    .visible(false)
                    .build()
                    .map_err(|err| err.to_string())?;
                guard_overlay_close(&window);
                window
            }
        };
        apply_overlay_geometry(&overlay, monitor)?;
        overlay.show().map_err(|err| err.to_string())?;
        overlay.set_focus().map_err(|err| err.to_string())?;
        overlay_labels.push(monitor.label.clone());
    }

    Ok(OverlaySnapshot {
        monitors,
        overlay_labels,
    })
}

fn hide_overlay_windows(app: &tauri::AppHandle) -> Result<OverlaySnapshot, String> {
    for window in app.webview_windows().values() {
        if window.label().starts_with("overlay-") {
            window.hide().map_err(|err| err.to_string())?;
        }
    }
    Ok(OverlaySnapshot {
        monitors: monitor_snapshots(app).unwrap_or_default(),
        overlay_labels: vec![],
    })
}

fn advance_engine(
    app: &tauri::AppHandle,
    state: &AppState,
    seconds: u64,
) -> Result<AppSnapshot, String> {
    {
        let engine = state.engine.lock().map_err(|err| err.to_string())?;
        if should_enforce_overlay(&engine) {
            drop(engine);
            let _ = show_overlay_windows(app);
        } else if engine.environment.overlay_visible {
            drop(engine);
            let _ = hide_overlay_windows(app);
        }
    }

    let mut engine = state.engine.lock().map_err(|err| err.to_string())?;
    refresh_runtime_environment(app, &mut engine);
    engine.tick(seconds.max(1));
    let should_show = should_enforce_overlay(&engine);
    save_engine(app, &engine)?;
    emit_state(app, &engine);
    let snap = snapshot(&engine);
    drop(engine);

    if should_show {
        let _ = show_overlay_windows(app);
        let mut engine = state.engine.lock().map_err(|err| err.to_string())?;
        refresh_runtime_environment(app, &mut engine);
        save_engine(app, &engine)?;
        emit_state(app, &engine);
        return Ok(snapshot(&engine));
    }

    Ok(snap)
}

fn start_backend_scheduler(app: tauri::AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(1));
        let Some(state) = app.try_state::<AppState>() else {
            continue;
        };
        let _ = advance_engine(&app, &state, 1);
    });
}

#[tauri::command]
fn get_platform_environment() -> PlatformEnvironment {
    PlatformEnvironment::current()
}

#[tauri::command]
fn get_overlay_snapshot(app: tauri::AppHandle) -> Result<OverlaySnapshot, String> {
    let monitors = monitor_snapshots(&app)?;
    let overlay_labels = monitors
        .iter()
        .filter_map(|monitor| {
            app.get_webview_window(&monitor.label)
                .map(|_| monitor.label.clone())
        })
        .collect();
    Ok(OverlaySnapshot {
        monitors,
        overlay_labels,
    })
}

#[tauri::command]
async fn show_overlay(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<OverlaySnapshot, String> {
    let overlay = show_overlay_windows(&app)?;
    let mut engine = state.engine.lock().map_err(|err| err.to_string())?;
    refresh_runtime_environment(&app, &mut engine);
    if engine.environment.overlay_visible && engine.phase == BreakPhase::BreakRequired {
        engine.set_overlay_visible(true);
    }
    save_engine(&app, &engine)?;
    emit_state(&app, &engine);
    Ok(overlay)
}

#[tauri::command]
async fn hide_overlay(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<OverlaySnapshot, String> {
    let overlay = hide_overlay_windows(&app)?;
    let mut engine = state.engine.lock().map_err(|err| err.to_string())?;
    engine.set_overlay_visible(false);
    save_engine(&app, &engine)?;
    emit_state(&app, &engine);
    Ok(overlay)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let engine = load_engine(app.handle());
            app.manage(AppState {
                engine: Mutex::new(engine),
            });
            start_backend_scheduler(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            update_settings,
            tick,
            force_break,
            set_overlay_visible,
            simulate_environment,
            emergency_bypass,
            safety_release,
            get_platform_environment,
            get_overlay_snapshot,
            show_overlay,
            hide_overlay,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pausey");
}
