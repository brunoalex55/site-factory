#!/usr/bin/env node
/// <reference types="node" />
// Assistente local do Site Factory (Fase 4).
//
// Sobe um servidor apenas em 127.0.0.1:4321, com as telas 1–4 do assistente.
// Token, senha e segredos ficam somente na memória deste processo; nada é
// gravado em arquivos do repositório. O deploy só acontece após a confirmação
// da tela 4 (POST /api/apply com confirmed: true).
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  attachCustomDomain,
  checkAddress,
  checkHealth,
  friendlyDeployError,
  postSetup,
  putWorkerSecret,
  validateApplyInput,
  validateCloudflare,
  WizardError,
  workersDevUrl,
  type AddressKind,
  type CloudflareZone,
  type ValidatedApply,
} from "./setup-core.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "127.0.0.1";
const PORT = 4321;
const ORIGIN = `http://${HOST}:${PORT}`;
const COOKIE = "factory_wizard";
const DAY_MS = 86_400_000;

const WIZARD_HTML = join(ROOT, "sandbox", "setup-wizard.html");
const WIZARD_JS = join(ROOT, "sandbox", "setup-wizard.js");
const WIZARD_CSS = join(ROOT, "sandbox", "setup-wizard.css");
const FACTORY_CSS = join(ROOT, "sandbox", "public", "assets", "factory.css");

const STATIC_FILES: Record<string, { file: string; type: string }> = {
  "/assets/factory.css": { file: FACTORY_CSS, type: "text/css; charset=utf-8" },
  "/wizard.css": { file: WIZARD_CSS, type: "text/css; charset=utf-8" },
  "/wizard.js": { file: WIZARD_JS, type: "text/javascript; charset=utf-8" },
};

interface WizardSession {
  id: string;
  token: string;
  accounts: { id: string; name: string }[];
  selectedAccount: { id: string; name: string } | null;
  accountId: string;
  subdomain: string;
  zones: CloudflareZone[];
  productionName: string;
  sandboxName: string;
}

interface JobStep {
  key: string;
  label: string;
  status: "pending" | "running" | "done" | "warning" | "error";
  message: string;
}

interface Job {
  id: string;
  state: "running" | "done" | "error";
  steps: JobStep[];
  final: {
    url: string;
    adminUrl: string;
    siteUrl: string;
    customDomainActive: boolean;
    workerName: string;
    target: "production" | "sandbox";
    notice: string | null;
  } | null;
  error: { message: string; hint: string } | null;
  startedAt: number;
  finishedAt: number | null;
}

const sessions = new Map<string, WizardSession>();
const jobs = new Map<string, Job>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
}

function redact(text: string, secrets: string[]): string {
  let output = text;
  for (const secret of secrets) {
    if (secret && secret.length >= 4) output = output.split(secret).join("***");
  }
  return output;
}

function readProductionName(): string {
  const configPath = join(ROOT, "wrangler.jsonc");
  if (existsSync(configPath)) {
    try {
      const text = readFileSync(configPath, "utf8")
        .split(/\r?\n/)
        .filter((line) => !line.trimStart().startsWith("//"))
        .join("\n");
      const config = JSON.parse(text) as { name?: unknown };
      if (typeof config.name === "string" && config.name.trim()) return config.name.trim();
    } catch {
      // usa o package.json abaixo
    }
  }
  try {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { name?: unknown };
    if (typeof pkg.name === "string" && pkg.name.trim()) return pkg.name.trim();
  } catch {
    // fallback
  }
  return "site-factory";
}

function baseHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    ...extra,
  };
}

function sendJson(res: ServerResponse, status: number, data: unknown, headers: Record<string, string> = {}): void {
  const body = JSON.stringify(data);
  res.writeHead(status, baseHeaders({ "Content-Type": "application/json; charset=utf-8", ...headers }));
  res.end(body);
}

function sendText(res: ServerResponse, status: number, body: string, type: string, headers: Record<string, string> = {}): void {
  res.writeHead(status, baseHeaders({ "Content-Type": type, ...headers }));
  res.end(body);
}

function sendError(res: ServerResponse, error: unknown): void {
  if (error instanceof WizardError) {
    sendJson(res, error.status, { error: error.message, hint: error.hint });
    return;
  }
  sendJson(res, 500, {
    error: "Não foi possível concluir a operação no assistente.",
    hint: "Feche o assistente, rode `node sandbox/setup.ts` novamente e tente outra vez.",
  });
}

