import { veiculoMudou } from "../lib/conta";
import { CORES, veiculoDe } from "../lib/veiculo";
import { buscaHoje } from "../lib/busca";
import { abreVivo } from "../lib/vivo";
import { randomBytes, randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { and, desc, eq, gt, inArray, isNull, like, lt, ne, or } from "drizzle-orm";
import { absencesTable, childDocumentsTable, childrenTable, db, orgSessionsTable, orgsTable, partnersTable, routinesTable, usersTable, vanArrivalsTable, vanHelpersTable, vanLogTable, vansTable } from "@workspace/db";
import { hashPassword, verifyPassword } from "../lib/auth";
import { absencesOn } from "../lib/faltas";
import { previsoes } from "../lib/previsao";
import { comTrajeto } from "../lib/trajetos";
import { createOrgSession, dayBoard, destroyOrgSession, orgScope, orgSessionIdOf, sessionOrg, type Org } from "../lib/painel";
import { allowed, cheio, ipOf } from "./achados";
import { cortaAvisos } from "../lib/acessos";
import { addNotification, BAND_READ, brTime, DEMO_DOMAIN, DEMO_ON, geocode, newBandCode, newDriverKey, newVanCode, parseBandCode, sendDocument, umaPorVez, vanByCode } from "./elo";
import { garagemDe, guardaGaragem, pontoNoMapa } from "./rota";
import { ENTRADA, portaHoje, registraPorta, SAIDA } from "../lib/porta";
import { DEMO_ROUTE } from "./demo-route";
import { clean } from "./loja";
import { KINDS } from "./ocorrencias";
import { createPartner, parceiroDaEmpresa, links, schoolPartner, siteOrigin, statement } from "./parceiros";
import { objectStorage, sendPhoto } from "./storage";

/**
 * Painel da escola e da empresa de transporte (computador e celular). A escola vê as crianças que os pais conectaram
 * com o código dela; a empresa vê os veículos dela e as crianças que andam neles.
 */
const router: IRouter = Router();
const publicOrg = (o: Org) => ({ id: o.id, kind: o.kind, code: o.code, name: o.name, contactName: o.contactName, email: o.email, phone: o.phone, city: o.city, pixKey: o.pixKey, isDemo: o.isDemo, place: o.lat != null && o.lng != null ? { lat: o.lat, lng: o.lng, label: o.addressLabel || o.name } : null });
const digits = (raw: unknown) => String(raw ?? "").replace(/\D/g, "").slice(0, 13);
const kidLabel = (k: { name: string; preferredName: string | null }) => k.preferredName || k.name;

/* ---------- Conta ---------- */

router.post("/painel/cadastro", async (req, res): Promise<void> => {
  if (!allowed(`painel-cad:${ipOf(req)}`, 5, 60 * 60_000)) { res.status(429).json({ error: "Muitos cadastros seguidos. Tente de novo em uma hora." }); return; }
  const b = req.body ?? {};
  const kind = b.kind === "escola" ? "escola" : b.kind === "empresa" ? "empresa" : null;
  const name = clean(b.name, 80), contactName = clean(b.contactName, 80), email = clean(b.email, 120).toLowerCase(), phone = digits(b.phone), password = String(b.password ?? "");
  if (!kind) { res.status(400).json({ error: "Escolha escola ou empresa de transporte." }); return; }
  if (name.length < 3) { res.status(400).json({ error: kind === "escola" ? "Informe o nome da escola." : "Informe o nome da empresa." }); return; }
  if (contactName.split(" ").filter(Boolean).length < 2) { res.status(400).json({ error: "Informe nome e sobrenome do responsável." }); return; }
  if (!/^\S+@\S+\.\S+$/.test(email) || email.endsWith(DEMO_DOMAIN)) { res.status(400).json({ error: "Confira o e-mail." }); return; }
  if (phone.length < 10) { res.status(400).json({ error: "Informe o celular com DDD." }); return; }
  if (password.length < 8) { res.status(400).json({ error: "A senha precisa de pelo menos 8 caracteres." }); return; }
  if (b.termsAccepted !== true) { res.status(400).json({ error: "Aceite os termos para continuar." }); return; }
  const [taken] = await db.select({ id: orgsTable.id }).from(orgsTable).where(eq(orgsTable.email, email));
  if (taken) { res.status(409).json({ error: "Este e-mail já tem conta. Entre com a senha." }); return; }
  const referrer = kind === "empresa" && clean(b.escola, 20) ? await schoolPartner(b.escola) : null;
  if (kind === "empresa" && clean(b.escola, 20) && !referrer) { res.status(400).json({ error: "Código da escola não encontrado. Deixe em branco se nenhuma escola indicou." }); return; }
  const pixKey = clean(b.pixKey, 120) || null;
  // A escola usa um código só: conecta as crianças e indica motoristas e famílias.
  const partner = kind === "escola" ? await createPartner({ kind: "escola", name: contactName, company: name, phone, pixKey }) : null;
  const [org] = await db.insert(orgsTable).values({ kind, code: partner?.code ?? newVanCode(), name, contactName, email, phone, city: clean(b.city, 80), passwordHash: hashPassword(password), pixKey, partnerId: partner?.id ?? null, referredById: referrer?.id ?? null }).returning();
  await createOrgSession(org.id, res);
  res.status(201).json({ org: publicOrg(org) });
});

router.post("/painel/login", async (req, res): Promise<void> => {
  if (!allowed(`painel-login:${ipOf(req)}`, 20, 15 * 60_000)) { res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." }); return; }
  const email = clean(req.body?.email, 120).toLowerCase();
  if (cheio(`painel-conta:${email}`, 10, 15 * 60_000)) { res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos ou crie uma senha nova." }); return; }
  const [org] = await db.select().from(orgsTable).where(eq(orgsTable.email, email));
  if (!org || !verifyPassword(String(req.body?.password ?? ""), org.passwordHash)) { allowed(`painel-conta:${email}`, 10, 15 * 60_000); res.status(401).json({ error: "E-mail ou senha incorretos." }); return; }
  if (!org.active) { res.status(403).json({ error: "Conta pausada. Fale com o ELO." }); return; }
  await createOrgSession(org.id, res);
  res.json({ org: publicOrg(org) });
});

router.post("/painel/sair", async (req, res): Promise<void> => { await destroyOrgSession(req, res); res.json({ ok: true }); });

router.get("/painel/eu", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  res.json({ org: publicOrg(org) });
});

router.patch("/painel/conta", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  if (org.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  const b = req.body ?? {};
  const set: Partial<typeof orgsTable.$inferInsert> = {};
  if (b.contactName !== undefined) set.contactName = clean(b.contactName, 80) || org.contactName;
  if (b.phone !== undefined) { const phone = digits(b.phone); if (phone.length < 10) { res.status(400).json({ error: "Informe o celular com DDD." }); return; } set.phone = phone; }
  if (b.city !== undefined) set.city = clean(b.city, 80);
  if (b.place !== undefined) {
    const p = b.place;
    if (p !== null && (typeof p?.lat !== "number" || typeof p?.lng !== "number" || Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180)) { res.status(400).json({ error: "Escolha o endereço na lista." }); return; }
    set.lat = p ? p.lat : null; set.lng = p ? p.lng : null; set.addressLabel = p ? clean(p.label, 160) || null : null;
  }
  if (b.newPassword) {
    if (!verifyPassword(String(b.password ?? ""), org.passwordHash)) { res.status(400).json({ error: "A senha atual não confere." }); return; }
    if (String(b.newPassword).length < 8) { res.status(400).json({ error: "A senha nova precisa de pelo menos 8 caracteres." }); return; }
    set.passwordHash = hashPassword(String(b.newPassword));
  }
  const [updated] = Object.keys(set).length ? await db.update(orgsTable).set(set).where(eq(orgsTable.id, org.id)).returning() : [org];
  if (set.lat != null && updated.kind === "escola") await db.update(childrenTable).set({ schoolLat: set.lat, schoolLng: set.lng, schoolLabel: updated.name }).where(and(eq(childrenTable.schoolId, org.id), isNull(childrenTable.schoolLat)));
  if (set.passwordHash) await db.delete(orgSessionsTable).where(and(eq(orgSessionsTable.orgId, org.id), ne(orgSessionsTable.id, orgSessionIdOf(req))));
  res.json({ org: publicOrg(updated) });
});

router.get("/painel/endereco", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  if (!allowed(`painel-geo:${org.id}`, 60, 60 * 60_000)) { res.status(429).json({ error: "Muitas buscas seguidas. Aguarde alguns minutos." }); return; }
  if (req.query.lat !== undefined) { await pontoNoMapa(req, res); return; }
  await geocode(req, res);
});

/* ---------- Ao vivo ---------- */

/** Escola e empresa: as vans andando no mapa em tempo real. */
router.get("/painel/vivo", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  await abreVivo(req, res, async () => (await orgScope(org)).vans.map((v) => v.id), undefined, org.kind === "empresa");
});

