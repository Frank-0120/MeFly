import { useIsFocused, useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    Animated,
    AppState,
    BackHandler,
    Easing,
    NativeModules,
    Pressable,
    StatusBar,
    StyleSheet,
    useWindowDimensions,
    View,
} from 'react-native';
import { Drawer } from 'react-native-drawer-layout';
import PagerView, {
    type PageScrollStateChangedNativeEvent,
    type PagerViewOnPageSelectedEvent,
} from 'react-native-pager-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initDb, getJsonSetting, getSetting, setSetting, type DramaProgress, type LibraryKind } from './db';
import { DramaPlaybackProvider } from './DramaPlayback';
import { DramaPlayerOverlay, type DramaPlayRequest } from './DramaPlayerOverlay';
import { LanguageProvider, useLang } from './i18n';
import { Icon, type IconName } from './icons';
import { AlbumScreen, type SharedMedia } from './screens/AlbumScreen';
import { DevScreen } from './screens/DevScreen';
import {
    BiliLoginPage,
    DownloadsPage,
    DramaConfigPage,
    MusicConfigPage,
} from './screens/DramaConfigPages';
import { DramaScreen } from './screens/DramaScreen';
import { HomeScreen } from './screens/HomeScreen';
import { LibraryScreen } from './screens/LibraryScreen';
import { MusicScreen } from './screens/MusicScreen';
import { NotesScreen } from './screens/NotesScreen';
import { NovelScreen } from './screens/NovelScreen';
import { NovelSourceManager } from './screens/NovelSourceManager';
import { SettingsDrawer, type SubPageId } from './screens/SettingsDrawer';
import {
    AboutPage,
    GeneralSettingsPage,
    HomeComponentsPage,
    LanguagePage,
    ManualPage,
    ThemePage,
    ToolboxLayoutPage,
} from './screens/SettingsPages3';
import { BackupPage, SourcesPage, TimerPage } from './screens/SettingsSubPages';
import { WatermarkScreen } from './screens/WatermarkScreen';
import { SplashOverlay } from './SplashOverlay';
import {
    insetShadowFor,
    materialOf,
    SceneBackdrop,
    sheetBgOf,
    statusBarFor,
    ThemeProvider,
    usePalette,
    useTheme,
    useThemeSync,
} from './theme';
import { ThemeOnboarding } from './ThemeOnboarding';
import { T } from './ui';

import type { ToolboxId } from './toolboxPrefs';

type TabId = 'home' | ToolboxId;
const ALL_TAB_IDS: TabId[] = ['album', 'notes', 'music', 'drama', 'library', 'novel'];
const DEFAULT_TABS: ToolboxId[] = ['music', 'drama', 'novel'];

function tabMeta(tr: (zh: string, en: string) => string): Record<TabId, { label: string; icon: IconName }> {
    return {
        home: { label: tr('首页', 'Home'), icon: 'home' },
        album: { label: tr('相册', 'Album'), icon: 'album' },
        notes: { label: tr('笔记', 'Notes'), icon: 'note' },
        music: { label: tr('音乐', 'Music'), icon: 'music' },
        drama: { label: tr('追剧', 'Drama'), icon: 'tv' },
        library: { label: tr('书影', 'Books'), icon: 'library' },
        dev: { label: tr('开发', 'Dev'), icon: 'sparkle' },
        novel: { label: tr('看小说', 'Novel'), icon: 'book' },
        watermark: { label: tr('视频解析', 'Resolve'), icon: 'download' },
    };
}

export function EsenLeiRoot() {
    initDb();
    return (
        <ThemeProvider>
            <LanguageProvider>
                <RootInner />
            </LanguageProvider>
        </ThemeProvider>
    );
}

