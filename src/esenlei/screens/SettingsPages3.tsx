import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import {
    Alert,
    DeviceEventEmitter,
    Image,
    Linking,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    useWindowDimensions,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { showToast } from '@/components/overlay';
import { appUpdate } from '@/core/appUpdate';
import { officialLinks } from '@/utils/officialLinks';
import { showActionSheetPanel } from '@/widgets/overlays/ActionSheetPanel';
import { showAppUpdateDialog } from '@/widgets/overlays/AppUpdateDialog';

import { IMG } from '../assets';
import { getBiliAuth } from '../biliAuth';
import { useDbVersion } from '../db';
import {
    HOME_COMPONENTS_EVENT,
    loadHomeComponents,
    setHomeComponentVisible,
    type HomeComponents,
} from '../homeComponents';
import { useLang, type Lang } from '../i18n';
import { Icon, type IconName } from '../icons';
import {
    paletteFor,
    shadowFor,
    THEME_DEFS,
    THEME_SECTIONS,
    usePalette,
    useTheme,
    type ResolvedThemeId,
    type ThemeId,
} from '../theme';
import { themeToolColor, toolTileStyle } from '../themeIcons';
import { TOOL_META, ToolGlyph, ToolIconTile } from '../toolbox';
import {
    loadToolboxCols,
    loadToolboxPrefs,
    loadToolboxRows,
    saveToolboxCols,
    saveToolboxPrefs,
    saveToolboxRows,
    TOOLBOX_COL_OPTIONS,
    type HomeToolId,
    type ToolboxCols,
    type ToolboxPrefs,
    type ToolboxRows,
} from '../toolboxPrefs';
import { Segmented, SettingRow, SubHeader, T } from '../ui';
import { APP_VERSION_LABEL, RELEASE_NOTES } from '../version';


function themeLabel(id: ThemeId): string {
    return THEME_DEFS[id]?.name ?? '浅色';
}

function Shell({ title, onBack, right, children }: { title: string; onBack: () => void; right?: React.ReactNode; children: React.ReactNode }) {
    const p = usePalette();
    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: p.screenBg }} edges={['top', 'bottom']}>
            <SubHeader title={title} onBack={onBack} right={right} />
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
            <View style={[styles.group, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>{children}</View>
        </View>
    );
}
function Body({ children }: { children: React.ReactNode }) {
    return (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 34 }}>
            {children}
        </ScrollView>
    );
}

const NAV_TABS: { id: string; label: string; icon: IconName }[] = [
    { id: 'album', label: '相册', icon: 'album' },
    { id: 'notes', label: '笔记', icon: 'note' },
    { id: 'music', label: '音乐', icon: 'music' },
    { id: 'drama', label: '追剧', icon: 'tv' },
    { id: 'library', label: '书影', icon: 'library' },
    { id: 'novel', label: '看小说', icon: 'book' },
];

