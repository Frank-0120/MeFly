package `fun`.upup.musicfree.esenlei

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

class EsenLeiSharePackage : BaseReactPackage() {
    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
        if (name == EsenLeiShareModule.NAME) EsenLeiShareModule(reactContext) else null

    override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
        mapOf(
            EsenLeiShareModule.NAME to ReactModuleInfo(
                EsenLeiShareModule.NAME,
                EsenLeiShareModule.NAME,
                false,
                false,
                false,
                false,
            ),
        )
    }
}