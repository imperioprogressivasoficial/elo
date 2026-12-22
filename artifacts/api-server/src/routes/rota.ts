import { Router, type IRouter } from "express";
import { and, asc, eq } from "drizzle-orm";
import { childrenTable, db, orgsTable, vanHelpersTable, vansTable } from "@workspace/db";
import { absencesOn, isAbsent } from "../lib/faltas";
import { allowed } from "./achados";
import { brTime, demoLive, driverPhotoUrl, lastBandEvents, meters, newDriverKey, osrm, vanByCode, withSchool, type Point } from "./elo";
import { clean } from "./loja";
import { issueUpload, sendPhoto, takeUpload } from "./ocorrencias";
import { siteOrigin } from "./parceiros";
import { gateStatus } from "./portaria";

/** App do transporte: rota com as paradas em ordem, auxiliares e crachá. O acesso (motorista ou auxiliar) é conferido em elo.ts. */
const router: IRouter = Router();

/* ---------- Rota do motorista ---------- */

type Stop = { key: string; kind: "home" | "school"; lat: number; lng: number; label: string; kids: { id: number; name: string; action: "board" | "alight"; unit: string | null }[]; spot: string | null; gateId: number | null; gate: { name: string; status: string; byName: string | null; time: string | null } | null };
type OsrmStep = { distance: number; name: string; ref?: string; maneuver: { type: string; modifier?: string; exit?: number; location: [number, number] } };
type OsrmRoute = { code?: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { distance: number; duration: number; steps: OsrmStep[] }[] }[] };

const SIDE: Record<string, string> = { left: "à esquerda", right: "à direita", "slight left": "levemente à esquerda", "slight right": "levemente à direita", "sharp left": "totalmente à esquerda", "sharp right": "totalmente à direita" };
/** Frase da manobra em português. Devolve null para passos que não pedem nada do motorista. */
function phrase(s: OsrmStep): string | null {
  const { type, modifier = "straight", exit } = s.maneuver;
  const street = s.name || s.ref || "";
  const on = street ? ` na ${street}` : "";
  const side = SIDE[modifier];
  if (type === "depart") return street ? `Siga pela ${street}` : "Siga em frente";
  if (type === "arrive") return null;
  if (type === "roundabout" || type === "rotary") return exit ? `Na rotatória, pegue a ${exit}ª saída${street ? `, ${street}` : ""}` : "Entre na rotatória";
  if (type === "exit roundabout" || type === "exit rotary") return null;
  if (modifier === "uturn") return `Faça o retorno${on}`;
  if (type === "new name" || type === "notification") return null;
  if (type === "continue" && !side) return null;
  if (type === "merge") return `Entre${side ? ` ${side}` : ""}${on}`;
  if (type === "on ramp") return `Pegue o acesso${side ? ` ${side}` : ""}${street ? ` para ${street}` : ""}`;
  if (type === "off ramp") return `Pegue a saída${side ? ` ${side}` : ""}${street ? ` para ${street}` : ""}`;
  if (type === "fork") return `Mantenha-se ${modifier.includes("left") ? "à esquerda" : modifier.includes("right") ? "à direita" : "em frente"}${on}`;
  if (!side) return `Siga em frente${on}`;
  return `Vire ${side}${on}`;
}

/** Ordem das paradas: primeiro todas as do grupo A (buscar), depois as do grupo B (deixar), no menor tempo de rua. */
function bestOrder(cost: number[][], groupA: number[], groupB: number[], first?: number): number[] {
  const total = (seq: number[]) => seq.reduce((sum, to, i) => sum + cost[i ? seq[i - 1] : 0][to], 0);
  const greedy = (from: number, group: number[]) => {
    const left = [...group], out: number[] = []; let at = from;
    while (left.length) { let k = 0; for (let i = 1; i < left.length; i++) if (cost[at][left[i]] < cost[at][left[k]]) k = i; at = left[k]; out.push(at); left.splice(k, 1); }
    return out;
  };
  const head = first === undefined ? [] : [first];
  const a = greedy(first ?? 0, groupA.filter((n) => n !== first));
  let seq = [...head, ...a, ...greedy(a.at(-1) ?? first ?? 0, groupB.filter((n) => n !== first))];
  let best = total(seq);
  const ranges: [number, number][] = [[head.length, head.length + a.length], [head.length + a.length, seq.length]];
  // Melhora trocando trechos dentro de cada grupo, até não ganhar mais nada.
  for (let round = 0, better = true; better && round < 60; round++) {
    better = false;
    for (const [lo, hi] of ranges) for (let i = lo; i < hi; i++) for (let j = lo; j < hi; j++) {
      if (i === j) continue;
      const moved = [...seq]; const [x] = moved.splice(i, 1); moved.splice(j, 0, x);
      const flipped = i < j ? [...seq.slice(0, i), ...seq.slice(i, j + 1).reverse(), ...seq.slice(j + 1)] : moved;
      for (const next of [moved, flipped]) { const c = total(next); if (c < best - 0.5) { seq = next; best = c; better = true; } }
    }
  }
  return seq;
}

