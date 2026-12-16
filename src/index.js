import makeWASocket, {
  Browsers,
  DisconnectReason,
  makeCacheableSignalKeyStore
} from "baileys";
import pino from "pino";
import QRCode from "qrcode";
import http from "node:http";
import path from "node:path";
import { mkdir, readFile, rm } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { extractMessageText, handleCommand } from "./commands.js";
import { useEncryptedAuthState } from "./encrypted-auth-state.js";

const logger = pino({ level: process.env.LOG_LEVEL || "silent" });
const rootDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(rootDir, "../public");
const sessions = new Map();
const ipWindows = new Map();
const SESSION_IDLE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 60 * 1000;

function sendJson(response, status, data, extraHeaders = {}) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "same-origin",
    "x-frame-options": "DENY",
    "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
    ...extraHeaders
  });
  response.end(JSON.stringify(data));
}

function readCookie(request, name) {
  const raw = request.headers.cookie || "";
  const item = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(name + "="));
  if (!item) return "";
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ""; }
}

function validSessionId(value) {
  return /^[a-f0-9]{64}$/.test(value);
}

function clientIp(request) {
  return request.socket.remoteAddress || "unknown";
}

function rateAllowed(request) {
  const ip = clientIp(request);
  const now = Date.now();
  const current = ipWindows.get(ip);
  if (!current || now - current.startedAt > RATE_WINDOW_MS) {
    ipWindows.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  current.count += 1;
  return current.count <= 12;
}

function getSession(id) {
  let session = sessions.get(id);
  if (!session) {
    session = {
      id,
      createdAt: Date.now(),
      status: "idle",
      qr: null,
      phone: null,
      error: null,
      socket: null,
      startPromise: null,
      reconnectTimer: null,
      closing: false,
      lastActivity: Date.now()
    };
    sessions.set(id, session);
  }
  session.lastActivity = Date.now();
  return session;
}

function publicState(session) {
  return {
    status: session.status,
    qr: session.qr,
    phone: session.phone,
    error: session.error
  };
}

async function startUserBot(session) {
  if (session.startPromise) return session.startPromise;
  if (session.socket && ["connecting", "qr", "connected"].includes(session.status)) {
    return;
  }

  session.startPromise = (async () => {
    session.closing = false;
    session.status = "connecting";
    session.qr = null;
    session.error = null;

    const authPath = path.resolve(config.sessionDir, session.id);
    await mkdir(authPath, { recursive: true });
    const { state, saveCreds } = await useEncryptedAuthState(authPath);

    const sock = makeWASocket({
      auth: {
        creds: state.creds,
        keys: makeCacheableSignalKeyStore(state.keys, logger)
      },
      logger,
      browser: Browsers.macOS(config.botName),
      markOnlineOnConnect: false,
      syncFullHistory: false
    });
    session.socket = sock;

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
      if (session.socket !== sock) return;
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        try {
          session.qr = await QRCode.toDataURL(qr, {
            errorCorrectionLevel: "M",
            margin: 2,
            width: 320
          });
          session.status = "qr";
          session.error = null;
        } catch (error) {
          session.error = "Could not create the QR code.";
        }
      }

      if (connection === "open") {
        session.status = "connected";
        session.qr = null;
        session.error = null;
        session.phone = sock.user?.id?.split("@")[0]?.split(":")[0] || null;
        console.log("A browser session connected to WhatsApp.");
      }

      if (connection === "close") {
        if (session.closing) {
          session.status = "idle";
          session.socket = null;
          return;
        }
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        session.socket = null;
        session.qr = null;

        if (statusCode === DisconnectReason.loggedOut) {
          session.status = "logged_out";
          session.error = "WhatsApp logged this device out. Disconnect and pair again.";
          return;
        }

        session.status = "reconnecting";
        if (!session.reconnectTimer) {
          session.reconnectTimer = setTimeout(() => {
            session.reconnectTimer = null;
            startUserBot(session).catch((error) => {
              session.status = "error";
              session.error = "Could not reconnect. Please try again.";
              console.error("Session reconnect failed:", error);
            });
          }, 5000);
        }
      }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (session.socket !== sock || type !== "notify") return;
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
  })();

  try {
    await session.startPromise;
  } catch (error) {
    session.status = "error";
    session.socket = null;
    session.qr = null;
    session.error = "Could not start the WhatsApp connection. Please try again.";
    throw error;
  } finally {
    session.startPromise = null;
  }
}

