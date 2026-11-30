-- =====================================================================
-- NOSSO DINHEIRO — schema do banco (Cloudflare D1 / SQLite)
-- Migração 0001 — estrutura completa (fases 1 a 3)
--
-- Convenções
--   * Dinheiro sempre em CENTAVOS (INTEGER). Nunca REAL/float.
--   * Datas de movimentação: 'YYYY-MM-DD' no fuso America/Sao_Paulo.
--   * Meses: 'YYYY-MM'. Carimbos de tempo: ISO 8601 em UTC.
--   * IDs: texto (UUID gerado no Worker).
--   * Nada é apagado de verdade em lançamentos: exclusão = deleted_at.
--   * O D1 já aplica chaves estrangeiras por padrão.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. FAMÍLIA, USUÁRIOS E SESSÕES
-- ---------------------------------------------------------------------

CREATE TABLE families (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  timezone      TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  -- Como compras parceladas entram no orçamento:
  --   'parcela' = cada parcela conta no seu mês (padrão)
  --   'total'   = o valor inteiro conta no mês da compra
  installment_budget_mode TEXT NOT NULL DEFAULT 'parcela'
                CHECK (installment_budget_mode IN ('parcela','total')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  family_id     TEXT NOT NULL REFERENCES families(id),
  name          TEXT NOT NULL,
  login         TEXT NOT NULL COLLATE NOCASE UNIQUE,
  -- formato: 'pbkdf2-sha256$<iterações>$<salt base64>$<hash base64>'
  password_hash TEXT NOT NULL,
  color         TEXT,
  active        INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE sessions (
  token_hash    TEXT PRIMARY KEY,      -- SHA-256 do token; o token só existe no cookie
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at    TEXT NOT NULL,
  last_seen_at  TEXT,
  user_agent    TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE login_attempts (
  key           TEXT PRIMARY KEY,      -- 'login:<login>' ou 'ip:<ip>'
  failures      INTEGER NOT NULL DEFAULT 0,
  locked_until  TEXT,
  updated_at    TEXT NOT NULL
);

-- ---------------------------------------------------------------------
-- 2. CONTAS, CARTÕES E FATURAS
-- ---------------------------------------------------------------------

CREATE TABLE accounts (
  id            TEXT PRIMARY KEY,
  family_id     TEXT NOT NULL REFERENCES families(id),
  name          TEXT NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('corrente','poupanca','carteira','investimento')),
  owner_user_id TEXT REFERENCES users(id),          -- NULL = conta do casal
  institution   TEXT,
  opening_balance_cents INTEGER NOT NULL DEFAULT 0,
  opening_date  TEXT NOT NULL,
  archived      INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE cards (
  id             TEXT PRIMARY KEY,
  family_id      TEXT NOT NULL REFERENCES families(id),
  name           TEXT NOT NULL,
  holder_user_id TEXT NOT NULL REFERENCES users(id),
  limit_cents    INTEGER NOT NULL CHECK (limit_cents >= 0),
  closing_day    INTEGER NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
  due_day        INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  default_payment_account_id TEXT REFERENCES accounts(id),
  archived       INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- Uma linha por cartão e mês de vencimento, criada sob demanda.
CREATE TABLE card_invoices (
  id              TEXT PRIMARY KEY,
  card_id         TEXT NOT NULL REFERENCES cards(id),
  reference_month TEXT NOT NULL CHECK (reference_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  closing_date    TEXT NOT NULL,
  due_date        TEXT NOT NULL,
  UNIQUE (card_id, reference_month)
);

-- ---------------------------------------------------------------------
-- 3. CATEGORIAS (2 níveis: categoria > subcategoria)
-- ---------------------------------------------------------------------

CREATE TABLE categories (
  id             TEXT PRIMARY KEY,
  family_id      TEXT NOT NULL REFERENCES families(id),
  parent_id      TEXT REFERENCES categories(id),
  name           TEXT NOT NULL,
  kind           TEXT NOT NULL CHECK (kind IN ('receita','despesa')),
  -- Classificação padrão do Raio-X (só despesas). Lançamento pode sobrescrever.
  classification TEXT CHECK (classification IN ('essencial','importante','dispensavel','superfluo')),
  icon           TEXT,
  color          TEXT,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  archived       INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  CHECK (kind = 'despesa' OR classification IS NULL)
);
CREATE UNIQUE INDEX ux_categories_name
  ON categories(family_id, COALESCE(parent_id, ''), name COLLATE NOCASE);

-- ---------------------------------------------------------------------
-- 4. OBJETIVOS FINANCEIROS
-- ---------------------------------------------------------------------

CREATE TABLE goals (
  id            TEXT PRIMARY KEY,
  family_id     TEXT NOT NULL REFERENCES families(id),
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('reserva_emergencia','imovel','veiculo','viagem',
                                              'independencia','patrimonio','outro')),
  owner_user_id TEXT REFERENCES users(id),          -- NULL = objetivo do casal
  target_cents  INTEGER NOT NULL CHECK (target_cents > 0),
  target_date   TEXT,
  archived      INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- ---------------------------------------------------------------------
-- 5. RECORRÊNCIAS (contas fixas, salário) — geram lançamentos 'previsto'
-- ---------------------------------------------------------------------

CREATE TABLE recurrences (
  id                  TEXT PRIMARY KEY,
  family_id           TEXT NOT NULL REFERENCES families(id),
  type                TEXT NOT NULL CHECK (type IN ('receita','despesa')),
  description         TEXT NOT NULL,
  amount_cents        INTEGER NOT NULL CHECK (amount_cents > 0),
  category_id         TEXT NOT NULL REFERENCES categories(id),
  payment_method      TEXT CHECK (payment_method IN ('pix','dinheiro','debito','credito','boleto','ted')),
  account_id          TEXT REFERENCES accounts(id),
  card_id             TEXT REFERENCES cards(id),
  scope               TEXT NOT NULL CHECK (scope IN ('individual','compartilhado')),
  responsible_user_id TEXT REFERENCES users(id),
  day_of_month        INTEGER NOT NULL CHECK (day_of_month BETWEEN 1 AND 31),
  start_month         TEXT NOT NULL,
  end_month           TEXT,
  active              INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  created_by          TEXT NOT NULL REFERENCES users(id),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((scope = 'individual') = (responsible_user_id IS NOT NULL))
);

-- ---------------------------------------------------------------------
-- 6. LANÇAMENTOS — o coração do sistema
--
-- Cada tipo mexe no dinheiro de UM jeito só:
--   receita          entra em account_id                          (é renda)
--   despesa          sai de account_id OU vai para o cartão       (é consumo)
--   estorno          devolve em account_id OU como crédito no cartão
--                    (reduz o consumo da categoria; NÃO é renda)
--   transferencia    account_id -> to_account_id                  (não é renda nem consumo;
--                    aporte = transferência para conta 'investimento')
--   pagamento_fatura account_id -> quita fatura do cartão         (não é consumo:
--                    o consumo já foi contado nas compras)
--   rendimento       variação de valor numa conta de investimento (pode ser negativo)
--   ajuste_saldo     correção manual de saldo (pode ser negativo)
-- ---------------------------------------------------------------------

CREATE TABLE transactions (
  id                  TEXT PRIMARY KEY,
  family_id           TEXT NOT NULL REFERENCES families(id),
  type                TEXT NOT NULL CHECK (type IN ('receita','despesa','estorno','transferencia',
                                                    'pagamento_fatura','rendimento','ajuste_saldo')),
  status              TEXT NOT NULL DEFAULT 'efetivado' CHECK (status IN ('previsto','efetivado')),
  amount_cents        INTEGER NOT NULL,
  date                TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  description         TEXT NOT NULL DEFAULT '',
  category_id         TEXT REFERENCES categories(id),
  payment_method      TEXT CHECK (payment_method IN ('pix','dinheiro','debito','credito','boleto','ted')),
  account_id          TEXT REFERENCES accounts(id),
  to_account_id       TEXT REFERENCES accounts(id),
  card_id             TEXT REFERENCES cards(id),
  invoice_id          TEXT REFERENCES card_invoices(id),
  installments        INTEGER NOT NULL DEFAULT 1 CHECK (installments BETWEEN 1 AND 48),
  scope               TEXT CHECK (scope IN ('individual','compartilhado')),
  responsible_user_id TEXT REFERENCES users(id),     -- de quem é o gasto/receita/aporte
  classification      TEXT CHECK (classification IN ('essencial','importante','dispensavel','superfluo')),
  is_impulse          INTEGER NOT NULL DEFAULT 0 CHECK (is_impulse IN (0,1)),
  goal_id             TEXT REFERENCES goals(id),
  recurrence_id       TEXT REFERENCES recurrences(id),
  recurrence_month    TEXT,
  idempotency_key     TEXT NOT NULL,                  -- gerado pelo app a cada envio de formulário
  created_by          TEXT NOT NULL REFERENCES users(id),   -- quem lançou (autoria)
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_by          TEXT REFERENCES users(id),
  updated_at          TEXT,
  deleted_by          TEXT REFERENCES users(id),
  deleted_at          TEXT,

  -- Forma de cada tipo: só os campos que fazem sentido
  CHECK (
    (type = 'receita'
       AND amount_cents > 0 AND category_id IS NOT NULL AND scope IS NOT NULL
       AND account_id IS NOT NULL AND to_account_id IS NULL
       AND card_id IS NULL AND invoice_id IS NULL AND installments = 1)
    OR
    (type = 'despesa'
       AND amount_cents > 0 AND category_id IS NOT NULL AND scope IS NOT NULL
       AND to_account_id IS NULL AND invoice_id IS NULL AND payment_method IS NOT NULL
       AND (   (payment_method = 'credito' AND card_id IS NOT NULL AND account_id IS NULL)
            OR (payment_method <> 'credito' AND card_id IS NULL AND account_id IS NOT NULL
                AND installments = 1)))
    OR
    (type = 'estorno'
       AND amount_cents > 0 AND category_id IS NOT NULL AND scope IS NOT NULL
       AND to_account_id IS NULL AND invoice_id IS NULL AND installments = 1
       AND ((card_id IS NOT NULL) + (account_id IS NOT NULL)) = 1)
    OR
    (type = 'transferencia'
       AND amount_cents > 0 AND account_id IS NOT NULL AND to_account_id IS NOT NULL
       AND account_id <> to_account_id
       AND category_id IS NULL AND card_id IS NULL AND invoice_id IS NULL AND installments = 1)
    OR
    (type = 'pagamento_fatura'
       AND amount_cents > 0 AND account_id IS NOT NULL
       AND card_id IS NOT NULL AND invoice_id IS NOT NULL
       AND to_account_id IS NULL AND category_id IS NULL AND scope IS NULL AND installments = 1)
    OR
    (type IN ('rendimento','ajuste_saldo')
       AND amount_cents <> 0 AND account_id IS NOT NULL
       AND to_account_id IS NULL AND card_id IS NULL AND invoice_id IS NULL
       AND category_id IS NULL AND installments = 1)
  ),
  -- Individual tem dono; compartilhado não
  CHECK (
       (scope = 'individual'    AND responsible_user_id IS NOT NULL)
    OR (scope = 'compartilhado' AND responsible_user_id IS NULL)
    OR (scope IS NULL           AND responsible_user_id IS NULL)
  ),
  -- Classificação e "impulso" só fazem sentido em despesas
  CHECK (type = 'despesa' OR (classification IS NULL AND is_impulse = 0))
);

CREATE UNIQUE INDEX ux_tx_idempotency ON transactions(family_id, idempotency_key);
-- Uma ocorrência por recorrência e mês (inclusive excluídas: mês "pulado" não volta)
CREATE UNIQUE INDEX ux_tx_recurrence  ON transactions(recurrence_id, recurrence_month)
  WHERE recurrence_id IS NOT NULL;
CREATE INDEX idx_tx_family_date ON transactions(family_id, date);
CREATE INDEX idx_tx_category    ON transactions(category_id);
CREATE INDEX idx_tx_account     ON transactions(account_id);
CREATE INDEX idx_tx_to_account  ON transactions(to_account_id);
CREATE INDEX idx_tx_card        ON transactions(card_id);
CREATE INDEX idx_tx_invoice     ON transactions(invoice_id);
CREATE INDEX idx_tx_goal        ON transactions(goal_id);

-- Parcelas: toda compra/estorno no crédito vira 1..N linhas aqui.
-- É daqui (e não do lançamento) que saem fatura, limite e consumo do cartão.
CREATE TABLE card_installments (
  id               TEXT PRIMARY KEY,
  transaction_id   TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
  card_id          TEXT NOT NULL REFERENCES cards(id),
  invoice_id       TEXT NOT NULL REFERENCES card_invoices(id),
  number           INTEGER NOT NULL CHECK (number >= 1),
  amount_cents     INTEGER NOT NULL CHECK (amount_cents <> 0),   -- negativo = estorno
  competence_month TEXT NOT NULL CHECK (competence_month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  UNIQUE (transaction_id, number)
);
CREATE INDEX idx_inst_invoice    ON card_installments(invoice_id);
CREATE INDEX idx_inst_card       ON card_installments(card_id);
CREATE INDEX idx_inst_competence ON card_installments(competence_month);

-- Parcela e fatura precisam ser do mesmo cartão
CREATE TRIGGER trg_installment_card_matches_invoice
BEFORE INSERT ON card_installments
WHEN (SELECT card_id FROM card_invoices WHERE id = NEW.invoice_id) IS NOT NEW.card_id
BEGIN
  SELECT RAISE(ABORT, 'parcela e fatura de cartões diferentes');
END;

-- Pagamento de fatura precisa apontar para fatura do mesmo cartão
CREATE TRIGGER trg_invoice_payment_card_matches
BEFORE INSERT ON transactions
WHEN NEW.type = 'pagamento_fatura'
 AND (SELECT card_id FROM card_invoices WHERE id = NEW.invoice_id) IS NOT NEW.card_id
BEGIN
  SELECT RAISE(ABORT, 'pagamento aponta para fatura de outro cartão');
END;

-- ---------------------------------------------------------------------
-- 7. PLANEJAMENTO, ORÇAMENTOS E ALERTAS
-- ---------------------------------------------------------------------

-- Metas do mês. Renda e despesas previstas NÃO ficam aqui: são lançamentos
-- com status 'previsto' (uma fonte de verdade só).
CREATE TABLE month_plans (
  family_id               TEXT NOT NULL REFERENCES families(id),
  month                   TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  investment_target_cents INTEGER NOT NULL DEFAULT 0 CHECK (investment_target_cents >= 0),
  reserve_target_cents    INTEGER NOT NULL DEFAULT 0 CHECK (reserve_target_cents >= 0),
  notes                   TEXT,
  updated_by              TEXT REFERENCES users(id),
  updated_at              TEXT,
  PRIMARY KEY (family_id, month)
);

-- Limite mensal.
--   category_id NULL   = limite total do escopo (todas as despesas)
--   scope_user_id NULL = limite da família: conta TUDO da categoria
--                        (compartilhado + individual dos dois)
--   scope_user_id = X  = limite pessoal: conta só as despesas individuais de X
CREATE TABLE budgets (
  id            TEXT PRIMARY KEY,
  family_id     TEXT NOT NULL REFERENCES families(id),
  month         TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
  category_id   TEXT REFERENCES categories(id),
  scope_user_id TEXT REFERENCES users(id),
  limit_cents   INTEGER NOT NULL CHECK (limit_cents > 0),
  created_by    TEXT NOT NULL REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT
);
CREATE UNIQUE INDEX ux_budgets
  ON budgets(family_id, month, COALESCE(category_id, '*'), COALESCE(scope_user_id, 'familia'));

-- Um alerta por limite e nível (80% e 100%), visto pelos dois.
CREATE TABLE alerts (
  id                     TEXT PRIMARY KEY,
  family_id              TEXT NOT NULL REFERENCES families(id),
  budget_id              TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
  level                  INTEGER NOT NULL CHECK (level IN (80,100)),
  triggered_by_tx_id     TEXT REFERENCES transactions(id),
  triggered_by_user_id   TEXT REFERENCES users(id),
  message                TEXT NOT NULL,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (budget_id, level)
);

CREATE TABLE alert_reads (
  alert_id  TEXT NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES users(id),
  read_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (alert_id, user_id)
);

-- ---------------------------------------------------------------------
-- 8. HISTÓRICO, SINCRONIZAÇÃO E RELATÓRIOS
-- ---------------------------------------------------------------------

-- Toda criação/edição/exclusão grava aqui, no MESMO batch da alteração.
-- seq também serve de cursor de sincronização entre os aparelhos.
CREATE TABLE audit_log (
  seq         INTEGER PRIMARY KEY AUTOINCREMENT,
  family_id   TEXT NOT NULL REFERENCES families(id),
  user_id     TEXT REFERENCES users(id),
  entity      TEXT NOT NULL,
  entity_id   TEXT NOT NULL,
  action      TEXT NOT NULL CHECK (action IN ('criar','editar','excluir','restaurar')),
  before_json TEXT,
  after_json  TEXT,
  at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_audit_entity     ON audit_log(entity, entity_id);
CREATE INDEX idx_audit_family_seq ON audit_log(family_id, seq);

-- Foto do relatório mensal (gerada no dia 1 por Cron Trigger)
CREATE TABLE monthly_reports (
  family_id    TEXT NOT NULL REFERENCES families(id),
  month        TEXT NOT NULL,
  generated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  data_json    TEXT NOT NULL,
  PRIMARY KEY (family_id, month)
);

-- =====================================================================
-- 9. VIEWS — as únicas fontes para saldo, consumo, fatura e patrimônio.
--    Telas e gráficos leem DAQUI; ninguém soma lançamentos "na mão".
-- =====================================================================

-- Lançamentos válidos (efetivados e não excluídos)
CREATE VIEW v_tx AS
SELECT * FROM transactions
WHERE status = 'efetivado' AND deleted_at IS NULL;

-- CONSUMO por competência: base de orçamentos, categorias, Raio-X e ranking.
-- Débito/Pix/dinheiro contam na data; crédito conta pelas parcelas.
-- Pagamento de fatura, transferências e aportes NÃO aparecem aqui.
CREATE VIEW v_consumption AS
SELECT t.family_id, t.id AS transaction_id, substr(t.date, 1, 7) AS month, t.date,
       t.amount_cents, t.category_id, t.scope, t.responsible_user_id,
       t.payment_method, t.is_impulse, t.classification AS tx_classification
FROM v_tx t
WHERE t.type = 'despesa' AND t.payment_method IS NOT 'credito'
UNION ALL
SELECT t.family_id, t.id, substr(t.date, 1, 7), t.date,
       -t.amount_cents, t.category_id, t.scope, t.responsible_user_id,
       t.payment_method, t.is_impulse, t.classification
FROM v_tx t
WHERE t.type = 'estorno' AND t.card_id IS NULL
UNION ALL
SELECT t.family_id, t.id, i.competence_month, t.date,
       i.amount_cents, t.category_id, t.scope, t.responsible_user_id,
       'credito', t.is_impulse, t.classification
FROM card_installments i
JOIN v_tx t ON t.id = i.transaction_id;

-- Consumo já com categoria-mãe e classificação efetiva do Raio-X
CREATE VIEW v_consumption_detail AS
SELECT c.*,
       COALESCE(cat.parent_id, cat.id) AS root_category_id,
       COALESCE(c.tx_classification, cat.classification, parent.classification, 'importante')
         AS classification
FROM v_consumption c
JOIN categories cat         ON cat.id = c.category_id
LEFT JOIN categories parent ON parent.id = cat.parent_id;

-- SALDO de cada conta
CREATE VIEW v_account_balances AS
SELECT a.id AS account_id, a.family_id, a.name, a.type, a.owner_user_id,
       a.opening_balance_cents + COALESCE((
         SELECT SUM(CASE
                  WHEN t.type = 'receita'                     THEN  t.amount_cents
                  WHEN t.type = 'despesa'                     THEN -t.amount_cents
                  WHEN t.type = 'estorno'                     THEN  t.amount_cents
                  WHEN t.type = 'pagamento_fatura'            THEN -t.amount_cents
                  WHEN t.type IN ('rendimento','ajuste_saldo') THEN  t.amount_cents
                  WHEN t.type = 'transferencia'               THEN -t.amount_cents
                END)
         FROM v_tx t WHERE t.account_id = a.id), 0)
       + COALESCE((
         SELECT SUM(t.amount_cents) FROM v_tx t
         WHERE t.type = 'transferencia' AND t.to_account_id = a.id), 0)
       AS balance_cents
FROM accounts a;

-- FATURAS: total, pago e valor a pagar (com saldo anterior em aberto)
CREATE VIEW v_invoice_summary AS
SELECT inv.id AS invoice_id, inv.card_id, inv.reference_month, inv.closing_date, inv.due_date,
       COALESCE((SELECT SUM(i.amount_cents) FROM card_installments i
                 JOIN v_tx t ON t.id = i.transaction_id
                 WHERE i.invoice_id = inv.id), 0) AS total_cents,
       COALESCE((SELECT SUM(p.amount_cents) FROM v_tx p
                 WHERE p.type = 'pagamento_fatura' AND p.invoice_id = inv.id), 0) AS paid_cents,
       -- saldo acumulado até esta fatura (positivo = falta pagar; negativo = crédito)
       COALESCE((SELECT SUM(i.amount_cents) FROM card_installments i
                 JOIN v_tx t ON t.id = i.transaction_id
                 JOIN card_invoices x ON x.id = i.invoice_id
                 WHERE x.card_id = inv.card_id AND x.due_date <= inv.due_date), 0)
     - COALESCE((SELECT SUM(p.amount_cents) FROM v_tx p
                 JOIN card_invoices x ON x.id = p.invoice_id
                 WHERE p.type = 'pagamento_fatura' AND x.card_id = inv.card_id
                   AND x.due_date <= inv.due_date), 0) AS amount_due_cents
FROM card_invoices inv;

-- CARTÕES: limite usado = tudo que foi comprado (inclusive parcelas futuras) - pagamentos
CREATE VIEW v_card_summary AS
SELECT c.id AS card_id, c.family_id, c.name, c.holder_user_id, c.limit_cents,
       COALESCE((SELECT SUM(i.amount_cents) FROM card_installments i
                 JOIN v_tx t ON t.id = i.transaction_id
                 WHERE i.card_id = c.id), 0)
     - COALESCE((SELECT SUM(p.amount_cents) FROM v_tx p
                 WHERE p.type = 'pagamento_fatura' AND p.card_id = c.id), 0) AS used_cents
FROM cards c;

-- APORTES E RESGATES: transferências que cruzam a fronteira "investimento"
CREATE VIEW v_investment_flows AS
SELECT t.family_id, t.id AS transaction_id, substr(t.date, 1, 7) AS month, t.date,
       t.responsible_user_id, t.scope, t.goal_id,
       CASE WHEN dst.type = 'investimento' THEN 'aporte' ELSE 'resgate' END AS direction,
       CASE WHEN dst.type = 'investimento' THEN t.amount_cents ELSE -t.amount_cents END
         AS net_cents
FROM v_tx t
JOIN accounts src ON src.id = t.account_id
JOIN accounts dst ON dst.id = t.to_account_id
WHERE t.type = 'transferencia'
  AND ((src.type = 'investimento') <> (dst.type = 'investimento'));

-- OBJETIVOS: acumulado = aportes - resgates + rendimentos vinculados
CREATE VIEW v_goal_progress AS
SELECT g.id AS goal_id, g.family_id, g.name, g.kind, g.target_cents, g.target_date,
       COALESCE((SELECT SUM(f.net_cents) FROM v_investment_flows f WHERE f.goal_id = g.id), 0)
     + COALESCE((SELECT SUM(t.amount_cents) FROM v_tx t
                 WHERE t.type = 'rendimento' AND t.goal_id = g.id), 0) AS accumulated_cents
FROM goals g;

-- ORÇAMENTOS: limite x consumido no mês
CREATE VIEW v_budget_usage AS
SELECT b.id AS budget_id, b.family_id, b.month, b.category_id, b.scope_user_id, b.limit_cents,
       COALESCE((
         SELECT SUM(c.amount_cents) FROM v_consumption_detail c
         WHERE c.family_id = b.family_id
           AND c.month = b.month
           AND (b.category_id IS NULL
                OR c.category_id = b.category_id
                OR c.root_category_id = b.category_id)
           AND (b.scope_user_id IS NULL
                OR (c.scope = 'individual' AND c.responsible_user_id = b.scope_user_id))
       ), 0) AS used_cents
FROM budgets b;

-- PATRIMÔNIO: dinheiro em conta + investimentos - dívida dos cartões
CREATE VIEW v_net_worth AS
SELECT f.id AS family_id,
       COALESCE((SELECT SUM(balance_cents) FROM v_account_balances
                 WHERE family_id = f.id AND type <> 'investimento'), 0) AS cash_cents,
       COALESCE((SELECT SUM(balance_cents) FROM v_account_balances
                 WHERE family_id = f.id AND type = 'investimento'), 0) AS invested_cents,
       COALESCE((SELECT SUM(used_cents) FROM v_card_summary WHERE family_id = f.id), 0)
         AS card_debt_cents
FROM families f;
