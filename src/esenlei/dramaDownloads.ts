/**
 * 追剧下载管理：本地任务持久化 + 串行下载。
 * - 普通 mp4 / B站单流：直接下载到本地文件
 * - CMS m3u8（明文或标准 AES-128 加密）：逐段下载、解密后合并为一个 .ts 文件
 * 任务记录保存在 SQLite（drama_downloads），重启应用后保留。
 */
import {
    CachesDirectoryPath,
    DocumentDirectoryPath,
    appendFile,
    downloadFile,
    exists,
    mkdir,
    readFile,
    unlink,
    writeFile,
} from '@dr.pogodin/react-native-fs';

import { fetchPlayUrl } from './bili';
import { db, notifyDb } from './db';
import {
    decryptAes128SegmentBase64,
    hexToBytes,
    parseMediaPlaylist,
    sequenceIv,
} from './m3u8Aes';

import type { DramaDetail, DramaEpisode } from './drama';
import type { DramaSource } from './dramaSources';

export type DramaDownload = {
    id: string;
    bvid: string;
    title: string;
    episode_name: string;
    source_name: string;
    cover: string;
    url: string;
    headers_json: string;
    local_path: string;
    status: 'pending' | 'downloading' | 'done' | 'failed';
    progress: number;
    total_bytes: number;
    downloaded_bytes: number;
    error: string;
    created_at: number;
    updated_at: number;
};

const DIR = `${DocumentDirectoryPath}/MeFly/downloads`;
const UA =
    'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

function newId() {
    return `dl_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 8)}`;
}

export function listDramaDownloads(): DramaDownload[] {
    return db.getAllSync<DramaDownload>(
        'SELECT * FROM drama_downloads ORDER BY created_at DESC',
    );
}

function updateTask(id: string, patch: Partial<DramaDownload>) {
    const keys = Object.keys(patch);
    if (!keys.length) return;
    const sets = keys.map(k => `${k} = ?`).join(', ');
    const vals = keys.map(k => (patch as Record<string, unknown>)[k]) as (
        | string
        | number
        | null
    )[];
    db.runSync(
        `UPDATE drama_downloads SET ${sets}, updated_at = ? WHERE id = ?`,
        [...vals, Date.now(), id],
    );
}

let busy = false;
let recovered = false;
let lastNotify = 0;
function tickNotify(force = false) {
    const now = Date.now();
    if (force || now - lastNotify > 450) {
        lastNotify = now;
        notifyDb();
    }
}

async function ensureDir() {
    try {
        if (!(await exists(DIR))) await mkdir(DIR);
    } catch {
        // 目录已存在或创建失败，后续写入会给出具体错误
    }
}

function safeFileName(s: string): string {
    return s.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 48) || 'video';
}

function headersFor(task: DramaDownload): Record<string, string> {
    let h: Record<string, string> = {};
    try {
        h = JSON.parse(task.headers_json || '{}') as Record<string, string>;
    } catch {
        h = {};
    }
    return { 'User-Agent': UA, ...h };
}

async function downloadDirect(task: DramaDownload, outPath: string) {
    await ensureDir();
    const res = await downloadFile({
        fromUrl: task.url,
        toFile: outPath,
        headers: headersFor(task),
        begin: r => {
            if (r.contentLength > 0)
                updateTask(task.id, {
                    total_bytes: Math.round(r.contentLength),
                });
        },
        progress: r => {
            const total = r.contentLength > 0 ? r.contentLength : 1;
            const p = Math.min(0.99, Math.max(0, r.bytesWritten / total));
            updateTask(task.id, {
                progress: p,
                downloaded_bytes: Math.round(r.bytesWritten),
                total_bytes: Math.round(total),
            });
            tickNotify();
        },
    }).promise;
    if (res.statusCode < 200 || res.statusCode >= 400) {
        throw new Error(`下载失败（HTTP ${res.statusCode}）`);
    }
}

function resolveUrl(base: string, rel: string): string {
    const r = rel.trim();
    if (/^https?:\/\//i.test(r)) return r;
    try {
        return new URL(r, base).toString();
    } catch {
        return r;
    }
}

async function fetchText(
    url: string,
    headers: Record<string, string>,
): Promise<string> {
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`读取播放列表失败（${res.status}）`);
    return res.text();
}

