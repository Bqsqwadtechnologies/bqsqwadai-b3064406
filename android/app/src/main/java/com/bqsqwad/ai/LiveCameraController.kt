package com.bqsqwad.ai

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageFormat
import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.YuvImage
import android.util.Log
import android.view.Surface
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
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.io.ByteArrayOutputStream
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class LiveCameraController(
    private val lifecycleOwner: LifecycleOwner,
    private val previewView: PreviewView,
    private val onObservation: (String) -> Unit = {},
    private val onError: (String) -> Unit = {},
    private val onCameraReady: () -> Unit = {}
) {

    companion object {
        private const val TAG = "LiveCameraController"

        private const val ANALYSIS_INTERVAL_MS = 8_000L

        private const val JPEG_QUALITY = 82

        private const val MAX_IMAGE_DIMENSION = 1280
    }

    private val context = previewView.context.applicationContext

    private var cameraProvider: ProcessCameraProvider? = null

    private var camera: Camera? = null

    private var cameraSelector =
        CameraSelector.DEFAULT_BACK_CAMERA

    private var preview: Preview? = null

    private var imageAnalysis: ImageAnalysis? = null

    private val cameraExecutor: ExecutorService =
        Executors.newSingleThreadExecutor()

    private val scope =
        CoroutineScope(
            SupervisorJob() + Dispatchers.Main.immediate
        )

    /**
     * Prevents multiple camera frames from being analyzed
     * simultaneously.
     */
    private val analyzing =
        AtomicBoolean(false)

    @Volatile
    private var aiEyesEnabled = true

    @Volatile
    private var lastAnalysisTime = 0L

    @Volatile
    private var forceNextAnalysis = false

    @Volatile
    private var released = false

    fun start() {
        if (released) return

        val providerFuture =
            ProcessCameraProvider.getInstance(context)

        providerFuture.addListener(
            {
                if (released) return@addListener

                try {
                    val provider = providerFuture.get()

                    cameraProvider = provider

                    bindCamera(provider)

                } catch (e: Exception) {
                    Log.e(
                        TAG,
                        "Unable to obtain camera provider",
                        e
                    )

                    reportError(
                        e.message
                            ?: "Unable to start the camera."
                    )
                }
            },
            ContextCompat.getMainExecutor(context)
        )
    }

    private fun bindCamera(
        provider: ProcessCameraProvider
    ) {
        if (released) return

        try {
            /*
             * Stop the previous analyzer before rebinding.
             */
            imageAnalysis?.clearAnalyzer()

            provider.unbindAll()

            preview =
                Preview.Builder()
                    .build()
                    .also { previewUseCase ->
                        previewUseCase.setSurfaceProvider(
                            previewView.surfaceProvider
                        )
                    }

            imageAnalysis =
                ImageAnalysis.Builder()
                    .setBackpressureStrategy(
                        ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST
                    )
                    .setOutputImageFormat(
                        ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888
                    )
                    .build()
                    .also { analysis ->

                        analysis.setAnalyzer(
                            cameraExecutor
                        ) { imageProxy ->
                            analyzeFrame(imageProxy)
                        }
                    }

            camera =
                provider.bindToLifecycle(
                    lifecycleOwner,
                    cameraSelector,
                    preview,
                    imageAnalysis
                )

            /*
             * Start the first AI scan immediately.
             */
            lastAnalysisTime = 0L
            forceNextAnalysis = true

            LiveCameraContext.setCameraActive(true)

            onCameraReady()

        } catch (e: Exception) {
            Log.e(
                TAG,
                "Unable to bind camera",
                e
            )

            camera = null

            LiveCameraContext.setCameraActive(false)

            reportError(
                e.message
                    ?: "Unable to connect to the camera."
            )
        }
    }

    private fun analyzeFrame(
        imageProxy: ImageProxy
    ) {
        try {
            if (released || !aiEyesEnabled) {
                imageProxy.close()
                return
            }

            val now =
                System.currentTimeMillis()

            val forced =
                forceNextAnalysis

            if (
                !forced &&
                now - lastAnalysisTime <
                ANALYSIS_INTERVAL_MS
            ) {
                imageProxy.close()
                return
            }

            if (
                !analyzing.compareAndSet(
                    false,
                    true
                )
            ) {
                imageProxy.close()
                return
            }

            /*
             * Consume the forced scan request.
             */
            forceNextAnalysis = false

            lastAnalysisTime = now

            val bitmap =
                imageProxyToBitmap(imageProxy)

            imageProxy.close()

            if (bitmap == null) {
                analyzing.set(false)
                return
            }

            scope.launch(Dispatchers.IO) {
                try {
                    if (released || !aiEyesEnabled) {
                        bitmap.recycle()
                        return@launch
                    }

                    val dataUrl =
                        LiveCameraVision.bitmapToDataUrl(
                            bitmap = bitmap,
                            quality = JPEG_QUALITY,
                            maxDimension = MAX_IMAGE_DIMENSION
                        )

                    bitmap.recycle()

                    val observation =
                        LiveCameraVision.analyze(
                            dataUrl
                        )

                    if (
                        observation != null &&
                        observation.text.isNotBlank()
                    ) {
                        launch(Dispatchers.Main) {
                            if (released) return@launch

                            LiveCameraContext
                                .updateCameraObservation(
                                    observation.text
                                )

                            onObservation(
                                observation.text
                            )
                        }
                    }

                } catch (e: CancellationException) {
                    throw e

                } catch (e: Exception) {
                    Log.e(
                        TAG,
                        "Camera AI analysis failed",
                        e
                    )

                    launch(Dispatchers.Main) {
                        if (!released) {
                            reportError(
                                e.message
                                    ?: "Camera AI analysis failed."
                            )
                        }
                    }

                } finally {
                    analyzing.set(false)
                }
            }

        } catch (e: Exception) {
            try {
                imageProxy.close()
            } catch (_: Exception) {
            }

            analyzing.set(false)

            Log.e(
                TAG,
                "Unable to process camera frame",
                e
            )

            reportError(
                e.message
                    ?: "Unable to process camera frame."
            )
        }
    }

    /**
     * Forces the next available camera frame to be sent
     * to the AI immediately.
     */
    fun requestScan() {
        if (released) return

        forceNextAnalysis = true

        lastAnalysisTime = 0L
    }

    fun setAiEyesEnabled(
        enabled: Boolean
    ) {
        if (released) return

        aiEyesEnabled = enabled

        if (!enabled) {
            forceNextAnalysis = false

            LiveCameraContext.clearObservation()
        } else {
            lastAnalysisTime = 0L
            forceNextAnalysis = true
        }
    }

    fun isAiEyesEnabled(): Boolean {
        return aiEyesEnabled
    }

    fun switchCamera() {
        if (released) return

        cameraSelector =
            if (
                cameraSelector ==
                CameraSelector.DEFAULT_BACK_CAMERA
            ) {
                CameraSelector.DEFAULT_FRONT_CAMERA
            } else {
                CameraSelector.DEFAULT_BACK_CAMERA
            }

        cameraProvider?.let { provider ->
            bindCamera(provider)
        }
    }

    fun setTorch(
        enabled: Boolean
    ) {
        camera?.cameraControl?.enableTorch(
            enabled
        )
    }

    fun toggleTorch() {
        val current =
            camera
                ?.cameraInfo
                ?.torchState
                ?.value

        setTorch(
            current !=
                androidx.camera.core.TorchState.ON
        )
    }

    fun setZoom(
        zoomRatio: Float
    ) {
        val currentCamera =
            camera ?: return

        val zoomState =
            currentCamera
                .cameraInfo
                .zoomState
                .value
                ?: return

        val safeZoom =
            zoomRatio.coerceIn(
                zoomState.minZoomRatio,
                zoomState.maxZoomRatio
            )

        currentCamera
            .cameraControl
            .setZoomRatio(safeZoom)
    }

    fun zoomIn() {
        val currentCamera =
            camera ?: return

        val state =
            currentCamera
                .cameraInfo
                .zoomState
                .value
                ?: return

        val next =
            (state.zoomRatio + 0.5f)
                .coerceIn(
                    state.minZoomRatio,
                    state.maxZoomRatio
                )

        currentCamera
            .cameraControl
            .setZoomRatio(next)
    }

    fun zoomOut() {
        val currentCamera =
            camera ?: return

        val state =
            currentCamera
                .cameraInfo
                .zoomState
                .value
                ?: return

        val next =
            (state.zoomRatio - 0.5f)
                .coerceIn(
                    state.minZoomRatio,
                    state.maxZoomRatio
                )

        currentCamera
            .cameraControl
            .setZoomRatio(next)
    }

    fun resetZoom() {
        camera
            ?.cameraControl
            ?.setZoomRatio(1f)
    }

    fun tapToFocus(
        x: Float,
        y: Float
    ) {
        val currentCamera =
            camera ?: return

        if (
            previewView.width <= 0 ||
            previewView.height <= 0
        ) {
            return
        }

        val factory =
            previewView.meteringPointFactory

        val point =
            factory.createPoint(
                x.coerceIn(
                    0f,
                    previewView.width.toFloat()
                ),
                y.coerceIn(
                    0f,
                    previewView.height.toFloat()
                )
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

        currentCamera
            .cameraControl
            .startFocusAndMetering(action)
    }

    fun focusCenter() {
        tapToFocus(
            previewView.width / 2f,
            previewView.height / 2f
        )
    }

    fun getZoomRatio(): Float {
        return camera
            ?.cameraInfo
            ?.zoomState
            ?.value
            ?.zoomRatio
            ?: 1f
    }

    fun hasFlash(): Boolean {
        return camera
            ?.cameraInfo
            ?.hasFlashUnit()
            == true
    }

    fun isFrontCamera(): Boolean {
        return cameraSelector ==
            CameraSelector.DEFAULT_FRONT_CAMERA
    }

    fun stop() {
        if (released) return

        try {
            imageAnalysis?.clearAnalyzer()

            cameraProvider?.unbindAll()

        } catch (e: Exception) {
            Log.w(
                TAG,
                "Error while stopping camera",
                e
            )
        }

        camera = null
        preview = null
        imageAnalysis = null

        analyzing.set(false)

        forceNextAnalysis = false

        LiveCameraContext.setCameraActive(false)
        LiveCameraContext.clearObservation()
    }

    fun release() {
        if (released) return

        released = true

        try {
            imageAnalysis?.clearAnalyzer()

            cameraProvider?.unbindAll()

        } catch (e: Exception) {
            Log.w(
                TAG,
                "Error while releasing camera",
                e
            )
        }

        camera = null
        preview = null
        imageAnalysis = null
        cameraProvider = null

        analyzing.set(false)

        forceNextAnalysis = false

        LiveCameraContext.setCameraActive(false)
        LiveCameraContext.clearObservation()

        scope.cancel()

        cameraExecutor.shutdownNow()
    }

    /**
     * Converts CameraX YUV_420_888 frames to a Bitmap.
     *
     * This implementation correctly respects rowStride and
     * pixelStride for all three image planes.
     */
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

            val success =
                yuvImage.compressToJpeg(
                    Rect(
                        0,
                        0,
                        image.width,
                        image.height
                    ),
                    JPEG_QUALITY,
                    output
                )

            if (!success) {
                return null
            }

            val jpegBytes =
                output.toByteArray()

            if (jpegBytes.isEmpty()) {
                return null
            }

            val bitmap =
                BitmapFactory.decodeByteArray(
                    jpegBytes,
                    0,
                    jpegBytes.size
                )
                    ?: return null

            rotateBitmap(
                bitmap = bitmap,
                rotationDegrees =
                    image.imageInfo.rotationDegrees
            )

        } catch (e: Exception) {
            Log.e(
                TAG,
                "Failed converting camera frame",
                e
            )

            null
        }
    }

    /**
     * Correctly converts YUV_420_888 into NV21 while
     * respecting arbitrary row/pixel strides.
     */
    private fun yuv420ToNv21(
        image: ImageProxy
    ): ByteArray {
        val width = image.width
        val height = image.height

        val ySize =
            width * height

        val uvSize =
            width * height / 2

        val nv21 =
            ByteArray(
                ySize + uvSize
            )

        val planes =
            image.planes

        /*
         * Y plane.
         */
        copyPlane(
            plane = planes[0],
            width = width,
            height = height,
            output = nv21,
            outputOffset = 0,
            outputPixelStride = 1
        )

        /*
         * CameraX YUV 420 chroma planes are half
         * resolution.
         */
        val chromaWidth =
            (width + 1) / 2

        val chromaHeight =
            (height + 1) / 2

        val uPlane =
            planes[1]

        val vPlane =
            planes[2]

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

        var outputOffset =
            ySize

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
                    uIndex < uBuffer.limit() &&
                    vIndex < vBuffer.limit() &&
                    outputOffset + 1 <
                    nv21.size
                ) {

                    /*
                     * NV21 requires V then U.
                     */
                    nv21[outputOffset++] =
                        vBuffer.get(vIndex)

                    nv21[outputOffset++] =
                        uBuffer.get(uIndex)
                }
            }
        }

        return nv21
    }

    private fun copyPlane(
        plane: ImageProxy.PlaneProxy,
        width: Int,
        height: Int,
        output: ByteArray,
        outputOffset: Int,
        outputPixelStride: Int
    ) {
        val buffer =
            plane.buffer

        val rowStride =
            plane.rowStride

        val pixelStride =
            plane.pixelStride

        var outputIndex =
            outputOffset

        for (row in 0 until height) {

            val rowStart =
                row * rowStride

            for (col in 0 until width) {

                val index =
                    rowStart +
                        col * pixelStride

                if (
                    index >= buffer.limit() ||
                    outputIndex >= output.size
                ) {
                    continue
                }

                output[outputIndex++] =
                    buffer.get(index)
            }
        }
    }

    private fun rotateBitmap(
        bitmap: Bitmap,
        rotationDegrees: Int
    ): Bitmap {

        /*
         * rotationDegrees comes from CameraX and is already
         * expressed as 0/90/180/270 degrees.
         *
         * Do NOT compare it with Surface.ROTATION_0,
         * because Surface.ROTATION_0 is a display rotation
         * constant, not an angle.
         */
        val normalizedRotation =
            ((rotationDegrees % 360) + 360) % 360

        if (normalizedRotation == 0) {
            return bitmap
        }

        val matrix =
            Matrix().apply {
                postRotate(
                    normalizedRotation.toFloat()
                )
            }

        return try {
            Bitmap.createBitmap(
                bitmap,
                0,
                0,
                bitmap.width,
                bitmap.height,
                matrix,
                true
            ).also { rotated ->

                if (rotated !== bitmap) {
                    bitmap.recycle()
                }
            }

        } catch (e: Exception) {
            Log.w(
                TAG,
                "Unable to rotate bitmap",
                e
            )

            bitmap
        }
    }

    private fun reportError(
        message: String
    ) {
        if (released) return

        onError(message)
    }
}
