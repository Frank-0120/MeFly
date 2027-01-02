import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Modal,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    TextInput,
    useWindowDimensions,
    View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatShortDuration } from '../bili';
import {
    listDramaFavorites,
    listDramaProgress,
    removeDramaFavorite,
    saveDramaFavorite,
    saveDramaProgress,
    useDbVersion,
    type DramaFavorite,
    type DramaProgress,
} from '../db';
import {
    DRAMA_CATEGORIES,
    fetchDramaDetail,
    fetchDramaList,
    findDramaAlternatives,
    searchDramaMulti,
    splitWorkKey,
    testDramaSourceSpeedStable,
    testDramaWorkSpeed,
    type DramaCategory,
    type DramaDetail,
    type DramaEpisode,
    type DramaPageResult,
    type DramaSearchCandidate,
    type DramaSearchGroup,
    type DramaWork,
} from '../drama';
import { getCachedDrama, setCachedDrama } from '../dramaCache';
import { DramaInlinePlayer } from '../DramaInlinePlayer';
import { useDramaPlayback } from '../DramaPlayback';
import {
    getActiveDramaSourceId,
    loadDramaSources,
    setActiveDramaSourceId,
    type DramaSource,
} from '../dramaSources';
import {
    DramaSourceSheet,
    type DramaSourceSheetEntry,
} from '../DramaSourceSheet';
import { useTrn } from '../i18n';
import { Icon } from '../icons';
import { SkeletonGrid } from '../Skeleton';
import { SceneBackdrop, shadowFor, sheetBgOf, usePalette } from '../theme';
import { RoundButton, T } from '../ui';

function coverHeaders(uri: string): Record<string, string> | undefined {
    if (/bilibili|hdslb/i.test(uri)) {
        return {
            Referer: 'https://www.bilibili.com/',
            'User-Agent':
                'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        };
    }
    return undefined;
}

function DramaCover({
    uri,
    style,
    radius = 14,
}: {
    uri: string;
    style?: any;
    radius?: number;
}) {
    const p = usePalette();
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        setFailed(false);
    }, [uri]);
    if (!uri || failed) {
        return (
            <LinearGradient
                colors={
                    p.mode === 'dark'
                        ? ['#242A3A', '#3A3150']
                        : ['#E8EEF8', '#EEE5F9']
                }
                style={[
                    {
                        borderRadius: radius,
                        alignItems: 'center',
                        justifyContent: 'center',
                    },
                    style,
                ]}
            >
                <Icon name="tv" size={24} color={p.muted} />
            </LinearGradient>
        );
    }
    return (
        <Image
            source={{ uri, headers: coverHeaders(uri) }}
            style={[
                { borderRadius: radius, backgroundColor: p.surface2 },
                style,
            ]}
            resizeMode="cover"
            onError={() => setFailed(true)}
        />
    );
}

