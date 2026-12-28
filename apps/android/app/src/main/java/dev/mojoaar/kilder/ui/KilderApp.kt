package dev.mojoaar.kilder.ui

import androidx.annotation.StringRes
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.mojoaar.kilder.AppGraph
import dev.mojoaar.kilder.R
import dev.mojoaar.kilder.data.AppSettings
import dev.mojoaar.kilder.data.KilderRepository
import dev.mojoaar.kilder.data.clearLocalUserData
import dev.mojoaar.kilder.data.network.ApiException
import dev.mojoaar.kilder.data.network.KilderApi
import dev.mojoaar.kilder.data.network.MeDto
import dev.mojoaar.kilder.ui.theme.KilderTheme
import dev.mojoaar.kilder.work.RefreshScheduler
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private enum class MainTab { FEED, SOURCES, SETTINGS }

@Composable
fun KilderApp(graph: AppGraph) {
    val settings by graph.settingsRepository.settings.collectAsStateWithLifecycle(initialValue = null)
    val current = settings
    if (current == null) {
        KilderTheme(AppSettings()) {
            LoadingScreen()
        }
        return
    }
    KilderTheme(current) {
        val origin = current.instanceUrl
        if (origin == null) {
            OnboardingScreen(
                probe = graph.probe,
                onConnected = { normalized -> graph.settingsRepository.setInstanceUrl(normalized) }
            )
        } else {
            RemoteSession(graph, origin, current)
        }
    }
}

@Composable
private fun RemoteSession(graph: AppGraph, origin: String, settings: AppSettings) {
    val api = remember(origin) { graph.api(origin) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var session by remember(origin) { mutableStateOf<SessionStatus?>(null) }
    var account by remember(origin) { mutableStateOf<MeDto?>(null) }
    var sessionResetError by remember(origin) { mutableStateOf(false) }
    var attempt by remember(origin) { mutableIntStateOf(0) }

    fun changeInstance() {
        scope.launch {
            graph.secretStore.clear()
            clearLocalUserData(graph.cacheStore, context.filesDir)
            graph.settingsRepository.setInstanceUrl(null)
            WidgetUpdater.updateAll(context)
        }
    }

    LaunchedEffect(origin, attempt) {
        session = null
        val token = graph.secretStore.get()
        sessionResetError = token == null && graph.secretStore.hadReadError()
        if (token == null) {
            account = null
            session = SessionStatus.SIGNED_OUT
        } else {
            val fetchResult = try {
                val fetched = api.me()
                graph.cacheStore.writeAccount(fetched)
                AccountFetchResult.Success(fetched)
            } catch (error: CancellationException) {
                throw error
            } catch (error: ApiException) {
                if (error.status == 401) AccountFetchResult.Unauthorized else AccountFetchResult.Failed
            } catch (error: Exception) {
                AccountFetchResult.Failed
            }
            val resolution = resolveSession(
                hasToken = true,
                fetchResult = fetchResult,
                cachedAccount = graph.cacheStore.readAccount()
            )
            if (fetchResult is AccountFetchResult.Unauthorized) {
                graph.secretStore.clear()
                clearLocalUserData(graph.cacheStore, context.filesDir)
                WidgetUpdater.updateAll(context)
            }
            account = resolution.account
            session = resolution.status
        }
    }

    when (session) {
        null -> LoadingScreen()
        SessionStatus.ERROR -> RetryScreen(onRetry = { attempt++ })
        SessionStatus.SIGNED_OUT -> SignInScreen(
            api = api,
            origin = origin,
            sessionResetError = sessionResetError,
            onSignedIn = {
                sessionResetError = false
                RefreshScheduler.schedule(context)
                RefreshScheduler.refreshNow(context)
                attempt++
            },
            onChangeInstance = { changeInstance() }
        )
        SessionStatus.SIGNED_IN -> {
            val me = account
            if (me == null) {
                RetryScreen(onRetry = { attempt++ })
            } else {
                MainScreen(
                    graph = graph,
                    api = api,
                    origin = origin,
                    settings = settings,
                    account = me,
                    onSignedOut = {
                        account = null
                        clearLocalUserData(graph.cacheStore, context.filesDir)
                        WidgetUpdater.updateAll(context)
                        session = SessionStatus.SIGNED_OUT
                        RefreshScheduler.schedule(context)
                    },
                    onChangeInstance = { changeInstance() }
                )
            }
        }
    }
}

@Composable
private fun LoadingScreen() {
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator()
    }
}

