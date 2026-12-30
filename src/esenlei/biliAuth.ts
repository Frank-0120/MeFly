/**
 * B站扫码授权：只用于获取 1080P / 1080P+ 及更高清晰度的播放地址。
 * 登录信息只保存在本机 settings（bili_auth_v1），不会随本地备份导出。
 */
import { getJsonSetting, setSetting } from './db';

export type BiliAuth = {
    isLogin: boolean;
    uname: string;
    mid: string;
    face?: string;
    sessdata: string;
    biliJct: string;
    dedeUserid: string;
    ckMd5?: string;
    refreshToken?: string;
    savedAt: number;
};

export const BILI_AUTH_KEY = 'bili_auth_v1';

const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const HEADERS: Record<string, string> = {
    'User-Agent': UA,
    Referer: 'https://www.bilibili.com/',
    Origin: 'https://www.bilibili.com',
    Accept: 'application/json, text/plain, */*',
};

export function getBiliAuth(): BiliAuth | null {
    try {
        const saved = getJsonSetting<BiliAuth | null>(BILI_AUTH_KEY, null);
        if (saved && saved.isLogin && saved.sessdata) return saved;
    } catch {
        // 损坏数据按未登录处理
    }
    return null;
}

function encodeCookieValue(value: string): string {
    // 老的登录数据可能已经带 %2C 编码，避免二次编码破坏 Cookie
    return /%[0-9A-Fa-f]{2}/.test(value) ? value : encodeURIComponent(value);
}

export function biliCookie(auth: BiliAuth | null): string {
    if (!auth?.sessdata) return '';
    return [
        `SESSDATA=${encodeCookieValue(auth.sessdata)}`,
        auth.biliJct ? `bili_jct=${auth.biliJct}` : '',
        auth.dedeUserid ? `DedeUserID=${auth.dedeUserid}` : '',
        auth.ckMd5 ? `DedeUserID__ckMd5=${auth.ckMd5}` : '',
    ]
        .filter(Boolean)
        .join('; ');
}

export function clearBiliAuth() {
    setSetting(BILI_AUTH_KEY, '');
}

type QrGenerateData = { url?: string; qrcode_key?: string };

export async function generateBiliQr(): Promise<{ url: string; key: string }> {
    const res = await fetch('https://passport.bilibili.com/x/passport-login/web/qrcode/generate', {
        headers: HEADERS,
    });
    if (!res.ok) throw new Error(`生成二维码失败（${res.status}）`);
    const json = (await res.json()) as { code: number; message?: string; data?: QrGenerateData };
    if (json.code !== 0 || !json.data?.url || !json.data?.qrcode_key) {
        throw new Error(json.message || '生成二维码失败');
    }
    return { url: json.data.url, key: json.data.qrcode_key };
}

export type QrPollResult =
    | { status: 'waiting' | 'scanned' | 'expired'; message: string }
    | { status: 'success'; auth: BiliAuth };

function queryValue(url: string, key: string): string {
    const m = url.match(new RegExp(`[?&]${key}=([^&#]+)`));
    if (!m?.[1]) return '';
    try {
        return decodeURIComponent(m[1]);
    } catch {
        return m[1];
    }
}

function safeDecode(value: string): string {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

type BiliCreds = {
    sessdata?: string;
    biliJct?: string;
    dedeUserid?: string;
    ckMd5?: string;
};

/** 从 Set-Cookie / Cookie 头里收集 B 站登录票据；SESSDATA 可能含 %2C，不能按裸逗号切分 */
function collectCookieHeader(header: string, creds: BiliCreds) {
    if (!header) return;
    const re = /(?:^|[;,])\s*(SESSDATA|bili_jct|DedeUserID|DedeUserID__ckMd5|refresh_token)=([^;,\s]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(header))) {
        const name = (m[1] ?? '').toLowerCase();
        const raw = m[2] ?? '';
        if (!raw) continue;
        if (name === 'sessdata') creds.sessdata = safeDecode(raw);
        else if (name === 'bili_jct') creds.biliJct = safeDecode(raw);
        else if (name === 'dedeuserid') creds.dedeUserid = safeDecode(raw);
        else if (name === 'dedeuserid__ckmd5') creds.ckMd5 = safeDecode(raw);
    }
}

function collectUrlParams(url: string, creds: BiliCreds) {
    if (!url) return;
    if (!creds.sessdata) creds.sessdata = queryValue(url, 'SESSDATA') || undefined;
    if (!creds.biliJct) creds.biliJct = queryValue(url, 'bili_jct') || undefined;
    if (!creds.dedeUserid) creds.dedeUserid = queryValue(url, 'DedeUserID') || undefined;
    if (!creds.ckMd5) creds.ckMd5 = queryValue(url, 'DedeUserID__ckMd5') || undefined;
}

function readSetCookie(headers: Headers): string {
    const anyHeaders = headers as unknown as { getSetCookie?: () => string[] };
    try {
        if (typeof anyHeaders.getSetCookie === 'function') {
            const list = anyHeaders.getSetCookie();
            if (Array.isArray(list) && list.length > 0) return list.join('; ');
        }
    } catch {
        // 某些 RN 版本不提供 getSetCookie，退回 get('set-cookie')
    }
    return headers.get('set-cookie') || '';
}

