import { readFile } from '@dr.pogodin/react-native-fs';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Image,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useDbVersion } from '../db';
import { formatBytes } from '../dramaDownloads';
import { useTrn } from '../i18n';
import { Icon } from '../icons';
import {
    deleteLinkResolver,
    extractLinkUrl,
    LINK_RESOLVER_TEMPLATE,
    listLinkResolvers,
    resolveLink,
    saveLinkResolver,
    setLinkResolverEnabled,
    type LinkResolver,
} from '../linkResolvers';
import { shadowFor, sheetBgOf, usePalette } from '../theme';
import { HomePageTitle, HomeTopBar, PrimaryButton, T } from '../ui';
import {
    addWatermarkHistory,
    deleteWatermarkHistory,
    listWatermarkHistory,
    saveWatermarkVideo,
} from '../watermark';

function isSaveStageError(raw: string): boolean {
    return /保存|相册|权限|MediaLibrary|saveToLibrary|downloadFile|下载|HTTP\s*\d+/i.test(String(raw || ''));
}

/** 旧版本可能把英文异常或原始链接写进了历史记录，展示时统一换成可读中文 */
function friendlyWmError(raw: string): string {
    const s = String(raw || '').trim();
    if (!s) return '提取失败，请检查链接后重试';
    if (/imported from|saveToLibraryAsync|NativeModule|Error:|Exception|undefined is not|Cannot read|is not a function/i.test(s)) {
        return '保存到本地失败，请检查存储空间后重试';
    }
    return s;
}

function historyTitle(item: { title: string; platform: string }): string {
    const t = String(item.title || '').trim();
    if (!t || /^https?:\/\//i.test(t)) {
        return item.platform && item.platform !== '未知' ? `${item.platform}视频（未获取到标题）` : '未获取到标题的视频';
    }
    return t;
}

