import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
    Animated,
    DeviceEventEmitter,
    Image,
    LayoutAnimation,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    UIManager,
    useWindowDimensions,
    View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Stop, Text as SvgText } from 'react-native-svg';

import { PlaybackState, player, useCurrentMusic, usePlaybackState, useProgress } from '@/core/player';

import { countWords, formatRelative, listDramaProgress, listNotes, useDbVersion, type DramaProgress } from '../db';
import { longPressHaptic } from '../feedback';
import {
    HOME_COMPONENTS_EVENT,
    loadHomeComponents,
    setHomeComponentVisible,
    type HomeComponents,
} from '../homeComponents';
import { Icon } from '../icons';
import { shadowFor, sheetBgOf, usePalette, type Palette } from '../theme';
import { ToolIconTile, toolMeta } from '../toolbox';
import {
    loadToolboxCols,
    loadToolboxPrefs,
    loadToolboxRows,
    saveToolboxPrefs,
    type HomeToolId,
    type ToolboxCols,
    type ToolboxId,
    type ToolboxPrefs,
    type ToolboxRows,
} from '../toolboxPrefs';
import { T } from '../ui';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
    try {
        UIManager.setLayoutAnimationEnabledExperimental(true);
    } catch {
        // 新架构下由系统默认启用或忽略
    }
}

export type { ToolboxId } from '../toolboxPrefs';

function heroTheme(p: Palette) {
    // 3.6.1 新主题：hero 音乐卡按各主题 token 独立绘制（每套只允许此组件按主题分支）
    if (p.themeId === 'frosted') {
        return {
            colors: ['rgba(255,255,255,0.14)', 'rgba(255,255,255,0.05)'] as const,
            border: 'rgba(255,255,255,0.30)',
            ink: '#F7FBFE',
            sub: 'rgba(238,247,253,0.76)',
            playBg: 'rgba(250,253,255,0.95)',
            playInk: '#102A43',
            side: '#F4F9FC',
            track: 'rgba(255,255,255,0.24)',
            fill: 'rgba(255,255,255,0.90)' as string | readonly string[],
            time: 'rgba(238,247,253,0.66)',
            shadow: false,
            boxShadow: '0 14px 30px rgba(2,14,28,0.30), 0 1px 2px rgba(2,14,28,0.18), inset 0 1px 0 rgba(255,255,255,0.34)',
            dot: '#F5FAFD',
        };
    }
    if (p.themeId === 'lightglass') {
        return {
            colors: ['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.05)'] as const,
            border: 'rgba(255,255,255,0.50)',
            ink: '#102A36',
            sub: 'rgba(16,42,54,0.74)',
            playBg: '#0E3A47',
            playInk: '#F6FBFD',
            side: '#102A36',
            track: 'rgba(14,58,72,0.16)',
            fill: '#1B7B8B' as string | readonly string[],
            time: 'rgba(16,42,54,0.62)',
            shadow: false,
            boxShadow: '0 14px 30px rgba(6,44,60,0.18), 0 1px 2px rgba(6,44,60,0.08), inset 0 1px 0 rgba(255,255,255,0.56)',
            dot: '#1B7B8B',
        };
    }
    if (p.themeId === 'grayglass') {
        return {
            colors: ['rgba(59,63,69,0.82)', 'rgba(34,37,42,0.88)'] as const,
            border: 'rgba(255,255,255,0.16)',
            ink: '#F4F5F6',
            sub: 'rgba(244,245,246,0.70)',
            playBg: 'rgba(245,246,247,0.95)',
            playInk: '#202428',
            side: '#F4F5F6',
            track: 'rgba(255,255,255,0.16)',
            fill: 'rgba(255,255,255,0.82)' as string | readonly string[],
            time: 'rgba(244,245,246,0.68)',
            shadow: false,
            boxShadow: '0 14px 30px rgba(18,21,26,0.22), 0 2px 6px rgba(18,21,26,0.12), inset 0 1px 0 rgba(255,255,255,0.22)',
            dot: '#F4F5F6',
        };
    }
    if (p.themeId === 'fog') {
        return {
            colors: ['#E8EBF0', '#DCE0E6'] as readonly [string, string],
            border: 'rgba(255,255,255,0.52)',
            ink: '#2B3038',
            sub: '#5E6773',
            playBg: '#303843',
            playInk: '#F4F6F9',
            side: '#33435B',
            track: '#D8DCE3',
            fill: '#3A424C' as string | readonly string[],
            time: '#5F6975',
            shadow: true,
            boxShadow: '8px 8px 16px rgba(156,164,176,0.58), -7px -7px 15px rgba(255,255,255,0.92)',
            dot: '#303843',
        };
    }
    if (p.themeId === 'darkneu') {
        return {
            colors: ['#252A30', '#252A30'] as readonly [string, string],
            border: 'rgba(255,255,255,0.035)',
            ink: '#ECEFF3',
            sub: '#A3ADB8',
            playBg: '#3B4450',
            playInk: '#F2F5F8',
            side: '#ECEFF3',
            track: 'rgba(255,255,255,0.12)',
            fill: ['#78B7FF', '#A78BFA'] as string | readonly string[],
            time: '#9AA5B2',
            shadow: true,
            boxShadow: '8px 8px 16px rgba(0,0,0,0.58), -7px -7px 15px rgba(255,255,255,0.075), inset 1px 1px 0 rgba(255,255,255,0.10)',
            dot: '#78B7FF',
        };
    }
    if (p.themeId === 'dusk') {
        return {
            colors: ['#B7A4ED', '#E3A8C1', '#F4C594'] as const,
            border: 'transparent',
            ink: '#2D2337',
            sub: 'rgba(45,35,55,0.68)',
            playBg: '#FBF8F5',
            playInk: '#4A3563',
            side: '#3B2D50',
            track: 'rgba(42,30,55,0.18)',
            fill: '#3B2D50' as string | readonly string[],
            time: 'rgba(45,35,55,0.68)',
            shadow: false,
            boxShadow: '0 12px 26px rgba(166,132,158,0.26), inset 0 1px 0 rgba(255,255,255,0.44)',
            dot: '#8A5A8E',
        };
    }
    if (p.themeId === 'sky') {
        return {
            colors: ['#3B66D6', '#3A94B5', '#287F7D'] as const,
            border: 'transparent',
            ink: '#FFFFFF',
            sub: 'rgba(255,255,255,0.92)',
            playBg: '#F7FBFF',
            playInk: '#2E62B5',
            side: '#FFFFFF',
            track: 'rgba(255,255,255,0.30)',
            fill: 'rgba(255,255,255,0.94)' as string | readonly string[],
            time: 'rgba(255,255,255,0.90)',
            shadow: false,
            boxShadow: '0 12px 26px rgba(46,104,152,0.28), inset 0 1px 0 rgba(255,255,255,0.35)',
            dot: '#FFFFFF',
        };
    }
    if (p.skin === 'minimal') {
        return {
            colors: ['#FFFFFF', '#FFFFFF'] as readonly [string, string],
            border: '#ECECEC',
            ink: '#111111',
            sub: '#7B7B80',
            playBg: '#111111',
            playInk: '#FFFFFF',
            side: '#111111',
            track: '#ECECEC',
            fill: '#111111' as string | readonly string[],
            time: '#6F6F74',
            shadow: true,
        };
    }
    if (p.skin === 'glass') {
        return {
            colors: ['rgba(82,72,130,0.86)', 'rgba(76,82,140,0.78)', 'rgba(105,88,140,0.84)'] as const,
            border: 'rgba(255,255,255,0.22)',
            ink: '#FFFFFF',
            sub: 'rgba(255,255,255,0.7)',
            playBg: '#FFFFFF',
            playInk: '#202338',
            side: '#FFFFFF',
            track: 'rgba(255,255,255,0.2)',
            fill: ['#FFD479', '#FF8EA6'] as string | readonly string[],
            time: 'rgba(255,255,255,0.68)',
            shadow: true,
        };
    }
    if (p.skin === 'neu') {
        return {
            colors: ['#E7EEF7', '#EFF4FA'] as readonly [string, string],
            border: 'rgba(255,255,255,0.85)',
            ink: '#1F2A3C',
            sub: '#6C7C93',
            playBg: '#E6EDF6',
            playInk: '#FF6F61',
            side: '#33435B',
            track: '#D3DDE9',
            fill: ['#FF7A6B', '#FFB88F'] as string | readonly string[],
            time: '#6C7C93',
            shadow: true,
        };
    }
    if (p.skin === 'neon') {
        return {
            colors: ['#F3D8F6', '#E3D5FF', '#D4E4FF'] as const,
            border: 'rgba(255,255,255,0.85)',
            ink: '#1C1D2E',
            sub: '#5C5C82',
            playBg: '#1C1D2E',
            playInk: '#FFFFFF',
            side: '#32324C',
            track: 'rgba(255,255,255,0.72)',
            fill: ['#FF9B6A', '#A56CFF'] as string | readonly string[],
            time: '#565681',
            shadow: true,
        };
    }
    return {
        colors:
            p.mode === 'dark'
                ? (['#1B1D28', '#2A223D', '#242746'] as const)
                : (['#1A1D2A', '#2B2442', '#25304F'] as const),
        border: 'rgba(255,255,255,0.08)',
        ink: '#FFFFFF',
        sub: 'rgba(255,255,255,0.62)',
        playBg: '#FFFFFF',
        playInk: '#181A22',
        side: '#FFFFFF',
        track: 'rgba(255,255,255,0.14)',
        fill: ['#FFD36E', '#FF9A8B', '#E58CB5'] as string | readonly string[],
        time: 'rgba(255,255,255,0.66)',
        shadow: false,
    };
}

