import { FlashList } from '@shopify/flash-list';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
    Alert,
    Animated,
    KeyboardAvoidingView,
    LayoutAnimation,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    Share,
    StyleSheet,
    TextInput,
    View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
    countWords,
    createCategory,
    createNote,
    deleteCategory,
    deleteNote,
    formatDateTime,
    formatRelative,
    getNote,
    getSetting,
    listCategories,
    listNotes,
    renameCategory,
    restoreNote,
    setNotesPinned,
    setSetting,
    updateNote,
    useDbVersion,
    type Category,
    type Note,
} from '../db';
import { useTrn } from '../i18n';
import { Icon, type IconName } from '../icons';
import { chipColorsOf, SceneBackdrop, shadowFor, sheetBgOf, usePalette } from '../theme';
import { EmptyState, Field, HomeBackButton, HomePageTitle, HomeTopBar, PrimaryButton, RoundButton, Sheet, T } from '../ui';

type SortMode = 'created' | 'updated';
type EditorState = { key: number; id: string | null } | null;
type NotesViewMode = 'card' | 'list';

export function NotesScreen({
    openNoteId,
    onOpenNoteConsumed,
    onBack,
}: {
    openNoteId?: string | null;
    onOpenNoteConsumed?: () => void;
    onBack?: () => void;
}) {
    const p = usePalette();
    const { trn } = useTrn();
    const insets = useSafeAreaInsets();
    const dbVer = useDbVersion();
    const canGoBack = !!onBack;
    const [search, setSearch] = useState('');
    const [categoryId, setCategoryId] = useState<string | null>(null);
    const [sortMode, setSortMode] = useState<SortMode>('created');
    const [selectMode, setSelectMode] = useState(false);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [moreOpen, setMoreOpen] = useState(false);
    const [catManageOpen, setCatManageOpen] = useState(false);
    const [batchMoveOpen, setBatchMoveOpen] = useState(false);
    const [editor, setEditor] = useState<EditorState>(null);
    const [newCatName, setNewCatName] = useState('');
    const [undoNote, setUndoNote] = useState<Note | null>(null);
    const [sticky, setSticky] = useState(false);
    const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const listRef = useRef<any>(null);
    const headerHRef = useRef(0);
    const lastScrollRef = useRef(0);
    const [viewMode, setViewMode] = useState<NotesViewMode>(() =>
        getSetting('notes_view_mode', 'card') === 'list' ? 'list' : 'card',
    );
    const [moreSection, setMoreSection] = useState<'view' | 'sort' | null>(null);

    useEffect(() => {
        return () => {
            if (undoTimer.current) clearTimeout(undoTimer.current);
        };
    }, []);

    const categories = useMemo(() => listCategories(), [dbVer]);
    const notes = useMemo(() => {
        const list = listNotes(search, categoryId);
        return [...list].sort((a, b) => {
            const ap = a.pinned_at ? 1 : 0;
            const bp = b.pinned_at ? 1 : 0;
            if (ap !== bp) return bp - ap;
            if (ap === 1) return b.updated_at - a.updated_at;
            return sortMode === 'created' ? b.created_at - a.created_at : b.updated_at - a.updated_at;
        });
    }, [search, categoryId, sortMode, dbVer]);
    const allNotes = useMemo(() => listNotes(), [dbVer]);
    const selectedNotes = useMemo(() => allNotes.filter(n => selected.has(n.id)), [allNotes, selected]);
    const selectedAllPinned = selectedNotes.length > 0 && selectedNotes.every(n => !!n.pinned_at);

    const resetScroll = useCallback(() => {
        lastScrollRef.current = 0;
        setSticky(false);
        listRef.current?.scrollToOffset?.({ offset: 0, animated: false });
    }, []);

    // 分类 / 搜索 / 排序 / 视图切换后，等新数据渲染完成再强制回顶并复位吸顶头，
    // 避免列表仍停在旧偏移量、吸顶头却已隐藏导致整条标题栏消失
    const listResetKey = `${viewMode}|${categoryId ?? 'all'}|${sortMode}|${search}`;
    useEffect(() => {
        let r2: ReturnType<typeof requestAnimationFrame> | null = null;
        const r1 = requestAnimationFrame(() => {
            listRef.current?.scrollToOffset?.({ offset: 0, animated: false });
            setSticky(false);
            r2 = requestAnimationFrame(() => {
                listRef.current?.scrollToOffset?.({ offset: 0, animated: false });
                setSticky(false);
            });
        });
        return () => {
            cancelAnimationFrame(r1);
            if (r2) cancelAnimationFrame(r2);
        };
    }, [listResetKey]);

    const exitSelect = useCallback(() => {
        setSelectMode(false);
        setSelected(new Set());
    }, []);

    useEffect(() => {
        if (categoryId && !categories.some(c => c.id === categoryId)) {
            setCategoryId(null);
            exitSelect();
            resetScroll();
        }
    }, [categories, categoryId, exitSelect, resetScroll]);

    useEffect(() => {
        setSelected(prev => {
            if (prev.size === 0) return prev;
            const valid = new Set(allNotes.map(n => n.id));
            let changed = false;
            const next = new Set<string>();
            prev.forEach(id => {
                if (valid.has(id)) next.add(id);
                else changed = true;
            });
            return changed ? next : prev;
        });
    }, [allNotes]);

    useEffect(() => {
        if (!openNoteId) return;
        setEditor({ key: Date.now(), id: openNoteId });
        onOpenNoteConsumed?.();
         
    }, [openNoteId]);

    const changeSearch = (value: string) => {
        setSearch(value);
        if (selectMode || selected.size > 0) exitSelect();
        resetScroll();
    };

    const changeCategory = (id: string | null) => {
        setCategoryId(id);
        if (selectMode || selected.size > 0) exitSelect();
        resetScroll();
    };

    const openMore = () => {
        setMoreSection(null);
        setMoreOpen(true);
    };

    const applyViewMode = (mode: NotesViewMode) => {
        setViewMode(mode);
        setSetting('notes_view_mode', mode);
        setMoreOpen(false);
        setMoreSection(null);
        exitSelect();
        resetScroll();
    };

    const applySortMode = (mode: SortMode) => {
        setSortMode(mode);
        setMoreOpen(false);
        setMoreSection(null);
        exitSelect();
        resetScroll();
    };

    const toggleSelect = (id: string) => {
        setSelected(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const openNew = () => {
        // 不再一按就写一条空笔记：编辑器关闭时只有真正写了内容才落库
        setEditor({ key: Date.now(), id: null });
    };

    const swipeDelete = (note: Note) => {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        deleteNote(note.id);
        setUndoNote(note);
        if (undoTimer.current) clearTimeout(undoTimer.current);
        undoTimer.current = setTimeout(() => {
            setUndoNote(null);
            undoTimer.current = null;
        }, 5000);
    };

    const undoDelete = () => {
        if (!undoNote) return;
        if (undoTimer.current) {
            clearTimeout(undoTimer.current);
            undoTimer.current = null;
        }
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        restoreNote(undoNote.id);
        setUndoNote(null);
    };

    const batchDelete = () => {
        if (selected.size === 0) return;
        Alert.alert('删除笔记', `删除选中的 ${selected.size} 条笔记？`, [
            { text: '取消', style: 'cancel' },
            {
                text: '删除',
                style: 'destructive',
                onPress: () => {
                    selected.forEach(id => deleteNote(id));
                    exitSelect();
                },
            },
        ]);
    };

    const batchMove = (target: string | null) => {
        selected.forEach(id => updateNote(id, { category_id: target }));
        setBatchMoveOpen(false);
        exitSelect();
    };

    const batchPin = () => {
        if (selected.size === 0) return;
        setNotesPinned([...selected], !selectedAllPinned);
        exitSelect();
    };

    const onListScroll = (e: any) => {
        const y = Number(e?.nativeEvent?.contentOffset?.y ?? 0);
        if (Math.abs(y - lastScrollRef.current) < 4) return;
        lastScrollRef.current = y;
        const show = headerHRef.current > 20 && y > headerHRef.current - 10;
        setSticky(prev => (prev === show ? prev : show));
    };

    const barBottom = insets.bottom + (canGoBack ? 22 : 86);
    const contentBottom = insets.bottom + (canGoBack ? 124 : 164);
    const useThemedSurface = p.isNewTheme && p.themeId !== 'glass' && p.themeId !== 'neu' && p.themeId !== 'neon';
    const searchBg = useThemedSurface ? p.surface2 : p.mode === 'dark' ? p.surface2 : '#EBEBE7';
    const categoryBar = (
        <NotesCategoryBar
            categories={categories}
            categoryId={categoryId}
            onManage={() => setCatManageOpen(true)}
            onSelect={changeCategory}
        />
    );
    const actions = (
        <View style={styles.topActions}>
            <RoundButton
                icon={selectMode ? 'close' : 'plus'}
                size={38}
                bg={p.card}
                color={p.ink}
                border
                onPress={() => (selectMode ? exitSelect() : openNew())}
            />
            <RoundButton icon="more" size={38} bg={p.card} color={p.ink} border onPress={openMore} />
        </View>
    );
    const headerBlock = (
        <View
            style={{ marginHorizontal: -13 }}
            onLayout={e => {
                headerHRef.current = e.nativeEvent.layout.height;
            }}
        >
            {canGoBack ? (
                <>
                    <HomeTopBar onBack={onBack!} right={actions} />
                    <HomePageTitle title="笔记" style={{ paddingBottom: 12 }} />
                </>
            ) : (
                <View style={styles.tabHeadRow}>
                    <T size={32} weight="500" color={p.ink} numberOfLines={1} style={{ lineHeight: 40, letterSpacing: -0.2 }}>
                        笔记
                    </T>
                    {actions}
                </View>
            )}
            <View style={{ paddingHorizontal: 18, paddingBottom: 10 }}>
                <View style={[styles.homeSearchWrap, { backgroundColor: searchBg }]}>
                    <Icon name="search" size={17} color={p.muted} strokeWidth={2} />
                    <TextInput
                        value={search}
                        onChangeText={changeSearch}
                        placeholder={trn('搜索')}
                        placeholderTextColor={p.faint}
                        style={[styles.searchInput, { color: p.ink }]}
                        returnKeyType="search"
                        accessibilityLabel="搜索笔记"
                    />
                    {search ? (
                        <Pressable onPress={() => changeSearch('')} hitSlop={10}>
                            <Icon name="close" size={16} color={p.muted} />
                        </Pressable>
                    ) : null}
                </View>
            </View>
            {categoryBar}
        </View>
    );

    const renderCard = (item: Note) => (
        <HomeNoteCard
            note={item}
            mode={viewMode === 'list' ? 'list' : 'card'}
            selectMode={selectMode}
            selected={selected.has(item.id)}
            categoryName={categories.find(c => c.id === item.category_id)?.name}
            onPress={() => (selectMode ? toggleSelect(item.id) : setEditor({ key: Date.now(), id: item.id }))}
            onLongPress={() => {
                if (!selectMode) {
                    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
                    setSelectMode(true);
                    setSelected(new Set([item.id]));
                }
            }}
        />
    );

    return (
        <View style={{ flex: 1, backgroundColor: p.screenBg }}>
            <FlashList
                key={`${viewMode}-${categoryId ?? 'all'}`}
                ref={listRef}
                data={notes}
                extraData={{ selectMode, selected, viewMode, categories }}
                keyExtractor={(item: Note) => item.id}
                masonry={viewMode === 'card'}
                numColumns={viewMode === 'card' ? 2 : 1}
                optimizeItemArrangement={false}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                scrollEventThrottle={16}
                onScroll={onListScroll}
                contentContainerStyle={{ paddingHorizontal: 13, paddingBottom: contentBottom }}
                ListHeaderComponent={headerBlock}
                ListEmptyComponent={
                    <View style={{ paddingTop: 54 }}>
                        <EmptyState
                            icon="note"
                            title={search ? '没有找到相关笔记' : '还没有笔记'}
                            hint={search ? '换个关键词试试' : '点右上角「+」新建，支持 Markdown 与分类'}
                        />
                    </View>
                }
                renderItem={({ item }: { item: Note }) => (
                    <View style={{ paddingHorizontal: 5, paddingBottom: 10 }}>
                        {selectMode ? (
                            renderCard(item)
                        ) : (
                            <SwipeNoteRow enabled={!selectMode} onDelete={() => swipeDelete(item)}>
                                {renderCard(item)}
                            </SwipeNoteRow>
                        )}
                    </View>
                )}
            />

            {sticky ? (
                <View style={[styles.stickyOverlay, { backgroundColor: sheetBgOf(p) }]}>
                    <View style={styles.homeTopBar}>
                        {canGoBack ? <HomeBackButton onPress={onBack!} /> : null}
                        <View pointerEvents="none" style={styles.homeTopCenter}>
                            <T size={17} weight="700" color={p.ink}>笔记</T>
                        </View>
                        {actions}
                    </View>
                    {categoryBar}
                </View>
            ) : null}

            {selectMode ? (
                <View
                    style={[
                        styles.batchBar,
                        { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, bottom: barBottom, ...shadowFor(p) },
                    ]}
                >
                    <T size={12} color={p.muted} style={{ marginRight: 4 }}>已选 {selected.size}</T>
                    <PrimaryButton label="改分类" tone="soft" onPress={() => setBatchMoveOpen(true)} disabled={selected.size === 0} style={{ flex: 1, paddingHorizontal: 6 }} />
                    <PrimaryButton label={selectedAllPinned ? '取消置顶' : '置顶'} tone="soft" onPress={batchPin} disabled={selected.size === 0} style={{ flex: 1, paddingHorizontal: 6 }} />
                    <PrimaryButton label="删除" tone="danger" icon="trash" onPress={batchDelete} disabled={selected.size === 0} style={{ flex: 1, paddingHorizontal: 6 }} />
                </View>
            ) : null}

            {undoNote && !selectMode ? (
                <View
                    style={[
                        styles.undoBar,
                        { backgroundColor: p.ink, bottom: barBottom, ...shadowFor(p) },
                    ]}
                >
                    <T size={12.5} weight="600" color={p.bg} numberOfLines={1} style={{ flex: 1 }}>
                        已删除「{undoNote.title?.trim() || '无标题笔记'}」
                    </T>
                    <Pressable onPress={undoDelete} hitSlop={10} style={styles.undoBtn}>
                        <T size={12.5} weight="800" color={p.bg}>撤销</T>
                    </Pressable>
                </View>
            ) : null}

            <NoteEditor
                editor={editor}
                categories={categories}
                onClose={() => setEditor(null)}
            />

            {moreOpen ? (
                <>
                    <Pressable
                        style={[StyleSheet.absoluteFill, { zIndex: 80 }]}
                        onPress={() => {
                            setMoreOpen(false);
                            setMoreSection(null);
                        }}
                    />
                    <View
                        style={[
                            styles.morePanel,
                            {
                                top: 50,
                                backgroundColor: p.skin === 'glass' && !p.isNewTheme ? 'rgba(255,255,255,0.96)' : sheetBgOf(p),
                                borderColor: p.cardBorder ?? p.line,
                                shadowColor: '#000000',
                                shadowOpacity: p.mode === 'dark' ? 0.4 : 0.16,
                            },
                        ]}
                    >
                        {moreSection === null ? (
                            <>
                                <NotesMoreRow
                                    icon={viewMode === 'card' ? 'grid' : 'list'}
                                    title="切换视图"
                                    subtitle={viewMode === 'card' ? '卡片视图' : '列表视图'}
                                    onPress={() => setMoreSection('view')}
                                />
                                <NotesMoreRow
                                    icon="sliders"
                                    title="排序方式"
                                    subtitle={sortMode === 'created' ? '按写入时间' : '按最后修改'}
                                    onPress={() => setMoreSection('sort')}
                                />
                                <NotesMoreRow
                                    icon="check"
                                    title="批量管理"
                                    subtitle="多选、置顶、删除"
                                    onPress={() => {
                                        setMoreOpen(false);
                                        setSelectMode(true);
                                    }}
                                />
                                <NotesMoreRow
                                    icon="folder"
                                    title="分类管理"
                                    subtitle={`${categories.length} 个分类`}
                                    onPress={() => {
                                        setMoreOpen(false);
                                        setCatManageOpen(true);
                                    }}
                                    last
                                />
                            </>
                        ) : (
                            <>
                                {moreSection === 'view' ? (
                                    <NotesMoreRow
                                        icon={viewMode === 'card' ? 'grid' : 'list'}
                                        title="切换视图"
                                        subtitle={viewMode === 'card' ? '卡片视图' : '列表视图'}
                                        expanded
                                        onPress={() => setMoreSection(null)}
                                    />
                                ) : (
                                    <NotesMoreRow
                                        icon="sliders"
                                        title="排序方式"
                                        subtitle={sortMode === 'created' ? '按写入时间' : '按最后修改'}
                                        expanded
                                        onPress={() => setMoreSection(null)}
                                    />
                                )}
                                <View style={[styles.moreDivider, { backgroundColor: p.line }]} />
                                {moreSection === 'view' ? (
                                    <>
                                        <NotesMoreOption
                                            label="列表视图"
                                            active={viewMode === 'list'}
                                            onPress={() => applyViewMode('list')}
                                        />
                                        <NotesMoreOption
                                            label="卡片视图"
                                            active={viewMode === 'card'}
                                            onPress={() => applyViewMode('card')}
                                            last
                                        />
                                    </>
                                ) : (
                                    <>
                                        <NotesMoreOption
                                            label="按写入时间"
                                            active={sortMode === 'created'}
                                            onPress={() => applySortMode('created')}
                                        />
                                        <NotesMoreOption
                                            label="按最后修改"
                                            active={sortMode === 'updated'}
                                            onPress={() => applySortMode('updated')}
                                            last
                                        />
                                    </>
                                )}
                            </>
                        )}
                    </View>
                </>
            ) : null}

            <Sheet visible={catManageOpen} onClose={() => setCatManageOpen(false)} title="分类管理">
                <ScrollView style={{ maxHeight: 330 }}>
                    {categories.map(c => (
                        <CategoryRow key={c.id} category={c} />
                    ))}
                    {categories.length === 0 ? <T size={12} color={p.muted} style={{ marginBottom: 8 }}>还没有分类</T> : null}
                </ScrollView>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, marginBottom: 8 }}>
                    <Field value={newCatName} onChangeText={setNewCatName} placeholder="新分类名称" style={{ flex: 1 }} />
                    <PrimaryButton
                        label="添加"
                        icon="plus"
                        onPress={() => {
                            if (!newCatName.trim()) return;
                            createCategory(newCatName);
                            setNewCatName('');
                        }}
                    />
                </View>
            </Sheet>

            <Sheet visible={batchMoveOpen} onClose={() => setBatchMoveOpen(false)} title="移动到分类">
                <Pressable onPress={() => batchMove(null)} style={[styles.moveRow, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                    <Icon name="folder" size={18} color={p.muted} />
                    <T size={14} weight="600" style={{ marginLeft: 8 }}>未分类</T>
                </Pressable>
                {categories.map(c => (
                    <Pressable key={c.id} onPress={() => batchMove(c.id)} style={[styles.moveRow, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                        <Icon name="folder" size={18} color={p.muted} />
                        <T size={14} weight="600" style={{ marginLeft: 8 }}>{c.name}</T>
                    </Pressable>
                ))}
                <View style={{ height: 8 }} />
            </Sheet>
        </View>
    );
}

function noteSummary(note: Note): string {
    return note.body.replace(/[#>*`\-\[\]\(\)]/g, '').replace(/\s+/g, ' ').trim();
}

function NotesCategoryBar({
    categories,
    categoryId,
    onManage,
    onSelect,
}: {
    categories: Category[];
    categoryId: string | null;
    onManage: () => void;
    onSelect: (id: string | null) => void;
}) {
    const p = usePalette();
    const chip = chipColorsOf(p);
    const inactiveStyle = {
        backgroundColor: p.card,
        borderColor: p.cardBorder ?? (p.mode === 'dark' ? p.line : 'rgba(20,20,22,0.05)'),
    };
    const activeStyle = { backgroundColor: chip.activeBg };
    const activeInk = chip.activeInk;
    return (
        <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingHorizontal: 18, alignItems: 'center', paddingBottom: 10 }}
        >
            <Pressable onPress={onManage} style={[styles.homeFolderPill, inactiveStyle]} accessibilityLabel="分类管理">
                <Icon name="folder" size={17} color={p.ink2} strokeWidth={1.9} />
            </Pressable>
            <Pressable
                onPress={() => onSelect(null)}
                style={[styles.homeCatPill, categoryId === null ? activeStyle : inactiveStyle]}
            >
                <T size={13} weight={categoryId === null ? '800' : '600'} color={categoryId === null ? activeInk : p.ink2}>
                    全部
                </T>
            </Pressable>
            {categories.map(c => {
                const active = categoryId === c.id;
                return (
                    <Pressable
                        key={c.id}
                        onPress={() => onSelect(active ? null : c.id)}
                        style={[styles.homeCatPill, active ? activeStyle : inactiveStyle]}
                    >
                        <T size={13} weight={active ? '800' : '600'} color={active ? activeInk : p.ink2} numberOfLines={1}>
                            {c.name}
                        </T>
                    </Pressable>
                );
            })}
        </ScrollView>
    );
}

function NotePressable({
    onPress,
    onLongPress,
    children,
}: {
    onPress: () => void;
    onLongPress?: () => void;
    children: ReactNode;
}) {
    const cb = useRef({ onPress, onLongPress });
    cb.current = { onPress, onLongPress };
    const gesture = useMemo(
        () =>
            Gesture.Race(
                Gesture.LongPress()
                    .minDuration(380)
                    .maxDistance(14)
                    .shouldCancelWhenOutside(true)
                    .runOnJS(true)
                    .onStart(() => {
                        cb.current.onLongPress?.();
                    }),
                Gesture.Tap()
                    .maxDuration(350)
                    .runOnJS(true)
                    .onEnd((_e: any, success: boolean) => {
                        if (success) cb.current.onPress();
                    }),
            ),
        [],
    );
    return (
        <GestureDetector gesture={gesture}>
            <View>{children}</View>
        </GestureDetector>
    );
}

const SWIPE_ACTION_W = 72;

/** 卡片/列表项左滑：只露出 72dp 红色删除按钮，点按钮才删除（不再滑过半张误删） */
function SwipeNoteRow({
    children,
    onDelete,
    enabled = true,
}: {
    children: ReactNode;
    onDelete: () => void;
    enabled?: boolean;
}) {
    const tx = useRef(new Animated.Value(0)).current;
    const openedRef = useRef(false);
    const [opened, setOpened] = useState(false);
    const startRef = useRef(0);
    const curRef = useRef(0);
    const movedRef = useRef(false);
    const onDeleteRef = useRef(onDelete);
    onDeleteRef.current = onDelete;

    const finish = useCallback(
        (open: boolean) => {
            openedRef.current = open;
            setOpened(open);
            Animated.spring(tx, {
                toValue: open ? -SWIPE_ACTION_W : 0,
                useNativeDriver: true,
                damping: 20,
                stiffness: 220,
                mass: 0.7,
            }).start();
        },
        [tx],
    );

    useEffect(() => {
        if (!enabled && openedRef.current) finish(false);
    }, [enabled, finish]);

    const pan = useMemo(
        () =>
            Gesture.Pan()
                .enabled(enabled)
                .activeOffsetX([-14, 14])
                .failOffsetY([-10, 10])
                .runOnJS(true)
                .onBegin(() => {
                    startRef.current = openedRef.current ? -SWIPE_ACTION_W : 0;
                    curRef.current = startRef.current;
                    movedRef.current = false;
                })
                .onUpdate((e: any) => {
                    movedRef.current = true;
                    const next = Math.max(-SWIPE_ACTION_W, Math.min(0, startRef.current + e.translationX));
                    curRef.current = next;
                    tx.setValue(next);
                })
                .onFinalize(() => {
                    if (!movedRef.current) return;
                    movedRef.current = false;
                    finish(curRef.current < -34);
                }),
        [enabled, finish, tx],
    );

    return (
        <View style={styles.swipeWrap}>
            <Animated.View
                pointerEvents={opened ? 'auto' : 'none'}
                style={[
                    styles.swipeDeleteWrap,
                    { opacity: tx.interpolate({ inputRange: [-24, 0], outputRange: [1, 0], extrapolate: 'clamp' }) },
                ]}
            >
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="删除笔记"
                    onPress={() => {
                        finish(false);
                        onDeleteRef.current();
                    }}
                    style={({ pressed }) => [styles.swipeDeleteBtn, pressed && { opacity: 0.78 }]}
                >
                    <Icon name="trash" size={17} color="#FFFFFF" strokeWidth={2.2} />
                    <T size={10.5} weight="700" color="#FFFFFF" style={{ marginTop: 2 }}>删除</T>
                </Pressable>
            </Animated.View>
            <GestureDetector gesture={pan}>
                <Animated.View style={{ transform: [{ translateX: tx }], zIndex: 1, backgroundColor: 'transparent' }}>
                    {children}
                </Animated.View>
            </GestureDetector>
        </View>
    );
}

/** 统一笔记卡：卡片视图两列错落（最多 4 行摘要），列表视图单列大卡（摘要 1 行） */
function HomeNoteCard({
    note,
    mode,
    selectMode,
    selected,
    categoryName,
    onPress,
    onLongPress,
}: {
    note: Note;
    mode: 'card' | 'list';
    selectMode: boolean;
    selected: boolean;
    categoryName?: string;
    onPress: () => void;
    onLongPress: () => void;
}) {
    const p = usePalette();
    const title = note.title.trim() || '无标题';
    const summary = noteSummary(note);
    const pinned = !!note.pinned_at;
    const reserveRight = selectMode || pinned;
    return (
        <NotePressable onPress={onPress} onLongPress={onLongPress}>
            <View
                style={[
                    styles.homeNoteCard,
                    mode === 'list' && styles.homeNoteCardList,
                    {
                        backgroundColor: p.card,
                        borderColor: selected ? p.ink : p.cardBorder ?? (p.mode === 'dark' ? p.line : 'transparent'),
                        ...shadowFor(p),
                    },
                ]}
            >
                {selectMode ? (
                    <View
                        style={[
                            styles.homeCheck,
                            selected
                                ? { backgroundColor: p.ink, borderColor: p.ink }
                                : { backgroundColor: p.card, borderColor: p.line2 },
                        ]}
                    >
                        {selected ? <Icon name="check" size={11} color={p.bg} strokeWidth={2.6} /> : null}
                    </View>
                ) : pinned ? (
                    <View style={styles.homePin}>
                        <Icon name="pin" size={13} color={p.muted} strokeWidth={2} />
                    </View>
                ) : null}
                <T
                    size={mode === 'list' ? 15.5 : 16}
                    weight="700"
                    color={p.ink}
                    numberOfLines={mode === 'list' ? 1 : 2}
                    style={{ lineHeight: 22, paddingRight: reserveRight ? 24 : 0 }}
                >
                    {title}
                </T>
                <T
                    size={12.5}
                    color={p.muted}
                    numberOfLines={mode === 'list' ? 1 : 4}
                    style={{ marginTop: 6, lineHeight: 19.5 }}
                >
                    {summary || '空白笔记'}
                </T>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 6 }}>
                    <T size={10.5} color={p.faint}>
                        {formatRelative(note.updated_at)}
                    </T>
                    {categoryName ? (
                        <View style={[styles.homeCatTag, { backgroundColor: p.surface2 }]}>
                            <T size={9.5} weight="600" color={p.muted} numberOfLines={1}>{categoryName}</T>
                        </View>
                    ) : null}
                </View>
            </View>
        </NotePressable>
    );
}

function NotesMoreRow({
    icon,
    title,
    subtitle,
    onPress,
    expanded,
    last,
}: {
    icon: IconName;
    title: string;
    subtitle: string;
    onPress: () => void;
    expanded?: boolean;
    last?: boolean;
}) {
    const p = usePalette();
    return (
        <Pressable
            onPress={onPress}
            style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 8,
                paddingVertical: 9,
                borderRadius: 12,
                marginBottom: last ? 0 : 2,
                opacity: pressed ? 0.68 : 1,
            })}
        >
            <View
                style={{
                    width: 32,
                    height: 32,
                    borderRadius: 10,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: p.surface2,
                }}
            >
                <Icon name={icon} size={17} color={p.ink2} strokeWidth={1.9} />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
                <T size={14} weight="700" color={p.ink}>{title}</T>
                <T size={10.5} color={p.muted} style={{ marginTop: 1 }}>{subtitle}</T>
            </View>
            {expanded ? (
                <View style={{ transform: [{ rotate: '180deg' }] }}>
                    <Icon name="chevronDown" size={15} color={p.muted} />
                </View>
            ) : (
                <Icon name="next" size={15} color={p.faint} />
            )}
        </Pressable>
    );
}

