// Histórico: toda alteração grava quem, quando, o antes e o depois.
// Sempre no MESMO batch da alteração (tudo ou nada).
// `onlyIfChanged` faz o registro só acontecer se a instrução anterior do
// batch realmente alterou uma linha (evita histórico de edição recusada).

export type AuditAction = 'criar' | 'editar' | 'excluir' | 'restaurar';

export function auditStatement(
  db: D1Database,
  a: {
    familyId: string;
    userId: string;
    entity: string;
    entityId: string;
    action: AuditAction;
    before?: unknown;
    after?: unknown;
    onlyIfChanged?: boolean;
  },
): D1PreparedStatement {
  const cols = 'family_id, user_id, entity, entity_id, action, before_json, after_json';
  const values = [
    a.familyId, a.userId, a.entity, a.entityId, a.action,
    a.before === undefined ? null : JSON.stringify(a.before),
    a.after === undefined ? null : JSON.stringify(a.after),
  ];
  const sql = a.onlyIfChanged
    ? `INSERT INTO audit_log (${cols}) SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1`
    : `INSERT INTO audit_log (${cols}) VALUES (?, ?, ?, ?, ?, ?, ?)`;
  return db.prepare(sql).bind(...values);
}
