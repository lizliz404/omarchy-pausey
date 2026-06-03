//! Windows platform signal adapter.
//!
//! Creates a hidden message-only window on a dedicated thread to receive:
//! - `WM_WTSSESSION_CHANGE` — session lock/unlock
//! - `WM_POWERBROADCAST`    — display power state, system suspend/resume
//!
//! Signal state is published via atomic booleans so `platform_environment()`
//! can read it lock-free from the scheduler thread.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;

use windows_sys::core::GUID;
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Power::*;
use windows_sys::Win32::System::RemoteDesktop::*;
use windows_sys::Win32::UI::WindowsAndMessaging::*;

// ---------------------------------------------------------------------------
// UTF-16 string helper (windows-sys doesn't ship w! / wc! macros)
// ---------------------------------------------------------------------------

fn to_wide_null(s: &str) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

// ---------------------------------------------------------------------------
// Global signal state
// ---------------------------------------------------------------------------

struct WinSignals {
    session_unlocked: AtomicBool,
    display_on: AtomicBool,
    system_awake: AtomicBool,
    initialized: AtomicBool,
}

impl WinSignals {
    const fn new() -> Self {
        Self {
            session_unlocked: AtomicBool::new(true),
            display_on: AtomicBool::new(true),
            system_awake: AtomicBool::new(true),
            initialized: AtomicBool::new(false),
        }
    }
}

static SIGNALS: OnceLock<WinSignals> = OnceLock::new();

fn signals() -> &'static WinSignals {
    SIGNALS.get_or_init(WinSignals::new)
}

// ---------------------------------------------------------------------------
// Public interface (called from platform.rs)
// ---------------------------------------------------------------------------

pub(crate) fn ensure_signal_loop() {
    let sigs = signals();
    if sigs.initialized.swap(true, Ordering::SeqCst) {
        return;
    }

    std::thread::Builder::new()
        .name("pausey-win-signals".into())
        .spawn(|| unsafe {
            signal_message_loop();
        })
        .ok();
}

pub(crate) fn session_unlocked() -> bool {
    signals().session_unlocked.load(Ordering::SeqCst)
}

pub(crate) fn display_on() -> bool {
    signals().display_on.load(Ordering::SeqCst)
}

pub(crate) fn system_awake() -> bool {
    signals().system_awake.load(Ordering::SeqCst)
}

// ---------------------------------------------------------------------------
// Message-only window + notification registration
// ---------------------------------------------------------------------------

/// GUID_MONITOR_POWER_ON = {02731015-4510-4526-99E6-E5A17EBD1AEA}
const GUID_MONITOR_POWER_ON: GUID = GUID {
    data1: 0x02731015,
    data2: 0x4510,
    data3: 0x4526,
    data4: [0x99, 0xE6, 0xE5, 0xA1, 0x7E, 0xBD, 0x1A, 0xEA],
};

unsafe fn signal_message_loop() {
    let hinstance = GetModuleHandleW(std::ptr::null());

    // Build wide strings for the window class.
    let class_name = to_wide_null("PauseySignalWindow");
    let empty_title = to_wide_null("");

    let wc = WNDCLASSEXW {
        cbSize: std::mem::size_of::<WNDCLASSEXW>() as u32,
        style: CS_HREDRAW | CS_VREDRAW,
        lpfnWndProc: Some(signal_wndproc),
        hInstance: hinstance,
        lpszClassName: class_name.as_ptr(),
        ..Default::default()
    };

    let atom = RegisterClassExW(&wc);
    if atom == 0 {
        return;
    }

    let hwnd = CreateWindowExW(
        WINDOW_EX_STYLE(0),
        class_name.as_ptr(),
        empty_title.as_ptr(),
        WINDOW_STYLE(0),
        0,
        0,
        0,
        0,
        HWND_MESSAGE,
        0,
        hinstance,
        std::ptr::null(),
    );

    if hwnd == 0 {
        return;
    }

    // Register for session-change notifications (lock / unlock).
    let _wts_ok = WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION);

    // Register for monitor-power setting notifications.
    let _hp_monitor = RegisterPowerSettingNotification(
        hwnd,
        &GUID_MONITOR_POWER_ON as *const GUID,
        DEVICE_NOTIFY_WINDOW_HANDLE,
    );

    // Message pump — runs until PostQuitMessage.
    let mut msg = MSG::default();
    while GetMessageW(&mut msg, 0, 0, 0) != 0 {
        let _ = TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    // Tear down session notification.
    let _ = WTSUnRegisterSessionNotification(hwnd);
    // HPOWERNOTIFY handle from RegisterPowerSettingNotification is not
    // explicitly unregistered here — it lives with the window and the
    // process clean-up is sufficient for a first pass.
}

unsafe extern "system" fn signal_wndproc(
    _hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    let sigs = signals();

    match msg {
        WM_WTSSESSION_CHANGE => match wparam as u32 {
            WTS_SESSION_LOCK => {
                sigs.session_unlocked.store(false, Ordering::SeqCst);
            }
            WTS_SESSION_UNLOCK => {
                sigs.session_unlocked.store(true, Ordering::SeqCst);
            }
            _ => {}
        },

        WM_POWERBROADCAST => match wparam as u32 {
            PBT_APMSUSPEND => {
                sigs.system_awake.store(false, Ordering::SeqCst);
            }
            PBT_APMRESUMESUSPEND | PBT_APMRESUMEAUTOMATIC => {
                sigs.system_awake.store(true, Ordering::SeqCst);
            }
            PBT_POWERSETTINGCHANGE => {
                let pbs = &*(lparam as *const POWERBROADCAST_SETTING);
                let is_monitor_power = pbs.PowerSetting.data1 == GUID_MONITOR_POWER_ON.data1
                    && pbs.PowerSetting.data2 == GUID_MONITOR_POWER_ON.data2
                    && pbs.PowerSetting.data3 == GUID_MONITOR_POWER_ON.data3
                    && pbs.PowerSetting.data4 == GUID_MONITOR_POWER_ON.data4;

                if is_monitor_power && pbs.DataLength as usize >= std::mem::size_of::<u32>() {
                    let data: u32 = *(pbs.Data.as_ptr() as *const u32);
                    // 0 = off, 1 = on, 2 = dimmed (treat dimmed as on)
                    sigs.display_on.store(data != 0, Ordering::SeqCst);
                }
            }
            _ => {}
        },

        _ => return DefWindowProcW(_hwnd, msg, wparam, lparam),
    }

    0
}
