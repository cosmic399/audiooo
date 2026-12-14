package com.audiooo.phone.ui

import android.app.Application
import android.content.ComponentName
import android.content.Context
import android.media.AudioManager
import android.net.Uri
import androidx.annotation.OptIn
import androidx.core.content.ContextCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.audiooo.phone.data.LocalLibraryStore
import com.audiooo.phone.data.YouTubeRepository
import com.audiooo.phone.model.AppThemeMode
import com.audiooo.phone.model.ChatMessage
import com.audiooo.phone.model.FeedTab
import com.audiooo.phone.model.OrderMode
import com.audiooo.phone.model.Playlist
import com.audiooo.phone.model.Track
import com.audiooo.phone.player.AudioCacheManager
import com.audiooo.phone.player.AudioPlaybackService
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import java.util.UUID

data class PlayerUiState(
    val themeMode: AppThemeMode = AppThemeMode.CYBER,
    val currentTrack: Track? = null,
    val isPlaying: Boolean = false,
    val isBuffering: Boolean = false,
    val positionMs: Long = 0L,
    val durationMs: Long = 0L,
    val volumePercent: Float = 0.8f,
    val speed: Float = 1.0f,
    val isLoop: Boolean = false,
    val orderMode: OrderMode = OrderMode.IN_ORDER,
    val autoNextSimilar: Boolean = true,
    val activeFeedTab: FeedTab = FeedTab.SIMILAR,
    val activePlaylistId: String? = null,
    val queue: List<Track> = emptyList(),
    val queueIndex: Int = -1,
    val similarTracks: List<Track> = emptyList(),
    val downloadedTracks: List<Track> = emptyList(),
    val downloadingIds: Map<String, Float> = emptyMap(),
    val playlists: List<Playlist> = emptyList(),
    val expandedPlaylistId: String? = null,
    val searchQuery: String = "",
    val searchResults: List<Track> = emptyList(),
    val isSearching: Boolean = false,
    val isSearchOpen: Boolean = false,
    val isAiOpen: Boolean = false,
    val selectedTrackForAction: Track? = null,
    val trackForPlaylistPicker: Track? = null,
    val toastMessage: String? = null,
    val chatMessages: List<ChatMessage> = listOf(
        ChatMessage(
            id = "welcome",
            text = "Meow! Tell me what to play, adjust speed (1.0x–2.5x), queue tracks, switch themes, or make a playlist.",
            isUser = false
        )
    )
)

@OptIn(UnstableApi::class)
class PlayerViewModel(application: Application) : AndroidViewModel(application) {

    private val appContext = application.applicationContext
    private val store = LocalLibraryStore(appContext)
    private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    private val _ui = MutableStateFlow(
        PlayerUiState(
            themeMode = store.loadTheme(),
            autoNextSimilar = store.loadAutoSimilar(),
            orderMode = store.loadOrderMode(),
            playlists = store.loadPlaylists(),
            volumePercent = readSystemVolumeFraction()
        )
    )
    val ui: StateFlow<PlayerUiState> = _ui.asStateFlow()

    private var controller: MediaController? = null
    private val speeds = listOf(1.0f, 1.25f, 1.5f, 1.75f, 2.0f, 2.5f)

    init {
        val savedQueue = store.loadQueueState()
        val verifiedDownloads = store.loadDownloadedTracks().filter {
            AudioCacheManager.isLocalUriPlayable(appContext, it.localUri)
        }
        if (verifiedDownloads.size != store.loadDownloadedTracks().size) {
            store.saveDownloadedTracks(verifiedDownloads)
        }

        val (savedQuery, savedResults) = store.loadLastSearch()
        val restoredQueue = savedQueue.queue.map { t ->
            val dl = verifiedDownloads.firstOrNull { it.id == t.id }
            if (dl != null) t.copy(localUri = dl.localUri, fileSizeBytes = dl.fileSizeBytes, isCached = true)
            else t.copy(isCached = AudioCacheManager.isTrackCached(appContext, t.id))
        }
        val restoredIdx = savedQueue.queueIndex.takeIf { it in restoredQueue.indices } ?: -1
        val restoredCurrent = restoredQueue.getOrNull(restoredIdx) ?: savedResults.firstOrNull()

        _ui.update {
            it.copy(
                queue = restoredQueue,
                queueIndex = restoredIdx,
                activePlaylistId = savedQueue.activePlaylistId,
                downloadedTracks = verifiedDownloads,
                searchQuery = savedQuery,
                searchResults = savedResults,
                similarTracks = savedResults,
                currentTrack = restoredCurrent
            )
        }

        if (savedResults.isEmpty()) {
            loadInitialFeed()
        }
        connectMediaService()
        startProgressTicker()
    }

