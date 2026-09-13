package com.bqsqwad.ai

import android.content.Context
import android.graphics.Bitmap
import android.os.SystemClock
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.max

/**
 * Central camera controller for BQ Sqwad AI Live Camera.
 *
 * Responsibilities:
 * - Owns the CameraX binding used by the Live Camera screen.
 * - Keeps preview and image analysis in one camera session.
 * - Supports front/rear cameras.
 * - Supports torch, zoom and focus.
 * - Throttles AI vision analysis.
 * - Keeps the latest visual observation available to the rest of the app.
 *
 * The controller intentionally does NOT start a background service by itself.
 * Background camera ownership is handled explicitly by LiveCameraService.
 */
class LiveCameraController(
    private val context: Context,
    private val lifecycleOwner: LifecycleOwner,
) {

    companion object {
        const val DEFAULT_ANALYSIS_INTERVAL_MS = 8_000L
        const val DEFAULT_IMAGE_QUALITY = 78
        const val DEFAULT_MAX_IMAGE_DIMENSION = 1280

        private const val ANALYSIS_BACKLOG_LIMIT = 1
    }

    private val cameraExecutor: ExecutorService =
        Executors.newSingleThreadExecutor()

    private val controllerScope =
        CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private var cameraProvider: ProcessCameraProvider? = null
    private var camera: Camera? = null
    private var analysisJob: Job? = null

    private var previewView: PreviewView? = null

    private var currentSelector =
        CameraSelector.DEFAULT_BACK_CAMERA

    private var analysisIntervalMs =
        DEFAULT_ANALYSIS_INTERVAL_MS

    private var lastAnalysisAt = 0L

    private val analysisRunning =
        AtomicBoolean(false)

    private var aiEyesEnabled = true

    var onObservation: ((LiveCameraVision.Observation) -> Unit)? = null

    var onError: ((Throwable) -> Unit)? = null

    var onCameraReady: ((Camera) -> Unit)? = null

    var onFrameAvailable: ((Bitmap) -> Unit)? = null

    /**
     * Starts or rebinds the visible CameraX session.
     */
    fun bind(
        preview: PreviewView,
        intervalMs: Long = DEFAULT_ANALYSIS_INTERVAL_MS,
        aiEyes: Boolean = true,
    ) {

        previewView = preview
        analysisIntervalMs = max(
            2_000L,
            intervalMs,
        )
        aiEyesEnabled = aiEyes

        val future =
            ProcessCameraProvider.getInstance(context)

        future.addListener(
            {

                runCatching {
                    cameraProvider = future.get()

                    bindCamera()

                }.onFailure { error ->
                    onError?.invoke(error)
                }

            },
            ContextCompat.getMainExecutor(context),
        )
    }

    /**
     * Rebinds the currently selected camera.
     */
    private fun bindCamera() {

        val provider = cameraProvider
            ?: return

        val preview = previewView
            ?: return

        runCatching {

            provider.unbindAll()

            val cameraPreview =
                androidx.camera.core.Preview.Builder()
                    .build()
                    .also {
                        it.surfaceProvider =
                            preview.surfaceProvider
                    }

            val analysis =
                ImageAnalysis.Builder()
                    .setBackpressureStrategy(
                        ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST,
                    )
                    .setImageQueueDepth(
                        ANALYSIS_BACKLOG_LIMIT,
                    )
                    .build()

            analysis.setAnalyzer(
                cameraExecutor,
            ) { imageProxy ->

                analyzeFrame(imageProxy)
            }

            camera = provider.bindToLifecycle(
                lifecycleOwner,
                currentSelector,
                cameraPreview,
                analysis,
            )

            camera?.let {
                onCameraReady?.invoke(it)
            }

        }.onFailure { error ->
            onError?.invoke(error)
        }
    }

    /**
     * Switches between rear and front cameras.
     */
    fun switchCamera() {

        currentSelector =
            if (
                currentSelector == CameraSelector.DEFAULT_BACK_CAMERA
            ) {
                CameraSelector.DEFAULT_FRONT_CAMERA
            } else {
                CameraSelector.DEFAULT_BACK_CAMERA
            }

        bindCamera()
    }

    /**
     * Enables or disables continuous AI eyes analysis.
     */
    fun setAiEyesEnabled(enabled: Boolean) {
        aiEyesEnabled = enabled

        if (!enabled) {
            analysisRunning.set(false)
        }
    }

    /**
     * Controls the camera torch.
     */
    fun setTorch(enabled: Boolean) {

        val control = camera
            ?.cameraControl
            ?: return

        if (camera?.cameraInfo?.hasFlashUnit() == true) {
            control.enableTorch(enabled)
        }
    }

    /**
     * Returns whether the active camera has a torch.
     */
    fun hasTorch(): Boolean =
        camera?.cameraInfo?.hasFlashUnit() == true

    /**
     * Sets digital zoom.
     */
    fun setZoom(
        zoom: Float,
    ) {

        val control =
            camera?.cameraControl
                ?: return

        val info =
            camera?.cameraInfo
                ?: return

        val state =
            info.zoomState.value
                ?: return

        val minZoom = state.minZoomRatio
        val maxZoom = state.maxZoomRatio

        val value = zoom.coerceIn(
            minZoom,
            maxZoom,
        )

        control.setZoomRatio(value)
    }

    /**
     * Returns the currently supported minimum zoom.
     */
    fun minZoom(): Float =
        camera?.cameraInfo?.zoomState?.value?.minZoomRatio
            ?: 1f

    /**
     * Returns the currently supported maximum zoom.
     */
    fun maxZoom(): Float =
        camera?.cameraInfo?.zoomState?.value?.maxZoomRatio
            ?: 1f

    /**
     * Tap-to-focus.
     */
    fun focus(
        x: Float,
        y: Float,
    ) {

        val preview = previewView
            ?: return

        val camera = camera
            ?: return

        runCatching {

            val factory =
                preview.meteringPointFactory

            val point =
                factory.createPoint(
                    x,
                    y,
                )

            val action =
                androidx.camera.core.FocusMeteringAction
                    .Builder(point)
                    .build()

            camera.cameraControl.startFocusAndMetering(action)

        }.onFailure { error ->
            onError?.invoke(error)
        }
    }

    /**
     * Captures a current frame for a manual scan.
     *
     * The image-analysis stream supplies the frame. This avoids creating
     * another competing camera use case just for scanning.
     */
    fun requestScan() {

        val preview = previewView
            ?: return

        // The next analyzed frame is treated as a manual observation.
        manualScanRequested = true

        // Keep the preview referenced so the analyzer remains active.
        preview.postInvalidate()
    }

    private var manualScanRequested = false

    /**
     * CameraX analyzer.
     *
     * The image conversion is delegated to the safe YUV converter below.
     * Frames are throttled before they reach the network.
     */
    private fun analyzeFrame(
        imageProxy: ImageProxy,
    ) {

        try {

            val now =
                SystemClock.elapsedRealtime()

            val manualScan =
                manualScanRequested

            val intervalPassed =
                now - lastAnalysisAt >= analysisIntervalMs

            if (
                !manualScan &&
                (
                    !aiEyesEnabled ||
                        !intervalPassed
                    )
            ) {
                return
            }

            if (
                !analysisRunning.compareAndSet(
                    false,
                    true,
                )
            ) {
                return
            }

            manualScanRequested = false
            lastAnalysisAt = now

            val bitmap =
                imageProxy.toUprightBitmap()

            if (bitmap == null) {
                analysisRunning.set(false)
                return
            }

            onFrameAvailable?.invoke(bitmap)

            val instruction =
                if (manualScan) {
                    """
                    Perform a detailed visual scan of this camera frame.

                    Tell the user what is clearly visible.
                    Read visible text when possible.
                    Identify important objects, signs, surroundings and
                    useful visual details.

                    Do not guess details that cannot actually be seen.
                    """.trimIndent()
                } else {
                    """
                    You are BQ Sqwad AI's continuous visual eyes.

                    Examine this frame and identify useful changes or
                    important things that are genuinely visible.

                    Focus on objects, people, text, signs, surroundings,
                    actions and anything relevant to understanding the
                    user's current environment.

                    Be concise.
                    Do not invent details.
                    """.trimIndent()
                }

            controllerScope.launch(Dispatchers.IO) {

                try {

                    val dataUrl =
                        LiveCameraVision.bitmapToDataUrl(
                            bitmap = bitmap,
                            quality = DEFAULT_IMAGE_QUALITY,
                            maxDimension = DEFAULT_MAX_IMAGE_DIMENSION,
                        )

                    val observation =
                        LiveCameraVision.analyze(
                            imageDataUrl = dataUrl,
                            instruction = instruction,
                        )

                    if (observation != null) {
                        onObservation?.invoke(observation)
                    }

                } catch (error: Throwable) {

                    onError?.invoke(error)

                } finally {

                    if (!bitmap.isRecycled) {
                        bitmap.recycle()
                    }

                    analysisRunning.set(false)
                }
            }

        } catch (error: Throwable) {

            analysisRunning.set(false)
            onError?.invoke(error)

        } finally {

            imageProxy.close()
        }
    }

    /**
     * Stops the visible camera session.
     */
    fun stop() {

        analysisJob?.cancel()
        analysisJob = null

        cameraProvider?.unbindAll()

        camera = null
        previewView = null

        analysisRunning.set(false)
    }

    /**
     * Releases executor/coroutine resources.
     */
    fun release() {

        stop()

        cameraExecutor.shutdownNow()

        controllerScope.cancel()

        cameraProvider = null
    }
}

