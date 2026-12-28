package dev.mojoaar.kilder.data

import java.io.File

/** Removes all cached account data and image files for the signed-out user. */
fun clearLocalUserData(cacheStore: CacheStore, filesDir: File) {
    cacheStore.clear()
    listOf("widget-images", "images").forEach { name ->
        File(filesDir, name).listFiles()?.forEach { it.deleteRecursively() }
    }
}
