import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { useBreakpoint } from './useViewport';

const KEY = 'plcedu.fold';
/** 手機鍵盤打開或橫拿時，高度連機台加程式都放不下 */
const SHORT = [['(max-height: 479px)', true]] as const;

/** 手機上把機台收成一行，空間讓給程式。選擇記在這台裝置，下一題照舊。 */
export function useFold(): { folded: boolean; toggle: () => void } {
  const short = useBreakpoint<boolean>(SHORT, false);
  const [kept, setKept] = useState(() => {
    try {
      return window.localStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setKept(!kept);
    try {
      window.localStorage.setItem(KEY, kept ? '0' : '1');
    } catch {
      // 無痕模式不能存，這次照樣收得起來
    }
  };
  return { folded: kept || short, toggle };
}

const FIELD = '.cm-content, textarea, select, input:not([type="checkbox"])';

/**
 * 是不是正在程式區打字。離開輸入後等一下才算打完：
 * 立刻把收起來的東西放回來，底下的按鈕會移位，剛按下去的那一下就落空。
 */
export function useTyping() {
  const [typing, setTyping] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return {
    typing,
    onFocus: (e: FocusEvent) => {
      if (!(e.target as Element).matches(FIELD)) return;
      window.clearTimeout(timer.current);
      setTyping(true);
    },
    onBlur: () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setTyping(false), 300);
    },
  };
}