export function GeneralSettingsPage({
    onBack,
    tabs,
    onChangeTabs,
    onOpenTheme,
    onOpenLanguage,
    onOpenDramaConfig,
    onOpenMusicConfig,
    onOpenNovelConfig,
    onOpenToolboxLayout,
    onOpenHomeComponents,
    onOpenTimer,
    onOpenBackup,
    onOpenManual,
    onOpenAbout,
}: {
    onBack: () => void;
    tabs: string[];
    onChangeTabs: (tabs: any[]) => void;
    onOpenTheme: () => void;
    onOpenLanguage: () => void;
    onOpenDramaConfig: () => void;
    onOpenMusicConfig: () => void;
    onOpenNovelConfig: () => void;
    onOpenToolboxLayout: () => void;
    onOpenHomeComponents: () => void;
    onOpenTimer: () => void;
    onOpenBackup: () => void;
    onOpenManual: () => void;
    onOpenAbout: () => void;
}) {
    const p = usePalette();
    const { themeId } = useTheme();
    const { lang } = useLang();
    const dbVer = useDbVersion();
    const rows = useMemo(() => loadToolboxRows(), [dbVer]);
    const bili = useMemo(() => getBiliAuth(), [dbVer]);
    const rowsLabel = rows === 'double' ? '双行' : '单行';
    const [components, setComponents] = useState<HomeComponents>(() => loadHomeComponents());
    const enabledComponentCount = Object.values(components).filter(Boolean).length;

    useEffect(() => {
        const sync = () => setComponents(loadHomeComponents());
        const sub = DeviceEventEmitter.addListener(HOME_COMPONENTS_EVENT, sync);
        return () => sub.remove();
    }, []);

    const moveTab = (index: number, dir: -1 | 1) => {
        const target = index + dir;
        if (target < 0 || target >= tabs.length) return;
        const next = [...tabs];
        const from = next[index];
        const to = next[target];
        if (from === undefined || to === undefined) return;
        next[index] = to;
        next[target] = from;
        onChangeTabs(next);
    };
    const removeTab = (id: string) => {
        onChangeTabs(tabs.filter(t => t !== id));
    };
    const addTab = (id: string) => {
        if (tabs.includes(id)) return;
        if (tabs.length >= 4) {
            Alert.alert('最多 4 个', '底部导航除了首页，最多再放 4 个模块。先移除一个再添加。');
            return;
        }
        onChangeTabs([...tabs, id]);
    };
    const availableTabs = NAV_TABS.filter(t => !tabs.includes(t.id));

    return (
        <Shell title="通用设置" onBack={onBack}>
            <Body>
                <Group label="外观与语言">
                    <SettingRow icon="palette" label="主题" value={themeLabel(themeId)} onPress={onOpenTheme} />
                    <SettingRow icon="globe" label="语言" value={lang === 'en' ? 'English' : '简体中文'} onPress={onOpenLanguage} last />
                </Group>

                <Group label="源配置">
                    <SettingRow
                        icon="tv"
                        label="追剧配置"
                        value={bili?.isLogin ? `已登录 ${bili.uname || ''}`.trim() : 'B站未登录'}
                        onPress={onOpenDramaConfig}
                    />
                    <SettingRow
                        icon="music"
                        label="音乐配置"
                        onPress={onOpenMusicConfig}
                    />
                    <SettingRow
                        icon="book"
                        label="小说配置"
                        onPress={onOpenNovelConfig}
                        last
                    />
                </Group>

                <Group label="首页与工具箱">
                    <SettingRow icon="grid" label="工具箱布局" value={rowsLabel} onPress={onOpenToolboxLayout} />
                    <SettingRow
                        icon="sliders"
                        label="组件管理"
                        badge="新增"
                        value={`${enabledComponentCount} 个组件`}
                        onPress={onOpenHomeComponents}
                        last
                    />
                </Group>

                <Group label="底部导航">
                    <View style={{ padding: 14 }}>
                        <T size={11.5} color={p.muted} style={{ marginBottom: 10 }}>
                            首页固定在第一个，其余模块可调整顺序、移除或继续添加，最多 4 个
                        </T>
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                paddingVertical: 9,
                                paddingHorizontal: 10,
                                borderRadius: 14,
                                backgroundColor: p.surface2,
                                borderWidth: 1,
                                borderColor: p.cardBorder ?? p.line,
                            }}
                        >
                            <Icon name="home" size={15} color={p.muted} />
                            <T size={13.5} weight="700" color={p.ink} style={{ flex: 1, marginLeft: 8 }}>首页</T>
                            <T size={10.5} weight="600" color={p.faint}>固定</T>
                        </View>
                        {tabs.map((id, index) => {
                            const meta = NAV_TABS.find(item => item.id === id);
                            if (!meta) return null;
                            return (
                                <View
                                    key={id}
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        paddingVertical: 7,
                                        paddingHorizontal: 10,
                                        marginTop: 8,
                                        borderRadius: 14,
                                        backgroundColor: p.surface2,
                                        borderWidth: 1,
                                        borderColor: p.cardBorder ?? p.line,
                                    }}
                                >
                                    <Icon name={meta.icon} size={15} color={p.ink2} />
                                    <T size={13.5} weight="700" color={p.ink} style={{ flex: 1, marginLeft: 8 }}>{meta.label}</T>
                                    <Pressable
                                        onPress={() => moveTab(index, -1)}
                                        disabled={index === 0}
                                        style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 9, backgroundColor: p.card, opacity: index === 0 ? 0.35 : 1 }}
                                    >
                                        <T size={11} weight="700" color={p.ink2}>上移</T>
                                    </Pressable>
                                    <Pressable
                                        onPress={() => moveTab(index, 1)}
                                        disabled={index === tabs.length - 1}
                                        style={{ paddingHorizontal: 9, paddingVertical: 5, borderRadius: 9, backgroundColor: p.card, marginLeft: 6, opacity: index === tabs.length - 1 ? 0.35 : 1 }}
                                    >
                                        <T size={11} weight="700" color={p.ink2}>下移</T>
                                    </Pressable>
                                    <Pressable
                                        onPress={() => removeTab(id)}
                                        hitSlop={6}
                                        style={{ paddingHorizontal: 7, paddingVertical: 5, marginLeft: 6, borderRadius: 9, backgroundColor: p.card }}
                                    >
                                        <Icon name="close" size={13} color={p.muted} />
                                    </Pressable>
                                </View>
                            );
                        })}
                        <T size={11.5} color={p.muted} style={{ marginTop: 14, marginBottom: 8 }}>添加模块</T>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                            {availableTabs.map(t => (
                                <Pressable
                                    key={t.id}
                                    onPress={() => addTab(t.id)}
                                    style={[
                                        styles.chip,
                                        { backgroundColor: p.surface2, borderColor: p.cardBorder ?? p.line },
                                    ]}
                                >
                                    <Icon name="plus" size={13} color={p.muted} />
                                    <T size={12.5} weight="600" color={p.muted} style={{ marginLeft: 4 }}>
                                        {t.label}
                                    </T>
                                </Pressable>
                            ))}
                            {availableTabs.length === 0 ? (
                                <T size={11.5} color={p.faint}>全部模块都已添加到底部导航</T>
                            ) : null}
                        </View>
                    </View>
                </Group>

                <Group label="数据与备份">
                    <SettingRow icon="archive" label="本地备份与恢复" onPress={onOpenBackup} last />
                </Group>

                <Group label="其他">
                    <SettingRow icon="book" iconBg={p.surface2} iconColor={p.ink2} label="使用手册" onPress={onOpenManual} />
                    <SettingRow icon="timer" label="定时关闭" onPress={onOpenTimer} />
                    <SettingRow icon="info" label="关于 MeFly" hint={APP_VERSION_LABEL} onPress={onOpenAbout} last />
                </Group>
            </Body>
        </Shell>
    );
}

