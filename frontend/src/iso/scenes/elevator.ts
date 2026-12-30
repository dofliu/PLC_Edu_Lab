/** BM-13 三層樓電梯：呼叫登記、順向停靠、開關門與乘客。 */
import { Iso, clamp, darken, type IsoScene } from '../engine';
import { isOn, substeps, type Machine, type Vars } from '../machine';
import { tr } from '../../i18n';

interface Person {
  id: number;
  f: number;
  /** 要去的樓層；0 表示門在別的樓層一開就出去 */
  to: number;
  st: 'wait' | 'in' | 'ride' | 'out' | 'bye';
  u: number;
  k: number;
  slot: number;
  c: string;
}

interface ElevatorState {
  t: number;
  /** 車廂高度，1–3 對應樓層 */
  pos: number;
  door: number;
  up: boolean;
  down: boolean;
  open: boolean;
  lamps: boolean[];
  at: boolean[];
  /** 上一次掃描的呼叫按鈕，用來判斷剛按下 */
  calls: boolean[];
  ppl: Person[];
  id: number;
  /** 沒有任何動作的時間；程式換狀態時本來就會空一次掃描 */
  idle: number;
  demo: { st: number; t: number; req: boolean[]; sp: number; cur: number };
}

const FLOORS = [1, 2, 3];
/** 每秒走幾層；100 ms 掃描一次走 0.04 層，一定會停在樓層上被感測器看到 */
const LIFT_SPEED = 0.4;
const SHIRTS = ['#E5432D', '#2E6FD9', '#F2B21B', '#17A667', '#7A4FB5'];

const floorOf = (s: ElevatorState) => FLOORS.find((f) => s.at[f - 1]) ?? 0;

function readFloors(s: ElevatorState) {
  s.at = [s.pos <= 1.03, Math.abs(s.pos - 2) < 0.03, s.pos >= 2.97];
}

function addPerson(s: ElevatorState, f: number, to: number) {
  const slot = s.ppl.filter((p) => p.st === 'wait' && p.f === f).length;
  if (slot >= 3 || s.ppl.length >= 6) return;
  s.ppl.push({ id: s.id, f, to, st: 'wait', u: 0, k: 0, slot, c: SHIRTS[s.id % SHIRTS.length] });
  s.id++;
}

function movePeople(s: ElevatorState, h: number) {
  const at = floorOf(s);
  const enter = at > 0 && s.door > 0.9;
  s.ppl.forEach((p) => {
    if (p.st === 'wait' && enter && at === p.f) p.st = 'in';
    if (p.st === 'ride' && enter && (p.to ? at === p.to : at !== p.f)) {
      p.to = at;
      p.st = 'out';
      p.u = 1;
    }
    if (p.st === 'in') {
      p.u = Math.min(1, p.u + h / 0.8);
      if (p.u >= 1) p.st = 'ride';
    } else if (p.st === 'out') {
      p.u = Math.max(0, p.u - h / 0.8);
      if (p.u <= 0) p.st = 'bye';
    } else if (p.st === 'bye') p.k += h / 1.2;
  });
  s.ppl = s.ppl.filter((p) => p.k < 1);
}

