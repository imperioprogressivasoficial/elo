/** A turma dos Elos para os pais: quem é cada um, o que ensina e as histórias, para ver antes da criança. */
import { useEffect, useRef, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Folha } from '@/folha';
import type { Regras } from '@/educacao-aprender';
import './educacao-turma.css';

const TURMA: [string, string, string, string][] = [['leo', 'Léo', 'Criativo e comunicativo', 'Expressar sentimentos'], ['malu', 'Malu', 'Carinhosa e protetora', 'Amizade e acolhimento'], ['beto', 'Beto', 'Curioso e questionador', 'Aprender e perguntar'], ['duda', 'Duda', 'Segura e determinada', 'Reconhecer erros e limites'], ['cica', 'Ciça', 'Inventiva e corajosa', 'Curiosidade e pensamento crítico'], ['rafa', 'Rafa', 'Alegre e empática', 'Respeito e gentileza'], ['dani', 'Dani', 'Corajosa e persistente', 'Enfrentar dificuldades'], ['lia', 'Lia', 'Sonhadora e inspiradora', 'Confiança e autoestima'], ['theo', 'Theo', 'Organizado e responsável', 'Decisões conscientes'], ['gabi', 'Gabi', 'Exploradora e inclusiva', 'Conhecer o mundo e respeitar diferenças']];
/** A apresentação de cada um, gravada em /edu/som (código de store/tools/aulas/grava.py). */
const VOZ: Record<string, string> = {'leo': '1971af5b593bc9', 'malu': '638e228fc02af', 'beto': 'de994b8cddaa', 'duda': 'd11531fb12dd0', 'cica': '1da53f1f622f7a', 'rafa': '4dfdec3611886', 'dani': '152b7d73f18422', 'lia': '100e836ec9175e', 'theo': '17c0e447d4a78', 'gabi': '1fa7cbb577bc57'};
type Historia = { id: string; k?: string; f: number; n: string; t: string };

export function Turma({ r, nome, onClose }: { r: Regras; nome: string; onClose: () => void }) {
  const [h, setH] = useState<Historia[]>([]); const [fala, setFala] = useState(''); const som = useRef<HTMLAudioElement | null>(null);
  const ouve = (k: string) => { som.current?.pause(); if (fala === k) return setFala(''); const a = som.current = new Audio(`/edu/som/${VOZ[k]}.m4a`), fim = () => { if (som.current === a) setFala(''); }; a.onended = a.onerror = fim; setFala(k); a.play().catch(fim); };
  useEffect(() => () => som.current?.pause(), []);
  useEffect(() => { fetch('/edu/aulas.json').then(x => x.json()).then((j: { aulas: Historia[] }) => setH(j.aulas.filter(a => a.k && a.f === r.faixa))).catch(() => undefined); }, [r.faixa]);
  return <Folha titulo="A turma dos Elos" onClose={onClose} test="f-turma">
    <p className="ed-p">Dez amigos que passam por situações do dia a dia. {nome} ajuda a decidir e vê o que acontece. Toque no personagem para ouvir a voz dele, ou em uma história para ver antes.</p>
    <div className="tur">{TURMA.map(([k, n, jeito, ensina]) => <section key={k}><button type="button" className={fala === k ? 'fala' : ''} aria-label={`Ouvir a voz: ${n}`} data-testid={`voz-${k}`} onClick={() => ouve(k)}><img src={`/edu/turma/${k}.webp`} alt="" loading="lazy" height={560} /></button><div><h4>{n}</h4><p>{jeito}</p><p><b>{ensina}</b></p></div>
      {h.filter(a => a.k === k).map(a => <a key={a.id} href={`/edu/index.html?faixa=${r.faixa}&aula=1&aula_id=${a.id}&temas=${a.t}&nome=${encodeURIComponent(nome)}`}>{a.n}<ChevronRight size={17} /></a>)}</section>)}</div>
    <p className="ed-p">As histórias de proteção falam sobre o corpo, segredos e pedir ajuda. Se quiser conversar antes, desligue Proteção e limites em Temas.</p></Folha>;
}
