import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/*
 * Smoke test das 19 telas: renderização das views sem rede ou banco.
 * Executa a versão real de app.js e finance-core.mjs com ambiente
 * de navegação mínimo e dados demonstrativos estritamente fictícios.
 * Não testa CSS, cliques ou login real (ver tests/ui-smoke.spec.mjs).
 */
const planejamentos=readFileSync(new URL('../planejamentos.mjs',import.meta.url),'utf8').replaceAll('export function','function');

const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8')
  .replace(/^import \{ criarPlanejamentos \} from [^\n]+\n/, '')
  .replace(/^import \{ createClient \} from [^\n]+\n/, '')
  .replace(/^import \{[\s\S]+?\} from '\.\/finance-core\.mjs\?v=113\.0';\n/, '')
  .replace(/^import \{[\s\S]+?\} from '\.\/notas-editor\.mjs\?v=114\.0';\n/, '')
  .replace(/\niniciar\(\);\s*$/, '\n');

let core = readFileSync(new URL('../finance-core.mjs', import.meta.url), 'utf8')
  .replaceAll('export function', 'function');

const notas = readFileSync(new URL('../notas-editor.mjs', import.meta.url), 'utf8')
  .replaceAll('export function','function').replaceAll('export const','const');

const names = [
  'mesesDaParcela', 'parcelaCaiEm', 'parcelasMes',
  'lancamentoPertenceAoCiclo', 'mesDeCaixa', 'categoriaNeutra',
  'movimentoOrcamentario', 'repartirFatura', 'totalComposicaoFatura'
];
for (const name of names) {
  core = core.replace(new RegExp('\\b' + name + '\\b', 'g'), 'C_' + name);
}
const aliases = String.raw`
const mesesDaParcelaCore=C_mesesDaParcela, parcelaCaiEmCore=C_parcelaCaiEm,
  parcelasMesCore=C_parcelasMes, lancamentoPertenceAoCiclo=C_lancamentoPertenceAoCiclo,
  mesDeCaixaCore=C_mesDeCaixa, categoriaNeutra=C_categoriaNeutra,
  movimentoOrcamentario=C_movimentoOrcamentario, repartirFatura=C_repartirFatura,
  totalComposicaoFatura=C_totalComposicaoFatura;`;

const titles = {
  painel: 'Painel', extrato: 'Extrato', lanc: 'Lançamentos',
  fatura: 'Fatura', parc: 'Parcelamentos', assin: 'Assinaturas',
  terc: 'Terceiros', dash: 'Dashboard', proj: 'Projeção',
  compra: 'Nova compra', cal: 'Calendário', amort: 'Amortização',
  casa: 'Projeções Casa', cad: 'Cadastros', metas: 'Metas',
  backup: 'Cópias', log: 'Atividade',
  integridade: 'Integridade dos dados', notas: 'Bloco de notas'
};

const script = String.raw`
D=criarDadosDemo(); DEMO_MODE=true; GRUPO='grupo-qa-ficticio';
EU='Pessoa QA'; FALTANDO=[];
const resultado=[];
for (const mes of ['2026-10','2026-11','2026-12','2027-01']) {
  MREF=mes;
  for (const [id,titulo] of Object.entries(titles)) {
    try {
      const html=VIEWS[id]();
      if (typeof html !== 'string' || html.length < 40 ||
          !html.includes(titulo)) throw new Error('View sem conteúdo/título');
      resultado.push({ id, mes, ok: true });
    } catch (e) {
      resultado.push({ id, mes, ok: false, erro: String(e) });
    }
  }
}
return resultado;`;

