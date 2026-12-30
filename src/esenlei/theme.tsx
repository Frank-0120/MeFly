import { LinearGradient } from 'expo-linear-gradient';
import {
    createContext,
    createElement,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
    type ReactNode,
} from 'react';
import {
    Image,
    Platform,
    StyleSheet,
    useColorScheme,
    View,
    type ImageSourcePropType,
    type ViewStyle,
} from 'react-native';

import { buildEsenleiBridge, setEsenleiBridge, setThemeRuntime } from '@/design';
import NativeSystem from '@/infra/systemGates';

import { IMG } from './assets';
import { getSetting, setSetting } from './db';

export type ThemeMode = 'light' | 'dark' | 'system';

/** 3.6.1：14 套主题 id（唯一真源） */
export type ThemeId =
    | 'minimal' | 'light' | 'dark' | 'system'
    | 'glass' | 'frosted' | 'lightglass'
    | 'neu' | 'fog' | 'darkneu'
    | 'neon' | 'dusk' | 'sky'
    | 'grayglass';

export type ResolvedThemeId = Exclude<ThemeId, 'system'>;
export type ThemeSection = 'base' | 'glass' | 'neu' | 'neon' | 'other';
/** 兼容旧屏幕的视觉家族：default=基础浅/深，minimal/glass/neu/neon=老版 + 新版的材质家族 */
export type ThemeSkin = 'default' | 'minimal' | 'glass' | 'neu' | 'neon';

export type ThemeDef = {
    id: ThemeId;
    section: ThemeSection;
    order: number;
    name: string;
    en: string;
    desc: string;
    legacy?: boolean;
    isNewTheme: boolean;
    onboarding?: boolean;
    mode: 'light' | 'dark' | 'system';
    statusBar: 'light-content' | 'dark-content';
    previewKey?: string;
};

export const THEME_LIST: ThemeDef[] = [
    { id: 'minimal', section: 'base', order: 1, name: '极简留白', en: 'MINIMAL', desc: '大留白 · 单色图标 · 无彩色卡片', isNewTheme: true, onboarding: true, mode: 'light', statusBar: 'dark-content', previewKey: 'previewMinimal' },
    { id: 'light', section: 'base', order: 2, name: '浅色', en: 'LIGHT', desc: '明亮干净的基础浅色', isNewTheme: false, mode: 'light', statusBar: 'dark-content' },
    { id: 'dark', section: 'base', order: 3, name: '深色', en: 'DARK', desc: '沉静耐看的基础深色', isNewTheme: false, mode: 'dark', statusBar: 'light-content' },
    { id: 'system', section: 'base', order: 4, name: '跟随系统', en: 'SYSTEM', desc: '随系统浅色或深色自动切换', isNewTheme: false, mode: 'system', statusBar: 'dark-content' },

    { id: 'glass', section: 'glass', order: 1, name: '玻璃拟态', en: 'GLASS · 老版', desc: '磨砂背景 · 半透明悬浮 · 清透柔和', legacy: true, isNewTheme: true, mode: 'light', statusBar: 'light-content' },
    { id: 'frosted', section: 'glass', order: 2, name: '磨砂玻璃', en: 'FROSTED GLASS · 新版', desc: '深蓝暖光 · 轻盈玻璃 · 清爽通透', isNewTheme: true, onboarding: true, mode: 'dark', statusBar: 'light-content', previewKey: 'previewFrosted' },
    { id: 'lightglass', section: 'glass', order: 3, name: '浅色玻璃', en: 'LIGHT GLASS · 新版', desc: '浅色透底 · 玻璃轻悬浮 · 清透柔和', isNewTheme: true, mode: 'light', statusBar: 'dark-content' },

    { id: 'neu', section: 'neu', order: 1, name: '新拟态', en: 'NEUMORPHISM · 老版', desc: '同色浮雕 · 柔和投影 · 温润质感', legacy: true, isNewTheme: true, mode: 'light', statusBar: 'dark-content' },
    { id: 'fog', section: 'neu', order: 2, name: '雾灰同色', en: 'NEUMORPHISM · 新版', desc: '同色浮雕 · 柔和光影 · 细腻触感', isNewTheme: true, onboarding: true, mode: 'light', statusBar: 'dark-content', previewKey: 'previewFog' },
    { id: 'darkneu', section: 'neu', order: 3, name: '暗岩', en: 'DARK NEUMORPHISM · 新版', desc: '深岩灰同色浮雕 · 柔和光影 · 沉稳克制', isNewTheme: true, mode: 'dark', statusBar: 'light-content' },

    { id: 'neon', section: 'neon', order: 1, name: '霓虹渐变', en: 'NEON · 老版', desc: '淡彩渐变 · 柔光层次 · 明快色彩', legacy: true, isNewTheme: true, mode: 'light', statusBar: 'dark-content' },
    { id: 'dusk', section: 'neon', order: 2, name: '暮霞弥散', en: 'SUNSET DIFFUSION · 新版', desc: '暖粉橙紫弥散 · 柔和渐变 · 明快活力', isNewTheme: true, onboarding: true, mode: 'light', statusBar: 'dark-content', previewKey: 'previewDusk' },
    { id: 'sky', section: 'neon', order: 3, name: '晴空弥散', en: 'SKY DIFFUSION · 新版', desc: '蓝青薄荷弥散 · 柔和渐变 · 清爽明快', isNewTheme: true, mode: 'light', statusBar: 'dark-content' },

    { id: 'grayglass', section: 'other', order: 1, name: '深灰玻璃', en: 'GREY GLASS', desc: '中性灰玻璃 · 轻透层次 · 克制耐看', isNewTheme: true, mode: 'light', statusBar: 'dark-content' },
];

export const THEME_DEFS: Record<ThemeId, ThemeDef> = THEME_LIST.reduce((acc, d) => {
    acc[d.id] = d;
    return acc;
}, {} as Record<ThemeId, ThemeDef>);

export const THEME_SECTIONS: { id: ThemeSection; title: string; ids: ThemeId[] }[] = [
    { id: 'base', title: '基础主题', ids: ['minimal', 'light', 'dark', 'system'] },
    { id: 'glass', title: '玻璃拟态', ids: ['glass', 'frosted', 'lightglass'] },
    { id: 'neu', title: '新拟态', ids: ['neu', 'fog', 'darkneu'] },
    { id: 'neon', title: '霓虹渐变', ids: ['neon', 'dusk', 'sky'] },
    { id: 'other', title: '其他', ids: ['grayglass'] },
];

/** 首次主题选择页固定 4 套（顺序即循环顺序），默认下标 1 = 磨砂玻璃 */
export const ONBOARDING_THEME_IDS = ['minimal', 'frosted', 'fog', 'dusk'] as const;
export type OnboardingThemeId = (typeof ONBOARDING_THEME_IDS)[number];

export type OnboardingMeta = {
    en: string;
    desc: string;
    accent: readonly [string, string];
    preview: ImageSourcePropType;
};

