import React, { useEffect, useRef, useState } from 'react';
import { buildReport, type CoachReport, type CoachRun, type CoachTarget } from '../coach/coach';
import { PROVIDERS, askOwnKey, leaksAnswer, loadOwnKey, saveOwnKey, type OwnKeySettings, type Provider, type Turn } from '../coach/ownKey';
import type { Diagnostic, ExercisePack } from '../types/plc';
import { renderInline } from '../utils/richText';
import { CheckIcon, CloseIcon } from './Icons';
import { tr } from '../i18n';

export interface TutorAsk {
  /** true：直接看完整測試；false：先看還沒通過的步驟 */
  full: boolean;
  /** 每次打開加一，用來分辨是不是新的一次提問 */
  n: number;
}

interface Props {
  open: boolean;
  ask: TutorAsk;
  exercise: ExercisePack | null;
  mode: 'LD' | 'ST';
  st: string;
  diagnostics: Diagnostic[];
  engineReady: boolean;
  testing: boolean;
  onCheck: (full: boolean) => Promise<CoachRun>;
  onJump: (t: CoachTarget) => void;
  onRunTest: () => void;
  onClose: () => void;
}

const HINTS = [tr('看哪裡'), tr('想觀念'), tr('怎麼改')] as const;

/** 一個常開接點：提示打開後就接通 */
const Contact: React.FC<{ on: boolean }> = ({ on }) => (
  <svg className={`tu-contact ${on ? 'on' : ''}`} width="34" height="22" viewBox="0 0 34 22" aria-hidden="true">
    <path d="M0 11h12M22 11h12M12 3v16M22 3v16" />
    {on && <path d="M12 11h10" />}
  </svg>
);

const Lamp: React.FC<{ value: string }> = ({ value }) => (
  <span className={`tu-val ${value === 'TRUE' ? 'on' : value === 'FALSE' ? 'off' : ''}`}>{value}</span>
);

