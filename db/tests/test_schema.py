"""
Teste do schema com um mês de exemplo (dados de teste, não reais).
Prova que: fatura paga não vira gasto, aporte não vira gasto, estorno
reduz o consumo, parcelas caem nos meses certos e saldo/patrimônio fecham.
Uso: python3 -I test_schema.py <pasta das migrações>
"""
import sqlite3, sys, pathlib

mig = pathlib.Path(sys.argv[1])
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
for f in sorted(mig.glob("*.sql")):
    db.executescript(f.read_text(encoding="utf-8"))

n = 0
def tx(**kw):
    global n
    n += 1
    kw.setdefault("id", f"tx{n}")
    kw.setdefault("family_id", "familia")
    kw.setdefault("idempotency_key", f"k{n}")
    kw.setdefault("created_by", "u_joao")
    cols = ",".join(kw)
    db.execute(f"INSERT INTO transactions ({cols}) VALUES ({','.join('?' * len(kw))})", list(kw.values()))
    return kw["id"]

def one(sql, *a):
    return db.execute(sql, a).fetchone()[0]

R = lambda reais: round(reais * 100)

# --- cadastro -------------------------------------------------------------
db.executescript("""
INSERT INTO users (id, family_id, name, login, password_hash) VALUES
  ('u_joao','familia','João','joao','x'), ('u_esposa','familia','Esposa','esposa','x');
INSERT INTO accounts (id, family_id, name, type, owner_user_id, opening_date) VALUES
  ('a_joao','familia','Conta João','corrente','u_joao','2026-11-01'),
  ('a_esposa','familia','Conta Esposa','corrente','u_esposa','2026-11-01'),
  ('a_casal','familia','Conta conjunta','corrente',NULL,'2026-11-01'),
  ('a_inv','familia','Investimentos','investimento',NULL,'2026-11-01');
INSERT INTO cards (id, family_id, name, holder_user_id, limit_cents, closing_day, due_day) VALUES
  ('c_joao','familia','Cartão João','u_joao',500000,3,10);
-- fecha dia 3, vence dia 10
INSERT INTO card_invoices (id, card_id, reference_month, closing_date, due_date) VALUES
  ('f_nov','c_joao','2026-11','2026-11-03','2026-11-10'),
  ('f_dez','c_joao','2026-12','2026-12-03','2026-12-10'),
  ('f_jan','c_joao','2027-01','2027-01-03','2027-01-10');
INSERT INTO goals (id, family_id, name, kind, target_cents) VALUES
  ('g_reserva','familia','Reserva de emergência','reserva_emergencia',3000000);
INSERT INTO budgets (id, family_id, month, category_id, scope_user_id, limit_cents, created_by) VALUES
  ('b_ff_familia','familia','2026-11','cat_fast_food',NULL,40000,'u_joao'),
  ('b_ff_joao','familia','2026-11','cat_fast_food','u_joao',30000,'u_joao'),
  ('b_alim','familia','2026-11','cat_alimentacao',NULL,150000,'u_joao');
""")

# --- novembro/2026 ----------------------------------------------------------
tx(type="receita", amount_cents=R(5000), date="2026-11-05", category_id="cat_salario",
   account_id="a_joao", scope="individual", responsible_user_id="u_joao", payment_method="ted")
tx(type="receita", amount_cents=R(4000), date="2026-11-05", category_id="cat_salario",
   account_id="a_esposa", scope="individual", responsible_user_id="u_esposa",
   created_by="u_esposa", payment_method="ted")
tx(type="transferencia", amount_cents=R(2000), date="2026-11-06", account_id="a_joao", to_account_id="a_casal")
tx(type="transferencia", amount_cents=R(1500), date="2026-11-06", account_id="a_esposa",
   to_account_id="a_casal", created_by="u_esposa")
tx(type="despesa", amount_cents=R(600), date="2026-11-08", category_id="cat_supermercado",
   payment_method="debito", account_id="a_casal", scope="compartilhado", created_by="u_esposa")
tx(type="despesa", amount_cents=R(280), date="2026-11-10", category_id="cat_fast_food",
   payment_method="pix", account_id="a_joao", scope="individual", responsible_user_id="u_joao")

# TV de R$ 1.200 em 3x no dia 02/11 (antes do fechamento do dia 3)
tv = tx(type="despesa", amount_cents=R(1200), date="2026-11-02", category_id="cat_outros",
        payment_method="credito", card_id="c_joao", installments=3, scope="compartilhado")
