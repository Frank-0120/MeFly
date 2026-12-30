/**
 * 兼容旧导入的版本展示辅助：统一从 version.ts 读取。
 * 之所以单独拆一个轻文件，是为了让启动页不需要把 RELEASE_NOTES 整包拉进首屏。
 */
import { APP_VERSION_TAG } from './version';

export function appVersionLabel(): string {
    return `MeFly · ${APP_VERSION_TAG}`;
}