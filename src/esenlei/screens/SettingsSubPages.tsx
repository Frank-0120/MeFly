import { useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useConfig } from '@/core/config';
import {
    sleepTimer,
    useSleepRemainingSeconds,
    useSleepSchedule,
} from '@/core/sleepTimer';

import {
    exportMeFlyBackup,
    pickMeFlyBackup,
    restoreMeFlyBackup,
    type RestoreSummary,
} from '../backup';
import {
    DEFAULT_DRAMA_SOURCES,
    getActiveDramaSourceId,
    loadDramaSources,
    makeCmsSource,
    normalizeSourceApi,
    saveDramaSources,
    setActiveDramaSourceId,
    testCmsSource,
    type DramaSource,
} from '../dramaSources';
import { useLang, type Lang } from '../i18n';
import { Icon, type IconName } from '../icons';
import { shadowFor, sheetBgOf, usePalette, useTheme, type ThemeMode } from '../theme';
import { HomePageTitle, HomeTopBar, PrimaryButton, SettingRow, SubHeader, T } from '../ui';
import { APP_VERSION_LABEL } from '../version';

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
        <SafeAreaView style={{ flex: 1, backgroundColor: p.screenBg }} edges={['top', 'bottom']}>
            <SubHeader title={title} onBack={onBack} />
            {children}
        </SafeAreaView>
    );
}

function Group({ label, children }: { label?: string; children: React.ReactNode }) {
    const p = usePalette();
    return (
        <View style={{ marginBottom: 16 }}>
            {label ? (
                <T size={12} weight={700} color={p.muted} style={{ marginBottom: 8, marginLeft: 4, letterSpacing: 0.4 }}>
                    {label}
                </T>
            ) : null}
            <View style={[styles.group, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                {children}
            </View>
        </View>
    );
}

function BackAwareScroll({ children }: { children: React.ReactNode }) {
    return (
        <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 34 }}
        >
            {children}
        </ScrollView>
    );
}

// ---------- 通用设置 ----------
const ALL_TABS: { id: string; label: string; icon: IconName }[] = [
    { id: 'album', label: '相册', icon: 'album' },
    { id: 'notes', label: '笔记', icon: 'note' },
    { id: 'music', label: '音乐', icon: 'music' },
    { id: 'drama', label: '追剧', icon: 'tv' },
    { id: 'library', label: '书影', icon: 'library' },
    { id: 'dev', label: '我的开发', icon: 'sparkle' },
];

export function GeneralSettingsPage({
    onBack,
    tabs,
    onChangeTabs,
    onOpenTheme,
    onOpenLanguage,
    onOpenPlugins,
    onOpenSources,
    onOpenTimer,
    onOpenBackup,
    onOpenAbout,
}: {
    onBack: () => void;
    tabs: string[];
    onChangeTabs: (tabs: any[]) => void;
    onOpenTheme: () => void;
    onOpenLanguage: () => void;
    onOpenPlugins: () => void;
    onOpenSources: () => void;
    onOpenTimer: () => void;
    onOpenBackup: () => void;
    onOpenAbout: () => void;
}) {
    const p = usePalette();
    const { mode } = useTheme();
    const { lang } = useLang();
    const themeName = mode === 'system' ? '跟随系统' : mode === 'dark' ? '深色' : '浅色';

    const toggleTab = (id: string) => {
        if (tabs.includes(id)) {
            onChangeTabs(tabs.filter(t => t !== id));
        } else if (tabs.length < 4) {
            onChangeTabs([...tabs, id]);
        } else {
            Alert.alert('最多 4 个', '底部导航除了首页，最多再放 4 个模块。先取消一个再添加。');
        }
    };

    return (
        <Shell title="设置" onBack={onBack}>
            <BackAwareScroll>
                <Group label="外观与语言">
                    <SettingRow icon="palette" iconBg={p.surface2} iconColor={p.ink2} label="主题切换" value={themeName} onPress={onOpenTheme} />
                    <SettingRow icon="globe" iconBg={p.surface2} iconColor={p.ink2} label="语言切换" value={lang === 'en' ? 'English' : '简体中文'} onPress={onOpenLanguage} last />
                </Group>

                <Group label="导航栏">
                    <View style={{ padding: 14 }}>
                        <T size={13} weight="700">底部导航（首页固定，最多再选 4 个）</T>
                        <T size={11.5} color={p.muted} style={{ marginTop: 3 }}>
                            当前已选 {tabs.length} / 4
                        </T>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
                            {ALL_TABS.map(t => {
                                const active = tabs.includes(t.id);
                                return (
                                    <Pressable
                                        key={t.id}
                                        onPress={() => toggleTab(t.id)}
                                        style={[
                                            styles.tabChip,
                                            active
                                                ? { backgroundColor: p.ink, borderColor: p.ink }
                                                : { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line },
                                        ]}
                                    >
                                        <Icon name={t.icon} size={14} color={active ? p.bg : p.muted} />
                                        <T size={12.5} weight={active ? '800' : '600'} color={active ? p.bg : p.muted} style={{ marginLeft: 5 }}>
                                            {t.label}
                                        </T>
                                    </Pressable>
                                );
                            })}
                        </View>
                    </View>
                </Group>

                <Group label="插件">
                    <SettingRow icon="music" iconBg={p.surface2} iconColor={p.ink2} label="音乐插件" hint="管理内置音乐插件与启停开关" onPress={onOpenPlugins} />
                    <SettingRow icon="sliders" iconBg={p.surface2} iconColor={p.ink2} label="追剧插件" hint="B 站公开源，可添加、切换或导入追剧源" onPress={onOpenSources} />
                    <SettingRow icon="timer" iconBg={p.surface2} iconColor={p.ink2} label="定时关闭" hint="到点暂停音乐，不关闭应用" onPress={onOpenTimer} last />
                </Group>

                <Group label="数据">
                    <SettingRow icon="archive" iconBg={p.surface2} iconColor={p.ink2} label="备份与恢复" hint="导出 / 恢复笔记、书影、追剧与设置" onPress={onOpenBackup} last />
                </Group>

                <Group>
                    <SettingRow icon="info" iconBg={p.surface2} iconColor={p.ink2} label="关于 MeFly" value={APP_VERSION_LABEL} onPress={onOpenAbout} last />
                </Group>

                <T size={11.5} color={p.faint} style={{ textAlign: 'center', marginTop: 2 }}>
                    所有开关与选择只保存在本机
                </T>
            </BackAwareScroll>
        </Shell>
    );
}

