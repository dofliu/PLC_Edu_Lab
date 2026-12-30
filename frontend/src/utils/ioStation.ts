/**
 * 操作盒：依變數名稱與說明，決定每個輸入該長成什麼實體元件。
 * 按鈕放開就彈回；開關與感測器扳過去就停在那裡。
 */
export type ControlKind = 'push' | 'switch';
export type ControlTone = 'go' | 'stop' | 'reset' | 'trip' | 'plain';

export interface StationControl {
  name: string;
  label: string;
  kind: ControlKind;
  tone: ControlTone;
}

// 說明可以是中文或英文。英文版題庫的說明是翻譯過的，兩種語言要判斷成同一種元件：
// __tests__/i18n.test.ts 會逐題比對。
const SWITCH_WORDS = /開關|選擇|常閉|持續|感測|偵測|感應|光電|繼電器|極限|到位|estop|\b(switch|selector|sensor|detector|photo-?eye|photocell|relay|limit|maintained|normally closed|in position|e-?stop|emergency stop)\b/i;
/** 名稱已經寫明是按鈕，說明裡就算出現「選擇」也不是旋鈕 */
const BUTTON_NAME = /(^|_)btn(_|$)/i;
const PUSH_WORDS = /按鈕|按鍵|鍵|點動|硬幣|脈波|脈衝|請求|呼叫|確認|復歸|歸零|重置|\b(button|pushbutton|key|jog|coin|pulse|request|call|confirm|acknowledge|reset|clear)\b/i;
const PUSH_NAMES = /(^|_)(btn|start|stop|reset|rst|ack|abort|refund)(_|$)|^call\d+$/i;

const TONES: [ControlTone, RegExp, RegExp][] = [
  ['reset', /復歸|歸零|重置|確認|消音|\b(reset|clear|confirm|acknowledge|mute|silence)\b/i, /(^|_)(reset|rst|ack)(_|$)/i],
  ['stop', /停止|中止|急停|\b(stop|abort|e-?stop|emergency)\b/i, /(^|_)(stop|abort|estop)(_|$)/i],
  ['trip', /過載|故障|異常|警報|\b(overload|fault|abnormal|alarm)\b/i, /^$/],
  ['go', /啟動|起動|開始|\b(start|begin)\b/i, /(^|_)start(_|$)/i],
];

export function describeControl(name: string, comment = ''): StationControl {
  const label = comment.replace(/[（(].*$/, '').trim().replace(/按鈕$|按鍵$|\s*(push)?button$/i, '').trim();
  const text = `${name} ${comment}`;

  const kind: ControlKind = !BUTTON_NAME.test(name) && SWITCH_WORDS.test(text)
    ? 'switch'
    : PUSH_WORDS.test(comment) || PUSH_NAMES.test(name)
      ? 'push'
      : 'switch';

  const tone = TONES.find(([, words, names]) => words.test(comment) || names.test(name))?.[0] ?? 'plain';
  return { name, label: label || name, kind, tone };
}

export const isClock = (type: string) => /^(TOD|TIME_OF_DAY)$/i.test(type);

/** TOD 在執行環境裡是午夜起算的毫秒數，畫面上顯示成 07:36:22 */
export function clockText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000)) % 86400;
  return [total / 3600, (total % 3600) / 60, total % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':');
}

export function clockMs(text: string): number {
  const [h = 0, m = 0, s = 0] = text.split(':').map(Number);
  return ((h * 60 + m) * 60 + s) * 1000 || 0;
}
