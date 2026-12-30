import React, { useEffect, useRef, useState } from 'react';
import { MoreIcon } from './Icons';
import { tr } from '../i18n';

export interface MenuItem {
  label: string;
  hint?: string;
  onSelect?: () => void;
  /** 給了就會開啟選檔視窗，選好後把檔案交回來 */
  onFile?: (file: File) => void;
  accept?: string;
  disabled?: boolean;
  /** 這一項不是用介面的語言寫的（切換語言的那一項） */
  lang?: string;
}

interface Props {
  /** 每一組之間以分隔線隔開 */
  groups: MenuItem[][];
  label?: string;
}

export const MoreMenu: React.FC<Props> = ({ groups, label = tr('更多功能') }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const onFileRef = useRef<((file: File) => void) | undefined>(undefined);

  const items = () => Array.from(rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') || []);

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (e.key === 'Tab') setOpen(false);
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    list[(at + step + list.length) % list.length]?.focus();
  };

  const select = (item: MenuItem) => {
    setOpen(false);
    triggerRef.current?.focus();
    if (item.onFile && fileRef.current) {
      onFileRef.current = item.onFile;
      fileRef.current.accept = item.accept || '';
      fileRef.current.click();
      return;
    }
    item.onSelect?.();
  };

  return (
    <div className="more-menu" ref={rootRef} onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        className="more-trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <MoreIcon />
      </button>
      <input
        ref={fileRef}
        type="file"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFileRef.current?.(file);
          e.target.value = '';
        }}
      />
      {open && (
        <div className="more-panel" role="menu" aria-label={label}>
          {groups
            .filter((g) => g.length > 0)
            .map((group, i) => (
              <div key={i} className="more-group" role="group">
                {group.map((item) => (
                  <button key={item.label} type="button" role="menuitem" lang={item.lang} disabled={item.disabled} onClick={() => select(item)}>
                    <span>{item.label}</span>
                    {item.hint && <small>{item.hint}</small>}
                  </button>
                ))}
              </div>
            ))}
        </div>
      )}
    </div>
  );
};
