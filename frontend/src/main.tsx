import { detectLang, useLang } from './i18n';

// 先決定語言、載入英文字典，再載入整個程式：模組最上層的文字只會算一次。
useLang(detectLang())
  .catch(() => undefined)
  .then(() => import('./boot'));
