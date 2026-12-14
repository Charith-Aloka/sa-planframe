import { useState } from "react";
import { choiceFor, isChoice, valuesOf, type FieldChoices } from "../../model/fieldChoices";
import { Icon } from "../Icon";

/** The list entry that turns the list into a box to type in. */
const TYPE = "\u0000type";
const bare = (v: string) => v.replace(/^\[\[|\]\]$/g, "").trim();

/**
 * A field's value. With choices it is a list to pick from, or chips with "+ Add" when the field takes several
 * values; "Type your own…" turns it into a box to type anything else in, and back into the list when the box is left.
 * Without choices it is a box to type in.
 */
export function FieldValue({ value, choices, editing, label, onChange, className = "pv", placeholder = "empty" }: {
  value: string;
  choices: FieldChoices | null;
  editing: boolean;
  label: string;
  onChange: (value: string) => void;
  /** The class of the box or list: "pv" in a file's fields, "crit-text" on the Security pages. */
  className?: string;
  /** What an empty box says, and the empty entry of a list. */
  placeholder?: string;
}) {
  const [typing, setTyping] = useState(false);
  if (!choices || typing) {
    if (value.includes("\n") || /\b(request|response|schema|payload|query|rules|description)\b/i.test(label)) return <textarea className={`${className} pv-multiline`} value={value} readOnly={!editing} placeholder={placeholder} rows={Math.min(8, Math.max(2, value.split("\n").length))} autoFocus={typing} onBlur={() => setTyping(false)} onChange={(e) => onChange(e.target.value)} aria-label={label} />;
    return (
      <input
        className={className}
        value={value}
        readOnly={!editing}
        placeholder={placeholder}
        autoFocus={typing}
        onBlur={() => setTyping(false)}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
      />
    );
  }

  if (choices.many) {
    const items = valuesOf(value);
    const has = (v: string) => items.some((it) => bare(it).toLowerCase() === bare(v).toLowerCase());
    const rest = choices.options.filter((o) => !has(o.value));
    return (
      <div className="pv pv-many" role="group" aria-label={label}>
        {items.map((it, n) => {
          const shown = choiceFor(choices, it)?.label ?? bare(it);
          return (
            <span className="pv-chip" key={`${it}-${n}`}>
              {shown}
              {editing && (
                <button type="button" title={`Remove ${shown}`} aria-label={`Remove ${shown}`} onClick={() => onChange(items.filter((_, j) => j !== n).join(", "))}>
                  <Icon name="x" size={10} />
                </button>
              )}
            </span>
          );
        })}
        {editing ? (
          <select
            className="pv-add"
            value=""
            aria-label={`Add to ${label.replace(/^Value of /, "")}`}
            onChange={(e) => {
              const v = e.target.value;
              if (v === TYPE) setTyping(true);
              else if (v) onChange([...items, v].join(", "));
            }}
          >
            <option value="">{items.length ? "+ Add" : "empty"}</option>
            {rest.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
            <option value={TYPE}>Type your own…</option>
          </select>
        ) : (
          !items.length && <span className="pv-none">empty</span>
        )}
      </div>
    );
  }

  const known = isChoice(choices, value);
  return (
    <select
      className={`${className} pv-pick${value.trim() ? "" : " is-empty"}`}
      value={known ? (choiceFor(choices, value)?.value ?? value) : value}
      disabled={!editing}
      aria-label={label}
      onChange={(e) => (e.target.value === TYPE ? setTyping(true) : onChange(e.target.value))}
    >
      <option value="">{placeholder || "empty"}</option>
      {value.trim() && !known && <option value={value}>{value}</option>}
      {choices.options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
      {editing && <option value={TYPE}>Type your own…</option>}
    </select>
  );
}
