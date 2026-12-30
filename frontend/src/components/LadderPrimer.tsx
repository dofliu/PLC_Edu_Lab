import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LdIr, LogicNode, OutputNode, SimState } from '../types/plc';
import { rungPower } from '../utils/powerFlow';
import { LadderEditor } from './LadderEditor';
import { tr } from '../i18n';

const contact = (v: string, op: 'NO' | 'NC' = 'NO'): LogicNode => ({ kind: 'contact', id: `c-${v}`, op, var: v });
const lamp: OutputNode = { kind: 'coil', id: 'q', op: 'NORMAL', var: 'lamp' };
const PRESET = 2000;

interface Lesson {
  key: string;
  name: string;
  /** 這條迴路在說什麼 */
  text: string;
  /** 動手試什麼 */
  todo: string;
  keys: { name: string; tone: 'go' | 'stop' }[];
  logic: LogicNode;
  output?: OutputNode;
}

/** 六條迴路，由易到難；B-01 用到的就是第五條 */
export const LESSONS: Lesson[] = [
  {
    key: 'no',
    name: tr('常開'),
    text: tr('常開接點平常是斷開的。按鈕按下去，接點才接通，電走到右邊的線圈，燈就亮。'),
    todo: tr('按住 a，放開看看。'),
    keys: [{ name: 'a', tone: 'go' }],
    logic: contact('a'),
  },
  {
    key: 'nc',
    name: tr('常閉'),
    text: tr('多一條斜線的是常閉接點，剛好相反：平常就接通，按下去才斷開。停止和保護條件都用它。'),
    todo: tr('現在燈就亮著。按住 stop，燈會熄。'),
    keys: [{ name: 'stop', tone: 'stop' }],
    logic: contact('stop', 'NC'),
  },
  {
    key: 'and',
    name: tr('串聯'),
    text: tr('前後接在一起是「而且」：兩個接點都接通，電才過得去。寫成 ST 是 `a AND b`。'),
    todo: tr('點一下可以讓按鈕停在按下的位置。兩顆都按下才會亮。'),
    keys: [
      { name: 'a', tone: 'go' },
      { name: 'b', tone: 'go' },
    ],
    logic: { kind: 'series', id: 's', items: [contact('a'), contact('b')] },
  },
  {
    key: 'or',
    name: tr('並聯'),
    text: tr('上下分成兩條路是「或者」：任何一條通，電就過得去。寫成 ST 是 `a OR b`。'),
    todo: tr('按 a 或 b，按哪一顆都會亮。'),
    keys: [
      { name: 'a', tone: 'go' },
      { name: 'b', tone: 'go' },
    ],
    logic: { kind: 'parallel', id: 'p', branches: [contact('a'), contact('b')] },
  },
  {
    key: 'latch',
    name: tr('自保持'),
    text: tr('把線圈自己的接點並聯在按鈕旁邊。燈亮之後，電改走下面那條路，手放開也不會熄；要熄就按 stop。'),
    todo: tr('按一下 start 再放開，燈會一直亮。再按 stop。'),
    keys: [
      { name: 'start', tone: 'go' },
      { name: 'stop', tone: 'stop' },
    ],
    logic: { kind: 'series', id: 's', items: [{ kind: 'parallel', id: 'p', branches: [contact('start'), contact('lamp')] }, contact('stop', 'NC')] },
  },
  {
    key: 'ton',
    name: tr('延時'),
    text: tr('TON 計時器：輸入要一直接通，滿 2 秒才有輸出；中途斷開就歸零重算。'),
    todo: tr('按住 a 兩秒。提早放開，再試一次。'),
    keys: [{ name: 'a', tone: 'go' }],
    logic: contact('a'),
    output: { kind: 'fb', id: 'f', fb_type: 'TON', instance: 't1', params: { IN: 'a', PT: 'T#2s' }, eno_outputs: [lamp] },
  },
];

/** 六條迴路沒有示範到、題目裡會用的符號 */
const SYMBOLS: [name: string, icon: React.ReactNode, text: string][] = [
  [
    tr('正緣接點'),
    <>
      <path d="M0 15h22M42 15h22M22 5v20M42 5v20" />
      <text x="32" y="20">P</text>
    </>,
    tr('正緣接點：只在剛按下的那一次掃描接通，用來計數。'),
  ],
  [
    tr('置位線圈'),
    <>
      <path d="M0 15h20M44 15h20M24 5q-9 10 0 20M40 5q9 10 0 20" />
      <text x="32" y="20">S</text>
    </>,
    tr('置位（SET）：通電一次就一直是 TRUE，斷電也不變。'),
  ],
  [
    tr('復位線圈'),
    <>
      <path d="M0 15h20M44 15h20M24 5q-9 10 0 20M40 5q9 10 0 20" />
      <text x="32" y="20">R</text>
    </>,
    tr('復位（RESET）：通電就清成 FALSE，和 SET 成對使用。'),
  ],
];

