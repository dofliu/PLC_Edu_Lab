/** 燈控類題目：串並聯、點動與自保持、樓梯雙控、感應走廊燈、照明時段 */
import { clamp, darken, lighten, mix, type Iso } from '../engine';
import { C, T, bulb, button, panel, person, roundLamp, stage, station, tree, walls } from '../parts';
import { blame, defineRig, rising, toward, wrap } from '../rig';
import { tr } from '../../i18n';

/* ---------- G0-01 串並聯燈控 ---------- */

const LIVE = '#19C37D';
const DEAD = '#8A979E';

/** 展示板上的一個接點：合上時橫桿放平 */
function contact(g: Iso, x: number, z: number, closed: boolean, live: boolean, name: string) {
  const y = 1.03;
  const c = live ? LIVE : C.ink;
  g.line([[x - 0.45, y, z], [x + 0.42, y, closed ? z : z + 0.42]], c, 0.13);
  g.dot(x - 0.45, y, z, 0.12, C.ink);
  g.dot(x + 0.45, y, z, 0.12, C.ink);
  g.text('y', x, y, z - 0.52, name, 0.34, C.ink);
}

export const circuitBoard = defineRig({
  ...T.teal,
  aria: tr('串並聯電路展示板的 2.5D 動畫'),
  init: () => ({}),
  status(_, io) {
    const series = io.on('sw1') && io.on('sw2');
    const path = series || io.on('override');
    if (io.on('lamp')) {
      if (!path) return ['warn', tr('兩條路徑都沒接通，燈卻亮了')];
      return ['on', series ? tr('sw1、sw2 串聯接通，燈亮') : tr('override 並聯接通，燈亮')];
    }
    if (path) return ['off', tr('路徑已接通，燈還沒亮')];
    return ['off', io.on('sw1') || io.on('sw2') ? tr('只合上一個開關，路徑還沒接通') : tr('路徑沒有接通，燈熄')];
  },
  draw(_, io) {
    const g = stage(T.teal, 9.4, 6.4, 4.8);
    const [a, b, o, lamp] = ['sw1', 'sw2', 'override', 'lamp'].map(io.on);
    g.shade(0.6, 0.6, 8.2, 0.4, 5, 0.16);
    g.box(0.6, 0.6, 0, 8.2, 0.4, 4.9, C.cream);
    const y = 1.02;
    const wire = (pts: [number, number][], live: boolean) => g.line(pts.map(([x, z]) => [x, y, z] as [number, number, number]), live ? LIVE : DEAD, 0.11);
    const out = (a && b) || o;
    wire([[1.1, 0.7], [1.1, 4.3]], true);
    wire([[8.3, 0.7], [8.3, 4.3]], false);
    wire([[1.1, 3.5], [2, 3.5]], true);
    wire([[2.9, 3.5], [3.8, 3.5]], a);
    wire([[4.7, 3.5], [5.6, 3.5], [5.6, 2.6]], a && b);
    wire([[1.1, 1.7], [2.9, 1.7]], true);
    wire([[3.8, 1.7], [5.6, 1.7], [5.6, 2.6]], o);
    wire([[5.6, 2.6], [6.4, 2.6]], out);
    wire([[7.6, 2.6], [8.3, 2.6]], out);
    contact(g, 2.45, 3.5, a, a, 'sw1');
    contact(g, 4.25, 3.5, b, a && b, 'sw2');
    contact(g, 3.35, 1.7, o, o, 'override');
    g.cyl('y', 7, 1, 2.6, 0.72, 0.18, C.ink, { n: 10 });
    bulb(g, 7, 1.25, 2.6, 0.5, lamp);
    g.shade(1.4, 3.4, 5.4, 1.7, 1.2, 0.14);
    g.box(1.4, 3.4, 0, 5.4, 1.7, 1.25, C.yellow);
    const [k1, k2, k3] = [2.4, 4.1, 5.8];
    [[k1, a], [k2, b]].forEach(([x, on]) => {
      g.cyl('y', x as number, 5.1, 0.66, 0.34, 0.12, C.ink, { n: 8 });
      const d = on ? 0.2 : -0.2;
      g.line([[(x as number) - d, 5.26, 0.4], [(x as number) + d, 5.26, 0.92]], on ? '#2BD98F' : C.cream, 0.13);
    });
    button(g, k3, 5.1, 0.66, C.red, o, 0.3);
    g.tag(k1, 5.3, 0.6, -40, 44, 'sw1', a);
    g.tag(k2, 5.3, 0.6, -26, 48, 'sw2', b);
    g.tag(k3, 5.3, 0.6, 6, 50, 'override', o);
    g.tag(7, 1.25, 3, 52, -56, 'lamp', lamp);
    return g;
  },
});

