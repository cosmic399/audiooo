package com.audiooo.phone.data

import android.content.Context
import com.audiooo.phone.model.AppThemeMode
import com.audiooo.phone.model.OrderMode
import com.audiooo.phone.model.Playlist
import com.audiooo.phone.model.Track
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class SavedQueueState(
    val queue: List<Track>,
    val queueIndex: Int,
    val activePlaylistId: String?,
    val positionMs: Long,
    val speed: Float,
    val isLoop: Boolean
)

class LocalLibraryStore(context: Context) {

    private val prefs = context.getSharedPreferences("audiooo_phone_prefs", Context.MODE_PRIVATE)

    fun saveTheme(mode: AppThemeMode) {
        prefs.edit().putString(KEY_THEME, mode.name).apply()
    }

    fun loadTheme(): AppThemeMode {
        val raw = prefs.getString(KEY_THEME, AppThemeMode.CYBER.name)
        return runCatching { AppThemeMode.valueOf(raw ?: AppThemeMode.CYBER.name) }
            .getOrDefault(AppThemeMode.CYBER)
    }

    fun saveAutoSimilar(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_AUTO_SIMILAR, enabled).apply()
    }

    fun loadAutoSimilar(): Boolean = prefs.getBoolean(KEY_AUTO_SIMILAR, true)

    fun saveOrderMode(mode: OrderMode) {
        prefs.edit().putString(KEY_ORDER_MODE, mode.name).apply()
    }

    fun loadOrderMode(): OrderMode {
        val raw = prefs.getString(KEY_ORDER_MODE, OrderMode.IN_ORDER.name)
        return runCatching { OrderMode.valueOf(raw ?: OrderMode.IN_ORDER.name) }
            .getOrDefault(OrderMode.IN_ORDER)
    }

    fun savePrefetchMinutes(minutes: Int) {
        prefs.edit().putInt(KEY_PREFETCH_MINUTES, minutes).apply()
    }

    fun loadPrefetchMinutes(): Int = prefs.getInt(KEY_PREFETCH_MINUTES, 25)

    fun saveAnalyticsEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_ANALYTICS_ENABLED, enabled).apply()
    }

    fun loadAnalyticsEnabled(): Boolean = prefs.getBoolean(KEY_ANALYTICS_ENABLED, true)

    fun saveDoubleTapSeekSec(sec: Int) {
        prefs.edit().putInt(KEY_DOUBLE_TAP_SEEK_SEC, sec).apply()
    }

    fun loadDoubleTapSeekSec(): Int = prefs.getInt(KEY_DOUBLE_TAP_SEEK_SEC, 10)

    fun saveProfileId(profileId: String) {
        val clean = profileId.trim().ifBlank { loadProfileId() }
        prefs.edit().putString(KEY_PROFILE_ID, clean).apply()
    }

    fun loadProfileId(): String {
        val existing = prefs.getString(KEY_PROFILE_ID, null)?.trim()
        if (!existing.isNullOrBlank() && existing != "local-user") return existing
        val generated = "dev_" + UUID.randomUUID().toString().replace("-", "").take(8)
        prefs.edit().putString(KEY_PROFILE_ID, generated).apply()
        return generated
    }

    fun savePlaylistLoopSpillover(spillover: Boolean) {
        prefs.edit().putBoolean(KEY_PLAYLIST_SPILLOVER, spillover).apply()
    }

    fun loadPlaylistLoopSpillover(): Boolean = prefs.getBoolean(KEY_PLAYLIST_SPILLOVER, false)

    fun saveAnalyticsEndpoint(url: String) {
        prefs.edit().putString(KEY_ANALYTICS_ENDPOINT, url.trim()).apply()
    }

    fun loadAnalyticsEndpoint(): String =
        prefs.getString(KEY_ANALYTICS_ENDPOINT, DEFAULT_ANALYTICS_URL) ?: DEFAULT_ANALYTICS_URL

    fun saveAnalyticsSyncKey(key: String) {
        prefs.edit().putString(KEY_ANALYTICS_SYNC_KEY, key.trim()).apply()
    }

    fun loadAnalyticsSyncKey(): String =
        prefs.getString(KEY_ANALYTICS_SYNC_KEY, DEFAULT_SYNC_KEY) ?: DEFAULT_SYNC_KEY

    fun saveQueueState(
        queue: List<Track>,
        queueIndex: Int,
        activePlaylistId: String?,
        positionMs: Long = 0L,
        speed: Float = 1.0f,
        isLoop: Boolean = false,
        synchronous: Boolean = false
    ) {
        val obj = JSONObject().apply {
            put("queueIndex", queueIndex)
            put("activePlaylistId", activePlaylistId ?: "")
            put("positionMs", positionMs.coerceAtLeast(0L))
            put("speed", speed.toDouble())
            put("isLoop", isLoop)
            val arr = JSONArray()
            queue.forEach { arr.put(it.toJson()) }
            put("queue", arr)
        }
        val editor = prefs.edit().putString(KEY_QUEUE_STATE, obj.toString())
        if (synchronous) editor.commit() else editor.apply()
    }

    fun loadQueueState(): SavedQueueState {
        val raw = prefs.getString(KEY_QUEUE_STATE, null)
            ?: return SavedQueueState(emptyList(), -1, null, 0L, 1.0f, false)
        return runCatching {
            val obj = JSONObject(raw)
            val arr = obj.optJSONArray("queue") ?: JSONArray()
            val list = (0 until arr.length()).map { arr.getJSONObject(it).toTrack() }
            val idx = obj.optInt("queueIndex", -1).let {
                if (it in list.indices) it else if (list.isNotEmpty()) 0 else -1
            }
            val plId = obj.optString("activePlaylistId", "").ifBlank { null }
            val posMs = obj.optLong("positionMs", 0L).coerceAtLeast(0L)
            val spd = obj.optDouble("speed", 1.0).toFloat().coerceIn(1.0f, 2.5f)
            val loop = obj.optBoolean("isLoop", false)
            SavedQueueState(list, idx, plId, posMs, spd, loop)
        }.getOrElse { SavedQueueState(emptyList(), -1, null, 0L, 1.0f, false) }
    }

    fun saveDownloadedTracks(tracks: List<Track>, synchronous: Boolean = false) {
        val arr = JSONArray()
        tracks.forEach { arr.put(it.toJson()) }
        val editor = prefs.edit().putString(KEY_DOWNLOADED_TRACKS, arr.toString())
        if (synchronous) editor.commit() else editor.apply()
    }

    fun loadDownloadedTracks(): List<Track> {
        val raw = prefs.getString(KEY_DOWNLOADED_TRACKS, null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).map { arr.getJSONObject(it).toTrack() }
        }.getOrElse { emptyList() }
    }

    fun savePlaylists(playlists: List<Playlist>, synchronous: Boolean = false) {
        val arr = JSONArray()
        playlists.forEach { pl ->
            val obj = JSONObject()
            obj.put("id", pl.id)
            obj.put("name", pl.name)
            val tracksArr = JSONArray()
            pl.tracks.forEach { t -> tracksArr.put(t.toJson()) }
            obj.put("tracks", tracksArr)
            arr.put(obj)
        }
        val editor = prefs.edit().putString(KEY_PLAYLISTS, arr.toString())
        if (synchronous) editor.commit() else editor.apply()
    }

    fun loadPlaylists(): List<Playlist> {
        val raw = prefs.getString(KEY_PLAYLISTS, null)
        if (raw.isNullOrBlank()) {
            return listOf(
                Playlist(id = "night-drive", name = "NIGHT DRIVE"),
                Playlist(id = "liked", name = "FAVORITES")
            )
        }
        return runCatching {
            val arr = JSONArray(raw)
            (0 until arr.length()).map { idx ->
                val obj = arr.getJSONObject(idx)
                val tracksArr = obj.optJSONArray("tracks") ?: JSONArray()
                val tracks = (0 until tracksArr.length()).map { tIdx ->
                    tracksArr.getJSONObject(tIdx).toTrack()
                }
                Playlist(
                    id = obj.getString("id"),
                    name = obj.getString("name"),
                    tracks = tracks
                )
            }
        }.getOrElse { emptyList() }
    }

    fun saveLastSearch(query: String, results: List<Track>) {
        val obj = JSONObject()
        obj.put("query", query)
        val arr = JSONArray()
        results.forEach { arr.put(it.toJson()) }
        obj.put("results", arr)
        prefs.edit().putString(KEY_SEARCH_SESSION, obj.toString()).apply()
    }

    fun loadLastSearch(): Pair<String, List<Track>> {
        val raw = prefs.getString(KEY_SEARCH_SESSION, null) ?: return "" to emptyList()
        return runCatching {
            val obj = JSONObject(raw)
            val q = obj.optString("query", "")
            val arr = obj.optJSONArray("results") ?: JSONArray()
            val list = (0 until arr.length()).map { arr.getJSONObject(it).toTrack() }
            q to list
        }.getOrElse { "" to emptyList() }
    }

    private fun Track.toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("title", title)
        put("artist", artist)
        put("durationSec", durationSec)
        put("thumbnailUrl", thumbnailUrl)
        put("youtubeUrl", youtubeUrl)
        if (!localUri.isNullOrBlank()) put("localUri", localUri)
        if (fileSizeBytes > 0L) put("fileSizeBytes", fileSizeBytes)
    }

    private fun JSONObject.toTrack(): Track = Track(
        id = optString("id"),
        title = optString("title"),
        artist = optString("artist"),
        durationSec = optLong("durationSec", 0L),
        thumbnailUrl = optString("thumbnailUrl"),
        youtubeUrl = optString("youtubeUrl"),
        localUri = optString("localUri", "").ifBlank { null },
        fileSizeBytes = optLong("fileSizeBytes", 0L)
    )

    companion object {
        private const val KEY_THEME = "theme_mode"
        private const val KEY_AUTO_SIMILAR = "auto_similar"
        private const val KEY_ORDER_MODE = "order_mode"
        private const val KEY_QUEUE_STATE = "queue_state_v1"
        private const val KEY_DOWNLOADED_TRACKS = "downloaded_tracks_v1"
        private const val KEY_PLAYLISTS = "playlists_json"
        private const val KEY_SEARCH_SESSION = "search_session"
        private const val KEY_PREFETCH_MINUTES = "prefetch_minutes"
        private const val KEY_ANALYTICS_ENABLED = "analytics_enabled"
        private const val KEY_DOUBLE_TAP_SEEK_SEC = "double_tap_seek_sec"
        private const val KEY_PROFILE_ID = "profile_id"
        private const val KEY_PLAYLIST_SPILLOVER = "playlist_spillover"
        private const val KEY_ANALYTICS_ENDPOINT = "analytics_endpoint_url"
        private const val KEY_ANALYTICS_SYNC_KEY = "analytics_sync_key"
        private const val DEFAULT_ANALYTICS_URL = "https://audioo-analytics.vercel.app"
        private const val DEFAULT_SYNC_KEY = "audiooo-sync-2026"
    }
}
