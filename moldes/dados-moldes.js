/*
 * BASE DE MOLDES (carga inicial)
 * ------------------------------------------------------------
 * Este arquivo é a base "oficial" que o sistema carrega na primeira vez.
 * Depois, cadastros/alterações feitos na tela ficam salvos no navegador
 * (localStorage). Use "Exportar JSON" na tela e cole aqui para oficializar.
 *
 * Prateleiras:
 *   E = Lado Esquerdo  -> 4 níveis x 8 fileiras = 32 posições
 *   D = Lado Direito   -> 4 níveis x 7 fileiras = 28 posições
 *   F = Fundo Barracão -> 5 níveis x 4 fileiras = 20 posições
 *
 * Campos: numero, pn (vários PNs separados por vírgula), descricao,
 *         prateleira (E/D/F), nivel, fileira, peso (kg),
 *         dimensoes (mm, "L x A x C"), fabricante, os, obs, fotos[]
 */
window.MOLDES_BASE = [
  {
    numero: "M095",
    pn: "100.01.0472.04",
    descricao: "IP DUCT 94.8226P",
    prateleira: "E",
    nivel: 1,
    fileira: 1,
    peso: 1200,
    dimensoes: "850 x 664 x 1870",
    fabricante: "Prodemol",
    os: "584A",
    obs: "Posição de exemplo - confirmar no barracão.",
    fotos: ["fotos/M095.webp", "fotos/M095-placa.webp"]
  }
];
