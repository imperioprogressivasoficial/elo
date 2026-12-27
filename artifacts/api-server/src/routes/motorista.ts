import { canalDe } from "../lib/canal";
import { veiculoDe } from "../lib/veiculo";
import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, vansTable } from "@workspace/db";
import { hashPassword, verifyPassword } from "../lib/auth";
import { cortaAvisos } from "../lib/acessos";
import { allowed, ipOf } from "../lib/limite";
import { newBandCode, newDriverKey, newVanCode, vanByCode } from "./elo";
import { clean } from "./loja";

/** Conta do motorista: entra com e-mail e senha em qualquer celular. A resposta traz a chave que libera o app da van dele. */
const router: IRouter = Router();
const EMAIL = /^\S+@\S+\.\S+$/;
const digits = (v: unknown) => clean(v, 24).replace(/\D/g, "");
const emUso = (e: unknown) => { const x = e as { code?: string; cause?: { code?: string } }; return (x.code ?? x.cause?.code) === "23505"; };
const muitas = { error: "Muitas tentativas. Aguarde alguns minutos." };

router.post("/motorista/entrar", async (req, res): Promise<void> => {
  const email = clean(req.body?.email, 160).toLowerCase();
  if (!allowed(`motorista:${ipOf(req)}`, 30, 15 * 60_000) || !allowed(`motorista-conta:${email}`, 10, 15 * 60_000)) { res.status(429).json(muitas); return; }
  const [van] = email ? await db.select().from(vansTable).where(eq(vansTable.loginEmail, email)) : [];
  if (!van?.passwordHash || !verifyPassword(String(req.body?.password ?? ""), van.passwordHash)) { res.status(401).json({ error: "E-mail ou senha não conferem." }); return; }
  let key = van.driverKey;
  if (!key) { key = newDriverKey(); await db.update(vansTable).set({ driverKey: key }).where(eq(vansTable.id, van.id)); }
  res.json({ code: van.code, key });
});

router.post("/motorista/cadastro", async (req, res): Promise<void> => {
  if (!allowed(`motorista-cadastro:${ipOf(req)}`, 6, 60 * 60_000)) { res.status(429).json(muitas); return; }
  const b = req.body ?? {}, driverName = clean(b.name, 80), email = clean(b.email, 160).toLowerCase(), phone = digits(b.phone), password = String(b.password ?? "");
  const erro = driverName.length < 3 ? "Informe seu nome." : phone.length < 10 ? "Informe o celular com DDD." : !EMAIL.test(email) ? "Confira o e-mail." : password.length < 8 || password.length > 200 ? "A senha precisa ter 8 caracteres ou mais." : b.terms !== true ? "Marque que leu os termos para continuar." : "";
  if (erro) { res.status(400).json({ error: erro }); return; }
  try {
    const [van] = await db.insert(vansTable).values({ origem: canalDe(b.origem), code: newVanCode(), driverName, driverPhone: phone, plate: clean(b.plate, 10).toUpperCase() || null, model: clean(b.model, 60) || null, tipo: veiculoDe(b.tipo) ?? "van", driverKey: newDriverKey(), badgeCode: newBandCode(), loginEmail: email, passwordHash: hashPassword(password) }).returning();
    res.status(201).json({ code: van.code, key: van.driverKey });
  } catch (e) { if (!emUso(e)) throw e; res.status(409).json({ error: "Já existe uma conta com esse e-mail. Entre com ela." }); }
});

/** Quem entrou pelo link cria o e-mail e a senha aqui. Quem já tem troca, confirmando a senha atual. */
router.put("/driver/:code/acesso", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (van.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  if (!allowed(`motorista-acesso:${van.id}`, 10, 15 * 60_000)) { res.status(429).json(muitas); return; }
  const email = clean(req.body?.email, 160).toLowerCase() || van.loginEmail || "", password = String(req.body?.password ?? "");
  if (van.passwordHash && !verifyPassword(String(req.body?.current ?? ""), van.passwordHash)) { res.status(400).json({ error: "A senha atual não confere." }); return; }
  if (!EMAIL.test(email)) { res.status(400).json({ error: "Confira o e-mail." }); return; }
  if ((password || !van.passwordHash) && (password.length < 8 || password.length > 200)) { res.status(400).json({ error: "A senha precisa ter 8 caracteres ou mais." }); return; }
  // Senha nova, chave nova: o link antigo e os outros celulares param de abrir o app.
  const driverKey = password ? newDriverKey() : van.driverKey;
  try {
    await db.update(vansTable).set({ loginEmail: email, driverKey, ...(password && { passwordHash: hashPassword(password) }) }).where(eq(vansTable.id, van.id));
    if (password) await cortaAvisos({ vanId: van.id });
    res.json({ code: van.code, key: driverKey, email });
  } catch (e) { if (!emUso(e)) throw e; res.status(409).json({ error: "Esse e-mail já está em outra conta de motorista." }); }
});

export default router;
