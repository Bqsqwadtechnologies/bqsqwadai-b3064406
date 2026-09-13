package com.bqsqwad.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableStateOf
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.bqsqwad.ai.ui.AuthScreen
import com.bqsqwad.ai.ui.BusinessScreen
import com.bqsqwad.ai.ui.CameraScreen
import com.bqsqwad.ai.ui.ChatScreen
import com.bqsqwad.ai.ui.CompanionScreen
import com.bqsqwad.ai.ui.FeatureHub
import com.bqsqwad.ai.ui.LearningScreen
import com.bqsqwad.ai.ui.LifeMattersScreen
import com.bqsqwad.ai.ui.SettingsScreen
import com.bqsqwad.ai.ui.StudioScreen
import com.bqsqwad.ai.ui.TruthGuardScreen
import com.bqsqwad.ai.ui.VoiceScreen
import com.google.firebase.auth.FirebaseAuth

object Routes {
    const val CHAT = "chat"
    const val VOICE = "voice"
    const val CAMERA = "camera"
    const val SETTINGS = "settings"
    const val BUSINESS = "business"
    const val LEARNING = "learning"
    const val COMPANION = "companion"
    const val LIFEMATTERS = "lifematters"
    const val TRUTHGUARD = "truthguard"
    const val STUDIO = "studio"
}

class MainActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        setContent {
            val auth = remember { FirebaseAuth.getInstance() }
            val navController = rememberNavController()
            val chatModel = remember { ChatViewModel() }

            val signedIn by androidx.compose.runtime.produceState(
                initialValue = auth.currentUser != null
            ) {
                val listener = FirebaseAuth.AuthStateListener {
                    value = it.currentUser != null
                }
                auth.addAuthStateListener(listener)
                awaitDispose {
                    auth.removeAuthStateListener(listener)
                }
            }

            if (!signedIn) {
                AuthScreen()
            } else {
                BqNavigation(
                    navController = navController,
                    model = chatModel
                )
            }
        }
    }
}

@androidx.compose.runtime.Composable
private fun BqNavigation(
    navController: NavHostController,
    model: ChatViewModel
) {
    NavHost(
        navController = navController,
        startDestination = Routes.CHAT
    ) {
        composable(Routes.CHAT) {
            ChatScreen(
                model = model,
                onOpenHistory = {},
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
                        AiMode.LIVE_VOICE -> navController.navigate(Routes.VOICE)
                        AiMode.LIVE_CAMERA -> navController.navigate(Routes.CAMERA)
                        AiMode.BUSINESS -> navController.navigate(Routes.BUSINESS)
                        AiMode.LEARNING -> navController.navigate(Routes.LEARNING)
                        AiMode.COMPANION -> navController.navigate(Routes.COMPANION)
                        AiMode.LIFEMATTERS -> navController.navigate(Routes.LIFEMATTERS)
                        AiMode.TRUTHGUARD -> navController.navigate(Routes.TRUTHGUARD)
                        AiMode.STUDIO -> navController.navigate(Routes.STUDIO)
                        else -> model.setMode(feature.mode)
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
                onSignedOut = {
                    navController.popBackStack()
                }
            )
        }

        composable(Routes.BUSINESS) {
            BusinessScreen(
                onBack = { navController.popBackStack() }
            )
        }

        composable(Routes.LEARNING) {
            LearningScreen(
                onBack = { navController.popBackStack() }
            )
        }

        composable(Routes.COMPANION) {
            CompanionScreen(
                onBack = { navController.popBackStack() }
            )
        }

        composable(Routes.LIFEMATTERS) {
            LifeMattersScreen(
                onBack = { navController.popBackStack() }
            )
        }

        composable(Routes.TRUTHGUARD) {
            TruthGuardScreen(
                onBack = { navController.popBackStack() }
            )
        }

        composable(Routes.STUDIO) {
            StudioScreen(
                onBack = { navController.popBackStack() }
            )
        }
    }
}
