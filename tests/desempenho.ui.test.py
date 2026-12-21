from playwright.sync_api import sync_playwright
import re
URL='file:///home/claude/CEIDOSE_V6_LAYOUT_DEMO.html'; SH='/tmp/claude-0/shots/'
res=[]; errs=[]
def ok(n,c,d=''): res.append(bool(c)); print(('ok   ' if c else 'FAIL ')+n+(' '+str(d) if (d and not c) else ''))
def login(pg,u):
    pg.wait_for_selector('#splash',state='detached',timeout=6000); pg.click(f'[data-u={u}]'); pg.wait_for_selector('#main h1')
def goto(pg): pg.click('.mi[data-k=desempenho]'); pg.wait_for_selector('#pbody')
def hs(pg): return pg.evaluate('document.documentElement.scrollWidth>innerWidth || document.body.scrollWidth>innerWidth')
def over(pg): return pg.evaluate('''()=>{const W=innerWidth,bad=[];document.querySelectorAll("#main *,#top *").forEach(e=>{if(e.closest(".tw")||e.closest("svg"))return;const r=e.getBoundingClientRect();if(r.width&&r.right>W+1)bad.push(e.tagName+"."+e.className+":"+Math.round(r.right))});return bad.slice(0,5)}''')
with sync_playwright() as p:
    b=p.chromium.launch()
    def page(w,h,u):
        pg=b.new_page(viewport={'width':w,'height':h}); pg.on('pageerror',lambda e:errs.append(str(e))); pg.goto(URL); login(pg,u); return pg
    pg=page(1366,768,'u4'); ok('menu Desempenho visível para a Direcção', pg.locator('.mi[data-k=desempenho]').count()==1)
    goto(pg); pg.wait_for_selector('#pres .kpi')
    ok('Direcção: 3 separadores', pg.locator('.tab').count()==3)
    ok('KPIs individuais visíveis (8 cartões)', pg.locator('#pres .kpi').count()==8)
    ok('sem scroll horizontal 1366', not hs(pg))
    pg.screenshot(path=SH+'perf-ind-1366.png')
    n1=pg.inner_text('#pres h2'); pg.select_option('#pfp', index=3); pg.wait_for_selector('#pres .kpi'); ok('mudar profissional muda o ecrã', pg.inner_text('#pres h2')!=n1)
    pg.select_option('#pfr','enfermeiro'); pg.wait_for_selector('#pres .kpi'); ok('filtro função limita profissionais', pg.locator('#pfp option').count()==3, pg.locator('#pfp option').count())
    pg.select_option('#pfs','UCI'); pg.wait_for_selector('#pres .kpi'); ok('filtro serviço', pg.locator('#pfp option').count()==2)
    pg.select_option('#pfg','semana'); pg.wait_for_selector('#pres .kpi'); ok('agrupar por semana', 'W4' in pg.inner_text('#pres') or '-W' in pg.inner_text('#pres') or pg.locator('#pres tbody tr').count()>0)
    txt=pg.inner_text('#main'); ok('sem nomes de doentes no ecrã', 'Doente' not in txt)
    pg.click('[data-tab=cmp]'); pg.wait_for_selector('#pres table'); ok('comparativo respeita filtros (1 linha com função+serviço)', pg.locator('#pres tbody tr').count()==1); pg.select_option('#pfr',''); pg.select_option('#pfs',''); pg.wait_for_selector('#pres table'); ok('comparativo por serviço com linhas', pg.locator('#pres tbody tr').count()>=3)
    pg.select_option('#pfb','funcao'); pg.wait_for_selector('#pres table'); ok('comparativo por função: 4 funções', pg.locator('#pres tbody tr').count()==4, pg.locator('#pres tbody tr').count())
    pg.screenshot(path=SH+'perf-cmp-1366.png')
    with pg.expect_download() as d: pg.click('#xl')
    ok('exportação CSV descarrega', d.value.suggested_filename.endswith('.csv'))
    pg.click('[data-tab=log]'); pg.wait_for_selector('#lt table'); lg=pg.inner_text('#lt')
    ok('log mostra consulta, comparativo e exportação', 'consulta-individual' in lg and 'comparativo' in lg and 'exportacao' in lg)
    pg.screenshot(path=SH+'perf-log-1366.png'); pg.close()
    # profissional: só o seu
    pg=page(1366,768,'u1'); goto(pg); pg.wait_for_selector('#pres .kpi')
    ok('enfermeira: só separador Individual', pg.locator('.tab').count()==1)
    ok('enfermeira: só o seu nome, seletor bloqueado', pg.locator('#pfp option').count()==1 and pg.is_disabled('#pfp') and 'Ana' in pg.inner_text('#pres h2'))
    ok('enfermeira: sem filtros de função/serviço', pg.locator('#pfr').count()==0)
    pg.close()
    pg=page(1366,768,'u7'); goto(pg); pg.wait_for_selector('#pres .kpi'); ok('chefe vê comparativo mas só os 3 profissionais do SEU serviço (UCI)', pg.locator('.tab').count()==2 and pg.locator('#pfp option').count()==3, pg.locator('#pfp option').count()); pg.click('[data-tab=cmp]'); pg.wait_for_selector('#pres table'); ok('chefe: comparativo só tem o seu serviço', pg.locator('#pres tbody tr').count()==1 and 'UCI' in pg.inner_text('#pres tbody') and pg.locator('#pfs option').count()==2, pg.inner_text('#pres tbody')); pg.click('[data-tab=ind]'); pg.wait_for_selector('#pres .kpi'); ok('chefe não vê o log', pg.locator('[data-tab=log]').count()==0); pg.close()
    pg=page(1366,768,'u6'); ok('Facturação sem menu Desempenho', pg.locator('.mi[data-k=desempenho]').count()==0); pg.close()
    # 360px
    for u in ['u4','u1']:
        pg=page(360,740,u); pg.click('#mb'); goto(pg); pg.wait_for_selector('#pres .kpi')
        ok(f'360px ({u}): sem scroll horizontal', not hs(pg)); ok(f'360px ({u}): nada fora do ecrã', not over(pg), over(pg))
        if u=='u4': pg.click('[data-tab=cmp]'); pg.wait_for_selector('#pres table'); ok('360px comparativo sem scroll horizontal da página', not hs(pg)); pg.screenshot(path=SH+'perf-cmp-360.png')
        else: pg.wait_for_timeout(500); pg.screenshot(path=SH+'perf-ind-360.png')
        pg.close()
    ok('sem erros JS', not errs, errs)
    b.close()
print(sum(res),'/',len(res)); raise SystemExit(0 if all(res) else 1)
