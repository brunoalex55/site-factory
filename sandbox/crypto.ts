import type { Deps } from "../deps/index.ts";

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

export function getMasterKey(secrets: Deps["secrets"]): string {
  let raw: string;
  try {
    raw = secrets.get("FACTORY_MASTER_KEY");
  } catch {
    throw new Error("A chave mestra (FACTORY_MASTER_KEY) não está configurada no Worker. Cadastre o secret antes de salvar credenciais.");
  }
  if (!raw || raw.length < 16) {
    throw new Error("A chave mestra (FACTORY_MASTER_KEY) está vazia ou curta demais. Use pelo menos 16 caracteres.");
  }
  return raw;
}

export function masterKeyAvailable(secrets: Deps["secrets"]): boolean {
  try {
    getMasterKey(secrets);
    return true;
  } catch {
    return false;
  }
}

async function masterKey(secrets: Deps["secrets"]): Promise<CryptoKey> {
  const raw = getMasterKey(secrets);
  const material = await crypto.subtle.digest("SHA-256", encoder.encode(raw));
  return crypto.subtle.importKey("raw", material, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptSecret(plain: string, secrets: Deps["secrets"]): Promise<string> {
  const key = await masterKey(secrets);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(plain));
  return `v1.${toBase64(iv)}.${toBase64(new Uint8Array(cipher))}`;
}

export async function decryptSecret(payload: string, secrets: Deps["secrets"]): Promise<string> {
  if (!payload || !payload.startsWith("v1.")) throw new Error("Credencial criptografada inválida.");
  const [, ivB64, dataB64] = payload.split(".");
  const key = await masterKey(secrets);
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(ivB64) }, key, fromBase64(dataB64));
    return decoder.decode(plain);
  } catch {
    throw new Error("Não foi possível descriptografar a credencial. Confira se FACTORY_MASTER_KEY mudou.");
  }
}

export async function encryptJson(value: unknown, secrets: Deps["secrets"]): Promise<string> {
  return encryptSecret(JSON.stringify(value), secrets);
}

export async function decryptJson<T>(payload: string, secrets: Deps["secrets"]): Promise<T> {
  return JSON.parse(await decryptSecret(payload, secrets)) as T;
}
