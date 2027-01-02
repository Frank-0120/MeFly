import { LinearGradient } from 'expo-linear-gradient';
import { VideoView } from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Image,
    PanResponder,
    Pressable,
    StyleSheet,
    useWindowDimensions,
    View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { useDramaPlayback } from './DramaPlayback';
import { Icon } from './icons';
import { T } from './ui';

import type { DramaDetail } from './drama';
import type { DramaSource } from './dramaSources';

function posterSource(
    uri?: string,
): { uri: string; headers?: Record<string, string> } | undefined {
    const u = String(uri ?? '').trim();
    if (!u) return undefined;
    if (/bilibili|hdslb/i.test(u)) {
        return {
            uri: u,
            headers: {
                Referer: 'https://www.bilibili.com/',
                'User-Agent':
                    'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
            },
        };
    }
    return { uri: u };
}

/** 起播等待时用模糊封面填满画面，避免播放器首帧前只有纯黑背景 */
function PlayerBackdrop({ cover }: { cover?: string }) {
    const src = posterSource(cover);
    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {src ? (
                <Image
                    source={src}
                    resizeMode="cover"
                    blurRadius={12}
                    style={StyleSheet.absoluteFill}
                />
            ) : null}
            <View
                style={[
                    StyleSheet.absoluteFill,
                    { backgroundColor: src ? 'rgba(7,9,13,0.62)' : '#07090D' },
                ]}
            />
        </View>
    );
}

function fmtTime(sec: number): string {
    const s = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
    return h > 0
        ? `${h}:${mm}:${String(r).padStart(2, '0')}`
        : `${mm}:${String(r).padStart(2, '0')}`;
}

function clamp01(v: number): number {
    return Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
}

/** 内嵌播放器底部可拖动进度条：拖动中只在本地预览、松手才真正 seek，避免频繁写 currentTime 卡顿 */
function InlineSeekBar({
    ratio,
    onSeek,
    onPreview,
}: {
    ratio: number;
    onSeek: (ratio: number) => void;
    onPreview: (ratio: number | null) => void;
}) {
    const widthRef = useRef(0);
    const xRef = useRef(0);
    const barRef = useRef<any>(null);
    const [dragRatio, setDragRatio] = useState<number | null>(null);
    const shown = dragRatio ?? clamp01(ratio);
    const cbRef = useRef({ onSeek, onPreview });
    cbRef.current = { onSeek, onPreview };
    const dragRef = useRef<number | null>(null);

    const responder = useMemo(
        () =>
            PanResponder.create({
                onStartShouldSetPanResponder: () => true,
                onMoveShouldSetPanResponder: () => true,
                onPanResponderTerminationRequest: () => false,
                onPanResponderGrant: evt => {
                    const r = clamp01(
                        (evt.nativeEvent.pageX - xRef.current) /
                            Math.max(1, widthRef.current),
                    );
                    dragRef.current = r;
                    setDragRatio(r);
                    cbRef.current.onPreview(r);
                },
                onPanResponderMove: evt => {
                    const r = clamp01(
                        (evt.nativeEvent.pageX - xRef.current) /
                            Math.max(1, widthRef.current),
                    );
                    dragRef.current = r;
                    setDragRatio(r);
                    cbRef.current.onPreview(r);
                },
                onPanResponderRelease: () => {
                    const r = dragRef.current;
                    dragRef.current = null;
                    setDragRatio(null);
                    cbRef.current.onPreview(null);
                    if (r != null) cbRef.current.onSeek(r);
                },
                onPanResponderTerminate: () => {
                    dragRef.current = null;
                    setDragRatio(null);
                    cbRef.current.onPreview(null);
                },
            }),
        [],
    );

    return (
        <View
            ref={barRef}
            style={styles.seekHit}
            onLayout={e => {
                widthRef.current = e.nativeEvent.layout.width;
                barRef.current?.measureInWindow((x: number) => {
                    xRef.current = x;
                });
            }}
            {...responder.panHandlers}
            accessibilityLabel="拖动调整进度"
        >
            <View style={styles.seekTrack}>
                <View style={[styles.seekFill, { width: `${shown * 100}%` }]} />
            </View>
            <View style={[styles.seekThumb, { left: `${shown * 100}%` }]} />
        </View>
    );
}