function historyTime(ms: number): string {
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return '';
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${mm}-${dd} ${hh}:${mi}`;
}

export function WatermarkScreen({ onBack }: { onBack: () => void }) {
    const p = usePalette();
    const { trn } = useTrn();
    const dbVer = useDbVersion();
    const history = useMemo(() => listWatermarkHistory(), [dbVer]);
    const resolvers = useMemo(() => listLinkResolvers(), [dbVer]);
    const enabledResolvers = resolvers.filter(r => r.enabled);
    const [selectedId, setSelectedId] = useState('');
    const [input, setInput] = useState('');
    const [busy, setBusy] = useState(false);
    const [stage, setStage] = useState('');
    const [progress, setProgress] = useState(0);
    const [managerOpen, setManagerOpen] = useState(false);
    const [importStep, setImportStep] = useState(false);
    const [script, setScript] = useState('');
    const activeResolver = enabledResolvers.find(r => r.id === selectedId);
    const detectedUrl = input.trim() ? extractLinkUrl(input) : null;

    const paste = async () => {
        try {
            const text = await Clipboard.getStringAsync();
            if (text) setInput(text.trim());
        } catch {
            Alert.alert('读取剪贴板失败', '请长按输入框手动粘贴分享链接');
        }
    };

    const start = async () => {
        const raw = input.trim();
        if (!raw) {
            Alert.alert('还没有链接', '先粘贴分享链接或分享文案');
            return;
        }
        if (busy) return;
        if (!enabledResolvers.length) {
            Alert.alert('还没有解析扩展', '解析由你导入的扩展脚本完成，先在「解析扩展管理」里导入扩展。', [
                { text: '取消', style: 'cancel' },
                { text: '去管理', onPress: () => setManagerOpen(true) },
            ]);
            return;
        }
        setBusy(true);
        setProgress(0);
        setStage('正在解析链接…');
        try {
            const parsed = await resolveLink(raw, activeResolver?.id);
            setStage('正在保存到本地');
            const saved = await saveWatermarkVideo(parsed, ratio => {
                setProgress(ratio);
                if (ratio > 0.05) setStage('正在保存到本地');
            });
            addWatermarkHistory({
                platform: parsed.platform,
                title: parsed.title,
                cover: parsed.cover,
                local_path: saved.localPath,
                resolution: parsed.resolution,
                size_bytes: saved.sizeBytes,
                source_url: raw,
                status: 'done',
                error: '',
            });
            setInput('');
            Alert.alert(
                '已保存到本地',
                `${parsed.platform}${parsed.resolution ? ` · ${parsed.resolution}` : ''} · ${formatBytes(saved.sizeBytes)}\n${parsed.title}\n保存位置：${saved.localPath}`,
            );
        } catch (e) {
            const msg = e instanceof Error ? e.message : '提取失败，请检查链接后重试';
            const platform = activeResolver?.name || '未知';
            const saveFailed = isSaveStageError(msg);
            addWatermarkHistory({
                platform,
                title: platform !== '未知' ? `${platform}视频（未成功提取）` : '未成功提取的视频',
                cover: '',
                local_path: '',
                resolution: '',
                size_bytes: 0,
                source_url: raw,
                status: 'failed',
                error: msg,
            });
            Alert.alert(saveFailed ? '保存失败' : '提取失败', msg);
        } finally {
            setBusy(false);
            setStage('');
            setProgress(0);
        }
    };

    const importScript = () => {
        if (!script.trim()) {
            Alert.alert('还没有脚本', '先粘贴解析扩展的 JS 脚本');
            return;
        }
        try {
            const r = saveLinkResolver(script);
            setScript('');
            setImportStep(false);
            Alert.alert('导入成功', `已导入解析扩展「${r.name}」`);
        } catch (e) {
            Alert.alert('导入失败', e instanceof Error ? e.message : '脚本无法加载');
        }
    };

    const importFile = async () => {
        try {
            const res = await DocumentPicker.getDocumentAsync({
                type: ['text/javascript', 'application/javascript', 'text/plain', '*/*'],
                copyToCacheDirectory: true,
                multiple: false,
            });
            if (res.canceled || !res.assets?.[0]) return;
            const path = decodeURIComponent((res.assets[0].uri || '').replace(/^file:\/\//, ''));
            const text = await readFile(path, 'utf8');
            const r = saveLinkResolver(text);
            setImportStep(false);
            Alert.alert('导入成功', `已导入解析扩展「${r.name}」`);
        } catch (e) {
            Alert.alert('导入失败', e instanceof Error ? e.message : '请选择 MeFly 解析扩展脚本文件');
        }
    };

    const confirmDeleteResolver = (r: LinkResolver) => {
        Alert.alert('删除解析扩展', `删除「${r.name}」？`, [
            { text: '取消', style: 'cancel' },
            { text: '删除', style: 'destructive', onPress: () => deleteLinkResolver(r.id) },
        ]);
    };

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: p.screenBg }} edges={['top', 'bottom']}>
            <HomeTopBar onBack={onBack} />
            <HomePageTitle
                title="视频解析下载"
                subtitle="粘贴分享链接，用已导入的解析扩展提取原片并保存到本地。"
                style={{ paddingBottom: 10 }}
            />
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 2, paddingBottom: 34 }}>
                <View style={[styles.inputCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                    <T size={12.5} weight={800} color={p.ink}>粘贴分享链接</T>
                    <T size={11} color={p.muted} style={{ marginTop: 2 }}>整段分享文案也可以，自动识别里面的链接</T>
                    <View style={[styles.inputBox, { backgroundColor: p.surface2, borderColor: p.cardBorder ?? p.line }]}>
                        <TextInput
                            value={input}
                            onChangeText={setInput}
                            placeholder={trn('粘贴分享链接或分享文案…')}
                            placeholderTextColor={p.faint}
                            multiline
                            editable={!busy}
                            style={[styles.input, { color: p.ink }]}
                        />
                        <Pressable onPress={() => void paste()} style={[styles.pasteBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                            <T size={11.5} weight={800} color={p.ink}>粘贴</T>
                        </Pressable>
                    </View>
                    {detectedUrl ? (
                        <T size={10.5} color={p.faint} numberOfLines={1} style={{ marginTop: 7 }}>
                            识别到链接：{detectedUrl}
                        </T>
                    ) : null}
                    <View style={styles.resolverRow}>
                        <Pressable
                            onPress={() => setSelectedId('')}
                            style={[
                                styles.resolverChip,
                                {
                                    backgroundColor: !activeResolver ? p.ink : p.surface2,
                                    borderColor: !activeResolver ? p.ink : (p.cardBorder ?? p.line),
                                },
                            ]}
                        >
                            <T size={11.5} weight={!activeResolver ? '800' : '600'} color={!activeResolver ? (p.mode === 'dark' ? '#121212' : '#FFFFFF') : p.muted}>
                                自动匹配
                            </T>
                        </Pressable>
                        {enabledResolvers.map(r => {
                            const on = activeResolver?.id === r.id;
                            return (
                                <Pressable
                                    key={r.id}
                                    onPress={() => setSelectedId(r.id)}
                                    style={[
                                        styles.resolverChip,
                                        {
                                            backgroundColor: on ? p.ink : p.surface2,
                                            borderColor: on ? p.ink : (p.cardBorder ?? p.line),
                                        },
                                    ]}
                                >
                                    <T size={11.5} weight={on ? '800' : '600'} color={on ? (p.mode === 'dark' ? '#121212' : '#FFFFFF') : p.muted}>
                                        {r.name}
                                    </T>
                                </Pressable>
                            );
                        })}
                        <Pressable onPress={() => setManagerOpen(true)} style={[styles.resolverChip, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                            <Icon name="plugins" size={13} color={p.ink2} />
                            <T size={11.5} weight="700" color={p.ink2} style={{ marginLeft: 4 }}>管理扩展</T>
                        </Pressable>
                    </View>
                    <Pressable
                        onPress={() => void start()}
                        disabled={busy}
                        style={[styles.startBtn, { backgroundColor: p.ink, opacity: busy ? 0.85 : 1 }]}
                    >
                        {busy ? <ActivityIndicator size="small" color={p.mode === 'dark' ? '#121212' : '#FFFFFF'} /> : <Icon name="download" size={17} color={p.mode === 'dark' ? '#121212' : '#FFFFFF'} />}
                        <T size={14.5} weight="800" color={p.mode === 'dark' ? '#121212' : '#FFFFFF'} style={{ marginLeft: 7 }}>
                            {busy ? stage || '提取中…' : '开始提取'}
                        </T>
                        {busy && progress > 0 ? (
                            <T size={12} weight={700} color={p.mode === 'dark' ? '#121212' : '#FFFFFF'} style={{ marginLeft: 8 }}>
                                {Math.round(progress * 100)}%
                            </T>
                        ) : null}
                    </Pressable>
                    {busy ? (
                        <View style={[styles.progressTrack, { backgroundColor: p.surface2 }]}>
                            <View style={[styles.progressFill, { backgroundColor: p.ink, width: `${Math.max(4, Math.round(progress * 100))}%` }]} />
                        </View>
                    ) : null}
                </View>

                {enabledResolvers.length === 0 ? (
                    <View style={[styles.tipCard, { backgroundColor: p.surface2, borderColor: p.cardBorder ?? p.line }]}>
                        <T size={12.5} weight={800} color={p.ink}>还没有解析扩展</T>
                        <T size={11.5} color={p.muted} style={{ marginTop: 4, lineHeight: 17 }}>
                            解析由导入的扩展脚本完成，主程序不内置任何平台的解析逻辑。点上面的「管理扩展」粘贴脚本或选择本地 .js 文件导入。
                        </T>
                    </View>
                ) : (
                    <View style={[styles.tipCard, { backgroundColor: p.surface2, borderColor: p.cardBorder ?? p.line }]}>
                        {['自动识别链接并匹配已启用的扩展', '提取后直接保存到手机 Movies/MeFly 目录，不压缩原画', '只解析公开分享链接，不做离线破解'].map(line => (
                            <View key={line} style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: line.startsWith('自动') ? 0 : 7 }}>
                                <View style={[styles.tipDot, { backgroundColor: p.muted }]} />
                                <T size={11.5} color={p.muted} style={{ flex: 1, lineHeight: 17 }}>{line}</T>
                            </View>
                        ))}
                    </View>
                )}

                <View style={styles.historyHead}>
                    <T size={17} weight={800} color={p.ink}>最近提取</T>
                    <T size={11.5} color={p.faint}>保存在本机，最多 30 条</T>
                </View>

                {history.length === 0 ? (
                    <View style={[styles.emptyCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                        <Icon name="download" size={28} color={p.faint} />
                        <T size={13.5} weight={800} color={p.ink} style={{ marginTop: 10 }}>还没有提取记录</T>
                        <T size={11.5} color={p.muted} style={{ marginTop: 4 }}>粘贴一个分享链接试试吧</T>
                    </View>
                ) : (
                    history.map(item => {
                        const ok = item.status === 'done';
                        const failedSave = !ok && isSaveStageError(item.error);
                        const time = historyTime(item.created_at);
                        return (
                            <View key={item.id} style={[styles.histCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                                <View style={[styles.histCover, { backgroundColor: p.surface2 }]}>
                                    {item.cover ? (
                                        <Image source={{ uri: item.cover }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                                    ) : (
                                        <Icon name={ok ? 'play' : failedSave ? 'download' : 'close'} size={20} color={p.faint} />
                                    )}
                                    {ok && item.resolution ? (
                                        <View style={styles.coverBadge}>
                                            <T size={8.5} weight={800} color="#FFFFFF">{item.resolution}</T>
                                        </View>
                                    ) : null}
                                </View>
                                <View style={{ flex: 1, marginLeft: 11 }}>
                                    <T size={13.5} weight="800" color={p.ink} numberOfLines={1}>{historyTitle(item)}</T>
                                    <T size={11} color={p.muted} style={{ marginTop: 3 }} numberOfLines={1}>
                                        {item.platform}
                                        {ok && item.size_bytes > 0 ? ` · ${formatBytes(item.size_bytes)}` : ''}
                                        {time ? ` · ${time}` : ''}
                                    </T>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                                        <View style={[styles.statusPill, { backgroundColor: ok ? p.ink : p.dangerSoft }]}>
                                            <T size={9.5} weight={800} color={ok ? (p.mode === 'dark' ? '#121212' : '#FFFFFF') : p.danger}>
                                                {ok ? '已保存本地' : failedSave ? '保存失败' : '解析失败'}
                                            </T>
                                        </View>
                                    </View>
                                    {!ok && item.error ? (
                                        <T size={10.5} color={p.danger} numberOfLines={2} style={{ marginTop: 4, lineHeight: 15 }}>
                                            {friendlyWmError(item.error)}
                                        </T>
                                    ) : null}
                                </View>
                                <Pressable
                                    onPress={() => {
                                        Alert.alert('删除记录', '只删除这条提取记录，不会删除已保存在手机里的视频。', [
                                            { text: '取消', style: 'cancel' },
                                            { text: '删除', style: 'destructive', onPress: () => deleteWatermarkHistory(item.id) },
                                        ]);
                                    }}
                                    style={[styles.delBtn, { backgroundColor: p.surface2 }]}
                                    accessibilityLabel="删除记录"
                                >
                                    <Icon name="trash" size={14} color={p.muted} />
                                </Pressable>
                            </View>
                        );
                    })
                )}
            </ScrollView>

            <Modal visible={managerOpen} transparent animationType="slide" onRequestClose={() => { setManagerOpen(false); setImportStep(false); }}>
                <View style={[styles.modalMask, { backgroundColor: 'rgba(0,0,0,0.42)' }]}>
                    <Pressable style={StyleSheet.absoluteFill} onPress={() => { setManagerOpen(false); setImportStep(false); }} />
                    <View style={[styles.modalCard, { backgroundColor: sheetBgOf(p) }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                            <T size={17} weight={800} color={p.ink} style={{ flex: 1 }}>
                                {importStep ? '导入解析扩展' : '解析扩展管理'}
                            </T>
                            <Pressable onPress={() => { setManagerOpen(false); setImportStep(false); }} style={styles.closeBtn}>
                                <Icon name="close" size={18} color={p.ink} />
                            </Pressable>
                        </View>
                        {importStep ? (
                            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                                <T size={11.5} color={p.muted} style={{ lineHeight: 17, marginBottom: 8 }}>
                                    粘贴解析扩展的 JS 脚本（导出 platform / match / resolve），与音乐插件共用同一沙箱，可 require('axios')、require('cheerio') 等。
                                </T>
                                <TextInput
                                    value={script}
                                    onChangeText={setScript}
                                    multiline
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    placeholder={LINK_RESOLVER_TEMPLATE}
                                    placeholderTextColor={p.faint}
                                    style={[styles.scriptField, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, color: p.ink }]}
                                />
                                <PrimaryButton label="导入脚本" tone="dark" icon="download" onPress={importScript} style={{ marginTop: 10 }} />
                                <Pressable onPress={() => void importFile()} style={[styles.outlineBtn, { borderColor: p.cardBorder ?? p.line, backgroundColor: p.card, marginTop: 8 }]}>
                                    <T size={13} weight={700} color={p.ink}>从本地文件导入（.js）</T>
                                </Pressable>
                                <Pressable onPress={() => setImportStep(false)} style={{ alignItems: 'center', paddingVertical: 12 }}>
                                    <T size={12.5} weight={700} color={p.muted}>返回扩展列表</T>
                                </Pressable>
                            </ScrollView>
                        ) : (
                            <ScrollView showsVerticalScrollIndicator={false}>
                                {resolvers.length === 0 ? (
                                    <View style={[styles.emptyCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, marginBottom: 10 }]}>
                                        <Icon name="plugins" size={26} color={p.faint} />
                                        <T size={12.5} color={p.muted} style={{ marginTop: 8 }}>还没有导入任何解析扩展</T>
                                    </View>
                                ) : (
                                    resolvers.map(r => (
                                        <View key={r.id} style={[styles.resolverCard, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                                            <View style={{ flex: 1 }}>
                                                <T size={14} weight={800} color={p.ink} numberOfLines={1}>{r.name}</T>
                                                <T size={10.5} color={p.muted} numberOfLines={1} style={{ marginTop: 2 }}>
                                                    {r.id}{r.match.length ? ` · 匹配 ${r.match.join(' / ')}` : ' · 未写匹配规则'}
                                                </T>
                                            </View>
                                            <Switch
                                                value={r.enabled}
                                                onValueChange={v => setLinkResolverEnabled(r.id, v)}
                                                trackColor={{ false: p.line2, true: p.ink }}
                                                thumbColor="#FFFFFF"
                                            />
                                            <Pressable onPress={() => confirmDeleteResolver(r)} style={[styles.delBtn, { backgroundColor: p.surface2, marginLeft: 6 }]} accessibilityLabel="删除解析扩展">
                                                <Icon name="trash" size={14} color={p.muted} />
                                            </Pressable>
                                        </View>
                                    ))
                                )}
                                <PrimaryButton label="粘贴脚本导入" tone="dark" icon="plus" onPress={() => setImportStep(true)} style={{ marginTop: 6 }} />
                                <Pressable onPress={() => void importFile()} style={[styles.outlineBtn, { borderColor: p.cardBorder ?? p.line, backgroundColor: p.card, marginTop: 8 }]}>
                                    <T size={13} weight={700} color={p.ink}>从本地文件导入（.js）</T>
                                </Pressable>
                                <T size={11} color={p.faint} style={{ lineHeight: 16, marginTop: 12 }}>
                                    扩展由用户自行添加，主程序不内置任何平台的解析脚本；请只用于解析你有权下载的公开分享内容。
                                </T>
                            </ScrollView>
                        )}
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    inputCard: { borderRadius: 24, borderWidth: 1, padding: 15 },
    inputBox: { minHeight: 86, borderRadius: 16, borderWidth: 1, padding: 11, marginTop: 11 },
    input: { fontSize: 13, lineHeight: 19, minHeight: 46, padding: 0, textAlignVertical: 'top' },
    pasteBtn: { alignSelf: 'flex-end', borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6, marginTop: 4 },
    resolverRow: { flexDirection: 'row', gap: 6, marginTop: 11, flexWrap: 'wrap' },
    resolverChip: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 6 },
    startBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 16, paddingVertical: 13, marginTop: 13 },
    progressTrack: { height: 5, borderRadius: 3, overflow: 'hidden', marginTop: 10 },
    progressFill: { height: 5, borderRadius: 3 },
    tipCard: { borderRadius: 16, borderWidth: 1, padding: 12, marginTop: 12 },
    tipDot: { width: 4, height: 4, borderRadius: 2, marginTop: 7, marginRight: 8 },
    historyHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 20, marginBottom: 10 },
    emptyCard: { borderRadius: 20, borderWidth: 1, paddingVertical: 28, alignItems: 'center' },
    histCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, padding: 10, marginBottom: 9 },
    histCover: { width: 62, height: 62, borderRadius: 13, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    coverBadge: { position: 'absolute', right: 3, bottom: 3, backgroundColor: 'rgba(0,0,0,0.62)', borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1 },
    statusPill: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2.5 },
    delBtn: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginLeft: 6 },
    modalMask: { flex: 1, justifyContent: 'flex-end' },
    modalCard: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 24, maxHeight: '86%' },
    closeBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
    resolverCard: { flexDirection: 'row', alignItems: 'center', borderRadius: 18, borderWidth: 1, padding: 12, marginBottom: 9 },
    scriptField: { minHeight: 200, borderRadius: 13, borderWidth: 1, padding: 12, fontSize: 11.5, lineHeight: 17, textAlignVertical: 'top' },
    outlineBtn: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
});