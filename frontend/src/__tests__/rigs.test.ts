import { describe, expect, it } from 'vitest';
import { blend, type StageStatus, type Vars } from '../iso/machine';
import { rigFor, SCENES } from '../iso/scenes';

const DT = 0.1;

/** 用「讀感測器 → 執行程式 → 機台前進」的順序跑，和掃描迴圈相同。每次都確認狀態文字與畫面能產生 */
function runRig(id: string, program: () => (v: Vars) => Vars) {
  const rig = rigFor(id)!;
  const { machine } = rig;
  let logic = program();
  const s = machine.init();
  const warnings = new Set<string>();
  let vars: Vars = {};
  let status: StageStatus = { text: '', tone: 'off' };
  return {
    s,
    warnings,
    vars: () => vars,
    status: () => status,
    restart() {
      logic = program();
      machine.reload?.(s);
    },
    scan(seconds: number, inputs: Vars, auto = true) {
      for (let i = 0; i < Math.round(seconds / DT); i++) {
        const read = auto ? { ...inputs, ...machine.sense(s) } : inputs;
        vars = { ...read, ...logic(read) };
        machine.advance(s, DT, vars, auto);
        status = machine.status(s, vars);
        if (status.tone === 'warn') warnings.add(status.text);
        expect(SCENES[rig.scene].draw(s).faces.length).toBeGreaterThan(20);
      }
    },
  };
}

/* ---- 四題參考解的等效邏輯 ---- */
const sorter = () => {
  let q: boolean[] = [];
  let e = false;
  let d = false;
  let pulse = 0;
  let metal = 0;
  let plain = 0;
  let overflow = false;
  return (v: Vars) => {
    const run = Boolean(v.run);
    const entry = Boolean(v.pe_entry) && run;
    const divert = Boolean(v.pe_divert) && run;
    if (v.reset) {
      q = [];
      metal = plain = 0;
      overflow = false;
    } else if (run) {
      if (entry && !e) {
        if (q.length < 8) q.push(Boolean(v.metal));
        else overflow = true;
      }
      if (divert && !d) {
        if (q.length === 0) overflow = true;
        else if (q.shift()) {
          metal++;
          pulse = 0.5;
        } else plain++;
      }
    }
    e = entry;
    d = divert;
    const pusher = pulse > 1e-6 && run;
    pulse -= DT;
    return { conveyor: run, pusher, metal_count: metal, plain_count: plain, overflow };
  };
};

const lift = () => {
  let st = 0;
  let cur = 0;
  let t = 0;
  const req = [false, false, false];
  return (v: Vars) => {
    const at = [1, 2, 3].map((f) => Boolean(v[`at${f}`]));
    if (at.includes(true)) cur = at.indexOf(true) + 1;
    [1, 2, 3].forEach((f) => (req[f - 1] ||= Boolean(v[`call${f}`])));
    t = st === 3 ? t + DT : 0;
    if (st === 0) {
      if (at.some((a, i) => a && req[i])) st = 3;
      else if (req.some((r, i) => r && i + 1 > cur)) st = 1;
      else if (req.some((r, i) => r && i + 1 < cur)) st = 2;
    } else if (st === 1 && (at[2] || (at[1] && req[1]))) st = 3;
    else if (st === 2 && (at[0] || (at[1] && req[1]))) st = 3;
    else if (st === 3 && t >= 3) st = 0;
    if (st === 3) at.forEach((a, i) => a && (req[i] = false));
    return { up: st === 1, down: st === 2, door_open: st === 3, cur_floor: cur, lamp1: req[0], lamp2: req[1], lamp3: req[2] };
  };
};

const tankLogic = () => {
  let pump = false;
  let hi = false;
  let lo = false;
  return (v: Vars) => {
    const level = Number(v.level);
    const bad = level < 0 || level > 1000;
    if (!bad) {
      hi = level >= 950 || (hi && level >= 900);
      lo = level <= 100 || (lo && level <= 150);
    }
    if (!v.auto_on || bad || hi) pump = false;
    else if (level < 300) pump = true;
    else if (level > 800) pump = false;
    return { pump, alarm_high: hi, alarm_low: lo, sensor_fault: bad };
  };
};

const rail = () => {
  let t = 0;
  let n = 0;
  return (v: Vars) => {
    if (!v.train_near) {
      t = n = 0;
      return { bell: false, flash_a: false, flash_b: false, gate_down: false };
    }
    const gate_down = t >= 2 - 1e-6;
    t += DT;
    const alt = Math.floor(n++ / 5) % 2 === 1;
    return { bell: true, flash_a: alt, flash_b: !alt, gate_down };
  };
};

