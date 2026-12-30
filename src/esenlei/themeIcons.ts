import type { Palette, ResolvedThemeId } from './theme';
import type { HomeToolId } from './toolboxPrefs';

type ToolColorKey = 'tv' | 'music' | 'novel' | 'lib' | 'note' | 'album' | 'wm' | 'dev' | 'timer';

/**
 * 3.6.1：全部主题一起生效的「按图案语义取 1 色」表（开发文档 6.2）。
 * 只有极简留白例外：统一黑色。设置 / 定时关闭若被加回工具箱，也在这里取色。
 */
const TOOL_COLORS: Record<ResolvedThemeId, Record<ToolColorKey, string>> = {
    minimal: {
        tv: '#111111', music: '#111111', novel: '#111111', lib: '#111111',
        note: '#111111', album: '#111111', wm: '#111111', dev: '#111111', timer: '#111111',
    },
    light: {
        tv: '#436F8F', music: '#B5652F', novel: '#1F7F6C', lib: '#9C741F',
        note: '#5B4BB0', album: '#2E6E9E', wm: '#2A7A92', dev: '#446577', timer: '#5B4BB0',
    },
    dark: {
        tv: '#7FB4D8', music: '#E6A272', novel: '#66C2A6', lib: '#E4C27C',
        note: '#B0A3F2', album: '#86B6E8', wm: '#91BBD4', dev: '#A2B3C1', timer: '#B0A3F2',
    },
    glass: {
        tv: '#7FB2FF', music: '#FFAE7A', novel: '#63CBB0', lib: '#F2C978',
        note: '#B9A6FF', album: '#82C5FF', wm: '#8FD8E8', dev: '#A8BCD4', timer: '#C5B5FF',
    },
    frosted: {
        tv: '#83BAFF', music: '#FFB273', novel: '#6CD9B9', lib: '#F4D07F',
        note: '#C2B4FF', album: '#8FCCFF', wm: '#98DCE8', dev: '#B3C7DA', timer: '#C5B5FF',
    },
    lightglass: {
        tv: '#2B6CB0', music: '#BF6A2E', novel: '#1F7F6C', lib: '#9C741F',
        note: '#5B4BB0', album: '#2E6E9E', wm: '#2A7A92', dev: '#446577', timer: '#5B4BB0',
    },
    neu: {
        tv: '#3F6F9F', music: '#B86D39', novel: '#2C806C', lib: '#9A7A35',
        note: '#6658A8', album: '#3E719D', wm: '#496A83', dev: '#4F6B75', timer: '#6658A8',
    },
    fog: {
        tv: '#3F6F9F', music: '#B86D39', novel: '#2C806C', lib: '#9A7A35',
        note: '#6658A8', album: '#3E719D', wm: '#496A83', dev: '#4F6B75', timer: '#6658A8',
    },
    darkneu: {
        tv: '#82B8EA', music: '#EEAA7B', novel: '#73D0B7', lib: '#E4C27C',
        note: '#B0A3F2', album: '#86B6E8', wm: '#91BBD4', dev: '#A2B3C1', timer: '#B0A3F2',
    },
    neon: {
        tv: '#4A6FD4', music: '#C8743F', novel: '#2E8970', lib: '#AD8538',
        note: '#755CC6', album: '#4879BF', wm: '#54748D', dev: '#5E6F79', timer: '#755CC6',
    },
    dusk: {
        tv: '#4A6FD4', music: '#C8743F', novel: '#2E8970', lib: '#AD8538',
        note: '#755CC6', album: '#4879BF', wm: '#54748D', dev: '#5E6F79', timer: '#755CC6',
    },
    sky: {
        tv: '#386FD0', music: '#D0703B', novel: '#218367', lib: '#A9822D',
        note: '#6F58C4', album: '#3B79B7', wm: '#45728A', dev: '#4C6978', timer: '#6F58C4',
    },
    grayglass: {
        tv: '#40607F', music: '#8A5D46', novel: '#4C7061', lib: '#7A643C',
        note: '#615778', album: '#4C6C77', wm: '#56616D', dev: '#454B54', timer: '#7A643C',
    },
};

