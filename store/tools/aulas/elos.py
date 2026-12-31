# Histórias da turma dos Elos. O personagem vive a situação e a criança decide junto; ninguém dá sermão.
# s(quem, faixa, tema, valor ou '', título, cenas, perguntas). Cena: (quem fala ou '' para o narrador, texto).
# Escolha: ('?', pergunta, (opção boa, o que acontece), (outra opção, o que acontece)). Pergunta: (texto, certa, errada, errada, porquê).
# Proteção: nunca pergunta sobre a vida da criança, nunca assusta, sempre termina em contar para um adulto de confiança.
H=[]
def s(k,f,t,v,n,c,*q): H.append(dict(t=t,f=f,n=n,k=k,**({'v':v} if v else {}),c=[dict(e=x[1],o=[list(x[2]),list(x[3])]) if x[0]=='?' else dict(k=x[0],f=x[1]) if x[0] else x[1] for x in c],q=[dict(p=x[0],r=list(x[1:4]),e=x[4]) for x in q]))

# ---------- Léo, o lápis: dizer o que sente
s('leo',0,'conversa','','O dia cinza do Léo',[
 ('','Hoje o Léo só quer desenhar com a cor cinza.'),('malu','Léo, cadê o amarelo? Você adora amarelo!'),('leo','Hoje estou esquisito por dentro.'),
 ('?','O que o Léo pode fazer?',('Contar o que sente','O Léo disse: estou triste, perdi meu desenho. A Malu deu um abraço e os dois procuraram juntos.'),('Ficar quieto no canto','O Léo ficou quieto. A Malu não sabia como ajudar. Aí ele respirou e contou: estou triste.')),
 ('leo','Eba! Quando eu falei, ficou mais leve.')],
 ('Como o Léo estava?','Triste','Com fome','Com sono','Ele perdeu o desenho e ficou triste.'),('O que ajudou o Léo?','Contar o que sentia','Esconder','Correr','Quando a gente conta, alguém pode ajudar.'),('Quem ajudou?','A Malu','O cachorro','Ninguém','A Malu ouviu e procurou com ele.'))
s('leo',1,'conversa','','O Léo quase explodiu',[
 ('','O Léo passou a tarde inteira em um desenho. O Theo esbarrou no copo e a água caiu em cima.'),('theo','Ops! Foi sem querer.'),('leo','Meu rosto está quente. Minha mão fechou sozinha!'),
 ('?','O que o Léo faz agora?',('Respirar e dizer o que sente','Ele respirou três vezes e falou: fiquei com raiva, porque eu demorei muito nisso. O Theo pediu desculpa e buscou papel novo.'),('Rasgar o caderno do Theo','O Theo chorou, e agora eram dois trabalhos estragados. O Léo viu que a raiva tinha decidido por ele. Pediu desculpa e contou o que sentiu.')),
 ('leo','Raiva não é feia. Feio é o que ela me manda fazer se eu não paro.'),('theo','Quando você falou, eu entendi. Vamos fazer outro, com uma ilha de água no meio?')],
 ('Quais sinais de raiva o Léo sentiu no corpo?','Rosto quente e mão fechada','Barriga cheia','Sono','O corpo avisa antes da explosão.'),('Qual frase ajuda o outro a entender?','Fiquei com raiva porque demorei nisso','Você estraga tudo','Sai daqui','Dizer o que sente e o motivo explica sem atacar.'),('Sentir raiva é errado?','Não, o que importa é o que eu faço','Sim, sempre','Só na escola','Todo sentimento é permitido. Machucar, não.'))
s('leo',2,'conversa','','"Tô de boa"',[
 ('','A turma combinou de sair no sábado. Ninguém chamou o Léo, e ele viu as fotos depois.'),('gabi','Léo, tudo bem? Você sumiu.'),('leo','Tô de boa.'),('','Ele não estava de boa.'),
 ('?','O que o Léo responde agora?',('Dizer a verdade com calma','Ele escreveu: na real, fiquei chateado de ver as fotos. Eu queria ter ido. A Gabi respondeu: cada um achou que o outro tinha chamado. Desculpa.'),('Mandar uma indireta no grupo','Ele postou "amigo de verdade não esquece". Três pessoas brigaram e ninguém entendeu o motivo. No dia seguinte, ele precisou explicar do começo.')),
 ('gabi','Obrigada por falar direto comigo. Eu não tinha como adivinhar.'),('leo','Falar deu frio na barriga por um minuto. Guardar ia durar a semana toda.')],
 ('O que "tô de boa" escondia?','Que ele estava chateado','Que ele estava ocupado','Que ele tinha viajado','Às vezes a resposta automática esconde o que sentimos.'),('Por que a indireta deu errado?','Ninguém entendeu e virou briga','Pouca gente viu','Era engraçada','Indireta deixa o outro adivinhar, e quase sempre adivinha errado.'),('Qual mensagem é mais clara?','Fiquei chateado, eu queria ter ido','Tanto faz','Vocês vão ver','Ela diz o sentimento e o motivo.'))

# ---------- Malu, a mochila: amizade
s('malu',0,'valores','amizade','Cabe mais um',[
 ('','A Malu e a Rafa brincam de casinha. A Duda chegou hoje e está olhando.'),('duda','Eu não conheço ninguém aqui.'),
 ('?','O que a Malu faz?',('Chamar a Duda para brincar','A Malu falou: vem cá, cabe mais um! A Duda virou a cozinheira da casinha.'),('Continuar sem ela','A Duda ficou sozinha, olhando para o chão. A Malu percebeu, foi até lá e disse: vem com a gente?')),
 ('malu','Na minha mochila sempre cabe mais um!'),('duda','Agora eu tenho duas amigas.')],
 ('Quem era nova?','A Duda','A Rafa','A Malu','A Duda chegou hoje.'),('O que a Malu disse?','Vem cá, cabe mais um','Vai embora','Esse é meu','Chamar é um jeito de cuidar.'),('Como a Duda ficou no fim?','Feliz','Brava','Perdida','Ela ganhou amigas.'))
