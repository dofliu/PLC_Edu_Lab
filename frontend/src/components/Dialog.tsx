import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './Icons';
import { tr } from '../i18n';

interface Props {
  title: React.ReactNode;
  /** 標題不是純文字時，給報讀軟體的名稱 */
  label?: string;
  className?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const PAGES = '.home, .ws, .tc';

/**
 * 蓋在整頁上面的視窗：後面的頁面不能操作，按 Esc、點外面或關閉鍵離開，焦點回到原處。
 * 沒有用 <dialog>，因為提示訊息會被瀏覽器的最上層擋住。
 */
export const Dialog: React.FC<Props> = ({ title, label, className = '', onClose, children }) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const page = document.querySelector<HTMLElement>(PAGES);
    const wasInert = page?.inert ?? false;
    if (page) page.inert = true;
    ref.current?.focus({ preventScroll: true });
    return () => {
      if (page) page.inert = wasInert;
      before?.focus({ preventScroll: true });
    };
  }, []);

  return createPortal(
    <div
      className="dlg-back"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
        e.stopPropagation();
        onClose();
      }}
    >
      <div ref={ref} tabIndex={-1} className={`dlg ${className}`} role="dialog" aria-modal="true" aria-label={label ?? String(title)}>
        <header className="dlg-head">
          <h2>{title}</h2>
          <button type="button" className="dlg-close" aria-label={tr('關閉')} onClick={onClose}>
            <CloseIcon size={20} />
          </button>
        </header>
        <div className="dlg-body">{children}</div>
      </div>
    </div>,
    document.body
  );
};
