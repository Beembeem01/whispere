use tauri::{Emitter, Manager};
use tauri_plugin_global_shortcut::{Shortcut, ShortcutState, GlobalShortcutExt};
use std::str::FromStr;
use arboard::Clipboard;
use enigo::{Enigo, KeyboardControllable, Key as EnigoKey};

#[tauri::command]
fn register_hotkey(app: tauri::AppHandle, shortcut: String) -> Result<(), String> {
    let parsed = Shortcut::from_str(&shortcut).map_err(|e| e.to_string())?;
    app.global_shortcut().register(parsed).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn unregister_hotkey(app: tauri::AppHandle, shortcut: String) -> Result<(), String> {
    let parsed = Shortcut::from_str(&shortcut).map_err(|e| e.to_string())?;
    let _ = app.global_shortcut().unregister(parsed); // ignore error if it wasn't registered
    Ok(())
}

#[tauri::command]
fn paste_text(text: String) -> Result<(), String> {
    // 1. Get current clipboard
    let mut clipboard = Clipboard::new().map_err(|e| e.to_string())?;
    let old_text = clipboard.get_text().unwrap_or_default();

    // 2. Set new text
    clipboard.set_text(text).map_err(|e| e.to_string())?;

    // 3. Simulate Cmd+V (Mac) or Ctrl+V (Windows/Linux)
    let mut enigo = Enigo::new();
    #[cfg(target_os = "macos")]
    {
        enigo.key_down(EnigoKey::Meta);
        enigo.key_click(EnigoKey::Layout('v'));
        enigo.key_up(EnigoKey::Meta);
    }
    #[cfg(not(target_os = "macos"))]
    {
        enigo.key_down(EnigoKey::Control);
        enigo.key_click(EnigoKey::Layout('v'));
        enigo.key_up(EnigoKey::Control);
    }

    // 4. Give the OS a tiny bit of time to process the paste before restoring
    std::thread::sleep(std::time::Duration::from_millis(50));

    // 5. Restore old clipboard
    let _ = clipboard.set_text(old_text);

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    println!("Shortcut event received: {:?} - State: {:?}", shortcut, event.state());
                    match event.state() {
                        ShortcutState::Pressed => {
                            if let Some(indicator) = app.get_webview_window("indicator") {
                                let _ = indicator.show();
                            }
                            if let Err(e) = app.emit("hotkey-down", ()) {
                                eprintln!("Error emitting hotkey-down: {:?}", e);
                            } else {
                                println!("Successfully emitted hotkey-down to frontend");
                            }
                        }
                        ShortcutState::Released => {
                            if let Some(indicator) = app.get_webview_window("indicator") {
                                let _ = indicator.hide();
                            }
                            if let Err(e) = app.emit("hotkey-up", ()) {
                                eprintln!("Error emitting hotkey-up: {:?}", e);
                            } else {
                                println!("Successfully emitted hotkey-up to frontend");
                            }
                        }
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if let Some(indicator) = app.get_webview_window("indicator") {
                let _ = indicator.set_ignore_cursor_events(true);
                
                // Position it at the top center of the primary monitor
                if let Ok(Some(monitor)) = indicator.primary_monitor() {
                    let size = monitor.size();
                    let scale = monitor.scale_factor();
                    
                    let win_width = (180.0 * scale) as u32;
                    let screen_width = size.width;
                    
                    let x = (screen_width - win_width) / 2;
                    let y = (45.0 * scale) as i32;
                    
                    let _ = indicator.set_position(tauri::Position::Physical(tauri::PhysicalPosition { x: x as i32, y }));
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| match event {
            #[cfg(target_os = "macos")]
            tauri::WindowEvent::CloseRequested { api, .. } => {
                let _ = window.hide();
                api.prevent_close();
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![paste_text, register_hotkey, unregister_hotkey])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| match event {
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen { .. } => {
            if let Some(window) = app_handle.get_webview_window("main") {
                let _ = window.show();
                let _ = window.set_focus();
            }
        }
        _ => {}
    });
}