s('malu',1,'valores','amizade','O lugar no lanche',[
 ('','No recreio, o Beto sentou sozinho pela terceira vez.'),('dani','Ele gosta de ficar sozinho, eu acho.'),('malu','Será? A gente nunca perguntou.'),
 ('?','Como a Malu descobre?',('Perguntar para o Beto','Ela disse: oi, quer companhia ou prefere ler um pouco? O Beto respondeu: quero companhia! Eu só não sabia como pedir.'),('Achar que está tudo bem','Passou mais um dia igual. Na saída, o Beto contou que queria sentar com a turma e tinha vergonha.')),
 ('beto','Na minha outra escola eu também demorei para fazer amigos.'),('malu','Então amanhã o lugar do meu lado é seu.')],
 ('O que a Dani achava?','Que o Beto gostava de ficar sozinho','Que o Beto tinha viajado','Que o Beto era bravo','Ela imaginou sem perguntar.'),('Como a Malu soube a verdade?','Perguntou','Adivinhou','Leu um livro','Perguntar é melhor do que supor.'),('Por que a pergunta dela foi boa?','Deixou o Beto escolher','Obrigou o Beto','Foi bem alta','Ela ofereceu companhia e respeitou se ele quisesse ler.'))
s('malu',2,'valores','amizade','Amiga da Lia ou da Ciça?',[
 ('','A Lia e a Ciça brigaram. Agora cada uma quer a Malu só para si.'),('lia','Se você é minha amiga de verdade, não fala mais com ela.'),('malu','Vem cá. Eu gosto de você, e gosto dela também.'),
 ('?','O que a Malu faz com essa pressão?',('Ficar amiga das duas sem levar recado','Ela disse: não vou escolher um lado, e também não vou levar fofoca. Se quiserem conversar, eu fico junto.'),('Falar mal da Ciça para agradar','A Lia sorriu, mas a conversa chegou na Ciça no mesmo dia. A Malu teve que pedir desculpa, e as duas ficaram desconfiadas dela.')),
 ('cica','Fiquei com ciúme e exagerei. Podemos conversar?'),('malu','Podem. E eu trouxe biscoito, que cabe na mochila.')],
 ('O que a Lia pediu?','Que a Malu parasse de falar com a Ciça','Um biscoito','Uma carona','Exigir que alguém largue um amigo é pressão, não é amizade.'),('O que a Malu recusou fazer?','Escolher um lado e levar fofoca','Ouvir as amigas','Dividir o lanche','Ela cuidou das duas amizades.'),('O que acontece quando se fala mal de alguém para agradar?','Quebra a confiança dos dois lados','Todos ficam amigos','Nada','Quem ouve também passa a desconfiar.'))

# ---------- Malu e os segredos: proteção
s('malu',0,'protecao','','Surpresa ou segredo?',[
 ('','A Malu guarda muitas coisas na mochila. Hoje ela guardou uma surpresa.'),('malu','É o bolo da Rafa! Amanhã todo mundo vai saber.'),('','Surpresa é boa. Ela acaba logo, e todo mundo fica feliz.'),
 ('','Mas um dia pediram para a Malu guardar um segredo. A barriga dela ficou apertada.'),
 ('?','O que a Malu faz com esse segredo?',('Contar para um adulto de confiança','A Malu contou para a professora. A professora disse: que bom que você me contou.'),('Guardar bem no fundo','O segredo pesou, pesou. A Malu não aguentou e contou para a professora. Aí ficou leve.')),
 ('malu','Segredo que aperta a barriga não se guarda. A gente conta!')],
 ('Como é a surpresa?','Boa, e acaba logo','Apertada','Para sempre','Na surpresa, todo mundo fica sabendo depois.'),('Segredo que aperta a barriga a gente...','conta para um adulto de confiança','guarda','joga fora','Um adulto de confiança ajuda.'),('O que a professora disse?','Que bom que você contou','Que coisa feia','Fica quieta','Quem conta fez a coisa certa.'))
s('malu',1,'protecao','','O segredo pesado',[
 ('','A Malu chegou andando devagar, como se a mochila tivesse pedras.'),('duda','Malu, o que tem aí dentro?'),('malu','Um segredo. Uma pessoa disse que, se eu contar, a culpa vai ser minha.'),('duda','Parou. Quando alguém fala isso, é aí mesmo que a gente conta.'),
 ('?','Para quem a Malu conta?',('Para um adulto em quem ela confia','Ela contou para a avó. A avó ouviu até o fim e disse: eu acredito em você, e a culpa não é sua.'),('Só para o diário','Escrever ajudou um pouco, mas o problema continuou lá. No dia seguinte, a Duda foi com ela falar com a professora.')),
 ('malu','E se o adulto não me ouvir?'),('duda','Aí a gente conta para outro. E para outro. Até alguém ajudar.')],
 ('Que segredo a gente não guarda?','O que dá medo ou aperta por dentro','O da festa surpresa','O do presente','Segredo que faz mal precisa ser contado.'),('Se disserem "a culpa vai ser sua"...','eu conto do mesmo jeito','eu fico quieto','eu peço desculpa','Quem ameaça é que está errado. A culpa não é da criança.'),('E se o primeiro adulto não ouvir?','Contar para outro','Desistir','Esperar um ano','Vale insistir até alguém ajudar.'))
