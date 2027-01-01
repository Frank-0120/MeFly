import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaybackState, player, useCurrentMusic, usePlaybackState, useProgress } from '@/core/player';
import { Icon } from '@/esenlei/icons';
import { accentForeground, shadowFor, usePalette } from '@/esenlei/theme';
import { T } from '@/esenlei/ui';

/** 音乐页底部悬浮迷你播放器：随主题材质换肤，主导航页与二级页共用 */
export function MusicMiniPlayer({ overlay }: { overlay: boolean }) {
    const p = usePalette();
    const insets = useSafeAreaInsets();
    const nav = useNavigation<any>();
    const current = useCurrentMusic();
    const playback = usePlaybackState();
    const progress = useProgress();
    const isPlaying = playback === PlaybackState.Playing;
    const ratio = progress.duration > 0 ? Math.min(1, Math.max(0, progress.position / progress.duration)) : 0;
    const isFrosted = p.themeId === 'frosted';
    const isGlass = p.themeId === 'frosted' || p.themeId === 'lightglass' || p.themeId === 'grayglass';

    return (
        <View style={[styles.miniWrap, { bottom: overlay ? insets.bottom + 16 : insets.bottom + 82 }]} pointerEvents="box-none">
            <View
                style={[
                    styles.mini,
                    {
                        borderWidth: 1,
                        borderColor: p.cardBorder ?? p.line,
                        backgroundColor: isGlass ? 'transparent' : p.card,
                        ...(isFrosted
                            ? { boxShadow: '0 12px 26px rgba(2,14,28,0.34), inset 0 1px 0 rgba(255,255,255,0.22)' }
                            : shadowFor(p)),
                    },
                ]}
            >
                {isGlass ? (
                    <LinearGradient
                        colors={
                            isFrosted
                                ? ['rgba(45,66,90,0.94)', 'rgba(30,48,70,0.94)']
                                : p.themeId === 'lightglass'
                                  ? ['rgba(250,253,255,0.96)', 'rgba(230,242,249,0.94)']
                                  : ['rgba(255,255,255,0.64)', 'rgba(255,255,255,0.46)']
                        }
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={[StyleSheet.absoluteFill, { borderRadius: 26 }]}
                        pointerEvents="none"
                    />
                ) : null}
                <Pressable style={styles.miniInfo} onPress={() => nav.navigate(current ? 'MusicDetail' : 'SearchPage')}>
                    {current?.artwork ? (
                        <Image source={{ uri: current.artwork }} style={styles.miniCover} />
                    ) : (
                        <LinearGradient
                            colors={[p.accent, p.accent2]}
                            style={[styles.miniCover, { alignItems: 'center', justifyContent: 'center' }]}
                        >
                            <Icon name="music" size={20} color={accentForeground(p)} />
                        </LinearGradient>
                    )}
                    <View style={{ flex: 1, marginLeft: 11 }}>
                        <T size={14} weight="800" color={isFrosted ? '#F7FBFE' : p.ink} numberOfLines={1}>
                            {current?.title || '还没有播放'}
                        </T>
                        <T
                            size={11.5}
                            color={isFrosted ? 'rgba(238,247,253,0.72)' : p.ink2}
                            numberOfLines={1}
                            style={{ marginTop: 2 }}
                        >
                            {current ? current.artist || '未知歌手' : '搜索一首喜欢的歌开始'}
                        </T>
                    </View>
                </Pressable>
                <Pressable
                    onPress={() => {
                        if (current) void player.togglePlayback().catch(() => {});
                        else nav.navigate('SearchPage');
                    }}
                    style={[
                        styles.miniPlay,
                        {
                            backgroundColor: isFrosted
                                ? 'rgba(250,253,255,0.95)'
                                : p.themeId === 'lightglass'
                                  ? '#0E3A47'
                                  : p.themeId === 'minimal'
                                    ? '#FFFFFF'
                                    : p.accent,
                        },
                    ]}
                >
                    <Icon
                        name={isPlaying ? 'pause' : 'play'}
                        size={19}
                        color={
                            isFrosted
                                ? '#102A43'
                                : p.themeId === 'lightglass'
                                  ? '#F6FBFD'
                                  : p.themeId === 'minimal'
                                    ? '#111111'
                                    : accentForeground(p)
                        }
                        strokeWidth={2.2}
                    />
                </Pressable>
                <Pressable
                    onPress={() => {
                        if (current) void player.skipToNext().catch(() => {});
                    }}
                    style={styles.miniNext}
                    hitSlop={8}
                >
                    <Icon name="nexttrack" size={18} color={isFrosted ? '#F4F9FC' : p.ink2} strokeWidth={2} />
                </Pressable>
                <View style={[styles.miniTrack, { backgroundColor: isFrosted ? 'rgba(255,255,255,0.22)' : p.line }]}>
                    <View
                        style={[
                            styles.miniFill,
                            {
                                width: `${Math.round(ratio * 100)}%`,
                                backgroundColor: isFrosted ? '#F5FAFD' : p.themeId === 'minimal' ? '#111111' : p.accent,
                            },
                        ]}
                    />
                </View>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    miniWrap: { position: 'absolute', left: 14, right: 14 },
    mini: {
        borderRadius: 26,
        padding: 12,
        flexDirection: 'row',
        alignItems: 'center',
        overflow: 'hidden',
        shadowColor: '#12141F',
        shadowOpacity: 0.34,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
        elevation: 9,
    },
    miniInfo: { flex: 1, flexDirection: 'row', alignItems: 'center' },
    miniCover: { width: 44, height: 44, borderRadius: 22 },
    miniPlay: {
        width: 38,
        height: 38,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 8,
    },
    miniNext: { marginLeft: 10, marginRight: 4 },
    miniTrack: {
        position: 'absolute',
        left: 24,
        right: 24,
        bottom: 5,
        height: 2,
        borderRadius: 1,
        overflow: 'hidden',
    },
    miniFill: { height: 2 },
});
