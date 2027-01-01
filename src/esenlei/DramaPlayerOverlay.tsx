import { LinearGradient } from 'expo-linear-gradient';
import { VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Animated,
    BackHandler,
    Easing,
    NativeModules,
    PanResponder,
    Pressable,
    ScrollView,
    StatusBar,
    StyleSheet,
    useWindowDimensions,
    View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { nativeVideoCast, type VideoCastDevice, type VideoCastState } from '../native/cast';

import { fetchDanmaku, type DanmakuItem } from './bili';
import { getSetting, setSetting } from './db';
import { enqueueDramaDownload } from './dramaDownloads';
import { useDramaPlayback } from './DramaPlayback';
import { Icon } from './icons';
import { usePalette } from './theme';
import { T } from './ui';

import type { DramaDetail, PlayInfo } from './drama';
import type { DramaSource } from './dramaSources';

type OrientationNative = {
    setOrientation?: (mode: 'landscape' | 'portrait' | 'auto') => void;
    setImmersive?: (enabled: boolean) => void;
    setBrightness?: (value: number) => void;
    getBrightness?: () => Promise<number>;
};

const Orientation = NativeModules.EsenLeiOrientation as OrientationNative | undefined;

type DramaFitMode = 'contain' | 'cover' | 'fill';
const DRAMA_FIT_MODES: DramaFitMode[] = ['contain', 'cover', 'fill'];
const DRAMA_FIT_LABEL: Record<DramaFitMode, string> = {
    contain: '适应',
    cover: '铺满',
    fill: '拉伸',
};
const DRAMA_FIT_SETTING_KEY = 'drama_player_fit';
function loadDramaFitMode(): DramaFitMode {
    const saved = getSetting(DRAMA_FIT_SETTING_KEY, 'contain');
    return saved === 'cover' || saved === 'fill' ? saved : 'contain';
}

/** 横屏全屏时锁横屏 + 隐藏系统栏；退出时恢复竖屏与系统栏（播放器挂在 Root 根层，非 Modal，所以能真正全屏） */
function applyPlayerMode(landscape: boolean) {
    try {
        Orientation?.setOrientation?.(landscape ? 'landscape' : 'portrait');
        Orientation?.setImmersive?.(landscape);
    } catch {
        // 原生模块异常时忽略，至少播放器仍可用
    }
}

export type DramaPlayRequest = {
    detail: DramaDetail;
    epIndex: number;
    source: DramaSource;
};

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

function clampRatio(v: number): number {
    return Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
}

function fmtTime(sec: number): string {
    const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
    return h > 0 ? `${h}:${mm}:${String(r).padStart(2, '0')}` : `${mm}:${String(r).padStart(2, '0')}`;
}

function epTitle(detail: DramaDetail, epIndex: number): string {
    if (detail.episodes.length <= 1) return '正片';
    const ep = detail.episodes[epIndex];
    return `第 ${epIndex + 1} 集${ep?.name ? ` · ${ep.name}` : ''}`;
}

export function DramaPlayerOverlay({
    request,
    onClose,
}: {
    request: DramaPlayRequest;
    onClose: () => void;
}) {
    const pb = useDramaPlayback();
    const { width: winWidth, height: winHeight } = useWindowDimensions();
    const isLandscape = winWidth > winHeight;
    const insets = useSafeAreaInsets();

    const [epSheetOpen, setEpSheetOpen] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);
    const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const showNotice = useCallback((msg: string) => {
        setNotice(msg);
        if (noticeTimer.current) clearTimeout(noticeTimer.current);
        noticeTimer.current = setTimeout(() => setNotice(null), 1800);
    }, []);

    useEffect(() => {
        return () => {
            if (noticeTimer.current) clearTimeout(noticeTimer.current);
        };
    }, []);

    // 标记全屏激活，取消详情页小窗卸载时的延迟释放；没有现成会话时兜底由 request 开播
    const pbRef = useRef(pb);
    pbRef.current = pb;
    useEffect(() => {
        const p = pbRef.current;
        p.setFullscreenActive(true);
        const cur = p.session;
        const same =
            !!cur &&
            cur.detail.work.key === request.detail.work.key &&
            cur.source.id === request.source.id;
        if (!same) p.open(request.detail, request.source, request.epIndex);
        return () => {
            p.setFullscreenActive(false);
        };
         
    }, []);

    // 全屏播放器只以横屏展示：进入时立即锁横屏 + 沉浸式；退出时恢复竖屏，避免残留横屏
    useEffect(() => {
        applyPlayerMode(true);
        return () => {
            applyPlayerMode(false);
        };
    }, []);

    const cur = pb.session;
    const sameWork = !!cur && cur.detail.work.key === request.detail.work.key;
    const detail = sameWork && cur ? cur.detail : request.detail;
    const source = sameWork && cur ? cur.source : request.source;
    const epIndex = sameWork && cur ? cur.epIndex : request.epIndex;
    const loading = !sameWork || !cur ? true : cur.loading;
    const error = sameWork && cur ? cur.error : null;
    const info = sameWork && cur ? cur.info : null;

    const selectEpisode = (next: number) => {
        const safe = Math.min(Math.max(0, next), Math.max(0, detail.episodes.length - 1));
        setEpSheetOpen(false);
        if (safe !== epIndex) pbRef.current.switchEpisode(safe);
    };

    const nextEpisode = () => {
        if (epIndex + 1 >= detail.episodes.length) {
            showNotice('已经是最后一集');
            return;
        }
        pbRef.current.switchEpisode(epIndex + 1);
    };

    const cycleQuality = (pos: number) => {
        if (!pbRef.current.canCycleQuality()) {
            showNotice('当前源只有源画质');
            return;
        }
        pbRef.current.cycleQuality(pos);
    };

    const exitLandscape = useCallback(() => {
        applyPlayerMode(false);
        onClose();
    }, [onClose]);

    const enterLandscape = useCallback(() => {
        applyPlayerMode(true);
    }, []);

    // 返回键：先收选集面板；横屏直接退出全屏并回到详情
    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (epSheetOpen) {
                setEpSheetOpen(false);
                return true;
            }
            exitLandscape();
            return true;
        });
        return () => sub.remove();
    }, [epSheetOpen, exitLandscape]);

    // 尚未完成横屏切换时只显示黑色过渡层，绝不展示竖屏播放页
    if (!isLandscape) {
        return (
            <View style={styles.root}>
                <StatusBar hidden barStyle="light-content" />
                <View style={styles.stateTop}>
                    <Pressable onPress={exitLandscape} style={styles.glassBtn} accessibilityLabel="返回">
                        <Icon name="back" size={20} color="#FFFFFF" />
                    </Pressable>
                </View>
                <View style={styles.stateCenter}>
                    <ActivityIndicator color="#FFFFFF" />
                </View>
            </View>
        );
    }

    return (
        <View style={styles.root}>
            <StatusBar hidden barStyle="light-content" />
            {loading ? (
                <PlayerStateScreen
                    title={detail.title}
                    subtitle={`正在取「${epTitle(detail, epIndex)}」的播放地址…`}
                    loading
                    onBack={onClose}
                />
            ) : error || !info ? (
                <PlayerStateScreen
                    title={detail.title}
                    subtitle={error || '播放地址获取失败，换一个源试试'}
                    onBack={onClose}
                    onRetry={() => pbRef.current.retry()}
                />
            ) : (
                <PlayerStage
                    detail={detail}
                    source={source}
                    epIndex={epIndex}
                    info={info}
                    isLandscape={isLandscape}
                    canNext={epIndex + 1 < detail.episodes.length}
                    epSheetOpen={epSheetOpen}
                    onNextEpisode={nextEpisode}
                    onOpenEpSheet={() => setEpSheetOpen(true)}
                    onCycleQuality={cycleQuality}
                    onEnterLandscape={enterLandscape}
                    onExitLandscape={exitLandscape}
                    onNotice={showNotice}
                />
            )}

            {epSheetOpen ? (
                <EpisodeSheet
                    detail={detail}
                    epIndex={epIndex}
                    bottomInset={insets.bottom}
                    onSelect={selectEpisode}
                    onClose={() => setEpSheetOpen(false)}
                />
            ) : null}

            {notice ? (
                <View pointerEvents="none" style={styles.noticeWrap}>
                    <View style={styles.notice}>
                        <T size={12.5} weight="700" color="#FFFFFF">{notice}</T>
                    </View>
                </View>
            ) : null}
        </View>
    );
}

