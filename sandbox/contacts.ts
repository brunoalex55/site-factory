import type { Db } from "./db.ts";
import { randomId } from "./crypto.ts";
import { validEmail } from "./utils.ts";

export interface ContactRow {
  id: string;
  name: string;
  email: string;
  whatsapp: string;
  service: string;
  message: string;
  status: string;
  created_at: number;
}

export interface ContactInput {
  nome?: unknown;
  name?: unknown;
  email?: unknown;
  whatsapp?: unknown;
  servico?: unknown;
  service?: unknown;
  mensagem?: unknown;
  message?: unknown;
}

function fieldError(field: string, message: string): Error & { field?: string; status?: number } {
  const err = new Error(message) as Error & { field?: string; status?: number };
  err.field = field;
  err.status = 400;
  return err;
}

export async function createContactRequest(db: Db, input: ContactInput): Promise<ContactRow> {
  const nome = String(input.nome ?? input.name ?? "").trim();
  const email = validEmail(input.email);
  const whatsapp = String(input.whatsapp ?? "").trim();
  const servico = String(input.servico ?? input.service ?? "").trim().slice(0, 80);
  const mensagem = String(input.mensagem ?? input.message ?? "").trim();
  if (nome.length < 2) throw fieldError("nome", "Informe seu nome.");
  if (nome.length > 120) throw fieldError("nome", "O nome é longo demais.");
  if (!email) throw fieldError("email", "Informe um e-mail válido.");
  if (whatsapp) {
    if (whatsapp.length > 40) throw fieldError("whatsapp", "Informe um número de WhatsApp válido.");
    const digits = whatsapp.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 13) throw fieldError("whatsapp", "Informe um número válido, com DDD.");
  }
  if (mensagem.length < 10) throw fieldError("mensagem", "Escreva uma mensagem com pelo menos 10 caracteres.");
  if (mensagem.length > 10000) throw fieldError("mensagem", "A mensagem ficou longa demais. Encurte o texto e tente de novo.");
  const id = randomId("cnt_");
  const now = Date.now();
  await db.query(
    "INSERT INTO contact_requests (id, name, email, whatsapp, service, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 'new', ?)",
    id, nome, email, whatsapp.replace(/\D/g, "").slice(0, 20), servico, mensagem, now,
  );
  return (await getContactRequest(db, id))!;
}

export async function getContactRequest(db: Db, id: string): Promise<ContactRow | null> {
  const [row] = await db.query<ContactRow>("SELECT * FROM contact_requests WHERE id = ?", id);
  return row ?? null;
}

export async function listContactRequests(db: Db): Promise<ContactRow[]> {
  return db.query<ContactRow>("SELECT * FROM contact_requests ORDER BY created_at DESC LIMIT 300");
}

export async function updateContactStatus(db: Db, id: string, status: unknown): Promise<ContactRow> {
  const value = String(status ?? "").trim();
  if (value !== "new" && value !== "read" && value !== "archived") {
    throw new Error("Status inválido. Use new, read ou archived.");
  }
  const current = await getContactRequest(db, id);
  if (!current) throw new Error("Contato não encontrado.");
  await db.query("UPDATE contact_requests SET status = ? WHERE id = ?", value, id);
  return (await getContactRequest(db, id))!;
}

export async function deleteContactRequest(db: Db, id: string): Promise<void> {
  const current = await getContactRequest(db, id);
  if (!current) throw new Error("Contato não encontrado.");
  await db.query("DELETE FROM contact_requests WHERE id = ?", id);
}

export function publicContact(row: ContactRow) {
  return {
    id: row.id,
    nome: row.name,
    name: row.name,
    email: row.email,
    whatsapp: row.whatsapp,
    servico: row.service,
    service: row.service,
    mensagem: row.message,
    message: row.message,
    status: row.status,
    createdAt: row.created_at,
  };
}
