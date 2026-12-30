import { Image, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IMG } from '../assets';
import { Icon, type IconName } from '../icons';
import { sheetBgOf, usePalette } from '../theme';
import { T } from '../ui';
import { APP_VERSION_LABEL, APP_VERSION_TAG } from '../version';

export type SubPageId =
    | 'general'
    | 'sources'
    | 'theme'
    | 'language'
    | 'timer'
    | 'timerHome'
    | 'backup'
    | 'manual'
    | 'about'
    | 'toolboxLayout'
    | 'components'
    | 'dramaConfig'
    | 'biliLogin'
    | 'musicConfig'
    | 'novelConfig'
    | 'downloads'
    | 'watermark'
    | 'dev'
    | 'novel'
    | 'album'
    | 'notes'
    | 'music'
    | 'drama'
    | 'library';

const MENU: { id: SubPageId; label: string; icon: IconName; value?: string }[] = [
    { id: 'general', label: '设置', icon: 'settings' },
    { id: 'theme', label: '主题', icon: 'palette' },
    { id: 'language', label: '语言', icon: 'globe' },
    { id: 'dramaConfig', label: '追剧配置', icon: 'tv' },
    { id: 'musicConfig', label: '音乐配置', icon: 'music' },
    { id: 'novelConfig', label: '小说配置', icon: 'book' },
    { id: 'timer', label: '定时关闭', icon: 'timer' },
    { id: 'backup', label: '备份与恢复', icon: 'archive' },
    { id: 'about', label: '关于', icon: 'info', value: APP_VERSION_TAG },
];

/** 设置抽屉内容：抽屉的滑入、遮罩与边缘手势交给 react-native-drawer-layout（与 MusicFree 同款） */
export type SettingsMenuId = SubPageId;

export function SettingsDrawer({ onSelect }: { onSelect: (id: SettingsMenuId) => void }) {
    const p = usePalette();

    return (
        <View style={[styles.panel, { backgroundColor: sheetBgOf(p) }]}>
            <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
                <View style={[styles.brand, { borderBottomColor: p.line }]}>
                    <Image source={IMG.appIconV2} style={styles.logo} resizeMode="cover" />
                    <View style={{ marginLeft: 11 }}>
                        <T size={21} weight={900} style={{ fontStyle: 'italic', letterSpacing: -0.4 }}>MeFly</T>
                        <T size={11} color={p.muted} style={{ marginTop: 1 }}>{APP_VERSION_LABEL}</T>
                    </View>
                </View>

                <View style={{ paddingHorizontal: 10, paddingTop: 10, flex: 1 }}>
                    {MENU.map((item, idx) => (
                        <View key={item.id}>
                            {idx === 3 ? (
                                <View style={[styles.groupHead, { borderTopColor: p.line }]}>
                                    <T size={10.5} weight={800} color={p.faint} style={{ letterSpacing: 1 }}>源配置</T>
                                </View>
                            ) : idx === 6 ? (
                                <View style={[styles.sep, { backgroundColor: p.line }]} />
                            ) : null}
                            <Pressable
                                onPress={() => onSelect(item.id)}
                                style={({ pressed }) => [
                                    styles.row,
                                    pressed && { backgroundColor: p.surface2 },
                                ]}
                            >
                                <View style={[styles.rowIcon, { backgroundColor: p.surface2 }]}>
                                    <Icon name={item.icon} size={18} color={p.ink2} />
                                </View>
                                <T size={14.5} weight="600" style={{ flex: 1, marginLeft: 12 }}>{item.label}</T>
                                {item.value ? (
                                    <T size={11.5} weight="600" color={p.muted} style={{ marginRight: 6 }}>{item.value}</T>
                                ) : null}
                                <Icon name="next" size={15} color={p.faint} />
                            </Pressable>
                        </View>
                    ))}
                </View>

                <View style={{ paddingHorizontal: 20, paddingBottom: 10 }}>
                    <T size={11} color={p.faint}>MeFly · 为日常而做</T>
                </View>
            </SafeAreaView>
        </View>
    );
}

const styles = StyleSheet.create({
    panel: {
        flex: 1,
        height: '100%',
    },
    brand: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingTop: 16,
        paddingBottom: 16,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    logo: { width: 48, height: 48, borderRadius: 14 },
    groupHead: {
        marginTop: 6,
        paddingTop: 14,
        paddingHorizontal: 10,
        paddingBottom: 4,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    sep: {
        height: StyleSheet.hairlineWidth,
        marginTop: 6,
        marginBottom: 4,
        marginHorizontal: 10,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 11,
        borderRadius: 16,
    },
    rowIcon: {
        width: 34,
        height: 34,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
});