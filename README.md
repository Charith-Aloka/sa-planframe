# SA Planframe

SA Planframe is a local-first workspace for software architecture and delivery planning. Draw how your system fits together, turn requirements into features and delivery phases, and keep the plan beside your code as Markdown, JSON, and diagram files.

Run it in a browser or as a Tauri desktop app. The planning workflow runs locally without an account or API key, and you can export context for an external coding assistant when you need it.

## Download and install on Windows

1. Open **Releases** on this project's GitHub page and select the latest release.
2. Under **Assets**, download the **SA Planframe Windows x64 Setup** file ending in `.exe`.
3. Run the downloaded setup file and follow the prompts. Open **SA Planframe** from the Windows Start menu.

If the Windows setup file is unavailable, [run SA Planframe from source](#run-from-source).

## Run from source

On this project's GitHub page, choose **Code → Download ZIP** and extract it, or clone the repository. On Windows, macOS, or Linux, install a supported Node.js LTS version **22.12 or newer**, then run these commands from the project root. [Download Node.js](https://nodejs.org/en/download)

```sh
npm --prefix app ci
npm --prefix app run dev -- --open
```

Planner opens at [http://localhost:1420](http://localhost:1420). Choose **Sample projects → IT service desk** to explore a complete plan, or create an empty project. Press **Ctrl+C** in the terminal to stop the server.

If port 1420 is unavailable, run the browser app with `npm --prefix app run dev -- --port 4173 --open`. If Windows PowerShell blocks `npm.ps1`, use `npm.cmd` in the commands.

## What you can do

- **Design systems.** Map applications, services, databases, and dependencies with nested architecture views, flowcharts, and entity–relationship diagrams.
- **Plan delivery.** Connect business scenarios to features and acceptance criteria, organize work into phases, and track implementation on a feature board.
- **Review security.** Document access rules, trust zones, sensitive data, secrets, and threats alongside the systems they affect.
- **Write and export documentation.** Edit Markdown in a formatted or source view, generate an architecture document, and export context for a feature or the whole project.

## Project files and backups

A folder-backed plan uses `planner.json`, Markdown files, and `.canvas` diagrams. You can version those files alongside your code. Planner rebuilds its local SQLite index from the project files.

Use Chrome or Edge for direct folder access in the browser. You can also work in window-local storage and transfer projects using ZIP import and export. Open **Settings → Storage & recovery** to download a backup before clearing browser data or moving to a different browser profile.

## Screenshots

### Architecture canvas

![The IT service desk sample with user roles, frontends, services, databases, and their connections](.github/images/architecture.png)

### Feature board

![The sample feature board grouped into Backlog, Planned, In progress, and Done](.github/images/feature-board.png)

### Markdown workspace

![The formatted Markdown editor showing a project guide with a checklist and table](.github/images/markdown-workspace.png)

## Desktop development

Install stable Rust and the system dependencies for your OS in addition to Node.js. Then run the following from the project root. [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/)

```sh
npm --prefix app ci
npm --prefix app run tauri -- dev
```

On Windows, build the NSIS installer with `npm --prefix app run tauri -- build --bundles nsis`. The setup executable is generated under `target/release/bundle/nsis/`. Attach that `.exe` to a GitHub Release to make it available under **Assets**. Windows x64 packaging has been verified. macOS and Linux desktop packaging still need verification.

## Tests and production build

```sh
npm --prefix app test
npm --prefix app run build
cargo test --workspace --locked
```

Run the Rust checks with the desktop prerequisites installed. The production web build goes to `app/dist/`. To preview it locally, run `npm --prefix app run preview -- --open`.

The optional `test:browser` and `test:desktop` scripts use Windows Edge and WebView2 respectively. They save their reports under `.tmp-test-results/`.

## Command-line tool

With Rust installed, build the optional `planner` CLI from source.

```sh
cargo install --locked --path crates/cli
planner export "/path/to/saved-project"
planner mcp "/path/to/saved-project"
```

`export` prints the project's context. `mcp` starts a read-only MCP server over standard input and output for a compatible client. Use the folder that contains the saved project's `planner.json`.

## Repository layout

| Path | Purpose |
| --- | --- |
| `app/src/` | React and TypeScript interface, project model, and storage |
| `app/src-tauri/` | Tauri desktop shell, packaging configuration, and icons |
| `app/scripts/` | Regression tests and development helpers |
| `crates/core/` | Shared Rust library |
| `crates/cli/` | Context export and MCP server |

## Contributing

Keep changes focused and run the frontend tests and build. Run the Rust checks when changing the CLI or desktop code. When reporting a bug, include your operating system, browser or desktop runtime, and steps to reproduce it with a sample project.

Project license pending.