    private fun persistQueueSnapshot(state: PlayerUiState = _ui.value) {
        store.saveQueueState(state.queue, state.queueIndex, state.activePlaylistId)
    }

    private fun readSystemVolumeFraction(): Float {
        val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val cur = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
        return (cur.toFloat() / max.toFloat()).coerceIn(0f, 1f)
    }

    private fun connectMediaService() {
        val token = SessionToken(appContext, ComponentName(appContext, AudioPlaybackService::class.java))
        val future = MediaController.Builder(appContext, token).buildAsync()
        future.addListener({
            val mc = runCatching { future.get() }.getOrNull() ?: return@addListener
            controller = mc

            // Sync UI back with an already-running MediaSessionService without resetting queue
            val runningMediaId = mc.currentMediaItem?.mediaId
            if (!runningMediaId.isNullOrBlank()) {
                _ui.update { state ->
                    val qIdx = state.queue.indexOfFirst { it.id == runningMediaId }
                    val matchedTrack = if (qIdx >= 0) state.queue[qIdx]
                    else state.similarTracks.firstOrNull { it.id == runningMediaId }
                        ?: state.downloadedTracks.firstOrNull { it.id == runningMediaId }
                        ?: state.currentTrack
                    state.copy(
                        currentTrack = matchedTrack,
                        queueIndex = if (qIdx >= 0) qIdx else state.queueIndex,
                        isPlaying = mc.isPlaying,
                        positionMs = mc.currentPosition.coerceAtLeast(0L),
                        durationMs = mc.duration.coerceAtLeast(0L)
                    )
                }
            }

            mc.addListener(object : Player.Listener {
                override fun onIsPlayingChanged(isPlaying: Boolean) {
                    _ui.update { it.copy(isPlaying = isPlaying) }
                }

                override fun onPlaybackStateChanged(playbackState: Int) {
                    _ui.update {
                        it.copy(
                            isBuffering = playbackState == Player.STATE_BUFFERING,
                            durationMs = mc.duration.coerceAtLeast(0L)
                        )
                    }
                    if (playbackState == Player.STATE_ENDED) {
                        handleTrackEnded()
                    }
                }

                override fun onPlayerError(error: PlaybackException) {
                    showToast("Stream expired — refreshing audio...")
                    val track = _ui.value.currentTrack ?: return
                    playTrack(track, addToQueueIfMissing = false, forceOnlineRefresh = true)
                }
            })
        }, ContextCompat.getMainExecutor(appContext))
    }

    private fun startProgressTicker() {
        viewModelScope.launch {
            while (isActive) {
                val mc = controller
                if (mc != null && mc.isPlaying) {
                    _ui.update {
                        it.copy(
                            positionMs = mc.currentPosition.coerceAtLeast(0L),
                            durationMs = mc.duration.coerceAtLeast(0L)
                        )
                    }
                }
                delay(500L)
            }
        }
    }

    private fun loadInitialFeed() {
        viewModelScope.launch {
            runCatching { YouTubeRepository.search("cyberpunk synthwave mix", limit = 15) }
                .onSuccess { list ->
                    _ui.update { state ->
                        state.copy(
                            similarTracks = list.map { t ->
                                t.copy(isCached = AudioCacheManager.isTrackCached(appContext, t.id))
                            },
                            currentTrack = state.currentTrack ?: list.firstOrNull()
                        )
                    }
                }
        }
    }

