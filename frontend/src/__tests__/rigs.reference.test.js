/**
 * 每一題的機台都和「真正的參考解」跑一次閉迴路：機台不能把參考解判成異常，
 * 指定的狀態要依序出現，每個 BOOL 輸出都要真的動作過。
 */
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { blend } from '../iso/machine';
import { RIGS } from '../iso/rigs';
import { BLAME, closedLoop, startPlc } from './closedLoop';

const press = (name, hold = 0.3) => [[hold, { [name]: true }], [0.2, { [name]: false }]];
const hands = (seconds, inputs) => [seconds, inputs, 'manual'];

/** 每題的操作劇本（開機後先閒置 1 秒）：[秒數, 輸入]；expects 是依序要看到的狀態文字，idle 是這個劇本不會動到的輸出 */
const PLANS = {
  'G0-01': { run: [[1, { sw1: true }], [1, { sw2: true }], [1, { sw1: false }], [1, { override: true }]], expects: ['只合上一個開關', 'sw1、sw2 串聯接通', 'override 並聯接通'] },
  'G0-02': { run: [[1, { run_req: true }], [1, { stop_btn: true }], [1, { stop_btn: false, fault: true }]], expects: ['三個條件都成立', '停止按鈕按著', '故障中'] },
  'G0-03': { run: [...press('btn_a', 1), ...press('btn_b', 1)], expects: ['btn_a 按著', '馬達停止', 'btn_b 按著'] },
  'G0-04': { run: [...press('btn_jog', 1), ...press('btn_latch'), [1, {}], ...press('btn_off')], expects: ['點動中', '兩盞燈都熄著', '自保持中', '兩盞燈都熄著'] },
  'G0-05': { run: [[1, { sw_start: true }], [0.5, { sw_start: false }], [4, { sw_start: true }], [1, { sw_start: false }]], expects: ['計時中', '風扇停止', '計時中', '風扇運轉中', '風扇停止'] },
  'G0-06': { run: [...press('pulse_in'), ...press('pulse_in', 1.2), ...press('pulse_in'), ...press('pulse_in'), ...press('rst')], expects: ['等待計數脈波', '計數中', '滿 3 次，完成燈亮', '等待計數脈波'] },
  'B-01': { run: [...press('start'), [2, {}], ...press('stop'), ...press('start'), [1, { overload: true }], [1, { overload: false }], ...press('start'), ...press('reset'), ...press('start')], expects: ['馬達停止', '馬達運轉中', '馬達停止', '馬達運轉中', '過載跳脫', '等待復歸', '馬達停止', '馬達運轉中'] },
  'B-02': { run: [...press('fwd_btn'), [2, {}], ...press('rev_btn'), ...press('stop'), ...press('rev_btn'), [2.2, {}], ...press('rev_btn'), [2, {}], ...press('stop'), [3, {}]], expects: ['正轉中', '停止後等待 2 秒', '馬達停止', '逆轉中', '停止後等待'] },
  'B-03': { run: [[0.5, {}], ...press('reset'), ...press('start'), [2, {}], [1, { door_closed: false }], [1, { door_closed: true }], ...press('start'), [1, { estop_ok: false }], [2, { estop_ok: true }], ...press('reset'), ...press('start'), ...press('stop')], expects: ['按 reset 復歸', '按 start 啟動', '主軸運轉中', '安全門開著', '按 start 啟動', '主軸運轉中', '急停觸發', '按 reset 復歸', '主軸運轉中'] },
  'B-04': { run: [...press('start'), [8, {}], ...press('stop'), [2, {}], ...press('start'), [2, {}], [1, { overload: true }]], expects: ['馬達停止', '星形降壓啟動中', '切換空檔', '三角形全壓運轉中', '馬達慣性減速中', '星形降壓啟動中', '過載跳脫'] },
  'B-05': { run: [[75, {}], ...press('reset_count'), [8, {}]], expects: ['尚有車位', '車位已滿', '尚有車位'] },
  'B-06': { run: [[2, { sw_down: true }], [2, { sw_up: true }], [2, { sw_down: false }]], expects: ['燈亮', '燈熄', '燈亮'] },
  'L-01': { run: [[22, {}], [2, { manual_on: true }]], expects: ['走廊沒有人', '有人經過，燈亮', '人剛離開', '走廊沒有人', '手動長亮'] },
  'L-02': { run: [...press('coin_10'), ...press('coin_50'), [0.5, {}], ...press('buy_btn'), [1, {}], ...press('buy_btn'), [1, {}], ...press('coin_10'), ...press('refund'), [2, {}]], expects: ['請投幣', '餘額不足', '餘額足夠', '出貨中', '餘額足夠', '出貨中', '已退幣', '請投幣'] },
  'L-03': { run: [[30, {}], ...press('reset'), [6, {}]], expects: ['良品，放行', '高度超標', '重量異常'] },
  'L-04': { run: [[25, {}]], expects: ['準備放柵欄', '柵欄放下，等列車通過'] },
  'L-05': { run: [[45, {}], [12, { p1_fault: true }], [12, { p1_fault: false, p2_fault: true }]], expects: ['1 號泵抽水中', '水位足夠', '2 號泵抽水中', '兩台並聯抽水', '備援接手'] },
  'L-06': { run: [[24, {}], [6, { maint_stop: true }]], expects: ['出水中', '延時 1 秒關水', '熱風烘手中', '延時 2 秒停機', '清潔保養鎖定'] },
  'L-07': { run: [[9, {}], ...press('silence_btn'), [6, {}], ...press('reset_btn'), [14, {}]], expects: ['正常監視中', '火警，排煙中', '灑水滅火', '可以按 reset_btn 復歸', '正常監視中', '火警，排煙中'] },
  'L-08': { run: [[60, {}], ...press('reset_lot'), [8, {}]], expects: ['尚有車位', '車位已滿', '尚有車位'] },
  'BM-04': { run: [[4, {}], [36, { run: true }], [4, { run: false }]], expects: ['夜間模式', '南北向綠燈通行', '南北向黃燈', '全紅', '東西向綠燈通行', '東西向黃燈', '全紅', '南北向綠燈', '夜間模式'] },
  'BM-05': { run: [[40, { auto_on: true }], hands(2, { level: 50 }), hands(2, { level: 970 }), hands(2, { level: 1200 })], expects: ['泵浦抽水中', '液位計故障，泵浦停止'], alarms: ['液位計故障，泵浦停止'] },
  'BM-06': { run: [[30, { run: true }]], expects: ['輸送帶運轉中', '推桿動作中'], idle: ['overflow'] },
  'BM-08': { run: [[2, { alm1: true }], ...press('ack'), [1, {}], [1, { alm1: false }], [2, { alm2: true }], [2, { alm2: false }], ...press('ack'), [1, { lamp_test: true }]], expects: ['沒有警報', '未確認警報', '燈恆亮', '沒有警報', '未確認警報', '沒有警報', '燈號測試'] },
  'BM-09': { run: [...press('man_start'), [2, {}], ...press('man_stop'), [30, { auto_mode: true }], [2, { motor_fault: true }]], expects: ['手動模式，泵浦停止', '手動運轉中', '手動模式', '自動補壓中', '至少運轉 3 秒', '壓力足夠', '自動補壓中', '馬達故障'] },
  'BM-11': { run: [...press('start'), [18, {}], ...press('start'), [2, {}], ...press('stop')], expects: ['待機', '加 A 料', '加 B 料', '攪拌中', '排料中', '這一批完成', '加 A 料', '槽內還有料'] },
  'BM-12': { run: [...press('start'), [38, {}], ...press('start'), [2, {}], ...press('stop')], expects: ['待機', '進液中', '加熱攪拌中', '溫度到達', '排液中', '進液中', '排液中', '待機'] },
  'BM-13': { run: [...press('call3'), [14, {}], ...press('call1'), ...press('call2'), [20, {}]], expects: ['上行中', '3 樓開門中', '下行中', '1 樓開門中'] },
  'BM-14': { run: [[25, { enable: true }], [16, { sp: 500 }], ...press('reset'), [8, {}]], expects: ['控制未致能', '加熱中', '溫度到達設定值附近', '超溫栓鎖中', '可以按 reset 解除', '溫度到達設定值附近'] },
  'BM-15': { run: [[5, {}], [40, { auto: true }], [14, { sp: 95 }], [14, { sp: 20 }]], expects: ['手動模式，開度跟著', '正在追設定值', '穩定在設定值'] },
  'BM-16': { run: [...press('start'), [6, {}], [8, { cont: true }], ...press('start'), [8, {}], [8, { cont: false }], ...press('start'), hands(0.3, { a0: true, b0: true }), hands(4, {}), hands(0.4, { reset: true })], expects: ['兩缸在原點', 'A 缸伸出送料', 'B 缸下壓', 'B 缸縮回', 'A 缸縮回', '兩缸在原點'], alarms: ['步驟逾時：到位開關沒有動作'] },
  'BM-17': { run: [[3, {}], ...press('start'), [25, {}], ...press('start'), [5, {}], [1, { estop: true }], [1, { estop: false }]], expects: ['車輛就位', '預洗中', '泡沫中', '刷洗中', '沖洗中', '吹乾中', '等待車輛就位', '車輛就位', '預洗中', '緊急停止，洗車中止', '洗車已中止'] },
  'BM-18': { run: [[50, {}], [20, { lock: true }]], expects: ['關門中', '門關著', '開門中', '門開著，有人通過', '等 3 秒後關門', '關門中', '開門中', '夜間上鎖'] },
  'BM-19': { run: [[62, { enable: true }], [10, { fault1: true }], [3, { fault2: true }]], expects: ['系統未致能', '1 號機打氣中', '壓力足夠', '2 號機打氣中', '主機和副機同時運轉', '兩台都故障'] },
  'BM-20': { run: [[30, {}], ...press('reset'), [16, {}]], expects: ['裝箱中', '推桿推出中', '等待下一個空箱', '裝箱中'] },
  'BM-21': { run: [[64, {}], [12, { ol1: true }], [12, { ol1: false, ol2: true }]], expects: ['等待高點', '1 號泵抽水中', '等待高點', '2 號泵抽水中', '兩台泵浦同時抽水'] },
  'BM-22': { run: [[50, { run: true }], ...press('reset_cnt'), [5, {}]], expects: ['線路停止', '秤重中', '放行', '重量過輕', '重量過重'] },
  'BM-23': { run: [[2, {}], [2, { running: true }], [2, { warning: true }], [2, { fault: true }], ...press('ack'), [2, {}], [1, { fault: false }], [12, { fault: true }]], expects: ['閒置', '運轉中', '警告', '新故障', '蜂鳴器靜音', '警告', '新故障', '蜂鳴器靜音'] },
  'BM-24': { run: [...press('start'), [3, {}], [5, { high_sel: true }], [3, { high_sel: false }], ...press('stop'), [2, {}], ...press('start'), [1, {}], [1, { ol: true }]], expects: ['輸送帶停止', '低速運轉中', '換速空檔', '高速運轉中', '換速空檔', '低速運轉中', '輸送帶停止', '低速運轉中', '過載'] },
  'BM-25': { run: [[30, { run: true }], hands(2, { tension: 20 }), hands(0.5, { run: false }), hands(0.5, { reset: true })], expects: ['收捲機停止', '正在加速', '張力在範圍內', '正在減速', '斷線警報', '收捲機停止'] },
  'BM-26': { run: [[4, {}], [90, { enable: true }]], expects: ['加藥未致能', '依流量比例加藥中', '藥槽低液位', '依流量比例加藥中'] },
  'BM-27': { run: [...press('start'), [32, {}], ...press('start'), [2, {}], ...press('abort'), [4, {}]], expects: ['待機', '預沖洗中', '暫停計時', '鹼洗中', '中間沖洗中', '酸洗中', '最終沖洗中', '清洗完成', '預沖洗中', '中止排液中', '待機'] },
  'BM-28': { run: [...press('start'), [30, {}], ...press('stop'), [5, {}], ...press('start'), hands(4, { index_sw: false, clamped: false })], expects: ['分度台待機', '轉到下一個工位', '夾緊中', '鑽孔中', '鬆開中', '轉到下一個工位', '分度台待機'], alarms: ['動作逾時故障，按 reset 解除'] },
  'BM-29': { run: [[330, {}], [0.3, { manual: true }], [30, { manual: false }]], expects: ['主照明亮', '主照明熄', '照度不足，主照明亮', '主照明熄', '夜間，安全燈亮', '白天光線充足', '主照明亮'] },
  'BM-30': { run: [[4, { running: true }], [2, { running: false }], [18, { running: true }], ...press('svc_ack'), [2, {}]], expects: ['設備停止', '累計時間中', '設備停止', '累計時間中', '保養到期', '累計時間中'] },
};