/* ---------- G0-04 點動與自保持 ---------- */

export const jogLatch = defineRig({
  ...T.yellow,
  aria: tr('點動燈與自保持燈對照台的 2.5D 動畫'),
  init: () => ({ hold: false }),
  scan(s, io) {
    s.hold = (s.hold || io.on('btn_latch')) && !io.on('btn_off');
  },
  reload(s) {
    s.hold = false;
  },
  status(s, io) {
    const [jog, latch] = [io.on('lamp_jog'), io.on('lamp_latch')];
    if (jog && !io.on('btn_jog')) return ['warn', tr('btn_jog 放開了，點動燈卻還亮著')];
    if (latch && io.on('btn_off')) return ['warn', tr('btn_off 按下了，自保持燈卻沒熄')];
    if (latch && !s.hold) return ['warn', tr('沒有按過 btn_latch，自保持燈卻亮了')];
    if (io.on('btn_jog') && !jog) return ['off', tr('按著 btn_jog，點動燈還沒亮')];
    if (s.hold && !latch) return ['off', io.on('btn_latch') ? tr('按下 btn_latch，自保持燈還沒亮') : tr('放開 btn_latch 後，自保持燈沒有保持住')];
    if (jog) return ['on', latch ? tr('兩盞燈都亮著') : tr('點動中，放開就熄')];
    return latch ? ['on', tr('自保持中，按 btn_off 才熄')] : ['off', tr('兩盞燈都熄著')];
  },
  draw(_, io) {
    const g = stage(T.yellow, 9.4, 6, 4.6);
    g.shade(0.6, 0.8, 8.2, 2.6, 4.2, 0.13);
    g.box(0.6, 0.8, 1.3, 8.2, 0.6, 3.2, C.white);
    g.box(0.6, 0.8, 0, 8.2, 2.8, 1.3, C.teal);
    g.line([[4.7, 1.41, 1.5], [4.7, 1.41, 4.3]], '#C3CDC9', 0.06);
    g.text('y', 2.6, 1.42, 1.6, tr('點動'), 0.44, C.ink);
    g.text('y', 6.8, 1.42, 1.6, tr('自保持'), 0.44, C.ink);
    roundLamp(g, 2.6, 1.42, 3.2, 0.78, '#FFB02E', io.on('lamp_jog'));
    roundLamp(g, 6.8, 1.42, 3.2, 0.78, C.green, io.on('lamp_latch'));
    const spots: [string, number, string][] = [['btn_jog', 2.6, '#FFB02E'], ['btn_latch', 5.7, C.green], ['btn_off', 7.7, C.red]];
    spots.forEach(([n, x, c]) => {
      g.cyl('y', x, 3.6, 0.68, 0.46, 0.06, C.ink, { n: 10 });
      button(g, x, 3.66, 0.68, c, io.on(n), 0.36);
    });
    g.tag(2.6, 1.7, 3.6, -96, -34, 'lamp_jog', io.on('lamp_jog'));
    g.tag(6.8, 1.7, 3.6, 66, -58, 'lamp_latch', io.on('lamp_latch'));
    spots.forEach(([n, x], i) => g.tag(x, 3.9, 0.6, [-46, -52, 14][i], [52, 56, 62][i], n, io.on(n)));
    return g;
  },
});

/* ---------- B-06 樓梯雙控 ---------- */

const STEP_N = 8;
const stairZ = (x: number) => (x < 3.2 ? 3 : x > 8 ? 0 : 3 * (1 - (Math.floor((x - 3.2) / 0.6) + 1) / (STEP_N + 1)));

