import React, { useState } from 'react';
import type { StudentProfile } from '../types/plc';
import { buildPortfolioFilename } from '../utils/portfolio';
import { EMPTY_STUDENT_PROFILE, hasStudentIdentity } from '../utils/studentStorage';
import { Dialog } from './Dialog';
import { ConfirmButton } from './teacher/parts';

interface Props {
  profile: StudentProfile;
  draftCount: number;
  passedCount: number;
  attempts: number;
  onSave: (next: StudentProfile) => void;
  onClear: () => void;
  onClose: () => void;
}

const FIELDS = [
  { key: 'studentId', label: '學號', hint: '例：1130101', max: 32 },
  { key: 'name', label: '姓名', hint: '例：王小明', max: 32 },
  { key: 'className', label: '班級或組別', hint: '例：電機二甲 / 第 2 組', max: 40 },
] as const;

export const StudentProfileModal: React.FC<Props> = ({ profile, draftCount, passedCount, attempts, onSave, onClear, onClose }) => {
  const [draft, setDraft] = useState(profile);
  const changed = FIELDS.some(({ key }) => draft[key].trim() !== profile[key].trim());

  return (
    <Dialog title="學生身分" className="pf" onClose={onClose}>
      <form
        id="pf-form"
        className="pf-form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ ...draft, updatedAt: new Date().toISOString() });
          onClose();
        }}
      >
        {/* 邊填邊看：匯出的紀錄上會怎麼寫 */}
        <div className="nameplate pf-plate" role="group" aria-label="匯出時會這樣寫">
          <strong>{draft.name.trim() || <i>姓名</i>}</strong>
          <dl>
            <div>
              <dt>學號</dt>
              <dd>{draft.studentId.trim() || <i>還沒填</i>}</dd>
            </div>
            <div>
              <dt>班級</dt>
              <dd>{draft.className.trim() || <i>還沒填</i>}</dd>
            </div>
            <div className="long">
              <dt>檔名</dt>
              <dd className="file">{buildPortfolioFilename(draft, 'plcedu-portfolio.json')}</dd>
            </div>
          </dl>
        </div>

        <p className="pf-local">
          資料只存在這台裝置的瀏覽器，不會上傳。
          {draftCount + passedCount + attempts > 0 && `目前有 ${passedCount} 題過關、${attempts} 次測試、${draftCount} 份草稿；清除身分不會刪掉它們。`}
        </p>

        <div className="pf-fields">
          {FIELDS.map(({ key, label, hint, max }) => (
            <label key={key}>
              {label}
              <input
                type="text"
                value={draft[key]}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                placeholder={hint}
                maxLength={max}
                autoComplete="off"
                autoCapitalize="none"
                enterKeyHint="done"
              />
            </label>
          ))}
          <p>匯出學習紀錄或備份時會附上這些資料，老師才知道是誰的。三格都可以不填。</p>
        </div>

        <div className="pf-foot">
          {hasStudentIdentity(profile) && (
            <ConfirmButton
              className="btn-plain"
              confirm="再按一次清除"
              onConfirm={() => {
                onClear();
                setDraft(EMPTY_STUDENT_PROFILE);
              }}
            >
              清除身分
            </ConfirmButton>
          )}
          <span />
          <button type="button" className="btn-plain" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn-ink" disabled={!changed}>
            儲存身分
          </button>
        </div>
      </form>
    </Dialog>
  );
};

export default StudentProfileModal;
