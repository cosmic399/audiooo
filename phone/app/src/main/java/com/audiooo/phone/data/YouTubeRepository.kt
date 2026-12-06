package com.audiooo.phone.data

import com.audiooo.phone.model.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.schabi.newpipe.extractor.MediaFormat
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.ServiceList
import org.schabi.newpipe.extractor.localization.Localization
import org.schabi.newpipe.extractor.search.SearchInfo
import org.schabi.newpipe.extractor.stream.StreamInfo
import org.schabi.newpipe.extractor.stream.StreamInfoItem
import java.util.concurrent.atomic.AtomicBoolean

object YouTubeRepository {

    private val initialized = AtomicBoolean(false)

    fun ensureInitialized() {
        if (initialized.compareAndSet(false, true)) {
            NewPipe.init(OkHttpDownloader.getInstance(), Localization("en", "US"))
        }
    }

    suspend fun search(query: String, limit: Int = 18): List<Track> = withContext(Dispatchers.IO) {
        ensureInitialized()
        val service = ServiceList.YouTube
        val qh = service.searchQHFactory.fromQuery(query)
        val info = SearchInfo.getInfo(service, qh)
        info.relatedItems
            .filterIsInstance<StreamInfoItem>()
            .filter { it.duration > 0 }
            .take(limit)
            .map { it.toTrack() }
    }

    suspend fun getSimilarTracks(youtubeUrl: String, limit: Int = 15): List<Track> = withContext(Dispatchers.IO) {
        ensureInitialized()
        val streamInfo = StreamInfo.getInfo(ServiceList.YouTube, youtubeUrl)
        streamInfo.relatedItems
            .filterIsInstance<StreamInfoItem>()
            .filter { it.duration > 0 }
            .take(limit)
            .map { it.toTrack() }
    }

    suspend fun resolveAudioStream(track: Track): ResolvedStream = withContext(Dispatchers.IO) {
        ensureInitialized()
        val streamInfo = StreamInfo.getInfo(ServiceList.YouTube, track.youtubeUrl)

        val candidates = streamInfo.audioStreams
            .filter { it.isUrl && it.content.isNotBlank() }

        // Prefer M4A (broadest Android ExoPlayer hardware codec support) then OPUS/WEBM
        val chosen = candidates
            .filter { it.format == MediaFormat.M4A }
            .maxByOrNull { it.averageBitrate }
            ?: candidates.maxByOrNull { it.averageBitrate }
            ?: throw IllegalStateException("No playable audio stream found for ${track.title}")

        val related = streamInfo.relatedItems
            .filterIsInstance<StreamInfoItem>()
            .filter { it.duration > 0 }
            .take(15)
            .map { it.toTrack() }

        val bestThumb = streamInfo.thumbnails
            .maxByOrNull { it.width }
            ?.url
            ?: track.thumbnailUrl

        ResolvedStream(
            streamUrl = chosen.content,
            bitrateKbps = chosen.averageBitrate.takeIf { it > 0 } ?: 128,
            extension = if (chosen.format == MediaFormat.M4A) "m4a" else "webm",
            durationSec = streamInfo.duration.takeIf { it > 0 } ?: track.durationSec,
            thumbnailUrl = bestThumb,
            relatedTracks = related
        )
    }

    fun extractVideoId(url: String): String {
        val watchRegex = Regex("[?&]v=([a-zA-Z0-9_-]{6,})")
        val shortRegex = Regex("youtu\\.be/([a-zA-Z0-9_-]{6,})")
        return watchRegex.find(url)?.groupValues?.getOrNull(1)
            ?: shortRegex.find(url)?.groupValues?.getOrNull(1)
            ?: url.hashCode().toString()
    }

    private fun StreamInfoItem.toTrack(): Track {
        val id = extractVideoId(url)
        val thumb = thumbnails.maxByOrNull { it.width }?.url
            ?: "https://i.ytimg.com/vi/$id/hqdefault.jpg"
        return Track(
            id = id,
            title = name.orEmpty(),
            artist = uploaderName.orEmpty().ifBlank { "YouTube Audio" },
            durationSec = duration.coerceAtLeast(0),
            thumbnailUrl = thumb,
            youtubeUrl = url
        )
    }
}

data class ResolvedStream(
    val streamUrl: String,
    val bitrateKbps: Int,
    val extension: String,
    val durationSec: Long,
    val thumbnailUrl: String,
    val relatedTracks: List<Track>
)
