/**
 * 類比訊號（A-xx）的機台。現場都有一個不經過 PLC 的真實數值（壓力錶、料斗、水面），
 * 程式算出來的數字要跟它對得起來。原始值用 µA 表示：4000 是 4 mA，20000 是 20 mA。
 */
import { clamp, type Vec3 } from '../engine';
import { C, T, basin, beacon, bin, gauge, panel, pipe, pump, smoke, spark, stage, station, stream, valve } from '../parts';
import { blame, defineRig, rising, toward } from '../rig';
import { tr } from '../../i18n';

const SLACK = 0.25;
/** 換算的誤差容許值：四捨五入或無條件捨去都算對 */
const NEAR = 3;
/** 兩邊的數字對不上時，隔一秒才換一次要講的數字，不然狀態列會跳得看不清楚 */
const compare = (s: { told: [number, number] | null; wait: number }, real: number, shown: number, dt: number) => {
  if (Math.abs(shown - real) <= NEAR) s.told = null;
  else if (!s.told || (s.wait -= dt) <= 0) [s.told, s.wait] = [[real, shown], 1];
};
const mA = (raw: number) => `${(raw / 1000).toFixed(1)} mA`;

/* ---------- A-01 空氣桶壓力 ---------- */

/** 空氣桶自己打氣、用氣；最低的時候零點往下飄，送出 3.9 mA */
const AIR_TOP = 960;

export const airTank = defineRig({
  ...T.teal,
  aria: tr('空氣桶壓力傳送器的 2.5D 動畫'),
  sensors: ['raw'],
  smooth: ['p', 'a'],
  init: () => ({ p: 0, rest: 1.5, filling: true, a: 0, real: 0, told: null as [number, number] | null, wait: 0 }),
  sense: (s) => ({ raw: s.p <= 0 ? 3900 : Math.round(4000 + s.p * 16) }),
  scan(s, io, dt) {
    s.real = clamp((io.num('raw') - 4000) / 16, 0, 1000);
    compare(s, s.real, io.num('pressure'), dt);
  },
  move(s, h, io) {
    if (!io.auto) {
      s.p = s.real;
      return;
    }
    if (s.rest > 0) {
      s.rest -= h;
      return;
    }
    s.p = toward(s.p, s.filling ? AIR_TOP : 0, h * (s.filling ? 110 : 150));
    if (s.filling) s.a += h * 9;
    if (s.p >= AIR_TOP || s.p <= 0) [s.filling, s.rest] = [s.p <= 0, 1.8];
  },
  status(s, io) {
    const [p, lamp] = [io.num('pressure'), io.on('high_lamp')];
    if (p === 0 && s.real > 20) return ['off', tr('桶子有壓力了，pressure 還是 0')];
    if (s.real === 0 && p !== 0) return ['warn', tr('桶子沒有壓力，程式卻算出 {0} kPa', p)];
    if (Math.abs(p - s.real) > NEAR) {
      const [real, shown] = s.told ?? [s.real, p];
      return ['warn', tr('壓力錶是 {0} kPa，程式卻算出 {1} kPa', Math.round(real), shown)];
    }
    if (lamp && s.real < 795) return ['warn', tr('壓力沒有超過 800 kPa，高壓警示燈卻亮著')];
    if (!lamp && s.real > 805) return ['off', tr('超過 800 kPa 了，高壓警示燈還沒亮')];
    if (lamp) return ['on', tr('超過 800 kPa，高壓警示燈亮')];
    if (s.real === 0) return ['off', tr('桶子沒有壓力，pressure 是 0')];
    return ['on', s.filling ? tr('打氣中，程式算的和壓力錶一致') : tr('用氣中，程式算的和壓力錶一致')];
  },
  draw(s, io) {
    const g = stage(T.teal, 11.4, 7.4, 4.6);
    const [raw, p, lamp] = [io.num('raw'), io.num('pressure'), io.on('high_lamp')];
    const using = !s.filling && s.rest <= 0;
    // 空壓機
    g.shade(8, 1.1, 2.6, 1.6, 1.4, 0.15);
    pump(g, 8, 1.2, s.a, s.filling && s.rest <= 0, C.orange);
    pipe(g, [[8.35, 1.9, 1.4], [8.35, 1.9, 2.4], [7, 1.9, 2.4]], s.filling && s.rest <= 0, s.t);
    // 空氣桶
    g.shade(1.4, 1, 5.6, 2.2, 3, 0.17);
    [2.2, 5.6].forEach((x) => g.box(x, 1.1, 0, 0.5, 1.8, 1.1, C.ink));
    g.cyl('x', 1.3, 2, 2.1, 1.1, 0.3, C.silver, { n: 14 });
    g.cyl('x', 1.6, 2, 2.1, 1.25, 5, '#E9EDEA', { n: 18 });
    g.cyl('x', 6.6, 2, 2.1, 1.1, 0.3, C.silver, { n: 14 });
    if (using) smoke(g, 1.2, 2, 2.6, s.t, 1.4, '#EAF8FF');
    // 傳送器在桶頂，訊號線接到控制盤
    g.cyl('z', 5.6, 2, 3.3, 0.12, 0.3, C.steel, { n: 6 });
    g.box(5.25, 1.7, 3.6, 0.7, 0.6, 0.55, C.blue);
    g.lamp(5.6, 2.32, 3.88, 0.1, C.green, raw >= 3600);
    g.line([[5.95, 2, 3.8], [7.4, 2.6, 3.5], [7.4, 4.9, 3.5], [7.4, 5.2, 2.4]], '#FFC94D', 0.07);
    // 機械式壓力錶：不經過 PLC
    gauge(g, 3.5, 3.22, 2.2, 0.8, s.p / 1000);
    // 控制盤
    g.shade(5.9, 5.1, 3.6, 0.7, 2.6, 0.16);
    g.box(5.9, 5.1, 0, 3.6, 0.7, 2.6, C.steel);
    beacon(g, 9, 5.45, 2.6, C.red, lamp, 0.3);
    panel(g, 6.15, 5.97, 0.7, 3.1, 1.65, [[mA(raw), '#FFC94D'], [`${p} kPa`, Math.abs(p - s.real) > NEAR ? '#FF7A5C' : '#7CE38B']], 0.52);
    g.tag(5.6, 2, 4.15, 46, -24, `raw ${raw}`, raw > 4000, 'info');
    g.tag(3.5, 3.4, 2.2, -84, 34, tr('壓力錶 {0}', Math.round(s.real)), s.real > 0, 'info');
    g.tag(6.4, 6, 1.1, -74, 26, `pressure ${p}`, p > 0, Math.abs(p - s.real) > NEAR ? 'warn' : 'ok');
    g.tag(9, 5.45, 3.2, 40, -40, 'high_lamp', lamp, 'warn');
    return g;
  },
});