function PlayerStateScreen({
    title,
    subtitle,
    loading,
    onBack,
    onRetry,
}: {
    title: string;
    subtitle: string;
    loading?: boolean;
    onBack: () => void;
    onRetry?: () => void;
}) {
    return (
        <SafeAreaView style={styles.stateRoot} edges={['top', 'bottom', 'left', 'right']}>
            <View style={styles.stateTop}>
                <Pressable onPress={onBack} style={styles.glassBtn} accessibilityLabel="返回">
                    <Icon name="back" size={20} color="#FFFFFF" />
                </Pressable>
                <T size={14} weight="700" color="#FFFFFF" numberOfLines={1} style={{ flex: 1, marginLeft: 10 }}>
                    {title}
                </T>
            </View>
            <View style={styles.stateCenter}>
                {loading ? <ActivityIndicator color="#FFFFFF" /> : (
                    <View style={styles.stateIcon}>
                        <Icon name="tv" size={26} color="rgba(255,255,255,0.72)" />
                    </View>
                )}
                <T size={14} weight="700" color="#FFFFFF" style={{ marginTop: 12 }}>
                    {loading ? '正在准备播放…' : '这里播不了'}
                </T>
                {!loading ? (
                    <T size={12} color="rgba(255,255,255,0.62)" style={{ marginTop: 6, textAlign: 'center', lineHeight: 18 }}>
                        {subtitle}
                    </T>
                ) : null}
                {!loading ? (
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
                        {onRetry ? (
                            <Pressable onPress={onRetry} style={[styles.stateBtn, { backgroundColor: '#FFFFFF' }]}>
                                <T size={13} weight="800" color="#111111">重试</T>
                            </Pressable>
                        ) : null}
                        <Pressable onPress={onBack} style={[styles.stateBtn, { backgroundColor: 'rgba(255,255,255,0.14)' }]}>
                            <T size={13} weight="700" color="#FFFFFF">返回</T>
                        </Pressable>
                    </View>
                ) : null}
            </View>
        </SafeAreaView>
    );
}