/** 工具箱布局：单行固定每行 4 个；双行每行可选 3 或 4 列；多余图标左右横滑出现；隐藏/添加在这里调节 */
export function ToolboxLayoutPage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const [rows, setRows] = useState<ToolboxRows>(() => loadToolboxRows());
    const [cols, setCols] = useState<ToolboxCols>(() => loadToolboxCols());
    const [prefs, setPrefs] = useState<ToolboxPrefs>(() => loadToolboxPrefs());
    const effectiveCols = rows === 'single' ? 4 : cols;
    const changeRows = (v: ToolboxRows) => {
        setRows(v);
        saveToolboxRows(v);
    };
    const changeCols = (v: ToolboxCols) => {
        setCols(v);
        saveToolboxCols(v);
    };
    const tools = useMemo(
        () =>
            prefs.order
                .map(id => TOOL_META.find(t => t.id === id))
                .filter((t): t is (typeof TOOL_META)[number] => !!t),
        [prefs.order],
    );
    const previewTools = tools.filter(t => !prefs.hidden.includes(t.id));
    const previewCount = rows === 'double' ? previewTools.slice(0, effectiveCols * 2) : previewTools.slice(0, 4);

    const setToolVisible = (id: HomeToolId, show: boolean) => {
        if (!show && previewTools.length <= 1 && !prefs.hidden.includes(id)) {
            Alert.alert('至少保留一个模块', '工具箱里至少要显示一个模块。');
            return;
        }
        const next: ToolboxPrefs = {
            ...prefs,
            hidden: show ? prefs.hidden.filter(x => x !== id) : [...prefs.hidden, id],
            pinned: show ? prefs.pinned : prefs.pinned.filter(x => x !== id),
        };
        setPrefs(next);
        saveToolboxPrefs(next);
    };
    const resetTools = () => {
        const next: ToolboxPrefs = {
            order: [...TOOL_META.map(t => t.id)],
            pinned: [],
            hidden: ['settings', 'timer'],
        };
        setPrefs(next);
        saveToolboxPrefs(next);
    };

    return (
        <Shell title="工具箱布局" onBack={onBack}>
            <Body>
                <Group label="排列方式">
                    <View style={{ padding: 15 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <T size={15} weight="700" color={p.ink} style={{ flex: 1 }}>工具箱行数</T>
                            <Segmented<ToolboxRows>
                                value={rows}
                                onChange={changeRows}
                                options={[
                                    { value: 'double', label: '双行' },
                                    { value: 'single', label: '单行' },
                                ]}
                            />
                        </View>
                    </View>
                    <View style={{ paddingHorizontal: 15, paddingBottom: 15, paddingTop: 2 }}>
                        {rows === 'double' ? (
                            <>
                                <T size={15} weight="700" color={p.ink} style={{ marginBottom: 10 }}>每行显示几个</T>
                                <Segmented<ToolboxCols>
                                    value={cols}
                                    onChange={changeCols}
                                    options={TOOLBOX_COL_OPTIONS.map(n => ({ value: n, label: `${n} 列` }))}
                                />
                            </>
                        ) : (
                            <T size={15} weight={700} color={p.ink}>每行固定 4 个</T>
                        )}
                    </View>
                </Group>

                <Group label="实际效果预览">
                    <View style={{ padding: 14 }}>
                        {rows === 'single' ? (
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                {previewCount.map(t => (
                                    <View key={t.id} style={{ alignItems: 'center', width: '23%' }}>
                                        <ToolIconTile id={t.id} size={48} />
                                        <T size={10.5} color={p.ink2} weight="600" style={{ marginTop: 6 }} numberOfLines={1}>{t.label}</T>
                                    </View>
                                ))}
                            </View>
                        ) : (
                            <View style={{ gap: 12 }}>
                                {[0, 1].map(rowIdx => {
                                    const rowItems = previewCount.slice(rowIdx * effectiveCols, rowIdx * effectiveCols + effectiveCols);
                                    return (
                                        <View key={rowIdx} style={{ flexDirection: 'row', gap: 6 }}>
                                            {rowItems.map(t => (
                                                <View key={t.id} style={{ alignItems: 'center', width: `${Math.floor(100 / effectiveCols) - 2}%` }}>
                                                    <ToolIconTile id={t.id} size={effectiveCols === 4 ? 46 : 54} />
                                                    <T size={10.5} color={p.ink2} weight="600" style={{ marginTop: 6 }} numberOfLines={1}>{t.label}</T>
                                                </View>
                                            ))}
                                        </View>
                                    );
                                })}
                            </View>
                        )}
                    </View>
                </Group>

                <Group label="隐藏与添加">
                    {tools.map((t, idx) => {
                        const visible = !prefs.hidden.includes(t.id);
                        return (
                            <View
                                key={t.id}
                                style={[
                                    styles.toolToggleRow,
                                    idx < tools.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.line },
                                ]}
                            >
                                <ToolIconTile id={t.id} size={34} />
                                <T size={14.5} weight="600" color={p.ink} style={{ flex: 1, marginLeft: 12 }}>{t.label}</T>
                                <Switch
                                    value={visible}
                                    onValueChange={v => setToolVisible(t.id, v)}
                                    trackColor={{ false: p.line, true: p.ink }}
                                    thumbColor="#FFFFFF"
                                />
                            </View>
                        );
                    })}
                </Group>

                <Pressable
                    onPress={resetTools}
                    style={({ pressed }) => [styles.resetBtn, { borderColor: p.cardBorder ?? p.line, backgroundColor: p.card }, pressed && { opacity: 0.7 }]}
                >
                    <T size={13.5} weight={700} color={p.ink2}>恢复默认</T>
                </Pressable>
            </Body>
        </Shell>
    );
}

