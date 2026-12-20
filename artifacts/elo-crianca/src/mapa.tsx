import { useEffect, useState } from 'react';
import { MapPin, Navigation } from 'lucide-react';

/** Google Maps sem chave: o mapa embutido, o link que abre o app do Maps e a rota até o ponto. */
export const gmapsEmbed = (lat: number, lng: number) => `https://maps.google.com/maps?q=${lat},${lng}&z=17&hl=pt-BR&output=embed`;
export const gmapsOpen = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
export const gmapsRoute = (lat: number, lng: number) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;

/** Distância em metros entre dois pontos. */
export function meters(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

/** O mapa só recarrega quando a pessoa andou de verdade (mais de 15 m), para não piscar a cada atualização. */
function useSteady(lat: number | null, lng: number | null) {
  const [p, setP] = useState(lat !== null && lng !== null ? { lat, lng } : null);
  useEffect(() => {
    if (lat === null || lng === null) return;
    setP(cur => (!cur || meters(cur, { lat, lng }) > 15 ? { lat, lng } : cur));
  }, [lat, lng]);
  return p;
}

/** "agora", "há 40 s", "há 3 min". Atualiza sozinho. */
export function useAgo(iso: string | null | undefined) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 5000); return () => clearInterval(t); }, []);
  if (!iso) return { text: '', live: false };
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  const text = s < 10 ? 'agora' : s < 60 ? `há ${s} s` : s < 3600 ? `há ${Math.round(s / 60)} min` : `há ${Math.round(s / 3600)} h`;
  return { text, live: s < 90 };
}

/** Mapa do Google com o ponto de quem está com a criança, com "ao vivo" e os botões do Maps. */
export function LiveMap({ lat, lng, accuracy, at, height = 240, dark = false, compact = false, testId = 'live-map' }: {
  lat: number | null; lng: number | null; accuracy?: number | null; at?: string | null; height?: number; dark?: boolean; compact?: boolean; testId?: string;
}) {
  const p = useSteady(lat, lng);
  const ago = useAgo(at);
  if (!p || lat === null || lng === null) return null;
  return <div className={`live-map${dark ? ' live-map-dark' : ''}${compact ? ' live-map-compact' : ''}`} data-testid={testId}>
    <div className="live-map-frame" style={{ height }}>
      <iframe title="Localização no Google Maps" src={gmapsEmbed(p.lat, p.lng)} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
      {at && <span className={`live-map-tag${ago.live ? ' is-live' : ''}`}>{ago.live && <i aria-hidden="true" />}{ago.live ? `Ao vivo · ${ago.text}` : `Atualizado ${ago.text}`}</span>}
    </div>
    <div className="live-map-bar">
      {!compact && <small>{accuracy ? `Precisão de cerca de ${Math.round(accuracy)} m` : 'Localização do celular de quem leu a pulseira'}</small>}
      <div className="live-map-btns">
        <a href={gmapsOpen(lat, lng)} target="_blank" rel="noreferrer" className="live-map-btn" data-testid={`${testId}-open`}><MapPin size={16} />Google Maps</a>
        <a href={gmapsRoute(lat, lng)} target="_blank" rel="noreferrer" className="live-map-btn live-map-go" data-testid={`${testId}-route`}><Navigation size={16} />Como chegar</a>
      </div>
    </div>
  </div>;
}
