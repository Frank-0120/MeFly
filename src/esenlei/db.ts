import { openDatabaseSync } from 'expo-sqlite';
import { useEffect, useState } from 'react';

export const DB_VERSION = 6;

export const db = openDatabaseSync('esenlei.db');

let listeners = new Set<() => void>();
let version = 0;

export function notifyDb() {
    version += 1;
    listeners.forEach(fn => fn());
}

export function useDbVersion() {
    const [, setTick] = useState(0);
    useEffect(() => {
        const fn = () => setTick(v => v + 1);
        listeners.add(fn);
        return () => {
            listeners.delete(fn);
        };
    }, []);
    return version;
}

function uid(prefix: string) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 10)}`;
}

let initialized = false;

/** 只做增量建表/加列；任何版本升级都不得删表或清数据 */
export function initDb() {
    if (initialized) return;
    initialized = true;
    db.execSync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS categories (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            deleted_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS notes (
            id TEXT PRIMARY KEY NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            body TEXT NOT NULL DEFAULT '',
            category_id TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            pinned_at INTEGER,
            deleted_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS albums (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            cover_item_id TEXT,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            deleted_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS album_items (
            id TEXT PRIMARY KEY NOT NULL,
            album_id TEXT,
            file_path TEXT NOT NULL,
            file_name TEXT NOT NULL,
            media_type TEXT NOT NULL,
            width INTEGER,
            height INTEGER,
            file_size INTEGER,
            duration REAL,
            imported_at INTEGER NOT NULL,
            source_note TEXT NOT NULL DEFAULT '',
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            deleted_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS library_items (
            id TEXT PRIMARY KEY NOT NULL,
            kind TEXT NOT NULL,
            title TEXT NOT NULL,
            creator TEXT NOT NULL DEFAULT '',
            year TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL,
            rating REAL,
            tags TEXT NOT NULL DEFAULT '',
            platform TEXT NOT NULL DEFAULT '',
            series TEXT NOT NULL DEFAULT '',
            progress REAL NOT NULL DEFAULT 0,
            start_date TEXT,
            finish_date TEXT,
            review TEXT NOT NULL DEFAULT '',
            excerpt TEXT NOT NULL DEFAULT '',
            cover_url TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            deleted_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY NOT NULL,
            value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS drama_progress (
            bvid TEXT PRIMARY KEY NOT NULL,
            title TEXT NOT NULL,
            cover TEXT NOT NULL DEFAULT '',
            owner TEXT NOT NULL DEFAULT '',
            total_episodes INTEGER NOT NULL DEFAULT 1,
            current_episode INTEGER NOT NULL DEFAULT 1,
            position_sec REAL NOT NULL DEFAULT 0,
            duration_sec REAL NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS drama_downloads (
            id TEXT PRIMARY KEY NOT NULL,
            bvid TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL DEFAULT '',
            episode_name TEXT NOT NULL DEFAULT '',
            source_name TEXT NOT NULL DEFAULT '',
            cover TEXT NOT NULL DEFAULT '',
            url TEXT NOT NULL DEFAULT '',
            headers_json TEXT NOT NULL DEFAULT '{}',
            local_path TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'pending',
            progress REAL NOT NULL DEFAULT 0,
            total_bytes INTEGER NOT NULL DEFAULT 0,
            downloaded_bytes INTEGER NOT NULL DEFAULT 0,
            error TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS drama_favorites (
            work_key TEXT PRIMARY KEY NOT NULL,
            source_id TEXT NOT NULL DEFAULT '',
            work_id TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL,
            cover TEXT NOT NULL DEFAULT '',
            author TEXT NOT NULL DEFAULT '',
            type_name TEXT NOT NULL DEFAULT '',
            year TEXT NOT NULL DEFAULT '',
            area TEXT NOT NULL DEFAULT '',
            remarks TEXT NOT NULL DEFAULT '',
            desc TEXT NOT NULL DEFAULT '',
            source_name TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS watermark_history (
            id TEXT PRIMARY KEY NOT NULL,
            platform TEXT NOT NULL DEFAULT '',
            title TEXT NOT NULL DEFAULT '',
            cover TEXT NOT NULL DEFAULT '',
            local_path TEXT NOT NULL DEFAULT '',
            resolution TEXT NOT NULL DEFAULT '',
            size_bytes INTEGER NOT NULL DEFAULT 0,
            source_url TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'done',
            error TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS novel_books (
            id TEXT PRIMARY KEY NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            author TEXT NOT NULL DEFAULT '',
            cover TEXT NOT NULL DEFAULT '',
            source_type TEXT NOT NULL DEFAULT 'local',
            file_path TEXT NOT NULL DEFAULT '',
            format TEXT NOT NULL DEFAULT 'txt',
            book_url TEXT NOT NULL DEFAULT '',
            source_id TEXT NOT NULL DEFAULT '',
            progress REAL NOT NULL DEFAULT 0,
            current_chapter INTEGER NOT NULL DEFAULT 0,
            current_offset INTEGER NOT NULL DEFAULT 0,
            total_chapters INTEGER NOT NULL DEFAULT 0,
            last_read_at INTEGER,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS novel_chapters (
            id TEXT PRIMARY KEY NOT NULL,
            book_id TEXT NOT NULL,
            idx INTEGER NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            content TEXT NOT NULL DEFAULT '',
            url TEXT NOT NULL DEFAULT ''
        );
        CREATE INDEX IF NOT EXISTS idx_novel_chapters_book ON novel_chapters(book_id, idx);
        CREATE TABLE IF NOT EXISTS novel_sources (
            id TEXT PRIMARY KEY NOT NULL,
            name TEXT NOT NULL,
            url TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1,
            builtin INTEGER NOT NULL DEFAULT 0,
            rules_json TEXT NOT NULL DEFAULT '{}',
            updated_at INTEGER NOT NULL
        );
    `);
    // v3：书影改为搜索外部作品，需要保存真实封面图地址（旧数据默认空，回退内置封面）
    try {
        const cols = db.getAllSync<{ name: string }>('PRAGMA table_info(library_items)');
        if (!cols.some(c => c.name === 'cover_url')) {
            db.execSync("ALTER TABLE library_items ADD COLUMN cover_url TEXT NOT NULL DEFAULT '';");
        }
    } catch {
        // 列已存在或迁移失败都不阻塞启动
    }
    // v5：笔记支持置顶（旧数据 pinned_at 默认为 NULL）
    try {
        const noteCols = db.getAllSync<{ name: string }>('PRAGMA table_info(notes)');
        if (!noteCols.some(c => c.name === 'pinned_at')) {
            db.execSync('ALTER TABLE notes ADD COLUMN pinned_at INTEGER;');
        }
    } catch {
        // 列已存在或迁移失败都不阻塞启动
    }
    const row = db.getFirstSync<{ user_version: number }>(
        'PRAGMA user_version',
    );
    if (!row || row.user_version < DB_VERSION) {
        db.execSync(`PRAGMA user_version = ${DB_VERSION};`);
    }
}

