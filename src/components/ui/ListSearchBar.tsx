import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { borderWidth, radius, space, useColors } from '@/design';

import { Icon } from './Icon';
import { Text } from './Text';

/**
 * 列表页顶部的搜索入口：外观与搜索框一致，点按进入该列表自己的「列表内搜索」页
 * 本地音乐 / 最近播放 / 下载管理统一使用，避免把输入逻辑塞进只读列表快照
 */
export function ListSearchBar({
    placeholder,
    onPress,
    style,
}: {
    placeholder: string;
    onPress: () => void;
    style?: StyleProp<ViewStyle>;
}) {
    const colors = useColors();
    return (
        <Pressable
            onPress={onPress}
            accessibilityRole="search"
            accessibilityLabel={placeholder}
            style={({ pressed }) => [
                styles.box,
                {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    opacity: pressed ? 0.72 : 1,
                },
                style,
            ]}
        >
            <Icon name="search" size={18} color={colors.textSecondary} />
            <Text
                size="sm"
                color="textSecondary"
                numberOfLines={1}
                style={styles.placeholder}
            >
                {placeholder}
            </Text>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    box: {
        height: 44,
        borderRadius: radius.xl,
        borderWidth: borderWidth.hairline,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: space.md,
        gap: space.sm,
    },
    placeholder: {
        flex: 1,
    },
});