export const stairs = defineRig({
  ...T.slate,
  aria: tr('樓梯雙控燈的 2.5D 動畫'),
  smooth: ['px'],
  init: () => ({ px: 9.2, goal: 9.2, e: {} as Record<string, boolean> }),
  scan(s, io) {
    // 人走到剛被撥動的那個開關旁
    if (io.on('sw_down') !== Boolean(s.e.down)) s.goal = 9.2;
    if (io.on('sw_up') !== Boolean(s.e.up)) s.goal = 1.5;
    s.e = { down: io.on('sw_down'), up: io.on('sw_up') };
  },
  move(s, h) {
    s.px = toward(s.px, s.goal, h * 3.4);
  },
  status(_, io) {
    const differ = io.on('sw_down') !== io.on('sw_up');
    if (io.on('hall_lamp')) return differ ? ['on', tr('兩個開關狀態不同，燈亮')] : ['warn', tr('兩個開關狀態相同，燈卻亮著')];
    return differ ? ['off', tr('兩個開關狀態不同，燈還沒亮')] : ['off', tr('兩個開關狀態相同，燈熄')];
  },
  draw(s, io) {
    const on = io.on('hall_lamp');
    const g = stage(T.slate, 10.4, 4.6, 6.4);
    const tone = (c: string) => (on ? c : mix(darken(c, 0.5), '#2C3B5A', 0.25));
    walls(g, 10.4, 4.6, 6.3, tone('#F3DDA4'));
    const plateSwitch = (x: number, z: number, up: boolean) => {
      g.box(x - 0.26, 0, z - 0.36, 0.52, 0.08, 0.72, C.white);
      g.box(x - 0.13, 0.08, up ? z : z - 0.24, 0.26, 0.12, 0.24, up ? C.green : C.steel);
    };
    plateSwitch(9.4, 1.4, io.on('sw_down'));
    plateSwitch(1.1, 4.4, io.on('sw_up'));
    g.line([[5.4, 1.6, 6.3], [5.4, 1.6, 5.6]], C.ink, 0.06);
    g.cyl('z', 5.4, 1.6, 5.3, 0.55, 0.3, on ? '#F6C964' : C.steel, { n: 10 });
    bulb(g, 5.4, 1.6, 5.2, 0.28, on);
    const wood = tone('#D9B98A');
    g.box(0, 0.4, 0, 3.2, 3, 3, wood);
    const px = s.px;
    const who = () => person(g, px, 1.7, stairZ(px), C.blue, 1, 1.05);
    if (px < 3.2) who();
    for (let i = 0; i < STEP_N; i++) {
      const x = 3.2 + i * 0.6;
      g.box(x, 0.4, 0, 0.6, 3, 3 * (1 - (i + 1) / (STEP_N + 1)), wood);
      if (px >= x && px < x + 0.6) who();
    }
    if (px >= 8) who();
    g.text('y', 1.6, 3.42, 1.2, '2F', 0.7, C.white);
    g.text('z', 9.3, 3.8, 0.01, '1F', 0.7, C.white);
    g.tag(9.4, 0.2, 1.6, 26, -70, 'sw_down', io.on('sw_down'));
    g.tag(1.1, 0.2, 4.6, -88, -28, 'sw_up', io.on('sw_up'));
    g.tag(5.4, 1.6, 5.5, 72, -46, 'hall_lamp', on);
    return g;
  },
});

/* ---------- L-01 感應走廊燈 ---------- */

const ZONE: [number, number] = [4.4, 8.2];

