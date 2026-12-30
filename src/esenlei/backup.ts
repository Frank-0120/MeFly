/**
 * MeFly 本地备份 / 恢复（单文件 JSON）
 * 覆盖：笔记、分类、书影评价、追剧进度、MeFly 设置；附带 MusicFree 音乐数据（歌单/收藏/插件/设置）。
 * 不包含：相册媒体文件、本地音视频文件。
 */
import { DocumentDirectoryPath, exists, mkdir, readFile, writeFile } from '@dr.pogodin/react-native-fs';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';

import { backup } from '@/core/backup';
import { saveToDownloads } from '@/infra/sharedStorage';

import { db, initDb, notifyDb } from './db';
import { APP_VERSION } from './version';

export type MeFlyBackup = {
    format: 'mefly-backup';
    version: 1;
    app: 'MeFly';
    appVersion: string;
    createdAt: number;
    data: {
        categories: Array<Record<string, unknown>>;
        notes: Array<Record<string, unknown>>;
        library_items: Array<Record<string, unknown>>;
        drama_progress: Array<Record<string, unknown>>;
        settings: Array<Record<string, unknown>>;
        drama_downloads?: Array<Record<string, unknown>>;
        drama_favorites?: Array<Record<string, unknown>>;
        watermark_history?: Array<Record<string, unknown>>;
        novel_books?: Array<Record<string, unknown>>;
        novel_chapters?: Array<Record<string, unknown>>;
        novel_sources?: Array<Record<string, unknown>>;
    };
    music?: unknown;
};

