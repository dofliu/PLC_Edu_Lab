import React, { useEffect, useMemo, useState } from 'react';
import type { ExerciseCatalogItem, ImportedStudentRecord, RosterStudent, TeacherConfig, TeacherPreset } from '../../types/plc';
import { openExercises } from '../../utils/progress';
import type { TeacherTab } from '../../utils/route';
import { storageAdapter } from '../../utils/storageAdapter';
import { BackIcon, LockIcon } from '../Icons';
import { MoreMenu, type MenuItem } from '../MoreMenu';
import { DevicePanel, type LocalStorageSummary } from './DevicePanel';
import { LevelsPanel } from './LevelsPanel';
import { RecordsPanel } from './RecordsPanel';
import { RosterPanel } from './RosterPanel';
import { tr } from '../../i18n';

interface Props {
  tab: TeacherTab;
  onTab: (tab: TeacherTab) => void;
  /** 進來之前所在的頁面 */
  back: { href: string; label: string };
  menu: MenuItem[][];
  catalog: ExerciseCatalogItem[];
  config: TeacherConfig;
  local: LocalStorageSummary;
  onChange: (next: TeacherConfig) => void;
  onToast: (msg: string) => void;
}

const TABS: [TeacherTab, string][] = [
  ['levels', tr('關卡開放')],
  ['roster', tr('班級名單')],
  ['records', tr('學生紀錄')],
  ['device', tr('本機資訊')],
];

export const TeacherPage: React.FC<Props> = ({ tab, onTab, back, menu, catalog, config, local, onChange, onToast }) => {
  const [unlocked, setUnlocked] = useState(!config.pin);
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const [presets, setPresets] = useState<TeacherPreset[]>(() => storageAdapter.loadTeacherPresets());
  const [roster, setRoster] = useState<RosterStudent[]>(() => storageAdapter.loadRoster());
  const [submissions, setSubmissions] = useState<ImportedStudentRecord[]>(() => storageAdapter.loadTeacherSubmissions());
  const [recordQuery, setRecordQuery] = useState('');

  const openCatalog = useMemo(() => openExercises(catalog, config), [catalog, config]);
  const openIds = useMemo(() => openCatalog.map((x) => x.exercise_id), [openCatalog]);
  const counts: Record<TeacherTab, number | null> = {
    levels: openCatalog.length,
    roster: roster.length || null,
    records: submissions.length || null,
    device: null,
  };

  useEffect(() => {
    document.title = tr('教師管理｜PLC Edu Lab');
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  const saveRoster = (next: RosterStudent[]) => {
    setRoster(next);
    storageAdapter.saveRoster(next);
  };
  const saveSubmissions = (next: ImportedStudentRecord[]) => {
    setSubmissions(next);
    if (next.length > 0) storageAdapter.saveTeacherSubmissions(next);
    else storageAdapter.clearTeacherSubmissions();
  };

  return (
    <div className="tc">
      <header className="tc-top">
        <div className="ws-top">
          <a className="ws-back" href={back.href} aria-label={back.label}>
            <BackIcon />
            <span>{back.label}</span>
          </a>
          <h1>{tr('教師管理')}</h1>
          <MoreMenu groups={menu} />
        </div>
        {unlocked && (
          <nav className="tc-tabs" aria-label={tr('教師管理')}>
            {TABS.map(([key, name]) => (
              <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => onTab(key)}>
                {name}
                {counts[key] !== null && <small>{counts[key]}</small>}
              </button>
            ))}
          </nav>
        )}
      </header>

      <main className="tc-body">
        {!unlocked ? (
          <form
            className="tc-lock"
            onSubmit={(e) => {
              e.preventDefault();
              if (pin === config.pin) setUnlocked(true);
              else setWrong(true);
            }}
          >
            <LockIcon size={30} />
            <h2>
              <label htmlFor="tc-unlock">{tr('輸入管理 PIN')}</label>
            </h2>
            <div className="tc-inline">
              <input
                id="tc-unlock"
                type="password"
                autoFocus
                autoComplete="current-password"
                value={pin}
                aria-invalid={wrong}
                aria-describedby="tc-unlock-note"
                onChange={(e) => {
                  setPin(e.target.value);
                  setWrong(false);
                }}
              />
              <button type="submit" className="tc-primary">
                {tr('解鎖')}
              </button>
            </div>
            <p id="tc-unlock-note" role={wrong ? 'alert' : undefined} className={wrong ? 'wrong' : ''}>
              {wrong ? tr('PIN 不對，請再試一次。') : tr('這是在這台電腦上設定的 PIN。')}
            </p>
          </form>
        ) : tab === 'levels' ? (
          <LevelsPanel
            catalog={catalog}
            config={config}
            presets={presets}
            onPresets={(next) => {
              setPresets(next);
              storageAdapter.saveTeacherPresets(next);
            }}
            onChange={onChange}
            onToast={onToast}
          />
        ) : tab === 'roster' ? (
          <RosterPanel
            roster={roster}
            submissions={submissions}
            exerciseIds={openIds}
            onRoster={saveRoster}
            onOpenRecord={(s) => {
              setRecordQuery(s.studentId || s.name);
              onTab('records');
            }}
            onToast={onToast}
          />
        ) : tab === 'records' ? (
          <RecordsPanel
            submissions={submissions}
            catalog={catalog}
            openCatalog={openCatalog}
            query={recordQuery}
            onQuery={setRecordQuery}
            onSubmissions={saveSubmissions}
            onToast={onToast}
          />
        ) : (
          <DevicePanel
            config={config}
            local={local}
            rosterCount={roster.length}
            submissionCount={submissions.length}
            presetCount={presets.length}
            onChange={onChange}
            onToast={onToast}
          />
        )}
      </main>
      <footer className="ws-safety">{tr('非安全等級教學模擬，勿用於真實急停與安全控制')}</footer>
    </div>
  );
};

export default TeacherPage;
