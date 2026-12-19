/**
 * markdown — pure helpers for the Notes v2 body format.
 *
 * Body format: `title\n\nrest...`, with Apple-Notes checklists (`- [ ]`,
 * `- [x]`). Everything here is deliberately line-based with simple anchored
 * replacements: a 100k-character note must not trigger regex backtracking.
 */

export type FormatKind =
  | 'bold' | 'italic' | 'underline' | 'strikethrough' | 'mono'
  | 'title' | 'heading' | 'subheading' | 'body'
  | 'bullet' | 'dash' | 'numbered' | 'quote' | 'checklist'
  | 'indent' | 'outdent' | 'table';

export interface FormatResult {
  text: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * OnePlus-Notes-style autoformat: typing a space right after a list marker
 * turns the line into the matching Markdown marker (`* ` → `- `, `1) ` →
 * `1. `, `[] ` → `- [ ] `). Returns null when nothing should change, so a
 * plain space never moves the caret.
 */
export function autoformatOnSpace(
  body: string,
  cursor: number
): { text: string; cursor: number } | null {
  const before = body.slice(0, cursor);
  const lineStart = before.lastIndexOf('\n') + 1;
  const line = before.slice(lineStart);
  const m = /^(\s*)([*+-]|\d+[.)]|\[\s?\])\s$/.exec(line);
  if (!m) return null;
  const [, indent, marker] = m;
  let replacement: string;
  if (/^\d/.test(marker)) replacement = `${indent}${parseInt(marker, 10)}. `;
  else if (marker.startsWith('[')) replacement = `${indent}- [ ] `;
  else replacement = `${indent}- `;
  if (replacement === line) return null;
  return {
    text: body.slice(0, lineStart) + replacement + body.slice(cursor),
    cursor: lineStart + replacement.length,
  };
}

/**
 * Enter at the end of a list item continues the list (`- ` / `1. `), and Enter
 * on an empty item ends it (the marker is removed) — the OnePlus Notes
 * behaviour. Returns null for non-list lines.
 */
export function continueListOnEnter(
  body: string,
  cursor: number
): { text: string; cursor: number } | null {
  if (body[cursor - 1] !== '\n') return null;
  const prevLineStart = body.lastIndexOf('\n', cursor - 2) + 1;
  const prevLine = body.slice(prevLineStart, cursor - 1);
  const m = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(prevLine);
  if (!m) return null;
  const [, indent, marker, content] = m;
  if (!content.trim()) {
    return {
      text: body.slice(0, prevLineStart) + body.slice(cursor),
      cursor: prevLineStart,
    };
  }
  const next = /^\d/.test(marker) ? `${parseInt(marker, 10) + 1}. ` : `${marker} `;
  return {
    text: body.slice(0, cursor) + indent + next + body.slice(cursor),
    cursor: cursor + indent.length + next.length,
  };
}

const WRAPPERS: Partial<Record<FormatKind, [string, string]>> = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  underline: ['<u>', '</u>'],
  strikethrough: ['~~', '~~'],
  mono: ['`', '`'],
};

const PREFIXES: Partial<Record<FormatKind, string>> = {
  title: '# ',
  heading: '## ',
  subheading: '### ',
  bullet: '- ',
  dash: '* ',
  numbered: '1. ',
  quote: '> ',
  checklist: '- [ ] ',
};