export const ONBOARDING_META: Record<OnboardingThemeId, OnboardingMeta> = {
    minimal: {
        en: 'MINIMAL',
        desc: '干净留白 · 黑白克制 · 内容自己说话',
        accent: ['#ECF1F8', '#B0BED2'],
        preview: IMG.previewMinimal,
    },
    frosted: {
        en: 'GLASS',
        desc: '磨砂玻璃质感 · 背景透光 · 卡片轻悬浮',
        accent: ['#8EC3FF', '#5E8AFF'],
        preview: IMG.previewFrosted,
    },
    fog: {
        en: 'NEUMORPHISM',
        desc: '同色浮雕 · 柔和光影 · 细腻触感',
        accent: ['#CDD3DB', '#9AA4B2'],
        preview: IMG.previewFog,
    },
    dusk: {
        en: 'NEON',
        desc: '柔和渐变 · 明快色彩 · 更有活力',
        accent: ['#F4A586', '#C898E8'],
        preview: IMG.previewDusk,
    },
};

export function isThemeId(v: unknown): v is ThemeId {
    return typeof v === 'string' && Object.prototype.hasOwnProperty.call(THEME_DEFS, v);
}

export type Palette = {
    mode: 'light' | 'dark';
    skin: ThemeSkin;
    isNewTheme: boolean;
    /** 3.6.1 解析后的具体主题 id（system 已解析为 light / dark） */
    themeId?: ResolvedThemeId;
    statusBar?: 'light-content' | 'dark-content';
    bgAsset?: ImageSourcePropType;
    /** 兼容旧屏幕的纯色底色；新主题根视图请用 screenBg（透明，露出主题背景层） */
    bg: string;
    screenBg: string;
    /** 新版统一页面的画布：极简主题也保持浅灰，避免白底白卡看不见 */
    canvas: string;
    /** 主题背景渐变（仅老版三套皮肤使用） */
    bgColors: readonly [string, string, ...string[]];
    bgStart: { x: number; y: number };
    bgEnd: { x: number; y: number };
    card: string;
    cardGradient?: readonly [string, string, ...string[]];
    cardBorder?: string;
    surface2: string;
    surface3: string;
    ink: string;
    ink2: string;
    muted: string;
    faint: string;
    line: string;
    line2: string;
    accent: string;
    accent2: string;
    accentSoft: string;
    accentInk: string;
    /** 主色块上的文字 / 图标颜色（3.6.1） */
    accentOn?: string;
    danger: string;
    dangerSoft: string;
    blue: string;
    blueSoft: string;
    green: string;
    greenSoft: string;
    purple: string;
    purpleSoft: string;
    orange: string;
    orangeSoft: string;
    pink: string;
    pinkSoft: string;
    white: string;
    navBg: string;
    navBorder: string;
    navIcon: string;
    navText: string;
    navActiveBg: string;
    navActiveInk: string;
    navIdleInk: string;
    navActiveText: string;
    navIdleText: string;
    navActiveGradient?: readonly [string, string, ...string[]];
    navActiveBorder?: string;
    scrim: string;
    /** 首页主视觉 / 高光文字 */
    heroInk: string;
    sheetBg?: string;
    chipBg?: string;
    chipActiveBg?: string;
    chipActiveInk?: string;
    inputBg?: string;
    primaryBg?: string;
    primaryInk?: string;
    homeNoteBg?: readonly [string, string, ...string[]];
    homeNoteBorder?: string;
    homeNoteInk?: string;
    homeNoteLine?: string;
    watchBorder?: readonly [string, string];
};

const LIGHT: Palette = {
    mode: 'light',
    skin: 'default',
    isNewTheme: false,
    bg: '#F5F5F2',
    screenBg: '#F5F5F2',
    canvas: '#F5F5F2',
    bgColors: ['#F5F5F2', '#F5F5F2'],
    bgStart: { x: 0, y: 0 },
    bgEnd: { x: 1, y: 1 },
    card: '#FFFFFF',
    surface2: '#EFEFEB',
    surface3: '#E7E7E2',
    ink: '#17181A',
    ink2: '#3E4044',
    muted: '#686A6F',
    faint: '#83858A',
    line: '#E8E8E3',
    line2: '#DADAD4',
    accent: '#F2C14E',
    accent2: '#F7D36F',
    accentSoft: '#FFF3D3',
    accentInk: '#7B5A05',
    danger: '#D9584C',
    dangerSoft: '#FCEDEA',
    blue: '#5B8FD9',
    blueSoft: '#EAF2FC',
    green: '#55A47A',
    greenSoft: '#E8F4EE',
    purple: '#8B78C8',
    purpleSoft: '#F0EDFA',
    orange: '#E38B4F',
    orangeSoft: '#FCEEE3',
    pink: '#D67CA0',
    pinkSoft: '#FBECF2',
    white: '#FFFFFF',
    navBg: '#15171C',
    navBorder: 'rgba(255,255,255,0.14)',
    navIcon: '#AEB3BD',
    navText: '#FFFFFF',
    navActiveBg: 'rgba(255,255,255,0.16)',
    navActiveInk: '#FFFFFF',
    navIdleInk: '#AEB3BD',
    navActiveText: '#FFFFFF',
    navIdleText: '#AEB3BD',
    scrim: 'rgba(15,16,18,0.38)',
    heroInk: '#FFFFFF',
};

const DARK: Palette = {
    mode: 'dark',
    skin: 'default',
    isNewTheme: false,
    bg: '#0E0F12',
    screenBg: '#0E0F12',
    canvas: '#0E0F12',
    bgColors: ['#0E0F12', '#0E0F12'],
    bgStart: { x: 0, y: 0 },
    bgEnd: { x: 1, y: 1 },
    card: '#181A1F',
    surface2: '#20232A',
    surface3: '#292D36',
    ink: '#F4F4F1',
    ink2: '#D2D4D8',
    muted: '#9297A2',
    faint: '#838996',
    line: '#262932',
    line2: '#323640',
    accent: '#EDBE4B',
    accent2: '#F5CE6C',
    accentSoft: '#352E1C',
    accentInk: '#F0C75E',
    danger: '#F07A6E',
    dangerSoft: '#3A2220',
    blue: '#7CA9E8',
    blueSoft: '#1D2938',
    green: '#6FBE93',
    greenSoft: '#1B2E25',
    purple: '#A593E0',
    purpleSoft: '#27233A',
    orange: '#EDA06A',
    orangeSoft: '#36261C',
    pink: '#E39BB9',
    pinkSoft: '#35222B',
    white: '#FFFFFF',
    navBg: '#15171C',
    navBorder: 'rgba(255,255,255,0.14)',
    navIcon: '#AEB3BD',
    navText: '#FFFFFF',
    navActiveBg: 'rgba(255,255,255,0.16)',
    navActiveInk: '#FFFFFF',
    navIdleInk: '#AEB3BD',
    navActiveText: '#FFFFFF',
    navIdleText: '#AEB3BD',
    scrim: 'rgba(0,0,0,0.58)',
    heroInk: '#FFFFFF',
};