function wordmarkStops(c: Palette, bright: boolean): string[] {
    if (bright) return ['#FFD36E', '#FFA07F', '#EE93B2', '#B9AEFF'];
    if (c.themeId === 'darkneu') return ['#78B7FF', '#A78BFA', '#F29CB4', '#F7B77D', '#E4CE6F'];
    if (c.skin === 'minimal') {
        return c.mode === 'dark'
            ? ['#FFD36E', '#FF9A8B', '#B58CFF', '#8AA7FF']
            : ['#F0A04B', '#E9738D', '#A77AE3', '#6C8FE0'];
    }
    if (c.skin === 'neu') return ['#F58A6D', '#EB8FA9', '#9D8FE8', '#7B9AE8'];
    if (c.skin === 'neon') return ['#FF8A5C', '#FF6FA5', '#A27CFF', '#5B90FF'];
    return c.mode === 'dark'
        ? ['#FFD36E', '#FFA07F', '#EE93B2', '#B9AEFF']
        : ['#E8A23E', '#E4806C', '#D97F9E', '#9C7BD5', '#6E93DD'];
}

/** 首页「最近在看」：所有主题统一满图卡片，底部暗渐变 + 白色标题/进度条，不加内外描边 */
function watchLook(p: Palette, _idx: number) {
    return {
        gradient: undefined as readonly [string, string] | undefined,
        outer: { borderRadius: 20, backgroundColor: p.surface2, overflow: 'hidden' as const },
        innerRadius: 20,
        overlay: ['rgba(0,0,0,0.04)', 'rgba(0,0,0,0.48)', 'rgba(0,0,0,0.84)'] as const,
        capsule: undefined as { backgroundColor: string; borderColor: string } | undefined,
        ink: '#FFFFFF',
        sub: 'rgba(255,255,255,0.88)',
        track: 'transparent',
        fill: '#FFFFFF',
    };
}

