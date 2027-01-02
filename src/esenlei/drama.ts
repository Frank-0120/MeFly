/**
 * 追剧统一数据层：B 站公开内容 + 苹果 CMS v10 JSON 采集源（多源切换）
 * 3.4.5：六个分类（热门 / 收藏 / 动漫 / 电影 / 日韩 / 欧美），动漫与电影支持实时大图轮播；
 * 收藏在本机持久化；日韩 / 欧美优先按 CMS 地区分类筛选，B 站多关键词合并。
 */
import {
    cleanHtml,
    fetchPlayInfo,
    fetchPopular,
    fetchVideoDetail,
    normalizeCover,
    searchVideos,
} from './bili';
import { getBiliAuth } from './biliAuth';
import { getSetting } from './db';
import { isSameDramaWork, mergeCmsCandidates } from './dramaMerge';
import { buildCmsUrl, type DramaSource } from './dramaSources';

export type DramaSearchCandidate = {
    sourceId: string;
    sourceName: string;
    work: DramaWork;
    ms: number;
};

export type DramaSearchGroup = {
    key: string;
    work: DramaWork;
    candidates: DramaSearchCandidate[];
};

export type DramaCategory =
    | 'hot'
    | 'favorites'
    | 'anime'
    | 'movie'
    | 'jpkr'
    | 'west';

export const DRAMA_CATEGORIES: {
    id: DramaCategory;
    label: string;
    keyword: string;
}[] = [
    { id: 'hot', label: '热门', keyword: '' },
    { id: 'favorites', label: '收藏', keyword: '' },
    { id: 'anime', label: '动漫', keyword: '动漫' },
    { id: 'movie', label: '电影', keyword: '电影' },
    { id: 'jpkr', label: '日韩', keyword: '日韩剧' },
    { id: 'west', label: '欧美', keyword: '欧美剧' },
];

export type DramaPageResult = {
    works: DramaWork[];
    page: number;
    hasMore: boolean;
};

type CmsItem = {
    vod_id?: number | string;
    vod_name?: string;
    type_name?: string;
    vod_pic?: string;
    vod_remarks?: string;
    vod_year?: string;
    vod_area?: string;
    vod_actor?: string;
    vod_director?: string;
    vod_content?: string;
    vod_blurb?: string;
    vod_score?: string | number;
    vod_play_from?: string;
    vod_play_url?: string;
    vod_pubdate?: string;
};

export type DramaWork = {
    key: string;
    sourceId: string;
    id: string;
    title: string;
    cover: string;
    author: string;
    durationSec: number;
    play: number;
    remarks: string;
    typeName: string;
    year: string;
    area: string;
    desc: string;
    raw?: CmsItem;
};

export type DramaEpisode = {
    name: string;
    url?: string;
    cid?: number;
    durationSec?: number;
};

export type DramaDetail = {
    work: DramaWork;
    title: string;
    cover: string;
    author: string;
    desc: string;
    year: string;
    area: string;
    remarks: string;
    typeName: string;
    episodes: DramaEpisode[];
    isBili: boolean;
};

export const DRAMA_QUALITY_OPTIONS = [
    { value: 'auto', label: '自动' },
    { value: '4k', label: '4K' },
    { value: '1080p', label: '1080P' },
    { value: '720p', label: '720P' },
] as const;

/** 统一追剧清晰度设置：旧版本的 1080p+ 归到 1080p，其余无效值回到自动 */
export function normalizeDramaQuality(value?: string | null): string {
    if (
        value === '4k' ||
        value === '1080p' ||
        value === '720p' ||
        value === 'auto'
    )
        return value;
    if (value === '1080p+') return '1080p';
    return 'auto';
}

export type PlayInfo = {
    url: string;
    headers?: Record<string, string>;
    cid?: number;
    qn?: number;
    qualityLabel?: string;
    available?: { qn: number; label: string }[];
    dash?: boolean;
};

const UA =
    'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

/** 首次加载 / 列表 / 详情统一 10 秒超时：到点就提示重试或换源，不再让用户干等 */
export const CMS_TIMEOUT_MS = 10000;

