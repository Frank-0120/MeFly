import { LinearGradient } from 'expo-linear-gradient';
import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import {
    ActivityIndicator,
    BackHandler,
    FlatList,
    Pressable,
    ScrollView,
    StatusBar,
    StyleSheet,
    type ScrollViewInstance,
    useWindowDimensions,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '../icons';
import {
    cleanChapterText,
    fetchOnlineContent,
    loadNovelSources,
} from '../novelSourceEngine';
import {
    getNovelBook,
    getNovelChapter,
    getNovelPref,
    listNovelChapters,
    saveNovelProgress,
    setNovelPref,
    updateNovelChapterContent,
} from '../novelStore';
import { shadowFor, usePalette } from '../theme';
import { T } from '../ui';

import type { NovelBook, NovelChapter } from '../novelTypes';

type TurnMode = 'cover' | 'simulation' | 'vertical' | 'scroll';
type ReaderBg = 'auto' | 'paper' | 'white' | 'green' | 'dark';
type ReaderPrefs = {
    fontSize: number;
    lineHeight: number;
    turn: TurnMode;
    bg: ReaderBg;
};
type ThemePalette = ReturnType<typeof usePalette>;
type ReaderColors = {
    bg: string;
    ink: string;
    subtle: string;
    bar: string;
    border: string;
    accent: string;
    accentInk: string;
    soft: string;
    progressBg: string;
};

const PREFS_KEY = 'novel_reader_prefs_v2';
const LEGACY_PREFS_KEY = 'novel_reader_prefs_v1';
const DEFAULT_PREFS: ReaderPrefs = {
    fontSize: 18,
    lineHeight: 31,
    turn: 'cover',
    bg: 'auto',
};
const FIXED_BG: Record<Exclude<ReaderBg, 'auto'>, ReaderColors> = {
    paper: {
        bg: '#F5EEDC',
        ink: '#2A2419',
        subtle: 'rgba(42,36,25,0.56)',
        bar: 'rgba(250,244,229,0.97)',
        border: 'rgba(90,72,40,0.14)',
        accent: '#8A5A2F',
        accentInk: '#FFFFFF',
        soft: 'rgba(138,90,47,0.11)',
        progressBg: 'rgba(42,36,25,0.13)',
    },
    white: {
        bg: '#FCFCFA',
        ink: '#1C1D20',
        subtle: 'rgba(28,29,32,0.55)',
        bar: 'rgba(255,255,255,0.97)',
        border: 'rgba(0,0,0,0.09)',
        accent: '#1C1D20',
        accentInk: '#FFFFFF',
        soft: 'rgba(0,0,0,0.055)',
        progressBg: 'rgba(0,0,0,0.1)',
    },
    green: {
        bg: '#DFEBDD',
        ink: '#1F2A20',
        subtle: 'rgba(31,42,32,0.56)',
        bar: 'rgba(231,241,229,0.97)',
        border: 'rgba(35,65,40,0.15)',
        accent: '#2E6B45',
        accentInk: '#FFFFFF',
        soft: 'rgba(46,107,69,0.13)',
        progressBg: 'rgba(31,42,32,0.14)',
    },
    dark: {
        bg: '#15171C',
        ink: '#C9CCD4',
        subtle: 'rgba(201,204,212,0.5)',
        bar: 'rgba(27,30,38,0.97)',
        border: 'rgba(255,255,255,0.1)',
        accent: '#E9EBF1',
        accentInk: '#15171C',
        soft: 'rgba(255,255,255,0.08)',
        progressBg: 'rgba(255,255,255,0.14)',
    },
};
const TURN_OPTIONS: { id: TurnMode; label: string }[] = [
    { id: 'cover', label: '覆盖' },
    { id: 'simulation', label: '仿真' },
    { id: 'vertical', label: '上下' },
    { id: 'scroll', label: '滚动' },
];
const BG_OPTIONS: { id: ReaderBg; label: string; color?: string }[] = [
    { id: 'auto', label: '跟随主题' },
    { id: 'white', label: '纯白', color: '#FCFCFA' },
    { id: 'paper', label: '羊皮纸', color: '#F5EEDC' },
    { id: 'green', label: '护眼绿', color: '#DFEBDD' },
    { id: 'dark', label: '夜间', color: '#15171C' },
];
const DIR_ROW_H = 56;
const READER_SIDE_PAD = 26;
const READER_MAX_WIDTH = 720;
const CHAPTER_HEADING_RE =
    /^(第[0-9零一二三四五六七八九十百千万两〇]+[章节回卷部篇集]|序章|序言|楔子|引子|尾声|后记|番外)/;
// 中文排版禁则：闭合标点不能落到行首，开括号/开引号不能挂在行尾
const NO_LINE_START = new Set(
    '，。！？；：、）》】」』”’…—·,.!?;:%)]}'.split(''),
);
const NO_LINE_END = new Set('（《【「『“‘〔［｛〈([{'.split(''));
const PARAGRAPH_INDENT = '　　';
// 分页列表首尾的“翻章过渡页”：滑到这一页就切上一章/下一章，复用原生列表翻页手感
const PREV_CHAPTER_PAGE = '__chapter_prev__';
const NEXT_CHAPTER_PAGE = '__chapter_next__';
type PageLayout = { pages: string[]; starts: number[] };
const EMPTY_PAGE_LAYOUT: PageLayout = { pages: [], starts: [0] };

function isHeadingParagraph(text: string, beforeBody: boolean): boolean {
    const t = text.trim();
    if (!t) return true;
    if (CHAPTER_HEADING_RE.test(t)) return true;
    // 开头连续短行（“第1章 / 野画眉”这类书名、章名）不缩进，第一段正文开始后再恢复正常段落缩进
    return beforeBody && t.length <= 24 && !/[。！？!?…]/.test(t);
}

function formatScrollContent(text: string): string {
    const lines = text.replace(/\r\n?/g, '\n').replace(/^\n+/, '').split('\n');
    let bodyStarted = false;
    return lines
        .map(raw => {
            const para = raw.replace(/[ \t]+$/g, '');
            if (!para.trim()) return '';
            const heading = isHeadingParagraph(para, !bodyStarted);
            if (!heading) bodyStarted = true;
            if (heading || /^[\u3000\s]/.test(para)) return para;
            return PARAGRAPH_INDENT + para;
        })
        .join('\n');
}

/** 估算单个字符占用的列宽（1 列 ≈ 一个汉字宽），英文按字符宽度保守留余量，避免实际渲染多折一行 */
function glyphCols(ch: string): number {
    if ((ch.codePointAt(0) ?? 0) > 0xff) return 1;
    if (/\s/.test(ch)) return 0.32;
    if (/[ilI.,:;'`|!]/.test(ch)) return 0.3;
    if (/[MW@%&#]/.test(ch)) return 0.95;
    if (/[mw]/.test(ch)) return 0.8;
    if (/[A-Z]/.test(ch)) return 0.68;
    if (/[0-9]/.test(ch)) return 0.58;
    if (/[ftr()[\]{}]/.test(ch)) return 0.42;
    return 0.55;
}

function pageIndexForOffset(starts: number[], offset: number): number {
    if (!starts.length) return 0;
    let lo = 0;
    let hi = starts.length - 1;
    let ans = 0;
    while (lo <= hi) {
        const mid = Math.floor((lo + hi) / 2);
        if ((starts[mid] ?? 0) <= offset) {
            ans = mid;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    return ans;
}

function resolveReaderColors(bg: ReaderBg, p: ThemePalette): ReaderColors {
    if (bg !== 'auto') return FIXED_BG[bg];
    const base = p.canvas && p.canvas !== 'transparent' ? p.canvas : p.bg;
    return {
        bg: base,
        ink: p.ink,
        subtle: p.muted,
        bar: p.card,
        border: p.cardBorder ?? p.line,
        accent: p.accent,
        accentInk: p.accentInk,
        soft: p.surface2,
        progressBg: p.line2,
    };
}

/** 给阅读器渐变/半透明层用的颜色转换；非 hex（例如 rgba / 渐变占位）原样返回 */
function withAlpha(color: string, alpha: number): string {
    const h = String(color || '')
        .trim()
        .replace('#', '');
    let r = 0;
    let g = 0;
    let b = 0;
    if (/^[0-9a-fA-F]{3}$/.test(h)) {
        r = parseInt(h[0]! + h[0], 16);
        g = parseInt(h[1]! + h[1], 16);
        b = parseInt(h[2]! + h[2], 16);
    } else if (/^[0-9a-fA-F]{6}/.test(h)) {
        r = parseInt(h.slice(0, 2), 16);
        g = parseInt(h.slice(2, 4), 16);
        b = parseInt(h.slice(4, 6), 16);
    } else {
        return color;
    }
    return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * 按「行 × 列」精确分页：中文按 1 列宽、英文数字按保守列宽估算，先折行再按每页行数切片。
 * 同时记录每页在正文中的起始字符偏移，用来恢复阅读位置和字号变化后的页码。
 * 这样每个分页的实际行数不会超过页面可容纳行数，不再依赖页内滚动造成“卡住/溢出”。
 */
function paginateText(text: string, rows: number, cols: number): PageLayout {
    if (rows <= 0 || cols <= 0) return { pages: [text], starts: [0] };
    const clean = text.replace(/\r\n?/g, '\n').replace(/^\n+/, '');
    const lines: { text: string; start: number }[] = [];
    let pos = 0;
    let bodyStarted = false;
    for (const raw of clean.split('\n')) {
        const paraStart = pos;
        pos += raw.length + 1;
        const para = raw.replace(/[ \t]+$/g, '');
        if (!para.trim()) {
            if (lines.length > 0) lines.push({ text: '', start: paraStart });
            continue;
        }
        const heading = isHeadingParagraph(para, !bodyStarted);
        if (!heading) bodyStarted = true;
        type Glyph = { ch: string; i: number; w: number };
        const glyphs: Glyph[] = [];
        const withIndent = !heading && !/^[\u3000\s]/.test(para);
        if (withIndent) {
            glyphs.push({ ch: '　', i: 0, w: 1 }, { ch: '　', i: 0, w: 1 });
        }
        for (let i = 0; i < para.length; i += 1) {
            const ch = para[i]!;
            glyphs.push({ ch, i, w: glyphCols(ch) });
        }
        let cur: Glyph[] = [];
        let width = 0;
        const pushLine = (line: Glyph[]) => {
            if (!line.length) return;
            lines.push({
                text: line.map(g => g.ch).join(''),
                start: paraStart + line[0]!.i,
            });
        };
        for (const g of glyphs) {
            if (cur.length > 0 && width + g.w > cols) {
                const nextPrefix: Glyph[] = [];
                // 行尾禁则：开括号/开引号不留行尾，带到下一行开头
                while (
                    cur.length > 1 &&
                    NO_LINE_END.has(cur[cur.length - 1]!.ch)
                ) {
                    nextPrefix.unshift(cur.pop()!);
                }
                // 行首禁则：闭合标点/句读不留行首，把上一行最后一个字连同标点带到下一行
                if (NO_LINE_START.has(g.ch) && cur.length > 1) {
                    nextPrefix.unshift(cur.pop()!);
                }
                pushLine(cur);
                cur = [...nextPrefix, g];
                width = cur.reduce((sum, item) => sum + item.w, 0);
            } else {
                cur.push(g);
                width += g.w;
            }
        }
        pushLine(cur);
    }
    const pages: string[] = [];
    const starts: number[] = [];
    for (let i = 0; i < lines.length; i += rows) {
        pages.push(
            lines
                .slice(i, i + rows)
                .map(line => line.text)
                .join('\n'),
        );
        starts.push(lines[i]!.start);
    }
    return pages.length ? { pages, starts } : { pages: [''], starts: [0] };
}

export function NovelReader({
    bookId,
    onBack,
}: {
    bookId: string;
    onBack: () => void;
}) {
    const { width, height } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const theme = usePalette();
    const [book, setBook] = useState<NovelBook | null>(() =>
        getNovelBook(bookId),
    );
    const [chapters, setChapters] = useState<NovelChapter[]>(() =>
        listNovelChapters(bookId),
    );
    const [chapterIdx, setChapterIdx] = useState(() => {
        const b = getNovelBook(bookId);
        return b
            ? Math.max(
                  0,
                  Math.min(
                      b.current_chapter,
                      Math.max(0, b.total_chapters - 1),
                  ),
              )
            : 0;
    });
    const [content, setContent] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [retryTick, setRetryTick] = useState(0);
    const [prefs, setPrefs] = useState<ReaderPrefs>(() => {
        const saved = getNovelPref<Partial<ReaderPrefs> | null>(
            PREFS_KEY,
            null,
        );
        if (saved && typeof saved === 'object')
            return { ...DEFAULT_PREFS, ...saved };
        // 旧版默认的羊皮纸升级为「跟随主题」，用户明确选过的其他底色保持不变
        const legacy = getNovelPref<Partial<ReaderPrefs>>(LEGACY_PREFS_KEY, {});
        const legacyBg: ReaderBg =
            legacy.bg && legacy.bg !== 'paper' ? legacy.bg : 'auto';
        return { ...DEFAULT_PREFS, ...legacy, bg: legacyBg };
    });
    const [dirOpen, setDirOpen] = useState(false);
    const [setOpen, setSetOpen] = useState(false);
    const [chromeVisible, setChromeVisible] = useState(true);
    const [pageIdx, setPageIdx] = useState(0);
    const [scrollRatio, setScrollRatio] = useState(0);
    const [bodyH, setBodyH] = useState(() => height);
    const listRef = useRef<FlatList<string>>(null);
    const scrollRef = useRef<ScrollViewInstance>(null);
    const scrollContentHRef = useRef(0);
    const scrollLayoutHRef = useRef(0);
    const scrollRestorePendingRef = useRef(true);
    const scrollRatioRef = useRef(0);
    const initialOffsetRef = useRef<number>(
        getNovelBook(bookId)?.current_offset ?? 0,
    );
    const needInitialPageRef = useRef(true);
    const loadSeqRef = useRef(0);
    const touchStartRef = useRef<{
        x: number;
        y: number;
        t: number;
        page: number;
    } | null>(null);
    const chapterIdxRef = useRef(chapterIdx);
    chapterIdxRef.current = chapterIdx;
    const prefsRef = useRef(prefs);
    prefsRef.current = prefs;

    const colors = resolveReaderColors(prefs.bg, theme);
    const paged = prefs.turn !== 'scroll';
    const horizontalPaged =
        prefs.turn === 'cover' || prefs.turn === 'simulation';
    const topPad = insets.top + 22;
    const bottomPad = insets.bottom + 42;
    const pageExtent = horizontalPaged
        ? Math.max(1, width)
        : Math.max(1, bodyH);
    // 正文栏在手机/平板/横屏都水平居中，最大宽度 720，两侧留白对称
    const readerColumnW = Math.min(Math.max(1, width), READER_MAX_WIDTH);
    const readerContentW = Math.max(120, readerColumnW - READER_SIDE_PAD * 2);
    // 行距保底：字号调大或选了“紧凑”时，避免行高小于字号导致上下行文字重叠/拥挤
    const effectiveLineHeight = Math.max(
        prefs.lineHeight,
        Math.ceil(prefs.fontSize * 1.35),
    );
    const pageMetrics = useMemo(() => {
        const usableH = Math.max(120, bodyH - topPad - bottomPad);
        // 底部多留 4px 余量，抵消不同机型字体度量的细微差异
        const rows = Math.max(
            5,
            Math.floor((usableH - 4) / effectiveLineHeight),
        );
        // 留一点宽度余量，避免字体渲染比估算略宽导致自动换行多出一行
        const cols = Math.max(
            8,
            Math.floor(readerContentW / (prefs.fontSize * 1.03 + 0.35)),
        );
        return { rows, cols, chars: Math.max(40, rows * cols) };
    }, [
        readerContentW,
        bodyH,
        topPad,
        bottomPad,
        prefs.fontSize,
        effectiveLineHeight,
    ]);
    const pageLayout = useMemo<PageLayout>(
        () =>
            paged
                ? paginateText(content, pageMetrics.rows, pageMetrics.cols)
                : EMPTY_PAGE_LAYOUT,
        [paged, content, pageMetrics.rows, pageMetrics.cols],
    );
    const scrollText = useMemo(
        () => (paged ? '' : formatScrollContent(content)),
        [paged, content],
    );
    const pages = pageLayout.pages;
    const pageStarts = pageLayout.starts;
    const chapterTotal = Math.max(1, chapters.length);
    const hasPrevChapter = chapterIdx > 0;
    const hasNextChapter = chapterIdx < chapterTotal - 1;
    const pagePrefix = hasPrevChapter ? 1 : 0;
    const pagerData = useMemo(() => {
        if (!paged) return pages;
        const arr = [...pages];
        if (hasPrevChapter) arr.unshift(PREV_CHAPTER_PAGE);
        if (hasNextChapter) arr.push(NEXT_CHAPTER_PAGE);
        return arr;
    }, [paged, pages, hasPrevChapter, hasNextChapter]);
    const pageStartsRef = useRef<number[]>([0]);
    pageStartsRef.current = pageStarts;
    const pagesLenRef = useRef(1);
    pagesLenRef.current = Math.max(1, pages.length);
    const pageIdxRef = useRef(0);
    pageIdxRef.current = pageIdx;
    const contentLenRef = useRef(0);
    contentLenRef.current = content.length;

    // 加载当前章节（在线章节按需拉取并缓存）
    const loadChapter = useCallback(
        async (
            idx: number,
            keepInitial = false,
            entry: 'start' | 'end' = 'start',
        ) => {
            const seq = ++loadSeqRef.current;
            const ch = getNovelChapter(bookId, idx);
            if (!ch) {
                if (seq === loadSeqRef.current) {
                    setError('没有找到这一章');
                    setLoading(false);
                }
                return;
            }
            setChapterIdx(idx);
            setLoading(true);
            setError('');
            setContent('');
            setPageIdx(0);
            pageIdxRef.current = 0;
            setScrollRatio(0);
            scrollRatioRef.current = 0;
            scrollContentHRef.current = 0;
            scrollRestorePendingRef.current = true;
            needInitialPageRef.current = true;
            if (!keepInitial) {
                initialOffsetRef.current =
                    entry === 'end' ? Number.MAX_SAFE_INTEGER : 0;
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
                    if (seq !== loadSeqRef.current) return;
                    setContent(cached);
                    setLoading(false);
                    return;
                }
                const b = getNovelBook(bookId);
                if (!b || b.source_type !== 'online')
                    throw new Error('这一章是空的');
                const source = loadNovelSources().find(
                    s => s.id === b.source_id,
                );
                if (!source) throw new Error('这个在线书源已不存在');
                const fetched = await fetchOnlineContent(
                    source,
                    b.book_url,
                    ch.url,
                );
                // 快速连续切章时丢弃过期请求，避免旧章内容覆盖新章
                if (seq !== loadSeqRef.current) return;
                updateNovelChapterContent(bookId, idx, fetched.text);
                setContent(fetched.text);
                setLoading(false);
            } catch (e) {
                if (seq !== loadSeqRef.current) return;
                setError(e instanceof Error ? e.message : '章节加载失败');
                setLoading(false);
            }
        },
        [bookId],
    );

    useEffect(() => {
        const b = getNovelBook(bookId);
        const startIdx = b
            ? Math.max(
                  0,
                  Math.min(
                      b.current_chapter,
                      Math.max(0, b.total_chapters - 1),
                  ),
              )
            : 0;
        setBook(b);
        setChapters(listNovelChapters(bookId));
        chapterIdxRef.current = startIdx;
        setChapterIdx(startIdx);
        initialOffsetRef.current = b?.current_offset ?? 0;
        scrollRestorePendingRef.current = true;
        needInitialPageRef.current = true;
        void loadChapter(startIdx, true);
    }, [bookId, retryTick, loadChapter]);

    const persist = useCallback(
        (idx: number, offset: number, progress: number) => {
            saveNovelProgress(bookId, idx, offset, progress);
            setBook(getNovelBook(bookId));
        },
        [bookId],
    );

    // 初始定位 / 字号或模式变化后重新定位：滚动模式映射回对应页首偏移，分页模式直接按页起始位置对齐
    useLayoutEffect(() => {
        if (loading || error || !paged || !pages.length) return;
        const maxIdx = pages.length - 1;
        const target = needInitialPageRef.current
            ? Math.max(
                  0,
                  Math.min(
                      maxIdx,
                      pageIndexForOffset(pageStarts, initialOffsetRef.current),
                  ),
              )
            : Math.max(0, Math.min(maxIdx, pageIdxRef.current));
        needInitialPageRef.current = false;
        pageIdxRef.current = target;
        setPageIdx(prev => (prev === target ? prev : target));
        const offset = (target + pagePrefix) * pageExtent;
        const align = () => {
            try {
                listRef.current?.scrollToOffset({ offset, animated: false });
            } catch {
                // 列表尚未完成测量时忽略，下一帧会再对齐一次
            }
        };
        align();
        const raf = requestAnimationFrame(align);
        return () => cancelAnimationFrame(raf);
    }, [
        loading,
        error,
        paged,
        pages,
        pageStarts,
        pageExtent,
        pagePrefix,
        horizontalPaged,
        prefs.turn,
    ]);

    // 记录分页进度（字符偏移取自每页真实起始位置，字体/行距变化后仍能还原）
    useEffect(() => {
        if (
            loading ||
            error ||
            !paged ||
            !content ||
            needInitialPageRef.current
        )
            return;
        const idx = Math.max(0, Math.min(pagesLenRef.current - 1, pageIdx));
        const start = pageStartsRef.current[idx] ?? 0;
        persist(chapterIdx, start, (idx + 1) / pagesLenRef.current);
    }, [
        chapterIdx,
        pageIdx,
        pageStarts,
        paged,
        loading,
        error,
        content,
        persist,
    ]);

    // 滚动模式恢复上次位置（按正文比例定位，退出重进/切章/切模式都能还原）
    const tryRestoreScroll = useCallback(() => {
        if (!scrollRestorePendingRef.current) return;
        const contentH = scrollContentHRef.current;
        const layoutH = scrollLayoutHRef.current || bodyH;
        const len = contentLenRef.current;
        if (contentH <= 0 || layoutH <= 0) return;
        const ratio = Math.max(
            0,
            Math.min(1, initialOffsetRef.current / Math.max(1, len)),
        );
        const maxY = Math.max(0, contentH - layoutH);
        const y = Math.round(ratio * maxY);
        scrollRestorePendingRef.current = false;
        scrollRatioRef.current = ratio;
        setScrollRatio(ratio);
        try {
            scrollRef.current?.scrollTo({ y, animated: false });
        } catch {
            // 滚动视图尚未挂载时忽略
        }
    }, [bodyH]);

    useEffect(() => {
        if (paged || loading || error || !content) return;
        scrollRestorePendingRef.current = true;
        const raf = requestAnimationFrame(() => tryRestoreScroll());
        return () => cancelAnimationFrame(raf);
    }, [paged, loading, error, content, tryRestoreScroll]);

    // 退出时保存进度：只读 ref，避免闭包停留在首次渲染的空内容/旧页码
    useEffect(() => {
        return () => {
            const pr = prefsRef.current;
            const isPaged = pr.turn !== 'scroll';
            const pi = pageIdxRef.current;
            const starts = pageStartsRef.current;
            const startOffset =
                starts[Math.max(0, Math.min(starts.length - 1, pi))] ?? 0;
            const offset = isPaged
                ? startOffset
                : scrollRatioRef.current * contentLenRef.current;
            const prog = isPaged
                ? (pi + 1) / pagesLenRef.current
                : Math.max(0.01, scrollRatioRef.current);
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

    // 沉浸阅读：菜单显示后 3.6 秒无操作自动收起；打开目录/设置或加载时不收
    useEffect(() => {
        if (!chromeVisible || loading || error || dirOpen || setOpen) return;
        const timer = setTimeout(() => setChromeVisible(false), 3600);
        return () => clearTimeout(timer);
    }, [chromeVisible, loading, error, dirOpen, setOpen, chapterIdx, pageIdx]);

    const changePrefs = (patch: Partial<ReaderPrefs>) => {
        const next = { ...prefs, ...patch };
        const modeChanged = !!patch.turn && patch.turn !== prefs.turn;
        const layoutChanged =
            patch.fontSize !== undefined || patch.lineHeight !== undefined;
        // 保留当前阅读位置：按当前页/滚动比例换算成字符偏移，重新分页后再定位回来
        if (modeChanged || (paged && layoutChanged)) {
            const currentOffset = paged
                ? pageStarts[
                      Math.max(
                          0,
                          Math.min(pageStarts.length - 1, pageIdxRef.current),
                      )
                  ] ?? 0
                : Math.round(
                      scrollRatioRef.current * Math.max(1, content.length),
                  );
            initialOffsetRef.current = Math.max(0, currentOffset);
            if (next.turn !== 'scroll') {
                needInitialPageRef.current = true;
            } else if (modeChanged) {
                scrollRestorePendingRef.current = true;
                scrollRatioRef.current = 0;
                setScrollRatio(0);
            }
        }
        setPrefs(next);
        setNovelPref(PREFS_KEY, next);
    };

    const goPage = (next: number) => {
        const safe = Math.max(0, Math.min(pages.length - 1, next));
        if (safe === pageIdxRef.current) return;
        pageIdxRef.current = safe;
        setPageIdx(safe);
        requestAnimationFrame(() => {
            try {
                listRef.current?.scrollToOffset({
                    offset: (safe + pagePrefix) * pageExtent,
                    animated: true,
                });
            } catch {
                // 列表尚未完成测量时忽略，手势/滚动结束后会同步页码
            }
        });
    };

    const goChapter = (next: number, entry: 'start' | 'end' = 'start') => {
        if (!chapters.length) return;
        const safe = Math.max(0, Math.min(chapters.length - 1, next));
        if (safe === chapterIdx) return;
        setDirOpen(false);
        void loadChapter(safe, false, entry);
    };

    const toggleChrome = () => {
        if (setOpen) {
            setSetOpen(false);
            return;
        }
        if (dirOpen) {
            setDirOpen(false);
            return;
        }
        setChromeVisible(v => !v);
    };

    const chapterTitle = chapters[chapterIdx]?.title || '正文';
    const total = Math.max(1, chapters.length);
    const chapterProgress = paged
        ? pages.length > 1
            ? (pageIdx + 1) / pages.length
            : 1
        : scrollRatio;
    const overallProgress = Math.min(
        1,
        Math.max(0, (chapterIdx + chapterProgress) / total),
    );
    const darkSurface =
        prefs.bg === 'dark' || (prefs.bg === 'auto' && theme.mode === 'dark');
    const themeSwatch =
        theme.canvas && theme.canvas !== 'transparent'
            ? theme.canvas
            : theme.bg;
    const syncPageOffset = (pos: number, settle = false, allowTurn = false) => {
        const rawIdx = Math.round(pos / pageExtent);
        if (allowTurn) {
            if (rawIdx < pagePrefix) {
                if (chapterIdxRef.current > 0) {
                    goChapter(chapterIdxRef.current - 1, 'end');
                }
                return;
            }
            if (rawIdx >= pagePrefix + pagesLenRef.current) {
                if (chapterIdxRef.current < chapterTotal - 1) {
                    goChapter(chapterIdxRef.current + 1, 'start');
                }
                return;
            }
        }
        const idx = Math.max(
            0,
            Math.min(pagesLenRef.current - 1, rawIdx - pagePrefix),
        );
        if (idx !== pageIdxRef.current) {
            pageIdxRef.current = idx;
            setPageIdx(idx);
        }
        if (settle) {
            const target = (idx + pagePrefix) * pageExtent;
            if (Math.abs(pos - target) > 0.5) {
                requestAnimationFrame(() => {
                    try {
                        listRef.current?.scrollToOffset({
                            offset: target,
                            animated: false,
                        });
                    } catch {
                        // 列表尚未完成测量时忽略，下一次滚动结束后会再次对齐
                    }
                });
            }
        }
    };

    const turnPageByTap = (dir: 1 | -1) => {
        const next = pageIdxRef.current + dir;
        if (next < 0) {
            goChapter(chapterIdxRef.current - 1, 'end');
        } else if (next >= pagesLenRef.current) {
            goChapter(chapterIdxRef.current + 1, 'start');
        } else {
            goPage(next);
        }
    };

    const handlePagedTouchEnd = (t: { pageX: number; pageY: number }) => {
        const st = touchStartRef.current;
        touchStartRef.current = null;
        if (!st) return;
        const moved =
            Math.abs(t.pageX - st.x) > 14 || Math.abs(t.pageY - st.y) > 14;
        if (moved || Date.now() - st.t > 380) return;
        // 轻点：左/上 30% 上一页（章节边界切上一章），右/下 30% 下一页（章节边界切下一章），中间收起/呼出菜单
        const ratio = horizontalPaged
            ? t.pageX / Math.max(1, width)
            : t.pageY / Math.max(1, bodyH);
        if (ratio < 0.3) turnPageByTap(-1);
        else if (ratio > 0.7) turnPageByTap(1);
        else toggleChrome();
    };

    const body = loading ? (
        <View style={styles.center}>
            <ActivityIndicator color={colors.ink} />
            <T size={12.5} color={colors.subtle} style={{ marginTop: 12 }}>
                正在加载「{chapterTitle}」…
            </T>
        </View>
    ) : error ? (
        <View style={styles.center}>
            <View style={[styles.errorBadge, { backgroundColor: colors.soft }]}>
                <Icon name="book" size={24} color={colors.subtle} />
            </View>
            <T
                size={15}
                weight="800"
                color={colors.ink}
                style={{ marginTop: 14 }}
            >
                这一章没加载出来
            </T>
            <T
                size={12}
                color={colors.subtle}
                style={{
                    marginTop: 8,
                    textAlign: 'center',
                    lineHeight: 19,
                    paddingHorizontal: 30,
                }}
            >
                {error}
            </T>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
                <Pressable
                    onPress={() => setRetryTick(t => t + 1)}
                    style={[styles.errBtn, { backgroundColor: colors.accent }]}
                >
                    <T size={13} weight={800} color={colors.accentInk}>
                        重试
                    </T>
                </Pressable>
                {chapterIdx + 1 < total ? (
                    <Pressable
                        onPress={() => goChapter(chapterIdx + 1, 'start')}
                        style={[
                            styles.errBtn,
                            {
                                borderWidth: 1,
                                borderColor: colors.border,
                                backgroundColor: colors.soft,
                            },
                        ]}
                    >
                        <T size={13} weight={700} color={colors.ink}>
                            下一章
                        </T>
                    </Pressable>
                ) : null}
            </View>
        </View>
    ) : paged ? (
        <View style={{ flex: 1 }}>
            <FlatList
                key={`reader_${prefs.turn}`}
                ref={listRef}
                style={{ flex: 1 }}
                data={pagerData}
                horizontal={horizontalPaged}
                pagingEnabled={
                    prefs.turn === 'cover' || prefs.turn === 'vertical'
                }
                snapToInterval={
                    prefs.turn === 'simulation' ? pageExtent : undefined
                }
                snapToAlignment="start"
                decelerationRate="fast"
                disableIntervalMomentum
                bounces={false}
                alwaysBounceHorizontal={false}
                alwaysBounceVertical={false}
                overScrollMode="never"
                showsHorizontalScrollIndicator={false}
                showsVerticalScrollIndicator={false}
                keyExtractor={(_, i) => `p_${chapterIdx}_${prefs.turn}_${i}`}
                getItemLayout={(_, index) => ({
                    length: pageExtent,
                    offset: pageExtent * index,
                    index,
                })}
                onScrollBeginDrag={() => {
                    if (chromeVisible) setChromeVisible(false);
                }}
                onScrollEndDrag={e => {
                    const pos = horizontalPaged
                        ? e.nativeEvent.contentOffset.x
                        : e.nativeEvent.contentOffset.y;
                    syncPageOffset(pos);
                }}
                onMomentumScrollEnd={e => {
                    const pos = horizontalPaged
                        ? e.nativeEvent.contentOffset.x
                        : e.nativeEvent.contentOffset.y;
                    syncPageOffset(pos, true, true);
                }}
                onTouchStart={e => {
                    const ne = e.nativeEvent as typeof e.nativeEvent & {
                        changedTouches?: { pageX: number; pageY: number }[];
                    };
                    const t = ne.changedTouches?.[0] ?? ne;
                    touchStartRef.current = {
                        x: t.pageX,
                        y: t.pageY,
                        t: Date.now(),
                        page: pageIdxRef.current,
                    };
                }}
                onTouchEnd={e => {
                    const ne = e.nativeEvent as typeof e.nativeEvent & {
                        changedTouches?: { pageX: number; pageY: number }[];
                    };
                    const t = ne.changedTouches?.[0] ?? ne;
                    if (!t) return;
                    handlePagedTouchEnd({ pageX: t.pageX, pageY: t.pageY });
                }}
                initialNumToRender={2}
                maxToRenderPerBatch={3}
                windowSize={3}
                renderItem={({ item, index }) => {
                    if (
                        item === PREV_CHAPTER_PAGE ||
                        item === NEXT_CHAPTER_PAGE
                    ) {
                        const isPrev = item === PREV_CHAPTER_PAGE;
                        const targetTitle =
                            chapters[chapterIdx + (isPrev ? -1 : 1)]?.title ||
                            (isPrev ? '上一章' : '下一章');
                        return (
                            <View
                                style={[
                                    styles.readerPage,
                                    {
                                        width,
                                        height: bodyH,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    },
                                ]}
                            >
                                <T size={13} weight="700" color={colors.subtle}>
                                    {`${
                                        isPrev ? '上一章' : '下一章'
                                    } · ${targetTitle}`}
                                </T>
                            </View>
                        );
                    }
                    const realIndex = index - pagePrefix;
                    return (
                        <View
                            style={[
                                styles.readerPage,
                                { width, height: bodyH, alignItems: 'center' },
                            ]}
                        >
                            <View
                                style={{ width: readerColumnW, height: bodyH }}
                            >
                                <View
                                    style={{
                                        flex: 1,
                                        paddingHorizontal: READER_SIDE_PAD,
                                        paddingTop: topPad,
                                        paddingBottom: bottomPad,
                                    }}
                                >
                                    <T
                                        size={prefs.fontSize}
                                        color={colors.ink}
                                        style={{
                                            lineHeight: effectiveLineHeight,
                                            textAlign: 'justify',
                                            letterSpacing: 0.2,
                                            includeFontPadding: false,
                                        }}
                                    >
                                        {item}
                                    </T>
                                </View>
                                <View
                                    pointerEvents="none"
                                    style={[
                                        styles.pageFooter,
                                        {
                                            left: READER_SIDE_PAD,
                                            right: READER_SIDE_PAD,
                                            bottom:
                                                Math.max(insets.bottom, 10) + 8,
                                        },
                                    ]}
                                >
                                    <T
                                        size={10}
                                        color={colors.subtle}
                                        numberOfLines={1}
                                        style={{
                                            flex: 1,
                                            marginRight: 12,
                                            opacity: 0.72,
                                        }}
                                    >
                                        {chapterTitle}
                                    </T>
                                    <T
                                        size={10}
                                        color={colors.subtle}
                                        style={{
                                            fontVariant: ['tabular-nums'],
                                            opacity: 0.72,
                                        }}
                                    >
                                        {`${realIndex + 1} / ${pages.length}`}
                                    </T>
                                </View>
                            </View>
                        </View>
                    );
                }}
            />
        </View>
    ) : (
        <ScrollView
            ref={scrollRef}
            showsVerticalScrollIndicator={false}
            bounces={false}
            overScrollMode="never"
            contentContainerStyle={{
                alignItems: 'center',
                paddingTop: topPad,
                paddingBottom: Math.max(insets.bottom, 16) + 112,
            }}
            onLayout={e => {
                scrollLayoutHRef.current = Math.round(
                    e.nativeEvent.layout.height,
                );
                tryRestoreScroll();
            }}
            onContentSizeChange={(_, h) => {
                scrollContentHRef.current = Math.round(h);
                tryRestoreScroll();
            }}
            onScroll={e => {
                const { contentOffset, contentSize, layoutMeasurement } =
                    e.nativeEvent;
                const denom = Math.max(
                    1,
                    contentSize.height - layoutMeasurement.height,
                );
                const r = Math.max(0, Math.min(1, contentOffset.y / denom));
                scrollRatioRef.current = r;
                setScrollRatio(prev => (Math.abs(prev - r) > 0.01 ? r : prev));
            }}
            onScrollBeginDrag={() => {
                if (chromeVisible) setChromeVisible(false);
            }}
            scrollEventThrottle={120}
            onScrollEndDrag={() => {
                persist(
                    chapterIdx,
                    scrollRatioRef.current * content.length,
                    Math.max(0.01, scrollRatioRef.current),
                );
            }}
            onMomentumScrollEnd={() => {
                persist(
                    chapterIdx,
                    scrollRatioRef.current * content.length,
                    Math.max(0.01, scrollRatioRef.current),
                );
            }}
            onTouchStart={e => {
                const ne = e.nativeEvent as typeof e.nativeEvent & {
                    changedTouches?: { pageX: number; pageY: number }[];
                };
                const t = ne.changedTouches?.[0] ?? ne;
                touchStartRef.current = {
                    x: t.pageX,
                    y: t.pageY,
                    t: Date.now(),
                    page: 0,
                };
            }}
            onTouchEnd={e => {
                const s = touchStartRef.current;
                touchStartRef.current = null;
                const ne = e.nativeEvent as typeof e.nativeEvent & {
                    changedTouches?: { pageX: number; pageY: number }[];
                };
                const t = ne.changedTouches?.[0];
                if (!s || !t) return;
                const moved = Math.abs(t.pageX - s.x) + Math.abs(t.pageY - s.y);
                if (
                    Date.now() - s.t < 320 &&
                    moved < 12 &&
                    t.pageX > width * 0.28 &&
                    t.pageX < width * 0.72
                ) {
                    toggleChrome();
                }
            }}
        >
            <View
                style={{
                    width: readerColumnW,
                    paddingHorizontal: READER_SIDE_PAD,
                }}
            >
                <T
                    size={prefs.fontSize}
                    color={colors.ink}
                    style={{
                        lineHeight: effectiveLineHeight,
                        textAlign: 'justify',
                        letterSpacing: 0.2,
                        includeFontPadding: false,
                    }}
                >
                    {scrollText}
                </T>
                <Pressable
                    onPress={() => {
                        if (chapterIdx + 1 < total)
                            goChapter(chapterIdx + 1, 'start');
                    }}
                    style={[
                        styles.nextChapterBtn,
                        {
                            backgroundColor: colors.soft,
                            borderColor: colors.border,
                        },
                    ]}
                >
                    <T size={13} weight={800} color={colors.ink}>
                        {chapterIdx + 1 < total
                            ? '本章读完 · 点击进入下一章'
                            : '已经是最后一章了'}
                    </T>
                </Pressable>
            </View>
        </ScrollView>
    );

    return (
        <View
            style={[
                StyleSheet.absoluteFill,
                { backgroundColor: colors.bg, zIndex: 950, elevation: 30 },
            ]}
        >
            <StatusBar
                barStyle={darkSurface ? 'light-content' : 'dark-content'}
            />
            <View
                style={{ flex: 1 }}
                onLayout={e => {
                    const h = Math.round(e.nativeEvent.layout.height);
                    if (h > 100 && Math.abs(h - bodyH) > 1) setBodyH(h);
                }}
            >
                {body}
            </View>

            {chromeVisible ? (
                <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
                    <LinearGradient
                        pointerEvents="none"
                        colors={[
                            withAlpha(colors.bg, 0.98),
                            withAlpha(colors.bg, 0.86),
                            withAlpha(colors.bg, 0),
                        ]}
                        style={[styles.topFade, { height: insets.top + 138 }]}
                    />
                    <LinearGradient
                        pointerEvents="none"
                        colors={[
                            withAlpha(colors.bg, 0),
                            withAlpha(colors.bg, 0.86),
                            withAlpha(colors.bg, 0.98),
                        ]}
                        style={[
                            styles.bottomFade,
                            { height: insets.bottom + 168 },
                        ]}
                    />

                    <View
                        style={[
                            styles.topBarRow,
                            { paddingTop: insets.top + 8 },
                        ]}
                    >
                        <Pressable
                            onPress={onBack}
                            style={[
                                styles.glassBtn,
                                {
                                    backgroundColor: colors.bar,
                                    borderColor: colors.border,
                                },
                            ]}
                            accessibilityLabel="返回书架"
                        >
                            <Icon
                                name="back"
                                size={20}
                                color={colors.ink}
                                strokeWidth={2}
                            />
                        </Pressable>
                        <View
                            style={{
                                flex: 1,
                                marginHorizontal: 10,
                                minWidth: 0,
                            }}
                        >
                            <T
                                size={15}
                                weight="800"
                                color={colors.ink}
                                numberOfLines={1}
                            >
                                {chapterTitle}
                            </T>
                            <T
                                size={10.5}
                                color={colors.subtle}
                                numberOfLines={1}
                                style={{ marginTop: 2 }}
                            >
                                {book?.title ?? ''}
                            </T>
                        </View>
                        <Pressable
                            onPress={() => {
                                setSetOpen(false);
                                setDirOpen(true);
                            }}
                            style={[
                                styles.glassBtn,
                                {
                                    backgroundColor: colors.bar,
                                    borderColor: colors.border,
                                },
                            ]}
                            accessibilityLabel="目录"
                        >
                            <Icon
                                name="list"
                                size={18}
                                color={colors.ink}
                                strokeWidth={1.9}
                            />
                        </Pressable>
                        <Pressable
                            onPress={() => {
                                setDirOpen(false);
                                setSetOpen(v => !v);
                            }}
                            style={[
                                styles.glassBtn,
                                {
                                    backgroundColor: colors.bar,
                                    borderColor: colors.border,
                                    marginLeft: 8,
                                },
                            ]}
                            accessibilityLabel="阅读设置"
                        >
                            <T size={14} weight="800" color={colors.ink}>
                                Aa
                            </T>
                        </Pressable>
                    </View>

                    <View
                        style={[
                            styles.bottomOverlay,
                            { paddingBottom: Math.max(insets.bottom + 10, 14) },
                        ]}
                    >
                        <View
                            style={[
                                styles.bottomCard,
                                {
                                    backgroundColor: colors.bar,
                                    borderColor: colors.border,
                                    ...shadowFor(theme),
                                },
                            ]}
                        >
                            <View style={styles.bottomRow}>
                                <Pressable
                                    onPress={() =>
                                        goChapter(chapterIdx - 1, 'end')
                                    }
                                    disabled={chapterIdx <= 0}
                                    style={[
                                        styles.chNavBtn,
                                        {
                                            backgroundColor: colors.soft,
                                            borderColor: colors.border,
                                        },
                                        chapterIdx <= 0 && { opacity: 0.35 },
                                    ]}
                                    accessibilityLabel="上一章"
                                >
                                    <Icon
                                        name="prev"
                                        size={13}
                                        color={colors.ink}
                                        strokeWidth={2}
                                    />
                                    <T
                                        size={12}
                                        weight={700}
                                        color={colors.ink}
                                        style={{ marginLeft: 4 }}
                                    >
                                        上一章
                                    </T>
                                </Pressable>
                                <Pressable
                                    onPress={() => {
                                        setSetOpen(false);
                                        setDirOpen(true);
                                    }}
                                    style={styles.bottomCenter}
                                    accessibilityLabel="打开目录"
                                >
                                    <T
                                        size={11.5}
                                        weight={800}
                                        color={colors.ink}
                                        numberOfLines={1}
                                    >
                                        {`${book?.title ?? '阅读'} · ${
                                            chapterIdx + 1
                                        }/${total} 章`}
                                    </T>
                                    <View
                                        style={[
                                            styles.progressTrack,
                                            {
                                                backgroundColor:
                                                    colors.progressBg,
                                            },
                                        ]}
                                    >
                                        <View
                                            style={[
                                                styles.progressFill,
                                                {
                                                    backgroundColor:
                                                        colors.accent,
                                                    width: `${Math.round(
                                                        overallProgress * 100,
                                                    )}%`,
                                                },
                                            ]}
                                        />
                                    </View>
                                    <T
                                        size={10}
                                        color={colors.subtle}
                                        style={{ marginTop: 4 }}
                                    >
                                        {`本章 ${Math.round(
                                            chapterProgress * 100,
                                        )}%`}
                                    </T>
                                </Pressable>
                                <Pressable
                                    onPress={() =>
                                        goChapter(chapterIdx + 1, 'start')
                                    }
                                    disabled={chapterIdx >= total - 1}
                                    style={[
                                        styles.chNavBtn,
                                        {
                                            backgroundColor: colors.accent,
                                            borderColor: colors.accent,
                                        },
                                        chapterIdx >= total - 1 && {
                                            opacity: 0.35,
                                        },
                                    ]}
                                    accessibilityLabel="下一章"
                                >
                                    <T
                                        size={12}
                                        weight={800}
                                        color={colors.accentInk}
                                        style={{ marginRight: 4 }}
                                    >
                                        下一章
                                    </T>
                                    <Icon
                                        name="next"
                                        size={13}
                                        color={colors.accentInk}
                                        strokeWidth={2.2}
                                    />
                                </Pressable>
                            </View>
                        </View>
                    </View>
                </View>
            ) : null}

            {dirOpen ? (
                <View style={StyleSheet.absoluteFill}>
                    <Pressable
                        style={[
                            StyleSheet.absoluteFill,
                            {
                                backgroundColor: darkSurface
                                    ? 'rgba(0,0,0,0.55)'
                                    : 'rgba(0,0,0,0.38)',
                            },
                        ]}
                        onPress={() => setDirOpen(false)}
                    />
                    <View
                        style={[
                            styles.sheet,
                            {
                                backgroundColor: colors.bar,
                                borderColor: colors.border,
                                maxHeight: '78%',
                                paddingBottom: Math.max(insets.bottom, 12),
                            },
                            shadowFor(theme),
                        ]}
                    >
                        <View
                            style={[
                                styles.handle,
                                { backgroundColor: colors.subtle },
                            ]}
                        />
                        <View style={styles.sheetHead}>
                            <View style={{ flex: 1 }}>
                                <T size={18} weight="800" color={colors.ink}>
                                    目录
                                </T>
                                <T
                                    size={11}
                                    color={colors.subtle}
                                    numberOfLines={1}
                                    style={{ marginTop: 3 }}
                                >
                                    {book?.title ?? ''} · 共 {total} 章
                                </T>
                            </View>
                            <Pressable
                                onPress={() => setDirOpen(false)}
                                style={[
                                    styles.sheetClose,
                                    {
                                        backgroundColor: colors.soft,
                                        borderColor: colors.border,
                                    },
                                ]}
                                accessibilityLabel="关闭目录"
                            >
                                <Icon
                                    name="close"
                                    size={17}
                                    color={colors.ink}
                                />
                            </Pressable>
                        </View>
                        <FlatList
                            data={chapters}
                            keyExtractor={(_, i) => `c_${i}`}
                            initialScrollIndex={Math.max(0, chapterIdx - 3)}
                            getItemLayout={(_, index) => ({
                                length: DIR_ROW_H,
                                offset: DIR_ROW_H * index,
                                index,
                            })}
                            showsVerticalScrollIndicator={false}
                            contentContainerStyle={{
                                paddingHorizontal: 12,
                                paddingBottom: 6,
                            }}
                            renderItem={({ item, index }) => {
                                const active = index === chapterIdx;
                                return (
                                    <Pressable
                                        onPress={() =>
                                            goChapter(index, 'start')
                                        }
                                        style={[
                                            styles.dirRow,
                                            active && {
                                                backgroundColor: colors.soft,
                                                borderColor: colors.border,
                                                borderWidth: 1,
                                            },
                                        ]}
                                    >
                                        <View
                                            style={[
                                                styles.dirIndex,
                                                {
                                                    backgroundColor: active
                                                        ? colors.accent
                                                        : colors.soft,
                                                },
                                            ]}
                                        >
                                            <T
                                                size={10.5}
                                                weight="800"
                                                color={
                                                    active
                                                        ? colors.accentInk
                                                        : colors.subtle
                                                }
                                            >
                                                {index + 1}
                                            </T>
                                        </View>
                                        <T
                                            size={13.5}
                                            weight={active ? '800' : '500'}
                                            color={colors.ink}
                                            numberOfLines={1}
                                            style={{ flex: 1 }}
                                        >
                                            {item.title}
                                        </T>
                                        {active ? (
                                            <View
                                                style={[
                                                    styles.dirDot,
                                                    {
                                                        backgroundColor:
                                                            colors.accent,
                                                    },
                                                ]}
                                            />
                                        ) : null}
                                    </Pressable>
                                );
                            }}
                        />
                    </View>
                </View>
            ) : null}

            {setOpen ? (
                <View style={StyleSheet.absoluteFill}>
                    <Pressable
                        style={[
                            StyleSheet.absoluteFill,
                            {
                                backgroundColor: darkSurface
                                    ? 'rgba(0,0,0,0.5)'
                                    : 'rgba(0,0,0,0.35)',
                            },
                        ]}
                        onPress={() => setSetOpen(false)}
                    />
                    <View
                        style={[
                            styles.settingsSheet,
                            {
                                backgroundColor: colors.bar,
                                borderColor: colors.border,
                                paddingBottom: Math.max(insets.bottom + 18, 26),
                            },
                            shadowFor(theme),
                        ]}
                    >
                        <View
                            style={[
                                styles.handle,
                                { backgroundColor: colors.subtle },
                            ]}
                        />
                        <View
                            style={[styles.sheetHead, { paddingHorizontal: 0 }]}
                        >
                            <T
                                size={18}
                                weight="800"
                                color={colors.ink}
                                style={{ flex: 1 }}
                            >
                                阅读设置
                            </T>
                            <Pressable
                                onPress={() => setSetOpen(false)}
                                style={[
                                    styles.sheetClose,
                                    {
                                        backgroundColor: colors.soft,
                                        borderColor: colors.border,
                                    },
                                ]}
                                accessibilityLabel="关闭阅读设置"
                            >
                                <Icon
                                    name="close"
                                    size={17}
                                    color={colors.ink}
                                />
                            </Pressable>
                        </View>

                        <View style={styles.setRow}>
                            <T
                                size={12.5}
                                weight={700}
                                color={colors.ink}
                                style={styles.setLabel}
                            >
                                字号
                            </T>
                            <View
                                style={{
                                    flex: 1,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                }}
                            >
                                <Pressable
                                    onPress={() =>
                                        changePrefs({
                                            fontSize: Math.max(
                                                14,
                                                prefs.fontSize - 1,
                                            ),
                                            lineHeight: Math.max(
                                                24,
                                                prefs.lineHeight - 1,
                                            ),
                                        })
                                    }
                                    style={[
                                        styles.stepBtn,
                                        {
                                            backgroundColor: colors.soft,
                                            borderColor: colors.border,
                                        },
                                    ]}
                                    accessibilityLabel="减小字号"
                                >
                                    <T
                                        size={18}
                                        weight={700}
                                        color={colors.ink}
                                    >
                                        −
                                    </T>
                                </Pressable>
                                <View
                                    style={{
                                        alignItems: 'center',
                                        minWidth: 58,
                                    }}
                                >
                                    <T
                                        size={19}
                                        weight="800"
                                        color={colors.ink}
                                        style={{
                                            fontVariant: ['tabular-nums'],
                                        }}
                                    >
                                        {prefs.fontSize}
                                    </T>
                                    <T
                                        size={9.5}
                                        color={colors.subtle}
                                        style={{ marginTop: 1 }}
                                    >
                                        字号
                                    </T>
                                </View>
                                <Pressable
                                    onPress={() =>
                                        changePrefs({
                                            fontSize: Math.min(
                                                26,
                                                prefs.fontSize + 1,
                                            ),
                                            lineHeight: Math.min(
                                                42,
                                                prefs.lineHeight + 1,
                                            ),
                                        })
                                    }
                                    style={[
                                        styles.stepBtn,
                                        {
                                            backgroundColor: colors.soft,
                                            borderColor: colors.border,
                                        },
                                    ]}
                                    accessibilityLabel="增大字号"
                                >
                                    <T
                                        size={18}
                                        weight={700}
                                        color={colors.ink}
                                    >
                                        +
                                    </T>
                                </Pressable>
                            </View>
                        </View>

                        <View style={styles.setRow}>
                            <T
                                size={12.5}
                                weight={700}
                                color={colors.ink}
                                style={styles.setLabel}
                            >
                                行距
                            </T>
                            <View style={styles.chipRow}>
                                {[
                                    { label: '紧凑', v: 27 },
                                    { label: '标准', v: 31 },
                                    { label: '宽松', v: 37 },
                                ].map(opt => {
                                    const active =
                                        Math.abs(prefs.lineHeight - opt.v) <= 1;
                                    return (
                                        <Pressable
                                            key={opt.label}
                                            onPress={() =>
                                                changePrefs({
                                                    lineHeight: opt.v,
                                                })
                                            }
                                            style={[
                                                styles.setChip,
                                                active
                                                    ? {
                                                          backgroundColor:
                                                              colors.accent,
                                                          borderColor:
                                                              colors.accent,
                                                      }
                                                    : {
                                                          backgroundColor:
                                                              colors.soft,
                                                          borderColor:
                                                              colors.border,
                                                      },
                                            ]}
                                        >
                                            <T
                                                size={12}
                                                weight={active ? '800' : '600'}
                                                color={
                                                    active
                                                        ? colors.accentInk
                                                        : colors.ink
                                                }
                                            >
                                                {opt.label}
                                            </T>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>

                        <View style={styles.setRow}>
                            <T
                                size={12.5}
                                weight={700}
                                color={colors.ink}
                                style={styles.setLabel}
                            >
                                翻页
                            </T>
                            <View style={styles.chipRow}>
                                {TURN_OPTIONS.map(opt => {
                                    const active = prefs.turn === opt.id;
                                    return (
                                        <Pressable
                                            key={opt.id}
                                            onPress={() =>
                                                changePrefs({ turn: opt.id })
                                            }
                                            style={[
                                                styles.setChip,
                                                active
                                                    ? {
                                                          backgroundColor:
                                                              colors.accent,
                                                          borderColor:
                                                              colors.accent,
                                                      }
                                                    : {
                                                          backgroundColor:
                                                              colors.soft,
                                                          borderColor:
                                                              colors.border,
                                                      },
                                            ]}
                                        >
                                            <T
                                                size={12}
                                                weight={active ? '800' : '600'}
                                                color={
                                                    active
                                                        ? colors.accentInk
                                                        : colors.ink
                                                }
                                            >
                                                {opt.label}
                                            </T>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>

                        <View style={styles.setRow}>
                            <T
                                size={12.5}
                                weight={700}
                                color={colors.ink}
                                style={styles.setLabel}
                            >
                                背景
                            </T>
                            <View style={styles.bgRow}>
                                {BG_OPTIONS.map(opt => {
                                    const active = prefs.bg === opt.id;
                                    const swatch =
                                        opt.id === 'auto'
                                            ? themeSwatch
                                            : opt.color;
                                    return (
                                        <Pressable
                                            key={opt.id}
                                            onPress={() =>
                                                changePrefs({ bg: opt.id })
                                            }
                                            style={styles.bgOption}
                                            accessibilityLabel={opt.label}
                                        >
                                            <View
                                                style={[
                                                    styles.bgDot,
                                                    {
                                                        backgroundColor: swatch,
                                                        borderColor: active
                                                            ? colors.accent
                                                            : colors.border,
                                                        borderWidth: active
                                                            ? 2.5
                                                            : 1,
                                                    },
                                                ]}
                                            >
                                                {opt.id === 'auto' ? (
                                                    <View
                                                        style={[
                                                            styles.bgAutoDot,
                                                            {
                                                                backgroundColor:
                                                                    theme.accent,
                                                            },
                                                        ]}
                                                    />
                                                ) : null}
                                            </View>
                                            <T
                                                size={10}
                                                weight={active ? '800' : '500'}
                                                color={
                                                    active
                                                        ? colors.ink
                                                        : colors.subtle
                                                }
                                                numberOfLines={1}
                                                style={{ marginTop: 5 }}
                                            >
                                                {opt.label}
                                            </T>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>

                        <Pressable
                            onPress={() =>
                                changePrefs({
                                    bg: prefs.bg === 'dark' ? 'auto' : 'dark',
                                })
                            }
                            style={[
                                styles.wideBtn,
                                { backgroundColor: colors.accent },
                            ]}
                            accessibilityLabel={
                                prefs.bg === 'dark'
                                    ? '退出夜间模式'
                                    : '切换夜间模式'
                            }
                        >
                            <Icon
                                name={prefs.bg === 'dark' ? 'sun' : 'moon'}
                                size={16}
                                color={colors.accentInk}
                                strokeWidth={2}
                            />
                            <T
                                size={13}
                                weight={800}
                                color={colors.accentInk}
                                style={{ marginLeft: 7 }}
                            >
                                {prefs.bg === 'dark'
                                    ? '退出夜间模式'
                                    : '切换夜间模式'}
                            </T>
                        </Pressable>
                    </View>
                </View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    center: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 24,
    },
    errorBadge: {
        width: 54,
        height: 54,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    errBtn: { paddingHorizontal: 20, paddingVertical: 11, borderRadius: 14 },
    nextChapterBtn: {
        marginTop: 30,
        paddingVertical: 15,
        borderRadius: 16,
        borderWidth: 1,
        alignItems: 'center',
    },
    readerPage: { position: 'relative', overflow: 'hidden' },
    pageFooter: {
        position: 'absolute',
        left: 26,
        right: 26,
        flexDirection: 'row',
        alignItems: 'center',
    },
    tapZone: { position: 'absolute', top: 0, bottom: 0, width: '30%' },
    tapCenter: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: '30%',
        right: '30%',
    },

    topFade: { position: 'absolute', left: 0, right: 0, top: 0 },
    bottomFade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    topBarRow: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
    },
    glassBtn: {
        width: 40,
        height: 40,
        borderRadius: 20,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bottomOverlay: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingHorizontal: 14,
    },
    bottomCard: {
        borderRadius: 22,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingVertical: 11,
    },
    bottomRow: { flexDirection: 'row', alignItems: 'center' },
    chNavBtn: {
        height: 38,
        paddingHorizontal: 12,
        borderRadius: 13,
        borderWidth: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    bottomCenter: { flex: 1, marginHorizontal: 10, alignItems: 'center' },
    progressTrack: {
        width: '100%',
        height: 3.5,
        borderRadius: 2,
        marginTop: 6,
        overflow: 'hidden',
    },
    progressFill: { height: 3.5, borderRadius: 2 },

    sheet: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        borderWidth: 1,
        borderBottomWidth: 0,
        paddingTop: 8,
    },
    settingsSheet: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        borderWidth: 1,
        borderBottomWidth: 0,
        paddingTop: 8,
        paddingHorizontal: 18,
    },
    handle: {
        alignSelf: 'center',
        width: 38,
        height: 4,
        borderRadius: 2,
        opacity: 0.35,
        marginBottom: 10,
    },
    sheetHead: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 8,
        paddingHorizontal: 18,
    },
    sheetClose: {
        width: 34,
        height: 34,
        borderRadius: 17,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    dirRow: {
        height: DIR_ROW_H - 4,
        marginBottom: 4,
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 14,
        paddingHorizontal: 10,
        borderWidth: 1,
        borderColor: 'transparent',
    },
    dirIndex: {
        width: 26,
        height: 26,
        borderRadius: 9,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    dirDot: { width: 6, height: 6, borderRadius: 3, marginLeft: 8 },

    setRow: { flexDirection: 'row', alignItems: 'center', marginTop: 13 },
    setLabel: { width: 42 },
    stepBtn: {
        width: 52,
        height: 40,
        borderRadius: 14,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    chipRow: { flex: 1, flexDirection: 'row', gap: 7 },
    setChip: {
        flex: 1,
        height: 36,
        borderRadius: 12,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bgRow: { flex: 1, flexDirection: 'row', justifyContent: 'space-between' },
    bgOption: { alignItems: 'center', width: 54 },
    bgDot: {
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bgAutoDot: { width: 10, height: 10, borderRadius: 5 },
    wideBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 13,
        borderRadius: 15,
        marginTop: 16,
    },
});
