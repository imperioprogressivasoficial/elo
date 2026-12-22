import { useRef, useState } from 'react';
import { FileText, Upload, Trash2, Bus, School, X, ExternalLink } from 'lucide-react';
import { api } from '@/trajeto';
import { SO_TRANSPORTE } from '@/foco';
import { Card, SectionTitle, Button } from '@/components/elo-ui';

/** Documento como a API devolve; os campos de transporte e escola vêm da rota nova. */
export type Doc = { id: number; name: string; contentType: string; size: number; url: string; createdAt: string | Date; forTransport?: boolean; forSchool?: boolean };
export type SharedDoc = { id: number; name: string; contentType: string; createdAt: string | Date; url?: string };

function kind(contentType: string) {
  if (contentType.includes('pdf')) return 'PDF';
  if (contentType.startsWith('image/')) return 'Imagem';
  return 'Arquivo';
}

async function upload(file: File): Promise<string> {
  const metadata = { name: file.name, size: file.size, contentType: file.type || 'application/octet-stream' };
  const prepared = await fetch('/api/storage/uploads/request-url', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(metadata) });
  if (!prepared.ok) throw new Error('Não foi possível preparar o envio');
  const { uploadURL, objectPath } = await prepared.json() as { uploadURL: string; objectPath: string };
  const sent = await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': metadata.contentType }, body: file });
  if (!sent.ok) throw new Error('Não foi possível enviar o arquivo');
  return objectPath;
}

