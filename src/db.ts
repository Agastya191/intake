import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const dataDir = resolve(process.env.DATA_DIR || "data");
mkdirSync(dataDir, { recursive: true });

const db = new Database(join(dataDir, "intake.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// Answers are never stored here: they live only in the staff channel message.
db.exec(`
  CREATE TABLE IF NOT EXISTS forms (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id           TEXT    NOT NULL,
    name               TEXT    NOT NULL,
    description        TEXT,
    questions          TEXT    NOT NULL, -- JSON: Question[]
    results_channel_id TEXT    NOT NULL,
    accept_role_id     TEXT,
    created_at         INTEGER NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS forms_guild_name ON forms(guild_id, name COLLATE NOCASE);

  CREATE TABLE IF NOT EXISTS responses (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    form_id    INTEGER NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
    guild_id   TEXT    NOT NULL,
    user_id    TEXT    NOT NULL,
    status     TEXT    NOT NULL CHECK (status IN ('pending', 'accepted', 'denied')),
    channel_id TEXT,
    message_id TEXT,
    created_at INTEGER NOT NULL,
    decided_at INTEGER,
    decided_by TEXT
  );
  CREATE INDEX IF NOT EXISTS responses_pending ON responses(form_id, user_id, status);
`);

export interface Question {
  text: string;
  required: boolean;
}

export interface FormRow {
  id: number;
  guild_id: string;
  name: string;
  description: string | null;
  questions: Question[];
  results_channel_id: string;
  accept_role_id: string | null;
  created_at: number;
}

export type ResponseStatus = "pending" | "accepted" | "denied";

export interface ResponseRow {
  id: number;
  form_id: number;
  guild_id: string;
  user_id: string;
  status: ResponseStatus;
  channel_id: string | null;
  message_id: string | null;
  created_at: number;
  decided_at: number | null;
  decided_by: string | null;
}

type RawForm = Omit<FormRow, "questions"> & { questions: string };
const toForm = (r: RawForm | undefined): FormRow | undefined =>
  r && { ...r, questions: JSON.parse(r.questions) as Question[] };

const now = () => Math.floor(Date.now() / 1000);

export function getForm(id: number): FormRow | undefined {
  return toForm(db.prepare(`SELECT * FROM forms WHERE id = ?`).get(id) as RawForm | undefined);
}

export function getFormByName(guildId: string, name: string): FormRow | undefined {
  return toForm(
    db.prepare(`SELECT * FROM forms WHERE guild_id = ? AND name = ? COLLATE NOCASE`).get(guildId, name) as
      | RawForm
      | undefined,
  );
}

export function listForms(guildId: string): FormRow[] {
  const rows = db.prepare(`SELECT * FROM forms WHERE guild_id = ? ORDER BY name COLLATE NOCASE`).all(guildId);
  return (rows as RawForm[]).map((r) => toForm(r)!);
}

export function createForm(f: {
  guildId: string;
  name: string;
  description: string | null;
  questions: Question[];
  resultsChannelId: string;
  acceptRoleId: string | null;
}): number {
  const res = db
    .prepare(
      `INSERT INTO forms (guild_id, name, description, questions, results_channel_id, accept_role_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(f.guildId, f.name, f.description, JSON.stringify(f.questions), f.resultsChannelId, f.acceptRoleId, now());
  return Number(res.lastInsertRowid);
}

export function updateForm(
  id: number,
  f: { description: string | null; questions: Question[]; resultsChannelId: string; acceptRoleId: string | null },
): void {
  db.prepare(
    `UPDATE forms SET description = ?, questions = ?, results_channel_id = ?, accept_role_id = ? WHERE id = ?`,
  ).run(f.description, JSON.stringify(f.questions), f.resultsChannelId, f.acceptRoleId, id);
}

export function deleteForm(id: number): void {
  db.prepare(`DELETE FROM forms WHERE id = ?`).run(id);
}

export function hasPending(formId: number, userId: string): boolean {
  return !!db
    .prepare(`SELECT 1 FROM responses WHERE form_id = ? AND user_id = ? AND status = 'pending'`)
    .get(formId, userId);
}

export function createResponse(form: FormRow, userId: string): number {
  const res = db
    .prepare(`INSERT INTO responses (form_id, guild_id, user_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)`)
    .run(form.id, form.guild_id, userId, now());
  return Number(res.lastInsertRowid);
}

export function setResponseMessage(id: number, channelId: string, messageId: string): void {
  db.prepare(`UPDATE responses SET channel_id = ?, message_id = ? WHERE id = ?`).run(channelId, messageId, id);
}

export function deleteResponse(id: number): void {
  db.prepare(`DELETE FROM responses WHERE id = ?`).run(id);
}

export function getResponse(id: number): ResponseRow | undefined {
  return db.prepare(`SELECT * FROM responses WHERE id = ?`).get(id) as ResponseRow | undefined;
}

/** Moves a pending response to accepted/denied. Returns false if someone already decided it. */
export function decideResponse(id: number, status: "accepted" | "denied", decidedBy: string): boolean {
  const res = db
    .prepare(
      `UPDATE responses SET status = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status = 'pending'`,
    )
    .run(status, now(), decidedBy, id);
  return res.changes === 1;
}

export function storedGuildIds(): string[] {
  const rows = db.prepare(`SELECT guild_id FROM forms UNION SELECT guild_id FROM responses`).all() as {
    guild_id: string;
  }[];
  return rows.map((r) => r.guild_id);
}

export function deleteGuildData(guildId: string): void {
  db.transaction(() => {
    db.prepare(`DELETE FROM responses WHERE guild_id = ?`).run(guildId);
    db.prepare(`DELETE FROM forms WHERE guild_id = ?`).run(guildId);
  })();
}
