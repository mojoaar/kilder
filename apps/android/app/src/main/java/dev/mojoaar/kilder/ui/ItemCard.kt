package dev.mojoaar.kilder.ui

import android.graphics.Bitmap
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import dev.mojoaar.kilder.R
import dev.mojoaar.kilder.data.AppSettings
import dev.mojoaar.kilder.data.DisplayStyle
import dev.mojoaar.kilder.data.ImageStore
import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.data.network.safeImageUrl
import java.time.Instant
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

fun formatPublishedAt(raw: String?, zone: ZoneId = ZoneId.systemDefault()): String? {
    if (raw.isNullOrBlank()) return null
    val instant = try {
        OffsetDateTime.parse(raw).toInstant()
    } catch (error: Exception) {
        try {
            Instant.parse(raw)
        } catch (inner: Exception) {
            return raw
        }
    }
    return DateTimeFormatter.ofPattern("MMM d, HH:mm", Locale.getDefault())
        .withZone(zone)
        .format(instant)
}

@Composable
fun ItemCard(
    item: ItemDto,
    settings: AppSettings,
    origin: String,
    imageStore: ImageStore,
    onOpen: () -> Unit,
    onToggleSaved: () -> Unit,
    onToggleRead: () -> Unit
) {
    val imageUrl = remember(origin, item.imageUrl) {
        item.imageUrl?.let { safeImageUrl(origin, it) }
    }
    val density = LocalDensity.current
    val screenWidthDp = LocalConfiguration.current.screenWidthDp
    val style = settings.displayStyle
    val sourceLabel = remember(item.sourceName, item.sourceKey) {
        item.sourceName.ifBlank { item.sourceKey }
    }
    val hasTags = settings.showTags && item.tags.isNotEmpty()
    val textBottomPadding = if (hasTags) 2.dp else 10.dp

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        tonalElevation = 1.dp,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            when (style) {
                DisplayStyle.CARD -> Column {
                    ItemImage(
                        url = imageUrl,
                        sourceName = sourceLabel,
                        targetPx = with(density) { screenWidthDp.dp.roundToPx() },
                        imageStore = imageStore,
                        modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f)
                    )
                    ItemText(
                        item = item,
                        showTeaser = settings.showTeaser,
                        modifier = Modifier.padding(
                            start = 12.dp,
                            end = 4.dp,
                            top = 10.dp,
                            bottom = textBottomPadding
                        ),
                        onOpen = onOpen,
                        onToggleSaved = onToggleSaved,
                        onToggleRead = onToggleRead
                    )
                }
                DisplayStyle.THUMBNAIL -> Row(
                    modifier = Modifier.padding(
                        start = 12.dp,
                        end = 4.dp,
                        top = 10.dp,
                        bottom = textBottomPadding
                    ),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.Top
                ) {
                    ItemText(
                        item = item,
                        showTeaser = settings.showTeaser,
                        modifier = Modifier.weight(1f),
                        onOpen = onOpen,
                        onToggleSaved = onToggleSaved,
                        onToggleRead = onToggleRead
                    )
                    ItemImage(
                        url = imageUrl,
                        sourceName = sourceLabel,
                        targetPx = with(density) { 72.dp.roundToPx() },
                        imageStore = imageStore,
                        modifier = Modifier.size(72.dp).clip(RoundedCornerShape(8.dp))
                    )
                }
                DisplayStyle.COMPACT -> ItemText(
                    item = item,
                    showTeaser = settings.showTeaser,
                    modifier = Modifier.padding(
                        start = 12.dp,
                        end = 4.dp,
                        top = 10.dp,
                        bottom = textBottomPadding
                    ),
                    onOpen = onOpen,
                    onToggleSaved = onToggleSaved,
                    onToggleRead = onToggleRead
                )
            }
            if (hasTags) {
                TagsFooter(tags = item.tags, read = item.read)
            }
        }
    }
}

@Composable
private fun TagsFooter(tags: List<String>, read: Boolean) {
    Text(
        text = tags.joinToString(" ") { "#$it" },
        style = MaterialTheme.typography.labelSmall.copy(
            fontFamily = FontFamily.Monospace,
            fontWeight = FontWeight.Bold
        ),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.End,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier
            .fillMaxWidth()
            .alpha(if (read) 0.55f else 1f)
            .padding(start = 12.dp, end = 12.dp, top = 2.dp, bottom = 10.dp)
    )
}