function PlayerStage({
    detail,
    source,
    epIndex,
    info,
    isLandscape,
    canNext,
    onNextEpisode,
    onOpenEpSheet,
    onCycleQuality,
    epSheetOpen,
    onEnterLandscape,
    onExitLandscape,
    onNotice,
}: {
    detail: DramaDetail;
    source: DramaSource;
    epIndex: number;
    info: PlayInfo;
    isLandscape: boolean;
    canNext: boolean;
    onNextEpisode: () => void;
    onOpenEpSheet: () => void;
    onCycleQuality: (pos: number) => void;
    epSheetOpen: boolean;
    onEnterLandscape: () => void;
    onExitLandscape: () => void;
    onNotice: (msg: string) => void;
}) {
    const insets = useSafeAreaInsets();
    const ep = detail.episodes[epIndex];
    const { width: winWidth, height: winHeight } = useWindowDimensions();
    const pb = useDramaPlayback();
    const { vp, playing, ended, firstFrame, playedOnce, current, duration, status, speed } = pb;
    const speedRef = useRef(speed);
    speedRef.current = speed;

    const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
    const [controlsVisible, setControlsVisible] = useState(true);
    const [controlsTick, setControlsTick] = useState(0);
    const [boosting, setBoosting] = useState(false);
    const boostingRef = useRef(false);
    const [hud, setHud] = useState<{
        kind: 'bright' | 'vol' | 'speed' | 'fit' | 'play' | 'pause';
        value?: number;
        label?: string;
    } | null>(null);
    const [seekHud, setSeekHud] = useState<{ ratio: number; delta: number } | null>(null);
    const hudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [fitMode, setFitMode] = useState<DramaFitMode>(() => loadDramaFitMode());
    const brightRef = useRef(1);
    const swipeRef = useRef<{
        active: boolean;
        mode: 'none' | 'seek' | 'bright' | 'vol';
        startX: number;
        startRatio: number;
        startVal: number;
        targetRatio: number | null;
    }>({ active: false, mode: 'none', startX: 0, startRatio: 0, startVal: 0, targetRatio: null });

    // 投屏：只投当前剧集的 http(s) 直链，电视和手机在同一局域网内由电视自行拉流
    const [castOpen, setCastOpen] = useState(false);
    const [castDevices, setCastDevices] = useState<VideoCastDevice[]>([]);
    const [castSearching, setCastSearching] = useState(false);
    const [castState, setCastState] = useState<VideoCastState | null>(null);
    const [castBusy, setCastBusy] = useState(false);

    const showHud = (next: NonNullable<typeof hud>) => {
        setHud(next);
        if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
        hudTimerRef.current = setTimeout(() => setHud(null), 900);
    };

    const cycleFitMode = () => {
        const next = DRAMA_FIT_MODES[(DRAMA_FIT_MODES.indexOf(fitMode) + 1) % DRAMA_FIT_MODES.length] ?? 'contain';
        setFitMode(next);
        setSetting(DRAMA_FIT_SETTING_KEY, next);
        setControlsTick(t => t + 1);
        showHud({ kind: 'fit', label: DRAMA_FIT_LABEL[next] });
    };

    useEffect(() => {
        let alive = true;
        Orientation?.getBrightness?.()
            ?.then(v => {
                if (alive && Number.isFinite(v)) brightRef.current = Math.min(1, Math.max(0.01, v));
            })
            .catch(() => {});
        return () => {
            alive = false;
            if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
            try {
                Orientation?.setBrightness?.(-1);
            } catch {
                // ignore
            }
            if (boostingRef.current) {
                boostingRef.current = false;
                try {
                    vp.playbackRate = speedRef.current;
                } catch {
                    // ignore
                }
            }
            nativeVideoCast.stopDiscovery();
            nativeVideoCast.stop().catch(() => {});
        };
         
    }, []);

    useEffect(() => {
        if (ended) {
            setControlsVisible(true);
            setControlsTick(t => t + 1);
        }
    }, [ended]);

    // 弹幕（只有 B 站且拿到 cid 才有；CMS 源不请求、不展示）
    const danmakuSupported = detail.isBili && !!ep?.cid;
    const [danmaku, setDanmaku] = useState<DanmakuItem[]>([]);
    const [danmakuLoading, setDanmakuLoading] = useState(false);
    const [danmakuOn, setDanmakuOn] = useState(true);

    useEffect(() => {
        if (!danmakuSupported || !ep?.cid) {
            setDanmaku([]);
            setDanmakuLoading(false);
            return;
        }
        let alive = true;
        setDanmaku([]);
        setDanmakuLoading(true);
        fetchDanmaku(ep.cid)
            .then(list => {
                if (alive) setDanmaku(list);
            })
            .catch(() => {
                if (alive) setDanmaku([]);
            })
            .finally(() => {
                if (alive) setDanmakuLoading(false);
            });
        return () => {
            alive = false;
        };
    }, [danmakuSupported, ep?.cid]);

    const showNoticeRef = useRef(onNotice);
    showNoticeRef.current = onNotice;

    // 投屏设备 / 状态订阅；离开全屏时停止搜索并停止电视端播放
    useEffect(() => {
        const offDevices = nativeVideoCast.onDevices((devices, searching) => {
            setCastDevices(devices);
            setCastSearching(searching);
        });
        const offState = nativeVideoCast.onState(state => {
            setCastState(state);
        });
        nativeVideoCast
            .getState()
            .then(state => setCastState(state))
            .catch(() => {});
        return () => {
            offDevices();
            offState();
            nativeVideoCast.stopDiscovery();
            nativeVideoCast.stop().catch(() => {});
        };
    }, []);

    // 切换剧集（手动选集 / 自动连播 / 切源）后停止旧剧集的投屏
    useEffect(() => {
        if (castState?.phase === 'casting' && castState.url && castState.url !== info.url) {
            nativeVideoCast.stop().catch(() => {});
            setCastState(null);
            showNoticeRef.current('已切换剧集，投屏已停止');
        }
    }, [info.url, castState?.phase, castState?.url]);

    const handleDanmakuToggle = () => {
        if (!danmakuSupported) {
            showNoticeRef.current('暂无弹幕');
            return;
        }
        if (danmakuLoading) return;
        if (danmaku.length === 0) {
            showNoticeRef.current('暂无弹幕');
            return;
        }
        setDanmakuOn(v => !v);
    };
    const danmakuAvailable = danmakuSupported && danmaku.length > 0;
    const danmakuActive = danmakuAvailable && danmakuOn;

    // 弹幕飞行
    const [activeDanmaku, setActiveDanmaku] = useState<
        { id: number; text: string; color: string; lane: number }[]
    >([]);
    const cursorRef = useRef(0);
    const lastTimeRef = useRef(-1);
    const seqRef = useRef(0);
    const laneFreeAtRef = useRef<number[]>([]);

    useEffect(() => {
        cursorRef.current = 0;
        lastTimeRef.current = -1;
        laneFreeAtRef.current = [];
        setActiveDanmaku([]);
    }, [info.url, danmaku]);

    useEffect(() => {
        if (!danmakuOn || danmaku.length === 0) {
            setActiveDanmaku([]);
            return;
        }
        const laneCount = isLandscape ? 6 : 4;
        // 同一轨道两条弹幕至少间隔一段时间再入场，避免热门视频里叠成一团
        const laneGapMs = isLandscape ? 1700 : 2300;
        const tick = () => {
            const t = typeof vp.currentTime === 'number' ? vp.currentTime : 0;
            const isPlaying = (vp as unknown as { playing?: boolean }).playing !== false;
            if (!isPlaying) {
                lastTimeRef.current = t;
                return;
            }
            const prev = lastTimeRef.current;
            if (prev < 0 || t < prev - 1.5) {
                let lo = 0;
                let hi = danmaku.length;
                while (lo < hi) {
                    const mid = (lo + hi) >> 1;
                    if ((danmaku[mid]?.t ?? 0) <= t) lo = mid + 1;
                    else hi = mid;
                }
                cursorRef.current = lo;
                lastTimeRef.current = t;
                laneFreeAtRef.current = [];
                return;
            }
            if (t <= prev) return;
            const due: DanmakuItem[] = [];
            while (cursorRef.current < danmaku.length && (danmaku[cursorRef.current]?.t ?? 0) <= t) {
                const item = danmaku[cursorRef.current]!;
                if (item.t > prev) due.push(item);
                cursorRef.current += 1;
            }
            lastTimeRef.current = t;
            if (due.length === 0) return;
            const now = Date.now();
            const maxLen = isLandscape ? 32 : 22;
            const additions: { id: number; text: string; color: string; lane: number }[] = [];
            const seenText = new Set<string>();
            for (const item of due) {
                if (additions.length >= 2) break;
                const text = item.text.trim().replace(/\s+/g, ' ').slice(0, maxLen);
                if (!text || seenText.has(text)) continue;
                let lane = -1;
                for (let k = 0; k < laneCount; k += 1) {
                    const idx = (seqRef.current + k) % laneCount;
                    if ((laneFreeAtRef.current[idx] ?? 0) <= now) {
                        lane = idx;
                        break;
                    }
                }
                if (lane < 0) continue;
                laneFreeAtRef.current[lane] = now + laneGapMs;
                seqRef.current += 1;
                seenText.add(text);
                additions.push({ id: seqRef.current, text, color: item.color, lane });
            }
            if (additions.length === 0) return;
            const nowIds = additions.map(x => x.id);
            setActiveDanmaku(prevList => [...prevList, ...additions].slice(-12));
            setTimeout(() => {
                setActiveDanmaku(prevList => prevList.filter(x => !nowIds.includes(x.id)));
            }, 7000);
        };
        const timer = setInterval(tick, 200);
        return () => clearInterval(timer);
    }, [danmaku, danmakuOn, isLandscape, info.url, vp]);

    // 控制栏自动隐藏：播放中 3.6 秒无操作收起；暂停 / 播完 / 打开倍速、选集、投屏面板或横滑调进度时保持显示
    useEffect(() => {
        if (!controlsVisible || !playing || ended || speedMenuOpen || epSheetOpen || castOpen || seekHud) return;
        const timer = setTimeout(() => setControlsVisible(false), 3600);
        return () => clearTimeout(timer);
    }, [controlsVisible, playing, ended, speedMenuOpen, epSheetOpen, castOpen, seekHud, controlsTick]);

    const bumpControls = () => {
        setControlsVisible(true);
        setControlsTick(t => t + 1);
    };
    const press = (fn: () => void) => () => {
        bumpControls();
        fn();
    };

    const seekToRatio = (r: number) => {
        pb.seekToRatio(r);
        bumpControls();
    };

    const changeSpeed = (rate: number) => {
        pb.changeSpeed(rate);
        setSpeedMenuOpen(false);
        bumpControls();
    };

    const handleSurfaceTap = () => {
        if (!controlsVisible) {
            setControlsVisible(true);
            setControlsTick(t => t + 1);
            return;
        }
        if (speedMenuOpen) {
            setSpeedMenuOpen(false);
            return;
        }
        setControlsVisible(false);
    };

    // ---- 投屏（只投当前剧集直链） ----
    const castBlockedReason =
        detail.isBili || source.kind === 'bili'
            ? 'B 站剧集为分片流，暂不支持投屏'
            : !/^https?:\/\//i.test(info.url) || /\.mpd(\?|$)/i.test(info.url)
              ? '当前剧集不是可直链的视频源，暂不支持投屏'
              : '';
    const castActive = castState?.phase === 'casting';

    const openCast = () => {
        if (castBlockedReason) {
            showNoticeRef.current(castBlockedReason);
            return;
        }
        bumpControls();
        setSpeedMenuOpen(false);
        setCastOpen(true);
        setCastDevices([]);
        setCastSearching(true);
        nativeVideoCast.startDiscovery();
    };

    const closeCast = () => {
        setCastOpen(false);
        nativeVideoCast.stopDiscovery();
    };

    const refreshCast = () => {
        nativeVideoCast.stopDiscovery();
        setCastDevices([]);
        setCastSearching(true);
        nativeVideoCast.startDiscovery();
    };

    const pickCastDevice = async (device: VideoCastDevice) => {
        if (castBusy) return;
        setCastBusy(true);
        try {
            await nativeVideoCast.castVideo(
                device.udn,
                info.url,
                `${detail.title} · ${epTitle(detail, epIndex)}`,
                Math.round(ep?.durationSec || 0),
            );
            pb.persistNow(pb.current);
            try {
                vp.pause();
            } catch {
                // ignore
            }
            setCastOpen(false);
            nativeVideoCast.stopDiscovery();
            showNoticeRef.current(`已投屏到「${device.name}」`);
        } catch (e) {
            const code = (e as { code?: string } | null)?.code;
            const msg =
                code === 'LAN_LOST'
                    ? '请先连接 Wi-Fi，并确认电视和手机在同一局域网'
                    : e instanceof Error && e.message
                      ? e.message.replace(/^.*?:\s*/, '') || '投屏失败，请重试'
                      : '投屏失败，请重试';
            showNoticeRef.current(msg);
        } finally {
            setCastBusy(false);
        }
    };

    const stopCast = () => {
        nativeVideoCast.stop().catch(() => {});
        setCastState(null);
        showNoticeRef.current('已停止投屏');
        try {
            vp.play();
        } catch {
            // ignore
        }
    };

    const surfaceRef = useRef({
        tap: () => {},
        doubleTap: () => {},
        boostStart: () => {},
        boostEnd: () => {},
        panBegin: (_x: number) => {},
        panMove: (_dx: number, _dy: number) => {},
        panEnd: () => {},
    });
    surfaceRef.current = {
        tap: handleSurfaceTap,
        doubleTap: () => {
            const willPlay = !pb.playing;
            pb.togglePlay();
            showHud({ kind: willPlay ? 'play' : 'pause' });
        },
        boostStart: () => {
            if (boostingRef.current) return;
            if (!vp.playing) return;
            boostingRef.current = true;
            setBoosting(true);
            try {
                vp.preservesPitch = true;
            } catch {
                // 不支持音高校正时仍继续设置倍速
            }
            try {
                vp.playbackRate = 3;
            } catch {
                // ignore
            }
            showHud({ kind: 'speed' });
        },
        boostEnd: () => {
            if (!boostingRef.current) return;
            boostingRef.current = false;
            setBoosting(false);
            try {
                vp.playbackRate = speedRef.current;
            } catch {
                // ignore
            }
            if (hudTimerRef.current) clearTimeout(hudTimerRef.current);
            hudTimerRef.current = setTimeout(() => setHud(null), 400);
        },
        panBegin: (x: number) => {
            const d = duration || ep?.durationSec || 0;
            swipeRef.current = {
                active: false,
                mode: 'none',
                startX: x,
                startRatio: d > 0 ? clampRatio(current / d) : 0,
                startVal: 0,
                targetRatio: null,
            };
        },
        panMove: (dx: number, dy: number) => {
            const g = swipeRef.current;
            const d = duration || ep?.durationSec || 0;
            if (!g.active) {
                if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
                // 横向优先识别为调进度；其余按左右半屏区分亮度 / 音量
                if (Math.abs(dx) > Math.abs(dy) * 1.12) {
                    if (d <= 0) return;
                    g.active = true;
                    g.mode = 'seek';
                    g.startRatio = clampRatio(current / d);
                    g.targetRatio = g.startRatio;
                } else {
                    const side: 'bright' | 'vol' = g.startX < winWidth / 2 ? 'bright' : 'vol';
                    g.active = true;
                    g.mode = side;
                    g.startVal =
                        side === 'bright'
                            ? brightRef.current
                            : Math.min(1, Math.max(0, Number(vp.volume) || 0));
                    setControlsVisible(false);
                    showHud({ kind: side, value: g.startVal });
                }
            }
            if (g.mode === 'seek') {
                const span = Math.max(240, winWidth * 0.72);
                const r = clampRatio(g.startRatio + dx / span);
                g.targetRatio = r;
                setSeekHud({ ratio: r, delta: Math.round((r - g.startRatio) * d) });
                return;
            }
            if (g.mode === 'bright' || g.mode === 'vol') {
                const val = Math.min(1, Math.max(0, g.startVal - dy / (winHeight * 0.68)));
                if (g.mode === 'bright') {
                    brightRef.current = val;
                    try {
                        Orientation?.setBrightness?.(val);
                    } catch {
                        // ignore
                    }
                } else {
                    try {
                        vp.volume = val;
                    } catch {
                        // ignore
                    }
                }
                showHud({ kind: g.mode, value: val });
            }
        },
        panEnd: () => {
            const g = swipeRef.current;
            if (g.active && g.mode === 'seek' && g.targetRatio != null) {
                pb.seekToRatio(g.targetRatio);
            }
            g.active = false;
            g.mode = 'none';
            g.targetRatio = null;
            setSeekHud(null);
        },
    };

    const surfaceGesture = useMemo(
        () =>
            Gesture.Race(
                Gesture.Pan()
                    .minDistance(12)
                    .runOnJS(true)
                    .onBegin((e: any) => surfaceRef.current.panBegin(e.x))
                    .onUpdate((e: any) =>
                        surfaceRef.current.panMove(e.translationX, e.translationY),
                    )
                    .onFinalize(() => surfaceRef.current.panEnd()),
                Gesture.LongPress()
                    .minDuration(450)
                    .maxDistance(12)
                    .runOnJS(true)
                    .onStart(() => surfaceRef.current.boostStart())
                    .onFinalize(() => surfaceRef.current.boostEnd()),
                Gesture.Exclusive(
                    Gesture.Tap()
                        .numberOfTaps(2)
                        .maxDuration(260)
                        .maxDelay(220)
                        .runOnJS(true)
                        .onEnd((_e: any, success: boolean) => {
                            if (success) surfaceRef.current.doubleTap();
                        }),
                    Gesture.Tap()
                        .maxDuration(260)
                        .runOnJS(true)
                        .onEnd((_e: any, success: boolean) => {
                            if (success) surfaceRef.current.tap();
                        }),
                ),
            ),
        [],
    );

    const centerIcon = ended ? 'refresh' : playing ? 'pause' : 'play';
    const ready = status === 'readyToPlay';
    const statusError = status === 'error';
    const showCenter = controlsVisible && ready && firstFrame && playedOnce && (!playing || ended);

    const speedPanel = speedMenuOpen ? (
        <View style={[styles.speedPanel, { right: isLandscape ? insets.right + 16 : 10 }]}>
            {SPEEDS.map(rate => {
                const active = Math.abs(rate - speed) < 0.001;
                return (
                    <Pressable
                        key={rate}
                        onPress={() => changeSpeed(rate)}
                        style={[styles.speedChip, active && { backgroundColor: '#FFFFFF' }]}
                    >
                        <T size={11.5} weight="800" color={active ? '#111318' : '#FFFFFF'}>
                            {rate}x
                        </T>
                    </Pressable>
                );
            })}
        </View>
    ) : null;

    const seekBar = (
        <SeekBar
            current={current}
            duration={duration || ep?.durationSec || 0}
            onSeek={seekToRatio}
        />
    );

    const timeRow = (
        <View style={styles.timeRow}>
            <T size={10.5} color="rgba(255,255,255,0.88)" style={{ fontVariant: ['tabular-nums'] }}>
                {fmtTime(current)}
            </T>
            <T size={10.5} color="rgba(255,255,255,0.62)" style={{ fontVariant: ['tabular-nums'] }}>
                {fmtTime(duration || ep?.durationSec || 0)}
            </T>
        </View>
    );

    const danmakuButton = (
        <Pressable
            onPress={press(handleDanmakuToggle)}
            style={[styles.ctlBtn, { opacity: danmakuActive ? 1 : 0.72 }]}
            accessibilityLabel="弹幕"
        >
            {danmakuLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
                <View style={styles.danmakuGlyph}>
                    <T size={13} weight="900" color="#FFFFFF" style={{ lineHeight: 16 }}>弹</T>
                    {!danmakuActive ? <View style={styles.danmakuSlash} /> : null}
                </View>
            )}
        </Pressable>
    );

    const controlRow = (
        <View style={styles.ctlRow}>
            <Pressable onPress={press(() => pb.togglePlay())} style={styles.ctlBtn} accessibilityLabel={playing ? '暂停' : '播放'}>
                <Icon name={centerIcon} size={20} color="#FFFFFF" strokeWidth={2.2} />
            </Pressable>
            <Pressable
                onPress={press(onNextEpisode)}
                style={[styles.ctlBtn, !canNext && { opacity: 0.45 }]}
                accessibilityLabel="下一集"
            >
                <Icon name="nexttrack" size={19} color="#FFFFFF" strokeWidth={2} />
            </Pressable>
            {danmakuButton}
            <Pressable
                onPress={press(() => {
                    enqueueDramaDownload(detail, source, epIndex)
                        .then(() => onNotice('已加入下载队列'))
                        .catch(e => onNotice(e instanceof Error ? e.message : '加入下载失败'));
                })}
                style={styles.ctlBtn}
                accessibilityLabel="下载本集"
            >
                <Icon name="download" size={18} color="#FFFFFF" strokeWidth={2} />
            </Pressable>
            <Pressable
                onPress={openCast}
                style={styles.ctlBtn}
                accessibilityLabel="投屏到电视"
            >
                <Icon name="cast" size={19} color={castActive ? '#7CF2C4' : '#FFFFFF'} strokeWidth={2} />
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable onPress={press(() => onCycleQuality(current))} style={styles.ctlTextBtn} accessibilityLabel="清晰度">
                <T size={12} weight="800" color="#FFFFFF">{info.qualityLabel || '清晰度'}</T>
            </Pressable>
            {isLandscape ? (
                <Pressable onPress={press(cycleFitMode)} style={styles.ctlTextBtn} accessibilityLabel="画面尺寸">
                    <T size={12} weight="800" color="#FFFFFF">{`画面·${DRAMA_FIT_LABEL[fitMode]}`}</T>
                </Pressable>
            ) : null}
            <Pressable onPress={press(() => setSpeedMenuOpen(v => !v))} style={styles.ctlTextBtn}>
                <T size={12} weight="800" color="#FFFFFF">{boosting ? '3.0x' : speed === 1 ? '1.0x' : `${speed}x`}</T>
            </Pressable>
            <Pressable onPress={press(onOpenEpSheet)} style={styles.ctlTextBtn}>
                <T size={12} weight="800" color="#FFFFFF">选集</T>
            </Pressable>
            <Pressable
                onPress={press(isLandscape ? onExitLandscape : onEnterLandscape)}
                style={styles.ctlBtn}
                accessibilityLabel={isLandscape ? '退出全屏' : '全屏'}
            >
                <Icon name={isLandscape ? 'shrink' : 'expand'} size={18} color="#FFFFFF" strokeWidth={2.1} />
            </Pressable>
        </View>
    );

    const statusLayer = (!ready || !firstFrame || !playedOnce) && !ended ? (
        <View pointerEvents={statusError ? 'box-none' : 'none'} style={styles.videoCenter}>
            {statusError ? (
                <View style={{ alignItems: 'center', paddingHorizontal: 20 }}>
                    <T size={13} weight="700" color="#FFFFFF">视频加载失败</T>
                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                        <Pressable onPress={() => pb.retry()} style={[styles.stateBtn, { backgroundColor: '#FFFFFF' }]}>
                            <T size={12.5} weight="800" color="#111111">重试</T>
                        </Pressable>
                        <Pressable onPress={onExitLandscape} style={[styles.stateBtn, { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
                            <T size={12.5} weight="700" color="#FFFFFF">返回</T>
                        </Pressable>
                    </View>
                </View>
            ) : (
                <>
                    <ActivityIndicator color="#FFFFFF" />
                    <T size={11.5} color="rgba(255,255,255,0.68)" style={{ marginTop: 8 }}>缓冲中…</T>
                </>
            )}
        </View>
    ) : null;

    const videoBody = (
        <>
            <VideoView
                player={vp}
                style={StyleSheet.absoluteFill}
                nativeControls={false}
                contentFit={fitMode}
                startsPictureInPictureAutomatically={pb.pipEnabled}
                onPictureInPictureStart={() => setControlsVisible(false)}
            />
            {danmakuActive && activeDanmaku.length > 0 ? (
                <DanmakuLayer
                    comments={activeDanmaku}
                    isLandscape={isLandscape}
                    topBase={isLandscape ? Math.max(50, insets.top + 44) : 8}
                />
            ) : null}
            {!statusError ? (
                <GestureDetector gesture={surfaceGesture}>
                    <View collapsable={false} style={StyleSheet.absoluteFill} accessibilityLabel="播放区域" />
                </GestureDetector>
            ) : null}
            {hud ? (
                <View pointerEvents="none" style={styles.hudWrap}>
                    <View style={styles.hudCard}>
                        {hud.kind === 'fit' ? (
                            <T size={14} weight="800" color="#FFFFFF">{`画面 · ${hud.label ?? ''}`}</T>
                        ) : hud.kind === 'speed' ? (
                            <T size={14} weight="800" color="#FFFFFF">3× 倍速中</T>
                        ) : hud.kind === 'play' || hud.kind === 'pause' ? (
                            <Icon name={hud.kind} size={26} color="#FFFFFF" strokeWidth={2.2} />
                        ) : (
                            <>
                                <Icon name={hud.kind === 'bright' ? 'sun' : 'headphones'} size={18} color="#FFFFFF" strokeWidth={2} />
                                <T size={13} weight="800" color="#FFFFFF" style={{ marginLeft: 7, fontVariant: ['tabular-nums'] }}>
                                    {Math.round((hud.value ?? 0) * 100)}%
                                </T>
                            </>
                        )}
                    </View>
                </View>
            ) : null}
            {seekHud ? (
                <View pointerEvents="none" style={styles.hudWrap}>
                    <View style={styles.hudCard}>
                        <View style={{ alignItems: 'center' }}>
                            <T size={18} weight="800" color="#FFFFFF" style={{ fontVariant: ['tabular-nums'] }}>
                                {fmtTime(seekHud.ratio * (duration || ep?.durationSec || 0))}
                            </T>
                            <T
                                size={10.5}
                                weight="700"
                                color="rgba(255,255,255,0.7)"
                                style={{ marginTop: 2, fontVariant: ['tabular-nums'] }}
                            >
                                {`${seekHud.delta >= 0 ? '+' : '-'}${Math.abs(seekHud.delta)}s  /  ${fmtTime(duration || ep?.durationSec || 0)}`}
                            </T>
                        </View>
                    </View>
                </View>
            ) : null}
            {statusLayer}
            {controlsVisible && !statusError ? (
                <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
                    {isLandscape ? (
                        <>
                            <LinearGradient
                                pointerEvents="none"
                                colors={['rgba(0,0,0,0.72)', 'rgba(0,0,0,0)']}
                                style={styles.topShade}
                            />
                            <LinearGradient
                                pointerEvents="none"
                                colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.84)']}
                                style={styles.bottomShade}
                            />
                            <View
                                style={[
                                    styles.landTop,
                                    {
                                        paddingTop: insets.top + 8,
                                        paddingLeft: insets.left + 14,
                                        paddingRight: insets.right + 14,
                                    },
                                ]}
                            >
                                <Pressable onPress={onExitLandscape} style={styles.ctlBtn} accessibilityLabel="退出全屏">
                                    <Icon name="back" size={21} color="#FFFFFF" strokeWidth={2.2} />
                                </Pressable>
                                <View style={{ flex: 1, marginLeft: 4 }}>
                                    <T size={14} weight="800" color="#FFFFFF" numberOfLines={1}>
                                        {detail.title}
                                    </T>
                                    <T size={11} color="rgba(255,255,255,0.68)" numberOfLines={1} style={{ marginTop: 2 }}>
                                        {epTitle(detail, epIndex)} · {source.name}
                                    </T>
                                </View>
                            </View>

                            {showCenter ? (
                                <View pointerEvents="box-none" style={styles.videoCenter}>
                                    <Pressable onPress={press(() => pb.togglePlay())} style={styles.centerPlay} accessibilityLabel={playing ? '暂停' : '播放'}>
                                        <Icon name={centerIcon} size={30} color="#FFFFFF" strokeWidth={2} />
                                    </Pressable>
                                </View>
                            ) : null}

                            <View
                                style={[
                                    styles.landBottom,
                                    {
                                        paddingBottom: Math.max(10, insets.bottom + 8),
                                        paddingLeft: insets.left + 16,
                                        paddingRight: insets.right + 16,
                                    },
                                ]}
                            >
                                {seekBar}
                                {timeRow}
                                {controlRow}
                            </View>
                            {speedPanel}
                        </>
                    ) : (
                        <>
                            <LinearGradient
                                pointerEvents="none"
                                colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0)']}
                                style={styles.topShade}
                            />
                            <LinearGradient
                                pointerEvents="none"
                                colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.82)']}
                                style={styles.bottomShade}
                            />
                            {showCenter ? (
                                <View pointerEvents="box-none" style={styles.videoCenter}>
                                    <Pressable onPress={press(() => pb.togglePlay())} style={styles.centerPlay} accessibilityLabel={playing ? '暂停' : '播放'}>
                                        <Icon name={centerIcon} size={28} color="#FFFFFF" strokeWidth={2} />
                                    </Pressable>
                                </View>
                            ) : null}
                            <View style={styles.portBottom}>
                                {seekBar}
                                {timeRow}
                                {controlRow}
                            </View>
                            {speedPanel}
                        </>
                    )}
                </View>
            ) : null}
            {castActive ? (
                <View
                    pointerEvents="box-none"
                    style={[
                        styles.castBannerWrap,
                        { top: Math.max(insets.top + 8, 10), right: Math.max(insets.right + 14, 14) },
                    ]}
                >
                    <View style={styles.castBanner}>
                        <Icon name="cast" size={14} color="#7CF2C4" strokeWidth={2.2} />
                        <T size={11.5} weight="700" color="#FFFFFF" numberOfLines={1} style={{ maxWidth: 170 }}>
                            正在投屏 · {castState?.name || '电视'}
                        </T>
                        <Pressable onPress={stopCast} hitSlop={8} style={styles.castStopBtn} accessibilityLabel="停止投屏">
                            <T size={10.5} weight="800" color="#111318">停止</T>
                        </Pressable>
                    </View>
                </View>
            ) : null}
        </>
    );

    return (
        <View style={styles.stageRoot}>
            {videoBody}
            {castOpen ? (
                <CastSheet
                    devices={castDevices}
                    searching={castSearching}
                    state={castState}
                    busy={castBusy}
                    title={detail.title}
                    onPick={pickCastDevice}
                    onClose={closeCast}
                    onRefresh={refreshCast}
                    onStop={stopCast}
                />
            ) : null}
        </View>
    );
}

