import { atom } from 'jotai';


import { atomStore } from '@/utils/atomStore';

import { lightColors, type ColorScheme, type Colors } from './tokens/colors';

import type { ImageSourcePropType } from 'react-native';

/**
 * MeFly 主题 → MusicFree 设计系统的桥
 *
 * MusicFree 的一堆二级页（下载管理、最近播放、本地音乐、歌单详情等）都在
 * MeFly 的 ThemeContext 之外，但它们统一从 @/design 读颜色。
 * 这里把 MeFly 调色板映射成 MusicFree 的语义 Colors，写入全局 atom，
 * 这些页面无需逐个改写即可跟随当前 MeFly 主题。
 */
export type EsenleiBridge = {
    readonly scheme: ColorScheme;
    readonly colors: Colors;
    readonly backgroundAsset: ImageSourcePropType | null;
    readonly backgroundColors: readonly [string, string, ...string[]] | null;
    readonly backgroundStart: { x: number; y: number } | null;
    readonly backgroundEnd: { x: number; y: number } | null;
};

export type BridgePalette = {
    mode: 'light' | 'dark';
    themeId?: string;
    bg: string;
    bgColors: readonly [string, string, ...string[]];
    bgStart: { x: number; y: number };
    bgEnd: { x: number; y: number };
    bgAsset?: ImageSourcePropType;
    isNewTheme: boolean;
    card: string;
    cardBorder?: string;
    surface2: string;
    sheetBg?: string;
    ink: string;
    ink2: string;
    muted: string;
    line: string;
    accent: string;
    accentOn?: string;
    accentSoft: string;
    accentInk: string;
    danger: string;
    blue: string;
    green: string;
    orange: string;
    orangeSoft: string;
    scrim: string;
};

const BRIDGE_COVER = {
    coverText: lightColors.coverText,
    coverTextSecondary: lightColors.coverTextSecondary,
    coverBorder: lightColors.coverBorder,
    coverVeil: lightColors.coverVeil,
    coverScrim: lightColors.coverScrim,
    coverAccent: '#F1B07A',
    coverAccentStrong: '#D97745',
    onCoverAccentStrong: '#FFFFFF',
} as const;

export function buildEsenleiBridge(p: BridgePalette): EsenleiBridge {
    const dark = p.mode === 'dark';
    const accentOn = p.accentOn ?? (dark ? '#14181E' : '#FFFFFF');
    const surface = p.card;
    const surfaceVariant = p.surface2;
    const overlaySurface = p.sheetBg ?? p.card;
    const colors: Colors = {
        background: p.bg,
        surface,
        surfaceVariant,
        overlaySurface,
        text: p.ink,
        textSecondary: p.ink2,
        textDisabled: p.muted,
        primary: p.accent,
        onPrimary: accentOn,
        primarySoft: p.accentSoft,
        onPrimarySoft: p.accentInk,
        danger: p.danger,
        onDanger: '#FFFFFF',
        success: p.green,
        onSuccess: '#FFFFFF',
        warning: p.orange,
        onWarning: '#17120C',
        warningSoft: p.orangeSoft,
        info: p.blue,
        onInfo: '#FFFFFF',
        border: p.cardBorder ?? p.line,
        mask: p.scrim,
        shadow: '#000000',
        ripple: dark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)',
        knob: '#FFFFFF',
        ...BRIDGE_COVER,
    };
    return {
        scheme: p.mode,
        colors,
        // 有壁纸的主题直接铺 MeFly 同一张背景图；纯色主题用 bgColors 渐变兜底
        backgroundAsset: p.bgAsset ?? null,
        backgroundColors: p.bgAsset ? null : p.bgColors,
        backgroundStart: p.bgAsset ? null : p.bgStart,
        backgroundEnd: p.bgAsset ? null : p.bgEnd,
    };
}

/** null = 未启用 MeFly 桥接，走 MusicFree 自己的主题选择 */
export const esenleiBridgeAtom = atom<EsenleiBridge | null>(null);

export function setEsenleiBridge(next: EsenleiBridge | null): void {
    atomStore.set(esenleiBridgeAtom, next);
}