async function fetchAesKey(
    uri: string,
    headers: Record<string, string>,
): Promise<number[]> {
    let res: Response;
    try {
        res = await fetch(uri, { headers });
    } catch {
        throw new Error('读取解密密钥失败，请检查网络或换源');
    }
    if (!res.ok) throw new Error(`读取解密密钥失败（HTTP ${res.status}）`);
    const buf = await res.arrayBuffer();
    const bytes = Array.from(new Uint8Array(buf));
    if (bytes.length !== 16) throw new Error('加密密钥长度不正确，暂不支持');
    return bytes;
}

async function downloadM3u8(task: DramaDownload, outPath: string) {
    const headers = headersFor(task);
    let playlistUrl = task.url;
    let text = await fetchText(playlistUrl, headers);
    if (!text.includes('#EXTM3U')) throw new Error('播放地址不是 M3U8 列表');
    // 主列表：选择第一个子列表（通常为最高码率）
    if (text.includes('#EXT-X-STREAM-INF')) {
        const lines = text.split(/\r?\n/);
        let picked = '';
        for (let i = 0; i < lines.length; i += 1) {
            const line = lines[i]?.trim() ?? '';
            if (line.startsWith('#EXT-X-STREAM-INF')) {
                const next = lines
                    .slice(i + 1)
                    .find(l => l.trim() && !l.trim().startsWith('#'));
                if (next) {
                    picked = resolveUrl(playlistUrl, next);
                    break;
                }
            }
        }
        if (!picked) throw new Error('M3U8 主列表里没有可用的清晰度');
        playlistUrl = picked;
        text = await fetchText(playlistUrl, headers);
    }
    const { segments } = parseMediaPlaylist(text, playlistUrl);
    if (!segments.length) throw new Error('播放列表里没有分片');
    await ensureDir();
    const segTmp = `${CachesDirectoryPath}/mefly_dl_seg.tmp`;
    const keyCache = new Map<string, number[]>();
    try {
        await writeFile(outPath, '', 'utf8').catch(() => undefined);
        let downloadedBytes = 0;
        for (let i = 0; i < segments.length; i += 1) {
            const seg = segments[i]!;
            const res = await downloadFile({
                fromUrl: seg.url,
                toFile: segTmp,
                headers,
            }).promise;
            if (res.statusCode < 200 || res.statusCode >= 400) {
                throw new Error(`分片下载失败（HTTP ${res.statusCode}）`);
            }
            let b64 = await readFile(segTmp, 'base64');
            if (seg.keyUri) {
                let key = keyCache.get(seg.keyUri);
                if (!key) {
                    key = await fetchAesKey(seg.keyUri, headers);
                    keyCache.set(seg.keyUri, key);
                }
                const iv = seg.ivHex
                    ? hexToBytes(seg.ivHex)
                    : sequenceIv(seg.sequence);
                try {
                    b64 = decryptAes128SegmentBase64(b64, key, iv);
                } catch (e) {
                    throw e instanceof Error ? e : new Error('分片解密失败');
                }
            }
            await appendFile(outPath, b64, 'base64');
            downloadedBytes += Number(res.bytesWritten) || 0;
            const p = Math.min(0.98, ((i + 1) / segments.length) * 0.98);
            updateTask(task.id, {
                progress: p,
                downloaded_bytes: downloadedBytes,
            });
            tickNotify();
        }
    } finally {
        try {
            if (await exists(segTmp)) await unlink(segTmp);
        } catch {
            // 清理失败不影响任务结果
        }
    }
}

