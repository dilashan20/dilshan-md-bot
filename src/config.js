import "dotenv/config";

export const config = {
  botName: process.env.BOT_NAME || "DILSHAN MD BOT",
  prefix: process.env.PREFIX || ".",
  port: Number.parseInt(process.env.PORT || "3000", 10),
  sessionDir: process.env.SESSION_DIR || ".sessions",
  maxSessions: Number.parseInt(process.env.MAX_SESSIONS || "100", 10)
};