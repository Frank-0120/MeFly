/**
 * 追剧内容源：BILIBILI 公开 Web 接口（无需登录）
 * 只读公开视频/番剧投稿，不接任何需要账号权限的内容。
 * 3.1.6：支持 B站扫码登录后获取 1080P / 1080P+ DASH 轨，并生成 ExoPlayer 可播放的本地 MPD。
 */
import { CachesDirectoryPath, writeFile } from '@dr.pogodin/react-native-fs';

import { biliCookie, type BiliAuth } from './biliAuth';

export type BiliVideo = {
    bvid: string;
    title: string;
    cover: string;
    author: string;
    durationSec: number;
    play: number;
    desc?: string;
};

export type BiliEpisode = {
    cid: number;
    part: string;
    durationSec: number;
};

export type BiliVideoDetail = {
    bvid: string;
    title: string;
    cover: string;
    author: string;
    desc: string;
    durationSec: number;
    episodes: BiliEpisode[];
};

const HEADERS: Record<string, string> = {
    // 桌面 Chrome UA：移动端 UA 会被 B站部分 PCDN 节点返回 403，桌面 UA 的 DASH 直链可正常 206
    'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    Referer: 'https://www.bilibili.com/',
    Accept: 'application/json, text/plain, */*',
};

async function getJson<T>(url: string, timeoutMs = 12000): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { headers: HEADERS, signal: controller.signal });
        if (!res.ok) {
            throw new Error(`网络请求失败（${res.status}）`);
        }
        const json = (await res.json()) as { code: number; message?: string; data?: T };
        if (json.code !== 0 || json.data == null) {
            throw new Error(json.message || `接口返回异常（${json.code}）`);
        }
        return json.data;
    } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') {
            throw new Error('请求超时，请检查网络后重试');
        }
        throw e instanceof Error ? e : new Error('网络请求失败');
    } finally {
        clearTimeout(timer);
    }
}

export function cleanHtml(input: unknown): string {
    const s = typeof input === 'string' ? input : '';
    return s
        .replace(/<[^>]+>/g, '')
        .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => {
            try {
                return String.fromCodePoint(parseInt(h, 16));
            } catch {
                return '';
            }
        })
        .replace(/&#(\d+);/g, (_, n: string) => {
            try {
                return String.fromCodePoint(parseInt(n, 10));
            } catch {
                return '';
            }
        })
        .replace(/&quot;/g, '"')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, ' ')
        .replace(/\r/g, '')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{2,}/g, '\n')
        .trim();
}

export function normalizeCover(url: unknown): string {
    const s = typeof url === 'string' ? url : '';
    if (!s) return '';
    if (s.startsWith('//')) return `https:${s}`;
    if (s.startsWith('http://')) return s.replace('http://', 'https://');
    return s;
}

function parseDuration(input: unknown): number {
    if (typeof input === 'number') return Math.max(0, Math.round(input));
    const s = typeof input === 'string' ? input : '';
    if (!s) return 0;
    const parts = s.split(':').map(x => Number(x) || 0);
    if (parts.length === 2) return parts[0]! * 60 + parts[1]!;
    if (parts.length === 3) return parts[0]! * 3600 + parts[1]! * 60 + parts[2]!;
    return Number(s) || 0;
}

type RawPopularItem = {
    bvid?: string;
    title?: string;
    pic?: string;
    owner?: { name?: string };
    duration?: number;
    stat?: { view?: number };
    desc?: string;
};

type RawSearchResult = {
    result?: Array<{
        bvid?: string;
        title?: string;
        pic?: string;
        author?: string;
        duration?: string;
        play?: number;
        description?: string;
    }>;
};

function mapVideo(v: RawPopularItem): BiliVideo {
    return {
        bvid: v.bvid ?? '',
        title: cleanHtml(v.title),
        cover: normalizeCover(v.pic),
        author: v.owner?.name ?? '',
        durationSec: parseDuration(v.duration),
        play: v.stat?.view ?? 0,
        desc: v.desc ?? '',
    };
}

export async function fetchPopular(page = 1, ps = 12): Promise<BiliVideo[]> {
    const data = await getJson<{ list?: RawPopularItem[] }>(
        `https://api.bilibili.com/x/web-interface/popular?ps=${ps}&pn=${page}`,
    );
    return (data.list ?? []).map(mapVideo).filter(v => v.bvid);
}

