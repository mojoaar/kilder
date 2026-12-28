package dev.mojoaar.kilder.ui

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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewmodel.compose.viewModel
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

private const val FEED_PAGE_LIMIT = 100

class FeedState : ViewModel() {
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
    var markingAll by mutableStateOf(false)
    internal var initialized = false
    internal var loadedFilters: FeedFilters? = null
    internal var loadedRefreshKey: Int = -1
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
    accountKey: String,
    onOpenUrl: (String) -> Boolean,
    onOpenSources: () -> Unit,
    refreshKey: Int = 0,
    onBottomBarVisibilityChange: (Boolean) -> Unit = {}
) {
    val state: FeedState = viewModel(key = "feed:$accountKey") { FeedState() }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val listState = rememberLazyListState()
    val reportBottomBar = rememberUpdatedState(onBottomBarVisibilityChange)
    val bottomBarThresholdPx = with(LocalDensity.current) { 40.dp.roundToPx().toLong() }
    val focusManager = LocalFocusManager.current
    val focusRequester = remember { FocusRequester() }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val snackbarHostState = remember { SnackbarHostState() }
    var searchText by rememberSaveable { mutableStateOf(state.filters.q) }
    var sheetOpen by remember { mutableStateOf(false) }
    var focusSearch by remember { mutableStateOf(false) }
    var menuExpanded by remember { mutableStateOf(false) }
    var confirmMarkAll by remember { mutableStateOf(false) }

    val updateError = stringResource(R.string.feed_update_error)
    val loadMoreError = stringResource(R.string.feed_load_more_error)
    val openError = stringResource(R.string.feed_open_error)
    val refreshErrorMessage = stringResource(R.string.feed_error)
    val scrollTopDescription = stringResource(R.string.feed_scroll_top)
    val moreDescription = stringResource(R.string.feed_more)
    val markAllDoneMessage = stringResource(R.string.feed_mark_all_done)

    fun toast(message: String) {
        scope.launch {
            snackbarHostState.currentSnackbarData?.dismiss()
            snackbarHostState.showSnackbar(message)
        }
    }

    fun openSheet(search: Boolean) {
        focusSearch = search
        sheetOpen = true
        reportBottomBar.value(true)
    }

    fun clearFilters() {
        searchText = ""
        state.filters = FeedFilters()
    }

    LaunchedEffect(searchText) {
        if (searchText == state.filters.q) return@LaunchedEffect
        delay(350)
        if (searchText != state.filters.q) {
            state.filters = state.filters.copy(q = searchText)
        }
    }

    LaunchedEffect(sheetOpen, focusSearch) {
        if (sheetOpen && focusSearch) {
            delay(200)
            try {
                focusRequester.requestFocus()
            } catch (_: Exception) {
                // The sheet may still be animating in; the field stays usable without focus.
            }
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

    suspend fun loadFirstPage(gen: Int, showToast: Boolean, reloadSubs: Boolean) {
        try {
            val page = repository.firstPage(
                query = state.filters.toQuery(limit = FEED_PAGE_LIMIT),
                writeCache = !state.filters.hasAnyFilter()
            )
            if (gen != state.generation) return
            state.replacePage(page)
            state.loading = false
            state.loadingMore = false
            state.offline = false
            state.error = false
            if (reloadSubs) reloadSubscriptions(gen)
            RefreshScheduler.refreshNow(context)
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            if (gen != state.generation) return
            if (state.items.isEmpty()) state.error = true else state.offline = true
            if (showToast) toast(refreshErrorMessage)
        }
    }

    LaunchedEffect(state.filters, refreshKey) {
        val firstLoad = !state.initialized
        if (!firstLoad && state.filters == state.loadedFilters && refreshKey == state.loadedRefreshKey) {
            return@LaunchedEffect
        }
        state.loadedFilters = state.filters
        state.loadedRefreshKey = refreshKey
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
        reportBottomBar.value(true)
        state.loading = state.items.isEmpty()
        state.error = false
        state.refreshing = false
        state.loadingMore = false
        try {
            loadFirstPage(gen, showToast = false, reloadSubs = firstLoad)
        } finally {
            if (gen == state.generation) {
                state.loading = false
                state.loadingMore = false
            }
        }
    }

    suspend fun refreshFeed(showToast: Boolean) {
        if (state.refreshing) return
        reportBottomBar.value(true)
        val gen = ++state.generation
        state.refreshing = true
        state.error = false
        if (state.items.isEmpty()) state.loading = true
        try {
            loadFirstPage(gen, showToast = showToast, reloadSubs = true)
        } finally {
            if (gen == state.generation) {
                state.loading = false
                state.refreshing = false
                state.loadingMore = false
            }
        }
    }

    LaunchedEffect(listState, bottomBarThresholdPx) {
        var scrollState = BottomBarScrollState(
            lastPosition = feedScrollPosition(
                listState.firstVisibleItemIndex,
                listState.firstVisibleItemScrollOffset
            )
        )
        snapshotFlow {
            Triple(
                listState.firstVisibleItemIndex,
                listState.firstVisibleItemScrollOffset,
                listState.isScrollInProgress
            )
        }.collect { (index, offset, scrolling) ->
            val previousVisible = scrollState.visible
            scrollState = updateBottomBarScroll(
                state = scrollState,
                position = feedScrollPosition(index, offset),
                scrolling = scrolling,
                threshold = bottomBarThresholdPx,
                atTop = index == 0 && offset == 0
            )
            if (scrollState.visible != previousVisible) {
                reportBottomBar.value(scrollState.visible)
            }
        }
    }

    suspend fun loadNextPage() {
        val cursor = state.nextCursor ?: return
        if (!state.hasMore || state.loadingMore || state.loading || state.refreshing || state.error) return
        val gen = state.generation
        val query = state.filters.toQuery(limit = FEED_PAGE_LIMIT)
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

    fun toggleRead(item: ItemDto) {
        scope.launch {
            try {
                val updated = repository.setItemState(item.id, read = !item.read)
                state.updateItem(item.id) { it.copy(saved = updated.saved, read = updated.read) }
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                toast(updateError)
            }
        }
    }

    fun markAllRead() {
        val ids = state.items.filter { !it.read }.map { it.id }
        if (ids.isEmpty() || state.markingAll) return
        state.markingAll = true
        scope.launch {
            try {
                repository.markRead(ids)
                val marked = ids.toSet()
                state.items = state.items.map { if (it.id in marked) it.copy(read = true) else it }
                toast(markAllDoneMessage)
            } catch (error: CancellationException) {
                throw error
            } catch (error: Exception) {
                toast(updateError)
                refreshFeed(showToast = false)
            } finally {
                state.markingAll = false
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

    val showScrollToTop by remember {
        derivedStateOf {
            shouldShowScrollToTop(
                listState.firstVisibleItemIndex,
                listState.firstVisibleItemScrollOffset
            ) && state.items.isNotEmpty() && !state.loading
        }
    }

    val sourceOptions = feedSourceOptions(state.items, state.subscriptions, state.filters.source)
    val tagOptions = feedTagOptions(state.subscriptions, state.filters.tag)
    val selectedSourceLabel = sourceOptions.firstOrNull { it.first == state.filters.source }?.second
        ?: state.filters.source

    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 8.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = stringResource(R.string.main_tab_feed),
                style = MaterialTheme.typography.titleLarge,
                modifier = Modifier.weight(1f)
            )
            TextButton(onClick = { openSheet(search = true) }) {
                Text(stringResource(R.string.feed_actions_search))
            }
            BadgedBox(
                badge = {
                    val count = state.filters.activeFilterCount()
                    if (count > 0) {
                        Badge { Text(count.toString()) }
                    }
                }
            ) {
                TextButton(onClick = { openSheet(search = false) }) {
                    Text(stringResource(R.string.feed_actions_filters))
                }
            }
            Box {
                TextButton(
                    onClick = { menuExpanded = true },
                    modifier = Modifier.semantics { contentDescription = moreDescription }
                ) {
                    Text("⋮")
                }
                DropdownMenu(
                    expanded = menuExpanded,
                    onDismissRequest = { menuExpanded = false }
                ) {
                    DropdownMenuItem(
                        text = { Text(stringResource(R.string.feed_mark_all_read)) },
                        enabled = !state.markingAll && state.items.any { !it.read },
                        onClick = {
                            menuExpanded = false
                            confirmMarkAll = true
                        }
                    )
                }
            }
        }

        if (state.filters.hasAnyFilter()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                if (state.filters.q.isNotBlank()) {
                    FilterChip(
                        selected = true,
                        onClick = { openSheet(search = false) },
                        label = {
                            Text(
                                stringResource(
                                    R.string.feed_filter_search_chip,
                                    state.filters.q
                                )
                            )
                        }
                    )
                }
                state.filters.source?.let { source ->
                    val label = sourceOptions.firstOrNull { it.first == source }?.second ?: source
                    FilterChip(
                        selected = true,
                        onClick = { openSheet(search = false) },
                        label = { Text(stringResource(R.string.feed_filter_source_chip, label)) }
                    )
                }
                state.filters.tag?.let { tag ->
                    FilterChip(
                        selected = true,
                        onClick = { openSheet(search = false) },
                        label = { Text(stringResource(R.string.feed_filter_tag_chip, tag)) }
                    )
                }
                if (state.filters.unread) {
                    FilterChip(
                        selected = true,
                        onClick = { openSheet(search = false) },
                        label = { Text(stringResource(R.string.feed_filter_unread)) }
                    )
                }
                if (state.filters.saved) {
                    FilterChip(
                        selected = true,
                        onClick = { openSheet(search = false) },
                        label = { Text(stringResource(R.string.feed_filter_saved)) }
                    )
                }
                TextButton(onClick = { clearFilters() }) {
                    Text(stringResource(R.string.feed_filter_clear))
                }
            }
        }

        if (state.offline) OfflineBanner()

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
        ) {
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
                                    onToggleSaved = { toggleSaved(item) },
                                    onToggleRead = { toggleRead(item) }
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
            if (showScrollToTop) {
                SmallFloatingActionButton(
                    onClick = {
                        scope.launch { listState.animateScrollToItem(0) }
                    },
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(16.dp)
                        .semantics { contentDescription = scrollTopDescription }
                ) {
                    Text(text = "↑", style = MaterialTheme.typography.titleLarge)
                }
            }
            SnackbarHost(
                hostState = snackbarHostState,
                modifier = Modifier.align(Alignment.BottomCenter)
            )
        }
    }

    if (confirmMarkAll) {
        val unreadCount = state.items.count { !it.read }
        AlertDialog(
            onDismissRequest = { confirmMarkAll = false },
            title = { Text(stringResource(R.string.feed_mark_all_title)) },
            text = { Text(stringResource(R.string.feed_mark_all_body, unreadCount)) },
            confirmButton = {
                TextButton(
                    enabled = !state.markingAll,
                    onClick = {
                        confirmMarkAll = false
                        markAllRead()
                    }
                ) {
                    Text(stringResource(R.string.feed_mark_all_confirm))
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmMarkAll = false }) {
                    Text(stringResource(R.string.feed_mark_all_cancel))
                }
            }
        )
    }

    if (sheetOpen) {
        FeedFilterSheet(
            sheetState = sheetState,
            focusRequester = focusRequester,
            focusManager = focusManager,
            searchText = searchText,
            onSearchTextChange = { searchText = it },
            filters = state.filters,
            onFiltersChange = { state.filters = it },
            sourceOptions = sourceOptions,
            selectedSourceLabel = selectedSourceLabel,
            tagOptions = tagOptions,
            hasSubscriptions = state.subscriptions.isNotEmpty(),
            onClear = { clearFilters() },
            onDismiss = { sheetOpen = false },
            onOpenSources = onOpenSources
        )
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
