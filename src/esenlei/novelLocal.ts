/** 看小说：本地 TXT / EPUB 导入、在线书加入书架 */
import {
    DocumentDirectoryPath,
    exists,
    mkdir,
    readFile,
    writeFile,
} from '@dr.pogodin/react-native-fs';
import * as cheerio from 'cheerio';
import * as DocumentPicker from 'expo-document-picker';
import * as pako from 'pako';

import { fetchOnlineToc, loadNovelSources, normalizeNovelCover } from './novelSourceEngine';
import { getNovelBook, saveNovelBook } from './novelStore';

import type { NovelSearchItem } from './novelTypes';

export function base64ToBytes(b64: string): Uint8Array {
    const clean = b64.replace(/[^A-Za-z0-9+/=]/g, '');
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const len = clean.length;
    const out: number[] = [];
    for (let i = 0; i < len; i += 4) {
        const c1 = chars.indexOf(clean[i] ?? '');
        const c2 = chars.indexOf(clean[i + 1] ?? '');
        const c3 = clean[i + 2] === '=' ? -1 : chars.indexOf(clean[i + 2] ?? '');
        const c4 = clean[i + 3] === '=' ? -1 : chars.indexOf(clean[i + 3] ?? '');
        out.push(((c1 << 2) | (c2 >> 4)) & 0xff);
        if (c3 >= 0) out.push(((c2 << 4) | (c3 >> 2)) & 0xff);
        if (c4 >= 0 && c3 >= 0) out.push(((c3 << 6) | c4) & 0xff);
    }
    return new Uint8Array(out);
}

function bytesToBase64(bytes: Uint8Array): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const b1 = bytes[i]!;
        const b2 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
        const b3 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
        out += chars[b1 >> 2];
        out += chars[((b1 & 3) << 4) | (b2 >> 4)];
        out += i + 1 < bytes.length ? chars[((b2 & 15) << 2) | (b3 >> 6)] : '=';
        out += i + 2 < bytes.length ? chars[b3 & 63] : '=';
    }
    return out;
}

function tryDecode(bytes: Uint8Array, encoding: string): string | null {
    try {
        const TD = (globalThis as { TextDecoder?: new (label: string) => { decode: (b: Uint8Array) => string } }).TextDecoder;
        if (!TD) return null;
        return new TD(encoding).decode(bytes);
    } catch {
        return null;
    }
}

function decodeTextBytes(bytes: Uint8Array): string {
    const utf8 = tryDecode(bytes, 'utf-8');
    if (utf8 !== null) {
        const bad = (utf8.match(/\uFFFD/g) ?? []).length;
        if (bad <= 2) return utf8.replace(/^\uFEFF/, '');
        const gbk = tryDecode(bytes, 'gb18030') ?? tryDecode(bytes, 'gbk');
        if (gbk !== null) {
            const gbkBad = (gbk.match(/\uFFFD/g) ?? []).length;
            if (gbkBad < bad) return gbk;
        }
        return utf8;
    }
    let out = '';
    let i = 0;
    while (i < bytes.length) {
        const b = bytes[i]!;
        if (b < 0x80) {
            out += String.fromCharCode(b);
            i += 1;
        } else if (b >= 0xf0 && i + 3 < bytes.length) {
            out += String.fromCodePoint(((b & 7) << 18) | ((bytes[i + 1]! & 63) << 12) | ((bytes[i + 2]! & 63) << 6) | (bytes[i + 3]! & 63));
            i += 4;
        } else if (b >= 0xe0 && i + 2 < bytes.length) {
            out += String.fromCharCode(((b & 15) << 12) | ((bytes[i + 1]! & 63) << 6) | (bytes[i + 2]! & 63));
            i += 3;
        } else if (b >= 0xc0 && i + 1 < bytes.length) {
            out += String.fromCharCode(((b & 31) << 6) | (bytes[i + 1]! & 63));
            i += 2;
        } else {
            i += 1;
        }
    }
    return out.replace(/^\uFEFF/, '');
}

function splitTxtChapters(raw: string, fallbackTitle: string): { title: string; content: string }[] {
    const lines = raw.replace(/\r\n?/g, '\n').split('\n');
    const heading = /^第[0-9零一二三四五六七八九十百千万两〇]{1,12}[章节回卷集部篇][\s\d零一二三四五六七八九十百千万两〇.:：、-]{0,30}.*$/;
    const chapters: { title: string; lines: string[] }[] = [];
    let cur: { title: string; lines: string[] } | null = null;
    for (const line of lines) {
        const t = line.trim();
        if (t.length <= 48 && heading.test(t)) {
            if (cur && cur.lines.some(x => x.trim())) chapters.push(cur);
            cur = { title: t, lines: [] };
        } else {
            if (!cur) cur = { title: fallbackTitle, lines: [] };
            cur.lines.push(line);
        }
    }
    if (cur && cur.lines.some(x => x.trim())) chapters.push(cur);
    let result = chapters.map(c => ({ title: c.title, content: c.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() }));
    if (result.length === 0) result = [{ title: fallbackTitle, content: raw.trim() }];
    if (result.length === 1 && result[0]!.content.length > 6000) {
        const big = result[0]!;
        const parts: { title: string; content: string }[] = [];
        for (let p = 0, idx = 1; p < big.content.length; p += 4500, idx += 1) {
            parts.push({ title: `${fallbackTitle} · 第 ${idx} 节`, content: big.content.slice(p, p + 4500) });
        }
        return parts;
    }
    return result;
}

