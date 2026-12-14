//! Plan model shared by the SA Planframe app, the `planner` CLI and the
//! MCP server. The types mirror `app/src/model/types.ts` so the same JSON
//! moves between the UI and Rust unchanged.
//!
//! Next to move here from the UI: reading and writing the .md and .canvas
//! files, the SQLite index, and the context export.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

/// One symbol on a diagram, stored as one Markdown file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlanElement {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub name: String,
    /// File name without `.md`. Inner elements include their subfolder, e.g. `api/post-tickets`.
    pub slug: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sub: Option<String>,
    /// Owning element when this element lives in an inner view.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent: Option<String>,
    /// Frontmatter fields, in file order.
    #[serde(default)]
    pub props: Vec<(String, String)>,
    #[serde(default)]
    pub body: String,
    /// A use case's own flow, in order. Empty means it is built from the lines around it.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub flow: Vec<FlowStep>,
}

/// One step of a use case's flow: a call along a line, or a note. `fail` says what happens when it goes wrong.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowStep {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fail: Option<String>,
}

/// A typed line between two elements, stored in the source element's frontmatter.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Relation {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    pub id: String,
    pub from: String,
    pub to: String,
    pub kind: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub note: Option<String>,
    #[serde(default, rename = "async")]
    pub is_async: bool,
}

/// Where an element sits on one view. Layout only; never meaning.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewItem {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    pub id: String,
    pub x: f64,
    pub y: f64,
    /// Shown as a dashed reference to an element whose home is another view.
    #[serde(default, rename = "ref")]
    pub is_ref: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    /// `group` for a named group of elements, `boundary` for the owner of an inner view.
    pub tone: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub members: Option<Vec<String>>,
}

/// One diagram, stored as one .canvas file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub owner: Option<String>,
    pub level: String,
    pub items: Vec<ViewItem>,
    #[serde(default)]
    pub frames: Vec<Frame>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Criterion {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    pub done: bool,
    pub text: String,
}

/// One numbered step of a feature inside an inner view.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Step {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Feature {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    pub id: String,
    pub slug: String,
    pub name: String,
    pub status: String,
    pub priority: String,
    pub actors: Vec<String>,
    /// System-level elements this feature passes through.
    pub touches: Vec<String>,
    pub story: String,
    pub criteria: Vec<Criterion>,
    /// Numbered steps per inner view, keyed by the view owner's element id.
    #[serde(default)]
    pub steps: BTreeMap<String, Vec<Step>>,
}

/// What a project is, asked when it is created. Kept in planner.json and in the SQLite index.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProjectInfo {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    pub description: String,
    pub kind: String,
    pub stack: String,
    /// Day it was created, YYYY-MM-DD.
    pub created: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Project {
    /// Preserve optional and future UI fields through native round trips.
    #[serde(default, flatten)]
    pub extra: BTreeMap<String, serde_json::Value>,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub info: Option<ProjectInfo>,
    pub elements: Vec<PlanElement>,
    pub relations: Vec<Relation>,
    pub views: Vec<View>,
    pub features: Vec<Feature>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preserves_current_and_future_ui_fields_at_every_model_boundary() {
        let input = serde_json::json!({
            "name": "Round trip",
            "info": {"description":"", "kind":"", "stack":"", "created":"2026-10-27", "size":"Large", "code":".."},
            "elements": [{"id":"SVC-01","type":"service","name":"Service","slug":"service","props":[],"body":"", "build":"done","code":"src/service","unplanned":true,"flow":[{"text":"step", "futureEvidence":"test"}]}],
            "relations": [{"id":"R-1","from":"SVC-01","to":"SVC-01","kind":"calls","auth":"mTLS"}],
            "views": [{"id":"overview","name":"Overview","level":"system","erd":true,"items":[],"frames":[{"id":"G-1","x":0,"y":0,"w":100,"h":100,"tone":"group","edited":true}]}],
            "features": [{"id":"F-1","name":"Feature","slug":"feature","status":"Done","priority":"P1","actors":[],"touches":[],"story":"","criteria":[{"text":"checked","done":true,"evidence":"proof"}],"phase":"P-1","unplanned":true,"steps":{"SVC-01":[{"text":"step","future":42}]}}],
            "scenarios":[{"id":"SC-1","features":["F-1"]}], "phases":[{"id":"P-1","release":true}],
            "security":{"threats":[{"acceptanceReason":"reviewed","removedTarget":"old"}]},
            "threatModel":{"facts":{"SVC-01":{"logs":true}}}, "futureProjectData":{"preserve":true}
        });
        let model: Project = serde_json::from_value(input.clone()).unwrap();
        let output = serde_json::to_value(model).unwrap();
        fn contains(original: &serde_json::Value, restored: &serde_json::Value) {
            match original {
                serde_json::Value::Object(map) => for (key, value) in map { contains(value, &restored[key]); },
                serde_json::Value::Array(items) => { assert_eq!(items.len(), restored.as_array().unwrap().len()); for (i, value) in items.iter().enumerate() { contains(value, &restored[i]); } },
                serde_json::Value::Number(n) => assert_eq!(n.as_f64(), restored.as_f64()),
                _ => assert_eq!(original, restored),
            }
        }
        contains(&input, &output);
    }

    #[test]
    fn reads_the_ui_json_shape() {
        let json = r#"{
            "name": "ITSM Platform",
            "elements": [{"id":"ACT-01","type":"actor","name":"Requester","slug":"requester","props":[["role","Employee"]],"body":""}],
            "relations": [{"id":"R-001","from":"ACT-01","to":"FE-01","kind":"uses","async":false}],
            "views": [{"id":"overview","name":"System overview","level":"Level 1","items":[{"id":"ACT-01","x":0,"y":40}],"frames":[]}],
            "features": []
        }"#;
        let p: Project = serde_json::from_str(json).expect("valid project json");
        assert_eq!(p.elements[0].kind, "actor");
        assert_eq!(p.elements[0].props[0], ("role".to_string(), "Employee".to_string()));
        assert!(!p.relations[0].is_async);
        assert!(!p.views[0].items[0].is_ref);
    }
}
