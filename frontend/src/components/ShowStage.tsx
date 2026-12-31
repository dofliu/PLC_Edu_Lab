import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PlcSim } from '../hooks/usePlcSim';
import { useShow } from '../hooks/useShow';
import { rigFor } from '../iso/rigs';
import { showFor } from '../iso/shows';
import type { ExerciseHistorySummary, ExercisePack, LdIr } from '../types/plc';
import { drivenOutput, outputColors } from '../utils/signalColor';
import { shortTitle } from '../utils/progress';
import { CloseIcon } from './Icons';
import { IsoStage } from './IsoStage';
import { LadderEditor } from './LadderEditor';
import { OutputStrip } from './OutputStrip';
import { ShowTrace } from './ShowTrace';
import { tr } from '../i18n';

interface Props {
  exercise: ExercisePack;
  /** student：學生通過測試的程式；ref：老師開放的參考解示範 */
  kind: 'student' | 'ref';
  sim: PlcSim;
  /** 學生自己的階梯圖，播放時跟著機台一起亮。參考解示範不給，免得把答案攤開 */
  ldIr?: LdIr | null;
  /** 銘牌上的「程式」欄，例如「階梯圖 12 條」 */
  programText: string;
  designer: string;
  history: ExerciseHistorySummary | null;
  nextTitle: string | null;
  onNext: () => void;
  onExit: () => void;
}

/** 旁白裡用反引號包住的點位名稱，改用等寬字顯示 */
const Say: React.FC<{ text: string }> = ({ text }) => (
  <>{text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}</>
);

const passedOn = (history: ExerciseHistorySummary | null): string => {
  const at = new Date(history?.recent.find((a) => a.passed)?.timestamp ?? '');
  return Number.isNaN(at.getTime()) ? '' : tr('{0} 年 {1} 月 {2} 日', at.getFullYear(), at.getMonth() + 1, at.getDate());
};

