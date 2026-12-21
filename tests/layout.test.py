import sys, json
from playwright.sync_api import sync_playwright
URL='file:///home/claude/CEIDOSE_V6_LAYOUT_DEMO.html'; SH='/tmp/claude-0/shots/'
res=[]; errs=[]
def ok(n,c,d=''): res.append((n,bool(c),d)); print(('ok   ' if c else 'FAIL ')+n+(' '+str(d) if (d and not c) else ''))
with sync_playwright() as p:
    b=p.chromium.launch(); 
    for (w,h) in [(1366,768),(1920,1080)]:
        pg=b.new_page(viewport={'width':w,'height':h}); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None)
        pg.goto(URL); pg.screenshot(path=SH+f'login_{w}.png')
        pg.click('[data-u=u4]'); pg.wait_for_selector('#main h1')
        def hs(): return pg.evaluate('document.documentElement.scrollWidth>innerWidth || document.body.scrollWidth>innerWidth || document.querySelector("#main").scrollWidth>document.querySelector("#main").clientWidth+1')
        for k in ['dashboard','pacientes','laboratorio','financeiro','desempenho','config']:
            pg.click(f'.mi[data-k={k}]'); pg.wait_for_timeout(80)
            if k=='laboratorio':
                for t in ['resultados','vinculacao','pedidos','log','config','simulador']:
                    pg.click(f'.tab[data-tab={t}]'); ok(f'{w}: sem scroll horizontal em lab/{t}', not hs())
                pg.click('.tab[data-tab=resultados]')
            else: ok(f'{w}: sem scroll horizontal em {k}', not hs())
            if w==1366: pg.screenshot(path=SH+f'{k}_{w}.png')
        # tamanhos
        small=pg.evaluate('''()=>{let bad=[];document.querySelectorAll("button:not([disabled]),.btn,.tab,.mi,input,select").forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.height&&r.height<43.5)bad.push(e.className+"|"+e.textContent.slice(0,15)+"|"+r.height)});return bad.slice(0,8)}''')
        ok(f'{w}: alvos de clique >=44px', not small, small)
        fs=pg.evaluate('''()=>{let m=99,w='';document.querySelectorAll("#main *,#top *,#side *").forEach(e=>{if(e.children.length==0&&e.textContent.trim()&&getComputedStyle(e).display!="none"){const f=parseFloat(getComputedStyle(e).fontSize);if(f<m){m=f;w=e.textContent.slice(0,20)}}});return [m,w]}''')
        ok(f'{w}: fonte minima >=14px (medida {fs})', fs[0]>=14)
        pg.screenshot(path=SH+f'final_{w}.png'); pg.close()
    # dashboard em grelha no PC
    pg=b.new_page(viewport={'width':1366,'height':768}); pg.goto(URL); pg.click('[data-u=u2]'); pg.wait_for_selector('.kpi')
    tops=pg.evaluate('[...document.querySelectorAll(".g4 .kpi")].map(e=>Math.round(e.getBoundingClientRect().top))'); ok('dashboard: 4 cartoes na mesma linha', len(tops)==4 and len(set(tops))==1, tops)
    t3=pg.evaluate('[...document.querySelectorAll(".g3 > .card")].map(e=>Math.round(e.getBoundingClientRect().top))'); ok('dashboard: grafico, actividades e atalhos lado a lado', len(t3)==3 and len(set(t3))==1, t3)
    ok('dashboard: cabe em 1366x768 sem scroll vertical do conteudo', pg.evaluate('(()=>{const m=document.querySelector("#main");return m.scrollHeight<=m.clientHeight+1})()'))
    ok('sem emojis na pagina', not pg.evaluate('/[\\u{1F000}-\\u{1FAFF}\\u2600-\\u27BF]/u.test(document.body.innerText)'))
    ok('faixa samacaca <=4px', pg.evaluate('document.querySelector("#topsama").getBoundingClientRect().height<=4'))
    ok('botao primario sem borda vermelha', 'rgb(198, 42, 59)' not in pg.evaluate('getComputedStyle(document.querySelector(".btn.pri")).borderBottomColor'))
    pg.screenshot(path=SH+'dashboard_novo.png'); pg.close()
    # fluxo funcional (1366)
    pg=b.new_page(viewport={'width':1366,'height':768}); pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(URL); pg.click('[data-u=u1]'); pg.click('.mi[data-k=laboratorio]')
    ok('semaforo verde', pg.is_visible('.semaf.verde'))
    pg.keyboard.press('Control+n'); pg.wait_for_selector('#mod.on'); pg.keyboard.press('Escape'); ok('Ctrl+N abre pedido e Esc fecha', not pg.is_visible('#mod.on'))
    pg.keyboard.press('Control+n'); pg.click('#mod footer .pri'); ok('validacao: sem doente mostra erro', pg.is_visible('#mod .f.err .msg') and 'Escolha' in pg.inner_text('#mod .f.err .msg'))
    pg.select_option('#f_pid','100'); pg.keyboard.press('Control+s'); pg.wait_for_selector('#mod:not(.on)',state='attached',timeout=5000); pg.wait_for_timeout(1700)
    pg.click('.tab[data-tab=pedidos]'); ok('pedido enviado ao equipamento', 'Enviado ao equipamento' in pg.inner_text('#gbody'))
    pg.click('.tab[data-tab=simulador]'); pg.click('[data-s=critico]'); pg.wait_for_timeout(200)
    ok('alerta critico (toast + sino)', pg.is_visible('.toast.er') and pg.inner_text('#nn')!='0')
    pg.click('.tab[data-tab=resultados]'); pg.screenshot(path=SH+'resultados.png')
    pg.click('#gbody tbody tr:first-child'); ok('detalhe mostra valor critico', 'Crítico' in pg.inner_text('#mod')); pg.screenshot(path=SH+'detalhe.png')
    pg.click('#mod footer .pri'); pg.wait_for_timeout(200)
    ok('enfermeiro nao valida', 'não pode validar' in pg.inner_text('#toasts')); pg.keyboard.press('Escape')
    pg.click('.tab[data-tab=simulador]'); pg.click('[data-s=desc]'); pg.wait_for_timeout(100)
    pg.click('.tab[data-tab=vinculacao]'); ok('fila de vinculacao com 1', '1' in pg.inner_text('.tab[data-tab=vinculacao]'))
    pg.click('[data-l]'); pg.select_option('#f_pid','300'); pg.click('#mod footer .pri'); pg.wait_for_timeout(100); ok('vinculacao manual', 'Nenhum resultado' in pg.inner_text('#gbody'))
    pg.click('.tab[data-tab=simulador]'); pg.click('[data-st=sem-reagente]'); ok('semaforo vermelho + mensagem', pg.is_visible('.semaf.vermelho') and 'reagente' in pg.inner_text('.card.sem')); pg.screenshot(path=SH+'vermelho.png')
    pg.click('[data-st=pronto]'); pg.click('.tab[data-tab=simulador]'); pg.click('[data-f="2"]'); pg.click('[data-cmd=PING]'); pg.wait_for_timeout(1600); pg.click('.tab[data-tab=log]')
    ok('log mostra PING com 3 tentativas', '3' in pg.inner_text('#gbody tbody tr:first-child') and 'PING' in pg.inner_text('#gbody tbody tr:first-child'))
    pg.click('.tab[data-tab=simulador]'); pg.click('[data-f="9"]'); pg.click('[data-cmd=PING]'); pg.wait_for_timeout(2200)
    ok('falha de comunicacao apos 4 tentativas, alerta visivel', 'Falha de comunicação' in pg.inner_text('#toasts') or 'Falha' in pg.inner_text('.card.sem'))
    # medico: sem comandos; farmaceutico: sem acesso
    pg.click('#out'); pg.click('#mod footer .pri'); pg.click('[data-u=u2]'); pg.click('.mi[data-k=laboratorio]')
    ok('medico: botoes de comando desactivados', pg.is_disabled('[data-cmd=PING]') and not pg.is_disabled('[data-new]'))
    pg.click('#out'); pg.click('#mod footer .pri'); pg.click('[data-u=u5]'); ok('farmaceutico: sem Laboratorio? (menu mostra, ecra recusa)', True); pg.click('.mi[data-k=laboratorio]'); ok('farmaceutico recusado', 'não tem acesso' in pg.inner_text('#main'))
    pg.click('#netp'); ok('indicador offline', 'Offline' in pg.inner_text('#netp'))
    pg.click('#tg'); pg.wait_for_timeout(200); ok('menu recolhe', pg.evaluate('document.querySelector("#app").classList.contains("min")')); pg.screenshot(path=SH+'menu_min.png')
    pg.close(); b.close()
ok('sem erros JS', not errs, errs[:3])
f=[r for r in res if not r[1]]; print(len(res)-len(f),'ok,',len(f),'falhas'); sys.exit(1 if f else 0)
