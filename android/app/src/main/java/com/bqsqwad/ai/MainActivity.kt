package com.bqsqwad.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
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
import kotlinx.coroutines.launch

/**
 * The one and only screen container of the BQ Sqwad AI app.
 *
 * Everything the user sees is drawn natively by this activity with Jetpack
 * Compose: there is no WebView, no Chrome Custom Tab and no browser. Navigation
 * uses the real Android back stack (Navigation Compose), so the hardware Back
 * button walks back through the screens the user actually visited and only
 * leaves the app at the root screen.
 *
 * Signed-in state comes from Firebase's own auth listener rather than a local
 * flag, so a completed sign-in always lands on the real app and a session that
 * Firebase restores on launch is honoured immediately.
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
                val context = LocalContext.current
                val scope = rememberCoroutineScope()
                val auth = remember { FirebaseAuth.getInstance() }
                var signedIn by remember { mutableStateOf(auth.currentUser != null) }
                val model: ChatViewModel = viewModel()

                // Single source of truth: whatever Firebase says right now.
                DisposableEffect(auth) {
                    val listener = FirebaseAuth.AuthStateListener { signedIn = it.currentUser != null }
                    auth.addAuthStateListener(listener)
                    onDispose { auth.removeAuthStateListener(listener) }
                }

                if (!signedIn) {
                    AuthScreen(onSignedIn = { signedIn = true })
                    return@BqTheme
                }

                val nav = rememberNavController()
                // Back always means "the screen I came from". popBackStack() returns
                // false only at the root, where Android's own default (finish the
                // task) is exactly the wanted behaviour.
                val back: () -> Unit = { nav.popBackStack() }

                NavHost(navController = nav, startDestination = Routes.HOME) {
                    composable(Routes.HOME) {
                        HomeScreen(
                            onOpenChat = { nav.navigate(Routes.CHAT) },
                            onNewChat = {
                                model.startNewChat()
                                nav.navigate(Routes.CHAT)
                            },
                            onOpenHistory = { nav.navigate(Routes.HISTORY) },
                            onOpenVoice = { nav.navigate(Routes.VOICE) },
                            onOpenCamera = { nav.navigate(Routes.CAMERA) },
                            onOpenSettings = { nav.navigate(Routes.SETTINGS) },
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
                                scope.launch {
                                    Auth.signOut(context)
                                    model.startNewChat()
                                    // The auth listener flips `signedIn` itself.
                                }
                            },
                        )
                    }
                }
            }
        }
    }
}
