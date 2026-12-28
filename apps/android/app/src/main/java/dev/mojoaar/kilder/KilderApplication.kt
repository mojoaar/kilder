package dev.mojoaar.kilder

import android.app.Application
import dev.mojoaar.kilder.work.RefreshScheduler
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class KilderApplication : Application() {
    lateinit var graph: AppGraph
        private set

    override fun onCreate() {
        super.onCreate()
        graph = AppGraph(this)
        RefreshScheduler.schedule(this)
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                val settings = graph.settingsRepository.settings.first()
                applyAppIcon(applicationContext, settings.appIconColor)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                // Keep launching even if settings cannot be read; defaults stay active.
            }
        }
    }
}
