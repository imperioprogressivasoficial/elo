/**
 * Ícones próprios do ELO, desenhados no mesmo traço (24 px, cantos arredondados) e com versão
 * preenchida para o item ativo da barra inferior — no lugar dos ícones genéricos.
 */
type P = { size?: number; filled?: boolean; className?: string; strokeWidth?: number };

function Svg({ size = 24, className = '', strokeWidth = 1.8, children }: P & { children: React.ReactNode }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">{children}</svg>;
}

export function IconHome({ filled, ...p }: P) {
  return <Svg {...p}>{filled
    ? <><path d="M3.6 10.4 11 4.2a1.6 1.6 0 0 1 2 0l7.4 6.2c.4.3.6.8.6 1.3v7.4a1.9 1.9 0 0 1-1.9 1.9h-3.6v-5.4a1.5 1.5 0 0 0-1.5-1.5h-2a1.5 1.5 0 0 0-1.5 1.5V21H4.9A1.9 1.9 0 0 1 3 19.1v-7.4c0-.5.2-1 .6-1.3z" fill="currentColor" stroke="none" /></>
    : <><path d="M3.8 10.6 11 4.5a1.6 1.6 0 0 1 2 0l7.2 6.1c.3.3.5.7.5 1.1v7.3a1.9 1.9 0 0 1-1.9 1.9H5.2a1.9 1.9 0 0 1-1.9-1.9v-7.3c0-.4.2-.8.5-1.1z" /><path d="M9.6 20.9v-4.6c0-.8.6-1.4 1.4-1.4h2c.8 0 1.4.6 1.4 1.4v4.6" /></>}
  </Svg>;
}

/** Rastreio: alfinete de localização com o anel da pulseira. */
export function IconTrack({ filled, ...p }: P) {
  return <Svg {...p}>{filled
    ? <><path d="M12 2.6a7.4 7.4 0 0 0-7.4 7.4c0 5.4 6.2 10.9 6.5 11.1.5.4 1.3.4 1.8 0 .3-.2 6.5-5.7 6.5-11.1A7.4 7.4 0 0 0 12 2.6z" fill="currentColor" stroke="none" /><circle cx="12" cy="10" r="3" fill="#fff" stroke="none" /><circle cx="12" cy="10" r="1.3" fill="currentColor" stroke="none" /></>
    : <><path d="M12 21.2s-6.6-5.6-6.6-11.2a6.6 6.6 0 0 1 13.2 0c0 5.6-6.6 11.2-6.6 11.2z" /><circle cx="12" cy="10" r="2.6" /><circle cx="12" cy="10" r=".6" fill="currentColor" /></>}
  </Svg>;
}

export function IconHistory({ filled, ...p }: P) {
  return <Svg {...p}>{filled
    ? <><circle cx="12" cy="12" r="9.2" fill="currentColor" stroke="none" /><path d="M12 7.2V12l3.2 2" stroke="#fff" strokeWidth="2" /></>
    : <><path d="M3.6 12a8.4 8.4 0 1 0 2.5-6" /><path d="M3.4 4.2v3.6H7" /><path d="M12 7.6V12l3 1.9" /></>}
  </Svg>;
}

export function IconMenu({ filled, ...p }: P) {
  const r = filled ? { fill: 'currentColor', stroke: 'none' } : {};
  return <Svg {...p}><rect x="3.4" y="3.4" width="7.2" height="7.2" rx="2.2" {...r} /><rect x="13.4" y="3.4" width="7.2" height="7.2" rx="2.2" {...r} /><rect x="3.4" y="13.4" width="7.2" height="7.2" rx="2.2" {...r} /><rect x="13.4" y="13.4" width="7.2" height="7.2" rx="2.2" {...r} /></Svg>;
}

/** Casa: checklist da rotina (prancheta com o visto). */
export function IconCasa({ filled, ...p }: P) {
  return <Svg {...p}>{filled
    ? <><rect x="4.2" y="3.6" width="15.6" height="17.6" rx="3.4" fill="currentColor" stroke="none" /><path d="m8.4 12.4 2.5 2.5 4.9-5.2" stroke="#fff" strokeWidth="2.1" /></>
    : <><rect x="4.4" y="3.8" width="15.2" height="17.2" rx="3.2" /><path d="M9 3.8v1.1c0 .6.4 1 1 1h4c.6 0 1-.4 1-1V3.8" /><path d="m8.6 12.6 2.4 2.4 4.6-4.9" /></>}
  </Svg>;
}

/** Veículo escolar visto de frente (van ou ônibus). */
export function IconBus(p: P) {
  return <Svg {...p}><rect x="4.2" y="3.2" width="15.6" height="15" rx="3.2" /><path d="M4.2 11h15.6" /><path d="M7.2 6.4h9.6" /><circle cx="8" cy="14.6" r=".9" fill="currentColor" /><circle cx="16" cy="14.6" r=".9" fill="currentColor" /><path d="M6.8 18.2v2.2M17.2 18.2v2.2" /></Svg>;
}

export function IconSchool(p: P) {
  return <Svg {...p}><path d="M2.8 9.2 12 4.4l9.2 4.8L12 14z" /><path d="M6.4 11.2v4.6c3.3 2.6 7.9 2.6 11.2 0v-4.6" /><path d="M21.2 9.2v5.2" /></Svg>;
}

