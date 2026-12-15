package com.audiooo.phone.player

import android.content.ComponentName
import android.content.Context
import android.media.AudioManager
import android.net.Uri
import android.os.PowerManager
import androidx.annotation.OptIn
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.audiooo.phone.data.CloudAnalyticsSync
import com.audiooo.phone.data.ListeningDatabase
import com.audiooo.phone.data.LocalLibraryStore
import com.audiooo.phone.data.YouTubeRepository
import com.audiooo.phone.model.AppThemeMode
import com.audiooo.phone.model.ChatMessage
import com.audiooo.phone.model.DOWNLOADS_PLAYLIST_ID
import com.audiooo.phone.model.FeedTab
import com.audiooo.phone.model.OrderMode
import com.audiooo.phone.model.PlaybackSourceMode
import com.audiooo.phone.model.Playlist
import com.audiooo.phone.model.Track
import com.audiooo.phone.ui.PlayerUiState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

@OptIn(UnstableApi::class)
object PlaybackCoordinator {

    private lateinit var appContext: Context
    private lateinit var store: LocalLibraryStore
    private lateinit var listeningDb: ListeningDatabase
    private lateinit var audioManager: AudioManager
    private lateinit var powerManager: PowerManager

    private val engineScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val speeds = listOf(1.0f, 1.25f, 1.5f, 1.75f, 2.0f, 2.5f)

    private val _ui = MutableStateFlow(PlayerUiState())
    val ui: StateFlow<PlayerUiState> = _ui.asStateFlow()

    private var activePlayer: ExoPlayer? = null
    private var mediaController: MediaController? = null
    private var playJob: Job? = null
    private var prefetchJob: Job? = null
    private var windowPrefetchJob: Job? = null
    private var cloudSyncJob: Job? = null
    private var tickerJob: Job? = null
    private val downloadJobs = ConcurrentHashMap<String, Job>()
    private var stagedNextTrack: Track? = null
    private var stagedNextClearsPlaylist: Boolean = false
    private var pendingResumeSeekMs: Long = 0L
    private var initialized = false

    fun init(context: Context) {
        if (initialized) return
        synchronized(this) {
            if (initialized) return
            appContext = context.applicationContext
            store = LocalLibraryStore(appContext)
            listeningDb = ListeningDatabase(appContext)
            audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            powerManager = appContext.getSystemService(Context.POWER_SERVICE) as PowerManager

            val savedQueue = store.loadQueueState()
            val allDownloads = store.loadDownloadedTracks()
            val verifiedDownloads = allDownloads.filter {
                AudioCacheManager.isLocalUriPlayable(appContext, it.localUri)
            }
            if (verifiedDownloads.size != allDownloads.size) {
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
            pendingResumeSeekMs = savedQueue.positionMs

            val customPlaylists = store.loadPlaylists().filter { it.id != DOWNLOADS_PLAYLIST_ID }
            val initialPlaylists = withDownloadsPlaylist(customPlaylists, verifiedDownloads)
            val initialMetrics = runCatching { listeningDb.getSummary() }.getOrDefault(
                com.audiooo.phone.model.MetricsSummary()
            )
            val initialPending = runCatching { listeningDb.getPendingSyncCount() }.getOrDefault(0L)
            val initialMode = if (savedQueue.activePlaylistId != null) {
                PlaybackSourceMode.PLAYLIST
            } else {
                PlaybackSourceMode.RADIO
            }

            _ui.value = PlayerUiState(
                themeMode = store.loadTheme(),
                autoNextSimilar = store.loadAutoSimilar(),
                playlistSpilloverToSimilar = store.loadPlaylistLoopSpillover(),
                orderMode = store.loadOrderMode(),
                playlists = initialPlaylists,
                volumePercent = readSystemVolumeFraction(),
                speed = savedQueue.speed,
                isLoop = savedQueue.isLoop,
                queue = restoredQueue,
                queueIndex = restoredIdx,
                playbackSourceMode = initialMode,
                activePlaylistId = savedQueue.activePlaylistId,
                positionMs = savedQueue.positionMs,
                durationMs = (restoredCurrent?.durationSec ?: 0L) * 1000L,
                downloadedTracks = verifiedDownloads,
                searchQuery = savedQuery,
                searchResults = savedResults,
                similarTracks = savedResults,
                currentTrack = restoredCurrent,
                analyticsEnabled = store.loadAnalyticsEnabled(),
                prefetchMinutes = store.loadPrefetchMinutes(),
                doubleTapSeekSec = store.loadDoubleTapSeekSec(),
                profileId = store.loadProfileId(),
                analyticsEndpointUrl = store.loadAnalyticsEndpoint(),
                analyticsSyncKey = store.loadAnalyticsSyncKey(),
                pendingSyncEvents = initialPending,
                metricsSummary = initialMetrics,
                ephemeralCacheBytes = AudioCacheManager.getEphemeralCacheBytes(appContext)
            )

            if (savedResults.isEmpty()) {
                loadInitialFeed()
            }
            startProgressTicker()
            initialized = true
        }
    }

    fun ensureServiceConnected() {
        if (activePlayer != null || mediaController != null) return
        val token = SessionToken(appContext, ComponentName(appContext, AudioPlaybackService::class.java))
        val future = MediaController.Builder(appContext, token).buildAsync()
        future.addListener({
            mediaController = runCatching { future.get() }.getOrNull()
        }, ContextCompat.getMainExecutor(appContext))
    }

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            _ui.update { it.copy(isPlaying = isPlaying) }
            if (!isPlaying) {
                flushStateSync(synchronous = false)
            }
        }

        override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
            val newId = mediaItem?.mediaId ?: return
            val previousTrack = _ui.value.currentTrack
            if (previousTrack?.id == newId) return

            previousTrack?.let { prev ->
                recordMetricEvent(prev, ListeningDatabase.EVENT_COMPLETE)
            }