/**
 * Safely converts CameraX YUV_420_888 frames to an upright RGB Bitmap.
 *
 * This handles the common YUV plane layout instead of incorrectly treating
 * the first Y plane as if it were already an RGB image.
 */
private fun ImageProxy.toUprightBitmap(): Bitmap? {

    return runCatching {

        val nv21 =
            yuv420ToNv21(this)

        val yuvImage =
            android.graphics.YuvImage(
                nv21,
                android.graphics.ImageFormat.NV21,
                width,
                height,
                null,
            )

        val output =
            java.io.ByteArrayOutputStream()

        yuvImage.compressToJpeg(
            android.graphics.Rect(
                0,
                0,
                width,
                height,
            ),
            85,
            output,
        )

        val bytes =
            output.toByteArray()

        val raw =
            android.graphics.BitmapFactory
                .decodeByteArray(
                    bytes,
                    0,
                    bytes.size,
                )
                ?: return@runCatching null

        val rotation =
            imageInfo.rotationDegrees

        if (rotation == 0) {
            raw
        } else {

            val matrix =
                android.graphics.Matrix().apply {
                    postRotate(rotation.toFloat())
                }

            android.graphics.Bitmap
                .createBitmap(
                    raw,
                    0,
                    0,
                    raw.width,
                    raw.height,
                    matrix,
                    true,
                )
                .also {
                    if (it !== raw) {
                        raw.recycle()
                    }
                }
        }

    }.getOrNull()
}

