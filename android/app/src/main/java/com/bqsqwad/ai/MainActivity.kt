package com.bqsqwad.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.NavType
import androidx.navigation.navArgument
import androidx.compose.runtime.collectAsState
import com.bqsqwad.ai.ui.AuthScreen
import com.bqsqwad.ai.ui.CameraScreen
import com.bqsqwad.ai.ui.ChatScreen
import com.bqsqwad.ai.ui.CompanionScreen
import com.bqsqwad.ai.ui.CreditsScreen
import com.bqsqwad.ai.ui.HistoryScreen
import com.bqsqwad.ai.ui.HomeScreen
import com.bqsqwad.ai.ui.SettingsScreen
import com.bqsqwad.ai.ui.VoiceScreen
import com.google.firebase.auth.FirebaseAuth

class MainActivity : ComponentActivity() {

    override fun onCreate(
        savedInstanceState: Bundle?
    ) {
        super.onCreate(savedInstanceState)

        setContent {
            BqSqwadAiTheme {

                val navController =
                    rememberNavController()

                val auth =
                    remember {
                        FirebaseAuth.getInstance()
                    }

                val user =
                    auth.currentUser

                val chatModel =
                    remember {
                        ChatViewModel()
                    }

                val startDestination =
                    if (user != null) {
                        Routes.CHAT
                    } else {
                        Routes.AUTH
                    }

                NavHost(
                    navController = navController,
                    startDestination = startDestination
                ) {

                    composable(Routes.AUTH) {

                        AuthScreen(
                            onSignedIn = {
                                navController.navigate(
                                    Routes.CHAT
                                ) {
                                    popUpTo(
                                        Routes.AUTH
                                    ) {
                                        inclusive = true
                                    }
                                }
                            }
                        )
                    }

                    composable(Routes.HOME) {

                        HomeScreen(
                            onOpenChat = {
                                navController.navigate(
                                    Routes.CHAT
                                )
                            },
                            onOpenHistory = {
                                navController.navigate(
                                    Routes.HISTORY
                                )
                            },
                            onOpenVoice = {
                                navController.navigate(
                                    Routes.VOICE
                                )
                            },
                            onOpenCamera = {
                                navController.navigate(
                                    Routes.CAMERA
                                )
                            },
                            onOpenSettings = {
                                navController.navigate(
                                    Routes.SETTINGS
                                )
                            },
                            onSelectFeature = { feature ->

                                when (feature.mode) {

                                    AiMode.LIVE_VOICE -> {
                                        navController.navigate(
                                            Routes.VOICE
                                        )
                                    }

                                    AiMode.LIVE_CAMERA -> {
                                        navController.navigate(
                                            Routes.CAMERA
                                        )
                                    }

                                    AiMode.COMPANION -> {
                                        navController.navigate(
                                            Routes.COMPANION
                                        )
                                    }

                                    else -> {
                                        chatModel.setMode(
                                            feature.mode
                                        )

                                        navController.navigate(
                                            Routes.CHAT
                                        )
                                    }
                                }
                            }
                        )
                    }

                    composable(Routes.CHAT) {

                        ChatScreen(
                            model = chatModel,
                            onOpenHistory = {
                                navController.navigate(
                                    Routes.HISTORY
                                )
                            },
                            onOpenVoice = {
                                navController.navigate(
                                    Routes.VOICE
                                )
                            },
                            onOpenCamera = {
                                navController.navigate(
                                    Routes.CAMERA
                                )
                            },
                            onOpenSettings = {
                                navController.navigate(
                                    Routes.SETTINGS
                                )
                            },
                            onSelectFeature = { feature ->

                                when (feature.mode) {

                                    AiMode.LIVE_VOICE -> {
                                        navController.navigate(
                                            Routes.VOICE
                                        )
                                    }

                                    AiMode.LIVE_CAMERA -> {
                                        navController.navigate(
                                            Routes.CAMERA
                                        )
                                    }

                                    AiMode.COMPANION -> {
                                        navController.navigate(
                                            Routes.COMPANION
                                        )
                                    }

                                    else -> {
                                        chatModel.setMode(
                                            feature.mode
                                        )
                                    }
                                }
                            }
                        )
                    }

                    composable(Routes.HISTORY) {

                        HistoryScreen(
                            onBack = {
                                navController.popBackStack()
                            },
                            onOpen = { chatId ->

                                chatModel.openChat(chatId)

                                navController.navigate(
                                    Routes.CHAT
                                )
                            },
                            onNewChat = {

                                chatModel.startNewChat()

                                navController.navigate(
                                    Routes.CHAT
                                )
                            }
                        )
                    }

                    composable(Routes.VOICE) {

                        VoiceScreen(
                            onBack = {
                                navController.popBackStack()
                            }
                        )
                    }

                    composable(Routes.CAMERA) {

                        CameraScreen(
                            onBack = {
                                navController.popBackStack()
                            }
                        )
                    }

                    composable(Routes.SETTINGS) {

                        SettingsScreen(
                            onBack = {
                                navController.popBackStack()
                            },
                            onSignedOut = {
                                navController.navigate(
                                    Routes.AUTH
                                ) {
                                    popUpTo(0) {
                                        inclusive = true
                                    }
                                }
                            },
                            onOpenCredits = {
                                navController.navigate(
                                    Routes.CREDITS
                                )
                            }
                        )
                    }

                    composable(Routes.CREDITS) {

                        CreditsScreen(
                            onBack = {
                                navController.popBackStack()
                            }
                        )
                    }

                    composable(Routes.COMPANION) {

                        CompanionScreen(
                            onBack = {
                                navController.popBackStack()
                            },
                            onOpenChat = { companion ->

                                chatModel.setMode(
                                    AiMode.COMPANION
                                )

                                navController.navigate(
                                    Routes.CHAT
                                )
                            }
                        )
                    }
                }
            }
        }
    }
}

private object Routes {

    const val AUTH = "auth"
    const val HOME = "home"
    const val CHAT = "chat"
    const val HISTORY = "history"
    const val VOICE = "voice"
    const val CAMERA = "camera"
    const val SETTINGS = "settings"
    const val COMPANION = "companion"
    const val CREDITS = "credits"
}
