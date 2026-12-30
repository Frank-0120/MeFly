import { ReactNode, useRef } from 'react';
import { Animated, PanResponder, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from './icons';
import { T } from './ui';

/**
 * 列表项左滑删除：
 * - 向左滑超过自身宽度一半自动删除；
 * - 未超过一半松手弹回；
 * - 删除时下方露出红色删除区（仅视觉提示，不提供点击按钮，避免和滑动冲突）。
 */
export function SwipeRow({
    children,
    onDelete,
    enabled = true,
    style,
}: {
    children: ReactNode;
    onDelete: () => void;
    enabled?: boolean;
    style?: StyleProp<ViewStyle>;
}) {
    const widthRef = useRef(0);
    const lastXRef = useRef(0);
    const tx = useRef(new Animated.Value(0)).current;
    const enabledRef = useRef(enabled);
    enabledRef.current = enabled;
    const onDeleteRef = useRef(onDelete);
    onDeleteRef.current = onDelete;
    const busyRef = useRef(false);

    const settle = (toValue: number, after?: () => void) => {
        Animated.spring(tx, {
            toValue,
            useNativeDriver: true,
            damping: 20,
            stiffness: 220,
            mass: 0.7,
        }).start(({ finished }) => {
            if (finished) after?.();
        });
    };

    const pan = useRef(
        PanResponder.create({
            onMoveShouldSetPanResponder: (_, g) =>
                enabledRef.current &&
                !busyRef.current &&
                Math.abs(g.dx) > 7 &&
                Math.abs(g.dx) > Math.abs(g.dy) * 1.25,
            onPanResponderTerminationRequest: () => false,
            onPanResponderMove: (_, g) => {
                if (!enabledRef.current) return;
                const w = widthRef.current || 300;
                const base = 0;
                const next = Math.max(-w, Math.min(0, base + g.dx));
                lastXRef.current = next;
                tx.setValue(next);
            },
            onPanResponderRelease: (_, _g) => {
                const w = widthRef.current || 300;
                if (lastXRef.current <= -w * 0.5) {
                    busyRef.current = true;
                    Animated.timing(tx, {
                        toValue: -w,
                        duration: 160,
                        useNativeDriver: true,
                    }).start(({ finished }) => {
                        if (finished) {
                            onDeleteRef.current();
                            tx.setValue(0);
                            lastXRef.current = 0;
                        }
                        busyRef.current = false;
                    });
                } else {
                    lastXRef.current = 0;
                    settle(0);
                }
            },
            onPanResponderTerminate: () => {
                lastXRef.current = 0;
                settle(0);
            },
        }),
    ).current;

    return (
        <View
            style={[styles.wrap, style]}
            onLayout={e => {
                widthRef.current = e.nativeEvent.layout.width;
            }}
            {...(enabled ? pan.panHandlers : {})}
        >
            <Animated.View style={[styles.deleteBack, { opacity: tx.interpolate({ inputRange: [-24, -2], outputRange: [1, 0], extrapolate: 'clamp' }) }]}>
                <View style={styles.deleteInner}>
                    <Icon name="trash" size={18} color="#FFFFFF" strokeWidth={2.2} />
                    <T size={11.5} weight="700" color="#FFFFFF" style={{ marginTop: 3 }}>
                        删除
                    </T>
                </View>
            </Animated.View>
            <Animated.View style={{ transform: [{ translateX: tx }] }}>{children}</Animated.View>
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: {
        overflow: 'hidden',
        borderRadius: 20,
    },
    deleteBack: {
        position: 'absolute',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        backgroundColor: '#E5484D',
        alignItems: 'flex-end',
        justifyContent: 'center',
    },
    deleteInner: {
        width: 86,
        alignItems: 'center',
        justifyContent: 'center',
    },
});