function readU16(b: Uint8Array, o: number): number {
    return (b[o]! | (b[o + 1]! << 8)) & 0xffff;
}
function readU32(b: Uint8Array, o: number): number {
    return (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;
}

type ZipEntry = { name: string; method: number; compSize: number; localOffset: number };

function readZipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
    let eocd = -1;
    const min = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= min; i -= 1) {
        if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) {
            eocd = i;
            break;
        }
    }
    if (eocd < 0) throw new Error('EPUB 文件损坏（找不到 ZIP 目录）');
    const count = readU16(bytes, eocd + 10);
    let p = readU32(bytes, eocd + 16);
    const entries = new Map<string, ZipEntry>();
    for (let i = 0; i < count; i += 1) {
        if (readU32(bytes, p) !== 0x02014b50) break;
        const method = readU16(bytes, p + 10);
        const compSize = readU32(bytes, p + 20);
        const nameLen = readU16(bytes, p + 28);
        const extraLen = readU16(bytes, p + 30);
        const commentLen = readU16(bytes, p + 32);
        const localOffset = readU32(bytes, p + 42);
        const name = decodeTextBytes(bytes.slice(p + 46, p + 46 + nameLen));
        entries.set(name, { name, method, compSize, localOffset });
        p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
}

function readZipEntry(bytes: Uint8Array, entry: ZipEntry): Uint8Array {
    const o = entry.localOffset;
    if (readU32(bytes, o) !== 0x04034b50) throw new Error('EPUB 内部文件损坏');
    const nameLen = readU16(bytes, o + 26);
    const extraLen = readU16(bytes, o + 28);
    const start = o + 30 + nameLen + extraLen;
    const comp = bytes.slice(start, start + entry.compSize);
    if (entry.method === 0) return comp;
    if (entry.method === 8) return pako.inflateRaw(comp);
    throw new Error(`EPUB 使用了不支持的压缩方式（${entry.method}）`);
}

function resolveZipPath(baseDir: string, rel: string): string {
    const parts = (baseDir ? `${baseDir}/` : '').split('/').filter(Boolean);
    for (const seg of decodeURIComponent(rel).split('/')) {
        if (!seg || seg === '.') continue;
        if (seg === '..') parts.pop();
        else parts.push(seg);
    }
    return parts.join('/');
}

