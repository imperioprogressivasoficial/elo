# Grava as falas do ELO Educação: python grava.py <pasta do app /edu> <parte> <partes>. Cada fala vira som/<código>.m4a; o código sai da voz e do texto, igual ao edu.js.
# Precisa de: pip install kokoro-onnx numpy, e ffmpeg. As vozes são sintéticas, de modelo aberto; nenhuma imita uma pessoa.
import json, os, re, subprocess, sys, time, numpy as np
from kokoro_onnx import Kokoro
import onnxruntime as rt
MODELO=os.environ.get('KOKORO','.') # pasta com k.onnx e voices.bin (kokoro-v1.0, licença Apache 2.0)
K=None
def motor(n=1):
    global K
    if K is None:
        o=rt.SessionOptions(); o.intra_op_num_threads=n; o.inter_op_num_threads=1; K=Kokoro.from_session(rt.InferenceSession(MODELO+'/k.onnx',o,providers=['CPUExecutionProvider']),MODELO+'/voices.bin')
    return K
# voz base em português + outro timbre, tom e ritmo
V=dict(narra=([('pf_dora',1)],1.0,.96),leo=([('pm_alex',.65),('am_puck',.35)],1.42,1.0),malu=([('pf_dora',.7),('af_heart',.3)],1.2,.93),beto=([('pm_alex',.6),('am_michael',.4)],1.33,.95),duda=([('pf_dora',.65),('af_kore',.35)],1.1,1.0),cica=([('pf_dora',.6),('af_bella',.4)],1.33,1.02),rafa=([('pf_dora',.65),('af_nova',.35)],1.27,.97),dani=([('pf_dora',.65),('af_sarah',.35)],1.15,1.03),lia=([('pf_dora',.65),('bf_emma',.35)],1.29,.9),theo=([('pm_alex',.5),('am_eric',.5)],1.5,.92),gabi=([('pf_dora',.6),('af_jessica',.4)],1.18,.98))
SINAL={'.':'Ponto final','!':'Ponto de exclamação','?':'Ponto de interrogação',',':'Vírgula',':':'Dois pontos',';':'Ponto e vírgula'}
TROCA=[(r'\bTheo\b','Téo'),(r'\bbonjour\b','bonjur'),(r'\bBonjour\b','Bonjur'),(r'Disque 100','Disque cem'),(r'\b190\b','um, nove, zero'),(r'\bprint\b','printe'),(r'\bonline\b','onláine'),(r'\bbullying\b','búlin'),(r'\blink\b','linque'),(r'\b123456\b','um, dois, três, quatro, cinco, seis'),
 (r'(\d+)h\b',r'\1 horas'),(r' ?\+ ?',' mais '),(r' ?× ?',' vezes '),(r' ?− ?',' menos '),(r' ?= ?',' é igual a '),(r'(\d+)%',r'\1 por cento'),(r'\b2 (horas|maçãs|moedas|semanas|páginas|garrafas)',r'duas \1'),(r'\b1 na outra','uma na outra'),(r'moedas e ganho 1\b','moedas e ganho uma'),(r'R\$ ?(\d+)(?:,00)?\b',r'\1 reais'),(r'["“”]',''),(r'\.\.\.(?=.*\w)',', '),(r'\bRG\b','érre gê')]
