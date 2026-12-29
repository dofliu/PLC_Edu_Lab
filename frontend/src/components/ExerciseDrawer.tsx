import React, { useMemo, useState } from 'react';
import type {
  ExerciseCatalogItem,
  ExerciseHistorySummary,
  StudentProfile,
  TeacherConfig,
} from '../types/plc';
import { CLOSED_LOOP_EXERCISES } from '../sim/plantSim';
import { formatShortDateTime, isExercisePassed } from '../utils/storageAdapter';
import { formatStudentLabel, hasStudentIdentity } from '../utils/studentStorage';
import { getDueDateBadge } from '../utils/teacherConfig';
import { SCENE_LABELS } from './TwinScenes';

interface Props {
  open: boolean;
  catalog: ExerciseCatalogItem[];
  currentId: string | null;
  unlockedMap?: Record<string, boolean>;
  historyMap?: Record<string, ExerciseHistorySummary>;
  draftIds?: Record<string, string>;
  studentProfile?: StudentProfile;
  teacherConfig?: TeacherConfig;
  onClose: () => void;
  onSelectExercise: (item: ExerciseCatalogItem) => void;
  onOpenSandbox: () => void;
  onOpenProfile?: () => void;
  onExportPortfolioJson?: () => void;
  onExportPortfolioCsv?: () => void;
  onOpenPrintableReport?: () => void;
}

const TIERS = [
  { key: 'all', label: '全部難度' },
  { key: 'warmup', label: '入門暖身' },
  { key: 'basic', label: '基礎核心' },
  { key: 'intermediate', label: '進階控制' },
  { key: 'advanced', label: '實戰挑戰' },
];

type StatusFilter = 'all' | 'todo' | 'passed';

