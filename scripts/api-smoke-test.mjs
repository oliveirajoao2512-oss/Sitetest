// Teste de ponta a ponta da API (rode com o `wrangler dev` no ar e banco local zerado).
// Uso: node scripts/api-smoke-test.mjs http://127.0.0.1:8787 <SETUP_TOKEN>
const BASE = process.argv[2] ?? 'http://127.0.0.1:8787';
const TOKEN = process.argv[3] ?? 'token-local-de-teste';

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`OK   ${name}`); }
  else { fail++; console.log(`ERRO ${name} ${extra}`); }
}

function client() {
  let cookie = '';
  return {
    get cookie() { return cookie; },
    async req(method, path, body, { csrf = true } = {}) {
      const headers = { 'content-type': 'application/json' };
      if (csrf) headers['x-nd-csrf'] = '1';
      if (cookie) headers.cookie = cookie;
      const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
      const set = res.headers.get('set-cookie');
      if (set) {
        const m = set.match(/nd_session=([^;]*)/);
        if (m) cookie = m[1] ? `nd_session=${m[1]}` : '';
      }
      let json = null;
      try { json = await res.json(); } catch { /* vazio */ }
      return { status: res.status, json };
    },
  };
}

const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const month = today.slice(0, 7);
const key = () => crypto.randomUUID();
const R = v => Math.round(v * 100);

const joao = client(), esposa = client(), anon = client();

// --- primeiro acesso -------------------------------------------------------
let r = await anon.req('GET', '/api/auth/status');
check('status pede primeiro acesso', r.json.setupRequired === true);
const users = [
  { name: 'João', login: 'joao', password: 'senha-forte-joao-123' },
  { name: 'Esposa', login: 'esposa', password: 'senha-forte-esposa-123' },
];
r = await anon.req('POST', '/api/auth/setup', { token: 'errado', user: users[0] });
check('setup com token errado é recusado', r.status === 403, r.status);
r = await anon.req('POST', '/api/auth/setup', { token: TOKEN, user: { ...users[1], password: 'curta' } });
check('setup com senha curta é recusado', r.status === 400 && /12 caracteres/.test(r.json.error), JSON.stringify(r.json));
r = await anon.req('POST', '/api/auth/setup', { token: TOKEN, user: users[0] });
check('setup cria o 1º usuário', r.status === 201 && r.json.created === 1, JSON.stringify(r.json));
r = await anon.req('GET', '/api/auth/status');
check('status ainda pede o 2º usuário', r.json.setupRequired === true && r.json.setupUsers.join() === 'João');
r = await anon.req('POST', '/api/auth/setup', { token: TOKEN, user: { ...users[1], login: 'joao' } });
check('setup recusa usuário repetido', r.status === 409, r.status);
r = await anon.req('POST', '/api/auth/setup', { token: TOKEN, user: users[1] });
check('setup cria o 2º usuário', r.status === 201 && r.json.created === 2);
r = await anon.req('POST', '/api/auth/setup', { token: TOKEN, user: { ...users[1], login: 'terceiro' } });
check('setup não cria um 3º usuário', r.status === 409, r.status);

// --- login -------------------------------------------------------------------
r = await joao.req('POST', '/api/auth/login', { login: 'joao', password: 'errada' });
check('senha errada é recusada', r.status === 401);
r = await joao.req('POST', '/api/auth/login', { login: 'JOAO', password: users[0].password });
check('João entra (login sem diferenciar maiúscula)', r.status === 200 && joao.cookie.startsWith('nd_session='), JSON.stringify(r.json));
r = await esposa.req('POST', '/api/auth/login', { login: 'esposa', password: users[1].password });
check('Esposa entra', r.status === 200);
r = await anon.req('GET', '/api/me');
check('sem sessão não acessa a API', r.status === 401);
r = await joao.req('GET', '/api/me');
const me = r.json.user, family = r.json.users;
check('/me devolve os dois usuários', family.length === 2);
const idJoao = family.find(u => u.name === 'João').id, idEsposa = family.find(u => u.name === 'Esposa').id;
r = await joao.req('POST', '/api/accounts', { name: 'X' }, { csrf: false });
check('gravação sem cabeçalho anti-CSRF é bloqueada', r.status === 403);

