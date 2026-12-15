package com.audiooo.phone.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.audiooo.phone.model.AppThemeMode
import com.audiooo.phone.model.DOWNLOADS_PLAYLIST_ID
import com.audiooo.phone.model.FeedTab
import com.audiooo.phone.model.OrderMode
import com.audiooo.phone.model.PlaybackSourceMode
import com.audiooo.phone.model.Playlist
import com.audiooo.phone.model.Track
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
@Composable
fun AudioooScreen(viewModel: PlayerViewModel) {
    val state by viewModel.ui.collectAsState()
    val colors = remember(state.themeMode) { colorsFor(state.themeMode) }
    var dragAccum by remember { mutableFloatStateOf(0f) }
    var playlistToDelete by remember { mutableStateOf<Playlist?>(null) }
    val listState = rememberLazyListState()

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(colors.bgTop, colors.bgBase)))
            .statusBarsPadding()
            .pointerInput(state.isSearchOpen) {
                detectHorizontalDragGestures(
                    onDragStart = { dragAccum = 0f },
                    onHorizontalDrag = { _, dragAmount -> dragAccum += dragAmount },
                    onDragEnd = {
                        if (dragAccum < -130f && !state.isSearchOpen) {
                            viewModel.openSearch(true)
                        } else if (dragAccum > 130f && state.isSearchOpen) {
                            viewModel.openSearch(false)
                        }
                        dragAccum = 0f
                    }
                )
            }
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Minimal Top Bar (Source Indicator, Theme switcher & Settings)
            MinimalTopBar(
                state = state,
                colors = colors,
                onToggleMode = { viewModel.switchToRadioMode() },
                onOpenSettings = { viewModel.openSettings(true) },
                onToggleTheme = { viewModel.toggleTheme() }
            )

            // Seamless Single-Page Spotify Scroll (Player + Similar / Queue / Downloads / Playlists)
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 36.dp)
            ) {
                item(key = "player_deck") {
                    PlayerDeckSection(
                        state = state,
                        colors = colors,
                        viewModel = viewModel
                    )
                }

                stickyHeader(key = "feed_tabs") {
                    FeedTabHeader(
                        state = state,
                        colors = colors,
                        onSelectTab = { viewModel.setFeedTab(it) }
                    )
                }

                when (state.activeFeedTab) {
                    FeedTab.SIMILAR -> {
                        if (state.similarTracks.isEmpty()) {
                            item {
                                Text(
                                    text = "Loading tracks...",
                                    color = colors.textMuted,
                                    fontSize = 13.sp,
                                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 18.dp)
                                )
                            }
                        } else {
                            items(state.similarTracks, key = { "sim_${it.id}" }) { track ->
                                val isDl = state.downloadedTracks.any { it.id == track.id }
                                val dlProg = state.downloadingIds[track.id]
                                MinimalSongRow(
                                    track = track,
                                    isCurrent = track.id == state.currentTrack?.id,
                                    isDownloaded = isDl,
                                    downloadProgress = dlProg,
                                    colors = colors,
                                    onCancelDownload = { viewModel.cancelDownload(track.id) },
                                    onClick = { viewModel.selectTrackForAction(track) }
                                )
                            }
                        }
                    }

                    FeedTab.QUEUE -> {
                        if (state.queue.isEmpty()) {
                            item {
                                Text(
                                    text = "Queue is empty. Tap any song to queue or play it.",
                                    color = colors.textMuted,
                                    fontSize = 13.sp,
                                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 18.dp)
                                )
                            }
                        } else {
                            if (state.queue.size > 1) {
                                item(key = "queue_actions") {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 18.dp, vertical = 4.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = "Saved automatically across restarts",
                                            color = colors.textMuted,
                                            fontSize = 11.sp,
                                            fontFamily = FontFamily.Monospace
                                        )
                                        Text(
                                            text = "Clear Up-Next",
                                            color = colors.neonPink,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier
                                                .clickable { viewModel.clearQueueKeepingCurrent() }
                                                .padding(4.dp)
                                        )
                                    }
                                }
                            }
                            itemsIndexed(state.queue, key = { idx, t -> "${t.id}_$idx" }) { index, track ->
                                QueueSongRow(
                                    index = index,
                                    track = track,
                                    isCurrent = index == state.queueIndex,
                                    isDownloaded = state.downloadedTracks.any { it.id == track.id },
                                    colors = colors,
                                    onClick = {
                                        viewModel.playFromQueue(index)
                                    },
                                    onMoveUp = { viewModel.moveQueueItem(index, -1) },
                                    onMoveDown = { viewModel.moveQueueItem(index, 1) },
                                    onRemove = { viewModel.removeFromQueue(index) }
                                )
                            }
                        }
                    }

                    FeedTab.PLAYLISTS -> {
                        item(key = "new_playlist_row") {
                            CreatePlaylistRow(
                                colors = colors,
                                onCreate = { viewModel.createPlaylist(it) }
                            )
                        }
                        items(state.playlists, key = { it.id }) { pl ->
                            val expanded = state.expandedPlaylistId == pl.id
                            PlaylistCard(
                                playlist = pl,
                                isActive = pl.id == state.activePlaylistId,
                                isExpanded = expanded,
                                currentTrackId = state.currentTrack?.id,
                                downloadingIds = if (pl.isDownloadsFolder) state.downloadingIds else emptyMap(),
                                allKnownTracks = state.similarTracks + state.searchResults + listOfNotNull(state.currentTrack),
                                colors = colors,
                                onToggleExpand = { viewModel.togglePlaylistExpanded(pl.id) },
                                onPlayAll = { viewModel.startPlaylist(pl, 0) },
                                onDeletePlaylist = { playlistToDelete = pl },
                                onTrackClick = { idx -> viewModel.startPlaylist(pl, idx) },
                                onRemoveTrack = { trackId -> viewModel.removeTrackFromPlaylist(pl.id, trackId) },
                                onCancelDownload = { trackId -> viewModel.cancelDownload(trackId) },
                                onDeleteDownloads = { ids -> viewModel.deleteDownloadedTracks(ids) }
                            )
                        }
                    }
                }
            }
        }

        // Settings & Listening Stats Overlay
        AnimatedVisibility(
            visible = state.isSettingsOpen,
            enter = slideInVertically { it } + fadeIn(),
            exit = slideOutVertically { it } + fadeOut()
        ) {
            SettingsOverlayScreen(
                state = state,
                colors = colors,
                onToggleAnalytics = { viewModel.setAnalyticsEnabled(it) },
                onSelectPrefetch = { viewModel.setPrefetchMinutes(it) },
                onSelectDoubleTap = { viewModel.setDoubleTapSeekSec(it) },
                onToggleSpillover = { viewModel.setPlaylistSpillover(it) },
                onToggleAutoSimilar = { viewModel.toggleAutoSimilar() },
                onToggleTheme = { viewModel.toggleTheme() },
                onSaveProfileId = { viewModel.setProfileId(it) },
                onSaveSyncConfig = { url, key ->
                    viewModel.setAnalyticsEndpoint(url)
                    viewModel.setAnalyticsSyncKey(key)
                    viewModel.syncAnalyticsNow()
                },
                onSyncNow = { viewModel.syncAnalyticsNow() },
                onResetMetrics = { viewModel.resetMetricsDb() },
                onClose = { viewModel.openSettings(false) }
            )
        }

        // Swipe-Left Search Overlay (Session Preserved)
        AnimatedVisibility(
            visible = state.isSearchOpen,
            enter = slideInHorizontally { it } + fadeIn(),
            exit = slideOutHorizontally { it } + fadeOut()
        ) {
            SearchOverlayScreen(
                state = state,
                colors = colors,
                onSearch = { viewModel.searchYouTube(it) },
                onTrackTap = { viewModel.selectTrackForAction(it) },
                onCancelDownload = { viewModel.cancelDownload(it) },
                onClose = { viewModel.openSearch(false) }
            )
        }

        // Neko AI Cyber-Cat Overlay
        AnimatedVisibility(
            visible = state.isAiOpen,
            enter = slideInVertically { it } + fadeIn(),
            exit = slideOutVertically { it } + fadeOut()
        ) {
            NekoAiOverlayScreen(
                state = state,
                colors = colors,
                onSend = { viewModel.sendNekoPrompt(it) },
                onClose = { viewModel.openAi(false) }
            )
        }

        // Minimal Song Action Sheet (Asks Play Now / Queue / + Playlist / Save / Delete Offline)
        state.selectedTrackForAction?.let { selected ->
            val alreadyDownloaded = state.downloadedTracks.any { it.id == selected.id }
            ModalBottomSheet(
                onDismissRequest = { viewModel.selectTrackForAction(null) },
                containerColor = colors.surface,
                contentColor = colors.textPrimary
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 8.dp)
                        .padding(bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        TrackThumbnail(
                            url = selected.thumbnailUrl,
                            size = 50.dp,
                            colors = colors
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = selected.title,
                                color = colors.textPrimary,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                            Text(
                                text = "${selected.artist} • ${formatTime(selected.durationSec * 1000L)}",
                                color = colors.textMuted,
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis
                            )
                        }
                    }

                    Spacer(modifier = Modifier.height(4.dp))

                    ActionSheetButton("▶  Play Now", colors.neonPink, colors) {
                        viewModel.selectTrackForAction(null)
                        viewModel.playTrack(selected)
                    }
                    ActionSheetButton("+  Add to Queue", colors.neonBlue, colors) {
                        viewModel.selectTrackForAction(null)
                        viewModel.addToQueue(selected)
                    }
                    ActionSheetButton("☰  Add to Playlist", colors.neonYellow, colors) {
                        viewModel.selectTrackForAction(null)
                        viewModel.openPlaylistPickerFor(selected)
                    }
                    val isDownloadingSelected = state.downloadingIds.containsKey(selected.id)
                    if (alreadyDownloaded) {
                        ActionSheetButton("✕  Delete Offline File", colors.neonPink, colors) {
                            viewModel.selectTrackForAction(null)
                            viewModel.deleteDownloadedTrack(selected)
                        }
                    } else if (isDownloadingSelected) {
                        ActionSheetButton("✕  Cancel Download", colors.neonPink, colors) {
                            viewModel.selectTrackForAction(null)
                            viewModel.cancelDownload(selected.id)
                        }
                    } else {
                        ActionSheetButton("↓  Download to Download/Audiooo", colors.neonGreen, colors) {
                            viewModel.selectTrackForAction(null)
                            viewModel.downloadCurrentOrTrack(selected)
                        }
                    }
                }
            }
        }

        // Playlist Picker Sheet
        state.trackForPlaylistPicker?.let { trackToAdd ->
            ModalBottomSheet(
                onDismissRequest = { viewModel.openPlaylistPickerFor(null) },
                containerColor = colors.surface,
                contentColor = colors.textPrimary
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 20.dp, vertical = 10.dp)
                        .padding(bottom = 24.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "Add \"${trackToAdd.title}\" to Playlist",
                        color = colors.textPrimary,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    state.playlists
                        .filter { !it.isDownloadsFolder && it.id != DOWNLOADS_PLAYLIST_ID }
                        .forEach { pl ->
                            ActionSheetButton("${pl.name} (${pl.tracks.size})", colors.neonPink, colors) {
                                viewModel.addTrackToPlaylist(trackToAdd, pl.id)
                            }
                        }
                }
            }
        }

        // Playlist Delete Confirmation Dialog
        playlistToDelete?.let { pl ->
            AlertDialog(
                onDismissRequest = { playlistToDelete = null },
                containerColor = colors.surface,
                titleContentColor = colors.textPrimary,
                textContentColor = colors.textMuted,
                title = { Text("Delete \"${pl.name}\"?") },
                text = { Text("This deletes the playlist (${pl.tracks.size} tracks). Downloaded offline files remain untouched.") },
                confirmButton = {
                    TextButton(onClick = {
                        viewModel.deletePlaylist(pl.id)
                        playlistToDelete = null
                    }) {
                        Text("Delete", color = colors.neonPink, fontWeight = FontWeight.Bold)
                    }
                },
                dismissButton = {
                    TextButton(onClick = { playlistToDelete = null }) {
                        Text("Cancel", color = colors.textPrimary)
                    }
                }
            )
        }

        // Subtle Floating Toast
        state.toastMessage?.let { msg ->
            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 52.dp)
                    .clip(CircleShape)
                    .background(colors.surfaceElevated)
                    .border(1.dp, colors.border, CircleShape)
                    .clickable { viewModel.dismissToast() }
                    .padding(horizontal = 16.dp, vertical = 7.dp)
            ) {
                Text(
                    text = msg,
                    color = colors.textPrimary,
                    fontSize = 12.sp,
                    fontFamily = FontFamily.Monospace
                )
            }
        }
    }
}

