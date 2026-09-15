package com.bqsqwad.ai.ui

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
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.bqsqwad.ai.business.BusinessRepository
import com.bqsqwad.ai.business.BusinessWorkspace
import com.bqsqwad.ai.business.HttpBusinessRepository
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BusinessAdvancedScreen(
    onBack: () -> Unit,
    repository: BusinessRepository = HttpBusinessRepository()
) {
    val scope = rememberCoroutineScope()
    var workspace by remember { mutableStateOf<BusinessWorkspace?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    fun load() {
        loading = true
        error = null
        scope.launch {
            repository.getWorkspace().fold(
                onSuccess = { workspace = it; loading = false },
                onFailure = { error = it.message ?: "Advanced Business data is unavailable."; loading = false }
            )
        }
    }

    LaunchedEffect(Unit) { load() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Business Intelligence") },
                navigationIcon = {
                    IconButton(onClick = onBack) { Icon(Icons.Outlined.ArrowBack, contentDescription = "Back") }
                },
                actions = {
                    IconButton(onClick = ::load, enabled = !loading) {
                        Icon(Icons.Outlined.Refresh, contentDescription = "Refresh")
                    }
                }
            )
        }
    ) { padding ->
        if (loading && workspace == null) {
            Column(
                Modifier.fillMaxSize().padding(padding),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) { CircularProgressIndicator() }
            return@Scaffold
        }

        LazyColumn(
            Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            error?.let { message ->
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                        Text(message, Modifier.padding(16.dp), color = MaterialTheme.colorScheme.onErrorContainer)
                    }
                }
            }

            workspace?.let { current ->
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                            Text("Advanced Business", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                            Text(current.businessName)
                            Text("${current.planName ?: "No active plan"} · ${current.currency}")
                            Text(if (current.planActive) "Server-authorized Business access is active." else "Business access is not currently active.")
                        }
                    }
                }

                item { SectionTitle("Live intelligence") }
                item {
                    Card {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            MetricRow("Conversations", current.totalConversations.toString())
                            MetricRow("Active customers/leads", current.activeCustomers.toString())
                            MetricRow("Messages this period", current.messagesThisPeriod.toString())
                            MetricRow("Bookings", current.bookings.toString())
                            MetricRow("Resolution rate", "${current.resolutionRate}%")
                        }
                    }
                }

                item { SectionTitle("Server-enabled capabilities") }
                if (current.features.isEmpty()) {
                    item { Text("No Business capabilities are currently enabled for this account.") }
                } else {
                    items(current.features, key = { it }) { feature ->
                        Card {
                            Row(Modifier.fillMaxWidth().padding(15.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(feature, fontWeight = FontWeight.Medium)
                                Text("Enabled", color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                }

                item { SectionTitle("AI assistants") }
                if (current.assistants.isEmpty()) {
                    item { Text("No Business assistant has been created yet.") }
                } else {
                    items(current.assistants, key = { it.id }) { assistant ->
                        Card {
                            Column(Modifier.padding(15.dp)) {
                                Text(assistant.name, fontWeight = FontWeight.Bold)
                                Spacer(Modifier.height(3.dp))
                                Text(if (assistant.enabled) "Active · ${assistant.messagesUsed} messages used" else "Paused")
                            }
                        }
                    }
                }

                item { SectionTitle("Knowledge & channels") }
                item {
                    Card {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                            MetricRow("Knowledge sources", current.knowledgeSources.size.toString())
                            MetricRow("Connected channels", current.channels.count { it.status.name == "CONNECTED" }.toString())
                            MetricRow("Conversations available", current.conversations.size.toString())
                            MetricRow("Customers/leads", current.customers.size.toString())
                        }
                    }
                }

                item { SectionTitle("Business plans") }
                items(current.plans, key = { it.id }) { plan ->
                    Card {
                        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(plan.name, fontWeight = FontWeight.Bold)
                            Text("${current.currency} ${"%,.2f".format(java.util.Locale.US, plan.monthly)} / month")
                            Text("${current.currency} ${"%,.2f".format(java.util.Locale.US, plan.yearly)} / year")
                            plan.tagline?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                        }
                    }
                }

                item {
                    Text(
                        "Pricing, limits, features, credits and entitlements remain server-authoritative. This screen never invents or stores Business access decisions locally.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(text, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
}

@Composable
private fun MetricRow(label: String, value: String) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontWeight = FontWeight.SemiBold)
    }
}
