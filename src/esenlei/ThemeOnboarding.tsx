import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
    Animated,
    Easing,
    Image,
    PanResponder,
    Pressable,
    StyleSheet,
    Text as RNText,
    useWindowDimensions,
    View,
    type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Stop, Text as SvgText } from 'react-native-svg';

import { useLang } from './i18n';
import { Icon } from './icons';
import {
    ONBOARDING_META,
    ONBOARDING_THEME_IDS,
    THEME_DEFS,
    type OnboardingThemeId,
    type ThemeId,
} from './theme';

const COUNT = ONBOARDING_THEME_IDS.length;
/** 虚拟循环槽位起点：取足够大的整数，向左向右都能一直滑 */
const INITIAL_SLOT = 5;

const EN_META: Record<OnboardingThemeId, { name: string; desc: string }> = {
    minimal: { name: 'Minimal', desc: 'Clean whitespace · Monochrome icons · Content speaks' },
    frosted: { name: 'Frosted Glass', desc: 'Frosted glass · Light through layers · Floating cards' },
    fog: { name: 'Fog Grey', desc: 'Tone-on-tone emboss · Soft top-left light · Tactile' },
    dusk: { name: 'Dusk Diffusion', desc: 'Soft warm gradients · Bright color · Lively' },
};

function themeAt(slot: number) {
    return ONBOARDING_THEME_IDS[((slot % COUNT) + COUNT) % COUNT]!;
}

function OnboardingWordmark() {
    const id = `ob-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
    const width = 104;
    const height = 36;
    const stops = ['#FFD36E', '#FFA07F', '#EE93B2', '#B9AEFF'];
    return (
        <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            <Defs>
                <SvgLinearGradient id={id} x1="0" y1="0" x2={width} y2="0" gradientUnits="userSpaceOnUse">
                    {stops.map((c, i) => (
                        <Stop key={c} offset={`${(i / (stops.length - 1)) * 100}%`} stopColor={c} />
                    ))}
                </SvgLinearGradient>
            </Defs>
            <SvgText
                x={0}
                y={28}
                fill={`url(#${id})`}
                fontFamily="sans-serif"
                fontSize={28}
                fontWeight="900"
                fontStyle="italic"
            >
                MeFly
            </SvgText>
        </Svg>
    );
}

/**
 * 首次主题选择页（方案 B 滚轮）：
 * 4 套固定循环 minimal → frosted → fog → dusk，默认下标 1（磨砂玻璃）。
 * 用绝对虚拟槽位 + 连续 pos 驱动整条轨道，切换时不再重置位移，因此不会闪烁；
 * 五张手机始终围绕当前槽位渲染，只加载 5 张预览图也能无限循环。
 */