function SeekBar({
    current,
    duration,
    onSeek,
}: {
    current: number;
    duration: number;
    onSeek: (ratio: number) => void;
}) {
    const [width, setWidth] = useState(0);
    const widthRef = useRef(0);
    const durationRef = useRef(duration);
    durationRef.current = duration;
    const onSeekRef = useRef(onSeek);
    onSeekRef.current = onSeek;
    const [dragRatio, setDragRatio] = useState<number | null>(null);
    const dragRef = useRef<number | null>(null);

    const updateDrag = (r: number | null) => {
        dragRef.current = r;
        setDragRatio(r);
    };
    const ratioFromX = (x: number) => clampRatio(x / Math.max(1, widthRef.current));

    const pan = useMemo(
        () =>
            PanResponder.create({
                onStartShouldSetPanResponder: () => true,
                onMoveShouldSetPanResponder: () => true,
                onPanResponderGrant: evt => {
                    updateDrag(ratioFromX(evt.nativeEvent.locationX));
                },
                onPanResponderMove: evt => {
                    if (widthRef.current > 0) updateDrag(ratioFromX(evt.nativeEvent.locationX));
                },
                onPanResponderRelease: () => {
                    const r = dragRef.current;
                    updateDrag(null);
                    if (r !== null) onSeekRef.current(r);
                },
                onPanResponderTerminate: () => updateDrag(null),
                onPanResponderTerminationRequest: () => false,
            }),
         
        [],
    );

    const safeDuration = duration > 0 ? duration : 0;
    const ratio = dragRatio !== null ? dragRatio : safeDuration > 0 ? clampRatio(current / safeDuration) : 0;
    const pct = `${Math.round(ratio * 1000) / 10}%`;

    return (
        <View
            style={styles.seekTouch}
            onLayout={e => {
                const w = e.nativeEvent.layout.width;
                widthRef.current = w;
                setWidth(w);
            }}
            {...pan.panHandlers}
        >
            <View style={styles.seekTrack} pointerEvents="none">
                <View style={[styles.seekFill, { width: pct }]} />
            </View>
            <View style={[styles.seekThumb, { left: pct }]} pointerEvents="none" />
            {dragRatio !== null && width > 0 ? (
                <View
                    pointerEvents="none"
                    style={[
                        styles.seekBubble,
                        { left: `${Math.min(90, Math.max(10, ratio * 100))}%` },
                    ]}
                >
                    <T size={10} weight="800" color="#111318">{fmtTime(dragRatio * safeDuration)}</T>
                </View>
            ) : null}
        </View>
    );
}

