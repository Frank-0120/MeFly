/**
 * 音乐源展示名与排序：只在音乐页、音乐搜索页做展示层排序，不修改插件本身和插件管理里的顺序。
 * 已知内置源优先，其余源保持原有顺序；中文名保持中文，未知英文名原样保留。
 */
const MUSIC_SOURCE_LABELS: Record<string, string> = {
    qq: 'QQ音乐',
    kuwo: '酷我音乐',
    kugou: '酷狗音乐',
    migu: '咪咕音乐',
    qishui: '汽水音乐',
    netease: '网易云音乐',
    neteasmusic: '网易云音乐',
};

const MUSIC_SOURCE_PRIORITY: Record<string, number> = {
    qq: 0,
    kuwo: 1,
    kugou: 2,
    migu: 3,
    qishui: 4,
    netease: 5,
    neteasmusic: 5,
    qq音乐: 0,
    酷我音乐: 1,
    酷狗音乐: 2,
    咪咕音乐: 3,
    汽水音乐: 4,
    网易云音乐: 5,
    网易云: 5,
};

function keyOf(platform: string): string {
    return String(platform ?? '')
        .trim()
        .toLowerCase();
}

/** 音乐源显示名：已知英文 ID 换回中文名，其余（含 bilibili、未知英文名、中文名）原样返回 */
export function musicSourceName(platform: string): string {
    const raw = String(platform ?? '').trim();
    if (!raw) return raw;
    return MUSIC_SOURCE_LABELS[keyOf(raw)] ?? raw;
}

/** 按音乐源质量优先级排序；已知源优先，其余保持传入顺序 */
export function sortMusicSourcePlugins<T extends { platform: string }>(
    plugins: T[],
): T[] {
    return plugins
        .map((plugin, index) => ({ plugin, index }))
        .sort((a, b) => {
            const pa =
                MUSIC_SOURCE_PRIORITY[keyOf(a.plugin.platform)] ??
                Number.MAX_SAFE_INTEGER;
            const pb =
                MUSIC_SOURCE_PRIORITY[keyOf(b.plugin.platform)] ??
                Number.MAX_SAFE_INTEGER;
            if (pa !== pb) return pa - pb;
            return a.index - b.index;
        })
        .map(item => item.plugin);
}
