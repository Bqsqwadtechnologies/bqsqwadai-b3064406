package com.bqsqwad.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.bqsqwad.ai.ui.AuthScreen
import com.bqsqwad.ai.ui.BusinessScreen
import com.bqsqwad.ai.ui.CameraScreen
import com.bqsqwad.ai.ui.ChatScreen
import com.bqsqwad.ai.ui.CompanionScreen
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
            MaterialTheme {
                BqSqwadApp()
            }
        }
    }
}

@Composable
private fun BqSqwadApp() {

    val navController =
        rememberNavController()

    val auth =
        remember {
            FirebaseAuth.getInstance()
        }

    val chatModel =
        remember {
            ChatViewModel()
        }

    val user =
        auth.currentUser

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

        /*
         * AUTH
         */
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

                        launchSingleTop = true
                    }
                },

                onSignedOut = {

                    navController.navigate(
                        Routes.AUTH
                    ) {
                        popUpTo(0)
                        launchSingleTop = true
                    }
                }
            )
        }

        /*
         * HOME
         */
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

                        AiMode.BUSINESS -> {

                            navController.navigate(
                                Routes.BUSINESS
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

        /*
         * MAIN CHAT
         */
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

                        AiMode.BUSINESS -> {

                            navController.navigate(
                                Routes.BUSINESS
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

        /*
         * HISTORY
         */
        composable(Routes.HISTORY) {

            HistoryScreen(

                onBack = {
                    navController.popBackStack()
                },

                onOpen = { chatId ->

                    chatModel.open(
                        chatId
                    )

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

        /*
         * LIVE VOICE
         */
        composable(Routes.VOICE) {

            VoiceScreen(
                onBack = {
                    navController.popBackStack()
                }
            )
        }

        /*
         * LIVE CAMERA
         */
        composable(Routes.CAMERA) {

            CameraScreen(
                onBack = {
                    navController.popBackStack()
                }
            )
        }

        /*
         * SETTINGS
         */
        composable(Routes.SETTINGS) {

            SettingsScreen(
                onBack = {
                    navController.popBackStack()
                }
            )
        }

        /*
         * AI COMPANION
         */
        composable(Routes.COMPANION) {

            CompanionScreen(

                onBack = {
                    navController.popBackStack()
                },

                onOpenChat = { _ ->

                    chatModel.setMode(
                        AiMode.COMPANION
                    )

                    navController.navigate(
                        Routes.CHAT
                    ) {
                        launchSingleTop = true
                    }
                }
            )
        }

        /*
         * AI BUSINESS
         *
         * The screen itself will be fixed separately.
         * Backend connection comes after the Android
         * compile errors are cleared.
         */
        composable(Routes.BUSINESS) {

            BusinessScreen(

                onBack = {
                    navController.popBackStack()
                },

                onConnectChannel = {
                    // Business backend wiring comes next.
                },

                onOpenKnowledge = {
                    // Business backend wiring comes next.
                },

                onOpenInbox = {
                    // Business backend wiring comes next.
                },

                onOpenCustomers = {
                    // Business backend wiring comes next.
                },

                onOpenAnalytics = {
                    // Business backend wiring comes next.
                },

                onOpenSettings = {
                    navController.navigate(
                        Routes.SETTINGS
                    )
                }
            )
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
    const val BUSINESS = "business"
}
