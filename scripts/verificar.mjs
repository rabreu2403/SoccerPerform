// Confirms the running app is the version in this folder: npm run verificar
// Waits up to 90 s for http://localhost:$PORT/api/health and compares the commit.
import { execSync } from "node:child_process";

const port = process.env.PORT || 5000;
const expected = execSync("git rev-parse --short HEAD").toString().trim();
const url = `http://localhost:${port}/api/health`;
const deadline = Date.now() + 90_000;
let last = "";
process.stdout.write(`Verificando o app em ${url} (esperando a versão ${expected})`);
while (Date.now() < deadline) {
  try {
    const r = await fetch(url);
    const h = await r.json();
    if (h.commit === expected) {
      console.log(`\nOK: o app está rodando a versão nova (${h.version}, ${h.commit}). Banco: ${h.db ?? "-"}. IA: ${h.ai ? "ligada" : "modo demonstração"}.`);
      process.exit(0);
    }
    last = `rodando ${h.commit ?? "versão desconhecida"}`;
  } catch {
    last = "não respondeu";
  }
  process.stdout.write(".");
  await new Promise((r) => setTimeout(r, 3000));
}
console.log(`\nO app ${last}. Clique em Stop e depois em Run, espere abrir e rode "npm run verificar" de novo.`);
process.exit(1);