function EpisodeSheet({
    detail,
    epIndex,
    bottomInset,
    onSelect,
    onClose,
}: {
    detail: DramaDetail;
    epIndex: number;
    bottomInset: number;
    onSelect: (i: number) => void;
    onClose: () => void;
}) {
    const { width: winWidth } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const p = usePalette();
    const panelW = Math.min(360, Math.max(200, Math.round(winWidth * 0.34)));
    const gap = 6;
    const pad = 12;
    // 面板自身左右各有 1px 边框，先扣掉再分 3 列，否则个别宽度下第 3 个会换行变成 2 列
    const colW = Math.floor((panelW - pad * 2 - 2 - gap * 2) / 3);
    return (
        <View style={StyleSheet.absoluteFill}>
            <Pressable
                onPress={onClose}
                style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.18)' }]}
            />
            <View
                style={[
                    styles.epSheet,
                    {
                        width: panelW,
                        right: Math.max(12, insets.right + 12),
                        top: Math.max(12, insets.top + 12),
                        bottom: Math.max(12, bottomInset + 12),
                        padding: pad,
                    },
                ]}
            >
                <View style={styles.epSheetHead}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                        <T size={15} weight="800" color="#FFFFFF">选集</T>
                        <T size={10.5} color="rgba(255,255,255,0.5)" numberOfLines={1} style={{ marginTop: 2 }}>
                            共 {detail.episodes.length} 集
                        </T>
                    </View>
                    <Pressable onPress={onClose} style={styles.epSheetClose} accessibilityLabel="关闭选集">
                        <Icon name="close" size={15} color="#FFFFFF" />
                    </Pressable>
                </View>
                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 2 }}>
                    <View style={[styles.epSheetGrid, { gap }]}>
                        {detail.episodes.map((e, i) => {
                            const active = i === epIndex;
                            return (
                                <Pressable
                                    key={`${e.name}-${i}`}
                                    onPress={() => onSelect(i)}
                                    style={[
                                        styles.epSheetChip,
                                        {
                                            width: colW,
                                            backgroundColor: active ? p.accent : 'rgba(255,255,255,0.08)',
                                            borderColor: active ? p.accent : 'rgba(255,255,255,0.12)',
                                        },
                                    ]}
                                >
                                    <T
                                        size={11}
                                        weight={active ? '800' : '600'}
                                        color={active ? p.accentInk : 'rgba(255,255,255,0.84)'}
                                        numberOfLines={1}
                                    >
                                        {e.name || `第 ${i + 1} 集`}
                                    </T>
                                </Pressable>
                            );
                        })}
                    </View>
                </ScrollView>
            </View>
        </View>
    );
}

