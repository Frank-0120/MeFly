import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    BackHandler,
    Image,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    TextInput,
    useWindowDimensions,
    View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDbVersion } from '../db';
import { useTrn } from '../i18n';
import { Icon } from '../icons';
import { openOnlineBook, pickAndImportLocalNovel } from '../novelLocal';
import { searchNovelAll, loadNovelSources, normalizeNovelCover } from '../novelSourceEngine';
import { deleteNovelBook, listNovelBooks } from '../novelStore';
import { SkeletonRows } from '../Skeleton';
import { shadowFor, sheetBgOf, usePalette } from '../theme';
import { HomePageTitle, HomeTopBar, PrimaryButton, T } from '../ui';

import { NovelReader } from './NovelReader';
import { NovelSourceManager } from './NovelSourceManager';

import type { NovelBook, NovelSearchItem } from '../novelTypes';

const COVER_PAIRS: [string, string][] = [
    ['#1F3A34', '#3E6457'],
    ['#27324D', '#4C5F86'],
    ['#4A2E45', '#7A4C6C'],
    ['#5A3624', '#90603D'],
    ['#2E3F52', '#54718F'],
    ['#3E2C52', '#6B4E8C'],
];

function coverPair(id: string): [string, string] {
    let h = 0;
    for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    return COVER_PAIRS[h % COVER_PAIRS.length]!;
}

function CoverArt({
    id,
    title,
    author,
    kind,
    width,
    height,
    compact,
}: {
    id: string;
    title: string;
    author?: string;
    kind?: string;
    width: number;
    height: number;
    compact?: boolean;
}) {
    const pair = coverPair(id);
    if (compact) {
        return (
            <LinearGradient
                colors={pair}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ width, height, borderRadius: 9, overflow: 'hidden', padding: 5, justifyContent: 'flex-end' }}
            >
                <View style={{ position: 'absolute', right: -10, top: -8, width: 32, height: 32, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.08)' }} />
                <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 2, backgroundColor: 'rgba(0,0,0,0.2)' }} />
                <T size={9.5} weight={900} color="#FFFFFF" numberOfLines={2} style={{ lineHeight: 12 }}>{title}</T>
                {author ? (
                    <T size={6.5} weight={600} color="rgba(255,255,255,0.66)" numberOfLines={1} style={{ marginTop: 2 }}>{author}</T>
                ) : null}
            </LinearGradient>
        );
    }
    return (
        <LinearGradient colors={pair} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width, height, borderRadius: 12, overflow: 'hidden', justifyContent: 'space-between', padding: 9 }}>
            <View style={{ position: 'absolute', right: -width * 0.26, top: -width * 0.18, width: width * 0.86, height: width * 0.86, borderRadius: width, backgroundColor: 'rgba(255,255,255,0.08)' }} />
            <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: 'rgba(0,0,0,0.2)' }} />
            <T size={8.5} weight={800} color="rgba(255,255,255,0.66)" numberOfLines={1}>{kind === 'local' ? '本地图书' : '在线小说'}</T>
            <T size={Math.max(14, Math.min(21, width * 0.255))} weight={900} color="#FFFFFF" numberOfLines={3} style={{ lineHeight: Math.max(18, width * 0.32) }}>
                {title}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ width: 18, height: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.55)' }} />
                {author ? (
                    <T size={8.5} weight={600} color="rgba(255,255,255,0.62)" numberOfLines={1} style={{ maxWidth: '68%' }}>
                        {author}
                    </T>
                ) : null}
            </View>
        </LinearGradient>
    );
}

function BookCover({ book, width }: { book: NovelBook; width: number }) {
    const p = usePalette();
    const [failed, setFailed] = useState(false);
    const height = Math.round(width * 1.36);
    const uri = normalizeNovelCover(book.cover);
    useEffect(() => {
        setFailed(false);
    }, [uri]);
    if (uri && !failed) {
        return (
            <Image
                source={{ uri }}
                onError={() => setFailed(true)}
                style={{ width, height, borderRadius: 12, backgroundColor: p.surface2 }}
                resizeMode="cover"
            />
        );
    }
    return <CoverArt id={book.id} title={book.title} author={book.author} kind={book.source_type} width={width} height={height} />;
}

function ResultCover({ item }: { item: NovelSearchItem }) {
    const p = usePalette();
    const [failed, setFailed] = useState(false);
    const uri = normalizeNovelCover(item.cover);
    useEffect(() => {
        setFailed(false);
    }, [uri]);
    if (uri && !failed) {
        return (
            <Image
                source={{ uri }}
                onError={() => setFailed(true)}
                style={[styles.resultCover, { backgroundColor: p.surface2 }]}
                resizeMode="cover"
            />
        );
    }
    return <CoverArt id={`${item.sourceId}_${item.bookId}`} title={item.title} author={item.author} width={46} height={63} compact />;
}