/** 追剧详情页内嵌播放器：默认只显示画面；单击显示/隐藏控制层、双击播放/暂停、左右横滑调进度 */
export function DramaInlinePlayer({
    detail,
    source,
    epIndex,
    onFullscreen,
    onSwitchSource,
}: {
    detail: DramaDetail;
    source: DramaSource;
    epIndex: number;
    onFullscreen: (epIndex: number, positionSec: number) => void;
    onNextEpisode?: () => void;
    onSwitchSource?: () => void;
}) {
    const pb = useDramaPlayback();
    const { width: winWidth } = useWindowDimensions();
    const pbRef = useRef(pb);
    pbRef.current = pb;
    const latestRef = useRef({ detail, source, epIndex });
    latestRef.current = { detail, source, epIndex };

    const [controlsVisible, setControlsVisible] = useState(false);
    const [tapIcon, setTapIcon] = useState<'play' | 'pause' | null>(null);
    const [previewRatio, setPreviewRatio] = useState<number | null>(null);
    const [swipeHud, setSwipeHud] = useState<{
        ratio: number;
        delta: number;
    } | null>(null);
    const [boosting, setBoosting] = useState(false);
    const [slowBuffering, setSlowBuffering] = useState(false);
    const boostingRef = useRef(false);
    const boostPrevRef = useRef(1);
    const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const swipeRef = useRef<{ start: number; ratio: number } | null>(null);

    // 详情页挂载 / 切换作品或源时打开会话；离开详情时延迟释放（进入全屏会自动取消释放）
    useEffect(() => {
        const l = latestRef.current;
        pbRef.current.open(l.detail, l.source, l.epIndex);
        return () => {
            pbRef.current.scheduleRelease(l.detail.work.key);
        };
    }, [detail.work.key, source.id]);

    // 详情页选集 / 自动下一集变化时切换到对应集数
    useEffect(() => {
        const cur = pbRef.current.session;
        if (
            cur &&
            cur.detail.work.key === detail.work.key &&
            cur.source.id === source.id &&
            cur.epIndex !== epIndex
        ) {
            pbRef.current.switchEpisode(epIndex);
        }
    }, [
        epIndex,
        detail.work.key,
        source.id,
        pb.session?.epIndex,
        pb.session?.detail.work.key,
        pb.session?.source.id,
    ]);

    useEffect(() => {
        return () => {
            if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
        };
    }, []);

    const session = pb.session;
    const sameSession =
        !!session &&
        session.detail.work.key === detail.work.key &&
        session.source.id === source.id;
    const ready = sameSession && session.epIndex === epIndex;
    const loading = !ready || session!.loading;
    const error = ready ? session!.error : null;
    const info = ready ? session!.info : null;

    const statusError = pb.status === 'error';
    const buffering =
        !statusError && ready && (!pb.firstFrame || pb.status === 'loading');
    const dur = pb.duration || detail.episodes[epIndex]?.durationSec || 0;
    const progress = dur > 0 ? clamp01(pb.current / dur) : 0;
    const shownProgress = previewRatio ?? progress;

    // 连续缓冲超过 3.5 秒才提示换源，避免正常起播瞬间就弹出打扰
    useEffect(() => {
        if (!buffering) {
            setSlowBuffering(false);
            return;
        }
        const timer = setTimeout(() => setSlowBuffering(true), 3500);
        return () => clearTimeout(timer);
    }, [buffering, epIndex, source.id, detail.work.key]);

    // 控制层：播放中 3.2 秒后自动收起；暂停或正在拖动进度、横滑时保持显示
    useEffect(() => {
        if (!controlsVisible || !pb.playing || previewRatio != null || swipeHud)
            return;
        const timer = setTimeout(() => setControlsVisible(false), 3200);
        return () => clearTimeout(timer);
    }, [controlsVisible, pb.playing, previewRatio, swipeHud]);

    const refState = useRef({ progress, dur, winWidth });
    refState.current = { progress, dur, winWidth };

    const gesture = useMemo(() => {
        const pan = Gesture.Pan()
            .activeOffsetX([-16, 16])
            .failOffsetY([-16, 16])
            .runOnJS(true)
            .onBegin(() => {
                swipeRef.current = {
                    start: refState.current.progress,
                    ratio: refState.current.progress,
                };
            })
            .onUpdate((e: any) => {
                const st = swipeRef.current;
                const { dur: d, winWidth: w } = refState.current;
                if (!st || d <= 0) return;
                const span = Math.max(240, w * 0.72);
                st.ratio = clamp01(st.start + e.translationX / span);
                setSwipeHud({
                    ratio: st.ratio,
                    delta: Math.round((st.ratio - st.start) * d),
                });
            })
            .onEnd(() => {
                const st = swipeRef.current;
                if (st && refState.current.dur > 0)
                    pbRef.current.seekToRatio(st.ratio);
            })
            .onFinalize(() => {
                swipeRef.current = null;
                setSwipeHud(null);
            });

        const doubleTap = Gesture.Tap()
            .numberOfTaps(2)
            .maxDuration(260)
            .maxDelay(220)
            .runOnJS(true)
            .onEnd((_e: any, success: boolean) => {
                if (!success) return;
                const pbNow = pbRef.current;
                const willPlay = !pbNow.playing;
                pbNow.togglePlay();
                setTapIcon(willPlay ? 'play' : 'pause');
                if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
                tapTimerRef.current = setTimeout(() => setTapIcon(null), 520);
            });

        const singleTap = Gesture.Tap()
            .numberOfTaps(1)
            .maxDuration(260)
            .runOnJS(true)
            .onEnd((_e: any, success: boolean) => {
                if (success) setControlsVisible(v => !v);
            });

        const longPress = Gesture.LongPress()
            .minDuration(450)
            .maxDistance(12)
            .runOnJS(true)
            .onStart(() => {
                const pbNow = pbRef.current;
                if (!pbNow.playing || boostingRef.current) return;
                boostingRef.current = true;
                boostPrevRef.current = pbNow.speed || 1;
                pbNow.changeSpeed(3);
                setBoosting(true);
            })
            .onFinalize(() => {
                if (!boostingRef.current) return;
                boostingRef.current = false;
                pbRef.current.changeSpeed(boostPrevRef.current);
                setBoosting(false);
            });

        return Gesture.Race(
            pan,
            longPress,
            Gesture.Exclusive(doubleTap, singleTap),
        );
    }, []);

    if (loading) {
        return (
            <View style={styles.root}>
                <PlayerBackdrop cover={detail.cover} />
                <View style={styles.stateBox}>
                    <ActivityIndicator color="#FFFFFF" />
                    <T
                        size={11.5}
                        color="rgba(255,255,255,0.78)"
                        style={{ marginTop: 7 }}
                    >
                        正在准备播放…
                    </T>
                    <T
                        size={10}
                        color="rgba(255,255,255,0.48)"
                        numberOfLines={1}
                        style={{ marginTop: 4, paddingHorizontal: 24 }}
                    >
                        {detail.title} · 第 {epIndex + 1} 集
                    </T>
                </View>
            </View>
        );
    }

    if (error || !info) {
        return (
            <View style={styles.root}>
                <PlayerBackdrop cover={detail.cover} />
                <View style={styles.stateBox}>
                    <View style={styles.errorIcon}>
                        <Icon
                            name="tv"
                            size={20}
                            color="rgba(255,255,255,0.75)"
                        />
                    </View>
                    <T
                        size={12.5}
                        weight="700"
                        color="#FFFFFF"
                        style={{ marginTop: 8 }}
                    >
                        播放失败
                    </T>
                    <T
                        size={10.5}
                        color="rgba(255,255,255,0.6)"
                        numberOfLines={2}
                        style={{
                            marginTop: 4,
                            textAlign: 'center',
                            paddingHorizontal: 18,
                        }}
                    >
                        {error || '暂时没有播放地址'}
                    </T>
                    <View style={styles.stateActions}>
                        <Pressable
                            onPress={() => pb.retry()}
                            style={({ pressed }) => [
                                styles.retryBtn,
                                pressed && { opacity: 0.75 },
                            ]}
                        >
                            <T size={11.5} weight="800" color="#111318">
                                重试
                            </T>
                        </Pressable>
                        {onSwitchSource ? (
                            <Pressable
                                onPress={onSwitchSource}
                                style={({ pressed }) => [
                                    styles.retryBtn,
                                    styles.switchBtn,
                                    pressed && { opacity: 0.75 },
                                ]}
                            >
                                <T size={11.5} weight="800" color="#FFFFFF">
                                    换源
                                </T>
                            </Pressable>
                        ) : null}
                    </View>
                </View>
            </View>
        );
    }

    const goFullscreen = () => {
        pb.persistNow(pb.current);
        setControlsVisible(false);
        onFullscreen(epIndex, Math.max(0, Math.floor(pb.current)));
    };

    const previewTime = (previewRatio ?? progress) * dur;
    const hudRatio = swipeHud?.ratio ?? progress;

    return (
        <View style={styles.root}>
            <View style={styles.stage}>
                <VideoView
                    player={pb.vp}
                    style={StyleSheet.absoluteFill}
                    nativeControls={false}
                    contentFit="cover"
                    startsPictureInPictureAutomatically={pb.pipEnabled}
                />

                {!statusError ? (
                    <GestureDetector gesture={gesture}>
                        <View
                            collapsable={false}
                            style={StyleSheet.absoluteFill}
                            accessibilityLabel="播放区域"
                        />
                    </GestureDetector>
                ) : null}

                {statusError ? (
                    <View style={styles.stateBox}>
                        <View style={styles.errorIcon}>
                            <Icon
                                name="tv"
                                size={20}
                                color="rgba(255,255,255,0.75)"
                            />
                        </View>
                        <T
                            size={12.5}
                            weight="700"
                            color="#FFFFFF"
                            style={{ marginTop: 8 }}
                        >
                            播放失败
                        </T>
                        <T
                            size={10.5}
                            color="rgba(255,255,255,0.6)"
                            style={{ marginTop: 4 }}
                        >
                            视频源暂时无法播放
                        </T>
                        <View style={styles.stateActions}>
                            <Pressable
                                onPress={() => pb.retry()}
                                style={({ pressed }) => [
                                    styles.retryBtn,
                                    pressed && { opacity: 0.75 },
                                ]}
                            >
                                <T size={11.5} weight="800" color="#111318">
                                    重试
                                </T>
                            </Pressable>
                            {onSwitchSource ? (
                                <Pressable
                                    onPress={onSwitchSource}
                                    style={({ pressed }) => [
                                        styles.retryBtn,
                                        styles.switchBtn,
                                        pressed && { opacity: 0.75 },
                                    ]}
                                >
                                    <T size={11.5} weight="800" color="#FFFFFF">
                                        换源
                                    </T>
                                </Pressable>
                            ) : null}
                        </View>
                    </View>
                ) : buffering ? (
                    <View pointerEvents="box-none" style={styles.bufferCover}>
                        <PlayerBackdrop cover={detail.cover} />
                        <View pointerEvents="box-none" style={styles.bufferBox}>
                            <ActivityIndicator color="#FFFFFF" />
                            {slowBuffering && onSwitchSource ? (
                                <Pressable
                                    onPress={onSwitchSource}
                                    style={styles.slowBtn}
                                >
                                    <T size={11} weight="800" color="#FFFFFF">
                                        {pb.firstFrame
                                            ? '卡顿？换个源'
                                            : '加载慢？换个源'}
                                    </T>
                                </Pressable>
                            ) : null}
                        </View>
                    </View>
                ) : null}

                {/* 双击播放/暂停的短暂图标反馈 */}
                {tapIcon && !statusError ? (
                    <View pointerEvents="none" style={styles.tapFeedback}>
                        <View style={styles.tapFeedbackCircle}>
                            <Icon
                                name={tapIcon}
                                size={24}
                                color="#FFFFFF"
                                strokeWidth={2.2}
                            />
                        </View>
                    </View>
                ) : null}

                {/* 长按临时 3 倍速提示 */}
                {boosting && !statusError ? (
                    <View pointerEvents="none" style={styles.boostWrap}>
                        <View style={styles.boostCard}>
                            <T size={12} weight="800" color="#FFFFFF">
                                3× 倍速中
                            </T>
                        </View>
                    </View>
                ) : null}

                {/* 左右横滑调进度：中央胶囊显示目标时间与增减秒数 */}
                {swipeHud && dur > 0 ? (
                    <View pointerEvents="none" style={styles.seekHudWrap}>
                        <View style={styles.seekHudCard}>
                            <T
                                size={17}
                                weight="800"
                                color="#FFFFFF"
                                style={{ fontVariant: ['tabular-nums'] }}
                            >
                                {fmtTime(swipeHud.ratio * dur)}
                            </T>
                            <T
                                size={10.5}
                                weight="700"
                                color="rgba(255,255,255,0.72)"
                                style={{
                                    marginTop: 2,
                                    fontVariant: ['tabular-nums'],
                                }}
                            >
                                {`${swipeHud.delta >= 0 ? '+' : '-'}${Math.abs(
                                    swipeHud.delta,
                                )}s  /  ${fmtTime(dur)}`}
                            </T>
                        </View>
                    </View>
                ) : null}

                {/* 轻量进度提示：控制层收起时保留一条极细的底部进度线 */}
                {!statusError && !controlsVisible ? (
                    <View pointerEvents="none" style={styles.idleTrack}>
                        <View
                            style={[
                                styles.idleFill,
                                { width: `${hudRatio * 100}%` },
                            ]}
                        />
                    </View>
                ) : null}

                {!statusError && controlsVisible ? (
                    <View
                        pointerEvents="box-none"
                        style={StyleSheet.absoluteFill}
                    >
                        <LinearGradient
                            pointerEvents="none"
                            colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.72)']}
                            style={styles.bottomShade}
                        />
                        <View style={styles.controls}>
                            <InlineSeekBar
                                ratio={shownProgress}
                                onPreview={r => setPreviewRatio(r)}
                                onSeek={r => pb.seekToRatio(r)}
                            />
                            <View style={styles.controlRow}>
                                <Pressable
                                    onPress={() => pb.togglePlay()}
                                    hitSlop={10}
                                    style={styles.ctrlPlay}
                                    accessibilityLabel={
                                        pb.playing ? '暂停' : '播放'
                                    }
                                >
                                    <Icon
                                        name={
                                            pb.ended
                                                ? 'refresh'
                                                : pb.playing
                                                ? 'pause'
                                                : 'play'
                                        }
                                        size={19}
                                        color="#FFFFFF"
                                        strokeWidth={2.2}
                                    />
                                </Pressable>
                                <T
                                    size={11}
                                    color="rgba(255,255,255,0.92)"
                                    style={{ fontVariant: ['tabular-nums'] }}
                                >
                                    {fmtTime(
                                        previewRatio != null
                                            ? previewTime
                                            : pb.current,
                                    )}
                                </T>
                                <T
                                    size={11}
                                    color="rgba(255,255,255,0.55)"
                                    style={{ fontVariant: ['tabular-nums'] }}
                                >
                                    / {fmtTime(dur)}
                                </T>
                                <View style={{ flex: 1 }} />
                                <Pressable
                                    onPress={goFullscreen}
                                    hitSlop={10}
                                    style={styles.fullscreenBtn}
                                    accessibilityLabel="全屏播放"
                                >
                                    <Icon
                                        name="expand"
                                        size={16}
                                        color="#FFFFFF"
                                        strokeWidth={2.2}
                                    />
                                </Pressable>
                            </View>
                        </View>
                    </View>
                ) : null}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: '#07090D' },
    stage: { flex: 1 },
    stateBox: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    bufferCover: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        overflow: 'hidden',
    },
    bufferBox: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    errorIcon: {
        width: 40,
        height: 40,
        borderRadius: 14,
        backgroundColor: 'rgba(255,255,255,0.12)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    retryBtn: {
        marginTop: 10,
        borderRadius: 999,
        paddingHorizontal: 18,
        paddingVertical: 7,
        backgroundColor: '#FFFFFF',
    },
    switchBtn: { backgroundColor: 'rgba(255,255,255,0.18)' },
    stateActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    slowBtn: {
        marginTop: 10,
        borderRadius: 999,
        paddingHorizontal: 13,
        paddingVertical: 6,
        backgroundColor: 'rgba(255,255,255,0.18)',
    },
    tapFeedback: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    tapFeedbackCircle: {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: 'rgba(0,0,0,0.46)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    boostWrap: {
        position: 'absolute',
        top: 10,
        left: 0,
        right: 0,
        alignItems: 'center',
    },
    boostCard: {
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 6,
        backgroundColor: 'rgba(8,10,14,0.72)',
    },
    seekHudWrap: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    seekHudCard: {
        borderRadius: 14,
        paddingHorizontal: 16,
        paddingVertical: 9,
        backgroundColor: 'rgba(8,10,14,0.78)',
        alignItems: 'center',
    },
    idleTrack: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: 2,
        backgroundColor: 'rgba(255,255,255,0.18)',
    },
    idleFill: { height: 2, backgroundColor: 'rgba(255,255,255,0.86)' },
    bottomShade: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: 96,
    },
    controls: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingHorizontal: 12,
        paddingBottom: 6,
    },
    seekHit: {
        height: 26,
        justifyContent: 'center',
        marginHorizontal: 2,
    },
    seekTrack: {
        height: 3,
        borderRadius: 2,
        backgroundColor: 'rgba(255,255,255,0.28)',
        overflow: 'hidden',
    },
    seekFill: {
        height: 3,
        borderRadius: 2,
        backgroundColor: '#FFFFFF',
    },
    seekThumb: {
        position: 'absolute',
        width: 11,
        height: 11,
        borderRadius: 6,
        marginLeft: -5.5,
        backgroundColor: '#FFFFFF',
        top: 7.5,
    },
    controlRow: {
        height: 30,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        marginTop: 1,
    },
    ctrlPlay: {
        width: 30,
        height: 30,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: -3,
    },
    fullscreenBtn: {
        width: 30,
        height: 30,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.14)',
    },
});