test('todas as 19 views renderizam em quatro competências com dados fictícios', () => {
  assert.doesNotMatch(app, /^import /m, 'Imports do browser precisam ser isolados no teste');
  const runner = new Function(
    'window','navigator','localStorage','document','createClient','titles',
    planejamentos + '\n' + core + '\n' + aliases + '\n' + notas + '\n' + app + '\n' + script
  );
  const result = runner(
    { addEventListener() {}, scrollTo() {}, crypto: {} },
    { onLine: true, platform: 'QA' },
    { getItem() { return null; }, setItem() {}, removeItem() {} },
    { getElementById() { return null; }, addEventListener() {},
      documentElement: { getAttribute() { return 'light'; } } },
    () => ({auth: {onAuthStateChange() {}}}),
    titles
  );
  assert.equal(result.length, 76);
  assert.deepEqual(result.filter(x => !x.ok), []);
});

test('faturas: terceiros, valor oficial antigo, pagamento e cancelamento sem dia', () => {
  const runner = new Function('window','navigator','localStorage','document','createClient',
    planejamentos+'\n'+core+'\n'+aliases+'\n'+notas+'\n'+app+'\n'+`
    D=criarDadosDemo(); DEMO_MODE=true;
    D.cartoes=[{nome:'QA',ativo:true,dia_venc:20}];
    D.ciclos=[{cartao:'QA',competencia:'2026-11',fecha:'2026-10-25'},
      {cartao:'QA',competencia:'2026-12',fecha:'2026-11-25'},
      {cartao:'QA',competencia:'2027-01',fecha:'2026-12-22'}];
    D.faturas_fechadas=[]; D.assinatura_excecoes=[];
    D.assinaturas=[{id:'cancel',cartao:'QA',dia:null,valor:90,projetar:true,cancelado_em:'2026-11-05'}];
    D.parcelamentos=[{id:'p',cartao:'QA',valor_parcela:60,restantes:1,competencias:['2026-12'],responsavel:'Casal'}];
    D.terceiros=[{cartao:'QA',competencia:'12/2026',pessoa:'Terceiro',valor:250}];
    D.rendas=[{ativo:true,valor:1000,dia:20,quem:'Casal',descricao:'Renda'},
      {ativo:true,valor:400,dia:20,quem:'Casal',descricao:'Encerrada',encerra_em:'2026-12-01'}];
    D.fixas=[{ativo:true,valor:100,dia:20,descricao:'Fixa'}];
    const l=(id,valor,quem,categoria='Compras',data='2026-11-09')=>({id,cartao:'QA',valor,quem,categoria,data,tipo:'Saída',descricao:id});
    D.lancamentos=[l('compra fatura QA',40,'Maria'),l('terceiro',1000,'Mãe'),l('juros',50,'Mãe','Ajuste Fatura')];
    const k='2026-12',v=()=>resumoFatura('QA',k),c=n=>Math.round(n*100);
    const a=v(), dia=blocosDoMes(k,false).find(b=>b.dia===20);
    D.cartoes[0].fatura_atual=1200;D.cartoes[0].fatura_competencia=k;
    const b=v(),pend=pendenciasFaturas(k);
    D.cartoes[0].fatura_atual=1400;
    const final=v();
    const pago=l('Fatura QA',100,'Casal','Cartão','2026-12-20');
    D.lancamentos.push(pago);
    const afterPayment=v();
    D.faturas_fechadas=[{cartao:'QA',competencia:k,total_real:1400,sua_parte:100,
      composicao:{avulsos:[{id:'compra fatura QA'}]}}];
    D.lancamentos[0].competencia_fatura='2027-01';
    return [c(a.total),c(a.propria),c(dia.tIn),c(dia.tOut),c(b.diferenca),pend.length,
      final.conciliada,afterPayment.conciliada,c(v().propria),
      lancamentoNoCiclo(D.lancamentos[0],'QA','2027-01')];
    `);
  const got=runner({addEventListener(){},scrollTo(){},crypto:{}},{onLine:true,platform:'QA'},
    {getItem(){return null;},setItem(){},removeItem(){}},
    {getElementById(){return null;},addEventListener(){},documentElement:{getAttribute(){return 'light';}}},
    ()=>({auth:{onAuthStateChange(){}}}));
  assert.deepEqual(got,[140000,10000,100000,20000,-20000,1,true,true,10000,false]);
});

