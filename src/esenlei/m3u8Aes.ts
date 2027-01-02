/* eslint-disable no-bitwise */
import CryptoJS from 'crypto-js';

export type ParsedM3u8Segment = {
    url: string;
    /** AES-128 密钥地址；未加密为 undefined */
    keyUri?: string;
    /** 显式 IV（32 位 hex，不含 0x）；缺省按媒体序号派生 */
    ivHex?: string;
    /** 在媒体播放列表内的序号（EXT-X-MEDIA-SEQUENCE + 分片下标） */
    sequence: number;
};

export type ParsedMediaPlaylist = {
    segments: ParsedM3u8Segment[];
    encrypted: boolean;
};

function resolveUri(base: string, rel: string): string {
    const r = rel.trim();
    if (/^https?:\/\//i.test(r)) return r;
    try {
        return new URL(r, base).toString();
    } catch {
        return r;
    }
}

/** 解析 HLS 属性列表：KEY="value",OTHER=123（字符串去引号） */
export function parseAttributeList(input: string): Record<string, string> {
    const attrs: Record<string, string> = {};
    const re = /([A-Z0-9-]+)=("[^"]*"|[^,]*)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(input)) !== null) {
        const key = (m[1] ?? '').toUpperCase();
        if (!key) continue;
        let value = (m[2] ?? '').trim();
        if (value.startsWith('"') && value.endsWith('"')) {
            value = value.slice(1, -1);
        }
        attrs[key] = value;
    }
    return attrs;
}

/** 把 0x... / 裸 hex 规范化为 32 位 hex（不足左侧补 0）；非法返回 null */
export function normalizeIvHex(raw: string): string | null {
    const s = raw.trim().replace(/^0x/i, '');
    if (!s || !/^[0-9a-f]+$/i.test(s) || s.length > 32) return null;
    return s.toLowerCase().padStart(32, '0');
}

export function hexToBytes(hex: string): number[] {
    const clean = hex.replace(/^0x/i, '').padStart(32, '0');
    if (clean.length % 2 !== 0) throw new Error('IV 长度不正确');
    const bytes: number[] = [];
    for (let i = 0; i < clean.length; i += 2) {
        bytes.push(parseInt(clean.slice(i, i + 2), 16));
    }
    return bytes;
}

/** 无显式 IV 时按 RFC 8216：用 128 位大端整数表示媒体序号 */
export function sequenceIv(sequence: number): number[] {
    const safe = Math.max(
        0,
        Math.floor(Number.isFinite(sequence) ? sequence : 0),
    );
    const hi = Math.floor(safe / 0x100000000);
    const lo = safe - hi * 0x100000000;
    const bytes = new Array<number>(16).fill(0);
    bytes[8] = (hi >>> 24) & 0xff;
    bytes[9] = (hi >>> 16) & 0xff;
    bytes[10] = (hi >>> 8) & 0xff;
    bytes[11] = hi & 0xff;
    bytes[12] = (lo >>> 24) & 0xff;
    bytes[13] = (lo >>> 16) & 0xff;
    bytes[14] = (lo >>> 8) & 0xff;
    bytes[15] = lo & 0xff;
    return bytes;
}

function bytesToHex(bytes: number[]): string {
    return bytes.map(b => (b & 0xff).toString(16).padStart(2, '0')).join('');
}

/** 解密单个 AES-128-CBC/PKCS7 分片（入参与返回均为 base64） */
export function decryptAes128SegmentBase64(
    dataB64: string,
    keyBytes: number[],
    ivBytes: number[],
): string {
    const key = CryptoJS.enc.Hex.parse(bytesToHex(keyBytes));
    const iv = CryptoJS.enc.Hex.parse(bytesToHex(ivBytes));
    const ciphertext = CryptoJS.enc.Base64.parse(dataB64);
    try {
        const plain = CryptoJS.AES.decrypt(
            CryptoJS.lib.CipherParams.create({ ciphertext }),
            key,
            { iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7 },
        );
        if (!plain || plain.sigBytes < 0) {
            throw new Error('分片解密失败，密钥或 IV 不匹配');
        }
        return CryptoJS.enc.Base64.stringify(plain);
    } catch {
        throw new Error('分片解密失败，密钥或 IV 不匹配');
    }
}

/**
 * 解析 HLS 媒体播放列表（不是主列表）：按行记录当前 EXT-X-KEY 状态与每个分片的序号。
 * 不支持的加密方式 / fMP4 初始化段直接抛明确错误，避免把密文或坏文件当视频保存。
 */
export function parseMediaPlaylist(
    text: string,
    baseUrl: string,
): ParsedMediaPlaylist {
    const lines = text.split(/\r?\n/);
    let mediaSequence = 0;
    let currentKey: { uri: string; ivHex?: string } | null = null;
    let encrypted = false;
    const segments: ParsedM3u8Segment[] = [];

    for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
            const n = parseInt(
                line.slice('#EXT-X-MEDIA-SEQUENCE:'.length).trim(),
                10,
            );
            if (Number.isFinite(n) && n >= 0) mediaSequence = n;
            continue;
        }
        if (/^#EXT-X-MAP:/i.test(line)) {
            throw new Error(
                '该视频使用了暂不支持的 M3U8 分片格式（EXT-X-MAP）',
            );
        }
        if (/^#EXT-X-KEY:/i.test(line)) {
            const attrs = parseAttributeList(line.slice('#EXT-X-KEY:'.length));
            const method = (attrs.METHOD ?? '').toUpperCase();
            if (!method || method === 'NONE') {
                currentKey = null;
                continue;
            }
            if (method !== 'AES-128') {
                throw new Error(`该视频使用了暂不支持的加密格式（${method}）`);
            }
            const keyFormat = (attrs.KEYFORMAT ?? '').trim();
            if (keyFormat && keyFormat.toLowerCase() !== 'identity') {
                throw new Error(
                    `该视频使用了暂不支持的加密格式（${keyFormat}）`,
                );
            }
            const uri = (attrs.URI ?? '').trim();
            if (!uri) throw new Error('加密播放列表缺少密钥地址');
            let ivHex: string | undefined;
            if (attrs.IV) {
                const normalized = normalizeIvHex(attrs.IV);
                if (!normalized)
                    throw new Error('加密播放列表的 IV 格式不正确');
                ivHex = normalized;
            }
            currentKey = { uri: resolveUri(baseUrl, uri), ivHex };
            encrypted = true;
            continue;
        }
        if (line.startsWith('#')) continue;
        const segment: ParsedM3u8Segment = {
            url: resolveUri(baseUrl, line),
            sequence: mediaSequence + segments.length,
        };
        if (currentKey) {
            segment.keyUri = currentKey.uri;
            if (currentKey.ivHex) segment.ivHex = currentKey.ivHex;
        }
        segments.push(segment);
    }
    return { segments, encrypted };
}
