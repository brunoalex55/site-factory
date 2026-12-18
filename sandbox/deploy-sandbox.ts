#!/usr/bin/env node
/// <reference types="node" />
// Publica o Factory em um Worker Cloudflare de sandbox separado do de produção.
// O mesmo código e a mesma configuração do Redoma são usados; só o nome do
// Worker muda (`<nome>-sandbox` por padrão). Isso dá ao sandbox o seu próprio
// Durable Object SQLite, os seus próprios secrets e o seu próprio endereço,
// sem alterar o Worker de produção.
//
// Uso:
//   npm run deploy:sandbox
//   npm run deploy:sandbox:check
//   npm run deploy:sandbox -- --name meu-worker-de-testes
//   npm run secret:sandbox -- list
//   npm run secret:sandbox -- set FACTORY_MASTER_KEY
//   npm run secret:sandbox -- remove FACTORY_MASTER_KEY
//
// O valor de um secret nunca é passado por argumento nem gravado em arquivo:
// o Wrangler pergunta no terminal (ou lê da entrada padrão) na hora de enviar.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSandboxArgs, sandboxWorkerName, wranglerDeployArgs } from "./deploy-target.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const HELP = `Worker de sandbox do Site Factory

Publica o mesmo Factory em outro Worker Cloudflare, com banco, endereço e
secrets próprios; o Worker de produção não é alterado.

Uso:
  npm run deploy:sandbox                         publica no Worker "<produção>-sandbox"
  npm run deploy:sandbox:check                   simula (dry-run), não publica
  npm run deploy:sandbox -- --name <worker>      escolhe outro nome de Worker
  npm run deploy:sandbox -- --dry-run            simula a publicação
  npm run deploy:sandbox -- --skip-checks        não roda o deploy:check antes
  npm run secret:sandbox -- list                 lista nomes de secrets do sandbox
  npm run secret:sandbox -- set NOME             grava/atualiza um secret do sandbox
  npm run secret:sandbox -- remove NOME          remove um secret do sandbox

Variável opcional: FACTORY_SANDBOX_WORKER_NAME (equivale a --name).
Cuidado: secrets e banco do sandbox são separados dos de produção. Configure
FACTORY_MASTER_KEY (próprio do sandbox) e FACTORY_SETUP_TOKEN no Worker de
sandbox e abra /setup no endereço dele.`;

function say(message: string): void {
  process.stdout.write(`${message}\n`);
}

function fail(message: string, hint?: string): never {
  process.stderr.write(`\n✗ ${message}\n`);
  if (hint) process.stderr.write(`→ ${hint}\n`);
  process.stderr.write("\n");
  process.exit(1);
}

function stripWholeLineComments(text: string): string {
  return text
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n");
}

interface ProjectConfig {
  productionName: string;
  config: Record<string, unknown>;
}

function readProjectConfig(): ProjectConfig {
  let pkg: { name?: unknown };
  try {
    pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { name?: unknown };
  } catch (error) {
    fail(`Não foi possível ler package.json: ${error instanceof Error ? error.message : String(error)}`);
  }
  const configPath = join(ROOT, "wrangler.jsonc");
  if (!existsSync(configPath)) {
    fail("wrangler.jsonc não existe.", "Rode `npm run test` no projeto para o Redoma gerar e validar a configuração.");
  }
  let config: Record<string, unknown>;
  try {
    config = JSON.parse(stripWholeLineComments(readFileSync(configPath, "utf8"))) as Record<string, unknown>;
  } catch (error) {
    fail(
      `Não foi possível ler wrangler.jsonc: ${error instanceof Error ? error.message : String(error)}`,
      "Rode `npm run test` para regenerar a configuração; não edite wrangler.jsonc à mão.",
    );
  }
  const productionName = typeof config.name === "string" ? config.name : typeof pkg.name === "string" ? pkg.name : "";
  return { productionName, config };
}

function assertNoSharedBucket(config: Record<string, unknown>): void {
  const buckets = config.r2_buckets;
  if (!Array.isArray(buckets) || buckets.length === 0) return;
  fail(
    "O wrangler.jsonc atual declara R2 (r2_buckets), e o deploy de sandbox por nome de Worker compartilharia o mesmo bucket da produção.",
    "No MVP o Factory não usa R2. Se o app passar a usar arquivos, o deploy de sandbox precisa ganhar um bucket próprio antes de ser usado.",
  );
}

function resolveNames(options: { workerName?: string }): { productionName: string; name: string } {
  const { productionName, config } = readProjectConfig();
  const requested = options.workerName || process.env.FACTORY_SANDBOX_WORKER_NAME || "";
  let name: string;
  try {
    name = sandboxWorkerName(productionName, requested);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
  assertNoSharedBucket(config);
  return { productionName, name };
}

function wranglerBin(): string {
  const candidates = [
    join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js"),
    join(ROOT, "redoma", "node_modules", "wrangler", "bin", "wrangler.js"),
  ];
  const found = candidates.find((path) => existsSync(path));
  if (found) return found;
  fail(
    "Wrangler não encontrado em node_modules.",
    "Rode `npm install` no projeto (o pós-install do Redoma baixa as dependências do motor).",
  );
}

function runWrangler(args: string[], options: { inherit?: boolean } = {}): number {
  const result = spawnSync(process.execPath, [wranglerBin(), ...args], {
    cwd: ROOT,
    env: {
      ...process.env,
      WRANGLER_SEND_METRICS: "false",
      WRANGLER_HIDE_BANNER: "true",
      WRANGLER_NO_SKILLS_UPDATE_PROMPTS: "true",
    },
    stdio: options.inherit ? "inherit" : "pipe",
    encoding: "utf8",
  });
  if (result.error) {
    fail(`Não foi possível executar o Wrangler: ${result.error.message}`);
  }
  if (!options.inherit) {
    const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
    if (result.status === 0) {
      if (output.trim() !== "") process.stdout.write(output.endsWith("\n") ? output : `${output}\n`);
    } else {
      const tail = output.trim().split(/\r?\n/).slice(-25).join("\n");
      if (tail !== "") process.stderr.write(`${tail}\n`);
    }
  }
  return result.status ?? 1;
}

function deploy(argv: readonly string[]): void {
  const options = parseSandboxArgs(argv);
  if (options.help) {
    say(HELP);
    return;
  }
  if (options.command !== "deploy") fail("Comando inválido para deploy.");

  // A checagem do Redoma mantém wrangler.jsonc sincronizado e testa o build
  // antes de qualquer publicação. O build do próprio Wrangler repete parte
  // das verificações; aqui antecipamos erros de tipo/configuração com a
  // mensagem amigável do Redoma.
  if (!options.skipChecks) {
    say("Conferindo o projeto e a configuração antes de publicar no sandbox...");
    const checked = spawnSync(process.execPath, [join(ROOT, "redoma", "cli.js"), "deploy:check"], {
      cwd: ROOT,
      env: process.env,
      stdio: "inherit",
    });
    if (checked.error) fail(`Não foi possível rodar as verificações do Redoma: ${checked.error.message}`);
    if (checked.status !== 0) {
      fail("As verificações falharam; nada foi publicado no Worker de sandbox.");
    }
  }

  const { productionName, name } = resolveNames({ workerName: options.workerName });
  if (name !== productionName) {
    say(
      `Worker de sandbox: "${name}" (o Worker de produção "${productionName}" não será alterado).`,
    );
  }

  const args = wranglerDeployArgs(name, { dryRun: options.dryRun });
  const status = runWrangler(args, { inherit: true });
  if (status !== 0) {
    fail(
      options.dryRun
        ? "A simulação do deploy de sandbox falhou."
        : "A Cloudflare não aceitou o deploy do Worker de sandbox.",
      "Confira se você está autenticado (CLOUDFLARE_API_TOKEN/CLOUDFLARE_ACCOUNT_ID ou login do Wrangler) e se o nome do Worker é válido na sua conta.",
    );
  }
  if (options.dryRun) {
    say(`✓ Simulação concluída para o Worker de sandbox "${name}". Nada foi publicado.`);
  } else {
    say(
      `✓ Worker de sandbox "${name}" publicado. O Worker de produção "${productionName}" não foi alterado.\n` +
        `Próximos passos: configure os secrets do sandbox com \`npm run secret:sandbox -- set FACTORY_MASTER_KEY\` ` +
        `(e FACTORY_SETUP_TOKEN, se quiser) e abra /setup no endereço do Worker "${name}".`,
    );
  }
}

