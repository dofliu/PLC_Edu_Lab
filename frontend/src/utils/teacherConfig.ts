import type { TeacherConfig, Tier } from '../types/plc';
import { tr } from '../i18n';

const TIER_KEYS: Tier[] = [
  'element',
  'warmup',
  'basic',
  'debug',
  'intermediate',
  'advanced',
];

export const DEFAULT_TEACHER_CONFIG: TeacherConfig = {
  enabledTiers: { element: true, warmup: true, basic: true, debug: true, intermediate: true, advanced: true },
  disabledIds: [],
  allowRefPreview: true,
  hideReferenceBtn: false,
  allowModeSwitch: true,
  lockedMode: null,
  pin: '',
  courseName: '',
  assignmentNote: '',
  dueDate: '',
};

/** 作答規則寫成老師看得懂的短句，放在課堂連結列與範本清單 */
export function describeRules(cfg: Pick<TeacherConfig, 'lockedMode' | 'hideReferenceBtn' | 'allowRefPreview'>): string[] {
  return [
    cfg.lockedMode === 'LD' ? tr('只用階梯圖') : cfg.lockedMode === 'ST' ? tr('只用 ST') : tr('階梯圖或 ST'),
    ...(cfg.hideReferenceBtn && !cfg.allowRefPreview
      ? [tr('不給參考解')]
      : [cfg.hideReferenceBtn ? tr('不能載入參考解') : tr('可載入參考解'), cfg.allowRefPreview ? tr('可看示範') : tr('不能看示範')]),
  ];
}

export function encodeTeacherConfig(cfg: TeacherConfig): string {
  const safe: Record<string, unknown> = {
    v: 3,
    t: TIER_KEYS.filter((k) => cfg.enabledTiers[k]),
    d: cfg.disabledIds,
    rp: cfg.allowRefPreview ? 1 : 0,
    hr: cfg.hideReferenceBtn ? 1 : 0,
    ms: cfg.allowModeSwitch ? 1 : 0,
    lm: cfg.lockedMode || '',
  };
  if (cfg.courseName?.trim()) safe.cn = cfg.courseName.trim().slice(0, 80);
  if (cfg.assignmentNote?.trim()) safe.an = cfg.assignmentNote.trim().slice(0, 160);
  if (cfg.dueDate?.trim()) safe.dd = cfg.dueDate.trim().slice(0, 20);
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(safe))));
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeTeacherConfig(raw: string): TeacherConfig | null {
  try {
    const padded = raw.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((raw.length + 3) % 4);
    const obj = JSON.parse(decodeURIComponent(escape(atob(padded))));
    if (!obj || typeof obj !== 'object') return null;
    const enabled = new Set<string>(Array.isArray(obj.t) ? obj.t : TIER_KEYS);
    return {
      enabledTiers: {
        // 舊連結還沒有「元件練習」這一組，跟著入門暖身一起開或關
        element: enabled.has(obj.v >= 2 ? 'element' : 'warmup'),
        warmup: enabled.has('warmup'),
        basic: enabled.has('basic'),
        // 同樣的道理：第 3 版才有「除錯練習」，舊連結跟著基礎核心
        debug: enabled.has(obj.v >= 3 ? 'debug' : 'basic'),
        intermediate: enabled.has('intermediate'),
        advanced: enabled.has('advanced'),
      },
      disabledIds: Array.isArray(obj.d) ? obj.d.filter((x: unknown) => typeof x === 'string') : [],
      allowRefPreview: obj.rp !== 0,
      hideReferenceBtn: obj.hr === 1,
      allowModeSwitch: obj.ms !== 0,
      lockedMode: obj.lm === 'LD' || obj.lm === 'ST' ? obj.lm : null,
      pin: '',
      courseName: typeof obj.cn === 'string' ? obj.cn.trim().slice(0, 80) : '',
      assignmentNote: typeof obj.an === 'string' ? obj.an.trim().slice(0, 160) : '',
      dueDate: typeof obj.dd === 'string' ? obj.dd.trim().slice(0, 20) : '',
    };
  } catch {
    return null;
  }
}

/** note 是括號裡那一段（還剩幾天），老師設定頁只顯示這一段 */
export function getDueDateBadge(dueDate?: string): { text: string; note: string; tone: 'ok' | 'wn' | 'er' } | null {
  if (!dueDate?.trim()) return null;
  const m = dueDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { text: tr('截止 {0}', dueDate.trim()), note: '', tone: 'wn' };
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const diffDays = Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  const note = diffDays < 0 ? tr('已逾時') : diffDays === 0 ? tr('今日截止') : tr('剩 {0} 天', diffDays);
  return { text: tr('截止 {0}（{1}）', dueDate, note), note, tone: diffDays <= 0 ? 'er' : diffDays <= 3 ? 'wn' : 'ok' };
}