export const elevatorMachine: Machine<ElevatorState> = {
  sensors: ['at1', 'at2', 'at3'],
  smooth: new Set(['t', 'pos', 'door', 'u', 'k']),
  init: () => ({
    t: 0,
    pos: 1,
    door: 0,
    up: false,
    down: false,
    open: false,
    lamps: [false, false, false],
    at: [true, false, false],
    calls: [false, false, false],
    ppl: [],
    idle: 0,
    id: 0,
    demo: { st: 0, t: 0, req: [false, false, false], sp: 0.4, cur: 1 },
  }),
  sense: (s) => ({ at1: s.at[0], at2: s.at[1], at3: s.at[2] }),
  advance(s, dt, vars, auto) {
    s.up = isOn(vars, 'up');
    s.down = isOn(vars, 'down');
    s.open = isOn(vars, 'door_open');
    s.idle = s.up || s.down || s.open ? 0 : s.idle + dt;
    s.lamps = FLOORS.map((f) => isOn(vars, `lamp${f}`));
    const calls = FLOORS.map((f) => isOn(vars, `call${f}`));
    calls.forEach((on, i) => {
      if (on && !s.calls[i] && !s.ppl.some((p) => p.st === 'wait' && p.f === i + 1)) addPerson(s, i + 1, 0);
    });
    s.calls = calls;

    const told = auto ? 0 : (FLOORS.find((f) => isOn(vars, `at${f}`)) ?? 0);
    // 停在樓層之間時，手動模式不會自己到站，要等學生送出 at
    const low = Math.max(0.88, auto ? 0 : Math.ceil(s.pos - 1 - 1e-6) + 0.12);
    const high = Math.min(3.12, auto ? 9 : Math.floor(s.pos + 1 + 1e-6) - 0.12);
    substeps(dt, (h) => {
      s.t += h;
      s.door = clamp(s.door + (s.open ? h : -h) / 0.6, 0, 1);
      if (told) s.pos += clamp(told - s.pos, -1.6 * h, 1.6 * h);
      else if (s.up !== s.down && s.door < 0.02) {
        // 門沒關好時，門鎖開關會擋住馬達
        const from = s.pos;
        const to = from + (s.up ? 1 : -1) * LIFT_SPEED * h;
        const floor = Math.round(to);
        const arrive = Math.abs(from - floor) > 1e-6 && (from - floor) * (to - floor) <= 1e-9;
        s.pos = arrive ? floor : clamp(to, Math.min(from, low), Math.max(from, high));
      } else if (floorOf(s) && !s.up && !s.down) {
        // 平層：停車後微調到和樓面對齊
        s.pos += clamp(floorOf(s) - s.pos, -0.1 * h, 0.1 * h);
      }
      readFloors(s);
      if (!auto) s.at = FLOORS.map((f) => f === told && Math.abs(s.pos - f) < 0.03);
      movePeople(s, h);
    });
    if (!auto) s.at = FLOORS.map((f) => isOn(vars, `at${f}`));
  },
  status(s, vars) {
    const at = FLOORS.find((f) => isOn(vars, `at${f}`)) ?? 0;
    if (s.up && s.down) return { text: tr('上行、下行同時輸出，電梯不敢動'), tone: 'warn' };
    if (s.open && (s.up || s.down)) return { text: tr('門開著，馬達卻還在轉'), tone: 'warn' };
    if (s.up && at === 3) return { text: tr('已經到 3 樓，卻還在上行'), tone: 'warn' };
    if (s.down && at === 1) return { text: tr('已經到 1 樓，卻還在下行'), tone: 'warn' };
    if (s.open && !at) return { text: tr('車廂不在樓層，門卻打開了'), tone: 'warn' };
    if (s.up) return { text: tr('上行中'), tone: 'on' };
    if (s.down) return { text: tr('下行中'), tone: 'on' };
    if (s.open) return { text: tr('{0} 樓開門中', at), tone: 'on' };
    if (!at) return { text: tr('電梯停在樓層之間'), tone: 'off' };
    if (s.idle > 0.5 && s.ppl.some((p) => p.st === 'wait')) return { text: tr('有人在等，電梯還沒動'), tone: 'off' };
    return { text: tr('停在 {0} 樓', at), tone: 'off' };
  },
};

/** 首頁示範：乘客自己上門按鈕，控制邏輯等同參考解 */
function demoControl(s: ElevatorState, dt: number): Vars {
  const d = s.demo;
  d.sp -= dt;
  if (d.sp <= 0) {
    const f = [3, 1, 2, 3, 2, 1][s.id % 6];
    addPerson(s, f, FLOORS.filter((x) => x !== f)[s.id % 2]);
    d.sp = 4.6;
  }
  const at = floorOf(s);
  if (at) d.cur = at;
  s.ppl.forEach((p) => {
    if (p.st === 'wait' && !(d.st === 3 && at === p.f)) d.req[p.f - 1] = true;
    if (p.st === 'ride' && !(d.st === 3 && at === p.to)) d.req[p.to - 1] = true;
  });
  const want = (lo: number, hi: number) => d.req.some((r, i) => r && i + 1 >= lo && i + 1 <= hi);
  if (d.st === 0) {
    if (at && d.req[at - 1]) d.st = 3;
    else if (want(d.cur + 1, 3)) d.st = 1;
    else if (want(1, d.cur - 1)) d.st = 2;
  } else if ((d.st === 1 && (at === 3 || (at === 2 && d.req[1]))) || (d.st === 2 && (at === 1 || (at === 2 && d.req[1])))) d.st = 3;
  if (d.st === 3) {
    if (at) d.req[at - 1] = false;
    d.t += dt;
    if (d.t >= 3) d.st = 0;
  }
  if (d.st !== 3) d.t = 0;
  return {
    up: d.st === 1,
    down: d.st === 2,
    door_open: d.st === 3,
    lamp1: d.req[0],
    lamp2: d.req[1],
    lamp3: d.req[2],
  };
}

