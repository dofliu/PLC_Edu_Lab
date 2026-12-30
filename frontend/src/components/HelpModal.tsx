import React from 'react';
import { renderInline } from '../utils/richText';
import { Dialog } from './Dialog';
import { LadderPrimer } from './LadderPrimer';

interface Props {
  /** 正在做題時，「瀏覽題庫」才有意義 */
  atHome: boolean;
  onClose: () => void;
  onOpenExercises: () => void;
  onOpenAdmin: () => void;
  onOpenProfile: () => void;
}

const FLOW: [title: string, text: string][] = [
  ['選一題', '題庫分四級，從入門暖身到實戰挑戰。第一次來，從 G0-01 開始。'],
  ['改程式', '照步驟在階梯圖加接點，或切到 ST 直接打字。兩邊會互相轉換，改一邊就好。'],
  ['操作機台', '按黃色操作盒上的按鈕，看機台有沒有照你想的動。綠色的線就是電走過的路。'],
  ['執行測試', '每個情境都會跑一遍。沒通過會指出第一個卡住的地方；通過之後可以看過關動畫。'],
  ['卡住就問助教', '「引導助教」會先試跑你的程式，再給三個提示：看哪裡、想觀念、怎麼改。'],
  ['繳交紀錄', '在題庫最下面的「學習紀錄」匯出檔案，交給老師。先填好學生身分，老師才知道是誰的。'],
];

const KEYS: [keys: string[], text: string][] = [
  [['Ctrl', 'Enter'], '執行測試'],
  [['Ctrl', 'Z'], '階梯圖復原'],
  [['Ctrl', 'Y'], '階梯圖重做'],
  [['Ctrl', 'S'], '下載 .st 程式'],
  [['Esc'], '關閉視窗'],
];

export const HelpModal: React.FC<Props> = ({ atHome, onClose, onOpenExercises, onOpenAdmin, onOpenProfile }) => {
  const go = (open: () => void) => () => {
    onClose();
    open();
  };
  return (
    <Dialog title="使用說明" className="hp" onClose={onClose}>
      <section className="hp-primer">
        <h3>看懂階梯圖</h3>
        <LadderPrimer render={renderInline} />
      </section>

      <section className="hp-flow">
        <h3>怎麼練習</h3>
        <ol>
          {FLOW.map(([title, text], i) => (
            <li key={title}>
              <i aria-hidden="true">{i + 1}</i>
              <div>
                <h4>{title}</h4>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="hp-go">
          {!atHome && (
            <button type="button" className="btn-plain" onClick={go(onOpenExercises)}>
              瀏覽題庫
            </button>
          )}
          <button type="button" className="btn-plain" onClick={go(onOpenProfile)}>
            填寫學生身分
          </button>
        </div>
      </section>

      <section className="hp-more">
        <div>
          <h3>機台的感測器</h3>
          <p>輸送帶、水塔、停車場這類題目，感測器由機台自己送出。想試故障或特殊情況，按「改成手動」自己切換。</p>
        </div>
        <div>
          <h3>存檔和網路</h3>
          <p>進度自動存在這台裝置的瀏覽器，不會上傳。想換一台繼續做同一題，在工作台右上角的選單下載備份檔，再到另一台匯入。模擬引擎從網路載入，練習時請保持連線。</p>
        </div>
        <div className="hp-keys">
          <h3>鍵盤快捷鍵</h3>
          <dl>
            {KEYS.map(([keys, text]) => (
              <div key={text}>
                <dt>
                  {keys.map((k) => (
                    <kbd key={k}>{k}</kbd>
                  ))}
                </dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
          <p>Mac 用 ⌘ 代替 Ctrl。</p>
        </div>
        <div className="hp-phone">
          <h3>加到手機主畫面</h3>
          <p>Android 用 Chrome 右上角選單的「加到主畫面」；iPhone 用 Safari 的「分享」，再選「加入主畫面」。之後會像 App 一樣全螢幕開啟。</p>
        </div>
        <div>
          <h3>老師</h3>
          <p>設定開放的題目和截止日，把課堂連結傳給學生；收回檔案之後，會自動比對名單並匯出成績總表。</p>
          <button type="button" className="btn-plain" onClick={go(onOpenAdmin)}>
            教師管理
          </button>
        </div>
      </section>
    </Dialog>
  );
};

export default HelpModal;
