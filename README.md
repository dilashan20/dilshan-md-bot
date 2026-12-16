# DILSHAN MD BOT

A public multi-user WhatsApp QR web panel built with Node.js and Baileys.

## V2.0 — Public QR platform

- No account registration or login.
- Every browser receives a separate anonymous session.
- Each session generates and displays its own WhatsApp pairing QR.
- WhatsApp connections, authentication files, and commands are isolated by session.
- Dashboard shows connection status and provides disconnect controls.
- Commands: `.menu`, `.ping`, `.alive`, `.owner`, `.about`, and owner-only `.tagall`.

## How users connect

1. Open the website.
2. Press **Generate QR**.
3. In WhatsApp, open **Linked devices → Link a device**.
4. Scan the QR displayed in that browser.
5. Keep the browser profile private. Its secure session cookie identifies that browser's bot session.

No login means there is no account recovery. If a browser's cookies are cleared or the browser profile is lost, that anonymous dashboard session cannot be recovered. The WhatsApp linked device can be removed from WhatsApp's Linked devices settings.

## Requirements

- Node.js 20 or newer
- A host that can run a persistent Node.js process
- Persistent disk storage for the `.sessions` directory
- HTTPS in production (required for secure cookies)

## Local setup

1. Download this repository.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env` if you need custom settings.
4. In PowerShell, generate a random 32-byte key:
   ```powershell
   $bytes = New-Object byte[] 32
   [Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
   [Convert]::ToHexString($bytes).ToLower()
   ```
5. Put the generated 64-character value in `SESSION_ENCRYPTION_KEY` in your private `.env` file or hosting secrets.
6. Start the server with `npm start`.
7. Open `http://localhost:3000` in a browser.

## Environment variables

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Web server port |
| `BOT_NAME` | `DILSHAN MD BOT` | Bot display name |
| `PREFIX` | `.` | WhatsApp command prefix |
| `SESSION_DIR` | `.sessions` | Private session storage directory |
| `MAX_SESSIONS` | `100` | Maximum in-memory browser sessions |
| `SESSION_ENCRYPTION_KEY` | Required | 64-character hex key used for AES-256-GCM auth encryption |

## Commands

| Command | Description |
| --- | --- |
| `.menu` | Show command menu |
| `.ping` | Check response |
| `.alive` | Check bot status |
| `.owner` | Show the owner of that connected WhatsApp account |
| `.about` | Show bot information |
| `.tagall` | Mention group members (only the linked account owner) |

## Deployment notes

- GitHub stores the source code; it does not run the WhatsApp bot server. Deploy this Node.js app to a host that supports persistent processes and persistent disk.
- Set the start command to `npm start`.
- Set `NODE_ENV=production` so the session cookie uses the `Secure` flag. Serve the site over HTTPS.
- Mount persistent storage for `.sessions`. If the host loses this directory, users will need to pair their WhatsApp accounts again.
- Browser sessions are identified by a random 256-bit ID in an HttpOnly, SameSite=Strict cookie. In production the cookie is marked Secure and the site must use HTTPS. Treat browser profiles and cookies as credentials.
- State-changing API requests require a matching same-origin Origin header, reject cross-site Fetch Metadata, and require JSON content type.
- The server applies a basic per-IP new-session rate limit, a configurable in-memory session cap, security headers, and idle cleanup for inactive unconnected sessions.
- Session metadata and live sockets are held in server memory. After a process restart, users must reopen the page; the server can reload their pairing credentials from persistent `.sessions` storage when they press Generate QR.
- WhatsApp credentials and Signal keys are stored as individual AES-256-GCM encrypted records. The encryption key is supplied through `SESSION_ENCRYPTION_KEY`, never stored in the repository. Keep a secure backup of this key: losing it makes existing WhatsApp sessions unrecoverable. Rotating it requires a deliberate re-encryption migration; do not simply replace it.
- The current rate limiter and session cap are process-local, not distributed. They are not sufficient protection for a horizontally scaled or high-traffic public service. Run one application instance until a shared session store and distributed limits are implemented.
- Free hosts may sleep, restart, or lack persistent storage. Do not assume 24/7 availability without checking the provider's limits.

## Security and responsible use

This is an early public beta foundation, not a hardened commercial multi-tenant service. Do not invite large numbers of users or connect a primary WhatsApp account until persistent shared limits, monitoring, and deployment security have been added and tested.

- Never commit `.env`, `.sessions/`, QR codes, or WhatsApp credentials.
- Use a separate WhatsApp number where possible.
- Do not use this service for spam, unsolicited bulk messaging, harassment, or privacy-invasive activity.
- Do not run the same WhatsApp session in two server instances.
- WhatsApp may restrict accounts that violate its terms or misuse automated messaging.

## Important notice

Baileys is an unofficial WhatsApp Web client library. This project is not affiliated with or endorsed by WhatsApp. Use it responsibly and at your own risk.
