// Ícone de cada categoria padrão. Categorias criadas por vocês (Fase 2)
// usam o ícone da categoria-mãe ou as iniciais.
import {
  Baby, BadgePercent, Briefcase, Bus, Car, CirclePlus, Package, Clock, Coins, Footprints, Fuel,
  GraduationCap, HeartPulse, House, KeyRound, Percent, Pill, Repeat, RotateCcw, Sandwich, Shirt,
  ShoppingBag, ShoppingCart, Stethoscope, Ticket, Utensils, UtensilsCrossed, Wifi, Zap, type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  cat_salario: Briefcase, cat_renda_extra: Coins, cat_horas_extras: Clock, cat_comissoes: BadgePercent,
  cat_reembolsos: RotateCcw, cat_outras_receitas: CirclePlus,
  cat_alimentacao: Utensils, cat_supermercado: ShoppingCart, cat_restaurantes: UtensilsCrossed, cat_fast_food: Sandwich,
  cat_vestuario: Shirt, cat_roupas: Shirt, cat_calcados: Footprints,
  cat_transporte: Car, cat_combustivel: Fuel, cat_app_onibus: Bus,
  cat_moradia: House, cat_aluguel: KeyRound, cat_agua_energia: Zap, cat_internet: Wifi,
  cat_saude: HeartPulse, cat_consultas: Stethoscope, cat_farmacia: Pill,
  cat_lazer: Ticket, cat_assinaturas: Repeat, cat_educacao: GraduationCap, cat_filhos: Baby,
  cat_compras: ShoppingBag, cat_juros: Percent, cat_outros: Package,
};

export function categoryIcon(id: string | null, parentId: string | null): LucideIcon | null {
  return (id && ICONS[id]) || (parentId && ICONS[parentId]) || null;
}