const MINIMAL: Palette = {
    ...LIGHT,
    mode: 'light',
    skin: 'minimal',
    themeId: 'minimal',
    isNewTheme: true,
    bg: '#FFFFFF',
    screenBg: 'transparent',
    canvas: '#F4F4F0',
    bgColors: ['#FFFFFF', '#FFFFFF'],
    card: '#FFFFFF',
    surface2: '#F6F6F6',
    surface3: '#EFEFEF',
    ink: '#111111',
    ink2: '#333333',
    muted: '#6B6D72',
    faint: '#83858A',
    line: '#ECECEC',
    line2: '#DDDDDD',
    accent: '#111111',
    accent2: '#333333',
    accentSoft: '#F3F3F3',
    accentInk: '#111111',
    accentOn: '#FFFFFF',
    danger: '#C9483D',
    dangerSoft: '#F7EAE8',
    blue: '#4E4E52',
    blueSoft: '#F1F1F1',
    green: '#3A3A3D',
    greenSoft: '#EFEFEF',
    purple: '#5A5A5E',
    purpleSoft: '#F2F2F2',
    orange: '#6A6A6E',
    orangeSoft: '#F4F4F4',
    pink: '#77777B',
    pinkSoft: '#F5F5F5',
    navBg: '#FFFFFF',
    navBorder: '#EAEAEA',
    navIcon: '#6B6D72',
    navText: '#111111',
    navActiveBg: '#111111',
    navActiveInk: '#FFFFFF',
    navIdleInk: '#6B6D72',
    navActiveText: '#FFFFFF',
    navIdleText: '#6B6D72',
    scrim: 'rgba(0,0,0,0.32)',
    heroInk: '#111111',
    statusBar: 'dark-content',
    sheetBg: '#FFFFFF',
    chipBg: '#F4F4F4',
    chipActiveBg: '#111111',
    chipActiveInk: '#FFFFFF',
    inputBg: '#F6F6F6',
    cardBorder: '#ECECEC',
    primaryBg: '#111111',
    primaryInk: '#FFFFFF',
    homeNoteBg: ['#FFFFFF', '#FFFFFF'],
    homeNoteBorder: '#ECECEC',
    homeNoteInk: '#111111',
    homeNoteLine: '#111111',
};

const GLASS: Palette = {
    ...LIGHT,
    mode: 'light',
    skin: 'glass',
    themeId: 'glass',
    isNewTheme: true,
    bg: '#E6E8F8',
    screenBg: 'transparent',
    canvas: '#EEF0FB',
    bgColors: ['#F6E4F2', '#DDE7FC', '#FFF6EC'],
    bgStart: { x: 0.1, y: 0 },
    bgEnd: { x: 1, y: 1 },
    card: 'rgba(255,255,255,0.64)',
    surface2: 'rgba(255,255,255,0.46)',
    surface3: 'rgba(255,255,255,0.3)',
    ink: '#1B2235',
    ink2: '#343B52',
    muted: '#5F6782',
    faint: '#777D93',
    line: 'rgba(255,255,255,0.52)',
    line2: 'rgba(255,255,255,0.72)',
    accent: '#7D6AC8',
    accent2: '#9A87DA',
    accentSoft: 'rgba(125,106,200,0.14)',
    accentInk: '#4E3E9A',
    accentOn: '#FFFFFF',
    danger: '#D9584C',
    dangerSoft: 'rgba(217,88,76,0.12)',
    blue: '#5478B0',
    blueSoft: 'rgba(84,120,176,0.14)',
    green: '#3D8A73',
    greenSoft: 'rgba(61,138,115,0.14)',
    purple: '#7A68BC',
    purpleSoft: 'rgba(122,104,188,0.14)',
    orange: '#B96A3C',
    orangeSoft: 'rgba(185,106,60,0.13)',
    pink: '#C56B98',
    pinkSoft: 'rgba(197,107,152,0.14)',
    navBg: 'rgba(58,52,80,0.76)',
    navBorder: 'rgba(255,255,255,0.22)',
    navIcon: '#DCD5EC',
    navText: '#FFFFFF',
    navActiveBg: 'rgba(255,255,255,0.18)',
    navActiveInk: '#FFFFFF',
    navIdleInk: '#DCD5EC',
    navActiveText: '#FFFFFF',
    navIdleText: '#D8D1E8',
    scrim: 'rgba(22,20,38,0.42)',
    heroInk: '#FFFFFF',
    statusBar: 'light-content',
    sheetBg: '#EDEFFB',
};

const NEU: Palette = {
    ...LIGHT,
    mode: 'light',
    skin: 'neu',
    themeId: 'neu',
    isNewTheme: true,
    bg: '#E9EFF7',
    screenBg: 'transparent',
    canvas: '#E9EFF7',
    bgColors: ['#F2F6FB', '#E4ECF6', '#EDF2F9'],
    bgStart: { x: 0.1, y: 0 },
    bgEnd: { x: 1, y: 1 },
    card: '#EDF2F9',
    surface2: '#E2E9F3',
    surface3: '#DAE2EE',
    ink: '#1F2A3C',
    ink2: '#33435B',
    muted: '#5D6B82',
    faint: '#768497',
    line: '#DCE5F0',
    line2: '#D1DCE8',
    accent: '#FF6F61',
    accent2: '#FFB199',
    accentSoft: '#FFE8E3',
    accentInk: '#C14C40',
    accentOn: '#FFFFFF',
    danger: '#D9584C',
    dangerSoft: '#F8E5E2',
    blue: '#4C7A9E',
    blueSoft: '#DCE8F4',
    green: '#3D8B6E',
    greenSoft: '#DDEEE6',
    purple: '#7A6BBE',
    purpleSoft: '#E6E2F6',
    orange: '#C47A4B',
    orangeSoft: '#F7E8DD',
    pink: '#C26B90',
    pinkSoft: '#F5E2EB',
    navBg: '#E8EEF6',
    navBorder: 'rgba(255,255,255,0.85)',
    navIcon: '#71819A',
    navText: '#1F2A3C',
    navActiveBg: '#E8EEF6',
    navActiveInk: '#FF6F61',
    navIdleInk: '#71819A',
    navActiveText: '#FF6F61',
    navIdleText: '#6C7C93',
    scrim: 'rgba(30,42,60,0.36)',
    heroInk: '#1F2A3C',
    statusBar: 'dark-content',
    sheetBg: '#E9EFF7',
};