function resolveUrl(base: string, location: string): string {
    try {
        return new URL(location, base).toString();
    } catch {
        return location.startsWith('http') ? location : base;
    }
}

/** 新扫码流程 poll 返回的是一次性跨域票据，只允许在 B 站官方登录域内跟跳收集 Cookie */
const TICKET_HOSTS = new Set([
    'passport.bilibili.com',
    'passport.biligame.com',
    'account.bilibili.com',
    'www.bilibili.com',
    'm.bilibili.com',
]);

function isTicketHost(url: string): boolean {
    try {
        const u = new URL(url);
        return u.protocol === 'https:' && TICKET_HOSTS.has(u.hostname);
    } catch {
        return false;
    }
}

function credsToCookieHeader(creds: BiliCreds): string {
    return [
        creds.sessdata ? `SESSDATA=${encodeCookieValue(creds.sessdata)}` : '',
        creds.biliJct ? `bili_jct=${creds.biliJct}` : '',
        creds.dedeUserid ? `DedeUserID=${creds.dedeUserid}` : '',
        creds.ckMd5 ? `DedeUserID__ckMd5=${creds.ckMd5}` : '',
    ]
        .filter(Boolean)
        .join('; ');
}

async function fetchNavInfo(auth: BiliAuth): Promise<Partial<BiliAuth>> {
    try {
        const res = await fetch('https://api.bilibili.com/x/web-interface/nav', {
            headers: { ...HEADERS, Cookie: biliCookie(auth) },
        });
        if (!res.ok) return {};
        const json = (await res.json()) as {
            code?: number;
            data?: { isLogin?: boolean; uname?: string; mid?: number | string; face?: string };
        };
        if (json.code === 0 && json.data?.isLogin) {
            return {
                isLogin: true,
                uname: json.data.uname || '',
                mid: String(json.data.mid ?? auth.mid ?? ''),
                face: json.data.face || '',
            };
        }
    } catch {
        // 用户信息拿不到时依然可以用 Cookie 播放
    }
    return { isLogin: true };
}

export async function pollBiliQr(key: string): Promise<QrPollResult> {
    const res = await fetch(
        `https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key=${encodeURIComponent(key)}&source=main-fe-header`,
        { headers: HEADERS },
    );
    if (!res.ok) throw new Error(`查询扫码状态失败（${res.status}）`);
    const pollSetCookie = readSetCookie(res.headers);
    const json = (await res.json()) as {
        code: number;
        message?: string;
        data?: { url?: string; refresh_token?: string; code?: number; message?: string };
    };
    if (json.code !== 0 || !json.data) {
        return { status: 'waiting', message: json.message || '等待扫码' };
    }
    const code = json.data.code ?? -1;
    if (code === 86101) return { status: 'waiting', message: '二维码有效 · 等待扫码' };
    if (code === 86090) return { status: 'scanned', message: '已扫码 · 请在手机上确认登录' };
    if (code === 86038) return { status: 'expired', message: '二维码已失效，请刷新' };
    if (code !== 0) return { status: 'waiting', message: json.data.message || '等待扫码' };
    const url = json.data.url || '';
    const creds: BiliCreds = {};
    // 1) 老流程：poll 的 data.url 里直接带 SESSDATA 等查询参数
    collectUrlParams(url, creds);
    // 2) 新流程：登录 Cookie 可能直接写在 poll 响应的 Set-Cookie 里
    collectCookieHeader(pollSetCookie, creds);
    // 3) 新流程：data.url 是只能兑换一次的 crossDomain 票据，手动跟 302 从 Set-Cookie 收齐授权
    if (!creds.sessdata && isTicketHost(url)) {
        let next = url;
        const visited = new Set<string>();
        for (let hop = 0; hop < 6 && next && !creds.sessdata && !visited.has(next); hop++) {
            if (!isTicketHost(next)) break;
            visited.add(next);
            const cookieHeader = credsToCookieHeader(creds);
            const resp = await fetch(next, {
                method: 'GET',
                redirect: 'manual',
                headers: {
                    ...HEADERS,
                    Referer: 'https://passport.bilibili.com/',
                    ...(cookieHeader ? { Cookie: cookieHeader } : {}),
                },
            });
            collectCookieHeader(readSetCookie(resp.headers), creds);
            if (creds.sessdata) break;
            const location = resp.headers.get('location');
            if (!location || resp.status < 300 || resp.status >= 400) break;
            next = resolveUrl(next, location);
        }
    }
    const sessdata = creds.sessdata || '';
    if (!sessdata) throw new Error('登录成功但没有拿到授权信息，请刷新二维码重试');
    const biliJct = creds.biliJct || '';
    const dedeUserid = creds.dedeUserid || '';
    const base: BiliAuth = {
        isLogin: true,
        uname: '',
        mid: dedeUserid,
        sessdata,
        biliJct,
        dedeUserid,
        ckMd5: creds.ckMd5,
        refreshToken: json.data.refresh_token,
        savedAt: Date.now(),
    };
    const info = await fetchNavInfo(base);
    const auth: BiliAuth = { ...base, ...info };
    setSetting(BILI_AUTH_KEY, JSON.stringify(auth));
    return { status: 'success', auth };
}

export function biliQrImageUrl(data: string, size = 240): string {
    return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=0&data=${encodeURIComponent(data)}`;
}