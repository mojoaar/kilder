package dev.mojoaar.kilder.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SheetState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusManager
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import dev.mojoaar.kilder.R

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun FeedFilterSheet(
    sheetState: SheetState,
    focusRequester: FocusRequester,
    focusManager: FocusManager,
    searchText: String,
    onSearchTextChange: (String) -> Unit,
    filters: FeedFilters,
    onFiltersChange: (FeedFilters) -> Unit,
    sourceOptions: List<Pair<String, String>>,
    selectedSourceLabel: String?,
    tagOptions: List<String>,
    hasSubscriptions: Boolean,
    onClear: () -> Unit,
    onDismiss: () -> Unit,
    onOpenSources: () -> Unit
) {
    var sourceExpanded by remember { mutableStateOf(false) }
    var tagExpanded by remember { mutableStateOf(false) }

    ModalBottomSheet(
        onDismissRequest = {
            focusManager.clearFocus()
            onDismiss()
        },
        sheetState = sheetState,
        modifier = Modifier.imePadding()
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(start = 16.dp, end = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = stringResource(R.string.feed_filters_title),
                style = MaterialTheme.typography.titleLarge
            )
            OutlinedTextField(
                value = searchText,
                onValueChange = onSearchTextChange,
                modifier = Modifier.fillMaxWidth().focusRequester(focusRequester),
                label = { Text(stringResource(R.string.feed_search_label)) },
                placeholder = { Text(stringResource(R.string.feed_search_placeholder)) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(
                    onSearch = {
                        onFiltersChange(filters.copy(q = searchText))
                        focusManager.clearFocus()
                    }
                )
            )
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box {
                    FilterChip(
                        selected = filters.source != null,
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
                                onFiltersChange(filters.copy(source = null))
                            }
                        )
                        sourceOptions.forEach { (key, name) ->
                            DropdownMenuItem(
                                text = { Text(name) },
                                onClick = {
                                    sourceExpanded = false
                                    onFiltersChange(filters.copy(source = key))
                                }
                            )
                        }
                        if (!hasSubscriptions) {
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.main_tab_sources)) },
                                onClick = {
                                    sourceExpanded = false
                                    onDismiss()
                                    onOpenSources()
                                }
                            )
                        }
                    }
                }
                Box {
                    FilterChip(
                        selected = filters.tag != null,
                        onClick = { tagExpanded = true },
                        label = { Text(filters.tag ?: stringResource(R.string.feed_filter_tag)) }
                    )
                    DropdownMenu(
                        expanded = tagExpanded,
                        onDismissRequest = { tagExpanded = false }
                    ) {
                        DropdownMenuItem(
                            text = { Text(stringResource(R.string.feed_filter_all_tags)) },
                            onClick = {
                                tagExpanded = false
                                onFiltersChange(filters.copy(tag = null))
                            }
                        )
                        tagOptions.forEach { tag ->
                            DropdownMenuItem(
                                text = { Text(tag) },
                                onClick = {
                                    tagExpanded = false
                                    onFiltersChange(filters.copy(tag = tag))
                                }
                            )
                        }
                    }
                }
                FilterChip(
                    selected = filters.unread,
                    onClick = { onFiltersChange(filters.copy(unread = !filters.unread)) },
                    label = { Text(stringResource(R.string.feed_filter_unread)) }
                )
                FilterChip(
                    selected = filters.saved,
                    onClick = { onFiltersChange(filters.copy(saved = !filters.saved)) },
                    label = { Text(stringResource(R.string.feed_filter_saved)) }
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically
            ) {
                TextButton(onClick = onClear) {
                    Text(stringResource(R.string.feed_filter_clear))
                }
                Button(
                    onClick = {
                        focusManager.clearFocus()
                        onDismiss()
                    }
                ) {
                    Text(stringResource(R.string.feed_filter_done))
                }
            }
        }
    }
}