export async function searchVideos(keyword: string, page = 1): Promise<BiliVideo[]> {
    const data = await getJson<RawSearchResult & { numResults?: number; result?: unknown }>(
        `https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(
            keyword,
        )}&page=${page}`,
    );
    const list = Array.isArray(data.result) ? (data.result as RawSearchResult['result']) : [];
    return (list ?? [])
        .map(v => ({
            bvid: v.bvid ?? '',
            title: cleanHtml(v.title),
            cover: normalizeCover(v.pic),
            author: v.author ?? '',
            durationSec: parseDuration(v.duration),
            play: v.play ?? 0,
            desc: v.description ?? '',
        }))
        .filter(v => v.bvid);
}

export async function fetchVideoDetail(bvid: string): Promise<BiliVideoDetail> {
    const data = await getJson<{
        bvid?: string;
        title?: string;
        pic?: string;
        desc?: string;
        duration?: number;
        owner?: { name?: string };
        pages?: Array<{ cid?: number; part?: string; duration?: number }>;
        cid?: number;
    }>(`https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bvid)}`);
    const pages = (data.pages ?? [])
        .filter(p => typeof p.cid === 'number')
        .map((p, i) => ({
            cid: Number(p.cid),
            part: cleanHtml(p.part) || `第 ${i + 1} 集`,
            durationSec: Number(p.duration) || 0,
        }));
    return {
        bvid: data.bvid ?? bvid,
        title: cleanHtml(data.title),
        cover: normalizeCover(data.pic),
        author: data.owner?.name ?? '',
        desc: (data.desc ?? '').trim(),
        durationSec: Number(data.duration) || 0,
        episodes:
            pages.length > 0
                ? pages
                : data.cid
                  ? [{ cid: data.cid, part: '正片', durationSec: Number(data.duration) || 0 }]
                  : [],
    };
}

/** 取公开视频的直链（html5 单流 mp4），需要带 Referer 播放 */
export async function fetchPlayUrl(bvid: string, cid: number): Promise<string> {
    const data = await getJson<{
        durl?: Array<{ url?: string; backup_url?: string[] }>;
    }>(
        `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(
            bvid,
        )}&cid=${cid}&qn=64&fnval=1&fnver=0&fourk=0&platform=html5&high_quality=1`,
    );
    const first = data.durl?.[0];
    const url = first?.url || first?.backup_url?.[0];
    if (!url) {
        throw new Error('该视频暂不提供公开播放地址，可以到 B 站客户端观看');
    }
    return url;
}

export type BiliQualityOption = { qn: number; label: string };
export type BiliPlayInfo = {
    url: string;
    headers: Record<string, string>;
    cid: number;
    qn: number;
    qualityLabel: string;
    available: BiliQualityOption[];
    dash: boolean;
};

const QN_LABEL: Record<number, string> = {
    127: '8K',
    126: '杜比视界',
    125: 'HDR',
    120: '4K',
    116: '1080P60',
    112: '1080P+',
    80: '1080P',
    74: '720P60',
    64: '720P',
    32: '480P',
    16: '360P',
};

export function biliQualityLabel(qn: number): string {
    return QN_LABEL[qn] ?? `${qn}`;
}

