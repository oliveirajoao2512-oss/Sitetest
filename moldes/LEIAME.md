# Matriz de Moldes

Sistema web (HTML + JavaScript, sem instalação) para localizar moldes no barracão.

**Como abrir:** dê dois cliques em `index.html` (Chrome ou Edge).

## Funções
- **Pesquisar** por Nº do molde (ex.: `M095`) ou Part Number (ex.: `100.01.0472.04`, também aceita `100010472`).
- Mostra **foto**, **posição na prateleira** (com o mapa destacando o local), **peso** e **dimensional**.
- **Prateleiras**: mapa das 80 posições com ocupação; clique numa posição para ver os moldes dela.
  - `E` Lado Esquerdo: 4 níveis × 8 fileiras = 32
  - `D` Lado Direito: 4 níveis × 7 fileiras = 28
  - `F` Fundo do barracão: 5 níveis × 4 fileiras = 20
  - Código da posição: `E-N2-F05` = Lado Esquerdo, Nível 2, Fileira 5 (Nível 1 = piso).
  - Cabe mais de um molde por posição.
- **Cadastrar / editar / mover** moldes, com fotos (tiradas pelo celular ou do arquivo).
- **Dados**: backup em JSON, exportar/importar CSV (Excel), trocar o logo da empresa.

## Onde ficam os dados
- `dados-moldes.js`: base inicial (carregada na primeira vez).
- Cadastros feitos na tela ficam salvos no navegador. Faça backup em **Dados → Exportar JSON**.
- Fotos fixas podem ficar na pasta `fotos/` e ser referenciadas como `fotos/M095.webp`.
