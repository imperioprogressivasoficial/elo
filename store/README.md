# ELO nas lojas (Google Play e App Store)

O app web já é um PWA instalável (manifesto, ícones e service worker em `artifacts/elo-crianca/public/`).
Para a Google Play ele vira uma **Trusted Web Activity (TWA)**: um app Android que abre o site em tela cheia,
sem barra do navegador, desde que o domínio prove que o app é dele pelo `/.well-known/assetlinks.json`.

São **3 apps**, todos no mesmo domínio `https://elo.imperioacademyoficial.com`. O desenho do logo é o mesmo; muda a cor:

| | Pais | Motorista | Escola |
| --- | --- | --- | --- |
| Nome | ELO Criança | ELO Motorista | ELO Escola |
| Cor do ícone | Azul Tiffany, símbolo branco | Preto, símbolo Tiffany | Rosa, símbolo branco |
| Abre em | `/` | `/motorista` | `/painel` |
| Pacote | `br.com.imperioprogressivas.elo` | `br.com.imperioprogressivas.elo.motorista` | `br.com.imperioprogressivas.elo.escola` |
| Manifesto web | `/manifest.webmanifest` | `/motorista.webmanifest` | `/escola.webmanifest` |
| Configuração Android | `store/android/` | `store/android/motorista/` | `store/android/escola/` |
| Ícone App Store (1024) | `store/ios/` | `store/ios/motorista/` | `store/ios/escola/` |
| Textos da ficha | `ficha-play-store.md` | `ficha-motorista.md` | `ficha-escola.md` |
| SHA-256 no servidor | `TWA_SHA256` | `TWA_SHA256_MOTORISTA` | `TWA_SHA256_ESCOLA` |

Cada pasta Android tem o `twa-manifest.json` e o `play-icon-512.png` daquele app. Os passos abaixo valem para os três: entre na pasta do app e repita.
A empresa de transporte também usa o ELO Escola: é o mesmo painel, e depois do login ela vê as cores do Motorista.

Os ícones saem de `node store/tools/gerar-icones.cjs`, sempre a partir da logo oficial (`artifacts/elo-crianca/public/brand/elo-simbolo.svg`). As versões antigas estão em `store/anterior/`.

## Antes de gerar o app

1. Publicar o site no domínio final, com HTTPS, e conferir que abrem:
   - `https://elo.imperioacademyoficial.com/manifest.webmanifest`
   - `https://elo.imperioacademyoficial.com/icon-512.png`
   - `https://elo.imperioacademyoficial.com/.well-known/assetlinks.json` (responde `[]` até configurar a chave)
2. Ter Node.js 18+ no computador que vai gerar o app. Na primeira vez, o Bubblewrap oferece baixar o JDK 17 e o Android SDK sozinho.

## Gerar o .aab — opção A: Bubblewrap (recomendado, usa o `twa-manifest.json` daqui)

```bash
cd store/android
npx @bubblewrap/cli update --skipVersionUpgrade   # gera o projeto Android a partir do twa-manifest.json
npx @bubblewrap/cli build                         # compila e assina: gera app-release-bundle.aab
```

- No `build`, o Bubblewrap pede a **chave de upload** (keystore) e as senhas. Se ela ainda não existir, ele oferece criar.
- O projeto Android gerado, a keystore e os arquivos `.aab`/`.apk` estão no `.gitignore` desta pasta: **não vão para o Git**.
- O arquivo para a Play Console é `app-release-bundle.aab`.

## Gerar o .aab — opção B: PWABuilder

1. Abrir https://www.pwabuilder.com, colar `https://elo.imperioacademyoficial.com` e escolher **Package for stores → Android**.
2. Em opções, usar os mesmos valores do `twa-manifest.json`: Package ID `br.com.imperioprogressivas.elo`, nome `ELO Criança`,
   launcher `ELO`, cores `#F3F8FC`, versão `1.0.0` / version code `1`, notificações ativadas, delegação de localização ativada.
3. Em **Signing key**, escolher *New* na primeira vez (ou *Use mine* com a chave de upload já existente).
4. O ZIP baixado traz o `.aab`, a keystore e um arquivo com as senhas. Guardar a keystore e as senhas fora do repositório.

## Regras que a Play Console cobra

- **minSdkVersion 24 ou mais** (já está em 24).
- **targetSdkVersion 36 ou mais**. O modelo do Bubblewrap 1.28+ já gera com 36. Se usar outra ferramenta, confira.
- **versionCode sempre maior** que o da última versão enviada. A cada nova versão, aumente `appVersionCode`
  (e `appVersionName`) no `twa-manifest.json` e rode `update` de novo (sem `--skipVersionUpgrade` ele aumenta sozinho).
- **Mesma chave de upload sempre.** Guarde a keystore e as senhas fora do repositório (gerenciador de senhas + cópia de segurança).
  Perder a chave de upload obriga a pedir troca ao suporte do Google.
- O app não usa ID de publicidade (não há a permissão `AD_ID`): na declaração do Console, responder **Não**.
- Segurança dos dados: o app coleta a **localização precisa** do celular do motorista durante o trajeto (mostrada aos pais),
  nome e dados de contato dos responsáveis e nome das crianças. Declarar de acordo com a política de privacidade.
- Público-alvo: pais e responsáveis, 18+. O app não é voltado a crianças.

## Depois do primeiro envio: tela cheia (assetlinks)

1. Na Play Console: **Configuração → Integridade do app → Assinatura de apps**.
2. Copiar a **impressão digital SHA-256** do *certificado da chave de assinatura de apps* (a chave do Google).
   Se quiser que o `.aab` de teste instalado direto também abra em tela cheia, copie também a SHA-256 da *chave de upload*.
3. No servidor, definir a variável de ambiente e reiniciar a API:

   ```bash
   TWA_SHA256="AA:BB:...:FF"             # Pais (várias separadas por vírgula)
   TWA_SHA256_MOTORISTA="AA:BB:...:FF"   # Motorista
   TWA_SHA256_ESCOLA="AA:BB:...:FF"      # Escola
   ```

4. Conferir `https://elo.imperioacademyoficial.com/.well-known/assetlinks.json` e testar em
   https://developers.google.com/digital-asset-links/tools/generator. Com o arquivo certo, o app abre sem a barra de endereço.

## App Store (iOS) — próximo passo, ainda não feito

A Apple não aceita TWA. O caminho é:

1. **Conta Apple Developer** (paga, anual) em nome da empresa, com D-U-N-S.
2. **Capacitor** como casca nativa em volta do app web (`@capacitor/ios`). O projeto iOS precisa ser compilado no **Xcode**,
   então exige um **Mac** ou um Mac na nuvem/CI (Codemagic, Bitrise, GitHub Actions com runner macOS, Ionic Appflow).
3. **Diretriz 4.2 da Apple (funcionalidade mínima):** app que só mostra um site é recusado. O ELO precisa ter valor nativo, por exemplo:
   - notificações push reais de embarque e desembarque (APNs);
   - localização nativa no app do motorista (incluindo em segundo plano, com a justificativa de uso);
   - leitura do QR Code pela câmera nativa;
   - login com Apple, se houver login com outras contas sociais.
4. Ícones: `store/ios/` (Pais), `store/ios/motorista/` e `store/ios/escola/` (já sem transparência, como a Apple exige).
5. Capturas de tela nos tamanhos de iPhone exigidos pela App Store Connect, feitas a partir das telas novas.

O Capacitor **não** foi instalado neste repositório ainda.