/* ---------- A-02 秤重進料 ---------- */

const FULL = 400;
/** 滿出來的重量 */
const SPILL = 520;
/** 斷線後幾秒，維修人員把線接好 */
const REPAIR = 3;

export const weighHopper = defineRig({
  ...T.sky,
  aria: tr('料斗秤重進料與斷線的 2.5D 動畫'),
  sensors: ['raw'],
  smooth: ['kg', 'load'],
  init: () => ({
    kg: 0,
    load: 0,
    /** 第幾次進料；每兩次會有一次把訊號線扯斷 */
    batch: 0,
    cut: false,
    snapped: false,
    fixing: 0,
    hold: 0,
    draining: false,
    spill: 0,
    /** 下面這些是 PLC 看到的情況 */
    lost: 0,
    latched: false,
    good: 0 as number | null,
    armed: false,
    late: 0,
    told: null as [number, number] | null,
    wait: 0,
    e: {} as Record<string, boolean>,
  }),
  sense: (s) => ({ raw: s.cut ? 0 : Math.round(4000 + s.kg * 32) }),
  scan(s, io, dt) {
    const [raw, open] = [io.num('raw'), io.on('fill_valve')];
    const ok = raw >= 3600;
    const real = (raw - 4000) / 32;
    s.lost = ok ? 0 : s.e.lost ? s.lost + dt : 0;
    s.e.lost = !ok;
    if (s.lost >= 0.5 - 1e-6) s.latched = true;
    else if (ok && io.on('reset')) s.latched = false;
    if (ok) s.good = real;
    if (ok) compare(s, real, io.num('weight'), dt);
    if (s.e.open && !open && ok && !s.latched && real < FULL - NEAR) blame(s, tr('還沒滿 400 公斤，進料閥就關了'));
    s.armed = io.on('start') || (open && s.armed);
    s.late = open && ok && real > FULL + NEAR ? s.late + dt : 0;
    s.e.open = open;
  },
  reload(s) {
    Object.assign(s, { lost: 0, latched: false, good: null, armed: false, late: 0 });
  },
  move(s, h, io) {
    const open = io.on('fill_valve');
    s.spill = Math.max(0, s.spill - h * 0.25);
    if (!io.auto) {
      s.cut = io.num('raw') < 3600;
      if (!s.cut) s.kg = clamp((io.num('raw') - 4000) / 32, 0, SPILL);
      return;
    }
    if (open) {
      if (s.kg < 5 && !s.draining) s.snapped = false;
      s.kg += h * 80;
      if (s.kg >= SPILL) {
        s.kg = SPILL;
        s.spill = 1;
        blame(s, s.cut ? tr('訊號線斷了，進料閥一直開著，料滿出來了') : tr('進料閥一直開著，料滿出來了'));
      }
    }
    // 第二次、第四次…進料到一半，訊號線被扯斷
    if (open && s.batch % 2 === 1 && !s.snapped && s.kg >= 200) [s.cut, s.snapped, s.fixing] = [true, true, 0];
    if (s.cut) {
      s.fixing += h * (open && s.kg < SPILL ? 0.35 : 1);
      if (s.fixing >= REPAIR) s.cut = false;
    }
    // 進料完成，等一下就放到下面的車上
    if (!open && !s.cut && !s.draining && s.kg >= FULL - 5) {
      s.hold += h;
      if (s.hold > 1.2) [s.draining, s.hold] = [true, 0];
    } else if (open) s.hold = 0;
    if (s.draining) {
      s.kg = Math.max(0, s.kg - h * 260);
      s.load = Math.min(1, s.load + h * 0.6);
      if (s.kg === 0) [s.draining, s.batch] = [false, s.batch + 1];
    } else if (open) s.load = Math.max(0, s.load - h * 0.6);
  },
  status(s, io) {
    const [raw, weight, open, alarm] = [io.num('raw'), io.num('weight'), io.on('fill_valve'), io.on('wire_break')];
    const ok = raw >= 3600;
    if (!ok) {
      if (s.lost > 0.5 + SLACK) {
        if (open) return ['warn', tr('訊號線斷了，進料閥卻還開著')];
        if (!alarm) return ['off', tr('訊號線斷了，斷線警報燈還沒亮')];
        return ['on', tr('斷線警報，進料閥已經關閉')];
      }
      if (s.good !== null && Math.abs(weight - s.good) > NEAR) return ['warn', tr('訊號斷了，weight 跟著變成 {0} 公斤', weight)];
      return ['off', tr('訊號不見了，等 0.5 秒確認')];
    }
    const real = (raw - 4000) / 32;
    if (alarm && !s.latched) return ['warn', tr('訊號正常，斷線警報燈卻亮著')];
    if (s.latched && !alarm) return ['warn', tr('沒有按 reset，警報自己解除了')];
    if (alarm && open) return ['warn', tr('斷線警報還沒解除，進料閥就打開了')];
    if (alarm) return ['off', tr('線接好了，按 reset 解除警報')];
    if (weight === 0 && real > 20) return ['off', tr('料斗裡有料了，weight 還是 0')];
    if (Math.abs(weight - real) > NEAR) {
      const [kg, shown] = s.told ?? [real, weight];
      return ['warn', tr('料斗是 {0} 公斤，程式卻算出 {1} 公斤', Math.round(kg), shown)];
    }
    if (open && !s.armed) return ['warn', tr('沒有按 start，進料閥自己打開了')];
    if (s.late > SLACK) return ['warn', tr('超過 400 公斤了，進料閥還開著')];
    if (open) return ['on', tr('進料中，滿 400 公斤就關閥')];
    if (s.draining) return ['on', tr('放料到下面的車上')];
    if (real >= FULL - NEAR) return ['on', tr('滿 400 公斤，進料閥關閉')];
    if (io.on('start')) return ['off', tr('按著 start，進料閥還沒開')];
    return ['off', s.kg > 5 ? tr('閥關著，按 start 繼續進料') : tr('料斗是空的，按 start 進料')];
  },
  draw(s, io) {
    const g = stage(T.sky, 11, 7.6, 5.8);
    const [raw, weight, open, alarm] = [io.num('raw'), io.num('weight'), io.on('fill_valve'), io.on('wire_break')];
    const [X, Y, W, D] = [1.6, 1.3, 2.6, 2.3];
    const [cx, cy] = [X + W / 2, Y + D / 2];
    const [z0, H] = [2.5, 1.9];
    g.shade(X, Y, W, D, 4.4, 0.16);
    // 下面的車斗
    g.box(X + 0.15, Y + 0.25, 0.2, W - 0.3, D - 0.5, 0.2, C.ink);
    bin(g, X + 0.25, Y + 0.35, W - 0.5, D - 0.7, 0.75, C.orange, () => s.load > 0.02 && g.box(X + 0.4, Y + 0.5, 0.42, W - 0.8, D - 1, 0.12 + s.load * 0.5, '#D9B36C'), 0.4);
    // 支架與荷重元
    const legs: [number, number][] = [[X - 0.1, Y - 0.1], [X + W - 0.15, Y - 0.1], [X - 0.1, Y + D - 0.15], [X + W - 0.15, Y + D - 0.15]];
    const leg = ([x, y]: [number, number]) => {
      g.box(x, y, 0, 0.25, 0.25, 2.15, C.steel);
      g.box(x - 0.05, y - 0.05, 2.15, 0.35, 0.35, 0.22, C.yellow);
    };
    legs.slice(0, 3).forEach(leg);
    if (s.draining) stream(g, cx, cy, 2, 0.7, s.t, '#D9B36C', 0.34);
    // 漏斗的下半段
    const tip: Vec3 = [cx, cy, 1.75];
    g.poly([[X, Y + D, z0 - 0.1], [X + W, Y + D, z0 - 0.1], [tip[0] + 0.3, tip[1] + 0.25, tip[2]], [tip[0] - 0.3, tip[1] + 0.25, tip[2]]], '#8FA3AD');
    g.poly([[X + W, Y, z0 - 0.1], [X + W, Y + D, z0 - 0.1], [tip[0] + 0.3, tip[1] + 0.25, tip[2]], [tip[0] + 0.3, tip[1] - 0.25, tip[2]]], '#64767F');
    basin(g, X, Y, z0 - 0.1, W, D, H, clamp(s.kg / 500, 0, 1), '#D9B36C');
    leg(legs[3]);
    // 進料管與進料閥
    pipe(g, [[0.3, cy, 5.2], [cx, cy, 5.2], [cx, cy, 4.75]], open, s.t, C.silver, 0.36, '#D9B36C');
    valve(g, cx - 0.9, cy, 5.2, open, 0.95);
    if (open) stream(g, cx, cy, 4.75, z0 + H * clamp(s.kg / 500, 0, 1), s.t, '#D9B36C', 0.3);
    if (s.spill > 0) {
      stream(g, X + W + 0.1, Y + D - 0.6, z0 + H - 0.1, 0.1, s.t, '#D9B36C', 0.26);
      g.disc('z', X + W + 0.3, Y + D - 0.4, 0.02, 0.5 + s.spill * 0.5, '#D9B36C');
    }
    // 訊號線：荷重元接到控制盤，斷線的時候中間掉下來
    const [a, b]: Vec3[] = [[X + W + 0.15, Y + D, 2.3], [6.9, 5.3, 2.5]];
    const live = raw >= 3600;
    if (live) g.line([a, [5.3, 4.5, 1.5], b], '#19A974', 0.09);
    else {
      g.line([a, [a[0] + 0.45, a[1] + 0.2, 1.3], [a[0] + 0.5, a[1] + 0.3, 0.5]], C.red, 0.09);
      g.line([b, [b[0] - 0.35, b[1], 1.6], [b[0] - 0.5, b[1] - 0.1, 0.7]], C.red, 0.09);
      if (s.lost < 0.8) spark(g, a[0] + 0.5, a[1] + 0.3, 0.5, s.t);
    }
    // 控制盤
    g.shade(6.6, 4.9, 3.4, 0.7, 2.5, 0.16);
    g.box(6.6, 4.9, 0, 3.4, 0.7, 2.5, C.steel);
    beacon(g, 9.5, 5.25, 2.5, C.red, alarm, 0.32);
    panel(g, 6.8, 5.77, 0.65, 3, 1.6, [[mA(raw), live ? '#FFC94D' : '#FF7A5C'], [`${weight} kg`, '#7CE38B']], 0.52);
    const [p1, p2] = station(g, 3.6, 5.6, [{ on: io.on('start') }, { on: io.on('reset'), c: C.blue }]);
    g.tag(cx - 0.9, cy, 5.85, -52, -10, 'fill_valve', open);
    g.tag(a[0], a[1], a[2], 72, -46, `raw ${raw}`, live, live ? 'info' : 'warn');
    g.tag(9.7, 5.8, 0.7, 40, 34, `weight ${weight}`, weight > 0, 'info');
    g.tag(9.5, 5.25, 3.1, 26, -40, 'wire_break', alarm, 'warn');
    g.tag(...p1, -62, -4, 'start', io.on('start'));
    g.tag(...p2, 30, 40, 'reset', io.on('reset'));
    return g;
  },
});