@Composable
private fun MinimalTopBar(
    state: PlayerUiState,
    colors: AudioooColors,
    onToggleMode: () -> Unit,
    onOpenSettings: () -> Unit,
    onToggleTheme: () -> Unit
) {
    val sourceLabel = when (state.playbackSourceMode) {
        PlaybackSourceMode.PLAYLIST -> {
            val pl = state.activePlaylistId?.let { id -> state.playlists.firstOrNull { it.id == id } }
            "PLAYLIST // ${pl?.name ?: "MIX"}"
        }
        PlaybackSourceMode.QUEUE -> {
            val left = (state.queue.size - 1 - state.queueIndex).coerceAtLeast(0)
            "QUEUE // $left UP NEXT"
        }
        PlaybackSourceMode.RADIO -> "RADIO // SIMILAR"
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = "▾ $sourceLabel",
            color = colors.textMuted,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace,
            modifier = Modifier
                .weight(1f)
                .clickable { onToggleMode() },
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )

        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(colors.surface)
                    .border(1.dp, colors.border, CircleShape)
                    .clickable { onToggleTheme() }
                    .padding(horizontal = 10.dp, vertical = 5.dp)
            ) {
                Text(
                    text = if (state.themeMode == AppThemeMode.CYBER) "◐ CYBER" else "◐ SPOTIFY",
                    color = colors.textPrimary,
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace
                )
            }

            Box(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(colors.surface)
                    .border(1.dp, colors.border, CircleShape)
                    .clickable { onOpenSettings() }
                    .padding(horizontal = 9.dp, vertical = 5.dp)
            ) {
                Text(
                    text = "⚙",
                    color = colors.neonYellow,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}

@Composable
private fun PlayerDeckSection(
    state: PlayerUiState,
    colors: AudioooColors,
    viewModel: PlayerViewModel
) {
    val track = state.currentTrack
    val isCurrentDownloaded = track != null && state.downloadedTracks.any { it.id == track.id }
    val currentDownloadProgress = track?.let { state.downloadingIds[it.id] }
    val haptic = LocalHapticFeedback.current
    var seekPulseSide by remember { mutableStateOf<Int?>(null) }
    var seekPulseTrigger by remember { mutableIntStateOf(0) }

    LaunchedEffect(seekPulseTrigger) {
        if (seekPulseTrigger > 0) {
            delay(650L)
            seekPulseSide = null
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 6.dp)
    ) {
        // 1. Hero YouTube Poster + Slim Vertical Volume Rail (No Fake Equalizer Bars!)
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .height(220.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(colors.surface)
                    .border(1.dp, colors.border, RoundedCornerShape(16.dp))
                    .pointerInput(track?.id, state.doubleTapSeekSec) {
                        detectTapGestures(
                            onDoubleTap = { offset ->
                                val sec = state.doubleTapSeekSec
                                if (sec <= 0) return@detectTapGestures
                                val isLeft = offset.x < (size.width / 2f)
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                viewModel.seekBy(if (isLeft) -sec * 1000L else sec * 1000L)
                                seekPulseSide = if (isLeft) -1 else 1
                                seekPulseTrigger++
                            }
                        )
                    }
            ) {
                AsyncImage(
                    model = track?.thumbnailUrl,
                    contentDescription = track?.title ?: "Track Poster",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
                seekPulseSide?.let { side ->
                    val pulseSec = state.doubleTapSeekSec.coerceAtLeast(10)
                    Box(
                        modifier = Modifier
                            .align(if (side < 0) Alignment.CenterStart else Alignment.CenterEnd)
                            .padding(horizontal = 24.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.72f))
                            .border(1.dp, if (side < 0) colors.neonPink else colors.neonBlue, CircleShape)
                            .padding(horizontal = 14.dp, vertical = 8.dp)
                    ) {
                        Text(
                            text = if (side < 0) "↺ ${pulseSec}s" else "${pulseSec}s ↻",
                            color = Color.White,
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Bold,
                            fontFamily = FontFamily.Monospace
                        )
                    }
                }
                if (state.isBuffering) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(Color.Black.copy(alpha = 0.45f)),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(
                            color = colors.neonPink,
                            strokeWidth = 2.5.dp,
                            modifier = Modifier.size(30.dp)
                        )
                    }
                }
            }

            VerticalVolumeSlider(
                value = state.volumePercent,
                onValueChange = { viewModel.setVolume(it) },
                colors = colors,
                modifier = Modifier.height(216.dp)
            )
        }

        Spacer(modifier = Modifier.height(20.dp))

        // 2. Title + Artist + Minimal + / ↓ Icon Circles
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = track?.title ?: "Tap Search or Wait for Feed",
                    color = colors.textPrimary,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.ExtraBold,
                    fontStyle = if (colors.isCyber) FontStyle.Italic else FontStyle.Normal,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    text = if (isCurrentDownloaded) "${track?.artist ?: ""} • Offline" else track?.artist ?: "On-Device YouTube Audio",
                    color = if (isCurrentDownloaded) colors.neonGreen else colors.textMuted,
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            CircleActionIcon(text = "+", colors = colors) {
                track?.let { viewModel.openPlaylistPickerFor(it) }
            }

            // Download circle with live progress ring + 1-tap cancel or ✓ indicator
            Box(
                modifier = Modifier
                    .size(36.dp)
                    .clip(CircleShape)
                    .background(colors.surface)
                    .border(
                        1.dp,
                        when {
                            currentDownloadProgress != null -> colors.neonPink
                            isCurrentDownloaded -> colors.neonGreen
                            else -> colors.border
                        },
                        CircleShape
                    )
                    .clickable {
                        if (currentDownloadProgress != null && track != null) {
                            viewModel.cancelDownload(track.id)
                        } else {
                            viewModel.downloadCurrentOrTrack()
                        }
                    },
                contentAlignment = Alignment.Center
            ) {
                if (currentDownloadProgress != null) {
                    CircularProgressIndicator(
                        progress = { currentDownloadProgress },
                        color = colors.neonPink,
                        strokeWidth = 2.dp,
                        modifier = Modifier.size(28.dp)
                    )
                    Text(
                        text = "✕",
                        color = colors.neonPink,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                } else {
                    Text(
                        text = if (isCurrentDownloaded) "✓" else "↓",
                        color = colors.neonGreen,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        // 3. Smooth Seek Bar (commits seekTo cleanly on release without audio stutter)
        val duration = state.durationMs.coerceAtLeast(track?.durationSec?.times(1000L) ?: 1L)
        var isScrubbing by remember(track?.id) { mutableStateOf(false) }
        var scrubPosition by remember(track?.id) { mutableFloatStateOf(0f) }
        val displayedPos = if (isScrubbing) scrubPosition else state.positionMs.coerceIn(0L, duration).toFloat()

        Slider(
            value = displayedPos,
            onValueChange = {
                isScrubbing = true
                scrubPosition = it
            },
            onValueChangeFinished = {
                viewModel.seekTo(scrubPosition.toLong())
                isScrubbing = false
            },
            valueRange = 0f..duration.toFloat().coerceAtLeast(1f),
            colors = SliderDefaults.colors(
                thumbColor = if (colors.isCyber) colors.neonBlue else Color.White,
                activeTrackColor = colors.neonPink,
                inactiveTrackColor = colors.surfaceElevated
            ),
            modifier = Modifier.fillMaxWidth()
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = formatTime(displayedPos.toLong()),
                color = colors.textMuted,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
            Text(
                text = formatTime(duration),
                color = colors.textMuted,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
        }

        Spacer(modifier = Modifier.height(14.dp))

        // 4. Clean Icon-Only Playback Row
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = if (state.orderMode == OrderMode.RANDOM) "🔀" else "⇄",
                color = if (state.orderMode == OrderMode.RANDOM) colors.neonYellow else colors.textMuted,
                fontSize = 19.sp,
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable { viewModel.toggleOrderMode() }
                    .padding(10.dp)
            )
            Text(
                text = "⏮",
                color = colors.textPrimary,
                fontSize = 24.sp,
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable { viewModel.previousTrack() }
                    .padding(10.dp)
            )
            Box(
                modifier = Modifier
                    .size(62.dp)
                    .clip(CircleShape)
                    .background(colors.playBg)
                    .clickable { viewModel.togglePlayPause() },
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = if (state.isPlaying) "❚❚" else "▶",
                    color = colors.playIcon,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Black
                )
            }
            Text(
                text = "⏭",
                color = colors.textPrimary,
                fontSize = 24.sp,
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable { viewModel.nextTrack() }
                    .padding(10.dp)
            )
            Text(
                text = "↻",
                color = if (state.isLoop) colors.neonBlue else colors.textMuted,
                fontSize = 20.sp,
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable { viewModel.toggleLoop() }
                    .padding(10.dp)
            )
        }

        Spacer(modifier = Modifier.height(20.dp))

        // 5. Single Slim 4-Pill Utility + Search + Neko AI Bar
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            MinimalPill(
                text = "${state.speed}x",
                textColor = colors.neonYellow,
                colors = colors,
                onClick = { viewModel.cycleSpeed() }
            )
            val inPlaylistMode = state.playbackSourceMode == PlaybackSourceMode.PLAYLIST && state.activePlaylistId != null
            val inQueueMode = state.playbackSourceMode == PlaybackSourceMode.QUEUE
            MinimalPill(
                text = when {
                    inPlaylistMode && state.playlistSpilloverToSimilar -> "∞ List→Sim"
                    inPlaylistMode -> "∞ Playlist"
                    inQueueMode -> "∞ Queue→Sim"
                    state.autoNextSimilar -> "∞ Similar"
                    else -> "∞ Off"
                },
                textColor = when {
                    inPlaylistMode -> colors.neonYellow
                    inQueueMode || state.autoNextSimilar -> colors.neonGreen
                    else -> colors.textMuted
                },
                colors = colors,
                onClick = {
                    if (inPlaylistMode) {
                        viewModel.setPlaylistSpillover(!state.playlistSpilloverToSimilar)
                    } else {
                        viewModel.toggleAutoSimilar()
                    }
                }
            )
            Box(
                modifier = Modifier
                    .weight(1f)
                    .clip(CircleShape)
                    .background(colors.surface)
                    .border(1.dp, colors.border, CircleShape)
                    .clickable { viewModel.openSearch(true) }
                    .padding(vertical = 9.dp),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = "⌕ Search",
                    color = colors.textPrimary,
                    fontSize = 12.sp,
                    fontFamily = FontFamily.Monospace
                )
            }
            Row(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(colors.surface)
                    .border(1.dp, colors.neonPink.copy(alpha = 0.55f), CircleShape)
                    .clickable { viewModel.openAi(true) }
                    .padding(horizontal = 12.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                NekoCatIcon(colors = colors, modifier = Modifier.size(20.dp))
                Text(
                    text = "Neko",
                    color = colors.textPrimary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )
            }
        }

        Spacer(modifier = Modifier.height(14.dp))
    }
}