/** 首页组件管理：控制首页各类组件显示或隐藏，后续新组件直接往列表里加一行 */
export function HomeComponentsPage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const [components, setComponents] = useState<HomeComponents>(() => loadHomeComponents());

    useEffect(() => {
        const sync = () => setComponents(loadHomeComponents());
        const sub = DeviceEventEmitter.addListener(HOME_COMPONENTS_EVENT, sync);
        return () => sub.remove();
    }, []);

    const toggleRecentNote = (visible: boolean) => {
        setComponents(setHomeComponentVisible('recentNote', visible));
    };
    const toggleRecentWatching = (visible: boolean) => {
        setComponents(setHomeComponentVisible('recentWatching', visible));
    };
    const enabledCount = (components.recentNote ? 1 : 0) + (components.recentWatching ? 1 : 0);
    const statusText =
        enabledCount === 2
            ? '2 个组件 · 首页显示中'
            : enabledCount === 1
              ? '1 个组件 · 首页显示中'
              : '首页暂无组件显示';

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: p.screenBg }} edges={['top', 'bottom']}>
            <SubHeader title="组件管理" onBack={onBack} />
            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 34 }}
            >
                <View
                    style={{
                        alignSelf: 'flex-start',
                        flexDirection: 'row',
                        alignItems: 'center',
                        borderRadius: 999,
                        paddingHorizontal: 11,
                        paddingVertical: 6,
                        marginBottom: 14,
                        backgroundColor: enabledCount > 0 ? p.greenSoft : p.surface2,
                    }}
                >
                    <View
                        style={{
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                            marginRight: 6,
                            backgroundColor: enabledCount > 0 ? p.green : p.faint,
                        }}
                    />
                    <T size={11.5} weight="700" color={enabledCount > 0 ? p.green : p.muted}>
                        {statusText}
                    </T>
                </View>

                <T size={12} weight="700" color={p.muted} style={{ marginBottom: 8, marginLeft: 4 }}>
                    首页组件
                </T>
                <View
                    style={[
                        styles.group,
                        {
                            backgroundColor: p.skin === 'glass' && !p.isNewTheme ? 'rgba(255,255,255,0.82)' : p.card,
                            borderColor: p.cardBorder ?? p.line,
                            ...shadowFor(p),
                        },
                    ]}
                >
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14 }}>
                        <View
                            style={{
                                width: 42,
                                height: 42,
                                borderRadius: 14,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: p.surface2,
                            }}
                        >
                            <Icon name="note" size={20} color={p.ink2} />
                        </View>
                        <View style={{ flex: 1, marginLeft: 12 }}>
                            <T size={15.5} weight="700" color={p.ink}>最近笔记</T>
                        </View>
                        <Switch
                            value={components.recentNote}
                            onValueChange={toggleRecentNote}
                            trackColor={{ false: p.line2, true: p.ink }}
                            thumbColor="#FFFFFF"
                            ios_backgroundColor={p.line2}
                        />
                    </View>
                    <View style={{ height: StyleSheet.hairlineWidth, marginLeft: 68, backgroundColor: p.line }} />
                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14 }}>
                        <View
                            style={{
                                width: 42,
                                height: 42,
                                borderRadius: 14,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: p.surface2,
                            }}
                        >
                            <Icon name="tv" size={20} color={p.ink2} />
                        </View>
                        <View style={{ flex: 1, marginLeft: 12 }}>
                            <T size={15.5} weight="700" color={p.ink}>最近在看</T>
                        </View>
                        <Switch
                            value={components.recentWatching}
                            onValueChange={toggleRecentWatching}
                            trackColor={{ false: p.line2, true: p.ink }}
                            thumbColor="#FFFFFF"
                            ios_backgroundColor={p.line2}
                        />
                    </View>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

function previewInkOf(id: ResolvedThemeId): string {
    if (id === 'frosted' || id === 'darkneu') return '#F4F9FC';
    if (id === 'lightglass') return '#0C2733';
    if (id === 'sky') return '#1C2D3A';
    if (id === 'fog') return '#2B3038';
    if (id === 'glass') return '#1B2235';
    if (id === 'neu') return '#1F2A3C';
    if (id === 'minimal') return '#111111';
    return '#2E2638';
}

