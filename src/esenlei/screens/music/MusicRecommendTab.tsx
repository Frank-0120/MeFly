import { useNavigation } from '@react-navigation/native';
import { useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from 'react';
import {
    ActivityIndicator,
    Image,
    Modal,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    View,
    useWindowDimensions,
} from 'react-native';

import {
    defaultRecommendTagOf,
    usePluginsWithMethods,
    type Plugin,
    type PluginMethodName,
} from '@/core/plugin';
import { Icon } from '@/esenlei/icons';
import {
    musicSourceName,
    sortMusicSourcePlugins,
} from '@/esenlei/musicSourceOrder';
import { accentForeground, shadowFor, usePalette } from '@/esenlei/theme';
import { T } from '@/esenlei/ui';
import { stash } from '@/infra/stash';
import { useRecommendPlaylists } from '@/pages/recommendPlaylists/hooks/useRecommendPlaylists';
import { useRecommendTags } from '@/pages/recommendPlaylists/hooks/useRecommendTags';
import { useSelectedRecommendTag } from '@/pages/recommendPlaylists/hooks/useSelectedRecommendTag';
import { useTopLists } from '@/pages/topList/hooks/useTopLists';
import { mediaKey } from '@/utils/media';

import type { PlaylistItemBase, RecommendTag } from '@/types';

const RECOMMEND_METHODS: readonly PluginMethodName[] = [
    'getRecommendPlaylistsByTag',
];
const TOPLIST_METHODS: readonly PluginMethodName[] = [
    'getTopLists',
    'getTopListDetail',
];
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
const EMPTY_ITEMS: readonly PlaylistItemBase[] = [];

type Palette = ReturnType<typeof usePalette>;
type PickerAnchor = { x: number; y: number; w: number; h: number };

function pickSinger(exclude?: string): string {
    const pool = exclude
        ? SEARCH_SINGERS.filter(s => s !== exclude)
        : SEARCH_SINGERS;
    return pool[Math.floor(Math.random() * pool.length)] ?? '周杰伦';
}

function formatCount(n: number | undefined): string {
    if (!n || n <= 0) return '';
    if (n >= 100000000) return `${(n / 100000000).toFixed(1)}亿`;
    if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
    return String(n);
}

function coverOf(item: PlaylistItemBase): string {
    return (item.artwork || item.coverImg || '').trim();
}

function titleOf(item: PlaylistItemBase): string {
    return (item.title || '').trim() || '未命名歌单';
}

function subtitleOf(item: PlaylistItemBase): string {
    const desc = (item.description || '').trim();
    const artist = (item.artist || '').trim();
    return desc || artist || '精选歌单';
}

function countBadge(item: PlaylistItemBase): string {
    if (item.playCount && item.playCount > 0)
        return formatCount(item.playCount);
    if (item.worksNum && item.worksNum > 0) return `${item.worksNum} 首`;
    return '';
}

function PickerPill({
    label,
    value,
    onPress,
    p,
}: {
    label: string;
    value: string;
    onPress: (anchor: PickerAnchor) => void;
    p: Palette;
}) {
    const ref = useRef<any>(null);
    return (
        <Pressable
            ref={ref}
            onPress={() => {
                ref.current?.measureInWindow(
                    (x: number, y: number, w: number, h: number) =>
                        onPress({ x, y, w, h }),
                );
            }}
            style={({ pressed }) => [
                styles.pickerPill,
                {
                    backgroundColor: p.card,
                    borderColor: p.cardBorder ?? p.line,
                },
                pressed && { opacity: 0.82 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`${label}：${value}`}
        >
            <T size={10.5} weight="600" color={p.muted}>
                {label}
            </T>
            <T
                size={12.5}
                weight="800"
                color={p.ink}
                numberOfLines={1}
                style={{ marginLeft: 7, maxWidth: 150 }}
            >
                {value}
            </T>
            <View style={{ marginLeft: 3 }}>
                <Icon
                    name="chevronDown"
                    size={13}
                    color={p.muted}
                    strokeWidth={2.2}
                />
            </View>
        </Pressable>
    );
}

/** 顶部胶囊下拉面板：紧贴胶囊下方展开，选项多时在面板内滚动 */
function PickerMenu({
    anchor,
    title,
    options,
    activeId,
    onPick,
    onClose,
    p,
}: {
    anchor: PickerAnchor | null;
    title: string;
    options: readonly { id: string; label: string }[];
    activeId?: string;
    onPick: (id: string) => void;
    onClose: () => void;
    p: Palette;
}) {
    const { width: winW, height: winH } = useWindowDimensions();
    const menuW = Math.min(268, winW - 24);
    const menuH = Math.min(360, options.length * 44 + 16);
    const left = anchor
        ? Math.max(12, Math.min(anchor.x, winW - menuW - 12))
        : 12;
    const belowTop = anchor ? anchor.y + anchor.h + 6 : 0;
    const placeBelow = !anchor ? true : belowTop + menuH <= winH - 16;
    const menuPos = anchor
        ? placeBelow
            ? { top: belowTop }
            : { bottom: Math.max(16, winH - anchor.y + 6) }
        : { top: 0 };
    return (
        <Modal
            visible={!!anchor}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <View style={styles.menuMask}>
                <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={onClose}
                    accessibilityLabel="收起选择菜单"
                />
                {anchor ? (
                    <View
                        style={[
                            styles.menuCard,
                            menuPos,
                            {
                                left,
                                width: menuW,
                                maxHeight: 360,
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                                ...shadowFor(p),
                            },
                        ]}
                        accessibilityLabel={`选择${title}`}
                    >
                        <ScrollView
                            showsVerticalScrollIndicator={false}
                            contentContainerStyle={styles.menuList}
                        >
                            {options.map(opt => {
                                const active = opt.id === activeId;
                                return (
                                    <Pressable
                                        key={opt.id}
                                        onPress={() => onPick(opt.id)}
                                        style={[
                                            styles.menuOption,
                                            active && {
                                                backgroundColor: p.accentSoft,
                                            },
                                        ]}
                                    >
                                        <T
                                            size={13}
                                            weight={active ? '800' : '600'}
                                            color={active ? p.accent : p.ink2}
                                            numberOfLines={1}
                                            style={{ flex: 1 }}
                                        >
                                            {opt.label}
                                        </T>
                                        {active ? (
                                            <Icon
                                                name="check"
                                                size={15}
                                                color={p.accent}
                                                strokeWidth={2.4}
                                            />
                                        ) : null}
                                    </Pressable>
                                );
                            })}
                        </ScrollView>
                    </View>
                ) : null}
            </View>
        </Modal>
    );
}
function TopSection({
    plugin,
    p,
    onOpen,
}: {
    plugin: Plugin;
    p: Palette;
    onOpen: (item: PlaylistItemBase) => void;
}) {
    return (
        <TopSectionInner
            key={`${plugin.platform}_${plugin.hash}`}
            plugin={plugin}
            p={p}
            onOpen={onOpen}
        />
    );
}

function TopSectionInner({
    plugin,
    p,
    onOpen,
}: {
    plugin: Plugin;
    p: Palette;
    onOpen: (item: PlaylistItemBase) => void;
}) {
    const { data, isLoading, isError, isFetching, refetch } =
        useTopLists(plugin);
    const items = useMemo<readonly PlaylistItemBase[]>(() => {
        const seen = new Set<string>();
        const out: PlaylistItemBase[] = [];
        for (const group of data ?? []) {
            for (const item of group.data ?? []) {
                if (!item) continue;
                const key = mediaKey(item);
                if (!seen.has(key)) {
                    seen.add(key);
                    out.push(item);
                }
            }
        }
        return out;
    }, [data]);

    return (
        <View style={styles.topSection}>
            <View style={styles.sectionHead}>
                <View style={{ flex: 1 }}>
                    <T size={18} weight="800" color={p.ink}>
                        排行榜
                    </T>
                    <View style={styles.subRow}>
                        <View
                            style={[
                                styles.liveDot,
                                { backgroundColor: p.accent },
                            ]}
                        />
                        <T size={10.5} color={p.muted}>
                            热歌 · 飙升 · 新歌 · 实时更新
                        </T>
                    </View>
                </View>
            </View>
            {isLoading ? (
                <View style={styles.topSkeletonRow}>
                    {[0, 1, 2].map(i => (
                        <View key={i} style={styles.topSkeletonItem}>
                            <View
                                style={[
                                    styles.topSkeletonCover,
                                    {
                                        backgroundColor: p.surface2,
                                        borderColor: p.cardBorder ?? p.line,
                                    },
                                ]}
                            />
                            <View
                                style={[
                                    styles.skeletonLine,
                                    {
                                        backgroundColor: p.surface2,
                                        marginTop: 8,
                                        width: '78%',
                                    },
                                ]}
                            />
                        </View>
                    ))}
                </View>
            ) : isError && items.length === 0 ? (
                <View
                    style={[
                        styles.inlineErr,
                        {
                            backgroundColor: p.card,
                            borderColor: p.cardBorder ?? p.line,
                        },
                    ]}
                >
                    <T size={12} color={p.muted} style={{ flex: 1 }}>
                        排行榜加载失败，可能是网络或音乐源问题
                    </T>
                    <Pressable
                        onPress={() => void refetch()}
                        disabled={isFetching}
                        style={[
                            styles.inlineRetry,
                            {
                                backgroundColor: p.surface2,
                                borderColor: p.cardBorder ?? p.line,
                            },
                        ]}
                    >
                        <T size={11.5} weight="800" color={p.ink}>
                            {isFetching ? '重试中…' : '重试'}
                        </T>
                    </Pressable>
                </View>
            ) : items.length === 0 ? (
                <View
                    style={[
                        styles.inlineEmpty,
                        {
                            backgroundColor: p.surface2,
                            borderColor: p.cardBorder ?? p.line,
                        },
                    ]}
                >
                    <T size={12} color={p.muted}>
                        这个音乐源暂时没有榜单数据，下拉刷新试试
                    </T>
                </View>
            ) : (
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.topRow}
                >
                    {items.map(item => {
                        const uri = coverOf(item);
                        return (
                            <Pressable
                                key={mediaKey(item)}
                                onPress={() => onOpen(item)}
                                style={({ pressed }) => [
                                    styles.topCard,
                                    pressed && { opacity: 0.86 },
                                ]}
                            >
                                <View
                                    style={[
                                        styles.topCover,
                                        {
                                            backgroundColor: p.surface2,
                                            borderColor: p.cardBorder ?? p.line,
                                        },
                                    ]}
                                >
                                    <LinearGradient
                                        colors={[p.accentSoft, p.surface2]}
                                        start={{ x: 0, y: 0 }}
                                        end={{ x: 1, y: 1 }}
                                        style={StyleSheet.absoluteFill}
                                    />
                                    <Icon
                                        name="star"
                                        size={26}
                                        color={p.accent}
                                        strokeWidth={1.6}
                                    />
                                    {uri ? (
                                        <Image
                                            source={{ uri }}
                                            style={StyleSheet.absoluteFill}
                                            resizeMode="cover"
                                        />
                                    ) : null}
                                </View>
                                <T
                                    size={12}
                                    weight="700"
                                    color={p.ink}
                                    numberOfLines={2}
                                    style={{ marginTop: 8, lineHeight: 16 }}
                                >
                                    {titleOf(item)}
                                </T>
                            </Pressable>
                        );
                    })}
                </ScrollView>
            )}
        </View>
    );
}

function RecommendBlock({
    plugin,
    p,
    width,
    onOpen,
    registerLoadMore,
}: {
    plugin: Plugin;
    p: Palette;
    width: number;
    onOpen: (item: PlaylistItemBase) => void;
    registerLoadMore: (fn: () => void) => void;
}) {
    return (
        <RecommendBlockInner
            key={`${plugin.platform}_${plugin.hash}`}
            plugin={plugin}
            p={p}
            width={width}
            onOpen={onOpen}
            registerLoadMore={registerLoadMore}
        />
    );
}

function RecommendBlockInner({
    plugin,
    p,
    width,
    onOpen,
    registerLoadMore,
}: {
    plugin: Plugin;
    p: Palette;
    width: number;
    onOpen: (item: PlaylistItemBase) => void;
    registerLoadMore: (fn: () => void) => void;
}) {
    const tagsQuery = useRecommendTags(plugin);
    const { pinnedTags, selectedTag, selectTag } = useSelectedRecommendTag(
        plugin.platform,
        tagsQuery.data,
    );
    const defaultTag = useMemo(() => defaultRecommendTagOf(plugin), [plugin]);
    const listTag = selectedTag ?? (tagsQuery.data ? defaultTag : undefined);
    const listQuery = useRecommendPlaylists(plugin, listTag);
    const {
        data: listData,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        isFetchNextPageError,
        isFetching,
        refetch: refetchList,
        isLoading,
        isError: isListError,
    } = listQuery;
    const items = useMemo<readonly PlaylistItemBase[]>(() => {
        const pages = listData?.pages;
        if (!pages) return EMPTY_ITEMS;
        const seen = new Set<string>();
        const out: PlaylistItemBase[] = [];
        for (const page of pages) {
            for (const item of page?.data ?? []) {
                if (!item) continue;
                const key = mediaKey(item);
                if (!seen.has(key)) {
                    seen.add(key);
                    out.push(item);
                }
            }
        }
        return out;
    }, [listData]);

    const allTags = useMemo<RecommendTag[]>(() => {
        const seen = new Set<string>();
        const out: RecommendTag[] = [];
        if (defaultTag && !seen.has(defaultTag.id)) {
            seen.add(defaultTag.id);
            out.push(defaultTag);
        }
        for (const tag of pinnedTags) {
            if (!seen.has(tag.id)) {
                seen.add(tag.id);
                out.push(tag);
            }
        }
        for (const group of tagsQuery.data?.data ?? []) {
            for (const tag of group.data ?? []) {
                if (tag && !seen.has(tag.id)) {
                    seen.add(tag.id);
                    out.push(tag);
                }
            }
        }
        return out;
    }, [defaultTag, pinnedTags, tagsQuery.data]);

    const [tagMenu, setTagMenu] = useState<PickerAnchor | null>(null);
    const currentTagLabel =
        (listTag?.title || listTag?.id || '选择分类').trim() || '分类';
    const [refreshing, setRefreshing] = useState(false);
    const refreshBlock = useCallback(async () => {
        if (refreshing) return;
        setRefreshing(true);
        try {
            await Promise.all([
                tagsQuery.refetch().catch(() => undefined),
                refetchList().catch(() => undefined),
            ]);
        } finally {
            setRefreshing(false);
        }
    }, [refreshing, tagsQuery, refetchList]);

    const loadNext = useCallback(() => {
        if (!hasNextPage || isFetchingNextPage || isFetchNextPageError) return;
        void fetchNextPage({ cancelRefetch: false }).catch(() => {});
    }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

    useEffect(() => {
        registerLoadMore(loadNext);
        return () => registerLoadMore(() => {});
    }, [registerLoadMore, loadNext]);

    // 至少先凑满 6 个（插件一页可能只给 4 个）；最多自动补 3 页，避免异常插件空转
    const pageCount = listData?.pages.length ?? 0;
    useEffect(() => {
        if (
            !hasNextPage ||
            isFetchingNextPage ||
            isFetching ||
            isFetchNextPageError
        )
            return;
        if (items.length >= 6 || pageCount >= 4) return;
        void fetchNextPage({ cancelRefetch: false }).catch(() => {});
    }, [
        items.length,
        pageCount,
        hasNextPage,
        isFetchingNextPage,
        isFetching,
        isFetchNextPageError,
        fetchNextPage,
    ]);

    const cellW = Math.max(120, Math.floor((width - 36 - 12) / 2));
    // 失败后重试耗尽时 TanStack Query 的 isLoadingError 会变回 false（isError 仍为 true），
    // 这里统一按 isError + 无数据判断，避免失败后误显示成「空分类 / 没有推荐歌单」卡住
    const tagsFailed = tagsQuery.isError && !listTag;

    let grid: ReactNode;
    if (isLoading || (tagsQuery.isLoading && !listTag)) {
        grid = (
            <View style={styles.grid}>
                {[0, 1, 2, 3].map(i => (
                    <View
                        key={i}
                        style={[
                            styles.plCard,
                            styles.skeletonCard,
                            {
                                width: cellW,
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                            },
                        ]}
                    >
                        <View
                            style={[
                                styles.skeletonCover,
                                { backgroundColor: p.surface2 },
                            ]}
                        />
                        <View
                            style={[
                                styles.skeletonLine,
                                { backgroundColor: p.surface2, width: '72%' },
                            ]}
                        />
                        <View
                            style={[
                                styles.skeletonLine,
                                {
                                    backgroundColor: p.surface2,
                                    width: '48%',
                                    marginTop: 6,
                                },
                            ]}
                        />
                    </View>
                ))}
            </View>
        );
    } else if (tagsFailed) {
        grid = (
            <View
                style={[
                    styles.inlineErr,
                    {
                        backgroundColor: p.card,
                        borderColor: p.cardBorder ?? p.line,
                    },
                ]}
            >
                <T size={12} color={p.muted} style={{ flex: 1 }}>
                    推荐分类加载失败，可能是网络或音乐源问题
                </T>
                <Pressable
                    onPress={() => void tagsQuery.refetch()}
                    disabled={tagsQuery.isFetching}
                    style={[
                        styles.inlineRetry,
                        {
                            backgroundColor: p.surface2,
                            borderColor: p.cardBorder ?? p.line,
                        },
                    ]}
                >
                    <T size={11.5} weight={800} color={p.ink}>
                        {tagsQuery.isFetching ? '重试中…' : '重试'}
                    </T>
                </Pressable>
            </View>
        );
    } else if (!listTag) {
        grid = (
            <View
                style={[
                    styles.inlineEmpty,
                    {
                        backgroundColor: p.surface2,
                        borderColor: p.cardBorder ?? p.line,
                    },
                ]}
            >
                <T size={12} color={p.muted}>
                    这个音乐源没有可用的推荐分类
                </T>
            </View>
        );
    } else if (isListError && items.length === 0) {
        grid = (
            <View
                style={[
                    styles.inlineErr,
                    {
                        backgroundColor: p.card,
                        borderColor: p.cardBorder ?? p.line,
                    },
                ]}
            >
                <T size={12} color={p.muted} style={{ flex: 1 }}>
                    推荐歌单加载失败，可能是网络或音乐源问题
                </T>
                <Pressable
                    onPress={() => void refetchList()}
                    disabled={isFetching}
                    style={[
                        styles.inlineRetry,
                        {
                            backgroundColor: p.surface2,
                            borderColor: p.cardBorder ?? p.line,
                        },
                    ]}
                >
                    <T size={11.5} weight={800} color={p.ink}>
                        {isFetching ? '重试中…' : '重试'}
                    </T>
                </Pressable>
            </View>
        );
    } else if (items.length === 0) {
        grid = (
            <View
                style={[
                    styles.inlineErr,
                    {
                        backgroundColor: p.card,
                        borderColor: p.cardBorder ?? p.line,
                    },
                ]}
            >
                <T size={12} color={p.muted} style={{ flex: 1 }}>
                    这个分类暂时没有推荐歌单
                </T>
                <Pressable
                    onPress={() => void refreshBlock()}
                    style={[
                        styles.inlineRetry,
                        {
                            backgroundColor: p.surface2,
                            borderColor: p.cardBorder ?? p.line,
                        },
                    ]}
                >
                    <T size={11.5} weight={800} color={p.ink}>
                        换一批
                    </T>
                </Pressable>
            </View>
        );
    } else {
        grid = (
            <View style={styles.grid}>
                {items.map(item => {
                    const uri = coverOf(item);
                    const badge = countBadge(item);
                    return (
                        <Pressable
                            key={mediaKey(item)}
                            onPress={() => onOpen(item)}
                            style={({ pressed }) => [
                                styles.plCard,
                                {
                                    width: cellW,
                                    backgroundColor: p.card,
                                    borderColor: p.cardBorder ?? p.line,
                                    ...shadowFor(p),
                                },
                                pressed && { opacity: 0.88 },
                            ]}
                        >
                            <View
                                style={[
                                    styles.plCover,
                                    { backgroundColor: p.surface2 },
                                ]}
                            >
                                <LinearGradient
                                    colors={[p.accentSoft, p.surface2]}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={StyleSheet.absoluteFill}
                                />
                                <Icon
                                    name="music"
                                    size={28}
                                    color={p.accent}
                                    strokeWidth={1.7}
                                />
                                {uri ? (
                                    <Image
                                        source={{ uri }}
                                        style={StyleSheet.absoluteFill}
                                        resizeMode="cover"
                                    />
                                ) : null}
                                {badge ? (
                                    <View style={styles.plBadge}>
                                        <Icon
                                            name="play"
                                            size={8}
                                            color="#FFFFFF"
                                            strokeWidth={2.4}
                                        />
                                        <T
                                            size={9}
                                            weight="700"
                                            color="#FFFFFF"
                                            style={{ marginLeft: 3 }}
                                        >
                                            {badge}
                                        </T>
                                    </View>
                                ) : null}
                            </View>
                            <T
                                size={13}
                                weight="700"
                                color={p.ink}
                                numberOfLines={1}
                                style={{ marginTop: 8 }}
                            >
                                {titleOf(item)}
                            </T>
                            <T
                                size={10.5}
                                color={p.muted}
                                numberOfLines={1}
                                style={{ marginTop: 2 }}
                            >
                                {subtitleOf(item)}
                            </T>
                        </Pressable>
                    );
                })}
            </View>
        );
    }

    return (
        <>
            <View style={{ marginTop: 8 }}>
                <View style={styles.sectionHead}>
                    <View style={{ flex: 1 }}>
                        <T size={18} weight="800" color={p.ink}>
                            推荐歌单
                        </T>
                        <View style={styles.subRow}>
                            <View
                                style={[
                                    styles.liveDot,
                                    { backgroundColor: p.accent },
                                ]}
                            />
                            <T size={10.5} color={p.muted}>
                                实时热门 · 刚刚更新
                            </T>
                        </View>
                    </View>
                </View>

                {allTags.length > 0 ? (
                    <View style={styles.filterRow}>
                        <PickerPill
                            label="分类"
                            value={currentTagLabel}
                            onPress={a => setTagMenu(a)}
                            p={p}
                        />
                    </View>
                ) : null}

                {grid}

                {isFetchingNextPage ? (
                    <View style={styles.footer}>
                        <ActivityIndicator size="small" color={p.accent} />
                        <T size={11} color={p.muted} style={{ marginLeft: 7 }}>
                            正在加载更多…
                        </T>
                    </View>
                ) : isFetchNextPageError ? (
                    <Pressable onPress={loadNext} style={styles.footer}>
                        <T size={11.5} weight={700} color={p.muted}>
                            加载失败 · 点击重试
                        </T>
                    </Pressable>
                ) : !hasNextPage && items.length > 0 ? (
                    <View style={styles.footer}>
                        <T size={10.5} color={p.faint}>
                            已经到底了 · 下拉刷新
                        </T>
                    </View>
                ) : null}
            </View>
            <PickerMenu
                anchor={tagMenu}
                title="推荐歌单分类"
                options={allTags.map(tag => ({
                    id: tag.id,
                    label: (tag.title || tag.id).trim() || '分类',
                }))}
                activeId={listTag?.id}
                onPick={id => {
                    const tag = allTags.find(t => t.id === id);
                    if (tag) selectTag(tag);
                    setTagMenu(null);
                }}
                onClose={() => setTagMenu(null)}
                p={p}
            />
        </>
    );
}

export function MusicRecommendTab({ active }: { active: boolean }) {
    const p = usePalette();
    const { width } = useWindowDimensions();
    const nav = useNavigation<any>();
    const qc = useQueryClient();
    const [searchSinger, setSearchSinger] = useState(() => pickSinger());
    const wasActiveRef = useRef(false);
    const loadMoreRef = useRef<() => void>(() => {});
    const registerLoadMore = useCallback((fn: () => void) => {
        loadMoreRef.current = fn;
    }, []);

    useEffect(() => {
        if (!active) {
            wasActiveRef.current = false;
            return;
        }
        // 首次激活也刷新一次：插件列表/推荐/榜单数据即时过期，避免切到推荐页停在旧缓存或失败态
        if (!wasActiveRef.current) {
            setSearchSinger(prev => pickSinger(prev));
            void qc.invalidateQueries({ queryKey: ['plugin'] });
        }
        wasActiveRef.current = true;
    }, [active, qc]);

    const allRecommend = usePluginsWithMethods(RECOMMEND_METHODS);
    const recommendSources = useMemo(
        () =>
            allRecommend.filter(
                pl =>
                    pl.supportedMethods.has('getRecommendPlaylistTags') ||
                    defaultRecommendTagOf(pl) !== undefined,
            ),
        [allRecommend],
    );
    const topSources = usePluginsWithMethods(TOPLIST_METHODS);

    const allSources = useMemo(() => {
        const seen = new Set<string>();
        const out: Plugin[] = [];
        for (const pl of [...recommendSources, ...topSources]) {
            if (seen.has(pl.platform)) continue;
            seen.add(pl.platform);
            out.push(pl);
        }
        return sortMusicSourcePlugins(out);
    }, [recommendSources, topSources]);

    const [sourceId, setSourceId] = useState<string>();
    const [sourceMenu, setSourceMenu] = useState<PickerAnchor | null>(null);
    useEffect(() => {
        if (sourceId && !allSources.some(pl => pl.platform === sourceId))
            setSourceId(undefined);
    }, [allSources, sourceId]);

    // 排行榜与推荐歌单共用顶部下拉选中的音乐源，避免多排横向分类 chips 误触
    const activeSource =
        allSources.find(pl => pl.platform === sourceId) ?? allSources[0];
    const recPlugin = activeSource
        ? recommendSources.find(pl => pl.platform === activeSource.platform)
        : undefined;
    const topPlugin = activeSource
        ? topSources.find(pl => pl.platform === activeSource.platform)
        : undefined;

    const [refreshing, setRefreshing] = useState(false);
    const refreshAll = useCallback(async () => {
        if (refreshing) return;
        setRefreshing(true);
        try {
            await qc.refetchQueries({ queryKey: ['plugin'], type: 'active' });
        } finally {
            setRefreshing(false);
        }
    }, [qc, refreshing]);

    const openPlaylist = useCallback(
        (item: PlaylistItemBase) => {
            const ticket = stash(item);
            nav.navigate('PluginPlaylistDetail', { ticket });
        },
        [nav],
    );
    const openTopList = useCallback(
        (item: PlaylistItemBase) => {
            const ticket = stash(item);
            nav.navigate('TopListDetail', { ticket });
        },
        [nav],
    );

    const onScroll = (e: {
        nativeEvent: {
            contentOffset: { y: number };
            layoutMeasurement: { height: number };
            contentSize: { height: number };
        };
    }) => {
        const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
        if (
            contentOffset.y + layoutMeasurement.height >=
            contentSize.height - 420
        ) {
            loadMoreRef.current();
        }
    };

    const noneSource = allSources.length === 0;

    return (
        <>
            <ScrollView
                style={{ flex: 1 }}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{
                    paddingHorizontal: 18,
                    paddingBottom: 205,
                }}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => void refreshAll()}
                        tintColor={p.muted}
                        colors={[p.accent]}
                        progressBackgroundColor={p.card}
                    />
                }
                onScroll={onScroll}
                scrollEventThrottle={120}
                onMomentumScrollEnd={onScroll}
            >
                <Pressable
                    onPress={() => nav.navigate('SearchPage')}
                    style={[
                        styles.search,
                        {
                            backgroundColor: p.card,
                            borderColor: p.cardBorder ?? p.line,
                            ...shadowFor(p),
                        },
                    ]}
                >
                    <Icon name="search" size={18} color={p.muted} />
                    <T
                        size={14}
                        color={p.muted}
                        style={{ flex: 1, marginLeft: 8 }}
                    >
                        {searchSinger}
                    </T>
                    <View style={[styles.searchGo, { backgroundColor: p.ink }]}>
                        <Icon
                            name="next"
                            size={13}
                            color={p.bg}
                            strokeWidth={2.4}
                        />
                    </View>
                </Pressable>

                {noneSource ? (
                    <View
                        style={[
                            styles.noSource,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                                ...shadowFor(p),
                            },
                        ]}
                    >
                        <View
                            style={[
                                styles.noSourceIcon,
                                { backgroundColor: p.surface2 },
                            ]}
                        >
                            <Icon
                                name="plugins"
                                size={26}
                                color={p.accent}
                                strokeWidth={1.8}
                            />
                        </View>
                        <T
                            size={16}
                            weight="800"
                            color={p.ink}
                            style={{ marginTop: 14 }}
                        >
                            还没有可用的音乐源
                        </T>
                        <T
                            size={12}
                            color={p.muted}
                            style={{
                                marginTop: 8,
                                textAlign: 'center',
                                lineHeight: 19,
                            }}
                        >
                            添加音乐源后，这里会实时显示推荐歌单和排行榜；{'\n'}
                            公开版不内置音乐源内容。
                        </T>
                        <Pressable
                            onPress={() => nav.navigate('PluginManager')}
                            style={[
                                styles.noSourceBtn,
                                { backgroundColor: p.accent },
                            ]}
                        >
                            <T
                                size={13}
                                weight="800"
                                color={accentForeground(p)}
                            >
                                去添加音乐源
                            </T>
                        </Pressable>
                    </View>
                ) : (
                    <>
                        <View style={styles.sourceRow}>
                            <PickerPill
                                label="音乐源"
                                value={
                                    activeSource
                                        ? musicSourceName(activeSource.platform)
                                        : '选择音乐源'
                                }
                                onPress={a => setSourceMenu(a)}
                                p={p}
                            />
                        </View>

                        {topPlugin ? (
                            <TopSection
                                plugin={topPlugin}
                                p={p}
                                onOpen={openTopList}
                            />
                        ) : activeSource ? (
                            <View style={styles.topSection}>
                                <View style={styles.sectionHead}>
                                    <View style={{ flex: 1 }}>
                                        <T size={18} weight="800" color={p.ink}>
                                            排行榜
                                        </T>
                                        <View style={styles.subRow}>
                                            <View
                                                style={[
                                                    styles.liveDot,
                                                    {
                                                        backgroundColor:
                                                            p.accent,
                                                    },
                                                ]}
                                            />
                                            <T size={10.5} color={p.muted}>
                                                热歌 · 飙升 · 新歌 · 实时更新
                                            </T>
                                        </View>
                                    </View>
                                </View>
                                <View
                                    style={[
                                        styles.inlineEmpty,
                                        {
                                            backgroundColor: p.surface2,
                                            borderColor: p.cardBorder ?? p.line,
                                        },
                                    ]}
                                >
                                    <T size={12} color={p.muted}>
                                        当前音乐源「
                                        {musicSourceName(activeSource.platform)}
                                        」不支持排行榜，点上方音乐源切换试试
                                    </T>
                                </View>
                            </View>
                        ) : null}

                        {recPlugin ? (
                            <RecommendBlock
                                plugin={recPlugin}
                                p={p}
                                width={width}
                                onOpen={openPlaylist}
                                registerLoadMore={registerLoadMore}
                            />
                        ) : (
                            <View style={{ marginTop: 18 }}>
                                <View style={styles.sectionHead}>
                                    <T
                                        size={18}
                                        weight="800"
                                        color={p.ink}
                                        style={{ flex: 1 }}
                                    >
                                        推荐歌单
                                    </T>
                                </View>
                                <View
                                    style={[
                                        styles.inlineEmpty,
                                        {
                                            backgroundColor: p.surface2,
                                            borderColor: p.cardBorder ?? p.line,
                                        },
                                    ]}
                                >
                                    <T size={12} color={p.muted}>
                                        {activeSource
                                            ? `当前音乐源「${musicSourceName(
                                                  activeSource.platform,
                                              )}」不支持推荐歌单，换一个音乐源试试`
                                            : '当前没有支持推荐歌单的音乐源，添加更多音乐源后这里会自动出现'}
                                    </T>
                                </View>
                            </View>
                        )}
                    </>
                )}
            </ScrollView>
            <PickerMenu
                anchor={sourceMenu}
                title="音乐源"
                options={allSources.map(pl => ({
                    id: pl.platform,
                    label: musicSourceName(pl.platform),
                }))}
                activeId={activeSource?.platform}
                onPick={id => {
                    if (id !== activeSource?.platform) {
                        // 切源后让新源的榜单/推荐缓存全部即时重拉，避免旧源失败态或旧数据残留
                        void qc.invalidateQueries({ queryKey: ['plugin'] });
                    }
                    setSourceId(id);
                    setSourceMenu(null);
                }}
                onClose={() => setSourceMenu(null)}
                p={p}
            />
        </>
    );
}

