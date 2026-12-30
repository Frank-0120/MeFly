import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IMG } from './assets';
import { T } from './ui';
import { appVersionLabel } from './versionText';

/**
 * 启动页（回归确认稿）：
 * 蓝灰→深蓝对角渐变 + 白边圆角图标 + 星芒 + 斜体 MeFly + 「为日常而做」+ 进度条 + 底部版本号。
 * 纯 RN 原生视图绘制，不依赖大图解码，原生启动底色与渐变顶部接近，避免白屏 / 小方图标闪烁。
 */
export function SplashOverlay({ onDone }: { onDone?: () => void }) {
    const fade = useRef(new Animated.Value(1)).current;
    const progress = useRef(new Animated.Value(0)).current;
    const onDoneRef = useRef(onDone);
    onDoneRef.current = onDone;
    const insets = useSafeAreaInsets();
    const { width } = useWindowDimensions();
    const iconSize = Math.min(Math.max(width * 0.54, 180), 248);
    // 底部版本号避开系统导航栏（三键导航下原先会紧贴/被盖住）
    const footerBottom = Math.max(insets.bottom + 22, 40);

    useEffect(() => {
        Animated.timing(progress, {
            toValue: 1,
            duration: 1050,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
        }).start();
        const fadeAnim = Animated.sequence([
            Animated.delay(1050),
            Animated.timing(fade, {
                toValue: 0,
                duration: 300,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
            }),
        ]);
        fadeAnim.start(({ finished }) => {
            if (finished) onDoneRef.current?.();
        });
    }, [fade, progress]);

    const barWidth = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

    return (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.root, { opacity: fade }]}>
            <LinearGradient
                colors={['#B6BDC9', '#A9BEDC', '#7895BC', '#44607F', '#1E3043']}
                locations={[0, 0.22, 0.5, 0.78, 1]}
                start={{ x: 0.08, y: 0 }}
                end={{ x: 0.92, y: 1 }}
                style={StyleSheet.absoluteFill}
            />
            {/* 右上角柔光，让浅蓝区域更接近确认稿 */}
            <LinearGradient
                colors={['rgba(198,219,245,0.55)', 'rgba(198,219,245,0)']}
                start={{ x: 1, y: 0 }}
                end={{ x: 0.35, y: 0.55 }}
                style={StyleSheet.absoluteFill}
            />

            <View style={styles.center}>
                <View
                    style={[
                        styles.iconFrame,
                        {
                            width: iconSize,
                            height: iconSize,
                            borderRadius: Math.round(iconSize * 0.225),
                        },
                    ]}
                >
                    <Image
                        source={IMG.appIconV2}
                        style={{ width: '100%', height: '100%', transform: [{ scale: 1.14 }] }}
                        contentFit="cover"
                        transition={0}
                    />
                </View>

                <View style={{ width: iconSize, alignItems: 'center', marginTop: Math.round(iconSize * 0.1) }}>
                    <View style={styles.titleRow}>
                        {'MeFly'.split('').map((ch, i) => (
                            <T
                                key={`${ch}-${i}`}
                                size={Math.round(iconSize * 0.31)}
                                weight="900"
                                color={['#FFD36E', '#FFA07F', '#EE93B2', '#B9AEFF', '#8FC0FF'][i]}
                                style={{
                                    fontStyle: 'italic',
                                    letterSpacing: i === 0 ? -1 : -0.5,
                                    textShadowColor: 'rgba(20,40,70,0.35)',
                                    textShadowOffset: { width: 0, height: 3 },
                                    textShadowRadius: 8,
                                }}
                            >
                                {ch}
                            </T>
                        ))}
                    </View>
                    <T size={13} weight="600" color="rgba(255,255,255,0.88)" style={styles.tagline}>
                        为日常而做
                    </T>
                </View>

                <View style={styles.progressTrack}>
                    <Animated.View style={[styles.progressFill, { width: barWidth }]} />
                </View>
            </View>

            <View style={[styles.footer, { bottom: footerBottom }]}>
                <T size={11} weight="600" color="rgba(255,255,255,0.46)" style={{ letterSpacing: 1.6 }}>
                    {appVersionLabel()}
                </T>
            </View>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    root: { backgroundColor: '#7C98BD', zIndex: 1000, elevation: 1000 },
    center: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingBottom: 52,
    },
    iconFrame: {
        overflow: 'hidden',
        borderWidth: 3,
        borderColor: 'rgba(255,255,255,0.95)',
        backgroundColor: '#DCE7F4',
        shadowColor: '#14263B',
        shadowOpacity: 0.28,
        shadowRadius: 20,
        shadowOffset: { width: 0, height: 10 },
        elevation: 12,
    },
    titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center' },
    wordmark: {
        color: '#ECF4FD',
        fontWeight: '900',
        fontStyle: 'italic',
        letterSpacing: -1,
        textShadowColor: 'rgba(30,58,92,0.28)',
        textShadowOffset: { width: 0, height: 3 },
        textShadowRadius: 8,
    },
    tagline: { marginTop: 4, letterSpacing: 5.5 },
    progressTrack: {
        marginTop: 34,
        width: 118,
        height: 4,
        borderRadius: 2,
        backgroundColor: 'rgba(255,255,255,0.26)',
        overflow: 'hidden',
    },
    progressFill: { height: 4, borderRadius: 2, backgroundColor: '#FFFFFF' },
    footer: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 46,
        alignItems: 'center',
    },
});