import React, { useState } from 'react';
import type { TeacherConfig } from '../../types/plc';
import { tr } from '../../i18n';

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
    onToast(next ? tr('已設定管理 PIN，下次進來要輸入') : tr('已清除管理 PIN'));
  };
  const facts: [string, string][] = [
    [tr('班級名單'), tr('{0} 位', rosterCount)],
    [tr('學生紀錄'), tr('{0} 位', submissionCount)],
    [tr('課堂範本'), tr('{0} 組', presetCount)],
    [tr('這台電腦的學生身分'), local.profileLabel || tr('沒有填寫')],
    [tr('練習草稿'), tr('{0} 題', local.draftCount)],
    [tr('通過的題目'), tr('{0} 題（練習過 {1} 題）', local.passedCount, local.historyCount)],
  ];
  return (
    <div className="tc-device">
      <section aria-labelledby="tc-flow">
        <h2 id="tc-flow">{tr('一堂課的流程')}</h2>
        <ol>
          <li>
            <b>{tr('出題')}</b>
            {tr('在「關卡開放」填好課程和截止日，撥開這次要練的題目，按「複製課堂連結」傳給學生。學生打開連結就會套用。')}
          </li>
          <li>
            <b>{tr('收件')}</b>
            {tr('學生練完，在題庫首頁最下方的「學習紀錄」按「匯出歷程檔」，用平常的方式交給你。')}
          </li>
          <li>
            <b>{tr('核對')}</b>
            {tr('在「班級名單」匯入名單，在「學生紀錄」匯入全部繳交檔。誰沒交、每題做到哪裡會自動對好，再下載成績總表。')}
          </li>
        </ol>
      </section>

      <section aria-labelledby="tc-data">
        <h2 id="tc-data">{tr('資料存在這台電腦')}</h2>
        <p>
          {tr('這個網站沒有伺服器。名單、學生紀錄和範本都只存在目前這個瀏覽器，不會上傳。換電腦或清除瀏覽資料就看不到，學期中請記得下載成績總表和設定檔。')}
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
        <h2 id="tc-pin">{tr('管理 PIN')}</h2>
        <p>{tr('設了 PIN，打開教師管理時要先輸入。它只防止共用電腦上的誤觸，不是安全驗證，也不會跟著課堂連結傳出去。')}</p>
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
            aria-label={tr('管理 PIN')}
            placeholder={tr('留空就是不設')}
            onChange={(e) => setPin(e.target.value)}
          />
          <button type="submit" className="btn-plain">
            {tr('儲存')}
          </button>
          {config.pin && (
            <button type="button" className="btn-plain" onClick={() => save('')}>
              {tr('清除')}
            </button>
          )}
        </form>
      </section>
    </div>
  );
};
