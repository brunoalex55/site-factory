// Regras puras do assistente local (Fase 4). Ficam separadas do servidor
// HTTP em `setup.ts` para serem testadas sem subir a porta 4321.
import { sandboxWorkerName, validWorkerName } from "./deploy-target.ts";
import { validEmail } from "./utils.ts";

export const CLOUDFLARE_API = "https://api.cloudflare.com/client/v4";

export const TOKEN_PERMISSIONS = [
  "Account → Workers Scripts: Edit",
  "Account → Account Settings: Read",
  "Zone → Workers Routes: Edit (opcional, domínio próprio)",
  "Zone → Zone: Read (opcional, domínio próprio)",
];

export const TOKEN_PERMISSIONS_HINT =
  "Em dash.cloudflare.com/profile/api-tokens, crie um token com: Account → Workers Scripts: Edit; " +
  "Account → Account Settings: Read; e, para domínio próprio, Zone → Workers Routes: Edit e Zone → Zone: Read.";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class WizardError extends Error {
  status: number;
  hint: string;
  constructor(message: string, status = 400, hint = "") {
    super(message);
    this.name = "WizardError";
    this.status = status;
    this.hint = hint;
  }
}

interface CfEnvelope<T> {
  success?: boolean;
  result?: T;
  errors?: { code?: number; message?: string }[];
}

interface CfResult<T> {
  status: number;
  ok: boolean;
  data: CfEnvelope<T> | null;
}

async function cfJson<T>(
  fetchImpl: FetchLike,
  token: string,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<CfResult<T>> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  let body: string | undefined;
  if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  let response: Response;
  try {
    response = await fetchImpl(`${CLOUDFLARE_API}${path}`, { method: init.method ?? "GET", headers, body });
  } catch {
    throw new WizardError(
      "Não foi possível conectar à API da Cloudflare. Verifique sua internet e tente novamente.",
      502,
    );
  }
  let data: CfEnvelope<T> | null = null;
  try {
    data = (await response.json()) as CfEnvelope<T>;
  } catch {
    data = null;
  }
  return { status: response.status, ok: response.ok && data !== null && data.success !== false, data };
}

export interface CloudflareAccount {
  id: string;
  name: string;
}

export interface CloudflareZone {
  id: string;
  name: string;
  status: string;
}

export interface CloudflareValidation {
  ok: true;
  accounts: CloudflareAccount[];
  selectedAccount: CloudflareAccount | null;
  needsAccountSelection: boolean;
  subdomain: string | null;
  zones: CloudflareZone[];
  zonesWarning: string | null;
  productionName: string;
  sandboxName: string;
  permissions: string[];
}

export function sanitizeSubdomain(subdomain: string): string {
  return subdomain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\.workers\.dev.*$/, "")
    .replace(/^\/+|\/+$/g, "");
}

export function workersDevUrl(workerName: string, subdomain: string): string {
  const sub = sanitizeSubdomain(subdomain);
  return `https://${workerName}.${sub}.workers.dev`;
}

export async function verifyCloudflareToken(fetchImpl: FetchLike, token: string): Promise<{ id: string; status: string }> {
  if (!token) throw new WizardError("Informe o token de API da Cloudflare.", 400);
  const result = await cfJson<{ id?: string; status?: string }>(fetchImpl, token, "/user/tokens/verify");
  if (!result.ok) {
    if (result.status === 401 || result.status === 403) {
      throw new WizardError(
        "Token da Cloudflare inválido, expirado ou sem permissão.",
        401,
        TOKEN_PERMISSIONS_HINT,
      );
    }
    throw new WizardError("Não foi possível validar o token na Cloudflare. Tente novamente.", 502);
  }
  const status = result.data?.result?.status ?? "active";
  if (status !== "active") {
    throw new WizardError("O token da Cloudflare não está ativo. Gere um novo token e tente novamente.", 400);
  }
  return { id: String(result.data?.result?.id ?? ""), status };
}

async function fetchAccounts(
  fetchImpl: FetchLike,
  token: string,
): Promise<{ ok: true; accounts: CloudflareAccount[] } | { ok: false; status: number }> {
  const result = await cfJson<CloudflareAccount[]>(fetchImpl, token, "/accounts?per_page=50");
  if (!result.ok || !Array.isArray(result.data?.result)) return { ok: false, status: result.status };
  return {
    ok: true,
    accounts: result.data.result.map((account) => ({
      id: String(account.id),
      name: String(account.name ?? account.id),
    })),
  };
}

async function fetchSubdomain(fetchImpl: FetchLike, token: string, accountId: string): Promise<string> {
  const result = await cfJson<{ subdomain?: string }>(
    fetchImpl,
    token,
    `/accounts/${encodeURIComponent(accountId)}/workers/subdomain`,
  );
  if (!result.ok) {
    if (result.status === 401 || result.status === 403) {
      throw new WizardError(
        "O token não tem permissão para consultar o endereço workers.dev.",
        403,
        "Gere um token com Account → Workers Scripts: Edit. " + TOKEN_PERMISSIONS_HINT,
      );
    }
    throw new WizardError("Não foi possível consultar o subdomínio workers.dev da conta. Tente novamente.", 502);
  }
  const raw = typeof result.data?.result?.subdomain === "string" ? result.data.result.subdomain : "";
  const subdomain = sanitizeSubdomain(raw);
  if (!subdomain) {
    throw new WizardError(
      "Não encontramos um subdomínio workers.dev nesta conta Cloudflare.",
      400,
      "Ative o subdomínio workers.dev no painel da Cloudflare (Workers & Pages → Settings) e tente novamente.",
    );
  }
  return subdomain;
}

async function fetchZones(
  fetchImpl: FetchLike,
  token: string,
): Promise<{ zones: CloudflareZone[]; warning: string | null }> {
  try {
    const result = await cfJson<{ id?: string; name?: string; status?: string }[]>(
      fetchImpl,
      token,
      "/zones?per_page=50",
    );
    if (!result.ok || !Array.isArray(result.data?.result)) return { zones: [], warning: ZONES_WARNING };
    return {
      zones: result.data.result.map((zone) => ({
        id: String(zone.id),
        name: String(zone.name ?? "").toLowerCase(),
        status: String(zone.status ?? ""),
      })),
      warning: null,
    };
  } catch {
    return { zones: [], warning: ZONES_WARNING };
  }
}

const ZONES_WARNING =
  "Não foi possível listar as zonas de domínio (o token pode não ter Zone → Zone: Read). " +
  "Você ainda pode usar o endereço workers.dev ou vincular o domínio manualmente no painel da Cloudflare.";