            // Native gapless handoff inside ExoPlayer (works reliably even with screen locked!)
            val staged = stagedNextTrack?.takeIf { it.id == newId }
            val clearPlaylist = stagedNextClearsPlaylist
            _ui.update { state ->
                val existingIdx = state.queue.indexOfFirst { it.id == newId }
                val matched = staged
                    ?: (if (existingIdx >= 0) state.queue[existingIdx] else null)
                    ?: state.similarTracks.firstOrNull { it.id == newId }
                    ?: state.downloadedTracks.firstOrNull { it.id == newId }
                    ?: state.playlists.asSequence().flatMap { it.tracks.asSequence() }.firstOrNull { it.id == newId }
                    ?: return@update state

                state.copy(
                    currentTrack = matched,
                    queueIndex = if (existingIdx >= 0) existingIdx else state.queueIndex,
                    playbackSourceMode = if (clearPlaylist) PlaybackSourceMode.RADIO else state.playbackSourceMode,
                    activePlaylistId = if (clearPlaylist) null else state.activePlaylistId,
                    positionMs = 0L,
                    durationMs = activePlayer?.duration?.coerceAtLeast(0L) ?: (matched.durationSec * 1000L),
                    isBuffering = false
                )
            }

            stagedNextTrack = null
            stagedNextClearsPlaylist = false
            flushStateSync(synchronous = false)

