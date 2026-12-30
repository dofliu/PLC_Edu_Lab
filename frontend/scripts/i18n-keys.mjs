// 找出原始碼裡所有 tr('…') 的句子。__tests__/i18n.test.ts 用它確認每一句都有英文；
// 直接執行會列出還沒翻譯的句子：node scripts/i18n-keys.mjs
import ts from 'typescript';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
// 中文字，加上全形標點：只有「，」「：」的字串在英文畫面上也不該出現
export const HAN = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/;
// 這些地方的中文是拿來比對資料的，不是給人看的
const NOT_SHOWN = [/__tests__/, /^i18n\//, /\.d\.ts$/, /^worker\/plcWorker\.ts$/];

function sources() {
  const out = [];
  (function walk(d) {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(f)) out.push(p);
    }
  })(SRC);
  return out.filter((p) => !NOT_SHOWN.some((re) => re.test(relative(SRC, p).replace(/\\/g, '/'))));
}

/** 節點自己的文字；樣板字串只看固定的部分，不看 ${} 裡面 */
const ownText = (n) =>
  ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isJsxText(n) ? n.text : ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map((s) => s.literal.text).join('') : '';
const isTr = (n) => ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'tr';
const MATCHERS = new Set(['includes', 'startsWith', 'endsWith', 'indexOf', 'test', 'match', 'split', 'replace', 'findIdx']);

/** 夾在行內元素中間、前後直接相連的片段：英文要自己留空白 */
function glueOf(call) {
  const holder = call.parent;
  if (!ts.isJsxExpression(holder) || !(ts.isJsxElement(holder.parent) || ts.isJsxFragment(holder.parent))) return '';
  const kids = holder.parent.children;
  const at = kids.indexOf(holder);
  const solid = (n) => n && !(ts.isJsxText(n) && /^\s*$/.test(n.text) && /\n/.test(n.text));
  const touching = (n) => solid(n) && !(ts.isJsxText(n) && /^\s|\s$/.test(n.text));
  return (touching(kids[at - 1]) ? 'L' : '') + (touching(kids[at + 1]) ? 'R' : '');
}

/** 回傳 { keys: Map<句子, {files, glue, slots}>, problems: string[] } */
export function collectKeys() {
  const keys = new Map();
  const problems = [];
  for (const file of sources()) {
    const rel = relative(SRC, file).replace(/\\/g, '/');
    const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const where = (n) => `${rel}:${src.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
    (function visit(node) {
      if (isTr(node)) {
        const first = node.arguments[0];
        if (!first || !(ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))) problems.push(`${where(node)} tr() 的第一個參數要是固定的字串`);
        else {
          const slots = new Set([...first.text.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1])));
          if (slots.size !== node.arguments.length - 1) problems.push(`${where(node)} 句子裡的 {n} 和參數數量對不上：${first.text}`);
          const seen = keys.get(first.text) ?? { files: [], glue: '' };
          if (!seen.files.includes(rel)) seen.files.push(rel);
          seen.glue = [...new Set(seen.glue + glueOf(node))].join('');
          keys.set(first.text, seen);
        }
      } else if (HAN.test(ownText(node))) {
        const p = node.parent;
        const shown =
          !(isTr(p) && p.arguments[0] === node) &&
          !(ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === 'until') && // 過關劇本用中文原文比對機台狀態
          !(ts.isCallExpression(p) && ts.isPropertyAccessExpression(p.expression) && MATCHERS.has(p.expression.name.text)) &&
          !(ts.isArrayLiteralExpression(p) && ts.isCallExpression(p.parent) && MATCHERS.has(p.parent.expression.getText())) &&
          !ts.isLiteralTypeNode(p);
        if (shown) problems.push(`${where(node)} 這句中文沒有包在 tr() 裡：${node.getText().slice(0, 60)}`);
      }
      ts.forEachChild(node, visit);
    })(src);
  }
  return { keys, problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { keys, problems } = collectKeys();
  const en = JSON.parse(readFileSync(join(SRC, 'i18n', 'en.json'), 'utf8'));
  const missing = [...keys.keys()].filter((k) => !(k in en));
  if (process.argv.includes('--dump')) console.log(JSON.stringify([...keys].map(([zh, v]) => ({ zh, ...v })), null, 1));
  else {
    console.log(`${keys.size} 句，${missing.length} 句還沒有英文`);
    missing.slice(0, 40).forEach((k) => console.log('  ', JSON.stringify(k)));
    problems.forEach((p) => console.log('!', p));
  }
}
