package com.audiooo.phone.data

import android.os.Build
import com.audiooo.phone.model.Playlist
import com.audiooo.phone.model.TrackMetric
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject

data class CloudSyncResult(
    val syncedEventCount: Int,
    val syncedMetricCount: Int
)

/**
 * Uploads queued listening_events, track affinity metrics, playlists, and device metadata
 * to the private Audiooo Analytics Vercel app (`POST /api/ingest`).
 */
object CloudAnalyticsSync {

    private val JSON_TYPE = "application/json; charset=utf-8".toMediaType()

    suspend fun pushBatch(
        baseUrl: String,
        syncKey: String,
        profileId: String,
        appVersion: String,
        downloadsCount: Int,
        playlists: List<Playlist>,
        events: List<UnsyncedListeningEvent>,
        metrics: List<TrackMetric>
    ): Result<CloudSyncResult> = withContext(Dispatchers.IO) {
        runCatching {
            val trimmedUrl = baseUrl.trim().trimEnd('/')
            require(trimmedUrl.startsWith("http://") || trimmedUrl.startsWith("https://")) {
                "Invalid Analytics URL"
            }

            val eventsJson = JSONArray().apply {
                events.forEach { ev ->
                    put(
                        JSONObject().apply {
                            put("clientEventId", "ev_${ev.rowId}_${ev.createdAtMs}")
                            put("trackId", ev.trackId)
                            put("title", ev.title)
                            put("artist", ev.artist)
                            put("eventType", ev.eventType)
                            put("positionSec", ev.positionSec)
                            put("durationSec", ev.durationSec)
                            put("speed", ev.speed.toDouble())
                            put("hourOfDay", ev.hourOfDay)
                            put("createdAtMs", ev.createdAtMs)
                        }
                    )
                }
            }

            val metricsJson = JSONArray().apply {
                metrics.forEach { m ->
                    put(
                        JSONObject().apply {
                            put("trackId", m.trackId)
                            put("title", m.title)
                            put("artist", m.artist)
                            put("playCount", m.playCount)
                            put("completeCount", m.completeCount)
                            put("skipCount", m.skipCount)
                            put("totalListenSec", m.totalListenSec)
                            put("affinityScore", m.affinityScore)
                            put("lastListenedMs", m.lastListenedMs)
                        }
                    )
                }
            }

            val playlistsJson = JSONArray().apply {
                playlists.forEach { pl ->
                    put(
                        JSONObject().apply {
                            put("id", pl.id)
                            put("name", pl.name)
                            put("trackCount", pl.tracks.size)
                            put("isDownloadsFolder", pl.isDownloadsFolder)
                        }
                    )
                }
            }

            val deviceLabel = "${Build.MANUFACTURER} ${Build.MODEL}".trim()
            val bodyJson = JSONObject().apply {
                put("profileId", profileId.ifBlank { "local-user" })
                put("deviceName", deviceLabel.ifBlank { "Android Phone" })
                put("appVersion", appVersion)
                put("downloadsCount", downloadsCount)
                put("playlists", playlistsJson)
                put("events", eventsJson)
                put("songMetrics", metricsJson)
            }.toString()

            val reqBuilder = Request.Builder()
                .url("$trimmedUrl/api/ingest")
                .header("Content-Type", "application/json")
                .post(bodyJson.toRequestBody(JSON_TYPE))

            if (syncKey.isNotBlank()) {
                reqBuilder.header("Authorization", "Bearer ${syncKey.trim()}")
            }

            OkHttpDownloader.getInstance().client.newCall(reqBuilder.build()).execute().use { res ->
                if (!res.isSuccessful) {
                    val errText = res.body?.string()?.take(180) ?: ""
                    throw IllegalStateException("Sync HTTP ${res.code}: $errText")
                }
                CloudSyncResult(
                    syncedEventCount = events.size,
                    syncedMetricCount = metrics.size
                )
            }
        }
    }
}
