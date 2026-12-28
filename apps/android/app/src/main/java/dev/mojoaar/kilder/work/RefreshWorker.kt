package dev.mojoaar.kilder.work

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import dev.mojoaar.kilder.KilderApplication
import dev.mojoaar.kilder.data.KilderRepository
import dev.mojoaar.kilder.data.network.safeImageUrl
import dev.mojoaar.kilder.ui.WidgetUpdater
import dev.mojoaar.kilder.widget.WIDGET_ITEM_LIMIT
import dev.mojoaar.kilder.widget.widgetImageFile
import dev.mojoaar.kilder.widget.widgetImageName
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.first
import java.io.File
import java.io.IOException

class RefreshWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result {
        val app = applicationContext as? KilderApplication ?: return Result.success()
        val graph = app.graph
        return try {
            val settings = graph.settingsRepository.settings.first()
            val origin = settings.instanceUrl
            val token = graph.secretStore.get()
            if (origin == null || token == null) return Result.success()
            val repository = KilderRepository(graph.api(origin), graph.cacheStore)
            val items = repository.refreshWidget(WIDGET_ITEM_LIMIT)
            val widgetImagesDir = File(applicationContext.filesDir, "widget-images")
            if (settings.widgetImages) {
                val keep = mutableSetOf<String>()
                for (item in items) {
                    val url = item.imageUrl?.let { safeImageUrl(origin, it) } ?: continue
                    val target = widgetImageFile(applicationContext, item.id)
                    keep += widgetImageName(item.id)
                    if (!target.isFile || target.length() == 0L) {
                        graph.imageStore.prefetchToFile(url, target)
                    }
                }
                widgetImagesDir.listFiles()?.forEach { file ->
                    if (file.isFile && file.name !in keep) file.delete()
                }
            } else {
                widgetImagesDir.listFiles()?.forEach { it.deleteRecursively() }
            }
            WidgetUpdater.updateAllNow(applicationContext)
            Result.success()
        } catch (error: CancellationException) {
            throw error
        } catch (error: IOException) {
            Log.w(TAG, "Widget refresh failed", error)
            Result.retry()
        } catch (error: Exception) {
            Log.w(TAG, "Widget refresh failed", error)
            Result.failure()
        }
    }

    private companion object {
        const val TAG = "KilderRefreshWorker"
    }
}
