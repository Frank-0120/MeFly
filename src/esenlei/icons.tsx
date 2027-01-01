import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

export type IconName =
    | 'home'
    | 'album'
    | 'note'
    | 'music'
    | 'library'
    | 'settings'
    | 'plus'
    | 'minus'
    | 'search'
    | 'mic'
    | 'play'
    | 'pause'
    | 'back'
    | 'next'
    | 'prev'
    | 'nexttrack'
    | 'check'
    | 'trash'
    | 'edit'
    | 'close'
    | 'folder'
    | 'share'
    | 'more'
    | 'heart'
    | 'heartFill'
    | 'plugins'
    | 'clock'
    | 'star'
    | 'book'
    | 'film'
    | 'tv'
    | 'download'
    | 'palette'
    | 'globe'
    | 'timer'
    | 'archive'
    | 'info'
    | 'copy'
    | 'sliders'
    | 'qr'
    | 'link'
    | 'external'
    | 'moon'
    | 'sun'
    | 'monitor'
    | 'grid'
    | 'list'
    | 'chevronDown'
    | 'sparkle'
    | 'refresh'
    | 'headphones'
    | 'expand'
    | 'shrink'
    | 'pin'
    | 'cast';

type Props = { name: IconName; size?: number; color?: string; strokeWidth?: number };

