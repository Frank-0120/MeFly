package `fun`.upup.musicfree.esenlei

import android.provider.OpenableColumns
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** 系统相册分享给 EsenLei：把收到的图片 / 视频 Uri 交给 JS 复制进相册私有目录 */
class EsenLeiShareModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = NAME

    @ReactMethod
    fun consumeSharedMedia(promise: Promise) {
        try {
            val uris = EsenLeiShareStore.drain()
            val out = Arguments.createArray()
            val resolver = reactContext.contentResolver
            for (uri in uris) {
                val map = Arguments.createMap()
                map.putString("uri", uri.toString())
                var name: String? = null
                var size: Double? = null
                try {
                    resolver.query(
                        uri,
                        arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                        null,
                        null,
                        null,
                    )?.use { cursor ->
                        if (cursor.moveToFirst()) {
                            val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                            if (nameIndex >= 0 && !cursor.isNull(nameIndex)) {
                                name = cursor.getString(nameIndex)
                            }
                            val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                            if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) {
                                size = cursor.getLong(sizeIndex).toDouble()
                            }
                        }
                    }
                } catch (_: Exception) {
                    // 个别 provider 不支持 query，名称 / 大小留给 JS 兜底
                }
                map.putString("name", name ?: uri.lastPathSegment ?: "shared_media")
                val mime = resolver.getType(uri)
                map.putString("mime", mime ?: "")
                if (size != null) map.putDouble("size", size!!)
                out.pushMap(map)
            }
            promise.resolve(out)
        } catch (e: Exception) {
            promise.reject("E_SHARE_CONSUME", e)
        }
    }

    companion object {
        const val NAME = "EsenLeiShare"
    }
}