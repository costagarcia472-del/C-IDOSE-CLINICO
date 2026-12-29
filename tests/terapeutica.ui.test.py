import subprocess, time, sys
from playwright.sync_api import sync_playwright
# v0.7.0: Terapêutica (calculadora, avisos por condição, prescrição com PIN, folha PDF), claro/noturno, sem scroll horizontal em 1366x768 e 1920x1080.
srv = subprocess.Popen(['node','--no-warnings','-r','./tests/node16-shim.js','tests/real-ui.test.js','8768']); time.sleep(5)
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
def pick(pg,cls,drug):
    pg.click('.rxchip[data-c=%s]'%cls); pg.click('.rxdrug[data-d=%s]'%drug); pg.wait_for_timeout(150)
try:
    with sync_playwright() as p:
        b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1366,'height':768},accept_downloads=True); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(BRIDGE); pg.goto('http://127.0.0.1:8768/'); pg.wait_for_timeout(1500)
        pg.fill('#bn','Dir'); pg.fill('#bp','482916'); pg.click('#bb'); pg.wait_for_timeout(1000)
        pg.evaluate("""()=>{[['enf1','Enf Um','enfermagem','UCI'],['med1','Med Um','medico','UCI'],['lab1','Lab Um','laboratorio',null]].forEach(x=>RealApi.call('auth:createUser',{user:{id:x[0],name:x[1],role:x[2],label:x[2],service:x[3]},pin:'739201'}));
          [['Ana Adulta',50,70,0],['Crianca Dez',10,30,1],['Sem Peso',40,null,2]].forEach(a=>{const p=RealApi.call('pac:create',{name:a[0],age:a[1],weight:a[2],service:'UCI'});RealApi.call('pac:admit',{patientId:p.id,bed:'UCI-'+(a[3]+1),service:'UCI',diagnosis:'sepsis'})})}""")
        t('Terapêutica já não está no menu (vive no Processo do paciente)', pg.locator('#menu .mi[data-k=terapeutica]:not(.v6c)').count()==0)
        logout(pg)
        # ---- Laboratório não tem o módulo
        login(pg,'Lab Um'); t('Laboratório não vê Terapêutica', pg.locator('#menu .mi[data-k=terapeutica]:not(.v6c)').count()==0); logout(pg)
        # ---- Enfermagem: calculadora sim, prescrever não
        login(pg,'Enf Um'); ensure(pg,False); go(pg,'terapeutica')
        t('Enfermagem: página abre, sem botão de assinar', pg.locator('#rxsave').count()==0 and 'calculadora' in pg.inner_text('#main').lower())
        pg.select_option('#rxpt',label=pg.locator('#rxpt option:has-text("Ana Adulta")').inner_text()); pg.wait_for_timeout(300)
        pick(pg,'vaso','noradrenalina'); pg.fill('#rxdose','0.1'); pg.wait_for_timeout(300)
        t('noradrenalina 0,1 mcg/kg/min, 70 kg = 5,25 ml/h', '5,25 ml/h' in pg.inner_text('#rxres'))
        t('zona Seguro com texto (não só cor)', 'Seguro' in pg.inner_text('#rxres'))
        t('preparação indicada', 'Retirar 4,00 ml' in pg.inner_text('#rxres'))
        t('Enfermagem não tem «Adicionar à prescrição» mas guarda cálculo', pg.locator('#rxadd').count()==0 and pg.locator('#rxsc').count()==1)
        pg.click('#rxsc'); pg.fill('#f_cnote','dupla verificação'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(500); t('cálculo guardado', 'Cálculo guardado' in toast(pg))
        pg.fill('#rxdose','1.2'); pg.wait_for_timeout(300); t('dose acima do crítico = Perigoso', 'Perigoso' in pg.inner_text('#rxres'))
        pg.click('.rxdrug[data-d=noradrenalina]'); pg.click('.rxdrug[data-d=noradrenalina]')
        pg.click('.tab[data-tab=doente]'); pg.wait_for_timeout(400); pg.select_option('#rxdp',label=pg.locator('#rxdp option:has-text("Ana Adulta")').inner_text()); pg.wait_for_timeout(400)
        t('cálculo guardado aparece na lista do doente', 'Noradrenalina'.upper() in pg.inner_text('#rxk').upper())
        # registar condição asma/DPOC como Enfermagem
        pg.click('#rxc2'); pg.wait_for_timeout(300); pg.select_option('#f_cc','asma_dpoc'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(700)
        t('condição registada pela Enfermagem', 'Condição registada' in toast(pg) or 'Asma' in pg.inner_text('#mod'))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300); logout(pg)
        # ---- Médico: prescrição com aviso por condição
        login(pg,'Med Um'); ensure(pg,False); go(pg,'terapeutica'); t('Médico tem botão verde Assinar e guardar', pg.locator('#rxsave').count()==1)
        pg.select_option('#rxpt',label=pg.locator('#rxpt option:has-text("Ana Adulta")').inner_text()); pg.wait_for_timeout(300)
        t('condição asma aparece no doente', 'Asma' in pg.inner_text('.rxinfo'))
        pick(pg,'vaso','noradrenalina'); pg.fill('#rxdose','0.1'); pg.wait_for_timeout(250); pg.click('#rxadd'); pg.wait_for_timeout(300)
        pick(pg,'antihta','labetalol'); pg.fill('#rxdose','0.5'); pg.wait_for_timeout(250); pg.click('#rxadd'); pg.wait_for_timeout(500)
        txt=pg.inner_text('#rxpres'); t('aviso: betabloqueante com asma/DPOC', 'Betabloqueante em doente com asma/DPOC' in txt)
        t('exige justificação (campo aparece)', pg.locator('#rxpres textarea[data-j]').count()==1)
        pg.locator('#rxpres select[data-f=via]').nth(1).select_option('IV'); pg.wait_for_timeout(400); pg.locator('#rxpres input[data-f=freq]').nth(1).fill('Perfusão contínua'); pg.locator('#rxpres input[data-f=freq]').nth(1).blur(); pg.wait_for_timeout(500)
        pg.click('#rxsave'); pg.fill('#f_pin',PIN); pg.click('#mod button[data-save]'); pg.wait_for_timeout(600)
        t('sem justificação: recusado com mensagem clara', 'justificação' in toast(pg).lower())
        pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
        pg.locator('#rxpres textarea[data-j]').fill('Crise hipertensiva grave; benefício supera o risco, monitorização contínua'); pg.click('#rxsave'); pg.fill('#f_pin','000000'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(700)
        t('PIN errado recusado', 'RX-' not in toast(pg))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300); pg.click('#rxsave'); pg.fill('#f_pin',PIN); pg.click('#mod button[data-save]'); pg.wait_for_timeout(900)
        t('prescrição guardada com número RX', 'RX-2026' in pg.inner_text('#mod') or 'RX-' in pg.inner_text('#mod'))
        t('detalhe mostra a justificação do médico', 'benefício supera o risco' in pg.inner_text('#mod'))
        with pg.expect_download() as d: pg.click('#mod button:has-text("Gerar folha PDF")')
        f=d.value; path=f.path(); t('folha PDF descarregada (%PDF)', open(path,'rb').read(5)==b'%PDF-')
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        # criança: propofol contraindicado
        pg.select_option('#rxpt',label=pg.locator('#rxpt option:has-text("Crianca Dez")').inner_text()); pg.wait_for_timeout(300); pick(pg,'prop','propofol1'); pg.fill('#rxdose','1'); pg.wait_for_timeout(300)
        t('propofol < 16 anos: contraindicado e sem botão de adicionar', pg.locator('#rxres .alertbar').count()==1 and pg.locator('#rxadd').count()==0)
        # sem peso: não assume
        pg.select_option('#rxpt',label=pg.locator('#rxpt option:has-text("Sem Peso")').inner_text()); pg.wait_for_timeout(300); pick(pg,'vaso','noradrenalina'); pg.fill('#rxdose','0.1'); pg.wait_for_timeout(300)
        t('sem peso registado: recusa e explica', 'não assume peso' in pg.inner_text('#main'))
        # modo livre
        pg.select_option('#rxpt',''); pg.wait_for_timeout(300); pg.fill('#rxfw','80'); pg.locator('#rxfw').blur(); pg.wait_for_timeout(300); pick(pg,'vaso','noradrenalina'); pg.fill('#rxdose','0.1'); pg.wait_for_timeout(300)
        t('modo livre: 80 kg = 6,00 ml/h e indica que não é guardado', '6,00 ml/h' in pg.inner_text('#rxres') and 'não fica guardado' in pg.inner_text('#main').lower() or 'nada fica guardado' in pg.inner_text('#main').lower())
        # lista + anulação
        pg.click('.tab[data-tab=lista]'); pg.wait_for_timeout(500); t('lista de prescrições mostra a prescrição', 'RX-' in pg.inner_text('#rxl'))
        pg.locator('#rxl tr.clk').first.click(); pg.wait_for_timeout(400); pg.click('#mod button:has-text("Anular prescrição")'); pg.wait_for_timeout(300); pg.fill('#f_vr','engano de doente'); pg.fill('#f_pin',PIN); pg.click('#mod button[data-save]'); pg.wait_for_timeout(800)
        t('prescrição anulada fica na lista como Anulada', 'Anulada' in pg.inner_text('#rxl'))
        # ---- layout nos 2 modos e 2 resoluções, 3 abas
        for vw,vh in [(1366,768),(1920,1080)]:
            pg.set_viewport_size({'width':vw,'height':vh}); okp=True
            for mode in (0,1):
                ensure(pg,mode==1)
                for tab in ['elab','lista','doente']:
                    pg.click('.tab[data-tab=%s]'%tab); pg.wait_for_timeout(300); okp=okp and noh(pg)
            t('sem scroll horizontal %dx%d nos 2 modos e 3 abas'%(vw,vh), okp)
        pg.set_viewport_size({'width':1366,'height':768}); ensure(pg,True); pg.click('.tab[data-tab=elab]'); pg.wait_for_timeout(300); pg.screenshot(path='/tmp/rx_dark.png')
        t('modo noturno: fundo do cartão da calculadora escuro', pg.evaluate("getComputedStyle(document.querySelector('.rxp')).backgroundColor")=='rgb(26, 34, 51)')
        t('sem erros JS', not errs)
        if errs: print(errs)
        b.close()
finally: srv.kill()
print(f'{ok} ok, {bad} falhas'); sys.exit(1 if bad else 0)
