/**
 * 把參考解改成學生常寫錯的樣子，機台要用狀態文字指出問題。
 * 每一筆：[題號, 原本的寫法, 改成, 操作劇本, 要看到的狀態文字]。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RIGS } from '../iso/rigs';
import { closedLoop, startPlc } from './closedLoop';

const press = (name, hold = 0.3) => [[hold, { [name]: true }], [0.2, { [name]: false }]];

const CASES = [
  ['B-01', 'IF stop OR fault_lamp THEN', 'IF stop THEN', [...press('start'), [1, { overload: true }]], '過載了，馬達卻還在轉'],
  ['G0-01', '(sw1 AND sw2)', '(sw1 OR sw2)', [[1, { sw1: true }]], '兩條路徑都沒接通，燈卻亮了'],
  ['G0-02', ' AND NOT stop_btn', '', [[1, { run_req: true }], [1, { stop_btn: true }]], '按下停止了，控制閥卻還開著'],
  ['G0-02', ' AND NOT fault', '', [[1, { run_req: true }], [1, { fault: true }]], '有故障，控制閥卻還開著'],
  ['G0-03', 'btn_a OR btn_b', 'btn_a OR btn_b OR motor', [...press('btn_a'), [1, {}]], '沒有按鈕按下，馬達卻在轉'],
  ['G0-04', 'lamp_jog := btn_jog', 'lamp_jog := btn_jog OR lamp_jog', [...press('btn_jog'), [1, {}]], 'btn_jog 放開了，點動燈卻還亮著'],
  ['G0-04', ' OR lamp_latch', '', [...press('btn_latch'), [1, {}]], '放開 btn_latch 後，自保持燈沒有保持住'],
  ['G0-05', 'T#2s', 'T#500ms', [[1, { sw_start: true }]], '還沒滿 2 秒，風扇就啟動了'],
  ['G0-06', 'cnt := c1.CV', 'cnt := cnt + BOOL_TO_INT(pulse_in)', [[1, { pulse_in: true }]], '按一次卻加了不只 1，沒有用上升緣'],
  ['G0-06', 'PV := 3', 'PV := 2', [...press('pulse_in'), ...press('pulse_in')], '還沒滿 3 次，完成燈卻亮了'],
  ['B-02', ' AND NOT wait_lamp', '', [...press('fwd_btn'), [2, {}], ...press('stop'), ...press('rev_btn')], '馬達還沒停穩就換向了'],
  ['B-02', 'ELSIF NOT fwd AND NOT rev AND NOT wait_lamp THEN', 'ELSE', [[1, { fwd_btn: true }], [1, { fwd_btn: false, rev_btn: true }]], '正轉與逆轉同時吸合，主迴路短路'],
  ['B-03', ' OR NOT door_closed', '', [...press('reset'), ...press('start'), [1, { door_closed: false }]], '安全門開著，主軸卻還在轉'],
  ['B-03', 'ELSIF reset_edge.Q THEN', 'ELSE', [[1, { estop_ok: false }], [1, { estop_ok: true }]], '沒有按 reset，安全迴路自己恢復了'],
  ['B-04', ' AND t_gap.Q AND NOT km_star', '', [...press('start'), [1, {}]], '星形與三角形同時吸合，電源短路'],
  ['B-04', 'PT := T#5s', 'PT := T#1s', [...press('start'), [3, {}]], '轉速還沒上來就切三角形，啟動電流過大'],
  ['B-05', ' AND NOT full_lamp', '', [[75, {}]], '車位已滿，柵欄卻'],
  ['B-06', 'XOR', 'OR', [[1, { sw_down: true, sw_up: true }]], '兩個開關狀態相同，燈卻亮著'],
  ['L-01', 'T#3s', 'T#8s', [[15, {}]], '人離開超過 3 秒，燈還亮著'],
  ['L-02', ' AND balance >= 30 THEN', ' THEN', [...press('coin_10'), ...press('buy_btn')], '餘額不到 30 元卻出貨了'],
  ['L-03', ' OR ng_weight);', ');', [[30, {}]], '不良品沒有被剔除'],
  ['L-03', 'part_present AND (ng_height OR ng_weight)', 'part_present', [[10, {}]], '良品被推掉了'],
  ['L-04', 'gate_down := ', 'gate_down := FALSE AND ', [[20, {}]], '列車到了，柵欄還沒放下'],
  ['L-05', 'pump1 := TRUE;\n    pump2 := FALSE;', 'pump1 := TRUE;\n    pump2 := TRUE;', [[20, {}]], '不是尖峰，兩台泵浦卻同時運轉'],
  ['L-06', 'PT := T#1s', 'PT := T#4s', [[15, {}]], '手離開超過 1 秒，水還沒關'],
  ['L-07', 'IF temp_hi THEN\n  sprinkler := TRUE;\nEND_IF;', 'sprinkler := temp_hi;', [[25, {}]], '灑水中途停掉了，只有復歸才能關'],
  ['L-08', 'gate_allow := open_lamp', 'gate_allow := TRUE', [[40, {}]], '車位已滿，柵欄卻'],
  ['BM-04', 'ns_green := phase = 1', 'ns_green := phase = 1 OR phase = 4', [[20, { run: true }]], '兩個方向同時綠燈，車子會相撞'],
  ['BM-05', 'level > 800', 'level > 5000', [[40, { auto_on: true }]], '液位超過 80%，泵浦還在抽'],
  ['BM-06', 'pusher := ', 'pusher := FALSE AND ', [[25, { run: true }]], '金屬件沒有被推下來'],
  ['BM-08', 'horn := unacked1 OR unacked2', 'horn := alm1 OR alm2', [[1, { alm1: true }], ...press('ack'), [1, {}]], '警報都確認了，蜂鳴器卻還在響'],
  ['BM-09', 'min_run(IN := auto_run, PT := T#3s)', 'min_run(IN := auto_run, PT := T#200ms)', [[30, { auto_mode: true }]], '自動模式運轉不到 3 秒就停了'],
  ['BM-11', 'valve_b := seq_step = 2', 'valve_b := (seq_step = 1 OR seq_step = 2)', [...press('start'), [3, {}]], 'A、B 兩個進料閥同時開啟'],
  ['BM-12', 'agitator := seq_step = 2', 'agitator := FALSE', [...press('start'), [12, {}]], '加熱時攪拌機沒有運轉'],
  ['BM-13', 'up := ', 'up := TRUE OR ', [[6, {}]], '已經到 3 樓，卻還在上行'],
  ['BM-14', 'IF NOT enable OR over_temp THEN', 'IF over_temp THEN', [[4, { enable: true }], [2, { enable: false }]], '沒有致能，加熱器卻開著'],
  ['BM-15', 'out := LIMIT(0.0, raw, 100.0)', 'out := raw', [[20, { auto: true, sp: 95 }]], '閥開度超出 0 到 100 %'],
  ['BM-16', 'yb := seq_step = 2', 'yb := seq_step = 2 OR seq_step = 4', [...press('start'), [6, {}]], 'A 缸沒有伸出，B 缸卻動作了'],
  ['BM-17', 'IF estop OR (', 'IF (', [[3, {}], ...press('start'), [2, {}], [1, { estop: true }]], '緊急停止按下了，設備卻還在動作'],
  ['BM-18', 'close_motor := state = 3 AND NOT closed_lim', 'close_motor := (state = 0 OR state = 3)', [[5, {}]], '門已經全關，關門馬達還在推'],
  ['BM-19', 'pressure >= 700', 'pressure >= 760', [[40, { enable: true }]], '壓力已到上限，空壓機卻還在運轉'],
  ['BM-20', 'per_box : INT := 6', 'per_box : INT := 4', [[20, {}]], '箱子還沒裝滿就被推走了'],
  ['BM-20', 'conveyor := box_ready AND count < per_box AND NOT pusher', 'conveyor := TRUE', [[20, {}]], '推桿動作中，輸送帶卻還在送'],
  ['BM-21', 'p1 := want1 AND NOT ol1', 'p1 := want1', [[20, { ol1: true }]], '1 號泵過載，卻還在運轉'],
  ['BM-22', 'IF weight < lo_limit THEN', 'IF FALSE THEN', [[40, { run: true }]], '重量不合格，卻放行到合格區'],
  ['BM-23', ' OR NOT unacked;\nELSIF', ' OR NOT unacked;\n  green := TRUE;\nELSIF', [[1, { running: true }], [2, { fault: true }]], '故障中，綠燈或黃燈卻亮著'],
  ['BM-23', 'PT := T#10s', 'PT := T#20s', [[14, { fault: true }]], '蜂鳴器響超過 10 秒，沒有自動靜音'],
  ['BM-24', 'k_low := state = 1;', 'k_low := state = 1 OR state = 3;', [...press('start'), [5, { high_sel: true }]], '高速與低速同時接通，繞組短路'],
  ['BM-24', 'PT := T#300ms', 'PT := T#0ms', [...press('start'), [5, { high_sel: true }]], '低速剛斷開就接高速，沒有留換速空檔'],
  ['BM-24', 'IF stop OR ol THEN', 'IF stop THEN', [...press('start'), [1, {}], [1, { ol: true }]], '過載了，接觸器卻還接通著'],
  ['BM-25', 'speed := MAX(speed - v_step, v_min)', 'speed := MIN(speed + v_step, v_max)', [[40, { run: true }]], '線'],
  ['BM-26', 'pulses >= ratio', 'pulses >= 2', [[25, { enable: true }]], '加藥次數超過流量比例'],
  ['BM-27', 'pump := phase >= 1 AND phase <= 5', 'pump := phase = 1 OR phase = 3 OR phase = 5', [...press('start'), [6, {}]], '藥液閥開著，循環泵卻沒有運轉'],
  ['BM-28', 'IF clamped THEN\n      state := 4', 'IF TRUE THEN\n      state := 4', [...press('start'), [6, {}]], '還沒夾緊就下鑽了'],
  ['BM-29', 'rtc_tod >= TOD#18:00:00 OR', 'rtc_tod >= TOD#12:00:00 OR', [[120, {}]], '還沒到夜間，安全燈卻亮著'],
  ['BM-30', 'svc_s >= svc_interval;', 'svc_s >= svc_interval / 2;', [[20, { running: true }]], '還沒到保養間隔，就提示保養了'],
];

let plc;
beforeAll(() => {
  plc = startPlc();
});
afterAll(() => plc?.stop());

describe('程式寫錯時，機台會指出問題', () => {
  it('每一座機台都有寫錯的例子', () => {
    expect([...new Set(CASES.map(([id]) => id))].sort()).toEqual(Object.keys(RIGS).sort());
  });

  it.each(CASES)('%s：%s → %s', async (id, find, swap, run, want) => {
    const loop = await closedLoop(plc, id, (st) => st.replace(find, swap));
    expect(loop.source, '改寫的位置要存在於參考解').not.toBe(loop.reference);
    for (const [seconds, patch] of [[1, {}], ...run]) await loop.scan(seconds, patch);
    expect(loop.texts.join(' → ')).toContain(want);
  }, 60000);
});
