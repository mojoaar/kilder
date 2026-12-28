package dev.mojoaar.kilder.data

import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.concurrent.TimeUnit

class ImageStoreTest {
    @get:Rule
    val temp = TemporaryFolder()

    private lateinit var server: MockWebServer
    private lateinit var store: ImageStore
    private lateinit var cacheDir: File

    private fun client() = OkHttpClient.Builder()
        .retryOnConnectionFailure(false)
        .connectTimeout(2, TimeUnit.SECONDS)
        .readTimeout(2, TimeUnit.SECONDS)
        .callTimeout(5, TimeUnit.SECONDS)
        .build()

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        cacheDir = temp.newFolder("images")
        store = ImageStore(cacheDir, client())
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun cacheKeyIsStableHexAndSafeForFilenames() {
        val url = "https://example.com/images/photo.jpg?size=large&a=1"
        val key = imageCacheKey(url)
        assertEquals(key, imageCacheKey(url))
        assertTrue("key should be hex: $key", key.matches(Regex("^[0-9a-f]{64}$")))
        assertNotEquals(key, imageCacheKey("https://example.com/images/other.jpg"))
        assertFalse(key.contains("/"))
        assertFalse(key.contains(".."))
    }

    @Test
    fun fetchableUrlsOnlyAcceptHttpAndHttps() {
        assertTrue(isFetchableImageUrl("https://example.com/a.png"))
        assertTrue(isFetchableImageUrl("http://example.com/a.png"))
        assertFalse(isFetchableImageUrl("file:///etc/passwd"))
        assertFalse(isFetchableImageUrl("content://images/1"))
        assertFalse(isFetchableImageUrl("data:image/png;base64,AAAA"))
        assertFalse(isFetchableImageUrl("javascript:alert(1)"))
        assertFalse(isFetchableImageUrl("ftp://example.com/a.png"))
        assertFalse(isFetchableImageUrl(""))
        assertFalse(isFetchableImageUrl("   "))
    }

    @Test
    fun downsampleSizeKeepsLargestDimensionWithinTarget() {
        assertEquals(1, downsampleSize(100, 80, 100))
        assertEquals(4, downsampleSize(1000, 500, 250))
        assertEquals(4, downsampleSize(4000, 3000, 1000))
        assertEquals(1, downsampleSize(0, 0, 100))
    }

    @Test
    fun downsampleSizeHandlesNonDivisibleTargets() {
        assertEquals(4, downsampleSize(1000, 500, 300))
        assertEquals(4, downsampleSize(4000, 3000, 1500))
        assertEquals(128, downsampleSize(10001, 100, 100))
        val cases = listOf(
            Triple(4000, 3000, 1500),
            Triple(1000, 500, 300),
            Triple(10001, 100, 100),
            Triple(999, 333, 222)
        )
        for ((width, height, target) in cases) {
            val sample = downsampleSize(width, height, target)
            assertTrue(
                "largest dimension must stay <= target for ${width}x$height target $target (sample $sample)",
                maxOf(width, height) / sample <= target
            )
        }
    }

    @Test
    fun unreadableDiskCacheFailsGracefullyWithoutThrowing() {
        val cacheFile = File(cacheDir, "not-a-file")
        cacheFile.mkdirs()
        assertTrue(cacheFile.exists())

        val bytes = readCacheFile(cacheFile)

        assertNull(bytes)
        assertFalse(cacheFile.exists())
    }

    @Test
    fun loadRejectsNonHttpUrlWithoutNetwork() = runBlocking {
        assertNull(store.load("file:///etc/passwd", 64))
        assertNull(store.load("data:image/png;base64,AAAA", 64))
        assertEquals(0, server.requestCount)
    }

    @Test
    fun prefetchRejectsNonHttpUrlWithoutNetwork() = runBlocking {
        val target = File(temp.root, "out.bin")
        assertFalse(store.prefetchToFile("file:///tmp/private", target))
        assertFalse(store.prefetchToFile("javascript:alert(1)", target))
        assertEquals(0, server.requestCount)
        assertFalse(target.exists())
    }

    @Test
    fun prefetchWritesBytesForSuccessfulResponse() = runBlocking {
        val bytes = byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8)
        server.enqueue(MockResponse().setResponseCode(200).setBody(Buffer().write(bytes)))
        val target = File(temp.root, "widget.png")

        val ok = store.prefetchToFile(server.url("/image.png").toString(), target)

        assertTrue(ok)
        assertTrue(target.exists())
        assertArrayEquals(bytes, target.readBytes())
    }

    @Test
    fun prefetchReturnsFalseFor404AndDoesNotWriteFile() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(404).setBody("missing"))
        val target = File(temp.root, "widget.png")

        val ok = store.prefetchToFile(server.url("/image.png").toString(), target)

        assertFalse(ok)
        assertFalse(target.exists())
    }

    @Test
    fun prefetchReturnsFalseOnIOException() = runBlocking {
        val url = server.url("/image.png").toString()
        server.shutdown()
        val target = File(temp.root, "widget.png")

        val ok = store.prefetchToFile(url, target)

        assertFalse(ok)
        assertFalse(target.exists())
    }

    @Test
    fun memoryKeyDistinguishesTargetSizes() {
        val urlKey = imageCacheKey("https://example.com/photo.jpg")
        assertNotEquals(imageMemoryKey(urlKey, 200), imageMemoryKey(urlKey, 1080))
        assertEquals(imageMemoryKey(urlKey, 0), imageMemoryKey(urlKey, 1))
    }

    @Test
    fun readBoundedBytesRejectsOversizedStreams() {
        val withinLimit = ByteArray(1024) { 7 }
        assertArrayEquals(withinLimit, readBoundedBytes(withinLimit.inputStream(), 1024))
        assertNull(readBoundedBytes(withinLimit.inputStream(), 1023))
    }

    @Test
    fun prefetchRejectsResponseExceedingMaxBytes() = runBlocking {
        val tooLarge = ByteArray(8 * 1024 * 1024 + 1)
        server.enqueue(MockResponse().setResponseCode(200).setBody(Buffer().write(tooLarge)))
        val target = File(temp.root, "huge.png")

        val ok = store.prefetchToFile(server.url("/huge.png").toString(), target)

        assertFalse(ok)
        assertFalse(target.exists())
    }
}