const NEON: Palette = {
    ...LIGHT,
    mode: 'light',
    skin: 'neon',
    themeId: 'neon',
    isNewTheme: true,
    bg: '#F5F0FF',
    screenBg: 'transparent',
    canvas: '#F5F0FF',
    bgColors: ['#FDF3FF', '#ECF4FF', '#FFF0E7', '#F5EEFF'],
    bgStart: { x: 0, y: 0 },
    bgEnd: { x: 1, y: 1 },
    card: 'rgba(255,255,255,0.9)',
    surface2: 'rgba(244,239,255,0.82)',
    surface3: 'rgba(234,227,255,0.75)',
    ink: '#1C1D2E',
    ink2: '#3B3D58',
    muted: '#626485',
    faint: '#7D7FA3',
    line: 'rgba(255,255,255,0.82)',
    line2: 'rgba(220,214,244,0.8)',
    accent: '#7A5CFA',
    accent2: '#FF7E6B',
    accentSoft: '#EEE8FF',
    accentInk: '#5B3FD6',
    accentOn: '#FFFFFF',
    danger: '#D9584C',
    dangerSoft: '#FCE7EA',
    blue: '#4A6FD4',
    blueSoft: '#E6ECFF',
    green: '#16907A',
    greenSoft: '#DFF6EF',
    purple: '#7A5CFA',
    purpleSoft: '#EEE8FF',
    orange: '#DE7A3A',
    orangeSoft: '#FFEADC',
    pink: '#E4669D',
    pinkSoft: '#FFE5F1',
    navBg: 'rgba(255,255,255,0.86)',
    navBorder: 'rgba(255,255,255,0.92)',
    navIcon: '#77759B',
    navText: '#1C1D2E',
    navActiveBg: '#FF8E9E',
    navActiveInk: '#FFFFFF',
    navIdleInk: '#77759B',
    navActiveText: '#FFFFFF',
    navIdleText: '#6E6C8C',
    navActiveGradient: ['#FF8B9B', '#FFB36B'],
    scrim: 'rgba(28,25,48,0.36)',
    heroInk: '#1C1D2E',
    statusBar: 'dark-content',
    sheetBg: '#FBF8FF',
};

/* ==================== 3.6.1 新增 7 套主题 ==================== */

const FROSTED: Palette = {
    ...DARK,
    mode: 'dark',
    skin: 'glass',
    themeId: 'frosted',
    isNewTheme: true,
    statusBar: 'light-content',
    bgAsset: IMG.bgFrosted,
    bg: '#0B1E38',
    screenBg: 'transparent',
    canvas: '#0B1E38',
    bgColors: ['#0B1E38', '#0B1E38'],
    card: 'rgba(255,255,255,0.075)',
    cardGradient: ['rgba(255,255,255,0.12)', 'rgba(255,255,255,0.035)'],
    cardBorder: 'rgba(255,255,255,0.30)',
    surface2: 'rgba(255,255,255,0.10)',
    surface3: 'rgba(255,255,255,0.16)',
    ink: '#F4F9FC',
    ink2: 'rgba(238,247,253,0.84)',
    muted: 'rgba(234,245,252,0.74)',
    faint: 'rgba(234,245,252,0.58)',
    line: 'rgba(255,255,255,0.16)',
    line2: 'rgba(255,255,255,0.30)',
    accent: '#F5FAFD',
    accent2: '#FFFFFF',
    accentSoft: 'rgba(255,255,255,0.16)',
    accentInk: '#102A43',
    accentOn: '#102A43',
    danger: '#FFB2B2',
    dangerSoft: 'rgba(255,150,150,0.16)',
    blue: '#8EC3FF',
    blueSoft: 'rgba(142,195,255,0.16)',
    green: '#6CD9B9',
    greenSoft: 'rgba(108,217,185,0.16)',
    purple: '#C2B4FF',
    purpleSoft: 'rgba(194,180,255,0.16)',
    orange: '#FFB273',
    orangeSoft: 'rgba(255,178,115,0.16)',
    pink: '#F0A6C8',
    pinkSoft: 'rgba(240,166,200,0.16)',
    navBg: 'rgba(255,255,255,0.09)',
    navBorder: 'rgba(255,255,255,0.32)',
    navIcon: 'rgba(238,247,253,0.78)',
    navText: '#F4F9FC',
    navActiveBg: 'rgba(250,253,255,0.95)',
    navActiveInk: '#102A43',
    navIdleInk: 'rgba(238,247,253,0.78)',
    navActiveText: '#102A43',
    navIdleText: 'rgba(238,247,253,0.78)',
    navActiveBorder: 'rgba(255,255,255,0.90)',
    scrim: 'rgba(2,10,20,0.58)',
    heroInk: '#F7FBFE',
    sheetBg: 'rgba(14,30,52,0.95)',
    chipBg: 'rgba(255,255,255,0.10)',
    chipActiveBg: '#F5FAFD',
    chipActiveInk: '#102A43',
    inputBg: 'rgba(255,255,255,0.10)',
    primaryBg: '#F5FAFD',
    primaryInk: '#102A43',
    homeNoteBg: ['rgba(255,255,255,0.14)', 'rgba(255,255,255,0.04)'],
    homeNoteBorder: 'rgba(255,255,255,0.28)',
    homeNoteInk: '#F4F9FC',
    homeNoteLine: '#F4F9FC',
};

const LIGHTGLASS: Palette = {
    ...LIGHT,
    mode: 'light',
    skin: 'glass',
    themeId: 'lightglass',
    isNewTheme: true,
    statusBar: 'dark-content',
    bgAsset: IMG.bgLightglass,
    bg: '#BFE3EE',
    screenBg: 'transparent',
    canvas: '#BFE3EE',
    bgColors: ['#BFE3EE', '#BFE3EE'],
    card: 'rgba(255,255,255,0.08)',
    cardGradient: ['rgba(255,255,255,0.12)', 'rgba(255,255,255,0.035)'],
    cardBorder: 'rgba(255,255,255,0.50)',
    surface2: 'rgba(255,255,255,0.16)',
    surface3: 'rgba(255,255,255,0.24)',
    ink: '#102A36',
    ink2: 'rgba(16,42,54,0.82)',
    muted: 'rgba(16,42,54,0.74)',
    faint: 'rgba(16,42,54,0.58)',
    line: 'rgba(14,58,72,0.14)',
    line2: 'rgba(255,255,255,0.50)',
    accent: '#0E3A47',
    accent2: '#1B7B8B',
    accentSoft: 'rgba(255,255,255,0.28)',
    accentInk: '#0E3A47',
    accentOn: '#F6FBFD',
    danger: '#B24E4E',
    dangerSoft: 'rgba(178,78,78,0.14)',
    blue: '#2E6E9E',
    blueSoft: 'rgba(255,255,255,0.24)',
    green: '#1F7F6C',
    greenSoft: 'rgba(255,255,255,0.24)',
    purple: '#5B4BB0',
    purpleSoft: 'rgba(255,255,255,0.24)',
    orange: '#BF6A2E',
    orangeSoft: 'rgba(255,255,255,0.24)',
    pink: '#A95A7E',
    pinkSoft: 'rgba(255,255,255,0.24)',
    navBg: 'rgba(255,255,255,0.16)',
    navBorder: 'rgba(255,255,255,0.50)',
    navIcon: 'rgba(9,38,50,0.76)',
    navText: '#102A36',
    navActiveBg: 'rgba(250,253,255,0.90)',
    navActiveInk: '#0E3A47',
    navIdleInk: 'rgba(9,38,50,0.76)',
    navActiveText: '#0E3A47',
    navIdleText: 'rgba(9,38,50,0.76)',
    navActiveBorder: 'rgba(255,255,255,0.96)',
    scrim: 'rgba(6,34,46,0.42)',
    heroInk: '#0C2733',
    sheetBg: 'rgba(240,250,253,0.93)',
    chipBg: 'rgba(255,255,255,0.24)',
    chipActiveBg: '#0E3A47',
    chipActiveInk: '#F6FBFD',
    inputBg: 'rgba(255,255,255,0.20)',
    primaryBg: '#0E3A47',
    primaryInk: '#F6FBFD',
    homeNoteBg: ['rgba(255,255,255,0.36)', 'rgba(255,255,255,0.15)'],
    homeNoteBorder: 'rgba(255,255,255,0.55)',
    homeNoteInk: '#0C2834',
    homeNoteLine: '#1B7B8B',
};

