# ELO nas lojas (Google Play e App Store)

São **4 apps** com o mesmo desenho de logo e cores diferentes. Os três da tabela têm o site por dentro (`https://elo.imperioacademyoficial.com`). O quarto é o **ELO Educação** (amarelo, `…elo.educacao`, módulo `android/educacao`): no celular dos pais abre a conta em `/educacao`; no da criança, conta o tempo, bloqueia e dá as aulas. Ficha em `ficha-educacao.md`. Todos são instalados só pelas lojas:

| | Pais | Motorista | Escola |
| --- | --- | --- | --- |
| Nome | ELO Criança | ELO Motorista | ELO Escola |
| Cor do ícone | Azul Tiffany, símbolo branco | Preto, símbolo Tiffany | Rosa, símbolo branco |
| Abre em | `/` | `/motorista` | `/painel` |
| Pacote nas duas lojas | `br.com.imperioprogressivas.elo` | `…elo.motorista` | `…elo.escola` |
| Cartão da viagem na tela bloqueada | Sim | Sim | Não tem viagem própria |
| Widget na tela inicial | Onde o filho está; em viagem, a hora e o veículo | Próximo trajeto; em viagem, a parada | Quantos chegaram e os transportes |
| GPS com a tela apagada | Não usa | Só durante o trajeto | Não usa |
| Textos da ficha | `ficha-play-store.md` | `ficha-motorista.md` | `ficha-escola.md` |
| SHA-256 no servidor | `TWA_SHA256` | `TWA_SHA256_MOTORISTA` | `TWA_SHA256_ESCOLA` |

O site atualiza os três apps na hora. Versão nova na loja só é preciso quando muda algo nas pastas `android/` ou `ios/`.

## O cartão da viagem

O servidor (`artifacts/api-server/src/lib/cartao.ts`) manda a mesma situação para todos, e cada celular desenha:

- **Android 16 ou mais novo:** atualização ao vivo do próprio sistema, com o veículo andando na barra e a hora ao lado do relógio.
- **Android 7 a 15:** a imagem grande, desenhada no celular (`Desenho.kt`, igual a `artifacts/elo-crianca/public/cartao.js`).
- **iPhone:** Atividade ao Vivo na tela bloqueada e na Ilha Dinâmica. O servidor abre sozinho a partir do iOS 17.2.

O site conversa com os apps por `artifacts/elo-crianca/src/app-loja.ts`. No Android o app entrega o endereço do cartão depois do `#`; no iPhone, pela ponte `elo`.

## O widget da tela inicial

O celular pergunta ao servidor (`POST /api/widget`, em `artifacts/api-server/src/routes/widget.ts`) e desenha. Não precisa da chave do Firebase nem da Apple: o site liga o celular à conta quando a pessoa entra no app, e o segredo do aparelho prova quem é.

- **Android:** um widget só, que estica de 2 x 2 até a tela toda (`Widget.kt` e `DesenhoWidget.kt`). Renova a cada 3 minutos em viagem e a cada 15 fora dela, só com a tela acesa; com o Firebase ligado, renova também a cada aviso da viagem.
- **iPhone:** pequeno, médio, grande e tela bloqueada (`Cartao/WidgetDoElo.swift`). Quem decide a hora exata de renovar é o iOS, a partir de 5 minutos em viagem.
- A hora ao lado da setinha diz de quando é o que está escrito. Sem sinal por 20 minutos, a previsão sai e fica o último acontecimento.
- Imagens da galeria do Android: `previa.webp` em cada app, tiradas do próprio desenho com dados de exemplo.
- **Movimento no Android:** no widget, o veículo tem as rodas girando (seis fotos, `res/drawable-nodpi`), anda até o ponto novo quando a posição muda e uma onda marca a próxima parada. O que não mudou não pisca. No aviso do Android 12 a 15, `Movimento.kt` monta um WebP animado; o sistema só anima com o aviso aberto. No Android 16 quem anima é a barra do próprio sistema. No navegador o aviso é uma imagem parada, trocada a cada atualização.
- **Movimento no iPhone:** a Apple só anima a troca de um estado para outro, por até 2 segundos: o veículo anda até o ponto novo e os números giram. Não existe animação contínua em widget nem em cartão da tela bloqueada.

## Android (`store/android`)

Projeto Kotlin único, com um sabor para cada app. Precisa de JDK 17+ e do Android SDK 36.

```bash
cd store/android
./gradlew testPaisDebugUnitTest        # confere o cartão
./gradlew assembleDebug                # três .apk para instalar e testar
./gradlew bundleRelease                # quatro .aab para a Play Console, em app/ e educacao/build/outputs/bundle/
```