const nothing = () => () => ({});

describe('BM-06 輸送帶', () => {
  it('參考解分得正確：每件都進對的箱子，計數與實際一致', () => {
    const r = runRig('BM-06', sorter);
    r.scan(2, {});
    expect(r.status().text).toBe('輸送帶停止');
    r.scan(40, { run: true });
    expect([...r.warnings]).toEqual([]);
    expect(Number(r.vars().metal_count)).toBeGreaterThan(8);
    expect(Number(r.vars().plain_count)).toBeGreaterThan(8);
    expect(r.s.binM.every((i: { m: boolean }) => i.m)).toBe(true);
    expect(r.s.binP.some((i: { m: boolean }) => i.m)).toBe(false);
  });

  it('在任何時間點停機再啟動、復歸或換程式，參考解都不會被判成異常', () => {
    for (let k = 0; k < 34; k++) {
      const r = runRig('BM-06', sorter);
      r.scan(8 + k * DT, { run: true });
      r.scan(1, { run: false });
      r.scan(6, { run: true });
      r.scan(0.2, { run: true, reset: true });
      r.scan(6, { run: true });
      r.restart();
      r.scan(8, { run: true });
      expect([k, ...r.warnings]).toEqual([k]);
    }
  });

  it('指出沒有推出金屬件、把每一件都推下來的程式', () => {
    const never = runRig('BM-06', () => (v) => ({ conveyor: v.run }));
    never.scan(12, { run: true });
    expect([...never.warnings]).toContain('金屬件沒有被推下來');
    const always = runRig('BM-06', () => (v) => ({ conveyor: v.run, pusher: v.pe_divert }));
    always.scan(20, { run: true });
    expect([...always.warnings]).toContain('一般件被推進金屬箱了');
  });

  it('手動送訊號時，工件出現在感測器所說的位置', () => {
    const r = runRig('BM-06', sorter);
    r.scan(0.5, { run: true }, false);
    r.scan(0.3, { run: true, pe_entry: true, metal: true }, false);
    expect(r.s.items.some((i: { x: number; m: boolean }) => i.x === 2.4 && i.m)).toBe(true);
    r.scan(2, { run: true }, false);
    expect(r.s.pd).toBe(false);
    r.scan(1.2, { run: true, pe_divert: true }, false);
    expect(r.vars().metal_count).toBe(1);
    r.scan(2, { run: true }, false);
    expect(r.s.binM).toHaveLength(1);
    expect([...r.warnings]).toEqual([]);
  });
});

describe('BM-13 電梯', () => {
  it('參考解依呼叫停靠，乘客上車後在下一個開門的樓層出去', () => {
    const r = runRig('BM-13', lift);
    r.scan(0.2, {});
    r.scan(0.2, { call3: true });
    r.scan(7, {});
    expect(r.s.pos).toBe(3);
    expect(r.s.ppl[0].st).toBe('ride');
    r.scan(3, {});
    r.scan(0.2, { call1: true, call2: true });
    r.scan(3.5, {});
    expect(r.s.pos).toBe(2);
    r.scan(12, {});
    expect(r.s.pos).toBe(1);
    expect(r.s.ppl.filter((p: { st: string }) => p.st === 'wait')).toHaveLength(0);
    expect([...r.warnings]).toEqual([]);
  });

  it('不在 2 樓停的上行，感測器仍然讀得到經過 2 樓', () => {
    const r = runRig('BM-13', lift);
    let seen = 0;
    r.scan(0.2, { call3: true });
    for (let i = 0; i < 60; i++) {
      r.scan(DT, {});
      if (r.vars().at2) seen++;
    }
    expect(seen).toBeGreaterThan(0);
    expect(r.s.pos).toBe(3);
  });

  it('指出危險輸出，車廂也不會衝出井道', () => {
    const over = runRig('BM-13', () => () => ({ up: true }));
    over.scan(12, {});
    expect(over.s.pos).toBeLessThanOrEqual(3.12);
    expect([...over.warnings]).toEqual(['已經到 3 樓，卻還在上行']);
    const both = runRig('BM-13', () => () => ({ up: true, down: true }));
    both.scan(1, {});
    expect(both.s.pos).toBe(1);
    expect(both.status().tone).toBe('warn');
    const door = runRig('BM-13', () => () => ({ up: true, door_open: true }));
    door.scan(3, {});
    expect(door.s.pos).toBeLessThan(1.1);
    expect(door.status().text).toBe('門開著，馬達卻還在轉');
  });

  it('手動模式要等學生送出 at 才到站', () => {
    const r = runRig('BM-13', lift);
    r.scan(0.3, { at1: true }, false);
    r.scan(0.3, { at1: true, call2: true }, false);
    r.scan(6, {}, false);
    expect(r.s.pos).toBeGreaterThan(1.5);
    expect(r.s.pos).toBeLessThan(2);
    r.scan(1, { at2: true }, false);
    expect(r.s.pos).toBeCloseTo(2, 5);
    expect(r.vars().door_open).toBe(true);
    r.scan(3.5, { at2: true, call1: true }, false);
    r.scan(4, {}, false);
    expect(r.s.pos).toBeLessThan(1.5);
    expect(r.s.pos).toBeGreaterThan(1);
  });
});