for i, (fat, comp) in enumerate([("f_nov", "2026-11"), ("f_dez", "2026-12"), ("f_jan", "2027-01")], 1):
    db.execute("INSERT INTO card_installments VALUES (?,?,?,?,?,?,?)",
               (f"{tv}-{i}", tv, "c_joao", fat, i, R(400), comp))

# Lanche no crédito no dia 20/11 (depois do fechamento -> fatura de dezembro)
ff = tx(type="despesa", amount_cents=R(120), date="2026-11-20", category_id="cat_fast_food",
        payment_method="credito", card_id="c_joao", scope="individual",
        responsible_user_id="u_joao", is_impulse=1)
db.execute("INSERT INTO card_installments VALUES (?,?,?,?,?,?,?)",
           (f"{ff}-1", ff, "c_joao", "f_dez", 1, R(120), "2026-11"))

# Estorno de R$ 50 no cartão
es = tx(type="estorno", amount_cents=R(50), date="2026-11-22", category_id="cat_fast_food",
        card_id="c_joao", scope="individual", responsible_user_id="u_joao")
db.execute("INSERT INTO card_installments VALUES (?,?,?,?,?,?,?)",
           (f"{es}-1", es, "c_joao", "f_dez", 1, R(-50), "2026-11"))

# Paga a fatura de novembro (R$ 400) pela conta do João
tx(type="pagamento_fatura", amount_cents=R(400), date="2026-11-10", account_id="a_joao",
   card_id="c_joao", invoice_id="f_nov")

# Aporte de R$ 1.000 na reserva + rendimento de R$ 12,34
tx(type="transferencia", amount_cents=R(1000), date="2026-11-15", account_id="a_casal",
   to_account_id="a_inv", goal_id="g_reserva", scope="compartilhado")
tx(type="rendimento", amount_cents=1234, date="2026-11-30", account_id="a_inv", goal_id="g_reserva")

# Conta de luz prevista (não pode afetar saldo nem consumo)
tx(type="despesa", status="previsto", amount_cents=R(180), date="2026-11-28",
   category_id="cat_agua_energia", payment_method="boleto", account_id="a_casal", scope="compartilhado")

# Lançamento excluído (não pode afetar nada)
tx(type="despesa", amount_cents=R(999), date="2026-11-12", category_id="cat_lazer",
   payment_method="pix", account_id="a_joao", scope="individual", responsible_user_id="u_joao",
   deleted_at="2026-11-12T15:00:00Z", deleted_by="u_joao")

# --- conferências -----------------------------------------------------------
checks = []
def check(nome, obtido, esperado):
    ok = obtido == esperado
    checks.append(ok)
    print(f"{'OK ' if ok else 'ERRO'} {nome}: {obtido/100:,.2f} (esperado {esperado/100:,.2f})")

check("Consumo de nov (600+280+400+120-50)",
      one("SELECT SUM(amount_cents) FROM v_consumption WHERE month='2026-11'"), R(1350))
check("Consumo de dez (só parcela 2 da TV)",
      one("SELECT SUM(amount_cents) FROM v_consumption WHERE month='2026-12'"), R(400))
check("Entradas de nov (só salários)",
      one("SELECT SUM(amount_cents) FROM v_tx WHERE type='receita' AND date LIKE '2026-11%'"), R(9000))
check("Saldo Conta João (5000-2000-280-400)",
      one("SELECT balance_cents FROM v_account_balances WHERE account_id='a_joao'"), R(2320))
check("Saldo Conta Esposa (4000-1500)",
      one("SELECT balance_cents FROM v_account_balances WHERE account_id='a_esposa'"), R(2500))
check("Saldo conjunta (3500-600-1000)",
      one("SELECT balance_cents FROM v_account_balances WHERE account_id='a_casal'"), R(1900))
check("Investimentos (1000+12,34)",
      one("SELECT balance_cents FROM v_account_balances WHERE account_id='a_inv'"), 101234)
check("Fatura nov: a pagar após pagamento",
      one("SELECT amount_due_cents FROM v_invoice_summary WHERE invoice_id='f_nov'"), 0)
check("Fatura dez: 400+120-50",
      one("SELECT amount_due_cents FROM v_invoice_summary WHERE invoice_id='f_dez'"), R(470))
