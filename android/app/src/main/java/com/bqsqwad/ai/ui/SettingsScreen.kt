package com.bqsqwad.ai.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material.icons.filled.Gavel
import androidx.compose.material.icons.filled.HelpOutline
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Palette
import androidx.compose.material.icons.filled.Payments
import androidx.compose.material.icons.filled.PrivacyTip
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.bqsqwad.ai.Account
import com.bqsqwad.ai.Backend

private val SettingsBackground = Color(0xFF050B16)
private val SettingsSurface = Color(0xFF0B1424)
private val SettingsSurface2 = Color(0xFF101D30)
private val SettingsBorder = Color(0xFF1C2B40)
private val SettingsText = Color(0xFFF4F7FB)
private val SettingsMuted = Color(0xFF91A0B5)
private val SettingsBlue = Color(0xFF42A5F5)
private val SettingsDanger = Color(0xFFFF6B6B)

@Composable
fun SettingsScreen(
    onBack: () -> Unit,
    onSignOut: () -> Unit,
    onProfile: () -> Unit = {},
    onSubscription: () -> Unit = {},
    onPrivacy: () -> Unit = {},
    onTerms: () -> Unit = {},
) {
    var account by remember {
        mutableStateOf<Account?>(null)
    }

    var loading by remember {
        mutableStateOf(true)
    }

    var notificationsEnabled by remember {
        mutableStateOf(true)
    }

    var showDeleteDialog by remember {
        mutableStateOf(false)
    }

    var deleting by remember {
        mutableStateOf(false)
    }

    var deleteError by remember {
        mutableStateOf<String?>(null)
    }

    LaunchedEffect(Unit) {
        account = runCatching {
            Backend.account()
        }.getOrNull()

        loading = false
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(SettingsBackground)
    ) {
        Column(
            modifier = Modifier.fillMaxSize()
        ) {

            SettingsTopBar(
                onBack = onBack
            )

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(
                    horizontal = 14.dp,
                    vertical = 14.dp
                )
            ) {

                item {
                    AccountCard(
                        account = account,
                        loading = loading,
                        onClick = onProfile
                    )
                }

                item {
                    SettingsSectionTitle("Account")
                }

                item {
                    SettingsItem(
                        icon = Icons.Default.AccountCircle,
                        title = "Profile",
                        subtitle = "Your name, email and account details",
                        onClick = onProfile
                    )
                }

                item {
                    SettingsItem(
                        icon = Icons.Default.Payments,
                        title = "Plan & subscription",
                        subtitle = account?.plan
                            ?.takeIf { it.isNotBlank() }
                            ?.let { "Current plan: $it" }
                            ?: "Manage your BQ Sqwad AI plan",
                        onClick = onSubscription
                    )
                }

                item {
                    SettingsItem(
                        icon = Icons.Default.Security,
                        title = "Security",
                        subtitle = "Account security and sign-in",
                        onClick = {}
                    )
                }

                item {
                    SettingsSectionTitle("Preferences")
                }

                item {
                    SettingsToggleItem(
                        icon = Icons.Default.Notifications,
                        title = "Notifications",
                        subtitle = "Control BQ Sqwad AI notifications",
                        checked = notificationsEnabled,
                        onCheckedChange = {
                            notificationsEnabled = it
                        }
                    )
                }

                item {
                    SettingsItem(
                        icon = Icons.Default.Palette,
                        title = "Appearance",
                        subtitle = "BQ Sqwad AI uses the native app theme",
                        onClick = {}
                    )
                }

                item {
                    SettingsSectionTitle("Privacy & legal")
                }

                item {
                    SettingsItem(
                        icon = Icons.Default.PrivacyTip,
                        title = "Privacy",
                        subtitle = "How your information is handled",
                        onClick = onPrivacy
                    )
                }

                item {
                    SettingsItem(
                        icon = Icons.Default.Gavel,
                        title = "Terms of Service",
                        subtitle = "Terms that apply to your use of BQ Sqwad AI",
                        onClick = onTerms
                    )
                }

                item {
                    SettingsItem(
                        icon = Icons.Default.Shield,
                        title = "Community & safety",
                        subtitle = "Safety and community guidelines",
                        onClick = {}
                    )
                }

                item {
                    SettingsSectionTitle("Support")
                }

                item {
                    SettingsItem(
                        icon = Icons.Default.HelpOutline,
                        title = "Help & support",
                        subtitle = "Get help with BQ Sqwad AI",
                        onClick = {}
                    )
                }

                item {
                    SettingsItem(
                        icon = Icons.Default.Info,
                        title = "About BQ Sqwad AI",
                        subtitle = "The AI That Grows With You",
                        onClick = {}
                    )
                }

                item {
                    Spacer(modifier = Modifier.height(6.dp))

                    Button(
                        onClick = onSignOut,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp),
                        shape = RoundedCornerShape(16.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = SettingsSurface
                        )
                    ) {
                        Icon(
                            imageVector = Icons.Default.Logout,
                            contentDescription = null,
                            tint = SettingsText
                        )

                        Spacer(modifier = Modifier.width(8.dp))

                        Text(
                            text = "Sign out",
                            color = SettingsText,
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }

                item {
                    DangerZone(
                        onDelete = {
                            deleteError = null
                            showDeleteDialog = true
                        }
                    )
                }

                item {
                    Text(
                        text = "BQ Sqwad Technologies",
                        color = SettingsMuted,
                        fontSize = 11.sp,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(
                                top = 8.dp,
                                bottom = 24.dp
                            ),
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center
                    )
                }
            }
        }
    }

    if (showDeleteDialog) {
        AlertDialog(
            onDismissRequest = {
                if (!deleting) {
                    showDeleteDialog = false
                }
            },
            title = {
                Text(
                    text = "Delete account"
                )
            },
            text = {
                Column {
                    Text(
                        text = "This permanently requests deletion of your BQ Sqwad AI account and associated account data."
                    )

                    Spacer(
                        modifier = Modifier.height(10.dp)
                    )

                    Text(
                        text = "This action should only be used if you are sure.",
                        color = SettingsDanger,
                        fontSize = 13.sp
                    )

                    if (deleteError != null) {
                        Spacer(
                            modifier = Modifier.height(10.dp)
                        )

                        Text(
                            text = deleteError ?: "",
                            color = SettingsDanger,
                            fontSize = 12.sp
                        )
                    }
                }
            },
            confirmButton = {
                TextButton(
                    enabled = !deleting,
                    onClick = {
                        deleting = true

                        kotlinx.coroutines.GlobalScope.launch(
                            kotlinx.coroutines.Dispatchers.Main
                        ) {
                            val result = runCatching {
                                Backend.requestAccountDeletion()
                            }

                            deleting = false

                            result.onSuccess {
                                showDeleteDialog = false
                                onSignOut()
                            }.onFailure {
                                deleteError =
                                    it.message
                                        ?: "Unable to delete the account. Please try again."
                            }
                        }
                    }
                ) {
                    if (deleting) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp
                        )
                    } else {
                        Text(
                            text = "Delete",
                            color = SettingsDanger
                        )
                    }
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !deleting,
                    onClick = {
                        showDeleteDialog = false
                    }
                ) {
                    Text("Cancel")
                }
            }
        )
    }
}

