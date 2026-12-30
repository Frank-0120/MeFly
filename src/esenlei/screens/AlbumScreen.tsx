import { copyFile, DocumentDirectoryPath, exists, mkdir, stat, unlink } from '@dr.pogodin/react-native-fs';
import { BlurView } from 'expo-blur';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    FlatList,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    useWindowDimensions,
    View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
    addAlbumItem,
    countAlbumItems,
    createAlbum,
    db,
    deleteAlbum,
    formatDateTime,
    listAlbumItems,
    listAlbums,
    notifyDb,
    softDeleteAlbumItem,
    updateAlbumItem,
    useDbVersion,
    type Album,
    type AlbumItem,
} from '../db';
import { longPressHaptic } from '../feedback';
import { Icon } from '../icons';
import { usePalette } from '../theme';
import {
    EmptyState,
    Field,
    HomePageTitle,
    HomeTopBar,
    PrimaryButton,
    Sheet,
    T,
} from '../ui';

function fileUri(path: string) {
    return path.startsWith('file://') ? path : `file://${path}`;
}

function sanitizeName(name: string) {
    return name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'media';
}

function formatDuration(sec?: number | null) {
    if (!sec || sec <= 0) return '0:00';
    const total = Math.round(sec);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function dayKey(ts: number) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** 照片页只显示日期：今天 / 昨天 / 12月24日 / 跨年补年份 */
function dayLabel(ts: number) {
    const now = new Date();
    const d = new Date(ts);
    const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((start(now) - start(d)) / 86400000);
    if (diff === 0) return '今天';
    if (diff === 1) return '昨天';
    if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日`;
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

type DayGroup = { key: string; label: string; items: AlbumItem[] };

function groupByDay(list: AlbumItem[]): DayGroup[] {
    const groups: DayGroup[] = [];
    for (const item of list) {
        const key = dayKey(item.imported_at);
        const last = groups[groups.length - 1];
        if (last && last.key === key) last.items.push(item);
        else groups.push({ key, label: dayLabel(item.imported_at), items: [item] });
    }
    return groups;
}

export type SharedMedia = { uri: string; name?: string; mime?: string; size?: number };

// 同一批分享数据即使被多个 AlbumScreen 实例同时拿到，也只允许消费一次
const consumedShareLists = new WeakSet<SharedMedia[]>();

export function AlbumScreen({
    incoming,
    onIncomingConsumed,
    onBack,
}: {
    incoming?: SharedMedia[] | null;
    onIncomingConsumed?: () => void;
    onBack?: () => void;
} = {}) {
    const p = usePalette();
    const insets = useSafeAreaInsets();
    const dbVer = useDbVersion();
    const albums = useMemo(() => listAlbums(), [dbVer]);
    const [activeAlbum, setActiveAlbum] = useState<string | null>(null);
    const [createOpen, setCreateOpen] = useState(false);
    const [newName, setNewName] = useState('');
    const [importing, setImporting] = useState(false);
    const [viewer, setViewer] = useState<AlbumItem | null>(null);
    const [moveItem, setMoveItem] = useState<AlbumItem | null>(null);
    const [selecting, setSelecting] = useState(false);
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const pressSuppressRef = useRef(false);
    const items = useMemo(() => listAlbumItems(activeAlbum), [activeAlbum, dbVer]);
    const currentAlbum = albums.find(a => a.id === activeAlbum) ?? null;
    const canGoBack = !!onBack;
    const [homeTab, setHomeTab] = useState<'photos' | 'albums'>('photos');
    const [newSheetOpen, setNewSheetOpen] = useState(false);
    const { width: gridW } = useWindowDimensions();
    const homeCellW = gridW > 0 ? Math.floor((gridW - 24 - 9) / 4) : 0;
    const albumCellW = gridW > 0 ? Math.floor((gridW - 36 - 20) / 3) : 0;

    const clearSelection = () => {
        setSelecting(false);
        setSelectedIds(new Set());
    };
    const toggleSelect = (id: string) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            if (next.size === 0) setSelecting(false);
            return next;
        });
    };
    const beginSelect = (id: string) => {
        longPressHaptic();
        pressSuppressRef.current = true;
        setTimeout(() => {
            pressSuppressRef.current = false;
        }, 450);
        setSelecting(true);
        setSelectedIds(new Set([id]));
    };
    const askDeleteSelected = () => {
        const ids = Array.from(selectedIds);
        const targets = items.filter(i => selectedIds.has(i.id));
        if (ids.length === 0) return;
        Alert.alert('删除条目', `删除选中的 ${ids.length} 项？只从 MeFly 删除，不会影响手机系统相册。`, [
            { text: '取消', style: 'cancel' },
            {
                text: '删除',
                style: 'destructive',
                onPress: async () => {
                    for (const item of targets) {
                        softDeleteAlbumItem(item.id);
                        try {
                            if (await exists(item.file_path)) await unlink(item.file_path);
                        } catch {
                            // 忽略已不存在的文件
                        }
                    }
                    clearSelection();
                },
            },
        ]);
    };

    const importFromPicker = async () => {
        try {
            setImporting(true);
            const res = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images', 'videos'],
                allowsMultipleSelection: true,
                selectionLimit: 0,
                quality: 1,
            });
            if (res.canceled || !res.assets?.length) return;
            const baseDir = `${DocumentDirectoryPath}/EsenLei/albums`;
            if (!(await exists(baseDir))) await mkdir(baseDir);
            let ok = 0;
            let failed = 0;
            for (const asset of res.assets) {
                try {
                    const type: 'image' | 'video' = asset.type === 'video' ? 'video' : 'image';
                    const rawName = asset.fileName || `${type}_${Date.now()}`;
                    const name = sanitizeName(rawName);
                    const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${name}`;
                    const dest = `${baseDir}/${unique}`;
                    await copyFile(asset.uri, dest);
                    const info = await stat(dest).catch(() => null);
                    addAlbumItem({
                        file_path: dest,
                        file_name: name,
                        media_type: type,
                        width: asset.width ?? null,
                        height: asset.height ?? null,
                        file_size: asset.fileSize ?? (info?.size ? Number(info.size) : null),
                        duration: asset.duration != null ? asset.duration / 1000 : null,
                        album_id: activeAlbum,
                    });
                    ok += 1;
                } catch {
                    failed += 1;
                }
            }
            if (failed > 0) {
                Alert.alert('导入完成', `成功 ${ok} 项，失败 ${failed} 项；失败项未写入相册。`);
            }
        } catch (e) {
            Alert.alert('导入失败', e instanceof Error ? e.message : '无法打开系统相册选择器');
        } finally {
            setImporting(false);
        }
    };

    const importShared = async (list: SharedMedia[]) => {
        try {
            setImporting(true);
            const baseDir = `${DocumentDirectoryPath}/EsenLei/albums`;
            if (!(await exists(baseDir))) await mkdir(baseDir);
            let ok = 0;
            let failed = 0;
            for (const media of list) {
                try {
                    const isVideo =
                        (media.mime ?? '').startsWith('video/') ||
                        /\.(mp4|mov|mkv|webm|avi|3gp)$/i.test(media.name ?? '');
                    const type: 'image' | 'video' = isVideo ? 'video' : 'image';
                    let rawName = media.name || `${type}_${Date.now()}`;
                    if (!/\.[a-zA-Z0-9]{2,5}$/.test(rawName)) rawName += isVideo ? '.mp4' : '.jpg';
                    const name = sanitizeName(rawName);
                    const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${name}`;
                    const dest = `${baseDir}/${unique}`;
                    await copyFile(media.uri, dest);
                    const info = await stat(dest).catch(() => null);
                    addAlbumItem({
                        file_path: dest,
                        file_name: name,
                        media_type: type,
                        width: null,
                        height: null,
                        file_size: media.size ?? (info?.size ? Number(info.size) : null),
                        duration: null,
                        album_id: null,
                    });
                    ok += 1;
                } catch {
                    failed += 1;
                }
            }
            if (failed > 0) {
                Alert.alert('导入完成', `从系统分享导入：成功 ${ok} 项，失败 ${failed} 项。`);
            }
        } finally {
            setImporting(false);
        }
    };

    useEffect(() => {
        if (!incoming || incoming.length === 0) return;
        if (consumedShareLists.has(incoming)) {
            onIncomingConsumed?.();
            return;
        }
        consumedShareLists.add(incoming);
        onIncomingConsumed?.();
        void importShared(incoming);
         
    }, [incoming]);

    const submitAlbum = () => {
        const name = newName.trim();
        if (!name) return;
        createAlbum(name);
        setNewName('');
        setCreateOpen(false);
    };

    const setCover = (item: AlbumItem) => {
        if (!activeAlbum) return;
        db.runSync('UPDATE albums SET cover_item_id = ?, updated_at = ? WHERE id = ?', [
            item.id,
            Date.now(),
            activeAlbum,
        ]);
        notifyDb();
        setViewer(null);
    };

    const askDeleteAlbum = (album: Album) => {
        Alert.alert('删除相册', `删除「${album.name}」？相册内条目会回到未分组，不会删除照片。`, [
            { text: '取消', style: 'cancel' },
            {
                text: '删除',
                style: 'destructive',
                onPress: () => {
                    deleteAlbum(album.id);
                    if (activeAlbum === album.id) setActiveAlbum(null);
                },
            },
        ]);
    };

    const askDeleteItem = (item: AlbumItem) => {
        Alert.alert('删除条目', '只从 MeFly 删除这份副本，不会影响手机系统相册。', [
            { text: '取消', style: 'cancel' },
            {
                text: '删除',
                style: 'destructive',
                onPress: async () => {
                    softDeleteAlbumItem(item.id);
                    setViewer(null);
                    try {
                        if (await exists(item.file_path)) await unlink(item.file_path);
                    } catch {
                        // 文件可能已被系统清理
                    }
                },
            },
        ]);
    };

    useEffect(() => {
        clearSelection();
         
    }, [activeAlbum]);

    const getAlbumPaths = (album: Album): string[] => {
        if (album.cover_item_id) {
            const row = db.getFirstSync<{ file_path: string }>(
                'SELECT file_path FROM album_items WHERE id = ? AND deleted_at IS NULL',
                [album.cover_item_id],
            );
            return row?.file_path ? [row.file_path] : [];
        }
        const rows = db.getAllSync<{ file_path: string }>(
            'SELECT file_path FROM album_items WHERE album_id = ? AND deleted_at IS NULL ORDER BY sort_order ASC, imported_at DESC LIMIT 4',
            [album.id],
        );
        return rows.map(r => r.file_path);
    };

    const renderHomeGrouped = (list: AlbumItem[]) => {
        const groups = groupByDay(list);
        return (
            <View>
                {groups.map(group => (
                    <View key={group.key}>
                        <T
                            size={15.5}
                            weight="800"
                            color={p.ink}
                            style={{ paddingHorizontal: 18, marginTop: 10, marginBottom: 8 }}
                        >
                            {group.label}
                        </T>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3, paddingHorizontal: 12 }}>
                            {group.items.map(item => {
                                const picked = selectedIds.has(item.id);
                                return (
                                    <Pressable
                                        key={item.id}
                                        onPress={() => {
                                            if (pressSuppressRef.current) return;
                                            if (selecting) toggleSelect(item.id);
                                            else setViewer(item);
                                        }}
                                        onLongPress={() => {
                                            if (!selecting) beginSelect(item.id);
                                        }}
                                        delayLongPress={320}
                                        style={{
                                            width: homeCellW,
                                            aspectRatio: 1,
                                            borderRadius: 8,
                                            overflow: 'hidden',
                                            backgroundColor: p.surface2,
                                        }}
                                    >
                                        <Image
                                            source={{ uri: fileUri(item.file_path) }}
                                            style={styles.thumb}
                                            resizeMode="cover"
                                        />
                                        {item.media_type === 'video' ? (
                                            <View style={styles.homeVideoBadge}>
                                                <Icon name="play" size={9} color="#FFFFFF" />
                                                <T size={8.5} color="#FFFFFF" weight="700" style={{ marginLeft: 2 }}>
                                                    {formatDuration(item.duration)}
                                                </T>
                                            </View>
                                        ) : null}
                                        {selecting ? (
                                            <View
                                                style={[
                                                    styles.homeCheckDot,
                                                    {
                                                        backgroundColor: picked
                                                            ? p.ink
                                                            : 'rgba(255,255,255,0.9)',
                                                        borderColor: picked ? p.ink : (p.cardBorder ?? p.line),
                                                    },
                                                ]}
                                            >
                                                {picked ? (
                                                    <Icon name="check" size={10} color={p.bg} strokeWidth={2.6} />
                                                ) : null}
                                            </View>
                                        ) : null}
                                    </Pressable>
                                );
                            })}
                        </View>
                    </View>
                ))}
            </View>
        );
    };

    const overlaySheets = (
        <>
            <Sheet visible={createOpen} onClose={() => setCreateOpen(false)} title="新建相册">
                <Field
                    value={newName}
                    onChangeText={setNewName}
                    placeholder="相册名称"
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={submitAlbum}
                />
                <Pressable onPress={submitAlbum} style={[styles.sheetBtn, { backgroundColor: p.ink }]}>
                    <Icon name="plus" size={16} color={p.bg} />
                    <T size={14} weight="700" color={p.bg} style={{ marginLeft: 5 }}>创建相册</T>
                </Pressable>
                <View style={{ height: 8 }} />
            </Sheet>

            {viewer ? (
                <ItemViewer
                    items={items}
                    selectedId={viewer.id}
                    onSelect={setViewer}
                    onClose={() => setViewer(null)}
                    onDelete={askDeleteItem}
                    onMove={setMoveItem}
                    onSetCover={activeAlbum ? setCover : undefined}
                />
            ) : null}

            <Sheet visible={!!moveItem} onClose={() => setMoveItem(null)} title="移动到相册">
                {moveItem ? (
                    <>
                        <Pressable
                            onPress={() => {
                                updateAlbumItem(moveItem.id, { album_id: null });
                                setMoveItem(null);
                                setViewer(null);
                            }}
                            style={[styles.moveRow, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}
                        >
                            <Icon name="folder" size={18} color={p.muted} />
                            <T size={14} weight="600" style={{ marginLeft: 8 }}>未分组</T>
                        </Pressable>
                        {albums.map(a => (
                            <Pressable
                                key={a.id}
                                onPress={() => {
                                    updateAlbumItem(moveItem.id, { album_id: a.id });
                                    setMoveItem(null);
                                    setViewer(null);
                                }}
                                style={[styles.moveRow, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}
                            >
                                <Icon name="folder" size={18} color={p.muted} />
                                <T size={14} weight="600" style={{ marginLeft: 8 }}>{a.name}</T>
                            </Pressable>
                        ))}
                    </>
                ) : null}
                <View style={{ height: 8 }} />
            </Sheet>
        </>
    );

    const switchHomeTab = (next: 'photos' | 'albums') => {
            if (next === homeTab) return;
            clearSelection();
            setHomeTab(next);
        };
        const showDock = !activeAlbum;
        const dark = p.mode === 'dark';
        const pageTitle = activeAlbum ? currentAlbum?.name ?? '相册' : homeTab === 'photos' ? '照片' : '相册';
        const dockBottom = insets.bottom + (canGoBack ? 14 : 84);
        const dockFadeH = insets.bottom + (canGoBack ? 124 : 194);
        const listBottom = activeAlbum ? insets.bottom + (canGoBack ? 44 : 92) : insets.bottom + (canGoBack ? 130 : 196);
        return (
            <View style={{ flex: 1, backgroundColor: p.screenBg === 'transparent' ? 'transparent' : p.canvas }}>
                {activeAlbum || canGoBack ? (
                    <>
                        <HomeTopBar onBack={activeAlbum ? () => setActiveAlbum(null) : onBack!} />
                        <HomePageTitle title={pageTitle} style={{ paddingBottom: activeAlbum ? 4 : 10 }} />
                        {activeAlbum ? (
                            <View style={styles.homeAlbumMeta}>
                                <T size={12.5} color={p.muted}>{items.length} 张照片</T>
                                <Pressable onPress={() => void importFromPicker()} hitSlop={8}>
                                    <T size={12.5} weight="700" color={p.ink2}>导入照片</T>
                                </Pressable>
                            </View>
                        ) : null}
                    </>
                ) : (
                    <View style={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 10 }}>
                        <T size={32} weight="500" color={p.ink} numberOfLines={1} style={{ lineHeight: 40, letterSpacing: -0.2 }}>
                            {pageTitle}
                        </T>
                    </View>
                )}

                {selecting ? (
                    <View style={styles.rootSelectBar}>
                        <T size={13} weight="800" style={{ flex: 1 }}>已选 {selectedIds.size} 项</T>
                        <Pressable
                            onPress={() => setSelectedIds(new Set(items.map(x => x.id)))}
                            style={[styles.selectBtn, { backgroundColor: p.surface2 }]}
                        >
                            <T size={12} weight="700" color={p.ink2}>全选</T>
                        </Pressable>
                        <Pressable onPress={clearSelection} style={[styles.selectBtn, { backgroundColor: p.surface2 }]}>
                            <T size={12} weight="700" color={p.ink2}>取消</T>
                        </Pressable>
                        <Pressable onPress={askDeleteSelected} style={[styles.selectBtn, { backgroundColor: p.dangerSoft }]}>
                            <T size={12} weight="800" color={p.danger}>删除</T>
                        </Pressable>
                    </View>
                ) : null}

                <View style={{ flex: 1 }}>
                {activeAlbum || homeTab === 'photos' ? (
                    items.length === 0 && !importing ? (
                        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 18, paddingBottom: 90 }}>
                            <EmptyState
                                icon="album"
                                title={
                                    activeAlbum
                                        ? '点击上方「导入照片」添加照片'
                                        : '点击下方按钮添加照片或视频'
                                }
                            />
                            <View style={{ alignItems: 'center', marginTop: 16 }}>
                                <PrimaryButton
                                    label="导入照片或视频"
                                    icon="plus"
                                    onPress={() => void importFromPicker()}
                                    style={{ minWidth: 190 }}
                                />
                            </View>
                        </View>
                    ) : (
                        <ScrollView
                            showsVerticalScrollIndicator={false}
                            contentContainerStyle={{
                                paddingBottom: listBottom,
                            }}
                        >
                            {importing ? (
                                <View style={styles.importing}>
                                    <ActivityIndicator color={p.muted} />
                                    <T size={12} color={p.muted} style={{ marginLeft: 8 }}>正在复制原文件…</T>
                                </View>
                            ) : null}
                            {items.length > 0 && gridW > 0 ? renderHomeGrouped(items) : null}
                        </ScrollView>
                    )
                ) : (
                    <ScrollView
                        showsVerticalScrollIndicator={false}
                        contentContainerStyle={{ paddingBottom: listBottom }}
                    >
                        {importing ? (
                            <View style={styles.importing}>
                                <ActivityIndicator color={p.muted} />
                                <T size={12} color={p.muted} style={{ marginLeft: 8 }}>正在复制原文件…</T>
                            </View>
                        ) : null}
                        <View
                            style={{
                                flexDirection: 'row',
                                flexWrap: 'wrap',
                                gap: 10,
                                paddingHorizontal: 18,
                                paddingTop: 6,
                            }}
                        >
                            {albums.map(album => {
                                const paths = getAlbumPaths(album);
                                const count = countAlbumItems(album.id);
                                return (
                                    <Pressable
                                        key={album.id}
                                        onPress={() => setActiveAlbum(album.id)}
                                        onLongPress={() => askDeleteAlbum(album)}
                                        style={{ width: albumCellW }}
                                    >
                                        <AlbumCoverSquare paths={paths} size={albumCellW} bg={p.surface2} />
                                        <T size={13.5} weight="600" color={p.ink} numberOfLines={1} style={{ marginTop: 8 }}>
                                            {album.name}
                                        </T>
                                        <T size={11} color={p.muted} style={{ marginTop: 2 }}>{count} 张</T>
                                    </Pressable>
                                );
                            })}
                            <Pressable onPress={() => setNewSheetOpen(true)} style={{ width: albumCellW }}>
                                <View
                                    style={{
                                        width: albumCellW,
                                        height: albumCellW,
                                        borderRadius: 23,
                                        backgroundColor: p.surface2,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    }}
                                >
                                    <Icon name="plus" size={26} color={p.muted} strokeWidth={1.8} />
                                </View>
                                <T size={13.5} weight="600" color={p.ink} style={{ marginTop: 8 }}>新建相册</T>
                                <T size={10.5} color={p.muted} style={{ marginTop: 2 }}>可新建或导入照片</T>
                            </Pressable>
                        </View>
                    </ScrollView>
                )}
                </View>

                {showDock ? (
                    <>
                        <LinearGradient
                            pointerEvents="none"
                            colors={
                                p.screenBg === 'transparent'
                                    ? ['rgba(0,0,0,0)', 'rgba(0,0,0,0)']
                                    : dark
                                      ? ['rgba(0,0,0,0)', p.canvas]
                                      : ['rgba(255,255,255,0)', p.canvas]
                            }
                            style={{
                                position: 'absolute',
                                left: 0,
                                right: 0,
                                bottom: 0,
                                height: dockFadeH,
                                zIndex: 5,
                            }}
                        />
                        <View pointerEvents="box-none" style={[styles.dockWrap, { bottom: dockBottom }]}>
                            <View
                                style={[
                                    styles.dock,
                                    {
                                        borderColor: dark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.55)',
                                        shadowColor: '#000000',
                                        shadowOpacity: dark ? 0.32 : 0.1,
                                    },
                                ]}
                            >
                                <BlurView
                                    intensity={24}
                                    tint={dark ? 'dark' : 'light'}
                                    blurMethod="dimezisBlurView"
                                    style={StyleSheet.absoluteFill}
                                />
                                <View
                                    style={[
                                        StyleSheet.absoluteFill,
                                        {
                                            backgroundColor: dark
                                                ? 'rgba(36,36,40,0.34)'
                                                : 'rgba(255,255,255,0.24)',
                                        },
                                    ]}
                                />
                                {(
                                    [
                                        { id: 'photos' as const, label: '照片', icon: 'album' as const },
                                        { id: 'albums' as const, label: '相册', icon: 'grid' as const },
                                    ]
                                ).map(tab => {
                                    const active = homeTab === tab.id;
                                    const color = active ? p.ink : dark ? 'rgba(255,255,255,0.55)' : 'rgba(55,55,60,0.55)';
                                    return (
                                        <Pressable
                                            key={tab.id}
                                            onPress={() => switchHomeTab(tab.id)}
                                            style={[
                                                styles.dockItem,
                                                active && {
                                                    backgroundColor: dark
                                                        ? 'rgba(255,255,255,0.16)'
                                                        : 'rgba(255,255,255,0.52)',
                                                },
                                            ]}
                                        >
                                            <Icon name={tab.icon} size={15} color={color} strokeWidth={active ? 2.1 : 1.8} />
                                            <T size={13} weight={active ? '800' : '600'} color={color} style={{ marginLeft: 5 }}>
                                                {tab.label}
                                            </T>
                                        </Pressable>
                                    );
                                })}
                            </View>
                        </View>
                    </>
                ) : null}

                <Sheet visible={newSheetOpen} onClose={() => setNewSheetOpen(false)} title="新建或导入">
                    <T size={12} color={p.muted} style={{ marginBottom: 10 }}>选择一个操作</T>
                    <PrimaryButton
                        label="新建相册"
                        icon="folder"
                        tone="soft"
                        onPress={() => {
                            setNewSheetOpen(false);
                            setCreateOpen(true);
                        }}
                        style={{ marginBottom: 8 }}
                    />
                    <PrimaryButton
                        label="导入照片 / 视频"
                        icon="plus"
                        tone="soft"
                        onPress={() => {
                            setNewSheetOpen(false);
                            void importFromPicker();
                        }}
                        style={{ marginBottom: 12 }}
                    />
                </Sheet>

                {overlaySheets}
            </View>
        );
}

/** 相册页封面：空相册浅灰占位；有封面单图；无封面且 ≥4 张时四宫格拼图 */
function AlbumCoverSquare({ paths, size, bg }: { paths: string[]; size: number; bg: string }) {
    if (paths.length === 0) {
        return (
            <View
                style={{
                    width: size,
                    height: size,
                    borderRadius: 23,
                    backgroundColor: bg,
                }}
            />
        );
    }
    if (paths.length < 4) {
        return (
            <Image
                source={{ uri: fileUri(paths[0]!) }}
                style={{ width: size, height: size, borderRadius: 23, backgroundColor: bg }}
                resizeMode="cover"
            />
        );
    }
    const quad = paths.slice(0, 4);
    return (
        <View
            style={{
                width: size,
                height: size,
                borderRadius: 23,
                overflow: 'hidden',
                backgroundColor: bg,
                gap: 2,
            }}
        >
            <View style={{ flex: 1, flexDirection: 'row', gap: 2 }}>
                <Image source={{ uri: fileUri(quad[0]!) }} style={{ flex: 1 }} resizeMode="cover" />
                <Image source={{ uri: fileUri(quad[1]!) }} style={{ flex: 1 }} resizeMode="cover" />
            </View>
            <View style={{ flex: 1, flexDirection: 'row', gap: 2 }}>
                <Image source={{ uri: fileUri(quad[2]!) }} style={{ flex: 1 }} resizeMode="cover" />
                <Image source={{ uri: fileUri(quad[3]!) }} style={{ flex: 1 }} resizeMode="cover" />
            </View>
        </View>
    );
}

function ItemViewer({
    items,
    selectedId,
    onSelect,
    onClose,
    onDelete,
    onMove,
    onSetCover,
}: {
    items: AlbumItem[];
    selectedId: string | null;
    onSelect: (item: AlbumItem) => void;
    onClose: () => void;
    onDelete: (item: AlbumItem) => void;
    onMove: (item: AlbumItem) => void;
    onSetCover?: (item: AlbumItem) => void;
}) {
    const insets = useSafeAreaInsets();
    const { width: winW } = useWindowDimensions();
    const initialIndex = Math.max(0, items.findIndex(x => x.id === selectedId));
    const [idx, setIdx] = useState(initialIndex);
    const item = items[idx] ?? items[initialIndex];
    if (!item) return null;
    return (
        <Modal visible animationType="fade" transparent={false} onRequestClose={onClose} statusBarTranslucent>
            <View style={{ flex: 1, backgroundColor: '#0B0C10' }}>
                <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
                    <View style={styles.viewerTop}>
                        <Pressable onPress={onClose} style={styles.viewerClose}>
                            <Icon name="close" size={20} color="#FFFFFF" />
                        </Pressable>
                        <T size={13} weight={700} color="rgba(255,255,255,0.86)" style={{ flex: 1, textAlign: 'center', marginRight: 40 }}>
                            {idx + 1} / {items.length}
                        </T>
                    </View>
                    <View style={{ flex: 1 }}>
                        <FlatList
                            data={items}
                            horizontal
                            pagingEnabled
                            showsHorizontalScrollIndicator={false}
                            initialScrollIndex={initialIndex}
                            getItemLayout={(_data, index) => ({ length: winW, offset: winW * index, index })}
                            keyExtractor={it => it.id}
                            onMomentumScrollEnd={e => {
                                const next = Math.max(0, Math.min(items.length - 1, Math.round(e.nativeEvent.contentOffset.x / winW)));
                                if (next !== idx) {
                                    setIdx(next);
                                    const picked = items[next];
                                    if (picked) onSelect(picked);
                                }
                            }}
                            renderItem={({ item: it }) => (
                                <View style={{ width: winW, height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                                    {it.media_type === 'video' ? (
                                        <VideoPreview uri={fileUri(it.file_path)} />
                                    ) : (
                                        <Image
                                            source={{ uri: fileUri(it.file_path) }}
                                            style={{ width: '100%', height: '100%' }}
                                            resizeMode="contain"
                                        />
                                    )}
                                </View>
                            )}
                        />
                    </View>
                    <View style={{ paddingHorizontal: 18, paddingBottom: 8 }}>
                        <T size={11.5} color="rgba(255,255,255,0.5)" style={{ textAlign: 'center', marginBottom: 10 }}>
                            {formatDateTime(item.imported_at)}
                            {item.width && item.height ? `  ·  ${item.width} × ${item.height}` : ''}
                        </T>
                        <View style={styles.viewerActions}>
                            {onSetCover ? (
                                <Pressable
                                    onPress={() => onSetCover(item)}
                                    style={[styles.viewerBtn, { backgroundColor: '#FFFFFF' }]}
                                >
                                    <Icon name="star" size={17} color="#17181A" />
                                    <T size={12.5} weight="800" color="#17181A" style={{ marginLeft: 5 }}>设为封面</T>
                                </Pressable>
                            ) : null}
                            <Pressable
                                onPress={() => onMove(item)}
                                style={[styles.viewerBtn, { backgroundColor: 'rgba(255,255,255,0.14)' }]}
                            >
                                <Icon name="folder" size={17} color="#FFFFFF" />
                                <T size={12.5} weight="700" color="#FFFFFF" style={{ marginLeft: 5 }}>移动到</T>
                            </Pressable>
                            <Pressable
                                onPress={() => onDelete(item)}
                                style={[styles.viewerBtn, { backgroundColor: 'rgba(255,255,255,0.14)' }]}
                            >
                                <Icon name="trash" size={17} color="#FFFFFF" />
                                <T size={12.5} weight="700" color="#FFFFFF" style={{ marginLeft: 5 }}>删除</T>
                            </Pressable>
                        </View>
                    </View>
                    <View style={{ height: insets.bottom > 0 ? 0 : 8 }} />
                </SafeAreaView>
            </View>
        </Modal>
    );
}
function VideoPreview({ uri }: { uri: string }) {
    const player = useVideoPlayer(uri, pl => {
        pl.loop = false;
    });
    return <VideoView player={player} style={{ width: '100%', height: '100%' }} nativeControls contentFit="contain" />;
}

const styles = StyleSheet.create({
    head: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 18,
        paddingTop: 10,
        paddingBottom: 12,
    },
    detailTop: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 18,
        paddingTop: 10,
        paddingBottom: 12,
    },
    importing: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 6 },
    homeAlbumMeta: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        marginTop: -4,
        marginBottom: 8,
    },
    homeVideoBadge: {
        position: 'absolute',
        right: 4,
        bottom: 4,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.58)',
        borderRadius: 5,
        paddingHorizontal: 4,
        paddingVertical: 2,
    },
    homeCheckDot: {
        position: 'absolute',
        right: 4,
        top: 4,
        width: 19,
        height: 19,
        borderRadius: 10,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    dockWrap: {
        position: 'absolute',
        left: 0,
        right: 0,
        alignItems: 'center',
        zIndex: 10,
    },
    dock: {
        width: 174,
        height: 52,
        borderRadius: 26,
        padding: 4,
        flexDirection: 'row',
        alignItems: 'center',
        overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
        elevation: 8,
    },
    dockItem: {
        flex: 1,
        height: 44,
        borderRadius: 22,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
    },
    sectionHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 8,
        marginBottom: 10,
    },
    grid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
    gridCell: {
        width: '31.7%',
        aspectRatio: 1,
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: '#D9D9D9',
    },
    thumb: { width: '100%', height: '100%' },
    videoBadge: {
        position: 'absolute',
        right: 6,
        bottom: 6,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(0,0,0,0.6)',
        borderRadius: 7,
        paddingHorizontal: 6,
        paddingVertical: 3,
    },
    checkDot: {
        position: 'absolute',
        right: 6,
        bottom: 6,
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: 1.5,
        alignItems: 'center',
        justifyContent: 'center',
    },
    selectBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        paddingHorizontal: 18,
        paddingBottom: 8,
    },
    rootSelectBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        paddingHorizontal: 18,
        paddingBottom: 8,
    },
    selectBtn: {
        borderRadius: 999,
        paddingHorizontal: 12,
        paddingVertical: 7,
    },
    albumCard: {
        width: 116,
        borderRadius: 20,
        borderWidth: 1,
        padding: 8,
    },
    albumCover: { width: '100%', height: 92, borderRadius: 14 },
    albumPlaceholder: { alignItems: 'center', justifyContent: 'center' },
    tipCard: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 20,
        borderWidth: 1,
        padding: 14,
    },
    tipIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
    sheetBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        height: 48,
        borderRadius: 16,
        marginTop: 12,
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
    viewerTop: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 8,
    },
    viewerClose: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: 'rgba(255,255,255,0.14)',
        alignItems: 'center',
        justifyContent: 'center',
    },
    viewerActions: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
    viewerBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 999,
        paddingHorizontal: 13,
        paddingVertical: 10,
    },
});