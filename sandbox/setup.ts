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
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  attachCustomDomain,
  buildManualChecklist,
  checkAddress,
  checkHealth,
  componentSecrets,
  componentWorkerName,
  COMPONENT_CATALOG,
  COMPONENTS,
  friendlyDeployError,
  ORCHESTRATION_PRESETS,
  postSetup,
  putWorkerSecret,
  validateApplyInput,
  validateCloudflare,
  WizardError,
  workersDevUrl,
  type CloudflareZone,
  type ComponentDefinition,
  type ComponentId,
  type OrchestrationPlan,
  type OrchestrationStep,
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

interface ComponentResult {
  id: ComponentId;
  label: string;
  status: "done" | "warning" | "error";
  workerName: string;
  url: string;
  message: string;
}

interface JobFinal {
  url: string;
  adminUrl: string;
  siteUrl: string;
  customDomainActive: boolean;
  workerName: string;
  target: "production" | "sandbox";
  notice: string | null;
  components: ComponentResult[];
  manualSteps: string[];
}

interface Job {
  id: string;
  state: "running" | "done" | "error";
  steps: JobStep[];
  final: JobFinal | null;
  error: { message: string; hint: string } | null;
  startedAt: number;
  finishedAt: number | null;
  // Campos internos do orquestrador; nunca expostos por publicJob.
  plan: OrchestrationPlan;
  secrets: { masterKey: string; setupToken: string };
  workerUrls: Partial<Record<ComponentId, string>>;
  components: ComponentResult[];
  deployed: Partial<Record<ComponentId, boolean>>;
  manualWarnings: string[];
  skipKeys: Set<string>;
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
    final: job.final
      ? {
          ...job.final,
          components: job.final.components.map((component) => ({ ...component })),
          manualSteps: [...job.final.manualSteps],
        }
      : null,
    error: job.error ? { ...job.error } : null,
  };
}

function initialSteps(validated: ValidatedApply): JobStep[] {
  return validated.plan.steps.map((step) => ({
    key: step.key,
    label: step.label,
    status: "pending" as const,
    message: "",
  }));
}

function orderComponents(ids: ComponentId[]): ComponentId[] {
  const selected = new Set(ids);
  const pending = ids.filter((id, index) => ids.indexOf(id) === index);
  const ordered: ComponentId[] = [];
  while (pending.length > 0) {
    let progressed = false;
    for (let index = 0; index < pending.length; index++) {
      const id = pending[index]!;
      const definition = COMPONENTS[id];
      const deps = definition ? definition.dependsOn.filter((dep) => selected.has(dep)) : [];
      if (deps.every((dep) => ordered.includes(dep))) {
        ordered.push(id);
        pending.splice(index, 1);
        progressed = true;
        break;
      }
    }
    if (!progressed) {
      ordered.push(...pending);
      break;
    }
  }
  return ordered;
}

function dedupe(items: string[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const item of items) {
    const text = item.trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    output.push(text);
  }
  return output;
}

function npmCommand(): string {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

function componentDirectory(component: ComponentDefinition): string {
  return join(ROOT, ".data", "orchestrator", component.directory ?? component.id);
}

function readWranglerName(directory: string): string | null {
  const configPath = join(directory, "wrangler.jsonc");
  if (!existsSync(configPath)) return null;
  try {
    const text = readFileSync(configPath, "utf8")
      .split(/\r?\n/)
      .filter((line) => !line.trimStart().startsWith("//"))
      .join("\n")
      .replace(/,\s*([}\]])/g, "$1");
    const config = JSON.parse(text) as { name?: unknown };
    return typeof config.name === "string" && config.name.trim() ? config.name.trim() : null;
  } catch {
    return null;
  }
}

function lastUsefulLine(output: string): string {
  const lines = stripAnsi(output)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("at ") && !/^[✗✓→!•\-]+$/.test(line));
  const line = lines[lines.length - 1] ?? "";
  return line.length > 240 ? `${line.slice(0, 237)}...` : line;
}

interface RunCommandOptions {
  action: string;
  secrets: string[];
  failure?: (output: string) => WizardError | null;
  timeoutHint?: string;
}