export function MeFlyWordmark({ size = 34, p, bright = false }: { size?: number; p?: Palette; bright?: boolean }) {
    const palette = usePalette();
    const c = p ?? palette;
    const gid = `mefly-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
    const stops = wordmarkStops(c, bright);
    const width = Math.ceil(size * 3.75);
    const height = Math.ceil(size * 1.28);
    return (
        <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            <Defs>
                <SvgLinearGradient id={gid} x1="0" y1="0" x2={width} y2="0" gradientUnits="userSpaceOnUse">
                    {stops.map((color, i) => (
                        <Stop key={color + i} offset={`${(i / (stops.length - 1)) * 100}%`} stopColor={color} />
                    ))}
                </SvgLinearGradient>
            </Defs>
            <SvgText
                x={0}
                y={size * 1.02}
                fill={`url(#${gid})`}
                fontFamily="sans-serif"
                fontSize={size}
                fontWeight="900"
                fontStyle="italic"
            >
                MeFly
            </SvgText>
        </Svg>
    );
}

function fmtClock(sec: number): string {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function ToolboxItem({
    id,
    label,
    width,
    iconSize,
    dragging,
    palette,
    onOpen,
    onDragStart,
    onDragMove,
    onDragEnd,
}: {
    id: HomeToolId;
    label: string;
    width: number;
    iconSize: number;
    dragging: boolean;
    palette: Palette;
    onOpen: (id: HomeToolId) => void;
    onDragStart: (id: HomeToolId) => void;
    onDragMove: (id: HomeToolId, dx: number, dy: number) => void;
    onDragEnd: (id: HomeToolId, moved: boolean) => void;
}) {
    const cbs = useRef({ onOpen, onDragStart, onDragMove, onDragEnd });
    cbs.current = { onOpen, onDragStart, onDragMove, onDragEnd };
    const suppressPressRef = useRef(false);
    const longPressStartedRef = useRef(false);
    const suppressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    useEffect(
        () => () => {
            if (suppressTimer.current) clearTimeout(suppressTimer.current);
        },
        [],
    );
    const releaseSuppress = () => {
        if (suppressTimer.current) clearTimeout(suppressTimer.current);
        suppressTimer.current = setTimeout(() => {
            suppressPressRef.current = false;
        }, 260);
    };

    // 手势对象只随 id 变化；整理态和非整理态都用同一个手势组件，避免拖动中途被卸载
    const longPressDrag = useMemo(
        () =>
            Gesture.Pan()
                .activateAfterLongPress(360)
                .minDistance(8)
                .runOnJS(true)
                .onStart(() => {
                    suppressPressRef.current = true;
                    longPressStartedRef.current = true;
                    cbs.current.onDragStart(id);
                })
                .onUpdate(e => {
                    cbs.current.onDragMove(id, e.translationX, e.translationY);
                })
                .onFinalize(() => {
                    if (longPressStartedRef.current) {
                        longPressStartedRef.current = false;
                        cbs.current.onDragEnd(id, true);
                    }
                    if (suppressPressRef.current) releaseSuppress();
                }),
        [id],
    );

    const content = (
        <Animated.View style={[styles.toolItem, { width }, dragging && { opacity: 0.22 }]}>
            <Pressable
                onPress={() => {
                    if (suppressPressRef.current) return;
                    onOpen(id);
                }}
                style={({ pressed }) => [
                    styles.toolPress,
                    pressed && { transform: [{ scale: 0.94 }], opacity: 0.86 },
                ]}
            >
                <View style={{ width: iconSize, height: iconSize }}>
                    <ToolIconTile id={id} size={iconSize} />
                </View>
                <T
                    size={12.5}
                    weight="700"
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.76}
                    style={{ marginTop: 7, color: palette.ink2 }}
                >
                    {label}
                </T>
            </Pressable>
        </Animated.View>
    );
    return <GestureDetector gesture={longPressDrag}>{content}</GestureDetector>;
}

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

