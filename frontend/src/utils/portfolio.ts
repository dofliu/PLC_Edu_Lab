import type {
  ExerciseCatalogItem,
  ExerciseDraft,
  ExerciseHistorySummary,
  ImportedExerciseSubmission,
  ImportedStudentRecord,
  LdIr,
  PortfolioExerciseRecord,
  RosterStudent,
  StudentPortfolioExport,
  StudentProfile,
  Tier,
} from '../types/plc';
import { isEnglish, tr } from '../i18n';

/**
 * UTF-8 Byte Order Mark ensures Microsoft Excel opens Traditional Chinese CSVs without mojibake.
 */
export const UTF8_BOM = '\uFEFF';

const TIER_LABELS: Record<Tier, string> = {
  element: tr('元件練習'),
  warmup: tr('入門暖身'),
  basic: tr('基礎核心'),
  debug: tr('除錯練習'),
  intermediate: tr('進階控制'),
  advanced: tr('實戰挑戰'),
};

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escapes CSV fields and neutralizes formula-injection prefixes (=, +, -, @, tab, CR).
 */
export function escapeCsvCell(raw: unknown): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function sanitizeFileSlug(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 48);
  return cleaned || fallback;
}

export function formatReportTimestamp(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

export function buildPortfolioFilename(
  profile: StudentProfile,
  ext: 'plcedu-portfolio.json' | 'csv' | 'html'
): string {
  const parts = [profile.studentId.trim(), profile.name.trim()].filter(Boolean);
  const slug = sanitizeFileSlug(parts.join('_'), 'student');
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  if (ext === 'plcedu-portfolio.json') return `${slug}-${stamp}.plcedu-portfolio.json`;
  return `${slug}-plc-report-${stamp}.${ext}`;
}

export interface BuildPortfolioInput {
  profile: StudentProfile;
  catalog: ExerciseCatalogItem[];
  drafts: Record<string, ExerciseDraft>;
  historyMap: Record<string, ExerciseHistorySummary>;
  unlockedMap: Record<string, boolean>;
  exportedAt?: string;
}

export function buildStudentPortfolio(input: BuildPortfolioInput): StudentPortfolioExport {
  const { profile, catalog, drafts, historyMap, unlockedMap } = input;
  const exportedAt = input.exportedAt || new Date().toISOString();
  const catalogById = new Map<string, ExerciseCatalogItem>();
  for (const item of catalog) {
    catalogById.set(item.exercise_id, item);
  }

  const orderedIds: string[] = [];
  const seen = new Set<string>();
  const pushUnique = (id: string) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    orderedIds.push(id);
  };

  for (const item of catalog) pushUnique(item.exercise_id);
  for (const id of Object.keys(historyMap)) pushUnique(id);
  for (const id of Object.keys(unlockedMap)) pushUnique(id);
  for (const id of Object.keys(drafts)) {
    if (id !== 'SANDBOX') pushUnique(id);
  }

  const exercises: PortfolioExerciseRecord[] = [];
  let passedCount = 0;
  let attemptedCount = 0;
  let totalAttempts = 0;

  for (const id of orderedIds) {
    const hist = historyMap[id];
    const draft = drafts[id];
    const unlocked = Boolean(unlockedMap[id]);
    const passed = Boolean(unlocked || hist?.everPassed);
    if (!hist && !draft && !unlocked) continue;

    const meta = catalogById.get(id);
    if (passed) passedCount += 1;
    if (hist && hist.attempts > 0) {
      attemptedCount += 1;
      totalAttempts += hist.attempts;
    } else if (draft || passed) {
      attemptedCount += 1;
    }

    exercises.push({
      exercise_id: id,
      title: meta?.title,
      tier: meta?.tier,
      passed,
      attempts: hist?.attempts ?? (passed ? 1 : 0),
      passedCount: hist?.passedCount ?? (passed ? 1 : 0),
      bestStepsPassed: hist?.bestStepsPassed ?? 0,
      bestStepsTotal: hist?.bestStepsTotal ?? 0,
      bestCoveragePercent: hist?.bestCoveragePercent ?? null,
      lastAttemptAt: hist?.lastAttemptAt || draft?.updatedAt || '',
      lastMode: hist?.lastMode || draft?.authorMode || meta?.default_mode || 'LD',
      authorMode: draft?.authorMode || hist?.lastMode || meta?.default_mode || 'LD',
      st_code: draft?.stCode || '',
      ld_ir: draft?.ldIr || null,
      guided_passed: draft?.stepPassed ? { ...draft.stepPassed } : {},
      updatedAt: draft?.updatedAt || hist?.lastAttemptAt || exportedAt,
      recent: hist?.recent ? hist.recent.slice(0, 10) : [],
    });
  }

  const totalCatalog = catalog.length || orderedIds.length;
  const catalogPassed = catalog.length
    ? catalog.filter((it) => Boolean(unlockedMap[it.exercise_id] || historyMap[it.exercise_id]?.everPassed)).length
    : passedCount;
  const completionPercent = totalCatalog > 0 ? Math.round((catalogPassed / totalCatalog) * 100) : 0;
  const hasIdentity = Boolean(profile.studentId.trim() || profile.name.trim() || profile.className.trim());

  return {
    format: 'plcedu-portfolio',
    version: 1,
    exported_at: exportedAt,
    student_profile: hasIdentity
      ? {
          studentId: profile.studentId.trim(),
          name: profile.name.trim(),
          className: profile.className.trim(),
        }
      : null,
    summary: {
      totalCatalog,
      passedCount: catalogPassed,
      attemptedCount,
      totalAttempts,
      completionPercent,
    },
    exercises,
  };
}

