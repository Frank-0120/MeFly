import { LinearGradient } from 'expo-linear-gradient';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IMG } from '../assets';
import { Icon } from '../icons';
import { usePalette } from '../theme';
import { HomePageTitle, HomeTopBar, T } from '../ui';

function SaosaoIcon({ size = 54 }: { size?: number }) {
    const cells: (string | null)[] = ['1', null, '2', null, '•', null, null, '1', null];
    return (
        <LinearGradient
            colors={['#39B7F0', '#2F6FE0', '#2752C4']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ width: size, height: size, borderRadius: size * 0.24, padding: size * 0.1, justifyContent: 'space-between' }}
        >
            {[0, 1, 2].map(row => (
                <View key={row} style={{ flexDirection: 'row', justifyContent: 'space-between', flex: 1 }}>
                    {[0, 1, 2].map(col => {
                        const v = cells[row * 3 + col];
                        const isMine = v === '•';
                        return (
                            <View
                                key={col}
                                style={{
                                    width: '31%',
                                    borderRadius: size * 0.06,
                                    backgroundColor: isMine ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.2)',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                            >
                                {isMine ? (
                                    <View
                                        style={{
                                            width: size * 0.13,
                                            height: size * 0.13,
                                            borderRadius: size * 0.065,
                                            backgroundColor: '#F26D5B',
                                        }}
                                    />
                                ) : v ? (
                                    <T size={size * 0.17} weight="900" color="#FFFFFF">{v}</T>
                                ) : null}
                            </View>
                        );
                    })}
                </View>
            ))}
        </LinearGradient>
    );
}

export function DevScreen({ onBack }: { onBack?: () => void }) {
    const p = usePalette();
    const countPill = (
        <View style={[styles.countPill, { backgroundColor: p.surface2 }]}>
            <T size={11.5} weight="700" color={p.muted}>2 个</T>
        </View>
    );
    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: p.screenBg }} edges={['top']}>
            {onBack ? (
                <>
                    <HomeTopBar onBack={onBack} right={countPill} />
                    <HomePageTitle title="我的开发" style={{ paddingBottom: 4 }} />
                </>
            ) : (
                <View style={styles.head}>
                    <T size={24} weight="900" color={p.ink} style={{ flex: 1, marginLeft: 4, letterSpacing: -0.4 }}>我的开发</T>
                    {countPill}
                </View>
            )}
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 60, paddingTop: 6 }}>
                <View style={styles.row}>
                    <SaosaoIcon size={54} />
                    <T size={19} weight="800" color={p.ink} style={{ flex: 1, marginLeft: 14 }}>扫雷</T>
                    <T size={14} weight="700" color={p.muted}>2026 年 11 月 16 日</T>
                </View>
                <View style={[styles.divider, { backgroundColor: p.line }]} />
                <View style={styles.row}>
                    <Image source={IMG.appIcon} style={styles.appIcon} resizeMode="cover" />
                    <T size={19} weight="800" color={p.ink} style={{ flex: 1, marginLeft: 14, fontStyle: 'italic' }}>MeFly</T>
                    <T size={14} weight="700" color={p.muted}>2026 年 12 月 24 日</T>
                </View>
                <View style={[styles.divider, { backgroundColor: p.line }]} />
                <View style={styles.tipRow}>
                    <View style={{ marginTop: 2 }}>
                        <Icon name="info" size={13} color={p.muted} />
                    </View>
                    <T size={11.5} color={p.muted} style={{ flex: 1, marginLeft: 7, lineHeight: 18 }}>
                        这里只记录游戏名称和日期；每次版本的更新内容统一放在「关于」页。
                    </T>
                </View>
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 },
    countPill: { borderRadius: 999, paddingHorizontal: 13, paddingVertical: 6 },
    row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 15 },
    divider: { height: StyleSheet.hairlineWidth },
    appIcon: { width: 54, height: 54, borderRadius: 15 },
    tipRow: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 6, marginTop: 16 },
});