describe('BM-05 水塔', () => {
  it('參考解讓液位在 30%–80% 之間來回，不溢出也不抽乾', () => {
    const r = runRig('BM-05', tankLogic);
    let min = 1000;
    let max = 0;
    for (let i = 0; i < 400; i++) {
      r.scan(DT, { auto_on: true });
      min = Math.min(min, r.s.lv);
      max = Math.max(max, r.s.lv);
    }
    expect(min).toBeGreaterThan(280);
    expect(max).toBeLessThan(820);
    expect([...r.warnings]).toEqual([]);
  });

  it('不會停的泵浦會溢出，沒啟動的會抽乾', () => {
    const full = runRig('BM-05', () => (v) => ({ pump: v.auto_on }));
    full.scan(12, { auto_on: true });
    expect(full.status().text).toBe('水塔滿了還在抽，水溢出來了');
    const dry = runRig('BM-05', nothing);
    dry.scan(12, { auto_on: true });
    expect(dry.status().text).toBe('水塔空了，住戶沒水用');
  });

  it('手動送出超出範圍的讀值可以測試液位計故障', () => {
    const r = runRig('BM-05', tankLogic);
    r.scan(0.3, { auto_on: true, level: 1200 }, false);
    expect(r.status().text).toBe('液位計故障，泵浦停止');
    expect(r.s.lv).toBe(1000);
  });
});

describe('L-04 平交道', () => {
  it('參考解讓每班列車都在柵欄放下後才通過', () => {
    const r = runRig('L-04', rail);
    r.scan(40, {});
    expect([...r.warnings]).toEqual([]);
  });

  it('指出沒有預警、太早放柵欄與沒有復位的程式', () => {
    const none = runRig('L-04', nothing);
    none.scan(12, {});
    expect([...none.warnings]).toEqual(['列車接近，警示還沒響', '列車到了，柵欄還沒放下']);
    const early = runRig('L-04', () => (v) => ({ bell: v.train_near, flash_a: v.train_near, gate_down: v.train_near }));
    early.scan(12, {});
    expect([...early.warnings]).toEqual(['柵欄放得太快，行人來不及離開']);
    let seen = false;
    const stuck = runRig('L-04', () => (v) => ((seen ||= Boolean(v.train_near)), { bell: seen, flash_a: seen, gate_down: seen }));
    stuck.scan(14, {});
    expect([...stuck.warnings]).toContain('列車走了，柵欄卻沒有升起');
  });

  it('就算程式沒有警示，車輛也不會和列車重疊', () => {
    const r = runRig('L-04', nothing);
    for (let i = 0; i < 900; i++) {
      r.scan(DT, {});
      const onRoad = r.s.tr !== null && r.s.tr > 5 && r.s.tr - 9.45 < 8.8;
      if (onRoad) for (const c of r.s.cars) expect(c.y > 6 || c.y < 2.3).toBe(true);
    }
  });

  it('手動送出 train_near 時列車停在平交道，訊號消失才離開', () => {
    const r = runRig('L-04', rail);
    r.scan(8, { train_near: true }, false);
    expect(r.s.tr).toBeCloseTo(11.6);
    r.scan(4, { train_near: false }, false);
    expect(r.s.tr).toBeNull();
    expect([...r.warnings]).toEqual([]);
  });
});

describe('blend 補間', () => {
  it('只補間指定欄位，陣列用 id 配對，新出現的直接顯示', () => {
    const smooth = new Set(['x']);
    const a = { x: 0, n: 1, on: false, items: [{ id: 1, x: 0 }, { id: 2, x: 4 }] };
    const b = { x: 10, n: 3, on: true, items: [{ id: 2, x: 6 }, { id: 3, x: 9 }] };
    expect(blend(a, b, 0.5, smooth)).toEqual({ x: 5, n: 3, on: true, items: [{ id: 2, x: 5 }, { id: 3, x: 9 }] });
    expect(blend(a, b, 1, smooth)).toBe(b);
  });
});
