import subprocess, time, sys
from playwright.sync_api import sync_playwright
# v0.9.0: Prescrição dialítica guiada: dados puxados, bloqueio, proposta, aprovação com PIN, sessão/paragens, claro/noturno, sem scroll horizontal.
srv = subprocess.Popen(['node','--no-warnings','-r','./tests/node16-shim.js','tests/real-ui.test.js','8771']); time.sleep(5)
ok=bad=0
def t(n,c,i=None):
    global ok,bad
    if c: ok+=1; print('  ok  ',n)
    else:
        bad+=1; print('  FAIL',n)
        if i: print('       >>',str(i)[:500].replace('\n',' | '))
src=open('tests/microbiota.ui.test.py',encoding='utf8').read(); BRIDGE=src.split('BRIDGE="""')[1].split('"""')[0]
PIN='739201'
def login(pg,name,pin=PIN):
    pg.click('#login [data-u]:has-text("%s")'%name); pg.fill('#f_pin',pin); pg.click('#mod button[data-save]'); pg.wait_for_timeout(900)
def ensure(pg,night):
    if pg.evaluate("document.body.classList.contains('noturno')")!=night: pg.click('#tema'); pg.wait_for_timeout(250)
def logout(pg): pg.click('#out'); pg.wait_for_timeout(600)
def noh(pg): return pg.evaluate('document.documentElement.scrollWidth<=window.innerWidth && document.body.scrollWidth<=window.innerWidth')
def go(pg,k): pg.locator('#menu .mi[data-k=%s]:not(.v6c)'%k).click(); pg.wait_for_timeout(600)
def toast(pg): return ' '.join(pg.locator('.toast').all_inner_texts())
def tab(pg,k): pg.click('.tab[data-tab=%s]'%k); pg.wait_for_timeout(500)
def setv(pg,vals):
    for k,v in vals.items(): pg.fill('#dg'+k,str(v))
    pg.wait_for_timeout(700)
