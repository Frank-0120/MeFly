import { LinearGradient } from 'expo-linear-gradient';
import { VideoView } from 'expo-video';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { useDramaPlayback } from './DramaPlayback';
import { Icon } from './icons';
import { T } from './ui';

import type { DramaDetail } from './drama';
import type { DramaSource } from './dramaSources';

function fmtTime(sec: number): string {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

/** 追剧详情页内嵌小窗播放器：与全屏共用 DramaPlayback 的同一个播放器实例 */
export function DramaInlinePlayer({
    detail,
    source,
    epIndex,
    onFullscreen,
}: {
    detail: DramaDetail;
    source: DramaSource;
    epIndex: number;
    onFullscreen: (epIndex: number, positionSec: number) => void;
    onNextEpisode?: () => void;
}) {
    const pb = useDramaPlayback();
    const pbRef = useRef(pb);
    pbRef.current = pb;
    const latestRef = useRef({ detail, source, epIndex });
    latestRef.current = { detail, source, epIndex };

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
    }, [epIndex, detail.work.key, source.id, pb.session?.epIndex, pb.session?.detail.work.key, pb.session?.source.id]);

    const session = pb.session;
    const sameSession = !!session && session.detail.work.key === detail.work.key && session.source.id === source.id;
    const ready = sameSession && session.epIndex === epIndex;
    const loading = !ready || session!.loading;
    const error = ready ? session!.error : null;
    const info = ready ? session!.info : null;

    const statusError = pb.status === 'error';
    const buffering = !statusError && ready && (!pb.firstFrame || pb.status === 'loading');
    const dur = pb.duration || detail.episodes[epIndex]?.durationSec || 0;
    const progress = dur > 0 ? Math.min(1, Math.max(0, pb.current / dur)) : 0;

    if (loading) {
        return (
            <View style={styles.root}>
                <View style={styles.stateBox}>
                    <ActivityIndicator color="#FFFFFF" />
                    <T size={11.5} color="rgba(255,255,255,0.72)" style={{ marginTop: 7 }}>
                        正在准备播放…
                    </T>
                </View>
            </View>
        );
    }

    if (error || !info) {
        return (
            <View style={styles.root}>
                <View style={styles.stateBox}>
                    <View style={styles.errorIcon}>
                        <Icon name="tv" size={20} color="rgba(255,255,255,0.75)" />
                    </View>
                    <T size={12.5} weight="700" color="#FFFFFF" style={{ marginTop: 8 }}>
                        播放失败
                    </T>
                    <T
                        size={10.5}
                        color="rgba(255,255,255,0.6)"
                        numberOfLines={2}
                        style={{ marginTop: 4, textAlign: 'center', paddingHorizontal: 18 }}
                    >
                        {error || '暂时没有播放地址'}
                    </T>
                    <Pressable
                        onPress={() => pb.retry()}
                        style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.75 }]}
                    >
                        <T size={11.5} weight="800" color="#111318">重试</T>
                    </Pressable>
                </View>
            </View>
        );
    }

    const goFullscreen = () => {
        pb.persistNow(pb.current);
        onFullscreen(epIndex, Math.max(0, Math.floor(pb.current)));
    };

    return (
        <View style={styles.root}>
            <View style={styles.stage}>
                <VideoView player={pb.vp} style={StyleSheet.absoluteFill} nativeControls={false} contentFit="contain" />

                {!statusError ? (
                    <Pressable
                        onPress={() => pb.togglePlay()}
                        style={StyleSheet.absoluteFill}
                        accessibilityLabel={pb.playing ? '暂停' : '播放'}
                    />
                ) : null}

                {statusError ? (
                    <View style={styles.stateBox}>
                        <View style={styles.errorIcon}>
                            <Icon name="tv" size={20} color="rgba(255,255,255,0.75)" />
                        </View>
                        <T size={12.5} weight="700" color="#FFFFFF" style={{ marginTop: 8 }}>播放失败</T>
                        <T size={10.5} color="rgba(255,255,255,0.6)" style={{ marginTop: 4 }}>视频源暂时无法播放</T>
                        <Pressable
                            onPress={() => pb.retry()}
                            style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.75 }]}
                        >
                            <T size={11.5} weight="800" color="#111318">重试</T>
                        </Pressable>
                    </View>
                ) : buffering ? (
                    <View pointerEvents="none" style={styles.bufferBox}>
                        <ActivityIndicator color="#FFFFFF" />
                    </View>
                ) : null}

                {!statusError ? (
                    <>
                        <LinearGradient
                            pointerEvents="none"
                            colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.62)']}
                            style={styles.bottomShade}
                        />
                        <View pointerEvents="none" style={[styles.progressTrack, { width: `${progress * 100}%` }]} />
                        <View style={styles.bottomBar}>
                            <Pressable
                                onPress={() => pb.togglePlay()}
                                hitSlop={8}
                                style={styles.smallBtn}
                                accessibilityLabel={pb.playing ? '暂停' : '播放'}
                            >
                                <Icon
                                    name={pb.ended ? 'refresh' : pb.playing ? 'pause' : 'play'}
                                    size={15}
                                    color="#FFFFFF"
                                    strokeWidth={2.2}
                                />
                            </Pressable>
                            <T size={10} color="rgba(255,255,255,0.85)" style={{ fontVariant: ['tabular-nums'] }}>
                                {fmtTime(pb.current)}
                            </T>
                            <T size={10} color="rgba(255,255,255,0.5)" style={{ fontVariant: ['tabular-nums'] }}>
                                / {fmtTime(dur)}
                            </T>
                            <View style={{ flex: 1 }} />
                            <Pressable
                                onPress={goFullscreen}
                                hitSlop={8}
                                style={styles.fullscreenBtn}
                                accessibilityLabel="全屏播放"
                            >
                                <Icon name="expand" size={16} color="#FFFFFF" strokeWidth={2.2} />
                            </Pressable>
                        </View>
                    </>
                ) : null}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: '#0B0D12' },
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
    bottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 64 },
    progressTrack: {
        position: 'absolute',
        left: 0,
        bottom: 0,
        height: 2,
        backgroundColor: '#FFFFFF',
        opacity: 0.92,
    },
    bottomBar: {
        position: 'absolute',
        left: 8,
        right: 8,
        bottom: 6,
        height: 30,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
    },
    smallBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
    fullscreenBtn: {
        width: 30,
        height: 30,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(0,0,0,0.38)',
    },
});