    fun playTrack(
        track: Track,
        addToQueueIfMissing: Boolean = true,
        clearPlaylistIfOutside: Boolean = true,
        forceOnlineRefresh: Boolean = false
    ) {
        viewModelScope.launch {
            // Check if we already have an offline downloaded file for instant zero-network playback
            val offlineEntry = _ui.value.downloadedTracks.firstOrNull { it.id == track.id }
            val resolvedLocalUri = (track.localUri ?: offlineEntry?.localUri)
                ?.takeIf { !forceOnlineRefresh && AudioCacheManager.isLocalUriPlayable(appContext, it) }

            _ui.update { state ->
                val activePl = state.activePlaylistId?.let { id -> state.playlists.firstOrNull { it.id == id } }
                val keepPlaylist = !(clearPlaylistIfOutside && activePl != null && activePl.tracks.none { it.id == track.id })
                val nextPlId = if (keepPlaylist) state.activePlaylistId else null

                val existingIdx = state.queue.indexOfFirst { it.id == track.id }
                val newQueue = when {
                    existingIdx >= 0 -> state.queue
                    addToQueueIfMissing -> {
                        val insertPos = (state.queueIndex + 1).coerceIn(0, state.queue.size)
                        state.queue.toMutableList().apply { add(insertPos, track) }
                    }
                    else -> state.queue
                }
                val idx = newQueue.indexOfFirst { it.id == track.id }

                state.copy(
                    currentTrack = track.copy(localUri = resolvedLocalUri ?: track.localUri),
                    isBuffering = resolvedLocalUri == null,
                    activePlaylistId = nextPlId,
                    queue = newQueue,
                    queueIndex = idx
                ).also { persistQueueSnapshot(it) }
            }

            // 1. Offline local file playback path
            if (resolvedLocalUri != null) {
                startPlaybackUri(
                    track = track.copy(localUri = resolvedLocalUri, isCached = true),
                    playUri = Uri.parse(resolvedLocalUri),
                    useCustomCacheKey = false
                )
                return@launch
            }

            // 2. Online YouTube extraction path via NewPipeExtractor
            runCatching { YouTubeRepository.resolveAudioStream(track) }
                .onSuccess { resolved ->
                    val updatedTrack = track.copy(
                        streamUrl = resolved.streamUrl,
                        streamBitrateKbps = resolved.bitrateKbps,
                        durationSec = resolved.durationSec,
                        thumbnailUrl = resolved.thumbnailUrl,
                        isCached = true
                    )

                    _ui.update { state ->
                        val refreshedQueue = state.queue.map {
                            if (it.id == updatedTrack.id) updatedTrack else it
                        }
                        val refreshedSimilar = if (resolved.relatedTracks.isNotEmpty()) {
                            resolved.relatedTracks.map { r ->
                                val dl = state.downloadedTracks.firstOrNull { it.id == r.id }
                                r.copy(
                                    isCached = dl != null || AudioCacheManager.isTrackCached(appContext, r.id),
                                    localUri = dl?.localUri,
                                    fileSizeBytes = dl?.fileSizeBytes ?: 0L
                                )
                            }
                        } else state.similarTracks

                        state.copy(
                            currentTrack = updatedTrack,
                            queue = refreshedQueue,
                            similarTracks = refreshedSimilar
                        ).also { persistQueueSnapshot(it) }
                    }

                    startPlaybackUri(
                        track = updatedTrack,
                        playUri = Uri.parse(resolved.streamUrl),
                        useCustomCacheKey = true
                    )

                    viewModelScope.launch {
                        AudioCacheManager.prefetchTrackWith25MinCap(appContext, updatedTrack, resolved.streamUrl)
                        prefetchNextCandidate()
                    }
                }
                .onFailure { err ->
                    _ui.update { it.copy(isBuffering = false) }
                    showToast("Play error: ${err.localizedMessage ?: "Network failed"}")
                }
        }
    }

    private fun startPlaybackUri(track: Track, playUri: Uri, useCustomCacheKey: Boolean) {
        val mc = controller ?: return
        val builder = MediaItem.Builder()
            .setMediaId(track.id)
            .setUri(playUri)
            .setMediaMetadata(
                MediaMetadata.Builder()
                    .setTitle(track.title)
                    .setArtist(track.artist)
                    .setArtworkUri(Uri.parse(track.thumbnailUrl))
                    .build()
            )
        if (useCustomCacheKey) {
            builder.setCustomCacheKey(AudioCacheManager.cacheKeyFor(track.id))
        }
        mc.setMediaItem(builder.build())
        mc.setPlaybackSpeed(_ui.value.speed)
        mc.prepare()
        mc.play()
    }

