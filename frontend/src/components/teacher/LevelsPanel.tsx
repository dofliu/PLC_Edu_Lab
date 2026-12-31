import React, { useMemo, useRef, useState } from 'react';
import type { ExerciseCatalogItem, TeacherConfig, TeacherPreset } from '../../types/plc';
import { useViewport } from '../../hooks/useViewport';
import { TIERS, openExercises, shortTitle } from '../../utils/progress';
import { normalizeTeacherConfig } from '../../utils/storageAdapter';
import { DEFAULT_TEACHER_CONFIG, describeRules, encodeTeacherConfig, getDueDateBadge } from '../../utils/teacherConfig';
import { SearchIcon } from '../Icons';
import { ConfirmButton, FileButton, Lever, LeverSwitch, Segments, downloadText } from './parts';
import { currentLang, tr } from '../../i18n';

interface Props {
  catalog: ExerciseCatalogItem[];
  config: TeacherConfig;
  presets: TeacherPreset[];
  onPresets: (next: TeacherPreset[]) => void;
  onChange: (next: TeacherConfig) => void;
  onToast: (msg: string) => void;
}

const MODES = [
  ['ANY', tr('都可以')],
  ['LD', tr('只用階梯圖')],
  ['ST', tr('只用 ST')],
] as const;

/** 一鍵設定。課程名稱、截止日與提醒是老師打的字，不會被蓋掉。 */
const QUICK: { name: string; note: string; patch: Partial<TeacherConfig> }[] = [
  {
    name: tr('全題庫開放'),
    note: tr('全部題目，不限作答方式'),
    patch: {
      enabledTiers: DEFAULT_TEACHER_CONFIG.enabledTiers,
      disabledIds: [],
      allowRefPreview: true,
      hideReferenceBtn: false,
      allowModeSwitch: true,
      lockedMode: null,
    },
  },
  {
    name: tr('入門課堂'),
    note: tr('只開元件練習、暖身、基礎與除錯，看得到參考解'),
    patch: {
      enabledTiers: { element: true, warmup: true, basic: true, debug: true, intermediate: false, advanced: false },
      disabledIds: [],
      allowRefPreview: true,
      hideReferenceBtn: false,
      allowModeSwitch: true,
      lockedMode: null,
    },
  },
  { name: tr('測驗'), note: tr('題目不變，收起參考解與示範'), patch: { allowRefPreview: false, hideReferenceBtn: true } },
];

