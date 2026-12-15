package com.audiooo.phone.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import com.audiooo.phone.model.AppThemeMode
import com.audiooo.phone.model.ChatMessage
import com.audiooo.phone.model.FeedTab
import com.audiooo.phone.model.MetricsSummary
import com.audiooo.phone.model.OrderMode
import com.audiooo.phone.model.PlaybackSourceMode
import com.audiooo.phone.model.Playlist
import com.audiooo.phone.model.Track
import com.audiooo.phone.player.PlaybackCoordinator
import kotlinx.coroutines.flow.StateFlow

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
    val playlistSpilloverToSimilar: Boolean = false,
    val activeFeedTab: FeedTab = FeedTab.SIMILAR,
    val playbackSourceMode: PlaybackSourceMode = PlaybackSourceMode.RADIO,
    val activePlaylistId: String? = null,
    val queue: List<Track> = emptyList(),
    val queueIndex: Int = -1,
    val similarTracks: List<Track> = emptyList(),
    val downloadedTracks: List<Track> = emptyList(),
    val downloadingIds: Map<String, Float> = emptyMap(),
    val ephemeralCacheBytes: Long = 0L,
    val playlists: List<Playlist> = emptyList(),
    val expandedPlaylistId: String? = null,
    val searchQuery: String = "",
    val searchResults: List<Track> = emptyList(),
    val isSearching: Boolean = false,
    val isSearchOpen: Boolean = false,
    val isAiOpen: Boolean = false,
    val isSettingsOpen: Boolean = false,
    val analyticsEnabled: Boolean = true,
    val prefetchMinutes: Int = 25,
    val doubleTapSeekSec: Int = 10,
    val profileId: String = "local-user",
    val analyticsEndpointUrl: String = "https://audioo-analytics.vercel.app",
    val analyticsSyncKey: String = "audiooo-sync-2026",
    val pendingSyncEvents: Long = 0L,
    val lastSyncedStatus: String? = null,
    val metricsSummary: MetricsSummary = MetricsSummary(),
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

class PlayerViewModel(application: Application) : AndroidViewModel(application) {

    init {
        PlaybackCoordinator.init(application)
        PlaybackCoordinator.ensureServiceConnected()
    }

    val ui: StateFlow<PlayerUiState> = PlaybackCoordinator.ui

    fun playTrack(
        track: Track,
        addToQueueIfMissing: Boolean = false,
        clearPlaylistIfOutside: Boolean = true,
        forceOnlineRefresh: Boolean = false
    ) = PlaybackCoordinator.playTrack(track, addToQueueIfMissing, clearPlaylistIfOutside, forceOnlineRefresh)

    fun togglePlayPause() = PlaybackCoordinator.togglePlayPause()
    fun nextTrack() = PlaybackCoordinator.nextTrack()
    fun previousTrack() = PlaybackCoordinator.previousTrack()
    fun seekTo(ms: Long) = PlaybackCoordinator.seekTo(ms)
    fun seekBy(deltaMs: Long) = PlaybackCoordinator.seekBy(deltaMs)
    fun setVolume(fraction: Float) = PlaybackCoordinator.setVolume(fraction)
    fun cycleSpeed() = PlaybackCoordinator.cycleSpeed()
    fun toggleLoop() = PlaybackCoordinator.toggleLoop()
    fun toggleOrderMode() = PlaybackCoordinator.toggleOrderMode()
    fun toggleAutoSimilar() = PlaybackCoordinator.toggleAutoSimilar()
    fun setPlaylistSpillover(spillover: Boolean) = PlaybackCoordinator.setPlaylistSpillover(spillover)
    fun toggleTheme() = PlaybackCoordinator.toggleTheme()
    fun setFeedTab(tab: FeedTab) = PlaybackCoordinator.setFeedTab(tab)
    fun addToQueue(track: Track) = PlaybackCoordinator.addToQueue(track)
    fun moveQueueItem(index: Int, delta: Int) = PlaybackCoordinator.moveQueueItem(index, delta)
    fun removeFromQueue(index: Int) = PlaybackCoordinator.removeFromQueue(index)
    fun clearQueueKeepingCurrent() = PlaybackCoordinator.clearQueueKeepingCurrent()
    fun createPlaylist(name: String) = PlaybackCoordinator.createPlaylist(name)
    fun togglePlaylistExpanded(playlistId: String) = PlaybackCoordinator.togglePlaylistExpanded(playlistId)
    fun addTrackToPlaylist(track: Track, playlistId: String) = PlaybackCoordinator.addTrackToPlaylist(track, playlistId)
    fun removeTrackFromPlaylist(playlistId: String, trackId: String) =
        PlaybackCoordinator.removeTrackFromPlaylist(playlistId, trackId)
    fun deletePlaylist(playlistId: String) = PlaybackCoordinator.deletePlaylist(playlistId)
    fun startPlaylist(playlist: Playlist, startIndex: Int = 0) = PlaybackCoordinator.startPlaylist(playlist, startIndex)
    fun playFromQueue(index: Int) = PlaybackCoordinator.playFromQueue(index)
    fun switchToRadioMode() = PlaybackCoordinator.switchToRadioMode()
    fun jumpToDownloadsPlaylist() = PlaybackCoordinator.jumpToDownloadsPlaylist()
    fun downloadCurrentOrTrack(track: Track? = ui.value.currentTrack) = PlaybackCoordinator.downloadCurrentOrTrack(track)
    fun cancelDownload(trackId: String) = PlaybackCoordinator.cancelDownload(trackId)
    fun deleteDownloadedTrack(track: Track) = PlaybackCoordinator.deleteDownloadedTrack(track)
    fun deleteDownloadedTracks(trackIds: Set<String>) = PlaybackCoordinator.deleteDownloadedTracks(trackIds)
    fun clearCacheNow() = PlaybackCoordinator.clearEphemeralCacheNow()
    fun searchYouTube(query: String) = PlaybackCoordinator.searchYouTube(query)
    fun openSearch(open: Boolean) = PlaybackCoordinator.openSearch(open)
    fun openAi(open: Boolean) = PlaybackCoordinator.openAi(open)
    fun openSettings(open: Boolean) = PlaybackCoordinator.openSettings(open)
    fun setAnalyticsEnabled(enabled: Boolean) = PlaybackCoordinator.setAnalyticsEnabled(enabled)
    fun setPrefetchMinutes(minutes: Int) = PlaybackCoordinator.setPrefetchMinutes(minutes)
    fun setDoubleTapSeekSec(sec: Int) = PlaybackCoordinator.setDoubleTapSeekSec(sec)
    fun setProfileId(profileId: String) = PlaybackCoordinator.setProfileId(profileId)
    fun setAnalyticsEndpoint(url: String) = PlaybackCoordinator.setAnalyticsEndpoint(url)
    fun setAnalyticsSyncKey(key: String) = PlaybackCoordinator.setAnalyticsSyncKey(key)
    fun syncAnalyticsNow() = PlaybackCoordinator.syncAnalyticsNow(showFeedback = true)
    fun resetMetricsDb() = PlaybackCoordinator.resetMetricsDb()
    fun selectTrackForAction(track: Track?) = PlaybackCoordinator.selectTrackForAction(track)
    fun openPlaylistPickerFor(track: Track?) = PlaybackCoordinator.openPlaylistPickerFor(track)
    fun sendNekoPrompt(raw: String) = PlaybackCoordinator.sendNekoPrompt(raw)
    fun dismissToast() = PlaybackCoordinator.dismissToast()

    override fun onCleared() {
        PlaybackCoordinator.flushStateSync(synchronous = false)
        super.onCleared()
    }
}
