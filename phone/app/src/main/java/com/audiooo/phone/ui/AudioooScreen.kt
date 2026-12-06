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
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.audiooo.phone.model.AppThemeMode
import com.audiooo.phone.model.FeedTab
import com.audiooo.phone.model.OrderMode
import com.audiooo.phone.model.Playlist
import com.audiooo.phone.model.Track

@OptIn(ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class)
@Composable
fun AudioooScreen(viewModel: PlayerViewModel) {
    val state by viewModel.ui.collectAsState()
    val colors = remember(state.themeMode) { colorsFor(state.themeMode) }
    var dragAccum by remember { mutableFloatStateOf(0f) }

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
                        if (dragAccum < -120f && !state.isSearchOpen) {
                            viewModel.openSearch(true)
                        } else if (dragAccum > 120f && state.isSearchOpen) {
                            viewModel.openSearch(false)
                        }
                        dragAccum = 0f
                    }
                )
            }
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Minimal Top Header Bar
            MinimalTopBar(
                state = state,
                colors = colors,
                onToggleMode = { viewModel.switchToRadioMode() },
                onToggleTheme = { viewModel.toggleTheme() }
            )

            // Seamless Single-Page Spotify Scroll (Player + Similar / Queue / Playlists)
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 32.dp)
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
                            // Minimalist song rows: clean title + artist only; tap asks Play / Queue / etc.
                            items(state.similarTracks, key = { "sim_${it.id}" }) { track ->
                                MinimalSongRow(
                                    track = track,
                                    isCurrent = track.id == state.currentTrack?.id,
                                    colors = colors,
                                    onClick = { viewModel.selectTrackForAction(track) }
                                )
                            }
                        }
                    }

                    FeedTab.QUEUE -> {
                        if (state.queue.isEmpty()) {
                            item {
                                Text(
                                    text = "Queue is empty. Tap any song to queue it.",
                                    color = colors.textMuted,
                                    fontSize = 13.sp,
                                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 18.dp)
                                )
                            }
                        } else {
                            itemsIndexed(state.queue, key = { idx, t -> "q_${idx}_${t.id}" }) { index, track ->
                                QueueSongRow(
                                    index = index,
                                    track = track,
                                    isCurrent = index == state.queueIndex,
                                    colors = colors,
                                    onClick = { viewModel.playTrack(track, addToQueueIfMissing = false) },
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
                            PlaylistRow(
                                playlist = pl,
                                isActive = pl.id == state.activePlaylistId,
                                colors = colors,
                                onPlay = { viewModel.startPlaylist(pl) }
                            )
                        }
                    }
                }
            }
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

        // Minimal Song Action Sheet (Asks Play Now / Queue / + Playlist / Save)
        state.selectedTrackForAction?.let { selected ->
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
                    Text(
                        text = selected.title,
                        color = colors.textPrimary,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = "${selected.artist} • ${formatTime(selected.durationSec * 1000L)}",
                        color = colors.textMuted,
                        fontSize = 12.sp
                    )
                    Spacer(modifier = Modifier.height(6.dp))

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
                    ActionSheetButton("↓  Save Offline (Music/Audiooo)", colors.neonGreen, colors) {
                        viewModel.selectTrackForAction(null)
                        viewModel.downloadCurrentOrTrack(selected)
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
                    state.playlists.forEach { pl ->
                        ActionSheetButton("${pl.name} (${pl.tracks.size})", colors.neonPink, colors) {
                            viewModel.addTrackToPlaylist(trackToAdd, pl.id)
                        }
                    }
                }
            }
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
    onToggleTheme: () -> Unit
) {
    val sourceLabel = state.activePlaylistId?.let { id ->
        val pl = state.playlists.firstOrNull { it.id == id }
        "PLAYLIST // ${pl?.name ?: "MIX"}"
    } ?: "RADIO // SIMILAR"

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
            modifier = Modifier.clickable { onToggleMode() }
        )

        Box(
            modifier = Modifier
                .clip(CircleShape)
                .background(colors.surface)
                .border(1.dp, colors.border, CircleShape)
                .clickable { onToggleTheme() }
                .padding(horizontal = 12.dp, vertical = 5.dp)
        ) {
            Text(
                text = if (state.themeMode == AppThemeMode.CYBER) "◐ CYBER" else "◐ SPOTIFY",
                color = colors.textPrimary,
                fontSize = 11.sp,
                fontFamily = FontFamily.Monospace
            )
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
            ) {
                AsyncImage(
                    model = track?.thumbnailUrl,
                    contentDescription = track?.title ?: "Track Poster",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize()
                )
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
                    text = track?.artist ?: "On-Device YouTube Audio",
                    color = colors.textMuted,
                    fontSize = 13.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            CircleActionIcon(text = "+", colors = colors) {
                track?.let { viewModel.openPlaylistPickerFor(it) }
            }
            CircleActionIcon(text = "↓", colors = colors, accent = colors.neonGreen) {
                viewModel.downloadCurrentOrTrack()
            }
        }

        Spacer(modifier = Modifier.height(14.dp))

        // 3. Seek Bar + Timestamps
        val duration = state.durationMs.coerceAtLeast(track?.durationSec?.times(1000L) ?: 1L)
        Slider(
            value = state.positionMs.coerceIn(0L, duration).toFloat(),
            onValueChange = { viewModel.seekTo(it.toLong()) },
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
                text = formatTime(state.positionMs),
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
            MinimalPill(
                text = "∞ Auto",
                textColor = if (state.autoNextSimilar) colors.neonGreen else colors.textMuted,
                colors = colors,
                onClick = { viewModel.toggleAutoSimilar() }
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
            .padding(horizontal = 18.dp, vertical = 10.dp)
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
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TabChip("Similar", state.activeFeedTab == FeedTab.SIMILAR, colors.neonPink, colors) {
                onSelectTab(FeedTab.SIMILAR)
            }
            TabChip("Queue (${state.queue.size})", state.activeFeedTab == FeedTab.QUEUE, colors.neonBlue, colors) {
                onSelectTab(FeedTab.QUEUE)
            }
            TabChip("Playlists", state.activeFeedTab == FeedTab.PLAYLISTS, colors.neonYellow, colors) {
                onSelectTab(FeedTab.PLAYLISTS)
            }
        }
    }
}