/** 主题卡预览：按 themeId 独立取色盘绘制，不借用当前激活主题的颜色 */
function MiniThemeCard({ id }: { id: ResolvedThemeId }) {
    const p = paletteFor(id);
    const ink = previewInkOf(id);
    return (
        <View style={{ height: 92, borderRadius: 14, overflow: 'hidden', backgroundColor: p.bg }}>
            {p.bgAsset ? (
                <Image source={p.bgAsset} style={StyleSheet.absoluteFill} resizeMode="cover" />
            ) : (
                <LinearGradient colors={p.bgColors} start={p.bgStart} end={p.bgEnd} style={StyleSheet.absoluteFill} />
            )}
            <View style={{ flex: 1, padding: 9 }}>
                <T size={14} weight="900" color={ink} style={{ fontStyle: 'italic' }}>
                    MeFly
                </T>
                <View style={{ flexDirection: 'row', gap: 5, marginTop: 7 }}>
                    {TOOL_META.slice(0, 4).map(t => {
                        const tile = toolTileStyle(p, t.id);
                        return (
                            <View key={t.id} style={{ width: 24, height: 24, borderRadius: 6, boxShadow: tile.boxShadow }}>
                                <LinearGradient
                                    colors={tile.colors}
                                    start={{ x: 0.15, y: 0 }}
                                    end={{ x: 0.85, y: 1 }}
                                    style={{ flex: 1, borderRadius: 6, borderWidth: tile.borderWidth, borderColor: tile.borderColor, alignItems: 'center', justifyContent: 'center' }}
                                >
                                    <ToolGlyph id={t.id} color={themeToolColor(p, t.id)} size={14} />
                                </LinearGradient>
                            </View>
                        );
                    })}
                </View>
                <View
                    style={{
                        height: 7,
                        borderRadius: 4,
                        ...(p.navActiveGradient
                            ? {}
                            : {
                                  backgroundColor: p.card,
                                  borderWidth: 1,
                                  borderColor: p.cardBorder ?? p.line,
                              }),
                        marginTop: 8,
                        overflow: 'hidden',
                    }}
                >
                    {p.navActiveGradient ? (
                        <LinearGradient
                            colors={p.navActiveGradient}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 0 }}
                            style={{ flex: 1 }}
                        />
                    ) : null}
                </View>
                <View style={{ height: 5, width: '62%', borderRadius: 3, backgroundColor: p.ink, opacity: 0.18, marginTop: 5 }} />
            </View>
        </View>
    );
}

export function ThemePage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const { themeId, setTheme } = useTheme();
    const { width } = useWindowDimensions();
    const bodyW = width - 36;
    // 主题行左侧内距 18：完整显示 3 张，第 4 张只在右侧露出一小截（约 18dp，≤ 单卡 1/4）
    const baseW = Math.max(86, Math.floor((width - 18 - 9 * 3 - 18) / 3));
    // 皮肤卡：完整显示 2 张，第 3 张在右侧露出约 30dp（≤ 单卡 1/4），让人一眼知道还能横滑
    const skinW = Math.max(112, Math.floor((width - 18 - 10 * 2 - 30) / 2));
    const singleSkinW = Math.floor(bodyW * 0.486);
    return (
        <Shell title="主题" onBack={onBack}>
            <Body>
                {THEME_SECTIONS.map(section => (
                    <View key={section.id} style={{ marginBottom: 20 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 9, paddingHorizontal: 4 }}>
                            <T size={13} weight="800" color={p.ink}>{section.title}</T>
                        </View>
                        {section.id === 'base' ? (
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={{ gap: 9, paddingRight: 18 }}
                            >
                                {section.ids.map(id => {
                                    const def = THEME_DEFS[id];
                                    const active = themeId === id;
                                    return (
                                        <Pressable
                                            key={id}
                                            onPress={() => setTheme(id)}
                                            accessibilityRole="button"
                                            accessibilityLabel={def.name}
                                            style={[
                                                styles.baseThemeCard,
                                                {
                                                    width: baseW,
                                                    backgroundColor: p.card,
                                                    borderColor: active ? p.ink : p.cardBorder ?? p.line,
                                                    borderWidth: active ? 2 : 1,
                                                    ...shadowFor(p),
                                                },
                                            ]}
                                        >
                                            {id === 'minimal' ? (
                                                <View style={[styles.basePreview, { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E8E8E8' }]}>
                                                    <View style={[styles.baseDot, { backgroundColor: '#111111' }]} />
                                                </View>
                                            ) : id === 'system' ? (
                                                <View style={[styles.basePreview, { backgroundColor: '#111111', overflow: 'hidden' }]}>
                                                    <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '50%', backgroundColor: '#FFFFFF' }} />
                                                    <View style={[styles.baseDot, { backgroundColor: '#B8B8B8' }]} />
                                                </View>
                                            ) : (
                                                <View style={[styles.basePreview, { backgroundColor: id === 'dark' ? '#111111' : '#F1F1EE' }]}>
                                                    <View style={[styles.baseDot, { backgroundColor: id === 'dark' ? '#4A4A50' : '#D2D2CE' }]} />
                                                </View>
                                            )}
                                            <T size={13} weight={active ? '800' : '600'} color={p.ink} style={{ marginTop: 8 }} numberOfLines={1}>
                                                {def.name}
                                            </T>
                                        </Pressable>
                                    );
                                })}
                            </ScrollView>
                        ) : (
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={{ gap: 10, paddingRight: 18 }}
                            >
                                {section.ids.map(id => {
                                    const resolved = id as ResolvedThemeId;
                                    const def = THEME_DEFS[id];
                                    const active = themeId === id;
                                    return (
                                        <Pressable
                                            key={id}
                                            onPress={() => setTheme(id)}
                                            accessibilityRole="button"
                                            accessibilityLabel={def.name}
                                            style={[
                                                styles.skinCard,
                                                {
                                                    width: section.ids.length === 1 ? singleSkinW : skinW,
                                                    backgroundColor: p.card,
                                                    borderColor: active ? p.ink : p.cardBorder ?? p.line,
                                                    borderWidth: active ? 2 : 1,
                                                    ...shadowFor(p),
                                                },
                                            ]}
                                        >
                                            <MiniThemeCard id={resolved} />
                                            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
                                                <T size={15} weight="800" color={p.ink} style={{ flex: 1 }} numberOfLines={1}>{def.name}</T>
                                                <View style={[styles.radio, { borderColor: active ? p.ink : p.line2, backgroundColor: active ? p.ink : 'transparent' }]}>
                                                    {active ? <View style={[styles.radioDot, { backgroundColor: p.bg }]} /> : null}
                                                </View>
                                            </View>
                                            <T size={9.5} weight={700} color={p.faint} style={{ letterSpacing: 0.9, marginTop: 2 }} numberOfLines={1}>{def.en}</T>
                                            <T size={11.5} color={p.muted} style={{ marginTop: 4, lineHeight: 17 }}>{def.desc}</T>
                                        </Pressable>
                                    );
                                })}
                            </ScrollView>
                        )}
                    </View>
                ))}
            </Body>
        </Shell>
    );
}