router.get("/driver/:code/rota", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  if (!allowed(`rota:${van.id}`, 240, 60 * 60_000)) { res.status(429).json({ error: "Muitas rotas seguidas. Aguarde um minuto." }); return; }
  const { date, time } = brTime();
  const ida = req.query.sentido === "ida" ? true : req.query.sentido === "volta" ? false : Number(time.slice(0, 2)) < 12;
  const num = (raw: unknown, max: number) => { const n = Number(raw); return raw !== undefined && raw !== "" && Number.isFinite(n) && Math.abs(n) <= max ? n : null; };
  const live = van.isDemo ? demoLive(van).van : van;
  const lat = van.isDemo ? live.lat : num(req.query.lat, 90) ?? van.lat, lng = van.isDemo ? live.lng : num(req.query.lng, 180) ?? van.lng;
  const kids = await withSchool(await db.select().from(childrenTable).where(eq(childrenTable.vanId, van.id)).orderBy(childrenTable.name));
  const ids = kids.map((kid) => kid.id);
  const [last, absent] = await Promise.all([lastBandEvents(ids), absencesOn(ids, date)]);
  const stops: Stop[] = [];
  const missing: { id: number; name: string; place: "casa" | "escola" }[] = [];
  const out: string[] = [];
  let done = 0;
  const put = (kid: (typeof kids)[number], kind: "home" | "school", action: "board" | "alight") => {
    const at: Point | null = kind === "home" ? (kid.homeLat != null && kid.homeLng != null ? [kid.homeLat, kid.homeLng] : null) : (kid.schoolLat != null && kid.schoolLng != null ? [kid.schoolLat, kid.schoolLng] : null);
    const name = kid.preferredName || kid.name;
    if (!at) { missing.push({ id: kid.id, name, place: kind === "home" ? "casa" : "escola" }); return; }
    const unit = kind === "home" ? [kid.homeUnit, kid.homeNote].filter(Boolean).join(" · ") || null : null;
    // Irmãos e vizinhos de porta viram uma parada só; a mesma escola também.
    const same = stops.find((s) => s.kind === kind && ((kind === "home" && kid.gateId !== null && s.gateId === kid.gateId) || meters([s.lat, s.lng], at) < (kind === "home" ? 30 : 90)));
    if (same) { if (!same.kids.some((k) => k.id === kid.id)) same.kids.push({ id: kid.id, name, action, unit }); return; }
    stops.push({ key: `${kind[0]}${kid.id}`, kind, lat: at[0], lng: at[1], label: (kind === "home" ? kid.homeLabel : kid.schoolLabel) || (kind === "home" ? `Casa de ${name}` : "Escola"), kids: [{ id: kid.id, name, action, unit }], spot: kind === "home" ? kid.homeKind : null, gateId: kind === "home" ? kid.gateId : null, gate: null });
  };
  // Quem não apareceu no ponto: o motorista pula e a rota segue. Se já embarcou, continua na rota.
  const skip = new Set(String(req.query.pular ?? "").split(",").map(Number).filter(Number.isInteger).slice(0, 60));
  for (const kid of kids) {
    const ev = last.get(kid.id);
    const onboard = ev?.type === "board";
    if (!onboard && isAbsent(absent.get(kid.id), ida ? "manha" : "tarde")) { out.push(kid.preferredName || kid.name); continue; }
    if (!onboard && skip.has(kid.id)) continue;
    // Já fez este trajeto há pouco: não entra de novo na rota.
    if (ev?.type === "alight" && Date.now() - ev.at.getTime() < 3 * 3600_000) { done++; continue; }
    if (!onboard) put(kid, ida ? "home" : "school", "board");
    put(kid, ida ? "school" : "home", "alight");
  }
  const gates = await gateStatus([...new Set(stops.map((s) => s.gateId).filter((x): x is number => x !== null))], van.id);
  for (const s of stops) if (s.gateId !== null) { s.gate = gates.get(s.gateId) ?? null; if (s.gate) s.label = s.gate.name; }
  const base = { sentido: ida ? "ida" : "volta", demo: van.isDemo, start: lat != null && lng != null ? { lat, lng } : null, missing, absent: out, done };
  if (!stops.length || lat == null || lng == null) { res.json({ ...base, stops, route: null }); return; }
  const points: Point[] = [[lat, lng], ...stops.map((s) => [s.lat, s.lng] as Point)];
  const path = (list: Point[]) => list.map(([y, x]) => `${x.toFixed(6)},${y.toFixed(6)}`).join(";");
  const straight = points.map((a) => points.map((b) => meters(a, b) / 7));
  const table = points.length > 2 && points.length <= 90 ? await osrm<{ code?: string; durations?: (number | null)[][] }>(`/table/v1/driving/${path(points)}?annotations=duration`, 6000) : null;
  const cost = table?.code === "Ok" && table.durations ? straight.map((row, i) => row.map((v, j) => table.durations![i]?.[j] ?? v * 3)) : straight;
  const first = stops.findIndex((s) => s.key === req.query.primeiro);
  const group = (kind: string) => stops.map((s, i) => (s.kind === kind ? i + 1 : 0)).filter(Boolean);
  const order = bestOrder(cost, group(ida ? "home" : "school"), group(ida ? "school" : "home"), first < 0 ? undefined : first + 1);
  const sorted = order.map((n) => stops[n - 1]);
  const trip = await osrm<OsrmRoute>(`/route/v1/driving/${path([points[0], ...order.map((n) => points[n])])}?steps=true&overview=full&geometries=geojson&continue_straight=false`, 7000);
  const route = trip?.code === "Ok" ? trip.routes?.[0] : undefined;
  let clock = 0, gone = 0;
  res.json({
    ...base,
    stops: sorted.map((s, i) => { const leg = route?.legs[i]; clock += leg?.duration ?? 0; gone += leg?.distance ?? 0; return { ...s, seconds: route ? Math.round(clock) : null, meters: route ? Math.round(gone) : null }; }),
    route: route ? {
      distance: Math.round(route.distance), duration: Math.round(route.duration),
      coords: route.geometry.coordinates.map(([x, y]) => [y, x]),
      steps: route.legs.flatMap((leg, i) => leg.steps.flatMap((s): { leg: number; text: string; type: string; modifier: string | null; street: string; at: Point }[] => {
        const at: Point = [s.maneuver.location[1], s.maneuver.location[0]];
        if (s.maneuver.type === "arrive") return [{ leg: i, text: sorted[i].kind === "school" ? "Chegada na escola" : `Parada: ${sorted[i].kids.map((k) => k.name).join(", ")}`, type: "arrive", modifier: null, street: sorted[i].label, at }];
        const text = phrase(s);
        return text ? [{ leg: i, text, type: s.maneuver.type, modifier: s.maneuver.modifier ?? null, street: s.name || s.ref || "", at }] : [];
      })),
    } : null,
  });
});

