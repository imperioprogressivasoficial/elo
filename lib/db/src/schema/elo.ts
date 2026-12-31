import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex, type AnyPgColumn } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const usersTable = pgTable("elo_users", {
  id: serial("id").primaryKey(),
  familyOwnerId: integer("family_owner_id"),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull(),
  relationship: text("relationship").notNull().default("Outro responsável"),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("family"),
  photoUrl: text("photo_url"),
  /** O que a pessoa quer receber: van, band, missed, access, routine, push. Ausente = ligado. */
  notifyPrefs: jsonb("notify_prefs").$type<Record<string, boolean>>().notNull().default({}),
  /** Identidade do responsável conferida por uma pessoa do ELO. */
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  origem: text("origem"),
  /** Convite por onde a conta nasceu (código do transporte ou da escola). A primeira criança já entra ligada, em qualquer aparelho. */
  convite: text("convite"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Celulares que aceitaram receber avisos (Web Push). */
export const pushSubscriptionsTable = pgTable("elo_push_subscriptions", {
  id: serial("id").primaryKey(),
  /** O mesmo celular pode ser de um pai, de um motorista ou dos dois. */
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
  vanId: integer("van_id").references((): AnyPgColumn => vansTable.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  /** Resumo da sessão que cadastrou: saiu a sessão, para o aviso. */
  sessao: text("sessao"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Celular com o app da loja (não o navegador). Recebe o cartão da viagem na tela bloqueada.
 * tipo: android · ios (avisos comuns) · ios-inicio (abre o cartão com o app fechado) · ios-viagem (atualiza um cartão que está aberto).
 */
export const aparelhosTable = pgTable("elo_aparelhos", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
  vanId: integer("van_id").references((): AnyPgColumn => vansTable.id, { onDelete: "cascade" }),
  orgId: integer("org_id").references((): AnyPgColumn => orgsTable.id, { onDelete: "cascade" }),
  app: text("app").notNull(),
  tipo: text("tipo").notNull(),
  token: text("token").notNull().unique(),
  /** O app usa este segredo para mandar o token do cartão mesmo com a tela fechada. */
  segredo: text("segredo").notNull(),
  cartao: text("cartao"),
  /** App instalado pelo Xcode ou TestFlight interno usa o servidor de testes da Apple. */
  teste: boolean("teste").notNull().default(false),
  /** Inscrição do navegador do mesmo celular: ali o cartão nativo já aparece, então o do navegador não vai. */
  endpoint: text("endpoint"),
  sessao: text("sessao"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Configurações do servidor guardadas no banco (ex.: chaves VAPID geradas no primeiro uso). */
export const settingsTable = pgTable("elo_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const sessionsTable = pgTable("elo_sessions", {
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  /** Aparelho e último uso, para a pessoa conferir em Segurança e sair dos outros. */
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
});

/** Entrar com Google ou Apple: liga a pessoa do provedor à conta da família. */
export const socialLoginsTable = pgTable("elo_social_logins", {
  /** "google:<id>" ou "apple:<id>". */
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Escola ou empresa de transporte. Tem login próprio (painel no computador e no celular), separado das famílias.
 * `code`: a escola passa aos pais para conectar a criança; nenhum dado aparece sem essa ligação feita pelos pais.
 */
export const orgsTable = pgTable("elo_orgs", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  contactName: text("contact_name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull().default(""),
  city: text("city").notNull().default(""),
  /** Endereço da escola no mapa: marca a chegada do transporte e entra na rota do motorista. */
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  addressLabel: text("address_label"),
  passwordHash: text("password_hash").notNull(),
  /** Ponto do portão: chave do celular do porteiro, que só mostra os alunos e registra o portão. Com pontoEntrada, ele também marca a chegada. */
  pontoKey: text("ponto_key"),
  pontoEntrada: boolean("ponto_entrada").notNull().default(false),
  pixKey: text("pix_key"),
  /** Cadastro de parceiro da escola (Indique e Ganhe). A empresa tem um por veículo. */
  partnerId: integer("partner_id"),
  /** Escola que indicou esta empresa de transporte. */
  referredById: integer("referred_by_id"),
  isDemo: boolean("is_demo").notNull().default(false),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
/** Sem uso desde 2026-12-27 (não existe mais pulseira). Fica para não apagar dado antigo. */
export const bandChipsTable = pgTable("elo_band_chips", {
  chip: text("chip").primaryKey(),
  bandCode: text("band_code").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const orgSessionsTable = pgTable("elo_org_sessions", {
  id: text("id").primaryKey(),
  orgId: integer("org_id").notNull().references(() => orgsTable.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const vansTable = pgTable("elo_vans", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  driverName: text("driver_name").notNull(),
  driverPhotoUrl: text("driver_photo_url"),
  /** Foto trocada depois da conta verificada. Só vira a foto dos pais quando o ELO confere; até lá vale a anterior e o selo fica. */
  fotoNova: text("foto_nova"),
  fotoNovaEm: timestamp("foto_nova_em", { withTimezone: true }),
  driverPhone: text("driver_phone"),
  plate: text("plate"),
  model: text("model"),
  /** Van, carro ou ônibus: muda o desenho no mapa e no cartão da viagem e os textos dos avisos. */
  tipo: text("tipo").$type<"van" | "carro" | "onibus">().notNull().default("van"),
  /** Empresa dona do veículo (frota). */
  orgId: integer("org_id").references(() => orgsTable.id, { onDelete: "set null" }),
  /** Chave do celular do motorista. O código da van os pais também têm; ficha, telefone e documentos exigem esta chave. */
  driverKey: text("driver_key"),
  /** Acesso do motorista com e-mail e senha. Vazio: ainda não criou. */
  loginEmail: text("login_email"),
  passwordHash: text("password_hash"),
  /** Código público do crachá (/cracha/CÓDIGO): mostra só o motorista e o veículo, nunca as crianças. */
  badgeCode: text("badge_code"),
  /** Veículo de demonstração: a posição é calculada pelo servidor ao longo de um trajeto real. */
  isDemo: boolean("is_demo").notNull().default(false),
  createdBy: integer("created_by").references(() => usersTable.id, { onDelete: "set null" }),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  heading: doublePrecision("heading"),
  speed: doublePrecision("speed"),
  locationAt: timestamp("location_at", { withTimezone: true }),
  /** Sentido do trajeto ("ida" para a escola, "volta" para casa) e desde quando vale. Sem isso, vale a hora do dia. */
  sentido: text("sentido").$type<"ida" | "volta">(),
  sentidoAt: timestamp("sentido_at", { withTimezone: true }),
  /** Horário da escola por sentido e turno: "ida-manha" é a entrada, "volta-manha" é a saída. */
  horarios: jsonb("horarios").$type<Record<string, string>>().notNull().default({}),
  /** Trajeto que o motorista escolheu (ver trajetosTable). Vale desde sentidoAt. */
  trajetoId: integer("trajeto_id"),
  /** Identidade do motorista conferida por uma pessoa do ELO. Some se o nome ou a foto mudarem. */
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  /** Veículo conferido pelo ELO (placa, foto e documento). Some se a placa, o modelo ou o tipo mudarem. */
  veiculoVerificadoEm: timestamp("veiculo_verificado_em", { withTimezone: true }),
  /** Primeira vez em que rosto e veículo ficaram aprovados: daí em diante ele pode rodar, mesmo quando troca de veículo e espera outra conferência. */
  liberadoEm: timestamp("liberado_em", { withTimezone: true }),
  /** Foto do veículo conferida: é a que a família e a escola veem. */
  veiculoFoto: text("veiculo_foto"),
  cor: text("cor"),
  ano: integer("ano"),
  lugares: integer("lugares"),
  /** Onde o veículo dorme. Costuma ser a casa do motorista: as famílias e a escola nunca recebem este endereço, só se ele já saiu. */
  garagemLat: doublePrecision("garagem_lat"),
  garagemLng: doublePrecision("garagem_lng"),
  garagemLabel: text("garagem_label"),
  /** Hora em que saiu da garagem neste trajeto (ou em que começou, sem garagem). Vazio com o trajeto ligado: ainda não saiu. */
  saiuEm: timestamp("saiu_em", { withTimezone: true }),
  origem: text("origem"),
  trail: jsonb("trail").$type<[number, number][]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("elo_vans_badge_code").on(t.badgeCode), uniqueIndex("elo_vans_login_email").on(t.loginEmail)]);

/** Auxiliar do motorista: tem acesso próprio só para embarque, desembarque, rota e ocorrências. */
export const vanHelpersTable = pgTable("elo_van_helpers", {
  id: serial("id").primaryKey(),
  vanId: integer("van_id").notNull().references(() => vansTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  key: text("key").notNull().unique(),
  active: boolean("active").notNull().default(true),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Chegada do veículo à escola, marcada pelo GPS. Uma por escola e período do dia. */
export const vanArrivalsTable = pgTable("elo_van_arrivals", {
  id: serial("id").primaryKey(),
  vanId: integer("van_id").notNull().references(() => vansTable.id, { onDelete: "cascade" }),
  schoolId: integer("school_id").references(() => orgsTable.id, { onDelete: "cascade" }),
  placeKey: text("place_key").notNull(),
  label: text("label").notNull(),
  date: date("date", { mode: "string" }).notNull(),
  period: text("period").notNull(),
  onboard: integer("onboard").notNull().default(0),
  arrivedAt: timestamp("arrived_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("elo_van_arrivals_once").on(t.vanId, t.placeKey, t.date, t.period)]);

/** Brindes do motorista: adesivo ao trazer a primeira família e o kit ao bater a meta. */
export const vanKitsTable = pgTable("elo_van_kits", {
  id: serial("id").primaryKey(),
  vanId: integer("van_id").notNull().references(() => vansTable.id, { onDelete: "cascade" }),
  level: text("level").notNull(),
  status: text("status").notNull().default("pedido"),
  address: jsonb("address").$type<{ name: string; phone: string; cep: string; street: string; number: string; complement: string; neighborhood: string; city: string; state: string; size?: string }>().notNull(),
  trackingCode: text("tracking_code"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
}, (t) => [uniqueIndex("elo_van_kits_once").on(t.vanId, t.level)]);

/**
 * Livro de ocorrências da van: o motorista registra o que aconteceu no trajeto (atraso, objeto esquecido, criança que
 * passou mal...). Fica com hora e local, não pode ser apagado e a família marca "ciente". Sem criança = vale para a van toda.
 */
export const vanLogTable = pgTable("elo_van_log", {
  id: serial("id").primaryKey(),
  vanId: integer("van_id").notNull().references(() => vansTable.id, { onDelete: "cascade" }),
  childId: integer("child_id").references(() => childrenTable.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  note: text("note").notNull().default(""),
  driverName: text("driver_name").notNull(),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  /** Foto tirada pelo motorista na hora (objeto esquecido, machucado...). Só a família da criança e a van veem. */
  photoPath: text("photo_path"),
  ackAt: timestamp("ack_at", { withTimezone: true }),
  ackBy: text("ack_by"),
  /** Objeto esquecido: como a família quer receber ("leva" na próxima viagem ou "busca") e quando o motorista devolveu. */
  returnWish: text("return_wish"),
  returnedAt: timestamp("returned_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * "Hoje não vai": o responsável avisa que a criança falta (dia todo, só a ida ou só a volta) e o motorista vê na lista.
 * Um aviso por criança e dia. `seenAt` marca quando chegou ao celular do motorista.
 */
export const absencesTable = pgTable("elo_absences", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  period: text("period").notNull(),
  note: text("note"),
  byName: text("by_name").notNull(),
  /** O que a família avisou antes no mesmo dia: o histórico da escola não perde nada. */
  antes: jsonb("antes").$type<{ period: string; note: string | null; at: string }[]>().notNull().default([]),
  seenAt: timestamp("seen_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("elo_absences_child_date").on(table.childId, table.date)]);

/** Contatos deixados nas páginas de vendas (pais e empresas de transporte). */
export const leadsTable = pgTable("elo_leads", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  profile: text("profile").notNull(),
  company: text("company"),
  vehicles: text("vehicles"),
  source: text("source").notNull().default("vendas"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Portaria do condomínio. O primeiro morador cria e manda o link para a portaria; os outros entram com o código.
 * O porteiro vê só o transporte que vem buscar as crianças do condomínio e libera a entrada.
 */
export const gatesTable = pgTable("elo_gates", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  createdBy: integer("created_by").references(() => usersTable.id, { onDelete: "set null" }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Passagem do transporte pela portaria: uma por veículo, dia e período. */
export const gateVisitsTable = pgTable("elo_gate_visits", {
  id: serial("id").primaryKey(),
  gateId: integer("gate_id").notNull().references(() => gatesTable.id, { onDelete: "cascade" }),
  vanId: integer("van_id").notNull().references(() => vansTable.id, { onDelete: "cascade" }),
  date: date("date", { mode: "string" }).notNull(),
  period: text("period").notNull(),
  status: text("status").notNull().default("esperado"),
  nearAt: timestamp("near_at", { withTimezone: true }),
  byName: text("by_name"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
}, (t) => [uniqueIndex("elo_gate_visits_once").on(t.gateId, t.vanId, t.date, t.period)]);

/** Pedido de senha nova. O link vale uma vez, por tempo curto; no banco fica só o resumo (hash) do link. */
export const passwordResetsTable = pgTable("elo_password_resets", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  accountId: integer("account_id").notNull(),
  tokenHash: text("token_hash"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  usedAt: timestamp("used_at", { withTimezone: true }),
  sentBy: text("sent_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const childrenTable = pgTable("elo_children", {
  id: serial("id").primaryKey(),
  familyId: integer("family_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  preferredName: text("preferred_name"),
  birthDate: date("birth_date", { mode: "string" }),
  photoUrl: text("photo_url"),
  allergies: text("allergies"),
  notes: text("notes"),
  accent: text("accent").notNull().default("sage"),
  vanId: integer("van_id").references(() => vansTable.id, { onDelete: "set null" }),
  /** Escola conectada pelos pais com o código dela. */
  schoolId: integer("school_id").references(() => orgsTable.id, { onDelete: "set null" }),
  /** Ficha (alergia, observação e telefone): só aparece para quem os pais liberarem. */
  fichaTransport: boolean("ficha_transport").notNull().default(false),
  fichaSchool: boolean("ficha_school").notNull().default(false),
  fichaPhone: text("ficha_phone"),
  /** Turma, escrita pela escola no painel dela. */
  turma: text("turma"),
  /** Quem pode buscar a criança. O transporte e a escola conectados veem a lista. */
  busca: jsonb("busca").$type<{ nome: string; quem: string; /** Só vale neste dia (AAAA-MM-DD). Sem data, vale sempre. */ dia?: string }[]>().notNull().default([]),
  homeLat: doublePrecision("home_lat"),
  homeLng: doublePrecision("home_lng"),
  homeLabel: text("home_label"),
  /** Onde o transporte pega a criança: casa, condominio (passa pela portaria) ou ponto (ponto de encontro). */
  homeKind: text("home_kind").notNull().default("casa"),
  /** Bloco e apartamento. Aparece só para o motorista e para a portaria do condomínio. */
  homeUnit: text("home_unit"),
  homeNote: text("home_note"),
  gateId: integer("gate_id").references(() => gatesTable.id, { onDelete: "set null" }),
  schoolLat: doublePrecision("school_lat"),
  schoolLng: doublePrecision("school_lng"),
  schoolLabel: text("school_label"),
  /** Código do plano da criança (8 caracteres aleatórios): liga a criança aos pagamentos dela. O nome da coluna é antigo. */
  bandCode: text("band_code"),
  /** Sem uso desde 2026-12-27. */
  bandColor: text("band_color"),
  bandSize: text("band_size"),
  /** Sem uso desde 2026-12-27. */
  bandLinkedAt: timestamp("band_linked_at", { withTimezone: true }),
  /** Cartão físico de documentos: sem uso desde 2026-12-27. */
  cardCode: text("card_code"),
  /** PIN de 6 dígitos (scrypt) que abre os documentos marcados "no cartão". Sem PIN, o cartão não mostra nada. */
  docPinHash: text("doc_pin_hash"),
  cardFails: integer("card_fails").notNull().default(0),
  cardLockedUntil: timestamp("card_locked_until", { withTimezone: true }),
  /** Modo perdido: sem uso desde 2026-12-27. */
  lostSince: timestamp("lost_since", { withTimezone: true }),
  lostPhone: text("lost_phone"),
  lostNote: text("lost_note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Avisos de quem encontrou a criança: sem uso desde 2026-12-27. */
export const foundReportsTable = pgTable("elo_found_reports", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  accuracy: doublePrecision("accuracy"),
  /** Última vez que a localização chegou: durante a chamada ela vai sendo atualizada. */
  locatedAt: timestamp("located_at", { withTimezone: true }),
  finderName: text("finder_name"),
  finderPhone: text("finder_phone"),
  message: text("message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const contactsTable = pgTable("elo_contacts", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  relationship: text("relationship").notNull(),
  phone: text("phone").notNull(),
  notes: text("notes"),
});

export const careTable = pgTable("elo_care", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  time: text("time"),
  active: boolean("active").notNull().default(true),
});

export const routinesTable = pgTable("elo_routines", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  responsibleUserId: integer("responsible_user_id").references(() => usersTable.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  date: date("date", { mode: "string" }).notNull(),
  time: text("time").notNull(),
  category: text("category").notNull(),
  status: text("status").notNull().default("pending"),
  place: text("place"),
  /** Quem fez a leitura (motorista ou auxiliar). */
  byName: text("by_name"),
  /** Embarque e desembarque: em qual veículo, onde ele estava e, no desembarque, o caminho que fez com a criança. */
  vanId: integer("van_id").references(() => vansTable.id, { onDelete: "set null" }),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  path: jsonb("path").$type<[number, number][]>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Nota e "ocultar" de uma viagem. Cada pessoa tem os seus; `routineId` é a primeira leitura da viagem. */
export const tripMarksTable = pgTable("elo_trip_marks", {
  id: serial("id").primaryKey(),
  routineId: integer("routine_id").notNull().references(() => routinesTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  vanId: integer("van_id").references(() => vansTable.id, { onDelete: "set null" }),
  stars: integer("stars"),
  /** O que a família marcou junto com a nota (ver lib/nota.ts). */
  motivos: jsonb("motivos").$type<string[]>().notNull().default([]),
  hidden: boolean("hidden").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("elo_trip_marks_who").on(t.routineId, t.userId)]);

/** Pedido da família sobre uma viagem. "objeto" vai para o motorista responder; "seguranca" vai só para o ELO. */
export const tripRequestsTable = pgTable("elo_trip_requests", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  routineId: integer("routine_id").references(() => routinesTable.id, { onDelete: "set null" }),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  vanId: integer("van_id").references(() => vansTable.id, { onDelete: "set null" }),
  byName: text("by_name").notNull(),
  note: text("note").notNull(),
  /** aberto, achado, nao_achado ou resolvido. */
  status: text("status").notNull().default("aberto"),
  answeredBy: text("answered_by"),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Outros lugares da família (casa da avó, reforço) para trocar o endereço da criança com um toque. */
export const savedPlacesTable = pgTable("elo_saved_places", {
  id: serial("id").primaryKey(),
  familyId: integer("family_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  label: text("label").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const remindersTable = pgTable("elo_reminders", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
  repeat: text("repeat"),
  status: text("status").notNull().default("pending"),
});

export const sharesTable = pgTable("elo_shares", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  ownerId: integer("owner_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  recipientName: text("recipient_name").notNull(),
  recipientPhone: text("recipient_phone").notNull(),
  recipientType: text("recipient_type").notNull(),
  purpose: text("purpose").notNull(),
  validFrom: timestamp("valid_from", { withTimezone: true }).notNull().defaultNow(),
  validUntil: timestamp("valid_until", { withTimezone: true }),
  status: text("status").notNull().default("active"),
  tokenHash: text("token_hash").notNull().unique(),
  otpCode: text("otp_code"),
  otpExpiresAt: timestamp("otp_expires_at", { withTimezone: true }),
  otpAttempts: integer("otp_attempts").notNull().default(0),
  verifiedPhone: text("verified_phone"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  lastAccess: timestamp("last_access", { withTimezone: true }),
});

export const permissionsTable = pgTable("elo_permissions", {
  id: serial("id").primaryKey(),
  shareId: integer("share_id").notNull().references(() => sharesTable.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  allowed: boolean("allowed").notNull().default(true),
});

export const accessLogsTable = pgTable("elo_access_logs", {
  id: serial("id").primaryKey(),
  shareId: integer("share_id").notNull().references(() => sharesTable.id, { onDelete: "cascade" }),
  eventType: text("event_type").notNull(),
  actor: text("actor").notNull(),
  description: text("description").notNull(),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const confirmationsTable = pgTable("elo_confirmations", {
  id: serial("id").primaryKey(),
  shareId: integer("share_id").notNull().references(() => sharesTable.id, { onDelete: "cascade" }),
  relatedItemId: integer("related_item_id"),
  recipientPhone: text("recipient_phone").notNull(),
  type: text("type").notNull(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationsTable = pgTable("elo_notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  eventKey: text("event_key"),
  title: text("title").notNull(),
  message: text("message").notNull(),
  type: text("type").notNull(),
  /** Tela do app que o aviso abre (ex.: /achado/12). Vazio: a lista de notificações. */
  link: text("link"),
  read: boolean("read").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("elo_notifications_user_at").on(t.userId, t.createdAt)]);

export const childDocumentsTable = pgTable("elo_child_documents", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  objectPath: text("object_path").notNull().unique(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  /** O motorista do transporte da criança pode abrir (ex.: liberação do colégio). */
  forTransport: boolean("for_transport").notNull().default(false),
  /** A escola pode abrir pelo acesso que os pais criam para ela. */
  forSchool: boolean("for_school").notNull().default(false),
  /** Abre pelo cartão físico de documentos, depois do PIN. */
  onCard: boolean("on_card").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Casa: rotina, agenda e tarefas da criança para quem cuida dentro de casa (babá, avó, cuidadora).
 * days = dias da semana em que repete (0 = domingo … 6 = sábado). Sem dias, vale só na data `date`.
 */
export const homeTasksTable = pgTable("elo_home_tasks", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  notes: text("notes").notNull().default(""),
  category: text("category").notNull().default("rotina"),
  time: text("time").notNull().default("08:00"),
  days: jsonb("days").$type<number[]>().notNull().default([]),
  date: date("date", { mode: "string" }),
  assigneeId: integer("assignee_id").references(() => usersTable.id, { onDelete: "set null" }),
  active: boolean("active").notNull().default(true),
  createdBy: integer("created_by").references(() => usersTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** O que quem cuida marcou no dia: feito, não deu (skipped) ou um recado solto (note, sem tarefa). */
export const homeLogsTable = pgTable("elo_home_logs", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").references(() => homeTasksTable.id, { onDelete: "cascade" }),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  day: date("day", { mode: "string" }).notNull(),
  status: text("status").notNull(),
  note: text("note").notNull().default(""),
  doneBy: integer("done_by").references(() => usersTable.id, { onDelete: "set null" }),
  doneAt: timestamp("done_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("elo_home_logs_task_day").on(t.taskId, t.day)]);

/** Planos vendidos pelo site e pelo app. Pagamento pela Kiwify. */
export const ordersTable = pgTable("elo_orders", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  status: text("status").notNull().default("pending"),
  customerName: text("customer_name").notNull(),
  phone: text("phone").notNull(),
  email: text("email").notNull(),
  cep: text("cep").notNull(),
  street: text("street").notNull(),
  number: text("number").notNull(),
  complement: text("complement").notNull().default(""),
  neighborhood: text("neighborhood").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  items: jsonb("items").$type<{ childName: string; color: string; size: string; bandCode: string; card?: boolean; onlyCard?: boolean; cardCode?: string; plan?: "anual" | "mensal"; extra?: boolean; extraCode?: string; renew?: boolean; driverFee?: string[]; planCents?: number; sharePct?: number }[]>().notNull(),
  totalCents: integer("total_cents").notNull(),
  checkoutUrl: text("checkout_url"),
  checkoutData: jsonb("checkout_data"),
  transactionNsu: text("transaction_nsu"),
  captureMethod: text("capture_method"),
  receiptUrl: text("receipt_url"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  trackingCode: text("tracking_code"),
  /** Quem indicou (Indique e Ganhe): motorista, escola ou pai. O pai paga o mesmo preço com ou sem código. */
  partnerId: integer("partner_id"),
  history: jsonb("history").$type<{ status: string; at: string; note?: string }[]>().notNull().default([]),
  /** Venda e envio de produto: sem uso desde 2026-12-27. */
  canal: text("canal").notNull().default("site"),
  externo: text("externo"),
  /** De onde a pessoa veio (instagram, google, indicação…), quando dá para saber. */
  origem: text("origem"),
  /** Sem uso desde 2026-12-27. */
  envio: jsonb("envio").$type<{ via: "melhorenvio" | "mercadolivre"; id: string; estado: string; servico?: string; cents?: number; protocolo?: string; em: string } | null>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("elo_orders_externo").on(t.externo)]);

/**
 * Indique e Ganhe: motoristas, escolas e pais com código próprio. Quem indica fica com sharePct% da mensalidade (sem adesão,
 * cobranças de 2026) das famílias que entraram pelo código, mês a mês. Motorista e escola recebem por Pix; o pai ganha
 * crédito no próprio plano. O motorista paga monthlyFeeCents de mensalidade pelo app, descontada dos ganhos.
 * token abre o extrato pelo link (sem login), como o link do motorista.
 */
export const partnersTable = pgTable("elo_partners", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  token: text("token").notNull(),
  kind: text("kind").notNull(),
  name: text("name").notNull(),
  company: text("company"),
  phone: text("phone").notNull().default(""),
  pixKey: text("pix_key"),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  vanId: integer("van_id").references(() => vansTable.id, { onDelete: "set null" }),
  /** Quando os ganhos foram ligados ao veículo. A mensalidade do app conta a partir do mês seguinte. */
  ligadoEm: timestamp("ligado_em", { withTimezone: true }),
  sharePct: integer("share_pct").notNull().default(50),
  /** Parceiro (escola) que trouxe este motorista: ganha uma parte da mensalidade dele enquanto estiver ativo. */
  referredById: integer("referred_by_id"),
  monthlyFeeCents: integer("monthly_fee_cents").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Acerto de um mês com o parceiro: Pix pago (ou crédito aplicado, no caso do pai). Um registro por parceiro e mês. */
export const partnerPayoutsTable = pgTable("elo_partner_payouts", {
  id: serial("id").primaryKey(),
  partnerId: integer("partner_id").notNull().references(() => partnersTable.id, { onDelete: "cascade" }),
  month: text("month").notNull(),
  cents: integer("cents").notNull(),
  note: text("note").notNull().default(""),
  /** Parte da escola sobre esta mensalidade no dia do acerto: mudar a regra depois não mexe no que já foi pago. */
  escolaPct: integer("escola_pct"),
  /** Comprovante: código da transação Pix e para quem foi, como estava no dia. A chave fica mascarada. */
  pixId: text("pix_id"),
  pixPara: text("pix_para"),
  pixChave: text("pix_chave"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("elo_partner_payouts_month").on(t.partnerId, t.month)]);

/**
 * Conta para receber do motorista (vanId), da escola ou da empresa (orgId): pessoa física ou CNPJ, endereço e chave Pix no mesmo
 * nome. Uma pessoa do ELO confere antes do primeiro Pix. Mudou o documento ou a chave, confere de novo.
 */
export const payeesTable = pgTable("elo_payees", {
  id: serial("id").primaryKey(),
  vanId: integer("van_id").unique().references(() => vansTable.id, { onDelete: "cascade" }),
  orgId: integer("org_id").unique().references(() => orgsTable.id, { onDelete: "cascade" }),
  tipo: text("tipo").$type<"pf" | "pj">().notNull(),
  doc: text("doc").notNull(),
  /** Nome completo ou razão social. */
  nome: text("nome").notNull(),
  fantasia: text("fantasia"),
  cep: text("cep").notNull(),
  rua: text("rua").notNull(),
  numero: text("numero").notNull(),
  complemento: text("complemento").notNull().default(""),
  bairro: text("bairro").notNull(),
  cidade: text("cidade").notNull(),
  uf: text("uf").notNull(),
  pixTipo: text("pix_tipo").$type<"doc" | "celular" | "email" | "aleatoria">().notNull(),
  pixKey: text("pix_key").notNull(),
  /** O que o cadastro público do CNPJ dizia no dia do envio, para quem confere. */
  receita: jsonb("receita").$type<{ situacao: string; nome: string; socios: string[] } | null>(),
  status: text("status").notNull().default("analise"),
  reason: text("reason"),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
});

/**
 * Dias em que uma criança com plano pago embarcou em cada veículo, guardados quando o perfil da criança é apagado. Sem nome nem foto:
 * é o que comprova o ganho do motorista daquele período.
 */
export const embarquesPagosTable = pgTable("elo_embarques_pagos", {
  id: serial("id").primaryKey(),
  bandCode: text("band_code").notNull(),
  vanId: integer("van_id").notNull(),
  date: date("date").notNull(),
}, (t) => [uniqueIndex("elo_embarques_pagos_dia").on(t.bandCode, t.vanId, t.date)]);

export const insertUserSchema = createInsertSchema(usersTable);
export type User = typeof usersTable.$inferSelect;
export type Child = typeof childrenTable.$inferSelect;
export type ChildDocument = typeof childDocumentsTable.$inferSelect;
export type Share = typeof sharesTable.$inferSelect;
export type AccessLog = typeof accessLogsTable.$inferSelect;
export type Notification = typeof notificationsTable.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
/**
 * Pedido de verificação de identidade, do motorista (vanId) ou do responsável (userId). Uma pessoa do ELO compara o documento
 * com a selfie. As fotos são apagadas assim que sai a decisão; ficam só o resultado e a data.
 */
export const identitiesTable = pgTable("elo_identities", {
  id: serial("id").primaryKey(),
  vanId: integer("van_id").references(() => vansTable.id, { onDelete: "cascade" }),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  docKind: text("doc_kind").notNull(),
  front: text("front"),
  back: text("back"),
  selfie: text("selfie"),
  /** Rosto ao vivo: os movimentos que o servidor sorteou e a foto de cada um. `sozinho` é quando o celular não reconheceu o rosto e a pessoa tocou no botão. */
  prova: jsonb("prova").$type<{ passos: string[]; fotos: string[]; sozinho: boolean }>(),
  /** analise, aprovado ou recusado. */
  status: text("status").notNull().default("analise"),
  reason: text("reason"),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
}, (t) => [uniqueIndex("elo_identities_van").on(t.vanId), uniqueIndex("elo_identities_user").on(t.userId)]);

/** Cadastro do veículo que o motorista envia para o ELO conferir. As fotos de documento são apagadas quando sai a decisão. */
export const vehicleChecksTable = pgTable("elo_vehicle_checks", {
  id: serial("id").primaryKey(),
  vanId: integer("van_id").notNull().references(() => vansTable.id, { onDelete: "cascade" }),
  tipo: text("tipo").$type<"van" | "carro" | "onibus">().notNull(),
  plate: text("plate").notNull(),
  model: text("model").notNull(),
  cor: text("cor").notNull(),
  ano: integer("ano").notNull(),
  lugares: integer("lugares").notNull(),
  foto: text("foto"),
  documento: text("documento"),
  autorizacao: text("autorizacao"),
  /** analise, aprovado ou recusado. */
  status: text("status").notNull().default("analise"),
  reason: text("reason"),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
}, (t) => [uniqueIndex("elo_vehicle_checks_van").on(t.vanId)]);

/**
 * Trajeto que o veículo faz: quem vai, em que dias e a hora de cada escola. Um motorista pode ter vários no mesmo dia (manhã,
 * meio-dia, tarde) e várias escolas em um só. Sem nenhum trajeto, o app leva todas as crianças na ida e na volta.
 */
export const trajetosTable = pgTable("elo_trajetos", {
  id: serial("id").primaryKey(),
  vanId: integer("van_id").notNull().references(() => vansTable.id, { onDelete: "cascade" }),
  sentido: text("sentido").$type<"ida" | "volta">().notNull(),
  /** Hora da primeira escola: põe os trajetos do dia em ordem. */
  hora: text("hora").notNull(),
  /** Entrada (ida) ou saída (volta) de cada escola, pela chave de escolaDe(). */
  horas: jsonb("horas").$type<Record<string, string>>().notNull().default({}),
  /** Dias da semana, 0 = domingo. */
  dias: jsonb("dias").$type<number[]>().notNull().default([1, 2, 3, 4, 5]),
  kids: jsonb("kids").$type<number[]>().notNull().default([]),
  /** Último dia em que foi encerrado. */
  feitoEm: date("feito_em", { mode: "string" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("elo_trajetos_van").on(t.vanId)]);

/** Dinheiro que o ELO investiu ou gastou, lançado pelo administrador. canal liga o gasto à origem das famílias. */
export const gastosTable = pgTable("elo_gastos", {
  id: serial("id").primaryKey(),
  date: text("date").notNull(),
  categoria: text("categoria").notNull(),
  canal: text("canal"),
  descricao: text("descricao").notNull().default(""),
  cents: integer("cents").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Recado do ELO para um público inteiro. */
export const recadosTable = pgTable("elo_recados", {
  id: serial("id").primaryKey(),
  publico: text("publico").$type<"familias" | "motoristas" | "escolas" | "empresas">().notNull(),
  titulo: text("titulo").notNull(),
  texto: text("texto").notNull(),
  pessoas: integer("pessoas").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Conversa de cada conta com a equipe do ELO: família, motorista, escola ou empresa. */
export const ajudaTable = pgTable("elo_ajuda", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
  vanId: integer("van_id").references(() => vansTable.id, { onDelete: "cascade" }),
  orgId: integer("org_id").references(() => orgsTable.id, { onDelete: "cascade" }),
  /** Quem escreveu: a pessoa ou a equipe do ELO. */
  de: text("de").$type<"pessoa" | "elo">().notNull(),
  texto: text("texto").notNull(),
  lidaEm: timestamp("lida_em", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("elo_ajuda_user_idx").on(t.userId), index("elo_ajuda_van_idx").on(t.vanId), index("elo_ajuda_org_idx").on(t.orgId)]);

/** Aparelho em que o app foi instalado ou aberto como app. Sem dono: só para contar. */
export const instalacoesTable = pgTable("elo_instalacoes", {
  id: serial("id").primaryKey(),
  aparelho: text("aparelho").notNull().unique(),
  app: text("app").notNull(),
  sistema: text("sistema").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- ELO Educação: tempo de tela que se libera com aula ---------- */
export type EduRegras = {
  /** Minutos de diversão até a pausa, minutos de aula para liberar e limite do dia (0 = sem limite). */
  uso: number; aula: number; limite: number;
  /** Dias (0 = domingo) e horas em que a diversão pode. */
  dias: number[]; inicio: string; fim: string;
  temas: string[];
  /** 1: já recebeu os temas da turma dos Elos (conversa e proteção). Perfil mais antigo ganha os dois uma vez. */
  turma?: number;
  /** 0: 4 a 6 anos, 1: 7 a 9, 2: 10 a 13. */
  faixa: number;
  /** Religião: histórias da Bíblia, só as aulas que a família escreveu, ou nenhuma. */
  fe?: "crista" | "nossa" | "nenhuma";
  /** Matérias e valores que os pais querem reforçar: aparecem mais vezes. */
  foco?: string[]; valores?: string[];
  /** Os pais já responderam às perguntas do começo. */
  pronto?: boolean;
  /** O que os pais mudaram: sempre aberto ou sempre fechado. O resto segue o padrão do aparelho. */
  apps: Record<string, "livre" | "diversao" | "fechado">;
};
export const eduPerfisTable = pgTable("elo_edu_perfis", {
  childId: integer("child_id").primaryKey().references(() => childrenTable.id, { onDelete: "cascade" }),
  regras: jsonb("regras").$type<EduRegras>().notNull(),
  /** Bloqueio na hora, até os pais tirarem. */
  pausado: boolean("pausado").notNull().default(false),
  extraAte: timestamp("extra_ate", { withTimezone: true }),
  /** PIN dos pais no aparelho. O celular confere sem internet, por isso o resumo vai junto com as regras. */
  pinSal: text("pin_sal"),
  pinHash: text("pin_hash"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type EduApp = { p: string; n: string; e?: boolean };
export type EduEstado = { protecao: boolean; sumiu?: boolean; motivo?: string | null; falta?: number | null; bateria?: number | null };
export const eduAparelhosTable = pgTable("elo_edu_aparelhos", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  nome: text("nome").notNull(),
  segredoHash: text("segredo_hash").notNull(),
  versao: text("versao"),
  /** Aplicativos instalados que aparecem na tela do celular. "e": essencial no padrão do aparelho. */
  apps: jsonb("apps").$type<EduApp[]>().notNull().default([]),
  estado: jsonb("estado").$type<EduEstado>().notNull().default({ protecao: false }),
  vistoEm: timestamp("visto_em", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("elo_edu_aparelhos_segredo").on(t.segredoHash), index("elo_edu_aparelhos_child").on(t.childId)]);

/** Código que liga um aparelho à criança. Vale uma vez, por 15 minutos. */
export const eduCodigosTable = pgTable("elo_edu_codigos", {
  codigo: text("codigo").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  expiraEm: timestamp("expira_em", { withTimezone: true }).notNull(),
});

export const eduUsosTable = pgTable("elo_edu_usos", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  aparelhoId: integer("aparelho_id").notNull().references(() => eduAparelhosTable.id, { onDelete: "cascade" }),
  dia: date("dia", { mode: "string" }).notNull(),
  segundos: integer("segundos").notNull().default(0),
  apps: jsonb("apps").$type<Record<string, number>>().notNull().default({}),
}, (t) => [uniqueIndex("elo_edu_usos_dia").on(t.aparelhoId, t.dia), index("elo_edu_usos_child").on(t.childId, t.dia)]);

export type EduErro = { p: string; m: string; c: string };
export const eduAulasTable = pgTable("elo_edu_aulas", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  /** Criada no aparelho: a mesma aula enviada duas vezes conta uma. */
  chave: text("chave").notNull(),
  aula: text("aula").notNull(),
  titulo: text("titulo").notNull(),
  tema: text("tema").notNull(),
  acertos: integer("acertos").notNull(),
  total: integer("total").notNull(),
  segundos: integer("segundos").notNull(),
  /** O que a criança errou de primeira: pergunta, o que marcou e a certa. */
  erros: jsonb("erros").$type<EduErro[]>().notNull().default([]),
  em: timestamp("em", { withTimezone: true }).notNull(),
}, (t) => [uniqueIndex("elo_edu_aulas_chave").on(t.childId, t.chave), index("elo_edu_aulas_em").on(t.childId, t.em)]);

/** Aulas escritas pela família: religião, valores ou o que ela quiser, do jeito dela. */
export type EduPergunta = { p: string; c: string; e: string[] };
export const eduMinhasTable = pgTable("elo_edu_minhas", {
  id: serial("id").primaryKey(),
  childId: integer("child_id").notNull().references(() => childrenTable.id, { onDelete: "cascade" }),
  tema: text("tema").notNull(),
  titulo: text("titulo").notNull(),
  texto: text("texto").notNull(),
  perguntas: jsonb("perguntas").$type<EduPergunta[]>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("elo_edu_minhas_child").on(t.childId)]);
