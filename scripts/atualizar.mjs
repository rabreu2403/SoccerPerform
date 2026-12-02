// Updates SportPerform on Replit with the latest code from GitHub: npm run atualizar
//
// Steps (each one logged on screen and in logs/atualizar-<data>.log):
//   1. checks (Git, database)            5. tests and type check
//   2. database backup (backups/)        6. database migration, then checks the tables
//   3. saves local edits as a .patch     7. production build
//   4. downloads the new version         8. how to restart, and npm run verificar
// If any step from 4 on fails, the code goes back to the previous version automatically.
// The database is never rolled back on its own: migrations only add things, and the backup
// from step 2 can be restored by hand (command shown at the end).
//
// Options: --branch NAME (default main) · --rapido (skip tests) · --backup-obrigatorio (stop if backup fails)
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeBackup } from "./backup.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);

const args = process.argv.slice(2);
const opt = (name) => args.includes(name);
const branch = args.includes("--branch") ? args[args.indexOf("--branch") + 1] : "main";
if (!branch || branch.startsWith("--")) {
  console.error("Use: npm run atualizar -- --branch NOME");
  process.exit(2);
}

const stamp = new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
fs.mkdirSync("logs", { recursive: true });
const logFile = path.join("logs", `atualizar-${stamp}.log`);
const log = (line) => fs.appendFileSync(logFile, line + "\n");
const green = (s) => `\x1b[1;32m${s}\x1b[0m`;
const red = (s) => `\x1b[1;31m${s}\x1b[0m`;
const yellow = (s) => `\x1b[1;33m${s}\x1b[0m`;

let stepNo = 0;
function step(title) {
  stepNo++;
  const line = `\n[${stepNo}] ${title}`;
  console.log(green(line));
  log(`${new Date().toISOString()} ${line.trim()}`);
}
function info(msg) {
  console.log(msg);
  log(msg);
}
function warn(msg) {
  console.log(yellow(`Aviso: ${msg}`));
  log(`AVISO: ${msg}`);
}