/* ---------- A-03 水位警報 ---------- */

/** 水位的走勢：[第幾秒, 平均水位]。在 800 和 200 附近各停一段，讓水面去晃 */
const TREND: [number, number][] = [[0, 520], [2.5, 780], [4, 795], [10, 800], [11.5, 880], [13, 880], [15, 775], [18, 772], [20, 640], [22.5, 560], [25.5, 230], [27, 208], [33, 203], [34, 150], [35.5, 150], [37.5, 228], [40, 230], [42, 420], [44, 520]];
const WAVE = 17;

export const waveTank = defineRig({
  ...T.deep,
  aria: tr('水面會晃的水槽與高低水位警報的 2.5D 動畫'),
  sensors: ['level'],
  smooth: ['mm', 'mean'],
  init: () => ({
    mm: 520,
    mean: 520,
    clock: 0,
    up: false,
    /** 照題目的規則，兩個警報現在該不該響 */
    hi: false,
    lo: false,
    hiLate: 0,
    loLate: 0,
    /** 這一次水位停在警報點附近，警報響了幾次 */
    rings: 0,
    e: {} as Record<string, boolean>,
  }),
  sense: (s) => ({ level: Math.round(s.mm) }),
  scan(s, io, dt) {
    const [v, hi, lo] = [io.num('level'), io.on('hi_alarm'), io.on('lo_alarm')];
    if (v >= 800) s.hi = true;
    else if (v <= 750) s.hi = false;
    if (v <= 200) s.lo = true;
    else if (v >= 250) s.lo = false;
    if (v > 300 && v < 700) s.rings = 0;
    // 應該還要響著，卻停了：水面晃一下就會發生一次
    if (s.e.hi && !hi && s.hi) blame(s, tr('水位 {0}，還沒降到 750，高水位警報就停了（響了 {1} 次）', v, s.rings));
    if (s.e.lo && !lo && s.lo) blame(s, tr('水位 {0}，還沒升到 250，低水位警報就停了（響了 {1} 次）', v, s.rings));
    if ((hi && !s.e.hi) || (lo && !s.e.lo)) s.rings += 1;
    Object.assign(s.e, { hi, lo });
    s.hiLate = hi !== s.hi ? s.hiLate + dt : 0;
    s.loLate = lo !== s.lo ? s.loLate + dt : 0;
  },
  reload(s) {
    Object.assign(s, { hi: false, lo: false, hiLate: 0, loLate: 0, rings: 0 });
  },
  move(s, h, io) {
    if (!io.auto) {
      s.mm = s.mean = clamp(io.num('level'), 0, 1000);
      return;
    }
    s.clock = (s.clock + h) % TREND[TREND.length - 1][0];
    const i = TREND.findIndex(([t]) => t > s.clock);
    const [[t0, a], [t1, b]] = [TREND[i - 1], TREND[i]];
    s.mean = a + ((b - a) * (s.clock - t0)) / (t1 - t0);
    s.up = b > a + 20;
    s.mm = s.mean + WAVE * Math.sin(s.t * 5.6);
  },
  status(s, io) {
    const [v, hi, lo] = [io.num('level'), io.on('hi_alarm'), io.on('lo_alarm')];
    if (hi && lo) return ['warn', tr('高水位和低水位警報同時在響')];
    if (s.hiLate > SLACK) {
      if (hi) return ['warn', v > 750 ? tr('水位還沒到 800，高水位警報就響了') : tr('水位降到 750 以下了，高水位警報還在響')];
      return ['off', tr('水位到過 800，還沒降到 750，高水位警報沒有響')];
    }
    if (s.loLate > SLACK) {
      if (lo) return ['warn', v < 250 ? tr('水位還沒到 200，低水位警報就響了') : tr('水位升到 250 以上了，低水位警報還在響')];
      return ['off', tr('水位到過 200，還沒升到 250，低水位警報沒有響')];
    }
    if (hi) return ['on', tr('高水位警報，降到 750 才解除')];
    if (lo) return ['on', tr('低水位警報，升到 250 才解除')];
    return ['off', v > 750 ? tr('水面在警報點附近晃，還沒到 800') : v < 250 ? tr('水面在警報點附近晃，還沒到 200') : tr('水位正常')];
  },
  draw(s, io) {
    const g = stage(T.deep, 11, 7.2, 5);
    const [v, hi, lo] = [io.num('level'), io.on('hi_alarm'), io.on('lo_alarm')];
    const [X, Y, W, D, Z, H] = [1.3, 1.2, 4.6, 2.9, 0.3, 4];
    const at = (mm: number) => Z + (H * mm) / 1000;
    pipe(g, [[2.3, 0.6, 0], [2.3, 0.6, 5], [2.3, 2.2, 5], [2.3, 2.2, 4.5]], s.up, s.t, C.silver, 0.32);
    g.shade(X, Y, W, D, 4, 0.18);
    g.box(X - 0.1, Y - 0.1, 0, W + 0.2, D + 0.2, Z, C.steel);
    basin(g, X, Y, Z, W, D, H, clamp(s.mean / 1000, 0, 1), C.water, () => s.up && stream(g, 2.3, 2.2, 4.5, at(s.mean), s.t));
    // 水面的波浪：跟著量到的水位一起上下
    const F = Y + D + 0.01;
    const swell = (s.mm - s.mean) / 1000;
    const crest: Vec3[] = [];
    for (let i = 0; i <= 16; i++) crest.push([X + (W * i) / 16, F, at(s.mean) + H * swell * Math.cos((i / 16) * Math.PI * 2) * 1.6 + 0.02]);
    g.poly([...crest, [X + W, F, at(s.mean) - 0.2], [X, F, at(s.mean) - 0.2]], C.water, 0.75);
    g.line(crest, '#D9F3FF', 0.07);
    // 刻度：實線觸發、虛線解除
    const mark = (mm: number, c: string, dashed: boolean, dz: number) => {
      g.line([[X, F, at(mm)], [X + W, F, at(mm)]], c, 0.05, dashed ? { da: [6, 6] } : {});
      g.text('y', X + 0.6, F + 0.01, at(mm) + dz, String(mm), 0.4, c);
    };
    mark(800, '#FF8A70', false, 0.28);
    mark(750, '#FFB9A8', true, -0.3);
    mark(250, '#BFE3FF', true, 0.28);
    mark(200, '#8FCBFF', false, -0.3);
    // 液位計
    g.box(5.2, 1.5, 4.3, 0.5, 0.5, 0.5, C.blue);
    g.line([[5.45, 1.75, 4.3], [5.45, 1.75, at(s.mm)]], '#FFC94D', 0.05, { da: [4, 5] });
    g.line([[5.7, 1.75, 4.6], [7.4, 2.4, 3.6], [7.4, 4.3, 2.8]], '#FFC94D', 0.07);
    // 控制盤與兩盞警報燈
    g.shade(6.8, 4, 3.4, 0.7, 2.5, 0.16);
    g.box(6.8, 4, 0, 3.4, 0.7, 2.5, C.steel);
    beacon(g, 7.7, 4.35, 2.5, C.red, hi, 0.34);
    beacon(g, 9.3, 4.35, 2.5, C.blue, lo, 0.34);
    panel(g, 7, 4.87, 0.65, 3, 1.6, [[`${v} mm`, '#7CCDF0'], [tr('響了 {0} 次', s.rings), s.rings > 1 ? '#FF7A5C' : '#8FA0A8']], 0.5);
    g.tag(5.45, 1.75, 4.8, 44, -24, `level ${v}`, true, 'info');
    g.tag(7.7, 4.35, 3.1, 6, -54, 'hi_alarm', hi, 'warn');
    g.tag(9.3, 4.35, 3.1, 42, -30, 'lo_alarm', lo, 'warn');
    return g;
  },
});