s('malu',2,'protecao','','Quando a amiga conta algo sério',[
 ('','A Lia puxou a Malu para o canto do pátio.'),('lia','Vou te contar uma coisa, mas jura que não fala para ninguém.'),('malu','Eu te escuto. Só não posso jurar antes de saber. Se você estiver em perigo, eu vou buscar ajuda com você.'),('','A Lia contou que alguém mais velho estava pedindo coisas que a deixavam com medo.'),
 ('?','O que a Malu faz?',('Acreditar nela e ir junto falar com um adulto','Ela disse: acredito em você, e a culpa não é sua. Vamos agora falar com a coordenadora. As duas foram de mãos dadas.'),('Tentar resolver sozinha','A Malu pensou em enfrentar a pessoa, e viu que era perigoso e grande demais para duas meninas. Então elas procuraram a coordenadora.')),
 ('malu','Guardar esse segredo ia proteger a pessoa errada.'),('','No Brasil, o Disque 100 atende de graça, a qualquer hora. Dá para ligar sem dizer o nome. Em perigo agora, ligue 190.')],
 ('Por que a Malu não jurou guardar o segredo?','Porque, em caso de perigo, é preciso buscar ajuda','Porque ela é fofoqueira','Porque estava com pressa','Segurança vem antes de segredo.'),('Qual a melhor primeira resposta?','Acredito em você, a culpa não é sua','Você tem certeza?','Por que você deixou?','Quem conta precisa sentir que acreditam nela.'),('O que é o Disque 100?','Um telefone gratuito para pedir ajuda e denunciar','Um jogo','Um número de táxi','Ele recebe denúncias de violência, 24 horas por dia, sem precisar dizer o nome.'))

# ---------- Beto, o livro: perguntar
s('beto',0,'conversa','','O Beto e a palavra nova',[
 ('','A professora falou uma palavra grande: metamorfose.'),('beto','Meta o quê?'),('','Ninguém mais perguntou. O Beto ficou pensando se levantava a mão.'),
 ('?','O que o Beto faz?',('Levantar a mão','Ele perguntou, e a professora explicou: é quando a lagarta vira borboleta! A turma toda fez "aaah".'),('Fingir que entendeu','O Beto ficou sem saber. No recreio ele perguntou para a professora, e ela contou da lagarta que vira borboleta.')),
 ('beto','Por quê? Essa é a minha pergunta preferida!')],
 ('O que é metamorfose?','A lagarta virar borboleta','Um tipo de bolo','Um lugar','A professora explicou para a turma.'),('O que fazer quando não entendo?','Perguntar','Fingir','Chorar','Perguntar ensina.'),('Quem gosta de perguntar por quê?','O Beto','A borboleta','O vento','É a pergunta preferida dele.'))
s('beto',1,'conversa','','A pergunta boba',[
 ('','Aula de frações. O Beto não entendeu nada, e todo mundo parecia entender.'),('beto','Se eu perguntar, vão rir de mim.'),
 ('?','O que ele faz?',('Perguntar mesmo com vergonha','Ele perguntou por que o número de baixo maior deixa o pedaço menor. Três colegas disseram: eu também não sabia!'),('Copiar do vizinho','Ele copiou, e em casa não conseguiu fazer nada sozinho. No outro dia, perguntou, e a dúvida dele era a de metade da sala.')),
 ('theo','Vamos contar: uma pizza em 2, pedaço grande. Em 8, pedaço pequeno.'),('beto','Aaah! Mais gente dividindo, menos pizza para cada um.')],
 ('Por que o Beto quase não perguntou?','Medo de rirem dele','Ele já sabia','Estava com sono','A vergonha é comum, e passa depois da pergunta.'),('Qual pedaço é maior?','Uma pizza dividida em 2','Uma pizza dividida em 8','São iguais','Menos partes, pedaços maiores.'),('O que aconteceu quando ele perguntou?','Outros também tinham a dúvida','A aula acabou','Todos riram','Quase sempre mais alguém tem a mesma dúvida.'))
s('beto',2,'conversa','','Pedir ajuda não é fraqueza',[
 ('','As notas do Beto caíram, e ele escondeu a prova no fundo da gaveta.'),('beto','Todo mundo acha que eu sei tudo. Como é que eu vou dizer que não estou dando conta?'),
 ('?','Como ele resolve?',('Pedir ajuda dizendo o que precisa','Ele falou para o pai: tirei nota baixa e não entendi equação. Você me ajuda a achar alguém para explicar?'),('Esperar melhorar sozinho','Veio outra prova, mais difícil, e agora eram duas na gaveta. Ele contou para o pai, que disse: eu preferia saber da primeira.')),
 ('theo','Me manda o exercício em que você travou, e não a prova inteira. Fica mais fácil de explicar.'),('beto','Pedir ajuda também tem técnica: dizer onde travou, o que já tentou e quando a gente pode ver.')],
 ('Por que o Beto escondeu a prova?','Achava que tinha de saber tudo','Tinha perdido','Era de outra pessoa','A imagem de sabe-tudo virou um peso.'),('Qual pedido de ajuda é melhor?','Travei na equação 3, tentei assim. Pode ver comigo?','Não sei nada','Faz para mim','Diz onde travou e o que já tentou.'),('O que aconteceu quando ele esperou?','O problema cresceu','Sumiu','Virou piada','Pedir cedo custa menos.'))

