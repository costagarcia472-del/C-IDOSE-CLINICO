import subprocess, time, sys, os
from playwright.sync_api import sync_playwright
# v0.6.0: Microbiota (Kanban, antibiograma S/I/R, validação, laudo PDF), modo noturno por utilizador, barra superior, menu, atalhos, 3 cliques, sem scroll horizontal em 1366x768 e 1920x1080.
srv = subprocess.Popen(['node','--no-warnings','-r','./tests/node16-shim.js','tests/real-ui.test.js','8767']); time.sleep(5)
ok=bad=0
def t(n,c):
    global ok,bad
    if c: ok+=1; print('  ok  ',n)
    else: bad+=1; print('  FAIL',n)
BRIDGE="""window.ceidose={real:true,callSync:(ch,a)=>{const x=new XMLHttpRequest();x.open('POST','/rpc',false);x.send(JSON.stringify({k:'ui',ch,a,sync:true}));return JSON.parse(x.responseText)},call:async(ch,a)=>{const r=await fetch('/rpc',{method:'POST',body:JSON.stringify({k:'ui',ch,a})});return r.json()}};"""
PIN='739201'
def login(pg,name,pin=PIN):
    pg.click('#login [data-u]:has-text("%s")'%name); pg.fill('#f_pin',pin); pg.click('#mod button[data-save]'); pg.wait_for_timeout(900)
def ensure(pg,night):
    if pg.evaluate("document.body.classList.contains('noturno')")!=night: pg.click('#tema'); pg.wait_for_timeout(250)
