import "dotenv/config";

if (!/^[a-f0-9]{64}$/i.test(process.env.SESSION_ENCRYPTION_KEY || "")) {
  throw new Error("SESSION_ENCRYPTION_KEY is required and must be 64 hexadecimal characters (32 bytes).");
}

function positiveInteger(value, fallback, maximum) {
  const parsed = Number.parseInt(value || "", 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) return fallback;
  return parsed;
}

export const config = {
  botName: process.env.BOT_NAME || "DILSHAN MD BOT",
  prefix: process.env.PREFIX || ".",
  port: positiveInteger(process.env.PORT, 3000, 65535),
  sessionDir: process.env.SESSION_DIR || ".sessions",
  maxSessions: positiveInteger(process.env.MAX_SESSIONS, 100, 10000)
};
