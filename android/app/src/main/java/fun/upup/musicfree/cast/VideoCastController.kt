package `fun`.upup.musicfree.cast

import android.content.Context
import `fun`.upup.musicfree.cast.dlna.SsdpDiscovery
import `fun`.upup.musicfree.cast.dlna.UpnpDevice
import `fun`.upup.musicfree.cast.dlna.UpnpSoap
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * 追剧投屏（DLNA AVTransport）：只把剧集的 http(s) 直链交给电视自行拉流，不经手机转码。
 * 与音频投放 [CastController] 分开管理：共用 SSDP 搜索与设备描述解析，但状态、设备表互不影响。
 */
internal object VideoCastController {
    data class State(
        val phase: String,
        val udn: String,
        val name: String,
        val title: String,
        val url: String,
        val message: String,
    )

    interface Listener {
        fun onDevices(devices: List<UpnpDevice>, searching: Boolean)
        fun onState(state: State)
    }

    private const val SCAN_INTERVAL_MS = 3_500L
    private const val SSDP_WINDOW_MS = 2_200

    private val IDLE = State("idle", "", "", "", "", "")
    private val lock = Any()
    private val scanLock = Any()
    private val scanner = Executors.newSingleThreadScheduledExecutor { Thread(it, "MeFlyVideoCastScan").apply { isDaemon = true } }
    private val io = Executors.newSingleThreadExecutor { Thread(it, "MeFlyVideoCastIo").apply { isDaemon = true } }

    @Volatile private var appContext: Context? = null
    @Volatile private var listener: Listener? = null

    private val devices = LinkedHashMap<String, UpnpDevice>()
    private val described = HashMap<String, String?>()
    private var scanTask: ScheduledFuture<*>? = null
    private var wantScan = false

    @Volatile private var searching = false
    @Volatile private var generation = 0L
    @Volatile private var state = IDLE

    fun init(context: Context) {
        if (appContext != null) return
        appContext = context.applicationContext
        UpnpSoap.connector = CastNetwork::open
    }

    fun setListener(l: Listener) {
        listener = l
    }

    fun clearListener(l: Listener) {
        if (listener === l) listener = null
    }

    fun state(): State = state

    fun startDiscovery() = synchronized(scanLock) {
        wantScan = true
        if (scanTask != null) return@synchronized
        searching = true
        emitDevices()
        scanTask = scanner.scheduleWithFixedDelay({
            runCatching { scanRound() }.onFailure { diag("scan failed: $it") }
            if (searching) {
                searching = false
                emitDevices()
            }
        }, 0, SCAN_INTERVAL_MS, TimeUnit.MILLISECONDS)
    }

    fun stopDiscovery() = synchronized(scanLock) {
        wantScan = false
        scanTask?.cancel(false)
        scanTask = null
        searching = false
    }

    private fun scanRound() {
        val ctx = appContext ?: return
        if (!CastNetwork.available) {
            if (state.phase == "casting" || state.phase == "connecting") stopCast()
            return
        }
        val network = CastNetwork.network() ?: return
        val locations = LinkedHashSet<String>()
        SsdpDiscovery.search(ctx, SSDP_WINDOW_MS, network, CastNetwork.interfaceName(network)) { locations.add(it) }
        val seen = HashSet<String>()
        var changed = false
        for (location in locations) {
            val cached = synchronized(devices) { described[location] to described.containsKey(location) }
            if (cached.second) {
                cached.first?.let(seen::add)
                continue
            }
            val body = try {
                UpnpSoap.get(location, 3000).text()
            } catch (e: Exception) {
                diag("desc $location failed: $e")
                continue
            }
            val dev = runCatching { UpnpDevice.parse(location, body) }.getOrNull() ?: continue
            val udn = dev.udn.takeIf { dev.avTransport != null }
            synchronized(devices) { described[location] = udn }
            if (udn == null) continue
            seen.add(udn)
            synchronized(devices) { devices[udn] = dev }
            changed = true
        }
        val castingUdn = state.udn
        val removed = synchronized(devices) {
            val gone = devices.keys.filter { it !in seen && it != castingUdn }
            gone.forEach { udn ->
                devices.remove(udn)
                described.values.removeAll { it == udn }
            }
            gone.isNotEmpty()
        }
        if (changed || removed) emitDevices()
    }

