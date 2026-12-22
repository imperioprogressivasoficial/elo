const DAY = 86_400_000;
const PERIODS: Record<string, { days: number; step: "dia" | "semana" | "mes" }> = { "30": { days: 30, step: "dia" }, "90": { days: 91, step: "semana" }, "365": { days: 365, step: "mes" } };
/** Datas de calendário tratadas em UTC para o dia nunca escorregar com o fuso. */
export const plusDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** Divide o período em dias, semanas ou meses. `before` é o começo do período anterior, do mesmo tamanho. */
export function period(dias: unknown, today: string) {
  const { days, step } = PERIODS[String(dias)] ?? PERIODS["30"];
  const starts: string[] = [];
  if (step === "mes") { const [y, m] = today.split("-").map(Number); for (let i = 11; i >= 0; i--) starts.push(new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 10)); }
  else { const size = step === "dia" ? 1 : 7, n = Math.round(days / size); for (let i = n - 1; i >= 0; i--) starts.push(plusDays(today, -(i + 1) * size + 1)); }
  const from = starts[0], span = Math.round((Date.parse(today) - Date.parse(from)) / DAY) + 1;
  const slot = (date: string) => { let i = starts.length - 1; while (i >= 0 && starts[i] > date) i--; return i; };
  return { step, starts, from, to: today, before: plusDays(from, -span), slot };
}
