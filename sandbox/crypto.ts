import type { Deps } from "../deps/index.ts";
import type { Db } from "./db.ts";

// Web Crypto helpers. No Node imports: runs inside the Worker.

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function fromHex(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export function randomToken(bytes = 32): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomId(prefix = ""): string {
  return prefix + crypto.randomUUID();
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return toHex(new Uint8Array(digest));
}

export async function hmacSha256(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return toHex(new Uint8Array(sig));
}

export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const ae = encoder.encode(a);
  const be = encoder.encode(b);
  let diff = ae.length ^ be.length;
  const length = Math.max(ae.length, be.length);
  for (let i = 0; i < length; i++) diff |= (ae[i] ?? 0) ^ (be[i] ?? 0);
  return diff === 0;
}

const ITERATIONS = 60000;

export async function hashPassword(password: string, salt?: string, iterations = ITERATIONS) {
  const saltBytes = salt ? fromBase64(salt) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    key,
    256,
  );
  return {
    hash: toBase64(new Uint8Array(bits)),
    salt: toBase64(saltBytes),
    iterations,
  };
}

export async function verifyPassword(password: string, hash: string, salt: string, iterations: number): Promise<boolean> {
  const derived = await hashPassword(password, salt, iterations || ITERATIONS);
  return timingSafeEqual(derived.hash, hash);
}

const INTERNAL_MASTER_KEY = "master_key";

function readExplicitMasterKey(secrets: Deps["secrets"]): string | null {
  let raw = "";
  try {
    raw = secrets.get("FACTORY_MASTER_KEY");
  } catch {
    return null;
  }
  if (!raw) return null;
  if (raw.length < 16) {
    throw new Error("A chave mestra (FACTORY_MASTER_KEY) está vazia ou curta demais. Use pelo menos 16 caracteres.");
  }
  return raw;
}

async function readStoredMasterKey(db: Db): Promise<string | null> {
  const rows = await db.query<{ value: string }>(
    "SELECT value FROM internal_keys WHERE name = ?",
    INTERNAL_MASTER_KEY,
  );
  const value = rows[0]?.value ?? "";
  return value.length >= 16 ? value : null;
}

async function ensureStoredMasterKey(db: Db): Promise<string> {
  const existing = await readStoredMasterKey(db);
  if (existing) return existing;
  const generated = randomToken(32);
  await db.query(
    "INSERT OR IGNORE INTO internal_keys (name, value, created_at) VALUES (?, ?, ?)",
    INTERNAL_MASTER_KEY,
    generated,
    Date.now(),
  );
  const stored = await readStoredMasterKey(db);
  if (!stored) throw new Error("Não foi possível inicializar a chave de criptografia do Worker.");
  return stored;
}

/** Uses FACTORY_MASTER_KEY when the operator set it; otherwise a key generated on first use and kept in the database. */
export async function getMasterKey(db: Db, secrets: Deps["secrets"]): Promise<string> {
  return readExplicitMasterKey(secrets) ?? ensureStoredMasterKey(db);
}

async function deriveKey(raw: string): Promise<CryptoKey> {
  const material = await crypto.subtle.digest("SHA-256", encoder.encode(raw));
  return crypto.subtle.importKey("raw", material, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(plain: string, secrets: Deps["secrets"], db: Db): Promise<string> {
  const key = await deriveKey(await getMasterKey(db, secrets));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(plain));
  return `v1.${toBase64(iv)}.${toBase64(new Uint8Array(cipher))}`;
}

export async function decryptSecret(payload: string, secrets: Deps["secrets"], db: Db): Promise<string> {
  if (!payload || !payload.startsWith("v1.")) throw new Error("Credencial criptografada inválida.");
  const [, ivB64, dataB64, ...extra] = payload.split(".");
  if (!ivB64 || !dataB64 || extra.length > 0) throw new Error("Credencial criptografada inválida.");
  const candidates: string[] = [];
  const explicit = readExplicitMasterKey(secrets);
  if (explicit) candidates.push(explicit);
  const stored = await readStoredMasterKey(db);
  if (stored && !candidates.includes(stored)) candidates.push(stored);
  if (candidates.length === 0) {
    throw new Error("Não foi possível descriptografar a credencial. Salve a credencial novamente.");
  }
  for (const raw of candidates) {
    try {
      const key = await deriveKey(raw);
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(ivB64) }, key, fromBase64(dataB64));
      return decoder.decode(plain);
    } catch {
      // Tries the next candidate (for credentials saved before a FACTORY_MASTER_KEY was added).
    }
  }
  throw new Error("Não foi possível descriptografar a credencial. Confira se FACTORY_MASTER_KEY mudou.");
}

export async function encryptJson(value: unknown, secrets: Deps["secrets"], db: Db): Promise<string> {
  return encryptSecret(JSON.stringify(value), secrets, db);
}

export async function decryptJson<T>(payload: string, secrets: Deps["secrets"], db: Db): Promise<T> {
  return JSON.parse(await decryptSecret(payload, secrets, db)) as T;
}
