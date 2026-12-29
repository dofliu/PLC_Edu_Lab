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

const SWITCH_WORDS = /開關|選擇|常閉|持續|感測|偵測|感應|光電|繼電器|極限|到位|estop/i;
const PUSH_WORDS = /按鈕|按鍵|鍵|點動|硬幣|脈波|脈衝|請求|呼叫|確認|復歸|歸零|重置/;
const PUSH_NAMES = /(^|_)(btn|start|stop|reset|rst|ack|abort|refund)(_|$)|^call\d+$/i;

export function describeControl(name: string, comment = ''): StationControl {
  const label = comment.replace(/[（(].*$/, '').replace(/按鈕$|按鍵$/, '').trim();
  const text = `${name} ${comment}`;

  const kind: ControlKind = SWITCH_WORDS.test(text)
    ? 'switch'
    : PUSH_WORDS.test(comment) || PUSH_NAMES.test(name)
      ? 'push'
      : 'switch';

  let tone: ControlTone = 'plain';
  if (/復歸|歸零|重置|確認|消音/.test(comment) || /(^|_)(reset|rst|ack)(_|$)/i.test(name)) tone = 'reset';
  else if (/停止|中止|急停/.test(comment) || /(^|_)(stop|abort|estop)(_|$)/i.test(name)) tone = 'stop';
  else if (/過載|故障|異常|警報/.test(comment)) tone = 'trip';
  else if (/啟動|起動|開始/.test(comment) || /(^|_)start(_|$)/i.test(name)) tone = 'go';

  return { name, label: label || name, kind, tone };
}
