import os
d=os.path.dirname(os.path.abspath(__file__))
r=lambda f:open(os.path.join(d,f),encoding='utf8').read()
js='\n'.join(r(f) for f in ['../modules/desempenho/kpi.js','components.js','perf-demo.js','demo-api.js','pages/dashboard.js','pages/gasometria.js','pages/financeiro.js','pages/desempenho.js','pages/avaliacao.js','pages/outros.js','shell.js'])
import base64
def du(f): return 'data:image/png;base64,'+base64.b64encode(open(os.path.join(d,'assets',f),'rb').read()).decode()
av=os.environ.get('AVAL_SNAPSHOT')
if av: js='window.__AVAL='+open(av,encoding='utf8').read()+';\n'+js
snap=os.environ.get('REAL_SNAPSHOT')
if snap: js='window.__REAL='+open(snap,encoding='utf8').read()+';\n'+js
html=r('index.html').replace('@@TRIBAL',du('logo-tribal.png')).replace('@@ICONE',du('logo-icone.png')).replace('@@NOME',du('logo-nome.png')).replace('/*@CSS*/',r('theme.css')).replace('/*@JS*/',js.replace('</script>','<\\/script>'))
out=os.environ.get('OUT_HTML','/home/claude/CEIDOSE_V6_LAYOUT_DEMO.html')
open(out,'w',encoding='utf8').write(html); print(out,len(html))
