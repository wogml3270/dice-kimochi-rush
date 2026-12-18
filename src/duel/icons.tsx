import type { CSSProperties, ReactNode, ReactElement } from 'react';

/**
 * 상점·HUD·전투 버튼에 쓰는 전용 SVG 아이콘.
 * 외부 이미지 없이 선명하게 렌더링되도록 48×48 뷰박스에 굵은 외곽선으로 그린다.
 */

type IconProps = { size?: number; className?: string; style?: CSSProperties };

const OUT = '#1a0f1c';

function Frame({ size = 44, className, style, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className={'du-icon' + (className ? ' ' + className : '')}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-hidden="true"
      focusable="false"
    >
      <g stroke={OUT} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
        {children}
      </g>
    </svg>
  );
}

export function AxeIcon({ size = 40, className, style }: IconProps) {
  return (
    <Frame size={size} className={className} style={style}>
      <path d="M10 41 L32 13" stroke={OUT} strokeWidth="6.5" />
      <path d="M10 41 L32 13" stroke="#9c6a36" strokeWidth="3.4" />
      <path d="M28 8 L44 12 L41 26 L34 31 L30 23 L24 19 Z" fill="#ffd253" />
      <path d="M27 6 L43 10 L45 18 L36 13 Z" fill="#fff3b0" stroke="none" />
      <path d="M31 14 L37 17 L35 25 L30 21 Z" fill="#c9862a" stroke="none" />
      <circle cx="10" cy="41" r="2.6" fill="#ffe08a" />
    </Frame>
  );
}

function Armor1() {
  return (
    <Frame>
      {/* 황금 건틀릿 */}
      <path d="M6 12 L20 8 L24 16 L22 26 L8 28 Z" fill="#ffd253" />
      <path d="M8 14 L20 11 L21 16 L9 19 Z" fill="#fff2ad" stroke="none" />
      <path d="M8 24 L22 22 L22 31 L8 33 Z" fill="#c9862a" />
      <circle cx="14" cy="27" r="2" fill="#7a3f8f" strokeWidth="1.6" />
      {/* 황금 각반 */}
      <path d="M28 16 L40 16 L42 34 L46 40 L28 40 L28 30 L26 24 Z" fill="#ffd253" />
      <path d="M30 18 L38 18 L39 32 L30 32 Z" fill="#ffe27a" stroke="none" />
      <path d="M28 36 L46 36 L46 42 L28 42 Z" fill="#c9862a" />
    </Frame>
  );
}

function Armor2() {
  return (
    <Frame>
      {/* 각진 흉갑 */}
      <path d="M10 8 L20 13 L28 13 L38 8 L42 18 L36 22 L36 38 L24 44 L12 38 L12 22 L6 18 Z" fill="#ffd253" />
      <path d="M12 18 L24 24 L36 18 L34 30 L24 36 L14 30 Z" fill="#fff0a0" stroke="none" />
      <path d="M24 13 L24 44" stroke="#b47422" strokeWidth="2" fill="none" />
      <path d="M10 8 L20 13 L18 22 L8 18 Z" fill="#ffe27a" />
      <path d="M38 8 L28 13 L30 22 L40 18 Z" fill="#ffe27a" />
      <circle cx="24" cy="30" r="3.4" fill="#7a3f8f" strokeWidth="1.8" />
    </Frame>
  );
}

function Armor3() {
  return (
    <Frame>
      {/* 뾰족한 황소뿔 어깨 견갑 + 완전한 황금갑옷 */}
      <path d="M8 22 L2 8 L12 14 L16 20 Z" fill="#ffe27a" />
      <path d="M40 22 L46 8 L36 14 L32 20 Z" fill="#ffe27a" />
      <path d="M14 14 L24 10 L34 14 L38 26 L34 40 L24 44 L14 40 L10 26 Z" fill="#ffd253" />
      <path d="M17 20 L24 24 L31 20 L30 32 L24 36 L18 32 Z" fill="#fff0a0" stroke="none" />
      <path d="M6 18 L16 12 L20 22 L10 28 Z" fill="#ffd253" />
      <path d="M42 18 L32 12 L28 22 L38 28 Z" fill="#ffd253" />
      <path d="M14 30 L34 30" stroke="#7a3f8f" strokeWidth="4" fill="none" />
      <path d="M24 30 L26.2 34.5 L31 35.2 L27.5 38.4 L28.4 43 L24 40.6 L19.6 43 L20.5 38.4 L17 35.2 L21.8 34.5 Z" fill="#ffd253" strokeWidth="1.4" />
    </Frame>
  );
}

