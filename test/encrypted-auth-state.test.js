import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { BufferJSON } from "baileys";
import { useEncryptedAuthState } from "../src/encrypted-auth-state.js";

test("encrypted auth records persist, hide plaintext, migrate legacy JSON, and delete keys", async () => {
  const previousKey = process.env.SESSION_ENCRYPTION_KEY;
  process.env.SESSION_ENCRYPTION_KEY = "a1".repeat(32);
  const folder = await mkdtemp(path.join(os.tmpdir(), "dmb-auth-test-"));

  try {
    const legacyValue = { legacyMarker: "migrate-this-secret" };
    await writeFile(
      path.join(folder, "creds.json"),
      JSON.stringify(legacyValue, BufferJSON.replacer),
      "utf8"
    );

    const auth = await useEncryptedAuthState(folder);
    assert.equal(auth.state.creds.legacyMarker, "migrate-this-secret");

    const migrated = await readFile(path.join(folder, "creds.json"), "utf8");
    assert.ok(migrated.startsWith("DMB1."));
    assert.ok(!migrated.includes("migrate-this-secret"));

    await auth.state.keys.set({
      session: {
        "test@s.whatsapp.net": {
          marker: "private-signal-key",
          bytes: Buffer.from("buffer-round-trip")
        }
      }
    });

    const keyFile = (await readdir(folder)).find((name) => name.startsWith("session-"));
    assert.ok(keyFile);
    const encryptedKey = await readFile(path.join(folder, keyFile), "utf8");
    assert.ok(encryptedKey.startsWith("DMB1."));
    assert.ok(!encryptedKey.includes("private-signal-key"));

    const reloaded = await useEncryptedAuthState(folder);
    const restored = await reloaded.state.keys.get("session", ["test@s.whatsapp.net"]);
    assert.equal(restored["test@s.whatsapp.net"].marker, "private-signal-key");
    assert.deepEqual(restored["test@s.whatsapp.net"].bytes, Buffer.from("buffer-round-trip"));

    await reloaded.state.keys.set({
      session: { "test@s.whatsapp.net": null }
    });
    const afterDelete = await reloaded.state.keys.get("session", ["test@s.whatsapp.net"]);
    assert.equal(afterDelete["test@s.whatsapp.net"], null);
  } finally {
    await rm(folder, { recursive: true, force: true });
    if (previousKey === undefined) delete process.env.SESSION_ENCRYPTION_KEY;
    else process.env.SESSION_ENCRYPTION_KEY = previousKey;
  }
});