function favoriteTitleKey(title: string): string {
    return (title || '')
        .toLowerCase()
        .replace(/[\s·:：\-—_/\\()（）【】\[\]!！?？,，.。'"]/g, '');
}

type FavoriteIdentity = {
    work_key: string;
    source_id: string;
    work_id: string;
    title: string;
    author: string;
    year: string;
};

/** 判断两条收藏是否同一部作品：同 key 直接算；跨源同作品要求标题一致且年份 / 作者不冲突、同源不同 id 不合并 */
function isSameFavoriteWork(a: FavoriteIdentity, b: FavoriteIdentity): boolean {
    if (a.work_key && b.work_key && a.work_key === b.work_key) return true;
    if (
        !favoriteTitleKey(a.title) ||
        favoriteTitleKey(a.title) !== favoriteTitleKey(b.title)
    )
        return false;
    const aYear = (a.year || '').trim();
    const bYear = (b.year || '').trim();
    if (aYear && bYear && aYear !== bYear) return false;
    const aAuthor = (a.author || '').trim().toLowerCase();
    const bAuthor = (b.author || '').trim().toLowerCase();
    if (aAuthor && bAuthor && aAuthor !== bAuthor) return false;
    if (
        a.source_id &&
        a.source_id === b.source_id &&
        a.work_id &&
        b.work_id &&
        a.work_id !== b.work_id
    ) {
        return false;
    }
    return true;
}

function mergeDramaFavorites(
    list: DramaFavorite[],
    activeSourceId: string,
): DramaFavorite[] {
    const merged: DramaFavorite[] = [];
    for (const f of list) {
        const idx = merged.findIndex(existing =>
            isSameFavoriteWork(existing, f),
        );
        if (idx < 0) {
            merged.push(f);
        } else if (
            f.source_id === activeSourceId &&
            merged[idx]!.source_id !== activeSourceId
        ) {
            merged[idx] = f;
        }
    }
    return merged;
}

function removeFavoriteByTitle(fav: DramaFavorite) {
    for (const f of listDramaFavorites()) {
        if (isSameFavoriteWork(f, fav)) {
            removeDramaFavorite(f.work_key);
        }
    }
}

function favoriteToWork(f: DramaFavorite): DramaWork {
    return {
        key: f.work_key,
        sourceId: f.source_id,
        id: f.work_id,
        title: f.title,
        cover: f.cover,
        author: f.author,
        durationSec: 0,
        play: 0,
        remarks: f.remarks,
        typeName: f.type_name,
        year: f.year,
        area: f.area,
        desc: f.desc,
    };
}

function relTime(ts: number): string {
    const diff = Math.max(0, Date.now() - ts);
    if (diff < 60_000) return '刚刚看的';
    const m = Math.floor(diff / 60_000);
    if (m < 60) return `${m} 分钟前看的`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} 小时前看的`;
    const d = Math.floor(h / 24);
    if (d === 1) return '昨天看的';
    if (d < 30) return `${d} 天前看的`;
    const date = new Date(ts);
    return `${date.getMonth() + 1} 月 ${date.getDate()} 日看的`;
}

type SourceSpeedState = {
    state: 'testing' | 'ok' | 'error' | 'skip';
    ms?: number;
    error?: string;
};

function sourceStorageKey(source: DramaSource): string {
    return `${source.id}|${source.kind}|${source.api ?? ''}`;
}

function listCacheKey(
    source: DramaSource,
    cat: DramaCategory,
    page: number,
): string {
    return `list:${sourceStorageKey(source)}:${cat}:${page}`;
}

function detailCacheKey(workKey: string): string {
    return `detail:${workKey}`;
}

function searchCacheKey(sources: DramaSource[], query: string): string {
    const sig = sources.map(s => `${s.id}@${s.api ?? s.kind}`).join(',');
    return `search:${sig}:${query.trim().toLowerCase()}`;
}

/** 首页源测速结果缓存 5 分钟：避免反复打开弹窗看到不同排名，手动重测才刷新 */
const SOURCE_SPEED_TTL = 5 * 60 * 1000;
const sourceSpeedCache = new Map<string, { ms: number; at: number }>();

export function DramaScreen({
    onOpenSettings,
    onOpenDownloads,
    onStartPlay,
    playerActive = false,
    resumeRequest,
    onResumeConsumed,
    onBack: _onBack,
}: {
    onOpenSettings?: () => void;
    onOpenDownloads?: () => void;
    onStartPlay?: (
        detail: DramaDetail,
        epIndex: number,
        source: DramaSource,
    ) => void;
    playerActive?: boolean;
    resumeRequest?: DramaProgress | null;
    onResumeConsumed?: () => void;
    onBack?: () => void;
}) {
    const p = usePalette();
    const dbVer = useDbVersion();
    const { width: winWidth } = useWindowDimensions();
    const { trn } = useTrn();
    const cellW = Math.floor((winWidth - 36 - 20) / 3);
    const carouselH = Math.round(winWidth * 0.58);

    const [sources, setSources] = useState<DramaSource[]>(() =>
        loadDramaSources(),
    );
    const [activeSourceId, setActiveSourceId] = useState<string>(() =>
        getActiveDramaSourceId(),
    );
    const activeSource =
        sources.find(s => s.id === activeSourceId) ?? sources[0];
    const sourceKey = activeSource
        ? `${activeSource.id}|${activeSource.kind}|${activeSource.api ?? ''}`
        : '';

    const [pluginOpen, setPluginOpen] = useState(false);
    const [cat, setCat] = useState<DramaCategory>('anime');

    const [items, setItems] = useState<DramaWork[]>([]);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [reloadTick, setReloadTick] = useState(0);
    const [favTick, setFavTick] = useState(0);

    const [hotHint, setHotHint] = useState('');
    const [query, setQuery] = useState('');
    const [searchMode, setSearchMode] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [searchGroups, setSearchGroups] = useState<DramaSearchGroup[]>([]);
    const [searchBili, setSearchBili] = useState<DramaWork[]>([]);
    const [searchFailedSources, setSearchFailedSources] = useState(0);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState<string | null>(null);

    const [pluginSpeeds, setPluginSpeeds] = useState<
        Record<string, SourceSpeedState>
    >({});
    const pluginTestSeq = useRef(0);

    const [detailWork, setDetailWork] = useState<DramaWork | null>(null);
    const [detail, setDetail] = useState<DramaDetail | null>(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [detailError, setDetailError] = useState<string | null>(null);
    const [detailTick, setDetailTick] = useState(0);

    const [carouselIndex, setCarouselIndex] = useState(0);
    const carouselRef = useRef<any>(null);
    const scrollRef = useRef<any>(null);

    const listSeq = useRef(0);
    const searchSeq = useRef(0);
    const detailSeq = useRef(0);
    const loadingMoreRef = useRef(false);
    const searchModeRef = useRef(false);
    searchModeRef.current = searchMode;

    const rawFavorites = useMemo(() => listDramaFavorites(), [dbVer, favTick]);
    const favorites = useMemo(
        () => mergeDramaFavorites(rawFavorites, activeSourceId),
        [rawFavorites, activeSourceId],
    );
    const favWorks = useMemo(() => favorites.map(favoriteToWork), [favorites]);
    const progressMap = useMemo(() => {
        const map = new Map<string, DramaProgress>();
        for (const prog of listDramaProgress()) map.set(prog.bvid, prog);
        return map;
    }, [dbVer]);

    const clearSearchState = () => {
        setSearchMode(false);
        setQuery('');
        setSearchTerm('');
        setSearchGroups([]);
        setSearchBili([]);
        setSearchFailedSources(0);
        setSearchError(null);
        setSearching(false);
    };

    // 源管理（追剧插件）改动后同步：删除 / 添加 / 切换源 / 修改接口
    useEffect(() => {
        const next = loadDramaSources();
        const nextId = getActiveDramaSourceId();
        const same = JSON.stringify(next) === JSON.stringify(sources);
        if (!same) setSources(next);
        if (nextId !== activeSourceId) {
            setActiveSourceId(nextId);
            clearSearchState();
            setPluginOpen(false);
            setCat('anime');
            setCarouselIndex(0);
            setReloadTick(t => t + 1);
        } else if (!same) {
            setReloadTick(t => t + 1);
        }
    }, [dbVer]);

    // 加载当前分类第一页：有缓存先显示缓存，后台静默刷新；无缓存时最多等 10 秒，失败直接给出重试 / 换源入口
    useEffect(() => {
        if (searchModeRef.current) return;
        loadingMoreRef.current = false;
        setLoadingMore(false);
        setLoadMoreError(null);
        if (cat === 'favorites') {
            listSeq.current += 1;
            setLoading(false);
            setRefreshing(false);
            setError(null);
            setItems([]);
            setHasMore(false);
            return;
        }
        if (!activeSource) {
            setLoading(false);
            setRefreshing(false);
            setItems([]);
            setHasMore(false);
            setError('还没有可用的追剧源，去「追剧插件」添加一个');
            return;
        }
        const source = activeSource;
        const seq = ++listSeq.current;
        let cancelled = false;
        const cacheKey = listCacheKey(source, cat, 1);
        const cached = getCachedDrama<DramaPageResult>(cacheKey);
        const hasCached =
            !!cached &&
            Array.isArray(cached.value?.works) &&
            cached.value.works.length > 0;
        if (hasCached && cached) {
            setItems(cached.value.works);
            setPage(1);
            setHasMore(cat === 'hot' ? false : Boolean(cached.value.hasMore));
            setLoading(false);
            setError(null);
        } else {
            setItems([]);
            setHasMore(false);
            setPage(1);
            setError(null);
            setLoading(true);
        }
        setCarouselIndex(0);
        carouselRef.current?.scrollTo?.({ x: 0, animated: false });

        const runLoad = async () => {
            try {
                const res = await fetchDramaList(source, cat, 1);
                if (cancelled || seq !== listSeq.current) return;
                if (res.works.length > 0) {
                    setItems(res.works);
                    setPage(1);
                    setHasMore(cat === 'hot' ? false : res.hasMore);
                    setError(null);
                    setCachedDrama(cacheKey, res);
                    const titles = res.works
                        .map(w => w.title.trim())
                        .filter(Boolean);
                    if (titles.length > 0) {
                        setHotHint(
                            titles[Math.floor(Math.random() * titles.length)]!,
                        );
                    }
                    // 提前预热第二页，滑到底部时直接命中缓存
                    if (cat !== 'hot' && res.hasMore) {
                        const nextKey = listCacheKey(source, cat, 2);
                        void fetchDramaList(source, cat, 2)
                            .then(res2 => {
                                if (
                                    !cancelled &&
                                    seq === listSeq.current &&
                                    res2.works.length > 0
                                ) {
                                    setCachedDrama(nextKey, res2);
                                }
                            })
                            .catch(() => {
                                // 预加载失败不影响首屏
                            });
                    }
                } else if (!hasCached) {
                    setItems([]);
                    setHasMore(false);
                    setError('这个源暂时没有内容');
                }
            } catch (e) {
                if (cancelled || seq !== listSeq.current) return;
                if (!hasCached) {
                    setItems([]);
                    setHasMore(false);
                    setError(e instanceof Error ? e.message : '加载失败');
                }
            } finally {
                if (!cancelled && seq === listSeq.current) {
                    setLoading(false);
                    setRefreshing(false);
                }
            }
        };
        void runLoad();
        return () => {
            cancelled = true;
        };
    }, [sourceKey, cat, reloadTick]);

    // 打开详情：缓存优先秒开，再后台刷新最新详情
    useEffect(() => {
        if (!detailWork) {
            detailSeq.current += 1;
            setDetail(null);
            setDetailError(null);
            setDetailLoading(false);
            return;
        }
        const source = sources.find(s => s.id === detailWork.sourceId);
        if (!source) {
            setDetail(null);
            setDetailLoading(false);
            setDetailError('这个作品所属的追剧源已被删除，返回换一个源搜索吧');
            return;
        }
        const seq = ++detailSeq.current;
        const cacheKey = detailCacheKey(detailWork.key);
        const cached = getCachedDrama<DramaDetail>(cacheKey);
        const hasCached =
            !!cached && cached.value?.work?.key === detailWork.key;
        if (hasCached && cached) {
            setDetail(cached.value);
            setDetailError(null);
            setDetailLoading(false);
        } else {
            setDetail(null);
            setDetailError(null);
            setDetailLoading(true);
        }
        fetchDramaDetail(source, detailWork)
            .then(d => {
                if (seq !== detailSeq.current) return;
                setDetail(d);
                setDetailError(null);
                setCachedDrama(cacheKey, d);
            })
            .catch(e => {
                if (seq !== detailSeq.current) return;
                if (!hasCached) {
                    setDetailError(
                        e instanceof Error ? e.message : '详情加载失败',
                    );
                }
            })
            .finally(() => {
                if (seq === detailSeq.current) setDetailLoading(false);
            });
    }, [detailWork, detailTick, sources]);

    const carousel =
        !searchMode && (cat === 'anime' || cat === 'movie')
            ? items.slice(0, 7)
            : [];

    // 轮播自动切换：每 4 秒切到下一条；手动滑动后重新计时
    useEffect(() => {
        if (carousel.length <= 1) return;
        const timer = setTimeout(() => {
            const next = (carouselIndex + 1) % carousel.length;
            setCarouselIndex(next);
            carouselRef.current?.scrollTo?.({
                x: next * winWidth,
                animated: true,
            });
        }, 4000);
        return () => clearTimeout(timer);
    }, [carouselIndex, carousel.length, winWidth, cat, searchMode]);

    useEffect(() => {
        if (carouselIndex >= carousel.length && carouselIndex !== 0) {
            setCarouselIndex(0);
            carouselRef.current?.scrollTo?.({ x: 0, animated: false });
        }
    }, [carousel.length, carouselIndex]);

    useEffect(() => {
        if (searchMode) return;
        carouselRef.current?.scrollTo?.({
            x: carouselIndex * winWidth,
            animated: false,
        });
    }, [winWidth]);

    const switchSource = (id: string) => {
        if (!id || id === activeSourceId) {
            setPluginOpen(false);
            return;
        }
        setActiveDramaSourceId(id);
        setActiveSourceId(id);
        setPluginOpen(false);
        clearSearchState();
        setCarouselIndex(0);
        setReloadTick(t => t + 1);
        scrollRef.current?.scrollTo?.({ y: 0, animated: false });
    };

    // 同一个源同时最多测 2 个，每个 CMS 源连测 2 次取平均；结果按 5 分钟缓存，手动重测时与上次结果加权平滑
    const runPluginSpeedTest = async (targets: DramaSource[], seq: number) => {
        let cursor = 0;
        const worker = async () => {
            while (cursor < targets.length) {
                const s = targets[cursor];
                cursor += 1;
                if (!s) continue;
                const res = await testDramaSourceSpeedStable(s, {
                    samples: 2,
                    timeoutMs: 4000,
                });
                if (seq !== pluginTestSeq.current) return;
                if (res.ok) {
                    const key = sourceStorageKey(s);
                    const prev = sourceSpeedCache.get(key);
                    const ms = prev
                        ? Math.round(prev.ms * 0.6 + res.ms * 0.4)
                        : res.ms;
                    sourceSpeedCache.set(key, { ms, at: Date.now() });
                    setPluginSpeeds(state => ({
                        ...state,
                        [s.id]: { state: 'ok', ms },
                    }));
                } else {
                    setPluginSpeeds(state => ({
                        ...state,
                        [s.id]: { state: 'error', error: res.error },
                    }));
                }
            }
        };
        await Promise.all([worker(), worker()]);
    };

    const openPluginSheet = (force: boolean) => {
        setPluginOpen(true);
        const seq = ++pluginTestSeq.current;
        const init: Record<string, SourceSpeedState> = {};
        const toTest: DramaSource[] = [];
        const now = Date.now();
        for (const s of sources) {
            if (s.kind === 'bili') {
                init[s.id] = { state: 'skip' };
                continue;
            }
            const cached = sourceSpeedCache.get(sourceStorageKey(s));
            if (!force && cached && now - cached.at < SOURCE_SPEED_TTL) {
                init[s.id] = { state: 'ok', ms: cached.ms };
            } else {
                init[s.id] = { state: 'testing' };
                toTest.push(s);
            }
        }
        setPluginSpeeds(init);
        if (toTest.length > 0) void runPluginSpeedTest(toTest, seq);
    };
    const openPlugin = () => openPluginSheet(false);
    const retestPlugins = () => openPluginSheet(true);

    const switchDetailToSource = (
        nextWork: DramaWork,
        epIndex: number,
        positionSec: number,
    ) => {
        const nextSource = sources.find(s => s.id === nextWork.sourceId);
        if (!nextSource) return;
        const prevDetail = detail;
        const safeEp = Math.max(
            0,
            Math.min(
                epIndex,
                Math.max(0, (prevDetail?.episodes.length ?? 1) - 1),
            ),
        );
        const ep = prevDetail?.episodes[safeEp];
        // 把当前集和播放位置写到新源的作品键上，切源后自动从同一集同一位置继续
        saveDramaProgress({
            bvid: nextWork.key,
            title: prevDetail?.title || detailWork?.title || nextWork.title,
            cover: prevDetail?.cover || detailWork?.cover || nextWork.cover,
            owner: nextSource.name,
            total_episodes: Math.max(1, prevDetail?.episodes.length ?? 1),
            current_episode: safeEp + 1,
            position_sec: Math.max(0, Math.floor(positionSec)),
            duration_sec: ep?.durationSec || 0,
        });
        setDetailWork(nextWork);
        setDetailTick(t => t + 1);
    };

    const selectCategory = (next: DramaCategory) => {
        clearSearchState();
        setCat(next);
        setCarouselIndex(0);
        scrollRef.current?.scrollTo?.({ y: 0, animated: false });
        if (next === cat) {
            if (next === 'favorites') setFavTick(t => t + 1);
            else setReloadTick(t => t + 1);
        }
    };

    const runSearch = async (raw?: string) => {
        const q = (raw ?? query).trim();
        if (!q) {
            if (searchMode) clearSearchState();
            return;
        }
        if (sources.length === 0) {
            Alert.alert('没有可用的追剧源', '请先到「追剧插件」添加一个追剧源');
            return;
        }
        const seq = ++searchSeq.current;
        setSearchMode(true);
        setSearchTerm(q);
        setSearchError(null);
        scrollRef.current?.scrollTo?.({ y: 0, animated: false });

        type SearchSnapshot = {
            groups: DramaSearchGroup[];
            bili: DramaWork[];
            failedSources: number;
        };
        const cacheKey = searchCacheKey(sources, q);
        const cached = getCachedDrama<SearchSnapshot>(cacheKey);
        const hasCached =
            !!cached &&
            (cached.value.groups.length > 0 || cached.value.bili.length > 0);
        if (hasCached && cached) {
            setSearchGroups(cached.value.groups);
            setSearchBili(cached.value.bili);
            setSearchFailedSources(cached.value.failedSources);
            setSearching(false);
        } else {
            setSearchGroups([]);
            setSearchBili([]);
            setSearchFailedSources(0);
            setSearching(true);
        }
        try {
            // 同时查所有 CMS 源（同名同年合并）+ B站（不合并）
            const res = await searchDramaMulti(sources, q);
            if (seq !== searchSeq.current) return;
            setSearchGroups(res.groups);
            setSearchBili(res.bili);
            setSearchFailedSources(res.failedSources);
            if (res.groups.length > 0 || res.bili.length > 0) {
                setCachedDrama(cacheKey, {
                    groups: res.groups,
                    bili: res.bili,
                    failedSources: res.failedSources,
                });
            } else if (res.failedSources > 0) {
                setSearchError('源暂时都没有响应，请重试或换源');
            } else {
                setSearchError(null);
            }
        } catch (e) {
            if (seq !== searchSeq.current) return;
            if (!hasCached) {
                setSearchGroups([]);
                setSearchBili([]);
                setSearchFailedSources(0);
                setSearchError(
                    e instanceof Error ? e.message : '搜索失败，请稍后重试',
                );
            }
        } finally {
            if (seq === searchSeq.current) setSearching(false);
        }
    };

    const refresh = async () => {
        if (refreshing) return;
        if (searchMode) {
            if (!searchTerm) return;
            setRefreshing(true);
            try {
                await runSearch(searchTerm);
            } finally {
                setRefreshing(false);
            }
            return;
        }
        if (cat === 'favorites') {
            setRefreshing(true);
            setFavTick(t => t + 1);
            setRefreshing(false);
            return;
        }
        if (!activeSource) return;
        const seq = ++listSeq.current;
        loadingMoreRef.current = false;
        setLoadingMore(false);
        setLoadMoreError(null);
        setRefreshing(true);
        setError(null);
        setCarouselIndex(0);
        try {
            const res = await fetchDramaList(activeSource, cat, 1);
            if (seq !== listSeq.current) return;
            if (res.works.length > 0) {
                setItems(res.works);
                setPage(1);
                setHasMore(cat === 'hot' ? false : res.hasMore);
                setCachedDrama(listCacheKey(activeSource, cat, 1), res);
            } else if (items.length === 0) {
                setHasMore(false);
                setError('这个源暂时没有内容');
            }
            carouselRef.current?.scrollTo?.({ x: 0, animated: false });
        } catch (e) {
            if (seq !== listSeq.current) return;
            // 已有内容时刷新失败不清空，避免把正在看的列表刷没
            if (items.length === 0) {
                setHasMore(false);
                setError(e instanceof Error ? e.message : '刷新失败');
            }
        } finally {
            if (seq === listSeq.current) setRefreshing(false);
        }
    };

    const loadMore = async (force = false) => {
        if (
            searchMode ||
            cat === 'hot' ||
            cat === 'favorites' ||
            !activeSource ||
            loading ||
            refreshing ||
            !hasMore ||
            loadingMoreRef.current
        ) {
            return;
        }
        if (!force && loadMoreError) return;
        const seq = listSeq.current;
        const nextPage = page + 1;
        const cacheKey = listCacheKey(activeSource, cat, nextPage);
        const mergePage = (res: DramaPageResult) => {
            setItems(prev => {
                const seen = new Set(prev.map(w => w.key));
                return [...prev, ...res.works.filter(w => !seen.has(w.key))];
            });
            setPage(nextPage);
            setHasMore(res.hasMore);
        };
        const cached = getCachedDrama<DramaPageResult>(cacheKey);
        if (cached && cached.value?.works?.length) {
            mergePage(cached.value);
            return;
        }
        loadingMoreRef.current = true;
        setLoadingMore(true);
        setLoadMoreError(null);
        try {
            const res = await fetchDramaList(activeSource, cat, nextPage);
            if (seq !== listSeq.current) return;
            setCachedDrama(cacheKey, res);
            mergePage(res);
        } catch (e) {
            if (seq !== listSeq.current) return;
            setLoadMoreError(e instanceof Error ? e.message : '加载更多失败');
        } finally {
            if (seq === listSeq.current) {
                loadingMoreRef.current = false;
                setLoadingMore(false);
            }
        }
    };

    const handleScroll = (e: {
        nativeEvent: {
            layoutMeasurement: { height: number };
            contentOffset: { y: number };
            contentSize: { height: number };
        };
    }) => {
        if (searchMode || cat === 'hot' || cat === 'favorites') return;
        const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
        if (
            layoutMeasurement.height + contentOffset.y >=
            contentSize.height - 320
        ) {
            void loadMore();
        }
    };

    const openFromRecent = (prog: DramaProgress) => {
        const { sourceId, id } = splitWorkKey(prog.bvid);
        const source = sources.find(s => s.id === sourceId);
        if (!source) {
            Alert.alert(
                '追剧源已失效',
                `记录所属的源已不存在。\n去「追剧配置」重新添加一个追剧源后再搜索「${prog.title}」。`,
            );
            return;
        }
        const work: DramaWork = {
            key: prog.bvid,
            sourceId,
            id,
            title: prog.title,
            cover: prog.cover,
            author: prog.owner,
            durationSec: 0,
            play: 0,
            remarks: '',
            typeName: '',
            year: '',
            area: '',
            desc: '',
        };
        setDetailWork(work);
    };

    useEffect(() => {
        if (!resumeRequest) return;
        openFromRecent(resumeRequest);
        onResumeConsumed?.();
    }, [resumeRequest]);

    const playEpisode = (
        d: DramaDetail,
        epIndex: number,
        source: DramaSource,
        positionSec?: number,
    ) => {
        const ep = d.episodes[epIndex];
        // 同一集重新进入时保留上次进度（0 会抹掉续播点）；换集则从 0 开始；从小窗全屏传入的进度优先
        const prev = listDramaProgress().find(x => x.bvid === d.work.key);
        const keepPos =
            typeof positionSec === 'number'
                ? Math.max(0, Math.floor(positionSec))
                : prev &&
                  prev.current_episode === epIndex + 1 &&
                  prev.position_sec > 0
                ? prev.position_sec
                : 0;
        saveDramaProgress({
            bvid: d.work.key,
            title: d.title,
            cover: d.cover,
            owner: source.name,
            total_episodes: Math.max(1, d.episodes.length),
            current_episode: epIndex + 1,
            position_sec: keepPos,
            duration_sec: prev?.duration_sec || ep?.durationSec || 0,
        });
        onStartPlay?.(d, epIndex, source);
    };

    const showSearching = searchMode
        ? searching
        : loading || (refreshing && items.length === 0);
    const showError = searchMode ? searchError : error;
    const sourceInvalid = showError === '当前源失效，换源或更新源';

    const renderGrid = (
        list: DramaWork[],
        metaOf?: (w: DramaWork) => string,
    ) => (
        <View style={styles.grid}>
            {list.map(w => {
                const meta = metaOf
                    ? metaOf(w)
                    : [w.year, w.remarks].filter(Boolean).join(' · ') ||
                      w.typeName ||
                      w.author ||
                      '';
                return (
                    <Pressable
                        key={w.key}
                        onPress={() => setDetailWork(w)}
                        style={({ pressed }) => [
                            styles.videoCell,
                            { width: cellW },
                            pressed && { opacity: 0.85 },
                        ]}
                    >
                        <View style={styles.posterWrap}>
                            <DramaCover
                                uri={w.cover}
                                style={{
                                    width: cellW,
                                    height: Math.round(cellW / 0.72),
                                }}
                                radius={15}
                            />
                            {w.remarks ? (
                                <View style={styles.durBadge}>
                                    <T
                                        size={9.5}
                                        weight="700"
                                        color="#FFFFFF"
                                        numberOfLines={1}
                                    >
                                        {w.remarks}
                                    </T>
                                </View>
                            ) : w.durationSec > 0 ? (
                                <View style={styles.durBadge}>
                                    <T size={9.5} weight="700" color="#FFFFFF">
                                        {formatShortDuration(w.durationSec)}
                                    </T>
                                </View>
                            ) : null}
                        </View>
                        <T
                            size={12.5}
                            weight="700"
                            numberOfLines={1}
                            style={{ marginTop: 7 }}
                        >
                            {w.title}
                        </T>
                        <T
                            size={10.5}
                            color={p.faint}
                            numberOfLines={1}
                            style={{ marginTop: 2 }}
                        >
                            {meta}
                        </T>
                    </Pressable>
                );
            })}
        </View>
    );

    const renderCarousel = () => {
        if (carousel.length === 0) return null;
        const autoLabel = cat === 'anime' ? '动漫' : '电影';
        return (
            <View style={{ width: winWidth, height: carouselH }}>
                <ScrollView
                    ref={carouselRef}
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    bounces={false}
                    onMomentumScrollEnd={e => {
                        const idx = Math.round(
                            e.nativeEvent.contentOffset.x /
                                Math.max(1, winWidth),
                        );
                        if (idx >= 0 && idx < carousel.length)
                            setCarouselIndex(idx);
                    }}
                >
                    {carousel.map(w => {
                        const meta = [
                            w.year,
                            w.remarks ||
                                (w.durationSec > 0
                                    ? formatShortDuration(w.durationSec)
                                    : ''),
                            '实时热门',
                        ]
                            .filter(Boolean)
                            .join(' · ');
                        return (
                            <Pressable
                                key={w.key}
                                onPress={() => setDetailWork(w)}
                                style={{ width: winWidth, height: carouselH }}
                            >
                                <DramaCover
                                    uri={w.cover}
                                    style={{
                                        width: winWidth,
                                        height: carouselH,
                                    }}
                                    radius={0}
                                />
                                <LinearGradient
                                    pointerEvents="none"
                                    colors={[
                                        'rgba(0,0,0,0)',
                                        'rgba(0,0,0,0.35)',
                                        'rgba(0,0,0,0.88)',
                                    ]}
                                    style={styles.carouselShade}
                                />
                                <View style={styles.carouselInfo}>
                                    <View style={styles.carouselBadge}>
                                        <T
                                            size={10.5}
                                            weight="700"
                                            color="#FFFFFF"
                                        >{`${autoLabel} · 热门排行`}</T>
                                    </View>
                                    <T
                                        size={22}
                                        weight="800"
                                        color="#FFFFFF"
                                        numberOfLines={1}
                                        style={{ marginTop: 6, lineHeight: 29 }}
                                    >
                                        {w.title}
                                    </T>
                                    <T
                                        size={11.5}
                                        color="rgba(255,255,255,0.86)"
                                        numberOfLines={1}
                                        style={{ marginTop: 2 }}
                                    >
                                        {meta}
                                    </T>
                                </View>
                            </Pressable>
                        );
                    })}
                </ScrollView>
                <View pointerEvents="none" style={styles.dotsRow}>
                    {carousel.map((w, i) => (
                        <View
                            key={`dot-${w.key}`}
                            style={[
                                styles.dot,
                                {
                                    width: i === carouselIndex ? 22 : 6,
                                    backgroundColor:
                                        i === carouselIndex
                                            ? '#FFFFFF'
                                            : 'rgba(255,255,255,0.55)',
                                },
                            ]}
                        />
                    ))}
                </View>
            </View>
        );
    };

    const renderFavorites = () => {
        if (favWorks.length === 0) {
            return (
                <View
                    style={[
                        styles.errorCard,
                        {
                            backgroundColor: p.card,
                            borderColor: p.cardBorder ?? p.line,
                            marginTop: 8,
                        },
                    ]}
                >
                    <View
                        style={[
                            styles.errorIcon,
                            { backgroundColor: p.surface2 },
                        ]}
                    >
                        <Icon name="heart" size={24} color={p.muted} />
                    </View>
                    <T size={14} weight="700" style={{ marginTop: 10 }}>
                        还没有收藏
                    </T>
                    <T
                        size={12}
                        color={p.muted}
                        style={{
                            marginTop: 5,
                            textAlign: 'center',
                            lineHeight: 18,
                        }}
                    >
                        在作品详情页点标题旁的红心，就能把喜欢的内容收在这里
                    </T>
                    <Pressable
                        onPress={() => selectCategory('anime')}
                        style={[
                            styles.retryBtn,
                            { backgroundColor: p.ink, marginTop: 14 },
                        ]}
                    >
                        <T size={12.5} weight={700} color={p.bg}>
                            去动漫找一部
                        </T>
                    </Pressable>
                </View>
            );
        }
        return (
            <View style={styles.favList}>
                {favorites.map(f => {
                    const prog = progressMap.get(f.work_key);
                    const meta = [f.type_name, f.year, f.remarks]
                        .filter(Boolean)
                        .join(' · ');
                    return (
                        <Pressable
                            key={f.work_key}
                            onPress={() => setDetailWork(favoriteToWork(f))}
                            style={({ pressed }) => [
                                styles.favCard,
                                {
                                    backgroundColor: p.card,
                                    borderColor: p.cardBorder ?? p.line,
                                    ...shadowFor(p),
                                },
                                pressed && { opacity: 0.9 },
                            ]}
                        >
                            <DramaCover
                                uri={f.cover}
                                style={styles.favCover}
                                radius={14}
                            />
                            <View style={styles.favBody}>
                                <View style={styles.favTitleRow}>
                                    <T
                                        size={15.5}
                                        weight="800"
                                        color={p.ink}
                                        numberOfLines={1}
                                        style={{ flex: 1 }}
                                    >
                                        {f.title}
                                    </T>
                                    <Pressable
                                        onPress={() => removeFavoriteByTitle(f)}
                                        hitSlop={10}
                                        style={styles.favHeart}
                                        accessibilityLabel="取消收藏"
                                    >
                                        <Icon
                                            name="heartFill"
                                            size={19}
                                            color="#FF3B30"
                                        />
                                    </Pressable>
                                </View>
                                {meta ? (
                                    <T
                                        size={11.5}
                                        weight="600"
                                        color={p.muted}
                                        numberOfLines={1}
                                        style={{ marginTop: 3 }}
                                    >
                                        {meta}
                                    </T>
                                ) : null}
                                <T
                                    size={12}
                                    color={p.ink2}
                                    numberOfLines={2}
                                    style={{ marginTop: 5, lineHeight: 18 }}
                                >
                                    {f.desc || '暂无简介'}
                                </T>
                                <View style={styles.favBottom}>
                                    <View
                                        style={[
                                            styles.sourceDot,
                                            {
                                                backgroundColor:
                                                    f.source_id === 'bili'
                                                        ? '#5AA9E6'
                                                        : '#4CC38A',
                                            },
                                        ]}
                                    />
                                    <T
                                        size={11}
                                        weight="600"
                                        color={p.muted}
                                        numberOfLines={1}
                                        style={{ maxWidth: '52%' }}
                                    >
                                        {f.source_name || '当前源'}
                                    </T>
                                    {prog ? (
                                        <T
                                            size={11}
                                            color={p.faint}
                                            numberOfLines={1}
                                            style={{ marginLeft: 8 }}
                                        >
                                            {relTime(prog.updated_at)}
                                        </T>
                                    ) : null}
                                </View>
                            </View>
                        </Pressable>
                    );
                })}
            </View>
        );
    };

    const renderSearchContent = () => {
        const hasResults = searchGroups.length > 0 || searchBili.length > 0;
        const groupByKey = new Map(searchGroups.map(g => [g.work.key, g]));
        return (
            <View style={styles.sectionWrap}>
                <View style={styles.sectionHead}>
                    <T
                        size={17}
                        weight="800"
                        numberOfLines={1}
                        style={{ flex: 1 }}
                    >
                        {`搜索「${searchTerm}」`}
                    </T>
                    <Pressable onPress={clearSearchState} hitSlop={8}>
                        <T size={12.5} weight="700" color={p.muted}>
                            取消
                        </T>
                    </Pressable>
                </View>
                {showSearching ? (
                    <View style={{ paddingTop: 4 }}>
                        <SkeletonGrid count={9} columns={3} />
                    </View>
                ) : showError ? (
                    <View
                        style={[
                            styles.errorCard,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                            },
                        ]}
                    >
                        <View
                            style={[
                                styles.errorIcon,
                                { backgroundColor: p.surface2 },
                            ]}
                        >
                            <Icon name="tv" size={24} color={p.muted} />
                        </View>
                        <T size={14} weight={700} style={{ marginTop: 10 }}>
                            {sourceInvalid ? showError : '搜索没有成功'}
                        </T>
                        {sourceInvalid ? null : (
                            <T
                                size={12}
                                color={p.muted}
                                style={{
                                    marginTop: 5,
                                    textAlign: 'center',
                                    lineHeight: 18,
                                }}
                            >
                                {showError}
                            </T>
                        )}
                        <View
                            style={{
                                flexDirection: 'row',
                                gap: 8,
                                marginTop: 14,
                            }}
                        >
                            <Pressable
                                onPress={() => void runSearch(searchTerm)}
                                style={[
                                    styles.retryBtn,
                                    { backgroundColor: p.ink },
                                ]}
                            >
                                <T size={12.5} weight={700} color={p.bg}>
                                    重试
                                </T>
                            </Pressable>
                            <Pressable
                                onPress={openPlugin}
                                style={[
                                    styles.retryBtn,
                                    { backgroundColor: p.surface2 },
                                ]}
                            >
                                <T size={12.5} weight={700} color={p.ink2}>
                                    换一个源
                                </T>
                            </Pressable>
                        </View>
                    </View>
                ) : !hasResults ? (
                    <View
                        style={[
                            styles.errorCard,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                            },
                        ]}
                    >
                        <View
                            style={[
                                styles.errorIcon,
                                { backgroundColor: p.surface2 },
                            ]}
                        >
                            <Icon name="search" size={24} color={p.muted} />
                        </View>
                        <T size={14} weight={700} style={{ marginTop: 10 }}>
                            没有找到「{searchTerm}」
                        </T>
                        <T
                            size={12}
                            color={p.muted}
                            style={{ marginTop: 5, textAlign: 'center' }}
                        >
                            换个关键词，或者到「追剧插件」添加更多源再搜
                        </T>
                    </View>
                ) : (
                    <View style={{ gap: 16 }}>
                        {searchFailedSources > 0 ? (
                            <T size={11.5} color={p.muted}>
                                {`有 ${searchFailedSources} 个源未响应，结果来自已响应的源`}
                            </T>
                        ) : null}
                        {searchGroups.length > 0 ? (
                            <View>
                                <View style={styles.searchSectionHead}>
                                    <T size={13} weight="800">
                                        多源结果
                                    </T>
                                    <T
                                        size={10.5}
                                        color={p.faint}
                                    >{`${searchGroups.length} 部 · 同名已合并`}</T>
                                </View>
                                {renderGrid(
                                    searchGroups.map(g => g.work),
                                    w => {
                                        const g = groupByKey.get(w.key);
                                        if (!g) return '';
                                        return g.candidates.length > 1
                                            ? `${g.candidates.length} 个源`
                                            : g.candidates[0]?.sourceName || '';
                                    },
                                )}
                            </View>
                        ) : null}
                        {searchBili.length > 0 ? (
                            <View>
                                <View style={styles.searchSectionHead}>
                                    <T size={13} weight="800">
                                        B站结果
                                    </T>
                                    <T
                                        size={10.5}
                                        color={p.faint}
                                    >{`${searchBili.length} 个 · 不参与合并`}</T>
                                </View>
                                {renderGrid(searchBili)}
                            </View>
                        ) : null}
                    </View>
                )}
            </View>
        );
    };

    const renderMainContent = () => {
        if (searchMode) return renderSearchContent();
        if (cat === 'favorites') {
            return (
                <View style={styles.sectionWrap}>
                    <View style={styles.sectionHead}>
                        <T size={17} weight="800">
                            我的收藏
                        </T>
                        <T
                            size={11.5}
                            color={p.faint}
                        >{`共 ${favWorks.length} 部`}</T>
                    </View>
                    {renderFavorites()}
                </View>
            );
        }
        const title =
            cat === 'anime'
                ? '动漫热门排行榜'
                : cat === 'movie'
                ? '电影热门排行榜'
                : cat === 'hot'
                ? '热门推荐'
                : cat === 'jpkr'
                ? '日韩剧'
                : '欧美剧';
        return (
            <>
                {renderCarousel()}
                <View style={styles.sectionWrap}>
                    <View style={styles.sectionHead}>
                        <T size={17} weight="800">
                            {title}
                        </T>
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 5,
                            }}
                        >
                            <View
                                style={[
                                    styles.liveDot,
                                    {
                                        backgroundColor: error
                                            ? p.faint
                                            : '#36B37E',
                                    },
                                ]}
                            />
                            <T size={11.5} color={p.faint}>
                                {loading
                                    ? '加载中…'
                                    : error
                                    ? `来自 ${activeSource?.name ?? '当前源'}`
                                    : '实时更新'}
                            </T>
                        </View>
                    </View>

                    {showSearching ? (
                        <View style={{ paddingTop: 4 }}>
                            <SkeletonGrid count={9} columns={3} />
                        </View>
                    ) : showError ? (
                        <View
                            style={[
                                styles.errorCard,
                                {
                                    backgroundColor: p.card,
                                    borderColor: p.cardBorder ?? p.line,
                                },
                            ]}
                        >
                            <View
                                style={[
                                    styles.errorIcon,
                                    { backgroundColor: p.surface2 },
                                ]}
                            >
                                <Icon name="tv" size={24} color={p.muted} />
                            </View>
                            <T size={14} weight={700} style={{ marginTop: 10 }}>
                                {sourceInvalid
                                    ? showError
                                    : '这个源暂时没有响应'}
                            </T>
                            {sourceInvalid ? null : (
                                <T
                                    size={12}
                                    color={p.muted}
                                    style={{
                                        marginTop: 5,
                                        textAlign: 'center',
                                        lineHeight: 18,
                                    }}
                                >
                                    {showError}
                                </T>
                            )}
                            <View
                                style={{
                                    flexDirection: 'row',
                                    gap: 8,
                                    marginTop: 14,
                                }}
                            >
                                <Pressable
                                    onPress={() => {
                                        if (!loading) void refresh();
                                    }}
                                    style={[
                                        styles.retryBtn,
                                        { backgroundColor: p.ink },
                                    ]}
                                >
                                    <T size={12.5} weight={700} color={p.bg}>
                                        重试
                                    </T>
                                </Pressable>
                                <Pressable
                                    onPress={openPlugin}
                                    style={[
                                        styles.retryBtn,
                                        { backgroundColor: p.surface2 },
                                    ]}
                                >
                                    <T size={12.5} weight={700} color={p.ink2}>
                                        换一个源
                                    </T>
                                </Pressable>
                            </View>
                        </View>
                    ) : items.length === 0 ? (
                        <View
                            style={[
                                styles.errorCard,
                                {
                                    backgroundColor: p.card,
                                    borderColor: p.cardBorder ?? p.line,
                                },
                            ]}
                        >
                            <View
                                style={[
                                    styles.errorIcon,
                                    { backgroundColor: p.surface2 },
                                ]}
                            >
                                <Icon
                                    name={
                                        cat === 'jpkr' || cat === 'west'
                                            ? 'film'
                                            : 'tv'
                                    }
                                    size={24}
                                    color={p.muted}
                                />
                            </View>
                            <T size={14} weight={700} style={{ marginTop: 10 }}>
                                {cat === 'jpkr' || cat === 'west'
                                    ? `这个源暂时没有${
                                          cat === 'jpkr' ? '日韩' : '欧美'
                                      }内容`
                                    : '这里暂时没有内容'}
                            </T>
                            <T
                                size={12}
                                color={p.muted}
                                style={{
                                    marginTop: 5,
                                    textAlign: 'center',
                                    lineHeight: 18,
                                }}
                            >
                                下拉刷新，或者换一个追剧源试试
                            </T>
                            <Pressable
                                onPress={openPlugin}
                                style={[
                                    styles.retryBtn,
                                    { backgroundColor: p.ink, marginTop: 14 },
                                ]}
                            >
                                <T size={12.5} weight={700} color={p.bg}>
                                    换一个源
                                </T>
                            </Pressable>
                        </View>
                    ) : (
                        <>
                            {renderGrid(items)}
                            {cat !== 'hot' ? (
                                <View style={styles.listFooter}>
                                    {loadingMore ? (
                                        <View
                                            style={{
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                            }}
                                        >
                                            <ActivityIndicator
                                                size="small"
                                                color={p.muted}
                                            />
                                            <T
                                                size={11.5}
                                                color={p.muted}
                                                style={{ marginLeft: 8 }}
                                            >
                                                正在加载更多…
                                            </T>
                                        </View>
                                    ) : loadMoreError ? (
                                        <View style={{ alignItems: 'center' }}>
                                            <T size={11.5} color={p.muted}>
                                                {loadMoreError}
                                            </T>
                                            <Pressable
                                                onPress={() =>
                                                    void loadMore(true)
                                                }
                                                style={[
                                                    styles.retryBtn,
                                                    {
                                                        backgroundColor: p.ink,
                                                        marginTop: 8,
                                                    },
                                                ]}
                                            >
                                                <T
                                                    size={12}
                                                    weight={700}
                                                    color={p.bg}
                                                >
                                                    重新加载
                                                </T>
                                            </Pressable>
                                        </View>
                                    ) : hasMore ? (
                                        <T size={11} color={p.faint}>
                                            上滑继续加载 · 已显示 {items.length}{' '}
                                            部
                                        </T>
                                    ) : (
                                        <T size={11} color={p.faint}>
                                            已经到底了 · 共 {items.length} 部
                                        </T>
                                    )}
                                </View>
                            ) : null}
                        </>
                    )}
                </View>
            </>
        );
    };

    return (
        <View style={{ flex: 1, backgroundColor: p.screenBg }}>
            <ScrollView
                ref={scrollRef}
                stickyHeaderIndices={[1]}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 130 }}
                keyboardShouldPersistTaps="handled"
                scrollEventThrottle={16}
                onScroll={handleScroll}
                onScrollEndDrag={handleScroll}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => void refresh()}
                        tintColor={p.muted}
                        colors={[p.ink]}
                    />
                }
            >
                <View
                    style={[
                        styles.topBar,
                        {
                            backgroundColor:
                                p.screenBg === 'transparent'
                                    ? 'transparent'
                                    : p.screenBg,
                        },
                    ]}
                >
                    <Pressable
                        onPress={openPlugin}
                        style={({ pressed }) => [
                            styles.circleBtn,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                                ...shadowFor(p),
                            },
                            pressed && { opacity: 0.72 },
                        ]}
                        accessibilityLabel="切换追剧源"
                    >
                        <Icon
                            name="plugins"
                            size={19}
                            color={p.ink}
                            strokeWidth={2}
                        />
                    </Pressable>
                    <View
                        style={[
                            styles.searchCapsule,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                                ...shadowFor(p),
                            },
                        ]}
                    >
                        <Icon name="search" size={16} color={p.muted} />
                        <TextInput
                            value={query}
                            onChangeText={setQuery}
                            placeholder={hotHint || trn('搜索电影、剧集、动漫')}
                            placeholderTextColor={p.muted}
                            style={[styles.searchInput, { color: p.ink }]}
                            returnKeyType="search"
                            onSubmitEditing={() => void runSearch()}
                        />
                        {query.trim() ? (
                            <Pressable
                                onPress={() => {
                                    setQuery('');
                                    if (searchMode) clearSearchState();
                                }}
                                hitSlop={8}
                                style={{ padding: 2 }}
                            >
                                <Icon name="close" size={15} color={p.muted} />
                            </Pressable>
                        ) : null}
                    </View>
                    <Pressable
                        onPress={() => onOpenDownloads?.()}
                        style={({ pressed }) => [
                            styles.circleBtn,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                                ...shadowFor(p),
                            },
                            pressed && { opacity: 0.72 },
                        ]}
                        accessibilityLabel="下载管理"
                    >
                        <Icon
                            name="download"
                            size={19}
                            color={p.ink}
                            strokeWidth={2}
                        />
                    </Pressable>
                    <Pressable
                        onPress={() => onOpenSettings?.()}
                        style={({ pressed }) => [
                            styles.circleBtn,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                                ...shadowFor(p),
                            },
                            pressed && { opacity: 0.72 },
                        ]}
                        accessibilityLabel="追剧配置"
                    >
                        <Icon
                            name="settings"
                            size={19}
                            color={p.ink}
                            strokeWidth={2}
                        />
                    </Pressable>
                </View>

                <View
                    style={[
                        styles.catSticky,
                        { backgroundColor: 'transparent' },
                    ]}
                >
                    <View
                        style={[
                            styles.catRow,
                            {
                                backgroundColor: sheetBgOf(p),
                                borderColor: p.cardBorder ?? p.line,
                                ...shadowFor(p),
                            },
                        ]}
                    >
                        {DRAMA_CATEGORIES.map(c => {
                            const active = !searchMode && cat === c.id;
                            return (
                                <Pressable
                                    key={c.id}
                                    onPress={() => selectCategory(c.id)}
                                    style={styles.catTab}
                                >
                                    <T
                                        size={14.5}
                                        weight={active ? '800' : '600'}
                                        color={active ? p.ink : p.muted}
                                    >
                                        {c.label}
                                    </T>
                                    <View
                                        style={[
                                            styles.catUnderline,
                                            {
                                                backgroundColor: active
                                                    ? p.ink
                                                    : 'transparent',
                                            },
                                        ]}
                                    />
                                </Pressable>
                            );
                        })}
                    </View>
                </View>

                <View style={styles.pageBody}>{renderMainContent()}</View>
            </ScrollView>

            {/* 追剧源切换：限高滚动 + 全部源测速，最快一键切换，其余源仍可手动选 */}
            <DramaSourceSheet
                visible={pluginOpen}
                entries={sources.map<DramaSourceSheetEntry>(s => {
                    const speed = pluginSpeeds[s.id];
                    return {
                        key: s.id,
                        source: s,
                        active: s.id === activeSourceId,
                        state:
                            speed?.state ??
                            (s.kind === 'bili' ? 'skip' : 'testing'),
                        ms: speed?.ms,
                    };
                })}
                testingAll={sources.some(
                    s =>
                        s.kind !== 'bili' &&
                        (!pluginSpeeds[s.id] ||
                            pluginSpeeds[s.id]!.state === 'testing'),
                )}
                onClose={() => setPluginOpen(false)}
                onRetest={retestPlugins}
                onPick={key => {
                    if (key === activeSourceId) {
                        setPluginOpen(false);
                        return;
                    }
                    switchSource(key);
                }}
                onManage={() => {
                    setPluginOpen(false);
                    onOpenSettings?.();
                }}
            />

            {/* 详情页：播放器打开时先隐藏，退出播放器后回到详情 */}
            <DramaDetailModal
                visible={!playerActive}
                work={detailWork}
                source={
                    detailWork
                        ? sources.find(s => s.id === detailWork.sourceId)
                        : undefined
                }
                sources={sources}
                detail={detail}
                loading={detailLoading}
                error={detailError}
                knownCandidates={
                    detailWork
                        ? searchGroups.find(
                              g =>
                                  g.work.key === detailWork.key ||
                                  g.candidates.some(
                                      c => c.work.key === detailWork.key,
                                  ),
                          )?.candidates
                        : undefined
                }
                onRetry={() => setDetailTick(t => t + 1)}
                onClose={() => setDetailWork(null)}
                onPlay={playEpisode}
                onSwitchWork={switchDetailToSource}
            />
        </View>
    );
}

const EP_PAGE_SIZE = 16;
const EP_COLS = 4;
const EP_ROWS = 4;
const EP_GAP = 7;
const EP_CHIP_H = 34;
const EP_GRID_H = EP_ROWS * EP_CHIP_H + (EP_ROWS - 1) * EP_GAP;

function formatDramaInfo(remarks?: string): string {
    return (remarks || '')
        .replace(/更新至第\s*(\d+)\s*集/, '更新至第 $1 集')
        .replace(/更新至(\d+)集/, '更新至第 $1 集')
        .replace(/共\s*(\d+)\s*集/, '共 $1 集')
        .trim();
}

function DramaDetailModal({
    visible,
    work,
    source,
    sources,
    detail,
    loading,
    error,
    knownCandidates,
    onRetry,
    onClose,
    onPlay,
    onSwitchWork,
}: {
    visible: boolean;
    work: DramaWork | null;
    source?: DramaSource;
    sources: DramaSource[];
    detail: DramaDetail | null;
    loading: boolean;
    error: string | null;
    knownCandidates?: DramaSearchCandidate[];
    onRetry: () => void;
    onClose: () => void;
    onPlay: (
        detail: DramaDetail,
        epIndex: number,
        source: DramaSource,
        positionSec?: number,
    ) => void;
    onSwitchWork: (
        work: DramaWork,
        epIndex: number,
        positionSec: number,
    ) => void;
}) {
    const p = usePalette();
    const dbVer = useDbVersion();
    const playback = useDramaPlayback();
    const { width: winWidth } = useWindowDimensions();
    const pageWidth = Math.max(240, winWidth - 36);
    const chipW = Math.floor((pageWidth - EP_GAP * (EP_COLS - 1)) / EP_COLS);

    const [active, setActive] = useState<{ key: string; ep: number } | null>(
        null,
    );
    const [epPage, setEpPage] = useState(0);
    const [descOpen, setDescOpen] = useState(false);
    const [srcSheetOpen, setSrcSheetOpen] = useState(false);
    const [srcCandidates, setSrcCandidates] = useState<
        { source: DramaSource; work: DramaWork; active: boolean }[]
    >([]);
    const [srcSpeeds, setSrcSpeeds] = useState<
        Record<string, SourceSpeedState>
    >({});
    const [srcSearching, setSrcSearching] = useState(false);
    const srcSpeedSeq = useRef(0);
    const pagerRef = useRef<any>(null);
    const rangeRef = useRef<any>(null);
    const rangeXRef = useRef<Record<number, number>>({});
    const initKeyRef = useRef('');
    const wasVisibleRef = useRef(false);
    const lastPlaybackEpRef = useRef<number | null>(null);

    const workKey = work?.key ?? '';
    const matchedDetail = detail && detail.work.key === workKey ? detail : null;

    // 切到另一部剧的源后关闭上次的换源弹窗，避免残留测速结果
    useEffect(() => {
        srcSpeedSeq.current += 1;
        setSrcSheetOpen(false);
        setSrcCandidates([]);
        setSrcSpeeds({});
        setSrcSearching(false);
    }, [workKey]);
    const total = matchedDetail?.episodes.length ?? 0;
    const playbackSession = playback.session;
    const playbackEp =
        playbackSession && playbackSession.detail.work.key === workKey
            ? playbackSession.epIndex
            : null;
    const activeEp =
        playbackEp !== null && playbackEp < total
            ? playbackEp
            : active && active.key === workKey && active.ep < total
            ? active.ep
            : null;
    const pageCount = Math.max(1, Math.ceil(total / EP_PAGE_SIZE));
    const rawFavorites = useMemo(() => listDramaFavorites(), [dbVer]);
    const favoriteIdentity = work
        ? {
              work_key: work.key,
              source_id: work.sourceId,
              work_id: work.id,
              title: work.title,
              author: work.author,
              year: work.year,
          }
        : null;
    const favorite =
        favoriteIdentity && rawFavorites.length > 0
            ? rawFavorites.find(f => isSameFavoriteWork(f, favoriteIdentity))
            : undefined;

    // 首次进入详情、切剧或从全屏播放器返回时，按历史记录恢复集数并翻到对应页
    useEffect(() => {
        if (!work) {
            initKeyRef.current = '';
            wasVisibleRef.current = false;
            setActive(cur => (cur ? null : cur));
            return;
        }
        if (!visible) {
            wasVisibleRef.current = false;
            return;
        }
        if (!detail || detail.work.key !== work.key) return;
        const needInit =
            !wasVisibleRef.current ||
            initKeyRef.current !== work.key ||
            !active ||
            active.key !== work.key;
        if (!needInit) return;
        wasVisibleRef.current = true;
        initKeyRef.current = work.key;
        const eps = detail.episodes;
        if (eps.length === 0) {
            setActive({ key: work.key, ep: 0 });
            setEpPage(0);
            return;
        }
        const prog = listDramaProgress().find(x => x.bvid === work.key);
        const idx = prog
            ? Math.min(Math.max(0, prog.current_episode - 1), eps.length - 1)
            : 0;
        setActive({ key: work.key, ep: idx });
        const pg = Math.floor(idx / EP_PAGE_SIZE);
        setEpPage(pg);
        requestAnimationFrame(() =>
            pagerRef.current?.scrollTo({ x: pg * pageWidth, animated: false }),
        );
    }, [visible, workKey, detail, active, pageWidth]);

    // 自动连播 / 全屏播放切集后，让内嵌选集页与顶部范围标签跟着当前播放集翻页
    useEffect(() => {
        if (
            !visible ||
            !work ||
            total === 0 ||
            playbackEp === null ||
            playbackEp >= total
        ) {
            if (!visible || playbackEp === null)
                lastPlaybackEpRef.current = null;
            return;
        }
        if (lastPlaybackEpRef.current === playbackEp) return;
        lastPlaybackEpRef.current = playbackEp;
        setActive({ key: work.key, ep: playbackEp });
        const pg = Math.floor(playbackEp / EP_PAGE_SIZE);
        setEpPage(prev => {
            if (prev !== pg) {
                requestAnimationFrame(() =>
                    pagerRef.current?.scrollTo({
                        x: pg * pageWidth,
                        animated: false,
                    }),
                );
            }
            return pg;
        });
    }, [visible, workKey, total, playbackEp, pageWidth]);

    // 旋转/尺寸变化时把选集分页滚回当前页
    useEffect(() => {
        if (!visible) return;
        pagerRef.current?.scrollTo({ x: epPage * pageWidth, animated: false });
    }, [pageWidth]);

    // 顶部集数范围标签跟随当前页横向滚动，保证当前范围始终可见
    useEffect(() => {
        if (!visible) return;
        const x = rangeXRef.current[epPage] ?? epPage * 58;
        rangeRef.current?.scrollTo({ x: Math.max(0, x - 12), animated: true });
    }, [epPage, visible, total]);

    if (!work) return null;

    const shown = matchedDetail;
    const title = shown?.title || work.title;
    const sourceName = source?.name || '';
    const infoLine = [
        sourceName,
        shown?.typeName || work.typeName,
        shown?.year || work.year,
        shown?.area || work.area,
        formatDramaInfo(shown?.remarks) || (total > 0 ? `共 ${total} 集` : ''),
    ]
        .filter(Boolean)
        .join(' · ');
    const descText = (shown?.desc || work.desc || '').trim();
    const modalCover = shown?.cover || work.cover || '';
    const descFoldable = descText.length > 48;
    const detailReady = !!shown && !!source && !error;
    const pages: DramaEpisode[][] = [];
    if (shown) {
        for (let i = 0; i < shown.episodes.length; i += EP_PAGE_SIZE) {
            pages.push(shown.episodes.slice(i, i + EP_PAGE_SIZE));
        }
    }

    const toggleFavorite = () => {
        if (!work) return;
        if (favorite) {
            removeFavoriteByTitle(favorite);
            return;
        }
        const w = shown ?? work;
        saveDramaFavorite({
            work_key: work.key,
            source_id: work.sourceId,
            work_id: work.id,
            title: w.title,
            cover: w.cover,
            author: w.author,
            type_name: w.typeName,
            year: w.year,
            area: w.area,
            remarks: w.remarks,
            desc: w.desc,
            source_name: source?.name || '',
        });
    };

    const selectEpisode = (idx: number) => {
        if (!shown || idx < 0 || idx >= shown.episodes.length) return;
        setActive({ key: work.key, ep: idx });
        if (playbackEp !== null && playbackEp !== idx)
            playback.switchEpisode(idx);
        const pg = Math.floor(idx / EP_PAGE_SIZE);
        setEpPage(pg);
        pagerRef.current?.scrollTo({ x: pg * pageWidth, animated: true });
    };

    const openSourceSheet = async () => {
        if (!work) return;
        const seq = ++srcSpeedSeq.current;
        setSrcSheetOpen(true);
        setSrcSearching(false);
        const initial: {
            source: DramaSource;
            work: DramaWork;
            active: boolean;
        }[] = [];
        const seen = new Set<string>();
        if (source) {
            initial.push({ source, work: shown?.work ?? work, active: true });
            seen.add(source.id);
        }
        for (const cand of knownCandidates ?? []) {
            if (seen.has(cand.sourceId)) continue;
            const src = sources.find(s => s.id === cand.sourceId);
            if (!src) continue;
            seen.add(src.id);
            initial.push({ source: src, work: cand.work, active: false });
        }
        setSrcCandidates(initial);
        const initSpeeds: Record<string, SourceSpeedState> = {};
        for (const c of initial) initSpeeds[c.source.id] = { state: 'testing' };
        setSrcSpeeds(initSpeeds);

        const testOne = (cand: {
            source: DramaSource;
            work: DramaWork;
            active: boolean;
        }) => {
            void testDramaWorkSpeed(cand.source, cand.work).then(res => {
                if (seq !== srcSpeedSeq.current) return;
                if (res.ok && res.detail) {
                    setCachedDrama(
                        detailCacheKey(res.detail.work.key),
                        res.detail,
                    );
                    setSrcSpeeds(prev => ({
                        ...prev,
                        [cand.source.id]: { state: 'ok', ms: res.ms },
                    }));
                } else {
                    setSrcSpeeds(prev => ({
                        ...prev,
                        [cand.source.id]: { state: 'error', error: res.error },
                    }));
                }
            });
        };
        for (const c of initial) testOne(c);

        const missing = sources.filter(
            s => s.kind === 'cms' && !!s.api && !seen.has(s.id),
        );
        if (missing.length === 0) return;
        setSrcSearching(true);
        try {
            const found = await findDramaAlternatives(missing, work, 6000);
            if (seq !== srcSpeedSeq.current) return;
            const added: {
                source: DramaSource;
                work: DramaWork;
                active: boolean;
            }[] = [];
            for (const cand of found) {
                if (seen.has(cand.sourceId)) continue;
                const src = sources.find(s => s.id === cand.sourceId);
                if (!src) continue;
                seen.add(src.id);
                added.push({ source: src, work: cand.work, active: false });
            }
            if (added.length > 0) {
                setSrcCandidates(prev => [...prev, ...added]);
                const testing: Record<string, SourceSpeedState> = {};
                for (const c of added)
                    testing[c.source.id] = { state: 'testing' };
                setSrcSpeeds(prev => ({ ...prev, ...testing }));
                for (const c of added) testOne(c);
            }
        } catch {
            // 找其他源失败时保留已列出的源
        } finally {
            if (seq === srcSpeedSeq.current) setSrcSearching(false);
        }
    };

    const pickDetailSource = (sourceId: string) => {
        const cand = srcCandidates.find(c => c.source.id === sourceId);
        if (!cand) return;
        setSrcSheetOpen(false);
        if (source && cand.source.id === source.id) return;
        const ep = activeEp ?? 0;
        const sessionMatches =
            !!playbackSession &&
            playbackSession.detail.work.key === workKey &&
            playbackSession.source.id === source?.id;
        const saved = listDramaProgress().find(x => x.bvid === workKey);
        const pos = sessionMatches
            ? playback.current
            : saved?.position_sec ?? 0;
        if (sessionMatches) playback.persistNow(pos);
        onSwitchWork(cand.work, ep, pos);
    };

    const closeDetail = () => {
        playback.stop();
        onClose();
    };

    const goPage = (pg: number) => {
        const next = Math.max(0, Math.min(pageCount - 1, pg));
        setEpPage(next);
        pagerRef.current?.scrollTo({ x: next * pageWidth, animated: true });
    };

    return (
        <Modal
            visible={visible}
            transparent
            animationType="slide"
            onRequestClose={closeDetail}
        >
            {visible ? (
                <GestureHandlerRootView style={{ flex: 1 }}>
                    <View style={{ flex: 1, backgroundColor: p.bg }}>
                        {p.screenBg === 'transparent' ? (
                            <SceneBackdrop />
                        ) : null}
                        <SafeAreaView
                            style={{ flex: 1, backgroundColor: 'transparent' }}
                            edges={['top', 'bottom']}
                        >
                            <View style={styles.modalHead}>
                                <RoundButton
                                    icon="back"
                                    onPress={closeDetail}
                                />
                                <T
                                    size={15}
                                    weight="700"
                                    style={{ flex: 1, textAlign: 'center' }}
                                    numberOfLines={1}
                                >
                                    {title}
                                </T>
                                <View style={{ width: 38 }} />
                            </View>

                            {/* 方案 B：画面通栏 16:9 贴边，顶部栏在画面之上，标题/简介/选集保持 18dp 边距 */}
                            <View
                                style={[
                                    styles.inlinePlayerWrap,
                                    { backgroundColor: '#07090D' },
                                ]}
                            >
                                {loading || (!shown && !error) ? (
                                    <View
                                        pointerEvents="none"
                                        style={StyleSheet.absoluteFill}
                                    >
                                        {modalCover ? (
                                            <Image
                                                source={{
                                                    uri: modalCover,
                                                    headers:
                                                        coverHeaders(
                                                            modalCover,
                                                        ),
                                                }}
                                                resizeMode="cover"
                                                blurRadius={12}
                                                style={StyleSheet.absoluteFill}
                                            />
                                        ) : null}
                                        <View
                                            style={[
                                                StyleSheet.absoluteFill,
                                                {
                                                    backgroundColor:
                                                        'rgba(7,9,13,0.68)',
                                                },
                                            ]}
                                        />
                                    </View>
                                ) : null}
                                {loading ? (
                                    <View style={styles.inlineState}>
                                        <ActivityIndicator color="rgba(255,255,255,0.82)" />
                                        <T
                                            size={11.5}
                                            color="rgba(255,255,255,0.68)"
                                            style={{ marginTop: 7 }}
                                        >
                                            正在获取详情…
                                        </T>
                                    </View>
                                ) : error || !shown || !source ? (
                                    <View style={styles.inlineState}>
                                        <T
                                            size={12}
                                            color="rgba(255,255,255,0.68)"
                                            style={{
                                                textAlign: 'center',
                                                lineHeight: 18,
                                            }}
                                        >
                                            {error || '详情加载失败'}
                                        </T>
                                        <View
                                            style={{
                                                flexDirection: 'row',
                                                gap: 8,
                                                marginTop: 9,
                                            }}
                                        >
                                            <Pressable
                                                onPress={onRetry}
                                                style={[
                                                    styles.retryBtn,
                                                    { backgroundColor: p.ink },
                                                ]}
                                            >
                                                <T
                                                    size={11.5}
                                                    weight={700}
                                                    color={p.bg}
                                                >
                                                    重试
                                                </T>
                                            </Pressable>
                                            <Pressable
                                                onPress={() =>
                                                    void openSourceSheet()
                                                }
                                                style={[
                                                    styles.retryBtn,
                                                    {
                                                        backgroundColor:
                                                            'rgba(255,255,255,0.14)',
                                                    },
                                                ]}
                                            >
                                                <T
                                                    size={11.5}
                                                    weight={700}
                                                    color="#FFFFFF"
                                                >
                                                    换一个源
                                                </T>
                                            </Pressable>
                                        </View>
                                    </View>
                                ) : activeEp === null ? (
                                    <View style={styles.inlineState}>
                                        <ActivityIndicator color="rgba(255,255,255,0.82)" />
                                    </View>
                                ) : (
                                    <DramaInlinePlayer
                                        detail={shown}
                                        source={source}
                                        epIndex={activeEp}
                                        onFullscreen={(idx, pos) =>
                                            onPlay(shown, idx, source, pos)
                                        }
                                        onNextEpisode={() =>
                                            selectEpisode(activeEp + 1)
                                        }
                                        onSwitchSource={() =>
                                            void openSourceSheet()
                                        }
                                    />
                                )}
                            </View>

                            <View style={{ flex: 1, paddingHorizontal: 18 }}>
                                <View style={styles.detailTitleRow}>
                                    <T
                                        size={20}
                                        weight="800"
                                        color={p.ink}
                                        numberOfLines={1}
                                        adjustsFontSizeToFit
                                        minimumFontScale={0.72}
                                        style={{ flex: 1, lineHeight: 26 }}
                                    >
                                        {title}
                                    </T>
                                    <Pressable
                                        onPress={toggleFavorite}
                                        hitSlop={10}
                                        style={styles.detailFavBtn}
                                        accessibilityLabel={
                                            favorite ? '取消收藏' : '收藏'
                                        }
                                    >
                                        <Icon
                                            name={
                                                favorite ? 'heartFill' : 'heart'
                                            }
                                            size={23}
                                            color={
                                                favorite ? '#FF3B30' : p.muted
                                            }
                                            strokeWidth={2}
                                        />
                                    </Pressable>
                                </View>
                                {infoLine ? (
                                    <View style={styles.detailInfoRow}>
                                        <T
                                            size={11}
                                            color={p.muted}
                                            numberOfLines={1}
                                            adjustsFontSizeToFit
                                            minimumFontScale={0.78}
                                            style={{ flex: 1 }}
                                        >
                                            {infoLine}
                                        </T>
                                        <Pressable
                                            onPress={() =>
                                                void openSourceSheet()
                                            }
                                            hitSlop={6}
                                            style={[
                                                styles.detailSourceBtn,
                                                {
                                                    backgroundColor: p.surface2,
                                                    borderColor:
                                                        p.cardBorder ?? p.line,
                                                },
                                            ]}
                                        >
                                            <T
                                                size={10.5}
                                                weight="800"
                                                color={p.ink2}
                                            >
                                                换源
                                            </T>
                                        </Pressable>
                                    </View>
                                ) : null}

                                {detailReady ? (
                                    <View style={styles.descRow}>
                                        <T
                                            size={12.5}
                                            color={p.ink2}
                                            style={{ flex: 1, lineHeight: 19 }}
                                            numberOfLines={2}
                                        >
                                            {descText || '暂无简介'}
                                        </T>
                                        {descFoldable ? (
                                            <Pressable
                                                onPress={() =>
                                                    setDescOpen(true)
                                                }
                                                hitSlop={8}
                                                style={styles.descMore}
                                            >
                                                <T
                                                    size={11.5}
                                                    weight="800"
                                                    color={p.ink2}
                                                >
                                                    展开
                                                </T>
                                            </Pressable>
                                        ) : null}
                                    </View>
                                ) : null}

                                {detailReady && total > 0 ? (
                                    <View style={{ marginTop: 8, flex: 1 }}>
                                        <View style={styles.epHead}>
                                            <T
                                                size={14}
                                                weight="800"
                                                color={p.ink}
                                            >
                                                选集
                                            </T>
                                            <T size={11} color={p.faint}>
                                                共 {total} 集
                                            </T>
                                        </View>
                                        <ScrollView
                                            ref={rangeRef}
                                            horizontal
                                            showsHorizontalScrollIndicator={
                                                false
                                            }
                                            style={{
                                                marginTop: 5,
                                                flexGrow: 0,
                                            }}
                                            contentContainerStyle={{
                                                gap: 6,
                                                alignItems: 'center',
                                            }}
                                        >
                                            {pages.map((_, pg) => {
                                                const start =
                                                    pg * EP_PAGE_SIZE + 1;
                                                const end = Math.min(
                                                    total,
                                                    (pg + 1) * EP_PAGE_SIZE,
                                                );
                                                const tabActive = pg === epPage;
                                                return (
                                                    <Pressable
                                                        key={`range-${pg}`}
                                                        onLayout={e => {
                                                            rangeXRef.current[
                                                                pg
                                                            ] =
                                                                e.nativeEvent.layout.x;
                                                        }}
                                                        onPress={() =>
                                                            goPage(pg)
                                                        }
                                                        style={[
                                                            styles.rangeTab,
                                                            {
                                                                backgroundColor:
                                                                    tabActive
                                                                        ? p.ink
                                                                        : p.card,
                                                                borderColor:
                                                                    tabActive
                                                                        ? p.ink
                                                                        : p.cardBorder ??
                                                                          p.line,
                                                            },
                                                        ]}
                                                    >
                                                        <T
                                                            size={11}
                                                            weight={
                                                                tabActive
                                                                    ? '800'
                                                                    : '600'
                                                            }
                                                            color={
                                                                tabActive
                                                                    ? p.bg
                                                                    : p.ink2
                                                            }
                                                        >
                                                            {`${start}-${end}`}
                                                        </T>
                                                    </Pressable>
                                                );
                                            })}
                                        </ScrollView>
                                        <ScrollView
                                            ref={pagerRef}
                                            horizontal
                                            pagingEnabled
                                            scrollEnabled={pageCount > 1}
                                            showsHorizontalScrollIndicator={
                                                false
                                            }
                                            bounces={false}
                                            onMomentumScrollEnd={e => {
                                                const pg = Math.round(
                                                    e.nativeEvent.contentOffset
                                                        .x / pageWidth,
                                                );
                                                if (pg >= 0 && pg < pageCount)
                                                    setEpPage(pg);
                                            }}
                                            style={{
                                                marginTop: 7,
                                                width: pageWidth,
                                                height: EP_GRID_H,
                                            }}
                                        >
                                            {pages.map((list, pg) => (
                                                <View
                                                    key={`page-${pg}`}
                                                    style={{
                                                        width: pageWidth,
                                                        height: EP_GRID_H,
                                                        flexDirection: 'row',
                                                        flexWrap: 'wrap',
                                                        alignContent:
                                                            'flex-start',
                                                        gap: EP_GAP,
                                                    }}
                                                >
                                                    {list.map((ep, j) => {
                                                        const i =
                                                            pg * EP_PAGE_SIZE +
                                                            j;
                                                        const isActive =
                                                            i === activeEp;
                                                        return (
                                                            <Pressable
                                                                key={`${ep.name}-${i}`}
                                                                onPress={() =>
                                                                    selectEpisode(
                                                                        i,
                                                                    )
                                                                }
                                                                style={[
                                                                    styles.epChipNew,
                                                                    {
                                                                        width: chipW,
                                                                        height: EP_CHIP_H,
                                                                        backgroundColor:
                                                                            isActive
                                                                                ? p.ink
                                                                                : p.card,
                                                                        borderColor:
                                                                            isActive
                                                                                ? p.ink
                                                                                : p.cardBorder ??
                                                                                  p.line,
                                                                    },
                                                                ]}
                                                            >
                                                                <T
                                                                    size={10.5}
                                                                    weight={
                                                                        isActive
                                                                            ? '800'
                                                                            : '600'
                                                                    }
                                                                    color={
                                                                        isActive
                                                                            ? p.bg
                                                                            : p.ink2
                                                                    }
                                                                    numberOfLines={
                                                                        1
                                                                    }
                                                                >
                                                                    {ep.name ||
                                                                        `第 ${
                                                                            i +
                                                                            1
                                                                        } 集`}
                                                                </T>
                                                            </Pressable>
                                                        );
                                                    })}
                                                </View>
                                            ))}
                                        </ScrollView>
                                    </View>
                                ) : null}
                            </View>

                            {/* 简介浮层：全文在浮层内部滚动，详情页本身固定一屏 */}
                            <Modal
                                visible={descOpen}
                                transparent
                                animationType="fade"
                                onRequestClose={() => setDescOpen(false)}
                            >
                                <View
                                    style={[
                                        styles.descMask,
                                        { backgroundColor: p.scrim },
                                    ]}
                                >
                                    <Pressable
                                        style={StyleSheet.absoluteFill}
                                        onPress={() => setDescOpen(false)}
                                    />
                                    <View
                                        style={[
                                            styles.descCard,
                                            {
                                                backgroundColor: sheetBgOf(p),
                                                borderColor:
                                                    p.cardBorder ?? p.line,
                                            },
                                        ]}
                                    >
                                        <View style={styles.descHead}>
                                            <T
                                                size={16}
                                                weight="800"
                                                color={p.ink}
                                            >
                                                简介
                                            </T>
                                            <RoundButton
                                                icon="close"
                                                size={32}
                                                onPress={() =>
                                                    setDescOpen(false)
                                                }
                                            />
                                        </View>
                                        <ScrollView
                                            showsVerticalScrollIndicator={false}
                                            contentContainerStyle={{
                                                paddingBottom: 6,
                                            }}
                                        >
                                            <T
                                                size={13.5}
                                                color={p.ink2}
                                                style={{ lineHeight: 22 }}
                                            >
                                                {descText}
                                            </T>
                                        </ScrollView>
                                    </View>
                                </View>
                            </Modal>

                            {/* 本剧换源：展示当前源 + 其他有同作品的源，按本剧测速标出最快并可一键切换 */}
                            <DramaSourceSheet
                                visible={srcSheetOpen}
                                title="切换本剧源"
                                hint="按本剧加载速度测速；切源会自动保留当前集和播放进度"
                                entries={srcCandidates.map<DramaSourceSheetEntry>(
                                    c => {
                                        const speed = srcSpeeds[c.source.id];
                                        return {
                                            key: c.source.id,
                                            source: c.source,
                                            active: c.source.id === source?.id,
                                            state: speed?.state ?? 'testing',
                                            ms: speed?.ms,
                                        };
                                    },
                                )}
                                testingAll={
                                    srcSearching ||
                                    srcCandidates.some(
                                        c =>
                                            !srcSpeeds[c.source.id] ||
                                            srcSpeeds[c.source.id]!.state ===
                                                'testing',
                                    )
                                }
                                onClose={() => {
                                    srcSpeedSeq.current += 1;
                                    setSrcSheetOpen(false);
                                    setSrcSearching(false);
                                }}
                                onPick={pickDetailSource}
                            />
                        </SafeAreaView>
                    </View>
                </GestureHandlerRootView>
            ) : null}
        </Modal>
    );
}

const styles = StyleSheet.create({
    topBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 14,
        paddingTop: 6,
        paddingBottom: 8,
    },
    circleBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
    },
    searchCapsule: {
        flex: 1,
        height: 42,
        borderRadius: 21,
        borderWidth: 1,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 13,
        gap: 7,
    },
    searchInput: { flex: 1, fontSize: 13.5, paddingVertical: 0 },
    catSticky: {
        paddingHorizontal: 14,
        paddingTop: 2,
        paddingBottom: 10,
    },
    catRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        paddingHorizontal: 10,
        height: 44,
        borderRadius: 22,
        borderWidth: 1,
    },
    catTab: {
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 4,
        minWidth: 40,
    },
    catUnderline: {
        width: 18,
        height: 3,
        borderRadius: 2,
        marginTop: 3,
    },
    pageBody: { flex: 1 },
    sectionWrap: {
        paddingHorizontal: 18,
    },
    sectionHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 14,
        marginBottom: 11,
    },
    searchSectionHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 10,
    },
    liveDot: { width: 6, height: 6, borderRadius: 3 },
    carouselShade: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: '82%',
    },
    carouselInfo: {
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: 32,
    },
    carouselBadge: {
        alignSelf: 'flex-start',
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 5,
        backgroundColor: 'rgba(20,21,24,0.56)',
    },
    dotsRow: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
    },
    dot: { height: 6, borderRadius: 3 },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'flex-start',
        columnGap: 10,
        rowGap: 14,
    },
    videoCell: {},
    posterWrap: { borderRadius: 15, overflow: 'hidden', position: 'relative' },
    durBadge: {
        position: 'absolute',
        right: 6,
        bottom: 6,
        maxWidth: '86%',
        paddingHorizontal: 6,
        paddingVertical: 2,
        borderRadius: 7,
        backgroundColor: 'rgba(0,0,0,0.58)',
    },
    errorCard: {
        alignItems: 'center',
        borderRadius: 22,
        borderWidth: 1,
        paddingVertical: 26,
        paddingHorizontal: 20,
    },
    errorIcon: {
        width: 52,
        height: 52,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    retryBtn: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
    listFooter: { alignItems: 'center', paddingVertical: 18 },
    favList: { gap: 12 },
    favCard: {
        flexDirection: 'row',
        borderRadius: 18,
        borderWidth: 1,
        padding: 10,
    },
    favCover: { width: 88, height: 118, borderRadius: 14 },
    favBody: { flex: 1, marginLeft: 12, minHeight: 118 },
    favTitleRow: { flexDirection: 'row', alignItems: 'center' },
    favHeart: {
        width: 28,
        height: 28,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 4,
    },
    favBottom: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 'auto',
        paddingTop: 4,
    },
    sourceDot: { width: 6, height: 6, borderRadius: 3, marginRight: 5 },
    pluginMask: {
        flex: 1,
        alignItems: 'center',
    },
    pluginCard: {
        borderRadius: 24,
        borderWidth: 1,
        padding: 16,
        shadowColor: '#000000',
        shadowOpacity: 0.18,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 10 },
        elevation: 16,
    },
    pluginHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
        paddingHorizontal: 2,
    },
    pluginClose: {
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pluginRow: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 16,
        paddingHorizontal: 11,
        paddingVertical: 9,
    },
    pluginBadge: {
        width: 36,
        height: 36,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pluginCheck: {
        width: 22,
        height: 22,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pluginRadio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5 },
    pluginDivider: {
        height: StyleSheet.hairlineWidth,
        marginVertical: 12,
        marginHorizontal: 4,
    },
    pluginManage: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        paddingVertical: 6,
    },
    modalHead: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 18,
        paddingVertical: 8,
    },
    inlinePlayerWrap: {
        width: '100%',
        aspectRatio: 16 / 9,
        overflow: 'hidden',
    },
    inlineState: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 18,
    },
    detailTitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 10,
        gap: 6,
    },
    detailFavBtn: {
        width: 34,
        height: 34,
        alignItems: 'center',
        justifyContent: 'center',
    },
    detailInfoRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginTop: 3,
    },
    detailSourceBtn: {
        borderRadius: 999,
        borderWidth: 1,
        paddingHorizontal: 9,
        paddingVertical: 3,
    },
    descRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 8,
        marginTop: 8,
        minHeight: 38,
    },
    descMore: { paddingLeft: 4, paddingTop: 1 },
    epHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
    },
    rangeTab: {
        borderRadius: 999,
        borderWidth: 1,
        paddingHorizontal: 10,
        paddingVertical: 5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    epChipNew: {
        borderRadius: 10,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 4,
    },
    descMask: { flex: 1, justifyContent: 'center', paddingHorizontal: 18 },
    descCard: {
        maxHeight: '72%',
        borderRadius: 22,
        borderWidth: 1,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 10,
    },
    descHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 6,
    },
});