@Composable
private fun SettingsTopBar(
    onBack: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .height(64.dp)
            .padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        IconButton(
            onClick = onBack
        ) {
            Icon(
                imageVector = Icons.Default.ArrowBack,
                contentDescription = "Back",
                tint = SettingsText
            )
        }

        Text(
            text = "Settings",
            color = SettingsText,
            fontSize = 21.sp,
            fontWeight = FontWeight.Bold
        )
    }
}

@Composable
private fun AccountCard(
    account: Account?,
    loading: Boolean,
    onClick: () -> Unit
) {
    SurfaceCard(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically
        ) {

            Box(
                modifier = Modifier
                    .size(56.dp)
                    .clip(CircleShape)
                    .background(SettingsSurface2),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = Icons.Default.AccountCircle,
                    contentDescription = null,
                    tint = SettingsBlue,
                    modifier = Modifier.size(38.dp)
                )
            }

            Spacer(modifier = Modifier.width(13.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                if (loading) {
                    Text(
                        text = "Loading account...",
                        color = SettingsMuted,
                        fontSize = 13.sp
                    )
                } else {
                    Text(
                        text = account?.name
                            ?.takeIf { it.isNotBlank() }
                            ?: "BQ Sqwad member",
                        color = SettingsText,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold
                    )

                    Spacer(modifier = Modifier.height(3.dp))

                    Text(
                        text = account?.email
                            ?.takeIf { it.isNotBlank() }
                            ?: "Account information unavailable",
                        color = SettingsMuted,
                        fontSize = 12.sp
                    )

                    Spacer(modifier = Modifier.height(6.dp))

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        AccountBadge(
                            text = account?.plan
                                ?.takeIf { it.isNotBlank() }
                                ?: "Free"
                        )

                        AccountBadge(
                            text = "${account?.credits ?: 0} BQ credits"
                        )
                    }
                }
            }

            Icon(
                imageVector = Icons.Default.ChevronRight,
                contentDescription = null,
                tint = SettingsMuted
            )
        }
    }
}

