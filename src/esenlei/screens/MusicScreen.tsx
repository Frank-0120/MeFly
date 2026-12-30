import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { showToast } from '@/components/overlay';
import { useHistory } from '@/core/history';
import { PlaybackState, player, useCurrentMusic, usePlaybackState, useProgress } from '@/core/player';
import {
    LOCAL_PLAYLIST_TITLE_MAX_LENGTH,
    playlist,
    useLoadedPlaylistDetail,
    useLocalPlaylists,
    type LocalPlaylist,
} from '@/core/playlist';
import { showTextPromptPanel } from '@/widgets/overlays/TextPromptPanel';

import { Icon, type IconName } from '../icons';
import { accentForeground, shadowFor, usePalette } from '../theme';
import { themeQuickColor, toolTileStyle } from '../themeIcons';
import { HomePageTitle, HomeTopBar, T } from '../ui';

const SEARCH_SINGERS = [
    '周杰伦',
    '林俊杰',
    '陈奕迅',
    '邓紫棋',
    '薛之谦',
    '王菲',
    '许嵩',
    '毛不易',
    '孙燕姿',
    '五月天',
];

const PLAYLIST_GRADIENTS: [string, string][] = [
    ['#F8D27A', '#E99B62'],
    ['#8FB8F2', '#6E86D8'],
    ['#B8A6EC', '#8D78CF'],
    ['#8FD0B1', '#59A783'],
    ['#F3A9B9', '#D97B97'],
    ['#F4C07D', '#DE8A55'],
];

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
    index,
    onPress,
}: {
    pl: LocalPlaylist;
    index: number;
    onPress: () => void;
}) {
    const detail = useLoadedPlaylistDetail(pl.id);
    useEffect(() => {
        // 详情未加载时按需读一次，拿到第一首歌的封面；已有详情也刷新一次，避免歌单内容变动后封面滞后
        playlist.loadLocalPlaylist(pl.id).catch(() => {});
    }, [pl.id, pl.musicCount, pl.artwork]);

    // 第一首有封面的歌作为壁纸；用户手动设置过歌单封面时尊重自定义封面
    const firstTrackArtwork = detail?.musicList[0]?.artwork?.trim() || '';
    const cover = pl.hasCustomArtwork ? pl.artwork?.trim() || '' : detail ? firstTrackArtwork : '';
    const title = pl.kind === 'favorite' ? '我喜欢' : pl.title.trim() || '未命名歌单';
    const g = PLAYLIST_GRADIENTS[index % PLAYLIST_GRADIENTS.length] ?? ['#AAB4F4', '#7C8EE8'];
    return (
        <Pressable
            onPress={onPress}
            style={({ pressed }) => [styles.plItem, pressed && { opacity: 0.85 }]}
        >
            <LinearGradient colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.plCover}>
                <View style={styles.plRing} />
                <View style={styles.plRingSm} />
                <Icon name="music" size={26} color="rgba(255,255,255,0.95)" strokeWidth={2} />
                {cover ? (
                    <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : null}
            </LinearGradient>
            <T size={13.5} weight="700" numberOfLines={1} style={styles.plTitle}>
                {title}
            </T>
        </Pressable>
    );
}

function pickSearchSinger(exclude?: string): string {
    const pool = exclude ? SEARCH_SINGERS.filter(s => s !== exclude) : SEARCH_SINGERS;
    return pool[Math.floor(Math.random() * pool.length)] ?? '周杰伦';
}

