import { DeviceEventEmitter } from 'react-native';

import { getJsonSetting, setSetting } from './db';

/** 首页可显隐组件（后续新增组件直接往这里加字段并在「组件管理」列表补一行） */
export type HomeComponents = {
    recentNote: boolean;
    recentWatching: boolean;
};

export const HOME_COMPONENTS_KEY = 'home_components_v1';
export const HOME_COMPONENTS_EVENT = 'EsenLeiHomeComponentsChanged';

export const DEFAULT_HOME_COMPONENTS: HomeComponents = {
    recentNote: true,
    recentWatching: true,
};

export function loadHomeComponents(): HomeComponents {
    const saved = getJsonSetting<Partial<HomeComponents>>(HOME_COMPONENTS_KEY, DEFAULT_HOME_COMPONENTS);
    return {
        recentNote: typeof saved?.recentNote === 'boolean' ? saved.recentNote : true,
        recentWatching: typeof saved?.recentWatching === 'boolean' ? saved.recentWatching : true,
    };
}

export function saveHomeComponents(next: HomeComponents) {
    setSetting(HOME_COMPONENTS_KEY, JSON.stringify(next));
    DeviceEventEmitter.emit(HOME_COMPONENTS_EVENT);
}

export function setHomeComponentVisible(key: keyof HomeComponents, visible: boolean): HomeComponents {
    const next: HomeComponents = { ...loadHomeComponents(), [key]: visible };
    saveHomeComponents(next);
    return next;
}