// Executa um comando sem shell, com ambiente efêmero (nenhum segredo vai para
// arquivos ou argumentos). A saída é limitada e usada em mensagens amigáveis.
function runCommand(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  extraEnv: Record<string, string>,
  options: RunCommandOptions,
): Promise<string> {
  return new Promise((resolvePromise, rejectPromise) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(command, args, {
        cwd,
        env: { ...process.env, ...extraEnv },
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        shell: false,
      });
    } catch (error) {
      const detail = redact(error instanceof Error ? error.message : String(error), options.secrets);
      rejectPromise(
        new WizardError(
          `Não foi possível ${options.action}.`,
          500,
          `Confira se o Node.js e o Git estão instalados. Detalhe: ${detail}`,
        ),
      );
      return;
    }
    let output = "";
    let settled = false;
    const append = (chunk: Buffer | string) => {
      output += String(chunk);
      if (output.length > 64_000) output = output.slice(-64_000);
    };
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        // o processo pode já ter terminado
      }
      rejectPromise(
        new WizardError(
          `A etapa "${options.action}" demorou demais para responder.`,
          504,
          options.timeoutHint ?? "Verifique sua internet e tente novamente.",
        ),
      );
    }, timeoutMs);
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      rejectPromise(
        new WizardError(
          `Não foi possível ${options.action}: ${redact(error.message, options.secrets)}`,
          500,
          "Confira se o Node.js e o Git estão instalados e rode `npm install` antes de tentar novamente.",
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
      const custom = options.failure ? options.failure(output) : null;
      if (custom) {
        rejectPromise(custom);
        return;
      }
      const tail = lastUsefulLine(redact(output, options.secrets));
      rejectPromise(
        new WizardError(
          `Não foi possível ${options.action}.`,
          502,
          tail ? `Detalhe técnico: ${tail}` : "Confira o terminal do assistente e tente novamente.",
        ),
      );
    });
  });
}

function runDeploy(
  target: "production" | "sandbox",
  workerName: string,
  token: string,
  accountId: string,
  secrets: string[],
): Promise<string> {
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
      shell: false,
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
      try {
        child.kill();
      } catch {
        // o processo pode já ter terminado
      }
      rejectPromise(
        new WizardError(
          "A publicação demorou demais para responder.",
          504,
          "Verifique sua internet e o painel da Cloudflare; se o Worker já tiver aparecido por lá, você pode continuar manualmente.",
        ),
      );
    }, 10 * 60_000);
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
      const tail = lastUsefulLine(redact(output, secrets));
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

