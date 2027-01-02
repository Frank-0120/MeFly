import { Image as ExpoImage } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { config } from '@/core/config';
import { RepeatMode, player, useRepeatMode } from '@/core/player';

import {
    clearBiliAuth,
    generateBiliQr,
    getBiliAuth,
    pollBiliQr,
} from '../biliAuth';
import { BiliQr } from '../BiliQr';
import {
    db,
    getSetting,
    listDramaProgress,
    notifyDb,
    setSetting,
    useDbVersion,
} from '../db';
import { DRAMA_QUALITY_OPTIONS, normalizeDramaQuality } from '../drama';
import {
    formatBytes,
    listDramaDownloads,
    removeDramaDownload,
    resumeDownloadsQueue,
    retryDramaDownload,
    type DramaDownload,
} from '../dramaDownloads';
import { getActiveDramaSourceId, loadDramaSources } from '../dramaSources';
import { Icon } from '../icons';
import { shadowFor, usePalette } from '../theme';
import { SettingRow, Sheet, SubHeader, T } from '../ui';

function Shell({
    title,
    onBack,
    children,
}: {
    title: string;
    onBack: () => void;
    children: React.ReactNode;
}) {
    const p = usePalette();
    return (
        <SafeAreaView
            style={{ flex: 1, backgroundColor: p.screenBg }}
            edges={['top', 'bottom']}
        >
            <SubHeader title={title} onBack={onBack} />
            {children}
        </SafeAreaView>
    );
}
function Body({ children }: { children: React.ReactNode }) {
    return (
        <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{
                paddingHorizontal: 18,
                paddingTop: 4,
                paddingBottom: 34,
            }}
        >
            {children}
        </ScrollView>
    );
}
function Group({
    label,
    children,
}: {
    label?: string;
    children: React.ReactNode;
}) {
    const p = usePalette();
    return (
        <View style={{ marginBottom: 16 }}>
            {label ? (
                <T
                    size={12}
                    weight={700}
                    color={p.muted}
                    style={{
                        marginBottom: 8,
                        marginLeft: 4,
                        letterSpacing: 0.4,
                    }}
                >
                    {label}
                </T>
            ) : null}
            <View
                style={[
                    styles.group,
                    {
                        backgroundColor: p.card,
                        borderColor: p.cardBorder ?? p.line,
                        ...shadowFor(p),
                    },
                ]}
            >
                {children}
            </View>
        </View>
    );
}

