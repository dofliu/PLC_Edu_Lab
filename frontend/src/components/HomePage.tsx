import React, { useEffect, useMemo, useState } from 'react';
import type { ExerciseCatalogItem, StudentProfile, TeacherConfig } from '../types/plc';
import { useBreakpoint } from '../hooks/useViewport';
import type { SceneId } from '../iso/scenes';
import {
  TIERS,
  exerciseStatus,
  openExercises,
  pickResume,
  shortTitle,
  type ProgressSource,
  type TierKey,
} from '../utils/progress';
import { formatStudentLabel, hasStudentIdentity } from '../utils/studentStorage';
import { getDueDateBadge } from '../utils/teacherConfig';
import { ArrowIcon, BrandMark, PersonIcon, SearchIcon } from './Icons';
import { IsoStage } from './IsoStage';
import { MoreMenu, type MenuItem } from './MoreMenu';
import { gap, otherLang, switchLang, tr } from '../i18n';

interface Props {
  catalog: ExerciseCatalogItem[];
  catalogState: 'loading' | 'ready' | 'error';
  config: TeacherConfig;
  progress: ProgressSource;
  profile: StudentProfile;
  menu: MenuItem[][];
  onRetry: () => void;
  onOpenExercise: (id: string) => void;
  onOpenSandbox: () => void;
  onOpenProfile: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onPrintReport: () => void;
}

type Filter = 'all' | 'todo' | 'passed';

const HERO: { scene: SceneId; id: string; name: string; tone: 'light' | 'dark' }[] = [
  { scene: 'conveyor', id: 'BM-06', name: tr('輸送帶分揀'), tone: 'light' },
  { scene: 'elevator', id: 'BM-13', name: tr('三層樓電梯'), tone: 'light' },
  { scene: 'tank', id: 'BM-05', name: tr('水塔液位'), tone: 'dark' },
  { scene: 'crossing', id: 'L-04', name: tr('鐵路平交道'), tone: 'dark' },
  { scene: 'motor', id: 'B-01', name: tr('馬達啟停'), tone: 'dark' },
];

const COLUMNS = [
  ['(max-width: 559px)', 2],
  ['(max-width: 859px)', 3],
  ['(max-width: 1139px)', 4],
] as const;
const NARROW = [['(max-width: 719px)', true]] as const;

const STATUS_TEXT = { passed: tr('已通過'), doing: tr('進行中'), todo: tr('尚未開始') } as const;
const CTA_TEXT = { passed: tr('再練一次'), doing: tr('繼續練習'), todo: tr('開始練習') } as const;

/** 練習階梯上的一個接點：左側有電才輪得到這題，通過就把電往右送 */
const Rung: React.FC<{ powered: boolean; passed: boolean; current: boolean }> = ({ powered, passed, current }) => (
  <span className={`hm-wire ${powered ? 'in-on' : ''} ${passed ? 'out-on' : ''} ${current ? 'current' : ''}`} aria-hidden="true">
    <i className="hm-lead" />
    <svg width="30" height="34" viewBox="0 0 30 34">
      <path className="w-in" d="M0 17h8" />
      <path className="w-out" d="M22 17h8" />
      <rect x="8" y="3" width="14" height="28" />
      <path className="bars" d="M8 3v28M22 3v28" />
    </svg>
    <i className="hm-tail" />
  </span>
);