const FOG: Palette = {
    ...LIGHT,
    mode: 'light',
    skin: 'neu',
    themeId: 'fog',
    isNewTheme: true,
    statusBar: 'dark-content',
    bgAsset: IMG.bgFog,
    bg: '#E2E5EA',
    screenBg: 'transparent',
    canvas: '#E2E5EA',
    bgColors: ['#EFF1F5', '#D5D9E0', '#E2E5EA'],
    card: '#E4E8ED',
    cardGradient: ['#E8EBF0', '#DCE0E6'],
    cardBorder: 'rgba(255,255,255,0.52)',
    surface2: '#DCE0E6',
    surface3: '#D5DAE1',
    ink: '#2B3038',
    ink2: '#5E6773',
    muted: '#5F6975',
    faint: '#727C88',
    line: 'rgba(110,120,134,0.16)',
    line2: 'rgba(255,255,255,0.52)',
    accent: '#303843',
    accent2: '#3A424C',
    accentSoft: '#DCE0E6',
    accentInk: '#303843',
    accentOn: '#F4F6F9',
    danger: '#A95454',
    dangerSoft: '#E2D5D7',
    blue: '#3F6F9F',
    blueSoft: '#D5DFE8',
    green: '#2C806C',
    greenSoft: '#D5E5E1',
    purple: '#6658A8',
    purpleSoft: '#DDDAE8',
    orange: '#B86D39',
    orangeSoft: '#E9DDD5',
    pink: '#A85A80',
    pinkSoft: '#E5D7DF',
    navBg: '#E4E8ED',
    navBorder: 'rgba(255,255,255,0.52)',
    navIcon: '#77808C',
    navText: '#2B3038',
    navActiveBg: '#DCE0E6',
    navActiveInk: '#262C34',
    navIdleInk: '#5F6975',
    navActiveText: '#262C34',
    navIdleText: '#77808C',
    scrim: 'rgba(44,52,64,0.38)',
    heroInk: '#2B3038',
    sheetBg: '#E4E8ED',
    chipBg: '#E4E8ED',
    chipActiveBg: '#D8DDE4',
    chipActiveInk: '#262C34',
    inputBg: '#DCE0E6',
    primaryBg: '#303843',
    primaryInk: '#F4F6F9',
    homeNoteBg: ['#E8EBF0', '#DCE0E6'],
    homeNoteInk: '#2B3038',
    homeNoteLine: '#4A525E',
};

const DARKNEU: Palette = {
    ...DARK,
    mode: 'dark',
    skin: 'neu',
    themeId: 'darkneu',
    isNewTheme: true,
    statusBar: 'light-content',
    bg: '#252A30',
    screenBg: 'transparent',
    canvas: '#252A30',
    bgColors: ['#252A30', '#252A30'],
    card: '#252A30',
    cardBorder: 'rgba(255,255,255,0.07)',
    surface2: '#20252B',
    surface3: '#2D333A',
    ink: '#ECEFF3',
    ink2: '#A3ADB8',
    muted: '#9AA5B2',
    faint: '#7E8A98',
    line: 'rgba(255,255,255,0.075)',
    line2: 'rgba(255,255,255,0.10)',
    accent: '#3B4450',
    accent2: '#4A5563',
    accentSoft: '#333B45',
    accentInk: '#F2F5F8',
    accentOn: '#F2F5F8',
    danger: '#D48A8A',
    dangerSoft: 'rgba(212,138,138,0.14)',
    blue: '#82B8EA',
    blueSoft: '#2A3642',
    green: '#73D0B7',
    greenSoft: '#283C37',
    purple: '#B0A3F2',
    purpleSoft: '#32304A',
    orange: '#EEAA7B',
    orangeSoft: '#3B3028',
    pink: '#D79AB4',
    pinkSoft: '#3B2B34',
    navBg: '#252A30',
    navBorder: 'rgba(255,255,255,0.07)',
    navIcon: '#9AA5B2',
    navText: '#ECEFF3',
    navActiveBg: '#1F2429',
    navActiveInk: '#F1F4F7',
    navIdleInk: '#9AA5B2',
    navActiveText: '#F1F4F7',
    navIdleText: '#9AA5B2',
    scrim: 'rgba(0,0,0,0.58)',
    heroInk: '#ECEFF3',
    sheetBg: '#272C32',
    chipBg: '#252A30',
    chipActiveBg: '#22272C',
    chipActiveInk: '#F1F4F7',
    inputBg: '#22272C',
    primaryBg: '#3B4450',
    primaryInk: '#F2F5F8',
    homeNoteBg: ['#252A30', '#252A30'],
    homeNoteInk: '#ECEFF3',
    homeNoteLine: '#9AA9B8',
};

const DUSK: Palette = {
    ...LIGHT,
    mode: 'light',
    skin: 'neon',
    themeId: 'dusk',
    isNewTheme: true,
    statusBar: 'dark-content',
    bg: '#FBF8F5',
    screenBg: 'transparent',
    canvas: '#FBF8F5',
    bgColors: ['#FBF8F5', '#FBF8F5'],
    card: '#FFFFFF',
    cardBorder: '#EFE6E1',
    surface2: '#F6F1EC',
    surface3: '#EFE8E2',
    ink: '#2E2638',
    ink2: '#746A7E',
    muted: '#716A7B',
    faint: '#8E8797',
    line: '#EFE6E1',
    line2: '#E7DDD7',
    accent: '#3B2D50',
    accent2: '#5B4478',
    accentSoft: '#F2ECE9',
    accentInk: '#4A3563',
    accentOn: '#FFFFFF',
    danger: '#B85555',
    dangerSoft: '#F8E7E7',
    blue: '#4A6FD4',
    blueSoft: '#E8ECFA',
    green: '#2E8970',
    greenSoft: '#E0F1EC',
    purple: '#755CC6',
    purpleSoft: '#ECE7F7',
    orange: '#C8743F',
    orangeSoft: '#F8E8DD',
    pink: '#C0688E',
    pinkSoft: '#F8E7EF',
    navBg: '#FFFFFF',
    navBorder: '#F0E9E3',
    navIcon: '#80778B',
    navText: '#2E2638',
    navActiveBg: '#7555BE',
    navActiveInk: '#FFFFFF',
    navIdleInk: '#6F677A',
    navActiveText: '#FFFFFF',
    navIdleText: '#6F677A',
    navActiveGradient: ['#7555BE', '#9C5472', '#9E5E31'],
    scrim: 'rgba(42,30,55,0.38)',
    heroInk: '#2D2337',
    sheetBg: '#FFFDFB',
    chipBg: '#F4EFEA',
    chipActiveBg: '#3B2D50',
    chipActiveInk: '#FFFFFF',
    inputBg: '#F7F2ED',
    primaryBg: '#3B2D50',
    primaryInk: '#FFFFFF',
    homeNoteBg: ['#B9D7F4', '#D7E8E1', '#F4E7C2'],
    homeNoteInk: '#27313D',
    homeNoteLine: '#466A8E',
    watchBorder: ['rgba(183,164,237,0.62)', 'rgba(227,168,193,0.55)'],
};