1. **Firebase:** criar um projeto, cadastrar os 3 pacotes e baixar **um** `google-services.json` para `store/android/app/`. Sem ele o app abre, mas não recebe o cartão.
2. **Servidor:** no Firebase, Configurações → Contas de serviço → gerar chave. Enviar o `.json` em `/admin` → Ajustes → Apps das lojas.
3. **Chave de upload:** criar a keystore e o arquivo `keystore.properties` com `storeFile`, `storePassword`, `keyAlias` e `keyPassword`. Nada disso vai para o Git. Perder a chave obriga a pedir troca ao Google.
4. **Tela cheia:** depois do primeiro envio, copiar a SHA-256 em Play Console → Integridade do app → Assinatura e colar em `/admin` → Ajustes → Apps das lojas → Tela cheia no Android. Conferir em `/.well-known/assetlinks.json`. Sem isso o app abre com a barra de endereço.
5. A cada envio, aumentar `versionCode` em `app/build.gradle.kts`.

Na Play Console, o app **Motorista** declara o serviço em primeiro plano do tipo localização: "mostra aos pais onde está o transporte durante o trajeto, iniciado pelo motorista". Nenhum app usa ID de publicidade.

## iPhone (`store/ios`)

Projeto Swift com 4 apps e 3 extensões (widget e cartão da viagem; a da Escola só tem o widget). O Xcode só roda em Mac (próprio, alugado na nuvem ou serviço de compilação).

```bash
brew install xcodegen
cd store/ios && xcodegen && open Elo.xcodeproj
```

1. **Conta Apple Developer** da empresa. Colocar o Team ID em `DEVELOPMENT_TEAM` no `project.yml`.
2. Criar os 4 identificadores e os 4 grupos (`group.br.com.imperioprogressivas.elo`, `….elo.motorista`, `….elo.escola` e `….elo.educacao`), com Push Notifications e Associated Domains.
3. **Chave APNs:** Keys → Apple Push Notifications → baixar o `.p8`. Enviar em `/admin` → Ajustes → Apps das lojas, com o Key ID e o Team ID.
4. Testar em iPhone de verdade: o simulador não recebe o cartão pela Apple.
5. Para a revisão, o app tem o que a Apple cobra de um app nativo (diretriz 4.2): cartão na tela bloqueada, avisos e GPS próprio. O **ELO Escola** tem menos recursos nativos e é o que corre mais risco de recusa.

O **ELO Educação** no iPhone é, por enquanto, só o lado dos pais. O bloqueio no iPhone da criança precisa da autorização *Family Controls (Distribution)*, pedida pelo dono da conta em https://developer.apple.com/contact/request/family-controls-distribution, e de uma parte do app que ainda não existe.

Quando o login com Google for ligado, ele precisa abrir fora da tela do app no iPhone: o Google recusa login dentro de WebView.

## O que ainda falta testar em aparelho

O cartão nativo e o widget foram conferidos por teste automático no Android, e o código do iPhone só teve a escrita conferida, sem compilar. Falta: Android 16 e Android mais antigo de verdade, iPhone, envio real pelo Firebase e pela Apple, e GPS com a tela apagada na rua.

## Ícones

`node store/tools/gerar-icones.cjs "$PWD"` e `node store/tools/gerar-android.cjs "$PWD"`, sempre a partir da logo oficial (`artifacts/elo-crianca/public/brand/elo-simbolo.svg`). As versões antigas e a configuração do Bubblewrap estão em `store/anterior/`.

## ELO Educação (Android, no aparelho da criança)

É um quarto app, separado dos três, em `android/educacao`. Pacote `br.com.imperioprogressivas.elo.educacao`, ícone amarelo com símbolo escuro.

- **Como funciona:** o serviço de acessibilidade (`Guarda.kt`) recebe só o nome do aplicativo aberto. `Motor.kt` faz a conta do tempo no próprio aparelho, sem internet. `Tela.kt` mostra as telas e as aulas de `artifacts/elo-crianca/public/edu`, que vão dentro do app. `Rede.kt` leva o uso e as aulas e traz as regras (`/api/edu/aparelho/sync`).
- **Compilar e testar:** `./gradlew :educacao:testDebugUnitTest :educacao:assembleRelease`. Para apontar a um servidor local: `-Psite=http://10.0.2.2:8081`.
- **Aulas:** texto em `tools/aulas/aulas.py`, que gera `public/edu/aulas.json` (leitura e perguntas, 3 idades, 12 temas) e `exercicios.js` (matemática, português, inglês e lógica, criados na hora).
- **Na Play Store:** a acessibilidade exige a declaração de uso no Console, um vídeo mostrando o fluxo e a ficha dizendo que é um app de controle dos pais. A tela de consentimento já existe no app.
- **iPhone:** depende da autorização Family Controls, que se pede à Apple com a conta de desenvolvedor, e de compilar em um Mac. Ainda não existe.