function parseCookies(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(value);
      } catch {
        out[key] = value;
      }
    }
  }
  return out;
}

function currentSession(req: IncomingMessage): WizardSession | null {
  const cookies = parseCookies(req.headers.cookie ?? "");
  const id = cookies[COOKIE];
  return id ? sessions.get(id) ?? null : null;
}

function saveSession(session: WizardSession, res: ServerResponse): void {
  sessions.set(session.id, session);
  res.setHeader("Set-Cookie", `${COOKIE}=${encodeURIComponent(session.id)}; HttpOnly; SameSite=Strict; Path=/`);
}

function requestAllowed(req: IncomingMessage): boolean {
  const host = String(req.headers.host ?? "").toLowerCase();
  const hostOk = host === `127.0.0.1:${PORT}` || host === `localhost:${PORT}`;
  if (!hostOk) return false;
  const origin = req.headers.origin;
  if (origin && origin !== ORIGIN && origin !== `http://localhost:${PORT}`) return false;
  return true;
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    total += buffer.length;
    if (total > 1_000_000) throw new WizardError("Os dados enviados são grandes demais.", 413);
    chunks.push(buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw new WizardError("Dados inválidos.", 400);
  }
}

function publicJob(job: Job) {
  return {
    id: job.id,
    state: job.state,
    steps: job.steps.map((step) => ({ ...step })),
    final: job.final ? { ...job.final } : null,
    error: job.error ? { ...job.error } : null,
  };
}

function initialSteps(kind: AddressKind): JobStep[] {
  return [
    { key: "secrets", label: "Gerar os segredos do Worker", status: "pending", message: "" },
    { key: "deploy", label: "Publicar o Worker na Cloudflare", status: "pending", message: "" },
    { key: "workerSecrets", label: "Gravar os segredos no Worker", status: "pending", message: "" },
    { key: "setup", label: "Criar o administrador", status: "pending", message: "" },
    {
      key: "domain",
      label: kind === "workers" ? "Preparar o endereço workers.dev" : "Vincular o domínio próprio",
      status: "pending",
      message: "",
    },
    { key: "health", label: "Conferir o endereço final", status: "pending", message: "" },
  ];
}

function lastUsefulLine(output: string): string {
  const lines = stripAnsi(output)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("at ") && !/^[✗✓→!•\-]+$/.test(line));
  const line = lines[lines.length - 1] ?? "";
  return line.length > 240 ? `${line.slice(0, 237)}...` : line;
}

function runDeploy(target: "production" | "sandbox", workerName: string, token: string, accountId: string): Promise<string> {
  const cli = join(ROOT, "redoma", "cli.js");
  const sandboxScript = join(ROOT, "sandbox", "deploy-sandbox.ts");
  if (!existsSync(cli)) {
    return Promise.reject(
      new WizardError(
        "O motor Redoma ainda não foi baixado neste computador.",
        400,
        "Rode `npm install` na pasta do projeto (o preinstall baixa redoma/ e deps/) e tente novamente.",
      ),
    );
  }
  if (target === "sandbox" && !existsSync(sandboxScript)) {
    return Promise.reject(new WizardError("O script de deploy de sandbox não foi encontrado.", 400, "Rode `npm install` e tente novamente."));
  }
  const args = target === "sandbox" ? [sandboxScript, "--name", workerName] : [cli, "deploy"];
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, args, {
      cwd: ROOT,
      env: {
        ...process.env,
        CLOUDFLARE_API_TOKEN: token,
        CLOUDFLARE_ACCOUNT_ID: accountId,
        WRANGLER_SEND_METRICS: "false",
        WRANGLER_HIDE_BANNER: "true",
        WRANGLER_NO_SKILLS_UPDATE_PROMPTS: "true",
        CI: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let output = "";
    let settled = false;
    const append = (chunk: Buffer | string) => {
      output += String(chunk);
      if (output.length > 24_000) output = output.slice(-24_000);
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      rejectPromise(
        new WizardError(
          "A publicação demorou demais para responder.",
          504,
          "Verifique sua internet e o painel da Cloudflare; se o Worker já tiver aparecido por lá, você pode continuar manualmente.",
        ),
      );
    }, 5 * 60_000);
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      rejectPromise(
        new WizardError(
          `Não foi possível executar a publicação: ${error.message}`,
          500,
          "Confira se o Node.js está instalado corretamente e rode `npm install` antes de tentar novamente.",
        ),
      );
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) {
        resolvePromise(output);
        return;
      }
      const friendly = friendlyDeployError(output, target);
      const tail = lastUsefulLine(output);
      rejectPromise(
        new WizardError(
          friendly.message,
          502,
          friendly.hint + (tail ? ` Detalhe técnico: ${tail}` : ""),
        ),
      );
    });
  });
}