const SKY: Palette = {
    ...LIGHT,
    mode: 'light',
    skin: 'neon',
    themeId: 'sky',
    isNewTheme: true,
    statusBar: 'dark-content',
    bg: '#F6F9FD',
    screenBg: 'transparent',
    canvas: '#F6F9FD',
    bgColors: ['#F6F9FD', '#F6F9FD'],
    card: '#FFFFFF',
    cardBorder: '#E7EEF6',
    surface2: '#EEF4FA',
    surface3: '#E6EEF7',
    ink: '#1C2D3A',
    ink2: '#5E7383',
    muted: '#637888',
    faint: '#8798A6',
    line: '#E5EDF6',
    line2: '#DCE7F2',
    accent: '#2E62B5',
    accent2: '#4B79EE',
    accentSoft: '#EAF0FA',
    accentInk: '#2E62B5',
    accentOn: '#FFFFFF',
    danger: '#B85555',
    dangerSoft: '#F8E7E7',
    blue: '#386FD0',
    blueSoft: '#E8EEFC',
    green: '#218367',
    greenSoft: '#DFF2EC',
    purple: '#6F58C4',
    purpleSoft: '#ECE9F8',
    orange: '#D0703B',
    orangeSoft: '#F8E8DE',
    pink: '#C0688E',
    pinkSoft: '#F8E7EF',
    navBg: '#FFFFFF',
    navBorder: '#E7EEF6',
    navIcon: '#7F90A0',
    navText: '#1C2D3A',
    navActiveBg: '#3B66D6',
    navActiveInk: '#FFFFFF',
    navIdleInk: '#637888',
    navActiveText: '#FFFFFF',
    navIdleText: '#637888',
    navActiveGradient: ['#3B66D6', '#3A94B5', '#287F7D'],
    scrim: 'rgba(28,45,58,0.38)',
    heroInk: '#FFFFFF',
    sheetBg: '#FAFDFF',
    chipBg: '#EEF4FA',
    chipActiveBg: '#2E62B5',
    chipActiveInk: '#FFFFFF',
    inputBg: '#F3F7FC',
    primaryBg: '#2E62B5',
    primaryInk: '#FFFFFF',
    homeNoteBg: ['#F3B3AE', '#F6CDBA', '#FBF1D8'],
    homeNoteInk: '#38272B',
    homeNoteLine: '#C66F65',
    watchBorder: ['rgba(79,124,240,0.58)', 'rgba(95,181,210,0.55)'],
};

const GRAYGLASS: Palette = {
    ...LIGHT,
    mode: 'light',
    skin: 'glass',
    themeId: 'grayglass',
    isNewTheme: true,
    statusBar: 'dark-content',
    bgAsset: IMG.bgGrayglass,
    bg: '#DDE2E7',
    screenBg: 'transparent',
    canvas: '#DDE2E7',
    bgColors: ['#DDE2E7', '#DDE2E7'],
    card: 'rgba(255,255,255,0.54)',
    cardGradient: ['rgba(255,255,255,0.60)', 'rgba(255,255,255,0.46)'],
    cardBorder: 'rgba(255,255,255,0.68)',
    surface2: 'rgba(255,255,255,0.40)',
    surface3: 'rgba(255,255,255,0.28)',
    ink: '#22262B',
    ink2: '#4A515B',
    muted: '#565C65',
    faint: '#7D838C',
    line: 'rgba(30,35,42,0.10)',
    line2: 'rgba(255,255,255,0.68)',
    accent: '#30353B',
    accent2: '#454C55',
    accentSoft: 'rgba(255,255,255,0.45)',
    accentInk: '#24282D',
    accentOn: '#FFFFFF',
    danger: '#B24E4E',
    dangerSoft: 'rgba(178,78,78,0.12)',
    blue: '#40607F',
    blueSoft: 'rgba(255,255,255,0.35)',
    green: '#4C7061',
    greenSoft: 'rgba(255,255,255,0.35)',
    purple: '#615778',
    purpleSoft: 'rgba(255,255,255,0.35)',
    orange: '#8A5D46',
    orangeSoft: 'rgba(255,255,255,0.35)',
    pink: '#8E5F77',
    pinkSoft: 'rgba(255,255,255,0.35)',
    navBg: 'rgba(46,50,55,0.88)',
    navBorder: 'rgba(255,255,255,0.16)',
    navIcon: 'rgba(255,255,255,0.62)',
    navText: '#F4F5F6',
    navActiveBg: 'rgba(244,245,246,0.94)',
    navActiveInk: '#202328',
    navIdleInk: 'rgba(255,255,255,0.62)',
    navActiveText: '#202328',
    navIdleText: 'rgba(255,255,255,0.62)',
    navActiveBorder: 'rgba(255,255,255,0.90)',
    scrim: 'rgba(24,28,34,0.42)',
    heroInk: '#F4F5F6',
    sheetBg: 'rgba(236,239,243,0.94)',
    chipBg: 'rgba(255,255,255,0.42)',
    chipActiveBg: '#30353B',
    chipActiveInk: '#FFFFFF',
    inputBg: 'rgba(255,255,255,0.45)',
    primaryBg: '#30353B',
    primaryInk: '#FFFFFF',
    homeNoteBg: ['rgba(255,255,255,0.62)', 'rgba(255,255,255,0.44)'],
    homeNoteBorder: 'rgba(255,255,255,0.68)',
    homeNoteInk: '#22262B',
    homeNoteLine: '#24282D',
};

const SKINS: Record<ResolvedThemeId, Palette> = {
    minimal: MINIMAL,
    light: LIGHT,
    dark: DARK,
    glass: GLASS,
    frosted: FROSTED,
    lightglass: LIGHTGLASS,
    neu: NEU,
    fog: FOG,
    darkneu: DARKNEU,
    neon: NEON,
    dusk: DUSK,
    sky: SKY,
    grayglass: GRAYGLASS,
};

export const lightPalette = LIGHT;
export const darkPalette = DARK;
export const themeSkinPalette = (skin: ThemeSkin): Palette => (skin === 'default' ? LIGHT : SKINS[skin]);