/** 真的階梯圖，接上幾顆按鈕。不用等模擬引擎載入 */
export const LadderPrimer: React.FC<{ render: (text: string) => React.ReactNode }> = ({ render }) => {
  const [at, setAt] = useState(0);
  const lesson = LESSONS[at];
  const [down, setDown] = useState<Record<string, boolean>>({});
  const [lit, setLit] = useState(false);
  const [et, setEt] = useState(0);
  const pressedAt = useRef<{ name: string; t: number } | null>(null);

  const ld: LdIr = useMemo(
    () => ({ schema_version: 1, program: 'primer', variables: [], rungs: [{ id: 'r', logic: lesson.logic, outputs: [lesson.output ?? lamp] }] }),
    [lesson]
  );
  const timer = lesson.key === 'ton';
  const state: SimState = {
    cycle: 0,
    timeMs: 0,
    scanMs: 50,
    vars: { ...Object.fromEntries(lesson.keys.map((k) => [k.name, Boolean(down[k.name])])), lamp: lit },
    inputImage: {},
    outputImage: {},
    fbs: timer ? { t1: { type: 'TON', IN: Boolean(down.a), Q: et >= PRESET, ET: Math.floor(et / 100) * 100 } } : {},
    pf: {},
  };
  const next = timer ? et >= PRESET : rungPower(ld.rungs[0], state);
  useEffect(() => setLit(next), [next]);

  const counting = timer && Boolean(down.a);
  useEffect(() => {
    if (!counting) {
      setEt(0);
      return;
    }
    const from = performance.now();
    const tick = window.setInterval(() => {
      const ms = Math.min(PRESET, performance.now() - from);
      setEt(ms);
      if (ms >= PRESET) window.clearInterval(tick);
    }, 50);
    return () => window.clearInterval(tick);
  }, [counting]);

  const pick = (i: number) => {
    setAt(i);
    setDown({});
    setLit(false);
    setEt(0);
  };

  // 按住是彈回式；很快點一下就停在按下的位置，才有辦法同時按兩顆。會記住狀態的那幾題只要彈回式
  const sticky = lesson.keys.length > 1 && lesson.key !== 'latch';
  const press = (name: string) => {
    pressedAt.current = down[name] ? null : { name, t: performance.now() };
    setDown((d) => ({ ...d, [name]: true }));
  };
  const release = (name: string) => {
    const from = pressedAt.current;
    pressedAt.current = null;
    const held = from?.name === name ? performance.now() - from.t : 1000;
    if (sticky && held < 300) return;
    // 點得很快時也要讓迴路來得及「掃描」到
    window.setTimeout(() => setDown((d) => ({ ...d, [name]: false })), Math.max(0, 120 - held));
  };

  return (
    <div className="lp">
      <div className="lp-tabs" role="group" aria-label={tr('選一種迴路')}>
        {LESSONS.map((l, i) => (
          <button key={l.key} type="button" aria-pressed={i === at} onClick={() => pick(i)}>
            {l.name}
          </button>
        ))}
      </div>
      <p className="lp-text">{render(lesson.text)}</p>
      <div className="lp-rung" data-lit={lit}>
        <LadderEditor ldIr={ld} readOnly sim={state} />
      </div>
      <div className="lp-dock">
        <p>{lesson.todo}</p>
        <div>
          {lesson.keys.map((k) => (
            <button
              key={k.name}
              type="button"
              className={`cs-btn ${k.tone} ${down[k.name] ? 'on' : ''}`}
              aria-pressed={Boolean(down[k.name])}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture?.(e.pointerId);
                press(k.name);
              }}
              onPointerUp={() => release(k.name)}
              onPointerCancel={() => release(k.name)}
              onKeyDown={(e) => {
                if ((e.key !== ' ' && e.key !== 'Enter') || e.repeat) return;
                e.preventDefault();
                press(k.name);
              }}
              onKeyUp={(e) => {
                if (e.key === ' ' || e.key === 'Enter') release(k.name);
              }}
              onContextMenu={(e) => e.preventDefault()}
            >
              <span className="cs-ring" aria-hidden="true">
                <i />
              </span>
              <strong>{k.name}</strong>
            </button>
          ))}
          <span className={`lp-lamp ${lit ? 'on' : ''}`} role="status">
            <i aria-hidden="true" />
            {lit ? tr('燈亮') : tr('燈熄')}
          </span>
        </div>
      </div>
      <dl className="lp-more">
        {SYMBOLS.map(([name, icon, meaning]) => (
          <div key={name}>
            <dt>
              <svg width="64" height="30" viewBox="0 0 64 30" role="img" aria-label={name}>
                {icon}
              </svg>
            </dt>
            <dd>{meaning}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
};
