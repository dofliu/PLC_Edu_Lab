/**
 * 元件練習用的實習台：畫面和沙盒一樣照點位擺設備，
 * 另外每一題有自己的判斷，說得出「還沒滿 3 秒，燈就亮了」這種話。
 */
import { isOn, num, type Machine, type Vars } from '../machine';
import type { Rig, Verdict } from '../rig';
import { bench } from './bench';

/** 這次掃描看到的訊號，和它們維持了多久 */
interface Probe {
  on(name: string): boolean;
  num(name: string): number;
  /** 維持目前狀態幾秒了；剛變化的那一次掃描是 0 */
  held(name: string): number;
  /** 上一個狀態維持了幾秒 */
  lasted(name: string): number;
  rose(name: string): boolean;
  changed(name: string): boolean;
  /** 每一題自己的記憶，換程式時清空 */
  m: Record<string, number>;
  dt: number;
  /** 記下一個「不該發生卻發生了」的瞬間，停留幾秒讓學生看得到 */
  blame(text: string): void;
}

interface Drill {
  presets?: Record<string, number | boolean>;
  /** 每次掃描一次 */
  scan?(p: Probe): void;
  status(p: Probe): Verdict;
}

interface Watch {
  held: Record<string, number>;
  lasted: Record<string, number>;
  was: Record<string, boolean>;
  flip: Record<string, boolean>;
  m: Record<string, number>;
  bad: string;
  badT: number;
}

/** 計時的判斷留兩次掃描的寬限 */
const SLACK = 0.25;

function probe(s: Watch, vars: Vars, dt: number): Probe {
  return {
    on: (n) => isOn(vars, n),
    num: (n) => num(vars, n),
    held: (n) => s.held[n] ?? 0,
    lasted: (n) => s.lasted[n] ?? 0,
    rose: (n) => s.flip[n] === true && isOn(vars, n),
    changed: (n) => s.flip[n] === true,
    m: s.m,
    dt,
    blame(text) {
      s.bad = text;
      s.badT = 3;
    },
  };
}

const fresh = (): Watch => ({ held: {}, lasted: {}, was: {}, flip: {}, m: {}, bad: '', badT: 0 });

function drill(def: Drill): Rig {
  const base = bench.machine;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const machine: Machine<any> = {
    ...base,
    presets: def.presets,
    init: () => ({ ...base.init(), ...fresh() }),
    advance(s, dt, vars, auto, fbs) {
      base.advance(s, dt, vars, auto, fbs);
      const w = s as Watch;
      w.badT = Math.max(0, w.badT - dt);
      w.flip = {};
      for (const [k, v] of Object.entries(vars)) {
        if (typeof v !== 'boolean') continue;
        if (v !== (w.was[k] ?? false)) {
          w.flip[k] = true;
          w.lasted[k] = w.held[k] ?? 0;
          w.held[k] = 0;
        } else w.held[k] = (w.held[k] ?? 0) + dt;
        w.was[k] = v;
      }
      def.scan?.(probe(w, vars, dt));
    },
    reload(s) {
      // 新程式的記憶是空的，這裡也從頭算
      Object.assign(s, fresh());
    },
    status(s, vars) {
      const w = s as Watch;
      if (w.badT > 0) return { tone: 'warn', text: w.bad };
      const [tone, text] = def.status(probe(w, vars, 0));
      return { tone, text };
    },
  };
  return { machine, view: bench.view };
}

/* ---------- 接點與線圈 ---------- */

export const noContact = drill({
  status(p) {
    const [pb, lamp] = [p.on('pb'), p.on('lamp')];
    if (lamp) return pb ? ['on', '按著 pb，接點接通，燈亮'] : ['warn', '沒有按 pb，燈卻亮著'];
    return pb ? ['off', '按著 pb，燈還沒亮'] : ['off', '沒有按 pb，接點斷開，燈熄'];
  },
});

export const ncContact = drill({
  presets: { door_closed: true },
  status(p) {
    const [shut, lamp] = [p.on('door_closed'), p.on('lamp')];
    if (lamp) return shut ? ['warn', '門關著，燈卻亮著'] : ['on', '門開著，常閉接點導通，燈亮'];
    return shut ? ['off', '門關著，常閉接點斷開，燈熄'] : ['off', '門開著，燈還沒亮'];
  },
});

export const seriesAnd = drill({
  status(p) {
    const [run, guard, motor] = [p.on('run_sw'), p.on('guard_ok'), p.on('motor')];
    if (motor && !guard) return ['warn', '護罩沒關好，馬達卻在轉'];
    if (motor && !run) return ['warn', '運轉開關沒開，馬達卻在轉'];
    if (motor) return ['on', '兩個條件都成立，馬達運轉'];
    if (run && guard) return ['off', '兩個條件都成立了，馬達沒有動作'];
    return ['off', run || guard ? '只成立一個條件，馬達不轉' : '兩個條件都不成立，馬達停止'];
  },
});