// ---------- 主题切换：黑白配，无渐变 ----------
export function ThemePage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const { mode, setMode } = useTheme();
    const options: { id: ThemeMode; label: string; hint: string; icon: IconName; previewBg: string; previewCard: string; previewInk: string }[] = [
        { id: 'light', label: '浅色', hint: '白色与浅灰打底，干净明亮', icon: 'sun', previewBg: '#F5F5F2', previewCard: '#FFFFFF', previewInk: '#17181A' },
        { id: 'dark', label: '深色', hint: '深灰黑底，夜里看更安静', icon: 'moon', previewBg: '#0E0F12', previewCard: '#1F2229', previewInk: '#F4F4F1' },
        { id: 'system', label: '跟随系统', hint: '系统切到深色时自动跟随', icon: 'monitor', previewBg: 'split', previewCard: '#FFFFFF', previewInk: '#17181A' },
    ];
    return (
        <Shell title="主题切换" onBack={onBack}>
            <BackAwareScroll>
                {options.map(o => {
                    const active = mode === o.id;
                    return (
                        <Pressable
                            key={o.id}
                            onPress={() => setMode(o.id)}
                            style={[
                                styles.themeCard,
                                {
                                    backgroundColor: p.card,
                                    borderColor: active ? p.ink : (p.cardBorder ?? p.line),
                                    borderWidth: active ? 2 : 1,
                                    ...shadowFor(p),
                                },
                            ]}
                        >
                            <View style={[styles.themePreview, { backgroundColor: o.previewBg === 'split' ? '#0E0F12' : o.previewBg }]}>
                                {o.previewBg === 'split' ? (
                                    <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '50%', backgroundColor: '#F5F5F2' }} />
                                ) : null}
                                <View style={[styles.previewBar, { backgroundColor: o.previewInk, marginLeft: 8 }]} />
                                <View style={[styles.previewBar, { backgroundColor: o.previewInk, opacity: 0.4, width: 34, marginLeft: 8 }]} />
                                <View style={[styles.previewTile, { backgroundColor: o.previewCard }]} />
                                <View style={[styles.previewTile, { backgroundColor: o.previewCard }]} />
                            </View>
                            <View style={{ flex: 1, marginLeft: 13 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                    <Icon name={o.icon} size={18} color={p.ink} />
                                    <T size={15.5} weight="800" style={{ marginLeft: 7 }}>{o.label}</T>
                                </View>
                                <T size={12} color={p.muted} style={{ marginTop: 4 }}>{o.hint}</T>
                            </View>
                            <View
                                style={[
                                    styles.radio,
                                    { borderColor: active ? p.ink : p.line2, backgroundColor: active ? p.ink : 'transparent' },
                                ]}
                            >
                                {active ? <Icon name="check" size={13} color={p.bg} strokeWidth={2.8} /> : null}
                            </View>
                        </Pressable>
                    );
                })}
                <View style={[{ borderRadius: 18, borderWidth: 1, borderColor: p.cardBorder ?? p.line, backgroundColor: p.card, padding: 14, marginTop: 4 }]}>
                    <T size={12} color={p.muted} style={{ lineHeight: 19 }}>
                        主题切换即时生效，并会跟着本地备份一起保存。底部导航始终为深色悬浮样式，不随主题变化。
                    </T>
                </View>
            </BackAwareScroll>
        </Shell>
    );
}

