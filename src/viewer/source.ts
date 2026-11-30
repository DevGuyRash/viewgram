import { sourceElement } from './source-mapping';
import type { LabelEdit } from './source-label';
export { decodeLabel, encodeLabel, applyLabel, applyLabelEdits } from './source-label';
export type { LabelEdit } from './source-label';
/** A source operation is tied to one native-rendered fenced block, never an SVG label. */
export interface SourceSnapshot {
  source: string;
  document: string;
  start: number;
  end: number;
  line: number;
  /** Markdown indentation outside the editable Mermaid text. */
  fenceIndent?: string;
}
export interface DiagramSource {
  read(): Promise<SourceSnapshot>;
  write(snapshot: SourceSnapshot, source: string): Promise<void>;
  validate?(source: string): Promise<void>;
}
export interface SourceHint { line?: number; endLine?: number; ordinal?: number }
interface FenceRange { line: number; endLine: number; block?: SourceSnapshot }
const possibleNestedFence = /^[ \t]*(?:(?:>|(?:[-+*]|\d{1,9}[.)])(?=[ \t]))[ \t]*)*(?:`{3,}|~{3,})[^\r\n]*\r?\n?$/;
function mermaidFences(document: string): FenceRange[] {
  const lines = document.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const ranges: FenceRange[] = [];
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const fence = /^( {0,3})(`{3,}|~{3,})([^\r\n]*)\r?\n?$/.exec(line);
    if (!fence) {
      // A deep, quoted or list-prefixed fence may contain literal Mermaid.
      // Its uncertain extent is opaque; never rescan its body as real charts.
      if (possibleNestedFence.test(line)) {
        // An apparent closer may itself be literal text. Require a physical
        // container exit instead of guessing how the unknown prefix parses.
        let endLine = i;
        while (endLine + 1 < lines.length && /^(?:[ \t>]|\r?\n?$)/.test(lines[endLine + 1]!)) endLine++;
        ranges.push({ line: i, endLine });
        for (let consumed = i; consumed <= endLine; consumed++) offset += lines[consumed]!.length;
        i = endLine;
      } else offset += line.length;
      continue;
    }
    const indent = fence[1]!, marker = fence[2]!, info = fence[3]!;
    const start = offset + line.length;
    let end = start, j = i + 1;
    const closing = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`);
    while (j < lines.length && !closing.test(lines[j]!.trimEnd())) { end += lines[j]!.length; j++; }
    const closer = lines[j];
    const contents = closer && indent ? lines.slice(i + 1, j) : [];
    // The prefix can belong to a Markdown list. A dedented nonblank
    // line may already be outside that item, so do not claim it for edits.
    const stableIndent = closer !== undefined && closer.startsWith(indent) &&
      contents.every(line => line.startsWith(indent) || /^[ \t]*\r?\n?$/.test(line));
    const language = info.trim().toLowerCase();
    if (/^mermaid(?:\s|$)/.test(language) || (indent && !stableIndent)) {
      const range: FenceRange = { line: i, endLine: Math.min(j, lines.length - 1) };
      if (stableIndent && language === 'mermaid') {
        if (!indent) range.block = { source: document.slice(start, end), document, start, end, line: i };
        else {
          const source = contents.map(line => line.startsWith(indent) ? line.slice(indent.length) : line.replace(/^ +/, '')).join('');
          range.block = { source, document, start, end, line: i, fenceIndent: indent };
        }
      }
      ranges.push(range);
    }
    offset = end + (lines[j]?.length ?? 0);
    i = j;
  }
  return ranges;
}
export function mermaidBlocks(document: string): SourceSnapshot[] {
  return mermaidFences(document).flatMap(range => range.block ? [range.block] : []);
}
export function locateSource(document: string, hint: SourceHint = {}): SourceSnapshot {
  const { line, ordinal } = hint;
  const candidates = mermaidFences(document).filter(fence => line === undefined || fence.line <= (hint.endLine ?? line) && fence.endLine >= line);
  const selected = (ordinal === undefined ? undefined : candidates[ordinal]) ?? (candidates.length === 1 ? candidates[0] : undefined);
  if (!selected?.block || candidates.some(fence => !fence.block)) {
    throw new Error('Cannot identify this Mermaid block safely. Open its source in the note editor.');
  }
  return selected.block;
}
/** Optimistic, whole-document check also protects duplicate diagrams and moved fences. */
export function replaceSource(current: string, snapshot: SourceSnapshot, source: string): string {
  if (current !== snapshot.document) throw new Error('The note changed while you were editing. Close and reopen this editor to avoid overwriting newer changes.');
  // The user edits the inside of the existing fence, never its surrounding note.
  if (/^\s*(?:`{3,}|~{3,})/m.test(source)) throw new Error('Do not include Markdown fences in Mermaid source.');
  const newline = current.includes('\r\n') ? '\r\n' : '\n';
  const normalized = source.replace(/\r?\n/g, newline);
  let fencedSource = normalized.endsWith(newline) ? normalized : normalized + newline;
  const indent = snapshot.fenceIndent;
  if (indent) {
    // Keep blank lines blank and restore the Markdown prefix before user indentation.
    fencedSource = fencedSource.split(newline).map(line => line ? indent + line : line).join(newline);
  }
  return current.slice(0, snapshot.start) + fencedSource + current.slice(snapshot.end);
}
export interface SemanticTarget { id: string; label: string; kind: string }
export function labelEdit(source: string, target: SemanticTarget): LabelEdit | null {
  const edit = sourceElement(source, target).label;
  // Keep this older API limited to an existing label; sourceElement also supports safe label insertion.
  return edit && edit.start !== edit.end ? edit : null;
}
export function sourceSelection(source: string, target?: SemanticTarget): [number, number] {
  if (!target) return [0, 0];
  for (const text of [target.label, target.id]) {
    if (!text) continue;
    const at = source.indexOf(text);
    if (at >= 0 && source.indexOf(text, at + text.length) < 0) return [at, at + text.length];
  }
  return [0, 0];
}
