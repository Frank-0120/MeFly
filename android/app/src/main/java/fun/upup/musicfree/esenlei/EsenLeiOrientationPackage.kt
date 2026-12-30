package `fun`.upup.musicfree.esenlei

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider

class EsenLeiOrientationPackage : BaseReactPackage() {
    override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
        if (name == EsenLeiOrientationModule.NAME) EsenLeiOrientationModule(reactContext) else null

    override fun getReactModuleInfoProvider(): ReactModuleInfoProvider = ReactModuleInfoProvider {
        mapOf(
            EsenLeiOrientationModule.NAME to ReactModuleInfo(
                EsenLeiOrientationModule.NAME,
                EsenLeiOrientationModule.NAME,
                false,
                false,
                false,
                false,
            ),
        )
    }
}