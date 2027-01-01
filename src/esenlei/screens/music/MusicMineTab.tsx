import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { showToast } from '@/components/overlay';
import { useHistory } from '@/core/history';
import { player } from '@/core/player';
import {
    LOCAL_PLAYLIST_TITLE_MAX_LENGTH,
    playlist,
    useLoadedPlaylistDetail,
    useLocalPlaylists,
    type LocalPlaylist,
} from '@/core/playlist';
import { usePluginsWithMethods, type PluginMethodName } from '@/core/plugin';
import { useDbVersion } from '@/esenlei/db';
import { Icon, type IconName } from '@/esenlei/icons';
import { shadowFor, usePalette } from '@/esenlei/theme';
import { themeQuickColor, toolTileStyle } from '@/esenlei/themeIcons';
import { T } from '@/esenlei/ui';
import { showTextPromptPanel } from '@/widgets/overlays/TextPromptPanel';

import { readImportedPlaylistIds, startImportPlaylist } from './importPlaylist';

const IMPORT_METHODS: readonly PluginMethodName[] = ['importPlaylist'];

function QuickCard({
    label,
    icon,
    kind,
    tileId,
    onPress,
}: {
    label: string;
    icon: IconName;
    kind: 'local' | 'download' | 'history';
    tileId: 'music' | 'album' | 'notes';
    onPress: () => void;
}) {
    const p = usePalette();
    const tile = toolTileStyle(p, tileId);
    return (
        <Pressable onPress={onPress} style={({ pressed }) => [styles.quickWrap, pressed && { transform: [{ scale: 0.96 }] }]}>
            <LinearGradient
                colors={tile.colors}
                start={{ x: 0.15, y: 0 }}
                end={{ x: 0.85, y: 1 }}
                style={[
                    styles.quick,
                    {
                        borderWidth: tile.borderWidth,
                        borderColor: tile.borderColor,
                        boxShadow: tile.boxShadow,
                        elevation: 0,
                    },
                ]}
            >
                <View style={[styles.quickIcon, { backgroundColor: p.chipBg ?? 'rgba(255,255,255,0.18)' }]}>
                    <Icon name={icon} size={20} color={themeQuickColor(p, kind)} strokeWidth={2.1} />
                </View>
                <T size={13.5} weight="800" color={p.ink} numberOfLines={1} style={{ marginTop: 10 }}>
                    {label}
                </T>
            </LinearGradient>
        </Pressable>
    );
}

