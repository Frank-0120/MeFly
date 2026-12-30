/**
 * 本地补丁：expo-video 在播放本地 DASH 清单（file://...mpd）时，会用不带 VideoSource.headers 的
 * DefaultDataSource 去请求 http(s) 媒体分片，导致 B站 DASH 直链返回 403。
 * 该脚本在每次 npm install 后自动把带请求头的 OkHttp 工厂包进 DefaultDataSource，
 * 让 file:// 清单照常读取、http(s) 分片带 Referer / User-Agent / Cookie。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const target = path.join(
    root,
    'node_modules',
    'expo-video',
    'android',
    'src',
    'main',
    'java',
    'expo',
    'modules',
    'video',
    'utils',
    'DataSourceUtils.kt',
);

if (!fs.existsSync(target)) {
    console.warn('[patch-expo-video] expo-video 源码不存在，跳过');
    process.exit(0);
}

const source = fs.readFileSync(target, 'utf8');
if (source.includes('MeFly fix')) {
    console.log('[patch-expo-video] 已应用，无需重复');
    process.exit(0);
}

const marker = 'fun buildBaseDataSourceFactory(';
const start = source.indexOf(marker);
const bodyStart = source.indexOf('): DataSource.Factory {', start);
const end = source.indexOf('\n}\n', bodyStart);
if (start < 0 || bodyStart < 0 || end < 0) {
    console.warn('[patch-expo-video] 未找到目标函数，跳过');
    process.exit(0);
}

const patched = `fun buildBaseDataSourceFactory(
  context: Context,
  videoSource: VideoSource,
  cacheStorageKey: String? = null
): DataSource.Factory {
  if (videoSource.uri?.scheme?.startsWith("http") == true) {
    return buildOkHttpDataSourceFactory(context, videoSource, cacheStorageKey)
  }
  // MeFly fix: local DASH manifests (file://...mpd) fetch their media segments over HTTP.
  // Route those HTTP requests through OkHttp as well so VideoSource.headers (Referer / User-Agent / Cookie)
  // are sent for every segment instead of being dropped.
  if (!videoSource.headers.isNullOrEmpty()) {
    return DefaultDataSource.Factory(context, buildOkHttpDataSourceFactory(context, videoSource, cacheStorageKey))
  }
  return DefaultDataSource.Factory(context)
}`;

fs.writeFileSync(target, source.slice(0, start) + patched + source.slice(end + 2), 'utf8');
console.log('[patch-expo-video] 补丁已应用');