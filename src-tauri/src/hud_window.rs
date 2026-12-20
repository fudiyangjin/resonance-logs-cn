//! HUD window placement, input modes, display notifications and game alignment.

use serde::Serialize;
use specta::Type;
use tauri::WebviewWindow;

#[cfg(windows)]
pub use platform::install;

/// A rectangle in physical screen pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ScreenRect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

fn require_hud(label: &str) -> Result<(), String> {
    if label == crate::WINDOW_HUD_OVERLAY_LABEL {
        Ok(())
    } else {
        Err(format!("unexpected HUD command caller: {label}"))
    }
}

/// The window covers one monitor, independent of the panels drawn on it.
#[tauri::command]
#[specta::specta]
pub fn set_hud_bounds(
    window: tauri::WebviewWindow,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) -> Result<(), String> {
    require_hud(window.label())?;
    platform::set_bounds(
        &window,
        ScreenRect {
            x,
            y,
            width: width.max(1),
            height: height.max(1),
        },
    )
}

/// Keep this command synchronous so Tao applies both flags on the window
/// thread before we verify them and allow the HUD to be shown.
#[tauri::command]
#[specta::specta]
pub fn set_hud_input_mode(window: WebviewWindow, editing: bool) -> Result<(), String> {
    require_hud(window.label())?;
    apply_input_mode(&window, editing).inspect_err(|error| {
        log::error!("HUD input mode failed (editing={editing}): {error}");
        if let Err(error) = window.hide() {
            log::error!("failed to hide HUD after input error: {error}");
        }
    })
}

fn apply_input_mode(window: &WebviewWindow, editing: bool) -> Result<(), String> {
    window
        .set_ignore_cursor_events(!editing)
        .map_err(|e| e.to_string())?;
    window.set_focusable(editing).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    platform::verify_input_mode(window, editing)?;
    Ok(())
}

/// Client area of the largest visible game window, in physical screen pixels.
#[tauri::command]
#[specta::specta]
pub fn game_window_rect() -> Option<ScreenRect> {
    platform::game_window_rect()
}

/// A passive check so the game still receives its own cursor shortcut.
#[tauri::command]
#[specta::specta]
pub fn is_game_alt_held(
    window: WebviewWindow,
    cache: tauri::State<'_, crate::live::ipc::publisher::LivePublicationCache>,
) -> bool {
    window.label() == crate::WINDOW_HUD_OVERLAY_LABEL
        && cache.team_game_pid().is_some_and(platform::game_alt_held)
}

