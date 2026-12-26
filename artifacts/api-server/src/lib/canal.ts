const CANAL: Record<string, string> = { ig: "instagram", instagram: "instagram", fb: "facebook", facebook: "facebook", meta: "facebook", google: "google", tiktok: "tiktok", youtube: "youtube", whatsapp: "whatsapp", wa: "whatsapp", mercadolivre: "mercadolivre", indicacao: "indicacao", direto: "direto" };
/** Nome único de cada canal, venha de link marcado ou do site de onde a pessoa chegou. */
export function canalDe(v: unknown) {
  const s = String(v ?? "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40); if (!s) return null;
  return CANAL[s] ?? Object.entries(CANAL).find(([k]) => k.length > 3 && s.includes(k))?.[1] ?? s;
}