export const HomePage: React.FC<Props> = ({
  catalog,
  catalogState,
  config,
  progress,
  profile,
  menu,
  onRetry,
  onOpenExercise,
  onOpenSandbox,
  onOpenProfile,
  onExportJson,
  onExportCsv,
  onPrintReport,
}) => {
  const cols = useBreakpoint<number>(COLUMNS, 6);
  const narrow = useBreakpoint<boolean>(NARROW, false);
  const [heroId, setHeroId] = useState(HERO[0].id);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const open = useMemo(() => openExercises(catalog, config), [catalog, config]);
  const resume = useMemo(() => pickResume(open, progress), [open, progress]);
  const status = useMemo(
    () => Object.fromEntries(open.map((x) => [x.exercise_id, exerciseStatus(x.exercise_id, progress)])),
    [open, progress]
  );
  const [selected, setSelected] = useState<string | null>(null);
  const selectedId = selected ?? resume?.item.exercise_id ?? null;
  const [openTiers, setOpenTiers] = useState<Partial<Record<TierKey, boolean>>>({});

  const passedCount = open.filter((x) => status[x.exercise_id] === 'passed').length;
  const doingCount = open.filter((x) => status[x.exercise_id] === 'doing').length;
  const attempts = open.reduce((n, x) => n + (progress.history[x.exercise_id]?.attempts ?? 0), 0);

  const q = query.trim().toLowerCase();
  const matches = (x: ExerciseCatalogItem) =>
    (filter === 'all' || (filter === 'passed') === (status[x.exercise_id] === 'passed')) &&
    (!q || `${x.exercise_id} ${x.title} ${x.tags.join(' ')}`.toLowerCase().includes(q));

  const hero = HERO.find((h) => h.id === heroId) || HERO[0];
  const heroOpen = open.some((x) => x.exercise_id === hero.id);
  const due = getDueDateBadge(config.dueDate);
  const hasClass = Boolean(config.courseName || config.assignmentNote || config.dueDate);
  const hasProfile = hasStudentIdentity(profile);

  const visibleTiers = TIERS.map((t) => ({ ...t, all: open.filter((x) => x.tier === t.key) }))
    .map((t) => ({ ...t, list: t.all.filter(matches) }))
    .filter((t) => t.list.length > 0);

  // 篩選後選到的題目不在畫面上時，不顯示上一次的詳細列
  const selectedItem = open.find((x) => x.exercise_id === selectedId && matches(x));

  useEffect(() => {
    document.title = tr('PLC Edu Lab — IEC 61131-3 ST + Ladder 互動訓練空間');
  }, []);

  return (
    <div className="home">
      <section className={`hm-hero hero-${hero.scene} ${hero.tone}`}>
        <header className="hm-top">
          <a className="hm-brand" href="#/">
            <BrandMark />
            PLC Edu Lab
          </a>
          <nav aria-label={tr('主選單')}>
            <a href="#/" aria-current="page">
              {tr('題庫')}
            </a>
            <a
              href="#/sandbox"
              onClick={(e) => {
                e.preventDefault();
                onOpenSandbox();
              }}
            >
              {tr('自由沙盒')}
            </a>
            <button type="button" className="hm-lang" lang={otherLang().lang === 'en' ? 'en' : 'zh-Hant'} title={otherLang().hint} onClick={() => switchLang(otherLang().lang)}>
              {otherLang().label}
            </button>
          </nav>
          <button type="button" className="hm-profile" onClick={onOpenProfile} aria-label={tr('學生身分卡')}>
            <PersonIcon size={18} />
            <span>{hasProfile ? formatStudentLabel(profile) : tr('學生身分')}</span>
          </button>
          <MoreMenu groups={menu} />
        </header>

        <div className="hm-lead-in">
          <div className="hm-copy">
            <h1>
              {tr('寫一條階梯，')}
              <br />
              {tr('讓機台動起來。')}
            </h1>
            <p>
              {catalog.length || 45} {tr('道 IEC 61131-3 練習，Ladder 與 ST 即時互轉。打開瀏覽器就能編譯、測試，機台由你寫的程式驅動。')}
            </p>
            <div className="hm-actions">
              {resume && (
                <button type="button" className="hm-primary" onClick={() => onOpenExercise(resume.item.exercise_id)}>
                  {resume.status === 'passed' ? tr('複習') : resume.status === 'doing' ? tr('繼續') : tr('開始')} {resume.item.exercise_id}{' '}
                  {shortTitle(resume.item.title)}
                  <ArrowIcon size={18} />
                </button>
              )}
              {heroOpen && hero.id !== resume?.item.exercise_id && (
                <button type="button" className="hm-secondary" onClick={() => onOpenExercise(hero.id)}>
                  {tr('練習這座機台')}
                </button>
              )}
            </div>
          </div>
          <div className="hm-stage">
            <IsoStage scene={hero.scene} />
          </div>
        </div>

        <div className="hm-scenes" role="group" aria-label={tr('切換展示的機台')}>
          {HERO.map((h) => (
            <button key={h.id} type="button" aria-pressed={h.id === hero.id} onClick={() => setHeroId(h.id)}>
              <b>{h.id}</b>
              <span>{h.name}</span>
            </button>
          ))}
        </div>
      </section>

      <main className="hm-main">
        {hasClass && (
          <section className="hm-class" aria-label={tr('課堂作業通知')}>
            <div>
              <h2>{config.courseName || tr('老師指定的課堂任務')}</h2>
              {config.assignmentNote && <p>{config.assignmentNote}</p>}
            </div>
            {due && <span className={`pill ${due.tone}`}>{due.text}</span>}
          </section>
        )}

        <div className="hm-list-head">
          <div>
            <h2>{tr('練習階梯')}</h2>
            <p>
              {tr('每一題是一個接點，通過就通電。綠線走到哪裡，你就學到哪裡。')}
              {open.length > 0 && open.length < catalog.length && gap() + tr('老師目前開放 {0} 題。', open.length)}
            </p>
          </div>
          <div className="hm-tools">
            <label className="hm-search">
              <SearchIcon size={18} />
              <span className="sr-only">{tr('搜尋題目')}</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr('題號、標題或標籤，例如 TON')}
              />
            </label>
            <div className="hm-filter" role="group" aria-label={tr('依進度篩選')}>
              {(
                [
                  ['all', tr('全部'), open.length],
                  ['todo', tr('未完成'), open.length - passedCount],
                  ['passed', tr('已通過'), passedCount],
                ] as const
              ).map(([key, name, n]) => (
                <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {name} {n}
                </button>
              ))}
            </div>
          </div>
        </div>

        {catalogState === 'loading' && <p className="hm-note">{tr('載入題庫中…')}</p>}
        {catalogState === 'error' && (
          <div className="hm-note" role="alert">
            <p>{tr('題庫沒有載入成功，請檢查網路後再試一次。')}</p>
            <button type="button" className="hm-plain" onClick={onRetry}>
              {tr('重新載入題庫')}
            </button>
          </div>
        )}
        {catalogState === 'ready' && visibleTiers.length === 0 && (
          <p className="hm-note">
            {open.length === 0
              ? tr('老師目前沒有開放題目。')
              : tr('找不到符合的題目。換個關鍵字，或按「全部」重新列出 {0} 題。', open.length)}
          </p>
        )}

        {visibleTiers.map((t) => {
          const done = t.all.filter((x) => status[x.exercise_id] === 'passed').length;
          const full = done === t.all.length;
          const expanded = !narrow || Boolean(q) || filter !== 'all' || (openTiers[t.key] ?? resume?.item.tier === t.key);
          const detail = expanded && selectedItem?.tier === t.key ? selectedItem : null;
          const detailStatus = detail ? status[detail.exercise_id] : 'todo';
          const hist = detail ? progress.history[detail.exercise_id] : undefined;
          return (
            <section key={t.key} className="hm-tier" aria-label={t.name}>
              <div className="hm-tier-head">
                <h3>{t.name}</h3>
                <span className="note">{t.note}</span>
                <span className="count">
                  {done} / {t.all.length} {tr('通過')}
                </span>
                <svg className={`hm-coil ${full ? 'on' : ''}`} width="66" height="30" viewBox="0 0 66 30" aria-hidden="true">
                  <path d="M0 15h18M48 15h18" />
                  <path d="M24 4a15 15 0 0 0 0 22M42 4a15 15 0 0 1 0 22" strokeLinecap="round" />
                  <circle cx="33" cy="15" r="5" />
                </svg>
                {narrow && (
                  <button
                    type="button"
                    className="hm-plain"
                    aria-expanded={expanded}
                    onClick={() => setOpenTiers((p) => ({ ...p, [t.key]: !expanded }))}
                  >
                    {expanded ? tr('收合') : tr('展開')}
                  </button>
                )}
              </div>
              {expanded && (
                <div className="hm-grid" style={{ '--cols': cols } as React.CSSProperties}>
                  {t.list.map((x, i) => {
                    const st = status[x.exercise_id];
                    const powered = i % cols === 0 || status[t.list[i - 1].exercise_id] === 'passed';
                    return (
                      <button
                        key={x.exercise_id}
                        type="button"
                        className={`hm-cell ${st}`}
                        aria-pressed={x.exercise_id === selectedId}
                        aria-label={tr('{0} {1}，{2}', x.exercise_id, x.title, STATUS_TEXT[st])}
                        onClick={() => setSelected(x.exercise_id)}
                        onDoubleClick={() => onOpenExercise(x.exercise_id)}
                      >
                        <Rung powered={powered} passed={st === 'passed'} current={x.exercise_id === resume?.item.exercise_id} />
                        <span className="txt">
                          <b>{x.exercise_id}</b>
                          <span>{x.title}</span>
                        </span>
                      </button>
                    );
                  })}
                  {t.list.length % cols !== 0 && <span className="hm-filler" style={{ gridColumn: `${(t.list.length % cols) + 1} / -1` }} aria-hidden="true" />}
                </div>
              )}
              {detail && (
                <div className="hm-detail">
                  <div>
                    <strong>
                      {detail.exercise_id}{tr('　')}{detail.title}
                    </strong>
                    <span>
                      {[
                        STATUS_TEXT[detailStatus],
                        tr('難度 {0} / 4', detail.difficulty),
                        detail.guided_count ? tr('導引 {0} 步', detail.guided_count) : tr('挑戰題，沒有分步導引'),
                        hist && hist.attempts > 0
                          ? tr('測試 {0} 次，最佳 {1}/{2}', hist.attempts, hist.bestStepsPassed, hist.bestStepsTotal || '-')
                          : null,
                        detail.tags.slice(0, 3).join(tr('、')),
                      ]
                        .filter(Boolean)
                        .join(tr('　·　'))}
                    </span>
                  </div>
                  <button type="button" onClick={() => onOpenExercise(detail.exercise_id)}>
                    {CTA_TEXT[detailStatus]}
                  </button>
                </div>
              )}
            </section>
          );
        })}

        {catalogState === 'ready' && (
          <section className="hm-record" aria-label={tr('學習紀錄')}>
            <div>
              <h2>{tr('學習紀錄')}</h2>
              <p>
                {tr('已通過 {0} 題，進行中 {1} 題，共測試 {2} 次。', passedCount, doingCount, attempts)}
                {gap()}
                {hasProfile
                  ? tr('匯出時會附上「{0}」。', formatStudentLabel(profile))
                  : tr('繳交前先填好學生身分，匯出的檔案才認得出是誰。')}
              </p>
            </div>
            <div className="hm-record-actions">
              {!hasProfile && (
                <button type="button" className="hm-plain" onClick={onOpenProfile}>
                  {tr('填寫學生身分')}
                </button>
              )}
              <button type="button" className="hm-plain" onClick={onExportJson}>
                {tr('匯出歷程檔')}
              </button>
              <button type="button" className="hm-plain" onClick={onExportCsv}>
                {tr('CSV 成績單')}
              </button>
              <button type="button" className="hm-plain" onClick={onPrintReport}>
                {tr('列印摘要')}
              </button>
            </div>
          </section>
        )}

        <div className="hm-safety">
          <p>
            <strong>{tr('非安全等級教學模擬工具。')}</strong>
            {gap()}
            {tr('真實現場的急停與高風險防護，必須使用通過認證的安全繼電器或安全 PLC（ISO 13849 / IEC 61508）。')}
          </p>
        </div>
      </main>
    </div>
  );
};
