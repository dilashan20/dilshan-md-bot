import makeWASocket, {
  Browsers,
  DisconnectReason,
  useMultiFileAuthState
} from "baileys";
import pino from "pino";
import qrcode from "qrcode-terminal";
import http from "node:http";
import { config } from "./config.js";
import { extractMessageText, handleCommand } from "./commands.js";

const logger = pino({ level: process.env.LOG_LEVEL || "silent" });

const server = http.createServer((request, response) => {
  if (request.url === "/health" || request.url === "/") {
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({
      name: config.botName,
      status: "running",
      uptime: Math.floor(process.uptime())
    }));
    return;
  }
  response.writeHead(404);
  response.end("Not found");
});

server.listen(config.port, "0.0.0.0", () => {
  console.log("Health server listening on port " + config.port);
});

let reconnecting = false;

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState(".auth");
  const sock = makeWASocket({
    auth: state,
    logger,
    browser: Browsers.macOS("DILSHAN MD BOT"),
    markOnlineOnConnect: false,
    syncFullHistory: false
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      console.log("\nScan this QR code with WhatsApp > Linked devices:\n");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "open") {
      reconnecting = false;
      console.log(config.botName + " connected successfully.");
    }
    if (connection === "close") {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        console.error("WhatsApp session logged out. Remove .auth and pair again.");
        return;
      }
      if (!reconnecting) {
        reconnecting = true;
        console.log("Connection closed. Reconnecting in 5 seconds...");
        setTimeout(() => {
          reconnecting = false;
          startBot().catch((error) => console.error("Reconnect failed:", error));
        }, 5000);
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    if (type !== "notify") return;
    for (const message of messages) {
      if (!message.message || message.key.fromMe) continue;
      const chat = message.key.remoteJid || "";
      if (chat === "status@broadcast" || chat.endsWith("@newsletter")) continue;
      const body = extractMessageText(message).trim();
      if (!body.startsWith(config.prefix)) continue;
      const senderJid = message.key.participant || chat;
      const commandText = body.slice(config.prefix.length).trim();
      if (!commandText) continue;
      try {
        await handleCommand(sock, message, commandText, senderJid);
      } catch (error) {
        console.error("Command error:", error);
        await sock.sendMessage(chat, {
          text: "Something went wrong while running that command."
        }, { quoted: message });
      }
    }
  });
}

startBot().catch((error) => {
  console.error("Failed to start " + config.botName + ":", error);
  process.exitCode = 1;
});

process.on("SIGINT", () => {
  console.log("\nStopping bot...");
  server.close(() => process.exit(0));
});