    private suspend fun prefetchNextCandidate() {
        val next = pickNextTrackCandidate() ?: return
        if (!next.localUri.isNullOrBlank()) return
        if (AudioCacheManager.isTrackCached(appContext, next.id)) return
        runCatching { YouTubeRepository.resolveAudioStream(next) }
            .onSuccess { res ->
                val rich = next.copy(streamBitrateKbps = res.bitrateKbps, durationSec = res.durationSec)
                AudioCacheManager.prefetchTrackWith25MinCap(appContext, rich, res.streamUrl)
            }
    }

    private fun pickNextTrackCandidate(): Track? {
        val state = _ui.value
        val activePlaylist = state.activePlaylistId?.let { id ->
            state.playlists.firstOrNull { it.id == id }
        }
        if (activePlaylist != null && activePlaylist.tracks.isNotEmpty()) {
            val idx = activePlaylist.tracks.indexOfFirst { it.id == state.currentTrack?.id }
            return if (state.orderMode == OrderMode.RANDOM) {
                activePlaylist.tracks.randomOrNull()
            } else {
                activePlaylist.tracks.getOrNull((idx + 1).coerceAtLeast(0))
                    ?: activePlaylist.tracks.firstOrNull()
            }
        }

        if (state.queue.isNotEmpty()) {
            val nextIdx = if (state.orderMode == OrderMode.RANDOM && state.queue.size > 1) {
                state.queue.indices.filter { it != state.queueIndex }.random()
            } else {
                state.queueIndex + 1
            }
            if (nextIdx in state.queue.indices) {
                return state.queue[nextIdx]
            }
        }

        if (state.autoNextSimilar && state.similarTracks.isNotEmpty()) {
            val playedIds = state.queue.map { it.id }.toSet()
            return state.similarTracks.firstOrNull { it.id !in playedIds }
                ?: state.similarTracks.firstOrNull()
        }
        return null
    }

    private fun handleTrackEnded() {
        val state = _ui.value
        if (state.isLoop) {
            controller?.seekTo(0L)
            controller?.play()
            showToast("Looping track")
            return
        }
        val next = pickNextTrackCandidate()
        if (next != null) {
            playTrack(next, addToQueueIfMissing = true, clearPlaylistIfOutside = false)
        }
    }

    fun togglePlayPause() {
        val mc = controller
        if (mc == null || mc.mediaItemCount == 0) {
            _ui.value.currentTrack?.let { playTrack(it) }
            return
        }
        if (mc.isPlaying) mc.pause() else mc.play()
    }

    fun nextTrack() {
        val next = pickNextTrackCandidate()
        if (next != null) {
            playTrack(next, addToQueueIfMissing = true, clearPlaylistIfOutside = false)
        } else {
            showToast("End of queue")
        }
    }

    fun previousTrack() {
        val mc = controller
        if (mc != null && mc.currentPosition > 4000L) {
            mc.seekTo(0L)
            return
        }
        val state = _ui.value
        val prevIdx = state.queueIndex - 1
        if (prevIdx in state.queue.indices) {
            playTrack(state.queue[prevIdx], addToQueueIfMissing = false, clearPlaylistIfOutside = false)
        } else {
            mc?.seekTo(0L)
        }
    }

    fun seekTo(ms: Long) {
        controller?.seekTo(ms.coerceAtLeast(0L))
        _ui.update { it.copy(positionMs = ms.coerceAtLeast(0L)) }
    }

    fun setVolume(fraction: Float) {
        val clamped = fraction.coerceIn(0f, 1f)
        val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
        val target = (clamped * max).toInt().coerceIn(0, max)
        audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
        _ui.update { it.copy(volumePercent = clamped) }
    }

    fun cycleSpeed() {
        val current = _ui.value.speed
        val idx = speeds.indexOfFirst { it == current }.let { if (it < 0) 0 else (it + 1) % speeds.size }
        val next = speeds[idx]
        controller?.setPlaybackSpeed(next)
        _ui.update { it.copy(speed = next) }
        showToast("Speed: ${next}x")
    }

    fun setSpeed(value: Float) {
        val clamped = value.coerceIn(1.0f, 2.5f)
        controller?.setPlaybackSpeed(clamped)
        _ui.update { it.copy(speed = clamped) }
        showToast("Speed: ${clamped}x")
    }