router.get("/painel/resumo", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const { kids, vans } = await orgScope(org);
  const board = await dayBoard(kids, vans, org.kind === "escola" ? org.id : undefined);
  const ids = kids.map((k) => k.id);
  const school = org.kind === "escola";
  const [porta, chega] = await Promise.all([school ? portaHoje(ids, board.date) : new Map<number, never>(), school ? chegadas(kids, vans.filter((v) => board.vans.find((b) => b.id === v.id)?.live)) : new Map<number, string>()]);
  // Pneu furado ou atraso nas últimas duas horas: aparece ao lado do veículo.
  const avisos = vans.length ? await db.select().from(vanLogTable).where(and(inArray(vanLogTable.vanId, vans.map((v) => v.id)), isNull(vanLogTable.childId), inArray(vanLogTable.kind, ["atraso", "veiculo"]), gt(vanLogTable.createdAt, new Date(Date.now() - 2 * 3_600_000)))).orderBy(vanLogTable.id) : [];
  const aviso = new Map(avisos.map((l) => [l.vanId, { titulo: KINDS[l.kind as keyof typeof KINDS].label, nota: l.note, time: brTime(l.createdAt).time }]));
  const docs = ids.length ? await db.select({ id: childDocumentsTable.id, childId: childDocumentsTable.childId, name: childDocumentsTable.name })
    .from(childDocumentsTable).where(and(inArray(childDocumentsTable.childId, ids), eq(school ? childDocumentsTable.forSchool : childDocumentsTable.forTransport, true))).orderBy(desc(childDocumentsTable.createdAt)) : [];
  const schoolIds = [...new Set(kids.map((k) => k.schoolId).filter((id): id is number => id !== null))];
  const schools = !school && schoolIds.length ? new Map((await db.select({ id: orgsTable.id, name: orgsTable.name }).from(orgsTable).where(inArray(orgsTable.id, schoolIds))).map((s) => [s.id, s.name])) : new Map<number, string>();
  res.json({
    org: publicOrg(org), date: board.date, time: board.time, vans: board.vans.map((v) => ({ ...v, chegaAs: chega.get(v.id) ?? null, aviso: aviso.get(v.id) ?? null })),
    children: kids.map((k) => {
      const open = school ? k.fichaSchool : k.fichaTransport;
      const last = board.last.get(k.id), absent = board.absent.get(k.id);
      return {
        id: k.id, name: k.name, shortName: kidLabel(k), photoUrl: k.photoUrl ? (k.photoUrl.startsWith("/objects/") ? `/api/painel/criancas/${k.id}/foto` : k.photoUrl) : null,
        vanId: k.vanId, school: schools.get(k.schoolId ?? 0) ?? (school ? null : k.schoolLabel), status: noPortao(board.status.get(k.id), porta.get(k.id), last?.time), last: last ? { type: last.type, time: last.time } : null,
        absent: absent ? { period: absent.period, note: absent.note } : null,
        turma: school ? k.turma : null, porta: porta.get(k.id) ?? null, busca: buscaHoje(k.busca), ficha: open ? { allergies: k.allergies, notes: k.notes, phone: k.fichaPhone } : null,
        documents: docs.filter((d) => d.childId === k.id).map((d) => ({ id: d.id, name: d.name, url: `/api/painel/documentos/${d.id}` })),
      };
    }),
  });
});