function RootInner() {
    const p = usePalette();
    const { palette, setTheme } = useTheme();
    useThemeSync();
    const { tr } = useLang();
    const insets = useSafeAreaInsets();
    const { width: windowWidth } = useWindowDimensions();
    const isFocused = useIsFocused();
    const isFocusedRef = useRef(isFocused);
    isFocusedRef.current = isFocused;
    const meta = tabMeta(tr);

    const [tabs, setTabs] = useState<ToolboxId[]>(() => {
        const saved = getJsonSetting<ToolboxId[]>('bottom_tabs_v4', DEFAULT_TABS);
        const clean = Array.isArray(saved)
            ? saved.filter((t, i) => ALL_TAB_IDS.includes(t) && saved.indexOf(t) === i).slice(0, 4)
            : [];
        return clean.length ? clean : DEFAULT_TABS;
    });
    const [tab, setTab] = useState<TabId>('home');
    const tabRef = useRef<TabId>('home');
    const [visitedTabs, setVisitedTabs] = useState<TabId[]>(['home']);
    const tabHistoryRef = useRef<TabId[]>([]);
    const [libKind, setLibKind] = useState<LibraryKind>('movie');
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [homeToolboxTouch, setHomeToolboxTouch] = useState(false);
    const [subStack, setSubStack] = useState<SubPageId[]>([]);
    const subStackRef = useRef<SubPageId[]>([]);
    subStackRef.current = subStack;
    const subFromDrawerRef = useRef(false);
    const [subClosing, setSubClosing] = useState(false);
    const subClosingRef = useRef(false);
    const [openNoteId, setOpenNoteId] = useState<string | null>(null);
    const [incomingShare, setIncomingShare] = useState<SharedMedia[] | null>(null);
    /** 3.6.1 显式启动阶段机：系统启动页 → v7 启动画面 → 首次主题选择 → 首页；非 app 阶段不挂载主界面 */
    const [phase, setPhase] = useState<'splash' | 'onboarding' | 'app'>('splash');
    const [dramaPlayer, setDramaPlayer] = useState<DramaPlayRequest | null>(null);
    const [dramaResume, setDramaResume] = useState<DramaProgress | null>(null);
    const [musicEntryTick, setMusicEntryTick] = useState(0);
    const [novelImmersive, setNovelImmersive] = useState(false);
    const onNovelReaderChange = useCallback((open: boolean) => setNovelImmersive(open), []);

    const bottomBar = Math.max(insets.bottom, 10);
    const barItems: TabId[] = ['home', ...tabs];
    const barItemsRef = useRef<TabId[]>(barItems);
    barItemsRef.current = barItems;
    const pagerKey = barItems.join('|');
    const pagerRef = useRef<PagerView>(null);
    const settledIndexRef = useRef(0);
    const lastPagerKeyRef = useRef(pagerKey);
    if (lastPagerKeyRef.current !== pagerKey) {
        lastPagerKeyRef.current = pagerKey;
        settledIndexRef.current = Math.max(0, barItems.indexOf(tabRef.current));
    }

    /** 切换 tab 并记录来路：返回键按打开顺序逐级回退，而不是一律回首页 */
    const goTab = (next: TabId, opts?: { push?: boolean }) => {
        const cur = tabRef.current;
        if (next === cur) return;
        if (opts?.push !== false) {
            if (next === 'home') {
                tabHistoryRef.current = [];
            } else {
                tabHistoryRef.current.push(cur);
                if (tabHistoryRef.current.length > 24) tabHistoryRef.current.shift();
            }
        }
        tabRef.current = next;
        setTab(next);
        if (next === 'music') setMusicEntryTick(t => t + 1);
        setVisitedTabs(prev => (prev.includes(next) ? prev : [...prev, next]));
    };

    // 底栏/外部入口切页：等新页面内容挂载完再瞬间切换，不加滑动动画；手势滑动由 PagerView 自己跟手
    useLayoutEffect(() => {
        const idx = barItemsRef.current.indexOf(tab);
        if (idx < 0 || idx === settledIndexRef.current) return;
        settledIndexRef.current = idx;
        pagerRef.current?.setPageWithoutAnimation(idx);
    }, [tab, pagerKey]);

    const closeSub = () => {
        if (subStackRef.current.length === 0 || subClosingRef.current) return;
        subClosingRef.current = true;
        setSubClosing(true);
    };
    const finishCloseSub = () => {
        subClosingRef.current = false;
        setSubClosing(false);
        const prev = subStackRef.current;
        if (prev.length > 1) {
            setSubStack(prev.slice(0, -1));
        } else {
            setSubStack([]);
            if (subFromDrawerRef.current) setDrawerOpen(true);
        }
    };
    const openSub = (id: SubPageId) => {
        // 点击菜单立即推入子页，并同时开始关闭抽屉：不再等抽屉完全关完才出现子页
        subFromDrawerRef.current = true;
        subClosingRef.current = false;
        setSubClosing(false);
        setSubStack([id]);
        setDrawerOpen(false);
    };
    const openFromToolbox = (id: SubPageId) => {
        subFromDrawerRef.current = false;
        subClosingRef.current = false;
        setSubClosing(false);
        setDrawerOpen(false);
        setSubStack([id]);
    };
    const pushSub = (id: SubPageId | null) => {
        if (!id || subClosingRef.current) return;
        setSubStack(prev => [...prev, id]);
    };

    const tabsRef = useRef<ToolboxId[]>(tabs);
    tabsRef.current = tabs;

    useEffect(() => {
        let mounted = true;
        const consumeShared = async () => {
            try {
                const mod = NativeModules.EsenLeiShare;
                if (!mod?.consumeSharedMedia) return;
                const list = await mod.consumeSharedMedia();
                if (mounted && Array.isArray(list) && list.length > 0) {
                    setIncomingShare(list);
                    if (tabsRef.current.includes('album')) {
                        // 分享导入优先回到相册：收起其他子页与抽屉，避免分享数据无人接收或被两个实例重复消费
                        subClosingRef.current = false;
                        setSubClosing(false);
                        setSubStack([]);
                        setDrawerOpen(false);
                        goTab('album');
                    } else {
                        openFromToolbox('album');
                    }
                }
            } catch {
                // 原生模块缺失或读取失败：忽略
            }
        };
        void consumeShared();
        const sub = AppState.addEventListener('change', state => {
            if (state === 'active') void consumeShared();
        });
        return () => {
            mounted = false;
            sub.remove();
        };
    }, []);

    useEffect(() => {
        setSetting('bottom_tabs_v4', JSON.stringify(tabs));
    }, [tabs]);

    useEffect(() => {
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            if (!isFocusedRef.current) return false;
            // 启动画面 / 首次主题选择阶段屏蔽返回键，绝不能关掉选择页露出空白或主页面
            if (phase !== 'app') return true;
            if (subStack.length > 0) {
                closeSub();
                return true;
            }
            if (drawerOpen) {
                setDrawerOpen(false);
                return true;
            }
            const prev = tabHistoryRef.current.pop();
            if (prev) {
                goTab(prev, { push: false });
                return true;
            }
            return false;
        });
        return () => sub.remove();
         
    }, [subStack.length, drawerOpen, phase]);

    const changeTabs = (next: ToolboxId[]) => {
        const clean = next.filter((t, i) => next.indexOf(t) === i && ALL_TAB_IDS.includes(t)).slice(0, 4);
        setTabs(clean);
        setSetting('bottom_tabs_v4', JSON.stringify(clean));
        const cur = tabRef.current;
        if (cur !== 'home' && cur !== 'notes' && !clean.includes(cur)) {
            tabHistoryRef.current = [];
            goTab('home', { push: false });
        }
    };

    const openToolbox = (id: ToolboxId) => {
        setOpenNoteId(null);
        if (id === 'library') setLibKind('movie');
        // 工具箱里的所有模块统一以全屏子页滑入（不依赖是否在底部导航里，也有统一的返回与过渡）
        openFromToolbox(id);
    };

    const openNote = (id: string) => {
        setOpenNoteId(id);
        openFromToolbox('notes');
    };

    const modalAboveTabs = phase !== 'app' || novelImmersive || !!dramaPlayer;
    const mat = materialOf(p);
    const navBoxShadow =
        !p.isNewTheme
            ? undefined
            : mat === 'frosted'
              ? '0 14px 30px rgba(2,14,28,0.32), inset 0 1px 0 rgba(255,255,255,0.30)'
              : mat === 'lightglass'
                ? '0 14px 30px rgba(4,38,54,0.24), inset 0 1px 0 rgba(255,255,255,0.56)'
                : mat === 'grayglass'
                  ? '0 14px 30px rgba(18,21,26,0.22), inset 0 1px 0 rgba(255,255,255,0.22)'
                  : mat === 'fog'
                    ? '8px 8px 16px rgba(156,164,176,0.58), -7px -7px 15px rgba(255,255,255,0.92)'
                    : mat === 'darkneu'
                      ? '8px 8px 16px rgba(0,0,0,0.58), -7px -7px 15px rgba(255,255,255,0.052)'
                      : mat === 'dusk'
                        ? '0 12px 28px rgba(150,128,138,0.16), inset 0 1px 0 #FFFFFF'
                        : mat === 'sky'
                          ? '0 12px 28px rgba(84,116,142,0.16), inset 0 1px 0 #FFFFFF'
                          : undefined;
    // 所有页面都可左右滑动翻页；首页仅在手指落在工具箱区域内时禁用（交给工具箱自己横滑）
    const pagerScrollEnabled = !modalAboveTabs && subStack.length === 0 && !drawerOpen && (tab !== 'home' || !homeToolboxTouch);
    useEffect(() => {
        if (tab !== 'home' || subStack.length > 0 || drawerOpen) setHomeToolboxTouch(false);
    }, [tab, subStack.length, drawerOpen]);
    // 抽屉不再用边缘右滑抢翻页手势，只保留打开时左滑关闭
    const drawerSwipeEnabled = drawerOpen;
    const drawerWidth = Math.min(320, Math.round(windowWidth * 0.78));

    const onPageSelected = (e: PagerViewOnPageSelectedEvent) => {
        const position = e.nativeEvent.position;
        const id = barItemsRef.current[position];
        if (!id) return;
        settledIndexRef.current = position;
        goTab(id);
    };
    const onPageScrollStateChanged = (e: PageScrollStateChangedNativeEvent) => {
        if (e.nativeEvent.pageScrollState !== 'dragging') return;
        const items = barItemsRef.current;
        const cur = items.indexOf(tabRef.current);
        if (cur < 0) return;
        const neighbors = [items[cur - 1], items[cur + 1]].filter(Boolean) as TabId[];
        setVisitedTabs(prev => {
            let next = prev;
            for (const id of neighbors) {
                if (!next.includes(id)) next = [...next, id];
            }
            return next;
        });
    };

    const renderTab = (id: TabId) => (
        <View key={id} collapsable={false} style={{ flex: 1 }}>
            {visitedTabs.includes(id) ? (
                <>
                    {id === 'home' ? (
                        <HomeScreen
                            onOpenToolbox={openToolbox}
                            onOpenNote={openNote}
                            onOpenNotes={() => {
                                setOpenNoteId(null);
                                openFromToolbox('notes');
                            }}
                            onOpenSettings={() => setDrawerOpen(true)}
                            onOpenTimer={() => openFromToolbox('timerHome')}
                            onOpenWatching={prog => {
                                setDramaResume(prog);
                                if (tabs.includes('drama')) goTab('drama');
                                else openFromToolbox('drama');
                            }}
                            onToolboxTouchChange={setHomeToolboxTouch}
                            active={!modalAboveTabs && tab === 'home' && !drawerOpen && subStack.length === 0}
                        />
                    ) : null}
                    {id === 'album' ? (
                        <AlbumScreen
                            incoming={tab === 'album' && subStack.length === 0 ? incomingShare : null}
                            onIncomingConsumed={() => setIncomingShare(null)}
                        />
                    ) : null}
                    {id === 'notes' ? <NotesScreen /> : null}
                    {id === 'music' ? (
                        <MusicScreen
                            active={!modalAboveTabs && tab === 'music' && !drawerOpen && subStack.length === 0}
                            onOpenSettings={() => openFromToolbox('musicConfig')}
                            entryTick={musicEntryTick}
                        />
                    ) : null}
                    {id === 'drama' ? (
                        <DramaScreen
                            onOpenSettings={() => openFromToolbox('dramaConfig')}
                            onOpenDownloads={() => openFromToolbox('downloads')}
                            playerActive={!!dramaPlayer}
                            resumeRequest={dramaResume}
                            onResumeConsumed={() => setDramaResume(null)}
                            onStartPlay={(detail, epIndex, source) => setDramaPlayer({ detail, epIndex, source })}
                        />
                    ) : null}
                    {id === 'library' ? <LibraryScreen initialKind={libKind} /> : null}
                    {id === 'novel' ? <NovelScreen onReaderChange={onNovelReaderChange} /> : null}
                </>
            ) : null}
        </View>
    );

    // 3.6.1 启动阶段：未进入 app 前不挂载 Drawer / PagerView / 底栏 / 任何主页面，杜绝先闪首页
    if (phase !== 'app') {
        return (
            <View style={{ flex: 1, backgroundColor: '#0B162B' }}>
                <StatusBar barStyle={phase === 'onboarding' ? 'light-content' : 'dark-content'} />
                {phase === 'splash' ? (
                    <SplashOverlay
                        onDone={() =>
                            setPhase(getSetting('theme_onboarded_v3', '') === '1' ? 'app' : 'onboarding')
                        }
                    />
                ) : (
                    <ThemeOnboarding
                        onDone={id => {
                            setTheme(id);
                            setSetting('theme_onboarded_v3', '1');
                            setPhase('app');
                        }}
                    />
                )}
            </View>
        );
    }

    return (
        <DramaPlaybackProvider>
            <View style={{ flex: 1, backgroundColor: p.screenBg === 'transparent' ? 'transparent' : p.screenBg }}>
            <SceneBackdrop />
            <StatusBar barStyle={statusBarFor(palette)} />

            <Drawer
                open={drawerOpen}
                onOpen={() => setDrawerOpen(true)}
                onClose={() => setDrawerOpen(false)}
                drawerType="front"
                drawerPosition="left"
                swipeEnabled={drawerSwipeEnabled}
                swipeEdgeWidth={34}
                swipeMinDistance={56}
                swipeMinVelocity={450}
                overlayStyle={{ backgroundColor: p.scrim }}
                drawerStyle={{
                    width: drawerWidth,
                    backgroundColor: sheetBgOf(p),
                    shadowColor: '#000000',
                    shadowOpacity: 0.25,
                    shadowRadius: 24,
                    shadowOffset: { width: 0, height: 0 },
                    elevation: 24,
                }}
                style={{ flex: 1 }}
                renderDrawerContent={() => <SettingsDrawer onSelect={openSub} />}
            >
                <View style={{ flex: 1 }}>
                    <View style={{ flex: 1, paddingTop: novelImmersive ? 0 : insets.top }}>
                        <PagerView
                            key={pagerKey}
                            ref={pagerRef}
                            style={{ flex: 1 }}
                            initialPage={Math.max(0, barItems.indexOf(tabRef.current))}
                            scrollEnabled={pagerScrollEnabled}
                            overScrollMode="never"
                            onPageSelected={onPageSelected}
                            onPageScrollStateChanged={onPageScrollStateChanged}
                        >
                            {barItems.map(renderTab)}
                        </PagerView>
                    </View>

                    {/* 底部导航：基础浅/深沿用深色悬浮栏；其余主题按各自材质呈现，选中胶囊随主题（新拟态内凹、玻璃浅白、霓虹小面积渐变） */}
                    {!novelImmersive ? (
                        <View style={[styles.navWrap, { bottom: bottomBar }]} pointerEvents="box-none">
                            <View
                                style={[
                                    styles.nav,
                                    {
                                        backgroundColor: p.navBg,
                                        borderColor: p.navBorder,
                                        shadowOpacity: palette.mode === 'dark' ? 0.3 : 0.16,
                                    },
                                    navBoxShadow
                                        ? { boxShadow: navBoxShadow, shadowOpacity: 0, elevation: 0 }
                                        : null,
                                ]}
                            >
                                {barItems.map(id => {
                                    const active = tab === id;
                                    const m = meta[id];
                                    if (!p.isNewTheme) {
                                        return (
                                            <Pressable key={id} onPress={() => goTab(id)} style={styles.tabItem} accessibilityRole="button" accessibilityLabel={m.label}>
                                                <View
                                                    style={[
                                                        styles.iconCapsule,
                                                        active
                                                            ? { backgroundColor: 'rgba(255,255,255,0.16)', width: 47, height: 31, borderRadius: 16 }
                                                            : { width: 44, height: 29, borderRadius: 15 },
                                                    ]}
                                                >
                                                    <Icon name={m.icon} size={20} color={active ? '#FFFFFF' : p.navIcon} strokeWidth={active ? 2.2 : 1.8} />
                                                </View>
                                                <T size={10} weight={active ? '800' : '600'} color={active ? '#FFFFFF' : p.navIcon} style={{ marginTop: 1 }} numberOfLines={1}>
                                                    {m.label}
                                                </T>
                                            </Pressable>
                                        );
                                    }
                                    const useNeonGradient = active && (mat === 'dusk' || mat === 'sky') && !!p.navActiveGradient;
                                    const capsuleContent = (
                                        <>
                                            <Icon
                                                name={m.icon}
                                                size={19}
                                                color={active ? p.navActiveInk : p.navIdleInk}
                                                strokeWidth={active ? 2.3 : 1.8}
                                            />
                                            <T size={9.5} weight={active ? '800' : '600'} color={active ? p.navActiveText : p.navIdleText} style={{ marginTop: 2 }} numberOfLines={1}>
                                                {m.label}
                                            </T>
                                        </>
                                    );
                                    if (useNeonGradient) {
                                        return (
                                            <Pressable key={id} onPress={() => goTab(id)} style={styles.tabItem} accessibilityRole="button" accessibilityLabel={m.label}>
                                                <LinearGradient
                                                    colors={p.navActiveGradient as readonly [string, string, ...string[]]}
                                                    start={{ x: 0, y: 0 }}
                                                    end={{ x: 1, y: 1 }}
                                                    style={styles.newCapsule}
                                                >
                                                    {capsuleContent}
                                                </LinearGradient>
                                            </Pressable>
                                        );
                                    }
                                    const activeStyle: any = active
                                        ? mat === 'fog' || mat === 'darkneu'
                                            ? { backgroundColor: p.navActiveBg, ...insetShadowFor(p, true) }
                                            : mat === 'neu'
                                              ? {
                                                    backgroundColor: p.navBg,
                                                    shadowColor: '#FFFFFF',
                                                    shadowOpacity: 0.9,
                                                    shadowRadius: 5,
                                                    shadowOffset: { width: -3, height: -3 },
                                                    elevation: 4,
                                                }
                                              : mat === 'glass' ||
                                                  mat === 'frosted' ||
                                                  mat === 'lightglass' ||
                                                  mat === 'grayglass' ||
                                                  mat === 'minimal' ||
                                                  mat === 'neon'
                                                ? {
                                                      backgroundColor:
                                                          mat === 'neon' && p.navActiveGradient
                                                              ? p.navActiveGradient[0]
                                                              : p.navActiveBg,
                                                      ...(p.navActiveBorder && mat !== 'minimal' && mat !== 'neon'
                                                          ? { borderWidth: 1, borderColor: p.navActiveBorder }
                                                          : null),
                                                  }
                                                : { backgroundColor: p.navActiveGradient ? p.navActiveGradient[0] : p.navActiveBg }
                                        : null;
                                    return (
                                        <Pressable key={id} onPress={() => goTab(id)} style={styles.tabItem} accessibilityRole="button" accessibilityLabel={m.label}>
                                            <View key={active ? 'on' : 'off'} style={[styles.newCapsule, activeStyle]}>
                                                {capsuleContent}
                                            </View>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>
                    ) : null}
                </View>
            </Drawer>

            {subStack.length > 0 ? (
                <SubPageHost
                    stack={subStack}
                    closing={subClosing}
                    onBack={closeSub}
                    onClosed={finishCloseSub}
                    setPage={pushSub}
                    tabs={tabs}
                    onChangeTabs={changeTabs}
                    onNovelReaderChange={onNovelReaderChange}
                    openNoteId={openNoteId}
                    onOpenNoteConsumed={() => setOpenNoteId(null)}
                    incomingShare={incomingShare}
                    onIncomingConsumed={() => setIncomingShare(null)}
                    libKind={libKind}
                    dramaResume={dramaResume}
                    onResumeConsumed={() => setDramaResume(null)}
                    playerActive={!!dramaPlayer}
                    onStartPlay={(detail, epIndex, source) => setDramaPlayer({ detail, epIndex, source })}
                />
            ) : null}

            {dramaPlayer ? <DramaPlayerOverlay request={dramaPlayer} onClose={() => setDramaPlayer(null)} /> : null}
            </View>
        </DramaPlaybackProvider>
    );
}

function SubPageHost({
    stack,
    closing,
    onBack,
    onClosed,
    setPage,
    tabs,
    onChangeTabs,
    onNovelReaderChange,
    openNoteId,
    onOpenNoteConsumed,
    incomingShare,
    onIncomingConsumed,
    libKind,
    dramaResume,
    onResumeConsumed,
    playerActive,
    onStartPlay,
}: {
    stack: SubPageId[];
    closing: boolean;
    onBack: () => void;
    onClosed: () => void;
    setPage: (id: SubPageId | null) => void;
    tabs: ToolboxId[];
    onChangeTabs: (next: ToolboxId[]) => void;
    onNovelReaderChange: (open: boolean) => void;
    openNoteId: string | null;
    onOpenNoteConsumed: () => void;
    incomingShare: SharedMedia[] | null;
    onIncomingConsumed: () => void;
    libKind: LibraryKind;
    dramaResume: DramaProgress | null;
    onResumeConsumed: () => void;
    playerActive: boolean;
    onStartPlay: (detail: DramaPlayRequest['detail'], epIndex: number, source: DramaPlayRequest['source']) => void;
}) {
    return (
        <>
            {stack.map((page, index) => {
                const top = index === stack.length - 1;
                return (
                    <SubPageLayer
                        key={`${index}:${page}`}
                        page={page}
                        isTop={top}
                        closing={top && closing}
                        onBack={onBack}
                        onClosed={onClosed}
                        setPage={setPage}
                        tabs={tabs}
                        onChangeTabs={onChangeTabs}
                        onNovelReaderChange={onNovelReaderChange}
                        openNoteId={openNoteId}
                        onOpenNoteConsumed={onOpenNoteConsumed}
                        incomingShare={incomingShare}
                        onIncomingConsumed={onIncomingConsumed}
                        libKind={libKind}
                        dramaResume={dramaResume}
                        onResumeConsumed={onResumeConsumed}
                        playerActive={playerActive}
                        onStartPlay={onStartPlay}
                    />
                );
            })}
        </>
    );
}

function SubPageLayer({
    page,
    isTop,
    closing,
    onBack,
    onClosed,
    setPage,
    tabs,
    onChangeTabs,
    onNovelReaderChange,
    openNoteId,
    onOpenNoteConsumed,
    incomingShare,
    onIncomingConsumed,
    libKind,
    dramaResume,
    onResumeConsumed,
    playerActive,
    onStartPlay,
}: {
    page: SubPageId;
    isTop: boolean;
    closing: boolean;
    onBack: () => void;
    onClosed: () => void;
    setPage: (id: SubPageId | null) => void;
    tabs: ToolboxId[];
    onChangeTabs: (next: ToolboxId[]) => void;
    onNovelReaderChange: (open: boolean) => void;
    openNoteId: string | null;
    onOpenNoteConsumed: () => void;
    incomingShare: SharedMedia[] | null;
    onIncomingConsumed: () => void;
    libKind: LibraryKind;
    dramaResume: DramaProgress | null;
    onResumeConsumed: () => void;
    playerActive: boolean;
    onStartPlay: (detail: DramaPlayRequest['detail'], epIndex: number, source: DramaPlayRequest['source']) => void;
}) {
    const p = usePalette();
    const nav = useNavigation<any>();
    const insets = useSafeAreaInsets();
    const { width } = useWindowDimensions();
    const slide = useRef(new Animated.Value(1)).current;
    const enteredRef = useRef(false);
    const onClosedRef = useRef(onClosed);
    onClosedRef.current = onClosed;

    useEffect(() => {
        if (!isTop || enteredRef.current) return;
        enteredRef.current = true;
        Animated.timing(slide, {
            toValue: 0,
            duration: 290,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
    }, [isTop, slide]);

    useEffect(() => {
        if (!isTop || !closing) return;
        Animated.timing(slide, {
            toValue: 1,
            duration: 250,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
        }).start(({ finished }) => {
            if (finished) onClosedRef.current();
        });
    }, [closing, isTop, slide]);

    let content: React.ReactNode = null;
    if (page === 'general') {
        content = (
            <GeneralSettingsPage
                onBack={onBack}
                tabs={tabs}
                onChangeTabs={onChangeTabs}
                onOpenTheme={() => setPage('theme')}
                onOpenLanguage={() => setPage('language')}
                onOpenDramaConfig={() => setPage('dramaConfig')}
                onOpenMusicConfig={() => setPage('musicConfig')}
                onOpenNovelConfig={() => setPage('novelConfig')}
                onOpenToolboxLayout={() => setPage('toolboxLayout')}
                onOpenHomeComponents={() => setPage('components')}
                onOpenTimer={() => setPage('timer')}
                onOpenBackup={() => setPage('backup')}
                onOpenManual={() => setPage('manual')}
                onOpenAbout={() => setPage('about')}
            />
        );
    } else if (page === 'theme') content = <ThemePage onBack={onBack} />;
    else if (page === 'language') content = <LanguagePage onBack={onBack} />;
    else if (page === 'timer') content = <TimerPage onBack={onBack} />;
    else if (page === 'timerHome') content = <TimerPage onBack={onBack} fromHome />;
    else if (page === 'components') content = <HomeComponentsPage onBack={onBack} />;
    else if (page === 'backup') content = <BackupPage onBack={onBack} />;
    else if (page === 'sources') content = <SourcesPage onBack={onBack} />;
    else if (page === 'manual') content = <ManualPage onBack={onBack} />;
    else if (page === 'about') content = <AboutPage onBack={onBack} />;
    else if (page === 'toolboxLayout') content = <ToolboxLayoutPage onBack={onBack} />;
    else if (page === 'dramaConfig') {
        content = (
            <DramaConfigPage
                onBack={onBack}
                onOpenSources={() => setPage('sources')}
                onOpenDownloads={() => setPage('downloads')}
                onOpenBiliLogin={() => setPage('biliLogin')}
            />
        );
    } else if (page === 'biliLogin') content = <BiliLoginPage onBack={onBack} />;
    else if (page === 'downloads') content = <DownloadsPage onBack={onBack} />;
    else if (page === 'musicConfig') {
        content = (
            <MusicConfigPage
                onBack={onBack}
                onOpenPlugins={() => nav.navigate('PluginManager')}
                onOpenDownloads={() => nav.navigate('DownloadManager')}
                onOpenLocal={() => nav.navigate('LocalMusic')}
                onOpenTimer={() => setPage('timer')}
            />
        );
    } else if (page === 'watermark') content = <WatermarkScreen onBack={onBack} />;
    else if (page === 'novelConfig') content = <NovelSourceManager onBack={onBack} title="小说配置" />;
    else if (page === 'dev') content = <DevScreen onBack={onBack} />;
    else if (page === 'novel') content = <NovelScreen onBack={onBack} onReaderChange={onNovelReaderChange} />;
    else if (page === 'album') {
        content = (
            <AlbumScreen
                incoming={isTop ? incomingShare : null}
                onIncomingConsumed={onIncomingConsumed}
                onBack={onBack}
            />
        );
    } else if (page === 'notes') {
        content = <NotesScreen openNoteId={openNoteId} onOpenNoteConsumed={onOpenNoteConsumed} onBack={onBack} />;
    } else if (page === 'music') {
        content = <MusicScreen onBack={onBack} onOpenSettings={() => setPage('musicConfig')} />;
    }
    else if (page === 'drama') {
        content = (
            <DramaScreen
                onBack={onBack}
                onOpenSettings={() => setPage('dramaConfig')}
                onOpenDownloads={() => setPage('downloads')}
                playerActive={playerActive}
                resumeRequest={dramaResume}
                onResumeConsumed={onResumeConsumed}
                onStartPlay={onStartPlay}
            />
        );
    } else if (page === 'library') content = <LibraryScreen initialKind={libKind} onBack={onBack} />;

    const isModulePage =
        page === 'album' || page === 'notes' || page === 'music' || page === 'drama' || page === 'library';

    const translateX = slide.interpolate({ inputRange: [0, 1], outputRange: [0, width] });

    return (
        <Animated.View
            pointerEvents={isTop ? 'auto' : 'none'}
            style={[
                styles.subOverlay,
                {
                    // 新主题透出根部的 SceneBackdrop，基础浅/深沿用不透明底色
                    backgroundColor: p.screenBg === 'transparent' ? 'transparent' : p.screenBg,
                    transform: [{ translateX }],
                },
            ]}
        >
            {p.screenBg === 'transparent' ? <SceneBackdrop /> : null}
            {isModulePage ? (
                <View
                    style={{
                        flex: 1,
                        paddingTop: insets.top,
                        backgroundColor: p.screenBg === 'transparent' ? 'transparent' : p.screenBg,
                    }}
                >
                    {content}
                </View>
            ) : (
                content
            )}
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    subOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 800,
        elevation: 24,
        shadowColor: '#000000',
        shadowOpacity: 0.18,
        shadowRadius: 18,
        shadowOffset: { width: -6, height: 0 },
    },
    navWrap: { position: 'absolute', left: 14, right: 14 },
    nav: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 25,
        borderWidth: 1,
        paddingHorizontal: 5,
        paddingVertical: 6,
        shadowColor: '#000000',
        shadowRadius: 18,
        shadowOffset: { width: 0, height: 9 },
        elevation: 14,
    },
    tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 1 },
    iconCapsule: { width: 44, height: 29, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    newCapsule: { minWidth: 52, height: 48, borderRadius: 17, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});