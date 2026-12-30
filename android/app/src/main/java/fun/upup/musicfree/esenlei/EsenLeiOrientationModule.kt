package `fun`.upup.musicfree.esenlei

import android.content.pm.ActivityInfo
import android.provider.Settings
import android.view.WindowManager
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** 仅用于追剧播放器：进入全屏横屏 / 退出恢复竖屏，以及隐藏系统栏的沉浸式播放 */
class EsenLeiOrientationModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = NAME

    @ReactMethod
    fun setOrientation(mode: String) {
        val activity = reactApplicationContext.currentActivity ?: return
        activity.runOnUiThread {
            activity.requestedOrientation = when (mode) {
                "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
                "portrait" -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
                else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
            }
        }
    }

    @ReactMethod
    fun setImmersive(enabled: Boolean) {
        val activity = reactApplicationContext.currentActivity ?: return
        activity.runOnUiThread {
            val window = activity.window
            val controller = WindowCompat.getInsetsController(window, window.decorView)
            if (enabled) {
                controller.systemBarsBehavior =
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                controller.hide(WindowInsetsCompat.Type.systemBars())
                window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                controller.show(WindowInsetsCompat.Type.systemBars())
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }

    /** 全屏播放器亮度调节：0..1 设置当前窗口亮度，小于 0 恢复系统亮度 */
    @ReactMethod
    fun setBrightness(value: Double) {
        val activity = reactApplicationContext.currentActivity ?: return
        activity.runOnUiThread {
            val attrs = activity.window.attributes
            attrs.screenBrightness = if (value < 0) {
                WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
            } else {
                value.coerceIn(0.01, 1.0).toFloat()
            }
            activity.window.attributes = attrs
        }
    }

    @ReactMethod
    fun getBrightness(promise: Promise) {
        val activity = reactApplicationContext.currentActivity
        if (activity == null) {
            promise.resolve(1.0)
            return
        }
        val current = activity.window.attributes.screenBrightness
        if (current >= 0f) {
            promise.resolve(current.toDouble())
            return
        }
        val system = try {
            Settings.System.getInt(activity.contentResolver, Settings.System.SCREEN_BRIGHTNESS, 255) / 255f
        } catch (_: Throwable) {
            1f
        }
        promise.resolve(system.coerceIn(0.01f, 1f).toDouble())
    }

    companion object {
        const val NAME = "EsenLeiOrientation"
    }
}