check("Limite usado do cartão (1270-400)",
      one("SELECT used_cents FROM v_card_summary WHERE card_id='c_joao'"), R(870))
check("Aportes líquidos de nov",
      one("SELECT SUM(net_cents) FROM v_investment_flows WHERE month='2026-11'"), R(1000))
check("Objetivo reserva (aporte + rendimento)",
      one("SELECT accumulated_cents FROM v_goal_progress WHERE goal_id='g_reserva'"), 101234)
check("Limite fast food família (280+120-50)",
      one("SELECT used_cents FROM v_budget_usage WHERE budget_id='b_ff_familia'"), R(350))
check("Limite fast food João (individuais dele)",
      one("SELECT used_cents FROM v_budget_usage WHERE budget_id='b_ff_joao'"), R(350))
check("Limite alimentação (mãe soma subcategorias)",
      one("SELECT used_cents FROM v_budget_usage WHERE budget_id='b_alim'"), R(950))
check("Supérfluos do João em nov",
      one("""SELECT SUM(amount_cents) FROM v_consumption_detail WHERE month='2026-11'
             AND classification='superfluo' AND responsible_user_id='u_joao'"""), R(350))

nw = db.execute("SELECT cash_cents, invested_cents, card_debt_cents FROM v_net_worth").fetchone()
total_consumo = one("SELECT SUM(amount_cents) FROM v_consumption")
check("Patrimônio = caixa + investido - dívida do cartão",
      nw[0] + nw[1] - nw[2], R(9000) + 1234 - total_consumo)

# --- regras que o banco precisa RECUSAR ------------------------------------
def must_fail(nome, fn):
    try:
        fn()
    except sqlite3.DatabaseError as e:
        checks.append(True); print(f"OK  recusado: {nome} ({str(e)[:60]})"); return
    checks.append(False); print(f"ERRO aceitou: {nome}")

must_fail("chave de envio repetida (lançamento duplicado)",
          lambda: tx(type="despesa", amount_cents=100, date="2026-11-01", category_id="cat_lazer",
                     payment_method="pix", account_id="a_joao", scope="individual",
                     responsible_user_id="u_joao", idempotency_key="k1"))
must_fail("pagamento de fatura com categoria (viraria gasto)",
          lambda: tx(type="pagamento_fatura", amount_cents=100, date="2026-11-10", account_id="a_joao",
                     card_id="c_joao", invoice_id="f_dez", category_id="cat_outros"))
must_fail("compra no crédito debitando conta ao mesmo tempo",
          lambda: tx(type="despesa", amount_cents=100, date="2026-11-01", category_id="cat_lazer",
                     payment_method="credito", card_id="c_joao", account_id="a_joao",
                     scope="compartilhado"))
must_fail("gasto individual sem responsável",
          lambda: tx(type="despesa", amount_cents=100, date="2026-11-01", category_id="cat_lazer",
                     payment_method="pix", account_id="a_joao", scope="individual"))
must_fail("despesa com valor negativo",
          lambda: tx(type="despesa", amount_cents=-100, date="2026-11-01", category_id="cat_lazer",
                     payment_method="pix", account_id="a_joao", scope="compartilhado"))
must_fail("transferência para a mesma conta",
          lambda: tx(type="transferencia", amount_cents=100, date="2026-11-01",
                     account_id="a_joao", to_account_id="a_joao"))
must_fail("parcelamento no débito",
          lambda: tx(type="despesa", amount_cents=100, date="2026-11-01", category_id="cat_lazer",
                     payment_method="debito", account_id="a_joao", installments=3,
                     scope="compartilhado"))
db.execute("INSERT INTO cards (id,family_id,name,holder_user_id,limit_cents,closing_day,due_day) "
           "VALUES ('c_outro','familia','Outro','u_esposa',100000,10,20)")
must_fail("parcela em fatura de outro cartão",
          lambda: db.execute("INSERT INTO card_installments VALUES ('x',?, 'c_outro','f_dez',2,100,'2026-12')", (tv,)))
must_fail("orçamento duplicado (mesmo mês/categoria/escopo)",
          lambda: db.execute("INSERT INTO budgets (id,family_id,month,category_id,scope_user_id,limit_cents,created_by)"
                             " VALUES ('dup','familia','2026-11','cat_fast_food',NULL,1,'u_joao')"))

print(f"\n{sum(checks)}/{len(checks)} conferências passaram")
sys.exit(0 if all(checks) else 1)
