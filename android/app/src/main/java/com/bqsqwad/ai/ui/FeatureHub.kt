package com.bqsqwad.ai.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.AiFeature
import com.bqsqwad.ai.AiMode
import com.bqsqwad.ai.Features

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FeatureHubSheet(
    activeMode: AiMode = AiMode.GENERAL,
    onDismiss: () -> Unit,
    onSelectFeature: (AiFeature) -> Unit
) {
    ModalBottomSheet(
        onDismissRequest = onDismiss
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(bottom = 24.dp)
        ) {

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(
                    modifier = Modifier.weight(1f)
                ) {
                    Text(
                        text = "BQ Sqwad AI",
                        style = MaterialTheme.typography.headlineSmall
                    )

                    Text(
                        text = "Explore AI Features",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }

                IconButton(
                    onClick = onDismiss
                ) {
                    Icon(
                        Icons.Default.Close,
                        contentDescription = "Close"
                    )
                }
            }

            Spacer(
                modifier = Modifier.height(12.dp)
            )

            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp),
                shape = RoundedCornerShape(18.dp),
                tonalElevation = 3.dp
            ) {
                Row(
                    modifier = Modifier.padding(16.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = iconFor(activeMode),
                        contentDescription = null
                    )

                    Spacer(
                        modifier = Modifier.padding(6.dp)
                    )

                    Column {
                        Text(
                            text = "Active mode",
                            style = MaterialTheme.typography.labelMedium
                        )

                        Text(
                            text = activeMode.label,
                            style = MaterialTheme.typography.titleMedium
                        )
                    }
                }
            }

            Spacer(
                modifier = Modifier.height(12.dp)
            )

            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                items(
                    items = Features.all,
                    key = { it.id }
                ) { feature ->

                    FeatureRow(
                        feature = feature,
                        selected = feature.mode == activeMode,
                        onClick = {
                            onSelectFeature(feature)
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun FeatureRow(
    feature: AiFeature,
    selected: Boolean,
    onClick: () -> Unit
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp)
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp),
        tonalElevation = if (selected) 3.dp else 0.dp
    ) {
        Row(
            modifier = Modifier.padding(15.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {

            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surfaceVariant
            ) {
                Icon(
                    imageVector = iconFor(feature.mode),
                    contentDescription = null,
                    modifier = Modifier.padding(11.dp)
                )
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 13.dp)
            ) {
                Text(
                    text = feature.name,
                    style = MaterialTheme.typography.titleMedium
                )

                Spacer(
                    modifier = Modifier.height(2.dp)
                )

                Text(
                    text = feature.description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }

    HorizontalDivider(
        modifier = Modifier.padding(horizontal = 28.dp)
    )
}

private fun iconFor(
    mode: AiMode
): ImageVector {
    return when (mode) {
        AiMode.GENERAL ->
            Icons.Default.AutoAwesome

        AiMode.LIVE_VOICE ->
            Icons.Default.Mic

        AiMode.LIVE_CAMERA ->
            Icons.Default.CameraAlt

        AiMode.BUSINESS ->
            Icons.Default.Storefront

        AiMode.STUDIO ->
            Icons.Default.VideoLibrary

        AiMode.LIFEMATTERS ->
            Icons.Default.AutoAwesome

        AiMode.LEARNING ->
            Icons.Default.MenuBook

        AiMode.COMPANION ->
            Icons.Default.Person

        AiMode.FRONTIER ->
            Icons.Default.Psychology

        AiMode.TRUTHGUARD ->
            Icons.Default.Security
    }
}