export const parallelOr = drill({
  status(p) {
    const [a, b, bell] = [p.on('pb_front'), p.on('pb_back'), p.on('bell')];
    if (bell && !a && !b) return ['warn', '沒有人按按鈕，門鈴卻在響'];
    if (bell) return ['on', a && b ? '兩個按鈕都按著，門鈴響' : a ? '前門按著，門鈴響' : '後門按著，門鈴響'];
    if (a || b) return ['off', `${a ? '前門' : '後門'}按著，門鈴還沒響`];
    return ['off', '沒有人按，門鈴不響'];
  },
});

export const setReset = drill({
  scan(p) {
    if (p.on('ack')) p.m.latch = 0;
    else if (p.on('sensor')) p.m.latch = 1;
  },
  status(p) {
    const [sensor, ack, lamp] = [p.on('sensor'), p.on('ack'), p.on('alarm_lamp')];
    if (sensor && ack) return [lamp ? 'on' : 'off', '感測器和確認鍵同時成立'];
    if (lamp && ack) return ['warn', '按著確認鍵，警報燈卻沒熄'];
    if (lamp && !p.m.latch) return ['warn', '感測器沒有觸發過，警報燈卻亮了'];
    if (lamp) return ['on', sensor ? '感測器觸發，警報燈亮' : '感測器恢復了，警報燈還記著'];
    if (sensor) return ['off', '感測器觸發了，警報燈還沒亮'];
    if (p.m.latch) return ['off', '感測器恢復後，警報燈沒有保持住'];
    return ['off', ack ? '已確認，警報燈熄' : '沒有警報'];
  },
});

export const edgeCount = drill({
  scan(p) {
    const count = p.num('count');
    if (p.rose('pb')) p.m.want = (p.m.want ?? 0) + 1;
    else if (count > (p.m.last ?? 0) && p.on('pb')) p.blame('按著不放，數字卻一直加：要用上升緣');
    p.m.last = count;
  },
  status(p) {
    const [count, want] = [p.num('count'), p.m.want ?? 0];
    if (count < want) return ['off', `按了 ${want} 次，count 是 ${count}，沒有跟上`];
    if (p.on('pb')) return ['on', `第 ${count} 次，按著不放也只算一次`];
    return ['off', count > 0 ? `已經按了 ${count} 次` : '等待按下 pb'];
  },
});

/* ---------- 計時器 ---------- */

export const tonDrill = drill({
  status(p) {
    const [pb, lamp, t] = [p.on('pb'), p.on('lamp'), p.held('pb')];
    if (lamp && !pb) return ['warn', '放開按鈕了，燈卻還亮著'];
    if (lamp) return t < 3 - SLACK ? ['warn', '還沒滿 3 秒，燈就亮了'] : ['on', '按滿 3 秒，燈亮'];
    if (pb) return t > 3 + SLACK ? ['off', '已經按滿 3 秒，燈還沒亮'] : ['on', '計時中，要按滿 3 秒'];
    return ['off', '等待按住 pb'];
  },
});

export const tofDrill = drill({
  scan(p) {
    const [sw, fan] = [p.on('sw'), p.on('fan')];
    // 上一次掃描還在轉，開關關掉不到 3 秒就停了
    if (p.m.ran && !fan && !sw && p.held('sw') < 3 - SLACK) p.blame('關掉還不到 3 秒，風扇就停了');
    p.m.ran = fan ? 1 : 0;
  },
  status(p) {
    const [sw, fan, t] = [p.on('sw'), p.on('fan'), p.held('sw')];
    if (fan && sw) return ['on', '開關開著，風扇運轉'];
    if (fan) return t > 3 + SLACK ? ['warn', '關掉超過 3 秒，風扇還在轉'] : ['on', '開關關了，風扇多轉 3 秒'];
    return sw ? ['off', '開關打開了，風扇還沒轉'] : ['off', '風扇停止'];
  },
});

export const tpDrill = drill({
  scan(p) {
    const m = p.m;
    m.since = (m.since ?? 99) + p.dt;
    if (m.act) {
      m.t += p.dt;
      if (m.t >= 2 - 1e-6) [m.act, m.rest] = [0, 0];
    } else m.rest = (m.rest ?? 99) + p.dt;
    if (p.rose('pb')) {
      m.since = 0;
      // 上一次剛噴完就再按：差一次掃描算不算新的一次，兩種都對
      if (!m.act) [m.act, m.t, m.fuzzy] = [1, 0, m.rest < SLACK ? 1 : 0];
    }
  },
  status(p) {
    const [pb, valve, m] = [p.on('pb'), p.on('valve'), p.m];
    if (valve) {
      // 每按一下最多噴 2 秒：最近一次按下已經超過 2 秒，閥就不該還開著
      if ((m.since ?? 99) <= 2 + SLACK) return ['on', '噴霧中，固定 2 秒'];
      return ['warn', pb ? '噴滿 2 秒了，電磁閥還開著' : '沒有按按鈕，電磁閥卻開著'];
    }
    if (m.act && !m.fuzzy && m.t > SLACK && m.t < 2 - SLACK) return ['off', pb ? '按下按鈕了，電磁閥還沒開' : '放開按鈕後，電磁閥沒有保持開著'];
    return ['off', pb ? '噴完了，放開再按才有下一次' : '等待按下 pb'];
  },
});

