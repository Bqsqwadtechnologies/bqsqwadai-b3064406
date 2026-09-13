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
import com.bqsqwad.ai.ui.BusinessScreen
import com.bqsqwad.ai.ui.CameraScreen
import com.bqsqwad.ai.ui.ChatScreen
import com.bqsqwad.ai.ui.CompanionScreen
import com.bqsqwad.ai.ui.FeatureHubSheet
import com.bqsqwad.ai.ui.FrontierScreen
import com.bqsqwad.ai.ui.HistoryScreen
import com.bqsqwad.ai.ui.HomeScreen
import com.bqsqwad.ai.ui.LearningScreen
import com.bqsqwad.ai.ui.LifeMattersScreen
import com.bqsqwad.ai.ui.SettingsScreen
import com.bqsqwad.ai.ui.StudioScreen
import com.bqsqwad.ai.ui.TruthGuardScreen
import com.bqsqwad.ai.ui.VoiceScreen
import com.google.firebase.auth.FirebaseAuth

class MainActivity : ComponentActivity() {

    private object Routes {
        const val CHAT = "chat"
        const val HISTORY = "history"
        const val VOICE = "voice"
        const val CAMERA = "camera"
        const val SETTINGS = "settings"
        const val BUSINESS = "business"
        const val LEARNING = "learning"
        const val COMPANION = "companion"
        const val LIFEMATTERS = "lifematters"
        const val TRUTHGUARD = "truthguard"
        const val FRONTIER = "frontier"
        const val STUDIO = "studio"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            BqTheme {
                val auth = remember { FirebaseAuth.getInstance() }

                var signedIn by remember {
                    mutableStateOf(auth.currentUser != null)
                }

                DisposableEffect(auth) {
                    val listener = FirebaseAuth.AuthStateListener {
                        signedIn = it.currentUser != null
                    }

                    auth.addAuthStateListener(listener)

                    onDispose {
                        auth.removeAuthStateListener(listener)
                    }
                }

                val model: ChatViewModel = viewModel()

                if (!signedIn) {
                    AuthScreen(
                        onSignedIn = {
                            signedIn = auth.currentUser != null
                        },
                    )
                    return@BqTheme
                }

                val nav = rememberNavController()

                val back: () -> Unit = {
                    nav.popBackStack()
                }

                val openFeature: (AiFeature) -> Unit = { feature ->
                    when (feature.mode) {

                        AiMode.GENERAL -> {
                            model.setMode(AiMode.GENERAL)
                            nav.navigate(Routes.CHAT)
                        }

                        AiMode.LIVE_VOICE -> {
                            nav.navigate(Routes.VOICE)
                        }

                        AiMode.LIVE_CAMERA -> {
                            nav.navigate(Routes.CAMERA)
                        }

                        AiMode.BUSINESS -> {
                            model.setMode(AiMode.BUSINESS)
                            nav.navigate(Routes.BUSINESS)
                        }

                        AiMode.LEARNING -> {
                            model.setMode(AiMode.LEARNING)
                            nav.navigate(Routes.LEARNING)
                        }

                        AiMode.COMPANION -> {
                            model.setMode(AiMode.COMPANION)
                            nav.navigate(Routes.COMPANION)
                        }

                        AiMode.LIFEMATTERS -> {
                            model.setMode(AiMode.LIFEMATTERS)
                            nav.navigate(Routes.LIFEMATTERS)
                        }

                        AiMode.TRUTHGUARD -> {
                            model.setMode(AiMode.TRUTHGUARD)
                            nav.navigate(Routes.TRUTHGUARD)
                        }

                        AiMode.FRONTIER -> {
                            model.setMode(AiMode.FRONTIER)
                            nav.navigate(Routes.FRONTIER)
                        }

                        AiMode.STUDIO -> {
                            model.setMode(AiMode.STUDIO)
                            nav.navigate(Routes.STUDIO)
                        }
                    }
                }

                NavHost(
                    navController = nav,
                    startDestination = Routes.CHAT,
                ) {

                    composable(Routes.CHAT) {
                        ChatScreen(
                            model = model,
                            onOpenHistory = {
                                nav.navigate(Routes.HISTORY)
                            },
                            onOpenVoice = {
                                nav.navigate(Routes.VOICE)
                            },
                            onOpenCamera = {
                                nav.navigate(Routes.CAMERA)
                            },
                            onOpenSettings = {
                                nav.navigate(Routes.SETTINGS)
                            },
                            onSelectFeature = openFeature,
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
                        VoiceScreen(
                            model = model,
                            onBack = back,
                        )
                    }

                    composable(Routes.CAMERA) {
                        CameraScreen(
                            onBack = back,
                            onCaptured = { dataUrl, question ->
                                model.send(question, dataUrl)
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

                    composable(Routes.BUSINESS) {
                        BusinessScreen(onBack = back)
                    }

                    composable(Routes.LEARNING) {
                        LearningScreen(onBack = back)
                    }

                    composable(Routes.COMPANION) {
                        CompanionScreen(onBack = back)
                    }

                    composable(Routes.LIFEMATTERS) {
                        LifeMattersScreen(onBack = back)
                    }

                    composable(Routes.TRUTHGUARD) {
                        TruthGuardScreen(onBack = back)
                    }

                    composable(Routes.FRONTIER) {
                        FrontierScreen(onBack = back)
                    }

                    composable(Routes.STUDIO) {
                        StudioScreen(onBack = back)
                    }
                }
            }
        }
    }
}