const styles = StyleSheet.create({
    search: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 48,
        borderRadius: 18,
        borderWidth: 1,
        paddingLeft: 14,
        paddingRight: 7,
        marginTop: 4,
    },
    searchGo: {
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sourceRow: { marginTop: 12, flexDirection: 'row', alignItems: 'center' },
    filterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    pickerPill: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 34,
        borderRadius: 17,
        borderWidth: 1,
        paddingHorizontal: 12,
        maxWidth: '100%',
    },
    menuMask: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.2)',
    },
    menuCard: {
        position: 'absolute',
        borderRadius: 18,
        borderWidth: 1,
        overflow: 'hidden',
    },
    menuList: { paddingVertical: 6, paddingHorizontal: 6 },
    menuOption: {
        height: 44,
        borderRadius: 12,
        paddingHorizontal: 12,
        flexDirection: 'row',
        alignItems: 'center',
    },
    topSection: { marginTop: 16 },
    sectionHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 10,
    },
    subRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
    liveDot: { width: 5, height: 5, borderRadius: 3, marginRight: 5 },
    refreshBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        height: 32,
        paddingHorizontal: 11,
        borderRadius: 999,
        borderWidth: 1,
    },
    topRow: { gap: 12, paddingBottom: 2 },
    topCard: { width: 124 },
    topCover: {
        width: 124,
        height: 124,
        borderRadius: 20,
        borderWidth: 1,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
    },
    topSkeletonRow: { flexDirection: 'row', gap: 12 },
    topSkeletonItem: { width: 124 },
    topSkeletonCover: {
        width: 124,
        height: 124,
        borderRadius: 20,
        borderWidth: 1,
    },
    skeletonLine: { height: 10, borderRadius: 5 },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        rowGap: 14,
    },
    plCard: {
        borderRadius: 22,
        borderWidth: 1,
        padding: 8,
    },
    plCover: {
        width: '100%',
        aspectRatio: 1,
        borderRadius: 16,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
    },
    plBadge: {
        position: 'absolute',
        left: 8,
        bottom: 8,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(10,12,18,0.58)',
        borderRadius: 999,
        paddingHorizontal: 7,
        paddingVertical: 3,
    },
    skeletonCard: { height: 190 },
    skeletonCover: {
        width: '100%',
        aspectRatio: 1,
        borderRadius: 16,
        marginBottom: 10,
    },
    inlineErr: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 16,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingVertical: 10,
    },
    inlineRetry: {
        height: 30,
        paddingHorizontal: 12,
        borderRadius: 999,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 10,
    },
    inlineEmpty: {
        borderRadius: 16,
        borderWidth: 1,
        paddingHorizontal: 13,
        paddingVertical: 12,
    },
    footer: {
        height: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    noSource: {
        marginTop: 18,
        borderRadius: 26,
        borderWidth: 1,
        paddingHorizontal: 22,
        paddingVertical: 28,
        alignItems: 'center',
    },
    noSourceIcon: {
        width: 60,
        height: 60,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
    },
    noSourceBtn: {
        marginTop: 18,
        paddingHorizontal: 22,
        paddingVertical: 11,
        borderRadius: 999,
    },
});