function CastSheet({
    devices,
    searching,
    state,
    busy,
    title,
    onPick,
    onClose,
    onRefresh,
    onStop,
}: {
    devices: VideoCastDevice[];
    searching: boolean;
    state: VideoCastState | null;
    busy: boolean;
    title: string;
    onPick: (d: VideoCastDevice) => void;
    onClose: () => void;
    onRefresh: () => void;
    onStop: () => void;
}) {
    const { width: winWidth } = useWindowDimensions();
    const p = usePalette();
    const cardW = Math.min(430, Math.max(280, Math.round(winWidth * 0.56)));
    const casting = state?.phase === 'casting';
    return (
        <View style={styles.castMask}>
            <Pressable onPress={onClose} style={StyleSheet.absoluteFill} />
            <View style={[styles.castCard, { width: cardW }]}>
                <View style={styles.castHead}>
                    <View style={styles.castHeadIcon}>
                        <Icon name="cast" size={18} color="#7CF2C4" strokeWidth={2} />
                    </View>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                        <T size={15} weight="800" color="#FFFFFF">投屏到电视</T>
                        <T size={10.5} color="rgba(255,255,255,0.55)" numberOfLines={1} style={{ marginTop: 2 }}>
                            {title}
                        </T>
                    </View>
                    <Pressable onPress={onClose} style={styles.castClose} accessibilityLabel="关闭投屏面板">
                        <Icon name="close" size={16} color="#FFFFFF" />
                    </Pressable>
                </View>

                {casting ? (
                    <View style={styles.castNow}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                            <T size={11} color="rgba(255,255,255,0.55)">正在投屏到</T>
                            <T size={14} weight="800" color="#FFFFFF" numberOfLines={1} style={{ marginTop: 2 }}>
                                {state?.name || '电视'}
                            </T>
                        </View>
                        <Pressable
                            onPress={onStop}
                            style={[styles.castActionBtn, { backgroundColor: p.accent }]}
                            accessibilityLabel="停止投屏"
                        >
                            <T size={11.5} weight="800" color={p.accentInk}>停止投屏</T>
                        </Pressable>
                    </View>
                ) : (
                    <>
                        <View style={styles.castListHead}>
                            <T size={11.5} weight={700} color="rgba(255,255,255,0.7)" style={{ flex: 1 }}>
                                同一 Wi-Fi 下的电视
                            </T>
                            <Pressable onPress={onRefresh} hitSlop={8} style={styles.castRefresh}>
                                <Icon name="refresh" size={12} color="#7CF2C4" strokeWidth={2} />
                                <T size={11} weight={700} color="#7CF2C4">重新搜索</T>
                            </Pressable>
                        </View>
                        <ScrollView style={{ maxHeight: 240 }} showsVerticalScrollIndicator={false}>
                            {devices.length === 0 ? (
                                <View style={styles.castEmpty}>
                                    {searching ? (
                                        <ActivityIndicator color="#7CF2C4" />
                                    ) : (
                                        <Icon name="tv" size={26} color="rgba(255,255,255,0.35)" />
                                    )}
                                    <T size={12} color="rgba(255,255,255,0.62)" style={{ marginTop: 10, textAlign: 'center', lineHeight: 18 }}>
                                        {searching
                                            ? '正在搜索同一局域网内的电视…'
                                            : '没有找到可投屏的电视\n确认电视已开机，并与手机连接同一 Wi-Fi'}
                                    </T>
                                </View>
                            ) : (
                                devices.map(d => (
                                    <View key={d.udn} style={styles.castDeviceRow}>
                                        <View style={styles.castDeviceIcon}>
                                            <Icon name="tv" size={18} color="#FFFFFF" strokeWidth={1.9} />
                                        </View>
                                        <View style={{ flex: 1, marginLeft: 10, marginRight: 8, minWidth: 0 }}>
                                            <T size={13} weight={700} color="#FFFFFF" numberOfLines={1}>
                                                {d.name || d.model || '电视'}
                                            </T>
                                            <T size={10.5} color="rgba(255,255,255,0.48)" numberOfLines={1} style={{ marginTop: 2 }}>
                                                {[d.manufacturer, d.model].filter(Boolean).join(' · ') || 'DLNA 电视'}
                                            </T>
                                        </View>
                                        <Pressable
                                            disabled={busy}
                                            onPress={() => onPick(d)}
                                            style={[styles.castPickBtn, busy && { opacity: 0.5 }]}
                                            accessibilityLabel={`投屏到 ${d.name}`}
                                        >
                                            {busy ? (
                                                <ActivityIndicator size="small" color="#111318" />
                                            ) : (
                                                <T size={11.5} weight="800" color="#111318">投屏</T>
                                            )}
                                        </Pressable>
                                    </View>
                                ))
                            )}
                        </ScrollView>
                        {searching && devices.length > 0 ? (
                            <View style={styles.castSearchingMore}>
                                <ActivityIndicator size="small" color="rgba(255,255,255,0.5)" />
                                <T size={10.5} color="rgba(255,255,255,0.45)">继续搜索更多设备…</T>
                            </View>
                        ) : null}
                        <T size={10} color="rgba(255,255,255,0.4)" style={{ marginTop: 12, lineHeight: 15 }}>
                            仅投当前播放的剧集，由电视自行拉流；电视需支持对应视频格式（如 m3u8 / mp4），B 站与本地视频暂不支持投屏。
                        </T>
                    </>
                )}
            </View>
        </View>
    );
}

