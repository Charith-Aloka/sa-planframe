//! `planner` command-line tool.
//!
//! Planned subcommands:
//!   planner export <project-dir> [--feature <ID>]   write a context pack
//!   planner mcp <project-dir>                        run the MCP server for Claude Code / Cursor

mod commands;
fn usage() -> String {
    format!(
        "planner {}\n\nUsage:\n  planner export <project-dir>\n  planner mcp <project-dir>\n  planner --version\n\nRead-only complete source context, including team Markdown notes.\nMCP stdio protocol: 2025-11-25. Feature-focused exports: use the app.",
        planner_core::VERSION
    )
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("--version") | Some("-V") => println!("planner {}", planner_core::VERSION),
        Some(cmd @ ("export" | "mcp")) => {
            let result = if args.len() != 2 { Err(usage()) } else { commands::run(cmd, std::path::Path::new(&args[1])) };
            if let Err(error) = result { eprintln!("{error}"); std::process::exit(2); }
        }
        None | Some("--help" | "-h") => println!("{}", usage()),
        _ => { eprintln!("{}", usage()); std::process::exit(2); }
    }
}