// ---------- 追剧配置 ----------
export function DramaConfigPage({
    onBack,
    onOpenSources,
    onOpenDownloads,
    onOpenBiliLogin,
}: {
    onBack: () => void;
    onOpenSources: () => void;
    onOpenDownloads: () => void;
    onOpenBiliLogin: () => void;
}) {
    const p = usePalette();
    const dbVer = useDbVersion();
    const sources = useMemo(() => loadDramaSources(), [dbVer]);
    const active =
        sources.find(s => s.id === getActiveDramaSourceId()) ?? sources[0];
    const downloads = useMemo(() => listDramaDownloads(), [dbVer]);
    const downloading = downloads.filter(
        d => d.status === 'downloading' || d.status === 'pending',
    ).length;
    const historyCount = useMemo(() => listDramaProgress().length, [dbVer]);
    const [qualityOpen, setQualityOpen] = useState(false);
    const quality = normalizeDramaQuality(
        getSetting('drama_default_quality', 'auto'),
    );
    const autoPlay = getSetting('drama_autoplay', '1') !== '0';
    const pipEnabled = getSetting('drama_pip_enabled', '1') !== '0';
    const backgroundPlay = getSetting('drama_background_play', '0') === '1';
    const bili = useMemo(() => getBiliAuth(), [dbVer]);
    const inkIconBg = p.ink;
    const inkIconColor = p.mode === 'dark' ? '#121212' : '#FFFFFF';
    const qualityLabel =
        DRAMA_QUALITY_OPTIONS.find(o => o.value === quality)?.label ?? '自动';

    const chooseQuality = (next: string) => {
        setSetting('drama_default_quality', normalizeDramaQuality(next));
        setQualityOpen(false);
    };
    const clearHistory = () => {
        if (historyCount === 0) return;
        Alert.alert(
            '清空观看历史',
            '只会清空追剧进度记录，不会删除下载的视频。',
            [
                { text: '取消', style: 'cancel' },
                {
                    text: '清空',
                    style: 'destructive',
                    onPress: () => {
                        db.runSync('DELETE FROM drama_progress');
                        notifyDb();
                    },
                },
            ],
        );
    };
    const logout = () => {
        Alert.alert(
            '退出 B站账号',
            '退出后 4K / 1080P 需要重新扫码登录，下载的本地视频不受影响。',
            [
                { text: '取消', style: 'cancel' },
                {
                    text: '退出',
                    style: 'destructive',
                    onPress: () => clearBiliAuth(),
                },
            ],
        );
    };

    return (
        <Shell title="追剧配置" onBack={onBack}>
            <Body>
                <Group label="内容与播放">
                    <SettingRow
                        icon="sliders"
                        label="追剧插件"
                        value={active?.name ?? ''}
                        iconBg={inkIconBg}
                        iconColor={inkIconColor}
                        onPress={onOpenSources}
                    />
                    <SettingRow
                        icon="tv"
                        label="默认清晰度"
                        value={qualityLabel}
                        onPress={() => setQualityOpen(true)}
                    />
                    <SettingRow
                        icon="refresh"
                        label="自动连播"
                        right={
                            <Switch
                                value={autoPlay}
                                onValueChange={v =>
                                    setSetting('drama_autoplay', v ? '1' : '0')
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                        last
                    />
                </Group>

                <Group label="小窗与后台">
                    <SettingRow
                        icon="tv"
                        label="小窗播放"
                        hint="离开应用时自动切到系统画中画继续播放；回到应用自动恢复"
                        right={
                            <Switch
                                value={pipEnabled}
                                onValueChange={v =>
                                    setSetting(
                                        'drama_pip_enabled',
                                        v ? '1' : '0',
                                    )
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="headphones"
                        label="切屏播放"
                        hint="切到其他应用或锁屏后继续播放声音；小窗开启时，回桌面优先进入小窗"
                        right={
                            <Switch
                                value={backgroundPlay}
                                onValueChange={v =>
                                    setSetting(
                                        'drama_background_play',
                                        v ? '1' : '0',
                                    )
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                        last
                    />
                </Group>

                <Group label="观看记录">
                    <SettingRow
                        icon="clock"
                        label="观看历史"
                        value={historyCount > 0 ? `${historyCount} 部` : '暂无'}
                    />
                    <SettingRow
                        icon="trash"
                        label="清空观看历史"
                        onPress={clearHistory}
                        last
                    />
                </Group>

                <Group label="下载与缓存">
                    <SettingRow
                        icon="download"
                        label="下载管理"
                        value={
                            downloading > 0
                                ? `${downloading} 个下载中`
                                : `${downloads.length} 个任务`
                        }
                        onPress={onOpenDownloads}
                    />
                    <SettingRow
                        icon="folder"
                        label="下载位置"
                        value="手机存储/MeFly/追剧"
                        last
                    />
                </Group>

                {bili?.isLogin ? (
                    <View
                        style={[
                            styles.biliCard,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                                ...shadowFor(p),
                            },
                        ]}
                    >
                        {bili.face ? (
                            <Image
                                source={{ uri: bili.face }}
                                style={styles.biliAvatar}
                            />
                        ) : (
                            <View
                                style={[
                                    styles.biliAvatar,
                                    {
                                        backgroundColor: p.surface2,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    },
                                ]}
                            >
                                <Icon name="tv" size={22} color={p.ink} />
                            </View>
                        )}
                        <View style={{ flex: 1, marginLeft: 11 }}>
                            <T size={15} weight="800" color={p.ink}>
                                B站已登录
                            </T>
                            <T
                                size={11.5}
                                color={p.muted}
                                style={{ marginTop: 2 }}
                                numberOfLines={1}
                            >
                                {bili.uname || `UID ${bili.mid}`} · 已解锁 1080P
                                及以上清晰度
                            </T>
                        </View>
                        <Pressable
                            onPress={logout}
                            style={[
                                styles.smallBtn,
                                {
                                    borderColor: p.cardBorder ?? p.line,
                                    backgroundColor: p.surface2,
                                },
                            ]}
                        >
                            <T size={12} weight={700} color={p.ink2}>
                                退出
                            </T>
                        </Pressable>
                    </View>
                ) : (
                    <View
                        style={[
                            styles.biliCard,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                                ...shadowFor(p),
                            },
                        ]}
                    >
                        <View
                            style={[
                                styles.biliAvatar,
                                {
                                    backgroundColor: p.surface2,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                },
                            ]}
                        >
                            <Icon name="tv" size={22} color={p.ink} />
                        </View>
                        <View style={{ flex: 1, marginLeft: 11 }}>
                            <T size={15} weight="800" color={p.ink}>
                                B站账号
                            </T>
                            <T
                                size={11.5}
                                color={p.muted}
                                style={{ marginTop: 2 }}
                                numberOfLines={2}
                            >
                                未登录默认最高画质为720p
                            </T>
                        </View>
                        <Pressable
                            onPress={onOpenBiliLogin}
                            style={[
                                styles.smallBtn,
                                { backgroundColor: p.ink, borderColor: p.ink },
                            ]}
                        >
                            <T
                                size={12}
                                weight={800}
                                color={
                                    p.mode === 'dark' ? '#121212' : '#FFFFFF'
                                }
                            >
                                扫码登录
                            </T>
                        </Pressable>
                    </View>
                )}
                <T
                    size={11.5}
                    color={p.faint}
                    style={{
                        textAlign: 'center',
                        marginTop: 2,
                        lineHeight: 18,
                    }}
                >
                    B站登录仅保存在本机，不随本地备份导出。
                </T>
            </Body>
            <Sheet
                visible={qualityOpen}
                onClose={() => setQualityOpen(false)}
                title="默认清晰度"
            >
                <View style={{ gap: 8, paddingBottom: 8 }}>
                    {DRAMA_QUALITY_OPTIONS.map(opt => {
                        const active = opt.value === quality;
                        return (
                            <Pressable
                                key={opt.value}
                                onPress={() => chooseQuality(opt.value)}
                                style={[
                                    styles.qualityOption,
                                    {
                                        backgroundColor: active
                                            ? p.surface2
                                            : p.card,
                                        borderColor: active
                                            ? p.ink
                                            : p.cardBorder ?? p.line,
                                        borderWidth: active ? 1.5 : 1,
                                    },
                                ]}
                            >
                                <T
                                    size={14.5}
                                    weight={active ? '800' : '600'}
                                    color={p.ink}
                                >
                                    {opt.label}
                                </T>
                                {active ? (
                                    <Icon
                                        name="check"
                                        size={18}
                                        color={p.ink}
                                        strokeWidth={2.4}
                                    />
                                ) : null}
                            </Pressable>
                        );
                    })}
                </View>
            </Sheet>
        </Shell>
    );
}

// ---------- B站扫码授权 ----------
export function BiliLoginPage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const [qrUrl, setQrUrl] = useState('');
    const [qrKey, setQrKey] = useState('');
    const [status, setStatus] = useState<
        | 'loading'
        | 'ready'
        | 'waiting'
        | 'scanned'
        | 'expired'
        | 'success'
        | 'error'
    >('loading');
    const [message, setMessage] = useState('正在生成二维码…');
    const [tick, setTick] = useState(0);
    const aliveRef = useRef(true);
    const keyRef = useRef('');

    useEffect(() => {
        aliveRef.current = true;
        return () => {
            aliveRef.current = false;
        };
    }, []);

    useEffect(() => {
        let cancelled = false;
        setStatus('loading');
        setMessage('正在生成二维码…');
        generateBiliQr()
            .then(res => {
                if (cancelled) return;
                keyRef.current = res.key;
                setQrUrl(res.url);
                setQrKey(res.key);
                setStatus('waiting');
                setMessage('二维码有效 · 等待扫码');
            })
            .catch(e => {
                if (cancelled) return;
                setStatus('error');
                setMessage(e instanceof Error ? e.message : '生成二维码失败');
            });
        return () => {
            cancelled = true;
        };
    }, [tick]);

    useEffect(() => {
        if (
            !qrKey ||
            status === 'success' ||
            status === 'expired' ||
            status === 'error'
        )
            return;
        let cancelled = false;
        const timer = setInterval(() => {
            pollBiliQr(keyRef.current || qrKey)
                .then(res => {
                    if (cancelled || !aliveRef.current) return;
                    if (res.status === 'success') {
                        setStatus('success');
                        setMessage('登录成功，已解锁 1080P 及以上清晰度');
                        setTimeout(() => {
                            if (aliveRef.current) onBack();
                        }, 800);
                        return;
                    }
                    setStatus(res.status);
                    setMessage(res.message);
                })
                .catch(e => {
                    if (cancelled) return;
                    setMessage(e instanceof Error ? e.message : '等待扫码');
                });
        }, 2000);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [qrKey, status, onBack]);

    const showQr =
        !!qrUrl &&
        status !== 'expired' &&
        status !== 'error' &&
        status !== 'success';

    return (
        <Shell title="B站扫码授权" onBack={onBack}>
            <Body>
                <View
                    style={[
                        styles.qrCard,
                        {
                            backgroundColor: p.card,
                            borderColor: p.cardBorder ?? p.line,
                            ...shadowFor(p),
                        },
                    ]}
                >
                    <View style={styles.qrBox}>
                        {showQr && status !== 'loading' ? (
                            <BiliQr value={qrUrl} size={230} />
                        ) : (
                            <View
                                style={{
                                    width: 230,
                                    height: 230,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                            >
                                {status === 'loading' ? (
                                    <ActivityIndicator color={p.ink} />
                                ) : (
                                    <Icon name="qr" size={42} color={p.faint} />
                                )}
                            </View>
                        )}
                        {status === 'expired' || status === 'error' ? (
                            <Pressable
                                onPress={() => setTick(t => t + 1)}
                                style={[StyleSheet.absoluteFill, styles.qrMask]}
                            >
                                <T size={13} weight="800" color="#FFFFFF">
                                    二维码已失效 · 点此刷新
                                </T>
                            </Pressable>
                        ) : null}
                        {status === 'success' ? (
                            <View
                                style={[StyleSheet.absoluteFill, styles.qrMask]}
                            >
                                <Icon name="check" size={34} color="#FFFFFF" />
                                <T
                                    size={13}
                                    weight="800"
                                    color="#FFFFFF"
                                    style={{ marginTop: 8 }}
                                >
                                    登录成功
                                </T>
                            </View>
                        ) : null}
                    </View>
                    <View
                        style={[
                            styles.qrStatus,
                            {
                                backgroundColor:
                                    status === 'success' ? p.ink : p.surface2,
                            },
                        ]}
                    >
                        <T
                            size={12}
                            weight={700}
                            color={
                                status === 'success'
                                    ? p.mode === 'dark'
                                        ? '#121212'
                                        : '#FFFFFF'
                                    : p.ink2
                            }
                        >
                            {message}
                        </T>
                    </View>
                    <T
                        size={13.5}
                        weight="800"
                        color={p.ink}
                        style={{ marginTop: 16 }}
                    >
                        打开哔哩哔哩 App 扫一扫
                    </T>
                    <T
                        size={11.5}
                        color={p.muted}
                        style={{
                            marginTop: 5,
                            textAlign: 'center',
                            lineHeight: 18,
                        }}
                    >
                        在 B站 App 首页右上角点扫一扫，确认登录后会自动返回。
                    </T>
                </View>

                <View
                    style={[
                        styles.privacyCard,
                        {
                            backgroundColor: p.card,
                            borderColor: p.cardBorder ?? p.line,
                        },
                    ]}
                >
                    {[
                        '登录信息只保存在本机，可用于 1080P 及以上清晰度播放',
                        '只读取昵称、头像与 UID，用于显示登录状态',
                        '不读取收藏、历史、关注等隐私内容',
                    ].map((line, i) => (
                        <View
                            key={line}
                            style={{
                                flexDirection: 'row',
                                alignItems: 'flex-start',
                                marginTop: i === 0 ? 0 : 9,
                            }}
                        >
                            <View
                                style={[
                                    styles.dot,
                                    { backgroundColor: p.muted },
                                ]}
                            />
                            <T
                                size={12}
                                color={p.muted}
                                style={{ flex: 1, lineHeight: 18 }}
                            >
                                {line}
                            </T>
                        </View>
                    ))}
                </View>

                <Pressable
                    onPress={() => setTick(t => t + 1)}
                    style={[
                        styles.refreshBtn,
                        {
                            borderColor: p.cardBorder ?? p.line,
                            backgroundColor: p.card,
                        },
                    ]}
                >
                    <Icon name="refresh" size={16} color={p.ink} />
                    <T
                        size={13}
                        weight={700}
                        color={p.ink}
                        style={{ marginLeft: 7 }}
                    >
                        刷新二维码
                    </T>
                </Pressable>
            </Body>
        </Shell>
    );
}

// ---------- 下载管理 ----------
const STATUS_LABEL: Record<DramaDownload['status'], string> = {
    pending: '排队中',
    downloading: '下载中',
    done: '已下载',
    failed: '下载失败',
};

export function DownloadsPage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const dbVer = useDbVersion();
    const tasks = useMemo(() => listDramaDownloads(), [dbVer]);

    useEffect(() => {
        resumeDownloadsQueue();
    }, []);

    const remove = (task: DramaDownload) => {
        Alert.alert(
            '删除下载',
            `删除「${task.title} · ${task.episode_name}」的本地文件？`,
            [
                { text: '取消', style: 'cancel' },
                {
                    text: '删除',
                    style: 'destructive',
                    onPress: () => {
                        removeDramaDownload(task.id).catch(e =>
                            Alert.alert(
                                '删除失败',
                                e instanceof Error ? e.message : '请稍后再试',
                            ),
                        );
                    },
                },
            ],
        );
    };

    return (
        <Shell title="下载管理" onBack={onBack}>
            <Body>
                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        marginBottom: 12,
                        paddingHorizontal: 2,
                    }}
                >
                    <View style={{ flex: 1 }}>
                        <T size={13} weight="800" color={p.ink}>
                            追剧离线下载
                        </T>
                    </View>
                    <T size={11.5} color={p.faint}>
                        {tasks.length} 个任务
                    </T>
                </View>

                {tasks.length === 0 ? (
                    <View
                        style={[
                            styles.emptyCard,
                            {
                                backgroundColor: p.card,
                                borderColor: p.cardBorder ?? p.line,
                            },
                        ]}
                    >
                        <Icon name="download" size={30} color={p.faint} />
                        <T
                            size={14}
                            weight="800"
                            color={p.ink}
                            style={{ marginTop: 11 }}
                        >
                            还没有下载任务
                        </T>
                    </View>
                ) : (
                    tasks.map(task => (
                        <View
                            key={task.id}
                            style={[
                                styles.dlCard,
                                {
                                    backgroundColor: p.card,
                                    borderColor: p.cardBorder ?? p.line,
                                    ...shadowFor(p),
                                },
                            ]}
                        >
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                }}
                            >
                                <View style={{ flex: 1 }}>
                                    <T
                                        size={14.5}
                                        weight="800"
                                        color={p.ink}
                                        numberOfLines={1}
                                    >
                                        {task.title}
                                    </T>
                                    <T
                                        size={11.5}
                                        color={p.muted}
                                        style={{ marginTop: 3 }}
                                        numberOfLines={1}
                                    >
                                        {task.episode_name} · {task.source_name}
                                    </T>
                                </View>
                                <View
                                    style={[
                                        styles.statusChip,
                                        {
                                            backgroundColor:
                                                task.status === 'done'
                                                    ? p.ink
                                                    : task.status === 'failed'
                                                    ? '#B3413D'
                                                    : p.surface2,
                                        },
                                    ]}
                                >
                                    <T
                                        size={10.5}
                                        weight={800}
                                        color={
                                            task.status === 'done'
                                                ? p.mode === 'dark'
                                                    ? '#121212'
                                                    : '#FFFFFF'
                                                : task.status === 'failed'
                                                ? '#FFFFFF'
                                                : p.ink2
                                        }
                                    >
                                        {STATUS_LABEL[task.status]}
                                    </T>
                                </View>
                            </View>
                            {task.status === 'downloading' ||
                            task.status === 'pending' ? (
                                <>
                                    <View
                                        style={[
                                            styles.progressTrack,
                                            { backgroundColor: p.surface2 },
                                        ]}
                                    >
                                        <View
                                            style={[
                                                styles.progressFill,
                                                {
                                                    backgroundColor: p.ink,
                                                    width: `${Math.round(
                                                        (task.progress || 0) *
                                                            100,
                                                    )}%`,
                                                },
                                            ]}
                                        />
                                    </View>
                                    <T
                                        size={11}
                                        color={p.muted}
                                        style={{ marginTop: 6 }}
                                    >
                                        {Math.round((task.progress || 0) * 100)}
                                        %
                                        {task.total_bytes > 0
                                            ? ` · ${formatBytes(
                                                  task.downloaded_bytes,
                                              )} / ${formatBytes(
                                                  task.total_bytes,
                                              )}`
                                            : ''}
                                    </T>
                                </>
                            ) : null}
                            {task.status === 'done' ? (
                                <T
                                    size={11}
                                    color={p.muted}
                                    style={{ marginTop: 8 }}
                                >
                                    已保存为本地文件
                                    {task.local_path
                                        ? ` · ${task.local_path
                                              .split('/')
                                              .pop()}`
                                        : ''}
                                </T>
                            ) : null}
                            {task.status === 'failed' ? (
                                <T
                                    size={11.5}
                                    color="#B3413D"
                                    style={{ marginTop: 8, lineHeight: 17 }}
                                >
                                    {task.error || '下载失败'}
                                </T>
                            ) : null}
                            <View
                                style={{
                                    flexDirection: 'row',
                                    justifyContent: 'flex-end',
                                    gap: 8,
                                    marginTop: 10,
                                }}
                            >
                                {task.status === 'failed' ? (
                                    <Pressable
                                        onPress={() =>
                                            retryDramaDownload(task.id)
                                        }
                                        style={[
                                            styles.actionBtn,
                                            {
                                                backgroundColor: p.ink,
                                                borderColor: p.ink,
                                            },
                                        ]}
                                    >
                                        <T
                                            size={12}
                                            weight={800}
                                            color={
                                                p.mode === 'dark'
                                                    ? '#121212'
                                                    : '#FFFFFF'
                                            }
                                        >
                                            重试
                                        </T>
                                    </Pressable>
                                ) : null}
                                <Pressable
                                    onPress={() => remove(task)}
                                    style={[
                                        styles.actionBtn,
                                        {
                                            backgroundColor: p.surface2,
                                            borderColor: p.cardBorder ?? p.line,
                                        },
                                    ]}
                                >
                                    <T size={12} weight={700} color={p.ink2}>
                                        删除
                                    </T>
                                </Pressable>
                            </View>
                        </View>
                    ))
                )}
            </Body>
        </Shell>
    );
}

// ---------- 音乐配置 ----------
const QUALITY_ORDER = ['super', 'high', 'standard', 'low'] as const;
const QUALITY_NAME: Record<string, string> = {
    super: '无损',
    high: '高品质',
    standard: '标准',
    low: '流畅',
};

export function MusicConfigPage({
    onBack,
    onOpenPlugins,
    onOpenDownloads,
    onOpenLocal,
    onOpenTimer,
}: {
    onBack: () => void;
    onOpenPlugins: () => void;
    onOpenDownloads: () => void;
    onOpenLocal: () => void;
    onOpenTimer: () => void;
}) {
    const p = usePalette();
    const [, setTick] = useState(0);
    const bump = () => setTick(t => t + 1);
    const read = (key: any, fallback?: any) => {
        try {
            return config.get(key) ?? fallback;
        } catch {
            return fallback;
        }
    };
    const write = (key: any, value: any) => {
        try {
            config.set(key, value);
        } catch {
            /* 配置项不可写时保持原值 */
        }
        bump();
    };
    const [choice, setChoice] = useState<{
        title: string;
        current: any;
        options: { label: string; value: any }[];
        onPick: (value: any) => void;
    } | null>(null);
    const openChoice = (
        title: string,
        current: any,
        options: { label: string; value: any }[],
        onPick: (value: any) => void,
    ) => setChoice({ title, current, options, onPick });

    const autoPlay = !!read('basic.autoPlayWhenAppStart', false);
    const notInterrupt = !!read('basic.notInterrupt', false);
    const cellularPlay = !!read('basic.useCelluarNetworkPlay', true);
    const stopOnError = !!read('basic.autoStopWhenError', false);
    const tryChange = !!read('basic.tryChangeSourceWhenPlayFail', true);
    const playQuality = String(read('basic.defaultPlayQuality', 'standard'));
    const playOrder = String(read('basic.playQualityOrder', 'asc'));
    const clickSearch = String(
        read('basic.clickMusicInSearch', 'playMusicAndReplace'),
    );
    const downloadQuality = String(
        read('basic.defaultDownloadQuality', 'standard'),
    );
    const downloadOrder = String(read('basic.downloadQualityOrder', 'asc'));
    const allowCellDownload = !!read('basic.useCelluarNetworkDownload', false);
    const maxDownload = Number(read('basic.maxDownload', 3));
    const downloadInterval = Number(read('basic.downloadInterval', 0));
    const downloadPath = String(read('basic.downloadPath', '') || '');
    const autoSearchLyric = !!read('lyric.autoSearchLyric', false);
    const floatingLyric = !!read('floatingLyric.enabled', false);
    const floatingMode = String(read('floatingLyric.mode', 'desktop'));
    const sessionLyric = !!read('sessionLyric.enabled', true);
    const sortMode = String(
        read('playlist.defaultMusicSortMode', 'addedAtDesc'),
    );
    const maxHistoryLen = Number(read('basic.maxHistoryLen', 50));
    const defaultView = String(read('musicDetail.defaultView', 'cover'));
    const keepAwake = !!read('basic.musicDetailAwake', false);
    const autoUpdatePlugin = !!read('basic.autoUpdatePlugin', false);
    const allowDowngrade = !!read('basic.notCheckPluginVersion', false);
    const ignoreAppVersion = !!read('plugin.ignoreAppVersion', false);
    const maxCacheMb = Math.round(
        Number(read('basic.maxCacheSize', 512 * 1024 * 1024)) / (1024 * 1024),
    );
    const repeatMode = useRepeatMode();

    const qualityOptions = QUALITY_ORDER.map(q => ({
        label: QUALITY_NAME[q] ?? q,
        value: q,
    }));
    const orderOptions = [
        { label: '优先更高音质', value: 'asc' },
        { label: '优先更低音质', value: 'desc' },
    ];
    const qualityLabel = QUALITY_NAME[playQuality] ?? playQuality;
    const downloadQualityLabel =
        QUALITY_NAME[downloadQuality] ?? downloadQuality;
    const orderLabel = playOrder === 'desc' ? '优先更低音质' : '优先更高音质';
    const downloadOrderLabel =
        downloadOrder === 'desc' ? '优先更低音质' : '优先更高音质';
    const clickSearchLabel =
        clickSearch === 'playMusicAndReplace'
            ? '播放并替换播放队列'
            : '播放该曲';
    const sortModeOptions = [
        { label: '加入时间（新→旧）', value: 'addedAtDesc' },
        { label: '加入时间（旧→新）', value: 'addedAt' },
        { label: '标题（A→Z）', value: 'title' },
        { label: '标题（Z→A）', value: 'titleDesc' },
        { label: '歌手（A→Z）', value: 'artist' },
        { label: '歌手（Z→A）', value: 'artistDesc' },
        { label: '专辑（A→Z）', value: 'album' },
        { label: '专辑（Z→A）', value: 'albumDesc' },
        { label: '手动排序', value: 'manual' },
    ];
    const sortModeLabel =
        sortModeOptions.find(o => o.value === sortMode)?.label ??
        '加入时间（新→旧）';
    const floatingModeLabel =
        floatingMode === 'statusBar' ? '状态栏条' : '桌面歌词卡';
    const repeatLabel =
        repeatMode === RepeatMode.Single
            ? '单曲循环'
            : repeatMode === RepeatMode.Shuffle
            ? '随机播放'
            : '列表循环';
    const inkIconBg = p.ink;
    const inkIconColor = p.mode === 'dark' ? '#121212' : '#FFFFFF';

    const clearMusicCache = () => {
        Alert.alert(
            '清除音乐缓存',
            '仅清除播放时产生的音乐缓存，不会删除已下载的歌曲。正在播放的内容可能不会立即清除。',
            [
                { text: '取消', style: 'cancel' },
                {
                    text: '清除',
                    style: 'destructive',
                    onPress: () => {
                        void player
                            .clearStreamingCache()
                            .then(() => Alert.alert('已清除', '音乐缓存已清除'))
                            .catch(() =>
                                Alert.alert(
                                    '清除失败',
                                    '暂时无法清除，请稍后重试',
                                ),
                            );
                    },
                },
            ],
        );
    };
    const clearImageCache = () => {
        Alert.alert(
            '清除图片缓存',
            '清除后，封面和头像会在下次显示时重新加载。',
            [
                { text: '取消', style: 'cancel' },
                {
                    text: '清除',
                    style: 'destructive',
                    onPress: () => {
                        void Promise.allSettled([
                            ExpoImage.clearMemoryCache(),
                            ExpoImage.clearDiskCache(),
                        ])
                            .then(() => Alert.alert('已清除', '图片缓存已清除'))
                            .catch(() =>
                                Alert.alert(
                                    '清除失败',
                                    '暂时无法清除，请稍后重试',
                                ),
                            );
                    },
                },
            ],
        );
    };

    return (
        <Shell title="音乐配置" onBack={onBack}>
            <Body>
                <Group label="音乐插件">
                    <SettingRow
                        icon="music"
                        label="音乐插件管理"
                        iconBg={inkIconBg}
                        iconColor={inkIconColor}
                        onPress={onOpenPlugins}
                        last
                    />
                </Group>

                <Group label="播放">
                    <SettingRow
                        icon="play"
                        label="启动时自动续播"
                        right={
                            <Switch
                                value={autoPlay}
                                onValueChange={v =>
                                    write('basic.autoPlayWhenAppStart', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="music"
                        label="允许与其他应用同时播放"
                        right={
                            <Switch
                                value={notInterrupt}
                                onValueChange={v =>
                                    write('basic.notInterrupt', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="next"
                        label="点击搜索结果中的单曲时"
                        value={clickSearchLabel}
                        onPress={() =>
                            openChoice(
                                '点击搜索结果中的单曲时',
                                clickSearch,
                                [
                                    { label: '播放该曲', value: 'playMusic' },
                                    {
                                        label: '播放并替换播放队列',
                                        value: 'playMusicAndReplace',
                                    },
                                ],
                                v => write('basic.clickMusicInSearch', v),
                            )
                        }
                    />
                    <SettingRow
                        icon="globe"
                        label="使用移动网络播放"
                        hint="关闭时，移动数据下不播放需要联网的歌曲；本地音乐与已下载的歌不受影响"
                        right={
                            <Switch
                                value={cellularPlay}
                                onValueChange={v =>
                                    write('basic.useCelluarNetworkPlay', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="close"
                        label="播放失败时停止播放"
                        hint="关闭时自动跳到下一首"
                        right={
                            <Switch
                                value={stopOnError}
                                onValueChange={v =>
                                    write('basic.autoStopWhenError', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="refresh"
                        label="播放失败时尝试更换音源"
                        hint="从其他已启用插件查找相似歌曲"
                        right={
                            <Switch
                                value={tryChange}
                                onValueChange={v =>
                                    write(
                                        'basic.tryChangeSourceWhenPlayFail',
                                        v,
                                    )
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="sliders"
                        label="播放音质"
                        value={qualityLabel}
                        onPress={() =>
                            openChoice(
                                '播放音质',
                                playQuality,
                                qualityOptions,
                                v => write('basic.defaultPlayQuality', v),
                            )
                        }
                    />
                    <SettingRow
                        icon="sliders"
                        label="首选音质不可用时"
                        value={orderLabel}
                        onPress={() =>
                            openChoice(
                                '首选音质不可用时',
                                playOrder,
                                orderOptions,
                                v => write('basic.playQualityOrder', v),
                            )
                        }
                    />
                    <SettingRow
                        icon="refresh"
                        label="播放模式"
                        value={repeatLabel}
                    />
                    <SettingRow
                        icon="timer"
                        label="定时关闭"
                        onPress={onOpenTimer}
                        last
                    />
                </Group>

                <Group label="下载">
                    <SettingRow
                        icon="download"
                        label="下载管理"
                        onPress={onOpenDownloads}
                    />
                    <SettingRow
                        icon="folder"
                        label="下载目录"
                        value={
                            downloadPath
                                ? downloadPath.split('/').pop() || '自定义'
                                : '默认（应用内）'
                        }
                        onPress={onOpenDownloads}
                    />
                    <SettingRow
                        icon="archive"
                        label="恢复默认下载目录"
                        hint="改回应用私有目录，已下载的文件不会移动或删除"
                        onPress={() =>
                            Alert.alert(
                                '恢复默认下载目录？',
                                '已下载的文件不会移动或删除。已开始的下载仍存入原目录。',
                                [
                                    { text: '取消', style: 'cancel' },
                                    {
                                        text: '恢复默认',
                                        onPress: () =>
                                            write('basic.downloadPath', ''),
                                    },
                                ],
                            )
                        }
                    />
                    <SettingRow
                        icon="download"
                        label="使用移动网络下载"
                        hint="关闭时下载任务会等待 Wi-Fi"
                        right={
                            <Switch
                                value={allowCellDownload}
                                onValueChange={v =>
                                    write('basic.useCelluarNetworkDownload', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="music"
                        label="下载音质"
                        value={downloadQualityLabel}
                        onPress={() =>
                            openChoice(
                                '下载音质',
                                downloadQuality,
                                qualityOptions,
                                v => write('basic.defaultDownloadQuality', v),
                            )
                        }
                    />
                    <SettingRow
                        icon="sliders"
                        label="首选音质不可用时"
                        value={downloadOrderLabel}
                        onPress={() =>
                            openChoice(
                                '首选音质不可用时',
                                downloadOrder,
                                orderOptions,
                                v => write('basic.downloadQualityOrder', v),
                            )
                        }
                    />
                    <SettingRow
                        icon="download"
                        label="最大同时下载数"
                        value={`${maxDownload} 个`}
                        onPress={() =>
                            openChoice(
                                '最大同时下载数',
                                maxDownload,
                                [1, 2, 3, 4, 5].map(n => ({
                                    label: `${n} 个`,
                                    value: n,
                                })),
                                v => write('basic.maxDownload', v),
                            )
                        }
                    />
                    <SettingRow
                        icon="timer"
                        label="任务间隔"
                        value={
                            downloadInterval <= 0
                                ? '不等待'
                                : `${Math.round(downloadInterval / 1000)} 秒`
                        }
                        hint="控制下载任务的启动间隔，避免短时间内频繁请求音源"
                        onPress={() =>
                            openChoice(
                                '任务间隔',
                                downloadInterval,
                                [
                                    { label: '不等待', value: 0 },
                                    { label: '1 秒', value: 1000 },
                                    { label: '3 秒', value: 3000 },
                                    { label: '5 秒', value: 5000 },
                                    { label: '10 秒', value: 10000 },
                                ],
                                v => write('basic.downloadInterval', v),
                            )
                        }
                    />
                    <SettingRow
                        icon="album"
                        label="本地音乐"
                        onPress={onOpenLocal}
                        last
                    />
                </Group>

                <Group label="歌词">
                    <SettingRow
                        icon="search"
                        label="歌词缺失时自动搜索"
                        hint="当前音源没有歌词时，按插件顺序从其他已启用插件查找相似歌曲的歌词"
                        right={
                            <Switch
                                value={autoSearchLyric}
                                onValueChange={v =>
                                    write('lyric.autoSearchLyric', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="note"
                        label="显示悬浮歌词"
                        right={
                            <Switch
                                value={floatingLyric}
                                onValueChange={v =>
                                    write('floatingLyric.enabled', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="note"
                        label="悬浮歌词形态"
                        value={floatingModeLabel}
                        onPress={() =>
                            openChoice(
                                '悬浮歌词形态',
                                floatingMode,
                                [
                                    { label: '桌面歌词卡', value: 'desktop' },
                                    { label: '状态栏条', value: 'statusBar' },
                                ],
                                v => write('floatingLyric.mode', v),
                            )
                        }
                    />
                    <SettingRow
                        icon="tv"
                        label="原生媒体歌词（超级岛 / 锁屏）"
                        hint="默认开启：系统媒体卡片与超级岛展开态会显示当前歌词，车机、蓝牙、锁屏与播放通知同步生效；关闭后恢复显示歌名"
                        right={
                            <Switch
                                value={sessionLyric}
                                onValueChange={v =>
                                    write('sessionLyric.enabled', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                        last
                    />
                </Group>

                <Group label="歌单与历史">
                    <SettingRow
                        icon="list"
                        label="新建歌单的默认歌曲排序"
                        value={sortModeLabel}
                        onPress={() =>
                            openChoice(
                                '新建歌单的默认歌曲排序',
                                sortMode,
                                sortModeOptions,
                                v => write('playlist.defaultMusicSortMode', v),
                            )
                        }
                    />
                    <SettingRow
                        icon="clock"
                        label="最近播放保留条数"
                        value={`${maxHistoryLen} 条`}
                        onPress={() =>
                            openChoice(
                                '最近播放保留条数',
                                maxHistoryLen,
                                [20, 50, 100, 200, 500, 1000].map(n => ({
                                    label: `${n} 条`,
                                    value: n,
                                })),
                                v => write('basic.maxHistoryLen', v),
                            )
                        }
                        last
                    />
                </Group>

                <Group label="界面">
                    <SettingRow
                        icon="music"
                        label="正在播放页默认显示"
                        value={defaultView === 'lyric' ? '歌词' : '封面'}
                        onPress={() =>
                            openChoice(
                                '正在播放页默认显示',
                                defaultView,
                                [
                                    { label: '封面', value: 'cover' },
                                    { label: '歌词', value: 'lyric' },
                                ],
                                v => write('musicDetail.defaultView', v),
                            )
                        }
                    />
                    <SettingRow
                        icon="play"
                        label="正在播放页保持屏幕常亮"
                        right={
                            <Switch
                                value={keepAwake}
                                onValueChange={v =>
                                    write('basic.musicDetailAwake', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                        last
                    />
                </Group>

                <Group label="插件">
                    <SettingRow
                        icon="refresh"
                        label="启动时自动更新插件"
                        hint="每天最多检查一次，在后台静默进行，只更新已启用的插件"
                        right={
                            <Switch
                                value={autoUpdatePlugin}
                                onValueChange={v =>
                                    write('basic.autoUpdatePlugin', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="download"
                        label="允许旧版本插件覆盖新版本插件"
                        right={
                            <Switch
                                value={allowDowngrade}
                                onValueChange={v =>
                                    write('basic.notCheckPluginVersion', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                    />
                    <SettingRow
                        icon="info"
                        label="忽略插件的应用版本要求"
                        hint="插件声明支持的应用版本与当前应用不符时仍允许启用，可能无法正常使用"
                        right={
                            <Switch
                                value={ignoreAppVersion}
                                onValueChange={v =>
                                    write('plugin.ignoreAppVersion', v)
                                }
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                            />
                        }
                        last
                    />
                </Group>

                <Group label="缓存">
                    <SettingRow
                        icon="archive"
                        label="音乐缓存上限"
                        hint="完全退出并重新打开 App 后生效"
                        value={`${maxCacheMb} MB`}
                        onPress={() =>
                            openChoice(
                                '音乐缓存上限',
                                maxCacheMb,
                                [128, 256, 512, 1024, 2048].map(n => ({
                                    label: `${n} MB`,
                                    value: n,
                                })),
                                v =>
                                    write(
                                        'basic.maxCacheSize',
                                        v * 1024 * 1024,
                                    ),
                            )
                        }
                    />
                    <SettingRow
                        icon="trash"
                        label="清除音乐缓存"
                        onPress={clearMusicCache}
                    />
                    <SettingRow
                        icon="trash"
                        label="清除图片缓存"
                        onPress={clearImageCache}
                        last
                    />
                </Group>
            </Body>

            <Sheet
                visible={!!choice}
                onClose={() => setChoice(null)}
                title={choice?.title ?? ''}
            >
                {choice ? (
                    <View style={{ paddingBottom: 8 }}>
                        {choice.options.map(opt => {
                            const active = opt.value === choice.current;
                            return (
                                <Pressable
                                    key={String(opt.value)}
                                    onPress={() => {
                                        choice.onPick(opt.value);
                                        setChoice(null);
                                    }}
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                        paddingVertical: 14,
                                        paddingHorizontal: 4,
                                        borderBottomWidth:
                                            StyleSheet.hairlineWidth,
                                        borderBottomColor: p.line,
                                    }}
                                >
                                    <T
                                        size={14.5}
                                        weight={active ? '800' : '600'}
                                        color={active ? p.ink : p.ink2}
                                    >
                                        {opt.label}
                                    </T>
                                    {active ? (
                                        <Icon
                                            name="check"
                                            size={17}
                                            color={p.ink}
                                            strokeWidth={2.4}
                                        />
                                    ) : null}
                                </Pressable>
                            );
                        })}
                    </View>
                ) : null}
            </Sheet>
        </Shell>
    );
}
const styles = StyleSheet.create({
    group: {
        borderRadius: 22,
        borderWidth: 1,
        paddingHorizontal: 14,
        paddingVertical: 2,
    },
    biliCard: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 22,
        borderWidth: 1,
        padding: 13,
        marginBottom: 12,
    },
    biliAvatar: { width: 44, height: 44, borderRadius: 14 },
    smallBtn: {
        borderRadius: 12,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginLeft: 8,
    },
    qrCard: {
        borderRadius: 26,
        borderWidth: 1,
        padding: 20,
        alignItems: 'center',
    },
    qrBox: {
        width: 248,
        height: 248,
        borderRadius: 20,
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    qrImg: { width: 230, height: 230 },
    qrMask: {
        backgroundColor: 'rgba(12,14,20,0.82)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    qrStatus: {
        borderRadius: 999,
        paddingHorizontal: 13,
        paddingVertical: 6,
        marginTop: 14,
    },
    privacyCard: {
        borderRadius: 18,
        borderWidth: 1,
        padding: 14,
        marginTop: 12,
    },
    dot: { width: 4, height: 4, borderRadius: 2, marginTop: 7, marginRight: 8 },
    refreshBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 16,
        borderWidth: 1,
        paddingVertical: 13,
        marginTop: 14,
    },
    emptyCard: {
        borderRadius: 22,
        borderWidth: 1,
        paddingVertical: 34,
        paddingHorizontal: 24,
        alignItems: 'center',
    },
    dlCard: { borderRadius: 20, borderWidth: 1, padding: 14, marginBottom: 11 },
    statusChip: {
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 4,
        marginLeft: 8,
    },
    progressTrack: {
        height: 6,
        borderRadius: 3,
        overflow: 'hidden',
        marginTop: 11,
    },
    progressFill: { height: 6, borderRadius: 3 },
    actionBtn: {
        borderRadius: 10,
        borderWidth: 1,
        paddingHorizontal: 13,
        paddingVertical: 7,
    },
    qualityOption: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderRadius: 16,
        paddingHorizontal: 15,
        paddingVertical: 13,
    },
});
