/**
 * 中英文雙語的把關：
 * 介面上每一句中文都要包在 tr() 裡、都要有英文；題庫的英文版只換文字，題目本身不能變；
 * 操作盒與實習台靠點位說明決定畫什麼，兩種語言要畫出一樣的東西。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { collectKeys } from '../../scripts/i18n-keys.mjs';
import { inSource, tr, useLang } from '../i18n';
import en from '../i18n/en.json';
import { isPaletteKey } from '../components/PaletteKeys';
import { describeDevice } from '../utils/ioDevice';
import { describeControl } from '../utils/ioStation';
import { stepTitle } from '../utils/testText';

const CJK = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/;
const at = (p) => fileURLToPath(new URL(`../../public/exercises/${p}`, import.meta.url));
const read = (p) => JSON.parse(readFileSync(at(p), 'utf8'));
const slots = (s) => [...s.matchAll(/\{\d+\}/g)].map((m) => m[0]).sort();
const code = (s) => [...s.matchAll(/`([^`]*)`/g)].map((m) => m[1]).filter((x) => !CJK.test(x)).sort();
const { keys, problems } = collectKeys();
/** 題庫裡給人看的欄位；其他欄位兩種語言要完全相同 */
const TEXT_KEYS = ['title', 'description', 'comment', 'name', 'concept', 'instruction_ld', 'instruction_st', 'tags', 'tier_label', '_comment'];
const CODE_KEYS = ['reference_st', 'starter_st'];

describe('介面文字', () => {
  it('每一句中文都包在 tr() 裡，參數數量也對', () => {
    expect(problems).toEqual([]);
  });

  it('樣式裡用 content 寫的中文，都有 :lang(en) 的英文', () => {
    const dir = fileURLToPath(new URL('../styles/', import.meta.url));
    const css = readdirSync(dir).map((f) => readFileSync(dir + f, 'utf8')).join('\n').replace(/\/\*.*?\*\//gs, '');
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
    const chinese = rules.filter(([, body]) => CJK.test(body.match(/content:([^;]*)/)?.[1] ?? '')).map(([sel]) => sel);
    expect(chinese.length).toBeGreaterThan(0);
    expect(chinese.filter((sel) => !rules.some(([s, body]) => s === `:lang(en) ${sel}` && /content:/.test(body)))).toEqual([]);
  });

  it('每一句都有英文', () => {
    expect([...keys.keys()].filter((k) => !(k in en))).toEqual([]);
  });

  it('字典裡沒有用不到的句子', () => {
    expect(Object.keys(en).filter((k) => !keys.has(k))).toEqual([]);
  });

  it('英文裡沒有中文字和全形標點，{0} 與程式碼片段都保留', () => {
    const bad = [];
    for (const [zh, text] of Object.entries(en)) {
      if (CJK.test(text)) bad.push(`還有中文：${text}`);
      if (String(slots(zh)) !== String(slots(text))) bad.push(`{n} 對不上：${zh} → ${text}`);
      if (String(code(zh)) !== String(code(text))) bad.push(`程式碼片段對不上：${zh} → ${text}`);
      if (zh.trim() && !text.trim()) bad.push(`空的：${zh}`);
    }
    expect(bad).toEqual([]);
  });

  it('tr() 會填入參數；英文模式下 inSource 仍然拿到中文原文', async () => {
    expect(tr('第 {0} 步：{1}', 2, 'x')).toBe('第 2 步：x');
    await useLang('en');
    const zh = [...keys.keys()].find((k) => en[k] && en[k] !== k);
    if (zh) {
      expect(tr(zh)).toBe(en[zh]);
      expect(inSource(() => tr(zh))).toBe(zh);
    }
    await useLang('zh');
    expect(stepTitle('第 3 步：加上互鎖')).toBe('加上互鎖');
    expect(stepTitle('Step 3: Add the interlock')).toBe('Add the interlock');
  });
});

describe('題庫的英文版', () => {
  const catalog = read('catalog.json');
  const english = read('en/catalog.json');

  it('題目一樣多，題號、題組、難度都相同', () => {
    const shape = (list) => list.map((x) => [x.exercise_id, x.file, x.tier, x.difficulty, x.default_mode, x.guided_count]);
    expect(shape(english)).toEqual(shape(catalog));
    expect(english.filter((x) => CJK.test(JSON.stringify(x))).map((x) => x.exercise_id)).toEqual([]);
  });

  it.each(catalog.map((x) => [x.exercise_id, x.file]))('%s 只換了文字', (_id, file) => {
    const [zh, eng] = [read(file), read(`en/${file}`)];
    expect(CJK.test(JSON.stringify(eng)), '英文版還有中文').toBe(false);
    // 把給人看的文字拿掉之後，兩份要一模一樣：點位、測試情境的輸入與預期、步驟數量、程式碼（註解除外）
    const bare = (v, key = '') => {
      if (TEXT_KEYS.includes(key)) return Array.isArray(v) ? v.length : '…';
      if (typeof v === 'string') return CODE_KEYS.includes(key) ? v.replace(/\(\*.*?\*\)/gs, '').replace(/\s+/g, ' ') : v;
      if (Array.isArray(v)) return v.map((x) => bare(x, key));
      return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, bare(x, k)])) : v;
    };
    expect(bare(eng)).toEqual(bare(zh));
    for (const s of eng.guided_steps) expect(s.title).toMatch(/^Step \d+: \S/);
  });

  it.each(catalog.map((x) => [x.exercise_id, x.file]))('%s 的按鈕、開關與設備在兩種語言畫得一樣', (_id, file) => {
    const [zh, eng] = [read(file), read(`en/${file}`)];
    const differ = [];
    zh.variables.forEach((v, i) => {
      const w = eng.variables[i];
      const [a, b] = [describeControl(v.name, v.comment), describeControl(w.name, w.comment)];
      if (a.kind !== b.kind || a.tone !== b.tone) differ.push(`${v.name}：「${v.comment}」是 ${a.kind}/${a.tone}，"${w.comment}" 卻是 ${b.kind}/${b.tone}`);
      const [c, d] = [describeDevice(v.name, v.type, v.comment), describeDevice(w.name, w.type, w.comment)];
      if (c.kind !== d.kind || c.color !== d.color || c.dir !== d.dir) differ.push(`${v.name}：「${v.comment}」是 ${c.kind} ${c.color}，"${w.comment}" 卻是 ${d.kind} ${d.color}`);
    });
    expect(differ).toEqual([]);
  });
});

describe('步驟說明裡的按鈕圖示', () => {
  it('[[NC]] 這種寫法都對得到工具列上的按鈕，也沒有留下舊按鈕的文字', () => {
    const bad = [];
    let found = 0;
    for (const sub of ['', 'en/']) {
      for (const { file } of read('catalog.json')) {
        for (const s of read(sub + file).guided_steps ?? []) {
          for (const t of [s.instruction_ld, s.instruction_st]) {
            for (const [whole, key] of t.matchAll(/\[\[(.*?)\]\]/g)) {
              found += 1;
              if (!isPaletteKey(key)) bad.push(`${sub}${file}: ${whole}`);
            }
            if (/「＋|工具列|"\+ |toolbar/.test(t)) bad.push(`${sub}${file}: ${t}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
    expect(found).toBeGreaterThan(60);
  });
});