export async function validateCloudflare(
  fetchImpl: FetchLike,
  input: { token?: unknown; accountId?: unknown },
  options: { productionName?: string } = {},
): Promise<CloudflareValidation> {
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!token) throw new WizardError("Informe o token de API da Cloudflare.", 400);
  await verifyCloudflareToken(fetchImpl, token);

  const productionName = validWorkerName(options.productionName ?? "") ? (options.productionName as string) : "site-factory";
  const sandboxName = sandboxWorkerName(productionName);
  const requestedAccount = typeof input.accountId === "string" ? input.accountId.trim() : "";
  const listed = await fetchAccounts(fetchImpl, token);
  let accounts: CloudflareAccount[] = listed.ok ? listed.accounts : [];
  let selected: CloudflareAccount | null = null;

  if (requestedAccount) {
    if (listed.ok) {
      selected = accounts.find((account) => account.id === requestedAccount) ?? null;
      if (!selected) {
        throw new WizardError(
          "O Account ID informado não pertence às contas deste token.",
          400,
          "Confira o Account ID ou deixe o campo vazio para descobrir pela API.",
        );
      }
    } else if (listed.status === 401 || listed.status === 403 || listed.status === 404) {
      const single = await cfJson<{ id?: string; name?: string }>(
        fetchImpl,
        token,
        `/accounts/${encodeURIComponent(requestedAccount)}`,
      );
      if (single.ok && single.data?.result?.id) {
        selected = {
          id: String(single.data.result.id),
          name: String(single.data.result.name ?? requestedAccount),
        };
        accounts = [selected];
      } else {
        throw new WizardError(
          "Não foi possível confirmar o Account ID na Cloudflare.",
          403,
          "Confira o Account ID e se o token tem Account → Account Settings: Read. " + TOKEN_PERMISSIONS_HINT,
        );
      }
    } else {
      throw new WizardError("Não foi possível listar as contas Cloudflare. Tente novamente.", 502);
    }
  } else {
    if (!listed.ok) {
      if (listed.status === 401 || listed.status === 403) {
        throw new WizardError(
          "O token não tem permissão para listar as contas Cloudflare.",
          403,
          "Preencha o Account ID e confira se o token tem Account → Account Settings: Read. " + TOKEN_PERMISSIONS_HINT,
        );
      }
      throw new WizardError("Não foi possível listar as contas Cloudflare. Tente novamente.", 502);
    }
    if (accounts.length === 0) {
      throw new WizardError("Nenhuma conta Cloudflare foi encontrada para este token.", 400, "Confira se o token foi criado na conta correta.");
    }
    if (accounts.length > 1) {
      return {
        ok: true,
        accounts,
        selectedAccount: null,
        needsAccountSelection: true,
        subdomain: null,
        zones: [],
        zonesWarning: null,
        productionName,
        sandboxName,
        permissions: [...TOKEN_PERMISSIONS],
      };
    }
    selected = accounts[0]!;
  }

  const subdomain = await fetchSubdomain(fetchImpl, token, selected.id);
  const { zones, warning } = await fetchZones(fetchImpl, token);
  return {
    ok: true,
    accounts: accounts.length > 0 ? accounts : [selected],
    selectedAccount: selected,
    needsAccountSelection: false,
    subdomain,
    zones,
    zonesWarning: warning,
    productionName,
    sandboxName,
    permissions: [...TOKEN_PERMISSIONS],
  };
}

export function normalizeHostname(raw: string): string | null {
  const text = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "");
  if (!text || text.length > 253 || !text.includes(".")) return null;
  const labels = text.split(".");
  if (labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null;
  return text;
}

export function zoneForHostname(hostname: string, zones: CloudflareZone[]): CloudflareZone | null {
  const host = hostname.toLowerCase();
  let match: CloudflareZone | null = null;
  for (const zone of zones) {
    const name = zone.name.toLowerCase();
    if (!name) continue;
    if (host === name || host.endsWith(`.${name}`)) {
      if (!match || name.length > match.name.length) match = zone;
    }
  }
  return match;
}

export type AddressKind = "workers" | "subdomain" | "apex";

export interface ResolvedAddress {
  kind: AddressKind;
  hostname: string;
  url: string;
  zone: CloudflareZone | null;
}

export function resolveAddress(
  input: { kind: unknown; hostname?: unknown },
  context: { workerName: string; subdomain: string; zones: CloudflareZone[] },
): ResolvedAddress {
  const kind = input.kind === "workers" || input.kind === "subdomain" || input.kind === "apex" ? input.kind : "";
  if (!kind) {
    throw new WizardError("Escolha um endereço para o painel.", 400);
  }
  if (kind === "workers") {
    const url = workersDevUrl(context.workerName, context.subdomain);
    return { kind, hostname: new URL(url).hostname, url, zone: null };
  }
  const raw = typeof input.hostname === "string" ? input.hostname : "";
  const hostname = normalizeHostname(raw);
  if (!hostname) {
    throw new WizardError(
      "Informe um endereço de domínio válido (ex.: factory.exemplo.com).",
      400,
      "Digite apenas o domínio, sem https:// e sem caminho.",
    );
  }
  const zone = zoneForHostname(hostname, context.zones);
  if (!zone) {
    throw new WizardError(
      `O domínio "${hostname}" não está entre as zonas disponíveis para este token.`,
      400,
      "Confirme se o domínio está na conta Cloudflare e se o token tem Zone → Zone: Read, ou use o endereço workers.dev.",
    );
  }
  if (kind === "apex" && hostname !== zone.name) {
    throw new WizardError(
      `No domínio principal, informe exatamente o domínio raiz da zona: ${zone.name}.`,
      400,
    );
  }
  if (kind === "subdomain" && hostname === zone.name) {
    throw new WizardError(
      `No subdomínio do meu domínio, informe algo como factory.${zone.name}.`,
      400,
    );
  }
  return { kind, hostname, url: `https://${hostname}`, zone };
}

export interface DnsConflict {
  id: string;
  type: string;
  name: string;
  content: string;
  proxied?: boolean;
}

export interface AddressCheck extends ResolvedAddress {
  ok: true;
  conflicts: DnsConflict[];
  requiresConfirmation: boolean;
  message: string | null;
  warning: string | null;
}

interface DnsRecord {
  id?: unknown;
  type?: unknown;
  name?: unknown;
  content?: unknown;
  proxied?: unknown;
}

async function fetchDnsConflicts(
  fetchImpl: FetchLike,
  token: string,
  zoneId: string,
  hostname: string,
): Promise<{ ok: boolean; status: number; conflicts: DnsConflict[] }> {
  const result = await cfJson<DnsRecord[]>(
    fetchImpl,
    token,
    `/zones/${encodeURIComponent(zoneId)}/dns_records?name=${encodeURIComponent(hostname)}&per_page=100`,
  );
  if (!result.ok || !Array.isArray(result.data?.result)) {
    return { ok: false, status: result.status, conflicts: [] };
  }
  const conflicts: DnsConflict[] = [];
  for (const record of result.data.result) {
    const type = String(record.type ?? "").toUpperCase();
    const name = String(record.name ?? "").toLowerCase();
    if (!["A", "AAAA", "CNAME"].includes(type) || name !== hostname) continue;
    conflicts.push({
      id: String(record.id ?? ""),
      type,
      name,
      content: String(record.content ?? ""),
      proxied: record.proxied === true,
    });
  }
  return { ok: true, status: result.status, conflicts };
}

