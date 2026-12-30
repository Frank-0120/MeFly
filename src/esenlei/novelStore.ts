/** 看小说：书架 / 章节数据库读写与阅读偏好 */
import { db, getJsonSetting, notifyDb } from './db';

import type { NovelBook, NovelChapter } from './novelTypes';

export function listNovelBooks(): NovelBook[] {
    return db.getAllSync<NovelBook>(
        'SELECT * FROM novel_books ORDER BY COALESCE(last_read_at, created_at) DESC, created_at DESC',
    );
}

export function getNovelBook(id: string): NovelBook | null {
    return db.getFirstSync<NovelBook>('SELECT * FROM novel_books WHERE id = ?', [id]);
}

export function listNovelChapters(bookId: string): NovelChapter[] {
    return db.getAllSync<NovelChapter>('SELECT * FROM novel_chapters WHERE book_id = ? ORDER BY idx ASC', [bookId]);
}

export function getNovelChapter(bookId: string, idx: number): NovelChapter | null {
    return db.getFirstSync<NovelChapter>('SELECT * FROM novel_chapters WHERE book_id = ? AND idx = ?', [bookId, idx]);
}

export function updateNovelChapterContent(bookId: string, idx: number, content: string) {
    db.runSync('UPDATE novel_chapters SET content = ? WHERE book_id = ? AND idx = ?', [content, bookId, idx]);
    notifyDb();
}

export function saveNovelBook(book: NovelBook, chapters: { title: string; content: string; url?: string }[]) {
    db.runSync(
        `INSERT OR REPLACE INTO novel_books (id, title, author, cover, source_type, file_path, format, book_url, source_id, progress, current_chapter, current_offset, total_chapters, last_read_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            book.id,
            book.title,
            book.author,
            book.cover,
            book.source_type,
            book.file_path,
            book.format,
            book.book_url,
            book.source_id,
            book.progress,
            book.current_chapter,
            book.current_offset,
            book.total_chapters,
            book.last_read_at,
            book.created_at,
            book.updated_at,
        ],
    );
    db.runSync('DELETE FROM novel_chapters WHERE book_id = ?', [book.id]);
    const stmt = `INSERT INTO novel_chapters (id, book_id, idx, title, content, url) VALUES (?, ?, ?, ?, ?, ?)`;
    chapters.forEach((ch, i) => {
        db.runSync(stmt, [`${book.id}_${i}`, book.id, i, ch.title, ch.content, ch.url ?? '']);
    });
    notifyDb();
}

/** chapterProgress 为本章内进度 0~1；整书进度 = (章节序号 + 本章进度) / 总章节数 */
export function saveNovelProgress(bookId: string, chapterIdx: number, offset: number, chapterProgress: number) {
    const book = getNovelBook(bookId);
    if (!book) return;
    const total = Math.max(1, book.total_chapters);
    const overall = Math.min(1, Math.max(0, (chapterIdx + Math.min(1, Math.max(0, chapterProgress))) / total));
    db.runSync(
        'UPDATE novel_books SET current_chapter = ?, current_offset = ?, progress = ?, last_read_at = ?, updated_at = ? WHERE id = ?',
        [chapterIdx, Math.max(0, Math.round(offset)), overall, Date.now(), Date.now(), bookId],
    );
    notifyDb();
}

export function deleteNovelBook(id: string) {
    db.runSync('DELETE FROM novel_chapters WHERE book_id = ?', [id]);
    db.runSync('DELETE FROM novel_books WHERE id = ?', [id]);
    notifyDb();
}

export function getNovelPref<T>(key: string, fallback: T): T {
    return getJsonSetting<T>(key, fallback);
}

export function setNovelPref(key: string, value: unknown) {
    db.runSync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, JSON.stringify(value)]);
    notifyDb();
}