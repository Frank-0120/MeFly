package `fun`.upup.musicfree

import android.content.Intent
import android.os.Bundle
import android.view.MotionEvent
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.swmansion.rnscreens.fragment.restoration.RNScreensFragmentFactory
import expo.modules.splashscreen.SplashScreenManager
import `fun`.upup.musicfree.appWidget.WidgetIntents
import `fun`.upup.musicfree.esenlei.EsenLeiShareStore
import kotlin.math.abs

class MainActivity : ReactActivity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()
    SplashScreenManager.registerOnActivity(this)
    super.onCreate(savedInstanceState)
    // 重建（savedInstanceState 非空）时系统重发的是旧 Intent，不算新的入口
    if (savedInstanceState == null) {
      WidgetIntents.markNowPlayingRequested(intent)
      // 从系统相册 / 文件管理器分享图片或视频进来
      EsenLeiShareStore.capture(intent)
    }
  }

  /**
   * singleTask 下外部入口走这里。只有正在播放页入口才 setIntent 并记一笔（React 未就绪时系统那次 url 事件
   * 会被丢掉，由 JS 就绪后一次性消费，重复送达也只跳一次页）；打开文件等其它 Intent 保持原交付路径，
   * 否则启动阶段 getInitialURL 与 url 事件会各处理一次、同一个文件播两遍
   */
  override fun onNewIntent(intent: Intent) {
    EsenLeiShareStore.capture(intent)
    if (WidgetIntents.isNowPlaying(intent)) {
      setIntent(intent)
      WidgetIntents.markNowPlayingRequested(intent)
    }
    super.onNewIntent(intent)
  }

  /**
   * 只旁路观察 Android 触摸事件来识别「向右滑」：不拦截、不消费事件，
   * 这样首页 PagerView 左滑翻页、纵向滚动和工具箱横滑都照常工作；
   * 真正是否在首页、是否打开抽屉由 JS 判断。
   */
  private var rightSwipeStartX = 0f
  private var rightSwipeStartY = 0f
  private var rightSwipeFired = false

  override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
    when (ev.actionMasked) {
      MotionEvent.ACTION_DOWN -> {
        rightSwipeStartX = ev.rawX
        rightSwipeStartY = ev.rawY
        rightSwipeFired = false
      }
      MotionEvent.ACTION_MOVE -> {
        if (!rightSwipeFired) {
          val dx = ev.rawX - rightSwipeStartX
          val dy = ev.rawY - rightSwipeStartY
          val threshold = 64f * resources.displayMetrics.density
          if (dx > threshold && dx > abs(dy) * 1.6f) {
            rightSwipeFired = true
            emitHomeSwipeRight(rightSwipeStartX, rightSwipeStartY)
          }
        }
      }
      MotionEvent.ACTION_UP -> {
        if (!rightSwipeFired) {
          val dx = ev.rawX - rightSwipeStartX
          val dy = ev.rawY - rightSwipeStartY
          val threshold = 48f * resources.displayMetrics.density
          if (dx > threshold && dx > abs(dy) * 1.6f) {
            rightSwipeFired = true
            emitHomeSwipeRight(rightSwipeStartX, rightSwipeStartY)
          }
        }
      }
      MotionEvent.ACTION_CANCEL -> {
        rightSwipeFired = true
      }
    }
    return super.dispatchTouchEvent(ev)
  }

  private fun emitHomeSwipeRight(startX: Float, startY: Float) {
    val context = (application as ReactApplication).reactHost?.currentReactContext ?: return
    val payload = Arguments.createMap().apply {
      putDouble("startX", startX.toDouble())
      putDouble("startY", startY.toDouble())
    }
    context.emitDeviceEvent("EsenLeiSwipeRight", payload)
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "MeFly"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)
}