// ---------- settings ----------
export function getSetting(key: string, fallback: string): string {
    initDb();
    const row = db.getFirstSync<{ value: string }>(
        'SELECT value FROM settings WHERE key = ?',
        [key],
    );
    return row?.value ?? fallback;
}

export function setSetting(key: string, value: string) {
    initDb();
    db.runSync(
        'INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)',
        [key, value],
    );
    notifyDb();
}

export function getJsonSetting<T>(key: string, fallback: T): T {
    try {
        const raw = getSetting(key, '');
        if (!raw) return fallback;
        return JSON.parse(raw) as T;
    } catch {
        return fallback;
    }
}

// ---------- helpers ----------
export function countWords(text: string): number {
    // 中文界面统一按「字」计数：去掉空白后的字符数（中英文/数字都算 1 字）
    return text.replace(/\s+/g, '').length;
}

export function formatDateTime(ts: number): string {
    const d = new Date(ts);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${p(
        d.getHours(),
    )}:${p(d.getMinutes())}`;
}

export function formatRelative(ts: number): string {
    const now = new Date();
    const d = new Date(ts);
    const day = (x: Date) =>
        new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diffDays = Math.round((day(now) - day(d)) / 86400000);
    const h = d.getHours();
    const period = h < 6 ? '凌晨' : h < 12 ? '上午' : h < 13 ? '中午' : h < 18 ? '下午' : '晚上';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    const time = `${period}${h12}:${String(d.getMinutes()).padStart(2, '0')}`;
    if (diffDays === 0) return `今天 ${time}`;
    if (diffDays === 1) return `昨天 ${time}`;
    if (diffDays < 7) {
        return `${['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]} ${time}`;
    }
    return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function todayStr(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function formatDateCn(d: Date): string {
    return `${d.getMonth() + 1}月${d.getDate()}日 ${['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][d.getDay()]}`;
}

// ---------- categories ----------
export type Category = {
    id: string;
    name: string;
    sort_order: number;
    created_at: number;
    updated_at: number;
};

export function listCategories(): Category[] {
    initDb();
    return db.getAllSync<Category>(
        'SELECT id, name, sort_order, created_at, updated_at FROM categories WHERE deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC',
    );
}

export function createCategory(name: string) {
    initDb();
    const now = Date.now();
    const max =
        db.getFirstSync<{ m: number | null }>(
            'SELECT MAX(sort_order) AS m FROM categories WHERE deleted_at IS NULL',
        )?.m ?? 0;
    db.runSync(
        'INSERT INTO categories (id, name, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        [uid('cat'), name.trim(), max + 1, now, now],
    );
    notifyDb();
}

export function renameCategory(id: string, name: string) {
    initDb();
    db.runSync('UPDATE categories SET name = ?, updated_at = ? WHERE id = ?', [
        name.trim(),
        Date.now(),
        id,
    ]);
    notifyDb();
}

export function deleteCategory(id: string) {
    initDb();
    const now = Date.now();
    db.runSync('UPDATE notes SET category_id = NULL, updated_at = ? WHERE category_id = ? AND deleted_at IS NULL', [now, id]);
    db.runSync('UPDATE categories SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
    notifyDb();
}

// ---------- notes ----------
export type Note = {
    id: string;
    title: string;
    body: string;
    category_id: string | null;
    created_at: number;
    updated_at: number;
    pinned_at: number | null;
};

export function listNotes(search = '', categoryId: string | null = null): Note[] {
    initDb();
    const args: Array<string | number> = [];
    let sql =
        'SELECT id, title, body, category_id, created_at, updated_at, pinned_at FROM notes WHERE deleted_at IS NULL';
    if (categoryId) {
        sql += ' AND category_id = ?';
        args.push(categoryId);
    }
    const q = search.trim();
    if (q) {
        sql += ' AND (title LIKE ? OR body LIKE ?)';
        args.push(`%${q}%`, `%${q}%`);
    }
    sql += ' ORDER BY created_at DESC';
    return db.getAllSync<Note>(sql, args);
}

export function getNote(id: string): Note | null {
    initDb();
    return (
        db.getFirstSync<Note>(
            'SELECT id, title, body, category_id, created_at, updated_at, pinned_at FROM notes WHERE id = ? AND deleted_at IS NULL',
            [id],
        ) ?? null
    );
}

export function createNote(patch?: Partial<Pick<Note, 'title' | 'body' | 'category_id'>>): Note {
    initDb();
    const now = Date.now();
    const note: Note = {
        id: uid('note'),
        title: patch?.title ?? '',
        body: patch?.body ?? '',
        category_id: patch?.category_id ?? null,
        created_at: now,
        updated_at: now,
        pinned_at: null,
    };
    db.runSync(
        'INSERT INTO notes (id, title, body, category_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [note.id, note.title, note.body, note.category_id, note.created_at, note.updated_at],
    );
    notifyDb();
    return note;
}

export function updateNote(
    id: string,
    patch: Partial<Pick<Note, 'title' | 'body' | 'category_id'>>,
) {
    initDb();
    const cur = getNote(id);
    if (!cur) return;
    const next = {
        title: patch.title ?? cur.title,
        body: patch.body ?? cur.body,
        category_id: patch.category_id !== undefined ? patch.category_id : cur.category_id,
    };
    db.runSync(
        'UPDATE notes SET title = ?, body = ?, category_id = ?, updated_at = ? WHERE id = ?',
        [next.title, next.body, next.category_id, Date.now(), id],
    );
    notifyDb();
}

export function deleteNote(id: string) {
    initDb();
    const now = Date.now();
    db.runSync('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
    notifyDb();
}

export function restoreNote(id: string) {
    initDb();
    const now = Date.now();
    db.runSync('UPDATE notes SET deleted_at = NULL, updated_at = ? WHERE id = ?', [now, id]);
    notifyDb();
}

/** 批量置顶或取消置顶（置顶笔记单独排序，不改变最后编辑时间） */
export function setNotesPinned(ids: string[], pinned: boolean) {
    initDb();
    const now = Date.now();
    ids.forEach(id => {
        db.runSync('UPDATE notes SET pinned_at = ? WHERE id = ?', [pinned ? now : null, id]);
    });
    notifyDb();
}

// ---------- albums ----------
export type Album = {
    id: string;
    name: string;
    cover_item_id: string | null;
    sort_order: number;
    created_at: number;
    updated_at: number;
};

export type AlbumItem = {
    id: string;
    album_id: string | null;
    file_path: string;
    file_name: string;
    media_type: 'image' | 'video';
    width: number | null;
    height: number | null;
    file_size: number | null;
    duration: number | null;
    imported_at: number;
    source_note: string;
    sort_order: number;
    created_at: number;
    updated_at: number;
};

export function listAlbums(): Album[] {
    initDb();
    return db.getAllSync<Album>(
        'SELECT id, name, cover_item_id, sort_order, created_at, updated_at FROM albums WHERE deleted_at IS NULL ORDER BY sort_order ASC, created_at ASC',
    );
}

export function createAlbum(name: string): Album {
    initDb();
    const now = Date.now();
    const max =
        db.getFirstSync<{ m: number | null }>(
            'SELECT MAX(sort_order) AS m FROM albums WHERE deleted_at IS NULL',
        )?.m ?? 0;
    const album: Album = {
        id: uid('alb'),
        name: name.trim(),
        cover_item_id: null,
        sort_order: max + 1,
        created_at: now,
        updated_at: now,
    };
    db.runSync(
        'INSERT INTO albums (id, name, cover_item_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        [album.id, album.name, null, album.sort_order, now, now],
    );
    notifyDb();
    return album;
}

export function deleteAlbum(id: string) {
    initDb();
    const now = Date.now();
    db.runSync('UPDATE album_items SET album_id = NULL, updated_at = ? WHERE album_id = ? AND deleted_at IS NULL', [now, id]);
    db.runSync('UPDATE albums SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
    notifyDb();
}

export function countAlbumItems(albumId: string | null): number {
    initDb();
    const row = albumId
        ? db.getFirstSync<{ c: number }>(
              'SELECT COUNT(*) AS c FROM album_items WHERE deleted_at IS NULL AND album_id = ?',
              [albumId],
          )
        : db.getFirstSync<{ c: number }>(
              'SELECT COUNT(*) AS c FROM album_items WHERE deleted_at IS NULL',
          );
    return row?.c ?? 0;
}

export function listAlbumItems(albumId: string | null = null): AlbumItem[] {
    initDb();
    if (albumId) {
        return db.getAllSync<AlbumItem>(
            'SELECT * FROM album_items WHERE deleted_at IS NULL AND album_id = ? ORDER BY sort_order ASC, imported_at DESC',
            [albumId],
        );
    }
    return db.getAllSync<AlbumItem>(
        'SELECT * FROM album_items WHERE deleted_at IS NULL ORDER BY imported_at DESC',
    );
}

export function addAlbumItem(item: {
    file_path: string;
    file_name: string;
    media_type: 'image' | 'video';
    width?: number | null;
    height?: number | null;
    file_size?: number | null;
    duration?: number | null;
    album_id?: string | null;
}): AlbumItem {
    initDb();
    const now = Date.now();
    const row: AlbumItem = {
        id: uid('item'),
        album_id: item.album_id ?? null,
        file_path: item.file_path,
        file_name: item.file_name,
        media_type: item.media_type,
        width: item.width ?? null,
        height: item.height ?? null,
        file_size: item.file_size ?? null,
        duration: item.duration ?? null,
        imported_at: now,
        source_note: item.media_type === 'image' ? '手机相册' : '手机视频',
        sort_order: now,
        created_at: now,
        updated_at: now,
    };
    db.runSync(
        `INSERT INTO album_items (id, album_id, file_path, file_name, media_type, width, height, file_size, duration, imported_at, source_note, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            row.id,
            row.album_id,
            row.file_path,
            row.file_name,
            row.media_type,
            row.width,
            row.height,
            row.file_size,
            row.duration,
            row.imported_at,
            row.source_note,
            row.sort_order,
            row.created_at,
            row.updated_at,
        ],
    );
    notifyDb();
    return row;
}

export function updateAlbumItem(id: string, patch: Partial<Pick<AlbumItem, 'album_id' | 'source_note' | 'file_name'>>) {
    initDb();
    const cur = db.getFirstSync<AlbumItem>('SELECT * FROM album_items WHERE id = ?', [id]);
    if (!cur) return;
    db.runSync(
        'UPDATE album_items SET album_id = ?, source_note = ?, file_name = ?, updated_at = ? WHERE id = ?',
        [
            patch.album_id !== undefined ? patch.album_id : cur.album_id,
            patch.source_note ?? cur.source_note,
            patch.file_name ?? cur.file_name,
            Date.now(),
            id,
        ],
    );
    notifyDb();
}

export function softDeleteAlbumItem(id: string) {
    initDb();
    const now = Date.now();
    db.runSync('UPDATE album_items SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
    notifyDb();
}

// ---------- library (movies / novels) ----------
export type LibraryKind = 'movie' | 'novel';
export type LibraryItem = {
    id: string;
    kind: LibraryKind;
    title: string;
    creator: string;
    year: string;
    status: string;
    rating: number | null;
    tags: string;
    platform: string;
    series: string;
    progress: number;
    start_date: string | null;
    finish_date: string | null;
    review: string;
    excerpt: string;
    cover_url: string;
    created_at: number;
    updated_at: number;
};

export function listLibrary(kind: LibraryKind): LibraryItem[] {
    initDb();
    return db.getAllSync<LibraryItem>(
        'SELECT * FROM library_items WHERE kind = ? AND deleted_at IS NULL ORDER BY updated_at DESC',
        [kind],
    );
}

export function saveLibrary(item: Partial<LibraryItem> & { kind: LibraryKind; title: string }): LibraryItem {
    initDb();
    const now = Date.now();
    if (item.id) {
        const cur = db.getFirstSync<LibraryItem>('SELECT * FROM library_items WHERE id = ?', [item.id]);
        if (cur) {
            const next = { ...cur, ...item, updated_at: now };
            db.runSync(
                `UPDATE library_items SET title=?, creator=?, year=?, status=?, rating=?, tags=?, platform=?, series=?, progress=?, start_date=?, finish_date=?, review=?, excerpt=?, cover_url=?, updated_at=? WHERE id=?`,
                [next.title, next.creator, next.year, next.status, next.rating, next.tags, next.platform, next.series, next.progress, next.start_date, next.finish_date, next.review, next.excerpt, next.cover_url ?? '', now, cur.id],
            );
            notifyDb();
            return next;
        }
    }
    const row: LibraryItem = {
        id: uid('lib'),
        kind: item.kind,
        title: item.title.trim(),
        creator: item.creator ?? '',
        year: item.year ?? '',
        status: item.status ?? (item.kind === 'movie' ? '想看' : '想读'),
        rating: item.rating ?? null,
        tags: item.tags ?? '',
        platform: item.platform ?? '',
        series: item.series ?? '',
        progress: item.progress ?? 0,
        start_date: item.start_date ?? null,
        finish_date: item.finish_date ?? null,
        review: item.review ?? '',
        excerpt: item.excerpt ?? '',
        cover_url: item.cover_url ?? '',
        created_at: now,
        updated_at: now,
    };
    db.runSync(
        `INSERT INTO library_items (id, kind, title, creator, year, status, rating, tags, platform, series, progress, start_date, finish_date, review, excerpt, cover_url, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [row.id, row.kind, row.title, row.creator, row.year, row.status, row.rating, row.tags, row.platform, row.series, row.progress, row.start_date, row.finish_date, row.review, row.excerpt, row.cover_url, row.created_at, row.updated_at],
    );
    notifyDb();
    return row;
}

export function deleteLibrary(id: string) {
    initDb();
    const now = Date.now();
    db.runSync('UPDATE library_items SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
    notifyDb();
}

export function findLibraryByTitle(kind: LibraryKind, title: string): LibraryItem | null {
    initDb();
    return (
        db.getFirstSync<LibraryItem>(
            'SELECT * FROM library_items WHERE kind = ? AND title = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1',
            [kind, title],
        ) ?? null
    );
}

// ---------- drama progress（追剧进度，B 站公开内容） ----------
export type DramaProgress = {
    bvid: string;
    title: string;
    cover: string;
    owner: string;
    total_episodes: number;
    current_episode: number;
    position_sec: number;
    duration_sec: number;
    updated_at: number;
};

export function listDramaProgress(): DramaProgress[] {
    initDb();
    return db.getAllSync<DramaProgress>(
        'SELECT * FROM drama_progress ORDER BY updated_at DESC',
    );
}

export function getDramaProgress(bvid: string): DramaProgress | null {
    initDb();
    return (
        db.getFirstSync<DramaProgress>('SELECT * FROM drama_progress WHERE bvid = ?', [bvid]) ??
        null
    );
}

export function saveDramaProgress(p: Omit<DramaProgress, 'updated_at'> & { updated_at?: number }) {
    initDb();
    const now = p.updated_at ?? Date.now();
    db.runSync(
        `INSERT OR REPLACE INTO drama_progress
         (bvid, title, cover, owner, total_episodes, current_episode, position_sec, duration_sec, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            p.bvid,
            p.title,
            p.cover ?? '',
            p.owner ?? '',
            p.total_episodes ?? 1,
            p.current_episode ?? 1,
            p.position_sec ?? 0,
            p.duration_sec ?? 0,
            now,
        ],
    );
    notifyDb();
}

export function deleteDramaProgress(bvid: string) {
    initDb();
    db.runSync('DELETE FROM drama_progress WHERE bvid = ?', [bvid]);
    notifyDb();
}

// ---------- drama favorites（追剧收藏，本机持久化并纳入备份） ----------
export type DramaFavorite = {
    work_key: string;
    source_id: string;
    work_id: string;
    title: string;
    cover: string;
    author: string;
    type_name: string;
    year: string;
    area: string;
    remarks: string;
    desc: string;
    source_name: string;
    created_at: number;
};

export function listDramaFavorites(): DramaFavorite[] {
    initDb();
    return db.getAllSync<DramaFavorite>(
        'SELECT * FROM drama_favorites ORDER BY created_at DESC',
    );
}

export function getDramaFavorite(workKey: string): DramaFavorite | null {
    initDb();
    return (
        db.getFirstSync<DramaFavorite>('SELECT * FROM drama_favorites WHERE work_key = ?', [workKey]) ??
        null
    );
}

export function saveDramaFavorite(f: Omit<DramaFavorite, 'created_at'> & { created_at?: number }) {
    initDb();
    const now = f.created_at ?? Date.now();
    db.runSync(
        `INSERT OR REPLACE INTO drama_favorites
         (work_key, source_id, work_id, title, cover, author, type_name, year, area, remarks, desc, source_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            f.work_key,
            f.source_id ?? '',
            f.work_id ?? '',
            f.title ?? '',
            f.cover ?? '',
            f.author ?? '',
            f.type_name ?? '',
            f.year ?? '',
            f.area ?? '',
            f.remarks ?? '',
            f.desc ?? '',
            f.source_name ?? '',
            now,
        ],
    );
    notifyDb();
}

export function removeDramaFavorite(workKey: string) {
    initDb();
    db.runSync('DELETE FROM drama_favorites WHERE work_key = ?', [workKey]);
    notifyDb();
}