    fun toggleLoop() {
        val next = !_ui.value.isLoop
        _ui.update { it.copy(isLoop = next) }
        showToast(if (next) "Loop: ON" else "Loop: OFF")
    }

    fun toggleOrderMode() {
        val next = if (_ui.value.orderMode == OrderMode.IN_ORDER) OrderMode.RANDOM else OrderMode.IN_ORDER
        store.saveOrderMode(next)
        _ui.update { it.copy(orderMode = next) }
        showToast(if (next == OrderMode.RANDOM) "Shuffle: ON" else "Order: Sequential")
    }

    fun toggleAutoSimilar() {
        val next = !_ui.value.autoNextSimilar
        store.saveAutoSimilar(next)
        _ui.update { it.copy(autoNextSimilar = next) }
        showToast(if (next) "Auto-Next Similar: ON" else "Auto-Next Similar: OFF")
    }

    fun toggleTheme() {
        val next = if (_ui.value.themeMode == AppThemeMode.CYBER) AppThemeMode.SPOTIFY else AppThemeMode.CYBER
        store.saveTheme(next)
        _ui.update { it.copy(themeMode = next) }
    }

    fun setFeedTab(tab: FeedTab) {
        _ui.update { it.copy(activeFeedTab = tab) }
    }

    fun addToQueue(track: Track) {
        _ui.update { state ->
            if (state.queue.any { it.id == track.id }) state
            else state.copy(queue = state.queue + track).also { persistQueueSnapshot(it) }
        }
        showToast("Added to Queue")
    }

    fun moveQueueItem(index: Int, delta: Int) {
        _ui.update { state ->
            val target = index + delta
            if (index !in state.queue.indices || target !in state.queue.indices) return@update state
            val mutable = state.queue.toMutableList()
            val item = mutable.removeAt(index)
            mutable.add(target, item)
            val newIdx = mutable.indexOfFirst { it.id == state.currentTrack?.id }
            state.copy(queue = mutable, queueIndex = newIdx).also { persistQueueSnapshot(it) }
        }
    }

    fun removeFromQueue(index: Int) {
        _ui.update { state ->
            if (index !in state.queue.indices) return@update state
            val mutable = state.queue.toMutableList().apply { removeAt(index) }
            val newIdx = mutable.indexOfFirst { it.id == state.currentTrack?.id }
            state.copy(queue = mutable, queueIndex = newIdx).also { persistQueueSnapshot(it) }
        }
    }

    fun clearQueueKeepingCurrent() {
        _ui.update { state ->
            val cur = state.currentTrack
            val nextQueue = if (cur != null) listOf(cur) else emptyList()
            val nextIdx = if (cur != null) 0 else -1
            state.copy(queue = nextQueue, queueIndex = nextIdx, activePlaylistId = null)
                .also { persistQueueSnapshot(it) }
        }
        showToast("Cleared up-next queue")
    }

    fun createPlaylist(name: String) {
        val clean = name.trim()
        if (clean.isBlank()) return
        _ui.update { state ->
            val next = state.playlists + Playlist(id = UUID.randomUUID().toString(), name = clean)
            store.savePlaylists(next)
            state.copy(playlists = next)
        }
        showToast("Playlist \"$clean\" created")
    }

    fun togglePlaylistExpanded(playlistId: String) {
        _ui.update { state ->
            state.copy(expandedPlaylistId = if (state.expandedPlaylistId == playlistId) null else playlistId)
        }
    }

    fun addTrackToPlaylist(track: Track, playlistId: String) {
        _ui.update { state ->
            val updated = state.playlists.map { pl ->
                if (pl.id == playlistId && pl.tracks.none { it.id == track.id }) {
                    pl.copy(tracks = pl.tracks + track)
                } else pl
            }
            store.savePlaylists(updated)
            state.copy(playlists = updated, trackForPlaylistPicker = null)
        }
        showToast("Added to playlist")
    }

    fun startPlaylist(playlist: Playlist, startIndex: Int = 0) {
        val first = playlist.tracks.getOrNull(startIndex) ?: playlist.tracks.firstOrNull()
        if (first == null) {
            showToast("Playlist is empty")
            return
        }
        _ui.update {
            it.copy(
                activePlaylistId = playlist.id,
                queue = playlist.tracks,
                queueIndex = playlist.tracks.indexOfFirst { t -> t.id == first.id },
                activeFeedTab = FeedTab.QUEUE
            ).also { s -> persistQueueSnapshot(s) }
        }
        playTrack(first, addToQueueIfMissing = false, clearPlaylistIfOutside = false)
    }