async function waitForHealth(baseUrl: string, attempts: number, delayMs: number): Promise<boolean> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const result = await checkHealth(fetch, baseUrl);
    if (result.ok) return true;
    if (attempt < attempts - 1) await sleep(delayMs);
  }
  return false;
}

async function runJob(
  jobId: string,
  session: WizardSession,
  validated: ValidatedApply,
): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;
  const masterKey = randomBytes(32).toString("base64");
  const setupToken = randomBytes(32).toString("base64url");
  const secretsToRedact = [
    session.token,
    masterKey,
    setupToken,
    validated.password ?? "",
    validated.google?.clientSecret ?? "",
  ].filter((value) => value.length > 0);

  const setStep = (key: string, status: JobStep["status"], message = "") => {
    const step = job.steps.find((item) => item.key === key);
    if (!step) return;
    step.status = status;
    step.message = message;
  };

  try {
    setStep("secrets", "running");
    setStep("secrets", "done", "Segredos gerados apenas na memória deste assistente.");

    setStep("deploy", "running");
    await runDeploy(validated.target, validated.workerName, session.token, session.accountId);
    setStep(
      "deploy",
      "done",
      validated.target === "sandbox"
        ? `Worker de sandbox "${validated.workerName}" publicado sem alterar a produção.`
        : "Worker publicado na Cloudflare.",
    );

    setStep("workerSecrets", "running");
    await putWorkerSecret(fetch, session.token, session.accountId, validated.workerName, "FACTORY_MASTER_KEY", masterKey);
    await putWorkerSecret(fetch, session.token, session.accountId, validated.workerName, "FACTORY_SETUP_TOKEN", setupToken);
    setStep("workerSecrets", "done", "FACTORY_MASTER_KEY e FACTORY_SETUP_TOKEN gravados no Worker.");

    setStep("setup", "running");
    const workersUrl = workersDevUrl(validated.workerName, session.subdomain);
    const workersHealthy = await waitForHealth(workersUrl, 8, 1500);
    if (!workersHealthy) {
      throw new WizardError(
        "O Worker foi publicado, mas o endereço workers.dev ainda não respondeu.",
        502,
        `Aguarde alguns segundos e abra ${workersUrl}/healthz no navegador. Se continuar sem responder, confira o Worker no painel da Cloudflare.`,
      );
    }
    let setupDone = false;
    let lastSetupError: unknown = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await postSetup(fetch, workersUrl, setupToken, validated.setupPayload);
        setupDone = true;
        break;
      } catch (error) {
        lastSetupError = error;
        if (error instanceof WizardError && (error.status === 409 || error.status === 400)) break;
        await sleep(1500);
      }
    }
    if (!setupDone) {
      if (lastSetupError instanceof WizardError) throw lastSetupError;
      throw new WizardError(
        "Não foi possível criar o administrador no Worker publicado.",
        502,
        `Abra ${workersUrl}/setup e conclua a criação do administrador manualmente.`,
      );
    }
    setStep(
      "setup",
      "done",
      validated.google
        ? "Administrador criado com login pelo Google."
        : "Administrador criado com e-mail e senha.",
    );

    let finalUrl = workersUrl;
    let customDomainActive = false;
    let notice: string | null = null;
    if (validated.address.kind === "workers") {
      setStep("domain", "done", "Endereço temporário workers.dev pronto.");
    } else {
      setStep("domain", "running");
      const attached = await attachCustomDomain(fetch, session.token, {
        accountId: session.accountId,
        workerName: validated.workerName,
        zoneId: validated.address.zoneId ?? "",
        hostname: validated.address.hostname,
        confirmReplace: validated.confirmDomainReplace,
      });
      if (attached.ok) {
        const customHealthy = await waitForHealth(validated.address.url, 8, 2000);
        if (customHealthy) {
          customDomainActive = true;
          finalUrl = validated.address.url;
          setStep("domain", "done", "Domínio próprio vinculado e respondendo.");
        } else {
          setStep(
            "domain",
            "warning",
            "Domínio vinculado, mas o endereço próprio ainda não respondeu (propagação de DNS/certificado). Usando workers.dev por enquanto.",
          );
          notice =
            `O domínio ${validated.address.hostname} foi vinculado, mas ainda não respondeu. ` +
            "Aguarde alguns minutos e teste novamente; o endereço workers.dev continua funcionando.";
        }
      } else {
        setStep("domain", "warning", attached.message);
        notice = attached.message;
      }
    }

    setStep("health", "running");
    const finalHealthy = await waitForHealth(finalUrl, 8, 1500);
    if (!finalHealthy) {
      throw new WizardError(
        "O endereço final não respondeu ao teste de saúde.",
        502,
        `Abra ${workersUrl}/healthz no navegador ou confira os logs do Worker no painel da Cloudflare.`,
      );
    }
    setStep("health", "done", `${finalUrl}/healthz respondeu corretamente.`);

    job.state = "done";
    job.finishedAt = Date.now();
    job.final = {
      url: finalUrl,
      adminUrl: `${finalUrl}/admin`,
      siteUrl: `${finalUrl}/`,
      customDomainActive,
      workerName: validated.workerName,
      target: validated.target,
      notice,
    };
  } catch (error) {
    const failure =
      error instanceof WizardError
        ? error
        : new WizardError(
            "Não foi possível concluir a configuração.",
            500,
            "Confira o terminal do assistente e tente novamente.",
          );
    const running = job.steps.find((step) => step.status === "running");
    if (running) {
      running.status = "error";
      running.message = redact(failure.message, secretsToRedact);
    }
    job.state = "error";
    job.finishedAt = Date.now();
    job.final = null;
    job.error = {
      message: redact(failure.message, secretsToRedact),
      hint: redact(failure.hint || "Tente novamente pelo assistente ou publique manualmente com `npm run deploy`.", secretsToRedact),
    };
  }
}

