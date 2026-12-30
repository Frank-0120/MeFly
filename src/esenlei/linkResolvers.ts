/**
 * 链接解析扩展：通用的视频 / 音频链接解析机制
 * 扩展是 JS 脚本，与音乐插件共用同一运行沙箱（可 require cheerio / axios / crypto-js 等），
 * 导出对象形如：
 *   module.exports = {
 *     platform: 'my_site',            // 唯一标识（必填）
 *     name: '示例站点',                // 显示名称
 *     match: ['example.com'],          // 链接匹配（包含即算命中，可写 /正则/）
 *     async resolve({ text, url }) {   // 返回 { title, videoUrl, cover, resolution, durationSec, headers, platform }
 *       return { title: '...', videoUrl: 'https://...' };
 *     },
 *   };
 * 主程序不内置任何平台的解析脚本，扩展由用户自行导入。
 */
import { compile, createSandboxEnv } from '@/core/plugin';

import { getJsonSetting, setSetting } from './db';

export type LinkResolver = {
    /** 扩展唯一标识（脚本里的 platform） */
    id: string;
    name: string;
    match: string[];
    enabled: boolean;
    source: string;
    updated_at: number;
};

export type LinkResolveResult = {
    platform: string;
    title: string;
    cover: string;
    videoUrl: string;
    resolution: string;
    durationSec: number;
    headers: Record<string, string>;
};

type ResolveInput = { text: string; url: string };
type ResolveFn = (input: ResolveInput) => unknown | Promise<unknown>;

type ResolverExport = {
    platform?: unknown;
    name?: unknown;
    match?: unknown;
    resolve?: unknown;
};

const STORE_KEY = 'link_resolvers_v1';

function normalizeMatch(raw: unknown): string[] {
    const arr = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
    const out: string[] = [];
    for (const item of arr) {
        if (typeof item !== 'string') continue;
        const s = item.trim();
        if (s && !out.includes(s)) out.push(s);
    }
    return out;
}

type CompiledResolver = { id: string; name: string; match: string[]; resolve: ResolveFn };

/** 编译扩展脚本并校验协议：必须导出 platform 与 resolve 函数 */
export function compileLinkResolver(source: string): CompiledResolver {
    const text = String(source ?? '').trim();
    if (!text) throw new Error('扩展脚本不能为空');
    let definition: unknown;
    try {
        definition = compile(text, createSandboxEnv(() => ({}))).definition;
    } catch (e) {
        throw new Error(`扩展脚本加载失败：${e instanceof Error ? e.message : String(e)}`);
    }
    const obj = (definition ?? {}) as ResolverExport;
    const id = typeof obj.platform === 'string' ? obj.platform.trim() : '';
    if (!id) throw new Error('扩展脚本缺少 platform（扩展唯一标识）');
    if (typeof obj.resolve !== 'function') throw new Error('扩展脚本缺少 resolve 函数');
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : id;
    return { id, name, match: normalizeMatch(obj.match), resolve: obj.resolve as ResolveFn };
}

function sanitizeStored(list: unknown): LinkResolver[] {
    if (!Array.isArray(list)) return [];
    const out: LinkResolver[] = [];
    for (const raw of list) {
        if (!raw || typeof raw !== 'object') continue;
        const r = raw as Record<string, unknown>;
        const id = typeof r.id === 'string' ? r.id.trim() : '';
        const source = typeof r.source === 'string' ? r.source : '';
        if (!id || !source) continue;
        if (out.some(x => x.id === id)) continue;
        out.push({
            id,
            name: typeof r.name === 'string' && r.name.trim() ? r.name.trim() : id,
            match: normalizeMatch(r.match),
            enabled: r.enabled !== false,
            source,
            updated_at: typeof r.updated_at === 'number' ? r.updated_at : 0,
        });
    }
    return out;
}

export function listLinkResolvers(): LinkResolver[] {
    return sanitizeStored(getJsonSetting<unknown>(STORE_KEY, []));
}

function saveAll(list: LinkResolver[]) {
    setSetting(STORE_KEY, JSON.stringify(list));
}

/** 导入 / 更新一个解析扩展：先编译校验脚本，再按 platform 覆盖写入 */
export function saveLinkResolver(source: string): LinkResolver {
    const compiled = compileLinkResolver(source);
    const list = listLinkResolvers();
    const next: LinkResolver = {
        id: compiled.id,
        name: compiled.name,
        match: compiled.match,
        enabled: true,
        source: source.trim(),
        updated_at: Date.now(),
    };
    const idx = list.findIndex(r => r.id === compiled.id);
    if (idx >= 0) list[idx] = next;
    else list.push(next);
    saveAll(list);
    return next;
}

export function setLinkResolverEnabled(id: string, enabled: boolean) {
    const list = listLinkResolvers();
    const target = list.find(r => r.id === id);
    if (!target) return;
    target.enabled = enabled;
    saveAll(list);
}

export function deleteLinkResolver(id: string) {
    saveAll(listLinkResolvers().filter(r => r.id !== id));
}