// ---------- 语言切换 ----------
export function LanguagePage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const { lang, setLang } = useLang();
    const options: { id: Lang; label: string; en: string; icon: IconName }[] = [
        { id: 'zh', label: '简体中文', en: 'Simplified Chinese', icon: 'globe' },
        { id: 'en', label: 'English', en: '英语', icon: 'globe' },
    ];
    return (
        <Shell title="语言切换" onBack={onBack}>
            <BackAwareScroll>
                {options.map(o => {
                    const active = lang === o.id;
                    return (
                        <Pressable
                            key={o.id}
                            onPress={() => setLang(o.id)}
                            style={[
                                styles.langCard,
                                {
                                    backgroundColor: p.card,
                                    borderColor: active ? p.ink : (p.cardBorder ?? p.line),
                                    borderWidth: active ? 2 : 1,
                                    ...shadowFor(p),
                                },
                            ]}
                        >
                            <View style={[styles.langIcon, { backgroundColor: p.surface2 }]}>
                                <Icon name={o.icon} size={20} color={p.ink} />
                            </View>
                            <View style={{ flex: 1, marginLeft: 12 }}>
                                <T size={16} weight="800">{o.label}</T>
                                <T size={12} color={p.muted} style={{ marginTop: 2 }}>{o.en}</T>
                            </View>
                            <View
                                style={[
                                    styles.radio,
                                    { borderColor: active ? p.ink : p.line2, backgroundColor: active ? p.ink : 'transparent' },
                                ]}
                            >
                                {active ? <Icon name="check" size={13} color={p.bg} strokeWidth={2.8} /> : null}
                            </View>
                        </Pressable>
                    );
                })}
                <View style={{ borderRadius: 18, borderWidth: 1, borderColor: p.cardBorder ?? p.line, backgroundColor: p.card, padding: 14, marginTop: 4 }}>
                    <T size={12} color={p.muted} style={{ lineHeight: 19 }}>
                        当前版本先覆盖底部导航、首页与设置类页面的标题；英文模式下其余内容仍保留中文。后续版本会继续补齐。
                    </T>
                </View>
            </BackAwareScroll>
        </Shell>
    );
}

