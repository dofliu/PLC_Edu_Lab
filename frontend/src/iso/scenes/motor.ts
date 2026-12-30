/** B-01 馬達啟停：電控箱、三相馬達、負載輪與操作盒。有 drive 時完全由學生程式驅動；沒有時自動示範一輪。 */
import { Iso, TAU, darken, lighten, mix, type IsoScene, type Vec3 } from '../engine';
import { isOn, substeps, type Machine, type StageStatus, type Vars } from '../machine';
import { tr } from '../../i18n';

export interface MotorDrive {
  start: boolean;
  stop: boolean;
  overload: boolean;
  reset: boolean;
  motor: boolean;
  fault: boolean;
}

interface MotorState extends MotorDrive {
  t: number;
  /** 轉子角度與轉速（0–1，帶慣性） */
  a: number;
  v: number;
}

export const motor: IsoScene<MotorState, MotorDrive> = {
  bg: '#1B5660',
  leader: '#FFFFFF',
  warm: 3.2,
  aria: tr('三相馬達、電控箱與操作盒的 2.5D 動畫'),
  init: () => ({ t: 0, a: 0, v: 0, start: false, stop: false, overload: false, reset: false, motor: false, fault: false }),
  step(s, dt, drive) {
    if (drive) Object.assign(s, drive);
    else {
      const c = s.t % 17,
        on = (a: number, b: number) => c > a && c < b;
      s.start = on(0.6, 1.2) || on(7, 7.6) || on(12.4, 13) || on(15.4, 16);
      s.stop = on(5, 5.6);
      s.overload = on(10, 11.8);
      s.reset = on(13.8, 14.4);
      if (s.overload) s.fault = true;
      else if (s.reset) s.fault = false;
      if (s.stop || s.fault) s.motor = false;
      else if (s.start) s.motor = true;
    }
    s.t += dt;
    s.v += ((s.motor ? 1 : 0) - s.v) * (dt ? Math.min(1, dt * (s.motor ? 2.4 : 1.7)) : 1);
    s.a += s.v * dt * 7;
  },
  draw(s) {
    const g = new Iso(29.5, 270, 108),
      hot = s.fault ? 0.3 : 0,
      body = mix('#2F7F95', '#C2452D', hot);
    g.plate(11, 7, '#DCE4E1', '#C6D1CD');
    g.outline([[2.1, 2.5, 0], [9.6, 2.5, 0], [9.6, 6, 0], [2.1, 6, 0]], '#F2B21B', 4.5);
    g.shade(7.1, 0.5, 2.6, 1.3, 4.3);
    g.shade(3, 3, 5.9, 2.2, 2.6);
    g.shade(0.7, 5.1, 1.1, 1, 2);
    // cabinet
    g.box(7.1, 0.5, 0, 2.6, 1.3, 0.3, '#3A464D');
    g.box(7.1, 0.5, 0.3, 2.6, 1.3, 4, '#EEF1EE');
    g.poly([[7.3, 1.8, 0.6], [9.5, 1.8, 0.6], [9.5, 1.8, 4.1], [7.3, 1.8, 4.1]], '#26343C');
    g.line([[7.4, 1.82, 2.95], [9.4, 1.82, 2.95]], '#8A979E', 0.09);
    g.line([[7.4, 1.82, 1.6], [9.4, 1.82, 1.6]], '#8A979E', 0.09);
    const pull = s.motor ? 0.06 : 0.2;
    g.box(7.6, 1.8, 2.5, 0.75, 0.3, 1, '#D8DEDC');
    g.box(7.78, 2.1, 2.8, 0.4, pull, 0.4, s.motor ? '#19C37D' : '#5C6B73');
    g.box(8.55, 1.8, 2.5, 0.7, 0.26, 1, '#3D4B54');
    g.lamp(8.9, 2.08, 3.25, 0.09, '#19C37D', s.motor);
    g.box(7.6, 1.8, 1.2, 0.75, 0.3, 0.85, '#F2B21B');
    g.box(7.85, 2.1, 1.5, 0.22, 0.08, 0.22, s.overload ? '#E5432D' : '#F7F3E4');
    g.text('y', 8.4, 1.82, 3.72, 'K1', 0.34, '#EEF1EE');
    // tower light
    g.cyl('z', 8.4, 1.1, 4.3, 0.1, 0.35, '#5C6B73', { n: 4 });
    g.cyl('z', 8.4, 1.1, 4.65, 0.24, 0.42, s.motor ? '#19C37D' : '#1D5B45', { n: 6 });
    g.cyl('z', 8.4, 1.1, 5.09, 0.24, 0.42, s.fault ? '#FF5A3C' : '#6E2C22', { n: 6 });
    if (s.motor) g.dot(8.4, 1.1, 4.86, 0.62, '#19C37D', 0.25);
    if (s.fault) g.dot(8.4, 1.1, 5.3, 0.85, '#FF5A3C', 0.32);
    // cable
    const cab: Vec3[] = [[8.1, 1.9, 0.05], [8.1, 2.35, 0.05], [5.1, 2.35, 0.05], [5.1, 2.8, 0.05]];
    g.line(cab, '#26343C', 0.2);
    if (s.v > 0.05) g.line(cab, '#19C37D', 0.11, { da: [7, 9], df: -s.t * 60 });
    // motor
    g.box(3.6, 3.05, 0, 3, 2.3, 0.35, '#4A5860');
    g.box(3.8, 3.4, 0.35, 2.6, 1.6, 0.35, '#3A464D');
    g.cyl('x', 2.55, 4.2, 1.85, 1.14, 0.7, '#3A464D', { n: 12 });
    g.cyl('x', 3.25, 4.2, 1.85, 1.34, 3.1, body, { n: 22, fin: true });
    g.cyl('x', 6.35, 4.2, 1.85, 1.2, 0.4, darken(body, 0.12), { n: 14 });
    g.disc('x', 6.76, 4.2, 1.85, 0.62, darken(body, 0.42));
    g.box(4.2, 3.72, 3.1, 1.2, 0.95, 0.42, lighten(body, 0.12));
    g.cyl('x', 6.75, 4.2, 1.85, 0.24, 1.1, '#C9D2D4', { n: 6 });
    g.cyl('x', 7.3, 4.2, 1.85, 0.42, 0.4, '#5C6B73', { n: 8 });
    // load wheel
    g.cyl('x', 7.85, 4.2, 1.85, 1.5, 0.45, '#F2B21B', { n: 16, cap: '#F7C545' });
    g.disc('x', 8.31, 4.2, 1.85, 1.22, '#D9960C');
    for (let i = 0; i < 5; i++) {
      const a = -s.a + (i / 5) * TAU;
      g.poly(
        [[-0.17, 0.3], [0.17, 0.3], [0.12, 1.2], [-0.12, 1.2]].map(([u, r]): Vec3 => [8.32, 4.2 + Math.cos(a) * r - Math.sin(a) * u, 1.85 + Math.sin(a) * r + Math.cos(a) * u]),
        '#F7C545',
      );
    }
    g.disc('x', 8.34, 4.2, 1.85, 0.36, '#26343C');
    g.dot(8.34, 4.2 + Math.cos(-s.a) * 1.36, 1.85 + Math.sin(-s.a) * 1.36, 0.1, '#26343C');
    if (s.v > 0.4)
      [0, 2.1, 4.2].forEach((o) => {
        const q: Vec3[] = [];
        for (let i = 0; i <= 7; i++) {
          const a = -s.a * 0.4 + o + i * 0.11;
          q.push([8.34, 4.2 + Math.cos(a) * 1.74, 1.85 + Math.sin(a) * 1.74]);
        }
        g.line(q, '#FFFFFF', 0.07, { so: s.v * 0.9 });
      });
    // push-button station
    g.box(0.95, 5.35, 0, 0.6, 0.5, 1.15, '#5C6B73');
    g.box(0.6, 5.1, 1.15, 1.3, 1, 0.95, '#F2B21B');
    const button = (x: number, z: number, c: string, on: boolean) => {
      g.cyl('y', x, 6.1, z, 0.2, on ? 0.08 : 0.2, on ? lighten(c, 0.3) : c, { n: 6, cap: on ? lighten(c, 0.35) : c });
      if (on) g.dot(x, 6.2, z, 0.42, c, 0.35);
    };
    button(0.92, 1.82, '#17A667', s.start);
    button(1.56, 1.82, '#D93A26', s.stop);
    button(1.24, 1.38, '#2E6FD9', s.reset);
    g.tag(0.92, 6.3, 1.82, -66, -26, 'start', s.start);
    g.tag(1.56, 6.3, 1.82, -26, -84, 'stop', s.stop, 'warn');
    g.tag(1.24, 6.3, 1.38, -44, 56, 'reset', s.reset, 'info');
    g.tag(4.8, 4.2, 3.5, -30, -74, 'motor', s.motor);
    g.tag(8.2, 2.1, 1.75, 118, 30, 'overload', s.overload, 'warn');
    g.tag(8.5, 1.1, 5.4, 88, -14, 'fault_lamp', s.fault, 'warn');
    return g;
  },
};