function validationResponse(result: Awaited<ReturnType<typeof validateCloudflare>>, productionName: string) {
  const targets = result.subdomain
    ? [
        {
          target: "production",
          workerName: productionName,
          workersUrl: workersDevUrl(productionName, result.subdomain),
        },
        {
          target: "sandbox",
          workerName: result.sandboxName,
          workersUrl: workersDevUrl(result.sandboxName, result.subdomain),
        },
      ]
    : [];
  return { ...result, targets };
}

async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!requestAllowed(req)) {
    sendJson(res, 403, { error: "Requisição bloqueada pelo assistente local." });
    return;
  }
  const method = req.method ?? "GET";
  const url = new URL(req.url ?? "/", ORIGIN);
  const path = url.pathname;

  if (method === "GET" && path === "/") {
    const html = readFileSync(WIZARD_HTML, "utf8");
    sendText(res, 200, html, "text/html; charset=utf-8", {
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    });
    return;
  }

  if (method === "GET" && path === "/favicon.ico") {
    res.writeHead(204, baseHeaders());
    res.end();
    return;
  }

  if (method === "GET" && STATIC_FILES[path]) {
    const asset = STATIC_FILES[path]!;
    if (!existsSync(asset.file)) {
      sendJson(res, 404, { error: "Arquivo do assistente não encontrado." });
      return;
    }
    sendText(res, 200, readFileSync(asset.file, "utf8"), asset.type);
    return;
  }

  if (method === "POST" && path === "/api/validate-cloudflare") {
    const body = await readBody(req);
    const existing = currentSession(req);
    const productionName = existing?.productionName ?? readProductionName();
    const token = typeof body.token === "string" && body.token.trim() ? body.token.trim() : existing?.token ?? "";
    const accountId = typeof body.accountId === "string" ? body.accountId.trim() : "";
    const result = await validateCloudflare(fetch, { token, accountId }, { productionName });
    const session: WizardSession = {
      id: existing?.id ?? randomUUID(),
      token,
      accounts: result.accounts,
      selectedAccount: result.selectedAccount,
      accountId: result.selectedAccount?.id ?? "",
      subdomain: result.subdomain ?? "",
      zones: result.zones,
      productionName: productionName,
      sandboxName: result.sandboxName,
    };
    saveSession(session, res);
    sendJson(res, 200, validationResponse(result, productionName));
    return;
  }

  if (method === "POST" && path === "/api/check-address") {
    const session = currentSession(req);
    if (!session) throw new WizardError("Sessão do assistente expirada. Comece novamente pela tela 1.", 401);
    if (!session.accountId || !session.subdomain) {
      throw new WizardError("Valide o token e escolha a conta Cloudflare antes de testar um endereço.", 400);
    }
    const body = await readBody(req);
    const target = body.target === "sandbox" ? "sandbox" : "production";
    const workerName = target === "sandbox" ? session.sandboxName : session.productionName;
    const check = await checkAddress(
      fetch,
      session.token,
      {
        kind: typeof body.addressKind === "string" ? body.addressKind : "",
        hostname: typeof body.customHostname === "string" ? body.customHostname : "",
      },
      { workerName, subdomain: session.subdomain, zones: session.zones },
    );
    sendJson(res, 200, { check });
    return;
  }

  if (method === "POST" && path === "/api/apply") {
    const session = currentSession(req);
    if (!session) throw new WizardError("Sessão do assistente expirada. Comece novamente pela tela 1.", 401);
    if (!session.selectedAccount || !session.accountId || !session.subdomain) {
      throw new WizardError("Valide o token e escolha a conta Cloudflare antes de publicar.", 400);
    }
    const body = await readBody(req);
    const validated = validateApplyInput(body, {
      productionName: session.productionName,
      accountId: session.accountId,
      subdomain: session.subdomain,
      zones: session.zones,
    });
    const job: Job = {
      id: randomUUID(),
      state: "running",
      steps: initialSteps(validated.address.kind),
      final: null,
      error: null,
      startedAt: Date.now(),
      finishedAt: null,
    };
    jobs.set(job.id, job);
    // Limpa trabalhos antigos para a memória não crescer indefinidamente.
    const cutoff = Date.now() - DAY_MS;
    for (const [id, item] of jobs) {
      if (item.finishedAt !== null && item.finishedAt < cutoff) jobs.delete(id);
    }
    const snapshot: WizardSession = { ...session };
    const startAt = Date.now();
    void runJob(job.id, snapshot, validated);
    sendJson(res, 202, { jobId: job.id, startedAt: startAt });
    return;
  }

  if (method === "GET" && path.startsWith("/api/job/")) {
    const id = decodeURIComponent(path.slice("/api/job/".length));
    const job = jobs.get(id);
    if (!job) {
      sendJson(res, 404, { error: "Trabalho de publicação não encontrado." });
      return;
    }
    sendJson(res, 200, publicJob(job));
    return;
  }

  if (method === "POST" && path === "/api/close") {
    sendJson(res, 200, { ok: true });
    setTimeout(() => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 500);
    }, 80);
    return;
  }

  sendJson(res, 404, { error: "Rota não encontrada no assistente local." });
}

