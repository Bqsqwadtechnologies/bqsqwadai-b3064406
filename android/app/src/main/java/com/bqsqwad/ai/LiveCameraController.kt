package com.bqsqwad.ai

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageFormat
import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.YuvImage
import android.os.Handler
import android.os.Looper
import android.view.MotionEvent
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class LiveCameraController(
    private val context: Context,
    private val lifecycleOwner: LifecycleOwner,
    private val previewView: PreviewView,
    private val onObservation: (String) -> Unit,
    private val onError: (String) -> Unit,
    private val onCameraReady: (Float) -> Unit = {}
) {

    private val mainHandler = Handler(Looper.getMainLooper())

    private val analysisExecutor =
        Executors.newSingleThreadExecutor()

    private val controllerScope =
        CoroutineScope(
            SupervisorJob() + Dispatchers.Default
        )

    private var cameraProvider: ProcessCameraProvider? = null
    private var camera: Camera? = null

    private var usingFrontCamera = false

    private var torchEnabled = false

    private var aiEyesEnabled = true

    private var manualScanRequested = false

    private var lastAnalysisTime = 0L

    private var maxZoomRatio = 1f

    private val analysisRunning =
        AtomicBoolean(false)

    private var destroyed = false

    fun bind(frontCamera: Boolean = false) {

        if (destroyed) return

        usingFrontCamera = frontCamera

        val providerFuture =
            ProcessCameraProvider.getInstance(context)

        providerFuture.addListener({

            if (destroyed) return

            try {
                cameraProvider =
                    providerFuture.get()

                bindUseCases()

            } catch (e: Exception) {
                notifyError(
                    e.message ?: "Unable to start camera."
                )
            }

        }, ContextCompat.getMainExecutor(context))
    }

    private fun bindUseCases() {

        val provider =
            cameraProvider ?: return

        try {
            provider.unbindAll()

            val selector =
                if (usingFrontCamera) {
                    CameraSelector.DEFAULT_FRONT_CAMERA
                } else {
                    CameraSelector.DEFAULT_BACK_CAMERA
                }

            if (!provider.hasCamera(selector)) {
                notifyError(
                    if (usingFrontCamera) {
                        "Front camera is not available on this device."
                    } else {
                        "Rear camera is not available on this device."
                    }
                )
                return
            }

            val preview =
                Preview.Builder()
                    .build()
                    .also {
                        it.surfaceProvider =
                            previewView.surfaceProvider
                    }

            val analysis =
                ImageAnalysis.Builder()
                    .setBackpressureStrategy(
                        ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST
                    )
                    .setOutputImageFormat(
                        ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888
                    )
                    .build()

            analysis.setAnalyzer(
                analysisExecutor
            ) { imageProxy ->
                analyzeFrame(imageProxy)
            }

            camera =
                provider.bindToLifecycle(
                    lifecycleOwner,
                    selector,
                    preview,
                    analysis
                )

            maxZoomRatio =
                camera
                    ?.cameraInfo
                    ?.zoomState
                    ?.value
                    ?.maxZoomRatio
                    ?: 1f

            mainHandler.post {
                onCameraReady(maxZoomRatio)
            }

            if (torchEnabled) {
                setTorch(true)
            }

            LiveCameraContext.setCameraActive(true)

        } catch (e: Exception) {
            notifyError(
                e.message ?: "Camera could not be started."
            )
        }
    }

    fun switchCamera() {

        if (destroyed) return

        usingFrontCamera = !usingFrontCamera

        bindUseCases()
    }

    fun isUsingFrontCamera(): Boolean {
        return usingFrontCamera
    }

    fun setTorch(enabled: Boolean) {

        torchEnabled = enabled

        val currentCamera =
            camera ?: return

        if (!currentCamera.cameraInfo.hasFlashUnit()) {
            torchEnabled = false
            notifyError("This camera does not have a torch.")
            return
        }

        try {
            currentCamera.cameraControl.enableTorch(
                enabled
            )
        } catch (e: Exception) {
            notifyError(
                e.message ?: "Unable to control torch."
            )
        }
    }

    fun isTorchEnabled(): Boolean {
        return torchEnabled
    }

    fun setZoom(ratio: Float) {

        val currentCamera =
            camera ?: return

        val zoomState =
            currentCamera.cameraInfo.zoomState.value
                ?: return

        val min =
            zoomState.minZoomRatio

        val max =
            zoomState.maxZoomRatio

        val safe =
            ratio.coerceIn(min, max)

        currentCamera.cameraControl.setZoomRatio(
            safe
        )
    }

    fun zoomIn(step: Float = 0.5f) {

        val currentCamera =
            camera ?: return

        val zoomState =
            currentCamera.cameraInfo.zoomState.value
                ?: return

        setZoom(
            zoomState.zoomRatio + step
        )
    }

    fun zoomOut(step: Float = 0.5f) {

        val currentCamera =
            camera ?: return

        val zoomState =
            currentCamera.cameraInfo.zoomState.value
                ?: return

        setZoom(
            zoomState.zoomRatio - step
        )
    }

    fun currentZoom(): Float {

        return camera
            ?.cameraInfo
            ?.zoomState
            ?.value
            ?.zoomRatio
            ?: 1f
    }

    fun tapToFocus(
        x: Float,
        y: Float
    ) {

        val currentCamera =
            camera ?: return

        try {
            val factory =
                previewView.meteringPointFactory

            val point =
                factory.createPoint(
                    x,
                    y
                )

            val action =
                FocusMeteringAction.Builder(
                    point,
                    FocusMeteringAction.FLAG_AF
                )
                    .setAutoCancelDuration(
                        3,
                        TimeUnit.SECONDS
                    )
                    .build()

            currentCamera.cameraControl.startFocusAndMetering(
                action
            )

        } catch (e: Exception) {
            notifyError(
                e.message ?: "Unable to focus camera."
            )
        }
    }

    fun attachTapToFocus() {

        previewView.setOnTouchListener { _, event ->

            if (event.action == MotionEvent.ACTION_UP) {
                tapToFocus(
                    event.x,
                    event.y
                )
            }

            true
        }
    }

    fun setAiEyesEnabled(enabled: Boolean) {

        aiEyesEnabled = enabled

        if (!enabled) {
            LiveCameraContext.clearObservation()
        }
    }

    fun isAiEyesEnabled(): Boolean {
        return aiEyesEnabled
    }

    fun requestScan() {

        manualScanRequested = true
    }

    private fun analyzeFrame(
        imageProxy: ImageProxy
    ) {

        try {

            if (destroyed) {
                return
            }

            val now =
                System.currentTimeMillis()

            val shouldAnalyze =
                manualScanRequested ||
                    (
                        aiEyesEnabled &&
                            now - lastAnalysisTime >=
                            ANALYSIS_INTERVAL_MS
                        )

            if (!shouldAnalyze) {
                return
            }

            if (!analysisRunning.compareAndSet(
                    false,
                    true
                )
            ) {
                return
            }

            manualScanRequested = false
            lastAnalysisTime = now

            val bitmap =
                imageProxyToBitmap(
                    imageProxy
                )

            if (bitmap == null) {
                analysisRunning.set(false)
                return
            }

            controllerScope.launch {

                try {

                    val dataUrl =
                        LiveCameraVision.bitmapToDataUrl(
                            bitmap = bitmap,
                            quality = 78,
                            maxDimension = 1280
                        )

                    val observation =
                        LiveCameraVision.analyze(
                            imageDataUrl = dataUrl,
                            instruction =
                                LIVE_CAMERA_INSTRUCTION
                        )

                    if (observation != null) {

                        val text =
                            observation.text.trim()

                        if (text.isNotEmpty()) {

                            LiveCameraContext
                                .updateCameraObservation(
                                    text
                                )

                            mainHandler.post {
                                if (!destroyed) {
                                    onObservation(text)
                                }
                            }
                        }
                    }

                } catch (e: Exception) {

                    mainHandler.post {
                        if (!destroyed) {
                            onError(
                                e.message
                                    ?: "Vision analysis failed."
                            )
                        }
                    }

                } finally {

                    if (!bitmap.isRecycled) {
                        bitmap.recycle()
                    }

                    analysisRunning.set(false)
                }
            }

        } finally {
            imageProxy.close()
        }
    }

    private fun imageProxyToBitmap(
        image: ImageProxy
    ): Bitmap? {

        return try {

            if (
                image.format !=
                ImageFormat.YUV_420_888
            ) {
                return null
            }

            val nv21 =
                yuv420ToNv21(image)

            val yuvImage =
                YuvImage(
                    nv21,
                    ImageFormat.NV21,
                    image.width,
                    image.height,
                    null
                )

            val output =
                ByteArrayOutputStream()

            yuvImage.compressToJpeg(
                Rect(
                    0,
                    0,
                    image.width,
                    image.height
                ),
                90,
                output
            )

            val jpeg =
                output.toByteArray()

            val rawBitmap =
                BitmapFactory.decodeByteArray(
                    jpeg,
                    0,
                    jpeg.size
                ) ?: return null

            val rotation =
                image.imageInfo.rotationDegrees

            if (rotation == 0) {
                rawBitmap
            } else {

                val matrix =
                    Matrix().apply {
                        postRotate(
                            rotation.toFloat()
                        )

                        if (usingFrontCamera) {
                            postScale(
                                -1f,
                                1f
                            )
                        }
                    }

                val rotated =
                    Bitmap.createBitmap(
                        rawBitmap,
                        0,
                        0,
                        rawBitmap.width,
                        rawBitmap.height,
                        matrix,
                        true
                    )

                if (rotated !== rawBitmap) {
                    rawBitmap.recycle()
                }

                rotated
            }

        } catch (_: Exception) {
            null
        }
    }

    private fun yuv420ToNv21(
        image: ImageProxy
    ): ByteArray {

        val width =
            image.width

        val height =
            image.height

        val output =
            ByteArray(
                width * height * 3 / 2
            )

        val yPlane =
            image.planes[0]

        val uPlane =
            image.planes[1]

        val vPlane =
            image.planes[2]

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
                    rowStart +
                        col * yPixelStride

                if (
                    index >= 0 &&
                    index < yBuffer.limit()
                ) {
                    output[outputOffset++] =
                        yBuffer.get(index)
                }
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
                    uRowStart +
                        col * uPixelStride

                val vIndex =
                    vRowStart +
                        col * vPixelStride

                if (
                    vIndex >= 0 &&
                    vIndex < vBuffer.limit()
                ) {
                    output[outputOffset++] =
                        vBuffer.get(vIndex)
                }

                if (
                    uIndex >= 0 &&
                    uIndex < uBuffer.limit()
                ) {
                    output[outputOffset++] =
                        uBuffer.get(uIndex)
                }
            }
        }

        return output
    }

    fun stop() {

        if (destroyed) return

        try {
            cameraProvider?.unbindAll()
        } catch (_: Exception) {
        }

        camera = null

        LiveCameraContext.setCameraActive(
            false
        )
    }

    fun release() {

        if (destroyed) return

        destroyed = true

        stop()

        try {
            previewView.setOnTouchListener(null)
        } catch (_: Exception) {
        }

        try {
            analysisExecutor.shutdownNow()
        } catch (_: Exception) {
        }

        controllerScope.cancel()

        cameraProvider = null
    }

    private fun notifyError(
        message: String
    ) {
        mainHandler.post {
            if (!destroyed) {
                onError(message)
            }
        }
    }

    companion object {

        private const val ANALYSIS_INTERVAL_MS =
            8000L

        private const val LIVE_CAMERA_INSTRUCTION = """
            You are BQ Sqwad AI Live Camera.

            You are the user's visual AI eyes.

            Carefully analyze the supplied camera frame.

            Identify only information that is genuinely visible:
            objects, people, text, signs, surroundings, colors,
            activities, interfaces, documents and useful scene context.

            If text is visible, read it accurately when possible.

            If something cannot be determined from the image,
            say so rather than guessing.

            Keep the observation concise enough for real-time use,
            but include the most useful details.
        """
    }
}
