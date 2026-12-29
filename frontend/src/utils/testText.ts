import type { TestRunResult } from '../types/plc';

const show = (v: unknown): string => (typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v ?? '—'));

/** 用一句話說清楚第一個卡住的地方；全部通過時回傳 null */
export function explainFailure(result: TestRunResult): string | null {
  if (result.passed) return null;
  if (result.error) return `程式還不能執行：${result.error}`;
  const step = result.steps.find((s) => !s.passed);
  const check = step?.checks.find((c) => !c.pass);
  if (!step) {
    const issue = result.issues?.find((i) => i.severity === 'error');
    return issue ? `程式還不能執行：${issue.zh_msg || issue.msg}` : '測試沒有完成，請再執行一次。';
  }
  if (!check) return `第一個卡住的情境是「${step.step}」。`;
  if (check.expr) return `第一個卡住的情境是「${step.step}」：違反了規則「${check.var}」。`;
  return `第一個卡住的情境是「${step.step}」：${check.var} 應該是 ${show(check.expected)}，現在是 ${show(check.actual)}。`;
}
