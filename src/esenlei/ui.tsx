import { BlurView } from 'expo-blur';
import { ReactNode } from 'react';
import {
    Animated,
    Modal,
    Pressable,
    ScrollView,
    StyleSheet,
    Text as RNText,
    TextInput,
    TextInputProps,
    View,
    ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { tapHaptic } from './feedback';
import { useTrn } from './i18n';
import { Icon, IconName } from './icons';
import { accentForeground, R, shadowFor, sheetBgOf, usePalette, type Palette } from './theme';

export function T({
    children,
    size = 15,
    weight = '400',
    color,
    style,
    numberOfLines,
    adjustsFontSizeToFit,
    minimumFontScale,
}: {
    children: ReactNode;
    size?: number;
    weight?: '400' | '500' | '600' | '700' | '800' | '900' | number;
    color?: string;
    style?: any;
    numberOfLines?: number;
    adjustsFontSizeToFit?: boolean;
    minimumFontScale?: number;
}) {
    const p = usePalette();
    const { node } = useTrn();
    return (
        <RNText
            numberOfLines={numberOfLines}
            adjustsFontSizeToFit={adjustsFontSizeToFit}
            minimumFontScale={minimumFontScale}
            maxFontSizeMultiplier={1.2}
            style={[{ fontSize: size, fontWeight: (typeof weight === 'number' ? String(weight) : weight) as any, color: color ?? p.ink, lineHeight: size * 1.42 }, style]}
        >
            {node(children)}
        </RNText>
    );
}

/** 随页面滚动收缩的大标题：30 → 18，同时顶部毛玻璃条淡入并显示小标题 */
export function AnimatedPageTitle({
    title,
    subtitle,
    scrollY,
    right,
    left,
    center = false,
}: {
    title: string;
    subtitle?: string;
    scrollY: Animated.Value;
    right?: ReactNode;
    left?: ReactNode;
    center?: boolean;
}) {
    const p = usePalette();
    const { trn } = useTrn();
    const fontSize = scrollY.interpolate({ inputRange: [0, 70], outputRange: [30, 18], extrapolate: 'clamp' });
    const lineHeight = scrollY.interpolate({ inputRange: [0, 70], outputRange: [40, 25], extrapolate: 'clamp' });
    const opacity = scrollY.interpolate({ inputRange: [32, 58], outputRange: [1, 0], extrapolate: 'clamp' });
    const subOpacity = scrollY.interpolate({ inputRange: [12, 36], outputRange: [1, 0], extrapolate: 'clamp' });
    return (
        <View style={[s.header, { alignItems: 'center', paddingBottom: 8 }]}>
            {left ? <View style={{ marginRight: 10, alignSelf: 'flex-end', marginBottom: 1 }}>{left}</View> : null}
            <View style={{ flex: 1 }}>
                <Animated.Text
                    numberOfLines={1}
                    style={{
                        fontSize,
                        lineHeight,
                        opacity,
                        fontWeight: '800',
                        letterSpacing: -0.8,
                        color: p.ink,
                        textAlign: center ? 'center' : 'left',
                    }}
                >
                    {trn(title)}
                </Animated.Text>
                {subtitle ? (
                    <Animated.Text
                        numberOfLines={1}
                        style={{
                            fontSize: 12,
                            lineHeight: 16,
                            marginTop: 1,
                            color: p.muted,
                            opacity: subOpacity,
                            textAlign: center ? 'center' : 'left',
                        }}
                    >
                        {trn(subtitle)}
                    </Animated.Text>
                ) : null}
            </View>
            {right ? <View style={s.headerRight}>{right}</View> : null}
        </View>
    );
}

/** 滚动后出现在顶部的毛玻璃条（页面根 View 内使用）；延时淡入标题，避免和原大标题重影 */
export function GlassTopBar({ title, scrollY }: { title: string; scrollY: Animated.Value }) {
    const p = usePalette();
    const { trn } = useTrn();
    const opacity = scrollY.interpolate({ inputRange: [44, 80], outputRange: [0, 1], extrapolate: 'clamp' });
    const titleOpacity = scrollY.interpolate({ inputRange: [54, 84], outputRange: [0, 1], extrapolate: 'clamp' });
    const ty = scrollY.interpolate({ inputRange: [44, 80], outputRange: [6, 0], extrapolate: 'clamp' });
    return (
        <Animated.View pointerEvents="none" style={[s.glassBar, { opacity, borderBottomColor: p.line }]}>
            <BlurView intensity={55} tint={p.mode === 'dark' ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: p.mode === 'dark' ? 'rgba(18,18,20,0.62)' : 'rgba(255,255,255,0.62)' }]} />
            <Animated.View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', transform: [{ translateY: ty }] }}>
                <Animated.Text style={{ fontSize: 17, fontWeight: '800', color: p.ink, opacity: titleOpacity }} numberOfLines={1}>
                    {trn(title)}
                </Animated.Text>
            </Animated.View>
        </Animated.View>
    );
}

