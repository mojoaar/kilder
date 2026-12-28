package dev.mojoaar.kilder

import android.content.Context
import dev.mojoaar.kilder.data.CacheStore
import dev.mojoaar.kilder.data.ImageStore
import dev.mojoaar.kilder.data.SecretStore
import dev.mojoaar.kilder.data.SettingsRepository
import dev.mojoaar.kilder.data.network.InstanceProbe
import dev.mojoaar.kilder.data.network.KilderApi
import java.io.File

class AppGraph(context: Context) {
    private val appContext = context.applicationContext

    val settingsRepository = SettingsRepository(appContext)
    val secretStore = SecretStore(appContext)
    val cacheStore = CacheStore(File(appContext.filesDir, "cache"))
    val imageStore = ImageStore(appContext, KilderApi.defaultClient())
    val probe = InstanceProbe()

    fun api(origin: String): KilderApi = KilderApi(origin, secretStore)
}