export function workKey(sourceId: string, id: string): string {
    return sourceId === 'bili' ? id : `${sourceId}:${id}`;
}

export function splitWorkKey(key: string): { sourceId: string; id: string } {
    const i = key.indexOf(':');
    if (i < 0) return { sourceId: 'bili', id: key };
    return { sourceId: key.slice(0, i), id: key.slice(i + 1) };
}

function fixPic(url: unknown): string {
    const s = typeof url === 'string' ? url.trim() : '';
    if (!s) return '';
    if (s.startsWith('//')) return `https:${s}`;
    return s;
}

function mapCmsItem(source: DramaSource, item: CmsItem): DramaWork {
    const id = String(item.vod_id ?? '');
    const title = cleanHtml(item.vod_name ?? '') || '未命名';
    const typeName = cleanHtml(item.type_name ?? '');
    const year = String(item.vod_year ?? '').trim();
    const area = cleanHtml(item.vod_area ?? '');
    const remarks = cleanHtml(item.vod_remarks ?? '');
    const desc = cleanHtml(item.vod_content ?? item.vod_blurb ?? '');
    return {
        key: workKey(source.id, id),
        sourceId: source.id,
        id,
        title,
        cover: fixPic(item.vod_pic),
        author: [typeName, year].filter(Boolean).join(' · '),
        durationSec: 0,
        play: 0,
        remarks,
        typeName,
        year,
        area,
        desc,
        raw: item,
    };
}

function mapBiliVideo(
    source: DramaSource,
    v: {
        bvid: string;
        title: string;
        cover: string;
        author: string;
        durationSec: number;
        play: number;
        desc?: string;
    },
): DramaWork {
    return {
        key: workKey(source.id, v.bvid),
        sourceId: source.id,
        id: v.bvid,
        title: v.title,
        cover: normalizeCover(v.cover),
        author: v.author,
        durationSec: v.durationSec,
        play: v.play,
        remarks: '',
        typeName: 'B站公开',
        year: '',
        area: '',
        desc: v.desc ?? '',
    };
}

type RawCmsClass = {
    type_id?: number | string;
    type_name?: string;
    type_pid?: number | string;
};

type CmsClass = { id: string; name: string; pid: string };

type CmsResponse = {
    list?: CmsItem[];
    class?: RawCmsClass[];
    page?: number | string;
    pagecount?: number | string;
    total?: number | string;
    msg?: string;
};

const classCache = new Map<string, CmsClass[]>();

async function cmsFetch(
    source: DramaSource,
    params: Record<string, string | number | undefined>,
    timeoutMs = CMS_TIMEOUT_MS,
): Promise<CmsResponse> {
    if (!source.api) throw new Error('这个追剧源没有填写接口地址');
    const url = buildCmsUrl(source.api, { ...params, _t: Date.now() });
    const controller = new AbortController();
    const timer = setTimeout(
        () => controller.abort(),
        Math.max(1000, timeoutMs),
    );
    try {
        const res = await fetch(url, {
            headers: {
                'User-Agent': UA,
                Accept: 'application/json, text/plain, */*',
            },
            signal: controller.signal,
        });
        if (!res.ok) throw new Error(`源返回 ${res.status}`);
        const text = await res.text();
        let json: CmsResponse;
        try {
            json = JSON.parse(text) as CmsResponse;
        } catch {
            throw new Error('这个源返回的不是苹果 CMS JSON');
        }
        if (!Array.isArray(json.list) && !Array.isArray(json.class)) {
            throw new Error(json.msg || '这个源返回的数据格式不对');
        }
        return json;
    } catch (e) {
        // 第三方苹果 CMS 源失效时统一提示：保留源入口，让用户换源或更新源
        if (
            e instanceof Error &&
            (e.name === 'AbortError' || /abort/i.test(e.message))
        ) {
            throw new Error(
                `请求超时（${Math.round(
                    timeoutMs / 1000,
                )} 秒），请点重试或换个源`,
            );
        }
        if (e instanceof Error && e.message === '这个追剧源没有填写接口地址')
            throw e;
        throw new Error('当前源失效，换源或更新源');
    } finally {
        clearTimeout(timer);
    }
}

