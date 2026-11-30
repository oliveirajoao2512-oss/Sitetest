-- =====================================================================
-- Migração 0002 — família e categorias padrão
-- Os dois usuários NÃO são criados aqui: a tela de primeiro acesso cria
-- João e a esposa com senha (hash feito no Worker), protegida por um
-- token de instalação guardado como secret.
-- Classificação do Raio-X é só o ponto de partida: tudo é editável.
-- "Cartão de crédito" NÃO é categoria de despesa — pagar fatura é
-- 'pagamento_fatura' e o gasto já foi contado em cada compra.
-- =====================================================================

INSERT INTO families (id, name) VALUES ('familia', 'Nossa família');

-- Receitas
INSERT INTO categories (id, family_id, parent_id, name, kind, classification, sort_order) VALUES
  ('cat_salario',        'familia', NULL, 'Salário',        'receita', NULL, 10),
  ('cat_renda_extra',    'familia', NULL, 'Renda extra',    'receita', NULL, 20),
  ('cat_horas_extras',   'familia', NULL, 'Horas extras',   'receita', NULL, 30),
  ('cat_comissoes',      'familia', NULL, 'Comissões',      'receita', NULL, 40),
  ('cat_reembolsos',     'familia', NULL, 'Reembolsos',     'receita', NULL, 50),
  ('cat_outras_receitas','familia', NULL, 'Outras receitas','receita', NULL, 60);

-- Despesas: categorias-mãe
INSERT INTO categories (id, family_id, parent_id, name, kind, classification, sort_order) VALUES
  ('cat_alimentacao', 'familia', NULL, 'Alimentação',          'despesa', 'essencial',   100),
  ('cat_vestuario',   'familia', NULL, 'Vestuário',            'despesa', 'dispensavel', 200),
  ('cat_transporte',  'familia', NULL, 'Transporte',           'despesa', 'importante',  300),
  ('cat_moradia',     'familia', NULL, 'Moradia',              'despesa', 'essencial',   400),
  ('cat_saude',       'familia', NULL, 'Saúde',                'despesa', 'essencial',   500),
  ('cat_lazer',       'familia', NULL, 'Lazer',                'despesa', 'dispensavel', 600),
  ('cat_assinaturas', 'familia', NULL, 'Assinaturas',          'despesa', 'dispensavel', 700),
  ('cat_educacao',    'familia', NULL, 'Educação',             'despesa', 'importante',  800),
  ('cat_filhos',      'familia', NULL, 'Despesas com filhos',  'despesa', 'essencial',   900),
  ('cat_compras',     'familia', NULL, 'Compras pessoais',     'despesa', 'superfluo',   1000),
  ('cat_juros',       'familia', NULL, 'Juros e tarifas',      'despesa', 'dispensavel', 1100),
  ('cat_outros',      'familia', NULL, 'Outros',               'despesa', 'importante',  1200);

-- Despesas: subcategorias
INSERT INTO categories (id, family_id, parent_id, name, kind, classification, sort_order) VALUES
  ('cat_supermercado', 'familia', 'cat_alimentacao', 'Supermercado',        'despesa', 'essencial',   110),
  ('cat_restaurantes', 'familia', 'cat_alimentacao', 'Restaurantes',        'despesa', 'dispensavel', 120),
  ('cat_fast_food',    'familia', 'cat_alimentacao', 'Fast food',           'despesa', 'superfluo',   130),
  ('cat_roupas',       'familia', 'cat_vestuario',   'Roupas',              'despesa', 'dispensavel', 210),
  ('cat_calcados',     'familia', 'cat_vestuario',   'Calçados',            'despesa', 'dispensavel', 220),
  ('cat_combustivel',  'familia', 'cat_transporte',  'Combustível',         'despesa', 'importante',  310),
  ('cat_app_onibus',   'familia', 'cat_transporte',  'App e ônibus',        'despesa', 'importante',  320),
  ('cat_aluguel',      'familia', 'cat_moradia',     'Aluguel ou parcela',  'despesa', 'essencial',   410),
  ('cat_agua_energia', 'familia', 'cat_moradia',     'Água e energia',      'despesa', 'essencial',   420),
  ('cat_internet',     'familia', 'cat_moradia',     'Internet e telefone', 'despesa', 'importante',  430),
  ('cat_consultas',    'familia', 'cat_saude',       'Consultas e plano',   'despesa', 'essencial',   510),
  ('cat_farmacia',     'familia', 'cat_saude',       'Farmácia',            'despesa', 'essencial',   520);