function secret(argv: readonly string[]): void {
  const options = parseSandboxArgs(["secret", ...argv]);
  if (options.help || !options.action) {
    say(HELP);
    return;
  }
  const { productionName, name } = resolveNames({ workerName: options.workerName });

  if (options.action === "list") {
    say(`Secrets do Worker de sandbox "${name}" (o de produção "${productionName}" não é consultado):`);
    const status = runWrangler(["secret", "list", "--name", name, "--format", "pretty"], { inherit: true });
    if (status !== 0) {
      fail(
        "Não foi possível listar os secrets do Worker de sandbox.",
        `Confira se o Worker "${name}" já foi publicado e se você está autenticado na Cloudflare.`,
      );
    }
    return;
  }

  if (options.action === "set" || options.action === "put") {
    say(
      `Gravando o secret ${options.secretName} no Worker de sandbox "${name}". ` +
        `O valor é pedido pelo Wrangler e não passa por arquivos do repositório.`,
    );
    const status = runWrangler(["secret", "put", options.secretName, "--name", name], { inherit: true });
    if (status !== 0) {
      fail(
        `Não foi possível gravar o secret ${options.secretName} no Worker de sandbox "${name}".`,
        `Confira se o Worker "${name}" já foi publicado e se você está autenticado na Cloudflare.`,
      );
    }
    say(`✓ Secret ${options.secretName} gravado no Worker de sandbox "${name}".`);
    return;
  }

  if (options.action === "remove" || options.action === "delete") {
    const status = runWrangler(["secret", "delete", options.secretName, "--name", name], { inherit: true });
    if (status !== 0) {
      fail(
        `Não foi possível remover o secret ${options.secretName} do Worker de sandbox "${name}".`,
        `Confira se o secret existe no Worker "${name}" e se você está autenticado na Cloudflare.`,
      );
    }
    say(`✓ Secret ${options.secretName} removido do Worker de sandbox "${name}".`);
    return;
  }

  fail(`Ação de secret desconhecida: ${options.action}.`);
}

try {
  const argv = process.argv.slice(2);
  if (argv[0] === "help" || argv[0] === "--help" || argv[0] === "-h") {
    say(HELP);
  } else if (argv[0] === "secret") {
    secret(argv.slice(1));
  } else {
    deploy(argv);
  }
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
}
