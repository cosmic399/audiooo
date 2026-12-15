package com.audiooo.phone.model

const val DOWNLOADS_PLAYLIST_ID = "__downloads__"

data class Track(
    val id: String,
    val title: String,
    val artist: String,
    val durationSec: Long,
    val thumbnailUrl: String,
    val youtubeUrl: String,
    val streamUrl: String? = null,
    val streamBitrateKbps: Int = 128,
    val isCached: Boolean = false,
    val localUri: String? = null,
    val fileSizeBytes: Long = 0L
)

data class Playlist(
    val id: String,
    val name: String,
    val tracks: List<Track> = emptyList(),
    val isDownloadsFolder: Boolean = false
)

enum class AppThemeMode { CYBER, SPOTIFY }
enum class OrderMode { IN_ORDER, RANDOM }
enum class FeedTab { SIMILAR, QUEUE, PLAYLISTS }
enum class PlaybackSourceMode { RADIO, QUEUE, PLAYLIST }

data class ChatMessage(
    val id: String,
    val text: String,
    val isUser: Boolean
)

data class TrackMetric(
    val trackId: String,
    val title: String,
    val artist: String,
    val playCount: Int,
    val completeCount: Int,
    val skipCount: Int,
    val totalListenSec: Long,
    val affinityScore: Double,
    val lastListenedMs: Long
)

data class MetricsSummary(
    val totalEvents: Long = 0L,
    val totalPlays: Long = 0L,
    val totalCompletes: Long = 0L,
    val totalSkips: Long = 0L,
    val totalListenSec: Long = 0L,
    val topTracks: List<TrackMetric> = emptyList()
)
