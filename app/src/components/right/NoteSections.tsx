import { EditorView } from "@codemirror/view";
import { useEffect, useRef, useState } from "react";
import { joinFields, splitFields } from "../../model/data";
import { elementById } from "../../model/paths";
import {
  addSection, moveSection, removeSection, renameSection, sectionHint, sectionsFor, setIntro, setSectionText, shownText, splitNotes,
} from "../../model/sections";
import type { PlanElement } from "../../model/types";
import { useEditing, useStore } from "../../store/useStore";
import { Icon } from "../Icon";
import { writtenLines } from "../ConfirmDelete";
import { MarkdownEditor } from "./MarkdownEditor";

// A symbol's notes in the right panel: what it is, then a box for each "## " section (Rules, Errors, Steps), with the
// sections a symbol of its type usually has one click away, and any other name typed in. Or, for those who like it,
// the whole notes as one Markdown text. Either way the file keeps plain Markdown.

const OWN = "\u0000own";
/** Section suggestions shown as buttons; the rest are in the list. */
const CHIPS = 4;

/** A section's name, changed when the field is left or Enter is pressed. */
function SectionName({ value, onRename }: { value: string; onRename: (name: string) => void }) {
  const [text, setText] = useState(value);
  const canceled = useRef(false);
  useEffect(() => setText(value), [value]);
  const done = () => {
    if (canceled.current) { canceled.current = false; return; }
    if (text.trim() && text.trim() !== value) onRename(text); else setText(value);
  };
  return (
    <input
      className="note-sec-name"
      value={text}
      aria-label={`Name of the ${value} section`}
      title="The section's name: click to change it"
      onChange={(e) => setText(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          canceled.current = true;
          setText(value);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export function NoteSections({ el }: { el: PlanElement }) {
  const editing = useEditing();
  const raw = useStore((s) => s.notesRaw);
  const [own, setOwn] = useState<string | null>(null);
  const [focusLast, setFocusLast] = useState(0);
  const box = useRef<HTMLElement>(null);
  // A table's columns are edited in rows above, so its notes here are the rest of its file.
  const table = el.type === "entity" && !!splitFields(el.body).fields;
  const notesOf = (body: string) => (table ? splitFields(body).notes : body);
  const notes = notesOf(el.body);
  const parsed = splitNotes(notes);
  const last = parsed.sections.length - 1;

  /**
   * Change the notes as they are now in the plan, not as this render saw them. Typing on in a box is one undo step;
   * a section added, renamed, moved or removed is a step of its own.
   */
  const edit = (change: (notes: string) => string, alone = false) => {
    const now = elementById(useStore.getState().project, el.id);
    if (!now) return;
    const next = change(notesOf(now.body));
    const body = table ? joinFields(splitFields(now.body).fields, next) : next;
    if (body !== now.body) useStore.getState().updateElement(el.id, { body }, alone);
  };
  const add = (name: string) => {
    const clean = name.replace(/\s+/g, " ").trim();
    if (!clean) return;
    edit((n) => addSection(n, clean, el.type), true);
    setOwn(null);
    setFocusLast((x) => x + 1);
  };
  // A section with something written in it asks first; an empty one goes at once.
  const remove = (i: number) => {
    const s = parsed.sections[i];
    useStore.getState().askFirst({
      title: `Remove the ${s.heading} section?`,
      intro: "What is written in it goes with it:",
      details: writtenLines(shownText(s.text, i < last)),
      confirm: "Remove",
      run: () => edit((n) => removeSection(n, i), true),
    });
  };

  // A new section's box is ready to type in. Its editor is made a moment after the box, so wait for it.
  useEffect(() => {
    if (!focusLast) return;
    let tries = 0;
    let frame = 0;
    const focus = () => {
      const secs = box.current?.querySelectorAll<HTMLElement>(".note-sec") ?? [];
      const target = secs[secs.length - 1]?.querySelector<HTMLElement>(".cm-editor");
      const view = target ? EditorView.findFromDOM(target) : null;
      if (view) {
        view.focus();
        view.dispatch({ selection: { anchor: view.state.doc.length } });
      } else if (tries++ < 20) frame = requestAnimationFrame(focus);
    };
    focus();
    return () => cancelAnimationFrame(frame);
  }, [focusLast]);

  const have = new Set(parsed.sections.map((s) => s.heading.trim().toLowerCase()));
  const offered = sectionsFor(el.type).filter((s) => !have.has(s.name.toLowerCase()));
  const chips = offered.slice(0, CHIPS);
  const more = offered.slice(CHIPS);

  if (!editing && !notes.trim()) return null;
  return (
    <section className="block notes-block" aria-label="Notes" ref={box}>
      <div className="block-head">
        <h5>Notes</h5>
        <div className="seg notes-mode" role="radiogroup" aria-label="Show the notes">
          <button type="button" role="radio" aria-checked={!raw} className={raw ? "" : "on"} title="A box for each section" onClick={() => useStore.getState().setNotesRaw(false)}>
            Sections
          </button>
          <button type="button" role="radio" aria-checked={raw} className={raw ? "on" : ""} title="The notes as one Markdown text, as in the file" onClick={() => useStore.getState().setNotesRaw(true)}>
            Markdown
          </button>
        </div>
      </div>

      {raw ? (
        <MarkdownEditor value={notes} onChange={(v) => edit(() => v)} label={`${el.name} notes`} />
      ) : (
        <>
          {(editing || parsed.intro?.trim()) && (
            <MarkdownEditor
              className="note-intro"
              value={shownText(parsed.intro, parsed.sections.length > 0)}
              onChange={(v) => edit((n) => setIntro(n, v))}
              label={`${el.name}: what it is`}
              placeholder="What it is and what it is for…"
              minHeight="38px"
            />
          )}
          {parsed.sections.map((s, i) => {
            const hint = sectionHint(s.heading);
            return (
              <div key={`${i}-${s.heading}`} className="note-sec">
                <div className="note-sec-head">
                  {editing ? <SectionName value={s.heading} onRename={(name) => edit((n) => renameSection(n, i, name), true)} /> : <span className="note-sec-name">{s.heading}</span>}
                  {hint && (
                    <span className="note-sec-hint" title={hint} aria-label={hint}>
                      <Icon name="info" size={12} />
                    </span>
                  )}
                  <span className="note-sec-tools edit-only">
                    <button type="button" className="icon-btn" title="Move up" aria-label={`Move ${s.heading} up`} disabled={i === 0} onClick={() => edit((n) => moveSection(n, i, -1), true)}>
                      <Icon name="up" size={12} />
                    </button>
                    <button type="button" className="icon-btn" title="Move down" aria-label={`Move ${s.heading} down`} disabled={i === last} onClick={() => edit((n) => moveSection(n, i, 1), true)}>
                      <Icon name="down" size={12} />
                    </button>
                    <button type="button" className="icon-btn" title="Remove this section" aria-label={`Remove ${s.heading}`} onClick={() => remove(i)}>
                      <Icon name="x" size={12} />
                    </button>
                  </span>
                </div>
                <MarkdownEditor
                  value={shownText(s.text, i < last)}
                  onChange={(v) => edit((n) => setSectionText(n, i, v))}
                  label={`${el.name}: ${s.heading}`}
                  placeholder="Write under this heading…"
                  minHeight="34px"
                />
              </div>
            );
          })}
          {editing && (
            <div className="note-add" aria-label="Add a section">
              <span className="note-add-label">Add section</span>
              {chips.map((s) => (
                <button key={s.name} type="button" className="sec-chip" title={s.hint ?? `Add a ${s.name} section`} onClick={() => add(s.name)}>
                  <Icon name="plus" size={11} /> {s.name}
                </button>
              ))}
              {own === null ? (
                <select
                  className="sec-more"
                  value=""
                  aria-label="More sections"
                  onChange={(e) => (e.target.value === OWN ? setOwn("") : add(e.target.value))}
                >
                  <option value="">{more.length ? "More…" : "Other…"}</option>
                  {more.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                  <option value={OWN}>Type your own…</option>
                </select>
              ) : (
                <input
                  className="sec-own"
                  autoFocus
                  value={own}
                  placeholder="Section name, then Enter"
                  aria-label="Name of the new section"
                  onChange={(e) => setOwn(e.target.value)}
                  onBlur={() => (own.trim() ? add(own) : setOwn(null))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") add(own);
                    if (e.key === "Escape") setOwn(null);
                  }}
                />
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
