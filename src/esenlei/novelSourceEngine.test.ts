/** 书源引擎单测：POST / JSON 通配路径 / html 选择器 / 表单与 JSON 请求体 */
import {
    fetchOnlineContent,
    fetchOnlineToc,
    sanitizeRules,
    searchNovelSource,
} from './novelSourceEngine';

import type { NovelSource } from './novelTypes';

jest.mock('./db', () => ({
    db: { getAllSync: jest.fn(() => []), runSync: jest.fn() },
    notifyDb: jest.fn(),
}));

type FetchCall = { url: string; init?: RequestInit };

const fetchMock = jest.fn();
const originalFetch = global.fetch;

function jsonResponse(body: unknown) {
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
}

function textResponse(body: string) {
    return { ok: true, status: 200, text: async () => body };
}

function makeSource(name: string, rules: Record<string, unknown>, id = 'test-src'): NovelSource {
    const safe = sanitizeRules(rules);
    if (!safe) throw new Error('测试规则不合法');
    return { id, name, url: 'https://example.com', enabled: true, builtin: false, rules: safe, updated_at: 0 };
}

const calls = (): FetchCall[] => fetchMock.mock.calls.map(([url, init]) => ({ url: url as string, init: init as RequestInit }));

beforeEach(() => {
    fetchMock.mockReset();
    (global as unknown as { fetch: typeof fetchMock }).fetch = fetchMock;
});

afterAll(() => {
    (global as unknown as { fetch: typeof originalFetch }).fetch = originalFetch;
});

describe('novelSourceEngine · json 模式（POST / 通配路径 / $index）', () => {
    const rules = {
        searchUrl: 'https://api.test/fq',
        searchMethod: 'POST',
        searchBody: '{"method":"search","keyword":"{{kw}}"}',
        searchList: 'data.items',
        searchId: 'id',
        searchName: 'title',
        searchAuthor: 'author',
        searchCover: 'thumb',
        searchIntro: 'abstract',
        tocUrl: 'https://api.test/fq',
        tocMethod: 'POST',
        tocBody: '{"method":"chapters","id":"{{id}}"}',
        tocList: 'data.volumes.*.chapters',
        tocTitle: 'title',
        tocId: '$index',
        contentUrl: 'https://api.test/fq',
        contentMethod: 'POST',
        contentBody: '{"method":"chapter","id":"{{id}}","chapter":"{{chapterIndex}}"}',
        contentText: 'data.items.0.content',
        contentTitle: 'data.items.0.chapter_title',
    };

    it('搜索：POST JSON 体带转义，响应按 data.items 解析', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse({
                code: 1,
                data: {
                    items: [
                        {
                            id: 'b1',
                            title: '书一',
                            author: '作者甲',
                            thumb: '//img.example/x.jpg',
                            abstract: '简介',
                        },
                    ],
                },
            }),
        );
        const source = makeSource('测试源', rules);
        const list = await searchNovelSource(source, '斗破"苍穹');

        const [call] = calls();
        expect(call?.url).toBe('https://api.test/fq');
        expect(call?.init?.method).toBe('POST');
        expect((call?.init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
        expect(JSON.parse(String(call?.init?.body))).toEqual({ method: 'search', keyword: '斗破"苍穹' });
        expect(list).toEqual([
            {
                sourceId: 'test-src',
                sourceName: '测试源',
                bookId: 'b1',
                title: '书一',
                author: '作者甲',
                cover: 'https://img.example/x.jpg',
                intro: '简介',
            },
        ]);
    });

    it('目录：通配路径展开分卷章节，tocId=$index 用 1 起序号', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse({
                data: {
                    volumes: [
                        { chapters: [{ id: 'c1', title: '第一章' }, { id: 'c2', title: '第二章' }] },
                        { chapters: [{ id: 'c3', title: '第三章' }] },
                    ],
                },
            }),
        );
        const source = makeSource('测试源', rules);
        const chapters = await fetchOnlineToc(source, 'b1');

        expect(JSON.parse(String(calls()[0]?.init?.body))).toEqual({ method: 'chapters', id: 'b1' });
        expect(chapters).toEqual([
            { title: '第一章', chapterId: '1', ordinal: 1 },
            { title: '第二章', chapterId: '2', ordinal: 2 },
            { title: '第三章', chapterId: '3', ordinal: 3 },
        ]);
    });

    it('正文：阅读页存下来的 "序号|序号" 拆成 chapterIndex 传入', async () => {
        fetchMock.mockResolvedValueOnce(
            jsonResponse({
                data: { items: [{ content: '正文第一段<br/>第二段', chapter_title: '第二章' }] },
            }),
        );
        const source = makeSource('测试源', rules);
        const res = await fetchOnlineContent(source, 'b1', '2|2');

        expect(JSON.parse(String(calls()[0]?.init?.body))).toEqual({ method: 'chapter', id: 'b1', chapter: '2' });
        expect(res).toEqual({ title: '第二章', text: '正文第一段\n第二段' });
    });

    it('旧的 GET 书源不受影响：{{chapterId}} 原样代入', async () => {
        fetchMock.mockResolvedValueOnce(jsonResponse({ data: { text: '老接口正文', title: '标题' } }));
        const source = makeSource('旧源', {
            searchUrl: 'https://api.test/old?kw={{kw}}',
            searchList: 'data.list',
            tocUrl: 'https://api.test/old/toc?id={{id}}',
            tocList: 'data.chapters',
            contentUrl: 'https://api.test/old/content?id={{id}}&cid={{chapterId}}',
            contentText: 'data.text',
            contentTitle: 'data.title',
        });
        const res = await fetchOnlineContent(source, 'b9', 'ch-7');

        expect(calls()[0]?.url).toBe('https://api.test/old/content?id=b9&cid=ch-7');
        expect(calls()[0]?.init?.method).toBe('GET');
        expect(res).toEqual({ title: '标题', text: '老接口正文' });
    });
});