/** 按解析后的主题 id 取色盘（system 由调用方先解析） */
export const paletteFor = (id: ResolvedThemeId): Palette => SKINS[id] ?? LIGHT;

/** 兼容旧引用：默认浅色 */
export const C = LIGHT;

export const R = { sm: 12, md: 16, lg: 20, xl: 24, pill: 999 } as const;

export function materialOf(p: Palette): ResolvedThemeId {
    if (p.themeId) return p.themeId;
    if (p.skin === 'minimal') return 'minimal';
    if (p.skin === 'glass') return 'glass';
    if (p.skin === 'neu') return 'neu';
    if (p.skin === 'neon') return 'neon';
    return p.mode === 'dark' ? 'dark' : 'light';
}

export function statusBarFor(p: Palette): 'light-content' | 'dark-content' {
    return p.statusBar ?? (p.mode === 'dark' ? 'light-content' : 'dark-content');
}

export function isGlassTheme(p: Palette) {
    const m = materialOf(p);
    return m === 'glass' || m === 'frosted' || m === 'lightglass' || m === 'grayglass';
}

export function isNeuTheme(p: Palette) {
    const m = materialOf(p);
    return m === 'neu' || m === 'fog' || m === 'darkneu';
}

export function isNeonTheme(p: Palette) {
    const m = materialOf(p);
    return m === 'neon' || m === 'dusk' || m === 'sky';
}

export function isLegacySkin(p: Palette) {
    const m = materialOf(p);
    return m === 'glass' || m === 'neu' || m === 'neon';
}

export function sheetBgOf(p: Palette) {
    return p.sheetBg ?? p.bg;
}

export function chipColorsOf(p: Palette) {
    return {
        bg: p.chipBg ?? p.surface2,
        activeBg: p.chipActiveBg ?? p.ink,
        activeInk: p.chipActiveInk ?? p.bg,
    };
}

export function shadowFor(p: Palette): ViewStyle {
    const m = materialOf(p);
    if (m === 'minimal') {
        return {
            shadowColor: '#000000',
            shadowOpacity: 0.04,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
            elevation: 0,
        };
    }
    if (m === 'glass') {
        return {
            shadowColor: '#4E5C96',
            shadowOpacity: 0.18,
            shadowRadius: 18,
            shadowOffset: { width: 0, height: 8 },
            elevation: 0,
        };
    }
    if (m === 'neu') {
        return {
            shadowColor: '#9DAEC6',
            shadowOpacity: 0.5,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 7 },
            elevation: 0,
        };
    }
    if (m === 'neon') {
        return {
            shadowColor: '#C7A6FF',
            shadowOpacity: 0.26,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
            elevation: 0,
        };
    }
    if (m === 'frosted') {
        return { boxShadow: '0 12px 28px rgba(2,14,28,0.30), 0 1px 2px rgba(2,14,28,0.18)', elevation: 0 };
    }
    if (m === 'lightglass') {
        return { boxShadow: '0 12px 26px rgba(6,44,60,0.18), 0 1px 2px rgba(6,44,60,0.08)', elevation: 0 };
    }
    if (m === 'fog') {
        return { boxShadow: '7px 7px 14px rgba(156,164,176,0.58), -7px -7px 14px rgba(255,255,255,0.92)', elevation: 0 };
    }
    if (m === 'darkneu') {
        return { boxShadow: '7px 7px 14px rgba(0,0,0,0.58), -7px -7px 14px rgba(255,255,255,0.052)', elevation: 0 };
    }
    if (m === 'dusk') {
        return { boxShadow: '0 8px 18px rgba(155,130,140,0.12)', elevation: 0 };
    }
    if (m === 'sky') {
        return { boxShadow: '0 8px 18px rgba(84,116,142,0.12)', elevation: 0 };
    }
    if (m === 'grayglass') {
        return { boxShadow: '0 8px 20px rgba(24,28,34,0.09), 0 1px 2px rgba(24,28,34,0.05)', elevation: 0 };
    }
    return p.mode === 'dark'
        ? {
              shadowColor: '#000000',
              shadowOpacity: 0.35,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 6 },
              elevation: 4,
          }
        : {
              shadowColor: '#1B1B1A',
              shadowOpacity: 0.07,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 5 },
              elevation: 3,
          };
}

/** 新拟态按下 / 选中的内凹阴影（RN 0.88 boxShadow 支持 inset；其它主题返回空对象） */
export function insetShadowFor(p: Palette, big = false): ViewStyle {
    const m = materialOf(p);
    if (m === 'fog') {
        return big
            ? { boxShadow: 'inset 4px 4px 8px rgba(153,161,174,0.60), inset -4px -4px 8px rgba(255,255,255,0.90)' }
            : { boxShadow: 'inset 2px 2px 4px rgba(154,162,175,0.55), inset -2px -2px 4px rgba(255,255,255,0.88)' };
    }
    if (m === 'darkneu') {
        return big
            ? { boxShadow: 'inset 4px 4px 8px rgba(0,0,0,0.62), inset -4px -4px 8px rgba(255,255,255,0.055)' }
            : { boxShadow: 'inset 2px 2px 4px rgba(0,0,0,0.60), inset -2px -2px 4px rgba(255,255,255,0.055)' };
    }
    return {};
}

export const shadow = shadowFor(LIGHT);

/** 强调色按钮上的前景色：优先主题定义的 accentOn，其次沿用旧规则 */
export function accentForeground(p: Palette) {
    if (p.accentOn) return p.accentOn;
    return p.isNewTheme ? '#FFFFFF' : '#1F1F1D';
}

type ThemeCtx = {
    mode: ThemeMode;
    skin: ThemeSkin;
    palette: Palette;
    themeId: ThemeId;
    resolvedThemeId: ResolvedThemeId;
    def: ThemeDef;
    setMode: (m: ThemeMode) => void;
    setSkin: (s: ThemeSkin) => void;
    setTheme: (id: ThemeId) => void;
};

const ThemeContext = createContext<ThemeCtx>({
    mode: 'light',
    skin: 'default',
    palette: LIGHT,
    themeId: 'light',
    resolvedThemeId: 'light',
    def: THEME_DEFS.light,
    setMode: () => {},
    setSkin: () => {},
    setTheme: () => {},
});

function legacySkinOf(id: ThemeId): ThemeSkin {
    if (id === 'minimal' || id === 'glass' || id === 'neu' || id === 'neon') return id;
    if (id === 'frosted' || id === 'lightglass' || id === 'grayglass') return 'glass';
    if (id === 'fog' || id === 'darkneu') return 'neu';
    if (id === 'dusk' || id === 'sky') return 'neon';
    return 'default';
}

function legacyModeOf(id: ThemeId): ThemeMode {
    if (id === 'system') return 'system';
    return THEME_DEFS[id].mode === 'dark' ? 'dark' : 'light';
}

