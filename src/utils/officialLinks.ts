/**
 * MeFly 的官方地址：全部是编译期常量，不来自用户输入或插件
 * 关于页的「提交问题」「源码仓库」都用它
 */
const GITHUB_REPO = 'https://github.com/frank-fuck/MeFly';

export const officialLinks = {
    /** 代码仓库首页 */
    repository: GITHUB_REPO,
    /** Issue 区：报问题的去处 */
    issues: `${GITHUB_REPO}/issues`,
    /** 开源协议全文（以仓库副本为准） */
    license: `${GITHUB_REPO}/blob/main/LICENSE`,
} as const;