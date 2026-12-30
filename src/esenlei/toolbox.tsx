import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, Line, Path, Rect } from 'react-native-svg';

import { usePalette, type Palette } from './theme';
import { themeToolColor, toolTileStyle } from './themeIcons';

import type { HomeToolId } from './toolboxPrefs';

export type ToolGroup = 'blue' | 'warm' | 'green';
export type HomeToolMeta = {
    id: HomeToolId;
    label: string;
    group: ToolGroup;
};

/** 3.6.1 默认顺序：追剧、音乐、看小说、书影、笔记、相册、无水印、我的开发、定时关闭、设置 */
export const TOOL_META: HomeToolMeta[] = [
    { id: 'drama', label: '追剧', group: 'green' },
    { id: 'music', label: '音乐', group: 'warm' },
    { id: 'novel', label: '看小说', group: 'warm' },
    { id: 'library', label: '书影', group: 'warm' },
    { id: 'notes', label: '笔记', group: 'warm' },
    { id: 'album', label: '相册', group: 'blue' },
    { id: 'watermark', label: '视频解析', group: 'blue' },
    { id: 'dev', label: '我的开发', group: 'green' },
    { id: 'timer', label: '定时关闭', group: 'green' },
    { id: 'settings', label: '设置', group: 'blue' },
];

export function toolMeta(id: HomeToolId): HomeToolMeta {
    return TOOL_META.find(t => t.id === id) ?? TOOL_META[0]!;
}

/** 兼容导出：新规则下按工具 id 取语义色 */
export function toolGlyphColor(p: Palette, id: HomeToolId): string {
    return themeToolColor(p, id);
}

/** 兼容导出：新规则下外层材质按工具所属主题（id）给出，不再按 3 组旧配色 */
export function toolTile(p: Palette, id: HomeToolId) {
    return toolTileStyle(p, id);
}

/**
 * 3.6.1 图标内部：与确认稿一致的 1 个语义色轮廓图形（线宽约 2dp，圆角端点/交点）。
 * 只有「书影」星形与「追剧」播放三角做小面积实心，保持图案可识别。
 */
export function ToolGlyph({
    id,
    color,
    size = 32,
}: {
    id: HomeToolId;
    color: string;
    size?: number;
}) {
    const stroke = {
        fill: 'none' as const,
        stroke: color,
        strokeWidth: 2,
        strokeLinecap: 'round' as const,
        strokeLinejoin: 'round' as const,
    };
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            {id === 'drama' ? (
                <>
                    <Rect x="3.2" y="4.2" width="17.6" height="12.8" rx="3" {...stroke} />
                    <Path d="M10.2 8.1l4.8 2.5-4.8 2.5V8.1z" fill={color} stroke="none" />
                    <Line x1="8.5" y1="20.3" x2="15.5" y2="20.3" {...stroke} />
                </>
            ) : null}
            {id === 'music' ? (
                <>
                    <Path d="M9.2 17.6V6.2l9.4-2.1v11.2" {...stroke} />
                    <Ellipse cx="6.8" cy="17.8" rx="2.5" ry="2.1" {...stroke} />
                    <Ellipse cx="16.2" cy="15.5" rx="2.5" ry="2.1" {...stroke} />
                </>
            ) : null}
            {id === 'novel' ? (
                <Path
                    d="M4 5.4A2.2 2.2 0 0 1 6.2 3.2h4.9v17.1H6.2A2.2 2.2 0 0 1 4 18.1V5.4zM20 5.4a2.2 2.2 0 0 0-2.2-2.2h-4.9v17.1h4.9a2.2 2.2 0 0 0 2.2-2.2V5.4z"
                    {...stroke}
                />
            ) : null}
            {id === 'library' ? (
                <Path
                    d="M12 3.2l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3.2z"
                    fill={color}
                    stroke={color}
                    strokeWidth={1.2}
                    strokeLinejoin="round"
                />
            ) : null}
            {id === 'notes' ? (
                <>
                    <Path
                        d="M7 3.2h6.8l4.2 4.2v11.1A2.3 2.3 0 0 1 15.7 20.8H7A2.3 2.3 0 0 1 4.7 18.5V5.5A2.3 2.3 0 0 1 7 3.2z"
                        {...stroke}
                    />
                    <Path d="M13.6 3.4v4.4h4.4M8.2 12.2h6.4M8.2 16h4.4" {...stroke} />
                </>
            ) : null}
            {id === 'album' ? (
                <>
                    <Rect x="3.2" y="4.3" width="17.6" height="15.4" rx="3.2" {...stroke} />
                    <Circle cx="8.5" cy="9.4" r="1.55" {...stroke} />
                    <Path d="M20.3 15.4l-4.6-4.4L6.2 19.4" {...stroke} />
                </>
            ) : null}
            {id === 'watermark' ? (
                <>
                    <Path
                        d="M12 3.2c3.3 4 5.8 6.9 5.8 9.8a5.8 5.8 0 0 1-11.6 0c0-2.9 2.5-5.8 5.8-9.8z"
                        {...stroke}
                    />
                    <Path d="M9.2 13.5l2 2 3.9-4.2" {...stroke} />
                </>
            ) : null}
            {id === 'dev' ? (
                <>
                    <Rect x="3" y="4.2" width="18" height="15.6" rx="3.2" {...stroke} />
                    <Path d="M7.2 9.3l3.1 2.9-3.1 2.9M12.6 15.2h4.6" {...stroke} />
                </>
            ) : null}
            {id === 'timer' ? (
                <>
                    <Circle cx="12" cy="12" r="8.3" {...stroke} />
                    <Path d="M12 7.6V12l3 1.9" {...stroke} />
                </>
            ) : null}
            {id === 'settings' ? (
                <>
                    <Path d="M4 7h8.5M17.5 7H20M4 17h2.5M11.5 17H20" {...stroke} />
                    <Circle cx="15" cy="7" r="2.35" {...stroke} />
                    <Circle cx="9" cy="17" r="2.35" {...stroke} />
                </>
            ) : null}
        </Svg>
    );
}

/** 固定 58px 的工具箱图标：外层材质随主题，内部是图标自身语义色轮廓图形（极简留白为黑） */
export function ToolIconTile({ id, size = 58 }: { id: HomeToolId; size?: number }) {
    const p = usePalette();
    const tile = toolTileStyle(p, id);
    const color = themeToolColor(p, id);
    const radius = Math.round(size * 0.26);
    return (
        <View style={[styles.tileShadow, { width: size, height: size, borderRadius: radius }]}>
            <LinearGradient
                colors={tile.colors}
                start={{ x: 0.15, y: 0 }}
                end={{ x: 0.85, y: 1 }}
                style={[
                    styles.tileInner,
                    {
                        borderRadius: radius,
                        borderColor: tile.borderColor,
                        borderWidth: tile.borderWidth,
                        boxShadow: tile.boxShadow,
                    },
                ]}
            >
                <ToolGlyph id={id} color={color} size={Math.round(size * 0.55)} />
            </LinearGradient>
        </View>
    );
}

const styles = StyleSheet.create({
    tileShadow: { backgroundColor: 'transparent' },
    tileInner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});