/** Runs a command, streams output to screen and log. Returns { ok, out }. */
function run(cmd, cmdArgs, { quiet = false } = {}) {
  log(`$ ${cmd} ${cmdArgs.join(" ")}`);
  const r = spawnSync(cmd, cmdArgs, { encoding: "utf8", env: process.env, maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
  log(out.trimEnd());
  if (!quiet && out.trim()) console.log(out.trimEnd().split("\n").slice(-25).join("\n"));
  return { ok: !r.error && r.status === 0, out: out.trim() };
}
const git = (...a) => run("git", a, { quiet: true });

let previous = null;
let codeChanged = false;

function rollback(reason) {
  console.log(red(`\nFALHOU: ${reason}`));
  log(`FALHOU: ${reason}`);
  if (previous && codeChanged) {
    console.log(yellow(`Voltando o código para a versão anterior (${previous.slice(0, 7)})…`));
    log("ROLLBACK");
    const back = git("reset", "--hard", previous);
    const deps = run("npm", ["ci", "--no-audit", "--no-fund"], { quiet: true });
    const build = run("npm", ["run", "build"], { quiet: true });
    if (back.ok && deps.ok && build.ok) info("O código voltou para a versão anterior e o app continua funcionando como antes.");
    else warn("Não consegui voltar tudo sozinho. Rode 'git reset --hard " + previous + " && npm ci && npm run build' e avise o Claude.");
  } else {
    info("Nada foi alterado no código.");
  }
  info(`Detalhes no arquivo ${logFile}. Envie esse arquivo ao Claude se precisar de ajuda.`);
  process.exit(1);
}

info(`SportPerform: atualização iniciada em ${new Date().toLocaleString("pt-BR")} (branch ${branch})`);

// 1. Checks
step("Verificações");
if (!git("rev-parse", "--is-inside-work-tree").ok) rollback("esta pasta não é um repositório Git. Importe o projeto do GitHub no Replit.");
previous = git("rev-parse", "HEAD").out;
info(`Versão atual: ${git("log", "-1", "--format=%h %s").out}`);
if (process.env.DATABASE_URL) info("Banco: PostgreSQL (DATABASE_URL).");
else warn("DATABASE_URL não definido: usando o banco embutido de desenvolvimento (.data).");

// 2. Database backup
step("Backup do banco");
const b = makeBackup("atualizar");
if (b.ok && b.file) info(`Backup salvo em ${path.relative(ROOT, b.file)}${b.bytes ? ` (${(b.bytes / 1048576).toFixed(1)} MB)` : ""}.`);
else if (b.ok) info(`Nada para copiar (${b.note}).`);
else if (opt("--backup-obrigatorio")) rollback(`backup falhou (${b.error})`);
else warn(`backup falhou (${b.error}). A atualização continua, porque as migrações só acrescentam. Use --backup-obrigatorio para parar nesse caso.`);

// 3. Local edits
step("Alterações locais");
const dirty = git("status", "--porcelain", "--untracked-files=no").out;
if (dirty) {
  fs.mkdirSync("backups", { recursive: true });
  const patch = path.join("backups", `alteracoes-locais-${stamp}.patch`);
  fs.writeFileSync(patch, git("diff", "HEAD").out + "\n");
  warn(`havia arquivos alterados aqui no Replit. Foram salvos em ${patch} e serão substituídos pela versão do GitHub.`);
} else info("Nenhuma.");

// 4. Download the new version
step(`Baixando a versão mais nova de '${branch}' do GitHub`);
const lockBefore = git("rev-parse", "HEAD:package-lock.json").out;
if (!git("fetch", "origin", branch).ok) rollback("não consegui acessar o GitHub. Confira a conexão do Replit com o GitHub (Tools > Git).");
codeChanged = true;
if (!git("reset", "--hard", `origin/${branch}`).ok) rollback(`não consegui usar origin/${branch}.`);
const current = git("rev-parse", "HEAD").out;
if (current === previous) info(`Já estava na versão mais nova (${git("log", "-1", "--format=%h %s").out}).`);
else {
  info(`Atualizado: ${previous.slice(0, 7)} -> ${current.slice(0, 7)}`);
  info(git("log", "--format=  - %h %s", `${previous}..${current}`).out || "  (histórico diferente)");
}

// Dependencies
const lockAfter = git("rev-parse", "HEAD:package-lock.json").out;
if (lockBefore !== lockAfter || !fs.existsSync("node_modules")) {
  step("Instalando dependências");
  if (!run("npm", ["ci", "--no-audit", "--no-fund"]).ok) rollback("a instalação das dependências falhou.");
} else {
  step("Dependências sem mudança");
}

// 5. Tests
if (opt("--rapido")) {
  step("Testes pulados (--rapido)");
} else {
  step("Verificação de tipos e testes");
  if (!run("npm", ["run", "typecheck"]).ok) rollback("a verificação de tipos falhou.");
  const t = run("npm", ["test"], { quiet: true });
  const summary = t.out.split("\n").filter((l) => /Tests|Test Files|FAIL/.test(l)).join("\n");
  info(summary || t.out.split("\n").slice(-5).join("\n"));
  if (!t.ok) rollback("os testes falharam.");
}

// 6. Migration + check
step("Atualizando o banco de dados");
const m = run("npm", ["run", "--silent", "migrate"]);
if (!m.ok) rollback("a migração do banco falhou. O banco não foi alterado de forma destrutiva; o backup está em backups/.");
if (!/Banco atualizado: \d+ tabelas/.test(m.out)) rollback("não consegui confirmar as tabelas depois da migração.");

// 7. Build
step("Gerando a versão de produção");
if (!run("npm", ["run", "build"], { quiet: true }).ok) rollback("a geração da versão de produção falhou.");
info("OK.");

// 8. Done
step("Pronto");
const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
info(`Versão ${version} (${git("log", "-1", "--format=%h %s").out}) pronta.`);
console.log(`
Agora:
  1. Clique em ${green("Stop")} e depois em ${green("Run")}. Sem reiniciar, o servidor continua com o código antigo.
  2. Quando o app abrir, rode ${green("npm run verificar")} para confirmar que a versão nova está no ar.
  3. Se o app estiver publicado, abra Deploy/Publishing e clique em ${green("Republish")}.
     Leia o SQL proposto: se aparecer DROP, cancele e rode "npm run migrate" de novo.
     Nunca escolha "Copy your development database".
${b.ok && b.file && b.file.endsWith(".dump") ? `\nEm emergência, restaurar o backup (substitui os dados atuais):\n  pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" ${path.relative(ROOT, b.file)}\n` : ""}Log completo: ${logFile}`);
log("SUCESSO");
