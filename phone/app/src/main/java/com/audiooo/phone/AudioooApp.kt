package com.audiooo.phone

import android.app.Application
import com.audiooo.phone.data.YouTubeRepository
import com.audiooo.phone.player.AudioCacheManager

class AudioooApp : Application() {
    override fun onCreate() {
        super.onCreate()
        YouTubeRepository.ensureInitialized()
        AudioCacheManager.getCache(this)
    }
}
