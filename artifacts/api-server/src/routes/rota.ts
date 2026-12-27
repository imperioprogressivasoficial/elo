import { veiculoMudou } from "../lib/conta";
import { notaPublica } from "../lib/nota";
import { veiculoDe } from "../lib/veiculo";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, asc, eq } from "drizzle-orm";
import { childrenTable, db, orgsTable, vanHelpersTable, vansTable } from "@workspace/db";
import { absencesOn, isAbsent } from "../lib/faltas";
import { allowed } from "../lib/limite";
import { enderecoDoPonto } from "../lib/enderecos";
import { naGaragem } from "../lib/garagem";
import { liberacaoRapida, oQueFalta } from "../lib/liberado";
import { aBordoAgora, brTime, contaVerificada, demoLive, destaViagem, driverPhotoUrl, geocode, guardaSentido, lastBandEvents, meters, newDriverKey, osrm, ownedChild, ownerId, sentidoDe, vanByCode, withSchool, type Point } from "./elo";
import { clean } from "./loja";
import { issueUpload, sendPhoto, takeUpload } from "./ocorrencias";
import { siteOrigin } from "./parceiros";
import { pontosDoQuadro } from "../lib/pontos";
import { ensinaMudanca, ensinaPrevisao, type Previsao } from "../lib/previsao";
import { soRua } from "../lib/rua";
import { ObjectStorageService } from "../lib/objectStorage";
import { trafego, type Trafego } from "../lib/trafego";
import { comTrajeto, horaDe, minutos, vaiAgora, type VanViva } from "../lib/trajetos";
import { gateStatus } from "./portaria";

/** App do transporte: rota com as paradas em ordem, auxiliares e crachá. O acesso (motorista ou auxiliar) é conferido em elo.ts. */
const router: IRouter = Router();

/* ---------- Rota do motorista ---------- */

type Stop = { key: string; kind: "home" | "school"; lat: number; lng: number; label: string; kids: { id: number; name: string; action: "board" | "alight"; unit: string | null }[]; hora: string | null; spot: string | null; gateId: number | null; gate: { name: string; status: string; byName: string | null; time: string | null } | null };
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

type Van = VanViva;
type Plan = Awaited<ReturnType<typeof buildPlan>>;
/** Último trajeto calculado de cada veículo: os pais acompanham a mesma ordem que o motorista está seguindo. */
type Guardado = { at: number; plan: Plan; agora: Trafego | null; /** Quem o motorista pulou neste trajeto. */ pular: Set<number> };
const plans = new Map<number, Guardado>();
const linha = (plan: Plan) => (plan.route?.geometry.coordinates ?? []).map(([x, y]) => [y, x] as Point);
const transito = (van: Van, plan: Plan) => (van.isDemo ? Promise.resolve(null) : trafego(`van${van.id}`, linha(plan)));
/** Segundos até cada ponto da rota com o trânsito de agora: o ritmo do dia no caminho todo e, em cada trecho parado, o atraso dele. */
function comTransito(route: OsrmRoute["routes"] extends (infer R)[] | undefined ? R | undefined : never, agora: Trafego | null) {
  const parados = agora?.trechos ?? [], somado = parados.reduce((s, t) => s + t.atraso, 0);
  const ritmo = agora && route ? Math.min(2.5, Math.max(0.7, (agora.total - somado) / Math.max(1, route.duration))) : 1;
  return (rua: number, m: number) => { const f = m / Math.max(1, route?.distance ?? 1); return rua * ritmo + parados.reduce((s, t) => s + t.atraso * Math.min(1, Math.max(0, (f - t.de) / (t.ate - t.de))), 0); };
}