/** A última passagem pelo portão diz onde o aluno está, a não ser que ele tenha subido ou descido do transporte depois. */
const noPortao = (status: string | undefined, porta?: { tipo: "entrada" | "saida"; time: string; com?: string | null }, van?: string) => (!porta || (van && van > porta.time) || status === "van" ? status : porta.tipo === "entrada" ? "escola" : "saiu");
/** A que horas cada veículo em rota chega nesta escola, pela rota de verdade. */
async function chegadas(kids: { id: number; vanId: number | null }[], vans: (typeof vansTable.$inferSelect)[]) {
  const r = await Promise.all(vans.map(async (v) => {
    const p = await previsoes(await comTrajeto(v), 2500), s = kids.filter((k) => k.vanId === v.id).map((k) => p.get(k.id)).filter((x) => x?.escola).map((x) => x!.segundos);
    return s.length ? [[v.id, brTime(new Date(Date.now() + Math.min(...s) * 1000)).time] as const] : [];
  }));
  return new Map(r.flat());
}

/** Aluno sem pulseira: a escola marca a entrada ou a saída na ficha, e a família recebe o mesmo aviso. */
router.post("/painel/criancas/:id/passou", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const tipo = req.body?.tipo;
  if (org.kind !== "escola" || org.isDemo) { res.status(403).json({ error: org.isDemo ? "Na demonstração os dados não mudam." : "Só a escola registra a passagem." }); return; }
  if (tipo !== "entrada" && tipo !== "saida") { res.status(400).json({ error: "Escolha entrada ou saída." }); return; }
  const [child] = await db.select().from(childrenTable).where(and(eq(childrenTable.id, Number(req.params.id) || 0), eq(childrenTable.schoolId, org.id)));
  if (!child) { res.status(404).json({ error: "Aluno não encontrado" }); return; }
  // Só aceita quem os pais autorizaram para hoje ou o motorista do aluno.
  const [van] = child.vanId ? await db.select({ nome: vansTable.driverName }).from(vansTable).where(eq(vansTable.id, child.vanId)) : [];
  const quem = clean(req.body?.com, 80), com = tipo === "saida" && [van?.nome, ...buscaHoje(child.busca).map((b) => b.nome)].includes(quem) ? quem : undefined;
  if (quem && tipo === "saida" && !com) { res.status(403).json({ error: `${quem} não está na lista de quem pode buscar.` }); return; }
  res.json(await umaPorVez(child.id, () => registraPorta(org, child, { manual: tipo, com })));
});