/** 从分享文案里提取出第一个链接（也识别裸 BV 号） */
export function extractLinkUrl(text: string): string | null {
    const m = text.match(/https?:\/\/[^\s\u3000，。；、！？"'<>]+/i);
    if (m?.[0]) return m[0].replace(/[).,;]+$/, '');
    const bv = text.match(/BV[0-9A-Za-z]{10,12}/);
    if (bv) return `https://www.bilibili.com/video/${bv[0]}`;
    return null;
}

function matchesResolver(r: LinkResolver, text: string): boolean {
    if (!r.match.length) return false;
    const lower = text.toLowerCase();
    for (const pattern of r.match) {
        if (pattern.startsWith('/') && pattern.lastIndexOf('/') > 0) {
            const end = pattern.lastIndexOf('/');
            const body = pattern.slice(1, end);
            const flags = pattern.slice(end + 1);
            try {
                if (new RegExp(body, flags || 'i').test(text)) return true;
            } catch {
                // 正则写错时退回包含匹配
            }
        }
        if (lower.includes(pattern.toLowerCase())) return true;
    }
    return false;
}

function sanitizeResult(raw: unknown, resolver: LinkResolver): LinkResolveResult {
    if (!raw || typeof raw !== 'object') throw new Error('解析扩展没有返回结果');
    const obj = raw as Record<string, unknown>;
    const videoUrl = typeof obj.videoUrl === 'string' ? obj.videoUrl.trim() : '';
    if (!videoUrl) throw new Error('解析扩展没有返回 videoUrl');
    const headers: Record<string, string> = {};
    if (obj.headers && typeof obj.headers === 'object') {
        for (const [k, v] of Object.entries(obj.headers as Record<string, unknown>)) {
            if (typeof v === 'string') headers[k] = v;
        }
    }
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : resolver.name;
    const platform = typeof obj.platform === 'string' && obj.platform.trim() ? obj.platform.trim() : resolver.name;
    return {
        platform,
        title,
        cover: typeof obj.cover === 'string' ? obj.cover : '',
        videoUrl,
        resolution: typeof obj.resolution === 'string' ? obj.resolution : '',
        durationSec: typeof obj.durationSec === 'number' && Number.isFinite(obj.durationSec) ? obj.durationSec : 0,
        headers,
    };
}

async function runResolver(resolver: LinkResolver, input: ResolveInput): Promise<LinkResolveResult> {
    const compiled = compileLinkResolver(resolver.source);
    const raw = await compiled.resolve(input);
    return sanitizeResult(raw, resolver);
}

/**
 * 解析一个分享链接：
 * - 指定 resolverId 时只用该扩展；
 * - 不指定时按链接自动匹配已启用的扩展，多个命中按顺序逐个尝试。
 */
export async function resolveLink(input: string, resolverId?: string): Promise<LinkResolveResult> {
    const text = input.trim();
    if (!text) throw new Error('请粘贴分享链接或分享文案');
    const url = extractLinkUrl(text);
    if (!url) throw new Error('没有从内容里识别到链接');
    const enabled = listLinkResolvers().filter(r => r.enabled);
    if (!enabled.length) throw new Error('还没有启用的解析扩展，请先在「解析扩展管理」里导入扩展脚本');
    let candidates: LinkResolver[];
    if (resolverId) {
        const chosen = enabled.find(r => r.id === resolverId);
        if (!chosen) throw new Error('选中的解析扩展不存在或已停用');
        candidates = [chosen];
    } else {
        candidates = enabled.filter(r => matchesResolver(r, text) || matchesResolver(r, url));
        if (!candidates.length) throw new Error('没有匹配这个链接的解析扩展，试试在「解析扩展管理」里导入对应的扩展');
    }
    let lastErr: Error | null = null;
    for (const r of candidates) {
        try {
            return await runResolver(r, { text, url });
        } catch (e) {
            lastErr = e instanceof Error ? e : new Error(String(e));
        }
    }
    throw lastErr ?? new Error('解析失败，请检查链接后重试');
}

/** 扩展脚本示例：粘贴脚本导入时展示，也作为占位提示 */
export const LINK_RESOLVER_TEMPLATE = [
    "const axios = require('axios');",
    'module.exports = {',
    "  platform: 'example_video',",
    "  name: '示例视频解析',",
    "  match: ['example.com'],",
    '  async resolve({ url }) {',
    "    const res = await axios.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, timeout: 15000 });",
    "    const html = typeof res.data === 'string' ? res.data : JSON.stringify(res.data);",
    '    const m = html.match(/"videoUrl"\\s*:\\s*"([^"]+)"/);',
    "    if (!m) throw new Error('没有找到视频地址');",
    '    return {',
    "      title: '示例视频',",
    "      videoUrl: m[1].replace(/\\\\u002F/g, '/').replace(/\\\\\\//g, '/'),",
    "      cover: '',",
    "      resolution: '1080P',",
    '      durationSec: 0,',
    '      headers: { Referer: url },',
    '    };',
    '  },',
    '};',
    '',
].join('\n');