export function buildStudentCsv(
  portfolio: StudentPortfolioExport,
  catalog: ExerciseCatalogItem[]
): string {
  const recMap = new Map<string, PortfolioExerciseRecord>();
  for (const r of portfolio.exercises) recMap.set(r.exercise_id, r);

  const header = [
    tr('學號'),
    tr('姓名'),
    tr('班級'),
    tr('題號'),
    tr('題目名稱'),
    tr('難度分區'),
    tr('狀態'),
    tr('測試次數'),
    tr('通過次數'),
    tr('最佳步驟'),
    tr('覆蓋率(%)'),
    tr('作答模式'),
    tr('最後更新時間'),
  ];

  const rows: string[] = [header.map(escapeCsvCell).join(',')];
  const sid = portfolio.student_profile?.studentId || '';
  const sname = portfolio.student_profile?.name || '';
  const cls = portfolio.student_profile?.className || '';

  const allItems: { id: string; title: string; tierLabel: string }[] = catalog.map((it) => ({
    id: it.exercise_id,
    title: it.title,
    tierLabel: it.tier_label || TIER_LABELS[it.tier],
  }));
  const inCatalog = new Set(catalog.map((it) => it.exercise_id));
  for (const r of portfolio.exercises) {
    if (!inCatalog.has(r.exercise_id)) {
      allItems.push({
        id: r.exercise_id,
        title: r.title || r.exercise_id,
        tierLabel: r.tier ? TIER_LABELS[r.tier] : tr('其他'),
      });
    }
  }

  for (const item of allItems) {
    const r = recMap.get(item.id);
    const status = r ? (r.passed ? tr('已通過') : tr('進行中')) : tr('未開始');
    const bestSteps = r && r.bestStepsTotal > 0 ? `${r.bestStepsPassed}/${r.bestStepsTotal}` : '';
    const cov = r && r.bestCoveragePercent !== null ? String(r.bestCoveragePercent) : '';
    rows.push(
      [
        sid,
        sname,
        cls,
        item.id,
        item.title,
        item.tierLabel,
        status,
        r ? r.attempts : 0,
        r ? r.passedCount : 0,
        bestSteps,
        cov,
        r ? r.authorMode : '',
        r?.lastAttemptAt ? formatReportTimestamp(r.lastAttemptAt) : '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return UTF8_BOM + rows.join('\r\n');
}

export function buildPrintablePortfolioHtml(
  portfolio: StudentPortfolioExport,
  catalog: ExerciseCatalogItem[]
): string {
  const catalogById = new Map<string, ExerciseCatalogItem>();
  for (const it of catalog) catalogById.set(it.exercise_id, it);

  const studentLabel = portfolio.student_profile
    ? [portfolio.student_profile.studentId, portfolio.student_profile.name].filter(Boolean).join(' ') || tr('未具名學生')
    : tr('未填寫學生身分');
  const classLabel = portfolio.student_profile?.className || tr('未填班級');
  const exportedLabel = formatReportTimestamp(portfolio.exported_at);
  const { totalCatalog, passedCount, attemptedCount, totalAttempts, completionPercent } = portfolio.summary;
  const pct = Math.max(0, Math.min(100, completionPercent));

  const rowsHtml =
    portfolio.exercises.length === 0
      ? `<tr><td colspan="7" class="empty">${tr('目前尚無練習或測試紀錄。請在 PLC Edu Lab 完成測試後再匯出報告。')}</td></tr>`
      : portfolio.exercises
          .map((rec) => {
            const meta = catalogById.get(rec.exercise_id);
            const title = meta?.title || rec.title || rec.exercise_id;
            const tierLabel = meta?.tier_label || (rec.tier ? TIER_LABELS[rec.tier] : '—');
            const badge = rec.passed
              ? `<span class="badge ok">${tr('已通過')}</span>`
              : `<span class="badge wn">${tr('進行中')}</span>`;
            const bestSteps =
              rec.bestStepsTotal > 0 ? `${rec.bestStepsPassed}/${rec.bestStepsTotal}` : '—';
            const cov = rec.bestCoveragePercent !== null ? `${rec.bestCoveragePercent}%` : '—';
            return `<tr>
              <td class="mono bold">${escapeHtml(rec.exercise_id)}</td>
              <td>${escapeHtml(title)}<div class="sub">${escapeHtml(tierLabel)}</div></td>
              <td>${badge}</td>
              <td class="mono center">${rec.attempts}</td>
              <td class="mono center">${escapeHtml(bestSteps)}</td>
              <td class="mono center">${escapeHtml(cov)}</td>
              <td class="mono center">${escapeHtml(rec.authorMode)} · ${escapeHtml(formatReportTimestamp(rec.lastAttemptAt))}</td>
            </tr>`;
          })
          .join('\n');

  const codeSnippets = portfolio.exercises
    .filter((rec) => rec.st_code.trim().length > 0)
    .map((rec) => {
      const meta = catalogById.get(rec.exercise_id);
      const title = meta?.title || rec.title || '';
      const statusText = rec.passed ? tr('已通過') : tr('草稿');
      return `<section class="code-card">
        <div class="code-head">
          <span class="mono bold">${escapeHtml(rec.exercise_id)}</span>
          <span>${escapeHtml(title)}</span>
          <span class="badge ${rec.passed ? 'ok' : 'wn'}">${statusText} · ${escapeHtml(rec.authorMode)}</span>
        </div>
        <pre>${escapeHtml(rec.st_code)}</pre>
      </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="${isEnglish() ? 'en' : 'zh-Hant'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(tr('PLC Edu Lab 學習歷程摘要 — {0}', studentLabel))}</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      font-family: system-ui, -apple-system, "Segoe UI", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif;
      background: #f1f4f9;
      color: #141d2b;
      line-height: 1.5;
    }
    .sheet {
      max-width: 920px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #d5dce6;
      border-radius: 12px;
      padding: 28px 32px;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
    }
    .top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      border-bottom: 2px solid #1f4fd1;
      padding-bottom: 14px;
      margin-bottom: 18px;
      flex-wrap: wrap;
    }
    h1 { margin: 0; font-size: 20px; color: #141d2b; }
    .meta { font-size: 13px; color: #475569; margin-top: 4px; }
    .print-btn {
      border: 1px solid #1f4fd1;
      background: #1f4fd1;
      color: #fff;
      border-radius: 8px;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
      margin-bottom: 14px;
    }
    .kpi {
      border: 1px solid #d5dce6;
      background: #f8fafc;
      border-radius: 8px;
      padding: 10px 12px;
      text-align: center;
    }
    .kpi strong {
      display: block;
      font-size: 22px;
      font-family: ui-monospace, Menlo, Consolas, monospace;
      color: #1f4fd1;
    }
    .kpi.ok strong { color: #15803d; }
    .kpi span { font-size: 12px; color: #526074; }
    .bar-track {
      height: 10px;
      background: #e2e8f0;
      border-radius: 999px;
      overflow: hidden;
      margin-bottom: 20px;
    }
    .bar-fill {
      height: 100%;
      width: ${pct}%;
      background: linear-gradient(90deg, #1f4fd1, #16a34a);
    }
    h2 {
      font-size: 15px;
      margin: 20px 0 10px;
      color: #141d2b;
    }
    .table-wrap {
      width: 100%;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      border-radius: 6px;
    }
    table {
      width: 100%;
      min-width: 620px;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    th, td {
      border: 1px solid #d5dce6;
      padding: 8px 10px;
      text-align: left;
      vertical-align: top;
    }
    th { background: #edf1f7; font-weight: 700; color: #1e293b; white-space: nowrap; }
    .mono { font-family: ui-monospace, Menlo, Consolas, monospace; white-space: nowrap; }
    .bold { font-weight: 700; }
    .center { text-align: center; }
    .sub { font-size: 11px; color: #64748b; }
    .empty { text-align: center; color: #64748b; padding: 20px; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
    .badge.ok { background: #e6f6ec; color: #15803d; }
    .badge.wn { background: #fef3dc; color: #92400e; }
    .code-card {
      border: 1px solid #d5dce6;
      border-radius: 8px;
      margin-bottom: 12px;
      overflow: hidden;
      page-break-inside: avoid;
    }
    .code-head {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 12px;
      background: #edf1f7;
      border-bottom: 1px solid #d5dce6;
      font-size: 12.5px;
      flex-wrap: wrap;
    }
    .code-head .badge { margin-left: auto; }
    pre {
      margin: 0;
      padding: 10px 12px;
      background: #0f172a;
      color: #e2e8f0;
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: 11.5px;
      overflow-x: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .disclaimer {
      margin-top: 22px;
      padding: 10px 12px;
      border-left: 4px solid #d97706;
      background: #fef3dc;
      color: #78350f;
      font-size: 11.5px;
      border-radius: 4px;
    }
    @media (max-width: 640px) {
      body { padding: 10px; }
      .sheet { padding: 16px; }
      .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      table { font-size: 12px; }
      th, td { padding: 7px 8px; }
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { border: none; box-shadow: none; padding: 0; max-width: none; }
      .table-wrap { overflow: visible; }
      table { min-width: 0; }
      .print-btn { display: none; }
      pre { background: #f8fafc; color: #0f172a; border-top: 1px solid #cbd5e1; }
    }
  </style>
</head>
<body>
  <main class="sheet">
    <header class="top">
      <div>
        <h1>${tr('PLC Edu Lab 學習歷程摘要報告')}</h1>
        <div class="meta">${tr('學生：')}<strong>${escapeHtml(studentLabel)}</strong> · ${escapeHtml(tr('班級：{0}', classLabel))} · ${escapeHtml(tr('匯出時間：{0}', exportedLabel))}</div>
      </div>
      <button type="button" class="print-btn" onclick="window.print()">${tr('列印 / 另存 PDF')}</button>
    </header>
    <section class="kpis">
      <div class="kpi"><strong>${pct}%</strong><span>${tr('整體完成率')}</span></div>
      <div class="kpi ok"><strong>${passedCount} / ${totalCatalog}</strong><span>${tr('已通過題數')}</span></div>
      <div class="kpi"><strong>${attemptedCount}</strong><span>${tr('已練習題數')}</span></div>
      <div class="kpi"><strong>${totalAttempts}</strong><span>${tr('累計測試次數')}</span></div>
    </section>
    <div class="bar-track" aria-label="${tr('完成度 {0}%', pct)}"><div class="bar-fill"></div></div>
    <h2>${tr('練習與測試紀錄')}</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>${tr('題號')}</th>
            <th>${tr('題目名稱')}</th>
            <th>${tr('狀態')}</th>
            <th class="center">${tr('測試次數')}</th>
            <th class="center">${tr('最佳步驟')}</th>
            <th class="center">${tr('覆蓋率')}</th>
            <th class="center">${tr('模式 / 時間')}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
    ${codeSnippets ? `<h2>${tr('程式碼附錄（ST）')}</h2>\n${codeSnippets}` : ''}
    <div class="disclaimer">
      ${tr('⚠ 教學模擬警語：PLC Edu Lab 為純前端 IEC 61131-3 教學模擬工具，非安全等級系統（ISO 13849 / IEC 61508）。真實急停與安全防護請務必使用認證安全 PLC 與硬體安全迴路。')}
    </div>
  </main>
</body>
</html>`;
}

// ===== Track B2: Teacher Batch Submission Import & Matrix Builders =====

export function makeStudentKey(studentId: string, name: string, fallbackFile: string): string {
  const sid = studentId.trim().toLowerCase();
  if (sid) return `id:${sid}`;
  const sname = name.trim().toLowerCase();
  if (sname) return `name:${sname}`;
  const stem = fallbackFile
    .replace(/\.(plcedu-portfolio\.json|plcedu\.json|json)$/i, '')
    .trim()
    .toLowerCase();
  return `file:${stem || 'unknown'}`;
}

function asCleanString(v: unknown, maxLen: number): string {
  return typeof v === 'string' ? v.trim().slice(0, maxLen) : '';
}

function asSafeNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : fallback;
}

function asGuidedMap(v: unknown): Record<string, boolean> {
  if (!v || typeof v !== 'object') return {};
  const out: Record<string, boolean> = {};
  for (const [k, val] of Object.entries(v)) {
    if (val) out[k] = true;
  }
  return out;
}

function parseTimestampMs(iso: string): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function mergeExerciseSubmission(
  prev: ImportedExerciseSubmission | undefined,
  next: ImportedExerciseSubmission
): ImportedExerciseSubmission {
  if (!prev) return next;
  const prevMs = parseTimestampMs(prev.submittedAt);
  const nextMs = parseTimestampMs(next.submittedAt);
  const useNextContent = nextMs >= prevMs;

  const prevRatio = prev.bestStepsTotal > 0 ? prev.bestStepsPassed / prev.bestStepsTotal : prev.passed ? 1 : -1;
  const nextRatio = next.bestStepsTotal > 0 ? next.bestStepsPassed / next.bestStepsTotal : next.passed ? 1 : -1;
  const keepNextSteps =
    nextRatio > prevRatio ||
    (nextRatio === prevRatio && next.bestStepsPassed >= prev.bestStepsPassed && next.bestStepsTotal >= prev.bestStepsTotal);

  const bestCoveragePercent =
    next.bestCoveragePercent === null
      ? prev.bestCoveragePercent
      : prev.bestCoveragePercent === null
      ? next.bestCoveragePercent
      : Math.max(prev.bestCoveragePercent, next.bestCoveragePercent);

  const preferred = useNextContent ? next : prev;
  const fallback = useNextContent ? prev : next;

  return {
    exerciseId: next.exerciseId,
    passed: prev.passed || next.passed,
    attempts: Math.max(prev.attempts, next.attempts),
    passedCount: Math.max(prev.passedCount, next.passedCount),
    bestStepsPassed: keepNextSteps ? next.bestStepsPassed : prev.bestStepsPassed,
    bestStepsTotal: keepNextSteps ? next.bestStepsTotal : prev.bestStepsTotal,
    bestCoveragePercent,
    authorMode: preferred.authorMode,
    stCode: preferred.stCode || fallback.stCode,
    ldIr: preferred.ldIr || fallback.ldIr,
    guidedPassed: { ...fallback.guidedPassed, ...preferred.guidedPassed },
    submittedAt: useNextContent ? next.submittedAt : prev.submittedAt,
    sourceFile: useNextContent ? next.sourceFile : prev.sourceFile,
  };
}

export type ParseSubmissionResult =
  | { ok: true; record: ImportedStudentRecord; format: 'portfolio' | 'single' }
  | { ok: false; error: string };

export function parseSubmissionPayload(rawText: string, fileName: string): ParseSubmissionResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: tr('{0}：不是有效的 JSON 檔案', fileName) };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: tr('{0}：JSON 內容結構不符', fileName) };
  }

  const obj = parsed as Record<string, unknown>;
  const profileRaw =
    obj.student_profile && typeof obj.student_profile === 'object'
      ? (obj.student_profile as Record<string, unknown>)
      : null;
  const studentId = asCleanString(profileRaw?.studentId, 32);
  const name = asCleanString(profileRaw?.name, 32);
  const className = asCleanString(profileRaw?.className, 40);
  const exportedAt = asCleanString(obj.exported_at, 64) || new Date().toISOString();
  const studentKey = makeStudentKey(studentId, name, fileName);

  // Portfolio format (.plcedu-portfolio.json)
  if (obj.format === 'plcedu-portfolio' || Array.isArray(obj.exercises)) {
    const rawList = Array.isArray(obj.exercises) ? obj.exercises : [];
    const exercises: Record<string, ImportedExerciseSubmission> = {};
    let latestMs = parseTimestampMs(exportedAt);
    let lastSubmittedAt = exportedAt;

    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const e = item as Record<string, unknown>;
      const exerciseId = asCleanString(e.exercise_id, 40);
      if (!exerciseId) continue;
      const submittedAt = asCleanString(e.lastAttemptAt, 64) || asCleanString(e.updatedAt, 64) || exportedAt;
      const covRaw = e.bestCoveragePercent;
      const bestCoveragePercent =
        typeof covRaw === 'number' && Number.isFinite(covRaw)
          ? Math.max(0, Math.min(100, Math.round(covRaw)))
          : null;
      const passed = Boolean(e.passed);
      const authorMode = e.authorMode === 'ST' || e.lastMode === 'ST' ? 'ST' : 'LD';
      const entry: ImportedExerciseSubmission = {
        exerciseId,
        passed,
        attempts: Math.max(asSafeNumber(e.attempts, passed ? 1 : 0), passed ? 1 : 0),
        passedCount: asSafeNumber(e.passedCount, passed ? 1 : 0),
        bestStepsPassed: asSafeNumber(e.bestStepsPassed, 0),
        bestStepsTotal: asSafeNumber(e.bestStepsTotal, 0),
        bestCoveragePercent,
        authorMode,
        stCode: typeof e.st_code === 'string' ? e.st_code : '',
        ldIr: e.ld_ir && typeof e.ld_ir === 'object' ? (e.ld_ir as LdIr) : null,
        guidedPassed: asGuidedMap(e.guided_passed),
        submittedAt,
        sourceFile: fileName,
      };
      exercises[exerciseId] = mergeExerciseSubmission(exercises[exerciseId], entry);
      const ms = parseTimestampMs(submittedAt);
      if (ms > latestMs) {
        latestMs = ms;
        lastSubmittedAt = submittedAt;
      }
    }

    return {
      ok: true,
      format: 'portfolio',
      record: {
        studentKey,
        studentId,
        name,
        className,
        sourceFiles: [fileName],
        lastSubmittedAt,
        exercises,
      },
    };
  }

  // Single-exercise export format (.plcedu.json)
  if (!obj.ld_ir && typeof obj.st_code !== 'string') {
    return { ok: false, error: tr('{0}：缺少 exercises 或 ld_ir / st_code 欄位', fileName) };
  }

  const exerciseId = asCleanString(obj.exercise_id, 40) || 'SANDBOX';
  const histRaw =
    obj.history_summary && typeof obj.history_summary === 'object'
      ? (obj.history_summary as Record<string, unknown>)
      : null;
  const passed = Boolean(obj.test_passed === true || histRaw?.everPassed === true);
  const covRaw = histRaw?.bestCoveragePercent;
  const bestCoveragePercent =
    typeof covRaw === 'number' && Number.isFinite(covRaw)
      ? Math.max(0, Math.min(100, Math.round(covRaw)))
      : null;
  const submittedAt = asCleanString(histRaw?.lastAttemptAt, 64) || exportedAt;
  const authorMode = obj.author_mode === 'ST' || (typeof obj.st_code === 'string' && !obj.ld_ir) ? 'ST' : 'LD';

  return {
    ok: true,
    format: 'single',
    record: {
      studentKey,
      studentId,
      name,
      className,
      sourceFiles: [fileName],
      lastSubmittedAt: submittedAt,
      exercises: {
        [exerciseId]: {
          exerciseId,
          passed,
          attempts: Math.max(asSafeNumber(histRaw?.attempts, 1), passed ? 1 : 0),
          passedCount: asSafeNumber(histRaw?.passedCount, passed ? 1 : 0),
          bestStepsPassed: asSafeNumber(histRaw?.bestStepsPassed, 0),
          bestStepsTotal: asSafeNumber(histRaw?.bestStepsTotal, 0),
          bestCoveragePercent,
          authorMode,
          stCode: typeof obj.st_code === 'string' ? obj.st_code : '',
          ldIr: obj.ld_ir && typeof obj.ld_ir === 'object' ? (obj.ld_ir as LdIr) : null,
          guidedPassed: asGuidedMap(obj.guided_passed),
          submittedAt,
          sourceFile: fileName,
        },
      },
    },
  };
}