/** Paradas em ordem e caminho pelas ruas, a partir de onde o veículo está. */
async function buildPlan(van: Van, o: { ida: boolean; lat: number | null; lng: number | null; skip: Set<number>; first?: string; /** Mantém a ordem que o motorista já está seguindo. */ ordem?: string[] }) {
  const { date } = brTime();
  const { ida, lat, lng, skip } = o;
  const todos = await withSchool(await db.select().from(childrenTable).where(eq(childrenTable.vanId, van.id)).orderBy(childrenTable.name));
  const ids = todos.map((kid) => kid.id);
  const [last, absent] = await Promise.all([lastBandEvents(ids), absencesOn(ids, van.trajetoDia ?? date)]);
  const kids = todos.filter((kid) => vaiAgora(van, kid.id, aBordoAgora(last.get(kid.id))));
  const stops: Stop[] = [];
  const missing: { id: number; name: string; place: "casa" | "escola" }[] = [];
  const out: string[] = [];
  let done = 0;
  // Paradas que a van já fez nesta viagem, para o pai saber em qual ela está.
  const feitos: { kind: Stop["kind"]; at: Point; gate: number | null }[] = [];
  const feito = (kid: (typeof kids)[number], kind: Stop["kind"]) => {
    const at: Point | null = kind === "home" ? (kid.homeLat != null && kid.homeLng != null ? [kid.homeLat, kid.homeLng] : null) : (kid.schoolLat != null && kid.schoolLng != null ? [kid.schoolLat, kid.schoolLng] : null);
    const gate = kind === "home" ? kid.gateId : null;
    if (at && !feitos.some((f) => f.kind === kind && ((gate !== null && f.gate === gate) || meters(f.at, at) < (kind === "home" ? 30 : 90)))) feitos.push({ kind, at, gate });
  };
  const put = (kid: (typeof kids)[number], kind: "home" | "school", action: "board" | "alight") => {
    const at: Point | null = kind === "home" ? (kid.homeLat != null && kid.homeLng != null ? [kid.homeLat, kid.homeLng] : null) : (kid.schoolLat != null && kid.schoolLng != null ? [kid.schoolLat, kid.schoolLng] : null);
    const name = kid.preferredName || kid.name;
    if (!at) { missing.push({ id: kid.id, name, place: kind === "home" ? "casa" : "escola" }); return; }
    const unit = kind === "home" ? [kid.homeUnit, kid.homeNote].filter(Boolean).join(" · ") || null : null;
    // Irmãos e vizinhos de porta viram uma parada só; a mesma escola também.
    const same = stops.find((s) => s.kind === kind && ((kind === "home" && kid.gateId !== null && s.gateId === kid.gateId) || meters([s.lat, s.lng], at) < (kind === "home" ? 30 : 90)));
    const hora = kind === "school" ? van.trajeto ? horaDe(van.trajeto, kid) : null : null;
    if (same) { if (hora && (!same.hora || hora < same.hora)) same.hora = hora; if (!same.kids.some((k) => k.id === kid.id)) same.kids.push({ id: kid.id, name, action, unit }); return; }
    stops.push({ key: `${kind[0]}${kid.id}`, kind, lat: at[0], lng: at[1], label: (kind === "home" ? kid.homeLabel : kid.schoolLabel) || (kind === "home" ? `Casa de ${name}` : "Escola"), kids: [{ id: kid.id, name, action, unit }], spot: kind === "home" ? kid.homeKind : null, gateId: kind === "home" ? kid.gateId : null, hora, gate: null });
  };
  for (const kid of kids) {
    const ev = last.get(kid.id);
    const onboard = aBordoAgora(ev);
    if (!onboard && isAbsent(absent.get(kid.id), ida ? "manha" : "tarde")) { out.push(kid.preferredName || kid.name); continue; }
    if (!onboard && skip.has(kid.id)) continue;
    // Já fez este trajeto há pouco: não entra de novo na rota.
    if (ev?.type === "alight" && destaViagem(ev, van) && Date.now() - ev.at.getTime() < 3 * 3600_000) { done++; feito(kid, "home"); feito(kid, "school"); continue; }
    if (!onboard) put(kid, ida ? "home" : "school", "board"); else feito(kid, ida ? "home" : "school");
    put(kid, ida ? "school" : "home", "alight");
  }
  const gates = await gateStatus([...new Set(stops.map((s) => s.gateId).filter((x): x is number => x !== null))], van.id);
  for (const s of stops) if (s.gateId !== null) { s.gate = gates.get(s.gateId) ?? null; if (s.gate) s.label = s.gate.name; }
  const base = { sentido: ida ? "ida" : "volta", demo: van.isDemo, start: lat != null && lng != null ? { lat, lng } : null, missing, absent: out, done, trajeto: van.trajeto?.id ?? null,
    feitas: feitos.filter((f) => !stops.some((s) => s.kind === f.kind && ((f.gate !== null && s.gateId === f.gate) || meters([s.lat, s.lng], f.at) < (f.kind === "home" ? 30 : 90)))).length };
  if (!stops.length || lat == null || lng == null) return { ...base, sorted: stops, route: undefined };
  const points: Point[] = [[lat, lng], ...stops.map((s) => [s.lat, s.lng] as Point)];
  const path = (list: Point[]) => list.map(([y, x]) => `${x.toFixed(6)},${y.toFixed(6)}`).join(";");
  const straight = points.map((a) => points.map((b) => meters(a, b) / 7));
  const segue = o.ordem && stops.every((s) => o.ordem!.includes(s.key));
  const table = !segue && points.length > 2 && points.length <= 90 ? await osrm<{ code?: string; durations?: (number | null)[][] }>(`/table/v1/driving/${path(points)}?annotations=duration`, 6000) : null;
  const cost = table?.code === "Ok" && table.durations ? straight.map((row, i) => row.map((v, j) => table.durations![i]?.[j] ?? v * 3)) : straight;
  const first = stops.findIndex((s) => s.key === o.first);
  const group = (kind: string) => stops.map((s, i) => (s.kind === kind ? i + 1 : 0)).filter(Boolean);
  const order = segue ? stops.map((_, i) => i + 1).sort((a, b) => o.ordem!.indexOf(stops[a - 1].key) - o.ordem!.indexOf(stops[b - 1].key)) : bestOrder(cost, group(ida ? "home" : "school"), group(ida ? "school" : "home"), first < 0 ? undefined : first + 1);
  // Escolas com horários diferentes: primeiro a que abre (ou solta) antes.
  const vagas = order.map((n, i) => (stops[n - 1].kind === "school" ? i : -1)).filter((i) => i >= 0), porHora = vagas.map((i) => order[i]).sort((a, b) => (stops[a - 1].hora ?? "99").localeCompare(stops[b - 1].hora ?? "99"));
  if (!o.first && !segue) vagas.forEach((i, n) => { order[i] = porHora[n]; });
  const sorted = order.map((n) => stops[n - 1]);
  const trip = await osrm<OsrmRoute>(`/route/v1/driving/${path([points[0], ...order.map((n) => points[n])])}?steps=true&overview=full&geometries=geojson&continue_straight=false`, 7000);
  return { ...base, sorted, route: trip?.code === "Ok" ? trip.routes?.[0] : undefined };
}