function readInitialThemeId(): ThemeId {
    const savedId = getSetting('theme_id', '');
    if (isThemeId(savedId)) return savedId;
    const rawSkin = getSetting('theme_skin', '');
    if (rawSkin === 'minimal' || rawSkin === 'glass' || rawSkin === 'neu' || rawSkin === 'neon') {
        // 旧版 glass / neu / neon 必须映射到老版同名主题，绝不映射到 frosted 等新版
        return rawSkin;
    }
    const rawMode = getSetting('theme_mode', '');
    if (rawMode === 'light' || rawMode === 'dark' || rawMode === 'system') return rawMode;
    // 全新安装内部默认解析为浅色（用户看不到首页，选完即写入所选主题）
    return 'light';
}

function persistTheme(id: ThemeId) {
    setSetting('theme_id', id);
    try {
        setSetting('theme_mode', legacyModeOf(id));
        setSetting('theme_skin', legacySkinOf(id));
    } catch {
        // 旧兼容键仅作回退提示，失败不影响主真源 theme_id
    }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
    const system = useColorScheme();
    const [themeId, setThemeIdState] = useState<ThemeId>(() => readInitialThemeId());

    // 首次启动把映射后的 theme_id 写回（全新安装此时为 light，不会显示首页；首次选择页完成会覆盖）
    useEffect(() => {
        if (getSetting('theme_id', '') !== themeId) persistTheme(themeId);
         
    }, []);

    const setTheme = useCallback((id: ThemeId) => {
        const next = isThemeId(id) ? id : 'light';
        setThemeIdState(next);
        persistTheme(next);
    }, []);
    const setMode = useCallback((m: ThemeMode) => setTheme(m), [setTheme]);
    const setSkin = useCallback(
        (s: ThemeSkin) => setTheme(s === 'default' ? 'light' : s),
        [setTheme],
    );

    const resolvedThemeId: ResolvedThemeId =
        themeId === 'system' ? (system === 'dark' ? 'dark' : 'light') : themeId;
    const palette = SKINS[resolvedThemeId];
    const def = THEME_DEFS[themeId];

    // 把当前 MeFly 调色板同步给 MusicFree 设计系统：音乐模块各二级页自动换肤
    useEffect(() => {
        setEsenleiBridge(buildEsenleiBridge(palette));
        if (Platform.OS === 'android') {
            try {
                NativeSystem.setNavigationBarStyle(palette.mode === 'dark', palette.navBg);
            } catch {
                // 旧原生包没有该方法时忽略，不影响主题切换
            }
        }
    }, [palette]);
    useEffect(() => () => setEsenleiBridge(null), []);
    const mode: ThemeMode = themeId === 'system' ? 'system' : palette.mode === 'dark' ? 'dark' : 'light';
    const value = useMemo(
        () => ({
            mode,
            skin: palette.skin,
            palette,
            themeId,
            resolvedThemeId,
            def,
            setMode,
            setSkin,
            setTheme,
        }),
        [mode, palette, themeId, resolvedThemeId, def, setMode, setSkin, setTheme],
    );
    return createElement(ThemeContext.Provider, { value }, children);
}

export function useTheme() {
    return useContext(ThemeContext);
}

export function usePalette(): Palette {
    return useContext(ThemeContext).palette;
}

/** 主题背景层：新玻璃 / 雾灰用预烘焙图；霓虹弥散与暗岩纯色；极简白；老版三套保持原渐变 + 光斑 */
export function SceneBackdrop() {
    const p = usePalette();
    const m = materialOf(p);
    if (p.bgAsset) {
        return (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: p.bg }]}>
                <Image source={p.bgAsset} style={StyleSheet.absoluteFill} resizeMode="cover" />
            </View>
        );
    }
    if (!p.isNewTheme) return null;
    if (m === 'darkneu' || m === 'dusk' || m === 'sky') {
        return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: p.bg }]} />;
    }
    // 极简留白沿用纯白底；老版玻璃 / 新拟态 / 霓虹沿用 3.5.1 已验收的渐变 + 光斑
    return (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: p.bg }]}>
            <LinearGradient
                colors={p.bgColors}
                start={p.bgStart}
                end={p.bgEnd}
                style={StyleSheet.absoluteFill}
            />
            {m === 'glass' || m === 'neon' ? (
                <>
                    <View
                        style={[
                            styles.orb,
                            {
                                width: 260,
                                height: 260,
                                borderRadius: 130,
                                top: -70,
                                right: -80,
                                backgroundColor: m === 'glass' ? '#F2C4E8' : '#FFD8F4',
                                opacity: 0.55,
                            },
                        ]}
                    />
                    <View
                        style={[
                            styles.orb,
                            {
                                width: 300,
                                height: 300,
                                borderRadius: 150,
                                bottom: 60,
                                left: -130,
                                backgroundColor: m === 'glass' ? '#CBE0FF' : '#D6E6FF',
                                opacity: 0.6,
                            },
                        ]}
                    />
                    <View
                        style={[
                            styles.orb,
                            {
                                width: 220,
                                height: 220,
                                borderRadius: 110,
                                bottom: -60,
                                right: -50,
                                backgroundColor: m === 'glass' ? '#FFE8D2' : '#FFE2CE',
                                opacity: 0.55,
                            },
                        ]}
                    />
                </>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    orb: { position: 'absolute' },
});

/** 供非组件模块在运行时取当前主题（仅用于极少数场合） */
let currentPalette: Palette = LIGHT;
export function bindThemePalette(p: Palette) {
    currentPalette = p;
}
export function activePalette(): Palette {
    return currentPalette;
}
/** 把 MeFly 当前色盘投影成旧 MusicFree 设计系统的运行态，让音乐跳转页也统一成新版观感 */
function syncLegacyDesignTheme(p: Palette) {
    const onPrimary = p.accentOn ?? (p.mode === 'dark' ? '#111111' : '#FFFFFF');
    const onStatus = '#FFFFFF';
    setThemeRuntime({
        packs: [
            {
                id: 'mefly',
                scheme: p.mode,
                colors: {
                    background: p.canvas,
                    surface: p.card,
                    surfaceVariant: p.surface2,
                    overlaySurface: p.card,
                    text: p.ink,
                    textSecondary: p.muted,
                    textDisabled: p.faint,
                    primary: p.ink,
                    onPrimary,
                    primarySoft: p.surface2,
                    onPrimarySoft: p.ink,
                    danger: p.danger,
                    onDanger: onStatus,
                    success: p.green,
                    onSuccess: onStatus,
                    warning: p.orange,
                    onWarning: onStatus,
                    warningSoft: p.orangeSoft,
                    info: p.blue,
                    onInfo: onStatus,
                    border: p.line,
                    mask: p.scrim,
                    shadow: '#000000',
                    ripple: p.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
                    knob: '#FFFFFF',
                },
                background: null,
                autoContrast: false,
            },
        ],
        selection: { kind: 'fixed', packId: 'mefly' },
    });
}

export function useThemeSync() {
    const { palette } = useTheme();
    useEffect(() => {
        bindThemePalette(palette);
        syncLegacyDesignTheme(palette);
    }, [palette]);
}