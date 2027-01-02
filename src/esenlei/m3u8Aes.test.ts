import CryptoJS from 'crypto-js';

import {
    decryptAes128SegmentBase64,
    hexToBytes,
    normalizeIvHex,
    parseMediaPlaylist,
    sequenceIv,
} from './m3u8Aes';

describe('m3u8Aes', () => {
    it('解析明文媒体列表并保留分片顺序', () => {
        const text = [
            '#EXTM3U',
            '#EXT-X-MEDIA-SEQUENCE:10',
            '#EXTINF:5,',
            'seg-1.ts',
            '#EXTINF:5,',
            'https://cdn.example.com/seg-2.ts',
        ].join('\n');
        const parsed = parseMediaPlaylist(
            text,
            'https://v.example.com/path/index.m3u8',
        );
        expect(parsed.encrypted).toBe(false);
        expect(parsed.segments).toEqual([
            { url: 'https://v.example.com/path/seg-1.ts', sequence: 10 },
            { url: 'https://cdn.example.com/seg-2.ts', sequence: 11 },
        ]);
    });

    it('解析 AES-128 密钥轮换、相对密钥地址和显式 IV', () => {
        const text = [
            '#EXTM3U',
            '#EXT-X-MEDIA-SEQUENCE:5',
            '#EXT-X-KEY:METHOD=AES-128,URI="keys/a.key",IV=0x1A2B',
            '#EXTINF:5,',
            'a.ts',
            '#EXT-X-KEY:METHOD=AES-128,URI="https://keys.example.com/b.key"',
            '#EXTINF:5,',
            'b.ts',
            '#EXT-X-KEY:METHOD=NONE',
            '#EXTINF:5,',
            'c.ts',
        ].join('\n');
        const parsed = parseMediaPlaylist(
            text,
            'https://v.example.com/show/index.m3u8',
        );
        expect(parsed.encrypted).toBe(true);
        expect(parsed.segments[0]).toEqual({
            url: 'https://v.example.com/show/a.ts',
            keyUri: 'https://v.example.com/show/keys/a.key',
            ivHex: '00000000000000000000000000001a2b',
            sequence: 5,
        });
        expect(parsed.segments[1]).toEqual({
            url: 'https://v.example.com/show/b.ts',
            keyUri: 'https://keys.example.com/b.key',
            sequence: 6,
        });
        expect(parsed.segments[2]).toEqual({
            url: 'https://v.example.com/show/c.ts',
            sequence: 7,
        });
    });

    it('不支持的加密方式或 EXT-X-MAP 抛出明确错误', () => {
        expect(() =>
            parseMediaPlaylist(
                '#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="k"\nseg.ts',
                'https://x.test/a.m3u8',
            ),
        ).toThrow('暂不支持的加密格式');
        expect(() =>
            parseMediaPlaylist(
                '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\nseg.m4s',
                'https://x.test/a.m3u8',
            ),
        ).toThrow('EXT-X-MAP');
    });

    it('无显式 IV 时按媒体序号生成 128 位大端 IV', () => {
        expect(sequenceIv(0)).toEqual(new Array(16).fill(0));
        expect(sequenceIv(1)).toEqual([
            0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1,
        ]);
        expect(sequenceIv(0x100000000)).toEqual([
            0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0,
        ]);
    });

    it('规范化 IV 十六进制', () => {
        expect(normalizeIvHex('0x1A2B')).toBe(
            '00000000000000000000000000001a2b',
        );
        expect(normalizeIvHex('xyz')).toBeNull();
    });

    it('AES-128-CBC/PKCS7 分片可正确解密还原', () => {
        const keyBytes = hexToBytes('00112233445566778899aabbccddeeff');
        const ivBytes = hexToBytes('0102030405060708090a0b0c0d0e0f10');
        const plain = new Uint8Array(
            Array.from({ length: 513 }, (_, i) => (i * 31) % 256),
        );
        const plainWordArray = CryptoJS.lib.WordArray.create(
            plain as unknown as number[],
        );
        const encrypted = CryptoJS.AES.encrypt(
            plainWordArray,
            CryptoJS.enc.Hex.parse(
                keyBytes.map(b => b.toString(16).padStart(2, '0')).join(''),
            ),
            {
                iv: CryptoJS.enc.Hex.parse(
                    ivBytes.map(b => b.toString(16).padStart(2, '0')).join(''),
                ),
                mode: CryptoJS.mode.CBC,
                padding: CryptoJS.pad.Pkcs7,
            },
        );
        const decryptedB64 = decryptAes128SegmentBase64(
            CryptoJS.enc.Base64.stringify(encrypted.ciphertext),
            keyBytes,
            ivBytes,
        );
        expect(decryptedB64).toBe(
            CryptoJS.enc.Base64.stringify(plainWordArray),
        );
    });
});