@Composable
private fun ItemText(
    item: ItemDto,
    showTeaser: Boolean,
    onOpen: () -> Unit,
    onToggleSaved: () -> Unit,
    onToggleRead: () -> Unit,
    modifier: Modifier = Modifier
) {
    val published = remember(item.publishedAt) { formatPublishedAt(item.publishedAt) }
    Row(modifier = modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.weight(1f).alpha(if (item.read) 0.55f else 1f),
            verticalArrangement = Arrangement.spacedBy(3.dp)
        ) {
            Text(
                text = item.title,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = if (item.read) FontWeight.Normal else FontWeight.SemiBold,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.clickable(onClick = onOpen)
            )
            val meta = listOfNotNull(
                item.sourceName.takeIf { it.isNotBlank() },
                published
            ).joinToString(" · ")
            if (meta.isNotEmpty()) {
                Text(
                    text = meta,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }
            if (showTeaser && !item.teaser.isNullOrBlank()) {
                Text(
                    text = item.teaser,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis
                )
            }
        }
        ReadButton(read = item.read, onClick = onToggleRead)
        BookmarkButton(saved = item.saved, onClick = onToggleSaved)
    }
}

@Composable
private fun ReadButton(read: Boolean, onClick: () -> Unit) {
    val description = stringResource(
        if (read) R.string.feed_mark_unread else R.string.feed_mark_read
    )
    IconButton(
        onClick = onClick,
        modifier = Modifier.semantics { contentDescription = description }
    ) {
        val color = if (read) {
            MaterialTheme.colorScheme.primary
        } else {
            MaterialTheme.colorScheme.onSurfaceVariant
        }
        val checkColor = MaterialTheme.colorScheme.onPrimary
        Canvas(modifier = Modifier.size(22.dp)) {
            if (read) {
                drawCircle(color = color)
                val stroke = 2.dp.toPx()
                drawLine(
                    color = checkColor,
                    start = Offset(size.width * 0.30f, size.height * 0.52f),
                    end = Offset(size.width * 0.45f, size.height * 0.67f),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round
                )
                drawLine(
                    color = checkColor,
                    start = Offset(size.width * 0.45f, size.height * 0.67f),
                    end = Offset(size.width * 0.72f, size.height * 0.36f),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round
                )
            } else {
                drawCircle(
                    color = color,
                    style = Stroke(width = 1.8.dp.toPx())
                )
            }
        }
    }
}

@Composable
private fun BookmarkButton(saved: Boolean, onClick: () -> Unit) {
    val description = stringResource(if (saved) R.string.feed_unsave else R.string.feed_save)
    IconButton(
        onClick = onClick,
        modifier = Modifier.semantics { contentDescription = description }
    ) {
        val color = if (saved) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
        Canvas(modifier = Modifier.size(22.dp)) {
            val path = Path().apply {
                moveTo(size.width * 0.22f, size.height * 0.1f)
                lineTo(size.width * 0.78f, size.height * 0.1f)
                lineTo(size.width * 0.78f, size.height * 0.92f)
                lineTo(size.width * 0.5f, size.height * 0.72f)
                lineTo(size.width * 0.22f, size.height * 0.92f)
                close()
            }
            if (saved) {
                drawPath(path, color)
            } else {
                drawPath(path, color, style = Stroke(width = 1.8.dp.toPx()))
            }
        }
    }
}

@Composable
private fun ItemImage(
    url: String?,
    sourceName: String,
    targetPx: Int,
    imageStore: ImageStore,
    modifier: Modifier
) {
    var bitmap by remember(url) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(url, targetPx) {
        bitmap = if (url == null) null else imageStore.load(url, targetPx)
    }
    val loaded = bitmap
    if (loaded != null) {
        Image(
            bitmap = loaded.asImageBitmap(),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = modifier
        )
    } else {
        Box(
            modifier = modifier.background(MaterialTheme.colorScheme.surfaceVariant),
            contentAlignment = Alignment.Center
        ) {
            Text(
                text = sourceName.uppercase(),
                style = MaterialTheme.typography.labelSmall.copy(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.Bold
                ),
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.padding(horizontal = 4.dp)
            )
        }
    }
}
