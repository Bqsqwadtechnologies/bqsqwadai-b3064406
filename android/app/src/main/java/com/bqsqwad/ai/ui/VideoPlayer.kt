package com.bqsqwad.ai.ui

import android.media.MediaPlayer
import android.view.SurfaceView
import android.widget.MediaController
import android.widget.VideoView
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.unit.dp

/**
 * Plays a video BQ Sqwad AI rendered, straight from the backend URL. Nothing is
 * downloaded to the phone and no extra generation is triggered.
 */
@Composable
fun VideoPlayer(url: String, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    AndroidView(
        modifier = modifier.fillMaxWidth().height(220.dp),
        factory = {
            VideoView(context).apply {
                setVideoPath(url)
                val controller = MediaController(context)
                controller.setAnchorView(this)
                setMediaController(controller)
                setOnPreparedListener { player: MediaPlayer -> player.isLooping = false }
            }
        },
        update = { view: VideoView ->
            if (!view.isPlaying) view.seekTo(1)
        },
    )
}

/** Kept so the surface type is referenced consistently on older devices. */
private typealias PlayerSurface = SurfaceView