# Trechos em inglês das aulas de inglês: saem com a pronúncia certa, na mesma voz.
EN=re.compile(r"(My name is Ana|I am eight years old|What is your name\??|Nice to meet you|My name is|I am eight|What is Ana|I study in the morning|She studies|He plays|I don't like coffee|She doesn't like coffee|Do you play soccer\??|He ___ soccer|She likes milk|She doesn't like milk|She don't like milk|She not like milk|Do you study in the morning\??|\bdoesn't\b|\bdon't\b|\bplaying\b|\bplays\b|\bplay\b|\bStudy\b|\bmorning\b|^Name\b|\b[Rr]ed\b|\b[Bb]lue\b|\b[Yy]ellow\b|(?<=com )do(?= ou does)|\bdoes\b|\bhe\b|\bshe\b|(?<= e )it\b)")
def frases(t):
    if re.fullmatch(r'[^\w]+',t): return [SINAL.get(t[0],t[0])]
    for a,b in TROCA: t=re.sub(a,b,t)
    l=[x.strip() for x in re.findall(r'[^.!?]+[.!?]*',t) if re.search(r'\w',x)]; o=[]
    for x in l:
        if o and len(o[-1])<9: o[-1]+=' '+x
        else: o.append(x)
    if len(o)>1 and len(o[-1])<9: x=o.pop(); o[-1]+=' '+x
    return o
def limpa(a,sr):
    n=np.where(np.abs(a)>.003)[0]; return a[max(0,n[0]-300):n[-1]+int(.1*sr)] if len(n) else a
# Palavra solta sai com ruído no começo. Ela é dita depois de uma frase de apoio, e o corte fica no silêncio entre as duas.
APOIO=['Agora, escute com atenção. ','Olha só o que eu vou dizer. ','Pense com calma, e responda. ','Então a resposta é esta... ','Vamos ver, uma vez mais! ','Eu acho que é assim: ']; FIM={}
def picos(a): return np.array([np.abs(a[i:i+240]).max() for i in range(0,len(a)-240,240)])
def curta(q,f,e,sp):
    k=motor(); M=[]
    for ap in APOIO:
        if (q,ap) not in FIM: x,_=k.create(ap.strip(),voice=e,speed=sp,lang='pt-br',trim=False); FIM[q,ap]=np.where(picos(x)>.02)[0][-1]
        a,sr=k.create(ap+f,voice=e,speed=sp,lang='pt-br',trim=False); p=picos(a); on=np.where(p>.02)[0]; m=FIM[q,ap]
        G=[(y-x,y) for x,y in zip(on[:-1],on[1:]) if y-x>=5 and .84*m<x<1.2*m and on[-1]-y>=12+1.5*len(f)]
        if G:
            g,y=max(G); M.append((g,a,y))
            if g>=9: break
    if not M: print('sem corte',q,f,flush=True); a,sr=k.create(f,voice=e,speed=sp,lang='pt-br'); return limpa(a,sr),sr
    _,a,y=max(M,key=lambda z:z[0]); a=a[max(0,y*240-360):].copy(); a[:120]*=np.linspace(0,1,120); return limpa(a,sr),sr
def fala(q,t,arq):
    k=motor(); m,tom,vel=V[q]; e=sum(k.get_voice_style(n)*p for n,p in m).astype(np.float32); P=[]
    for f in frases(t):
        for j,x in enumerate(EN.split(f)):
            if not re.search(r'\w',x): continue
            if len(t)<24 and '___' not in x and j%2==0 and len(EN.split(f))==1: a,sr=curta(q,x,e,max(.5,vel/tom)); P+=[a,np.zeros(int(sr*tom*.05),np.float32)]; continue
            a,sr=k.create(x.replace('___','...').strip(' ,') if j%2 else x,voice=e,speed=max(.5,vel/tom*(.9 if j%2 else 1)),lang='en-us' if j%2 else 'pt-br')
            P+=[limpa(a,sr),np.zeros(int(sr*tom*.05),np.float32)]
        P[-1]=np.zeros(int(sr*tom*(.26 if f[-1] in '.!?' else .16)),np.float32)
    a=np.concatenate(P[:-1]); r=int(sr*tom)
    subprocess.run(['ffmpeg','-y','-v','error','-f','f32le','-ar',str(r),'-ac','1','-i','-','-af','aresample=24000:resampler=soxr,loudnorm=I=-18:TP=-2:LRA=9,aresample=24000,adelay=50,apad=pad_dur=0.1','-ac','1','-c:a','aac','-b:a','28k','-movflags','+faststart',arq+'.m4a'],input=a.astype(np.float32).tobytes(),check=True)

