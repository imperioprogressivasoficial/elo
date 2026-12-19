import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PKPass } from "passkit-generator";

/**
 * Cartão da criança na Carteira do celular dos pais (Apple Wallet e Google Carteira).
 * As chaves ficam só nas variáveis de ambiente do servidor, nunca no repositório:
 *   Apple:  APPLE_PASS_TYPE_ID, APPLE_TEAM_ID, APPLE_PASS_CERT, APPLE_PASS_KEY, APPLE_PASS_KEY_PASSPHRASE, APPLE_WWDR_CERT (PEM)
 *   Google: GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_SA_EMAIL, GOOGLE_WALLET_SA_KEY (PEM)
 */
const pem = (v?: string) => (v ? v.replace(/\\n/g, "\n") : "");

export function walletStatus() {
  const e = process.env;
  return {
    apple: Boolean(e.APPLE_PASS_TYPE_ID && e.APPLE_TEAM_ID && e.APPLE_PASS_CERT && e.APPLE_PASS_KEY && e.APPLE_WWDR_CERT),
    google: Boolean(e.GOOGLE_WALLET_ISSUER_ID && e.GOOGLE_WALLET_SA_EMAIL && e.GOOGLE_WALLET_SA_KEY),
  };
}

export type CardData = { childId: number; name: string; code: string; color: string; url: string; people: string[]; appUrl: string };

const b64url = (b: Buffer | string) => Buffer.from(b).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");

/** Link "Salvar no Google Carteira": JWT assinado com a conta de serviço, sem chamada de API. */
export function googleSaveUrl(card: CardData) {
  const e = process.env;
  const issuer = e.GOOGLE_WALLET_ISSUER_ID!;
  const classId = `${issuer}.elo_crianca`;
  const text = (value: string) => ({ defaultValue: { language: "pt-BR", value } });
  const claims = {
    iss: e.GOOGLE_WALLET_SA_EMAIL,
    aud: "google",
    typ: "savetowallet",
    iat: Math.floor(Date.now() / 1000),
    origins: [card.appUrl],
    payload: {
      genericClasses: [{ id: classId }],
      genericObjects: [{
        id: `${issuer}.crianca_${card.childId}_${card.code}`,
        classId,
        cardTitle: text("ELO Criança"),
        header: text(card.name),
        subheader: text("Pulseira NFC"),
        hexBackgroundColor: card.color,
        logo: { sourceUri: { uri: `${card.appUrl}/icon-512.png` } },
        barcode: { type: "QR_CODE", value: card.url, alternateText: card.code },
        textModulesData: card.people.length ? [{ id: "buscar", header: "Quem pode buscar", body: card.people.join(", ") }] : [],
      }],
    },
  };
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(claims));
  const signer = createSign("RSA-SHA256");
  signer.update(`${head}.${body}`);
  const sig = b64url(signer.sign(pem(e.GOOGLE_WALLET_SA_KEY)));
  return `https://pay.google.com/gp/v/save/${head}.${body}.${sig}`;
}

function rgb(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}

/** Arquivo .pkpass assinado para o Apple Wallet. */
export async function applePass(card: CardData, staticDir: string) {
  const e = process.env;
  const icon = await readFile(path.join(staticDir, "icon-192.png"));
  const dark = ["#1c1c1e", "#1f6fd1", "#d93a3a", "#2fa84f"].includes(card.color);
  const passJson = {
    formatVersion: 1,
    passTypeIdentifier: e.APPLE_PASS_TYPE_ID,
    teamIdentifier: e.APPLE_TEAM_ID,
    organizationName: "ELO Criança",
    description: `Cartão ELO de ${card.name}`,
    serialNumber: `crianca-${card.childId}-${card.code}`,
    logoText: "ELO Criança",
    backgroundColor: rgb(card.color),
    foregroundColor: dark ? "rgb(255, 255, 255)" : "rgb(11, 31, 30)",
    labelColor: dark ? "rgb(230, 245, 243)" : "rgb(30, 70, 66)",
    generic: {
      primaryFields: [{ key: "nome", label: "Criança", value: card.name }],
      secondaryFields: [{ key: "pulseira", label: "Pulseira", value: card.code }],
      auxiliaryFields: card.people.length ? [{ key: "buscar", label: "Quem pode buscar", value: card.people.slice(0, 3).join(", ") }] : [],
      backFields: [{ key: "sobre", label: "ELO", value: "Mostre o QR Code ao motorista ou à escola. Ele vale como a pulseira." }],
    },
    barcodes: [{ format: "PKBarcodeFormatQR", message: card.url, messageEncoding: "iso-8859-1", altText: card.code }],
  };
  const pass = new PKPass(
    { "icon.png": icon, "icon@2x.png": icon, "logo.png": icon, "logo@2x.png": icon, "pass.json": Buffer.from(JSON.stringify(passJson)) },
    { wwdr: pem(e.APPLE_WWDR_CERT), signerCert: pem(e.APPLE_PASS_CERT), signerKey: pem(e.APPLE_PASS_KEY), signerKeyPassphrase: e.APPLE_PASS_KEY_PASSPHRASE || undefined },
  );
  return pass.getAsBuffer();
}
