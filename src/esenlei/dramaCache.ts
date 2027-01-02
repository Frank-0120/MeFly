import { getObject, getOrCreateMMKV, setObject } from '@/infra/storage';

/** 追剧列表 / 详情 / 搜索的本地热缓存：存 MMKV，不写 SQLite，不触发 db 版本刷新 */
const STORE_ID = 'MeFly.DramaCache';
const INDEX_KEY = 'cache_index_v1';
const MAX_ENTRIES = 90;

type CacheRecord<T> = { at: number; value: T };
type IndexEntry = { k: string; at: number };

let store: ReturnType<typeof getOrCreateMMKV> | null = null;

function kv() {
    if (!store) store = getOrCreateMMKV(STORE_ID);
    return store;
}

function readIndex(): IndexEntry[] {
    const raw = getObject<unknown>(kv(), INDEX_KEY);
    if (!Array.isArray(raw)) return [];
    const list: IndexEntry[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue;
        const k = (item as IndexEntry).k;
        const at = (item as IndexEntry).at;
        if (
            typeof k === 'string' &&
            k &&
            typeof at === 'number' &&
            Number.isFinite(at)
        ) {
            list.push({ k, at });
        }
    }
    return list.slice(-MAX_ENTRIES);
}

export function getCachedDrama<T>(
    key: string,
): { value: T; at: number } | undefined {
    try {
        const rec = getObject<CacheRecord<T>>(kv(), key);
        if (
            !rec ||
            typeof rec !== 'object' ||
            typeof rec.at !== 'number' ||
            !('value' in rec)
        ) {
            return undefined;
        }
        return rec;
    } catch {
        return undefined;
    }
}

export function setCachedDrama<T>(key: string, value: T): void {
    try {
        const at = Date.now();
        if (!setObject(kv(), key, { at, value })) return;
        const index = readIndex().filter(item => item.k !== key);
        index.push({ k: key, at });
        while (index.length > MAX_ENTRIES) {
            const evicted = index.shift();
            if (evicted) kv().remove(evicted.k);
        }
        setObject(kv(), INDEX_KEY, index);
    } catch {
        // 缓存写失败不影响正常请求
    }
}
