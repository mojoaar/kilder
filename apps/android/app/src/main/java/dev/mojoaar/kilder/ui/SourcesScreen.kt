package dev.mojoaar.kilder.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
import dev.mojoaar.kilder.R
import dev.mojoaar.kilder.data.KilderRepository
import dev.mojoaar.kilder.data.TagError
import dev.mojoaar.kilder.data.TagInputException
import dev.mojoaar.kilder.data.parseTags
import dev.mojoaar.kilder.data.network.ApiException
import dev.mojoaar.kilder.data.network.SourceDto
import dev.mojoaar.kilder.data.network.SubscriptionDto
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

data class SourceRow(
    val source: SourceDto,
    val subscription: SubscriptionDto?
)

fun filterSources(
    sources: List<SourceDto>,
    subscriptions: List<SubscriptionDto>,
    query: String
): List<SourceRow> {
    val subscriptionsByKey = subscriptions.associateBy { it.sourceKey }
    val needle = query.trim()
    return sources
        .map { SourceRow(source = it, subscription = subscriptionsByKey[it.key]) }
        .filter { row ->
            needle.isEmpty() ||
                row.source.name.contains(needle, ignoreCase = true) ||
                row.source.key.contains(needle, ignoreCase = true)
        }
}

class SourcesState : ViewModel() {
    var sources by mutableStateOf<List<SourceDto>>(emptyList())
    var subscriptions by mutableStateOf<List<SubscriptionDto>>(emptyList())
    var loading by mutableStateOf(true)
    var refreshing by mutableStateOf(false)
    var offline by mutableStateOf(false)
    var error by mutableStateOf(false)
    var busy by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
    internal var initialized = false
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SourcesScreen(repository: KilderRepository, accountKey: String) {
    val state: SourcesState = viewModel(key = "sources:$accountKey") { SourcesState() }
    val scope = rememberCoroutineScope()
    var query by rememberSaveable { mutableStateOf("") }
    var editing by remember { mutableStateOf<SourceRow?>(null) }

    val actionError = stringResource(R.string.sources_action_error)

    suspend fun reload() {
        try {
            val (loadedSources, loadedSubscriptions) = coroutineScope {
                val sourcesDeferred = async { loadOrNull { repository.sources() } }
                val subscriptionsDeferred = async { loadOrNull { repository.subscriptions() } }
                sourcesDeferred.await() to subscriptionsDeferred.await()
            }
            val cachedSubscriptions = if (loadedSubscriptions == null) {
                loadOrNull { repository.cachedSubscriptions() }
            } else {
                null
            }
            if (loadedSources != null) {
                state.sources = loadedSources
                state.subscriptions = loadedSubscriptions
                    ?: cachedSubscriptions
                    ?: state.subscriptions
                state.offline = loadedSubscriptions == null
                state.error = false
            } else if (state.sources.isNotEmpty()) {
                if (loadedSubscriptions != null) state.subscriptions = loadedSubscriptions
                state.offline = true
                state.error = false
            } else {
                val fallback = loadedSubscriptions
                    ?: cachedSubscriptions
                    ?: state.subscriptions.takeIf { it.isNotEmpty() }
                if (!fallback.isNullOrEmpty()) {
                    state.sources = fallback.map { it.toFallbackSource() }
                    state.subscriptions = fallback
                    state.offline = true
                    state.error = false
                } else {
                    state.error = true
                    state.offline = false
                }
            }
        } finally {
            state.loading = false
            state.refreshing = false
        }
    }

    fun runAction(action: suspend () -> Unit) {
        if (state.busy) return
        state.busy = true
        state.message = null
        scope.launch {
            try {
                action()
                reload()
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                state.message = if (error is ApiException) {
                    error.message?.takeIf { it.isNotBlank() } ?: actionError
                } else {
                    actionError
                }
                reload()
            } finally {
                state.busy = false
            }
        }
    }

    LaunchedEffect(Unit) {
        if (!state.initialized) {
            state.initialized = true
            reload()
        }
    }

    val rows = filterSources(state.sources, state.subscriptions, query)

    Column(modifier = Modifier.fillMaxSize()) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 8.dp),
            label = { Text(stringResource(R.string.sources_search_label)) },
            placeholder = { Text(stringResource(R.string.sources_search_placeholder)) },
            singleLine = true
        )
        if (state.offline) OfflineNotice(stringResource(R.string.sources_offline_banner))
        state.message?.let { message ->
            Surface(color = MaterialTheme.colorScheme.errorContainer) {
                Text(
                    text = message,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp)
                )
            }
        }
        PullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = {
                if (!state.refreshing) {
                    state.refreshing = true
                    scope.launch { reload() }
                }
            },
            modifier = Modifier.fillMaxWidth().weight(1f)
        ) {
            when {
                state.loading && state.sources.isEmpty() -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator()
                    }
                }
                state.error && state.sources.isEmpty() -> {
                    Column(
                        modifier = Modifier.fillMaxSize().padding(24.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
                        horizontalAlignment = Alignment.CenterHorizontally
                    ) {
                        Text(
                            text = stringResource(R.string.sources_error),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                        Button(
                            onClick = {
                                state.loading = true
                                scope.launch { reload() }
                            }
                        ) {
                            Text(stringResource(R.string.retry))
                        }
                    }
                }
                rows.isEmpty() -> {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = stringResource(R.string.sources_empty),
                            style = MaterialTheme.typography.titleMedium
                        )
                    }
                }
                else -> {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(12.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        items(rows, key = { it.source.key }) { row ->
                            SourceItem(
                                row = row,
                                enabled = !state.busy,
                                onSubscribe = {
                                    runAction { repository.putSubscription(row.source.key) }
                                },
                                onUnsubscribe = {
                                    runAction { repository.deleteSubscription(row.source.key) }
                                },
                                onEditTags = { editing = row }
                            )
                        }
                    }
                }
            }
        }
    }

    editing?.let { row ->
        EditTagsDialog(
            sourceName = row.source.name,
            initialTags = row.subscription?.tags.orEmpty(),
            enabled = !state.busy,
            onDismiss = { editing = null },
            onSave = { tags ->
                editing = null
                runAction { repository.putSubscription(row.source.key, tags) }
            }
        )
    }
}

