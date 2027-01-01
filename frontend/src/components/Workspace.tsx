import React, { Suspense, lazy, useMemo, useRef, useState } from 'react';
import type {
  Diagnostic,
  ExerciseHistorySummary,
  ExercisePack,
  LdIr,
  PlcVariable,
  TeacherConfig,
  TestRunResult,
  ViewMode,
  WorkTab,
} from '../types/plc';
import type { CoachRun, CoachTarget } from '../coach/coach';
import type { PlcSim } from '../hooks/usePlcSim';
import { useFold, useTyping } from '../hooks/useFold';
import { useViewport } from '../hooks/useViewport';
import { ControlStation } from './ControlStation';
import { DiagnosticsBar } from './DiagnosticsBar';
import { BackIcon, FoldIcon, LockIcon, RedoIcon, TutorIcon, UndoIcon, UnfoldIcon } from './Icons';
import { LadderEditor } from './LadderEditor';
import { MachineStage } from './MachineStage';
import { MoreMenu, type MenuItem } from './MoreMenu';
import { OutputStrip } from './OutputStrip';
import { StEditor, type StEditorHandle } from './StEditor';
import { StPalette } from './StPalette';
import { StepsPanel } from './StepsPanel';
import { TestSheet } from './TestSheet';
import type { TutorAsk } from './TutorPanel';
import { WavePanel } from './WavePanel';
import { drivenOutput, outputColors, rungsWriting } from '../utils/signalColor';
import { tr } from '../i18n';

const TutorPanel = lazy(() => import('./TutorPanel'));

export interface WorkspaceProps {
  /** 題目還在下載時為 true，先把框架畫出來 */
  loading: boolean;
  exercise: ExercisePack | null;
  config: TeacherConfig;
  menu: MenuItem[][];
  engine: { phase: string; msg: string; version: string; restart: () => void };
  sim: PlcSim;

  view: ViewMode;
  onView: (v: ViewMode) => void;
  tab: WorkTab;
  onTab: (t: WorkTab) => void;

  authorMode: 'LD' | 'ST';
  ldIr: LdIr;
  stCode: string;
  ldConvMode: 'native' | 'hybrid';
  stParseStale: boolean;
  variables: PlcVariable[];
  diagnostics: Diagnostic[];
  highlightedRungId: string | null;
  highlightedStLines: [number, number] | null;
  onHighlightRung: (id: string | null) => void;
  onCursorLine: (line: number) => void;
  onLdChange: (next: LdIr) => void;
  onStChange: (next: string) => void;
  onToLd: () => void;
  onToSt: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;

  stepPassed: Record<string, boolean>;
  checkingStepId: string | null;
  stepFailure: { id: string; text: string } | null;
  draftSavedAt: string;
  onCheckStep: (stepId: string, scenario: Record<string, unknown>) => void;
  onLoadReference: () => void;
  onResetTemplate: () => void;
  onAddVariable: (v: PlcVariable) => void;
  /** 短暫提示一句話 */
  onNotice: (text: string) => void;

  testing: boolean;
  sheet: TestRunResult | null;
  history: ExerciseHistorySummary | null;
  nextTitle: string | null;
  onRunTest: () => void;
  onCloseSheet: () => void;
  onNext: () => void;
  /** 沒有 2.5D 機台的題目為 null */
  onShowcase: (() => void) | null;
  /** 過關動畫蓋在上面時，底下不能操作，也不必繼續畫機台 */
  covered: boolean;
  tutorOpen: boolean;
  tutorAsk: TutorAsk;
  /** full：直接看完整測試卡在哪裡，不從步驟看起 */
  onOpenTutor: (full?: boolean) => void;
  onCloseTutor: () => void;
  onCoachCheck: (full: boolean) => Promise<CoachRun>;
}

