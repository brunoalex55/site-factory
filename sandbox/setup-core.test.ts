import type { Tests } from "../deps/testing.ts";
import {
  attachCustomDomain,
  checkAddress,
  checkHealth,
  friendlyDeployError,
  manualDomainGuidance,
  normalizeHostname,
  postSetup,
  putWorkerSecret,
  resolveAddress,
  sanitizeSubdomain,
  validateApplyInput,
  validateCloudflare,
  verifyCloudflareToken,
  WizardError,
  workersDevUrl,
  type CloudflareZone,
  type FetchLike,
} from "./setup-core.ts";

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function cfOk<T>(result: T): Response {
  return jsonResponse({ success: true, result });
}

function cfError(status: number, message: string): Response {
  return jsonResponse({ success: false, errors: [{ code: status, message }] }, status);
}

async function expectWizardError(run: () => Promise<unknown>): Promise<WizardError> {
  try {
    await run();
  } catch (error) {
    if (error instanceof WizardError) return error;
    throw error;
  }
  throw new Error("Era esperado um WizardError.");
}

function expectThrow(run: () => unknown): WizardError {
  try {
    run();
  } catch (error) {
    if (error instanceof WizardError) return error;
    throw error;
  }
  throw new Error("Era esperado um WizardError.");
}

const ZONES: CloudflareZone[] = [{ id: "zone-1", name: "exemplo.com", status: "active" }];

