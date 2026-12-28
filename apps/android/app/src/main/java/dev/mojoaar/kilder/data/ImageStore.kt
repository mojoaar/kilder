package dev.mojoaar.kilder.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.File
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.MessageDigest

fun isFetchableImageUrl(url: String): Boolean {
    val trimmed = url.trim()
    if (trimmed.isEmpty()) return false
    val parsed = trimmed.toHttpUrlOrNull() ?: return false
    return parsed.scheme == "http" || parsed.scheme == "https"
}

/** Stable, filename-safe cache key derived from the URL. */
fun imageCacheKey(url: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(url.toByteArray(Charsets.UTF_8))
    return digest.joinToString("") { "%02x".format(it) }
}

internal fun imageMemoryKey(urlKey: String, targetPx: Int): String =
    "$urlKey:${targetPx.coerceAtLeast(1)}"

private const val MAX_SAMPLE_SIZE = 1 shl 30

/** Smallest power-of-two sample size that keeps the largest dimension <= targetPx. */
fun downsampleSize(width: Int, height: Int, targetPx: Int): Int {
    val maxDim = maxOf(width, height)
    val target = targetPx.coerceAtLeast(1)
    if (maxDim <= 0 || maxDim <= target) return 1
    var sample = 1
    while (maxDim.toLong() > target.toLong() * sample && sample < MAX_SAMPLE_SIZE) sample *= 2
    return sample
}

internal fun readCacheFile(file: File): ByteArray? = try {
    file.readBytes()
} catch (error: IOException) {
    file.delete()
    null
}

class ImageStore(cacheDir: File, private val client: OkHttpClient) {
    constructor(context: Context, client: OkHttpClient) : this(File(context.filesDir, "images"), client)

    private val diskDir = cacheDir
    private val memory = LinkedHashMap<String, Bitmap>(16, 0.75f, true)
    private var memoryBytes = 0L
    private val diskLock = Any()
    private var writesSincePrune = 0

    suspend fun load(url: String, targetPx: Int): Bitmap? = withContext(Dispatchers.IO) {
        if (!isFetchableImageUrl(url)) return@withContext null
        val urlKey = imageCacheKey(url)
        val memKey = imageMemoryKey(urlKey, targetPx)
        memoryGet(memKey)?.let { return@withContext it }

        val cached = diskFile(urlKey)
        if (cached.exists()) {
            val cachedBytes = readCacheFile(cached)
            if (cachedBytes != null) {
                decode(cachedBytes, targetPx)?.let { bitmap ->
                    memoryPut(memKey, bitmap)
                    return@withContext bitmap
                }
            }
            cached.delete()
        }

        val bytes = fetch(url) ?: return@withContext null
        val bitmap = decode(bytes, targetPx) ?: return@withContext null
        try {
            synchronized(diskLock) {
                writeAtomically(diskDir, cached, bytes)
                if (++writesSincePrune >= PRUNE_WRITE_INTERVAL) {
                    writesSincePrune = 0
                    pruneDiskCache()
                }
            }
        } catch (error: IOException) {
            // Disk cache is best-effort; the decoded bitmap is still usable.
        }
        memoryPut(memKey, bitmap)
        bitmap
    }

    fun clear() {
        synchronized(memory) {
            memory.clear()
            memoryBytes = 0L
        }
        synchronized(diskLock) {
            writesSincePrune = 0
            diskDir.listFiles()?.forEach { it.deleteRecursively() }
        }
    }

    suspend fun prefetchToFile(url: String, file: File): Boolean = withContext(Dispatchers.IO) {
        if (!isFetchableImageUrl(url)) return@withContext false
        val bytes = fetch(url) ?: return@withContext false
        try {
            writeAtomically(file.parentFile ?: File("."), file, bytes)
            true
        } catch (error: IOException) {
            false
        }
    }

    private suspend fun fetch(url: String): ByteArray? = withContext(Dispatchers.IO) {
        try {
            val request = Request.Builder().url(url).get().build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return@withContext null
                val body = response.body
                val declaredLength = body.contentLength()
                if (declaredLength > MAX_DOWNLOAD_BYTES) return@withContext null
                readBoundedBytes(body.byteStream(), MAX_DOWNLOAD_BYTES)
            }
        } catch (error: CancellationException) {
            throw error
        } catch (error: IOException) {
            null
        }
    }

    private fun decode(bytes: ByteArray, targetPx: Int): Bitmap? {
        if (bytes.isEmpty()) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        val sample = downsampleSize(bounds.outWidth, bounds.outHeight, targetPx)
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    }

    private fun diskFile(key: String) = File(diskDir, key)

    private fun memoryGet(key: String): Bitmap? = synchronized(memory) { memory[key] }

    private fun memoryPut(key: String, bitmap: Bitmap) {
        synchronized(memory) {
            memory.remove(key)?.let { memoryBytes -= it.byteCount }
            memory[key] = bitmap
            memoryBytes += bitmap.byteCount
            val iterator = memory.entries.iterator()
            while (memoryBytes > MAX_MEMORY_BYTES && iterator.hasNext()) {
                val entry = iterator.next()
                if (entry.key == key) continue
                memoryBytes -= entry.value.byteCount
                iterator.remove()
            }
        }
    }

    private fun pruneDiskCache() {
        val files = diskDir.listFiles { file -> file.isFile && !file.name.endsWith(TEMP_SUFFIX) } ?: return
        val total = files.sumOf { it.length() }
        if (total <= MAX_DISK_BYTES) return
        var remaining = total
        for (file in files.sortedBy { it.lastModified() }) {
            if (remaining <= MAX_DISK_BYTES) break
            remaining -= file.length()
            file.delete()
        }
    }

    private fun writeAtomically(dir: File, target: File, bytes: ByteArray) {
        if (!dir.exists() && !dir.mkdirs()) throw IOException("Could not create directory ${dir.path}")
        val temp = File(dir, "${target.name}$TEMP_SUFFIX")
        temp.writeBytes(bytes)
        try {
            try {
                Files.move(
                    temp.toPath(),
                    target.toPath(),
                    StandardCopyOption.ATOMIC_MOVE,
                    StandardCopyOption.REPLACE_EXISTING
                )
            } catch (error: AtomicMoveNotSupportedException) {
                Files.move(temp.toPath(), target.toPath(), StandardCopyOption.REPLACE_EXISTING)
            }
        } finally {
            if (temp.exists()) temp.delete()
        }
    }

    private companion object {
        const val MAX_MEMORY_BYTES = 8L * 1024 * 1024
        const val MAX_DISK_BYTES = 50L * 1024 * 1024
        const val MAX_DOWNLOAD_BYTES = 8L * 1024 * 1024
        const val PRUNE_WRITE_INTERVAL = 20
        const val TEMP_SUFFIX = ".tmp"
    }
}

internal fun readBoundedBytes(stream: java.io.InputStream, maxBytes: Long): ByteArray? {
    val buffer = ByteArray(8192)
    val out = java.io.ByteArrayOutputStream()
    var total = 0L
    while (true) {
        val read = stream.read(buffer)
        if (read == -1) break
        total += read
        if (total > maxBytes) return null
        out.write(buffer, 0, read)
    }
    return out.toByteArray()
}
