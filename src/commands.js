import { config } from "./config.js";

const numberFromJid = (jid = "") => jid.split("@")[0].split(":")[0];

const menuText = () => [
  "╭━━〔 🤖 " + config.botName + " 〕━━╮",
  "┃",
  "┃  .menu   - Show command menu",
  "┃  .ping   - Check bot response",
  "┃  .alive  - Check bot status",
  "┃  .owner  - Show bot owner",
  "┃  .about  - About this bot",
  "┃  .tagall - Mention group members (your account)",
  "┃",
  "╰━━━━━━━━━━━━━━━━━━━━╯",
  "_Use commands responsibly._"
].join("\n");

export async function handleCommand(sock, message, text, senderJid) {
  const [rawCommand, ...args] = text.trim().split(/\s+/);
  const command = rawCommand.toLowerCase();
  const chat = message.key.remoteJid;
  const ownerJid = sock.user?.id || "";
  const ownerNumber = numberFromJid(ownerJid);
  const senderNumber = numberFromJid(senderJid);
  const isOwner = Boolean(ownerNumber && senderNumber === ownerNumber);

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
        text: ownerNumber ? "👑 Bot Owner: @" + ownerNumber : "Owner number is unavailable.",
        mentions: ownerNumber ? [ownerJid] : []
      }, { quoted: message });
    case "about":
      return sock.sendMessage(chat, {
        text: "🤖 " + config.botName + "\nVersion: 2.0.0\nPlatform: Node.js + Baileys\nMode: Public multi-user QR\n\nUnofficial WhatsApp Web client. Use responsibly."
      }, { quoted: message });
    case "tagall": {
      if (!isOwner) {
        return sock.sendMessage(chat, { text: "⛔ This command is available only to the owner of this connected bot." }, { quoted: message });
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