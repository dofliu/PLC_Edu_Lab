import React from 'react';

type IconProps = { size?: number };

const make = (paths: React.ReactNode, strokeWidth = 2.2) => {
  const Icon: React.FC<IconProps> = ({ size = 20 }) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths}
    </svg>
  );
  return Icon;
};

export const BackIcon = make(<path d="M15 5l-7 7 7 7" />, 2.6);
export const ArrowIcon = make(<path d="M4 12h15M13 6l6 6-6 6" />, 3);
export const CloseIcon = make(<path d="M6 6l12 12M18 6L6 18" />, 2.6);
export const MoreIcon = make(
  <>
    <circle cx="5" cy="12" r="1.4" fill="currentColor" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" />
    <circle cx="19" cy="12" r="1.4" fill="currentColor" />
  </>
);
export const PersonIcon = make(
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.2-4 4.2-6 8-6s6.8 2 8 6" />
  </>
);
export const SearchIcon = make(
  <>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M15.5 15.5L21 21" />
  </>,
  2.4
);
export const TutorIcon = make(
  <>
    <path d="M4 5h16v11h-9l-5 4v-4H4z" />
    <path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01" />
  </>
);
export const UndoIcon = make(<path d="M9 7L4 12l5 5M4 12h10a5 5 0 0 1 5 5v1" />);
export const RedoIcon = make(<path d="M15 7l5 5-5 5M20 12H10a5 5 0 0 0-5 5v1" />);
export const FoldIcon = make(<path d="M6 15l6-6 6 6" />, 2.6);
export const UnfoldIcon = make(<path d="M6 9l6 6 6-6" />, 2.6);
export const CheckIcon = make(<path d="M5 12.5l4.5 4.5L19 7.5" />, 3);
export const LockIcon = make(
  <>
    <rect x="5" y="11" width="14" height="9" rx="1.5" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </>
);
export const WarnIcon = make(<path d="M12 4L2.5 20h19zM12 10v4M12 17h.01" />);

/** 品牌標記：一個通電的常開接點 */
export const BrandMark: React.FC<IconProps> = ({ size = 34 }) => (
  <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true">
    <rect width="34" height="34" rx="6" fill="#14191D" />
    <path d="M6 17h7M21 17h7" stroke="#2BD98F" strokeWidth="3" />
    <path d="M13.5 9v16M20.5 9v16" stroke="#FFFFFF" strokeWidth="3" />
  </svg>
);