# ---------- Duda, a borracha: limites do corpo
s('duda',0,'protecao','','Meu corpo é meu',[
 ('duda','Parou! Hoje eu não quero abraço.'),('','A Rafa adora abraçar. Ela parou e olhou para a Duda.'),
 ('?','O que a Rafa pode fazer?',('Dar um tchauzinho','A Rafa respondeu: tudo bem! E as duas bateram as mãos, porque a Duda quis.'),('Abraçar assim mesmo','A Duda ficou chateada. A Rafa pediu desculpa e perguntou: pode ser um tchauzinho? Podia!')),
 ('duda','Meu corpo é meu. As partes que a roupa de banho cobre são só minhas.'),('duda','Se alguém mexer e eu não gostar, eu digo não, saio de perto e conto para um adulto de confiança.')],
 ('De quem é o meu corpo?','Meu','Do vizinho','Da escola','Você decide sobre abraço e carinho.'),('Se eu não quero abraço, eu posso dizer...','não','nada','desculpa','Dizer não é permitido, até para quem a gente gosta.'),('Se alguém mexer e eu não gostar?','Digo não e conto para um adulto de confiança','Fico quieto','Dou risada','Contar é o jeito certo de se proteger.'))
s('duda',1,'protecao','','Não é não',[
 ('','Brincadeira de cócegas. Todo mundo ria. De repente, a Duda ficou séria.'),('duda','Parou. Não quero mais.'),('leo','Ah, só mais um pouquinho!'),
 ('?','O que a Duda faz?',('Repetir com voz firme e sair','Ela disse: eu falei não. E saiu de perto. O Léo entendeu e pediu desculpa. A brincadeira só é boa quando os dois querem.'),('Rir para não ficar chato','Ela riu por fora, mas por dentro não gostou. Depois falou com o Léo: quando eu digo não, é não, mesmo se eu estiver rindo.')),
 ('duda','Isso vale para todo mundo: criança, adulto, gente conhecida e até da família.'),('duda','Médico pode examinar, com alguém da minha confiança junto. Pedir segredo sobre o meu corpo, ninguém pode.')],
 ('Quando a brincadeira deve parar?','Quando alguém diz não','Quando acaba a luz','Nunca','Brincadeira boa é a que os dois querem.'),('Para quem vale o "não"?','Para qualquer pessoa, até conhecida','Só para estranhos','Só para crianças','O limite do corpo vale com todo mundo.'),('Alguém pediu segredo sobre o seu corpo. O que fazer?','Contar para um adulto de confiança','Guardar','Esquecer','Ninguém pode pedir esse tipo de segredo.'))
s('duda',2,'protecao','','A foto que pediram',[
 ('','Um perfil que a Duda conheceu no jogo é sempre legal. Hoje ele escreveu: manda uma foto sua, mas não conta para ninguém.'),('duda','Legal comigo, com pressa e pedindo segredo. Três sinais de uma vez.'),
 ('?','O que ela faz?',('Não mandar, guardar a conversa e contar','Ela não respondeu, tirou um print e mostrou para a mãe. A mãe denunciou e bloqueou o perfil com ela.'),('Mandar só uma, para ele parar','Ele pediu outra e disse que ia espalhar a primeira. A Duda contou para a mãe na hora. A mãe disse: a culpa é dele, não é sua. E resolveram juntas.')),
 ('cica','E se a pessoa já tem a foto e ameaça?'),('duda','Não paga, não manda mais nada e não apaga a conversa: ela é a prova. Conta para um adulto. Dá para denunciar no Disque 100.')],
 ('Quais eram os sinais de alerta?','Pressa e pedido de segredo','Erro de português','Perfil com cachorro','Quem quer o seu bem não pede segredo.'),('Ameaçaram espalhar uma foto. O que fazer?','Guardar a prova e contar para um adulto','Pagar','Mandar outra','Ceder faz o pedido crescer. Contar faz parar.'),('De quem é a culpa quando alguém ameaça?','De quem ameaça','De quem recebeu a ameaça','Do jogo','A vítima nunca é culpada.'))

# ---------- Duda: reconhecer o erro
s('duda',0,'valores','honestidade','Errei. Vou consertar',[
 ('','A Duda correu dentro da sala. Ploft! O vaso caiu.'),('malu','Quem derrubou a plantinha?'),
 ('?','O que a Duda diz?',('Fui eu','A Duda falou: errei, vou consertar. As duas puseram a planta em um vaso novo.'),('Foi o vento','A Malu olhou para a janela fechada. A Duda ficou vermelha e contou: fui eu. Vamos consertar?')),
 ('duda','Errar acontece. Eu conto e conserto!')],
 ('O que caiu?','O vaso','A janela','O bolo','Ele caiu quando a Duda correu.'),('O que é bom fazer quando erro?','Contar e consertar','Esconder','Culpar o vento','Assim todo mundo confia em mim.'),('Onde a planta foi parar?','Em um vaso novo','No lixo','Na rua','As duas consertaram juntas.'))
s('duda',1,'valores','honestidade','O gol que não valeu',[
 ('','Último lance do jogo. A bola bateu na mão da Duda e entrou. O juiz não viu.'),('dani','Gol! Ganhamos!'),('duda','Só eu sei que foi com a mão.'),
 ('?','O que ela faz?',('Contar para o juiz','O gol foi anulado, e o jogo acabou empatado. O outro time bateu palma para ela.'),('Comemorar','A comemoração ficou sem graça. No vestiário ela contou para a turma, e foram juntos falar com o juiz.')),
 ('dani','Eu queria ganhar. Mas ganhar assim não ia contar.'),('duda','Prefiro um empate meu do que uma vitória emprestada.')],
 ('O que só a Duda sabia?','Que a bola bateu na mão','Que ia chover','O placar','Ninguém mais tinha visto.'),('Honestidade aparece mais quando...','ninguém está vendo','tem prêmio','alguém manda','É aí que a escolha é toda sua.'),('Como o outro time reagiu?','Bateu palma','Vaiou','Foi embora','Honestidade ganha respeito.'))