export const LevelsPanel: React.FC<Props> = ({ catalog, config, presets, onPresets, onChange, onToast }) => {
  const view = useViewport();
  const [query, setQuery] = useState('');
  const [presetName, setPresetName] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const urlRef = useRef<HTMLInputElement | null>(null);

  const off = useMemo(() => new Set(config.disabledIds), [config.disabledIds]);
  const openCount = useMemo(() => openExercises(catalog, config).length, [catalog, config]);
  const set = (patch: Partial<TeacherConfig>) => {
    setManualUrl('');
    onChange({ ...config, ...patch });
  };
  const due = getDueDateBadge(config.dueDate);

  const q = query.trim().toLowerCase();
  const tiers = TIERS.map((t) => {
    const all = catalog.filter((x) => x.tier === t.key);
    return { ...t, all, list: q ? all.filter((x) => `${x.exercise_id} ${x.title}`.toLowerCase().includes(q)) : all };
  }).filter((t) => t.list.length > 0);

  const toggle = (id: string) => {
    const next = new Set(off);
    if (!next.delete(id)) next.add(id);
    set({ disabledIds: [...next] });
  };

  const copyLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}?cfg=${encodeTeacherConfig(config)}&lang=${currentLang()}`;
    try {
      await navigator.clipboard.writeText(url);
      onToast(tr('已複製課堂連結，貼給學生就能用'));
    } catch {
      setManualUrl(url);
      onToast(tr('瀏覽器不允許自動複製，請從下方手動複製'));
      window.setTimeout(() => urlRef.current?.select(), 0);
    }
  };

  const importConfig = async ([file]: File[]) => {
    try {
      const raw = JSON.parse(await file.text());
      // 學生的繳交檔也是 .json，沒有開放設定的檔案不能當成「全部開放」
      const next = raw?.enabledTiers || raw?.disabledIds ? normalizeTeacherConfig(raw) : null;
      if (!next) throw new Error('not a config');
      set({ ...next, pin: config.pin || '' });
      onToast(tr('已匯入課堂設定'));
    } catch {
      onToast(tr('這不是課堂設定檔，請選擇匯出過的 .json'));
    }
  };

  const savePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const name = presetName.trim().slice(0, 60);
    if (!name) {
      onToast(tr('請先輸入範本名稱，例如「第 1 週暖身」'));
      return;
    }
    const { pin: _pin, ...safe } = config;
    const old = presets.find((p) => p.name === name);
    const item: TeacherPreset = {
      id: old?.id ?? `preset-${Date.now().toString(36)}`,
      name,
      updatedAt: new Date().toISOString(),
      config: safe,
    };
    onPresets(old ? presets.map((p) => (p === old ? item : p)) : [item, ...presets]);
    setPresetName('');
    onToast(old ? tr('已更新範本「{0}」', name) : tr('已儲存範本「{0}」', name));
  };

  return (
    <>
      <div className="tc-levels">
        <div className="tc-side">
          <section className="tc-form" aria-labelledby="tc-task">
            <h2 id="tc-task">{tr('這次的課堂')}</h2>
            <label>
              <span>{tr('課程或班級')}</span>
              <input
                value={config.courseName || ''}
                maxLength={80}
                placeholder={tr('機電實習 A 班')}
                onChange={(e) => set({ courseName: e.target.value })}
              />
            </label>
            <label>
              <span>{tr('截止日')} {due?.note && <em className={due.tone}>{due.note}</em>}</span>
              <input type="date" value={config.dueDate || ''} onChange={(e) => set({ dueDate: e.target.value })} />
            </label>
            <label>
              <span>{tr('給學生的提醒')}</span>
              <textarea
                rows={2}
                value={config.assignmentNote || ''}
                maxLength={160}
                placeholder={tr('完成 B-01、L-01 後匯出歷程檔繳交')}
                onChange={(e) => set({ assignmentNote: e.target.value.replace(/\n/g, ' ') })}
              />
            </label>
          </section>

          <section aria-labelledby="tc-rules">
            <h2 id="tc-rules">{tr('作答規則')}</h2>
            <LeverSwitch on={!config.hideReferenceBtn} onToggle={() => set({ hideReferenceBtn: !config.hideReferenceBtn })}>
              {tr('可以載入參考解')}
            </LeverSwitch>
            <LeverSwitch on={config.allowRefPreview} onToggle={() => set({ allowRefPreview: !config.allowRefPreview })}>
              {tr('可以看參考解示範動畫')}
            </LeverSwitch>
            <Segments
              label={tr('作答方式')}
              value={config.lockedMode || 'ANY'}
              options={MODES}
              onChange={(v) => set({ lockedMode: v === 'ANY' ? null : v, allowModeSwitch: v === 'ANY' })}
            />
          </section>

          {/* 手機先收起來，題目才不會被推到太下面 */}
          <details className="tc-more" open={view !== 'phone'}>
            <summary>
              <h2>{tr('範本')}</h2>
            </summary>
            <ul className="tc-presets">
              {QUICK.map((p) => (
                <li key={p.name}>
                  <button
                    type="button"
                    onClick={() => {
                      set(p.patch);
                      onToast(tr('已套用「{0}」', p.name));
                    }}
                  >
                    <b>{p.name}</b>
                    <small>{p.note}</small>
                  </button>
                </li>
              ))}
              {presets.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      set(p.config);
                      onToast(tr('已套用範本「{0}」', p.name));
                    }}
                  >
                    <b>{p.name}</b>
                    <small>
                      {tr('{0} 題，{1}', openExercises(catalog, p.config).length, describeRules(p.config).join(tr('、')))}
                    </small>
                  </button>
                  <ConfirmButton
                    className="tc-quiet"
                    confirm={tr('確定刪除')}
                    label={tr('刪除範本 {0}', p.name)}
                    onConfirm={() => {
                      onPresets(presets.filter((x) => x.id !== p.id));
                      onToast(tr('已刪除範本「{0}」', p.name));
                    }}
                  >
                    {tr('刪除')}
                  </ConfirmButton>
                </li>
              ))}
            </ul>
            <form className="tc-inline" onSubmit={savePreset}>
              <input
                value={presetName}
                maxLength={60}
                aria-label={tr('範本名稱')}
                placeholder={tr('把目前設定存成範本')}
                onChange={(e) => setPresetName(e.target.value)}
              />
              <button type="submit" className="btn-plain">
                {tr('儲存')}
              </button>
            </form>
            <div className="tc-inline">
              <button
                type="button"
                className="btn-plain"
                onClick={() => {
                  downloadText('plcedu-classroom-config.json', JSON.stringify({ ...config, pin: '' }, null, 2), 'application/json');
                  onToast(tr('已下載課堂設定檔'));
                }}
              >
                {tr('匯出設定檔')}
              </button>
              <FileButton accept=".json" onFiles={importConfig}>
                {tr('匯入設定檔')}
              </FileButton>
            </div>
          </details>
        </div>

        <section className="tc-board" aria-labelledby="tc-board">
          <div className="tc-head">
            <div>
              <h2 id="tc-board">{tr('開放題目')}</h2>
              <p>{tr('撥上去就開放。主開關關掉，整區都不開放。這台電腦的題庫會跟著改。')}</p>
            </div>
            <div className="tc-tools">
              <label className="hm-search">
                <SearchIcon size={18} />
                <span className="sr-only">{tr('搜尋題目')}</span>
                <input type="search" value={query} placeholder={tr('題號或標題')} onChange={(e) => setQuery(e.target.value)} />
              </label>
              <button
                type="button"
                className="btn-plain"
                onClick={() => set({ disabledIds: [], enabledTiers: DEFAULT_TEACHER_CONFIG.enabledTiers })}
              >
                {tr('全開')}
              </button>
              <button type="button" className="btn-plain" onClick={() => set({ disabledIds: catalog.map((x) => x.exercise_id) })}>
                {tr('全關')}
              </button>
            </div>
          </div>

          {tiers.length === 0 && <p className="hm-note">{catalog.length === 0 ? tr('載入題庫中…') : tr('找不到符合的題目。')}</p>}
          {tiers.map((t) => {
            const live = config.enabledTiers[t.key];
            const n = live ? t.all.filter((x) => !off.has(x.exercise_id)).length : 0;
            return (
              <section key={t.key} className={`tc-feed ${live ? 'live' : ''}`} aria-label={t.name}>
                <button
                  type="button"
                  role="switch"
                  aria-checked={live}
                  aria-label={tr('{0}主開關', t.name)}
                  className="tc-main"
                  onClick={() => set({ enabledTiers: { ...config.enabledTiers, [t.key]: !live } })}
                >
                  <Lever on={live} />
                  <span>
                    <b>{t.name}</b>
                    <small>{live ? t.note : tr('主開關關著，這一區不開放')}</small>
                  </span>
                  <em>
                    {tr('{0} / {1} 題', n, t.all.length)}
                  </em>
                </button>
                <div className="tc-branches">
                  {t.list.map((x) => {
                    const on = !off.has(x.exercise_id);
                    return (
                      <button
                        key={x.exercise_id}
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={`${x.exercise_id} ${x.title}`}
                        title={x.title}
                        className={`tc-breaker ${on && live ? 'live' : ''}`}
                        onClick={() => toggle(x.exercise_id)}
                      >
                        <Lever on={on} live={on && live} />
                        <span>
                          <b>{x.exercise_id}</b>
                          <small>{shortTitle(x.title)}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </section>
      </div>

      <div className="tc-link" role="region" aria-label={tr('課堂連結')}>
        <div>
          <p>
            <b>{openCount > 0 ? tr('開放 {0} 題', openCount) : tr('目前沒有開放題目')}</b>
            <span>{[...describeRules(config), due?.text].filter(Boolean).join(tr('　'))}</span>
          </p>
          <button type="button" onClick={copyLink} disabled={openCount === 0}>
            {tr('複製課堂連結')}
          </button>
          {manualUrl && <input ref={urlRef} readOnly value={manualUrl} aria-label={tr('課堂連結')} onFocus={(e) => e.target.select()} />}
        </div>
      </div>
    </>
  );
};
