import { useVideoPlayer } from 'expo-video';
import React, {
    createContext,
    useContext,
    useEffect,
    useRef,
    useState,
    type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import {
    getSetting,
    listDramaProgress,
    saveDramaProgress,
    setSetting,
    useDbVersion,
} from './db';
import {
    fetchDramaPlay,
    normalizeDramaQuality,
    type DramaDetail,
    type PlayInfo,
} from './drama';

import type { DramaSource } from './dramaSources';

/**
 * 追剧全局播放会话：详情页小窗与横屏全屏共用同一个 expo-video 播放器实例。
 * 进入 / 退出全屏只切换承载 VideoView 的界面，不重新取流、不重建播放器，画面与声音无缝衔接。
 */
export type DramaPlaybackSession = {
    detail: DramaDetail;
    source: DramaSource;
    epIndex: number;
    qualityPref: string;
    info: PlayInfo | null;
    loading: boolean;
    error: string | null;
};

type DramaPlaybackApi = {
    vp: ReturnType<typeof useVideoPlayer>;
    session: DramaPlaybackSession | null;
    status: string;
    playing: boolean;
    ended: boolean;
    firstFrame: boolean;
    playedOnce: boolean;
    current: number;
    duration: number;
    speed: number;
    open: (
        detail: DramaDetail,
        source: DramaSource,
        epIndex: number,
        startPos?: number,
    ) => void;
    switchEpisode: (epIndex: number) => void;
    retry: () => void;
    cycleQuality: (pos: number) => void;
    togglePlay: () => void;
    seekToRatio: (ratio: number) => void;
    changeSpeed: (rate: number) => void;
    persistNow: (forcedPos?: number) => void;
    stop: () => void;
    scheduleRelease: (workKey: string) => void;
    setFullscreenActive: (active: boolean) => void;
    canCycleQuality: () => boolean;
    currentQuality: () => string;
    /** 设置 → 追剧 → 小窗与后台：小窗播放（默认开）/ 切屏播放（默认关） */
    pipEnabled: boolean;
    backgroundPlay: boolean;
};

const DramaPlaybackContext = createContext<DramaPlaybackApi | null>(null);

export function useDramaPlayback(): DramaPlaybackApi {
    const ctx = useContext(DramaPlaybackContext);
    if (!ctx)
        throw new Error('useDramaPlayback 必须在 DramaPlaybackProvider 内使用');
    return ctx;
}

const QUALITY_ORDER = ['auto', '4k', '1080p', '720p'];

export function DramaPlaybackProvider({ children }: { children: ReactNode }) {
    const vp = useVideoPlayer(null, player => {
        player.loop = false;
        player.timeUpdateEventInterval = 0.25;
        // 长按 3 倍速与倍速播放时保持原音高，避免听起来像“音效”
        try {
            player.preservesPitch = true;
        } catch {
            // ignore
        }
        // 前向缓冲 45 秒：夜间源抖动或瞬时掉速时用已缓冲的数据顶住，减少一停一停
        try {
            player.bufferOptions = {
                preferredForwardBufferDuration: 45,
                minBufferForPlayback: 2,
                maxBufferBytes: 128 * 1024 * 1024,
                prioritizeTimeOverSizeThreshold: true,
                waitsToMinimizeStalling: true,
            };
        } catch {
            // 旧原生实现不支持时保持默认缓冲
        }
    });

    const [session, setSession] = useState<DramaPlaybackSession | null>(null);
    const [status, setStatus] = useState('idle');
    const [playing, setPlaying] = useState(false);
    const [ended, setEnded] = useState(false);
    const [firstFrame, setFirstFrame] = useState(false);
    const [playedOnce, setPlayedOnce] = useState(false);
    const [current, setCurrent] = useState(0);
    const [duration, setDuration] = useState(0);
    const [speed, setSpeed] = useState(1);
    const dbVer = useDbVersion();
    const pipEnabled = getSetting('drama_pip_enabled', '1') !== '0';
    const backgroundPlay = getSetting('drama_background_play', '0') === '1';

    // 切屏播放：开启时绑定前台播放服务并显示媒体通知，退到后台/锁屏后音频继续；关闭恢复默认后台暂停
    useEffect(() => {
        try {
            if (backgroundPlay) {
                vp.staysActiveInBackground = true;
                vp.showNowPlayingNotification = true;
            } else {
                vp.showNowPlayingNotification = false;
                vp.staysActiveInBackground = false;
            }
        } catch {
            // 旧原生实现不支持时保持默认行为
        }
    }, [vp, backgroundPlay, dbVer]);

    const sessionRef = useRef<DramaPlaybackSession | null>(null);
    const seqRef = useRef(0);
    const resumeRef = useRef(0);
    const posRef = useRef(0);
    const durRef = useRef(0);
    const seekedRef = useRef(false);
    const endedRef = useRef(false);
    const firstFrameRef = useRef(false);
    const speedRef = useRef(1);
    const fullscreenRef = useRef(false);
    const releaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const nextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const switchEpisodeRef = useRef<(idx: number) => void>(() => {});
    const stopRef = useRef<() => void>(() => {});

    const applySession = (next: DramaPlaybackSession | null) => {
        sessionRef.current = next;
        setSession(next);
    };
    const patchSession = (patch: Partial<DramaPlaybackSession>) => {
        const cur = sessionRef.current;
        if (!cur) return;
        applySession({ ...cur, ...patch });
    };

    const clearNextTimer = () => {
        if (nextTimerRef.current) {
            clearTimeout(nextTimerRef.current);
            nextTimerRef.current = null;
        }
    };
    const clearReleaseTimer = () => {
        if (releaseTimerRef.current) {
            clearTimeout(releaseTimerRef.current);
            releaseTimerRef.current = null;
        }
    };

    const persistFor = (s: DramaPlaybackSession | null, forcedPos?: number) => {
        if (!s) return;
        const pos = Math.max(0, Math.floor(forcedPos ?? posRef.current));
        const dur = Math.max(
            0,
            Math.floor(
                durRef.current ||
                    s.detail.episodes[s.epIndex]?.durationSec ||
                    0,
            ),
        );
        saveDramaProgress({
            bvid: s.detail.work.key,
            title: s.detail.title,
            cover: s.detail.cover,
            owner: s.source.name,
            total_episodes: Math.max(1, s.detail.episodes.length),
            current_episode: s.epIndex + 1,
            position_sec: pos,
            duration_sec: dur,
        });
    };

    const startSession = (
        detail: DramaDetail,
        source: DramaSource,
        epIndex: number,
        opts?: {
            startPos?: number;
            qualityOverride?: string;
            keepSpeed?: boolean;
        },
    ) => {
        clearReleaseTimer();
        clearNextTimer();
        const safeEp = Math.min(
            Math.max(0, epIndex),
            Math.max(0, detail.episodes.length - 1),
        );
        const old = sessionRef.current;
        if (old) persistFor(old);

        const seq = ++seqRef.current;
        const qualityPref =
            opts?.qualityOverride ??
            normalizeDramaQuality(getSetting('drama_default_quality', 'auto'));
        const prog = listDramaProgress().find(x => x.bvid === detail.work.key);
        const sameEp = !!prog && prog.current_episode === safeEp + 1;
        const saved =
            opts?.startPos !== undefined
                ? opts.startPos
                : sameEp && prog
                ? prog.position_sec
                : 0;

        resumeRef.current = saved;
        posRef.current = saved;
        durRef.current = detail.episodes[safeEp]?.durationSec || 0;
        seekedRef.current = false;
        endedRef.current = false;
        firstFrameRef.current = false;
        setCurrent(saved);
        setDuration(durRef.current);
        setEnded(false);
        setFirstFrame(false);
        setPlayedOnce(false);
        setStatus('loading');
        setPlaying(false);
        if (!opts?.keepSpeed) {
            speedRef.current = 1;
            setSpeed(1);
            try {
                vp.playbackRate = 1;
            } catch {
                // ignore
            }
        }
        try {
            vp.pause();
        } catch {
            // ignore
        }

        const next: DramaPlaybackSession = {
            detail,
            source,
            epIndex: safeEp,
            qualityPref,
            info: null,
            loading: true,
            error: null,
        };
        applySession(next);
        persistFor(next, saved);

        fetchDramaPlay(source, detail, safeEp, qualityPref)
            .then(res => {
                if (seq !== seqRef.current) return;
                if (!res.url) throw new Error('没有拿到播放地址');
                patchSession({ info: res, loading: false, error: null });
                try {
                    vp.replace({ uri: res.url, headers: res.headers });
                } catch (e) {
                    patchSession({
                        loading: false,
                        error:
                            e instanceof Error ? e.message : '播放器加载失败',
                    });
                    setStatus('error');
                }
            })
            .catch(e => {
                if (seq !== seqRef.current) return;
                patchSession({
                    loading: false,
                    error: e instanceof Error ? e.message : '没有拿到播放地址',
                });
                setStatus('error');
            });
    };

    const stop = () => {
        clearNextTimer();
        clearReleaseTimer();
        seqRef.current += 1;
        persistFor(sessionRef.current);
        try {
            vp.pause();
            vp.replace(null);
        } catch {
            // ignore
        }
        applySession(null);
        setStatus('idle');
        setPlaying(false);
        setEnded(false);
        setFirstFrame(false);
        setPlayedOnce(false);
        setCurrent(0);
        setDuration(0);
        posRef.current = 0;
        resumeRef.current = 0;
        durRef.current = 0;
        seekedRef.current = false;
        endedRef.current = false;
        firstFrameRef.current = false;
        speedRef.current = 1;
        setSpeed(1);
    };
    stopRef.current = stop;

    const switchEpisode = (index: number) => {
        const cur = sessionRef.current;
        if (!cur) return;
        const safe = Math.min(
            Math.max(0, index),
            Math.max(0, cur.detail.episodes.length - 1),
        );
        if (safe === cur.epIndex) return;
        startSession(cur.detail, cur.source, safe, {
            qualityOverride: cur.qualityPref,
        });
    };
    switchEpisodeRef.current = switchEpisode;

    const openSession = (
        detail: DramaDetail,
        source: DramaSource,
        epIndex: number,
        startPos?: number,
    ) => {
        clearReleaseTimer();
        const cur = sessionRef.current;
        const safeEp = Math.min(
            Math.max(0, epIndex),
            Math.max(0, detail.episodes.length - 1),
        );
        if (
            cur &&
            cur.detail.work.key === detail.work.key &&
            cur.source.id === source.id &&
            cur.epIndex === safeEp
        ) {
            if (cur.detail !== detail || cur.source !== source) {
                patchSession({ detail, source });
            }
            return;
        }
        startSession(detail, source, safeEp, { startPos });
    };

    // 播放器事件统一挂在共享 vp 上，只持久化一次
    useEffect(() => {
        const subs = [
            vp.addListener('statusChange', ({ status: nextStatus }) => {
                setStatus(nextStatus);
                if (nextStatus === 'readyToPlay') {
                    const d = Number(vp.duration) || 0;
                    if (d > 0) {
                        durRef.current = d;
                        setDuration(d);
                    }
                    if (!seekedRef.current) {
                        seekedRef.current = true;
                        const start =
                            resumeRef.current > 1 &&
                            (d <= 0 || resumeRef.current < d - 5)
                                ? resumeRef.current
                                : 0;
                        if (start > 1) {
                            try {
                                vp.currentTime = start;
                            } catch {
                                // ignore
                            }
                            posRef.current = start;
                            setCurrent(start);
                        }
                    }
                    if (!endedRef.current && sessionRef.current) {
                        try {
                            vp.play();
                        } catch {
                            // ignore
                        }
                    }
                }
            }),
            vp.addListener('playingChange', ({ isPlaying }) => {
                setPlaying(isPlaying);
                if (isPlaying) setPlayedOnce(true);
            }),
            vp.addListener('timeUpdate', ({ currentTime }) => {
                const s = sessionRef.current;
                if (!s) return;
                const t = Number(currentTime) || 0;
                const d = Number(vp.duration) || durRef.current || 0;
                posRef.current = t;
                if (d > 0 && Math.abs(d - durRef.current) > 0.5) {
                    durRef.current = d;
                    setDuration(d);
                }
                setCurrent(t);
                if (!firstFrameRef.current) {
                    firstFrameRef.current = true;
                    setFirstFrame(true);
                }
            }),
            vp.addListener('playToEnd', () => {
                const s = sessionRef.current;
                if (!s) return;
                endedRef.current = true;
                setEnded(true);
                setPlaying(false);
                const d =
                    Number(vp.duration) ||
                    durRef.current ||
                    s.detail.episodes[s.epIndex]?.durationSec ||
                    0;
                durRef.current = d;
                posRef.current = d;
                setCurrent(d);
                persistFor(s, d);
                const canNext = s.epIndex + 1 < s.detail.episodes.length;
                if (canNext && getSetting('drama_autoplay', '1') !== '0') {
                    const seq = seqRef.current;
                    clearNextTimer();
                    nextTimerRef.current = setTimeout(() => {
                        if (seq === seqRef.current && sessionRef.current) {
                            switchEpisodeRef.current(s.epIndex + 1);
                        }
                    }, 800);
                }
            }),
        ];
        return () => {
            subs.forEach(s => s.remove());
        };
    }, [vp]);

    // 进度落盘：每 5 秒 / 切后台
    useEffect(() => {
        const timer = setInterval(() => {
            if (sessionRef.current && posRef.current > 0)
                persistFor(sessionRef.current);
        }, 5000);
        const appSub = AppState.addEventListener('change', state => {
            if (state !== 'active') persistFor(sessionRef.current);
        });
        return () => {
            clearInterval(timer);
            appSub.remove();
            clearNextTimer();
            clearReleaseTimer();
            persistFor(sessionRef.current);
            try {
                vp.pause();
            } catch {
                // ignore
            }
        };
    }, []);

    const togglePlay = () => {
        if (!sessionRef.current) return;
        if (endedRef.current) {
            endedRef.current = false;
            setEnded(false);
            posRef.current = 0;
            setCurrent(0);
            try {
                vp.currentTime = 0;
                vp.play();
            } catch {
                // ignore
            }
            return;
        }
        try {
            if (vp.playing) vp.pause();
            else vp.play();
        } catch {
            // ignore
        }
    };

    const seekToRatio = (r: number) => {
        const s = sessionRef.current;
        if (!s) return;
        const d = durRef.current || duration || Number(vp.duration) || 0;
        if (d <= 0) return;
        const t = Math.min(Math.max(0, r * d), Math.max(0, d - 0.25));
        try {
            vp.currentTime = t;
        } catch {
            // ignore
        }
        posRef.current = t;
        setCurrent(t);
        if (endedRef.current) {
            endedRef.current = false;
            setEnded(false);
            try {
                vp.play();
            } catch {
                // ignore
            }
        }
    };

    const changeSpeed = (rate: number) => {
        speedRef.current = rate;
        setSpeed(rate);
        try {
            vp.playbackRate = rate;
        } catch {
            // ignore
        }
    };

    const retry = () => {
        const cur = sessionRef.current;
        if (!cur) return;
        startSession(cur.detail, cur.source, cur.epIndex, {
            startPos: posRef.current,
            qualityOverride: cur.qualityPref,
            keepSpeed: true,
        });
    };

    const cycleQuality = (pos: number) => {
        const cur = sessionRef.current;
        if (!cur || cur.source.kind !== 'bili') return;
        const next =
            QUALITY_ORDER[
                (QUALITY_ORDER.indexOf(cur.qualityPref) + 1) %
                    QUALITY_ORDER.length
            ]!;
        setSetting('drama_default_quality', next);
        startSession(cur.detail, cur.source, cur.epIndex, {
            startPos: pos,
            qualityOverride: next,
            keepSpeed: true,
        });
    };

    const scheduleRelease = (workKey: string) => {
        clearReleaseTimer();
        releaseTimerRef.current = setTimeout(() => {
            releaseTimerRef.current = null;
            if (fullscreenRef.current) return;
            const cur = sessionRef.current;
            if (cur && cur.detail.work.key === workKey) stopRef.current();
        }, 120);
    };

    const setFullscreenActive = (active: boolean) => {
        fullscreenRef.current = active;
        if (active) clearReleaseTimer();
    };

    const api: DramaPlaybackApi = {
        vp,
        session,
        status,
        playing,
        ended,
        firstFrame,
        playedOnce,
        current,
        duration,
        speed,
        open: openSession,
        switchEpisode,
        retry,
        cycleQuality,
        togglePlay,
        seekToRatio,
        changeSpeed,
        persistNow: pos => persistFor(sessionRef.current, pos),
        stop,
        scheduleRelease,
        setFullscreenActive,
        canCycleQuality: () => sessionRef.current?.source.kind === 'bili',
        currentQuality: () => sessionRef.current?.qualityPref || 'auto',
        pipEnabled,
        backgroundPlay,
    };

    return (
        <DramaPlaybackContext.Provider value={api}>
            {children}
        </DramaPlaybackContext.Provider>
    );
}
