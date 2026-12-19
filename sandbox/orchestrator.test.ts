import type { Tests } from "../deps/testing.ts";
import {
  buildManualChecklist,
  COMPONENT_CATALOG,
  COMPONENTS,
  componentSecrets,
  componentWorkerName,
  ORCHESTRATION_PRESETS,
  planOrchestration,
  validateApplyInput,
  validateIntegrations,
  WizardError,
  type ComponentId,
  type CloudflareZone,
  type IntegrationInput,
  type OrchestrationPlan,
  type RuntimeSecretContext,
} from "./setup-core.ts";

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

const APPLY_CONTEXT = {
  productionName: "site-factory",
  accountId: "acc-1",
  subdomain: "time",
  zones: ZONES,
};

const APPLY_BASE = {
  confirmed: true,
  environment: "local",
  target: "production",
  email: "Admin@Exemplo.com",
  mode: "password",
  password: "senha-forte-123",
  addressKind: "workers",
};

function stepKeys(plan: OrchestrationPlan): string[] {
  return plan.steps.map((step) => step.key);
}

function stepByKey(plan: OrchestrationPlan, key: string) {
  const step = plan.steps.find((item) => item.key === key);
  if (!step) throw new Error(`Passo ausente no plano: ${key}`);
  return step;
}

const NO_INTEGRATIONS: IntegrationInput = {
  chancelaUrl: null,
  chancelaGoogle: null,
  chancelaRootEmail: null,
  chancelaApiKeys: {},
  resendApiKey: null,
};

function runtimeContext(overrides: Partial<RuntimeSecretContext> = {}): RuntimeSecretContext {
  return {
    masterKey: "chave-mestra",
    setupToken: "token-setup",
    adminEmail: "admin@exemplo.com",
    integrations: NO_INTEGRATIONS,
    ...overrides,
  };
}

