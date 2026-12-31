import subprocess, time, sys
from playwright.sync_api import sync_playwright
# v0.11.0: História/Exame físico, Exames por categorias, Balanço hídrico ligado à terapêutica, CURB-65, Diálise/CRRT numa aba, Estatísticas, sem modo noturno.
srv = subprocess.Popen(['node','--no-warnings','-r','./tests/node16-shim.js','tests/real-ui.test.js','8781']); time.sleep(5)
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
        pg.add_init_script(BRIDGE); pg.goto('http://127.0.0.1:8781/'); pg.wait_for_timeout(1500)
        pg.fill('#bn','Dir'); pg.fill('#bp','482916'); pg.click('#bb'); pg.wait_for_timeout(1000)
        pg.evaluate("""()=>{[['enf1','Enf Um','enfermagem','UCI'],['med1','Med Um','medico','UCI'],['lab1','Lab Um','laboratorio',null]].forEach(x=>RealApi.call('auth:createUser',{user:{id:x[0],name:x[1],role:x[2],label:x[2],service:x[3]},pin:'739201'}));
          [['Ana Adulta',50,70,0],['Crianca Dez',10,30,1]].forEach(a=>{const p=RealApi.call('pac:create',{name:a[0],age:a[1],weight:a[2],service:'UCI'});RealApi.call('pac:admit',{patientId:p.id,bed:'UCI-'+(a[3]+1),service:'UCI',diagnosis:'sepsis'})})}""")
        logout(pg); login(pg,'Med Um'); openp(pg,'Ana Adulta')
        # --- várias secções abertas
        pg.click('.ctb[data-t=hc]'); pg.click('.ctb[data-t=exames]'); pg.click('.ctb[data-t=bh]'); pg.wait_for_timeout(700)
        vis=lambda k: pg.locator('[data-sec=%s] .pp-sb'%k).is_visible()
        t('abrir várias secções ao mesmo tempo (Processo, História, Exames, Balanço)', all(vis(k) for k in ['ficha','hc','exames','bh']))
        ids=pg.evaluate("(()=>{const m={};document.querySelectorAll('[id]').forEach(e=>m[e.id]=(m[e.id]||0)+1);return Object.keys(m).filter(k=>m[k]>1)})()")
        t('sem ids duplicados com várias secções abertas', not ids, ids)
        t('sem scroll horizontal com várias secções', noh(pg))
        pg.click('[data-sec=hc] .pp-sh'); pg.wait_for_timeout(200)
        t('minimizar uma secção esconde-a e as outras ficam', not vis('hc') and vis('exames') and pg.get_attribute('.ctb[data-t=hc]','aria-expanded')=='false')
        pg.click('[data-sec=hc] .pp-sh'); t('voltar a abrir', vis('hc'))
        pg.click('#ppcol'); pg.wait_for_timeout(200); t('Minimizar todas', not any(vis(k) for k in ['ficha','hc','exames','bh']))
        # --- rascunho automático: História
        pg.click('.ctb[data-t=hc]'); pg.wait_for_timeout(500)
        pg.fill('[data-sec=hc] textarea >> nth=0','Tosse seca e febre desde ontem'); pg.wait_for_timeout(300)
        t('indicador «Rascunho guardado»', 'Rascunho' in pg.inner_text('#svst'))
        pg.click('[data-sec=hc] .pp-sh'); pg.click('.ctb[data-t=ef]'); pg.wait_for_timeout(300)
        pg.evaluate("PPUI.Page.draw()"); pg.wait_for_timeout(900)   # re-render completo (simula perder a página)
        pg.click('.ctb[data-t=hc]'); pg.wait_for_timeout(900)
        t('rascunho recuperado após recarregar a secção', 'Tosse seca' in pg.input_value('[data-sec=hc] textarea >> nth=0'))
        t('aviso de rascunho recuperado', 'recuperado' in toast(pg).lower())
        # --- guardar limpa o rascunho
        pg.click('[data-sec=hc] #hcsv'); pg.wait_for_timeout(1200)
        n=pg.evaluate("Object.keys(localStorage).filter(k=>k.indexOf('ceidose.rascunho.')===0&&k.indexOf('|hc')>0).length")
        t('guardar o registo limpa o rascunho', n==0, n)
        pg.click('.ctb[data-t=ficha]'); pg.wait_for_timeout(500)
        # --- modal opaco e com rascunho
        pg.click('#pe'); pg.wait_for_timeout(500)
        t('janela (modal) com fundo branco opaco', pg.evaluate("getComputedStyle(document.querySelector('#mod .dlg')).backgroundColor")=='rgb(255, 255, 255)')
        pg.fill('#f_ep','Seguro Exemplo SA'); pg.wait_for_timeout(300); pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
        pg.click('#pe'); pg.wait_for_timeout(900)
        t('texto da janela recuperado ao reabrir', pg.input_value('#f_ep')=='Seguro Exemplo SA', pg.input_value('#f_ep'))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        # --- rascunho recuperado depois de recarregar a aplicação toda
        pg.reload(); pg.wait_for_timeout(1500)
        keys=pg.evaluate("Object.keys(localStorage).filter(k=>k.indexOf('ceidose.rascunho.')===0).length")
        t('rascunho persiste no armazenamento local (sobrevive a recarregar)', keys>=1, keys)
        # --- guardar limpa o rascunho
        b.close()
finally:
    srv.terminate()
print('\n%d ok, %d falhas'%(ok,bad))
if bad: print('FALHOU: layout.ui'); sys.exit(1)
