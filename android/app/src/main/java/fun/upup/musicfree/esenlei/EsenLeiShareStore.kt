package `fun`.upup.musicfree.esenlei

import android.content.Intent
import android.net.Uri
import android.os.Build

/**
 * 缓存从系统相册「分享」到 EsenLei 的媒体 Uri。
 * MainActivity 冷启动 / onNewIntent 时写入；JS 侧通过 EsenLeiShare.consumeSharedMedia 取走并复制。
 */
object EsenLeiShareStore {
    private val pending = mutableListOf<Uri>()

    fun capture(intent: Intent?) {
        if (intent == null) return
        val action = intent.action
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return
        val type = intent.type ?: return
        if (!type.startsWith("image/") && !type.startsWith("video/")) return

        val uris = mutableListOf<Uri>()
        if (action == Intent.ACTION_SEND) {
            @Suppress("DEPRECATION")
            val single = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
            if (single != null) uris.add(single)
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
        }
        // 部分相册把 Uri 放在 ClipData 里
        if (uris.isEmpty()) {
            intent.clipData?.let { clip ->
                for (i in 0 until clip.itemCount) {
                    clip.getItemAt(i)?.uri?.let { uris.add(it) }
                }
            }
        }
        for (uri in uris) {
            if (!pending.contains(uri)) pending.add(uri)
        }
    }

    @Synchronized
    fun drain(): List<Uri> {
        val out = pending.toList()
        pending.clear()
        return out
    }
}