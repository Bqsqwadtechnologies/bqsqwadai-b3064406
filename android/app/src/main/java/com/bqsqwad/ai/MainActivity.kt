package com.bqsqwad.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.viewmodel.compose.viewModel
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
 * Everything the user sees is drawn natively by this activity: there is no
 * WebView, no Chrome Custom Tab and no browser. Tapping the launcher icon opens
 * BQ Sqwad AI directly. All AI work happens on the BQ Sqwad AI backend, reached
 * over HTTPS with the signed-in user's token.
 */
class MainActivity : ComponentActivity() {

    private enum class Screen { HOME, CHAT, HISTORY, VOICE, CAMERA, SETTINGS }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            BqTheme {
                val auth = remember { FirebaseAuth.getInstance() }
                var signedIn by remember { mutableStateOf(auth.currentUser != null) }
                var screen by remember { mutableStateOf(Screen.HOME) }
                val model: ChatViewModel = viewModel()

                if (!signedIn) {
                    AuthScreen(onSignedIn = { signedIn = true })
                    return@BqTheme
                }

                when (screen) {
                    Screen.HOME -> HomeScreen(
                        onOpenChat = { screen = Screen.CHAT },
                        onNewChat = {
                            model.startNewChat()
                            screen = Screen.CHAT
                        },
                        onOpenHistory = { screen = Screen.HISTORY },
                        onOpenVoice = { screen = Screen.VOICE },
                        onOpenCamera = { screen = Screen.CAMERA },
                        onOpenSettings = { screen = Screen.SETTINGS },
                    )

                    Screen.CHAT -> ChatScreen(
                        model = model,
                        onOpenHistory = { screen = Screen.HISTORY },
                        onOpenVoice = { screen = Screen.VOICE },
                        onOpenCamera = { screen = Screen.CAMERA },
                        onOpenSettings = { screen = Screen.SETTINGS },
                    )

                    Screen.HISTORY -> HistoryScreen(
                        onBack = { screen = Screen.CHAT },
                        onOpen = { id ->
                            model.open(id)
                            screen = Screen.CHAT
                        },
                        onNewChat = {
                            model.startNewChat()
                            screen = Screen.CHAT
                        },
                    )

                    Screen.VOICE -> VoiceScreen(
                        model = model,
                        onBack = { screen = Screen.CHAT },
                    )

                    Screen.CAMERA -> CameraScreen(
                        onBack = { screen = Screen.CHAT },
                        onCaptured = { dataUrl, question ->
                            model.send(question, dataUrl)
                            screen = Screen.CHAT
                        },
                    )

                    Screen.SETTINGS -> SettingsScreen(
                        onBack = { screen = Screen.CHAT },
                        onSignedOut = {
                            auth.signOut()
                            model.startNewChat()
                            signedIn = false
                            screen = Screen.HOME
                        },
                    )
                }
            }
        }
    }
}