@Composable
private fun AccountBadge(
    text: String
) {
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = Color(0xFF102B48)
    ) {
        Text(
            text = text,
            color = SettingsBlue,
            fontSize = 9.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(
                horizontal = 8.dp,
                vertical = 5.dp
            )
        )
    }
}

@Composable
private fun SettingsSectionTitle(
    title: String
) {
    Text(
        text = title.uppercase(),
        color = SettingsMuted,
        fontSize = 10.sp,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.padding(
            start = 5.dp,
            top = 9.dp,
            bottom = 2.dp
        )
    )
}

@Composable
private fun SettingsItem(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    subtitle: String,
    onClick: () -> Unit
) {
    SurfaceCard(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically
        ) {
            SettingsIcon(icon)

            Spacer(modifier = Modifier.width(13.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    text = title,
                    color = SettingsText,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold
                )

                Spacer(modifier = Modifier.height(3.dp))

                Text(
                    text = subtitle,
                    color = SettingsMuted,
                    fontSize = 11.sp
                )
            }

            Icon(
                imageVector = Icons.Default.ChevronRight,
                contentDescription = null,
                tint = SettingsMuted
            )
        }
    }
}

@Composable
private fun SettingsToggleItem(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit
) {
    SurfaceCard(
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically
        ) {
            SettingsIcon(icon)

            Spacer(modifier = Modifier.width(13.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    text = title,
                    color = SettingsText,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold
                )

                Spacer(modifier = Modifier.height(3.dp))

                Text(
                    text = subtitle,
                    color = SettingsMuted,
                    fontSize = 11.sp
                )
            }

            Switch(
                checked = checked,
                onCheckedChange = onCheckedChange
            )
        }
    }
}

@Composable
private fun SettingsIcon(
    icon: androidx.compose.ui.graphics.vector.ImageVector
) {
    Box(
        modifier = Modifier
            .size(42.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(SettingsSurface2),
        contentAlignment = Alignment.Center
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = SettingsBlue,
            modifier = Modifier.size(21.dp)
        )
    }
}

@Composable
private fun DangerZone(
    onDelete: () -> Unit
) {
    SurfaceCard(
        modifier = Modifier.fillMaxWidth()
    ) {
        Column {
            Row(
                verticalAlignment = Alignment.CenterVertically
            ) {
                SettingsIcon(Icons.Default.Lock)

                Spacer(modifier = Modifier.width(13.dp))

                Column(
                    modifier = Modifier.weight(1f)
                ) {
                    Text(
                        text = "Danger zone",
                        color = SettingsText,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold
                    )

                    Spacer(modifier = Modifier.height(3.dp))

                    Text(
                        text = "Permanent account actions",
                        color = SettingsMuted,
                        fontSize = 11.sp
                    )
                }
            }

            Spacer(modifier = Modifier.height(13.dp))

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color(0xFF24151A))
                    .clickable { onDelete() }
                    .padding(
                        horizontal = 13.dp,
                        vertical = 12.dp
                    ),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    imageVector = Icons.Default.DeleteOutline,
                    contentDescription = null,
                    tint = SettingsDanger,
                    modifier = Modifier.size(20.dp)
                )

                Spacer(modifier = Modifier.width(9.dp))

                Text(
                    text = "Delete account",
                    color = SettingsDanger,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }
}

@Composable
private fun SurfaceCard(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(17.dp),
        color = SettingsSurface,
        border = androidx.compose.foundation.BorderStroke(
            1.dp,
            SettingsBorder
        )
    ) {
        Column(
            modifier = Modifier.padding(14.dp)
        ) {
            content()
        }
    }
}