let plc;
beforeAll(() => {
  plc = startPlc();
});
afterAll(() => plc?.stop());

describe('每一座機台都能和參考解跑完閉迴路', () => {
  it('每一座登記的機台都有劇本', () => {
    expect(Object.keys(PLANS).sort()).toEqual(Object.keys(RIGS).sort());
  });

  it.each(Object.entries(PLANS))('%s', async (id, plan) => {
    const loop = await closedLoop(plc, id);
    const { machine, texts, warnings } = loop;
    const names = new Set(loop.inputs.map((v) => v.name));
    expect(machine.sensors.filter((n) => !names.has(n)), '感測器名稱要對得上點位').toEqual([]);
    expect(Object.keys(machine.presets ?? {}).filter((n) => !names.has(n)), '初始值名稱要對得上點位').toEqual([]);

    const outputs = loop.outputs.filter((v) => v.type === 'BOOL').map((v) => v.name);
    const seen = new Map(outputs.map((n) => [n, new Set()]));
    const shots = [];
    loop.onScan = (prev, text) => {
      expect(Object.keys(machine.sense(loop.s)).sort()).toEqual([...machine.sensors].sort());
      outputs.forEach((n) => seen.get(n).add(loop.vars[n]));
      const g = RIGS[id].view.draw(blend(prev, loop.s, 0.5, machine.smooth));
      expect(g.faces.length).toBeGreaterThan(20);
      expect(g.faces.every((f) => !f.d.includes('NaN')), '畫面座標不能是 NaN').toBe(true);
      if (process.env.RIG_DUMP) shots.push({ text, s: structuredClone(loop.s) });
    };
    for (const [seconds, patch, mode] of [[1, {}], ...plan.run]) await loop.scan(seconds, patch, mode === 'manual');

    if (process.env.RIG_LOG) console.log(id, loop.log.map(([t, x]) => `${t} ${x}`).join(' | '));
    if (process.env.RIG_DUMP) writeFileSync(`${process.env.RIG_DUMP}/${id}.json`, JSON.stringify({ texts, shots: pick(shots) }));
    expect([...warnings], texts.join(' → ')).toEqual(plan.alarms ?? []);
    expect(texts.filter((t) => BLAME.test(t)), '參考解沒有錯，機台不能怪它').toEqual([]);
    let k = 0;
    for (const want of plan.expects) {
      const hit = texts.findIndex((t, i) => i >= k && t.includes(want));
      expect(hit, `沒有依序看到「${want}」：${texts.join(' → ')}`).toBeGreaterThanOrEqual(k);
      k = hit;
    }
    const still = outputs.filter((n) => !(plan.idle ?? []).includes(n) && seen.get(n).size < 2);
    expect(still, '這些輸出整個劇本都沒有變化過').toEqual([]);
  }, 60000);
});

/** 檢視畫面用：每種狀態留一格 */
function pick(shots) {
  const byText = new Map();
  shots.forEach((v, i) => {
    const run = byText.get(v.text) ?? [];
    byText.set(v.text, [...run, i]);
  });
  return [...byText.values()].map((run) => shots[run[Math.floor(run.length / 2)]]);
}
