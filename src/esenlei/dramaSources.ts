import { getJsonSetting, getSetting, setSetting } from './db';

export type DramaSourceKind = 'bili' | 'cms';

export type DramaSource = {
    id: string;
    name: string;
    kind: DramaSourceKind;
    /** 苹果 CMS v10 JSON 采集接口（完整地址，如 https://host/api.php/provide/vod/） */
    api?: string;
    desc?: string;
    builtin?: boolean;
};

export const DEFAULT_DRAMA_SOURCES: DramaSource[] = [
    {
        id: 'bili',
        name: 'B站公开',
        kind: 'bili',
        desc: '公开视频与番剧 · 支持弹幕',
        builtin: true,
    },
];

const KEY_SOURCES = 'drama_sources_v1';
const KEY_ACTIVE = 'drama_active_source_v1';

export function normalizeSourceApi(input: string): string {
    let s = input.trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
    s = s.replace(/\s+/g, '').replace(/[?&]+$/, '');
    return s;
}

export function loadDramaSources(): DramaSource[] {
    const saved = getJsonSetting<DramaSource[]>(KEY_SOURCES, DEFAULT_DRAMA_SOURCES);
    if (!Array.isArray(saved) || saved.length === 0) return DEFAULT_DRAMA_SOURCES.map(s => ({ ...s }));
    const cleaned: DramaSource[] = [];
    for (const raw of saved) {
        if (!raw || typeof raw !== 'object') continue;
        if (raw.kind !== 'bili' && raw.kind !== 'cms') continue;
        const name = String(raw.name ?? '').trim();
        const id = String(raw.id ?? '').trim();
        if (!name || !id) continue;
        const api = raw.kind === 'cms' ? normalizeSourceApi(String(raw.api ?? '')) : undefined;
        if (raw.kind === 'cms' && !api) continue;
        if (cleaned.some(x => x.id === id)) continue;
        cleaned.push({
            id,
            name,
            kind: raw.kind,
            api,
            desc: String(raw.desc ?? ''),
            builtin: Boolean(raw.builtin),
        });
    }
    return cleaned.length > 0 ? cleaned : DEFAULT_DRAMA_SOURCES.map(s => ({ ...s }));
}

export function saveDramaSources(list: DramaSource[]) {
    const safe = list.length > 0 ? list : DEFAULT_DRAMA_SOURCES.map(s => ({ ...s }));
    setSetting(KEY_SOURCES, JSON.stringify(safe));
    const activeId = getSettingSafe(KEY_ACTIVE);
    if (!activeId || !safe.some(s => s.id === activeId)) {
        setSetting(KEY_ACTIVE, safe[0]!.id);
    }
}

function getSettingSafe(key: string): string {
    try {
        return getSetting(key, '') || '';
    } catch {
        return '';
    }
}

export function getActiveDramaSourceId(): string {
    const list = loadDramaSources();
    const saved = getSettingSafe(KEY_ACTIVE);
    if (saved && list.some(s => s.id === saved)) return saved;
    return list[0]!.id;
}

export function setActiveDramaSourceId(id: string) {
    setSetting(KEY_ACTIVE, id);
}

export function makeCmsSource(name: string, apiInput: string): DramaSource {
    const api = normalizeSourceApi(apiInput);
    let host = '自定义';
    try {
        host = new URL(api).host;
    } catch {
        // ignore
    }
    return {
        id: `cms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || host,
        kind: 'cms',
        api,
        desc: host,
        builtin: false,
    };
}

export function buildCmsUrl(api: string, params: Record<string, string | number | undefined>): string {
    const base = normalizeSourceApi(api);
    const q = Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== '')
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&');
    if (!q) return base;
    return base + (base.includes('?') ? '&' : '?') + q;
}

type CmsProbe = { list?: Array<{ vod_name?: string }>; total?: number; msg?: string };

/** 测试苹果 CMS 接口是否可用，返回样例数量（失败抛错） */
export async function testCmsSource(apiInput: string, timeoutMs = 12000): Promise<{ count: number; sample: string }> {
    const api = normalizeSourceApi(apiInput);
    if (!api) throw new Error('请填写接口地址');
    const url = buildCmsUrl(api, { ac: 'detail', pg: 1, _t: Date.now() });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent':
                    'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
                Accept: 'application/json, text/plain, */*',
            },
            signal: controller.signal,
        });
        if (!res.ok) throw new Error(`接口返回 ${res.status}`);
        const text = await res.text();
        let json: CmsProbe;
        try {
            json = JSON.parse(text) as CmsProbe;
        } catch {
            throw new Error('返回的不是苹果 CMS JSON 接口');
        }
        if (!Array.isArray(json.list)) throw new Error('接口里没有视频列表（list）');
        const sample = String(json.list[0]?.vod_name ?? '').slice(0, 20);
        return { count: json.list.length, sample };
    } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') throw new Error('连接超时，请检查网络或地址');
        throw e instanceof Error ? e : new Error('测试失败');
    } finally {
        clearTimeout(timer);
    }
}