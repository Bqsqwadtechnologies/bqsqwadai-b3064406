package com.bqsqwad.ai

import androidx.activity.compose.setContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.bqsqwad.ai.ui.AdminControlScreen
import com.bqsqwad.ai.ui.AuthScreen
import com.bqsqwad.ai.ui.BqTheme
import com.bqsqwad.ai.ui.BusinessAdvancedScreen
import com.bqsqwad.ai.ui.BusinessCatalogScreen
import com.bqsqwad.ai.ui.BusinessScreen
import com.bqsqwad.ai.ui.CameraScreen
import com.bqsqwad.ai.ui.ChatScreen
import com.bqsqwad.ai.ui.CompanionScreen
import com.bqsqwad.ai.ui.HistoryScreen
import com.bqsqwad.ai.ui.HomeScreen
import com.bqsqwad.ai.ui.LandlyCharactersScreen
import com.bqsqwad.ai.ui.LegalScreen
import com.bqsqwad.ai.ui.SettingsScreen
import com.bqsqwad.ai.ui.SpecializedFeatureScreen
import com.bqsqwad.ai.ui.VoiceScreen
import com.google.firebase.auth.FirebaseAuth

class MainActivity : androidx.activity.ComponentActivity() {
    override fun onCreate(savedInstanceState: android.os.Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { BqSqwadApp() }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BqSqwadApp() {
    val navController = rememberNavController()
    val auth = remember { FirebaseAuth.getInstance() }
    val chatModel = remember { ChatViewModel() }

    // Home is the real authenticated native landing surface. Chat remains the
    // shared primary AI workspace and is opened from Home/features as needed.
    val startDestination = if (auth.currentUser != null) Routes.HOME else Routes.AUTH

    BqTheme {
        NavHost(navController = navController, startDestination = startDestination) {
            composable(Routes.AUTH) {
                AuthScreen(onSignedIn = {
                    navController.navigate(Routes.HOME) {
                        popUpTo(Routes.AUTH) { inclusive = true }
                        launchSingleTop = true
                    }
                })
            }
            composable(Routes.HOME) {
                HomeScreen(
                    onOpenChat = { navController.navigate(Routes.CHAT) { launchSingleTop = true } },
                    onOpenHistory = { navController.navigate(Routes.HISTORY) },
                    onOpenVoice = { navController.navigate(Routes.VOICE) },
                    onOpenCamera = { navController.navigate(Routes.CAMERA) },
                    onOpenSettings = { navController.navigate(Routes.SETTINGS) },
                    onOpenCharacters = { navController.navigate(Routes.CHARACTERS) },
                    onSelectFeature = { feature -> openFeature(feature, navController, chatModel) }
                )
            }
            composable(Routes.CHAT) {
                ChatScreen(
                    model = chatModel,
                    onOpenHistory = { navController.navigate(Routes.HISTORY) },
                    onOpenVoice = { navController.navigate(Routes.VOICE) },
                    onOpenCamera = { navController.navigate(Routes.CAMERA) },
                    onOpenSettings = { navController.navigate(Routes.SETTINGS) },
                    onSelectFeature = { feature -> openFeature(feature, navController, chatModel) }
                )
            }
            composable(Routes.HISTORY) {
                HistoryScreen(
                    onBack = { navController.popBackStack() },
                    onOpen = { chatId ->
                        chatModel.open(chatId)
                        navController.navigate(Routes.CHAT) { launchSingleTop = true }
                    },
                    onNewChat = {
                        chatModel.startNewChat()
                        navController.navigate(Routes.CHAT) { launchSingleTop = true }
                    }
                )
            }
            composable(Routes.VOICE) { VoiceScreen(onBack = { navController.popBackStack() }) }
            composable(Routes.CAMERA) { CameraScreen(onBack = { navController.popBackStack() }) }
            composable(Routes.CHARACTERS) { LandlyCharactersScreen(onBack = { navController.popBackStack() }) }
            composable(Routes.SETTINGS) {
                SettingsScreen(
                    onBack = { navController.popBackStack() },
                    onOpenBilling = { navController.navigate(Routes.BILLING) },
                    onOpenAdmin = { navController.navigate(Routes.ADMIN) },
                    onOpenLegal = { navController.navigate(Routes.LEGAL) },
                    onSignedOut = {
                        auth.signOut()
                        navController.navigate(Routes.AUTH) {
                            popUpTo(0) { inclusive = true }
                            launchSingleTop = true
                        }
                    }
                )
            }
            composable(Routes.BILLING) { PaymentScreen(onBack = { navController.popBackStack() }) }
            composable(Routes.LEGAL) { LegalScreen(onBack = { navController.popBackStack() }) }
            composable(Routes.ADMIN) { AdminControlScreen(onBack = { navController.popBackStack() }) }
            composable(Routes.COMPANION) {
                CompanionScreen(
                    onBack = { navController.popBackStack() },
                    onOpenChat = {
                        chatModel.setMode(AiMode.COMPANION)
                        navController.navigate(Routes.CHAT) { launchSingleTop = true }
                    }
                )
            }
            composable(Routes.SPECIALIZED) { backStackEntry ->
                val mode = backStackEntry.arguments?.getString("mode")
                    ?.let { id -> AiMode.entries.firstOrNull { it.id == id } }
                    ?: AiMode.GENERAL
                SpecializedFeatureScreen(
                    mode = mode,
                    model = chatModel,
                    onBack = { navController.popBackStack() },
                    onOpenChat = {
                        chatModel.setMode(mode)
                        navController.navigate(Routes.CHAT) { launchSingleTop = true }
                    }
                )
            }
            composable(Routes.BUSINESS) {
                BusinessCatalogScreen(
                    onBack = { navController.popBackStack() },
                    onOpenWorkspace = { navController.navigate(Routes.BUSINESS_WORKSPACE) },
                    onOpenAdvanced = { navController.navigate(Routes.BUSINESS_ADVANCED) }
                )
            }
            composable(Routes.BUSINESS_WORKSPACE) {
                BusinessScreen(onBack = { navController.popBackStack() })
            }
            composable(Routes.BUSINESS_ADVANCED) {
                BusinessAdvancedScreen(onBack = { navController.popBackStack() })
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
        AiMode.LIVE_VOICE -> navController.navigate(Routes.VOICE)
        AiMode.LIVE_CAMERA -> navController.navigate(Routes.CAMERA)
        AiMode.COMPANION -> navController.navigate(Routes.COMPANION)
        AiMode.BUSINESS -> navController.navigate(Routes.BUSINESS)
        AiMode.LEARNING,
        AiMode.TRUTHGUARD,
        AiMode.STUDIO,
        AiMode.LIFEMATTERS,
        AiMode.FRONTIER -> {
            chatModel.setMode(feature.mode)
            navController.navigate("specialized/${feature.mode.id}") { launchSingleTop = true }
        }
        else -> {
            chatModel.setMode(feature.mode)
            navController.navigate(Routes.CHAT) { launchSingleTop = true }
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
    const val CHARACTERS = "characters"
    const val SETTINGS = "settings"
    const val BILLING = "billing"
    const val LEGAL = "legal"
    const val ADMIN = "admin"
    const val COMPANION = "companion"
    const val SPECIALIZED = "specialized/{mode}"
    const val BUSINESS = "business"
    const val BUSINESS_WORKSPACE = "business-workspace"
    const val BUSINESS_ADVANCED = "business-advanced"
}
