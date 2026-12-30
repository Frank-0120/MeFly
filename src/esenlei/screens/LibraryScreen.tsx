import { LinearGradient } from 'expo-linear-gradient';
import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Animated,
    BackHandler,
    Easing,
    Image,
    Keyboard,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    TextInput,
    useWindowDimensions,
    View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { IMG, coverForTitle, type CoverKey } from '../assets';
import {
    deleteLibrary,
    listLibrary,
    saveLibrary,
    useDbVersion,
    type LibraryItem,
    type LibraryKind,
} from '../db';
import { DOUBAN_IMAGE_HEADERS, searchDouban, type DoubanWork } from '../douban';
import { longPressHaptic } from '../feedback';
import { useTrn } from '../i18n';
import { Icon } from '../icons';
import { SkeletonGrid } from '../Skeleton';
import { accentForeground, SceneBackdrop, shadowFor, usePalette } from '../theme';
import { HomePageTitle, HomeTopBar, RoundButton, T } from '../ui';

type Editing = {
    title: string;
    creator: string;
    year: string;
    coverUrl: string;
    coverKey: CoverKey | null;
    tags: string;
    abstract: string;
    subtitle: string;
    externalRating: number | null;
    existing: LibraryItem | null;
};

function PosterImage({
    coverUrl,
    coverKey,
    title,
    style,
    radius = 16,
}: {
    coverUrl?: string;
    coverKey?: CoverKey | null;
    title: string;
    style?: any;
    radius?: number;
}) {
    const p = usePalette();
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        setFailed(false);
    }, [coverUrl]);
    if (coverUrl && !failed) {
        return (
            <Image
                source={{ uri: coverUrl, headers: DOUBAN_IMAGE_HEADERS }}
                style={[{ borderRadius: radius, backgroundColor: p.surface2 }, style]}
                resizeMode="cover"
                onError={() => setFailed(true)}
            />
        );
    }
    if (coverKey && IMG[coverKey]) {
        return (
            <Image
                source={IMG[coverKey]}
                style={[{ borderRadius: radius, backgroundColor: p.surface2 }, style]}
                resizeMode="cover"
            />
        );
    }
    return (
        <LinearGradient
            colors={p.mode === 'dark' ? ['#2B3040', '#3E3454'] : ['#E6EDF8', '#EFE4F8']}
            style={[{ borderRadius: radius, alignItems: 'center', justifyContent: 'center' }, style]}
        >
            <T size={24} weight="900" color={p.muted}>{title.trim().slice(0, 1) || '书'}</T>
        </LinearGradient>
    );
}