// ---------- 定时关闭 ----------
export function TimerPage({ onBack, fromHome }: { onBack: () => void; fromHome?: boolean }) {
    const p = usePalette();
    const schedule = useSleepSchedule();
    const remaining = useSleepRemainingSeconds();
    const waitCurrent = useConfig('sleepTimer.waitForCurrentEnd') ?? true;
    const [selected, setSelected] = useState(30);
    const [custom, setCustom] = useState('');
    const active = schedule.kind !== 'off';

    const fmt = (sec: number | null) => {
        if (sec == null) return '00:00:00';
        const s = Math.max(0, sec);
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const r = s % 60;
        const z = (n: number) => String(n).padStart(2, '0');
        return `${z(h)}:${z(m)}:${z(r)}`;
    };

    const start = (mins: number) => {
        const m = Math.round(mins);
        if (!Number.isFinite(m) || m < 1 || m > 720) {
            Alert.alert('时长不对', '请输入 1–720 之间的整数分钟。');
            return;
        }
        sleepTimer.start(m);
        sleepTimer.rememberCustomMinutes(m);
    };

    const applyCustom = () => {
        const m = Number(custom.trim());
        if (!Number.isFinite(m) || m < 1 || m > 720) {
            Alert.alert('时长不对', '请输入 1–720 之间的整数分钟。');
            return;
        }
        setSelected(m);
        start(m);
        setCustom('');
    };

    const body = (
            <BackAwareScroll>
                <View style={[styles.timerCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                    <View style={[styles.timerIcon, { backgroundColor: active ? p.ink : p.surface2 }]}>
                        <Icon name="timer" size={26} color={active ? p.bg : p.muted} />
                    </View>
                    <T size={12.5} color={p.muted} style={{ marginTop: 12 }}>
                        {schedule.kind === 'awaitingCurrentEnd' ? '当前这首播完就停' : active ? '距离暂停播放还有' : '定时关闭未开启'}
                    </T>
                    <T size={36} weight="800" style={{ letterSpacing: 1, marginTop: 4, fontVariant: ['tabular-nums'] }}>
                        {schedule.kind === 'awaitingCurrentEnd' ? '等待曲终' : active ? fmt(remaining) : '--:--:--'}
                    </T>
                    <T size={11.5} color={p.faint} style={{ marginTop: 6 }}>
                        到点只暂停音乐，不会关闭应用
                    </T>
                </View>

                <T size={13} weight="700" color={p.muted} style={{ marginBottom: 8, marginLeft: 4 }}>选择时长（分钟）</T>
                <View style={styles.durationRow}>
                    {[15, 30, 60, 90].map(m => {
                        const isSel = selected === m;
                        return (
                            <Pressable
                                key={m}
                                onPress={() => setSelected(m)}
                                style={[
                                    styles.durationChip,
                                    isSel
                                        ? { backgroundColor: p.ink, borderColor: p.ink }
                                        : { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line },
                                ]}
                            >
                                <T size={14} weight="800" color={isSel ? p.bg : p.ink}>{m}</T>
                            </Pressable>
                        );
                    })}
                </View>

                <View style={[styles.group, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, padding: 13, marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                    <TextInput
                        value={custom}
                        onChangeText={setCustom}
                        placeholder="自定义分钟（1–720）"
                        placeholderTextColor={p.faint}
                        keyboardType="number-pad"
                        style={[styles.customInput, { color: p.ink, backgroundColor: p.surface2 }]}
                    />
                    <Pressable onPress={applyCustom} style={[styles.customBtn, { backgroundColor: p.ink }]}>
                        <T size={12.5} weight="700" color={p.bg}>设定</T>
                    </Pressable>
                </View>

                <PrimaryButton
                    label={active ? '重新计时' : '开始定时关闭'}
                    icon="timer"
                    tone="dark"
                    onPress={() => start(selected)}
                    style={{ marginTop: 14 }}
                />
                {active ? (
                    <PrimaryButton
                        label="取消定时"
                        icon="close"
                        tone="soft"
                        onPress={() => sleepTimer.cancel()}
                        style={{ marginTop: 9 }}
                    />
                ) : null}

                <View style={[styles.group, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, marginTop: 16, paddingHorizontal: 14 }]}>
                    <SettingRow
                        icon="music"
                        iconBg={p.purpleSoft}
                        iconColor={p.purple}
                        label="播完当前这首再停"
                        hint="关闭时到点立即暂停"
                        last
                        right={
                            <Switch
                                value={waitCurrent}
                                onValueChange={v => sleepTimer.setWaitForCurrentEnd(v)}
                                trackColor={{ false: p.line2, true: p.ink }}
                                thumbColor="#FFFFFF"
                                ios_backgroundColor={p.line2}
                            />
                        }
                    />
                </View>
            </BackAwareScroll>
    );

    if (fromHome) {
        return (
            <SafeAreaView style={{ flex: 1, backgroundColor: p.screenBg }} edges={['top', 'bottom']}>
                <HomeTopBar onBack={onBack} />
                <HomePageTitle title="定时关闭" style={{ paddingBottom: 8 }} />
                {body}
            </SafeAreaView>
        );
    }
    return (
        <Shell title="定时关闭" onBack={onBack}>
            {body}
        </Shell>
    );
}

// ---------- 备份与恢复 ----------
export function BackupPage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const [busy, setBusy] = useState<'export' | 'import' | null>(null);
    const [status, setStatus] = useState<string | null>(null);
    const [, setLastSummary] = useState<RestoreSummary | null>(null);

    const doExport = async () => {
        if (busy) return;
        setBusy('export');
        setStatus(null);
        try {
            const res = await exportMeFlyBackup();
            const kb = Math.max(1, Math.round(res.size / 1024));
            setStatus(
                res.savedToDownloads
                    ? `已导出到系统「下载」目录：${res.name}（${kb} KB）。可在文件管理 → 下载里找到它，换设备或重装时在下方「从文件恢复」选择这个文件。`
                    : `已生成 ${res.name}（${kb} KB），可在系统分享面板里保存到文件或发给其他设备。`,
            );
        } catch (e) {
            Alert.alert('导出失败', e instanceof Error ? e.message : '请稍后重试');
        } finally {
            setBusy(null);
        }
    };

    const doImport = async () => {
        if (busy) return;
        setStatus(null);
        try {
            const picked = await pickMeFlyBackup();
            if (!picked) return;
            const { payload, fileName } = picked;
            const notes = Array.isArray(payload.data.notes) ? payload.data.notes.length : 0;
            const libs = Array.isArray(payload.data.library_items) ? payload.data.library_items.length : 0;
            Alert.alert(
                '确认恢复？',
                `将用「${fileName}」覆盖本机的笔记（${notes} 条）、书影评价（${libs} 条）、追剧进度与设置，并恢复备份里的音乐数据。相册与本地音视频不会被改动。`,
                [
                    { text: '取消', style: 'cancel' },
                    {
                        text: '确认恢复',
                        style: 'destructive',
                        onPress: async () => {
                            setBusy('import');
                            try {
                                const summary = await restoreMeFlyBackup(payload);
                                setLastSummary(summary);
                                setStatus(
                                    `恢复完成：笔记 ${summary.notes} 条、书影 ${summary.library} 条、追剧 ${summary.drama} 条、追剧收藏 ${summary.favorites} 条、设置 ${summary.settings} 项${summary.musicRestored ? '，音乐数据已恢复' : summary.musicMessage ? `（${summary.musicMessage}）` : ''}。主题与语言重启后完全生效。`,
                                );
                            } catch (e) {
                                Alert.alert('恢复失败', e instanceof Error ? e.message : '文件无法读取或写入失败');
                            } finally {
                                setBusy(null);
                            }
                        },
                    },
                ],
            );
        } catch (e) {
            Alert.alert('无法读取备份', e instanceof Error ? e.message : '请选择 MeFly 导出的 JSON 备份文件');
        }
    };

    return (
        <Shell title="备份与恢复" onBack={onBack}>
            <BackAwareScroll>
                <View style={[styles.backupHero, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                    <View style={[styles.backupIcon, { backgroundColor: p.surface2 }]}>
                        <Icon name="archive" size={28} color={p.ink} />
                    </View>
                    <T size={17} weight="800" style={{ marginTop: 10 }}>本地文件备份</T>
                    <T size={12.5} color={p.muted} style={{ marginTop: 5, textAlign: 'center', lineHeight: 19 }}>
                        导出一个 JSON 文件，换设备或重装时从文件恢复。
                    </T>
                </View>

                <Group label="备份包含">
                    <View style={{ paddingHorizontal: 14, paddingVertical: 6 }}>
                        {[
                            '笔记与分类',
                            '影评、书评与评分',
                            '追剧观看进度',
                            '歌单、收藏与音乐设置',
                            'MeFly 主题、导航、定时关闭等设置',
                        ].map((t, i, arr) => (
                            <View
                                key={t}
                                style={[
                                    styles.checkRow,
                                    i < arr.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.line },
                                ]}
                            >
                                <View style={[styles.checkDot, { backgroundColor: p.ink }]}>
                                    <Icon name="check" size={11} color={p.bg} strokeWidth={3} />
                                </View>
                                <T size={13.5} style={{ marginLeft: 9 }}>{t}</T>
                            </View>
                        ))}
                    </View>
                </Group>

                <Group label="不包含">
                    <View style={{ paddingHorizontal: 14, paddingVertical: 6 }}>
                        {['相册里的照片与视频', '本地音乐、下载视频等媒体文件'].map((t, i, arr) => (
                            <View
                                key={t}
                                style={[
                                    styles.checkRow,
                                    i < arr.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.line },
                                ]}
                            >
                                <View style={[styles.checkDot, { backgroundColor: p.surface2 }]}>
                                    <Icon name="close" size={11} color={p.muted} strokeWidth={2.6} />
                                </View>
                                <T size={13.5} color={p.muted} style={{ marginLeft: 9 }}>{t}</T>
                            </View>
                        ))}
                    </View>
                </Group>

                <PrimaryButton
                    label={busy === 'export' ? '正在导出…' : '导出备份'}
                    icon="download"
                    tone="dark"
                    disabled={!!busy}
                    onPress={() => void doExport()}
                />
                <PrimaryButton
                    label={busy === 'import' ? '正在读取…' : '从文件恢复'}
                    icon="archive"
                    tone="soft"
                    disabled={!!busy}
                    onPress={() => void doImport()}
                    style={{ marginTop: 9 }}
                />

                {busy ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 14 }}>
                        <ActivityIndicator color={p.muted} />
                        <T size={12} color={p.muted} style={{ marginLeft: 8 }}>处理中，请稍候…</T>
                    </View>
                ) : null}
                {status ? (
                    <View style={[styles.statusCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                        <Icon name="info" size={16} color={p.muted} />
                        <T size={12.5} color={p.ink2} style={{ flex: 1, marginLeft: 8, lineHeight: 19 }}>{status}</T>
                    </View>
                ) : null}
                <T size={11.5} color={p.faint} style={{ textAlign: 'center', marginTop: 12, lineHeight: 18 }}>
                    恢复前会再次弹窗确认；恢复覆盖当前 MeFly 数据，但不会动相册文件。
                </T>
            </BackAwareScroll>
        </Shell>
    );
}

// ---------- 追剧插件（只管理追剧源；音乐插件直接进内置插件管理） ----------
export function SourcesPage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const [sources, setSources] = useState<DramaSource[]>(() => loadDramaSources());
    const [activeId, setActiveId] = useState<string>(() => getActiveDramaSourceId());
    const [addOpen, setAddOpen] = useState(false);
    const [mode, setMode] = useState<'single' | 'batch'>('single');
    const [name, setName] = useState('');
    const [api, setApi] = useState('');
    const [batch, setBatch] = useState('');
    const [testing, setTesting] = useState(false);

    const sync = () => {
        setSources(loadDramaSources());
        setActiveId(getActiveDramaSourceId());
    };

    const switchActive = (id: string) => {
        setActiveDramaSourceId(id);
        setActiveId(id);
    };

    const removeSource = (s: DramaSource) => {
        if (sources.length <= 1) {
            Alert.alert('至少保留一个源', '删掉最后一个追剧源就没法看剧了，可以先添加一个新的再删。');
            return;
        }
        Alert.alert('删除追剧源', `确定删除「${s.name}」吗？已有的观看记录不会删除。`, [
            { text: '取消', style: 'cancel' },
            {
                text: '删除',
                style: 'destructive',
                onPress: () => {
                    const next = sources.filter(x => x.id !== s.id);
                    saveDramaSources(next);
                    if (activeId === s.id) {
                        setActiveDramaSourceId(next[0]!.id);
                    }
                    sync();
                },
            },
        ]);
    };

    const restoreDefaults = () => {
        const next = [...sources];
        for (const d of DEFAULT_DRAMA_SOURCES) {
            if (!next.some(x => x.id === d.id)) next.push({ ...d });
        }
        saveDramaSources(next);
        sync();
    };

    const addCms = (src: DramaSource) => {
        const next = [...sources, src];
        saveDramaSources(next);
        sync();
    };

    const submitSingle = async () => {
        const nm = name.trim();
        const normalized = normalizeSourceApi(api);
        if (!nm) {
            Alert.alert('还差名称', '给这个追剧源起个名字，方便在追剧页切换。');
            return;
        }
        if (!normalized || !/^https?:\/\//i.test(normalized)) {
            Alert.alert('地址不对', '请填写苹果 CMS JSON 采集接口地址，以 http:// 或 https:// 开头。');
            return;
        }
        if (sources.some(s => s.kind === 'cms' && normalizeSourceApi(s.api ?? '') === normalized)) {
            Alert.alert('已经有这个源', '这个接口地址已经在追剧源列表里了。');
            return;
        }
        setTesting(true);
        try {
            const probe = await testCmsSource(normalized);
            const src = makeCmsSource(nm, normalized);
            src.desc = `${probe.count > 0 ? `连接成功 · 最新 ${probe.count} 条` : '连接成功'}${probe.sample ? ` · 样例：${probe.sample}` : ''}`;
            addCms(src);
            setAddOpen(false);
            setName('');
            setApi('');
            setMode('single');
        } catch (e) {
            const msg = e instanceof Error ? e.message : '测试失败';
            Alert.alert('接口测试没通过', msg, [
                { text: '取消', style: 'cancel' },
                {
                    text: '仍然添加',
                    onPress: () => {
                        addCms(makeCmsSource(nm, normalized));
                        setAddOpen(false);
                        setName('');
                        setApi('');
                    },
                },
            ]);
        } finally {
            setTesting(false);
        }
    };

    const submitBatch = () => {
        const lines = batch
            .split(/\r?\n/)
            .map(l => l.trim())
            .filter(Boolean);
        if (lines.length === 0) {
            Alert.alert('还没有内容', '每行粘贴一个源，格式：名称,接口地址');
            return;
        }
        const next = [...sources];
        let added = 0;
        let skipped = 0;
        for (const line of lines) {
            const parts = line.split(/[|,，\t]+/).map(s => s.trim()).filter(Boolean);
            let nm = '';
            let url = '';
            if (parts.length >= 2) {
                nm = parts[0]!;
                url = parts.slice(1).join('');
            } else {
                url = parts[0] ?? '';
            }
            if (!/^https?:\/\//i.test(url)) {
                skipped += 1;
                continue;
            }
            const normalized = normalizeSourceApi(url);
            if (next.some(s => s.kind === 'cms' && normalizeSourceApi(s.api ?? '') === normalized)) {
                skipped += 1;
                continue;
            }
            next.push(makeCmsSource(nm, normalized));
            added += 1;
        }
        if (added === 0) {
            Alert.alert('没有可导入的源', '每行格式应为：名称,https://example.com/api.php/provide/vod/');
            return;
        }
        saveDramaSources(next);
        sync();
        setBatch('');
        setAddOpen(false);
        Alert.alert('导入完成', `新增 ${added} 个追剧源${skipped > 0 ? `，跳过 ${skipped} 行（重复或格式不对）` : ''}。`);
    };

    return (
        <Shell title="追剧插件" onBack={onBack}>
            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 34 }}
                keyboardShouldPersistTaps="handled"
            >
                <T size={12.5} color={p.muted} style={{ marginBottom: 12, lineHeight: 19 }}>
                    这里只管理追剧源，音乐插件已独立到设置里的「音乐插件」。追剧源可以随时切换，失效时添加或导入新的。
                </T>

                <View style={[styles.srcSectionHead, { marginTop: 4 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                        <Icon name="tv" size={16} color={p.ink2} />
                        <T size={15} weight="800">追剧源</T>
                        <T size={11} color={p.faint}>{sources.length} 个</T>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Pressable onPress={restoreDefaults} hitSlop={6}>
                            <T size={11.5} weight="600" color={p.muted}>恢复默认</T>
                        </Pressable>
                        <Pressable
                            onPress={() => {
                                setMode('single');
                                setAddOpen(true);
                            }}
                            style={[styles.addSourceBtn, { backgroundColor: p.ink }]}
                        >
                            <Icon name="plus" size={13} color={p.bg} />
                            <T size={11.5} weight="800" color={p.bg} style={{ marginLeft: 4 }}>添加</T>
                        </Pressable>
                    </View>
                </View>
                <T size={11.5} color={p.muted} style={{ marginBottom: 10, lineHeight: 18 }}>
                    点一下某个源即可设为当前追剧源；在追剧页顶部也能直接切换。支持苹果 CMS v10 JSON 接口，失效就换一个或导入新的。
                </T>
                <View style={{ gap: 9 }}>
                    {sources.map(s => {
                        const active = s.id === activeId;
                        return (
                            <Pressable
                                key={s.id}
                                onPress={() => switchActive(s.id)}
                                style={[
                                    styles.dramaSourceRow,
                                    {
                                        backgroundColor: p.card,
                                        borderColor: active ? p.ink : (p.cardBorder ?? p.line),
                                        borderWidth: active ? 1.5 : 1,
                                    },
                                ]}
                            >
                                <View style={[styles.sourceIcon, { backgroundColor: active ? p.ink : p.surface2 }]}>
                                    <Icon name={s.kind === 'bili' ? 'tv' : 'film'} size={20} color={active ? p.bg : p.ink2} />
                                </View>
                                <View style={{ flex: 1, marginLeft: 11 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                        <T size={14.5} weight="800" numberOfLines={1} style={{ flexShrink: 1 }}>{s.name}</T>
                                        {active ? (
                                            <View style={[styles.activeTag, { backgroundColor: p.ink }]}>
                                                <T size={9.5} weight="800" color={p.bg}>使用中</T>
                                            </View>
                                        ) : null}
                                        {!s.builtin ? (
                                            <View style={[styles.activeTag, { backgroundColor: p.surface2 }]}>
                                                <T size={9.5} weight="700" color={p.muted}>自定义</T>
                                            </View>
                                        ) : null}
                                    </View>
                                    <T size={11} color={p.muted} numberOfLines={1} style={{ marginTop: 2 }}>
                                        {s.kind === 'bili' ? '公开视频与番剧 · 支持弹幕' : s.api}
                                    </T>
                                    {s.desc && s.kind === 'cms' ? (
                                        <T size={10.5} color={p.faint} numberOfLines={1} style={{ marginTop: 1 }}>{s.desc}</T>
                                    ) : null}
                                </View>
                                <Pressable onPress={() => removeSource(s)} hitSlop={8} style={styles.srcDelete}>
                                    <Icon name="trash" size={16} color={p.muted} />
                                </Pressable>
                            </Pressable>
                        );
                    })}
                </View>

                <View style={[styles.noteCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, marginTop: 14 }]}>
                    <Icon name="info" size={16} color={p.muted} />
                    <T size={12} color={p.muted} style={{ flex: 1, marginLeft: 8, lineHeight: 19 }}>
                        内置 B站公开源开箱可用；也可以在 GitHub 等公开渠道找苹果 CMS 采集接口，用「添加 / 批量导入」放进来。
                    </T>
                </View>
            </ScrollView>

            <Modal visible={addOpen} transparent animationType="slide" onRequestClose={() => setAddOpen(false)}>
                <View style={[styles.srcModalMask, { backgroundColor: p.scrim }]}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => setAddOpen(false)} />
                    <SafeAreaView style={[styles.srcModal, { backgroundColor: sheetBgOf(p) }]} edges={['bottom']}>
                        <View style={styles.srcModalHead}>
                            <T size={18} weight="800">添加追剧源</T>
                            <Pressable onPress={() => setAddOpen(false)} style={[styles.sheetCloseBtn, { backgroundColor: p.surface2 }]}>
                                <Icon name="close" size={17} color={p.ink2} />
                            </Pressable>
                        </View>
                        <View style={[styles.srcModeRow, { backgroundColor: p.surface2 }]}>
                            {(
                                [
                                    { id: 'single' as const, label: '单个添加' },
                                    { id: 'batch' as const, label: '批量导入' },
                                ]
                            ).map(m => {
                                const active = mode === m.id;
                                return (
                                    <Pressable
                                        key={m.id}
                                        onPress={() => setMode(m.id)}
                                        style={[styles.srcModeBtn, active && { backgroundColor: p.card, ...shadowFor(p) }]}
                                    >
                                        <T size={12.5} weight={active ? '800' : '600'} color={active ? p.ink : p.muted}>{m.label}</T>
                                    </Pressable>
                                );
                            })}
                        </View>
                        {mode === 'single' ? (
                            <>
                                <T size={11.5} weight={700} color={p.muted} style={styles.srcLabel}>名称</T>
                                <TextInput
                                    value={name}
                                    onChangeText={setName}
                                    placeholder="例如：某某资源"
                                    placeholderTextColor={p.faint}
                                    style={[styles.srcInput, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, color: p.ink }]}
                                />
                                <T size={11.5} weight={700} color={p.muted} style={styles.srcLabel}>苹果 CMS JSON 接口地址</T>
                                <TextInput
                                    value={api}
                                    onChangeText={setApi}
                                    placeholder="https://example.com/api.php/provide/vod/"
                                    placeholderTextColor={p.faint}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    style={[styles.srcInput, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, color: p.ink }]}
                                />
                                <T size={10.5} color={p.faint} style={{ marginTop: 7, lineHeight: 16 }}>
                                    会先拉取一次列表测试连接；失败也可以选择仍然添加。不填 ?ac=detail 之类的参数，App 会自动拼接。
                                </T>
                                <Pressable
                                    onPress={() => void submitSingle()}
                                    disabled={testing}
                                    style={[styles.srcPrimary, { backgroundColor: p.ink, opacity: testing ? 0.6 : 1 }]}
                                >
                                    {testing ? (
                                        <ActivityIndicator size="small" color={p.bg} />
                                    ) : (
                                        <Icon name="plus" size={15} color={p.bg} />
                                    )}
                                    <T size={13.5} weight="800" color={p.bg} style={{ marginLeft: 6 }}>
                                        {testing ? '正在测试接口…' : '测试并添加'}
                                    </T>
                                </Pressable>
                            </>
                        ) : (
                            <>
                                <T size={11.5} weight={700} color={p.muted} style={styles.srcLabel}>每行一个：名称,接口地址</T>
                                <TextInput
                                    value={batch}
                                    onChangeText={setBatch}
                                    placeholder={'示例资源,https://example.com/api.php/provide/vod/'}
                                    placeholderTextColor={p.faint}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    multiline
                                    textAlignVertical="top"
                                    style={[styles.srcInput, styles.srcTextarea, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, color: p.ink }]}
                                />
                                <T size={10.5} color={p.faint} style={{ marginTop: 7, lineHeight: 16 }}>
                                    也可以直接粘贴从 GitHub / 源站复制的苹果 CMS 采集接口列表；重复的地址会自动跳过。
                                </T>
                                <Pressable onPress={submitBatch} style={[styles.srcPrimary, { backgroundColor: p.ink }]}>
                                    <Icon name="download" size={15} color={p.bg} />
                                    <T size={13.5} weight="800" color={p.bg} style={{ marginLeft: 6 }}>导入这些源</T>
                                </Pressable>
                            </>
                        )}
                    </SafeAreaView>
                </View>
            </Modal>
        </Shell>
    );
}