/** Filtros do mapa do motorista. Os pontos quase não mudam: o celular guarda cada quadro por um dia. */
router.get("/mapa/pontos/:y/:x", (req, res): void => {
  const y = Number(req.params.y), x = Number(req.params.x);
  if (!Number.isInteger(y) || !Number.isInteger(x) || Math.abs(y) > 900 || Math.abs(x) > 1800) { res.status(400).json({ error: "Quadro inválido" }); return; }
  res.set("Cache-Control", "public, max-age=86400").json(pontosDoQuadro(y, x));
});

router.get("/driver/:code/rota", async (req, res): Promise<void> => {
  const van = await vanByCode(req.params.code);
  if (!van) { res.status(404).json({ error: "Van não encontrada" }); return; }
  if (!allowed(`rota:${van.id}`, 240, 60 * 60_000)) { res.status(429).json({ error: "Muitas rotas seguidas. Aguarde um minuto." }); return; }
  if (req.query.sentido === "ida" || req.query.sentido === "volta") await guardaSentido(van, req.query.sentido);
  const { ida } = sentidoDe(van);
  const parado = !van.locationAt && van.garagemLat != null, casa: Point | null = parado && ida ? [van.garagemLat!, van.garagemLng!] : null;
  const num = (raw: unknown, max: number) => { const n = Number(raw); return raw !== undefined && raw !== "" && Number.isFinite(n) && Math.abs(n) <= max ? n : null; };
  const live = van.isDemo ? demoLive(van).van : van;
  // Quem não apareceu no ponto: o motorista pula e a rota segue. Se já embarcou, continua na rota.
  const pular = new Set(String(req.query.pular ?? "").split(",").map(Number).filter(Number.isInteger).slice(0, 60));
  const plan = await buildPlan(van, {
    ida, first: typeof req.query.primeiro === "string" ? req.query.primeiro : undefined,
    lat: van.isDemo ? live.lat : num(req.query.lat, 90) ?? casa?.[0] ?? van.lat, lng: van.isDemo ? live.lng : num(req.query.lng, 180) ?? casa?.[1] ?? van.lng,
    skip: pular,
  });
  const agora = await transito(van, plan);
  plans.set(van.id, { at: Date.now(), plan, agora, pular });
  const { sorted, route, ...base } = plan;
  const coords = linha(plan), tempo = comTransito(route, agora);
  let clock = 0, gone = 0;
  const turno = brTime().time < "10:30" ? "manha" : "tarde", chave = van.trajeto ? `t${van.trajeto.id}` : `${ida ? "ida" : "volta"}-${turno}`;
  res.json({
    ...base,
    trafego: agora && route ? { atraso: agora.atraso, trechos: agora.trechos.map(({ de, ate, forte }) => ({ de, ate, forte })) } : null,
    prazo: { chave, hora: van.trajeto ? van.trajeto.hora : van.horarios[chave] ?? null, dia: van.trajetoDia ?? null },
    stops: sorted.map((s, i) => { const leg = route?.legs[i]; clock += leg?.duration ?? 0; gone += leg?.distance ?? 0; return { ...s, seconds: route ? Math.round(tempo(clock, gone) + i * STOP_SECONDS) : null, meters: route ? Math.round(gone) : null }; }),
    route: route ? {
      distance: Math.round(route.distance), duration: agora ? agora.total : Math.round(route.duration),
      coords,
      steps: route.legs.flatMap((leg, i) => leg.steps.flatMap((s): { leg: number; text: string; type: string; modifier: string | null; street: string; at: Point }[] => {
        const at: Point = [s.maneuver.location[1], s.maneuver.location[0]];
        if (s.maneuver.type === "arrive") return [{ leg: i, text: sorted[i].kind === "school" ? "Chegada na escola" : `Parada: ${sorted[i].kids.map((k) => k.name).join(", ")}`, type: "arrive", modifier: null, street: sorted[i].label, at }];
        const text = phrase(s);
        return text ? [{ leg: i, text, type: s.maneuver.type, modifier: s.maneuver.modifier ?? null, street: s.name || s.ref || "", at }] : [];
      })),
    } : null,
  });
});

