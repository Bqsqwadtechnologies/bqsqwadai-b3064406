package com.bqsqwad.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.navigation.NavHostController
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

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            BqSqwadApp()
        }
    }
}

@Composable
private fun BqSqwadApp() {

    val navController = rememberNavController()

    val auth = remember {
        FirebaseAuth.getInstance()
    }

    val chatModel = remember {
        ChatViewModel()
    }

    val startDestination =
        if (auth.currentUser != null) {
            Routes.CHAT
        } else {
            Routes.AUTH
        }

    MaterialTheme {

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
                        navController.navigate(
                            Routes.CHAT
                        ) {
                            launchSingleTop = true
                        }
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

                        openFeature(
                            feature = feature,
                            navController = navController,
                            chatModel = chatModel
                        )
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

                        openFeature(
                            feature = feature,
                            navController = navController,
                            chatModel = chatModel
                        )
                    }
                )
            }

            composable(Routes.HISTORY) {

                HistoryScreen(

                    onBack = {
                        navController.popBackStack()
                    },

                    onOpen = { chatId ->

                        chatModel.open(chatId)

                        navController.navigate(
                            Routes.CHAT
                        ) {
                            launchSingleTop = true
                        }
                    },

                    onNewChat = {

                        chatModel.startNewChat()

                        navController.navigate(
                            Routes.CHAT
                        ) {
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
                    },

                    onOpenBilling = {
                        navController.navigate(
                            Routes.BILLING
                        )
                    },

                    onSignedOut = {

                        auth.signOut()

                        navController.navigate(
                            Routes.AUTH
                        ) {
                            popUpTo(0) {
                                inclusive = true
                            }

                            launchSingleTop = true
                        }
                    }
                )
            }

            composable(Routes.BILLING) {

                PaymentScreen(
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

                    onOpenChat = {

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

            composable(Routes.BUSINESS) {

                BusinessScreen(
                    onBack = {
                        navController.popBackStack()
                    }
                )
            }
        }
    }
}

private fun openFeature(
    feature: AiFeature,
    navController: NavHostController,
    chatModel: ChatViewModel
) {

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
            ) {
                launchSingleTop = true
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
    const val BILLING = "billing"
    const val COMPANION = "companion"
    const val BUSINESS = "business"
}