async function parseEpub(bytes: Uint8Array, fallbackTitle: string): Promise<{
    title: string;
    author: string;
    cover: string;
    chapters: { title: string; content: string }[];
}> {
    const entries = readZipEntries(bytes);
    const container = Array.from(entries.values()).find(e => e.name.toLowerCase() === 'meta-inf/container.xml');
    if (!container) throw new Error('EPUB 缺少 container.xml');
    const containerXml = decodeTextBytes(readZipEntry(bytes, container));
    const opfPath = containerXml.match(/full-path="([^"]+)"/)?.[1];
    if (!opfPath) throw new Error('EPUB 缺少内容清单');
    const opfEntry = entries.get(opfPath) ?? entries.get(decodeURIComponent(opfPath));
    if (!opfEntry) throw new Error('EPUB 清单文件缺失');
    const opf = decodeTextBytes(readZipEntry(bytes, opfEntry));
    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
    const title = opf.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i)?.[1]?.trim() || fallbackTitle;
    const author = opf.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i)?.[1]?.trim() || '';
    const manifest = new Map<string, { href: string; mediaType: string; id: string }>();
    const itemRe = /<item\b[^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = itemRe.exec(opf))) {
        const tag = m[0];
        const id = tag.match(/\bid="([^"]+)"/)?.[1] ?? '';
        const href = tag.match(/\bhref="([^"]+)"/)?.[1] ?? '';
        const mediaType = tag.match(/\bmedia-type="([^"]+)"/)?.[1] ?? '';
        if (id && href) manifest.set(id, { href, mediaType, id });
    }
    const spineIds: string[] = [];
    const refRe = /<itemref\b[^>]*\bidref="([^"]+)"/gi;
    while ((m = refRe.exec(opf))) spineIds.push(m[1]!);

    const chapters: { title: string; content: string }[] = [];
    for (const id of spineIds) {
        const item = manifest.get(id);
        if (!item || !/html|xml/i.test(item.mediaType)) continue;
        const path = resolveZipPath(opfDir, item.href);
        const entry = entries.get(path) ?? entries.get(decodeURIComponent(path));
        if (!entry) continue;
        const $ = cheerio.load(decodeTextBytes(readZipEntry(bytes, entry)));
        $('script, style').remove();
        const chTitle = $('h1, h2, h3, title').first().text().trim() || `第 ${chapters.length + 1} 节`;
        const paras: string[] = [];
        $('body p').each((_, el) => {
            const t = $(el).text().replace(/\u00a0/g, ' ').trim();
            if (t) paras.push(t);
        });
        let content = paras.length >= 2 ? paras.join('\n') : $('body').text();
        content = content.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        if (!content) continue;
        if (content.length < 30 && /^(目录|cover|contents?)$/i.test(chTitle)) continue;
        chapters.push({ title: chTitle, content });
    }
    if (!chapters.length) throw new Error('EPUB 里没有可读的章节');

    let cover = '';
    try {
        const images = Array.from(manifest.values()).filter(it => it.mediaType.startsWith('image/'));
        const coverItem = images.find(it => /cover/i.test(it.id) || /cover/i.test(it.href)) ?? images[0];
        if (coverItem) {
            const coverPath = resolveZipPath(opfDir, coverItem.href);
            const ce = entries.get(coverPath) ?? entries.get(decodeURIComponent(coverPath));
            if (ce) {
                const dir = `${DocumentDirectoryPath}/MeFly/novel_covers`;
                if (!(await exists(dir))) await mkdir(dir);
                const ext = coverPath.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
                const out = `${dir}/epub_${Date.now()}.${ext}`;
                await writeFile(out, bytesToBase64(readZipEntry(bytes, ce)), 'base64');
                cover = `file://${out}`;
            }
        }
    } catch {
        cover = '';
    }
    return {
        title: title.replace(/<[^>]+>/g, '').trim() || fallbackTitle,
        author: author.replace(/<[^>]+>/g, '').trim(),
        cover,
        chapters,
    };
}

export async function pickAndImportLocalNovel(): Promise<string | null> {
    const res = await DocumentPicker.getDocumentAsync({
        type: ['text/plain', 'application/epub+zip', 'application/octet-stream', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
    });
    if (res.canceled || !res.assets?.[0]) return null;
    const asset = res.assets[0];
    const name = asset.name || '未命名图书';
    const fallbackTitle = name.replace(/\.(txt|epub)$/i, '');
    const path = decodeURIComponent((asset.uri || '').replace(/^file:\/\//, ''));
    if (!path) throw new Error('没有拿到文件路径');
    const bytes = base64ToBytes(await readFile(path, 'base64'));
    const isEpub = /\.epub$/i.test(name) || (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04);
    let title = fallbackTitle;
    let author = '';
    let cover = '';
    let format = 'txt';
    let chapters: { title: string; content: string }[];
    if (isEpub) {
        format = 'epub';
        const parsed = await parseEpub(bytes, fallbackTitle);
        title = parsed.title;
        author = parsed.author;
        cover = parsed.cover;
        chapters = parsed.chapters;
    } else {
        const text = decodeTextBytes(bytes);
        if (!text.trim()) throw new Error('这个 TXT 文件是空的');
        chapters = splitTxtChapters(text, fallbackTitle);
    }
    const id = `nb_local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const now = Date.now();
    saveNovelBook(
        {
            id,
            title,
            author,
            cover,
            source_type: 'local',
            file_path: path,
            format,
            book_url: '',
            source_id: '',
            progress: 0,
            current_chapter: 0,
            current_offset: 0,
            total_chapters: chapters.length,
            last_read_at: null,
            created_at: now,
            updated_at: now,
        },
        chapters,
    );
    return id;
}

export async function openOnlineBook(item: NovelSearchItem): Promise<string> {
    const source = loadNovelSources().find(s => s.id === item.sourceId);
    if (!source) throw new Error('找不到这个书源');
    const bookId = `nb_${source.id}_${item.bookId}`;
    if (getNovelBook(bookId)) return bookId;
    const toc = await fetchOnlineToc(source, item.bookId);
    const now = Date.now();
    saveNovelBook(
        {
            id: bookId,
            title: item.title,
            author: item.author,
            cover: normalizeNovelCover(item.cover),
            source_type: 'online',
            file_path: '',
            format: 'online',
            book_url: item.bookId,
            source_id: source.id,
            progress: 0,
            current_chapter: 0,
            current_offset: 0,
            total_chapters: toc.length,
            last_read_at: null,
            created_at: now,
            updated_at: now,
        },
        toc.map(ch => ({
            title: ch.title,
            content: '',
            url: ch.ordinal ? `${ch.chapterId}|${ch.ordinal}` : ch.chapterId,
        })),
    );
    return bookId;
}