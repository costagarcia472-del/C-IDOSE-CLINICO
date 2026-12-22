import subprocess, time, sys
from playwright.sync_api import sync_playwright
srv = subprocess.Popen(['node','--no-warnings','-r','./tests/node16-shim.js','tests/real-ui.test.js','8765']); time.sleep(5)
ok=bad=0
def t(n,c):
    global ok,bad
    if c: ok+=1; print('  ok  ',n)
    else: bad+=1; print('  FAIL',n)
BRIDGE="""window.ceidose={real:true,callSync:(ch,a)=>{const x=new XMLHttpRequest();x.open('POST','/rpc',false);x.send(JSON.stringify({k:'ui',ch,a,sync:true}));return JSON.parse(x.responseText)},call:async(ch,a)=>{const r=await fetch('/rpc',{method:'POST',body:JSON.stringify({k:'ui',ch,a})});return r.json()}};"""
try:
    with sync_playwright() as p:
        b=p.chromium.launch(); pg=b.new_page(viewport={'width':360,'height':740}); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:errs.append(m.text) if 'Content Security Policy' in m.text else None)
        pg.add_init_script(BRIDGE); pg.goto('http://127.0.0.1:8765/'); pg.wait_for_timeout(1500)
        t('primeiro arranque pede criação da Direcção', 'Primeiro arranque' in pg.inner_text('#login'))
        pg.fill('#bn','Dir. Teste'); pg.fill('#bp','123456'); pg.click('#bb'); pg.wait_for_timeout(300)
        t('PIN fraco recusado (continua no login) e o erro aparece escrito no ecrã', pg.is_visible('#login') and 'simples' in pg.inner_text('#lerr') and pg.is_visible('#lerr'))
        pg.fill('#bp','1234567890'); pg.click('#bb'); pg.wait_for_timeout(300)
        t('sequência de 10 algarismos também recusada com mensagem visível', 'simples' in pg.inner_text('#lerr'))
        pg.fill('#bp','482916'); pg.click('#bb'); pg.wait_for_timeout(800)
        t('entra na aplicação', pg.is_visible('#app') and not pg.is_visible('#login'))
        t('menu da Direcção com as 11 áreas', pg.locator('#menu .mi').count()==11)
        t('sem texto de demonstração', 'demonstração' not in pg.inner_text('body').lower() and 'fictíci' not in pg.inner_text('body').lower())
        pg.click('#mb'); pg.wait_for_timeout(300); pg.locator('#menu .mi[data-k=sistema]').click(); pg.wait_for_timeout(500)
        t('Sistema: lista scores como NÃO validados', pg.locator('.avchip.er').count()>=10)
        t('v5 não configurado indicado', 'v5 não configurado' in pg.inner_text('#main'))
        t('sem scroll horizontal a 360px', pg.evaluate('document.documentElement.scrollWidth<=360'))
        pg.click('#mb'); pg.wait_for_timeout(300); pg.click('#out2'); pg.wait_for_timeout(400)
        t('sair volta ao login com lista de utilizadores', pg.locator('#login [data-u]').count()==1)
        pg.click('#login [data-u]'); pg.wait_for_timeout(300); pg.fill('#f_pin','000000'); pg.click('button[data-save]', timeout=3000); pg.wait_for_timeout(400)
        t('PIN errado recusado', pg.is_visible('#login'))
        t('sem erros JS', not errs)
        if errs: print(errs)
        b.close()
finally: srv.kill()
print(f'{ok} ok, {bad} falhas'); sys.exit(1 if bad else 0)
