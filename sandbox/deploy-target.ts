// Funções puras do destino de publicação "sandbox": um Worker Cloudflare
// separado do de produção. Ficam sem APIs do Node para serem usadas pelo
// script de deploy e, no futuro, pelo assistente local.
//
// O isolamento vem do nome diferente do Worker: na Cloudflare cada Worker tem
// o seu próprio Durable Object SQLite, os seus próprios secrets e o seu próprio
// endereço. O Worker de produção não é tocado por um deploy de sandbox.

export const WORKER_NAME_MAX = 50;
const WORKER_NAME = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const SANDBOX_SUFFIX = "-sandbox";

export function validWorkerName(name: string): boolean {
  return name.length > 0 && name.length <= WORKER_NAME_MAX && WORKER_NAME.test(name);
}

/** Nome do Worker de sandbox derivado do Worker de produção, ou um nome explicitamente escolhido. */
export function sandboxWorkerName(productionName: string, requested?: string): string {
  if (!validWorkerName(productionName)) {
    throw new Error(
      `Nome do Worker de produção inválido: ${JSON.stringify(productionName)}. ` +
        `Use letras minúsculas, números e hífen, até ${WORKER_NAME_MAX} caracteres.`,
    );
  }
  const override = requested?.trim() ?? "";
  if (override !== "") {
    if (!validWorkerName(override)) {
      throw new Error(
        `Nome do Worker de sandbox inválido: ${JSON.stringify(override)}. ` +
          `Use letras minúsculas, números e hífen, começando e terminando por letra ou número, até ${WORKER_NAME_MAX} caracteres.`,
      );
    }
    if (override === productionName) {
      throw new Error(`O Worker de sandbox precisa de um nome diferente do de produção (${productionName}).`);
    }
    return override;
  }
  const room = WORKER_NAME_MAX - SANDBOX_SUFFIX.length;
  const base = productionName.slice(0, room).replace(/-+$/, "");
  if (base === "") throw new Error("Não foi possível derivar um nome para o Worker de sandbox; informe --name.");
  const name = `${base}${SANDBOX_SUFFIX}`;
  if (!validWorkerName(name) || name === productionName) {
    throw new Error(`Não foi possível derivar um nome de sandbox a partir de ${productionName}; informe --name.`);
  }
  return name;
}

/** Argumentos do Wrangler para publicar o mesmo código com o nome do Worker de sandbox. */
export function wranglerDeployArgs(name: string, options: { dryRun?: boolean } = {}): string[] {
  return [
    "deploy",
    "--name",
    name,
    "--var",
    `REDOMA_NAME:${name}`,
    ...(options.dryRun ? ["--dry-run"] : []),
  ];
}

export interface SandboxCliOptions {
  command: "deploy" | "secret";
  action: string;
  secretName: string;
  workerName: string;
  dryRun: boolean;
  skipChecks: boolean;
  help: boolean;
}

/** Lê os argumentos de `node sandbox/deploy-sandbox.ts` sem tocar no sistema. */
export function parseSandboxArgs(argv: readonly string[]): SandboxCliOptions {
  const options: SandboxCliOptions = {
    command: "deploy",
    action: "",
    secretName: "",
    workerName: "",
    dryRun: false,
    skipChecks: false,
    help: false,
  };
  let index = 0;
  const first = argv[0] ?? "";
  if (first === "deploy") index = 1;
  else if (first === "secret") {
    options.command = "secret";
    index = 1;
    const action = argv[index] ?? "";
    if (action === "" || action === "help" || action === "--help" || action === "-h") {
      options.help = true;
      return options;
    }
    if (!["list", "set", "put", "remove", "delete"].includes(action)) {
      throw new Error(`Ação de secret desconhecida: ${JSON.stringify(action)}. Use list, set, put, remove ou delete.`);
    }
    options.action = action;
    index++;
    if (action !== "list") {
      const secretName = argv[index] ?? "";
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(secretName)) {
        throw new Error(
          `Informe o nome do secret (ex.: FACTORY_MASTER_KEY). Recebido: ${JSON.stringify(secretName)}.`,
        );
      }
      options.secretName = secretName;
      index++;
    }
  }

  for (; index < argv.length; index++) {
    const arg = argv[index]!;
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--skip-checks") {
      options.skipChecks = true;
    } else if (arg === "--name") {
      const value = argv[++index];
      if (value === undefined || value === "") throw new Error("--name precisa de um valor (ex.: --name site-factory-sandbox).");
      options.workerName = value;
    } else if (arg.startsWith("--name=")) {
      const value = arg.slice("--name=".length);
      if (value === "") throw new Error("--name= precisa de um valor.");
      options.workerName = value;
    } else if (arg === "--") {
      continue;
    } else {
      throw new Error(`Argumento desconhecido: ${JSON.stringify(arg)}. Use --help para ver as opções.`);
    }
  }

  if (options.command === "secret" && options.dryRun) {
    throw new Error("--dry-run só vale para deploy, não para secrets.");
  }
  return options;
}
