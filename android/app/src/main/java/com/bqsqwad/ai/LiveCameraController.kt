package com.bqsqwad.ai

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageFormat
import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.YuvImage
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

    private val context = previewView.context

    private var cameraProvider: ProcessCameraProvider? = null
    private var camera: Camera? = null
    private var cameraSelector = CameraSelector.DEFAULT_BACK_CAMERA

    private var preview: Preview? = null
    private var imageAnalysis: ImageAnalysis? = null

    private val cameraExecutor: ExecutorService =
        Executors.newSingleThreadExecutor()

    private val scope =
        CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private val analyzing = AtomicBoolean(false)

    private var aiEyesEnabled = true
    private var lastAnalysisTime = 0L

    private val analysisIntervalMs = 8_000L

    private var released = false

    fun start() {
        if (released) return

        val providerFuture = ProcessCameraProvider.getInstance(context)

        providerFuture.addListener(
            {
                if (released) {
                    return@addListener
                }

                try {
                    val provider = providerFuture.get()

                    cameraProvider = provider
                    bindCamera(provider)

                } catch (e: Exception) {
                    onError(
                        e.message ?: "Unable to start the camera."
                    )
                }
            },
            ContextCompat.getMainExecutor(context)
        )
    }

    @SuppressLint("UnsafeOptInUsageError")
    private fun bindCamera(
        provider: ProcessCameraProvider
    ) {
        if (released) return

        try {
            provider.unbindAll()

            preview = Preview.Builder()
                .build()
                .also {
                    it.setSurfaceProvider(previewView.surfaceProvider)
                }

            imageAnalysis = ImageAnalysis.Builder()
                .setBackpressureStrategy(
                    ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST
                )
                .setOutputImageFormat(
                    ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888
                )
                .build()
                .also { analysis ->

                    analysis.setAnalyzer(cameraExecutor) { imageProxy ->
                        analyzeFrame(imageProxy)
                    }
                }

            camera = provider.bindToLifecycle(
                lifecycleOwner,
                cameraSelector,
                preview,
                imageAnalysis
            )

            onCameraReady()

        } catch (e: Exception) {
            onError(
                e.message ?: "Unable to connect to the camera."
            )
        }
    }

    @SuppressLint("UnsafeOptInUsageError")
    private fun analyzeFrame(imageProxy: ImageProxy) {
        try {
            if (released || !aiEyesEnabled) {
                imageProxy.close()
                return
            }

            val now = System.currentTimeMillis()

            if (now - lastAnalysisTime < analysisIntervalMs) {
                imageProxy.close()
                return
            }

            if (!analyzing.compareAndSet(false, true)) {
                imageProxy.close()
                return
            }

            lastAnalysisTime = now

            val bitmap = imageProxyToBitmap(imageProxy)

            imageProxy.close()

            if (bitmap == null) {
                analyzing.set(false)
                return
            }

            scope.launch(Dispatchers.IO) {
                try {
                    val dataUrl =
                        LiveCameraVision.bitmapToDataUrl(
                            bitmap = bitmap,
                            quality = 78,
                            maxDimension = 1280
                        )

                    bitmap.recycle()

                    val observation =
                        LiveCameraVision.analyze(dataUrl)

                    if (observation != null) {
                        launch(Dispatchers.Main) {
                            if (!released) {
                                LiveCameraContext.updateCameraObservation(
                                    observation.text
                                )

                                onObservation(observation.text)
                            }
                        }
                    }

                } catch (e: Exception) {
                    launch(Dispatchers.Main) {
                        if (!released) {
                            onError(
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
            imageProxy.close()
            analyzing.set(false)

            scope.launch(Dispatchers.Main) {
                if (!released) {
                    onError(
                        e.message ?: "Unable to process camera frame."
                    )
                }
            }
        }
    }

    fun requestScan() {
        if (released) return

        val analysis = imageAnalysis ?: return

        cameraExecutor.execute {
            if (released) return@execute

            /*
             * Requesting a scan is implemented by temporarily allowing
             * the next available frame through immediately.
             */
            lastAnalysisTime = 0L
        }

        /*
         * Keep the analyzer active. The next frame will be sent to
         * LiveCameraVision without waiting for the normal interval.
         */
        analysis.clearAnalyzer()

        analysis.setAnalyzer(cameraExecutor) { imageProxy ->
            analyzeFrame(imageProxy)
        }
    }

    fun setAiEyesEnabled(enabled: Boolean) {
        aiEyesEnabled = enabled

        if (!enabled) {
            analyzing.set(false)
            LiveCameraContext.clearObservation()
        } else {
            lastAnalysisTime = 0L
        }
    }

    fun isAiEyesEnabled(): Boolean {
        return aiEyesEnabled
    }

    fun switchCamera() {
        if (released) return

        cameraSelector =
            if (cameraSelector == CameraSelector.DEFAULT_BACK_CAMERA) {
                CameraSelector.DEFAULT_FRONT_CAMERA
            } else {
                CameraSelector.DEFAULT_BACK_CAMERA
            }

        cameraProvider?.let { provider ->
            bindCamera(provider)
        }
    }

    fun setTorch(enabled: Boolean) {
        camera?.cameraControl?.enableTorch(enabled)
    }

    fun toggleTorch() {
        val current =
            camera?.cameraInfo?.torchState?.value

        setTorch(
            current != androidx.camera.core.TorchState.ON
        )
    }

    fun setZoom(zoomRatio: Float) {
        val info = camera?.cameraInfo ?: return

        val minZoom = info.zoomState.value?.minZoomRatio ?: 1f
        val maxZoom = info.zoomState.value?.maxZoomRatio ?: 1f

        val safeZoom =
            zoomRatio.coerceIn(minZoom, maxZoom)

        camera?.cameraControl?.setZoomRatio(safeZoom)
    }

    fun zoomIn() {
        val state = camera?.cameraInfo?.zoomState?.value
            ?: return

        val next =
            (state.zoomRatio + 0.5f)
                .coerceIn(
                    state.minZoomRatio,
                    state.maxZoomRatio
                )

        camera?.cameraControl?.setZoomRatio(next)
    }

    fun zoomOut() {
        val state = camera?.cameraInfo?.zoomState?.value
            ?: return

        val next =
            (state.zoomRatio - 0.5f)
                .coerceIn(
                    state.minZoomRatio,
                    state.maxZoomRatio
                )

        camera?.cameraControl?.setZoomRatio(next)
    }

    fun resetZoom() {
        camera?.cameraControl?.setZoomRatio(1f)
    }

    fun tapToFocus(
        x: Float,
        y: Float
    ) {
        val currentCamera = camera ?: return

        val factory =
            previewView.meteringPointFactory

        val point =
            factory.createPoint(x, y)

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

        currentCamera.cameraControl.startFocusAndMetering(action)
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
        return camera?.cameraInfo?.hasFlashUnit() == true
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
        } catch (_: Exception) {
        }

        camera = null
        preview = null
        imageAnalysis = null

        LiveCameraContext.setCameraActive(false)
        LiveCameraContext.clearObservation()
    }

    fun release() {
        if (released) return

        released = true

        try {
            imageAnalysis?.clearAnalyzer()
            cameraProvider?.unbindAll()
        } catch (_: Exception) {
        }

        camera = null
        preview = null
        imageAnalysis = null
        cameraProvider = null

        LiveCameraContext.setCameraActive(false)
        LiveCameraContext.clearObservation()

        scope.cancel()
        cameraExecutor.shutdownNow()
    }

    @SuppressLint("UnsafeOptInUsageError")
    private fun imageProxyToBitmap(
        image: ImageProxy
    ): Bitmap? {
        return try {
            if (image.format != ImageFormat.YUV_420_888) {
                return null
            }

            val nv21 = yuv420ToNv21(image)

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
                85,
                output
            )

            val bytes = output.toByteArray()

            val bitmap =
                BitmapFactory.decodeByteArray(
                    bytes,
                    0,
                    bytes.size
                ) ?: return null

            rotateBitmap(
                bitmap,
                image.imageInfo.rotationDegrees
            )

        } catch (_: Exception) {
            null
        }
    }

    private fun yuv420ToNv21(
        image: ImageProxy
    ): ByteArray {
        val width = image.width
        val height = image.height

        val ySize = width * height
        val uvSize = width * height / 2

        val nv21 = ByteArray(ySize + uvSize)

        val planes = image.planes

        copyPlane(
            plane = planes[0],
            width = width,
            height = height,
            output = nv21,
            offset = 0,
            pixelStrideOverride = 1
        )

        val uPlane = planes[1]
        val vPlane = planes[2]

        val uBuffer = uPlane.buffer
        val vBuffer = vPlane.buffer

        val uRowStride = uPlane.rowStride
        val vRowStride = vPlane.rowStride

        val uPixelStride = uPlane.pixelStride
        val vPixelStride = vPlane.pixelStride

        var outputOffset = ySize

        val chromaWidth = width / 2
        val chromaHeight = height / 2

        for (row in 0 until chromaHeight) {
            val uRowStart = row * uRowStride
            val vRowStart = row * vRowStride

            for (col in 0 until chromaWidth) {
                val uIndex =
                    uRowStart + col * uPixelStride

                val vIndex =
                    vRowStart + col * vPixelStride

                if (
                    uIndex < uBuffer.limit() &&
                    vIndex < vBuffer.limit() &&
                    outputOffset + 1 < nv21.size
                ) {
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
        offset: Int,
        pixelStrideOverride: Int? = null
    ) {
        val buffer = plane.buffer

        val rowStride = plane.rowStride

        val pixelStride =
            pixelStrideOverride ?: plane.pixelStride

        var outputIndex = offset

        for (row in 0 until height) {
            val rowStart = row * rowStride

            for (col in 0 until width) {
                val index =
                    rowStart + col * pixelStride

                if (
                    index < buffer.limit() &&
                    outputIndex < output.size
                ) {
                    output[outputIndex++] =
                        buffer.get(index)
                }
            }
        }
    }

    private fun rotateBitmap(
        bitmap: Bitmap,
        rotationDegrees: Int
    ): Bitmap {
        if (rotationDegrees == Surface.ROTATION_0) {
            return bitmap
        }

        val matrix = Matrix()

        matrix.postRotate(
            rotationDegrees.toFloat()
        )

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
        } catch (_: Exception) {
            bitmap
        }
    }
}