const styles = StyleSheet.create({
    group: { borderRadius: 20, borderWidth: 1, paddingHorizontal: 14 },
    tabChip: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        borderWidth: 1,
        paddingHorizontal: 12,
        paddingVertical: 8,
    },
    themeCard: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 22,
        padding: 13,
        marginBottom: 11,
    },
    themePreview: {
        width: 76,
        height: 92,
        borderRadius: 14,
        overflow: 'hidden',
        paddingTop: 11,
    },
    previewBar: { height: 6, width: 42, borderRadius: 3, marginBottom: 7, opacity: 0.85 },
    previewTile: { width: 60, height: 18, borderRadius: 6, marginLeft: 8, marginBottom: 6, opacity: 0.96 },
    radio: {
        width: 24,
        height: 24,
        borderRadius: 12,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    langCard: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 22,
        padding: 14,
        marginBottom: 11,
    },
    langIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    timerCard: {
        alignItems: 'center',
        borderRadius: 24,
        borderWidth: 1,
        paddingVertical: 24,
        paddingHorizontal: 18,
        marginBottom: 18,
    },
    timerIcon: { width: 58, height: 58, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    durationRow: { flexDirection: 'row', gap: 9 },
    durationChip: {
        flex: 1,
        alignItems: 'center',
        paddingVertical: 12,
        borderRadius: 16,
        borderWidth: 1,
    },
    customInput: { flex: 1, borderRadius: 13, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
    customBtn: { borderRadius: 13, paddingHorizontal: 16, paddingVertical: 11 },
    backupHero: { alignItems: 'center', borderRadius: 24, borderWidth: 1, paddingVertical: 24, paddingHorizontal: 20, marginBottom: 16 },
    backupIcon: { width: 62, height: 62, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
    checkRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
    checkDot: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    statusCard: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 16, borderWidth: 1, padding: 12, marginTop: 12 },
    pluginRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, borderWidth: 1, padding: 12 },
    pluginIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    sourceRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, borderWidth: 1, padding: 12 },
    sourceIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    noteCard: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 18, borderWidth: 1, padding: 13, marginTop: 14 },
    emptyBox: { alignItems: 'center', borderRadius: 20, borderWidth: 1, padding: 24 },
    aboutHero: { alignItems: 'center', borderRadius: 26, borderWidth: 1, paddingVertical: 24, marginBottom: 12 },
    aboutIcon: { width: 86, height: 86, borderRadius: 24 },
    versionPill: { borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4, marginTop: 8 },
    devCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 22, borderWidth: 1, padding: 13 },
    devAvatar: { width: 54, height: 54, borderRadius: 18 },
    devTag: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
    wordsCard: { borderRadius: 22, borderWidth: 1, padding: 16, marginTop: 10 },
    quoteMark: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    socialBtn: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, padding: 10 },
    socialIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
    logCard: { borderRadius: 22, borderWidth: 1, padding: 15 },
    logVersion: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
    qrSheet: {
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        paddingHorizontal: 18,
        paddingTop: 14,
    },
    srcSectionHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 9,
        marginTop: 16,
    },
    addSourceBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        paddingHorizontal: 11,
        paddingVertical: 6,
    },
    dramaSourceRow: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 20,
        padding: 12,
    },
    activeTag: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3 },
    srcDelete: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
    srcModalMask: { flex: 1, justifyContent: 'flex-end' },
    srcModal: {
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        paddingHorizontal: 18,
        paddingTop: 16,
        paddingBottom: 18,
    },
    srcModalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    sheetCloseBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    srcModeRow: { flexDirection: 'row', borderRadius: 14, padding: 4, marginBottom: 6 },
    srcModeBtn: { flex: 1, alignItems: 'center', borderRadius: 11, paddingVertical: 8 },
    srcLabel: { marginTop: 12, marginBottom: 6, marginLeft: 3 },
    srcInput: {
        borderRadius: 14,
        borderWidth: 1,
        paddingHorizontal: 13,
        paddingVertical: 11,
        fontSize: 13.5,
    },
    srcTextarea: { minHeight: 120 },
    srcPrimary: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 15,
        paddingVertical: 14,
        marginTop: 16,
    },
});