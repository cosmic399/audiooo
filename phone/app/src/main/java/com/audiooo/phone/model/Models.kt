package com.audiooo.phone.model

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
    val tracks: List<Track> = emptyList()
)

enum class AppThemeMode { CYBER, SPOTIFY }
enum class OrderMode { IN_ORDER, RANDOM }
enum class FeedTab { SIMILAR, QUEUE, DOWNLOADS, PLAYLISTS }

data class ChatMessage(
    val id: String,
    val text: String,
    val isUser: Boolean
)