/** Passeio, excursão, saída da escola. */
export function IconTrip(p: P) {
  return <Svg {...p}><path d="M5.2 21V4" /><path d="M5.2 4.6c3-1.8 5.6 1.4 8.6.2 1.8-.7 3.2-.8 4.6-.4v8.4c-1.4-.4-2.8-.3-4.6.4-3 1.2-5.6-2-8.6-.2" /></Svg>;
}

export function IconHeart(p: P) {
  return <Svg {...p}><path d="M12 20.2s-7.8-4.6-7.8-10.2A4.4 4.4 0 0 1 12 7.4 4.4 4.4 0 0 1 19.8 10c0 5.6-7.8 10.2-7.8 10.2z" /></Svg>;
}

export function IconPeople(p: P) {
  return <Svg {...p}><circle cx="9" cy="8.4" r="3.4" /><path d="M2.8 19.6c.6-3.3 3.2-5.2 6.2-5.2s5.6 1.9 6.2 5.2" /><path d="M15.4 5.2a3.2 3.2 0 0 1 0 6.2M17.6 14.6c1.9.6 3.2 2.2 3.6 4.6" /></Svg>;
}

export function IconBell(p: P) {
  return <Svg {...p}><path d="M6 16.4V11a6 6 0 0 1 12 0v5.4l1.6 1.8H4.4z" /><path d="M10 20.6a2.2 2.2 0 0 0 4 0" /></Svg>;
}

export function IconUser(p: P) {
  return <Svg {...p}><circle cx="12" cy="8.2" r="3.8" /><path d="M4.6 20.4c.9-3.6 3.9-5.8 7.4-5.8s6.5 2.2 7.4 5.8" /></Svg>;
}

export function IconLink(p: P) {
  return <Svg {...p}><path d="M10.4 13.6a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1.2 1.2" /><path d="M13.6 10.4a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1.2-1.2" /></Svg>;
}

export function IconDoc(p: P) {
  return <Svg {...p}><path d="M6.4 3.4h7.4l4.4 4.4v11.6a1.4 1.4 0 0 1-1.4 1.4H6.4A1.4 1.4 0 0 1 5 19.4V4.8a1.4 1.4 0 0 1 1.4-1.4z" /><path d="M13.6 3.6V8h4.4M8.4 12.4h7.2M8.4 16h5" /></Svg>;
}

export function IconShield(p: P) {
  return <Svg {...p}><path d="M12 3.2 19 6v5.4c0 4.6-3 8-7 9.4-4-1.4-7-4.8-7-9.4V6z" /><path d="m9 12 2.1 2.1L15.2 10" /></Svg>;
}

/** Pulseira com QR Code, o produto. */
export function IconBand(p: P) {
  return <Svg {...p}><path d="M5 8.6c0-2.8 3.1-4.6 7-4.6s7 1.8 7 4.6v6.8c0 2.8-3.1 4.6-7 4.6s-7-1.8-7-4.6z" /><rect x="9.2" y="8.8" width="5.6" height="5.6" rx="1.2" /><path d="M11.2 10.8h.01M12.8 12.4h.01" strokeWidth="2.2" /></Svg>;
}

export type ReadKind = 'board' | 'alight' | 'school' | 'trip' | 'other';

/** Que tipo de leitura da pulseira é o registro: embarque, desembarque, escola ou passeio. */
export function readKind(title = ''): ReadKind {
  const t = title.toLowerCase();
  if (t.startsWith('embarcou')) return 'board';
  if (t.startsWith('desembarcou')) return 'alight';
  if (t.includes('passeio') || t.includes('excurs')) return 'trip';
  if (t.includes('escola') || t.includes('colégio')) return 'school';
  return 'other';
}

const KIND_STYLE: Record<ReadKind, { bg: string; Icon: (p: P) => React.ReactElement }> = {
  board: { bg: 'bg-[linear-gradient(160deg,#2ad4bd,#0f9a88)] text-white', Icon: IconBus },
  alight: { bg: 'bg-[linear-gradient(160deg,#27403e,#0b1f1e)] text-white', Icon: IconBus },
  school: { bg: 'bg-[linear-gradient(160deg,#7aa7ff,#3f6fe0)] text-white', Icon: IconSchool },
  trip: { bg: 'bg-[linear-gradient(160deg,#ffb067,#f26b3a)] text-white', Icon: IconTrip },
  other: { bg: 'bg-foreground/[.06] text-foreground/70', Icon: IconBand },
};

export function ReadIcon({ title, size = 40 }: { title?: string; size?: number }) {
  const { bg, Icon } = KIND_STYLE[readKind(title)];
  return <span className={`grid shrink-0 place-items-center rounded-full shadow-[inset_0_1px_0_rgba(255,255,255,.25)] ${bg}`} style={{ width: size, height: size }}><Icon size={Math.round(size * 0.5)} strokeWidth={2} /></span>;
}

/** Título do registro como frase: "Sofia chegou ao passeio". */
export function readSentence(name: string, title = '') {
  return `${name} ${title.charAt(0).toLowerCase()}${title.slice(1)}`.trim();
}
