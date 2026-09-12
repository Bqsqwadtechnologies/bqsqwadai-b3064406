package com.bqsqwad.ai.ui

import android.app.Activity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.Auth
import kotlinx.coroutines.launch

/**
 * Sign in / create account. Uses the same BQ Sqwad AI accounts as the website:
 * an account made here works on bqsqwadai.com and the other way round.
 *
 * `onSignedIn` is only a hint for the caller; the real source of truth is the
 * Firebase auth listener in MainActivity, so the app can never bounce back here
 * after a successful sign-in.
 */
@Composable
fun AuthScreen(onSignedIn: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var creating by remember { mutableStateOf(false) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }

    val googleClient = remember { Auth.googleClient(context) }

    val googleLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        if (result.resultCode != Activity.RESULT_OK && result.data == null) {
            // Chooser dismissed with Back: no error, just stop the spinner.
            busy = false
            return@rememberLauncherForActivityResult
        }
        scope.launch {
            runCatching { Auth.completeGoogle(result.data) }
                .onSuccess { busy = false; onSignedIn() }
                .onFailure { failure ->
                    busy = false
                    message = if (failure is Auth.Cancelled) null else Auth.message(failure)
                }
        }
    }

    Surface(color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(24.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text("BQ Sqwad AI", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(6.dp))
            Text(
                "The AI That Grows With You",
                color = MaterialTheme.colorScheme.primary,
                style = MaterialTheme.typography.bodySmall,
            )
            Spacer(Modifier.height(10.dp))
            Text(
                if (creating) "Create your account" else "Welcome back",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Spacer(Modifier.height(24.dp))

            OutlinedTextField(
                value = email,
                onValueChange = { email = it },
                label = { Text("Email") },
                singleLine = true,
                enabled = !busy,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = password,
                onValueChange = { password = it },
                label = { Text("Password") },
                singleLine = true,
                enabled = !busy,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                modifier = Modifier.fillMaxWidth(),
            )

            message?.let {
                Spacer(Modifier.height(12.dp))
                Text(it, color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
            }

            Spacer(Modifier.height(20.dp))
            Button(
                onClick = {
                    if (email.isBlank() || password.length < 6) {
                        message = "Enter your email and a password of at least 6 characters."
                        return@Button
                    }
                    busy = true
                    message = null
                    scope.launch {
                        runCatching {
                            if (creating) Auth.createWithEmail(email, password)
                            else Auth.signInWithEmail(email, password)
                        }
                            .onSuccess { busy = false; onSignedIn() }
                            .onFailure { busy = false; message = Auth.message(it) }
                    }
                },
                enabled = !busy,
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) {
                if (busy) CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                else Text(if (creating) "Create account" else "Sign in")
            }

            Spacer(Modifier.height(12.dp))
            OutlinedButton(
                onClick = {
                    val client = googleClient
                    if (client == null) {
                        message = "Google sign-in is not set up for this app build yet. Use your email and password for now."
                        return@OutlinedButton
                    }
                    busy = true
                    message = null
                    // Clear any cached chooser state so the account list always shows.
                    client.signOut().addOnCompleteListener {
                        googleLauncher.launch(client.signInIntent)
                    }
                },
                enabled = !busy,
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) { Text("Continue with Google") }

            Spacer(Modifier.height(16.dp))
            TextButton(onClick = { creating = !creating; message = null }, enabled = !busy) {
                Text(if (creating) "I already have an account" else "Create a new account")
            }
            if (!creating) {
                TextButton(
                    enabled = !busy,
                    onClick = {
                        if (email.isBlank()) {
                            message = "Enter your email first, then tap reset."
                            return@TextButton
                        }
                        scope.launch {
                            runCatching { Auth.sendPasswordReset(email) }
                                .onSuccess { message = "Password reset email sent." }
                                .onFailure { message = Auth.message(it) }
                        }
                    },
                ) { Text("Forgot password") }
            }
        }
    }
}
