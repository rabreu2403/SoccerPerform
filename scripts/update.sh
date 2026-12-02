#!/usr/bin/env bash
# Updates SportPerform on Replit with the latest code from GitHub.
# Run in the Replit Shell:  bash scripts/update.sh
# Options:
#   --branch NAME   update from another branch (default: main)
#   --skip-tests    skip type check and tests (faster)
set -euo pipefail

BRANCH="main"
RUN_TESTS=1
while [ $# -gt 0 ]; do
  case "$1" in
    --branch) BRANCH="$2"; shift 2 ;;
    --skip-tests) RUN_TESTS=0; shift ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

cd "$(dirname "$0")/.."
step() { printf '\n\033[1;32m==> %s\033[0m\n' "$1"; }
fail() { printf '\n\033[1;31mERRO: %s\033[0m\n' "$1"; exit 1; }

step "Verificando alterações locais"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  git status --short --untracked-files=no
  fail "Há arquivos alterados aqui no Replit. Para não perder nada, salve com 'git stash' (ou descarte com 'git checkout -- .') e rode de novo."
fi

before=$(git rev-parse HEAD)
lock_before=$(git rev-parse HEAD:package-lock.json 2>/dev/null || echo none)

step "Baixando a versão mais nova de '$BRANCH' do GitHub"
git fetch origin "$BRANCH" || fail "Não consegui acessar o GitHub. Confira a conexão do Replit com o GitHub (Tools > Git)."
git checkout "$BRANCH" >/dev/null 2>&1 || git checkout -b "$BRANCH" "origin/$BRANCH"
git merge --ff-only "origin/$BRANCH" || fail "A cópia do Replit divergiu do GitHub. Peça ajuda antes de continuar."
after=$(git rev-parse HEAD)

if [ "$before" = "$after" ]; then
  echo "Já estava na versão mais nova ($(git log -1 --format='%h %s'))."
else
  echo "Atualizado: $(git rev-parse --short "$before") -> $(git rev-parse --short "$after")"
  git log --format='  - %h %s' "$before..$after"
fi

lock_after=$(git rev-parse HEAD:package-lock.json 2>/dev/null || echo none)
if [ "$lock_before" != "$lock_after" ] || [ ! -d node_modules ]; then
  step "Instalando dependências"
  npm ci
else
  step "Dependências sem mudança"
fi

if [ "$RUN_TESTS" = 1 ]; then
  step "Rodando verificação de tipos e testes"
  npm run typecheck || fail "A verificação de tipos falhou. Não reinicie o app; avise o Claude."
  npm test || fail "Os testes falharam. Não reinicie o app; avise o Claude."
fi

step "Atualizando o banco de dados"
npm run migrate

step "Gerando a versão de produção"
npm run build

step "Pronto"
echo "Versão: $(node -p "require('./package.json').version") ($(git log -1 --format='%h %s'))"
echo "Agora:"
echo "  1. Clique em Stop e depois em Run para reiniciar o app de teste."
echo "  2. Se o app estiver publicado, abra Deploy (Publishing) e clique em Redeploy."