s('duda',2,'valores','honestidade','Desculpa de verdade',[
 ('','A Duda repassou no grupo uma foto em que o Beto saiu engraçado. Todo mundo riu, menos ele.'),('beto','Eu te mandei aquilo porque confiava em você.'),
 ('?','Que pedido de desculpa ela faz?',('Assumir e reparar','Ela disse: eu errei em repassar sem perguntar. Já apaguei e pedi para o grupo apagar. Não vou fazer de novo.'),('"Desculpa se você se ofendeu"','O Beto respondeu: então o problema sou eu? A Duda leu de novo o que tinha escrito e refez: errei, a culpa foi minha.')),
 ('beto','Obrigado. Ainda estou chateado, tá?'),('duda','Tá. Desculpa não apaga na hora, e eu espero.')],
 ('Qual é um bom pedido de desculpa?','Eu errei e já apaguei a foto','Desculpa se você se ofendeu','Era só brincadeira','Assume o erro e repara o que dá.'),('O que fazer antes de postar foto de alguém?','Perguntar se pode','Pôr um filtro','Marcar os amigos','A imagem é da pessoa.'),('O Beto precisa ficar bem na hora?','Não, cada um tem o seu tempo','Sim','Só se for amigo','Quem pede desculpa respeita o tempo do outro.'))

# ---------- Ciça, o laboratório: pensamento crítico
s('cica',0,'ciencias','','Afunda ou boia?',[
 ('cica','E se eu puser uma maçã na água?'),('rafa','Opa! Uma maçã de brinquedo, né?'),('','A Rafa acha que afunda, porque é pesada.'),
 ('?','Como a Ciça descobre?',('Testar na bacia','Ploc! A maçã boiou. A Rafa riu: eu errei o palpite!'),('Acreditar sem testar','A Ciça ficou com uma pulga atrás da orelha. Buscou a bacia, testou, e a maçã boiou!')),
 ('cica','Tem ar dentro da maçã. Por isso ela boia. Testar é divertido!')],
 ('A maçã afunda ou boia?','Boia','Afunda','Some','Ela tem ar por dentro.'),('Como a Ciça descobriu?','Testando','Dormindo','Pedindo','Testar mostra a resposta.'),('Errar o palpite é ruim?','Não, a gente aprende','Sim','Só de noite','Palpite errado também ensina.'))
s('cica',1,'ciencias','','O mistério da planta torta',[
 ('','A plantinha da sala cresceu toda torta para um lado.'),('dani','Alguém entortou!'),('cica','Pode ser. E se for outra coisa? Vamos testar.'),
 ('?','Que teste ajuda mais?',('Virar o vaso e esperar uns dias','Depois de alguns dias, a planta entortou para o outro lado, de novo na direção da janela. Ela procura a luz!'),('Perguntar quem foi o culpado','Ninguém tinha mexido. A Ciça virou o vaso, esperou, e a planta entortou de novo para a janela. Ela procura a luz!')),
 ('dani','Eu tinha certeza, e estava errada.'),('cica','Cientista também erra. A diferença é que ele testa antes de acusar.')],
 ('Por que a planta entortou?','Ela cresce na direção da luz','Alguém empurrou','Estava com frio','Plantas crescem em direção à luz.'),('O que a Ciça mudou no teste?','O lado do vaso','A cor da parede','O nome da planta','Mudar uma coisa só mostra a causa.'),('O que fazer antes de acusar alguém?','Verificar','Gritar','Postar','Certeza sem prova pode ser injusta.'))
s('cica',2,'digital','','A notícia que explodiu',[
 ('','No grupo da sala: "URGENTE! Amanhã não tem aula! Repasse para todos!"'),('leo','Eba! Já repassei para três grupos.'),('cica','Calma. Quem escreveu? Quando? Tem no site da escola?'),
 ('?','O que fazer com a mensagem?',('Conferir na fonte antes de repassar','O site da escola não dizia nada. O texto era do ano passado. A Ciça avisou o grupo com o link certo.'),('Repassar logo, vai que é verdade','Doze pessoas faltaram à prova. O Léo teve de escrever em três grupos que era mentira, e a correção correu bem mais devagar.')),
 ('cica','Tudo em maiúscula, pressa e "repasse": quando me empurram para não pensar, é aí que eu penso.'),('leo','Vou fazer um cartaz: conferiu? Então compartilha.')],
 ('Quais eram os sinais de boato?','Urgente, sem autor e "repasse"','Texto curto','Letra bonita','Boato usa pressa para ninguém conferir.'),('Onde conferir?','No site ou no aviso oficial da escola','No grupo do lado','Em um comentário','A fonte original é a mais segura.'),('Repassei uma mentira sem querer. E agora?','Avisar que era falso, nos mesmos grupos','Fingir que não vi','Culpar quem mandou','Corrigir no mesmo lugar diminui o estrago.'))

# ---------- Rafa, a maçã: gentileza e empatia
s('rafa',0,'valores','gentileza','O tombo do Theo',[
 ('','O Theo caiu no pátio. Alguns amigos riram.'),('theo','Ai, meu joelho.'),
 ('?','O que a Rafa faz?',('Ir até ele e perguntar','A Rafa disse: tô com você! Quer ajuda? E deu a mão para o Theo levantar.'),('Rir também','O Theo ficou com vergonha. A Rafa lembrou do dia em que ela caiu, parou de rir e foi ajudar.')),
 ('theo','Obrigado, Rafa. Já está passando.'),('rafa','Gentileza cura quase igual a curativo!')],
 ('O que aconteceu com o Theo?','Caiu','Dormiu','Ganhou um bolo','Ele machucou o joelho.'),('O que a Rafa perguntou?','Quer ajuda?','Quer brigar?','Que horas são?','Perguntar é gentil.'),('Como o Theo se sentiu com a ajuda?','Melhor','Pior','Bravo','Carinho ajuda a passar.'))
