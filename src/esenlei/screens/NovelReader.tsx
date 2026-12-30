import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    BackHandler,
    FlatList,
    Pressable,
    ScrollView,
    StatusBar,
    StyleSheet,
    useWindowDimensions,
    View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../icons';
import { cleanChapterText, fetchOnlineContent, loadNovelSources } from '../novelSourceEngine';
import {
    getNovelBook,
    getNovelChapter,
    getNovelPref,
    listNovelChapters,
    saveNovelProgress,
    setNovelPref,
    updateNovelChapterContent,
} from '../novelStore';
import { T } from '../ui';

import type { NovelBook, NovelChapter } from '../novelTypes';


type TurnMode = 'cover' | 'simulation' | 'vertical' | 'scroll';
type ReaderBg = 'paper' | 'white' | 'green' | 'dark';
type ReaderPrefs = { fontSize: number; lineHeight: number; turn: TurnMode; bg: ReaderBg };

const DEFAULT_PREFS: ReaderPrefs = { fontSize: 18, lineHeight: 31, turn: 'cover', bg: 'paper' };
const BG: Record<ReaderBg, { bg: string; ink: string; subtle: string; bar: string }> = {
    paper: { bg: '#F5EEDC', ink: '#2A2419', subtle: 'rgba(42,36,25,0.55)', bar: 'rgba(245,238,220,0.96)' },
    white: { bg: '#FCFCFA', ink: '#1C1D20', subtle: 'rgba(28,29,32,0.55)', bar: 'rgba(252,252,250,0.96)' },
    green: { bg: '#DFEBDD', ink: '#1F2A20', subtle: 'rgba(31,42,32,0.55)', bar: 'rgba(223,235,221,0.96)' },
    dark: { bg: '#15171C', ink: '#C7CAD1', subtle: 'rgba(199,202,209,0.5)', bar: 'rgba(21,23,28,0.96)' },
};
const TURN_OPTIONS: { id: TurnMode; label: string }[] = [
    { id: 'cover', label: '覆盖' },
    { id: 'simulation', label: '仿真' },
    { id: 'vertical', label: '上下' },
    { id: 'scroll', label: '滚动' },
];
const BG_OPTIONS: { id: ReaderBg; label: string; color: string }[] = [
    { id: 'white', label: '纯白', color: '#FCFCFA' },
    { id: 'paper', label: '羊皮纸', color: '#F5EEDC' },
    { id: 'green', label: '护眼绿', color: '#DFEBDD' },
    { id: 'dark', label: '夜间', color: '#15171C' },
];

function paginate(text: string, size: number): string[] {
    if (size <= 0) return [text];
    const pages: string[] = [];
    const clean = text.replace(/^\n+/, '');
    let page = '';
    // 按段落/换行优先分页：不把一句话拦腰切断；超长段落再按字数硬切
    const pushPage = () => {
        if (page.length) {
            pages.push(page);
            page = '';
        }
    };
    for (const line of clean.split('\n')) {
        let rest = line;
        while (rest.length > 0) {
            const remain = size - page.length - (page.length ? 1 : 0);
            if (remain <= 0) {
                pushPage();
                continue;
            }
            if (rest.length <= remain) {
                page = page.length ? `${page}\n${rest}` : rest;
                rest = '';
            } else {
                if (page.length) {
                    pushPage();
                    continue;
                }
                page = rest.slice(0, size);
                rest = rest.slice(size);
                pushPage();
            }
        }
        // 空行保留成一个段落间隔
        if (!line && page.length) page += '\n';
    }
    pushPage();
    return pages.length ? pages : [''];
}

