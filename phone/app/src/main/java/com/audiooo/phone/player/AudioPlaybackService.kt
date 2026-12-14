package com.audiooo.phone.player

import android.app.PendingIntent
import android.content.Intent
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService
import com.audiooo.phone.MainActivity

@OptIn(UnstableApi::class)
class AudioPlaybackService : MediaSessionService() {

    private var mediaSession: MediaSession? = null
    private var exoPlayer: ExoPlayer? = null

    override fun onCreate() {
        super.onCreate()
        PlaybackCoordinator.init(this)

        val cacheDataSourceFactory = AudioCacheManager.provideCacheDataSourceFactory(this)
        val mediaSourceFactory = DefaultMediaSourceFactory(this)
            .setDataSourceFactory(cacheDataSourceFactory)

        val audioAttributes = AudioAttributes.Builder()
            .setUsage(C.USAGE_MEDIA)
            .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
            .build()

        val player = ExoPlayer.Builder(this)
            .setMediaSourceFactory(mediaSourceFactory)
            .setAudioAttributes(audioAttributes, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build()

        exoPlayer = player
        PlaybackCoordinator.attachPlayer(player)

        val forwardingPlayer = object : ForwardingPlayer(player) {
            override fun getAvailableCommands(): Player.Commands {
                return super.getAvailableCommands().buildUpon()
                    .add(Player.COMMAND_SEEK_TO_NEXT)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS)
                    .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                    .build()
            }

            override fun seekToNext() {
                PlaybackCoordinator.nextTrack()
            }

            override fun seekToNextMediaItem() {
                PlaybackCoordinator.nextTrack()
            }

            override fun seekToPrevious() {
                PlaybackCoordinator.previousTrack()
            }

            override fun seekToPreviousMediaItem() {
                PlaybackCoordinator.previousTrack()
            }
        }

        val openAppIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        mediaSession = MediaSession.Builder(this, forwardingPlayer)
            .setSessionActivity(openAppIntent)
            .build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = mediaSession

    override fun onTaskRemoved(rootIntent: Intent?) {
        val player = exoPlayer
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0) {
            // App removed while idle/paused: remember queue + position + downloads, wipe unneeded cache
            PlaybackCoordinator.detachPlayer()
            PlaybackCoordinator.onTaskRemovedOrStopped(clearAllEphemeral = true)
            stopSelf()
        } else {
            // Actively playing in background: flush state & prune stale non-active cache chunks
            PlaybackCoordinator.onTaskRemovedOrStopped(clearAllEphemeral = false)
        }
    }

    override fun onDestroy() {
        PlaybackCoordinator.detachPlayer()
        mediaSession?.release()
        mediaSession = null
        val wasPlaying = exoPlayer?.playWhenReady == true
        exoPlayer?.release()
        exoPlayer = null
        if (!wasPlaying) {
            PlaybackCoordinator.onTaskRemovedOrStopped(clearAllEphemeral = true)
        }
        super.onDestroy()
    }
}