export function HomeScreen({
    onOpenToolbox,
    onOpenNote,
    onOpenNotes,
    onOpenSettings,
    onOpenTimer,
    onOpenWatching,
    onToolboxTouchChange,
    active: _active,
}: {
    onOpenToolbox: (id: ToolboxId) => void;
    onOpenNote: (id: string) => void;
    onOpenNotes: () => void;
    onOpenSettings: () => void;
    onOpenTimer: () => void;
    onOpenWatching?: (progress: DramaProgress) => void;
    onToolboxTouchChange?: (active: boolean) => void;
    active?: boolean;
}) {
    const p = usePalette();
    const insets = useSafeAreaInsets();
    const dbVer = useDbVersion();
    const { width: winWidth } = useWindowDimensions();
    const current = useCurrentMusic();
    const playback = usePlaybackState();
    const progress = useProgress();
    const isPlaying = playback === PlaybackState.Playing;
    const firstNote = useMemo(() => listNotes()[0], [dbVer]);
    const watching = useMemo(() => listDramaProgress().slice(0, 2), [dbVer]);
    const rows: ToolboxRows = useMemo(() => loadToolboxRows(), [dbVer]);
    const colsSetting: ToolboxCols = useMemo(() => loadToolboxCols(), [dbVer]);
    const colsPerRow: ToolboxCols = rows === 'single' ? 4 : colsSetting;
    const hero = heroTheme(p) as ReturnType<typeof heroTheme> & { boxShadow?: string; dot?: string };
    const heroBoxShadow = hero.boxShadow;
    const noteGradient = p.homeNoteBg;
    const noteInk = p.homeNoteInk ?? p.ink;
    const [components, setComponents] = useState<HomeComponents>(() => loadHomeComponents());
    const showRecentNote = components.recentNote;
    const showRecentWatching = components.recentWatching;
    // 3.6.1：最近笔记 / 最近在看长按共用同一套简洁底部移除小窗（只保留组件名 + 移除组件 + 取消）
    const [removeTarget, setRemoveTarget] = useState<'recentNote' | 'recentWatching' | null>(null);
    const noteLongPressRef = useRef(false);
    const noteActionRef = useRef({ openMenu: () => {}, openNote: () => {} });
    const watchLongPressRef = useRef(false);

    useEffect(() => {
        const sync = () => setComponents(loadHomeComponents());
        const sub = DeviceEventEmitter.addListener(HOME_COMPONENTS_EVENT, sync);
        return () => sub.remove();
    }, []);
    useEffect(() => {
        setComponents(loadHomeComponents());
    }, [dbVer]);

    const openRemove = (target: 'recentNote' | 'recentWatching') => {
        if (target === 'recentNote') {
            noteLongPressRef.current = true;
            setTimeout(() => {
                noteLongPressRef.current = false;
            }, 600);
        }
        longPressHaptic();
        setRemoveTarget(target);
    };

    const removeComponent = () => {
        if (!removeTarget) return;
        const target = removeTarget;
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setRemoveTarget(null);
        setHomeComponentVisible(target, false);
    };

    noteActionRef.current = {
        openMenu: () => openRemove('recentNote'),
        openNote: () => {
            if (firstNote) onOpenNote(firstNote.id);
        },
    };
    const noteCardGesture = useMemo(
        () =>
            Gesture.Race(
                Gesture.LongPress()
                    .minDuration(420)
                    .maxDistance(12)
                    .shouldCancelWhenOutside(true)
                    .runOnJS(true)
                    .onStart(() => {
                        noteActionRef.current.openMenu();
                    }),
                Gesture.Tap()
                    .maxDuration(350)
                    .runOnJS(true)
                    .onEnd((_e: any, success: boolean) => {
                        if (success && !noteLongPressRef.current) noteActionRef.current.openNote();
                    }),
            ),
        [],
    );

    const [prefs, setPrefs] = useState<ToolboxPrefs>(() => loadToolboxPrefs());
    const [draggingId, setDraggingId] = useState<HomeToolId | null>(null);
    const scrollXRef = useRef(0);
    const toolboxScrollRef = useRef<any>(null);
    const ghostPos = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
    const dragMetaRef = useRef<{ id: HomeToolId; startX: number; startY: number; lastTarget: number } | null>(null);
    const orderedRef = useRef<HomeToolId[]>([]);
    const toolboxAreaRef = useRef<any>(null);
    const toolboxRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
    const homeScrollYRef = useRef(0);

    // 首页左右滑翻页由外层 PagerView 统一接管；工具箱区域内的横滑由工具箱自己的 ScrollView 处理
    useEffect(() => {
        saveToolboxPrefs(prefs);
    }, [prefs]);
    // 设置在别处改了隐藏模块或排列方式后，回到首页时同步最新配置
    useEffect(() => {
        const next = loadToolboxPrefs();
        setPrefs(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    }, [dbVer]);

    const orderedVisible: HomeToolId[] = useMemo(
        () => prefs.order.filter(id => !prefs.hidden.includes(id)),
        [prefs],
    );
    orderedRef.current = orderedVisible;

    const contentW = winWidth - 36;
    const gap = colsPerRow >= 5 ? 8 : 10;
    const colW = Math.max(40, Math.floor((contentW - gap * (colsPerRow - 1)) / colsPerRow));
    const iconSize = Math.min(58, Math.max(42, colW - 2));
    const itemH = iconSize + 34;
    const totalCols = rows === 'double' ? Math.max(1, Math.ceil(orderedVisible.length / 2)) : Math.max(1, orderedVisible.length);
    const watchW = Math.floor((winWidth - 36 - 12) / 2);

    const animateReorder = () => {
        LayoutAnimation.configureNext({
            duration: 240,
            update: {
                type: LayoutAnimation.Types.spring,
                springDamping: 0.78,
                property: LayoutAnimation.Properties.scaleXY,
            },
            create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
            delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
        });
    };

    /** 按可见顺序移动到目标位置 */
    const reorderTool = (id: HomeToolId, targetIndex: number) => {
        animateReorder();
        setPrefs(prev => {
            const visible = prev.order.filter(x => !prev.hidden.includes(x));
            const cur = visible.indexOf(id);
            if (cur < 0) return prev;
            const target = Math.max(0, Math.min(visible.length - 1, targetIndex));
            if (cur === target) return prev;
            const next = [...visible];
            next.splice(cur, 1);
            next.splice(target, 0, id);
            const hidden = prev.order.filter(x => prev.hidden.includes(x));
            return { ...prev, order: [...next, ...hidden] };
        });
    };

    const beginDrag = (id: HomeToolId) => {
        const visible = orderedRef.current;
        const idx = visible.indexOf(id);
        if (idx < 0) return;
        const isDouble = rows === 'double';
        const col = isDouble ? (idx < totalCols ? idx : idx - totalCols) : idx;
        const row = isDouble && idx >= totalCols ? 1 : 0;
        const startX = col * (colW + gap) - scrollXRef.current;
        const startY = row * (itemH + 12);
        dragMetaRef.current = { id, startX, startY, lastTarget: idx };
        ghostPos.setValue({ x: startX, y: startY });
        setDraggingId(id);
        longPressHaptic();
    };

    const moveDrag = (id: HomeToolId, dx: number, dy: number) => {
        const meta = dragMetaRef.current;
        if (!meta || meta.id !== id) return;
        const gx = meta.startX + dx;
        const gy = meta.startY + dy;
        ghostPos.setValue({ x: gx, y: gy });
        const contentX = gx + colW / 2 + scrollXRef.current;
        const col = Math.max(0, Math.min(totalCols - 1, Math.floor(contentX / Math.max(1, colW + gap))));
        let target: number;
        if (rows === 'double') {
            const row = gy + itemH / 2 >= itemH + 6 ? 1 : 0;
            target = row === 0 ? col : totalCols + col;
        } else {
            target = col;
        }
        target = Math.max(0, Math.min(orderedRef.current.length - 1, target));
        if (target !== meta.lastTarget) {
            const cur = orderedRef.current.indexOf(id);
            if (cur >= 0 && cur !== target) {
                reorderTool(id, target);
                meta.lastTarget = target;
            }
        }
    };

    const endDrag = (_id: HomeToolId, _moved: boolean) => {
        dragMetaRef.current = null;
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setDraggingId(null);
    };
    const openTool = (id: HomeToolId) => {
        if (id === 'settings') onOpenSettings();
        else if (id === 'timer') onOpenTimer();
        else onOpenToolbox(id);
    };

    const ratio =
        progress.duration > 0 ? Math.min(1, Math.max(0, progress.position / progress.duration)) : 0;
    const posText = `${fmtClock(progress.position)} / ${fmtClock(progress.duration)}`;

    const renderItem = (id: HomeToolId) => (
        <ToolboxItem
            key={id}
            id={id}
            label={toolMeta(id).label}
            width={colW}
            iconSize={iconSize}
            dragging={draggingId === id}
            palette={p}
            onOpen={openTool}
            onDragStart={beginDrag}
            onDragMove={moveDrag}
            onDragEnd={endDrag}
        />
    );

    const rowCount = rows === 'double' && orderedVisible.length > totalCols ? 2 : 1;
    const containerW = Math.max(colW, totalCols * (colW + gap) - gap);
    const containerH = rowCount * itemH + (rowCount - 1) * 12;

    // 单行/双行或列数变化后内容宽度会变，旧滚动位置可能越界，导致整排图标跑到屏幕外
    const toolboxLayoutKey = `${rows}-${colsPerRow}-${totalCols}`;
    useEffect(() => {
        scrollXRef.current = 0;
        toolboxScrollRef.current?.scrollTo({ x: 0, animated: false });
    }, [toolboxLayoutKey]);

    return (
        <View style={{ flex: 1, backgroundColor: p.screenBg }}>
            <ScrollView
                showsVerticalScrollIndicator={false}
                onScroll={e => {
                    homeScrollYRef.current = e.nativeEvent.contentOffset.y;
                }}
                scrollEventThrottle={16}
                contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 150 }}
            >
                <View style={styles.header}>
                    <MeFlyWordmark size={36} p={p} />
                    <Pressable
                        onPress={onOpenSettings}
                        style={({ pressed }) => [
                            styles.settingBtn,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                                ...(p.skin === 'minimal' ? {} : shadowFor(p)),
                            },
                            pressed && { opacity: 0.7 },
                        ]}
                    >
                        <Icon name="sliders" size={20} color={p.ink} strokeWidth={2} />
                    </Pressable>
                </View>

                <View
                    style={[
                        styles.hero,
                        {
                            borderColor: hero.border,
                            borderWidth: 1,
                            backgroundColor:
                                hero.shadow || heroBoxShadow
                                    ? undefined
                                    : p.themeId === 'frosted' || p.themeId === 'lightglass' || p.themeId === 'grayglass'
                                      ? 'transparent'
                                      : p.card,
                            ...(heroBoxShadow ? { boxShadow: heroBoxShadow } : hero.shadow ? shadowFor(p) : {}),
                        },
                    ]}
                >
                    <LinearGradient
                        colors={hero.colors}
                        start={{ x: 0.05, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={[styles.heroBg, p.skin === 'minimal' && { backgroundColor: '#FFFFFF' }]}
                    >
                        <Pressable onPress={() => onOpenToolbox('music')} style={styles.heroTop}>
                            {current?.artwork ? (
                                <Image source={{ uri: current.artwork }} style={styles.heroCover} />
                            ) : (
                                <LinearGradient
                                    colors={['#F6CF72', '#E8895E', '#B570C8']}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 1 }}
                                    style={[styles.heroCover, styles.heroCoverFallback]}
                                >
                                    <Icon name="music" size={28} color="#FFFFFF" strokeWidth={1.9} />
                                </LinearGradient>
                            )}
                            <View style={styles.heroMain}>
                                <View style={styles.heroKicker}>
                                    <View
                                        style={[
                                            styles.liveDot,
                                            { backgroundColor: hero.dot ?? (p.skin === 'minimal' ? '#111111' : '#FF8FA8') },
                                        ]}
                                    />
                                    <T size={11} weight="700" color={hero.sub} style={{ letterSpacing: 0.6 }}>
                                        {current ? '继续播放' : '音乐时间'}
                                    </T>
                                    <View style={[styles.heroTag, { borderColor: hero.track }]}>
                                        <T size={9.5} weight="700" color={hero.sub}>无损</T>
                                    </View>
                                </View>
                                <T size={23} weight="800" color={hero.ink} numberOfLines={1} style={{ marginTop: 6 }}>
                                    {current?.title || '让音乐先开口'}
                                </T>
                                <T size={12.5} color={hero.sub} numberOfLines={1} style={{ marginTop: 4 }}>
                                    {current
                                        ? `${current.artist || '未知歌手'}${current.album ? ` · ${current.album}` : ''}`
                                        : '去音乐页挑一首今天想听的歌'}
                                </T>
                            </View>
                            <Pressable
                                onPress={e => {
                                    e.stopPropagation?.();
                                    if (current) void player.togglePlayback().catch(() => {});
                                    else onOpenToolbox('music');
                                }}
                                style={[styles.heroPlayBtn, { backgroundColor: hero.playBg }]}
                            >
                                <Icon
                                    name={isPlaying ? 'pause' : 'play'}
                                    size={26}
                                    color={hero.playInk}
                                    strokeWidth={2}
                                />
                            </Pressable>
                        </Pressable>

                        <View style={[styles.heroTrack, { backgroundColor: hero.track }]}>
                            {Array.isArray(hero.fill) ? (
                                <LinearGradient
                                    colors={hero.fill as unknown as readonly [string, string, ...string[]]}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                    style={[styles.heroFill, { width: `${Math.round(ratio * 100)}%` }]}
                                />
                            ) : (
                                <View style={[styles.heroFill, { width: `${Math.round(ratio * 100)}%`, backgroundColor: hero.fill as string }]} />
                            )}
                        </View>

                        <View style={styles.heroBottom}>
                            <T size={11.5} weight="600" color={hero.time}>{posText}</T>
                            <View style={styles.heroCtrls}>
                                <Pressable
                                    onPress={() => {
                                        if (current) void player.skipToPrevious().catch(() => {});
                                        else onOpenToolbox('music');
                                    }}
                                    style={styles.heroSideBtn}
                                    hitSlop={4}
                                >
                                    <Icon name="prev" size={20} color={hero.side} />
                                </Pressable>
                                <Pressable
                                    onPress={() => {
                                        if (current) void player.skipToNext().catch(() => {});
                                        else onOpenToolbox('music');
                                    }}
                                    style={styles.heroSideBtn}
                                    hitSlop={4}
                                >
                                    <Icon name="nexttrack" size={20} color={hero.side} />
                                </Pressable>
                            </View>
                        </View>
                    </LinearGradient>
                </View>

                <View style={styles.sectionHead}>
                    <T size={18} weight="800" color={p.ink}>我的工具箱</T>
                </View>

                <View
                    ref={toolboxAreaRef}
                    style={styles.toolboxArea}
                    onTouchStart={() => onToolboxTouchChange?.(true)}
                    onTouchEnd={() => onToolboxTouchChange?.(false)}
                    onTouchCancel={() => onToolboxTouchChange?.(false)}
                    onLayout={() => {
                        toolboxAreaRef.current?.measureInWindow((x: number, y: number, width: number, height: number) => {
                            toolboxRectRef.current = { x, y, w: width, h: height };
                        });
                    }}
                >
                    <ScrollView
                        ref={toolboxScrollRef}
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        onScroll={e => {
                            scrollXRef.current = e.nativeEvent.contentOffset.x;
                        }}
                        scrollEventThrottle={16}
                        snapToInterval={colW + gap}
                        snapToAlignment="start"
                        decelerationRate="fast"
                    >
                        <View style={{ width: containerW, height: containerH, position: 'relative' }}>
                            {orderedVisible.map((id, idx) => {
                                const col = rows === 'double' ? (idx < totalCols ? idx : idx - totalCols) : idx;
                                const row = rows === 'double' && idx >= totalCols ? 1 : 0;
                                return (
                                    <View
                                        key={id}
                                        style={{
                                            position: 'absolute',
                                            left: col * (colW + gap),
                                            top: row * (itemH + 12),
                                            width: colW,
                                        }}
                                    >
                                        {renderItem(id)}
                                    </View>
                                );
                            })}
                        </View>
                    </ScrollView>
                    {draggingId ? (
                        <Animated.View
                            pointerEvents="none"
                            style={[
                                styles.dragGhost,
                                {
                                    width: colW,
                                    transform: [
                                        { translateX: ghostPos.x },
                                        { translateY: ghostPos.y },
                                        { scale: 1.06 },
                                    ],
                                },
                            ]}
                        >
                            <View
                                style={[
                                    styles.toolLift,
                                    {
                                        width: iconSize,
                                        height: iconSize,
                                        shadowColor: '#000000',
                                        shadowOpacity: p.mode === 'dark' ? 0.55 : 0.3,
                                        shadowRadius: 14,
                                        shadowOffset: { width: 0, height: 9 },
                                        elevation: 12,
                                    },
                                ]}
                            >
                                <ToolIconTile id={draggingId} size={iconSize} />
                            </View>
                            <T
                                size={12.5}
                                weight="700"
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                minimumFontScale={0.76}
                                style={{ marginTop: 7, color: p.ink2 }}
                            >
                                {toolMeta(draggingId).label}
                            </T>
                        </Animated.View>
                    ) : null}
                </View>

                {showRecentWatching && watching.length > 0 ? (
                    <>
                        <View style={styles.sectionHead}>
                            <T size={18} weight="800" color={p.ink}>最近在看</T>
                        </View>
                        <View style={{ flexDirection: 'row', gap: 12 }}>
                            {watching.map((w, wi) => {
                                const wr = w.duration_sec > 0 ? Math.min(1, Math.max(0, w.position_sec / w.duration_sec)) : 0;
                                const sub =
                                    w.total_episodes > 1
                                        ? `第 ${w.current_episode} 集 · 已看 ${Math.round(wr * 100)}%`
                                        : `已看 ${Math.max(0, Math.round(w.position_sec / 60))} 分钟 · ${Math.round(wr * 100)}%`;
                                const look: any = watchLook(p, wi);
                                const inner = (
                                    <View
                                        style={{
                                            flex: 1,
                                            borderRadius: look.innerRadius,
                                            overflow: 'hidden',
                                            backgroundColor: p.surface2,
                                            ...(look.innerBorder ?? {}),
                                        }}
                                    >
                                        {w.cover ? (
                                            <Image
                                                source={{ uri: w.cover, headers: coverHeaders(w.cover) }}
                                                style={StyleSheet.absoluteFill}
                                                resizeMode="cover"
                                            />
                                        ) : null}
                                        <LinearGradient
                                            colors={look.overlay}
                                            locations={[0.3, 0.72, 1]}
                                            style={StyleSheet.absoluteFill}
                                        />
                                        <View
                                            style={[
                                                styles.watchText,
                                                look.capsule
                                                    ? {
                                                          left: 0,
                                                          right: 0,
                                                          bottom: 0,
                                                          margin: 8,
                                                          paddingHorizontal: 9,
                                                          paddingTop: 7,
                                                          paddingBottom: 8,
                                                          borderRadius: 12,
                                                          borderWidth: 1,
                                                          backgroundColor: look.capsule.backgroundColor,
                                                          borderColor: look.capsule.borderColor,
                                                      }
                                                    : null,
                                            ]}
                                        >
                                            <T size={13.5} weight="800" color={look.ink} numberOfLines={1}>
                                                {w.title}
                                            </T>
                                            <T size={10.5} weight="600" color={look.sub} style={{ marginTop: 2 }} numberOfLines={1}>
                                                {sub}
                                            </T>
                                            </View>
                                        <View pointerEvents="none" style={[styles.watchTrack, { backgroundColor: look.track }]}>
                                            <View
                                                style={[
                                                    styles.watchTrackFill,
                                                    { width: `${Math.round(wr * 100)}%`, backgroundColor: look.fill },
                                                ]}
                                            />
                                        </View>
                                    </View>
                                );
                                return (
                                    <Pressable
                                        key={w.bvid}
                                        onPress={() => {
                                            if (watchLongPressRef.current) return;
                                            if (onOpenWatching) onOpenWatching(w);
                                            else onOpenToolbox('drama');
                                        }}
                                        onLongPress={() => {
                                            watchLongPressRef.current = true;
                                            setTimeout(() => {
                                                watchLongPressRef.current = false;
                                            }, 650);
                                            openRemove('recentWatching');
                                        }}
                                        delayLongPress={420}
                                        style={({ pressed }) => [
                                            styles.watchCard,
                                            { width: watchW, backgroundColor: 'transparent' },
                                            look.outer,
                                            pressed && { opacity: 0.88 },
                                        ]}
                                    >
                                        {look.gradient ? (
                                            <LinearGradient
                                                colors={look.gradient as readonly [string, string, ...string[]]}
                                                start={{ x: 0, y: 0 }}
                                                end={{ x: 1, y: 1 }}
                                                style={{ flex: 1 }}
                                            >
                                                {inner}
                                            </LinearGradient>
                                        ) : (
                                            inner
                                        )}
                                    </Pressable>
                                );
                            })}
                        </View>
                    </>
                ) : null}

                {showRecentNote ? (
                    <>
                        <View style={styles.sectionHead}>
                            <T size={18} weight="800" color={p.ink}>最近笔记</T>
                        </View>
                        {!firstNote ? (
                            <Pressable
                                onPress={onOpenNotes}
                                style={[styles.emptyNote, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}
                            >
                                <View style={[styles.emptyNoteIcon, { backgroundColor: p.surface2 }]}>
                                    <Icon name="note" size={22} color={p.muted} />
                                </View>
                                <View style={{ flex: 1, marginLeft: 12 }}>
                                    <T size={14.5} weight="700" color={p.ink}>还没有笔记</T>
                                    <T size={12} color={p.muted} style={{ marginTop: 3 }}>
                                        点这里去写第一条，随手记下今天
                                    </T>
                                </View>
                                <Icon name="next" size={16} color={p.faint} />
                            </Pressable>
                        ) : (
                            <GestureDetector gesture={noteCardGesture}>
                                <Animated.View
                                    ref={undefined}
                                    collapsable={false}
                                    style={[
                                        styles.noteCard,
                                        {
                                            backgroundColor: noteGradient ? 'transparent' : p.card,
                                            borderColor: p.homeNoteBorder ?? p.cardBorder ?? p.line,
                                            overflow: 'hidden',
                                            ...(p.skin === 'minimal' || p.themeId === 'minimal' ? {} : shadowFor(p)),
                                        },
                                    ]}
                                >
                                    {noteGradient ? (
                                        <LinearGradient
                                            colors={noteGradient}
                                            start={{ x: 0, y: 0 }}
                                            end={{ x: 1, y: 1 }}
                                            style={[StyleSheet.absoluteFill, { borderRadius: 22 }]}
                                        />
                                    ) : null}
                                    {p.homeNoteLine ? (
                                        <View
                                            style={{
                                                position: 'absolute',
                                                left: 12,
                                                top: 17,
                                                bottom: 17,
                                                width: 3,
                                                borderRadius: 2,
                                                backgroundColor: p.homeNoteLine,
                                            }}
                                        />
                                    ) : null}
                                    <View style={{ paddingLeft: p.homeNoteLine ? 5 : 0, paddingRight: p.isNewTheme ? 38 : 0 }}>
                                        <T size={17} weight="800" color={noteInk} numberOfLines={1}>
                                            {firstNote.title.trim() || '无标题'}
                                        </T>
                                        <T size={13} color={noteInk} numberOfLines={2} style={{ marginTop: 8, lineHeight: 21, opacity: 0.74 }}>
                                            {firstNote.body.replace(/[#>*`\-\[\]\(\)]/g, '').replace(/\s+/g, ' ').trim() || '空白笔记'}
                                        </T>
                                        <T size={11} color={noteInk} style={{ marginTop: 12, opacity: 0.56 }}>
                                            {formatRelative(firstNote.updated_at)} · {countWords(firstNote.body)} 字
                                        </T>
                                    </View>
                                    {p.isNewTheme ? (
                                        <View pointerEvents="none" style={{ position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center' }}>
                                            <View
                                                style={{
                                                    width: 32,
                                                    height: 32,
                                                    borderRadius: 16,
                                                    borderWidth: 1,
                                                    borderColor: p.homeNoteBorder ?? p.cardBorder ?? p.line,
                                                    backgroundColor: 'rgba(255,255,255,0.12)',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                }}
                                            >
                                                <Icon name="next" size={15} color={noteInk} />
                                            </View>
                                        </View>
                                    ) : null}
                                </Animated.View>
                            </GestureDetector>
                        )}
                    </>
                ) : null}
            </ScrollView>

            <Modal
                visible={!!removeTarget}
                transparent
                animationType="fade"
                statusBarTranslucent
                onRequestClose={() => setRemoveTarget(null)}
            >
                <View style={{ flex: 1, justifyContent: 'flex-end' }}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => setRemoveTarget(null)}>
                        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.36)' }} />
                    </Pressable>
                    <View
                        style={{
                            backgroundColor: sheetBgOf(p),
                            borderTopLeftRadius: 26,
                            borderTopRightRadius: 26,
                            borderTopWidth: 1,
                            borderColor: p.cardBorder ?? p.line,
                            paddingHorizontal: 18,
                            paddingTop: 10,
                            paddingBottom: Math.max(insets.bottom + 12, 26),
                            shadowColor: '#000000',
                            shadowOpacity: 0.22,
                            shadowRadius: 24,
                            shadowOffset: { width: 0, height: -8 },
                            elevation: 22,
                        }}
                    >
                        <View style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: p.line2, marginBottom: 14 }} />
                        <T size={16} weight="800" color={p.ink} style={{ textAlign: 'center', marginBottom: 14 }}>
                            {removeTarget === 'recentWatching' ? '最近在看' : '最近笔记'}
                        </T>
                        <Pressable
                            onPress={removeComponent}
                            style={({ pressed }) => ({
                                flexDirection: 'row',
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: p.dangerSoft,
                                borderRadius: 16,
                                paddingVertical: 14,
                                opacity: pressed ? 0.78 : 1,
                            })}
                        >
                            <Icon name="trash" size={16} color={p.danger} />
                            <T size={15} weight="800" color={p.danger} style={{ marginLeft: 8 }}>
                                移除组件
                            </T>
                        </Pressable>
                        <Pressable
                            onPress={() => setRemoveTarget(null)}
                            style={({ pressed }) => ({
                                alignItems: 'center',
                                justifyContent: 'center',
                                borderRadius: 16,
                                paddingVertical: 14,
                                marginTop: 8,
                                backgroundColor: p.surface2,
                                opacity: pressed ? 0.78 : 1,
                            })}
                        >
                            <T size={15} weight="700" color={p.ink}>
                                取消
                            </T>
                        </Pressable>
                    </View>
                </View>
            </Modal>
        </View>
    );
}