/** Remove Markdown markers for previews and search indexing. */
export function stripMarkdown(input: string): string {
  let out = input;
  out = out.replace(/^\s*#{1,6}\s+/gm, '');
  out = out.replace(/^\s*>\s?/gm, '');
  // Checklist markers must be stripped BEFORE the generic bullet marker,
  // otherwise "- [x] Item" is reduced to "[x] Item".
  out = out.replace(/^\s*[-*+]\s+\[[ xX]\]\s*/gm, '');
  out = out.replace(/^\s*(?:[-*+]\s+|\d+\.\s+)/gm, '');
  out = out.replace(/\*\*|__|~~|<u>|<\/u>|`/g, '');
  out = out.replace(/(^|\s)\*(?!\s)/g, '$1');
  out = out.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  return out.replace(/\s+/g, ' ').trim();
}

const toLines = (bodyMd: string): string[] => String(bodyMd || '').split('\n');

/** Title = first non-empty line, markdown stripped. */
export function titleFromBody(bodyMd: string): string {
  const lines = toLines(bodyMd);
  for (const line of lines) {
    const cleaned = stripMarkdown(line);
    if (cleaned) return cleaned;
  }
  return 'New Note';
}

/** Preview = the following lines, markdown stripped, collapsed to one line. */
export function previewFromBody(bodyMd: string, maxLines = 2): string {
  const lines = toLines(bodyMd);
  let seenTitle = false;
  const picked: string[] = [];
  for (const line of lines) {
    if (!seenTitle) {
      if (stripMarkdown(line)) seenTitle = true;
      continue;
    }
    const cleaned = stripMarkdown(line);
    if (!cleaned) continue;
    picked.push(cleaned);
    if (picked.length >= maxLines) break;
  }
  return picked.join(' ');
}

export interface ChecklistProgress { done: number; total: number }

export function checklistProgress(bodyMd: string): ChecklistProgress {
  let done = 0;
  let total = 0;
  for (const line of String(bodyMd || '').split('\n')) {
    if (/^\s*[-*+]\s+\[[ xX]\]\s*/.test(line)) {
      total++;
      if (/\[[xX]\]/.test(line)) done++;
    }
  }
  return { done, total };
}

/** Toggle the checklist marker on a single line. Returns the full body. */
export function toggleChecklistItem(bodyMd: string, lineIndex: number): string {
  const lines = toLines(bodyMd);
  if (lineIndex < 0 || lineIndex >= lines.length) return bodyMd;
  const line = lines[lineIndex];
  if (/\[[xX]\]/.test(line)) {
    lines[lineIndex] = line.replace(/\[[xX]\]/, '[ ]');
  } else if (/^\s*[-*+]\s+\[ \]/.test(line)) {
    lines[lineIndex] = line.replace(/\[ \]/, '[x]');
  }
  return lines.join('\n');
}

/** Checked items move to the bottom only when the user enables it. */
export function moveCheckedToBottom(bodyMd: string): string {
  const lines = toLines(bodyMd);
  const open: string[] = [];
  const checked: string[] = [];
  for (const line of lines) {
    if (/^\s*[-*+]\s+\[[xX]\]/.test(line)) checked.push(line);
    else open.push(line);
  }
  return [...open, ...checked].join('\n');
}

const LEADING_MARKER = /^(\s*)(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+|- \[[ xX]\]\s+)?/;

function applyPrefixToLines(body: string, start: number, end: number, prefix: string): FormatResult {
  const lineStart = body.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
  const nextBreak = body.indexOf('\n', end);
  const lineEnd = nextBreak === -1 ? body.length : nextBreak;
  const segment = body.slice(lineStart, lineEnd);
  const lines = segment.split('\n').map((line) => `${LEADING_MARKER.exec(line)?.[1] ?? ''}${prefix}${line.replace(LEADING_MARKER, '')}`);
  const text = body.slice(0, lineStart) + lines.join('\n') + body.slice(lineEnd);
  return { text, selectionStart: lineStart, selectionEnd: lineStart + lines.join('\n').length };
}

/** Apply a formatting action at the current selection. */
export function formatRange(body: string, start: number, end: number, kind: FormatKind): FormatResult {
  const safeBody = String(body || '');
  const s = Math.max(0, Math.min(start, safeBody.length));
  const e = Math.max(s, Math.min(end, safeBody.length));

  if (kind === 'table') {
    const skeleton = '\n| Column | Column |\n| --- | --- |\n|  |  |\n';
    return {
      text: safeBody.slice(0, s) + skeleton + safeBody.slice(e),
      selectionStart: s + 1,
      selectionEnd: s + 1 + 'Column'.length,
    };
  }

  const wrapper = WRAPPERS[kind];
  if (wrapper) {
    const [open, close] = wrapper;
    const selected = safeBody.slice(s, e);
    // Wrappers may sit just OUTSIDE the selection (the user selected only the
    // words inside a bold span) — detect and remove those first.
    if (safeBody.slice(s - open.length, s) === open && safeBody.slice(e, e + close.length) === close) {
      return {
        text: safeBody.slice(0, s - open.length) + selected + safeBody.slice(e + close.length),
        selectionStart: s - open.length,
        selectionEnd: e - open.length,
      };
    }
    if (selected.startsWith(open) && selected.endsWith(close) && selected.length >= open.length + close.length) {
      const inner = selected.slice(open.length, selected.length - close.length);
      return {
        text: safeBody.slice(0, s) + inner + safeBody.slice(e),
        selectionStart: s,
        selectionEnd: s + inner.length,
      };
    }
    return {
      text: safeBody.slice(0, s) + open + selected + close + safeBody.slice(e),
      selectionStart: s + open.length,
      selectionEnd: s + open.length + selected.length,
    };
  }

  if (kind === 'indent' || kind === 'outdent') {
    const lineStart = safeBody.lastIndexOf('\n', Math.max(0, s - 1)) + 1;
    const nextBreak = safeBody.indexOf('\n', e);
    const lineEnd = nextBreak === -1 ? safeBody.length : nextBreak;
    const segment = safeBody.slice(lineStart, lineEnd);
    const changed = kind === 'indent'
      ? segment.split('\n').map((l) => `  ${l}`).join('\n')
      : segment.split('\n').map((l) => l.replace(/^ {1,2}/, '')).join('\n');
    return {
      text: safeBody.slice(0, lineStart) + changed + safeBody.slice(lineEnd),
      selectionStart: lineStart,
      selectionEnd: lineStart + changed.length,
    };
  }

  if (kind === 'body') return applyPrefixToLines(safeBody, s, e, '');
  const prefix = PREFIXES[kind];
  return prefix ? applyPrefixToLines(safeBody, s, e, prefix) : { text: safeBody, selectionStart: s, selectionEnd: e };
}

/** Clean Markdown for export/share. */
export function exportAsText(bodyMd: string, tags: string[] = []): string {
  const cleaned = String(bodyMd || '').replace(/\n{3,}/g, '\n\n').replace(/[ \t]{2,}/g, ' ').trim();
  const tagLine = tags.filter(Boolean).map((t) => `#${t.replace(/^#/, '')}`).join(' ');
  return tagLine ? `${cleaned}\n\n${tagLine}\n` : `${cleaned}\n`;
}