function Glass() {
  return (
    <Frame>
      <path d="M24 42 C8 30 4 20 8 13 C12 7 21 8 24 15 C27 8 36 7 40 13 C44 20 40 30 24 42 Z" fill="#ff9ccd" />
      <path d="M24 14 L21 21 L27 25 L22 32 L25 38" stroke="#fff6fb" strokeWidth="2.4" fill="none" />
      <path d="M10 14 C12 11 16 11 18 13" stroke="#fff6fb" strokeWidth="2" fill="none" />
      <path d="M34 13 L31 17 L36 20" stroke="#7d2b55" strokeWidth="1.6" fill="none" />
    </Frame>
  );
}

function NearDeath() {
  return (
    <Frame>
      <path d="M24 42 C9 31 5 21 9 14 C13 8 21 9 24 15 C27 9 35 8 39 14 C43 21 39 31 24 42 Z" fill="#ff5468" />
      <path d="M8 25 L16 25 L19 19 L23 31 L27 22 L30 25 L40 25" stroke="#fff1c9" strokeWidth="2.6" fill="none" />
      <path d="M18 34 L24 41 L30 34" stroke="#7c1a2a" strokeWidth="2" fill="none" />
    </Frame>
  );
}

function Taunt() {
  return (
    <Frame>
      <path d="M8 20 C12 12 20 10 24 10 C28 10 36 12 40 20 C42 26 38 34 24 36 C10 34 6 26 8 20 Z" fill="#ff7ebe" />
      <path d="M8 22 C14 27 34 27 40 22 C38 32 10 32 8 22 Z" fill="#d13f86" />
      <path d="M14 17 L20 16 L20 20 L14 21 Z" fill="#fff6fb" strokeWidth="1.4" />
      <path d="M22 15 L30 16 L31 20 L22 20 Z" fill="#fff6fb" strokeWidth="1.4" />
      <path d="M38 8 L42 4 M40 14 L46 13 M34 6 L36 2" stroke="#ffd253" strokeWidth="2.2" fill="none" />
    </Frame>
  );
}

function Vamp() {
  return (
    <Frame>
      <path d="M24 6 C30 16 38 22 38 30 C38 38 32 42 24 42 C16 42 10 38 10 30 C10 22 18 16 24 6 Z" fill="#ff5468" />
      <path d="M18 26 L21 34 L24 28 L27 34 L30 26" stroke="#fff1c9" strokeWidth="2.4" fill="none" />
      <path d="M18 18 C20 16 22 15 24 15" stroke="#ffc7cd" strokeWidth="2.2" fill="none" />
    </Frame>
  );
}

function Hide() {
  return (
    <Frame>
      <path d="M24 5 L40 11 L38 28 C36 36 30 40 24 43 C18 40 12 36 10 28 L8 11 Z" fill="#5b8ea8" />
      <path d="M24 10 L35 14 L33 27 C32 32 28 36 24 38 Z" fill="#a8d8ee" stroke="none" />
      <path d="M16 20 L32 20 M16 27 L32 27" stroke="#2f5068" strokeWidth="2.2" fill="none" />
    </Frame>
  );
}

function Lung() {
  return (
    <Frame>
      <path d="M23 8 L25 8 L26 22 L22 22 Z" fill="#bfeef2" />
      <path d="M20 22 C14 22 8 26 8 34 C8 40 14 42 20 40 C24 39 24 35 24 30 L24 22 Z" fill="#5fe0e6" />
      <path d="M28 22 C34 22 40 26 40 34 C40 40 34 42 28 40 C24 39 24 35 24 30 L24 22 Z" fill="#5fe0e6" />
      <path d="M15 30 L21 33 M15 35 L20 37 M33 30 L27 33 M33 35 L28 37" stroke="#1e7c88" strokeWidth="2" fill="none" />
    </Frame>
  );
}

function Dice() {
  return (
    <Frame>
      <rect x="8" y="10" width="26" height="26" rx="5" fill="#8c4fb3" transform="rotate(-8 21 23)" />
      <circle cx="15" cy="19" r="2.6" fill="#ffe08a" />
      <circle cx="26" cy="16" r="2.6" fill="#ffe08a" />
      <circle cx="20" cy="27" r="2.6" fill="#ffe08a" />
      <circle cx="30" cy="26" r="2.6" fill="#ffe08a" />
      <path d="M34 30 C34 24 40 22 44 25 C46 30 44 38 38 40 C34 38 32 34 34 30 Z" fill="#ffd253" />
      <path d="M38 27 L38 37 M33 32 L43 32" stroke="#3c7a3a" strokeWidth="3" fill="none" />
    </Frame>
  );
}

