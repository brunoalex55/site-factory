import type { Deps } from "../deps/index.ts";
import type { Db } from "./db.ts";
import { adminCount, findAdminById, publicAdmin, timingEqual } from "./auth.ts";
import { encryptJson, hashPassword, randomId } from "./crypto.ts";
import { error, json, readJson, validEmail } from "./utils.ts";

function readSetupToken(secrets: Deps["secrets"]): string | null {
  try {
    const value = secrets.get("FACTORY_SETUP_TOKEN")?.trim();
    return value || null;
  } catch {
    return null;
  }
}

export async function setupStatus(db: Db, deps: Deps) {
  return {
    needsSetup: (await adminCount(db)) === 0,
    setupTokenRequired: readSetupToken(deps.secrets) !== null,
  };
}

type SetupBody = {
  mode?: unknown;
  email?: unknown;
  name?: unknown;
  password?: unknown;
  google?: unknown;
};

export async function handleSetup(request: Request, deps: Deps, db: Db): Promise<Response> {
  if ((await adminCount(db)) > 0) {
    return error("A configuração inicial já foi concluída. Entre pelo painel para continuar.", 409);
  }

  const expectedToken = readSetupToken(deps.secrets);
  if (expectedToken) {
    const provided = request.headers.get("X-Setup-Token") ?? "";
    if (!provided || !(await timingEqual(provided, expectedToken))) {
      return error("Token de configuração ausente ou inválido.", 403);
    }
  }

  const body = (await readJson<SetupBody>(request)) ?? {};
  // O login do BackOffice é preferencialmente pelo Google; senha fica como opção.
  const fallbackMode = body.google && typeof body.google === "object" ? "google" : "password";
  const mode = body.mode === undefined || body.mode === null ? fallbackMode : String(body.mode);
  if (mode !== "password" && mode !== "google" && mode !== "both") {
    return error("Escolha como entrar no painel: e-mail e senha, Google ou ambos.", 400);
  }

  const email = validEmail(body.email);
  if (!email) return error("Informe um e-mail válido para o administrador.", 400);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";

  let hash: string | null = null;
  let salt: string | null = null;
  let iterations = 60000;
  if (mode === "password" || mode === "both") {
    if (typeof body.password !== "string" || body.password.length < 8) {
      return error("A senha precisa ter pelo menos 8 caracteres.", 400);
    }
    if (body.password.length > 200) return error("A senha é longa demais.", 400);
    const derived = await hashPassword(body.password);
    hash = derived.hash;
    salt = derived.salt;
    iterations = derived.iterations;
  }

  let google: { clientId: string; clientSecret: string } | null = null;
  if (mode === "google" || mode === "both") {
    const raw = body.google && typeof body.google === "object" ? (body.google as Record<string, unknown>) : {};
    const clientId = typeof raw.clientId === "string" ? raw.clientId.trim() : "";
    const clientSecret = typeof raw.clientSecret === "string" ? raw.clientSecret.trim() : "";
    if (!clientId || !clientSecret) {
      return error("Informe o Client ID e o Client Secret do Google para configurar esse login.", 400);
    }
    if (clientId.length > 500 || clientSecret.length > 1000) {
      return error("As credenciais do Google são longas demais.", 400);
    }
    google = { clientId, clientSecret };
  }

  let encryptedGoogleSecret: string | null = null;
  if (google) {
    try {
      encryptedGoogleSecret = await encryptJson(google.clientSecret, deps.secrets, db);
    } catch (e) {
      return error(e instanceof Error ? e.message : "Não foi possível cifrar o segredo do Google.", 400);
    }
  }
  const now = Date.now();

  const id = randomId("adm_");
  const statements: [string, ...(string | number | null)[]][] = [
    [
      `INSERT INTO admins (id, email, name, role, auth_method, pass_hash, pass_salt, pass_iterations, google_sub, created_at, updated_at)
       SELECT ?, ?, ?, 'admin', ?, ?, ?, ?, NULL, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM admins)
       RETURNING id`,
      id, email, name, mode, hash, salt, iterations, now, now,
    ],
  ];
  if (google && encryptedGoogleSecret) {
    statements.push(
      ["INSERT INTO settings (key, value, updated_at) VALUES ('google_client_id', ?, ?)", google.clientId, now],
      ["INSERT INTO settings (key, value, updated_at) VALUES ('google_client_secret_enc', ?, ?)", encryptedGoogleSecret, now],
      ["INSERT INTO settings (key, value, updated_at) VALUES ('google_enabled', '1', ?)", now],
    );
  }
  statements.push([
    "INSERT INTO settings (key, value, updated_at) VALUES ('auth_mode', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
    mode, now,
  ]);

  let results: Record<string, unknown>[][];
  try {
    results = await db.batch(statements);
  } catch (e) {
    const message = e instanceof Error ? e.message : "Não foi possível criar o administrador.";
    return error(message.includes("UNIQUE") ? "Já existe um administrador com este e-mail." : "Não foi possível concluir a configuração inicial.", 409);
  }
  if (!results[0] || results[0].length === 0) {
    return error("A configuração inicial já foi concluída. Entre pelo painel para continuar.", 409);
  }
  const admin = await findAdminById(db, id);
  if (!admin) return error("Não foi possível concluir a configuração inicial.", 500);
  return json({ admin: publicAdmin(admin), next: "/admin/login" }, 201);
}
