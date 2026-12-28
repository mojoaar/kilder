package dev.mojoaar.kilder.ui

import android.content.Context
import android.util.Log
import androidx.glance.appwidget.updateAll
import dev.mojoaar.kilder.widget.KilderWidget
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
        KilderWidget().updateAll(context.applicationContext)
    }

    private const val TAG = "KilderWidgetUpdater"
}
