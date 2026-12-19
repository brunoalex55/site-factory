#!/usr/bin/env node
// Downloads the Redoma engine into redoma/ and deps/ when they are not present.
//
// The Factory repository keeps only its own code. The engine is a build
// dependency fetched from the official Redoma repository, exactly like the
// engine's own `npm run update` does. Both folders are gitignored, so a fresh
// clone starts without them and this script fills them in.
//
// Usage:
//   node scripts/bootstrap.mjs            # download only if missing
//   node scripts/bootstrap.mjs --force    # download again, replacing both folders
//
// The source can be pinned in package.json:
//   "redoma": { "updateFrom": "https://github.com/OWNER/REPO.git#main" }
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ENGINE = join(ROOT, "redoma");
const DEPS = join(ROOT, "deps");
const DEFAULT_SOURCE = "https://github.com/Moljud-Open-Source/Redoma.git#main";
const FORCE = process.argv.includes("--force");

function say(message) {
  process.stdout.write(`${message}\n`);
}

function fail(message, hint) {
  process.stderr.write(`\n✗ ${message}\n`);
  if (hint) process.stderr.write(`→ ${hint}\n`);
  process.stderr.write("\n");
  process.exit(1);
}

function run(command, args, cwd) {
  return spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function sourceFromPackage() {
  try {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    const spec = String(pkg.redoma?.updateFrom ?? "").trim() || DEFAULT_SOURCE;
    const hash = spec.lastIndexOf("#");
    return {
      url: hash > 0 ? spec.slice(0, hash) : spec,
      ref: hash > 0 ? spec.slice(hash + 1) : "HEAD",
      label: spec,
    };
  } catch {
    return { url: DEFAULT_SOURCE.split("#")[0], ref: "main", label: DEFAULT_SOURCE };
  }
}

function engineVersion() {
  try {
    return JSON.parse(readFileSync(join(ENGINE, "package.json"), "utf8")).version ?? "unknown";
  } catch {
    return "unknown";
  }
}

// The engine currently generates `wrangler.jsonc` with `assets.not_found_handling`
// and a 2026 compatibility date. Since 2025-04-01 Cloudflare serves the static
// 404 page for browser navigation requests (Sec-Fetch-Mode: navigate) without
// invoking the Worker, so every server-rendered route breaks in the browser.
// This flag restores the old Worker-first behavior for navigation requests.
// Remove this workaround once the Redoma engine includes the flag itself.
function applyEnginePatch() {
  const target = join(ENGINE, "tools", "config.ts");
  if (!existsSync(target)) return;
  const text = readFileSync(target, "utf8");
  if (text.includes("assets_navigation_has_no_effect")) return;
  const needle = "compatibility_date: COMPATIBILITY_DATE,";
  if (!text.includes(needle)) {
    fail(
      "Não foi possível aplicar o ajuste de compatibilidade do Redoma.",
      "Atualize o Redoma ou remova o ajuste em scripts/bootstrap.mjs.",
    );
  }
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const insert = [
    needle,
    "    // Navigation requests must reach the Worker even with a custom 404 page.",
    '    compatibility_flags: ["assets_navigation_has_no_effect"],',
  ].join(eol);
  writeFileSync(target, text.replace(needle, insert));
}

function alreadyInstalled() {
  return existsSync(join(ENGINE, "cli.js")) && existsSync(join(DEPS, "index.ts"));
}

function download(source) {
  const folder = mkdtempSync(join(tmpdir(), "site-factory-redoma-"));
  const cleanUp = () => rmSync(folder, { recursive: true, force: true });
  const steps = [
    ["init", "-q"],
    ["fetch", "-q", "--depth", "1", "--no-tags", source.url, source.ref],
    ["checkout", "-q", "FETCH_HEAD"],
  ];

  for (const step of steps) {
    const result = run("git", step, folder);
    if (result.error) {
      cleanUp();
      fail(
        `Não foi possível executar o git: ${result.error.message}`,
        "Instale o Git (https://git-scm.com) e rode `npm install` novamente.",
      );
    }
    if (result.status !== 0) {
      const reason = (result.stderr || "").trim().split("\n").pop() ?? "";
      cleanUp();
      fail(
        `Não foi possível baixar o Redoma de ${source.label}${reason ? `: ${reason}` : "."}`,
        "Verifique a conexão e o endereço em package.json → redoma.updateFrom. Depois rode `npm install` novamente.",
      );
    }
  }

  for (const needed of ["redoma/cli.js", "deps/index.ts"]) {
    if (!existsSync(join(folder, needed))) {
      cleanUp();
      fail(
        `${source.label} não parece ser o repositório do Redoma (falta ${needed}).`,
        "Confira package.json → redoma.updateFrom.",
      );
    }
  }

  return { folder, cleanUp };
}

if (alreadyInstalled() && !FORCE) {
  applyEnginePatch();
  say(`✓ Redoma ${engineVersion()} já está em redoma/ e deps/.`);
  process.exit(0);
}

const source = sourceFromPackage();
say(`Baixando o motor Redoma de ${source.label}...`);
const fetched = download(source);

try {
  for (const folder of ["redoma", "deps"]) {
    const target = join(ROOT, folder);
    rmSync(target, { recursive: true, force: true });
    cpSync(join(fetched.folder, folder), target, { recursive: true });
  }
} finally {
  fetched.cleanUp();
}

applyEnginePatch();

if (!alreadyInstalled()) {
  fail("O download terminou, mas redoma/ e deps/ não ficaram completos.", "Tente novamente com `node scripts/bootstrap.mjs --force`.");
}

say(`✓ Redoma ${engineVersion()} pronto em redoma/ e deps/ (não versionados).`);
