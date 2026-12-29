'use strict';
// Gasometria no formato do CEIDOSE V5 DEMO, dentro do Processo do paciente (v0.10.0).
// O motor de interpretação (interpretGasometry/renderGasoResult: Boston Rules + validação pré-analítica) é o do V5 DEMO,
// copiado sem alterar a lógica clínica (só removidos emojis e a leitura global do DOM). Marcado «por validar» até aprovação clínica.
// Diferença deliberada: a FiO₂ NÃO é assumida (21 %): sem FiO₂ informada não se calcula P/F nem gradiente A-a.
// Acrescenta: histórico completo (registos V5 + resultados do analisador i15), ver interpretação, carregar e anular com motivo.
const V5Gaso = (() => {
  const U = UI, $ = U.$, $$ = U.$$, E = U.esc, dt = s => s ? U.fmtDT(s) : '—';
  // ======== motor do V5 DEMO (inalterado) ========
function interpretGasometry(g){
  const{ph,pco2,po2,hco3,be,na,cl,k,lactate,fio2,albumin,sao2,sampleType}=g;
  if(ph===null||pco2===null||hco3===null)return null;
  const isVen=sampleType==='venous';
  // Reference ranges per type
  const REF={
    phLow:isVen?7.31:7.35, phHigh:isVen?7.41:7.45,
    co2Low:isVen?41:35,    co2High:isVen?51:45,
    hco3Low:22,            hco3High:26,
    po2Low:isVen?30:80,    po2High:isVen?50:100,
    saoLow:isVen?60:95
  };
  const r={
    sampleType,isVen,REF,
    preAnalytic:{block:false,alerts:[],beError:false,beErrorMsg:'',naInvalid:false},
    phStatus:'',primaryDisorder:'',primaryClass:'',
    compensation:{formula:'',expected:null,actual:null,adequate:null,note:''},
    mixedDisorders:[],
    ag:null,corrAG:null,agStatus:'',deltaDelta:null,ddNote:'',
    pf:null,pfStatus:'',aaGrad:null,aaStatus:'',
    svo2Status:'',lactateStatus:'',beNote:'',
    summary:'',validityColor:'normal'
  };

  /* ═══ PASSO 1 — VALIDAÇÃO PRÉ-ANALÍTICA ═══ */
  if(ph<6.8||ph>7.8){
    r.preAnalytic.block=true;
    r.preAnalytic.alerts.push(`ALERTA CRÍTICO: pH ${ph} incompatível com a vida (limites: 6,8–7,8). Repetir colheita imediatamente. Suspeitar amostra coagulada, hemolisada ou tempo de transporte >15 min.`);
  }
  if(na!==null&&(na<120||na>160)){
    r.preAnalytic.naInvalid=true;
    r.preAnalytic.alerts.push(`ALERTA: Na⁺ ${na} mEq/L fora dos limites fisiológicos válidos (120–160 mEq/L). Hiato aniónico NÃO fiável. Repetir bioquímica.`);
  }
  if(sao2!==null&&po2!==null&&sao2<70&&po2>80){
    r.preAnalytic.alerts.push(`ALERTA: Discordância ${isVen?'SvO₂':'SaO₂'} (${sao2}%) vs ${isVen?'PvO₂':'PaO₂'} (${po2} mmHg). Suspeitar meta-hemoglobinemia, carboxihemoglobinemia ou erro de sensor.`);
  }
  if(isVen&&fio2&&fio2>21){
    // venous + FiO2 = possible arterial contamination or accidental sample
    r.preAnalytic.alerts.push(`NOTA: Gasometria venosa — o rácio P/F e gradiente A-a não são aplicáveis. FiO₂ introduzida será ignorada na interpretação de oxigenação.`);
  }

  /* ═══ PASSO 2 — COERÊNCIA pH vs BE ═══ */
  if(be!==null){
    if(ph<REF.phLow&&be>2){
      r.preAnalytic.beError=true;
      r.preAnalytic.beErrorMsg=`ERRO ANALÍTICO: Acidemia (pH ${ph}) é fisiologicamente incompatível com BE positivo (+${be} mEq/L). pH e BE contradizem-se — suspeitar erro de equipamento ou amostra inválida. Não classificar alcalose metabólica.`;
      r.preAnalytic.alerts.push(r.preAnalytic.beErrorMsg);
    }
    if(ph>REF.phHigh&&be<-2){
      r.preAnalytic.beError=true;
      r.preAnalytic.beErrorMsg=`ERRO ANALÍTICO: Alcalemia (pH ${ph}) é fisiologicamente incompatível com BE negativo (${be} mEq/L). Suspeitar erro de equipamento ou amostra inválida.`;
      r.preAnalytic.alerts.push(r.preAnalytic.beErrorMsg);
    }
  }

  // Bloquear tudo se pH inválido
  if(r.preAnalytic.block){
    r.summary=`INTERPRETAÇÃO BLOQUEADA — ${r.preAnalytic.alerts[0]}`;
    r.validityColor='dark';
    return r;
  }

  /* ═══ PASSO 3 — CLASSIFICAÇÃO DO pH (Boston Rules) ═══ */
  if(ph<REF.phLow)       r.phStatus='acidemia';
  else if(ph>REF.phHigh) r.phStatus='alcalemia';
  else                   r.phStatus='normal';

  if(be!==null){
    if(Math.abs(be)<=2)  r.beNote=`BE normal: ${be.toFixed(1)} mEq/L`;
    else if(be<-2)       r.beNote=`Défice de bases: ${be.toFixed(1)} mEq/L (acidose metabólica)`;
    else                 r.beNote=`Excesso de bases: +${be.toFixed(1)} mEq/L (alcalose metabólica)`;
  }

  /* ═══ PASSO 4 — DISTÚRBIO PRIMÁRIO + COMPENSAÇÃO (pH prevalece) ═══ */
  if(r.phStatus==='acidemia'){
    if(pco2>REF.co2High){
      // Acidemia + CO2 alto → Acidose Respiratória
      r.primaryDisorder=isVen?'Acidose Respiratória (amostra venosa)':'Acidose Respiratória';
      r.primaryClass='resp_acid';
      const dCO2=pco2-40,expA=24+dCO2*0.1,expC=24+dCO2*0.35;
      if(Math.abs(hco3-expA)<=3){
        r.compensation={formula:'Compensação renal (fase aguda)',expected:expA,actual:hco3,adequate:true,note:`HCO₃⁻ esperado agudo: ${expA.toFixed(1)} mEq/L | Obtido: ${hco3} mEq/L`};
      }else if(Math.abs(hco3-expC)<=4){
        r.compensation={formula:'Compensação renal (fase crónica)',expected:expC,actual:hco3,adequate:true,note:`HCO₃⁻ esperado crónico: ${expC.toFixed(1)} mEq/L | Obtido: ${hco3} mEq/L`};
      }else if(hco3<expA-3){
        r.compensation={formula:'Compensação renal (fase aguda)',expected:expA,actual:hco3,adequate:false,note:`HCO₃⁻ ${hco3} < esperado ${expA.toFixed(1)} mEq/L`};
        r.mixedDisorders.push('Acidose Metabólica concomitante (HCO₃⁻ inferior ao esperado para compensação aguda)');
      }else{
        r.compensation={formula:'Compensação renal (fase crónica)',expected:expC,actual:hco3,adequate:false,note:`HCO₃⁻ ${hco3} > esperado ${expC.toFixed(1)} mEq/L`};
        // HCO3 alto em acidemia = compensação metabólica exagerada, não alcalose primária
        r.mixedDisorders.push('Alcalose Metabólica concomitante (HCO₃⁻ acima do máximo de compensação crónica — NÃO é distúrbio primário alcalótico pois pH < '+REF.phLow+')');
      }
    }else if(pco2<REF.co2Low){
      // Acidemia + CO2 baixo → Acidose Metabólica com compensação respiratória
      r.primaryDisorder=isVen?'Acidose Metabólica (amostra venosa)':'Acidose Metabólica';
      r.primaryClass='met_acid';
      const expPCO2=1.5*hco3+8;
      if(Math.abs(pco2-expPCO2)<=2){
        r.compensation={formula:'Fórmula de Winter: PaCO₂ = 1,5×HCO₃⁻ + 8',expected:expPCO2,actual:pco2,adequate:true,note:`PaCO₂ esperado: ${expPCO2.toFixed(1)} mmHg | Obtido: ${pco2} mmHg`};
      }else if(pco2>expPCO2+2){
        r.compensation={formula:'Fórmula de Winter',expected:expPCO2,actual:pco2,adequate:false,note:`PaCO₂ ${pco2} > esperado ${expPCO2.toFixed(1)} mmHg`};
        r.mixedDisorders.push('Acidose Respiratória concomitante (PaCO₂ acima do esperado pela fórmula de Winter)');
      }else{
        r.compensation={formula:'Fórmula de Winter',expected:expPCO2,actual:pco2,adequate:false,note:`PaCO₂ ${pco2} < esperado ${expPCO2.toFixed(1)} mmHg`};
        r.mixedDisorders.push('Alcalose Respiratória concomitante (PaCO₂ abaixo do esperado pela fórmula de Winter)');
      }
    }else{
      // Acidemia + CO2 normal → Acidose Metabólica pura ou início de compensação
      r.primaryDisorder=isVen?'Acidose Metabólica (amostra venosa)':'Acidose Metabólica';
      r.primaryClass='met_acid';
      const expPCO2=1.5*hco3+8;
      r.compensation={formula:'Fórmula de Winter',expected:expPCO2,actual:pco2,adequate:Math.abs(pco2-expPCO2)<=2,note:`PaCO₂ esperado: ${expPCO2.toFixed(1)} mmHg | Obtido: ${pco2} mmHg`};
      if(pco2>expPCO2+2) r.mixedDisorders.push('Acidose Respiratória concomitante');
    }
  }else if(r.phStatus==='alcalemia'){
    if(pco2<REF.co2Low){
      // Alcalemia + CO2 baixo → Alcalose Respiratória
      r.primaryDisorder=isVen?'Alcalose Respiratória (amostra venosa)':'Alcalose Respiratória';
      r.primaryClass='resp_alk';
      const dCO2=40-pco2,expA=24-dCO2*0.2,expC=24-dCO2*0.5;
      if(Math.abs(hco3-expA)<=2){
        r.compensation={formula:'Compensação renal (fase aguda)',expected:expA,actual:hco3,adequate:true,note:`HCO₃⁻ esperado agudo: ${expA.toFixed(1)} mEq/L | Obtido: ${hco3} mEq/L`};
      }else if(Math.abs(hco3-expC)<=3){
        r.compensation={formula:'Compensação renal (fase crónica)',expected:expC,actual:hco3,adequate:true,note:`HCO₃⁻ esperado crónico: ${expC.toFixed(1)} mEq/L | Obtido: ${hco3} mEq/L`};
      }else if(hco3>expA+2){
        r.compensation={formula:'Compensação renal (fase aguda)',expected:expA,actual:hco3,adequate:false,note:`HCO₃⁻ ${hco3} > esperado ${expA.toFixed(1)} mEq/L`};
        r.mixedDisorders.push('Alcalose Metabólica concomitante (HCO₃⁻ acima do esperado)');
      }else{
        r.compensation={formula:'Compensação renal (fase crónica)',expected:expC,actual:hco3,adequate:false,note:`HCO₃⁻ ${hco3} < esperado ${expC.toFixed(1)} mEq/L`};
        r.mixedDisorders.push('Acidose Metabólica concomitante (HCO₃⁻ abaixo do esperado)');
      }
    }else if(pco2>REF.co2High){
      // Alcalemia + CO2 alto → Alcalose Metabólica com compensação respiratória
      r.primaryDisorder=isVen?'Alcalose Metabólica (amostra venosa)':'Alcalose Metabólica';
      r.primaryClass='met_alk';
      const expPCO2=0.7*hco3+21;
      if(Math.abs(pco2-expPCO2)<=2){
        r.compensation={formula:'PaCO₂ = 0,7×HCO₃⁻ + 21',expected:expPCO2,actual:pco2,adequate:true,note:`PaCO₂ esperado: ${expPCO2.toFixed(1)} mmHg | Obtido: ${pco2} mmHg`};
      }else if(pco2>expPCO2+2){
        r.compensation={formula:'PaCO₂ = 0,7×HCO₃⁻ + 21',expected:expPCO2,actual:pco2,adequate:false,note:`PaCO₂ ${pco2} > esperado ${expPCO2.toFixed(1)} mmHg`};
        r.mixedDisorders.push('Acidose Respiratória concomitante (PaCO₂ acima do esperado)');
      }else{
        r.compensation={formula:'PaCO₂ = 0,7×HCO₃⁻ + 21',expected:expPCO2,actual:pco2,adequate:false,note:`PaCO₂ ${pco2} < esperado ${expPCO2.toFixed(1)} mmHg`};
        r.mixedDisorders.push('Alcalose Respiratória concomitante');
      }
    }else{
      // Alcalemia + CO2 normal → Alcalose Metabólica
      r.primaryDisorder=isVen?'Alcalose Metabólica (amostra venosa)':'Alcalose Metabólica';
      r.primaryClass='met_alk';
      const expPCO2=0.7*hco3+21;
      r.compensation={formula:'PaCO₂ = 0,7×HCO₃⁻ + 21',expected:expPCO2,actual:pco2,adequate:Math.abs(pco2-expPCO2)<=2,note:`PaCO₂ esperado: ${expPCO2.toFixed(1)} mmHg | Obtido: ${pco2} mmHg`};
    }
  }else{
    // pH normal
    if(pco2>=REF.co2Low&&pco2<=REF.co2High&&hco3>=22&&hco3<=26){
      r.primaryDisorder='Normal';r.primaryClass='normal';
    }else if(pco2>REF.co2High&&hco3>26){
      r.primaryDisorder='Distúrbio Misto Compensado';r.primaryClass='mixed';
      r.mixedDisorders.push('Acidose Respiratória + Alcalose Metabólica com compensação recíproca (pH normalizado)');
    }else if(pco2<REF.co2Low&&hco3<22){
      r.primaryDisorder='Distúrbio Misto Compensado';r.primaryClass='mixed';
      r.mixedDisorders.push('Alcalose Respiratória + Acidose Metabólica com compensação recíproca (pH normalizado)');
    }else{
      r.primaryDisorder='pH normal com valores anómalos — investigar distúrbio compensado';r.primaryClass='mixed';
    }
  }

  /* ═══ PASSO 5 — HIATO ANIÓNICO (só se Na+ válido) ═══ */
  if(na!==null&&cl!==null&&!r.preAnalytic.naInvalid){
    r.ag=na-(cl+hco3);
    const corrAlb=albumin!==null?2.5*(4-albumin):0;
    r.corrAG=r.ag+corrAlb;
    if(r.corrAG>12)r.agStatus='elevado';
    else if(r.corrAG<6)r.agStatus='reduzido';
    else r.agStatus='normal';
    if(r.corrAG>12&&r.primaryClass==='met_acid'&&hco3<24){
      r.deltaDelta=(r.corrAG-12)/(24-hco3);
      if(r.deltaDelta<0.4)      r.ddNote='Acidose hiperclorémica pura (AG normal esperado)';
      else if(r.deltaDelta<1.0) r.ddNote='Acidose mista: AG elevado + hiperclorémica';
      else if(r.deltaDelta<=2.0)r.ddNote='Acidose metabólica de AG elevado pura';
      else                       r.ddNote='Alcalose metabólica concomitante oculta (Delta-Delta > 2)';
    }
  }

  /* ═══ PASSO 6 — OXIGENAÇÃO (só arterial) ═══ */
  if(!isVen&&po2!==null&&fio2){
    r.pf=po2/(fio2/100);
    if(r.pf>=400)       r.pfStatus='Normal (≥ 400)';
    else if(r.pf>=300)  r.pfStatus='Disfunção leve / ARDS leve (300–399)';
    else if(r.pf>=200)  r.pfStatus='ARDS moderado (200–299)';
    else if(r.pf>=100)  r.pfStatus='ARDS grave (100–199)';
    else                 r.pfStatus='ARDS muito grave (< 100)';
    r.aaGrad=(fio2/100)*713-(pco2/0.8)-po2;
    r.aaStatus=r.aaGrad>15?'Elevado — causa intrapulmonar (shunt, V/Q mismatch)':'Normal — causa extrapulmonar (hipoventilação pura)';
  }
  // Venous oxygenation: SvO2
  if(isVen&&sao2!==null){
    if(sao2>=60&&sao2<=80) r.svo2Status=`SvO₂ ${sao2}% — Normal (60–80%). Extracção de O₂ adequada.`;
    else if(sao2<60)       r.svo2Status=`SvO₂ ${sao2}% — Baixa (< 60%). Hipoperfusão grave / aumento de extracção. Considerar optimizar DC, Hb, SaO₂.`;
    else                    r.svo2Status=`SvO₂ ${sao2}% — Elevada (> 80%). Possível sépsis, cirrose, shunt arterio-venoso ou baixa extracção.`;
  }

  /* ═══ PASSO 7 — LACTATO ═══ */
  if(lactate!==null){
    if(lactate<2)       r.lactateStatus=`Normal: ${lactate.toFixed(1)} mmol/L (< 2)`;
    else if(lactate<4)  r.lactateStatus=`Elevado: ${lactate.toFixed(1)} mmol/L — Hipoperfusão, sépsis, hepatopatia`;
    else                 r.lactateStatus=`CRÍTICO: ${lactate.toFixed(1)} mmol/L (≥ 4) — Choque, hipoperfusão grave`;
  }

  /* ═══ SUMÁRIO ═══ */
  if(r.preAnalytic.beError){
    r.validityColor='dark';
    r.summary='ERRO ANALÍTICO — '+r.preAnalytic.beErrorMsg;
  }else if(r.mixedDisorders.length){
    r.validityColor=r.phStatus==='acidemia'?'crit':'warn';
    r.summary=r.primaryDisorder+' + '+r.mixedDisorders.map(d=>d.split('(')[0].trim()).join(' + ');
  }else{
    r.validityColor=r.primaryClass==='normal'?'normal':r.phStatus==='acidemia'?'crit':'warn';
    r.summary=r.primaryDisorder;
  }
  return r;
}

function renderGasoResult(r,g){
  const{ph,pco2,po2,hco3,be,fio2,na,cl,k,lactate,albumin,sao2}=g;
  const isVen=r.isVen;
  let html='';

  /* Alertas pré-analíticos sempre em primeiro */
  r.preAnalytic.alerts.forEach(alert=>{
    const isCrit=alert.startsWith('ALERTA CRÍTICO')||r.preAnalytic.block;
    const isNote=alert.startsWith('NOTA:');
    html+=`<div class="gb ${isCrit?'dark':isNote?'info':'warn'}" style="border-width:${isCrit?'3':'2'}px"><h4>${isCrit?'ALERTA CRÍTICO':isNote?'NOTA':'ALERTA PRÉ-ANALÍTICO'}</h4><p>${alert}</p></div>`;
  });

  if(r.preAnalytic.block){
    html+=`<div class="gb dark" style="border-width:3px"><h4>INTERPRETAÇÃO BLOQUEADA</h4><p>Valores fisiologicamente incompatíveis com a vida. <strong>Repetir colheita</strong> antes de qualquer interpretação clínica. Verificar: anticoagulante correcto, sem bolhas de ar, tempo até análise ≤ 15 min, temperatura corporal.</p></div>`;
    return html;
  }

  /* 1. ESTADO ÁCIDO-BASE */
  const phCls=r.phStatus==='normal'?'normal':r.phStatus==='acidemia'?'crit':'warn';
  const phRef=isVen?'(Ref venosa: 7,31–7,41)':'(Ref arterial: 7,35–7,45)';
  html+=`<div class="gb ${phCls}"><h4>1. Estado Ácido-Base ${phRef}</h4><p>pH ${ph||'—'} → <strong>${r.phStatus==='normal'?'Normal':'ACIDEMIA'===r.phStatus.toUpperCase()?'ACIDEMIA':'ALCALEMIA'}</strong><br>${r.phStatus==='acidemia'?'pH abaixo do limite inferior':r.phStatus==='alcalemia'?'pH acima do limite superior':'pH dentro dos limites normais'}${r.beNote?`<br>${r.beNote}`:''}</p></div>`;

  /* 2. DISTÚRBIO PRIMÁRIO */
  if(r.primaryDisorder){
    const pdCls=r.preAnalytic.beError?'dark':r.primaryClass==='normal'?'normal':r.primaryClass.includes('acid')?'crit':'warn';
    html+=`<div class="gb ${pdCls}"><h4>2. Distúrbio Primário</h4><p><strong>${r.primaryDisorder}</strong><br>${isVen?'PvCO₂':'PaCO₂'}: ${pco2||'—'} mmHg (Ref: ${r.REF.co2Low}–${r.REF.co2High}) | HCO₃⁻: ${hco3||'—'} mEq/L (N: 22–26)${r.primaryClass==='normal'?'<br>Sem distúrbio ácido-base identificado':''}</p></div>`;
  }

  /* 3. COMPENSAÇÃO */
  if(r.compensation&&r.compensation.formula&&r.primaryClass!=='normal'){
    const compCls=r.compensation.adequate?'normal':'warn';
    html+=`<div class="gb ${compCls}"><h4>3. Compensação</h4><p>${r.compensation.formula}<br>${r.compensation.note}<br>Estado: <strong>${r.compensation.adequate?'Adequada':'Inadequada — possível distúrbio misto'}</strong></p></div>`;
  }

  /* 4. DISTÚRBIOS ASSOCIADOS */
  if(r.mixedDisorders.length){
    html+=`<div class="gb mixed"><h4>4. Distúrbios Associados</h4><p>${r.mixedDisorders.map(d=>`• ${d}`).join('<br>')}</p></div>`;
  }

  /* ALERTA DE VALIDADE */
  if(r.preAnalytic.beError){
    html+=`<div class="gb dark" style="border-width:3px"><h4>ALERTA DE VALIDADE — ERRO ANALÍTICO</h4><p>${r.preAnalytic.beErrorMsg}</p></div>`;
  }

  /* 5. HIATO ANIÓNICO */
  if(r.ag!==null&&!r.preAnalytic.naInvalid){
    const agCls=r.agStatus==='elevado'?'warn':r.agStatus==='reduzido'?'info':'normal';
    html+=`<div class="gb ${agCls}"><h4>5. Hiato Aniónico</h4><p>AG = Na⁺ − (Cl⁻ + HCO₃⁻) = ${na}−(${cl}+${hco3}) = <strong>${r.ag.toFixed(1)} mEq/L</strong>${albumin?` | AG corrigido (albumina ${albumin} g/dL): <strong>${r.corrAG.toFixed(1)} mEq/L</strong>`:' <small>(sem correcção albuminémica)</small>'}<br>Estado: <strong>${r.agStatus.charAt(0).toUpperCase()+r.agStatus.slice(1)}</strong> (N: 8–12 mEq/L)${r.agStatus==='elevado'?'<br><small>MUDPILES: Metanol, Uraemia, DKA, Propileno glicol, Isoniazida/Ferro, Lactato, Etilenoglicol, Salicilatos</small>':''}${r.deltaDelta!==null?`<br>Delta-Delta: <strong>${r.deltaDelta.toFixed(2)}</strong> → ${r.ddNote}`:''}</p></div>`;
  }else if(r.preAnalytic.naInvalid){
    html+=`<div class="gb warn"><h4>5. Hiato Aniónico</h4><p>Não calculado — Na⁺ ${na} mEq/L fora dos limites válidos. Repetir bioquímica sérica.</p></div>`;
  }

  /* 6. OXIGENAÇÃO */
  if(!isVen&&r.pf!==null){
    const pfCls=r.pf>=400?'normal':r.pf>=200?'warn':'crit';
    html+=`<div class="gb ${pfCls}"><h4>6. Oxigenação (Arterial)</h4><p>P/F = PaO₂/FiO₂ = ${po2}÷${((fio2||21)/100).toFixed(2)} = <strong>${Math.round(r.pf)} mmHg</strong><br>Classificação: <strong>${r.pfStatus}</strong><br>Gradiente A-a: ${r.aaGrad!==null?r.aaGrad.toFixed(1):'—'} mmHg → ${r.aaStatus||'—'}</p></div>`;
  }
  if(isVen&&r.svo2Status){
    const svCls=r.svo2Status.includes('Normal')?'normal':r.svo2Status.includes('Baixa')?'crit':'warn';
    html+=`<div class="gb ${svCls}"><h4>6. Oxigenação (Venosa — SvO₂)</h4><p>${r.svo2Status}<br><small>Nota: P/F e gradiente A-a NÃO são aplicáveis a amostras venosas.</small></p></div>`;
  }

  /* 7. LACTATO */
  if(r.lactateStatus){
    const lCls=r.lactateStatus.includes('Normal')?'normal':r.lactateStatus.includes('CRÍTICO')?'dark':'warn';
    html+=`<div class="gb ${lCls}"><h4>7. Lactato</h4><p>${r.lactateStatus}</p></div>`;
  }

  /* CONCLUSÃO */
  const summCls=r.preAnalytic.beError?'dark':r.validityColor;
  html+=`<div class="gb ${summCls}" style="margin-top:10px;border-width:3px"><h4>Conclusão (${isVen?'Amostra Venosa':'Amostra Arterial'})</h4><p><strong>${r.summary}</strong>${!isVen&&r.pf?`<br>Oxigenação: ${r.pfStatus} (P/F ${Math.round(r.pf)})`:''}${isVen&&r.svo2Status?`<br>${r.svo2Status.split('—')[0].trim()}`:''}${r.lactateStatus&&!r.lactateStatus.includes('Normal')?`<br>Lactato: ${r.lactateStatus}`:''}</p></div>`;

  return html;
}
  // ======== interface ========
  const FIELDS = [['ph', 'pH', '0.001', '7.40'], ['pco2', 'PaCO₂ (mmHg)', '0.1', '40'], ['po2', 'PaO₂ (mmHg)', '0.1', '90'], ['hco3', 'HCO₃⁻ (mEq/L)', '0.1', '24'], ['be', 'BE (mEq/L)', '0.1', '0'], ['fio2', 'FiO₂ (%)', '1', '21'], ['na', 'Na⁺ (mEq/L)', '0.1', '140'], ['cl', 'Cl⁻ (mEq/L)', '0.1', '102'], ['k', 'K⁺ (mEq/L)', '0.1', '4.0'], ['lac', 'Lactato (mmol/L)', '0.1', '1.0'], ['alb', 'Albumina (g/dL)', '0.1', '4.0'], ['sao2', 'SaO₂ (%)', '0.1', '98']];
  const num = v => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : null; };
  const toG = (inp, tipo) => ({ ph: num(inp.ph), pco2: num(inp.pco2), po2: num(inp.po2), hco3: num(inp.hco3), be: num(inp.be), fio2: num(inp.fio2), na: num(inp.na), cl: num(inp.cl), k: num(inp.k), lactate: num(inp.lac), albumin: num(inp.alb), sao2: num(inp.sao2), sampleType: tipo === 'venosa' ? 'venous' : 'arterial' });
  const Page = {
    render(host, api, pid) {
      this.host = host; this.api = api; this.pid = pid; this.tipo = 'arterial'; this.filtro = 'todas';
      try { this.ctx = api.pp.ctx(pid); } catch (e) { host.innerHTML = '<p class="alertbar" role="alert">' + E(e.message) + '</p>'; return; }
      const w = api.can('pp.gas.w');
      host.innerHTML = '<p class="alertbar" role="note" style="background:var(--amar-cl);color:var(--amar)">Interpretação de apoio (Boston Rules), por validar clinicamente; não substitui o juízo clínico. Valores em falta nunca são assumidos.</p><div class="gaso-split"><section class="panel-box" aria-label="Inserção de valores"><div class="panel-hdr">Inserção de Valores <span class="sub">Gasometria arterial ou venosa</span></div><div class="gaso-form-body">' +
        '<div class="gaso-type" role="radiogroup" aria-label="Tipo de amostra"><span>Tipo de amostra:</span><label><input type="radio" name="gasoType" value="arterial" checked> Arterial</label><label><input type="radio" name="gasoType" value="venosa"> Venosa</label><span id="gaso-type-ref" class="mut"></span></div>' +
        '<div class="gaso-ig">' + FIELDS.map(f => '<div class="gf" id="gf-' + f[0] + '"><label for="gv-' + f[0] + '" id="gl-' + f[0] + '">' + f[1] + '</label><input type="number" step="' + f[2] + '" id="gv-' + f[0] + '" placeholder="' + f[3] + '"' + (f[0] === 'ph' ? ' min="6.8" max="7.8"' : '') + '></div>').join('') + '</div>' +
        '<div class="rx-btns"><button type="button" class="btn" id="gvi15">Preencher com a última do i15</button><button type="button" class="btn" id="gvlimpa">Limpar</button></div>' +
        (w ? '<button type="button" class="gaso-save" id="gvsave">Guardar Gasometria</button>' : '<p class="rxpend">O seu perfil só consulta gasometrias.</p>') + '</div></section>' +
        '<section class="panel-box" aria-label="Interpretação clínica"><div class="panel-hdr">Interpretação Clínica <span class="sub">Boston Rules · validação pré-analítica</span></div><div class="gaso-result-body" id="gaso-result"></div><div class="gaso-result-body" id="gaso-hist"></div></section></div>';
      $$('input[name=gasoType]', host).forEach(r => r.onchange = () => { this.tipo = r.value; this.live(); });
      FIELDS.forEach(f => { $('#gv-' + f[0], host).oninput = () => this.live(); });
      $('#gvlimpa', host).onclick = () => { FIELDS.forEach(f => { $('#gv-' + f[0], host).value = ''; }); this.live(); };
      $('#gvi15', host).onclick = () => { const x = this.ctx.lastI15; if (!x) { U.toast('Este doente não tem resultados do analisador i15 ligados.', 'er', 5000); return; } this.preencher(x); };
      if (w) $('#gvsave', host).onclick = () => this.guardar();
      this.live(); this.hist();
    },
    ler() { const o = {}; FIELDS.forEach(f => { const v = $('#gv-' + f[0], this.host).value; if (v !== '') o[f[0]] = v; }); return o; },
    preencher(x) { this.tipo = x.sampleType; $$('input[name=gasoType]', this.host).forEach(r => { r.checked = r.value === this.tipo; }); FIELDS.forEach(f => { $('#gv-' + f[0], this.host).value = x.inputs[f[0]] != null ? x.inputs[f[0]] : ''; }); this.live(); },
    live() {
      const v = this.tipo === 'venosa', h = this.host, set = (id, t) => { const e = $('#' + id, h); if (e) e.textContent = t; };
      set('gl-po2', v ? 'PvO₂ (mmHg)' : 'PaO₂ (mmHg)'); set('gl-pco2', v ? 'PvCO₂ (mmHg)' : 'PaCO₂ (mmHg)'); set('gl-sao2', v ? 'SvO₂ (%)' : 'SaO₂ (%)'); set('gaso-type-ref', v ? 'pH ref: 7,31–7,41 | CO₂: 41–51' : 'pH ref: 7,35–7,45 | CO₂: 35–45'); $('#gf-fio2', h).style.opacity = v ? '0.4' : '1';
      const g = toG(this.ler(), this.tipo), res = interpretGasometry(g), el = $('#gaso-result', h);
      if (!res) { el.innerHTML = '<div class="gaso-empty">Preencha pelo menos pH, PaCO₂ e HCO₃⁻ para ver a interpretação clínica automática.</div>'; return; }
      el.innerHTML = renderGasoResult(res, g) + (!v && g.po2 != null && g.fio2 == null ? '<div class="gb info"><h4>NOTA</h4><p>FiO₂ não informada: P/F e gradiente A-a não são calculados (não se assume 21 %).</p></div>' : '');
    },
    guardar() {
      const inp = this.ler(), g = toG(inp, this.tipo), res = interpretGasometry(g);
      if (!res) { U.toast('Indique pelo menos pH, PaCO₂ e HCO₃⁻ para guardar (não se assumem valores).', 'er', 6000); return; }
      try { this.api.pp.gasSave({ patientId: this.pid, sampleType: this.tipo, inputs: inp, pf: res.pf != null ? Math.round(res.pf) : null, interp: { resumo: res.summary, primario: res.primaryDisorder, pf: res.pf != null ? Math.round(res.pf) : null, bloqueada: !!(res.preAnalytic && res.preAnalytic.block) } }); } catch (e) { U.toast(e.message, 'er', 6000); return; }
      U.toast('Gasometria guardada no processo do doente.', 'ok'); this.hist();
    },
    hist() {
      const host = $('#gaso-hist', this.host); let L = []; try { L = this.api.pp.gasList(this.pid); } catch (e) { host.innerHTML = '<p class="alertbar" role="alert">' + E(e.message) + '</p>'; return; } this.L = L; const w = this.api.can('pp.gas.w');
      const F = this.filtro, V = L.filter(x => F === 'todas' || (F === 'v5' ? x.origem === 'v5' : F === 'i15' ? x.origem === 'i15' : x.status === 'anulado'));
      const lab = { ph: 'pH', pco2: 'pCO₂', po2: 'pO₂', hco3: 'HCO₃', be: 'BE', lac: 'Lac', sao2: 'SO₂', fio2: 'FiO₂' };
      host.innerHTML = '<div class="gaso-hist"><h4>Histórico (' + L.length + ')</h4><div class="rxchips" role="group" aria-label="Filtro">' + [['todas', 'Todas'], ['v5', 'Manuais'], ['i15', 'Analisador i15'], ['anuladas', 'Anuladas']].map(f => '<button type="button" class="rxchip" data-f="' + f[0] + '" aria-pressed="' + (F === f[0]) + '">' + f[1] + '</button>').join('') + '</div>' +
        (V.length ? V.map((x, i) => { const g = toG(x.inputs, x.sampleType), r = interpretGasometry(g); return '<div class="gaso-entry' + (x.status === 'anulado' ? ' anul' : '') + '"><div class="gaso-entry-hdr"><span>' + E(dt(x.at)) + '</span><span><span class="badge ' + (x.sampleType === 'venosa' ? 'b-in' : 'b-ok') + '">' + (x.sampleType === 'venosa' ? 'Venosa' : 'Arterial') + '</span> <span class="badge ' + (x.origem === 'i15' ? 'b-pe' : '') + '">' + (x.origem === 'i15' ? 'i15' + (x.validated ? ' validado' : ' por validar') : 'manual') + '</span>' + (x.status === 'anulado' ? ' <span class="badge b-er">anulada</span>' : '') + '</span></div>' +
          '<div class="gaso-vals">' + Object.keys(lab).filter(k => x.inputs[k] != null).map(k => '<span class="gv">' + lab[k] + ' ' + String(x.inputs[k]).replace('.', ',') + '</span>').join('') + '</div><div class="gaso-entry-diag">' + E(r ? r.summary : 'Sem interpretação (faltam pH, pCO₂ ou HCO₃)') + '</div><div class="mut">' + E(x.by || '') + (x.status === 'anulado' ? ' · Anulada: ' + E(x.voidReason || '') : '') + '</div>' +
          '<div class="rx-btns"><button type="button" class="btn" data-v="' + i + '">Ver interpretação</button><button type="button" class="btn" data-c="' + i + '">Carregar no formulário</button>' + (w && x.origem === 'v5' && x.status === 'activo' ? '<button type="button" class="btn" data-a="' + i + '">Anular</button>' : '') + '</div></div>'; }).join('') : '<p class="rxpend">Sem gasometrias neste filtro.</p>') + '</div>';
      $$('.rxchip', host).forEach(b => b.onclick = () => { this.filtro = b.dataset.f; this.hist(); });
      $$('[data-c]', host).forEach(b => b.onclick = () => { this.preencher(V[Number(b.dataset.c)]); U.toast('Valores carregados no formulário (o registo original não é alterado).', 'ok'); });
      $$('[data-v]', host).forEach(b => b.onclick = () => { const x = V[Number(b.dataset.v)], g = toG(x.inputs, x.sampleType), r = interpretGasometry(g); U.modal({ title: 'Gasometria de ' + dt(x.at), body: '<div class="gaso-result-body">' + (r ? renderGasoResult(r, g) : '<p class="rxpend">Faltam pH, pCO₂ ou HCO₃: sem interpretação.</p>') + '</div>', actions: [{ label: 'Fechar' }] }); });
      $$('[data-a]', host).forEach(b => b.onclick = () => { const x = V[Number(b.dataset.a)]; U.modal({ title: 'Anular gasometria', body: U.field('vr', 'Motivo da anulação (mínimo 5 caracteres)', 'text', 'maxlength="300" required'), actions: [{ label: 'Cancelar' }, { label: 'Anular', cls: 'pri', save: true, onClick: () => { try { this.api.pp.gasVoid(x.id, ($('#f_vr') || {}).value || ''); } catch (e) { U.toast(e.message, 'er', 6000); return false; } this.hist(); U.toast('Gasometria anulada (o registo mantém-se).', 'ok'); } }] }); });
    }
  };
  return { Page, interpretGasometry, renderGasoResult, toG };
})();