// --- contas ------------------------------------------------------------------
const acc = async (c, body) => (await c.req('POST', '/api/accounts', { institution: null, archived: false, opening_date: today, ...body })).json.account;
const aJoao = await acc(joao, { name: 'Conta João', type: 'corrente', owner_user_id: idJoao, opening_balance_cents: R(1000) });
const aEsposa = await acc(esposa, { name: 'Conta Esposa', type: 'corrente', owner_user_id: idEsposa, opening_balance_cents: R(500) });
const aCasal = await acc(joao, { name: 'Conta conjunta', type: 'corrente', owner_user_id: null, opening_balance_cents: 0 });
const aInv = await acc(joao, { name: 'Investimentos', type: 'investimento', owner_user_id: null, opening_balance_cents: 0 });
check('4 contas criadas', aJoao && aEsposa && aCasal && aInv);

r = await joao.req('GET', '/api/categories');
const cat = n => r.json.categories.find(c => c.name === n).id;
const cats = { salario: cat('Salário'), mercado: cat('Supermercado'), fastfood: cat('Fast food'), lazer: cat('Lazer') };

// --- lançamentos -------------------------------------------------------------
const tx = async (c, data, k = key()) => c.req('POST', '/api/transactions', { idempotency_key: k, data: { description: '', date: today, ...data } });
r = await tx(joao, { type: 'receita', amount_cents: R(5000), category_id: cats.salario, account_id: aJoao.id, payment_method: 'ted', scope: 'individual', responsible_user_id: idJoao, description: 'Salário' });
check('receita criada', r.status === 201 && r.json.transaction.created_by_name === 'João', JSON.stringify(r.json));
r = await tx(esposa, { type: 'despesa', amount_cents: R(600), category_id: cats.mercado, account_id: aCasal.id, payment_method: 'debito', scope: 'compartilhado', description: 'Mercado do mês' });
check('despesa compartilhada criada pela esposa', r.status === 201 && r.json.transaction.responsible_user_id === null);
r = await tx(joao, { type: 'transferencia', amount_cents: R(2000), account_id: aJoao.id, to_account_id: aCasal.id, scope: 'individual', responsible_user_id: idJoao, description: 'Parte do João' });
check('transferência criada', r.status === 201);
const k1 = key();
r = await tx(joao, { type: 'despesa', amount_cents: R(280), category_id: cats.fastfood, account_id: aJoao.id, payment_method: 'pix', scope: 'individual', responsible_user_id: idJoao, description: 'Lanche' }, k1);
const lancheId = r.json.transaction.id;
check('despesa individual criada', r.status === 201);
r = await tx(joao, { type: 'despesa', amount_cents: R(280), category_id: cats.fastfood, account_id: aJoao.id, payment_method: 'pix', scope: 'individual', responsible_user_id: idJoao, description: 'Lanche' }, k1);
check('reenvio do mesmo formulário não duplica', r.status === 200 && r.json.created === false && r.json.transaction.id === lancheId);
r = await tx(esposa, { type: 'despesa', amount_cents: R(280), category_id: cats.fastfood, account_id: aEsposa.id, payment_method: 'pix', scope: 'individual', responsible_user_id: idEsposa });
check('aviso de possível duplicidade (mesmo valor/dia/categoria do outro)', r.status === 201 && r.json.duplicates.length === 1 && r.json.duplicates[0].created_by_name === 'João');
r = await tx(joao, { type: 'transferencia', amount_cents: R(1000), account_id: aCasal.id, to_account_id: aInv.id, scope: 'compartilhado' });
check('aporte (transferência para investimento) criado', r.status === 201);

// --- validações no servidor --------------------------------------------------
r = await tx(joao, { type: 'despesa', amount_cents: R(10), category_id: cats.salario, account_id: aJoao.id, payment_method: 'pix', scope: 'compartilhado' });
check('despesa com categoria de entrada é recusada', r.status === 400 && /categoria de saída/.test(r.json.error));
r = await tx(joao, { type: 'despesa', amount_cents: R(10), category_id: cats.lazer, account_id: aJoao.id, payment_method: 'pix', scope: 'individual' });
check('gasto individual sem responsável é recusado', r.status === 400);
r = await tx(joao, { type: 'transferencia', amount_cents: R(10), account_id: aJoao.id, to_account_id: aJoao.id });
check('transferência para a mesma conta é recusada', r.status === 400);
r = await tx(joao, { type: 'despesa', amount_cents: 0, category_id: cats.lazer, account_id: aJoao.id, payment_method: 'pix', scope: 'compartilhado' });
check('valor zero é recusado', r.status === 400);
r = await tx(joao, { type: 'despesa', amount_cents: R(10), category_id: cats.lazer, account_id: aJoao.id, payment_method: 'credito', scope: 'compartilhado' });
check('crédito ainda não aceito na Fase 1', r.status === 400);
r = await tx(joao, { type: 'despesa', amount_cents: R(10), category_id: cats.lazer, account_id: aJoao.id, payment_method: 'pix', scope: 'compartilhado', date: '2026-02-30' });
check('data inexistente é recusada', r.status === 400);

