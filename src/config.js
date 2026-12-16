import "dotenv/config";

export const config = {
  botName: process.env.BOT_NAME || "DILSHAN MD BOT",
  prefix: process.env.PREFIX || ".",
  ownerNumber: (process.env.OWNER_NUMBER || "").replace(/[^0-9]/g, ""),
  port: Number.parseInt(process.env.PORT || "3000", 10)
};

export function isOwner(jid = "") {
  if (!config.ownerNumber) return false;
  return jid.split("@")[0].split(":")[0] === config.ownerNumber;
}
