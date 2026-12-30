import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { tr } from './i18n';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-700.css';
import './styles.css';
import './styles/home.css';
import './styles/workspace.css';
import './styles/ladder.css';
import './styles/dialog.css';
import './styles/tutor.css';
import './styles/show.css';
import './styles/teacher.css';

// index.html 的說明是中文寫死的；換成目前語言，分享連結與書籤才會是對的文字
document
  .querySelector('meta[name="description"]')
  ?.setAttribute('content', tr('PLC Edu Lab — 零安裝純網頁 IEC 61131-3 ST ⇄ Ladder 雙向轉換、2.5D 閉迴路實景模擬、練習紀錄與教師班級管理平台。'));

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