function Ghost() {
  return (
    <Frame>
      <path d="M24 6 C34 6 40 14 40 24 L40 40 L34 35 L29 41 L24 36 L19 41 L14 35 L8 40 L8 24 C8 14 14 6 24 6 Z" fill="#6ff0e0" />
      <circle cx="18" cy="20" r="3" fill="#134a50" />
      <circle cx="30" cy="20" r="3" fill="#134a50" />
      <path d="M17 28 C20 31 28 31 31 28" stroke="#134a50" strokeWidth="2.4" fill="none" />
      <path d="M34 10 C38 12 41 16 41 20" stroke="#e6fffb" strokeWidth="2" fill="none" />
    </Frame>
  );
}

function Ingot() {
  return (
    <Frame>
      <path d="M14 28 L34 28 L40 40 L8 40 Z" fill="#ffd253" />
      <path d="M16 16 L32 16 L36 27 L12 27 Z" fill="#ffe27a" />
      <path d="M14 28 L34 28 L33 31 L15 31 Z" fill="#c9862a" stroke="none" />
      <path d="M21 20 L27 20 L28 24 L20 24 Z" fill="#fff6d0" strokeWidth="1.2" />
      <path d="M16 34 L32 34" stroke="#b47422" strokeWidth="2" fill="none" />
      <circle cx="38" cy="12" r="5" fill="#ffd253" />
      <path d="M38 9 L38 15 M35 12 L41 12" stroke="#b47422" strokeWidth="1.8" fill="none" />
    </Frame>
  );
}

function Charm() {
  return (
    <Frame>
      <path d="M24 42 C10 32 6 22 10 15 C14 9 21 10 24 16 C27 10 34 9 38 15 C42 22 38 32 24 42 Z" fill="#ff7ebe" />
      <path d="M10 14 L38 34" stroke="#7d2b55" strokeWidth="2.6" fill="none" />
      <path d="M38 34 L33 33 M38 34 L37 29" stroke="#7d2b55" strokeWidth="2.4" fill="none" />
      <path d="M39 15 L42 10 M43 19 L46 17" stroke="#ffd253" strokeWidth="2.4" fill="none" />
      <path d="M17 18 C19 16 21 16 23 18" stroke="#fff6fb" strokeWidth="2" fill="none" />
    </Frame>
  );
}

function Cuffs() {
  return (
    <Frame>
      <path d="M6 18 L18 18 L18 30 L6 30 Z" fill="#8fb3c9" />
      <path d="M30 18 L42 18 L42 30 L30 30 Z" fill="#8fb3c9" />
      <ellipse cx="12" cy="24" rx="6" ry="5" fill="#d7e8f2" />
      <ellipse cx="36" cy="24" rx="6" ry="5" fill="#d7e8f2" />
      <path d="M18 24 C21 20 27 28 30 24" stroke="#5b7a90" strokeWidth="3.4" fill="none" />
      <circle cx="24" cy="24" r="3" fill="#5fe0e6" />
      <path d="M8 36 L40 36" stroke="#ffd253" strokeWidth="2.6" fill="none" />
    </Frame>
  );
}

function Chip() {
  return (
    <Frame>
      <circle cx="24" cy="24" r="18" fill="#1f9c94" />
      <circle cx="24" cy="24" r="13" fill="#6ff0e0" strokeDasharray="2.5 4" strokeWidth="2.6" />
      <path d="M24 15 L32 22 L29 32 L19 32 L16 22 Z" fill="#2aa86c" />
      <path d="M24 18 L24 30 M19 23 L29 23 M20 28 L28 28" stroke="#c8ffe0" strokeWidth="1.8" fill="none" />
      <path d="M34 8 L38 4 M40 14 L46 12" stroke="#ffd253" strokeWidth="2.2" fill="none" />
    </Frame>
  );
}

function Champagne() {
  return (
    <Frame>
      <path d="M18 18 L30 18 L32 42 L16 42 Z" fill="#2c6a4a" />
      <path d="M20 18 L28 18 L29 26 L19 26 Z" fill="#ffd253" />
      <path d="M22 30 L26 30 L27 40 L21 40 Z" fill="#e8c98a" strokeWidth="1.2" />
      <path d="M22 18 L22 8 L26 8 L26 18 Z" fill="#ffd253" />
      <path d="M24 8 C22 4 26 2 30 3" stroke="#ffd253" strokeWidth="2.4" fill="none" />
      <circle cx="37" cy="10" r="2.2" fill="#fff3b0" />
      <circle cx="10" cy="12" r="2" fill="#fff3b0" />
      <circle cx="38" cy="20" r="1.8" fill="#fff3b0" />
    </Frame>
  );
}