s('rafa',1,'valores','gentileza','No lugar da Gabi',[
 ('','A Gabi não riu de nenhuma piada hoje e respondeu mal para a Rafa.'),('rafa','Nossa! O que foi que eu fiz?'),
 ('?','O que a Rafa pensa primeiro?',('Será que aconteceu alguma coisa com ela?','Ela perguntou: você está diferente hoje, quer conversar? A Gabi contou que o cachorro dela estava doente.'),('Vou responder mal também','As duas brigaram. Mais tarde a Rafa soube que o cachorro da Gabi estava doente, e foi pedir desculpa.')),
 ('gabi','Desculpa, Rafa. Eu descontei em você.'),('rafa','Tô com você! Vamos fazer um desenho para ele?')],
 ('Por que a Gabi estava diferente?','O cachorro dela estava doente','Ela não gostava da Rafa','Estava com fome','O motivo não tinha a ver com a Rafa.'),('Empatia é...','imaginar o que o outro sente','concordar com tudo','falar mais alto','É se colocar no lugar da outra pessoa.'),('Qual pergunta abre a conversa?','Você está diferente, quer conversar?','Qual é o seu problema?','Vai ficar assim até quando?','Ela mostra cuidado e não acusa.'))
s('rafa',2,'valores','gentileza','Quem riu junto',[
 ('','No grupo, todo dia alguém fazia piada com o jeito que a Dani fala. Hoje chegaram a 40 figurinhas.'),('rafa','Eu não mandei nenhuma. Mas também não falei nada.'),
 ('?','O que a Rafa faz?',('Chamar a Dani no privado e pedir para parar','Ela escreveu para a Dani: vi aquilo e não achei graça. Tô com você. E no grupo: gente, já deu. Outras quatro pessoas concordaram.'),('Sair do grupo e esquecer','As piadas continuaram, e a Dani achou que todo mundo concordava. No dia seguinte a Rafa foi falar com ela e com a professora.')),
 ('dani','Quando você me chamou, eu parei de achar que era a turma inteira.'),('rafa','O silêncio também fala. Eu não queria que ele falasse por mim.')],
 ('Por que o silêncio da Rafa incomodava?','Parecia que ela concordava','Ela estava sem internet','Era aniversário','Quem é alvo não sabe o que os quietos pensam.'),('O que ajuda quem é alvo de piada?','Uma mensagem de apoio','Uma figurinha a mais','Fingir que não viu','Saber que não está só muda tudo.'),('E se não parar?','Contar para um adulto da escola','Fazer piada de volta','Esperar o ano acabar','Humilhação repetida é bullying, e adulto precisa agir.'))

# ---------- Dani, o giz: persistir
s('dani',0,'crescer','','Mais uma vez!',[
 ('','A Dani quer amarrar o tênis. O laço abriu. Abriu de novo.'),('dani','Grrr! Não consigo!'),
 ('?','O que a Dani faz?',('Tentar mais uma vez, devagar','Uma orelha, a volta, puxa... Conseguiu! Ficou torto, e ficou firme.'),('Jogar o tênis longe','O tênis voou, e ela continuou descalça. A Dani foi buscar e pediu: me mostra devagar? E conseguiu!')),
 ('dani','Mais uma vez! Mais uma vez! Olha, saiu!')],
 ('O que a Dani queria fazer?','Amarrar o tênis','Pintar','Nadar','O laço abria toda hora.'),('O que ajudou?','Tentar devagar','Jogar longe','Desistir','Com calma, a mão aprende.'),('Como ficou o laço?','Torto e firme','Perfeito','Aberto','Não precisa ser perfeito para valer.'))
s('dani',1,'crescer','','A bicicleta sem rodinhas',[
 ('','Primeiro dia sem rodinhas. A Dani caiu quatro vezes.'),('dani','Sou péssima nisso.'),('lia','Imagina só: a Dani de amanhã, olhando para a de hoje.'),
 ('?','O que ela diz para si mesma?',('Ainda não consigo','Com o "ainda", ela treinou 10 minutos por dia. No quinto dia, foi até o portão sem encostar o pé.'),('Nunca vou conseguir','Guardou a bicicleta. Três dias depois viu o Léo caindo e levantando, e pegou a dela de volta. Ainda não era nunca.')),
 ('dani','Caí onze vezes. Contei só para poder contar para vocês!')],
 ('Qual palavra mudou o pensamento?','Ainda','Nunca','Sempre','"Ainda não" deixa a porta aberta.'),('Como ela treinou?','Um pouco todo dia','Dez horas de uma vez','Só no sonho','Pouco e sempre ensina mais do que muito de uma vez.'),('Cair fez parte de aprender?','Sim','Não','Só para o Léo','Cada queda mostrou o que ajustar.'))
