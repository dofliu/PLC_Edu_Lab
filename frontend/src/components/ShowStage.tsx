import React, { useEffect, useMemo, useRef } from 'react';
import type { PlcSim } from '../hooks/usePlcSim';
import { useShow } from '../hooks/useShow';
import { rigFor } from '../iso/rigs';
import { showFor } from '../iso/shows';
import type { ExerciseHistorySummary, ExercisePack } from '../types/plc';
import { shortTitle } from '../utils/progress';
import { CloseIcon } from './Icons';
import { IsoStage } from './IsoStage';
import { ShowTrace } from './ShowTrace';

interface Props {
  exercise: ExercisePack;
  /** student：學生通過測試的程式；ref：老師開放的參考解示範 */
  kind: 'student' | 'ref';
  sim: PlcSim;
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
  return Number.isNaN(at.getTime()) ? '' : `${at.getFullYear()} 年 ${at.getMonth() + 1} 月 ${at.getDate()} 日`;
};

export const ShowStage: React.FC<Props> = ({ exercise, kind, sim, programText, designer, history, nextTitle, onNext, onExit }) => {
  const id = exercise.exercise_id;
  const rig = rigFor(id)!;
  const steps = useMemo(() => showFor(id), [id]);
  const show = useShow(sim, steps);
  const comments = useMemo(() => new Map(exercise.variables.map((v) => [v.name, v.comment || ''])), [exercise]);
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
  const status = show.phase === 'enter' || !sim.frame || !sim.state ? null : rig.machine.status(sim.frame.next, sim.state.vars);
  const title = shortTitle(exercise.title);
  const passed = history?.bestStepsTotal ? `${history.bestStepsPassed} / ${history.bestStepsTotal} 通過` : '';
  const plate = [
    ['設計', designer],
    ['程式', programText],
    ['測試', passed],
    ['過關', passedOn(history)],
  ].filter(([, v]) => v);

  return (
    <div className="show" role="dialog" aria-modal="true" aria-label={mine ? `${id} 過關動畫` : `${id} 參考解示範`}>
      <header className="ws-top show-top">
        <h1 ref={headRef} tabIndex={-1} title={exercise.title}>
          <b>{id}</b>
          {title}
        </h1>
        <span className="show-kind">{mine ? '由你的程式驅動' : '參考解示範'}</span>
        <button type="button" className="show-exit" onClick={onExit} aria-label="回工作台">
          <CloseIcon size={18} />
          <span>回工作台</span>
        </button>
      </header>

      <section className={`show-stage ${ended && mine ? 'done' : ''}`} aria-label="機台動畫" style={{ background: rig.view.bg, color: rig.view.leader }}>
        <IsoStage rig={rig} frame={sim.frame} buildAt={show.buildAt} labels={!(ended && mine)} />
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
        {show.phase === 'play' && show.rate !== 1 && <p className="show-rate">{show.rate > 1 ? `快轉 ${show.rate} 倍` : '慢動作'}</p>}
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

      <section className="show-desk" aria-label="旁白與控制">
        <div className="show-steps" role="img" aria-label={ended ? '全部步驟已演完' : `第 ${show.index + 1} 步，共 ${steps.length} 步`}>
          {steps.map((s, i) => (
            <i key={i} className={ended || i < show.index ? 'done' : i === show.index && show.phase === 'play' ? 'now' : ''} />
          ))}
        </div>
        <p className="show-say" role="status">
          {sim.error ? (
            '程式執行時發生錯誤，動畫停在這裡。回工作台查看診斷。'
          ) : ended ? (
            mine ? (
              <>
                跑完一輪：掃描 {show.trace.scans.toLocaleString('en-US')} 次，輸出動作 {show.trace.actions} 次。
              </>
            ) : (
              '示範結束。你的程式沒有被改動。'
            )
          ) : show.phase === 'enter' ? (
            mine ? '現在讓機台照你的程式跑一輪。' : '接下來用參考解跑一輪，你的程式不會被改動。'
          ) : (
            <Say text={steps[show.index]?.say ?? ''} />
          )}
        </p>
        <div className="show-acts">
          {ended ? (
            <>
              {mine && nextTitle && (
                <button ref={actionRef} type="button" className="main" onClick={onNext}>
                  下一題：{nextTitle}
                </button>
              )}
              <button ref={mine && nextTitle ? undefined : actionRef} type="button" className={mine && nextTitle ? '' : 'main'} onClick={show.replay}>
                再看一次
              </button>
            </>
          ) : (
            <>
              <button type="button" className="main" onClick={() => show.setPlaying(!show.playing)} disabled={show.phase !== 'play' || Boolean(sim.error)}>
                {show.playing ? '暫停' : '繼續'}
              </button>
              <button type="button" aria-pressed={show.speed === 2} onClick={() => show.setSpeed(show.speed === 1 ? 2 : 1)}>
                2 倍速
              </button>
              <button type="button" onClick={show.replay}>
                從頭播放
              </button>
            </>
          )}
        </div>
      </section>

      <ShowTrace trace={show.trace} comments={comments} whole={ended} />

      <footer className="ws-safety">非安全等級教學模擬，勿用於真實急停與安全控制</footer>
    </div>
  );
};

export default ShowStage;