function NotesMoreOption({
    label,
    active,
    onPress,
    last,
}: {
    label: string;
    active: boolean;
    onPress: () => void;
    last?: boolean;
}) {
    const p = usePalette();
    const blue = p.mode === 'dark' ? '#82A4FF' : '#4A74E8';
    return (
        <Pressable
            onPress={onPress}
            style={({ pressed }) => ({
                height: 40,
                flexDirection: 'row',
                alignItems: 'center',
                paddingLeft: 50,
                paddingRight: 16,
                marginBottom: last ? 2 : 0,
                opacity: pressed ? 0.65 : 1,
            })}
        >
            <T size={13.5} weight={active ? '800' : '600'} color={active ? blue : p.ink2}>
                {label}
            </T>
            {active ? (
                <View style={{ marginLeft: 'auto' }}>
                    <Icon name="check" size={15} color={blue} strokeWidth={2.3} />
                </View>
            ) : null}
        </Pressable>
    );
}

function CategoryRow({ category }: { category: Category }) {
    const p = usePalette();
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState(category.name);
    return (
        <View style={[styles.catRow, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
            {editing ? (
                <>
                    <Field value={name} onChangeText={setName} style={{ flex: 1, paddingVertical: 7 }} autoFocus />
                    <Pressable
                        onPress={() => {
                            if (name.trim()) renameCategory(category.id, name);
                            setEditing(false);
                        }}
                        style={styles.catAction}
                    >
                        <Icon name="check" size={18} color={p.ink} />
                    </Pressable>
                </>
            ) : (
                <>
                    <Icon name="folder" size={18} color={p.muted} />
                    <T size={14} weight="600" style={{ flex: 1, marginLeft: 8 }} numberOfLines={1}>{category.name}</T>
                    <Pressable onPress={() => setEditing(true)} style={styles.catAction}>
                        <Icon name="edit" size={17} color={p.muted} />
                    </Pressable>
                    <Pressable
                        onPress={() =>
                            Alert.alert('删除分类', `删除「${category.name}」？其下笔记会回到未分类。`, [
                                { text: '取消', style: 'cancel' },
                                { text: '删除', style: 'destructive', onPress: () => deleteCategory(category.id) },
                            ])
                        }
                        style={styles.catAction}
                    >
                        <Icon name="trash" size={17} color={p.danger} />
                    </Pressable>
                </>
            )}
        </View>
    );
}

function NoteEditor({
    editor,
    categories,
    onClose,
}: {
    editor: EditorState;
    categories: Category[];
    onClose: () => void;
}) {
    const p = usePalette();
    const { trn } = useTrn();
    const visible = !!editor;
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [categoryId, setCategoryId] = useState<string | null>(null);
    const [createdAt, setCreatedAt] = useState(Date.now());
    const [savedAt, setSavedAt] = useState<number | null>(null);
    const [catOpen, setCatOpen] = useState(false);
    const loadedKey = useRef<number | null>(null);
    const currentId = useRef<string | null>(null);
    const dirty = useRef(false);

    useEffect(() => {
        if (!editor) {
            loadedKey.current = null;
            currentId.current = null;
            return;
        }
        if (loadedKey.current === editor.key) return;
        loadedKey.current = editor.key;
        setCatOpen(false);
        if (editor.id) {
            const note = getNote(editor.id);
            currentId.current = editor.id;
            setTitle(note?.title ?? '');
            setBody(note?.body ?? '');
            setCategoryId(note?.category_id ?? null);
            setCreatedAt(note?.created_at ?? Date.now());
            setSavedAt(note?.updated_at ?? null);
        } else {
            // 新建：先给空白草稿，不立即写库
            currentId.current = null;
            setTitle('');
            setBody('');
            setCategoryId(null);
            setCreatedAt(Date.now());
            setSavedAt(null);
        }
        dirty.current = false;
    }, [editor]);

    const persist = (allowDeleteExisting = false): string | null => {
        const hasContent = title.trim().length > 0 || body.trim().length > 0;
        if (!currentId.current) {
            if (!hasContent) return null;
            const created = createNote({ title, body, category_id: categoryId });
            currentId.current = created.id;
            setCreatedAt(created.created_at);
        } else if (!hasContent) {
            // 空白记录不留库：编辑中不立即删（防止误清空），离开时再删除
            if (allowDeleteExisting) {
                deleteNote(currentId.current);
                currentId.current = null;
                setSavedAt(null);
                dirty.current = false;
            }
            return currentId.current;
        } else {
            updateNote(currentId.current, { title, body, category_id: categoryId });
        }
        setSavedAt(Date.now());
        dirty.current = false;
        return currentId.current;
    };

    useEffect(() => {
        if (!visible || !dirty.current) return;
        const timer = setTimeout(() => {
            persist();
        }, 650);
        return () => clearTimeout(timer);
         
    }, [title, body, categoryId, visible]);

    const close = () => {
        persist(true);
        onClose();
    };

    const share = async () => {
        persist();
        try {
            await Share.share({
                message: `${title.trim() || '无标题'}\n\n${body}\n\n写于 ${formatDateTime(createdAt)}`,
            });
        } catch {
            // 用户取消分享
        }
    };

    const remove = () => {
        if (!currentId.current) {
            onClose();
            return;
        }
        Alert.alert('删除笔记', '删除后无法恢复。', [
            { text: '取消', style: 'cancel' },
            {
                text: '删除',
                style: 'destructive',
                onPress: () => {
                    if (currentId.current) deleteNote(currentId.current);
                    dirty.current = false;
                    currentId.current = null;
                    onClose();
                },
            },
        ]);
    };

    const words = countWords(title + body);
    const categoryName = categories.find(c => c.id === categoryId)?.name ?? '未分类';

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
            <View style={{ flex: 1, backgroundColor: p.bg }}>
            {p.screenBg === 'transparent' ? <SceneBackdrop /> : null}
            <SafeAreaView style={{ flex: 1, backgroundColor: 'transparent' }} edges={['top', 'bottom']}>
                <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                    <View style={styles.editorTop}>
                        <RoundButton icon="back" onPress={close} />
                        <T size={15} weight="700" style={{ flex: 1, textAlign: 'center', marginHorizontal: 6 }} numberOfLines={1}>
                            编辑笔记
                        </T>
                        <RoundButton icon="share" onPress={share} />
                        <RoundButton icon="trash" onPress={remove} color={p.danger} />
                        <RoundButton icon="check" onPress={close} primary />
                    </View>
                    <ScrollView
                        style={{ flex: 1 }}
                        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}
                        keyboardShouldPersistTaps="handled"
                        showsVerticalScrollIndicator={false}
                    >
                        <Pressable
                            onPress={() => setCatOpen(true)}
                            style={[styles.catPill, { backgroundColor: p.surface2 }]}
                        >
                            <Icon name="folder" size={14} color={p.muted} />
                            <T size={12} weight="600" color={p.ink2} style={{ marginLeft: 5 }}>{categoryName}</T>
                        </Pressable>
                        <TextInput
                            value={title}
                            onChangeText={t => { dirty.current = true; setTitle(t); }}
                            placeholder={trn('标题')}
                            placeholderTextColor={p.faint}
                            style={[styles.titleInput, { color: p.ink }]}
                            maxFontSizeMultiplier={1.2}
                            multiline
                        />
                        <T size={12} color={p.muted} style={{ marginTop: 6 }}>
                            写于 {formatDateTime(createdAt)} · {words} 字 · {savedAt ? '已自动保存' : '编辑中'}
                        </T>
                        <TextInput
                            value={body}
                            onChangeText={t => { dirty.current = true; setBody(t); }}
                            placeholder={trn('开始写…')}
                            placeholderTextColor={p.faint}
                            style={[styles.bodyInput, { color: p.ink }]}
                            maxFontSizeMultiplier={1.2}
                            multiline
                            textAlignVertical="top"
                        />
                    </ScrollView>
                    <View style={[styles.mdBar, { backgroundColor: p.card, borderTopColor: p.line }]}>
                        {[
                                { label: 'H', insert: '\n## 标题\n' },
                                { label: 'B', insert: '**加粗**' },
                                { label: '•', insert: '\n- 列表项' },
                                { label: '☑', insert: '\n- [ ] 待办' },
                                { label: '“', insert: '\n> 引用\n' },
                                { label: '`', insert: '`代码`' },
                            ].map(btn => (
                                <Pressable
                                    key={btn.label}
                                    onPress={() => {
                                        dirty.current = true;
                                        setBody(prev => prev + btn.insert);
                                    }}
                                    style={[styles.mdBtn, { backgroundColor: p.surface2 }]}
                                >
                                    <T size={13} weight="700" color={p.ink2}>{btn.label}</T>
                                </Pressable>
                            ))}
                        </View>
                </KeyboardAvoidingView>
                <Sheet visible={catOpen} onClose={() => setCatOpen(false)} title="选择分类">
                    <Pressable
                        onPress={() => { setCategoryId(null); dirty.current = true; setCatOpen(false); }}
                        style={[styles.moveRow, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}
                    >
                        <Icon name="folder" size={18} color={p.muted} />
                        <T size={14} weight="600" style={{ marginLeft: 8 }}>未分类</T>
                    </Pressable>
                    {categories.map(c => (
                        <Pressable
                            key={c.id}
                            onPress={() => { setCategoryId(c.id); dirty.current = true; setCatOpen(false); }}
                            style={[styles.moveRow, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}
                        >
                            <Icon name="folder" size={18} color={p.muted} />
                            <T size={14} weight="600" style={{ marginLeft: 8 }}>{c.name}</T>
                        </Pressable>
                    ))}
                    <View style={{ height: 8 }} />
                </Sheet>
            </SafeAreaView>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    tabHeadRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingTop: 6,
        paddingBottom: 12,
    },
    topActions: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        marginLeft: 'auto',
    },
    homeTopBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingTop: 6,
        paddingBottom: 2,
        minHeight: 46,
    },
    homeTopCenter: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        alignItems: 'center',
        justifyContent: 'center',
    },
    stickyOverlay: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        zIndex: 30,
        elevation: 14,
        paddingBottom: 2,
    },
    homeSearchWrap: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderRadius: 16,
        height: 42,
        paddingHorizontal: 14,
    },
    homeFolderPill: {
        width: 42,
        height: 36,
        borderRadius: 18,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000000',
        shadowOpacity: 0.05,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
    },
    homeCatPill: {
        height: 36,
        minWidth: 58,
        paddingHorizontal: 16,
        borderRadius: 18,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000000',
        shadowOpacity: 0.05,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
    },
    homeNoteCard: {
        borderRadius: 18,
        padding: 15,
        borderWidth: 1,
        shadowColor: '#000000',
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 2,
    },
    homeNoteCardList: {
        borderRadius: 20,
        padding: 16,
    },
    homeCheck: {
        position: 'absolute',
        top: 12,
        right: 12,
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 2,
    },
    homePin: {
        position: 'absolute',
        top: 13,
        right: 13,
        zIndex: 2,
    },
    homeCatTag: {
        borderRadius: 6,
        paddingHorizontal: 6,
        paddingVertical: 2,
        maxWidth: 96,
    },
    morePanel: {
        position: 'absolute',
        right: 14,
        width: 246,
        borderRadius: 20,
        padding: 8,
        borderWidth: StyleSheet.hairlineWidth,
        shadowRadius: 22,
        shadowOffset: { width: 0, height: 10 },
        elevation: 24,
        zIndex: 100,
    },
    moreDivider: {
        height: StyleSheet.hairlineWidth,
        marginHorizontal: 6,
        marginVertical: 3,
    },
    searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
    swipeWrap: { position: 'relative' },
    swipeDeleteWrap: {
        position: 'absolute',
        right: 0,
        top: 0,
        bottom: 0,
        width: SWIPE_ACTION_W,
        borderRadius: 18,
        backgroundColor: '#E5484D',
        overflow: 'hidden',
        zIndex: 0,
    },
    swipeDeleteBtn: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    batchBar: {
        position: 'absolute',
        left: 14,
        right: 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderWidth: 1,
        borderRadius: 22,
        padding: 10,
        zIndex: 35,
        elevation: 18,
    },
    undoBar: {
        position: 'absolute',
        left: 18,
        right: 18,
        height: 46,
        borderRadius: 16,
        paddingHorizontal: 14,
        flexDirection: 'row',
        alignItems: 'center',
        zIndex: 34,
        elevation: 18,
    },
    undoBtn: {
        paddingHorizontal: 12,
        paddingVertical: 7,
        marginLeft: 10,
        borderRadius: 10,
    },
    moveRow: {
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderRadius: 14,
        paddingHorizontal: 14,
        paddingVertical: 13,
        marginBottom: 8,
    },
    catRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderWidth: 1,
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 8,
        marginBottom: 8,
    },
    catAction: { padding: 6 },
    editorTop: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 14,
        paddingVertical: 8,
    },
    previewToggle: {
        paddingHorizontal: 12,
        paddingVertical: 9,
        borderRadius: 999,
    },
    catPill: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 11,
        paddingHorizontal: 11,
        paddingVertical: 7,
        marginTop: 8,
    },
    titleInput: { fontSize: 28, fontWeight: '800', padding: 0, marginTop: 16, minHeight: 40 },
    bodyInput: { fontSize: 15.2, lineHeight: 26, padding: 0, marginTop: 14, minHeight: 260 },
    mdBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        borderTopWidth: 1,
        paddingVertical: 8,
        paddingHorizontal: 10,
    },
    mdBtn: {
        width: 38,
        height: 36,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
