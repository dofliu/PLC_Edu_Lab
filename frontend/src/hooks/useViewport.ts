import { useEffect, useState } from 'react';

/** 依序比對媒體查詢，回傳第一個符合的值（都不符合就用 fallback） */
export function useBreakpoint<T>(steps: readonly (readonly [query: string, value: T])[], fallback: T): T {
  const read = () => steps.find(([q]) => window.matchMedia(q).matches)?.[1] ?? fallback;
  const [value, setValue] = useState<T>(read);
  useEffect(() => {
    const queries = steps.map(([q]) => window.matchMedia(q));
    const onChange = () => setValue(read());
    queries.forEach((q) => q.addEventListener('change', onChange));
    onChange();
    return () => queries.forEach((q) => q.removeEventListener('change', onChange));
  }, [steps, fallback]);
  return value;
}

/** 手機一次看一件事；中寬度兩欄；寬螢幕三欄。斷點與 workspace.css 一致。 */
export type Viewport = 'phone' | 'mid' | 'wide';
const VIEWPORTS = [
  ['(max-width: 719px)', 'phone'],
  ['(max-width: 1179px)', 'mid'],
] as const;

export const useViewport = (): Viewport => useBreakpoint<Viewport>(VIEWPORTS, 'wide');