/* ---------- Rota que o pai vê ---------- */

const LIVE_MS = 10 * 60_000, STOP_SECONDS = 60;
/** Ponto da linha mais perto de um lugar: quantos metros já foram andados até ali e a que distância a linha passa. */
function along(line: Point[], acc: number[], p: Point, from = 0) {
  let best = { m: from, off: Infinity };
  const kx = Math.cos((p[0] * Math.PI) / 180) * 111_320, ky = 110_540;
  for (let i = 1; i < line.length; i++) {
    if (acc[i] < from) continue;
    const ax = (line[i - 1][1] - p[1]) * kx, ay = (line[i - 1][0] - p[0]) * ky, bx = (line[i][1] - p[1]) * kx, by = (line[i][0] - p[0]) * ky;
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy, t = len ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len)) : 0;
    const off = Math.hypot(ax + dx * t, ay + dy * t);
    if (off < best.off - 0.5) best = { m: acc[i - 1] + (acc[i] - acc[i - 1]) * t, off };
  }
  return best;
}
const pointAt = (line: Point[], acc: number[], m: number): Point => {
  let i = 1; while (i < line.length - 1 && acc[i] < m) i++;
  const f = Math.min(1, Math.max(0, (m - acc[i - 1]) / Math.max(1, acc[i] - acc[i - 1])));
  return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f];
};
/** Rua sem saída até a porta de outra família: a linha vai e volta pelo mesmo caminho. Devolve quantos metros para cada lado são esse vai e volta. */
function spur(line: Point[], acc: number[], m: number) {
  const total = acc.at(-1)!; let far = 0;
  for (let d = 15; d <= 2500 && m - d > 0 && m + d < total; d += 15) { if (meters(pointAt(line, acc, m - d), pointAt(line, acc, m + d)) < 22) far = d; else if (d - far > 75) break; }
  return far;
}
/** Parada de outra família: o ponto sai do lugar certo, sempre para o mesmo lado, para não apontar a casa de ninguém. */
const shift = (key: string) => { let h = 7; for (const c of key) h = (h * 31 + c.charCodeAt(0)) % 9973; return (h % 2 ? 1 : -1) * (90 + (h % 80)); };

