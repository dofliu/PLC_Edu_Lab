import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { EditorState, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import type { Diagnostic } from '../types/plc';

const ST_KEYWORDS = new Set([
  'PROGRAM', 'END_PROGRAM', 'FUNCTION', 'END_FUNCTION', 'FUNCTION_BLOCK', 'END_FUNCTION_BLOCK',
  'VAR', 'VAR_INPUT', 'VAR_OUTPUT', 'VAR_IN_OUT', 'VAR_GLOBAL', 'VAR_CONSTANT', 'END_VAR',
  'RETAIN', 'CONSTANT', 'IF', 'THEN', 'ELSIF', 'ELSE', 'END_IF', 'CASE', 'OF', 'END_CASE',
  'FOR', 'TO', 'BY', 'DO', 'END_FOR', 'WHILE', 'END_WHILE', 'REPEAT', 'UNTIL', 'END_REPEAT',
  'AND', 'OR', 'XOR', 'NOT', 'MOD', 'RETURN', 'EXIT', 'CONTINUE', 'TYPE', 'END_TYPE', 'STRUCT', 'END_STRUCT',
]);
const ST_TYPES = new Set([
  'BOOL', 'BYTE', 'WORD', 'DWORD', 'SINT', 'INT', 'DINT', 'LINT', 'USINT', 'UINT', 'UDINT', 'REAL', 'LREAL',
  'TIME', 'DATE', 'TOD', 'DT', 'STRING', 'WSTRING', 'ARRAY',
]);
const ST_FBS = new Set(['TON', 'TOF', 'TP', 'CTU', 'CTD', 'CTUD', 'R_TRIG', 'F_TRIG', 'RS', 'SR', 'LIMIT', 'MIN', 'MAX', 'ABS']);

const stLanguage = StreamLanguage.define<{ inComment: boolean }>({
  startState: () => ({ inComment: false }),
  token(stream, state) {
    if (state.inComment) {
      if (stream.skipTo('*)')) {
        stream.match('*)');
        state.inComment = false;
      } else {
        stream.skipToEnd();
      }
      return 'comment';
    }
    if (stream.eatSpace()) return null;
    if (stream.match('(*')) {
      if (!stream.skipTo('*)')) {
        stream.skipToEnd();
        state.inComment = true;
      } else {
        stream.match('*)');
      }
      return 'comment';
    }
    if (stream.match(/\/\/.*/)) return 'comment';
    if (stream.match(/'(?:[^'\\]|\\.)*'/)) return 'string';
    if (stream.match(/(?:T|TIME)#[\w.]+/i)) return 'number';
    if (stream.match(/\b\d+(?:\.\d+)?\b/)) return 'number';
    if (stream.match(/[A-Za-z_][A-Za-z0-9_]*/)) {
      const u = stream.current().toUpperCase();
      if (u === 'TRUE' || u === 'FALSE') return 'bool';
      if (ST_KEYWORDS.has(u)) return 'keyword';
      if (ST_TYPES.has(u)) return 'typeName';
      if (ST_FBS.has(u)) return 'special';
      return 'variableName';
    }
    if (stream.match(/:=|=>|<>|<=|>=|\.\./)) return 'operator';
    stream.next();
    return null;
  },
});

const stHighlight = HighlightStyle.define([
  { tag: t.keyword, color: 'var(--syn-kw)', fontWeight: '600' },
  { tag: t.typeName, color: 'var(--syn-ty)', fontWeight: '600' },
  { tag: t.special(t.variableName), color: 'var(--syn-fb)', fontWeight: '600' },
  { tag: t.bool, color: 'var(--syn-num)', fontWeight: '700' },
  { tag: t.number, color: 'var(--syn-num)' },
  { tag: t.string, color: 'var(--syn-str)' },
  { tag: t.comment, color: 'var(--syn-cm)', fontStyle: 'italic' },
  { tag: t.operator, color: 'var(--fg-muted)' },
]);

const setHighlightLines = StateEffect.define<[number, number] | null>();
const setErrorLines = StateEffect.define<Diagnostic[]>();

const decoField = StateField.define<{ hl: [number, number] | null; errs: Diagnostic[] }>({
  create: () => ({ hl: null, errs: [] }),
  update(val, tr) {
    let { hl, errs } = val;
    for (const e of tr.effects) {
      if (e.is(setHighlightLines)) hl = e.value;
      if (e.is(setErrorLines)) errs = e.value;
    }
    return { hl, errs };
  },
  provide: (f) =>
    EditorView.decorations.from(f, () => {
      const builder = new RangeSetBuilder<Decoration>();
      return builder.finish();
    }),
});

function buildLineDecos(state: EditorState, hl: [number, number] | null, errs: Diagnostic[]): DecorationSet {
  const errLines = new Map<number, string>();
  for (const d of errs) {
    if (d.line && d.line >= 1) {
      const prev = errLines.get(d.line);
      if (d.severity === 'error' || !prev) errLines.set(d.line, d.severity);
    }
  }
  const marks: { from: number; deco: Decoration }[] = [];
  const doc = state.doc;
  const maxLine = doc.lines;
  const start = hl ? Math.max(1, Math.min(maxLine, hl[0])) : 0;
  const end = hl ? Math.max(1, Math.min(maxLine, hl[1])) : 0;
  const touched = new Set<number>();
  if (hl && start <= end) {
    for (let ln = start; ln <= end; ln++) touched.add(ln);
  }
  errLines.forEach((_v, ln) => {
    if (ln >= 1 && ln <= maxLine) touched.add(ln);
  });
  Array.from(touched)
    .sort((a, b) => a - b)
    .forEach((ln) => {
      const line = doc.line(ln);
      const sev = errLines.get(ln);
      const classes = [];
      if (hl && ln >= start && ln <= end) classes.push('cm-rung-highlight');
      if (sev === 'error') classes.push('cm-err-line');
      else if (sev === 'warning') classes.push('cm-warn-line');
      if (classes.length) {
        marks.push({ from: line.from, deco: Decoration.line({ class: classes.join(' ') }) });
      }
    });
  return Decoration.set(marks.map((m) => m.deco.range(m.from)), true);
}

const lineDecoPlugin = StateField.define<{ hl: [number, number] | null; errs: Diagnostic[]; decos: DecorationSet }>({
  create: (state) => ({ hl: null, errs: [], decos: buildLineDecos(state, null, []) }),
  update(val, tr) {
    let hl = val.hl;
    let errs = val.errs;
    let changed = tr.docChanged;
    for (const e of tr.effects) {
      if (e.is(setHighlightLines)) {
        hl = e.value;
        changed = true;
      }
      if (e.is(setErrorLines)) {
        errs = e.value;
        changed = true;
      }
    }
    if (!changed) return val;
    return { hl, errs, decos: buildLineDecos(tr.state, hl, errs) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.decos),
});

export interface StEditorHandle {
  insertSnippet: (text: string) => void;
}

interface Props {
  value: string;
  readOnly?: boolean;
  onChange?: (val: string) => void;
  highlightLines?: [number, number] | null;
  diagnostics?: Diagnostic[];
  onCursorLine?: (line: number) => void;
}

export const StEditor = React.forwardRef<StEditorHandle, Props>(({
  value,
  readOnly = false,
  onChange,
  highlightLines = null,
  diagnostics = [],
  onCursorLine,
}, ref) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onCursorRef = useRef(onCursorLine);
  onChangeRef.current = onChange;
  onCursorRef.current = onCursorLine;

  useImperativeHandle(ref, () => ({
    insertSnippet: (text: string) => {
      const view = viewRef.current;
      if (!view || view.state.readOnly) return;
      const { from, to } = view.state.selection.main;
      view.dispatch({
        changes: { from, to, insert: text },
        selection: { anchor: from + text.length },
      });
      view.focus();
    },
  }));

  useEffect(() => {
    if (!hostRef.current) return;
    const state = EditorState.create({
      doc: value,
      extensions: [
        lineNumbers(),
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        stLanguage,
        syntaxHighlighting(stHighlight),
        decoField,
        lineDecoPlugin,
        EditorView.lineWrapping,
        EditorState.readOnly.of(readOnly),
        EditorView.theme({
          '.cm-err-line': { backgroundColor: 'var(--er-bg)', textDecoration: 'underline wavy var(--er)' },
          '.cm-warn-line': { backgroundColor: 'var(--wn-bg)' },
          '.cm-content': { padding: '8px 0' },
          '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--surface-2) 55%, transparent)' },
        }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged && onChangeRef.current) {
            onChangeRef.current(u.state.doc.toString());
          }
          if (u.selectionSet && onCursorRef.current) {
            const ln = u.state.doc.lineAt(u.state.selection.main.head).number;
            onCursorRef.current(ln);
          }
        }),
      ],
    });
    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [readOnly]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const cur = view.state.doc.toString();
    if (cur !== value) {
      view.dispatch({
        changes: { from: 0, to: cur.length, insert: value },
      });
    }
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setHighlightLines.of(highlightLines) });
    if (highlightLines && highlightLines[0] >= 1 && highlightLines[0] <= view.state.doc.lines) {
      const pos = view.state.doc.line(highlightLines[0]).from;
      view.dispatch({ effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
    }
  }, [highlightLines]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: setErrorLines.of(diagnostics) });
  }, [diagnostics]);

  return <div className="st-editor-host" ref={hostRef} />;
});