export function LanguagePage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const { lang, setLang } = useLang();
    const options: { id: Lang; label: string; en: string }[] = [
        { id: 'zh', label: '简体中文', en: 'Simplified Chinese' },
        { id: 'en', label: 'English', en: '英语' },
    ];
    return (
        <Shell title="语言" onBack={onBack}>
            <Body>
                {options.map(o => {
                    const active = lang === o.id;
                    return (
                        <Pressable
                            key={o.id}
                            onPress={() => setLang(o.id)}
                            style={[styles.langCard, { backgroundColor: p.card, borderColor: active ? p.ink : (p.cardBorder ?? p.line), borderWidth: active ? 2 : 1, ...shadowFor(p) }]}
                        >
                            <View style={[styles.langIcon, { backgroundColor: p.surface2 }]}>
                                <Icon name="globe" size={20} color={p.ink} />
                            </View>
                            <View style={{ flex: 1, marginLeft: 12 }}>
                                <T size={16} weight="800" color={p.ink}>{o.label}</T>
                                <T size={12} color={p.muted} style={{ marginTop: 2 }}>{o.en}</T>
                            </View>
                            <View style={[styles.radio, { borderColor: active ? p.ink : p.line2, backgroundColor: active ? p.ink : 'transparent' }]}>
                                {active ? <View style={[styles.radioDot, { backgroundColor: p.bg }]} /> : null}
                            </View>
                        </Pressable>
                    );
                })}
            </Body>
        </Shell>
    );
}

