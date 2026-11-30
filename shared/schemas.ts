// Validações usadas no servidor (obrigatórias) e nos formulários (conforto).
import { z } from 'zod';
import { isValidISODate } from './dates';

export const PAYMENT_METHODS = ['pix', 'debito', 'credito', 'dinheiro', 'boleto', 'ted'] as const;
export const CASH_METHODS = ['pix', 'debito', 'dinheiro', 'boleto', 'ted'] as const;
export const PAYMENT_LABELS: Record<string, string> = {
  pix: 'Pix', debito: 'Débito', dinheiro: 'Dinheiro', boleto: 'Boleto', ted: 'TED/DOC', credito: 'Crédito',
};

export const ACCOUNT_TYPES = ['corrente', 'poupanca', 'carteira', 'investimento'] as const;
export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  corrente: 'Conta corrente', poupanca: 'Poupança', carteira: 'Carteira (dinheiro)', investimento: 'Investimento',
};

export const SCOPES = ['individual', 'compartilhado'] as const;

const MAX_CENTS = 10_000_000_000; // R$ 100 milhões

const id = z.string().min(1).max(64);
const isoDate = z.string().refine(isValidISODate, 'Data inválida');
const amount = z.number({ message: 'Informe o valor' })
  .int('Valor inválido')
  .positive('O valor precisa ser maior que zero')
  .max(MAX_CENTS, 'Valor alto demais');
const description = z.string().trim().max(200, 'Descrição muito longa').default('');

const receita = z.object({
  type: z.literal('receita'),
  amount_cents: amount,
  date: isoDate,
  description,
  category_id: id,
  account_id: id,
  payment_method: z.enum(CASH_METHODS).nullable().default(null),
  scope: z.enum(SCOPES),
  responsible_user_id: id.nullable().default(null),
});

// Saída à vista sai de uma conta; no crédito vai para o cartão, em 1 a 24 parcelas.
const despesa = z.object({
  type: z.literal('despesa'),
  amount_cents: amount,
  date: isoDate,
  description,
  category_id: id,
  payment_method: z.enum(PAYMENT_METHODS, { message: 'Escolha a forma de pagamento' }),
  account_id: id.nullable().default(null),
  card_id: id.nullable().default(null),
  installments: z.number().int().min(1).max(24, 'Até 24 parcelas').default(1),
  scope: z.enum(SCOPES),
  responsible_user_id: id.nullable().default(null),
});

// Pagar a fatura: o dinheiro sai da conta e quita o cartão. Não é gasto.
const pagamentoFatura = z.object({
  type: z.literal('pagamento_fatura'),
  amount_cents: amount,
  date: isoDate,
  description,
  account_id: id,
  card_id: id,
  invoice_id: id,
});

const transferencia = z.object({
  type: z.literal('transferencia'),
  amount_cents: amount,
  date: isoDate,
  description,
  account_id: id,
  to_account_id: id,
  scope: z.enum(SCOPES).nullable().default(null),
  responsible_user_id: id.nullable().default(null),
});

function scopeRule(v: { scope?: string | null; responsible_user_id?: string | null; type: string } & Record<string, unknown>, ctx: z.RefinementCtx) {
  if (v.type === 'despesa') {
    if (v.payment_method === 'credito' && !v.card_id) ctx.addIssue({ code: 'custom', path: ['card_id'], message: 'Escolha o cartão' });
    if (v.payment_method !== 'credito' && !v.account_id) ctx.addIssue({ code: 'custom', path: ['account_id'], message: 'Escolha a conta' });
    if (v.payment_method !== 'credito' && v.installments !== 1) ctx.addIssue({ code: 'custom', path: ['installments'], message: 'Parcelar só no crédito' });
  }
  if (v.scope === 'individual' && !v.responsible_user_id) {
    ctx.addIssue({ code: 'custom', path: ['responsible_user_id'], message: 'Diga de quem é este lançamento' });
  }
  if (v.type === 'transferencia' && v.account_id === v.to_account_id) {
    ctx.addIssue({ code: 'custom', path: ['to_account_id'], message: 'Origem e destino precisam ser contas diferentes' });
  }
}

export const transactionInput = z.discriminatedUnion('type', [receita, despesa, transferencia, pagamentoFatura])
  .superRefine(scopeRule as never);
export type TransactionInput = z.infer<typeof transactionInput>;

export const transactionCreate = z.object({
  idempotency_key: z.string().min(8).max(64),
  data: transactionInput,
});

export const transactionUpdate = z.object({
  version: z.string().min(1),
  data: transactionInput,
});

export const accountInput = z.object({
  name: z.string().trim().min(1, 'Informe o nome da conta').max(60),
  type: z.enum(ACCOUNT_TYPES),
  owner_user_id: id.nullable(),
  institution: z.string().trim().max(60).nullable().default(null),
  opening_balance_cents: z.number().int().min(-MAX_CENTS).max(MAX_CENTS),
  opening_date: isoDate,
  archived: z.boolean().default(false),
});
export type AccountInput = z.infer<typeof accountInput>;

export const cardInput = z.object({
  name: z.string().trim().min(1, 'Informe o nome do cartão').max(60),
  holder_user_id: id,
  limit_cents: z.number().int().min(0).max(MAX_CENTS),
  closing_day: z.number().int().min(1, 'Dia de fechamento inválido').max(31, 'Dia de fechamento inválido'),
  due_day: z.number().int().min(1, 'Dia de vencimento inválido').max(31, 'Dia de vencimento inválido'),
  default_payment_account_id: id.nullable().default(null),
  archived: z.boolean().default(false),
});
export type CardInput = z.infer<typeof cardInput>;

const login = z.string().trim().toLowerCase()
  .regex(/^[a-z0-9._-]{3,30}$/, 'Usuário: 3 a 30 letras, números, ponto, hífen ou _');
const newPassword = z.string().min(12, 'A senha precisa de pelo menos 12 caracteres').max(200);

// Primeiro acesso cria UM usuário por vez (cada senha custa processamento).
export const setupInput = z.object({
  token: z.string().min(1, 'Informe o token de instalação'),
  user: z.object({
    name: z.string().trim().min(1, 'Informe o nome').max(40),
    login,
    password: newPassword,
  }),
});

export const loginInput = z.object({
  login: z.string().trim().toLowerCase().min(1).max(30),
  password: z.string().min(1).max(200),
});

export const passwordChangeInput = z.object({
  current: z.string().min(1, 'Informe a senha atual'),
  next: newPassword,
});

export const profileInput = z.object({
  name: z.string().trim().min(1, 'Informe o nome').max(40),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida'),
});