export function PageHeader({
    title,
    subtitle,
    right,
    left,
}: {
    title: string;
    subtitle?: string;
    right?: ReactNode;
    left?: ReactNode;
}) {
    const p = usePalette();
    return (
        <View style={s.header}>
            {left ? <View style={{ marginRight: 10, alignSelf: 'flex-end', marginBottom: 2 }}>{left}</View> : null}
            <View style={{ flex: 1 }}>
                <T size={30} weight="800" style={{ letterSpacing: -0.8 }}>{title}</T>
                {subtitle ? (
                    <T size={12} color={p.muted} style={{ marginTop: 3 }}>{subtitle}</T>
                ) : null}
            </View>
            {right ? <View style={s.headerRight}>{right}</View> : null}
        </View>
    );
}

export function RoundButton({
    icon,
    onPress,
    primary,
    size = 38,
    color,
    bg,
    border,
}: {
    icon: IconName;
    onPress: () => void;
    primary?: boolean;
    size?: number;
    color?: string;
    bg?: string;
    border?: boolean;
}) {
    const p = usePalette();
    return (
        <Pressable
            onPress={() => {
                tapHaptic();
                onPress();
            }}
            accessibilityRole="button"
            style={({ pressed }) => [
                s.roundBtn,
                { width: size, height: size, borderRadius: size / 2, backgroundColor: bg ?? p.card, ...shadowFor(p) },
                primary ? { backgroundColor: p.accent } : null,
                border ? { borderWidth: 1, borderColor: p.cardBorder ?? p.line } : null,
                pressed && { opacity: 0.65, transform: [{ scale: 0.94 }] },
            ]}
        >
            <Icon name={icon} size={size * 0.5} color={color ?? (primary ? accentForeground(p) : p.ink)} strokeWidth={2.2} />
        </Pressable>
    );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
    const p = usePalette();
    return <View style={[s.card, { backgroundColor: p.card, ...shadowFor(p) }, style]}>{children}</View>;
}

export function Pill({
    label,
    active,
    onPress,
    icon,
}: {
    label: string;
    active?: boolean;
    onPress?: () => void;
    icon?: IconName;
}) {
    const p = usePalette();
    return (
        <Pressable
            onPress={() => {
                tapHaptic();
                onPress?.();
            }}
            style={({ pressed }) => [
                s.pill,
                active
                    ? { backgroundColor: p.ink }
                    : { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, borderWidth: 1 },
                pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] },
            ]}
        >
            {icon ? <Icon name={icon} size={15} color={active ? p.bg : p.muted} strokeWidth={2} /> : null}
            <T size={13} weight={active ? '700' : '500'} color={active ? p.bg : p.muted}>{label}</T>
        </Pressable>
    );
}

export function EmptyState({ title, hint, icon = 'folder' }: { title: string; hint?: string; icon?: IconName }) {
    const p = usePalette();
    return (
        <View style={s.empty}>
            <View style={[s.emptyIcon, { backgroundColor: p.card, ...shadowFor(p) }]}>
                <Icon name={icon} size={28} color={p.faint} />
            </View>
            <T size={15} weight="700" color={p.muted}>{title}</T>
            {hint ? <T size={12} color={p.faint} style={{ marginTop: 4, textAlign: 'center' }}>{hint}</T> : null}
        </View>
    );
}

export function Field(props: TextInputProps) {
    const p = usePalette();
    const { trn } = useTrn();
    return (
        <TextInput
            placeholderTextColor={p.faint}
            {...props}
            placeholder={typeof props.placeholder === 'string' ? trn(props.placeholder) : props.placeholder}
            style={[
                s.input,
                { backgroundColor: p.card, borderColor: p.cardBorder ?? p.line, color: p.ink },
                props.style,
            ]}
        />
    );
}

export function Sheet({
    visible,
    onClose,
    title,
    children,
    footer,
}: {
    visible: boolean;
    onClose: () => void;
    title?: string;
    children: ReactNode;
    footer?: ReactNode;
}) {
    const p = usePalette();
    const insets = useSafeAreaInsets();
    return (
        <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
            <View style={[s.modalMask, { backgroundColor: p.scrim }]}>
                <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
                <SafeAreaView edges={[]} style={[s.sheet, { backgroundColor: sheetBgOf(p), paddingBottom: Math.max(insets.bottom, 12) }]}>
                    {title ? (
                        <View style={s.sheetHead}>
                            <T size={18} weight="800">{title}</T>
                            <RoundButton icon="close" size={34} onPress={onClose} />
                        </View>
                    ) : null}
                    {children}
                    {footer}
                </SafeAreaView>
            </View>
        </Modal>
    );
}