// --- resumo ------------------------------------------------------------------
const dash = async () => (await joao.req('GET', `/api/dashboard?month=${month}`)).json;
let d = await dash();
// João: 1000 + 5000 - 2000 - 280 = 3720 | Esposa: 500 - 280 = 220 | Conjunta: 2000 - 600 - 1000 = 400
check('disponível = 3720 + 220 + 400', d.available_cents === R(4340), d.available_cents);
check('investido = 1000 (aporte não é gasto)', d.invested_cents === R(1000), d.invested_cents);
check('entradas do mês = 5000 (transferência não é renda)', d.income_cents === R(5000), d.income_cents);
check('gastos do mês = 600 + 280 + 280', d.spending_cents === R(1160), d.spending_cents);
const person = (s, u) => d.by_person.find(p => p.scope === s && p.responsible_user_id === u)?.total ?? 0;
check('gastos por pessoa', person('individual', idJoao) === R(280) && person('individual', idEsposa) === R(280) && person('compartilhado', null) === R(600), JSON.stringify(d.by_person));
check('categoria-mãe Alimentação = 1160', d.by_category[0].name === 'Alimentação' && d.by_category[0].total === R(1160), JSON.stringify(d.by_category));

// --- edição com conflito -----------------------------------------------------
r = await joao.req('GET', `/api/transactions/${lancheId}`);
const v1 = r.json.transaction.version;
const lancheData = { type: 'despesa', amount_cents: R(300), date: today, description: 'Lanche + refri', category_id: cats.fastfood, account_id: aJoao.id, payment_method: 'pix', scope: 'individual', responsible_user_id: idJoao };
r = await esposa.req('PUT', `/api/transactions/${lancheId}`, { version: v1, data: { ...lancheData, amount_cents: R(290) } });
check('esposa edita o lançamento', r.status === 200 && r.json.transaction.updated_by_name === 'Esposa', JSON.stringify(r.json));
r = await joao.req('PUT', `/api/transactions/${lancheId}`, { version: v1, data: lancheData });
check('edição com versão antiga é recusada e diz quem alterou', r.status === 409 && r.json.details.by === 'Esposa', JSON.stringify(r.json));
r = await joao.req('GET', `/api/transactions/${lancheId}`);
r = await joao.req('PUT', `/api/transactions/${lancheId}`, { version: r.json.transaction.version, data: lancheData });
check('edição com versão atual funciona', r.status === 200 && r.json.transaction.amount_cents === R(300));
r = await joao.req('GET', `/api/transactions/${lancheId}`);
check('histórico: criar, editar, editar', r.json.history.map(h => h.action).join(',') === 'criar,editar,editar' && r.json.history[1].user_name === 'Esposa');

// --- lixeira -----------------------------------------------------------------
r = await esposa.req('DELETE', `/api/transactions/${lancheId}`);
check('exclusão', r.status === 200);
d = await dash();
check('excluído sai das somas', d.spending_cents === R(880) && d.available_cents === R(4340 + 280), `${d.spending_cents} ${d.available_cents}`);
r = await joao.req('GET', '/api/transactions?trash=1');
check('excluído aparece na lixeira com quem excluiu', r.json.transactions.length === 1 && r.json.transactions[0].deleted_by_name === 'Esposa');
r = await joao.req('PUT', `/api/transactions/${lancheId}`, { version: 'x', data: lancheData });
check('não edita item da lixeira', r.status === 409);
r = await joao.req('POST', `/api/transactions/${lancheId}/restore`);
check('restaurar', r.status === 200 && r.json.transaction.deleted_at === null);
d = await dash();
check('restaurado volta às somas', d.spending_cents === R(1180), d.spending_cents);