export function mergeImportedSubmissions(
  existing: ImportedStudentRecord[],
  incoming: ImportedStudentRecord[]
): ImportedStudentRecord[] {
  const byKey = new Map<string, ImportedStudentRecord>();
  for (const rec of existing) {
    byKey.set(rec.studentKey, {
      ...rec,
      sourceFiles: [...rec.sourceFiles],
      exercises: { ...rec.exercises },
    });
  }

  for (const next of incoming) {
    const prev = byKey.get(next.studentKey);
    if (!prev) {
      byKey.set(next.studentKey, {
        ...next,
        sourceFiles: [...new Set(next.sourceFiles)],
        exercises: { ...next.exercises },
      });
      continue;
    }

    const mergedExercises: Record<string, ImportedExerciseSubmission> = { ...prev.exercises };
    for (const [eid, sub] of Object.entries(next.exercises)) {
      mergedExercises[eid] = mergeExerciseSubmission(mergedExercises[eid], sub);
    }

    const prevMs = parseTimestampMs(prev.lastSubmittedAt);
    const nextMs = parseTimestampMs(next.lastSubmittedAt);
    byKey.set(next.studentKey, {
      studentKey: prev.studentKey,
      studentId: next.studentId || prev.studentId,
      name: next.name || prev.name,
      className: next.className || prev.className,
      sourceFiles: Array.from(new Set([...prev.sourceFiles, ...next.sourceFiles])),
      lastSubmittedAt: nextMs >= prevMs ? next.lastSubmittedAt : prev.lastSubmittedAt,
      exercises: mergedExercises,
    });
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const aKey = a.studentId || a.name || a.studentKey;
    const bKey = b.studentId || b.name || b.studentKey;
    return aKey.localeCompare(bKey, 'zh-Hant');
  });
}

