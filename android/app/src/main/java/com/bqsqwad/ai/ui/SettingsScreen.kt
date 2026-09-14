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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Divider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.Backend
import com.google.firebase.auth.FirebaseAuth
import kotlinx.coroutines.launch

@Composable
fun SettingsScreen(
    onBack: () -> Unit,
    onSignedOut: () -> Unit,
    onOpenCredits: () -> Unit
) {
    val scope = rememberCoroutineScope()

    var account by remember {
        mutableStateOf<com.bqsqwad.ai.Account?>(null)
    }

    var notifications by remember {
        mutableStateOf(true)
    }

    var showDelete by remember {
        mutableStateOf(false)
    }

    var deleting by remember {
        mutableStateOf(false)
    }

    var message by remember {
        mutableStateOf<String?>(null)
    }

    LaunchedEffect(Unit) {
        account =
            runCatching {
                Backend.account()
            }.getOrNull()
    }

    Surface(
        modifier = Modifier.fillMaxSize()
    ) {

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(20.dp)
        ) {

            item {

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement =
                        Arrangement.SpaceBetween
                ) {

                    TextButton(
                        onClick = onBack
                    ) {
                        Text("Back")
                    }

                    Text(
                        "Settings",
                        style =
                            MaterialTheme.typography
                                .headlineSmall
                    )

                    Spacer(
                        modifier = Modifier.height(1.dp)
                    )
                }

                Spacer(
                    modifier = Modifier.height(20.dp)
                )

                Text(
                    "Account",
                    style =
                        MaterialTheme.typography.titleLarge
                )

                Spacer(
                    modifier = Modifier.height(10.dp)
                )

                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    tonalElevation = 3.dp,
                    shape =
                        MaterialTheme.shapes.large
                ) {

                    Column(
                        modifier = Modifier.padding(18.dp)
                    ) {

                        Text(
                            account?.email
                                ?: FirebaseAuth
                                    .getInstance()
                                    .currentUser
                                    ?.email
                                ?: "Signed in"
                        )

                        Spacer(
                            modifier = Modifier.height(6.dp)
                        )

                        Text(
                            "Plan: ${
                                account?.plan ?: "Free"
                            }"
                        )

                        Text(
                            "Credits: ${
                                account?.credits ?: 0
                            }"
                        )

                        Spacer(
                            modifier = Modifier.height(10.dp)
                        )

                        Button(
                            onClick = onOpenCredits
                        ) {
                            Text("Credits, plans & receipts")
                        }
                    }
                }

                Spacer(
                    modifier = Modifier.height(24.dp)
                )

                Text(
                    "Preferences",
                    style =
                        MaterialTheme.typography.titleLarge
                )

                Spacer(
                    modifier = Modifier.height(8.dp)
                )
            }

            item {

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 12.dp),
                    horizontalArrangement =
                        Arrangement.SpaceBetween
                ) {

                    Column(
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Notifications")
                        Text(
                            "Allow BQ Sqwad AI notifications."
                        )
                    }

                    Switch(
                        checked = notifications,
                        onCheckedChange = {
                            notifications = it
                        }
                    )
                }

                Divider()

                Spacer(
                    modifier = Modifier.height(18.dp)
                )

                Text(
                    "Security",
                    style =
                        MaterialTheme.typography.titleLarge
                )

                Spacer(
                    modifier = Modifier.height(8.dp)
                )
            }

            item {

                Button(
                    onClick = {
                        FirebaseAuth
                            .getInstance()
                            .signOut()

                        onSignedOut()
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Sign out")
                }

                Spacer(
                    modifier = Modifier.height(12.dp)
                )

                TextButton(
                    onClick = {
                        showDelete = true
                    },
                    enabled = !deleting,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        if (deleting)
                            "Deleting account…"
                        else
                            "Delete account"
                    )
                }

                message?.let {
                    Spacer(
                        modifier = Modifier.height(12.dp)
                    )

                    Text(it)
                }
            }
        }
    }

    if (showDelete) {

        AlertDialog(
            onDismissRequest = {
                if (!deleting) {
                    showDelete = false
                }
            },
            title = {
                Text("Delete account?")
            },
            text = {
                Text(
                    "This will request deletion of your BQ Sqwad AI account."
                )
            },
            confirmButton = {

                TextButton(
                    enabled = !deleting,
                    onClick = {

                        deleting = true

                        scope.launch {

                            val result =
                                runCatching {
                                    Backend.requestAccountDeletion()
                                }

                            if (result.isSuccess) {

                                FirebaseAuth
                                    .getInstance()
                                    .signOut()

                                showDelete = false
                                deleting = false

                                onSignedOut()

                            } else {

                                deleting = false

                                message =
                                    result.exceptionOrNull()
                                        ?.message
                                        ?: "Unable to delete account."
                            }
                        }
                    }
                ) {
                    Text("Delete")
                }
            },
            dismissButton = {

                TextButton(
                    enabled = !deleting,
                    onClick = {
                        showDelete = false
                    }
                ) {
                    Text("Cancel")
                }
            }
        )
    }
}
