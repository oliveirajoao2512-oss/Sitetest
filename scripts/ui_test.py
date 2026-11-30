"""Teste das telas com dois navegadores ao mesmo tempo (João no PC, Esposa no celular).
Dados de teste, banco local zerado. Uso: python3 -I scripts/ui_test.py <pasta-de-screenshots>"""
import re, sys, time, pathlib
from playwright.sync_api import sync_playwright, expect

OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
BASE = "http://localhost:8787"
PW_J, PW_E = "senha-forte-joao-123", "senha-forte-esposa-123"
ok = []

def step(name, fn):
    try:
        fn(); ok.append(True); print("OK  ", name)
    except Exception as e:
        ok.append(False); print("ERRO", name, "-", str(e).splitlines()[0][:200])

API = """async ([method, path, body]) => {
  const r = await fetch('/api' + path, {method, headers: {'content-type': 'application/json', 'x-nd-csrf': '1'}, body: body ? JSON.stringify(body) : undefined});
  return r.json();
}"""

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    pc = browser.new_context(viewport={"width": 1366, "height": 900}, locale="pt-BR", timezone_id="America/Sao_Paulo")
    cel = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="pt-BR", timezone_id="America/Sao_Paulo")
    a, b = pc.new_page(), cel.new_page()
    errors = []
    for pg in (a, b):
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    # --- primeiro acesso pela tela ---
    def setup():
        a.goto(BASE)
        expect(a.get_by_role("heading", name="Primeiro acesso")).to_be_visible()
        a.screenshot(path=OUT / "01-primeiro-acesso.png")
        a.get_by_label("Token de instalação").fill("token-local-de-teste")
        for i, (n, l, pw) in enumerate([("João", "joao", PW_J), ("Esposa", "esposa", PW_E)]):
            a.locator(f"#s-name-{i}").fill(n); a.locator(f"#s-login-{i}").fill(l)
            a.locator(f"#s-pass-{i}").fill(pw); a.locator(f"#s-conf-{i}").fill(pw)
        a.get_by_role("button", name="Criar os dois usuários").click()
        expect(a.get_by_role("heading", name="Entrar")).to_be_visible(timeout=10000)
    step("primeiro acesso cria os dois usuários pela tela", setup)

    def login(pg, user, pw):
        pg.goto(BASE)
        pg.get_by_label("Usuário").fill(user); pg.get_by_label("Senha").fill(pw)
        pg.get_by_role("button", name="Entrar").click()
        expect(pg.get_by_role("heading", name="Olá,", exact=False)).to_be_visible(timeout=10000)

    def login_wrong():
        a.goto(BASE)
        a.get_by_label("Usuário").fill("joao"); a.get_by_label("Senha").fill("errada")
        a.get_by_role("button", name="Entrar").click()
        expect(a.get_by_text("Usuário ou senha incorretos")).to_be_visible()
        a.screenshot(path=OUT / "02-entrar-erro.png")
    step("senha errada mostra mensagem", login_wrong)
    step("João entra no PC", lambda: login(a, "joao", PW_J))

    def empty_dash():
        expect(a.get_by_text("Comece cadastrando as contas")).to_be_visible()
        a.screenshot(path=OUT / "03-inicio-vazio.png")
    step("início vazio convida a cadastrar conta", empty_dash)

    # --- conta pela tela ---
    def create_account():
        a.get_by_role("button", name="Cadastrar conta").click()
        a.get_by_label("Nome").fill("Conta do João")
        a.get_by_label("Banco ou corretora").fill("Nubank")
        a.locator("#acc-opening").click(); a.keyboard.type("320000")
        a.screenshot(path=OUT / "04-nova-conta.png")
        a.get_by_role("button", name="Criar conta").click()
        expect(a.get_by_text("Conta criada")).to_be_visible()
        expect(a.get_by_text("R$ 3.200,00").first).to_be_visible()
    step("cria conta pela tela com saldo inicial", create_account)

    me = a.evaluate(API, ["GET", "/me", None])
    ids = {u["name"]: u["id"] for u in me["users"]}
    today = a.evaluate("() => new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Sao_Paulo'}).format(new Date())")
    def acc(name, typ, owner, cents):
        return a.evaluate(API, ["POST", "/accounts", {"name": name, "type": typ, "owner_user_id": owner, "institution": None, "opening_balance_cents": cents, "opening_date": today, "archived": False}])["account"]["id"]
    acc_e = acc("Conta da Esposa", "corrente", ids["Esposa"], 180000)
    acc_c = acc("Conta conjunta", "corrente", None, 50000)
    acc_i = acc("Reserva (CDB)", "investimento", None, 400000)
    acc_j = [x for x in a.evaluate(API, ["GET", "/accounts", None])["accounts"] if x["name"] == "Conta do João"][0]["id"]
    cats = {c["name"]: c["id"] for c in a.evaluate(API, ["GET", "/categories", None])["categories"]}
    n = [0]
    def tx(data):
        n[0] += 1
        return a.evaluate(API, ["POST", "/transactions", {"idempotency_key": f"ui-test-{n[0]}-{time.time()}", "data": {"description": "", "date": today, **data}}])
    def ind(u): return {"scope": "individual", "responsible_user_id": ids[u]}
    shared = {"scope": "compartilhado", "responsible_user_id": None}
    tx({"type": "receita", "amount_cents": 520000, "category_id": cats["Salário"], "account_id": acc_j, "payment_method": "ted", "description": "Salário", **ind("João")})
    tx({"type": "receita", "amount_cents": 410000, "category_id": cats["Salário"], "account_id": acc_e, "payment_method": "ted", "description": "Salário", **ind("Esposa")})
    tx({"type": "transferencia", "amount_cents": 200000, "account_id": acc_j, "to_account_id": acc_c, "description": "Parte das contas da casa", **ind("João")})
    tx({"type": "transferencia", "amount_cents": 150000, "account_id": acc_e, "to_account_id": acc_c, "description": "Parte das contas da casa", **ind("Esposa")})
    tx({"type": "despesa", "amount_cents": 64890, "category_id": cats["Supermercado"], "account_id": acc_c, "payment_method": "debito", "description": "Mercado do mês", **shared})
    tx({"type": "despesa", "amount_cents": 118000, "category_id": cats["Aluguel ou parcela"], "account_id": acc_c, "payment_method": "boleto", "description": "Aluguel", **shared})
    tx({"type": "despesa", "amount_cents": 21890, "category_id": cats["Água e energia"], "account_id": acc_c, "payment_method": "pix", "description": "Luz", **shared})
    tx({"type": "despesa", "amount_cents": 15900, "category_id": cats["Roupas"], "account_id": acc_e, "payment_method": "pix", "description": "Blusa", **ind("Esposa")})
    tx({"type": "despesa", "amount_cents": 25000, "category_id": cats["Combustível"], "account_id": acc_j, "payment_method": "debito", "description": "Gasolina", **ind("João")})
    tx({"type": "transferencia", "amount_cents": 50000, "account_id": acc_c, "to_account_id": acc_i, "description": "Aporte na reserva", **shared})

    # --- lançamento pela tela ---
    def create_tx_ui():
        a.goto(BASE)
        a.get_by_role("button", name="Novo lançamento").first.click()
        a.locator("#tx-amount").click(); a.keyboard.type("4790")
        a.get_by_label("Descrição", exact=True).fill("Hambúrguer")
        a.get_by_label("Categoria").select_option(label="Fast food")
        a.get_by_label("Saiu de").select_option(label="Conta do João")
        a.get_by_role("radio", name="Pix").click()
        a.screenshot(path=OUT / "05-novo-lancamento.png")
        a.get_by_role("button", name="Salvar lançamento").click()
        expect(a.get_by_text("Lançamento salvo")).to_be_visible()
    step("lança um gasto pela tela", create_tx_ui)

    def dash_numbers():
        expect(a.get_by_text("Disponível nas contas")).to_be_visible()
        # João 3200+5200-2000-250-47,90 = 6102,10 | Esposa 1800+4100-1500-159 = 4241 | Conjunta 500+3500-648,90-1180-218,90-500 = 1452,20
        expect(a.get_by_text("R$ 11.795,30").first).to_be_visible()
        expect(a.get_by_text("R$ 4.500,00").first).to_be_visible()  # investido 4000 + 500
        a.wait_for_timeout(300)
        a.screenshot(path=OUT / "06-inicio-pc.png", full_page=True)
    step("início mostra disponível e investido corretos", dash_numbers)

    # --- esposa no celular, tempo real ---
    step("Esposa entra no celular", lambda: login(b, "esposa", PW_E))
    def mobile_dash():
        b.wait_for_timeout(500)
        expect(b.locator("header").get_by_text("Sincronizado")).to_be_visible(timeout=8000)
        b.screenshot(path=OUT / "07-inicio-celular.png", full_page=True)
    step("celular conecta em tempo real", mobile_dash)

    def realtime():
        expect(a.get_by_text("Sincronizado").first).to_be_visible(timeout=8000)
        a.get_by_role("button", name="Novo lançamento").first.click()
        a.locator("#tx-amount").click(); a.keyboard.type("3500")
        a.get_by_label("Descrição", exact=True).fill("Cinema")
        a.get_by_label("Categoria").select_option(label="Lazer")
        a.get_by_label("Saiu de").select_option(label="Conta do João")
        a.get_by_role("button", name="Salvar lançamento").click()
        expect(b.get_by_text("João lançou um gasto de R$ 35,00")).to_be_visible(timeout=5000)
        expect(b.get_by_text("Cinema")).to_be_visible(timeout=5000)
        b.screenshot(path=OUT / "08-celular-aviso-tempo-real.png")
    step("lançamento do João aparece no celular da Esposa sem recarregar", realtime)

    def mobile_form():
        b.get_by_role("button", name="Novo lançamento").click()
        b.locator("#tx-amount").click(); b.keyboard.type("2990")
        b.get_by_label("Categoria").select_option(label="Farmácia")
        b.get_by_label("Saiu de").select_option(label="Conta da Esposa")
        b.screenshot(path=OUT / "09-celular-novo-lancamento.png")
        b.get_by_role("button", name="Salvar lançamento").click()
        expect(b.get_by_text("Lançamento salvo")).to_be_visible()
        expect(a.get_by_text("Esposa lançou um gasto de R$ 29,90")).to_be_visible(timeout=5000)
    step("lançamento da Esposa no celular aparece no PC do João", mobile_form)

    def detail_edit():
        a.goto(BASE + "/lancamentos")
        a.get_by_role("button", name="Hambúrguer").click()
        expect(a.get_by_role("heading", name="Histórico")).to_be_visible()
        a.get_by_role("button", name="Editar").click()
        a.locator("#tx-amount").click()
        for _ in range(6): a.keyboard.press("Backspace")
        a.keyboard.type("5290")
        a.get_by_role("button", name="Salvar alterações").click()
        expect(a.get_by_text("Lançamento atualizado")).to_be_visible()
        a.get_by_role("button", name="Hambúrguer").click()
        expect(a.get_by_text("valor: R$ 47,90 → R$ 52,90")).to_be_visible()
        a.screenshot(path=OUT / "10-detalhe-historico.png")
        a.keyboard.press("Escape")
    step("edita e o histórico mostra o antes e o depois", detail_edit)

    def stale_edit():
        a.get_by_role("button", name="Cinema").click()
        a.get_by_role("button", name="Editar").click()
        b.goto(BASE + "/lancamentos")
        b.get_by_role("button", name="Cinema").click()
        b.get_by_role("button", name="Editar").click()
        b.get_by_label("Descrição", exact=True).fill("Cinema com pipoca")
        b.get_by_role("button", name="Salvar alterações").click()
        expect(b.get_by_text("Lançamento atualizado")).to_be_visible()
        a.get_by_label("Descrição", exact=True).fill("Cinema (editado pelo João)")
        a.get_by_role("button", name="Salvar alterações").click()
        expect(a.get_by_text("Esposa alterou este lançamento enquanto você editava.")).to_be_visible()
        a.screenshot(path=OUT / "11-conflito-edicao.png")
        a.get_by_role("button", name="Cancelar").click()
    step("edição simultânea: o segundo a salvar é avisado", stale_edit)

    def trash():
        a.goto(BASE + "/lancamentos")
        a.get_by_role("button", name="Gasolina").click()
        a.get_by_role("button", name="Excluir").click()
        a.get_by_role("button", name="Excluir").last.click()
        expect(a.get_by_text("Lançamento excluído")).to_be_visible()
        a.get_by_role("radio", name="Lixeira").click()
        expect(a.get_by_role("button", name="Gasolina")).to_be_visible()
        a.get_by_role("button", name="Gasolina").click()
        a.get_by_role("button", name="Restaurar lançamento").click()
        expect(a.get_by_text("Lançamento restaurado")).to_be_visible()
    step("excluir manda para a lixeira e restaurar devolve", trash)

    def list_page():
        a.goto(BASE + "/lancamentos")
        expect(a.get_by_text("Mercado do mês")).to_be_visible()
        a.wait_for_timeout(300)
        a.screenshot(path=OUT / "12-lancamentos-pc.png", full_page=True)
        a.goto(BASE)
        a.get_by_role("link", name="Alimentação").click()
        expect(a.get_by_text("Mercado do mês")).to_be_visible()
        expect(a.get_by_text("Gasolina")).to_have_count(0)
    step("clicar numa categoria do início abre os lançamentos dela", list_page)

    def accounts_page():
        a.goto(BASE + "/contas")
        expect(a.get_by_text("Reserva (CDB)")).to_be_visible()
        a.screenshot(path=OUT / "13-contas-pc.png", full_page=True)
    step("tela de contas", accounts_page)

    def mobile_list():
        b.goto(BASE + "/lancamentos")
        expect(b.get_by_text("Mercado do mês")).to_be_visible()
        b.screenshot(path=OUT / "14-lancamentos-celular.png", full_page=True)
    step("lançamentos no celular", mobile_list)


    # --- cartão de crédito ---
    def card_create():
        a.goto(BASE + "/cartoes")
        expect(a.get_by_text("Nenhum cartão ainda")).to_be_visible()
        a.get_by_role("button", name="Novo cartão").click()
        a.get_by_label("Nome").fill("Nubank do João")
        a.locator("#card-limit").click(); a.keyboard.type("500000")
        a.get_by_label("Dia de fechamento").select_option(label="Dia 3")
        a.get_by_label("Dia de vencimento").select_option(label="Dia 10")
        a.get_by_label("Conta que costuma pagar a fatura").select_option(label="Conta do João")
        a.screenshot(path=OUT / "15-novo-cartao.png")
        a.locator("button[form=card-form]").click()
        expect(a.get_by_text("Cartão cadastrado")).to_be_visible()
    step("cadastra cartão pela tela", card_create)

    def credit_purchase():
        a.get_by_role("button", name="Novo lançamento").first.click()
        a.locator("#tx-amount").click(); a.keyboard.type("120000")
        a.get_by_label("Descrição", exact=True).fill("TV da sala")
        a.get_by_label("Categoria").select_option(label="Outros")
        a.get_by_role("radio", name="Crédito").click()
        a.get_by_label("Parcelas").select_option(index=2)
        a.get_by_role("radio", name="Casal").click()
        expect(a.get_by_text("A 1ª parcela vai na fatura que vence em")).to_be_visible()
        a.screenshot(path=OUT / "16-compra-credito.png")
        a.get_by_role("button", name="Salvar lançamento").click()
        expect(a.get_by_text("Lançamento salvo")).to_be_visible()
        expect(b.get_by_text("João lançou um gasto de R$ 1.200,00 no crédito em 3x")).to_be_visible(timeout=5000)
    step("compra de R$ 1.200 em 3x no crédito (e o aviso chega no celular)", credit_purchase)

    def card_view():
        expect(a.get_by_text("Limite usado").first).to_be_visible()
        expect(a.get_by_text("R$ 1.200,00").first).to_be_visible()
        expect(a.get_by_text("Próximo pagamento:")).to_be_visible()
        a.wait_for_timeout(400)
        a.screenshot(path=OUT / "17-cartoes-pc.png", full_page=True)
    step("tela de cartões mostra limite usado e próxima fatura", card_view)

    def pay():
        a.get_by_role("button", name="Pagar fatura").click()
        expect(a.locator("#pay-amount")).to_have_value(re.compile(r"R\$\s400,00"))
        a.screenshot(path=OUT / "18-pagar-fatura.png")
        a.get_by_role("button", name="Registrar pagamento").click()
        expect(a.get_by_text("Pagamento registrado")).to_be_visible()
        expect(a.get_by_text("Pagamento em", exact=False).first).to_be_visible()
        expect(a.get_by_text("Próximo pagamento:")).to_have_count(0)   # nada mais a pagar
        expect(a.get_by_text("Limite usado").first).to_contain_text("800,00")  # 1.200 - 400 liberados
        a.screenshot(path=OUT / "18b-fatura-paga.png", full_page=True)
    step("paga a fatura: pagamento aparece e o limite é liberado", pay)

    def dash_after_card():
        a.goto(BASE)
        # disponível: 11.795,30 - 35 (cinema) - 52,90+47,90 (edição) - 29,90 (farmácia da esposa) - 400 (fatura)
        expect(a.get_by_text("R$ 11.325,40").first).to_be_visible()
        expect(a.get_by_role("heading", name="Cartões")).to_be_visible()
        a.screenshot(path=OUT / "19-inicio-com-cartao.png", full_page=True)
    step("início desconta o pagamento da fatura e mostra o cartão", dash_after_card)

    def mobile_cards():
        b.goto(BASE + "/cartoes")
        expect(b.get_by_text("Nubank do João")).to_be_visible()
        b.screenshot(path=OUT / "20-cartoes-celular.png", full_page=True)
    step("cartões no celular", mobile_cards)

    # 401 (senha errada) e 409 (conflito) são respostas esperadas dos testes acima
    real_errors = [e for e in errors if "favicon" not in e and "status of 401" not in e and "status of 409" not in e]
    step("sem erros no console", lambda: (_ for _ in ()).throw(Exception("; ".join(real_errors[:3]))) if real_errors else None)
    browser.close()

print(f"\n{sum(ok)}/{len(ok)} passos ok")
sys.exit(0 if all(ok) else 1)