/** A escola separa os alunos por turma. Só ela vê e só ela escreve. */
router.put("/painel/criancas/:id/turma", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  if (org.kind !== "escola" || org.isDemo) { res.status(403).json({ error: org.isDemo ? "Na demonstração os dados não mudam." : "Só a escola muda a turma." }); return; }
  const turma = clean(req.body?.turma, 30) || null;
  const [k] = await db.update(childrenTable).set({ turma }).where(and(eq(childrenTable.id, Number(req.params.id) || 0), eq(childrenTable.schoolId, org.id))).returning({ id: childrenTable.id });
  if (!k) { res.status(404).json({ error: "Aluno não encontrado" }); return; }
  res.json({ turma });
});

/** Saída na porta da escola: a pulseira lida (QR Code ou NFC) avisa a família na hora. Só para crianças ligadas a esta escola. */
router.post("/painel/saida", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  if (org.kind !== "escola") { res.status(403).json({ error: "Só a escola registra a saída." }); return; }
  if (org.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  const code = parseBandCode(req.body?.code);
  const [child] = code ? await db.select().from(childrenTable).where(and(eq(childrenTable.bandCode, code), eq(childrenTable.schoolId, org.id))) : [];
  if (!child) { res.status(404).json({ error: code ? "Esta pulseira não é de um aluno ligado à escola." : "Este QR Code não é de uma pulseira ELO." }); return; }
  const photoUrl = child.photoUrl ? (child.photoUrl.startsWith("/objects/") ? `/api/painel/criancas/${child.id}/foto` : child.photoUrl) : null;
  res.json({ ...await umaPorVez(child.id, () => registraPorta(org, child)), photoUrl });
});

router.get("/painel/criancas/:id/foto", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const kid = (await orgScope(org)).kids.find((k) => k.id === Number(req.params.id));
  await sendPhoto(res, kid?.photoUrl ?? null, "private, max-age=300");
});