async function disconnectSession(session) {
  if (session.startPromise) {
    try { await session.startPromise; } catch {}
  }
  if (session.reconnectTimer) clearTimeout(session.reconnectTimer);
  session.reconnectTimer = null;
  session.closing = true;
  const sock = session.socket;
  session.socket = null;
  session.qr = null;
  session.phone = null;
  session.status = "idle";
  session.error = null;

  if (sock) {
    try {
      await sock.logout();
    } catch {
      try { sock.end(undefined); } catch {}
    }
  }

  await rm(path.resolve(config.sessionDir, session.id), { recursive: true, force: true });
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url || "/", "http://localhost");
    const method = request.method || "GET";

    if (url.pathname === "/health" || url.pathname === "/api/health") {
      return sendJson(response, 200, {
        name: config.botName,
        status: "running",
        activeSessions: [...sessions.values()].filter((item) => item.status === "connected").length,
        uptime: Math.floor(process.uptime())
      });
    }

    if (url.pathname === "/api/session" && method === "GET") {
      let id = readCookie(request, "dmb_session");
      if (!validSessionId(id)) {
        if (!rateAllowed(request)) {
          return sendJson(response, 429, { error: "Too many new sessions from this connection. Try again later." });
        }
        if (sessions.size >= config.maxSessions) {
          return sendJson(response, 503, { error: "The service is currently full. Please try again later." });
        }
        id = randomBytes(32).toString("hex");
      }
      if (!sessions.has(id) && sessions.size >= config.maxSessions) {
        return sendJson(response, 503, { error: "The service is currently full. Please try again later." });
      }
      const session = getSession(id);
      const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
      return sendJson(response, 200, { name: config.botName, ...publicState(session) }, {
        "set-cookie": "dmb_session=" + id + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000" + secure
      });
    }

    if (url.pathname.startsWith("/api/")) {
      const id = readCookie(request, "dmb_session");
      if (!validSessionId(id) || !sessions.has(id)) {
        return sendJson(response, 401, { error: "Browser session not found. Reload this page." });
      }
      const session = getSession(id);

      if (url.pathname === "/api/status" && method === "GET") {
        return sendJson(response, 200, publicState(session));
      }

      if (method === "POST") {
        const originHeader = request.headers.origin;
        let originHost = "";
        try { originHost = originHeader ? new URL(originHeader).host : ""; } catch {}
        if (!originHost || originHost !== request.headers.host) {
          return sendJson(response, 403, { error: "A same-origin request is required." });
        }
        if (request.headers["sec-fetch-site"] === "cross-site") {
          return sendJson(response, 403, { error: "Cross-site request blocked." });
        }
        if (!String(request.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
          return sendJson(response, 415, { error: "Content-Type must be application/json." });
        }
      }

      if (url.pathname === "/api/connect" && method === "POST") {
        if (session.status === "logged_out") {
          await rm(path.resolve(config.sessionDir, session.id), { recursive: true, force: true });
          session.status = "idle";
          session.error = null;
        }
        if (!["connecting", "qr", "connected", "reconnecting"].includes(session.status)) {
          await startUserBot(session);
        }
        return sendJson(response, 200, publicState(session));
      }

      if (url.pathname === "/api/disconnect" && method === "POST") {
        await disconnectSession(session);
        return sendJson(response, 200, publicState(session));
      }

      return sendJson(response, 404, { error: "API route not found." });
    }

    if (method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      const html = await readFile(path.join(publicDir, "index.html"));
      response.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-cache",
        "x-content-type-options": "nosniff",
        "referrer-policy": "same-origin",
        "x-frame-options": "DENY",
        "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
      });
      return response.end(html);
    }

    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
  } catch (error) {
    console.error("HTTP request error:", error);
    if (!response.headersSent) sendJson(response, 500, { error: "Internal server error." });
    else response.end();
  }
});

await mkdir(config.sessionDir, { recursive: true });

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (session.status === "connected" || now - session.lastActivity < SESSION_IDLE_TTL_MS) continue;
    if (session.reconnectTimer) clearTimeout(session.reconnectTimer);
    session.reconnectTimer = null;
    session.closing = true;
    try { session.socket?.end(undefined); } catch {}
    session.socket = null;
    session.qr = null;
    sessions.delete(id);
  }
  for (const [ip, window] of ipWindows) {
    if (now - window.startedAt > RATE_WINDOW_MS) ipWindows.delete(ip);
  }
}, 10 * 60 * 1000);
cleanupTimer.unref();

server.listen(config.port, "0.0.0.0", () => {
  console.log(config.botName + " web panel listening on port " + config.port);
});

process.on("SIGINT", () => {
  clearInterval(cleanupTimer);
  for (const session of sessions.values()) {
    if (session.reconnectTimer) clearTimeout(session.reconnectTimer);
    try { session.socket?.end(undefined); } catch {}
  }
  server.close(() => process.exit(0));
});