function readableDanmakuColor(color: string): string {
    const hex = String(color || '').replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return '#FFFFFF';
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    // 深色弹幕压到暗色视频里看不清，统一提亮成白色
    return r * 0.299 + g * 0.587 + b * 0.114 < 105 ? '#FFFFFF' : `#${hex}`;
}

function FlyComment({
    text,
    color,
    lane,
    width,
    topBase,
}: {
    text: string;
    color: string;
    lane: number;
    width: number;
    topBase: number;
}) {
    const anim = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        Animated.timing(anim, {
            toValue: 1,
            duration: 6800,
            easing: Easing.linear,
            useNativeDriver: true,
        }).start();
    }, [anim]);
    const translateX = anim.interpolate({ inputRange: [0, 1], outputRange: [width, -width] });
    return (
        <Animated.Text
            numberOfLines={1}
            style={{
                position: 'absolute',
                left: 0,
                top: topBase + lane * 22,
                color: readableDanmakuColor(color),
                fontSize: 13,
                fontWeight: '700',
                textShadowColor: 'rgba(0,0,0,0.92)',
                textShadowOffset: { width: 0, height: 1 },
                textShadowRadius: 2.5,
                transform: [{ translateX }],
            }}
        >
            {text}
        </Animated.Text>
    );
}