router.get("/painel/documentos/:id", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const id = Number(req.params.id);
  const [doc] = Number.isInteger(id) ? await db.select().from(childDocumentsTable).where(eq(childDocumentsTable.id, id)) : [];
  const open = doc && (org.kind === "escola" ? doc.forSchool : doc.forTransport) && (await orgScope(org)).kids.some((k) => k.id === doc.childId);
  if (!open) { res.status(404).json({ error: "Documento não encontrado" }); return; }
  await sendDocument(req, res, doc);
});

/** Histórico de um dia: embarques, desembarques, faltas e ocorrências. Nada é apagado. */
router.get("/painel/historico", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.dia ?? "")) ? String(req.query.dia) : brTime().date;
  const { kids, vans } = await orgScope(org);
  const name = new Map(kids.map((k) => [k.id, k.name])), vanOf = new Map(vans.map((v) => [v.id, v]));
  const ids = kids.map((k) => k.id);
  const reads = ids.length ? await db.select().from(routinesTable).where(and(inArray(routinesTable.childId, ids), eq(routinesTable.date, date), org.kind === "escola" ? or(eq(routinesTable.category, "transport"), inArray(routinesTable.title, [SAIDA, ENTRADA])) : eq(routinesTable.category, "transport"))) : [];
  const absent = await absencesOn(ids, date);
  const logs = vans.length ? await db.select().from(vanLogTable).where(inArray(vanLogTable.vanId, vans.map((v) => v.id))).orderBy(desc(vanLogTable.createdAt)).limit(1000) : [];
  const school = org.kind === "escola";
  const arrivals = vans.length ? await db.select().from(vanArrivalsTable).where(and(inArray(vanArrivalsTable.vanId, vans.map((v) => v.id)), eq(vanArrivalsTable.date, date), ...(school ? [eq(vanArrivalsTable.schoolId, org.id)] : []))) : [];
  const items = [
    ...reads.map((r) => ({ id: `r${r.id}`, time: r.time, kind: r.title === SAIDA || r.title === ENTRADA ? "portao" : r.title.startsWith("Embarcou") ? "embarque" : r.title.startsWith("Desembarcou") ? "desembarque" : "outro", title: r.title, note: [r.description, r.byName ? `por ${r.byName}` : ""].filter(Boolean).join(" · "), child: name.get(r.childId) ?? null, van: null as string | null })),
    ...arrivals.map((a) => ({ id: `c${a.id}`, time: brTime(a.arrivedAt).time, kind: "chegada", title: school ? "Transporte chegou" : `Chegou em ${a.label}`, note: a.onboard ? `${a.onboard} a bordo · marcado pelo GPS` : "Marcado pelo GPS", child: null as string | null, van: vanOf.get(a.vanId)?.driverName ?? null })),
    ...[...absent.values()].flatMap((a) => [a, ...a.antes.map((x, i) => ({ id: `${a.id}-${i}`, childId: a.childId, period: x.period, note: x.note, createdAt: new Date(x.at) }))]).map((a) => ({ id: `f${a.id}`, time: brTime(a.createdAt).date === date ? brTime(a.createdAt).time : "00:00", kind: "falta", title: a.period === "dia" ? "Não vai hoje" : a.period === "ida" ? "Não vai na ida" : "Não vai na volta", note: a.note ?? "", child: name.get(a.childId) ?? null, van: null as string | null })),
    // A escola só vê ocorrência de aluno dela ou do veículo inteiro.
    ...logs.filter((l) => brTime(l.createdAt).date === date && (l.childId === null || name.has(l.childId))).map((l) => ({ id: `o${l.id}`, time: brTime(l.createdAt).time, kind: "ocorrencia", title: KINDS[l.kind as keyof typeof KINDS]?.label ?? "Ocorrência", note: l.note, child: l.childId ? name.get(l.childId) ?? null : null, van: vanOf.get(l.vanId)?.plate || l.driverName })),
  ].sort((a, b) => b.time.localeCompare(a.time));
  res.json({ date, items });
});

/* ---------- Frota (empresa) ---------- */

