import React from 'react';
import { tr } from '../i18n';

/**
 * 快捷元件的圖示。階梯圖工具列、ST 快捷列和步驟說明裡的按鈕圖示都從這裡來，
 * 學生在說明看到的圖，和工具列上要按的那顆是同一張。
 */
export type PaletteKey =
  | 'NO' | 'NC' | 'P' | 'N' | 'SWAP'
  | 'OR' | 'ORALL'
  | 'COIL' | 'SET' | 'RESET' | 'NCOIL'
  | 'TON' | 'TOF' | 'TP' | 'CTU' | 'CTD'
  | 'EQ' | 'NE' | 'GT' | 'GE' | 'LT' | 'LE'
  | 'RUNG' | 'UP' | 'DOWN' | 'COPY' | 'DEL'
  | 'R_TRIG' | 'F_TRIG';

interface KeyInfo {
  /** 圖示下方的短字；圖已經說清楚的就不寫 */
  cap?: string;
  /** 完整名稱：滑鼠提示、螢幕報讀、步驟說明圖示的替代文字 */
  name: string;
  icon: React.ReactNode;
}

const contact = (inside?: React.ReactNode) => (
  <>
    <path d="M2 10h9M21 10h9M11 3v14M21 3v14" />
    {inside}
  </>
);
const coil = (mark?: string) => (
  <>
    <path d="M2 10h7M23 10h7M12 3q-6 7 0 14M20 3q6 7 0 14" />
    {mark && <text x="16" y="14">{mark}</text>}
  </>
);
const compare = (mark: string) => (
  <>
    <path d="M2 10h5M25 10h5M7 3v14M25 3v14" />
    <text x="16" y="15" className="big">{mark}</text>
  </>
);
/** 淡線是輸入，實線是輸出：三種計時器差在輸出晚開、晚關，還是固定一段 */
const wave = (input: string, output: string) => (
  <>
    <path className="dim" d={input} />
    <path d={output} />
  </>
);