async function runTask(task: DramaDownload) {
    const ext = /\.m3u8(\?|$)/i.test(task.url) ? 'ts' : 'mp4';
    const outPath = `${DIR}/${safeFileName(
        task.bvid || task.title,
    )}_${safeFileName(task.episode_name)}_${task.id.slice(-5)}.${ext}`;
    updateTask(task.id, {
        status: 'downloading',
        progress: 0,
        error: '',
        local_path: outPath,
    });
    tickNotify(true);
    try {
        if (ext === 'ts') await downloadM3u8(task, outPath);
        else await downloadDirect(task, outPath);
        const p = 1;
        updateTask(task.id, {
            status: 'done',
            progress: p,
            local_path: outPath,
            error: '',
        });
    } catch (e) {
        // 失败时清掉半成品，避免误以为可离线播放
        try {
            if (await exists(outPath)) await unlink(outPath);
        } catch {
            // ignore
        }
        updateTask(task.id, {
            status: 'failed',
            progress: 0,
            local_path: '',
            error: e instanceof Error ? e.message : '下载失败',
        });
    }
    tickNotify(true);
}

function pumpDownloads() {
    if (busy) return;
    try {
        if (!recovered) {
            recovered = true;
            // 进程被杀时残留的 downloading 任务恢复为排队
            db.runSync(
                "UPDATE drama_downloads SET status = 'pending', progress = 0 WHERE status = 'downloading'",
            );
        }
        const next = db.getFirstSync<DramaDownload>(
            "SELECT * FROM drama_downloads WHERE status = 'pending' ORDER BY created_at ASC LIMIT 1",
        );
        if (!next) return;
        busy = true;
        void runTask(next).finally(() => {
            busy = false;
            tickNotify(true);
            setTimeout(pumpDownloads, 60);
        });
    } catch {
        busy = false;
    }
}

export async function enqueueDramaDownload(
    detail: DramaDetail,
    source: DramaSource,
    epIndex: number,
): Promise<string> {
    const ep: DramaEpisode | undefined = detail.episodes[epIndex];
    if (!ep) throw new Error('没有这一集');
    let url = '';
    const headers: Record<string, string> = { 'User-Agent': UA };
    if (source.kind === 'bili') {
        if (!ep.cid) throw new Error('没有拿到这一集的编号');
        url = await fetchPlayUrl(detail.work.id, ep.cid);
        headers.Referer = 'https://www.bilibili.com/';
    } else {
        if (!ep.url) throw new Error('这一集没有下载地址');
        url = ep.url;
    }
    const episodeName =
        detail.episodes.length <= 1 ? '正片' : `第${epIndex + 1}集`;
    const existing = db.getFirstSync<DramaDownload>(
        "SELECT * FROM drama_downloads WHERE bvid = ? AND episode_name = ? AND status IN ('pending','downloading','done') LIMIT 1",
        [detail.work.key, episodeName],
    );
    if (existing) {
        if (existing.status === 'done') throw new Error('这一集已经下载好了');
        throw new Error('这一集已经在下载队列里了');
    }
    const id = newId();
    const now = Date.now();
    db.runSync(
        `INSERT INTO drama_downloads (id, bvid, title, episode_name, source_name, cover, url, headers_json, local_path, status, progress, total_bytes, downloaded_bytes, error, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 'pending', 0, 0, 0, '', ?, ?)`,
        [
            id,
            detail.work.key,
            detail.title,
            episodeName,
            source.name,
            detail.cover || '',
            url,
            JSON.stringify(headers),
            now,
            now,
        ],
    );
    notifyDb();
    setTimeout(pumpDownloads, 60);
    return id;
}

export async function removeDramaDownload(id: string) {
    const task = db.getFirstSync<DramaDownload>(
        'SELECT * FROM drama_downloads WHERE id = ?',
        [id],
    );
    if (!task) return;
    if (task.status === 'downloading')
        throw new Error('正在下载，先等它完成或稍后再删');
    if (task.local_path) {
        try {
            if (await exists(task.local_path)) await unlink(task.local_path);
        } catch {
            // 文件不存在也无所谓
        }
    }
    db.runSync('DELETE FROM drama_downloads WHERE id = ?', [id]);
    notifyDb();
}

export function retryDramaDownload(id: string) {
    updateTask(id, {
        status: 'pending',
        progress: 0,
        error: '',
        local_path: '',
        downloaded_bytes: 0,
    });
    notifyDb();
    setTimeout(pumpDownloads, 60);
}

export function resumeDownloadsQueue() {
    setTimeout(pumpDownloads, 200);
}

export function formatBytes(n: number): string {
    if (!n || n <= 0) return '0 B';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
    return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
