package com.bqsqwad.ai.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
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
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.bqsqwad.ai.business.BusinessRepository
import com.bqsqwad.ai.business.BusinessWorkspace
import com.bqsqwad.ai.business.HttpBusinessRepository
import kotlinx.coroutines.launch

/**
 * Server-driven Business catalogue.
 *
 * The native app does not hard-code Business prices or entitlements here.
 * It consumes the same /api/native/business snapshot used by the Business
 * workspace so pricing/features remain controlled by the website backend.
 */
@Composable
fun BusinessCatalogScreen(
    onBack: () -> Unit,
    onOpenWorkspace: () -> Unit,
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
                onSuccess = {
                    workspace = it
                    loading = false
                },
                onFailure = {
                    error = it.message ?: "Unable to load Business plans."
                    loading = false
                }
            )
        }
    }

    LaunchedEffect(Unit) { load() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("AI Business") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Outlined.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    IconButton(onClick = { load() }, enabled = !loading) {
                        Icon(Icons.Outlined.Refresh, contentDescription = "Refresh")
                    }
                }
            )
        }
    ) { padding ->
        if (loading && workspace == null) {
            Column(
                modifier = Modifier.fillMaxSize().padding(padding),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                CircularProgressIndicator()
            }
            return@Scaffold
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            error?.let { message ->
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                        Text(
                            message,
                            modifier = Modifier.padding(16.dp),
                            color = MaterialTheme.colorScheme.onErrorContainer
                        )
                    }
                }
            }

            workspace?.let { current ->
                item {
                    Card {
                        Column(Modifier.padding(16.dp)) {
                            Text("Business plans", fontWeight = FontWeight.Bold, fontSize = 20.sp)
                            Spacer(Modifier.height(6.dp))
                            Text(
                                "Prices and features are supplied by the live BQ Sqwad Business backend.",
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                            Spacer(Modifier.height(12.dp))
                            Text("Currency: ${current.currency}", fontWeight = FontWeight.Medium)
                            current.planName?.let { Text("Current plan: $it") }
                            if (current.planActive) {
                                Text("Active", color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                }

                items(current.plans, key = { it.id }) { plan ->
                    Card {
                        Column(Modifier.padding(16.dp)) {
                            Text(plan.name, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                            plan.tagline?.takeIf { it.isNotBlank() }?.let {
                                Spacer(Modifier.height(4.dp))
                                Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Spacer(Modifier.height(10.dp))
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                                Column(Modifier.weight(1f)) {
                                    Text("Monthly", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                                    Text(formatMoney(current.currency, plan.monthly), fontWeight = FontWeight.SemiBold)
                                }
                                Column(Modifier.weight(1f)) {
                                    Text("Yearly", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                                    Text(formatMoney(current.currency, plan.yearly), fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }

                item {
                    Card {
                        Column(Modifier.padding(16.dp)) {
                            Text("Included & unlocked capabilities", fontWeight = FontWeight.Bold, fontSize = 18.sp)
                            Spacer(Modifier.height(8.dp))
                            if (current.features.isEmpty()) {
                                Text("No Business capabilities are currently unlocked for this account.")
                            } else {
                                current.features.forEach { feature ->
                                    Text("• $feature", modifier = Modifier.padding(vertical = 3.dp))
                                }
                            }
                        }
                    }
                }

                item {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Button(onClick = onOpenWorkspace, modifier = Modifier.weight(1f)) {
                            Text("Open Business workspace")
                        }
                        OutlinedButton(onClick = { load() }, enabled = !loading) {
                            Text("Refresh")
                        }
                    }
                }
            }
        }
    }
}

private fun formatMoney(currency: String, value: Double): String {
    return if (value <= 0.0) {
        "Contact sales"
    } else {
        "${currency.uppercase()} ${"%,.2f".format(java.util.Locale.US, value)}"
    }
}