/* ---------- 計數器與比較 ---------- */

export const ctuDrill = drill({
  scan(p) {
    if (p.on('rst')) p.m.want = 0;
    else if (p.rose('sensor')) p.m.want = (p.m.want ?? 0) + 1;
  },
  status(p) {
    const [count, want, lamp] = [p.num('count'), p.m.want ?? 0, p.on('full_lamp')];
    if (p.on('rst') && count !== 0) return ['off', '按著歸零鍵，數量還沒歸零'];
    if (count > want) return ['warn', '數量比實際經過的多'];
    if (count < want) return ['off', `經過了 ${want} 個，count 是 ${count}，沒有跟上`];
    if (lamp && count < 5) return ['warn', '還沒滿 5 個，滿箱燈就亮了'];
    if (count >= 5) return lamp ? ['on', '滿 5 個，滿箱燈亮'] : ['off', '滿 5 個了，滿箱燈還沒亮'];
    return count > 0 ? ['on', `計數中：${count} / 5`] : ['off', '等待物件經過'];
  },
});

export const ctdDrill = drill({
  scan(p) {
    if (p.on('refill')) p.m.want = 5;
    else if (p.rose('take') && (p.m.want ?? 0) > 0) p.m.want -= 1;
  },
  status(p) {
    const [remain, want, lamp] = [p.num('remain'), p.m.want ?? 0, p.on('empty_lamp')];
    if (p.on('refill') && remain !== 5) return ['off', '按著補料鍵，數量還沒回到 5'];
    if (remain !== want && !(want === 0 && remain < 0)) return ['off', `應該剩 ${want} 個，remain 是 ${remain}，對不上`];
    if (lamp && remain > 0) return ['warn', '還有料，缺料燈卻亮了'];
    if (remain <= 0) return lamp ? ['on', '沒有料了，缺料燈亮'] : ['off', '沒有料了，缺料燈還沒亮'];
    return ['on', `還剩 ${remain} 個`];
  },
});

export const compareDrill = drill({
  presets: { temp: 25 },
  status(p) {
    const [temp, fan] = [p.num('temp'), p.on('fan')];
    if (fan && temp === 30) return ['warn', '剛好 30 度不算超過，風扇卻轉了'];
    if (fan && temp < 30) return ['warn', `${temp} 度沒有超過 30，風扇卻在轉`];
    if (fan) return ['on', `${temp} 度，超過 30，風扇運轉`];
    return temp > 30 ? ['off', `${temp} 度超過 30 了，風扇還沒轉`] : ['off', `${temp} 度，沒有超過 30，風扇停止`];
  },
});

/* ---------- 閃爍與交替 ---------- */

export const blinker = drill({
  scan(p) {
    // 每一段應該是 1 秒；開關剛打開或剛關掉的那一段不算
    if (p.changed('lamp') && p.on('run') && p.held('run') > 1 && p.lasted('lamp') < 1 - 0.35) p.blame('閃得太快，每一段要 1 秒');
  },
  status(p) {
    const [run, lamp, t] = [p.on('run'), p.on('lamp'), p.held('lamp')];
    if (!run) return lamp ? ['warn', '開關關著，燈卻亮著'] : ['off', '閃爍開關關著'];
    if (t > 1.35 && p.held('run') > 1.35) return ['off', lamp ? '亮超過 1 秒了，燈還沒熄' : '熄超過 1 秒了，燈還沒亮'];
    return ['on', '閃爍中：亮 1 秒、熄 1 秒'];
  },
});

export const toggle = drill({
  scan(p) {
    if (p.rose('pb')) p.m.want = p.m.want ? 0 : 1;
    else if (p.changed('lamp')) p.blame(p.on('pb') ? '按著不放，燈又變了：只有按下去的那一瞬間可以切換' : '沒有按按鈕，燈自己變了');
  },
  status(p) {
    const [lamp, want] = [p.on('lamp'), Boolean(p.m.want)];
    if (lamp !== want) return ['off', want ? '按了一下，燈沒有保持亮著' : '再按一下，燈還沒熄'];
    return lamp ? ['on', '燈亮著，再按一下會熄'] : ['off', '燈熄著，按一下會亮'];
  },
});