export default function ({ test, assert }: Tests) {
  test("setup-core valida token, lista contas, subdomínio workers.dev e zonas", async () => {
    assert.equal(sanitizeSubdomain(" https://Meu-Time.workers.dev/ "), "meu-time");
    assert.equal(workersDevUrl("site-factory", "Meu-Time"), "https://site-factory.meu-time.workers.dev");

    const requests: string[] = [];
    const fetchMock: FetchLike = async (input, init) => {
      requests.push(`${init?.method ?? "GET"} ${input}`);
      assert.equal(init?.headers && (init.headers as Record<string, string>).Authorization, "Bearer tok-valido");
      if (input.endsWith("/user/tokens/verify")) return cfOk({ id: "tok-1", status: "active" });
      if (input.endsWith("/accounts?per_page=50")) return cfOk([{ id: "acc-1", name: "Conta Principal" }]);
      if (input.endsWith("/accounts/acc-1/workers/subdomain")) return cfOk({ subdomain: "meu-time" });
      if (input.endsWith("/zones?per_page=50")) return cfOk(ZONES);
      return cfError(404, "not found");
    };

    const verified = await verifyCloudflareToken(fetchMock, "tok-valido");
    assert.equal(verified.status, "active");
    const result = await validateCloudflare(fetchMock, { token: "tok-valido" }, { productionName: "minha-fabrica" });
    assert.equal(result.ok, true);
    assert.equal(result.selectedAccount?.id, "acc-1");
    assert.equal(result.selectedAccount?.name, "Conta Principal");
    assert.equal(result.needsAccountSelection, false);
    assert.equal(result.subdomain, "meu-time");
    assert.equal(result.zones[0].name, "exemplo.com");
    assert.equal(result.productionName, "minha-fabrica");
    assert.equal(result.sandboxName, "minha-fabrica-sandbox");
    assert(result.permissions.some((item) => item.includes("Workers Scripts: Edit")));
    assert(requests.includes("GET https://api.cloudflare.com/client/v4/accounts/acc-1/workers/subdomain"));
  });

  test("setup-core trata token inválido, múltiplas contas e Account ID informado", async () => {
    const invalid = await expectWizardError(() =>
      verifyCloudflareToken(async () => cfError(401, "Invalid API Token"), "tok-ruim"),
    );
    assert.equal(invalid.status, 401);
    assert(invalid.message.includes("inválido"));
    assert(invalid.hint.includes("Workers Scripts: Edit"));
    assert.equal((await expectWizardError(() => verifyCloudflareToken(async () => cfError(500, "erro"), "tok"))).status, 502);
    assert.equal((await expectWizardError(() => verifyCloudflareToken(async () => cfOk({ id: "t", status: "disabled" }), "tok"))).status, 400);

    const multiple: FetchLike = async (input) => {
      if (input.endsWith("/user/tokens/verify")) return cfOk({ status: "active" });
      if (input.endsWith("/accounts?per_page=50")) {
        return cfOk([
          { id: "acc-1", name: "Primeira" },
          { id: "acc-2", name: "Segunda" },
        ]);
      }
      if (input.endsWith("/accounts/acc-2/workers/subdomain")) return cfOk({ subdomain: "segunda" });
      if (input.endsWith("/zones?per_page=50")) return cfOk([]);
      return cfError(404, "not found");
    };
    const needsChoice = await validateCloudflare(multiple, { token: "tok" });
    assert.equal(needsChoice.needsAccountSelection, true);
    assert.equal(needsChoice.selectedAccount, null);
    assert.equal(needsChoice.accounts.length, 2);
    assert.equal(needsChoice.subdomain, null);

    const chosen = await validateCloudflare(multiple, { token: "tok", accountId: "acc-2" });
    assert.equal(chosen.needsAccountSelection, false);
    assert.equal(chosen.selectedAccount?.name, "Segunda");
    assert.equal(chosen.subdomain, "segunda");
    assert.equal(chosen.zones.length, 0);
    assert.equal(chosen.zonesWarning, null);

    const wrong = await expectWizardError(() =>
      validateCloudflare(multiple, { token: "tok", accountId: "acc-inexistente" }),
    );
    assert.equal(wrong.status, 400);
    assert(wrong.message.includes("não pertence"));

    // Sem permissão de listar contas, mas com Account ID: busca a conta diretamente.
    const direct: FetchLike = async (input) => {
      if (input.endsWith("/user/tokens/verify")) return cfOk({ status: "active" });
      if (input.endsWith("/accounts?per_page=50")) return cfError(403, "forbidden");
      if (input.endsWith("/accounts/acc-9")) return cfOk({ id: "acc-9", name: "Direta" });
      if (input.endsWith("/accounts/acc-9/workers/subdomain")) return cfOk({ subdomain: "direta" });
      if (input.endsWith("/zones?per_page=50")) return cfError(403, "forbidden");
      return cfError(404, "not found");
    };
    const directResult = await validateCloudflare(direct, { token: "tok", accountId: "acc-9" });
    assert.equal(directResult.selectedAccount?.name, "Direta");
    assert.equal(directResult.subdomain, "direta");
    assert(directResult.zonesWarning?.includes("Zone"));

    const noSubdomain: FetchLike = async (input) => {
      if (input.endsWith("/user/tokens/verify")) return cfOk({ status: "active" });
      if (input.endsWith("/accounts?per_page=50")) return cfOk([{ id: "acc-1", name: "Única" }]);
      if (input.endsWith("/accounts/acc-1/workers/subdomain")) return cfOk({ subdomain: "" });
      return cfOk([]);
    };
    const missingSub = await expectWizardError(() => validateCloudflare(noSubdomain, { token: "tok" }));
    assert.equal(missingSub.status, 400);
    assert(missingSub.hint.includes("workers.dev"));
  });

  test("setup-core resolve endereços e detecta conflitos de DNS", async () => {
    assert.equal(normalizeHostname("https://Factory.Exemplo.com/caminho"), "factory.exemplo.com");
    assert.equal(normalizeHostname("exemplo.com."), "exemplo.com");
    assert.equal(normalizeHostname("sem-ponto"), null);
    assert.equal(normalizeHostname("espaco invalido.com"), null);

    const context = { workerName: "site-factory", subdomain: "time", zones: ZONES };
    const workers = resolveAddress({ kind: "workers" }, context);
    assert.equal(workers.url, "https://site-factory.time.workers.dev");
    assert.equal(workers.zone, null);

    const sub = resolveAddress({ kind: "subdomain", hostname: "Factory.Exemplo.com" }, context);
    assert.equal(sub.hostname, "factory.exemplo.com");
    assert.equal(sub.url, "https://factory.exemplo.com");
    assert.equal(sub.zone?.id, "zone-1");

    const apex = resolveAddress({ kind: "apex", hostname: "exemplo.com" }, context);
    assert.equal(apex.zone?.id, "zone-1");
    assert.equal(expectThrow(() => resolveAddress({ kind: "apex", hostname: "www.exemplo.com" }, context)).status, 400);
    assert.equal(expectThrow(() => resolveAddress({ kind: "subdomain", hostname: "exemplo.com" }, context)).status, 400);
    assert.equal(expectThrow(() => resolveAddress({ kind: "subdomain", hostname: "outro.com" }, context)).status, 400);
    assert.equal(expectThrow(() => resolveAddress({ kind: "", hostname: "" }, context)).status, 400);
    assert.equal(expectThrow(() => resolveAddress({ kind: "subdomain", hostname: "https://" }, context)).status, 400);

    const workersCheck = await checkAddress(async () => cfError(500, "não deveria chamar"), "tok", { kind: "workers" }, context);
    assert.equal(workersCheck.requiresConfirmation, false);
    assert(workersCheck.message?.includes("temporário"));

    const conflicting: FetchLike = async (input) => {
      assert(input.includes("/zones/zone-1/dns_records?name=factory.exemplo.com"));
      return cfOk([
        { id: "rec-1", type: "A", name: "factory.exemplo.com", content: "192.0.2.1", proxied: true },
        { id: "rec-2", type: "TXT", name: "factory.exemplo.com", content: "ignorar" },
        { id: "rec-3", type: "CNAME", name: "factory.exemplo.com", content: "antigo.exemplo.com", proxied: false },
      ]);
    };
    const conflictCheck = await checkAddress(conflicting, "tok", { kind: "subdomain", hostname: "factory.exemplo.com" }, context);
    assert.equal(conflictCheck.requiresConfirmation, true);
    assert.equal(conflictCheck.conflicts.length, 2);
    assert.equal(conflictCheck.conflicts[0].type, "A");
    assert.equal(conflictCheck.conflicts[1].type, "CNAME");

    const clean = await checkAddress(
      async () => cfOk([{ id: "rec-2", type: "TXT", name: "factory.exemplo.com", content: "ok" }]),
      "tok",
      { kind: "subdomain", hostname: "factory.exemplo.com" },
      context,
    );
    assert.equal(clean.requiresConfirmation, false);
    assert(clean.message?.includes("Nenhum registro conflitante"));

    const dnsDenied = await checkAddress(async () => cfError(403, "forbidden"), "tok", { kind: "subdomain", hostname: "factory.exemplo.com" }, context);
    assert.equal(dnsDenied.ok, true);
    assert.equal(dnsDenied.warning?.includes("DNS"), true);
  });

  test("setup-core valida o payload da tela 4 antes de publicar", () => {
    const context = {
      productionName: "site-factory",
      accountId: "acc-1",
      subdomain: "time",
      zones: ZONES,
    };
    const base = {
      confirmed: true,
      environment: "local",
      target: "production",
      email: "Admin@Exemplo.com",
      mode: "password",
      password: "senha-forte-123",
      addressKind: "workers",
    };
    const valid = validateApplyInput(base, context);
    assert.equal(valid.target, "production");
    assert.equal(valid.workerName, "site-factory");
    assert.equal(valid.email, "admin@exemplo.com");
    assert.equal(valid.password, "senha-forte-123");
    assert.equal(valid.address.url, "https://site-factory.time.workers.dev");
    assert.equal(valid.address.zoneId, null);
    assert.equal(valid.setupPayload, {
      mode: "password",
      email: "admin@exemplo.com",
      password: "senha-forte-123",
    });

    assert.equal(expectThrow(() => validateApplyInput({ ...base, confirmed: false }, context)).status, 400);
    assert.equal(expectThrow(() => validateApplyInput({ ...base, environment: "cloudflare" }, context)).status, 400);
    assert.equal(expectThrow(() => validateApplyInput({ ...base, email: "invalido" }, context)).status, 400);
    assert.equal(expectThrow(() => validateApplyInput({ ...base, password: "curta" }, context)).status, 400);
    assert.equal(expectThrow(() => validateApplyInput({ ...base, mode: "outro" }, context)).status, 400);

    const sandbox = validateApplyInput(
      {
        ...base,
        target: "sandbox",
        addressKind: "subdomain",
        customHostname: "factory.exemplo.com",
        confirmDomainReplace: true,
      },
      context,
    );
    assert.equal(sandbox.target, "sandbox");
    assert.equal(sandbox.workerName, "site-factory-sandbox");
    assert.equal(sandbox.address.url, "https://factory.exemplo.com");
    assert.equal(sandbox.address.zoneId, "zone-1");
    assert.equal(sandbox.confirmDomainReplace, true);

    const apex = validateApplyInput({ ...base, addressKind: "apex", customHostname: "exemplo.com" }, context);
    assert.equal(apex.address.kind, "apex");

    const google = validateApplyInput(
      {
        ...base,
        mode: "google",
        password: undefined,
        googleClientId: " client-id.apps.googleusercontent.com ",
        googleClientSecret: "segredo-google",
      },
      context,
    );
    assert.equal(google.password, null);
    assert.equal(google.google, {
      clientId: "client-id.apps.googleusercontent.com",
      clientSecret: "segredo-google",
    });
    assert.equal(google.setupPayload.mode, "google");
    assert.equal(google.setupPayload.google?.clientSecret, "segredo-google");
    assert.equal("password" in google.setupPayload, false);

    assert.equal(
      expectThrow(() => validateApplyInput({ ...base, mode: "google", googleClientId: "", googleClientSecret: "" }, context)).status,
      400,
    );
  });

  test("setup-core grava secrets, cria administrador, testa saúde e vincula domínio", async () => {
    const secretCalls: { method: string; url: string; body: unknown }[] = [];
    const secretFetch: FetchLike = async (input, init) => {
      secretCalls.push({ method: init?.method ?? "GET", url: input, body: JSON.parse(String(init?.body ?? "null")) });
      return cfOk({});
    };
    await putWorkerSecret(secretFetch, "tok", "acc-1", "site-factory", "FACTORY_MASTER_KEY", "chave");
    assert.equal(secretCalls.length, 1);
    assert.equal(secretCalls[0].method, "PUT");
    assert.equal(
      secretCalls[0].url,
      "https://api.cloudflare.com/client/v4/accounts/acc-1/workers/scripts/site-factory/secrets",
    );
    assert.equal(secretCalls[0].body, { name: "FACTORY_MASTER_KEY", text: "chave", type: "secret_text" });
    const denied = await expectWizardError(() =>
      putWorkerSecret(async () => cfError(403, "forbidden"), "tok", "acc-1", "site-factory", "FACTORY_MASTER_KEY", "chave"),
    );
    assert.equal(denied.status, 403);
    assert(denied.message.includes("FACTORY_MASTER_KEY"));
    const waiting = await expectWizardError(() =>
      putWorkerSecret(async () => cfError(404, "not found"), "tok", "acc-1", "site-factory", "FACTORY_SETUP_TOKEN", "tok"),
    );
    assert.equal(waiting.status, 404);

    const setupCalls: { url: string; headers: Record<string, string>; body: unknown }[] = [];
    const setupFetch: FetchLike = async (input, init) => {
      const headers = init?.headers as Record<string, string>;
      setupCalls.push({ url: input, headers, body: JSON.parse(String(init?.body ?? "null")) });
      return jsonResponse({ admin: { id: "adm_1" }, next: "/admin/login" }, 201);
    };
    const payload = { mode: "password" as const, email: "admin@exemplo.com", password: "senha-forte-123" };
    await postSetup(setupFetch, "https://site-factory.time.workers.dev/", "setup-tok", payload);
    assert.equal(setupCalls[0].url, "https://site-factory.time.workers.dev/api/setup");
    assert.equal(setupCalls[0].headers["X-Setup-Token"], "setup-tok");
    assert.equal(setupCalls[0].body, payload);
    const conflict = await expectWizardError(() =>
      postSetup(async () => jsonResponse({ error: "A configuração inicial já foi concluída." }, 409), "https://x.dev", "t", payload),
    );
    assert.equal(conflict.status, 409);
    assert(conflict.hint.includes("Sandbox"));
    const forbidden = await expectWizardError(() =>
      postSetup(async () => jsonResponse({ error: "Token inválido." }, 403), "https://x.dev", "t", payload),
    );
    assert.equal(forbidden.status, 403);

    assert.equal(await checkHealth(async () => jsonResponse({ ok: true, name: "site-factory" }), "https://x.dev/"), {
      ok: true,
      name: "site-factory",
    });
    assert.equal((await checkHealth(async () => cfError(500, "erro"), "https://x.dev")).ok, false);
    assert.equal((await checkHealth(async () => { throw new Error("offline"); }, "https://x.dev")).ok, false);

    const log: string[] = [];
    const domainFetch: FetchLike = async (input, init) => {
      const method = init?.method ?? "GET";
      log.push(`${method} ${input}`);
      if (input.includes("/dns_records?name=factory.exemplo.com")) {
        return cfOk([
          { id: "rec-1", type: "A", name: "factory.exemplo.com", content: "192.0.2.1" },
          { id: "rec-2", type: "AAAA", name: "factory.exemplo.com", content: "2001:db8::1" },
        ]);
      }
      if (method === "DELETE") {
        assert(input.includes("/zones/zone-1/dns_records/rec-"));
        return cfOk({ id: "removido" });
      }
      if (input.endsWith("/accounts/acc-1/workers/domains")) {
        const body = JSON.parse(String(init?.body ?? "null"));
        assert.equal(body, {
          environment: "production",
          hostname: "factory.exemplo.com",
          service: "site-factory",
          zone_id: "zone-1",
        });
        if (method === "PUT") return cfError(405, "method not allowed");
        return cfOk({});
      }
      return cfError(404, "not found");
    };
    const needsConfirm = await attachCustomDomain(domainFetch, "tok", {
      accountId: "acc-1",
      workerName: "site-factory",
      zoneId: "zone-1",
      hostname: "factory.exemplo.com",
      confirmReplace: false,
    });
    assert.equal(needsConfirm.ok, false);
    assert.equal(needsConfirm.manual, true);
    assert.equal(needsConfirm.conflictsRemoved, 0);
    assert(log.every((entry) => !entry.startsWith("DELETE")));

    log.length = 0;
    const attached = await attachCustomDomain(domainFetch, "tok", {
      accountId: "acc-1",
      workerName: "site-factory",
      zoneId: "zone-1",
      hostname: "factory.exemplo.com",
      confirmReplace: true,
    });
    assert.equal(attached.ok, true);
    assert.equal(attached.manual, false);
    assert.equal(attached.conflictsRemoved, 2);
    assert.equal(log.filter((entry) => entry.startsWith("DELETE")).length, 2);
    assert(log.includes("PUT https://api.cloudflare.com/client/v4/accounts/acc-1/workers/domains"));
    assert(log.includes("POST https://api.cloudflare.com/client/v4/accounts/acc-1/workers/domains"));

    const manual = await attachCustomDomain(
      async (input, init) => {
        if (input.includes("/dns_records?name=")) return cfOk([]);
        assert.equal(init?.method, "PUT");
        return cfError(403, "forbidden");
      },
      "tok",
      {
        accountId: "acc-1",
        workerName: "site-factory",
        zoneId: "zone-1",
        hostname: "factory.exemplo.com",
        confirmReplace: false,
      },
    );
    assert.equal(manual.ok, false);
    assert.equal(manual.manual, true);
    assert(manual.message.includes("Site Factory") || manual.message.includes("Domains & Routes"));
    assert(manualDomainGuidance("site-factory", "factory.exemplo.com").includes("Custom Domain"));
    assert(manualDomainGuidance("site-factory", "factory.exemplo.com").includes("factory.exemplo.com"));
  });

  test("setup-core traduz erros de deploy para português sem pilha", () => {
    const auth = friendlyDeployError("Error: Authentication error [code: 10000]", "production");
    assert(auth.message.includes("recusou a publicação"));
    assert(auth.hint.includes("Workers Scripts: Edit"));
    const permission = friendlyDeployError("You are not authorized / forbidden", "production");
    assert(permission.message.includes("não tem permissão"));
    const sandbox = friendlyDeployError("erro desconhecido", "sandbox");
    assert(sandbox.message.includes("não aceitou"));
    assert(sandbox.hint.includes("sandbox"));
    assert.equal(friendlyDeployError("x", "sandbox").hint.includes("site-factory-sandbox"), false);
  });
}