@Composable
private fun FeedTabHeader(
    state: PlayerUiState,
    colors: AudioooColors,
    onSelectTab: (FeedTab) -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(colors.bgBase.copy(alpha = 0.96f))
            .padding(vertical = 10.dp)
    ) {
        Box(
            modifier = Modifier
                .align(Alignment.CenterHorizontally)
                .width(36.dp)
                .height(3.dp)
                .clip(CircleShape)
                .background(colors.border)
        )
        Spacer(modifier = Modifier.height(10.dp))
        LazyRow(
            contentPadding = PaddingValues(horizontal = 18.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            item {
                TabChip("Similar", state.activeFeedTab == FeedTab.SIMILAR, colors.neonPink, colors) {
                    onSelectTab(FeedTab.SIMILAR)
                }
            }
            item {
                TabChip("Queue (${state.queue.size})", state.activeFeedTab == FeedTab.QUEUE, colors.neonBlue, colors) {
                    onSelectTab(FeedTab.QUEUE)
                }
            }
            item {
                TabChip("Playlists", state.activeFeedTab == FeedTab.PLAYLISTS, colors.neonYellow, colors) {
                    onSelectTab(FeedTab.PLAYLISTS)
                }
            }
        }
    }
}

@Composable
private fun TrackThumbnail(
    url: String?,
    size: androidx.compose.ui.unit.Dp,
    colors: AudioooColors
) {
    AsyncImage(
        model = url,
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = Modifier
            .size(size)
            .clip(RoundedCornerShape(8.dp))
            .background(colors.surfaceElevated)
    )
}