function classCacheKey(source: DramaSource): string {
    return `${source.id}|${source.api ?? ''}`;
}

async function getCmsClasses(
    source: DramaSource,
    timeoutMs = CMS_TIMEOUT_MS,
): Promise<CmsClass[]> {
    const key = classCacheKey(source);
    const cached = classCache.get(key);
    if (cached) return cached;
    try {
        const json = await cmsFetch(source, { ac: 'list' }, timeoutMs);
        const list: CmsClass[] = (json.class ?? [])
            .map(c => ({
                id: String(c.type_id ?? ''),
                name: cleanHtml(c.type_name ?? ''),
                pid: String(c.type_pid ?? '0'),
            }))
            .filter(c => c.id && c.name);
        if (list.length > 0) classCache.set(key, list);
        return list;
    } catch {
        return [];
    }
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => {
            const err = new Error(
                `请求超时（${Math.round(
                    timeoutMs / 1000,
                )} 秒），请点重试或换个源`,
            );
            err.name = 'AbortError';
            reject(err);
        }, Math.max(1000, timeoutMs));
        promise.then(
            v => {
                clearTimeout(timer);
                resolve(v);
            },
            e => {
                clearTimeout(timer);
                reject(e);
            },
        );
    });
}

/** 解析 CMS 分类表中的大分类对应子类型（如 动漫片 → 国产动漫 / 日韩动漫；日韩 → 日剧 / 韩剧） */
function resolveCategoryTypes(
    classes: CmsClass[],
    category: 'anime' | 'movie' | 'jpkr' | 'west',
): { id: string; label: string }[] {
    if (classes.length === 0) return [];
    const isVariety = (n: string) => /综艺/.test(n);
    const isAnimeName = (n: string) => /动漫|动画/.test(n);
    if (category === 'jpkr') {
        const matched = classes.filter(
            c =>
                !isVariety(c.name) &&
                !isAnimeName(c.name) &&
                /(日剧|韩剧|日韩剧|韩国剧|日本剧)/.test(c.name),
        );
        return matched.map(c => ({ id: c.id, label: c.name }));
    }
    if (category === 'west') {
        const matched = classes.filter(
            c =>
                !isVariety(c.name) &&
                !isAnimeName(c.name) &&
                /(欧美剧|美国剧|美剧|英剧)/.test(c.name),
        );
        return matched.map(c => ({ id: c.id, label: c.name }));
    }
    const roots = classes.filter(c => !c.pid || c.pid === '0');
    const isMovieName = (n: string) =>
        n === '电影' || n === '电影片' || /^电影(片)?$/.test(n);
    const root =
        category === 'anime'
            ? roots.find(c => /^(动漫|动漫片|动画|动画片)$/.test(c.name)) ??
              roots.find(c => /动漫|动画/.test(c.name))
            : roots.find(c => isMovieName(c.name)) ??
              roots.find(c => /^电影/.test(c.name));
    if (!root) {
        // 分类表结构不标准时：退一步找同名类型本身
        const fallback = classes.find(c =>
            category === 'anime'
                ? /动漫|动画/.test(c.name)
                : /^电影/.test(c.name),
        );
        return fallback ? [{ id: fallback.id, label: fallback.name }] : [];
    }
    const children = classes.filter(
        c => c.pid === root.id && c.id !== root.id && !/伦理|福利/.test(c.name),
    );
    const picked = children.length > 0 ? children : [root];
    return picked.map(c => ({ id: c.id, label: c.name }));
}

function regionMatches(
    typeName: string,
    area: string,
    category: 'jpkr' | 'west',
): boolean {
    const t = `${typeName} ${area}`;
    if (/综艺/.test(t) || /动漫|动画/.test(t)) return false;
    return category === 'jpkr'
        ? /(日剧|韩剧|日韩|日本|韩国)/.test(t)
        : /(欧美|美国|美剧|英剧|英国)/.test(t);
}

