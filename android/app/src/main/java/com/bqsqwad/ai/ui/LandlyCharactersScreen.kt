package com.bqsqwad.ai.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Card
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

private data class LandlyCharacter(
    val heroName: String,
    val realName: String,
    val role: String,
    val palette: String,
    val powers: List<String>,
    val biography: String
)

private val landlyCharacters = listOf(
    LandlyCharacter(
        "Ziking", "Isaac Umogane", "Leader", "Blue-black",
        listOf("Leadership", "Tactical thinking", "Team coordination"),
        "The central leader of the BQ Sqwad team, guiding the heroes through Landly City missions and productions. Also known as Uncle James in the universe."
    ),
    LandlyCharacter(
        "Star", "Esther Umogane", "Flying hero", "Pink-red",
        listOf("Flight", "Pink-red laser energy"),
        "A fast-moving flying hero whose aerial ability and laser energy make her a powerful force in Landly City."
    ),
    LandlyCharacter(
        "Ella", "Emmanuella Umogane", "Controller", "Sky-blue",
        listOf("Control abilities", "Tactical support"),
        "A strategic controller who helps the Sqwad manage situations and coordinate missions."
    ),
    LandlyCharacter(
        "EP", "Ephraim Umogane", "Flash-speed hero", "Electric blue",
        listOf("Super speed", "Electric energy"),
        "A speed-focused hero who brings electric-blue energy and rapid movement to Landly City missions."
    ),
    LandlyCharacter(
        "Goodshina", "Goodness Umogane", "Stealth hero", "Yellow-black",
        listOf("Invisibility", "Stealth"),
        "A stealth specialist who can disappear and move unseen when the Sqwad needs a quiet approach."
    )
)

@Composable
fun LandlyCharactersScreen(onBack: () -> Unit) {
    Column(modifier = Modifier.fillMaxSize()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            IconButton(onClick = onBack) {
                Icon(Icons.Default.ArrowBack, contentDescription = "Back")
            }
            Column {
                Text("Landly City", style = MaterialTheme.typography.titleLarge)
                Text("BQ Sqwad Heroes", style = MaterialTheme.typography.bodySmall)
            }
        }

        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                Text(
                    "Meet the Sqwad",
                    style = MaterialTheme.typography.headlineMedium,
                    modifier = Modifier.padding(top = 8.dp)
                )
                Text(
                    "The canonical Landly City character roster, carried into BQ Sqwad AI.",
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(top = 4.dp, bottom = 8.dp)
                )
            }
            items(landlyCharacters, key = { it.heroName }) { character ->
                CharacterCard(character)
            }
            item { Spacer(modifier = Modifier.height(24.dp)) }
        }
    }
}

@Composable
private fun CharacterCard(character: LandlyCharacter) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Default.Star, contentDescription = null)
                Spacer(modifier = Modifier.width(10.dp))
                Column {
                    Text(character.heroName, style = MaterialTheme.typography.titleLarge)
                    Text("${character.realName} · ${character.role}", style = MaterialTheme.typography.bodySmall)
                }
            }
            Spacer(modifier = Modifier.height(12.dp))
            Text("Style: ${character.palette}", style = MaterialTheme.typography.labelMedium)
            Spacer(modifier = Modifier.height(6.dp))
            Text(character.biography, style = MaterialTheme.typography.bodyMedium)
            Spacer(modifier = Modifier.height(10.dp))
            Text("Abilities: ${character.powers.joinToString(" • ")}", style = MaterialTheme.typography.bodySmall)
        }
    }
}