function stamp(d = new Date()) {
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(
        d.getMinutes(),
    )}${p(d.getSeconds())}`;
}

export async function exportMeFlyBackup(): Promise<{ path: string; name: string; size: number; savedToDownloads: boolean }> {
    initDb();
    const data: MeFlyBackup['data'] = {
        categories: db.getAllSync('SELECT * FROM categories WHERE deleted_at IS NULL'),
        notes: db.getAllSync('SELECT * FROM notes WHERE deleted_at IS NULL'),
        library_items: db.getAllSync('SELECT * FROM library_items WHERE deleted_at IS NULL'),
        drama_progress: db.getAllSync('SELECT * FROM drama_progress'),
        settings: db.getAllSync('SELECT * FROM settings'),
        drama_downloads: db.getAllSync('SELECT * FROM drama_downloads'),
        drama_favorites: db.getAllSync('SELECT * FROM drama_favorites'),
        watermark_history: db.getAllSync('SELECT * FROM watermark_history'),
        novel_books: db.getAllSync('SELECT * FROM novel_books'),
        novel_chapters: db.getAllSync('SELECT * FROM novel_chapters'),
        novel_sources: db.getAllSync('SELECT * FROM novel_sources'),
    };
    let music: unknown;
    try {
        music = await backup.createBackup();
    } catch {
        // 音乐数据快照失败不阻断 MeFly 主体备份
        music = undefined;
    }
    const payload: MeFlyBackup = {
        format: 'mefly-backup',
        version: 1,
        app: 'MeFly',
        appVersion: APP_VERSION,
        createdAt: Date.now(),
        data,
        ...(music ? { music } : {}),
    };
    const dir = `${DocumentDirectoryPath}/MeFly/backup`;
    if (!(await exists(dir))) {
        await mkdir(dir);
    }
    const name = `MeFly-备份-${stamp()}.json`;
    const path = `${dir}/${name}`;
    const text = JSON.stringify(payload, null, 2);
    await writeFile(path, text, 'utf8');
    // 优先直接落到系统「下载」目录：不依赖分享面板，重装/换机时文件管理器里就能选到
    let savedToDownloads = false;
    try {
        await saveToDownloads(path, name, 'application/json');
        savedToDownloads = true;
    } catch {
        savedToDownloads = false;
    }
    if (!savedToDownloads) {
        const canShare = await Sharing.isAvailableAsync().catch(() => false);
        if (canShare) {
            await Sharing.shareAsync(path, {
                mimeType: 'application/json',
                dialogTitle: '导出 MeFly 备份',
                UTI: 'public.json',
            }).catch(() => {});
        }
    }
    return { path, name, size: text.length, savedToDownloads };
}

export async function pickMeFlyBackup(): Promise<{
    fileName: string;
    payload: MeFlyBackup;
} | null> {
    const res = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
    });
    if (res.canceled || !res.assets?.length) return null;
    const asset = res.assets[0]!;
    const fileName = asset.name || 'MeFly-backup.json';
    const uri = asset.uri;
    const path = decodeURIComponent(uri.replace(/^file:\/\//, ''));
    const text = await readFile(path, 'utf8');
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        throw new Error('备份文件不是有效的 JSON');
    }
    const payload = parsed as MeFlyBackup;
    if (!payload || payload.format !== 'mefly-backup' || !payload.data) {
        throw new Error('这不是 MeFly 的备份文件');
    }
    return { fileName, payload };
}

type Row = Record<string, unknown>;

function insertRows(table: string, rows: Row[]) {
    if (!rows.length) return;
    const cols = Object.keys(rows[0]!);
    if (!cols.length) return;
    const placeholders = cols.map(() => '?').join(', ');
    const stmt = db.prepareSync(
        `INSERT OR REPLACE INTO ${table} (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${placeholders})`,
    );
    try {
        for (const row of rows) {
            stmt.executeSync(cols.map(c => (row[c] === undefined ? null : (row[c] as any))));
        }
    } finally {
        stmt.finalizeSync();
    }
}

export type RestoreSummary = {
    notes: number;
    categories: number;
    library: number;
    drama: number;
    favorites: number;
    settings: number;
    novel: number;
    downloads: number;
    watermark: number;
    musicRestored: boolean;
    musicMessage?: string;
};

export async function restoreMeFlyBackup(payload: MeFlyBackup): Promise<RestoreSummary> {
    initDb();
    const d = payload.data;
    const notes = Array.isArray(d.notes) ? d.notes : [];
    const categories = Array.isArray(d.categories) ? d.categories : [];
    const library = Array.isArray(d.library_items) ? d.library_items : [];
    const drama = Array.isArray(d.drama_progress) ? d.drama_progress : [];
    const settings = Array.isArray(d.settings) ? d.settings : [];
    const optionalRows = (value: Array<Record<string, unknown>> | undefined) =>
        Array.isArray(value) ? value : null;
    const downloads = optionalRows(d.drama_downloads);
    const favorites = optionalRows(d.drama_favorites);
    const watermark = optionalRows(d.watermark_history);
    const novelBooks = optionalRows(d.novel_books);
    const novelChapters = optionalRows(d.novel_chapters);
    const novelSources = optionalRows(d.novel_sources);

    db.execSync('BEGIN IMMEDIATE;');
    try {
        db.execSync(
            'DELETE FROM notes; DELETE FROM categories; DELETE FROM library_items; DELETE FROM drama_progress; DELETE FROM settings;',
        );
        insertRows('categories', categories);
        insertRows('notes', notes);
        insertRows('library_items', library);
        insertRows('drama_progress', drama);
        insertRows('settings', settings);
        // 旧备份可能没有首次主题选择标记：恢复后直接进入应用，不再弹首次选择页
        db.runSync("INSERT OR REPLACE INTO settings (key, value) VALUES ('theme_onboarded_v3', '1')");
        // 旧版备份不含以下表：缺失时保留本机现有数据
        if (downloads) {
            db.execSync('DELETE FROM drama_downloads;');
            insertRows('drama_downloads', downloads);
        }
        if (favorites) {
            db.execSync('DELETE FROM drama_favorites;');
            insertRows('drama_favorites', favorites);
        }
        if (watermark) {
            db.execSync('DELETE FROM watermark_history;');
            insertRows('watermark_history', watermark);
        }
        if (novelBooks) {
            db.execSync('DELETE FROM novel_books;');
            insertRows('novel_books', novelBooks);
        }
        if (novelChapters) {
            db.execSync('DELETE FROM novel_chapters;');
            insertRows('novel_chapters', novelChapters);
        }
        if (novelSources) {
            db.execSync('DELETE FROM novel_sources;');
            insertRows('novel_sources', novelSources);
        }
        db.execSync('COMMIT;');
    } catch (e) {
        db.execSync('ROLLBACK;');
        throw e instanceof Error ? e : new Error('写入备份数据失败');
    }
    notifyDb();

    let musicRestored = false;
    let musicMessage: string | undefined;
    if (payload.music) {
        try {
            const parsed = backup.parseBackup(JSON.stringify(payload.music));
            if (parsed.ok) {
                const r = await backup.restoreBackup(parsed, { mode: 'overwrite' });
                musicRestored = true;
                musicMessage = r ? '音乐数据已恢复' : undefined;
            } else {
                musicMessage = '备份里的音乐数据格式不兼容，已跳过';
            }
        } catch (e) {
            musicMessage = e instanceof Error ? `音乐数据恢复失败：${e.message}` : '音乐数据恢复失败';
        }
    }
    return {
        notes: notes.length,
        categories: categories.length,
        library: library.length,
        drama: drama.length,
        favorites: favorites?.length ?? 0,
        settings: settings.length,
        novel: novelBooks?.length ?? 0,
        downloads: downloads?.length ?? 0,
        watermark: watermark?.length ?? 0,
        musicRestored,
        musicMessage,
    };
}