// --- listas e filtros ----------------------------------------------------------
r = await joao.req('GET', `/api/transactions?month=${month}`);
check('lista do mês tem os 6 lançamentos', r.json.transactions.length === 6, r.json.transactions.length);
r = await joao.req('GET', `/api/transactions?month=${month}&category=${r.json.transactions.find(t => t.category_name === 'Fast food').category_parent_id}`);
check('filtro por categoria-mãe', r.json.transactions.length === 3 && r.json.transactions.every(t => t.parent_category_name === 'Alimentação'));
r = await joao.req('GET', `/api/transactions?month=${month}&person=compartilhado`);
check('filtro compartilhados', r.json.transactions.length === 2);
r = await joao.req('GET', `/api/transactions?month=${month}&account=${aCasal.id}`);
check('filtro por conta inclui transferências de entrada e saída', r.json.transactions.length === 3);


// --- cartão de crédito ---------------------------------------------------------
const next = (() => { const [y, m] = month.split('-').map(Number); const t = y * 12 + m; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; })();
const next2 = (() => { const [y, m] = next.split('-').map(Number); const t = y * 12 + m; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; })();
const next3 = (() => { const [y, m] = next2.split('-').map(Number); const t = y * 12 + m; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; })();
r = await joao.req('POST', '/api/cards', { name: 'Cartão João', holder_user_id: idJoao, limit_cents: R(5000), closing_day: 3, due_day: 10, default_payment_account_id: aJoao.id, archived: false });
const card = r.json.card;
check('cartão cadastrado', r.status === 201 && card.used_cents === 0, JSON.stringify(r.json));
r = await joao.req('POST', '/api/cards', { name: 'X', holder_user_id: idJoao, limit_cents: 0, closing_day: 32, due_day: 10, archived: false });
check('dia de fechamento inválido é recusado', r.status === 400);

const dashBefore = await dash();
const credit = (data, k = key()) => tx(joao, { type: 'despesa', payment_method: 'credito', card_id: card.id, account_id: null, ...data }, k);
const kTv = key();
r = await credit({ amount_cents: R(1200), installments: 3, date: `${month}-02`, category_id: cats.lazer, scope: 'compartilhado', description: 'TV' }, kTv);
const tvId = r.json.transaction.id;
check('compra parcelada no crédito', r.status === 201 && r.json.transaction.card_name === 'Cartão João' && r.json.transaction.installments === 3, JSON.stringify(r.json));
r = await credit({ amount_cents: R(1200), installments: 3, date: `${month}-02`, category_id: cats.lazer, scope: 'compartilhado', description: 'TV' }, kTv);
check('reenvio da compra parcelada não duplica', r.json.created === false && r.json.transaction.id === tvId);
r = await joao.req('GET', `/api/transactions/${tvId}`);
check('3 parcelas nas faturas certas (fecha dia 3: compra dia 2 cai na fatura deste mês)',
  r.json.installments.map(i => `${i.number}:${i.amount_cents}:${i.due_date}`).join(' ') === `1:40000:${month}-10 2:40000:${next}-10 3:40000:${next2}-10`,
  JSON.stringify(r.json.installments));
r = await credit({ amount_cents: R(120), installments: 1, date: `${month}-20`, category_id: cats.fastfood, scope: 'individual', responsible_user_id: idJoao, description: 'Lanche no crédito' });
const lancheCredId = r.json.transaction.id;
r = await joao.req('GET', `/api/transactions/${lancheCredId}`);
check('compra depois do fechamento vai para a fatura seguinte', r.json.installments[0].due_date === `${next}-10` && r.json.installments[0].competence_month === month);

let cards = (await joao.req('GET', '/api/cards')).json.cards;
check('limite usado = 1200 + 120 (inclui parcelas futuras)', cards[0].used_cents === R(1320), cards[0].used_cents);
d = await dash();
check('gasto do mês soma só a 1ª parcela da TV + lanche', d.spending_cents === dashBefore.spending_cents + R(520), `${d.spending_cents - dashBefore.spending_cents}`);
check('disponível nas contas não muda com compra no crédito', d.available_cents === dashBefore.available_cents);
const dNext = (await joao.req('GET', `/api/dashboard?month=${next}`)).json;
check('2ª parcela conta no orçamento do mês seguinte', dNext.spending_cents === R(400), dNext.spending_cents);

