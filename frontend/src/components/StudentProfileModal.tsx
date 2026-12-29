import React, { useEffect, useState } from 'react';
import type { StudentProfile } from '../types/plc';
import { EMPTY_STUDENT_PROFILE, hasStudentIdentity } from '../utils/studentStorage';

interface Props {
  open: boolean;
  profile: StudentProfile;
  draftCount: number;
  unlockedCount: number;
  totalAttempts?: number;
  onSave: (next: StudentProfile) => void;
  onClear: () => void;
  onClose: () => void;
}

export const StudentProfileModal: React.FC<Props> = ({
  open,
  profile,
  draftCount,
  unlockedCount,
  totalAttempts = 0,
  onSave,
  onClear,
  onClose,
}) => {
  const [studentId, setStudentId] = useState(profile.studentId);
  const [name, setName] = useState(profile.name);
  const [className, setClassName] = useState(profile.className);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (open) {
      setStudentId(profile.studentId);
      setName(profile.name);
      setClassName(profile.className);
      setConfirmClear(false);
    }
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isFilled = hasStudentIdentity(profile);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      studentId: studentId.trim(),
      name: name.trim(),
      className: className.trim(),
      updatedAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div className="backdrop profile-backdrop" onClick={onClose}>
      <div
        className="profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="student-profile-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <span id="student-profile-title">👤 學生身分卡</span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            關閉
          </button>
        </div>

        <form className="drawer-body profile-form" onSubmit={handleSubmit}>
          <div className="profile-stats profile-stats-3">
            <div className="profile-stat-chip">
              <span className="profile-stat-num">{draftCount}</span>
              <span className="profile-stat-lbl">自動存檔草稿</span>
            </div>
            <div className="profile-stat-chip ok">
              <span className="profile-stat-num">{unlockedCount}</span>
              <span className="profile-stat-lbl">已過關題數</span>
            </div>
            <div className="profile-stat-chip ac">
              <span className="profile-stat-num">{totalAttempts}</span>
              <span className="profile-stat-lbl">累計測試次數</span>
            </div>
          </div>

          <label className="profile-field">
            <span>學號（選填）</span>
            <input
              type="text"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              placeholder="例：1130101"
              maxLength={32}
              autoComplete="off"
            />
          </label>

          <label className="profile-field">
            <span>姓名（選填）</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例：王小明"
              maxLength={32}
              autoComplete="off"
            />
          </label>

          <label className="profile-field">
            <span>班級／組別（選填）</span>
            <input
              type="text"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="例：電機二甲 / 第 2 組"
              maxLength={40}
              autoComplete="off"
            />
          </label>

          <div className="profile-note">
            <strong>本機優先隱私說明：</strong>
            身分與每題 LD/ST 草稿僅保存在此瀏覽器（Local-First），不會上傳至外部伺服器。匯出 <code>.plcedu.json</code> 練習紀錄時會自動附上上述資訊，方便繳交給老師彙整。
          </div>

          <div className="profile-actions">
            {isFilled && !confirmClear && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => setConfirmClear(true)}
              >
                清除身分
              </button>
            )}
            {isFilled && confirmClear && (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  onClear();
                  setStudentId(EMPTY_STUDENT_PROFILE.studentId);
                  setName(EMPTY_STUDENT_PROFILE.name);
                  setClassName(EMPTY_STUDENT_PROFILE.className);
                  setConfirmClear(false);
                }}
              >
                確認清除？
              </button>
            )}
            <div style={{ flex: 1 }} />
            <button type="button" className="btn" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn btn-primary">
              儲存身分
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default StudentProfileModal;
