# DILSHAN MD BOT

A WhatsApp multi-device bot built with Node.js and Baileys.

## V1.0 features

- QR-code WhatsApp pairing
- Public commands: `.menu`, `.ping`, `.alive`, `.owner`, `.about`
- Owner-only group command: `.tagall`
- HTTP health endpoint at `/health`
- Foundation for local and cloud deployment

## Requirements

- Node.js 20 or newer
- A separate WhatsApp number is recommended for the bot
- A computer or cloud service that can keep the Node.js process running

## Local setup

1. Download this repository.
2. Install dependencies using `npm install`.
3. Copy `.env.example` to `.env`.
4. Set `OWNER_NUMBER` to your WhatsApp number, digits only, including country code.
5. Start the bot using `npm start`.
6. Scan the QR code using WhatsApp > Linked devices > Link a device.

## Commands

| Command | Description |
| --- | --- |
| `.menu` | Show command menu |
| `.ping` | Check response |
| `.alive` | Check bot status |
| `.owner` | Show configured owner |
| `.about` | Show bot information |
| `.tagall` | Mention group members (owner only) |

## Security

- Never commit `.env`, `.auth/`, session files, or QR/session credentials.
- Keep the bot's WhatsApp session private.
- Do not use the bot for spam, unsolicited bulk messaging, harassment, or privacy-invasive activity.
- Use a separate WhatsApp number where possible.
- Do not run the same WhatsApp session on the PC and cloud at the same time.

## Cloud deployment notes

Set the start command to `npm start` and configure environment variables in your hosting provider. The host must provide persistent storage for the `.auth` directory; otherwise the bot may require QR pairing again after restarts or redeploys.

Free hosting plans may sleep, restart, or lack persistent storage. Check the provider's current limits before relying on it for 24/7 operation.

## Important notice

This project uses Baileys, an unofficial WhatsApp Web client library. It is not affiliated with or endorsed by WhatsApp. Use it responsibly and at your own risk. WhatsApp may restrict accounts that violate its terms or abuse messaging features.
