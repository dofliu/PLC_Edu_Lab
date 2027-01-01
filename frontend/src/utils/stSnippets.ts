import { freeName } from './ladderEdit';

/** ST 快捷列：按一下要在哪裡插入什麼、游標停在哪 */
export type StKey =
  | 'IF' | 'ELSIF' | 'ELSE' | 'CASE' | 'FOR'
  | ':=' | 'AND' | 'OR' | 'NOT' | '( )'
  | 'TON' | 'TOF' | 'TP' | 'CTU' | 'CTD' | 'R_TRIG' | 'F_TRIG'
  | 'TRUE' | 'FALSE' | 'T#';

export interface StEdit {
  changes: { from: number; to: number; insert: string }[];
  /** 插入之後的游標位置 */
  caret: number;
}

/** ‸ 是插入後游標要停的地方；{n} 換成新宣告的名稱 */
const BLOCKS: Partial<Record<StKey, { text: string; declare?: [prefix: string, type: string]; outdent?: boolean }>> = {
  IF: { text: 'IF ‸ THEN\n  \nEND_IF;' },
  ELSIF: { text: 'ELSIF ‸ THEN\n  ', outdent: true },
  ELSE: { text: 'ELSE\n  ‸', outdent: true },
  CASE: { text: 'CASE ‸ OF\n  0:\n    \n  1:\n    \nEND_CASE;' },
  FOR: { text: 'FOR {n} := 0 TO ‸ DO\n  \nEND_FOR;', declare: ['i', 'INT'] },
  TON: { text: '{n}(IN := ‸, PT := T#2s);', declare: ['t', 'TON'] },
  TOF: { text: '{n}(IN := ‸, PT := T#2s);', declare: ['t', 'TOF'] },
  TP: { text: '{n}(IN := ‸, PT := T#2s);', declare: ['t', 'TP'] },
  CTU: { text: '{n}(CU := ‸, R := FALSE, PV := 3);', declare: ['c', 'CTU'] },
  CTD: { text: '{n}(CD := ‸, LD := FALSE, PV := 3);', declare: ['c', 'CTD'] },
  R_TRIG: { text: '{n}(CLK := ‸);', declare: ['r', 'R_TRIG'] },
  F_TRIG: { text: '{n}(CLK := ‸);', declare: ['f', 'F_TRIG'] },
};

interface Line {
  from: number;
  to: number;
  text: string;
}

const linesOf = (doc: string): Line[] => {
  let at = 0;
  return doc.split('\n').map((text) => {
    const line = { from: at, to: at + text.length, text };
    at = line.to + 1;
    return line;
  });
};
const lastIndex = (lines: Line[], re: RegExp): number => lines.reduce((hit, l, i) => (re.test(l.text) ? i : hit), -1);
const indentOf = (text: string) => /^[ \t]*/.exec(text)![0];

