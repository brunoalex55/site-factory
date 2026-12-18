import type { Tests } from "../deps/testing.ts";
import {
  parseSandboxArgs,
  sandboxWorkerName,
  validWorkerName,
  wranglerDeployArgs,
} from "./deploy-target.ts";

export default function ({ test, assert }: Tests) {
  test("deriva o nome do Worker de sandbox a partir do de produção", () => {
    assert.equal(sandboxWorkerName("site-factory"), "site-factory-sandbox");
    assert.equal(sandboxWorkerName("site-factory", "loja-testes"), "loja-testes");
    assert.equal(sandboxWorkerName("site-factory", "  loja-testes  "), "loja-testes");
    assert(validWorkerName("site-factory-sandbox"));
  });

  test("encurta nomes longos sem passar do limite e sem hífen no fim", () => {
    const base = "a".repeat(50);
    const derived = sandboxWorkerName(base);
    assert.equal(derived.length <= 50, true);
    assert(derived.endsWith("-sandbox"));
    assert(validWorkerName(derived));

    // O hífen que sobraria no corte não pode virar "--sandbox".
    const nearEdge = `${"b".repeat(40)}-${"c".repeat(8)}`;
    const derivedEdge = sandboxWorkerName(nearEdge);
    assert.equal(derivedEdge.includes("--sandbox"), false);
    assert(validWorkerName(derivedEdge));
  });

  test("recusa nome igual ao de produção ou inválido", () => {
    let error = "";
    try {
      sandboxWorkerName("site-factory", "site-factory");
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    }
    assert(error.includes("diferente do de produção"), "o nome do sandbox não pode sobrescrever a produção");

    error = "";
    try {
      sandboxWorkerName("site-factory", "Sandbox_Inválido");
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    }
    assert(error.includes("Nome do Worker de sandbox inválido"));
  });

  test("argumentos do Wrangler apontam para o Worker de sandbox e separam o nome do Redoma", () => {
    const args = wranglerDeployArgs("site-factory-sandbox", { dryRun: true });
    assert.equal(args.includes("deploy"), true);
    assert.equal(args[args.indexOf("--name") + 1], "site-factory-sandbox");
    assert.equal(args[args.indexOf("--var") + 1], "REDOMA_NAME:site-factory-sandbox");
    assert.equal(args.includes("--dry-run"), true);
    assert.equal(wranglerDeployArgs("site-factory-sandbox").includes("--dry-run"), false);
  });

  test("lê opções de deploy e de secrets", () => {
    const deployOptions = parseSandboxArgs(["--dry-run", "--name", "testes", "--skip-checks"]);
    assert.equal(deployOptions.command, "deploy");
    assert.equal(deployOptions.dryRun, true);
    assert.equal(deployOptions.skipChecks, true);
    assert.equal(deployOptions.workerName, "testes");

    const listOptions = parseSandboxArgs(["secret", "list", "--name=testes"]);
    assert.equal(listOptions.command, "secret");
    assert.equal(listOptions.action, "list");
    assert.equal(listOptions.workerName, "testes");

    const setOptions = parseSandboxArgs(["secret", "set", "FACTORY_MASTER_KEY", "--name", "testes"]);
    assert.equal(setOptions.action, "set");
    assert.equal(setOptions.secretName, "FACTORY_MASTER_KEY");

    const helpOptions = parseSandboxArgs(["secret"]);
    assert.equal(helpOptions.command, "secret");
    assert.equal(helpOptions.help, true);

    let error = "";
    try {
      parseSandboxArgs(["secret", "set"]);
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught);
    }
    assert(error.includes("Informe o nome do secret"));
  });
}