export const corridor = defineRig({
  ...T.dusk,
  aria: tr('人體感應走廊燈的 2.5D 動畫'),
  sensors: ['pir'],
  smooth: ['px'],
  init: () => ({ px: 0.6, wait: 0, seen: false, since: 99 }),
  sense: (s) => ({ pir: s.px > ZONE[0] && s.px < ZONE[1] }),
  scan(s, io, dt) {
    s.since = io.on('pir') ? 0 : s.since + dt;
  },
  reload(s) {
    s.since = 99;
  },
  move(s, h, io) {
    if (!io.auto) {
      if (io.on('pir')) s.px = s.px < 6.2 || s.px > ZONE[1] ? toward(s.px > ZONE[1] ? ZONE[0] : s.px, 6.3, h * 5) : s.px;
      else if (s.px > ZONE[0]) s.px = Math.min(12.4, s.px + h * 3);
      return;
    }
    if (s.px < 12.4) s.px += h * 2.1;
    else {
      s.wait += h;
      if (s.wait > 4.2) {
        s.px = 0.1;
        s.wait = 0;
      }
    }
  },
  status(s, io) {
    const on = io.on('hall_lamp');
    if (io.on('manual_on')) return on ? ['on', tr('手動長亮')] : ['off', tr('manual_on 已開，燈還沒亮')];
    if (io.on('pir')) return on ? ['on', tr('有人經過，燈亮')] : ['off', tr('有人經過，燈還沒亮')];
    if (on) return s.since > 3.3 ? ['warn', tr('人離開超過 3 秒，燈還亮著')] : ['on', tr('人剛離開，延時 3 秒後熄燈')];
    return ['off', s.since > 2.8 ? tr('走廊沒有人，燈熄') : tr('人一離開燈就熄了，應該再亮 3 秒')];
  },
  draw(s, io) {
    const on = io.on('hall_lamp');
    const pir = io.on('pir');
    const g = stage(T.dusk, 12.4, 4.4, 4.4);
    const tone = (c: string) => (on ? c : mix(darken(c, 0.52), '#3A3663', 0.35));
    walls(g, 12.4, 4.4, 4.3, tone('#EFD9B0'));
    [1.2, 4.4, 9.4].forEach((x, i) => {
      g.box(x, 0, 0, 1.5, 0.06, 2.9, tone(['#8F6B4A', '#5E7F8C', '#8F6B4A'][i]));
      g.dot(x + 1.25, 0.12, 1.4, 0.09, C.yellow);
    });
    g.line([[0, 0.02, 0.2], [12.4, 0.02, 0.2]], tone('#A98F66'), 0.12);
    if (on) [2.6, 6.3, 10].forEach((x) => g.poly([[x - 1.9, 0.6, 0.01], [x + 1.9, 0.6, 0.01], [x + 1.9, 4, 0.01], [x - 1.9, 4, 0.01]], '#FFE9B0', 0.4));
    // 感應範圍
    g.poly([[ZONE[0], 1.1, 0.02], [ZONE[1], 1.1, 0.02], [ZONE[1], 3.6, 0.02], [ZONE[0], 3.6, 0.02]], pir ? C.green : '#8F8AC2', 0.4);
    if (s.px > 0.3 && s.px < 12.2) person(g, s.px, 2.4 + Math.sin(s.px * 5) * 0.04, 0, C.orange, 1, 1.3);
    [2.6, 6.3, 10].forEach((x) => {
      g.box(x - 0.8, 1.6, 4.05, 1.6, 0.6, 0.18, on ? '#FFE3A0' : C.steel);
      if (on) g.dot(x, 1.9, 4, 1, '#FFC94D', 0.2);
    });
    g.box(6, 0, 3.5, 0.6, 0.4, 0.4, C.white);
    g.lamp(6.3, 0.42, 3.62, 0.1, C.green, pir);
    g.poly([[6.3, 0.4, 3.6], [ZONE[0], 3.6, 0.02], [ZONE[1], 3.6, 0.02]], pir ? C.green : '#FFFFFF', 0.1);
    g.tag(6.3, 0.4, 3.8, -60, -52, 'pir', pir);
    g.tag(10, 1.9, 4.1, 46, -46, 'hall_lamp', on);
    return g;
  },
});

/* ---------- BM-29 照明時段 ---------- */

const HOUR = 3600;
const CLOUDS: [number, number][] = [[10 * HOUR, 11 * HOUR], [14 * HOUR, 14.6 * HOUR]];
/** 光感翻轉的時刻：清晨、雲影與傍晚 */
const LUX_EDGES = [8 * HOUR, ...CLOUDS.flat(), 16.5 * HOUR];
const isDim = (sec: number) => sec < 8 * HOUR || sec >= 16.5 * HOUR || CLOUDS.some(([a, b]) => sec >= a && sec < b);
const daylight = (sec: number) => clamp((sec - 5 * HOUR) / (2.4 * HOUR), 0, 1) * clamp((19 * HOUR - sec) / (2.4 * HOUR), 0, 1);
const tod = (v: unknown, fallback: number) => (typeof v === 'number' ? v / 1000 : fallback);

