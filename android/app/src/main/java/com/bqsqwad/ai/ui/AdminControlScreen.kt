package com.bqsqwad.ai.ui

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AdminPanelSettings
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.Account
import com.bqsqwad.ai.Backend
import com.bqsqwad.ai.business.BusinessRepository
import com.bqsqwad.ai.business.BusinessWorkspace
import com.bqsqwad.ai.business.HttpBusinessRepository
import kotlinx.coroutines.launch

private const val ADMIN_URL = "https://bqsqwadai.com/admin"
private val CONTROL_AREAS = listOf(
    "Overview & monitoring", "App configuration", "General AI & model availability",
    "Pricing, credits & subscriptions", "Business AI & feature entitlements",
    "Companion, Learning & Truth Guard", "Voice & Live Camera", "Voice-command configuration",
    "AI Agent & training controls", "Video providers & Studio", "Roles, access & verification",
    "Security & privacy configuration", "Audit logs & incidents", "Consent & data controls"
)

@ExperimentalMaterial3Api
@Composable
fun AdminControlScreen(onBack: () -> Unit, businessRepository: BusinessRepository = HttpBusinessRepository()) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var account by remember { mutableStateOf<Account?>(null) }
    var workspace by remember { mutableStateOf<BusinessWorkspace?>(null) }
    var loading by remember { mutableStateOf(true) }
    var message by remember { mutableStateOf<String?>(null) }

    fun load() {
        loading = true
        message = null
        scope.launch {
            account = runCatching { Backend.account() }.getOrNull()
            if (account?.isAdmin != true) {
                message = "Administrator access is controlled by the BQ Sqwad server."
                loading = false
                return@launch
            }
            businessRepository.getWorkspace().fold(
                onSuccess = { workspace = it },
                onFailure = { message = it.message ?: "Business monitoring data is unavailable." }
            )
            loading = false
        }
    }

    LaunchedEffect(Unit) { load() }

    fun openAdmin() {
        try {
            context.startActivity(
                Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse(ADMIN_URL)
                )
            )
        } catch (_: ActivityNotFoundException) {
            message = "No browser is available to open the secure administrator console."
        } catch (t: Throwable) {
            message = t.message ?: "Unable to open the secure administrator console."
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Admin Control Center", fontWeight = FontWeight.Bold) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Outlined.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    IconButton(onClick = ::load, enabled = !loading) {
                        Icon(Icons.Outlined.Refresh, contentDescription = "Refresh")
                    }
                }
            )
        }
    ) { padding ->
        if (loading && account == null) {
            Column(
                Modifier
                    .fillMaxSize()
                    .padding(padding),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                CircularProgressIndicator()
                Spacer(Modifier.height(12.dp))
                Text("Verifying administrator access…")
            }
            return@Scaffold
        }

        if (account?.isAdmin != true) {
            Column(
                Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Icon(Icons.Outlined.AdminPanelSettings, contentDescription = null)
                Text(
                    "Administrator access required",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )
                Text(message ?: "The server did not authorize this account for administration.")
            }
            return@Scaffold
        }

        LazyColumn(
            Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Card(
                    colors = CardDefaults.cardColors(
                        containerColor = MaterialTheme.colorScheme.primaryContainer
                    )
                ) {
                    Column(
                        Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(7.dp)
                    ) {
                        Text("Administrator verified", fontWeight = FontWeight.Bold)
                        Text(account?.email.orEmpty(), style = MaterialTheme.typography.bodySmall)
                        Text(
                            "This native dashboard reads live server-authoritative account and Business data. Sensitive configuration changes remain protected by server-side administrator authorization."
                        )
                        Button(
                            onClick = ::openAdmin,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Icon(Icons.Outlined.OpenInBrowser, contentDescription = null)
                            Spacer(Modifier.padding(horizontal = 2.dp))
                            Text("Open secure server controls")
                        }
                        if (!message.isNullOrBlank()) {
                            Text(
                                message.orEmpty(),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error
                            )
                        }
                    }
                }
            }

            item {
                Text(
                    "Live system snapshot",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )
            }

            item {
                Card(Modifier.fillMaxWidth()) {
                    Column(
                        Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text("Account", fontWeight = FontWeight.Bold)
                        Text("Plan: ${account?.plan ?: "free"}")
                        Text("Credits: ${account?.credits ?: 0}")
                        Text("Admin authorization: server verified")
                    }
                }
            }

            workspace?.let { current ->
                item {
                    Card(Modifier.fillMaxWidth()) {
                        Column(
                            Modifier.padding(18.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Text("Business", fontWeight = FontWeight.Bold)
                            Text("Plan: ${current.planName ?: "No active Business plan"}")
                            Text("Currency: ${current.currency}")
                            Text("Assistants: ${current.assistants.size}")
                            Text("Knowledge sources: ${current.knowledgeSources.size}")
                            Text("Conversations: ${current.totalConversations}")
                            Text("Active customers/leads: ${current.activeCustomers}")
                            Text("Bookings: ${current.bookings}")
                            Text("Messages this period: ${current.messagesThisPeriod}")
                            Text("Resolution rate: ${current.resolutionRate}%")
                        }
                    }
                }
                item {
                    Text(
                        "Business capabilities currently visible to the live backend",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                }
                item {
                    Card(Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(18.dp)) {
                            if (current.features.isEmpty()) {
                                Text("No Business capabilities are currently enabled for the account.")
                            } else {
                                current.features.forEach { feature ->
                                    Text("• $feature", modifier = Modifier.padding(vertical = 3.dp))
                                }
                            }
                        }
                    }
                }
            }

            item {
                Text(
                    "Control areas",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )
            }

            items(CONTROL_AREAS) { section ->
                Card(Modifier.fillMaxWidth()) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            section,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.weight(1f)
                        )
                        OutlinedButton(onClick = ::openAdmin) {
                            Text("Manage")
                        }
                    }
                }
            }

            item {
                Text(
                    "Native pricing, billing, privacy and legal information is available in Settings. The native client never becomes the authority for pricing, credits, entitlements, secrets or subscription activation.",
                    style = MaterialTheme.typography.bodySmall
                )
            }
        }
    }
}