export function PrimaryButton({
    label,
    onPress,
    tone = 'accent',
    icon,
    disabled,
    style,
    color,
}: {
    label: string;
    onPress: () => void;
    tone?: 'accent' | 'soft' | 'danger' | 'dark';
    icon?: IconName;
    disabled?: boolean;
    style?: ViewStyle | ViewStyle[];
    color?: string;
}) {
    const p = usePalette();
    const bg =
        tone === 'danger'
            ? p.dangerSoft
            : tone === 'soft'
              ? p.card
              : tone === 'dark'
                ? p.ink
                : p.accent;
    const fg = color ?? (tone === 'danger' ? p.danger : tone === 'dark' ? p.bg : tone === 'accent' ? accentForeground(p) : p.ink);
    return (
        <Pressable
            disabled={disabled}
            onPress={() => {
                tapHaptic();
                onPress();
            }}
            style={({ pressed }) => [
                s.primaryBtn,
                { backgroundColor: bg },
                tone === 'soft' && { borderWidth: 1, borderColor: p.cardBorder ?? p.line },
                (pressed || disabled) && { opacity: 0.55, transform: [{ scale: 0.97 }] },
                style,
            ]}
        >
            {icon ? <Icon name={icon} size={17} color={fg} strokeWidth={2.1} /> : null}
            <T size={14} weight="700" color={fg}>{label}</T>
        </Pressable>
    );
}

export function Segmented<T extends string | number>({
    value,
    options,
    onChange,
}: {
    value: T;
    options: { value: T; label: string }[];
    onChange: (v: T) => void;
}) {
    const p = usePalette();
    return (
        <View style={[s.segWrap, { backgroundColor: p.surface2 }]}>
            {options.map(o => {
                const active = o.value === value;
                return (
                    <Pressable
                        key={String(o.value)}
                        onPress={() => onChange(o.value)}
                        style={[s.segItem, active && { backgroundColor: p.card, ...shadowFor(p) }]}
                    >
                        <T size={13} weight={active ? '700' : '500'} color={active ? p.ink : p.muted}>{o.label}</T>
                    </Pressable>
                );
            })}
        </View>
    );
}

export function Divider() {
    const p = usePalette();
    return <View style={{ height: 1, backgroundColor: p.line, marginVertical: 8 }} />;
}

export function ScrollBody({ children, contentStyle }: { children: ReactNode; contentStyle?: any }) {
    const p = usePalette();
    return (
        <ScrollView
            style={{ flex: 1, backgroundColor: p.screenBg }}
            contentContainerStyle={[{ paddingHorizontal: 18, paddingBottom: 28 }, contentStyle]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
        >
            {children}
        </ScrollView>
    );
}

/** 通用顶部返回栏（全屏子页用） */
export function SubHeader({
    title,
    onBack,
    right,
}: {
    title: string;
    onBack: () => void;
    right?: ReactNode;
}) {
    return (
        <View style={s.subHeader}>
            <RoundButton icon="back" onPress={onBack} />
            <T size={18} weight="800" style={{ flex: 1, marginLeft: 12 }} numberOfLines={1}>{title}</T>
            {right}
        </View>
    );
}

/** 首页功能子页返回钮：恢复 38px 原方案（与设置类子页 RoundButton 一致） */
export function HomeBackButton({ onPress }: { onPress: () => void }) {
    return <RoundButton icon="back" onPress={onPress} border />;
}

/** 首页功能子页顶部操作行：左侧返回，右侧可放页内操作；下面接 HomePageTitle */
export function HomeTopBar({ onBack, right, style }: { onBack: () => void; right?: ReactNode; style?: any }) {
    return (
        <View style={[s.homeTopBar, style]}>
            <HomeBackButton onPress={onBack} />
            {right ? <View style={s.homeTopRight}>{right}</View> : null}
        </View>
    );
}

/** 首页功能子页下放的大标题：32 / 500，左对齐，行高 40 */
export function HomePageTitle({ title, subtitle, style }: { title: string; subtitle?: string; style?: any }) {
    const p = usePalette();
    return (
        <View style={[{ paddingHorizontal: 18, paddingTop: 2, paddingBottom: 14 }, style]}>
            <T size={32} weight="500" color={p.ink} numberOfLines={1} style={{ lineHeight: 40, letterSpacing: -0.2 }}>
                {title}
            </T>
            {subtitle ? (
                <T size={12.5} color={p.muted} style={{ marginTop: 3, lineHeight: 18 }}>
                    {subtitle}
                </T>
            ) : null}
        </View>
    );
}

/** 设置页通用行 */
export function SettingRow({
    icon,
    label,
    hint,
    hintNumberOfLines,
    value,
    onPress,
    right,
    danger,
    last,
    iconBg,
    iconColor,
    badge,
}: {
    icon?: IconName;
    label: string;
    hint?: string;
    hintNumberOfLines?: number;
    value?: string;
    onPress?: () => void;
    right?: ReactNode;
    danger?: boolean;
    last?: boolean;
    iconBg?: string;
    iconColor?: string;
    badge?: string;
}) {
    const p = usePalette();
    return (
        <Pressable
            onPress={() => {
                tapHaptic();
                onPress?.();
            }}
            disabled={!onPress && !right}
            style={({ pressed }) => [
                s.setRow,
                !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: p.line },
                pressed && { opacity: 0.6 },
            ]}
        >
            {icon ? (
                <View style={[s.setIcon, { backgroundColor: iconBg ?? p.surface2 }]}>
                    <Icon name={icon} size={19} color={iconColor ?? p.ink2} />
                </View>
            ) : null}
            <View style={{ flex: 1 }}>
                <T size={15} weight="600" color={danger ? p.danger : p.ink}>{label}</T>
                {hint ? (
                    <T size={11.5} color={p.muted} numberOfLines={hintNumberOfLines} style={{ marginTop: 2 }}>
                        {hint}
                    </T>
                ) : null}
            </View>
            {badge ? (
                <View style={{ backgroundColor: p.accentSoft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, marginRight: 8 }}>
                    <T size={9.5} weight="800" color={p.accentInk}>{badge}</T>
                </View>
            ) : null}
            {value ? <T size={12.5} color={p.muted}>{value}</T> : null}
            {right ?? (onPress ? <Icon name="next" size={16} color={p.faint} /> : null)}
        </Pressable>
    );
}

