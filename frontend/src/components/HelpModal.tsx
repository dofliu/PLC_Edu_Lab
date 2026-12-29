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
        aria-label="使用說明"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-head">
          <span>使用說明</span>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            關閉
          </button>
        </div>

        <div className="drawer-body">
          <div className="help-hero">
            <div className="help-hero-title">寫一條階梯，讓機台動起來</div>
            <div className="help-hero-sub">
              45 道練習，用階梯圖或 ST 作答都可以，兩邊會同步。進度自動存在這台裝置的瀏覽器裡；模擬引擎從網路載入，練習時請保持連線。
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
                瀏覽題庫
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onOpenProfile();
                }}
              >
                填寫學生身分
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onOpenAdmin();
                }}
              >
                教師管理
              </button>
            </div>
          </div>

          <div className="help-grid">
            <div className="step-card">
              <div className="step-title">學生練習流程</div>
              <ol className="help-list">
                <li>在題庫首頁選一題。要繳交紀錄的話，先填好學生身分。</li>
                <li>照步驟改程式，按下黃色操作盒上的按鈕，看機台有沒有照你想的動。綠色的線就是通電的路徑。</li>
                <li>輸送帶、水塔、停車場這類題目，感測器由機台自己送出。想測故障或特殊情況，按「改成手動」自己切換。</li>
                <li>按「執行測試」。沒通過會指出第一個卡住的情境；通過後可以看過關動畫。</li>
                <li>回到題庫首頁最下方的「學習紀錄」，匯出歷程檔或 CSV 繳交。</li>
              </ol>
            </div>

            <div className="step-card">
              <div className="step-title">教師課堂流程</div>
              <ol className="help-list">
                <li>從右上角的「⋯」選單打開「教師管理」，設定課堂名稱、截止日與開放的題目。</li>
                <li>複製課堂開放連結（網址帶 <code>?cfg=</code>）給學生，打開就會套用設定。</li>
                <li>在「班級名單」匯入 CSV，在「學生紀錄」拖放學生繳交的檔案，會自動比對誰還沒繳，並匯出成績總表。</li>
              </ol>
            </div>
          </div>

          <div className="step-card">
            <div className="step-title">鍵盤快捷鍵</div>
            <div className="shortcut-grid">
              <div className="shortcut-item">
                <kbd>Ctrl / ⌘</kbd> + <kbd>Enter</kbd>
                <span>執行測試</span>
              </div>
              <div className="shortcut-item">
                <kbd>Ctrl / ⌘</kbd> + <kbd>Z</kbd>
                <span>階梯圖復原</span>
              </div>
              <div className="shortcut-item">
                <kbd>Ctrl / ⌘</kbd> + <kbd>Y</kbd>
                <span>階梯圖重做</span>
              </div>
              <div className="shortcut-item">
                <kbd>Ctrl / ⌘</kbd> + <kbd>S</kbd>
                <span>下載 <code>.st</code> 程式</span>
              </div>
              <div className="shortcut-item">
                <kbd>Esc</kbd>
                <span>關閉目前的視窗</span>
              </div>
            </div>
          </div>

          <div className="step-card" style={{ marginBottom: 0 }}>
            <div className="step-title">加到手機主畫面</div>
            <div style={{ fontSize: 12, color: 'var(--fg-muted)', lineHeight: 1.6 }}>
              Android Chrome：右上角選單 →「加到主畫面」或「安裝應用程式」。iPhone Safari：「分享」→「加入主畫面」。之後就能像 App 一樣全螢幕開啟。
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default HelpModal;