export async function checkAddress(
  fetchImpl: FetchLike,
  token: string,
  input: { kind: unknown; hostname?: unknown },
  context: { workerName: string; subdomain: string; zones: CloudflareZone[] },
): Promise<AddressCheck> {
  const resolved = resolveAddress(input, context);
  if (resolved.kind === "workers" || !resolved.zone) {
    return {
      ...resolved,
      ok: true,
      conflicts: [],
      requiresConfirmation: false,
      message: "O endereço temporário da Cloudflare funciona assim que o deploy terminar, com HTTPS automático.",
      warning: null,
    };
  }
  const dns = await fetchDnsConflicts(fetchImpl, token, resolved.zone.id, resolved.hostname);
  if (!dns.ok) {
    return {
      ...resolved,
      ok: true,
      conflicts: [],
      requiresConfirmation: false,
      message: null,
      warning:
        "Não foi possível consultar os registros DNS existentes (o token pode não ter permissão de leitura de DNS). " +
        "O domínio será vinculado ao publicar; se houver registros conflitantes, o passo manual será exibido.",
    };
  }
  if (dns.conflicts.length > 0) {
    return {
      ...resolved,
      ok: true,
      conflicts: dns.conflicts,
      requiresConfirmation: true,
      message:
        `Encontramos ${dns.conflicts.length} registro(s) DNS existente(s) para ${resolved.hostname}. ` +
        "Para vincular o domínio ao Worker, eles precisam ser removidos/substituídos. Confirme abaixo antes de continuar.",
      warning: null,
    };
  }
  return {
    ...resolved,
    ok: true,
    conflicts: [],
    requiresConfirmation: false,
    message: "Nenhum registro conflitante encontrado. O endereço está pronto para ser vinculado ao publicar.",
    warning: null,
  };
}

export interface SetupPayload {
  mode: "password" | "google";
  email: string;
  name?: string;
  password?: string;
  google?: { clientId: string; clientSecret: string };
}

export interface ValidatedApply {
  target: "production" | "sandbox";
  workerName: string;
  email: string;
  mode: "password" | "google";
  password: string | null;
  google: { clientId: string; clientSecret: string } | null;
  setupPayload: SetupPayload;
  address: { kind: AddressKind; hostname: string; url: string; zoneId: string | null };
  confirmDomainReplace: boolean;
  /** Componentes escolhidos e ordem de publicação (aditivo: payloads antigos ganham o preset mínimo). */
  components: ComponentId[];
  plan: OrchestrationPlan;
  integrations: IntegrationInput;
}

export function validateApplyInput(
  input: Record<string, unknown>,
  context: {
    productionName: string;
    accountId: string;
    subdomain: string;
    zones: CloudflareZone[];
  },
): ValidatedApply {
  if (input.confirmed !== true) {
    throw new WizardError("Confirme a publicação na tela 4 antes de continuar.", 400);
  }
  if (input.environment !== undefined && input.environment !== "local") {
    throw new WizardError(
      "O assistente local publica pelo ambiente Local (localhost). Para o modo Cloudflare (Create Application), use /setup no Worker já publicado.",
      400,
    );
  }
  const target = input.target === "sandbox" ? "sandbox" : "production";
  let workerName: string;
  try {
    workerName = target === "sandbox" ? sandboxWorkerName(context.productionName) : context.productionName;
  } catch (error) {
    throw new WizardError(error instanceof Error ? error.message : "Nome do Worker inválido.", 400);
  }
  if (!validWorkerName(workerName)) {
    throw new WizardError("O nome do Worker de produção ou de sandbox é inválido.", 400);
  }

  const email = validEmail(input.email);
  if (!email) throw new WizardError("Informe um e-mail válido para o administrador.", 400);

  const mode = input.mode === "password" || input.mode === "google" ? input.mode : "";
  if (!mode) throw new WizardError("Escolha a forma de login: e-mail e senha ou Google.", 400);

  let password: string | null = null;
  let google: { clientId: string; clientSecret: string } | null = null;
  if (mode === "password") {
    if (typeof input.password !== "string" || input.password.length < 8) {
      throw new WizardError("A senha precisa ter pelo menos 8 caracteres.", 400);
    }
    if (input.password.length > 200) throw new WizardError("A senha é longa demais.", 400);
    password = input.password;
  } else {
    const clientId = typeof input.googleClientId === "string" ? input.googleClientId.trim() : "";
    const clientSecret = typeof input.googleClientSecret === "string" ? input.googleClientSecret.trim() : "";
    if (!clientId || !clientSecret) {
      throw new WizardError("Informe o Client ID e o Client Secret do Google.", 400);
    }
    if (clientId.length > 500 || clientSecret.length > 2000) {
      throw new WizardError("As credenciais do Google são longas demais.", 400);
    }
    google = { clientId, clientSecret };
  }

  const resolved = resolveAddress(
    {
      kind: input.addressKind ?? "workers",
      hostname: typeof input.customHostname === "string" ? input.customHostname : "",
    },
    { workerName, subdomain: context.subdomain, zones: context.zones },
  );

  const setupPayload: SetupPayload = { mode, email };
  if (password !== null) setupPayload.password = password;
  if (google !== null) setupPayload.google = google;

  // Plano e integrações são aditivos: sem `components`/`preset` o resultado é o
  // mesmo de antes (Redoma + Site Factory), e as validações acima continuam
  // com a mesma ordem e as mesmas mensagens.
  const plan = planOrchestration({
    components: input.components,
    preset: input.preset,
    productionName: context.productionName,
    target,
  });
  const integrations = validateIntegrations(input, { components: plan.components, adminEmail: email });

  return {
    target,
    workerName,
    email,
    mode,
    password,
    google,
    setupPayload,
    address: {
      kind: resolved.kind,
      hostname: resolved.hostname,
      url: resolved.url,
      zoneId: resolved.zone?.id ?? null,
    },
    confirmDomainReplace: input.confirmDomainReplace === true,
    components: plan.components,
    plan,
    integrations,
  };
}

export async function putWorkerSecret(
  fetchImpl: FetchLike,
  token: string,
  accountId: string,
  scriptName: string,
  secretName: string,
  secretValue: string,
): Promise<void> {
  const result = await cfJson<unknown>(
    fetchImpl,
    token,
    `/accounts/${encodeURIComponent(accountId)}/workers/scripts/${encodeURIComponent(scriptName)}/secrets`,
    {
      method: "PUT",
      body: { name: secretName, text: secretValue, type: "secret_text" },
    },
  );
  if (result.ok) return;
  if (result.status === 401 || result.status === 403) {
    throw new WizardError(
      `O token não tem permissão para gravar o segredo ${secretName} no Worker.`,
      403,
      "Gere um token com Account → Workers Scripts: Edit. " + TOKEN_PERMISSIONS_HINT,
    );
  }
  if (result.status === 404) {
    throw new WizardError(
      `O Worker "${scriptName}" ainda não apareceu na conta Cloudflare para gravar o segredo ${secretName}.`,
      404,
      "Aguarde alguns segundos e tente novamente; confira se o Account ID está correto.",
    );
  }
  throw new WizardError(
    `A Cloudflare não aceitou o segredo ${secretName} no Worker "${scriptName}".`,
    502,
    "Confira o token (Workers Scripts: Edit) e tente novamente.",
  );
}

