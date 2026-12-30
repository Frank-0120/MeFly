import { getJsonSetting, getSetting, setSetting } from './db';

/** 可作为底部导航 / 工具箱模块的页面 */
export type ToolboxId =
    | 'album'
    | 'notes'
    | 'music'
    | 'drama'
    | 'library'
    | 'dev'
    | 'novel'
    | 'watermark';

/** 首页工具箱里可整理的全部工具 */
export type HomeToolId = ToolboxId | 'settings' | 'timer';

export type ToolboxRows = 'double' | 'single';
/** 单行固定每行 4 个；双行可选 3 列或 4 列 */
export type ToolboxCols = 3 | 4;
export const TOOLBOX_COL_OPTIONS: ToolboxCols[] = [3, 4];

/** 3.6.1 新默认 10 项顺序：追剧、音乐、看小说、书影、笔记、相册、无水印、我的开发、定时关闭、设置；设置默认隐藏 */
export const DEFAULT_TOOL_ORDER: HomeToolId[] = [
    'drama',
    'music',
    'novel',
    'library',
    'notes',
    'album',
    'watermark',
    'dev',
    'timer',
    'settings',
];
export const DEFAULT_HIDDEN: HomeToolId[] = ['settings'];
export const SPECIAL_TOOL_IDS: HomeToolId[] = ['settings', 'timer'];
export const ALL_TOOL_IDS: HomeToolId[] = DEFAULT_TOOL_ORDER;

export type ToolboxPrefs = { order: HomeToolId[]; pinned: HomeToolId[]; hidden: HomeToolId[] };

/** 旧版本只有 6 个可见工具；升级时把新增的「看小说」「无水印」补在设置/定时关闭之前 */
export function normalizeToolOrder(input: unknown): HomeToolId[] {
    const saved = Array.isArray(input)
        ? (input.filter((x, i) => ALL_TOOL_IDS.includes(x as HomeToolId) && input.indexOf(x) === i) as HomeToolId[])
        : [];
    if (saved.length === 0) return [...DEFAULT_TOOL_ORDER];
    // 3.6.5 起全部工具（含设置、定时关闭）都按用户拖动后的真实顺序保存，不再强制把特殊项挪到末尾
    const missing = DEFAULT_TOOL_ORDER.filter(id => !saved.includes(id));
    return [...saved, ...missing];
}

export function loadToolboxPrefs(): ToolboxPrefs {
    const fallback: ToolboxPrefs = {
        order: [...DEFAULT_TOOL_ORDER],
        pinned: [],
        hidden: [...DEFAULT_HIDDEN],
    };
    const saved = getJsonSetting<Partial<ToolboxPrefs>>('home_toolbox_v1', fallback);
    const valid = (arr: unknown): HomeToolId[] =>
        Array.isArray(arr)
            ? (arr.filter(
                  (x, i) => ALL_TOOL_IDS.includes(x as HomeToolId) && arr.indexOf(x) === i,
              ) as HomeToolId[])
            : [];
    const hidden = saved?.hidden === undefined ? [...DEFAULT_HIDDEN] : valid(saved.hidden);
    return {
        order: normalizeToolOrder(saved?.order),
        pinned: valid(saved?.pinned).filter(id => !hidden.includes(id)),
        hidden,
    };
}

export function saveToolboxPrefs(prefs: ToolboxPrefs) {
    setSetting('home_toolbox_v1', JSON.stringify(prefs));
}

export function loadToolboxRows(): ToolboxRows {
    // 之前用 getJsonSetting 读取 setSetting 写入的裸字符串，导致单行/双行设置重启或返回首页后不生效
    return getSetting('toolbox_rows', 'double') === 'single' ? 'single' : 'double';
}

export function saveToolboxRows(rows: ToolboxRows) {
    setSetting('toolbox_rows', rows);
}

export function loadToolboxCols(): ToolboxCols {
    const raw = Number(getSetting('toolbox_cols', '4'));
    return raw === 3 ? 3 : 4;
}

export function saveToolboxCols(cols: ToolboxCols) {
    setSetting('toolbox_cols', String(cols));
}