/* ---------- Auxiliares ---------- */

const MAX_HELPERS = 5;
const helperUrl = (req: Parameters<typeof siteOrigin>[0], code: string, key: string) => `${siteOrigin(req)}/motorista/${code}?k=${encodeURIComponent(key)}`;

router.get("/driver/:code/auxiliares", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  const rows = await db.select().from(vanHelpersTable).where(and(eq(vanHelpersTable.vanId, van.id), eq(vanHelpersTable.active, true))).orderBy(asc(vanHelpersTable.id));
  res.json({ max: MAX_HELPERS, items: rows.map((h) => ({ id: h.id, name: h.name, lastSeenAt: h.lastSeenAt, url: helperUrl(req, van.code, h.key) })) });
});

router.post("/driver/:code/auxiliares", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  const name = clean(req.body?.name, 60);
  if (name.length < 2) { res.status(400).json({ error: "Informe o nome do auxiliar." }); return; }
  const rows = await db.select({ id: vanHelpersTable.id }).from(vanHelpersTable).where(and(eq(vanHelpersTable.vanId, van.id), eq(vanHelpersTable.active, true)));
  if (rows.length >= MAX_HELPERS) { res.status(409).json({ error: `São até ${MAX_HELPERS} auxiliares por veículo. Remova um para criar outro.` }); return; }
  const [h] = await db.insert(vanHelpersTable).values({ vanId: van.id, name, key: `a${newDriverKey()}` }).returning();
  res.status(201).json({ id: h.id, name: h.name, lastSeenAt: null, url: helperUrl(req, van.code, h.key) });
});