function clockRate(sec: number, manual: number): number {
  const near = (at: number, before: number, after: number) => sec > at - before && sec < at + after;
  if (LUX_EDGES.some((e) => near(e, 40, 90))) return 3;
  if ([6, 7.5, 18].some((h) => near(h * HOUR, 60, 60))) return 5;
  if (manual > 0) return 30;
  return sec > 19 * HOUR || sec < 5.2 * HOUR ? 150 : 40;
}

export const siteLighting = defineRig({
  ...T.slate,
  aria: tr('廠區日夜照明的 2.5D 動畫'),
  sensors: ['rtc_tod', 'lux_low'],
  presets: { workday: true },
  pace: { tickMs: 100, cycles: (s) => clockRate(wrap((s as { clock: number }).clock, 86400), (s as { man: number }).man) },
  smooth: ['clock'],
  maxStep: 1e6,
  init: () => ({ clock: 7.47 * HOUR, man: 0, rate: 1, dark: 0, e: {} as Record<string, boolean> }),
  sense: (s) => {
    const sec = wrap(s.clock, 86400);
    return { rtc_tod: Math.round(sec) * 1000, lux_low: isDim(sec) };
  },
  scan(s, io, dt) {
    s.rate = dt;
    s.man = Math.max(0, (rising(s.e, 'man', io.on('manual')) ? 1801 : s.man) - dt);
    s.dark = io.on('lux_low') ? Math.max(0, s.dark) + dt : Math.min(0, s.dark) - dt;
  },
  reload(s) {
    s.man = 0;
    s.dark = 0;
  },
  move(s, h, io) {
    if (io.auto) s.clock += h;
    else {
      const want = tod(s.v.rtc_tod, wrap(s.clock, 86400));
      s.clock += want - wrap(s.clock, 86400);
    }
  },
  status(s, io) {
    const sec = tod(s.v.rtc_tod, wrap(s.clock - s.rate, 86400));
    const night = sec >= 18 * HOUR || sec < 6 * HOUR;
    const work = io.on('workday') && sec >= 7.5 * HOUR && sec < 18 * HOUR;
    const main = io.on('light_main');
    if (io.on('light_night') && !night) return ['warn', tr('還沒到夜間，安全燈卻亮著')];
    if (!io.on('light_night') && night) return ['off', tr('夜間了，安全燈還沒亮')];
    if (main && s.man <= 0 && !work) return ['warn', tr('不在工作時段，主照明卻亮著')];
    if (main && s.man <= 0 && s.dark > 0 && s.dark < 50) return ['on', tr('主照明亮，照度不足計時中')];
    // 快轉時一次更新就過了好幾十秒，快到時間的那一格不能算錯
    if (s.man > Math.max(5, s.rate * 2) && !main) return ['off', tr('手動延長 30 分鐘內，主照明沒有亮')];
    if (work && s.dark > 70 && !main) return ['off', tr('照度不足超過 60 秒，主照明還沒亮')];
    if (main) return ['on', s.man > 0 ? tr('手動延長照明中') : tr('工作時段照度不足，主照明亮')];
    return night ? ['on', tr('夜間，安全燈亮')] : ['off', tr('白天光線充足，主照明熄')];
  },
  draw(s, io) {
    const sec = wrap(s.clock, 86400);
    const cloud = CLOUDS.some(([a, b]) => sec >= a && sec < b);
    const day = daylight(sec) * (cloud ? 0.72 : 1);
    const [main, night, lux] = [io.on('light_main'), io.on('light_night'), io.on('lux_low')];
    const tone = (c: string) => mix(darken(c, 0.62), c, 0.25 + day * 0.75);
    const g = stage({ ...T.slate, floor: tone('#C9D6C4'), grid: tone('#B7C6B1') } as never, 11, 7.6, 5);
    g.sky = mix('#141F33', '#8FC0DC', day);
    // 太陽與月亮沿著天空走
    const arc = (h: number, c: string, r: number) => {
      const u = (sec / HOUR - h) / 12;
      if (u < 0 || u > 1) return;
      g.dot(1 + u * 9, 0, 3.6 + Math.sin(u * Math.PI) * 2.4, r * 1.7, c, 0.2);
      g.dot(1 + u * 9, 0, 3.6 + Math.sin(u * Math.PI) * 2.4, r, c);
    };
    arc(6, '#FFD45C', 0.55);
    arc(sec < 12 * HOUR ? -6 : 18, '#E9EEF5', 0.4);
    if (cloud) [[3.6, 5.2, 0.6], [4.3, 5.45, 0.75], [5.1, 5.2, 0.6]].forEach(([x, z, r]) => g.dot(x, 0.4, z, r, '#C9D3DA', 0.95));
    // 廠房
    g.shade(1, 1, 6.6, 3.4, 3, 0.15);
    g.box(1, 1, 0, 6.6, 3.4, 2.9, tone('#E2DACA'));
    for (let i = 0; i < 3; i++) {
      const x = 1 + i * 2.2;
      g.poly([[x, 4.4, 2.9], [x + 2.2, 4.4, 2.9], [x + 2.2, 4.4, 3.7]], tone('#8FA5AD'));
      g.poly([[x, 4.4, 2.9], [x + 2.2, 4.4, 3.7], [x + 2.2, 1, 3.7], [x, 1, 2.9]], tone('#6F8D99'));
    }
    g.poly([[7.6, 1, 2.9], [7.6, 4.4, 2.9], [7.6, 4.4, 3.7], [7.6, 1, 3.7]], tone('#56707B'));
    const glass = main ? '#FFE08A' : tone('#5D7886');
    for (let i = 0; i < 4; i++) g.poly([[1.4 + i * 1.55, 4.42, 1.2], [2.5 + i * 1.55, 4.42, 1.2], [2.5 + i * 1.55, 4.42, 2.3], [1.4 + i * 1.55, 4.42, 2.3]], glass);
    [1.5, 2.8].forEach((y) => g.poly([[7.62, y, 1.2], [7.62, y + 0.9, 1.2], [7.62, y + 0.9, 2.3], [7.62, y, 2.3]], main ? '#F2C968' : tone('#47616E')));
    if (main) g.poly([[1.2, 4.45, 0.01], [7.4, 4.45, 0.01], [7.9, 5.5, 0.01], [0.8, 5.5, 0.01]], '#FFE08A', 0.35);
    tree(g, 9.6, 1.2, 1.1);
    // 光感與戶外安全燈
    g.box(4.1, 2.4, 3.6, 0.4, 0.4, 0.4, C.white);
    g.lamp(4.3, 2.82, 3.86, 0.11, C.green, lux);
    [2.2, 5.6, 9].forEach((x) => {
      g.cyl('z', x, 6.5, 0, 0.09, 2.3, C.ink, { n: 4 });
      if (night) g.poly(g.circle('z', x, 6.5, 0.02, 1.25, 22), '#FFD98A', 0.45);
      bulb(g, x, 6.5, 2.4, 0.22, night);
    });
    const hh = String(Math.floor(sec / HOUR)).padStart(2, '0');
    const mm = String(Math.floor((sec % HOUR) / 60)).padStart(2, '0');
    g.cyl('z', 9.8, 4.6, 0, 0.12, 1.2, C.steel, { n: 4 });
    panel(g, 8.5, 4.7, 1.2, 2.5, 1.5, [[`${hh}:${mm}`, '#FFC94D'], [tr('快轉 ×{0}', Math.round(s.rate * 10)), lighten(C.steel, 0.5)]], 0.5);
    g.tag(4.3, 2.8, 4, -96, -40, 'lux_low', lux, 'info');
    g.tag(2.4, 4.45, 1.8, -86, 20, 'light_main', main);
    g.tag(9, 6.5, 2.4, 16, 96, 'light_night', night);
    return g;
  },
});