describe('novelSourceEngine · html 模式', () => {
    const rules = {
        mode: 'html',
        searchUrl: 'https://html.test/s.php',
        searchMethod: 'POST',
        searchBody: 'type=articlename&s={{kw}}&submit=',
        searchList: 'ul.search li:not(.fen)',
        searchId: '.name a',
        searchIdRegex: '/book/(\\d+)',
        searchName: '.name a',
        searchAuthor: '.zuo',
        tocUrl: 'https://html.test/newbook/{{id}}/',
        tocList: '.info a[href*="/chapter/"]:not(:contains("开始阅读"))',
        contentUrl: 'https://html.test{{chapterId}}',
        contentText: '.txt',
        contentTitle: 'h1',
        contentDropRegex: 'biquge365\\.net|一秒记住|笔趣阁.*无弹窗',
    };

    it('搜索：表单 POST + CSS 选择器 + 链接正则取编号', async () => {
        fetchMock.mockResolvedValueOnce(
            textResponse(`
                <ul class="search">
                    <li class="fen"><span class="name">书名</span></li>
                    <li><span class="name"><a href="/book/090832/" title="x">临渊行</a></span><span class="zuo"><a href="/author/a">作者A</a></span></li>
                </ul>`),
        );
        const source = makeSource('HTML源', rules);
        const list = await searchNovelSource(source, '临渊行');

        const [call] = calls();
        expect(call?.init?.method).toBe('POST');
        expect((call?.init?.headers as Record<string, string>)['Content-Type']).toBe('application/x-www-form-urlencoded');
        expect(call?.init?.body).toBe(`type=articlename&s=${encodeURIComponent('临渊行')}&submit=`);
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({ bookId: '090832', title: '临渊行', author: '作者A' });
    });

    it('目录：过滤掉「开始阅读」', async () => {
        fetchMock.mockResolvedValueOnce(
            textResponse(`
                <div class="info">
                    <li><a href="/chapter/090832/1.html">开始阅读</a></li>
                    <li><a href="/chapter/090832/2.html">第一章 起</a></li>
                    <li><a href="/chapter/090832/3.html">第二章 承</a></li>
                </div>`),
        );
        const source = makeSource('HTML源', rules);
        const chapters = await fetchOnlineToc(source, '090832');

        expect(calls()[0]?.url).toBe('https://html.test/newbook/090832/');
        expect(chapters.map(c => c.title)).toEqual(['第一章 起', '第二章 承']);
        expect(chapters[0]?.chapterId).toBe('/chapter/090832/2.html');
    });

    it('正文：取 .txt 的 HTML 清洗并过滤广告行', async () => {
        fetchMock.mockResolvedValueOnce(
            textResponse(`
                <h1>第一章 起</h1>
                <div class="txt">
                    <p>一秒记住【笔趣阁】biquge365.net，更新快，无弹窗！</p><br>
                    &nbsp;&nbsp;正文第一行<br/>&nbsp;&nbsp;正文第二行
                </div>`),
        );
        const source = makeSource('HTML源', rules);
        const res = await fetchOnlineContent(source, '090832', '/chapter/090832/2.html');

        expect(calls()[0]?.url).toBe('https://html.test/chapter/090832/2.html');
        expect(res.title).toBe('第一章 起');
        expect(res.text).toBe('正文第一行\n正文第二行');
    });
});