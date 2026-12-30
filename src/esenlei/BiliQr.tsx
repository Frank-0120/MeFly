import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { toQR } from 'toqr';

/**
 * 本地生成 B 站登录二维码：不走外网二维码图片接口，断网/弱网也能正常显示可扫的码
 * toqr 返回边长 n 的 0/1 方阵；按行合并连续黑块成一条 Path，减少 SVG 节点数量
 */
export function BiliQr({ value, size = 230 }: { value: string; size?: number }) {
    const { n, d } = useMemo(() => {
        if (!value) return { n: 0, d: '' };
        try {
            const bits = toQR(value);
            const side = Math.round(Math.sqrt(bits.length));
            if (side <= 0 || side * side !== bits.length) return { n: 0, d: '' };
            const parts: string[] = [];
            for (let y = 0; y < side; y++) {
                let x = 0;
                while (x < side) {
                    if (!bits[y * side + x]) {
                        x += 1;
                        continue;
                    }
                    const start = x;
                    while (x < side && bits[y * side + x]) x += 1;
                    parts.push(`M${start} ${y}h${x - start}v1h-${x - start}z`);
                }
            }
            return { n: side, d: parts.join('') };
        } catch {
            return { n: 0, d: '' };
        }
    }, [value]);

    if (!n || !d) return null;
    const quiet = 2;
    const span = n + quiet * 2;
    return (
        <Svg width={size} height={size} viewBox={`0 0 ${span} ${span}`}>
            <Rect x={0} y={0} width={span} height={span} fill="#FFFFFF" />
            <Path d={d} fill="#111111" transform={`translate(${quiet}, ${quiet})`} />
        </Svg>
    );
}