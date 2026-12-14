import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { MarkdownManager } from '@tiptap/markdown';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Match the app's other SSR tests; the document model itself does not need a browser DOM.
const memory = new Map();
globalThis.localStorage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: (key) => memory.delete(key) };
globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) };
globalThis.document = { addEventListener() {}, visibilityState: 'hidden' };

const server = await createServer({ root: fileURLToPath(new URL('../', import.meta.url)), configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, cacheDir: fileURLToPath(new URL('../node_modules/.vite-tests/document-editor/', import.meta.url)), server: { middlewareMode: true, watch: null, ws: false }, appType: 'custom' });
after(() => server.close());
const { documentExtensions, splitDocument, joinDocument } = await server.ssrLoadModule('/src/components/markdown/documentFormat.ts');
const { projectFiles, readPlanFiles } = await server.ssrLoadModule('/src/model/files.ts');
const { sampleProject } = await server.ssrLoadModule('/src/model/sample.ts');
const { MarkdownView } = await server.ssrLoadModule('/src/components/right/MarkdownView.tsx');
const manager = new MarkdownManager({ extensions: documentExtensions() });
const textOf = (node) => [node.text ?? '', ...(node.content ?? []).map(textOf)].join('');

test('document editing parses headings, emphasis, lists and quotes as formatted content', () => {
  const doc = manager.parse('# Heading\n\nA **bold** and *italic* paragraph.\n\n- One\n- Two\n\n> A quote\n');
  assert.equal(doc.content[0].type, 'heading');
  assert.equal(doc.content[0].attrs.level, 1);
  assert.equal(textOf(doc.content[0]), 'Heading');
  assert.ok(doc.content.some((n) => n.type === 'bulletList'));
  assert.ok(doc.content.some((n) => n.type === 'blockquote'));
  const paragraph = doc.content.find((n) => n.type === 'paragraph');
  assert.ok(paragraph.content.some((n) => n.marks?.some((m) => m.type === 'bold')));
  assert.ok(paragraph.content.some((n) => n.marks?.some((m) => m.type === 'italic')));
});

test('body edits preserve frontmatter, comments, quotes, BOM and Windows line endings', () => {
  const before = '\uFEFF---\r\nid: SVC-01 # stable\r\ntype: service\r\nname: "A: service"\r\nfields:\r\n  language: TypeScript\r\n---\r\n# Original\r\n';
  const after = joinDocument(before, '# Updated\n\nNew paragraph');
  assert.equal(splitDocument(after).header, splitDocument(before).header);
  assert.equal(splitDocument(after).body, '# Updated\r\n\r\nNew paragraph\r\n');
  const read = readPlanFiles({ 'services/service.md': after }, null);
  assert.deepEqual(read.problems.filter((p) => p.level === 'error'), []);
  assert.equal(read.elements[0].id, 'SVC-01');
  assert.equal(read.elements[0].name, 'A: service');
  assert.match(read.elements[0].body, /New paragraph/);
});

test('adding a body after a header with no final newline keeps a valid file', () => {
  const before = '---\nplanner-note: true\n---';
  assert.equal(joinDocument(before, 'Hello'), '---\nplanner-note: true\n---\nHello');
});

test('wiki links and normal relative links survive formatted editing and a second conversion', () => {
  const before = 'See [[SVC-01|Service]] and [[README]] or [meeting](docs/meeting.md).';
  const doc = manager.parse(before);
  const wiki = doc.content[0].content.filter((n) => n.type === 'wikiLink');
  assert.equal(wiki.length, 2);
  assert.equal(wiki[0].attrs.label, 'Service');
  const out = manager.serialize(doc);
  assert.match(out, /\[\[SVC-01\|Service\]\]/);
  assert.match(out, /\[\[README\]\]/);
  assert.match(out, /\[meeting\]\(docs\/meeting\.md\)/);
  assert.equal(manager.serialize(manager.parse(out)), out);
});

test('formatted tables and interactive checklists save as ordinary Markdown', () => {
  const doc = manager.parse('| Name | Meaning |\n| --- | --- |\n| A | A \\| B |\n\n- [x] Done\n- [ ] Pending\n');
  assert.ok(doc.content.some((n) => n.type === 'table'));
  const tasks = doc.content.find((n) => n.type === 'taskList');
  assert.equal(tasks.content[0].attrs.checked, true);
  assert.equal(tasks.content[1].attrs.checked, false);
  const out = manager.serialize(doc);
  assert.match(out, /A \\\| B/);
  assert.match(out, /- \[x\] Done/);
  assert.match(out, /- \[ \] Pending/);
  assert.deepEqual(manager.parse(out), doc);
});

test('code examples and Mermaid stay code without being executed or drawn', () => {
  const source = '```mermaid\nflowchart LR\nA --> B\n```\n\n```js\nconst text = "[[keep brackets]]";\n```';
  const doc = manager.parse(source);
  const blocks = doc.content.filter((n) => n.type === 'codeBlock');
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].attrs.language, 'mermaid');
  assert.equal(textOf(blocks[0]), 'flowchart LR\nA --> B');
  assert.match(manager.serialize(doc), /\[\[keep brackets\]\]/);
});

test('the complete sample retains planner record metadata through document body conversion', () => {
  const before = projectFiles(sampleProject, '2026-10-25');
  const after = { ...before };
  for (const [path, source] of Object.entries(before)) {
    if (!path.endsWith('.md') || !source.startsWith('---')) continue;
    const { header, body } = splitDocument(source);
    const converted = joinDocument(source, manager.serialize(manager.parse(body)));
    assert.equal(splitDocument(converted).header, header, path);
    after[path] = converted;
  }
  const read = readPlanFiles(after, null);
  assert.deepEqual(read.problems.filter((p) => p.level === 'error'), []);
  assert.equal(read.elements.length, sampleProject.elements.length);
  for (const original of sampleProject.elements) {
    const converted = read.elements.find((n) => n.id === original.id);
    assert.ok(converted, original.id);
    assert.equal(converted.type, original.type);
    assert.equal(converted.parent, original.parent);
    assert.deepEqual(converted.props, original.props);
  }
  assert.deepEqual(read.features.map((f) => [f.id, f.status, f.touches]), sampleProject.features.map((f) => [f.id, f.status, f.touches]));
});

test('text containing ampersands, comparisons and literal Markdown reads normally after document editing', () => {
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'A & B < 5 and literal *stars* or [brackets].' }] }] };
  const source = manager.serialize(doc);
  const rendered = renderToStaticMarkup(createElement(MarkdownView, { text: source, diagrams: false }));
  assert.match(rendered, /A &amp; B &lt; 5/);
  assert.doesNotMatch(rendered, /&amp;amp;|\\\*|\\\[/);
  assert.match(rendered, /literal \*stars\* or \[brackets\]/);
  assert.doesNotMatch(rendered, /<em>/);
});

test('decoded document text is rendered as text rather than executable HTML', () => {
  const source = '&lt;script&gt;window.bad = true&lt;/script&gt; and &#60;img src=x onerror=bad&#62;';
  const rendered = renderToStaticMarkup(createElement(MarkdownView, { text: source, diagrams: false }));
  assert.doesNotMatch(rendered, /<script|<img/);
  assert.match(rendered, /&lt;script&gt;/);
});
