package com.bqsqwad.ai.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.AiFeature
import com.bqsqwad.ai.AiMode
import com.bqsqwad.ai.AI_FEATURES

@Composable
fun FeatureHub(
    activeMode: AiMode,
    onFeatureSelected: (AiFeature) -> Unit,
    onDismiss: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(
                start = 20.dp,
                end = 20.dp,
                bottom = 28.dp
            )
    ) {

        Text(
            "BQ Sqwad AI Features",
            modifier = Modifier.padding(
                top = 8.dp,
                bottom = 6.dp
            )
        )

        Text(
            "Choose an AI experience"
        )

        Spacer(
            modifier = Modifier.size(12.dp)
        )

        LazyColumn {
            items(
                AI_FEATURES,
                key = { it.id }
            ) { feature ->

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable {
                            onFeatureSelected(feature)
                        }
                        .padding(vertical = 14.dp),
                    verticalAlignment =
                        Alignment.CenterVertically
                ) {

                    Icon(
                        iconFor(feature.mode),
                        contentDescription = null,
                        modifier = Modifier.size(28.dp)
                    )

                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .padding(start = 14.dp)
                    ) {

                        Text(feature.title)

                        Text(
                            feature.description
                        )
                    }

                    if (
                        feature.mode == activeMode
                    ) {
                        Icon(
                            Icons.Default.CheckCircle,
                            contentDescription =
                                "Active"
                        )
                    }
                }
            }
        }
    }
}

private fun iconFor(
    mode: AiMode
) =
    when (mode) {
        AiMode.LIVE_VOICE ->
            Icons.Default.Mic

        AiMode.LIVE_CAMERA ->
            Icons.Default.CameraAlt

        AiMode.BUSINESS ->
            Icons.Default.Business

        AiMode.LEARNING ->
            Icons.Default.MenuBook

        AiMode.COMPANION ->
            Icons.Default.Groups

        AiMode.LIFEMATTERS ->
            Icons.Default.Star

        AiMode.TRUTHGUARD ->
            Icons.Default.Security

        AiMode.STUDIO ->
            Icons.Default.Videocam

        AiMode.FRONTIER ->
            Icons.Default.Settings

        else ->
            Icons.Default.Chat
    }
