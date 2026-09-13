package com.bqsqwad.ai

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Shared visual context for BQ Sqwad AI.
 *
 * Camera vision and permitted screen vision publish their latest
 * observation here so other parts of the app, including voice,
 * can use the most recent visual context.
 */
object LiveCameraContext {

    private val _latestObservation =
        MutableStateFlow<String?>(null)

    val latestObservation: StateFlow<String?> =
        _latestObservation.asStateFlow()

    private val _cameraActive =
        MutableStateFlow(false)

    val cameraActive: StateFlow<Boolean> =
        _cameraActive.asStateFlow()

    private val _screenActive =
        MutableStateFlow(false)

    val screenActive: StateFlow<Boolean> =
        _screenActive.asStateFlow()

    fun updateCameraObservation(text: String?) {
        val cleaned = text
            ?.trim()
            ?.takeIf { it.isNotEmpty() }

        if (cleaned != null) {
            _latestObservation.value = cleaned
        }
    }

    fun setCameraActive(active: Boolean) {
        _cameraActive.value = active

        if (!active && !_screenActive.value) {
            _latestObservation.value = null
        }
    }

    fun setScreenActive(active: Boolean) {
        _screenActive.value = active

        if (!active && !_cameraActive.value) {
            _latestObservation.value = null
        }
    }

    fun clearObservation() {
        _latestObservation.value = null
    }

    fun clear() {
        _latestObservation.value = null
        _cameraActive.value = false
        _screenActive.value = false
    }

    fun visualContext(): String? {
        return _latestObservation.value
    }

    fun hasVisualContext(): Boolean {
        return !_latestObservation.value.isNullOrBlank()
    }
}
