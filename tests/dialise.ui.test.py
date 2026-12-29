import subprocess, time, sys
from playwright.sync_api import sync_playwright
# v0.8.0: Calculadora dialítica (intermitente e contínua), fórmulas visíveis, justificação, PIN, PDF, claro/noturno, sem scroll horizontal.
srv = subprocess.Popen(['node','--no-warnings','-r','./tests/node16-shim.js','tests/real-ui.test.js','8769']); time.sleep(5)
ok=bad=0
def t(n,c):
    global ok,bad
    if c: ok+=1; print('  ok  ',n)
    else: bad+=1; print('  FAIL',n)
src=open('tests/microbiota.ui.test.py',encoding='utf8').read(); BRIDGE=src.split('BRIDGE="""')[1].split('"""')[0]
PIN='739201'
def login(pg,name,pin=PIN):
    pg.click('#login [data-u]:has-text("%s")'%name); pg.fill('#f_pin',pin); pg.click('#mod button[data-save]'); pg.wait_for_timeout(900)
def ensure(pg,night):
    if pg.evaluate("document.body.classList.contains('noturno')")!=night: pg.click('#tema'); pg.wait_for_timeout(250)
def logout(pg): pg.click('#out'); pg.wait_for_timeout(600)
def noh(pg): return pg.evaluate('document.documentElement.scrollWidth<=window.innerWidth && document.body.scrollWidth<=window.innerWidth')
def go(pg,k): pg.evaluate("(k)=>{const M={terapeutica:RxUI.Page,dialise:DialUI.Page,prescdial:DGUI.Page,crrt:CrrtUI.Page};if(!M[k]){const b=document.querySelector('#menu .mi[data-k='+k+']:not(.v6c)');b.click();return}M[k].render(document.querySelector('#main'),RealApi)}",k); pg.wait_for_timeout(500)  # v0.10.0: o ecrã vive no Processo do paciente; aqui testa-se o componente reutilizado
def toast(pg): return ' '.join(pg.locator('.toast').all_inner_texts())
def setv(pg,vals):
    for k,v in vals.items(): pg.fill('#dl'+k,str(v))
    pg.wait_for_timeout(600)