@Composable
private fun MinimalSongRow(
    track: Track,
    isCurrent: Boolean,
    isDownloaded: Boolean,
    downloadProgress: Float?,
    colors: AudioooColors,
    onCancelDownload: () -> Unit,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.surface)
            .border(
                width = 1.dp,
                color = if (isCurrent) colors.neonPink.copy(alpha = 0.65f) else Color.Transparent,
                shape = RoundedCornerShape(12.dp)
            )
            .clickable { onClick() }
            .padding(horizontal = 10.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        TrackThumbnail(url = track.thumbnailUrl, size = 46.dp, colors = colors)

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = track.title,
                color = if (isCurrent) colors.neonPink else colors.textPrimary,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = if (isDownloaded) "${track.artist} • Offline ✓" else track.artist,
                color = if (isDownloaded) colors.neonGreen else colors.textMuted,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }

        if (downloadProgress != null) {
            Box(
                modifier = Modifier
                    .size(28.dp)
                    .clip(CircleShape)
                    .clickable { onCancelDownload() },
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator(
                    progress = { downloadProgress },
                    color = colors.neonPink,
                    strokeWidth = 2.dp,
                    modifier = Modifier.size(24.dp)
                )
                Text(
                    text = "✕",
                    color = colors.neonPink,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}

@Composable
private fun QueueSongRow(
    index: Int,
    track: Track,
    isCurrent: Boolean,
    isDownloaded: Boolean,
    colors: AudioooColors,
    onClick: () -> Unit,
    onMoveUp: () -> Unit,
    onMoveDown: () -> Unit,
    onRemove: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.surface)
            .border(
                1.dp,
                if (isCurrent) colors.neonBlue.copy(alpha = 0.7f) else Color.Transparent,
                RoundedCornerShape(12.dp)
            )
            .clickable { onClick() }
            .padding(horizontal = 10.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        TrackThumbnail(url = track.thumbnailUrl, size = 42.dp, colors = colors)

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = "${index + 1}. ${track.title}",
                color = if (isCurrent) colors.neonBlue else colors.textPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            val tag = when {
                isDownloaded -> " • Offline ✓"
                track.isCached -> " • Cached"
                else -> ""
            }
            Text(
                text = "${track.artist}$tag",
                color = if (isDownloaded) colors.neonGreen else colors.textMuted,
                fontSize = 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        Text("▲", color = colors.textMuted, fontSize = 14.sp, modifier = Modifier.clickable { onMoveUp() }.padding(6.dp))
        Text("▼", color = colors.textMuted, fontSize = 14.sp, modifier = Modifier.clickable { onMoveDown() }.padding(6.dp))
        Text("✕", color = colors.textMuted, fontSize = 13.sp, modifier = Modifier.clickable { onRemove() }.padding(6.dp))
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun DownloadedSongRow(
    track: Track,
    isCurrent: Boolean,
    isMultiSelectMode: Boolean,
    isSelected: Boolean,
    colors: AudioooColors,
    onClick: () -> Unit,
    onLongClick: () -> Unit
) {
    val sizeMb = if (track.fileSizeBytes > 0L) {
        " • %.1f MB".format(track.fileSizeBytes / (1024.0 * 1024.0))
    } else ""

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (isSelected) colors.surfaceElevated else colors.surface)
            .border(
                1.dp,
                when {
                    isSelected -> colors.neonPink
                    isCurrent -> colors.neonGreen.copy(alpha = 0.75f)
                    else -> Color.Transparent
                },
                RoundedCornerShape(12.dp)
            )
            .combinedClickable(
                onClick = onClick,
                onLongClick = onLongClick
            )
            .padding(horizontal = 10.dp, vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        TrackThumbnail(url = track.thumbnailUrl, size = 46.dp, colors = colors)

        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = track.title,
                color = if (isCurrent) colors.neonGreen else colors.textPrimary,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = "${track.artist}$sizeMb • Offline ✓",
                color = colors.neonGreen,
                fontSize = 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }

        if (isMultiSelectMode) {
            Box(
                modifier = Modifier
                    .size(22.dp)
                    .clip(CircleShape)
                    .background(if (isSelected) colors.neonPink else Color.Transparent)
                    .border(
                        1.5.dp,
                        if (isSelected) colors.neonPink else colors.textMuted,
                        CircleShape
                    ),
                contentAlignment = Alignment.Center
            ) {
                if (isSelected) {
                    Text(
                        text = "✓",
                        color = Color.White,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }
        }
    }
}

@Composable
private fun SettingsOverlayScreen(
    state: PlayerUiState,
    colors: AudioooColors,
    onToggleAnalytics: (Boolean) -> Unit,
    onSelectPrefetch: (Int) -> Unit,
    onSelectDoubleTap: (Int) -> Unit,
    onToggleSpillover: (Boolean) -> Unit,
    onToggleAutoSimilar: () -> Unit,
    onToggleTheme: () -> Unit,
    onSaveProfileId: (String) -> Unit,
    onSaveSyncConfig: (String, String) -> Unit,
    onSyncNow: () -> Unit,
    onResetMetrics: () -> Unit,
    onClose: () -> Unit
) {
    var profileInput by remember(state.profileId) { mutableStateOf(state.profileId) }
    var endpointInput by remember(state.analyticsEndpointUrl) { mutableStateOf(state.analyticsEndpointUrl) }
    var syncKeyInput by remember(state.analyticsSyncKey) { mutableStateOf(state.analyticsSyncKey) }
    var confirmReset by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgBase)
            .padding(horizontal = 18.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Settings", color = colors.textPrimary, fontSize = 18.sp, fontWeight = FontWeight.Bold)
            MinimalPill("Done", colors.textPrimary, colors) { onClose() }
        }

        Spacer(modifier = Modifier.height(12.dp))

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = PaddingValues(bottom = 28.dp)
        ) {
            item {
                SettingsSectionCard(title = "Cache & Playback", colors = colors) {
                    Text(
                        text = "Sliding Lookahead Window",
                        color = colors.textMuted,
                        fontSize = 12.sp
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(10 to "10m", 25 to "25m", 0 to "Full").forEach { (mins, label) ->
                            val selected = state.prefetchMinutes == mins
                            TabChip(
                                label = label,
                                selected = selected,
                                activeColor = colors.neonBlue,
                                colors = colors
                            ) { onSelectPrefetch(mins) }
                        }
                    }

                    Spacer(modifier = Modifier.height(12.dp))
                    Text(
                        text = "Poster Double-Tap Skip",
                        color = colors.textMuted,
                        fontSize = 12.sp
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf(0 to "Off", 10 to "10s", 15 to "15s", 30 to "30s").forEach { (sec, label) ->
                            TabChip(
                                label = label,
                                selected = state.doubleTapSeekSec == sec,
                                activeColor = colors.neonYellow,
                                colors = colors
                            ) { onSelectDoubleTap(sec) }
                        }
                    }

                    Spacer(modifier = Modifier.height(12.dp))
                    SettingsToggleRow(
                        label = "Playlist End → Similar",
                        valueText = if (state.playlistSpilloverToSimilar) "Spillover" else "Loop List",
                        accent = colors.neonYellow,
                        colors = colors
                    ) { onToggleSpillover(!state.playlistSpilloverToSimilar) }

                    Spacer(modifier = Modifier.height(8.dp))
                    SettingsToggleRow(
                        label = "Auto-Next Similar Radio",
                        valueText = if (state.autoNextSimilar) "ON" else "OFF",
                        accent = colors.neonGreen,
                        colors = colors
                    ) { onToggleAutoSimilar() }

                    Spacer(modifier = Modifier.height(8.dp))
                    SettingsToggleRow(
                        label = "Theme",
                        valueText = state.themeMode.name,
                        accent = colors.neonPink,
                        colors = colors
                    ) { onToggleTheme() }
                }
            }

            item {
                SettingsSectionCard(title = "Listening Database", colors = colors) {
                    SettingsToggleRow(
                        label = "Collect Listening Metrics",
                        valueText = if (state.analyticsEnabled) "ON" else "OFF",
                        accent = colors.neonGreen,
                        colors = colors
                    ) { onToggleAnalytics(!state.analyticsEnabled) }

                    Spacer(modifier = Modifier.height(10.dp))
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        OutlinedTextField(
                            value = profileInput,
                            onValueChange = { profileInput = it },
                            label = { Text("Profile ID", fontSize = 11.sp) },
                            singleLine = true,
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedTextColor = colors.textPrimary,
                                unfocusedTextColor = colors.textPrimary,
                                focusedBorderColor = colors.neonBlue,
                                unfocusedBorderColor = colors.border
                            ),
                            modifier = Modifier.weight(1f)
                        )
                        MinimalPill("Save", colors.neonBlue, colors) {
                            onSaveProfileId(profileInput)
                        }
                    }

                    Spacer(modifier = Modifier.height(12.dp))
                    val m = state.metricsSummary
                    val mins = m.totalListenSec / 60L
                    Text(
                        text = "${m.totalPlays} plays • ${m.totalCompletes} completes • ${m.totalSkips} skips • ${mins}m • ${m.totalEvents} events",
                        color = colors.neonBlue,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace
                    )

                    if (m.topTracks.isNotEmpty()) {
                        Spacer(modifier = Modifier.height(8.dp))
                        Text("Top Ranked Tracks", color = colors.textMuted, fontSize = 11.sp)
                        Spacer(modifier = Modifier.height(4.dp))
                        m.topTracks.forEach { tm ->
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 3.dp),
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Text(
                                    text = tm.title,
                                    color = colors.textPrimary,
                                    fontSize = 12.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f)
                                )
                                Text(
                                    text = "%.1f pts".format(tm.affinityScore),
                                    color = colors.neonGreen,
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                        }
                    }

                    Spacer(modifier = Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        MinimalPill("Sync Now", colors.neonGreen, colors) { onSyncNow() }
                        MinimalPill("Reset Metrics DB", colors.neonPink, colors) {
                            confirmReset = true
                        }
                    }
                }
            }

            item {
                SettingsSectionCard(title = "Vercel Analytics Site Sync", colors = colors) {
                    Text(
                        text = "Sends local listening events, track affinity & playlists to your private Vercel site.",
                        color = colors.textMuted,
                        fontSize = 11.sp
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(
                        value = endpointInput,
                        onValueChange = { endpointInput = it },
                        label = { Text("Analytics URL (https://...vercel.app)", fontSize = 11.sp) },
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = colors.textPrimary,
                            unfocusedTextColor = colors.textPrimary,
                            focusedBorderColor = colors.neonBlue,
                            unfocusedBorderColor = colors.border
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    OutlinedTextField(
                        value = syncKeyInput,
                        onValueChange = { syncKeyInput = it },
                        label = { Text("Sync Key (Bearer Token)", fontSize = 11.sp) },
                        singleLine = true,
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = colors.textPrimary,
                            unfocusedTextColor = colors.textPrimary,
                            focusedBorderColor = colors.neonBlue,
                            unfocusedBorderColor = colors.border
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Pending unsynced: ${state.pendingSyncEvents}",
                                color = colors.neonYellow,
                                fontSize = 11.sp,
                                fontFamily = FontFamily.Monospace
                            )
                            state.lastSyncedStatus?.let { st ->
                                Text(
                                    text = st,
                                    color = colors.neonGreen,
                                    fontSize = 10.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                        MinimalPill("Save & Sync", colors.neonBlue, colors) {
                            onSaveSyncConfig(endpointInput, syncKeyInput)
                        }
                    }
                }
            }
        }
    }

    if (confirmReset) {
        AlertDialog(
            onDismissRequest = { confirmReset = false },
            containerColor = colors.surface,
            titleContentColor = colors.textPrimary,
            textContentColor = colors.textMuted,
            title = { Text("Reset Listening DB?") },
            text = { Text("Clears recorded events and song affinity scores on this phone.") },
            confirmButton = {
                TextButton(onClick = {
                    onResetMetrics()
                    confirmReset = false
                }) {
                    Text("Reset", color = colors.neonPink, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { confirmReset = false }) {
                    Text("Cancel", color = colors.textPrimary)
                }
            }
        )
    }
}

@Composable
private fun SettingsSectionCard(
    title: String,
    colors: AudioooColors,
    content: @Composable () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(colors.surface)
            .border(1.dp, colors.border, RoundedCornerShape(14.dp))
            .padding(14.dp)
    ) {
        Text(
            text = title,
            color = colors.textPrimary,
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold
        )
        Spacer(modifier = Modifier.height(10.dp))
        content()
    }
}

@Composable
private fun SettingsToggleRow(
    label: String,
    valueText: String,
    accent: Color,
    colors: AudioooColors,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(label, color = colors.textPrimary, fontSize = 13.sp)
        MinimalPill(valueText, accent, colors, onClick = onClick)
    }
}

