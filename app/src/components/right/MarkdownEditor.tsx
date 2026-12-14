import { lazy, Suspense, type ComponentProps } from 'react';
const Editor = lazy(() => import('./MarkdownEditorImpl').then(m => ({ default: m.MarkdownEditor })));
type Props = ComponentProps<typeof Editor>;
/** Load the code editor only when an editable Markdown field is shown. */
export function MarkdownEditor(props: Props) {
  return <Suspense fallback={<div className="md-editor" role="status" style={{ minHeight: props.minHeight ?? '120px' }}>Loading editor…</div>}><Editor {...props} /></Suspense>;
}