    fun switchToRadioMode() {
        _ui.update { state ->
            state.copy(activePlaylistId = null).also { persistQueueSnapshot(it) }
        }
        showToast("Radio: Similar Auto-Next")
    }

    fun downloadCurrentOrTrack(track: Track? = _ui.value.currentTrack) {
        val target = track ?: return
        if (_ui.value.downloadedTracks.any {
                it.id == target.id && AudioCacheManager.isLocalUriPlayable(appContext, it.localUri)
            }
        ) {
            showToast("Already in Downloads")
            return
        }
        if (_ui.value.downloadingIds.containsKey(target.id)) {
            showToast("Already downloading...")
            return
        }

        viewModelScope.launch {
            _ui.update { it.copy(downloadingIds = it.downloadingIds + (target.id to 0f)) }
            showToast("Downloading \"${target.title}\"...")

            val resolved = runCatching { YouTubeRepository.resolveAudioStream(target) }.getOrNull()
            if (resolved == null) {
                _ui.update { it.copy(downloadingIds = it.downloadingIds - target.id) }
                showToast("Could not resolve audio stream")
                return@launch
            }

            AudioCacheManager.downloadTrackToMusic(
                context = appContext,
                track = target,
                streamUrl = resolved.streamUrl,
                extension = resolved.extension,
                onProgress = { pct ->
                    _ui.update { it.copy(downloadingIds = it.downloadingIds + (target.id to pct)) }
                }
            ).onSuccess { result ->
                val savedTrack = target.copy(
                    thumbnailUrl = resolved.thumbnailUrl,
                    durationSec = resolved.durationSec,
                    localUri = result.localUri,
                    fileSizeBytes = result.sizeBytes,
                    isCached = true
                )
                _ui.update { state ->
                    val nextDownloads = (listOf(savedTrack) + state.downloadedTracks.filter { it.id != savedTrack.id })
                    store.saveDownloadedTracks(nextDownloads)
                    state.copy(
                        downloadedTracks = nextDownloads,
                        downloadingIds = state.downloadingIds - target.id,
                        currentTrack = if (state.currentTrack?.id == savedTrack.id) savedTrack else state.currentTrack,
                        queue = state.queue.map { if (it.id == savedTrack.id) savedTrack else it }
                    ).also { persistQueueSnapshot(it) }
                }
                showToast("Downloaded to ${result.displayPath}")
            }.onFailure { err ->
                _ui.update { it.copy(downloadingIds = it.downloadingIds - target.id) }
                showToast("Save failed: ${err.localizedMessage ?: "error"}")
            }
        }
    }

    fun deleteDownloadedTrack(track: Track) {
        viewModelScope.launch {
            AudioCacheManager.deleteLocalFile(appContext, track.localUri)
            _ui.update { state ->
                val next = state.downloadedTracks.filter { it.id != track.id }
                store.saveDownloadedTracks(next)
                state.copy(downloadedTracks = next)
            }
            showToast("Removed from Downloads")
        }
    }

    fun searchYouTube(query: String) {
        val clean = query.trim()
        if (clean.isBlank()) return
        viewModelScope.launch {
            _ui.update { it.copy(searchQuery = clean, isSearching = true) }
            runCatching { YouTubeRepository.search(clean, limit = 18) }
                .onSuccess { list ->
                    store.saveLastSearch(clean, list)
                    _ui.update { it.copy(searchResults = list, isSearching = false) }
                }
                .onFailure {
                    _ui.update { it.copy(isSearching = false) }
                    showToast("Search error — check internet")
                }
        }
    }

    fun openSearch(open: Boolean) { _ui.update { it.copy(isSearchOpen = open, isAiOpen = false) } }
    fun openAi(open: Boolean) { _ui.update { it.copy(isAiOpen = open, isSearchOpen = false) } }
    fun selectTrackForAction(track: Track?) { _ui.update { it.copy(selectedTrackForAction = track) } }
    fun openPlaylistPickerFor(track: Track?) { _ui.update { it.copy(trackForPlaylistPicker = track) } }

