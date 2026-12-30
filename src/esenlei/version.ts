/** App 版本与关于页更新记录的单一事实来源（所有 UI 都从这里读版本号） */
export const APP_VERSION = '3.7.1';
export const APP_VERSION_NAME = '公开版';
/** 界面显示的版本号统一带小写 v；APK 文件名与 versionName 仍使用不带 v 的 APP_VERSION */
export const APP_VERSION_TAG = `v${APP_VERSION}`;
export const APP_VERSION_LABEL = `${APP_VERSION_TAG} · ${APP_VERSION_NAME}`;

export type ReleaseSection = {
    label: '新增' | '变更' | '修复' | '废弃 / 移除';
    items: string[];
};

export type ReleaseNote = {
    version: string;
    title: string;
    date: string;
    current?: boolean;
    /** 版本亮点：一句话概括这一代最重要的变化 */
    highlight?: string;
    /** 按类别分组，没有内容的类别不写 */
    sections?: ReleaseSection[];
};

/**
 * 更新记录（新→旧）：日期统一精确到天，版本号在界面显示时统一加 v。
 * 每个版本保留标题与日期，最上方是「版本亮点」，下面按「新增 / 变更 / 修复 / 废弃 / 移除」分类，
 * 有什么写什么，没有的类别不写。
 */