B,p,n=sys.argv[1],int(sys.argv[2]),int(sys.argv[3])
def cod(t):
    M=0xffffffff; im=lambda a,b:(a*b)&M; a,b=0xdeadbeef,0x41c6ce57
    u=t.encode('utf-16-le')
    for i in range(0,len(u),2): c=u[i]|u[i+1]<<8; a=im(a^c,2654435761); b=im(b^c,1597334677)
    a=im(a^(a>>16),2246822507)^im(b^(b>>13),3266489909); b=im(b^(b>>16),2246822507)^im(a^(a>>13),3266489909)
    return format(4294967296*(b&0x1fffff)+(a&M),'x')
DONO=dict(matematica='theo',logica='theo',dinheiro='theo',portugues='beto',ciencias='cica',ingles='gabi',digital='duda',familia='malu',valores='rafa',emocoes='leo',crescer='dani',conversa='leo',protecao='malu')
OI=dict(leo=('o Léo','Eba! Vamos pôr para fora o que a gente sente?'),malu=('a Malu','Vem cá! Aqui sempre cabe mais um.'),beto=('o Beto','Por quê? Essa é a minha pergunta preferida!'),duda=('a Duda','Errei? Conserto. Não gostei? Digo não.'),cica=('a Ciça','E se a gente testar?'),rafa=('a Rafa','Tô com você!'),dani=('a Dani','Mais uma vez!'),lia=('a Lia','Imagina só até onde você vai!'),theo=('o Theo','Vamos contar antes de decidir?'),gabi=('a Gabi','Bom dia, mundo! Qual é o seu jeito?'))
L=[]
def f(q,t): L.append((q,t))
for q,(n1,t) in OI.items(): f(q,f'Oi! Eu sou {n1}. {t}'); f(q,'Isso mesmo!'); f(q,'Ainda não.'); f(q,'Essa pergunta volta no final.')
for t in ('Isso mesmo!','Ainda não.','Essa pergunta volta no final.','Celular liberado.','Aula concluída.'): f('narra',t)
for tot in range(2,7):
    for c in range(tot+1): f('narra',f'Você acertou {c} de {tot} de primeira.')
for a in json.load(open(B+'/aulas.json'))['aulas']:
    q=a.get('k') or DONO.get(a['t'],'narra'); hist='k' in a; f('narra' if hist else q,a['n']+'.')
    for c in a['c']:
        if isinstance(c,str): f('narra' if hist else q,c)
        elif 'k' in c: f(c['k'],c['f'])
        else:
            f('narra',c['e'])
            for o in c['o']: f('narra',o[0]+'.'); f('narra',o[1])
    for x in a['q']: f(q,x['p']); f(q,x['e']); [f(q,r+'.') for r in x['r']]
U=list(dict.fromkeys(L)); C={}
for q,t in U: k=cod(q+'|'+t); assert k not in C,(C.get(k),t); C[k]=(q,t)
os.makedirs(B+'/som',exist_ok=True)
if p==0:
    velhos=[x for x in os.listdir(B+'/som') if x[:-4] not in C]; [os.remove(B+'/som/'+x) for x in velhos]; print(len(C),'falas',sum(len(t) for _,t in U),'letras; tirei',len(velhos),flush=True)
t0=time.time(); k=0
for i,(c,(q,t)) in enumerate(C.items()):
    if i%n!=p or os.path.exists(f'{B}/som/{c}.m4a'): continue
    try: fala(q,t,f'/tmp/som-{p}')
    except Exception as x: print('FALHOU',q,t,repr(x),flush=True); continue
    os.replace(f'/tmp/som-{p}.m4a',f'{B}/som/{c}.m4a'); k+=1
    if k%200==0: print(p,k,round(time.time()-t0),flush=True)
print('fim',p,k,round(time.time()-t0),flush=True)