r = await tx(joao, { type: 'despesa', payment_method: 'credito', amount_cents: R(10), category_id: cats.lazer, scope: 'compartilhado', account_id: null, card_id: null });
check('crédito sem cartão é recusado', r.status === 400 && /cartão/.test(r.json.error), JSON.stringify(r.json));
r = await tx(joao, { type: 'despesa', payment_method: 'pix', amount_cents: R(10), category_id: cats.lazer, scope: 'compartilhado', account_id: aJoao.id, installments: 2 });
check('parcelar no Pix é recusado', r.status === 400);

// pagamento da fatura deste mês
const invThis = `${card.id}:${month}`;
r = await tx(joao, { type: 'pagamento_fatura', amount_cents: R(400), account_id: aJoao.id, card_id: card.id, invoice_id: invThis, description: '' });
const payId = r.json.transaction.id;
check('pagamento de fatura lançado', r.status === 201, JSON.stringify(r.json));
cards = (await joao.req('GET', '/api/cards')).json.cards;
check('pagamento libera o limite (1320 - 400)', cards[0].used_cents === R(920));
const d2 = await dash();
check('pagamento de fatura NÃO conta como gasto', d2.spending_cents === d.spending_cents, `${d2.spending_cents} vs ${d.spending_cents}`);
check('pagamento tira o dinheiro da conta', d2.available_cents === d.available_cents - R(400));
r = await joao.req('GET', `/api/cards/${card.id}/invoices/${encodeURIComponent(invThis)}`);
check('fatura do mês: 1 parcela, 1 pagamento, nada a pagar', r.json.items.length === 1 && r.json.payments.length === 1 && r.json.invoice.amount_due_cents === 0, JSON.stringify(r.json.invoice));
r = await joao.req('GET', `/api/cards/${card.id}/invoices/${encodeURIComponent(`${card.id}:${next}`)}`);
check('próxima fatura: parcela 2 da TV + lanche = 520', r.json.invoice.total_cents === R(520) && r.json.items.length === 2);
check('dashboard mostra fatura a pagar', d2.invoices_to_pay_cents === R(520) && d2.cards[0].next_due_date === `${next}-10`, JSON.stringify(d2.cards));

r = await joao.req('POST', '/api/cards', { name: 'Cartão Esposa', holder_user_id: idEsposa, limit_cents: R(3000), closing_day: 25, due_day: 5, default_payment_account_id: null, archived: false });
const card2 = r.json.card;
r = await tx(joao, { type: 'pagamento_fatura', amount_cents: R(10), account_id: aJoao.id, card_id: card2.id, invoice_id: invThis, description: '' });
check('pagar fatura de outro cartão é recusado', r.status === 400);

// editar: TV de 3x para 4x
r = await joao.req('GET', `/api/transactions/${tvId}`);
r = await joao.req('PUT', `/api/transactions/${tvId}`, { version: r.json.transaction.version, data: { type: 'despesa', payment_method: 'credito', card_id: card.id, account_id: null, installments: 4, amount_cents: R(1200), date: `${month}-02`, category_id: cats.lazer, scope: 'compartilhado', responsible_user_id: null, description: 'TV' } });
check('edita parcelamento', r.status === 200 && r.json.transaction.installments === 4, JSON.stringify(r.json));
r = await joao.req('GET', `/api/transactions/${tvId}`);
check('agora são 4 parcelas de 300', r.json.installments.length === 4 && r.json.installments.every(i => i.amount_cents === R(300)) && r.json.installments[3].due_date === `${next3}-10`);
// editar: lanche do crédito para o débito
r = await joao.req('GET', `/api/transactions/${lancheCredId}`);
r = await joao.req('PUT', `/api/transactions/${lancheCredId}`, { version: r.json.transaction.version, data: { type: 'despesa', payment_method: 'debito', card_id: null, account_id: aJoao.id, installments: 1, amount_cents: R(120), date: `${month}-20`, category_id: cats.fastfood, scope: 'individual', responsible_user_id: idJoao, description: 'Lanche' } });
r = await joao.req('GET', `/api/transactions/${lancheCredId}`);
check('crédito → débito remove as parcelas', r.json.installments.length === 0 && r.json.transaction.card_id === null);
cards = (await joao.req('GET', '/api/cards')).json.cards;
check('limite usado = 1200 - 400', cards.find(x => x.id === card.id).used_cents === R(800), cards[0].used_cents);
// excluir compra e pagamento
await joao.req('DELETE', `/api/transactions/${tvId}`);
cards = (await joao.req('GET', '/api/cards')).json.cards;
check('compra excluída sai do limite (sobra crédito do pagamento)', cards.find(x => x.id === card.id).used_cents === -R(400));
await joao.req('POST', `/api/transactions/${tvId}/restore`);
await joao.req('DELETE', `/api/transactions/${payId}`);
cards = (await joao.req('GET', '/api/cards')).json.cards;
check('pagamento excluído volta a ocupar o limite', cards.find(x => x.id === card.id).used_cents === R(1200));
r = await joao.req('GET', `/api/transactions?month=${month}&card=${card.id}`);
check('filtro por cartão', r.json.transactions.length === 1 && r.json.transactions[0].id === tvId);