export const ExerciseDrawer: React.FC<Props> = ({
  open,
  catalog,
  currentId,
  unlockedMap = {},
  historyMap = {},
  draftIds = {},
  studentProfile,
  teacherConfig,
  onClose,
  onSelectExercise,
  onOpenSandbox,
  onOpenProfile,
  onExportPortfolioJson,
  onExportPortfolioCsv,
  onOpenPrintableReport,
}) => {
  const [tier, setTier] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [q, setQ] = useState('');

  const openCatalog = useMemo(() => {
    if (!teacherConfig) return catalog;
    const disabled = new Set(teacherConfig.disabledIds || []);
    return catalog.filter(
      (item) => teacherConfig.enabledTiers[item.tier] && !disabled.has(item.exercise_id)
    );
  }, [catalog, teacherConfig]);

  const progressStats = useMemo(() => {
    let passed = 0;
    let draftOnly = 0;
    let totalAttempts = 0;
    for (const item of openCatalog) {
      const done = isExercisePassed(item.exercise_id, unlockedMap, historyMap);
      const hist = historyMap[item.exercise_id];
      if (hist) totalAttempts += hist.attempts;
      if (done) passed += 1;
      else if (draftIds[item.exercise_id] || (hist && hist.attempts > 0)) draftOnly += 1;
    }
    const total = openCatalog.length;
    const pct = total > 0 ? Math.round((passed / total) * 100) : 0;
    const remaining = Math.max(0, total - passed);
    return { passed, draftOnly, totalAttempts, total, pct, remaining };
  }, [openCatalog, unlockedMap, historyMap, draftIds]);

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return openCatalog.filter((item) => {
      if (tier !== 'all' && item.tier !== tier) return false;
      const done = isExercisePassed(item.exercise_id, unlockedMap, historyMap);
      if (statusFilter === 'passed' && !done) return false;
      if (statusFilter === 'todo' && done) return false;
      if (!ql) return true;
      return (
        item.title.toLowerCase().includes(ql) ||
        item.exercise_id.toLowerCase().includes(ql) ||
        item.tags.some((t) => t.toLowerCase().includes(ql))
      );
    });
  }, [openCatalog, tier, statusFilter, q, unlockedMap, historyMap]);

  if (!open) return null;

  const isRestricted = openCatalog.length < catalog.length;
  const hasProfile = studentProfile ? hasStudentIdentity(studentProfile) : false;

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="drawer-left" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <span>
            {isRestricted
              ? `練習題庫（教師已開放 ${openCatalog.length} / ${catalog.length} 題）`
              : `練習題庫與自由沙盒（共 ${catalog.length} 題）`}
          </span>
          <button className="btn btn-sm" onClick={onClose}>關閉</button>
        </div>
        <div className="drawer-body">
          {teacherConfig &&
            (teacherConfig.courseName || teacherConfig.assignmentNote || teacherConfig.dueDate) && (() => {
              const due = getDueDateBadge(teacherConfig.dueDate);
              return (
                <div className="classroom-drawer-banner" role="status">
                  <div className="classroom-drawer-head">
                    <strong>📣 {teacherConfig.courseName || '教師指定課堂任務'}</strong>
                    {due && <span className={`pill ${due.tone}`}>{due.text}</span>}
                  </div>
                  {teacherConfig.assignmentNote && (
                    <div className="classroom-drawer-note">{teacherConfig.assignmentNote}</div>
                  )}
                </div>
              );
            })()}
          {studentProfile && onOpenProfile && (
            <button
              type="button"
              className={`profile-drawer-card ${hasProfile ? 'filled' : ''}`}
              onClick={() => {
                onClose();
                onOpenProfile();
              }}
            >
              <div className="profile-drawer-avatar" aria-hidden="true">
                {hasProfile ? '✓' : '👤'}
              </div>
              <div className="profile-drawer-info">
                <div className="profile-drawer-title">
                  {hasProfile ? formatStudentLabel(studentProfile) : '設定學生身分（學號／姓名／班級）'}
                </div>
                <div className="profile-drawer-sub">
                  {hasProfile
                    ? `${studentProfile.className || '未填班級'} · 匯出 JSON 時自動附加身分`
                    : '本機自動存檔練習草稿，點此填寫方便繳交紀錄'}
                </div>
              </div>
              <span className="pill ac">{hasProfile ? '編輯' : '填寫'}</span>
            </button>
          )}

          {/* Practice progress dashboard (A2) */}
          <div className="progress-dash" aria-label="練習完成進度">
            <div className="progress-dash-head">
              <span className="progress-dash-title">學習進度總覽</span>
              <span className="progress-dash-pct mono">
                {progressStats.passed} / {progressStats.total} 題（{progressStats.pct}%）
              </span>
            </div>
            <div
              className="progress-bar-track"
              role="progressbar"
              aria-valuenow={progressStats.pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`已完成 ${progressStats.pct}%`}
            >
              <div className="progress-bar-fill" style={{ width: `${progressStats.pct}%` }} />
            </div>
            <div className="progress-dash-chips">
              <div className="progress-chip ok">
                <strong>{progressStats.passed}</strong>
                <span>已通過</span>
              </div>
              <div className="progress-chip wn">
                <strong>{progressStats.draftOnly}</strong>
                <span>進行中</span>
              </div>
              <div className="progress-chip">
                <strong>{progressStats.totalAttempts}</strong>
                <span>累計測試</span>
              </div>
              <div className="progress-chip">
                <strong>{progressStats.remaining}</strong>
                <span>未完成</span>
              </div>
            </div>
            {(onExportPortfolioJson || onExportPortfolioCsv || onOpenPrintableReport) && (
              <div className="progress-export-row" role="group" aria-label="匯出學習歷程">
                {onExportPortfolioJson && (
                  <button
                    type="button"
                    className="progress-export-btn primary"
                    onClick={onExportPortfolioJson}
                    title="下載完整學習歷程 .plcedu-portfolio.json（含所有題目紀錄與程式）"
                  >
                    📦 匯出歷程
                  </button>
                )}
                {onExportPortfolioCsv && (
                  <button
                    type="button"
                    className="progress-export-btn"
                    onClick={onExportPortfolioCsv}
                    title="下載個人 CSV 成績單（UTF-8 BOM，Excel 可直接開啟）"
                  >
                    📊 CSV 成績單
                  </button>
                )}
                {onOpenPrintableReport && (
                  <button
                    type="button"
                    className="progress-export-btn"
                    onClick={onOpenPrintableReport}
                    title="產生可列印或另存 PDF 的 HTML 學習歷程摘要"
                  >
                    🖨 列印摘要
                  </button>
                )}
              </div>
            )}
          </div>

          <div
            className={`ex-card ${currentId === null ? 'current' : ''}`}
            style={{ background: 'var(--ac-bg)', borderColor: 'var(--ac)' }}
            onClick={() => {
              onOpenSandbox();
              onClose();
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <div style={{ fontWeight: 700, color: 'var(--ac)' }}>🧪 開啟自由沙盒（Sandbox）</div>
              {draftIds.SANDBOX && <span className="pill wn">有草稿</span>}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--fg-muted)' }}>
              不限題目，自由新增變數、撰寫 LD/ST 並即時雙向轉換與模擬測試。
            </div>
          </div>

          {/* Status filter pills (A2) */}
          <div className="status-filter-row" role="tablist" aria-label="依過關狀態篩選">
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'all'}
              className={`status-filter-btn ${statusFilter === 'all' ? 'active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              全部 ({progressStats.total})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'todo'}
              className={`status-filter-btn ${statusFilter === 'todo' ? 'active' : ''}`}
              onClick={() => setStatusFilter('todo')}
            >
              未完成 ({progressStats.remaining})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={statusFilter === 'passed'}
              className={`status-filter-btn ok ${statusFilter === 'passed' ? 'active' : ''}`}
              onClick={() => setStatusFilter('passed')}
            >
              已通過 ({progressStats.passed})
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6, margin: '8px 0', flexWrap: 'wrap' }}>
            {TIERS.map((t) => (
              <button
                key={t.key}
                className={`btn btn-sm ${tier === t.key ? 'btn-primary' : ''}`}
                onClick={() => setTier(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="搜尋題號、標題或標籤（例：自保持、TON、狀態機）..."
            style={{ width: '100%', padding: '7px 10px', borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)', marginBottom: 10 }}
          />

          {filtered.length === 0 ? (
            <div style={{ padding: '18px 12px', textAlign: 'center', color: 'var(--fg-muted)', fontSize: 12 }}>
              目前此篩選條件下沒有符合的題目。
            </div>
          ) : (
            filtered.map((item) => {
              const passed = isExercisePassed(item.exercise_id, unlockedMap, historyMap);
              const hist = historyMap[item.exercise_id];
              const lastTime = hist?.lastAttemptAt ? formatShortDateTime(hist.lastAttemptAt) : '';
              return (
                <div
                  key={item.exercise_id}
                  className={`ex-card ${currentId === item.exercise_id ? 'current' : ''} ${passed ? 'passed' : ''}`}
                  onClick={() => {
                    onSelectExercise(item);
                    onClose();
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                    <strong className="mono">
                      {passed ? '🏆 ' : ''}
                      {item.exercise_id}
                    </strong>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {passed && (
                        <span className="pill ok">已通過</span>
                      )}
                      {draftIds[item.exercise_id] && (
                        <span className="pill wn">草稿</span>
                      )}
                      {CLOSED_LOOP_EXERCISES.has(item.exercise_id) && (
                        <span className="pill ok">2.5D 閉迴路</span>
                      )}
                      {item.widget && SCENE_LABELS[item.widget] && (
                        <span className="pill">{SCENE_LABELS[item.widget]}</span>
                      )}
                      {item.guided_count > 0 && <span className="pill ok">導引 {item.guided_count} 步</span>}
                      <span className="pill">{item.tier_label}</span>
                      <span className="pill ac">{item.default_mode}</span>
                    </div>
                  </div>
                  <div style={{ fontWeight: 600, marginTop: 4 }}>{item.title}</div>
                  {hist && hist.attempts > 0 && (
                    <div className="ex-hist-meta">
                      <span className={`ex-hist-pill ${hist.everPassed ? 'ok' : 'er'}`}>
                        最佳 {hist.bestStepsPassed}/{hist.bestStepsTotal || '-'} 步
                      </span>
                      {hist.bestCoveragePercent !== null && (
                        <span className="ex-hist-pill ac">覆蓋 {hist.bestCoveragePercent}%</span>
                      )}
                      <span>測試 {hist.attempts} 次</span>
                      <span className="mono">{hist.lastMode}</span>
                      {lastTime && <span className="mono">{lastTime}</span>}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 }}>
                    {item.tags.map((tg) => (
                      <span key={tg} style={{ fontSize: 10.5, color: 'var(--fg-muted)', background: 'var(--surface-2)', padding: '1px 6px', borderRadius: 4 }}>
                        {tg}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default ExerciseDrawer;
