import { criarPlanejamentos } from './planejamentos.mjs?v=115.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.118.0';
import {
  mesesDaParcela as mesesDaParcelaCore, parcelaCaiEm as parcelaCaiEmCore,
  parcelasMes as parcelasMesCore, lancamentoPertenceAoCiclo,
  mesDeCaixa as mesDeCaixaCore, categoriaNeutra, movimentoOrcamentario, repartirFatura,
  totalComposicaoFatura
} from './finance-core.mjs?v=113.0';
import { notaRenderRich, notaFormatarTexto, notaTagsParse, notaFiltrar,
  notaArquivoAceito, notaExtensao, NOTA_MAX_ARQUIVO } from './notas-editor.mjs?v=114.0';

/* =====================================================================
   CONFIGURAÇÃO
   A publishable key é pública por natureza: quem protege os dados é o
   Row Level Security no banco, não o sigilo desta chave.
   ===================================================================== */
const CFG = {
  url: localStorage.getItem('sb_url') || 'https://ulukjixlbxgmkyzmvxjm.supabase.co',
  key: localStorage.getItem('sb_key') || 'sb_publishable_5kdSmQS1sAa7oG__p9-c9A_1DI0EDD3'
};
const sb = createClient(CFG.url, CFG.key);

const APP_VER='v115.3';

/* =====================================================================
   ESTADO
   ===================================================================== */
const TABELAS = ['rendas','fixas','beneficios','cartoes','parcelamentos',
                 'assinaturas','assinatura_excecoes','lancamentos','terceiros','metas','casa_itens','financiamentos','agenda','snapshots','ciclos','faturas_fechadas','auditoria','login_historico','notas','notas_salvas','notas_anexos'];
let USER=null, GRUPO=null, EU=null;
let D = {rendas:[],fixas:[],beneficios:[],cartoes:[],parcelamentos:[],
         assinaturas:[],assinatura_excecoes:[],lancamentos:[],terceiros:[],metas:[],casa_itens:[],financiamentos:[],agenda:[],snapshots:[],ciclos:[],faturas_fechadas:[],auditoria:[],login_historico:[],notas:[],notas_salvas:[],notas_anexos:[],config:null};
let ONLINE = navigator.onLine, SYNC='off', FALTANDO=[];
let DEMO_MODE=false, DEMO_REAL_D=null, DEMO_REAL_EU=null, DEMO_REAL_FALTANDO=null;

/* =====================================================================
   HELPERS
   ===================================================================== */
const $ = id => document.getElementById(id);
const BRL = v => (v<0?'-':'')+'R$ '+Math.abs(+v||0).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const PCT = v => (v*100).toFixed(1).replace('.',',')+'%';
const esc = s => String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* Argumento seguro para handlers inline: JSON escapa o conteúdo de JS e esc() protege o atributo HTML. */
const jsArg = s => esc(JSON.stringify(String(s==null?'':s)));
/* Data civil LOCAL do aparelho; não usa UTC/toISOString(). */
const hoje = () => {
  const d=new Date();
  return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
};
const ym = d => String(d).slice(0,7);
/* Chave de dia civil (AAAA-MM-DD) a partir de um objeto Date — usada pra
   comparar "é o mesmo dia" sem depender da hora exata do timestamp. Uma data
   vinda de um <input type=date> convertida com T12:00:00 e um dia de curva
   construído à meia-noite são o mesmo dia civil, mas timestamps diferentes;
   comparar por getTime() os separa e o valor do evento some sem erro nenhum. */
const diaChave = d => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const mLabel = k => k.slice(5)+'/'+k.slice(0,4);
function addM(k,n){let[y,m]=k.split('-').map(Number);m+=n;y+=Math.floor((m-1)/12);m=((m-1)%12+12)%12+1;
  return y+'-'+String(m).padStart(2,'0');}
function addMesData(data,n){
  const [y,m,d]=String(data).split('-').map(Number);
  const base=(y*12)+(m-1)+n, ny=Math.floor(base/12), nm=((base%12)+12)%12+1;
  const ult=new Date(ny,nm,0).getDate();
  return ny+'-'+String(nm).padStart(2,'0')+'-'+String(Math.min(d,ult)).padStart(2,'0');
}
function diaAnterior(data){
  const d=new Date(String(data)+'T12:00:00'); d.setDate(d.getDate()-1);
  return diaChave(d);
}
function horizon(n,ini){const o=[];let k=ini||ym(hoje());for(let i=0;i<n;i++){o.push(k);k=addM(k,1);}return o;}
/* =====================================================================
   MODO DEMO — dados 100% fictícios, mantidos só em memória.
   Nunca consulta, grava nem mistura com os dados reais do grupo.
   ===================================================================== */
function criarDadosDemo(){
  const k=ym(hoje()), ant=addM(k,-1), prox=addM(k,1);
  const dd=n=>k+'-'+String(n).padStart(2,'0');
  const dprox=n=>prox+'-'+String(n).padStart(2,'0');
  return {
    rendas:[
      {id:'demo-r1',descricao:'Salário Ana',valor:4650,dia:5,quem:'Ana',ativo:true,protegida:false},
      {id:'demo-r2',descricao:'Salário Bia',valor:3820,dia:20,quem:'Bia',ativo:true,protegida:false}
    ],
    fixas:[
      {id:'demo-f1',descricao:'Aluguel',valor:1480,dia:6,categoria:'Moradia',ativo:true},
      {id:'demo-f2',descricao:'Internet',valor:119.90,dia:10,categoria:'Moradia',ativo:true},
      {id:'demo-f3',descricao:'Energia',valor:238.40,dia:12,categoria:'Moradia',ativo:true},
      {id:'demo-f4',descricao:'Academia',valor:159.90,dia:18,categoria:'Saúde',ativo:true}
    ],
    beneficios:[
      {id:'demo-b1',descricao:'VA Ana',valor:720,dia:1,quem:'Ana',ativo:true},
      {id:'demo-b2',descricao:'VA Bia',valor:640,dia:1,quem:'Bia',ativo:true}
    ],
    cartoes:[
      {id:'demo-c1',nome:'Nubank Demo',titular:'Ana',nome_impresso:'ANA L DEMO',banco:'Nubank',bandeira:'Mastercard',
       dia_venc:17,dia_fecha:10,ativo:true,limite:5200,limite_disponivel:3472.55,final4:'4444',
       validade_mes:8,validade_ano:2032,tema:'nubank',demo_pan:'5555555555554444',
       fatura_atual:1378.45,fatura_competencia:k,responsavel_fatura_atual:'Casal'},
      {id:'demo-c2',nome:'BB Demo',titular:'Bia',nome_impresso:'BIA M DEMO',banco:'Banco do Brasil',bandeira:'Visa',
       dia_venc:5,dia_fecha:27,ativo:true,limite:6800,limite_disponivel:4988.20,final4:'1111',
       validade_mes:3,validade_ano:2031,tema:'bb',demo_pan:'4111111111111111',
       fatura_atual:1811.80,fatura_competencia:k,responsavel_fatura_atual:'Casal'},
      {id:'demo-c3',nome:'Neon Demo',titular:'Ana',nome_impresso:'ANA L DEMO',banco:'Neon',bandeira:'Visa',
       dia_venc:15,dia_fecha:8,ativo:true,limite:1900,limite_disponivel:1518.70,final4:'0002',
       validade_mes:11,validade_ano:2030,tema:'neon',demo_pan:'4000000000000002',
       fatura_atual:381.30,fatura_competencia:k,responsavel_fatura_atual:'Casal'}
    ],
    parcelamentos:[
      {id:'demo-p1',descricao:'Notebook',cartao:'BB Demo',valor_parcela:289.90,total_parcelas:10,restantes:6,primeira_fatura:ant+'-05'},
      {id:'demo-p2',descricao:'Viagem',cartao:'Nubank Demo',valor_parcela:184.50,total_parcelas:6,restantes:4,primeira_fatura:ant+'-17'}
    ],
    assinaturas:[
      {id:'demo-a1',descricao:'Streaming',valor:34.90,dia:8,cartao:'Nubank Demo',projetar:true,ativo_desde:ant+'-01',cancelado_em:null},
      {id:'demo-a2',descricao:'Música',valor:21.90,dia:14,cartao:'BB Demo',projetar:true,ativo_desde:ant+'-01',cancelado_em:null}
    ],
    assinatura_excecoes:[],
    lancamentos:[
      {id:'demo-l1',data:dd(5),descricao:'Salário Ana',categoria:'Salário/Renda',tipo:'Entrada',quem:'Ana',valor:4650,status:'Confirmado',protegido:false,beneficio:false,cartao:null},
      {id:'demo-l2',data:dd(6),descricao:'Aluguel',categoria:'Moradia',tipo:'Saída',quem:'Casal',valor:1480,status:'Confirmado',protegido:false,beneficio:false,cartao:null},
      {id:'demo-l3',data:dd(9),descricao:'Mercado Central',categoria:'Alimentação',tipo:'Saída',quem:'Casal',valor:286.75,status:'Confirmado',protegido:false,beneficio:false,cartao:null},
      {id:'demo-l4',data:dd(11),descricao:'Posto Avenida',categoria:'Combustível',tipo:'Saída',quem:'Casal',valor:180,status:'Confirmado',protegido:false,beneficio:false,cartao:null},
      {id:'demo-l5',data:dd(12),descricao:'Jantar',categoria:'Lazer',tipo:'Saída',quem:'Casal',valor:96.40,status:'Confirmado',protegido:false,beneficio:false,cartao:'Nubank Demo'},
      {id:'demo-l6',data:dprox(2),descricao:'Reserva viagem',categoria:'Reserva',tipo:'Saída',quem:'Casal',valor:350,status:'Projetado',protegido:true,beneficio:false,cartao:null}
    ],
    terceiros:[
      {id:'demo-t1',pessoa:'Colega',descricao:'Ingresso',cartao:'BB Demo',competencia:mLabel(k),valor:80,recebido:false,origem:'Demo',previsao:dd(25)}
    ],
    metas:[
      {id:'demo-m1',nome:'Viagem',meta:8000,guardado:3100,ativo:true},
      {id:'demo-m2',nome:'Reserva de emergência',meta:18000,guardado:7600,ativo:true}
    ],
    casa_itens:[],financiamentos:[],
    agenda:[{id:'demo-ag1',data:dd(22),titulo:'Renovar seguro',tipo:'lembrete',valor:null,concluido:false,quem:'Casal'}],
    snapshots:[],
    ciclos:[
      {id:'demo-ci1',cartao:'Nubank Demo',competencia:k,fecha:dd(10),vence:dd(17),inferido:false},
      {id:'demo-ci2',cartao:'BB Demo',competencia:k,fecha:dd(27),vence:dprox(5),inferido:false},
      {id:'demo-ci3',cartao:'Neon Demo',competencia:k,fecha:dd(8),vence:dd(15),inferido:false},
      {id:'demo-ci4',cartao:'Nubank Demo',competencia:prox,fecha:dprox(10),vence:dprox(17),inferido:false},
      {id:'demo-ci5',cartao:'BB Demo',competencia:prox,fecha:dprox(27),vence:addM(prox,1)+'-05',inferido:false},
      {id:'demo-ci6',cartao:'Neon Demo',competencia:prox,fecha:dprox(8),vence:dprox(15),inferido:false}
    ],
    faturas_fechadas:[
      {id:'demo-ff1',cartao:'Nubank Demo',competencia:k,sua_parte:1378.45,total_real:1378.45,composicao:{}},
      {id:'demo-ff2',cartao:'BB Demo',competencia:k,sua_parte:1731.80,total_real:1811.80,composicao:{}},
      {id:'demo-ff3',cartao:'Neon Demo',competencia:k,sua_parte:381.30,total_real:381.30,composicao:{}}
    ],
    auditoria:[],login_historico:[],
    notas:[{id:'demo-n1',descricao:'Comparar seguro do carro',conta:'',valor:null,ordem:1}],
    notas_salvas:[{
      id:'demo-nota-salva',titulo:'Ideias para a próxima viagem',
      observacao:'## O que organizar\n**Passagens** e ~~hotel antigo~~\n[[hand]]Pesquisar lugares novos[[/hand]]',
      linhas:[{tipo:'check',descricao:'Ver os passeios',conta:'',concluido:false},
              {tipo:'valor',descricao:'Passeios',conta:'2x85,00',valor:170,concluido:false}],
      total:170,pasta:'Viagens',etiquetas:['planejamento','lazer'],fixada:true,
      fonte:'padrao',criado_em:'2026-11-09T12:00:00Z',atualizado_em:'2026-11-09T12:00:00Z'
    }],notas_anexos:[],
    config:{reserva_atual:10700,aporte_mensal:700,saldo_conferido:3248.60,saldo_conferido_em:ant+'-30'}
  };
}

/* Lista do seletor: 6 meses para trás, 12 para frente, mais qualquer mês
   que já tenha lançamento ou competência de terceiro registrada. */
function mesesDisponiveis(){
  const s=new Set(horizon(19, addM(ym(hoje()),-6)));
  D.lancamentos.forEach(l=>s.add(ym(l.data)));
  D.terceiros.forEach(t=>{ if(t.competencia&&/^\d{2}\/\d{4}$/.test(t.competencia)){
    const [m,y]=t.competencia.split('/'); s.add(y+'-'+m); } });
  return [...s].sort();
}
function toast(m,ms=2600){const t=$('toast');t.textContent=m;t.classList.add('on');
  clearTimeout(t._x);t._x=setTimeout(()=>t.classList.remove('on'),ms);}

/* cache offline */
const cacheSave = () => { if(DEMO_MODE||!GRUPO) return; try{localStorage.setItem('cache_'+GRUPO, JSON.stringify(D));}catch(e){} };
const cacheLoad = () => { try{const s=GRUPO&&localStorage.getItem('cache_'+GRUPO); if(s){D=JSON.parse(s);return true;}}catch(e){} return false; };
const cacheClear = g => { try{ if(g) localStorage.removeItem('cache_'+g); }catch(e){} };

/* =====================================================================
   CÁLCULOS  (mesmas regras do sistema: Reports e VA fora do orçamento)
   ===================================================================== */
const rendaAtiva = k => D.rendas.filter(r=>r.ativo && !r.protegida &&
  !(r.encerra_em && k && k >= ym(r.encerra_em)));
const totRenda = k => rendaAtiva(k).reduce((s,r)=>s+ +r.valor,0);
const totFixas = () => D.fixas.filter(f=>f.ativo).reduce((s,f)=>s+ +f.valor,0);
const totAssin = (k) => k
  ? D.assinaturas.reduce((s,a)=>s + (+a.valor) * vezesAssinatura(a,k), 0)
  : D.assinaturas.filter(a=>a.projetar).reduce((s,a)=>s + (+a.valor), 0);
const totVA    = () => D.beneficios.filter(b=>b.ativo).reduce((s,b)=>s+ +b.valor,0);
const saldoParc= () => D.parcelamentos.reduce((s,p)=>s+ +p.valor_parcela*p.restantes,0);
const valorRecebidoTerc = t => Math.min(+t.valor||0, Math.max(0,
  t.valor_recebido==null ? (t.recebido?(+t.valor||0):0) : (+t.valor_recebido||0)));
const saldoTerc = t => Math.max(0,(+t.valor||0)-valorRecebidoTerc(t));
const aReceber = () => D.terceiros.reduce((s,t)=>s+saldoTerc(t),0);
const recebido = () => D.terceiros.reduce((s,t)=>s+valorRecebidoTerc(t),0);
const compTercK = c => { const m=String(c||'').match(/^(\d{1,2})\/(\d{4})$/);
  return m ? m[2]+'-'+m[1].padStart(2,'0') : ''; };
const descBaseTerc = d => String(d||'')
  .replace(/parcela\s*\d+\s*\/\s*\d+/ig,'')
  .replace(/\b\d+\s*\/\s*\d+\b/g,'')
  .replace(/^[\s—–-]+|[\s—–-]+$/g,'').trim();
const cfg = () => D.config || {reserva_atual:0,aporte_mensal:0,
                               saldo_conferido:null,saldo_conferido_em:null,
                               saldo_conferido_em_ts:null};

/* ---- Saldo em conta ----
   Parte de um ponto de conferência (saldo que você viu no extrato, e quando)
   e soma tudo que foi lançado depois. Benefícios ficam fora: VA não é dinheiro
   na conta. Reports entra, porque é dinheiro que passa pela conta de verdade,
   mas fica destacado para não ser confundido com sobra. */
/* O que mexe na conta do banco: o que foi pago à vista (débito, Pix, dinheiro)
   e o pagamento da fatura (categoria Cartão, Saída). Compra no cartão só tira
   dinheiro da conta quando a fatura é paga — se contasse no dia, saía duas
   vezes. Estorno e ajuste no cartão abatem a fatura, não entram na conta. */
function mexeNoBanco(l){
  if(!l.cartao) return true;
  return l.categoria==='Cartão' && l.tipo==='Saída';
}
const valorBanco=l=>l.valor_bancario==null ? +l.valor : +l.valor_bancario;
function saldoConta(){
  const c=cfg();
  const base = c.saldo_conferido==null ? null : +c.saldo_conferido;
  const desde = c.saldo_conferido_em || null;
  /* Saldo é extrato, não previsão: só entra o que já aconteceu e foi confirmado.
     Lançamento com data futura ou status Projetado fica de fora. */
  const ate = hoje();
  const pontoTs = c.saldo_conferido_em_ts ? Date.parse(c.saldo_conferido_em_ts) : null;
  const aposPonto = l => {
    if(!desde) return true;
    const d=String(l.data);
    if(d>desde) return true;
    if(d<desde) return false;
    if(!pontoTs) return false;
    const mt=l.confirmado_em||l.criado_em||null;
    return !!mt && Date.parse(mt)>pontoTs;
  };
  const depois = D.lancamentos.filter(l=>
    !l.beneficio &&
    mexeNoBanco(l) &&
    l.status!=='Projetado' &&
    String(l.data) <= ate &&
    aposPonto(l));
  const ent = depois.filter(l=>l.tipo==='Entrada').reduce((s,l)=>s+valorBanco(l),0);
  const sai = depois.filter(l=>l.tipo==='Saída').reduce((s,l)=>s+valorBanco(l),0);
  const rep = depois.filter(l=>l.protegido)
    .reduce((s,l)=>s+(l.tipo==='Entrada'? valorBanco(l) : -valorBanco(l)),0);
  return {base, desde, ent, sai, mov:ent-sai,
          atual: base==null?null:base+ent-sai,
          protegido: rep, n: depois.length,
          disponivel: base==null?null:base+ent-sai-Math.max(0,rep)};
}

/* parcelas devidas num mês, a partir da primeira fatura de cada dívida */
/* Em que meses esta parcela cai. Normalmente é mensal e consecutiva a partir
   da primeira fatura — mas o cartão às vezes pula um mês, e aí a lista real
   fica guardada em `competencias`. */
/* Crediário/carnê: parcelamento SEM cartão. Não tem fatura — a parcela sai
   direto da conta, num dia do mês, até acabar. Por isso entra no fluxo de
   caixa junto das contas fixas, e não no cálculo de fatura nenhuma. */
const ehCrediario = p => !p.cartao;
/* dia 31 = "último dia útil" (é sempre o último bloco do mês). */
const diaDoCrediario = (p,k) => {
  /* Mudança de dia não reescreve meses anteriores: antes de dia_desde,
     mantém a regra histórica antiga (dia 1 = primeira gaveta disponível). */
  if(p.dia_desde && k && k < ym(p.dia_desde)) return 1;
  const d = +p.dia;
  return d>=1 && d<=31 ? d : 1;
};
const crediariosDoMes = k =>
  D.parcelamentos.filter(p=>ehCrediario(p) && +p.restantes>0 && parcelaCaiEm(p,k));
const totCrediario = k => crediariosDoMes(k).reduce((s,p)=>s+ +p.valor_parcela,0);

const mesesDaParcela = p => mesesDaParcelaCore(p,ym(hoje()));
const parcelaCaiEm = (p,k) => parcelaCaiEmCore(p,k,ym(hoje()));
const parcelasMes = (k,extra) => parcelasMesCore(D.parcelamentos,k,extra,ym(hoje()));
function mesesEntre(a,b){const[ay,am]=a.split('-').map(Number),[by,bm]=b.split('-').map(Number);
  return (by-ay)*12+(bm-am);}
/* Fatura de verdade: vem dos lançamentos. Se você já lançou o pagamento da
   fatura daquele cartão naquele mês, esse é o valor que vale — nada de
   estimativa por cima de dado real, e nada de tabela paralela. */
/* Crédito no cartão: estorno, devolução, cashback — sempre lançado como
   Entrada, categoria Cartão. SEMPRE abate, esteja a fatura vindo do cálculo
   ou de um total declarado. É a mesma tela de sempre, só a direção muda:
   Saída = uma cobrança; Entrada = o contrário de uma cobrança. */
function competenciaPagamento(l){
  return /^\d{4}-\d{2}$/.test(l.competencia_fatura||'') ? l.competencia_fatura : ym(l.data);
}
function temFaturaDeclarada(nome,k){
  return D.lancamentos.some(l=>
    competenciaPagamento(l)===k && !l.protegido && (l.cartao||'')===nome &&
    l.tipo!=='Entrada' && l.categoria==='Cartão');
}
function lancamentoNoCiclo(l,nome,k){
  /* A fotografia tem prioridade sobre datas e competências reeditadas. */
  const congelada=D.faturas_fechadas.find(f=>f.cartao===nome &&
    ['avulsos','reports','ajustes'].some(key=>(f.composicao?.[key]||[]).some(x=>x.id===l.id)));
  if(congelada) return congelada.competencia===k;
  if(l.competencia_fatura && /^\d{4}-\d{2}$/.test(l.competencia_fatura))
    return l.competencia_fatura===k;
  const j=janelaFatura(nome,k);
  if(!j) return !D.ciclos.some(c=>c.cartao===nome) && ym(l.data)===k;
  const d=String(l.data);
  return d>j.ini && d<=j.fim;
}
function creditosCartao(nome,k){
  return D.lancamentos.filter(l=>
    lancamentoNoCiclo(l,nome,k) && !l.protegido && (l.cartao||'')===nome &&
    l.tipo==='Entrada' && l.categoria==='Cartão');
}
function somaValores(lista){ return lista.reduce((s,l)=>s+ +l.valor,0); }

function faturaLancada(nome,k){
  /* Só as Saídas categoria Cartão contam como "declarar o total inteiro" —
     é o padrão de sempre (ex.: "a fatura de setembro é R$755,68"). Créditos
     do mesmo mês já entram abatidos no valor, pra tela mostrar o número
     final certo. */
  const debitos=D.lancamentos.filter(l=>
    competenciaPagamento(l)===k && !l.protegido && (l.cartao||'')===nome &&
    l.tipo!=='Entrada' &&
    l.categoria==='Cartão');
  if(!debitos.length) return null;
  /* Marcado no Painel = FOTO do total que o app calculou naquela hora, e esse
     total já tinha abatido os créditos e somado os ajustes que existiam. Se
     aplicasse de novo, contava duas vezes (foi o estorno de 73,23 do BB
     Jéssica: 463,15 virava 389,92). Então, em cima de uma foto, só entra o
     que foi lançado DEPOIS dela. Total digitado à mão segue a regra de sempre. */
  const foto = debitos.every(veioDoPainel)
    ? Math.max(...debitos.map(l=>Date.parse(l.criado_em)||0)) : null;
  const creditos=creditosCartao(nome,k).filter(c=>depoisDaFoto(c,foto));
  const valor = somaValores(debitos) - somaValores(creditos);
  return {valor, itens:[...debitos,...creditos], creditos, debitos, foto};
}
/* Sem foto, tudo conta. Com foto, só o que foi criado depois dela — sem data
   de criação, assume que já estava na foto (é o lado que não conta 2x). */
function depoisDaFoto(l, foto){
  if(!foto) return true;
  const t=Date.parse(l.criado_em);
  return !!t && t>foto;
}

/* ---- Ciclo de fatura: a janela que ela cobre ----
   A fatura de um mês cobre o período entre o fechamento anterior e o dela.
   Como as datas de fechamento variam, uma assinatura mensal pode cair duas
   vezes no mesmo ciclo — ou nenhuma. Foi o que aconteceu com a academia:
   a fatura de setembro do BB Elo pegou os débitos de 25/07 e de 25/08. */
const cicloDe = (cartao,k) => D.ciclos.find(c=>c.cartao===cartao && c.competencia===k) || null;

function janelaFatura(cartao,k){
  const todos=D.ciclos.filter(c=>c.cartao===cartao).sort((a,b)=>a.competencia.localeCompare(b.competencia));
  if(!todos.length) return null;
  const c=cicloDe(cartao,k);
  if(c){
    const idx=todos.findIndex(x=>x.competencia===k);
    const ant=todos[idx-1];
    if(ant) return {ini:ant.fecha, fim:c.fecha, inferida:!!c.inferido};
    return {ini:addMesData(c.fecha,-1), fim:c.fecha, estimada:true, inferida:!!c.inferido};
  }
  const ult=todos[todos.length-1];
  if(k>ult.competencia){
    const passos=mesesEntre(ult.competencia,k);
    return {ini:addMesData(ult.fecha,passos-1), fim:addMesData(ult.fecha,passos),
            estimada:true, inferida:true, virtual:true};
  }
  return null;
}

function assinaturaExcecao(a,k){
  return D.assinatura_excecoes.find(x=>x.assinatura_id===a.id && x.competencia===k) || null;
}
function assinaturaAtivaNoMes(a,k){
  if(k>ym(hoje()) && !a.projetar) return false;
  const ini=k+'-01', fim=k+'-'+String(ultimoDiaDoMes(k)).padStart(2,'0');
  return (!a.ativo_desde || a.ativo_desde<=fim) && (!a.cancelado_em || a.cancelado_em>=ini);
}
function vezesNoPeriodo(dia, ini, fim, ativoDesde, canceladoEm){
  const valida = (!ativoDesde || ativoDesde<=fim) && (!canceladoEm || canceladoEm>ini);
  if(!valida) return 0;
  if(!dia) return canceladoEm && canceladoEm<fim ? 0 : 1;
  let n=0;
  const a=new Date(ini+'T12:00:00'), b=new Date(fim+'T12:00:00');
  const desde = ativoDesde ? new Date(ativoDesde+'T12:00:00') : null;
  const ate = canceladoEm ? new Date(canceladoEm+'T12:00:00') : null;
  const d=new Date(a.getFullYear(), a.getMonth(), 1);
  while(d <= b){
    const ult=new Date(d.getFullYear(), d.getMonth()+1, 0).getDate();
    const cob=new Date(d.getFullYear(), d.getMonth(), Math.min(dia,ult), 12);
    if(cob > a && cob <= b && (!desde || cob >= desde) && (!ate || cob <= ate)) n++;
    d.setMonth(d.getMonth()+1);
  }
  return n;
}
function vezesAssinaturaAuto(a,k){
  if(k>ym(hoje()) && !a.projetar) return 0;
  const temCiclos=D.ciclos.some(c=>c.cartao===a.cartao);
  if(!temCiclos) return assinaturaAtivaNoMes(a,k) && (a.dia || !a.cancelado_em || a.cancelado_em>=k+'-'+String(ultimoDiaDoMes(k)).padStart(2,'0')) ? 1 : 0;
  const j=janelaFatura(a.cartao,k);
  if(!j) return 0;
  return vezesNoPeriodo(+a.dia, j.ini, j.fim, a.ativo_desde, a.cancelado_em);
}
function vezesAssinatura(a,k){
  const ex=assinaturaExcecao(a,k);
  if(ex) return +ex.vezes;
  return vezesAssinaturaAuto(a,k);
}
function assinaturasDaFatura(nome,k){
  return D.assinaturas.filter(a=>(a.cartao||'')===nome).map(a=>{
    const auto=vezesAssinaturaAuto(a,k), ex=assinaturaExcecao(a,k);
    return {a,auto,ex,vz:ex?+ex.vezes:auto};
  }).filter(x=>x.vz>0 || x.auto>0 || x.ex);
}
/* Fatura calculada: parcelas devidas + assinaturas projetadas do cartão. */
function faturaCalculada(nome, k, extra){
  let t=0;
  const conta=p=>{
    if((p.cartao||'')!==nome) return;
    if(parcelaCaiEm(p,k)) t+= +p.valor_parcela;
  };
  D.parcelamentos.forEach(conta);
  if(extra) conta(extra);
  D.assinaturas.forEach(a=>{ if((a.cartao||'')===nome){
    const vz=vezesAssinatura(a,k);
    if(vz) t += (+a.valor) * vz;
  }});
  return t;
}

/* O valor que vale: um total declarado manda (já com créditos do mês
   abatidos); sem isso, o calculado (parcelas+assinaturas) MENOS os créditos
   MAIS as compras à vista já lançadas nesse cartão/mês — senão elas ficavam
   só na lista, sem nunca entrar no total de verdade. Por cima de tudo isso,
   os ajustes pontuais da própria aba Fatura (ver mais abaixo). */
function comprasAVista(nome, k){
  return D.lancamentos.filter(l=>
    lancamentoNoCiclo(l,nome,k) && !l.protegido && (l.cartao||'')===nome &&
    l.categoria!=='Cartão' && l.categoria!=='Ajuste Fatura' && l.tipo!=='Entrada');
}
function itensAvistaFatura(nome,k){
  return D.lancamentos.filter(l=>l.cartao===nome && lancamentoNoCiclo(l,nome,k) && !l.protegido &&
    l.categoria!=='Ajuste Fatura' && !(l.categoria==='Cartão' && l.tipo!=='Entrada'));
}
function reportsFatura(nome,k){
  return D.lancamentos.filter(l=>l.protegido && l.categoria==='Reports' && (l.cartao||'')===nome &&
    lancamentoNoCiclo(l,nome,k) && l.tipo!=='Entrada');
}
const faturaFechada = (nome,k) => D.faturas_fechadas.find(f=>f.cartao===nome && f.competencia===k) || null;
/* Responsabilidade do lançamento é independente do meio de pagamento.
   Terceiros cadastrados separadamente não estão na base viva; os marcados
   diretamente em compras/ajustes/parcelas estão, e precisam ser retirados
   apenas da parte própria, sem desaparecer do total do banco. */
function responsavelTerceiro(pessoa){
  const q=String(pessoa||'').trim().toLocaleLowerCase('pt-BR');
  return !!q && !['casal','maria','jéssica','jessica'].includes(q);
}
function terceirosDiretosFatura(nome,k){
  const linha=(l,origem)=>({id:l.id,pessoa:l.quem||l.responsavel,
    descricao:l.descricao,valor:(l.tipo==='Entrada'?-1:1)*Number(l.valor??l.valor_parcela),
    origem,competencia:mLabel(k)});
  return [
    ...comprasAVista(nome,k).filter(l=>responsavelTerceiro(l.quem)).map(l=>linha(l,'avulso')),
    ...creditosCartao(nome,k).filter(l=>responsavelTerceiro(l.quem)).map(l=>linha(l,'credito')),
    ...ajustesFatura(nome,k).filter(l=>responsavelTerceiro(l.quem)).map(l=>linha(l,'ajuste')),
    ...D.parcelamentos.filter(p=>p.cartao===nome && parcelaCaiEm(p,k) &&
      responsavelTerceiro(p.responsavel)).map(p=>linha(p,'parcela'))
  ];
}
function terceirosBaseViva(nome,k,real){
  const diretos=terceirosDiretosFatura(nome,k);
  // Um pagamento declarado é a parte própria; só os créditos/ajustes
  // efetivamente aplicados por cima dele precisam ser reatribuídos.
  const aplicados=real ? new Set([
    ...real.creditos.map(l=>l.id),
    ...ajustesFatura(nome,k).filter(l=>ajusteConta(l,real)).map(l=>l.id)
  ]) : null;
  return somaValores(aplicados?diretos.filter(t=>
    (t.origem==='credito'||t.origem==='ajuste') && aplicados.has(t.id)):diretos);
}
function faturaCartaoViva(nome,k){
  const real=faturaLancada(nome,k);
  const base = real ? real.valor
    : (faturaCalculada(nome,k) - somaValores(creditosCartao(nome,k)) + somaValores(comprasAVista(nome,k)));
  return Math.round((base + somaAjustesFatura(nome,k,real) - terceirosBaseViva(nome,k,real))*100)/100;
}
function faturaBancoInformada(nome,k){
  const c=D.cartoes.find(x=>x.nome===nome);
  return c && c.fatura_competencia===k && c.fatura_atual!=null
    ? +c.fatura_atual : null;
}
/* Uma única divisão serve ao painel, projeção e central de cartões.
   O valor mapeado é independente do total manual e do pagamento registrado. */
function resumoFatura(nome,k){
  const cent=v=>Math.round((+v||0)*100);
  const snap=faturaFechada(nome,k);
  if(snap){
    const total=cent(snap.total_real), propria=cent(snap.sua_parte);
    return {total:total/100,propria:propria/100,modelado:total/100,
      diferenca:null,fonte:'historico',conciliada:null};
  }
  const terceiro=cent(terceirosCartaoMes(nome,k));
  const rep=cent(somaValores(reportsFatura(nome,k)));
  const separados=cent(somaValores(D.terceiros.filter(t=>t.cartao===nome&&t.competencia===mLabel(k))));
  const modelado=cent(faturaCalculada(nome,k))+cent(somaValores(comprasAVista(nome,k)))-
    cent(somaValores(creditosCartao(nome,k)))+cent(ajustesFatura(nome,k).reduce((v,l)=>v+(l.tipo==='Entrada'?-1:1)*Number(l.valor),0))+separados+rep;
  const banco=faturaBancoInformada(nome,k), real=faturaLancada(nome,k);
  const propria=banco!=null?cent(banco)-terceiro-rep:
    real?cent(faturaCartaoViva(nome,k)):modelado-terceiro-rep;
  const total=banco!=null?cent(banco):propria+terceiro+rep;
  const diferenca=banco!=null?total-modelado:null;
  return {total:total/100,propria:propria/100,modelado:modelado/100,
    diferenca:diferenca==null?null:diferenca/100,fonte:banco!=null?'banco':real?'pagamento':'projecao',
    conciliada:banco!=null&&diferenca===0&&propria>=0};
}
function faturaCartao(nome,k){return resumoFatura(nome,k).propria;}
function pendenciasFaturas(k){
  return D.cartoes.filter(c=>c.ativo).flatMap(c=>{
    const comp=+c.dia_venc===1?addM(k,1):k;
    const r=resumoFatura(c.nome,comp);
    if(r.fonte==='historico'||(r.total===0&&r.modelado===0))return [];
    if(r.conciliada)return [];
    return [{nome:c.nome,comp,...r}];
  });
}

/* ---- Central visual de cartões ----
   Usa apenas metadados permitidos do cartão. Número completo e CVV não
   ficam no HTML nem no banco comum do Dueto. */
function temaCartao(c, bbIndex=0){
  const t=String(c.tema||c.banco||c.nome||'').toLowerCase();
  if(t.includes('nubank')) return 'nubank';
  if(t.includes('neon')) return 'neon';
  if(t.includes('pan')) return 'pan';
  if(t.includes('mercado')) return 'mercadopago';
  if(t.includes('bb') || t.includes('banco do brasil')) return 'bb'+((bbIndex%4)+1);
  return 'dueto';
}
function terceirosCartaoMes(nome,k){
  // Sem competência definida, um terceiro não pode aparecer em todas as faturas.
  const snap=faturaFechada(nome,k);
  const separados=snap ? (snap.composicao?.terceiros||[]) :
    D.terceiros.filter(t=>t.cartao===nome && t.competencia===mLabel(k));
  const diretos=snap ? (snap.composicao?.terceiros_diretos||[]) : terceirosDiretosFatura(nome,k);
  return Math.round((somaValores(separados)+somaValores(diretos))*100)/100;
}
function totalVisualCartao(nome,k){return resumoFatura(nome,k).total;}
function dataCurta(d){
  if(!d) return '—';
  const p=String(d).split('-');
  return p.length===3 ? p[2]+'/'+p[1] : d;
}
function centralCartoes(k){
  const cards=D.cartoes.filter(c=>c.ativo);
  if(!cards.length) return '';
  let bb=0;
  const html=cards.map(c=>{
    const ehBB=/\bbb\b|banco do brasil/i.test(String(c.banco||c.nome||''));
    const tema=temaCartao(c,ehBB?bb++:0);
    return `<div class="dc-scene dc-${tema}" id="cofre_scene_${c.id}"
      onclick="if(event.target.closest('.dc-eye')) return; if(!this.classList.contains('cofre-open')){toast('Use o olho para desbloquear este cartão',2200);return;} this.classList.toggle('flipped')"
      role="button" tabindex="0">
      <div class="dc-card">
        <div class="dc-face dc-front">
          <div class="dc-top">
            <b id="cofre_banco_${c.id}" data-cofre-field data-mask="Cartão protegido">Cartão protegido</b>
            <button id="cofre_eye_${c.id}" class="dc-eye dc-eye-front" title="Mostrar dados protegidos"
              aria-label="Mostrar dados protegidos"
              onclick="event.stopPropagation();toggleCofreCartao('${c.id}')">👁</button>
          </div>
          <div class="dc-lockedmsg" id="cofre_locked_${c.id}">
            <span>🔒</span><b>Dados ocultos</b><small>toque no olho para autenticar</small>
          </div>
          <div class="dc-frontdata" id="cofre_frontdata_${c.id}">
            <span class="dc-label">limite disponível</span>
            <strong class="dc-money" id="cofre_disp_${c.id}" data-cofre-field data-mask="••••••">••••••</strong>
          </div>
          <div class="dc-bottom"><div>
            <span class="dc-number" id="cofre_final_front_${c.id}" data-cofre-field data-mask="•••• ••••">•••• ••••</span>
            <small id="cofre_titular_${c.id}" data-cofre-field data-mask="••••••••">••••••••</small>
          </div><span class="dc-chip"></span></div>
        </div>
        <div class="dc-face dc-back">
          <div class="dc-top"><b id="cofre_nome_${c.id}" data-cofre-field data-mask="Cartão protegido">Cartão protegido</b>
            <span>↻ voltar</span></div>
          <div class="dc-backgrid">
            <div><span>Fatura de ${mLabel(k)}</span><b id="cofre_fatura_${c.id}" data-cofre-field data-mask="••••••">••••••</b>
              <small id="cofre_resp_${c.id}" data-cofre-field data-mask=""></small></div>
            <div><span>Vence</span><b id="cofre_vence_${c.id}" data-cofre-field data-mask="••/••">••/••</b></div>
            <div><span>Fecha</span><b id="cofre_fecha_${c.id}" data-cofre-field data-mask="••/••">••/••</b></div>
            <div><span>Limite total</span><b id="cofre_limite_${c.id}" data-cofre-field data-mask="••••••">••••••</b></div>
            <div><span>Final</span><b id="cofre_final_back_${c.id}" data-cofre-field data-mask="••••">••••</b></div>
            <div><span>Validade</span><b id="cofre_validade_${c.id}" data-cofre-field data-mask="••/••">••/••</b></div>
            <div class="dc-fullpan"><span>Número completo</span>
              <b id="cofre_pan_${c.id}" data-cofre-field data-mask="•••• •••• •••• ••••">•••• •••• •••• ••••</b></div>
          </div>
          <div class="dc-safe"><span>CVV nunca é armazenado.</span></div>
        </div>
      </div>
    </div>`;
  }).join('');

  return `<div class="panel dc-panel"><h2>Cartões e limites
    <small>dados ocultos até autenticar</small></h2>
    <div class="pbody">
      <div class="dc-vaultbar"><span>👁 Toque no olho na frente do cartão. Após autenticar, os dados aparecem e o cartão pode ser virado. Toque novamente para bloquear.</span></div>
      <div class="dc-track">${html}</div>
      ${DEMO_MODE?'<p class="note"><b>Modo demo:</b> a autenticação é simulada e todos os números são fictícios.</p>':''}
    </div></div>`;
}


/* =====================================================================
   COFRE DE CARTÕES — v95
   O número completo nunca entra em D/cache/localStorage. O Supabase recebe
   apenas ciphertext AES-GCM. A chave do cofre é aleatória e fica embrulhada
   pela senha-mestra (PBKDF2) e, opcionalmente, por WebAuthn PRF.
   CVV/CVC NÃO é aceito nem armazenado.
   ===================================================================== */
const COFRE_ESTADO={key:null,raw:null,config:null,timer:null,ate:0,visivel:null};
const COFRE_ITER=310000;
const encCofre=new TextEncoder(), decCofre=new TextDecoder();

function cofreB64(u8){
  let s=''; const a=u8 instanceof Uint8Array?u8:new Uint8Array(u8);
  for(let i=0;i<a.length;i++) s+=String.fromCharCode(a[i]);
  return btoa(s);
}
function cofreU8(s){
  const b=atob(String(s||'')), a=new Uint8Array(b.length);
  for(let i=0;i<b.length;i++) a[i]=b.charCodeAt(i);
  return a;
}
function cofreRand(n){const a=new Uint8Array(n);crypto.getRandomValues(a);return a;}
async function cofreImportAES(raw){
  return crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt','decrypt']);
}
async function cofreSenhaKey(senha,salt,it=COFRE_ITER){
  const base=await crypto.subtle.importKey('raw',encCofre.encode(senha),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey(
    {name:'PBKDF2',salt,iterations:+it||COFRE_ITER,hash:'SHA-256'},
    base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function cofreEncryptBytes(key,bytes){
  const iv=cofreRand(12);
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes);
  return {ct:cofreB64(ct),iv:cofreB64(iv)};
}
async function cofreDecryptBytes(key,ct,iv){
  const out=await crypto.subtle.decrypt({name:'AES-GCM',iv:cofreU8(iv)},key,cofreU8(ct));
  return new Uint8Array(out);
}
async function cofreEncryptJSON(key,obj){
  return cofreEncryptBytes(key,encCofre.encode(JSON.stringify(obj)));
}
async function cofreDecryptJSON(key,row){
  const out=await cofreDecryptBytes(key,row.payload_ciphertext,row.payload_iv);
  return JSON.parse(decCofre.decode(out));
}
function cofreMascararTudo(){
  document.querySelectorAll('[data-cofre-field]').forEach(el=>{
    el.textContent=el.dataset.mask||'';
  });
  document.querySelectorAll('.dc-eye').forEach(el=>{
    el.textContent='👁';
    el.title='Mostrar dados protegidos';
    el.setAttribute('aria-label','Mostrar dados protegidos');
    el.classList.remove('open');
  });
  document.querySelectorAll('.dc-scene').forEach(el=>el.classList.remove('cofre-open','flipped'));
  document.querySelectorAll('.dc-lockedmsg').forEach(el=>el.style.display='flex');
  COFRE_ESTADO.visivel=null;
}
function cofreBloquear(){
  if(COFRE_ESTADO.raw) try{COFRE_ESTADO.raw.fill(0);}catch(e){}
  COFRE_ESTADO.key=null; COFRE_ESTADO.raw=null; COFRE_ESTADO.ate=0;
  clearTimeout(COFRE_ESTADO.timer); COFRE_ESTADO.timer=null;
  cofreMascararTudo();
}
async function cofreSetRaw(raw){
  cofreBloquear();
  COFRE_ESTADO.raw=new Uint8Array(raw);
  COFRE_ESTADO.key=await cofreImportAES(COFRE_ESTADO.raw);
  COFRE_ESTADO.ate=Date.now()+60000;
  COFRE_ESTADO.timer=setTimeout(cofreBloquear,60000);
}
function cofreEstaAberto(){return !!COFRE_ESTADO.key && Date.now()<COFRE_ESTADO.ate;}
/* Ocultar/minimizar o app bloqueia imediatamente os dados sensíveis do cofre. */
document.addEventListener('visibilitychange',()=>{ if(document.hidden) cofreBloquear(); });
window.addEventListener('pagehide',()=>cofreBloquear());

function cofreOverlayBase(titulo,texto){
  document.getElementById('cofre_overlay')?.remove();
  const o=document.createElement('div'); o.id='cofre_overlay'; o.className='cofre-overlay';
  const d=document.createElement('div'); d.className='cofre-dialog';
  const h=document.createElement('h3'); h.textContent=titulo; d.appendChild(h);
  if(texto){const p=document.createElement('p');p.textContent=texto;d.appendChild(p);}
  const corpo=document.createElement('div'); corpo.className='cofre-corpo'; d.appendChild(corpo);
  o.appendChild(d); document.body.appendChild(o);
  return {o,d,corpo};
}
function cofreCampos(titulo,texto,campos,ok='Continuar'){
  return new Promise(resolve=>{
    const {o,d,corpo}=cofreOverlayBase(titulo,texto);
    const els={};
    campos.forEach(c=>{
      const w=document.createElement('label'); w.className='cofre-fld';
      const sp=document.createElement('span');sp.textContent=c.label;w.appendChild(sp);
      const inp=document.createElement('input');
      inp.type=c.type||'password'; inp.inputMode=c.inputMode||'text';
      inp.autocomplete='off'; inp.placeholder=c.placeholder||'';
      if(c.maxLength) inp.maxLength=c.maxLength;
      w.appendChild(inp); corpo.appendChild(w); els[c.name]=inp;
    });
    const msg=document.createElement('div');msg.className='cofre-msg';corpo.appendChild(msg);
    const a=document.createElement('div');a.className='cofre-actions';
    const cancel=document.createElement('button');cancel.className='btn alt';cancel.textContent='Cancelar';
    const confirm=document.createElement('button');confirm.className='btn';confirm.textContent=ok;
    a.append(cancel,confirm);d.appendChild(a);
    const fim=v=>{o.remove();resolve(v);};
    cancel.onclick=()=>fim(null); o.onclick=e=>{if(e.target===o)fim(null);};
    confirm.onclick=()=>{
      const v={}; Object.keys(els).forEach(k=>v[k]=els[k].value);
      if(campos.some(c=>c.required!==false && !String(v[c.name]||'').trim())){
        msg.textContent='Preencha os campos para continuar.'; return;
      }
      fim(v);
    };
    Object.values(els)[0]?.focus();
    d.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();confirm.click();}});
  });
}
function cofreConfirmar(titulo,texto,ok='Ativar'){
  return new Promise(resolve=>{
    const {o,d}=cofreOverlayBase(titulo,texto);
    const a=document.createElement('div');a.className='cofre-actions';
    const no=document.createElement('button');no.className='btn alt';no.textContent='Agora não';
    const yes=document.createElement('button');yes.className='btn';yes.textContent=ok;
    a.append(no,yes);d.appendChild(a);
    const fim=v=>{o.remove();resolve(v);};
    no.onclick=()=>fim(false);yes.onclick=()=>fim(true);o.onclick=e=>{if(e.target===o)fim(false);};
  });
}
async function cofreConfig(){
  if(COFRE_ESTADO.config) return COFRE_ESTADO.config;
  const {data,error}=await sb.from('cofre_config').select('*').eq('grupo_id',GRUPO).maybeSingle();
  if(error) throw error;
  COFRE_ESTADO.config=data||null;
  return COFRE_ESTADO.config;
}
async function cofreCriar(){
  if(!window.crypto?.subtle) throw new Error('Este navegador não oferece Web Crypto.');
  const v=await cofreCampos('Criar senha-mestra do cofre',
    'Ela nunca é enviada ao Supabase. Se você esquecer e não tiver biometria configurada, não há como recuperar os números.',
    [{name:'senha',label:'Senha-mestra (mín. 12 caracteres)',type:'password'},
     {name:'confirma',label:'Repita a senha',type:'password'}],
    'Criar cofre');
  if(!v) return null;
  if(v.senha.length<12){toast('Use uma senha-mestra com pelo menos 12 caracteres',4500);return cofreCriar();}
  if(v.senha!==v.confirma){toast('As senhas não são iguais',4000);return cofreCriar();}
  const raw=cofreRand(32), salt=cofreRand(16);
  const pw=await cofreSenhaKey(v.senha,salt,COFRE_ITER);
  const wrap=await cofreEncryptBytes(pw,raw);
  const {data,error}=await sb.from('cofre_config').insert({
    grupo_id:GRUPO,user_id:USER.id,salt_password:cofreB64(salt),
    wrapped_key_password:wrap.ct,wrap_iv_password:wrap.iv,kdf_iterations:COFRE_ITER
  }).select().single();
  v.senha='';v.confirma='';
  if(error){raw.fill(0);throw error;}
  COFRE_ESTADO.config=data;
  await cofreSetRaw(raw); raw.fill(0);
  toast('Cofre criado. A chave fica só na memória deste navegador por 60 segundos.',5200);
  if(await cofreBiometriaPossivel()){
    await cofreAtivarBiometria(data);
  }else{
    toast('Cofre criado. Este dispositivo não oferece biometria/Windows Hello compatível; use a senha-mestra.',6000);
  }
  return data;
}
async function cofreDesbloquearSenha(cfg){
  const v=await cofreCampos('Desbloquear cofre','Digite sua senha-mestra. Ela é usada apenas neste navegador.',
    [{name:'senha',label:'Senha-mestra',type:'password'}],'Desbloquear');
  if(!v) return false;
  try{
    const pw=await cofreSenhaKey(v.senha,cofreU8(cfg.salt_password),cfg.kdf_iterations);
    const raw=await cofreDecryptBytes(pw,cfg.wrapped_key_password,cfg.wrap_iv_password);
    v.senha='';
    await cofreSetRaw(raw); raw.fill(0);
    return true;
  }catch(e){
    v.senha='';
    toast('Senha-mestra incorreta ou cofre corrompido.',4500);
    return false;
  }
}
async function cofreBiometriaPossivel(){
  try{
    return !!(window.PublicKeyCredential && navigator.credentials &&
      await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  }catch(e){return false;}
}
async function cofrePRFGet(cfg){
  const challenge=cofreRand(32);
  const credId=cofreU8(cfg.credential_id);
  const salt=cofreU8(cfg.prf_salt);
  const a=await navigator.credentials.get({publicKey:{
    challenge,
    allowCredentials:[{type:'public-key',id:credId}],
    userVerification:'required',
    timeout:60000,
    extensions:{prf:{eval:{first:salt.buffer}}}
  }});
  const first=a?.getClientExtensionResults?.()?.prf?.results?.first;
  if(!first) throw new Error('O autenticador não devolveu a chave PRF.');
  return new Uint8Array(first);
}
async function cofreDesbloquearBiometria(cfg){
  if(!cfg?.credential_id||!cfg?.wrapped_key_biometria||!cfg?.prf_salt) return false;
  try{
    const prf=await cofrePRFGet(cfg);
    const k=await cofreImportAES(prf);
    const raw=await cofreDecryptBytes(k,cfg.wrapped_key_biometria,cfg.wrap_iv_biometria);
    prf.fill(0); await cofreSetRaw(raw); raw.fill(0);
    return true;
  }catch(e){
    console.warn('Cofre biometria:',e);
    return false;
  }
}
async function cofreGarantirAberto(){
  let cfg=await cofreConfig();
  if(!cfg) cfg=await cofreCriar();
  if(!cfg) return false;
  if(cofreEstaAberto()) return true;
  if(cfg.credential_id && await cofreBiometriaPossivel()){
    const ok=await cofreDesbloquearBiometria(cfg);
    if(ok) return true;
  }
  return cofreDesbloquearSenha(cfg);
}
async function cofreAtivarBiometria(cfg){
  if(!cofreEstaAberto()){
    const ok=await cofreDesbloquearSenha(cfg||await cofreConfig());
    if(!ok) return false;
  }
  if(!await cofreBiometriaPossivel()){
    toast('Este dispositivo não oferece biometria/Windows Hello para o navegador.',5000);return false;
  }
  try{
    if(PublicKeyCredential.getClientCapabilities){
      const caps=await PublicKeyCredential.getClientCapabilities().catch(()=>null);
      if(caps && caps['extension:prf']===false)
        throw new Error('Este navegador não oferece a extensão PRF necessária.');
    }
    const prfSalt=cofreRand(32);
    const uid=encCofre.encode(String(USER.id)).slice(0,64);
    const cred=await navigator.credentials.create({publicKey:{
      challenge:cofreRand(32),
      rp:{name:'Dueto'},
      user:{id:uid,name:USER.email||String(USER.id),displayName:EU||'Dueto'},
      pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
      authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'preferred',userVerification:'required'},
      timeout:60000,attestation:'none',
      extensions:{prf:{eval:{first:prfSalt.buffer}}}
    }});
    const ext=cred?.getClientExtensionResults?.()?.prf;
    if(!ext?.enabled) throw new Error('O autenticador abriu, mas não suporta WebAuthn PRF.');

    const tempCfg={credential_id:cofreB64(cred.rawId),prf_salt:cofreB64(prfSalt)};
    const prf=await cofrePRFGet(tempCfg);
    const pk=await cofreImportAES(prf);
    const wrap=await cofreEncryptBytes(pk,COFRE_ESTADO.raw);
    prf.fill(0);
    const patch={
      credential_id:tempCfg.credential_id,prf_salt:tempCfg.prf_salt,
      wrapped_key_biometria:wrap.ct,wrap_iv_biometria:wrap.iv,
      biometric_label:'WebAuthn PRF',atualizado_em:new Date().toISOString()
    };
    const {data,error}=await sb.from('cofre_config').update(patch)
      .eq('id',(cfg||COFRE_ESTADO.config).id).select().single();
    if(error) throw error;
    COFRE_ESTADO.config=data;
    toast('Biometria / Windows Hello ativado para o cofre.',4800);
    return true;
  }catch(e){
    console.warn('Ativar biometria:',e);
    toast('Não consegui ativar a biometria neste dispositivo: '+(e?.message||e),6500);
    return false;
  }
}
window.cofreAtivarBiometriaUI=async()=>{
  try{
    let cfg=await cofreConfig();
    if(!cfg){
      cfg=await cofreCriar();
      return;
    }
    if(cfg.credential_id){toast('A biometria/Windows Hello já está configurada neste cofre.',4200);return;}
    await cofreAtivarBiometria(cfg);
  }catch(e){toast('Cofre: '+(e?.message||e),5500);}
};
function cofreLuhn(n){
  let s=0,alt=false;
  for(let i=n.length-1;i>=0;i--){
    let d=+n[i]; if(alt){d*=2;if(d>9)d-=9;} s+=d; alt=!alt;
  }
  return s%10===0;
}
async function cofreSalvarPan(cartao){
  const v=await cofreCampos('Guardar número de '+cartao.nome,
    'Digite somente o número do cartão. O CVV/CVC não é aceito pelo Dueto.',
    [{name:'pan',label:'Número completo',type:'password',inputMode:'numeric',maxLength:23}],
    'Criptografar e salvar');
  if(!v) return null;
  const pan=String(v.pan||'').replace(/\D/g,''); v.pan='';
  if(pan.length<13||pan.length>19||!cofreLuhn(pan)){toast('Número de cartão inválido.',4500);return null;}
  if(cartao.final4 && !pan.endsWith(String(cartao.final4))){
    toast('O número não termina em '+cartao.final4+'. Confira antes de salvar.',5200);return null;
  }
  const e=await cofreEncryptJSON(COFRE_ESTADO.key,{
    pan,
    validade_mes:cartao.validade_mes||null,
    validade_ano:cartao.validade_ano||null,
    versao:1,
    salvo_em:new Date().toISOString()
  });
  const {data,error}=await sb.from('cartoes_cofre').upsert({
    grupo_id:GRUPO,user_id:USER.id,cartao_id:cartao.id,
    payload_ciphertext:e.ct,payload_iv:e.iv,versao:1,atualizado_em:new Date().toISOString()
  },{onConflict:'user_id,cartao_id'}).select().single();
  if(error) throw error;
  return data;
}
function cofreFmtPan(pan){return String(pan).replace(/(.{4})/g,'$1 ').trim();}
function cofreRevelar(cartao,payload){
  cofreMascararTudo();
  const set=(id,v)=>{const el=document.getElementById(id);if(el)el.textContent=v==null?'—':v;};
  const ciclo=cicloDe(cartao.nome,MREF);
  const total=totalVisualCartao(cartao.nome,MREF);
  const lim=cartao.limite==null?null:+cartao.limite;
  const disp=cartao.limite_disponivel==null
    ? (lim==null?null:Math.max(0,lim-total)) : +cartao.limite_disponivel;
  const fecha=ciclo?.fecha?dataCurta(ciclo.fecha):(cartao.dia_fecha?'dia '+cartao.dia_fecha:'—');
  const vence=ciclo?.vence?dataCurta(ciclo.vence):(cartao.dia_venc?'dia '+cartao.dia_venc:'—');
  const final=cartao.final4?('•••• '+cartao.final4):'—';
  const vm=payload.validade_mes||cartao.validade_mes, va=payload.validade_ano||cartao.validade_ano;
  const validade=(vm&&va)?String(vm).padStart(2,'0')+'/'+String(va).slice(-2):'—';

  set('cofre_banco_'+cartao.id,cartao.banco||cartao.nome);
  set('cofre_disp_'+cartao.id,disp==null?'—':BRL(disp));
  set('cofre_final_front_'+cartao.id,final);
  set('cofre_titular_'+cartao.id,cartao.nome_impresso||cartao.titular||'—');
  set('cofre_nome_'+cartao.id,cartao.nome);
  set('cofre_fatura_'+cartao.id,BRL(total));
  set('cofre_resp_'+cartao.id,cartao.responsavel_fatura_atual&&
    cartao.responsavel_fatura_atual!=='Banco conferido'&&cartao.fatura_competencia===MREF
    ? cartao.responsavel_fatura_atual : '');
  set('cofre_vence_'+cartao.id,vence);
  set('cofre_fecha_'+cartao.id,fecha);
  set('cofre_limite_'+cartao.id,lim==null?'—':BRL(lim));
  set('cofre_final_back_'+cartao.id,cartao.final4||'—');
  set('cofre_validade_'+cartao.id,validade);
  set('cofre_pan_'+cartao.id,cofreFmtPan(payload.pan));

  const eye=document.getElementById('cofre_eye_'+cartao.id);
  const scene=document.getElementById('cofre_scene_'+cartao.id);
  const locked=document.getElementById('cofre_locked_'+cartao.id);
  if(eye){
    eye.textContent='🙈'; eye.title='Esconder e bloquear';
    eye.setAttribute('aria-label','Esconder e bloquear'); eye.classList.add('open');
  }
  if(scene) scene.classList.add('cofre-open');
  if(locked) locked.style.display='none';
  COFRE_ESTADO.visivel=cartao.id;
}
async function cofreAutenticarOlho(){
  let cfg=await cofreConfig();
  if(!cfg){
    cfg=await cofreCriar();
    if(!cfg) return false;
    // A criação já tenta registrar a biometria e deixa a chave aberta.
    return cofreEstaAberto();
  }

  // Quando já existe biometria, TODO clique para mostrar pede autenticação.
  if(cfg.credential_id && await cofreBiometriaPossivel()){
    const ok=await cofreDesbloquearBiometria(cfg);
    if(!ok) toast('Biometria cancelada ou não reconhecida.',3500);
    return ok;
  }

  // Se o aparelho suporta biometria mas ela ainda não foi configurada,
  // usa a senha uma vez para cadastrar o autenticador.
  if(await cofreBiometriaPossivel()){
    const ok=await cofreDesbloquearSenha(cfg);
    if(!ok) return false;
    const bio=await cofreAtivarBiometria(cfg);
    return bio || cofreEstaAberto();
  }

  // Fallback somente para dispositivos sem WebAuthn/biometria compatível.
  return cofreDesbloquearSenha(cfg);
}

window.toggleCofreCartao=async(id)=>{
  try{
    if(COFRE_ESTADO.visivel===id){
      cofreBloquear();
      toast('Dados protegidos novamente.',2500);
      return;
    }

    const cartao=D.cartoes.find(c=>c.id===id); if(!cartao)return;

    if(DEMO_MODE){
      cofreRevelar(cartao,{
        pan:cartao.demo_pan||'4111111111111111',
        validade_mes:cartao.validade_mes,
        validade_ano:cartao.validade_ano
      });
      toast('Modo demo — autenticação simulada, dados fictícios.',2600);
      return;
    }

    if(!isSecureContext) return toast('O cofre só funciona em HTTPS.',4500);

    const ok=await cofreAutenticarOlho();
    if(!ok)return;

    let {data:row,error}=await sb.from('cartoes_cofre').select('*').eq('cartao_id',id).maybeSingle();
    if(error) throw error;
    if(!row) row=await cofreSalvarPan(cartao);
    if(!row)return;

    const payload=await cofreDecryptJSON(COFRE_ESTADO.key,row);
    cofreRevelar(cartao,payload);
    toast('Dados exibidos. Toque no olho novamente para bloquear.',3500);
  }catch(e){
    console.error(e);
    cofreBloquear();
    toast('Não consegui abrir o cofre: '+(e?.message||e),6200);
  }
};
window.abrirCofreCartao=id=>window.toggleCofreCartao(id);
window.bloquearCofre=()=>{cofreBloquear();toast('Cofre bloqueado');};

/* Ajustes pontuais da aba Fatura — cobrança que o cálculo não previu (ex.:
   "YouTube debitou de novo"), ou correção que não cabe em regra nenhuma.
   Categoria própria, nunca aparece no formulário geral de Lançamentos: só
   esta aba cria isso, e sempre SOMA — cobrança extra some, estorno abate —
   em cima de tudo o mais, sem depender de ciclo ou cálculo. */
function ajustesFatura(nome, k){
  const janela=janelaFatura(nome,k);
  const congelados=new Map();
  D.faturas_fechadas.filter(f=>f.cartao===nome).forEach(f=>
    (f.composicao?.ajustes||[]).forEach(a=>congelados.set(a.id,f.competencia)));
  return D.lancamentos.filter(l=>
    !l.protegido && (l.cartao||'')===nome &&
    l.categoria==='Ajuste Fatura' &&
    lancamentoPertenceAoCiclo(l,k,janela,congelados.get(l.id)));
}
/* Quais ajustes ainda somam: todos, a não ser que a fatura tenha sido marcada
   no Painel — aí os que já existiam estão dentro da foto. */
function ajusteConta(l, real){ return depoisDaFoto(l, real && real.foto); }
function somaAjustesFatura(nome, k, real){
  if(real===undefined) real=faturaLancada(nome,k);
  return ajustesFatura(nome,k).filter(l=>ajusteConta(l,real))
    .reduce((s,l)=> s + (l.tipo==='Entrada' ? -(+l.valor) : +l.valor), 0);
}

/* Quando uma fatura é paga, congela a composição. Futuro continua dinâmico. */
function composicaoFatura(nome,k){
  const parcelas=D.parcelamentos.filter(p=>(p.cartao||'')===nome && parcelaCaiEm(p,k))
    .map(p=>({id:p.id,descricao:p.descricao,valor_parcela:+p.valor_parcela,total_parcelas:p.total_parcelas,
      restantes:p.restantes,primeira_fatura:p.primeira_fatura,competencias:Array.isArray(p.competencias)?p.competencias:null}));
  const assinaturas=assinaturasDaFatura(nome,k).filter(x=>x.vz>0).map(x=>({
    id:x.a.id,descricao:x.a.descricao,valor:+x.a.valor,dia:x.a.dia||null,vz:x.vz,auto:x.auto,
    manual:!!x.ex,ativo_desde:x.a.ativo_desde||null,cancelado_em:x.a.cancelado_em||null
  }));
  const avulsos=itensAvistaFatura(nome,k).map(l=>({
    id:l.id,data:l.data,descricao:l.descricao,valor:+l.valor,tipo:l.tipo,categoria:l.categoria
  }));
  const reports=reportsFatura(nome,k).map(l=>({
    id:l.id,data:l.data,descricao:l.descricao,valor:+l.valor,tipo:l.tipo,categoria:l.categoria
  }));
  const terceiros=D.terceiros.filter(t=>t.cartao===nome &&
    t.competencia===mLabel(k)).map(t=>({
      id:t.id,pessoa:t.pessoa,descricao:t.descricao,valor:+t.valor,competencia:t.competencia
    }));
  const ajustes=ajustesFatura(nome,k).map(l=>({
    id:l.id,data:l.data,descricao:l.descricao,valor:+l.valor,tipo:l.tipo
  }));
  return {parcelas,assinaturas,avulsos,reports,terceiros,ajustes,terceiros_diretos:terceirosDiretosFatura(nome,k)};
}
async function congelarFatura(nome,k,valorForcado){
  if(DEMO_MODE){toast('Modo demo: nenhuma alteração é salva.',3000);return null;}
  if(FALTANDO.includes('faturas_fechadas')) return null;
  const existente=faturaFechada(nome,k); if(existente) return existente;
  const ciclo=cicloDe(nome,k), jan=janelaFatura(nome,k);
  if((ciclo?.fecha||jan?.fim||'')>hoje()){
    toast('Fatura ainda aberta. Aguarde o fechamento antes de marcar como paga.',5000);
    return null;
  }
  const comp=composicaoFatura(nome,k);
  const terc=somaValores(comp.terceiros)+somaValores(comp.terceiros_diretos||[]);
  const rep=comp.reports.reduce((s,x)=>s+ +x.valor,0);
  const resumo=resumoFatura(nome,k);
  if(resumo.fonte==='banco'&&!resumo.conciliada){
    toast('Fatura não conciliada: '+BRL(resumo.diferenca)+' de diferença. Confira a composição antes de congelar.',6000);
    return null;
  }
  const valores=repartirFatura({
    banco:faturaBancoInformada(nome,k),terceiros:terc,reports:rep,
    modelado:resumo.propria,forcado:valorForcado
  });
  if(valores.erro){toast(valores.erro+' Confira os valores antes de fechar.',5000);return null;}
  const linha={grupo_id:GRUPO,cartao:nome,competencia:k,fecha:ciclo?.fecha||jan?.fim||null,
    vence:ciclo?.vence||null,sua_parte:valores.sua_parte,total_real:valores.total_real,
    composicao:comp,criado_por:USER?.id||null};
  // INSERT, nunca UPSERT: duas sessões não podem sobrescrever uma fotografia histórica.
  const {data,error}=await sb.from('faturas_fechadas')
    .insert(linha).select().single();
  if(error){ toast('Não consegui congelar a fatura: '+error.message,5000); return null; }
  const i=D.faturas_fechadas.findIndex(x=>x.id===data.id);
  if(i>=0) D.faturas_fechadas[i]=data; else D.faturas_fechadas.push(data);
  cacheSave(); return data;
}
/* Parcela de uma compra simulada neste mês. Independe de cartão escolhido:
   uma compra sem cartão definido ainda pesa no orçamento. */
function parcelaExtra(k, extra){
  return extra && parcelaCaiEm(extra,k) ? +extra.valor_parcela : 0;
}

/* Cartão que vence no dia 1 é pago com a sobra do último dia do mês anterior.
   Ou seja: o dinheiro sai do mês k para cobrir a fatura de k+1. O total do mês
   precisa seguir a mesma regra dos blocos por data, senão os dois discordam. */
const venceNoDia1 = nome => {
  const c=D.cartoes.find(x=>x.nome===nome);
  return !!c && +c.dia_venc===1;
};

/* Soma das faturas que saem do caixa neste mês. */
function totFaturas(k, extra){
  const nomes=new Set(D.cartoes.filter(c=>c.ativo).map(c=>c.nome));
  D.lancamentos.filter(l=>ym(l.data)===k&&l.cartao).forEach(l=>nomes.add(l.cartao));
  D.parcelamentos.forEach(p=>{ if(p.cartao) nomes.add(p.cartao); });
  D.assinaturas.forEach(a=>{ if(a.projetar&&a.cartao) nomes.add(a.cartao); });
  let t=0;
  nomes.forEach(n=>{ t += venceNoDia1(n) ? faturaCartao(n,addM(k,1)) : faturaCartao(n,k); });
  return t + parcelaExtra(k,extra);
}


/* Projeção do casal: renda menos contas fixas e faturas. Sem envelopes, sem casa. */
function fluxo(n=24, extra, ini){
  let acc=0;
  return horizon(n,ini).map(k=>{
    /* Mesma régua da aba Saldo do Painel: renda contra conta fixa, crediário
       e fatura de cartão. Gasto avulso não entra — ele vive na aba
       Planejamento e no Extrato, e não decide saldo. */
    const renda=totRenda(k), credi=totCrediario(k),
          fix=totFixas()+credi, cart=totFaturas(k,extra);
    const real=D.cartoes.some(c=>faturaLancada(c.nome,k));
    const out=fix+cart, sal=renda-out; acc+=sal;
    return {k,renda,fix,credi,cart,real,par:parcelasMes(k,extra),ass:totAssin(),
            out,sal,acc,pct:renda?out/renda:0};
  });
}

/* ---- Cenário da casa: só usado na aba dedicada ---- */
const totCasa = () => D.casa_itens.filter(i=>i.ativo).reduce((s,i)=>s+ +i.valor,0);
function fluxoCasa(n=24, extra, ini){
  let acc=0;
  return horizon(n,ini).map(k=>{
    const av=avulsosDoMes(k);
    const avIn =av.filter(l=>l.tipo==='Entrada').reduce((s,l)=>s+ +l.valor,0);
    const avOut=av.filter(l=>l.tipo==='Saída').reduce((s,l)=>s+ +l.valor,0);
    const renda=totRenda(k)+avIn, fix=totFixas()+avOut, cart=totFaturas(k,extra), casa=totCasa();
    const out=fix+cart+casa, sal=renda-out; acc+=sal;
    return {k,renda,fix,cart,casa,par:parcelasMes(k,extra),ass:totAssin(),
            out,sal,acc,pct:renda?out/renda:0};
  });
}

/* ---- Eventos do calendário ----
   Os financeiros são derivados dos cadastros, não gravados: assim nunca
   ficam desatualizados quando você muda um valor ou uma data. */
function eventosDoDia(k, d){
  const data = k+'-'+String(d).padStart(2,'0');
  const ult = d===ultimoDiaDoMes(k);
  const ev=[];
  D.rendas.filter(r=>r.ativo&&!r.protegida).forEach(r=>{
    const dia=Math.min(+r.dia||1, ultimoDiaDoMes(k));
    if(dia===d) ev.push({t:'entrada',txt:r.descricao,v:+r.valor,quem:r.quem});
  });
  D.rendas.filter(r=>r.ativo&&r.protegida&&!(r.encerra_em&&k>=ym(r.encerra_em))).forEach(r=>{
    const dia=Math.min(+r.dia||1, ultimoDiaDoMes(k));
    if(dia===d) ev.push({t:'protegido',txt:r.descricao,v:+r.valor});
  });
  D.beneficios.filter(b=>b.ativo).forEach(b=>{
    const dia=Math.min(+b.dia||1, ultimoDiaDoMes(k));
    if(dia===d) ev.push({t:'beneficio',txt:b.descricao,v:+b.valor,quem:b.quem});
  });
  D.fixas.filter(f=>f.ativo).forEach(f=>{
    const dia=Math.min(+f.dia||1, ultimoDiaDoMes(k));
    if(dia===d) ev.push({t:'saida',txt:f.descricao,v:+f.valor});
  });
  D.cartoes.filter(c=>c.ativo&&+c.dia_venc===d).forEach(c=>{
    const v=faturaCartao(c.nome,k);
    if(v>0) ev.push({t:'fatura',txt:'Fatura '+c.nome,v,cartao:c.nome});
  });
  if(ult){
    D.cartoes.filter(c=>c.ativo&&+c.dia_venc===1).forEach(c=>{
      const v=faturaCartao(c.nome,addM(k,1));
      if(v>0) ev.push({t:'reserva',txt:'Reservar p/ fatura '+c.nome,v});
    });
  }
  D.agenda.filter(a=>a.data===data).forEach(a=>
    ev.push({t:a.tipo,txt:a.titulo,v:a.valor?+a.valor:null,id:a.id,
             feito:a.concluido,obs:a.observacao,quem:a.quem}));
  D.lancamentos.filter(l=>l.data===data).forEach(l=>
    ev.push({t:'lancado',txt:l.descricao,v:+l.valor,
             entrada:l.tipo==='Entrada',id:l.id}));
  return ev;
}

/* ---- Ligação entre o previsto (blocos) e o realizado (lançamentos) ---- */
const MARCA_PAINEL='Marcado no painel a partir do previsto';
const veioDoPainel = l => (l.observacao||'')===MARCA_PAINEL;
const ultimoDiaDoMes = k => new Date(+k.slice(0,4), +k.slice(5,7), 0).getDate();
/* Data em que o dinheiro sai de fato. Na reserva de fatura que vence dia 1,
   o pagamento acontece no último dia do mês anterior. */
function dataEfetiva(it, k, dia){
  if(it.tipo==='reserva') return k+'-'+String(ultimoDiaDoMes(k)).padStart(2,'0');
  return dataDoItem(it,k,dia);
}
function dataDoItem(it, k, dia){
  if(it.tipo==='reserva') return it.competencia+'-01';
  const d=Math.min(dia, ultimoDiaDoMes(k));
  return k+'-'+String(d).padStart(2,'0');
}
/* Qualquer lançamento ligado ao item — confirmado ou ainda previsto. */
function lancRelacionado(it, k){
  if(it.tipo==='avulso'){
    const l=D.lancamentos.find(x=>x.id===it.lancId);
    return l ? {valor:+l.valor, itens:[l]} : null;
  }
  if(it.tipo==='cartao')  return faturaLancada(it.cartao, k);
  if(it.tipo==='reserva') return faturaLancada(it.cartao, it.competencia);
  const ls = D.lancamentos.filter(x=>mesDeCaixa(x)===k && x.descricao===it.desc
                                     && (x.tipo===(it.tipo==='renda'?'Entrada':'Saída')));
  return ls.length ? {valor:ls.reduce((s,l)=>s+ +l.valor,0), itens:ls} : null;
}
/* O item já ACONTECEU?
   Vale se você marcou aqui no painel — mesmo adiantado, pagar antes é pagar.
   Vindo de outra origem (carga inicial, importação), só vale se a data já
   passou: algo lançado para o mês que vem não pode ter sido pago. */
const confirmado = l => l.status==='Confirmado' &&
  (veioDoPainel(l) || String(l.data) <= hoje());
function lancDoItem(it, k){
  const r = lancRelacionado(it,k);
  if(!r) return null;
  const feitos = r.itens.filter(confirmado);
  return feitos.length ? {valor:feitos.reduce((s,l)=>s+(l.tipo==='Entrada'?-l.valor:+l.valor),0), itens:feitos} : null;
}
function montaLanc(it, k, dia){
  const dataMov = k===ym(hoje()) ? hoje() : dataDoItem(it,k,dia);
  return {data: dataMov,
          descricao: it.desc,
          categoria: it.categoria||'Outros',
          tipo: it.tipo==='renda' ? 'Entrada' : 'Saída',
          quem: it.quem||'Casal',
          cartao: it.cartao||null,
           ...(it.tipo==='cartao'||it.tipo==='reserva' ? {competencia_fatura:it.competencia||k}:{}),
          valor: +it.valor,
          status: 'Confirmado',
          protegido: false, beneficio: false,
          observacao: MARCA_PAINEL,
          criado_por: USER?.id||null};
}

/* ---- Amortização de financiamento (tabela Price) ---- */
/* A taxa publicada no contrato vem arredondada (ex.: 2,19%), e com ela o
   saldo não fecha em zero na última parcela. A taxa real é a que reproduz
   exatamente a parcela contratada — é ela que o banco usa. Deduzimos por
   busca binária a partir de valor financiado, parcela e prazo. */
function taxaEfetiva(f){
  const PV=+f.valor_financiado, PMT=+f.valor_parcela, n=+f.total_parcelas;
  if(!PV||!PMT||!n) return +f.taxa_mensal||0;
  const pmt=i=> i>0 ? PV*i/(1-Math.pow(1+i,-n)) : PV/n;
  if(pmt(0.0000001)>PMT) return +f.taxa_mensal||0;
  let lo=0.0000001, hi=1;
  for(let k=0;k<200;k++){ const mid=(lo+hi)/2; if(pmt(mid)>PMT) hi=mid; else lo=mid; }
  return (lo+hi)/2;
}
function tabelaAmortizacao(f){
  const i=taxaEfetiva(f), PMT=+f.valor_parcela, n=+f.total_parcelas;
  let saldo=+f.valor_financiado;
  const ini=new Date(f.primeira_parcela+'T12:00:00');
  const linhas=[];
  for(let k=1;k<=n;k++){
    const d=new Date(ini); d.setMonth(d.getMonth()+(k-1));
    const juros=saldo*i, amort=PMT-juros, fim=Math.max(0,saldo-amort);
    linhas.push({k, venc:d, ini:saldo, juros, amort, fim, paga:k<=+f.parcelas_pagas});
    saldo=fim;
  }
  return linhas;
}
function resumoFin(f){
  const L=tabelaAmortizacao(f);
  const pagas=+f.parcelas_pagas, n=+f.total_parcelas, PMT=+f.valor_parcela;
  const restantes=n-pagas;
  /* Saldo devedor = valor presente das parcelas que faltam, na taxa do contrato.
     É o que o banco cobra para quitar hoje (cláusula de liquidação antecipada). */
  const saldo = pagas<n ? L[pagas].ini : 0;
  const nominal = PMT*restantes;
  return {linhas:L, pagas, restantes, saldo, nominal,
          economiaQuitar: nominal-saldo,
          jurosPagos: L.slice(0,pagas).reduce((s,x)=>s+x.juros,0),
          jurosFuturos: L.slice(pagas).reduce((s,x)=>s+x.juros,0),
          totalContrato: PMT*n, ultima: L[n-1]?.venc};
}
/* Antecipação de parcelas.
   A escolha de QUAIS parcelas antecipar muda o resultado:
     - as ÚLTIMAS rendem mais desconto (estão mais longe, carregam mais juros)
       e encurtam o contrato;
     - as PRÓXIMAS descontam menos, mas aliviam o caixa dos meses seguintes.
   O contrato prevê quitação a valor presente pela taxa da operação. */
function anteciparPlano(f, opt){
  const L=tabelaAmortizacao(f), i=taxaEfetiva(f), PMT=+f.valor_parcela;
  const pend=L.filter(l=>!l.paga);
  /* quantas antecipar de cada ponta, sem deixar as duas se sobreporem */
  let prox=Math.max(0, Math.min(+opt.prox||0, pend.length));
  let ult =Math.max(0, Math.min(+opt.ult ||0, pend.length-prox));
  const sel=[...pend.slice(0,prox), ...(ult?pend.slice(-ult):[])];
  const N=sel.length;

  const pagamento = opt.data ? new Date(opt.data+'T12:00:00') : new Date();
  const diaria = Math.pow(1+i, 1/30)-1;
  let custo=0;
  const itens = sel.map(l=>{
    const dias = Math.max(0, Math.round((l.venc-pagamento)/86400000));
    const vp = PMT/Math.pow(1+diaria, dias);
    custo += vp;
    return {k:l.k, venc:l.venc, dias, vp, desconto:PMT-vp,
            ponta: prox && l.k<=pend[prox-1]?.k ? 'próxima' : 'última'};
  });
  const escolhidas=new Set(sel.map(l=>l.k));
  const restantes = pend.filter(l=>!escolhidas.has(l.k));
  return {n:N, prox, ult, itens, custo, nominal:PMT*N, economia:PMT*N-custo,
          pagamento, restantes,
          novaUltima: restantes.length?restantes[restantes.length-1].venc:null,
          qtdRestante: restantes.length,
          maxPend: pend.length,
          mesesLiberados: new Set(sel.map(l=>ym(l.venc.toISOString().slice(0,10))))};
}

const anteciparN=(f,N)=>{
  const p=anteciparPlano(f,{prox:0,ult:N});
  return {n:p.n, custoHoje:p.custo, nominal:p.nominal, economia:p.economia, novaUltima:p.novaUltima};
};

/* ---- Fluxo por dia de pagamento ---- */
/* ---- Fluxo por dia de pagamento ---- */
/* Lançamentos que não correspondem a nenhum cadastro — compra combinada
   para pagar dia 20, fiado na mercearia, um extra que caiu. Eles existem só
   como lançamento, e por isso não apareciam no fluxo por data nem na conta
   do mês. Aqui eles entram. */
function avulsosDoMes(k){
  const nomesFixas = new Set(D.fixas.filter(f=>f.ativo).map(f=>f.descricao));
  const nomesRendas = new Set(D.rendas.filter(r=>r.ativo).map(r=>r.descricao));
  const cartoesAtivos = new Set(D.cartoes.filter(c=>c.ativo).map(c=>c.nome));
  return D.lancamentos.filter(l=>{
    if(mesDeCaixa(l)!==k) return false;
    if(l.beneficio || l.protegido || categoriaNeutra(l.categoria)) return false;
    // VA/Reports e movimentações neutras não integram o orçamento do casal.
    /* Qualquer lançamento com cartão marcado já faz parte da fatura daquele
       cartão — categoria Cartão, Ajuste Fatura, Compras, tanto faz. Nunca
       deve contar de novo como linha solta do dia a dia. */
    if(l.cartao && cartoesAtivos.has(l.cartao)) return false;
    if(l.tipo==='Saída'   && nomesFixas.has(l.descricao))  return false;     // é conta fixa
    if(l.tipo==='Entrada' && nomesRendas.has(l.descricao)) return false;     // é renda
    return true;
  });
}

/* Já saiu/entrou na conta? Então o saldo conferido já conta com isso. */
function aindaVaiAcontecer(l){
  return l.status==='Projetado' || String(l.data) > hoje();
}
/* Dois modos, mesmas datas e mesma estrutura:
   - SALDO (padrão): só renda, conta fixa e fatura de cartão. É daqui que sai
     o saldo do mês, e é o que a Projeção, a Amortização e o Dashboard usam.
     Gasto avulso NUNCA entra — nem o de data futura.
   - PLANEJAMENTO: igualzinho, mais os lançamentos marcados "mostrar na
     gaveta", tanto o que já foi pago quanto o que ainda vai. Serve pra
     planejar e conferir o mês; não vale como saldo e não vai pra lugar
     nenhum que decida dinheiro. */
function blocosDoMes(k, comPlanejado){
  const cartoes = D.cartoes.length?D.cartoes:[];
  const dias = new Set();
  rendaAtiva(k).forEach(r=>dias.add(+r.dia||1));
  D.fixas.filter(f=>f.ativo).forEach(f=>dias.add(+f.dia||1));
  /* Só cria uma gaveta na data do cartão quando existe valor do casal
     naquela fatura. Cartão 100% de terceiro não pode gerar uma gaveta vazia. */
  cartoes.forEach(c=>{
    if(c.ativo && +c.dia_venc>1 && faturaCartao(c.nome,k)>0) dias.add(+c.dia_venc);
  });
  crediariosDoMes(k).forEach(p=>dias.add(diaDoCrediario(p,k)));
  /* Os blocos são as datas em que há compromisso: renda, conta fixa e
     vencimento de fatura. Gasto avulso NÃO cria bloco — senão uma gasolina
     do dia 2 virava um "bloco dia 02" que não é data de entrada nenhuma. */
  const avulsos = comPlanejado ? avulsosDoMes(k).filter(l=>l.na_gaveta) : [];
  dias.add(31);
  const ordenados=[...dias].filter(d=>d>1).sort((a,b)=>a-b);
  /* Compromisso do dia 1 não some: cai no primeiro bloco do mês. Antes a
     lista de dias jogava fora o dia 1 e a conta nunca aparecia em lugar
     nenhum do fluxo. */
  const primeiro = ordenados[0];
  const noDia = (d, dia) => (+d||1)===dia || ((+d||1)<=1 && dia===primeiro);

  return ordenados.map(dia=>{
    const ultimo = dia===Math.max(...ordenados);
    const entradas = rendaAtiva(k).filter(r=>noDia(r.dia,dia))
      .map(r=>({desc:r.descricao,valor:+r.valor,quem:r.quem,
                tipo:'renda',categoria:'Salário/Renda'}));
    const saidas = D.fixas.filter(f=>f.ativo&&noDia(f.dia,dia))
      .map(f=>({desc:f.descricao,valor:+f.valor,tipo:'fixa',
                categoria:f.categoria||'Outros',quem:'Casal'}));
    crediariosDoMes(k).filter(p=>noDia(diaDoCrediario(p,k),dia)).forEach(p=>{
      const qual=mesesDaParcela(p).indexOf(k)+1;
      const jaPagas=(+p.total_parcelas||0)-(+p.restantes||0);
      saidas.push({desc:p.descricao+(p.total_parcelas?` (${jaPagas+qual}/${p.total_parcelas})`:''),
                   valor:+p.valor_parcela, tipo:'credi', categoria:'Crediário', quem:p.responsavel||'Casal'});
    });
    cartoes.forEach(c=>{
      if(!c.ativo || +c.dia_venc!==dia) return;
      const v=faturaCartao(c.nome,k);
      if(v>0) saidas.push({desc:'Fatura '+c.nome+' — parte casal',valor:v,tipo:'cartao',
                           cartao:c.nome,categoria:'Cartão',quem:'Casal'});
    });
    /* Regra: fatura que vence no dia 1 é paga com o que sobra do último dia do mês anterior. */
    if(ultimo){
      cartoes.forEach(c=>{
        if(!c.ativo || +c.dia_venc!==1) return;
        const prox=addM(k,1);
        const v=faturaCartao(c.nome,prox);
        if(v>0) saidas.push({desc:'Reserva p/ fatura '+c.nome+' (vence 01/'+mLabel(prox).slice(0,2)+')',
                             valor:v,tipo:'reserva',cartao:c.nome,categoria:'Cartão',
                             quem:'Casal',competencia:prox});
      });
    }
    /* Avulso não cria bloco: cai no primeiro bloco com dia >= a data dele.
       O que ainda vai acontecer é compromisso e entra na conta do bloco.
       No modo Planejamento ele entra na conta do bloco; no modo Saldo não
       entra nenhum, porque o saldo é só renda, fixa e fatura. */
    (comPlanejado?avulsos:[]).forEach(l=>{
      const d0=+String(l.data).slice(8,10);
      const d = ordenados.find(x=>x>=d0) ?? ordenados[ordenados.length-1];
      if(d!==dia) return;
      const it={desc:l.descricao, valor:+l.valor, tipo:'avulso', lancId:l.id,
                categoria:l.categoria||'Outros', quem:l.quem||'Casal',
                cartao:l.cartao||null, status:l.status, dataReal:l.data,
                planejado:true, jaPago:!aindaVaiAcontecer(l),
                entrada:l.tipo==='Entrada'};
      (it.entrada?entradas:saidas).push(it);
    });
    const tIn=entradas.reduce((s,x)=>s+x.valor,0);
    const tOut=saidas.reduce((s,x)=>s+x.valor,0);
    return {dia,label:ultimo?'Último dia útil':'Dia '+String(dia).padStart(2,'0'),
            entradas,saidas,tIn,tOut,saldo:tIn-tOut,ultimo};
  });
}

/* REGRA DO CASAL: toda fatura que vence no dia 1 é paga com o pagamento do
   último dia do mês anterior. Então, para efeito de caixa, o dinheiro sai no
   mês anterior — mesmo que o lançamento esteja datado no dia 1. */
function mesDeCaixa(l){
  // Somente o pagamento da fatura usa a reserva do mês anterior.
  if(l.cartao&&venceNoDia1(l.cartao)&&l.categoria==='Cartão'&&l.tipo==='Saída'&&/^\d{4}-\d{2}$/.test(l.competencia_fatura||''))
    return addM(l.competencia_fatura,-1);
  return mesDeCaixaCore(l,!!l.cartao && venceNoDia1(l.cartao));
}

/* Reports é dinheiro protegido: entra, paga coisas alocadas a ele, e o que
   sobra não é do orçamento do casal. Precisa ser visível, senão dinheiro
   se move sem ninguém ver. */
function reportsMes(k){
  /* Reports é legado do antigo trabalho: só entra aqui o que estiver
     explicitamente na categoria Reports. "protegido" sozinho também serve
     para reservas/caixinhas e não pode mais ser sinônimo de Reports. */
  const ls=D.lancamentos.filter(l=>mesDeCaixa(l)===k && l.protegido && l.categoria==='Reports');
  const ent=ls.filter(l=>l.tipo==='Entrada').reduce((s,l)=>s+ +l.valor,0);
  const sai=ls.filter(l=>l.tipo==='Saída');
  const tot=sai.reduce((s,l)=>s+ +l.valor,0);
  const rendaRep=D.rendas.filter(r=>r.ativo&&r.protegida&&
    !(r.encerra_em && k>=ym(r.encerra_em))).reduce((s,r)=>s+ +r.valor,0);
  return {ent,sai,tot,saldo:ent-tot,previsto:rendaRep,
          temMovimento: ls.length>0,
          encerrado: rendaRep===0 && ent===0};
}
function reservasMes(k){
  const ls=D.lancamentos.filter(l=>mesDeCaixa(l)===k && l.protegido && l.categoria==='Reserva');
  const ent=ls.filter(l=>l.tipo==='Entrada').reduce((s,l)=>s+ +l.valor,0);
  const sai=ls.filter(l=>l.tipo==='Saída');
  const tot=sai.reduce((s,l)=>s+ +l.valor,0);
  return {ent,sai,tot,saldo:ent-tot,temMovimento:ls.length>0};
}

function realizado(k){
  /* Base de CAIXA: compras no crédito pertencem à fatura, não ao dia da compra.
     Transferências e reembolsos continuam no extrato bancário, não na renda. */
  const ls=D.lancamentos.filter(l=>mesDeCaixa(l)===k && l.status==='Confirmado');
  const orc=movimentoOrcamentario;
  const ent=ls.filter(l=>l.tipo==='Entrada'&&orc(l)).reduce((s,l)=>s+ +l.valor,0);
  const sai=ls.filter(l=>l.tipo==='Saída'&&orc(l)).reduce((s,l)=>s+ +l.valor,0);
  const va=ls.filter(l=>l.beneficio).reduce((s,l)=>s+ +l.valor,0);
  const reembolsos=ls.filter(l=>l.tipo==='Entrada' && /^Reembolso/i.test(l.categoria||''))
    .reduce((s,l)=>s+ +l.valor,0);
  const porCat={};
  ls.filter(l=>l.tipo==='Saída'&&orc(l)).forEach(l=>porCat[l.categoria]=(porCat[l.categoria]||0)+ +l.valor);
  return {ent,sai,va,reembolsos,sal:ent-sai,n:ls.length,porCat,temDados:ls.some(orc)};
}

/* =====================================================================
   BANCO — leitura, escrita e tempo real
   ===================================================================== */
function setSync(s){SYNC=s;const d=$('syncdot');if(d){d.className='dot '+s;
  $('synctxt').textContent={on:'Sincronizado',busy:'Sincronizando…',off:'Sem conexão'}[s];}}

async function carregarTudo(){
  if(DEMO_MODE) return true;
  setSync('busy');
  try{
    const res = await Promise.all([
      ...TABELAS.map(t=>sb.from(t)
        .select(t==='snapshots'?'id,rotulo,automatico,linhas,criado_em,versao':'*')
        .eq('grupo_id',GRUPO)
        .order(t==='auditoria'?'quando':'id',{ascending:false})
        .limit(t==='auditoria'?400:10000)),
      sb.from('config').select('*').eq('grupo_id',GRUPO).maybeSingle()
    ]);

    /* Tabela que ainda não existe no banco não pode derrubar o app inteiro:
       vira lista vazia e o resto carrega normalmente. */
    const faltando=[];
    const ehTabelaAusente = e => e && (e.code==='PGRST205' || e.code==='42P01' ||
      /could not find the table|does not exist|schema cache/i.test(e.message||''));

    const grave = res.find(r=>r.error && !ehTabelaAusente(r.error));
    if(grave) throw grave.error;

    TABELAS.forEach((t,i)=>{
      if(res[i].error){ D[t]=[]; faltando.push(t); }
      else D[t]=res[i].data||[];
    });

    if(res[TABELAS.length].error){ D.config=null; faltando.push('config'); }
    else D.config = res[TABELAS.length].data || null;

    if(!D.config && !faltando.includes('config')){
      const {data} = await sb.from('config').insert({grupo_id:GRUPO}).select().single();
      D.config = data;
    }
    D.lancamentos.sort((a,b)=>String(b.data).localeCompare(String(a.data)));
    cacheSave(); setSync('on');
    FALTANDO = faltando;
    /* Auditoria é opcional: sem ela o app segue normal e sem aviso global. */
    const faltandoVisivel = faltando.filter(t=>t!=='auditoria');
    if(faltandoVisivel.length) toast('Falta rodar a migração no banco: '+faltandoVisivel.join(', '), 6000);
    return true;
  }catch(e){
    setSync('off');
    if(cacheLoad()){ toast('Sem conexão — mostrando os últimos dados salvos'); return true; }
    throw e;
  }
}

/* Fechar o ciclo não equivale a pagar/conferir a fatura.
   Fotografias são criadas apenas quando o usuário confirma no Painel. */

async function inserir(tabela, linha){
  if(DEMO_MODE){ toast('Modo demo: nenhuma alteração é salva.',3000); return null; }
  const payload={...linha, grupo_id:GRUPO};
  if(tabela==='lancamentos' && payload.status==='Confirmado' && !payload.confirmado_em)
    payload.confirmado_em=new Date().toISOString();
  const {data,error} = await sb.from(tabela)
    .insert(payload).select().single();
  if(error){ toast('Erro ao salvar: '+error.message, 4200); return null; }
  D[tabela].push(data);
  if(tabela==='lancamentos') D.lancamentos.sort((a,b)=>String(b.data).localeCompare(String(a.data)));
  cacheSave(); return data;
}
async function atualizar(tabela, id, campos){
  if(DEMO_MODE){ toast('Modo demo: nenhuma alteração é salva.',3000); return null; }
  const patch={...campos};
  if(tabela==='lancamentos' && patch.status==='Confirmado' && !('confirmado_em' in patch))
    patch.confirmado_em=new Date().toISOString();
  const alvo = tabela==='config' ? sb.from('config').update(patch).eq('grupo_id',GRUPO)
                                 : sb.from(tabela).update(patch).eq('id',id);
  const {data,error} = await alvo.select().single();
  if(error){ toast('Erro ao atualizar: '+error.message, 4200); return null; }
  if(tabela==='config') D.config=data;
  else { const i=D[tabela].findIndex(x=>x.id===id); if(i>=0) D[tabela][i]=data; }
  cacheSave(); return data;
}
async function remover(tabela, id){
  if(DEMO_MODE){ toast('Modo demo: nenhuma alteração é salva.',3000); return false; }
  const {error} = await sb.from(tabela).delete().eq('id',id);
  if(error){ toast('Erro ao excluir: '+error.message, 4200); return false; }
  D[tabela]=D[tabela].filter(x=>x.id!==id); cacheSave(); return true;
}

let canal=null;
function ligarTempoReal(){
  if(canal) sb.removeChannel(canal);
  canal = sb.channel('grupo:'+GRUPO);
  [...TABELAS,'config'].forEach(t=>{
    canal.on('postgres_changes',
      {event:'*',schema:'public',table:t,filter:'grupo_id=eq.'+GRUPO},
      async payload => {
        // ignora eco das próprias escritas quando o dado já bate
        await carregarTudo();
        render();
        if(payload.eventType==='INSERT' && t==='lancamentos'){
          const l=payload.new;
          if(l && l.criado_por && l.criado_por!==USER.id)
            toast('Novo lançamento: '+l.descricao+' · '+BRL(l.valor));
        }
      });
  });
  canal.subscribe();
}

window.addEventListener('online', async()=>{ONLINE=true;await carregarTudo();render();toast('De volta online');});
window.addEventListener('offline', ()=>{ONLINE=false;setSync('off');});

/* =====================================================================
   AUTENTICAÇÃO
   ===================================================================== */
let MODO='entrar', LOGIN_PENDENTE=null;
function telaLogin(erro){
  $('root').innerHTML = `<div class="gate"><div class="gatebox">
    <div class="loginbrand"><img src="dueto-icon.svg" alt="" aria-hidden="true"><div>
      <h1>Dueto</h1>
      <p class="sub">Finanças a dois</p>
    </div></div>
    ${erro?`<div class="gateerr">${esc(erro)}</div>`:''}
    <div class="fld"><label for="em">E-mail</label>
      <input id="em" type="email" autocomplete="email" placeholder="voce@email.com"></div>
    <div class="fld"><label for="pw">Senha</label>
      <input id="pw" type="password" autocomplete="${MODO==='entrar'?'current-password':'new-password'}" placeholder="••••••••"></div>
    ${MODO==='criar'?`<div class="fld"><label for="cd">Código de convite</label>
      <input id="cd" placeholder="Ex.: FACC90F0"></div>
      <div class="fld"><label for="nm">Seu nome</label><input id="nm" placeholder="Maria"></div>`:''}
    <button class="btn" id="go">${MODO==='entrar'?'Entrar':'Criar conta e entrar no grupo'}</button>
    <div class="gatelink">
      ${MODO==='entrar'
        ? 'Recebeu um convite? <button id="alt">Criar conta</button>'
        : 'Já tem conta? <button id="alt">Entrar</button>'}
    </div>
  </div></div>`;
  $('alt').onclick=()=>{MODO=MODO==='entrar'?'criar':'entrar';telaLogin();};
  $('go').onclick=autenticar;
  $('pw').onkeydown=e=>{if(e.key==='Enter')autenticar();};
}

async function autenticar(){
  const email=$('em').value.trim(), senha=$('pw').value;
  if(!email||!senha) return telaLogin('Preencha e-mail e senha.');
  $('go').disabled=true; $('go').textContent='Aguarde…';
  try{
    if(MODO==='criar'){
      const codigo=$('cd').value.trim(), nome=$('nm').value.trim();
      if(!codigo||!nome){$('go').disabled=false;return telaLogin('Informe o código de convite e seu nome.');}
      const {error:e1}=await sb.auth.signUp({email,password:senha});
      if(e1) throw e1;
      const {error:e2}=await sb.auth.signInWithPassword({email,password:senha});
      if(e2) throw new Error('Conta criada. Se o projeto exige confirmação por e-mail, confirme e depois entre.');
      const {error:e3}=await sb.rpc('entrar_com_convite',{p_codigo:codigo,p_meu_nome:nome});
      if(e3) throw e3;
    }else{
      const {error}=await sb.auth.signInWithPassword({email,password:senha});
      if(error) throw error;
    }
    LOGIN_PENDENTE = MODO==='criar' ? 'conta_criada' : 'senha';
    await iniciar();
  }catch(e){
    const m = /Invalid login/i.test(e.message) ? 'E-mail ou senha incorretos.' : e.message;
    telaLogin(m);
  }
}

async function registrarLogin(metodo){
  if(!USER||!GRUPO||DEMO_MODE||FALTANDO.includes('login_historico')) return;
  const linha={
    grupo_id:GRUPO,user_id:USER.id,nome:EU||null,metodo:metodo||'senha',
    user_agent:String(navigator.userAgent||'').slice(0,500),
    plataforma:String(navigator.userAgentData?.platform||navigator.platform||'').slice(0,120),
    idioma:String(navigator.language||'').slice(0,32)
  };
  const {data,error}=await sb.from('login_historico').insert(linha).select().single();
  if(!error && data && Array.isArray(D.login_historico)) D.login_historico.unshift(data);
}

async function sair(){
  if(canal) sb.removeChannel(canal);
  cofreBloquear();
  const g=GRUPO;
  cacheClear(g);
  const {error}=await sb.auth.signOut();
  if(error){ toast('Não consegui encerrar a sessão: '+error.message,5000); return; }
  USER=null;GRUPO=null;EU=null;MODO='entrar';
  location.reload();
}

/* =====================================================================
   SIMULADOR DE COMPRA — simular, ver consequências, só então decidir
   ===================================================================== */
let SIM = {desc:'', total:1800, cartao:'', parcelas:6, quem:'Casal', inicio:null};

function simCalc(){
  const ini = SIM.inicio || addM(ym(hoje()),1);
  const parcela = SIM.parcelas>0 ? SIM.total/SIM.parcelas : 0;
  const extra = {valor_parcela:parcela, restantes:SIM.parcelas, primeira_fatura:ini+'-01'};
  const antes = fluxo(SIM.parcelas+2, null, ini);
  const depois= fluxo(SIM.parcelas+2, extra, ini);
  const linhas = depois.slice(0,SIM.parcelas).map((d,i)=>({
    k:d.k, antes:antes[i].sal, depois:d.sal, pct:d.pct, parcela:d.par-antes[i].par
  }));
  const pior = linhas.reduce((a,b)=>b.depois<a.depois?b:a, linhas[0]||{depois:0,k:ini});
  const maxPct = Math.max(...linhas.map(l=>l.pct), 0);
  const ultima = addM(ini, SIM.parcelas-1);
  const negativos = linhas.filter(l=>l.depois<0);
  const comCasa = [];
  return {ini,parcela,linhas,pior,maxPct,ultima,negativos,extra,comCasa};
}

function impactoHTML(){
  const c = simCalc();
  const veredito = c.negativos.length ? 'bad' : (c.maxPct>0.85 ? 'warn' : 'ok');
  const txt = c.negativos.length
    ? `Esta compra deixa ${c.negativos.length} ${c.negativos.length===1?'mês negativo':'meses negativos'} (${c.negativos.map(l=>mLabel(l.k)).join(', ')}). O orçamento não comporta nesse formato.`
    : c.maxPct>0.85
      ? `Cabe, mas aperta: no pior mês (${mLabel(c.pior.k)}) sobram ${BRL(c.pior.depois)} e o comprometimento chega a ${PCT(c.maxPct)}.`
      : `Cabe com folga. No pior mês (${mLabel(c.pior.k)}) ainda sobram ${BRL(c.pior.depois)}, com ${PCT(c.maxPct)} da renda comprometida.`;
  const aviso = c.comCasa.length
    ? `<div class="verdict warn" style="border-top:1px solid var(--rule)">Atenção ao comparar: ${c.comCasa.length}
       ${c.comCasa.length===1?'parcela cai':'parcelas caem'} depois que os encargos da casa começam
       (${mLabel(c.comCasa[0].k)}). Um parcelamento mais curto pode terminar antes disso e parecer mais folgado
       do que realmente é — compare mês a mês, não só o pior mês.</div>`
    : '';
  return `<div class="ih"><b>Impacto no orçamento</b>
      <span>Comparando o saldo de cada mês com e sem esta compra</span></div>
    <div class="verdict ${veredito}">${txt}</div>
    ${aviso}
    <div class="tw"><table class="mini"><thead><tr>
      <th>Mês</th><th class="r">Parcela</th><th class="r">Sobra antes</th>
      <th class="r">Sobra depois</th><th class="r">Comprometido</th>
    </tr></thead><tbody>
    ${c.linhas.map(l=>`<tr>
      <td><b>${mLabel(l.k)}</b></td>
      <td class="r">${BRL(l.parcela)}</td>
      <td class="r" style="color:var(--muted)">${BRL(l.antes)}</td>
      <td class="r" style="font-weight:600;color:${l.depois<0?'var(--neg)':'var(--pos)'}">${BRL(l.depois)}</td>
      <td class="r"><span class="pill ${l.pct>0.85?'t-no':l.pct>0.7?'t-w':'t-ok'}">${PCT(l.pct)}</span></td>
    </tr>`).join('')}
    </tbody></table></div>
    <div class="confirmbar">
      <button class="btn" onclick="confirmarCompra()" ${c.negativos.length?'style="background:var(--neg)"':''}>
        Confirmar e adicionar ao orçamento</button>
      <button class="btn alt" onclick="go('painel')">Descartar</button>
      <span class="note" style="flex:1;min-width:180px">Só ao confirmar isto vira um parcelamento real, visível para as duas.</span>
    </div>`;
}

function vCompra(){
  const c = simCalc();
  const cartoes = D.cartoes.length ? D.cartoes.map(x=>x.nome)
                : [...new Set(D.parcelamentos.map(p=>p.cartao).filter(Boolean))];
  const meses = horizon(12, ym(hoje()));
  return `<div class="phead"><h1>Nova compra <span class="simbadge">SIMULAÇÃO</span></h1>
    <p>Nada é gravado enquanto você não confirmar. Mexa nos campos e veja o impacto mês a mês antes de decidir.</p></div>
  <div class="simwrap">
    <div class="panel"><h2>Dados da compra</h2><div class="pbody">
      <div class="fld" style="margin-bottom:11px"><label>Descrição</label>
        <input id="s_desc" value="${esc(SIM.desc)}" placeholder="Ex.: Geladeira" oninput="simSet('desc',this.value)"></div>
      <div class="fld" style="margin-bottom:11px"><label>Valor total</label>
        <input id="s_total" type="number" step="10" value="${SIM.total}" oninput="setSim('total',+this.value)"></div>
      <div class="fld" style="margin-bottom:11px"><label>Em quantas vezes</label>
        <input id="s_parc" type="number" min="1" max="24" value="${SIM.parcelas}" oninput="setSim('parcelas',+this.value)">
        <div class="qbtns" id="s_qbtns">${qbtnsHTML()}</div>
      </div>
      <div class="fld" style="margin-bottom:11px"><label>Cartão</label>
        <select onchange="simSet('cartao',this.value)">
          <option value="">— escolher —</option>
          <option value="__credi" ${SIM.cartao==='__credi'?'selected':''}>Crediário / carnê (sem cartão)</option>
          ${cartoes.map(n=>`<option ${n===SIM.cartao?'selected':''}>${esc(n)}</option>`).join('')}
        </select></div>
      ${SIM.cartao==='__credi'?`<div class="fld" style="margin-bottom:11px"><label>Dia da parcela</label>
        <select onchange="simSet('dia',this.value)">
          <option value="31" ${String(SIM.dia||'31')==='31'?'selected':''}>Último dia útil</option>
          ${Array.from({length:30},(_,i)=>i+1).map(d=>`<option value="${d}" ${
            String(SIM.dia)===String(d)?'selected':''}>Dia ${String(d).padStart(2,'0')}</option>`).join('')}
        </select></div>`:''}
      <div class="fld" style="margin-bottom:11px"><label>Responsável</label>
        <select onchange="simSet('quem',this.value)">
          ${['Casal','Maria','Jéssica'].map(q=>`<option ${q===SIM.quem?'selected':''}>${q}</option>`).join('')}
        </select></div>
      <div class="fld"><label>Primeira fatura</label>
        <select onchange="setSim('inicio',this.value)">
          ${meses.map(k=>`<option value="${k}" ${k===c.ini?'selected':''}>${mLabel(k)}</option>`).join('')}
        </select></div>
      <p class="note" style="margin-top:12px" id="s_resumo">${resumoHTML()}</p>
    </div></div>
    <div class="impact" id="s_impacto">${impactoHTML()}</div>
  </div>`;
}
function qbtnsHTML(){
  return [1,3,6,10,12].map(n=>
    `<button class="qbtn" aria-pressed="${SIM.parcelas===n}" onclick="setSim('parcelas',${n},true)">${n}x</button>`).join('');
}
function resumoHTML(){
  const c=simCalc();
  return `Parcela de <b>${BRL(c.parcela)}</b> · última em <b>${mLabel(c.ultima)}</b>`;
}
/* Atualiza só o que depende do cálculo, preservando o foco de quem digita. */
function refreshSim(redesenharBotoes){
  const imp=$('s_impacto'); if(imp) imp.innerHTML=impactoHTML();
  const res=$('s_resumo');  if(res) res.innerHTML=resumoHTML();
  if(redesenharBotoes){
    const q=$('s_qbtns'); if(q) q.innerHTML=qbtnsHTML();
    const p=$('s_parc');  if(p) p.value=SIM.parcelas;
  }else{
    document.querySelectorAll('#s_qbtns .qbtn').forEach(b=>
      b.setAttribute('aria-pressed', b.textContent===SIM.parcelas+'x'));
  }
}
/* campos que mudam o cálculo: atualiza só o painel de impacto */
window.setSim=(campo,val,doBotao)=>{
  SIM[campo] = (campo==='parcelas') ? Math.max(1,Math.min(24,val||1)) : val;
  refreshSim(!!doBotao);
};
/* campos que não afetam o cálculo: só guarda, sem redesenhar nada */
window.simSet=(campo,val)=>{ SIM[campo]=val; };
/* trocar o mês em foco */
window.setMes=v=>{ MREF=v; VISAO=null; render(); };
let GAVETAS_ABERTAS=new Set();
window.gavetaToggle=(dia,aberta)=>{
  const chave=MREF+':'+dia;
  if(aberta) GAVETAS_ABERTAS.add(chave);
  else GAVETAS_ABERTAS.delete(chave);
};
/* Marcar no painel cria o lançamento; desmarcar apaga. */
window.marcarItem=async(dia,lado,ix)=>{
  GAVETAS_ABERTAS.add(MREF+':'+dia);
  const b=blocosDoMes(MREF, PAINEL_MODO==='plano').find(x=>x.dia===dia);
  if(!b) return;
  const it=(lado==='in'?b.entradas:b.saidas)[ix];
  if(!it) return;
  const rel=lancRelacionado(it,MREF);
  const feito=rel && rel.itens.some(confirmado);
  if(feito){
    if((it.tipo==='cartao' || it.tipo==='reserva') &&
       faturaFechada(it.cartao,it.tipo==='reserva'?it.competencia:MREF)){
      toast('Fatura histórica protegida. Ajuste a diferença numa fatura aberta.',5000);
      return;
    }
    /* desmarcar: o que o painel criou some; o que veio de outra origem só
       volta a ser previsão, para não perder o valor real da fatura */
    for(const l of rel.itens.filter(confirmado)){
      /* o painel só apaga o que ele mesmo criou; o resto vira previsão */
      if(veioDoPainel(l) && it.tipo!=='avulso') await remover('lancamentos', l.id);
      else await atualizar('lancamentos', l.id, {status:'Projetado'});
    }
    render(); toast('Desmarcado — voltou a ser previsão');
    return;
  }
  if(rel){
    if(it.tipo==='cartao' || it.tipo==='reserva'){
      const compFat=it.tipo==='reserva'?it.competencia:MREF;
      if(!faturaFechada(it.cartao,compFat)){
        const snap=await congelarFatura(it.cartao,compFat,it.valor);
        if(!snap) return;
      }
    }
    for(const l of rel.itens){
      const mud={status:'Confirmado'};
      if(it.tipo==='avulso' && !veioDoPainel(l)) mud.observacao=MARCA_PAINEL;
      await atualizar('lancamentos', l.id, mud);
    }
    render(); toast(it.desc+' confirmado · '+BRL(rel.valor));
    return;
  }
  if(it.tipo==='cartao' || it.tipo==='reserva'){
    const compFat=it.tipo==='reserva'?it.competencia:MREF;
    const snap=await congelarFatura(it.cartao,compFat,it.valor);
    if(!snap) return;
  }
  const criado=await inserir('lancamentos', montaLanc(it,MREF,dia));
  if(criado){ render(); toast(it.desc+' lançado · '+BRL(it.valor)); }

};
window.setVisao=v=>{ VISAO=v; render(); };
window.confirmarCompra=async()=>{
  if(!SIM.desc.trim()) return toast('Dê um nome para a compra antes de confirmar');
  if(!SIM.total || SIM.total<=0) return toast('Informe o valor total');
  const c=simCalc();
  if(c.negativos.length && !confirm(
     `Esta compra deixa ${c.negativos.length} mês(es) negativo(s). Confirmar mesmo assim?`)) return;
  /* Proteção contra o que aconteceu com a Jaqueline: um parcelamento novo
     com nome ou valor parecido com um terceiro já existente pode ser a
     MESMA dívida, cadastrada duas vezes — uma vez como sua, outra como de
     quem já deve. Só avisa; não bloqueia, porque às vezes é coincidência. */
  const descNorm = SIM.desc.trim().toLowerCase();
  const parecido = D.terceiros.find(t=>{
    const tDescNorm=(t.descricao||'').toLowerCase();
    const mesmoValor = Math.abs(+t.valor-c.parcela)<0.02;
    const nomeParecido = tDescNorm.includes(descNorm) || descNorm.includes(tDescNorm);
    return mesmoValor || (nomeParecido && descNorm.length>2);
  });
  if(parecido && !confirm(
    `Isso parece com o que ${esc(parecido.pessoa)} já deve (${esc(parecido.descricao)}, ${BRL(parecido.valor)}). `+
    `Tem certeza que não é a mesma dívida, só cadastrada duas vezes? Confirmar mesmo assim?`
  )) return;
  const ok = await inserir('parcelamentos',{
    descricao:SIM.desc.trim(), cartao:(SIM.cartao==='__credi'?null:SIM.cartao||null),
    dia:(SIM.cartao==='__credi'? (+SIM.dia||31) : null),
    dia_desde:(SIM.cartao==='__credi'? (c.ini+'-01') : null),
    valor_parcela:+c.parcela.toFixed(2), total_parcelas:SIM.parcelas,
    restantes:SIM.parcelas, primeira_fatura:c.ini+'-01',
    responsavel:SIM.quem, origem:'simulacao_confirmada',
    criado_por:USER.id
  });
  if(ok){
    toast(SIM.desc+' adicionada · '+SIM.parcelas+'x de '+BRL(c.parcela));
    SIM={desc:'',total:1800,cartao:'',parcelas:6,quem:'Casal',inicio:null,dia:31};
    go('parc');
  }
};

/* =====================================================================
   TELAS
   ===================================================================== */
const PAGES=[['painel','Painel'],['dash','Dashboard'],['compra','Nova compra'],['lanc','Lançamentos'],
  ['parc','Parcelamentos'],['assin','Assinaturas'],['terc','Terceiros'],
  ['cal','Calendário'],['proj','Projeção'],['amort','Amortização'],['casa','Projeções Casa'],
  ['cad','Cadastros'],['metas','Metas'],['backup','Cópias'],['log','Atividade'],['integridade','Integridade dos dados'],['fatura','Fatura'],['notas','Bloco de notas'],
  ['extrato','Extrato'],['especial','Planejamentos Especiais']];

/* Navegação v91: cinco destinos principais sempre visíveis.
   O restante fica num menu único, organizado por contexto. */
const MENU_FIXO=['painel','extrato','lanc','cal','metas'];
const MENU_GRUPOS=[
  ['Compromissos',['fatura','parc','assin','terc']],
  ['Analisar',['dash','proj','amort','casa']],
  ['Organizar',['notas','especial']],
  ['Ferramentas',['compra','cad','integridade','backup','log']]];
const MENU_CONFIG=['cad','backup','log'];
const rotulo=id=>(PAGES.find(p=>p[0]===id)||[,id])[1];
let MENU_ABERTO=null;
/* 'saldo' = só renda/fixa/fatura (manda no saldo). 'plano' = o mesmo mais o
   que foi marcado como planejado, só pra enxergar o mês. */
let PAINEL_MODO='saldo';
window.setPainelModo=m=>{ PAINEL_MODO=m; render(); };
let PROJ_ABERTO=null;
let PARC_ABERTO=null;
window.toggleParc=id=>{ PARC_ABERTO = PARC_ABERTO===id ? null : id; render(); };
let ASSIN_ABERTO=null;
window.toggleAssin=id=>{ ASSIN_ABERTO = ASSIN_ABERTO===id ? null : id; render(); };
let CUR='painel', MREF=ym(hoje()), VISAO=null;  // 'previsto' | 'realizado'
let GASTO_RAPIDO_ABERTO=false;
window.toggleGastoRapido=()=>{ GASTO_RAPIDO_ABERTO=!GASTO_RAPIDO_ABERTO; render(); };
window.addGastoRapido=async()=>{
  const v=parseFloat($('gr_v')?.value);
  if(!v || v<=0) return toast('Informe quanto foi');
  const nota=$('gr_n')?.value.trim();
  const ok=await inserir('lancamentos',{data:hoje(), descricao:nota?('Dia a dia — '+nota):'Dia a dia',
    categoria:'Dia a dia', tipo:'Saída', quem:'Casal', valor:v, status:'Confirmado', criado_por:USER?.id||null});
  if(ok){ GASTO_RAPIDO_ABERTO=false; MREF=ym(hoje()); render(); toast(BRL(v)+' registrado — dois toques, prontinho'); }
};
/* Quanto o casal realmente gasta no dia a dia, olhando os meses fechados
   que já têm lançamentos de categoria "Dia a dia". Sem dado real, devolve
   null — quem usa isso decide o que fazer no vazio (o slider manual, etc.). */
function mediaVidaReal(nMeses){
  const nMesesUsar = nMeses||3;
  const atual=ym(hoje());
  const meses=horizon(nMesesUsar+1, addM(atual,-nMesesUsar)).slice(0,-1); // últimos N meses fechados
  const somas = meses.map(k=>
    D.lancamentos.filter(l=>l.categoria==='Dia a dia' && ym(l.data)===k)
      .reduce((s,l)=>s+ +l.valor,0)
  ).filter(v=>v>0);
  if(!somas.length) return null;
  return {media: somas.reduce((a,b)=>a+b,0)/somas.length, meses: somas.length};
}

/* qual script resolve cada tabela que pode estar faltando */
const MIGRACAO_DE = {
  casa_itens:'migracao-casa.sql', financiamentos:'migracao-financiamento.sql',
  agenda:'migracao-agenda.sql', snapshots:'migracao-backup.sql',
  ciclos:'migracao-ciclos.sql', auditoria:'migracao-auditoria.sql', login_historico:'migracao-auditoria.sql',
  notas:'migracao-notas.sql', notas_salvas:'migracao-notas-salvas.sql',
  notas_anexos:'migracao-v114-notas-avancadas.sql',
};
function head(t,p){
  /* Tabelas que têm migração própria (casa, financiamento, agenda, cópias,
     ciclos, atividade) já mostram o aviso certo na aba que realmente precisa
     delas — cada uma checa FALTANDO.includes('sua_tabela') no próprio corpo.
     Aqui, no cabeçalho comum a toda tela, só avisa de tabelas SEM esse
     tratamento próprio — senão faltar 'auditoria' faria até o Painel, que
     não usa auditoria pra nada, mostrar um aviso sobre ela. */
  const faltandoGeral = FALTANDO.filter(t=>!MIGRACAO_DE[t]);
  return `<div class="phead"><h1>${t}</h1><p>${p}</p></div>`
  +(faltandoGeral.length?`<div class="warn" style="margin-bottom:16px"><b>Banco desatualizado.</b>
     ${faltandoGeral.length===1?'A tabela':'As tabelas'} <b>${faltandoGeral.join(', ')}</b>
     ${faltandoGeral.length===1?'ainda não existe':'ainda não existem'} no Supabase.
     Rode <b>schema.sql</b> no SQL Editor e recarregue. Até lá, esta parte fica vazia.</div>`:'');}
const REGRAS_DUETO={
  saldo:['Saldo em conta','Parte do último saldo conferido com o banco e soma somente movimentos confirmados que realmente mexem na conta. Compra no cartão não reduz o banco no dia da compra; o pagamento da fatura reduz.'],
  projecao:['Saldo previsto','Usa renda, contas fixas, crediário e faturas previstas. Não é saldo bancário e pode mudar conforme novos lançamentos aparecem.'],
  fatura:['Sua parte da fatura','É o que pertence ao casal. Terceiros e dinheiro protegido ficam separados para não parecer gasto de vocês.'],
  total_cartao:['Total real do cartão','É o valor físico que o banco cobra no cartão: sua parte + terceiros + valores protegidos que pertencem àquela fatura.'],
  protegido:['Dinheiro protegido','Reserva/caixinha continua sendo dinheiro de vocês, mas fica fora do orçamento disponível. Reports só entra aqui quando a categoria é explicitamente Reports.'],
  terceiros:['Terceiros','Compra de outra pessoa no cartão entra no total físico da fatura, mas não pesa como gasto do casal.'],
  extrato:['Extrato','Movimento confirmado à vista mexe no banco. Compra no cartão vai para a fatura. Projetado ainda não mexe no saldo. Benefício não é dinheiro da conta.']
};
const REGRA_KPI={'Saldo hoje':'saldo','Saldo previsto':'projecao','Sua parte da fatura':'fatura',
  'Total real do cartão':'total_cartao','Dinheiro separado':'protegido','A receber':'terceiros'};
function regraPill(id){
  const r=REGRAS_DUETO[id]; if(!r)return '';
  return `<details class="rule-tip" onclick="event.stopPropagation()"><summary title="${esc(r[0])}">?</summary><div><b>${esc(r[0])}</b><p>${esc(r[1])}</p></div></details>`;
}
function kpi(k,v,s,cls){const rid=REGRA_KPI[k];return `<div class="kpi"><span class="k">${k}${rid?regraPill(rid):''}</span>
  <span class="v ${cls||''}">${v}</span>${s?`<span class="s">${s}</span>`:''}</div>`;}
function bar(l,v,lim){const w=Math.min(100,v*100),
  c=v>lim?'var(--neg)':(v>lim*.75?'var(--amber)':'var(--pos)');
  return `<div class="bar"><span>${l}</span><span class="track">
    <span class="fill" style="width:${w}%;background:${c}"></span></span>
    <span class="r" style="font-weight:600;color:${c}">${PCT(v)}</span></div>`;}

function chartFluxo(n=12,ini){
  const f=fluxo(n,null,ini),w=760,h=150,pl=8,pt=14,pb=26,iw=w-16,ih=h-pt-pb;
  const mx=Math.max(...f.map(x=>x.sal),0),mn=Math.min(...f.map(x=>x.sal),0),rng=(mx-mn)||1;
  const bw=iw/f.length,y0=pt+ih*(mx/rng);
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Saldo projetado por mês">
    <line x1="${pl}" y1="${y0.toFixed(1)}" x2="${w-pl}" y2="${y0.toFixed(1)}" stroke="var(--rule)"/>
    ${f.map((x,i)=>{const bh=Math.abs(x.sal)/rng*ih,bx=pl+i*bw+bw*0.16,bwid=bw*0.68,
      by=x.sal>=0?y0-bh:y0,col=x.sal<0?'var(--neg)':(x.casa?'var(--amber)':'var(--steel)');
      return `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bwid.toFixed(1)}"
        height="${Math.max(1,bh).toFixed(1)}" fill="${col}" rx="1"><title>${mLabel(x.k)}: ${BRL(x.sal)}</title></rect>
        <text x="${(bx+bwid/2).toFixed(1)}" y="${h-9}" text-anchor="middle" font-size="9" fill="var(--muted)">${x.k.slice(5)}</text>`;
    }).join('')}</svg>`;
}

function primeiroMesComParcela(){
  const meses=D.parcelamentos.flatMap(p=>mesesDaParcela(p)).filter(m=>m>=MREF).sort();
  return meses[0]||MREF;
}
function ultimoMesParcela(){
  let ult=null;
  D.parcelamentos.forEach(p=>{
    if(p.restantes>0){
      const meses=mesesDaParcela(p);
      const fim=meses.length ? [...meses].sort().at(-1) : null;
      if(fim && (!ult||fim>ult)) ult=fim;
    }});
  return ult?mLabel(ult):'—';
}

/* Cobrança combinada do dia 5: lembrete, não é receita do casal.
   Usa a competência do mês de cobrança (não a reserva da fatura seguinte). */
function cobrancaMaeDia5(k){
  if(k<'2027-01') return null;
  const mae=p=>String(p||'').trim().toLocaleLowerCase('pt-BR')==='mãe';
  const nome='BB Jéssica', comp=mLabel(k);
  const separados=D.terceiros.filter(t=>t.cartao===nome&&t.competencia===comp&&mae(t.pessoa));
  const snap=faturaFechada(nome,k);
  const diretos=(snap?(snap.composicao?.terceiros_diretos||[]):terceirosDiretosFatura(nome,k))
    .filter(t=>mae(t.pessoa));
  // Valores diretamente lançados não têm baixa individual na tabela de terceiros.
  const cent=v=>Math.round((+v||0)*100);
  const cartao=separados.reduce((s,t)=>s+cent(t.valor),0)+diretos.reduce((s,t)=>s+cent(t.valor),0);
  const rec=separados.reduce((s,t)=>s+cent(valorRecebidoTerc(t)),0);
  const disneyReg=D.terceiros.filter(t=>!t.cartao&&mae(t.pessoa)&&/disney/i.test(t.descricao||'')&&
    (t.competencia?compTercK(t.competencia)===k:String(t.previsao||'').slice(0,7)===k));
  const disney=disneyReg.length?disneyReg.reduce((s,t)=>s+cent(t.valor),0):
    D.assinaturas.filter(a=>!a.cartao&&/^disney\s*\+?$/i.test(String(a.descricao||'').trim())&&assinaturaAtivaNoMes(a,k))
      .reduce((s,a)=>s+cent(a.valor),0);
  const disneyRec=disneyReg.reduce((s,t)=>s+cent(valorRecebidoTerc(t)),0);
  const cartaoFalta=Math.max(0,cartao-rec),disneyFalta=Math.max(0,disney-disneyRec);
  return {cartao:cartao/100,cartaoFalta:cartaoFalta/100,disney:disney/100,disneyFalta:disneyFalta/100,
    total:(cartaoFalta+disneyFalta)/100,semBaixaDireta:diretos.length>0,disneyPrevisto:disney>0&&!disneyReg.length};
}
function blocoCobrancaMae(k){
  const c=cobrancaMaeDia5(k);
  if(!c||(!c.cartao&&!c.disney))return '';
  const prazo=k+'-05', status=c.total===0?'Recebido':prazo<hoje()?'Conferir recebimento':prazo===hoje()?'Cobrar hoje':'Cobrar dia 05';
  return `<div class="panel" style="margin-bottom:12px">
    <h2>Cobrar mãe — dia 05 <small>${mLabel(k)} · ${status}</small></h2>
    <div class="pbody">
      <div class="dline"><span>BB Jéssica · competência ${mLabel(k)}</span><b>${BRL(c.cartaoFalta)}</b></div>
      <div class="dline"><span>Disney+ · mensalidade${c.disneyPrevisto?' prevista':''}</span><b>${BRL(c.disneyFalta)}</b></div>
      <div class="dline"><span><b>Total a cobrar / conferir</b></span><b style="color:var(--amber)">${BRL(c.total)}</b></div>
      <p class="note">Lembrete separado das entradas e saídas das gavetas. ${c.semBaixaDireta?'Compras diretas da mãe: confira o repasse antes de cobrar. ':''}${c.disneyPrevisto?'Disney+: confirme a cobrança e o recebimento. ':''}Não inclui Elo, Visa, Victor ou saldo de outros meses.</p>
      <button class="btn alt sm" onclick="go('terc')">Ver terceiros e recebimentos</button>
    </div></div>`;
}

function vPainel(){
  const f=fluxo(12,null,MREF), mes=f[0], r=realizado(MREF);
  const meses=mesesDisponiveis();
  const plano = PAINEL_MODO==='plano';
  const blocos=blocosDoMes(MREF, plano);
  let corrido=0;
  const comAcum=blocos.map(b=>{ corrido+=b.saldo; return {...b,acum:corrido}; });
  const apertados=comAcum.filter(b=>b.acum<0);
  const cats=Object.entries(r.porCat).sort((a,b)=>b[1]-a[1]).slice(0,8);
  const mxc=Math.max(...cats.map(c=>c[1]),1);

  const pendFat=pendenciasFaturas(MREF);
  const passado = MREF < ym(hoje());
  const semDados = r.n===0;
  return head('Painel','Entradas e saídas nas datas de pagamento. Clique num bloco para ver o detalhe.')
  +(pendFat.length?`<div class="warn" style="margin-bottom:16px"><b>Sobra provisória — faturas a conferir.</b> ${pendFat.map(x=>esc(x.nome)+' '+mLabel(x.comp)+': '+(x.diferenca==null?'sem conciliação bancária':'diferença '+BRL(x.diferenca))).join(' · ')}. <button class="btn alt sm" onclick="go('fatura')">Conferir faturas</button></div>`:'')
  +(passado&&semDados?`<div class="warn" style="margin-bottom:16px">
    <b>Mês sem lançamentos.</b> ${mLabel(MREF)} já passou, mas nada foi registrado —
    então os números abaixo são uma <b>projeção</b> feita a partir das contas fixas e
    assinaturas, não o que aconteceu de verdade. Lance os movimentos do mês para ver o real.</div>`:'')
  +(passado&&!semDados?`<div class="info" style="margin-bottom:16px">
    ${mLabel(MREF)} já passou. Os valores abaixo vêm dos ${r.n} lançamentos registrados.</div>`:'')
  +`<div class="rowbar">
    <div class="fld" style="max-width:160px"><label>Mês em foco</label>
      <select onchange="setMes(this.value)">
        ${meses.map(k=>`<option value="${k}" ${k===MREF?'selected':''}>${mLabel(k)}</option>`).join('')}
      </select></div>
    <div style="flex:1"></div>
    <button class="btn alt" onclick="toggleGastoRapido()">+ Gasto rápido</button>
    <button class="btn" onclick="go('compra')">Simular compra</button>
    <button class="btn alt" onclick="go('lanc')">Lançar movimento</button>
  </div>

  ${GASTO_RAPIDO_ABERTO?`<div class="panel" style="margin-bottom:16px"><div class="pbody">
    <div class="form">
      <div class="fld"><label>Quanto foi</label><input type="number" step="0.01" id="gr_v" placeholder="0,00"></div>
      <div class="fld" style="grid-column:span 2"><label>Com o quê (opcional)</label>
        <input id="gr_n" placeholder="Ex.: mercado, gasolina…"></div>
      <div class="fld"><label>&nbsp;</label><button class="btn" onclick="addGastoRapido()">Salvar</button></div>
    </div>
    <p class="note" style="margin-top:8px">Registra como "Dia a dia", hoje, no valor da compra. Sem categoria
    pra escolher, sem fricção — é pra você lançar na hora, não depois. Quanto mais isso acumular, mais o
    Dashboard usa o gasto real em vez de estimativa.</p>
  </div></div>`:''}

  ${(()=>{
    const S=saldoConta();
    const semColuna = D.config && !('saldo_conferido' in D.config);
    const naoConfig = S.base==null;
    const formulario = `
      <div class="form" style="margin-top:4px">
        <div class="fld"><label>Saldo que aparece no banco</label>
          <input type="number" step="0.01" id="sc_v" placeholder="${naoConfig?'0,00':(+S.atual).toFixed(2)}"></div>
        <div class="fld"><label>Data do extrato</label>
          <input type="date" id="sc_d" value="${hoje()}"></div>
        <div class="fld"><label>&nbsp;</label>
          <button class="btn" onclick="conferirSaldo()">${naoConfig?'Começar a acompanhar':'Fixar este saldo'}</button></div>
      </div>`;

    if(naoConfig) return `<div class="panel"><h2>Saldo em conta
      <small>ainda não configurado</small></h2><div class="pbody">
      ${semColuna?`<div class="warn" style="margin-bottom:12px">
        Falta rodar <b>migracao-saldo.sql</b> no Supabase. Sem isso o app não tem onde guardar o saldo.</div>`:''}
      <p class="note" style="margin-bottom:10px">Informe o saldo que está hoje na sua conta.
      A partir daí o app soma e subtrai cada lançamento que você fizer.</p>
      ${formulario}
    </div></div>`;

    return `<div class="panel"><h2>Saldo em conta
      <small>conferido em ${S.desde.split('-').reverse().join('/')} · ${S.n} lançamento${S.n===1?'':'s'} confirmado${S.n===1?'':'s'} desde então</small></h2>
      <div class="pbody">
        <div class="kpis" style="margin-bottom:14px">
          ${kpi('Saldo hoje',BRL(S.atual),'segundo os lançamentos',S.atual<0?'neg':'pos')}
          ${kpi('Entrou desde então','+'+BRL(S.ent))}
          ${kpi('Saiu desde então','−'+BRL(S.sai))}
          ${S.protegido>0?kpi('Dinheiro separado',BRL(S.protegido),'reserva/valor protegido','amb')
                        :kpi('Ponto de conferência',BRL(S.base),'em '+S.desde.split('-').reverse().join('/'))}
        </div>
        <div class="kgroup sub">Conferir com o extrato do banco</div>
        <p class="note" style="margin-bottom:6px">O app calcula <b>${BRL(S.atual)}</b>,
        contando só lançamentos já confirmados e com data até hoje —
        previsão e o que está marcado como Projetado ficam de fora. Compra no cartão
        só conta quando a fatura é paga.
        Se o banco mostra outro número, corrija aqui e o app segue deste ponto.</p>
        ${formulario}
      </div></div>`;
  })()}

  <div class="kpis">
    ${kpi('Renda',BRL(mes.renda),'em '+mLabel(MREF))}
    ${kpi(passado&&semDados?'Saídas (projetadas)':'Saídas previstas',BRL(mes.out),
      passado&&semDados?'sem lançamentos no mês':PCT(mes.pct)+' da renda',
      passado&&semDados?'amb':'')}
    ${kpi(passado&&semDados?'Saldo (projetado)':'Saldo previsto',BRL(mes.sal),'',
      passado&&semDados?'amb':(mes.sal<0?'neg':'pos'))}
    ${kpi('Dívida de cartões',BRL(saldoParc()),'quita em '+ultimoMesParcela(),'amb')}
  </div>

  ${apertados.length?`<div class="warn" style="margin-bottom:16px"><b>Atenção:</b> o dinheiro não fecha
    ${apertados.length===1?'no bloco':'nos blocos'} ${apertados.map(b=>b.label.toLowerCase()).join(', ')}.
    Vai faltar caixa antes da próxima entrada.</div>`:''}

  <div class="kgroup" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
    <span>Fluxo por data em ${mLabel(MREF)}</span>
    <span class="seg">
      <button class="segb" aria-pressed="${!plano}" onclick="setPainelModo('saldo')">Saldo</button>
      <button class="segb" aria-pressed="${plano}" onclick="setPainelModo('plano')">Planejamento</button>
    </span>
    <small>clique num bloco para detalhar</small></div>
  <p class="note" style="margin:-4px 0 8px">${plano
    ? `Mesmas datas da aba Saldo, <b>mais o que você marcou como planejado</b> — o que já pagou e o que
       ainda vai pagar. Serve pra planejar e conferir o mês. <b>Não é o saldo</b>: a Projeção, a
       Amortização e o Dashboard continuam usando a aba Saldo.`
    : `Só o que é certo: renda contra conta fixa e fatura de cartão. É daqui que sai o saldo do mês.
       Gasto avulso não entra aqui — veja na aba <b>Planejamento</b> ou em <b>Extrato</b>.`}</p>
  ${blocoCobrancaMae(MREF)}
  <div class="dayflow">
  ${comAcum.map(b=>`
    <details class="day" ${GAVETAS_ABERTAS.has(MREF+':'+b.dia)?'open':''} ontoggle="gavetaToggle(${b.dia},this.open)">
      <summary>
        <span class="dlabel">${b.label}</span>
        <span class="din">${b.tIn?'+'+BRL(b.tIn):'—'}</span>
        <span class="dout">${b.tOut?'−'+BRL(b.tOut):'—'}</span>
        <span class="dsal ${b.saldo<0?'neg':''}">${BRL(b.saldo)}</span>
        <span class="dacum ${b.acum<0?'neg':''}">acum. ${BRL(b.acum)}${(()=>{
          const tot=b.entradas.length+b.saidas.length;
          const fei=[...b.entradas,...b.saidas].filter(x=>lancDoItem(x,MREF)).length;
          return tot?` · <span class="tag ${fei===tot?'t-ok':'t-g'}">${fei}/${tot}</span>`:'';
        })()}</span>
      </summary>
      <div class="ddet">
        ${b.entradas.length?`<div class="dcol"><h5>Entra — marque quando receber</h5>
          ${b.entradas.map((e,ix)=>{const L=lancDoItem(e,MREF);
            const venceu=dataEfetiva(e,MREF,b.dia)<=hoje();
            return `
            <div class="dline chk ${L?'feito':''} ${!venceu&&!L?'futuro':''}">
              <span><input type="checkbox" ${L?'checked':''} onchange="marcarItem(${b.dia},'in',${ix})">
                ${esc(e.desc)}${e.quem?` <span class="tag t-g">${esc(e.quem)}</span>`:''}
                ${e.tipo==='avulso'?`<span class="tag t-i">${
                  String(e.dataReal).slice(8,10)+'/'+String(e.dataReal).slice(5,7)}</span>
                  <span class="tag ${e.jaPago?'t-ok':'t-w'}">${e.jaPago?'já entrou':'planejado'}</span>`:''}
                ${L&&Math.abs(L.valor-e.valor)>0.01?`<span class="tag t-w">lançado ${BRL(L.valor)}</span>`:''}</span>
              <b style="color:var(--pos)">${BRL(e.valor)}</b></div>`;}).join('')}</div>`:''}
        ${b.saidas.length?`<div class="dcol"><h5>Sai — marque quando pagar</h5>
          ${b.saidas.map((x,ix)=>{const L=lancDoItem(x,MREF);
            const venceu=dataEfetiva(x,MREF,b.dia)<=hoje();
            return `
            <div class="dline chk ${L?'feito':''} ${!venceu&&!L?'futuro':''}">
              <span><input type="checkbox" ${L?'checked':''} onchange="marcarItem(${b.dia},'out',${ix})">
                ${esc(x.desc)}
                ${x.tipo==='reserva'?'<span class="tag t-w">reserva</span>':''}
                ${x.tipo==='cartao'?'<span class="tag t-i">fatura</span>':''}
                ${x.tipo==='avulso'?`<span class="tag t-g">${
                  String(x.dataReal).slice(8,10)+'/'+String(x.dataReal).slice(5,7)}</span>
                  <span class="tag ${x.jaPago?'t-ok':'t-w'}">${x.jaPago?'já pago':'planejado'}</span>`:''}
                ${L&&Math.abs(L.valor-x.valor)>0.01?`<span class="tag t-w">lançado ${BRL(L.valor)}</span>`:''}</span>
              <b style="color:var(--neg)">${BRL(x.valor)}</b></div>`;}).join('')}</div>`:''}

      </div>
    </details>`).join('')}
  </div>

  ${centralCartoes(MREF)}

  <div class="grid2">
    <div class="panel"><h2>Faturas de ${mLabel(MREF)}</h2><div class="pbody">
      ${(()=>{
        const nomes=[...new Set([...D.cartoes.filter(c=>c.ativo).map(c=>c.nome),
          ...D.lancamentos.filter(l=>ym(l.data)===MREF&&l.cartao).map(l=>l.cartao)])];
        const linhas=nomes.map(n=>{
          const real=faturaLancada(n,MREF), calc=faturaCalculada(n,MREF), v=faturaCartao(n,MREF);
          if(!v) return '';
          const c=D.cartoes.find(x=>x.nome===n);
          const itens=[
            ...D.parcelamentos.filter(p=>(p.cartao||'')===n && parcelaCaiEm(p,MREF))
              .map(p=>({d:p.descricao,v:+p.valor_parcela})),
            ...D.assinaturas.filter(a=>a.projetar&&(a.cartao||'')===n).map(a=>{
              const vz=vezesAssinatura(a,MREF);
              return {d:a.descricao+(vz!==1?' — '+vz+' cobranças neste ciclo':''), v:(+a.valor)*vz};
            }).filter(x=>x.v>0)];
          const jan=janelaFatura(n,MREF);
          const rep=D.assinaturas.filter(a=>a.projetar&&(a.cartao||'')===n)
            .map(a=>({a, vz:vezesAssinatura(a,MREF)})).filter(x=>x.vz!==1);
          return `<details class="mini-det"><summary><span>${esc(n)}
            <span class="tag ${real?'t-ok':'t-g'}">${real?'lançada':'estimada'}</span>
            ${jan?`<span class="note">fecha ${jan.fim.split('-').reverse().slice(0,2).join('/')}</span>`
                 :(c?`<span class="note">vence dia ${c.dia_venc||'—'}</span>`:'')}
            ${rep.map(x=>`<span class="tag ${x.vz>1?'t-no':'t-w'}">${x.vz}x ${esc(x.a.descricao)}</span>`).join(' ')}</span>
            <b>${BRL(v)}</b></summary>
            <div style="padding:8px 0 10px">
              ${jan?`<p class="note" style="margin-bottom:8px">Ciclo de
                ${jan.ini.split('-').reverse().slice(0,2).join('/')} a
                ${jan.fim.split('-').reverse().slice(0,2).join('/')}${jan.estimada?' (estimado)':''}.
                Assinatura cujo dia de cobrança cai duas vezes nesse intervalo entra em dobro.</p>`:''}
              ${/* o que o app conhece da composição — aparece sempre */''}
              <div class="kgroup sub">O que o app conhece desta fatura</div>
              ${itens.length
                ? itens.map(i=>`<div class="dline"><span>${esc(i.d)}</span><span>${BRL(i.v)}</span></div>`).join('')
                  +`<div class="dline" style="border-top:1px solid var(--rule-soft)">
                     <span><b>Soma do que é conhecido</b></span><b>${BRL(calc)}</b></div>`
                : '<p class="note">Nenhuma parcela nem assinatura cadastrada neste cartão.</p>'}

              ${real ? `
                <div class="kgroup sub" style="margin-top:14px">O valor que você lançou</div>
                ${real.itens.map(l=>`<div class="dline"><span>${esc(l.descricao)}
                   ${l.tipo==='Entrada'?'<span class="tag t-ok">crédito</span>':''}
                   <span class="note">${String(l.data).split('-').reverse().join('/')}${
                     l.status==='Projetado'?' · previsto':''}</span></span>
                   <span><b style="color:${l.tipo==='Entrada'?'var(--pos)':'inherit'}">${
                     l.tipo==='Entrada'?'− ':''}${BRL(l.valor)}</b></span></div>`).join('')}
                ${real.creditos&&real.creditos.length?`<div class="dline">
                   <span class="note">${real.creditos.length} crédito${real.creditos.length===1?'':'s'} abatendo a fatura</span>
                   <span class="note" style="color:var(--pos)">−${BRL(real.creditos.reduce((s,l)=>s+ +l.valor,0))}</span>
                 </div>`:''}
                ${Math.abs(real.valor-calc)>0.01?`<div class="dline">
                  <span class="note">Diferença para o conhecido — compras do dia a dia,
                    encargos, coisas não cadastradas</span>
                  <span class="note" style="color:${real.valor>calc?'var(--neg)':'var(--pos)'}">${
                    (real.valor>calc?'+':'')+BRL(real.valor-calc)}</span></div>`:''}
                <p class="note" style="margin-top:8px">Este é o valor que vale nas contas.
                  Para corrigir, edite o lançamento em <b>Lançamentos</b>.</p>`
              : `<p class="note" style="margin-top:8px">A fatura ainda não foi lançada, então o app usa
                  esta soma como estimativa. Quando você lançar o valor real, ele assume o lugar.</p>`}
            </div>
          </details>`;}).filter(Boolean).join('');
        return linhas||'<p class="note">Nenhuma fatura neste mês.</p>';
      })()}
    </div></div>
  </div>

  ${(()=>{
    const rp=reportsMes(MREF);
    if(!rp.temMovimento) return '';
    return `<div class="panel"><h2>Reports <small>saldo legado do antigo trabalho — fora do orçamento do casal</small></h2>
      <div class="pbody">
        ${rp.ent?`<div class="dline"><span>Entrada recebida</span>
          <b style="color:var(--pos)">${BRL(rp.ent)}</b></div>`:''}
        ${rp.sai.map(l=>`<div class="dline"><span>${esc(l.descricao)}
          <span class="note">${String(l.data).split('-').reverse().join('/')}</span></span>
          <b>${BRL(l.valor)}</b></div>`).join('')}
        ${rp.sai.length>1?`<div class="dline" style="border-top:1px solid var(--rule);margin-top:4px;padding-top:6px">
          <span><b>Total pago com o Reports</b></span><b>${BRL(rp.tot)}</b></div>`:''}
        <p class="note" style="margin-top:10px">Só aparece aqui o que foi pago com o saldo antigo do Reports.</p>
      </div></div>`;
  })()}

  ${(()=>{
    const rv=reservasMes(MREF);
    if(!rv.temMovimento) return '';
    return `<div class="panel"><h2>Reservas / caixinhas <small>dinheiro separado por você — não é Reports</small></h2>
      <div class="pbody">
        ${rv.ent?`<div class="dline"><span>Entrada na reserva</span>
          <b style="color:var(--pos)">${BRL(rv.ent)}</b></div>`:''}
        ${rv.sai.map(l=>`<div class="dline"><span>${esc(l.descricao)}
          <span class="note">${String(l.data).split('-').reverse().join('/')}</span></span>
          <b>${BRL(l.valor)}</b></div>`).join('')}
        ${rv.sai.length>1?`<div class="dline" style="border-top:1px solid var(--rule);margin-top:4px;padding-top:6px">
          <span><b>Total separado</b></span><b>${BRL(rv.tot)}</b></div>`:''}
        <p class="note" style="margin-top:10px">É dinheiro movido para uma caixinha/objetivo: não é gasto de consumo e continua disponível para uso.</p>
      </div></div>`;
  })()}

  ${cats.length?`<div class="panel"><h2>Gastos por categoria em ${mLabel(MREF)}
    <small>do que você lançou</small></h2><div class="pbody"><div class="bars">
    ${cats.map(([c,v])=>`<div class="bar"><span>${esc(c)}</span>
      <span class="track"><span class="fill" style="width:${v/mxc*100}%"></span></span>
      <span class="r" style="font-weight:600">${BRL(v)}</span></div>`).join('')}
  </div></div></div>`:''}

  <div class="panel"><h2>Saldo projetado</h2><div class="pbody">${chartFluxo(12,MREF)}</div></div>`;
}

const CATS=['Salário/Renda','Moradia','Transporte','Combustível','Investimento','Telefonia',
  'Saúde','Compras','Cartão','Assinaturas','Alimentação','Lazer','Reserva','Reports','Transferência interna','Outros'];

/* =====================================================================
   FILTRO UNIVERSAL — o mesmo padrão em toda tabela do app.
   Um objeto de estado por tela, e duas funções: desenhar a barra e
   aplicar o filtro numa lista. ===================================================================== */
let FILTROS={};
function filtroDe(tela){ if(!FILTROS[tela]) FILTROS[tela]={busca:'',tipo:'',cat:''}; return FILTROS[tela]; }
window.setFiltro=(tela,campo,v)=>{ filtroDe(tela)[campo]=v; render(); };
window.limparFiltro=(tela)=>{ FILTROS[tela]={busca:'',tipo:'',cat:''}; render(); };

/* opts: {placeholder, tipos:[[valor,rotulo],...], categorias:[...]} — tipos e categorias opcionais */
function barraFiltro(tela, opts){
  const f=filtroDe(tela);
  const ativo = f.busca || f.tipo || f.cat;
  const tipos = opts.tipos||[];
  const cats = opts.categorias||[];
  return `<div class="filtrobar">
    <div class="filtrobusca">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      <label for="fb_${tela}" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)">Buscar</label>
      <input id="fb_${tela}" type="text" value="${esc(f.busca)}" placeholder="${esc(opts.placeholder||'Buscar…')}"
        oninput="setFiltro('${tela}','busca',this.value)">
    </div>
    <div class="filtrochips">
      ${tipos.length?`<button class="fchip ${!f.tipo?'on':''}" onclick="setFiltro('${tela}','tipo','')">Todos</button>
        ${tipos.map(([v,r])=>`<button class="fchip ${f.tipo===v?'on':''}"
          onclick="setFiltro('${tela}','tipo','${v}')">${esc(r)}</button>`).join('')}`:''}
      ${cats.length?`<select onchange="setFiltro('${tela}','cat',this.value)" style="margin-left:auto">
        <option value="">Categoria</option>
        ${cats.map(c=>`<option ${f.cat===c?'selected':''}>${esc(c)}</option>`).join('')}</select>`:''}
      ${ativo?`<button class="btn dgr" onclick="limparFiltro('${tela}')" style="margin-left:${cats.length?'6px':'auto'}">limpar</button>`:''}
    </div>
  </div>`;
}

/* filtra uma lista de objetos pelas mesmas regras da barra acima */
function aplicaFiltro(tela, lista, campoBusca, campoTipo, campoCat){
  const f=filtroDe(tela);
  const q=f.busca.trim().toLowerCase();
  return lista.filter(item=>{
    if(q){
      const campos=Array.isArray(campoBusca)?campoBusca:[campoBusca];
      if(!campos.some(c=>String(item[c]||'').toLowerCase().includes(q))) return false;
    }
    if(f.tipo && campoTipo && item[campoTipo]!==f.tipo) return false;
    if(f.cat && campoCat && item[campoCat]!==f.cat) return false;
    return true;
  });
}

let LANC_NAT='normal';
let LANC_TERC_FORM={p:'Mãe',d:'',v:'',cartao:'',comp:'',n:'1'};
window.setLancNat=v=>{ LANC_NAT=v; render(); };
window.lancTercSet=(campo,val,redesenha)=>{
  LANC_TERC_FORM[campo]=val;
  if(redesenha) render();
};

/* Primeira fatura de uma compra parcelada feita pela tela Lançamentos.
   Quando há ciclos cadastrados, usa exatamente a janela de fechamento já
   conhecida pelo app. Sem ciclos, mantém o comportamento conservador da
   antiga tela "Nova compra": começa no mês seguinte e deixa a usuária corrigir. */
function primeiraFaturaCompra(cartao,data){
  const base=ym(data||hoje());
  if(!cartao) return addM(base,1);
  const d=String(data||hoje());
  if(D.ciclos.some(c=>c.cartao===cartao)){
    for(let i=-1;i<=18;i++){
      const k=addM(base,i);
      const j=janelaFatura(cartao,k);
      if(j && d>j.ini && d<=j.fim) return k;
    }
  }
  return addM(base,1);
}

/* Mostra parcelamento só para compra normal, de saída, feita no cartão.
   Pagamento de fatura/estorno continuam com a lógica antiga e nunca viram dívida. */
window.lancParcelasAtualiza=(recalcularFatura)=>{
  const cart=$('l_cart')?.value||null;
  const cat=$('l_c')?.value||'';
  const tipo=$('l_t')?.value||'';
  const wrap=$('l_parc_wrap'), fatWrap=$('l_fat_wrap'), resumo=$('l_parc_resumo');
  const sel=$('l_parc'), fat=$('l_fat');
  const habilitado=!!cart && tipo==='Saída' && cat!=='Cartão';

  if(wrap) wrap.style.display=habilitado?'':'none';
  if(!habilitado){
    if(sel) sel.value='1';
    if(fatWrap) fatWrap.style.display='none';
    if(resumo) resumo.textContent='';
    return;
  }

  const n=Math.max(1,Math.min(24,+(sel?.value||1)));
  if(fatWrap) fatWrap.style.display=n>1?'':'none';

  if(n>1 && fat){
    const data=$('l_d')?.value||hoje();
    const sugerida=primeiraFaturaCompra(cart,data);
    const atual=(!recalcularFatura && fat.value) ? fat.value : sugerida;
    const meses=horizon(16,addM(sugerida,-1));
    if(!meses.includes(atual)) meses.push(atual);
    meses.sort();
    fat.innerHTML=meses.map(k=>`<option value="${k}" ${k===atual?'selected':''}>${mLabel(k)}</option>`).join('');
  }

  const total=parseFloat($('l_v')?.value);
  if(resumo){
    resumo.innerHTML=n>1 && total>0
      ? `Cada parcela: <b>${BRL(total/n)}</b> · total: <b>${BRL(total)}</b>`
      : '';
  }
};

function vLanc(){
  const doMes=D.lancamentos.filter(l=>ym(l.data)===MREF);
  const cats=[...new Set(doMes.map(l=>l.categoria))].sort();
  const ls=aplicaFiltro('lanc', doMes, 'descricao', 'tipo', 'categoria');
  const r=realizado(MREF);
  const cartoesAtivos=D.cartoes.filter(c=>c.ativo);
  const ehCreditoCartao = $('l_c')?.value==='Cartão' && $('l_t')?.value==='Entrada';

  const camposNormal = `
    <div class="fld"><label>Categoria</label><select id="l_c" onchange="lancCampos()">${CATS.map(c=>`<option>${c}</option>`).join('')}</select></div>
    <div class="fld"><label>Tipo</label><select id="l_t" onchange="lancCampos()"><option>Saída</option><option>Entrada</option></select></div>
    <div class="fld"><label>Quem</label><select id="l_q">${[...new Set(['Casal','Maria','Jéssica',...D.terceiros.map(t=>t.pessoa),...D.lancamentos.map(l=>l.quem)].filter(Boolean))].map(q=>`<option>${esc(q)}</option>`).join('')}</select></div>
    <div class="fld"><label>Valor total</label><input type="number" step="0.01" id="l_v" placeholder="0,00"
      oninput="lancParcelasAtualiza(false)"></div>
    <div class="fld"><label id="l_cart_lbl">Pago com${$('l_c')&&$('l_c').value==='Cartão'?' *':''}</label><select id="l_cart"
      onchange="lancParcelasAtualiza(true)">
      <option value="">À vista (débito, Pix, dinheiro)</option>
      ${cartoesAtivos.map(c=>`<option>${esc(c.nome)}</option>`).join('')}</select></div>
    <div class="fld" id="l_parc_wrap" style="display:none"><label>Parcelas</label>
      <select id="l_parc" onchange="lancParcelasAtualiza(false)">
        ${Array.from({length:24},(_,i)=>i+1).map(n=>`<option value="${n}">${n===1?'1x (à vista no cartão)':n+'x'}</option>`).join('')}
      </select>
      <div class="note" id="l_parc_resumo" style="margin-top:5px"></div>
    </div>
    <div class="fld" id="l_fat_wrap" style="display:none"><label>1ª fatura</label>
      <select id="l_fat"></select>
      <div class="note" style="margin-top:5px">Sugerida pelo ciclo do cartão; você pode corrigir.</div>
    </div>
    <div class="fld" style="grid-column:span 2"><label>&nbsp;</label>
      <label class="chkfld"><input type="checkbox" id="l_gav" checked>
        Contar no Planejamento do Painel</label></div>`;

  const camposTerceiro = (()=> {
    const cartao=LANC_TERC_FORM.cartao||'';
    const ehCartao=!!cartao;
    const comps=mesesDisponiveis();
    const compAtual=LANC_TERC_FORM.comp || mLabel(MREF);
    const vezes=Math.max(1,+(LANC_TERC_FORM.n||1));
    return `
      <div class="fld"><label>Data</label><input type="date" id="lt_d" value="${MREF}-01"></div>
      <div class="fld" style="grid-column:span 2"><label>Descrição</label>
        <input id="lt_n" value="${esc(LANC_TERC_FORM.d||'')}" placeholder="Ex.: Atua Modas"
          oninput="lancTercSet('d',this.value)"></div>
      <div class="fld"><label>Pessoa</label>
        <input id="lt_p" value="${esc(LANC_TERC_FORM.p||'Mãe')}" placeholder="Ex.: Mãe"
          oninput="lancTercSet('p',this.value)"></div>
      <div class="fld"><label>${ehCartao&&vezes>1?'Valor de cada parcela':'Valor'}</label>
        <input type="number" step="0.01" id="lt_v" value="${esc(LANC_TERC_FORM.v||'')}" placeholder="0,00"
          oninput="lancTercSet('v',this.value)"></div>
      <div class="fld"><label>Pago com</label><select id="lt_cart"
        onchange="lancTercSet('cartao',this.value,true)">
        <option value="" ${!cartao?'selected':''}>À vista (débito, Pix, dinheiro)</option>
        ${cartoesAtivos.map(c=>`<option value="${esc(c.nome)}" ${cartao===c.nome?'selected':''}>${esc(c.nome)}</option>`).join('')}
      </select></div>
      ${ehCartao?`
        <div class="fld"><label>Em quantas vezes</label><select id="lt_parc"
          onchange="lancTercSet('n',this.value,true)">
          ${Array.from({length:24},(_,i)=>i+1).map(n=>`<option value="${n}" ${n===vezes?'selected':''}>${n===1?'à vista':n+'x'}</option>`).join('')}
        </select></div>
        <div class="fld"><label>${vezes>1?'Fatura da 1ª parcela':'Em qual fatura'}</label><select id="lt_comp"
          onchange="lancTercSet('comp',this.value)">
        ${comps.map(k=>{const ml=mLabel(k);return `<option value="${ml}" ${ml===compAtual?'selected':''}>${ml}</option>`;}).join('')}
        </select></div>`:''}
      <div class="fld"><label>&nbsp;</label><button class="btn" onclick="addLancTerc()">Adicionar</button></div>
    `;
  })();

  const camposCaixinha = `
    <div class="fld" style="grid-column:span 2"><label>Guardar em</label><select id="l_meta">
      <option value="">Reserva de emergência</option>
      ${D.metas.map(m=>`<option value="${m.id}">${esc(m.nome)}</option>`).join('')}</select></div>
    <div class="fld"><label>Valor</label><input type="number" step="0.01" id="l_v3" placeholder="0,00"></div>`;

  return head('Lançamentos','Cada movimento entra aqui e aparece no app da outra em segundos.')
  +`<div class="panel"><h2>Novo lançamento</h2><div class="pbody">
    <div class="form" style="margin-bottom:12px">
      <div class="fld" style="grid-column:span 2"><label>Natureza</label>
        <select onchange="setLancNat(this.value)">
          <option value="normal" ${LANC_NAT==='normal'?'selected':''}>Normal</option>
          <option value="terceiro" ${LANC_NAT==='terceiro'?'selected':''}>Gasto de terceiro</option>
          <option value="caixinha" ${LANC_NAT==='caixinha'?'selected':''}>Guardar na caixinha</option>
        </select></div>
    </div>
    <div class="form">
      ${LANC_NAT==='terceiro'
        ? camposTerceiro
        : `<div class="fld"><label>Data</label><input type="date" id="l_d" value="${MREF}-01"
            onchange="lancParcelasAtualiza(true)"></div>
          <div class="fld" style="grid-column:span 2"><label>Descrição${LANC_NAT==='caixinha'?' (opcional)':''}</label>
            <input id="l_n" placeholder="${LANC_NAT==='caixinha'?'Deixe em branco pro nome padrão':'Ex.: Mercado, ou Estorno — devolução'}"></div>
          ${LANC_NAT==='normal'?camposNormal:camposCaixinha}
          <div class="fld"><label>&nbsp;</label><button class="btn" onclick="addLanc()">Adicionar</button></div>`}
    </div>
    ${LANC_NAT==='normal'?`<p class="note" style="margin-top:10px">Pra registrar um estorno: mesma tela,
      categoria <b>Cartão</b>, tipo <b>Entrada</b> — abate a fatura daquele cartão em vez de virar receita.
      <span class="tag t-ok" id="l_hint" style="${ehCreditoCartao?'':'display:none'}">é isso que você está montando agora</span></p>`:''}
    ${LANC_NAT==='terceiro'?`<p class="note" style="margin-top:10px"><b>Gasto de terceiro</b> não entra como gasto de vocês.
      Se for cartão, entra só na parte da pessoa e no total físico da fatura. Se for à vista, sai da conta agora e fica em <b>Terceiros</b> até a pessoa devolver.</p>`:''}
    ${LANC_NAT==='caixinha'?`<p class="note" style="margin-top:10px">Soma no guardado da meta escolhida e baixa do saldo em conta — mesma lógica da aba Metas.</p>`:''}
  </div></div>
  <div class="kpis">
    ${kpi('Entradas',BRL(r.ent),'caixa do casal','pos')} ${kpi('Saídas',BRL(r.sai),'caixa do casal','neg')}
    ${kpi('Saldo',BRL(r.sal),'sem transferências',r.sal<0?'neg':'pos')} ${kpi('Benefícios',BRL(r.va),'fora do saldo','amb')}
  </div>
  <p class="note" style="margin-bottom:14px">Realizado considera apenas movimentos confirmados do orçamento.
    Compras no crédito entram quando a fatura é paga; transferências e reembolsos não são renda.
    ${r.reembolsos>0?'Reembolsos recebidos, separados da renda: <b>'+BRL(r.reembolsos)+'</b>.':''}</p>
  <div class="panel"><h2>${mLabel(MREF)} <small>${ls.length} de ${doMes.length} lançamento${doMes.length===1?'':'s'}</small>
    <select style="max-width:140px" onchange="setMes(this.value)">
      ${mesesDisponiveis().map(k=>`<option value="${k}" ${k===MREF?'selected':''}>${mLabel(k)}</option>`).join('')}
    </select></h2>
  <div class="pbody" style="padding-bottom:0">
    ${barraFiltro('lanc', {placeholder:'Buscar por descrição…',
      tipos:[['Entrada','Entradas'],['Saída','Saídas']], categorias:cats})}
  </div>
  <div class="tw"><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th>
    <th>Pago com</th><th>Quem</th><th class="r">Valor</th>
    <th></th></tr></thead><tbody>
  ${ls.map(l=>`<tr class="${l.protegido||l.beneficio?'dim':''}">
    <td class="mono">${String(l.data).split('-').reverse().join('/')}</td>
    <td>${esc(l.descricao)}${l.protegido?' <span class="tag t-g">protegido</span>':''}${l.beneficio?' <span class="tag t-g">benefício</span>':''}${
      mesDeCaixa(l)!==ym(l.data)?` <span class="tag t-w">sai do caixa em ${mLabel(mesDeCaixa(l))}</span>`:''}
    ${l.status==='Projetado'?' <span class="tag t-g">previsto</span>':''}
    ${l.cartao||l.beneficio||l.protegido?'':`<button class="chip ${l.na_gaveta?'on':''}"
      title="Contar no Planejamento do Painel"
      onclick="setRow('lancamentos','${l.id}','na_gaveta',${!l.na_gaveta})">planej.</button>`}</td>
    <td><select aria-label="Categoria de ${esc(l.descricao)}"
      style="min-width:135px;padding:4px 7px;font-size:12px"
      onchange="setCategoriaLanc('${l.id}',this.value)">
      ${[...new Set([l.categoria,...CATS])].map(c=>`<option value="${esc(c)}" ${c===l.categoria?'selected':''}>${esc(c)}</option>`).join('')}
    </select></td>
    <td><select aria-label="Pago com de ${esc(l.descricao)}"
      style="min-width:175px;padding:4px 7px;font-size:12px"
      onchange="setPagoComLanc('${l.id}',this.value)">
      <option value="" ${!l.cartao?'selected':''}>À vista (débito, Pix, dinheiro)</option>
      ${[...new Set([l.cartao,...cartoesAtivos.map(c=>c.nome)].filter(Boolean))].map(c=>`<option value="${esc(c)}" ${c===l.cartao?'selected':''}>${esc(c)}</option>`).join('')}
    </select></td><td>${esc(l.quem)}</td>
    <td class="r" style="font-weight:600;color:${l.tipo==='Entrada'?'var(--pos)':'var(--neg)'}">
      ${l.tipo==='Entrada'?'+':'−'} ${BRL(l.valor)}</td>
    <td class="r"><button class="btn dgr" onclick="delRow('lancamentos','${l.id}')">excluir</button></td></tr>`).join('')
    ||`<tr><td colspan="7" class="note" style="padding:20px;text-align:center">${
      doMes.length?'Nenhum lançamento bate com o filtro.':'Nenhum lançamento neste mês.'}</td></tr>`}
  </tbody></table></div></div>`;
}
/* Trocar categoria/tipo só atualiza a dica e o "*" — sem redesenhar a tela,
   que zeraria o que já foi preenchido no formulário. */
window.lancCampos=()=>{
  const c=$('l_c')?.value, t=$('l_t')?.value;
  const lbl=$('l_cart_lbl'); if(lbl) lbl.textContent='Pago com'+(c==='Cartão'?' *':'');
  const h=$('l_hint'); if(h) h.style.display=(c==='Cartão'&&t==='Entrada')?'':'none';
  lancParcelasAtualiza(true);
};
window.addLancTerc=async()=>{
  const data=$('lt_d')?.value||hoje();
  const pessoa=($('lt_p')?.value||'').trim();
  const descricao=($('lt_n')?.value||'').trim();
  const valor=parseFloat($('lt_v')?.value);
  const cartao=$('lt_cart')?.value||null;
  if(!data||!pessoa||!descricao||!valor) return toast('Preencha data, pessoa, descrição e valor');

  const vezes=cartao ? Math.max(1,+(LANC_TERC_FORM.n||1)) : 1;
  const comp1=cartao ? ($('lt_comp')?.value || mLabel(MREF)) : null;
  const avanca=(comp,i)=>{
    const [mm,aa]=comp.split('/').map(Number);
    const t=mm-1+i;
    return String(t%12+1).padStart(2,'0')+'/'+(aa+Math.floor(t/12));
  };

  const gravados=[];
  for(let i=0;i<vezes;i++){
    const terc=await inserir('terceiros',{
      pessoa,
      descricao:vezes>1 ? `Parcela ${i+1}/${vezes} — ${descricao}` : descricao,
      valor,recebido:false,
      origem:cartao||'À vista',
      cartao,
      competencia:cartao?avanca(comp1,i):null,
      data_saida:cartao?null:data,
      previsao:null
    });
    if(!terc){
      for(const x of gravados) await remover('terceiros',x.id);
      return toast('Não consegui registrar todas as parcelas; o lançamento foi desfeito',4200);
    }
    gravados.push(terc);
  }

  if(!cartao){
    const mov=await inserir('lancamentos',{
      data,descricao:descricao+' — '+pessoa,
      categoria:'Terceiros',tipo:'Saída',quem:pessoa,valor,
      status:data>hoje()?'Projetado':'Confirmado',
      criado_por:USER.id,na_gaveta:false,
      observacao:'Gasto de terceiro lançado pela tela Lançamentos; fica a receber de '+pessoa+'.'
    });
    if(!mov){
      for(const x of gravados) await remover('terceiros',x.id);
      return toast('Não consegui registrar o movimento; o valor a receber foi desfeito',4200);
    }
  }

  LANC_TERC_FORM={p:pessoa,d:'',v:'',cartao:'',comp:'',n:'1'};
  MREF=ym(data);
  render();
  toast(cartao
    ? (vezes>1
      ? pessoa+' deve '+vezes+'x de '+BRL(valor)+' · total '+BRL(valor*vezes)+' no '+cartao
      : pessoa+' deve '+BRL(valor)+' · entra no total da fatura do '+cartao+', mas não na parte do casal')
    : pessoa+' deve '+BRL(valor)+' · saiu da conta e ficou a receber');
};

window.addLanc=async()=>{
  const d=$('l_d').value, nInf=$('l_n').value.trim();
  if(!d) return toast('Preencha a data');

  if(LANC_NAT==='caixinha'){
    const metaId=$('l_meta')?.value||null, v=parseFloat($('l_v3')?.value);
    if(!v) return toast('Informe quanto você guardou');
    await guardar(metaId?'meta':'reserva', metaId, {valor:v, data:d, descricao:nInf||undefined});
    MREF=ym(d);
    return;
  }

  const n=nInf, v=parseFloat($('l_v').value), cat=$('l_c').value, cart=$('l_cart')?.value||null,
    tipo=$('l_t').value;
  if(!n||!v) return toast('Preencha descrição e valor');
  if(cat==='Cartão' && !cart) return toast('Escolha o cartão — senão isso não abate a fatura de ninguém', 4400);

  /* Compra parcelada no cartão vira UM parcelamento, não vários lançamentos.
     Assim a fatura recebe só a parcela de cada mês e nunca o valor total em dobro. */
  const parcelas=(cart && tipo==='Saída' && cat!=='Cartão')
    ? Math.max(1,Math.min(24,+($('l_parc')?.value||1))) : 1;
  if(parcelas>1){
    const comp=$('l_fat')?.value || primeiraFaturaCompra(cart,d);
    if(faturaFechada(cart,comp))
      return toast('A fatura de '+mLabel(comp)+' já está fechada. Escolha uma 1ª fatura ainda aberta para não alterar o histórico.',5200);
    const vp=+(v/parcelas).toFixed(2);
    const ok=await inserir('parcelamentos',{
      descricao:n, cartao:cart, valor_parcela:vp,
      total_parcelas:parcelas, restantes:parcelas, primeira_fatura:comp+'-01',
      responsavel:$('l_q').value, origem:'lancamento_parcelado', criado_por:USER.id
    });
    if(ok){
      MREF=ym(d);
      toast(n+' adicionado · '+parcelas+'x de '+BRL(vp)+' · 1ª fatura '+mLabel(comp));
      go('parc');
    }
    return;
  }

  const statusLanc=d>hoje()?'Projetado':'Confirmado';
  const ok=await inserir('lancamentos',{data:d,descricao:n,categoria:cat,cartao:cart,
    tipo,quem:$('l_q').value,valor:v,status:statusLanc,criado_por:USER.id,
    na_gaveta: !cart && !!$('l_gav')?.checked});
  if(ok){
    MREF=ym(d);render();
    const msg = (cat==='Cartão'&&tipo==='Entrada')
      ? n+' lançado · abate '+BRL(v)+' da fatura do '+cart
      : cart && cat!=='Cartão'
      ? n+' lançado no '+cart+' · entra na fatura, não sai do saldo agora'
      : d>hoje()
      ? n+' lançado para '+d.split('-').reverse().join('/')+' · '+(tipo==='Entrada'?'entra no':'sai do')+' saldo nesse dia'
      : n+' lançado · '+(tipo==='Entrada'?'entrou no':'saiu do')+' saldo da conta';
    toast(msg);
  }
};
window.setCategoriaLanc=async(id,categoria)=>{
  const l=D.lancamentos.find(x=>x.id===id);
  if(!l || l.categoria===categoria) return;
  if(await atualizar('lancamentos',id,{categoria})){
    render();
    toast('Categoria alterada para '+categoria);
  }
};
window.setPagoComLanc=async(id,cartao)=>{
  const l=D.lancamentos.find(x=>x.id===id);
  const novo=cartao||null;
  if(!l || (l.cartao||null)===novo) return;
  if(l.categoria==='Cartão' && !novo){
    render();
    return toast('Lançamento de fatura precisa continuar ligado a um cartão');
  }
  const patch={cartao:novo};
  /* Ao trocar o cartão manualmente, a competência explícita antiga pode pertencer
     ao ciclo do cartão anterior. Deixa o Dueto recalcular pelo cartão/data escolhidos. */
  if((l.cartao||null)!==novo) patch.competencia_fatura=null;
  if(await atualizar('lancamentos',id,patch)){
    render();
    toast(novo?'Pago com alterado para '+novo:'Alterado para pagamento à vista');
  }
};
window.delRow=async(t,id)=>{if(await remover(t,id)){render();toast('Excluído');}};

function vParc(){
  const cartoes=[...new Set(D.parcelamentos.map(p=>p.cartao).filter(Boolean))].sort();
  const comStatus=D.parcelamentos.map(p=>({...p, _status:p.restantes>0?'ativa':'quitada'}));
  const lista=aplicaFiltro('parc', comStatus, 'descricao', '_status', 'cartao');
  return head('Parcelamentos','Cada dívida com quantas faltam e quando termina.')
  +`<div class="kpis">
    ${kpi('Saldo devedor',BRL(saldoParc()),'','amb')}
    ${kpi('Parcelas este mês',BRL(parcelasMes(ym(hoje()))))}
    ${kpi('Dívidas ativas',D.parcelamentos.filter(p=>p.restantes>0).length)}
  </div>
  <div class="panel"><h2>Dívidas <small>${lista.length} de ${D.parcelamentos.length} · edite as restantes para corrigir</small></h2>
  <div class="pbody" style="padding-bottom:0">
    ${barraFiltro('parc', {placeholder:'Buscar dívida…',
      tipos:[['ativa','Ativas'],['quitada','Quitadas']], categorias:cartoes})}
  </div>
  <div class="tw"><table><thead><tr><th>Dívida</th><th>Cartão</th><th class="r">Parcela</th>
    <th class="c">Faltam</th><th class="r">Saldo</th><th>Termina</th><th></th></tr></thead><tbody>
  ${lista.map(p=>{
    const meses=mesesDaParcela(p);
    const irregular=Array.isArray(p.competencias)&&p.competencias.length;
    const fim=meses.length?meses[meses.length-1]:null;
    const aberto=PARC_ABERTO===p.id;
    const quitada=+p.restantes<=0;
    return `<tr class="${quitada?'dim':''}"><td><b>${esc(p.descricao)}</b>${p.origem==='simulacao_confirmada'?' <span class="tag t-i">simulada</span>':''}
      ${irregular?' <span class="tag t-w">meses definidos</span>':''}</td>
    <td>${p.cartao?esc(p.cartao):`<span class="tag t-w">crediário</span>
      <select style="padding:2px 5px;margin-top:3px;font-size:12px"
        onchange="setDiaCrediario('${p.id}',+this.value)">
        <option value="31" ${(+p.dia||31)===31?'selected':''}>último dia útil</option>
        ${Array.from({length:30},(_,i)=>i+1).map(d=>`<option value="${d}" ${
          +p.dia===d?'selected':''}>dia ${String(d).padStart(2,'0')}</option>`).join('')}
      </select>`}</td>
    <td class="r">${BRL(p.valor_parcela)}</td>
    <td class="c"><input type="number" min="0" value="${p.restantes}" style="width:56px;padding:3px 5px;text-align:center"
      onchange="setRow('parcelamentos','${p.id}','restantes',Math.max(0,+this.value))"></td>
    <td class="r"><b>${BRL(p.valor_parcela*p.restantes)}</b></td>
    <td>${fim?mLabel(fim):'—'}</td>
    <td class="r" style="white-space:nowrap">
      ${quitada?'':`<button class="btn alt sm" onclick="toggleParc('${p.id}')" title="Ver ou editar os meses">${aberto?'▾':'▸'} meses</button>`}
      <button class="btn dgr" onclick="delRow('parcelamentos','${p.id}')">excluir</button></td></tr>
    ${(aberto && !quitada)?`<tr class="sub"><td colspan="7" style="padding:4px 15px 10px">
      <span class="note">Meses em que cai:</span>
      <input value="${meses.map(m=>mLabel(m)).join(', ')}" style="width:min(420px,70%);padding:3px 7px;margin-left:6px"
        onchange="setCompetencias('${p.id}',this.value)"
        title="Escreva MM/AAAA separando por vírgula. Deixe em branco para voltar ao mês a mês.">
      ${irregular?'<span class="note" style="margin-left:8px">este parcelamento pula mês</span>'
                 :'<span class="note" style="margin-left:8px">mensais consecutivas</span>'}
    </td></tr>`:''}`;}).join('')
    ||`<tr><td colspan="6" class="note" style="padding:20px;text-align:center">${
      D.parcelamentos.length?'Nenhuma dívida bate com o filtro.':'Nenhum parcelamento. Use "Nova compra" para simular e adicionar.'}</td></tr>`}
  </tbody></table></div>
  <div class="pbody"><button class="btn" onclick="go('compra')">Simular nova compra</button></div></div>`;
}
window.setRow=async(t,id,campo,val)=>{if(await atualizar(t,id,{[campo]:val})){render();toast('Atualizado');}};
window.setDiaCrediario=async(id,val)=>{
  const desde=ym(hoje())+'-01';
  if(await atualizar('parcelamentos',id,{dia:val,dia_desde:desde})){
    render(); toast('Dia do crediário atualizado a partir de '+mLabel(ym(desde)));
  }
};

function vAssin(){
  const cartoes=[...new Set(D.assinaturas.map(a=>a.cartao).filter(Boolean))].sort();
  const comStatus=D.assinaturas.map(a=>({...a, _status:a.projetar?'ativa':'encerrada'}));
  const lista=aplicaFiltro('assin', comStatus, 'descricao', '_status', 'cartao');
  return head('Assinaturas','Desmarque para ver na hora quanto sobraria sem ela.')
  +`<div class="kpis">${kpi('Total ativo',BRL(totAssin()))}
    ${kpi('Por ano',BRL(totAssin()*12),'','amb')}
    ${kpi('Ativas',D.assinaturas.filter(a=>a.projetar).length+' de '+D.assinaturas.length)}</div>
  <div class="panel"><h2>Assinaturas <small>${lista.length} de ${D.assinaturas.length} · clique numa linha pra dizer
    desde quando ela cobra nesse cartão</small></h2>
  <div class="pbody" style="padding-bottom:0">
    ${barraFiltro('assin', {placeholder:'Buscar assinatura…',
      tipos:[['ativa','Ativas'],['encerrada','Encerradas']], categorias:cartoes})}
  </div>
  <div class="tw"><table><thead><tr><th class="c">Projetar</th><th>Nome</th><th>Cartão</th>
    <th class="c">Dia</th><th class="r">Valor</th><th class="r">Por ano</th><th></th></tr></thead><tbody>
  ${lista.map(a=>{
    const aberto=ASSIN_ABERTO===a.id;
    return `<tr class="${a.projetar?'':'dim'}">
    <td class="c"><input type="checkbox" ${a.projetar?'checked':''} style="width:auto;cursor:pointer"
      onchange="toggleAssinatura('${a.id}',this.checked)"></td>
    <td><b style="cursor:pointer" onclick="toggleAssin('${a.id}')">${aberto?'▾ ':'▸ '}${esc(a.descricao)}</b>${a.observacao?`<br><span class="tag t-w">${esc(a.observacao)}</span>`:''}${
      !a.dia?' <span class="tag t-w">sem dia — projeção pode errar</span>':''}</td>
    <td>${esc(a.cartao||'—')}</td>
    <td class="c"><input type="number" min="1" max="31" value="${a.dia||''}" placeholder="—" style="width:48px;padding:3px 5px;text-align:center"
      onchange="mudarAssinatura('${a.id}','dia',this.value?+this.value:null)"></td>
    <td class="r">${BRL(a.valor)}</td>
    <td class="r">${a.projetar?BRL(a.valor*12):'—'}</td>
    <td class="r"><button class="btn dgr" onclick="delRow('assinaturas','${a.id}')">excluir</button></td></tr>
    ${aberto?`<tr class="sub"><td colspan="7" style="padding:4px 15px 10px">
      <span class="note">Vigência nesta versão/cartão:</span>
      <input type="date" value="${a.ativo_desde||''}" style="padding:3px 7px;margin-left:6px"
        onchange="setRow('assinaturas','${a.id}','ativo_desde',this.value||null)">
      <span class="note" style="margin-left:8px">até</span>
      <input type="date" value="${a.cancelado_em||''}" style="padding:3px 7px;margin-left:6px"
        onchange="setFimAssinatura('${a.id}',this.value||null)">
      <span class="note" style="margin-left:8px">encerrar não apaga meses anteriores; reativar cria uma nova vigência.</span>
    </td></tr>`:''}`;}).join('')
    ||`<tr><td colspan="6" class="note" style="padding:20px;text-align:center">${
      D.assinaturas.length?'Nenhuma assinatura bate com o filtro.':'Nenhuma assinatura cadastrada.'}</td></tr>`}
  </tbody></table></div>
  <div class="pbody"><div class="form">
    <div class="fld"><label>Nome</label><input id="a_n" placeholder="Ex.: Netflix"></div>
    <div class="fld"><label>Valor</label><input type="number" step="0.01" id="a_v"></div>
    <div class="fld"><label>Cartão</label><input id="a_c" placeholder="opcional"></div>
    <div class="fld"><label>&nbsp;</label><button class="btn" onclick="addAssin()">Adicionar</button></div>
  </div></div></div>`;
}
window.addAssin=async()=>{
  const n=$('a_n').value.trim(),v=parseFloat($('a_v').value);
  if(!n||!v) return toast('Preencha nome e valor');
  if(await inserir('assinaturas',{descricao:n,valor:v,cartao:$('a_c').value.trim()||null,
      projetar:true,ativo_desde:hoje(),cancelado_em:null}))
    {render();toast(n+' adicionada');}
};
window.setFimAssinatura=async(id,data)=>{
  const a=D.assinaturas.find(x=>x.id===id); if(!a) return;
  if(await atualizar('assinaturas',id,{cancelado_em:data||null,projetar:!data})){
    render(); toast(data?'Assinatura encerrada sem apagar o histórico':'Fim removido');
  }
};
window.toggleAssinatura=async(id,ativa)=>{
  const a=D.assinaturas.find(x=>x.id===id); if(!a) return;
  if(!ativa){
    if(await atualizar('assinaturas',id,{projetar:false,cancelado_em:hoje()})){
      render(); toast(a.descricao+' encerrada hoje; histórico preservado');
    }
    return;
  }
  if(a.cancelado_em){
    const nova={descricao:a.descricao,valor:+a.valor,cartao:a.cartao||null,dia:a.dia||null,
      projetar:true,observacao:a.observacao||null,ativo_desde:hoje(),cancelado_em:null};
    if(await inserir('assinaturas',nova)){
      /* Ao reativar uma vigência encerrada, a nova linha é ativa. Se a tela
         estiver filtrada em "Encerradas", ela sumia imediatamente e parecia
         que o app só estava somando o valor sem existir assinatura. */
      filtroDe('assin').tipo='ativa';
      ASSIN_ABERTO=null;
      render();
      toast(a.descricao+' reativada · mostrando assinaturas ativas');
    }
  }else if(await atualizar('assinaturas',id,{projetar:true})){render();toast(a.descricao+' voltou à projeção');}
};
window.mudarAssinatura=async(id,campo,val)=>{
  const a=D.assinaturas.find(x=>x.id===id); if(!a || a[campo]===val) return;
  if(!a.projetar || a.cancelado_em){
    if(await atualizar('assinaturas',id,{[campo]:val})){render();toast('Histórico corrigido');}
    return;
  }
  const fim=diaAnterior(hoje());
  const velha=await atualizar('assinaturas',id,{projetar:false,cancelado_em:fim});
  if(!velha) return;
  const nova={descricao:a.descricao,valor:+a.valor,cartao:a.cartao||null,dia:a.dia||null,
    projetar:true,observacao:a.observacao||null,ativo_desde:hoje(),cancelado_em:null,[campo]:val};
  if(await inserir('assinaturas',nova)){render();toast('Nova vigência criada a partir de hoje');}
};

let TERC_ORIG='Pix', GRUPO_ABERTO=null;
window.TERC_FORM={p:'',d:'',v:'',n:'1'};  /* global: os campos do formulário gravam aqui */
function vTerc(){
  const hj=hoje(), kAtual=ym(hj);
  const dias=t=>t.data_saida?Math.max(0,Math.round((new Date(hj+'T12:00:00')-new Date(t.data_saida+'T12:00:00'))/86400000)):null;
  const atrasado=t=>saldoTerc(t)>0 && t.previsao && t.previsao<hj;
  const noCartao=t=>!!t.cartao;
  const emAberto=t=>saldoTerc(t)>0.009;

  const abertos=D.terceiros.filter(emAberto);
  const fora=abertos.filter(t=>!noCartao(t));
  const vencidos=abertos.filter(atrasado);
  const parados=abertos.filter(t=>!t.previsao&&!t.cartao&&dias(t)!==null&&dias(t)>=30);
  /* A próxima fatura é calculada por cartão: cartões diferentes podem estar em competências diferentes. */
  const proxPorCartao=D.cartoes.filter(c=>c.ativo).map(c=>
    D.ciclos.filter(x=>x.cartao===c.nome&&x.vence&&x.vence>=hj)
      .sort((a,b)=>a.vence.localeCompare(b.vence))[0]
  ).filter(Boolean);
  const proxCompPorCartao=new Map(proxPorCartao.map(c=>[c.cartao,c.competencia]));
  const tercProx=D.terceiros.filter(t=>
      t.cartao && proxCompPorCartao.get(t.cartao)===compTercK(t.competencia))
    .reduce((s,t)=>s+(+t.valor||0),0);
  const proxResumo=proxPorCartao.length
    ? proxPorCartao.length+' '+(proxPorCartao.length===1?'cartão':'cartões')+' com ciclo mapeado'
    : 'nenhum ciclo futuro mapeado';
  const presos=D.terceiros.filter(t=>t.cartao&&compTercK(t.competencia)>=kAtual)
    .reduce((s,t)=>s+(+t.valor||0),0);
  const em30=new Date(hj+'T12:00:00'); em30.setDate(em30.getDate()+30);
  const ate30=diaChave(em30);
  const volta30=fora.filter(t=>t.previsao&&t.previsao>=hj&&t.previsao<=ate30)
    .reduce((s,t)=>s+saldoTerc(t),0);

  const pessoasTodas=[...new Set(D.terceiros.map(t=>t.pessoa))].sort();
  const ehCart=D.cartoes.some(c=>c.nome===TERC_ORIG);
  const vezes=Math.max(1,+(window.TERC_FORM.n||1));
  const comStatus=D.terceiros.map(t=>({...t,_status:emAberto(t)?'pendente':'recebido'}));
  const filtrados=aplicaFiltro('terc',comStatus,['pessoa','descricao'],'_status','pessoa');
  const exibindoRecebidos=filtroDe('terc').tipo==='recebido';

  const porPessoa=new Map();
  filtrados.forEach(t=>{
    if(!porPessoa.has(t.pessoa)) porPessoa.set(t.pessoa,[]);
    porPessoa.get(t.pessoa).push(t);
  });
  const grupos=[...porPessoa.entries()].map(([p,itens])=>({
    pessoa:p,itens,
    aberto:itens.reduce((s,t)=>s+saldoTerc(t),0),
    total:itens.reduce((s,t)=>s+(+t.valor||0),0),
    recebido:itens.reduce((s,t)=>s+valorRecebidoTerc(t),0),
    proximas:itens.filter(t=>t.cartao&&compTercK(t.competencia)>=kAtual)
  })).sort((a,b)=>b.aberto-a.aberto || a.pessoa.localeCompare(b.pessoa));

  const alertas=[];
  if(vencidos.length) alertas.push({c:'bad',t:vencidos.length+' cobrança'+(vencidos.length===1?' atrasada':'s atrasadas'),
    d:BRL(vencidos.reduce((s,t)=>s+saldoTerc(t),0))+' fora do prazo combinado.'});
  if(parados.length) alertas.push({c:'warn',t:parados.length+' valor'+(parados.length===1?' sem prazo há 30+ dias':'es sem prazo há 30+ dias'),
    d:BRL(parados.reduce((s,t)=>s+saldoTerc(t),0))+' merecem revisão.'});
  if(tercProx>0) alertas.push({c:'info',t:'Próximas faturas têm '+BRL(tercProx)+' de terceiros',
    d:'Soma a próxima competência mapeada de cada cartão; continua na fatura mesmo se a pessoa já reembolsou.'});

  return head('Terceiros','Quem usou dinheiro ou cartão de vocês, quanto ainda falta voltar e em quais faturas isso aparece.')
  +`<div class="kpis">
    ${kpi('A receber',BRL(aReceber()),abertos.length+' registro'+(abertos.length===1?'':'s')+' com saldo','amb')}
    ${kpi('Nas próximas faturas',BRL(tercProx),proxResumo)}
    ${kpi('Limite comprometido',BRL(presos),'parcelas de terceiros atuais e futuras')}
    ${kpi('Atrasado',BRL(vencidos.reduce((s,t)=>s+saldoTerc(t),0)),vencidos.length?vencidos.length+' cobrança'+(vencidos.length===1?'':'s'):'nenhuma',vencidos.length?'amb':'')}
    ${kpi('Volta em até 30 dias',BRL(volta30),'fora do cartão')}
    ${kpi('Já recebido',BRL(recebido()),'inclui pagamentos parciais','pos')}
  </div>

  ${alertas.length?`<div class="v107-alerts">${alertas.map(a=>`<div class="v107-alert ${a.c}"><b>${a.t}</b><span>${a.d}</span></div>`).join('')}</div>`:''}

  <div class="panel"><h2>Filtrar <small>pessoa, descrição e situação</small></h2>
    <div class="pbody" style="padding-bottom:14px">
      ${barraFiltro('terc',{placeholder:'Buscar por pessoa ou compra…',
        tipos:[['pendente','A receber'],['recebido','Recebidos']],categorias:pessoasTodas})}
    </div>
  </div>

  <div class="panel"><h2>Por pessoa <small>${grupos.length} pessoa${grupos.length===1?'':'s'} · abra uma linha para ver tudo</small></h2>
    <div class="v107-person-list">
    ${grupos.map(g=>{
      const comps=[...new Set(g.proximas.map(t=>t.competencia).filter(Boolean))].sort((a,b)=>compTercK(a).localeCompare(compTercK(b)));
      return `<details class="v107-person">
        <summary>
          <span><b>${esc(g.pessoa)}</b><small>${g.itens.length} registro${g.itens.length===1?'':'s'}${comps.length?' · até '+comps[comps.length-1]:''}</small></span>
          <span class="v107-person-money"><b>${BRL(exibindoRecebidos?g.recebido:g.aberto)}</b><small>${exibindoRecebidos?'recebido':(g.aberto>0?'a receber':'quitado')}</small></span>
        </summary>
        <div class="v107-person-body"><div class="tw"><table><thead><tr>
          <th>Compra / compromisso</th><th>Fatura / prazo</th><th class="r">Valor</th>
          <th class="r">Recebido</th><th class="r">Falta</th><th></th>
        </tr></thead><tbody>
        ${g.itens.slice().sort((a,b)=>(compTercK(a.competencia)||a.previsao||'9999').localeCompare(compTercK(b.competencia)||b.previsao||'9999')).map(t=>{
          const rec=valorRecebidoTerc(t), falta=saldoTerc(t), d=dias(t);
          const quando=t.cartao
            ? '<span class="tag t-i">'+esc(t.cartao)+' · '+esc(t.competencia||'sem competência')+'</span>'
            : t.previsao
              ? '<span class="tag '+(atrasado(t)?'t-no':'t-g')+'">'+(atrasado(t)?'atrasado · ':'previsto · ')+dataCurta(t.previsao)+'</span>'
              : '<span class="tag '+(d!=null&&d>=30?'t-w':'t-g')+'">sem prazo'+(d!=null?' · '+d+'d':'')+'</span>';
          return `<tr class="${falta<=0?'dim':''}">
            <td><b>${esc(descBaseTerc(t.descricao)||t.descricao)}</b>
              ${t.descricao!==descBaseTerc(t.descricao)?'<span class="note" style="display:block">'+esc(t.descricao)+'</span>':''}</td>
            <td>${quando}</td><td class="r">${BRL(t.valor)}</td>
            <td class="r" style="color:var(--pos)">${BRL(rec)}</td>
            <td class="r" style="font-weight:700;color:${falta>0?'var(--amber)':'var(--pos)'}">${BRL(falta)}</td>
            <td class="r"><div class="v107-row-actions">
              ${falta>0?`<button class="btn alt sm" onclick="receberTercParcial('${t.id}')">parcial</button>
                <button class="btn sm" onclick="receberTerc('${t.id}',true)">recebi</button>`
                :`<button class="btn alt sm" onclick="receberTerc('${t.id}',false)">reabrir</button>`}
              <button class="btn dgr sm" onclick="delRow('terceiros','${t.id}')">excluir</button>
            </div></td></tr>`;
        }).join('')}
        </tbody></table></div>
        <div class="v107-person-foot"><span>Total relacionado: <b>${BRL(g.total)}</b></span>
          <span>Já voltou: <b>${BRL(g.recebido)}</b></span><span>Falta: <b>${BRL(g.aberto)}</b></span></div>
        </div>
      </details>`;
    }).join('') || '<div class="pbody"><p class="note">Nada bate com o filtro.</p></div>'}
    </div>
  </div>

  <div class="panel"><h2>Registrar terceiro <small>cartão, Pix, dinheiro ou transferência</small></h2>
  <div class="pbody">
    <div class="form">
      <div class="fld"><label>Quem</label><input id="t_p" placeholder="Ex.: Mãe"
        value="${esc(window.TERC_FORM.p||'')}" oninput="tercSet('p',this.value)"></div>
      <div class="fld" style="grid-column:span 2"><label>O que é</label>
        <input id="t_d" placeholder="Ex.: Renner"
          value="${esc(window.TERC_FORM.d||'')}" oninput="tercSet('d',this.value)"></div>
      <div class="fld"><label>Saiu de onde</label><select id="t_o" onchange="setTercOrig(this.value)">
        <optgroup label="Fora do cartão">
          <option ${TERC_ORIG==='Pix'?'selected':''}>Pix</option>
          <option ${TERC_ORIG==='Dinheiro'?'selected':''}>Dinheiro</option>
          <option ${TERC_ORIG==='Transferência'?'selected':''}>Transferência</option>
        </optgroup>
        <optgroup label="Nos cartões de vocês">
          ${D.cartoes.filter(c=>c.ativo).map(c=>`<option ${TERC_ORIG===c.nome?'selected':''}>${esc(c.nome)}</option>`).join('')}
        </optgroup>
      </select></div>
      ${ehCart
        ? `<div class="fld"><label>Em quantas vezes</label><select id="t_n" onchange="tercSet('n',this.value,true)">
              ${Array.from({length:24},(_,i)=>i+1).map(n=>`<option value="${n}" ${String(window.TERC_FORM.n||'1')===String(n)?'selected':''}>${n===1?'à vista':n+'x'}</option>`).join('')}
            </select></div>
           <div class="fld"><label>${vezes>1?'Valor de cada parcela':'Valor'}</label>
             <input type="number" step="0.01" id="t_v" value="${window.TERC_FORM.v||''}"
               oninput="tercSet('v',this.value)" onchange="tercSet('v',this.value,true)"></div>
           <div class="fld"><label>${vezes>1?'Fatura da 1ª parcela':'Em qual fatura'}</label>
            <select id="t_cp">${mesesDisponiveis().map(m=>`<option value="${mLabel(m)}" ${m===MREF?'selected':''}>${mLabel(m)}</option>`).join('')}</select></div>`
        : `<div class="fld"><label>Valor</label><input type="number" step="0.01" id="t_v" value="${window.TERC_FORM.v||''}" oninput="tercSet('v',this.value)"></div>
           <div class="fld"><label>Quando saiu</label><input type="date" id="t_ds" value="${hoje()}"></div>
           <div class="fld"><label>Previsão de volta</label><input type="date" id="t_pv"></div>`}
      <div class="fld"><label>&nbsp;</label><button class="btn" onclick="addTerc()">Registrar</button></div>
    </div>
    <p class="note" style="margin-top:10px">“Recebido” significa que a pessoa realmente devolveu o dinheiro.
      A compra continua aparecendo na composição da fatura original. Pagamento parcial fica no botão <b>parcial</b>.</p>
  </div></div>`;
}
window.addTerc=async()=>{
  const p=$('t_p').value.trim(), d=$('t_d').value.trim(), v=parseFloat($('t_v').value);
  if(!p||!d||!v) return toast('Preencha quem, o que é e o valor');
  const origem=$('t_o')?.value||'Pix';
  TERC_ORIG=origem;
  const ehCartao=D.cartoes.some(c=>c.nome===origem);
  /* Parcelado: uma linha por fatura, com "Parcela i/n" na descrição — é o
     formato que a própria lista agrupa de volta num compromisso só. */
  const n = ehCartao ? Math.max(1, +(window.TERC_FORM.n||1)) : 1;
  const comp1 = ehCartao ? ($('t_cp')?.value || mLabel(MREF)) : null;
  const avanca = (comp, i) => {               /* 'MM/AAAA' + i meses */
    const [mm,aa]=comp.split('/').map(Number);
    const t=mm-1+i;
    return String(t%12+1).padStart(2,'0')+'/'+(aa+Math.floor(t/12));
  };
  let gravadas=0;
  for(let i=0;i<n;i++){
    const ok=await inserir('terceiros',{
      pessoa:p, descricao: n>1 ? `Parcela ${i+1}/${n} — ${d}` : d,
      valor:v, recebido:false, origem,
      cartao: ehCartao?origem:null,
      competencia: ehCartao ? avanca(comp1,i) : null,
      data_saida: ehCartao ? null : ($('t_ds')?.value || hoje()),
      previsao:   ehCartao ? null : ($('t_pv')?.value || null)});
    if(!ok) break;
    gravadas++;
  }
  if(gravadas){
    window.TERC_FORM={p:'',d:'',v:'',n:'1'}; render();
    toast(gravadas>1
      ? `${p} deve ${gravadas}x de ${BRL(v)} — ${BRL(v*gravadas)} no total, na fatura do ${origem}`
      : p+' deve '+BRL(v)+(ehCartao?' na fatura de '+origem:''));
  }
};
/* marcar como recebido guarda também a data */
/* Trocar "saiu de onde" redesenha a tela (muda os campos seguintes). Sem
   guardar o que já foi digitado, pessoa/descrição/valor se perdiam e o
   botão Registrar reclamava que faltava preencher. */
/* guarda o que foi digitado e redesenha — render() não é global */
window.tercSet=(campo,val,redesenha)=>{
  window.TERC_FORM[campo]=val;
  if(redesenha) render();
};
window.setTercOrig=v=>{
  window.TERC_FORM={p:$('t_p')?.value||'', d:$('t_d')?.value||'',
                    v:$('t_v')?.value||'', n:window.TERC_FORM.n||'1'};
  TERC_ORIG=v; render();
  setTimeout(()=>$('t_v')?.focus(),0);
};
window.setPlano=(campo,v)=>{
  if(campo==='vida'){ PLANO_VIDA=+v; PLANO_VIDA_AUTO=false; }
  else if(campo==='caixa') PLANO_CAIXA=+v;
  else if(campo==='colchao') PLANO_COLCHAO=+v;
  render();
};
window.addEvento=(finId,tipo)=>{
  if(!PLANO_EVENTOS[finId]) PLANO_EVENTOS[finId]=[];
  const hj=hoje();
  PLANO_EVENTOS[finId].push({id:'ev'+(++PLANO_ID), tipo, data:hj,
    valor: tipo==='guardar'?500:0, parcelas: tipo==='antecipar'?1:0,
    controla: tipo==='antecipar'?'parcelas':'valor'});
  render();
};
window.delEvento=(finId,id)=>{
  PLANO_EVENTOS[finId]=(PLANO_EVENTOS[finId]||[]).filter(e=>e.id!==id);
  render();
};
window.setEvento=(finId,id,campo,v)=>{
  const ev=(PLANO_EVENTOS[finId]||[]).find(e=>e.id===id); if(!ev) return;
  if(campo==='tipo'){ ev.tipo=v; ev.controla = v==='antecipar'?'parcelas':'valor'; }
  else if(campo==='data'){ ev.data=v; }
  else if(campo==='valor'){ ev.valor=+v||0; ev.controla='valor'; }
  else if(campo==='parcelas'){ ev.parcelas=Math.max(0,+v||0); ev.controla='parcelas'; }
  render();
};
window.gerarSugestaoPlano=(finId)=>{
  const fin=D.financiamentos.find(x=>x.id===finId); if(!fin) return;
  const auto=sugestaoAutomatica(fin, PLANO_VIDA, PLANO_COLCHAO, PLANO_HORIZ);
  PLANO_EVENTOS[finId]=auto;
  render(); toast('Sugestão gerada — edite ou exclua o que quiser');
};
window.limparPlano=(finId)=>{
  if(!confirm('Apagar todos os eventos deste financiamento?')) return;
  PLANO_EVENTOS[finId]=[]; render();
};
window.abrirGrupo=(p,d)=>{ const ch=p+'|'+d; GRUPO_ABERTO = GRUPO_ABERTO===ch?null:ch; render(); };
async function entradaRecebimentoTerc(t,valor){
  if(!valor || valor<=0) return false;
  if(!confirm('Registrar também '+BRL(valor)+' como entrada no saldo da conta?')) return false;
  return !!(await inserir('lancamentos',{
    data:hoje(),descricao:'Recebido de '+t.pessoa+' — '+(descBaseTerc(t.descricao)||t.descricao),
    categoria:'Terceiros',tipo:'Entrada',quem:'Casal',valor:+valor.toFixed(2),
    status:'Confirmado',observacao:'Reembolso de terceiro registrado pela aba Terceiros.'
  }));
}
window.receberTerc=async(id,v)=>{
  const t=D.terceiros.find(x=>x.id===id); if(!t) return;
  const faltava=saldoTerc(t);
  const patch=v
    ? {recebido:true,valor_recebido:+t.valor,recebido_em:hoje()}
    : {recebido:false,valor_recebido:0,recebido_em:null};
  if(await atualizar('terceiros',id,patch)){
    if(v && faltava>0) await entradaRecebimentoTerc(t,faltava);
    render(); toast(v?'Recebimento registrado':'Voltou para a lista a receber');
  }
};
window.receberTercParcial=async id=>{
  const t=D.terceiros.find(x=>x.id===id); if(!t) return;
  const falta=saldoTerc(t);
  if(falta<=0) return toast('Este valor já foi recebido');
  const raw=prompt('Quanto recebeu agora? Falta '+BRL(falta));
  if(raw==null) return;
  const valor=notaNumero(String(raw).trim());
  if(!Number.isFinite(valor)||valor<=0||valor>falta+0.009)
    return toast('Informe um valor entre R$ 0,01 e '+BRL(falta));
  const novo=Math.min(+t.valor,valorRecebidoTerc(t)+valor);
  const quitou=novo>=+t.valor-0.009;
  if(await atualizar('terceiros',id,{
    valor_recebido:+novo.toFixed(2),recebido:quitou,recebido_em:quitou?hoje():null
  })){
    await entradaRecebimentoTerc(t,valor);
    render(); toast(quitou?'Dívida quitada':'Pagamento parcial registrado · falta '+BRL(+t.valor-novo));
  }
};


function vProj(){
  const f=fluxo(24),neg=f.filter(x=>x.sal<0);
  return head('Projeção 24 meses','Contas atuais, mês a mês. O cenário da casa fica na aba Projeções Casa.')
  +(neg.length?`<div class="warn" style="margin-bottom:16px"><b>Atenção:</b> ${neg.length}
     ${neg.length===1?'mês fica negativo':'meses ficam negativos'}: ${neg.map(x=>mLabel(x.k)).join(', ')}.</div>`
    :`<div class="info" style="margin-bottom:16px">Nenhum mês negativo. Acumulado em 24 meses: ${BRL(f[23].acc)}.</div>`)
  +`<div class="panel"><h2>Mês a mês <small>clique num mês pra ver as parcelas e assinaturas que compõem os cartões</small></h2>
  <div class="tw"><table><thead><tr>
    <th>Mês</th><th class="r">Renda</th><th class="r">Fixas</th><th class="r">Cartões</th>
    <th class="r">Saídas</th><th class="r">Saldo</th><th class="r">Acumulado</th><th class="r">%</th>
  </tr></thead><tbody>
  ${f.map(x=>{
    const parcelas=D.parcelamentos.filter(p=>parcelaCaiEm(p,x.k));
    const assinaturas=D.assinaturas.filter(a=>a.projetar)
      .map(a=>({a, vz:vezesAssinatura(a,x.k)})).filter(r=>r.vz>0);
    const temDetalhe=parcelas.length||assinaturas.length;
    return `<tr class="${temDetalhe?'chk':''}" ${temDetalhe?`onclick="toggleProjMes('${x.k}')"`:''}
      style="${temDetalhe?'cursor:pointer':''}"><td><b>${temDetalhe?(PROJ_ABERTO===x.k?'▾ ':'▸ '):''}${mLabel(x.k)}</b></td>
      <td class="r">${BRL(x.renda)}</td><td class="r">${BRL(x.fix)}</td>
      <td class="r">${BRL(x.cart)}${x.real?' <span class="tag t-ok">real</span>':''}</td>
      <td class="r"><b>${BRL(x.out)}</b></td>
      <td class="r" style="font-weight:600;color:${x.sal<0?'var(--neg)':'var(--pos)'}">${BRL(x.sal)}</td>
      <td class="r">${BRL(x.acc)}</td>
      <td class="r"><span class="pill ${x.pct>.8?'t-no':x.pct>.6?'t-w':'t-ok'}">${PCT(x.pct)}</span></td>
    </tr>
    ${(temDetalhe && PROJ_ABERTO===x.k)?`<tr><td colspan="8" style="padding:0">
      <div style="padding:10px 15px 14px;background:var(--surface)">
        ${parcelas.length?`<div class="kgroup sub">Parcelamentos conhecidos</div>
          ${parcelas.map(p=>`<div class="dline"><span class="note">${esc(p.descricao)}${p.cartao?' · '+esc(p.cartao):''}</span>
            <span>${BRL(p.valor_parcela)}</span></div>`).join('')}`:''}
        ${assinaturas.length?`<div class="kgroup sub" style="margin-top:${parcelas.length?'8px':'0'}">Assinaturas conhecidas</div>
          ${assinaturas.map(r=>`<div class="dline"><span class="note">${esc(r.a.descricao)}${r.a.cartao?' · '+esc(r.a.cartao):''}${r.vz!==1?' × '+r.vz:''}</span>
            <span>${BRL(r.a.valor*r.vz)}</span></div>`).join('')}`:''}
      </div></td></tr>`:''}`;
  }).join('')}</tbody></table></div></div>`;
}
window.toggleProjMes=k=>{ PROJ_ABERTO = PROJ_ABERTO===k ? null : k; render(); };

function vCad(){
  const c=cfg();
  const tabela=(titulo,tab,campos,total)=>{
    const chave='cad_'+tab;
    const campoBusca=campos.filter(f=>f.tipo!=='num'&&f.tipo!=='check').map(f=>f.k);
    const lista=aplicaFiltro(chave, D[tab], campoBusca);
    const f=filtroDe(chave);
    return `
    <div class="panel"><h2>${titulo} <small>${lista.length} de ${D[tab].length}</small></h2>
    ${D[tab].length>4?`<div class="pbody" style="padding-bottom:0">
      ${barraFiltro(chave, {placeholder:'Buscar…'})}
    </div>`:''}
    <div class="tw"><table><thead><tr>
      ${campos.map(fc=>`<th class="${fc.r?'r':''}">${fc.l}</th>`).join('')}<th></th></tr></thead><tbody>
    ${lista.map(x=>`<tr class="${x.ativo===false?'dim':''}">
      ${campos.map(fc=>`<td class="${fc.r?'r':''}">${
        fc.tipo==='check'?`<input type="checkbox" ${x[fc.k]?'checked':''} style="width:auto;cursor:pointer"
            onchange="setRow('${tab}','${x.id}','${fc.k}',this.checked)">`
        :`<input ${fc.tipo==='num'?'type="number" step="0.01"':''} value="${esc(x[fc.k]??'')}"
            style="border-color:transparent;padding:3px 5px;${fc.r?'text-align:right;width:104px':''}"
            onchange="setRow('${tab}','${x.id}','${fc.k}',${fc.tipo==='num'?'+this.value':'this.value'})">`
      }</td>`).join('')}
      <td class="r"><button class="btn dgr" onclick="delRow('${tab}','${x.id}')">excluir</button></td></tr>`).join('')
      ||`<tr><td colspan="${campos.length+1}" class="note" style="padding:16px;text-align:center">${
        D[tab].length?'Nada bate com o filtro.':'Vazio.'}</td></tr>`}
    </tbody><tfoot><tr><td colspan="${campos.length-1}">Total</td>
      <td class="r">${BRL(total)}</td><td></td></tr></tfoot></table></div>
    <div class="pbody"><button class="btn alt sm" onclick="addCad('${tab}')">+ Adicionar</button></div></div>`;
  };

  return head('Cadastros','Cartões, renda, contas fixas e benefícios. Mudar qualquer coisa aqui recalcula o resto.')
  +`<div class="rowbar"><span class="note">Nesta página:</span>
    ${['Cartões','Renda','Contas fixas','Benefícios'].map(x=>
      `<span class="tag t-i">${x}</span>`).join('')}
  </div>`
  +`<div class="kpis">${kpi('Renda',BRL(totRenda()))}${kpi('Fixas',BRL(totFixas()))}
    ${kpi('Benefícios',BRL(totVA()))}${kpi('Sobra estrutural',BRL(totRenda()-totFixas()),'antes de cartões','pos')}</div>
  <div class="panel"><h2>Cartões <small>${(()=>{const n=aplicaFiltro('cad_cartoes',D.cartoes.map(x=>({...x,_status:x.ativo?'ativo':'inativo'})),'nome','_status','titular').length;return n+' de '+D.cartoes.length;})()} · o dia de vencimento define em qual bloco a fatura cai no painel</small></h2>
  ${D.cartoes.length>3?`<div class="pbody" style="padding-bottom:0">
    ${barraFiltro('cad_cartoes', {placeholder:'Buscar cartão…',
      tipos:[['ativo','Ativos'],['inativo','Inativos']],
      categorias:[...new Set(D.cartoes.map(x=>x.titular).filter(Boolean))].sort()})}
  </div>`:''}
  <div class="tw"><table><thead><tr><th class="c">Ativo</th><th>Cartão</th><th>Titular</th>
    <th class="c">Vence dia</th><th class="r">Limite</th>
    <th class="r">Fatura de ${mLabel(MREF)}</th><th></th></tr></thead><tbody>
  ${aplicaFiltro('cad_cartoes', D.cartoes.map(x=>({...x,_status:x.ativo?'ativo':'inativo'})), 'nome', '_status', 'titular').map(c=>{
    const real=faturaLancada(c.nome,MREF), v=faturaCartao(c.nome,MREF);
    return `<tr class="${c.ativo?'':'dim'}">
    <td class="c"><input type="checkbox" ${c.ativo?'checked':''} style="width:auto;cursor:pointer"
      onchange="setRow('cartoes','${c.id}','ativo',this.checked)"></td>
    <td><input value="${esc(c.nome)}" style="border-color:transparent;padding:3px 5px"
      onchange="setRow('cartoes','${c.id}','nome',this.value)"></td>
    <td><input value="${esc(c.titular||'')}" style="border-color:transparent;padding:3px 5px"
      onchange="setRow('cartoes','${c.id}','titular',this.value)"></td>
    <td class="c"><input type="number" min="1" max="31" value="${c.dia_venc||''}"
      style="width:60px;padding:3px 5px;text-align:center"
      onchange="setRow('cartoes','${c.id}','dia_venc',this.value?+this.value:null)"></td>
    <td class="r"><input type="number" step="100" value="${c.limite||''}" placeholder="—"
      style="width:104px;padding:3px 5px;text-align:right"
      onchange="setRow('cartoes','${c.id}','limite',this.value?+this.value:null)"></td>
    <td class="r">${v?BRL(v):'—'} ${v?`<span class="tag ${real?'t-ok':'t-g'}">${real?'lançada':'estimada'}</span>`:''}</td>
    <td class="r"><button class="btn dgr" onclick="delRow('cartoes','${c.id}')">excluir</button></td></tr>`;}).join('')
    ||`<tr><td colspan="6" class="note" style="padding:16px;text-align:center">${
      D.cartoes.length?'Nenhum cartão bate com o filtro.':'Nenhum cartão cadastrado.'}</td></tr>`}
  </tbody></table></div>
  <div class="pbody"><div class="form">
    <div class="fld"><label>Novo cartão</label><input id="ct_n" placeholder="Ex.: Nubank"></div>
    <div class="fld"><label>Titular</label><input id="ct_t" placeholder="Maria ou Jéssica"></div>
    <div class="fld"><label>Vence dia</label><input type="number" min="1" max="31" id="ct_d"></div>
    <div class="fld"><label>Limite</label><input type="number" step="100" id="ct_l" placeholder="opcional"></div>
    <div class="fld"><label>&nbsp;</label><button class="btn" onclick="addCartao()">Adicionar</button></div>
  </div>
  <p class="note" style="margin-top:10px">Cartão com vencimento no <b>dia 1</b> é tratado como pago com a sobra
  do último dia do mês anterior — por isso ele aparece como reserva naquele bloco, não num bloco próprio.</p>
  </div></div>

  ${tabela('Renda','rendas',[{l:'Descrição',k:'descricao'},{l:'Quem',k:'quem'},
    {l:'Dia',k:'dia',tipo:'num'},{l:'Valor',k:'valor',tipo:'num',r:1}],totRenda())}
  ${tabela('Contas fixas','fixas',[{l:'Ativa',k:'ativo',tipo:'check'},{l:'Descrição',k:'descricao'},
    {l:'Categoria',k:'categoria'},{l:'Dia',k:'dia',tipo:'num'},{l:'Valor',k:'valor',tipo:'num',r:1}],totFixas())}
  ${tabela('Benefícios','beneficios',[{l:'Descrição',k:'descricao'},{l:'Quem',k:'quem'},
    {l:'Dia',k:'dia',tipo:'num'},{l:'Valor',k:'valor',tipo:'num',r:1}],totVA())}
  <div class="panel"><h2>Ciclos de fatura <small>quando fecha e quando vence, mês a mês</small></h2>
  ${FALTANDO.includes('ciclos')
    ? '<div class="pbody"><div class="warn">Rode <b>migracao-ciclos.sql</b> no Supabase para usar esta parte.</div></div>'
    : `<div class="tw"><table><thead><tr><th>Cartão</th><th>Competência</th>
        <th class="c">Fecha</th><th class="c">Vence</th><th>Cobranças fora do padrão</th><th></th></tr></thead><tbody>
    ${D.ciclos.slice().sort((a,b)=>(a.cartao+a.competencia).localeCompare(b.cartao+b.competencia))
      .map(c=>{
        const rep=D.assinaturas.filter(a=>a.projetar&&(a.cartao||'')===c.cartao)
          .map(a=>({a,vz:vezesAssinatura(a,c.competencia)})).filter(x=>x.vz!==1);
        return `<tr>
        <td>${esc(c.cartao)}${c.inferido?' <span class="tag t-w">data inferida</span>':''}</td>
        <td class="mono">${mLabel(c.competencia)}</td>
        <td class="c"><input type="date" value="${c.fecha}" style="padding:3px 5px;width:130px"
          onchange="setRow('ciclos','${c.id}','fecha',this.value)"></td>
        <td class="c"><input type="date" value="${c.vence}" style="padding:3px 5px;width:130px"
          onchange="setRow('ciclos','${c.id}','vence',this.value)"></td>
        <td>${rep.length
          ? rep.map(x=>`<span class="tag ${x.vz>1?'t-no':'t-w'}">${x.vz}x ${esc(x.a.descricao)}</span>`).join(' ')
          : '<span class="note">uma cobrança de cada</span>'}</td>
        <td class="r"><button class="btn dgr" onclick="delRow('ciclos','${c.id}')">excluir</button></td></tr>`;}).join('')
      ||'<tr><td colspan="6" class="note" style="padding:16px;text-align:center">Nenhum ciclo cadastrado.</td></tr>'}
    </tbody></table></div>
    <div class="pbody"><div class="form">
      <div class="fld"><label>Cartão</label><select id="ci_c">
        ${D.cartoes.filter(x=>x.ativo).map(x=>`<option>${esc(x.nome)}</option>`).join('')}</select></div>
      <div class="fld"><label>Competência</label><select id="ci_m">
        ${horizon(14,addM(ym(hoje()),-2)).map(k=>`<option value="${k}">${mLabel(k)}</option>`).join('')}</select></div>
      <div class="fld"><label>Fecha em</label><input type="date" id="ci_f"></div>
      <div class="fld"><label>Vence em</label><input type="date" id="ci_v"></div>
      <div class="fld"><label>&nbsp;</label><button class="btn" onclick="addCiclo()">Adicionar</button></div>
    </div>
    <p class="note" style="margin-top:10px">Sem a data de fechamento, o app assume uma cobrança por mês.
    Com ela, conta quantas vezes o dia de cobrança de cada assinatura cai no intervalo — foi assim que
    a academia apareceu duas vezes na fatura de setembro do BB Elo.</p>
    </div>`}
  </div>

  <div class="info">Cenário da casa e simulações ficam na aba <b>Projeções Casa</b>.</div>`;
}
window.setCfg=async(k,v)=>{if(await atualizar('config',null,{[k]:v})){render();toast('Atualizado');}};
/* Meses irregulares: aceita "10/2026, 12/2026". Em branco, volta ao mês a mês. */
window.setCompetencias=async(id,txt)=>{
  const t=String(txt||'').trim();
  if(!t){
    if(await atualizar('parcelamentos',id,{competencias:null})){ render(); toast('Voltou a contar mês a mês'); }
    return;
  }
  const meses=t.split(/[,;]/).map(x=>x.trim()).filter(Boolean).map(x=>{
    let m=x.match(/^(\d{2})\/(\d{4})$/); if(m) return m[2]+'-'+m[1];
    m=x.match(/^(\d{4})-(\d{2})$/);      if(m) return x;
    return null;
  });
  if(meses.some(m=>!m)) return toast('Use MM/AAAA, separando por vírgula', 4200);
  const p=D.parcelamentos.find(x=>x.id===id);
  if(p && meses.length!==+p.restantes)
    return toast('Você listou '+meses.length+' meses mas faltam '+p.restantes+' parcelas', 4600);
  if(await atualizar('parcelamentos',id,{competencias:meses})){
    render(); toast(meses.length+(meses.length===1?' mês definido':' meses definidos'));
  }
};
window.addCiclo=async()=>{
  const c=$('ci_c').value, m=$('ci_m').value, f=$('ci_f').value, v=$('ci_v').value;
  if(!c||!m||!f||!v) return toast('Preencha cartão, competência e as duas datas');
  if(await inserir('ciclos',{cartao:c,competencia:m,fecha:f,vence:v,inferido:false}))
    {render();toast('Ciclo de '+c+' em '+mLabel(m)+' cadastrado');}
};
window.addCartao=async()=>{
  const n=$('ct_n').value.trim();
  if(!n) return toast('Dê um nome ao cartão');
  const d=parseInt($('ct_d').value);
  const lim=parseFloat($('ct_l')?.value);
  if(await inserir('cartoes',{nome:n,titular:$('ct_t').value.trim()||null,
      dia_venc:isNaN(d)?null:d, limite:isNaN(lim)?null:lim,
      ativo:true})){render();toast(n+' adicionado');}
};
window.addCad=async(tab)=>{
  const novo={rendas:{descricao:'Nova renda',valor:0,dia:5,quem:'Casal',ativo:true},
    fixas:{descricao:'Nova conta',valor:0,dia:5,categoria:'Outros',ativo:true},
    beneficios:{descricao:'Novo benefício',valor:0,dia:1,quem:'Casal',ativo:true}}[tab];
  if(await inserir(tab,novo)){render();toast('Adicionado — edite os campos');}
};

function vMetas(){
  const c=cfg(), custo=totFixas()+totAssin(), meta=custo*6;
  const falta=Math.max(0,meta-+c.reserva_atual);
  const prog=meta?Math.min(1,+c.reserva_atual/meta):0;
  const meses=+c.aporte_mensal>0?Math.ceil(falta/+c.aporte_mensal):null;
  const guardadoTotal=(+c.reserva_atual)+D.metas.reduce((s,m)=>s+ +m.guardado,0);
  const S=saldoConta();
  /* histórico: tudo que você já guardou, vindo dos lançamentos */
  const depositos=D.lancamentos.filter(l=>l.categoria==='Reserva' && l.tipo==='Saída')
    .sort((a,b)=>String(b.data).localeCompare(String(a.data)));

  return head('Metas e reserva','Guardar dinheiro não é gasto: sai da conta e vira reserva. Aqui os dois lados aparecem.')
  +`<div class="kpis">
    ${kpi('Guardado no total',BRL(guardadoTotal),'reserva + metas','pos')}
    ${kpi('Na conta corrente',S.atual!=null?BRL(S.atual):'—','disponível para o mês')}
    ${kpi('Patrimônio',S.atual!=null?BRL(S.atual+guardadoTotal):BRL(guardadoTotal),'conta + guardado','pos')}
    ${kpi('Já depositado',BRL(depositos.reduce((s,l)=>s+ +l.valor,0)),depositos.length+' depósito'+(depositos.length===1?'':'s'))}
  </div>

  <div class="panel"><h2>Reserva de emergência</h2><div class="pbody">
    <div class="bar" style="grid-template-columns:110px 1fr 90px;margin-bottom:14px"><span>Progresso</span>
      <span class="track" style="height:22px"><span class="fill" style="width:${prog*100}%;background:var(--pos)"></span></span>
      <span class="r" style="font-weight:600">${PCT(prog)}</span></div>
    <div class="kpis" style="margin:0 0 14px">
      ${kpi('Tem guardado',BRL(c.reserva_atual))}
      ${kpi('Meta (6 meses de custo)',BRL(meta),'fixas + assinaturas')}
      ${kpi('Falta',BRL(falta),'','amb')}
      ${kpi('Meses até lá',meses!==null?meses:'—',meses!==null?'no ritmo atual':'defina um aporte')}
    </div>
    <div class="kgroup sub">Lançar um depósito na reserva</div>
    <div class="form">
      <div class="fld"><label>Quanto guardou</label><input type="number" step="50" id="dp_r" placeholder="0,00"></div>
      <div class="fld"><label>Quando</label><input type="date" id="dp_rd" value="${hoje()}"></div>
      <div class="fld"><label>&nbsp;</label><button class="btn" onclick="guardar('reserva',null)">Guardar</button></div>
    </div>
    <p class="note" style="margin-top:8px">Soma ao que já está guardado e lança a saída da conta,
    com categoria <b>Reserva</b>. Assim o saldo em conta baixa e o dinheiro não desaparece.</p>
    <div class="form" style="margin-top:14px">
      <div class="fld"><label>Corrigir o total guardado</label><input type="number" step="100" value="${c.reserva_atual}"
        onchange="setCfg('reserva_atual',+this.value)"></div>
      <div class="fld"><label>Aporte planejado por mês</label><input type="number" step="50" value="${c.aporte_mensal}"
        onchange="setCfg('aporte_mensal',+this.value)"></div>
    </div>
  </div></div>

  <div class="panel"><h2>Outras metas</h2>
  ${D.metas.length?`<div class="tw"><table><thead><tr><th>Meta</th><th class="r">Alvo</th>
      <th class="r">Guardado</th><th class="r">Falta</th><th style="width:290px">Lançar depósito</th><th></th>
    </tr></thead><tbody>
    ${D.metas.map(m=>{
      const p=m.alvo>0?Math.min(1,m.guardado/m.alvo):0;
      return `<tr>
      <td><b>${esc(m.nome)}</b>
        <span class="track" style="display:block;height:5px;margin-top:4px;max-width:150px">
          <span class="fill" style="width:${p*100}%;background:var(--pos)"></span></span></td>
      <td class="r">${BRL(m.alvo)}</td>
      <td class="r"><input type="number" value="${m.guardado}" style="width:100px;padding:3px 5px;text-align:right;border-color:transparent"
        onchange="setRow('metas','${m.id}','guardado',+this.value)"></td>
      <td class="r" style="color:${m.guardado>=m.alvo?'var(--pos)':'var(--amber)'}">${
        m.guardado>=m.alvo?'completa':BRL(m.alvo-m.guardado)}</td>
      <td><div style="display:flex;gap:5px;align-items:center">
        <input type="number" step="50" id="dp_${m.id}" placeholder="0,00" style="width:96px;padding:4px 6px">
        <input type="date" id="dpd_${m.id}" value="${hoje()}" style="width:132px;padding:4px 6px">
        <button class="btn sm" onclick="guardar('meta','${m.id}')">Guardar</button>
      </div></td>
      <td class="r"><button class="btn dgr" onclick="delRow('metas','${m.id}')">excluir</button></td></tr>`;}).join('')}
    </tbody></table></div>`:'<div class="pbody"><p class="note">Nenhuma meta ainda.</p></div>'}
    <div class="pbody"><div class="form">
      <div class="fld" style="grid-column:span 2"><label>Nova meta</label><input id="m_n" placeholder="Ex.: Entrada da casa"></div>
      <div class="fld"><label>Valor alvo</label><input type="number" id="m_a"></div>
      <div class="fld"><label>Já guardado</label><input type="number" id="m_g"></div>
      <div class="fld"><label>&nbsp;</label><button class="btn" onclick="addMeta()">Adicionar</button></div>
    </div></div>
  </div>

  ${depositos.length?`<div class="panel"><h2>Depósitos lançados <small>saíram da conta e viraram reserva</small></h2>
  <div class="tw"><table><thead><tr><th>Data</th><th>Para onde</th><th class="r">Valor</th><th></th></tr></thead><tbody>
  ${depositos.slice(0,15).map(l=>`<tr>
    <td class="mono">${String(l.data).split('-').reverse().join('/')}</td>
    <td>${esc(l.descricao)}</td>
    <td class="r" style="font-weight:600">${BRL(l.valor)}</td>
    <td class="r"><button class="btn dgr" onclick="delRow('lancamentos','${l.id}')">excluir</button></td>
  </tr>`).join('')}
  </tbody></table></div>
  <div class="pbody"><p class="note">Excluir aqui apaga só o lançamento, não desconta do total guardado —
  para isso, corrija o valor na linha da meta.</p></div></div>`:''}`;
}
window.addMeta=async()=>{
  const n=$('m_n').value.trim(),a=parseFloat($('m_a').value);
  if(!n||!a) return toast('Preencha nome e valor alvo');
  if(await inserir('metas',{nome:n,alvo:a,guardado:parseFloat($('m_g').value)||0}))
    {render();toast('Meta adicionada');}
};
/* Guardar dinheiro: soma no destino e lança a saída da conta. */
/* Guarda dinheiro numa meta ou na reserva. Lê os campos da aba Metas por padrão;
   se vier um "override" (usado pelo Lançamentos condicional), usa esses valores
   direto, sem duplicar a lógica de somar no guardado + criar o lançamento. */
window.guardar=async(tipo,id,override)=>{
  const campo = tipo==='reserva' ? 'dp_r' : 'dp_'+id;
  const campoData = tipo==='reserva' ? 'dp_rd' : 'dpd_'+id;
  const v = override?.valor ?? parseFloat($(campo)?.value);
  const d = override?.data || $(campoData)?.value || hoje();
  if(!v || v<=0) return toast('Informe quanto você guardou');

  const nome = tipo==='reserva' ? 'Reserva de emergência'
                                : (D.metas.find(m=>m.id===id)?.nome || 'Meta');
  const ok = tipo==='reserva'
    ? await atualizar('config',null,{reserva_atual:(+cfg().reserva_atual)+v})
    : await atualizar('metas',id,{guardado:(+D.metas.find(m=>m.id===id).guardado)+v});
  if(!ok) return;

  await inserir('lancamentos',{
    data:d, descricao:(override?.descricao)||('Guardado — '+nome), categoria:'Reserva', tipo:'Saída',
    quem:'Casal', valor:v, status:'Confirmado',
    protegido:false, beneficio:false,
    observacao:override?'Lançado pela tela de Lançamentos':'Depósito lançado na aba Metas',
    criado_por:USER?.id||null});
  render(); toast(BRL(v)+' guardado em '+nome);
};

/* =====================================================================
   PROJEÇÕES CASA — aba dedicada
   ===================================================================== */
let CASA_MES = null;   // mês em que a casa passaria a pesar
function vCasa(){
  const ini = CASA_MES || addM(ym(hoje()),1);
  const itens = D.casa_itens.slice().sort((a,b)=>(a.ordem||0)-(b.ordem||0));
  const total = totCasa();
  const semCasa = fluxo(12,null,ini);
  const comCasa = fluxoCasa(12,null,ini);
  const negativos = comCasa.filter(x=>x.sal<0);
  const pior = comCasa.reduce((a,b)=>b.sal<a.sal?b:a, comCasa[0]);
  const maxPct = Math.max(...comCasa.map(x=>x.pct));
  const vd = negativos.length?'bad':(maxPct>0.85?'warn':'ok');
  const txt = negativos.length
    ? `Com estes valores, ${negativos.length} ${negativos.length===1?'mês fica negativo':'meses ficam negativos'} (${negativos.slice(0,4).map(x=>mLabel(x.k)).join(', ')}${negativos.length>4?'…':''}). O orçamento não comporta.`
    : maxPct>0.85
      ? `Cabe, mas aperta: no pior mês (${mLabel(pior.k)}) sobram ${BRL(pior.sal)} e o comprometimento chega a ${PCT(maxPct)}.`
      : `Cabe. No pior mês (${mLabel(pior.k)}) ainda sobram ${BRL(pior.sal)}, com ${PCT(maxPct)} da renda comprometida.`;

  if(FALTANDO.includes('casa_itens'))
    return head('Projeções Casa','Esta aba precisa de uma tabela que ainda não existe no seu banco.')
      +'<div class="warn">Rode <b>'+MIGRACAO_DE.casa_itens+'</b> no SQL Editor e recarregue.</div>';
  return head('Projeções Casa','Suas contas de hoje e como ficariam assumindo a casa. Nada aqui afeta o painel nem a projeção geral.')
  +`<div class="kpis">
    ${kpi('Custo da casa por mês',BRL(total),itens.filter(i=>i.ativo).length+' itens')}
    ${kpi('Sobra hoje',BRL(semCasa[0].sal),'sem a casa','pos')}
    ${kpi('Sobra com a casa',BRL(comCasa[0].sal),'em '+mLabel(ini),comCasa[0].sal<0?'neg':'pos')}
    ${kpi('Comprometimento',PCT(comCasa[0].pct),'era '+PCT(semCasa[0].pct),comCasa[0].pct>0.85?'neg':'amb')}
  </div>

  <div class="verdict ${vd}" style="border:1px solid var(--rule);border-radius:3px;margin-bottom:18px">${txt}</div>

  <div class="grid2">
    <div class="panel"><h2>Itens da casa <small>edite à vontade</small></h2>
      <div class="tw"><table><thead><tr><th class="c">Ativo</th><th>Item</th><th class="r">Valor</th><th></th></tr></thead><tbody>
      ${itens.map(i=>`<tr class="${i.ativo?'':'dim'}">
        <td class="c"><input type="checkbox" ${i.ativo?'checked':''} style="width:auto;cursor:pointer"
          onchange="setRow('casa_itens','${i.id}','ativo',this.checked)"></td>
        <td><input value="${esc(i.descricao)}" style="border-color:transparent;padding:3px 5px"
          onchange="setRow('casa_itens','${i.id}','descricao',this.value)"></td>
        <td class="r"><input type="number" step="10" value="${i.valor}"
          style="width:110px;padding:3px 5px;text-align:right;border-color:transparent"
          onchange="setRow('casa_itens','${i.id}','valor',+this.value)"></td>
        <td class="r"><button class="btn dgr" onclick="delRow('casa_itens','${i.id}')">excluir</button></td></tr>`).join('')
        ||'<tr><td colspan="4" class="note" style="padding:16px;text-align:center">Nenhum item ainda.</td></tr>'}
      </tbody><tfoot><tr><td colspan="2">Total ativo</td><td class="r">${BRL(total)}</td><td></td></tr></tfoot></table></div>
      <div class="pbody"><div class="form">
        <div class="fld" style="grid-column:span 2"><label>Novo item</label>
          <input id="ci_d" placeholder="Ex.: Água, Luz, IPTU, Condomínio"></div>
        <div class="fld"><label>Valor</label><input type="number" step="10" id="ci_v" placeholder="0,00"></div>
        <div class="fld"><label>&nbsp;</label><button class="btn" onclick="addCasaItem()">Adicionar</button></div>
      </div></div>
    </div>

    <div class="panel"><h2>Comparação lado a lado <small>em ${mLabel(ini)}</small></h2><div class="pbody">
      <div class="tw"><table><thead><tr><th></th><th class="r">Hoje</th><th class="r">Com a casa</th><th class="r">Diferença</th></tr></thead><tbody>
      ${[['Renda',semCasa[0].renda,comCasa[0].renda],
         ['Contas fixas',semCasa[0].fix,comCasa[0].fix],
         ['Cartões',semCasa[0].cart,comCasa[0].cart],
         ['Casa',0,total],
         ['Total de saídas',semCasa[0].out,comCasa[0].out],
         ['Sobra',semCasa[0].sal,comCasa[0].sal]].map(([l,a,b])=>{
        const dif=b-a, forte=l==='Sobra'||l==='Total de saídas';
        return `<tr><td${forte?' style="font-weight:600"':''}>${l}</td>
          <td class="r">${BRL(a)}</td>
          <td class="r"${forte?' style="font-weight:600"':''}>${BRL(b)}</td>
          <td class="r" style="color:${dif===0?'var(--muted)':(l==='Sobra'?(dif<0?'var(--neg)':'var(--pos)'):'var(--neg)')}">${dif?(dif>0?'+':'')+BRL(dif):'—'}</td></tr>`;}).join('')}
      </tbody></table></div>
      <div class="fld" style="margin-top:14px;max-width:220px"><label>Simular a partir de</label>
        <select onchange="setCasaMes(this.value)">
          ${horizon(24).map(k=>`<option value="${k}" ${k===ini?'selected':''}>${mLabel(k)}</option>`).join('')}
        </select></div>
      <p class="note" style="margin-top:8px">As parcelas atuais vão caindo com o tempo, então o mês de início muda bastante o resultado.</p>
    </div></div>
  </div>

  <div class="panel"><h2>Mês a mês com a casa <small>a partir de ${mLabel(ini)}</small></h2>
  <div class="tw"><table><thead><tr>
    <th>Mês</th><th class="r">Renda</th><th class="r">Fixas</th><th class="r">Cartões</th>
    <th class="r">Casa</th><th class="r">Saídas</th>
    <th class="r">Sobra sem casa</th><th class="r">Sobra com casa</th><th class="r">%</th>
  </tr></thead><tbody>
  ${comCasa.map((x,i)=>`<tr>
    <td><b>${mLabel(x.k)}</b></td>
    <td class="r">${BRL(x.renda)}</td><td class="r">${BRL(x.fix)}</td>
    <td class="r">${BRL(x.cart)}</td>
    <td class="r" style="color:var(--amber)">${BRL(x.casa)}</td>
    <td class="r"><b>${BRL(x.out)}</b></td>
    <td class="r" style="color:var(--muted)">${BRL(semCasa[i].sal)}</td>
    <td class="r" style="font-weight:600;color:${x.sal<0?'var(--neg)':'var(--pos)'}">${BRL(x.sal)}</td>
    <td class="r"><span class="pill ${x.pct>.85?'t-no':x.pct>.7?'t-w':'t-ok'}">${PCT(x.pct)}</span></td>
  </tr>`).join('')}
  </tbody></table></div></div>`;
}
window.conferirSaldo=async()=>{
  const v=$('sc_v').value, d=$('sc_d').value;
  if(v===''||v==null) return toast('Informe o saldo que aparece no banco');
  if(!d) return toast('Informe a data do extrato');
  if(await atualizar('config',null,{saldo_conferido:+v, saldo_conferido_em:d,
                                      saldo_conferido_em_ts:new Date().toISOString()})){
    render(); toast('Saldo fixado em '+BRL(+v)+' a partir de '+d.split('-').reverse().join('/'));
  }
};
window.setCasaMes=v=>{ CASA_MES=v; render(); };

window.addCasaItem=async()=>{
  const d=$('ci_d').value.trim(), v=parseFloat($('ci_v').value);
  if(!d||!v) return toast('Preencha descrição e valor');
  const ordem=(D.casa_itens.reduce((m,i)=>Math.max(m,i.ordem||0),0))+1;
  if(await inserir('casa_itens',{descricao:d,valor:v,ativo:true,ordem}))
    {render();toast(d+' adicionado ao cenário');}
};

/* =====================================================================
   AMORTIZAÇÃO — plano de pagamento dos financiamentos
   ===================================================================== */
let FIN_SEL=null;
/* =====================================================================
   PLANO DE ANTECIPAÇÃO COM FLUXO DE CAIXA REAL
   Simula dia a dia, usando os mesmos dados que alimentam o Painel — não
   um número por mês. "Vida" é uma suposição de gasto do dia a dia que o
   app não rastreia (por pedido da usuária); os outros números vêm todos
   do banco: blocosDoMes() já inclui rendas, fixas, faturas e qualquer
   13º/férias que tenha sido lançado como um avulso de data futura.
   ===================================================================== */
let PLANO_VIDA=1800, PLANO_COLCHAO=300, PLANO_HORIZ=18;
let PLANO_VIDA_AUTO=true;  // true até a usuária mexer no slider — daí usa a média real, se existir
let PLANO_EVENTOS={};   /* { finId: [{id,tipo,data,valor,parcelas,controla}] } — a lista que a usuária monta */
let PLANO_ID=0;
let BUSCA_Q='', BUSCA_ABERTA=false;
const ym2 = d => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');

/* Cada linha é um evento que a usuária controla — quando, quanto, pra onde.
   Roda em ordem de data: quem vem primeiro consome as parcelas mais caras (do
   fim do contrato) primeiro. Depois, soma isso ao fluxo real do Painel dia a
   dia, pra mostrar exatamente onde o saldo passa e onde ele fura o colchão —
   sem travar nada, só avisando. */
function ordemParcelas(fin){
  const L=tabelaAmortizacao(fin);
  return L.filter(l=>!l.paga).map(l=>l.k);   // crescente: 11,12,...,36 — o fim é o mais caro de antecipar
}
function custoParcela(fin, k, data){
  const L=tabelaAmortizacao(fin), i=taxaEfetiva(fin), diaria=Math.pow(1+i,1/30)-1;
  const item=L.find(l=>l.k===k);
  const dias=Math.max(0, Math.round((item.venc-data)/86400000));
  return (+fin.valor_parcela)/Math.pow(1+diaria,dias);
}

/* Resolve os eventos em ordem de data: pra cada 'antecipar', decide quais
   parcelas ele compra (dado valor OU quantidade — o que a usuária travou) e
   registra o valor/quantidade reais. 'guardar' só passa direto. */
function resolverEventos(fin, eventos){
  const pend=[...ordemParcelas(fin)];
  const L=tabelaAmortizacao(fin), i=taxaEfetiva(fin), diaria=Math.pow(1+i,1/30)-1;
  const vencMap={}; L.forEach(l=>vencMap[l.k]=l.venc);
  function vp(k,data){
    const dias=Math.max(0,Math.round((vencMap[k]-data)/86400000));
    return (+fin.valor_parcela)/Math.pow(1+diaria,dias);
  }
  const ordenados=[...eventos].sort((a,b)=>a.data-b.data || String(a.id).localeCompare(String(b.id)));
  const resolvidos=[];
  for(const ev of ordenados){
    if(ev.tipo==='guardar'){
      resolvidos.push({...ev, valorReal:+ev.valor||0, compradas:[]});
      continue;
    }
    const compradas=[]; let custo=0;
    if(ev.controla==='parcelas'){
      const alvo=Math.max(0,+ev.parcelas||0);
      for(let c=0;c<alvo && pend.length;c++){
        const k=pend.pop(); const v=vp(k,ev.data);
        compradas.push({parcela:k,valor:v}); custo+=v;
      }
    } else {
      const alvo=Math.max(0,+ev.valor||0);
      while(pend.length){
        const k=pend[pend.length-1]; const v=vp(k,ev.data);
        if(custo+v>alvo) break;
        pend.pop(); compradas.push({parcela:k,valor:v}); custo+=v;
      }
    }
    resolvidos.push({...ev, valorReal:custo, parcelasReais:compradas.length, compradas});
  }
  return {resolvidos, restam:pend.length,
    quitadoEm: pend.length===0 ? resolvidos.filter(e=>e.compradas.length).pop()?.data : null};
}

/* Constrói a curva de saldo dia a dia — o fluxo real do Painel, menos "vida",
   menos os eventos resolvidos em suas datas. Não decide nada, só mostra a
   consequência do que está na lista. */
function curvaComEventos(fin, eventos, vida, horizM){
  const {resolvidos, restam, quitadoEm} = resolverEventos(fin, eventos);
  const kIni=ym(hoje());
  const meses=horizon(horizM,kIni);
  const porData=new Map();
  resolvidos.forEach(ev=>{
    const chave=diaChave(ev.data);
    porData.set(chave, (porData.get(chave)||0) - (ev.valorReal||0));
  });
  const dias=[]; let saldo=saldoConta().atual ?? (+cfg().saldo_conferido||0);
  let pior={data:null,saldo};
  meses.forEach(k=>{
    const blocos=blocosDoMes(k);
    const nDias=ultimoDiaDoMes(k);
    const porDia={};
    blocos.forEach(b=>{ const d=Math.min(b.dia,nDias); porDia[d]=(porDia[d]||0)+b.saldo; });
    const [ay,am]=k.split('-').map(Number);
    for(let d=1; d<=nDias; d++){
      const data=new Date(ay,am-1,d);
      if(k===kIni && data<new Date(new Date().setHours(0,0,0,0))) continue;
      let delta=(porDia[d]||0)-vida/nDias;
      delta += porData.get(diaChave(data))||0;
      saldo+=delta;
      if(pior.data===null || saldo<pior.saldo) pior={data,saldo};
      dias.push({data, saldo, k});
    }
  });
  return {curva:dias, pior, resolvidos, restam, quitadoEm};
}

/* Ponto de partida editável: o antigo motor guloso, olhando 30 dias à frente
   pra nunca sugerir algo que fure o colchão. A usuária edita ou apaga depois —
   isso não é mais a palavra final, é só um rascunho. */
function sugestaoAutomatica(fin, vida, colchao, horizM){
  const L=tabelaAmortizacao(fin), i=taxaEfetiva(fin), diaria=Math.pow(1+i,1/30)-1;
  const PMT=+fin.valor_parcela;
  const vencMap={}; L.forEach(l=>vencMap[l.k]=l.venc);
  let pend=L.filter(l=>!l.paga).map(l=>l.k);
  function vp(k,pagamento){
    const dias=Math.max(0,Math.round((vencMap[k]-pagamento)/86400000));
    return PMT/Math.pow(1+diaria,dias);
  }
  const kIni=ym(hoje());
  const meses=horizon(horizM,kIni);
  const dias=[];
  meses.forEach(k=>{
    const blocos=blocosDoMes(k);
    const nDias=ultimoDiaDoMes(k);
    const porDia={};
    blocos.forEach(b=>{ const d=Math.min(b.dia,nDias); porDia[d]=(porDia[d]||0)+b.saldo; });
    const [ay,am]=k.split('-').map(Number);
    for(let d=1; d<=nDias; d++){
      const data=new Date(ay,am-1,d);
      if(k===kIni && data<new Date(new Date().setHours(0,0,0,0))) continue;
      dias.push({data, delta:(porDia[d]||0)-vida/nDias, k});
    }
  });
  const n=dias.length;
  const acum=[0]; dias.forEach(dd=>acum.push(acum[acum.length-1]+dd.delta));
  const LOOKAHEAD=30;
  function folgaFutura(idx){
    const fim=Math.min(n, idx+1+LOOKAHEAD); let m=0;
    for(let j=idx+1;j<=fim;j++){ const rel=acum[j]-acum[idx+1]; if(rel<m) m=rel; }
    return m;
  }
  let saldo = saldoConta().atual ?? (+cfg().saldo_conferido||0);
  const eventos=[]; let cMesKey=null;
  for(let idx=0; idx<n && pend.length; idx++){
    const dd=dias[idx];
    saldo+=dd.delta;
    const f=folgaFutura(idx);
    let feitos=0;
    while(pend.length){
      const k=pend[pend.length-1], v=vp(k,dd.data);
      if(saldo-colchao+f>=v){ saldo-=v; pend.pop(); feitos++; } else break;
    }
    if(feitos) eventos.push({id:'ev'+(++PLANO_ID), tipo:'antecipar', data:dd.data.toISOString().slice(0,10),
      parcelas:feitos, valor:0, controla:'parcelas'});
    if(dd.k!==cMesKey && saldo-colchao+f>=500){
      saldo-=500; cMesKey=dd.k;
      eventos.push({id:'ev'+(++PLANO_ID), tipo:'guardar', data:dd.data.toISOString().slice(0,10),
        valor:500, parcelas:0, controla:'valor'});
    }
  }
  return eventos;
}

function vAmort(){
  if(FALTANDO.includes('financiamentos'))
    return head('Amortização','Esta aba precisa de uma tabela que ainda não existe no seu banco.')
      +'<div class="warn">Rode <b>'+MIGRACAO_DE.financiamentos+'</b> no SQL Editor e recarregue.</div>';
  const fins=D.financiamentos.filter(f=>f.ativo);
  if(!fins.length)
    return head('Amortização','Nenhum financiamento cadastrado.')
      +`<div class="info">Rode <b>migracao-financiamento.sql</b> para carregar o contrato do carro,
        ou cadastre um financiamento no banco.</div>`;
  const f = fins.find(x=>x.id===FIN_SEL) || fins[0];
  const R = resumoFin(f);
  const fmtD = d => d ? String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+d.getFullYear() : '—';
  const pctPago = R.pagas/(+f.total_parcelas);

  return head('Amortização','Como a dívida se comporta ao longo do contrato e quanto custa antecipar.')
  +(fins.length>1?`<div class="rowbar"><div class="fld" style="max-width:220px"><label>Financiamento</label>
    <select onchange="setFin(this.value)">${fins.map(x=>
      `<option value="${x.id}" ${x.id===f.id?'selected':''}>${esc(x.descricao)}</option>`).join('')}</select>
    </div></div>`:'')
  +`<div class="kpis">
    ${kpi('Saldo devedor hoje',BRL(R.saldo),'valor para quitar','amb')}
    ${kpi('Se pagar tudo até o fim',BRL(R.nominal),R.restantes+' parcelas de '+BRL(f.valor_parcela))}
    ${kpi('Economia ao quitar agora',BRL(R.economiaQuitar),'juros que deixam de correr','pos')}
    ${kpi('Parcelas pagas',R.pagas+' de '+f.total_parcelas,'última em '+fmtD(R.ultima))}
  </div>

  <div class="panel"><h2>Progresso do contrato</h2><div class="pbody">
    <div class="bar" style="grid-template-columns:110px 1fr 90px;margin-bottom:14px">
      <span>Quitado</span>
      <span class="track" style="height:22px"><span class="fill" style="width:${pctPago*100}%;background:var(--pos)"></span></span>
      <span class="r" style="font-weight:600">${PCT(pctPago)}</span>
    </div>
    <div class="tw"><table class="mini"><tbody>
      <tr><td>Credor</td><td class="r">${esc(f.credor||'—')} · contrato ${esc(f.contrato||'—')}</td></tr>
      <tr><td>Bem</td><td class="r">${esc(f.bem||'—')}</td></tr>
      <tr><td>Valor do bem / entrada</td><td class="r">${BRL(f.valor_bem)} · entrada ${BRL(f.entrada)}</td></tr>
      <tr><td>Financiado</td><td class="r">${BRL(f.valor_financiado)}</td></tr>
      <tr><td>Taxa de juros</td><td class="r">${(taxaEfetiva(f)*100).toFixed(4).replace('.',',')}% a.m.
        <span class="note">contrato informa ${(+f.taxa_mensal*100).toFixed(2).replace('.',',')}%</span>${
        f.cet_mensal?'<br><span class="note">CET '+(+f.cet_mensal*100).toFixed(2).replace('.',',')+'% a.m.</span>':''}</td></tr>
      <tr><td>Total do contrato</td><td class="r"><b>${BRL(R.totalContrato)}</b>
        <span class="note">(${BRL(R.totalContrato-(+f.valor_financiado))} de juros)</span></td></tr>
      <tr><td>Juros já pagos</td><td class="r">${BRL(R.jurosPagos)}</td></tr>
      <tr><td>Juros ainda a pagar</td><td class="r" style="color:var(--amber)">${BRL(R.jurosFuturos)}</td></tr>
    </tbody></table></div>
    ${f.observacao?`<p class="note" style="margin-top:10px">${esc(f.observacao)}</p>`:''}
  </div></div>

    <div class="painel-plano">
  ${(()=>{
    const vidaReal = mediaVidaReal(3);
    const vidaEfetiva = (PLANO_VIDA_AUTO && vidaReal) ? Math.round(vidaReal.media/10)*10 : PLANO_VIDA;
    const eventos=(PLANO_EVENTOS[f.id]||[]).map(e=>({...e, data:new Date(e.data+'T12:00:00')}));
    if(!eventos.length){
      return `<div class="panel"><h2>Nenhum evento ainda</h2><div class="pbody">
        <p class="note" style="margin-bottom:12px">Monte sua própria lista: quando você antecipa,
        quanto, ou quando guarda na caixinha. O app mostra o efeito real, dia a dia — sem decidir
        por você.</p>
        <button class="btn" onclick="gerarSugestaoPlano('${f.id}')">Começar com uma sugestão</button>
        <button class="btn alt" onclick="addEvento('${f.id}','antecipar')">Adicionar do zero</button>
      </div></div>`;
    }
    const R=curvaComEventos(f, eventos, vidaEfetiva, PLANO_HORIZ);
    const temPerigo = R.curva.some(d=>d.saldo<PLANO_COLCHAO);

    const C=R.curva;
    const vs=C.map(x=>x.saldo);
    const mn=Math.min(0,PLANO_COLCHAO,...vs), mx=Math.max(...vs,PLANO_COLCHAO+100);
    const larg=760, alt=170;
    const px=idx=>20+idx*((larg-30)/Math.max(1,C.length-1));
    const py=v=>alt-((v-mn)/((mx-mn)||1))*(alt-16)+8;
    const pts=C.map((x,idx)=>px(idx)+','+py(x.saldo)).join(' ');
    const marcas=R.resolvidos.map(ev=>{
      const idx=C.findIndex(x=>diaChave(x.data)===diaChave(ev.data));
      if(idx<0) return '';
      const cor = ev.tipo==='guardar' ? 'var(--amber)' : 'var(--pos)';
      const emPerigo = C[idx].saldo < PLANO_COLCHAO;
      return `<circle cx="${px(idx)}" cy="${py(C[idx].saldo)}" r="3.5" fill="${emPerigo?'var(--neg)':cor}"/>`;
    }).join('');
    let ultimoK=null; const rotulosX=[];
    C.forEach((x,idx)=>{ if(x.k!==ultimoK){ rotulosX.push({idx,k:x.k}); ultimoK=x.k; } });

    return `<div class="hero-plano">
      <div class="rot">Carro quitado em</div>
      <div class="val">${R.quitadoEm?fmtD(R.quitadoEm):(R.restam+' parcelas ainda sem evento')}</div>
      <div class="sub">
        <div>Economia em juros<b>${BRL(R.resolvidos.filter(e=>e.tipo==='antecipar').reduce((s,e)=>s+(e.parcelasReais*(+f.valor_parcela)-e.valorReal),0))}</b></div>
        <div>Total antecipado<b>${BRL(R.resolvidos.filter(e=>e.tipo==='antecipar').reduce((s,e)=>s+e.valorReal,0))}</b></div>
        <div>Guardado na caixinha<b>${BRL(R.resolvidos.filter(e=>e.tipo==='guardar').reduce((s,e)=>s+e.valorReal,0))}</b></div>
        <div>Pior momento<b style="color:${R.pior.saldo<0?'#FFB4A8':'#fff'}">${BRL(R.pior.saldo)}</b></div>
      </div>
    </div>

    ${temPerigo?`<div class="warn" style="margin-bottom:14px">
      <b>Essa lista fura o colchão em algum momento.</b> Os pontos vermelhos no gráfico e as linhas
      marcadas embaixo mostram onde — ajuste a data, o valor, ou tire uma linha pra corrigir.</div>`:''}

    <div class="panel"><h2>Fluxo de caixa<small>consequência real da sua lista, dia a dia</small></h2>
      <div class="pbody">
        <svg width="100%" height="${alt+34}" viewBox="0 0 ${larg} ${alt+34}" preserveAspectRatio="none" role="img">
          <line x1="14" y1="${py(PLANO_COLCHAO)}" x2="${larg-10}" y2="${py(PLANO_COLCHAO)}"
            stroke="var(--amber)" stroke-dasharray="4 3" stroke-width="1"/>
          <line x1="14" y1="${py(0)}" x2="${larg-10}" y2="${py(0)}" stroke="var(--rule)" stroke-width="1"/>
          <polyline points="${pts}" fill="none" stroke="var(--steel)" stroke-width="1.6"/>
          ${marcas}
          ${rotulosX.filter((_,i)=>i%2===0).map(r=>
            `<text x="${px(r.idx)}" y="${alt+22}" font-size="9" fill="var(--muted)" text-anchor="middle">${mLabel(r.k).slice(0,3)}</text>`
          ).join('')}
        </svg>
        <div class="legenda" style="margin-top:2px">
          <span><i style="background:var(--pos)"></i>antecipa</span>
          <span><i style="background:var(--amber)"></i>guarda</span>
          <span><i style="background:var(--neg)"></i>fura o colchão</span>
          <span style="color:var(--amber)">┄ colchão (${BRL(PLANO_COLCHAO)})</span>
        </div>
      </div>
    </div>

    <div class="panel"><h2>Seus eventos<small>edite valor ou parcelas — um trava o outro</small></h2>
    <div class="tw"><table><thead><tr>
      <th style="width:96px">Tipo</th><th style="width:126px">Data</th><th class="r">Valor</th>
      <th class="r" style="width:92px">Parcelas</th><th>Quais</th><th></th>
    </tr></thead><tbody>
    ${eventos.slice().sort((a,b)=>a.data-b.data).map(ev=>{
      const res=R.resolvidos.find(r=>r.id===ev.id);
      const emPerigo = res && C.find(x=>diaChave(x.data)===diaChave(ev.data))?.saldo < PLANO_COLCHAO;
      return `<tr style="${emPerigo?'background:var(--neg-bg)':''}">
        <td><select onchange="setEvento('${f.id}','${ev.id}','tipo',this.value)">
          <option value="antecipar" ${ev.tipo==='antecipar'?'selected':''}>Antecipar</option>
          <option value="guardar" ${ev.tipo==='guardar'?'selected':''}>Guardar</option>
        </select></td>
        <td><input type="date" value="${ev.data.toISOString().slice(0,10)}"
          onchange="setEvento('${f.id}','${ev.id}','data',this.value)"></td>
        <td class="r"><input type="number" min="0" step="10" value="${(res?.valorReal ?? ev.valor ?? 0).toFixed(2)}"
          style="width:100px;text-align:right;${ev.controla==='valor'?'font-weight:700':''}"
          onchange="setEvento('${f.id}','${ev.id}','valor',this.value)"></td>
        <td class="r">${ev.tipo==='antecipar'
          ? `<input type="number" min="0" max="30" step="1" value="${res?.parcelasReais ?? ev.parcelas ?? 0}"
              style="width:56px;text-align:center;${ev.controla==='parcelas'?'font-weight:700':''}"
              onchange="setEvento('${f.id}','${ev.id}','parcelas',this.value)">`
          : '<span class="note">—</span>'}</td>
        <td>${res&&res.compradas&&res.compradas.length
          ? res.compradas.map(c=>`<span class="tag t-g">${c.parcela}</span>`).join(' ')
          : (ev.tipo==='guardar'?'<span class="note">caixinha</span>':'<span class="note">nenhuma</span>')}
          ${emPerigo?' <span class="tag t-no">fura o colchão</span>':''}</td>
        <td class="r"><button class="btn dgr" onclick="delEvento('${f.id}','${ev.id}')">excluir</button></td>
      </tr>`;
    }).join('')}
    </tbody></table></div>
    <div class="pbody">
      <button class="btn" onclick="addEvento('${f.id}','antecipar')">+ antecipar parcela</button>
      <button class="btn alt" onclick="addEvento('${f.id}','guardar')">+ guardar na caixinha</button>
      <button class="btn alt" onclick="gerarSugestaoPlano('${f.id}')">recomeçar com sugestão automática</button>
      <button class="btn alt" onclick="limparPlano('${f.id}')">limpar tudo</button>
    </div>
    </div>

    <div class="panel"><h2>Ajustes gerais</h2><div class="pbody">
      <p class="note" style="margin-bottom:14px">${vidaReal
        ? `"Vida" veio da média real dos últimos ${vidaReal.meses} ${vidaReal.meses===1?'mês':'meses'}
           com gasto do dia a dia lançado (categoria "Dia a dia", pelo atalho no Painel). Mexeu no controle
           abaixo? Ele passa a valer, mesmo que a média mude depois.`
        : `"Vida" é a única suposição do app — gasolina, mercado e lazer ainda não têm nenhum lançamento
           registrado. Use o "+ Gasto rápido" no Painel algumas vezes e este número passa a se calcular
           sozinho.`}
      O colchão só marca a linha no gráfico; ele não trava seus eventos, só avisa quando alguma data fica abaixo dele.</p>
      <div class="sliders-plano">
        <div class="sl-plano">
          <label>Vida — gasolina, mercado, lazer <span>${BRL(vidaEfetiva)}</span></label>
          <input type="range" min="1000" max="3000" step="50" value="${vidaEfetiva}"
            oninput="setPlano('vida',this.value)">
          <div class="faixa"><span>1.000</span><span>3.000</span></div>
        </div>
        <div class="sl-plano">
          <label>Colchão mínimo (linha de referência) <span>${BRL(PLANO_COLCHAO)}</span></label>
          <input type="range" min="100" max="800" step="50" value="${PLANO_COLCHAO}"
            oninput="setPlano('colchao',this.value)">
          <div class="faixa"><span>100</span><span>800</span></div>
        </div>
      </div>
    </div></div>

    <div class="panel"><h2>Mês a mês</h2>
    <div class="tw"><table><thead><tr><th>Mês</th><th class="r">Renda</th>
      <th class="r">Comprometido</th><th class="r">Eventos do mês</th><th class="r">Sobra livre</th>
    </tr></thead><tbody>
    ${horizon(PLANO_HORIZ,ym(hoje())).map(k=>{
      const bl=blocosDoMes(k);
      const renda=bl.reduce((s,b)=>s+b.tIn,0), comprometido=bl.reduce((s,b)=>s+b.tOut,0);
      const doMes=R.resolvidos.filter(e=>ym2(e.data)===k);
      const gastoMes=doMes.reduce((s,e)=>s+(e.valorReal||0),0);
      const sobra=renda-comprometido-vidaEfetiva-gastoMes;
      if(!doMes.length && renda===0 && comprometido===0) return '';
      return `<tr><td>${mLabel(k)}</td><td class="r">${BRL(renda)}</td><td class="r">${BRL(comprometido)}</td>
        <td class="r">${doMes.length?doMes.map(e=>e.tipo==='antecipar'?e.parcelasReais+'x':'caixinha').join(', '):'—'}
          ${gastoMes?` (${BRL(gastoMes)})`:''}</td>
        <td class="r" style="color:${sobra<0?'var(--neg)':'inherit'}"><b>${BRL(sobra)}</b></td></tr>`;
    }).join('')}
    </tbody></table></div></div>`;
  })()}
  </div>

  <div class="panel"><h2>Tabela de amortização <small>parcela a parcela</small></h2>
  <div class="tw"><table><thead><tr>
    <th class="c">Nº</th><th>Vencimento</th><th class="r">Saldo antes</th>
    <th class="r">Juros</th><th class="r">Amortiza</th><th class="r">Saldo depois</th><th class="c">Status</th>
  </tr></thead><tbody>
  ${R.linhas.map(l=>`<tr class="${l.paga?'dim':''}">
    <td class="c">${l.k}</td>
    <td class="mono">${fmtD(l.venc)}</td>
    <td class="r">${BRL(l.ini)}</td>
    <td class="r" style="color:var(--neg)">${BRL(l.juros)}</td>
    <td class="r" style="color:var(--pos)">${BRL(l.amort)}</td>
    <td class="r"><b>${BRL(l.fim)}</b></td>
    <td class="c"><span class="tag ${l.paga?'t-ok':(l.k===R.pagas+1?'t-w':'t-g')}">${
      l.paga?'paga':(l.k===R.pagas+1?'próxima':'a vencer')}</span></td>
  </tr>`).join('')}
  </tbody></table></div></div>`;
}
window.setFin=v=>{ FIN_SEL=v; render(); };

/* =====================================================================
   CALENDÁRIO
   ===================================================================== */
let CAL_MES=null, CAL_DIA=null;
const DIAS_SEM=['dom','seg','ter','qua','qui','sex','sáb'];
const CORES={entrada:'var(--pos)',saida:'var(--neg)',fatura:'var(--steel)',
  reserva:'var(--amber)',protegido:'#7E57C2',beneficio:'#8A6A12',
  compromisso:'var(--ink)',lembrete:'var(--amber)',financeiro:'var(--steel)',
  lancado:'var(--muted)'};
const ROTULO={entrada:'entra',saida:'sai',fatura:'fatura',reserva:'reserva',
  protegido:'Reports',beneficio:'benefício',compromisso:'compromisso',
  lembrete:'lembrete',financeiro:'financeiro',lancado:'lançado'};

function vCal(){
  if(FALTANDO.includes('agenda'))
    return head('Calendário','Esta aba precisa da tabela de agenda, que ainda não existe no seu banco.')
      +`<div class="warn">Rode <b>migracao-agenda.sql</b> no Supabase e recarregue.</div>`;
  const k = CAL_MES || MREF;
  const [ano,m] = k.split('-').map(Number);
  const primeiro = new Date(ano, m-1, 1);
  const nDias = ultimoDiaDoMes(k);
  const off = primeiro.getDay();
  const hojeStr = hoje();
  const diaSel = CAL_DIA && CAL_DIA.startsWith(k) ? +CAL_DIA.slice(8) : null;

  const celulas=[];
  for(let i=0;i<off;i++) celulas.push('<div class="cd vazio"></div>');
  for(let d=1; d<=nDias; d++){
    const data=k+'-'+String(d).padStart(2,'0');
    const ev=eventosDoDia(k,d);
    const fds=new Date(ano,m-1,d).getDay();
    const pontos=[...new Set(ev.map(e=>e.t))].slice(0,5)
      .map(t=>`<i style="background:${CORES[t]||'var(--muted)'}"></i>`).join('');
    celulas.push(`<button class="cd ${data===hojeStr?'hoje':''} ${d===diaSel?'sel':''} ${
      fds===0||fds===6?'fds':''}" onclick="selDia('${data}')">
      <span class="dn">${d}</span>
      <span class="pontos">${pontos}</span>
      ${ev.length>5?`<span class="mais">+${ev.length-5}</span>`:''}
    </button>`);
  }

  const evSel = diaSel ? eventosDoDia(k,diaSel) : [];
  const meses=mesesDisponiveis();

  return head('Calendário','Compromissos que você marca, junto com o que o app já sabe que vence.')
  +`<div class="rowbar">
    <div class="fld" style="max-width:170px"><label>Mês</label>
      <select onchange="setCalMes(this.value)">
        ${meses.map(x=>`<option value="${x}" ${x===k?'selected':''}>${mLabel(x)}</option>`).join('')}
      </select></div>
    <div style="flex:1"></div>
    <button class="btn alt sm" onclick="setCalMes('${addM(k,-1)}')">← anterior</button>
    <button class="btn alt sm" onclick="setCalMes('${addM(k,1)}')">próximo →</button>
  </div>

  <div class="panel"><div class="cal">
    <div class="chead">${DIAS_SEM.map(x=>`<span>${x}</span>`).join('')}</div>
    <div class="cgrid">${celulas.join('')}</div>
    <div class="cleg">
      ${['entrada','saida','fatura','reserva','compromisso','lembrete'].map(t=>
        `<span><i style="background:${CORES[t]}"></i>${ROTULO[t]}</span>`).join('')}
    </div>
  </div></div>

  ${diaSel?`<div class="panel"><h2>${String(diaSel).padStart(2,'0')}/${mLabel(k)}
    <small>${DIAS_SEM[new Date(ano,m-1,diaSel).getDay()]}${
      k+'-'+String(diaSel).padStart(2,'0')===hojeStr?' · hoje':''}</small></h2>
    <div class="pbody">
      ${evSel.length?evSel.map(e=>`
        <div class="dline ${e.feito?'dim':''}">
          <span>
            <i class="pt" style="background:${CORES[e.t]||'var(--muted)'}"></i>
            ${e.id&&e.t!=='lancado'?`<input type="checkbox" ${e.feito?'checked':''}
              style="width:auto;margin-right:6px;cursor:pointer"
              onchange="concluirAgenda('${e.id}',this.checked)">`:''}
            ${esc(e.txt)}
            <span class="tag t-g">${ROTULO[e.t]||e.t}</span>
            ${e.quem?`<span class="tag t-i">${esc(e.quem)}</span>`:''}
            ${e.obs?`<br><span class="note" style="margin-left:16px">${esc(e.obs)}</span>`:''}
          </span>
          <span style="white-space:nowrap">
            ${e.v!=null?`<b style="color:${e.t==='entrada'?'var(--pos)':(e.t==='saida'||e.t==='fatura'?'var(--neg)':'inherit')}">${BRL(e.v)}</b>`:''}
            ${e.id&&e.t!=='lancado'?`<button class="btn dgr" onclick="delRow('agenda','${e.id}')">excluir</button>`:''}
          </span>
        </div>`).join('')
      :'<p class="note">Nada marcado neste dia.</p>'}

      <div class="kgroup sub" style="margin-top:16px">Marcar algo neste dia</div>
      <div class="form">
        <div class="fld" style="grid-column:span 2"><label>O quê</label>
          <input id="ag_t" placeholder="Ex.: Cartório da casa, consulta, cobrar a Jaqueline"></div>
        <div class="fld"><label>Tipo</label>
          <select id="ag_tp">
            <option value="compromisso">Compromisso</option>
            <option value="financeiro">Financeiro</option>
            <option value="lembrete">Lembrete</option>
          </select></div>
        <div class="fld"><label>Valor (opcional)</label>
          <input type="number" step="0.01" id="ag_v" placeholder="—"></div>
        <div class="fld"><label>&nbsp;</label>
          <button class="btn" onclick="addAgenda('${k}-${String(diaSel).padStart(2,'0')}')">Marcar</button></div>
      </div>
    </div></div>`
  :`<div class="info">Toque num dia para ver o que tem e marcar algo.</div>`}

  ${(()=>{
    const prox=D.agenda.filter(a=>!a.concluido && a.data>=hojeStr)
      .sort((a,b)=>a.data.localeCompare(b.data)).slice(0,6);
    if(!prox.length) return '';
    return `<div class="panel"><h2>Próximos compromissos</h2><div class="pbody">
      ${prox.map(a=>{
        const dias=Math.round((new Date(a.data+'T12:00:00')-new Date(hojeStr+'T12:00:00'))/86400000);
        return `<div class="dline"><span>
          <i class="pt" style="background:${CORES[a.tipo]}"></i>
          ${esc(a.titulo)} <span class="note">${a.data.split('-').reverse().join('/')}</span>
          <span class="tag ${dias<=3?'t-w':'t-g'}">${dias===0?'hoje':dias===1?'amanhã':'em '+dias+' dias'}</span>
        </span><span>${a.valor?BRL(a.valor):''}</span></div>`;}).join('')}
    </div></div>`;
  })()}`;
}
window.setCalMes=v=>{ CAL_MES=v; CAL_DIA=null; render(); };
window.selDia=v=>{ CAL_DIA = CAL_DIA===v ? null : v; render(); };
window.addAgenda=async(data)=>{
  const t=$('ag_t').value.trim();
  if(!t) return toast('Escreva o que é');
  const v=parseFloat($('ag_v').value);
  if(await inserir('agenda',{data, titulo:t, tipo:$('ag_tp').value,
      valor:isNaN(v)?null:v, concluido:false, criado_por:USER?.id||null})){
    render(); toast('Marcado em '+data.split('-').reverse().join('/'));
  }
};
window.concluirAgenda=async(id,v)=>{
  if(await atualizar('agenda',id,{concluido:v})){ render(); toast(v?'Concluído':'Reaberto'); }
};

/* =====================================================================
   CÓPIAS DE SEGURANÇA
   ===================================================================== */
function vBackup(){
  if(FALTANDO.includes('snapshots'))
    return head('Cópias de segurança','Esta aba precisa da tabela de cópias, que ainda não existe no seu banco.')
      +`<div class="warn">Rode <b>migracao-backup.sql</b> no Supabase e recarregue.</div>`;
  const snaps=[...D.snapshots].sort((a,b)=>String(b.criado_em).localeCompare(String(a.criado_em)));
  const ultima=snaps[0];
  const qdo=x=>{ const d=new Date(x.criado_em);
    return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+
           ' às '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); };
  const dias = ultima ? Math.floor((Date.now()-new Date(ultima.criado_em))/86400000) : null;

  return head('Cópias de segurança','O plano gratuito do Supabase não faz backup automático. Estas cópias são a sua rede de proteção.')
  +(dias!==null && dias>=7
    ? `<div class="warn" style="margin-bottom:16px"><b>A última cópia tem ${dias} dias.</b>
       Vale tirar uma nova antes de mexer em qualquer coisa.</div>`
    : '')
  +`<div class="panel"><h2>Tirar uma cópia agora</h2><div class="pbody">
    <div class="form">
      <div class="fld" style="grid-column:span 2"><label>Para lembrar depois do que é</label>
        <input id="bk_r" placeholder="Ex.: antes de acertar as faturas de outubro"></div>
      <div class="fld"><label>&nbsp;</label><button class="btn" onclick="tirarCopia()">Tirar cópia</button></div>
    </div>
    <p class="note" style="margin-top:10px">A cópia v2 inclui renda, contas, cartões, parcelas, assinaturas e exceções,
    lançamentos, terceiros, metas, agenda, faturas fechadas, notas e configuração. Ficam salvas as 20 mais recentes.
    Cópias antigas continuam visíveis, mas não são restauradas porque eram incompletas para o modelo atual.</p>
  </div></div>

  <div class="panel"><h2>Cópias guardadas <small>${snaps.length} de 20</small></h2>
  <div class="tw"><table><thead><tr>
    <th>Quando</th><th>O que é</th><th class="r">Linhas</th><th></th>
  </tr></thead><tbody>
  ${snaps.map((x,i)=>`<tr>
    <td class="mono">${qdo(x)}</td>
    <td>${esc(x.rotulo)}${x.automatico?' <span class="tag t-g">automática</span>':''}${
      i===0?' <span class="tag t-ok">mais recente</span>':''}</td>
    <td class="r">${x.linhas}</td>
    <td class="r">${(+x.versao||1)>=2
      ? `<button class="btn alt sm" onclick="restaurarCopia('${x.id}',${jsArg(x.rotulo)})">Restaurar</button>`
      : '<span class="tag t-w" title="Formato antigo: não contém todas as tabelas atuais">legada · somente referência</span>'}</td>
  </tr>`).join('')||'<tr><td colspan="4" class="note" style="padding:18px;text-align:center">Nenhuma cópia ainda.</td></tr>'}
  </tbody></table></div></div>

  <div class="panel"><h2>Como isso protege vocês</h2><div class="pbody"><div class="dl">
    <div class="di"><b>Cópia dentro do banco</b><p>É o desfazer rápido. Restaurar devolve tudo ao
      estado da foto, e antes disso o app guarda automaticamente como está agora — se a restauração
      for o erro, dá para voltar dela também.</p></div>
    <div class="di"><b>Arquivo no seu computador</b><p>O botão <b>Exportar backup</b>, ali em cima,
      baixa um JSON com tudo. Serve para o caso do projeto no Supabase sumir. Guarde no Git ou
      em qualquer pasta que você já faça backup.</p></div>
    <div class="di"><b>Quando tirar uma cópia</b><p>Antes de rodar qualquer SQL, antes de mexer em
      cadastro em lote, e uma vez por mês depois de fechar as faturas. Leva dois segundos.</p></div>
  </div></div></div>`;
}
window.tirarCopia=async()=>{
  const r=$('bk_r').value.trim();
  const {error}=await sb.rpc('criar_snapshot',{p_grupo:GRUPO, p_rotulo:r||null, p_auto:false});
  if(error) return toast('Erro ao criar cópia: '+error.message, 4200);
  await carregarTudo(); render(); toast('Cópia guardada');
};
window.restaurarCopia=async(id,rotulo)=>{
  if(!confirm('Restaurar a cópia "'+rotulo+'"?\n\nTudo que mudou depois dela será desfeito.\n'+
              'O estado atual será guardado antes, então dá para voltar.')) return;
  const {data,error}=await sb.rpc('restaurar_snapshot',{p_id:id});
  if(error) return toast('Erro ao restaurar: '+error.message, 4200);
  await carregarTudo(); render(); toast(data||'Restaurado', 4200);
};

/* =====================================================================
   DASHBOARD — tudo calculado a partir do banco, nada fixo no código
   ===================================================================== */

/* Patrimônio separado: bem financiado não é a mesma coisa que dívida de
   cartão. O carro vale dinheiro e entra do lado dos ativos. */
function patrimonio(){
  const S=saldoConta();
  const conta = S.atual==null ? 0 : S.atual;
  const guardado = (+cfg().reserva_atual||0) + D.metas.reduce((s,m)=>s+ +m.guardado,0);
  const receber = aReceber();
  const bens = D.financiamentos.filter(f=>f.ativo)
    .reduce((s,f)=>s+(+f.valor_bem||0),0);
  const divFin = D.financiamentos.filter(f=>f.ativo)
    .reduce((s,f)=>s+resumoFin(f).saldo,0);
  const divCartao = saldoParc();
  return {conta, guardado, receber, bens,
          tem: conta+guardado+receber+bens,
          divFin, divCartao, deve: divFin+divCartao,
          liquido: conta+guardado+receber+bens-divFin-divCartao,
          equity: bens-divFin,
          pctQuitado: bens>0 ? (bens-divFin)/bens : 0,
          saldoConta:S};
}

/* Os indicadores que dizem se as contas estão saudáveis. */
function indicadores(k){
  /* Uma fonte da verdade: a sobra vem do mesmo fluxo que o painel usa,
     incluindo os lançamentos avulsos. Recalcular aqui já fez o Dashboard
     divergir do Painel em R$ 780 uma vez. */
  const F=fluxo(1,null,k)[0];
  const renda=F.renda;
  const fix=F.fix;
  const fat=F.cart;
  const parcelasCartao=parcelasMes(k);
  const financ=D.financiamentos.filter(f=>f.ativo)
    .reduce((s,f)=>s+(+f.valor_parcela||0),0);
  const servico=parcelasCartao+financ;
  const assin=totAssin(k);
  const sobra=F.sal;
  const P=patrimonio();
  const custoMensal=fix+assin;
  const guardadoMes=D.lancamentos
    .filter(l=>mesDeCaixa(l)===k && l.categoria==='Reserva' && l.tipo==='Saída')
    .reduce((s,l)=>s+ +l.valor,0);
  return {
    renda, fix, fat, assin, sobra, servico, financ, parcelasCartao,
    pctSobra: renda?sobra/renda:0,
    pctFix: renda?fix/renda:0,
    pctServico: renda?servico/renda:0,
    pctAssin: renda?assin/renda:0,
    guardadoMes, pctPoupanca: renda?guardadoMes/renda:0,
    mesesReserva: custoMensal>0 ? P.guardado/custoMensal : 0,
    custoMensal, patr:P
  };
}

/* Série da dívida: quanto falta em cada mês, separando cartão de financiamento. */
function serieDivida(n=12, ini){
  const base=ini||ym(hoje());
  return horizon(n,base).map(k=>{
    const cart=D.parcelamentos.reduce((s,p)=>{
      const restam=mesesDaParcela(p).filter(m=>m>=k).length;
      return s + restam*(+p.valor_parcela);
    },0);
    const fin=D.financiamentos.filter(f=>f.ativo).reduce((s,f)=>{
      const L=tabelaAmortizacao(f);
      const pagas=+f.parcelas_pagas + Math.max(0,mesesEntre(ym(hoje()),k));
      const i=Math.min(pagas, L.length-1);
      return s + (pagas>=L.length ? 0 : L[i].ini);
    },0);
    return {k, cart, fin, total:cart+fin};
  });
}

/* Para onde foi o dinheiro, por categoria, no mês. */
function gastosPorCategoria(k){
  const m={};
  const soma=(cat,v)=>{ m[cat]=(m[cat]||0)+v; };
  D.fixas.filter(f=>f.ativo).forEach(f=>soma(f.categoria||'Outros',+f.valor));
  D.cartoes.filter(c=>c.ativo).forEach(c=>{
    const v=venceNoDia1(c.nome)?faturaCartao(c.nome,addM(k,1)):faturaCartao(c.nome,k);
    if(v>0) soma('Cartão',v);
  });
  avulsosDoMes(k).filter(l=>l.tipo==='Saída' && movimentoOrcamentario(l))
    .forEach(l=>soma(l.categoria||'Outros',+l.valor));
  return Object.entries(m).map(([cat,v])=>({cat,v})).sort((a,b)=>b.v-a.v);
}

/* Previsto contra realizado nos meses já fechados. */
function previstoRealizado(n=3){
  const atual=ym(hoje());
  const out=[];
  for(let i=n;i>=1;i--){
    const k=addM(atual,-i);
    const f=fluxo(1,null,k)[0];
    const r=realizado(k);
    out.push({k, prevRenda:f.renda, prevSaida:f.out,
              realRenda:r.ent, realSaida:r.sai,
              difSaida:r.sai-f.out, temDados:r.n>0});
  }
  return out;
}

/* ---- Motor de observações ----
   Cada detector olha um aspecto dos dados e decide sozinho se tem algo a
   dizer. Devolve nada quando não tem. Cada achado traz uma relevância, e só
   os mais relevantes aparecem — assim o painel muda de assunto conforme a
   situação muda, em vez de repetir as mesmas frases todo mês. */
const DETECTORES=[

/* --- reserva --- */
(c)=>{
  const {I,P}=c;
  if(I.custoMensal<=0) return null;
  if(I.mesesReserva>=6) return {t:'bom',rel:20,h:'A reserva cobre '+I.mesesReserva.toFixed(1)+' meses',
    p:`Com <b>${BRL(P.guardado)}</b> guardados vocês aguentam bem mais que os 3 meses recomendados.`};
  if(I.mesesReserva>=3) return {t:'bom',rel:35,h:'A reserva já cobre 3 meses',
    p:`<b>${BRL(P.guardado)}</b> guardados contra ${BRL(I.custoMensal)} de custo mensal.
       O próximo degrau são 6 meses: faltam ${BRL(I.custoMensal*6-P.guardado)}.`};
  const alvo=I.custoMensal*3, falta=alvo-P.guardado;
  return {t:P.guardado<=0?'ruim':'aten', rel:P.guardado<=0?95:70,
    h:P.guardado<=0?'Vocês não têm colchão nenhum':'A reserva ainda não cobre 3 meses',
    p:`${P.guardado>0?`Têm <b>${BRL(P.guardado)}</b>, que dá ${I.mesesReserva.toFixed(1)} mês.`:''}
       Para 3 meses faltam <b>${BRL(falta)}</b> — cerca de ${BRL(Math.round(falta/12/50)*50)} por mês num ano.`};
},

/* --- comprometimento --- */
(c)=>{
  const {I}=c;
  if(!I.renda) return null;
  if(I.pctServico>0.40) return {t:'ruim',rel:90,h:'As dívidas comem quase metade da renda',
    p:`Estão em <b>${PCT(I.pctServico)}</b>, ou ${BRL(I.servico)} por mês. Acima de 40% é zona de risco:
       sobra pouco para viver e qualquer tropeço vira dívida nova.`};
  if(I.pctServico>0.30) return {t:'aten',rel:65,h:'As dívidas passam de 30% da renda',
    p:`Estão em <b>${PCT(I.pctServico)}</b>, ${BRL(I.servico)} por mês.
       Para voltar aos 30% seria preciso reduzir ${BRL(I.servico-I.renda*0.30)} mensais.`};
  return {t:'bom',rel:15,h:'As dívidas cabem na renda',
    p:`Comprometem <b>${PCT(I.pctServico)}</b>, abaixo dos 30% considerados saudáveis.`};
},

/* --- tipo de dívida --- */
(c)=>{
  const {P}=c;
  if(P.deve<=0) return {t:'bom',rel:40,h:'Vocês não devem nada',p:'Nenhuma parcela em aberto.'};
  if(P.bens<=0) return null;
  return {t:'info',rel:30,h:'Nem toda dívida é igual',
    p:`Dos ${BRL(P.deve)} que vocês devem, <b>${BRL(P.divFin)}</b> têm um bem atrás que vale
       ${BRL(P.bens)} — ${PCT(P.pctQuitado)} já é de vocês. A que pesa de verdade são os
       <b>${BRL(P.divCartao)}</b> de cartão.`};
},

/* --- terceiros --- */
(c)=>{
  const {P,k}=c;
  if(P.receber<=0) return null;
  const abertos=D.terceiros.filter(t=>!t.recebido);
  const velhos=abertos.filter(t=>t.data_saida &&
    (new Date(hoje())-new Date(t.data_saida))/86400000>=60);
  const venc=abertos.filter(t=>t.previsao && t.previsao<hoje());
  if(venc.length) return {t:'aten',rel:72,h:venc.length+' cobrança'+(venc.length===1?'':'s')+' passou do prazo',
    p:`${venc.map(t=>esc(t.pessoa)+' ('+BRL(t.valor)+')').join(', ')}.
       No total, ${BRL(P.receber)} estão na mão de terceiros.`};
  if(velhos.length) return {t:'aten',rel:55,
    h:BRL(velhos.reduce((s,t)=>s+ +t.valor,0))+' parados há mais de 60 dias',
    p:`${velhos.map(t=>esc(t.pessoa)).join(', ')} — sem prazo combinado e sem movimento.`};
  const cobre=P.receber>=P.divCartao && P.divCartao>0;
  return {t:'info',rel:cobre?45:25,h:BRL(P.receber)+' estão na mão de terceiros',
    p:cobre?`Se voltasse hoje, pagaria <b>toda</b> a dívida de cartão e ainda sobrariam
             ${BRL(P.receber-P.divCartao)}.`
           :`Dinheiro de vocês que saiu e não voltou.`};
},

/* --- bloco frágil do mês --- */
(c)=>{
  const {k}=c;
  const b=blocosDoMes(k);
  const neg=b.filter(x=>x.saldo<0).sort((a,b2)=>a.saldo-b2.saldo)[0];
  if(!neg) return null;
  return {t:'aten',rel:60,h:'O '+neg.label.toLowerCase()+' é o ponto frágil do mês',
    p:`Saem <b>${BRL(neg.tOut)}</b> e ${neg.tIn>0?`entram só ${BRL(neg.tIn)}`:'não entra nada'}.
       Esse bloco vive do que sobrou do anterior.`};
},

/* --- meses negativos à frente --- */
(c)=>{
  const {k}=c;
  const neg=fluxo(12,null,k).filter(x=>x.sal<0);
  if(!neg.length) return null;
  return {t:'ruim',rel:88,h:neg.length===1?'Um mês fecha no vermelho':neg.length+' meses fecham no vermelho',
    p:`${neg.map(x=>mLabel(x.k)+' ('+BRL(x.sal)+')').join(', ')} pela projeção atual.`};
},

/* --- assinatura cobrando em dobro --- */
(c)=>{
  const {k}=c;
  const dobro=[];
  D.cartoes.filter(x=>x.ativo).forEach(ct=>{
    D.assinaturas.filter(a=>a.projetar&&(a.cartao||'')===ct.nome).forEach(a=>{
      const vz=vezesAssinatura(a,k);
      if(vz>1) dobro.push({a,vz,ct:ct.nome});
    });
  });
  if(!dobro.length) return null;
  const extra=dobro.reduce((s,x)=>s+(+x.a.valor)*(x.vz-1),0);
  return {t:'aten',rel:68,h:'Assinatura cobrando mais de uma vez neste ciclo',
    p:`${dobro.map(x=>esc(x.a.descricao)+' ('+x.vz+'x)').join(', ')} — <b>${BRL(extra)}</b> a mais
       que um mês normal, porque o fechamento do cartão pegou dois débitos.`};
},

/* --- salto de gasto por categoria --- */
(c)=>{
  const {k}=c;
  const ant=addM(k,-1);
  const atual=gastosPorCategoria(k), anterior=gastosPorCategoria(ant);
  const mapa=Object.fromEntries(anterior.map(x=>[x.cat,x.v]));
  const saltos=atual.filter(x=>{
    const a=mapa[x.cat]||0;
    return a>0 && x.v>a*1.4 && (x.v-a)>150;
  }).sort((a,b)=>(b.v-(mapa[b.cat]||0))-(a.v-(mapa[a.cat]||0)));
  if(!saltos.length) return null;
  const s0=saltos[0], antes=mapa[s0.cat];
  return {t:'aten',rel:58,h:esc(s0.cat)+' subiu '+PCT((s0.v-antes)/antes)+' em relação ao mês passado',
    p:`De ${BRL(antes)} para <b>${BRL(s0.v)}</b>.${saltos.length>1
      ?` Também subiram: ${saltos.slice(1,3).map(x=>esc(x.cat)).join(', ')}.`:''}`};
},

/* --- fatura muito acima do previsto --- */
(c)=>{
  const {k}=c;
  const fora=[];
  D.cartoes.filter(x=>x.ativo).forEach(ct=>{
    const real=faturaLancada(ct.nome,k), calc=faturaCalculada(ct.nome,k);
    if(real && calc>0 && real.valor>calc*1.5 && (real.valor-calc)>200)
      fora.push({nome:ct.nome, real:real.valor, calc});
  });
  if(!fora.length) return null;
  const f0=fora.sort((a,b)=>(b.real-b.calc)-(a.real-a.calc))[0];
  return {t:'info',rel:50,h:'A fatura do '+f0.nome+' veio bem acima do previsto',
    p:`<b>${BRL(f0.real)}</b> contra ${BRL(f0.calc)} de parcelas e assinaturas.
       Os ${BRL(f0.real-f0.calc)} de diferença são compras do dia a dia — o gasto que o app
       não consegue prever porque não está cadastrado.`};
},

/* --- dívida cara sobrando dinheiro --- */
(c)=>{
  const {I,P}=c;
  if(I.sobra<500 || !D.financiamentos.filter(f=>f.ativo).length) return null;
  const f=D.financiamentos.filter(x=>x.ativo)[0];
  const i=taxaEfetiva(f);
  if(i<0.01) return null;
  return {t:'info',rel:42,h:'Sobrando '+BRL(I.sobra)+', amortizar rende mais que poupar',
    p:`O ${esc(f.descricao)} cobre <b>${(i*100).toFixed(2)}% ao mês</b>. Nenhuma aplicação
       segura paga isso. ${P.guardado<I.custoMensal*3
         ? 'Mas a reserva vem primeiro: sem colchão, um imprevisto vira dívida nova a juros de cartão.'
         : 'Com a reserva feita, é o melhor destino para o que sobra.'}`};
},

/* --- parcelamento terminando --- */
(c)=>{
  const {k}=c;
  const acabando=D.parcelamentos.filter(p=>+p.restantes===1);
  if(!acabando.length) return null;
  const v=acabando.reduce((s,p)=>s+ +p.valor_parcela,0);
  return {t:'bom',rel:38,h:acabando.length===1?'Uma parcela está acabando':acabando.length+' parcelas estão acabando',
    p:`${acabando.map(p=>esc(p.descricao)).join(', ')} — última parcela.
       A partir do mês seguinte sobram <b>${BRL(v)}</b> a mais.`};
},

/* --- assinaturas pesando --- */
(c)=>{
  const {I}=c;
  if(!I.renda || I.pctAssin<0.05) return null;
  const lista=D.assinaturas.filter(a=>a.projetar).sort((a,b)=>b.valor-a.valor);
  return {t:'aten',rel:44,h:'Assinaturas já são '+PCT(I.pctAssin)+' da renda',
    p:`${BRL(I.assin)} por mês, ${BRL(I.assin*12)} no ano. A maior é
       ${esc(lista[0].descricao)}, com ${BRL(lista[0].valor)}.`};
},

/* --- nada lançado no mês --- */
(c)=>{
  const {k}=c;
  if(k>=ym(hoje())) return null;
  if(realizado(k).n>0) return null;
  return {t:'info',rel:75,h:mLabel(k)+' não tem nenhum lançamento',
    p:`Os números deste mês são projeção, não o que aconteceu de verdade.`};
},
];

/* Roda todos os detectores e devolve os mais relevantes. */
function insights(k, quantos){
  const I=indicadores(k), P=I.patr;
  const ctx={I,P,k};
  const achados=[];
  for(const det of DETECTORES){
    try{ const r=det(ctx); if(r) achados.push(r); }catch(e){ /* um detector que falha não derruba os outros */ }
  }
  return achados.sort((a,b)=>b.rel-a.rel).slice(0, quantos||5);
}

/* ---- Curva do saldo dia a dia ----
   Mostra o ponto mais baixo do mês, que é quando o cheque especial entra. */
function curvaDiaria(k){
  const n=ultimoDiaDoMes(k);
  const S=saldoConta();
  const blocos=blocosDoMes(k);
  /* ponto de partida: o saldo de hoje, ou o do fim do mês anterior */
  let saldo = (k===ym(hoje()) && S.atual!=null) ? S.atual
            : (S.base!=null ? S.base : 0);
  const porDia={};
  blocos.forEach(b=>{
    const d=Math.min(b.dia,n);
    porDia[d]=porDia[d]||{ent:0,sai:0,itens:[]};
    porDia[d].ent+=b.tIn; porDia[d].sai+=b.tOut;
    porDia[d].itens.push(...b.entradas.map(x=>({...x,sinal:1})),
                         ...b.saidas.map(x=>({...x,sinal:-1})));
  });
  const linha=[];
  for(let d=1; d<=n; d++){
    const m=porDia[d];
    if(m) saldo += m.ent - m.sai;
    linha.push({dia:d, saldo, ent:m?m.ent:0, sai:m?m.sai:0, itens:m?m.itens:[]});
  }
  const min=linha.reduce((a,b)=>b.saldo<a.saldo?b:a);
  const max=linha.reduce((a,b)=>b.saldo>a.saldo?b:a);
  return {linha, min, max, inicio:linha[0].saldo, fim:linha[n-1].saldo};
}

/* ---- Limite dos cartões ---- */
function usoDosLimites(k){
  return D.cartoes.filter(c=>c.ativo && +c.limite>0).map(c=>{
    const fatura=venceNoDia1(c.nome)?faturaCartao(c.nome,addM(k,1)):faturaCartao(c.nome,k);
    const parcelasFuturas=D.parcelamentos.filter(p=>(p.cartao||'')===c.nome)
      .reduce((s,p)=>s+mesesDaParcela(p).filter(m=>m>k).length*(+p.valor_parcela),0);
    const terceiros=D.terceiros.filter(t=>t.cartao===c.nome &&
      (!t.competencia || compTercK(t.competencia)>=ym(hoje())))
      .reduce((s,t)=>s+ +t.valor,0);
    /* Limite é físico do cartão — não distingue de quem é a compra. Terceiros
       ocupam limite de verdade enquanto não voltam, diferente do fluxo de
       caixa (Painel/Amortização), que conta só a parte de vocês por escolha
       sua. Por isso aqui soma; lá, não. */
    const usado=fatura+parcelasFuturas+terceiros;
    return {nome:c.nome, limite:+c.limite, fatura, parcelasFuturas, terceiros,
            usado, livre:Math.max(0,+c.limite-usado), pct:(+c.limite)?usado/(+c.limite):0};
  }).sort((a,b)=>b.pct-a.pct);
}

/* ---- Comparação com meses anteriores ---- */
function comparativo(k, n){
  const meses=[]; const q=n||6;
  for(let i=q;i>=1;i--){
    const m=addM(k,-i);
    const f=fluxo(1,null,m)[0];
    const r=realizado(m);
    meses.push({k:m, prev:f.out, real:r.sai, temDados:r.n>0, sobra:f.sal});
  }
  const atual=fluxo(1,null,k)[0];
  const comDados=meses.filter(m=>m.temDados);
  const mediaReal=comDados.length?comDados.reduce((s,m)=>s+m.real,0)/comDados.length:null;
  const mediaPrev=meses.reduce((s,m)=>s+m.prev,0)/meses.length;
  return {meses, atual, mediaReal, mediaPrev,
          desvio: mediaPrev? (atual.out-mediaPrev)/mediaPrev : 0,
          melhor: meses.reduce((a,b)=>b.sobra>a.sobra?b:a, meses[0]),
          pior:   meses.reduce((a,b)=>b.sobra<a.sobra?b:a, meses[0])};
}

/* ---- Apoio à decisão ----
   Perguntas concretas que os números conseguem responder. */

/* Quantos meses vocês aguentam se a renda parar hoje. */
function folego(){
  const P=patrimonio();
  const custo=totFixas()+totAssin()+(D.financiamentos.filter(f=>f.ativo)
    .reduce((s,f)=>s+(+f.valor_parcela||0),0));
  const liquido=P.conta+P.guardado;
  return {meses: custo>0?liquido/custo:0, liquido, custo};
}

/* Onde colocar um dinheiro que sobrou: comparação honesta. */
function ondeAplicar(valor){
  const opcoes=[];
  D.financiamentos.filter(f=>f.ativo).forEach(f=>{
    const i=taxaEfetiva(f);
    const L=tabelaAmortizacao(f).filter(l=>!l.paga);
    let resta=valor, quitadas=0, economia=0;
    for(let k=L.length-1;k>=0 && resta>0;k--){
      const meses=(L[k].k)-(+f.parcelas_pagas);
      const vp=(+f.valor_parcela)/Math.pow(1+i,meses);
      if(vp>resta) break;
      resta-=vp; quitadas++; economia+=(+f.valor_parcela)-vp;
    }
    if(quitadas) opcoes.push({
      nome:'Amortizar o '+f.descricao, ganho:economia, detalhe:
        quitadas+' parcela'+(quitadas===1?'':'s')+' a menos · rende '+(i*100).toFixed(2)+'% ao mês',
      tipo:'divida'});
  });
  opcoes.push({nome:'Guardar na reserva', ganho:valor*0.01*12,
    detalhe:'rende perto de 1% ao mês, e vira colchão', tipo:'reserva'});
  const P=patrimonio();
  if(P.guardado < (totFixas()+totAssin())*3)
    opcoes.push({nome:'Completar a reserva primeiro', ganho:null,
      detalhe:'sem colchão, um imprevisto vira dívida nova a juros de cartão', tipo:'alerta'});
  return opcoes.sort((a,b)=>(b.ganho||0)-(a.ganho||0));
}

/* O que cortar rende mais, e quanto por ano. */
function ondeCortar(){
  const itens=[];
  D.assinaturas.filter(a=>a.projetar).forEach(a=>
    itens.push({nome:a.descricao, mes:+a.valor, ano:(+a.valor)*12, tipo:'assinatura'}));
  D.fixas.filter(f=>f.ativo).forEach(f=>
    itens.push({nome:f.descricao, mes:+f.valor, ano:(+f.valor)*12, tipo:'fixa'}));
  return itens.sort((a,b)=>b.mes-a.mes).slice(0,8);
}

/* Meses que vão apertar nos próximos 12. */
function mesesCriticos(k, piso){
  const p=piso!==undefined?piso:(totFixas()*0.3);
  return fluxo(12,null,k).filter(x=>x.sal<p)
    .map(x=>({k:x.k, sal:x.sal, motivo:x.sal<0?'negativo':'abaixo do colchão'}));
}

/* Quando a casa cabe: primeiro mês em que sobra o suficiente. */
function quandoCabeACasa(k){
  const custoCasa=totCasa();
  if(!custoCasa) return null;
  const f=fluxo(24,null,k);
  const achou=f.find(x=>x.sal-custoCasa > totFixas()*0.3);
  return {custoCasa, mes:achou?achou.k:null,
          sobraDepois:achou?achou.sal-custoCasa:null,
          hoje:f[0].sal-custoCasa};
}

let DASH_PER='mes', DASH_CART='', DASH_QUEM='', DASH_CAT='';

function vDash(){
  const k=MREF;
  const I=indicadores(k), P=I.patr;
  const nMeses = DASH_PER==='mes'?1:DASH_PER==='3'?3:DASH_PER==='6'?6:12;
  const serie = fluxo(12,null,k);
  const dividas = serieDivida(12,k);
  const cats = gastosPorCategoria(k);
  const pr = previstoRealizado(3);
  const obs = insights(k);
  const maxCat = Math.max(...cats.map(c=>c.v),1);

  /* gráfico de linha da sobra */
  const vs=serie.map(x=>x.sal), mn=Math.min(0,...vs), mx=Math.max(...vs,1);
  const px=(i)=>20+i*(520/Math.max(1,serie.length-1));
  const py=(v)=>136-((v-mn)/((mx-mn)||1))*106;
  const linha=serie.map((x,i)=>px(i)+','+py(x.sal)).join(' ');

  /* gráfico de barras da dívida */
  const mxD=Math.max(...dividas.map(d=>d.total),1);
  const lw=Math.min(34,(520/dividas.length)-6);

  return head('Dashboard','Os números que dizem se vocês estão indo bem, e o que fazer com eles.')
  +`<div class="filtros">
    <div class="fld"><label>Mês em foco</label>
      <select onchange="setMes(this.value)">
        ${mesesDisponiveis().map(m=>`<option value="${m}" ${m===k?'selected':''}>${mLabel(m)}</option>`).join('')}
      </select></div>
    <div class="fld"><label>Horizonte dos gráficos</label>
      <select onchange="setDashPer(this.value)">
        ${[['mes','Mês a mês, 12 meses'],['3','Próximos 3 meses'],['6','Próximos 6 meses']]
          .map(([v,l])=>`<option value="${v}" ${DASH_PER===v?'selected':''}>${l}</option>`).join('')}
      </select></div>
    <div class="fld"><label>Cartão</label>
      <select onchange="setDashCart(this.value)">
        <option value="">Todos</option>
        ${D.cartoes.filter(c=>c.ativo).map(c=>
          `<option ${DASH_CART===c.nome?'selected':''}>${esc(c.nome)}</option>`).join('')}
      </select></div>
    <div class="fld"><label>Quem</label>
      <select onchange="setDashQuem(this.value)">
        <option value="">Todos</option>
        ${[...new Set(D.rendas.map(r=>r.quem).filter(Boolean))].map(q=>
          `<option ${DASH_QUEM===q?'selected':''}>${esc(q)}</option>`).join('')}
      </select></div>
    <div class="fld"><label>Categoria</label>
      <select onchange="setDashCat(this.value)">
        <option value="">Todas</option>
        ${cats.map(c=>`<option ${DASH_CAT===c.cat?'selected':''}>${esc(c.cat)}</option>`).join('')}
      </select></div>
    ${(DASH_CART||DASH_QUEM||DASH_CAT||DASH_PER!=='mes')
      ? `<button class="btn alt sm" onclick="limparDash()">limpar filtros</button>`:''}
  </div>

  <div class="kgroup">Patrimônio</div>
  <div class="patr">
    <div class="panel"><h2 style="background:var(--pos-bg);color:var(--pos)">O que vocês têm</h2>
      <div class="lista">
        <div class="dline"><span>Na conta corrente</span><span>${BRL(P.conta)}</span></div>
        <div class="dline"><span>Guardado — reserva e metas</span><span>${BRL(P.guardado)}</span></div>
        <div class="dline"><span>A receber de terceiros</span><span>${BRL(P.receber)}</span></div>
        ${D.financiamentos.filter(f=>f.ativo).map(f=>`<div class="dline">
          <span>${esc(f.bem||f.descricao)} <span class="tag t-g">bem</span></span>
          <span>${BRL(f.valor_bem||0)}</span></div>`).join('')}
        <div class="dline tot"><span><b>Total</b></span>
          <b style="color:var(--pos)">${BRL(P.tem)}</b></div>
      </div></div>

    <div class="panel"><h2 style="background:var(--neg-bg);color:var(--neg)">O que vocês devem</h2>
      <div class="lista">
        ${D.financiamentos.filter(f=>f.ativo).map(f=>`<div class="dline">
          <span>${esc(f.descricao)} <span class="tag t-g">tem o bem atrás</span></span>
          <span>${BRL(resumoFin(f).saldo)}</span></div>`).join('')}
        <div class="dline"><span>Parcelas de cartão
          <span class="tag t-no">sem bem atrás</span></span><span>${BRL(P.divCartao)}</span></div>
        <div class="dline tot"><span><b>Total</b></span>
          <b style="color:var(--neg)">${BRL(P.deve)}</b></div>
      </div></div>

    <div class="panel"><h2>Sobra de verdade</h2>
      <div class="pbody" style="text-align:center;padding:18px 15px 10px">
        <div style="font-size:31px;font-weight:700;letter-spacing:-.025em;line-height:1;
          color:${P.liquido<0?'var(--neg)':'var(--pos)'}">${BRL(P.liquido)}</div>
        <div class="note" style="margin-top:4px">patrimônio líquido</div>
      </div>
      <div class="lista">
        ${P.bens>0?`<div class="dline"><span>Do bem já é de vocês</span><span>${BRL(P.equity)}</span></div>
        <div class="dline"><span>Quanto do bem está quitado</span><span>${PCT(P.pctQuitado)}</span></div>`:''}
        <div class="dline"><span>Dívida sem bem atrás</span>
          <span style="color:var(--neg)">${BRL(P.divCartao)}</span></div>
      </div>
      <div class="pbody"><p class="note">Financiar um bem não é o mesmo que dever no cartão.
      ${P.equity>0?'O bem vale mais do que falta pagar, então ele soma.':''}</p></div>
    </div>
  </div>

  <div class="kgroup">Indicadores de ${mLabel(k)}</div>
  <div class="kpis">
    ${kpi('Sobra do mês',BRL(I.sobra),PCT(I.pctSobra)+' da renda',I.sobra<0?'neg':'pos')}
    ${kpi('Comprometimento da renda',PCT(I.pctServico),'saudável é até 30%',
      I.pctServico>0.30?'neg':I.pctServico>0.25?'amb':'pos')}
    ${kpi('Reserva de emergência',I.mesesReserva.toFixed(1)+' meses','o mínimo é 3',
      I.mesesReserva<1?'neg':I.mesesReserva<3?'amb':'pos')}
    ${kpi('Taxa de poupança',PCT(I.pctPoupanca),
      I.guardadoMes>0?BRL(I.guardadoMes)+' este mês':'nada guardado este mês',
      I.pctPoupanca>=0.1?'pos':I.pctPoupanca>0?'amb':'neg')}
    ${kpi('Dívida sem bem atrás',BRL(P.divCartao),
      I.renda?PCT(P.divCartao/I.renda)+' de uma renda':'')}
    ${P.bens>0?kpi('Bem quitado',PCT(P.pctQuitado),
      D.financiamentos.filter(f=>f.ativo).map(f=>f.parcelas_pagas+' de '+f.total_parcelas).join(' · '),'pos'):''}
  </div>

  <div class="grid2">
    <div class="panel"><h2>Para onde vai cada real<small>Orçamento previsto · ${mLabel(k)}</small></h2><div class="pbody">
      ${[['Contas fixas',I.fix,I.pctFix,'var(--steel)'],
         ['Dívidas',I.servico,I.pctServico,'var(--neg)'],
         ['Assinaturas',I.assin,I.pctAssin,'var(--amber)'],
         ['Sobra',I.sobra,I.pctSobra,'var(--pos)']].map(([n,v,p,cor])=>`
        <div class="medida"><span class="nome">${n}<b>${PCT(p)}</b></span>
          <span class="track" style="height:22px">
            <span class="fill" style="width:${Math.min(100,Math.max(0,p*100))}%;background:${cor}"></span>
            ${n==='Dívidas'?'<span class="lim" style="left:30%"></span>':''}
            <span class="lbl">${BRL(v)}</span></span></div>`).join('')}
      <p class="note" style="margin-top:10px">A marca escura na barra de dívidas são os 30%
      considerados saudáveis. O dia a dia não aparece porque não está cadastrado —
      ele sai da sobra.</p>
    </div></div>

    <div class="panel"><h2>O que os números dizem<small>${obs.length} observações</small></h2>
      ${obs.map(o=>`<div class="ins ${o.t}"><span class="mk"></span>
        <div><h4>${o.h}</h4><p>${o.p}</p></div></div>`).join('')}
    </div>
  </div>


  ${(()=>{
    const F=folego(), crit=mesesCriticos(k), casa=quandoCabeACasa(k);
    const cortes=ondeCortar();
    const sobra=Math.max(0,Math.round(I.sobra/100)*100);
    const app=sobra>=200?ondeAplicar(sobra):[];
    return `<div class="kgroup">Apoio à decisão</div>

    ${(()=>{
      const C=curvaDiaria(k);
      const larg=520, alt=120;
      const vs=C.linha.map(x=>x.saldo);
      const mn=Math.min(0,...vs), mx=Math.max(...vs,1);
      const px=i=>20+i*(larg/(C.linha.length-1||1));
      const py=v=>alt+14-((v-mn)/((mx-mn)||1))*alt;
      const pts=C.linha.map((x,i)=>px(i)+','+py(x.saldo)).join(' ');
      const iMin=C.linha.indexOf(C.min);
      return `<div class="panel"><h2>Saldo dia a dia<small>${mLabel(k)}</small></h2><div class="pbody">
        <svg width="100%" height="168" viewBox="0 0 560 168" preserveAspectRatio="none" role="img">
          <line x1="20" y1="${py(0)}" x2="540" y2="${py(0)}" stroke="var(--rule)"/>
          <polyline points="${pts}" fill="none" stroke="var(--steel)" stroke-width="2.2"/>
          <polyline points="${pts} ${px(C.linha.length-1)},${py(mn)} ${px(0)},${py(mn)}"
            fill="var(--steel)" opacity=".08" stroke="none"/>
          <circle cx="${px(iMin)}" cy="${py(C.min.saldo)}" r="4.5"
            fill="${C.min.saldo<0?'var(--neg)':'var(--amber)'}"/>
          <text x="${px(iMin)}" y="${py(C.min.saldo)+(C.min.saldo<mx/2?-10:18)}" font-size="11"
            fill="${C.min.saldo<0?'var(--neg)':'var(--amber)'}" font-weight="700" text-anchor="middle"
            >dia ${C.min.dia} · ${BRL(C.min.saldo)}</text>
          <g font-size="10" fill="var(--muted)" text-anchor="middle">
            ${[1,5,10,15,20,25,C.linha.length].map(d=>
              `<text x="${px(d-1)}" y="160">${d}</text>`).join('')}
          </g>
        </svg>
        <div class="tw"><table class="mini"><tbody>
          <tr><td>Começa o mês com</td><td class="r">${BRL(C.inicio)}</td></tr>
          <tr><td><b>Ponto mais baixo</b></td>
            <td class="r"><b style="color:${C.min.saldo<0?'var(--neg)':'inherit'}">${BRL(C.min.saldo)}</b>
              <span class="note">no dia ${C.min.dia}</span></td></tr>
          <tr><td>Termina com</td><td class="r">${BRL(C.fim)}</td></tr>
        </tbody></table></div>
        <p class="note" style="margin-top:10px">${C.min.saldo<0
          ? `Entre o dia ${C.min.dia} e a próxima entrada a conta fica negativa em
             ${BRL(Math.abs(C.min.saldo))}. É aí que o cheque especial entra.`
          : `O mês não fica negativo em nenhum dia. A menor folga é no dia ${C.min.dia}.`}</p>
      </div></div>`;
    })()}

    ${(()=>{
      const U=usoDosLimites(k);
      if(!U.length) return `<div class="panel"><h2>Limite dos cartões</h2><div class="pbody">
        <p class="note">Nenhum cartão tem limite cadastrado. Preencha em
        <b>Cadastros → Cartões</b> para ver quanto de cada um está ocupado.</p></div></div>`;
      const totL=U.reduce((s,x)=>s+x.limite,0), totU=U.reduce((s,x)=>s+x.usado,0);
      const totT=U.reduce((s,x)=>s+x.terceiros,0);
      return `<div class="panel"><h2>Limite dos cartões<small>${PCT(totU/totL)} ocupado</small></h2>
        <div class="pbody">
        ${U.map(x=>`<div class="medida" style="grid-template-columns:118px 1fr">
          <span class="nome">${esc(x.nome)}<b>${PCT(x.pct)}</b></span>
          <span class="track" style="height:22px">
            <span class="fill" style="width:${Math.min(100,x.pct*100)}%;background:${
              x.pct>0.8?'var(--neg)':x.pct>0.5?'var(--amber)':'var(--steel)'}"></span>
            <span class="lbl">${BRL(x.usado)} de ${BRL(x.limite)}</span></span></div>`).join('')}
        <div class="tw" style="margin-top:12px"><table class="mini"><tbody>
          <tr><td>Livre no total</td><td class="r">${BRL(totL-totU)}</td></tr>
          ${totT>0?`<tr><td>Disso, sustentando compra de terceiro</td>
            <td class="r" style="color:var(--amber)">${BRL(totT)}</td></tr>`:''}
        </tbody></table></div>
        <p class="note" style="margin-top:10px">Conta a fatura do mês mais as parcelas que ainda
        vão cair. ${totT>0?`Os ${BRL(totT)} de terceiros ocupam limite de vocês enquanto não voltam.`:''}</p>
      </div></div>`;
    })()}

    ${(()=>{
      const K=comparativo(k,6);
      const comDados=K.meses.filter(m=>m.temDados);
      return `<div class="panel"><h2>Comparando com os meses anteriores<small>últimos 6</small></h2>
        <div class="pbody">
        ${K.mediaReal!=null?`<div class="kpis" style="margin:0 0 12px">
          ${kpi('Saídas deste mês',BRL(K.atual.out),
            (K.desvio>0?'+':'')+PCT(K.desvio)+' da média prevista',
            Math.abs(K.desvio)<0.1?'':K.desvio>0?'amb':'pos')}
          ${kpi('Média realizada',BRL(K.mediaReal),comDados.length+' meses com lançamento')}
          ${kpi('Melhor mês',mLabel(K.melhor.k),'sobrou '+BRL(K.melhor.sobra),'pos')}
          ${kpi('Mês mais apertado',mLabel(K.pior.k),'sobrou '+BRL(K.pior.sobra),'amb')}
        </div>`:''}
        <div class="tw"><table><thead><tr><th>Mês</th><th class="r">Saídas previstas</th>
          <th class="r">Saídas reais</th><th class="r">Sobra</th><th style="width:110px"></th></tr></thead><tbody>
        ${K.meses.map(m=>{
          const mxS=Math.max(...K.meses.map(x=>x.prev),K.atual.out,1);
          return `<tr><td><b>${mLabel(m.k)}</b></td>
          <td class="r">${BRL(m.prev)}</td>
          <td class="r">${m.temDados?BRL(m.real):'<span class="note">sem lançamentos</span>'}</td>
          <td class="r" style="color:${m.sobra<0?'var(--neg)':'inherit'}">${BRL(m.sobra)}</td>
          <td><span class="track" style="height:7px;display:block">
            <span class="fill" style="width:${m.prev/mxS*100}%;background:var(--steel)"></span></span></td>
        </tr>`;}).join('')}
        <tr style="border-top:2px solid var(--rule)"><td><b>${mLabel(k)}</b>
          <span class="tag t-i">este mês</span></td>
          <td class="r"><b>${BRL(K.atual.out)}</b></td>
          <td class="r"><span class="note">em andamento</span></td>
          <td class="r"><b>${BRL(K.atual.sal)}</b></td>
          <td><span class="track" style="height:7px;display:block">
            <span class="fill" style="width:${K.atual.out/Math.max(...K.meses.map(x=>x.prev),K.atual.out,1)*100}%;
              background:var(--amber)"></span></span></td></tr>
        </tbody></table></div>
      </div></div>`;
    })()}

    <div class="grid2">
      <div class="panel"><h2>Meses que vão apertar<small>próximos 12</small></h2>
        <div class="pbody">
          ${crit.length
            ? `<div class="tw"><table class="mini"><thead><tr><th>Mês</th>
                <th class="r">Sobra prevista</th><th>Situação</th></tr></thead><tbody>
              ${crit.map(c=>`<tr><td><b>${mLabel(c.k)}</b></td>
                <td class="r" style="color:${c.sal<0?'var(--neg)':'var(--amber)'}">${BRL(c.sal)}</td>
                <td><span class="tag ${c.sal<0?'t-no':'t-w'}">${c.motivo}</span></td></tr>`).join('')}
              </tbody></table></div>
              <p class="note" style="margin-top:10px">Meses com sobra abaixo de
              ${BRL(totFixas()*0.3)}, que é 30% do custo fixo — a margem mínima para
              absorver um imprevisto.</p>`
            : `<p style="font-size:14px;color:var(--pos);font-weight:600">Nenhum mês aperta nos próximos 12.</p>
               <p class="note" style="margin-top:6px">Todos ficam acima de ${BRL(totFixas()*0.3)} de sobra.</p>`}
        </div></div>
    </div>

    <div class="grid2">
      ${app.length?`<div class="panel"><h2>Se sobrasse ${BRL(sobra)} hoje<small>onde renderia mais</small></h2>
        <div class="pbody">
          ${app.map((o,i)=>`<div class="dline">
            <span>${i===0&&o.ganho?'<span class="tag t-ok">melhor</span> ':''}
              <b>${esc(o.nome)}</b>
              <span class="note" style="display:block">${esc(o.detalhe)}</span></span>
            <span style="white-space:nowrap">${o.ganho!=null
              ? `<b style="color:var(--pos)">${BRL(o.ganho)}</b>
                 <span class="note" style="display:block;text-align:right">de ganho</span>`
              : '<span class="tag t-w">antes de tudo</span>'}</span></div>`).join('')}
          <p class="note" style="margin-top:10px">Amortizar dívida rende a taxa do contrato, que costuma
          ser bem maior que qualquer investimento. Mas reserva não é investimento: é o que evita
          dívida nova.</p>
        </div></div>`:''}

      <div class="panel"><h2>Onde cortaria mais<small>ordenado pelo peso mensal</small></h2>
        <div class="pbody">
          <div class="tw"><table class="mini"><thead><tr><th>Item</th>
            <th class="r">Por mês</th><th class="r">Por ano</th></tr></thead><tbody>
          ${cortes.map(c=>`<tr><td>${esc(c.nome)}
            <span class="tag t-g">${c.tipo}</span></td>
            <td class="r">${BRL(c.mes)}</td>
            <td class="r" style="font-weight:600">${BRL(c.ano)}</td></tr>`).join('')}
          </tbody></table></div>
          <p class="note" style="margin-top:10px">Cortar os três primeiros liberaria
          <b>${BRL(cortes.slice(0,3).reduce((s,c)=>s+c.mes,0))}</b> por mês,
          ou ${BRL(cortes.slice(0,3).reduce((s,c)=>s+c.ano,0))} no ano.</p>
        </div></div>
    </div>

    ${casa?`<div class="panel"><h2>Quando a casa cabe<small>cenário da aba Projeções Casa</small></h2>
      <div class="pbody">
        <div class="kpis" style="margin:0 0 12px">
          ${kpi('Custo mensal da casa',BRL(casa.custoCasa),'parcela e contas')}
          ${kpi('Sobra hoje, já com a casa',BRL(casa.hoje),
            casa.hoje<0?'não cabe ainda':'cabe',casa.hoje<0?'neg':'pos')}
          ${kpi('Primeiro mês confortável',casa.mes?mLabel(casa.mes):'não nos próximos 24',
            casa.mes?'sobrariam '+BRL(casa.sobraDepois):'','amb')}
        </div>
        <p class="note">Confortável aqui significa sobrar mais de ${BRL(totFixas()*0.3)}
        depois de pagar tudo, incluindo a casa. ${casa.mes
          ? 'A partir de '+mLabel(casa.mes)+' isso acontece, porque os parcelamentos vão terminando.'
          : 'Nos próximos 24 meses a conta não fecha com folga — quitar o financiamento antes muda isso.'}</p>
      </div></div>`:''}`;
  })()}

  <div class="grid2">
    <div class="panel"><h2>Sobra mês a mês<small>12 meses à frente</small></h2><div class="pbody">
      <svg width="100%" height="176" viewBox="0 0 560 176" preserveAspectRatio="none" role="img">
        <line x1="20" y1="${py(0)}" x2="540" y2="${py(0)}" stroke="var(--rule)"/>
        <polyline points="${linha}" fill="none" stroke="var(--pos)" stroke-width="2.4"/>
        <polyline points="${linha} ${px(serie.length-1)},${py(mn)} ${px(0)},${py(mn)}"
          fill="var(--pos)" opacity=".08" stroke="none"/>
        ${serie.map((x,i)=>x.sal<0?`<circle cx="${px(i)}" cy="${py(x.sal)}" r="3.5" fill="var(--neg)"/>`:'').join('')}
        <circle cx="${px(0)}" cy="${py(serie[0].sal)}" r="4" fill="var(--pos)"/>
        <text x="${px(0)}" y="${py(serie[0].sal)-9}" font-size="11" fill="var(--pos)"
          font-weight="700" text-anchor="middle">${(serie[0].sal/1000).toFixed(1)}k</text>
        <g font-size="10" fill="var(--muted)" text-anchor="middle">
          ${serie.map((x,i)=>i%2===0?`<text x="${px(i)}" y="160">${mLabel(x.k).slice(0,2)}</text>`:'').join('')}
        </g>
      </svg>
      <p class="note">Cresce conforme os parcelamentos terminam. Pontos vermelhos são meses negativos.</p>
    </div></div>

    <div class="panel"><h2>Dívida caindo<small>cartões e financiamento</small></h2><div class="pbody">
      <svg width="100%" height="176" viewBox="0 0 560 176" role="img">
        <line x1="20" y1="140" x2="540" y2="140" stroke="var(--rule)"/>
        ${dividas.map((d,i)=>{
          const x=20+i*(520/dividas.length);
          const hf=(d.fin/mxD)*110, hc=(d.cart/mxD)*110;
          return `<rect x="${x}" y="${140-hf-hc}" width="${lw}" height="${hf}" fill="var(--steel)"/>
                  <rect x="${x}" y="${140-hc}" width="${lw}" height="${hc}" fill="var(--amber)"/>`;
        }).join('')}
        <text x="${20+lw/2}" y="${140-(dividas[0].total/mxD)*110-6}" font-size="11"
          fill="var(--steel)" font-weight="700" text-anchor="middle">${(dividas[0].total/1000).toFixed(1)}k</text>
        <g font-size="10" fill="var(--muted)" text-anchor="middle">
          ${dividas.map((d,i)=>i%2===0?`<text x="${20+i*(520/dividas.length)+lw/2}" y="160">${mLabel(d.k).slice(0,2)}</text>`:'').join('')}
        </g>
      </svg>
      <div class="legenda">
        <span><i style="background:var(--steel)"></i>financiamento</span>
        <span><i style="background:var(--amber)"></i>parcelas de cartão</span>
      </div>
    </div></div>
  </div>

  <div class="grid2">
    <div class="panel"><h2>Onde o dinheiro foi<small>por categoria, ${mLabel(k)}</small></h2>
    <div class="tw"><table><thead><tr><th>Categoria</th><th class="r">Valor</th>
      <th class="r">% da renda</th><th style="width:110px"></th></tr></thead><tbody>
      ${cats.map(c=>`<tr${DASH_CAT&&DASH_CAT!==c.cat?' class="dim"':''}>
        <td>${esc(c.cat)}</td><td class="r">${BRL(c.v)}</td>
        <td class="r">${I.renda?PCT(c.v/I.renda):'—'}</td>
        <td><span class="track" style="height:7px;display:block">
          <span class="fill" style="width:${c.v/maxCat*100}%;background:var(--steel)"></span></span></td>
      </tr>`).join('')||'<tr><td colspan="4" class="note" style="padding:16px;text-align:center">Sem gastos no mês.</td></tr>'}
    </tbody></table></div></div>

    <div class="panel"><h2>Previsto e realizado<small>meses já fechados</small></h2>
    <div class="tw"><table><thead><tr><th>Mês</th><th class="r">Renda prevista</th>
      <th class="r">Renda real</th><th class="r">Saídas previstas</th>
      <th class="r">Saídas reais</th><th class="r">Diferença</th></tr></thead><tbody>
      ${pr.map(x=>`<tr><td><b>${mLabel(x.k)}</b></td>
        <td class="r">${BRL(x.prevRenda)}</td>
        <td class="r">${x.temDados?BRL(x.realRenda):'—'}</td>
        <td class="r">${BRL(x.prevSaida)}</td>
        <td class="r">${x.temDados?BRL(x.realSaida):'—'}</td>
        <td class="r" style="color:${!x.temDados?'var(--muted)':x.difSaida>0?'var(--neg)':'var(--pos)'}">
          ${x.temDados?(x.difSaida>0?'+':'')+BRL(x.difSaida):'sem lançamentos'}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="pbody"><p class="note">Saída real maior que a prevista costuma ser o dia a dia,
    que não está cadastrado. É o principal buraco de informação do sistema.</p></div></div>
  </div>`;
}
window.setDashPer=v=>{ DASH_PER=v; render(); };
window.setDashCart=v=>{ DASH_CART=v; render(); };
window.setDashQuem=v=>{ DASH_QUEM=v; render(); };
window.setDashCat=v=>{ DASH_CAT=v; render(); };
window.limparDash=()=>{ DASH_PER='mes'; DASH_CART=''; DASH_QUEM=''; DASH_CAT=''; render(); };

/* =====================================================================
   LOG DE ATIVIDADES
   ===================================================================== */
let LOG_TAB='', LOG_ACAO='', LOG_QUEM='', LOG_PER='30', LOG_BUSCA='';

const NOME_TABELA={lancamentos:'Lançamentos',rendas:'Renda',fixas:'Contas fixas',
  beneficios:'Benefícios',cartoes:'Cartões',parcelamentos:'Parcelamentos',
  assinaturas:'Assinaturas',terceiros:'Terceiros',metas:'Metas',casa_itens:'Itens da casa',
  financiamentos:'Financiamentos',agenda:'Agenda',ciclos:'Ciclos de fatura',config:'Configuração',
  assinatura_excecoes:'Exceções de assinatura',faturas_fechadas:'Faturas fechadas',notas:'Notas',notas_salvas:'Notas salvas'};

function logFiltrado(){
  const lim = LOG_PER==='tudo' ? null
    : new Date(Date.now()-(+LOG_PER)*86400000).toISOString();
  const b=LOG_BUSCA.trim().toLowerCase();
  return D.auditoria.filter(a=>
    (!lim || a.quando>=lim) &&
    (!LOG_TAB  || a.tabela===LOG_TAB) &&
    (!LOG_ACAO || a.acao===LOG_ACAO) &&
    (!LOG_QUEM || (a.quem_nome||'')===LOG_QUEM) &&
    (!b || (String(a.rotulo||'')+' '+String(a.quem_nome||'')).toLowerCase().includes(b))
  ).sort((x,y)=>String(y.quando).localeCompare(String(x.quando)));
}

const LOG_UNDO_TABELAS=new Set(['rendas','fixas','beneficios','cartoes','parcelamentos','assinaturas',
  'assinatura_excecoes','lancamentos','terceiros','metas','casa_itens','financiamentos','agenda','config','notas','notas_salvas']);

function loginDispositivo(x){
  const ua=String(x.user_agent||'');
  const plat=x.plataforma||'';
  const nav=ua.includes('Edg/')?'Edge':ua.includes('Chrome/')?'Chrome':ua.includes('Firefox/')?'Firefox':ua.includes('Safari/')?'Safari':'Navegador';
  return [nav,plat].filter(Boolean).join(' · ');
}
function botaoDesfazerLog(a,ultimoPorRegistro){
  const k=a.tabela+'|'+a.registro_id;
  if(!LOG_UNDO_TABELAS.has(a.tabela) || ultimoPorRegistro.get(k)!==a.id) return '';
  return `<button class="btn alt sm log-undo" onclick="desfazerAtividade(${a.id})">↶ desfazer</button>`;
}
function painelLogins(quando,acessos){
  if(FALTANDO.includes('login_historico')) return `<div class="panel"><h2>Acessos ao Dueto</h2><div class="pbody"><p class="note">Histórico de login ainda não está habilitado.</p></div></div>`;
  if(!acessos.length) return `<div class="panel"><h2>Acessos ao Dueto <small>logins explícitos com e-mail e senha</small></h2><div class="pbody"><p class="note">Nenhum login foi registrado desde que o histórico foi ativado.</p></div></div>`;
  return `<div class="panel"><h2>Acessos ao Dueto <small>logins explícitos com e-mail e senha</small></h2><div class="tw"><table><thead><tr><th>Quando</th><th>Quem</th><th>Dispositivo</th><th>Método</th></tr></thead><tbody>
    ${acessos.slice(0,50).map(x=>`<tr><td class="mono">${quando(x.quando)}</td><td>${esc(x.nome||'—')}</td><td>${esc(loginDispositivo(x)||'—')}</td><td><span class="tag t-g">${x.metodo==='conta_criada'?'criação de conta':'senha'}</span></td></tr>`).join('')}
  </tbody></table></div></div>`;
}
function vLog(){
  if(FALTANDO.includes('auditoria'))
    return head('Atividade','O histórico de alterações não está habilitado neste app.');

  const L=logFiltrado();
  const todos=D.auditoria;
  const pessoas=[...new Set(todos.map(a=>a.quem_nome).filter(Boolean))];
  const tabelas=[...new Set(todos.map(a=>a.tabela))].sort();
  const hoje7=new Date(Date.now()-7*86400000).toISOString();
  const semana=todos.filter(a=>a.quando>=hoje7);
  const exclusoes=L.filter(a=>a.acao==='excluiu');
  const acessos=(D.login_historico||[]).slice().sort((a,b)=>String(b.quando).localeCompare(String(a.quando)));
  const ultimoPorRegistro=new Map();
  todos.slice().sort((a,b)=>String(b.quando).localeCompare(String(a.quando))||(+b.id)-(+a.id))
    .forEach(a=>{const k=a.tabela+'|'+a.registro_id;if(!ultimoPorRegistro.has(k))ultimoPorRegistro.set(k,a.id);});

  const quando=x=>{
    const d=new Date(x), ag=new Date(), dif=(ag-d)/1000;
    if(dif<60) return 'agora';
    if(dif<3600) return Math.floor(dif/60)+' min atrás';
    if(dif<86400) return Math.floor(dif/3600)+'h atrás';
    if(dif<172800) return 'ontem, '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
    return String(d.getDate()).padStart(2,'0')+'/'+String(d.getMonth()+1).padStart(2,'0')+
           ' às '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  };
  const cor={criou:'t-ok',editou:'t-i',excluiu:'t-no'};
  const verbo={criou:'criou',editou:'editou',excluiu:'excluiu'};
  const fmt=v=>{
    if(v===null||v===undefined||v==='') return '—';
    if(typeof v==='boolean') return v?'sim':'não';
    if(typeof v==='number') return BRL(v);
    if(/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.split('-').reverse().join('/');
    if(/^-?\d+(\.\d+)?$/.test(v)) return BRL(+v);
    return esc(String(v));
  };

  return head('Atividade','Tudo que foi criado, editado ou excluído — por vocês ou por script.')
  +`<div class="kpis">
    ${kpi('Nesta semana',semana.length+'',semana.length===1?'alteração':'alterações')}
    ${kpi('Exclusões no período',exclusoes.length+'','',exclusoes.length?'amb':'')}
    ${kpi('Registros no log',todos.length+'',todos.length>=400?'mostrando os 400 mais recentes':'')}
    ${kpi('Acessos registrados',acessos.length+'',acessos.length?'último: '+quando(acessos[0].quando):'nenhum ainda')}
    ${kpi('Mostrando agora',L.length+'','com os filtros aplicados')}
  </div>

  <div class="filtros">
    <div class="fld"><label>Período</label>
      <select onchange="setLog('per',this.value)">
        ${[['1','Hoje'],['7','Últimos 7 dias'],['30','Últimos 30 dias'],
           ['90','Últimos 90 dias'],['tudo','Tudo']].map(([v,l])=>
          `<option value="${v}" ${LOG_PER===v?'selected':''}>${l}</option>`).join('')}
      </select></div>
    <div class="fld"><label>Onde</label>
      <select onchange="setLog('tab',this.value)">
        <option value="">Tudo</option>
        ${tabelas.map(t=>`<option value="${t}" ${LOG_TAB===t?'selected':''}>${NOME_TABELA[t]||t}</option>`).join('')}
      </select></div>
    <div class="fld"><label>O que aconteceu</label>
      <select onchange="setLog('acao',this.value)">
        <option value="">Tudo</option>
        ${['criou','editou','excluiu'].map(a=>
          `<option value="${a}" ${LOG_ACAO===a?'selected':''}>${a[0].toUpperCase()+a.slice(1)}</option>`).join('')}
      </select></div>
    <div class="fld"><label>Quem</label>
      <select onchange="setLog('quem',this.value)">
        <option value="">Todos</option>
        ${pessoas.map(p=>`<option ${LOG_QUEM===p?'selected':''}>${esc(p)}</option>`).join('')}
      </select></div>
    <div class="fld" style="min-width:180px"><label>Buscar</label>
      <input id="lg_b" value="${esc(LOG_BUSCA)}" placeholder="nome, descrição…"
        oninput="setLog('busca',this.value)"></div>
    ${(LOG_TAB||LOG_ACAO||LOG_QUEM||LOG_BUSCA||LOG_PER!=='30')
      ? `<button class="btn alt sm" onclick="limparLog()">limpar filtros</button>`:''}
  </div>

  ${exclusoes.length?`<div class="warn" style="margin-bottom:16px">
    <b>${exclusoes.length} ${exclusoes.length===1?'exclusão':'exclusões'} no período.</b>
    Se alguma não foi intencional, a aba <b>Cópias</b> permite voltar ao estado anterior.</div>`:''}

  <div class="panel"><h2>O que aconteceu <small>${L.length} ${L.length===1?'registro':'registros'}</small></h2>
  ${L.length?`<div class="tw"><table><thead><tr>
    <th style="width:130px">Quando</th><th style="width:96px">O quê</th>
    <th>Registro</th><th style="width:130px">Onde</th><th style="width:120px">Quem</th>
  </tr></thead><tbody>
  ${L.slice(0,150).map(a=>`<tr>
    <td class="mono" style="white-space:nowrap">${quando(a.quando)}</td>
    <td><span class="tag ${cor[a.acao]}">${verbo[a.acao]}</span></td>
    <td>${esc(a.rotulo||'—')}
      ${a.acao==='editou'&&a.campos&&a.campos.length
        ? `<details class="mini-det" style="margin-top:3px"><summary>
             <span class="note">${a.campos.length} ${a.campos.length===1?'campo mudou':'campos mudaram'}</span></summary>
             <div style="padding:6px 0">
               ${a.campos.map(c=>`<div class="dline">
                 <span class="note">${esc(c)}</span>
                 <span><span class="note" style="text-decoration:line-through">${fmt(a.antes?.[c])}</span>
                 &nbsp;→&nbsp;<b>${fmt(a.depois?.[c])}</b></span></div>`).join('')}
             </div></details>`
        : ''}
      ${a.acao==='excluiu'&&a.antes
        ? `<details class="mini-det" style="margin-top:3px"><summary>
             <span class="note">ver o que foi apagado</span></summary>
             <div style="padding:6px 0">
               ${Object.entries(a.antes).filter(([k,v])=>
                   !['id','grupo_id','criado_em','atualizado_em','criado_por'].includes(k) && v!==null && v!=='')
                 .map(([k,v])=>`<div class="dline"><span class="note">${esc(k)}</span>
                   <span>${fmt(v)}</span></div>`).join('')}
             </div></details>`
        : ''}</td>
    <td><span class="tag t-g">${NOME_TABELA[a.tabela]||a.tabela}</span></td>
    <td>${esc(a.quem_nome||'—')}${a.origem!=='app'?` <span class="tag t-w">${esc(a.origem)}</span>`:''}${botaoDesfazerLog(a,ultimoPorRegistro)}</td>
  </tr>`).join('')}
  </tbody></table></div>
  ${L.length>150?`<div class="pbody"><p class="note">Mostrando os 150 mais recentes de ${L.length}.
    Use os filtros para estreitar.</p></div>`:''}`
  :`<div class="pbody"><p class="note">Nada no período escolhido.</p></div>`}
  </div>

  ${painelLogins(quando,acessos)}

  <div class="panel"><h2>Como isso ajuda</h2><div class="pbody"><div class="dl">
    <div class="di"><b>O log vem do banco, não do app</b><p>Ele é escrito por gatilho, então
      registra também o que for alterado pelo SQL Editor ou por script. Nada passa despercebido.</p></div>
    <div class="di"><b>Guarda o antes e o depois</b><p>Numa edição, mostra exatamente quais campos
      mudaram e de que valor para qual. Numa exclusão, mostra o registro inteiro que foi apagado.</p></div>
    <div class="di"><b>Ninguém apaga o log</b><p>O app só consegue ler. Isso vale inclusive para
      vocês duas — é proposital, senão não serviria de prova.</p></div>
  </div></div></div>`;
}
window.setLog=(campo,v)=>{
  if(campo==='per') LOG_PER=v; else if(campo==='tab') LOG_TAB=v;
  else if(campo==='acao') LOG_ACAO=v; else if(campo==='quem') LOG_QUEM=v;
  else if(campo==='busca'){ LOG_BUSCA=v; }
  render();
  if(campo==='busca'){ const el=$('lg_b'); if(el){ el.focus(); el.setSelectionRange?.(v.length,v.length); } }
};
window.limparLog=()=>{ LOG_TAB=LOG_ACAO=LOG_QUEM=LOG_BUSCA=''; LOG_PER='30'; render(); };
window.desfazerAtividade=async id=>{
  if(DEMO_MODE) return toast('Modo demo: nada é alterado.',2600);
  const a=D.auditoria.find(x=>+x.id===+id);
  if(!a) return toast('Atividade não encontrada.',3000);
  if(!confirm('Desfazer esta alteração em '+(NOME_TABELA[a.tabela]||a.tabela)+'?')) return;
  const {error}=await sb.rpc('dueto_desfazer_auditoria',{p_audit_id:+id});
  if(error) return toast('Não consegui desfazer: '+error.message,6000);
  await carregarTudo(); render(); toast('Alteração desfeita e registrada no histórico.',4200);
};


/* =====================================================================
   FATURA — detalhe de um cartão num mês
   ===================================================================== */
let FAT_CART=null;

/* Move a parcela deste mês para o seguinte, empurrando as que vêm depois.
   É o que acontece quando o cartão pula uma fatura. */
window.pularMes=async(pid,k)=>{
  const p=D.parcelamentos.find(x=>x.id===pid); if(!p) return;
  if(faturaFechada(p.cartao||'',k)) return toast('Fatura fechada — histórico protegido');
  const meses=mesesDaParcela(p);
  if(!meses.includes(k)) return;
  const novos=meses.map(m=> m>=k ? addM(m,1) : m);
  if(await atualizar('parcelamentos',pid,{competencias:novos})){
    render(); toast(esc(p.descricao)+' passou para '+mLabel(addM(k,1)));
  }
};
/* Traz de volta: desfaz o pulo mais recente deste mês. */
window.voltarMes=async(pid,k)=>{
  const p=D.parcelamentos.find(x=>x.id===pid); if(!p) return;
  if(faturaFechada(p.cartao||'',k)) return toast('Fatura fechada — histórico protegido');
  const meses=mesesDaParcela(p);
  const novos=meses.map(m=> m>k ? addM(m,-1) : m);
  if(await atualizar('parcelamentos',pid,{competencias:novos})){
    render(); toast(esc(p.descricao)+' voltou para '+mLabel(k));
  }
};
window.setFatCart=v=>{ FAT_CART=v; render(); };
window.fatMes=d=>{ MREF=addM(MREF,+d||0); render(); };

/* Adiciona um ajuste pontual (cobrança extra ou estorno) na fatura de um
   cartão/mês. Cada um vira um lançamento próprio, categoria "Ajuste Fatura" —
   soma em cima do calculado, nunca substitui. Excluir é o delRow padrão. */
window.setAssinExcecao=async(id,k,val)=>{
  if(DEMO_MODE) return toast('Modo demo: nenhuma alteração é salva.',3000);
  if(faturaFechada(D.assinaturas.find(a=>a.id===id)?.cartao||'',k)) return toast('Fatura fechada — histórico protegido');
  const ex=D.assinatura_excecoes.find(x=>x.assinatura_id===id && x.competencia===k);
  if(val===''){
    if(ex && await remover('assinatura_excecoes',ex.id)){render();toast('Voltou ao cálculo automático');}
    return;
  }
  const vezes=Math.max(0,Math.min(6,+val||0));
  const linha={grupo_id:GRUPO,assinatura_id:id,competencia:k,vezes,atualizado_em:new Date().toISOString()};
  const {data,error}=await sb.from('assinatura_excecoes')
    .upsert(linha,{onConflict:'grupo_id,assinatura_id,competencia'}).select().single();
  if(error){toast('Erro ao salvar exceção: '+error.message,4200);return;}
  if(ex){const i=D.assinatura_excecoes.findIndex(x=>x.id===ex.id);D.assinatura_excecoes[i]=data;}
  else D.assinatura_excecoes.push(data);
  cacheSave();render();toast('Esta fatura vai usar '+vezes+'x para a assinatura');
};
window.salvarTotalBanco=async(nome,k)=>{
  if(faturaFechada(nome,k)) return toast('Fatura fechada — histórico protegido');
  const c=D.cartoes.find(x=>x.nome===nome);
  if(!c) return toast('Cartão não encontrado');
  const v=parseFloat($('fat_banco_total')?.value);
  if(!Number.isFinite(v) || v<0) return toast('Informe o total que aparece no banco');
  const ok=await atualizar('cartoes',c.id,{
    fatura_atual:+v.toFixed(2),
    fatura_competencia:k,
    fatura_atualizada_em:new Date().toISOString(),
    responsavel_fatura_atual:c.responsavel_fatura_atual==='Banco conferido'
      ? null : c.responsavel_fatura_atual
  });
  if(ok){ render(); toast('Total do banco salvo · '+BRL(v)+' passa a ser a verdade desta fatura'); }
};
window.limparTotalBanco=async(nome,k)=>{
  if(faturaFechada(nome,k)) return toast('Fatura fechada — histórico protegido');
  const c=D.cartoes.find(x=>x.nome===nome);
  if(!c || c.fatura_competencia!==k) return;
  const ok=await atualizar('cartoes',c.id,{
    fatura_atual:null,fatura_competencia:null,fatura_atualizada_em:null,responsavel_fatura_atual:null
  });
  if(ok){ render(); toast('Conferência removida — voltou para estimativa'); }
};

window.addAjusteFatura=async(nome,k)=>{
  if(faturaFechada(nome,k)) return toast('Fatura fechada — histórico protegido');
  const desc=$('fat_desc')?.value.trim();
  const tipo=$('fat_tipo')?.value;
  const v=parseFloat($('fat_valor')?.value);
  if(!v || v<=0) return toast('Informe o valor do ajuste');
  const n=desc || (tipo==='estorno'?'Estorno / desconto':'Cobrança extra');
  const ok=await inserir('lancamentos',{
    data:hoje(), descricao:n, competencia_fatura:k,
    categoria:'Ajuste Fatura', cartao:nome, tipo:tipo==='estorno'?'Entrada':'Saída',
    quem:'Casal', valor:v, status:'Confirmado', criado_por:USER?.id||null});
  if(ok){ render(); toast(n+' — '+BRL(v)+' adicionado na fatura da '+nome); }
};

function vFatura(){
  const ativos=D.cartoes.filter(c=>c.ativo);
  if(!ativos.length) return head('Fatura','Nenhum cartão cadastrado.');
  const c = ativos.find(x=>x.nome===FAT_CART) || ativos[0];
  const n = c.nome;
  const k = MREF;
  const comp = k;   /* v107: mês principal = mês em que a fatura vence/paga */
  const jan = janelaFatura(n,comp);
  const ciclo = cicloDe(n,comp);
  const real = faturaLancada(n,comp);
  const calc = faturaCalculada(n,comp);
  const valor = faturaCartao(n,comp);
  const snap = faturaFechada(n,comp);
  const bancoInformado = snap ? null : faturaBancoInformada(n,comp);

  const parcelas = snap ? (snap.composicao?.parcelas||[]) :
    D.parcelamentos.filter(p=>(p.cartao||'')===n && parcelaCaiEm(p,comp));
  const assinaturas = snap ? (snap.composicao?.assinaturas||[]).map(a=>({
      a:{id:a.id,descricao:a.descricao,valor:a.valor,dia:a.dia},vz:+a.vz,auto:+a.auto,
      ex:a.manual?{vezes:a.vz}:null
    })) : assinaturasDaFatura(n,comp);
  const terceiros = [
    ...(snap ? (snap.composicao?.terceiros||[]) :
      D.terceiros.filter(t=>t.cartao===n && t.competencia===mLabel(comp))),
    ...(snap ? (snap.composicao?.terceiros_diretos||[]) : terceirosDiretosFatura(n,comp))
  ];
  /* A lista tem que bater com a conta de "Sua parte": compras à vista (somam)
     e créditos no cartão (abatem). Ficam de fora o total declarado e os
     ajustes, que têm painel próprio, e o Reports, que é dinheiro protegido
     e ganhou lista separada — antes aparecia aqui como se fosse compra
     de vocês, e a lista não fechava com o valor usado. */
  const idsTerceirosDiretos=new Set(terceiros.filter(t=>t.origem==='avulso'||t.origem==='credito').map(t=>t.id));
  const avulsos = (snap ? (snap.composicao?.avulsos||[]) : itensAvistaFatura(n,comp)).filter(l=>!idsTerceirosDiretos.has(l.id));
  const reportsCart = snap ? (snap.composicao?.reports||[]) : reportsFatura(n,comp);
  const somaAvulsos = avulsos.reduce((s,l)=>s+(l.tipo==='Entrada'? -(+l.valor) : +l.valor),0);
  const somaReportsCart = reportsCart.reduce((s,l)=>s+ +l.valor,0);
  const somaParc = parcelas.reduce((s,p)=>s+ +p.valor_parcela,0);
  const somaAssin = assinaturas.reduce((s,x)=>s+(+x.a.valor)*x.vz,0);
  const somaTerc = terceiros.reduce((s,t)=>s+ +t.valor,0);
  /* Reports é dinheiro protegido — some no cartão de verdade (o banco não
     distingue), mas fica fora de "sua parte", igual terceiros. */
  const reportsNoCartao = reportsCart.filter(l=>l.tipo!=='Entrada');
  const somaReports = reportsNoCartao.reduce((s,l)=>s+ +l.valor,0);
  const conhecido = somaParc+somaAssin;
  const naoIdentificado = real ? real.valor-conhecido : null;
  const proximas = snap ? [] : D.parcelamentos.filter(p=>(p.cartao||'')===n && +p.restantes>0
    && !parcelaCaiEm(p,comp) && mesesDaParcela(p).some(m=>m>comp));

  /* O total modelado serve para explicar/projetar; o informado pelo banco,
     quando existe, é o número oficial usado no orçamento. */
  const totalModelado=resumoFatura(n,comp).modelado;
  const totalBanco=snap && snap.total_real!=null ? +snap.total_real
    : (bancoInformado!=null ? bancoInformado : totalModelado);
  const divergencia=bancoInformado!=null ? +(bancoInformado-totalModelado).toFixed(2) : null;
  const statusFat=snap?'Fechada':real?'Paga':(ciclo&&ciclo.fecha<hoje()?'Fechada':'Aberta');
  const proj6=Array.from({length:6},(_,i)=>addM(k,i)).map(m=>({
    k:m,sua:faturaCartao(n,m),total:totalVisualCartao(n,m),terc:terceirosCartaoMes(n,m),
    reports:reportsFatura(n,m).filter(l=>l.tipo!=='Entrada').reduce((s,l)=>s+ +l.valor,0)
  }));
  const terminando=D.parcelamentos.filter(p=>(p.cartao||'')===n && +p.restantes>0)
    .map(p=>({p,ms:mesesDaParcela(p)}))
    .filter(x=>x.ms.length && x.ms[x.ms.length-1]>=k && x.ms[x.ms.length-1]<=addM(k,5))
    .sort((a,b)=>a.ms[a.ms.length-1].localeCompare(b.ms[b.ms.length-1]));
  const alertasFat=[];
  if(divergencia!=null && Math.abs(divergencia)>=0.01) alertasFat.push({c:'warn',t:'Fatura não conciliada: '+BRL(divergencia),d:'Total do banco e composição não coincidem. Não trate a sobra como definitiva.'});
  if(naoIdentificado!=null && Math.abs(naoIdentificado)>0.01)
    alertasFat.push({c:'warn',t:'Há '+BRL(Math.abs(naoIdentificado))+' fora dos cadastros conhecidos',
      d:'Diferença entre o valor lançado e parcelas/assinaturas mapeadas.'});
  const fimAgora=terminando.filter(x=>x.ms[x.ms.length-1]===comp);
  if(fimAgora.length) alertasFat.push({c:'good',t:fimAgora.length+' parcelamento'+(fimAgora.length===1?' termina':'s terminam')+' nesta fatura',
    d:'Libera '+BRL(fimAgora.reduce((s,x)=>s+ +x.p.valor_parcela,0))+'/mês a partir da próxima.'});
  if(somaTerc>0) alertasFat.push({c:'info',t:BRL(somaTerc)+' desta fatura é de terceiros',
    d:'Está no total do banco, mas não entra na parte do casal.'});

  return head('Fatura','Sua parte primeiro; total do banco separado e projeção clara dos próximos meses.')
  +`<div class="v107-fatnav">
    <div class="v107-cardchips">
      ${ativos.map(x=>`<button class="v107-chip ${x.nome===n?'on':''}" onclick="setFatCart(${jsArg(x.nome)})">${esc(x.nome)}</button>`).join('')}
    </div>
    <div class="v107-monthnav">
      <button onclick="fatMes(-1)" aria-label="Mês anterior">‹</button>
      <b>${mLabel(k)}</b>
      <button onclick="fatMes(1)" aria-label="Próximo mês">›</button>
    </div>
  </div>

  <div class="v107-fat-hero">
    <div><span class="v107-over">Sua parte · ${mLabel(k)}</span>
      <strong>${BRL(valor)}</strong>
      <small>${real?'valor lançado/confirmado':'estimado pelos cadastros'}</small></div>
    <div class="v107-fat-side">
      <span>Total do banco <b>${BRL(totalBanco)}</b></span>
      <span>${bancoInformado!=null?'Conferido no banco':'Ainda estimado'}</span>
      <span>Terceiros <b>${BRL(somaTerc)}</b></span>
      <span>Reports <b>${BRL(somaReports)}</b></span>
    </div>
    <div class="v107-fat-status"><span class="tag ${statusFat==='Paga'?'t-ok':statusFat==='Fechada'?'t-w':'t-i'}">${statusFat}</span>
      ${ciclo?`<span>fecha ${dataCurta(ciclo.fecha)}</span><span>vence ${dataCurta(ciclo.vence)}</span>`:''}
    </div>
  </div>

  <div class="kpis">
    ${kpi('Sua parte da fatura',BRL(valor),bancoInformado!=null?'derivada do banco':(real?'confirmado':'estimado'),(bancoInformado!=null||real)?'pos':'amb')}
    ${kpi('Total real do cartão',BRL(totalBanco),bancoInformado!=null?'conferido no banco':'estimado pelo Dueto')}
    ${kpi('Terceiros',BRL(somaTerc),terceiros.length+' item'+(terceiros.length===1?'':'s'))}
    ${kpi('Parcelado comprometido',BRL(parcelas.reduce((s,p)=>s+(+p.valor_parcela)*mesesDaParcela(p).filter(m=>m>=comp).length,0)),'saldo das compras parceladas desta fatura')}
  </div>

  ${!snap?`<div class="panel" style="margin-bottom:16px"><h2>Conferir com o banco
    <small>o número do banco sempre vence a estimativa do Dueto</small></h2>
    <div class="pbody">
      <div class="form">
        <div class="fld"><label>Total que aparece no banco</label>
          <input id="fat_banco_total" type="number" step="0.01"
            value="${bancoInformado!=null?bancoInformado:''}" placeholder="0,00"></div>
        <div class="fld"><label>&nbsp;</label>
          <button class="btn" onclick="salvarTotalBanco(${jsArg(n)},'${comp}')">Usar valor do banco</button></div>
        ${bancoInformado!=null?`<div class="fld"><label>&nbsp;</label>
          <button class="btn alt" onclick="limparTotalBanco(${jsArg(n)},'${comp}')">Voltar para estimativa</button></div>`:''}
      </div>
      <div class="note" style="margin-top:10px">
        Dueto mapeou <b>${BRL(totalModelado)}</b>.
        ${bancoInformado!=null
          ? `Banco informa <b>${BRL(bancoInformado)}</b> · diferença para conciliar:
             <b>${divergencia===0?'R$ 0,00':(divergencia>0?'+':'−')+BRL(Math.abs(divergencia))}</b>.`
          : `Sem conferência, o total é mostrado como <b>estimativa</b>, nunca como valor real.`}
      </div>
    </div></div>`:''}

  ${alertasFat.length?`<div class="v107-alerts">${alertasFat.map(a=>`<div class="v107-alert ${a.c}"><b>${a.t}</b><span>${a.d}</span></div>`).join('')}</div>`:''}

  <div class="panel"><h2>Próximos 6 meses <small>sua parte em destaque · total do banco abaixo</small></h2>
    <div class="v107-forecast">
      ${proj6.map(x=>`<button class="v107-monthcard ${x.k===k?'on':''}" onclick="setMes('${x.k}')">
        <span>${mLabel(x.k)}</span><b>${BRL(x.sua)}</b><small>banco ${BRL(x.total)}</small>
      </button>`).join('')}
    </div>
    ${terminando.length?`<div class="v107-ending"><b>Parcelas que terminam nos próximos 6 meses</b>
      ${terminando.map(x=>{const fim=x.ms[x.ms.length-1],rest=x.ms.filter(m=>m>=k).length*(+x.p.valor_parcela);
        return `<span><strong>${esc(x.p.descricao)}</strong> · termina ${mLabel(fim)} · libera ${BRL(x.p.valor_parcela)}/mês · ainda comprometido ${BRL(rest)}</span>`;}).join('')}
    </div>`:''}
  </div>

  <div class="panel"><h2>Ajustes desta fatura <small>o BB muda a composição com mais frequência — some ou remova cobranças pontuais aqui, sem mexer em parcelas e assinaturas</small></h2>
  <div class="pbody">
    ${(()=>{
      const ajs=ajustesFatura(n,comp);
      if(!ajs.length) return `<p class="note" style="margin-bottom:12px">Nenhum ajuste neste mês — o total acima vem só do cálculo (parcelas + assinaturas).</p>`;
      return `<div class="tw" style="margin-bottom:12px"><table><thead><tr>
        <th>O que é</th><th class="r">Valor</th><th></th></tr></thead><tbody>
        ${ajs.map(l=>`<tr><td>${esc(l.descricao)}
          <span class="tag ${l.tipo==='Entrada'?'t-ok':'t-w'}">${l.tipo==='Entrada'?'estorno':'cobrança extra'}</span>
          ${ajusteConta(l,real)?'':'<span class="tag t-g" title="Já estava no valor quando você marcou a fatura como paga no Painel">já no valor pago</span>'}</td>
          <td class="r" style="color:${l.tipo==='Entrada'?'var(--pos)':'var(--neg)'}">
            ${l.tipo==='Entrada'?'−':'+'} ${BRL(l.valor)}</td>
          <td class="r"><button class="btn dgr" onclick="delRow('lancamentos','${l.id}')">excluir</button></td></tr>`).join('')}
        </tbody><tfoot><tr><td>${real&&real.foto?'Somando por cima do valor pago':'Total dos ajustes'}</td><td class="r"><b>${BRL(somaAjustesFatura(n,comp,real))}</b></td><td></td></tr></tfoot>
      </table></div>`;
    })()}
    <div class="form">
      <div class="fld" style="grid-column:span 2"><label>O que é</label>
        <input id="fat_desc" placeholder="Ex.: Compra que a loja não avisou, ou devolução"></div>
      <div class="fld"><label>Tipo</label><select id="fat_tipo">
        <option value="cobranca">Cobrança extra</option>
        <option value="estorno">Estorno / desconto</option></select></div>
      <div class="fld"><label>Valor</label><input type="number" step="0.01" id="fat_valor" placeholder="0,00"></div>
      <div class="fld"><label>&nbsp;</label>
        <button class="btn" onclick="addAjusteFatura(${jsArg(n)},'${comp}')">Adicionar</button></div>
    </div>
  </div></div>

  ${ciclo?`<div class="info" style="margin-bottom:16px">
    Ciclo de <b>${jan?jan.ini.split('-').reverse().slice(0,2).join('/'):'?'}</b>
    a <b>${ciclo.fecha.split('-').reverse().slice(0,2).join('/')}</b>,
    vence em <b>${ciclo.vence.split('-').reverse().slice(0,2).join('/')}</b>.
    ${ciclo.inferido?' <span class="tag t-w">data inferida</span>':''}
    ${venceNoDia1(n)?' Como vence no dia 1, é paga com a sobra do último dia do mês anterior.':''}
  </div>`:`<div class="warn" style="margin-bottom:16px">
    Sem ciclo cadastrado para ${mLabel(comp)}. O app assume uma cobrança por assinatura.
    Cadastre em <b>Cadastros → Ciclos de fatura</b> para acertar.</div>`}

  <div class="panel"><h2>Parcelamentos <small>${BRL(somaParc)} nesta fatura</small></h2>
  ${parcelas.length?`<div class="tw"><table><thead><tr><th>Compra</th>
    <th class="c">Parcela</th><th>Termina</th><th class="r">Valor</th><th class="r">Ainda comprometido</th><th></th>
  </tr></thead><tbody>
  ${parcelas.map(p=>{
    const ms=mesesDaParcela(p), qual=ms.indexOf(comp)+1, total=+p.total_parcelas||ms.length;
    const jaPagas=Math.max(0,total-(+p.restantes||ms.length)), fim=ms[ms.length-1]||comp;
    const restante=ms.filter(m=>m>=comp).length*(+p.valor_parcela);
    return `<tr><td><b>${esc(p.descricao)}</b>
      ${fim===comp?' <span class="tag t-ok">última</span>':''}</td>
      <td class="c">${jaPagas+qual} de ${total}</td>
      <td><b>${mLabel(fim)}</b><span class="note" style="display:block">libera ${BRL(p.valor_parcela)}/mês depois</span></td>
      <td class="r">${BRL(p.valor_parcela)}</td>
      <td class="r"><b>${BRL(restante)}</b></td>
      <td class="r">${snap?'':`<button class="btn alt sm" onclick="pularMes('${p.id}','${comp}')">não caiu aqui →</button>`}</td></tr>`;
  }).join('')}
  </tbody></table></div>
  <div class="pbody"><p class="note">O término usa as competências reais cadastradas — inclusive quando o BB pula um mês.</p></div>`
  :'<div class="pbody"><p class="note">Nenhuma parcela neste ciclo.</p></div>'}
  </div>

  ${proximas.length?`<div class="panel"><h2>Parcelas que caem depois
    <small>não entram nesta fatura</small></h2>
    <div class="tw"><table><thead><tr><th>Compra</th><th class="r">Valor</th>
      <th>Próximo mês</th><th></th></tr></thead><tbody>
    ${proximas.map(p=>{
      const prox=mesesDaParcela(p).filter(m=>m>comp)[0];
      return `<tr><td>${esc(p.descricao)}</td><td class="r">${BRL(p.valor_parcela)}</td>
      <td>${mLabel(prox)}</td>
      <td class="r"><button class="btn alt sm" onclick="voltarMes('${p.id}','${comp}')"
        title="Na verdade esta parcela caiu nesta fatura">caiu aqui ←</button></td></tr>`;}).join('')}
    </tbody></table></div>
    <div class="pbody"><p class="note">Se alguma dessas apareceu nesta fatura, clique em
    <b>caiu aqui</b> para trazê-la de volta.</p></div></div>`:''}

  <div class="panel"><h2>Assinaturas <small>${BRL(somaAssin)}</small></h2>
  ${assinaturas.length?`<div class="tw"><table><thead><tr><th>Assinatura</th>
    <th class="c">Dia da cobrança</th><th class="c">Vezes no ciclo</th><th class="c">Banco cobrou</th><th class="r">Valor</th>
  </tr></thead><tbody>
  ${assinaturas.map(x=>`<tr><td>${esc(x.a.descricao)}</td>
    <td class="c">${x.a.dia||'—'}</td>
    <td class="c">${x.vz>1?`<span class="tag t-no">${x.vz}x</span>`:x.vz}</td>
    <td class="c">${snap?'—':`<select style="padding:3px 5px" onchange="setAssinExcecao(\'${x.a.id}\',\'${comp}\',this.value)">
      <option value="" ${!x.ex?'selected':''}>auto (${x.auto}x)</option>
      ${[0,1,2,3].map(v=>`<option value="${v}" ${x.ex&&+x.ex.vezes===v?'selected':''}>${v}x</option>`).join('')}
    </select>`}</td>
    <td class="r">${BRL((+x.a.valor)*x.vz)}${x.vz>1?
      `<span class="note" style="display:block">${BRL(x.a.valor)} cada</span>`:''}</td></tr>`).join('')}
  </tbody></table></div>`
  :'<div class="pbody"><p class="note">Nenhuma assinatura neste cartão.</p></div>'}
  </div>

  ${terceiros.length?`<div class="panel"><h2>De terceiros <small>${BRL(somaTerc)}</small></h2>
    <div class="tw"><table><thead><tr><th>Quem</th><th>O que é</th><th class="r">Valor</th>
    </tr></thead><tbody>
    ${terceiros.map(t=>`<tr><td><b>${esc(t.pessoa)}</b></td><td>${esc(t.descricao)}</td>
      <td class="r">${BRL(t.valor)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="pbody"><p class="note">Está na fatura mas não é gasto de vocês.</p></div></div>`:''}

  ${reportsCart.length?`<div class="panel"><h2>Pago com Reports <small>${BRL(somaReportsCart)}</small></h2>
    <div class="tw"><table><thead><tr><th>Data</th><th>O que é</th><th class="r">Valor</th>
    </tr></thead><tbody>
    ${reportsCart.map(l=>`<tr><td class="mono">${String(l.data).split('-').reverse().join('/')}</td>
      <td>${esc(l.descricao)}</td><td class="r">${BRL(l.valor)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="pbody"><p class="note">Está na fatura e sai do dinheiro já guardado no Reports —
    não é gasto do casal, por isso fica fora de "Sua parte".</p></div></div>`:''}

  <div class="panel"><h2>Compras à vista <small>o que você gastou direto no cartão, sem parcelar — lançado pela tela de Lançamentos normal</small></h2>
  <div class="pbody">
    ${avulsos.length?`<div class="tw"><table><thead><tr><th>Data</th><th>Descrição</th>
      <th class="r">Valor</th><th></th></tr></thead><tbody>
    ${avulsos.map(l=>`<tr><td class="mono">${String(l.data).split('-').reverse().join('/')}</td>
      <td>${esc(l.descricao)}${l.tipo==='Entrada'?' <span class="tag t-ok">crédito</span>':''}</td>
      <td class="r" style="color:${l.tipo==='Entrada'?'var(--pos)':'inherit'}">${
        l.tipo==='Entrada'?'− ':''}${BRL(l.valor)}</td>
      <td class="r"><button class="btn dgr" onclick="delRow('lancamentos','${l.id}')">excluir</button></td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="2">Entra em "Sua parte"</td>
      <td class="r"><b>${BRL(somaAvulsos)}</b></td><td></td></tr></tfoot></table></div>`
    :`<p class="note">Nenhuma compra à vista lançada neste mês — normal se você só lança o
    essencial, mas também pode ser a causa da diferença em "Compras do dia a dia" ali em cima.
    Pra lançar uma, use o Lançamentos normal, categoria "Compras", escolhendo este cartão — ela aparece aqui sozinha.</p>`}
  </div></div>

  <div class="panel"><h2>Fechando a conta</h2>
  <div class="tw"><table class="mini"><tbody>
    <tr><td>Parcelamentos</td><td class="r">${BRL(somaParc)}</td></tr>
    <tr><td>Assinaturas</td><td class="r">${BRL(somaAssin)}</td></tr>
    <tr><td><b>O app conhece</b></td><td class="r"><b>${BRL(conhecido)}</b></td></tr>
    ${real?`<tr><td>Valor lançado por você</td><td class="r"><b>${BRL(real.valor)}</b></td></tr>
      <tr><td class="note">Diferença — compras do dia a dia, encargos</td>
        <td class="r note" style="color:${naoIdentificado>0?'var(--neg)':'var(--pos)'}">${
          (naoIdentificado>0?'+':'')+BRL(naoIdentificado)}</td></tr>`
    :`<tr><td class="note">Ainda não lançada: o app usa a estimativa</td>
        <td class="r note">${BRL(calc)}</td></tr>`}
    <tr style="border-top:2px solid var(--rule)"><td><b>Sua parte</b></td>
      <td class="r"><b style="font-size:16px">${BRL(valor)}</b></td></tr>
    ${somaTerc>0?`<tr><td class="note">+ De terceiros (${esc(terceiros.map(t=>t.pessoa).filter((v,i,a)=>a.indexOf(v)===i).join(', '))})</td>
      <td class="r note">${BRL(somaTerc)}</td></tr>`:''}
    ${somaReports>0?`<tr><td class="note">+ Pago com Reports (protegido)</td>
      <td class="r note">${BRL(somaReports)}</td></tr>`:''}
    ${(somaTerc>0||somaReports>0)?`<tr style="border-top:1px solid var(--rule)"><td><b>Total real do cartão</b></td>
      <td class="r"><b style="font-size:16px;color:var(--amber)">${BRL(valor+somaTerc+somaReports)}</b></td></tr>`:''}
  </tbody></table></div>
  <div class="pbody"><p class="note">"Sua parte" é o que conta pro orçamento de vocês. "Total real do
  cartão" é o que o banco cobra — inclui terceiros e Reports, e é essa linha que deve bater com o extrato. Para
  corrigir a composição, use os ajustes acima ou os cadastros.</p></div>
  </div>`;
}

/* =====================================================================
   SHELL E INICIALIZAÇÃO
   ===================================================================== */

/* =====================================================================
   BLOCO DE NOTAS — lista que soma sozinha + calculadora ao lado
   Rascunho do casal: não entra em orçamento, fatura, Painel nem Projeção.
   "conta" guarda o que foi digitado (2x18,50); o valor é recalculado dela.
   ===================================================================== */
/* Motor de conta, sem eval: vírgula decimal, ponto de milhar opcional,
   + - * / x × ÷ e parênteses. Devolve null se a conta não fecha. */
function notaNumero(s){
  if(s.includes(',')) s=s.replace(/\./g,'').replace(',','.');
  else if(/^\d{1,3}(\.\d{3})+$/.test(s)) s=s.replace(/\./g,'');
  const n=Number(s); return Number.isFinite(n)?n:NaN;
}
function notaCalcular(txt){
  const t=String(txt||'').replace(/×|x|X/g,'*').replace(/÷/g,'/').replace(/−|–/g,'-');
  const tk=[]; let i=0;
  while(i<t.length){
    const c=t[i];
    if(c===' '){i++;continue;}
    if('+-*/()'.includes(c)){tk.push(c);i++;continue;}
    const m=t.slice(i).match(/^[\d.,]+/);
    if(!m) return null;
    const n=notaNumero(m[0]); if(isNaN(n)) return null;
    tk.push(n); i+=m[0].length;
  }
  if(!tk.length) return null;
  let p=0;
  const expr=()=>{let v=termo(); while(tk[p]==='+'||tk[p]==='-'){const o=tk[p++],r=termo(); v=o==='+'?v+r:v-r;} return v;};
  const termo=()=>{let v=fator(); while(tk[p]==='*'||tk[p]==='/'){const o=tk[p++],r=fator(); v=o==='*'?v*r:v/r;} return v;};
  const fator=()=>{const x=tk[p];
    if(x==='-'){p++;return -fator();} if(x==='+'){p++;return fator();}
    if(x==='('){p++;const v=expr(); if(tk[p]!==')') throw 0; p++; return v;}
    if(typeof x==='number'){p++;return x;} throw 0;};
  try{const v=expr(); if(p!==tk.length||!Number.isFinite(v)) return null; return Math.round(v*100)/100;}
  catch(e){return null;}
}
const notaTexto = v => String(v).replace('.',',');

let NOTA_PEND={};      // o que foi digitado e ainda não voltou do banco: {id:{descricao,conta}}
let NOTA_TIMER={};     // salvamento automático por linha
let NOTA_CALC='';      // o que está na calculadora
let NOTA_FOCO=null;    // campo pra focar depois do próximo desenho
let NOTA_OBS='';       // observação do rascunho antes de virar uma nota salva
let NOTA_TITULO='';    // título opcional da próxima nota salva
let NOTA_PASTA='Geral', NOTA_ETIQUETAS='', NOTA_FONTE='padrao';
let NOTA_BUSCA='', NOTA_PASTA_FILTRO='Todas';

function notaLinhas(){
  return D.notas.map(n=>({...n, ...(NOTA_PEND[n.id]||{})}))
    .sort((a,b)=>(a.ordem-b.ordem)||String(a.criado_em).localeCompare(String(b.criado_em)));
}
function notaTotal(){
  return Math.round(notaLinhas().reduce((s,n)=>s+(n.tipo==='check'?0:(notaCalcular(n.conta)||0)),0)*100)/100;
}
function notaCelula(n){
  const v=notaCalcular(n.conta);
  if(v===null) return n.conta.trim()?`<span class="neg" title="Conta incompleta">?</span>`:'';
  return `<button type="button" onclick="notaLevar('${n.id}')" title="Levar para a calculadora"
    ${v<0?'class="neg"':''}>${BRL(v)}</button>`;
}
function notaVisor(){
  const c=$('nt_conta'), r=$('nt_res'); if(!c||!r) return;
  c.textContent=NOTA_CALC;
  const v=notaCalcular(NOTA_CALC);
  r.textContent = NOTA_CALC==='' ? '0' : (v===null ? '…'
    : v.toLocaleString('pt-BR',Number.isInteger(v)?{maximumFractionDigits:0}:{minimumFractionDigits:2,maximumFractionDigits:2}));
}

function notaDataSalva(x){
  try{return new Date(x).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});}
  catch(e){return String(x||'');}
}
function notaSalvas(){
  return notaFiltrar(D.notas_salvas||[],NOTA_BUSCA,NOTA_PASTA_FILTRO);
}

function notaBarra(id){
  const itens=[
    ['negrito','B','Negrito'],['italico','I','Itálico'],
    ['riscado','S̶','Texto riscado'],['sublinhado','U̲','Sublinhar'],
    ['titulo','H1','Título'],['subtitulo','H2','Subtítulo'],
    ['manuscrita','Aa','Letra manuscrita'],['mono','01','Monoespaçada'],
    ['rosa','●','Rosa'],['lavanda','●','Lavanda'],['verde','●','Verde']
  ];
  return `<div class="nt-rich-tools" role="toolbar" aria-label="Formatar texto">
    ${itens.map(([acao,rotulo,titulo])=>`<button type="button"
      class="nt-rich-${acao}" title="${titulo}" aria-label="${titulo}"
      onclick="notaFormatar(${jsArg(id)},'${acao}')">${rotulo}</button>`).join('')}
    </div>`;
}
function notaPrevia(id,conteudo,fonte){
  return `<div class="nt-rich-preview" id="nt_prev_${esc(id)}">
    <small>Prévia formatada</small>${notaRenderRich(conteudo,fonte)}
  </div>`;
}
function notaFonteSelect(valor,altera){
  return `<select aria-label="Fonte do texto" onchange="${altera}">
    <option value="padrao" ${valor==='padrao'?'selected':''}>Fonte padrão</option>
    <option value="manuscrita" ${valor==='manuscrita'?'selected':''}>Manuscrita</option>
    <option value="mono" ${valor==='mono'?'selected':''}>Monoespaçada</option>
  </select>`;
}
function notaAnexosHTML(n){
  const anexos=(D.notas_anexos||[]).filter(a=>a.nota_id===n.id);
  return `<section class="nt-anexos" aria-label="Anexos da nota">
    <div class="nt-anexos-top"><b>Anexos (${anexos.length})</b>
      <label class="btn alt sm" for="nt_file_${n.id}">📎 Anexar fotos ou PDF</label>
      <input type="file" id="nt_file_${n.id}" hidden multiple
        accept="image/jpeg,image/png,image/webp,application/pdf"
        onchange="notaAnexar(${jsArg(n.id)},this.files)">
    </div>
    <span class="nt-upload-info">Arquivos JPG, PNG, WebP ou PDF até 10 MB cada. Visíveis apenas ao seu grupo.</span>
    <div class="nt-upload-status" id="nt_upload_${n.id}" aria-live="polite"></div>
    <div class="nt-arquivos">${anexos.map(a=>`<div class="nt-arquivo">
      <span>${a.mime==='application/pdf'?'📄':'🖼️'}</span>
      <button type="button" class="nt-arqname" onclick="notaAbrirAnexo(${jsArg(a.id)})">${esc(a.nome)}</button>
      <small>${(Number(a.tamanho)/1048576).toFixed(1)} MB</small>
      <button class="nt-arqremove" type="button" aria-label="Excluir anexo"
        onclick="notaRemoverAnexo(${jsArg(a.id)})">×</button>
    </div>`).join('')}</div>
  </section>`;
}

function vNotas(){
  const cab=head('Bloco de notas','Valores, anotações e checklists no mesmo lugar. Tudo editável e fora do orçamento.');
  if(FALTANDO.includes('notas'))
    return cab+`<div class="warn">Esta aba precisa da tabela de notas. Rode <b>migracao-notas.sql</b> no Supabase e recarregue.</div>`;
  const ls=notaLinhas(), tot=notaTotal(), salvas=notaSalvas();
  const todas=D.notas_salvas||[];
  const pastas=['Todas',...[...new Set(todas.map(n=>n.pasta||'Geral'))].sort()];
  const teclas=[['C','fn'],['⌫','fn'],['÷','op'],['×','op'],['7'],['8'],['9'],['−','op'],
    ['4'],['5'],['6'],['+','op'],['1'],['2'],['3'],['=','eq'],['0'],[','],['( )','fn'],['Usar na lista','anota']];
  return cab+`<div class="nt-grid">
    <div class="panel"><h2>Lista <small>${ls.length?ls.length+(ls.length>1?' linhas':' linha'):'vazia'}</small></h2><div class="pbody">
      ${ls.length?`<div class="nt-itens">${ls.map(n=>n.tipo==='check'
        ? `<div class="nt-checkitem ${n.concluido?'done':''}">
            <input class="nt-box" type="checkbox" ${n.concluido?'checked':''}
              onchange="notaCheck('${n.id}',this.checked)" aria-label="Marcar item">
            <input class="nt-nm nt-checktext" id="nt_d_${n.id}" value="${esc(n.descricao)}"
              placeholder="Item do checklist" aria-label="Item do checklist"
              oninput="notaDigitar('${n.id}','descricao',this.value)" onchange="notaSalvar('${n.id}')">
            <span class="nt-checkstate">${n.concluido?'feito':'pendente'}</span>
            <span class="nt-d"><button class="btn dgr" onclick="notaApagar('${n.id}')" aria-label="Apagar item">×</button></span>
          </div>`
        : `<div class="nt-item">
            <input class="nt-nm" id="nt_d_${n.id}" value="${esc(n.descricao)}" placeholder="O quê" aria-label="Descrição"
              oninput="notaDigitar('${n.id}','descricao',this.value)" onchange="notaSalvar('${n.id}')"
              onkeydown="if(event.key==='Enter'){event.preventDefault();document.getElementById('nt_c_${n.id}').focus();}">
            <input class="nt-v" id="nt_c_${n.id}" value="${esc(n.conta)}" placeholder="0,00" aria-label="Valor ou conta"
              autocomplete="off" spellcheck="false"
              oninput="notaDigitar('${n.id}','conta',this.value)" onchange="notaSalvar('${n.id}')"
              onkeydown="if(event.key==='Enter'){event.preventDefault();notaProxima('${n.id}');}">
            <span class="nt-r" id="nt_r_${n.id}">${notaCelula(n)}</span>
            <span class="nt-d"><button class="btn dgr" onclick="notaApagar('${n.id}')" aria-label="Apagar linha">×</button></span>
          </div>`).join('')}</div>`
      :`<p class="note" style="padding:4px 0 10px">Nada anotado ainda. Adicione uma linha ou faça uma conta e toque em <b>Usar na lista</b>.</p>`}
      <div class="rowbar" style="margin:12px 0 0">
        <button class="btn alt sm" onclick="notaNova('valor')">＋ Valor</button>
        <button class="btn alt sm" onclick="notaNova('check')">☑ Checklist</button>
        ${ls.length?`<button class="btn dgr" onclick="notaLimpar()">Limpar lista</button>`:''}
      </div>
      <div class="nt-total"><span>Total</span><b id="nt_total" class="${tot<0?'neg':''}">${BRL(tot)}</b></div>

      <div class="nt-savebox">
        <label for="nt_titulo">Título da nota</label>
        <input id="nt_titulo" value="${esc(NOTA_TITULO)}" placeholder="Ex.: Contas antes das férias"
          oninput="notaTitulo(this.value)" style="width:100%;margin-bottom:10px">
        <div class="nt-organizar">
          <div><label for="nt_pasta">Pasta</label>
            <input id="nt_pasta" value="${esc(NOTA_PASTA)}" placeholder="Geral"
              oninput="notaMetaRascunho('pasta',this.value)" list="nt_pastas_sug"></div>
          <div><label for="nt_tags">Etiquetas (separe por vírgula)</label>
            <input id="nt_tags" value="${esc(NOTA_ETIQUETAS)}" placeholder="casa, viagem, urgente"
              oninput="notaMetaRascunho('etiquetas',this.value)"></div>
          <div><label>Fonte</label>
            ${notaFonteSelect(NOTA_FONTE,"notaMetaRascunho('fonte',this.value);notaAtualizarPrevia('nt_obs')")}</div>
        </div>
        <datalist id="nt_pastas_sug">${pastas.filter(p=>p!=='Todas').map(p=>`<option value="${esc(p)}">`).join('')}</datalist>
        <label for="nt_obs">Texto e observações</label>
        ${notaBarra('nt_obs')}
        <textarea id="nt_obs" rows="5" placeholder="Escreva sua nota. Selecione um trecho e use a barra para formatar."
          oninput="notaObs(this.value);notaAtualizarPrevia('nt_obs')">${esc(NOTA_OBS)}</textarea>
        ${notaPrevia('nt_obs',NOTA_OBS,NOTA_FONTE)}
        <div class="nt-saveactions">
          <span class="note">A lista salva automaticamente. Este botão guarda uma <b>nota independente</b> com texto e listas; você poderá anexar arquivos depois.</span>
          <button class="btn" onclick="notaSalvarBloco()">Salvar esta nota</button>
        </div>
      </div>

      <p class="note" style="margin-top:8px">No valor dá pra digitar a conta direto: <b>2x18,50</b>, <b>150-10</b>, <b>(80+40)/2</b>.</p>
    </div></div>
    <div class="panel"><h2>Calculadora</h2><div class="pbody">
      <div class="nt-visor"><div class="nt-conta" id="nt_conta"></div><div class="nt-res" id="nt_res">0</div></div>
      <div class="nt-teclas">${teclas.map(([t,c])=>`<button type="button" class="nt-tk ${c||''}" onclick="notaTecla('${t}')">${t}</button>`).join('')}</div>
      <p class="note" style="margin-top:10px">Toque num valor da lista para trazer ele para cá. No computador, você também pode digitar direto pelo teclado ou teclado numérico; <b>Enter</b> calcula.</p>
    </div></div>
  </div>
  ${FALTANDO.includes('notas_salvas')
    ? `<div class="warn">Para guardar cópias fechadas das notas, rode <b>migracao-notas-salvas.sql</b>.</div>`
    : `<div class="panel nt-salvas"><h2>Notas salvas <small>${salvas.length} de ${todas.length}</small></h2>
       <div class="pbody">
       <div class="nt-busca">
         <div><label for="nt_busca">Buscar notas, textos e etiquetas</label>
           <input id="nt_busca" placeholder="Buscar..." value="${esc(NOTA_BUSCA)}"
             oninput="notasSetBusca(this.value)"></div>
         <div><label for="nt_filtrar_pasta">Filtrar pasta</label>
           <select id="nt_filtrar_pasta" onchange="notasFiltrarPasta(this.value)">
             ${pastas.map(p=>`<option ${p===NOTA_PASTA_FILTRO?'selected':''}>${esc(p)}</option>`).join('')}
           </select></div>
       </div>
       ${salvas.length ? salvas.map(n=>{
          const linhas=notaSalvaLinhas(n);
          const feitas=linhas.filter(l=>l.tipo==='check'&&l.concluido).length;
          const checks=linhas.filter(l=>l.tipo==='check').length;
          return `<details class="nt-salva" data-nota-id="${n.id}">
            <summary>
              <span><b>${esc(n.titulo||'Nota salva')}</b><small>${notaDataSalva(n.criado_em)} · ${linhas.length} item${linhas.length===1?'':'s'}${checks?' · '+feitas+'/'+checks+' marcados':''}</small></span>
              <strong>${BRL(notaSalvaTotal(linhas))}</strong>
            </summary>
            <div class="nt-salva-corpo">
              <div class="nt-note-headrow">
                <button type="button" class="nt-pin ${n.fixada?'on':''}"
                  onclick="notaFixar('${n.id}')" title="Fixar ou desafixar esta nota">
                  ${n.fixada?'📌 Fixada':'📍 Fixar nota'}</button>
              </div>
              <div class="nt-notemeta">
                <span>📁 ${esc(n.pasta||'Geral')}</span>
                ${(n.etiquetas||[]).map(t=>`<span>#${esc(t)}</span>`).join('')}
              </div>
              <div class="nt-salva-editor">
                <label>Título</label>
                <input value="${esc(n.titulo||'')}" placeholder="Título"
                  onchange="notaSalvaCampo('${n.id}','titulo',this.value)">
                <div class="nt-organizar">
                  <div><label>Pasta</label><input value="${esc(n.pasta||'Geral')}"
                    onchange="notaSalvaCampo('${n.id}','pasta',this.value)"></div>
                  <div><label>Etiquetas</label><input value="${esc((n.etiquetas||[]).join(', '))}"
                    onchange="notaSalvaCampo('${n.id}','etiquetas',this.value)"></div>
                  <div><label>Fonte</label>
                    ${notaFonteSelect(n.fonte||'padrao',`notaSalvaCampo('${n.id}','fonte',this.value)`)}</div>
                </div>
                <label>Texto e observações</label>
                ${notaBarra('nt_sobs_'+n.id)}
                <textarea id="nt_sobs_${n.id}" rows="5" placeholder="Texto livre da nota"
                  oninput="notaAtualizarPrevia('nt_sobs_${n.id}')"
                  onchange="notaSalvaCampo('${n.id}','observacao',this.value)">${esc(n.observacao||'')}</textarea>
                ${notaPrevia('nt_sobs_'+n.id,n.observacao||'',n.fonte||'padrao')}
              </div>
              <div class="nt-salva-linhas nt-salva-editaveis">
                ${linhas.map((l,i)=>l.tipo==='check'
                  ? `<div class="nt-saved-check ${l.concluido?'done':''}">
                      <input type="checkbox" ${l.concluido?'checked':''}
                        onchange="notaSalvaLinhaCheck('${n.id}',${i},this.checked)">
                      <input type="text" value="${esc(l.descricao||'')}" placeholder="Item"
                        onchange="notaSalvaLinhaCampo('${n.id}',${i},'descricao',this.value)">
                      <button class="btn dgr sm" onclick="notaSalvaExcluirLinha('${n.id}',${i})">×</button>
                    </div>`
                  : `<div class="nt-saved-value">
                      <input value="${esc(l.descricao||'')}" placeholder="Descrição"
                        onchange="notaSalvaLinhaCampo('${n.id}',${i},'descricao',this.value)">
                      <input class="nt-v" value="${esc(l.conta||notaTexto(l.valor||0))}" placeholder="0,00"
                        onchange="notaSalvaLinhaCampo('${n.id}',${i},'conta',this.value)">
                      <b>${BRL(l.valor==null?notaCalcular(l.conta):l.valor)}</b>
                      <button class="btn dgr sm" onclick="notaSalvaExcluirLinha('${n.id}',${i})">×</button>
                    </div>`).join('')}
              </div>
              ${notaAnexosHTML(n)}
              <div class="rowbar" style="margin:10px 0 0">
                <button class="btn alt sm" onclick="notaSalvaAdicionar('${n.id}','valor')">＋ Valor</button>
                <button class="btn alt sm" onclick="notaSalvaAdicionar('${n.id}','check')">☑ Checklist</button>
                <button class="btn dgr sm" onclick="notaExcluirSalva('${n.id}')">Excluir nota</button>
              </div>
            </div>
          </details>`;
       }).join('') : `<p class="note">${todas.length?'Nenhuma nota corresponde aos filtros.':'Nenhuma nota salva. Escreva uma nota, com ou sem lista, e toque em Salvar esta nota.'}</p>`}
       </div></div>`}
  `;
}
/* Depois de desenhar: visor da calculadora e foco pedido. */
function notaDepois(){
  notaVisor();
  if(NOTA_FOCO){ const el=$(NOTA_FOCO); NOTA_FOCO=null; if(el){ el.focus(); } }
}

window.notaObs=v=>{ NOTA_OBS=v; };
window.notaTitulo=v=>{ NOTA_TITULO=v; };

window.notaMetaRascunho=(campo,val)=>{
  if(campo==='pasta') NOTA_PASTA=val;
  if(campo==='etiquetas') NOTA_ETIQUETAS=val;
  if(campo==='fonte') NOTA_FONTE=val;
};
window.notasSetBusca=v=>{NOTA_BUSCA=v;render();};
window.notasFiltrarPasta=v=>{NOTA_PASTA_FILTRO=v;render();};

window.notaAtualizarPrevia=id=>{
  const caixa=$(id),prev=$('nt_prev_'+id); if(!caixa||!prev) return;
  const saved=id.startsWith('nt_sobs_')?D.notas_salvas.find(n=>n.id===id.slice(8)):null;
  const fonte=saved?.fonte||NOTA_FONTE;
  prev.innerHTML='<small>Prévia formatada</small>'+notaRenderRich(caixa.value,fonte);
};
window.notaFormatar=(id,acao)=>{
  const el=$(id);if(!el) return;
  const r=notaFormatarTexto(el.value,el.selectionStart,el.selectionEnd,acao);
  el.value=r.texto;el.focus();el.setSelectionRange(r.inicio,r.fim);
  el.dispatchEvent(new Event('input',{bubbles:true}));
  if(id.startsWith('nt_sobs_')) window.notaSalvaCampo(id.slice(8),'observacao',el.value);
};
window.notaFixar=async id=>{
  const n=D.notas_salvas.find(x=>x.id===id);if(!n)return;
  if(await atualizar('notas_salvas',id,{fixada:!n.fixada,
    atualizado_em:new Date().toISOString()}))render();
};
window.notaAnexar=async(id,fileList)=>{
  if(DEMO_MODE)return toast('Modo demo: não é possível enviar arquivos fictícios.');
  if(FALTANDO.includes('notas_anexos'))return toast('É necessário atualizar o banco para anexar arquivos.');
  if(!D.notas_salvas.some(n=>n.id===id)||!GRUPO)return;
  const arquivos=Array.from(fileList||[]).slice(0,10);
  const status=$('nt_upload_'+id);
  let enviados=0;
  for(const file of arquivos){
    if(!notaArquivoAceito(file)){
      toast('Use JPG, PNG, WebP ou PDF com até 10 MB: '+file.name,4500);
      continue;
    }
    if(status)status.textContent='Enviando '+file.name+'…';
    const ext=notaExtensao(file.type);
    const path=GRUPO+'/'+id+'/'+crypto.randomUUID()+'.'+ext;
    try{
      const {error}=await sb.storage.from('dueto-notas').upload(path,file,{
        cacheControl:'3600',upsert:false,contentType:file.type
      });
      if(error){toast('Falha no envio: '+error.message,5000);continue;}
      const anotado=await inserir('notas_anexos',{
        nota_id:id,caminho:path,nome:String(file.name).slice(0,250),
        mime:file.type,tamanho:file.size,criado_por:USER?.id||null
      });
      if(!anotado){
        await sb.storage.from('dueto-notas').remove([path]);
        continue;
      }
      enviados++;
    }catch(e){toast('Falha no anexo: '+(e.message||e),5000);}
  }
  if(enviados){render();toast(enviados+' arquivo(s) anexado(s) com segurança');}
  else if(status)status.textContent='Nenhum arquivo enviado.';
};
window.notaAbrirAnexo=async id=>{
  const anexo=(D.notas_anexos||[]).find(x=>x.id===id);
  if(!anexo)return;
  if(DEMO_MODE)return toast('Modo demo: arquivo fictício.');
  const {data,error}=await sb.storage.from('dueto-notas').download(anexo.caminho);
  if(error||!data)return toast('Não consegui baixar: '+(error?.message||'arquivo indisponível'),5000);
  const url=URL.createObjectURL(data);
  const a=document.createElement('a');a.href=url;
  a.download=anexo.nome;a.style.display='none';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),15000);
};
window.notaRemoverAnexo=async id=>{
  const anexo=(D.notas_anexos||[]).find(x=>x.id===id);
  if(!anexo)return;
  if(DEMO_MODE)return toast('Modo demo: nada é excluído.');
  if(!confirm('Excluir o anexo "'+anexo.nome+'"?'))return;
  const {error}=await sb.storage.from('dueto-notas').remove([anexo.caminho]);
  if(error)return toast('Falha ao excluir arquivo: '+error.message,5000);
  if(await remover('notas_anexos',anexo.id)){render();toast('Anexo excluído');}
};


window.notaSalvarBloco=async()=>{
  if(FALTANDO.includes('notas_salvas')) return toast('Falta a tabela de notas salvas');
  const ids=Object.keys(NOTA_PEND);
  for(const id of ids) await notaSalvar(id);
  const ls=notaLinhas();
  if(!ls.length && !NOTA_OBS.trim() && !NOTA_TITULO.trim()) return toast('Escreva uma nota, título ou adicione uma linha');
  const agora=new Date();
  const titulo=NOTA_TITULO.trim() || ('Nota de '+agora.toLocaleDateString('pt-BR'));
  const linhas=ls.map(n=>({
    tipo:n.tipo==='check'?'check':'valor',
    descricao:n.descricao||'',
    conta:n.tipo==='check'?'':(n.conta||''),
    valor:n.tipo==='check'?null:notaCalcular(n.conta),
    concluido:n.tipo==='check'?!!n.concluido:false
  }));
  const n=await inserir('notas_salvas',{
    titulo,
    observacao:NOTA_OBS.trim()||null,
    pasta:NOTA_PASTA.trim().slice(0,80)||'Geral',
    etiquetas:notaTagsParse(NOTA_ETIQUETAS),
    fonte:['padrao','manuscrita','mono'].includes(NOTA_FONTE)?NOTA_FONTE:'padrao',
    fixada:false,
    linhas,
    total:notaTotal(),
    criado_por:USER?.id||null
  });
  if(!n) return;

  /* Salvar fecha o rascunho atual: a nota salva vira o registro definitivo
     e o bloco volta vazio para evitar salvar a mesma coisa duas vezes. */
  if(!DEMO_MODE){
    const {error}=await sb.from('notas').delete().eq('grupo_id',GRUPO);
    if(error){
      return toast('A nota foi salva, mas não consegui limpar o rascunho: '+error.message,5200);
    }
  }

  Object.values(NOTA_TIMER).forEach(clearTimeout);
  NOTA_PEND={}; NOTA_TIMER={}; D.notas=[];
  NOTA_OBS=''; NOTA_TITULO=''; NOTA_CALC='';
  NOTA_PASTA='Geral'; NOTA_ETIQUETAS=''; NOTA_FONTE='padrao';
  cacheSave();
  render();
  toast('Nota salva · '+BRL(n.total)+' · bloco limpo');
};

function notaSalvaLinhas(n){
  return (Array.isArray(n.linhas)?n.linhas:[]).map(l=>({
    tipo:l.tipo==='check'?'check':'valor',
    descricao:l.descricao||'',
    conta:l.tipo==='check'?'':(l.conta||''),
    valor:l.tipo==='check'?null:(l.valor==null?notaCalcular(l.conta):+l.valor),
    concluido:l.tipo==='check'?!!l.concluido:false
  }));
}
function notaSalvaTotal(linhas){
  return Math.round(linhas.reduce((s,l)=>s+(l.tipo==='check'?0:(l.valor==null?notaCalcular(l.conta)||0:+l.valor)),0)*100)/100;
}
async function notaSalvaAtualizar(id,linhas,extra={}){
  const total=notaSalvaTotal(linhas);
  const ok=await atualizar('notas_salvas',id,{linhas,total,atualizado_em:new Date().toISOString(),...extra});
  if(ok) render();
  return ok;
}
window.notaSalvaCampo=async(id,campo,val)=>{
  const n=D.notas_salvas.find(x=>x.id===id); if(!n)return;
  if(!['titulo','observacao','pasta','etiquetas','fonte'].includes(campo)) return;
  const seguro = campo==='etiquetas' ? notaTagsParse(val)
    : campo==='fonte' ? (['padrao','manuscrita','mono'].includes(val)?val:'padrao')
    : campo==='pasta' ? String(val||'').trim().slice(0,80)||'Geral'
    : String(val||'').trim();
  const patch={[campo]:seguro,atualizado_em:new Date().toISOString()};
  if(await atualizar('notas_salvas',id,patch)) render();
};
window.notaSalvaLinhaCampo=async(id,i,campo,val)=>{
  const n=D.notas_salvas.find(x=>x.id===id); if(!n)return;
  const linhas=notaSalvaLinhas(n); if(!linhas[i])return;
  linhas[i][campo]=val;
  if(campo==='conta') linhas[i].valor=notaCalcular(val);
  await notaSalvaAtualizar(id,linhas);
};
window.notaSalvaLinhaCheck=async(id,i,checked)=>{
  const n=D.notas_salvas.find(x=>x.id===id); if(!n)return;
  const linhas=notaSalvaLinhas(n); if(!linhas[i])return;
  linhas[i].concluido=!!checked;
  await notaSalvaAtualizar(id,linhas);
};
window.notaSalvaAdicionar=async(id,tipo)=>{
  const n=D.notas_salvas.find(x=>x.id===id); if(!n)return;
  const linhas=notaSalvaLinhas(n);
  linhas.push(tipo==='check'
    ? {tipo:'check',descricao:'',conta:'',valor:null,concluido:false}
    : {tipo:'valor',descricao:'',conta:'',valor:null,concluido:false});
  await notaSalvaAtualizar(id,linhas);
};
window.notaSalvaExcluirLinha=async(id,i)=>{
  const n=D.notas_salvas.find(x=>x.id===id); if(!n)return;
  const linhas=notaSalvaLinhas(n); linhas.splice(i,1);
  await notaSalvaAtualizar(id,linhas);
};

window.notaExcluirSalva=async id=>{
  if(!confirm('Excluir esta nota e seus anexos? Esta ação vale para as duas pessoas.')) return;
  if(DEMO_MODE) return toast('Modo demo: nenhuma alteração é salva.');
  const anexos=(D.notas_anexos||[]).filter(a=>a.nota_id===id);
  if(anexos.length){
    const {error}=await sb.storage.from('dueto-notas').remove(anexos.map(x=>x.caminho));
    if(error) return toast('Não excluí a nota porque não consegui retirar os anexos: '+error.message,5000);
  }
  if(await remover('notas_salvas',id)){
    D.notas_anexos=D.notas_anexos.filter(x=>x.nota_id!==id);
    render();toast('Nota e anexos excluídos');
  }
};

window.notaDigitar=(id,campo,val)=>{
  NOTA_PEND[id]={...(NOTA_PEND[id]||{}),[campo]:val};
  if(campo==='conta'){
    const n=notaLinhas().find(x=>x.id===id);
    const cel=$('nt_r_'+id); if(cel&&n) cel.innerHTML=notaCelula(n);
    const tot=notaTotal(), t=$('nt_total');
    if(t){ t.textContent=BRL(tot); t.className=tot<0?'neg':''; }
  }
  clearTimeout(NOTA_TIMER[id]);
  NOTA_TIMER[id]=setTimeout(()=>notaSalvar(id),900);
};
window.notaSalvar=async id=>{
  clearTimeout(NOTA_TIMER[id]);
  const p=NOTA_PEND[id]; if(!p) return;
  const atual=D.notas.find(x=>x.id===id); if(!atual){ delete NOTA_PEND[id]; return; }
  const enviar={...p};
  const campos={...enviar, atualizado_em:new Date().toISOString()};
  if('conta' in enviar) campos.valor=notaCalcular(enviar.conta);
  const ok=await atualizar('notas',id,campos);
  if(!ok) return;                                   /* fica pendente, tenta de novo no próximo toque */
  /* só esquece o que foi mesmo salvo — se digitou mais nesse meio tempo, continua pendente */
  const agora=NOTA_PEND[id]||{};
  Object.keys(enviar).forEach(k=>{ if(agora[k]===enviar[k]) delete agora[k]; });
  if(Object.keys(agora).length) NOTA_PEND[id]=agora; else delete NOTA_PEND[id];
};
async function notaInserir(descricao,conta,tipo='valor'){
  const ordem=D.notas.reduce((m,n)=>Math.max(m,n.ordem||0),0)+1;
  return inserir('notas',{descricao, conta:tipo==='check'?'':conta, valor:tipo==='check'?null:notaCalcular(conta),
    tipo, concluido:false, ordem, criado_por:USER?.id||null});
}
window.notaNova=async(tipo='valor')=>{
  const n=await notaInserir('','',tipo); if(!n) return;
  NOTA_FOCO='nt_d_'+n.id; render();
};
window.notaCheck=async(id,checked)=>{
  if(await atualizar('notas',id,{concluido:!!checked,atualizado_em:new Date().toISOString()})) render();
};
window.notaProxima=async id=>{
  await notaSalvar(id);
  const ls=notaLinhas(), i=ls.findIndex(x=>x.id===id);
  if(i>=0 && i<ls.length-1){ $('nt_d_'+ls[i+1].id)?.focus(); return; }
  notaNova();
};
window.notaApagar=async id=>{
  clearTimeout(NOTA_TIMER[id]); delete NOTA_PEND[id];
  if(await remover('notas',id)) render();
};
window.notaLimpar=async()=>{
  if(DEMO_MODE) return toast('Modo demo: nenhuma alteração é salva.',3000);
  if(!confirm('Apagar todas as linhas do bloco de notas? Isso vale para as duas.')) return;
  const {error}=await sb.from('notas').delete().eq('grupo_id',GRUPO);
  if(error) return toast('Erro ao limpar: '+error.message,4200);
  Object.values(NOTA_TIMER).forEach(clearTimeout);
  NOTA_PEND={}; NOTA_TIMER={}; D.notas=[]; cacheSave(); render(); toast('Lista limpa');
};
window.notaLevar=id=>{
  const n=notaLinhas().find(x=>x.id===id); if(!n) return;
  const v=notaCalcular(n.conta); if(v===null) return;
  NOTA_CALC=notaTexto(v); notaVisor();
};
window.notaTecla=async t=>{
  if(t==='C') NOTA_CALC='';
  else if(t==='⌫') NOTA_CALC=NOTA_CALC.slice(0,-1);
  else if(t==='='){ const v=notaCalcular(NOTA_CALC); if(v!==null) NOTA_CALC=notaTexto(v); }
  else if(t==='( )'){
    const ab=(NOTA_CALC.match(/\(/g)||[]).length, fe=(NOTA_CALC.match(/\)/g)||[]).length;
    NOTA_CALC += (ab>fe && /[\d)]$/.test(NOTA_CALC)) ? ')' : '(';
  }
  else if(t==='Usar na lista'){
    const v=notaCalcular(NOTA_CALC);
    if(v===null) return toast(NOTA_CALC?'A conta não está completa':'Faça uma conta primeiro');
    const n=await notaInserir('',notaTexto(v)); if(!n) return;
    NOTA_CALC=''; NOTA_FOCO='nt_d_'+n.id; render(); return;
  }
  else{
    const op='+−×÷'.includes(t);
    if(op && /[+−×÷]$/.test(NOTA_CALC)) NOTA_CALC=NOTA_CALC.slice(0,-1);
    if(op && NOTA_CALC==='' && t!=='−') return;
    NOTA_CALC+=t;
  }
  notaVisor();
};

/* Teclado físico / numérico da calculadora do bloco de notas.
   Só captura teclas quando a aba Notas está aberta e a pessoa NÃO está
   digitando em input/textarea/select/contenteditable. Assim o atalho nunca
   interfere no título, observação, checklist ou valores da própria nota. */
document.addEventListener('keydown',e=>{
  if(CUR!=='notas' || e.ctrlKey || e.metaKey || e.altKey) return;
  const a=document.activeElement;
  if(a && (a.matches?.('input,textarea,select') || a.isContentEditable)) return;

  let t=null;
  if(/^\d$/.test(e.key)) t=e.key;
  else if(e.key===',' || e.key==='.' || e.code==='NumpadDecimal') t=',';
  else if(e.key==='+') t='+';
  else if(e.key==='-') t='−';
  else if(e.key==='*' || e.key.toLowerCase()==='x') t='×';
  else if(e.key==='/') t='÷';
  else if(e.key==='(' || e.key===')') t=e.key;
  else if(e.key==='Backspace') t='⌫';
  else if(e.key==='Enter' || e.key==='=') t='=';
  else if(e.key==='Escape' || e.key.toLowerCase()==='c') t='C';

  if(t!==null){
    e.preventDefault();
    notaTecla(t);
  }
});

/* Extrato: TUDO do mês, agrupado nos mesmos períodos das gavetas do Painel,
   com o saldo da conta correndo linha a linha. Diferente da gaveta, aqui
   nada fica escondido: aparece o que saiu da conta, o que foi pro cartão,
   o protegido e o benefício — cada um marcado com o que faz. */
function vExtrato(){
  const k=MREF, S=saldoConta();
  const cortes=blocosDoMes(k).map(b=>b.dia);
  const fim=cortes.length?Math.max(...cortes):31;
  const ls=D.lancamentos.filter(l=>ym(l.data)===k).slice()
    .sort((a,b)=>String(a.data).localeCompare(String(b.data))
               || String(a.criado_em||'').localeCompare(String(b.criado_em||'')));
  const periodo=l=>{
    const d=+String(l.data).slice(8,10);
    return cortes.find(x=>x>=d) ?? fim;
  };
  const rot=d=>d===fim?'Até o fim do mês':'Até o dia '+String(d).padStart(2,'0');
  /* o que cada linha faz com o dinheiro da conta */
  const efeito=l=>{
    if(l.beneficio) return {tag:'benefício',cls:'t-g',conta:0};
    if(l.status==='Projetado') return {tag:'previsto',cls:'t-g',conta:0};
    if(!mexeNoBanco(l)) return {tag:'fatura '+(l.cartao||''),cls:'t-i',conta:0};
    if(String(l.data)>hoje()) return {tag:'ainda vai sair',cls:'t-w',conta:0};
    const vb=valorBanco(l), sinal=l.tipo==='Entrada'?vb:-vb;
    if(l.categoria==='Transferência interna') return {tag:'transferência interna',cls:'t-g',conta:sinal};
    if(l.protegido) return {tag:l.categoria==='Reports'?'Reports / conta':'reserva / conta',cls:'t-g',conta:sinal};
    return {tag:'conta',cls:'t-ok',conta:sinal};
  };
  const grupos=cortes.map(d=>({d, itens:ls.filter(l=>periodo(l)===d)})).filter(g=>g.itens.length);
  const totalConta=ls.reduce((a,l)=>a+efeito(l).conta,0);
  let corrido=0;
  return head('Extrato','Todos os lançamentos do mês, agrupados como as gavetas do Painel. Aqui nada fica de fora.')
  +`<div class="rowbar">
    <div class="fld" style="max-width:160px"><label>Mês em foco</label>
      <select onchange="setMes(this.value)">
        ${mesesDisponiveis().map(m=>`<option value="${m}" ${m===k?'selected':''}>${mLabel(m)}</option>`).join('')}
      </select></div>
    <div style="flex:1"></div>
    <button class="btn alt" onclick="go('lanc')">Lançar movimento</button>
  </div>
  <div class="kpis">
    ${kpi('Mexeu na conta', BRL(totalConta), 'no mês em foco', totalConta<0?'neg':'pos')}
    ${kpi('Lançamentos', String(ls.length), mLabel(k))}
    ${kpi('Saldo hoje', S.atual==null?'—':BRL(S.atual),
          S.desde?('conferido em '+String(S.desde).split('-').reverse().join('/')):'sem ponto de conferência')}
  </div>
  ${grupos.length? grupos.map(g=>{
    const soma=g.itens.reduce((a,l)=>a+efeito(l).conta,0);
    return `<div class="panel"><h2>${rot(g.d)} <small>${g.itens.length} ${
      g.itens.length===1?'lançamento':'lançamentos'} · mexeu ${BRL(soma)} na conta</small></h2>
    <div class="tw"><table><thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th>
      <th>O que faz</th><th class="r">Valor</th><th class="r">Saldo depois</th></tr></thead><tbody>
      ${g.itens.map(l=>{
        const e=efeito(l); corrido+=e.conta;
        const mostra = S.base!=null && e.conta!==0;
        return `<tr class="${e.conta?'':'dim'}">
        <td class="mono">${String(l.data).split('-').reverse().join('/')}</td>
        <td>${esc(l.descricao)}${l.conta?` <span class="tag t-g">${esc(l.conta)}</span>`:''}${l.na_gaveta?' <span class="tag t-i">gaveta</span>':''}</td>
        <td>${esc(l.categoria||'')}</td>
        <td><span class="tag ${e.cls}">${esc(e.tag)}</span></td>
        <td class="r" style="font-weight:600;color:${l.tipo==='Entrada'?'var(--pos)':'var(--neg)'}">
          ${l.tipo==='Entrada'?'+':'−'} ${BRL(l.valor)}${l.valor_bancario!=null && +l.valor_bancario!==+l.valor
            ? `<div class="note">banco: ${BRL(l.valor_bancario)}</div>`:''}</td>
        <td class="r mono">${mostra?BRL(S.base+corrido):'—'}</td></tr>`;}).join('')}
    </tbody></table></div></div>`;}).join('')
  :`<div class="panel"><div class="pbody"><p class="note">Nenhum lançamento em ${mLabel(k)}.</p></div></div>`}
  <p class="note"><b>O que faz</b> é o efeito de cada linha: <b>conta</b> já saiu ou entrou no banco;
  <b>fatura</b> vai somar na fatura do cartão; <b>ainda vai sair</b> tem data futura; <b>previsto</b>,
  <b>Reports</b> e <b>benefício</b> não mexem na conta. A marca <b>gaveta</b> é o que você escolheu
  ver no Painel. O "Saldo depois" parte do último ponto de conferência.</p>`;
}


function integridadeItens(){
  const itens=[], add=(nivel,titulo,desc,dest)=>itens.push({nivel,titulo,desc,dest});
  const h=hoje(), atual=ym(h), prox=addM(atual,1);
  const cardNames=new Set(D.cartoes.map(c=>c.nome));
  const diasDesde=d=>{
    if(!d)return Infinity;
    return Math.floor((new Date(h+'T12:00:00')-new Date(String(d).slice(0,10)+'T12:00:00'))/86400000);
  };

  if(cfg().saldo_conferido==null || !cfg().saldo_conferido_em)
    add('crit','Saldo ainda não tem ponto de conferência','Sem um saldo conferido com o banco, o Dueto não consegue validar o saldo em conta.','painel');
  else{
    const d=diasDesde(cfg().saldo_conferido_em);
    if(d>30) add('crit','Saldo não é conferido há '+d+' dias','O saldo calculado pode ter se afastado do banco.','painel');
    else if(d>14) add('warn','Saldo não é conferido há '+d+' dias','Vale conferir com o banco quando puder.','painel');
  }

  D.cartoes.filter(c=>c.ativo).forEach(c=>{
    const falt=[];
    if(!c.dia_fecha && !D.ciclos.some(x=>x.cartao===c.nome))falt.push('fechamento');
    if(!c.dia_venc)falt.push('vencimento');
    if(c.limite==null)falt.push('limite');
    if(!c.final4)falt.push('final 4');
    if(falt.length) add('warn',c.nome+' incompleto','Falta cadastrar: '+falt.join(', ')+'.','cad');
  });

  const inferidos=D.ciclos.filter(c=>c.inferido && (c.competencia===atual||c.competencia===prox));
  if(inferidos.length) add('warn',inferidos.length+' ciclo(s) de cartão ainda inferido(s)',
    'Fechamento/vencimento inferido é útil como estimativa, mas vale confirmar no app do banco.','fatura');

  const refs=[
    ['Parcelamento',D.parcelamentos,'parc'],['Assinatura',D.assinaturas,'assin'],
    ['Lançamento',D.lancamentos,'lanc'],['Terceiro',D.terceiros,'terc']
  ];
  refs.forEach(([rot,arr,dest])=>{
    arr.filter(x=>x.cartao && !cardNames.has(x.cartao)).slice(0,5).forEach(x=>
      add('crit',rot+' aponta para cartão inexistente',
        (x.descricao||x.pessoa||x.cartao)+' → '+x.cartao,dest));
  });

  const tercSemComp=D.terceiros.filter(t=>!t.recebido && (!t.competencia||!/^\d{2}\/\d{4}$/.test(t.competencia)));
  if(tercSemComp.length) add('warn',tercSemComp.length+' terceiro(s) sem competência válida',
    'Sem competência, a cobrança pode cair na fatura errada.','terc');

  const recebidosSemData=D.terceiros.filter(t=>t.recebido && !t.recebido_em);
  if(recebidosSemData.length) add('warn',recebidosSemData.length+' recebimento(s) de terceiros sem data',
    'A quitação está registrada, mas a data não pode ser inferida com segurança.','terc');

  const passados=D.lancamentos.filter(l=>l.status==='Projetado' && String(l.data)<h);
  if(passados.length) add('warn',passados.length+' lançamento(s) projetado(s) no passado',
    'Confirme, corrija a data ou remova o que não aconteceu.','lanc');

  const dup=new Map();
  D.lancamentos.forEach(l=>{
    const key=[l.data,String(l.descricao||'').trim().toLowerCase(),(+l.valor).toFixed(2),l.tipo,l.cartao||'',l.status||''].join('|');
    if(!dup.has(key))dup.set(key,[]);
    dup.get(key).push(l);
  });
  const duplicados=[...dup.values()].filter(a=>a.length>1);
  if(duplicados.length) add('warn',duplicados.length+' possível(is) duplicidade(s) exata(s)',
    'Mesma data, descrição, valor, tipo, cartão e status aparecem mais de uma vez.','lanc');

  D.parcelamentos.forEach(p=>{
    if(+p.restantes<0 || (+p.total_parcelas>0 && +p.restantes>+p.total_parcelas))
      add('crit','Parcelamento com quantidade inválida',p.descricao+' está com '+p.restantes+' restantes de '+p.total_parcelas+'.','parc');
    if(Array.isArray(p.competencias) && p.competencias.length){
      const lista=p.competencias;
      if(lista.length!==+p.restantes)
        add('warn','Competências não conferem com parcelas restantes',
          p.descricao+': '+lista.length+' competência(s) para '+p.restantes+' parcela(s).','parc');
      if(new Set(lista).size!==lista.length || lista.some(m=>!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)))
        add('crit','Lista de competências inválida',p.descricao+' tem mês duplicado ou inválido.','parc');
    }
  });

  D.faturas_fechadas.forEach(f=>{
    const itens=totalComposicaoFatura(f.composicao||{});
    const diferenca=Math.round(((+f.total_real||0)-itens)*100)/100;
    if(Math.abs(diferenca)>0.01)
      add('warn','Fotografia histórica sem conciliação completa',
        f.cartao+' '+mLabel(f.competencia)+': diferença de '+BRL(diferenca)+
        ' entre total congelado e itens identificados. Não altere o histórico sem conferir o extrato.','fatura');
  });

  const semFoto=D.ciclos.filter(c=>!c.inferido && c.fecha && c.fecha<h &&
    D.cartoes.some(x=>x.nome===c.cartao) && !faturaFechada(c.cartao,c.competencia));
  if(semFoto.length) add('warn',semFoto.length+' fatura(s) fechada(s) sem fotografia histórica',
    'Ciclos passados sem snapshot. O Dueto não vai inventar valores ou congelar automaticamente.','fatura');

  const categoriasRendaSaida=D.lancamentos.filter(l=>l.tipo==='Saída' && l.categoria==='Salário/Renda');
  if(categoriasRendaSaida.length) add('warn',categoriasRendaSaida.length+' saída(s) classificadas como salário/renda',
    'Revise a categoria dos lançamentos. Nenhuma reclassificação foi automática.','lanc');

  D.cartoes.filter(c=>c.ativo&&c.fatura_competencia&&c.fatura_atual!=null).forEach(c=>{
    const r=resumoFatura(c.nome,c.fatura_competencia);
    if(r.diferenca!=null&&Math.abs(r.diferenca)>=0.01)
      add('crit','Fatura bancária não conciliada',c.nome+' '+mLabel(c.fatura_competencia)+': '+BRL(r.diferenca)+' de diferença entre banco e composição.','fatura');
  });
  const confereBanco=D.cartoes.filter(c=>c.responsavel_fatura_atual==='Banco conferido');
  if(confereBanco.length) add('info','Campo de responsável contém status antigo',
    'O status bancário não será mais gravado no campo de responsável. Revise os cadastros legados.','cad');

  const transf=D.lancamentos.filter(l=>l.categoria==='Transferência interna' && l.status==='Confirmado');
  const saldoTransf=transf.reduce((s,l)=>s+(l.tipo==='Entrada'?+l.valor:-l.valor),0);
  if(transf.length && Math.abs(saldoTransf)>0.01)
    add('info','Transferências internas sem pareamento verificável',
      'Saldo líquido dos lançamentos: '+BRL(saldoTransf)+'. Sem contas de origem/destino vinculadas, não é seguro compensar automaticamente.','lanc');

  const encerradas=D.rendas.filter(r=>r.ativo && r.encerra_em && ym(r.encerra_em)<=atual);
  if(encerradas.length) add('info',encerradas.length+' renda(s) encerrada(s) ainda marcada(s) ativa(s)',
    'O cálculo já ignora essas rendas depois da data de encerramento; isto é só uma limpeza de cadastro.','cad');

  D.ciclos.filter(c=>c.fecha&&c.vence&&String(c.fecha)>=String(c.vence)).forEach(c=>
    add('crit','Ciclo de fatura com datas incoerentes',c.cartao+' '+mLabel(c.competencia)+': fechamento não pode ser no mesmo dia ou depois do vencimento.','fatura'));

  return itens;
}

function vIntegridade(){
  const I=integridadeItens();
  const n=niv=>I.filter(x=>x.nivel===niv).length;
  const cls={crit:'integrity-crit',warn:'integrity-warn',info:'integrity-info'};
  const icon={crit:'⛔',warn:'⚠️',info:'ℹ️'};
  const regras=Object.entries(REGRAS_DUETO);
  return head('Integridade dos dados','O Dueto procura incoerências sozinho. Ele não corrige nada sem você mandar.')
  +`<div class="kpis">
    ${kpi('Críticos',n('crit')+'','precisam de atenção',n('crit')?'neg':'pos')}
    ${kpi('Atenção',n('warn')+'','vale revisar',n('warn')?'amb':'pos')}
    ${kpi('Informativos',n('info')+'','não quebram o cálculo')}
    ${kpi('Total de checagens',I.length+'',I.length?'achados agora':'nenhum problema encontrado')}
  </div>
  <div class="panel"><h2>Diagnóstico <small>calculado agora, sem alterar seus dados</small></h2>
    ${I.length?`<div class="integrity-list">${I.map(x=>`<div class="integrity-item ${cls[x.nivel]}">
      <div class="integrity-ico">${icon[x.nivel]}</div><div><b>${esc(x.titulo)}</b><p>${esc(x.desc)}</p></div>
      ${x.dest?`<button class="btn alt sm" onclick="go('${x.dest}')">abrir</button>`:''}
    </div>`).join('')}</div>`
    :'<div class="pbody"><div class="okbox"><b>✓ Tudo consistente nas regras que o Dueto consegue verificar.</b><p>Isso não substitui a conferência com o banco; só elimina incoerências internas da base.</p></div></div>'}
  </div>
  <div class="panel"><h2>Regras do Dueto <small>por que cada número se comporta desse jeito</small></h2>
    <div class="pbody"><div class="rules-grid">${regras.map(([id,r])=>`<details class="rule-card">
      <summary>${esc(r[0])}<span>?</span></summary><p>${esc(r[1])}</p>
    </details>`).join('')}</div></div>
  </div>`;
}

const vEspecial=criarPlanejamentos({sb,grupo:()=>GRUPO,demo:()=>DEMO_MODE,esc,BRL,hoje,toast,render:()=>{if(CUR==='especial')render();}});
const VIEWS={painel:vPainel,dash:vDash,fatura:vFatura,compra:vCompra,lanc:vLanc,parc:vParc,assin:vAssin,
             terc:vTerc,cal:vCal,proj:vProj,amort:vAmort,casa:vCasa,cad:vCad,metas:vMetas,backup:vBackup,log:vLog,integridade:vIntegridade,notas:vNotas,extrato:vExtrato,especial:()=>vEspecial()};

function entrarDemo(){
  if(DEMO_MODE) return;
  cofreBloquear();
  DEMO_REAL_D=D; DEMO_REAL_EU=EU; DEMO_REAL_FALTANDO=FALTANDO.slice();
  DEMO_MODE=true;
  D=criarDadosDemo();
  EU='Dueto Demo'; FALTANDO=[];
  CUR='painel'; MREF=ym(hoje());
  montarShell();
  toast('Modo demo ativo — nenhum dado real está sendo exibido.',4200);
}
function sairDemo(){
  if(!DEMO_MODE) return;
  cofreBloquear();
  D=DEMO_REAL_D||D; EU=DEMO_REAL_EU||EU; FALTANDO=DEMO_REAL_FALTANDO||FALTANDO;
  DEMO_REAL_D=null; DEMO_REAL_EU=null; DEMO_REAL_FALTANDO=null; DEMO_MODE=false;
  CUR='painel'; MREF=ym(hoje());
  montarShell();
  toast('Você voltou aos dados reais.',3000);
}
window.toggleDemo=()=>DEMO_MODE?sairDemo():entrarDemo();


/* =====================================================================
   FERRAMENTAS FLUTUANTES — calculadora + calendário
   Janela estilo Messenger: abre pela bolha, arrasta, redimensiona e lembra
   posição/tamanho neste aparelho.
   ===================================================================== */
let FT_ABA='calc', FT_EXPR='', FT_CAL=new Date(), FT_SEL=null, FT_DRAG=null;
const FT_KEY='dueto_float_tools_v1';

function ftState(){
  try{return JSON.parse(localStorage.getItem(FT_KEY)||'{}')||{};}catch(e){return {};}
}
function ftSave(){
  const p=$('floatTools'); if(!p) return;
  try{
    localStorage.setItem(FT_KEY,JSON.stringify({
      aberto:p.classList.contains('open'),
      left:p.style.left||null, top:p.style.top||null,
      width:p.style.width||null, height:p.style.height||null,
      aba:FT_ABA
    }));
  }catch(e){}
}
function ftClamp(){
  const p=$('floatTools'); if(!p || !p.classList.contains('open')) return;
  const r=p.getBoundingClientRect(), gap=8;
  const maxL=Math.max(gap,window.innerWidth-r.width-gap);
  const maxT=Math.max(gap,window.innerHeight-r.height-gap);
  const l=Math.min(Math.max(gap,r.left),maxL);
  const t=Math.min(Math.max(gap,r.top),maxT);
  p.style.left=l+'px'; p.style.top=t+'px'; p.style.right='auto'; p.style.bottom='auto';
}
window.toggleFloatTools=(force)=>{
  const p=$('floatTools'); if(!p) return;
  const abrir=typeof force==='boolean'?force:!p.classList.contains('open');
  p.classList.toggle('open',abrir);
  p.setAttribute('aria-hidden',String(!abrir));
  const b=$('floatToolsBubble'); if(b) b.setAttribute('aria-expanded',String(abrir));
  if(abrir){ requestAnimationFrame(()=>{ftClamp(); const d=$('ftCalcDisplay'); if(FT_ABA==='calc'&&d) d.focus();}); }
  ftSave();
};
window.ftTab=(aba)=>{
  FT_ABA=aba==='cal'?'cal':'calc';
  document.querySelectorAll('.ft-tab').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ft===FT_ABA)));
  document.querySelectorAll('.ft-view').forEach(v=>v.classList.toggle('on',v.dataset.ftview===FT_ABA));
  if(FT_ABA==='cal') ftRenderCal();
  ftSave();
};
function ftCalcRender(){
  const d=$('ftCalcDisplay'); if(!d) return;
  d.value=FT_EXPR||'0';
  d.scrollLeft=d.scrollWidth;
}
function ftCalcEval(){
  if(!FT_EXPR) return;
  const src=FT_EXPR.replace(/×/g,'*').replace(/÷/g,'/');
  if(!/^[0-9+\-*/.()%\s]+$/.test(src)) return;
  try{
    const val=Function('"use strict";return ('+src.replace(/(\d+(?:\.\d+)?)%/g,'($1/100)')+')')();
    if(Number.isFinite(val)) FT_EXPR=String(Math.round((val+Number.EPSILON)*1e10)/1e10);
    else FT_EXPR='';
  }catch(e){ FT_EXPR=''; }
  ftCalcRender();
}
window.ftCalc=(v)=>{
  if(v==='C') FT_EXPR='';
  else if(v==='⌫') FT_EXPR=FT_EXPR.slice(0,-1);
  else if(v==='=') return ftCalcEval();
  else if(v==='±'){
    if(FT_EXPR && /^-?\d*\.?\d+$/.test(FT_EXPR)) FT_EXPR=String(-Number(FT_EXPR));
  }else{
    if(/[+\-×÷]/.test(v) && (!FT_EXPR || /[+\-×÷]$/.test(FT_EXPR))){
      if(v==='-'&&!FT_EXPR) FT_EXPR='-';
      else if(FT_EXPR) FT_EXPR=FT_EXPR.slice(0,-1)+v;
    }else FT_EXPR+=v;
  }
  ftCalcRender();
};
function ftDateKey(y,m,d){return y+'-'+String(m+1).padStart(2,'0')+'-'+String(d).padStart(2,'0');}
function ftRenderCal(){
  const box=$('ftCalGrid'), lab=$('ftCalLabel'); if(!box||!lab) return;
  const y=FT_CAL.getFullYear(), m=FT_CAL.getMonth();
  const nomes=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  lab.textContent=nomes[m]+' '+y;
  const first=new Date(y,m,1), last=new Date(y,m+1,0).getDate();
  const start=(first.getDay()+6)%7; // segunda=0
  const hojeK=hoje();
  let h='<div class="ft-week"><span>Seg</span><span>Ter</span><span>Qua</span><span>Qui</span><span>Sex</span><span>Sáb</span><span>Dom</span></div><div class="ft-days">';
  for(let i=0;i<start;i++) h+='<span class="ft-day empty"></span>';
  for(let d=1;d<=last;d++){
    const k=ftDateKey(y,m,d);
    h+='<button type="button" class="ft-day'+(k===hojeK?' today':'')+(k===FT_SEL?' selected':'')+'" data-date="'+k+'">'+d+'</button>';
  }
  h+='</div>';
  box.innerHTML=h;
  box.querySelectorAll('button[data-date]').forEach(b=>b.addEventListener('click',()=>{
    FT_SEL=b.dataset.date; ftRenderCal();
    const out=$('ftCalSelected'); if(out){
      const [yy,mm,dd]=FT_SEL.split('-');
      out.textContent='Selecionado: '+dd+'/'+mm+'/'+yy;
    }
  }));
}
window.ftCalMove=(n)=>{ FT_CAL=new Date(FT_CAL.getFullYear(),FT_CAL.getMonth()+n,1); ftRenderCal(); };
window.ftCalHoje=()=>{ FT_CAL=new Date(); FT_SEL=hoje(); ftRenderCal(); const o=$('ftCalSelected'); if(o)o.textContent='Hoje: '+hoje().split('-').reverse().join('/'); };
window.ftResize=(dir)=>{
  const p=$('floatTools'); if(!p) return;
  const r=p.getBoundingClientRect(), step=dir>0?48:-48;
  const w=Math.min(Math.max(292,r.width+step),Math.min(620,window.innerWidth-16));
  const h=Math.min(Math.max(360,r.height+step),Math.min(720,window.innerHeight-16));
  p.style.width=w+'px'; p.style.height=h+'px'; ftClamp(); ftSave();
};
function initFloatTools(){
  const p=$('floatTools'), head=$('ftHead'); if(!p||!head) return;
  const s=ftState();
  FT_ABA=s.aba==='cal'?'cal':'calc';
  if(s.width) p.style.width=s.width;
  if(s.height) p.style.height=s.height;
  if(s.left&&s.top){p.style.left=s.left;p.style.top=s.top;p.style.right='auto';p.style.bottom='auto';}
  ftTab(FT_ABA);
  ftCalcRender(); ftRenderCal();
  if(s.aberto) window.toggleFloatTools(true);

  head.addEventListener('pointerdown',e=>{
    if(e.target.closest('button')) return;
    const r=p.getBoundingClientRect();
    FT_DRAG={x:e.clientX,y:e.clientY,l:r.left,t:r.top,id:e.pointerId};
    head.setPointerCapture?.(e.pointerId);
    p.classList.add('dragging');
  });
  head.addEventListener('pointermove',e=>{
    if(!FT_DRAG||e.pointerId!==FT_DRAG.id) return;
    p.style.left=(FT_DRAG.l+e.clientX-FT_DRAG.x)+'px';
    p.style.top=(FT_DRAG.t+e.clientY-FT_DRAG.y)+'px';
    p.style.right='auto';p.style.bottom='auto';ftClamp();
  });
  const fim=e=>{
    if(!FT_DRAG||e.pointerId!==FT_DRAG.id) return;
    FT_DRAG=null;p.classList.remove('dragging');ftSave();
  };
  head.addEventListener('pointerup',fim); head.addEventListener('pointercancel',fim);
  p.addEventListener('mouseup',ftSave);
  p.addEventListener('touchend',()=>setTimeout(ftSave,0),{passive:true});
  window.addEventListener('resize',ftClamp,{passive:true});

  p.addEventListener('keydown',e=>{
    if(FT_ABA!=='calc') return;
    if(e.target.tagName==='BUTTON') return;
    if(/^[0-9.]$/.test(e.key)){e.preventDefault();window.ftCalc(e.key);}
    else if(['+','-','*','/','%'].includes(e.key)){e.preventDefault();window.ftCalc(e.key==='*'?'×':e.key==='/'?'÷':e.key);}
    else if(e.key==='Enter'||e.key==='='){e.preventDefault();window.ftCalc('=');}
    else if(e.key==='Backspace'){e.preventDefault();window.ftCalc('⌫');}
    else if(e.key==='Escape'){e.preventDefault();window.toggleFloatTools(false);}
  });
}

function render(){
  if(COFRE_ESTADO.visivel) cofreBloquear();
  const m=$('main'); if(!m) return montarShell();
  montarNav();
  montarBusca();                      /* a barra já marca a aba certa */
  /* No bloco de notas, o tempo real redesenha a tela enquanto se digita
     (até a própria gravação volta como aviso). Sem isto o cursor sairia do
     campo a cada salvamento. Só nesta aba: as outras seguem como sempre. */
  const ae=document.activeElement;
  const notasAbertas=CUR==='notas'?[...m.querySelectorAll('details.nt-salva[open]')]
    .map(el=>el.getAttribute('data-nota-id')).filter(Boolean):[];
  const foco = CUR==='notas' && ae && ae.id && m.contains(ae)
    ? {id:ae.id, a:ae.selectionStart, b:ae.selectionEnd} : null;
  m.innerHTML=(DEMO_MODE?'<div class="demo-banner"><b>DEMO</b> Dados totalmente fictícios · nada aqui é salvo no Supabase <button onclick="toggleDemo()">Sair do modo demo</button></div>':'')+(VIEWS[CUR]||vPainel)();
  if(CUR==='notas'){
    [...m.querySelectorAll('details.nt-salva')].forEach(el=>{
      if(notasAbertas.includes(el.getAttribute('data-nota-id')))el.open=true;
    });
    if(foco && !NOTA_FOCO){ const el=$(foco.id);
      if(el){ el.focus({preventScroll:true}); try{ el.setSelectionRange(foco.a,foco.b); }catch(e){} } }
    notaDepois();
  }
}
window.go=id=>{CUR=id;MENU_ABERTO=null;render();window.scrollTo(0,0);};

function montarShell(){
  $('root').innerHTML=`<div class="shell">
    <div class="rail"><div class="railin">
      <div class="brand"><b class="brandname"><img class="brandmark" src="dueto-icon.svg" alt="" aria-hidden="true">Dueto</b><span>${esc(EU||'')}</span>
        ${DEMO_MODE?'<span class="demo-pill">DEMO</span>':''}<button class="eng" id="btntema" onclick="alternarTema()"
          title="Trocar entre claro e escuro">${temaAtual()==='light'?'☀':'☾'}</button>
        <button class="eng menubtn" onclick="abrirMenu('menu')" aria-expanded="${MENU_ABERTO==='menu'}"
          title="Abrir menu completo">☰</button></div>
      <div id="busca"></div>
      <nav id="nav"></nav>
      <div id="menus"></div>
    </div></div>
    <main class="main" id="main"></main>
    <footer class="rodape">
      <span class="sync"><span class="dot ${SYNC}" id="syncdot"></span><span id="synctxt">Sincronizado</span></span>
      <span class="rodape-v">${APP_VER}</span>
    </footer>

    <button class="ft-bubble" id="floatToolsBubble" type="button" onclick="toggleFloatTools()"
      aria-controls="floatTools" aria-expanded="false" title="Calculadora e calendário">⌗</button>
    <section class="ft-panel" id="floatTools" aria-hidden="true">
      <div class="ft-head" id="ftHead">
        <div class="ft-title"><span>⌗</span><b>Ferramentas</b><small>arraste para mover</small></div>
        <div class="ft-win-actions">
          <button type="button" onclick="ftResize(-1)" title="Diminuir">−</button>
          <button type="button" onclick="ftResize(1)" title="Aumentar">＋</button>
          <button type="button" onclick="toggleFloatTools(false)" title="Fechar">×</button>
        </div>
      </div>
      <div class="ft-tabs" role="tablist" aria-label="Ferramentas">
        <button type="button" class="ft-tab" data-ft="calc" onclick="ftTab('calc')" aria-pressed="true">🧮 Calculadora</button>
        <button type="button" class="ft-tab" data-ft="cal" onclick="ftTab('cal')" aria-pressed="false">📅 Calendário</button>
      </div>
      <div class="ft-body">
        <div class="ft-view on" data-ftview="calc">
          <input class="ft-display" id="ftCalcDisplay" value="0" readonly aria-label="Visor da calculadora">
          <div class="ft-calc">
            <button type="button" class="" onclick="ftCalc('C')">C</button><button type="button" class="" onclick="ftCalc('⌫')">⌫</button><button type="button" class="" onclick="ftCalc('%')">%</button><button type="button" class="op" onclick="ftCalc('÷')">÷</button><button type="button" class="" onclick="ftCalc('7')">7</button><button type="button" class="" onclick="ftCalc('8')">8</button><button type="button" class="" onclick="ftCalc('9')">9</button><button type="button" class="op" onclick="ftCalc('×')">×</button><button type="button" class="" onclick="ftCalc('4')">4</button><button type="button" class="" onclick="ftCalc('5')">5</button><button type="button" class="" onclick="ftCalc('6')">6</button><button type="button" class="op" onclick="ftCalc('-')">-</button><button type="button" class="" onclick="ftCalc('1')">1</button><button type="button" class="" onclick="ftCalc('2')">2</button><button type="button" class="" onclick="ftCalc('3')">3</button><button type="button" class="op" onclick="ftCalc('+')">+</button><button type="button" class="" onclick="ftCalc('±')">±</button><button type="button" class="" onclick="ftCalc('0')">0</button><button type="button" class="" onclick="ftCalc('.')">.</button><button type="button" class="op" onclick="ftCalc('=')">=</button>
          </div>
          <p class="ft-hint">Dá para usar o teclado também.</p>
        </div>
        <div class="ft-view" data-ftview="cal">
          <div class="ft-calnav">
            <button type="button" onclick="ftCalMove(-1)" aria-label="Mês anterior">‹</button>
            <b id="ftCalLabel"></b>
            <button type="button" onclick="ftCalMove(1)" aria-label="Próximo mês">›</button>
          </div>
          <div id="ftCalGrid"></div>
          <div class="ft-calfoot">
            <button type="button" class="btn alt sm" onclick="ftCalHoje()">Hoje</button>
            <span id="ftCalSelected"></span>
          </div>
        </div>
      </div>
      <div class="ft-resize-note">↘ arraste o canto para redimensionar</div>
    </section>
    </div>`;
  render();
  initFloatTools();
}
/* Tema: claro ou escuro, salvo no aparelho. Sem escolha salva, começa escuro. */
function temaAtual(){ return document.documentElement.getAttribute('data-theme')==='light'?'light':'dark'; }
window.alternarTema=()=>{
  const novo = temaAtual()==='light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', novo);
  try{ localStorage.setItem('tema', novo); }catch(e){}
  const b=$('btntema'); if(b) b.textContent = novo==='light'?'☀':'☾';
};

/* Busca no centro: telas E lançamentos no mesmo resultado. */
function resultadosBusca(q){
  const termo=q.trim().toLowerCase();
  if(!termo) return {paginas:[], lancs:[]};
  const paginas = PAGES.filter(([id,nome])=>nome.toLowerCase().includes(termo)).slice(0,4);
  const lancs = D.lancamentos
    .filter(l=>l.descricao.toLowerCase().includes(termo))
    .sort((a,b)=>String(b.data).localeCompare(String(a.data)))
    .slice(0,5);
  return {paginas, lancs};
}
function montarBusca(){
  const box=$('busca'); if(!box) return;
  if(!BUSCA_ABERTA){
    box.innerHTML = `<button class="buscabar" onclick="toggleBusca()" aria-expanded="false">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      <span>Ir para uma tela, ou buscar um lançamento…</span></button>`;
    return;
  }

  const q = BUSCA_Q.trim();
  const R = q ? resultadosBusca(q) : {paginas:[], lancs:[]};

  let corpo;
  if(!q){
    corpo = `<div class="buscavazio">Digite pra buscar uma tela ou um lançamento</div>`;
  } else if(!R.paginas.length && !R.lancs.length){
    corpo = `<div class="buscavazio">Nada encontrado para "${esc(q)}"</div>`;
  } else {
    const blocoPaginas = R.paginas.length ? (
      `<div class="buscasep">Telas</div>` +
      R.paginas.map(([id,nome]) =>
        `<button class="buscaitem" onclick="irBusca('pagina','${id}')"><span>${esc(nome)}</span></button>`
      ).join('')
    ) : '';
    const blocoLancs = R.lancs.length ? (
      `<div class="buscasep">Lançamentos</div>` +
      R.lancs.map(l => {
        const dataFmt = String(l.data).split('-').reverse().join('/');
        const cor = l.tipo==='Entrada' ? 'var(--pos)' : 'var(--neg)';
        return `<button class="buscaitem" onclick="irBusca('lanc','${l.id}')">
          <span>${esc(l.descricao)} <span class="note">${dataFmt}</span></span>
          <b style="color:${cor}">${BRL(l.valor)}</b></button>`;
      }).join('')
    ) : '';
    corpo = blocoPaginas + blocoLancs;
  }

  box.innerHTML = `<button class="buscabar aberta" onclick="toggleBusca()" aria-expanded="true">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
    </button>
    <div class="buscapainel">
      <input id="buscainput" type="text" value="${esc(BUSCA_Q)}"
        placeholder="Ir para uma tela, ou buscar um lançamento…"
        oninput="setBusca(this.value)" onkeydown="if(event.key==='Escape')toggleBusca()">
      ${corpo}
    </div>`;

  const el=$('buscainput');
  if(el){ el.focus(); el.setSelectionRange?.(BUSCA_Q.length,BUSCA_Q.length); }
}
window.toggleBusca=()=>{ BUSCA_ABERTA=!BUSCA_ABERTA; if(!BUSCA_ABERTA) BUSCA_Q=''; montarBusca(); };
window.setBusca=v=>{ BUSCA_Q=v; montarBusca(); };
window.irBusca=(tipo,id)=>{
  if(tipo==='pagina'){ go(id); }
  else if(tipo==='lanc'){
    const l=D.lancamentos.find(x=>x.id===id);
    if(l){ MREF=ym(l.data); CUR='lanc'; }
  }
  BUSCA_ABERTA=false; BUSCA_Q=''; render(); window.scrollTo(0,0);
};

/* Cinco abas principais + um único menu completo.
   O fluxo/gavetas do Painel continua exatamente com a mesma lógica de antes. */
function montarNav(){
  const nav=$('nav'); if(!nav) return;
  nav.innerHTML = MENU_FIXO.map(id=>`<button data-p="${id}" onclick="go('${id}')"
    aria-current="${CUR===id}">${rotulo(id)}</button>`).join('');

  const box=$('menus'); if(!box) return;
  if(MENU_ABERTO==='menu'){
    const grupos=MENU_GRUPOS.map(([nome,ids])=>{
      const visiveis=ids.filter(id=>id!=='log' || !FALTANDO.includes('auditoria'));
      if(!visiveis.length) return '';
      return `<div class="menugrupo"><div class="sep">${nome}</div>
        ${visiveis.map(id=>`<button onclick="go('${id}')"
          aria-current="${CUR===id}">${rotulo(id)}</button>`).join('')}</div>`;
    }).join('');
    box.innerHTML=`<div class="ddmenu dir fullmenu">
      <div class="menugrid">${grupos}</div>
      <div class="menuconta">
        <button onclick="abrirMenu(null);toggleDemo()">${DEMO_MODE?'← Sair do modo demo':'🧪 Modo demo'}</button>
        <button onclick="abrirMenu(null);exportar()">Exportar backup</button>
        <button onclick="abrirMenu(null);sair()" style="color:var(--neg)">Sair</button>
      </div>
    </div>`;
  } else box.innerHTML='';
}
window.abrirMenu=q=>{ MENU_ABERTO = MENU_ABERTO===q ? null : q; montarNav(); };

window.sair=sair;
window.exportar=()=>{
  const blob=new Blob([JSON.stringify({exportado_em:new Date().toISOString(),grupo:DEMO_MODE?'demo':GRUPO,dados:D},null,2)],
    {type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='financeiro-'+hoje()+'.json';
  a.click(); URL.revokeObjectURL(a.href);
  toast(DEMO_MODE?'Backup fictício do modo demo baixado':'Backup baixado');
};

function splashPronta(){ try{ window.duetoSplashPronta?.(); }catch(e){} }

async function iniciar(){
  try{
    const {data:{user},error:authError} = await sb.auth.getUser();
    if(authError) throw authError;
    if(!user){ telaLogin(); splashPronta(); return; }
    USER=user;
    const {data:m,error} = await sb.from('membros').select('grupo_id,nome').limit(1).maybeSingle();
    if(error){ telaLogin('Erro ao buscar seu grupo: '+error.message); splashPronta(); return; }
    if(!m){
      telaLogin('Sua conta existe, mas não está em nenhum grupo. Peça um código de convite.');
      splashPronta(); return;
    }
    GRUPO=m.grupo_id; EU=m.nome;
    await carregarTudo();
    if(LOGIN_PENDENTE){
      await registrarLogin(LOGIN_PENDENTE);
      LOGIN_PENDENTE=null;
    }
    montarShell();
    ligarTempoReal();
    splashPronta();
  }catch(e){
    telaLogin('Não consegui conectar: '+(e?.message||e));
    splashPronta();
  }
}

if('serviceWorker' in navigator)
  window.addEventListener('load',async()=>{
    try{
      let recarregou=false;
      navigator.serviceWorker.addEventListener('controllerchange',()=>{
        if(recarregou) return;
        recarregou=true;
        window.location.reload();
      });
      const reg=await navigator.serviceWorker.register('./sw.js?v=115.3',{updateViaCache:'none'});
      await reg.update();
    }catch(e){}
  });

sb.auth.onAuthStateChange((ev)=>{ if(ev==='SIGNED_OUT'){USER=null;GRUPO=null;telaLogin();} });
iniciar();
