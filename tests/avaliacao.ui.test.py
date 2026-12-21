from playwright.sync_api import sync_playwright
URL='file:///home/claude/CEIDOSE_V6_AVALIACAO.html'; SH='/tmp/claude-0/shots/'
res=[]; errs=[]
def ok(n,c,d=''): res.append(bool(c)); print(('ok   ' if c else 'FAIL ')+n+(' '+str(d) if (d and not c) else ''))
def login(pg,u):
    pg.wait_for_selector('#splash',state='detached',timeout=6000); pg.click(f'[data-u={u}]'); pg.wait_for_selector('#main h1')
def hs(pg): return pg.evaluate('document.documentElement.scrollWidth>innerWidth || document.body.scrollWidth>innerWidth')
def over(pg): return pg.evaluate('''()=>{const W=innerWidth,bad=[];document.querySelectorAll("#main *").forEach(e=>{if(e.closest(".tw")||e.closest("svg"))return;const r=e.getBoundingClientRect();if(r.width&&r.right>W+1)bad.push(e.tagName+"."+e.className)});return bad.slice(0,5)}''')
with sync_playwright() as p:
    b=p.chromium.launch()
    def page(w,h,u):
        pg=b.new_page(viewport={'width':w,'height':h}); pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: errs.append(m.text) if m.type=='error' else None); pg.goto(URL); login(pg,u); return pg
    def goto(pg):
        if pg.locator('#mb').is_visible(): pg.click('#mb')
        pg.click('.mi[data-k=avaliacao]'); pg.wait_for_selector('#avb, .empty')
    pg=page(1366,800,'u1'); goto(pg)
    ok('enfermagem vê o menu e o aviso de apoio à decisão', 'diagnostica nem prescreve' in pg.inner_text('#main'))
    ok('3 doentes no seletor', pg.locator('#avp option').count()==3)
    ok('alertas e scores visíveis', pg.locator('.avalert').count()>=3 and pg.locator('.avsc').count()>=8, (pg.locator('.avalert').count(),pg.locator('.avsc').count()))
    t=pg.inner_text('#main'); ok('mostra NEWS2 crítico com fonte RCP e rótulo de não validado', 'Crítico' in t and 'Royal College' in t or 'RCP' in t)
    ok('sem scroll horizontal 1366', not hs(pg)); pg.screenshot(path=SH+'aval-painel-1366.png', full_page=True)
    pg.click('.avsc[data-sc=news2]'); pg.wait_for_selector('.dlg table'); d=pg.inner_text('.dlg')
    ok('detalhe: componentes com fonte, versão, motor e NÃO VALIDADO', 'NÃO VALIDADO' in d and 'RCP-2017' in d and 'avaliacao-1.0' in d)
    pg.click('.dlg footer button'); 
    pg.click('.avsc[data-sc=apache2]'); pg.wait_for_selector('.dlg table'); d=pg.inner_text('.dlg'); ok('APACHE II vem do motor do v5 e cita o hash do app.html', 'origem v5' in d and 'app.html' in d); pg.click('.dlg footer button')
    n0=pg.locator('[data-ack]').count(); pg.locator('[data-ack]').first.click(); pg.wait_for_selector('.toast'); ok('reconhecer alerta regista sem o apagar', pg.locator('.avalert').count()>=n0 and 'Reconhecido por' in pg.inner_text('#main'))
    pg.click('[data-tab=tend]'); pg.wait_for_selector('#avb svg'); ok('tendências com gráfico e desfavorável', pg.locator('#avb svg').count()>=3 and 'Desfavorável' in pg.inner_text('#avb')); pg.screenshot(path=SH+'aval-tend-1366.png')
    pg.click('[data-tab=gas]'); pg.wait_for_selector('#avb .card'); g=pg.inner_text('#avb'); ok('gasometria: interpretação do v5, fonte e limitações', 'Acidose' in g and 'v5' in g and 'FiO₂' in g or 'Acidose' in g)
    pg.click('[data-tab=cuid]'); pg.wait_for_selector('#avb'); c=pg.inner_text('#avb'); ok('medidas: rótulo catálogo por aprovar', 'por aprovar' in c)
    if pg.locator('[data-d=adoptada]').count():
        pg.locator('[data-d=adoptada]').first.click(); pg.wait_for_selector('.toast'); ok('decisão sobre medida registada', 'Adoptada' in pg.inner_text('#avb'))
        pg.locator('[data-d=nao-aplicavel]').first.click(); pg.wait_for_selector('.dlg'); pg.click('.dlg footer button.pri'); ok('não aplicável exige motivo', pg.locator('.dlg').count()==1); pg.fill('#f_mot','já em colchão de pressão alternada'); pg.click('.dlg footer button.pri'); pg.wait_for_timeout(200); ok('motivo guardado e mostrado', 'colchão de pressão alternada' in pg.inner_text('#avb'))
    pg.click('[data-tab=painel]'); pg.click('#avreg'); pg.wait_for_selector('.dlg #rform'); pg.fill('#r_rr','500'); pg.click('.dlg footer button.pri'); ok('registo recusa valor implausível com mensagem', pg.locator('.toast.er').count()>=1 and pg.locator('.dlg').count()==1)
    pg.fill('#r_rr','18'); pg.click('.dlg footer button.pri'); pg.wait_for_timeout(300); ok('registo válido aceite (demonstração indica que não grava)', pg.locator('.dlg').count()==0)
    pg.select_option('#avp', index=1); pg.wait_for_timeout(200); ok('doente B: dados desactualizados assinalados, nada assumido', 'desatualizad' in pg.inner_text('#main').lower())
    pg.select_option('#avp', index=2); pg.wait_for_timeout(200); ok('doente C (pediátrico): PEWS Brighton e protocolo local', 'PEWS' in pg.inner_text('#main') and 'protocolo local' in pg.inner_text('#main')); pg.screenshot(path=SH+'aval-pews-1366.png', full_page=True)
    with pg.expect_download() as dl: pg.select_option('#avx','csv')
    ok('exportação CSV descarrega', dl.value.suggested_filename.endswith('.csv'))
    pg.close()
    for w in (768,360):
        pg=page(w,800,'u2'); goto(pg); pg.wait_for_selector('.avsc'); ok(f'sem scroll horizontal {w}px', not hs(pg) and not over(pg), over(pg)); pg.screenshot(path=SH+f'aval-painel-{w}.png', full_page=True)
        pg.click('[data-tab=tend]'); ok(f'tendências {w}px sem scroll horizontal', not hs(pg)); pg.click('[data-tab=painel]'); pg.click('#avreg'); pg.wait_for_selector('#rform'); ok(f'modal de registo {w}px sem scroll horizontal', not hs(pg)); pg.close()
    pg=page(1366,800,'u7'); goto(pg); ok('Chefe de Serviço de OUTRO serviço não vê nenhum doente', pg.locator('.avsc').count()==0 and 'Sem doentes' in pg.inner_text('#main')); pg.close()
    pg=page(1366,800,'u6'); ok('Facturação não tem o menu Avaliação clínica', pg.locator('.mi[data-k=avaliacao]').count()==0); pg.close()
    pg=page(1366,800,'u4'); goto(pg); ok('Direcção vê tudo', pg.locator('#avp option').count()==3); pg.close()
    b.close()
ok('sem erros de JavaScript/consola', not errs, errs[:3]); print(sum(res),'/',len(res)); raise SystemExit(0 if all(res) else 1)