const readDrive = (vars: Vars): MotorDrive => ({
  start: isOn(vars, 'start'),
  stop: isOn(vars, 'stop'),
  overload: isOn(vars, 'overload'),
  reset: isOn(vars, 'reset'),
  motor: isOn(vars, 'motor'),
  fault: isOn(vars, 'fault_lamp'),
});

/** 工作台與過關動畫用的機台：這一題沒有感測器，按鈕全由學生操作 */
export const motorMachine: Machine<MotorState> = {
  sensors: [],
  smooth: new Set(['t', 'a', 'v']),
  init: motor.init,
  sense: () => ({}),
  advance(s, dt, vars) {
    const drive = readDrive(vars);
    substeps(dt, (h) => motor.step(s, h, drive));
  },
  status(_, vars): StageStatus {
    const d = readDrive(vars);
    if (d.motor && d.overload) return { text: tr('過載了，馬達卻還在轉'), tone: 'warn' };
    if (d.motor && d.stop) return { text: tr('按著停止，馬達卻還在轉'), tone: 'warn' };
    if (d.motor && d.fault) return { text: tr('故障燈亮著，馬達卻還在轉'), tone: 'warn' };
    if (d.fault) return { text: d.overload ? tr('過載跳脫，馬達停止') : tr('過載已排除，等待復歸'), tone: 'off' };
    if (d.overload) return { text: tr('過載跳脫，故障燈還沒亮'), tone: 'off' };
    return d.motor ? { text: tr('馬達運轉中'), tone: 'on' } : { text: tr('馬達停止'), tone: 'off' };
  },
};