/** 황금 견갑 (어깨) */
function Pauldron() {
  return (
    <Frame>
      <path d="M6 30 C6 18 14 10 24 10 C34 10 42 18 42 30 L36 34 C34 26 30 22 24 22 C18 22 14 26 12 34 Z" fill="#ffd253" />
      <path d="M8 14 C4 10 2 6 4 2 C10 4 14 8 16 12 Z" fill="#ffe27a" />
      <path d="M40 14 C44 10 46 6 44 2 C38 4 34 8 32 12 Z" fill="#ffe27a" />
      <path d="M24 12 L24 30 M16 20 L32 20" stroke="#b47422" strokeWidth="2" fill="none" />
      <circle cx="24" cy="26" r="3" fill="#7a3f8f" strokeWidth="1.4" />
    </Frame>
  );
}

/** 황금 흉갑 (몸통) */
function Cuirass() {
  return (
    <Frame>
      <path d="M10 8 L20 12 L28 12 L38 8 L42 20 L36 24 L36 38 L24 44 L12 38 L12 24 L6 20 Z" fill="#ffd253" />
      <path d="M13 19 L24 25 L35 19 L33 31 L24 36 L15 31 Z" fill="#fff0a0" stroke="none" />
      <path d="M24 12 L24 44" stroke="#b47422" strokeWidth="2" fill="none" />
      <circle cx="24" cy="30" r="3.2" fill="#7a3f8f" strokeWidth="1.6" />
    </Frame>
  );
}

/** 황금 건틀릿 (팔) */
function Gauntlet() {
  return (
    <Frame>
      <path d="M10 44 L8 26 L12 12 L18 10 L20 18 L22 8 L28 8 L30 18 L32 10 L38 12 L38 26 L36 44 Z" fill="#ffd253" />
      <path d="M14 26 L34 26 L33 40 L15 40 Z" fill="#ffe27a" stroke="none" />
      <path d="M10 30 L38 30" stroke="#b47422" strokeWidth="2.4" fill="none" />
      <circle cx="24" cy="35" r="2.6" fill="#7a3f8f" strokeWidth="1.4" />
    </Frame>
  );
}

/** 황금 각반 (다리) */
function Greaves() {
  return (
    <Frame>
      <path d="M14 6 L34 6 L36 22 L34 34 L40 42 L40 44 L14 44 L14 34 L12 22 Z" fill="#ffd253" />
      <path d="M18 10 L26 10 L26 32 L18 32 Z" fill="#ffe27a" stroke="none" />
      <path d="M14 22 L36 22 M14 34 L36 34" stroke="#b47422" strokeWidth="2" fill="none" />
      <circle cx="30" cy="14" r="2.6" fill="#7a3f8f" strokeWidth="1.4" />
      <path d="M14 40 L40 40" stroke="#c9862a" strokeWidth="3" fill="none" />
    </Frame>
  );
}

/** 맨손 주먹 — 맨몸 필살기 아이언 피스트 */
export function FistIcon({ size = 40, className, style }: IconProps) {
  return (
    <Frame size={size} className={className} style={style}>
      <path d="M10 22 C10 16 14 12 18 12 L34 12 C39 12 42 16 42 21 L42 28 C42 36 36 42 27 42 L18 42 C13 42 10 38 10 32 Z" fill="#e8b48a" />
      <path d="M14 18 L18 14 M21 17 L25 12 M29 17 L33 13" stroke="#8a5a34" strokeWidth="2.2" fill="none" />
      <path d="M10 28 C6 28 4 30 4 33 C4 37 8 38 12 37" fill="#e8b48a" />
      <path d="M5 10 L9 6 M44 8 L40 4" stroke="#ffd253" strokeWidth="2.4" fill="none" />
    </Frame>
  );
}

const ICONS: Record<string, (props: IconProps) => ReactElement> = {
  pauldron: Pauldron,
  cuirass: Cuirass,
  gauntlet: Gauntlet,
  greaves: Greaves,
  fist: FistIcon,
  armor1: Armor1,
  armor2: Armor2,
  armor3: Armor3,
  glass: Glass,
  neardeath: NearDeath,
  taunt: Taunt,
  axe: AxeIcon,
  vamp: Vamp,
  hide: Hide,
  lung: Lung,
  dice: Dice,
  ghost: Ghost,
  ingot: Ingot,
  charm: Charm,
  cuffs: Cuffs,
  chip: Chip,
  champagne: Champagne,
};

export function ItemIcon({ id, size = 44, className, style }: IconProps & { id: string }) {
  const Cmp = ICONS[id] ?? Dice;
  return <Cmp size={size} className={className} style={style} />;
}