function PlaylistGridItem({
    pl,
    imported,
    onPress,
}: {
    pl: LocalPlaylist;
    imported: boolean;
    onPress: () => void;
}) {
    const p = usePalette();
    const detail = useLoadedPlaylistDetail(pl.id);
    useEffect(() => {
        // 详情未加载时按需读一次，拿到第一首歌的封面；已有详情也刷新一次，避免歌单内容变动后封面滞后
        playlist.loadLocalPlaylist(pl.id).catch(() => {});
    }, [pl.id, pl.musicCount, pl.artwork]);

    // 第一首有封面的歌作为壁纸；用户手动设置过歌单封面时尊重自定义封面
    const firstTrackArtwork = detail?.musicList[0]?.artwork?.trim() || '';
    const cover = pl.hasCustomArtwork ? pl.artwork?.trim() || '' : detail ? firstTrackArtwork : '';
    const title = pl.kind === 'favorite' ? '我喜欢' : pl.title.trim() || '未命名歌单';
    return (
        <Pressable onPress={onPress} style={({ pressed }) => [styles.plItem, pressed && { opacity: 0.85 }]}>
            <View style={[styles.plCover, { backgroundColor: p.surface2, borderColor: p.cardBorder ?? p.line }]}>
                <LinearGradient
                    colors={[p.accentSoft, p.surface2]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                />
                <Icon name={pl.kind === 'favorite' ? 'heartFill' : 'music'} size={26} color={p.accent} strokeWidth={1.8} />
                {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
                {imported ? (
                    <View style={styles.importedBadge}>
                        <Icon name="link" size={9} color="#FFFFFF" strokeWidth={2.2} />
                        <T size={8.5} weight="800" color="#FFFFFF" style={{ marginLeft: 3 }}>本地导入</T>
                    </View>
                ) : null}
            </View>
            <T size={13} weight="700" color={p.ink} numberOfLines={1} style={{ marginTop: 8, textAlign: 'center', alignSelf: 'stretch' }}>
                {title}
            </T>
        </Pressable>
    );
}

export function MusicMineTab() {
    const p = usePalette();
    const nav = useNavigation<any>();
    const playlists = useLocalPlaylists();
    const history = useHistory();
    const dbVer = useDbVersion();
    const importSources = usePluginsWithMethods(IMPORT_METHODS);
    const importedIds = useMemo(() => new Set(readImportedPlaylistIds()), [dbVer]);

    const quick: { label: string; icon: IconName; kind: 'local' | 'download' | 'history'; tileId: 'music' | 'album' | 'notes'; route: string }[] = [
        { label: '本地音乐', icon: 'folder', kind: 'local', tileId: 'music', route: 'LocalMusic' },
        { label: '下载管理', icon: 'download', kind: 'download', tileId: 'album', route: 'DownloadManager' },
        { label: '最近播放', icon: 'clock', kind: 'history', tileId: 'notes', route: 'History' },
    ];

    const createPlaylist = () => {
        showTextPromptPanel<string>({
            title: '新建歌单',
            placeholder: '歌单名称',
            maxLength: LOCAL_PLAYLIST_TITLE_MAX_LENGTH,
            onSubmit: async name => {
                try {
                    const id = await playlist.createLocalPlaylist({ title: name.trim() });
                    nav.navigate('PlaylistDetail', { id });
                    return { ok: true, result: id };
                } catch {
                    showToast('新建歌单失败', { type: 'error' });
                    return { ok: false };
                }
            },
        });
    };

    const playFromHistory = (index: number) => {
        const item = history[index];
        if (!item) return;
        void player.replaceQueueAndPlay(item, history.slice(0, 30)).catch(() => {});
    };

    return (
        <ScrollView
            style={{ flex: 1 }}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 205 }}
        >
            <View style={styles.quickRow}>
                {quick.map(q => (
                    <QuickCard
                        key={q.label}
                        label={q.label}
                        icon={q.icon}
                        kind={q.kind}
                        tileId={q.tileId}
                        onPress={() => nav.navigate(q.route)}
                    />
                ))}
            </View>

            <View style={styles.sectionHead}>
                <T size={17} weight="800" color={p.ink} style={{ flex: 1 }}>我的歌单</T>
                <Pressable
                    onPress={() => startImportPlaylist(importSources, nav)}
                    style={[styles.addBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}
                    accessibilityLabel="导入外部歌单"
                >
                    <Icon name="link" size={12.5} color={p.ink} strokeWidth={2.2} />
                    <T size={12} weight={700} color={p.ink} style={{ marginLeft: 4 }}>导入</T>
                </Pressable>
                <Pressable
                    onPress={createPlaylist}
                    style={[styles.addBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, marginLeft: 8 }]}
                    accessibilityLabel="新建歌单"
                >
                    <Icon name="plus" size={13} color={p.ink} strokeWidth={2.4} />
                    <T size={12} weight={700} color={p.ink} style={{ marginLeft: 3 }}>新建</T>
                </Pressable>
            </View>

            {playlists.length === 0 ? (
                <Pressable
                    onPress={createPlaylist}
                    style={[styles.emptyPlaylist, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}
                >
                    <View style={[styles.emptyDisc, { backgroundColor: p.surface2 }]}>
                        <Icon name="music" size={22} color={p.muted} />
                    </View>
                    <View style={{ marginLeft: 12, flex: 1 }}>
                        <T size={14} weight="700" color={p.ink}>还没有歌单</T>
                        <T size={12} color={p.muted} style={{ marginTop: 2, lineHeight: 17 }}>
                            点右上角「导入」粘贴外部歌单链接，或新建一个歌单
                        </T>
                    </View>
                    <Icon name="next" size={15} color={p.faint} />
                </Pressable>
            ) : (
                <View style={styles.playlistGrid}>
                    {playlists.map(pl => (
                        <PlaylistGridItem
                            key={pl.id}
                            pl={pl}
                            imported={importedIds.has(pl.id)}
                            onPress={() => nav.navigate('PlaylistDetail', { id: pl.id })}
                        />
                    ))}
                </View>
            )}

            {history.length > 0 ? (
                <>
                    <View style={styles.sectionHead}>
                        <T size={17} weight="800" color={p.ink} style={{ flex: 1 }}>最近播放</T>
                        <Pressable onPress={() => nav.navigate('History')} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <T size={12} color={p.muted} weight="600">全部</T>
                            <Icon name="next" size={13} color={p.muted} />
                        </Pressable>
                    </View>
                    <View style={[styles.historyCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                        {history.slice(0, 4).map((item, idx) => (
                            <Pressable
                                key={`${item.platform}-${item.id}`}
                                onPress={() => playFromHistory(idx)}
                                style={[
                                    styles.historyRow,
                                    idx < Math.min(history.length, 4) - 1 && {
                                        borderBottomWidth: StyleSheet.hairlineWidth,
                                        borderBottomColor: p.line,
                                    },
                                ]}
                            >
                                {item.artwork ? (
                                    <Image source={{ uri: item.artwork }} style={styles.historyCover} />
                                ) : (
                                    <LinearGradient
                                        colors={[p.accentSoft, p.surface2]}
                                        style={[styles.historyCover, { alignItems: 'center', justifyContent: 'center' }]}
                                    >
                                        <Icon name="music" size={17} color={p.accent} />
                                    </LinearGradient>
                                )}
                                <View style={{ flex: 1, marginLeft: 11 }}>
                                    <T size={14} weight="700" color={p.ink} numberOfLines={1}>{item.title}</T>
                                    <T size={11.5} color={p.muted} numberOfLines={1} style={{ marginTop: 2 }}>
                                        {item.artist || '未知歌手'}
                                    </T>
                                </View>
                                <View style={[styles.playMini, { backgroundColor: p.surface2 }]}>
                                    <Icon name="play" size={12} color={p.ink} />
                                </View>
                            </Pressable>
                        ))}
                    </View>
                </>
            ) : null}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    quickRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
    quickWrap: { flex: 1 },
    quick: {
        borderRadius: 22,
        padding: 13,
        height: 104,
        overflow: 'hidden',
    },
    quickIcon: {
        width: 36,
        height: 36,
        borderRadius: 13,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sectionHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 20,
        marginBottom: 11,
    },
    addBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 5,
    },
    emptyPlaylist: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 20,
        borderWidth: 1,
        padding: 14,
    },
    emptyDisc: {
        width: 46,
        height: 46,
        borderRadius: 23,
        alignItems: 'center',
        justifyContent: 'center',
    },
    playlistGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: 14,
    },
    plItem: { width: '48%', alignItems: 'center' },
    plCover: {
        width: '100%',
        height: 118,
        borderRadius: 22,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    importedBadge: {
        position: 'absolute',
        left: 8,
        top: 8,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(10,12,18,0.6)',
        borderRadius: 999,
        paddingHorizontal: 7,
        paddingVertical: 3,
    },
    historyCard: {
        borderRadius: 22,
        borderWidth: 1,
        paddingHorizontal: 13,
        paddingVertical: 3,
    },
    historyRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
    },
    historyCover: { width: 42, height: 42, borderRadius: 21 },
    playMini: {
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