function drawPerson(g: Iso, x: number, y: number, z: number, c: string, o: number) {
  g.cyl('z', x, y, z, 0.27, 1, c, { n: 6, o });
  g.dot(x, y, z + 1.32, 0.29, '#F0C9A4', o);
  g.dot(x, y, z + 1.42, 0.27, '#3A2C28', o * 0.9);
  g.dot(x + 0.1, y + 0.1, z + 1.34, 0.22, '#F0C9A4', o);
}

export const elevator: IsoScene<ElevatorState> = {
  bg: '#A8C6D8',
  leader: '#14191D',
  warm: 6.6,
  aria: tr('三層樓電梯呼叫與停靠的 2.5D 動畫'),
  init: elevatorMachine.init,
  step(s, dt) {
    elevatorMachine.advance(s, dt, demoControl(s, dt), true);
  },
  draw(s) {
    const g = new Iso(19.8, 268, 212),
      H = 3.15,
      wall = '#E2694A';
    g.plate(12.5, 5.8, '#E6EFF3', '#D3E0E7');
    g.shade(0.2, 0.2, 11.2, 2.6, 4.5, 0.12);
    g.box(0.2, 0.2, 0, 11.2, 2.6, H * 3 + 0.3, wall, '#F0F4F3');
    // roof machine room
    g.box(3.8, 0.6, H * 3 + 0.3, 3.6, 2, 1, '#F7F3E4');
    g.disc('y', 5.6, 2.62, H * 3 + 0.85, 0.42, '#26343C');
    for (let i = 0; i < 4; i++) {
      const a = s.pos * 5 + (i * Math.PI) / 2;
      g.line([[5.6, 2.64, H * 3 + 0.85], [5.6 + Math.cos(a) * 0.36, 2.64, H * 3 + 0.85 + Math.sin(a) * 0.36]], '#F2B21B', 0.09);
    }
    // facade
    const Y = 2.8;
    for (let f = 0; f < 3; f++) {
      const z = f * H;
      [0.9, 2.3].forEach((x) => {
        g.poly([[x, Y, z + 0.95], [x + 1, Y, z + 0.95], [x + 1, Y, z + 2.45], [x, Y, z + 2.45]], '#F9D9A0');
        g.poly([[x + 0.45, Y, z + 0.95], [x + 0.55, Y, z + 0.95], [x + 0.55, Y, z + 2.45], [x + 0.45, Y, z + 2.45]], '#F7F3E4');
      });
      g.poly([[8.1, Y, z + 0.12], [9.3, Y, z + 0.12], [9.3, Y, z + 2.3], [8.1, Y, z + 2.3]], '#7C2F22');
      g.text('x', 11.42, 1.5, z + 1, f + 1 + 'F', 1.5, '#FFFFFF');
    }
    g.poly([[4.2, Y, 0], [7, Y, 0], [7, Y, H * 3 + 0.3], [4.2, Y, H * 3 + 0.3]], '#38505F');
    g.line([[4.6, Y + 0.05, 0.1], [4.6, Y + 0.05, H * 3 + 0.2]], '#8A9FAC', 0.12);
    g.line([[6.6, Y + 0.05, 0.1], [6.6, Y + 0.05, H * 3 + 0.2]], '#8A9FAC', 0.12);
    [1, 2].forEach((f) => {
      g.box(0.2, Y, f * H - 0.22, 3.8, 1.7, 0.22, '#F7F3E4');
      g.glass(0.2, Y, f * H, 3.8, 1.7, 0.75, '#FFFFFF', 0.4);
    });
    // cab
    const z = (s.pos - 1) * H + 0.08,
      x0 = 4.35,
      x1 = 6.95,
      y0 = Y + 0.1,
      y1 = Y + 1.75,
      h = 2.55;
    g.shade(x0, y0, x1 - x0, y1 - y0, 0.6, 0.18);
    g.line([[5.2, y0 + 0.3, z + h], [5.2, y0 + 0.3, H * 3 + 0.7]], '#26343C', 0.06);
    g.line([[6, y0 + 0.3, z + h], [6, y0 + 0.3, H * 3 + 0.7]], '#26343C', 0.06);
    g.box(x0, y0, z - 0.12, x1 - x0, y1 - y0, 0.12, '#26343C', '#F7E3AE');
    g.poly([[x0, y0, z], [x1, y0, z], [x1, y0, z + h], [x0, y0, z + h]], '#FFF3CF');
    g.poly([[x0, y0, z], [x0, y1, z], [x0, y1, z + h], [x0, y0, z + h]], '#F3DDA2');
    const px = (p: Person) => {
      const a = 8.6 + p.slot * 0.85,
        b = 5.1 + (p.id % 3) * 0.62;
      return a + (b - a) * p.u;
    };
    s.ppl
      .filter((p) => p.st === 'ride' || (p.u > 0.45 && p.st !== 'bye'))
      .sort((a, b) => px(a) - px(b))
      .forEach((p) => drawPerson(g, px(p), 3.75, z, p.c, 1));
    const mid = (y0 + y1) / 2,
      sl = s.door * (y1 - y0) * 0.44,
      dc = s.open ? '#8FE0BC' : '#C4D2DA';
    [[y0, mid - sl], [mid + sl, y1]].forEach(([a, b]) =>
      g.poly([[x1, a, z], [x1, b, z], [x1, b, z + h], [x1, a, z + h]], darken(dc, 0.12), 0.96, '#5C6B73', 0.8),
    );
    g.poly([[x0, y1, z], [x1, y1, z], [x1, y1, z + h], [x0, y1, z + h]], '#BFE3F2', 0.28);
    g.outline([[x0, y1, z], [x1, y1, z], [x1, y1, z + h], [x0, y1, z + h]], '#F2B21B', 3.4);
    g.line([[x0 + 0.5, y1, z + 0.4], [x0 + 1.2, y1, z + 2.1]], '#FFFFFF', 0.1, { so: 0.6 });
    g.box(x0 - 0.05, y0, z + h, x1 - x0 + 0.1, y1 - y0 + 0.05, 0.28, '#F2B21B');
    // right landings
    [0, 1, 2].forEach((f) => {
      const b = f * H;
      if (f) g.box(7.15, Y, b - 0.22, 4.25, 1.7, 0.22, '#F7F3E4');
      g.box(7.35, Y, b + 1.05, 0.42, 0.12, 0.7, '#26343C');
      g.lamp(7.56, Y + 0.14, b + 1.42, 0.13, '#FFB020', s.lamps[f]);
      s.ppl
        .filter((p) => (p.f === f + 1 && (p.st === 'wait' || p.st === 'in')) || (p.to === f + 1 && (p.st === 'out' || p.st === 'bye')))
        .filter((p) => p.u <= 0.45 || p.st === 'bye')
        .sort((a, c) => px(a) - px(c))
        .forEach((p) => drawPerson(g, px(p) + p.k * 1.4, 3.75, b, p.c, 1 - p.k * 0.9));
      if (f) g.glass(7.15, Y, b, 4.25, 1.7, 0.75, '#FFFFFF', 0.36);
    });
    [[1.2, 5.1], [2.6, 5.3]].forEach(([x, y]) => {
      g.shade(x - 0.4, y - 0.4, 0.8, 0.8, 1.6, 0.12);
      g.cyl('z', x, y, 0, 0.11, 0.6, '#7A5A3C', { n: 4 });
      g.cyl('z', x, y, 0.55, 0.55, 0.55, '#3E8F6B', { n: 8 });
      g.cyl('z', x, y, 1.1, 0.4, 0.5, '#4FA57E', { n: 8 });
    });
    [[182, 34], [172, -6], [150, -34]].forEach(([dx, dy], f) => g.tag(7.56, 2.95, 1.42 + H * f, dx, dy, `lamp${f + 1}`, s.lamps[f]));
    const drive = [s.up && 'up', s.down && 'down', s.open && 'door_open'].filter(Boolean);
    g.tag(x0, y1, z + 1.3, -96, -8, drive.join(' + ') || tr('停止'), drive.length > 0, drive.length > 1 ? 'warn' : 'ok');
    const at = floorOf(s);
    FLOORS.forEach((f) => g.lamp(4.6, Y + 0.12, (f - 1) * H + 2.9, 0.12, '#2BD98F', s.at[f - 1]));
    if (at) g.tag(4.6, Y + 0.12, (at - 1) * H + 2.9, -88, -30, `at${at}`, true);
    return g;
  },
};
