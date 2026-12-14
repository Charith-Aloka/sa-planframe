import { useEffect, useMemo, useState } from "react";
import { unplannedCount } from "../model/build";
import { securityFindings } from "../model/security";
import { useStore, type Activity } from "../store/useStore";
import { Icon, type IconName } from "./Icon";
import { MOD } from "./right/common";
import { SettingsButton } from "./Settings";

const ITEMS: { id: Activity; icon: IconName; label: string; hint?: string; keys?: string }[] = [
  { id: "explorer", icon: "files", label: "Explorer", keys: `${MOD}+Shift+E` },
  { id: "search", icon: "search", label: "Search", keys: `${MOD}+Shift+F` },
  { id: "overview", icon: "canvas", label: "Overview", hint: "Overview: the whole system at a glance, with the lines of the box you pick" },
  { id: "features", icon: "feature", label: "Features", keys: `${MOD}+Shift+U` },
  { id: "security", icon: "shield", label: "Security", hint: "Security: who can do what, sign-in, trust zones, sensitive data, keys, threats and checks" },
  { id: "build", icon: "hammer", label: "Build", hint: "Build: what is built, what is next, and what was added while building" },
  { id: "ai", icon: "sparkle", label: "AI", hint: "AI: plan with any AI chat, or with a coding agent in your code" },
];

/** The strip of section icons on the far left, as in VS Code. Clicking the open section again hides its panel. */
export function ActivityBar() {
  const activity = useStore((s) => s.activity);
  const sidebarOpen = useStore((s) => s.sidebarOpen);
  const project = useStore((s) => s.project);
  const unfinished = project.features.filter((f) => f.status !== "Done").length;
  // Serious security findings: high ones in red on the shield.
  // Worked out once the project has been still for a moment, so typing never waits for the security checks.
  const later = useSettled(project, 600);
  const high = useMemo(() => securityFindings(later).open.filter((f) => f.severity === "high").length, [later]);
  // Added while building and not kept in the plan yet: in purple on the hammer.
  const added = unplannedCount(project);
  const aiTools = useStore((s) => s.aiTools);
  const markdownDrafts = useStore((s) => s.markdownDrafts);
  const { setActivity, setShortcutsOpen } = useStore.getState();

  return (
    <nav className="activity-bar" aria-label="Sections">
      {ITEMS.filter((it) => aiTools || it.id !== "ai").map((it) => {
        const on = activity === it.id;
        return (
          <button
            key={it.id}
            type="button"
            className={`ab-item${on ? " on" : ""}${on && !sidebarOpen ? " panel-hidden" : ""}`}
            title={`${it.hint ?? it.label}${it.keys ? ` (${it.keys})` : ""}${it.id === "security" && high ? `. ${high} high finding${high === 1 ? "" : "s"}` : ""}${it.id === "build" && added ? `. ${added} added while building, to review` : ""}${on ? ". Click again to hide the panel." : ""}`}
            aria-label={it.label}
            aria-pressed={on}
            onClick={() => setActivity(it.id)}
          >
            <Icon name={it.icon} size={22} />
            {it.id === "features" && unfinished > 0 && <span className="ab-badge">{unfinished}</span>}
            {it.id === "security" && high > 0 && <span className="ab-badge warn">{high}</span>}
            {it.id === "build" && added > 0 && <span className="ab-badge added">{added}</span>}
          </button>
        );
      })}
      <span className="ab-spacer" />
      <button type="button" className={`ab-item${activity === "markdown" ? " on" : ""}`} title="Markdown: read and edit project notes and files" aria-label="Markdown" aria-pressed={activity === "markdown"} onClick={() => setActivity("markdown")}>
        <Icon name="knowledge" size={22} />
        {Object.keys(markdownDrafts).length > 0 && <span className="ab-badge">•</span>}
      </button>
      <SettingsButton />
      <button type="button" className="ab-item" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts" onClick={() => setShortcutsOpen(true)}>
        <Icon name="keyboard" size={22} />
      </button>
    </nav>
  );
}

/** A value as it was once it stopped changing for `ms`. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}
