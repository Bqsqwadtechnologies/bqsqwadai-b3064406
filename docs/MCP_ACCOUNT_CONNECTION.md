# BQ Sqwad AI MCP account connection

## Endpoint

`https://bqsqwadai.com/mcp`

The MCP resource verifies Firebase ID-token signatures, the Firebase project issuer and audience, token expiry, and the existence/status of the corresponding `users/{uid}` account before dispatching a tool.

## Connect a BQ account

1. Sign in to BQ Sqwad AI.
2. Open **Settings → Connectors**.
3. Under **Connect a BQ account to an AI agent**, generate a temporary connection token.
4. In an MCP client that supports a manually supplied bearer token, set the server URL to the endpoint above and set the HTTP authorization header to `Bearer <token>`.
5. Generate a fresh token when the old one expires. Firebase ID tokens normally expire after about one hour.

Treat the token like a password. Do not put it in source control, screenshots, public prompts, or shared configuration. Revoke access by signing out/revoking the Firebase session or disabling the BQ account.

## Current scope and protocol limitation

The current MCP tool list exposes the public BQ catalog only. It does not expose private chats, memories, credits, payment records, or business data. The server still requires a valid BQ account token before any tool can be called.

This is a Firebase bearer-token connection for MCP clients that allow manual authorization headers. Firebase Authentication is not itself an OAuth authorization-code server, so this implementation does **not** claim to provide an interactive OAuth authorization-code + PKCE flow. Do not configure an MCP client to expect automatic OAuth login against Firebase; use the temporary bearer token flow above. A future interactive OAuth flow needs a dedicated authorization server, consent/PKCE handling, refresh-token rotation, and revocation storage.

## Adding future private tools

Every private tool must derive the user identity only from the verified MCP context (the server-created app context), never from tool arguments. Every Firestore read/write must be scoped to that UID and enforce the user's existing plan, permissions, and credit rules. Do not add cross-account admin tools to the ordinary user MCP server.
