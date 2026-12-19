import type { Tests } from "../deps/testing.ts";
import {
  COMPONENT_CATALOG,
  componentSecrets,
  planOrchestration,
  validateApplyInput,
  validateIntegrations,
  WizardError,
  type CloudflareZone,
  type IntegrationInput,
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
  email: "admin@exemplo.com",
  mode: "password",
  password: "senha-forte-123",
  addressKind: "workers",
};
const NO_INTEGRATIONS: IntegrationInput = {
  chancelaUrl: null,
  chancelaGoogle: null,
  chancelaRootEmail: null,
  chancelaApiKeys: {},
  resendApiKey: null,
};

function runtimeContext(overrides: Partial<RuntimeSecretContext> = {}): RuntimeSecretContext {
  return {
    masterKey: "chave-mestra-fake",
    setupToken: "token-setup-fake",
    adminEmail: "admin@exemplo.com",
    integrations: NO_INTEGRATIONS,
    ...overrides,
  };
}

export default function ({ test, assert }: Tests) {
  test("catálogo fixo não contém caminhos, repositórios ou nomes de Worker inseguros", () => {
    const directories = new Set<string>();
    for (const component of COMPONENT_CATALOG) {
      if (component.directory !== null) {
        // Os caminhos vêm do catálogo fixo e viram diretórios sob .data/orchestrator.
        assert(/^[a-z0-9][a-z0-9-]*$/.test(component.directory));
        assert.equal(component.directory.includes(".."), false);
        assert.equal(component.directory.includes("/"), false);
        assert.equal(component.directory.includes("\\"), false);
        assert.equal(directories.has(component.directory), false);
        directories.add(component.directory);
      }
      if (component.repo !== null) {
        assert(component.repo.startsWith("https://github.com/Moljud-Open-Source/"));
        assert(component.repo.endsWith(".git"));
        assert.equal(/[\s"'`]/.test(component.repo), false);
      }
      if (component.branch !== null) {
        assert(/^[A-Za-z0-9._/-]+$/.test(component.branch));
        assert.equal(component.branch.includes(".."), false);
        assert.equal(component.branch.startsWith("-"), false);
      }
      if (component.workerName !== null) {
        assert(/^[a-z0-9][a-z0-9-]*$/.test(component.workerName));
      }
      for (const secret of component.secrets) {
        assert(/^[A-Z][A-Z0-9_]*$/.test(secret.name));
      }
    }
  });

  test("planOrchestration rejeita componentes, presets e chaves de protótipo inválidos", () => {
    for (const bad of [
      ["__proto__"],
      ["constructor"],
      ["toString"],
      [null],
      [42],
      [{}],
      [["site-factory"]],
      ["site-factory", "foo/bar"],
    ] as unknown[][]) {
      assert.equal(expectThrow(() => planOrchestration({ components: bad })).status, 400);
    }
    for (const preset of ["__proto__", "constructor", "toString", "minimal/../full", "minimal\u0000"]) {
      assert.equal(expectThrow(() => planOrchestration({ preset })).status, 400);
    }
    assert.equal(expectThrow(() => planOrchestration({ components: "site-factory" })).status, 400);
    assert.equal(expectThrow(() => planOrchestration({ components: { 0: "site-factory" } })).status, 400);

    // O plano nunca sai do catálogo fixo, mesmo com entradas repetidas.
    const plan = planOrchestration({ preset: "full" });
    assert(plan.components.every((id) => COMPONENT_CATALOG.some((component) => component.id === id)));
    assert(plan.steps.every((step) => plan.components.includes(step.component)));
    assert.equal(new Set(plan.steps.map((step) => step.key)).size, plan.steps.length);
  });

  test("validateIntegrations rejeita esquemas e credenciais não http(s)", () => {
    const context = { components: ["redoma", "chancela"] as const, adminEmail: "admin@exemplo.com" };
    // readonly array compatível com ComponentId[] em tempo de execução; tipagem via cast abaixo.
    const ctx = { components: [...context.components], adminEmail: context.adminEmail };
    for (const value of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "ftp://chancela.exemplo.com", "//chancela.exemplo.com", "file:///etc/passwd"]) {
      assert.equal(expectThrow(() => validateIntegrations({ chancelaUrl: value }, ctx)).status, 400);
    }
  });

  test("validateIntegrations normaliza URL http(s) do Chancela", () => {
    const ctx = { components: ["redoma", "chancela"] as ("redoma" | "chancela")[], adminEmail: "admin@exemplo.com" };
    const integrations = validateIntegrations({ chancelaUrl: "  https://chancela.exemplo.com///  " }, ctx);
    assert.equal(integrations.chancelaUrl, "https://chancela.exemplo.com");
    assert.equal(validateIntegrations({ chancelaUrl: "   " }, ctx).chancelaUrl, null);
  });

  test("validateIntegrations valida chaves do Chancela e não propaga segredos de apps fora do plano", () => {
    const ctx = {
      components: ["redoma", "chancela", "task-manager"] as ("redoma" | "chancela" | "task-manager")[],
      adminEmail: "admin@exemplo.com",
    };
    assert.equal(
      expectThrow(() => validateIntegrations({ chancelaApiKeys: { "task-manager": "chk_com espaco" } }, ctx)).status,
      400,
    );
    assert.equal(
      expectThrow(() => validateIntegrations({ chancelaApiKeys: { "task-manager": "k".repeat(501) } }, ctx)).status,
      400,
    );
    const integrations = validateIntegrations(
      {
        chancelaUrl: "https://chancela.exemplo.com",
        chancelaGoogleClientId: "id-fake.apps.googleusercontent.com",
        chancelaGoogleClientSecret: "segredo-google-fake",
        chancelaApiKeys: {
          "task-manager": "chk_task_fake",
          "finance-manager": "chk_fin_fake",
          "moljud-research": "chk_research_fake",
        },
        resendApiKey: "re_chave_fake",
      },
      ctx,
    );
    assert.equal(integrations.chancelaApiKeys, { "task-manager": "chk_task_fake" });
  });

  test("validateApplyInput mantém limites de senha/credenciais e rejeita componentes maliciosos", () => {
    assert.equal(
      expectThrow(() => validateApplyInput({ ...APPLY_BASE, password: "x".repeat(201) }, APPLY_CONTEXT)).status,
      400,
    );
    assert.equal(
      expectThrow(() =>
        validateApplyInput(
          {
            ...APPLY_BASE,
            mode: "google",
            googleClientId: "id-fake",
            googleClientSecret: "s".repeat(2001),
          },
          APPLY_CONTEXT,
        ),
      ).status,
      400,
    );
    for (const bad of [["__proto__"], ["constructor"], [42], [{}], { 0: "site-factory" }]) {
      assert.equal(expectThrow(() => validateApplyInput({ ...APPLY_BASE, components: bad }, APPLY_CONTEXT)).status, 400);
    }
  });

  test("componentSecrets preenche os segredos do Site Factory e lista ausentes dos apps", () => {
    const factory = componentSecrets(
      "site-factory",
      runtimeContext({ masterKey: "chave-mestra-fake", setupToken: "token-setup-fake" }),
    );
    assert.equal(factory.values, {
      FACTORY_MASTER_KEY: "chave-mestra-fake",
      FACTORY_SETUP_TOKEN: "token-setup-fake",
    });
    assert.equal(factory.missing, []);

    const app = componentSecrets("task-manager", runtimeContext({ integrations: NO_INTEGRATIONS }));
    assert.equal(app.values, {});
    assert.equal(app.missing, ["CHANCELA_URL", "CHANCELA_API_KEY"]);
  });

  test("componentSecrets não vaza segredos de integrações para componentes que não os usam", () => {
    const integrations: IntegrationInput = {
      chancelaUrl: "https://chancela.exemplo.com",
      chancelaGoogle: { clientId: "id-fake", clientSecret: "segredo-google-fake" },
      chancelaRootEmail: "raiz@exemplo.com",
      chancelaApiKeys: { "task-manager": "chk_task_fake", "finance-manager": "chk_fin_fake" },
      resendApiKey: "re_chave_fake",
    };
    const task = componentSecrets("task-manager", runtimeContext({ integrations }));
    assert.equal(Object.keys(task.values).sort(), ["CHANCELA_API_KEY", "CHANCELA_URL"]);
    assert.equal(Object.values(task.values).includes("segredo-google-fake"), false);
    assert.equal(Object.values(task.values).includes("re_chave_fake"), false);

    const chancela = componentSecrets("chancela", runtimeContext({ integrations }));
    assert.equal(Object.values(chancela.values).includes("chk_task_fake"), false);
    assert.equal(Object.values(chancela.values).includes("re_chave_fake"), false);
  });
}