/** 界面通用圆角底卡色块 */
export function tint(p: Palette, tone: keyof Palette): { bg: string; fg: string } {
    const map: Record<string, { bg: string; fg: string }> = {
        blue: { bg: p.blueSoft, fg: p.blue },
        green: { bg: p.greenSoft, fg: p.green },
        purple: { bg: p.purpleSoft, fg: p.purple },
        orange: { bg: p.orangeSoft, fg: p.orange },
        pink: { bg: p.pinkSoft, fg: p.pink },
        accent: { bg: p.accentSoft, fg: p.accentInk },
        yellow: { bg: p.accentSoft, fg: p.accentInk },
    };
    return map[tone as string] ?? { bg: p.surface2, fg: p.ink2 };
}

const s = StyleSheet.create({
    glassBar: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: 52,
        zIndex: 40,
        elevation: 20,
        borderBottomWidth: StyleSheet.hairlineWidth,
        overflow: 'hidden',
    },
    header: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        paddingHorizontal: 18,
        paddingTop: 10,
        paddingBottom: 12,
    },
    headerRight: { flexDirection: 'row', gap: 8, alignItems: 'center' },
    homeBackHit: {
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: -8,
    },
    homeBackCircle: {
        width: 30,
        height: 30,
        borderRadius: 15,
        borderWidth: 0.5,
        alignItems: 'center',
        justifyContent: 'center',
        shadowColor: '#000000',
        shadowOpacity: 0.06,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
        elevation: 1,
    },
    homeTopBar: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 18,
        paddingTop: 6,
        paddingBottom: 2,
        minHeight: 46,
    },
    homeTopRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    subHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 18,
        paddingTop: 8,
        paddingBottom: 10,
    },
    roundBtn: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    card: {
        borderRadius: R.lg,
        padding: 16,
    },
    pill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: 13,
        paddingVertical: 8,
        borderRadius: R.pill,
    },
    empty: {
        alignItems: 'center',
        paddingVertical: 46,
        paddingHorizontal: 24,
    },
    emptyIcon: {
        width: 58,
        height: 58,
        borderRadius: 29,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 12,
    },
    input: {
        borderRadius: R.md,
        borderWidth: 1,
        paddingHorizontal: 14,
        paddingVertical: 11,
        fontSize: 14,
    },
    modalMask: {
        flex: 1,
        justifyContent: 'flex-end',
    },
    sheet: {
        borderTopLeftRadius: R.xl,
        borderTopRightRadius: R.xl,
        paddingHorizontal: 18,
        paddingTop: 14,
        maxHeight: '90%',
    },
    sheetHead: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 12,
    },
    primaryBtn: {
        height: 46,
        borderRadius: 16,
        flexDirection: 'row',
        gap: 7,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 16,
    },
    segWrap: {
        flexDirection: 'row',
        borderRadius: 15,
        padding: 3,
        alignSelf: 'flex-start',
    },
    segItem: {
        paddingHorizontal: 16,
        paddingVertical: 7,
        borderRadius: 12,
    },
    setRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 13,
    },
    setIcon: {
        width: 36,
        height: 36,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
    },
});