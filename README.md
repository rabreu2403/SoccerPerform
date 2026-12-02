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

## Atualizar o Replit depois de uma mudança

Depois que um pull request for aceito (merge) no GitHub, abra o **Shell** do Replit e rode:

```bash
bash scripts/update.sh
```

O script baixa a versão nova do GitHub, instala as dependências se mudaram, roda os testes, atualiza o banco de dados e gera a versão de produção. No fim, clique em **Stop** e **Run**. Se o app estiver publicado, clique em **Redeploy** na aba Deploy.

Opções: `--skip-tests` (mais rápido) e `--branch NOME` (testar outra branch antes do merge).

Na primeira vez, o script ainda não existe no Replit: rode `git pull origin main` uma vez (ou use o botão **Pull** na aba Git) e depois use o script.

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
