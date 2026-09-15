package com.bqsqwad.ai.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

private data class LegalSection(val title: String, val body: String)

@Composable
fun LegalScreen(onBack: () -> Unit) {
    val sections = listOf(
        LegalSection(
            "Pricing & billing",
            "BQ Sqwad AI pricing, credits, Business plans, feature access and subscription status are supplied by the live BQ Sqwad backend. The app does not keep a second hard-coded pricing database. Checkout is server-authorized and the final amount shown by the payment provider is authoritative. Subscriptions continue according to the active plan until cancelled, subject to the applicable billing terms."
        ),
        LegalSection(
            "Privacy",
            "BQ Sqwad AI may process account information, conversations, uploaded content, usage information and feature settings required to provide the service. Authentication is handled through Firebase Authentication. Payment processing is handled by the secure payment provider flow; payment credentials are not stored as Android application secrets. AI provider credentials remain server-side. Business knowledge and Business channel credentials are kept on the server and are not exposed to the native UI."
        ),
        LegalSection(
            "AI and uploaded content",
            "You should only upload content that you have the right to use. AI responses can be incorrect and should be reviewed when decisions matter. Business automatic replies are generated from the business configuration and trained Business knowledge held by the server. Human takeover and approval controls remain available where the Business workflow supports them."
        ),
        LegalSection(
            "Credits",
            "AI usage can consume BQ credits according to the live usage rules. The server is authoritative for balances, reservations, refunds and plan limits. The Android client cannot grant credits or change an authoritative balance. If a request cannot be completed because the account lacks sufficient credits, the app should show the server-provided out-of-credits state instead of treating it as an unknown server failure."
        ),
        LegalSection(
            "Security",
            "Native requests authenticate with the signed-in Firebase account. Provider secrets, Business channel credentials and authoritative billing decisions remain server-side. The app refreshes authentication when an authenticated request expires and does not embed private provider credentials in the APK."
        ),
        LegalSection(
            "Account control",
            "You can sign out from Settings. Account deletion uses the server-side account deletion flow and is intended to remove the account and associated server-side data according to the service's retention and legal requirements."
        ),
        LegalSection(
            "Business channels",
            "Telegram, Meta, Instagram, Messenger and WhatsApp capabilities are available only where the existing BQ Sqwad backend has a supported integration. The app does not pretend that an unsupported channel is connected. Where provider-side setup is required, the app displays the setup/status information supplied by the server."
        ),
        LegalSection(
            "Contact",
            "For BQ Sqwad AI support and service questions, use the official BQ Sqwad AI contact route available from the service. The public support address is hello@bqsqwadai.com."
        ),
        LegalSection(
            "Terms",
            "Use of BQ Sqwad AI is subject to the BQ Sqwad service terms, including rules concerning paid subscriptions, acceptable use, uploaded content, intellectual property, account security and cancellation. The native app presents this information in-app so users do not need to use a browser merely to review the core legal and billing information."
        )
    )

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Pricing, Privacy & Legal") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Outlined.ArrowBack, contentDescription = "Back")
                    }
                }
            )
        }
    ) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                    Column(Modifier.padding(18.dp)) {
                        Text("BQ Sqwad AI", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(6.dp))
                        Text("The AI That Grows With You")
                        Spacer(Modifier.height(6.dp))
                        Text("Core pricing, privacy, security, credits, Business and account information is available directly inside the native app.")
                    }
                }
            }
            items(sections, key = { it.title }) { section ->
                Card(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(18.dp)) {
                        Text(section.title, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        Text(section.body, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}
