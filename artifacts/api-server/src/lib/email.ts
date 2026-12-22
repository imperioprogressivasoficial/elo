import { eq } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db, settingsTable } from "@workspace/db";

/** E-mail de saída, configurado no painel do administrador. A senha nunca volta para a tela. */
export type EmailConfig = { host: string; port: number; user: string; pass: string; from: string };
const KEY = "email";

export async function emailConfig(): Promise<EmailConfig | null> {
  const [row] = await db.select().from(settingsTable).where(eq(settingsTable.key, KEY));
  if (!row) return null;
  try { const c = JSON.parse(row.value) as EmailConfig; return c.host && c.user && c.pass ? c : null; } catch { return null; }
}
export async function saveEmailConfig(c: EmailConfig | null) {
  if (!c) { await db.delete(settingsTable).where(eq(settingsTable.key, KEY)); return; }
  const value = JSON.stringify(c);
  await db.insert(settingsTable).values({ key: KEY, value }).onConflictDoUpdate({ target: settingsTable.key, set: { value } });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export async function sendEmail(to: string, subject: string, text: string, button?: { label: string; url: string }, config?: EmailConfig) {
  const c = config ?? (await emailConfig());
  if (!c) return false;
  const transport = nodemailer.createTransport({ host: c.host, port: c.port, secure: c.port === 465, auth: { user: c.user, pass: c.pass }, connectionTimeout: 12_000, greetingTimeout: 12_000, socketTimeout: 15_000 });
  await transport.sendMail({
    from: `"ELO" <${c.from || c.user}>`, to, subject,
    text: button ? `${text}\n\n${button.label}: ${button.url}` : text,
    html: `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:28px 20px;color:#0b1f1e"><p style="font-size:26px;font-weight:700;color:#12b5a2;margin:0 0 20px">ELO</p><p style="font-size:16px;line-height:1.55;margin:0 0 22px">${esc(text).replace(/\n/g, "<br>")}</p>${button ? `<a href="${esc(button.url)}" style="display:inline-block;background:#0b1f1e;color:#fff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:12px">${esc(button.label)}</a>` : ""}</div>`,
  });
  return true;
}
