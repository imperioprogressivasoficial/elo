# ELO Educação na Play Store: passo a passo

Arquivo para enviar: `elo-educacao.aab` (versão 0.3.1, código 4). Textos em `ficha-educacao.md`, imagens em `imagens-educacao/`.

## Dia 1: teste interno

1. **Criar o app.** Nome `ELO Educação: tela vira aula`, português do Brasil, App, Gratuito.
2. **Teste interno → Criar versão.** Enviar `elo-educacao.aab`. Aceitar a assinatura pelo Google Play.
3. **Testadores.** Criar uma lista com os e-mails do Google de quem vai testar (até 100). Copiar o link de convite.
4. **SHA-256.** Integridade do app → Assinatura de apps → copiar o SHA-256 da *chave de assinatura do app*. Colar em `/admin` → Ajustes → Apps das lojas → Tela cheia no Android → ELO Educação.
5. **Instalar nos dois celulares** pelo link do convite. No seu, escolher "É meu". No da criança, "É da criança".

## Dia 2: enviar para revisão

6. **Vídeo da acessibilidade.** Gravar a tela do celular da criança, sem cortes, e pôr no YouTube como não listado:
   1. abrir o ELO Educação;
   2. mostrar inteira a tela "Falta ligar o bloqueio";
   3. tocar em **Agora não** e depois em **Ligar**, para a tela voltar;
   4. tocar em **Concordo, ligar o bloqueio** e ligar a chave do ELO Educação;
   5. abrir um aplicativo e, no outro celular, tocar em **Bloquear agora**, até a tela do ELO aparecer.
7. **Conteúdo do app.** Respostas abaixo.
8. **Ficha da loja.** Colar os textos e subir as imagens.
9. **Produção.** Escolher o Brasil, promover a versão do teste interno e enviar para revisão.

A revisão é do Google e costuma levar até 7 dias. App que usa acessibilidade pode demorar mais.

## Respostas prontas

| Pergunta | Resposta |
| --- | --- |
| Política de privacidade | `https://elo.imperioacademyoficial.com/privacidade` |
| Excluir conta | `https://elo.imperioacademyoficial.com/excluir-conta` |
| Anúncios | Não tem |
| ID de publicidade | Não usa |
| Categoria | Educação |
| App do governo, finanças, saúde, notícias | Não |
| Uso da acessibilidade | Funcionalidade do app. É ferramenta de acessibilidade? **Não** |

**Por que usa a acessibilidade (colar):**

```
O ELO Educação é um aplicativo de controle dos pais. O serviço de acessibilidade informa qual aplicativo está aberto no aparelho da criança, para contar o tempo de uso definido pelos pais e abrir a tela de aula quando esse tempo acaba. O app usa apenas o nome do aplicativo aberto. Ele não lê textos, mensagens, senhas nem o conteúdo da tela. O responsável vê a explicação dentro do app e autoriza antes de o serviço ser ligado.
```

**Acesso ao app (colar em Detalhes do login; a senha é digitada por você):**

```
O app tem dois lados. Lado dos pais: na primeira tela, toque em "É meu, sou o responsável" e entre com a conta de teste. Lado da criança: em outro aparelho, toque em "É da criança" e digite o código que aparece na conta dos pais em "Ligar o celular" (ou "Ligar outro aparelho"). A conta dos pais também abre em https://elo.imperioacademyoficial.com/educacao em qualquer navegador.
```

**Segurança dos dados**

| Dado | Coleta | Para quê | Obrigatório |
| --- | --- | --- | --- |
| Nome, e-mail e telefone do responsável | Sim | Conta | Sim |
| Aplicativos instalados | Sim | Funcionamento | Sim |
| Interações no app (tempo de uso, aulas e acertos) | Sim | Funcionamento | Sim |
| Nome e nascimento da criança | Sim | Escolher as aulas | Sim |

Nada é vendido nem compartilhado com terceiros. Os dados vão com criptografia, e a pessoa pode pedir a exclusão.

## iPhone

1. **Pedir hoje a autorização** *Family Controls (Distribution)*: https://developer.apple.com/contact/request/family-controls-distribution. Só o dono da conta consegue. Sem ela a Apple não deixa nenhum app bloquear outros.
2. O lado dos pais já tem projeto em `store/ios` (alvo `EloEducacao`). Falta compilar em um Mac.
3. O bloqueio no iPhone da criança é uma parte nova do app, a fazer depois da autorização.
