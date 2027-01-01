import React from 'react';
import { isPaletteKey, PaletteChip } from '../components/PaletteKeys';

/** 題目文字裡的 `code`、**粗體**，還有 [[NC]] 這種工具列按鈕的圖示 */
export function renderInline(text: string): React.ReactNode {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[\[\w+\]\])/g).map((p, i) => {
    if (p.startsWith('`') && p.endsWith('`') && p.length > 2) {
      return (
        <code key={i} className="inline-code">
          {p.slice(1, -1)}
        </code>
      );
    }
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
    const key = /^\[\[(\w+)\]\]$/.exec(p)?.[1];
    if (key && isPaletteKey(key)) return <PaletteChip key={i} k={key} />;
    return <React.Fragment key={i}>{p}</React.Fragment>;
  });
}

export interface ListItem {
  text: string;
  sub?: ListBlock;
}
export interface ListBlock {
  kind: 'ul' | 'ol';
  items: ListItem[];
}
export type TextBlock = { kind: 'p'; text: string } | ListBlock | { kind: 'table'; head: string[]; rows: string[][] };

const cells = (line: string) => line.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());

/** 把題目描述拆成段落、（兩層）清單與表格；原始資料是帶 -、1.、| 的純文字 */
export function parseBlocks(source: string): TextBlock[] {
  const blocks: TextBlock[] = [];
  let fresh = true;
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (!line) {
      fresh = true;
      continue;
    }
    const last = blocks[blocks.length - 1];

    if (line.startsWith('|')) {
      if (last?.kind === 'table') {
        if (!/^[|\s:-]+$/.test(line)) last.rows.push(cells(line));
      } else {
        blocks.push({ kind: 'table', head: cells(line), rows: [] });
      }
      fresh = false;
      continue;
    }

    const li = /^(?:[-*•]\s+|(\d+)[.)]\s+)(.+)$/.exec(line);
    const list = last && (last.kind === 'ul' || last.kind === 'ol') ? last : null;
    if (li) {
      const kind = li[1] ? 'ol' : 'ul';
      const item: ListItem = { text: li[2] };
      const parent = list?.items[list.items.length - 1];
      if (/^\s{2,}/.test(raw) && parent) {
        if (parent.sub) parent.sub.items.push(item);
        else parent.sub = { kind, items: [item] };
      } else if (list?.kind === kind) {
        list.items.push(item);
      } else {
        blocks.push({ kind, items: [item] });
      }
    } else if (last && !fresh && last.kind !== 'table') {
      // 原始檔的手動折行：接回上一段
      if (last.kind === 'p') {
        last.text += line;
      } else {
        const parent = last.items[last.items.length - 1];
        const target = parent.sub ? parent.sub.items[parent.sub.items.length - 1] : parent;
        target.text += line;
      }
    } else {
      blocks.push({ kind: 'p', text: line });
    }
    fresh = false;
  }
  return blocks;
}

const List: React.FC<{ block: ListBlock }> = ({ block }) => {
  const Tag = block.kind;
  return (
    <Tag>
      {block.items.map((it, i) => (
        <li key={i}>
          {renderInline(it.text)}
          {it.sub && <List block={it.sub} />}
        </li>
      ))}
    </Tag>
  );
};

export const RichText: React.FC<{ source: string }> = ({ source }) => (
  <>
    {parseBlocks(source).map((b, i) => {
      if (b.kind === 'p') return <p key={i}>{renderInline(b.text)}</p>;
      if (b.kind !== 'table') return <List key={i} block={b} />;
      return (
        <div key={i} className="rich-table">
          <table>
            <thead>
              <tr>{b.head.map((c, k) => <th key={k}>{renderInline(c)}</th>)}</tr>
            </thead>
            <tbody>
              {b.rows.map((r, k) => (
                <tr key={k}>{r.map((c, j) => <td key={j}>{renderInline(c)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    })}
  </>
);
