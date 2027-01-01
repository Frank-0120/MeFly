import { useNavigation } from '@react-navigation/native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from '../icons';
import { accentForeground, shadowFor, usePalette } from '../theme';
import { HomePageTitle, HomeTopBar, T } from '../ui';

import { MusicMineTab } from './music/MusicMineTab';
import { MusicMiniPlayer } from './music/MusicMiniPlayer';
import { MusicRecommendTab } from './music/MusicRecommendTab';

type MusicTab = 'recommend' | 'mine';

const TAB_ITEMS: { id: MusicTab; label: string }[] = [
    { id: 'recommend', label: '推荐' },
    { id: 'mine', label: '我的' },
];

export function MusicScreen({
    onBack,
    active = true,
    onOpenSettings,
    entryTick = 0,
}: {
    onBack?: () => void;
    active?: boolean;
    onOpenSettings?: () => void;
    /** 每次从底栏/左右滑进入音乐模块时递增，用来把分页重置回「我的」 */
    entryTick?: number;
} = {}) {
    const p = usePalette();
    const nav = useNavigation<any>();
    const [tab, setTab] = useState<MusicTab>('mine');
    const lastEntryRef = useRef(entryTick);
    useEffect(() => {
        if (lastEntryRef.current === entryTick) return;
        lastEntryRef.current = entryTick;
        setTab('mine');
    }, [entryTick]);

    const settingsBtn = (
        <Pressable
            onPress={() => (onOpenSettings ? onOpenSettings() : nav.navigate('Settings'))}
            style={[styles.headBtn, { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, ...shadowFor(p) }]}
            accessibilityLabel="音乐设置"
        >
            <Icon name="sliders" size={19} color={p.ink} strokeWidth={2} />
        </Pressable>
    );

    const tabSwitch = (
        <View
            style={[
                styles.pill,
                { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line },
            ]}
        >
            {TAB_ITEMS.map(item => {
                const selected = tab === item.id;
                return (
                    <Pressable
                        key={item.id}
                        onPress={() => setTab(item.id)}
                        style={[
                            styles.pillItem,
                            selected && { backgroundColor: p.accent },
                        ]}
                        accessibilityRole="tab"
                        accessibilityState={{ selected }}
                    >
                        <T
                            size={12.5}
                            weight={selected ? '800' : '600'}
                            color={selected ? accentForeground(p) : p.muted}
                        >
                            {item.label}
                        </T>
                    </Pressable>
                );
            })}
        </View>
    );

    return (
        <View style={{ flex: 1, backgroundColor: p.screenBg }}>
            {onBack ? (
                <>
                    <HomeTopBar onBack={onBack} right={settingsBtn} />
                    <HomePageTitle title="音乐" style={{ paddingBottom: 2 }} />
                    <View style={styles.subPillRow}>{tabSwitch}</View>
                </>
            ) : (
                <View style={styles.head}>
                    <T
                        size={32}
                        weight="500"
                        color={p.ink}
                        numberOfLines={1}
                        style={{ lineHeight: 40, letterSpacing: -0.2, flex: 1 }}
                    >
                        音乐
                    </T>
                    <View style={styles.headRight}>
                        {tabSwitch}
                        {settingsBtn}
                    </View>
                </View>
            )}

            <View style={{ flex: 1 }}>
                {/* 两个分页都保持挂载：切回「推荐」不用重新挂载，已加载的推荐/榜单数据不会丢 */}
                <View
                    style={[{ flex: 1 }, tab !== 'recommend' && { display: 'none' }]}
                    pointerEvents={tab === 'recommend' ? 'auto' : 'none'}
                >
                    <MusicRecommendTab active={active && tab === 'recommend'} />
                </View>
                <View
                    style={[{ flex: 1 }, tab !== 'mine' && { display: 'none' }]}
                    pointerEvents={tab === 'mine' ? 'auto' : 'none'}
                >
                    <MusicMineTab />
                </View>
            </View>

            <MusicMiniPlayer overlay={!!onBack} />
        </View>
    );
}

const styles = StyleSheet.create({
    head: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingTop: 6,
        paddingBottom: 8,
    },
    headRight: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    subPillRow: {
        paddingHorizontal: 18,
        paddingBottom: 8,
        alignItems: 'flex-start',
    },
    headBtn: {
        width: 38,
        height: 38,
        borderRadius: 19,
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    // 紧凑胶囊分段：放在标题右侧，不再占满一整行
    pill: {
        flexDirection: 'row',
        width: 132,
        height: 36,
        borderRadius: 18,
        borderWidth: 1,
        padding: 3,
    },
    pillItem: {
        flex: 1,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
    },
});