export function ThemeOnboarding({ onDone }: { onDone: (id: ThemeId) => void }) {
    const { width, height } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const { tr } = useLang();
    // 手机高度约占屏高 41%，给标题、主题名、按钮留足呼吸空间，避免主题名被手机遮挡
    const scaleW = Math.max(0.56, Math.min(0.98, width / 430, (height * 0.408) / 538));
    const phoneW = Math.round(258 * scaleW);
    const phoneH = Math.round(538 * scaleW);
    const innerW = Math.round(240 * scaleW);
    const innerH = Math.round(520 * scaleW);
    const step = Math.round(272 * scaleW);

    const [slot, setSlot] = useState(INITIAL_SLOT);
    const slotRef = useRef(INITIAL_SLOT);
    slotRef.current = slot;
    const stageTopRef = useRef(0);
    const stageHRef = useRef(Math.round(height * 0.5));
    const [stageBox, setStageBox] = useState({ top: 0, h: Math.round(height * 0.5) });
    const animatingRef = useRef(false);
    const enteredRef = useRef(false);
    const dragAnchorRef = useRef(INITIAL_SLOT);
    const posRef = useRef(INITIAL_SLOT * step);

    // 轨道绝对位置（单位 px）：初始槽位在中心，切换和拖拽都只连续移动，不归零
    const pos = useRef(new Animated.Value(INITIAL_SLOT * step)).current;
    const intro = useRef(new Animated.Value(0)).current;
    const enter = useRef(new Animated.Value(0)).current;
    const btnScale = useRef(new Animated.Value(1)).current;
    const btnDim = useRef(new Animated.Value(0)).current;

    useEffect(() => {
        const id = pos.addListener(({ value }) => {
            posRef.current = value;
        });
        return () => pos.removeListener(id);
    }, [pos]);

    useEffect(() => {
        Animated.timing(intro, {
            toValue: 1,
            duration: 560,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start();
    }, [intro]);

    // 尺寸变化（极少数情况）时把轨道对齐到当前槽位
    useEffect(() => {
        pos.setValue(slotRef.current * step);
    }, [pos, step]);

    const settleTo = (target: number, duration = 460) => {
        animatingRef.current = true;
        const finish = () => {
            animatingRef.current = false;
            setSlot(target);
            slotRef.current = target;
        };
        Animated.timing(pos, {
            toValue: target * step,
            duration,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
        }).start(finish);
    };

    const goTo = (delta: number) => {
        if (animatingRef.current || enteredRef.current || delta === 0) return;
        settleTo(slotRef.current + delta);
    };

    const goToRef = useRef(goTo);
    goToRef.current = goTo;
    const stepRef = useRef(step);
    stepRef.current = step;

    const pan = useMemo(
        () =>
            PanResponder.create({
                onMoveShouldSetPanResponder: (_evt, g) =>
                    !enteredRef.current &&
                    !animatingRef.current &&
                    Math.abs(g.dx) > 8 &&
                    Math.abs(g.dx) > Math.abs(g.dy),
                onPanResponderGrant: () => {
                    pos.stopAnimation(value => {
                        posRef.current = value;
                        dragAnchorRef.current = Math.round(value / stepRef.current);
                    });
                },
                onPanResponderMove: (_evt, g) => {
                    if (enteredRef.current) return;
                    const s = stepRef.current;
                    const max = s * 1.12;
                    const limited = Math.max(-max, Math.min(max, g.dx));
                    pos.setValue(dragAnchorRef.current * s + limited);
                },
                onPanResponderRelease: (_evt, g) => {
                    if (enteredRef.current) return;
                    const s = stepRef.current;
                    const anchor = dragAnchorRef.current;
                    const far = Math.abs(g.dx) > s * 0.34;
                    const fast = Math.abs(g.vx) > 0.32 && Math.abs(g.dx) > 10;
                    let target = anchor;
                    if (g.dx < 0 && (far || fast)) target = anchor + 1;
                    else if (g.dx > 0 && (far || fast)) target = anchor - 1;
                    settleTo(target, target === anchor ? 320 : 460);
                },
                onPanResponderTerminate: () => {
                    if (enteredRef.current) return;
                    settleTo(dragAnchorRef.current, 320);
                },
            }),
        // pos 与 settleTo 在组件生命周期内稳定
         
        [pos],
    );

    const activeId = themeAt(slot);
    const activeIndex = ((slot % COUNT) + COUNT) % COUNT;
    const def = THEME_DEFS[activeId];
    const meta = ONBOARDING_META[activeId];
    const enMeta = EN_META[activeId];
    const displayName = tr(def.name, enMeta.name);

    const screenH = height;
    // 进入动画：把中心手机放大到内屏铺满全屏；同时把手机中心移到全屏中心
    const targetScale = Math.max(width / innerW, screenH / innerH) + 0.015;
    const stageCenterY = stageBox.top + stageBox.h / 2;
    const targetTy = screenH / 2 - stageCenterY;

    const stageAnim = useMemo(
        () => ({
            transform: [
                {
                    translateY: Animated.multiply(enter, targetTy),
                },
                {
                    scale: Animated.add(
                        1,
                        Animated.multiply(enter, targetScale - 1),
                    ),
                },
            ],
        }),
        [enter, targetScale, targetTy],
    );

    const uiOpacity = enter.interpolate({ inputRange: [0, 0.42], outputRange: [1, 0], extrapolate: 'clamp' });
    const frameOpacity = enter.interpolate({ inputRange: [0.15, 0.78], outputRange: [1, 0], extrapolate: 'clamp' });
    const bgOpacity = enter.interpolate({ inputRange: [0.55, 1], outputRange: [1, 0], extrapolate: 'clamp' });
    const introScale = intro.interpolate({ inputRange: [0, 1], outputRange: [0.975, 1] });
    const introTy = intro.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });

    const onEnter = () => {
        if (enteredRef.current || animatingRef.current) return;
        enteredRef.current = true;
        Animated.timing(enter, {
            toValue: 1,
            duration: 920,
            easing: Easing.inOut(Easing.cubic),
            useNativeDriver: true,
        }).start(() => {
            onDone(activeId);
        });
    };

    const onStageLayout = (e: LayoutChangeEvent) => {
        const { y, height: h } = e.nativeEvent.layout;
        stageTopRef.current = y;
        stageHRef.current = h;
        setStageBox(prev => (Math.abs(prev.top - y) > 0.5 || Math.abs(prev.h - h) > 0.5 ? { top: y, h } : prev));
    };

    const titleStyle = {
        transform: [{ translateY: introTy }],
    };

    // 只渲染当前槽位前后各两张：虚拟槽位连续，切换时保留的槽位 key 不变、位移连续
    const visibleSlots = [slot - 2, slot - 1, slot, slot + 1, slot + 2];

    return (
        <View style={styles.root}>
            {/* 深色底：linear 180deg #1B2A4B → #101A2F → #05070C */}
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: bgOpacity }]}>
                <LinearGradient
                    colors={['#1D2E54', '#111C33', '#05070C']}
                    locations={[0, 0.52, 1]}
                    start={{ x: 0.5, y: 0 }}
                    end={{ x: 0.5, y: 1 }}
                    style={StyleSheet.absoluteFill}
                />
                <View pointerEvents="none" style={[styles.glow, { top: -70, right: -90, backgroundColor: '#3E5D9A', opacity: 0.24 }]} />
                <View pointerEvents="none" style={[styles.glow, { top: height * 0.32, left: -130, backgroundColor: '#5B3E8C', opacity: 0.15 }]} />
                <LinearGradient
                    colors={['transparent', 'rgba(4,7,13,0.58)']}
                    pointerEvents="none"
                    style={styles.vignette}
                />
            </Animated.View>

            <Animated.View
                style={[
                    styles.content,
                    {
                        paddingTop: insets.top + 6,
                        paddingBottom: Math.max(insets.bottom + 8, 16),
                        opacity: intro,
                        transform: [{ scale: introScale }],
                    },
                ]}
            >
                {/* 顶区（淡出组） */}
                <Animated.View style={{ opacity: uiOpacity }}>
                    <View style={styles.topRow}>
                        <OnboardingWordmark />
                        <View style={styles.swipePill}>
                            <RNText style={styles.swipePillText}>{tr('左右滑动 · 切换主题', 'Swipe · Switch theme')}</RNText>
                        </View>
                    </View>
                    <Animated.View style={[{ paddingHorizontal: 24, marginTop: 10 }, titleStyle]}>
                        <RNText style={styles.eyebrow}>WELCOME TO MEFLY</RNText>
                        <RNText style={styles.title}>{tr('选一套，第一眼就喜欢', 'Pick one you love at first sight')}</RNText>
                        <RNText style={styles.subtitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.86}>
                            {tr(
                                '每套都是完整全局主题，之后随时都能换。',
                                'Complete global themes. Switch anytime.',
                            )}
                        </RNText>
                    </Animated.View>
                </Animated.View>

                {/* 手机轮播舞台 */}
                <View style={styles.stage} onLayout={onStageLayout} {...pan.panHandlers}>
                    <Animated.View style={[styles.stageInner, stageAnim]}>
                        {visibleSlots.map(s => {
                            const id = themeAt(s);
                            const m = ONBOARDING_META[id];
                            const offsetPx = Animated.subtract(s * step, pos);
                            const t = Animated.divide(offsetPx, step);
                            const translateY = t.interpolate({
                                inputRange: [-2, -1, 0, 1, 2],
                                outputRange: [14, 14, 0, 14, 14],
                                extrapolate: 'clamp',
                            });
                            const scale = t.interpolate({
                                inputRange: [-2, -1, 0, 1, 2],
                                outputRange: [0.86, 0.86, 1, 0.86, 0.86],
                                extrapolate: 'clamp',
                            });
                            const opacity = t.interpolate({
                                inputRange: [-2, -1, 0, 1, 2],
                                outputRange: [0, 0.5, 1, 0.5, 0],
                                extrapolate: 'clamp',
                            });
                            const dim = t.interpolate({
                                inputRange: [-2, -1, 0, 1, 2],
                                outputRange: [0.5, 0.47, 0, 0.47, 0.5],
                                extrapolate: 'clamp',
                            });
                            const isCenter = s === slot;
                            const isNeighbor = s === slot - 1 || s === slot + 1;
                            return (
                                <Animated.View
                                    key={s}
                                    style={[
                                        styles.phoneSlot,
                                        {
                                            width: phoneW,
                                            height: phoneH,
                                            marginLeft: -phoneW / 2,
                                            marginTop: -phoneH / 2,
                                            zIndex: isCenter ? 10 : 5,
                                            opacity,
                                            transform: [{ translateX: offsetPx }, { translateY }, { scale }],
                                        },
                                    ]}
                                >
                                    <Pressable
                                        disabled={!isNeighbor || enteredRef.current}
                                        onPress={() => goTo(s < slot ? -1 : 1)}
                                        style={{ width: '100%', height: '100%' }}
                                    >
                                        {/* 深色金属渐变边框 */}
                                        <LinearGradient
                                            colors={['#535C6B', '#1A1F28', '#3B4350', '#0B0E13']}
                                            start={{ x: 0, y: 0 }}
                                            end={{ x: 1, y: 1 }}
                                            style={[styles.phoneFrame, { borderRadius: Math.round(40 * scaleW), padding: Math.round(9 * scaleW) }]}
                                        >
                                            <View style={[styles.phoneScreen, { width: innerW, height: innerH, borderRadius: Math.round(31 * scaleW) }]}>
                                                <Image source={m.preview} style={{ width: innerW, height: innerH }} resizeMode="cover" />
                                                <View style={[styles.island, { width: Math.round(72 * scaleW), height: Math.round(19 * scaleW), borderRadius: Math.round(10 * scaleW), top: Math.round(10 * scaleW) }]} />
                                            </View>
                                        </LinearGradient>
                                        {/* 非中心与拖拽中的压暗层（中心时为 0，自然不生效） */}
                                        <Animated.View
                                            pointerEvents="none"
                                            style={[
                                                StyleSheet.absoluteFill,
                                                {
                                                    borderRadius: Math.round(40 * scaleW),
                                                    backgroundColor: '#000000',
                                                    opacity: dim,
                                                },
                                            ]}
                                        />
                                        {isCenter ? (
                                            <Animated.View
                                                pointerEvents="none"
                                                style={[
                                                    StyleSheet.absoluteFill,
                                                    {
                                                        borderRadius: Math.round(40 * scaleW),
                                                        borderWidth: 1.5,
                                                        borderColor: '#FFFFFF',
                                                        opacity: frameOpacity,
                                                    },
                                                ]}
                                            />
                                        ) : null}
                                    </Pressable>
                                </Animated.View>
                            );
                        })}
                    </Animated.View>
                </View>

                {/* 底部信息区（淡出组） */}
                <Animated.View style={{ opacity: uiOpacity }}>
                    <View style={[styles.accentLine, { backgroundColor: meta.accent[0] }]} />
                    <View style={styles.nameRow}>
                        <RNText style={styles.nameZh} numberOfLines={1}>{displayName}</RNText>
                        <RNText style={styles.nameEn} numberOfLines={1}>{meta.en}</RNText>
                    </View>
                    <RNText style={styles.descText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.88}>
                        {tr(meta.desc, enMeta.desc)}
                    </RNText>

                    <View style={styles.dots}>
                        {ONBOARDING_THEME_IDS.map((id, i) => {
                            const on = i === activeIndex;
                            return on ? (
                                <LinearGradient
                                    key={id}
                                    colors={[meta.accent[0], meta.accent[1]]}
                                    start={{ x: 0, y: 0 }}
                                    end={{ x: 1, y: 0 }}
                                    style={styles.dotActive}
                                />
                            ) : (
                                <View key={id} style={styles.dot} />
                            );
                        })}
                    </View>

                    <Animated.View style={{ transform: [{ scale: btnScale }], opacity: Animated.subtract(1, Animated.multiply(btnDim, 0.2)) }}>
                        <Pressable
                            onPressIn={() => {
                                Animated.spring(btnScale, { toValue: 0.97, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
                                Animated.timing(btnDim, { toValue: 1, duration: 100, useNativeDriver: true }).start();
                            }}
                            onPressOut={() => {
                                Animated.spring(btnScale, { toValue: 1, useNativeDriver: true, speed: 24, bounciness: 0 }).start();
                                Animated.timing(btnDim, { toValue: 0, duration: 140, useNativeDriver: true }).start();
                            }}
                            onPress={onEnter}
                            accessibilityRole="button"
                            accessibilityLabel={tr(`用「${displayName}」进入`, `Enter with "${displayName}"`)}
                            style={styles.enterBtn}
                        >
                            <RNText style={styles.enterText}>
                                {tr(`用「${displayName}」进入`, `Enter with "${displayName}"`)}
                            </RNText>
                            <View style={styles.enterArrow}>
                                <Icon name="next" size={18} color="#FFFFFF" strokeWidth={2.4} />
                            </View>
                        </Pressable>
                    </Animated.View>
                    <RNText style={styles.hint}>
                        {tr('左右滑动看下一套 · 选好后保存在这台设备上', 'Swipe for the next one · Saved on this device')}
                    </RNText>
                </Animated.View>
            </Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: '#0A1326', overflow: 'hidden' },
    glow: { position: 'absolute', width: 300, height: 300, borderRadius: 150 },
    vignette: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 280 },
    content: { flex: 1 },
    topRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        height: 40,
    },
    swipePill: {
        borderRadius: 999,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.20)',
        backgroundColor: 'rgba(255,255,255,0.06)',
        paddingHorizontal: 11,
        paddingVertical: 5,
    },
    swipePillText: { color: 'rgba(232,240,252,0.76)', fontSize: 10, fontWeight: '600' },
    eyebrow: {
        color: 'rgba(142,195,255,0.82)',
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 2.1,
        marginTop: 2,
    },
    title: {
        color: '#F5F8FE',
        fontSize: 27,
        fontWeight: '900',
        letterSpacing: -0.5,
        lineHeight: 35,
        marginTop: 6,
    },
    subtitle: {
        color: 'rgba(214,224,242,0.72)',
        fontSize: 12.5,
        lineHeight: 19,
        marginTop: 5,
    },
    stage: { flex: 1, minHeight: 250 },
    stageInner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    phoneSlot: { position: 'absolute', left: '50%', top: '50%' },
    phoneFrame: { width: '100%', height: '100%' },
    phoneScreen: { overflow: 'hidden', backgroundColor: '#0B0F16' },
    island: {
        position: 'absolute',
        alignSelf: 'center',
        backgroundColor: '#05070B',
        zIndex: 4,
    },
    accentLine: {
        alignSelf: 'center',
        width: 24,
        height: 3,
        borderRadius: 2,
        marginBottom: 9,
        opacity: 0.9,
    },
    nameRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        justifyContent: 'center',
        paddingHorizontal: 20,
        gap: 8,
    },
    nameZh: { color: '#F7FAFF', fontSize: 27, fontWeight: '900', letterSpacing: -0.4, lineHeight: 33, flexShrink: 1 },
    nameEn: { color: 'rgba(202,216,240,0.62)', fontSize: 10.5, fontWeight: '800', letterSpacing: 1.3, flexShrink: 1 },
    descText: {
        color: 'rgba(208,220,240,0.74)',
        fontSize: 12.5,
        textAlign: 'center',
        marginTop: 6,
        paddingHorizontal: 26,
    },
    dots: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        marginTop: 12,
        height: 10,
    },
    dotActive: { width: 26, height: 7, borderRadius: 999 },
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.28)' },
    enterBtn: {
        marginHorizontal: 26,
        marginTop: 14,
        height: 54,
        borderRadius: 20,
        backgroundColor: '#FFFFFF',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingLeft: 12,
    },
    enterText: { color: '#0D1630', fontSize: 15.5, fontWeight: '800', letterSpacing: 0.1 },
    enterArrow: {
        position: 'absolute',
        right: 8,
        width: 38,
        height: 38,
        borderRadius: 19,
        backgroundColor: '#0D1426',
        alignItems: 'center',
        justifyContent: 'center',
    },
    hint: {
        color: 'rgba(190,204,228,0.54)',
        fontSize: 10.5,
        textAlign: 'center',
        marginTop: 10,
    },
});