/** A linha da rota e quantos metros já foram andados em cada ponto dela. */
function mede(p: Plan) { const line = linha(p), acc = [0]; for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + meters(line[i - 1], line[i])); return { line, acc }; }
type AoVivo = { plan: Plan; agora: Trafego | null; line: Point[]; acc: number[]; pos: { m: number; off: number } | null };
const calculando = new Map<number, Promise<AoVivo>>();
ensinaMudanca((id) => { const p = plans.get(id); if (p) p.at = Math.min(p.at, Date.now() - 245_000); });
/** A rota que o motorista está seguindo, com a van no lugar de agora. Calcula de novo quando fica velha ou quando a van sai do caminho. */
async function rotaViva(van: Van, validade: number): Promise<AoVivo> {
  const at: Point = [van.lat!, van.lng!], { ida } = sentidoDe(van), hit = plans.get(van.id);
  const mesma = !!hit && (van.isDemo || ((hit.plan.sentido === "ida") === ida && hit.plan.trajeto === (van.trajeto?.id ?? null)));
  const plan = hit && mesma && Date.now() - hit.at < 5 * 60_000 && hit.plan.start ? hit.plan : null;
  if (hit && plan) {
    const shape = mede(plan), pos = shape.line.length > 1 ? along(shape.line, shape.acc, at) : null;
    if (pos && !(pos.off > 220 && Date.now() - hit.at > 20_000) && Date.now() - hit.at <= validade) return { plan, agora: hit.agora, ...shape, pos };
    // Ainda no caminho: a ordem das paradas continua a do motorista.
    if (pos && pos.off <= 220) return refaz(van, at, { ida: plan.sentido === "ida", pular: hit.pular, ordem: plan.sorted.map((s) => s.key) });
  }
  return refaz(van, at, { ida: plan ? plan.sentido === "ida" : ida, pular: mesma && Date.now() - hit!.at < 60 * 60_000 ? hit!.pular : new Set() });
}
/** Vários pais e os avisos pedem ao mesmo tempo: a conta é uma só por veículo. */
function refaz(van: Van, at: Point, o: { ida: boolean; pular: Set<number>; ordem?: string[] }): Promise<AoVivo> {
  const ja = calculando.get(van.id); if (ja) return ja;
  const p = (async () => {
    const plan = await buildPlan(van, { ida: o.ida, lat: at[0], lng: at[1], skip: o.pular, ordem: o.ordem }), agora = await transito(van, plan);
    plans.set(van.id, { at: Date.now(), plan, agora, pular: o.pular }); if (plans.size > 2000) plans.delete(plans.keys().next().value!);
    const shape = mede(plan); return { plan, agora, ...shape, pos: shape.line.length > 1 ? along(shape.line, shape.acc, at) : null };
  })().finally(() => calculando.delete(van.id));
  calculando.set(van.id, p); return p;
}
/** Metros e segundos de cada parada desde o começo da rota, já com o trânsito. `quando` diz em que segundo da rota a van está. */
function marcos({ plan, agora, acc }: Pick<AoVivo, "plan" | "agora" | "acc">) {
  const { sorted, route } = plan, factor = route && acc.length > 1 ? acc.at(-1)! / Math.max(1, route.legs.reduce((s, l) => s + l.distance, 0)) : 1, tempo = comTransito(route, agora);
  let gone = 0, clock = 0;
  const marks = sorted.map((s, i) => { gone += (route?.legs[i]?.distance ?? 0) * factor; clock += route?.legs[i]?.duration ?? 0; return { s, i, m: gone, t: tempo(clock, gone / factor) }; });
  const quando = (here: number) => { if (!route) return 0; const n = marks.find((x) => x.m > here); if (!n) return marks.at(-1)?.t ?? 0; const p = marks[n.i - 1] ?? { m: 0, t: 0 }; return p.t + (n.t - p.t) * ((here - p.m) / Math.max(1, n.m - p.m)); };
  return { marks, quando, factor };
}
/** Para os avisos: quanto falta para a van chegar em cada criança. */
ensinaPrevisao(async (van) => {
  const out = new Map<number, Previsao>(); if (van.lat == null || van.lng == null) return out;
  const viva = await rotaViva(van, 4 * 60_000); if (!viva.plan.route || !viva.pos) return out;
  const { marks, quando } = marcos(viva), here = viva.pos.m, hereT = quando(here), falta = (x: (typeof marks)[number]) => { const antes = marks.filter((y) => y.i < x.i && y.m > here + 25).length; return Math.max(0, Math.round(x.t - hereT + antes * STOP_SECONDS)); };
  const total = viva.plan.feitas + marks.length, fim = marks.length ? falta(marks.at(-1)!) : 0;
  for (const x of marks) for (const k of x.s.kids) {
    if (out.has(k.id)) continue; // vale a primeira parada da criança: buscar vem antes de deixar
    const antes = marks.filter((y) => y.i < x.i && y.m > here + 25).length;
    out.set(k.id, { antes, segundos: falta(x), vez: viva.plan.feitas + x.i + 1, parada: x.s.label, escola: x.s.kind === "school", total, fim });
  }
  return out;
});

/**
 * O caminho do transporte até a criança, com as paradas antes dela. Das outras famílias o pai vê a rua da parada:
 * nunca o nome, o número ou o ponto exato. O caminho termina na última parada da própria criança.
 */