export interface SubmissionMatrixData {
  exerciseIds: string[];
  stats: {
    studentCount: number;
    fileCount: number;
    totalPassedCells: number;
    totalAttemptedCells: number;
    avgPassedPerStudent: number;
    completionPercent: number;
  };
}

export function buildSubmissionMatrix(
  students: ImportedStudentRecord[],
  catalog: ExerciseCatalogItem[],
  onlyWithSubmissions = true
): SubmissionMatrixData {
  const catalogOrder = catalog.map((it) => it.exercise_id);
  const submittedSet = new Set<string>();
  const fileSet = new Set<string>();
  let totalPassedCells = 0;
  let totalAttemptedCells = 0;

  for (const stu of students) {
    for (const f of stu.sourceFiles) fileSet.add(`${stu.studentKey}::${f}`);
    for (const [eid, sub] of Object.entries(stu.exercises)) {
      submittedSet.add(eid);
      totalAttemptedCells += 1;
      if (sub.passed) totalPassedCells += 1;
    }
  }

  const exerciseIds: string[] = [];
  const seen = new Set<string>();
  for (const eid of catalogOrder) {
    if (!onlyWithSubmissions || submittedSet.has(eid)) {
      seen.add(eid);
      exerciseIds.push(eid);
    }
  }
  for (const eid of submittedSet) {
    if (!seen.has(eid)) {
      seen.add(eid);
      exerciseIds.push(eid);
    }
  }

  const studentCount = students.length;
  const denom = studentCount * Math.max(1, exerciseIds.length);
  const avgPassedPerStudent = studentCount > 0 ? Math.round((totalPassedCells / studentCount) * 10) / 10 : 0;
  const completionPercent = studentCount > 0 && exerciseIds.length > 0 ? Math.round((totalPassedCells / denom) * 100) : 0;

  return {
    exerciseIds,
    stats: {
      studentCount,
      fileCount: fileSet.size,
      totalPassedCells,
      totalAttemptedCells,
      avgPassedPerStudent,
      completionPercent,
    },
  };
}

