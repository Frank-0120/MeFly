import {
    useWindowDimensions,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native';

import { Icon } from './icons';
import { sheetBgOf, usePalette } from './theme';
import { T } from './ui';

import type { DramaSource } from './dramaSources';

export type DramaSourceSheetEntry = {
    key: string;
    source: DramaSource;
    active: boolean;
    state: 'testing' | 'ok' | 'error' | 'skip';
    ms?: number;
};

function fmtLatency(ms?: number): string {
    if (ms == null || !Number.isFinite(ms)) return '';
    if (ms < 1000) return `${Math.max(1, Math.round(ms))}ms`;
    return `${(ms / 1000).toFixed(1)}s`;
}

export function DramaSourceSheet({
    visible,
    title = '切换追剧源',
    hint,
    entries,
    testingAll,
    onClose,
    onPick,
    onManage,
    onRetest,
}: {
    visible: boolean;
    title?: string;
    hint?: string;
    entries: DramaSourceSheetEntry[];
    testingAll: boolean;
    onClose: () => void;
    onPick: (key: string) => void;
    onManage?: () => void;
    onRetest?: () => void;
}) {
    const p = usePalette();
    const { width: winWidth, height: winHeight } = useWindowDimensions();
    // B站固定置顶、不参与测速排行；其余 CMS 源按稳定测速结果从快到慢排列，失败项排在最后
    const orderedEntries = entries
        .map((entry, index) => ({ entry, index }))
        .sort((a, b) => {
            const aSkip =
                a.entry.state === 'skip' || a.entry.source.kind === 'bili';
            const bSkip =
                b.entry.state === 'skip' || b.entry.source.kind === 'bili';
            if (aSkip !== bSkip) return aSkip ? -1 : 1;
            const rank = (entry: DramaSourceSheetEntry) =>
                entry.state === 'ok' && typeof entry.ms === 'number'
                    ? 0
                    : entry.state === 'testing'
                    ? 1
                    : 2;
            const ra = rank(a.entry);
            const rb = rank(b.entry);
            if (ra !== rb) return ra - rb;
            if (ra === 0)
                return (a.entry.ms ?? Infinity) - (b.entry.ms ?? Infinity);
            return a.index - b.index;
        })
        .map(item => item.entry);
    const okEntries = orderedEntries.filter(
        e =>
            e.state === 'ok' &&
            typeof e.ms === 'number' &&
            e.source.kind !== 'bili',
    );
    const fastest = okEntries.length > 0 ? okEntries[0] : undefined;
    const activeEntry = entries.find(e => e.active);
    const alreadyFastest = !!fastest && fastest.key === activeEntry?.key;
    const listMaxH = Math.min(Math.round(winHeight * 0.38), 320);

    let fastestLabel = '暂无可测速的源';
    let fastestDisabled = true;
    if (fastest) {
        if (alreadyFastest) {
            fastestLabel = `当前已是最快源（${fastest.source.name}）`;
        } else {
            fastestLabel = `一键切换到最快源（${fastest.source.name}）`;
            fastestDisabled = false;
        }
    } else if (testingAll) {
        fastestLabel = '正在测速，请稍等…';
    }

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <View
                style={[
                    styles.mask,
                    {
                        backgroundColor: p.scrim,
                        paddingTop: Math.round(winHeight * 0.12),
                    },
                ]}
            >
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
                <View
                    style={[
                        styles.card,
                        {
                            backgroundColor: sheetBgOf(p),
                            borderColor: p.cardBorder ?? p.line,
                            width: Math.min(360, winWidth - 32),
                        },
                    ]}
                >
                    <View style={styles.head}>
                        <View style={{ flex: 1 }}>
                            <T size={17} weight="800" color={p.ink}>
                                {title}
                            </T>
                            {hint ? (
                                <T
                                    size={11}
                                    color={p.muted}
                                    style={{ marginTop: 3 }}
                                    numberOfLines={2}
                                >
                                    {hint}
                                </T>
                            ) : null}
                        </View>
                        <View style={styles.headActions}>
                            {onRetest ? (
                                <Pressable
                                    onPress={onRetest}
                                    disabled={testingAll}
                                    style={[
                                        styles.retest,
                                        {
                                            backgroundColor: p.surface2,
                                            opacity: testingAll ? 0.55 : 1,
                                        },
                                    ]}
                                    accessibilityLabel="重新测速"
                                >
                                    <Icon
                                        name="refresh"
                                        size={12}
                                        color={p.ink2}
                                        strokeWidth={2}
                                    />
                                    <T size={11} weight="700" color={p.ink2}>
                                        {testingAll ? '测速中' : '重新测速'}
                                    </T>
                                </Pressable>
                            ) : null}
                            <Pressable
                                onPress={onClose}
                                style={[
                                    styles.close,
                                    { backgroundColor: p.surface2 },
                                ]}
                                accessibilityLabel="关闭"
                            >
                                <Icon name="close" size={16} color={p.ink2} />
                            </Pressable>
                        </View>
                    </View>

                    <Pressable
                        disabled={fastestDisabled}
                        onPress={() => {
                            if (fastest) onPick(fastest.key);
                        }}
                        style={[
                            styles.fastBtn,
                            {
                                backgroundColor: fastestDisabled
                                    ? p.surface2
                                    : p.ink,
                                opacity: fastestDisabled ? 0.85 : 1,
                            },
                        ]}
                    >
                        <Icon
                            name={alreadyFastest ? 'check' : 'sparkle'}
                            size={16}
                            color={fastestDisabled ? p.muted : p.bg}
                            strokeWidth={2.4}
                        />
                        <T
                            size={13}
                            weight="800"
                            color={fastestDisabled ? p.muted : p.bg}
                            numberOfLines={1}
                            style={{ flex: 1 }}
                        >
                            {fastestLabel}
                        </T>
                        {!fastestDisabled ? (
                            <T size={11} weight="700" color={p.bg}>
                                切换
                            </T>
                        ) : null}
                    </Pressable>

                    <ScrollView
                        style={{ maxHeight: listMaxH, marginTop: 10 }}
                        contentContainerStyle={{ gap: 8 }}
                        showsVerticalScrollIndicator={false}
                        nestedScrollEnabled
                    >
                        {orderedEntries.map(entry => {
                            const active = entry.active;
                            const isFastest = fastest?.key === entry.key;
                            const latency = fmtLatency(entry.ms);
                            return (
                                <Pressable
                                    key={entry.key}
                                    onPress={() => onPick(entry.key)}
                                    style={[
                                        styles.row,
                                        {
                                            backgroundColor: p.card,
                                            borderColor: active
                                                ? p.ink
                                                : p.cardBorder ?? p.line,
                                            borderWidth: active ? 1.5 : 1,
                                        },
                                    ]}
                                >
                                    <View
                                        style={[
                                            styles.badge,
                                            {
                                                backgroundColor: active
                                                    ? p.ink
                                                    : p.surface2,
                                            },
                                        ]}
                                    >
                                        <Icon
                                            name={
                                                entry.source.kind === 'bili'
                                                    ? 'tv'
                                                    : 'film'
                                            }
                                            size={18}
                                            color={
                                                active
                                                    ? p.mode === 'dark'
                                                        ? '#121212'
                                                        : '#FFFFFF'
                                                    : p.ink2
                                            }
                                        />
                                    </View>
                                    <View
                                        style={{
                                            flex: 1,
                                            marginLeft: 11,
                                            marginRight: 8,
                                        }}
                                    >
                                        <View
                                            style={{
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                gap: 6,
                                            }}
                                        >
                                            <T
                                                size={14}
                                                weight="800"
                                                color={p.ink}
                                                numberOfLines={1}
                                                style={{ flexShrink: 1 }}
                                            >
                                                {entry.source.name}
                                            </T>
                                            {isFastest ? (
                                                <View
                                                    style={[
                                                        styles.fastTag,
                                                        {
                                                            backgroundColor:
                                                                '#D9F7E5',
                                                        },
                                                    ]}
                                                >
                                                    <T
                                                        size={9.5}
                                                        weight="800"
                                                        color="#1E7C4B"
                                                    >
                                                        最快
                                                    </T>
                                                </View>
                                            ) : null}
                                            {active ? (
                                                <View
                                                    style={[
                                                        styles.fastTag,
                                                        {
                                                            backgroundColor:
                                                                p.surface2,
                                                        },
                                                    ]}
                                                >
                                                    <T
                                                        size={9.5}
                                                        weight="800"
                                                        color={p.ink2}
                                                    >
                                                        当前
                                                    </T>
                                                </View>
                                            ) : null}
                                        </View>
                                        <T
                                            size={10.5}
                                            color={p.faint}
                                            style={{ marginTop: 2 }}
                                            numberOfLines={1}
                                        >
                                            {entry.state === 'skip'
                                                ? '不参与测速'
                                                : entry.state === 'testing'
                                                ? '测速中…'
                                                : entry.state === 'error'
                                                ? '连接失败 / 超时'
                                                : latency
                                                ? `响应 ${latency}`
                                                : '—'}
                                        </T>
                                    </View>
                                    {active ? (
                                        <View
                                            style={[
                                                styles.check,
                                                { backgroundColor: p.ink },
                                            ]}
                                        >
                                            <Icon
                                                name="check"
                                                size={12}
                                                color={p.bg}
                                                strokeWidth={2.6}
                                            />
                                        </View>
                                    ) : (
                                        <View
                                            style={[
                                                styles.radio,
                                                { borderColor: p.line2 },
                                            ]}
                                        />
                                    )}
                                </Pressable>
                            );
                        })}
                    </ScrollView>

                    {onManage ? (
                        <>
                            <View
                                style={[
                                    styles.divider,
                                    { backgroundColor: p.line },
                                ]}
                            />
                            <Pressable onPress={onManage} style={styles.manage}>
                                <T size={13.5} weight="800" color={p.ink2}>
                                    管理追剧插件
                                </T>
                                <Icon name="next" size={14} color={p.ink2} />
                            </Pressable>
                        </>
                    ) : null}
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    mask: {
        flex: 1,
        alignItems: 'center',
    },
    card: {
        borderRadius: 24,
        borderWidth: 1,
        padding: 16,
        shadowColor: '#000000',
        shadowOpacity: 0.18,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 10 },
        elevation: 16,
        maxHeight: '82%',
    },
    head: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        marginBottom: 12,
        paddingHorizontal: 2,
    },
    close: {
        width: 32,
        height: 32,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
    },
    headActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    retest: {
        height: 32,
        borderRadius: 16,
        paddingHorizontal: 10,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    fastBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 11,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 16,
        paddingHorizontal: 11,
        paddingVertical: 9,
    },
    badge: {
        width: 36,
        height: 36,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
    fastTag: { borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 },
    check: {
        width: 22,
        height: 22,
        borderRadius: 11,
        alignItems: 'center',
        justifyContent: 'center',
    },
    radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5 },
    divider: {
        height: StyleSheet.hairlineWidth,
        marginVertical: 12,
        marginHorizontal: 4,
    },
    manage: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        paddingVertical: 6,
    },
});