export default function ({ test, assert }: Tests) {
  test("orquestrador expõe catálogo e presets coerentes", () => {
    assert.equal(COMPONENT_CATALOG.length, 6);
    assert.equal(
      COMPONENT_CATALOG.map((component) => component.id),
      ["redoma", "site-factory", "chancela", "task-manager", "finance-manager", "moljud-research"],
    );
    for (const component of COMPONENT_CATALOG) {
      assert.equal(COMPONENTS[component.id], component);
      assert(component.label.length > 0);
      assert(component.description.length > 0);
      assert.equal(component.healthPath, "/healthz");
    }

    assert.equal(COMPONENTS.redoma.kind, "engine");
    assert.equal(COMPONENTS.redoma.repo, null);
    assert.equal(COMPONENTS.redoma.workerName, null);
    assert.equal(COMPONENTS.redoma.secrets.length, 0);

    assert.equal(COMPONENTS["site-factory"].kind, "worker");
    assert.equal(COMPONENTS["site-factory"].repo, null);
    assert.equal(COMPONENTS["site-factory"].directory, null);
    assert.equal(COMPONENTS["site-factory"].workerName, "site-factory");
    assert.equal(
      COMPONENTS["site-factory"].secrets.map((secret) => secret.name),
      ["FACTORY_MASTER_KEY", "FACTORY_SETUP_TOKEN"],
    );
    assert(COMPONENTS["site-factory"].secrets.every((secret) => secret.required));

    assert.equal(COMPONENTS.chancela.repo, "https://github.com/Moljud-Open-Source/Chancela.git");
    assert.equal(COMPONENTS.chancela.branch, "main");
    assert.equal(COMPONENTS.chancela.directory, "chancela");
    assert.equal(COMPONENTS.chancela.workerName, "chancela");
    assert.equal(COMPONENTS.chancela.dependsOn, ["redoma"]);
    assert.equal(
      COMPONENTS.chancela.secrets.map((secret) => secret.name),
      [
        "CHANCELA_INTERNAL_AUTH_TYPE",
        "CHANCELA_GOOGLE_CLIENT_ID",
        "CHANCELA_GOOGLE_CLIENT_SECRET",
        "CHANCELA_FIRST_ROOT_EMAIL",
      ],
    );
    assert(COMPONENTS.chancela.manualSteps.some((step) => step.includes("Google")));
    assert(COMPONENTS.chancela.manualSteps.some((step) => step.includes("chk_")));

    for (const id of ["task-manager", "finance-manager", "moljud-research"] as const) {
      assert.equal(COMPONENTS[id].dependsOn, ["redoma", "chancela"]);
      assert.equal(COMPONENTS[id].workerName, id);
      assert.equal(COMPONENTS[id].directory, id);
      assert(COMPONENTS[id].repo?.endsWith(".git"));
      assert(COMPONENTS[id].secrets.some((secret) => secret.name === "CHANCELA_URL" && secret.required));
      assert(COMPONENTS[id].secrets.some((secret) => secret.name === "CHANCELA_API_KEY" && secret.required));
    }
    assert.equal(COMPONENTS["finance-manager"].secrets.find((secret) => secret.name === "RESEND_API_KEY")?.required, false);
    assert.equal(COMPONENTS["moljud-research"].requiresR2, true);
    assert.equal(COMPONENTS["task-manager"].requiresR2, false);
    assert(COMPONENTS["moljud-research"].manualSteps.some((step) => step.includes("research-files")));

    assert.equal(
      ORCHESTRATION_PRESETS.map((preset) => preset.id),
      ["minimal", "consultancy", "full"],
    );
    assert.equal(ORCHESTRATION_PRESETS[0].components, ["redoma", "site-factory"]);
    assert.equal(ORCHESTRATION_PRESETS[1].components, ["redoma", "site-factory", "chancela"]);
    assert.equal(ORCHESTRATION_PRESETS[2].components.length, 6);
  });

  test("planOrchestration usa preset, aliases e prioriza componentes explícitos", () => {
    const fallback = planOrchestration({});
    assert.equal(fallback.components, ["redoma", "site-factory"]);
    assert.equal(fallback.presetId, null);

    const minimal = planOrchestration({ preset: "minimal" });
    assert.equal(minimal.components, ["redoma", "site-factory"]);
    assert.equal(minimal.presetId, "minimal");
    assert.equal(stepKeys(minimal).length, 7);

    const consultancy = planOrchestration({ preset: "consultancy" });
    assert.equal(consultancy.components, ["redoma", "site-factory", "chancela"]);
    assert.equal(consultancy.presetId, "consultancy");

    for (const alias of ["all", "complete", "completa", "stack-completa", "tudo"]) {
      const full = planOrchestration({ preset: alias });
      assert.equal(full.components.length, 6);
      assert.equal(full.presetId, "full");
    }
    for (const alias of ["so-redoma", "somente-redoma-factory", "mínimo", "site-factory"]) {
      const plan = planOrchestration({ preset: alias });
      assert.equal(plan.components, ["redoma", "site-factory"]);
      assert.equal(plan.presetId, "minimal");
    }
    for (const alias of ["consultoria", "site-consultoria"]) {
      const plan = planOrchestration({ preset: alias });
      assert.equal(plan.components, ["redoma", "site-factory", "chancela"]);
      assert.equal(plan.presetId, "consultancy");
    }

    const explicit = planOrchestration({ components: ["site-factory"] });
    assert.equal(explicit.components, ["redoma", "site-factory"]);
    assert.equal(explicit.presetId, null);

    const autoRedoma = planOrchestration({ components: ["chancela"] });
    assert.equal(autoRedoma.components, ["redoma", "chancela"]);

    const explicitWins = planOrchestration({ preset: "full", components: ["site-factory"] });
    assert.equal(explicitWins.components, ["redoma", "site-factory"]);
    assert.equal(explicitWins.presetId, null);

    const duplicated = planOrchestration({ components: ["site-factory", "site-factory"] });
    assert.equal(duplicated.components, ["redoma", "site-factory"]);

    const onlyRedoma = planOrchestration({ components: ["redoma"] });
    assert.equal(onlyRedoma.components, ["redoma"]);
    assert.equal(stepKeys(onlyRedoma), ["redoma:check"]);

    const unknown = expectThrow(() => planOrchestration({ components: ["foo"] }));
    assert.equal(unknown.status, 400);
    assert(unknown.message.includes("foo"));
    assert(unknown.message.includes("chancela"));

    const unknownPreset = expectThrow(() => planOrchestration({ preset: "inventado" }));
    assert.equal(unknownPreset.status, 400);
    assert(unknownPreset.message.includes("minimal"));

    const empty = expectThrow(() => planOrchestration({ components: [] }));
    assert.equal(empty.status, 400);
    assert(empty.message.includes("ao menos um componente"));

    const notArray = expectThrow(() => planOrchestration({ components: "site-factory" }));
    assert.equal(notArray.status, 400);

    for (const app of ["task-manager", "finance-manager", "moljud-research"]) {
      const error = expectThrow(() => planOrchestration({ components: [app] }));
      assert.equal(error.status, 400);
      assert(error.message.includes("Chancela"));
      assert(error.message.includes("SSO"));
    }
  });

  test("planOrchestration ordena dependências e encadeia passos", () => {
    const full = planOrchestration({ preset: "full" });
    assert.equal(
      full.components,
      ["redoma", "site-factory", "chancela", "task-manager", "finance-manager", "moljud-research"],
    );
    const redomaIndex = full.components.indexOf("redoma");
    const chancelaIndex = full.components.indexOf("chancela");
    for (const app of ["task-manager", "finance-manager", "moljud-research"] as ComponentId[]) {
      assert(redomaIndex < full.components.indexOf(app));
      assert(chancelaIndex < full.components.indexOf(app));
    }
    assert(full.components.includes("site-factory"));

    const keys = stepKeys(full);
    assert.equal(new Set(keys).size, keys.length);
    assert.equal(keys[0], "redoma:check");
    assert.equal(stepByKey(full, "redoma:check").dependsOn, []);
    assert.equal(stepByKey(full, "site-factory:secrets").dependsOn, ["redoma:check"]);
    assert.equal(stepByKey(full, "site-factory:deploy").dependsOn, ["site-factory:secrets"]);
    assert.equal(stepByKey(full, "site-factory:worker-secrets").dependsOn, ["site-factory:deploy"]);
    assert.equal(stepByKey(full, "site-factory:setup").dependsOn, ["site-factory:worker-secrets"]);
    assert.equal(stepByKey(full, "site-factory:domain").dependsOn, ["site-factory:setup"]);
    assert.equal(stepByKey(full, "site-factory:health").dependsOn, ["site-factory:domain"]);
    assert.equal(stepByKey(full, "chancela:clone").dependsOn, ["redoma:check"]);
    assert.equal(stepByKey(full, "chancela:install").dependsOn, ["chancela:clone"]);
    assert.equal(stepByKey(full, "chancela:health").dependsOn, ["chancela:secrets"]);
    for (const app of ["task-manager", "finance-manager", "moljud-research"]) {
      assert.equal(stepByKey(full, `${app}:clone`).dependsOn, ["redoma:check", "chancela:health"]);
      assert.equal(stepByKey(full, `${app}:health`).dependsOn, [`${app}:secrets`]);
    }

    for (const step of full.steps) {
      for (const dependency of step.dependsOn) {
        assert(keys.indexOf(dependency) < keys.indexOf(step.key));
      }
      assert(full.components.includes(step.component));
    }
    assert.equal(stepByKey(full, "chancela:clone").label, "Obter o repositório Chancela");
    assert.equal(stepByKey(full, "task-manager:deploy").label, "Publicar o Task Manager");
    assert.equal(stepByKey(full, "moljud-research:rename").kind, "rename");

    assert(full.manualSteps.some((step) => step.includes("Worker separado")));
    assert(full.manualSteps.some((step) => step.includes("login Google")));
    assert(full.manualSteps.some((step) => step.includes("chk_")));
    assert(full.manualSteps.some((step) => step.includes("research-files")));
    assert(full.manualSteps.some((step) => step.includes("Task Manager")));

    const minimal = planOrchestration({ preset: "minimal" });
    assert.equal(minimal.manualSteps.some((step) => step.includes("login Google")), false);
    assert.equal(minimal.manualSteps.some((step) => step.includes("research-files")), false);
  });

  test("componentWorkerName respeita produção e sandbox", () => {
    assert.equal(componentWorkerName("site-factory", "minha-fabrica", "production"), "minha-fabrica");
    assert.equal(componentWorkerName("site-factory", "minha-fabrica", "sandbox"), "minha-fabrica-sandbox");
    assert.equal(componentWorkerName("chancela", "minha-fabrica", "production"), "chancela");
    assert.equal(componentWorkerName("chancela", "minha-fabrica", "sandbox"), "chancela-sandbox");
    assert.equal(componentWorkerName("task-manager", "minha-fabrica", "production"), "task-manager");
    assert.equal(componentWorkerName("moljud-research", "minha-fabrica", "sandbox"), "moljud-research-sandbox");
    assert.equal(componentWorkerName("redoma", "minha-fabrica", "production"), "");
    assert.equal(componentWorkerName("redoma", "minha-fabrica", "sandbox"), "");
  });

  test("validateIntegrations normaliza URL, Google, e-mail e chaves", () => {
    assert.equal(
      validateIntegrations({}, { components: ["redoma", "site-factory"], adminEmail: "admin@exemplo.com" }),
      {
        chancelaUrl: null,
        chancelaGoogle: null,
        chancelaRootEmail: null,
        chancelaApiKeys: {},
        resendApiKey: null,
      },
    );

    const context = { components: ["redoma", "chancela", "task-manager"] as ComponentId[], adminEmail: "admin@exemplo.com" };
    const url = validateIntegrations({ chancelaUrl: " https://chancela.exemplo.com/// " }, context);
    assert.equal(url.chancelaUrl, "https://chancela.exemplo.com");

    const invalidUrl = expectThrow(() => validateIntegrations({ chancelaUrl: "chancela" }, context));
    assert.equal(invalidUrl.status, 400);
    assert(invalidUrl.message.includes("URL"));
    const wrongProtocol = expectThrow(() => validateIntegrations({ chancelaUrl: "ftp://chancela.exemplo.com" }, context));
    assert.equal(wrongProtocol.status, 400);

    const halfGoogle = expectThrow(() => validateIntegrations({ chancelaGoogleClientId: "id" }, context));
    assert.equal(halfGoogle.status, 400);
    const halfSecret = expectThrow(() => validateIntegrations({ chancelaGoogleClientSecret: "segredo" }, context));
    assert.equal(halfSecret.status, 400);

    const google = validateIntegrations(
      {
        chancelaGoogleClientId: " id.apps.googleusercontent.com ",
        chancelaGoogleClientSecret: " segredo ",
      },
      context,
    );
    assert.equal(google.chancelaGoogle, { clientId: "id.apps.googleusercontent.com", clientSecret: "segredo" });

    assert.equal(
      expectThrow(() =>
        validateIntegrations({ chancelaGoogleClientId: "x".repeat(501), chancelaGoogleClientSecret: "s" }, context),
      ).status,
      400,
    );
    assert.equal(
      expectThrow(() =>
        validateIntegrations({ chancelaGoogleClientId: "id", chancelaGoogleClientSecret: "x".repeat(2001) }, context),
      ).status,
      400,
    );

    const root = validateIntegrations({ chancelaRootEmail: " Raiz@Exemplo.com " }, context);
    assert.equal(root.chancelaRootEmail, "raiz@exemplo.com");
    assert.equal(expectThrow(() => validateIntegrations({ chancelaRootEmail: "raiz" }, context)).status, 400);

    assert.equal(validateIntegrations({ resendApiKey: " re_123 " }, context).resendApiKey, "re_123");
    assert.equal(validateIntegrations({ resendApiKey: "" }, context).resendApiKey, null);
    assert.equal(expectThrow(() => validateIntegrations({ resendApiKey: "x".repeat(2001) }, context)).status, 400);

    const objectKeys = validateIntegrations(
      {
        chancelaApiKeys: {
          "task-manager": " chk_task ",
          "finance-manager": "chk_fin",
        },
      },
      context,
    );
    // Só o app selecionado é mantido; chaves de componentes fora do plano são ignoradas.
    assert.equal(objectKeys.chancelaApiKeys, { "task-manager": "chk_task" });

    const flatKeys = validateIntegrations(
      {
        chancelaKeyTask: "chk_flat",
        chancelaKeyFinance: "chk_finance",
        chancelaKeyResearch: "chk_research",
      },
      { components: ["redoma", "chancela", "task-manager", "finance-manager", "moljud-research"], adminEmail: "a@b.com" },
    );
    assert.equal(flatKeys.chancelaApiKeys, {
      "task-manager": "chk_flat",
      "finance-manager": "chk_finance",
      "moljud-research": "chk_research",
    });

    assert.equal(
      expectThrow(() =>
        validateIntegrations({ chancelaApiKeys: { "task-manager": "chk com espaco" } }, context),
      ).status,
      400,
    );
    assert.equal(
      expectThrow(() =>
        validateIntegrations({ chancelaApiKeys: { "task-manager": "x".repeat(501) } }, context),
      ).status,
      400,
    );

    // Componente não selecionado com chave inválida não derruba o assistente.
    const ignored = validateIntegrations(
      { chancelaApiKeys: { "finance-manager": "chave invalida" } },
      { components: ["redoma", "chancela"], adminEmail: "admin@exemplo.com" },
    );
    assert.equal(ignored.chancelaApiKeys, {});
  });

  test("componentSecrets monta segredos e lista o que falta", () => {
    assert.equal(componentSecrets("redoma", runtimeContext()), { values: {}, missing: [] });
    assert.equal(componentSecrets("site-factory", runtimeContext()), {
      values: { FACTORY_MASTER_KEY: "chave-mestra", FACTORY_SETUP_TOKEN: "token-setup" },
      missing: [],
    });

    const googleIntegrations: IntegrationInput = {
      ...NO_INTEGRATIONS,
      chancelaUrl: "https://chancela.exemplo.com",
      chancelaGoogle: { clientId: "id", clientSecret: "segredo" },
      chancelaRootEmail: "raiz@exemplo.com",
    };
    assert.equal(componentSecrets("chancela", runtimeContext({ integrations: googleIntegrations })), {
      values: {
        CHANCELA_INTERNAL_AUTH_TYPE: "google",
        CHANCELA_GOOGLE_CLIENT_ID: "id",
        CHANCELA_GOOGLE_CLIENT_SECRET: "segredo",
        CHANCELA_FIRST_ROOT_EMAIL: "raiz@exemplo.com",
      },
      missing: [],
    });

    assert.equal(componentSecrets("chancela", runtimeContext()), {
      values: {
        CHANCELA_INTERNAL_AUTH_TYPE: "google",
        CHANCELA_FIRST_ROOT_EMAIL: "admin@exemplo.com",
      },
      missing: ["CHANCELA_GOOGLE_CLIENT_ID", "CHANCELA_GOOGLE_CLIENT_SECRET"],
    });

    assert.equal(componentSecrets("chancela", runtimeContext({ adminEmail: "" })), {
      values: { CHANCELA_INTERNAL_AUTH_TYPE: "google" },
      missing: [
        "CHANCELA_GOOGLE_CLIENT_ID",
        "CHANCELA_GOOGLE_CLIENT_SECRET",
        "CHANCELA_FIRST_ROOT_EMAIL",
      ],
    });

    const appIntegrations: IntegrationInput = {
      ...NO_INTEGRATIONS,
      chancelaUrl: "https://chancela.exemplo.com",
      chancelaApiKeys: { "task-manager": "chk_task" },
    };
    assert.equal(componentSecrets("task-manager", runtimeContext({ integrations: appIntegrations })), {
      values: {
        CHANCELA_URL: "https://chancela.exemplo.com",
        CHANCELA_API_KEY: "chk_task",
      },
      missing: [],
    });

    assert.equal(componentSecrets("task-manager", runtimeContext()), {
      values: {},
      missing: ["CHANCELA_URL", "CHANCELA_API_KEY"],
    });

    assert.equal(
      componentSecrets(
        "task-manager",
        runtimeContext({
          chancelaUrl: "https://chancela-efetivo.exemplo.com",
          integrations: appIntegrations,
        }),
      ).values.CHANCELA_URL,
      "https://chancela-efetivo.exemplo.com",
    );

    const financeIntegrations: IntegrationInput = {
      ...NO_INTEGRATIONS,
      chancelaUrl: "https://chancela.exemplo.com",
      chancelaApiKeys: { "finance-manager": "chk_fin" },
      resendApiKey: "re_123",
    };
    assert.equal(componentSecrets("finance-manager", runtimeContext({ integrations: financeIntegrations })), {
      values: {
        CHANCELA_URL: "https://chancela.exemplo.com",
        CHANCELA_API_KEY: "chk_fin",
        RESEND_API_KEY: "re_123",
      },
      missing: [],
    });

    const financeWithoutResend = componentSecrets(
      "finance-manager",
      runtimeContext({
        integrations: { ...NO_INTEGRATIONS, chancelaUrl: "https://chancela.exemplo.com" },
      }),
    );
    assert.equal(financeWithoutResend.values.RESEND_API_KEY, undefined);
    assert.equal(financeWithoutResend.missing, ["CHANCELA_API_KEY"]);

    assert.equal(
      componentSecrets("moljud-research", runtimeContext({ integrations: appIntegrations })),
      {
        values: { CHANCELA_URL: "https://chancela.exemplo.com" },
        missing: ["CHANCELA_API_KEY"],
      },
    );
  });

  test("buildManualChecklist cobre Chancela, R2 e Site Factory sem duplicatas", () => {
    const full = planOrchestration({ preset: "full" });
    const integrations: IntegrationInput = {
      chancelaUrl: "https://chancela.exemplo.com",
      chancelaGoogle: { clientId: "id", clientSecret: "segredo" },
      chancelaRootEmail: "raiz@exemplo.com",
      chancelaApiKeys: {
        "task-manager": "chk_task",
        "finance-manager": "chk_fin",
        "moljud-research": "chk_research",
      },
      resendApiKey: null,
    };
    const items = buildManualChecklist(full, {
      adminEmail: "admin@exemplo.com",
      workerUrls: {
        chancela: "https://chancela.exemplo.com",
        "site-factory": "https://factory.exemplo.com",
      },
      integrations,
    });

    assert(items.length > 0);
    assert.equal(new Set(items).size, items.length);
    assert(items.some((item) => item.includes("raiz@exemplo.com")));
    assert(items.some((item) => item.includes("Task Manager") && item.includes("chk_")));
    assert(items.some((item) => item.includes("Finance Manager")));
    assert(items.some((item) => item.includes("Moljud Research")));
    assert(items.some((item) => item.includes("research-files")));
    assert(items.some((item) => item.includes("binding FILES")));
    assert(items.some((item) => item.includes("https://factory.exemplo.com/admin")));
    assert(items.some((item) => item.includes("Consultoria editorial")));
    // Com todas as credenciais informadas, não sobra passo de chave ausente.
    assert(items.every((item) => !item.includes("CHANCELA_API_KEY")));
    assert(items.every((item) => !item.includes("CHANCELA_GOOGLE_CLIENT_ID")));
    assert(items.every((item) => !item.includes("Informe o endereço público do Chancela")));

    const missing = buildManualChecklist(full, { adminEmail: "admin@exemplo.com" });
    assert.equal(new Set(missing).size, missing.length);
    assert(missing.some((item) => item.includes("CHANCELA_GOOGLE_CLIENT_ID")));
    assert(missing.some((item) => item.includes("/auth/google/callback")));
    assert(missing.some((item) => item.includes("CHANCELA_API_KEY")));
    assert(missing.some((item) => item.includes("Informe o endereço público do Chancela")));
    assert(missing.some((item) => item.includes("admin@exemplo.com")));
    assert(missing.some((item) => item.includes("research-files")));
    assert(missing.some((item) => item.includes("Consultoria editorial")));

    const minimal = planOrchestration({ preset: "minimal" });
    const minimalItems = buildManualChecklist(minimal, { adminEmail: "admin@exemplo.com" });
    assert(minimalItems.some((item) => item.includes("/admin")));
    assert(minimalItems.every((item) => !item.includes("chancela")));
    assert(minimalItems.every((item) => !item.includes("research-files")));

    // Sem duplicatas mesmo quando o plano repete itens do catálogo.
    const repeated = buildManualChecklist(full, { adminEmail: "admin@exemplo.com" });
    assert.equal(new Set(repeated).size, repeated.length);
  });

  test("validateApplyInput mantém o payload antigo e adiciona plano e integrações", () => {
    const legacy = validateApplyInput(APPLY_BASE, APPLY_CONTEXT);
    assert.equal(legacy.workerName, "site-factory");
    assert.equal(legacy.address.url, "https://site-factory.time.workers.dev");
    assert.equal(legacy.setupPayload, {
      mode: "password",
      email: "admin@exemplo.com",
      password: "senha-forte-123",
    });
    assert.equal(legacy.components, ["redoma", "site-factory"]);
    assert.equal(legacy.plan.components, ["redoma", "site-factory"]);
    assert.equal(legacy.plan.presetId, null);
    assert.equal(legacy.plan.steps.length, 7);
    assert.equal(legacy.integrations, NO_INTEGRATIONS);

    const apps = validateApplyInput(
      {
        ...APPLY_BASE,
        components: ["finance-manager", "chancela"],
        chancelaUrl: "https://chancela.exemplo.com/",
        chancelaApiKeys: { "finance-manager": "chk_fin" },
      },
      APPLY_CONTEXT,
    );
    assert.equal(apps.components, ["redoma", "chancela", "finance-manager"]);
    assert.equal(apps.plan.presetId, null);
    assert.equal(apps.plan.components, ["redoma", "chancela", "finance-manager"]);
    assert.equal(apps.integrations.chancelaUrl, "https://chancela.exemplo.com");
    assert.equal(apps.integrations.chancelaApiKeys, { "finance-manager": "chk_fin" });
    assert.equal(apps.workerName, "site-factory");

    const full = validateApplyInput({ ...APPLY_BASE, preset: "full" }, APPLY_CONTEXT);
    assert.equal(full.components.length, 6);
    assert.equal(full.plan.presetId, "full");

    const sandbox = validateApplyInput(
      { ...APPLY_BASE, target: "sandbox", components: ["chancela"] },
      APPLY_CONTEXT,
    );
    assert.equal(sandbox.target, "sandbox");
    assert.equal(sandbox.workerName, "site-factory-sandbox");
    assert.equal(sandbox.components, ["redoma", "chancela"]);

    assert.equal(
      expectThrow(() => validateApplyInput({ ...APPLY_BASE, components: ["foo"] }, APPLY_CONTEXT)).status,
      400,
    );
    assert.equal(
      expectThrow(() => validateApplyInput({ ...APPLY_BASE, components: [] }, APPLY_CONTEXT)).status,
      400,
    );
    const dependency = expectThrow(() =>
      validateApplyInput({ ...APPLY_BASE, components: ["task-manager"] }, APPLY_CONTEXT),
    );
    assert.equal(dependency.status, 400);
    assert(dependency.message.includes("Chancela"));
    assert.equal(
      expectThrow(() =>
        validateApplyInput(
          { ...APPLY_BASE, components: ["chancela"], chancelaUrl: "invalida" },
          APPLY_CONTEXT,
        ),
      ).status,
      400,
    );
    // O payload antigo continua falhando primeiro nas validações já existentes.
    assert.equal(
      expectThrow(() => validateApplyInput({ ...APPLY_BASE, confirmed: false, components: ["foo"] }, APPLY_CONTEXT)).message,
      "Confirme a publicação na tela 4 antes de continuar.",
    );
  });
}
