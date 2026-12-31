# Constrói dist/index.html da aplicação REAL (sem dados fictícios): componentes + API real por IPC + painel de avaliação + casca real.
import os, base64
d=os.path.dirname(os.path.abspath(__file__)); root=os.path.dirname(d)
r=lambda f:open(os.path.join(d,f),encoding='utf8').read()
js='\n'.join(r(f) for f in ['components.js','real-api.js','rascunhos.js','pages/dashboard.js','pages/gasometria.js','pages/financeiro.js','pages/desempenho.js','pages/avaliacao.js','pages/clinico.js','pages/crrt.js','pages/microbiota.js','pages/terapeutica.js','pages/dialise.js','pages/dialise-guiada.js','pages/v5-terapeutica.js','pages/v5-gasometria.js','pages/processo-extra.js','pages/processo.js','v6/v6.js','shell-real.js'])
def du(f): return 'data:image/png;base64,'+base64.b64encode(open(os.path.join(d,'assets',f),'rb').read()).decode()
html=r('index.html').replace('@@TRIBAL',du('logo-tribal.png')).replace('@@ICONE',du('logo-icone.png')).replace('@@NOME',du('logo-nome.png')).replace('/*@CSS*/',r('theme.css')+r('v6/v6.css')+r('pages/terapeutica.css')+r('pages/processo.css')).replace('/*@JS*/',js.replace('</script>','<\\/script>'))
html=html.replace('Versão de demonstração com dados fictícios.','Escolha o utilizador e introduza o PIN.').replace('<p><b>Escolha o perfil:</b></p>','')
CSP="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'"
html=html.replace('<meta charset="utf-8">','<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+CSP+'">',1).replace('<title>CÉIDOSE v6 — Layout</title>','<title>CÉIDOSE</title>')
assert 'Content-Security-Policy' in html and '<title>CÉIDOSE</title>' in html
os.makedirs(os.path.join(root,'dist'),exist_ok=True); out=os.path.join(root,'dist','index.html'); open(out,'w',encoding='utf8').write(html); print(out,len(html))
