package dev.mojoaar.kilder.ui

import android.content.Context
import android.util.Log
import androidx.glance.appwidget.updateAll
import dev.mojoaar.kilder.widget.KilderWidget
import dev.mojoaar.kilder.widget.loadWidgetSnapshot
import dev.mojoaar.kilder.widget.writeWidgetSnapshot
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

object WidgetUpdater {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun updateAll(context: Context) {
        val appContext = context.applicationContext
        scope.launch {
            try {
                updateAllNow(appContext)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                Log.w(TAG, "Could not update widget", error)
            }
        }
    }

    suspend fun updateAllNow(context: Context) {
        val appContext = context.applicationContext
        writeWidgetSnapshot(appContext, loadWidgetSnapshot(appContext))
        KilderWidget().updateAll(appContext)
    }

    private const val TAG = "KilderWidgetUpdater"
}