/** 宣告放進最後一個 VAR 區塊；沒有就在最後一個 END_VAR 後面開一個 */
function declaration(lines: Line[], name: string, type: string): { from: number; to: number; insert: string } {
  const decl = `  ${name} : ${type};`;
  const open = lastIndex(lines, /^\s*VAR\s*(?:\(\*.*|\/\/.*)?$/i);
  const close = open < 0 ? -1 : lines.findIndex((l, i) => i > open && /^\s*END_VAR\b/i.test(l.text));
  if (close >= 0) return { from: lines[close].from, to: lines[close].from, insert: `${decl}\n` };
  const after = lines[Math.max(0, lastIndex(lines, /^\s*END_VAR\b/i))];
  return { from: after.to, to: after.to, insert: `\nVAR\n${decl}\nEND_VAR` };
}

/** 程式本體：最後一個 END_VAR 之後、END_PROGRAM 之前 */
function bodyOf(lines: Line[]): { first: number; last: number } {
  const head = Math.max(lastIndex(lines, /^\s*END_VAR\b/i), lastIndex(lines, /^\s*PROGRAM\b/i));
  const end = lastIndex(lines, /^\s*END_PROGRAM\b/i);
  return { first: head + 1, last: (end < 0 ? lines.length : end) - 1 };
}

const words = (doc: string) => doc.match(/[A-Za-z_]\w*/g) ?? [];

const OPERATORS = new Set([':=', 'AND', 'OR', 'NOT']);

/** 在游標處放一個詞，前後缺空白就補；選到的字會被換掉。運算子後面還要接東西，一定留一格 */
function putWord(doc: string, from: number, to: number, word: string): StEdit {
  const before = from > 0 ? doc[from - 1] : '\n';
  const after = doc[to] ?? '\n';
  const lead = /[\s(.#]/.test(before) ? '' : ' ';
  const closed = /[);,.]/.test(after) && !OPERATORS.has(word);
  const tail = after === ' ' || closed ? '' : ' ';
  const insert = `${lead}${word}${tail}`;
  return { changes: [{ from, to, insert }], caret: from + insert.length };
}

/**
 * 游標不在程式本體時（還沒點過編輯器，或停在宣告區），整段的寫法會放到本體的最後面，
 * 不會把 PROGRAM 或宣告弄壞。
 */
export function insertSt(doc: string, from: number, to: number, key: StKey): StEdit {
  const lines = linesOf(doc);
  const block = BLOCKS[key];
  const body = bodyOf(lines);
  const at = lines.findIndex((l) => from <= l.to);
  const inBody = at >= body.first && at <= body.last;

  if (!block) {
    const pos = at > 0 && at <= body.last ? [from, to] : [lines[Math.max(body.last, 0)].to, lines[Math.max(body.last, 0)].to];
    if (key === '( )') {
      const picked = doc.slice(pos[0], pos[1]);
      return { changes: [{ from: pos[0], to: pos[1], insert: `(${picked})` }], caret: pos[0] + 1 + picked.length };
    }
    return putWord(doc, pos[0], pos[1], key === 'T#' ? 'T#1s' : key);
  }

  const changes: StEdit['changes'] = [];
  let text = block.text;
  if (block.declare) {
    const [prefix, type] = block.declare;
    // 迴圈的 i 可以重複用；計時器和計數器每次都要一個新的
    const reuse = key === 'FOR' && new RegExp(`\\b${prefix}\\s*:\\s*INT\\b`, 'i').test(doc);
    const name = reuse ? prefix : key === 'FOR' && !words(doc).some((w) => w.toLowerCase() === prefix) ? prefix : freeName(words(doc), prefix);
    if (!reuse) changes.push(declaration(lines, name, type));
    text = text.replace('{n}', name);
  }

  // 本體是空的（END_VAR 下一行就是 END_PROGRAM）時，接在標頭的後面
  const line = lines[inBody ? at : Math.max(body.last, body.first - 1, 0)];
  const blank = inBody || body.last >= body.first ? line.text.trim() === '' : false;
  const own = indentOf(line.text);
  const indent = block.outdent ? own.slice(0, Math.max(0, own.length - 2)) : own;
  const laid = text.split('\n').map((t) => indent + t).join('\n');
  const insert = blank ? laid : `\n${laid}`;
  const spot = blank ? { from: line.from, to: line.to } : { from: line.to, to: line.to };
  const caretIn = insert.indexOf('‸');
  const shift = changes.length && changes[0].from <= spot.from ? changes[0].insert.length : 0;
  const put = { ...spot, insert: insert.replace('‸', '') };
  // 新開的 VAR 區塊和空的本體在同一個位置，合成一次插入，順序才不會反過來
  if (changes[0]?.from === put.from) changes[0] = { ...put, insert: changes[0].insert + put.insert };
  else changes.push(put);
  return { changes, caret: spot.from + shift + caretIn };
}

/** 從點位清單選一個名稱，放到游標的位置 */
export function insertName(doc: string, from: number, to: number, name: string): StEdit {
  const lines = linesOf(doc);
  const body = bodyOf(lines);
  const at = lines.findIndex((l) => from <= l.to);
  const end = lines[Math.max(body.last, 0)].to;
  return at > 0 && at <= body.last ? putWord(doc, from, to, name) : putWord(doc, end, end, name);
}