#[cfg(windows)]
mod platform {
    use super::ScreenRect;
    use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
    use windows::Win32::Foundation::{HANDLE, HWND, LPARAM, LRESULT, WPARAM};
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VIRTUAL_KEY, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT, VK_TAB,
    };
    use windows::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetForegroundWindow, GetWindowInfo, GetWindowThreadProcessId, IsIconic,
        IsWindowVisible, RemovePropW, SWP_NOACTIVATE, SWP_NOZORDER, SetPropW, SetWindowPos,
        WINDOWINFO, WM_DISPLAYCHANGE, WM_NCDESTROY, WS_EX_LAYERED, WS_EX_NOACTIVATE,
        WS_EX_TRANSPARENT,
    };
    use windows::core::{BOOL, w};

    const SUBCLASS_ID: usize = 0x485544;

    fn alt_only(state: impl Fn(VIRTUAL_KEY) -> i16) -> bool {
        // VK_MENU includes both Alt keys. Only the high bit means held now.
        state(VK_MENU) < 0
            && [VK_CONTROL, VK_SHIFT, VK_LWIN, VK_RWIN, VK_TAB]
                .into_iter()
                .all(|key| state(key) >= 0)
    }

    pub fn game_alt_held(game_pid: u32) -> bool {
        // SAFETY: read-only queries. The only output pointer is a local u32.
        unsafe {
            if !alt_only(|key| GetAsyncKeyState(i32::from(key.0))) {
                return false;
            }
            let mut pid = 0;
            GetWindowThreadProcessId(GetForegroundWindow(), Some(&raw mut pid));
            pid != 0 && pid == game_pid
        }
    }

    #[test]
    fn alt_requires_current_press_and_rejects_other_modifiers_and_task_switching() {
        assert!(!alt_only(|_| 0));
        assert!(!alt_only(|key| i16::from(key == VK_MENU)));
        assert!(alt_only(|key| if key == VK_MENU { i16::MIN } else { 1 }));
        for other in [VK_CONTROL, VK_SHIFT, VK_LWIN, VK_RWIN, VK_TAB] {
            assert!(!alt_only(|key| if key == VK_MENU || key == other {
                -1
            } else {
                0
            }));
        }
    }

    /// Called once in setup, on the thread that owns the still-hidden HWND.
    pub fn install(window: &WebviewWindow) -> Result<(), String> {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        // SAFETY: the shell interprets this property as a boolean, never a pointer.
        if let Err(error) =
            unsafe { SetPropW(hwnd, w!("NonRudeHWND"), Some(HANDLE(1usize as *mut _))) }
        {
            log::warn!("failed to exempt HUD from fullscreen detection: {error}");
        }
        let app = Box::into_raw(Box::new(window.app_handle().clone()));
        // SAFETY: this subclass exclusively owns the allocation until WM_NCDESTROY.
        if unsafe { SetWindowSubclass(hwnd, Some(display_proc), SUBCLASS_ID, app as usize) }
            .as_bool()
        {
            Ok(())
        } else {
            // SAFETY: installation failed, so the callback cannot access the box.
            unsafe { drop(Box::from_raw(app)) };
            Err("SetWindowSubclass rejected the HUD display hook".into())
        }
    }

    unsafe extern "system" fn display_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        id: usize,
        data: usize,
    ) -> LRESULT {
        let app = data as *mut AppHandle;
        if msg == WM_DISPLAYCHANGE {
            // SAFETY: installed with a live AppHandle. Clone before dispatch so
            // the task never borrows the subclass or re-enters the window proc.
            let app = unsafe { (*app).clone() };
            tauri::async_runtime::spawn(async move {
                if let Err(error) =
                    app.emit_to(crate::WINDOW_HUD_OVERLAY_LABEL, "hud-display-changed", ())
                {
                    log::warn!("failed to notify HUD of display change: {error}");
                }
            });
        } else if msg == WM_NCDESTROY {
            // SAFETY: final notification on the owning thread, paired with install.
            unsafe {
                let _ = RemoveWindowSubclass(hwnd, Some(display_proc), id);
                let _ = RemovePropW(hwnd, w!("NonRudeHWND"));
                drop(Box::from_raw(app));
            }
        }
        // SAFETY: forward the original message along the subclass chain.
        unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
    }

    fn matches_mode(style: u32, editing: bool) -> bool {
        let passive = (WS_EX_TRANSPARENT | WS_EX_NOACTIVATE).0;
        if editing {
            style & passive == 0
        } else {
            let required = passive | WS_EX_LAYERED.0;
            style & required == required
        }
    }

    pub fn verify_input_mode(window: &WebviewWindow, editing: bool) -> Result<(), String> {
        let hwnd = window.hwnd().map_err(|e| e.to_string())?;
        let mut info = WINDOWINFO {
            cbSize: size_of::<WINDOWINFO>() as u32,
            ..Default::default()
        };
        // SAFETY: the HWND is live on its owner thread and info is writable.
        unsafe { GetWindowInfo(hwnd, &raw mut info) }.map_err(|e| e.to_string())?;
        let style = info.dwExStyle.0;
        if matches_mode(style, editing) {
            Ok(())
        } else {
            Err(format!("unexpected HUD extended styles {style:#x}"))
        }
    }

    #[test]
    fn passive_hud_needs_all_three_flags() {
        let flags = (WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_LAYERED).0;
        assert!(matches_mode(flags, false));
        assert!(!matches_mode(flags, true));
        for flag in [WS_EX_TRANSPARENT, WS_EX_NOACTIVATE, WS_EX_LAYERED] {
            assert!(!matches_mode(flags & !flag.0, false));
        }
        assert!(matches_mode(WS_EX_LAYERED.0, true));
    }

    pub fn set_bounds(window: &tauri::WebviewWindow, rect: ScreenRect) -> Result<(), String> {
        let hwnd = window
            .hwnd()
            .map_err(|error| format!("failed to resolve hwnd: {error}"))?;
        // SAFETY: `hwnd` belongs to a live window of this process.
        unsafe {
            SetWindowPos(
                hwnd,
                None,
                rect.x,
                rect.y,
                rect.width as i32,
                rect.height as i32,
                SWP_NOACTIVATE | SWP_NOZORDER,
            )
        }
        .map_err(|error| format!("SetWindowPos failed: {error}"))
    }

    pub fn game_window_rect() -> Option<ScreenRect> {
        let mut best: Option<ScreenRect> = None;
        // SAFETY: the callback only runs during this call and `best` outlives it.
        let _ = unsafe { EnumWindows(Some(visit), LPARAM(&raw mut best as isize)) };
        best
    }

    unsafe extern "system" fn visit(hwnd: HWND, lparam: LPARAM) -> BOOL {
        // SAFETY: `lparam` is the `best` pointer passed by `game_window_rect`.
        let best = unsafe { &mut *(lparam.0 as *mut Option<ScreenRect>) };
        if let Some(rect) = unsafe { game_client_rect(hwnd) }
            && best.is_none_or(|current| area(current) < area(rect))
        {
            *best = Some(rect);
        }
        true.into()
    }

    unsafe fn game_client_rect(hwnd: HWND) -> Option<ScreenRect> {
        // SAFETY: `hwnd` comes from `EnumWindows` and is only queried.
        unsafe {
            if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() {
                return None;
            }
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&raw mut pid));
            if pid == 0 || !crate::packets::game_connections::is_game_process(pid) {
                return None;
            }
            let mut info = WINDOWINFO {
                cbSize: size_of::<WINDOWINFO>() as u32,
                ..Default::default()
            };
            GetWindowInfo(hwnd, &raw mut info).ok()?;
            let client = info.rcClient;
            let width = u32::try_from(client.right - client.left).ok()?;
            let height = u32::try_from(client.bottom - client.top).ok()?;
            (width > 0 && height > 0).then_some(ScreenRect {
                x: client.left,
                y: client.top,
                width,
                height,
            })
        }
    }

    fn area(rect: ScreenRect) -> u64 {
        u64::from(rect.width) * u64::from(rect.height)
    }
}

