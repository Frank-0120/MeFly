/** 看小说：类型与书源规则常量 */
export type NovelBook = {
    id: string;
    title: string;
    author: string;
    cover: string;
    source_type: 'local' | 'online';
    file_path: string;
    format: string;
    book_url: string;
    source_id: string;
    progress: number;
    current_chapter: number;
    current_offset: number;
    total_chapters: number;
    last_read_at: number | null;
    created_at: number;
    updated_at: number;
};

export type NovelChapter = {
    id: string;
    book_id: string;
    idx: number;
    title: string;
    content: string;
    url: string;
};

/**
 * 书源规则：
 * - 默认 json 模式：按点路径取值，路径里的 * 表示把数组展开合并（如 data.volumes.*.chapters）
 * - html 模式：searchList / tocList 直接写 CSS 选择器，searchId / tocId / searchName 等用选择器或属性
 * - 各接口可单独指定 GET / POST 与请求体模板（{{kw}} / {{id}} / {{chapterId}} / {{chapterIndex}}）
 * - tocId 写 $index 时用「章节在目录里的 1 起序号」当章节编号
 */
export type NovelRuleMethod = 'GET' | 'POST';

export type NovelJsonRules = {
    mode?: 'json' | 'html';
    searchUrl: string;
    searchMethod?: NovelRuleMethod;
    searchBody?: string;
    searchList: string;
    searchId?: string;
    searchIdRegex?: string;
    searchName?: string;
    searchAuthor?: string;
    searchCover?: string;
    searchIntro?: string;
    tocUrl: string;
    tocMethod?: NovelRuleMethod;
    tocBody?: string;
    tocList: string;
    tocTitle?: string;
    tocId?: string;
    tocNext?: string;
    contentUrl: string;
    contentMethod?: NovelRuleMethod;
    contentBody?: string;
    contentText: string;
    contentTitle?: string;
    contentDropRegex?: string;
};

export type NovelSource = {
    id: string;
    name: string;
    url: string;
    enabled: boolean;
    builtin: boolean;
    rules: NovelJsonRules;
    updated_at: number;
};

export type NovelSearchItem = {
    sourceId: string;
    sourceName: string;
    bookId: string;
    title: string;
    author: string;
    cover: string;
    intro: string;
};

/** ordinal：章节在目录里的 1 起始顺序，部分接口按顺序取章 */
export type OnlineChapter = { title: string; chapterId: string; ordinal?: number };

export const SOURCE_TEMPLATE_JSON = JSON.stringify(
    {
        name: '我的书源',
        url: 'https://example.com/api',
        rules: {
            searchUrl: 'https://example.com/api/search?kw={{kw}}',
            searchList: 'data.list',
            searchId: 'id',
            searchName: 'title',
            searchAuthor: 'author',
            searchCover: 'cover',
            searchIntro: 'intro',
            tocUrl: 'https://example.com/api/toc?id={{id}}',
            tocList: 'data.chapters',
            tocTitle: 'title',
            tocId: 'id',
            tocNext: 'data.next',
            contentUrl: 'https://example.com/api/content?id={{id}}&cid={{chapterId}}',
            contentText: 'data.text',
            contentTitle: 'data.title',
        },
    },
    null,
    2,
);