/** Tirar o acesso vale na hora. O nome continua no histórico das leituras. */
router.delete("/driver/:code/auxiliares/:id", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  const [h] = await db.update(vanHelpersTable).set({ active: false }).where(and(eq(vanHelpersTable.id, Number(req.params.id) || 0), eq(vanHelpersTable.vanId, van.id))).returning();
  if (!h) { res.status(404).json({ error: "Auxiliar não encontrado" }); return; }
  res.json({ ok: true });
});

/* ---------- Crachá ---------- */

async function byBadge(raw: unknown) {
  const code = String(raw ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9]{8}$/.test(code)) return undefined;
  const [van] = await db.select().from(vansTable).where(eq(vansTable.badgeCode, code));
  return van;
}

/** Página pública do crachá: confirma quem é o motorista e qual é o veículo. Nada das crianças. */
router.get("/cracha/:badge", async (req, res): Promise<void> => {
  const van = await byBadge(req.params.badge);
  if (!van) { res.status(404).json({ error: "Crachá não encontrado" }); return; }
  const [org] = van.orgId ? await db.select().from(orgsTable).where(eq(orgsTable.id, van.orgId)) : [];
  res.json({ badge: van.badgeCode, driverName: van.driverName, photoUrl: driverPhotoUrl(van), plate: van.plate, model: van.model, company: org?.name ?? null, since: van.createdAt, active: org ? org.active : true, demo: van.isDemo, url: `${siteOrigin(req)}/cracha/${van.badgeCode}` });
});
router.get("/cracha/:badge/foto", async (req, res): Promise<void> => {
  const van = await byBadge(req.params.badge);
  await sendPhoto(res, van?.driverPhotoUrl?.startsWith("/objects/") ? van.driverPhotoUrl : null);
});

router.post("/driver/:code/foto-url", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (van.isDemo) { res.status(403).json({ error: "Na demonstração a foto não muda." }); return; }
  if (!allowed(`driverphoto:${van.id}`, 12, 60 * 60_000)) { res.status(429).json({ error: "Muitas fotos seguidas. Aguarde alguns minutos." }); return; }
  res.json(await issueUpload(req, van.id));
});
router.put("/driver/:code/dados", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (van.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  const set: Partial<typeof vansTable.$inferInsert> = {};
  if (req.body?.photo) { const path = await takeUpload(req.body.photo, van.id); if (!path) { res.status(400).json({ error: "A foto não chegou. Tire de novo." }); return; } set.driverPhotoUrl = path; }
  // Veículo de empresa: nome e placa são da empresa, no painel.
  if (!van.orgId) {
    if (req.body?.driverName !== undefined) { const v = clean(req.body.driverName, 80); if (v.length < 3) { res.status(400).json({ error: "Informe o nome do motorista." }); return; } set.driverName = v; }
    if (req.body?.plate !== undefined) set.plate = clean(req.body.plate, 10).toUpperCase() || null;
    if (req.body?.model !== undefined) set.model = clean(req.body.model, 60) || null;
  }
  if (Object.keys(set).length) await db.update(vansTable).set(set).where(eq(vansTable.id, van.id));
  res.json({ ok: true });
});

export default router;
