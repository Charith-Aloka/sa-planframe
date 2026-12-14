import { PROJECT_SIZES, sizeText } from "../../model/project";

/** The project's size as a drop-down: the three sizes, and any other text its planner.json holds. */
export function SizeSelect({ value, onChange, disabled, className, empty }: {
  value: string;
  onChange: (size: string) => void;
  disabled?: boolean;
  className?: string;
  /** What "no size" says. */
  empty: string;
}) {
  const texts = PROJECT_SIZES.map(sizeText);
  const other = value && !texts.includes(value) ? [value] : [];
  return (
    <select className={className} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-label="Size" title="Project scale used by planning checks and handoffs">
      <option value="">{empty}</option>
      {[...other, ...texts].map((t) => (
        <option key={t} value={t}>
          {t}
        </option>
      ))}
    </select>
  );
}