const server = createServer((req, res) => {
  handleRequest(req, res).catch((error) => {
    if (!res.headersSent) sendError(res, error);
    else {
      try {
        res.end();
      } catch {
        // conexão já encerrada
      }
    }
  });
});

function openBrowser(url: string): void {
  if (process.env.FACTORY_SETUP_NO_OPEN === "1") return;
  try {
    if (process.platform === "win32") {
      spawn("cmd", ["/c", "start", "", url], { stdio: "ignore", detached: true, windowsHide: true }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [url], { stdio: "ignore", detached: true }).unref();
    } else {
      spawn("xdg-open", [url], { stdio: "ignore", detached: true }).unref();
    }
  } catch {
    // O endereço continua impresso no terminal.
  }
}

function main(): void {
  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      process.stderr.write(
        `\n✗ A porta ${PORT} já está em uso. Feche outro assistente aberto e rode \`node sandbox/setup.ts\` novamente.\n\n`,
      );
    } else {
      process.stderr.write(`\n✗ Não foi possível iniciar o assistente local: ${error.message}\n\n`);
    }
    process.exit(1);
  });
  server.listen(PORT, HOST, () => {
    process.stdout.write(
      `\nSite Factory — Assistente local\n` +
        `Abra ${ORIGIN} no navegador (se ele não abrir sozinho).\n` +
        `Credenciais ficam só na memória; nada é gravado no repositório.\n` +
        `Feche o assistente pelo botão ao final ou pressione Ctrl+C.\n\n`,
    );
    openBrowser(ORIGIN);
  });
  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

const invokedDirectly = resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
