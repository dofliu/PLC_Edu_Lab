/**
 * 把參考解改成學生常寫錯的樣子，機台要用狀態文字指出問題。
 * 每一筆：[題號, 原本的寫法, 改成, 操作劇本, 要看到的狀態文字]。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RIGS } from '../iso/rigs';
import { closedLoop, startPlc } from './closedLoop';

const press = (name, hold = 0.3) => [[hold, { [name]: true }], [0.2, { [name]: false }]];

const CASES = [
  ['E-01', 'lamp := pb', 'lamp := NOT pb', [[1, {}]], '沒有按 pb，燈卻亮著'],
  ['E-02', 'lamp := NOT door_closed', 'lamp := door_closed', [[1, {}]], '門關著，燈卻亮著'],
  ['E-03', 'run_sw AND guard_ok', 'run_sw OR guard_ok', [[1, { run_sw: true }]], '護罩沒關好，馬達卻在轉'],
  ['E-04', 'pb_front OR pb_back', 'pb_front AND pb_back', [[1, { pb_front: true }]], '前門按著，門鈴還沒響'],
  ['E-05', 'IF sensor THEN\n  alarm_lamp := TRUE;\nEND_IF;', 'alarm_lamp := sensor;', [...press('sensor'), [1, {}]], '感測器恢復後，警報燈沒有保持住'],
  ['E-05', 'IF ack THEN\n  alarm_lamp := FALSE;\nEND_IF;', '', [...press('sensor'), [1, { ack: true }]], '按著確認鍵，警報燈卻沒熄'],
  ['E-06', 'IF edge.Q THEN', 'IF pb THEN', [[1, { pb: true }]], '按著不放，數字卻一直加：要用上升緣'],
  ['E-07', 'T#3s', 'T#1s', [[2, { pb: true }]], '還沒滿 3 秒，燈就亮了'],
  ['E-08', 'fan := t1.Q', 'fan := sw', [[1, { sw: true }], [1, { sw: false }]], '關掉還不到 3 秒，風扇就停了'],
  ['E-08', 'T#3s', 'T#6s', [[1, { sw: true }], [5, { sw: false }]], '關掉超過 3 秒，風扇還在轉'],
  ['E-09', 'valve := t1.Q', 'valve := pb', [...press('pb'), [1, {}]], '放開按鈕後，電磁閥沒有保持開著'],
  ['E-09', 'valve := t1.Q', 'valve := pb', [[4, { pb: true }]], '噴滿 2 秒了，電磁閥還開著'],
  ['E-10', 'PV := 5', 'PV := 3', [...press('sensor'), ...press('sensor'), ...press('sensor')], '還沒滿 5 個，滿箱燈就亮了'],
  ['E-10', 'CU := sensor', 'CU := TRUE', [...press('sensor'), ...press('sensor')], '沒有跟上'],
  ['E-11', 'empty_lamp := c1.Q', 'empty_lamp := c1.CV < 3', [...press('refill'), ...press('take'), ...press('take'), ...press('take')], '還有料，缺料燈卻亮了'],
  ['E-12', 'temp > 30', 'temp >= 30', [[1, { temp: 30 }]], '剛好 30 度不算超過，風扇卻轉了'],
  ['G0-07', 't_on(IN := run AND NOT m_off, PT := T#1s)', 't_on(IN := run AND NOT m_off, PT := T#200ms)', [[5, { run: true }]], '閃得太快，每一段要 1 秒'],
  ['G0-07', 'lamp := run AND NOT m_on', 'lamp := run', [[3, { run: true }]], '亮超過 1 秒了，燈還沒熄'],
  ['B-07', 'IF pulse THEN', 'IF pb THEN', [[1, { pb: true }]], '按著不放，燈又變了'],
  ['B-07', 'lamp := NOT lamp', 'lamp := TRUE', [...press('pb'), [0.5, {}], ...press('pb'), [0.5, {}]], '再按一下，燈還沒熄'],
  ['L-09', 'lamp1 := ((p1 AND NOT lamp2 AND NOT lamp3) OR lamp1)', 'lamp1 := (p1 OR lamp1)', [...press('p2'), ...press('p1')], '兩盞燈同時亮了，分不出誰先按'],
  ['L-09', '(p1 AND NOT lamp2 AND NOT lamp3) OR lamp1', '(p1 AND NOT lamp2 AND NOT lamp3)', [...press('p1'), [1, {}]], '1 號放開之後，燈沒有保持住'],
  ['L-10', ' AND NOT top_ls', '', [...press('up_pb'), [6, {}]], '已經到上限，馬達還在捲'],
  ['L-10', ' AND NOT top_ls AND NOT motor_down', ' AND NOT top_ls', [...press('up_pb'), [1, {}], ...press('stop_pb'), ...press('down_pb'), ...press('up_pb')], '下降中直接換成上升，要先按停止'],
  ['L-10', '(up_pb OR motor_up)', 'up_pb', [...press('up_pb'), [1, {}]], '放開 up_pb 後，上升沒有保持住'],
  ['L-11', 't_on2(IN := run, PT := T#2s)', 't_on2(IN := run, PT := T#500ms)', [...press('start'), [3, {}]], '還沒滿 2 秒，2 號就啟動了'],
  ['L-11', 'conv1 := t_on1.Q AND NOT ol', 'conv1 := run AND NOT ol', [...press('start'), [3, {}]], '還沒滿 4 秒，1 號就啟動了'],
  ['L-11', 'conv2 := (t_on2.Q OR (conv2 AND t_off2.Q)) AND NOT ol', 'conv2 := t_on2.Q AND NOT ol', [...press('start'), [5, {}], ...press('stop'), [1, {}]], '2 號太早停，線上的料還沒送完'],
  ['L-12', 'IF step_t.Q AND (step_no <> 0 OR req) THEN', 'IF step_t.Q THEN', [[7, {}]], '沒有人按按鈕，號誌自己換燈了'],
  ['L-12', 'walk_green := step_no = 3 OR', 'walk_green := step_no = 1 OR step_no = 3 OR', [[5, {}], ...press('ped_btn'), [2, {}]], '行人的紅燈和綠燈同時亮'],
  ['L-12', 'car_red := step_no >= 2', 'car_red := step_no = 2 OR step_no >= 4', [[5, {}], ...press('ped_btn'), [5, {}]], '行人綠燈亮了，車道卻不是紅燈'],
  ['L-12', '1: dur := T#2s;', '1: dur := T#500ms;', [[5, {}], ...press('ped_btn'), [3, {}]], '黃燈不到 2 秒就變紅燈'],
  ['L-13', 'wash_cw := step_no = 2 AND lid_closed AND phase = 0', 'wash_cw := step_no = 2 AND phase = 0', [...press('start'), [4, {}], [1, { lid_closed: false }]], '上蓋開著，機器卻還在動'],
  ['L-13', 'IF lid_closed AND level_empty THEN', 'IF lid_closed THEN', [...press('start'), [32, {}]], '水還沒排完就開始脫水'],
  ['L-13', 'IF lid_closed AND level_hi THEN', 'IF lid_closed THEN', [...press('start'), [2, {}]], '水位還不夠就開始洗'],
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
  ['L-14', 'lamp2 := m1 AND NOT m2', 'lamp2 := m1', [[3, { run: true }]], '2 號和 3 號同時亮了'],
  ['L-14', 'T#1s', 'T#300ms', [[2, { run: true }]], '1 號只亮了 0.3 秒就換了'],
  ['L-14', 'go := run AND NOT done', 'go := run', [[6, { run: true }]], '4 號亮超過 1 秒了'],
  ['L-14', 'lamp1 := run AND NOT m1', 'lamp1 := NOT m1', [[1, {}]], 'run 關著，1 號燈卻還亮著'],
  ['L-15', '    pos := 0;\n    fails := fails + 1;', '    fails := fails + 1;', [...press('k2'), ...press('k4'), ...press('k3'), ...press('k1')], '密碼還沒按對，鎖卻開了'],
  ['L-15', 'ELSIF pressed AND NOT unlock AND NOT alarm THEN', 'ELSIF pressed AND NOT unlock THEN', [...press('k3'), ...press('k3'), ...press('k3'), ...press('k2'), ...press('k4'), ...press('k1')], '警報中，鎖卻開了'],
  ['L-15', 'T#3s', 'T#1s', [...press('k2'), ...press('k4'), ...press('k1'), [2, {}]], '還沒滿 3 秒，鎖就關回去了'],
  ['L-15', 'fails >= 3', 'fails >= 2', [...press('k3'), ...press('k3')], '只錯了 2 次，警報就響了'],
  ['L-16', 'IF both AND ready THEN', 'IF both THEN', [[4, { pb_left: true, pb_right: true }]], '兩手沒有先放開，滑塊又壓了一次'],
  ['L-16', 'ELSIF t_sync.Q THEN\n  ready := FALSE;\nEND_IF;', 'END_IF;', [[1.5, { pb_left: true }], [1, { pb_right: true }]], '兩顆按鈕相隔超過 0.5 秒，滑塊卻下壓了'],
  ['L-16', 'IF NOT both OR bottom_ls THEN', 'IF bottom_ls THEN', [[0.3, { pb_left: true, pb_right: true }], [0.6, { pb_right: false }]], '只按著一顆，滑塊卻在下壓'],
  ['D-01', '(start OR fan)', 'start', [...press('start'), [1, {}]], '放開 start，風機就停了，沒有保持住'],
  ['D-01', '(start OR fan) AND NOT stop', 'start OR (fan AND NOT stop)', [[0.5, { start: true, stop: true }]], '按著 stop，風機卻還在轉'],
  ['D-02', 'AND stop_nc', 'AND NOT stop_nc', [...press('start'), [0.5, {}]], '按過 start 了，泵浦沒有反應'],
  ['D-02', 'AND stop_nc', 'AND NOT stop_nc', [[0.5, { stop_nc: false }], [0.5, { start: true }]], '停止按下去了，泵浦卻在轉'],
  ['D-02', ' AND ol_ok', '', [...press('start'), [0.5, { ol_ok: false }]], '過載了，泵浦卻還在轉'],
  ['D-03', ' AND NOT k_up;', ';', [[1, { up_pb: true }], [0.5, { down_pb: true }]], '相間短路，斷路器跳脫（第 1 次）'],
  ['D-03', ' AND NOT top_ls', '', [[8, { up_pb: true }]], '已經到上極限，上升接觸器還吸合著'],
  ['D-04', 'IF e50.Q THEN', 'IF coin_50 THEN', [...press('coin_10'), ...press('coin_50')], '總共投了 60 元，餘額卻是 160 元'],
  ['D-04', 'balance + 50', 'balance + 10', [...press('coin_50')], '總共投了 50 元，餘額是 10 元，沒有跟上'],
  ['D-05', 't1(IN := run', 't1(IN := start', [...press('start'), [4, {}]], '警鈴響超過 3 秒了，輸送帶還沒轉'],
  ['D-05', 'horn := run AND NOT t1.Q', 'horn := run', [...press('start'), [4, {}]], '輸送帶已經在轉，警鈴還在響'],
  ['D-05', 'conveyor := run AND t1.Q', 'conveyor := run', [...press('start'), [1, {}]], '輸送帶已經在轉，警鈴還在響'],
  ['A-01', 'raw - 4000', 'raw', [[6, {}]], '桶子沒有壓力，程式卻算出 244 kPa'],
  ['A-01', '1000.0 / 16000.0', '1000.0 / 20000.0', [[6, {}]], '壓力錶是'],
  ['A-01', 'LIMIT(0.0, kpa, 1000.0)', 'kpa', [[1, {}]], '桶子沒有壓力，程式卻算出 -6 kPa'],
  ['A-01', 'pressure > 800', 'pressure > 600', [[9, {}]], '壓力沒有超過 800 kPa，高壓警示燈卻亮著'],
  ['A-02', ' AND NOT wire_break', '', [...press('start'), [9, {}], ...press('start'), [4, {}]], '訊號線斷了，進料閥卻還開著'],
  ['A-02', 'IF raw >= 3600 THEN\n  weight', 'IF TRUE THEN\n  weight', [...press('start'), [9, {}], ...press('start'), [4, {}]], '訊號斷了，weight 跟著變成 -125 公斤'],
  ['A-02', 'wire_break := TRUE;\nELSIF reset AND raw >= 3600 THEN', 'wire_break := TRUE;\nELSE', [...press('start'), [9, {}], ...press('start'), [8, {}]], '沒有按 reset，警報自己解除了'],
  ['A-02', 'weight < 400', 'weight < 300', [...press('start'), [6, {}]], '還沒滿 400 公斤，進料閥就關了'],
  ['A-03', 'level <= 750', 'level < 800', [[10, {}]], '還沒降到 750，高水位警報就停了（響了 2 次）'],
  ['A-03', 'level >= 250', 'level > 200', [[35, {}]], '還沒升到 250，低水位警報就停了'],
  ['A-03', 'level >= 800', 'level >= 700', [[4, {}]], '水位還沒到 800，高水位警報就響了'],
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