router.get("/children/:childId/rota", async (req, res): Promise<void> => {
  const userId = await ownerId(req, res); if (!userId) return;
  const child = await ownedChild(Number(req.params.childId), userId);
  if (!child) { res.status(404).json({ error: "Criança não encontrada" }); return; }
  const empty = (reason: string) => res.json({ live: false, rua: null, lento: [], reason, sentido: null, onboard: false, before: 0, vez: 0, feitas: 0, target: null, seconds: null, meters: null, stops: [], coords: [] });
  const [row] = child.vanId ? await db.select().from(vansTable).where(eq(vansTable.id, child.vanId)) : [];
  if (!row) { empty("sem-van"); return; }
  if (!row.isDemo && oQueFalta(await liberacaoRapida(child.familyId, [child]), child.id)) { empty("liberar"); return; }
  const van: Van = row.isDemo ? { ...row, ...demoLive(row).van } : await comTrajeto(row);
  // A van está em outro trajeto, com outras crianças.
  if (!row.isDemo && !vaiAgora(van, child.id, aBordoAgora((await lastBandEvents([child.id])).get(child.id)))) { empty("outro-trajeto"); return; }
  // Na garagem a posição é a casa do motorista: a família vê a ordem prevista e que ele ainda não saiu.
  const garagem = naGaragem(van), live = !garagem && van.lat != null && van.lng != null && !!van.locationAt && Date.now() - van.locationAt.getTime() < LIVE_MS;
  const [placed] = await withSchool([child]);
  const mine = (s: Stop) => s.kids.some((k) => k.id === child.id);
  let { ida } = sentidoDe(van);
  const at: Point | null = live ? [van.lat!, van.lng!] : null;
  let plan: Plan, agora: Trafego | null, line: Point[], acc: number[], pos: AoVivo["pos"];
  if (live) ({ plan, agora, line, acc, pos } = await rotaViva(van, 90_000));
  // Antes de a van sair: a ordem prevista, partindo de onde ela costuma começar o trajeto.
  else {
    agora = null;
    const start: Point | null = ida && van.garagemLat != null && van.garagemLng != null ? [van.garagemLat, van.garagemLng] : van.lat != null && van.lng != null ? [van.lat, van.lng] : placed.schoolLat != null && placed.schoolLng != null ? [placed.schoolLat, placed.schoolLng] : null;
    const key = -van.id, old = plans.get(key);
    if (old && Date.now() - old.at < 10 * 60_000 && (old.plan.sentido === "ida") === ida && old.plan.trajeto === (van.trajeto?.id ?? null)) plan = old.plan;
    else { plan = await buildPlan(van, { ida, lat: start?.[0] ?? null, lng: start?.[1] ?? null, skip: new Set() }); plans.set(key, { at: Date.now(), plan, agora: null, pular: new Set() }); }
    ({ line, acc } = mede(plan)); pos = null;
  }
  const { sorted, route } = plan;
  ida = plan.sentido === "ida";
  const own = sorted.map((s, i) => (mine(s) ? i : -1)).filter((i) => i >= 0);
  if (!own.length) { empty(isAbsent((await absencesOn([child.id], brTime().date)).get(child.id), ida ? "manha" : "tarde") ? "ausente" : plan.missing.some((m) => m.id === child.id) ? "sem-endereco" : "sem-trajeto"); return; }
  const onboard = own.length === 1;
  const { marks, quando, factor } = marcos({ plan, agora, acc });
  const here = live ? pos?.m ?? 0 : onboard ? 0 : marks[own[0]].m;
  const hereT = quando(here);
  const last = own.at(-1)!;
  const ahead = marks.filter((x) => x.i <= last && (mine(x.s) || x.m > here + 25));
  const end = marks[last].m;
  // O trecho que entra na rua da outra família e volta não aparece no mapa: a linha segue direto pela rua principal.
  const cuts = new Map(line.length > 1 ? ahead.filter((x) => !mine(x.s)).map((x) => [x.i, spur(line, acc, x.m)] as const) : []);
  const hidden = (m: number) => ahead.some((x) => { const d = cuts.get(x.i) ?? 0; return d > 0 && m > x.m - d && m < x.m + d; });
  // Outra família: a rua do endereço ou, sem ela, a rua do mapa onde a van para.
  const ruaDe = (x: (typeof ahead)[number]) => (x.s.kind === "school" ? "Outra escola" : soRua(x.s.label) ?? (route?.legs[x.i]?.steps.filter((s) => s.name).at(-1)?.name ?? null));
  const stops = ahead.map((x, n) => {
    const side = shift(x.s.key), cut = cuts.get(x.i) ?? 0;
    const me = mine(x.s), p: Point | null = me ? [x.s.lat, x.s.lng] : line.length > 1 ? pointAt(line, acc, Math.min(end, Math.max(here, x.m + side + Math.sign(side) * cut))) : null;
    return { mine: me, n: plan.feitas + x.i + 1, kind: me ? (x.s.kind === "school" ? "escola" : x.s.spot === "ponto" ? "ponto" : "casa") : "parada", label: me ? x.s.label : ruaDe(x), lat: p?.[0] ?? null, lng: p?.[1] ?? null,
      meters: route ? Math.max(0, Math.round(x.m - here)) : null, seconds: route ? Math.max(0, Math.round(x.t - hereT + n * STOP_SECONDS)) : null };
  });
  // A rua em que a van está agora.
  const passosRota = live && pos && pos.off < 60 ? route?.legs.flatMap((l) => l.steps) ?? [] : [];
  let andou = 0; const rua = passosRota.find((s) => (andou += s.distance * factor) > here)?.name || null;
  const goal = stops.findIndex((s) => s.mine);
  const coords = line.length > 1 ? [...(live && pos && pos.off < 220 ? [pointAt(line, acc, here)] : live ? [at!] : [pointAt(line, acc, here)]), ...line.filter((_, i) => acc[i] > here && acc[i] < end && !hidden(acc[i])), pointAt(line, acc, end)] : [];
  // Trechos engarrafados que ainda estão pela frente.
  const lento = live && agora && line.length > 1 ? agora.trechos.map((t) => [Math.max(here, t.de * acc.at(-1)!), Math.min(end, t.ate * acc.at(-1)!)]).filter(([a, b]) => b - a > 20).map(([a, b]) => [pointAt(line, acc, a), ...line.filter((_, i) => acc[i] > a && acc[i] < b && !hidden(acc[i])), pointAt(line, acc, b)]) : [];
  // Antes de sair: a que horas ele deve passar, contando para trás do horário da escola pelas ruas de verdade.
  let previsto: { sai: string; passa: string; chega: string; dia: string } | null = null;
  const naEscola = marks.find((x) => mine(x.s) && x.s.kind === "school"), hora = van.trajeto && naEscola ? horaDe(van.trajeto, placed) : null;
  if (!live && !onboard && route && hora && naEscola) {
    const base = naEscola.t + naEscola.i * STOP_SECONDS, relogio = (s: number) => { const m = (((minutos(hora) + Math.round(s / 60)) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; }, em = (i: number) => relogio(marks[i].t + i * STOP_SECONDS - base);
    previsto = { sai: relogio(-base), passa: em(own[0]), chega: em(last), dia: van.trajetoDia ?? brTime().date };
  }
  const calado = live && Date.now() - van.locationAt!.getTime() > 60_000;
  res.json({ garagem, saiuAs: live && van.saiuEm ? brTime(van.saiuEm).time : null, comGaragem: van.garagemLat != null, previsto, sinalAs: calado ? brTime(van.locationAt!).time : null, live, rua, lento, reason: null, sentido: plan.sentido, onboard, before: live || onboard ? goal : own[0], vez: plan.feitas + own[0] + 1, feitas: plan.feitas, target: stops[goal].kind, meters: stops[goal].meters, seconds: live ? stops[goal].seconds : null, stops, coords });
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
  res.json({ badge: van.badgeCode, verified: contaVerificada(van), rosto: !!van.verifiedAt, veiculo: !!van.veiculoVerificadoEm, cor: van.cor, ano: van.ano, veiculoFoto: van.veiculoFoto && van.badgeCode ? `/api/cracha/${van.badgeCode}/veiculo?v=${van.veiculoFoto.slice(-8)}` : null, nota: van.isDemo ? null : await notaPublica(van.id), driverName: van.driverName, photoUrl: driverPhotoUrl(van), plate: van.plate, model: van.model, tipo: van.tipo, company: org?.name ?? null, since: van.createdAt, active: org ? org.active : true, demo: van.isDemo, url: `${siteOrigin(req)}/cracha/${van.badgeCode}` });
});
router.get("/cracha/:badge/foto", async (req, res): Promise<void> => {
  const van = await byBadge(req.params.badge);
  await sendPhoto(res, van?.driverPhotoUrl?.startsWith("/objects/") ? van.driverPhotoUrl : null);
});
router.get("/cracha/:badge/veiculo", async (req, res): Promise<void> => { await sendPhoto(res, (await byBadge(req.params.badge))?.veiculoFoto ?? null); });

/** Horário da escola neste turno: entrada na ida, saída na volta. Serve para dizer até que horas sair. */
router.put("/driver/:code/horario", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!, chave = String(req.body?.chave ?? ""), hora = req.body?.hora;
  if (!/^(ida|volta)-(manha|tarde)$/.test(chave) || (hora !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(hora)))) { res.status(400).json({ error: "Escolha um horário." }); return; }
  const { [chave]: _antes, ...outros } = van.horarios;
  await db.update(vansTable).set({ horarios: hora === null ? outros : { ...outros, [chave]: String(hora) } }).where(eq(vansTable.id, van.id));
  res.json({ ok: true });
});