export function NovelReader({ bookId, onBack }: { bookId: string; onBack: () => void }) {
    const { width, height } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const [book, setBook] = useState<NovelBook | null>(() => getNovelBook(bookId));
    const [chapters, setChapters] = useState<NovelChapter[]>(() => listNovelChapters(bookId));
    const [chapterIdx, setChapterIdx] = useState(() => {
        const b = getNovelBook(bookId);
        return b ? Math.max(0, Math.min(b.current_chapter, Math.max(0, b.total_chapters - 1))) : 0;
    });
    const [content, setContent] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [retryTick, setRetryTick] = useState(0);
    const [prefs, setPrefs] = useState<ReaderPrefs>(() => ({ ...DEFAULT_PREFS, ...getNovelPref<Partial<ReaderPrefs>>('novel_reader_prefs_v1', {}) }));
    const [dirOpen, setDirOpen] = useState(false);
    const [setOpen, setSetOpen] = useState(false);
    const [pageIdx, setPageIdx] = useState(0);
    const [bodyH, setBodyH] = useState(() => Math.max(260, height - 180));
    const listRef = useRef<FlatList<string>>(null);
    const scrollRatioRef = useRef(0);
    const initialOffsetRef = useRef<number>(getNovelBook(bookId)?.current_offset ?? 0);
    const needInitialPageRef = useRef(true);
    const chapterIdxRef = useRef(chapterIdx);
    chapterIdxRef.current = chapterIdx;
    const prefsRef = useRef(prefs);
    prefsRef.current = prefs;

    const bg = BG[prefs.bg];
    const colorScheme = bg;
    const paged = prefs.turn !== 'scroll';
    const horizontalPaged = prefs.turn === 'cover' || prefs.turn === 'simulation';
    const charsPerPage = useMemo(() => {
        const rows = Math.max(6, Math.floor((height - 230) / prefs.lineHeight));
        const cols = Math.max(10, Math.floor((width - 52) / prefs.fontSize));
        return Math.max(120, rows * cols);
    }, [width, height, prefs.fontSize, prefs.lineHeight]);
    const pages = useMemo(() => (paged ? paginate(content, charsPerPage) : []), [paged, content, charsPerPage]);
    const pagesLenRef = useRef(1);
    pagesLenRef.current = Math.max(1, pages.length);
    const pageIdxRef = useRef(0);
    pageIdxRef.current = pageIdx;
    const charsPerPageRef = useRef(charsPerPage);
    charsPerPageRef.current = charsPerPage;
    const contentLenRef = useRef(0);
    contentLenRef.current = content.length;

    // 加载当前章节（在线章节按需拉取并缓存）
    const loadChapter = useCallback(
        async (idx: number, keepInitial = false) => {
            const ch = getNovelChapter(bookId, idx);
            if (!ch) {
                setError('没有找到这一章');
                setLoading(false);
                return;
            }
            setChapterIdx(idx);
            setLoading(true);
            setError('');
            setContent('');
            setPageIdx(0);
            if (!keepInitial) {
                initialOffsetRef.current = 0;
                needInitialPageRef.current = true;
            }
            try {
                if (ch.content) {
                    let cached = ch.content;
                    const cachedBook = getNovelBook(bookId);
                    if (cachedBook?.source_type === 'online') {
                        // 旧缓存可能是未清洗的接口原文，命中缓存时也补一次清洗并回写
                        const cleaned = cleanChapterText(cached);
                        if (cleaned && cleaned !== cached) {
                            updateNovelChapterContent(bookId, idx, cleaned);
                            cached = cleaned;
                        }
                    }
                    setContent(cached);
                    setLoading(false);
                    return;
                }
                const b = getNovelBook(bookId);
                if (!b || b.source_type !== 'online') throw new Error('这一章是空的');
                const source = loadNovelSources().find(s => s.id === b.source_id);
                if (!source) throw new Error('这个在线书源已不存在');
                const fetched = await fetchOnlineContent(source, b.book_url, ch.url);
                updateNovelChapterContent(bookId, idx, fetched.text);
                setContent(fetched.text);
                setLoading(false);
            } catch (e) {
                setError(e instanceof Error ? e.message : '章节加载失败');
                setLoading(false);
            }
        },
        [bookId],
    );

    useEffect(() => {
        setBook(getNovelBook(bookId));
        setChapters(listNovelChapters(bookId));
        void loadChapter(chapterIdxRef.current, true);
         
    }, [bookId, retryTick]);

    const persist = useCallback(
        (idx: number, offset: number, progress: number) => {
            saveNovelProgress(bookId, idx, offset, progress);
            setBook(getNovelBook(bookId));
        },
        [bookId],
    );

    // 初始定位到上次阅读位置（分页模式）
    useEffect(() => {
        if (loading || error || !paged || !pages.length || !needInitialPageRef.current) return;
        needInitialPageRef.current = false;
        const target = Math.max(0, Math.min(pages.length - 1, Math.floor(initialOffsetRef.current / Math.max(1, charsPerPage))));
        setPageIdx(target);
        if (target > 0) {
            requestAnimationFrame(() => {
                try {
                    listRef.current?.scrollToIndex({ index: target, animated: false });
                } catch {
                    // 列表尚未测量完成时忽略
                }
            });
        }
    }, [loading, error, paged, pages, charsPerPage]);

    // 记录分页进度（切换章节后 pages.length 可能不变，必须把 chapterIdx 纳入依赖）
    useEffect(() => {
        if (loading || error || !paged || !content) return;
        const total = Math.max(1, pages.length);
        persist(chapterIdx, pageIdx * charsPerPage, (pageIdx + 1) / total);
         
    }, [chapterIdx, pageIdx, pages.length, paged, loading, error]);

    // 退出时保存进度：只读 ref，避免闭包停留在首次渲染的空内容/旧页码
    useEffect(() => {
        return () => {
            const pr = prefsRef.current;
            const isPaged = pr.turn !== 'scroll';
            const cp = charsPerPageRef.current;
            const pi = pageIdxRef.current;
            const offset = isPaged ? pi * cp : scrollRatioRef.current * contentLenRef.current;
            const prog = isPaged ? (pi + 1) / pagesLenRef.current : Math.max(0.01, scrollRatioRef.current);
            saveNovelProgress(bookId, chapterIdxRef.current, offset, prog);
        };
         
    }, [bookId]);

    // 系统返回键：先收面板，再退出阅读器
    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (setOpen) {
                setSetOpen(false);
                return true;
            }
            if (dirOpen) {
                setDirOpen(false);
                return true;
            }
            onBack();
            return true;
        });
        return () => sub.remove();
    }, [setOpen, dirOpen, onBack]);

    const changePrefs = (patch: Partial<ReaderPrefs>) => {
        const next = { ...prefs, ...patch };
        setPrefs(next);
        setNovelPref('novel_reader_prefs_v1', next);
        // 切换翻页模式后回到当前章节开头，重新分页并定位
        if (patch.turn && patch.turn !== prefs.turn) {
            initialOffsetRef.current = 0;
            needInitialPageRef.current = true;
            setPageIdx(0);
        }
    };

    const goPage = (next: number) => {
        const safe = Math.max(0, Math.min(pages.length - 1, next));
        if (safe === pageIdxRef.current) return;
        setPageIdx(safe);
        try {
            listRef.current?.scrollToIndex({ index: safe, animated: true });
        } catch {
            // 列表尚未完成测量时忽略，手势/滚动结束后会同步页码
        }
    };

    const goChapter = (next: number) => {
        if (!chapters.length) return;
        const safe = Math.max(0, Math.min(chapters.length - 1, next));
        if (safe === chapterIdx) return;
        setDirOpen(false);
        void loadChapter(safe);
    };

    const chapterTitle = chapters[chapterIdx]?.title || '正文';
    const total = Math.max(1, chapters.length);

    const topBar = (
        <View style={[styles.topBar, { backgroundColor: colorScheme.bar, borderBottomColor: 'rgba(128,128,128,0.16)' }]}>
            <Pressable onPress={onBack} style={styles.iconBtn} accessibilityLabel="返回书架">
                <Icon name="back" size={21} color={colorScheme.ink} />
            </Pressable>
            <View style={{ flex: 1, marginHorizontal: 8 }}>
                <T size={14.5} weight={800} color={colorScheme.ink} numberOfLines={1}>{chapterTitle}</T>
                <T size={10.5} color={colorScheme.subtle} numberOfLines={1} style={{ marginTop: 1 }}>{book?.title ?? ''}</T>
            </View>
            <Pressable onPress={() => setDirOpen(true)} style={styles.iconBtn} accessibilityLabel="目录">
                <Icon name="note" size={18} color={colorScheme.ink} />
            </Pressable>
            <Pressable onPress={() => setSetOpen(v => !v)} style={styles.iconBtn} accessibilityLabel="阅读设置">
                <Icon name="settings" size={18} color={colorScheme.ink} />
            </Pressable>
        </View>
    );

    const bottomBar = (
        <View style={[styles.bottomBar, { backgroundColor: colorScheme.bar, borderTopColor: 'rgba(128,128,128,0.16)' }]}>
            <Pressable onPress={() => goChapter(chapterIdx - 1)} disabled={chapterIdx <= 0} style={[styles.navBtn, chapterIdx <= 0 && { opacity: 0.3 }]}>
                <T size={13} weight={700} color={colorScheme.ink}>上一章</T>
            </Pressable>
            <Pressable onPress={() => setDirOpen(true)} style={{ flex: 1, alignItems: 'center' }}>
                <T size={12} weight={700} color={colorScheme.ink} numberOfLines={1}>{book?.title ?? ''} · 第 {chapterIdx + 1}/{total} 章</T>
                <View style={[styles.progressTrack, { backgroundColor: 'rgba(128,128,128,0.22)' }]}>
                    <View style={[styles.progressFill, { backgroundColor: colorScheme.ink, width: `${Math.round(Math.min(1, (chapterIdx + 1) / total) * 100)}%` }]} />
                </View>
            </Pressable>
            <Pressable onPress={() => goChapter(chapterIdx + 1)} disabled={chapterIdx >= total - 1} style={[styles.navBtn, chapterIdx >= total - 1 && { opacity: 0.3 }]}>
                <T size={13} weight={700} color={colorScheme.ink}>下一章</T>
            </Pressable>
        </View>
    );

    const body = loading ? (
        <View style={styles.center}>
            <ActivityIndicator color={colorScheme.ink} />
            <T size={12.5} color={colorScheme.subtle} style={{ marginTop: 10 }}>正在加载「{chapterTitle}」…</T>
        </View>
    ) : error ? (
        <View style={styles.center}>
            <T size={14} weight={800} color={colorScheme.ink}>这一章没加载出来</T>
            <T size={12} color={colorScheme.subtle} style={{ marginTop: 8, textAlign: 'center', lineHeight: 19, paddingHorizontal: 30 }}>{error}</T>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                <Pressable onPress={() => setRetryTick(t => t + 1)} style={[styles.errBtn, { backgroundColor: colorScheme.ink }]}>
                    <T size={13} weight={800} color={colorScheme.bg}>重试</T>
                </Pressable>
                {chapterIdx + 1 < total ? (
                    <Pressable onPress={() => goChapter(chapterIdx + 1)} style={[styles.errBtn, { borderWidth: 1, borderColor: colorScheme.ink }]}>
                        <T size={13} weight={700} color={colorScheme.ink}>下一章</T>
                    </Pressable>
                ) : null}
            </View>
        </View>
    ) : paged ? (
        <FlatList
            ref={listRef}
            data={pages}
            horizontal={horizontalPaged}
            pagingEnabled={prefs.turn !== 'simulation'}
            snapToInterval={prefs.turn === 'simulation' ? (horizontalPaged ? width : Math.max(1, bodyH)) : undefined}
            snapToAlignment="start"
            decelerationRate={prefs.turn === 'simulation' ? 'fast' : undefined}
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            keyExtractor={(_, i) => `p_${chapterIdx}_${i}`}
            getItemLayout={(_, index) => {
                const ext = horizontalPaged ? width : Math.max(1, bodyH);
                return { length: ext, offset: ext * index, index };
            }}
            onMomentumScrollEnd={e => {
                const pos = horizontalPaged ? e.nativeEvent.contentOffset.x : e.nativeEvent.contentOffset.y;
                const ext = horizontalPaged ? Math.max(1, width) : Math.max(1, bodyH);
                const idx = Math.round(pos / ext);
                setPageIdx(Math.max(0, Math.min(pages.length - 1, idx)));
            }}
            renderItem={({ item, index }) => (
                <View
                    style={[
                        styles.readerPage,
                        horizontalPaged ? { width, flex: 1 } : { width, height: bodyH },
                        { paddingHorizontal: 26, paddingTop: 18, paddingBottom: 10 },
                    ]}
                >
                    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 8 }}>
                        <T size={prefs.fontSize} color={colorScheme.ink} style={{ lineHeight: prefs.lineHeight }}>
                            {item}
                        </T>
                    </ScrollView>
                    {/* 左右点按翻页：覆盖/仿真/上下模式都可用 */}
                    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
                        <Pressable onPress={() => goPage(index - 1)} style={[styles.tapZone, { left: 0 }]} />
                        <Pressable onPress={() => goPage(index + 1)} style={[styles.tapZone, { right: 0 }]} />
                    </View>
                </View>
            )}
        />
    ) : (
        <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 26, paddingTop: 18, paddingBottom: 30 }}
            onScroll={e => {
                const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
                const denom = Math.max(1, contentSize.height - layoutMeasurement.height);
                scrollRatioRef.current = Math.max(0, Math.min(1, contentOffset.y / denom));
            }}
            scrollEventThrottle={120}
            onMomentumScrollEnd={() => {
                persist(chapterIdx, scrollRatioRef.current * content.length, Math.max(0.01, scrollRatioRef.current));
            }}
        >
            <T size={prefs.fontSize} color={colorScheme.ink} style={{ lineHeight: prefs.lineHeight }}>
                {content}
            </T>
            <Pressable
                onPress={() => {
                    if (chapterIdx + 1 < total) goChapter(chapterIdx + 1);
                }}
                style={[styles.nextChapterBtn, { borderColor: 'rgba(128,128,128,0.3)' }]}
            >
                <T size={13} weight={700} color={colorScheme.subtle}>
                    {chapterIdx + 1 < total ? '本章读完 · 点击进入下一章' : '已经是最后一章了'}
                </T>
            </Pressable>
        </ScrollView>
    );

    return (
        <SafeAreaView style={[StyleSheet.absoluteFill, { backgroundColor: colorScheme.bg, zIndex: 950, elevation: 30 }]} edges={['top', 'bottom']}>
            <StatusBar barStyle={prefs.bg === 'dark' ? 'light-content' : 'dark-content'} />
            {topBar}
            <View
                style={{ flex: 1 }}
                onLayout={e => {
                    const h = Math.round(e.nativeEvent.layout.height);
                    if (h > 100 && Math.abs(h - bodyH) > 1) setBodyH(h);
                }}
            >
                {body}
            </View>
            {bottomBar}

            {dirOpen ? (
                <View style={StyleSheet.absoluteFill}>
                    <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} onPress={() => setDirOpen(false)} />
                    <View style={[styles.sheet, { backgroundColor: colorScheme.bg, maxHeight: '72%', paddingBottom: Math.max(12, insets.bottom + 8) }]}>
                        <View style={styles.sheetHead}>
                            <View style={{ flex: 1 }}>
                                <T size={16} weight={800} color={colorScheme.ink}>目录</T>
                                <T size={11} color={colorScheme.subtle} style={{ marginTop: 2 }}>共 {total} 章 · 当前第 {chapterIdx + 1} 章</T>
                            </View>
                            <Pressable onPress={() => setDirOpen(false)} style={styles.iconBtn}>
                                <Icon name="close" size={18} color={colorScheme.ink} />
                            </Pressable>
                        </View>
                        <FlatList
                            data={chapters}
                            keyExtractor={(_, i) => `c_${i}`}
                            initialScrollIndex={Math.max(0, chapterIdx - 3)}
                            getItemLayout={(_, index) => ({ length: 46, offset: 46 * index, index })}
                            renderItem={({ item, index }) => {
                                const active = index === chapterIdx;
                                return (
                                    <Pressable onPress={() => goChapter(index)} style={[styles.dirRow, { borderBottomColor: 'rgba(128,128,128,0.14)' }]}>
                                        <T size={13.5} weight={active ? 800 : '500'} color={active ? colorScheme.ink : colorScheme.ink} numberOfLines={1} style={{ flex: 1, opacity: active ? 1 : 0.78 }}>
                                            {item.title}
                                        </T>
                                        {active ? <View style={[styles.dirDot, { backgroundColor: colorScheme.ink }]} /> : null}
                                    </Pressable>
                                );
                            }}
                        />
                    </View>
                </View>
            ) : null}

            {setOpen ? (
                <View style={StyleSheet.absoluteFill}>
                    <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.35)' }]} onPress={() => setSetOpen(false)} />
                    <View style={[styles.settingsSheet, { backgroundColor: colorScheme.bar, paddingBottom: Math.max(26, insets.bottom + 20) }]}>
                        <View style={styles.sheetHead}>
                            <T size={15} weight={800} color={colorScheme.ink}>阅读设置</T>
                            <Pressable onPress={() => setSetOpen(false)} style={styles.iconBtn}>
                                <Icon name="close" size={18} color={colorScheme.ink} />
                            </Pressable>
                        </View>
                        <View style={styles.setRow}>
                            <T size={12.5} weight={700} color={colorScheme.ink} style={{ width: 44 }}>字号</T>
                            <Pressable onPress={() => changePrefs({ fontSize: Math.max(14, prefs.fontSize - 1), lineHeight: Math.max(24, prefs.lineHeight - 1) })} style={[styles.stepBtn, { borderColor: 'rgba(128,128,128,0.3)' }]}>
                                <T size={17} weight={700} color={colorScheme.ink}>−</T>
                            </Pressable>
                            <T size={14} weight={800} color={colorScheme.ink} style={{ width: 34, textAlign: 'center' }}>{prefs.fontSize}</T>
                            <Pressable onPress={() => changePrefs({ fontSize: Math.min(26, prefs.fontSize + 1), lineHeight: Math.min(42, prefs.lineHeight + 1) })} style={[styles.stepBtn, { borderColor: 'rgba(128,128,128,0.3)' }]}>
                                <T size={17} weight={700} color={colorScheme.ink}>+</T>
                            </Pressable>
                        </View>
                        <View style={styles.setRow}>
                            <T size={12.5} weight={700} color={colorScheme.ink} style={{ width: 44 }}>行距</T>
                            {[
                                { label: '紧凑', v: 27 },
                                { label: '标准', v: 31 },
                                { label: '宽松', v: 37 },
                            ].map(opt => {
                                const active = prefs.lineHeight === opt.v;
                                return (
                                    <Pressable key={opt.label} onPress={() => changePrefs({ lineHeight: opt.v })} style={[styles.setChip, active ? { backgroundColor: colorScheme.ink } : { borderWidth: 1, borderColor: 'rgba(128,128,128,0.3)' }]}>
                                        <T size={12} weight={700} color={active ? colorScheme.bg : colorScheme.ink}>{opt.label}</T>
                                    </Pressable>
                                );
                            })}
                        </View>
                        <View style={styles.setRow}>
                            <T size={12.5} weight={700} color={colorScheme.ink} style={{ width: 44 }}>翻页</T>
                            {TURN_OPTIONS.map(opt => {
                                const active = prefs.turn === opt.id;
                                return (
                                    <Pressable key={opt.id} onPress={() => changePrefs({ turn: opt.id })} style={[styles.setChip, active ? { backgroundColor: colorScheme.ink } : { borderWidth: 1, borderColor: 'rgba(128,128,128,0.3)' }]}>
                                        <T size={12} weight={700} color={active ? colorScheme.bg : colorScheme.ink}>{opt.label}</T>
                                    </Pressable>
                                );
                            })}
                        </View>
                        <View style={styles.setRow}>
                            <T size={12.5} weight={700} color={colorScheme.ink} style={{ width: 44 }}>背景</T>
                            {BG_OPTIONS.map(opt => {
                                const active = prefs.bg === opt.id;
                                return (
                                    <Pressable key={opt.id} onPress={() => changePrefs({ bg: opt.id })} style={{ alignItems: 'center', marginRight: 12 }}>
                                        <View style={[styles.bgDot, { backgroundColor: opt.color, borderColor: active ? colorScheme.ink : 'rgba(128,128,128,0.3)', borderWidth: active ? 2.5 : 1 }]} />
                                        <T size={10} weight={active ? 800 : '500'} color={colorScheme.subtle} style={{ marginTop: 4 }}>{opt.label}</T>
                                    </Pressable>
                                );
                            })}
                        </View>
                        <View style={{ flexDirection: 'row', gap: 9, marginTop: 8 }}>
                            <Pressable onPress={() => changePrefs({ bg: prefs.bg === 'dark' ? 'paper' : 'dark' })} style={[styles.wideBtn, { backgroundColor: colorScheme.ink }]}>
                                <T size={13} weight={800} color={colorScheme.bg}>{prefs.bg === 'dark' ? '退出夜间' : '夜间模式'}</T>
                            </Pressable>
                        </View>
                    </View>
                </View>
            ) : null}
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    topBar: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
    iconBtn: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
    bottomBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6, borderTopWidth: StyleSheet.hairlineWidth },
    navBtn: { paddingHorizontal: 10, paddingVertical: 10, borderRadius: 12 },
    progressTrack: { width: 106, height: 3, borderRadius: 2, marginTop: 5, overflow: 'hidden' },
    progressFill: { height: 3, borderRadius: 2 },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    errBtn: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 12 },
    nextChapterBtn: { marginTop: 26, paddingVertical: 13, borderRadius: 14, borderWidth: 1, alignItems: 'center' },
    readerPage: { position: 'relative' },
    tapZone: { position: 'absolute', top: 0, bottom: 0, width: '30%' },
    sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 14 },
    settingsSheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 26 },
    sheetHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
    dirRow: { height: 46, flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth },
    dirDot: { width: 6, height: 6, borderRadius: 3 },
    setRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14 },
    stepBtn: { width: 34, height: 34, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    setChip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 10, marginRight: 7 },
    bgDot: { width: 30, height: 30, borderRadius: 15 },
    wideBtn: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 13 },
});