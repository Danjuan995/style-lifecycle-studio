import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = path.resolve(import.meta.dirname, "..");
const PLAIN_PATH = path.join(ROOT, "data", "tmp_snapshot_plain.json");
const OUT_DIR = path.join(ROOT, "frontend", "public");
const OUT_PATH = path.join(OUT_DIR, "snapshot.enc.json");

const passcode = process.env.SNAPSHOT_PASSCODE;
if (!passcode || passcode.length < 6) {
  console.error("ERROR: Please set SNAPSHOT_PASSCODE env var (min 6 chars).");
  process.exit(1);
}

if (!fs.existsSync(PLAIN_PATH)) {
  console.error("ERROR: Plaintext snapshot not found at", PLAIN_PATH);
  process.exit(1);
}

const plainBuf = fs.readFileSync(PLAIN_PATH);
const gzBuf = zlib.gzipSync(plainBuf, { level: 9 });

const salt = crypto.randomBytes(16);
const iv = crypto.randomBytes(12);
const iterations = 200000;
const key = crypto.pbkdf2Sync(passcode, salt, iterations, 32, "sha256");

const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
const encrypted = Buffer.concat([cipher.update(gzBuf), cipher.final()]);
const authTag = cipher.getAuthTag();
// Web Crypto AES-GCM expects ciphertext || authTag (last 16 bytes)
const combined = Buffer.concat([encrypted, authTag]);

const envelope = {
  v: 1,
  alg: "AES-256-GCM",
  kdf: "PBKDF2-SHA256",
  iterations,
  compressed: "gzip",
  salt: salt.toString("base64"),
  iv: iv.toString("base64"),
  data: combined.toString("base64"),
  generated_at: new Date().toISOString(),
};

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(envelope), "utf-8");

// Remove plaintext temporary snapshot immediately so it can never be accidentally committed
fs.unlinkSync(PLAIN_PATH);

console.log(
  `Encrypted snapshot written to ${OUT_PATH}: plain=${(plainBuf.length / 1024).toFixed(1)}KB -> gz+enc=${(
    fs.statSync(OUT_PATH).size / 1024
  ).toFixed(1)}KB`
);