/** 统一线性图标，24×24 视图，描边风格 */
export function Icon({ name, size = 22, color = '#1B1B1A', strokeWidth = 1.8 }: Props) {
    const common = {
        fill: 'none',
        stroke: color,
        strokeWidth,
        strokeLinecap: 'round' as const,
        strokeLinejoin: 'round' as const,
    };
    let body: React.ReactNode;
    switch (name) {
        case 'home':
            body = (
                <>
                    <Path d="M3 11.5 12 3l9 8.5" {...common} />
                    <Path d="M5.5 10v10h13V10" {...common} />
                    <Path d="M9.5 20v-6h5v6" {...common} />
                </>
            );
            break;
        case 'album':
            body = (
                <>
                    <Rect x="3" y="4" width="18" height="16" rx="3" {...common} />
                    <Circle cx="8.5" cy="9" r="1.5" {...common} />
                    <Path d="m4 18 5-5 4 4 2.5-2.5L20 19" {...common} />
                </>
            );
            break;
        case 'note':
            body = (
                <>
                    <Path d="M6 3h9l4 4v14H6z" {...common} />
                    <Path d="M15 3v4h4" {...common} />
                    <Line x1="9" y1="12" x2="16" y2="12" {...common} />
                    <Line x1="9" y1="16" x2="14" y2="16" {...common} />
                </>
            );
            break;
        case 'music':
        case 'headphones':
            body = (
                <>
                    <Path d="M9 18V5l10-2v13" {...common} />
                    <Circle cx="6.5" cy="18" r="2.5" {...common} />
                    <Circle cx="16.5" cy="16" r="2.5" {...common} />
                </>
            );
            break;
        case 'library':
            body = (
                <>
                    <Path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" {...common} />
                    <Path d="M4 5.5v16" {...common} />
                    <Line x1="8" y1="8" x2="16" y2="8" {...common} />
                </>
            );
            break;
        case 'settings':
            body = (
                <>
                    <Circle cx="12" cy="12" r="3.1" {...common} />
                    <Path
                        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                        {...common}
                    />
                </>
            );
            break;
        case 'sliders':
            body = (
                <>
                    <Line x1="4" y1="7" x2="20" y2="7" {...common} />
                    <Line x1="4" y1="12" x2="20" y2="12" {...common} />
                    <Line x1="4" y1="17" x2="20" y2="17" {...common} />
                    <Circle cx="9" cy="7" r="2" {...common} />
                    <Circle cx="15" cy="12" r="2" {...common} />
                    <Circle cx="8" cy="17" r="2" {...common} />
                </>
            );
            break;
        case 'plugins':
            body = (
                <>
                    <Path d="m12 3 9 5-9 5-9-5 9-5z" {...common} />
                    <Path d="m3 12 9 5 9-5" {...common} />
                    <Path d="m3 17 9 5 9-5" {...common} />
                </>
            );
            break;
        case 'plus':
            body = (
                <>
                    <Line x1="12" y1="5" x2="12" y2="19" {...common} />
                    <Line x1="5" y1="12" x2="19" y2="12" {...common} />
                </>
            );
            break;
        case 'minus':
            body = <Line x1="5" y1="12" x2="19" y2="12" {...common} />;
            break;
        case 'search':
            body = (
                <>
                    <Circle cx="10.5" cy="10.5" r="6.5" {...common} />
                    <Line x1="15.5" y1="15.5" x2="21" y2="21" {...common} />
                </>
            );
            break;
        case 'mic':
            body = (
                <>
                    <Rect x="9" y="3" width="6" height="11" rx="3" {...common} />
                    <Path d="M5.5 11a6.5 6.5 0 0 0 13 0" {...common} />
                    <Line x1="12" y1="17.5" x2="12" y2="21" {...common} />
                    <Line x1="9" y1="21" x2="15" y2="21" {...common} />
                </>
            );
            break;
        case 'play':
            body = <Path d="M8 5.3v13.4L19 12z" {...common} fill={color} />;
            break;
        case 'pause':
            body = (
                <>
                    <Rect x="6.5" y="5" width="4" height="14" rx="1" {...common} fill={color} />
                    <Rect x="13.5" y="5" width="4" height="14" rx="1" {...common} fill={color} />
                </>
            );
            break;
        case 'back':
            body = <Polyline points="15 5 8 12 15 19" {...common} />;
            break;
        case 'next':
            body = <Polyline points="9 5 16 12 9 19" {...common} />;
            break;
        case 'prev':
            body = (
                <>
                    <Path d="M18.5 5.5 8.5 12l10 6.5z" {...common} fill={color} />
                    <Line x1="6" y1="5.5" x2="6" y2="18.5" {...common} />
                </>
            );
            break;
        case 'nexttrack':
            body = (
                <>
                    <Path d="M5.5 5.5 15.5 12l-10 6.5z" {...common} fill={color} />
                    <Line x1="18" y1="5.5" x2="18" y2="18.5" {...common} />
                </>
            );
            break;
        case 'check':
            body = <Polyline points="5 12.5 10 17.5 19 7" {...common} />;
            break;
        case 'trash':
            body = (
                <>
                    <Path d="M4 7h16" {...common} />
                    <Path d="M9 7V4h6v3" {...common} />
                    <Path d="M6 7l1 13h10l1-13" {...common} />
                    <Line x1="10" y1="11" x2="10" y2="16" {...common} />
                    <Line x1="14" y1="11" x2="14" y2="16" {...common} />
                </>
            );
            break;
        case 'edit':
            body = (
                <>
                    <Path d="M4 20h4l11-11-4-4L4 16z" {...common} />
                    <Path d="m14 6 4 4" {...common} />
                </>
            );
            break;
        case 'close':
            body = (
                <>
                    <Line x1="6" y1="6" x2="18" y2="18" {...common} />
                    <Line x1="18" y1="6" x2="6" y2="18" {...common} />
                </>
            );
            break;
        case 'folder':
            body = <Path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" {...common} />;
            break;
        case 'share':
            body = (
                <>
                    <Circle cx="18" cy="5" r="2.5" {...common} />
                    <Circle cx="6" cy="12" r="2.5" {...common} />
                    <Circle cx="18" cy="19" r="2.5" {...common} />
                    <Line x1="8.2" y1="10.8" x2="15.8" y2="6.2" {...common} />
                    <Line x1="8.2" y1="13.2" x2="15.8" y2="17.8" {...common} />
                </>
            );
            break;
        case 'more':
            body = (
                <>
                    <Circle cx="5" cy="12" r="1.4" fill={color} />
                    <Circle cx="12" cy="12" r="1.4" fill={color} />
                    <Circle cx="19" cy="12" r="1.4" fill={color} />
                </>
            );
            break;
        case 'heart':
            body = <Path d="M12 20s-7-4.4-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 3.5C19 15.6 12 20 12 20z" {...common} />;
            break;
        case 'heartFill':
            body = (
                <Path
                    d="M12 20s-7-4.4-7-9.5A4 4 0 0 1 12 7a4 4 0 0 1 7 3.5C19 15.6 12 20 12 20z"
                    fill={color}
                    stroke={color}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            );
            break;
        case 'clock':
            body = (
                <>
                    <Circle cx="12" cy="12" r="9" {...common} />
                    <Polyline points="12 7 12 12 15.5 14" {...common} />
                </>
            );
            break;
        case 'timer':
            body = (
                <>
                    <Circle cx="12" cy="13" r="7.5" {...common} />
                    <Line x1="12" y1="13" x2="12" y2="9" {...common} />
                    <Line x1="9" y1="3" x2="15" y2="3" {...common} />
                    <Line x1="12" y1="3" x2="12" y2="5.5" {...common} />
                </>
            );
            break;
        case 'star':
            body = <Path d="m12 3.5 2.7 5.4 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6-4.3-4.2 6-.9z" {...common} />;
            break;
        case 'book':
            body = (
                <>
                    <Path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" {...common} />
                    <Line x1="8" y1="8" x2="16" y2="8" {...common} />
                </>
            );
            break;
        case 'film':
            body = (
                <>
                    <Rect x="3" y="5" width="18" height="14" rx="3" {...common} />
                    <Line x1="7" y1="5" x2="7" y2="19" {...common} />
                    <Line x1="17" y1="5" x2="17" y2="19" {...common} />
                    <Line x1="3" y1="10" x2="7" y2="10" {...common} />
                    <Line x1="17" y1="10" x2="21" y2="10" {...common} />
                </>
            );
            break;
        case 'tv':
            body = (
                <>
                    <Rect x="3" y="4" width="18" height="13" rx="2.5" {...common} />
                    <Path d="M8 21h8" {...common} />
                    <Path d="M12 17v4" {...common} />
                    <Path d="m9 10.5 2.5-2 2.5 2" {...common} />
                </>
            );
            break;
        case 'download':
        case 'archive':
            body = (
                <>
                    <Path d="M12 3v11" {...common} />
                    <Polyline points="7.5 10 12 14.5 16.5 10" {...common} />
                    <Path d="M4 17v3h16v-3" {...common} />
                </>
            );
            break;
        case 'palette':
            body = (
                <>
                    <Path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2.2-.6-1.4.2-2.8 1.7-2.8H17a4 4 0 0 0 4-4A9 9 0 0 0 12 3z" {...common} />
                    <Circle cx="8" cy="11" r="1.1" fill={color} />
                    <Circle cx="11" cy="7.5" r="1.1" fill={color} />
                    <Circle cx="15.5" cy="8.5" r="1.1" fill={color} />
                </>
            );
            break;
        case 'globe':
            body = (
                <>
                    <Circle cx="12" cy="12" r="9" {...common} />
                    <Line x1="3" y1="12" x2="21" y2="12" {...common} />
                    <Path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18z" {...common} />
                </>
            );
            break;
        case 'info':
            body = (
                <>
                    <Circle cx="12" cy="12" r="9" {...common} />
                    <Line x1="12" y1="11" x2="12" y2="16.5" {...common} />
                    <Circle cx="12" cy="7.8" r="1" fill={color} />
                </>
            );
            break;
        case 'copy':
            body = (
                <>
                    <Rect x="8" y="8" width="12" height="12" rx="2" {...common} />
                    <Path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" {...common} />
                </>
            );
            break;
        case 'qr':
            body = (
                <>
                    <Rect x="3.5" y="3.5" width="6" height="6" rx="1" {...common} />
                    <Rect x="14.5" y="3.5" width="6" height="6" rx="1" {...common} />
                    <Rect x="3.5" y="14.5" width="6" height="6" rx="1" {...common} />
                    <Line x1="14.5" y1="14.5" x2="20.5" y2="14.5" {...common} />
                    <Line x1="14.5" y1="18" x2="20.5" y2="18" {...common} />
                    <Line x1="14.5" y1="20.5" x2="17" y2="20.5" {...common} />
                </>
            );
            break;
        case 'link':
        case 'external':
            body = (
                <>
                    <Path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" {...common} />
                    <Path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" {...common} />
                </>
            );
            break;
        case 'moon':
            body = <Path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5z" {...common} />;
            break;
        case 'sun':
            body = (
                <>
                    <Circle cx="12" cy="12" r="4" {...common} />
                    <Line x1="12" y1="2.5" x2="12" y2="5" {...common} />
                    <Line x1="12" y1="19" x2="12" y2="21.5" {...common} />
                    <Line x1="2.5" y1="12" x2="5" y2="12" {...common} />
                    <Line x1="19" y1="12" x2="21.5" y2="12" {...common} />
                    <Line x1="5.3" y1="5.3" x2="7" y2="7" {...common} />
                    <Line x1="17" y1="17" x2="18.7" y2="18.7" {...common} />
                    <Line x1="18.7" y1="5.3" x2="17" y2="7" {...common} />
                    <Line x1="7" y1="17" x2="5.3" y2="18.7" {...common} />
                </>
            );
            break;
        case 'expand':
            body = (
                <>
                    <Polyline points="8 3 3 3 3 8" {...common} />
                    <Polyline points="16 3 21 3 21 8" {...common} />
                    <Polyline points="21 16 21 21 16 21" {...common} />
                    <Polyline points="3 16 3 21 8 21" {...common} />
                </>
            );
            break;
        case 'shrink':
            body = (
                <>
                    <Polyline points="3 8 8 8 8 3" {...common} />
                    <Polyline points="21 8 16 8 16 3" {...common} />
                    <Polyline points="16 21 16 16 21 16" {...common} />
                    <Polyline points="8 21 8 16 3 16" {...common} />
                </>
            );
            break;
        case 'monitor':
            body = (
                <>
                    <Rect x="3.5" y="4" width="17" height="12" rx="2" {...common} />
                    <Line x1="9" y1="20" x2="15" y2="20" {...common} />
                    <Line x1="12" y1="16" x2="12" y2="20" {...common} />
                </>
            );
            break;
        case 'grid':
            body = (
                <>
                    <Rect x="4" y="4" width="6.5" height="6.5" rx="1.5" {...common} />
                    <Rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" {...common} />
                    <Rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" {...common} />
                    <Rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" {...common} />
                </>
            );
            break;
        case 'list':
            body = (
                <>
                    <Line x1="8" y1="6" x2="20" y2="6" {...common} />
                    <Line x1="8" y1="12" x2="20" y2="12" {...common} />
                    <Line x1="8" y1="18" x2="20" y2="18" {...common} />
                    <Circle cx="4.5" cy="6" r="1" fill={color} />
                    <Circle cx="4.5" cy="12" r="1" fill={color} />
                    <Circle cx="4.5" cy="18" r="1" fill={color} />
                </>
            );
            break;
        case 'chevronDown':
            body = <Polyline points="6 9 12 15 18 9" {...common} />;
            break;
        case 'sparkle':
            body = (
                <>
                    <Path d="M12 3.5 14 9l5.5 2-5.5 2-2 5.5-2-5.5L4.5 11 10 9z" {...common} />
                </>
            );
            break;
        case 'refresh':
            body = (
                <>
                    <Path d="M20 11a8 8 0 0 0-14-4L4 9" {...common} />
                    <Path d="M4 4v5h5" {...common} />
                    <Path d="M4 13a8 8 0 0 0 14 4l2-2" {...common} />
                    <Path d="M20 20v-5h-5" {...common} />
                </>
            );
            break;
        case 'pin':
            body = (
                <>
                    <Path d="M9 3.5h6l-1 6 3 3V15H7v-2.5l3-3z" {...common} />
                    <Line x1="12" y1="15" x2="12" y2="21" {...common} />
                </>
            );
            break;
        case 'cast':
            body = (
                <>
                    <Path d="M3 17V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4" {...common} />
                    <Path d="M3 14.5a6.5 6.5 0 0 1 6.5 6.5" {...common} />
                    <Path d="M3 10.5A10.5 10.5 0 0 1 13.5 21" {...common} />
                    <Circle cx="3.2" cy="20.8" r="0.7" fill={color} stroke="none" />
                </>
            );
            break;
    }
    return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
            {body}
        </Svg>
    );
}