export function MusicScreen({
    onBack,
    active = true,
    onOpenSettings,
}: { onBack?: () => void; active?: boolean; onOpenSettings?: () => void } = {}) {
    const p = usePalette();
    const insets = useSafeAreaInsets();
    const nav = useNavigation<any>();
    const current = useCurrentMusic();
    const playback = usePlaybackState();
    const progress = useProgress();
    const playlists = useLocalPlaylists();
    const history = useHistory();
    const isPlaying = playback === PlaybackState.Playing;
    const [searchSinger, setSearchSinger] = useState(() => pickSearchSinger());
    const wasActiveRef = useRef(active);
    useEffect(() => {
        if (active && !wasActiveRef.current) {
            setSearchSinger(prev => pickSearchSinger(prev));
        }
        wasActiveRef.current = active;
    }, [active]);
    const searchPlaceholder = searchSinger;
    const ratio =
        progress.duration > 0 ? Math.min(1, Math.max(0, progress.position / progress.duration)) : 0;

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

    const settingsBtn = (
        <Pressable
            onPress={() => (onOpenSettings ? onOpenSettings() : nav.navigate('Settings'))}
            style={[styles.headBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}
        >
            <Icon name="sliders" size={19} color={p.ink} strokeWidth={2} />
        </Pressable>
    );

    return (
        <View style={{ flex: 1, backgroundColor: p.screenBg }}>
            {onBack ? (
                <>
                    <HomeTopBar onBack={onBack} right={settingsBtn} />
                    <HomePageTitle title="音乐" style={{ paddingBottom: 6 }} />
                </>
            ) : (
                <View style={styles.head}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10 }}>
                        <T size={32} weight="500" color={p.ink} numberOfLines={1} style={{ lineHeight: 40, letterSpacing: -0.2 }}>音乐</T>
                    </View>
                    {settingsBtn}
                </View>
            )}

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 190 }}
            >
                <Pressable
                    onPress={() => nav.navigate('SearchPage')}
                    style={[styles.search, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}
                >
                    <Icon name="search" size={18} color={p.muted} />
                    <T size={14} color={p.muted} style={{ flex: 1, marginLeft: 8 }}>{searchPlaceholder}</T>
                    <View style={[styles.searchGo, { backgroundColor: p.ink }]}>
                        <Icon name="next" size={13} color={p.bg} strokeWidth={2.4} />
                    </View>
                </Pressable>

                <View style={styles.quickRow}>
                    {quick.map(q => (
                        <QuickCard key={q.label} label={q.label} icon={q.icon} kind={q.kind} tileId={q.tileId} onPress={() => nav.navigate(q.route)} />
                    ))}
                </View>

                <View style={styles.sectionHead}>
                    <T size={17} weight="800">我的歌单</T>
                    <Pressable
                        onPress={createPlaylist}
                        style={[styles.addBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}
                    >
                        <Icon name="plus" size={13} color={p.ink} strokeWidth={2.4} />
                        <T size={12} weight="700" style={{ marginLeft: 3 }}>新建</T>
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
                            <T size={14} weight="700">还没有歌单</T>
                            <T size={12} color={p.muted} style={{ marginTop: 2 }}>新建一个，把喜欢的歌收在一起</T>
                        </View>
                        <Icon name="next" size={15} color={p.faint} />
                    </Pressable>
                ) : (
                    <View style={styles.playlistGrid}>
                        {playlists.map((pl, i) => (
                            <PlaylistGridItem
                                key={pl.id}
                                pl={pl}
                                index={i}
                                onPress={() => nav.navigate('PlaylistDetail', { id: pl.id })}
                            />
                        ))}
                    </View>
                )}

                {history.length > 0 ? (
                    <>
                        <View style={styles.sectionHead}>
                            <T size={17} weight="800">最近播放</T>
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
                                            colors={PLAYLIST_GRADIENTS[idx % PLAYLIST_GRADIENTS.length] ?? ['#AAB4F4', '#7C8EE8']}
                                            style={[styles.historyCover, { alignItems: 'center', justifyContent: 'center' }]}
                                        >
                                            <Icon name="music" size={17} color="#FFFFFF" />
                                        </LinearGradient>
                                    )}
                                    <View style={{ flex: 1, marginLeft: 11 }}>
                                        <T size={14} weight="700" numberOfLines={1}>{item.title}</T>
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

            {/* 悬浮迷你播放器：随主题材质换肤 */}
            <View style={[styles.miniWrap, { bottom: onBack ? insets.bottom + 16 : insets.bottom + 82 }]} pointerEvents="box-none">
                <View
                    style={[
                        styles.mini,
                        {
                            borderWidth: 1,
                            borderColor: p.cardBorder ?? p.line,
                            backgroundColor:
                                p.themeId === 'frosted' || p.themeId === 'lightglass' || p.themeId === 'grayglass'
                                    ? 'transparent'
                                    : p.card,
                            ...(p.themeId === 'frosted' ? { boxShadow: '0 12px 26px rgba(2,14,28,0.34), inset 0 1px 0 rgba(255,255,255,0.22)' } : shadowFor(p)),
                        },
                    ]}
                >
                    {p.themeId === 'frosted' || p.themeId === 'lightglass' || p.themeId === 'grayglass' ? (
                        <LinearGradient
                            colors={
                                p.themeId === 'frosted'
                                    ? ['rgba(45,66,90,0.94)', 'rgba(30,48,70,0.94)']
                                    : p.themeId === 'lightglass'
                                      ? ['rgba(250,253,255,0.96)', 'rgba(230,242,249,0.94)']
                                      : ['rgba(255,255,255,0.64)', 'rgba(255,255,255,0.46)']
                            }
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={[StyleSheet.absoluteFill, { borderRadius: 26 }]}
                            pointerEvents="none"
                        />
                    ) : null}
                    <Pressable
                        style={styles.miniInfo}
                        onPress={() => nav.navigate(current ? 'MusicDetail' : 'SearchPage')}
                    >
                        {current?.artwork ? (
                            <Image source={{ uri: current.artwork }} style={styles.miniCover} />
                        ) : (
                            <LinearGradient
                                colors={['#F6CF72', '#E8895E', '#B570C8']}
                                style={[styles.miniCover, { alignItems: 'center', justifyContent: 'center' }]}
                            >
                                <Icon name="music" size={20} color="#FFFFFF" />
                            </LinearGradient>
                        )}
                        <View style={{ flex: 1, marginLeft: 11 }}>
                            <T size={14} weight="800" color={p.themeId === 'frosted' ? '#F7FBFE' : p.ink} numberOfLines={1}>
                                {current?.title || '还没有播放'}
                            </T>
                            <T size={11.5} color={p.themeId === 'frosted' ? 'rgba(238,247,253,0.72)' : p.ink2} numberOfLines={1} style={{ marginTop: 2 }}>
                                {current ? current.artist || '未知歌手' : '搜索一首喜欢的歌开始'}
                            </T>
                        </View>
                    </Pressable>
                    <Pressable
                        onPress={() => {
                            if (current) void player.togglePlayback().catch(() => {});
                            else nav.navigate('SearchPage');
                        }}
                        style={[
                            styles.miniPlay,
                            {
                                backgroundColor:
                                    p.themeId === 'frosted'
                                        ? 'rgba(250,253,255,0.95)'
                                        : p.themeId === 'lightglass'
                                          ? '#0E3A47'
                                          : p.themeId === 'minimal'
                                            ? '#FFFFFF'
                                            : p.accent,
                            },
                        ]}
                    >
                        <Icon
                            name={isPlaying ? 'pause' : 'play'}
                            size={19}
                            color={
                                p.themeId === 'frosted'
                                    ? '#102A43'
                                    : p.themeId === 'lightglass'
                                      ? '#F6FBFD'
                                      : p.themeId === 'minimal'
                                        ? '#111111'
                                        : accentForeground(p)
                            }
                            strokeWidth={2.2}
                        />
                    </Pressable>
                    <Pressable
                        onPress={() => {
                            if (current) void player.skipToNext().catch(() => {});
                        }}
                        style={styles.miniNext}
                        hitSlop={8}
                    >
                        <Icon name="nexttrack" size={18} color={p.themeId === 'frosted' ? '#F4F9FC' : p.ink2} strokeWidth={2} />
                    </Pressable>
                    <View style={[styles.miniTrack, { backgroundColor: p.themeId === 'frosted' ? 'rgba(255,255,255,0.22)' : p.line }]}>
                        <View
                            style={[
                                styles.miniFill,
                                {
                                    width: `${Math.round(ratio * 100)}%`,
                                    backgroundColor: p.themeId === 'frosted' ? '#F5FAFD' : p.themeId === 'minimal' ? '#111111' : p.accent,
                                },
                            ]}
                        />
                    </View>
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    head: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingTop: 6,
        paddingBottom: 12,
    },
    headBtn: {
        width: 38,
        height: 38,
        borderRadius: 19,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    search: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 48,
        borderRadius: 18,
        borderWidth: 1,
        paddingLeft: 14,
        paddingRight: 7,
    },
    searchGo: {
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    quickRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
    quickWrap: { flex: 1 },
    quick: {
        borderRadius: 22,
        padding: 13,
        height: 104,
        overflow: 'hidden',
    },
    quickOrb: {
        position: 'absolute',
        width: 72,
        height: 72,
        borderRadius: 36,
        backgroundColor: 'rgba(255,255,255,0.16)',
        right: -22,
        top: -22,
    },
    quickIcon: {
        width: 36,
        height: 36,
        borderRadius: 13,
        backgroundColor: 'rgba(255,255,255,0.22)',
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
    plTitle: { marginTop: 8, textAlign: 'center', alignSelf: 'stretch' },
    plCover: {
        width: '100%',
        height: 118,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    plRing: {
        position: 'absolute',
        width: 118,
        height: 118,
        borderRadius: 59,
        borderWidth: 14,
        borderColor: 'rgba(255,255,255,0.14)',
        right: -34,
        bottom: -42,
    },
    plRingSm: {
        position: 'absolute',
        width: 34,
        height: 34,
        borderRadius: 17,
        borderWidth: 1.5,
        borderColor: 'rgba(255,255,255,0.28)',
        left: 14,
        top: 14,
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
    miniWrap: { position: 'absolute', left: 14, right: 14 },
    mini: {
        borderRadius: 26,
        padding: 12,
        flexDirection: 'row',
        alignItems: 'center',
        overflow: 'hidden',
        shadowColor: '#12141F',
        shadowOpacity: 0.34,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
        elevation: 9,
    },
    miniDecor: {
        position: 'absolute',
        width: 120,
        height: 120,
        borderRadius: 60,
        backgroundColor: 'rgba(255,255,255,0.05)',
        right: -32,
        top: -56,
    },
    miniInfo: { flex: 1, flexDirection: 'row', alignItems: 'center' },
    miniCover: { width: 44, height: 44, borderRadius: 22 },
    miniPlay: {
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: '#F6CF72',
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 8,
    },
    miniNext: { marginLeft: 10, marginRight: 4 },
    miniTrack: {
        position: 'absolute',
        left: 24,
        right: 24,
        bottom: 5,
        height: 2,
        borderRadius: 1,
        backgroundColor: 'rgba(255,255,255,0.1)',
        overflow: 'hidden',
    },
    miniFill: { height: 2, backgroundColor: '#F6CF72' },
});