/** 看小说：书源存储、轻量规则引擎（不内置任何书源，书源由用户自行添加或导入） */
import * as cheerio from 'cheerio';

import { db, notifyDb } from './db';
import {
    type NovelJsonRules,
    type NovelRuleMethod,
    type NovelSearchItem,
    type NovelSource,
    type OnlineChapter,
} from './novelTypes';

export function sanitizeRules(input: unknown): NovelJsonRules | null {
    if (!input || typeof input !== 'object') return null;
    const r = input as Record<string, unknown>;
    const pick = (k: keyof NovelJsonRules) => (typeof r[k] === 'string' ? String(r[k]).trim() : '');
    const method = (
        k: 'searchMethod' | 'tocMethod' | 'contentMethod',
    ): NovelRuleMethod | undefined => {
        const v = pick(k).toUpperCase();
        return v === 'POST' ? 'POST' : v === 'GET' ? 'GET' : undefined;
    };
    const rules: NovelJsonRules = {
        searchUrl: pick('searchUrl'),
        searchList: pick('searchList'),
        searchId: pick('searchId'),
        searchName: pick('searchName'),
        searchAuthor: pick('searchAuthor'),
        searchCover: pick('searchCover'),
        searchIntro: pick('searchIntro'),
        tocUrl: pick('tocUrl'),
        tocList: pick('tocList'),
        tocTitle: pick('tocTitle'),
        tocId: pick('tocId'),
        tocNext: pick('tocNext'),
        contentUrl: pick('contentUrl'),
        contentText: pick('contentText'),
        contentTitle: pick('contentTitle'),
        searchIdRegex: pick('searchIdRegex'),
        contentDropRegex: pick('contentDropRegex'),
    };
    if (pick('mode') === 'html') rules.mode = 'html';
    const searchMethod = method('searchMethod');
    if (searchMethod) rules.searchMethod = searchMethod;
    const tocMethod = method('tocMethod');
    if (tocMethod) rules.tocMethod = tocMethod;
    const contentMethod = method('contentMethod');
    if (contentMethod) rules.contentMethod = contentMethod;
    if (pick('searchBody')) rules.searchBody = pick('searchBody');
    if (pick('tocBody')) rules.tocBody = pick('tocBody');
    if (pick('contentBody')) rules.contentBody = pick('contentBody');
    if (!rules.searchUrl || !rules.searchList || !rules.tocUrl || !rules.tocList || !rules.contentUrl || !rules.contentText) {
        return null;
    }
    return rules;
}

type SourceRow = { id: string; name: string; url: string; enabled: number; builtin: number; rules_json: string; updated_at: number };

function rowToSource(row: SourceRow): NovelSource | null {
    try {
        const rules = sanitizeRules(JSON.parse(row.rules_json));
        if (!rules) return null;
        return {
            id: row.id,
            name: row.name,
            url: row.url,
            enabled: !!row.enabled,
            builtin: !!row.builtin,
            rules,
            updated_at: row.updated_at,
        };
    } catch {
        return null;
    }
}

export function loadNovelSources(): NovelSource[] {
    const rows = db.getAllSync<SourceRow>('SELECT * FROM novel_sources ORDER BY builtin DESC, updated_at ASC');
    const list: NovelSource[] = [];
    for (const row of rows) {
        const s = rowToSource(row);
        if (s) list.push(s);
    }
    return list;
}

export function saveNovelSource(source: NovelSource) {
    db.runSync(
        'INSERT OR REPLACE INTO novel_sources (id, name, url, enabled, builtin, rules_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [source.id, source.name, source.url, source.enabled ? 1 : 0, source.builtin ? 1 : 0, JSON.stringify(source.rules), Date.now()],
    );
    notifyDb();
}

export function setNovelSourceEnabled(id: string, enabled: boolean) {
    db.runSync('UPDATE novel_sources SET enabled = ?, updated_at = ? WHERE id = ?', [enabled ? 1 : 0, Date.now(), id]);
    notifyDb();
}

export function deleteNovelSource(id: string) {
    db.runSync('DELETE FROM novel_sources WHERE id = ?', [id]);
    notifyDb();
}

