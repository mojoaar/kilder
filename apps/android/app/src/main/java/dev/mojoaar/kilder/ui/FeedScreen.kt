package dev.mojoaar.kilder.ui

import android.widget.Toast
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import dev.mojoaar.kilder.R
import dev.mojoaar.kilder.data.AppSettings
import dev.mojoaar.kilder.data.ImageStore
import dev.mojoaar.kilder.data.KilderRepository
import dev.mojoaar.kilder.data.network.ItemDto
import dev.mojoaar.kilder.data.network.ItemPageDto
import dev.mojoaar.kilder.data.network.SubscriptionDto
import dev.mojoaar.kilder.work.RefreshScheduler
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class FeedState {
    var items by mutableStateOf<List<ItemDto>>(emptyList())
    var filters by mutableStateOf(FeedFilters())
    var subscriptions by mutableStateOf<List<SubscriptionDto>>(emptyList())
    var loading by mutableStateOf(true)
    var refreshing by mutableStateOf(false)
    var loadingMore by mutableStateOf(false)
    var hasMore by mutableStateOf(false)
    var nextCursor by mutableStateOf<String?>(null)
    var offline by mutableStateOf(false)
    var error by mutableStateOf(false)
    internal var initialized = false
    internal var generation = 0

    fun replacePage(page: ItemPageDto) {
        items = page.data
        hasMore = page.page.hasMore
        nextCursor = page.page.nextCursor
    }

    fun appendPage(page: ItemPageDto) {
        val seen = items.mapTo(HashSet()) { it.id }
        items = items + page.data.filter { seen.add(it.id) }
        hasMore = page.page.hasMore
        nextCursor = page.page.nextCursor
    }

    fun updateItem(id: String, transform: (ItemDto) -> ItemDto) {
        items = items.map { if (it.id == id) transform(it) else it }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FeedScreen(
    repository: KilderRepository,
    settings: AppSettings,
    imageStore: ImageStore,
    origin: String,
    onOpenUrl: (String) -> Boolean,
    onOpenSources: () -> Unit,
    refreshKey: Int = 0
) {
    val state = remember { FeedState() }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val listState = rememberLazyListState()
    var searchText by rememberSaveable { mutableStateOf(state.filters.q) }

    val updateError = stringResource(R.string.feed_update_error)
    val loadMoreError = stringResource(R.string.feed_load_more_error)
    val openError = stringResource(R.string.feed_open_error)
    val refreshErrorMessage = stringResource(R.string.feed_error)

    fun toast(message: String) {
        Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
    }

    LaunchedEffect(searchText) {
        if (searchText == state.filters.q) return@LaunchedEffect
        delay(350)
        if (searchText != state.filters.q) {
            state.filters = state.filters.copy(q = searchText)
        }
    }

    suspend fun reloadSubscriptions(gen: Int) {
        try {
            val subscriptions = repository.subscriptions()
            if (gen == state.generation) state.subscriptions = subscriptions
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            // Keep cached subscriptions when the refresh fails.
        }
    }

    LaunchedEffect(state.filters, refreshKey) {
        val firstLoad = !state.initialized
        if (firstLoad) {
            state.initialized = true
            repository.cachedFeed()?.let { cached ->
                if (state.items.isEmpty()) {
                    state.items = cached
                    state.offline = cached.isNotEmpty()
                }
            }
            if (state.subscriptions.isEmpty()) {
                state.subscriptions = repository.cachedSubscriptions().orEmpty()
            }
        } else {
            state.items = emptyList()
            state.hasMore = false
            state.nextCursor = null
            state.offline = false
        }
        val gen = ++state.generation
        state.loading = state.items.isEmpty()
        state.error = false
        state.refreshing = false
        state.loadingMore = false
        try {
            val page = repository.firstPage(state.filters.toQuery())
            if (gen != state.generation) return@LaunchedEffect
            state.replacePage(page)
            state.offline = false
            state.error = false
            if (firstLoad) reloadSubscriptions(gen)
            RefreshScheduler.refreshNow(context)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            if (gen != state.generation) return@LaunchedEffect
            if (state.items.isEmpty()) state.error = true else state.offline = true
        } finally {
            if (gen == state.generation) state.loading = false
        }
    }

    suspend fun refreshFeed(showToast: Boolean) {
        if (state.refreshing) return
        val gen = ++state.generation
        state.refreshing = true
        state.error = false
        if (state.items.isEmpty()) state.loading = true
        try {
            val page = repository.firstPage(state.filters.toQuery())
            if (gen != state.generation) return
            state.replacePage(page)
            state.offline = false
            state.error = false
            reloadSubscriptions(gen)
            RefreshScheduler.refreshNow(context)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            if (gen != state.generation) return
            if (state.items.isEmpty()) state.error = true else state.offline = true
            if (showToast) toast(refreshErrorMessage)
        } finally {
            if (gen == state.generation) {
                state.loading = false
                state.refreshing = false
            }
        }
    }

    suspend fun loadNextPage() {
        val cursor = state.nextCursor ?: return
        if (!state.hasMore || state.loadingMore || state.loading || state.refreshing || state.error) return
        val gen = state.generation
        val query = state.filters.toQuery()
        state.loadingMore = true
        try {
            val page = repository.nextPage(query, cursor)
            if (gen != state.generation) return
            state.appendPage(page)
        } catch (error: CancellationException) {
            throw error
        } catch (error: Exception) {
            if (gen == state.generation) toast(loadMoreError)
        } finally {
            state.loadingMore = false
        }
    }

    fun openItem(item: ItemDto) {
        if (!onOpenUrl(item.url)) {
            toast(openError)
            return
        }
        scope.launch {
            try {
                val updated = repository.setItemState(item.id, read = true)
                state.updateItem(item.id) { it.copy(saved = updated.saved, read = updated.read) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                toast(updateError)
            }
        }
    }

    fun toggleSaved(item: ItemDto) {
        scope.launch {
            try {
                val updated = repository.setItemState(item.id, saved = !item.saved)
                state.updateItem(item.id) { it.copy(saved = updated.saved, read = updated.read) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                toast(updateError)
            }
        }
    }

    val shouldLoadMore by remember {
        derivedStateOf {
            val lastVisible = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: -1
            lastVisible >= state.items.size - 3 &&
                state.hasMore &&
                state.nextCursor != null &&
                !state.loading &&
                !state.refreshing &&
                !state.loadingMore
        }
    }
    LaunchedEffect(shouldLoadMore, state.items.size) {
        if (shouldLoadMore) loadNextPage()
    }

    Column(modifier = Modifier.fillMaxSize()) {
        OutlinedTextField(
            value = searchText,
            onValueChange = { searchText = it },
            modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 8.dp),
            label = { Text(stringResource(R.string.feed_search_label)) },
            placeholder = { Text(stringResource(R.string.feed_search_placeholder)) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(
                onSearch = { state.filters = state.filters.copy(q = searchText) }
            )
        )
        FilterRow(
            state = state,
            onOpenSources = onOpenSources,
            onClearSearch = { searchText = "" }
        )
        if (state.offline) OfflineBanner()

        PullToRefreshBox(
            isRefreshing = state.refreshing,
            onRefresh = { scope.launch { refreshFeed(showToast = true) } },
            modifier = Modifier.fillMaxSize()
        ) {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                when {
                    state.loading && state.items.isEmpty() -> item {
                        Box(
                            modifier = Modifier.fillParentMaxSize(),
                            contentAlignment = Alignment.Center
                        ) {
                            CircularProgressIndicator()
                        }
                    }
                    state.error && state.items.isEmpty() -> item {
                        Column(
                            modifier = Modifier.fillParentMaxSize().padding(24.dp),
                            verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
                            horizontalAlignment = Alignment.CenterHorizontally
                        ) {
                            Text(
                                text = stringResource(R.string.feed_error),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Button(onClick = { scope.launch { refreshFeed(showToast = false) } }) {
                                Text(stringResource(R.string.retry))
                            }
                        }
                    }
                    state.items.isEmpty() -> item {
                        Box(
                            modifier = Modifier.fillParentMaxSize(),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = stringResource(R.string.feed_empty),
                                style = MaterialTheme.typography.titleMedium
                            )
                        }
                    }
                    else -> {
                        items(state.items, key = { it.id }) { item ->
                            ItemCard(
                                item = item,
                                settings = settings,
                                origin = origin,
                                imageStore = imageStore,
                                onOpen = { openItem(item) },
                                onToggleSaved = { toggleSaved(item) }
                            )
                        }
                        if (state.loadingMore) {
                            item {
                                Box(
                                    modifier = Modifier.fillMaxWidth().padding(12.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(24.dp),
                                        strokeWidth = 2.dp
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FilterRow(
    state: FeedState,
    onOpenSources: () -> Unit,
    onClearSearch: () -> Unit
) {
    var sourceExpanded by remember { mutableStateOf(false) }
    var tagExpanded by remember { mutableStateOf(false) }

    val sourceOptions = buildMap {
        state.items.forEach { putIfAbsent(it.sourceKey, it.sourceName) }
        state.subscriptions.forEach { sub ->
            put(sub.sourceKey, sub.sourceName.ifBlank { get(sub.sourceKey) ?: sub.sourceKey })
        }
        state.filters.source?.let { putIfAbsent(it, it) }
    }.entries.sortedBy { it.value.lowercase() }.map { it.key to it.value }

    val tagOptions = (state.subscriptions.flatMap { it.tags } + listOfNotNull(state.filters.tag))
        .filter { it.isNotBlank() }
        .distinct()
        .sorted()

    val selectedSourceLabel = sourceOptions.firstOrNull { it.first == state.filters.source }?.second
        ?: state.filters.source
    val hasFilters = state.filters.q.isNotBlank() ||
        state.filters.source != null ||
        state.filters.tag != null ||
        state.filters.unread ||
        state.filters.saved

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box {
            FilterChip(
                selected = state.filters.source != null,
                onClick = { sourceExpanded = true },
                label = {
                    Text(selectedSourceLabel ?: stringResource(R.string.feed_filter_source))
                }
            )
            DropdownMenu(
                expanded = sourceExpanded,
                onDismissRequest = { sourceExpanded = false }
            ) {
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.feed_filter_all_sources)) },
                    onClick = {
                        sourceExpanded = false
                        state.filters = state.filters.copy(source = null)
                    }
                )
                sourceOptions.forEach { (key, name) ->
                    DropdownMenuItem(
                        text = { Text(name) },
                        onClick = {
                            sourceExpanded = false
                            state.filters = state.filters.copy(source = key)
                        }
                    )
                }
                if (state.subscriptions.isEmpty()) {
                    DropdownMenuItem(
                        text = { Text(stringResource(R.string.main_tab_sources)) },
                        onClick = {
                            sourceExpanded = false
                            onOpenSources()
                        }
                    )
                }
            }
        }

        Box {
            FilterChip(
                selected = state.filters.tag != null,
                onClick = { tagExpanded = true },
                label = { Text(state.filters.tag ?: stringResource(R.string.feed_filter_tag)) }
            )
            DropdownMenu(
                expanded = tagExpanded,
                onDismissRequest = { tagExpanded = false }
            ) {
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.feed_filter_all_tags)) },
                    onClick = {
                        tagExpanded = false
                        state.filters = state.filters.copy(tag = null)
                    }
                )
                tagOptions.forEach { tag ->
                    DropdownMenuItem(
                        text = { Text(tag) },
                        onClick = {
                            tagExpanded = false
                            state.filters = state.filters.copy(tag = tag)
                        }
                    )
                }
            }
        }

        FilterChip(
            selected = state.filters.unread,
            onClick = { state.filters = state.filters.copy(unread = !state.filters.unread) },
            label = { Text(stringResource(R.string.feed_filter_unread)) }
        )
        FilterChip(
            selected = state.filters.saved,
            onClick = { state.filters = state.filters.copy(saved = !state.filters.saved) },
            label = { Text(stringResource(R.string.feed_filter_saved)) }
        )
        if (hasFilters) {
            TextButton(
                onClick = {
                    onClearSearch()
                    state.filters = FeedFilters()
                }
            ) {
                Text(stringResource(R.string.feed_filter_clear))
            }
        }
    }
}

@Composable
private fun OfflineBanner() {
    Surface(color = MaterialTheme.colorScheme.surfaceVariant) {
        Text(
            text = stringResource(R.string.feed_offline_banner),
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 6.dp)
        )
    }
}
