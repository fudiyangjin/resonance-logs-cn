//! Placement of the HUD overlay window, and the game window rectangle the HUD
//! layout editor offers as alignment lines.

use serde::Serialize;
use specta::Type;

/// A rectangle in physical screen pixels.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ScreenRect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

/// Moves and resizes the HUD window in one step, in physical pixels, without
/// activating it, so fitting it to its panels never takes focus from the game.
#[tauri::command]
#[specta::specta]
pub fn set_hud_bounds(
    window: tauri::WebviewWindow,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) -> Result<(), String> {
    if window.label() != crate::WINDOW_HUD_OVERLAY_LABEL {
        return Err(format!(
            "set_hud_bounds called by unexpected window {}",
            window.label()
        ));
    }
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

/// Client area of the largest visible game window, in physical screen pixels.
#[tauri::command]
#[specta::specta]
pub fn game_window_rect() -> Option<ScreenRect> {
    platform::game_window_rect()
}

#[cfg(windows)]
mod platform {
    use super::ScreenRect;
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetWindowInfo, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
        SWP_NOACTIVATE, SWP_NOZORDER, SetWindowPos, WINDOWINFO,
    };
    use windows::core::BOOL;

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
