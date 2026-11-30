// Dinheiro sempre em centavos inteiros. Formatação só na hora de mostrar.

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatBRL(cents: number): string {
  return brl.format(cents / 100);
}

/** Valor com sinal explícito: +R$ 10,00 / −R$ 10,00 */
export function formatSigned(cents: number): string {
  if (cents === 0) return formatBRL(0);
  return (cents > 0 ? '+' : '−') + formatBRL(Math.abs(cents));
}

/** Converte dígitos digitados (estilo app de banco: 1234 -> R$ 12,34) em centavos. */
export function digitsToCents(raw: string, maxDigits = 12): number {
  const digits = raw.replace(/\D/g, '').slice(0, maxDigits);
  return digits ? parseInt(digits, 10) : 0;
}