test('gaveta de reserva mantém competência da fatura e não duplica mês', () => {
  const runner = new Function('window','navigator','localStorage','document','createClient',
    planejamentos+'\n'+core+'\n'+aliases+'\n'+notas+'\n'+app+'\n'+`
    D=criarDadosDemo(); DEMO_MODE=true;
    const k=ym(hoje()),prox=addM(k,1);
    D.cartoes=[{nome:'QA',ativo:true,dia_venc:1}];
    D.lancamentos=[];D.parcelamentos=[];D.assinaturas=[];D.terceiros=[];D.faturas_fechadas=[];D.ciclos=[];
    const it={tipo:'reserva',cartao:'QA',competencia:prox,desc:'Reserva QA',categoria:'Cartão',valor:982.27,quem:'Casal'};
    const l=montaLanc(it,k,31);
    D.lancamentos.push(l);
    return [l.competencia_fatura===prox, faturaLancada('QA',k)===null,
      faturaLancada('QA',prox).valor, mesDeCaixa(l)===k,
      lancDoItem(it,k).valor];
    `);
  const got=runner({addEventListener(){},scrollTo(){},crypto:{}},{onLine:true,platform:'QA'},
    {getItem(){return null;},setItem(){},removeItem(){}},
    {getElementById(){return null;},addEventListener(){},documentElement:{getAttribute(){return 'light';}}},
    ()=>({auth:{onAuthStateChange(){}}}));
  assert.deepEqual(got,[true,true,982.27,true,982.27]);
});

test('lembrete dia 5 usa competência atual, exclui terceiros alheios e não muda gavetas', () => {
  const runner = new Function('window','navigator','localStorage','document','createClient',
    planejamentos+'\n'+core+'\n'+aliases+'\n'+notas+'\n'+app+'\n'+`
    D=criarDadosDemo(); DEMO_MODE=true;
    const k='2027-01';
    D.cartoes=[{nome:'BB Jéssica',ativo:true,dia_venc:1}];D.ciclos=[];D.faturas_fechadas=[];
    D.lancamentos=[];D.parcelamentos=[];D.assinatura_excecoes=[];
    D.assinaturas=[{descricao:'Disney+',valor:29.9,projetar:true,ativo_desde:'2026-12-04'}];
    D.terceiros=[
      {cartao:'BB Jéssica',competencia:'01/2027',pessoa:'Mãe',valor:100,valor_recebido:30},
      {cartao:'BB Jéssica',competencia:'02/2027',pessoa:'Mãe',valor:200},
      {cartao:'BB Jéssica',competencia:'01/2027',pessoa:'Victor',valor:250},
      {cartao:'BB Elo',competencia:'01/2027',pessoa:'Mãe',valor:500}];
    const before=JSON.stringify(blocosDoMes(k,false)),c=cobrancaMaeDia5(k);
    const html=blocoCobrancaMae(k);
    const after=JSON.stringify(blocosDoMes(k,false));
    D.terceiros.push({cartao:null,competencia:'01/2027',pessoa:'Mãe',descricao:'Disney+',valor:29.9,valor_recebido:29.9});
    const d=cobrancaMaeDia5(k);
    return [c.cartao,c.cartaoFalta,c.disney,c.total,before===after,html.includes('Cobrar mãe'),d.total,cobrancaMaeDia5('2026-12')===null];
    `);
  const got=runner({addEventListener(){},scrollTo(){},crypto:{}},{onLine:true,platform:'QA'},
    {getItem(){return null;},setItem(){},removeItem(){}},
    {getElementById(){return null;},addEventListener(){},documentElement:{getAttribute(){return 'light';}}},
    ()=>({auth:{onAuthStateChange(){}}}));
  assert.deepEqual(got,[100,70,29.9,99.9,true,true,70,true]);
});
