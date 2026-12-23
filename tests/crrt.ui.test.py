import subprocess, time, sys
from playwright.sync_api import sync_playwright
# UCI > CRRT na interface real (360 px): sessão com as 3 máquinas, 3 evoluções com alerta PTM, balanço por turno e 24 h.
srv = subprocess.Popen(['node','--no-warnings','-r','./tests/node16-shim.js','tests/real-ui.test.js','8766']); time.sleep(5)
ok=bad=0
def t(n,c):
    global ok,bad
    if c: ok+=1; print('  ok  ',n)
    else: bad+=1; print('  FAIL',n)
BRIDGE="""window.ceidose={real:true,callSync:(ch,a)=>{const x=new XMLHttpRequest();x.open('POST','/rpc',false);x.send(JSON.stringify({k:'ui',ch,a,sync:true}));return JSON.parse(x.responseText)},call:async(ch,a)=>{const r=await fetch('/rpc',{method:'POST',body:JSON.stringify({k:'ui',ch,a})});return r.json()}};"""
PIN='739201'
def save(pg):
    pg.evaluate("document.querySelector('#mod button[data-save]').click()"); pg.wait_for_timeout(700)
def modal_open(pg): return pg.is_visible('#mod .dlg')
try:
    with sync_playwright() as p:
        b=p.chromium.launch(); pg=b.new_page(viewport={'width':360,'height':740}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(BRIDGE); pg.goto('http://127.0.0.1:8766/'); pg.wait_for_timeout(1500)
        pg.fill('#bn','Dir'); pg.fill('#bp','482916'); pg.click('#bb'); pg.wait_for_timeout(1000)
        pg.evaluate("""()=>{RealApi.call('auth:createUser',{user:{id:'enf1',name:'Enf Um',role:'enfermagem',label:'Enfermagem',service:'UCI'},pin:'739201'});
          RealApi.call('auth:createUser',{user:{id:'lab1',name:'Lab',role:'laboratorio',label:'Lab',service:null},pin:'739201'});
          const p=RealApi.call('pac:create',{name:'Doente CRRT',age:60,weight:70,service:'UCI'}); RealApi.call('pac:admit',{patientId:p.id,bed:'UCI-1',service:'UCI',diagnosis:'x'})}""")
        pg.click('#mb'); pg.wait_for_timeout(300); pg.click('#out2'); pg.wait_for_timeout(500)
        pg.click('#login [data-u]:has-text("Lab")'); pg.fill('#f_pin',PIN); pg.click('button[data-save]'); pg.wait_for_timeout(900)
        pg.click('#mb'); pg.wait_for_timeout(300); t('Laboratório não vê UCI › CRRT', pg.locator('#menu .mi[data-k=crrt]').count()==0)
        pg.click('#out2'); pg.wait_for_timeout(500); pg.click('#login [data-u]:has-text("Enf Um")'); pg.fill('#f_pin',PIN); pg.click('button[data-save]'); pg.wait_for_timeout(900)
        pg.click('#mb'); pg.wait_for_timeout(300); pg.locator('#menu .mi[data-k=crrt]').click(); pg.wait_for_timeout(500)
        t('tela UCI › CRRT abre', 'CRRT' in pg.inner_text('#main') and 'Nova sessão CRRT' in pg.inner_text('#main'))
        for i,(m,kit) in enumerate([('Fresenius 5008','__outro'),('Aquarius+','__outro'),('PrismaFlex','M100')]):
            pg.click('#ns'); pg.wait_for_timeout(400)
            pg.select_option('#f_cm',m); pg.wait_for_timeout(200)
            if kit=='__outro': pg.select_option('#f_ck','__outro'); pg.fill('#f_cko2','Kit '+m)
            else: pg.select_option('#f_ck',kit)
            pg.select_option('#f_ct',['CVVH','CVVHD','CVVHDF'][i]); pg.fill('#f_cpl','240'); pg.fill('#f_cbf','200'); pg.fill('#f_cd','1000'); pg.fill('#f_cpr','500'); pg.fill('#f_cpo','500'); pg.fill('#f_cf','100'); pg.fill('#f_pin',PIN)
            if i==0: t('objectivo (400 ml) e dose (30 ml/kg/h) automáticos', pg.inner_text('#cgo')=='400' and pg.inner_text('#cdo')=='30')
            if i==0: t('Fresenius sem kits no catálogo: só «Outro kit»', pg.locator('#f_ck option').count()==1)
            if i==2: t('PrismaFlex tem kits (M60…)', pg.locator('#f_ck option').count()>=7)
            if i==2: pg.select_option('#f_ca','Heparina'); pg.fill('#f_chr','8'); pg.fill('#f_chb','2')
            save(pg); t('sessão %s guardada'%m, not modal_open(pg))
            if i<2:
                pg.locator('tr.clk >> nth=0').click(); pg.wait_for_timeout(400); pg.click('#mod button:has-text("Terminar sessão")'); pg.wait_for_timeout(400); pg.fill('#f_pin',PIN); save(pg)
        t('3 sessões listadas, só a última em curso', pg.locator('tr.clk').count()==3 and pg.inner_text('#st').count('em curso')==1)
        pg.locator('tr.clk >> nth=0').click(); pg.wait_for_timeout(400)
        for ptm,la,da,ra in [(100,100,1000,500),(160,250,2000,1000),(150,400,3000,1500)]:
            pg.click('#mod button:has-text("Nova evolução")'); pg.wait_for_timeout(500)
            pg.fill('#f_ei','-120'); pg.fill('#f_er','90'); pg.fill('#f_ep',str(ptm)); pg.fill('#f_ed','20'); pg.fill('#f_el',str(la)); pg.fill('#f_eda',str(da)); pg.fill('#f_era',str(ra)); pg.fill('#f_pin',PIN)
            if ptm==160: t('PTM 160: aviso «Verificar filtro» no formulário', pg.is_visible('#eal'))
            if ptm==100: t('PTM 100: sem aviso', not pg.is_visible('#eal'))
            save(pg); pg.wait_for_timeout(600)
        t('detalhe mostra as 3 evoluções com 1 alerta «Verificar filtro»', pg.is_visible('#mod .dlg') and pg.inner_text('#mod').count('Verificar filtro')>=1 and pg.locator('#mod .card').count()>=3)
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        t('sem scroll horizontal (360 px) no detalhe/lista', pg.evaluate('document.documentElement.scrollWidth<=360'))
        pg.click('.tab[data-tab=balanco]'); pg.wait_for_timeout(500)
        pg.click('#be'); pg.wait_for_timeout(300); pg.select_option('#f_bc','soro'); pg.fill('#f_bm','500'); pg.fill('#f_pin',PIN); save(pg)
        pg.click('#bs'); pg.wait_for_timeout(300); pg.select_option('#f_bc','urina'); pg.fill('#f_bm','200'); pg.fill('#f_pin',PIN); save(pg); pg.wait_for_timeout(300)
        txt=pg.inner_text('#bt')
        t('balanço: 24 h = entradas 500+1500 reposição CRRT, saídas 200+400 perda CRRT', ('2000 ml' in txt) and ('600 ml' in txt) and ('+1400 ml' in txt))
        t('3 turnos + 24 h apresentados', all(x in txt for x in ['Manhã','Tarde','Noite','24 h']))
        pg.click('#be'); pg.wait_for_timeout(300); pg.fill('#f_bm','10'); pg.fill('#f_pin','000000'); save(pg); t('PIN errado: janela fica aberta e nada grava', modal_open(pg)); pg.click('#mod button:has-text("Cancelar")'); pg.wait_for_timeout(300)
        t('sem scroll horizontal (360 px) no balanço', pg.evaluate('document.documentElement.scrollWidth<=360'))
        t('sem erros JS', not errs)
        if errs: print(errs)
        b.close()
finally: srv.kill()
print(f'{ok} ok, {bad} falhas'); sys.exit(1 if bad else 0)