export const PALETTE: Record<PaletteKey, KeyInfo> = {
  NO: { cap: 'NO', name: tr('串聯一個常開接點'), icon: contact() },
  NC: { cap: 'NC', name: tr('串聯一個常閉接點'), icon: contact(<path d="M8 17L24 3" />) },
  P: { cap: '↑', name: tr('串聯一個正緣接點'), icon: contact(<text x="16" y="14">P</text>) },
  N: { cap: '↓', name: tr('串聯一個負緣接點'), icon: contact(<text x="16" y="14">N</text>) },
  SWAP: {
    cap: 'NO⇄NC',
    name: tr('選到的接點：常開和常閉互換'),
    icon: <path d="M7 6h17M20 2l4 4-4 4M25 14H8M12 10l-4 4 4 4" />,
  },
  OR: {
    cap: 'OR',
    name: tr('和選到的接點並聯'),
    icon: <path d="M2 6h10M20 6h10M12 2v8M20 2v8M6 6v9h6M26 6v9h-6M12 11.5v7M20 11.5v7" />,
  },
  ORALL: {
    cap: tr('整條'),
    name: tr('和整條迴路並聯'),
    icon: <path d="M1 6h6M12 6h8M25 6h6M7 2v8M12 2v8M20 2v8M25 2v8M3 6v9h10M29 6v9H19M13 11.5v7M19 11.5v7" />,
  },
  COIL: { cap: 'COIL', name: tr('加一個線圈'), icon: coil() },
  SET: { cap: 'SET', name: tr('加一個置位線圈：通電一次就保持 TRUE'), icon: coil('S') },
  RESET: { cap: 'RESET', name: tr('加一個復位線圈：通電就清成 FALSE'), icon: coil('R') },
  NCOIL: { cap: 'NCOIL', name: tr('加一個反相線圈：沒通電才是 TRUE'), icon: coil('/') },
  TON: { cap: 'TON', name: tr('延時接通計時器：接通一段時間後才輸出'), icon: wave('M2 8h4V2h20v6h4', 'M2 18h12v-6h12v6h4') },
  TOF: { cap: 'TOF', name: tr('延時斷開計時器：斷開一段時間後才停'), icon: wave('M2 8h4V2h10v6h14', 'M2 18h4v-6h20v6h4') },
  TP: { cap: 'TP', name: tr('脈波計時器：一觸發就輸出固定的時間'), icon: wave('M2 8h4V2h20v6h4', 'M2 18h4v-6h9v6h15') },
  CTU: { cap: 'CTU', name: tr('上數計數器：數到設定值就輸出'), icon: <path d="M2 18h7v-5h7V8h7V3h7" /> },
  CTD: { cap: 'CTD', name: tr('下數計數器：數到 0 就輸出'), icon: <path d="M2 3h7v5h7v5h7v5h7" /> },
  EQ: { name: tr('串聯一個比較：等於'), icon: compare('=') },
  NE: { name: tr('串聯一個比較：不等於'), icon: compare('≠') },
  GT: { name: tr('串聯一個比較：大於'), icon: compare('>') },
  GE: { name: tr('串聯一個比較：大於等於'), icon: compare('≥') },
  LT: { name: tr('串聯一個比較：小於'), icon: compare('<') },
  LE: { name: tr('串聯一個比較：小於等於'), icon: compare('≤') },
  RUNG: {
    cap: tr('迴路'),
    name: tr('新增一條迴路'),
    icon: <path d="M3 2v16M29 2v16M3 10h6M23 10h6M16 5v10M11 10h10" />,
  },
  UP: { name: tr('把這條迴路往上移'), icon: <path d="M16 17V4M10 9.5L16 3.5l6 6" /> },
  DOWN: { name: tr('把這條迴路往下移'), icon: <path d="M16 3v13M10 10.5l6 6 6-6" /> },
  COPY: { name: tr('複製這條迴路'), icon: <path d="M12 6h11v12H12zM9 14H7V2h12v2" /> },
  DEL: { name: tr('刪除選到的元件或迴路'), icon: <path d="M8 5h16M13 5V2h6v3M10 5l1 13h10l1-13M14 9v5M18 9v5" /> },
  R_TRIG: { cap: 'R_TRIG', name: tr('正緣：剛變成 TRUE 的那一次掃描'), icon: <path d="M3 17h10V3M10 6.5L13 3l3 3.5M13 3h14" /> },
  F_TRIG: { cap: 'F_TRIG', name: tr('負緣：剛變成 FALSE 的那一次掃描'), icon: <path d="M3 3h12v14M12 13.5l3 3.5 3-3.5M15 17h13" /> },
};

export const isPaletteKey = (k: string): k is PaletteKey => Object.prototype.hasOwnProperty.call(PALETTE, k);

const Glyph: React.FC<{ k: PaletteKey }> = ({ k }) => (
  <svg className="pk-svg" viewBox="0 0 32 20" aria-hidden="true">
    {PALETTE[k].icon}
  </svg>
);

interface PaletteButtonProps {
  k: PaletteKey;
  onPick: () => void;
  disabled?: boolean;
  /** 比圖示名稱更明確的說法，例如「刪除接點 start」 */
  label?: string;
  tone?: 'hot' | 'del';
}

export const PaletteButton: React.FC<PaletteButtonProps> = ({ k, onPick, disabled, label, tone }) => {
  const { cap, name } = PALETTE[k];
  return (
    <button type="button" className={`pk ${tone ?? ''}`} data-key={k} disabled={disabled} aria-label={label ?? name} title={label ?? name} onClick={onPick}>
      <Glyph k={k} />
      {cap && <small>{cap}</small>}
    </button>
  );
};

/** 步驟說明裡的 [[NC]]：畫出工具列上同一顆按鈕 */
export const PaletteChip: React.FC<{ k: PaletteKey }> = ({ k }) => (
  <span className="pk-chip" role="img" aria-label={tr('按鈕「{0}」', PALETTE[k].name)} title={PALETTE[k].name}>
    <Glyph k={k} />
    {PALETTE[k].cap && <small aria-hidden="true">{PALETTE[k].cap}</small>}
  </span>
);
