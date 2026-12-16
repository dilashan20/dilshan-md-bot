import { config, isOwner } from "./config.js";

const menuText = () => [
  "╭━━〔 🤖 " + config.botName + " 〕━━╮",
  "┃",
  "┃  .menu   - Show command menu",
  "┃  .ping   - Check bot response",
  "┃  .alive  - Check bot status",
  "┃  .owner  - Show bot owner",
  "┃  .about  - About this bot",
  "┃  .tagall - Mention group members (owner)",
  "┃",
  "╰━━━━━━━━━━━━━━━━━━━━╯",
  "_Use commands responsibly._"
].join("\n");

export async function handleCommand(sock, message, text, senderJid) {
  const [rawCommand, ...args] = text.trim().split(/\s+/);
  const command = rawCommand.toLowerCase();
  const chat = message.key.remoteJid;
  const sender = message.key.participant || message.key.remoteJid;

  switch (command) {
    case "menu":
    case "help":
      return sock.sendMessage(chat, { text: menuText() }, { quoted: message });
    case "ping":
      return sock.sendMessage(chat, { text: "🏓 Pong! DILSHAN MD BOT is responding." }, { quoted: message });
    case "alive":
      return sock.sendMessage(chat, {
        text: "✅ " + config.botName + " is online!\n⏱️ Uptime: " + Math.floor(process.uptime()) + " seconds"
      }, { quoted: message });
    case "owner":
      return sock.sendMessage(chat, {
        text: config.ownerNumber ? "👑 Bot Owner: @" + config.ownerNumber : "Owner number is not configured yet.",
        mentions: config.ownerNumber ? [config.ownerNumber + "@s.whatsapp.net"] : []
      }, { quoted: message });
    case "about":
      return sock.sendMessage(chat, {
        text: "🤖 " + config.botName + "\nVersion: 1.0.0\nPlatform: Node.js + Baileys\nMode: Multi-device\n\nUnofficial WhatsApp Web client. Use responsibly."
      }, { quoted: message });
    case "tagall": {
      if (!isOwner(sender)) {
        return sock.sendMessage(chat, { text: "⛔ This command is owner-only." }, { quoted: message });
      }
      if (!chat.endsWith("@g.us")) {
        return sock.sendMessage(chat, { text: "This command works in groups only." }, { quoted: message });
      }
      const metadata = await sock.groupMetadata(chat);
      const mentions = metadata.participants.map((member) => member.id);
      const announcement = args.join(" ") || "Attention everyone!";
      return sock.sendMessage(chat, {
        text: "📢 " + announcement + "\n\n" + mentions.map((jid) => "@" + jid.split("@")[0]).join(" "),
        mentions
      }, { quoted: message });
    }
    default:
      return null;
  }
}

export function extractMessageText(message) {
  const msg = message.message;
  if (!msg) return "";
  return msg.conversation ||
    msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption ||
    msg.videoMessage?.caption ||
    msg.documentMessage?.caption ||
    "";
}
