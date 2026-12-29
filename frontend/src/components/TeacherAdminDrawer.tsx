import React, { useMemo, useState } from 'react';
import type {
  ExerciseCatalogItem,
  ImportedStudentRecord,
  RosterStudent,
  TeacherConfig,
  TeacherPreset,
} from '../types/plc';
import {
  buildRosterGradebook,
  buildRosterGradebookCsv,
  buildSampleRosterCsv,
  buildSubmissionMatrix,
  buildTeacherMatrixCsv,
  formatReportTimestamp,
  mergeImportedSubmissions,
  mergeRosterStudents,
  parseRosterCsv,
  parseSubmissionPayload,
} from '../utils/portfolio';
import { storageAdapter } from '../utils/storageAdapter';
import {
  DEFAULT_TEACHER_CONFIG,
  decodeTeacherConfig,
  encodeTeacherConfig,
} from '../utils/teacherConfig';
import { SCENE_LABELS } from './TwinScenes';

export { DEFAULT_TEACHER_CONFIG, decodeTeacherConfig, encodeTeacherConfig };

const TIERS: { key: 'warmup' | 'basic' | 'intermediate' | 'advanced'; label: string }[] = [
  { key: 'warmup', label: '入門暖身' },
  { key: 'basic', label: '基礎核心' },
  { key: 'intermediate', label: '進階控制' },
  { key: 'advanced', label: '實戰挑戰' },
];

type AdminTab = 'levels' | 'roster' | 'submissions' | 'account';
type RosterFilter = 'all' | 'submitted' | 'missing';

export interface LocalStorageSummary {
  hasProfile: boolean;
  profileLabel: string;
  draftCount: number;
  historyCount: number;
  passedCount: number;
  rosterCount: number;
}