export function resolvedThemeIdOf(p: Palette): ResolvedThemeId {
    if (p.themeId) return p.themeId;
    if (p.skin === 'minimal') return 'minimal';
    if (p.skin === 'glass') return 'glass';
    if (p.skin === 'neu') return 'neu';
    if (p.skin === 'neon') return 'neon';
    return p.mode === 'dark' ? 'dark' : 'light';
}

const TOOL_KEY: Record<HomeToolId, ToolColorKey> = {
    drama: 'tv',
    music: 'music',
    novel: 'novel',
    library: 'lib',
    notes: 'note',
    album: 'album',
    watermark: 'wm',
    dev: 'dev',
    timer: 'timer',
    settings: 'dev',
};

/** 图标内部自身语义色：所有主题统一口径（极简留白为黑） */
export function themeToolColor(p: Palette, id: HomeToolId): string {
    if (id === 'settings') return p.ink2;
    return TOOL_COLORS[resolvedThemeIdOf(p)][TOOL_KEY[id]];
}

export type QuickKind = 'local' | 'download' | 'history';

const QUICK_COLORS: Record<ResolvedThemeId, Record<QuickKind, string>> = {
    minimal: { local: '#111111', download: '#111111', history: '#111111' },
    light: { local: '#9C741F', download: '#2E6E9E', history: '#5B4BB0' },
    dark: { local: '#E4C27C', download: '#86B6E8', history: '#B0A3F2' },
    glass: { local: '#F6CC80', download: '#93C6FF', history: '#C5B5FF' },
    frosted: { local: '#F6CC80', download: '#93C6FF', history: '#C5B5FF' },
    lightglass: { local: '#9C741F', download: '#2E6E9E', history: '#5B4BB0' },
    neu: { local: '#9A7A35', download: '#3E719D', history: '#6658A8' },
    fog: { local: '#9A7A35', download: '#3E719D', history: '#6658A8' },
    darkneu: { local: '#E4C27C', download: '#86B6E8', history: '#B0A3F2' },
    neon: { local: '#AD8538', download: '#4879BF', history: '#755CC6' },
    dusk: { local: '#AD8538', download: '#4879BF', history: '#755CC6' },
    sky: { local: '#A9822D', download: '#3B79B7', history: '#6F58C4' },
    grayglass: { local: '#3F5F80', download: '#4C7061', history: '#7A643C' },
};

/** 音乐页三入口：本地音乐 / 下载管理 / 最近播放 的语义色 */
export function themeQuickColor(p: Palette, kind: QuickKind): string {
    return QUICK_COLORS[resolvedThemeIdOf(p)][kind];
}

/**
 * 工具底板（外层材质）：
 * colors 为渐变底色；borderColor / borderWidth 描边；boxShadow 为 RN 0.88 boxShadow。
 * 极简留白 = 白底黑图标；基础浅/深 = 主题卡片底板；玻璃 = 玻璃底；
 * 新拟态 = 同色浮雕；霓虹渐变 = 各主题淡彩/白底；老版玻璃/新拟态/霓虹保留原有外材质。
 */
export type ToolTile = {
    colors: readonly [string, string, ...string[]];
    borderColor: string;
    borderWidth: number;
    boxShadow: string;
};