            // Record start & stage the next song
            _ui.value.currentTrack?.let { current ->
                recordMetricEvent(current, ListeningDatabase.EVENT_PLAY_START)
                schedulePrefetchAndStageNext(current, refreshRelated = _ui.value.activePlaylistId == null)
            }
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            val player = activePlayer ?: return
            _ui.update {
                it.copy(
                    isBuffering = playbackState == Player.STATE_BUFFERING,
                    durationMs = player.duration.coerceAtLeast(0L)
                )
            }
            if (playbackState == Player.STATE_ENDED) {
                handleTrackEndedFallback()
            }
        }

        override fun onPlayerError(error: PlaybackException) {
            val track = _ui.value.currentTrack ?: return
            YouTubeRepository.evictStream(track.id)
            showToast("Stream expired — refreshing audio...")
            playTrack(track, addToQueueIfMissing = false, forceOnlineRefresh = true)
        }
    }

    fun attachPlayer(player: ExoPlayer) {
        activePlayer?.removeListener(playerListener)
        activePlayer = player
        player.repeatMode = if (_ui.value.isLoop) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
        player.addListener(playerListener)

        val runningMediaId = player.currentMediaItem?.mediaId
        if (!runningMediaId.isNullOrBlank()) {
            _ui.update { state ->
                val qIdx = state.queue.indexOfFirst { it.id == runningMediaId }
                val matched = if (qIdx >= 0) state.queue[qIdx] else state.currentTrack
                state.copy(
                    currentTrack = matched,
                    queueIndex = if (qIdx >= 0) qIdx else state.queueIndex,
                    isPlaying = player.isPlaying,
                    positionMs = player.currentPosition.coerceAtLeast(0L),
                    durationMs = player.duration.coerceAtLeast(0L)
                )
            }
        }
    }

    fun detachPlayer() {
        flushStateSync(synchronous = true)
        activePlayer?.removeListener(playerListener)
        activePlayer = null
    }

    fun flushStateSync(synchronous: Boolean = true) {
        val state = _ui.value
        val pos = activePlayer?.currentPosition?.coerceAtLeast(0L) ?: state.positionMs
        store.saveQueueState(
            queue = state.queue,
            queueIndex = state.queueIndex,
            activePlaylistId = state.activePlaylistId,
            positionMs = pos,
            speed = state.speed,
            isLoop = state.isLoop,
            synchronous = synchronous
        )
        if (synchronous) {
            saveCustomPlaylistsOnly(state.playlists, synchronous = true)
            store.saveDownloadedTracks(state.downloadedTracks, synchronous = true)
        }
    }

    private fun withDownloadsPlaylist(customPlaylists: List<Playlist>, downloads: List<Track>): List<Playlist> {
        val dlFolder = Playlist(
            id = DOWNLOADS_PLAYLIST_ID,
            name = "Downloads",
            tracks = downloads,
            isDownloadsFolder = true
        )
        return listOf(dlFolder) + customPlaylists.filter { it.id != DOWNLOADS_PLAYLIST_ID && !it.isDownloadsFolder }
    }

    private fun saveCustomPlaylistsOnly(playlists: List<Playlist>, synchronous: Boolean = false) {
        val customOnly = playlists.filter { it.id != DOWNLOADS_PLAYLIST_ID && !it.isDownloadsFolder }
        store.savePlaylists(customOnly, synchronous = synchronous)
    }

    private fun activeWindowSeconds(): Long {
        val mins = _ui.value.prefetchMinutes
        return if (mins <= 0) 0L else mins.toLong() * 60L
    }

    private fun recordMetricEvent(track: Track, eventType: String, listenDeltaSec: Long = 0L) {
        if (!initialized || !_ui.value.analyticsEnabled) return
        val state = _ui.value
        val posSec = (state.positionMs / 1000L).coerceAtLeast(0L)
        engineScope.launch(Dispatchers.IO) {
            runCatching {
                listeningDb.recordEvent(
                    profileId = state.profileId,
                    track = track,
                    eventType = eventType,
                    positionSec = posSec,
                    speed = state.speed,
                    listenDeltaSec = listenDeltaSec
                )
                val summary = listeningDb.getSummary()
                val pending = listeningDb.getPendingSyncCount()
                _ui.update { it.copy(metricsSummary = summary, pendingSyncEvents = pending) }
            }
        }
    }

    fun onAppBackgroundOrExit() {
        if (!initialized) return
        flushStateSync(synchronous = false)
        if (_ui.value.analyticsEnabled) {
            syncAnalyticsNow(showFeedback = false)
        }
    }

    private suspend fun performSyncUpload(showFeedback: Boolean) {
        val state = _ui.value
        val url = state.analyticsEndpointUrl.trim()
        if (url.isBlank() || !YouTubeRepository.isOnline(appContext)) {
            if (showFeedback) {
                showToast(if (url.isBlank()) "Enter Vercel Analytics URL first" else "Offline — will sync when online")
            }
            return
        }

        val unsynced = listeningDb.getUnsyncedEvents(limit = 200)
        val allMetrics = listeningDb.getAllSongMetrics()
        if (unsynced.isEmpty() && allMetrics.isEmpty() && !showFeedback) return

        CloudAnalyticsSync.pushBatch(
            baseUrl = url,
            syncKey = state.analyticsSyncKey,
            profileId = state.profileId,
            appVersion = "1.6.1",
            downloadsCount = state.downloadedTracks.size,
            playlists = state.playlists,
            events = unsynced,
            metrics = allMetrics
        ).onSuccess { res ->
            if (unsynced.isNotEmpty()) {
                listeningDb.markEventsSynced(unsynced.map { it.rowId })
            }
            val pending = listeningDb.getPendingSyncCount()
            _ui.update {
                it.copy(
                    pendingSyncEvents = pending,
                    lastSyncedStatus = "Synced ${res.syncedEventCount} events (${res.syncedMetricCount} tracks)"
                )
            }
            if (showFeedback) {
                showToast("Synced ${res.syncedEventCount} events to Vercel")
            }
        }.onFailure { err ->
            val msg = err.localizedMessage ?: "Sync failed"
            _ui.update { it.copy(lastSyncedStatus = "Sync error: $msg") }
            if (showFeedback) {
                showToast("Sync error: $msg")
            }
        }
    }

    fun syncAnalyticsNow(showFeedback: Boolean = false) {
        if (!initialized) return
        if (cloudSyncJob?.isActive == true && !showFeedback) return
        cloudSyncJob?.cancel()
        cloudSyncJob = engineScope.launch(Dispatchers.IO) {
            performSyncUpload(showFeedback)
        }
    }

    private fun ensureSlidingWindowAhead(track: Track, posMs: Long, durMs: Long) {
        if (track.localUri != null) return
        val windowSec = activeWindowSeconds()
        if (windowSec <= 0L) return
        if (track.durationSec in 1L..windowSec) return
        if (!YouTubeRepository.isOnline(appContext)) return

        val runwayThreshold = (windowSec / 2L).coerceAtMost(600L) // Refill below 10 min for 25m window
        val runwayAhead = AudioCacheManager.getCachedRunwaySecondsAhead(
            context = appContext,
            track = track,
            positionMs = posMs,
            durationMs = durMs,
            windowSeconds = windowSec
        )
        if (runwayAhead >= runwayThreshold) return

        windowPrefetchJob?.cancel()
        windowPrefetchJob = engineScope.launch {
            val streamUrl = track.streamUrl
                ?: runCatching { YouTubeRepository.resolveAudioStream(track).streamUrl }.getOrNull()
                ?: return@launch
            AudioCacheManager.prefetchSlidingWindow(
                context = appContext,
                track = track,
                streamUrl = streamUrl,
                startPositionMs = posMs,
                windowSeconds = windowSec
            )
            refreshCacheMetrics()
        }
    }

    /**
     * Called when app is removed from Recents or background service shuts down cleanly.
     * Remembers needed state (queue, resume timestamp, playlists, downloads) and wipes unneeded cache.
     */
    fun onTaskRemovedOrStopped(clearAllEphemeral: Boolean) {
        flushStateSync(synchronous = true)
        if (_ui.value.analyticsEnabled && YouTubeRepository.isOnline(appContext)) {
            runCatching {
                runBlocking(Dispatchers.IO) {
                    withTimeoutOrNull(1800L) {
                        performSyncUpload(showFeedback = false)
                    }
                }
            }
        }
        if (clearAllEphemeral) {
            YouTubeRepository.clearMemoryStreamCache()
            runBlocking(Dispatchers.IO) {
                AudioCacheManager.clearEphemeralCache(appContext)
            }
            _ui.update { it.copy(ephemeralCacheBytes = 0L) }
        } else {
            val keepIds = buildSet {
                _ui.value.currentTrack?.id?.let(::add)
                pickNextTrackCandidate()?.id?.let(::add)
            }
            engineScope.launch {
                AudioCacheManager.pruneCacheKeeping(appContext, keepIds)
                refreshCacheMetrics()
            }
        }
    }

    fun clearEphemeralCacheNow() {
        engineScope.launch {
            val keepIds = buildSet {
                if (_ui.value.isPlaying) {
                    _ui.value.currentTrack?.id?.let(::add)
                }
            }
            YouTubeRepository.clearMemoryStreamCache()
            AudioCacheManager.clearEphemeralCache(appContext, preserveTrackIds = keepIds)
            refreshCacheMetrics()
            showToast("Cleaned temporary stream & image cache")
        }
    }

    private fun refreshCacheMetrics() {
        val bytes = AudioCacheManager.getEphemeralCacheBytes(appContext)
        _ui.update { it.copy(ephemeralCacheBytes = bytes) }
    }

    private fun readSystemVolumeFraction(): Float {
        val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val cur = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
        return (cur.toFloat() / max.toFloat()).coerceIn(0f, 1f)
    }

    private fun startProgressTicker() {
        tickerJob?.cancel()
        tickerJob = engineScope.launch {
            var tickCount = 0
            while (isActive) {
                val player = activePlayer
                if (player != null && player.isPlaying) {
                    val cur = player.currentPosition.coerceAtLeast(0L)
                    val dur = player.duration.coerceAtLeast(0L)
                    _ui.update { it.copy(positionMs = cur, durationMs = dur) }
                    tickCount++
                    if (tickCount % 10 == 0) {
                        flushStateSync(synchronous = false)
                    }
                    if (tickCount % 60 == 0) {
                        _ui.value.currentTrack?.let { curTrack ->
                            recordMetricEvent(curTrack, ListeningDatabase.EVENT_LISTEN_TICK, listenDeltaSec = 30L)
                            ensureSlidingWindowAhead(curTrack, cur, dur)
                        }
                    }
                }
                delay(500L)
            }
        }
    }

    private fun loadInitialFeed() {
        engineScope.launch {
            if (!YouTubeRepository.isOnline(appContext)) return@launch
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
        addToQueueIfMissing: Boolean = false,
        clearPlaylistIfOutside: Boolean = true,
        forceOnlineRefresh: Boolean = false,
        resumeFromMs: Long = 0L,
        overrideSourceMode: PlaybackSourceMode? = null
    ) {
        val prevTrack = _ui.value.currentTrack
        val prevPosMs = activePlayer?.currentPosition?.coerceAtLeast(0L) ?: _ui.value.positionMs
        if (prevTrack != null && prevTrack.id != track.id && prevPosMs in 1_000L..20_000L) {
            recordMetricEvent(prevTrack, ListeningDatabase.EVENT_SKIP_EARLY)
        }
        recordMetricEvent(track, ListeningDatabase.EVENT_PLAY_START)

        ensureServiceConnected()
        playJob?.cancel()
        playJob = engineScope.launch {
            val wakeLock = acquireBriefWakeLock("audiooo:playTrack", 20_000L)
            try {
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
                    val nextMode = overrideSourceMode ?: when {
                        nextPlId != null -> PlaybackSourceMode.PLAYLIST
                        state.playbackSourceMode == PlaybackSourceMode.QUEUE && existingIdx >= 0 -> PlaybackSourceMode.QUEUE
                        else -> PlaybackSourceMode.RADIO
                    }
                    val idx = if (nextMode == PlaybackSourceMode.RADIO && !addToQueueIfMissing) {
                        // Keep queueIndex at end when transitioning from completed Queue to Similar Radio
                        state.queue.lastIndex.coerceAtLeast(-1)
                    } else {
                        newQueue.indexOfFirst { it.id == track.id }
                    }

                    state.copy(
                        currentTrack = track.copy(localUri = resolvedLocalUri ?: track.localUri),
                        isBuffering = resolvedLocalUri == null,
                        playbackSourceMode = nextMode,
                        activePlaylistId = if (nextMode == PlaybackSourceMode.RADIO) null else nextPlId,
                        queue = newQueue,
                        queueIndex = idx,
                        positionMs = resumeFromMs
                    ).also {
                        store.saveQueueState(it.queue, it.queueIndex, it.activePlaylistId, resumeFromMs, it.speed, it.isLoop)
                    }
                }

                if (resolvedLocalUri != null) {
                    val offlineTrack = track.copy(localUri = resolvedLocalUri, isCached = true)
                    startPlaybackUri(
                        track = offlineTrack,
                        playUri = Uri.parse(resolvedLocalUri),
                        useCustomCacheKey = false,
                        resumeFromMs = resumeFromMs
                    )
                    schedulePrefetchAndStageNext(offlineTrack, refreshRelated = false)
                    return@launch
                }

                if (!YouTubeRepository.isOnline(appContext) && !AudioCacheManager.isTrackCached(appContext, track.id)) {
                    _ui.update { it.copy(isBuffering = false) }
                    showToast("Offline — pick a song from Downloads")
                    return@launch
                }

                runCatching { YouTubeRepository.resolveAudioStream(track, bypassCache = forceOnlineRefresh) }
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
                            )
                        }

                        startPlaybackUri(
                            track = updatedTrack,
                            playUri = Uri.parse(resolved.streamUrl),
                            useCustomCacheKey = true,
                            resumeFromMs = resumeFromMs
                        )

                        schedulePrefetchAndStageNext(
                            currentTrack = updatedTrack,
                            currentStreamUrl = resolved.streamUrl,
                            refreshRelated = false
                        )
                    }
                    .onFailure { err ->
                        _ui.update { it.copy(isBuffering = false) }
                        showToast("Play error: ${err.localizedMessage ?: "Network failed"}")
                    }
            } finally {
                releaseWakeLockSafely(wakeLock)
            }
        }
    }

    private fun schedulePrefetchAndStageNext(
        currentTrack: Track,
        currentStreamUrl: String? = null,
        refreshRelated: Boolean
    ) {
        prefetchJob?.cancel()
        prefetchJob = engineScope.launch {
            if (!currentStreamUrl.isNullOrBlank()) {
                val startMs = pendingResumeSeekMs.takeIf { it > 0L } ?: _ui.value.positionMs
                AudioCacheManager.prefetchSlidingWindow(
                    context = appContext,
                    track = currentTrack,
                    streamUrl = currentStreamUrl,
                    startPositionMs = startMs,
                    windowSeconds = activeWindowSeconds()
                )
            }

            if (refreshRelated && currentTrack.youtubeUrl.isNotBlank() && YouTubeRepository.isOnline(appContext)) {
                runCatching { YouTubeRepository.resolveAudioStream(currentTrack) }
                    .onSuccess { res ->
                        if (res.relatedTracks.isNotEmpty()) {
                            _ui.update { state ->
                                state.copy(
                                    similarTracks = res.relatedTracks.map { r ->
                                        val dl = state.downloadedTracks.firstOrNull { it.id == r.id }
                                        r.copy(
                                            isCached = dl != null || AudioCacheManager.isTrackCached(appContext, r.id),
                                            localUri = dl?.localUri,
                                            fileSizeBytes = dl?.fileSizeBytes ?: 0L
                                        )
                                    }
                                )
                            }
                        }
                    }
            }

            stageNextCandidateIntoPlayer()

            val keepIds = buildSet {
                _ui.value.queue.forEach { add(it.id) }
                pickNextTrackCandidate()?.id?.let(::add)
            }
            AudioCacheManager.pruneCacheKeeping(appContext, keepIds)
            refreshCacheMetrics()
        }
    }

    /**
     * Resolves & appends the next Queue/Playlist/Auto-Next Similar track directly into ExoPlayer
     * so background transitions happen gaplessly without waiting for CPU wakeup at STATE_ENDED.
     */
    private suspend fun stageNextCandidateIntoPlayer() {
        val decision = resolveNextCandidate()
        val next = decision?.first
        val clearsPlaylist = decision?.second == true
        val player = activePlayer ?: return
        if (next == null || _ui.value.isLoop) {
            clearStagedAfterCurrent(player)
            stagedNextTrack = null
            stagedNextClearsPlaylist = false
            return
        }

        val offlineEntry = _ui.value.downloadedTracks.firstOrNull { it.id == next.id }
        val localUri = (next.localUri ?: offlineEntry?.localUri)
            ?.takeIf { AudioCacheManager.isLocalUriPlayable(appContext, it) }

        if (localUri != null) {
            val ready = next.copy(localUri = localUri, isCached = true)
            stagedNextTrack = ready
            stagedNextClearsPlaylist = clearsPlaylist
            setPlayerUpcomingItem(player, buildMediaItem(ready, Uri.parse(localUri), useCustomCacheKey = false))
            return
        }

        if (!YouTubeRepository.isOnline(appContext)) return

        runCatching { YouTubeRepository.resolveAudioStream(next) }
            .onSuccess { res ->
                val rich = next.copy(
                    streamUrl = res.streamUrl,
                    streamBitrateKbps = res.bitrateKbps,
                    durationSec = res.durationSec,
                    thumbnailUrl = res.thumbnailUrl,
                    isCached = true
                )
                AudioCacheManager.prefetchSlidingWindow(
                    context = appContext,
                    track = rich,
                    streamUrl = res.streamUrl,
                    startPositionMs = 0L,
                    windowSeconds = activeWindowSeconds()
                )
                // Re-check player is still on the same track before staging
                val bound = activePlayer ?: return@onSuccess
                if (bound.currentMediaItem?.mediaId == _ui.value.currentTrack?.id) {
                    stagedNextTrack = rich
                    stagedNextClearsPlaylist = clearsPlaylist
                    setPlayerUpcomingItem(bound, buildMediaItem(rich, Uri.parse(res.streamUrl), useCustomCacheKey = true))
                }
            }
    }

    private fun setPlayerUpcomingItem(player: ExoPlayer, nextItem: MediaItem) {
        val curIdx = player.currentMediaItemIndex
        val nextIdx = curIdx + 1
        if (nextIdx < player.mediaItemCount && player.getMediaItemAt(nextIdx).mediaId == nextItem.mediaId) {
            return
        }
        clearStagedAfterCurrent(player)
        player.addMediaItem(nextItem)
    }

    private fun clearStagedAfterCurrent(player: ExoPlayer) {
        val removeFrom = (player.currentMediaItemIndex + 1).coerceAtLeast(0)
        if (removeFrom < player.mediaItemCount) {
            player.removeMediaItems(removeFrom, player.mediaItemCount)
        }
    }

    private fun refreshStagedUpcomingInBackground() {
        val cur = _ui.value.currentTrack ?: return
        engineScope.launch { stageNextCandidateIntoPlayer() }
    }

    private fun startPlaybackUri(
        track: Track,
        playUri: Uri,
        useCustomCacheKey: Boolean,
        resumeFromMs: Long
    ) {
        val player = activePlayer
        if (player == null) {
            ensureServiceConnected()
            engineScope.launch {
                repeat(20) {
                    delay(100L)
                    activePlayer?.let { bound ->
                        applyMediaItemToPlayer(bound, track, playUri, useCustomCacheKey, resumeFromMs)
                        return@launch
                    }
                }
            }
            return
        }
        applyMediaItemToPlayer(player, track, playUri, useCustomCacheKey, resumeFromMs)
    }

    private fun applyMediaItemToPlayer(
        player: ExoPlayer,
        track: Track,
        playUri: Uri,
        useCustomCacheKey: Boolean,
        resumeFromMs: Long
    ) {
        stagedNextTrack = null
        player.repeatMode = if (_ui.value.isLoop) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
        player.setMediaItem(buildMediaItem(track, playUri, useCustomCacheKey))
        if (resumeFromMs > 1500L) {
            player.seekTo(resumeFromMs)
        }
        player.setPlaybackSpeed(_ui.value.speed)
        player.prepare()
        player.play()
    }

    private fun buildMediaItem(track: Track, playUri: Uri, useCustomCacheKey: Boolean): MediaItem {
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
        return builder.build()
    }

    private fun pickNextTrackCandidate(): Track? = resolveNextCandidate()?.first

    /**
     * Returns Pair(nextTrack, shouldReturnToRadio).
     * Exact user playback rule:
     * - If playing from Playlist (Play All / Playlist tap): strictly follows that Playlist!
     * - If playing from Queue (or Queue has up-next items in Radio mode): plays remaining Queue, then transitions cleanly to Similar Radio!
     * - Offline safety: falls back to Downloads when network unavailable.
     * - Radio: follows Similar tracks (`autoNextSimilar`).
     */
    private fun resolveNextCandidate(): Pair<Track, Boolean>? {
        val state = _ui.value
        val curId = state.currentTrack?.id

        // 1. Explicit Playlist mode: always auto-play from active Playlist (ignoring unrelated Queue items)
        val activePlaylist = if (state.playbackSourceMode == PlaybackSourceMode.PLAYLIST) {
            state.activePlaylistId?.let { id -> state.playlists.firstOrNull { it.id == id } }
        } else null

        if (activePlaylist != null && activePlaylist.tracks.isNotEmpty()) {
            val idx = activePlaylist.tracks.indexOfFirst { it.id == curId }
            if (state.orderMode == OrderMode.RANDOM) {
                val pool = activePlaylist.tracks.filter { it.id != curId }.ifEmpty { activePlaylist.tracks }
                return pool.random() to false
            }
            val nextInList = if (idx >= 0) activePlaylist.tracks.getOrNull(idx + 1) else activePlaylist.tracks.firstOrNull()
            if (nextInList != null) {
                return nextInList to false
            }
            // End of playlist: optional spillover to Similar Radio (except offline-pinned Downloads)
            if (state.playlistSpilloverToSimilar &&
                !activePlaylist.isDownloadsFolder &&
                state.autoNextSimilar &&
                state.similarTracks.isNotEmpty() &&
                YouTubeRepository.isOnline(appContext)
            ) {
                return state.similarTracks.first() to true
            }
            return activePlaylist.tracks.first() to false
        }

        // 2. Queue mode (or upcoming Queue items in Radio mode): play through Queue, then fall through to Similar
        if (state.queue.isNotEmpty()) {
            val upcoming = state.queue.indices.filter { it > state.queueIndex }
            if (upcoming.isNotEmpty()) {
                val pickIdx = if (state.orderMode == OrderMode.RANDOM) upcoming.random() else upcoming.first()
                return state.queue[pickIdx] to false
            }
        }

        // 3. Offline fallback to Downloads
        if (!YouTubeRepository.isOnline(appContext) && state.downloadedTracks.isNotEmpty()) {
            val off = state.downloadedTracks.firstOrNull { it.id != curId } ?: state.downloadedTracks.first()
            return off to false
        }

        // 4. Queue finished (or Radio mode): continue with Similar Radio!
        if (state.autoNextSimilar && state.similarTracks.isNotEmpty()) {
            val pool = state.similarTracks.filter { it.id != curId }.ifEmpty { state.similarTracks }
            val pick = if (state.orderMode == OrderMode.RANDOM) pool.random() else pool.first()
            return pick to true
        }
        return null
    }

    private fun handleTrackEndedFallback() {
        val state = _ui.value
        if (state.isLoop) {
            activePlayer?.seekTo(0L)
            activePlayer?.play()
            return
        }
        state.currentTrack?.let { recordMetricEvent(it, ListeningDatabase.EVENT_COMPLETE) }
        val decision = resolveNextCandidate()
        if (decision != null) {
            playTrack(
                track = decision.first,
                addToQueueIfMissing = false,
                clearPlaylistIfOutside = decision.second,
                overrideSourceMode = if (decision.second) PlaybackSourceMode.RADIO else null
            )
        }
    }

    private fun acquireBriefWakeLock(tag: String, timeoutMs: Long): PowerManager.WakeLock? {
        return runCatching {
            powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, tag).apply {
                setReferenceCounted(false)
                acquire(timeoutMs)
            }
        }.getOrNull()
    }

    private fun releaseWakeLockSafely(wl: PowerManager.WakeLock?) {
        runCatching {
            if (wl != null && wl.isHeld) wl.release()
        }
    }

    fun togglePlayPause() {
        val player = activePlayer
        if (player == null || player.mediaItemCount == 0) {
            val cur = _ui.value.currentTrack ?: return
            val resumeAt = pendingResumeSeekMs
            pendingResumeSeekMs = 0L
            playTrack(cur, addToQueueIfMissing = true, resumeFromMs = resumeAt)
            return
        }
        if (player.isPlaying) player.pause() else player.play()
    }

    fun nextTrack() {
        val player = activePlayer
        if (player != null && player.hasNextMediaItem()) {
            player.seekToNextMediaItem()
            return
        }
        val decision = resolveNextCandidate()
        if (decision != null) {
            playTrack(
                track = decision.first,
                addToQueueIfMissing = false,
                clearPlaylistIfOutside = decision.second,
                overrideSourceMode = if (decision.second) PlaybackSourceMode.RADIO else null
            )
        } else {
            showToast("End of queue")
        }
    }

    fun previousTrack() {
        val player = activePlayer
        if (player != null && player.currentPosition > 4000L) {
            player.seekTo(0L)
            return
        }
        val state = _ui.value
        val activePlaylist = state.activePlaylistId?.let { id ->
            state.playlists.firstOrNull { it.id == id }
        }
        if (activePlaylist != null && activePlaylist.tracks.isNotEmpty()) {
            val idx = activePlaylist.tracks.indexOfFirst { it.id == state.currentTrack?.id }
            if (idx > 0) {
                playTrack(activePlaylist.tracks[idx - 1], addToQueueIfMissing = false, clearPlaylistIfOutside = false)
                return
            }
        }
        val prevIdx = state.queueIndex - 1
        if (prevIdx in state.queue.indices) {
            playTrack(state.queue[prevIdx], addToQueueIfMissing = false, clearPlaylistIfOutside = false)
        } else {
            player?.seekTo(0L)
        }
    }

    fun seekTo(ms: Long) {
        val target = ms.coerceAtLeast(0L)
        activePlayer?.seekTo(target)
        _ui.update { it.copy(positionMs = target) }
        _ui.value.currentTrack?.let { curTrack ->
            val dur = activePlayer?.duration?.coerceAtLeast(0L) ?: _ui.value.durationMs
            ensureSlidingWindowAhead(curTrack, target, dur)
        }
        flushStateSync(synchronous = false)
    }

    fun seekBy(deltaMs: Long) {
        val player = activePlayer
        val cur = player?.currentPosition?.coerceAtLeast(0L) ?: _ui.value.positionMs
        val rawDur = player?.duration?.takeIf { it > 0L }
            ?: ((_ui.value.currentTrack?.durationSec ?: 0L) * 1000L)
        val maxDur = if (rawDur > 0L) rawDur else Long.MAX_VALUE
        val target = (cur + deltaMs).coerceIn(0L, maxDur)
        seekTo(target)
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
        setSpeed(speeds[idx])
    }

    fun setSpeed(value: Float) {
        val clamped = value.coerceIn(1.0f, 2.5f)
        activePlayer?.setPlaybackSpeed(clamped)
        _ui.update { it.copy(speed = clamped) }
        flushStateSync(synchronous = false)
        showToast("Speed: ${clamped}x")
    }

    fun toggleLoop() {
        val next = !_ui.value.isLoop
        activePlayer?.repeatMode = if (next) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
        _ui.update { it.copy(isLoop = next) }
        flushStateSync(synchronous = false)
        refreshStagedUpcomingInBackground()
        showToast(if (next) "Loop: ON" else "Loop: OFF")
    }

    fun toggleOrderMode() {
        val next = if (_ui.value.orderMode == OrderMode.IN_ORDER) OrderMode.RANDOM else OrderMode.IN_ORDER
        store.saveOrderMode(next)
        _ui.update { it.copy(orderMode = next) }
        refreshStagedUpcomingInBackground()
        showToast(if (next == OrderMode.RANDOM) "Shuffle: ON" else "Order: Sequential")
    }

    fun toggleAutoSimilar() {
        val next = !_ui.value.autoNextSimilar
        store.saveAutoSimilar(next)
        _ui.update { it.copy(autoNextSimilar = next) }
        refreshStagedUpcomingInBackground()
        showToast(if (next) "Auto-Next Similar: ON" else "Auto-Next Similar: OFF")
    }

    fun setPlaylistSpillover(spillover: Boolean) {
        store.savePlaylistLoopSpillover(spillover)
        _ui.update { it.copy(playlistSpilloverToSimilar = spillover) }
        refreshStagedUpcomingInBackground()
        showToast(if (spillover) "After Playlist → Similar Radio" else "Playlist loops inside itself")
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
            else state.copy(queue = state.queue + track)
        }
        flushStateSync(synchronous = false)
        refreshStagedUpcomingInBackground()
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
            state.copy(queue = mutable, queueIndex = newIdx)
        }
        flushStateSync(synchronous = false)
        refreshStagedUpcomingInBackground()
    }

    fun removeFromQueue(index: Int) {
        _ui.update { state ->
            if (index !in state.queue.indices) return@update state
            val mutable = state.queue.toMutableList().apply { removeAt(index) }
            val newIdx = mutable.indexOfFirst { it.id == state.currentTrack?.id }
            state.copy(queue = mutable, queueIndex = newIdx)
        }
        flushStateSync(synchronous = false)
        refreshStagedUpcomingInBackground()
    }

    fun clearQueueKeepingCurrent() {
        _ui.update { state ->
            val cur = state.currentTrack
            val nextQueue = if (cur != null) listOf(cur) else emptyList()
            val nextIdx = if (cur != null) 0 else -1
            state.copy(queue = nextQueue, queueIndex = nextIdx, activePlaylistId = null)
        }
        flushStateSync(synchronous = false)
        refreshStagedUpcomingInBackground()
        showToast("Cleared up-next queue")
    }

    fun createPlaylist(name: String) {
        val clean = name.trim()
        if (clean.isBlank()) return
        _ui.update { state ->
            val next = state.playlists + Playlist(id = UUID.randomUUID().toString(), name = clean)
            saveCustomPlaylistsOnly(next)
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
        if (playlistId == DOWNLOADS_PLAYLIST_ID) {
            showToast("Use Download (↓) to save tracks into Downloads")
            return
        }
        _ui.update { state ->
            val updated = state.playlists.map { pl ->
                if (pl.id == playlistId && !pl.isDownloadsFolder && pl.tracks.none { it.id == track.id }) {
                    pl.copy(tracks = pl.tracks + track)
                } else pl
            }
            saveCustomPlaylistsOnly(updated)
            state.copy(playlists = updated, trackForPlaylistPicker = null)
        }
        recordMetricEvent(track, ListeningDatabase.EVENT_PLAYLIST_ADD)
        showToast("Added to playlist")
    }

    fun removeTrackFromPlaylist(playlistId: String, trackId: String) {
        if (playlistId == DOWNLOADS_PLAYLIST_ID) return
        _ui.update { state ->
            val updated = state.playlists.map { pl ->
                if (pl.id == playlistId && !pl.isDownloadsFolder) {
                    pl.copy(tracks = pl.tracks.filter { it.id != trackId })
                } else pl
            }
            saveCustomPlaylistsOnly(updated)
            state.copy(playlists = updated)
        }
        refreshStagedUpcomingInBackground()
        showToast("Removed from playlist")
    }

    fun deletePlaylist(playlistId: String) {
        if (playlistId == DOWNLOADS_PLAYLIST_ID) {
            showToast("Downloads folder cannot be deleted")
            return
        }
        _ui.update { state ->
            val next = state.playlists.filter { it.id != playlistId || it.isDownloadsFolder }
            saveCustomPlaylistsOnly(next)
            state.copy(
                playlists = next,
                activePlaylistId = if (state.activePlaylistId == playlistId) null else state.activePlaylistId,
                expandedPlaylistId = if (state.expandedPlaylistId == playlistId) null else state.expandedPlaylistId
            )
        }
        flushStateSync(synchronous = false)
        refreshStagedUpcomingInBackground()
        showToast("Playlist deleted")
    }

    fun startPlaylist(playlist: Playlist, startIndex: Int = 0) {
        val first = playlist.tracks.getOrNull(startIndex) ?: playlist.tracks.firstOrNull()
        if (first == null) {
            showToast("${playlist.name} is empty")
            return
        }
        _ui.update {
            it.copy(
                playbackSourceMode = PlaybackSourceMode.PLAYLIST,
                activePlaylistId = playlist.id
            )
        }
        flushStateSync(synchronous = false)
        playTrack(first, addToQueueIfMissing = false, clearPlaylistIfOutside = false)
    }

    fun playFromQueue(index: Int) {
        val target = _ui.value.queue.getOrNull(index) ?: return
        _ui.update {
            it.copy(
                playbackSourceMode = PlaybackSourceMode.QUEUE,
                activePlaylistId = null,
                queueIndex = index
            )
        }
        flushStateSync(synchronous = false)
        playTrack(
            track = target,
            addToQueueIfMissing = false,
            clearPlaylistIfOutside = true,
            overrideSourceMode = PlaybackSourceMode.QUEUE
        )
    }

    fun switchToRadioMode() {
        _ui.update {
            it.copy(
                playbackSourceMode = PlaybackSourceMode.RADIO,
                activePlaylistId = null
            )
        }
        flushStateSync(synchronous = false)
        refreshStagedUpcomingInBackground()
        showToast("Radio: Similar Auto-Next")
    }

    fun jumpToDownloadsPlaylist() {
        _ui.update {
            it.copy(
                activeFeedTab = FeedTab.PLAYLISTS,
                expandedPlaylistId = DOWNLOADS_PLAYLIST_ID,
                isSearchOpen = false,
                isAiOpen = false,
                isSettingsOpen = false
            )
        }
    }

    fun cancelDownload(trackId: String) {
        downloadJobs.remove(trackId)?.cancel()
        _ui.update { it.copy(downloadingIds = it.downloadingIds - trackId) }
        showToast("Download cancelled")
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
            cancelDownload(target.id)
            return
        }

        val job = engineScope.launch {
            try {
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
                        val nextDownloads = listOf(savedTrack) + state.downloadedTracks.filter { it.id != savedTrack.id }
                        store.saveDownloadedTracks(nextDownloads)
                        val customOnly = state.playlists.filter { !it.isDownloadsFolder && it.id != DOWNLOADS_PLAYLIST_ID }
                        state.copy(
                            downloadedTracks = nextDownloads,
                            playlists = withDownloadsPlaylist(customOnly, nextDownloads),
                            downloadingIds = state.downloadingIds - target.id,
                            currentTrack = if (state.currentTrack?.id == savedTrack.id) savedTrack else state.currentTrack,
                            queue = state.queue.map { if (it.id == savedTrack.id) savedTrack else it }
                        )
                    }
                    recordMetricEvent(savedTrack, ListeningDatabase.EVENT_DOWNLOAD)
                    flushStateSync(synchronous = false)
                    showToast("Downloaded to ${result.displayPath}")
                }.onFailure { err ->
                    if (err is CancellationException) throw err
                    _ui.update { it.copy(downloadingIds = it.downloadingIds - target.id) }
                    showToast("Save failed: ${err.localizedMessage ?: "error"}")
                }
            } finally {
                downloadJobs.remove(target.id)
                _ui.update { it.copy(downloadingIds = it.downloadingIds - target.id) }
            }
        }
        downloadJobs[target.id] = job
    }

    fun deleteDownloadedTrack(track: Track) {
        deleteDownloadedTracks(setOf(track.id))
    }

    fun deleteDownloadedTracks(trackIds: Set<String>) {
        if (trackIds.isEmpty()) return
        engineScope.launch {
            val toDelete = _ui.value.downloadedTracks.filter { it.id in trackIds }
            toDelete.forEach { AudioCacheManager.deleteLocalFile(appContext, it.localUri) }
            _ui.update { state ->
                val next = state.downloadedTracks.filter { it.id !in trackIds }
                store.saveDownloadedTracks(next)
                val customOnly = state.playlists.filter { !it.isDownloadsFolder && it.id != DOWNLOADS_PLAYLIST_ID }
                state.copy(
                    downloadedTracks = next,
                    playlists = withDownloadsPlaylist(customOnly, next),
                    currentTrack = state.currentTrack?.let { cur ->
                        if (cur.id in trackIds) cur.copy(localUri = null, fileSizeBytes = 0L) else cur
                    },
                    queue = state.queue.map { t ->
                        if (t.id in trackIds) t.copy(localUri = null, fileSizeBytes = 0L) else t
                    }
                )
            }
            flushStateSync(synchronous = false)
            val count = toDelete.size
            showToast(if (count == 1) "Removed 1 download" else "Removed $count downloads")
        }
    }

    fun searchYouTube(query: String) {
        val clean = query.trim()
        if (clean.isBlank()) return
        if (!YouTubeRepository.isOnline(appContext)) {
            showToast("Offline — check internet connection")
            return
        }
        engineScope.launch {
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

    fun openSearch(open: Boolean) { _ui.update { it.copy(isSearchOpen = open, isAiOpen = false, isSettingsOpen = false) } }
    fun openAi(open: Boolean) { _ui.update { it.copy(isAiOpen = open, isSearchOpen = false, isSettingsOpen = false) } }
    fun openSettings(open: Boolean) {
        _ui.update { it.copy(isSettingsOpen = open, isSearchOpen = false, isAiOpen = false) }
        if (open && initialized) {
            engineScope.launch(Dispatchers.IO) {
                val summary = runCatching { listeningDb.getSummary() }.getOrDefault(_ui.value.metricsSummary)
                _ui.update { it.copy(metricsSummary = summary) }
            }
        }
    }

    fun setAnalyticsEnabled(enabled: Boolean) {
        store.saveAnalyticsEnabled(enabled)
        _ui.update { it.copy(analyticsEnabled = enabled) }
        showToast(if (enabled) "Metrics collection ON" else "Metrics collection OFF")
    }

    fun setPrefetchMinutes(minutes: Int) {
        store.savePrefetchMinutes(minutes)
        _ui.update { it.copy(prefetchMinutes = minutes) }
        showToast(if (minutes <= 0) "Prefetch: Full track" else "Prefetch window: ${minutes}m")
    }

    fun setDoubleTapSeekSec(sec: Int) {
        store.saveDoubleTapSeekSec(sec)
        _ui.update { it.copy(doubleTapSeekSec = sec) }
        showToast(if (sec <= 0) "Poster double-tap OFF" else "Double-tap skip: ±${sec}s")
    }

    fun setProfileId(profileId: String) {
        val clean = profileId.trim().ifBlank { "local-user" }
        store.saveProfileId(clean)
        _ui.update { it.copy(profileId = clean) }
        showToast("Profile updated: $clean")
    }

    fun setAnalyticsEndpoint(url: String) {
        val clean = url.trim().trimEnd('/')
        store.saveAnalyticsEndpoint(clean)
        _ui.update { it.copy(analyticsEndpointUrl = clean) }
        showToast("Analytics URL saved")
    }

    fun setAnalyticsSyncKey(key: String) {
        val clean = key.trim()
        store.saveAnalyticsSyncKey(clean)
        _ui.update { it.copy(analyticsSyncKey = clean) }
        showToast("Sync Key saved")
    }

    fun resetMetricsDb() {
        engineScope.launch(Dispatchers.IO) {
            runCatching { listeningDb.clearAll() }
            _ui.update {
                it.copy(
                    metricsSummary = com.audiooo.phone.model.MetricsSummary(),
                    pendingSyncEvents = 0L,
                    lastSyncedStatus = null
                )
            }
            showToast("Listening DB cleared")
        }
    }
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
                engineScope.launch {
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
                engineScope.launch {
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
            "clear cache" in lower -> {
                clearEphemeralCacheNow()
                appendChat("Cleaned temporary cache while keeping Downloads & Queue safe!", isUser = false)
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
                appendChat("Downloading current track to Download/Audiooo/.", isUser = false)
            }
            else -> {
                appendChat(
                    "Try: \"play nightcall\", \"queue turbo killer\", \"speed 1.5x\", \"spotify theme\", or \"create playlist Drive\".",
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
        engineScope.launch {
            delay(2500L)
            _ui.update { if (it.toastMessage == msg) it.copy(toastMessage = null) else it }
        }
    }

    fun dismissToast() { _ui.update { it.copy(toastMessage = null) } }
}