/**
 * Converts the three YUV_420_888 planes into NV21 while respecting
 * row/pixel strides.
 */
private fun yuv420ToNv21(
    image: ImageProxy,
): ByteArray {

    val width = image.width
    val height = image.height

    val ySize = width * height
    val uvSize = width * height / 2

    val output =
        ByteArray(ySize + uvSize)

    val planes =
        image.planes

    val yPlane =
        planes[0]

    val uPlane =
        planes[1]

    val vPlane =
        planes[2]

    var outputOffset = 0

    val yBuffer =
        yPlane.buffer

    val yRowStride =
        yPlane.rowStride

    val yPixelStride =
        yPlane.pixelStride

    for (row in 0 until height) {

        val rowStart =
            row * yRowStride

        for (col in 0 until width) {

            val index =
                rowStart + col * yPixelStride

            output[outputOffset++] =
                yBuffer.get(index)
        }
    }

    val chromaHeight =
        height / 2

    val chromaWidth =
        width / 2

    val uBuffer =
        uPlane.buffer

    val vBuffer =
        vPlane.buffer

    val uRowStride =
        uPlane.rowStride

    val vRowStride =
        vPlane.rowStride

    val uPixelStride =
        uPlane.pixelStride

    val vPixelStride =
        vPlane.pixelStride

    for (row in 0 until chromaHeight) {

        val uRowStart =
            row * uRowStride

        val vRowStart =
            row * vRowStride

        for (col in 0 until chromaWidth) {

            val uIndex =
                uRowStart + col * uPixelStride

            val vIndex =
                vRowStart + col * vPixelStride

            output[outputOffset++] =
                vBuffer.get(vIndex)

            output[outputOffset++] =
                uBuffer.get(uIndex)
        }
    }

    return output
}
