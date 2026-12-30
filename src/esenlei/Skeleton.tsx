import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';

import { usePalette } from './theme';

function useShimmer() {
    const v = useRef(new Animated.Value(0)).current;
    useEffect(() => {
        const loop = Animated.loop(
            Animated.timing(v, {
                toValue: 1,
                duration: 1100,
                easing: Easing.linear,
                useNativeDriver: true,
            }),
        );
        loop.start();
        return () => loop.stop();
    }, [v]);
    return v;
}

function Bone({
    width,
    height,
    radius = 12,
    style,
    shimmer,
}: {
    width?: number | `${number}%`;
    height: number;
    radius?: number;
    style?: any;
    shimmer: Animated.Value;
}) {
    const p = usePalette();
    const base = p.mode === 'dark' ? 'rgba(255,255,255,0.07)' : 'rgba(17,17,17,0.065)';
    const hi = p.mode === 'dark' ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.58)';
    const translateX = shimmer.interpolate({ inputRange: [0, 1], outputRange: [-140, 260] });
    return (
        <View style={[{ width, height, borderRadius: radius, backgroundColor: base, overflow: 'hidden' }, style]}>
            <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX }] }]}>
                <LinearGradient
                    colors={['transparent', hi, 'transparent']}
                    start={{ x: 0, y: 0.5 }}
                    end={{ x: 1, y: 0.5 }}
                    style={StyleSheet.absoluteFill}
                />
            </Animated.View>
        </View>
    );
}

/** 与追剧/书影三列海报墙同布局的骨架屏，卡片比例与真实内容一致 */
export function SkeletonGrid({
    count = 9,
    columns = 3,
}: {
    count?: number;
    columns?: number;
    imageRatio?: number;
}) {
    const shimmer = useShimmer();
    const { width: winWidth } = useWindowDimensions();
    const gap = 10;
    const cellW = Math.floor((winWidth - 36 - gap * (columns - 1)) / columns);
    return (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
            {Array.from({ length: count }).map((_, i) => (
                <View key={i} style={{ width: cellW }}>
                    <Bone width={cellW} height={Math.round(cellW / 0.72)} radius={15} shimmer={shimmer} />
                    <Bone width={Math.round(cellW * 0.78)} height={12} radius={6} shimmer={shimmer} style={{ marginTop: 8 }} />
                    <Bone width={Math.round(cellW * 0.48)} height={10} radius={5} shimmer={shimmer} style={{ marginTop: 6 }} />
                </View>
            ))}
        </View>
    );
}

/** 列表/搜索结果的骨架屏 */
export function SkeletonRows({ count = 3 }: { count?: number }) {
    const shimmer = useShimmer();
    const p = usePalette();
    return (
        <View style={{ gap: 10 }}>
            {Array.from({ length: count }).map((_, i) => (
                <View
                    key={i}
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        padding: 14,
                        borderRadius: 18,
                        backgroundColor: p.card,
                        borderWidth: 1,
                        borderColor: p.cardBorder ?? p.line,
                    }}
                >
                    <Bone width={54} height={54} radius={14} shimmer={shimmer} />
                    <View style={{ flex: 1, marginLeft: 12 }}>
                        <Bone width="72%" height={14} radius={7} shimmer={shimmer} />
                        <Bone width="46%" height={11} radius={6} shimmer={shimmer} style={{ marginTop: 9 }} />
                    </View>
                </View>
            ))}
        </View>
    );
}

/** 横条骨架（搜索框/按钮占位） */
export function SkeletonBar({ height = 44, radius = 14 }: { height?: number; radius?: number }) {
    const shimmer = useShimmer();
    return <Bone width="100%" height={height} radius={radius} shimmer={shimmer} />;
}

/** 首页/分组卡片骨架 */
export function SkeletonCard({ height = 110 }: { height?: number }) {
    const shimmer = useShimmer();
    return <Bone width="100%" height={height} radius={20} shimmer={shimmer} />;
}