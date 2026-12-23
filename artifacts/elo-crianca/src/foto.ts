/** Diminui a foto antes de enviar: foto de celular chega a ter 10 MB e trava na internet da rua. */
async function menor(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', .86)); if (!out) throw new Error(); return out;
  } finally { URL.revokeObjectURL(url); }
}
/** Envia uma foto e devolve o endereço dela no ELO. */
export async function enviarFoto(file: File): Promise<string> {
  const blob = await menor(file).catch(() => { throw new Error('Não deu para abrir essa foto. Escolha outra.'); });
  const r = await fetch('/api/storage/uploads/request-url', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'foto.jpg', size: blob.size, contentType: 'image/jpeg' }) });
  if (!r.ok) throw new Error('Não foi possível enviar a foto');
  const { uploadURL, objectPath } = await r.json() as { uploadURL: string; objectPath: string };
  if (!(await fetch(uploadURL, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob })).ok) throw new Error('Não foi possível enviar a foto');
  return objectPath;
}