export function resetNovelSources() {
    db.runSync('DELETE FROM novel_sources');
    notifyDb();
}

export function makeCustomNovelSource(name: string, url: string, rules: NovelJsonRules): NovelSource {
    return {
        id: `src_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || '自定义书源',
        url: url.trim(),
        enabled: true,
        builtin: false,
        rules,
        updated_at: Date.now(),
    };
}

/** 导入 JSON：支持单个书源对象或书源数组（name + url + rules） */
export function importNovelSourcesJson(text: string): number {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        throw new Error('JSON 格式不正确，请检查括号和引号');
    }
    const arr = Array.isArray(raw) ? raw : [raw];
    let added = 0;
    for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const rules = sanitizeRules(obj.rules);
        if (!rules) throw new Error('书源规则缺少必填项：searchUrl / searchList / tocUrl / tocList / contentUrl / contentText');
        saveNovelSource(makeCustomNovelSource(String(obj.name ?? ''), String(obj.url ?? ''), rules));
        added += 1;
    }
    if (!added) throw new Error('没有识别到可导入的书源');
    return added;
}

// ---------- 基础请求工具 ----------
const UA_APP =
    'Mozilla/5.0 (Linux; Android 13; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';

type FetchOpts = { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string };

/** 点路径取值：支持数组下标与 * 通配（把数组展开合并），如 data.volumes.*.chapters */
function walkPath(cur: unknown, keys: string[]): unknown {
    if (!keys.length) return cur;
    if (cur === null || cur === undefined) return undefined;
    const [key, ...rest] = keys;
    if (key === undefined) return cur;
    if (key === '*') {
        if (!Array.isArray(cur)) return undefined;
        const out: unknown[] = [];
        for (const item of cur) {
            const r = walkPath(item, rest);
            if (Array.isArray(r)) out.push(...r);
            else if (r !== undefined) out.push(r);
        }
        return out;
    }
    if (Array.isArray(cur)) {
        const idx = Number(key);
        return Number.isInteger(idx) ? walkPath(cur[idx], rest) : undefined;
    }
    if (typeof cur === 'object') {
        return walkPath((cur as Record<string, unknown>)[key], rest);
    }
    return undefined;
}

function getByPath(root: unknown, path: string): unknown {
    if (!path) return root;
    return walkPath(root, path.split('.'));
}

/** URL 模板变量：常规编码，但保留路径分隔符 /（HTML 书源的章节地址常是 /chapter/xx.html） */
function template(tpl: string, vars: Record<string, string>): string {
    return tpl.replace(/\{\{(\w+)\}\}/g, (_, key: string) =>
        encodeURIComponent(vars[key] ?? '').replace(/%2F/gi, '/'),
    );
}

function isJsonBody(body: string): boolean {
    const s = body.trimStart();
    return s.startsWith('{') || s.startsWith('[');
}

/** 请求体模板：JSON 体按 JSON 字符串转义，表单体按 URL 编码 */
function fillBody(tpl: string, vars: Record<string, string>): string {
    const json = isJsonBody(tpl);
    return tpl.replace(/\{\{(\w+)\}\}/g, (_, key: string) => {
        const v = vars[key] ?? '';
        return json ? JSON.stringify(v).slice(1, -1) : encodeURIComponent(v);
    });
}

function str(v: unknown): string {
    return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}

/** 截取响应中的第一个完整 JSON 对象（部分接口会在后面追加第二个 JSON） */
function parseFirstJson(text: string): unknown {
    const start = text.indexOf('{');
    if (start < 0) throw new Error('接口返回的不是 JSON');
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < text.length; i += 1) {
        const ch = text[i];
        if (inStr) {
            if (esc) esc = false;
            else if (ch === '\\') esc = true;
            else if (ch === '"') inStr = false;
            continue;
        }
        if (ch === '"') inStr = true;
        else if (ch === '{') depth += 1;
        else if (ch === '}') {
            depth -= 1;
            if (depth === 0) {
                try {
                    return JSON.parse(text.slice(start, i + 1));
                } catch {
                    throw new Error('接口 JSON 解析失败');
                }
            }
        }
    }
    throw new Error('接口 JSON 不完整');
}

async function fetchTextOnce(url: string, opts: FetchOpts = {}, timeoutMs = 18000): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            method: opts.method ?? 'GET',
            headers: { 'User-Agent': UA_APP, ...(opts.headers ?? {}) },
            body: opts.body,
            signal: controller.signal,
        });
        const text = await res.text();
        if (!res.ok) throw new Error(`接口返回 ${res.status}`);
        return text;
    } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') throw new Error('书源连接超时');
        throw e instanceof Error ? e : new Error('书源请求失败');
    } finally {
        clearTimeout(timer);
    }
}

async function requestRule(
    url: string,
    method: NovelRuleMethod | undefined,
    bodyTpl: string | undefined,
    vars: Record<string, string>,
    timeoutMs = 18000,
): Promise<string> {
    const isPost = method === 'POST';
    const body = isPost && bodyTpl ? fillBody(bodyTpl, vars) : undefined;
    const headers: Record<string, string> = { Accept: 'application/json,text/plain,*/*' };
    if (body !== undefined) {
        headers['Content-Type'] = isJsonBody(body) ? 'application/json' : 'application/x-www-form-urlencoded';
    }
    return fetchTextOnce(url, { method: isPost ? 'POST' : 'GET', body, headers }, timeoutMs);
}

async function fetchJsonByRule(
    url: string,
    method: NovelRuleMethod | undefined,
    bodyTpl: string | undefined,
    vars: Record<string, string>,
    timeoutMs = 18000,
): Promise<unknown> {
    const text = await requestRule(url, method, bodyTpl, vars, timeoutMs);
    return parseFirstJson(text);
}

function squash(s: string): string {
    return s.replace(/\s+/g, ' ').trim();
}

/** 封面地址规整：协议补齐（// 与 http 开头统一为 https） */
export function normalizeNovelCover(raw: string): string {
    let u = (raw || '').trim();
    if (!u) return '';
    if (u.startsWith('//')) u = `https:${u}`;
    if (u.startsWith('http://')) u = `https://${u}`;
    return u;
}

// ---------- HTML 书源 ----------
async function searchHtml(source: NovelSource, kw: string): Promise<NovelSearchItem[]> {
    const rules = source.rules;
    const html = await requestRule(
        template(rules.searchUrl, { kw }),
        rules.searchMethod,
        rules.searchBody,
        { kw },
        16000,
    );
    const $ = cheerio.load(html);
    const out: NovelSearchItem[] = [];
    const seen = new Set<string>();
    $(rules.searchList).each((_, el) => {
        const item = $(el);
        const idNode = rules.searchId ? item.find(rules.searchId).first() : item;
        const rawId = idNode.attr('href') || '';
        let id = rawId;
        if (rules.searchIdRegex) {
            try {
                const m = rawId.match(new RegExp(rules.searchIdRegex));
                id = m && m[1] ? m[1] : '';
            } catch {
                id = '';
            }
        }
        const titleNode = rules.searchName ? item.find(rules.searchName).first() : item;
        const title = squash(titleNode.text());
        if (!id || !title || seen.has(id)) return;
        seen.add(id);
        const authorNode = rules.searchAuthor ? item.find(rules.searchAuthor).first() : null;
        const author = authorNode ? squash(authorNode.text()) : '';
        const coverNode = rules.searchCover ? item.find(rules.searchCover).first() : null;
        const cover = coverNode ? coverNode.attr('src') || coverNode.attr('data-src') || '' : '';
        const introNode = rules.searchIntro ? item.find(rules.searchIntro).first() : null;
        const intro = introNode ? squash(introNode.text()) : '';
        out.push({
            sourceId: source.id,
            sourceName: source.name,
            bookId: id,
            title,
            author,
            cover: normalizeNovelCover(cover),
            intro,
        });
    });
    return out;
}

async function tocHtml(source: NovelSource, bookId: string): Promise<OnlineChapter[]> {
    const rules = source.rules;
    const html = await requestRule(
        template(rules.tocUrl, { id: bookId }),
        rules.tocMethod,
        rules.tocBody,
        { id: bookId },
        18000,
    );
    const $ = cheerio.load(html);
    const attrName = rules.tocId || 'href';
    const chapters: OnlineChapter[] = [];
    const seen = new Set<string>();
    $(rules.tocList).each((_, el) => {
        const node = $(el);
        const chapterId = (node.attr(attrName) || '').trim();
        const title = squash(rules.tocTitle ? node.find(rules.tocTitle).first().text() : node.text());
        if (!chapterId || !title || seen.has(chapterId)) return;
        seen.add(chapterId);
        chapters.push({ title, chapterId });
    });
    if (!chapters.length) throw new Error('这个书源没有返回可用目录');
    return chapters;
}

async function contentHtml(
    source: NovelSource,
    bookId: string,
    chapterId: string,
): Promise<{ title: string; text: string }> {
    const rules = source.rules;
    const vars = { id: bookId, ...chapterVars(chapterId) };
    const html = await requestRule(
        template(rules.contentUrl, vars),
        rules.contentMethod,
        rules.contentBody,
        vars,
        18000,
    );
    const $ = cheerio.load(html);
    const raw = $(rules.contentText).first().html() || '';
    let text = cleanChapterText(raw);
    if (rules.contentDropRegex) {
        try {
            const drop = new RegExp(rules.contentDropRegex, 'i');
            text = text
                .split('\n')
                .filter(line => !drop.test(line))
                .join('\n')
                .replace(/\n{3,}/g, '\n\n')
                .trim();
        } catch {
            // 正则写错时不做过滤
        }
    }
    if (!text) throw new Error('这个书源没有返回正文内容');
    const title = rules.contentTitle ? squash($(rules.contentTitle).first().text()) : '';
    return { title, text };
}

// ---------- 对外引擎 ----------
export async function searchNovelSource(source: NovelSource, keyword: string): Promise<NovelSearchItem[]> {
    const kw = keyword.trim();
    if (!kw) return [];
    if (source.rules.mode === 'html') return searchHtml(source, kw);
    const json = await fetchJsonByRule(
        template(source.rules.searchUrl, { kw }),
        source.rules.searchMethod,
        source.rules.searchBody,
        { kw },
    );
    const list = getByPath(json, source.rules.searchList);
    const arr = Array.isArray(list) ? list : [];
    const out: NovelSearchItem[] = [];
    for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const id = str(getByPath(obj, source.rules.searchId || 'id'));
        const title = str(getByPath(obj, source.rules.searchName || 'title')).trim();
        if (!id || !title) continue;
        out.push({
            sourceId: source.id,
            sourceName: source.name,
            bookId: id,
            title,
            author: str(getByPath(obj, source.rules.searchAuthor || 'author')).trim(),
            cover: normalizeNovelCover(str(getByPath(obj, source.rules.searchCover || 'cover'))),
            intro: str(getByPath(obj, source.rules.searchIntro || 'intro')).trim(),
        });
    }
    return out;
}