/** Garagem: o motorista marca a dele; no veículo de empresa, ela marca no painel. */
const leLugar = (p: unknown) => { const l = p as { lat?: unknown; lng?: unknown; label?: unknown } | null; return l && typeof l.lat === "number" && typeof l.lng === "number" && Math.abs(l.lat) <= 90 && Math.abs(l.lng) <= 180 ? { garagemLat: l.lat, garagemLng: l.lng, garagemLabel: clean(l.label, 160) || "Garagem" } : null; };
export const garagemDe = (van: typeof vansTable.$inferSelect) => (van.garagemLat != null && van.garagemLng != null ? { lat: van.garagemLat, lng: van.garagemLng, label: van.garagemLabel ?? "Garagem" } : null);
export async function guardaGaragem(van: typeof vansTable.$inferSelect, lugar: unknown) {
  const set = lugar === null ? { garagemLat: null, garagemLng: null, garagemLabel: null } : leLugar(lugar); if (!set) return null;
  // Mudou a garagem no meio de um trajeto: ele já saiu, não volta a ficar escondido.
  const [v] = await db.update(vansTable).set({ ...set, ...(van.locationAt && !van.saiuEm && { saiuEm: new Date() }) }).where(eq(vansTable.id, van.id)).returning();
  plans.delete(-van.id); return v!;
}
router.put("/driver/:code/garagem", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (van.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  if (van.orgId) { res.status(403).json({ error: "A garagem deste veículo é marcada pela empresa, no painel dela." }); return; }
  const v = await guardaGaragem(van, req.body?.lugar); if (!v) { res.status(400).json({ error: "Escolha o endereço na lista." }); return; }
  res.json({ garagem: garagemDe(v) });
});
/** O endereço de um ponto do mapa, para "usar minha localização". */
export async function pontoNoMapa(req: Request, res: Response) {
  const lat = Number(req.query.lat), lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) { res.status(400).json({ error: "Ponto inválido" }); return; }
  res.json(await enderecoDoPonto(lat, lng));
}
router.get("/driver/:code/endereco", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (!allowed(`driver-geo:${van.id}`, 120, 60 * 60_000)) { res.status(429).json({ error: "Muitas buscas seguidas. Aguarde alguns minutos." }); return; }
  if (req.query.lat !== undefined) { await pontoNoMapa(req, res); return; }
  await geocode(req, res);
});

