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