@Composable
private fun SourceItem(
    row: SourceRow,
    enabled: Boolean,
    onSubscribe: () -> Unit,
    onUnsubscribe: () -> Unit,
    onEditTags: () -> Unit
) {
    val subscription = row.subscription
    Surface(
        shape = RoundedCornerShape(12.dp),
        tonalElevation = 1.dp,
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = row.source.name,
                        style = MaterialTheme.typography.titleMedium
                    )
                    Text(
                        text = row.source.key,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                if (!row.source.enabled) {
                    Text(
                        text = stringResource(R.string.sources_disabled),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }
            Text(
                text = stringResource(
                    if (subscription != null) R.string.sources_subscribed
                    else R.string.sources_not_subscribed
                ),
                style = MaterialTheme.typography.labelMedium,
                color = if (subscription != null) {
                    MaterialTheme.colorScheme.primary
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant
                }
            )
            if (subscription != null && subscription.tags.isNotEmpty()) {
                Text(
                    text = subscription.tags.joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (subscription != null) {
                    OutlinedButton(enabled = enabled, onClick = onUnsubscribe) {
                        Text(stringResource(R.string.sources_unsubscribe))
                    }
                    TextButton(enabled = enabled, onClick = onEditTags) {
                        Text(stringResource(R.string.sources_edit_tags))
                    }
                } else {
                    Button(enabled = enabled, onClick = onSubscribe) {
                        Text(stringResource(R.string.sources_subscribe))
                    }
                }
            }
        }
    }
}

@Composable
private fun EditTagsDialog(
    sourceName: String,
    initialTags: List<String>,
    enabled: Boolean,
    onDismiss: () -> Unit,
    onSave: (List<String>) -> Unit
) {
    var text by remember(initialTags) { mutableStateOf(initialTags.joinToString(", ")) }
    var errorRes by remember { mutableStateOf<Int?>(null) }
    val genericTagError = stringResource(R.string.sources_tag_error_invalid)

    AlertDialog(
        onDismissRequest = { if (enabled) onDismiss() },
        title = { Text(stringResource(R.string.sources_edit_tags_title, sourceName)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = text,
                    onValueChange = {
                        text = it
                        errorRes = null
                    },
                    enabled = enabled,
                    label = { Text(stringResource(R.string.sources_tags_label)) },
                    supportingText = { Text(stringResource(R.string.sources_tags_hint)) },
                    singleLine = true
                )
                errorRes?.let { res ->
                    Text(
                        text = stringResource(res),
                        color = MaterialTheme.colorScheme.error,
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        },
        confirmButton = {
            TextButton(
                enabled = enabled,
                onClick = {
                    parseTags(text).fold(
                        onSuccess = { tags -> onSave(tags) },
                        onFailure = { error ->
                            errorRes = when ((error as? TagInputException)?.error) {
                                TagError.TOO_MANY_TAGS -> R.string.sources_tag_error_too_many
                                TagError.TAG_TOO_LONG -> R.string.sources_tag_error_too_long
                                null -> R.string.sources_tag_error_invalid
                            }
                        }
                    )
                }
            ) {
                Text(stringResource(R.string.sources_save))
            }
        },
        dismissButton = {
            TextButton(enabled = enabled, onClick = onDismiss) {
                Text(stringResource(R.string.sources_cancel))
            }
        }
    )
}

@Composable
internal fun OfflineNotice(text: String) {
    Surface(color = MaterialTheme.colorScheme.surfaceVariant) {
        Text(
            text = text,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)
        )
    }
}

private fun SubscriptionDto.toFallbackSource(): SourceDto = SourceDto(
    key = sourceKey,
    name = sourceName.ifBlank { sourceKey },
    url = "",
    enabled = true,
    stale = false
)

private suspend fun <T> loadOrNull(block: suspend () -> T): T? = try {
    block()
} catch (error: CancellationException) {
    throw error
} catch (error: Exception) {
    null
}
