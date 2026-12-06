package com.audiooo.phone.data

import android.content.Context
import com.audiooo.phone.model.AppThemeMode
import com.audiooo.phone.model.Playlist
import com.audiooo.phone.model.Track
import org.json.JSONArray
import org.json.JSONObject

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

    fun savePlaylists(playlists: List<Playlist>) {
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
        prefs.edit().putString(KEY_PLAYLISTS, arr.toString()).apply()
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
    }

    private fun JSONObject.toTrack(): Track = Track(
        id = optString("id"),
        title = optString("title"),
        artist = optString("artist"),
        durationSec = optLong("durationSec", 0L),
        thumbnailUrl = optString("thumbnailUrl"),
        youtubeUrl = optString("youtubeUrl")
    )

    companion object {
        private const val KEY_THEME = "theme_mode"
        private const val KEY_AUTO_SIMILAR = "auto_similar"
        private const val KEY_PLAYLISTS = "playlists_json"
        private const val KEY_SEARCH_SESSION = "search_session"
    }
}