s('dani',2,'crescer','','A seletiva',[
 ('','A Dani treinou dois meses para a equipe de vôlei. Saiu a lista, e o nome dela não estava.'),('dani','Todo mundo viu. Que vergonha.'),
 ('?','O que ela faz com isso?',('Deixar a tristeza vir e depois perguntar o que faltou','Ela chorou em casa. No dia seguinte perguntou ao técnico. Ele disse: seu ataque é ótimo, falta a recepção. Agora ela sabia o que treinar.'),('Dizer que nem queria','Por fora, tudo bem. Por dentro, doía. Uma semana depois ela admitiu para a Malu que queria muito, e foi falar com o técnico.')),
 ('malu','Vem cá. Eu jogo mal, mas posso lançar a bola para você treinar.'),('dani','Não entrei desta vez. Mais uma vez, então. Com um plano.')],
 ('O que ela descobriu com o técnico?','O que precisava treinar','Que não levava jeito','A data da festa','Uma informação clara vira um plano.'),('Ficar triste com a derrota é...','normal, e passa','fraqueza','proibido','Sentir faz parte. Depois vem o próximo passo.'),('O que transforma derrota em plano?','Perguntar o que faltou','Dizer que nem queria','Culpar o juiz','Saber o ponto fraco mostra por onde começar.'))

# ---------- Lia, o capelo: confiança
s('lia',0,'crescer','','A Lia sobe no palco',[
 ('','Dia de cantar na escola. A Lia está com medo.'),('lia','Minha barriga tem borboletas!'),
 ('?','O que a Lia faz?',('Respirar e olhar para um amigo','A Lia respirou, viu o Léo acenando e cantou. As borboletas voaram!'),('Se esconder atrás da cortina','O Léo foi até ela e disse: eu canto do seu lado. Os dois cantaram juntos.')),
 ('lia','Imagina só! Eu fui com medo mesmo.')],
 ('O que a Lia sentia na barriga?','Borboletas','Fome','Dor de dente','Era o medo antes de cantar.'),('O que ajudou?','Respirar e ver um amigo','Correr','Gritar','Respirar acalma o corpo.'),('Corajoso é quem...','vai, mesmo com medo','nunca tem medo','é o maior','Coragem e medo podem andar juntos.'))
s('lia',1,'crescer','','O espelho da Lia',[
 ('','A Lia ouviu alguém dizer que o cabelo dela era estranho. À noite, ficou olhando no espelho.'),('lia','E se for verdade?'),('gabi','No mundo existe cabelo de todo jeito: crespo, cacheado, liso, raspado. O seu é um deles.'),
 ('?','O que a Lia diz para o espelho?',('Eu gosto de mim do meu jeito','Ela falou baixinho, depois mais alto. E escreveu três coisas de que gosta em si: o cabelo, a risada e as histórias que inventa.'),('Vou mudar para agradar','Ela prendeu o cabelo e passou o dia sem jeito. À tarde soltou, e a Rafa gritou: adoro o seu cabelo!')),
 ('lia','Opinião dos outros é um bilhete. Eu escolho se guardo.')],
 ('O que a Gabi lembrou?','Que existe cabelo de todo jeito','Que cabelo cai','Que era hora de dormir','Diferente não é errado.'),('O que a Lia escreveu?','Coisas de que gosta em si','Uma reclamação','Uma receita','Notar o que é bom em você fortalece.'),('O que fazer com um comentário maldoso?','Escolher não guardar','Acreditar em tudo','Mudar na hora','Nem tudo que dizem de você é verdade.'))
s('lia',2,'crescer','','O sonho e o rascunho',[
 ('','A Lia quer ser escritora. Terminou um conto e comparou com o de uma autora famosa.'),('lia','O meu é horrível. Vou apagar.'),('beto','Você está comparando o seu rascunho com o livro pronto dela. Por quê?'),
 ('?','O que a Lia faz?',('Mostrar para alguém de confiança e melhorar','O Beto gostou do começo e se perdeu no meio. Ela reescreveu o meio. A terceira versão foi para o mural da escola.'),('Apagar tudo','No dia seguinte bateu a saudade da história. Ela reescreveu de cabeça e desta vez guardou todas as versões.')),
 ('lia','Imagina só: toda autora que eu admiro já teve um primeiro conto ruim.'),('lia','Na internet a gente vê o palco dos outros. O ensaio ninguém posta.')],
 ('Qual foi o erro da comparação?','Rascunho contra livro pronto','Livro grosso contra fino','Letra contra desenho','Cada um está em um ponto diferente do caminho.'),('O que o Beto fez de útil?','Disse onde se perdeu','Disse que estava tudo ótimo','Riu','Uma opinião específica ajuda a melhorar.'),('O que ninguém costuma postar?','O ensaio','O palco','A festa','A gente vê o resultado e esquece o treino.'))

# ---------- Theo, a calculadora: decisões
s('theo',0,'valores','responsabilidade','Um, dois, três, guardar!',[
 ('theo','Vamos contar os brinquedos: um, dois, três... falta um!'),('','O carrinho ficou no chão, perto da escada.'),
 ('?','O que o Theo faz?',('Guardar o carrinho','Agora tem quatro na caixa. E ninguém vai tropeçar na escada.'),('Deixar para depois','A Ciça quase tropeçou! Ufa. O Theo correu e guardou o carrinho.')),
 ('theo','Tudo no lugar. Conta certa!')],
 ('Quantos brinquedos eram no total?','Quatro','Dois','Dez','Três na caixa e um no chão.'),('Onde estava o carrinho?','Perto da escada','Na cama','No carro','Alguém podia tropeçar.'),('Por que guardar?','Para ninguém se machucar','Para esconder','Para vender','Arrumar também protege.'))
