import { useEffect, useState } from 'react';
import { AppState, Modal, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { checkStorageReadAccess, requestStorageWriteAccess } from '@/infra/permission';

import { countAlbumItems, listNotes } from '../db';
import { Icon } from '../icons';
import { C, R, shadow } from '../theme';
import { RoundButton, T } from '../ui';

import type { ToolboxId } from './HomeScreen';

export type ModuleTabId = 'album' | 'notes' | 'music' | 'library';

const MODULE_LABEL: Record<ModuleTabId, string> = {
    album: '相册',
    notes: '笔记',
    music: '音乐',
    library: '书影',
};
const TOOLBOX_LABEL: Record<ToolboxId, string> = {
    album: '相册',
    notes: '笔记',
    music: '音乐',
    drama: '追剧',
    library: '书影',
    dev: '我的开发',
    novel: '看小说',
    watermark: '视频解析',
};

export function SettingsScreen({
    visible,
    onClose,
    bottomTabs,
    toolbox,
    onChangeBottomTabs,
    onChangeToolbox,
}: {
    visible: boolean;
    onClose: () => void;
    bottomTabs: ModuleTabId[];
    toolbox: ToolboxId[];
    onChangeBottomTabs: (v: ModuleTabId[]) => void;
    onChangeToolbox: (v: ToolboxId[]) => void;
}) {
    const notesCount = listNotes().length;
    const albumCount = countAlbumItems(null);
    const [storagePerm, setStoragePerm] = useState<'granted' | 'denied' | 'blocked'>('denied');
    useEffect(() => {
        if (!visible) return;
        let mounted = true;
        const refresh = () => {
            checkStorageReadAccess()
                .then(s => {
                    if (mounted) setStoragePerm(s);
                })
                .catch(() => undefined);
        };
        refresh();
        const sub = AppState.addEventListener('change', s => {
            if (s === 'active') refresh();
        });
        return () => {
            mounted = false;
            sub.remove();
        };
    }, [visible]);
    const askStoragePermission = () => {
        requestStorageWriteAccess()
            .then(s => setStoragePerm(s))
            .catch(() => undefined);
    };
    const toggleTab = (id: ModuleTabId) => {
        if (bottomTabs.includes(id)) {
            if (bottomTabs.length <= 1) return;
            onChangeBottomTabs(bottomTabs.filter(x => x !== id));
        } else if (bottomTabs.length < 4) {
            onChangeBottomTabs([...bottomTabs, id]);
        }
    };
    const toggleTool = (id: ToolboxId) => {
        if (toolbox.includes(id)) {
            if (toolbox.length <= 1) return;
            onChangeToolbox(toolbox.filter(x => x !== id));
        } else if (toolbox.length < 5) {
            onChangeToolbox([...toolbox, id]);
        }
    };
    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
                <View style={styles.top}>
                    <RoundButton icon="back" onPress={onClose} />
                    <T size={18} weight="800" style={{ flex: 1, textAlign: 'center' }}>设置</T>
                    <View style={{ width: 38 }} />
                </View>
                <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 36 }} showsVerticalScrollIndicator={false}>
                    <T size={11.5} weight="700" color={C.muted} style={styles.groupTitle}>外观与导航</T>
                    <View style={styles.group}>
                        <SettingRow icon="star" title="主题外观" desc="后续支持深色 / 跟随系统" value="浅色" />
                        <SettingRow icon="home" title="底部导航" desc="首页固定 + 最多 4 个模块（共 5 格）" value={`${bottomTabs.length + 1} 个`} />
                        <View style={styles.subBox}>
                            {(Object.keys(MODULE_LABEL) as ModuleTabId[]).map(id => (
                                <View key={id} style={styles.toggleRow}>
                                    <T size={13.5} weight="600">{MODULE_LABEL[id]}</T>
                                    <Switch
                                        value={bottomTabs.includes(id)}
                                        onValueChange={() => toggleTab(id)}
                                        trackColor={{ true: C.accent, false: C.line2 }}
                                        thumbColor={C.white}
                                    />
                                </View>
                            ))}
                        </View>
                        <SettingRow icon="library" title="我的工具箱" desc="首页大图标坞，支持横向滚动；以后新模块接在后面" value={`${toolbox.length} 个`} />
                        <View style={styles.subBox}>
                            {(Object.keys(TOOLBOX_LABEL) as ToolboxId[]).map(id => (
                                <View key={id} style={styles.toggleRow}>
                                    <T size={13.5} weight="600">{TOOLBOX_LABEL[id]}</T>
                                    <Switch
                                        value={toolbox.includes(id)}
                                        onValueChange={() => toggleTool(id)}
                                        trackColor={{ true: C.accent, false: C.line2 }}
                                        thumbColor={C.white}
                                    />
                                </View>
                            ))}
                        </View>
                        <SettingRow icon="folder" title="全部模块" desc="新增模块会自动出现在这里" value="相册 / 笔记 / 音乐 / 书影" last />
                    </View>

                    <T size={11.5} weight="700" color={C.muted} style={styles.groupTitle}>音乐与数据</T>
                    <View style={styles.group}>
                        <SettingRow icon="music" title="下载目录" desc="公共目录 Music/EsenLei/" value="Music/EsenLei/" />
                        <SettingRow
                            icon="folder"
                            title="下载目录权限"
                            desc="写入公共目录需要「所有文件访问」授权"
                            value={storagePerm === 'granted' ? '已授权' : '点击去授权'}
                            onPress={storagePerm === 'granted' ? undefined : askStoragePermission}
                        />
                        <SettingRow icon="heart" title="默认音质" desc="按插件支持回退" value="高品质" />
                        <SettingRow icon="album" title="本地存储" desc={`照片 ${albumCount} 项 · 笔记 ${notesCount} 条，均在本机`} value="仅本机" last />
                    </View>

                    <T size={11.5} weight="700" color={C.muted} style={styles.groupTitle}>关于</T>
                    <View style={styles.group}>
                        <SettingRow icon="note" title="EsenLei" desc="个人自用 Android 工具箱" value="1.0.3" last />
                    </View>
                    <View style={styles.tip}>
                        <T size={13} weight="700">以后加新模块怎么办？</T>
                        <T size={11.5} color={C.muted} style={{ marginTop: 4, lineHeight: 18 }}>
                            新模块会接在「我的工具箱」右侧，在工具箱上左滑即可看到并点击；想常驻底部，到上方「底部导航」里打开即可。升级版本会保留已有数据。
                        </T>
                    </View>
                </ScrollView>
            </SafeAreaView>
        </Modal>
    );
}