export function AboutPage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const [qrOpen, setQrOpen] = useState(false);
    const [checking, setChecking] = useState(false);

    const openLink = async (url: string, failTitle: string) => {
        try {
            await Linking.openURL(url);
        } catch {
            Alert.alert(failTitle, '请稍后在浏览器里打开 GitHub 查看');
        }
    };

    const checkUpdate = async () => {
        if (checking) return;
        setChecking(true);
        try {
            const result = await appUpdate.check();
            if (result.kind !== 'available') {
                showToast(result.kind === 'upToDate' ? '已是最新版' : '检查更新失败', {
                    type: result.kind === 'upToDate' ? 'success' : 'error',
                });
                return;
            }
            const release = result.release;
            const openDownload = (url: string) => {
                appUpdate.setVersionSkipped(release.version, false);
                Linking.openURL(url).catch(() => {
                    showToast('打不开下载链接', { type: 'error' });
                });
            };
            const action = await showAppUpdateDialog({
                release,
                initialSkipVersion: appUpdate.isVersionSkipped(release.version),
                onSkipVersionChange: skipped => {
                    appUpdate.setVersionSkipped(release.version, skipped);
                },
            });
            if (action === 'otherDownloads') {
                showActionSheetPanel({
                    title: '其他下载地址',
                    items: release.downloadUrls.slice(1).map((url, index) => ({
                        label: `下载地址 ${index + 2}`,
                        onPress: () => openDownload(url),
                    })),
                });
            } else if (action === 'download') {
                const [target] = release.downloadUrls;
                if (target !== undefined) openDownload(target);
            }
        } catch {
            showToast('检查更新失败', { type: 'error' });
        } finally {
            setChecking(false);
        }
    };

    const openXhs = async () => {
        const deep = 'xhsdiscover://search/result?keyword=95010748558';
        const web = 'https://www.xiaohongshu.com/search_result?keyword=95010748558';
        try {
            if (await Linking.canOpenURL(deep).catch(() => false)) {
                await Linking.openURL(deep);
                return;
            }
        } catch {
            // 继续用网页兜底
        }
        try {
            await Linking.openURL(web);
        } catch {
            Alert.alert('打不开小红书', '请在小红书里搜索账号：95010748558');
        }
    };

    return (
        <Shell title="关于 MeFly" onBack={onBack}>
            <Body>
                <View style={[styles.aboutHero, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                    <Image source={IMG.appIconV2} style={styles.aboutIcon} resizeMode="cover" />
                    <T size={26} weight="900" color={p.ink} style={{ fontStyle: 'italic', marginTop: 11, letterSpacing: -0.5 }}>MeFly</T>
                    <T size={12.5} color={p.muted} style={{ marginTop: 3 }}>为日常而做的私人工具箱</T>
                    <View style={[styles.versionPill, { backgroundColor: p.surface2 }]}>
                        <T size={11.5} weight="700" color={p.muted}>当前版本 {APP_VERSION_LABEL}</T>
                    </View>
                </View>

                <View style={[styles.devCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                    <Image source={IMG.developer} style={styles.devAvatar} resizeMode="cover" />
                    <View style={{ flex: 1, marginLeft: 12 }}>
                        <T size={16} weight="800" color={p.ink}>周泽农</T>
                        <T size={11.5} color={p.muted} style={{ marginTop: 2 }}>开发者</T>
                    </View>
                    <Pressable
                        onPress={() => void checkUpdate()}
                        disabled={checking}
                        style={[styles.updateBtn, { backgroundColor: p.ink, opacity: checking ? 0.55 : 1 }]}
                    >
                        <T size={11.5} weight="800" color={p.bg}>{checking ? '检查中…' : '检查更新'}</T>
                    </Pressable>
                </View>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                    <Pressable onPress={() => void openXhs()} style={[styles.socialBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                        <Icon name="book" size={16} color={p.ink} />
                        <View style={{ flex: 1, marginLeft: 8 }}>
                            <T size={13} weight="800" color={p.ink}>小红书</T>
                            <T size={10.5} color={p.muted} numberOfLines={1}>95010748558</T>
                        </View>
                        <Icon name="external" size={14} color={p.muted} />
                    </Pressable>
                    <Pressable onPress={() => setQrOpen(true)} style={[styles.socialBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                        <Icon name="qr" size={16} color={p.ink} />
                        <View style={{ flex: 1, marginLeft: 8 }}>
                            <T size={13} weight="800" color={p.ink}>QQ</T>
                            <T size={10.5} color={p.muted}>扫码加好友</T>
                        </View>
                        <Icon name="qr" size={14} color={p.muted} />
                    </Pressable>
                </View>

                <View style={[styles.group, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, marginTop: 10, ...shadowFor(p) }]}>
                    <SettingRow
                        icon="link"
                        iconBg={p.surface2}
                        iconColor={p.ink2}
                        label="提交问题"
                        hint="遇到问题或想要新功能，到 GitHub 反馈"
                        hintNumberOfLines={1}
                        onPress={() => void openLink(officialLinks.issues, '打不开 GitHub')}
                    />
                    <SettingRow
                        icon="globe"
                        iconBg={p.surface2}
                        iconColor={p.ink2}
                        label="源码仓库"
                        hint="MeFly 在 GitHub 上的仓库"
                        last
                        onPress={() => void openLink(officialLinks.repository, '打不开 GitHub')}
                    />
                </View>

                <View style={styles.logHeadRow}>
                    <T size={17} weight="800" color={p.ink}>更新记录</T>
                </View>
                {RELEASE_NOTES.map(note => (
                    <View
                        key={note.version}
                        style={[
                            styles.logCard,
                            { backgroundColor: p.card, borderColor: note.current ? p.ink : (p.cardBorder ?? p.line), ...shadowFor(p) },
                            note.current ? { borderWidth: 1.4 } : null,
                        ]}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                            <View style={[styles.logVer, { backgroundColor: note.current ? p.ink : p.surface2 }]}>
                                <T size={11} weight="800" color={note.current ? p.bg : p.ink2}>{`v${note.version}`}</T>
                            </View>
                            <T size={13} weight="800" color={p.ink} numberOfLines={1} style={{ flex: 1 }}>{note.title}</T>
                            <T size={11} color={p.faint}>{note.date}</T>
                        </View>
                        {note.highlight ? (
                            <View style={{ marginTop: 10 }}>
                                <T size={11} weight="800" color={p.muted} style={{ letterSpacing: 0.3 }}>版本亮点</T>
                                <T size={13} weight={700} color={p.ink} style={{ marginTop: 3, lineHeight: 19 }}>{note.highlight}</T>
                            </View>
                        ) : null}
                        {note.sections?.map(section => (
                            <View key={section.label} style={{ marginTop: 10 }}>
                                <T size={11.5} weight={800} color={p.ink2}>{section.label}</T>
                                <View style={{ marginTop: 5, gap: 6 }}>
                                    {section.items.map(line => (
                                        <View key={line} style={{ flexDirection: 'row' }}>
                                            <View style={[styles.bullet, { backgroundColor: p.muted }]} />
                                            <T size={12.5} color={p.ink2} style={{ flex: 1, lineHeight: 19 }}>{line}</T>
                                        </View>
                                    ))}
                                </View>
                            </View>
                        ))}
                    </View>
                ))}
            </Body>

            <Modal visible={qrOpen} transparent animationType="fade" onRequestClose={() => setQrOpen(false)}>
                <Pressable style={[styles.modalMask, { backgroundColor: p.scrim }]} onPress={() => setQrOpen(false)}>
                    <View style={[styles.qrModal, { backgroundColor: '#FFFFFF' }]}>
                        <Image source={IMG.qq} style={{ width: 220, height: 220, borderRadius: 16 }} resizeMode="cover" />
                        <T size={13} weight={700} color="#17181A" style={{ marginTop: 12 }}>扫码添加 QQ 好友</T>
                        <T size={11} color="#7A7A80" style={{ marginTop: 3 }}>点空白处关闭</T>
                    </View>
                </Pressable>
            </Modal>
        </Shell>
    );
}

export function ManualPage({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const sections: { title: string; steps: string[] }[] = [
        {
            title: '音乐插件',
            steps: [
                '单个安装：音乐 → 插件管理 → 右上角「+」→「从网络地址安装」，粘贴插件地址（.js 链接）即可。',
                '批量安装：插件管理右上角菜单 →「订阅源管理」→ 添加订阅源（填名称和地址）→ 返回后在菜单里点「同步订阅源」。',
                '装好后在插件卡片上开关启停；菜单里的「更新插件」可以升级。',
            ],
        },
        {
            title: '追剧源',
            steps: [
                '入口：设置 → 追剧插件 → 添加源（追剧页右上角设置里也能进）。',
                '填写名称和苹果 CMS 采集接口地址（形如 https://example.com/api.php/provide/vod/），保存后点测试，通过即启用；也支持批量粘贴，每行「名称,接口地址」。',
                '内置的 B 站公开源不用添加，默认在列表里。',
            ],
        },
        {
            title: '看小说书源',
            steps: [
                '单个添加：看小说 → 书源管理 →「添加书源」，填名称、接口根地址和规则 JSON，保存后点测试。',
                '批量导入：书源管理 →「导入 JSON」，选择 .json 文件（单个书源对象或数组都行）。',
                '规则必填六项：searchUrl、searchList、tocUrl、tocList、contentUrl、contentText；地址里用 {{kw}} 关键词、{{id}} 作品编号、{{chapterId}} 章节编号。',
                '默认按 JSON 点路径取值（如 data.list）；规则写 mode: html 时改填 CSS 选择器。接口要 POST 时加 searchMethod / tocMethod / contentMethod（填 POST）和对应的 searchBody / tocBody / contentBody，JSON 体和表单体都可以。tocId 填 $index 表示用章节序号（从 1 开始）当章节编号。',
            ],
        },
        {
            title: '视频解析（原去水印）',
            steps: [
                '入口：工具箱 → 视频解析 → 管理扩展。',
                '导入扩展：点「粘贴脚本导入」把脚本内容整段粘贴，或点「从本地文件导入（.js）」选文件；导入后保持开关开启。',
                '使用时把分享链接或整段分享文案粘贴到输入框，点「开始提取」，解析成功后会保存到本地。',
            ],
        },
    ];
    return (
        <Shell title="使用手册" onBack={onBack}>
            <Body>
                <View style={[styles.noteCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, marginTop: 0, marginBottom: 14 }]}>
                    <Icon name="info" size={15} color={p.muted} />
                    <T size={11.5} color={p.muted} style={{ flex: 1, marginLeft: 8, lineHeight: 18 }}>
                        这页只讲怎么添加各类源。应用本身不内置音乐插件、追剧源、小说书源和平台解析，都需要自己添加或导入。
                    </T>
                </View>
                {sections.map(sec => (
                    <Group key={sec.title} label={sec.title}>
                        <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 8 }}>
                            {sec.steps.map(step => (
                                <View key={step} style={{ flexDirection: 'row' }}>
                                    <View style={[styles.bullet, { backgroundColor: p.muted }]} />
                                    <T size={12.5} color={p.ink2} style={{ flex: 1, lineHeight: 19 }}>{step}</T>
                                </View>
                            ))}
                        </View>
                    </Group>
                ))}
            </Body>
        </Shell>
    );
}

const styles = StyleSheet.create({
    group: { borderRadius: 22, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 2 },
    toolToggleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2, paddingVertical: 11 },
    resetBtn: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 16, paddingVertical: 13, marginTop: 2 },
    chip: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 7 },
    topChip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
    baseThemeCard: { flex: 1, borderRadius: 18, padding: 11, alignItems: 'center' },
    basePreview: { width: 56, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
    baseDot: { width: 12, height: 12, borderRadius: 4 },
    skinCard: { width: '48.6%', borderRadius: 22, padding: 12 },
    radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
    radioDot: { width: 8, height: 8, borderRadius: 4 },
    noteCard: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 16, borderWidth: 1, padding: 12, marginTop: 14 },
    langCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, padding: 15, marginBottom: 11 },
    langIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    aboutHero: { borderRadius: 26, borderWidth: 1, paddingVertical: 22, paddingHorizontal: 18, alignItems: 'center', marginBottom: 12 },
    aboutIcon: { width: 78, height: 78, borderRadius: 22 },
    versionPill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, marginTop: 10 },
    devCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, borderWidth: 1, padding: 13, marginBottom: 10 },
    devAvatar: { width: 46, height: 46, borderRadius: 15 },
    updateBtn: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
    wordsCard: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 18, borderWidth: 1, padding: 14 },
    socialBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: 17, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 10 },
    logHeadRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 20, marginBottom: 10 },
    logCard: { borderRadius: 20, padding: 14, marginBottom: 11 },
    logVer: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
    oldLog: { flexDirection: 'row', alignItems: 'center', borderRadius: 15, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 10, marginBottom: 8 },
    bullet: { width: 4, height: 4, borderRadius: 2, marginTop: 8, marginRight: 8 },
    modalMask: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    qrModal: { borderRadius: 24, padding: 20, alignItems: 'center' },
});