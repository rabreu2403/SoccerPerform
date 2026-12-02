# SportPerform

App para jogadores de base registrarem treinos, jogos, nutrição, hidratação e exames, e compartilharem com treinadores, nutricionista, pais e recrutadores só o que quiserem. Os dados pertencem ao jogador.

## O que tem nesta versão (0.2)

- Cadastro e login para jogador e para os outros perfis (treinadores, preparador físico, nutricionista, recrutador, pais).
- Idioma (português, inglês, espanhol), unidades (métrico ou imperial) e formato de data por usuário. Tudo é gravado em métrico e convertido na tela.
- Chat do jogador:
  - água por texto em qualquer idioma ("bebi 500 ml", "2 garrafas", "I drank 16 oz", "tomé 1 litro");
  - foto do prato: a IA identifica os alimentos e estima porções, calorias e macros; o jogador ajusta (gramas ou P/M/G, conforme o perfil), remove ou adiciona itens e confirma. Só o jogador corrige uma refeição;
  - anotações livres ("joelho com dor") com etiquetas automáticas (dor, sono, cansaço, humor, treino).
- Painel do dia: água e macros contra as metas, sessões dos últimos 28 dias com carga (RPE × minutos) e relação aguda/crônica, último DEXA e sugestões simples.
- Treinos e jogos: entrada manual, com os números do resumo do STATSports quando houver, ou importação do CSV.
- Prints do STATSports, de duas formas: (1) "Prints recentes": o jogador seleciona prints na galeria, o app fica com os dos últimos 5 minutos; (2) "Gravação de tela": o jogador grava a tela do app STATSports com o gravador do celular e envia o vídeo, e o app extrai os quadros diferentes. Nos dois casos a IA marca quais imagens são telas do STATSports, o jogador confirma ou descarta cada uma, a IA lê as métricas e o jogador confere e corrige antes de salvar. As imagens não são guardadas.
- DEXA: envio do PDF, leitura pela IA e confirmação dos valores antes de salvar (ou preenchimento manual).
- Compartilhamento: convite por e-mail com a matriz de acesso sugerida por perfil (nada, resumo ou completo por categoria), data de expiração opcional, revogação imediata e histórico de quem acessou o quê.
- Evolução (inspirado no STATSports Sonra Lite): as 5 métricas-chave (distância total, alta velocidade, sprints, velocidade máxima, acelerações + desacelerações) comparando a última semana com as 4 anteriores do próprio atleta, com gráfico das últimas 12 sessões e alerta de pico de carga (aguda/crônica por RPE ou, sem RPE, por distância do GPS).
- Assistente com IA: o jogador e quem ele autorizou fazem perguntas sobre os dados em português, inglês ou espanhol. O assistente só recebe os dados que aquela pessoa pode ver.
- 17 métricas por sessão (13 gravadas e 4 calculadas), incluindo distância em sprint, HML, carga de estresse dinâmico (DSL) e frequência cardíaca.
- Importação do CSV exportado do Sonra ou do Apex, com conferência antes de salvar e sem duplicar sessões; exportação das sessões em CSV a qualquer momento.
- Botão "Reportar problema ou sugerir" em todas as telas (opcionalmente vira uma issue no GitHub).

Fica para as próximas versões: conexão com Whoop, WhatsApp, relatório semanal com IA, voz, assinaturas Free/Basic/Pro e app nativo iOS/Android.

## Rodar no Replit

1. No Replit, clique em **Create App** > **Import from GitHub** e escolha `rabreu2403/soccerperform`.
2. Em **Tools > Database**, crie um banco **PostgreSQL**. O Replit preenche `DATABASE_URL` sozinho.
3. Em **Tools > Secrets**, adicione `ANTHROPIC_API_KEY` com sua chave da Anthropic (console.anthropic.com). Sem a chave o app funciona em modo demonstração: a foto recebe uma estimativa de exemplo e o DEXA é preenchido à mão.
4. Clique em **Run**. O app abre na aba Webview. Crie uma conta de jogador e teste.
5. Para publicar com endereço próprio: **Deploy** > **Autoscale**. O build e o comando de início já estão configurados no arquivo `.replit`. Confira que os Secrets também estão no deploy.

