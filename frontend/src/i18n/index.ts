// 中英文雙語。語言在頁面載入時決定，之後不會變：切換語言會重新載入頁面。
// 原始碼裡寫中文，英文放在 en.json，用中文原文當鍵。tr('第 {0} 步', n)。
// 沒有翻譯的句子會顯示中文，並由 __tests__/i18n.test.ts 擋下來。

export type Lang = 'zh' | 'en';

const STORE_KEY = 'plcedu.lang';

let lang: Lang = 'zh';
let dict: Record<string, string> = {};
let source = 0; // > 0 時一律回傳中文原文，見 inSource

const fill = (text: string, args: readonly unknown[]) =>
  args.length ? text.replace(/\{(\d+)\}/g, (hit, i) => (Number(i) < args.length ? String(args[Number(i)]) : hit)) : text;

export function tr(zh: string, ...args: unknown[]): string {
  return fill(lang === 'zh' || source > 0 ? zh : (dict[zh] ?? zh), args);
}

/** 目前的語言。 */
export const currentLang = (): Lang => lang;
export const isEnglish = (): boolean => lang === 'en';

/** 用中文原文執行一段程式。過關劇本用機台狀態的中文原文判斷進度，兩種語言走同一條路。 */
export function inSource<T>(fn: () => T): T {
  source += 1;
  try {
    return fn();
  } finally {
    source -= 1;
  }
}

const asLang = (v: string | null): Lang | null => (v === 'zh' || v === 'en' ? v : null);

/** 沒選過語言的人：連結有指定就照連結（老師的課堂連結會帶），否則瀏覽器是中文就用中文，其他用英文。 */
export function detectLang(): Lang {
  if (typeof window === 'undefined') return 'zh';
  try {
    const kept = asLang(window.localStorage.getItem(STORE_KEY));
    if (kept) return kept;
    const linked = asLang(new URLSearchParams(window.location.search).get('lang'));
    if (linked) {
      window.localStorage.setItem(STORE_KEY, linked); // 之後網址被整理掉也不會變回去
      return linked;
    }
  } catch {
    /* 讀不到就看瀏覽器 */
  }
  const prefers = typeof navigator === 'undefined' ? ['zh'] : navigator.languages?.length ? navigator.languages : [navigator.language || 'zh'];
  return prefers.some((code) => /^zh\b/i.test(code)) ? 'zh' : 'en';
}

/** 兩個句子接在一起時中間要放的東西：中文不用，英文要一個空格。 */
export const gap = (): string => (lang === 'en' ? ' ' : '');

let back: Map<string, string> | null = null;
/** 英文字典翻出來的句子，找回它的中文原文；不是字典裡的句子就原樣回傳。 */
export function sourceOf(text: string): string {
  if (lang !== 'en') return text;
  back ??= new Map(Object.entries(dict).map(([zh, en]) => [en, zh]));
  return back.get(text) ?? text;
}

/** 設定語言並載入字典。要在其他模組載入之前完成，因為模組最上層的文字只會算一次。 */
export async function useLang(next: Lang): Promise<void> {
  if (next === 'en' && !Object.keys(dict).length) dict = (await import('./en.json')).default as Record<string, string>;
  lang = next;
  if (typeof document !== 'undefined') document.documentElement.lang = next === 'en' ? 'en' : 'zh-Hant';
}

/** 使用者切換語言：記下來，重新載入頁面。 */
export function switchLang(next: Lang): void {
  try {
    window.localStorage.setItem(STORE_KEY, next);
  } catch {
    /* 無痕模式存不進去：改用網址帶著 */
    const url = new URL(window.location.href);
    url.searchParams.set('lang', next);
    window.location.replace(url.href);
    return;
  }
  window.location.reload();
}

/** 切換語言的按鈕：用對方的語言寫，看不懂現在這個語言的人才找得到。 */
export const otherLang = (): { lang: Lang; label: string; hint: string } =>
  lang === 'en' ? { lang: 'zh', label: '中文', hint: '切換成繁體中文' } : { lang: 'en', label: 'English', hint: 'Switch to English' };

/** 題庫資料的路徑：英文版放在 exercises/en/。 */
export const exercisePath = (file: string): string => `./exercises/${lang === 'en' ? 'en/' : ''}${file}`;