export const Workspace: React.FC<WorkspaceProps> = (p) => {
  const vp = useViewport();
  const wide = vp === 'wide';
  const phone = vp === 'phone';
  const stRef = useRef<StEditorHandle | null>(null);
  const [latch, setLatch] = useState(false);
  const { folded, toggle } = useFold();
  const { typing, ...watchTyping } = useTyping();
  const { exercise, sim, authorMode } = p;

  const steps = exercise?.guided_steps ?? [];
  const doneCount = steps.filter((s) => p.stepPassed[s.id]).length;
  const pendingStep = steps.findIndex((s) => !p.stepPassed[s.id]);
  const engineReady = p.engine.phase === 'ready';

  // 轉到較寬的版面時，手機才有的波形分頁要有地方去
  const tab: WorkTab = !phone && p.tab === 'wave' ? 'ld' : p.tab;
  const showSteps = wide || tab === 'steps';
  const showLd = wide ? p.view !== 'ST' : tab === 'ld';
  const showSt = wide ? p.view !== 'LD' : tab === 'st';

  const colors = useMemo(() => outputColors(p.variables), [p.variables]);
  const liveTrue = useMemo(() => {
    if (!sim.state) return '';
    const names = Object.keys(sim.state.vars).filter((k) => sim.state!.vars[k] === true);
    for (const [k, fb] of Object.entries(sim.state.fbs)) if (fb.Q || fb.Q1) names.push(`${k}.Q`, `${k}.Q1`);
    return names.sort().join(' ');
  }, [sim.state]);

  const locked = Boolean(p.config.lockedMode) || !p.config.allowModeSwitch;
  const lockText = authorMode === 'LD' ? tr('老師限定用階梯圖作答') : tr('老師限定用 ST 作答');

  const goTab = (t: WorkTab, v: ViewMode) => (wide ? p.onView(v) : p.onTab(t));
  const jump = (d: { rung_id?: string; line?: number }) => {
    if (d.rung_id) {
      if (!showLd) goTab('ld', 'SPLIT');
      p.onHighlightRung(d.rung_id);
      window.setTimeout(() => {
        const rung = document.querySelector(`.ws [data-rung="${CSS.escape(d.rung_id!)}"]`);
        rung?.scrollIntoView({ block: 'center' });
        // 亮一下框線，讓人一眼找到是哪一條
        rung?.animate([{ outline: '4px solid var(--mark)' }, { outline: '4px solid var(--mark)', offset: 0.6 }, { outline: '4px solid transparent' }], 1800);
      }, 60);
    } else if (d.line) {
      if (!showSt) goTab('st', 'SPLIT');
      window.setTimeout(() => stRef.current?.goToLine(d.line!), 60);
    }
  };

  // 點輸出燈號：帶到寫這個輸出的迴路。有好幾條時，優先帶到現在正讓它動作的那一條
  const pickOutput = (name: string) => {
    const ids = rungsWriting(p.ldIr.rungs, name);
    if (ids.length === 0) {
      p.onNotice(tr('階梯圖裡還沒有迴路控制 {0}', name));
      return;
    }
    const live = p.ldIr.rungs.find((r) => ids.includes(r.id) && drivenOutput(r, colors, sim.state) === name);
    jump({ rung_id: live?.id ?? ids[0] });
  };

  const jumpFromTutor = (t: CoachTarget) => {
    // 手機上助教蓋住程式，先收起來；內容會留著，再打開還在
    if (phone) p.onCloseTutor();
    jump({ rung_id: t.rungId, line: t.line });
  };

  const stepsTab = steps.length ? tr('步驟 {0}/{1}', doneCount, steps.length) : exercise ? tr('題目') : tr('點位');
  const tabs: { key: string; name: string; on: boolean; pick: () => void }[] = wide
    ? (
        [
          ['LD', tr('階梯圖')],
          ['SPLIT', tr('雙視圖')],
          ['ST', tr('ST 程式')],
        ] as const
      ).map(([key, name]) => ({ key, name, on: p.view === key, pick: () => p.onView(key) }))
    : (
        [
          ['ld', tr('階梯圖')],
          ['steps', stepsTab],
          ['st', 'ST'],
          ...(phone ? ([['wave', tr('波形')]] as const) : []),
        ] as [WorkTab, string][]
      ).map(([key, name]) => ({ key, name, on: tab === key, pick: () => p.onTab(key) }));

  const title = exercise ? exercise.title : tr('自由沙盒');

  const stepsPanel = (
    <StepsPanel
      exercise={exercise}
      authorMode={authorMode}
      variables={p.variables}
      stepPassed={p.stepPassed}
      checkingStepId={p.checkingStepId}
      stepFailure={p.stepFailure}
      engineReady={engineReady}
      testing={p.testing}
      draftSavedAt={p.draftSavedAt}
      hideReference={p.config.hideReferenceBtn}
      onCheckStep={p.onCheckStep}
      onRunTest={p.onRunTest}
      onLoadReference={p.onLoadReference}
      onResetTemplate={p.onResetTemplate}
      onAddVariable={p.onAddVariable}
    />
  );

  return (
    <div className="ws" data-running={sim.running} {...(p.covered ? { inert: '' } : {})}>
      <header className="ws-top">
        <a className="ws-back" href="#/" aria-label={tr('回題庫')}>
          <BackIcon />
          {!phone && tr('題庫')}
        </a>
        <h1 title={title}>
          {exercise && <b>{exercise.exercise_id}</b>}
          {p.loading ? tr('載入題目中…') : title}
        </h1>
        {!phone && (
          <span className={`ws-engine-dot ${p.engine.phase}`} title={p.engine.version || p.engine.msg}>
            <i aria-hidden="true" />
            {engineReady ? tr('引擎就緒') : p.engine.phase === 'error' ? tr('引擎停止') : tr('引擎載入中')}
          </span>
        )}
        <button type="button" className="ws-tutor" onClick={() => (p.tutorOpen ? p.onCloseTutor() : p.onOpenTutor())} aria-label={tr('引導助教')} aria-expanded={p.tutorOpen}>
          <TutorIcon />
          {!phone && tr('引導助教')}
        </button>
        {exercise && (
          <button type="button" className="ws-test" onClick={p.onRunTest} disabled={p.testing || !engineReady}>
            {p.testing ? tr('測試中…') : phone ? tr('測試') : tr('執行測試')}
          </button>
        )}
        <MoreMenu groups={p.menu} />
      </header>

      <main className={`ws-main ${typing ? 'typing' : ''}`} aria-busy={p.loading}>
        <section className="ws-edit" aria-label={tr('程式與步驟')} {...watchTyping}>
          {p.tutorAsk.n > 0 && (
            <Suspense fallback={null}>
              <TutorPanel
                key={exercise?.exercise_id ?? 'sandbox'}
                open={p.tutorOpen}
                ask={p.tutorAsk}
                exercise={exercise}
                mode={authorMode}
                st={p.stCode}
                diagnostics={p.diagnostics}
                engineReady={engineReady}
                testing={p.testing}
                onCheck={p.onCoachCheck}
                onJump={jumpFromTutor}
                onRunTest={p.onRunTest}
                onClose={p.onCloseTutor}
              />
            </Suspense>
          )}
          {wide && stepsPanel}
          <div className="ws-program">
            <div className="ws-bar">
              <div className="ws-tabs" role="group" aria-label={tr('切換檢視')}>
                {tabs.map((t) => (
                  <button key={t.key} type="button" aria-pressed={t.on} onClick={t.pick}>
                    {t.name}
                  </button>
                ))}
              </div>
              {!phone && showLd && (
                <span className="ws-legend">
                  <i aria-hidden="true" />
                  {tr('通電中')}
                </span>
              )}
              {authorMode === 'LD' && (showLd || phone) && (
                <div className="ws-undo" role="group" aria-label={tr('復原與重做')}>
                  <button type="button" onClick={p.onUndo} disabled={!showLd || !p.canUndo} aria-label={tr('復原')} title={tr('復原（Ctrl+Z）')}>
                    <UndoIcon />
                  </button>
                  <button type="button" onClick={p.onRedo} disabled={!showLd || !p.canRedo} aria-label={tr('重做')} title={tr('重做（Ctrl+Y）')}>
                    <RedoIcon />
                  </button>
                </div>
              )}
            </div>

            {(showLd || showSt) && <DiagnosticsBar diagnostics={p.diagnostics} onJump={jump} />}

            {(showLd || showSt) && (
              <div className={`ws-panes ${authorMode === 'ST' ? 'by-st' : ''}`}>
                {showLd && (
                  <div className="ws-pane ld">
                    {authorMode === 'ST' && (
                      <div className="ws-strip">
                        <span>
                          {p.stParseStale
                            ? tr('ST 還有語法錯誤，階梯圖停在上一版')
                            : p.ldConvMode === 'hybrid'
                              ? tr('由 ST 自動產生，部分語法保留成 ST 方塊')
                              : tr('由 ST 自動產生')}
                        </span>
                        {locked ? (
                          <em>
                            <LockIcon size={16} />
                            {lockText}
                          </em>
                        ) : (
                          <button type="button" onClick={p.onToLd} disabled={p.stParseStale}>
                            {tr('改用階梯圖編輯')}
                          </button>
                        )}
                      </div>
                    )}
                    <LadderEditor
                      ldIr={p.ldIr}
                      readOnly={authorMode !== 'LD'}
                      sim={sim.state}
                      colors={colors}
                      diagnostics={p.diagnostics}
                      highlightedRungId={p.highlightedRungId}
                      onHighlightRung={p.onHighlightRung}
                      onChange={p.onLdChange}
                    />
                  </div>
                )}
                {showSt && (
                  <div className="ws-pane st">
                    {authorMode === 'LD' && (
                      <div className="ws-strip">
                        <span>{tr('由階梯圖自動產生')}</span>
                        {locked ? (
                          <em>
                            <LockIcon size={16} />
                            {lockText}
                          </em>
                        ) : (
                          <button type="button" onClick={p.onToSt}>
                            {tr('改用 ST 編輯')}
                          </button>
                        )}
                      </div>
                    )}
                    {authorMode === 'ST' && (
                      <StPalette variables={p.variables} onKey={(k) => stRef.current?.insertKey(k)} onName={(n) => stRef.current?.insertName(n)} />
                    )}
                    <StEditor
                      ref={stRef}
                      value={p.stCode}
                      readOnly={authorMode !== 'ST'}
                      onChange={p.onStChange}
                      highlightLines={p.highlightedStLines}
                      diagnostics={p.diagnostics}
                      liveTrue={liveTrue}
                      onCursorLine={p.onCursorLine}
                    />
                  </div>
                )}
              </div>
            )}

            {!wide && showSteps && stepsPanel}
            {phone && tab === 'wave' && (
              <WavePanel sim={sim} variables={p.variables} latch={latch} onToggleLatch={() => setLatch((v) => !v)} />
            )}
          </div>
        </section>

        <div className="ws-machine">
        <MachineStage
          exercise={exercise}
          sim={sim}
          colors={colors}
          loading={p.loading}
          covered={p.covered}
          folded={phone && folded}
          enginePhase={p.engine.phase}
          engineMsg={p.engine.msg}
          onRestartEngine={p.engine.restart}
        />
        <div className="ws-lamps">
          <OutputStrip variables={p.variables} colors={colors} state={sim.state} onPick={pickOutput} />
          {phone && (
            <button type="button" className="ws-fold" onClick={toggle} aria-expanded={!folded} title={folded ? tr('展開機台') : tr('收起機台，程式看得比較多')}>
              {folded ? <UnfoldIcon size={18} /> : <FoldIcon size={18} />}
              {tr('機台')}
            </button>
          )}
        </div>
        </div>

        <ControlStation sim={sim} variables={p.variables} latch={latch} />
        {!phone && <WavePanel sim={sim} variables={p.variables} latch={latch} onToggleLatch={() => setLatch((v) => !v)} />}
      </main>

      <footer className="ws-safety">
        {phone
          ? tr('非安全等級教學模擬，勿用於真實急停與安全控制')
          : tr('非安全等級教學模擬工具。真實急停與安全防護，必須使用認證的安全繼電器或安全 PLC（ISO 13849 / IEC 61508）。')}
      </footer>

      {p.sheet && exercise && (
        <TestSheet
          exerciseId={exercise.exercise_id}
          result={p.sheet}
          history={p.history}
          hasDoubleCoil={p.diagnostics.some((d) => d.code === 'LD-W01')}
          pendingStep={pendingStep === -1 ? null : pendingStep + 1}
          nextTitle={p.nextTitle}
          onClose={p.onCloseSheet}
          onGoStep={() => {
            p.onCloseSheet();
            if (!wide) p.onTab('steps');
          }}
          onHint={() => p.onOpenTutor(true)}
          onNext={p.onNext}
          onShowcase={p.onShowcase}
        />
      )}
    </div>
  );
};