async function runJob(jobId: string, session: WizardSession, validated: ValidatedApply): Promise<void> {
  const job = jobs.get(jobId);
  if (!job) return;
  const masterKey = job.secrets.masterKey;
  const setupToken = job.secrets.setupToken;
  const secretsToRedact: string[] = [
    session.token,
    masterKey,
    setupToken,
    validated.password ?? "",
    validated.google?.clientSecret ?? "",
    validated.integrations.chancelaGoogle?.clientSecret ?? "",
    validated.integrations.resendApiKey ?? "",
    ...Object.values(validated.integrations.chancelaApiKeys ?? {}),
  ].filter((value): value is string => typeof value === "string" && value.length > 0);

  const workerUrls = job.workerUrls;
  const results = job.components;
  const deployed = job.deployed;
  const manualWarnings = job.manualWarnings;
  const failures: string[] = [];
  let failureDetail = "";
  let redomaReady = false;
  let siteFactoryUrl = workersDevUrl(validated.workerName, session.subdomain);
  let siteFactoryCustomDomain = false;
  let domainNotice: string | null = null;

  const planStep = (key: string): OrchestrationStep | null =>
    validated.plan.steps.find((item) => item.key === key) ?? null;

  const setStep = (key: string, status: JobStep["status"], message = "") => {
    const step = job.steps.find((item) => item.key === key);
    if (!step) return;
    step.status = status;
    step.message = message;
  };

  const setRunning = (key: string): boolean => {
    if (job.skipKeys.has(key)) {
      const step = job.steps.find((item) => item.key === key);
      if (step && step.status !== "done") {
        step.status = "done";
        step.message = "Já concluído na tentativa anterior.";
      }
      return false;
    }
    setStep(key, "running");
    return true;
  };

  const stepsOf = (id: ComponentId): JobStep[] =>
    job.steps.filter((step) => planStep(step.key)?.component === id);

  const markComponentError = (id: ComponentId, message: string) => {
    for (const step of stepsOf(id)) {
      if (step.status === "running") {
        step.status = "error";
        step.message = redact(message, secretsToRedact);
      } else if (step.status === "pending") {
        step.status = "error";
        step.message = "Não executado porque o componente falhou antes.";
      }
    }
  };

  const recordResult = (result: ComponentResult) => {
    const index = results.findIndex((item) => item.id === result.id);
    if (index >= 0) results[index] = result;
    else results.push(result);
  };

  const workerNames = new Map<ComponentId, string>();
  const workerNameFor = (id: ComponentId): string => {
    if (id === "site-factory") return validated.workerName;
    const cached = workerNames.get(id);
    if (cached) return cached;
    const name = componentWorkerName(id, session.productionName, validated.target);
    workerNames.set(id, name);
    return name;
  };

  const componentUrl = (component: ComponentDefinition): string => {
    const stored = workerUrls[component.id];
    if (stored) return stored;
    if (component.kind === "worker") return workersDevUrl(workerNameFor(component.id), session.subdomain);
    return "";
  };

  const deployEnv = (): Record<string, string> => ({
    CLOUDFLARE_API_TOKEN: session.token,
    CLOUDFLARE_ACCOUNT_ID: session.accountId,
    WRANGLER_SEND_METRICS: "false",
    WRANGLER_HIDE_BANNER: "true",
    WRANGLER_NO_SKILLS_UPDATE_PROMPTS: "true",
    CI: "1",
  });

  async function executeStep(
    component: ComponentDefinition,
    step: OrchestrationStep,
  ): Promise<{ status: "done" | "warning"; message: string }> {
    switch (step.kind) {
      case "check": {
        if (component.id === "redoma") {
          const cli = join(ROOT, "redoma", "cli.js");
          if (!existsSync(cli)) {
            throw new WizardError(
              "O motor Redoma ainda não foi baixado neste computador.",
              400,
              "Rode `npm install` na pasta do projeto (o preinstall baixa redoma/ e deps/) e tente novamente.",
            );
          }
          redomaReady = true;
          return { status: "done", message: "Motor Redoma encontrado no projeto." };
        }
        return { status: "done", message: "Verificação concluída." };
      }
      case "clone": {
        if (component.id === "site-factory") {
          return { status: "done", message: "O Site Factory é este próprio projeto; nada para baixar." };
        }
        const directory = componentDirectory(component);
        if (existsSync(join(directory, "package.json"))) {
          return { status: "done", message: "Repositório já baixado; reaproveitado." };
        }
        if (!component.repo) {
          throw new WizardError(
            `O componente ${component.label} não tem repositório configurado.`,
            400,
            "Confira o catálogo de componentes e tente novamente.",
          );
        }
        if (existsSync(directory)) {
          throw new WizardError(
            `A pasta de ${component.label} já existe, mas sem package.json.`,
            400,
            `Remova a pasta ${directory} e tente novamente para baixar o repositório do zero.`,
          );
        }
        mkdirSync(dirname(directory), { recursive: true });
        await runCommand(
          "git",
          ["clone", "--depth", "1", "--branch", component.branch ?? "main", component.repo, directory],
          ROOT,
          5 * 60_000,
          {},
          {
            action: `baixar o repositório do ${component.label}`,
            secrets: secretsToRedact,
            timeoutHint: "Verifique sua internet e tente novamente.",
            failure: () =>
              new WizardError(
                `Não foi possível baixar o repositório do ${component.label}.`,
                502,
                "Verifique se o Git está instalado, se há internet e se o repositório é acessível. Nada foi alterado nos outros componentes.",
              ),
          },
        );
        return { status: "done", message: "Repositório baixado em .data/orchestrator/." };
      }
      case "install": {
        if (component.id === "site-factory") {
          return { status: "done", message: "Dependências do próprio projeto já instaladas pelo `npm install`." };
        }
        const directory = componentDirectory(component);
        if (!existsSync(join(directory, "package.json"))) {
          throw new WizardError(
            `O repositório do ${component.label} não está disponível para instalar dependências.`,
            400,
            "Rode o assistente novamente para baixar o repositório antes de publicar.",
          );
        }
        if (existsSync(join(directory, "node_modules"))) {
          return { status: "done", message: "Dependências já instaladas." };
        }
        await runCommand(
          npmCommand(),
          ["install", "--no-audit", "--no-fund"],
          directory,
          10 * 60_000,
          {},
          {
            action: `instalar as dependências do ${component.label}`,
            secrets: secretsToRedact,
            timeoutHint: "A instalação pode ter sido interrompida. Rode `npm install` na pasta do componente e tente novamente.",
            failure: (output) => {
              const tail = lastUsefulLine(redact(output, secretsToRedact));
              return new WizardError(
                `Não foi possível instalar as dependências do ${component.label}.`,
                502,
                tail ? `Detalhe técnico: ${tail}` : "Rode `npm install` na pasta do componente e tente novamente.",
              );
            },
          },
        );
        return { status: "done", message: "Dependências instaladas." };
      }
      case "rename": {
        if (component.id === "site-factory") {
          return { status: "done", message: "Nome do Site Factory já definido no projeto." };
        }
        const directory = componentDirectory(component);
        if (!existsSync(join(directory, "package.json"))) {
          throw new WizardError(
            `O repositório do ${component.label} não está disponível para renomear.`,
            400,
            "Rode o assistente novamente para baixar o repositório antes de publicar.",
          );
        }
        const targetName = workerNameFor(component.id);
        const current = readWranglerName(directory);
        if (!current) {
          return { status: "done", message: `Não foi possível ler o nome atual; mantido como está (esperado: ${targetName}).` };
        }
        if (current === targetName) {
          return { status: "done", message: `Worker já nomeado como ${targetName}.` };
        }
        await runCommand(
          npmCommand(),
          ["run", "rename", "--", targetName],
          directory,
          2 * 60_000,
          {},
          {
            action: `renomear o Worker do ${component.label} para ${targetName}`,
            secrets: secretsToRedact,
            failure: (output) => {
              const tail = lastUsefulLine(redact(output, secretsToRedact));
              return new WizardError(
                `Não foi possível renomear o Worker do ${component.label} para ${targetName}.`,
                502,
                tail
                  ? `Detalhe técnico: ${tail}`
                  : "Confira se o repositório tem o script `rename` e tente novamente.",
              );
            },
          },
        );
        return { status: "done", message: `Worker renomeado para ${targetName}.` };
      }
      case "deploy": {
        if (component.id === "site-factory") {
          await runDeploy(validated.target, validated.workerName, session.token, session.accountId, secretsToRedact);
          return {
            status: "done",
            message:
              validated.target === "sandbox"
                ? `Worker de sandbox "${validated.workerName}" publicado sem alterar a produção.`
                : "Worker publicado na Cloudflare.",
          };
        }
        const directory = componentDirectory(component);
        if (!existsSync(join(directory, "package.json"))) {
          throw new WizardError(
            `O repositório do ${component.label} não está disponível para publicar.`,
            400,
            "Rode o assistente novamente para baixar o repositório antes de publicar.",
          );
        }
        const workerName = workerNameFor(component.id);
        await runCommand(npmCommand(), ["run", "deploy"], directory, 10 * 60_000, deployEnv(), {
          action: `publicar o ${component.label} na Cloudflare`,
          secrets: secretsToRedact,
          timeoutHint:
            "Verifique sua internet e o painel da Cloudflare; se o Worker já tiver aparecido por lá, você pode continuar manualmente.",
          failure: (output) => {
            const friendly = friendlyDeployError(output, validated.target);
            const tail = lastUsefulLine(redact(output, secretsToRedact));
            return new WizardError(
              `${friendly.message} (${component.label})`,
              502,
              friendly.hint + (tail ? ` Detalhe técnico: ${tail}` : ""),
            );
          },
        });
        return { status: "done", message: `Worker "${workerName}" publicado na Cloudflare.` };
      }
      case "secrets": {
        if (component.id === "site-factory") {
          // O plano traz dois passos de segredo para o Site Factory: gerar os
          // segredos (antes do deploy) e gravá-los no Worker (depois do deploy).
          if (step.key === "site-factory:secrets") {
            return { status: "done", message: "Segredos gerados apenas na memória deste assistente." };
          }
          await putWorkerSecret(fetch, session.token, session.accountId, validated.workerName, "FACTORY_MASTER_KEY", masterKey);
          await putWorkerSecret(fetch, session.token, session.accountId, validated.workerName, "FACTORY_SETUP_TOKEN", setupToken);
          return { status: "done", message: "FACTORY_MASTER_KEY e FACTORY_SETUP_TOKEN gravados no Worker." };
        }
        const workerName = workerNameFor(component.id);
        const chancelaUrl = workerUrls["chancela"] ?? validated.integrations.chancelaUrl ?? null;
        const secrets = componentSecrets(component.id, {
          masterKey,
          setupToken,
          adminEmail: validated.email,
          integrations: validated.integrations,
          chancelaUrl,
        });
        for (const [name, value] of Object.entries(secrets.values)) {
          if (typeof value !== "string" || value.length === 0) continue;
          if (value.length >= 4) secretsToRedact.push(value);
          await putWorkerSecret(fetch, session.token, session.accountId, workerName, name, value);
        }
        if (secrets.missing.length > 0) {
          const missing = secrets.missing.join(", ");
          manualWarnings.push(
            `Cadastrar no painel da Cloudflare os segredos pendentes do ${component.label} (Worker ${workerName}): ${missing}.`,
          );
          return {
            status: "warning",
            message: `Publicado, mas falta configurar: ${missing}. Você pode cadastrar depois no painel da Cloudflare.`,
          };
        }
        return { status: "done", message: "Segredos gravados no Worker." };
      }
      case "setup": {
        if (component.id !== "site-factory") {
          return { status: "done", message: "Configuração inicial feita no próprio painel do componente." };
        }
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
        return {
          status: "done",
          message: validated.google ? "Administrador criado com login pelo Google." : "Administrador criado com e-mail e senha.",
        };
      }
      case "domain": {
        if (component.id !== "site-factory") {
          return { status: "done", message: "Domínio próprio gerenciado no painel do componente." };
        }
        if (validated.address.kind === "workers") {
          return { status: "done", message: "Endereço temporário workers.dev pronto." };
        }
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
            siteFactoryCustomDomain = true;
            siteFactoryUrl = validated.address.url;
            return { status: "done", message: "Domínio próprio vinculado e respondendo." };
          }
          domainNotice =
            `O domínio ${validated.address.hostname} foi vinculado, mas ainda não respondeu. ` +
            "Aguarde alguns minutos e teste novamente; o endereço workers.dev continua funcionando.";
          return {
            status: "warning",
            message:
              "Domínio vinculado, mas o endereço próprio ainda não respondeu (propagação de DNS/certificado). Usando workers.dev por enquanto.",
          };
        }
        domainNotice = attached.message;
        return { status: "warning", message: attached.message };
      }
      case "health": {
        if (component.id === "site-factory") {
          const finalUrl = siteFactoryUrl || workersDevUrl(validated.workerName, session.subdomain);
          const healthy = await waitForHealth(finalUrl, 8, 1500);
          if (!healthy) {
            throw new WizardError(
              "O endereço final não respondeu ao teste de saúde.",
              502,
              `Abra ${workersDevUrl(validated.workerName, session.subdomain)}/healthz no navegador ou confira os logs do Worker no painel da Cloudflare.`,
            );
          }
          workerUrls["site-factory"] = finalUrl;
          return { status: "done", message: `${finalUrl}/healthz respondeu corretamente.` };
        }
        const workerName = workerNameFor(component.id);
        const url = workersDevUrl(workerName, session.subdomain);
        const healthy = await waitForHealth(url, 8, 1500);
        if (!healthy) {
          throw new WizardError(
            `O Worker "${workerName}" foi publicado, mas o endereço ainda não respondeu.`,
            502,
            `Aguarde alguns segundos e abra ${url}/healthz no navegador. Se continuar sem responder, confira o Worker no painel da Cloudflare.`,
          );
        }
        workerUrls[component.id] = url;
        return { status: "done", message: `${url}/healthz respondeu corretamente.` };
      }
      default:
        return { status: "done", message: "Etapa não necessária para este componente." };
    }
  }

  const ordered = orderComponents(validated.plan.components);

  for (const id of ordered) {
    const component = COMPONENTS[id];
    if (!component) continue;
    const steps = stepsOf(id);
    const existing = results.find((item) => item.id === id) ?? null;

    if (steps.length === 0) {
      if (id === "redoma") {
        const cli = join(ROOT, "redoma", "cli.js");
        if (existsSync(cli)) {
          redomaReady = true;
          deployed.redoma = true;
          recordResult({
            id,
            label: component.label,
            status: "done",
            workerName: "",
            url: "",
            message: "Motor Redoma encontrado no projeto.",
          });
        } else {
          const message = "O motor Redoma ainda não foi baixado neste computador.";
          recordResult({ id, label: component.label, status: "error", workerName: "", url: "", message });
          failures.push(component.label);
          if (!failureDetail) failureDetail = message;
        }
      } else {
        recordResult({
          id,
          label: component.label,
          status: "done",
          workerName: component.kind === "worker" ? workerNameFor(id) : "",
          url: "",
          message: "Componente selecionado sem etapas automáticas.",
        });
      }
      continue;
    }

    if (existing && steps.every((step) => step.status === "done")) {
      if (id === "redoma") {
        redomaReady = true;
        deployed.redoma = true;
      }
      continue;
    }

    const chancelaAvailable = Boolean(workerUrls["chancela"] || validated.integrations.chancelaUrl);
    if (component.dependsOn.includes("chancela") && !chancelaAvailable) {
      const message =
        "Não publicado porque depende do Chancela, que não foi publicado nesta execução. " +
        "Publique o Chancela junto ou informe o endereço de um Chancela existente em Integrações.";
      for (const step of steps) {
        if (step.status === "pending") {
          step.status = "error";
          step.message = message;
        }
      }
      recordResult({ id, label: component.label, status: "error", workerName: "", url: "", message });
      failures.push(component.label);
      if (!failureDetail) failureDetail = message;
      continue;
    }

    let status: "done" | "warning" = "done";
    let message = "";
    try {
      for (const step of steps) {
        const plan = planStep(step.key);
        if (!plan) continue;
        if (!setRunning(step.key)) continue;
        const outcome = await executeStep(component, plan);
        setStep(step.key, outcome.status, outcome.message);
        if (outcome.status === "warning") {
          status = "warning";
          message = outcome.message;
        }
      }
      if (id === "redoma") {
        deployed.redoma = redomaReady;
      } else {
        deployed[id] = true;
      }
      recordResult({
        id,
        label: component.label,
        status,
        workerName: component.kind === "worker" ? workerNameFor(id) : "",
        url: componentUrl(component),
        message:
          message ||
          (component.kind === "worker"
            ? `Publicado e respondendo em ${componentUrl(component)}.`
            : "Componente verificado."),
      });
    } catch (error) {
      const failure =
        error instanceof WizardError
          ? error
          : new WizardError(
              "Não foi possível concluir esta etapa.",
              500,
              "Confira o terminal do assistente e tente novamente.",
            );
      const text = redact(failure.message, secretsToRedact);
      markComponentError(id, text);
      recordResult({
        id,
        label: component.label,
        status: "error",
        workerName: component.kind === "worker" ? workerNameFor(id) : "",
        url: workerUrls[id] ?? "",
        message: text,
      });
      failures.push(component.label);
      if (!failureDetail) failureDetail = text;
      if (component.kind === "worker") deployed[id] = false;
    }
  }

  // Nenhum passo pode ficar pendente no final, mesmo em planos futuros.
  for (const step of job.steps) {
    if (step.status === "pending") {
      step.status = "done";
      step.message = "Etapa não necessária nesta execução.";
    }
  }

  const manualSteps = dedupe([
    ...validated.plan.manualSteps,
    ...buildManualChecklist(validated.plan, {
      adminEmail: validated.email,
      workerUrls,
      integrations: validated.integrations,
      deployed,
    }),
    ...manualWarnings,
  ]);

  if (failures.length > 0) {
    job.state = "error";
    job.finishedAt = Date.now();
    job.final = null;
    job.error = {
      message: redact(`Não foi possível concluir: ${failures.join(", ")}.`, secretsToRedact),
      hint: redact(
        "Os componentes já publicados foram preservados. Corrija o ponto indicado e use “Retomar publicação” para continuar apenas o que falta." +
          (failureDetail ? ` Detalhe: ${failureDetail}` : ""),
        secretsToRedact,
      ),
    };
    return;
  }

  const orderedResults = validated.plan.components
    .map((id) => results.find((item) => item.id === id))
    .filter((item): item is ComponentResult => Boolean(item));
  const siteFactory = orderedResults.find((item) => item.id === "site-factory") ?? null;
  const firstUrl = orderedResults.find((item) => item.url)?.url ?? "";
  const finalUrl = siteFactory?.url || firstUrl;
  const hasWarning = orderedResults.some((item) => item.status === "warning");
  const manualNotice =
    hasWarning || manualSteps.length > 0
      ? "Alguns passos manuais continuam necessários — veja a lista abaixo."
      : null;
  const notice = [domainNotice, manualNotice].filter((item): item is string => Boolean(item)).join(" ") || null;

  job.state = "done";
  job.finishedAt = Date.now();
  job.error = null;
  job.final = {
    url: finalUrl,
    adminUrl: siteFactory && finalUrl ? `${finalUrl}/admin` : "",
    siteUrl: siteFactory && finalUrl ? `${finalUrl}/` : "",
    customDomainActive: siteFactoryCustomDomain,
    workerName: validated.workerName,
    target: validated.target,
    notice,
    components: orderedResults.map((item) => ({ ...item })),
    manualSteps,
  };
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
  return {
    ...result,
    targets,
    orchestration: { presets: ORCHESTRATION_PRESETS, components: COMPONENT_CATALOG },
  };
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

  if (method === "GET" && path === "/api/orchestration-options") {
    // Dados públicos do catálogo (sem segredos) para a tela montar os checkboxes.
    sendJson(res, 200, { presets: ORCHESTRATION_PRESETS, components: COMPONENT_CATALOG });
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
    const resumeId = typeof body.resumeJobId === "string" ? body.resumeJobId.trim() : "";
    let previous: Job | null = null;
    if (resumeId) {
      previous = jobs.get(resumeId) ?? null;
      if (!previous) {
        throw new WizardError(
          "A publicação anterior não foi encontrada para retomar.",
          404,
          "Ela pode ter expirado. Volte ao resumo e publique novamente; os componentes já publicados continuam no ar.",
        );
      }
      if (previous.state === "running") {
        throw new WizardError(
          "A publicação anterior ainda está em andamento.",
          409,
          "Acompanhe as etapas na tela de progresso e aguarde terminar antes de retomar.",
        );
      }
    }
    const workerUrls: Partial<Record<ComponentId, string>> = {};
    const deployed: Partial<Record<ComponentId, boolean>> = {};
    let components: ComponentResult[] = [];
    const manualWarnings: string[] = [];
    if (previous) {
      for (const id of validated.plan.components) {
        if (previous.workerUrls[id]) workerUrls[id] = previous.workerUrls[id];
        if (previous.deployed[id] !== undefined) deployed[id] = previous.deployed[id];
      }
      components = previous.components
        .filter((item) => item.status !== "error" && validated.plan.components.includes(item.id))
        .map((item) => ({ ...item }));
      manualWarnings.push(...previous.manualWarnings);
    }
    const job: Job = {
      id: randomUUID(),
      state: "running",
      steps: initialSteps(validated),
      final: null,
      error: null,
      startedAt: Date.now(),
      finishedAt: null,
      plan: validated.plan,
      secrets: previous
        ? { ...previous.secrets }
        : {
            masterKey: randomBytes(32).toString("base64"),
            setupToken: randomBytes(32).toString("base64url"),
          },
      workerUrls,
      components,
      deployed,
      manualWarnings,
      skipKeys: new Set<string>(),
    };
    if (previous) {
      const previousSteps = new Map(previous.steps.map((step) => [step.key, step]));
      for (const step of job.steps) {
        const before = previousSteps.get(step.key);
        if (before && (before.status === "done" || before.status === "warning")) {
          step.status = "done";
          step.message = "Já concluído na tentativa anterior.";
          job.skipKeys.add(step.key);
        }
      }
    }
    jobs.set(job.id, job);
    // Limpa trabalhos antigos para a memória não crescer indefinidamente.
    const cutoff = Date.now() - DAY_MS;
    for (const [id, item] of jobs) {
      if (item.finishedAt !== null && item.finishedAt < cutoff) jobs.delete(id);
    }
    const snapshot: WizardSession = { ...session };
    const startAt = Date.now();
    void runJob(job.id, snapshot, validated).catch(() => {
      // Falha inesperada fora do isolamento por componente: nunca deixa o
      // trabalho preso em "running" nem propaga detalhes que possam conter segredos.
      const failed = jobs.get(job.id);
      if (!failed || failed.state !== "running") return;
      failed.state = "error";
      failed.finishedAt = Date.now();
      failed.final = null;
      failed.error = {
        message: "Não foi possível concluir a publicação.",
        hint:
          "Os componentes já publicados foram preservados. Use “Retomar publicação” para continuar apenas o que falta.",
      };
      for (const step of failed.steps) {
        if (step.status === "running" || step.status === "pending") {
          step.status = "error";
          step.message = "Etapa interrompida por um erro inesperado.";
        }
      }
    });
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