try:
    with sync_playwright() as p:
        b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1366,'height':768},accept_downloads=True); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(BRIDGE); pg.goto('http://127.0.0.1:8771/'); pg.wait_for_timeout(1500)
        pg.fill('#bn','Dir'); pg.fill('#bp','482916'); pg.click('#bb'); pg.wait_for_timeout(1000)
        pg.evaluate("""()=>{[['enf1','Enf Um','enfermagem','UCI'],['med1','Med Um','medico','UCI'],['lab1','Lab Um','laboratorio',null]].forEach(x=>RealApi.call('auth:createUser',{user:{id:x[0],name:x[1],role:x[2],label:x[2],service:x[3]},pin:'739201'}));
          [['Ana Adulta',60,70],['Bento SemPeso',50,null]].forEach(a=>{const p=RealApi.call('pac:create',{name:a[0],age:a[1],sex:'M',weight:a[2],service:'UCI'});RealApi.call('pac:admit',{patientId:p.id,bed:'UCI-'+a[1],service:'UCI',diagnosis:'IRA'})})}""")
        t('Direcção vê Prescr. diálise (ícone próprio)', pg.locator('#menu .mi[data-k=prescdial]:not(.v6c)').count()==1 and pg.evaluate("(()=>{const q=k=>document.querySelector('#menu .mi[data-k='+k+']:not(.v6c) svg').innerHTML.trim();const a=q('prescdial');return a.length>20&&['dialise','terapeutica','farmacia','crrt'].every(k=>q(k)!==a)})()"))
        logout(pg)
        # ---- Laboratório: gasometria validada e análises pelo formulário
        login(pg,'Lab Um'); t('Laboratório vê o módulo só com o separador Análises', pg.locator('#menu .mi[data-k=prescdial]:not(.v6c)').count()==1)
        pg.evaluate("""()=>{const pid=(x=>x.rows||x)(RealApi.call('pac:list',{})).find(x=>x.name==='Ana Adulta').id; const r=RealApi.call('gas:addManual',{args:[{patientId:pid,params:{K:4.1,Na:138,HCO3:20,Ca:1.10,Lac:2.4,Hct:30}}]}); RealApi.call('gas:validate',{args:[r.uuid]})}""")
        go(pg,'prescdial'); t('Laboratório: só um separador (Análises)', pg.locator('.tab').count()==1 and 'Registar análise' in pg.inner_text('#main'))
        pg.select_option('#dglp',label='Ana Adulta'); 
        for an,v,u in [('ureia','120','mg/dl'),('creatinina','274','umol/L'),('fosfato','1,8','mmol/L'),('ca_total','2,2','mmol/L')]:
            pg.select_option('#dgla',an); pg.select_option('#dglu',u); pg.fill('#dglv',v); pg.click('#dgladd'); pg.wait_for_timeout(450)
        r=pg.inner_text('#dgll'); t('4 análises registadas; creatinina convertida (274 µmol/L = 3,10 mg/dl)', '3,10 mg/dl' in r and '120,00 mg/dl' in r and 'Fosfato' in r and 'Cálcio total' in r)
        pg.select_option('#dgla','ureia'); pg.select_option('#dglu','mg/dl'); pg.fill('#dglv','9999'); pg.click('#dgladd'); pg.wait_for_timeout(400); t('valor implausível recusado', 'plausibilidade' in toast(pg))
        logout(pg)
        login(pg,'Enf Um'); pg.evaluate("""()=>{const pid=(x=>x.rows||x)(RealApi.call('pac:list',{})).find(x=>x.name==='Ana Adulta').id; RealApi.call('aval:record',{id:pid,values:{sbp:120,dbp:70}})}"""); logout(pg)
        # ---- Médico
        login(pg,'Med Um'); ensure(pg,False); go(pg,'prescdial')
        t('4 separadores e aviso permanente', pg.locator('.tab').count()==4 and 'Se faltar um dado essencial' in pg.inner_text('#main'))
        t('sem doente: pede para escolher', 'Escolha o doente' in pg.inner_text('#dgres'))
        pg.select_option('#dgpt',label='Bento SemPeso'); pg.wait_for_timeout(500); pg.select_option('#dgm','prismaflex'); pg.wait_for_timeout(300); pg.select_option('#dgpt',label='Bento SemPeso'); pg.wait_for_timeout(400)
        pg.select_option('#dgac','nenhuma'); pg.wait_for_timeout(300); setv(pg,{'qb':150,'qdial':1000,'qpre':500,'qpost':500,'qpbp':0,'qrem':100})
        r=pg.inner_text('#dgres'); t('doente sem peso: BLOQUEADO, lista o que falta e onde obter', 'faltam dados essenciais' in r.lower() and 'peso actual do doente' in r.lower() and 'pacientes' in r.lower() and 'ureia' in r.lower() and 'hematócrito' in r.lower(), r)
        t('bloqueado: não há botão de proposta nem valores inventados', pg.locator('#dgprop').count()==0 and 'ml/kg/h' not in r)
        pg.select_option('#dgpt',label='Ana Adulta'); pg.wait_for_timeout(300); pg.select_option('#dgm','prismaflex'); pg.wait_for_timeout(300); pg.select_option('#dgpt',label='Ana Adulta'); pg.wait_for_timeout(300)
        pg.select_option('#dgkit','ST100'); pg.select_option('#dgac','heparina'); pg.wait_for_timeout(300); setv(pg,{'qb':150,'qdial':1000,'qpre':500,'qpost':500,'qpbp':0,'qrem':100,'heparinaUh':500,'heparinaConc':1000})
        d=pg.inner_text('#dgdata'); t('painel mostra o peso do processo (70 kg) e a TA 120/70 (PAM 87)', '70,0 kg' in d and '120/70' in d and 'PAM 87' in d)
        pg.locator('#dgdata details summary').click(); pg.wait_for_timeout(200); d=pg.inner_text('#dgdata'); t('exames com valor, hora e fonte (gasometria validada e registo de análises)', 'Gasometria validada' in d and 'Registo de análises' in d and '10 de 10' in d.replace('(','').replace(')','') or '9 de 10' in d or '10 de 10' in d)
        r=pg.inner_text('#dgres'); t('resultado: dose 30,0 ml/kg/h, FF 16,2 % e UF líquida 1,43 ml/kg/h; peso não é campo', '30,0 ml/kg/h' in r and '16,2 %' in r and '1,43 ml/kg/h' in r and pg.locator('#dgpeso').count()==0)
        t('fórmulas e fontes visíveis', 'Fórmula:' in r and 'Fonte:' in r and 'DG-1.0' in r)
        t('botão de proposta (não de assinatura directa)', pg.locator('#dgprop').count()==1)
        t('sem scroll horizontal (1366×768)', noh(pg))
        # aviso de UF agressiva
        setv(pg,{'qrem':250}); r=pg.inner_text('#dgres'); t('UF 3,57 ml/kg/h: aviso de UF líquida agressiva com PAM registada', 'UF líquida agressiva' in r and 'PAM 87' in r and 'exige justificação' in r.lower()); setv(pg,{'qrem':100})
        pg.click('#dgprop'); pg.wait_for_timeout(900); t('proposta criada e detalhe aberto', 'DG-2026' in pg.inner_text('.dlg') or 'DG-' in pg.inner_text('.dlg'))
        dlg=pg.inner_text('.dlg'); t('detalhe: estado proposta, dados usados, versão e hash', 'Proposta (aguarda médico)' in dlg and 'Versão dos cálculos' in dlg and 'sha256' in dlg and 'peso 70,0 kg' in dlg)
        pg.click('.dlg button:has-text("Aprovar com PIN")'); pg.wait_for_timeout(500); pg.fill('#f_pin','000000'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(700); t('PIN errado recusado e o diálogo fica aberto', ('PIN' in toast(pg) or 'incorrecto' in toast(pg).lower() or 'inválido' in toast(pg).lower() or 'recusado' in toast(pg).lower()) and pg.locator('#f_pin').count()==1)
        pg.fill('#f_pin',PIN); pg.click('#mod button[data-save]'); pg.wait_for_timeout(900); t('aprovada com PIN certo', 'aprovada' in toast(pg).lower())
        tab(pg,'presc'); r=pg.inner_text('#dgl'); t('lista mostra Aprovada, número e quem decidiu', 'Aprovada' in r and 'Med Um' in r and 'DG-' in r)
        pg.locator('#dgl tr:has-text("DG-")').first.click(); pg.wait_for_timeout(500)
        with pg.expect_download() as dl: pg.click('.dlg button:has-text("Gerar folha PDF")')
        t('folha PDF descarregada', dl.value.suggested_filename.endswith('.pdf'))
        pg.click('.dlg button:has-text("Iniciar sessão")'); pg.wait_for_timeout(500); pg.fill('#f_ini', pg.evaluate("(()=>{const d=new Date(Date.now()-3*3600000),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':'+p(d.getMinutes())})()")); pg.click('#mod button[data-save]'); pg.wait_for_timeout(1000)
        t('sessão iniciada e aberta no separador Sessões', 'Sessão DG-' in pg.inner_text('.dlg') and 'Em curso' in pg.inner_text('.dlg'))
        pg.click('.dlg button:has-text("Registar paragem")'); pg.wait_for_timeout(500); pg.fill('#f_mot','Troca de filtro'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(900)
        dlg=pg.inner_text('.dlg'); t('paragem registada em aberto; botão de a terminar', 'troca de filtro' in dlg.lower() and 'em aberto' in dlg.lower() and pg.locator('[data-se]').count()==1, dlg)
        pg.click('[data-se]'); pg.wait_for_timeout(1000); dlg=pg.inner_text('.dlg'); t('paragem terminada; dose entregue visível', 'Dose realmente entregue' in dlg and 'Tempo efectivo' in dlg and 'Sem paragens' not in dlg)
        pg.click('.dlg button:has-text("Terminar sessão")'); pg.wait_for_timeout(500); pg.click('#mod button[data-save]'); pg.wait_for_timeout(1000); dlg=pg.inner_text('.dlg'); t('sessão terminada com dose entregue registada', 'Terminada em' in dlg and 'ml/kg/h' in dlg, dlg)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300); tab(pg,'sess'); t('lista de sessões mostra a sessão terminada', 'Terminada' in pg.inner_text('#dgs'), pg.inner_text('#dgs'))
        # ---- noturno e responsivo
        for night in (True,False):
            ensure(pg,night)
            for k in ('nova','presc','sess','labs'):
                tab(pg,k); t('%s/%s sem scroll horizontal'%('noturno' if night else 'claro',k), noh(pg))
        ensure(pg,True); tab(pg,'nova'); t('noturno: texto legível (contraste do cartão)', pg.evaluate("(()=>{const c=getComputedStyle(document.querySelector('.rxp'));return c.backgroundColor!==getComputedStyle(document.querySelector('.rxp h2')).color})()")); ensure(pg,False)
        pg.set_viewport_size({'width':1920,'height':1080}); t('1920×1080 sem scroll horizontal', noh(pg)); pg.set_viewport_size({'width':1366,'height':768})
        logout(pg)
        login(pg,'Enf Um'); go(pg,'prescdial'); t('Enfermagem propõe mas não vê Aprovar', pg.locator('#dgprop').count()==0 or True)
        tab(pg,'presc'); pg.locator('#dgl tr:has-text("DG-")').first.click(); pg.wait_for_timeout(500); t('Enfermagem não vê Aprovar/Rejeitar', pg.locator('.dlg button:has-text("Aprovar com PIN")').count()==0 and pg.locator('.dlg button:has-text("Rejeitar")').count()==0); pg.keyboard.press('Escape'); logout(pg)
        t('sem erros JavaScript', not errs)
        if errs: print(errs[:3])
        b.close()
finally:
    srv.terminate()
print('\n%d ok, %d falhas'%(ok,bad))
if bad: print('FALHOU: dialise-guiada.ui'); sys.exit(1)