function xmlEsc(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

type DashTrack = {
    id?: number;
    baseUrl?: string;
    base_url?: string;
    backupUrl?: string[];
    backup_url?: string[];
    bandwidth?: number;
    codecs?: string;
    mimeType?: string;
    mime_type?: string;
    width?: number;
    height?: number;
    frameRate?: string;
    frame_rate?: string;
    segment_base?: { initialization?: string; index_range?: string };
    segmentBase?: { initialization?: string; index_range?: string };
};

type PlayUrlData = {
    quality?: number;
    accept_quality?: number[];
    accept_description?: string[];
    timelength?: number;
    durl?: Array<{ url?: string; backup_url?: string[]; length?: number }>;
    dash?: {
        duration?: number;
        video?: DashTrack[];
        audio?: DashTrack[];
    };
};

function pickDashVideo(videos: DashTrack[], cap: number): DashTrack | null {
    const usable = videos.filter(v => {
        const sb = v.segment_base ?? v.segmentBase;
        const url = v.baseUrl ?? v.base_url;
        return !!url && !!sb?.initialization && !!sb?.index_range && (v.id ?? 0) > 0;
    });
    const allowed = usable.filter(v => (v.id ?? 0) <= cap);
    if (allowed.length === 0) return null;
    const bestQn = Math.max(...allowed.map(v => v.id ?? 0));
    const sameQn = allowed.filter(v => (v.id ?? 0) === bestQn);
    const avc = sameQn.filter(v => (v.codecs ?? '').toLowerCase().startsWith('avc1'));
    const pool = avc.length ? avc : sameQn;
    return pool.sort((a, b) => (b.bandwidth ?? 0) - (a.bandwidth ?? 0))[0] ?? null;
}

function pickDashAudio(audios: DashTrack[]): DashTrack | null {
    const usable = audios.filter(a => {
        const sb = a.segment_base ?? a.segmentBase;
        return !!(a.baseUrl ?? a.base_url) && !!sb?.initialization && !!sb?.index_range;
    });
    if (!usable.length) return null;
    const mp4a = usable.filter(a => (a.codecs ?? '').toLowerCase().startsWith('mp4a'));
    return (mp4a.length ? mp4a : usable).sort((a, b) => (b.bandwidth ?? 0) - (a.bandwidth ?? 0))[0] ?? null;
}

function buildDashMpd(video: DashTrack, audio: DashTrack, durationSec: number): string {
    const vUrl = video.baseUrl ?? video.base_url ?? '';
    const aUrl = audio.baseUrl ?? audio.base_url ?? '';
    const vSb = video.segment_base ?? video.segmentBase!;
    const aSb = audio.segment_base ?? audio.segmentBase!;
    const dur = Math.max(1, Math.round(durationSec || 0));
    const vCodec = video.codecs || 'avc1.640032';
    const aCodec = audio.codecs || 'mp4a.40.2';
    return `<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" type="static" mediaPresentationDuration="PT${dur}S" minBufferTime="PT2S">
  <Period duration="PT${dur}S">
    <AdaptationSet mimeType="video/mp4" contentType="video" segmentAlignment="true" startWithSAP="1" maxWidth="${video.width ?? 1920}" maxHeight="${video.height ?? 1080}">
      <Representation id="v" bandwidth="${video.bandwidth ?? 1000000}" codecs="${xmlEsc(vCodec)}" width="${video.width ?? 1920}" height="${video.height ?? 1080}" frameRate="${xmlEsc(video.frameRate ?? video.frame_rate ?? '30')}">
        <BaseURL>${xmlEsc(vUrl)}</BaseURL>
        <SegmentBase indexRange="${xmlEsc(vSb.index_range || '')}"><Initialization range="${xmlEsc(vSb.initialization || '')}"/></SegmentBase>
      </Representation>
    </AdaptationSet>
    <AdaptationSet mimeType="audio/mp4" contentType="audio" segmentAlignment="true" startWithSAP="1">
      <Representation id="a" bandwidth="${audio.bandwidth ?? 128000}" codecs="${xmlEsc(aCodec)}" audioSamplingRate="44100">
        <BaseURL>${xmlEsc(aUrl)}</BaseURL>
        <SegmentBase indexRange="${xmlEsc(aSb.index_range || '')}"><Initialization range="${xmlEsc(aSb.initialization || '')}"/></SegmentBase>
      </Representation>
    </AdaptationSet>
  </Period>
</MPD>`;
}

/**
 * 取播放信息：支持自动 / 4K / 1080P / 720P（DASH 需要登录，且用本地 MPD 合并视频 + 音频轨），
 * 未登录按 720P 封顶，DASH 不可用时回退到公开 html5 单流。
 */
export async function fetchPlayInfo(
    bvid: string,
    cid: number,
    opts?: { auth?: BiliAuth | null; qualityPref?: string },
): Promise<BiliPlayInfo> {
    const auth = opts?.auth ?? null;
    const pref = opts?.qualityPref ?? 'auto';
    const logged = !!auth?.isLogin && !!auth?.sessdata;
    const prefQn = pref === '4k' ? 120 : pref === '1080p' ? 80 : pref === '720p' ? 64 : pref === '1080p+' ? 112 : 127;
    const requestQn = !logged ? 64 : prefQn;
    const capQn = !logged ? 64 : prefQn;
    const playHeaders: Record<string, string> = {
        'User-Agent': HEADERS['User-Agent'] as string,
        Referer: 'https://www.bilibili.com/',
        Accept: 'application/json, text/plain, */*',
    };
    if (logged) playHeaders.Cookie = biliCookie(auth);

    let dashData: PlayUrlData | null = null;
    try {
        const res = await fetch(
            `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(bvid)}&cid=${cid}&qn=${requestQn}&fnval=4048&fnver=0&fourk=1&try_look=1`,
            { headers: playHeaders },
        );
        if (res.ok) {
            const json = (await res.json()) as { code: number; data?: PlayUrlData };
            if (json.code === 0 && json.data) dashData = json.data;
        }
    } catch {
        dashData = null;
    }

    if (dashData?.dash) {
        const video = pickDashVideo(dashData.dash.video ?? [], capQn);
        const audio = pickDashAudio(dashData.dash.audio ?? []);
        if (video && audio) {
            const qn = video.id ?? 64;
            // B站 dash.duration 单位是秒（timelength 才是毫秒）；以前误除以 1000 导致进度条只有几秒
            const dashSeconds = dashData.dash.duration && dashData.dash.duration > 0
                ? dashData.dash.duration
                : Math.max(1, Math.round((dashData.timelength ?? 0) / 1000));
            const mpd = buildDashMpd(video, audio, Math.max(1, Math.round(dashSeconds)));
            const safeName = `${bvid}_${cid}_${qn}`.replace(/[^a-zA-Z0-9_]/g, '_');
            const path = `${CachesDirectoryPath}/bili_dash_${safeName}.mpd`;
            await writeFile(path, mpd, 'utf8');
            const seen = new Set<number>();
            const available: BiliQualityOption[] = [];
            for (const v of dashData.dash.video ?? []) {
                const id = v.id ?? 0;
                if (id > 0 && id <= capQn && !seen.has(id)) {
                    seen.add(id);
                    available.push({ qn: id, label: biliQualityLabel(id) });
                }
            }
            available.sort((a, b) => b.qn - a.qn);
            if (!available.some(x => x.qn === qn)) available.unshift({ qn, label: biliQualityLabel(qn) });
            return {
                url: `file://${path}`,
                headers: {
                    Referer: 'https://www.bilibili.com/',
                    'User-Agent': HEADERS['User-Agent'] as string,
                    ...(logged && auth ? { Cookie: biliCookie(auth) } : {}),
                },
                cid,
                qn,
                qualityLabel: biliQualityLabel(qn),
                available,
                dash: true,
            };
        }
    }

    // 回退：html5 单流（公开内容，未登录最高通常 720P）
    const fallbackQn = logged && pref !== '720p' ? Math.min(80, capQn) : 64;
    let data: PlayUrlData | null = null;
    try {
        const res = await fetch(
            `https://api.bilibili.com/x/player/playurl?bvid=${encodeURIComponent(bvid)}&cid=${cid}&qn=${fallbackQn}&fnval=1&fnver=0&fourk=0&platform=html5&high_quality=1`,
            { headers: playHeaders },
        );
        if (res.ok) {
            const json = (await res.json()) as { code: number; data?: PlayUrlData };
            if (json.code === 0) data = json.data ?? null;
        }
    } catch {
        data = null;
    }
    const first = data?.durl?.[0];
    const url = first?.url || first?.backup_url?.[0];
    if (!url) {
        throw new Error('该视频暂不提供公开播放地址，可以到 B 站客户端观看');
    }
    const qn = data?.quality ?? 64;
    const available: BiliQualityOption[] = (data?.accept_quality ?? [qn])
        .filter(q => q <= fallbackQn)
        .map(q => ({ qn: q, label: biliQualityLabel(q) }));
    return {
        url,
        headers: {
            Referer: 'https://www.bilibili.com/',
            'User-Agent': HEADERS['User-Agent'] as string,
        },
        cid,
        qn,
        qualityLabel: biliQualityLabel(qn),
        available: available.length ? available : [{ qn, label: biliQualityLabel(qn) }],
        dash: false,
    };
}

export function formatDuration(sec: number): string {
    const s = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h} 小时 ${m} 分`;
    if (m > 0) return `${m} 分 ${String(r).padStart(2, '0')} 秒`;
    return `${r} 秒`;
}

export function formatShortDuration(sec: number): string {
    const s = Math.max(0, Math.round(sec || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const p = (n: number) => String(n).padStart(2, '0');
    if (h > 0) return `${h}:${p(m)}:${p(r)}`;
    return `${m}:${p(r)}`;
}

export function formatPlayCount(n: number): string {
    if (!n) return '';
    if (n >= 100000000) return `${(n / 100000000).toFixed(1)} 亿播放`;
    if (n >= 10000) return `${(n / 10000).toFixed(1)} 万播放`;
    return `${n} 播放`;
}

export const BILI_CATEGORIES = [
    { id: 'hot', label: '热门', keyword: '' },
    { id: 'anime', label: '动漫', keyword: '动漫' },
    { id: 'movie', label: '电影', keyword: '电影' },
    { id: 'tv', label: '美剧', keyword: '美剧' },
] as const;

export type DanmakuItem = {
    t: number;
    text: string;
    color: string;
};

function utf8ToString(u8: Uint8Array): string {
    let out = '';
    let i = 0;
    while (i < u8.length) {
        const c = u8[i++]!;
        if (c < 0x80) {
            out += String.fromCharCode(c);
        } else if (c < 0xe0) {
            out += String.fromCharCode(((c & 0x1f) << 6) | (u8[i++]! & 0x3f));
        } else if (c < 0xf0) {
            out += String.fromCharCode(
                ((c & 0x0f) << 12) | ((u8[i++]! & 0x3f) << 6) | (u8[i++]! & 0x3f),
            );
        } else {
            const cp =
                (((c & 0x07) << 18) |
                    ((u8[i++]! & 0x3f) << 12) |
                    ((u8[i++]! & 0x3f) << 6) |
                    (u8[i++]! & 0x3f)) -
                0x10000;
            out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
        }
    }
    return out;
}

function decodeEnt(s: string): string {
    return s
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

/** 拉取 B 站公开弹幕（接口是 raw deflate 的 XML，需先解压） */
export async function fetchDanmaku(cid: number): Promise<DanmakuItem[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
        const res = await fetch(
            `https://api.bilibili.com/x/v1/dm/list.so?oid=${encodeURIComponent(String(cid))}&_t=${Date.now()}`,
            {
                headers: {
                    'User-Agent': HEADERS['User-Agent']!,
                    Referer: 'https://www.bilibili.com/',
                    Accept: '*/*',
                },
                signal: controller.signal,
            },
        );
        if (!res.ok) throw new Error(`弹幕接口返回 ${res.status}`);
        const buf = await res.arrayBuffer();
        const u8 = new Uint8Array(buf);
        if (!u8.length) return [];
        let text: string;
        if (u8[0] === 0x3c) {
            text = utf8ToString(u8);
        } else {
            // pako 只在解码弹幕时用到，按需加载，避免影响启动
            const pako = require('pako') as typeof import('pako');
            let out: Uint8Array;
            try {
                out = pako.inflate(u8, { raw: true }) as Uint8Array;
            } catch {
                out = pako.inflate(u8) as Uint8Array;
            }
            text = utf8ToString(out);
        }
        const list: DanmakuItem[] = [];
        const re = /<d p="([^"]+)">([^<]*)<\/d>/g;
        let m: RegExpExecArray | null;
        while ((m = re.exec(text)) !== null) {
            const parts = (m[1] ?? '').split(',');
            const t = Number(parts[0]);
            const mode = Number(parts[1] ?? '1');
            const colorNum = Number(parts[3] ?? '16777215');
            if (!Number.isFinite(t)) continue;
            if (mode === 7 || mode === 8) continue; // 跳过高级定位弹幕
            const body = decodeEnt(m[2] ?? '').trim();
            if (!body) continue;
            list.push({
                t,
                text: body,
                color: `#${((colorNum || 0xffffff) & 0xffffff).toString(16).padStart(6, '0')}`,
            });
        }
        list.sort((a, b) => a.t - b.t);
        return list.slice(0, 800);
    } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') {
            throw new Error('弹幕请求超时');
        }
        throw e instanceof Error ? e : new Error('弹幕加载失败');
    } finally {
        clearTimeout(timer);
    }
}

export const BILI_HOT_KEYWORDS = [
    '葬送的芙莉莲',
    '怪奇物语',
    '奥本海默',
    '星际穿越',
    '沙丘2',
    '中国奇谭',
    '三体',
    '咒术回战',
];