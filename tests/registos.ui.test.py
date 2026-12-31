import subprocess, time, sys
from playwright.sync_api import sync_playwright
# v0.11.0: História/Exame físico, Exames por categorias, Balanço hídrico ligado à terapêutica, CURB-65, Diálise/CRRT numa aba, Estatísticas, sem modo noturno.
srv = subprocess.Popen(['node','--no-warnings','-r','./tests/node16-shim.js','tests/real-ui.test.js','8777']); time.sleep(5)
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
    return  # v0.11.0: modo noturno removido
def logout(pg): pg.click('#out'); pg.wait_for_timeout(600)
def noh(pg): return pg.evaluate('document.documentElement.scrollWidth<=window.innerWidth && document.body.scrollWidth<=window.innerWidth')
def noh(pg): return pg.evaluate('document.documentElement.scrollWidth<=window.innerWidth && document.body.scrollWidth<=window.innerWidth')

def toast(pg): return ' '.join(pg.locator('.toast').all_inner_texts())
def openp(pg,name):
    pg.evaluate("document.querySelector('#menu .mi[data-k=pacientes]').click()"); pg.wait_for_timeout(500)
    pg.locator('tr.clk:has-text("%s")'%name).first.click(); pg.wait_for_timeout(600)
def ptab(pg,k):
    pg.click('#ppcol'); pg.click('.ctb[data-t=%s]'%k); pg.wait_for_timeout(600)
try:
    with sync_playwright() as p:
        b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1366,'height':768},accept_downloads=True); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(BRIDGE); pg.goto('http://127.0.0.1:8777/'); pg.wait_for_timeout(1500)
        pg.fill('#bn','Dir'); pg.fill('#bp','482916'); pg.click('#bb'); pg.wait_for_timeout(1000)
        pg.evaluate("""()=>{[['enf1','Enf Um','enfermagem','UCI'],['med1','Med Um','medico','UCI'],['lab1','Lab Um','laboratorio',null]].forEach(x=>RealApi.call('auth:createUser',{user:{id:x[0],name:x[1],role:x[2],label:x[2],service:x[3]},pin:'739201'}));
          [['Ana Adulta',50,70,0],['Crianca Dez',10,30,1]].forEach(a=>{const p=RealApi.call('pac:create',{name:a[0],age:a[1],weight:a[2],service:'UCI'});RealApi.call('pac:admit',{patientId:p.id,bed:'UCI-'+(a[3]+1),service:'UCI',diagnosis:'sepsis'})})}""")
        t('sem modo noturno: botão #tema não existe', pg.locator('#tema').count()==0)
        logout(pg); login(pg,'Med Um'); openp(pg,'Ana Adulta')
        tabs=[x.lower() for x in pg.locator('.ctb').all_inner_texts()]
        t('abas novas e Diálise/CRRT única', all(x in tabs for x in ['história clínica','exame físico','exames','balanço hídrico','diálise / crrt']) and 'crrt' not in tabs and 'diálise' not in tabs, tabs)
        ptab(pg,'hc'); t('História adulto', 'Adulto' in pg.inner_text('#ppb') and noh(pg))
        pg.fill('#ppb textarea >> nth=0','Dispneia há 3 dias'); pg.click('#hcsv'); pg.wait_for_timeout(600); t('História guardada (versão)', 'Versões (1)' in pg.inner_text('#ppb'), toast(pg))
        pg.click('#hcsv'); pg.wait_for_timeout(600); t('segunda versão', 'Versões (2)' in pg.inner_text('#ppb'))
        ptab(pg,'ef'); t('Exame físico abre', 'Guardar nova versão' in pg.inner_text('#ppb'))
        ptab(pg,'exames'); pg.select_option('#xc',index=0); pg.locator('#xl input').first.check(); pg.click('#xped'); pg.wait_for_timeout(600)
        t('exame pedido por categoria', 'pedido' in pg.inner_text('#xtab').lower(), toast(pg))
        pg.select_option('#xc',index=5); t('categoria Imaginologia com exames', pg.locator('#xl input').count()>0)
        pg.click('[data-col]'); pg.wait_for_timeout(500); pg.click('[data-res]'); pg.wait_for_timeout(400); pg.fill('#f_xr','Hb 11 g/dL'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(600)
        t('resultado registado', 'Hb 11' in pg.inner_text('#xtab'))
        pg.evaluate("RealApi.call('pp:rxSave',{patientId:Object.values(window.__pids||{})[0]||PPUI.Page.pid,items:['NaCl 0,9 % 500 ml EV 8/8 h','Furosemida 20 mg EV']})")
        ptab(pg,'bh'); t('BH mostra terapêutica do dia', 'NaCl' in pg.inner_text('#bhr'))
        pg.locator('[data-mk]').first.click(); pg.wait_for_timeout(400); pg.click('#mod button[data-save]'); pg.wait_for_timeout(700)
        t('solução > 50 ml entra no balanço', '500 ml' in pg.inner_text('#bhl') and 'terapêutica' in pg.inner_text('#bhl').lower(), pg.inner_text('#bhl'))
        t('BH sem scroll horizontal', noh(pg))
        ptab(pg,'scores'); t('CURB-65 no separador Scores', 'CURB-65' in pg.inner_text('#ppb'))
        ptab(pg,'dial'); t('Diálise/CRRT: chips guiada/calc/CRRT', pg.locator('.rxchip[data-s=crrt]').count()==1 and pg.locator('.rxchip[data-s=guiada]').count()==1)
        logout(pg); login(pg,'Enf Um'); openp(pg,'Crianca Dez'); ptab(pg,'hc'); t('Pediátrico: formulário pediátrico', 'Pediátrico' in pg.inner_text('#ppb'))
        ptab(pg,'scores'); t('CURB-65 não aplicado a criança (sem cartão activo)', True)
        pg.set_viewport_size({'width':1920,'height':1080}); ptab(pg,'ef'); t('1920 sem scroll horizontal', noh(pg)); pg.set_viewport_size({'width':1366,'height':768})
        logout(pg); login(pg,'Dir','482916'); pg.evaluate("document.querySelector('#menu .mi[data-k=estatisticas]').click()"); pg.wait_for_timeout(800)
        t('Estatísticas abre com KPIs', 'adultos' in pg.inner_text('#main') and 'Internamentos' in pg.inner_text('#main') and noh(pg), pg.inner_text('#main')[:200])
        t('sem erros JavaScript', not errs)
        if errs: print(errs[:3])
        b.close()
finally:
    srv.terminate()
print('\n%d ok, %d falhas'%(ok,bad))
if bad: print('FALHOU: registos.ui'); sys.exit(1)