export function toolTileStyle(p: Palette, id: HomeToolId): ToolTile {
    const m = resolvedThemeIdOf(p);
    if (m === 'minimal') {
        return {
            colors: ['#FFFFFF', '#FBFBFB'],
            borderColor: '#ECECEC',
            borderWidth: 1.2,
            boxShadow: '0 4px 10px rgba(0,0,0,0.05)',
        };
    }
    if (m === 'light' || m === 'dark') {
        return {
            colors: m === 'dark' ? ['#242830', '#171A20'] : ['#FFFFFF', '#F1F3F6'],
            borderColor: m === 'dark' ? 'rgba(255,255,255,0.08)' : '#E9EBEF',
            borderWidth: 1,
            boxShadow: m === 'dark' ? '0 6px 14px rgba(0,0,0,0.32)' : '0 6px 14px rgba(27,27,26,0.07)',
        };
    }
    if (m === 'glass') {
        return {
            colors: ['rgba(255,255,255,0.72)', 'rgba(255,255,255,0.36)'],
            borderColor: 'rgba(255,255,255,0.8)',
            borderWidth: 1.2,
            boxShadow: '0 8px 18px rgba(78,92,150,0.18)',
        };
    }
    if (m === 'neu') {
        return {
            colors: ['#F4F8FC', '#DEE6F1'],
            borderColor: 'rgba(255,255,255,0.9)',
            borderWidth: 1.2,
            boxShadow: '0 7px 14px rgba(157,174,198,0.5)',
        };
    }
    if (m === 'neon') {
        // 老版霓虹保留蓝 / 暖 / 绿三组淡彩底板
        const warm = id === 'music' || id === 'library' || id === 'novel' || id === 'notes';
        const green = id === 'dev' || id === 'timer';
        const colors: readonly [string, string] = warm
            ? ['#FFEBDD', '#FFD6BE']
            : green
              ? ['#DFF7ED', '#C3EFE1']
              : ['#E2EAFF', '#CBDCFF'];
        return { colors, borderColor: 'rgba(255,255,255,0.95)', borderWidth: 1.5, boxShadow: '0 8px 16px rgba(199,166,255,0.26)' };
    }
    if (m === 'frosted') {
        return {
            colors: ['rgba(255,255,255,0.14)', 'rgba(255,255,255,0.04)'],
            borderColor: 'rgba(255,255,255,0.32)',
            borderWidth: 1,
            boxShadow: '0 8px 20px rgba(2,14,28,0.26), inset 0 1px 0 rgba(255,255,255,0.32)',
        };
    }
    if (m === 'lightglass') {
        return {
            colors: ['rgba(255,255,255,0.17)', 'rgba(255,255,255,0.05)'],
            borderColor: 'rgba(255,255,255,0.50)',
            borderWidth: 1,
            boxShadow: '0 8px 18px rgba(6,44,60,0.16), inset 0 1px 0 rgba(255,255,255,0.56)',
        };
    }
    if (m === 'fog') {
        return {
            colors: ['#E9ECF1', '#DBDFE5'],
            borderColor: 'rgba(255,255,255,0.52)',
            borderWidth: 1,
            boxShadow: '5px 5px 10px rgba(156,164,176,0.55), -5px -5px 10px rgba(255,255,255,0.92)',
        };
    }
    if (m === 'darkneu') {
        return {
            colors: ['#252A30', '#252A30'],
            borderColor: 'rgba(255,255,255,0.035)',
            borderWidth: 1,
            boxShadow: '5px 5px 10px rgba(0,0,0,0.56), -5px -5px 10px rgba(255,255,255,0.055)',
        };
    }
    if (m === 'dusk') {
        return {
            colors: ['#FFFFFF', '#FFFDFC'],
            borderColor: '#F0EAE4',
            borderWidth: 1,
            boxShadow: '0 8px 16px rgba(155,130,140,0.10), 3px 3px 7px rgba(206,190,200,0.16)',
        };
    }
    if (m === 'sky') {
        // 晴空弥散特色：8 个工具各自淡彩渐变；设置 / 定时关闭取近邻色系
        const gradients: Record<HomeToolId, readonly [string, string]> = {
            drama: ['#D3D7FB', '#E6D4F1'],
            music: ['#FBD8C6', '#F8CDD8'],
            novel: ['#C7EDE0', '#C5EAF1'],
            library: ['#F4E7B9', '#E0EEC2'],
            notes: ['#D1D6FB', '#E5D6F7'],
            album: ['#CAE3FB', '#C7EDF4'],
            watermark: ['#C7EBE6', '#D4EEDC'],
            dev: ['#DDD6F2', '#E8D8EB'],
            settings: ['#D3D7FB', '#E6D4F1'],
            timer: ['#C7EDE0', '#C5EAF1'],
        };
        return {
            colors: gradients[id] ?? ['#CAE3FB', '#C7EDF4'],
            borderColor: '#E2ECF5',
            borderWidth: 1,
            boxShadow: '0 8px 16px rgba(84,116,142,0.11), 3px 3px 7px rgba(176,194,210,0.18)',
        };
    }
    // grayglass：浅灰玻璃底板
    return {
        colors: ['rgba(255,255,255,0.58)', 'rgba(255,255,255,0.42)'],
        borderColor: 'rgba(255,255,255,0.68)',
        borderWidth: 1,
        boxShadow: '0 5px 12px rgba(24,28,34,0.08), inset 0 1px 0 rgba(255,255,255,0.68)',
    };
}