export function NovelScreen({ onBack, onReaderChange }: { onBack?: () => void; onReaderChange?: (open: boolean) => void }) {
    const p = usePalette();
    const insets = useSafeAreaInsets();
    const { trn } = useTrn();
    const { width } = useWindowDimensions();
    const dbVer = useDbVersion();
    const books = useMemo(() => listNovelBooks(), [dbVer]);
    const [view, setView] = useState<'shelf' | 'search' | 'sources'>('shelf');
    const [readerBookId, setReaderBookId] = useState<string | null>(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const [importing, setImporting] = useState(false);
    const [keyword, setKeyword] = useState('');
    const [results, setResults] = useState<NovelSearchItem[]>([]);
    const [searching, setSearching] = useState(false);
    const [searched, setSearched] = useState(false);
    const [searchErr, setSearchErr] = useState('');
    const [openingKey, setOpeningKey] = useState('');
    const enabledSources = useMemo(() => loadNovelSources().filter(s => s.enabled).length, [dbVer]);
    const cardW = Math.floor((width - 36 - 24) / 3);

    useEffect(() => {
        onReaderChange?.(!!readerBookId);
    }, [readerBookId, onReaderChange]);

    // 搜索 / 书源管理页的系统返回键回到书架；阅读器自己处理返回
    useEffect(() => {
        if (readerBookId || view === 'shelf') return;
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            setView('shelf');
            return true;
        });
        return () => sub.remove();
    }, [view, readerBookId]);

    if (view === 'sources') {
        return <NovelSourceManager onBack={() => setView('shelf')} />;
    }

    const doImport = async () => {
        if (importing) return;
        setMenuOpen(false);
        setImporting(true);
        try {
            const id = await pickAndImportLocalNovel();
            if (id) setReaderBookId(id);
        } catch (e) {
            Alert.alert('导入失败', e instanceof Error ? e.message : '这个文件暂时读不了，试试 TXT 或 EPUB');
        } finally {
            setImporting(false);
        }
    };

    const doSearch = async () => {
        const kw = keyword.trim();
        if (!kw) {
            Alert.alert('输入关键词', '输入书名或作者名再搜索');
            return;
        }
        setSearching(true);
        setSearched(true);
        setSearchErr('');
        setResults([]);
        try {
            const list = await searchNovelAll(kw);
            setResults(list);
        } catch (e) {
            setSearchErr(e instanceof Error ? e.message : '搜索失败，请稍后再试');
        } finally {
            setSearching(false);
        }
    };

    const openResult = async (item: NovelSearchItem) => {
        const key = `${item.sourceId}_${item.bookId}`;
        if (openingKey) return;
        setOpeningKey(key);
        try {
            const id = await openOnlineBook(item);
            setReaderBookId(id);
        } catch (e) {
            Alert.alert('加入书架失败', e instanceof Error ? e.message : '拿不到这本书的目录，换一本试试');
        } finally {
            setOpeningKey('');
        }
    };

    const confirmDelete = (book: NovelBook) => {
        Alert.alert('移出书架', `删除「${book.title}」和它的缓存章节？`, [
            { text: '取消', style: 'cancel' },
            { text: '删除', style: 'destructive', onPress: () => deleteNovelBook(book.id) },
        ]);
    };

    const shelf = (
        <View style={{ flex: 1, backgroundColor: p.screenBg, paddingTop: onBack ? insets.top : 0 }}>
            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: 130 }}
            >
                {onBack ? (
                    <>
                        <HomeTopBar
                            onBack={onBack}
                            style={{ paddingBottom: 0, marginHorizontal: -18 }}
                            right={
                                <>
                                    <Pressable
                                        onPress={() => setView('search')}
                                        style={[styles.compactHeadBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}
                                        accessibilityLabel="搜索小说"
                                    >
                                        <Icon name="search" size={18} color={p.ink2} strokeWidth={2} />
                                    </Pressable>
                                    <Pressable
                                        onPress={() => setMenuOpen(true)}
                                        style={[styles.compactHeadBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}
                                        accessibilityLabel="添加图书"
                                    >
                                        <Icon name="plus" size={18} color={p.ink2} strokeWidth={2.1} />
                                    </Pressable>
                                </>
                            }
                        />
                        <HomePageTitle title="看小说" subtitle={`我的书架 · ${books.length} 本`} style={{ paddingTop: 4, marginHorizontal: -18 }} />
                    </>
                ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 16 }}>
                        <View style={{ flex: 1 }}>
                            <T size={32} weight="500" color={p.ink} numberOfLines={1} style={{ lineHeight: 40, letterSpacing: -0.2 }}>
                                看小说
                            </T>
                            <T size={12.5} color={p.muted} style={{ marginTop: 3 }}>我的书架 · {books.length} 本</T>
                        </View>
                        <Pressable
                            onPress={() => setView('search')}
                            style={[styles.compactHeadBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}
                            accessibilityLabel="搜索小说"
                        >
                            <Icon name="search" size={18} color={p.ink2} strokeWidth={2} />
                        </Pressable>
                        <Pressable
                            onPress={() => setMenuOpen(true)}
                            style={[styles.compactHeadBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, marginLeft: 8, ...shadowFor(p) }]}
                            accessibilityLabel="添加图书"
                        >
                            <Icon name="plus" size={18} color={p.ink2} strokeWidth={2.1} />
                        </Pressable>
                    </View>
                )}

                {books.length ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 18 }}>
                        {books.map((book, index) => {
                            const pct = Math.round(Math.max(0, Math.min(1, book.progress)) * 100);
                            const chNo = Math.min(book.total_chapters, book.current_chapter + 1);
                            return (
                                <Pressable key={book.id} onPress={() => setReaderBookId(book.id)} onLongPress={() => confirmDelete(book)} style={{ width: cardW }} delayLongPress={420}>
                                    <View>
                                        <BookCover book={book} width={cardW} />
                                        {index === 0 ? (
                                            <View style={[styles.continueTag, { backgroundColor: p.ink }]}>
                                                <T size={9} weight={800} color={p.mode === 'dark' ? '#111111' : '#FFFFFF'}>继续读</T>
                                            </View>
                                        ) : null}
                                    </View>
                                    <T size={13} weight={800} color={p.ink} numberOfLines={1} style={{ marginTop: 8 }}>{book.title}</T>
                                    <T size={10.5} color={p.muted} numberOfLines={1} style={{ marginTop: 2 }}>
                                        {book.author || '佚名'} · 第{chNo}章
                                    </T>
                                    <View style={[styles.barTrack, { backgroundColor: p.line }]}>
                                        <View style={[styles.barFill, { backgroundColor: p.ink, width: `${Math.max(pct > 0 ? 6 : 0, pct)}%` }]} />
                                    </View>
                                    <T size={10} weight={700} color={p.muted} style={{ marginTop: 4 }}>{pct}% · 共{book.total_chapters}章</T>
                                </Pressable>
                            );
                        })}
                    </View>
                ) : (
                    <View style={[styles.emptyCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                        <View style={[styles.emptyIcon, { backgroundColor: p.surface2 }]}>
                            <Icon name="book" size={28} color={p.ink} />
                        </View>
                        <T size={16} weight={800} color={p.ink}>书架还是空的</T>
                        <View style={{ flexDirection: 'row', gap: 9, marginTop: 16 }}>
                            <PrimaryButton label="导入本地图书" tone="dark" onPress={() => void doImport()} style={{ flex: 1 }} />
                            <Pressable onPress={() => setView('search')} style={[styles.ghostBtn, { borderColor: p.cardBorder ?? p.line, backgroundColor: p.surface2 }]}>
                                <T size={13} weight={700} color={p.ink}>在线搜索</T>
                            </Pressable>
                        </View>
                    </View>
                )}

                {books.length ? (
                    <>
                        <Pressable onPress={() => void doImport()} disabled={importing} style={[styles.importBar, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                            {importing ? <ActivityIndicator size="small" color={p.ink} /> : <Icon name="download" size={17} color={p.ink2} />}
                            <View style={{ flex: 1, marginLeft: 10 }}>
                                <T size={13} weight={800} color={p.ink}>{importing ? '正在解析图书…' : '导入本地图书 · TXT / EPUB'}</T>
                                <T size={10.5} color={p.muted} style={{ marginTop: 2 }}>从手机文件里选择，原文件不会改动</T>
                            </View>
                            <Icon name="next" size={16} color={p.faint} />
                        </Pressable>

                        <View style={{ flexDirection: 'row', gap: 9, marginTop: 10 }}>
                            <Pressable onPress={() => setView('sources')} style={[styles.entryBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                                <Icon name="sliders" size={16} color={p.ink2} />
                                <T size={12} weight={700} color={p.ink2} style={{ marginLeft: 7 }}>书源管理</T>
                            </Pressable>
                            <Pressable onPress={() => setView('search')} style={[styles.entryBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                                <Icon name="search" size={16} color={p.ink2} />
                                <T size={12} weight={700} color={p.ink2} style={{ marginLeft: 7 }}>搜索在线作品</T>
                            </Pressable>
                        </View>
                    </>
                ) : (
                    <Pressable onPress={() => setView('sources')} style={[styles.entryBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, marginTop: 12 }]}>
                        <Icon name="sliders" size={16} color={p.ink2} />
                        <T size={12} weight={700} color={p.ink2} style={{ marginLeft: 7 }}>书源管理 · {enabledSources} 个可用</T>
                    </Pressable>
                )}
            </ScrollView>

            <Modal visible={menuOpen} transparent animationType="slide" onRequestClose={() => setMenuOpen(false)}>
                <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.38)', justifyContent: 'flex-end' }}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
                    <View style={[styles.menuSheet, { backgroundColor: sheetBgOf(p), paddingBottom: Math.max(26, insets.bottom + 18) }]}>
                        <View style={[styles.grabber, { backgroundColor: p.line2 }]} />
                        <T size={15} weight={800} color={p.ink} style={{ marginBottom: 8 }}>添加图书</T>
                        {[
                            { icon: 'book' as const, title: '导入本地 TXT / EPUB', sub: '解析后保存到书架，无需联网', onPress: () => void doImport() },
                            { icon: 'search' as const, title: '在线搜索作品', sub: `${enabledSources} 个书源已启用`, onPress: () => { setMenuOpen(false); setView('search'); } },
                            { icon: 'sliders' as const, title: '书源管理', sub: '切换书源 / 添加轻量 JSON 书源', onPress: () => { setMenuOpen(false); setView('sources'); } },
                        ].map(item => (
                            <Pressable key={item.title} onPress={item.onPress} style={[styles.menuRow, { borderBottomColor: p.line }]}>
                                <View style={[styles.menuIcon, { backgroundColor: p.surface2 }]}>
                                    <Icon name={item.icon} size={18} color={p.ink} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <T size={14} weight={800} color={p.ink}>{item.title}</T>
                                    <T size={11} color={p.muted} style={{ marginTop: 2 }}>{item.sub}</T>
                                </View>
                                <Icon name="next" size={15} color={p.faint} />
                            </Pressable>
                        ))}
                        <Pressable onPress={() => setMenuOpen(false)} style={[styles.cancelBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                            <T size={14} weight={700} color={p.ink2}>取消</T>
                        </Pressable>
                    </View>
                </View>
            </Modal>
        </View>
    );

    const searchView = (
        <SafeAreaView style={{ flex: 1, backgroundColor: p.screenBg }} edges={['top']}>
            <View style={[styles.searchHeader, { borderBottomColor: p.line }]}>
                <Pressable onPress={() => setView('shelf')} style={styles.headBtn} accessibilityLabel="返回书架">
                    <Icon name="back" size={20} color={p.ink} />
                </Pressable>
                <View style={[styles.searchBox, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                    <Icon name="search" size={16} color={p.muted} />
                    <TextInput
                        value={keyword}
                        onChangeText={setKeyword}
                        onSubmitEditing={() => void doSearch()}
                        placeholder={trn('输入书名或作者')}
                        placeholderTextColor={p.faint}
                        returnKeyType="search"
                        autoFocus
                        style={[styles.searchInput, { color: p.ink }]}
                    />
                    {keyword ? (
                        <Pressable onPress={() => setKeyword('')} style={{ padding: 4 }}>
                            <Icon name="close" size={14} color={p.muted} />
                        </Pressable>
                    ) : null}
                </View>
                <Pressable onPress={() => void doSearch()} style={[styles.searchGo, { backgroundColor: p.ink }]}>
                    <T size={12.5} weight={800} color={p.mode === 'dark' ? '#111111' : '#FFFFFF'}>搜索</T>
                </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 12, paddingBottom: 120 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
                    <T size={12} weight={700} color={p.muted} style={{ flex: 1 }}>
                        {searching ? '搜索中…' : searched ? `共 ${results.length} 条结果` : '搜索在线作品'}
                    </T>
                    <Pressable onPress={() => setView('sources')} style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Icon name="sliders" size={14} color={p.muted} />
                        <T size={11.5} weight={700} color={p.muted} style={{ marginLeft: 5 }}>书源管理 · {enabledSources}</T>
                    </Pressable>
                </View>

                {searching ? (
                    <View style={{ paddingTop: 2 }}>
                        <SkeletonRows count={4} />
                    </View>
                ) : searchErr ? (
                    <View style={[styles.centerBox, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                        <T size={14} weight={800} color={p.ink}>没搜出来</T>
                        <T size={12} color={p.muted} style={{ marginTop: 6, textAlign: 'center', lineHeight: 18 }}>{searchErr}</T>
                        <View style={{ flexDirection: 'row', gap: 9, marginTop: 14 }}>
                            <Pressable onPress={() => void doSearch()} style={[styles.retryBtn, { backgroundColor: p.ink }]}>
                                <T size={12.5} weight={800} color={p.mode === 'dark' ? '#111111' : '#FFFFFF'}>重试</T>
                            </Pressable>
                            <Pressable onPress={() => setView('sources')} style={[styles.retryBtn, { backgroundColor: p.surface2, borderWidth: 1, borderColor: p.cardBorder ?? p.line }]}>
                                <T size={12.5} weight={700} color={p.ink2}>检查书源</T>
                            </Pressable>
                        </View>
                    </View>
                ) : !searched ? (
                    <View style={[styles.centerBox, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                        <Icon name="book" size={26} color={p.faint} />
                        <T size={12.5} color={p.muted} style={{ marginTop: 10 }}>输入书名或作者，一次搜索所有已启用书源</T>
                    </View>
                ) : results.length === 0 ? (
                    <View style={[styles.centerBox, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                        <T size={14} weight={800} color={p.ink}>没有找到相关作品</T>
                        <T size={12} color={p.muted} style={{ marginTop: 6 }}>换个关键词，或到书源管理里添加更多书源</T>
                    </View>
                ) : (
                    results.map(item => {
                        const key = `${item.sourceId}_${item.bookId}`;
                        const busy = openingKey === key;
                        return (
                            <Pressable key={key} onPress={() => void openResult(item)} style={[styles.resultCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                                <ResultCover item={item} />
                                <View style={{ flex: 1, marginLeft: 11 }}>
                                    <T size={14.5} weight={800} color={p.ink} numberOfLines={1}>{item.title}</T>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                                        <T size={11} color={p.muted} numberOfLines={1} style={{ flex: 1 }}>{item.author || '佚名'}</T>
                                        <View style={[styles.srcPill, { backgroundColor: p.surface2, borderColor: p.cardBorder ?? p.line }]}>
                                            <T size={9.5} weight={700} color={p.muted}>{item.sourceName}</T>
                                        </View>
                                    </View>
                                    <T size={11} color={p.muted} numberOfLines={2} style={{ marginTop: 5, lineHeight: 16 }}>{item.intro || '暂无简介'}</T>
                                </View>
                                {busy ? <ActivityIndicator size="small" color={p.ink} style={{ marginLeft: 6 }} /> : <Icon name="next" size={15} color={p.faint} />}
                            </Pressable>
                        );
                    })
                )}
            </ScrollView>
        </SafeAreaView>
    );

    return (
        <View style={{ flex: 1 }}>
            {view === 'search' ? searchView : shelf}
            {readerBookId ? <NovelReader bookId={readerBookId} onBack={() => setReaderBookId(null)} /> : null}
        </View>
    );
}

const styles = StyleSheet.create({
    headBtn: { width: 38, height: 38, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    compactHeadBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    continueTag: { position: 'absolute', left: 7, top: 7, borderRadius: 7, paddingHorizontal: 6, paddingVertical: 3 },
    barTrack: { height: 3.5, borderRadius: 2, marginTop: 6, overflow: 'hidden' },
    barFill: { height: 3.5, borderRadius: 2 },
    emptyCard: { borderRadius: 24, borderWidth: 1, padding: 22, alignItems: 'center' },
    emptyIcon: { width: 60, height: 60, borderRadius: 20, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
    ghostBtn: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center' },
    importBar: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 13, marginTop: 20 },
    entryBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 16, borderWidth: 1, paddingVertical: 12 },
    menuSheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 26 },
    grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: 14 },
    menuRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
    menuIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 11 },
    cancelBtn: { borderWidth: 1, borderRadius: 15, paddingVertical: 13, alignItems: 'center', marginTop: 14 },
    searchHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingTop: 4, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
    searchBox: { flex: 1, height: 42, borderRadius: 14, borderWidth: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11 },
    searchInput: { flex: 1, fontSize: 13.5, paddingVertical: 0, marginLeft: 7 },
    searchGo: { height: 40, borderRadius: 13, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
    centerBox: { borderRadius: 20, borderWidth: 1, paddingVertical: 34, paddingHorizontal: 20, alignItems: 'center' },
    retryBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12 },
    resultCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, padding: 9, marginBottom: 10 },
    resultCover: { width: 46, height: 63, borderRadius: 9 },
    srcPill: { borderRadius: 6, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2, marginLeft: 6 },
});