interface Props {
  open: boolean;
  catalog: ExerciseCatalogItem[];
  config: TeacherConfig;
  localSummary?: LocalStorageSummary;
  onChange: (next: TeacherConfig) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export const TeacherAdminDrawer: React.FC<Props> = ({
  open,
  catalog,
  config,
  localSummary,
  onChange,
  onToast,
  onClose,
}) => {
  const [tab, setTab] = useState<AdminTab>('levels');
  const [pinInput, setPinInput] = useState('');
  const [unlocked, setUnlocked] = useState(!config.pin);
  const [newPin, setNewPin] = useState(config.pin || '');
  const [q, setQ] = useState('');

  // Saved classroom presets (B5)
  const [savedPresets, setSavedPresets] = useState<TeacherPreset[]>(() =>
    storageAdapter.loadTeacherPresets()
  );
  const [presetName, setPresetName] = useState('');

  // Class roster state (B3)
  const [roster, setRoster] = useState<RosterStudent[]>(() => storageAdapter.loadRoster());
  const [newStuId, setNewStuId] = useState('');
  const [newStuName, setNewStuName] = useState('');
  const [newStuGroup, setNewStuGroup] = useState('');
  const [newStuNote, setNewStuNote] = useState('');
  const [rosterQuery, setRosterQuery] = useState('');
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');
  const [confirmClearRoster, setConfirmClearRoster] = useState(false);

  // Batch submission import state (B2)
  const [submissions, setSubmissions] = useState<ImportedStudentRecord[]>(() =>
    storageAdapter.loadTeacherSubmissions()
  );
  const [subQuery, setSubQuery] = useState('');
  const [onlySubmittedCols, setOnlySubmittedCols] = useState(true);
  const [dragOver, setDragOver] = useState(false);
  const [importNote, setImportNote] = useState<string | null>(null);
  const [confirmClearSubs, setConfirmClearSubs] = useState(false);
  const [selectedCell, setSelectedCell] = useState<{ studentKey: string; exerciseId: string } | null>(null);

  const catalogById = useMemo(() => {
    const map = new Map<string, ExerciseCatalogItem>();
    for (const it of catalog) map.set(it.exercise_id, it);
    return map;
  }, [catalog]);

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return catalog.filter((it) => {
      if (!ql) return true;
      return it.exercise_id.toLowerCase().includes(ql) || it.title.toLowerCase().includes(ql);
    });
  }, [catalog, q]);

  const disabledSet = useMemo(() => new Set(config.disabledIds), [config.disabledIds]);

  const openCatalog = useMemo(
    () => catalog.filter((it) => config.enabledTiers[it.tier] && !disabledSet.has(it.exercise_id)),
    [catalog, config.enabledTiers, disabledSet]
  );

  const openExerciseIds = useMemo(() => openCatalog.map((it) => it.exercise_id), [openCatalog]);

  const gradebook = useMemo(
    () => buildRosterGradebook(roster, submissions, openExerciseIds),
    [roster, submissions, openExerciseIds]
  );

  const filteredRosterRows = useMemo(() => {
    const ql = rosterQuery.trim().toLowerCase();
    return gradebook.rows.filter((r) => {
      if (rosterFilter === 'submitted' && r.status === 'missing') return false;
      if (rosterFilter === 'missing' && r.status !== 'missing') return false;
      if (!ql) return true;
      return (
        r.studentId.toLowerCase().includes(ql) ||
        r.name.toLowerCase().includes(ql) ||
        r.group.toLowerCase().includes(ql) ||
        r.note.toLowerCase().includes(ql)
      );
    });
  }, [gradebook.rows, rosterFilter, rosterQuery]);

  const matrix = useMemo(
    () =>
      buildSubmissionMatrix(
        submissions,
        onlySubmittedCols ? catalog : openCatalog,
        onlySubmittedCols
      ),
    [submissions, catalog, openCatalog, onlySubmittedCols]
  );

  const filteredStudents = useMemo(() => {
    const ql = subQuery.trim().toLowerCase();
    if (!ql) return submissions;
    return submissions.filter(
      (s) =>
        s.studentId.toLowerCase().includes(ql) ||
        s.name.toLowerCase().includes(ql) ||
        s.className.toLowerCase().includes(ql) ||
        s.sourceFiles.some((f) => f.toLowerCase().includes(ql))
    );
  }, [submissions, subQuery]);

  const selectedDetail = useMemo(() => {
    if (!selectedCell) return null;
    const student = submissions.find((s) => s.studentKey === selectedCell.studentKey);
    if (!student) return null;
    const sub = student.exercises[selectedCell.exerciseId];
    if (!sub) return null;
    return { student, sub, meta: catalogById.get(selectedCell.exerciseId) };
  }, [selectedCell, submissions, catalogById]);

  if (!open) return null;

  const isLockedByPin = Boolean(config.pin) && !unlocked;
  const openCount = openCatalog.length;

  const toggleExercise = (id: string) => {
    const next = new Set(config.disabledIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange({ ...config, disabledIds: Array.from(next) });
  };

  const applyPreset = (kind: 'all' | 'intro' | 'quiz') => {
    if (kind === 'all') {
      onChange({ ...DEFAULT_TEACHER_CONFIG, pin: config.pin });
      onToast('已套用「全題庫開放」');
    } else if (kind === 'intro') {
      onChange({
        ...config,
        enabledTiers: { warmup: true, basic: true, intermediate: false, advanced: false },
        disabledIds: [],
        allowRefPreview: true,
        hideReferenceBtn: false,
        allowModeSwitch: true,
        lockedMode: null,
      });
      onToast('已套用「入門課堂（僅暖身＋基礎）」');
    } else {
      onChange({
        ...config,
        allowRefPreview: false,
        hideReferenceBtn: true,
      });
      onToast('已套用「測驗模式（隱藏參考解與示範預覽）」');
    }
  };

  const copyShareUrl = async () => {
    const encoded = encodeTeacherConfig(config);
    const url = `${window.location.origin}${window.location.pathname}?cfg=${encoded}`;
    try {
      await navigator.clipboard.writeText(url);
      onToast('已複製課堂專屬開放連結！傳給學生開啟即可套用');
    } catch {
      window.prompt('請手動複製課堂開放連結：', url);
    }
  };

  const exportCfgJson = () => {
    const blob = new Blob([JSON.stringify({ ...config, pin: '' }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'plcedu-classroom-config.json';
    a.click();
    URL.revokeObjectURL(a.href);
    onToast('已匯出課堂管理設定 JSON');
  };

  const importCfgJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      try {
        const parsed = JSON.parse(txt);
        onChange({
          enabledTiers: {
            warmup: parsed.enabledTiers?.warmup ?? true,
            basic: parsed.enabledTiers?.basic ?? true,
            intermediate: parsed.enabledTiers?.intermediate ?? true,
            advanced: parsed.enabledTiers?.advanced ?? true,
          },
          disabledIds: Array.isArray(parsed.disabledIds) ? parsed.disabledIds : [],
          allowRefPreview: parsed.allowRefPreview !== false,
          hideReferenceBtn: Boolean(parsed.hideReferenceBtn),
          allowModeSwitch: parsed.allowModeSwitch !== false,
          lockedMode: parsed.lockedMode === 'LD' || parsed.lockedMode === 'ST' ? parsed.lockedMode : null,
          pin: config.pin || '',
          courseName: typeof parsed.courseName === 'string' ? parsed.courseName.trim().slice(0, 80) : '',
          assignmentNote: typeof parsed.assignmentNote === 'string' ? parsed.assignmentNote.trim().slice(0, 160) : '',
          dueDate: typeof parsed.dueDate === 'string' ? parsed.dueDate.trim().slice(0, 20) : '',
        });
        onToast('已匯入課堂管理設定！');
      } catch {
        onToast('設定檔格式錯誤，請確認為 JSON。');
      }
    });
    e.target.value = '';
  };

  // Saved classroom presets (B5)
  const handleSavePreset = () => {
    const nm = presetName.trim();
    if (!nm) {
      onToast('請先輸入範本名稱（例：第 1 週暖身）');
      return;
    }
    const { pin: _omitPin, ...safeCfg } = config;
    const existingIdx = savedPresets.findIndex((p) => p.name === nm);
    const nextItem: TeacherPreset = {
      id: existingIdx >= 0 ? savedPresets[existingIdx].id : `preset-${Date.now().toString(36)}`,
      name: nm.slice(0, 60),
      updatedAt: new Date().toISOString(),
      config: safeCfg,
    };
    const next =
      existingIdx >= 0
        ? savedPresets.map((p, idx) => (idx === existingIdx ? nextItem : p))
        : [nextItem, ...savedPresets];
    setSavedPresets(next);
    storageAdapter.saveTeacherPresets(next);
    setPresetName('');
    onToast(`已儲存課堂範本「${nextItem.name}」`);
  };

  const handleApplySavedPreset = (preset: TeacherPreset) => {
    onChange({ ...preset.config, pin: config.pin || '' });
    onToast(`已套用範本「${preset.name}」`);
  };

  const handleDeletePreset = (id: string) => {
    const next = savedPresets.filter((p) => p.id !== id);
    setSavedPresets(next);
    storageAdapter.saveTeacherPresets(next);
    onToast('已刪除該課堂範本');
  };

  // Class roster management (B3)
  const handleAddRosterStudent = (e: React.FormEvent) => {
    e.preventDefault();
    const sid = newStuId.trim();
    const nm = newStuName.trim();
    if (!sid && !nm) {
      onToast('請至少填寫學號或姓名');
      return;
    }
    const next = mergeRosterStudents(roster, [
      { studentId: sid, name: nm, group: newStuGroup.trim(), note: newStuNote.trim() },
    ]);
    setRoster(next);
    storageAdapter.saveRoster(next);
    setNewStuId('');
    setNewStuName('');
    setNewStuGroup('');
    setNewStuNote('');
    onToast(`已加入名單：${sid || nm}`);
  };

  const handleRemoveRosterStudent = (studentId: string, name: string) => {
    const targetKey = (studentId.trim() || name.trim()).toLowerCase();
    const next = roster.filter((s) => (s.studentId.trim() || s.name.trim()).toLowerCase() !== targetKey);
    setRoster(next);
    storageAdapter.saveRoster(next);
    onToast(`已移除名單：${studentId || name}`);
  };

  const handleImportRosterCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((txt) => {
      const parsed = parseRosterCsv(txt);
      if (parsed.length === 0) {
        onToast('CSV 內找不到有效的學號／姓名資料');
        return;
      }
      const merged = mergeRosterStudents(roster, parsed);
      setRoster(merged);
      storageAdapter.saveRoster(merged);
      setConfirmClearRoster(false);
      onToast(`已匯入 ${parsed.length} 筆名單（目前共 ${merged.length} 位）`);
    });
    e.target.value = '';
  };

  const handleDownloadSampleRosterCsv = () => {
    const csv = buildSampleRosterCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'plcedu-roster-sample.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    onToast('已下載班級名單範例 CSV');
  };

  const handleExportGradebookCsv = () => {
    if (roster.length === 0 && submissions.length === 0) {
      onToast('請先建立名單或匯入學生繳交檔');
      return;
    }
    const csv = buildRosterGradebookCsv(roster, submissions, openExerciseIds);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.download = `plcedu-gradebook-${stamp}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    onToast('已匯出班級成績總表 CSV（含未繳交名單）');
  };

  const handleClearRoster = () => {
    setRoster([]);
    storageAdapter.saveRoster([]);
    setConfirmClearRoster(false);
    onToast('已清空本機班級名單');
  };

  const handleBatchFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const incoming: ImportedStudentRecord[] = [];
    const errors: string[] = [];
    let portfolioFiles = 0;
    let singleFiles = 0;

    for (const file of files) {
      try {
        const txt = await file.text();
        const res = parseSubmissionPayload(txt, file.name);
        if (res.ok) {
          incoming.push(res.record);
          if (res.format === 'portfolio') portfolioFiles += 1;
          else singleFiles += 1;
        } else {
          errors.push(res.error);
        }
      } catch {
        errors.push(`${file.name}：讀取檔案失敗`);
      }
    }

    if (incoming.length > 0) {
      const merged = mergeImportedSubmissions(submissions, incoming);
      setSubmissions(merged);
      storageAdapter.saveTeacherSubmissions(merged);
      setConfirmClearSubs(false);

      const first = incoming[0];
      const firstEx = Object.keys(first.exercises)[0];
      if (!selectedCell && firstEx) {
        setSelectedCell({ studentKey: first.studentKey, exerciseId: firstEx });
      }

      const parts: string[] = [];
      if (portfolioFiles > 0) parts.push(`歷程包 ${portfolioFiles} 份`);
      if (singleFiles > 0) parts.push(`單題檔 ${singleFiles} 份`);
      const summaryMsg =
        errors.length > 0
          ? `已匯入 ${incoming.length} 份（${parts.join('、')}），略過 ${errors.length} 份：${errors[0]}`
          : `已成功匯入 ${incoming.length} 份（${parts.join('、')}），目前共 ${merged.length} 位學生`;
      setImportNote(summaryMsg);
      onToast(`已匯入 ${incoming.length} 份學生紀錄（共 ${merged.length} 位學生）`);
    } else if (errors.length > 0) {
      setImportNote(`未匯入任何檔案：${errors[0]}`);
      onToast('匯入失敗，請確認為 .plcedu.json 或 .plcedu-portfolio.json');
    }
  };

  const handleExportMatrixCsv = () => {
    if (submissions.length === 0) {
      onToast('目前尚無已匯入的學生紀錄');
      return;
    }
    const csv = buildTeacherMatrixCsv(filteredStudents, matrix.exerciseIds);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    a.download = `plcedu-submissions-${stamp}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    onToast('已匯出學生紀錄矩陣 CSV（UTF-8 BOM，Excel 可直接開啟）');
  };

  const handleClearSubmissions = () => {
    storageAdapter.clearTeacherSubmissions();
    setSubmissions([]);
    setSelectedCell(null);
    setConfirmClearSubs(false);
    setImportNote('已清除本機暫存的學生繳交紀錄');
    onToast('已清除匯入的學生繳交紀錄');
  };

  const copySelectedSt = async () => {
    if (!selectedDetail?.sub.stCode) {
      onToast('此繳交檔未包含 ST 程式碼');
      return;
    }
    try {
      await navigator.clipboard.writeText(selectedDetail.sub.stCode);
      onToast(`已複製 ${selectedDetail.sub.exerciseId} 的 ST 程式碼`);
    } catch {
      onToast('複製失敗，請手動選取程式碼');
    }
  };

  const downloadSelectedSt = () => {
    if (!selectedDetail?.sub.stCode) {
      onToast('此繳交檔未包含 ST 程式碼');
      return;
    }
    const sid = (selectedDetail.student.studentId || selectedDetail.student.name || 'student').replace(
      /[\\/:*?"<>|\s]/g,
      '_'
    );
    const blob = new Blob([selectedDetail.sub.stCode], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${sid}-${selectedDetail.sub.exerciseId.toLowerCase()}.st`;
    a.click();
    URL.revokeObjectURL(a.href);
    onToast(`已下載 ${sid}-${selectedDetail.sub.exerciseId.toLowerCase()}.st`);
  };

  const studentDisplayName = (s: ImportedStudentRecord) => {
    if (s.studentId && s.name) return `${s.studentId} ${s.name}`;
    return s.name || s.studentId || s.sourceFiles[0] || '未具名';
  };

  return (
    <div className="backdrop" onClick={onClose}>
      <div className="drawer-right drawer-admin" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <span>⚙ 教師管理介面</span>
          <button type="button" className="btn btn-sm" onClick={onClose}>關閉</button>
        </div>

        {!isLockedByPin && (
          <div className="admin-tabs" role="tablist" aria-label="教師管理分頁">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'levels'}
              className={`admin-tab-btn ${tab === 'levels' ? 'active' : ''}`}
              onClick={() => setTab('levels')}
            >
              關卡開放
              <span className="admin-tab-badge">{openCount}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'roster'}
              className={`admin-tab-btn ${tab === 'roster' ? 'active' : ''}`}
              onClick={() => setTab('roster')}
            >
              班級名單
              {roster.length > 0 && (
                <span className="admin-tab-badge">{roster.length}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'submissions'}
              className={`admin-tab-btn ${tab === 'submissions' ? 'active' : ''}`}
              onClick={() => setTab('submissions')}
            >
              學生紀錄
              {submissions.length > 0 && (
                <span className="admin-tab-badge ok">{submissions.length}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'account'}
              className={`admin-tab-btn ${tab === 'account' ? 'active' : ''}`}
              onClick={() => setTab('account')}
            >
              帳戶與資訊
            </button>
          </div>
        )}

        <div className="drawer-body">
          {isLockedByPin ? (
            <div className="step-card" style={{ marginTop: 12 }}>
              <div className="step-title">🔒 請輸入教師管理 PIN</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <input
                  type="password"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (pinInput === config.pin) {
                        setUnlocked(true);
                        setPinInput('');
                      } else {
                        onToast('PIN 不正確');
                      }
                    }
                  }}
                  placeholder="輸入設定的 PIN..."
                  style={{ flex: 1, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)' }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    if (pinInput === config.pin) {
                      setUnlocked(true);
                      setPinInput('');
                    } else {
                      onToast('PIN 不正確');
                    }
                  }}
                >
                  解鎖
                </button>
              </div>
              <div style={{ fontSize: 11, color: 'var(--fg-muted)', marginTop: 8 }}>
                ※ 純靜態前端版本，PIN 僅存於本機瀏覽器避免學生誤改。
              </div>
            </div>
          ) : tab === 'levels' ? (
            <>
              <div className="step-card" style={{ background: 'var(--ac-bg)', borderColor: 'var(--ac)' }}>
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  目前開放：{openCount} / {catalog.length} 題
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-sm btn-primary" onClick={copyShareUrl}>
                    🔗 複製課堂開放連結
                  </button>
                  <button type="button" className="btn btn-sm" onClick={exportCfgJson}>匯出設定</button>
                  <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                    匯入設定
                    <input type="file" accept=".json" hidden onChange={importCfgJson} />
                  </label>
                </div>
                <div style={{ fontSize: 11, color: 'var(--fg-muted)', marginTop: 6 }}>
                  免架伺服器：將「課堂開放連結」貼到 LINE / 教學平台，學生手機開啟即自動套用相同關卡、作業橫幅與測驗限制。
                </div>
              </div>

              {/* Classroom Assignment Metadata (B4) */}
              <div className="step-card">
                <div className="step-title">📣 課堂標籤與作業截止提醒（自動帶入 ?cfg= 連結）</div>
                <div className="teacher-form-grid">
                  <input
                    value={config.courseName || ''}
                    onChange={(e) => onChange({ ...config, courseName: e.target.value })}
                    placeholder="課程／班級名稱（例：機電實習 A 班）"
                    className="teacher-input"
                  />
                  <input
                    type="date"
                    value={config.dueDate || ''}
                    onChange={(e) => onChange({ ...config, dueDate: e.target.value })}
                    aria-label="作業截止日期"
                    className="teacher-input"
                  />
                </div>
                <input
                  value={config.assignmentNote || ''}
                  onChange={(e) => onChange({ ...config, assignmentNote: e.target.value })}
                  placeholder="作業提醒（例：完成 B-01、L-01 與 L-02 後匯出歷程檔繳交）"
                  className="teacher-input"
                  style={{ width: '100%', marginTop: 6 }}
                />
              </div>

              {/* Quick + Saved Classroom Presets (B5) */}
              <div className="step-card">
                <div className="step-title">🔖 快速預設與本機課堂範本</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                  <button type="button" className="btn btn-sm" onClick={() => applyPreset('all')}>🌐 全題庫開放</button>
                  <button type="button" className="btn btn-sm" onClick={() => applyPreset('intro')}>🌱 入門課堂</button>
                  <button type="button" className="btn btn-sm" onClick={() => applyPreset('quiz')}>📝 測驗鎖定</button>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSavePreset();
                    }}
                    placeholder="儲存目前勾選為新範本（例：期中實作考）..."
                    className="teacher-input"
                    style={{ flex: 1 }}
                  />
                  <button type="button" className="btn btn-sm btn-primary" onClick={handleSavePreset}>
                    儲存範本
                  </button>
                </div>
                {savedPresets.length > 0 && (
                  <div className="preset-chip-list">
                    {savedPresets.map((pr) => (
                      <div key={pr.id} className="preset-chip">
                        <button
                          type="button"
                          className="preset-chip-apply"
                          onClick={() => handleApplySavedPreset(pr)}
                          title="套用此課堂範本"
                        >
                          📌 {pr.name}
                        </button>
                        <button
                          type="button"
                          className="preset-chip-del"
                          onClick={() => handleDeletePreset(pr.id)}
                          aria-label={`刪除範本 ${pr.name}`}
                          title="刪除此範本"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tier toggles */}
              <div className="step-card">
                <div className="step-title">開放難度分區</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {TIERS.map((t) => (
                    <label key={t.key} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12 }}>
                      <input
                        type="checkbox"
                        checked={config.enabledTiers[t.key]}
                        onChange={(e) =>
                          onChange({
                            ...config,
                            enabledTiers: { ...config.enabledTiers, [t.key]: e.target.checked },
                          })
                        }
                      />
                      {t.label}
                    </label>
                  ))}
                </div>
              </div>

              {/* Mode & Quiz Rules */}
              <div className="step-card">
                <div className="step-title">題型與作答限制</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7, fontSize: 12 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={!config.hideReferenceBtn}
                      onChange={(e) => onChange({ ...config, hideReferenceBtn: !e.target.checked })}
                    />
                    允許學生點「載入參考解」
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={config.allowRefPreview}
                      onChange={(e) => onChange({ ...config, allowRefPreview: e.target.checked })}
                    />
                    允許未過關前「預覽示範」參考動畫
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span>限定題型模式：</span>
                    <select
                      value={config.lockedMode || 'ANY'}
                      onChange={(e) => {
                        const v = e.target.value;
                        onChange({
                          ...config,
                          lockedMode: v === 'LD' || v === 'ST' ? v : null,
                          allowModeSwitch: v === 'ANY',
                        });
                      }}
                      style={{ padding: '3px 6px', borderRadius: 5, border: '1px solid var(--bd)', background: 'var(--surface)' }}
                    >
                      <option value="ANY">自由 LD ⇄ ST 雙向切換</option>
                      <option value="LD">限定 Ladder 階梯圖</option>
                      <option value="ST">限定 ST 程式碼</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* Per-exercise checkboxes */}
              <div className="step-card">
                <div className="step-title">
                  <span>逐題開放清單</span>
                  <span style={{ display: 'flex', gap: 4 }}>
                    <button type="button" className="btn btn-sm" onClick={() => onChange({ ...config, disabledIds: [] })}>全開</button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onChange({ ...config, disabledIds: catalog.map((c) => c.exercise_id) })}
                    >
                      全關
                    </button>
                  </span>
                </div>
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="篩選題號或標題..."
                  style={{ width: '100%', padding: '5px 8px', borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)', marginBottom: 8 }}
                />
                <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {filtered.map((it) => {
                    const tierOn = config.enabledTiers[it.tier];
                    const itemOn = !disabledSet.has(it.exercise_id);
                    return (
                      <label
                        key={it.exercise_id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 6px',
                          borderRadius: 5,
                          background: tierOn && itemOn ? 'var(--surface)' : 'var(--surface-2)',
                          opacity: tierOn ? 1 : 0.55,
                          cursor: 'pointer',
                          fontSize: 11.5,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={itemOn}
                          onChange={() => toggleExercise(it.exercise_id)}
                        />
                        <strong className="mono" style={{ minWidth: 48 }}>{it.exercise_id}</strong>
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</span>
                        <span style={{ fontSize: 10, color: 'var(--fg-muted)' }}>
                          {SCENE_LABELS[it.widget]?.split(' ')[0] || ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </>
          ) : tab === 'roster' ? (
            <>
              <div className="step-card" style={{ background: 'var(--ac-bg)', borderColor: 'var(--ac)' }}>
                <div className="step-title">👥 本機班級名單與未繳交比對（成績冊）</div>
                <div style={{ fontSize: 11.5, color: 'var(--fg-muted)', marginBottom: 8, lineHeight: 1.5 }}>
                  匯入班級 CSV 名單後，系統會自動與「學生紀錄」頁籤中匯入的繳交檔比對學號／姓名，即時標出<strong>未繳交</strong>名單並匯出 Excel 成績總表。
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
                    📥 匯入名單 CSV
                    <input type="file" accept=".csv,.txt" hidden onChange={handleImportRosterCsv} />
                  </label>
                  <button type="button" className="btn btn-sm" onClick={handleDownloadSampleRosterCsv}>
                    📄 範例 CSV
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-ok"
                    disabled={roster.length === 0 && submissions.length === 0}
                    onClick={handleExportGradebookCsv}
                  >
                    📊 匯出成績總表 CSV
                  </button>
                  {roster.length > 0 && !confirmClearRoster && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => setConfirmClearRoster(true)}
                    >
                      清空名單
                    </button>
                  )}
                  {roster.length > 0 && confirmClearRoster && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={handleClearRoster}
                    >
                      確認清空？
                    </button>
                  )}
                </div>
              </div>

              {/* Manual add student form */}
              <form className="step-card" onSubmit={handleAddRosterStudent}>
                <div className="step-title">➕ 新增學生至名單</div>
                <div className="teacher-form-grid">
                  <input
                    value={newStuId}
                    onChange={(e) => setNewStuId(e.target.value)}
                    placeholder="學號（例：B11201001）"
                    className="teacher-input"
                  />
                  <input
                    value={newStuName}
                    onChange={(e) => setNewStuName(e.target.value)}
                    placeholder="姓名（例：王小明）"
                    className="teacher-input"
                  />
                  <input
                    value={newStuGroup}
                    onChange={(e) => setNewStuGroup(e.target.value)}
                    placeholder="組別／班級（選填）"
                    className="teacher-input"
                  />
                  <input
                    value={newStuNote}
                    onChange={(e) => setNewStuNote(e.target.value)}
                    placeholder="備註（選填）"
                    className="teacher-input"
                  />
                </div>
                <button type="submit" className="btn btn-sm btn-primary" style={{ marginTop: 8 }}>
                  加入班級名單
                </button>
              </form>

              {/* Roster Stats & Filter */}
              <div className="progress-dash-chips" style={{ marginBottom: 10 }}>
                <div className="progress-chip">
                  <strong>{gradebook.stats.rosterCount}</strong>
                  <span>名單人數</span>
                </div>
                <div className="progress-chip ok">
                  <strong>{gradebook.stats.submittedCount}</strong>
                  <span>已繳交</span>
                </div>
                <div className="progress-chip er">
                  <strong>{gradebook.stats.missingCount}</strong>
                  <span>未繳交</span>
                </div>
                <div className="progress-chip wn">
                  <strong>{gradebook.stats.avgCompletionPercent}%</strong>
                  <span>班級完成率</span>
                </div>
              </div>

              <div className="teacher-filter-row">
                <input
                  value={rosterQuery}
                  onChange={(e) => setRosterQuery(e.target.value)}
                  placeholder="搜尋學號、姓名或組別..."
                  className="teacher-search-input"
                />
                <div className="roster-filter-pills">
                  <button
                    type="button"
                    className={`btn btn-sm ${rosterFilter === 'all' ? 'btn-primary' : ''}`}
                    onClick={() => setRosterFilter('all')}
                  >
                    全部
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${rosterFilter === 'submitted' ? 'btn-primary' : ''}`}
                    onClick={() => setRosterFilter('submitted')}
                  >
                    已繳
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${rosterFilter === 'missing' ? 'btn-primary' : ''}`}
                    onClick={() => setRosterFilter('missing')}
                  >
                    未繳
                  </button>
                </div>
              </div>

              {filteredRosterRows.length === 0 ? (
                <div className="teacher-empty">
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>
                    {roster.length === 0 ? '尚未建立班級名單' : '沒有符合篩選條件的學生'}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--fg-muted)' }}>
                    {roster.length === 0
                      ? '可點擊上方「匯入名單 CSV」或手動新增，系統會自動核對學生繳交狀態。'
                      : '請嘗試切換篩選條件或清除搜尋關鍵字。'}
                  </div>
                </div>
              ) : (
                <div className="roster-list">
                  {filteredRosterRows.map((row) => (
                    <div key={row.rowKey} className={`roster-row ${row.status}`}>
                      <div className="roster-row-main">
                        <div className="roster-row-title">
                          <strong className="mono">{row.studentId || '無學號'}</strong>
                          <span>{row.name || '未具名'}</span>
                          {row.group && <span className="pill">{row.group}</span>}
                          <span
                            className={`pill ${
                              row.status === 'submitted' ? 'ok' : row.status === 'missing' ? 'er' : 'wn'
                            }`}
                          >
                            {row.status === 'submitted'
                              ? `✓ 已繳 ${row.passedCount}/${row.totalExercises}`
                              : row.status === 'missing'
                                ? '✕ 未繳交'
                                : `＋名單外 ${row.passedCount}/${row.totalExercises}`}
                          </span>
                        </div>
                        <div className="roster-row-sub">
                          {row.status !== 'missing'
                            ? `完成率 ${row.completionPercent}% · 最後繳交 ${formatReportTimestamp(row.lastSubmittedAt)}`
                            : row.note || '尚未匯入此學生的繳交檔'}
                        </div>
                      </div>
                      {row.status !== 'extra' && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          onClick={() => handleRemoveRosterStudent(row.studentId, row.name)}
                          title="從名單移除"
                          aria-label={`移除 ${row.studentId || row.name}`}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : tab === 'submissions' ? (
            <>
              <div
                className={`teacher-dropzone ${dragOver ? 'drag-over' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  void handleBatchFiles(e.dataTransfer.files);
                }}
              >
                <div className="teacher-dropzone-title">📥 批次匯入學生繳交檔</div>
                <div className="teacher-dropzone-sub">
                  可一次多選或拖放學生的 <code>.plcedu.json</code>（單題）與 <code>.plcedu-portfolio.json</code>（完整歷程包），自動合併成班級檢核矩陣。
                </div>
                <div className="teacher-dropzone-actions">
                  <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
                    選擇多個 JSON 檔
                    <input
                      type="file"
                      accept=".json"
                      multiple
                      hidden
                      onChange={(e) => {
                        if (e.target.files) void handleBatchFiles(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={submissions.length === 0}
                    onClick={handleExportMatrixCsv}
                  >
                    匯出矩陣 CSV
                  </button>
                  {submissions.length > 0 && !confirmClearSubs && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => setConfirmClearSubs(true)}
                    >
                      清除紀錄
                    </button>
                  )}
                  {submissions.length > 0 && confirmClearSubs && (
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={handleClearSubmissions}
                    >
                      確認清除？
                    </button>
                  )}
                </div>
                {importNote && <div className="teacher-import-note">{importNote}</div>}
              </div>

              {submissions.length === 0 ? (
                <div className="teacher-empty">
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>尚未匯入任何學生繳交紀錄</div>
                  <div style={{ fontSize: 11.5, color: 'var(--fg-muted)', lineHeight: 1.55 }}>
                    請學生在「練習題庫 → 學習進度總覽」點選「匯出歷程」，或在「即時測試」點選「匯出 JSON」後繳交，即可在此批次彙整並檢視每位學生的程式碼與通過狀態。
                  </div>
                </div>
              ) : (
                <>
                  <div className="progress-dash-chips" style={{ marginBottom: 10 }}>
                    <div className="progress-chip">
                      <strong>{matrix.stats.studentCount}</strong>
                      <span>學生數</span>
                    </div>
                    <div className="progress-chip">
                      <strong>{matrix.stats.fileCount}</strong>
                      <span>匯入檔數</span>
                    </div>
                    <div className="progress-chip ok">
                      <strong>{matrix.stats.avgPassedPerStudent}</strong>
                      <span>平均通過</span>
                    </div>
                    <div className="progress-chip wn">
                      <strong>{matrix.stats.completionPercent}%</strong>
                      <span>矩陣通過率</span>
                    </div>
                  </div>

                  <div className="teacher-filter-row">
                    <input
                      value={subQuery}
                      onChange={(e) => setSubQuery(e.target.value)}
                      placeholder="搜尋學號、姓名或班級..."
                      className="teacher-search-input"
                    />
                    <button
                      type="button"
                      className={`btn btn-sm ${onlySubmittedCols ? 'btn-primary' : ''}`}
                      onClick={() => setOnlySubmittedCols((v) => !v)}
                    >
                      {onlySubmittedCols ? '僅有繳交題目' : '顯示全部開放題'}
                    </button>
                  </div>

                  <div className="teacher-matrix-wrap">
                    <table className="teacher-matrix" aria-label="學生與關卡繳交矩陣">
                      <thead>
                        <tr>
                          <th className="sticky-col">學生</th>
                          <th className="center-col">通過</th>
                          {matrix.exerciseIds.map((eid) => (
                            <th key={eid} className="mono center-col" title={catalogById.get(eid)?.title || eid}>
                              {eid}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {filteredStudents.length === 0 ? (
                          <tr>
                            <td colSpan={matrix.exerciseIds.length + 2} style={{ textAlign: 'center', padding: 14, color: 'var(--fg-muted)' }}>
                              找不到符合搜尋條件的學生。
                            </td>
                          </tr>
                        ) : (
                          filteredStudents.map((stu) => {
                            const passedCnt = matrix.exerciseIds.filter((eid) => stu.exercises[eid]?.passed).length;
                            return (
                              <tr key={stu.studentKey}>
                                <td className="sticky-col">
                                  <div className="matrix-stu-name">{studentDisplayName(stu)}</div>
                                  <div className="matrix-stu-sub">
                                    {stu.className || '未填班級'} · {stu.sourceFiles.length} 檔
                                  </div>
                                </td>
                                <td className="center-col mono" style={{ fontWeight: 700 }}>
                                  {passedCnt}/{matrix.exerciseIds.length}
                                </td>
                                {matrix.exerciseIds.map((eid) => {
                                  const sub = stu.exercises[eid];
                                  const isSel =
                                    selectedCell?.studentKey === stu.studentKey &&
                                    selectedCell?.exerciseId === eid;
                                  if (!sub) {
                                    return (
                                      <td key={eid} className="center-col">
                                        <span className="matrix-cell-empty" title="未繳交">—</span>
                                      </td>
                                    );
                                  }
                                  return (
                                    <td key={eid} className="center-col">
                                      <button
                                        type="button"
                                        className={`matrix-cell-btn ${sub.passed ? 'ok' : 'wn'} ${isSel ? 'selected' : ''}`}
                                        onClick={() => setSelectedCell({ studentKey: stu.studentKey, exerciseId: eid })}
                                        title={`${studentDisplayName(stu)} · ${eid}（${sub.passed ? '已通過' : '進行中'}，點此檢視程式）`}
                                      >
                                        {sub.passed ? '✓' : '△'}
                                      </button>
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {selectedDetail && (
                    <div className="teacher-detail-card">
                      <div className="teacher-detail-head">
                        <div>
                          <div className="teacher-detail-title">
                            <span className="mono">{selectedDetail.sub.exerciseId}</span>
                            <span>{selectedDetail.meta?.title || ''}</span>
                            <span className={`pill ${selectedDetail.sub.passed ? 'ok' : 'wn'}`}>
                              {selectedDetail.sub.passed ? '已通過' : '進行中'}
                            </span>
                          </div>
                          <div className="teacher-detail-meta">
                            {studentDisplayName(selectedDetail.student)}
                            {selectedDetail.student.className ? ` · ${selectedDetail.student.className}` : ''}
                            {` · ${selectedDetail.sub.authorMode}`}
                            {selectedDetail.sub.bestStepsTotal > 0
                              ? ` · 最佳 ${selectedDetail.sub.bestStepsPassed}/${selectedDetail.sub.bestStepsTotal} 步`
                              : ''}
                            {selectedDetail.sub.bestCoveragePercent !== null
                              ? ` · 覆蓋 ${selectedDetail.sub.bestCoveragePercent}%`
                              : ''}
                            {` · ${formatReportTimestamp(selectedDetail.sub.submittedAt)}`}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setSelectedCell(null)}
                        >
                          收合
                        </button>
                      </div>

                      <div className="teacher-detail-actions">
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={!selectedDetail.sub.stCode}
                          onClick={copySelectedSt}
                        >
                          複製 ST
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={!selectedDetail.sub.stCode}
                          onClick={downloadSelectedSt}
                        >
                          下載 .st
                        </button>
                        <span className="teacher-src-file" title={selectedDetail.sub.sourceFile}>
                          來源：{selectedDetail.sub.sourceFile}
                        </span>
                      </div>

                      {selectedDetail.sub.stCode.trim() ? (
                        <pre className="teacher-code-pre">{selectedDetail.sub.stCode}</pre>
                      ) : (
                        <div className="teacher-code-empty">
                          此檔案未含 ST 程式碼（{selectedDetail.sub.ldIr ? '僅含 Ladder JSON 結構' : '空白草稿'}）。
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <div className="step-card" style={{ borderColor: 'var(--ac)', background: 'var(--ac-bg)' }}>
                <div className="step-title">🌐 目前架構：GitHub Pages 純靜態（Local-First）</div>
                <div style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--fg)' }}>
                  本教學空間目前無後端伺服器，所有學生身分、練習草稿、歷程與教師匯入紀錄皆保存在<strong>本機瀏覽器</strong>（透過統一 <code>storageAdapter.ts</code> 抽象層）。
                </div>
                <div style={{ fontSize: 11.5, lineHeight: 1.55, color: 'var(--fg-muted)', marginTop: 6 }}>
                  ※ 程式架構已預留 <code>RemoteStorageSyncAdapter</code> 介面，未來若要升級為跨裝置學生帳戶／雲端班級成績冊，可直接選配接入 Firebase、Google Cloud 或自架 FastAPI，無需重寫前端介面。
                </div>
              </div>

              {/* Optional local PIN */}
              <div className="step-card">
                <div className="step-title">🔑 本機管理 PIN（選填）</div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    type="password"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="留空表示不設密碼"
                    style={{ flex: 1, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--bd)', background: 'var(--surface)' }}
                  />
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      onChange({ ...config, pin: newPin.trim() });
                      setUnlocked(true);
                      onToast(newPin.trim() ? '已設定本機管理 PIN' : '已清除管理 PIN');
                    }}
                  >
                    儲存
                  </button>
                  {config.pin && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        setNewPin('');
                        onChange({ ...config, pin: '' });
                        setUnlocked(true);
                        onToast('已清除管理 PIN');
                      }}
                    >
                      清除
                    </button>
                  )}
                </div>
                <div style={{ fontSize: 11, color: 'var(--fg-muted)', marginTop: 6 }}>
                  僅供防止課堂公用電腦誤觸修改開放設定，非伺服器級安全驗證。
                </div>
              </div>

              <div className="step-card">
                <div className="step-title">💾 本機儲存狀態總覽</div>
                <div className="info-kv-grid">
                  <div className="info-kv-cell">
                    <span>學生身分</span>
                    <strong>{localSummary?.hasProfile ? localSummary.profileLabel : '未設定'}</strong>
                  </div>
                  <div className="info-kv-cell">
                    <span>自動存檔草稿</span>
                    <strong className="mono">{localSummary?.draftCount ?? 0} 題</strong>
                  </div>
                  <div className="info-kv-cell">
                    <span>已過關／有紀錄</span>
                    <strong className="mono">
                      {localSummary?.passedCount ?? 0} / {localSummary?.historyCount ?? 0} 題
                    </strong>
                  </div>
                  <div className="info-kv-cell">
                    <span>班級名單人數</span>
                    <strong className="mono">{roster.length} 位</strong>
                  </div>
                  <div className="info-kv-cell">
                    <span>已匯入繳交學生</span>
                    <strong className="mono">{submissions.length} 位</strong>
                  </div>
                  <div className="info-kv-cell">
                    <span>已存課堂範本</span>
                    <strong className="mono">{savedPresets.length} 組</strong>
                  </div>
                </div>
              </div>

              <div className="step-card">
                <div className="step-title">📌 課堂工作流程建議</div>
                <ol style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 12, lineHeight: 1.65, color: 'var(--fg-muted)' }}>
                  <li>在「關卡開放」填寫課程名稱／截止日並勾選本週題目，複製 <code>?cfg=</code> 連結發送給學生（亦可存成課堂範本重複使用）。</li>
                  <li>在「班級名單」匯入班級 CSV 名單；學生練習完成後可至「題庫 → 學習進度總覽」匯出 <code>.plcedu-portfolio.json</code> 繳交。</li>
                  <li>教師在「學生紀錄」批次拖放所有繳交檔，即可於「班級名單」一眼揪出未繳交名單並匯出 Excel 成績總表 CSV。</li>
                </ol>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default TeacherAdminDrawer;

