import subprocess, time, sys
from playwright.sync_api import sync_playwright
# v0.10.0: Processo do paciente (estrutura V5): separadores, Terapêutica V5, Gasometria V5, histórico, embutidos, permissões.
srv = subprocess.Popen(['node','--no-warnings','-r','./tests/node16-shim.js','tests/real-ui.test.js','8775']); time.sleep(5)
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
        pg.add_init_script(BRIDGE); pg.goto('http://127.0.0.1:8775/'); pg.wait_for_timeout(1500)
        pg.fill('#bn','Dir'); pg.fill('#bp','482916'); pg.click('#bb'); pg.wait_for_timeout(1000)
        pg.evaluate("""()=>{[['enf1','Enf Um','enfermagem','UCI'],['med1','Med Um','medico','UCI'],['lab1','Lab Um','laboratorio',null]].forEach(x=>RealApi.call('auth:createUser',{user:{id:x[0],name:x[1],role:x[2],label:x[2],service:x[3]},pin:'739201'}));
          [['Ana Adulta',50,70,0],['Crianca Dez',10,30,1]].forEach(a=>{const p=RealApi.call('pac:create',{name:a[0],age:a[1],weight:a[2],service:'UCI'});RealApi.call('pac:admit',{patientId:p.id,bed:'UCI-'+(a[3]+1),service:'UCI',diagnosis:'sepsis'})})}""")
        menu=pg.evaluate("[...document.querySelectorAll('#menu .mi:not(.v6c)')].map(x=>x.dataset.k)")
        t('menu sem Terapêutica, Calc. dialítica, Prescr. diálise nem CRRT', not any(k in menu for k in ['terapeutica','dialise','prescdial','crrt']), menu)
        logout(pg)
        # ---- Médico
        login(pg,'Med Um'); ensure(pg,False); openp(pg,'Ana Adulta')
        t('clicar no doente abre o Processo do paciente (não uma janela)', pg.locator('.pp-head').count()==1 and not pg.is_visible('#mod'))
        tabs=[x.lower() for x in pg.locator('.ctb').all_inner_texts()]
        t('separadores do V5 + intervenção clínica', all(x in tabs for x in ['processo','história clínica','exame físico','terapêutica','gasometria','exames','balanço hídrico','scores','procedimentos','administrações','diálise / crrt','microbiota']), tabs)
        ptab(pg,'terap')
        t('Terapêutica V5: calculadora à esquerda e Elaboração à direita', 'calculadora farmacológica' in pg.inner_text('#ppb').lower() and 'elaboração de terapêutica' in pg.inner_text('#ppb').lower() and pg.locator('#rxpt').count()==0)
        pg.click('.rxchip[data-c=vaso]'); pg.click('.rxdrug >> nth=0'); pg.wait_for_timeout(200); pg.fill('#rxdose','0.1'); pg.wait_for_timeout(500)
        t('calculadora usa o peso do processo (70 kg) e mostra débito', 'ml/h' in pg.inner_text('#rxres'))
        pg.click('#rxadd'); pg.wait_for_timeout(300); t('«Adicionar à prescrição» passa a linha para a lista V5', pg.locator('.rx-item-row').count()==1 and 'ml/h' in pg.inner_text('.rx-item-text'))
        pg.fill('#rxnew','Paracetamol 1 g EV 8/8 h'); pg.click('#rxaddi'); pg.wait_for_timeout(200); t('item de texto livre adicionado', pg.locator('.rx-item-row').count()==2)
        pg.evaluate("RealApi.call('rx:condAdd',{patientId:RealApi.cl.pacientes({}).find(x=>x.name==='Ana Adulta').id,cond:'asma_dpoc'})")
        pg.evaluate('PPUI.Page.draw()'); pg.wait_for_timeout(600); pg.fill('#rxnew','Propranolol 40 mg VO'); pg.click('#rxaddi'); pg.wait_for_timeout(300)
        t('alerta V5: beta-bloqueante em doente com asma/DPOC', 'asma/dpoc' in pg.inner_text('.rx-validate').lower())
        pg.click('#rxsv'); pg.wait_for_timeout(500); t('Guardar Rx grava no histórico', 'guardada' in toast(pg).lower() and pg.locator('.rx-hist-entry').count()==1)
        t('folha de impressão V5 na pré-visualização', 'PRESCRIÇÃO MÉDICA — UCI' in pg.inner_text('#rxsheet'))
        pg.click('.rx-hist-btn[data-c]'); pg.wait_for_timeout(300); t('Carregar traz os itens do histórico', pg.locator('.rx-item-row').count()==1 or pg.locator('.rx-item-row').count()==3)
        pg.click('.rx-hist-btn[data-a]'); pg.fill('#f_vr','engano de doente'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(500)
        pg.click('.rxchip[data-f=anuladas]'); pg.wait_for_timeout(200); t('anulação mantém o registo (filtro Anuladas)', pg.locator('.rx-hist-entry.anul').count()==1)
        # prescrição estruturada anterior aparece no histórico
        pg.evaluate("(()=>{const id=RealApi.cl.pacientes({}).find(x=>x.name==='Ana Adulta').id;RealApi.call('rx:prescribe',{patientId:id,pin:'739201',items:[{nome:'Paracetamol',dose:1,unidadeDose:'g',via:'IV',freq:'8/8 h'}]})})()")
        pg.evaluate('PPUI.Page.draw()'); pg.wait_for_timeout(500); ptab(pg,'terap'); pg.click('.rxchip[data-f=todas]'); pg.wait_for_timeout(200)
        t('histórico inclui as prescrições anteriores (estruturadas)', 'estruturada' in pg.inner_text('#rxhist'))
        # ---- Gasometria
        ptab(pg,'gaso')
        t('Gasometria V5: formulário, tipos e interpretação', pg.locator('#gv-ph').count()==1 and 'boston rules' in pg.inner_text('#ppb').lower())
        for k,v in dict(ph='7.25',pco2='30',po2='80',hco3='14',be='-10',fio2='40',na='140',cl='108',lac='4').items(): pg.fill('#gv-'+k,v)
        pg.wait_for_timeout(300); rt=pg.inner_text('#gaso-result').lower()
        t('interpretação ao vivo (acidose metabólica, hiato aniónico, P/F)', 'acidose metabólica' in rt and 'hiato' in rt and 'p/f' in rt, rt[:300])
        pg.click('#gvsave'); pg.wait_for_timeout(500); t('guardar gasometria entra no histórico', 'guardada' in toast(pg).lower() and pg.locator('.gaso-entry').count()==1)
        pg.fill('#gv-fio2',''); pg.wait_for_timeout(300); t('FiO₂ em falta: não assume 21 % (sem P/F)', 'fio2 não informada' in pg.inner_text('#gaso-result').lower().replace('fio₂','fio2'))
        pg.evaluate("(()=>{const id=RealApi.cl.pacientes({}).find(x=>x.name==='Ana Adulta').id;RealApi.call('gas:addManual',{args:[{patientId:id,params:{pH:7.41,pCO2:39,pO2:92,HCO3:24}}]})})()")
        pg.evaluate('PPUI.Page.draw()'); pg.wait_for_timeout(500); ptab(pg,'gaso'); t('histórico inclui resultados do i15', pg.locator('.gaso-entry:has-text("i15")').count()==1)
        pg.click('#gvi15'); pg.wait_for_timeout(300); t('Preencher com a última do i15', pg.input_value('#gv-ph')=='7.41')
        pg.locator('.gaso-entry >> nth=0').locator('[data-v]').click(); pg.wait_for_timeout(400); t('Ver interpretação de uma anterior', 'estado ácido-base' in pg.inner_text('#mod').lower()); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        pg.click('.gaso-entry:has-text("manual") [data-a]'); pg.fill('#f_vr','amostra trocada'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(500); t('anular gasometria mantém registo', pg.locator('.gaso-entry.anul').count()==1)
        # ---- Embutidos
        ptab(pg,'scores'); t('Scores: avaliação do doente do processo, sem seletor de doente nem separador Gasometria antigo', pg.locator('#avp').is_hidden() and pg.locator('.pp-embed [data-tab=gas]').is_hidden() and 'Ana Adulta' in pg.inner_text('#ppb'))
        ptab(pg,'proc'); pg.click('#pr'); pg.wait_for_timeout(400); t('Procedimentos: registar com doente fixo', 'Ana Adulta' in pg.inner_text('#mod') and pg.locator('#f_rp').count()==0)
        pg.click('#mod button[data-save]'); pg.wait_for_timeout(600); t('procedimento aparece no histórico', pg.locator('#phs tr.clk').count()>=1)
        pg.click('#pv'); pg.fill('#f_dt','CVC'); pg.fill('#f_dl','jugular D'); pg.click('#mod button[data-save]'); pg.wait_for_timeout(600); t('dispositivo activo listado', 'CVC' in pg.inner_text('#pdv'))
        ptab(pg,'adm'); t('Administrações: separador do doente', 'Medicação administrada' in pg.inner_text('#ppb'))
        ptab(pg,'dial'); t('Diálise: prescrição guiada sem seletor de doente', pg.locator('#dgpt').is_hidden() and 'Parâmetros da prescrição' in pg.inner_text('#ppb'))
        pg.click('.rxchip[data-s=calc]'); pg.wait_for_timeout(500); t('Diálise: calculadora dialítica', pg.locator('#dlpt').is_hidden())
        ptab(pg,'dial'); pg.click('.rxchip[data-s=crrt]'); pg.wait_for_timeout(400); t('CRRT do doente', 'Nova sessão CRRT' in pg.inner_text('#ppb'))
        pg.click('#cn'); pg.wait_for_timeout(500); t('Nova sessão CRRT com doente fixo', pg.is_disabled('#f_cp') and 'Ana Adulta' in pg.locator('#f_cp option:checked').inner_text()); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        ptab(pg,'micro'); t('Microbiota: histórico do doente', pg.locator('#dp').is_hidden())
        ptab(pg,'ficha'); t('Processo: ficha, editar, notas', pg.locator('#pe').count()==1 and pg.locator('#pn').count()==1)
        t('sem scroll horizontal (1366x768)', noh(pg))
        ptab(pg,'gaso'); t('sem modo noturno: botão #tema não existe', pg.locator('#tema').count()==0)
        pg.set_viewport_size({'width':1920,'height':1080}); ptab(pg,'terap'); t('1920x1080 sem scroll horizontal', noh(pg)); pg.set_viewport_size({'width':1366,'height':768})
        # criança: propofol
        pg.click('#ppback'); pg.wait_for_timeout(400); pg.locator('tr.clk:has-text("Crianca Dez")').first.click(); pg.wait_for_timeout(500); ptab(pg,'terap'); pg.fill('#rxnew','Propofol 1% perfusão'); pg.click('#rxaddi'); pg.wait_for_timeout(300)
        t('alerta V5: propofol < 16 anos', 'propofol contraindicado' in pg.inner_text('.rx-validate').lower())
        logout(pg)
        # ---- Enfermagem: gasometria sim, guardar terapêutica não
        login(pg,'Enf Um'); openp(pg,'Ana Adulta'); ptab(pg,'terap'); t('Enfermagem: calculadora sim, sem Guardar Rx', pg.locator('#rxsv').count()==0 and pg.locator('#rxcalc').count()==1)
        ptab(pg,'gaso'); t('Enfermagem pode guardar gasometria', pg.locator('#gvsave').count()==1); logout(pg)
        # ---- Laboratório
        login(pg,'Lab Um'); openp(pg,'Ana Adulta'); tl=[x.lower() for x in pg.locator('.ctb').all_inner_texts()]
        t('Laboratório: sem Terapêutica nem Procedimentos; com Gasometria', 'terapêutica' not in tl and 'procedimentos' not in tl and 'gasometria' in tl and 'diálise' in tl, [tl, pg.inner_text('#main')[:200]])
        ptab(pg,'dial'); t('Laboratório regista análises no separador Diálise do doente', 'registar análise' in pg.inner_text('#ppb').lower())
        t('sem erros JavaScript', not errs)
        if errs: print(errs[:3])
        b.close()
finally:
    srv.terminate()
print('\n%d ok, %d falhas'%(ok,bad))
if bad: print('FALHOU: processo.ui'); sys.exit(1)
