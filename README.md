# Nosso Dinheiro — Fase 1 + cartões de crédito

Gestão financeira da família: login de cada um, contas, lançamentos (entrada,
saída à vista, compra no crédito parcelada e transferência) com edição, lixeira
e histórico, cartões com faturas, limite e pagamento de fatura, saldos reais e
sincronização em tempo real entre os aparelhos. Roda inteiro na Cloudflare:
um Worker (app + API), banco D1 e um Durable Object para o tempo real.

## Publicar sem instalar nada (tudo na nuvem da Cloudflare)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/oliveirajoao2512-oss/Sitetest/tree/nosso-dinheiro)

1. Toque no botão acima (entre na sua conta Cloudflare se pedir).
2. Confirme a sua conta do GitHub e o nome do repositório novo (pode deixar
   **privado**). A Cloudflare cria esse repositório com uma cópia do código.
3. Em **SETUP_TOKEN**, invente uma senha longa e guarde. Deixe
   **PBKDF2_ITERATIONS** em `25000` e o banco com o nome sugerido.
4. Toque em **Create and deploy**. A Cloudflare instala, monta, cria as tabelas
   do banco e publica, em uns 2 a 3 minutos.
5. Abra o endereço que aparece no fim (`https://nosso-dinheiro.<seu-subdominio>.workers.dev`),
   faça o **Primeiro acesso** com o token do passo 3 e crie os dois usuários.

Depois disso, cada alteração enviada para o repositório novo é publicada
sozinha, como nos seus outros sistemas.

Comece por **Contas** (a de cada um, a conjunta, a carteira e os investimentos,
com o saldo de hoje) e depois **Cartões** (limite, dia de fechamento e de
vencimento — o "melhor dia de compra" do app do banco é o dia de fechamento).

---

## Publicar pelo terminal (alternativa, precisa de Node.js 20+)

```bash
npm install
npx wrangler login
npm run deploy                      # cria as tabelas e publica
npx wrangler secret put SETUP_TOKEN # o token do primeiro acesso
```

---

## Recomendado: código por e-mail antes do login (Cloudflare Access)

Uma segunda camada: antes da tela de login, a Cloudflare pede um código
enviado para o e-mail de vocês. Ninguém de fora chega nem a ver o app.

1. No painel da Cloudflare, abra **Workers & Pages** e escolha `nosso-dinheiro`.
2. Na aba **Domains** (ou **Settings > Domains & Routes**), no `workers.dev`,
   clique em **Enable Cloudflare Access**.
3. Clique em **Manage Cloudflare Access** e deixe na política só os e-mails de
   vocês dois.

Referência: [Access com um clique para Workers](https://developers.cloudflare.com/changelog/post/2025-10-03-one-click-access-for-workers/).

---

## Proteção da senha e plano da Cloudflare

No plano gratuito cada requisição tem 10 ms de CPU. Por isso a senha é
protegida com 25 mil repetições de PBKDF2 (variável `PBKDF2_ITERATIONS` no
`wrangler.jsonc`), e o primeiro acesso cria um usuário por vez.

Se um dia passarem para o **plano Workers Paid (US$ 5/mês)**, troquem o valor
para `"100000"` e rodem `npm run deploy`: cada um é atualizado sozinho no
próximo login, sem trocar a senha. O plano pago também aumenta o backup do D1
de 7 para 30 dias.

Se o login der erro 500 ou aparecer `exceededCpu` nos logs (`npx wrangler tail`
ou painel do Worker > Logs), é sinal de que o processamento passou do limite:
reduza para `"15000"` ou vá para o plano pago.

---

## Backup e recuperação

- **Time Travel do D1** (automático): volta o banco para qualquer minuto dos
  últimos 7 dias (30 no plano pago).
  ```bash
  npx wrangler d1 time-travel info nosso-dinheiro
  npx wrangler d1 time-travel restore nosso-dinheiro --timestamp=2026-12-01T10:00:00-03:00
  ```
- **Cópia manual em arquivo**:
  ```bash
  npx wrangler d1 export nosso-dinheiro --remote --output=backup.sql
  ```
- Lançamento excluído vai para a **Lixeira** do app e pode ser restaurado.

---

## Atualizar depois

```bash
npm run db:migrate:remote   # só quando houver migração nova em db/migrations
npm run deploy
```

---

## Rodar no seu computador (desenvolvimento)

```bash
cp .dev.vars.example .dev.vars        # token de instalação local
npm run db:migrate:local
npm run dev                            # http://localhost:8787
```

Testes:

```bash
npm run test:db                                                    # regras contábeis no banco (Python 3)
npx esbuild shared/tests/invoice.test.ts --bundle --platform=node --format=esm --outfile=/tmp/t.mjs && node /tmp/t.mjs   # regras de fatura e parcelas
node scripts/api-smoke-test.mjs http://127.0.0.1:8787 token-local  # API ponta a ponta (banco local zerado)
```

---

## Organização do código

```text
db/migrations/      schema do D1 e categorias padrão
db/tests/           teste das regras contábeis (saldo, fatura, aporte, estorno)
shared/             dinheiro, datas (fuso de Brasília) e validações (Zod), usados no app e na API
worker/             API (Hono): auth/, modules/<módulo>/{routes,service,repo}, realtime/
web/                app (React + Tailwind): pages/, components/, api/
scripts/            testes de ponta a ponta
```

Regras que valem para todo o código:

- Dinheiro sempre em centavos inteiros; datas no fuso de Brasília.
- Saldos, gastos e resumos saem das views do banco (`v_*`), nunca de somas na tela.
- Pagamento de fatura, transferência e aporte não são gasto.
- Toda alteração grava o histórico no mesmo batch; excluir é mandar para a lixeira.
