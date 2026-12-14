import type { ReactNode } from "react";

/** Secondary information stays discoverable without making every file a long form. */
export function DetailSection({ title, summary, children, open = false }: { title: string; summary?: string; children: ReactNode; open?: boolean }) {
  return <details className="detail-section" open={open || undefined}>
    <summary><span>{title}</span>{summary && <small>{summary}</small>}</summary>
    <div className="detail-section-body">{children}</div>
  </details>;
}