@Composable
private fun MinimalSongRow(
    track: Track,
    isCurrent: Boolean,
    colors: AudioooColors,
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
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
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
                text = track.artist,
                color = colors.textMuted,
                fontSize = 12.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

@Composable
private fun QueueSongRow(
    index: Int,
    track: Track,
    isCurrent: Boolean,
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
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = "${index + 1}. ${track.title}",
                color = if (isCurrent) colors.neonBlue else colors.textPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
            Text(
                text = if (track.isCached) "${track.artist} • Cached" else track.artist,
                color = colors.textMuted,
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

@Composable
private fun PlaylistRow(
    playlist: Playlist,
    isActive: Boolean,
    colors: AudioooColors,
    onPlay: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(colors.surface)
            .border(1.dp, if (isActive) colors.neonYellow else Color.Transparent, RoundedCornerShape(12.dp))
            .clickable { onPlay() }
            .padding(horizontal = 14.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column {
            Text(playlist.name, color = colors.textPrimary, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            Text("${playlist.tracks.size} tracks", color = colors.textMuted, fontSize = 12.sp)
        }
        Text("▶", color = colors.neonGreen, fontSize = 16.sp)
    }
}

@Composable
private fun SearchOverlayScreen(
    state: PlayerUiState,
    colors: AudioooColors,
    onSearch: (String) -> Unit,
    onTrackTap: (Track) -> Unit,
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
                    colors = colors,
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