export async function searchNovelAll(keyword: string): Promise<NovelSearchItem[]> {
    const sources = loadNovelSources().filter(s => s.enabled);
    if (!sources.length) throw new Error('没有启用的书源，请到书源管理里启用一个');
    const results = await Promise.allSettled(sources.map(s => searchNovelSource(s, keyword)));
    const merged: NovelSearchItem[] = [];
    let lastErr = '';
    for (const r of results) {
        if (r.status === 'fulfilled') merged.push(...r.value);
        else lastErr = r.reason instanceof Error ? r.reason.message : '书源搜索失败';
    }
    if (!merged.length && lastErr) throw new Error(lastErr);
    return merged;
}

export async function testNovelSource(source: NovelSource): Promise<{ latencyMs: number; count: number }> {
    const start = Date.now();
    const list = await searchNovelSource(source, '斗破苍穹');
    return { latencyMs: Date.now() - start, count: list.length };
}

export async function fetchOnlineToc(source: NovelSource, bookId: string): Promise<OnlineChapter[]> {
    if (source.rules.mode === 'html') return tocHtml(source, bookId);
    const firstUrl = template(source.rules.tocUrl, { id: bookId });
    let json = await fetchJsonByRule(
        firstUrl,
        source.rules.tocMethod,
        source.rules.tocBody,
        { id: bookId },
    );
    const chapters: OnlineChapter[] = [];
    const seen = new Set<string>();
    const idRule = source.rules.tocId || 'id';
    let pageUrl = firstUrl;
    for (let page = 0; page < 30; page += 1) {
        const list = getByPath(json, source.rules.tocList);
        const arr = Array.isArray(list) ? list : [];
        let added = 0;
        for (const item of arr) {
            if (!item || typeof item !== 'object') continue;
            const ordinal = chapters.length + 1;
            const chapterId = idRule === '$index' ? String(ordinal) : str(getByPath(item, idRule));
            const title = str(getByPath(item, source.rules.tocTitle || 'title')).trim();
            if (!chapterId || !title || seen.has(chapterId)) continue;
            seen.add(chapterId);
            chapters.push({ title, chapterId, ordinal });
            added += 1;
        }
        const next = str(getByPath(json, source.rules.tocNext || ''));
        if (!next || added === 0) break;
        try {
            const r = pageUrl.includes('?') ? next.replace(/^.*?\?/, '?') : next;
            pageUrl = new URL(r, pageUrl).toString();
        } catch {
            break;
        }
        json = await fetchJsonByRule(
            pageUrl,
            source.rules.tocMethod,
            source.rules.tocBody,
            { id: bookId },
        );
    }
    if (!chapters.length) throw new Error('这个书源没有返回可用目录');
    return chapters;
}