function Toggle({ on, label, icon: Icon, onClick, testId }: { on: boolean; label: string; icon: React.ElementType; onClick: () => void; testId: string }) {
  return <button type="button" onClick={onClick} aria-pressed={on} data-testid={testId}
    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${on ? 'bg-[#0b1f1e] text-white dark:bg-[#4fe0c9] dark:text-[#0b1f1e]' : 'bg-muted text-muted-foreground'}`}>
    <Icon size={13} />{label}
  </button>;
}

/** Documentos da criança. Os pais decidem, um a um, se o transporte e a escola podem abrir. */
export function ChildDocs({ childId, documents, onChanged }: { childId: number; documents: Doc[]; onChanged: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [forTransport, setForTransport] = useState(true);
  const [forSchool, setForSchool] = useState(!SO_TRANSPORTE);

  const send = async () => {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const objectPath = await upload(file);
      await api(`/children/${childId}/documents`, { method: 'POST', body: JSON.stringify({ name: name.trim() || file.name, objectPath, contentType: file.type || 'application/octet-stream', size: file.size, forTransport, forSchool }) });
      setFile(null); setName(''); if (input.current) input.current.value = '';
      onChanged();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const flip = async (doc: Doc, field: 'forTransport' | 'forSchool') => {
    try { await api(`/children/${childId}/documents/${doc.id}`, { method: 'PATCH', body: JSON.stringify({ [field]: !doc[field] }) }); onChanged(); }
    catch (e) { setError((e as Error).message); }
  };
  const remove = async (doc: Doc) => {
    if (!confirm(`Remover ${doc.name}?`)) return;
    try { await fetch(`/api/children/${childId}/documents/${doc.id}`, { method: 'DELETE', credentials: 'include' }); onChanged(); }
    catch (e) { setError((e as Error).message); }
  };

  return <Card className="mt-6">
    <SectionTitle title="Documentos" action={<Button variant="ghost" className="px-2" onClick={() => input.current?.click()} data-testid="button-add-document"><Upload size={16} /> Adicionar</Button>} />
    <p className="-mt-1 mb-4 text-sm text-muted-foreground">Liberação do colégio, autorização de saída, carteirinha. {SO_TRANSPORTE ? 'Você escolhe quais o motorista pode abrir.' : 'Você escolhe quem pode abrir cada um.'}</p>
    <input ref={input} type="file" accept="application/pdf,image/*" className="hidden" onChange={e => { const f = e.target.files?.[0] || null; setFile(f); if (f && !name) setName(f.name.replace(/\.[a-z0-9]+$/i, '')); }} data-testid="input-document-file" />
    {file && <div className="mb-4 space-y-3 rounded-2xl bg-muted/60 p-4">
      <label className="block"><span className="mb-1.5 block text-xs font-semibold text-foreground/75">Nome do documento</span>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Liberação do colégio" className="w-full rounded-xl border border-input bg-background px-3.5 py-3 text-sm outline-none focus:border-primary" data-testid="input-document-name" /></label>
      <div><p className="mb-2 text-xs font-semibold text-foreground/75">Quem mais pode abrir</p>
        <div className="flex flex-wrap gap-2"><Toggle on={forTransport} label="Transporte" icon={Bus} onClick={() => setForTransport(v => !v)} testId="toggle-new-transport" />{!SO_TRANSPORTE && <Toggle on={forSchool} label="Escola" icon={School} onClick={() => setForSchool(v => !v)} testId="toggle-new-school" />}</div></div>
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => { setFile(null); if (input.current) input.current.value = ''; }}>Cancelar</Button><Button onClick={send} disabled={busy} data-testid="button-save-document">{busy ? 'Enviando…' : 'Salvar'}</Button></div>
    </div>}
    {error && <p className="mb-3 text-sm font-semibold text-destructive">{error}</p>}
    {documents.length ? <div className="space-y-2.5">{documents.map(doc => <div key={doc.id} className="rounded-2xl border border-border/70 p-3.5" data-testid={`document-${doc.id}`}>
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#e9f8f6] text-[#1b8a80] dark:bg-[#12302d] dark:text-[#4fe0c9]"><FileText size={19} /></span>
        <a href={doc.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1"><strong className="block truncate text-[15px]">{doc.name}</strong><span className="text-xs text-muted-foreground">{kind(doc.contentType)}</span></a>
        <button onClick={() => remove(doc)} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted" aria-label={`Remover ${doc.name}`}><Trash2 size={16} /></button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2"><Toggle on={!!doc.forTransport} label="Transporte vê" icon={Bus} onClick={() => flip(doc, 'forTransport')} testId={`toggle-transport-${doc.id}`} />{!SO_TRANSPORTE && <Toggle on={!!doc.forSchool} label="Escola vê" icon={School} onClick={() => flip(doc, 'forSchool')} testId={`toggle-school-${doc.id}`} />}</div>
    </div>)}</div> : !file && <p className="text-sm text-muted-foreground">Nenhum documento ainda.</p>}
  </Card>;
}

/** Folha com os documentos que os pais liberaram (motorista ou escola). */
export function DocsSheet({ title, docs, onClose }: { title: string; docs: SharedDoc[]; onClose: () => void }) {
  return <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 sm:items-center" onClick={onClose}>
    <div className="w-full max-w-md rounded-t-[28px] bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-[28px]" onClick={e => e.stopPropagation()}>
      <div className="mb-4 flex items-center justify-between"><div><p className="text-xs font-semibold text-muted-foreground">Documentos liberados pelos pais</p><h3 className="text-[20px] font-bold">{title}</h3></div><button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-muted" aria-label="Fechar"><X size={17} /></button></div>
      <div className="space-y-2">{docs.map(doc => <a key={doc.id} href={doc.url} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-2xl bg-muted/60 p-3.5" data-testid={`shared-doc-${doc.id}`}>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#e9f8f6] text-[#1b8a80] dark:bg-[#12302d] dark:text-[#4fe0c9]"><FileText size={18} /></span>
        <span className="min-w-0 flex-1"><strong className="block truncate text-[15px]">{doc.name}</strong><span className="text-xs text-muted-foreground">{kind(doc.contentType)}</span></span>
        <ExternalLink size={16} className="text-muted-foreground" />
      </a>)}</div>
    </div>
  </div>;
}
