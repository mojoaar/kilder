package dev.mojoaar.kilder.data

import dev.mojoaar.kilder.widget.widgetImageTarget
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okio.Buffer
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.concurrent.TimeUnit

class ImageStoreWidgetTest {
    @get:Rule
    val temp = TemporaryFolder()

    @Test
    fun widgetImageTargetNeverEscapesBaseDirectory() {
        val base = File(temp.root, "widget-images")
        val hostileIds = listOf(
            "../evil",
            "../../etc/passwd",
            "a/b",
            "/absolute/path",
            "..",
            ".",
            "",
            "sub/../../escape"
        )
        val basePath = base.canonicalPath
        for (id in hostileIds) {
            val target = widgetImageTarget(base, id)
            assertEquals(basePath, target.parentFile?.canonicalPath)
            assertTrue(
                "target $target must stay under $basePath",
                target.canonicalPath.startsWith(basePath + File.separator)
            )
            assertTrue(target.name.endsWith(".png"))
            assertFalse(target.name.contains('/'))
        }
    }

    @Test
    fun prefetchIntoWidgetTargetWritesInsideBaseDirectory() = runBlocking {
        val bytes = byteArrayOf(9, 8, 7, 6)
        val server = MockWebServer()
        server.start()
        try {
            server.enqueue(MockResponse().setResponseCode(200).setBody(Buffer().write(bytes)))
            val base = File(temp.root, "widget-images")
            val store = ImageStore(
                temp.newFolder("images"),
                OkHttpClient.Builder()
                    .retryOnConnectionFailure(false)
                    .connectTimeout(2, TimeUnit.SECONDS)
                    .callTimeout(5, TimeUnit.SECONDS)
                    .build()
            )
            val target = widgetImageTarget(base, "../../escape")

            val ok = store.prefetchToFile(server.url("/img.png").toString(), target)

            assertTrue(ok)
            assertTrue(target.exists())
            assertArrayEquals(bytes, target.readBytes())
            assertEquals(base.canonicalPath, target.parentFile?.canonicalPath)
        } finally {
            server.shutdown()
        }
    }
}