async function ownVan(org: Org, raw: unknown) {
  const id = Number(raw);
  const [van] = org.kind === "empresa" && Number.isInteger(id) ? await db.select().from(vansTable).where(and(eq(vansTable.id, id), eq(vansTable.orgId, org.id))) : [];
  return van;
}
function readVan(b: Record<string, unknown>) {
  const driverName = clean(b.driverName, 80), driverPhone = digits(b.driverPhone);
  if (driverName.length < 3) return { error: "Informe o nome do motorista." };
  if (driverPhone && driverPhone.length < 10) return { error: "Informe o celular do motorista com DDD." };
  return { values: { driverName, driverPhone: driverPhone || null, plate: clean(b.plate, 10).toUpperCase() || null, model: clean(b.model, 60) || null, ...(CORES.includes(String(b.cor)) && { cor: String(b.cor) }), ...(veiculoDe(b.tipo) && { tipo: veiculoDe(b.tipo) }) } };
}

router.post("/painel/vans", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  if (org.kind !== "empresa") { res.status(403).json({ error: "Só a empresa de transporte cadastra veículos." }); return; }
  if (org.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  // Veículo que já existe no app: entra na frota com o link do motorista (que tem a chave).
  const link = String(req.body?.link ?? "").match(/motorista\/([A-Z0-9]{6})\?k=([A-Za-z0-9_%-]+)/i);
  if (req.body?.link) {
    const van = link ? await vanByCode(link[1]) : undefined;
    if (!van || !van.driverKey || van.driverKey !== decodeURIComponent(link![2])) { res.status(404).json({ error: "Link do motorista inválido. Copie o link completo." }); return; }
    if (van.orgId) { res.status(409).json({ error: "Este veículo já está em uma frota." }); return; }
    await db.update(vansTable).set({ orgId: org.id }).where(eq(vansTable.id, van.id));
    // Daqui em diante os ganhos deste veículo são da empresa.
    await db.update(partnersTable).set({ company: org.name, pixKey: org.pixKey }).where(eq(partnersTable.vanId, van.id));
    res.status(201).json({ id: van.id }); return;
  }
  const { error, values } = readVan(req.body ?? {});
  if (error || !values) { res.status(400).json({ error }); return; }
  const [van] = await db.insert(vansTable).values({ ...values, code: newVanCode(), driverKey: newDriverKey(), badgeCode: newBandCode(), orgId: org.id }).returning();
  res.status(201).json({ id: van.id });
});

router.patch("/painel/vans/:id", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const van = await ownVan(org, req.params.id);
  if (!van) { res.status(404).json({ error: "Veículo não encontrado" }); return; }
  if (org.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  const { error, values } = readVan(req.body ?? {});
  if (error || !values) { res.status(400).json({ error }); return; }
  await db.update(vansTable).set({ ...values, ...(values.driverName !== van.driverName ? { verifiedAt: null } : {}), ...(await veiculoMudou(van, values)) }).where(eq(vansTable.id, van.id));
  res.json({ ok: true });
});

/** Garagem de um veículo da empresa. */
router.get("/painel/vans/:id/garagem", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const van = org.kind === "empresa" ? await ownVan(org, req.params.id) : undefined; if (!van) { res.status(404).json({ error: "Veículo não encontrado" }); return; }
  res.json({ garagem: garagemDe(van) });
});
router.put("/painel/vans/:id/garagem", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const van = org.kind === "empresa" ? await ownVan(org, req.params.id) : undefined; if (!van) { res.status(404).json({ error: "Veículo não encontrado" }); return; }
  if (org.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  const v = await guardaGaragem(van, req.body?.lugar); if (!v) { res.status(400).json({ error: "Escolha o endereço na lista." }); return; }
  res.json({ garagem: garagemDe(v) });
});

/** Link e QR Code para o motorista entrar no celular dele. `nova: true` troca a chave (celular perdido ou motorista que saiu). */
router.post("/painel/vans/:id/acesso", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const van = await ownVan(org, req.params.id);
  if (!van) { res.status(404).json({ error: "Veículo não encontrado" }); return; }
  let key = van.driverKey;
  if (!key || (req.body?.nova === true && !org.isDemo)) { 
    // Motorista que saiu: além da chave, caem o e-mail e a senha dele e os auxiliares. Quem ficar com a van cria o próprio acesso.
    const troca = !!key; key = newDriverKey();
    await db.update(vansTable).set({ driverKey: key, ...(troca && { loginEmail: null, passwordHash: null }) }).where(eq(vansTable.id, van.id));
    if (troca) await cortaAvisos({ vanId: van.id });
    if (troca) await db.update(vanHelpersTable).set({ active: false }).where(eq(vanHelpersTable.vanId, van.id));
  }
  let badge = van.badgeCode;
  if (!badge) { badge = newBandCode(); await db.update(vansTable).set({ badgeCode: badge }).where(eq(vansTable.id, van.id)); }
  res.json({ code: van.code, badgeUrl: `${siteOrigin(req)}/cracha/${badge}`, url: `${siteOrigin(req)}/motorista/${van.code}?k=${encodeURIComponent(key)}` });
});

