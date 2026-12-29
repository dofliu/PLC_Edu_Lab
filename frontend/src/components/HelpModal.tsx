import React from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  onOpenExercises: () => void;
  onOpenAdmin: () => void;
  onOpenProfile: () => void;
}

export const HelpModal: React.FC<Props> = ({
  open,
  onClose,
  onOpenExercises,
  onOpenAdmin,
  onOpenProfile,
}) => {
  if (!open) return null;

  return (
    <div className="backdrop" onClick={onClose}>
      <div
        className="modal-card help-modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="PLC Edu Lab 使用指南與快捷鍵"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <span>❓ PLC Edu Lab 快速上手與快捷鍵</span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            關閉
          </button>
        </div>

        <div className="drawer-body">
          <div className="help-hero">
            <div className="help-hero-title">IEC 61131-3 ST ⇄ Ladder 零安裝教學實驗室</div>
            <div className="help-hero-sub">
              45 道分級實作題庫（含生活應用與工配案例）、14 座 2.5D 閉迴路過關動畫舞台、本機自動存檔與教師班級成績管理，全純網頁離線可用。
            </div>
            <div className="help-hero-actions">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  onClose();
                  onOpenExercises();
                }}
              >
                📚 瀏覽 45 道題庫
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onOpenProfile();
                }}
              >
                👤 設定學生身分
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
              >
                ⚙ 教師管理介面
              </button>
            </div>
          </div>

          <div className="help-grid">
            <div className="step-card">
              <div className="step-title">🎓 學生練習流程</div>
              <ol className="help-list">
                <li>點頂欄題目開啟題庫，先填「學生身分」方便自動記名與存檔。</li>
                <li>用 <strong>Ladder 階梯圖</strong>（含快速模板、復原／重做）或切換 <strong>ST 程式碼</strong>作答，即時看到雙向轉換與能流高亮。</li>
                <li>按下 <strong>▶ 執行即時測試</strong> 通過後，解鎖你的程式驅動的 <strong>2.5D 閉迴路過關動畫</strong>！</li>
                <li>完成後在題庫「學習進度總覽」匯出 <code>.plcedu-portfolio.json</code> 或 CSV 繳交。</li>
              </ol>
            </div>

            <div className="step-card">
              <div className="step-title">👩‍🏫 教師課堂與成績管理</div>
              <ol className="help-list">
                <li>開啟右上角 <strong>⚙ 管理</strong>，設定課堂名稱、作業截止日與開放關卡（可存成多組課堂範本）。</li>
                <li>按「<strong>🔗 複製課堂開放連結</strong>」發送 <code>?cfg=</code> 網址，學生開啟即自動套用關卡與測驗限制。</li>
                <li>在「<strong>班級名單</strong>」匯入 CSV，在「<strong>學生紀錄</strong>」拖放學生繳交檔，自動比對未繳名單並匯出 Excel 成績總表。</li>
              </ol>
            </div>
          </div>

          <div className="step-card">
            <div className="step-title">⌨ 鍵盤快捷鍵（桌面版）</div>
            <div className="shortcut-grid">
              <div className="shortcut-item">
                <kbd>Ctrl / ⌘</kbd> + <kbd>Enter</kbd>
                <span>執行即時測試</span>
              </div>
              <div className="shortcut-item">
                <kbd>Ctrl / ⌘</kbd> + <kbd>Z</kbd>
                <span>Ladder 復原上一步</span>
              </div>
              <div className="shortcut-item">
                <kbd>Ctrl / ⌘</kbd> + <kbd>Y</kbd>
                <span>Ladder 重做下一步</span>
              </div>
              <div className="shortcut-item">
                <kbd>Ctrl / ⌘</kbd> + <kbd>S</kbd>
                <span>快速下載 IEC <code>.st</code> 檔</span>
              </div>
              <div className="shortcut-item">
                <kbd>Esc</kbd>
                <span>關閉目前開啟的面板／視窗</span>
              </div>
            </div>
          </div>

          <div className="step-card" style={{ marginBottom: 0 }}>
            <div className="step-title">📱 手機加入主畫面（PWA 離線快取）</div>
            <div style={{ fontSize: 12, color: 'var(--fg-muted)', lineHeight: 1.6 }}>
              支援 PWA 應用程式模式：在 Android Chrome 點右上角「<strong>加到主畫面 / 安裝應用程式</strong>」，或在 iOS Safari 點「<strong>分享 → 加入主畫面</strong>」，即可全螢幕啟動並快取題庫資源。
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HelpModal;