const BILI_REGION_QUERIES: Record<'jpkr' | 'west', string[]> = {
    jpkr: ['日剧', '韩剧', '日韩剧', '日本电视剧', '韩国电视剧'],
    west: ['美剧', '欧美剧', '英剧', '欧美电视剧'],
};

const BILI_REGION_FILTER: Record<'jpkr' | 'west', RegExp> = {
    jpkr: /(日剧|韩剧|日韩|日本|韩国)/,
    west: /(美剧|欧美|英剧|美国|英国)/,
};

function parseCount(value: unknown): number {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

async function fetchBiliRegion(
    source: DramaSource,
    category: 'jpkr' | 'west',
): Promise<DramaWork[]> {
    const queries = BILI_REGION_QUERIES[category];
    const settled = await Promise.allSettled(
        queries.map(q => searchVideos(q, 1)),
    );
    const merged: DramaWork[] = [];
    const seen = new Set<string>();
    let firstError: unknown = null;
    for (const r of settled) {
        if (r.status === 'rejected') {
            if (!firstError) firstError = r.reason;
            continue;
        }
        for (const v of r.value) {
            if (!v.bvid || seen.has(v.bvid)) continue;
            seen.add(v.bvid);
            merged.push(mapBiliVideo(source, v));
        }
    }
    if (merged.length === 0 && firstError) {
        throw firstError instanceof Error
            ? firstError
            : new Error('搜索失败，请稍后重试');
    }
    const filter = BILI_REGION_FILTER[category];
    const matched = merged.filter(w => filter.test(`${w.title} ${w.desc}`));
    return (matched.length > 0 ? matched : merged).slice(0, 36);
}

export async function fetchDramaList(
    source: DramaSource,
    category: DramaCategory,
    page = 1,
    timeoutMs = CMS_TIMEOUT_MS,
): Promise<DramaPageResult> {
    const safePage = Math.max(1, Math.floor(page));

    // 收藏由本机数据库提供，不走网络
    if (category === 'favorites') {
        return { works: [], page: 1, hasMore: false };
    }

    if (source.kind === 'bili') {
        if (category === 'hot') {
            // 热门推荐固定 16 部（三列排布），不分页
            if (safePage > 1)
                return { works: [], page: safePage, hasMore: false };
            const list = await withTimeout(fetchPopular(1, 16), timeoutMs);
            return {
                works: list.slice(0, 16).map(v => mapBiliVideo(source, v)),
                page: 1,
                hasMore: false,
            };
        }
        if (category === 'jpkr' || category === 'west') {
            if (safePage > 1)
                return { works: [], page: safePage, hasMore: false };
            const works = await withTimeout(
                fetchBiliRegion(source, category),
                timeoutMs,
            );
            return { works, page: 1, hasMore: false };
        }
        const cat = DRAMA_CATEGORIES.find(c => c.id === category);
        const list = await withTimeout(
            searchVideos(cat?.keyword || '电影', safePage),
            timeoutMs,
        );
        const works = list.map(v => mapBiliVideo(source, v));
        return {
            works,
            page: safePage,
            hasMore: works.length >= 20 && safePage < 10,
        };
    }

    if (category === 'hot') {
        const json = await cmsFetch(source, { ac: 'detail', pg: 1 }, timeoutMs);
        const works = (json.list ?? [])
            .map(item => mapCmsItem(source, item))
            .filter(w => w.id && w.title)
            .slice(0, 16);
        return { works, page: 1, hasMore: false };
    }

    const classes = await getCmsClasses(source, timeoutMs);
    const types = resolveCategoryTypes(classes, category);
    const params: Record<string, string | number | undefined> = {
        ac: 'detail',
        pg: safePage,
    };
    if (types.length > 0) {
        // 苹果 CMS 支持 t 传逗号分隔的多个子分类，等价于「该大分类下的全部」
        params.t = types.map(t => t.id).join(',');
    }

    const json = await cmsFetch(source, params, timeoutMs);
    const rawList = json.list ?? [];
    let works = rawList
        .map(item => mapCmsItem(source, item))
        .filter(w => w.id && w.title);
    // 分类表拿不到时退化为客户端过滤，避免把无关内容混进分类
    if (types.length === 0) {
        const filtered =
            category === 'anime'
                ? works.filter(w => /动漫|动画/.test(w.typeName))
                : category === 'movie'
                ? works.filter(w => /电影/.test(w.typeName))
                : works.filter(w =>
                      regionMatches(w.typeName, w.area, category),
                  );
        if (filtered.length > 0 || works.length === 0) works = filtered;
    }
    const totalPages = parseCount(json.pagecount);
    const hasMore =
        totalPages > 0 ? safePage < totalPages : rawList.length >= 20;
    return { works, page: safePage, hasMore };
}

export async function searchDramaWorks(
    source: DramaSource,
    keyword: string,
    timeoutMs = CMS_TIMEOUT_MS,
): Promise<DramaWork[]> {
    const q = keyword.trim();
    if (!q) return [];
    if (source.kind === 'bili') {
        const list = await withTimeout(searchVideos(q, 1), timeoutMs);
        return list.map(v => mapBiliVideo(source, v));
    }
    const json = await cmsFetch(
        source,
        { ac: 'detail', wd: q, pg: 1 },
        timeoutMs,
    );
    return (json.list ?? [])
        .map(item => mapCmsItem(source, item))
        .filter(w => w.id && w.title)
        .slice(0, 36);
}

function parseEpisodes(item: CmsItem): DramaEpisode[] {
    const froms = String(item.vod_play_from ?? '').split('$$$');
    const groups = String(item.vod_play_url ?? '').split('$$$');
    if (groups.length === 0 || !groups[0]) return [];
    let best = -1;
    groups.forEach((g, i) => {
        if (!g) return;
        if (best < 0) best = i;
        const from = froms[i] ?? '';
        if (/m3u8/i.test(from) || /m3u8/i.test(g)) {
            best = i;
        }
    });
    if (best < 0) return [];
    const rawGroup = groups[best] ?? '';
    const eps: DramaEpisode[] = [];
    rawGroup.split('#').forEach((seg, i) => {
        const s = seg.trim();
        if (!s) return;
        const dollar = s.indexOf('$');
        let name = `第 ${i + 1} 集`;
        let url = s;
        if (dollar >= 0) {
            name = s.slice(0, dollar).trim() || name;
            url = s.slice(dollar + 1).trim();
        }
        if (!url) return;
        eps.push({ name, url });
    });
    return eps;
}

export async function fetchDramaDetail(
    source: DramaSource,
    work: DramaWork,
    timeoutMs = CMS_TIMEOUT_MS,
): Promise<DramaDetail> {
    if (source.kind === 'bili') {
        const info = await withTimeout(fetchVideoDetail(work.id), timeoutMs);
        const episodes: DramaEpisode[] = info.episodes.map((ep, i) => ({
            name: ep.part || `第 ${i + 1} 集`,
            cid: ep.cid,
            durationSec: ep.durationSec,
        }));
        const detailWork: DramaWork = {
            ...work,
            title: info.title || work.title,
            cover: info.cover || work.cover,
            author: info.author || work.author,
            desc: info.desc || work.desc,
            durationSec: info.durationSec,
        };
        return {
            work: detailWork,
            title: detailWork.title,
            cover: detailWork.cover,
            author: detailWork.author,
            desc: detailWork.desc,
            year: '',
            area: '',
            remarks: '',
            typeName: 'B站公开',
            episodes,
            isBili: true,
        };
    }
    let item: CmsItem | undefined = work.raw;
    if (!item || !item.vod_play_url) {
        const json = await cmsFetch(
            source,
            { ac: 'detail', ids: work.id },
            timeoutMs,
        );
        item = json.list?.[0];
    }
    if (!item) throw new Error('这个源里没有找到这部作品');
    const mapped = mapCmsItem(source, item);
    const episodes = parseEpisodes(item);
    if (episodes.length === 0)
        throw new Error('这个源没有给出可播放的剧集地址');
    return {
        work: mapped,
        title: mapped.title,
        cover: mapped.cover || work.cover,
        author: [
            cleanHtml(item.vod_director ?? ''),
            cleanHtml(item.vod_actor ?? ''),
        ]
            .filter(Boolean)
            .join(' / '),
        desc: mapped.desc || work.desc,
        year: mapped.year,
        area: mapped.area,
        remarks: mapped.remarks,
        typeName: mapped.typeName,
        episodes,
        isBili: false,
    };
}

export async function fetchDramaPlay(
    source: DramaSource,
    detail: DramaDetail,
    epIndex: number,
    qualityOverride?: string,
): Promise<PlayInfo> {
    const ep = detail.episodes[epIndex];
    if (!ep) throw new Error('没有这一集');
    if (source.kind === 'bili') {
        if (!ep.cid) throw new Error('没有拿到这一集的编号');
        const auth = getBiliAuth();
        const qualityPref = normalizeDramaQuality(
            qualityOverride ?? getSetting('drama_default_quality', 'auto'),
        );
        const info = await fetchPlayInfo(detail.work.id, ep.cid, {
            auth,
            qualityPref,
        });
        return {
            url: info.url,
            cid: ep.cid,
            headers: info.headers,
            qn: info.qn,
            qualityLabel: info.qualityLabel,
            available: info.available,
            dash: info.dash,
        };
    }
    if (!ep.url) throw new Error('这一集没有播放地址');
    return {
        url: ep.url,
        headers: { 'User-Agent': UA },
        qualityLabel: '源画质',
        available: [{ qn: 0, label: '源画质' }],
    };
}

export type DramaMultiSearchResult = {
    groups: DramaSearchGroup[];
    bili: DramaWork[];
    failedSources: number;
};

/** 多源搜索：所有 CMS 源并发查，同名同年合并；B站结果单独返回，不参与合并 */
export async function searchDramaMulti(
    sources: DramaSource[],
    keyword: string,
    timeoutMs = CMS_TIMEOUT_MS,
): Promise<DramaMultiSearchResult> {
    const q = keyword.trim();
    if (!q) return { groups: [], bili: [], failedSources: 0 };
    const cmsSources = sources.filter(s => s.kind === 'cms' && !!s.api);
    const biliSources = sources.filter(s => s.kind === 'bili');

    const cmsSettled = await Promise.all(
        cmsSources.map(async source => {
            const started = Date.now();
            try {
                const works = await searchDramaWorks(source, q, timeoutMs);
                return {
                    source,
                    works,
                    ms: Date.now() - started,
                    failed: false,
                };
            } catch {
                return {
                    source,
                    works: [] as DramaWork[],
                    ms: Date.now() - started,
                    failed: true,
                };
            }
        }),
    );
    const biliSettled = await Promise.all(
        biliSources.map(async source => {
            try {
                return await searchDramaWorks(source, q, timeoutMs);
            } catch {
                return [] as DramaWork[];
            }
        }),
    );

    const candidates: DramaSearchCandidate[] = [];
    let failedSources = 0;
    for (const r of cmsSettled) {
        if (r.failed) failedSources += 1;
        for (const work of r.works) {
            candidates.push({
                sourceId: r.source.id,
                sourceName: r.source.name,
                work,
                ms: r.ms,
            });
        }
    }
    return {
        groups: mergeCmsCandidates(candidates),
        bili: biliSettled.flat(),
        failedSources,
    };
}

/** 找同一作品在其他 CMS 源的条目：只认同名同年，避免误合并 */
export async function findDramaAlternatives(
    sources: DramaSource[],
    target: DramaWork,
    timeoutMs = 6000,
): Promise<DramaSearchCandidate[]> {
    const cmsSources = sources.filter(
        s => s.kind === 'cms' && !!s.api && s.id !== target.sourceId,
    );
    if (cmsSources.length === 0) return [];
    const results = await Promise.all(
        cmsSources.map(async source => {
            const started = Date.now();
            try {
                const works = await searchDramaWorks(
                    source,
                    target.title,
                    timeoutMs,
                );
                const hit = works.find(w => isSameDramaWork(w, target));
                return hit
                    ? {
                          sourceId: source.id,
                          sourceName: source.name,
                          work: hit,
                          ms: Date.now() - started,
                      }
                    : null;
            } catch {
                return null;
            }
        }),
    );
    return results
        .filter((r): r is DramaSearchCandidate => r !== null)
        .sort((a, b) => a.ms - b.ms);
}

export type DramaSpeedResult = { ok: boolean; ms: number; error?: string };

function speedErrorText(e: unknown): string {
    if (
        e instanceof Error &&
        (e.name === 'AbortError' || /abort/i.test(e.message))
    )
        return '连接超时';
    return e instanceof Error ? e.message : '连接失败';
}

/** 源响应测速：CMS 请求一页列表 / B站请求热门，比较到数据返回的耗时 */
export async function testDramaSourceSpeed(
    source: DramaSource,
    timeoutMs = 6000,
): Promise<DramaSpeedResult> {
    const started = Date.now();
    try {
        if (source.kind === 'bili') {
            await withTimeout(fetchPopular(1, 1), timeoutMs);
            return { ok: true, ms: Date.now() - started };
        }
        if (!source.api) throw new Error('未填写接口地址');
        const url = buildCmsUrl(source.api, {
            ac: 'detail',
            pg: 1,
            _t: Date.now(),
        });
        const controller = new AbortController();
        const timer = setTimeout(
            () => controller.abort(),
            Math.max(1000, timeoutMs),
        );
        try {
            const res = await fetch(url, {
                headers: {
                    'User-Agent': UA,
                    Accept: 'application/json, text/plain, */*',
                },
                signal: controller.signal,
            });
            if (!res.ok) throw new Error(`源返回 ${res.status}`);
            const text = await res.text();
            let json: CmsResponse;
            try {
                json = JSON.parse(text) as CmsResponse;
            } catch {
                throw new Error('返回格式不正确');
            }
            if (!Array.isArray(json.list) && !Array.isArray(json.class)) {
                throw new Error('返回格式不正确');
            }
            return { ok: true, ms: Date.now() - started };
        } finally {
            clearTimeout(timer);
        }
    } catch (e) {
        return {
            ok: false,
            ms: Date.now() - started,
            error: speedErrorText(e),
        };
    }
}

/** 稳定的源测速：连续测多次取平均值；首次失败直接返回，避免在坏源上反复等待 */
export async function testDramaSourceSpeedStable(
    source: DramaSource,
    opts?: { samples?: number; timeoutMs?: number },
): Promise<DramaSpeedResult> {
    if (source.kind === 'bili')
        return { ok: false, ms: 0, error: 'B站不参与测速' };
    const samples = Math.max(1, opts?.samples ?? 2);
    const timeoutMs = Math.max(1000, opts?.timeoutMs ?? 4000);
    const times: number[] = [];
    for (let i = 0; i < samples; i += 1) {
        if (i > 0) await new Promise(resolve => setTimeout(resolve, 120));
        const res = await testDramaSourceSpeed(source, timeoutMs);
        if (!res.ok) {
            if (i === 0) return res;
            break;
        }
        times.push(res.ms);
    }
    if (times.length === 0) return { ok: false, ms: 0, error: '连接失败' };
    return {
        ok: true,
        ms: Math.round(times.reduce((sum, ms) => sum + ms, 0) / times.length),
    };
}

/** 针对某部作品测当前源：强制发起一次详情请求，拿到真实响应耗时和详情 */
export async function testDramaWorkSpeed(
    source: DramaSource,
    work: DramaWork,
    timeoutMs = 6000,
): Promise<{ ok: boolean; ms: number; detail?: DramaDetail; error?: string }> {
    const started = Date.now();
    try {
        const probe =
            source.kind === 'cms' ? { ...work, raw: undefined } : work;
        const detail = await fetchDramaDetail(source, probe, timeoutMs);
        return { ok: true, ms: Date.now() - started, detail };
    } catch (e) {
        return {
            ok: false,
            ms: Date.now() - started,
            error: speedErrorText(e),
        };
    }
}
