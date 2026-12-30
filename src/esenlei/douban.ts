/**
 * 书影外部搜索：豆瓣公开搜索联想接口（无需登录 / 无需 Key）
 * 返回真实电影海报 / 图书封面与基础信息，用来给作品评分写评价。
 */
export type DoubanWork = {
    id: string;
    type: 'movie' | 'book';
    title: string;
    cover: string;
    year: string;
    rating: number | null;
    creator: string;
    tags: string;
    subtitle: string;
    abstract: string;
    url: string;
};

const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

export const DOUBAN_IMAGE_HEADERS = {
    'User-Agent': UA,
    Referer: 'https://www.douban.com/',
};

type RawCard = {
    type?: string;
    id?: string | number;
    title?: string;
    cover_url?: string;
    url?: string;
    abstract?: string;
    card_subtitle?: string;
};

export function upgradeDoubanCover(url: string): string {
    if (!url) return '';
    return url
        .replace('/view/photo/s_ratio_poster/', '/view/photo/l_ratio_poster/')
        .replace('/view/photo/m_ratio_poster/', '/view/photo/l_ratio_poster/')
        .replace('/view/subject/m/', '/view/subject/l/')
        .replace('/view/subject/s/', '/view/subject/l/');
}

function parseSubtitle(raw: string, type: 'movie' | 'book') {
    const segs = raw
        .split(' / ')
        .map(s => s.trim())
        .filter(Boolean);
    let rating: number | null = null;
    const first = segs[0] ?? '';
    const m = first.match(/^([\d.]+)\s*分$/);
    if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n)) rating = n;
    }
    const body = m ? segs.slice(1) : segs;
    let year = '';
    let creator = '';
    let tags = '';
    if (type === 'book') {
        creator = body[0] ?? '';
        year = body[1] ?? '';
        tags = body[2] ?? '';
    } else {
        const yi = body.findIndex(s => /^\d{4}/.test(s));
        if (yi >= 0) {
            year = body[yi] ?? '';
            tags = body[yi + 2] ?? '';
            creator = body[yi + 3] ?? '';
        } else {
            creator = body[0] ?? '';
        }
    }
    return { rating, year, creator, tags };
}

function mapCard(card: RawCard, type: 'movie' | 'book'): DoubanWork | null {
    const title = (card.title ?? '').trim();
    if (!title) return null;
    const sub = card.card_subtitle ?? '';
    const { rating, year, creator, tags } = parseSubtitle(sub, type);
    return {
        id: `${type}:${card.id ?? card.url ?? title}`,
        type,
        title,
        cover: upgradeDoubanCover(card.cover_url ?? ''),
        year,
        rating,
        creator,
        tags,
        subtitle: sub,
        abstract: (card.abstract ?? '').trim(),
        url: card.url ?? '',
    };
}

type RawBookSuggestion = {
    id?: string | number;
    title?: string;
    pic?: string;
    url?: string;
    year?: string;
    author_name?: string;
    type?: string;
};

function mapBookSuggestion(item: RawBookSuggestion): DoubanWork | null {
    const title = (item.title ?? '').trim();
    if (!title) return null;
    const creator = (item.author_name ?? '').trim();
    const year = (item.year ?? '').trim();
    const subtitle = [creator, year].filter(Boolean).join(' / ');
    return {
        id: `book:${item.id ?? item.url ?? title}`,
        type: 'book',
        title,
        cover: upgradeDoubanCover(item.pic ?? ''),
        year,
        rating: null,
        creator,
        tags: '',
        subtitle,
        abstract: '',
        url: item.url ?? '',
    };
}

export async function searchDouban(query: string, kind: 'movie' | 'novel', timeoutMs = 12000): Promise<DoubanWork[]> {
    const q = query.trim();
    if (!q) return [];
    const targetType = kind === 'movie' ? 'movie' : 'book';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const url =
            targetType === 'book'
                ? `https://book.douban.com/j/subject_suggest?q=${encodeURIComponent(q)}`
                : `https://www.douban.com/j/search_suggest?q=${encodeURIComponent(q)}`;
        const res = await fetch(url, {
            headers: {
                'User-Agent': UA,
                Referer: targetType === 'book' ? 'https://book.douban.com/' : 'https://www.douban.com/',
                Accept: 'application/json, text/plain, */*',
            },
            signal: controller.signal,
        });
        if (!res.ok) throw new Error(`搜索服务返回 ${res.status}`);
        const text = await res.text();
        let parsed: unknown;
        try {
            parsed = JSON.parse(text);
        } catch {
            throw new Error('搜索服务返回异常，请稍后重试');
        }
        let mapped: DoubanWork[];
        if (targetType === 'book') {
            const list = Array.isArray(parsed) ? (parsed as RawBookSuggestion[]) : [];
            mapped = list
                .map(mapBookSuggestion)
                .filter((w): w is DoubanWork => w !== null);
        } else {
            const json = parsed as { cards?: RawCard[] };
            const cards = Array.isArray(json.cards) ? json.cards : [];
            mapped = cards
                .filter(c => c.type === targetType)
                .map(c => mapCard(c, targetType))
                .filter((w): w is DoubanWork => w !== null);
        }
        const seen = new Set<string>();
        return mapped.filter(w => {
            const key = `${w.title}|${w.cover}`;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') {
            throw new Error('搜索超时，请检查网络后重试');
        }
        throw e instanceof Error ? e : new Error('搜索失败，请稍后重试');
    } finally {
        clearTimeout(timer);
    }
}