function DanmakuLayer({
    comments,
    isLandscape,
    topBase,
}: {
    comments: { id: number; text: string; color: string; lane: number }[];
    isLandscape: boolean;
    topBase: number;
}) {
    const { width } = useWindowDimensions();
    return (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
            {comments.map(c => (
                <FlyComment
                    key={c.id}
                    text={c.text}
                    color={c.color}
                    lane={c.lane}
                    width={width}
                    topBase={isLandscape ? topBase : 8}
                />
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: '#050608', zIndex: 960, elevation: 60,
    },
    stageRoot: { flex: 1, backgroundColor: '#050608' },

    stateRoot: { flex: 1, backgroundColor: '#050608' },
    stateTop: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8 },
    glassBtn: {
        width: 38, height: 38, borderRadius: 19,
        backgroundColor: 'rgba(255,255,255,0.1)',
        alignItems: 'center', justifyContent: 'center',
    },
    stateCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 26 },
    stateIcon: {
        width: 58, height: 58, borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.1)',
        alignItems: 'center', justifyContent: 'center',
    },
    stateBtn: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 },

    portraitHead: {
        flexDirection: 'row', alignItems: 'center',
        paddingHorizontal: 14, paddingTop: 6, paddingBottom: 8,
    },
    portraitBack: {
        width: 36, height: 36, borderRadius: 18,
        alignItems: 'center', justifyContent: 'center',
    },
    portraitVideo: { aspectRatio: 16 / 9, backgroundColor: '#000000' },
    portraitInfo: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 40 },
    portEpHead: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
        marginTop: 20, marginBottom: 10,
    },
    portEpGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    portEpChip: {
        minWidth: '22%', maxWidth: '31.5%',
        borderWidth: 1, borderRadius: 11,
        paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center',
    },

    topShade: { position: 'absolute', left: 0, right: 0, top: 0, height: 110 },
    bottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 170 },
    videoCenter: {
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
        alignItems: 'center', justifyContent: 'center',
    },
    centerPlay: {
        width: 62, height: 62, borderRadius: 31,
        backgroundColor: 'rgba(0,0,0,0.42)',
        borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.55)',
        alignItems: 'center', justifyContent: 'center',
    },

    landTop: { flexDirection: 'row', alignItems: 'center' },
    landBottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    portBottom: { position: 'absolute', left: 0, right: 0, bottom: 4, paddingHorizontal: 8 },

    seekTouch: { height: 30, justifyContent: 'center' },
    seekTrack: {
        height: 3.5, borderRadius: 2,
        backgroundColor: 'rgba(255,255,255,0.28)', overflow: 'hidden',
    },
    seekFill: { height: 3.5, borderRadius: 2, backgroundColor: '#FFFFFF' },
    seekThumb: {
        position: 'absolute', top: 9, width: 12, height: 12, borderRadius: 6,
        marginLeft: -6, backgroundColor: '#FFFFFF',
        shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 3, shadowOffset: { width: 0, height: 1 },
        elevation: 4,
    },
    seekBubble: {
        position: 'absolute', top: -16, marginLeft: -24,
        minWidth: 48, alignItems: 'center',
        paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6,
        backgroundColor: '#FFFFFF',
    },
    timeRow: {
        flexDirection: 'row', justifyContent: 'space-between',
        marginTop: -3, paddingHorizontal: 1, marginBottom: 1,
    },

    ctlRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
    ctlBtn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
    ctlTextBtn: {
        height: 34, minWidth: 42, paddingHorizontal: 6, borderRadius: 10,
        alignItems: 'center', justifyContent: 'center',
    },
    danmakuGlyph: { alignItems: 'center', justifyContent: 'center' },
    danmakuSlash: {
        position: 'absolute', width: 20, height: 1.8,
        backgroundColor: 'rgba(255,255,255,0.75)', transform: [{ rotate: '-38deg' }],
    },
    speedPanel: {
        position: 'absolute', bottom: 58,
        flexDirection: 'row', gap: 6,
        backgroundColor: 'rgba(20,22,28,0.94)',
        borderRadius: 14, padding: 6,
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    },
    speedChip: {
        minWidth: 42, paddingHorizontal: 8, paddingVertical: 7,
        borderRadius: 9, alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.08)',
    },

    // 全屏选集：右侧悬浮圆角面板（宽约屏宽 34%，上限 360dp，3 列按钮）
    epSheet: {
        position: 'absolute',
        borderRadius: 22,
        backgroundColor: 'rgba(17,19,26,0.92)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.14)',
    },
    epSheetHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
    epSheetClose: {
        width: 28, height: 28, borderRadius: 14,
        backgroundColor: 'rgba(255,255,255,0.1)',
        alignItems: 'center', justifyContent: 'center',
    },
    epSheetGrid: { flexDirection: 'row', flexWrap: 'wrap' },
    epSheetChip: {
        height: 36,
        borderWidth: 1, borderRadius: 10,
        paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center',
    },

    castMask: {
        position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: 'rgba(0,0,0,0.52)',
        alignItems: 'center', justifyContent: 'center',
        zIndex: 40, elevation: 90, paddingHorizontal: 14,
    },
    castCard: {
        borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
        backgroundColor: 'rgba(15,17,23,0.96)', padding: 16,
    },
    castHead: { flexDirection: 'row', alignItems: 'center' },
    castHeadIcon: {
        width: 36, height: 36, borderRadius: 12,
        backgroundColor: 'rgba(124,242,196,0.14)',
        alignItems: 'center', justifyContent: 'center',
    },
    castClose: {
        width: 30, height: 30, borderRadius: 15,
        backgroundColor: 'rgba(255,255,255,0.1)',
        alignItems: 'center', justifyContent: 'center',
    },
    castNow: {
        flexDirection: 'row', alignItems: 'center', marginTop: 14,
        padding: 12, borderRadius: 16,
        backgroundColor: 'rgba(255,255,255,0.06)',
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    },
    castActionBtn: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
    castListHead: { flexDirection: 'row', alignItems: 'center', marginTop: 14, marginBottom: 8 },
    castRefresh: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingLeft: 8 },
    castEmpty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 26, paddingHorizontal: 12 },
    castDeviceRow: {
        flexDirection: 'row', alignItems: 'center',
        paddingVertical: 9, paddingHorizontal: 10, borderRadius: 14,
        backgroundColor: 'rgba(255,255,255,0.05)',
        marginBottom: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    },
    castDeviceIcon: {
        width: 34, height: 34, borderRadius: 12,
        backgroundColor: 'rgba(255,255,255,0.1)',
        alignItems: 'center', justifyContent: 'center',
    },
    castPickBtn: {
        borderRadius: 999, backgroundColor: '#FFFFFF',
        paddingHorizontal: 14, paddingVertical: 7, minWidth: 52,
        alignItems: 'center', justifyContent: 'center',
    },
    castSearchingMore: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 },
    castBannerWrap: { position: 'absolute', zIndex: 25, elevation: 85 },
    castBanner: {
        flexDirection: 'row', alignItems: 'center', gap: 7,
        borderRadius: 999, paddingLeft: 12, paddingRight: 6, paddingVertical: 6,
        backgroundColor: 'rgba(10,12,18,0.82)',
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
    },
    castStopBtn: { borderRadius: 999, backgroundColor: '#FFFFFF', paddingHorizontal: 10, paddingVertical: 4 },

    noticeWrap: {
        position: 'absolute', left: 0, right: 0, bottom: '22%',
        alignItems: 'center', zIndex: 30, elevation: 80,
    },
    notice: {
        backgroundColor: 'rgba(18,20,26,0.92)',
        borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9,
        borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
    },
    hudWrap: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: '42%',
        alignItems: 'center',
        zIndex: 18,
    },
    hudCard: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(12,14,20,0.82)',
        borderRadius: 16,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.12)',
    },
});