    fun sendNekoPrompt(raw: String) {
        val text = raw.trim()
        if (text.isBlank()) return
        val lower = text.lowercase()
        appendChat(text, isUser = true)

        when {
            lower.startsWith("play ") -> {
                val q = text.substring(5).trim()
                appendChat("Meow! Searching and playing \"$q\"...", isUser = false)
                viewModelScope.launch {
                    runCatching { YouTubeRepository.search(q, limit = 10) }
                        .onSuccess { list ->
                            if (list.isNotEmpty()) {
                                store.saveLastSearch(q, list)
                                _ui.update { it.copy(searchQuery = q, searchResults = list, isAiOpen = false) }
                                playTrack(list.first())
                            } else appendChat("No tracks found for \"$q\".", isUser = false)
                        }
                        .onFailure { appendChat("Network error searching \"$q\".", isUser = false) }
                }
            }
            lower.startsWith("queue ") -> {
                val q = text.substring(6).trim()
                viewModelScope.launch {
                    val found = runCatching { YouTubeRepository.search(q, limit = 1).firstOrNull() }.getOrNull()
                    if (found != null) {
                        addToQueue(found)
                        appendChat("Queued \"${found.title}\"!", isUser = false)
                    } else appendChat("Couldn't find \"$q\".", isUser = false)
                }
            }
            "speed" in lower -> {
                val num = Regex("(\\d+(?:\\.\\d+)?)").find(lower)?.groupValues?.getOrNull(1)?.toFloatOrNull()
                if (num != null) {
                    setSpeed(num)
                    appendChat("Set speed to ${num.coerceIn(1.0f, 2.5f)}x.", isUser = false)
                } else {
                    cycleSpeed()
                    appendChat("Cycled podcast speed to ${_ui.value.speed}x.", isUser = false)
                }
            }
            "spotify" in lower -> {
                store.saveTheme(AppThemeMode.SPOTIFY)
                _ui.update { it.copy(themeMode = AppThemeMode.SPOTIFY) }
                appendChat("Switched to Classic Spotify theme.", isUser = false)
            }
            "cyber" in lower || "neon" in lower -> {
                store.saveTheme(AppThemeMode.CYBER)
                _ui.update { it.copy(themeMode = AppThemeMode.CYBER) }
                appendChat("Switched to 4-Neon Pitch-Black Cyber theme.", isUser = false)
            }
            "create playlist" in lower -> {
                val name = text.replace(Regex("create playlist", RegexOption.IGNORE_CASE), "").trim()
                    .ifBlank { "Neko Mix" }
                createPlaylist(name)
                appendChat("Created playlist \"$name\".", isUser = false)
            }
            "loop" in lower -> {
                toggleLoop()
                appendChat("Loop is now ${if (_ui.value.isLoop) "ON" else "OFF"}.", isUser = false)
            }
            "shuffle" in lower || "random" in lower -> {
                toggleOrderMode()
                appendChat("Order mode set to ${_ui.value.orderMode.name}.", isUser = false)
            }
            "auto" in lower -> {
                toggleAutoSimilar()
                appendChat("Auto-Next Similar is ${if (_ui.value.autoNextSimilar) "ON" else "OFF"}.", isUser = false)
            }
            "download" in lower || "save" in lower -> {
                downloadCurrentOrTrack()
                appendChat("Downloading current track to Music/Audiooo/.", isUser = false)
            }
            else -> {
                appendChat(
                    "Try: \"play nightcall\", \"queue turbo killer\", \"speed 1.5x\", \"spotify theme\", \"cyber theme\", or \"create playlist Drive\".",
                    isUser = false
                )
            }
        }
    }

    private fun appendChat(text: String, isUser: Boolean) {
        _ui.update { state ->
            state.copy(
                chatMessages = state.chatMessages + ChatMessage(
                    id = UUID.randomUUID().toString(),
                    text = text,
                    isUser = isUser
                )
            )
        }
    }

    fun showToast(msg: String) {
        _ui.update { it.copy(toastMessage = msg) }
        viewModelScope.launch {
            delay(2500L)
            _ui.update { if (it.toastMessage == msg) it.copy(toastMessage = null) else it }
        }
    }

    fun dismissToast() { _ui.update { it.copy(toastMessage = null) } }

    override fun onCleared() {
        controller?.release()
        controller = null
        super.onCleared()
    }
}