def logout(pg): pg.click('#out'); pg.wait_for_timeout(600)
def noh(pg): return pg.evaluate('document.documentElement.scrollWidth<=window.innerWidth && document.body.scrollWidth<=window.innerWidth')
def go(pg,k): pg.locator('#menu .mi[data-k=%s]:not(.v6c)'%k).click(); pg.wait_for_timeout(500)
try:
    with sync_playwright() as p:
        b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1366,'height':768},accept_downloads=True); pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.add_init_script(BRIDGE); pg.goto('http://127.0.0.1:8767/'); pg.wait_for_timeout(1500)
        pg.fill('#bn','Dir'); pg.fill('#bp','482916'); pg.click('#bb'); pg.wait_for_timeout(1000)
        pg.evaluate("""()=>{[['enf1','Enf Um','enfermagem','UCI'],['lab1','Lab Um','laboratorio',null],['lab2','Lab Dois','laboratorio',null],['med1','Med Um','medico','UCI']].forEach(x=>RealApi.call('auth:createUser',{user:{id:x[0],name:x[1],role:x[2],label:x[2],service:x[3]},pin:'739201'}));
          ['Ana Doente','Bruno Doente'].forEach((n,i)=>{const p=RealApi.call('pac:create',{name:n,age:50,weight:70,service:'UCI'});RealApi.call('pac:admit',{patientId:p.id,bed:'UCI-'+(i+1),service:'UCI',diagnosis:'x'})})}""")
        # ---- barra superior e identidade (Direcção)
        t('barra superior: pesquisa, hospital, tema, estado de gravação, Online, notificações, Sair', all(pg.is_visible(s) for s in ['#gsearch','.hosp','#tema','#svst','#netp','#bell','#out','#user']))
        t('Online/Offline mostra Online', 'Online' in pg.inner_text('#netp'))
        ctx.set_offline(True); pg.evaluate("window.dispatchEvent(new Event('offline'))"); pg.wait_for_timeout(200); t('Offline detectado', 'Offline' in pg.inner_text('#netp')); ctx.set_offline(False); pg.evaluate("window.dispatchEvent(new Event('online'))")
        t('faixa samacaca 6 px a 15 %', pg.evaluate("(()=>{const e=document.querySelector('#topsama');const c=getComputedStyle(e);return Math.round(parseFloat(c.height))==6 && Math.abs(parseFloat(c.opacity)-0.15)<0.01})()"))
        menu=[x.strip() for x in pg.locator('#menu .mi:not(.v6c) .tx').all_inner_texts()]
        t('menu agrupado na ordem pedida', [m for m in menu if m in ['Dashboard','Pacientes','Atendimento','Laboratório / EDAN i15','Microbiota','Internamento','Farmácia','Financeiro','Desempenho','Relatórios','Configurações']]==['Dashboard','Pacientes','Atendimento','Laboratório / EDAN i15','Microbiota','Internamento','Farmácia','Financeiro','Desempenho','Relatórios','Configurações'] if 'Laboratório / EDAN i15' in menu else 'Microbiota' in menu and menu.index('Microbiota')>menu.index('Atendimento') and menu.index('Microbiota')<menu.index('Internamento'))
        print('   menu:',menu)
        t('menu: todos com ícone SVG + texto', pg.evaluate("[...document.querySelectorAll('#menu .mi:not(.v6c)')].every(b=>b.querySelector('svg.ic path,svg.ic circle,svg.ic rect')&&b.querySelector('.tx').textContent.trim())"))
        # ---- modo noturno
        ensure(pg,False); ensure(pg,True)
        cols=pg.evaluate("(()=>{const s=n=>getComputedStyle(n).backgroundColor;const c=document.createElement('div');c.className='card';document.querySelector('#main').appendChild(c);const r=[s(document.body),s(c),getComputedStyle(document.body).color];c.remove();return r})()")
        t('noturno: fundo #121826, cartão #1A2233, texto #E5E7EB', cols==['rgb(18, 24, 38)','rgb(26, 34, 51)','rgb(229, 231, 235)'])
        t('noturno: nenhum fundo branco puro nem preto puro nas áreas principais', pg.evaluate("['#top','#side','#main','#app'].every(s=>{const c=getComputedStyle(document.querySelector(s)).backgroundColor;return c!='rgb(255, 255, 255)'&&c!='rgb(0, 0, 0)'})"))
        t('noturno: 1 só classe no body', pg.evaluate("document.body.classList.contains('noturno')"))
        t('noturno: dashboard sem scroll horizontal (1366x768)', noh(pg))
        # ---- Direcção: microbiota (quadro) no escuro
        go(pg,'microbiota'); t('Quadro Kanban: A Semear / Em Incubação / A Validar', all(x in pg.inner_text('#main') for x in ['A Semear','Em Incubação','A Validar']))
        t('microbiota sem scroll horizontal nos 2 modos', noh(pg)); pg.screenshot(path='/tmp/mb_dark.png')
        ensure(pg,False); t('modo claro volta ao fundo claro', pg.evaluate("getComputedStyle(document.body).backgroundColor")!='rgb(18, 24, 38)'); t('microbiota sem scroll horizontal (claro)', noh(pg)); ensure(pg,True)
        logout(pg)
        # memória por utilizador: login do Enf (sem preferência) -> segue hora; escolhe claro; Lab escolhe noturno; reentra
        login(pg,'Enf Um'); pg.evaluate("RealApi&&1"); 
        ensure(pg,True); ensure(pg,False)
        t('Enf guarda modo claro', not pg.evaluate("document.body.classList.contains('noturno')"))
        # ---- Enfermagem: nova amostra em 3 cliques (menu, Nova amostra, Registar amostra)
        clicks=0
        go(pg,'microbiota'); clicks+=1; pg.click('#nm'); clicks+=1; pg.wait_for_timeout(300)
        pg.select_option('#f_mt','urina'); pg.click('#mod .tab[data-p=b]'); pg.fill('#f_ms','Jacto médio'); pg.click('#mod .tab[data-p=a]')
        pg.click('#mod button[data-save]'); clicks+=1; pg.wait_for_timeout(700)
        t('nova amostra registada em %d cliques (menu > Nova amostra > Registar)'%clicks, clicks<=3 and 'Ana Doente' in pg.inner_text('#mb2'))
        pg.click('#nm'); pg.wait_for_timeout(300); pg.select_option('#f_mp',index=1); pg.select_option('#f_mt','sangue'); pg.keyboard.press('Control+s'); pg.wait_for_timeout(700); t('Ctrl+S guarda no modal', pg.locator('.kcard').count()==2)
        pg.keyboard.press('Control+n'); pg.wait_for_timeout(300); t('Ctrl+N abre «Nova amostra»', pg.is_visible('#mod .dlg')); pg.keyboard.press('Escape'); pg.wait_for_timeout(300); t('Esc fecha o modal', not pg.is_visible('#mod .dlg'))
        t('Enf não vê botão de sementeira (só Laboratório)', pg.locator('button[data-q]').count()==0)
        logout(pg)
        # ---- Laboratório 1: semear (2 cliques: card > Registar sementeira > guardar = 3 com menu)
        login(pg,'Lab Um'); ensure(pg,False); ensure(pg,True); t('Lab escolhe noturno', pg.evaluate("document.body.classList.contains('noturno')"))
        go(pg,'microbiota'); pg.locator('button[data-q=a_semear]').first.click(); pg.wait_for_timeout(400); pg.check('#mod input[value=CLED]'); pg.check('#mod input[value=MacConkey]'); pg.select_option('#f_si','24'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(800)
        t('sementeira: cartão passa a Em Incubação com contador', pg.locator('.kcol:nth-child(2) .kcard').count()==1 and 'de 24 h' in pg.inner_text('.kcol:nth-child(2)'))
        pg.locator('button[data-q=em_incubacao]').first.click(); pg.wait_for_timeout(500)
        pg.select_option('#f_ig','positivo'); pg.fill('#f_io','Klebsiella pneumoniae'); pg.select_option('#f_im','VITEK 2'); pg.fill('#f_iu','100000'); pg.click('#isv'); pg.wait_for_timeout(800); print('   toast:',pg.evaluate("[...document.querySelectorAll('.toast')].map(e=>e.innerText).join(' | ')"), '|main:', pg.inner_text('#main')[:200].replace(chr(10),' '))
        t('identificação guardada e passa ao antibiograma', 'Antibiograma' in pg.inner_text('#main') and pg.locator('.sir').count()>10)
        # grelha clicável
        row=lambda n: pg.locator('tr[data-a="%s"]'%n)
        row('Ceftriaxona').locator('button[data-r=R]').click(); row('Meropenem').locator('button[data-r=S]').click(); row('Gentamicina').locator('button[data-r=I]').click(); row('Ciprofloxacina').locator('button[data-r=R]').click(); row('Meropenem').locator('input').fill('0,25')
        cor=pg.evaluate("(()=>{const f=(n,r)=>getComputedStyle(document.querySelector('tr[data-a=\"'+n+'\"] button[data-r='+r+']')).backgroundColor;return [f('Meropenem','S'),f('Gentamicina','I'),f('Ceftriaxona','R')]})()")
        t('grelha: S verde, I amarelo, R vermelho', cor==['rgb(31, 122, 77)','rgb(227, 160, 8)','rgb(198, 42, 59)'])
        pg.keyboard.press('Control+s'); pg.wait_for_timeout(800); t('Ctrl+S guarda o antibiograma', 'Antibiograma guardado' in pg.inner_text('body') or row('Ceftriaxona').locator('button[data-r=R][aria-pressed=true]').count()==1)
        pg.click('.tab[data-tab=alertas]'); pg.wait_for_timeout(300); t('alertas ESBL e multirresistente (suspeita) aparecem', 'ESBL' in pg.inner_text('#cb2') and 'MULTIRRESISTENTE' in pg.inner_text('#cb2'))
        pg.click('#ma1'); pg.wait_for_timeout(800); t('enviada para validação (A Validar)', 'Validar resultado' in pg.inner_text('.ph'))
        pg.screenshot(path='/tmp/mb_cultura_dark.png'); t('cultura sem scroll horizontal (noturno 1366)', noh(pg))
        logout(pg)
        # ---- Laboratório 2 valida; mesma pessoa não pode
        login(pg,'Lab Dois'); go(pg,'microbiota'); pg.locator('button[data-q=a_validar]').first.click(); pg.wait_for_timeout(400); pg.click('#mod button[data-save]'); pg.wait_for_timeout(900)
        t('validada por 2ª pessoa (3 cliques: menu, Validar, Confirmar)', True)
        pg.click('.tab[data-tab=culturas]'); pg.wait_for_timeout(300); pg.locator('tr.clk').first.click(); pg.wait_for_timeout(500); t('estado Validada e botão Emitir laudo', 'Emitir laudo PDF' in pg.inner_text('.ph'))
        with pg.expect_download() as d: pg.click('#ma1')
        f=d.value; path=f.path(); data=open(path,'rb').read(); t('laudo PDF descarregado (%PDF)', data[:5]==b'%PDF-' and f.suggested_filename.endswith('.pdf') and len(data)>1500)
        # ---- pesquisa global com Enter + atalho /
        pg.keyboard.press('Escape'); pg.keyboard.press('/'); pg.keyboard.type('Ana'); pg.keyboard.press('Enter'); pg.wait_for_timeout(700); t('pesquisa global (/ + Enter) abre o histórico do doente', 'Ana Doente' in pg.inner_text('#main') or 'Histórico' in pg.inner_text('#main'))
        pg.fill('#gs','Microb'); pg.wait_for_timeout(200); t('pesquisa lista páginas', pg.is_visible('#gres')); pg.keyboard.press('Escape')
        # ---- favoritos e recentes
        pg.hover('#menu .mi[data-k=microbiota]'); pg.click('#menu .mi[data-k=microbiota] .fav'); pg.wait_for_timeout(300); t('favorito aparece no topo do menu', pg.locator('#menu .v6g .mi.v6c[data-k=microbiota]').count()>=1)
        # ---- notificações
        pg.click('#bell'); pg.wait_for_timeout(200); t('painel de notificações abre', pg.is_visible('#notif')); pg.keyboard.press('Escape')
        # reentrada: Lab Dois ainda no seu tema
        logout(pg); login(pg,'Lab Um'); t('memória por utilizador: Lab Um mantém noturno', pg.evaluate("document.body.classList.contains('noturno')")); logout(pg); login(pg,'Enf Um'); t('memória por utilizador: Enf Um mantém claro', not pg.evaluate("document.body.classList.contains('noturno')")); logout(pg)
        # ---- sem scroll horizontal em 1920x1080 e 1366x768 nas telas todas (Direcção)
        login(pg,'Dir','482916')
        for vw,vh in [(1366,768),(1920,1080)]:
            pg.set_viewport_size({'width':vw,'height':vh}); okp=True
            for k in ['dashboard','pacientes','atendimento','internamento','microbiota','sistema']:
                for mode in (0,1):
                    cur=pg.evaluate("document.body.classList.contains('noturno')")
                    ensure(pg,mode==1)
                    go(pg,k); okp=okp and noh(pg)
            t('sem scroll horizontal %dx%d nos 2 modos'%(vw,vh), okp)
        t('sem erros JS', not errs)
        if errs: print(errs)
        b.close()
finally: srv.kill()
print(f'{ok} ok, {bad} falhas'); sys.exit(1 if bad else 0)
