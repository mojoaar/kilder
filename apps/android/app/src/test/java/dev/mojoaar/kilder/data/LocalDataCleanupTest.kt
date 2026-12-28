package dev.mojoaar.kilder.data

import dev.mojoaar.kilder.data.network.MeDto
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class LocalDataCleanupTest {
    @get:Rule
    val temp = TemporaryFolder()

    @Test
    fun clearsCacheWidgetImagesAndImageCacheButKeepsOtherFiles() {
        val filesDir = temp.newFolder("files")
        val store = CacheStore(File(filesDir, "cache"))
        store.writeFeed(emptyList())
        store.writeSubscriptions(emptyList())
        store.writeWidgetItems(emptyList())
        store.writeAccount(MeDto("user-1", "User", "a@example.test", "user", "en"))

        val widgetImages = File(filesDir, "widget-images").apply { mkdirs() }
        File(widgetImages, "widget.png").writeBytes(byteArrayOf(1, 2, 3))
        val images = File(filesDir, "images").apply { mkdirs() }
        File(images, "image").writeBytes(byteArrayOf(4, 5, 6))
        val unrelated = File(filesDir, "keep.txt").apply { writeText("keep") }

        clearLocalUserData(store, filesDir)

        assertNull(store.readFeed())
        assertNull(store.readSubscriptions())
        assertNull(store.readWidgetItems())
        assertNull(store.readAccount())
        assertTrue(widgetImages.listFiles().orEmpty().isEmpty())
        assertTrue(images.listFiles().orEmpty().isEmpty())
        assertTrue(unrelated.exists())
    }

    @Test
    fun handlesMissingDirectories() {
        val filesDir = temp.newFolder("empty")
        val store = CacheStore(File(filesDir, "cache"))
        clearLocalUserData(store, filesDir)
        assertNull(store.readFeed())
        assertFalse(File(filesDir, "cache").exists())
    }
}