export const ShowStage: React.FC<Props> = ({ exercise, kind, sim, ldIr = null, programText, designer, history, nextTitle, onNext, onExit }) => {
  const id = exercise.exercise_id;
  const rig = rigFor(id);
  const steps = useMemo(() => showFor(id), [id]);
  const show = useShow(sim, steps);
  const comments = useMemo(() => new Map(exercise.variables.map((v) => [v.name, v.comment || ''])), [exercise]);
  const colors = useMemo(() => outputColors(exercise.variables), [exercise]);
  const ladder = ldIr && ldIr.rungs.length > 0 ? ldIr : null;
  // 窄畫面放不下兩塊，階梯圖和時序圖一次看一個
  const [pane, setPane] = useState<'ld' | 'trace'>('ld');
  const ladderRef = useRef<HTMLElement | null>(null);
  const headRef = useRef<HTMLHeadingElement | null>(null);
  const actionRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    headRef.current?.focus({ preventScroll: true });
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  // 演完時把焦點帶到下一個動作，用鍵盤的人不必重新找
  useEffect(() => {
    if (show.phase === 'end') actionRef.current?.focus({ preventScroll: true });
  }, [show.phase]);

  const mine = kind === 'student';
  const ended = show.phase === 'end';

  // 正在讓輸出動作的迴路換了，就把它捲進畫面；不用手動找
  const drivenKey = ladder && show.phase === 'play' ? ladder.rungs.filter((r) => drivenOutput(r, colors, sim.state)).map((r) => r.id).join(' ') : '';
  const lastDriven = useRef('');
  useEffect(() => {
    const before = new Set(lastDriven.current.split(' '));
    lastDriven.current = drivenKey;
    const fresh = drivenKey.split(' ').find((id) => id && !before.has(id));
    const box = ladderRef.current?.querySelector('.ld-scroll');
    const rung = fresh ? box?.querySelector(`[data-rung="${CSS.escape(fresh)}"]`) : null;
    if (!(box instanceof HTMLElement) || !(rung instanceof HTMLElement)) return;
    const top = rung.offsetTop - box.offsetTop;
    if (top < box.scrollTop || top + rung.offsetHeight > box.scrollTop + box.clientHeight) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      box.scrollTo({ top: Math.max(0, top - 12), behavior: still ? 'auto' : 'smooth' });
    }
  }, [drivenKey]);
  const status = show.phase === 'enter' || !sim.frame || !sim.state ? null : rig.machine.status(sim.frame.next, sim.state.vars);
  const title = shortTitle(exercise.title);
  const passed = history?.bestStepsTotal ? tr('{0} / {1} 通過', history.bestStepsPassed, history.bestStepsTotal) : '';
  const plate = [
    [tr('設計'), designer],
    [tr('程式'), programText],
    [tr('測試'), passed],
    [tr('過關'), passedOn(history)],
  ].filter(([, v]) => v);

  return (
    <div
      className={`show ${ladder ? 'with-ld' : ''}`}
      data-pane={ladder ? pane : 'trace'}
      role="dialog"
      aria-modal="true"
      aria-label={mine ? tr('{0} 過關動畫', id) : tr('{0} 參考解示範', id)}
    >
      <header className="ws-top show-top">
        <h1 ref={headRef} tabIndex={-1} title={exercise.title}>
          <b>{id}</b>
          {title}
        </h1>
        <span className="show-kind">{mine ? tr('由你的程式驅動') : tr('參考解示範')}</span>
        <button type="button" className="show-exit" onClick={onExit} aria-label={tr('回工作台')}>
          <CloseIcon size={18} />
          <span>{tr('回工作台')}</span>
        </button>
      </header>

      <section className={`show-stage ${ended && mine ? 'done' : ''}`} aria-label={tr('機台動畫')} style={{ background: rig.view.bg, color: rig.view.leader }}>
        <IsoStage rig={rig} frame={sim.frame} buildAt={show.buildAt} labels={!(ended && mine)} tint={colors} />
        {show.phase === 'enter' && (
          <p className="show-title" aria-hidden="true">
            <b>{id}</b>
            <span>{title}</span>
          </p>
        )}
        {status && !(ended && mine) && (
          <p className={`ws-status ${status.tone}`}>
            <i aria-hidden="true" />
            {status.text}
          </p>
        )}
        {show.phase === 'play' && show.rate !== 1 && <p className="show-rate">{show.rate > 1 ? tr('快轉 {0} 倍', show.rate) : tr('慢動作')}</p>}
        {ended && mine && (
          <div className="nameplate show-plate">
            <strong>
              <b>{id}</b>
              {title}
            </strong>
            <dl>
              {plate.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </section>

      <section className="show-desk" aria-label={tr('旁白與控制')}>
        <div className="show-steps" role="img" aria-label={ended ? tr('全部步驟已演完') : tr('第 {0} 步，共 {1} 步', show.index + 1, steps.length)}>
          {steps.map((s, i) => (
            <i key={i} className={ended || i < show.index ? 'done' : i === show.index && show.phase === 'play' ? 'now' : ''} />
          ))}
        </div>
        <p className="show-say" role="status">
          {sim.error ? (
            tr('程式執行時發生錯誤，動畫停在這裡。回工作台查看診斷。')
          ) : ended ? (
            mine ? (
              <>
                {tr('跑完一輪：掃描 {0} 次，輸出動作 {1} 次。', show.trace.scans.toLocaleString('en-US'), show.trace.actions)}
              </>
            ) : (
              tr('示範結束。你的程式沒有被改動。')
            )
          ) : show.phase === 'enter' ? (
            mine ? tr('現在讓機台照你的程式跑一輪。') : tr('接下來用參考解跑一輪，你的程式不會被改動。')
          ) : (
            <Say text={steps[show.index]?.say ?? ''} />
          )}
        </p>
        <div className="show-acts">
          {ended ? (
            <>
              {mine && nextTitle && (
                <button ref={actionRef} type="button" className="main" onClick={onNext}>
                  {tr('下一題：{0}', nextTitle)}
                </button>
              )}
              <button ref={mine && nextTitle ? undefined : actionRef} type="button" className={mine && nextTitle ? '' : 'main'} onClick={show.replay}>
                {tr('再看一次')}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="main" onClick={() => show.setPlaying(!show.playing)} disabled={show.phase !== 'play' || Boolean(sim.error)}>
                {show.playing ? tr('暫停') : tr('繼續')}
              </button>
              <button type="button" aria-pressed={show.speed === 2} onClick={() => show.setSpeed(show.speed === 1 ? 2 : 1)}>
                {tr('2 倍速')}
              </button>
              <button type="button" onClick={show.replay}>
                {tr('從頭播放')}
              </button>
            </>
          )}
        </div>
      </section>

      <div className="show-outs">
        <OutputStrip variables={exercise.variables} colors={colors} state={show.phase === 'enter' ? null : sim.state} />
        {ladder && (
          <div className="show-panes" role="group" aria-label={tr('切換檢視')}>
            <button type="button" aria-pressed={pane === 'ld'} onClick={() => setPane('ld')}>
              {tr('階梯圖')}
            </button>
            <button type="button" aria-pressed={pane === 'trace'} onClick={() => setPane('trace')}>
              {tr('時序圖')}
            </button>
          </div>
        )}
      </div>

      {ladder && (
        <section ref={ladderRef} className="show-ladder" aria-label={tr('你的階梯圖，跟著機台一起動')}>
          <LadderEditor ldIr={ladder} readOnly sim={show.phase === 'enter' ? null : sim.state} colors={colors} />
        </section>
      )}

      <ShowTrace trace={show.trace} comments={comments} whole={ended} />

      <footer className="ws-safety">{tr('非安全等級教學模擬，勿用於真實急停與安全控制')}</footer>
    </div>
  );
};

export default ShowStage;