// --- sincronização e tempo real ------------------------------------------------
r = await joao.req('GET', '/api/sync?since=0');
const seq0 = r.json.seq;
check('sync devolve versão e entidades', seq0 > 0 && r.json.entities.includes('transactions'));

const got = [];
const ws = new WebSocket(BASE.replace('http', 'ws') + '/api/realtime', { headers: { cookie: esposa.cookie } });
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; setTimeout(() => rej(new Error('timeout ws')), 5000); });
ws.onmessage = e => got.push(String(e.data));
ws.send('ping');
await tx(joao, { type: 'despesa', amount_cents: R(45), category_id: cats.lazer, account_id: aJoao.id, payment_method: 'pix', scope: 'individual', responsible_user_id: idJoao, description: 'Cinema' });
await new Promise(res => setTimeout(res, 800));
const change = got.map(m => { try { return JSON.parse(m); } catch { return null; } }).find(m => m?.type === 'changed');
check('ping recebe pong', got.includes('pong'), JSON.stringify(got));
check('esposa recebe aviso em tempo real do lançamento do João', change && change.byName === 'João' && change.entities.includes('transactions') && change.seq > seq0, JSON.stringify(got));
ws.close();
r = await esposa.req('GET', `/api/sync?since=${seq0}`);
check('sync depois do aviso mostra a mudança', r.json.seq > seq0 && r.json.entities.includes('transactions'));

// --- conta: editar e arquivar ----------------------------------------------------
r = await joao.req('PUT', `/api/accounts/${aInv.id}`, { name: 'Investimentos XP', type: 'corrente', owner_user_id: null, institution: 'XP', opening_balance_cents: 0, opening_date: today, archived: false });
check('não troca tipo de conta com lançamentos', r.status === 400);
r = await joao.req('PUT', `/api/accounts/${aInv.id}`, { name: 'Investimentos XP', type: 'investimento', owner_user_id: null, institution: 'XP', opening_balance_cents: 0, opening_date: today, archived: false });
check('edita conta', r.status === 200 && r.json.account.name === 'Investimentos XP' && r.json.account.balance_cents === R(1000));

// --- senha, sessão e bloqueio ------------------------------------------------------
r = await esposa.req('POST', '/api/auth/password', { current: 'errada', next: 'nova-senha-esposa-456' });
check('troca de senha exige a atual', r.status === 400);
r = await esposa.req('POST', '/api/auth/password', { current: users[1].password, next: 'nova-senha-esposa-456' });
check('troca de senha', r.status === 200);
r = await anon.req('POST', '/api/auth/login', { login: 'esposa', password: 'nova-senha-esposa-456' });
check('entra com a senha nova', r.status === 200);
r = await joao.req('POST', '/api/auth/logout');
r = await joao.req('GET', '/api/me');
check('depois de sair, a sessão não vale mais', r.status === 401);
const bad = client();
let last;
for (let i = 0; i < 6; i++) last = await bad.req('POST', '/api/auth/login', { login: 'ninguem', password: 'x' });
check('6ª tentativa errada é bloqueada', last.status === 429 && /Tente de novo/.test(last.json.error), JSON.stringify(last.json));

console.log(`\n${pass} ok, ${fail} com erro`);
process.exit(fail ? 1 : 0);
