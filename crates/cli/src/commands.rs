use serde_json::{json, Value};
use std::{fs, io::{self, BufRead, Read, Write}, path::Path};

pub fn context(root: &Path) -> Result<String, String> {
    let root = fs::canonicalize(root).map_err(|e| e.to_string())?;
    let mut files = Vec::new(); let mut total = 0usize; let mut entries = 0;
    fn walk(root: &Path, dir: &Path, depth: usize, files: &mut Vec<(String,String)>, total: &mut usize, entries: &mut usize) -> Result<(),String> {
        if depth > 64 { return Err("Folder nesting exceeds 64 levels".into()); }
        for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            *entries += 1; if *entries > 50_000 { return Err("Folder scan exceeds 50,000 entries".into()); }
            let path = entry.path(); let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') || ["node_modules","__MACOSX"].contains(&name.as_str()) { continue; }
            let kind = entry.file_type().map_err(|e| e.to_string())?;
            if kind.is_symlink() || !fs::canonicalize(&path).map_err(|e| e.to_string())?.starts_with(root) { return Err(format!("Refusing linked entry: {}",path.display())); }
            if kind.is_dir() { walk(root,&path,depth+1,files,total,entries)?; continue; }
            let ext = path.extension().and_then(|s| s.to_str()).unwrap_or("").to_lowercase();
            if ext != "md" && ext != "canvas" && !(dir == root && ["planner.json","threat-model.json"].contains(&name.as_str())) { continue; }
            if ["AGENTS.md","CLAUDE.md"].contains(&name.as_str()) { continue; }
            let mut data = String::new();
            fs::File::open(&path).map_err(|e| e.to_string())?.take(4_000_000).read_to_string(&mut data).map_err(|e| e.to_string())?;
            *total += data.len();
            if data.len() >= 4_000_000 || *total > 128_000_000 || files.len() >= 20_000 { return Err(format!("Project read limit exceeded at {}",path.display())); }
            files.push((path.strip_prefix(root).unwrap().to_string_lossy().replace('\\',"/"),data));
        }
        Ok(())
    }
    walk(&root,&root,0,&mut files,&mut total,&mut entries)?;
    files.sort_by(|a,b| a.0.cmp(&b.0));
    let meta: Value = serde_json::from_str(&files.iter().find(|(p,_)| p == "planner.json").ok_or("Choose a folder containing planner.json")?.1).map_err(|e| e.to_string())?;
    if meta["format"] != "nex6one-planner" || !matches!(meta["version"].as_u64(),Some(1|2)) { return Err("Unsupported planner format/version".into()); }
    let mut out = format!("# {} — complete source context\n\nIncludes team Markdown notes. This is a plan, not implementation verification.\n",meta["name"].as_str().unwrap_or("Project"));
    for (path,text) in files {
        let fence = "~".repeat(4.max(text.split(|c| c != '~').map(str::len).max().unwrap_or(0)+1));
        out.push_str(&format!("\n## File: {path}\n\n{fence}\n{text}\n{fence}\n"));
    }
    Ok(out)
}

fn rpc(request: Value, root: &Path, initialized: &mut bool) -> Option<Value> {
    let id = request.get("id").cloned();
    let error = |code, message: &str| json!({"jsonrpc":"2.0","id":id.clone().unwrap_or(Value::Null),"error":{"code":code,"message":message}});
    if request["jsonrpc"] != "2.0" || !request["method"].is_string() { return Some(error(-32600,"Invalid request")); }
    let method = request["method"].as_str().unwrap();
    if id.is_none() { return None; }
    let result = match method {
        "initialize" => { *initialized = true; json!({"protocolVersion":"2025-11-25","capabilities":{"tools":{}},"serverInfo":{"name":"nex6one-planner","version":planner_core::VERSION}}) },
        "ping" => json!({}),
        _ if !*initialized => return Some(error(-32002,"Initialize first (protocol 2025-11-25)")),
        "tools/list" => json!({"tools":[{"name":"export_context","description":"Read complete project source context including team Markdown notes","inputSchema":{"type":"object","properties":{},"additionalProperties":false},"annotations":{"readOnlyHint":true,"destructiveHint":false,"openWorldHint":false}}]}),
        "tools/call" => {
            if request["params"]["name"] != "export_context" { return Some(error(-32602,"Unknown tool")); }
            if let Some(args) = request["params"].get("arguments") { if !args.as_object().is_some_and(|o| o.is_empty()) { return Some(error(-32602,"export_context takes no arguments")); } }
            match context(root) { Ok(text) => json!({"content":[{"type":"text","text":text}]}), Err(e) => json!({"isError":true,"content":[{"type":"text","text":e}]}) }
        },
        _ => return Some(error(-32601,"Method not found")),
    };
    Some(json!({"jsonrpc":"2.0","id":id.unwrap(),"result":result}))
}

pub fn run(command: &str, root: &Path) -> Result<(),String> {
    if command == "export" { print!("{}",context(root)?); return Ok(()); }
    let root = fs::canonicalize(root).map_err(|e| e.to_string())?; context(&root)?;
    let stdin = io::stdin(); let mut input = stdin.lock(); let mut output = io::stdout().lock(); let mut initialized = false;
    loop {
        let mut bytes = Vec::new();
        let n = (&mut input).take(1_048_577).read_until(b'\n',&mut bytes).map_err(|e| e.to_string())?;
        if n == 0 { return Ok(()); }
        if n > 1_048_576 { return Err("MCP request exceeds 1 MB".into()); }
        let response = match serde_json::from_slice(&bytes) {
            Ok(value) => rpc(value,&root,&mut initialized),
            Err(_) => Some(json!({"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Invalid JSON"}})),
        };
        if let Some(value) = response { writeln!(output,"{value}").map_err(|e| e.to_string())?; output.flush().map_err(|e| e.to_string())?; }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn mcp_lifecycle_and_input_validation() {
        let mut ready = false; let root = Path::new(".");
        assert_eq!(rpc(json!({"jsonrpc":"2.0","id":1,"method":"tools/list"}),root,&mut ready).unwrap()["error"]["code"],-32002);
        assert_eq!(rpc(json!({"jsonrpc":"2.0","id":2,"method":"initialize"}),root,&mut ready).unwrap()["result"]["protocolVersion"],"2025-11-25");
        assert!(rpc(json!({"jsonrpc":"2.0","method":"notifications/initialized"}),root,&mut ready).is_none());
        assert_eq!(rpc(json!({"jsonrpc":"2.0","id":3,"method":"tools/list"}),root,&mut ready).unwrap()["result"]["tools"][0]["name"],"export_context");
        assert_eq!(rpc(json!({"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"export_context","arguments":{"path":"../secret"}}}),root,&mut ready).unwrap()["error"]["code"],-32602);
    }
    #[test]
    fn export_preserves_source_and_rejects_invalid_metadata() {
        let root = std::env::temp_dir().join(format!("planner-cli-test-{}",std::process::id()));
        fs::create_dir_all(&root).unwrap();
        fs::write(root.join("planner.json"),r#"{"format":"nex6one-planner","version":2,"name":"Test"}"#).unwrap();
        fs::write(root.join("note.md"),"Keep me\n~~~~\nsource").unwrap();
        let out = context(&root).unwrap(); assert!(out.contains("Keep me\n~~~~\nsource")); assert!(out.contains("~~~~~"));
        fs::write(root.join("planner.json"),"{}").unwrap(); assert!(context(&root).is_err());
        fs::remove_file(root.join("note.md")).unwrap(); fs::remove_file(root.join("planner.json")).unwrap(); fs::remove_dir(root).unwrap();
    }
}
