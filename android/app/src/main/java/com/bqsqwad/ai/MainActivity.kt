package com.bqsqwad.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.NavHostController
import com.bqsqwad.ai.ui.AuthScreen
import com.bqsqwad.ai.ui.CameraScreen
import com.bqsqwad.ai.ui.ChatScreen
import com.bqsqwad.ai.ui.FeatureHubSheet
import com.bqsqwad.ai.ui.HistoryScreen
import com.bqsqwad.ai.ui.HomeScreen
import com.bqsqwad.ai.ui.SettingsScreen
import com.bqsqwad.ai.ui.VoiceScreen
import com.bqsqwad.ai.ui.theme.BqSqwadAiTheme
import com.google.firebase.auth.FirebaseAuth

private object Routes {
    const val HOME = "home"
    const val CHAT = "chat"
    const val HISTORY = "history"
    const val VOICE = "voice"
    const val CAMERA = "camera"
    const val SETTINGS = "settings"
    const val AUTH = "auth"
}

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            BqSqwadAiTheme {

                val navController = rememberNavController()

                val chatModel = remember {
                    ChatViewModel()
                }

                val firebaseUser =
                    FirebaseAuth.getInstance().currentUser

                /*
                 * IMPORTANT:
                 *
                 * A signed-in user now enters the actual
                 * BQ Sqwad AI experience directly.
                 *
                 * The old Home/landing screen remains available
                 * through navigation, but it is no longer forced
                 * in front of the AI experience at launch.
                 */
                val startDestination =
                    if (firebaseUser != null) {
                        Routes.CHAT
                    } else {
                        Routes.AUTH
                    }

                AppNavigation(
                    navController = navController,
                    chatModel = chatModel,
                    startDestination = startDestination
                )
            }
        }
    }
}

@androidx.compose.runtime.Composable
private fun AppNavigation(
    navController: NavHostController,
    chatModel: ChatViewModel,
    startDestination: String
) {

    NavHost(
        navController = navController,
        startDestination = startDestination
    ) {

        composable(Routes.AUTH) {

            AuthScreen(
                onAuthenticated = {
                    navController.navigate(Routes.CHAT) {
                        popUpTo(Routes.AUTH) {
                            inclusive = true
                        }
                        launchSingleTop = true
                    }
                }
            )
        }

        composable(Routes.HOME) {

            HomeScreen(
                onOpenChat = {
                    navController.navigate(Routes.CHAT)
                },

                onOpenHistory = {
                    navController.navigate(Routes.HISTORY)
                },

                onOpenVoice = {
                    navController.navigate(Routes.VOICE)
                },

                onOpenCamera = {
                    navController.navigate(Routes.CAMERA)
                },

                onOpenSettings = {
                    navController.navigate(Routes.SETTINGS)
                },

                onSelectFeature = { feature ->

                    when (feature.mode) {

                        AiMode.LIVE_VOICE -> {
                            navController.navigate(Routes.VOICE)
                        }

                        AiMode.LIVE_CAMERA -> {
                            navController.navigate(Routes.CAMERA)
                        }

                        else -> {
                            chatModel.setMode(feature.mode)

                            navController.navigate(Routes.CHAT)
                        }
                    }
                }
            )
        }

        composable(Routes.CHAT) {

            ChatScreen(
                model = chatModel,

                onBack = {
                    navController.navigate(Routes.HOME)
                },

                onOpenHistory = {
                    navController.navigate(Routes.HISTORY)
                },

                onOpenVoice = {
                    navController.navigate(Routes.VOICE)
                },

                onOpenCamera = {
                    navController.navigate(Routes.CAMERA)
                },

                onOpenSettings = {
                    navController.navigate(Routes.SETTINGS)
                },

                onSelectFeature = { feature ->

                    when (feature.mode) {

                        AiMode.LIVE_VOICE -> {
                            navController.navigate(Routes.VOICE)
                        }

                        AiMode.LIVE_CAMERA -> {
                            navController.navigate(Routes.CAMERA)
                        }

                        else -> {
                            chatModel.setMode(feature.mode)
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

                    navController.navigate(Routes.CHAT) {
                        launchSingleTop = true
                    }
                },

                onNewChat = {

                    chatModel.startNewChat()

                    navController.navigate(Routes.CHAT) {
                        launchSingleTop = true
                    }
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
                }
            )
        }
    }
}