export const RELEASE_NOTES: ReleaseNote[] = [
    {
        version: '3.7.1',
        title: '公开版',
        date: '2026-12-30',
        current: true,
        highlight: '做出了一些细微调整',
    },
    {
        version: '3.7.0',
        title: '公开版',
        date: '2026-12-30',
        current: false,
        highlight: '修复了已知的bug',
    },
    {
        version: '3.6.5',
        title: '第七版 · 已知问题修复',
        date: '2026-12-27',
        current: false,
        highlight: '修复了目前已知的bug',
    },
    {
        version: '3.6.4',
        title: '第六版 · 玻璃播放器与进度修复',
        date: '2026-12-27',
        current: false,
        highlight: '修复了音乐迷你播放器透底和最近在看进度条显示问题',
    },
    {
        version: '3.6.3',
        title: '第六版 · 小说阅读修复',
        date: '2026-12-27',
        current: false,
        highlight: '修复了小说封面、章节阅读和部分界面细节问题',
    },
    {
        version: '3.6.2',
        title: '第六版 · 细节修复',
        date: '2026-12-27',
        current: false,
        highlight: '修复了一些细节问题',
    },
    {
        version: '3.6.1',
        title: '第六版 · 投入使用版',
        date: '2026-12-27',
        current: false,
        highlight: '新增了几套主题，修复了主题一直渲染不成功的BUG',
    },
    {
        version: '3.5.1',
        title: '第五版 · 修订',
        date: '2026-12-27',
        current: false,
        sections: [
            {
                label: '变更',
                items: ['优化了界面的显示效果。'],
            },
        ],
    },
    {
        version: '3.5.0',
        title: '第五版 · 全入口界面统一',
        date: '2026-12-27',
        highlight: '首页入口与底部导航入口统一新版界面，笔记全面返工，书影胶囊、相册四列与追剧体验补齐。',
        sections: [
            {
                label: '新增',
                items: [
                    '设置新增组件管理入口，可控制首页「最近笔记」组件显示或隐藏。',
                    '首页最近笔记支持长按弹出移除菜单，只隐藏组件、不删笔记。',
                    '追剧支持全屏无缝续播、长按 3 倍速、左半屏上下滑亮度、右半屏上下滑音量。',
                    '追剧切 Tab 不再强制重拉，仅首次进入 / 切分类 / 切源 / 下拉刷新时重新加载。',
                    '笔记左滑露出固定删除按钮，删除后底部撤销 5 秒。',
                ],
            },
            {
                label: '变更',
                items: [
                    '首页工具箱与底部导航进入的笔记、书影、相册、看小说、音乐统一新版界面；有返回键时标题下放，无返回键时大标题保持在页面顶部。',
                    '大标题统一 32 / 500，首页子页返回钮恢复 38px 原方案。',
                    '书影电影 / 小说胶囊收窄并重做暖米色渐变质感，搜索从左展开停在胶囊右边界 8dp。',
                    '相册照片页改为满宽 4 列网格，底部毛玻璃胶囊在底栏入口自动上移避让。',
                    '音乐搜索占位每次进入或切到音乐页随机显示一位歌手。',
                    '追剧 CMS 热门按源站首页顺序展示，多源同作品收藏合并为一条。',
                ],
            },
            {
                label: '修复',
                items: [
                    '修复笔记双列顺序错乱、白底白卡、按钮不可见、切分类后误选、删分类后列表空白与长按多选不稳定。',
                    '修复相册照片网格缩水、只占左侧一小块的问题。',
                    '修复书影搜索展开宽度写死、与胶囊间距过大的问题。',
                    '修复组件管理页多余说明文字与首页最近笔记长按失效的问题。',
                ],
            },
        ],
    },
    {
        version: '3.4.5',
        title: '第四版 · 追剧体验重构',
        date: '2026-12-26',
        sections: [
            {
                label: '废弃 / 移除',
                items: [
                    '最糟糕的一版，造成了巨量的bug，即将正式投入使用的版本突遭雷击，导致作者本人修复了整个一个晚上没有睡觉，心里骂了这个版本一千遍，久久不能释怀，如果下一个版本不够完善，我就给AI打死。',
                ],
            },
        ],
    },
    {
        version: '3.4.4',
        title: '第四版 · 修订',
        date: '2026-12-26',
        highlight: '重做追剧详情页，把播放器、简介和选集收进一屏。',
        sections: [
            {
                label: '新增',
                items: ['追剧详情页支持内嵌自动播放、历史进度续播和小窗一键全屏。'],
            },
            {
                label: '变更',
                items: [
                    '默认清晰度调整为自动 / 4K / 1080P / 720P，自动优先取当前源最高画质。',
                    '笔记长按多选支持置顶，置顶笔记排在普通笔记前面。',
                    '关于页更新记录改为「版本亮点 + 分类」书写。',
                    '精简追剧配置、音乐配置、笔记页和看小说页的多余提示小字。',
                ],
            },
            {
                label: '废弃 / 移除',
                items: ['移除追剧详情页底部播放按钮与「B站打开」入口。'],
            },
        ],
    },
    {
        version: '3.4.3',
        title: '第四版 · 修订',
        date: '2026-12-26',
        highlight: '修复抽屉与页面过渡，补充首页右滑打开抽屉。',
        sections: [
            {
                label: '变更',
                items: [
                    '优化关于页更新记录、我的开发日期展示、首页字标和桌面图标。',
                    '通用设置工具箱布局右侧改为单行 / 双行。',
                ],
            },
            {
                label: '修复',
                items: [
                    '修复抽屉进入子页停顿、笔记入口失效和工具箱页面没有过渡动画的问题。',
                ],
            },
        ],
    },
    {
        version: '3.4.2',
        title: '第四版 · 修订',
        date: '2026-12-26',
        highlight: '优化抽屉与页面切换过渡，精简设置说明。',
        sections: [
            {
                label: '变更',
                items: ['更换桌面图标，精简设置页说明文字。'],
            },
        ],
    },
    {
        version: '3.2.6',
        title: '第四版 · 修订',
        date: '2026-12-26',
        highlight: '完善工具箱、追剧、看小说、书影、相册与返回体验。',
    },
    {
        version: '3.1.6',
        title: '第四版 · 大版本',
        date: '2026-12-25',
        highlight: '新增四套主题、看小说与无水印，重做界面和工具箱。',
        sections: [
            {
                label: '新增',
                items: ['新增四套全局主题、看小说和无水印模块。'],
            },
            {
                label: '变更',
                items: ['重做首页与工具箱布局。'],
            },
        ],
    },
    {
        version: '2.1.2',
        title: '第三版 · 小版本',
        date: '2026-12-25',
        highlight: 'MeFly 字标改为柔和渐变，去掉多余装饰。',
        sections: [
            {
                label: '变更',
                items: ['移除卡片角落装饰，MeFly 字标改为柔和渐变。'],
            },
        ],
    },
    {
        version: '2.1.1',
        title: '第三版',
        date: '2026-12-24',
        highlight: '完善歌单、书影、追剧、播放器与弹幕体验。',
        sections: [
            {
                label: '修复',
                items: ['修复歌单显示、书影封面持久化和弹幕显示等问题。'],
            },
        ],
    },
    {
        version: '2.0.1',
        title: '第二版 · 小版本',
        date: '2026-12-24',
        highlight: '优化书影与追剧多源，工具箱支持长按整理。',
        sections: [
            {
                label: '新增',
                items: ['工具箱新增长按整理，追剧支持多源切换。'],
            },
        ],
    },
    {
        version: '2.0.0',
        title: '第二版',
        date: '2026-12-24',
        highlight: '新增追剧模块，重构音乐与主题。',
        sections: [
            {
                label: '新增',
                items: ['新增追剧模块。'],
            },
            {
                label: '变更',
                items: ['重构音乐与主题界面。'],
            },
        ],
    },
    {
        version: '1.0.2',
        title: '第一版 · 小版本',
        date: '2026-12-24',
        highlight: '优化音乐搜索、笔记与书影界面。',
        sections: [
            {
                label: '变更',
                items: ['优化音乐搜索、笔记与书影界面。'],
            },
        ],
    },
    {
        version: '1.0.1',
        title: '第一版 · 小版本',
        date: '2026-12-24',
        highlight: 'MeFly第一版问世，出人意料的是还不赖，所以有信心继续迭代了。',
    },
];