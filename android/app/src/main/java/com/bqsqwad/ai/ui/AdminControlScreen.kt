package com.bqsqwad.ai.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AdminPanelSettings
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.google.firebase.auth.FirebaseAuth

private const val ADMIN_EMAIL = "isaacoshiomole0@gmail.com"
private const val ADMIN_URL = "https://bqsqwadai.com/admin"

private val ADMIN_SECTIONS = listOf(
    "Overview & monitoring", "Branding", "App configuration",
    "Monetization & credit controls", "Video providers & HeyGen",
    "Business AI", "Roles & access", "Learning", "Life Mathis",
    "AI providers", "Referral program", "Audit logs",
    "Monitoring & incidents", "Security", "Verification", "AI assistant",
    "AI improvement", "AI Agent Lab", "Video training", "Consent center"
)

@Composable
fun AdminControlScreen(onBack: () -> Unit) {
    val context = LocalContext.current
    val email = FirebaseAuth.getInstance().currentUser?.email?.trim()?.lowercase()
    val authorized = email == ADMIN_EMAIL

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Admin Control Center", fontWeight = FontWeight.Bold) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Outlined.ArrowBack, contentDescription = "Back")
                    }
                }
            )
        }
    ) { padding ->
        if (!authorized) {
            Column(
                modifier = Modifier.fillMaxSize().padding(padding).padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Icon(Icons.Outlined.AdminPanelSettings, contentDescription = null)
                Text("Administrator access required", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                Text("This control center is restricted to the configured administrator account.")
            }
            return@Scaffold
        }

        fun openAdmin() {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(ADMIN_URL)))
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
                    Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Administrator verified", fontWeight = FontWeight.Bold)
                        Text(ADMIN_EMAIL, style = MaterialTheme.typography.bodySmall)
                        Text("Sensitive operations remain protected by the server-side administrator checks.")
                        Button(onClick = ::openAdmin, modifier = Modifier.fillMaxWidth()) {
                            Icon(Icons.Outlined.OpenInBrowser, contentDescription = null)
                            Text(" Open full Admin Control Center")
                        }
                    }
                }
            }
            item {
                Text("Control areas", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            }
            items(ADMIN_SECTIONS) { section ->
                Card(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Text(section, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                        OutlinedButton(onClick = ::openAdmin) { Text("Manage") }
                    }
                }
            }
        }
    }
}