const Situation: React.FC<{ report: Extract<CoachReport, { state: 'stuck' }> }> = ({ report }) => (
  <>
    <h3>{report.where}</h3>
    <dl className="tu-facts">
      {report.scene && (
        <div>
          <dt>{tr('情境')}</dt>
          <dd>{report.scene}</dd>
        </div>
      )}
      {(report.changed.length > 0 || report.waited) && (
        <div>
          <dt>{tr('動作')}</dt>
          <dd className="tu-changed">
            {report.changed.map(([k, v]) => (
              <span key={k}>
                <code>{k}</code> {tr('變成')} {v}
              </span>
            ))}
            {report.waited && <span>{tr('經過')} {report.waited}</span>}
          </dd>
        </div>
      )}
      {report.rule && (
        <div>
          <dt>{tr('違反規則')}</dt>
          <dd>{report.rule}</dd>
        </div>
      )}
    </dl>
    {report.facts.length > 0 && (
      <table className="tu-table">
        <thead>
          <tr>
            <th>{tr('輸出')}</th>
            <th>{tr('應該是')}</th>
            <th>{tr('現在是')}</th>
          </tr>
        </thead>
        <tbody>
          {report.facts.map((f) => (
            <tr key={f.name + f.expected}>
              <th scope="row">{f.name}</th>
              <td>
                <Lamp value={f.expected} />
                {f.once && <small>{tr('至少一次')}</small>}
              </td>
              <td>
                <Lamp value={f.actual} />
                {f.once && <small>{tr('一直沒變')}</small>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </>
);

const aheadText = (steps: number[]) => (steps.length ? tr('第 {0} 步已經做對了，記得按「驗證此步驟」打勾。', steps.join(tr('、'))) : '');

export const TutorPanel: React.FC<Props> = (p) => {
  const { open, ask, exercise, st, engineReady } = p;
  const [report, setReport] = useState<CoachReport | null>(null);
  const [level, setLevel] = useState(1);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const seen = useRef({ code: '', full: false, n: 0, run: 0 });
  const headRef = useRef<HTMLHeadingElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  const stale = report !== null && !checking && seen.current.code !== st;

  const check = async (full: boolean) => {
    if (!exercise) return;
    const id = ++seen.current.run;
    setChecking(true);
    setError('');
    try {
      const run = await p.onCheck(full);
      if (seen.current.run !== id) return;
      const next = buildReport(exercise, run);
      seen.current.code = run.program.st;
      seen.current.full = full;
      // 還卡在同一個地方，看過的提示就留著
      if (report?.key !== next.key) setLevel(1);
      setReport(next);
      bodyRef.current?.scrollTo({ top: 0 });
    } catch (err) {
      if (seen.current.run === id) setError(err instanceof Error ? err.message : tr('檢查沒有完成，請再試一次。'));
    } finally {
      if (seen.current.run === id) setChecking(false);
    }
  };

  useEffect(() => {
    if (!open || !engineReady || seen.current.n === ask.n) return;
    seen.current.n = ask.n;
    if (!report || stale || ask.full !== seen.current.full) void check(ask.full);
  });

  useEffect(() => {
    if (open) headRef.current?.focus({ preventScroll: true });
  }, [open, ask.n]);

  const reveal = () => {
    setLevel(level + 1);
    window.requestAnimationFrame(() => bodyRef.current?.querySelectorAll('.tu-hints li')[level]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  const target = report && report.state !== 'passed' ? report.target : null;
  const jump = target && (
    <button type="button" className="btn-plain" onClick={() => p.onJump(target)}>
      {tr('帶我去看{0}', target.label)}
    </button>
  );

  return (
    <aside className="tu" aria-label={tr('引導助教')} hidden={!open}>
      <header className="tu-head">
        <h2 ref={headRef} tabIndex={-1}>
          {tr('引導助教')}
        </h2>
        <button type="button" className="sh-close" aria-label={tr('關閉引導助教')} onClick={p.onClose}>
          <CloseIcon size={18} />
        </button>
      </header>

      <div className="tu-body" ref={bodyRef} aria-busy={checking}>
        {!exercise ? (
          <Sandbox diagnostics={p.diagnostics} />
        ) : error ? (
          <p className="tu-error" role="alert">
            {error}
          </p>
        ) : !report ? (
          <p className="tu-wait" role="status">
            {engineReady ? tr('正在把你的程式跑一遍…') : tr('模擬引擎還在載入，好了就開始檢查。')}
          </p>
        ) : (
          <div className={`tu-report ${stale || checking ? 'old' : ''}`}>
            {report.state === 'broken' && (
              <>
                <h3>{report.untestable ? tr('還不能測試') : tr('程式還不能執行')}</h3>
                <p>{renderInline(report.text)}</p>
                {report.tip && <p>{renderInline(report.tip)}</p>}
                {jump}
              </>
            )}

            {report.state === 'passed' && (
              <div className="tu-passed">
                <h3>
                  <CheckIcon size={20} />
                  {report.scenes} {tr('個情境都正確')}
                </h3>
                <p>{tr('這是助教自己試跑的，不算成績。按「執行測試」留下過關紀錄。')}</p>
                {report.ahead.length > 0 && <p>{aheadText(report.ahead)}</p>}
              </div>
            )}

            {report.state === 'stuck' && (
              <>
                {report.ahead.length > 0 && <p className="tu-ahead">{aheadText(report.ahead)}</p>}
                <Situation report={report} />
                <ol className="tu-hints" aria-live="polite">
                  {HINTS.map((name, i) => {
                    const on = i < level;
                    return (
                      <li key={name} className={on ? 'on' : ''}>
                        <Contact on={on} />
                        <div>
                          <h4>{name}</h4>
                          {on &&
                            report.hints[i].split('\n').map((t, k) => <p key={k}>{renderInline(t)}</p>)}
                          {on && i === 0 && jump}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </div>
        )}
        <OwnKey exercise={exercise} mode={p.mode} st={st} report={report} level={level} />
      </div>

      {exercise && (
        <footer className="tu-foot">
          {checking ? (
            <button type="button" className="btn-ink" disabled>
              {tr('檢查中…')}
            </button>
          ) : stale || error || report?.state === 'broken' ? (
            <>
              {stale && <p role="status">{tr('程式改過了，上面是修改前的結果。')}</p>}
              <button type="button" className="btn-ink" disabled={!engineReady} onClick={() => void check(seen.current.full)}>
                {tr('重新檢查')}
              </button>
            </>
          ) : report?.state === 'passed' ? (
            <button type="button" className="btn-ink" disabled={p.testing} onClick={p.onRunTest}>
              {tr('執行測試')}
            </button>
          ) : report?.state === 'stuck' && level < 3 ? (
            <button type="button" className="btn-ink" onClick={reveal}>
              {tr('下一個提示：{0}', HINTS[level])}
            </button>
          ) : report ? (
            <p>{tr('三個提示都給了。改完程式，再回來檢查。')}</p>
          ) : null}
        </footer>
      )}
    </aside>
  );
};

const Sandbox: React.FC<{ diagnostics: Diagnostic[] }> = ({ diagnostics }) => (
  <div className="tu-report">
    <h3>{diagnostics.length ? tr('有 {0} 個地方要注意', diagnostics.length) : tr('寫法上沒有發現問題')}</h3>
    <p>{tr('沙盒沒有題目可以對照，助教只能檢查寫法，不知道你想要什麼結果。')}</p>
    {diagnostics.length > 0 && (
      <ul className="tu-notes">
        {diagnostics.map((d, i) => (
          <li key={i}>
            {renderInline(d.zh_msg || d.msg)}
            {d.zh_hint && <span>{renderInline(d.zh_hint)}</span>}
          </li>
        ))}
      </ul>
    )}
  </div>
);

// ----- 選用：拿自己的金鑰問 AI -----

const KEYS = Object.keys(PROVIDERS) as Provider[];

const Settings: React.FC<{ value: OwnKeySettings; onSave: (v: OwnKeySettings) => void }> = ({ value, onSave }) => {
  const [draft, setDraft] = useState(value);
  const { provider } = draft;
  const info = PROVIDERS[provider];
  const set = (field: 'keys' | 'models', text: string) => setDraft({ ...draft, [field]: { ...draft[field], [provider]: text } });
  return (
    <form
      className="tu-set"
      onSubmit={(e) => {
        e.preventDefault();
        const trim = (r: Record<Provider, string>) => ({ gemini: r.gemini.trim(), openai: r.openai.trim() });
        const models = trim(draft.models);
        onSave({ ...draft, keys: trim(draft.keys), models: { ...models, [provider]: models[provider] || info.model } });
      }}
    >
      <p>
        {tr('問題、題目、你的程式和卡住的情境，會從這個瀏覽器直接送到')} {info.company}{tr('，費用算在你的金鑰上。金鑰只存在這個瀏覽器，用共用電腦時記得移除。')}
      </p>
      <div className="tu-pick" role="group" aria-label={tr('AI 服務')}>
        {KEYS.map((k) => (
          <button key={k} type="button" aria-pressed={k === provider} onClick={() => setDraft({ ...draft, provider: k })}>
            {PROVIDERS[k].name}
          </button>
        ))}
      </div>
      <label>
        {info.name} {tr('金鑰')}
        <input type="password" autoComplete="off" spellCheck={false} placeholder={info.keyHint} value={draft.keys[provider]} onChange={(e) => set('keys', e.target.value)} />
      </label>
      <label>
        {tr('模型名稱')}
        <input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder={info.model} value={draft.models[provider]} onChange={(e) => set('models', e.target.value)} />
      </label>
      <div className="tu-row">
        <button type="submit" className="btn-ink" disabled={!draft.keys[provider].trim()}>
          {tr('儲存')}
        </button>
        {(value.keys.gemini || value.keys.openai) && (
          <button type="button" className="btn-plain danger" onClick={() => onSave({ ...value, keys: { gemini: '', openai: '' } })}>
            {tr('移除金鑰')}
          </button>
        )}
      </div>
    </form>
  );
};

const Reply: React.FC<{ text: string }> = ({ text }) => (
  <>
    {text.split(/```\w*\n?/).map((part, i) =>
      i % 2 ? (
        <pre key={i}>{part.trimEnd()}</pre>
      ) : (
        part
          .split(/\n+/)
          .filter((l) => l.trim())
          .map((l, k) => <p key={`${i}-${k}`}>{renderInline(l)}</p>)
      )
    )}
  </>
);

function describeSituation(exercise: ExercisePack | null, mode: string, st: string, report: CoachReport | null, level: number): string {
  // 這份資料會交給學生自己填金鑰的 AI，欄位名稱跟著介面語言
  const out: Record<string, unknown> = {
    [tr('題目')]: exercise ? `${exercise.exercise_id} ${exercise.title}` : tr('自由沙盒，沒有題目'),
    [tr('題目要求')]: exercise?.description.slice(0, 1500),
    [tr('作答方式')]: mode === 'LD' ? tr('階梯圖（下面是轉換出來的 ST）') : 'ST',
    [tr('學生的程式')]: st.slice(0, 6000),
  };
  if (report?.state === 'stuck') {
    out[tr('卡住的地方')] = {
      [tr('位置')]: report.where,
      [tr('情境')]: report.scene,
      [tr('輸入改變')]: report.changed,
      [tr('經過')]: report.waited,
      [tr('輸出')]: report.facts,
      [tr('違反規則')]: report.rule,
    };
    out[tr('已經給過的提示')] = report.hints.slice(0, level);
  } else if (report?.state === 'broken') out[tr('語法錯誤')] = report.text;
  else if (report) out[tr('測試結果')] = tr('全部通過');
  return JSON.stringify(out, null, 1);
}

const OwnKey: React.FC<{ exercise: ExercisePack | null; mode: string; st: string; report: CoachReport | null; level: number }> = ({ exercise, mode, st, report, level }) => {
  const [settings, setSettings] = useState(loadOwnKey);
  const [setup, setSetup] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const ready = Boolean(settings.keys[settings.provider]);
  useEffect(() => () => abort.current?.abort(), []);

  const save = (v: OwnKeySettings) => {
    setSettings(v);
    setSetup(false);
    setError(saveOwnKey(v) ? '' : tr('瀏覽器不允許儲存，關掉這一頁之後金鑰就不會留著。'));
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = draft.trim();
    if (!q || busy) return;
    const next: Turn[] = [...turns, { role: 'user', text: q }];
    setTurns(next);
    setDraft('');
    setError('');
    setBusy(true);
    const ctl = new AbortController();
    abort.current = ctl;
    try {
      const text = await askOwnKey(settings, next, describeSituation(exercise, mode, st, report, level), ctl.signal);
      if (leaksAnswer(text)) {
        setTurns(turns);
        setDraft(q);
        setError(tr('這次的回答幾乎就是完整解答，已經擋下來。換個問法，例如問某一行為什麼沒有成立。'));
      } else setTurns([...next, { role: 'assistant', text }]);
    } catch (err) {
      if (ctl.signal.aborted) return;
      setTurns(turns);
      setDraft(q);
      setError(err instanceof Error ? err.message : tr('沒有收到回答，請再試一次。'));
    } finally {
      if (!ctl.signal.aborted) {
        setBusy(false);
        window.requestAnimationFrame(() => endRef.current?.scrollIntoView({ block: 'nearest' }));
      }
    }
  };

  return (
    <details className="tu-own">
      <summary>{ready ? tr('問 {0}', PROVIDERS[settings.provider].name) : tr('用自己的 AI 金鑰提問')}</summary>
      {ready && !setup ? (
        <div className="tu-chat">
          {turns.length === 0 && <p>{tr('可以問觀念，或問某一行為什麼沒有成立。不會給完整解答。AI 可能會說錯，以測試結果為準。')}</p>}
          <div className="tu-talk" aria-live="polite">
            {turns.map((t, i) => (
              <div key={i} className={t.role}>
                <Reply text={t.text} />
              </div>
            ))}
            {busy && <p className="tu-wait">{tr('等待回答…')}</p>}
          </div>
          {error && (
            <p className="tu-error" role="alert">
              {error}
            </p>
          )}
          <form onSubmit={send} className="tu-ask">
            <input aria-label={tr('你的問題')} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={tr('輸入問題')} maxLength={600} />
            <button type="submit" className="btn-ink" disabled={busy || !draft.trim()}>
              {tr('送出')}
            </button>
          </form>
          <button type="button" className="tu-link" onClick={() => setSetup(true)}>
            {tr('更換或移除金鑰')}
          </button>
          <div ref={endRef} />
        </div>
      ) : (
        <>
          <Settings value={settings} onSave={save} />
          {error && <p className="tu-error">{error}</p>}
        </>
      )}
    </details>
  );
};

export default TutorPanel;