    private fun emitDevices() {
        val list = synchronized(devices) { devices.values.toList() }
        listener?.onDevices(list, searching)
    }

    private fun updateState(next: State) {
        synchronized(lock) {
            if (state == next) return
            state = next
            listener?.onState(next)
        }
    }

    /**
     * 投屏到指定设备：SetAVTransportURI（videoItem DIDL）+ Play
     * [onResolve] / [onReject] 只会调一个、且只调一次
     */
    fun cast(udn: String, url: String, title: String, durationSec: Int, onResolve: () -> Unit, onReject: (String, String) -> Unit) {
        val ctx = appContext
        val network = CastNetwork.network()
        val device = synchronized(devices) { devices[udn] }
        when {
            ctx == null -> {
                onReject("NOT_READY", "投屏尚未初始化")
                return
            }
            !CastNetwork.available || network == null -> {
                onReject("LAN_LOST", "请先连接 Wi-Fi，并确认电视和手机在同一局域网")
                return
            }
            device?.avTransport == null -> {
                onReject("UNREACHABLE", "没有找到这台电视，请重新搜索")
                return
            }
        }
        val gen = ++generation
        updateState(State("connecting", device!!.udn, effectiveName(device), title, url, ""))
        io.execute {
            try {
                val av = device.avTransport
                // 先停掉电视上可能在播的内容；部分电视对空闲状态 Stop 会报错，忽略
                runCatching { UpnpSoap.call(av, UpnpDevice.AV_TRANSPORT, "Stop", listOf("InstanceID" to "0")) }
                if (gen != generation) return@execute
                val mime = mimeOf(url)
                val protocolInfo = "http-get:*:$mime:*"
                val didl = UpnpSoap.didlVideo(title, url, protocolInfo, durationSec)
                UpnpSoap.call(
                    av,
                    UpnpDevice.AV_TRANSPORT,
                    "SetAVTransportURI",
                    listOf("InstanceID" to "0", "CurrentURI" to url, "CurrentURIMetaData" to didl),
                )
                if (gen != generation) {
                    runCatching { UpnpSoap.call(av, UpnpDevice.AV_TRANSPORT, "Stop", listOf("InstanceID" to "0")) }
                    return@execute
                }
                UpnpSoap.call(av, UpnpDevice.AV_TRANSPORT, "Play", listOf("InstanceID" to "0", "Speed" to "1"))
                if (gen != generation) {
                    runCatching { UpnpSoap.call(av, UpnpDevice.AV_TRANSPORT, "Stop", listOf("InstanceID" to "0")) }
                    return@execute
                }
                updateState(State("casting", device.udn, effectiveName(device), title, url, ""))
                onResolve()
            } catch (e: Exception) {
                if (gen != generation) return@execute
                val msg = e.message ?: "电视没有接受这次投屏"
                diag("cast failed: $msg")
                updateState(IDLE)
                onReject("UNREACHABLE", "电视投屏失败：$msg")
            }
        }
    }

    fun stopCast() {
        generation += 1
        val cur = state
        updateState(IDLE)
        if (cur.phase != "casting" && cur.phase != "connecting") return
        val device = synchronized(devices) { devices[cur.udn] } ?: return
        val av = device.avTransport ?: return
        io.execute {
            runCatching { UpnpSoap.call(av, UpnpDevice.AV_TRANSPORT, "Stop", listOf("InstanceID" to "0")) }
        }
    }

    private fun effectiveName(d: UpnpDevice): String = d.name.ifBlank { d.model.ifBlank { "电视" } }

    private fun mimeOf(url: String): String {
        val path = url.substringBefore('?').lowercase()
        return when {
            path.endsWith(".m3u8") -> "application/vnd.apple.mpegurl"
            path.endsWith(".mp4") || path.endsWith(".m4v") -> "video/mp4"
            path.endsWith(".webm") -> "video/webm"
            path.endsWith(".flv") -> "video/x-flv"
            path.endsWith(".ts") -> "video/mp2t"
            else -> "video/mp4"
        }
    }

    private fun diag(msg: String) {
        CastController.diag.log("video $msg")
    }
}
