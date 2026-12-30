import { Vibration } from 'react-native';

/** 轻触反馈：Android 需要 VIBRATE 权限，已在 AndroidManifest 声明 */
export function haptic(ms = 8) {
    try {
        Vibration.vibrate(ms);
    } catch {
        // 设备没有震动马达或权限被系统限制时忽略
    }
}

export const tapHaptic = () => haptic(6);
export const longPressHaptic = () => haptic(14);