#[cfg(not(windows))]
mod platform {
    use super::ScreenRect;
    use tauri::{PhysicalPosition, PhysicalSize};

    pub fn game_alt_held(_game_pid: u32) -> bool {
        false
    }

    pub fn set_bounds(window: &tauri::WebviewWindow, rect: ScreenRect) -> Result<(), String> {
        window
            .set_position(PhysicalPosition::new(rect.x, rect.y))
            .and_then(|()| window.set_size(PhysicalSize::new(rect.width, rect.height)))
            .map_err(|error| error.to_string())
    }

    pub fn game_window_rect() -> Option<ScreenRect> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn restricts_window_control_to_hud() {
        assert!(require_hud("hud-overlay").is_ok());
        assert!(require_hud("main").is_err());
        assert!(require_hud("live").is_err());
    }

    /// Run separately on a Windows desktop. Uses Wry without the application's
    /// services, saved window state, network capture or a visible overlay.
    #[cfg(windows)]
    #[test]
    #[ignore = "requires a Windows desktop and WebView2"]
    fn hidden_hud_webview_keeps_bounds_across_input_changes() {
        use tauri::test::{mock_context, noop_assets};
        let profile = tempfile::tempdir().unwrap();
        let app = tauri::Builder::default()
            .any_thread()
            .build(mock_context(noop_assets()))
            .unwrap();
        let window = tauri::WebviewWindowBuilder::new(
            &app,
            crate::WINDOW_HUD_OVERLAY_LABEL,
            tauri::WebviewUrl::default(),
        )
        .data_directory(profile.path().to_owned())
        .visible(false)
        .focused(false)
        .focusable(false)
        .resizable(false)
        .decorations(false)
        .shadow(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .build()
        .unwrap();
        install(&window).unwrap();
        let monitor = window.current_monitor().unwrap().unwrap();
        let position = *monitor.position();
        let size = *monitor.size();
        set_hud_bounds(
            window.clone(),
            position.x,
            position.y,
            size.width,
            size.height,
        )
        .unwrap();
        set_hud_input_mode(window.clone(), false).unwrap();
        for _ in 0..100 {
            for editing in [true, false] {
                set_hud_input_mode(window.clone(), editing).unwrap();
                assert_eq!(window.outer_position().unwrap(), position);
                assert_eq!(window.inner_size().unwrap(), size);
                assert!(!window.is_visible().unwrap());
            }
        }
        // A synthetic left-hand display exercises negative coordinates on
        // single-monitor development machines too. Keep the WebView hidden.
        let left = position.x - size.width as i32;
        let width = size.width * 2;
        set_hud_bounds(window.clone(), left, position.y, width, size.height).unwrap();
        for editing in [true, false] {
            set_hud_input_mode(window.clone(), editing).unwrap();
            assert_eq!(
                window.outer_position().unwrap(),
                tauri::PhysicalPosition::new(left, position.y)
            );
            assert_eq!(
                window.inner_size().unwrap(),
                tauri::PhysicalSize::new(width, size.height)
            );
            assert!(!window.is_visible().unwrap());
        }
        window.destroy().unwrap();
    }
}
