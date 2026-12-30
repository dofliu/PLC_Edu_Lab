import React, { useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n';

/** 斷路器的撥桿：往上是開，往下是關；live 表示真的有電（主開關也開著） */
export const Lever: React.FC<{ on: boolean; live?: boolean }> = ({ on, live = on }) => (
  <span className={`tc-lever ${on ? 'on' : ''} ${live ? 'live' : ''}`} aria-hidden="true">
    <i />
  </span>
);

/** 帶撥桿的開關列 */
export const LeverSwitch: React.FC<{ on: boolean; onToggle: () => void; children: React.ReactNode; hint?: string }> = ({
  on,
  onToggle,
  children,
  hint,
}) => (
  <button type="button" role="switch" aria-checked={on} className="tc-switch" onClick={onToggle}>
    <Lever on={on} />
    <span>
      <b>{children}</b>
      {hint && <small>{hint}</small>}
    </span>
  </button>
);

interface ConfirmProps {
  children: React.ReactNode;
  /** 按第一下之後按鈕上的字 */
  confirm: string;
  onConfirm: () => void;
  className?: string;
  label?: string;
}

/** 會刪掉資料的按鈕要按兩下；移開焦點或等幾秒就取消 */
export const ConfirmButton: React.FC<ConfirmProps> = ({ children, confirm, onConfirm, className = 'btn-plain', label }) => {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 5000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      className={`${className} tc-danger ${armed ? 'armed' : ''}`}
      aria-label={label && (armed ? tr('{0}（{1}）', confirm, label) : label)}
      onBlur={() => setArmed(false)}
      onClick={() => {
        setArmed(!armed);
        if (armed) onConfirm();
      }}
    >
      {armed ? confirm : children}
    </button>
  );
};

interface FileProps {
  children: React.ReactNode;
  accept: string;
  multiple?: boolean;
  className?: string;
  onFiles: (files: File[]) => void;
}

export const FileButton: React.FC<FileProps> = ({ children, accept, multiple, className = 'btn-plain', onFiles }) => {
  const ref = useRef<HTMLInputElement | null>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.click()}>
        {children}
      </button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length > 0) onFiles(files);
        }}
      />
    </>
  );
};

interface SegmentsProps<T extends string> {
  label: string;
  value: T;
  options: readonly (readonly [value: T, text: string])[];
  onChange: (value: T) => void;
}

export function Segments<T extends string>({ label, value, options, onChange }: SegmentsProps<T>) {
  return (
    <div className="tc-segments" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function downloadText(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export const dateStamp = () => new Date().toISOString().slice(0, 10).replace(/-/g, '');
