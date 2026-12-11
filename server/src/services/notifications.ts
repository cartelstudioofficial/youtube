import type { Queryable } from '../db/index.js';
import { userEvents } from '../lib/events.js';

export interface NotificationRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  data: unknown;
  read_at: string | null;
  created_at: string;
}

export async function createNotification(
  db: Queryable,
  userId: string,
  type: 'SUBMISSION_APPROVED' | 'SUBMISSION_REJECTED' | 'SUBMISSION_RECEIVED' | 'GAME_REPORT' | 'SYSTEM',
  title: string,
  body: string,
  data: Record<string, unknown> = {},
): Promise<NotificationRow> {
  const rows = await db.query<NotificationRow>(
    `INSERT INTO notifications (user_id, type, title, body, data)
     VALUES ($1, $2::notification_type, $3, $4, $5::jsonb)
     RETURNING *`,
    [userId, type, title, body, JSON.stringify(data)],
  );
  return rows.rows[0]!;
}

export function pushNotification(row: NotificationRow): void {
  userEvents.publish({
    userId: row.user_id,
    payload: {
      type: 'notification',
      notification: {
        id: row.id,
        type: row.type,
        title: row.title,
        body: row.body,
        data: row.data,
        readAt: row.read_at,
        createdAt: row.created_at,
      },
    },
  });
}

export async function notifyAdmins(
  db: Queryable,
  type: 'SUBMISSION_RECEIVED' | 'GAME_REPORT',
  title: string,
  body: string,
  data: Record<string, unknown>,
): Promise<NotificationRow[]> {
  const admins = await db.query<{ user_id: string }>(
    `SELECT DISTINCT ur.user_id FROM user_roles ur
      WHERE ur.role_id IN ('ADMIN','SUPER_ADMIN')`,
  );
  const created: NotificationRow[] = [];
  for (const admin of admins.rows) {
    created.push(await createNotification(db, admin.user_id, type, title, body, data));
  }
  return created;
}
