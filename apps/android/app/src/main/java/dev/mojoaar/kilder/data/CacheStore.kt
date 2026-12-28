package dev.mojoaar.kilder.data

import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.data.network.KilderJson
import dev.mojoaar.kilder.data.network.MeDto
import dev.mojoaar.kilder.data.network.SubscriptionDto
import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.ListSerializer
import java.io.File
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption

class CacheStore(private val dir: File) {
    private val feedSerializer = ListSerializer(ItemDto.serializer())
    private val subscriptionSerializer = ListSerializer(SubscriptionDto.serializer())

    @Synchronized
    fun readFeed(): List<ItemDto>? = readDecoded(feedFile(), feedSerializer)

    @Synchronized
    fun writeFeed(items: List<ItemDto>) = writeEncoded(feedFile(), KilderJson.encodeToString(feedSerializer, items))

    @Synchronized
    fun updateFeedItem(id: String, transform: (ItemDto) -> ItemDto) {
        val items = readDecoded(feedFile(), feedSerializer) ?: return
        var matched = false
        val updated = items.map { item ->
            if (item.id == id) {
                matched = true
                transform(item)
            } else {
                item
            }
        }
        if (matched) writeEncoded(feedFile(), KilderJson.encodeToString(feedSerializer, updated))
    }

    @Synchronized
    fun markFeedItemsRead(ids: Set<String>) {
        if (ids.isEmpty()) return
        val items = readDecoded(feedFile(), feedSerializer) ?: return
        var changed = false
        val updated = items.map { item ->
            if (item.id in ids && !item.read) {
                changed = true
                item.copy(read = true)
            } else {
                item
            }
        }
        if (changed) writeEncoded(feedFile(), KilderJson.encodeToString(feedSerializer, updated))
    }

    @Synchronized
    fun readSubscriptions(): List<SubscriptionDto>? =
        readDecoded(subscriptionsFile(), subscriptionSerializer)

    @Synchronized
    fun writeSubscriptions(subs: List<SubscriptionDto>) =
        writeEncoded(subscriptionsFile(), KilderJson.encodeToString(subscriptionSerializer, subs))

    @Synchronized
    fun readWidgetItems(): List<ItemDto>? = readDecoded(widgetFile(), feedSerializer)

    @Synchronized
    fun writeWidgetItems(items: List<ItemDto>) =
        writeEncoded(widgetFile(), KilderJson.encodeToString(feedSerializer, items))

    @Synchronized
    fun readAccount(): MeDto? = readDecoded(accountFile(), MeDto.serializer())

    @Synchronized
    fun writeAccount(account: MeDto) =
        writeEncoded(accountFile(), KilderJson.encodeToString(MeDto.serializer(), account))

    @Synchronized
    fun clear() {
        dir.listFiles()?.forEach { it.deleteRecursively() }
    }

    private fun feedFile() = File(dir, FEED_FILE)

    private fun subscriptionsFile() = File(dir, SUBSCRIPTIONS_FILE)

    private fun widgetFile() = File(dir, WIDGET_FILE)

    private fun accountFile() = File(dir, ACCOUNT_FILE)

    private fun <T> readDecoded(file: File, serializer: KSerializer<T>): T? {
        if (!file.exists()) return null
        return try {
            KilderJson.decodeFromString(serializer, file.readText())
        } catch (error: Exception) {
            file.delete()
            null
        }
    }

    private fun writeEncoded(target: File, content: String) {
        if (!dir.exists() && !dir.mkdirs()) {
            throw IOException("Could not create cache directory ${dir.path}")
        }
        val temp = File(dir, "${target.name}$TEMP_SUFFIX")
        temp.writeText(content)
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
        const val FEED_FILE = "feed.json"
        const val SUBSCRIPTIONS_FILE = "subscriptions.json"
        const val WIDGET_FILE = "widget_items.json"
        const val ACCOUNT_FILE = "account.json"
        const val TEMP_SUFFIX = ".tmp"
    }
}
