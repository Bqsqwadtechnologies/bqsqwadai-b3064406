package com.bqsqwad.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.bqsqwad.ai.ui.AuthScreen
import com.bqsqwad.ai.ui.BqTheme
import com.bqsqwad.ai.ui.CameraScreen
import com.bqsqwad.ai.ui.ChatScreen
import com.bqsqwad.ai.ui.HistoryScreen
import com.bqsqwad.ai.ui.HomeScreen
import com.bqsqwad.ai.ui.SettingsScreen
import com.bqsqwad.ai.ui.VoiceScreen
import com.google.firebase.auth.FirebaseAuth

/**
 * The one and only screen container of the BQ Sqwad AI app.
 *
 * Everything the user sees is drawn natively by this activity with Jetpack
 * Compose: there is no WebView, no Chrome Custom Tab and no browser. Navigation
 * uses the real Android back stack (Navigation Compose), so the hardware Back
 * button walks back through the screens the user actually visited and only
 * leaves the app at the root screen.
 */
class MainActivity : ComponentActivity() {

    private object Routes {
        const val HOME = "home"
        const val CHAT = "chat"
        const val HISTORY = "history"
        const val VOICE = "voice"
        const val CAMERA = "camera"
        const val SETTINGS = "settings"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            BqTheme {
                val auth = remember { FirebaseAuth.getInstance() }
                // The real Firebase session decides what is shown — never a local
                // flag. Signing out, deleting the account or a token being revoked
                // takes the user straight back to sign-in.
                var signedIn by remember { mutableStateOf(auth.currentUser != null) }
                DisposableEffect(auth) {
                    val listener = FirebaseAuth.AuthStateListener { signedIn = it.currentUser != null }
                    auth.addAuthStateListener(listener)
                    onDispose { auth.removeAuthStateListener(listener) }
                }
                val model: ChatViewModel = viewModel()

                if (!signedIn) {
                    AuthScreen(onSignedIn = { signedIn = auth.currentUser != null })
                    return@BqTheme
                }

                val nav = rememberNavController()
                // Back always means "the screen I came from". popBackStack() returns
                // false only at the root, where Android's own default (finish the
                // task) is exactly the wanted behaviour.
                val back: () -> Unit = { nav.popBackStack() }

                /** Feature hub selection: live features open their own screen. */
                val selectFeature: (AiFeature) -> Unit = { feature ->
                    when (feature.mode) {
                        AiMode.LIVE_VOICE -> nav.navigate(Routes.VOICE)
                        AiMode.LIVE_CAMERA -> nav.navigate(Routes.CAMERA)
                        else -> {
                            model.setMode(feature.mode)
                            nav.navigate(Routes.CHAT)
                        }
                    }
                }

                NavHost(navController = nav, startDestination = Routes.HOME) {
                    composable(Routes.HOME) {
                        HomeScreen(
                            activeMode = model.mode.value,
                            onOpenChat = { nav.navigate(Routes.CHAT) },
                            onNewChat = {
                                model.startNewChat()
                                nav.navigate(Routes.CHAT)
                            },
                            onOpenHistory = { nav.navigate(Routes.HISTORY) },
                            onOpenVoice = { nav.navigate(Routes.VOICE) },
                            onOpenCamera = { nav.navigate(Routes.CAMERA) },
                            onOpenSettings = { nav.navigate(Routes.SETTINGS) },
                            onSelectFeature = selectFeature,
                        )
                    }

                    composable(Routes.CHAT) {
                        ChatScreen(
                            model = model,
                            onOpenHistory = { nav.navigate(Routes.HISTORY) },
                            onOpenVoice = { nav.navigate(Routes.VOICE) },
                            onOpenCamera = { nav.navigate(Routes.CAMERA) },
                            onOpenSettings = { nav.navigate(Routes.SETTINGS) },
                        )
                    }

                    composable(Routes.HISTORY) {
                        HistoryScreen(
                            onBack = back,
                            onOpen = { id ->
                                model.open(id)
                                nav.navigate(Routes.CHAT)
                            },
                            onNewChat = {
                                model.startNewChat()
                                nav.navigate(Routes.CHAT)
                            },
                        )
                    }

                    composable(Routes.VOICE) {
                        VoiceScreen(model = model, onBack = back)
                    }

                    composable(Routes.CAMERA) {
                        CameraScreen(
                            onBack = back,
                            onCaptured = { dataUrl, question ->
                                model.send(question, dataUrl)
                                // Replace the camera with the conversation that now
                                // holds the photo, so Back does not reopen the camera.
                                nav.popBackStack()
                                nav.navigate(Routes.CHAT)
                            },
                        )
                    }

                    composable(Routes.SETTINGS) {
                        SettingsScreen(
                            onBack = back,
                            onSignedOut = {
                                auth.signOut()
                                model.startNewChat()
                                signedIn = false
                            },
                        )
                    }
                }
            }
        }
    }
}