router.post("/driver/:code/foto-url", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (van.isDemo) { res.status(403).json({ error: "Na demonstração a foto não muda." }); return; }
  if (!allowed(`driverphoto:${van.id}`, 12, 60 * 60_000)) { res.status(429).json({ error: "Muitas fotos seguidas. Aguarde alguns minutos." }); return; }
  res.json(await issueUpload(req, van.id));
});
/** O selo vale para o nome conferido: trocou, confere de novo. A foto nova espera a conferência sem tirar o selo nem parar o motorista. */
const storage = new ObjectStorageService();
const muda = (van: Van, set: Partial<typeof vansTable.$inferInsert>) => !!van.verifiedAt && set.driverName !== undefined && set.driverName !== van.driverName;

router.put("/driver/:code/dados", async (req, res): Promise<void> => {
  const van = (await vanByCode(req.params.code))!;
  if (van.isDemo) { res.status(403).json({ error: "Na demonstração os dados não mudam." }); return; }
  const set: Partial<typeof vansTable.$inferInsert> = {};
  if (req.body?.photo) { const path = await takeUpload(req.body.photo, van.id); if (!path) { res.status(400).json({ error: "A foto não chegou. Tire de novo." }); return; } if (van.verifiedAt) { set.fotoNova = path; set.fotoNovaEm = new Date(); if (van.fotoNova) await storage.deleteObjectEntity(van.fotoNova).catch(() => undefined); } else set.driverPhotoUrl = path; }
  // Veículo de empresa: nome e placa são da empresa, no painel.
  if (!van.orgId) {
    if (req.body?.driverName !== undefined) { const v = clean(req.body.driverName, 80); if (v.length < 3) { res.status(400).json({ error: "Informe o nome do motorista." }); return; } set.driverName = v; }
    if (req.body?.plate !== undefined) set.plate = clean(req.body.plate, 10).toUpperCase() || null;
    if (req.body?.model !== undefined) set.model = clean(req.body.model, 60) || null;
    const tipo = veiculoDe(req.body?.tipo); if (tipo) set.tipo = tipo;
  }
  if (muda(van, set)) set.verifiedAt = null;
  Object.assign(set, await veiculoMudou(van, set));
  if (Object.keys(set).length) await db.update(vansTable).set(set).where(eq(vansTable.id, van.id));
  res.json({ ok: true, conferindo: !!set.fotoNova });
});

export default router;
