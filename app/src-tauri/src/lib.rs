/// Lets the UI confirm it is running inside the desktop app.
#[tauri::command]
fn core_version() -> String {
    planner_core::VERSION.to_string()
}

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![core_version])
        .run(tauri::generate_context!())
        .expect("error while running SA Planframe");
}