/** 清洗书源正文：去掉接口夹带的样式/HTML 残片，保留可读段落 */
export function cleanChapterText(raw: string): string {
    let s = raw.replace(/\r\n?/g, '\n');
    // 部分接口把内嵌样式块一起塞进正文
    s = s.replace(/\/\*<!\[CDATA\[\*\/[\s\S]*?\/\*\]\]>\*\//g, '\n');
    s = s.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '');
    // 接口截断标签后残留的属性前缀：class="muye-reader-content noselect"> 正文
    s = s.replace(/^[A-Za-z_][\w:-]*=(?:"[^"]*"|'[^']*')\s*>\s*/, '');
    s = s.replace(/<br\s*\/?>/gi, '\n');
    s = s.replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n');
    s = s.replace(/<\/?[a-zA-Z][^>]*>/g, '');
    s = s
        .replace(/&nbsp;/gi, ' ')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&amp;/gi, '&')
        .replace(/&#(\d+);/g, (_, n: string) => {
            const code = Number(n);
            try {
                return Number.isFinite(code) ? String.fromCodePoint(code) : '';
            } catch {
                return '';
            }
        });
    s = s
        .split('\n')
        .map(line => line.replace(/[ \t\u00a0]+/g, ' ').trim())
        .join('\n');
    s = s.replace(/\n{3,}/g, '\n\n').trim();
    return s;
}

/** 阅读页存下来的章节地址可能是「章节编号|序号」，这里拆出模板变量 */
function chapterVars(chapterId: string): { chapterId: string; chapterIndex: string } {
    const [idPart, ordPart] = chapterId.split('|');
    const id = idPart || chapterId;
    return { chapterId: id, chapterIndex: ordPart || id };
}

export async function fetchOnlineContent(source: NovelSource, bookId: string, chapterId: string): Promise<{ title: string; text: string }> {
    if (source.rules.mode === 'html') return contentHtml(source, bookId, chapterId);
    const vars = { id: bookId, ...chapterVars(chapterId) };
    const json = await fetchJsonByRule(
        template(source.rules.contentUrl, vars),
        source.rules.contentMethod,
        source.rules.contentBody,
        vars,
    );
    const textRaw = getByPath(json, source.rules.contentText);
    const text = typeof textRaw === 'string' ? cleanChapterText(textRaw) : '';
    if (!text) {
        const err = str(getByPath(json, 'chapter_error')) || str(getByPath(json, 'message')) || '这个书源没有返回正文内容';
        throw new Error(err);
    }
    const title = str(getByPath(json, source.rules.contentTitle || 'title')).trim();
    return { title, text };
}