@Composable
private fun CreatePlaylistRow(colors: AudioooColors, onCreate: (String) -> Unit) {
    var text by remember { mutableStateOf("") }
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        OutlinedTextField(
            value = text,
            onValueChange = { text = it },
            placeholder = { Text("New playlist...", color = colors.textMuted, fontSize = 12.sp) },
            singleLine = true,
            colors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = colors.textPrimary,
                unfocusedTextColor = colors.textPrimary,
                focusedBorderColor = colors.neonYellow,
                unfocusedBorderColor = colors.border
            ),
            modifier = Modifier.weight(1f)
        )
        Box(
            modifier = Modifier
                .clip(CircleShape)
                .background(colors.neonYellow)
                .clickable {
                    onCreate(text)
                    text = ""
                }
                .padding(horizontal = 16.dp, vertical = 12.dp)
        ) {
            Text("+ New", color = Color.Black, fontSize = 12.sp, fontWeight = FontWeight.Bold)
        }
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun PlaylistCard(
    playlist: Playlist,
    isActive: Boolean,
    isExpanded: Boolean,
    currentTrackId: String?,
    downloadingIds: Map<String, Float>,
    allKnownTracks: List<Track>,
    colors: AudioooColors,
    onToggleExpand: () -> Unit,
    onPlayAll: () -> Unit,
    onDeletePlaylist: () -> Unit,
    onTrackClick: (Int) -> Unit,
    onRemoveTrack: (String) -> Unit,
    onCancelDownload: (String) -> Unit,
    onDeleteDownloads: (Set<String>) -> Unit
) {
    var selectedDownloadIds by remember(playlist.id) { mutableStateOf(emptySet<String>()) }
    val inMultiSelect = playlist.isDownloadsFolder && selectedDownloadIds.isNotEmpty()

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.surface)
            .border(
                1.dp,
                when {
                    isActive -> colors.neonYellow
                    playlist.isDownloadsFolder -> colors.neonGreen.copy(alpha = 0.35f)
                    else -> Color.Transparent
                },
                RoundedCornerShape(12.dp)
            )
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { onToggleExpand() }
                .padding(horizontal = 12.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            TrackThumbnail(
                url = playlist.tracks.firstOrNull()?.thumbnailUrl,
                size = 44.dp,
                colors = colors
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(playlist.name, color = colors.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                val sub = if (playlist.isDownloadsFolder) {
                    "${playlist.tracks.size} offline songs"
                } else {
                    "${playlist.tracks.size} tracks"
                }
                Text(sub, color = if (playlist.isDownloadsFolder) colors.neonGreen else colors.textMuted, fontSize = 12.sp)
            }
            Text(
                text = "▶",
                color = colors.neonGreen,
                fontSize = 16.sp,
                modifier = Modifier
                    .clickable { onPlayAll() }
                    .padding(8.dp)
            )
            if (!playlist.isDownloadsFolder) {
                Text(
                    text = "✕",
                    color = colors.textMuted,
                    fontSize = 14.sp,
                    modifier = Modifier
                        .clickable { onDeletePlaylist() }
                        .padding(8.dp)
                )
            }
        }

        if (isExpanded) {
            Column(modifier = Modifier.padding(start = 12.dp, end = 12.dp, bottom = 10.dp)) {
                if (playlist.isDownloadsFolder && inMultiSelect) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(bottom = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "${selectedDownloadIds.size} selected",
                            color = colors.neonPink,
                            fontSize = 12.sp,
                            fontFamily = FontFamily.Monospace,
                            modifier = Modifier.weight(1f)
                        )
                        MinimalPill("All", colors.neonBlue, colors) {
                            selectedDownloadIds = playlist.tracks.map { it.id }.toSet()
                        }
                        MinimalPill("Delete", colors.neonPink, colors) {
                            onDeleteDownloads(selectedDownloadIds)
                            selectedDownloadIds = emptySet()
                        }
                        MinimalPill("Cancel", colors.textMuted, colors) {
                            selectedDownloadIds = emptySet()
                        }
                    }
                }

                if (playlist.isDownloadsFolder && downloadingIds.isNotEmpty()) {
                    downloadingIds.forEach { (id, pct) ->
                        val title = allKnownTracks.firstOrNull { it.id == id }?.title ?: "Downloading..."
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 4.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(colors.surfaceElevated)
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "↓ $title (${(pct * 100).toInt()}%)",
                                color = colors.neonGreen,
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                            Text(
                                text = "✕ Cancel",
                                color = colors.neonPink,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier
                                    .clickable { onCancelDownload(id) }
                                    .padding(4.dp)
                            )
                        }
                    }
                }

                if (playlist.tracks.isEmpty() && downloadingIds.isEmpty()) {
                    Text(
                        text = if (playlist.isDownloadsFolder)
                            "No downloaded songs yet. Tap ↓ on any track — long-press here to multi-select & delete."
                        else
                            "No tracks in this playlist yet.",
                        color = colors.textMuted,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(vertical = 6.dp)
                    )
                } else if (playlist.isDownloadsFolder) {
                    playlist.tracks.forEachIndexed { idx, track ->
                        val isSel = track.id in selectedDownloadIds
                        DownloadedSongRow(
                            track = track,
                            isCurrent = track.id == currentTrackId,
                            isMultiSelectMode = inMultiSelect,
                            isSelected = isSel,
                            colors = colors,
                            onClick = {
                                if (inMultiSelect) {
                                    selectedDownloadIds = if (isSel) selectedDownloadIds - track.id else selectedDownloadIds + track.id
                                } else {
                                    onTrackClick(idx)
                                }
                            },
                            onLongClick = {
                                selectedDownloadIds = if (isSel) selectedDownloadIds - track.id else selectedDownloadIds + track.id
                            }
                        )
                    }
                } else {
                    playlist.tracks.forEachIndexed { idx, track ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .clickable { onTrackClick(idx) }
                                .padding(vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            TrackThumbnail(url = track.thumbnailUrl, size = 34.dp, colors = colors)
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = track.title,
                                    color = if (track.id == currentTrackId) colors.neonPink else colors.textPrimary,
                                    fontSize = 13.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                                Text(
                                    text = track.artist,
                                    color = colors.textMuted,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                            Text(
                                text = "✕",
                                color = colors.textMuted,
                                fontSize = 13.sp,
                                modifier = Modifier
                                    .clickable { onRemoveTrack(track.id) }
                                    .padding(6.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SearchOverlayScreen(
    state: PlayerUiState,
    colors: AudioooColors,
    onSearch: (String) -> Unit,
    onTrackTap: (Track) -> Unit,
    onCancelDownload: (String) -> Unit,
    onClose: () -> Unit
) {
    var query by remember(state.searchQuery) { mutableStateOf(state.searchQuery) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgBase)
            .padding(horizontal = 18.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text("Search (Session Saved)", color = colors.textPrimary, fontSize = 16.sp, fontWeight = FontWeight.Bold)
            MinimalPill("Done", colors.textPrimary, colors) { onClose() }
        }

        Spacer(modifier = Modifier.height(12.dp))

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Songs, podcasts, mixes...", color = colors.textMuted, fontSize = 13.sp) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { onSearch(query) }),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = colors.textPrimary,
                    unfocusedTextColor = colors.textPrimary,
                    focusedBorderColor = colors.neonBlue,
                    unfocusedBorderColor = colors.border
                ),
                modifier = Modifier.weight(1f)
            )
            Box(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(colors.neonBlue)
                    .clickable { onSearch(query) }
                    .padding(horizontal = 16.dp, vertical = 14.dp)
            ) {
                Text("Go", color = Color.Black, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        if (state.isSearching) {
            Box(modifier = Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = colors.neonBlue)
            }
        }

        LazyColumn(modifier = Modifier.fillMaxSize()) {
            items(state.searchResults, key = { "sr_${it.id}" }) { track ->
                MinimalSongRow(
                    track = track,
                    isCurrent = track.id == state.currentTrack?.id,
                    isDownloaded = state.downloadedTracks.any { it.id == track.id },
                    downloadProgress = state.downloadingIds[track.id],
                    colors = colors,
                    onCancelDownload = { onCancelDownload(track.id) },
                    onClick = { onTrackTap(track) }
                )
            }
        }
    }
}

@Composable
private fun NekoAiOverlayScreen(
    state: PlayerUiState,
    colors: AudioooColors,
    onSend: (String) -> Unit,
    onClose: () -> Unit
) {
    var input by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(colors.bgBase)
            .padding(horizontal = 18.dp, vertical = 14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                NekoCatIcon(colors = colors, modifier = Modifier.size(28.dp))
                Text("Neko AI", color = colors.textPrimary, fontSize = 17.sp, fontWeight = FontWeight.Bold)
            }
            MinimalPill("Close", colors.textPrimary, colors) { onClose() }
        }

        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .padding(vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(state.chatMessages, key = { it.id }) { msg ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = if (msg.isUser) Arrangement.End else Arrangement.Start
                ) {
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(16.dp))
                            .background(if (msg.isUser) colors.surfaceElevated else colors.surface)
                            .border(1.dp, if (msg.isUser) colors.neonPink else colors.border, RoundedCornerShape(16.dp))
                            .padding(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        Text(msg.text, color = colors.textPrimary, fontSize = 13.sp)
                    }
                }
            }
        }

        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(bottom = 8.dp)) {
            item { MinimalPill("play synthwave", colors.neonPink, colors) { onSend("play synthwave") } }
            item { MinimalPill("speed 1.5x", colors.neonYellow, colors) { onSend("speed 1.5x") } }
            item { MinimalPill("spotify theme", colors.neonGreen, colors) { onSend("spotify theme") } }
            item { MinimalPill("cyber theme", colors.neonBlue, colors) { onSend("cyber theme") } }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            OutlinedTextField(
                value = input,
                onValueChange = { input = it },
                placeholder = { Text("Ask Neko...", color = colors.textMuted, fontSize = 13.sp) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = {
                    onSend(input)
                    input = ""
                }),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = colors.textPrimary,
                    unfocusedTextColor = colors.textPrimary,
                    focusedBorderColor = colors.neonPink,
                    unfocusedBorderColor = colors.border
                ),
                modifier = Modifier.weight(1f)
            )
            Box(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(colors.neonPink)
                    .clickable {
                        onSend(input)
                        input = ""
                    }
                    .padding(horizontal = 16.dp, vertical = 14.dp)
            ) {
                Text("Send", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun CircleActionIcon(
    text: String,
    colors: AudioooColors,
    accent: Color = colors.textPrimary,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .size(36.dp)
            .clip(CircleShape)
            .background(colors.surface)
            .border(1.dp, colors.border, CircleShape)
            .clickable { onClick() },
        contentAlignment = Alignment.Center
    ) {
        Text(text = text, color = accent, fontSize = 15.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun MinimalPill(
    text: String,
    textColor: Color,
    colors: AudioooColors,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(colors.surface)
            .border(1.dp, colors.border, CircleShape)
            .clickable { onClick() }
            .padding(horizontal = 12.dp, vertical = 9.dp)
    ) {
        Text(
            text = text,
            color = textColor,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace
        )
    }
}

@Composable
private fun TabChip(
    label: String,
    selected: Boolean,
    activeColor: Color,
    colors: AudioooColors,
    onClick: () -> Unit
) {
    Box(
        modifier = Modifier
            .clip(CircleShape)
            .background(if (selected) activeColor else colors.surface)
            .clickable { onClick() }
            .padding(horizontal = 14.dp, vertical = 7.dp)
    ) {
        Text(
            text = label,
            color = if (selected) (if (activeColor == colors.neonPink && colors.isCyber) Color.White else Color.Black) else colors.textMuted,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace
        )
    }
}

@Composable
private fun ActionSheetButton(
    label: String,
    accent: Color,
    colors: AudioooColors,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(colors.surfaceElevated)
            .border(1.dp, accent.copy(alpha = 0.45f), RoundedCornerShape(12.dp))
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(text = label, color = colors.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
    }
}

private fun formatTime(ms: Long): String {
    val totalSec = (ms / 1000L).coerceAtLeast(0L)
    val mins = totalSec / 60L
    val secs = totalSec % 60L
    return "%d:%02d".format(mins, secs)
}