function SettingRow({
    icon,
    title,
    desc,
    value,
    last,
    onPress,
}: {
    icon: any;
    title: string;
    desc?: string;
    value?: string;
    last?: boolean;
    onPress?: () => void;
}) {
    return (
        <Pressable onPress={onPress} disabled={!onPress} style={[styles.row, !last && styles.rowBorder]}>
            <View style={styles.rowIcon}><Icon name={icon} size={18} color={C.ink2} /></View>
            <View style={{ flex: 1 }}>
                <T size={14.5} weight="700">{title}</T>
                {desc ? <T size={11} color={C.muted} style={{ marginTop: 2 }}>{desc}</T> : null}
            </View>
            {value ? (
                <T
                    size={11.5}
                    weight={onPress ? '700' : '400'}
                    color={onPress ? C.accentInk : C.muted}
                    style={{ maxWidth: 150, textAlign: 'right' }}
                    numberOfLines={2}
                >
                    {value}
                </T>
            ) : null}
        </Pressable>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: C.bg },
    top: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 10,
    },
    groupTitle: { marginTop: 14, marginBottom: 7, marginLeft: 4, letterSpacing: 0.3 },
    group: {
        backgroundColor: C.card,
        borderRadius: R.lg,
        paddingHorizontal: 12,
        ...shadow,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingVertical: 12,
    },
    rowBorder: { borderBottomWidth: 1, borderBottomColor: C.line },
    rowIcon: {
        width: 34,
        height: 34,
        borderRadius: 11,
        backgroundColor: C.bg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    subBox: {
        backgroundColor: C.bg,
        borderRadius: 13,
        paddingHorizontal: 12,
        paddingVertical: 4,
        marginBottom: 10,
    },
    toggleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 4,
    },
    tip: {
        marginTop: 16,
        backgroundColor: C.accentSoft,
        borderRadius: R.lg,
        padding: 15,
    },
});