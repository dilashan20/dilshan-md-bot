import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { BufferJSON, initAuthCreds, proto } from "baileys";

const FORMAT_VERSION = "DMB1";
const locks = new Map();

function getEncryptionKey() {
  const value = process.env.SESSION_ENCRYPTION_KEY || "";
  if (!/^[a-f0-9]{64}$/i.test(value)) {
    throw new Error("SESSION_ENCRYPTION_KEY must be exactly 64 hexadecimal characters (32 bytes).");
  }
  return Buffer.from(value, "hex");
}

function withFileLock(filePath, task) {
  const previous = locks.get(filePath) || Promise.resolve();
  const current = previous.catch(() => {}).then(task);
  locks.set(filePath, current);
  return current.finally(() => {
    if (locks.get(filePath) === current) locks.delete(filePath);
  });
}

function safeFileName(name) {
  const safe = String(name).replace(/\\/g, "__").replace(/:/g, "-");
  if (!safe || safe.includes("..") || path.basename(safe) !== safe) {
    throw new Error("Invalid authentication record name.");
  }
  return safe;
}

function encrypt(plainText, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [FORMAT_VERSION, iv.toString("base64"), tag.toString("base64"), ciphertext.toString("base64")].join(".");
}

function decrypt(payload, key) {
  const [version, ivText, tagText, ciphertextText, extra] = payload.split(".");
  if (version !== FORMAT_VERSION || !ivText || !tagText || !ciphertextText || extra !== undefined) {
    throw new Error("Unsupported or damaged encrypted authentication record.");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64"));
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextText, "base64")),
    decipher.final()
  ]).toString("utf8");
}

export async function useEncryptedAuthState(folder) {
  const key = getEncryptionKey();
  await mkdir(folder, { recursive: true, mode: 0o700 });

  const filePathFor = (name) => path.join(folder, safeFileName(name));

  const persistEncrypted = async (filePath, value) => {
    const json = JSON.stringify(value, BufferJSON.replacer);
    const encrypted = encrypt(json, key);
    const temporaryPath = filePath + "." + randomBytes(8).toString("hex") + ".tmp";
    try {
      await writeFile(temporaryPath, encrypted, { encoding: "utf8", mode: 0o600, flag: "wx" });
      await rename(temporaryPath, filePath);
    } finally {
      await rm(temporaryPath, { force: true }).catch(() => {});
    }
  };

  const readData = async (name) => {
    const filePath = filePathFor(name);
    return withFileLock(filePath, async () => {
      let payload;
      try {
        payload = await readFile(filePath, "utf8");
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
      if (payload.startsWith(FORMAT_VERSION + ".")) {
        return JSON.parse(decrypt(payload, key), BufferJSON.reviver);
      }
      // Migrate valid legacy Baileys JSON records to encrypted storage on first read.
      let legacyValue;
      try {
        legacyValue = JSON.parse(payload, BufferJSON.reviver);
      } catch {
        throw new Error("Authentication record is neither valid encrypted data nor valid legacy JSON.");
      }
      await persistEncrypted(filePath, legacyValue);
      return legacyValue;
    });
  };

  const writeData = async (value, name) => {
    const filePath = filePathFor(name);
    return withFileLock(filePath, () => persistEncrypted(filePath, value));
  };

  const deleteData = async (name) => {
    const filePath = filePathFor(name);
    return withFileLock(filePath, async () => {
      await rm(filePath, { force: true });
    });
  };

  const creds = (await readData("creds.json")) || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const entries = await Promise.all(ids.map(async (id) => [id, await readData(type + "-" + id + ".json")]));
          const data = {};
          for (const [id, value] of entries) {
            data[id] = type === "app-state-sync-key" && value
              ? proto.Message.AppStateSyncKeyData.create(value)
              : value;
          }
          return data;
        },
        set: async (data) => {
          const tasks = [];
          for (const category in data) {
            for (const id in data[category]) {
              const value = data[category][id];
              const name = category + "-" + id + ".json";
              tasks.push(value == null ? deleteData(name) : writeData(value, name));
            }
          }
          await Promise.all(tasks);
        }
      }
    },
    saveCreds: async () => writeData(creds, "creds.json")
  };
}
