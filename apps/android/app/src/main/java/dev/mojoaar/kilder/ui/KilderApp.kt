package dev.mojoaar.kilder.ui

import android.content.Intent
import android.net.Uri
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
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
import dev.mojoaar.kilder.data.network.ApiException
import dev.mojoaar.kilder.data.network.KilderApi
import dev.mojoaar.kilder.ui.theme.KilderTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch

private enum class SessionState { CHECKING, ERROR, SIGNED_OUT, SIGNED_IN }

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
    var session by remember(origin) { mutableStateOf(SessionState.CHECKING) }
    var attempt by remember(origin) { mutableIntStateOf(0) }

    LaunchedEffect(origin, attempt) {
        session = SessionState.CHECKING
        val token = graph.secretStore.get()
        session = if (token == null) {
            SessionState.SIGNED_OUT
        } else {
            try {
                api.me()
                SessionState.SIGNED_IN
            } catch (error: CancellationException) {
                throw error
            } catch (error: ApiException) {
                if (error.status == 401) {
                    graph.secretStore.clear()
                    SessionState.SIGNED_OUT
                } else {
                    SessionState.ERROR
                }
            } catch (error: Exception) {
                SessionState.ERROR
            }
        }
    }

    when (session) {
        SessionState.CHECKING -> LoadingScreen()
        SessionState.ERROR -> RetryScreen(onRetry = { attempt++ })
        SessionState.SIGNED_OUT -> SignInScreen(
            api = api,
            origin = origin,
            onSignedIn = { session = SessionState.SIGNED_IN }
        )
        SessionState.SIGNED_IN -> MainScreen(
            graph = graph,
            api = api,
            origin = origin,
            settings = settings,
            onSignedOut = { session = SessionState.SIGNED_OUT }
        )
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
    onSignedOut: () -> Unit
) {
    var tab by rememberSaveable { mutableStateOf(MainTab.FEED) }
    var signingOut by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val repository = remember(api) { KilderRepository(api, graph.cacheStore) }
    val openUrl: (String) -> Boolean = { url ->
        try {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            true
        } catch (error: Exception) {
            false
        }
    }

    Scaffold(
        bottomBar = {
            NavigationBar {
                MainTab.entries.forEach { item ->
                    val label = stringResource(
                        when (item) {
                            MainTab.FEED -> R.string.main_tab_feed
                            MainTab.SOURCES -> R.string.main_tab_sources
                            MainTab.SETTINGS -> R.string.main_tab_settings
                        }
                    )
                    NavigationBarItem(
                        selected = tab == item,
                        onClick = { tab = item },
                        icon = { Text(label) }
                    )
                }
            }
        }
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            when (tab) {
                MainTab.FEED -> FeedScreen(
                    repository = repository,
                    settings = settings,
                    imageStore = graph.imageStore,
                    origin = origin,
                    onOpenUrl = openUrl,
                    onOpenSources = { tab = MainTab.SOURCES }
                )
                MainTab.SOURCES -> PlaceholderTab(stringResource(R.string.main_placeholder_sources))
                MainTab.SETTINGS -> SettingsStub(
                    origin = origin,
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
                    }
                )
            }
        }
    }
}

@Composable
private fun PlaceholderTab(text: String) {
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Text(text = text, style = MaterialTheme.typography.titleMedium)
    }
}

@Composable
private fun SettingsStub(origin: String, signingOut: Boolean, onSignOut: () -> Unit) {
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text(
            text = stringResource(R.string.main_placeholder_settings),
            style = MaterialTheme.typography.titleLarge
        )
        Text(text = stringResource(R.string.settings_instance_label, origin))
        Button(enabled = !signingOut, onClick = onSignOut) {
            ButtonContent(busy = signingOut, textRes = R.string.settings_sign_out)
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