export function buildTeacherMatrixCsv(
  students: ImportedStudentRecord[],
  exerciseIds: string[]
): string {
  const header = [tr('學號'), tr('姓名'), tr('班級'), tr('已通過題數'), tr('已繳交題數'), tr('完成率(%)'), ...exerciseIds, tr('最後繳交時間')];
  const rows: string[] = [header.map(escapeCsvCell).join(',')];

  for (const stu of students) {
    const passed = exerciseIds.filter((eid) => stu.exercises[eid]?.passed).length;
    const submitted = exerciseIds.filter((eid) => Boolean(stu.exercises[eid])).length;
    const pct = exerciseIds.length > 0 ? Math.round((passed / exerciseIds.length) * 100) : 0;
    const cells = exerciseIds.map((eid) => {
      const sub = stu.exercises[eid];
      if (!sub) return '';
      return sub.passed ? tr('通過') : tr('進行中');
    });
    rows.push(
      [
        stu.studentId,
        stu.name,
        stu.className,
        passed,
        submitted,
        pct,
        ...cells,
        formatReportTimestamp(stu.lastSubmittedAt),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return UTF8_BOM + rows.join('\r\n');
}

/* ==================== Class Roster & Missing-Submission Gradebook (B3) ==================== */

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/**
 * Parses a teacher-uploaded class roster CSV (supports UTF-8 BOM, Chinese/English headers,
 * and headerless `studentId,name,group,note` rows).
 */
export function parseRosterCsv(rawText: string): RosterStudent[] {
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];

  const firstCells = parseCsvLine(lines[0]).map((c) => c.toLowerCase().replace(/\s+/g, ''));
  const hasHeader = firstCells.some(
    (c) =>
      c.includes('學號') ||
      c.includes('姓名') ||
      c.includes('student') ||
      c === 'id' ||
      c === 'name' ||
      c.includes('組別') ||
      c.includes('班級') ||
      c.includes('group') ||
      c.includes('class')
  );

  let idIdx = 0;
  let nameIdx = 1;
  let groupIdx = 2;
  let noteIdx = 3;

  if (hasHeader) {
    const findIdx = (matchers: string[], fallback: number) => {
      const hit = firstCells.findIndex((c) => matchers.some((m) => c.includes(m)));
      return hit >= 0 ? hit : fallback;
    };
    idIdx = findIdx(['學號', 'studentid', 'student_id', 'studentno', 'id'], 0);
    nameIdx = findIdx(['姓名', 'name'], 1);
    groupIdx = findIdx(['組別', '班級', 'group', 'class'], 2);
    noteIdx = findIdx(['備註', 'note', 'remark'], 3);
  }

  const startRow = hasHeader ? 1 : 0;
  const dedup = new Map<string, RosterStudent>();

  for (let i = startRow; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const studentId = (cols[idIdx] || '').trim().slice(0, 40);
    const name = (cols[nameIdx] || '').trim().slice(0, 60);
    const group = (cols[groupIdx] || '').trim().slice(0, 40);
    const note = (cols[noteIdx] || '').trim().slice(0, 120);
    if (!studentId && !name) continue;
    const key = (studentId || name).toLowerCase();
    dedup.set(key, { studentId, name, group, note });
  }

  return Array.from(dedup.values()).sort((a, b) =>
    (a.studentId || a.name).localeCompare(b.studentId || b.name, 'zh-Hant')
  );
}

export function mergeRosterStudents(existing: RosterStudent[], incoming: RosterStudent[]): RosterStudent[] {
  const map = new Map<string, RosterStudent>();
  for (const s of existing) {
    const key = (s.studentId.trim() || s.name.trim()).toLowerCase();
    if (key) map.set(key, { ...s });
  }
  for (const s of incoming) {
    const key = (s.studentId.trim() || s.name.trim()).toLowerCase();
    if (!key) continue;
    const prev = map.get(key);
    map.set(key, {
      studentId: s.studentId.trim() || prev?.studentId || '',
      name: s.name.trim() || prev?.name || '',
      group: s.group?.trim() || prev?.group || '',
      note: s.note?.trim() || prev?.note || '',
    });
  }
  return Array.from(map.values()).sort((a, b) =>
    (a.studentId || a.name).localeCompare(b.studentId || b.name, 'zh-Hant')
  );
}

export function buildSampleRosterCsv(): string {
  const rows = [
    [tr('學號'), tr('姓名'), tr('組別'), tr('備註')],
    ['B11201001', tr('王小明'), tr('第一組'), tr('週二實習班')],
    ['B11201002', tr('林美華'), tr('第一組'), ''],
    ['B11201003', tr('陳志豪'), tr('第二組'), tr('重修生')],
  ];
  return UTF8_BOM + rows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
}

export interface RosterGradebookRow {
  rowKey: string;
  studentId: string;
  name: string;
  group: string;
  note: string;
  status: 'submitted' | 'missing' | 'extra';
  passedCount: number;
  submittedCount: number;
  totalExercises: number;
  completionPercent: number;
  lastSubmittedAt: string;
  matchedRecord: ImportedStudentRecord | null;
}

export interface RosterGradebookResult {
  rows: RosterGradebookRow[];
  stats: {
    rosterCount: number;
    submittedCount: number;
    missingCount: number;
    extraCount: number;
    avgCompletionPercent: number;
  };
}

export function buildRosterGradebook(
  roster: RosterStudent[],
  submissions: ImportedStudentRecord[],
  exerciseIds: string[]
): RosterGradebookResult {
  const subById = new Map<string, ImportedStudentRecord>();
  const subByName = new Map<string, ImportedStudentRecord>();
  const usedKeys = new Set<string>();

  for (const rec of submissions) {
    if (rec.studentId.trim()) subById.set(rec.studentId.trim().toLowerCase(), rec);
    if (rec.name.trim()) subByName.set(rec.name.trim().toLowerCase(), rec);
  }

  const rows: RosterGradebookRow[] = [];
  let submittedRosterCount = 0;
  let missingRosterCount = 0;
  let pctSum = 0;

  for (const stu of roster) {
    const idKey = stu.studentId.trim().toLowerCase();
    const nameKey = stu.name.trim().toLowerCase();
    const match = (idKey ? subById.get(idKey) : undefined) || (nameKey ? subByName.get(nameKey) : undefined) || null;
    if (match) usedKeys.add(match.studentKey);

    const passedCount = match ? exerciseIds.filter((eid) => match.exercises[eid]?.passed).length : 0;
    const submittedCount = match ? exerciseIds.filter((eid) => Boolean(match.exercises[eid])).length : 0;
    const completionPercent = exerciseIds.length > 0 ? Math.round((passedCount / exerciseIds.length) * 100) : 0;

    if (match) {
      submittedRosterCount += 1;
      pctSum += completionPercent;
    } else {
      missingRosterCount += 1;
    }

    rows.push({
      rowKey: `roster:${idKey || nameKey}`,
      studentId: stu.studentId,
      name: stu.name || match?.name || '',
      group: stu.group || match?.className || '',
      note: stu.note || '',
      status: match ? 'submitted' : 'missing',
      passedCount,
      submittedCount,
      totalExercises: exerciseIds.length,
      completionPercent,
      lastSubmittedAt: match?.lastSubmittedAt || '',
      matchedRecord: match,
    });
  }

  // Append submissions from students not present in the roster so nothing is lost
  let extraCount = 0;
  for (const rec of submissions) {
    if (usedKeys.has(rec.studentKey)) continue;
    extraCount += 1;
    const passedCount = exerciseIds.filter((eid) => rec.exercises[eid]?.passed).length;
    const submittedCount = exerciseIds.filter((eid) => Boolean(rec.exercises[eid])).length;
    const completionPercent = exerciseIds.length > 0 ? Math.round((passedCount / exerciseIds.length) * 100) : 0;
    rows.push({
      rowKey: `extra:${rec.studentKey}`,
      studentId: rec.studentId,
      name: rec.name,
      group: rec.className,
      note: tr('名單外繳交'),
      status: 'extra',
      passedCount,
      submittedCount,
      totalExercises: exerciseIds.length,
      completionPercent,
      lastSubmittedAt: rec.lastSubmittedAt,
      matchedRecord: rec,
    });
  }

  const avgCompletionPercent =
    roster.length > 0 ? Math.round(pctSum / roster.length) : 0;

  return {
    rows,
    stats: {
      rosterCount: roster.length,
      submittedCount: submittedRosterCount,
      missingCount: missingRosterCount,
      extraCount,
      avgCompletionPercent,
    },
  };
}

export function buildRosterGradebookCsv(
  roster: RosterStudent[],
  submissions: ImportedStudentRecord[],
  exerciseIds: string[]
): string {
  const gb = buildRosterGradebook(roster, submissions, exerciseIds);
  const header = [
    tr('學號'),
    tr('姓名'),
    tr('組別／班級'),
    tr('繳交狀態'),
    tr('通過題數'),
    tr('應繳題數'),
    tr('完成率(%)'),
    ...exerciseIds,
    tr('最後繳交時間'),
    tr('備註'),
  ];
  const lines: string[] = [header.map(escapeCsvCell).join(',')];

  for (const row of gb.rows) {
    const statusLabel =
      row.status === 'submitted' ? tr('已繳交') : row.status === 'missing' ? tr('未繳交') : tr('名單外繳交');
    const exCells = exerciseIds.map((eid) => {
      const sub = row.matchedRecord?.exercises[eid];
      if (!sub) return row.status === 'missing' ? tr('未繳') : '';
      return sub.passed ? tr('通過') : tr('進行中');
    });
    lines.push(
      [
        row.studentId,
        row.name,
        row.group,
        statusLabel,
        row.passedCount,
        row.totalExercises,
        row.completionPercent,
        ...exCells,
        formatReportTimestamp(row.lastSubmittedAt),
        row.note,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  return UTF8_BOM + lines.join('\r\n');
}

