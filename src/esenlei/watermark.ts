/**
 * 视频解析下载（原「无水印」）：把解析扩展返回的视频地址下载并保存到系统相册，以及提取历史
 * 平台解析逻辑不在主程序内，由用户在「解析扩展管理」里导入的链接解析扩展提供（见 linkResolvers.ts）
 */
import {
    CachesDirectoryPath,
    downloadFile,
    stat,
    unlink,
} from '@dr.pogodin/react-native-fs';
import * as MediaLibrary from 'expo-media-library/legacy';

import NativeSystem from '@/infra/systemGates';

import { db, notifyDb } from './db';

import type { LinkResolveResult } from './linkResolvers';

export type WatermarkHistory = {
    id: string;
    platform: string;
    title: string;
    cover: string;
    local_path: string;
    resolution: string;
    size_bytes: number;
    source_url: string;
    status: string;
    error: string;
    created_at: number;
};

export async function saveWatermarkVideo(
    parsed: LinkResolveResult,
    onProgress?: (ratio: number) => void,
): Promise<{ sizeBytes: number; localPath: string }> {
    const tmp = `${CachesDirectoryPath}/mefly_wm_${Date.now()}.mp4`;
    try {
        const res = await downloadFile({
            fromUrl: parsed.videoUrl,
            toFile: tmp,
            headers: parsed.headers,
            progress: r => {
                if (r.contentLength > 0) onProgress?.(Math.min(0.96, r.bytesWritten / r.contentLength));
            },
        }).promise;
        if (res.statusCode < 200 || res.statusCode >= 400) {
            throw new Error(`视频下载失败（HTTP ${res.statusCode}）`);
        }
        onProgress?.(0.98);
        const info = await stat(tmp);
        const sizeBytes = Number(info.size) || 0;
        if (sizeBytes <= 0) throw new Error('视频下载完成但文件为空，请重试');
        const title = (parsed.title || '视频')
            .replace(/[\\/:*?"<>|\r\n]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 36) || '视频';
        const fileName = `MeFly_${parsed.platform}_${title}_${Date.now()}.mp4`;
        // 首选写入公共 Movies/MeFly：MediaStore 直接入库，无需存储权限，文件管理器和系统相册都能看到
        let localPath = '';
        try {
            if (typeof NativeSystem.saveVideoToMovies === 'function') {
                localPath = await NativeSystem.saveVideoToMovies(tmp, fileName);
            }
        } catch {
            localPath = '';
        }
        if (!localPath) {
            // 旧设备兜底：请求相册写入权限后交给系统媒体库
            const perm = await MediaLibrary.requestPermissionsAsync(true).catch(() => null);
            if (perm && perm.status !== 'granted') {
                throw new Error('没有相册写入权限，请在系统设置里允许 MeFly 访问相册');
            }
            await MediaLibrary.saveToLibraryAsync(tmp);
            localPath = '系统相册';
        }
        onProgress?.(1);
        return { sizeBytes, localPath };
    } finally {
        try {
            await unlink(tmp);
        } catch {
            // 临时文件清理失败不影响已保存到 Movies/MeFly 的视频
        }
    }
}

// ---------- 持久化历史 ----------
export function listWatermarkHistory(): WatermarkHistory[] {
    return db.getAllSync<WatermarkHistory>('SELECT * FROM watermark_history ORDER BY created_at DESC LIMIT 30');
}

export function addWatermarkHistory(item: Omit<WatermarkHistory, 'id' | 'created_at'>): WatermarkHistory {
    const row: WatermarkHistory = {
        ...item,
        id: `wm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        created_at: Date.now(),
    };
    db.runSync(
        `INSERT INTO watermark_history (id, platform, title, cover, local_path, resolution, size_bytes, source_url, status, error, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [row.id, row.platform, row.title, row.cover, row.local_path, row.resolution, row.size_bytes, row.source_url, row.status, row.error, row.created_at],
    );
    notifyDb();
    return row;
}

export function deleteWatermarkHistory(id: string) {
    db.runSync('DELETE FROM watermark_history WHERE id = ?', [id]);
    notifyDb();
}

export function formatDurationShort(sec: number): string {
    const s = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(s / 60);
    return `${m}:${String(s % 60).padStart(2, '0')}`;
}