export function manualDomainGuidance(workerName: string, hostname: string): string {
  return (
    `Para usar ${hostname}, abra o painel da Cloudflare → Workers & Pages → ${workerName} → ` +
    `Settings → Domains & Routes → Add → Custom Domain e informe ${hostname}. ` +
    "O endereço workers.dev continua funcionando normalmente."
  );
}

export interface DomainAttachResult {
  ok: boolean;
  manual: boolean;
  message: string;
  conflictsRemoved: number;
}

export async function attachCustomDomain(
  fetchImpl: FetchLike,
  token: string,
  input: {
    accountId: string;
    workerName: string;
    zoneId: string;
    hostname: string;
    confirmReplace: boolean;
  },
): Promise<DomainAttachResult> {
  const dns = await fetchDnsConflicts(fetchImpl, token, input.zoneId, input.hostname);
  if (!dns.ok && (dns.status === 401 || dns.status === 403)) {
    // Sem permissão de leitura de DNS: tenta vincular mesmo assim; a
    // Cloudflare recusa se houver conflito e o passo manual é mostrado.
  } else if (dns.ok && dns.conflicts.length > 0) {
    if (!input.confirmReplace) {
      return {
        ok: false,
        manual: true,
        conflictsRemoved: 0,
        message:
          `Existem registros DNS conflitantes para ${input.hostname}. ` +
          "Confirme a substituição na tela 3 ou remova/substitua os registros manualmente antes de vincular.",
      };
    }
    let removed = 0;
    for (const conflict of dns.conflicts) {
      const deleted = await cfJson<unknown>(
        fetchImpl,
        token,
        `/zones/${encodeURIComponent(input.zoneId)}/dns_records/${encodeURIComponent(conflict.id)}`,
        { method: "DELETE" },
      );
      if (!deleted.ok) {
        return {
          ok: false,
          manual: true,
          conflictsRemoved: removed,
          message:
            `Não foi possível remover o registro DNS ${conflict.type} ${conflict.name} (${conflict.content}). ` +
            "Remova ou substitua o registro manualmente no painel da Cloudflare e tente vincular o domínio pelo painel.",
        };
      }
      removed++;
    }
  }

  const body = {
    environment: "production",
    hostname: input.hostname,
    service: input.workerName,
    zone_id: input.zoneId,
  };
  let result = await cfJson<unknown>(fetchImpl, token, `/accounts/${encodeURIComponent(input.accountId)}/workers/domains`, {
    method: "PUT",
    body,
  });
  if (result.status === 404 || result.status === 405) {
    result = await cfJson<unknown>(fetchImpl, token, `/accounts/${encodeURIComponent(input.accountId)}/workers/domains`, {
      method: "POST",
      body,
    });
  }
  if (result.ok) {
    return {
      ok: true,
      manual: false,
      conflictsRemoved: dns.ok ? dns.conflicts.length : 0,
      message: "Domínio vinculado ao Worker. Pode levar alguns minutos para o certificado HTTPS ficar pronto.",
    };
  }
  if (result.status === 401 || result.status === 403) {
    return {
      ok: false,
      manual: true,
      conflictsRemoved: 0,
      message:
        "O token não tem permissão para vincular domínios (Workers Routes: Edit / DNS: Edit). " +
        manualDomainGuidance(input.workerName, input.hostname),
    };
  }
  return {
    ok: false,
    manual: true,
    conflictsRemoved: 0,
    message:
      `A Cloudflare não aceitou o vínculo de ${input.hostname}. ` +
      "Verifique se ainda há registros DNS conflitantes. " +
      manualDomainGuidance(input.workerName, input.hostname),
  };
}

export async function checkHealth(
  fetchImpl: FetchLike,
  baseUrl: string,
): Promise<{ ok: boolean; name?: string }> {
  const base = baseUrl.replace(/\/+$/, "");
  try {
    const response = await fetchImpl(`${base}/healthz`, { method: "GET" });
    if (!response.ok) return { ok: false };
    const data = (await response.json()) as { ok?: unknown; name?: unknown };
    return {
      ok: data.ok === true,
      name: typeof data.name === "string" ? data.name : undefined,
    };
  } catch {
    return { ok: false };
  }
}

