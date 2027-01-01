import * as Clipboard from 'expo-clipboard';

import { showToast } from '@/components/overlay';
import { player } from '@/core/player';
import { playlist } from '@/core/playlist';
import { getSetting, setSetting } from '@/esenlei/db';
import { showActionSheetPanel } from '@/widgets/overlays/ActionSheetPanel';
import { showTextPromptPanel } from '@/widgets/overlays/TextPromptPanel';


import type { Plugin } from '@/core/plugin';
import type { MusicItem } from '@/types';

const IMPORTED_SETTING_KEY = 'music_imported_playlists';

/** 读取哪些本地歌单是从外部链接导入的（只存 id 列表） */
export function readImportedPlaylistIds(): string[] {
    try {
        const raw = getSetting(IMPORTED_SETTING_KEY, '[]');
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
    } catch {
        // 设置损坏按空处理
    }
    return [];
}

function rememberImportedPlaylist(id: string): void {
    const ids = readImportedPlaylistIds();
    if (ids.includes(id)) return;
    setSetting(IMPORTED_SETTING_KEY, JSON.stringify([...ids, id]));
}

function readImportHints(plugin: Plugin): string[] | undefined {
    try {
        const hints = plugin.definition?.hints;
        const raw = hints?.importPlaylist ?? hints?.importMusicSheet;
        if (!Array.isArray(raw)) return undefined;
        const cleaned = raw
            .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
            .slice(0, 6)
            .map(h => (h.length > 180 ? h.slice(0, 180) : h));
        return cleaned.length ? cleaned : undefined;
    } catch {
        return undefined;
    }
}

function importedTitle(): string {
    const d = new Date();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `导入歌单 · ${mm}-${dd} ${hh}:${mi}`;
}

/**
 * 用指定音乐源解析外部歌单链接 → 新建本地歌单并写入歌曲 → 开始播放并打开歌单详情
 * 保存的是本地快照；后续播放仍然需要对应音乐源可用
 */
export async function promptImportExternalPlaylist(plugin: Plugin, nav: { navigate: (name: string, params?: any) => void }): Promise<void> {
    try {
        await plugin.load();
    } catch {
        // state 检查统一处理
    }
    if (plugin.state !== 'ready') {
        showToast('这个音乐源暂时不可用，换一个源或重新添加后再试', { type: 'error' });
        return;
    }
    let clipboard = '';
    try {
        const text = await Clipboard.getStringAsync();
        const trimmed = (text || '').trim();
        if (/^https?:\/\//i.test(trimmed)) clipboard = trimmed;
    } catch {
        // 读剪贴板失败就只让用户手输
    }
    const hints = readImportHints(plugin);
    const items = await showTextPromptPanel<readonly MusicItem[]>({
        title: '导入外部歌单',
        message: `用「${plugin.platform}」解析歌单链接，歌曲会保存为本地歌单，原歌单以后删改也不影响。需公开可访问的歌单链接。`,
        hints,
        placeholder: '粘贴歌单分享链接',
        autoCapitalize: 'none',
        autoCorrect: false,
        inputMode: 'url',
        defaultValue: clipboard || undefined,
        selectTextOnFocus: !!clipboard,
        confirmText: '解析歌单',
        onSubmit: async raw => {
            const url = raw.trim();
            if (!url) return { ok: false };
            try {
                const list = await plugin.methods.importPlaylist(url);
                if (!list || list.length === 0) {
                    showToast('这个链接里没有解析到歌曲，换一个公开歌单链接试试', { type: 'info' });
                    return { ok: false };
                }
                return { ok: true, result: list };
            } catch {
                showToast('解析失败：私密歌单、需要登录或链接失效都可能解析不了', { type: 'error' });
                return { ok: false };
            }
        },
    });
    if (!items || items.length === 0) return;

    let id = '';
    try {
        id = await playlist.createLocalPlaylist({
            title: importedTitle(),
            description: `从其他音乐软件导入的本地歌单 · 来源音乐源：${plugin.platform}`,
        });
    } catch {
        showToast('创建本地歌单失败', { type: 'error' });
        return;
    }
    try {
        const result = await playlist.addMusicToLocalPlaylist(id, items);
        if (result.added <= 0) {
            await playlist.removeLocalPlaylists([id]).catch(() => undefined);
            showToast('没有可保存的有效歌曲，未创建空歌单', { type: 'info' });
            return;
        }
        rememberImportedPlaylist(id);
        const partial = result.invalid > 0 ? `，跳过 ${result.invalid} 首无效歌曲` : '';
        showToast(`已导入 ${result.added} 首到本地歌单，并开始播放${partial}`, { type: 'success' });
        // 直接开始播放这份歌单，并打开歌单详情
        try {
            const detail = await playlist.loadLocalPlaylist(id);
            const queue = [...(detail?.musicList ?? [])];
            if (queue[0]) {
                void player.replaceQueueAndPlay(queue[0], queue).catch(() => undefined);
            }
        } catch {
            // 播放启动失败不影响歌单已经导入
        }
        nav.navigate('PlaylistDetail', { id });
    } catch {
        await playlist.removeLocalPlaylists([id]).catch(() => undefined);
        showToast('保存到本地歌单失败', { type: 'error' });
    }
}

/** 「导入」按钮入口：从已启用的支持 importPlaylist 的音乐源里选一个来解析 */
export function startImportPlaylist(sources: readonly Plugin[], nav: { navigate: (name: string, params?: any) => void }): void {
    if (sources.length === 0) {
        showToast('还没有支持导入歌单的音乐源，先添加一个音乐源', { type: 'info' });
        nav.navigate('PluginManager');
        return;
    }
    if (sources.length === 1) {
        const only = sources[0];
        if (only) void promptImportExternalPlaylist(only, nav);
        return;
    }
    showActionSheetPanel({
        title: '选择解析歌单的音乐源',
        items: sources.map(src => ({
            label: src.platform,
            onPress: () => {
                void promptImportExternalPlaylist(src, nav);
            },
        })),
    });
}
