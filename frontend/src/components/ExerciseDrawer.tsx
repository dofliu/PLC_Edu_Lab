import React, { useMemo, useState } from 'react';
import type { ExerciseCatalogItem, StudentProfile, TeacherConfig } from '../types/plc';
import { CLOSED_LOOP_EXERCISES } from '../sim/plantSim';
import { formatStudentLabel, hasStudentIdentity } from '../utils/studentStorage';
import { SCENE_LABELS } from './TwinScenes';

interface Props {
  open: boolean;
  catalog: ExerciseCatalogItem[];
  currentId: string | null;
  unlockedMap?: Record<string, boolean>;
  draftIds?: Record<string, string>;
  studentProfile?: StudentProfile;
  teacherConfig?: TeacherConfig;
  onClose: () => void;
  onSelectExercise: (item: ExerciseCatalogItem) => void;
  onOpenSandbox: () => void;
  onOpenProfile?: () => void;
}

const TIERS = [
  { key: 'all', label: '全部' },
  { key: 'warmup', label: '入門暖身' },
  { key: 'basic', label: '基礎核心' },
  { key: 'intermediate', label: '進階控制' },
  { key: 'advanced', label: '實戰挑戰' },
];

export const ExerciseDrawer: React.FC<Props> = ({
  open,
  catalog,
  currentId,
  unlockedMap = {},
  draftIds = {},
  studentProfile,
  teacherConfig,
  onClose,
  onSelectExercise,
  onOpenSandbox,
  onOpenProfile,
}) => {
  const [tier, setTier] = useState('all');
  const [q, setQ] = useState('');

  const openCatalog = useMemo(() => {
    if (!teacherConfig) return catalog;
    const disabled = new Set(teacherConfig.disabledIds || []);
    return catalog.filter(
      (item) => teacherConfig.enabledTiers[item.tier] && !disabled.has(item.exercise_id)
    );
  }, [catalog, teacherConfig]);

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return openCatalog.filter((item) => {
      if (tier !== 'all' && item.tier !== tier) return false;
      if (!ql) return true;
      return (
        item.title.toLowerCase().includes(ql) ||
        item.exercise_id.toLowerCase().includes(ql) ||
        item.tags.some((t) => t.toLowerCase().includes(ql))
      );
    });
  }, [openCatalog, tier, q]);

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

          <div style={{ display: 'flex', gap: 6, margin: '12px 0 8px', flexWrap: 'wrap' }}>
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
              目前此篩選條件下沒有開放的題目。
            </div>
          ) : (
            filtered.map((item) => (
            <div
              key={item.exercise_id}
              className={`ex-card ${currentId === item.exercise_id ? 'current' : ''}`}
              onClick={() => {
                onSelectExercise(item);
                onClose();
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
                <strong className="mono">
                  {unlockedMap[item.exercise_id] ? '🏆 ' : ''}
                  {item.exercise_id}
                </strong>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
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
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 }}>
                {item.tags.map((tg) => (
                  <span key={tg} style={{ fontSize: 10.5, color: 'var(--fg-muted)', background: 'var(--surface-2)', padding: '1px 6px', borderRadius: 4 }}>
                    {tg}
                  </span>
                ))}
              </div>
            </div>
          ))
          )}
        </div>
      </div>
    </div>
  );
};