export async function postSetup(
  fetchImpl: FetchLike,
  baseUrl: string,
  setupToken: string,
  payload: SetupPayload,
): Promise<{ ok: true }> {
  const base = baseUrl.replace(/\/+$/, "");
  let response: Response;
  try {
    response = await fetchImpl(`${base}/api/setup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Setup-Token": setupToken,
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new WizardError(
      "Não foi possível conectar ao Worker recém-publicado para criar o administrador.",
      502,
      "Aguarde alguns segundos e confira se o endereço workers.dev responde em /healthz.",
    );
  }
  let data: { error?: unknown } = {};
  try {
    data = (await response.json()) as { error?: unknown };
  } catch {
    data = {};
  }
  if (response.ok) return { ok: true };
  const message = typeof data.error === "string" ? data.error : "";
  if (response.status === 409) {
    throw new WizardError(
      message || "A configuração inicial deste Worker já foi concluída.",
      409,
      "Nada foi alterado. Entre pelo /admin/login ou use o destino Sandbox se quiser um ambiente novo.",
    );
  }
  if (response.status === 403) {
    throw new WizardError(
      message || "O Worker recusou o token de configuração.",
      403,
      "O segredo FACTORY_SETUP_TOKEN pode ainda estar sendo aplicado no Worker; tente novamente em alguns segundos.",
    );
  }
  throw new WizardError(
    message || "O Worker não aceitou a criação do administrador.",
    response.status >= 400 ? response.status : 502,
    "Confira o endereço publicado e tente novamente.",
  );
}

export function friendlyDeployError(
  output: string,
  target: "production" | "sandbox",
): { message: string; hint: string } {
  const text = output.toLowerCase();
  if (/authentication|not authenticated|cloudflare_api_token|invalid api token|10000|10001/.test(text)) {
    return {
      message: "A Cloudflare recusou a publicação do Worker.",
      hint: "Confira se o token está correto e tem Account → Workers Scripts: Edit, e se o Account ID pertence à mesma conta. Gere outro token se necessário.",
    };
  }
  if (/permission|not authorized|forbidden|10042|10063|10064|403/.test(text)) {
    return {
      message: "O token não tem permissão para publicar o Worker.",
      hint: "Gere um token com Account → Workers Scripts: Edit e Account → Account Settings: Read. " + TOKEN_PERMISSIONS_HINT,
    };
  }
  return {
    message: "A Cloudflare não aceitou a publicação do Worker.",
    hint:
      target === "sandbox"
        ? "Confira o token, o Account ID e o nome do Worker de sandbox, e tente novamente."
        : "Confira o token, o Account ID e se o projeto está com as dependências instaladas (npm install). Rode npm run test no projeto para ver erros de configuração.",
  };
}

// ---------------------------------------------------------------------------
// Orquestrador configurável do ecossistema Moljud (Fase 5).
//
// Regras puras: catálogo de componentes, presets, plano de publicação,
// integrações opcionais entre os Workers e checklist de passos manuais. Nada
// aqui toca a rede ou o disco; `setup.ts` e o agente principal consomem estes
// resultados. Cada componente é sempre um Worker separado: não existe monorepo
// nem cópia de código entre eles.
// ---------------------------------------------------------------------------

export type ComponentId =
  | "redoma"
  | "site-factory"
  | "chancela"
  | "task-manager"
  | "finance-manager"
  | "moljud-research";

export interface ComponentSecretDefinition {
  name: string;
  label: string;
  required: boolean;
}

export interface ComponentDefinition {
  id: ComponentId;
  label: string;
  description: string;
  kind: "engine" | "worker";
  /** URL .git do repositório remoto; null para Redoma e Site Factory (locais). */
  repo: string | null;
  branch: string | null;
  /** Pasta relativa dentro de `.data/orchestrator`; null para local/engine. */
  directory: string | null;
  /** Nome base do Worker; null para o motor. */
  workerName: string | null;
  dependsOn: ComponentId[];
  secrets: ComponentSecretDefinition[];
  healthPath: string;
  requiresR2: boolean;
  manualSteps: string[];
}

export interface PresetDefinition {
  id: string;
  label: string;
  description: string;
  components: ComponentId[];
}

const COMPONENT_IDS: ComponentId[] = [
  "redoma",
  "site-factory",
  "chancela",
  "task-manager",
  "finance-manager",
  "moljud-research",
];

function isComponentId(value: string): value is ComponentId {
  return (COMPONENT_IDS as string[]).includes(value);
}

type AppComponentId = "task-manager" | "finance-manager" | "moljud-research";

function isAppComponentId(value: ComponentId): value is AppComponentId {
  return value === "task-manager" || value === "finance-manager" || value === "moljud-research";
}

export const COMPONENT_CATALOG: ComponentDefinition[] = [
  {
    id: "redoma",
    label: "Redoma (motor)",
    description:
      "Motor que executa o Worker: rotas, banco SQLite do Durable Object e arquivos estáticos. É a base de todos os componentes.",
    kind: "engine",
    repo: null,
    branch: null,
    directory: null,
    workerName: null,
    dependsOn: [],
    secrets: [],
    healthPath: "/healthz",
    requiresR2: false,
    manualSteps: [],
  },
  {
    id: "site-factory",
    label: "Site Factory",
    description:
      "Fábrica de sites dinâmicos com backoffice em /admin, agente de IA opcional e analytics sem cookies. Pode ser publicado sozinho.",
    kind: "worker",
    repo: null,
    branch: null,
    directory: null,
    workerName: "site-factory",
    dependsOn: ["redoma"],
    secrets: [
      { name: "FACTORY_MASTER_KEY", label: "Chave-mestra do Site Factory", required: true },
      { name: "FACTORY_SETUP_TOKEN", label: "Token de configuração inicial", required: true },
    ],
    healthPath: "/healthz",
    requiresR2: false,
    manualSteps: [],
  },
  {
    id: "chancela",
    label: "Chancela",
    description:
      "Central de login (SSO) e cadastro de apps da Moljud. Exige credenciais Google e é a base de autenticação dos demais apps.",
    kind: "worker",
    repo: "https://github.com/Moljud-Open-Source/Chancela.git",
    branch: "main",
    directory: "chancela",
    workerName: "chancela",
    dependsOn: ["redoma"],
    secrets: [
      { name: "CHANCELA_INTERNAL_AUTH_TYPE", label: "Tipo de autenticação interna (google)", required: true },
      { name: "CHANCELA_GOOGLE_CLIENT_ID", label: "Client ID do Google", required: true },
      { name: "CHANCELA_GOOGLE_CLIENT_SECRET", label: "Client Secret do Google", required: true },
      { name: "CHANCELA_FIRST_ROOT_EMAIL", label: "E-mail do administrador raiz", required: true },
    ],
    healthPath: "/healthz",
    requiresR2: false,
    manualSteps: [
      "Criar as credenciais OAuth no Google Cloud para o Chancela (tipo Web) e cadastrar o redirect https://<endereço-do-chancela>/auth/google/callback.",
      "Entrar no painel do Chancela com o e-mail raiz e cadastrar cada app da Moljud para gerar a credencial chk_….",
    ],
  },
  {
    id: "task-manager",
    label: "Task Manager",
    description: "Gestão de tarefas da Moljud com login pelo SSO do Chancela.",
    kind: "worker",
    repo: "https://github.com/Moljud-Open-Source/task-manager.git",
    branch: "main",
    directory: "task-manager",
    workerName: "task-manager",
    dependsOn: ["redoma", "chancela"],
    secrets: [
      { name: "CHANCELA_URL", label: "Endereço público do Chancela", required: true },
      { name: "CHANCELA_API_KEY", label: "Credencial chk_… do app no Chancela", required: true },
    ],
    healthPath: "/healthz",
    requiresR2: false,
    manualSteps: [],
  },
  {
    id: "finance-manager",
    label: "Finance Manager",
    description: "Gestão financeira da Moljud com login pelo SSO do Chancela e e-mails via Resend.",
    kind: "worker",
    repo: "https://github.com/Moljud-Open-Source/finance-manager.git",
    branch: "main",
    directory: "finance-manager",
    workerName: "finance-manager",
    dependsOn: ["redoma", "chancela"],
    secrets: [
      { name: "CHANCELA_URL", label: "Endereço público do Chancela", required: true },
      { name: "CHANCELA_API_KEY", label: "Credencial chk_… do app no Chancela", required: true },
      { name: "RESEND_API_KEY", label: "Chave da API do Resend (opcional)", required: false },
    ],
    healthPath: "/healthz",
    requiresR2: false,
    manualSteps: [],
  },
  {
    id: "moljud-research",
    label: "Moljud Research",
    description:
      "Pesquisa e arquivos da Moljud com login pelo SSO do Chancela e armazenamento no R2.",
    kind: "worker",
    repo: "https://github.com/Moljud-Open-Source/moljud-research.git",
    branch: "main",
    directory: "moljud-research",
    workerName: "moljud-research",
    dependsOn: ["redoma", "chancela"],
    secrets: [
      { name: "CHANCELA_URL", label: "Endereço público do Chancela", required: true },
      { name: "CHANCELA_API_KEY", label: "Credencial chk_… do app no Chancela", required: true },
    ],
    healthPath: "/healthz",
    requiresR2: true,
    manualSteps: [
      "Ativar o R2 na conta Cloudflare e criar o bucket research-files.",
      "Conferir se o Worker do Moljud Research tem o binding FILES apontando para research-files.",
    ],
  },
];

export const COMPONENTS: Record<ComponentId, ComponentDefinition> = Object.fromEntries(
  COMPONENT_CATALOG.map((component) => [component.id, component]),
) as Record<ComponentId, ComponentDefinition>;

export const ORCHESTRATION_PRESETS: PresetDefinition[] = [
  {
    id: "minimal",
    label: "Somente Redoma + Site Factory",
    description:
      "Publica o Site Factory sozinho, sobre o motor Redoma. Não inclui login pelo Chancela nem os apps da Moljud.",
    components: ["redoma", "site-factory"],
  },
  {
    id: "consultancy",
    label: "Site de consultoria + Chancela",
    description:
      "Publica o Site Factory e o Chancela, com login Google no Chancela para o painel administrativo.",
    components: ["redoma", "site-factory", "chancela"],
  },
  {
    id: "full",
    label: "Stack completa da Moljud",
    description:
      "Publica o Site Factory, o Chancela e todos os apps que usam o SSO do Chancela: Task Manager, Finance Manager e Moljud Research.",
    components: ["redoma", "site-factory", "chancela", "task-manager", "finance-manager", "moljud-research"],
  },
];

const PRESET_ALIASES: Record<string, string> = {
  minimal: "minimal",
  minimo: "minimal",
  "so-redoma": "minimal",
  "somente-redoma": "minimal",
  "somente-redoma-factory": "minimal",
  "redoma-site-factory": "minimal",
  "apenas-site-factory": "minimal",
  "site-factory": "minimal",
  consultancy: "consultancy",
  consultoria: "consultancy",
  "site-consultoria": "consultancy",
  "site-de-consultoria": "consultancy",
  "consultoria-editorial": "consultancy",
  full: "full",
  all: "full",
  complete: "full",
  completo: "full",
  completa: "full",
  stack: "full",
  "stack-completa": "full",
  "stack-completa-da-moljud": "full",
  tudo: "full",
};

function normalizePresetId(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function resolvePreset(raw: unknown): PresetDefinition {
  const text = typeof raw === "string" ? normalizePresetId(raw) : "";
  const id = text ? PRESET_ALIASES[text] ?? text : "";
  const preset = ORCHESTRATION_PRESETS.find((item) => item.id === id);
  if (!preset) {
    const received = typeof raw === "string" ? raw.trim() : String(raw);
    throw new WizardError(
      `Preset desconhecido: ${JSON.stringify(received)}. Escolha entre: minimal, consultancy ou full.`,
      400,
    );
  }
  return preset;
}

export type OrchestrationStepKind =
  | "check"
  | "clone"
  | "install"
  | "rename"
  | "deploy"
  | "secrets"
  | "setup"
  | "domain"
  | "health";

export interface OrchestrationStep {
  /** Ex.: "redoma:check", "site-factory:deploy", "chancela:clone". */
  key: string;
  component: ComponentId;
  kind: OrchestrationStepKind;
  label: string;
  /** Chaves de passos anteriores que precisam terminar antes deste. */
  dependsOn: string[];
}

export interface OrchestrationPlan {
  /** Em ordem topológica (Redoma primeiro; Chancela antes dos apps). */
  components: ComponentId[];
  presetId: string | null;
  steps: OrchestrationStep[];
  manualSteps: string[];
}

interface StepSpec {
  kind: OrchestrationStepKind;
  suffix: string;
  label: string;
}

function stepSpecsFor(component: ComponentDefinition): StepSpec[] {
  if (component.id === "redoma") {
    return [{ kind: "check", suffix: "check", label: "Conferir o motor Redoma" }];
  }
  if (component.id === "site-factory") {
    return [
      { kind: "secrets", suffix: "secrets", label: "Gerar os segredos do Site Factory" },
      { kind: "deploy", suffix: "deploy", label: "Publicar o Site Factory" },
      { kind: "secrets", suffix: "worker-secrets", label: "Gravar os segredos no Site Factory" },
      { kind: "setup", suffix: "setup", label: "Criar o administrador do Site Factory" },
      { kind: "domain", suffix: "domain", label: "Preparar o endereço do Site Factory" },
      { kind: "health", suffix: "health", label: "Conferir o Site Factory" },
    ];
  }
  return [
    { kind: "clone", suffix: "clone", label: `Obter o repositório ${component.label}` },
    { kind: "install", suffix: "install", label: `Instalar dependências do ${component.label}` },
    { kind: "rename", suffix: "rename", label: `Ajustar o nome do Worker ${component.label}` },
    { kind: "deploy", suffix: "deploy", label: `Publicar o ${component.label}` },
    { kind: "secrets", suffix: "secrets", label: `Gravar os segredos no ${component.label}` },
    { kind: "health", suffix: "health", label: `Conferir o ${component.label}` },
  ];
}

/** Ordem topológica estável: deps antes, empate resolvido pela ordem do catálogo. */
function topologicalOrder(selected: Set<ComponentId>): ComponentId[] {
  const order: ComponentId[] = [];
  const visited = new Set<ComponentId>();
  const visit = (id: ComponentId): void => {
    if (visited.has(id) || !selected.has(id)) return;
    visited.add(id);
    for (const dependency of COMPONENTS[id].dependsOn) visit(dependency);
    order.push(id);
  };
  for (const component of COMPONENT_CATALOG) visit(component.id);
  return order;
}

export function planOrchestration(input: {
  components?: unknown;
  preset?: unknown;
  productionName?: string;
  target?: "production" | "sandbox";
}): OrchestrationPlan {
  const explicitComponents = input.components !== undefined && input.components !== null;
  const presetProvided =
    input.preset !== undefined &&
    input.preset !== null &&
    !(typeof input.preset === "string" && input.preset.trim() === "");

  let chosen: ComponentId[] = [];
  let presetId: string | null = null;

  if (explicitComponents) {
    if (!Array.isArray(input.components)) {
      throw new WizardError(
        "A lista de componentes escolhidos é inválida. Selecione os componentes novamente.",
        400,
      );
    }
    if (input.components.length === 0) {
      throw new WizardError("Escolha ao menos um componente.", 400);
    }
    for (const item of input.components) {
      const text = typeof item === "string" ? item.trim() : "";
      if (!text || !isComponentId(text)) {
        const received = typeof item === "string" ? text : String(item);
        throw new WizardError(
          `Componente desconhecido: ${JSON.stringify(received)}. Componentes disponíveis: ${COMPONENT_IDS.join(", ")}.`,
          400,
        );
      }
      if (!chosen.includes(text)) chosen.push(text);
    }
  } else if (presetProvided) {
    const preset = resolvePreset(input.preset);
    chosen = [...preset.components];
    presetId = preset.id;
  } else {
    chosen = ["site-factory"];
  }

  // A Redoma é o motor: entra sozinha sempre que houver outro componente.
  if (!chosen.includes("redoma")) chosen.unshift("redoma");

  // Dependências explícitas: não adicionamos o Chancela em silêncio porque o
  // assistente precisa avisar que o app não funciona sem o SSO dele.
  for (const id of chosen) {
    const definition = COMPONENTS[id];
    if (definition.dependsOn.includes("chancela") && !chosen.includes("chancela")) {
      throw new WizardError(
        `O componente ${definition.label} depende do Chancela para o login (SSO). ` +
          `Inclua o Chancela na seleção ou remova o ${definition.label}.`,
        400,
      );
    }
  }

  const selected = new Set(chosen);
  const order = topologicalOrder(selected);

  const steps: OrchestrationStep[] = [];
  const lastStepOf = new Map<ComponentId, string>();
  for (const id of order) {
    const definition = COMPONENTS[id];
    const dependencyTerminals = definition.dependsOn
      .filter((dependency) => order.includes(dependency))
      .map((dependency) => lastStepOf.get(dependency))
      .filter((key): key is string => typeof key === "string" && key !== "");
    let previous: string | null = null;
    for (const spec of stepSpecsFor(definition)) {
      const key = `${id}:${spec.suffix}`;
      const dependsOn = previous === null ? [...dependencyTerminals] : [previous];
      steps.push({
        key,
        component: id,
        kind: spec.kind,
        label: spec.label,
        dependsOn,
      });
      previous = key;
    }
    if (previous !== null) lastStepOf.set(id, previous);
  }

  const manualSteps: string[] = [
    "Cada componente escolhido vira um Worker separado na Cloudflare, com segredos e endereço próprios; não use monorepo nem cópia de pastas entre os projetos.",
  ];
  if (selected.has("site-factory")) {
    manualSteps.push(
      "Publique o Site Factory e guarde o endereço gerado: ele será usado no /admin e nas integrações dos outros componentes.",
    );
  }
  if (selected.has("chancela")) {
    manualSteps.push(
      "O Chancela exige login Google: crie as credenciais OAuth no Google Cloud e cadastre o redirect https://<endereço-do-chancela>/auth/google/callback.",
    );
  }
  const apps = order.filter(isAppComponentId);
  if (apps.length > 0) {
    const labels = apps.map((id) => COMPONENTS[id].label).join(", ");
    manualSteps.push(
      `Os apps ${labels} usam o SSO do Chancela: cadastre cada app no painel do Chancela para gerar a credencial chk_… e grave CHANCELA_URL e CHANCELA_API_KEY no Worker do app.`,
    );
  }
  if (selected.has("moljud-research")) {
    manualSteps.push(
      "O Moljud Research exige R2: ative o R2 na conta Cloudflare e crie o bucket research-files antes de publicar.",
    );
  }

  return { components: order, presetId, steps, manualSteps };
}

export interface IntegrationInput {
  chancelaUrl: string | null;
  chancelaGoogle: { clientId: string; clientSecret: string } | null;
  chancelaRootEmail: string | null;
  chancelaApiKeys: Partial<Record<AppComponentId, string>>;
  resendApiKey: string | null;
}

function trimmedText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseChancelaUrl(value: unknown): string | null {
  const text = trimmedText(value);
  if (!text) return null;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new WizardError(
      "O endereço do Chancela precisa ser uma URL http(s) válida (ex.: https://chancela.exemplo.com).",
      400,
      "Informe apenas o endereço público do Worker do Chancela, sem espaços.",
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new WizardError(
      "O endereço do Chancela precisa começar com http:// ou https://.",
      400,
      "Use o endereço público do Worker do Chancela, como https://chancela.exemplo.com.",
    );
  }
  return text.replace(/\/+$/, "");
}

// Aceita campos do payload do assistente: chancelaUrl, chancelaGoogleClientId,
// chancelaGoogleClientSecret, chancelaRootEmail, resendApiKey, e chancelaApiKeys
// (objeto) ou chancelaKeyTask / chancelaKeyFinance / chancelaKeyResearch.
export function validateIntegrations(
  input: Record<string, unknown>,
  context: { components: ComponentId[]; adminEmail: string },
): IntegrationInput {
  const chancelaUrl = parseChancelaUrl(input.chancelaUrl);

  const clientId = trimmedText(input.chancelaGoogleClientId);
  const clientSecret = trimmedText(input.chancelaGoogleClientSecret);
  let chancelaGoogle: { clientId: string; clientSecret: string } | null = null;
  if (clientId || clientSecret) {
    if (!clientId || !clientSecret) {
      throw new WizardError(
        "Informe o Client ID e o Client Secret do Google do Chancela (ou deixe os dois em branco).",
        400,
        "As duas credenciais ficam no Google Cloud, em APIs e serviços → Credenciais → ID do cliente OAuth.",
      );
    }
    if (clientId.length > 500) {
      throw new WizardError("O Client ID do Google do Chancela é longo demais.", 400);
    }
    if (clientSecret.length > 2000) {
      throw new WizardError("O Client Secret do Google do Chancela é longo demais.", 400);
    }
    chancelaGoogle = { clientId, clientSecret };
  }

  const rootEmailRaw = trimmedText(input.chancelaRootEmail);
  let chancelaRootEmail: string | null = null;
  if (rootEmailRaw) {
    const email = validEmail(rootEmailRaw);
    if (!email) {
      throw new WizardError(
        "Informe um e-mail válido para o administrador raiz do Chancela.",
        400,
      );
    }
    chancelaRootEmail = email;
  }

  const resendRaw = trimmedText(input.resendApiKey);
  if (resendRaw.length > 2000) {
    throw new WizardError("A chave da API do Resend é longa demais.", 400);
  }
  const resendApiKey = resendRaw || null;

  const providedKeys: Record<string, unknown> = {};
  const objectKeys = input.chancelaApiKeys;
  if (objectKeys !== null && typeof objectKeys === "object" && !Array.isArray(objectKeys)) {
    const record = objectKeys as Record<string, unknown>;
    for (const id of ["task-manager", "finance-manager", "moljud-research"] as const) {
      if (record[id] !== undefined && record[id] !== null) providedKeys[id] = record[id];
    }
  }
  const flatKeys: Record<AppComponentId, unknown> = {
    "task-manager": input.chancelaKeyTask,
    "finance-manager": input.chancelaKeyFinance,
    "moljud-research": input.chancelaKeyResearch,
  };
  for (const id of ["task-manager", "finance-manager", "moljud-research"] as const) {
    const current = trimmedText(providedKeys[id]);
    if (!current) providedKeys[id] = flatKeys[id];
  }

  const chancelaApiKeys: Partial<Record<AppComponentId, string>> = {};
  for (const id of ["task-manager", "finance-manager", "moljud-research"] as const) {
    // Só validamos e guardamos chaves dos apps realmente escolhidos: dados de
    // componentes fora do plano não são propagados.
    if (!context.components.includes(id)) continue;
    const raw = providedKeys[id];
    if (raw === undefined || raw === null) continue;
    if (typeof raw !== "string") {
      throw new WizardError(
        `A credencial do Chancela para o ${COMPONENTS[id].label} é inválida.`,
        400,
      );
    }
    const key = raw.trim();
    if (!key) continue;
    if (/\s/.test(key)) {
      throw new WizardError(
        `A credencial do Chancela para o ${COMPONENTS[id].label} não pode conter espaços.`,
        400,
        "Copie a chave chk_… inteira do painel do Chancela, sem espaços.",
      );
    }
    if (key.length > 500) {
      throw new WizardError(
        `A credencial do Chancela para o ${COMPONENTS[id].label} é longa demais.`,
        400,
      );
    }
    chancelaApiKeys[id] = key;
  }

  // `context.adminEmail` não é usado aqui de propósito: o fallback de
  // CHANCELA_FIRST_ROOT_EMAIL fica em componentSecrets/buildManualChecklist,
  // onde o valor final é montado.
  return { chancelaUrl, chancelaGoogle, chancelaRootEmail, chancelaApiKeys, resendApiKey };
}

export function componentWorkerName(
  component: ComponentId,
  productionName: string,
  target: "production" | "sandbox",
): string {
  const definition = COMPONENTS[component];
  if (!definition || definition.kind === "engine") return "";
  if (component === "site-factory") {
    return target === "sandbox" ? sandboxWorkerName(productionName) : productionName;
  }
  const base = definition.workerName ?? component;
  return target === "sandbox" ? `${base}-sandbox` : base;
}

export interface RuntimeSecretContext {
  masterKey: string;
  setupToken: string;
  adminEmail: string;
  integrations: IntegrationInput;
  /** URL efetiva do Chancela já publicada, quando houver. */
  chancelaUrl?: string | null;
}

export interface ComponentSecretValues {
  /** Apenas segredos com valor disponível. */
  values: Record<string, string>;
  /** Nomes de segredos obrigatórios sem valor (viram passo manual). */
  missing: string[];
}

export function componentSecrets(
  component: ComponentId,
  context: RuntimeSecretContext,
): ComponentSecretValues {
  const values: Record<string, string> = {};
  const missing: string[] = [];
  const definition = COMPONENTS[component];
  if (!definition || definition.kind === "engine") return { values, missing };

  if (component === "site-factory") {
    if (context.masterKey) values.FACTORY_MASTER_KEY = context.masterKey;
    if (context.setupToken) values.FACTORY_SETUP_TOKEN = context.setupToken;
    return { values, missing };
  }

  if (component === "chancela") {
    values.CHANCELA_INTERNAL_AUTH_TYPE = "google";
    const google = context.integrations.chancelaGoogle;
    if (google && google.clientId) values.CHANCELA_GOOGLE_CLIENT_ID = google.clientId;
    else missing.push("CHANCELA_GOOGLE_CLIENT_ID");
    if (google && google.clientSecret) values.CHANCELA_GOOGLE_CLIENT_SECRET = google.clientSecret;
    else missing.push("CHANCELA_GOOGLE_CLIENT_SECRET");
    const rootEmail = (context.integrations.chancelaRootEmail || context.adminEmail || "").trim();
    if (rootEmail) values.CHANCELA_FIRST_ROOT_EMAIL = rootEmail;
    else missing.push("CHANCELA_FIRST_ROOT_EMAIL");
    return { values, missing };
  }

  if (isAppComponentId(component)) {
    const chancelaUrl = (context.chancelaUrl || context.integrations.chancelaUrl || "").trim();
    if (chancelaUrl) values.CHANCELA_URL = chancelaUrl;
    else missing.push("CHANCELA_URL");
    const apiKey = (context.integrations.chancelaApiKeys[component] ?? "").trim();
    if (apiKey) values.CHANCELA_API_KEY = apiKey;
    else missing.push("CHANCELA_API_KEY");
    if (component === "finance-manager") {
      const resend = (context.integrations.resendApiKey ?? "").trim();
      if (resend) values.RESEND_API_KEY = resend;
    }
  }

  return { values, missing };
}

export interface ManualChecklistContext {
  adminEmail: string;
  workerUrls?: Partial<Record<ComponentId, string>>;
  integrations?: IntegrationInput;
  deployed?: Partial<Record<ComponentId, boolean>>;
}

export function buildManualChecklist(
  plan: OrchestrationPlan,
  context: ManualChecklistContext,
): string[] {
  const items: string[] = [];
  const seen = new Set<string>();
  const add = (text: string): void => {
    const item = text.trim();
    if (!item || seen.has(item)) return;
    seen.add(item);
    items.push(item);
  };

  const selected = new Set(plan.components);
  const integrations = context.integrations;
  const chancelaUrl = (context.workerUrls?.chancela || integrations?.chancelaUrl || "").trim();
  const chancelaBase = chancelaUrl || "https://<endereço-do-chancela>";
  const rootEmail = (integrations?.chancelaRootEmail || context.adminEmail || "").trim();
  const apps = plan.components.filter(isAppComponentId);

  // Passos manuais declarados no catálogo (credenciais Google, R2, etc.).
  for (const id of plan.components) {
    for (const step of COMPONENTS[id].manualSteps) add(step);
  }

  if (selected.has("chancela")) {
    add(
      rootEmail
        ? `Entre em ${chancelaUrl || "no endereço do Chancela"} com o e-mail ${rootEmail} e conclua o primeiro login como administrador raiz do Chancela.`
        : `Entre em ${chancelaUrl || "no endereço do Chancela"} com o e-mail do administrador e conclua o primeiro login como administrador raiz do Chancela.`,
    );
    if (!integrations?.chancelaGoogle) {
      add(
        `Grave CHANCELA_GOOGLE_CLIENT_ID e CHANCELA_GOOGLE_CLIENT_SECRET no Worker do Chancela; ` +
          `o redirect autorizado no Google Cloud é ${chancelaBase}/auth/google/callback.`,
      );
    }
    for (const id of apps) {
      const label = COMPONENTS[id].label;
      add(
        `No painel do Chancela, cadastre o app ${label} com as URLs/sites permitidos dele e copie a credencial chk_… gerada.`,
      );
      if (!integrations?.chancelaApiKeys?.[id]) {
        add(
          `Grave a credencial CHANCELA_API_KEY no Worker ${label} com a chave chk_… gerada no painel do Chancela.`,
        );
      }
    }
  }

  if (apps.length > 0 && !chancelaUrl) {
    const labels = apps.map((id) => COMPONENTS[id].label).join(", ");
    add(
      `Informe o endereço público do Chancela (CHANCELA_URL) nos Workers ${labels} ou publique o Chancela primeiro.`,
    );
  }

  if (selected.has("site-factory")) {
    const siteBase = (context.workerUrls?.["site-factory"] ?? "").trim();
    add(
      `Acesse ${siteBase ? `${siteBase}/admin` : "o /admin do Site Factory"}, entre como administrador, ` +
        'crie um site com o modelo "Consultoria editorial" e publique.',
    );
  }

  return items;
}