@Composable
private fun RetryScreen(onRetry: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            text = stringResource(R.string.session_error_title),
            style = MaterialTheme.typography.titleLarge
        )
        Text(
            text = stringResource(R.string.session_error_body),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
        Button(onClick = onRetry) {
            Text(stringResource(R.string.retry))
        }
    }
}

@Composable
private fun MainScreen(
    graph: AppGraph,
    api: KilderApi,
    origin: String,
    settings: AppSettings,
    account: MeDto,
    onSignedOut: () -> Unit,
    onChangeInstance: () -> Unit
) {
    var tab by rememberSaveable { mutableStateOf(MainTab.FEED) }
    var bottomBarVisible by rememberSaveable { mutableStateOf(true) }
    var signingOut by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val saveableStateHolder = rememberSaveableStateHolder()
    val repository = remember(api) { KilderRepository(api, graph.cacheStore) }
    val accountKey = "$origin:${account.id}"
    val openUrl: (String) -> Boolean = { url ->
        openArticleUrl(context, url, settings.openInAppBrowser)
    }

    LaunchedEffect(tab) {
        bottomBarVisible = true
    }

    Scaffold(
        bottomBar = {
            AnimatedVisibility(
                visible = tab != MainTab.FEED || bottomBarVisible,
                enter = slideInVertically { it },
                exit = slideOutVertically { it }
            ) {
                CompactBottomBar(
                    tab = tab,
                    onSelect = {
                        tab = it
                        bottomBarVisible = true
                    }
                )
            }
        }
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            saveableStateHolder.SaveableStateProvider(tab) {
                when (tab) {
                    MainTab.FEED -> FeedScreen(
                        repository = repository,
                        settings = settings,
                        imageStore = graph.imageStore,
                        origin = origin,
                        accountKey = accountKey,
                        onOpenUrl = openUrl,
                        onOpenSources = { tab = MainTab.SOURCES },
                        onBottomBarVisibilityChange = { bottomBarVisible = it }
                    )
                    MainTab.SOURCES -> SourcesScreen(
                        repository = repository,
                        accountKey = accountKey
                    )
                    MainTab.SETTINGS -> SettingsScreen(
                        account = account,
                        origin = origin,
                        settings = settings,
                        settingsRepository = graph.settingsRepository,
                        imageStore = graph.imageStore,
                        signingOut = signingOut,
                        onSignOut = {
                            signingOut = true
                            scope.launch {
                                try {
                                    api.signOut()
                                } catch (error: CancellationException) {
                                    throw error
                                } catch (error: Exception) {
                                    graph.secretStore.clear()
                                } finally {
                                    signingOut = false
                                }
                                onSignedOut()
                            }
                        },
                        onChangeInstance = {
                            signingOut = true
                            scope.launch {
                                try {
                                    api.signOut()
                                } catch (error: CancellationException) {
                                    throw error
                                } catch (error: Exception) {
                                    graph.secretStore.clear()
                                } finally {
                                    signingOut = false
                                }
                                onChangeInstance()
                            }
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun CompactBottomBar(tab: MainTab, onSelect: (MainTab) -> Unit) {
    Surface(tonalElevation = 3.dp) {
        Row(
            modifier = Modifier.fillMaxWidth().navigationBarsPadding().height(52.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            MainTab.entries.forEach { item ->
                val selected = tab == item
                val label = stringResource(
                    when (item) {
                        MainTab.FEED -> R.string.main_tab_feed
                        MainTab.SOURCES -> R.string.main_tab_sources
                        MainTab.SETTINGS -> R.string.main_tab_settings
                    }
                )
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .selectable(
                            selected = selected,
                            onClick = { onSelect(item) },
                            role = Role.Tab
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = label,
                        style = MaterialTheme.typography.labelLarge,
                        color = if (selected) {
                            MaterialTheme.colorScheme.primary
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal
                    )
                }
            }
        }
    }
}

@Composable
internal fun ButtonContent(busy: Boolean, @StringRes textRes: Int) {
    if (busy) {
        CircularProgressIndicator(
            modifier = Modifier.size(18.dp),
            strokeWidth = 2.dp,
            color = MaterialTheme.colorScheme.onPrimary
        )
    } else {
        Text(stringResource(textRes))
    }
}