try:
    with sync_playwright() as p:
        b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1366,'height':768},accept_downloads=True); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(BRIDGE); pg.goto('http://127.0.0.1:8769/'); pg.wait_for_timeout(1500)
        pg.fill('#bn','Dir'); pg.fill('#bp','482916'); pg.click('#bb'); pg.wait_for_timeout(1000)
        pg.evaluate("""()=>{[['enf1','Enf Um','enfermagem','UCI'],['med1','Med Um','medico','UCI'],['lab1','Lab Um','laboratorio',null]].forEach(x=>RealApi.call('auth:createUser',{user:{id:x[0],name:x[1],role:x[2],label:x[2],service:x[3]},pin:'739201'}));
          [['Ana Adulta',60,70],['Crianca Vinte',9,25]].forEach(a=>{const p=RealApi.call('pac:create',{name:a[0],age:a[1],sex:'M',weight:a[2],service:'UCI'});RealApi.call('pac:admit',{patientId:p.id,bed:'UCI-'+a[1],service:'UCI',diagnosis:'IRA'})})}""")
        t('Calc. dialítica já não está no menu (vive no Processo do paciente)', pg.locator('#menu .mi[data-k=dialise]:not(.v6c)').count()==0)
        logout(pg); login(pg,'Lab Um'); t('Laboratório não vê a calculadora', pg.locator('#menu .mi[data-k=dialise]:not(.v6c)').count()==0); logout(pg)
        # ---- Médico: intermitente
        login(pg,'Med Um'); ensure(pg,False); go(pg,'dialise')
        t('Médico vê botão verde Assinar prescrição dialítica', pg.locator('#dlsave').count()==1)
        t('aviso permanente: só aritmética, não prescreve', 'não prescreve nem decide' in pg.inner_text('#main'))
        setv(pg,{'pesoPre':72,'pesoSeco':70,'liquidos':300,'tempoMin':240,'qb':300,'qd':500})
        r=pg.inner_text('#dlres'); t('HD: meta 2300 ml e taxa 575 ml/h (8,0 ml/kg/h)', '2300 ml' in r and '575 ml/h' in r and '8,0 ml/kg/h' in r)
        t('fórmulas e fontes visíveis', 'Fórmula: (peso pré − peso seco)' in r and 'Fonte:' in r)
        t('limites do 5008 não configurados: avisa', 'Limites da máquina não configurados' in r)
        pg.select_option('#dlmodo','HDF_POS'); pg.wait_for_timeout(300); setv(pg,{'qsub':80,'hct':30})
        r=pg.inner_text('#dlres'); t('HDF pós: volume convectivo 21,5 L e aviso de filtração com justificação', '21,5 L' in r and 'exige justificação' in r.lower() and pg.locator('#dlj').count()==1)
        pg.locator('details summary').first.click(); setv(pg,{'ureiaPre':120,'ureiaPos':30,'pesoPos':70.5})
        r=pg.inner_text('#dlres'); t('Kt/V 1,59 e URR 75,0 %', '1,59' in r and '75,0 %' in r)
        # ---- Médico: contínua PrismaFlex com doente
        pg.select_option('#dlm','prismaflex'); pg.wait_for_timeout(300); pg.select_option('#dlpt',label=pg.locator('#dlpt option:has-text("Ana Adulta")').inner_text()); pg.wait_for_timeout(400)
        setv(pg,{'qb':150,'qdial':1000,'qpre':500,'qpost':500,'qpbp':0,'qrem':100,'hct':30})
        r=pg.inner_text('#dlres'); t('CVVHDF: efluente 2100 ml/h, dose 30,0 ml/kg/h, filtração 16,2 %', '2100 ml/h' in r and '30,0 ml/kg/h' in r and '16,2 %' in r)
        t('fórmula do PrismaFlex citada (UF = remoção + reposição + PBP)', 'remoção de fluido + reposição' in r and 'PrismaFlex' in r)
        pg.select_option('#dlkit','ST100'); pg.wait_for_timeout(500); t('ST100 com Qb 150: sem aviso de Qb', 'fora do intervalo do kit' not in pg.inner_text('#dlres'))
        setv(pg,{'qb':200}); r=pg.inner_text('#dlres'); t('ST100 com Qb 200: fora do intervalo 50–180, exige justificação', 'fora do intervalo do kit ST100 (50 a 180' in r and pg.locator('#dlj').count()==1)
        pg.click('#dlsave'); pg.fill('#f_pin',PIN); pg.click('#mod button[data-save]'); pg.wait_for_timeout(600); t('sem justificação: recusado com mensagem clara', 'justificação' in toast(pg).lower()); pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
        pg.fill('#dlj','Doente estável, filtro novo, aceito o risco pelo benefício'); pg.click('#dlsave'); pg.fill('#f_pin',PIN); pg.click('#mod button[data-save]'); pg.wait_for_timeout(900)
        t('prescrição DX guardada e detalhe aberto', 'DX-2026' in pg.inner_text('#mod') and 'Justificação do médico' in pg.inner_text('#mod'))
        with pg.expect_download() as d: pg.click('#mod button:has-text("Gerar folha PDF")')
        t('folha PDF descarregada (%PDF)', open(d.value.path(),'rb').read(5)==b'%PDF-'); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        pg.select_option('#dlm','aquarius'); pg.wait_for_timeout(400); t('Aquarius+: sem limites inventados, avisa', 'Limites do Aquarius+ não configurados' in pg.inner_text('#dlres'))
        # peso em falta / criança com kit
        pg.select_option('#dlm','prismaflex'); pg.wait_for_timeout(300); pg.select_option('#dlpt',label=pg.locator('#dlpt option:has-text("Crianca Vinte")').inner_text()); pg.wait_for_timeout(400); pg.select_option('#dlkit','ST150'); pg.wait_for_timeout(500)
        r=pg.inner_text('#dlres'); t('25 kg com kit ST150: bloqueado (mínimo 30 kg)', 'bloqueado' in r.lower() and 'abaixo do mínimo do kit ST150' in r)
        # registos
        pg.click('.tab[data-tab=reg]'); pg.wait_for_timeout(500); pg.select_option('#dlrp',''); pg.wait_for_timeout(400); t('registos listam a prescrição', 'DX-2026' in pg.inner_text('#dlr'))
        logout(pg)
        # ---- Enfermagem
        login(pg,'Enf Um'); ensure(pg,False); go(pg,'dialise'); t('Enfermagem: sem botão de assinar', pg.locator('#dlsave').count()==0)
        pg.select_option('#dlm','prismaflex'); pg.wait_for_timeout(300); pg.select_option('#dlpt',label=pg.locator('#dlpt option:has-text("Ana Adulta")').inner_text()); pg.wait_for_timeout(400); setv(pg,{'qb':150,'qdial':1000,'qpre':500,'qpost':500,'qpbp':0,'qrem':100,'hct':30})
        t('Enfermagem calcula e vê Guardar cálculo', pg.locator('#dlsv').count()==1 and '30,0 ml/kg/h' in pg.inner_text('#dlres')); pg.click('#dlsv'); pg.fill('#f_cnote','conferido'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(600); t('cálculo guardado', 'Cálculo guardado' in toast(pg))
        # ---- layout
        for vw,vh in [(1366,768),(1920,1080)]:
            pg.set_viewport_size({'width':vw,'height':vh}); okp=True
            for mode in (0,1):
                ensure(pg,mode==1)
                for tab in ['calc','reg']:
                    pg.click('.tab[data-tab=%s]'%tab); pg.wait_for_timeout(300); okp=okp and noh(pg)
                pg.select_option('#dlm','fresenius-5008') if pg.locator('#dlm').count() else None
            t('sem scroll horizontal %dx%d nos 2 modos e 2 abas'%(vw,vh), okp)
        pg.set_viewport_size({'width':1366,'height':768}); ensure(pg,True); pg.click('.tab[data-tab=calc]'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/dl_dark.png')
        t('modo noturno: cartão escuro', pg.evaluate("getComputedStyle(document.querySelector('.rxp')).backgroundColor")=='rgb(26, 34, 51)')
        t('sem erros JS', not errs)
        if errs: print(errs)
        b.close()
finally: srv.kill()
print(f'{ok} ok, {bad} falhas'); sys.exit(1 if bad else 0)
