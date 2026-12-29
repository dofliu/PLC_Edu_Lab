import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error || '未知介面異常'),
    };
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          padding: 20,
          background: 'var(--bg, #0c1118)',
          color: 'var(--fg, #e7edf5)',
          fontFamily: 'var(--font-ui, system-ui, sans-serif)',
        }}
      >
        <div
          style={{
            maxWidth: 460,
            width: '100%',
            background: 'var(--surface, #141b24)',
            border: '1px solid var(--bd, #283344)',
            borderRadius: 14,
            padding: 22,
            boxShadow: '0 14px 36px rgba(0,0,0,0.3)',
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 8 }}>
            ⚠ 介面發生非預期錯誤
          </div>
          <div style={{ fontSize: 13, color: 'var(--fg-muted, #98a6ba)', marginBottom: 12, lineHeight: 1.55 }}>
            別擔心！你的練習草稿、學生身分與過關紀錄皆已自動保存在本機瀏覽器，重新載入即可繼續作答。
          </div>
          <pre
            style={{
              fontSize: 11,
              background: 'var(--surface-2, #1b2430)',
              border: '1px solid var(--bd, #283344)',
              borderRadius: 8,
              padding: 10,
              overflowX: 'auto',
              marginBottom: 14,
            }}
          >
            {this.state.message}
          </pre>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              ↺ 重新載入頁面
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              嘗試繼續
            </button>
          </div>
        </div>
      </div>
    );
  }
}
