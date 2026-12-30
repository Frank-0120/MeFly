import { readFile } from '@dr.pogodin/react-native-fs';
import * as DocumentPicker from 'expo-document-picker';
import { useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Switch,
    TextInput,
    View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDbVersion } from '../db';
import { Icon } from '../icons';
import {
    deleteNovelSource,
    importNovelSourcesJson,
    loadNovelSources,
    makeCustomNovelSource,
    sanitizeRules,
    saveNovelSource,
    setNovelSourceEnabled,
    testNovelSource,
} from '../novelSourceEngine';
import { SOURCE_TEMPLATE_JSON, type NovelSource } from '../novelTypes';
import { shadowFor, sheetBgOf, usePalette } from '../theme';
import { PrimaryButton, SubHeader, T } from '../ui';

type TestState = { ok: boolean; label: string };

export function NovelSourceManager({ onBack, title = '书源管理' }: { onBack: () => void; title?: string }) {
    const p = usePalette();
    const insets = useSafeAreaInsets();
    const dbVer = useDbVersion();
    const sources = useMemo(() => loadNovelSources(), [dbVer]);
    const enabled = sources.filter(s => s.enabled);
    const disabled = sources.filter(s => !s.enabled);
    const [tests, setTests] = useState<Record<string, TestState>>({});
    const [testingId, setTestingId] = useState('');
    const [modalOpen, setModalOpen] = useState(false);
    const [name, setName] = useState('');
    const [url, setUrl] = useState('');
    const [rulesText, setRulesText] = useState(SOURCE_TEMPLATE_JSON);

    const test = async (source: NovelSource) => {
        if (testingId) return;
        setTestingId(source.id);
        try {
            const res = await testNovelSource(source);
            setTests(prev => ({
                ...prev,
                [source.id]: { ok: true, label: `可用 · 延迟 ${res.latencyMs}ms · 返回 ${res.count} 条` },
            }));
        } catch (e) {
            setTests(prev => ({
                ...prev,
                [source.id]: { ok: false, label: `失效：${e instanceof Error ? e.message : '测试失败'}` },
            }));
        } finally {
            setTestingId('');
        }
    };

    const saveNew = () => {
        if (!name.trim()) {
            Alert.alert('缺少名称', '给这个书源起一个名字');
            return;
        }
        let rulesJson: unknown;
        try {
            const parsed = JSON.parse(rulesText);
            rulesJson = parsed && typeof parsed === 'object' && 'rules' in (parsed as Record<string, unknown>)
                ? (parsed as Record<string, unknown>).rules
                : parsed;
        } catch {
            Alert.alert('规则 JSON 格式错误', '请检查括号、引号和逗号是否完整');
            return;
        }
        const rules = sanitizeRules(rulesJson);
        if (!rules) {
            Alert.alert('规则不完整', '至少需要 searchUrl、searchList、tocUrl、tocList、contentUrl、contentText 六项。');
            return;
        }
        saveNovelSource(makeCustomNovelSource(name, url, rules));
        setModalOpen(false);
        setName('');
        setUrl('');
        setRulesText(SOURCE_TEMPLATE_JSON);
    };

    const importJson = async () => {
        try {
            const res = await DocumentPicker.getDocumentAsync({
                type: ['application/json', 'text/plain', '*/*'],
                copyToCacheDirectory: true,
                multiple: false,
            });
            if (res.canceled || !res.assets?.[0]) return;
            const path = decodeURIComponent((res.assets[0].uri || '').replace(/^file:\/\//, ''));
            const text = await readFile(path, 'utf8');
            const count = importNovelSourcesJson(text);
            Alert.alert('导入成功', `已导入 ${count} 个书源`);
        } catch (e) {
            Alert.alert('导入失败', e instanceof Error ? e.message : '请选择符合 MeFly 规则的 JSON 文件');
        }
    };

    const renderCard = (s: NovelSource) => {
        const t = tests[s.id];
        const busy = testingId === s.id;
        return (
            <View key={s.id} style={[styles.card, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View style={[styles.srcIcon, { backgroundColor: p.ink }]}>
                        <T size={16} weight={900} color={p.mode === 'dark' ? '#121212' : '#FFFFFF'}>书</T>
                    </View>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
                            <T size={15} weight={800} color={p.ink}>{s.name}</T>
                            {s.builtin ? (
                                <View style={[styles.badge, { backgroundColor: p.surface2, borderColor: p.cardBorder ?? p.line }]}>
                                    <T size={9.5} weight={800} color={p.muted}>内置</T>
                                </View>
                            ) : null}
                        </View>
                        <T size={10.5} color={p.muted} numberOfLines={1} style={{ marginTop: 3 }}>{s.url || '自定义接口'}</T>
                    </View>
                    <Switch
                        value={s.enabled}
                        onValueChange={v => setNovelSourceEnabled(s.id, v)}
                        trackColor={{ false: p.line2, true: p.ink }}
                        thumbColor="#FFFFFF"
                    />
                </View>
                <View style={[styles.ruleBox, { backgroundColor: p.surface2 }]}>
                    <T size={10.5} color={p.muted} numberOfLines={1}>
                        {`搜索 ${s.rules.searchList} → 目录 ${s.rules.tocList} → 正文 ${s.rules.contentText}`}
                    </T>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10 }}>
                    <View style={{ flex: 1 }}>
                        {busy ? (
                            <T size={11} color={p.muted}>正在测试书源…</T>
                        ) : t ? (
                            <T size={11} weight={700} color={t.ok ? p.ink2 : p.danger} numberOfLines={2}>
                                {t.label}
                            </T>
                        ) : (
                            <T size={11} color={p.faint}>{s.enabled ? '已启用 · 点测试检查可用性' : '已停用'}</T>
                        )}
                    </View>
                    <Pressable onPress={() => void test(s)} style={[styles.smallBtn, { backgroundColor: p.surface2, borderColor: p.cardBorder ?? p.line }]}>
                        {busy ? <ActivityIndicator size="small" color={p.ink} /> : <T size={12} weight={700} color={p.ink2}>测试</T>}
                    </Pressable>
                    <Pressable
                        onPress={() =>
                            Alert.alert('删除书源', `删除「${s.name}」？`, [
                                { text: '取消', style: 'cancel' },
                                { text: '删除', style: 'destructive', onPress: () => deleteNovelSource(s.id) },
                            ])
                        }
                        style={[styles.smallBtn, { backgroundColor: p.dangerSoft, borderColor: p.dangerSoft, marginLeft: 7 }]}
                    >
                        <T size={12} weight={700} color={p.danger}>删除</T>
                    </Pressable>
                </View>
            </View>
        );
    };

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: p.screenBg }} edges={['top', 'bottom']}>
            <SubHeader title={title} onBack={onBack} />
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 34 }}>
                <T size={12} weight={700} color={p.muted} style={{ marginBottom: 8, marginLeft: 4 }}>已启用 · {enabled.length}</T>
                {enabled.length ? enabled.map(renderCard) : (
                    <View style={[styles.empty, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                        <T size={12.5} color={p.muted}>还没有书源，点下面的「添加书源」或「导入 JSON」</T>
                    </View>
                )}
                {disabled.length ? (
                    <>
                        <T size={12} weight={700} color={p.muted} style={{ marginTop: 8, marginBottom: 8, marginLeft: 4 }}>已停用 · {disabled.length}</T>
                        {disabled.map(renderCard)}
                    </>
                ) : null}

                <View style={{ flexDirection: 'row', gap: 9, marginTop: 8 }}>
                    <PrimaryButton label="添加书源" tone="dark" icon="edit" onPress={() => setModalOpen(true)} style={{ flex: 1 }} />
                    <Pressable onPress={() => void importJson()} style={[styles.outlineBtn, { borderColor: p.cardBorder ?? p.line, backgroundColor: p.card }]}>
                        <T size={13} weight={700} color={p.ink}>导入 JSON</T>
                    </Pressable>
                </View>
                <View style={[styles.noteBox, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line }]}>
                    <Icon name="info" size={15} color={p.muted} />
                    <T size={11.5} color={p.muted} style={{ flex: 1, marginLeft: 8, lineHeight: 18 }}>
                        采用 MeFly 轻量规则（JSON 点路径或 HTML 选择器，支持 GET / POST），不执行脚本，不承诺兼容带脚本的 Legado 书源。
                    </T>
                </View>
            </ScrollView>

            <Modal visible={modalOpen} transparent animationType="slide" onRequestClose={() => setModalOpen(false)}>
                <KeyboardAvoidingView
                    style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.42)', justifyContent: 'flex-end' }}
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                >
                    <View style={[styles.modalCard, { backgroundColor: sheetBgOf(p), paddingBottom: Math.max(16, insets.bottom + 12) }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
                            <T size={17} weight={800} color={p.ink} style={{ flex: 1 }}>添加书源</T>
                            <Pressable onPress={() => setModalOpen(false)} style={styles.closeBtn}>
                                <Icon name="close" size={18} color={p.ink} />
                            </Pressable>
                        </View>
                        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                            <T size={12} weight={700} color={p.muted} style={{ marginBottom: 6 }}>书源名称</T>
                            <TextInput
                                value={name}
                                onChangeText={setName}
                                placeholder="例如：我的接口"
                                placeholderTextColor={p.faint}
                                style={[styles.field, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, color: p.ink }]}
                            />
                            <T size={12} weight={700} color={p.muted} style={{ marginTop: 12, marginBottom: 6 }}>接口根地址</T>
                            <TextInput
                                value={url}
                                onChangeText={setUrl}
                                placeholder="https://example.com/api"
                                placeholderTextColor={p.faint}
                                autoCapitalize="none"
                                style={[styles.field, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, color: p.ink }]}
                            />
                            <T size={12} weight={700} color={p.muted} style={{ marginTop: 12, marginBottom: 6 }}>
                                {'规则 JSON（{{kw}} 关键词，{{id}} 作品编号，{{chapterId}} 章节编号；支持 POST 与 HTML 选择器）'}
                            </T>
                            <TextInput
                                value={rulesText}
                                onChangeText={setRulesText}
                                multiline
                                autoCapitalize="none"
                                autoCorrect={false}
                                style={[styles.rulesField, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, color: p.ink }]}
                            />
                            <PrimaryButton label="保存书源" tone="dark" onPress={saveNew} style={{ marginTop: 12 }} />
                            <View style={{ height: 8 }} />
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>
            </Modal>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    card: { borderRadius: 20, borderWidth: 1, padding: 13, marginBottom: 10 },
    srcIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    badge: { borderRadius: 6, borderWidth: 1, paddingHorizontal: 5, paddingVertical: 2, marginLeft: 6 },
    ruleBox: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, marginTop: 10 },
    smallBtn: { minWidth: 50, height: 30, borderRadius: 9, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9 },
    empty: { borderRadius: 16, borderWidth: 1, padding: 16, alignItems: 'center' },
    outlineBtn: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
    noteBox: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 16, borderWidth: 1, padding: 12, marginTop: 14 },
    modalCard: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 10, maxHeight: '88%' },
    closeBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
    field: { height: 46, borderRadius: 13, borderWidth: 1, paddingHorizontal: 12, fontSize: 13.5 },
    rulesField: { minHeight: 190, borderRadius: 13, borderWidth: 1, padding: 12, fontSize: 12, lineHeight: 18, textAlignVertical: 'top' },
});