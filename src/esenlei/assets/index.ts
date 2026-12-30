/** 应用内置素材（全部为本地打包资源，离线可用） */
export const IMG = {
    /** 旧头像：仅「我的开发」里的 MeFly 记录使用 */
    appIcon: require('./app-icon.png'),
    /** 新版雾蓝框图标：启动页、关于页、设置抽屉使用 */
    appIconV2: require('./app-icon-v2.png'),
    splash: require('./splash-portrait.jpg'),
    developer: require('./developer.jpg'),
    qq: require('./qq.jpg'),
    /** 3.6.1 新主题预烘焙背景 */
    bgFrosted: require('./theme-frosted-bg.jpg'),
    bgLightglass: require('./theme-lightglass-bg.jpg'),
    bgFog: require('./theme-fog-bg.jpg'),
    bgGrayglass: require('./theme-grayglass-bg.jpg'),
    /** 3.6.1 首次主题选择页 4 套首页预览 */
    previewMinimal: require('./preview-minimal.jpg'),
    previewFrosted: require('./preview-frosted.jpg'),
    previewFog: require('./preview-fog.jpg'),
    previewDusk: require('./preview-dusk.jpg'),
} as const;

export type CoverKey = keyof typeof IMG;

/** 书影音作品封面：不再内置任何版权海报，未填写封面时界面用渐变 + 首字占位 */
export const COVER_BY_TITLE: Record<string, CoverKey> = {};

export function coverForTitle(title: string): CoverKey | null {
    return COVER_BY_TITLE[title] ?? null;
}