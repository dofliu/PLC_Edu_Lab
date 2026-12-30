import { tr } from '../i18n';
/**
 * 沙盒的輸出點位沒有固定名稱，依變數名稱與說明猜它接的是哪一種設備。
 * 猜不出來就當成繼電器，不會有輸出沒有東西可以看。
 */
export type DeviceKind =
  | 'motor'
  | 'fan'
  | 'pump'
  | 'conveyor'
  | 'valve'
  | 'heater'
  | 'cylinder'
  | 'door'
  | 'gate'
  | 'horn'
  | 'beacon'
  | 'lamp'
  | 'relay'
  | 'number';

export interface Device {
  kind: DeviceKind;
  color: string;
  /** 逆轉、後退一類的輸出，機台往反方向轉 */
  dir: 1 | -1;
}

/** 由上往下比對。「風扇馬達」要擺風扇、「馬達運轉燈」要擺燈，所以馬達排在最後 */
const RULES: [DeviceKind, RegExp, string][] = [
  ['horn', /蜂鳴|警鈴|電鈴|喇叭/, 'buzzer buzz horn bell siren'],
  ['lamp', /燈|照明|指示/, 'lamp light lighting led'],
  ['beacon', /警報|警示|故障|異常/, 'alarm alm warn warning fault error'],
  ['conveyor', /輸送帶|皮帶/, 'conveyor conv belt'],
  ['pump', /泵|幫浦|抽水/, 'pump'],
  ['fan', /風扇|風機|排風|送風|抽風/, 'fan blower'],
  ['cylinder', /氣壓缸|氣缸|推桿|夾爪|夾具/, 'cylinder cyl pusher push clamp gripper'],
  ['valve', /閥|進水|注水|排水|放水/, 'valve inlet outlet fill drain'],
  ['heater', /加熱|電熱/, 'heater heat'],
  ['gate', /柵欄|閘/, 'gate barrier'],
  ['door', /門/, 'door'],
  ['motor', /馬達|電機|電動機|主軸|正轉|逆轉|反轉/, 'motor mtr spindle fwd rev forward reverse'],
];

const COLORS: [string, RegExp, string][] = [
  ['#E5432D', /紅(?!外線)|停止/, 'red stop'],
  ['#F2B21B', /黃|橘|琥珀/, 'yellow amber orange'],
  ['#2E8FE0', /藍/, 'blue'],
  ['#F4F1E4', /白|照明/, 'white lighting'],
];
const GREEN = '#19C37D';
const RED = '#E5432D';

/** RunLamp、run_lamp、lamp2 都拆成一個一個的字，才不會把 called 認成 led */
const wordsOf = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter(Boolean);

export function describeDevice(name: string, type: string, comment = ''): Device {
  // 英文的字在名稱和說明裡都找：英文版題庫的說明是英文，要和中文版判斷成同一種設備
  const words = new Set([...wordsOf(name), ...wordsOf(comment)]);
  const text = `${name} ${comment}`;
  const hit = ([, zh, en]: [string, RegExp, string]) => zh.test(text) || en.split(' ').some((w) => words.has(w));

  const dir = /逆轉|反轉|後退/.test(text) || ['rev', 'reverse', 'bwd', 'backward', 'ccw', 'counterclockwise'].some((w) => words.has(w)) ? -1 : 1;
  if (type.toUpperCase() !== 'BOOL') return { kind: 'number', color: '#FFC94D', dir };

  let kind = RULES.find(hit)?.[0] ?? 'relay';
  const alarm = hit(RULES.find((r) => r[0] === 'beacon')!);
  if (kind === 'lamp' && alarm) kind = 'beacon';
  const color = COLORS.find(hit)?.[0] ?? (kind === 'beacon' ? RED : GREEN);
  return { kind, color, dir };
}

/** 狀態列用的動詞：馬達是運轉，燈是亮 */
export const DEVICE_VERB: Record<Exclude<DeviceKind, 'number'>, string> = {
  motor: tr('運轉'),
  fan: tr('運轉'),
  pump: tr('運轉'),
  conveyor: tr('運轉'),
  valve: tr('打開'),
  heater: tr('加熱'),
  cylinder: tr('伸出'),
  door: tr('打開'),
  gate: tr('升起'),
  horn: tr('響'),
  beacon: tr('亮'),
  lamp: tr('亮'),
  relay: tr('吸合'),
};
