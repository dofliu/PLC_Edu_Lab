import type { ScenarioCheck, TestRunResult } from '../types/plc';
import { tr } from '../i18n';

export const showValue = (v: unknown): string => (typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v ?? '—'));

/** 步驟標題前面的「第 N 步：」畫面上已經有編號，不必重複 */
export const stepTitle = (title: string) => title.replace(/^第\s*\d+\s*步[：:]\s*|^Step\s*\d+[:：]\s*/i, '');

export interface CheckView {
  /** 變數名稱；安全規則則是規則的說明 */
  name: string;
  expected: unknown;
  actual: unknown;
  /** 安全規則的運算式；一般檢查為空字串 */
  rule: string;
  /** 閃爍或脈波：只要求這段時間裡出現過 */
  once: boolean;
  cycle?: number;
}

/** 拿掉引擎加在名稱上的標記（⚠、(observe)），把一筆檢查整理成好顯示的樣子 */
export function readCheck(c: ScenarioCheck): CheckView {
  const once = /\(observe\)$/.test(c.var);
  const seen = Array.isArray(c.actual) ? c.actual : null;
  return {
    name: c.var.replace(/\(observe\)$/, '').replace(/^⚠\s*/, ''),
    expected: c.expected,
    actual: once && seen ? seen[seen.length - 1] : c.actual,
    rule: c.expr ?? '',
    once,
    cycle: c.cycle,
  };
}

/** 一筆沒通過的檢查 */
export function checkText(c: ScenarioCheck): string {
  const v = readCheck(c);
  if (v.rule) return v.cycle ? tr('違反了規則「{0}」（第 {1} 次掃描）', v.name, v.cycle) : tr('違反了規則「{0}」', v.name);
  if (v.once) return tr('{0} 這段時間裡要出現過 {1}，結果一直沒有', v.name, showValue(v.expected));
  return tr('{0} 應該是 {1}，現在是 {2}', v.name, showValue(v.expected), showValue(v.actual));
}

/** 用一句話說清楚第一個卡住的地方；全部通過時回傳 null */
export function explainFailure(result: TestRunResult): string | null {
  if (result.passed) return null;
  // 少了點位時程式其實能跑，是測試沒辦法進行，說明本身已經是完整的句子
  if (result.missingPoint && result.error) return result.error;
  if (result.error) return tr('程式還不能執行：{0}', result.error);
  const step = result.steps.find((s) => !s.passed);
  const check = step?.checks.find((c) => !c.pass);
  if (!step) {
    const issue = result.issues?.find((i) => i.severity === 'error');
    return issue ? tr('程式還不能執行：{0}', issue.zh_msg || issue.msg) : tr('測試沒有完成，請再執行一次。');
  }
  return check ? tr('第一個卡住的情境是「{0}」：{1}。', step.step, checkText(check)) : tr('第一個卡住的情境是「{0}」。', step.step);
}