/* ---------- Ganhos ---------- */

router.get("/painel/ganhos", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  if (org.kind === "escola") {
    const [p] = org.partnerId ? await db.select().from(partnersTable).where(eq(partnersTable.id, org.partnerId)) : [];
    res.json({ kind: "escola", statement: p ? await statement(p) : null, links: p ? { ...links(req, p), driverUrl: `${siteOrigin(req)}/vendas/empresas?escola=${p.code}` } : null }); return;
  }
  const vans = await db.select().from(vansTable).where(eq(vansTable.orgId, org.id)).orderBy(vansTable.id);
  const partners = vans.length ? await db.select().from(partnersTable).where(inArray(partnersTable.vanId, vans.map((v) => v.id))) : [];
  const out = [];
  for (const van of vans) {
    const p = partners.find((x) => x.vanId === van.id);
    out.push({ vanId: van.id, driverName: van.driverName, plate: van.plate, statement: p ? await statement(p) : null, links: p ? links(req, p) : null });
  }
  res.json({ kind: "empresa", vans: out });
});

router.post("/painel/vans/:id/ganhos", async (req, res): Promise<void> => {
  const org = await sessionOrg(req, res); if (!org) return;
  const van = await ownVan(org, req.params.id);
  if (!van) { res.status(404).json({ error: "Veículo não encontrado" }); return; }
  if (org.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  const p = await parceiroDaEmpresa(van);
  if (p && "error" in p) { res.status(400).json({ error: "Cadastre a chave Pix da empresa em Conta." }); return; }
  res.status(201).json({ ok: true });
});

/* ---------- Demonstração ---------- */

const DEMO_KIDS = ["Lucas Andrade", "Helena Souza", "Sofia Ribeiro", "Miguel Santana", "Alice Moreira", "Davi Nascimento", "Laura Bastos", "Theo Carvalho", "Manuela Dias", "Arthur Lima", "Beatriz Rocha", "Gael Oliveira"];
const DEMO_PHOTO: Record<string, string> = { Lucas: "/demo/lucas.jpg", Helena: "/demo/helena.jpg", Sofia: "/demo/sofia.jpg" };

/** Painel de exemplo, com frota andando no mapa. Some sozinho em 6 horas. */
router.post("/painel/demo", async (req, res): Promise<void> => {
  if (!DEMO_ON) { res.status(404).json({ error: "Não encontrado" }); return; }
  if (!allowed(`painel-demo:${ipOf(req)}`, 30, 60 * 60_000)) { res.status(429).json({ error: "Muitas demonstrações seguidas. Tente de novo em alguns minutos." }); return; }
  const kind = req.body?.kind === "escola" ? "escola" : "empresa";
  const stale = new Date(Date.now() - 6 * 3600_000);
  await db.delete(orgsTable).where(and(eq(orgsTable.isDemo, true), lt(orgsTable.createdAt, stale)));
  await db.delete(usersTable).where(and(like(usersTable.email, `%${DEMO_DOMAIN}`), lt(usersTable.createdAt, stale)));
  const tag = randomBytes(6).toString("hex");
  const passwordHash = hashPassword(randomBytes(18).toString("hex"));
  const [family] = await db.insert(usersTable).values({ name: "Famílias", email: `painel-${tag}${DEMO_DOMAIN}`, phone: "71999990000", passwordHash }).returning();
  const base = { contactName: "Conta de demonstração", phone: "71999990000", city: "Salvador", passwordHash, isDemo: true };
  const [school, company] = await db.insert(orgsTable).values([
    { ...base, kind: "escola", code: newVanCode(), name: "Colégio Modelo", email: `escola-${tag}${DEMO_DOMAIN}`, lat: DEMO_ROUTE[0][0], lng: DEMO_ROUTE[0][1], addressLabel: "Graça, Salvador" },
    { ...base, kind: "empresa", code: newVanCode(), name: "Transporte Modelo", email: `empresa-${tag}${DEMO_DOMAIN}` },
  ]).returning();
  const vans = await db.insert(vansTable).values([["Seu João", "RKT4B21", "Sprinter"], ["Dona Márcia", "QWE7C35", "Master"], ["Paulo Reis", "PLM2D88", "Ducato"]].map(([driverName, plate, model], i) => ({ code: newVanCode(), driverKey: newDriverKey(), badgeCode: newBandCode(), driverName, plate, model, driverPhone: "71999990000", driverPhotoUrl: i ? null : "/demo/motorista.jpg", isDemo: true, orgId: company.id, createdBy: family.id }))).returning();
  const a = DEMO_ROUTE[0];
  // Casas espalhadas pelo caminho, para a rota do motorista ter paradas de verdade.
  const spots = DEMO_KIDS.map((_, i) => DEMO_ROUTE[Math.round((0.36 + (0.64 * ((i * 5) % 12)) / 11) * (DEMO_ROUTE.length - 1))]);
  const kids = await db.insert(childrenTable).values(DEMO_KIDS.map((name, i) => ({
    familyId: family.id, name, preferredName: name.split(" ")[0], bandCode: newBandCode(), photoUrl: DEMO_PHOTO[name.split(" ")[0]] ?? null, vanId: vans[i % 3].id, schoolId: school.id,
    homeLat: spots[i][0], homeLng: spots[i][1], homeLabel: `Casa de ${name.split(" ")[0]}`, schoolLat: a[0], schoolLng: a[1], schoolLabel: "Colégio Modelo", fichaTransport: true, fichaSchool: true, fichaPhone: "71999990000",
    allergies: i === 1 ? "Amendoim" : i === 6 ? "Leite" : null, notes: i === 1 ? "Usa bombinha para asma. Fica no bolso da frente da mochila." : null,
  }))).returning();
  const { date, time } = brTime();
  const now = Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const morning = now < 12 * 60;
  const at = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
  const rows: { childId: number; title: string; description: string; min: number }[] = [];
  kids.forEach((k, i) => {
    if (i === 2) return;
    if (!morning) { rows.push({ childId: k.id, title: "Embarcou no transporte", description: BAND_READ, min: 380 + i * 2 }, { childId: k.id, title: "Desembarcou do transporte", description: BAND_READ, min: 425 + (i % 3) }); }
    if (i % 6 !== 5 && i !== 6 && i !== 9) rows.push({ childId: k.id, title: "Embarcou no transporte", description: BAND_READ, min: Math.max(morning ? 0 : 720, now - 14 + (i % 7)) });
  });
  await db.insert(routinesTable).values(rows.sort((x, y) => x.min - y.min).map((r, i) => ({ childId: r.childId, title: r.title, description: r.description, date, time: at(r.min), category: "transport", status: "confirmed", place: "Transporte", createdAt: new Date(Date.now() - (rows.length - i) * 1000) })));
  await db.insert(absencesTable).values({ childId: kids[2].id, date, period: "dia", note: "Consulta médica", byName: "Responsável", seenAt: new Date() });
  await db.insert(vanLogTable).values({ vanId: vans[1].id, childId: kids[4].id, kind: "objeto", note: "Esqueceu a garrafa", driverName: "Dona Márcia" });
  try {
    const id = randomUUID(); const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
    await objectStorage.saveUpload(id, pdf, "application/pdf");
    await db.insert(childDocumentsTable).values({ childId: kids[1].id, name: "Carteirinha do plano de saúde", objectPath: `/objects/${id}`, contentType: "application/pdf", size: pdf.length, forTransport: true, forSchool: true });
  } catch (error) { req.log.warn({ err: error }, "Documento de exemplo não pôde ser criado"); }
  const org = kind === "escola" ? school : company;
  await createOrgSession(org.id, res);
  res.status(201).json({ org: publicOrg(org) });
});

export default router;
