package com.bqsqwad.ai

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.bqsqwad.ai.ui.AuthScreen
import com.bqsqwad.ai.ui.BqTheme
import com.bqsqwad.ai.ui.BusinessScreen
import com.bqsqwad.ai.ui.CameraScreen
import com.bqsqwad.ai.ui.ChatScreen
import com.bqsqwad.ai.ui.CompanionScreen
import com.bqsqwad.ai.ui.FrontierScreen
import com.bqsqwad.ai.ui.HistoryScreen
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
                val auth = remember {
                    FirebaseAuth.getInstance()
                }

                var signedIn by remember {
                    mutableStateOf(auth.currentUser != null)
                }

                DisposableEffect(auth) {
                    val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
                        signedIn = firebaseAuth.currentUser != null
                    }

                    auth.addAuthStateListener(listener)

                    onDispose {
                        auth.removeAuthStateListener(listener)
                    }
                }

                val model: ChatViewModel = viewModel()

                /*
                 * Signed-out users always see authentication.
                 *
                 * The Firebase AuthStateListener remains the source of truth,
                 * so a session restored by Firebase is handled automatically.
                 */
                if (!signedIn) {
                    AuthScreen(
                        onSignedIn = {
                            signedIn = auth.currentUser != null
                        }
                    )
                    return@BqTheme
                }

                val navController = rememberNavController()

                val goToChat: () -> Unit = {
                    navController.navigateToChat()
                }

                val goBack: () -> Unit = {
                    if (!navController.popBackStack()) {
                        navController.navigateToChat()
                    }
                }

                /*
                 * Feature Hub → native destination.
                 *
                 * Every feature keeps its correct AiMode so that Chat/Backend
                 * receives the same mode identifiers used by the website.
                 */
                val openFeature: (AiFeature) -> Unit = { feature ->

                    when (feature.mode) {

                        AiMode.GENERAL -> {
                            model.setMode(AiMode.GENERAL)
                            goToChat()
                        }

                        AiMode.LIVE_VOICE -> {
                            model.setMode(AiMode.LIVE_VOICE)
                            navController.navigateSingle(Routes.VOICE)
                        }

                        AiMode.LIVE_CAMERA -> {
                            model.setMode(AiMode.LIVE_CAMERA)
                            navController.navigateSingle(Routes.CAMERA)
                        }

                        AiMode.BUSINESS -> {
                            model.setMode(AiMode.BUSINESS)
                            navController.navigateSingle(Routes.BUSINESS)
                        }

                        AiMode.LEARNING -> {
                            model.setMode(AiMode.LEARNING)
                            navController.navigateSingle(Routes.LEARNING)
                        }

                        AiMode.COMPANION -> {
                            model.setMode(AiMode.COMPANION)
                            navController.navigateSingle(Routes.COMPANION)
                        }

                        AiMode.LIFEMATTERS -> {
                            model.setMode(AiMode.LIFEMATTERS)
                            navController.navigateSingle(Routes.LIFEMATTERS)
                        }

                        AiMode.TRUTHGUARD -> {
                            model.setMode(AiMode.TRUTHGUARD)
                            navController.navigateSingle(Routes.TRUTHGUARD)
                        }

                        AiMode.FRONTIER -> {
                            model.setMode(AiMode.FRONTIER)
                            navController.navigateSingle(Routes.FRONTIER)
                        }

                        AiMode.STUDIO -> {
                            model.setMode(AiMode.STUDIO)
                            navController.navigateSingle(Routes.STUDIO)
                        }
                    }
                }

                NavHost(
                    navController = navController,
                    startDestination = Routes.CHAT,
                ) {

                    /*
                     * MAIN CHAT
                     */
                    composable(Routes.CHAT) {
                        ChatScreen(
                            model = model,

                            onOpenHistory = {
                                navController.navigateSingle(Routes.HISTORY)
                            },

                            onOpenVoice = {
                                model.setMode(AiMode.LIVE_VOICE)
                                navController.navigateSingle(Routes.VOICE)
                            },

                            onOpenCamera = {
                                model.setMode(AiMode.LIVE_CAMERA)
                                navController.navigateSingle(Routes.CAMERA)
                            },

                            onOpenSettings = {
                                navController.navigateSingle(Routes.SETTINGS)
                            },

                            onSelectFeature = openFeature,
                        )
                    }

                    /*
                     * CHAT HISTORY
                     */
                    composable(Routes.HISTORY) {
                        HistoryScreen(
                            onBack = goBack,

                            onOpen = { id ->
                                model.open(id)
                                goToChat()
                            },

                            onNewChat = {
                                model.startNewChat()
                                goToChat()
                            },
                        )
                    }

                    /*
                     * AI LIVE VOICE
                     */
                    composable(Routes.VOICE) {
                        VoiceScreen(
                            model = model,
                            onBack = goBack,
                        )
                    }

                    /*
                     * AI LIVE CAMERA
                     */
                    composable(Routes.CAMERA) {
                        CameraScreen(
                            onBack = goBack,

                            onCaptured = { dataUrl, question ->
                                /*
                                 * Send the captured image/question through the
                                 * existing ChatViewModel/backend.
                                 */
                                model.send(
                                    text = question,
                                    imageDataUrl = dataUrl,
                                )

                                /*
                                 * Return to the existing Chat destination
                                 * instead of creating another Chat destination.
                                 */
                                goToChat()
                            },
                        )
                    }

                    /*
                     * SETTINGS
                     */
                    composable(Routes.SETTINGS) {
                        SettingsScreen(
                            onBack = goBack,

                            onSignedOut = {
                                /*
                                 * Clear the current local chat state before
                                 * leaving the authenticated experience.
                                 */
                                model.startNewChat()

                                auth.signOut()

                                /*
                                 * Firebase AuthStateListener will also update
                                 * signedIn. Setting it immediately makes the
                                 * UI transition instant.
                                 */
                                signedIn = false
                            },
                        )
                    }

                    /*
                     * AI BUSINESS
                     */
                    composable(Routes.BUSINESS) {
                        BusinessScreen(
                            onBack = goBack,
                        )
                    }

                    /*
                     * AI LEARNING
                     */
                    composable(Routes.LEARNING) {
                        LearningScreen(
                            onBack = goBack,
                        )
                    }

                    /*
                     * AI COMPANIONS
                     */
                    composable(Routes.COMPANION) {
                        CompanionScreen(
                            onBack = goBack,
                        )
                    }

                    /*
                     * AI LIFE MATHIS
                     */
                    composable(Routes.LIFEMATTERS) {
                        LifeMattersScreen(
                            onBack = goBack,
                        )
                    }

                    /*
                     * TRUTHGUARD AI
                     */
                    composable(Routes.TRUTHGUARD) {
                        TruthGuardScreen(
                            onBack = goBack,
                        )
                    }

                    /*
                     * FRONTIER LAB
                     */
                    composable(Routes.FRONTIER) {
                        FrontierScreen(
                            onBack = goBack,
                        )
                    }

                    /*
                     * STUDIO
                     */
                    composable(Routes.STUDIO) {
                        StudioScreen(
                            onBack = goBack,
                        )
                    }
                }
            }
        }
    }

    /*
     * Navigate to Chat without stacking multiple Chat destinations.
     */
    private fun NavHostController.navigateToChat() {
        navigate(Routes.CHAT) {
            popUpTo(graph.findStartDestination().id) {
                saveState = true
            }
            launchSingleTop = true
            restoreState = true
        }
    }

    /*
     * Open a feature screen only once.
     */
    private fun NavHostController.navigateSingle(route: String) {
        navigate(route) {
            launchSingleTop = true
        }
    }
}
