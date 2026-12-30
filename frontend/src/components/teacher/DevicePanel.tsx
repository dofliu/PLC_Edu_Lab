import React, { useState } from 'react';
import type { TeacherConfig } from '../../types/plc';

export interface LocalStorageSummary {
  profileLabel: string;
  draftCount: number;
  historyCount: number;
  passedCount: number;
}

interface Props {
  config: TeacherConfig;
  local: LocalStorageSummary;
  rosterCount: number;
  submissionCount: number;
  presetCount: number;
  onChange: (next: TeacherConfig) => void;
  onToast: (msg: string) => void;
}

export const DevicePanel: React.FC<Props> = ({ config, local, rosterCount, submissionCount, presetCount, onChange, onToast }) => {
  const [pin, setPin] = useState(config.pin || '');
  const save = (next: string) => {
    setPin(next);
    onChange({ ...config, pin: next });
    onToast(next ? '已設定管理 PIN，下次進來要輸入' : '已清除管理 PIN');
  };
  const facts: [string, string][] = [
    ['班級名單', `${rosterCount} 位`],
    ['學生紀錄', `${submissionCount} 位`],
    ['課堂範本', `${presetCount} 組`],
    ['這台電腦的學生身分', local.profileLabel || '沒有填寫'],
    ['練習草稿', `${local.draftCount} 題`],
    ['通過的題目', `${local.passedCount} 題（練習過 ${local.historyCount} 題）`],
  ];
  return (
    <div className="tc-device">
      <section aria-labelledby="tc-flow">
        <h2 id="tc-flow">一堂課的流程</h2>
        <ol>
          <li>
            <b>出題</b>
            在「關卡開放」填好課程和截止日，撥開這次要練的題目，按「複製課堂連結」傳給學生。學生打開連結就會套用。
          </li>
          <li>
            <b>收件</b>
            學生練完，在題庫首頁最下方的「學習紀錄」按「匯出歷程檔」，用平常的方式交給你。
          </li>
          <li>
            <b>核對</b>
            在「班級名單」匯入名單，在「學生紀錄」匯入全部繳交檔。誰沒交、每題做到哪裡會自動對好，再下載成績總表。
          </li>
        </ol>
      </section>

      <section aria-labelledby="tc-data">
        <h2 id="tc-data">資料存在這台電腦</h2>
        <p>
          這個網站沒有伺服器。名單、學生紀錄和範本都只存在目前這個瀏覽器，不會上傳。換電腦或清除瀏覽資料就看不到，學期中請記得下載成績總表和設定檔。
        </p>
        <dl>
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="tc-pin">
        <h2 id="tc-pin">管理 PIN</h2>
        <p>設了 PIN，打開教師管理時要先輸入。它只防止共用電腦上的誤觸，不是安全驗證，也不會跟著課堂連結傳出去。</p>
        <form
          className="tc-inline"
          onSubmit={(e) => {
            e.preventDefault();
            save(pin.trim());
          }}
        >
          <input
            type="password"
            autoComplete="new-password"
            value={pin}
            aria-label="管理 PIN"
            placeholder="留空就是不設"
            onChange={(e) => setPin(e.target.value)}
          />
          <button type="submit" className="btn-plain">
            儲存
          </button>
          {config.pin && (
            <button type="button" className="btn-plain" onClick={() => save('')}>
              清除
            </button>
          )}
        </form>
      </section>
    </div>
  );
};
