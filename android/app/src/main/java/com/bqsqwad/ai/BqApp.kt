package com.bqsqwad.ai

import android.app.Application
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions

/**
 * BQ Sqwad AI — native Android application entry.
 *
 * Firebase Authentication is the same project the website uses, so an account
 * created on bqsqwadai.com signs in here and vice-versa. When a
 * google-services.json for com.bqsqwad.ai is present Firebase reads it
 * automatically; otherwise it is configured here from the publishable values
 * compiled into BuildConfig. No provider or server secret is ever shipped in
 * the app: every AI call goes to the BQ Sqwad AI backend.
 */
class BqApp : Application() {
    override fun onCreate() {
        super.onCreate()
        if (FirebaseApp.getApps(this).isEmpty()) {
            val options = FirebaseOptions.Builder()
                .setApiKey(BuildConfig.FIREBASE_API_KEY)
                .setApplicationId(BuildConfig.FIREBASE_APP_ID)
                .setProjectId(BuildConfig.FIREBASE_PROJECT_ID)
                .setGcmSenderId(BuildConfig.FIREBASE_SENDER_ID)
                .setStorageBucket(BuildConfig.FIREBASE_STORAGE_BUCKET)
                .build()
            FirebaseApp.initializeApp(this, options)
        }
    }
}