export function LibraryScreen({ initialKind, onBack }: { initialKind: LibraryKind; onBack?: () => void }) {
    const p = usePalette();
    const { trn } = useTrn();
    const dbVer = useDbVersion();
    const insets = useSafeAreaInsets();
    const { width: winWidth } = useWindowDimensions();
    const homeStyle = !!onBack;
    // 全部主题的分段胶囊统一跟随当前主题色，不再回落到旧暖棕渐变
    const themedPill = true;
    const cellW = Math.floor((winWidth - 36 - 20) / 3);
    const [kind, setKind] = useState<LibraryKind>(initialKind);
    const [query, setQuery] = useState('');
    const [results, setResults] = useState<DoubanWork[]>([]);
    const [searchedQuery, setSearchedQuery] = useState('');
    const [searching, setSearching] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState<Editing | null>(null);
    const [selecting, setSelecting] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [searchOpen, setSearchOpen] = useState(false);
    const [capsuleW, setCapsuleW] = useState(132);
    const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);
    const searchOpenRef = useRef(false);
    /** 搜索展开后的左边界 = 实测胶囊右边界 + 8dp，右侧固定 18dp 边距 */
    const homeSearchOpenWidth = Math.max(96, winWidth - 36 - capsuleW - 8);
    const searchWidth = useRef(new Animated.Value(38)).current;
    const reqSeq = useRef(0);
    const pressSuppressRef = useRef(false);

    useEffect(() => {
        setKind(initialKind);
        setQuery('');
        setResults([]);
        setSearchedQuery('');
        setError(null);
        setSelecting(false);
        setSelectedIds(new Set());
        searchOpenRef.current = false;
        setSearchOpen(false);
        searchWidth.stopAnimation();
        searchWidth.setValue(38);
         
    }, [initialKind]);

    const toggleSelect = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            if (next.size === 0) setSelecting(false);
            return next;
        });
    };
    const beginSelect = (id: string) => {
        longPressHaptic();
        pressSuppressRef.current = true;
        setTimeout(() => {
            pressSuppressRef.current = false;
        }, 450);
        setSelecting(true);
        setSelectedIds(new Set([id]));
    };
    const askDeleteSelected = () => {
        const ids = Array.from(selectedIds);
        if (ids.length === 0) return;
        Alert.alert('删除评价', `删除选中的 ${ids.length} 条评价？`, [
            { text: '取消', style: 'cancel' },
            {
                text: '删除',
                style: 'destructive',
                onPress: () => {
                    for (const id of ids) deleteLibrary(id);
                    setSelectedIds(new Set());
                    setSelecting(false);
                },
            },
        ]);
    };

    const all = useMemo(() => listLibrary(kind), [kind, dbVer]);
    // 同名不同作品（如不同年份 / 不同作者的电影或小说）必须分开保存，不能用标题单键覆盖
    const normKey = (value?: string | null) => (value ?? '').trim().toLowerCase();
    const bookKey = (title: string, creator?: string | null, year?: string | null) =>
        `${normKey(title)}|${normKey(creator)}|${normKey(year)}`;
    const ratedMap = useMemo(() => {
        const map: Record<string, LibraryItem> = {};
        for (const item of all) {
            const key = bookKey(item.title, item.creator, item.year);
            if (!map[key]) map[key] = item;
        }
        return map;
    }, [all]);
    const findRated = (w: { title: string; creator?: string | null; year?: string | null }): LibraryItem | null => {
        const exact = ratedMap[bookKey(w.title, w.creator, w.year)];
        if (exact) return exact;
        // 旧数据只有标题、缺少作者 / 年份时允许按标题兜底匹配；双方信息冲突时绝不误配
        return (
            all.find(
                item =>
                    normKey(item.title) === normKey(w.title) &&
                    (!normKey(item.creator) || !normKey(w.creator)) &&
                    (!normKey(item.year) || !normKey(w.year)),
            ) ?? null
        );
    };

    const isMovie = kind === 'movie';
    const ratedCount = all.length;

    const runSearch = async (raw?: string) => {
        const q = (raw ?? query).trim();
        if (!q) return;
        const seq = ++reqSeq.current;
        setQuery(q);
        setSearching(true);
        setError(null);
        setSearchedQuery(q);
        try {
            const list = await searchDouban(q, kind);
            if (seq !== reqSeq.current) return;
            setResults(list);
        } catch (e) {
            if (seq !== reqSeq.current) return;
            setResults([]);
            setError(e instanceof Error ? e.message : '搜索失败，请稍后重试');
        } finally {
            if (seq === reqSeq.current) setSearching(false);
        }
    };

    const switchKind = (next: LibraryKind) => {
        if (next === kind) return;
        reqSeq.current += 1;
        setKind(next);
        setQuery('');
        setResults([]);
        setSearchedQuery('');
        setError(null);
        setSearching(false);
        setSelecting(false);
        setSelectedIds(new Set());
        if (searchOpen) {
            searchOpenRef.current = false;
            setSearchOpen(false);
            searchWidth.stopAnimation();
            searchWidth.setValue(38);
        }
    };

    const workToEditing = (w: DoubanWork): Editing => {
        const existing = findRated(w);
        return {
            title: w.title,
            creator: w.creator,
            year: w.year,
            coverUrl: w.cover || existing?.cover_url || '',
            coverKey: coverForTitle(w.title),
            tags: w.tags,
            abstract: w.abstract,
            subtitle: w.subtitle,
            externalRating: w.rating,
            existing,
        };
    };

    /** 已评价记录 → 编辑面板（按记录 id 更新，避免同名作品互相覆盖） */
    const itemToEditing = (item: LibraryItem): Editing => ({
        title: item.title,
        creator: item.creator || '',
        year: item.year || '',
        coverUrl: item.cover_url || '',
        coverKey: coverForTitle(item.title),
        tags: item.tags || '',
        abstract: item.excerpt || '',
        subtitle: '',
        externalRating: null,
        existing: item,
    });

    const clearSearch = () => {
        reqSeq.current += 1;
        setQuery('');
        setResults([]);
        setSearchedQuery('');
        setError(null);
        setSearching(false);
    };

    const openSearch = () => {
        searchOpenRef.current = true;
        setSearchOpen(true);
        searchWidth.stopAnimation();
        Animated.timing(searchWidth, {
            toValue: winWidth - 36 - capsuleW - 8,
            duration: 300,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
        }).start();
    };

    const closeSearch = () => {
        searchOpenRef.current = false;
        clearSearch();
        setSearchOpen(false);
        searchInputRef.current?.blur();
        Keyboard.dismiss();
        searchWidth.stopAnimation();
        Animated.timing(searchWidth, {
            toValue: 38,
            duration: 260,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
        }).start();
    };

    useEffect(() => {
        if (!searchOpen) return;
        const kbSub = Keyboard.addListener('keyboardDidHide', () => {
            // 键盘收起（多数情况是系统返回键先收键盘）时同步收起搜索，避免还要再按一次返回
            if (searchOpenRef.current) closeSearch();
        });
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            closeSearch();
            return true;
        });
        return () => {
            kbSub.remove();
            sub.remove();
        };
         
    }, [searchOpen]);

    useEffect(() => {
        if (!searchOpen) return;
        searchWidth.stopAnimation();
        Animated.timing(searchWidth, {
            toValue: homeSearchOpenWidth,
            duration: 180,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
        }).start();
         
    }, [homeSearchOpenWidth, searchOpen]);

    const inSearch = searching || !!searchedQuery || !!error;
    const sectionTitle = inSearch ? '搜索结果' : isMovie ? '我的电影' : '我的小说';
    const countPill = (
        <View style={[styles.countPill, { backgroundColor: p.surface2 }]}>
            <Icon name="star" size={13} color={p.muted} />
            <T size={12} weight="600" color={p.muted} style={{ marginLeft: 4 }}>
                已评 {ratedCount} 部
            </T>
        </View>
    );

    return (
        <View style={{ flex: 1, backgroundColor: p.screenBg }}>
            {homeStyle ? (
                <>
                    <HomeTopBar onBack={onBack!} right={countPill} />
                    <HomePageTitle
                        title="书影"
                        subtitle="电影与图书 · 你看过的都在这里"
                        style={{ paddingBottom: 10 }}
                    />
                </>
            ) : (
                <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <T size={32} weight="500" color={p.ink} numberOfLines={1} style={{ lineHeight: 40, letterSpacing: -0.2 }}>
                            书影
                        </T>
                        {countPill}
                    </View>
                    <T size={12.5} color={p.muted} style={{ marginTop: 3, lineHeight: 18 }}>
                        电影与图书 · 你看过的都在这里
                    </T>
                </View>
            )}

            {selecting ? (
                <View style={styles.selectBar}>
                    <T size={13} weight={'800'} style={{ flex: 1 }}>已选 {selectedIds.size} 项</T>
                    <Pressable
                        onPress={() => setSelectedIds(new Set(all.map(x => x.id)))}
                        style={[styles.selectBtn, { backgroundColor: p.surface2 }]}
                    >
                        <T size={12} weight="700" color={p.ink2}>全选</T>
                    </Pressable>
                    <Pressable
                        onPress={() => {
                            setSelecting(false);
                            setSelectedIds(new Set());
                        }}
                        style={[styles.selectBtn, { backgroundColor: p.surface2 }]}
                    >
                        <T size={12} weight="700" color={p.ink2}>取消</T>
                    </Pressable>
                    <Pressable onPress={askDeleteSelected} style={[styles.selectBtn, { backgroundColor: p.dangerSoft }]}>
                        <T size={12} weight={'800'} color={p.danger}>删除</T>
                    </Pressable>
                </View>
            ) : null}

<View style={{ paddingHorizontal: 18 }}>
                <View style={styles.homeCtrlRow}>
                    <View
                        style={styles.homeCapsuleShadow}
                        onLayout={e => {
                            const w = Math.round(e.nativeEvent.layout.width);
                            if (w > 80 && w !== capsuleW) setCapsuleW(w);
                        }}
                    >
                        <LinearGradient
                            colors={
                                themedPill
                                    ? p.mode === 'dark'
                                        ? ['rgba(255,255,255,0.12)', 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0.09)']
                                        : ['rgba(255,255,255,0.62)', 'rgba(255,255,255,0.42)', 'rgba(255,255,255,0.34)']
                                    : p.mode === 'dark'
                                      ? ['#463A31', '#332A24', '#3D322B']
                                      : ['#FBF3EA', '#EFDFD2', '#DFC9B8']
                            }
                            start={{ x: 0, y: 0 }}
                            end={{ x: 0.9, y: 1 }}
                            style={[
                                styles.homeCapsule,
                                {
                                    borderColor: themedPill
                                        ? (p.cardBorder ?? p.line)
                                        : p.mode === 'dark'
                                          ? 'rgba(255,255,255,0.14)'
                                          : 'rgba(255,255,255,0.82)',
                                },
                            ]}
                        >
                            <View
                                pointerEvents="none"
                                style={[
                                    styles.homeCapsuleInner,
                                    {
                                        borderColor:
                                            p.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.48)',
                                    },
                                ]}
                            />
                            {(
                                [
                                    { id: 'movie' as const, label: '电影', icon: 'film' as const },
                                    { id: 'novel' as const, label: '小说', icon: 'book' as const },
                                ]
                            ).map(tab => {
                                const active = kind === tab.id;
                                const fg = themedPill
                                    ? active
                                        ? accentForeground(p)
                                        : p.ink2
                                    : active
                                      ? p.mode === 'dark'
                                          ? '#FFFFFF'
                                          : '#2A211B'
                                      : p.mode === 'dark'
                                        ? '#CBBFB4'
                                        : '#7C6757';
                                return (
                                    <Pressable
                                        key={tab.id}
                                        onPress={() => switchKind(tab.id)}
                                        style={styles.homeSegItem}
                                        accessibilityRole="button"
                                        accessibilityState={{ selected: active }}
                                    >
                                        {active ? (
                                            <LinearGradient
                                                colors={
                                                    themedPill
                                                        ? [p.accent, p.accent]
                                                        : p.mode === 'dark'
                                                          ? ['#54473E', '#40372F', '#352E28']
                                                          : ['#FFFFFF', '#FFF9F3', '#F5EAE0']
                                                }
                                                start={{ x: 0, y: 0 }}
                                                end={{ x: 0, y: 1 }}
                                                style={[
                                                    styles.homeSegActive,
                                                    {
                                                        borderColor: themedPill
                                                            ? (p.cardBorder ?? 'transparent')
                                                            : p.mode === 'dark'
                                                              ? 'rgba(255,255,255,0.16)'
                                                              : 'rgba(255,255,255,0.98)',
                                                        shadowOpacity: themedPill ? 0 : p.mode === 'dark' ? 0.34 : 0.26,
                                                    },
                                                ]}
                                            >
                                                {themedPill ? null : (
                                                    <View
                                                        pointerEvents="none"
                                                        style={[
                                                            styles.homeSegActiveGloss,
                                                            {
                                                                backgroundColor:
                                                                    p.mode === 'dark'
                                                                        ? 'rgba(255,255,255,0.10)'
                                                                        : 'rgba(255,255,255,0.78)',
                                                            },
                                                        ]}
                                                    />
                                                )}
                                            </LinearGradient>
                                        ) : null}
                                        <View style={styles.homeSegContent}>
                                            <Icon name={tab.icon} size={14} color={fg} strokeWidth={active ? 2.1 : 1.8} />
                                            <T size={13.5} weight={active ? '800' : '600'} color={fg} style={{ marginLeft: 5 }}>
                                                {tab.label}
                                            </T>
                                        </View>
                                    </Pressable>
                                );
                            })}
                        </LinearGradient>
                    </View>

                    <Animated.View
                        style={[
                            styles.homeSearchOuter,
                            {
                                width: searchWidth,
                                backgroundColor: p.card,
                                borderColor: p.mode === 'dark' ? p.line : 'rgba(20,20,22,0.06)',
                                ...shadowFor(p),
                            },
                        ]}
                    >
                        <View style={styles.homeSearchClip}>
                            {searchOpen ? (
                                <View style={styles.homeSearchInner}>
                                    <Icon name="search" size={15} color={p.muted} />
                                    <TextInput
                                        ref={searchInputRef}
                                        value={query}
                                        onChangeText={text => {
                                            setQuery(text);
                                            if (!text.trim() && searchedQuery) clearSearch();
                                        }}
                                        placeholder={trn('搜索')}
                                        placeholderTextColor={p.faint}
                                        style={[styles.homeSearchInput, { color: p.ink }]}
                                        returnKeyType="search"
                                        blurOnSubmit={false}
                                        onSubmitEditing={() => void runSearch()}
                                        autoFocus
                                    />
                                    <Pressable
                                        onPress={() => (query.trim() ? clearSearch() : closeSearch())}
                                        hitSlop={8}
                                        style={{ padding: 4 }}
                                    >
                                        <Icon name="close" size={14} color={p.muted} />
                                    </Pressable>
                                </View>
                            ) : (
                                <Pressable onPress={openSearch} style={styles.homeSearchBtn} accessibilityLabel="搜索">
                                    <Icon name="search" size={18} color={p.ink2} strokeWidth={2} />
                                </Pressable>
                            )}
                        </View>
                    </Animated.View>
                </View>
            </View>

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: insets.bottom + (homeStyle ? 112 : 154) }}
                keyboardShouldPersistTaps="handled"
                onScrollBeginDrag={() => {
                    if (searchOpen) closeSearch();
                }}
            >
                <View style={styles.sectionHead}>
                    <T size={17} weight="800">{sectionTitle}</T>
                    {inSearch && !searching ? (
                        <Pressable onPress={clearSearch} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <Icon name="back" size={12} color={p.muted} />
                            <T size={12} weight="600" color={p.muted} style={{ marginLeft: 3 }}>返回我的评价</T>
                        </Pressable>
                    ) : (
                        <T size={11.5} color={p.faint}>
                            {searching
                                ? '搜索中…'
                                : inSearch
                                  ? results.length > 0
                                    ? `${results.length} 个结果`
                                    : '0 个结果'
                                  : all.length > 0
                                    ? `共 ${all.length} 部 · 最近更新在前`
                                    : '还没有评价'}
                        </T>
                    )}
                </View>

                {inSearch ? (
                    searching ? (
                        <View style={{ paddingTop: 4 }}>
                            <SkeletonGrid count={6} columns={3} />
                        </View>
                    ) : error ? (
                        <View style={[styles.emptyCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                            <View style={[styles.emptyIcon, { backgroundColor: p.surface2 }]}>
                                <Icon name="info" size={24} color={p.muted} />
                            </View>
                            <T size={14} weight="700" style={{ marginTop: 10 }}>搜索没有成功</T>
                            <T size={12} color={p.muted} style={{ marginTop: 4, textAlign: 'center' }}>{error}</T>
                            <Pressable
                                onPress={() => void runSearch()}
                                style={[styles.retryBtn, { backgroundColor: p.ink }]}
                            >
                                <Icon name="refresh" size={14} color={p.bg} />
                                <T size={12.5} weight="700" color={p.bg} style={{ marginLeft: 5 }}>再试一次</T>
                            </Pressable>
                        </View>
                    ) : results.length === 0 ? (
                        <View style={[styles.emptyCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                            <View style={[styles.emptyIcon, { backgroundColor: p.surface2 }]}>
                                <Icon name={isMovie ? 'film' : 'book'} size={24} color={p.muted} />
                            </View>
                            <T size={14.5} weight="700" style={{ marginTop: 10 }}>
                                没有找到「{searchedQuery}」
                            </T>
                            <Pressable onPress={clearSearch} style={[styles.retryBtn, { backgroundColor: p.surface2 }]}>
                                <T size={12.5} weight="700" color={p.ink2}>返回我的评价</T>
                            </Pressable>
                        </View>
                    ) : (
                        <View style={styles.grid}>
                            {results.map(w => {
                                const item = findRated(w);
                                return (
                                    <Pressable
                                        key={w.id}
                                        onPress={() => setEditing(workToEditing(w))}
                                        style={({ pressed }) => [styles.cell, { width: cellW }, pressed && { opacity: 0.85 }]}
                                    >
                                        <View>
                                            <PosterImage
                                                coverUrl={w.cover}
                                                coverKey={coverForTitle(w.title)}
                                                title={w.title}
                                                style={{ width: cellW, height: Math.round(cellW / 0.7) }}
                                                radius={16}
                                            />
                                            {item ? (
                                                <View style={[styles.ratedBadge, { backgroundColor: p.ink }]}>
                                                    <T size={10} weight="800" color={p.bg}>
                                                        {item.rating != null ? `★ ${item.rating.toFixed(1)}` : '已评'}
                                                    </T>
                                                </View>
                                            ) : null}
                                        </View>
                                        <T size={12.5} weight="700" numberOfLines={1} style={{ marginTop: 7 }}>
                                            {w.title}
                                        </T>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3, height: 16 }}>
                                            <T size={10.5} color={item ? p.ink2 : p.muted} numberOfLines={1} style={{ flex: 1 }}>
                                                {item
                                                    ? item.review.trim()
                                                        ? '已评价 · 点击修改'
                                                        : item.status
                                                    : [w.creator, w.year].filter(Boolean).join(' · ') || (w.rating ? `豆瓣 ${w.rating} 分` : '')}
                                            </T>
                                        </View>
                                    </Pressable>
                                );
                            })}
                        </View>
                    )
                ) : all.length === 0 ? (
                    <View style={[styles.emptyCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                        <View style={[styles.emptyIcon, { backgroundColor: p.surface2 }]}>
                            <Icon name={isMovie ? 'film' : 'book'} size={24} color={p.muted} />
                        </View>
                        <T size={14.5} weight="700" style={{ marginTop: 10 }}>
                            {isMovie ? '还没有评价过电影' : '还没有评价过小说'}
                        </T>
                        <View style={styles.hintRow}>
                            {(isMovie ? ['盗梦空间', '奥本海默', '沙丘2'] : ['三体', '活着', '百年孤独']).map(example => (
                                <Pressable
                                    key={example}
                                    onPress={() => {
                                        setQuery(example);
                                        void runSearch(example);
                                    }}
                                    style={[styles.hintChip, { backgroundColor: p.surface2 }]}
                                >
                                    <T size={11.5} weight="600" color={p.muted}>{example}</T>
                                </Pressable>
                            ))}
                        </View>
                    </View>
                ) : (
                    <View style={styles.grid}>
                        {all.map(item => {
                            const picked = selectedIds.has(item.id);
                            return (
                            <Pressable
                                key={item.id}
                                onPress={() => {
                                    if (pressSuppressRef.current) return;
                                    if (selecting) toggleSelect(item.id);
                                    else setEditing(itemToEditing(item));
                                }}
                                onLongPress={() => {
                                    if (!selecting) beginSelect(item.id);
                                }}
                                delayLongPress={320}
                                style={({ pressed }) => [
                                    styles.cell,
                                    { width: cellW },
                                    picked && { transform: [{ scale: 1.05 }], zIndex: 3 },
                                    pressed && { opacity: 0.85 },
                                ]}
                            >
                                <View>
                                    <PosterImage
                                        coverUrl={item.cover_url}
                                        coverKey={coverForTitle(item.title)}
                                        title={item.title}
                                        style={{ width: cellW, height: Math.round(cellW / 0.7) }}
                                        radius={16}
                                    />
                                    <View style={[styles.ratedBadge, { backgroundColor: p.ink }]}>
                                        <T size={10} weight={'800'} color={p.bg}>
                                            {item.rating != null ? `★ ${item.rating.toFixed(1)}` : item.status || '已评'}
                                        </T>
                                    </View>
                                    {selecting ? (
                                        <View
                                            style={[
                                                styles.checkDot,
                                                {
                                                    backgroundColor: picked ? p.ink : 'rgba(255,255,255,0.94)',
                                                    borderColor: picked ? p.ink : 'rgba(20,20,22,0.55)',
                                                },
                                            ]}
                                        >
                                            {picked ? <Icon name="check" size={12} color={p.bg} strokeWidth={2.6} /> : null}
                                        </View>
                                    ) : null}
                                </View>
                                <T size={12.5} weight={'700'} numberOfLines={1} style={{ marginTop: 7 }}>
                                    {item.title}
                                </T>
                                <T size={10.5} color={item.creator || item.year ? p.ink2 : p.muted} numberOfLines={1} style={{ marginTop: 3 }}>
                                    {[item.creator, item.year].filter(Boolean).join(' · ') || item.status || (isMovie ? '电影' : '小说')}
                                </T>
                                <T
                                    size={10.5}
                                    weight={item.review.trim() ? '500' : '600'}
                                    color={item.review.trim() ? p.ink2 : p.muted}
                                    numberOfLines={2}
                                    style={{ marginTop: 4, lineHeight: 15, minHeight: 30 }}
                                >
                                    {item.review.trim() || '点击补写评价'}
                                </T>
                            </Pressable>
                            );
                        })}
                    </View>
                )}
            </ScrollView>

            <ReviewEditor kind={kind} editing={editing} onClose={() => setEditing(null)} />
        </View>
    );
}

function ReviewEditor({
    kind,
    editing,
    onClose,
}: {
    kind: LibraryKind;
    editing: Editing | null;
    onClose: () => void;
}) {
    const p = usePalette();
    const isMovie = kind === 'movie';
    const [rating, setRating] = useState(0);
    const [status, setStatus] = useState(isMovie ? '看过' : '读过');
    const [review, setReview] = useState('');

    // 每次打开都用传入的 existing 初始化：已评价列表按记录 id 编辑，搜索同名作品也不会串记录
    useEffect(() => {
        if (!editing) return;
        const cur = editing.existing;
        setRating(cur?.rating ?? 0);
        setStatus(cur?.status ?? (isMovie ? '看过' : '读过'));
        setReview(cur?.review ?? '');
    }, [editing, isMovie]);

    if (!editing) return null;

    const existing = editing.existing;
    const workName = isMovie ? '电影' : '小说';

    const save = () => {
        if (rating <= 0 && !review.trim()) {
            Alert.alert('还差一点', `至少点一下星星评分，或写一句${isMovie ? '影评' : '书评'}再保存。`);
            return;
        }
        saveLibrary({
            ...(existing ?? {}),
            kind,
            title: editing.title,
            creator: editing.creator,
            year: editing.year,
            status,
            rating: rating > 0 ? rating : existing?.rating ?? null,
            review: review.trim(),
            tags: editing.tags,
            cover_url: editing.coverUrl || existing?.cover_url || '',
        });
        onClose();
    };

    const remove = () => {
        if (!existing) return;
        Alert.alert('删除评价', `删除对「${editing.title}」的评分和${isMovie ? '影评' : '书评'}？`, [
            { text: '取消', style: 'cancel' },
            {
                text: '删除',
                style: 'destructive',
                onPress: () => {
                    deleteLibrary(existing.id);
                    onClose();
                },
            },
        ]);
    };

    return (
        <Modal visible transparent animationType="slide" onRequestClose={onClose}>
            <View style={{ flex: 1, backgroundColor: p.bg }}>
            {p.screenBg === 'transparent' ? <SceneBackdrop /> : null}
            <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'bottom']}>
                <View style={styles.editorHead}>
                    <RoundButton icon="back" onPress={onClose} />
                    <T size={16} weight="800" style={{ flex: 1, textAlign: 'center' }}>
                        {existing ? `编辑${isMovie ? '影评' : '书评'}` : `写${isMovie ? '影评' : '书评'}`}
                    </T>
                    <Pressable onPress={save} style={[styles.saveTop, { backgroundColor: p.ink }]}>
                        <T size={12.5} weight="800" color={p.bg}>保存</T>
                    </Pressable>
                </View>
                <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <ScrollView
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 36 }}
                    >
                        <View style={[styles.workCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                            <PosterImage
                                coverUrl={editing.coverUrl}
                                coverKey={editing.coverKey}
                                title={editing.title}
                                style={styles.editorCover}
                                radius={14}
                            />
                            <View style={{ flex: 1, marginLeft: 13 }}>
                                <T size={19} weight="800" numberOfLines={2} style={{ lineHeight: 26 }}>{editing.title}</T>
                                <T size={12.5} color={p.muted} style={{ marginTop: 5 }} numberOfLines={2}>
                                    {[editing.creator, editing.year].filter(Boolean).join(' · ') || workName}
                                </T>
                                {editing.externalRating != null || editing.tags ? (
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                                        {editing.externalRating != null ? (
                                            <View style={[styles.tagPill, { backgroundColor: p.surface2, marginTop: 0 }]}>
                                                <T size={10.5} color={p.muted} weight="700">
                                                    豆瓣 {editing.externalRating.toFixed(1)}
                                                </T>
                                            </View>
                                        ) : null}
                                        {editing.tags ? (
                                            <View style={[styles.tagPill, { backgroundColor: p.surface2, marginTop: 0 }]}>
                                                <T size={10.5} color={p.muted} weight="600" numberOfLines={1}>{editing.tags}</T>
                                            </View>
                                        ) : null}
                                    </View>
                                ) : null}
                            </View>
                        </View>
                        {editing.abstract ? (
                            <T size={12.5} color={p.muted} style={{ marginTop: 12, lineHeight: 20 }}>{editing.abstract}</T>
                        ) : null}

                        <View style={styles.sectionHead}>
                            <T size={15} weight="800">我的评分</T>
                            <T size={13} weight="800" color={rating > 0 ? p.ink : p.faint}>
                                {rating > 0 ? `${rating.toFixed(1)} / 10` : '点星星打分'}
                            </T>
                        </View>
                        <View style={styles.starsRow}>
                            {[0, 1, 2, 3, 4].map(i => {
                                const filled = rating >= (i + 1) * 2;
                                return (
                                    <Pressable
                                        key={i}
                                        onPress={() => setRating((i + 1) * 2)}
                                        hitSlop={6}
                                        style={styles.starBtn}
                                    >
                                        <T size={32} color={filled ? p.ink : p.line2} style={{ lineHeight: 38 }}>
                                            {filled ? '★' : '☆'}
                                        </T>
                                    </Pressable>
                                );
                            })}
                        </View>

                        <View style={styles.sectionHead}>
                            <T size={15} weight="800">状态</T>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                            {(isMovie ? ['看过', '想看'] : ['读过', '想读']).map(s => {
                                const active = status === s;
                                return (
                                    <Pressable
                                        key={s}
                                        onPress={() => setStatus(s)}
                                        style={[
                                            styles.statusChip,
                                            active
                                                ? { backgroundColor: p.ink }
                                                : { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, borderWidth: 1 },
                                        ]}
                                    >
                                        <T size={13} weight={active ? '800' : '600'} color={active ? p.bg : p.muted}>{s}</T>
                                    </Pressable>
                                );
                            })}
                        </View>

                        <View style={styles.sectionHead}>
                            <T size={15} weight="800">我的{isMovie ? '影评' : '书评'}</T>
                            <T size={11} color={p.faint}>{review.length} 字</T>
                        </View>
                        <TextInput
                            value={review}
                            onChangeText={t => setReview(t.slice(0, 1500))}
                            placeholder={
                                isMovie
                                    ? '哪一幕让你记住了这部电影？写几句留给自己。'
                                    : '这本书里哪一句、哪一段触动了你？'
                            }
                            placeholderTextColor={p.faint}
                            style={[styles.reviewInput, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, color: p.ink }]}
                            multiline
                            textAlignVertical="top"
                        />

                        <Pressable onPress={save} style={[styles.saveBig, { backgroundColor: p.ink }]}>
                            <Icon name="check" size={17} color={p.bg} strokeWidth={2.4} />
                            <T size={14.5} weight="800" color={p.bg} style={{ marginLeft: 7 }}>
                                {existing ? '保存修改' : '保存评价'}
                            </T>
                        </Pressable>
                        {existing ? (
                            <Pressable onPress={remove} style={styles.deleteBtn}>
                                <Icon name="trash" size={15} color={p.danger} />
                                <T size={13} weight="600" color={p.danger} style={{ marginLeft: 6 }}>删除这条评价</T>
                            </Pressable>
                        ) : null}
                    </ScrollView>
                </KeyboardAvoidingView>
            </SafeAreaView>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    head: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingTop: 10,
        paddingBottom: 10,
    },
    countPill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        paddingHorizontal: 11,
        paddingVertical: 6,
    },
    homeCtrlRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: 46,
        marginBottom: 6,
    },
    homeCapsuleShadow: {
        borderRadius: 23,
        alignSelf: 'flex-start',
        shadowColor: '#7A5238',
        shadowOpacity: 0.26,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 7 },
        elevation: 7,
    },
    homeCapsule: {
        height: 46,
        borderRadius: 23,
        padding: 4,
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1.2,
    },
    homeCapsuleInner: {
        position: 'absolute',
        left: 1,
        right: 1,
        top: 1,
        bottom: 1,
        borderRadius: 21,
        borderWidth: StyleSheet.hairlineWidth,
    },
    homeSegItem: {
        width: 62,
        height: 38,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
    },
    homeSegActive: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        borderRadius: 19,
        borderWidth: 1,
        shadowColor: '#7F573D',
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
        elevation: 4,
    },
    homeSegActiveGloss: {
        position: 'absolute',
        top: 1.5,
        left: 10,
        right: 10,
        height: 1.5,
        borderRadius: 1,
    },
    homeSegContent: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1,
    },
    homeSearchOuter: {
        height: 38,
        borderRadius: 19,
        borderWidth: StyleSheet.hairlineWidth,
        marginLeft: 8,
        justifyContent: 'center',
    },
    homeSearchClip: {
        flex: 1,
        borderRadius: 18,
        overflow: 'hidden',
    },
    homeSearchBtn: {
        width: 38,
        height: 38,
        alignItems: 'center',
        justifyContent: 'center',
    },
    homeSearchInner: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        height: 38,
        gap: 5,
    },
    homeSearchInput: {
        flex: 1,
        fontSize: 13,
        paddingVertical: 0,
        minWidth: 0,
    },
    tabs: {
        flexDirection: 'row',
        borderRadius: 17,
        padding: 4,
        marginBottom: 10,
    },
    tabItem: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 13,
        paddingVertical: 9,
    },
    search: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderRadius: 17,
        height: 48,
        paddingLeft: 13,
        paddingRight: 6,
        gap: 8,
    },
    searchInput: {
        flex: 1,
        fontSize: 14,
        paddingVertical: 0,
    },
    searchBtn: {
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginLeft: 2,
    },
    sectionHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 18,
        marginBottom: 12,
    },
    emptyCard: {
        borderWidth: 1,
        borderRadius: 22,
        paddingVertical: 30,
        paddingHorizontal: 20,
        alignItems: 'center',
    },
    emptyIcon: {
        width: 54,
        height: 54,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    hintRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'center',
        gap: 7,
        marginTop: 14,
    },
    hintChip: {
        borderRadius: 999,
        paddingHorizontal: 11,
        paddingVertical: 6,
    },
    retryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        paddingHorizontal: 16,
        paddingVertical: 9,
        marginTop: 14,
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'flex-start',
        columnGap: 10,
        rowGap: 16,
    },
    cell: { marginBottom: 0 },
    ratedBadge: {
        position: 'absolute',
        top: 7,
        right: 7,
        borderRadius: 999,
        paddingHorizontal: 7,
        paddingVertical: 3,
    },
    checkDot: {
        position: 'absolute',
        bottom: 7,
        right: 7,
        width: 24,
        height: 24,
        borderRadius: 12,
        borderWidth: 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    selectBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        paddingHorizontal: 18,
        paddingBottom: 10,
    },
    selectBtn: {
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 7,
    },
    editorHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 10,
        gap: 10,
    },
    saveTop: {
        borderRadius: 999,
        paddingHorizontal: 14,
        paddingVertical: 8,
    },
    workCard: {
        flexDirection: 'row',
        borderRadius: 22,
        borderWidth: 1,
        padding: 12,
    },
    editorCover: { width: 86, height: 122, borderRadius: 14 },
    tagPill: {
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 4,
        marginTop: 7,
        alignSelf: 'flex-start',
        maxWidth: '100%',
    },
    starsRow: { flexDirection: 'row', gap: 10, marginBottom: 4 },
    starBtn: { paddingVertical: 2 },
    statusChip: {
        borderRadius: 999,
        paddingHorizontal: 16,
        paddingVertical: 9,
    },
    reviewInput: {
        minHeight: 160,
        borderRadius: 18,
        borderWidth: 1,
        padding: 14,
        fontSize: 14,
        lineHeight: 22,
    },
    saveBig: {
        marginTop: 22,
        borderRadius: 16,
        paddingVertical: 15,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    deleteBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 14,
        marginTop: 6,
    },
});