import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { Annotation, EditorState, StateEffect, StateField, Transaction, type Range } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import type { Diagnostic } from '../types/plc';
import { insertName, insertSt, type StEdit, type StKey } from '../utils/stSnippets';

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

/** 由外部（階梯圖編譯、換題）寫進來的內容，不算使用者編輯 */
const externalSync = Annotation.define<boolean>();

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
      if (ST_FBS.has(u)) return 'variableName.special';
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

const setLiveVars = StateEffect.define<Set<string>>();
const liveMark = Decoration.mark({ class: 'cm-live-true' });
// 註解與變數宣告區不標示，只標邏輯本身
const LIVE_SCAN = /\(\*[\s\S]*?\*\)|\/\/.*|\bVAR(?:_\w+)?\b[\s\S]*?\bEND_VAR\b|[A-Za-z_]\w*(?:\.\w+)?/gi;

function buildLiveDecos(state: EditorState, live: Set<string>): DecorationSet {
  if (live.size === 0) return Decoration.none;
  const marks: Range<Decoration>[] = [];
  for (const m of state.doc.toString().matchAll(LIVE_SCAN)) {
    if (live.has(m[0].toLowerCase())) marks.push(liveMark.range(m.index, m.index + m[0].length));
  }
  return Decoration.set(marks);
}

/** 目前為 TRUE 的變數亮起來，和階梯圖上的能流一起看 */
const liveField = StateField.define<{ live: Set<string>; decos: DecorationSet }>({
  create: () => ({ live: new Set(), decos: Decoration.none }),
  update(val, tr) {
    let live = val.live;
    for (const e of tr.effects) if (e.is(setLiveVars)) live = e.value;
    if (live === val.live && !tr.docChanged) return val;
    return { live, decos: buildLiveDecos(tr.state, live) };
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.decos),
});

export interface StEditorHandle {
  /** 快捷列：插入一段語法，或一個點位名稱 */
  insertKey: (key: StKey) => void;
  insertName: (name: string) => void;
  goToLine: (line: number) => void;
}

interface Props {
  value: string;
  readOnly?: boolean;
  onChange?: (val: string) => void;
  highlightLines?: [number, number] | null;
  diagnostics?: Diagnostic[];
  /** 目前為 TRUE 的變數名稱，以空白分隔（字串才能直接比較有沒有變） */
  liveTrue?: string;
  onCursorLine?: (line: number) => void;
}

export const StEditor = React.forwardRef<StEditorHandle, Props>(({
  value,
  readOnly = false,
  onChange,
  highlightLines = null,
  diagnostics = [],
  liveTrue = '',
  onCursorLine,
}, ref) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const onCursorRef = useRef(onCursorLine);
  onChangeRef.current = onChange;
  onCursorRef.current = onCursorLine;

  const apply = (make: (doc: string, from: number, to: number) => StEdit) => {
    const view = viewRef.current;
    if (!view || view.state.readOnly) return;
    const { from, to } = view.state.selection.main;
    const { changes, caret } = make(view.state.doc.toString(), from, to);
    view.dispatch({ changes, selection: { anchor: caret }, scrollIntoView: true });
    view.focus();
  };

  useImperativeHandle(ref, () => ({
    insertKey: (key: StKey) => apply((doc, from, to) => insertSt(doc, from, to, key)),
    insertName: (name: string) => apply((doc, from, to) => insertName(doc, from, to, name)),
    goToLine: (line: number) => {
      const view = viewRef.current;
      if (!view) return;
      const pos = view.state.doc.line(Math.max(1, Math.min(view.state.doc.lines, line))).from;
      view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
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
        lineDecoPlugin,
        liveField,
        EditorView.lineWrapping,
        EditorState.readOnly.of(readOnly),
        EditorView.theme({
          '.cm-err-line': { backgroundColor: 'var(--er-bg)', textDecoration: 'underline wavy var(--er)' },
          '.cm-warn-line': { backgroundColor: 'var(--wn-bg)' },
          '.cm-content': { padding: '8px 0' },
          '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--surface-2) 55%, transparent)' },
        }),
        EditorView.updateListener.of((u) => {
          if (u.docChanged && onChangeRef.current && !u.transactions.some((tr) => tr.annotation(externalSync))) {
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
        annotations: [externalSync.of(true), Transaction.addToHistory.of(false)],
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

  useEffect(() => {
    const names = liveTrue.toLowerCase().split(' ').filter(Boolean);
    viewRef.current?.dispatch({ effects: setLiveVars.of(new Set(names)) });
  }, [liveTrue, readOnly]);

  return <div className="st-editor-host" ref={hostRef} />;
});