Se `DATABASE_URL` não existir, o modo de desenvolvimento usa um banco embutido na pasta `.data` (bom para testar, não para usuários reais). Em produção o app se recusa a iniciar sem `DATABASE_URL`, para não perder dados.

## Atualizar no Replit

Depois que um pull request for aceito (merge) no GitHub, abra **Tools → Shell** no Replit e rode:

```
npm run atualizar
```

Cada passo aparece na tela e fica registrado em `logs/atualizar-<data>.log`:

1. **Verificações** (Git e banco).
2. **Backup do banco** em `backups/` (`pg_dump`; ficam as 5 cópias mais recentes). Para fazer um a qualquer momento: `npm run backup`.
3. **Alterações locais**: se alguém editou arquivos no Replit, eles são salvos num `.patch` em `backups/` antes de serem substituídos.
4. **Versão nova do GitHub** (`git fetch` + `git reset --hard origin/main`) e dependências (`npm ci`, só quando mudam).
5. **Verificação de tipos e testes.**
6. **Migração do banco**, conferindo depois que todas as tabelas existem.
7. **Versão de produção** (`npm run build`).

**Se qualquer passo a partir do 4 falhar, o código volta sozinho para a versão anterior** e o app continua como estava. A tela mostra o motivo e o caminho do log.

Depois de terminar:

1. Clique em **Stop** e depois em **Run**. Sem reiniciar, o servidor continua com o código antigo.
2. Rode `npm run verificar`. Ele espera o app subir e confirma que a versão no ar é a nova (e que o banco responde).
3. Se o app estiver publicado, clique em **Republish** (veja abaixo).

Opções: `npm run atualizar -- --rapido` (pula os testes), `-- --branch NOME` (testar outra branch antes do merge), `-- --backup-obrigatorio` (para se o backup falhar).

Na primeira vez o comando ainda não existe no Replit: rode `git pull origin main` uma vez (ou o botão **Pull** na aba Git) e depois use `npm run atualizar`.

### Seus dados ficam protegidos

- **O banco não é apagado.** A atualização só troca o código. Secrets e `.env` não são tocados.
- **Migrações só acrescentam.** O `server/schema.sql` roda a cada inicialização e só cria o que ainda não existe. Se alguém colocar ali `DROP`, `DELETE`, `TRUNCATE`, `UPDATE`, `RENAME` ou mudança de coluna, o app se recusa a iniciar e um teste automático falha.
- **Restaurar um backup** (só em emergência; substitui o conteúdo atual do banco): `pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" backups/NOME-DO-ARQUIVO.dump`

### Publicar (Republish) sem apagar dados de produção

- Antes de publicar, rode `npm run migrate` (o `npm run atualizar` já faz isso), para o banco de desenvolvimento ter todas as tabelas.
- Na tela de publicação, leia o SQL proposto. **Se aparecer `DROP`, cancele** e rode `npm run migrate` de novo.
- **Nunca escolha "Copy your development database"**: ela troca os dados de produção pelos de desenvolvimento.
- O app publicado cria sozinho o que faltar ao iniciar.

## Rodar no computador

Requer Node.js 22.

```bash
npm install
npm run dev        # http://localhost:5000
npm run check      # tipos, testes e build
```

## Estrutura

```
server/            API (Express) e acesso ao banco
  app.ts           rotas
  access.ts        regra única de autorização: o que cada pessoa pode ver de cada jogador
  ai.ts            chamadas à IA (foto do prato e PDF do DEXA)
  schema.sql       tabelas
shared/            código usado no servidor e na tela: unidades, traduções, matriz de acesso, leitura de água
client/src/        telas (React)
tests/             testes automáticos (rodam no GitHub a cada mudança)
```

## Variáveis de ambiente

Veja `.env.example`. Nunca coloque chaves no código: use os Secrets do Replit.