s('theo',1,'dinheiro','','O Theo e os 20 reais',[
 ('','O Theo ganhou 20 reais e quer uma bola de 30.'),('theo','Vamos contar: faltam 10.'),('dani','Tem figurinha por 5! Compra agora!'),
 ('?','O que ele escolhe?',('Esperar e juntar','Ele guardou os 20. Em duas semanas juntou mais 10 e comprou a bola. Jogaram o mês inteiro.'),('Comprar as figurinhas','Foi divertido por uma tarde. Agora faltam 15 para a bola. Ele não ficou bravo: anotou e recomeçou a juntar.')),
 ('theo','Antes de gastar, eu pergunto: quero isso agora ou quero mais a bola?')],
 ('Quanto faltava para a bola?','10 reais','5 reais','30 reais','30 menos 20 são 10.'),('Comprando figurinhas de 5, quanto passou a faltar?','15 reais','10 reais','5 reais','Sobram 15, e 30 menos 15 são 15.'),('Qual pergunta ajuda a decidir?','O que eu quero mais?','Quem vai ver?','Qual é a cor?','Toda escolha deixa outra de lado.'))
s('theo',2,'crescer','','A lista de duas colunas',[
 ('','Sábado: aniversário da Lia ou o campeonato online do Theo. É na mesma hora.'),('theo','Vamos contar. Coluna um: o que eu ganho. Coluna dois: o que eu perco.'),
 ('?','Como ele decide?',('Pensar no que vai importar daqui a um ano','Campeonato tem todo mês. Aniversário de 12 anos da Lia, um só. Ele foi à festa e avisou a equipe na sexta, para acharem outro jogador.'),('Dizer sim para os dois','Ele chegou tarde à festa e jogou mal pelo celular, no canto. Deixou os dois lados na mão, e no domingo pediu desculpa.')),
 ('lia','Você veio! E de camisa passada!'),('theo','Decidir também é avisar quem vai ficar sem você. E avisar cedo.')],
 ('O que o Theo comparou?','O que ganha e o que perde','O preço das camisas','A altura dos amigos','Pôr no papel deixa a decisão mais clara.'),('O que deu errado em dizer sim para os dois?','Não esteve de verdade em nenhum','Ficou caro','Choveu','Às vezes escolher bem é abrir mão de algo.'),('Por que avisar a equipe na sexta?','Para terem tempo de se organizar','Para ganhar desconto','Para reclamar','Responsabilidade é pensar em quem depende de você.'))

# ---------- Gabi, o globo: diferenças
s('gabi',0,'valores','respeito','Bom dia, mundo!',[
 ('gabi','Bom dia! Na França se diz bonjour. Se fala "bonjur"!'),('leo','Que engraçado!'),
 ('?','O que o Léo faz?',('Tentar falar também','O Léo falou: bonjur! A Gabi bateu palma. Agora ele sabe duas formas de dar bom dia.'),('Dizer que é feio','A Gabi ficou triste. O Léo pensou, tentou falar e achou divertido. Bonjur, Gabi!')),
 ('gabi','No Japão, muita gente se cumprimenta abaixando a cabeça. Vamos fazer?'),('','E a turma toda se cumprimentou.')],
 ('Como se diz bom dia na França?','Bonjour','Tchau','Pizza','Se fala "bonjur".'),('Como muita gente se cumprimenta no Japão?','Abaixando a cabeça','Pulando','Dormindo','É um jeito de mostrar respeito.'),('Diferente quer dizer ruim?','Não','Sim','Só de dia','Diferente é só outro jeito.'))
s('gabi',1,'valores','respeito','O lanche diferente',[
 ('','O colega novo veio de outro país e abriu o pote do lanche. O cheiro era diferente.'),('dani','Eca, o que é isso?'),('','Ele fechou o pote na mesma hora.'),
 ('?','O que a Gabi faz?',('Perguntar com curiosidade','Ela disse: nunca vi! Como se chama? Ele sorriu, abriu o pote e contou que a avó dele fazia nos dias de festa.'),('Mudar de lugar','Ele comeu escondido naquele dia. No outro, a Gabi sentou perto e perguntou o nome da comida. Ele sorriu.')),
 ('dani','Desculpa pelo "eca". Posso provar?'),('gabi','Tem gente que estranha o nosso açaí com farinha, sabia? Curiosidade abre mais portas do que careta.')],
 ('Por que ele fechou o pote?','Ficou com vergonha do "eca"','Acabou a comida','Tocou o sinal','Uma palavra sem pensar machuca.'),('Qual frase mostra respeito?','Nunca vi, como se chama?','Que nojo','Come outra coisa','Curiosidade é diferente de julgamento.'),('O que a Dani fez depois?','Pediu desculpa e quis provar','Foi embora','Riu','Dá para consertar e aprender.'))
s('gabi',2,'valores','respeito','O mapa do trabalho em grupo',[
 ('','Trabalho em grupo. O Theo quer planilha, o Léo quer cartaz, a Ciça quer experimento. Todo mundo fala, ninguém ouve.'),('gabi','Parece uma reunião com dez países e nenhum tradutor.'),
 ('?','O que a Gabi propõe?',('Cada um fala dois minutos, sem interrupção','No fim, as ideias se encaixaram: o experimento da Ciça, os números do Theo e o cartaz do Léo contando tudo.'),('Votar logo e pronto','A planilha ganhou por um voto, e dois ficaram emburrados. A Gabi voltou atrás e deu dois minutos para cada um. Aí as ideias se juntaram.')),
 ('theo','Eu achava que o cartaz era enfeite. Ele fez todo mundo entender os meus números.'),('gabi','Gente diferente dá trabalho para combinar. E dá um trabalho melhor.')],
 ('Qual era o problema do grupo?','Ninguém ouvia','Faltava papel','Era fácil demais','Todos falavam ao mesmo tempo.'),('O que os dois minutos permitiram?','Ouvir cada ideia inteira','Acabar rápido','Escolher um chefe','Só dá para juntar ideias que a gente ouviu.'),('O que a diferença trouxe?','Um trabalho melhor','Uma briga maior','Uma nota menor','Cada um viu uma parte que faltava ao outro.'))
