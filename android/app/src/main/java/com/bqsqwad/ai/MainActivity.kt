package com.bqsqwad.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.bqsqwad.ai.ui.AuthScreen
import com.bqsqwad.ai.ui.CameraScreen
import com.bqsqwad.ai.ui.ChatScreen
import com.bqsqwad.ai.ui.HistoryScreen
import com.bqsqwad.ai.ui.HomeScreen
import com.bqsqwad.ai.ui.SettingsScreen
import com.bqsqwad.ai.ui.VoiceScreen
import com.google.firebase.auth.FirebaseAuth

private object Routes {
    const val HOME = "home"
    const val CHAT = "chat"
    const val HISTORY = "history"
    const val VOICE = "voice"
    const val CAMERA = "camera"
    const val SETTINGS = "settings"
}

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            val navController = rememberNavController()
            val chatModel = remember { ChatViewModel() }

            var signedIn by remember {
                mutableStateOf(
                    FirebaseAuth.getInstance().currentUser != null
                )
            }

            LaunchedEffect(Unit) {
                FirebaseAuth.getInstance()
                    .addAuthStateListener { auth ->
                        signedIn = auth.currentUser != null
                    }
            }

            if (!signedIn) {
                AuthScreen(
                    onSignedIn = {
                        signedIn = true
                        navController.navigate(Routes.HOME) {
                            popUpTo(0)
                            launchSingleTop = true
                        }
                    }
                )
            } else {
                AppNavigation(
                    navController = navController,
                    chatModel = chatModel,
                    onSignedOut = {
                        FirebaseAuth.getInstance().signOut()
                        chatModel.startNewChat()
                        signedIn = false
                    }
                )
            }
        }
    }
}

@Composable
private fun AppNavigation(
    navController: NavHostController,
    chatModel: ChatViewModel,
    onSignedOut: () -> Unit
) {
    NavHost(
        navController = navController,
        startDestination = Routes.HOME
    ) {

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
                onOpen = { id ->
                    chatModel.open(id)
                    navController.navigate(Routes.CHAT)
                },
                onNewChat = {
                    chatModel.startNewChat()
                    navController.navigate(Routes.CHAT)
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
                onSignedOut = onSignedOut
            )
        }
    }
}