const styles = StyleSheet.create({
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: 4,
        paddingBottom: 14,
    },
    settingBtn: {
        width: 42,
        height: 42,
        borderRadius: 21,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
    },
    hero: { borderRadius: 26, overflow: 'visible' },
    heroBg: { borderRadius: 26, padding: 18, overflow: 'hidden' },
    heroTop: { flexDirection: 'row', alignItems: 'center' },
    heroCover: { width: 76, height: 76, borderRadius: 20 },
    heroCoverFallback: { alignItems: 'center', justifyContent: 'center' },
    heroMain: { flex: 1, marginLeft: 14, marginRight: 8 },
    heroKicker: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    liveDot: { width: 6, height: 6, borderRadius: 3 },
    heroTag: {
        marginLeft: 2,
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: 999,
        borderWidth: StyleSheet.hairlineWidth,
    },
    heroPlayBtn: {
        width: 50,
        height: 50,
        borderRadius: 25,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000000',
        shadowOpacity: 0.2,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 4,
    },
    heroTrack: { height: 3.5, borderRadius: 2, marginTop: 15, overflow: 'hidden' },
    heroFill: { height: '100%', borderRadius: 2 },
    heroBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
    heroCtrls: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    heroSideBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
    sectionHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 24,
        marginBottom: 14,
    },
        layoutChip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
    doneBtn: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
    editTip: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 8, marginBottom: 12 },
    toolboxArea: { position: 'relative' },
    dragGhost: {
        position: 'absolute',
        left: 0,
        top: 0,
        alignItems: 'center',
        zIndex: 20,
        elevation: 20,
    },
    toolItem: { alignItems: 'center', paddingVertical: 4 },
    toolPress: { alignItems: 'center' },
    toolLift: { backgroundColor: 'transparent', borderRadius: 16 },
    minusBadge: {
        position: 'absolute',
        top: -5,
        right: -5,
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    pinTag: {
        position: 'absolute',
        top: -4,
        left: -5,
        borderRadius: 7,
        paddingHorizontal: 5,
        paddingVertical: 2,
    },
    selDot: {
        position: 'absolute',
        right: -4,
        bottom: -4,
        width: 18,
        height: 18,
        borderRadius: 9,
        borderWidth: 2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    editPanel: { marginTop: 12, borderRadius: 18, borderWidth: 1, padding: 12 },
    editActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
    editBtn: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 7 },
    addRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7, marginTop: 10 },
    addChip: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
    watchCard: { height: 98, borderRadius: 20, overflow: 'hidden' },
    watchText: { position: 'absolute', left: 12, right: 12, bottom: 15 },
    watchTrack: {
        position: 'absolute',
        left: 12,
        right: 12,
        bottom: 0,
        height: 3,
        borderRadius: 2,
        overflow: 'hidden',
    },
    watchTrackFill: { height: 3, borderRadius: 2 },
    emptyNote: { flexDirection: 'row', alignItems: 'center', borderRadius: 22, borderWidth: 1, padding: 16 },
    emptyNoteIcon: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
    noteCard: {
        borderRadius: 22,
        borderWidth: 1,
        padding: 17,
        minHeight: 128,
    },
});