// language_practice_v1 (cliente): vocabulario con repaso espaciado, escritura con autocorrección, dictado y métricas.
// Todo es formativo: nada de esto crea EVIDENCE, cobertura, placementStatuses ni lecciones. Cada registro queda como
// evento LANG_* con creates_evidence:false. La calificación de palabras y dictado es determinista y vive aquí;
// el servidor solo propone palabras y señala errores (idiomas.py).
const LANG_VERSION='language_practice_v1',LANG_VOCAB_MAX=3000,LANG_INTERVALS=Object.freeze([1,3,7,14,30]),LANG_REVIEWS_KEEP=60;
const LANG_MCER=Object.freeze(['','A1','A2','B1','B2','C1','C2']);
const LANG_ERROR_TYPES=Object.freeze(['concordancia','tiempo verbal','preposición','vocabulario','ortografía','orden']);
const LANG_NOTICE='Esto practica escucha con voz sintética; no reemplaza voces reales. La app no puede comprobar tu pronunciación.';
let langUI=null;

// Normalización base: sin mayúsculas, sin signos, espacios colapsados. Los acentos se conservan.
function langNorm(text){return String(text??'').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
// Para detectar «casi»: igual que langNorm pero sin acentos.
function langFold(text){return langNorm(text).normalize('NFD').replace(/\p{M}/gu,'')}
function langAddDays(day,n){let [y,m,d]=String(day).split('-').map(Number),t=new Date(Date.UTC(y,m-1,d+n));return t.getUTCFullYear()+'-'+String(t.getUTCMonth()+1).padStart(2,'0')+'-'+String(t.getUTCDate()).padStart(2,'0')}
function langDayDiff(a,b){let [ya,ma,da]=a.split('-').map(Number),[yb,mb,db]=b.split('-').map(Number);return Math.round((Date.UTC(yb,mb-1,db)-Date.UTC(ya,ma-1,da))/86400000)}

// Calificación: «ok» acierto; «casi» solo falla un acento (no cuenta como acierto y se avisa); «fallo» en otro caso.
// español→meta: solo la palabra. meta→español: la traducción o sus alternativas.
function langGrade(answer,card,direction){
  let expected=direction==='native_to_target'?[card.word]:[card.translation,...(card.alts||[])];
  let typed=langNorm(answer);
  if(!typed)return 'fallo';
  if(expected.some(e=>langNorm(e)===typed))return 'ok';
  if(expected.some(e=>langFold(e)===langFold(answer)))return 'casi';
  return 'fallo';
}

// Leitner: acierto sube de nivel y programa el siguiente repaso; fallo vuelve al nivel 0 (repaso a 1 día); «casi» no cambia nada.
function langSchedule(card,result,day){
  if(result==='casi')return {...card};
  if(result==='ok'){let level=Math.min((card.level||0)+1,LANG_INTERVALS.length-1);return {...card,level,due:langAddDays(day,LANG_INTERVALS[level])}}
  return {...card,level:0,due:langAddDays(day,LANG_INTERVALS[0])};
}

// Dominio: 2 aciertos sin ayuda en días distintos, y el último al menos 7 días después del primero.
function langMastered(card){
  let days=[...new Set((card.reviews||[]).filter(r=>r.result==='ok'&&r.unaided).map(r=>r.day))].sort();
  return days.length>=2&&langDayDiff(days[0],days[days.length-1])>=7;
}
function langMetrics(goal){let vocab=Array.isArray(goal?.vocab)?goal.vocab:[];return {dominated:vocab.filter(langMastered).length,total:vocab.length}}

function langCardAvailable(goal){return Boolean(goal?.domain_profile==='language'&&goal.language?.target&&Array.isArray(goal.vocab)&&goal.vocab.length)}
function langVoiceAvailable(lang,voices){
  let base=String(lang||'').toLowerCase().split('-')[0];
  return Array.isArray(voices)&&voices.some(v=>String(v?.lang||'').toLowerCase().split(/[-_]/)[0]===base);
}
function langDictationAvailable(goal,voices){return langCardAvailable(goal)&&langVoiceAvailable(goal.language.target,voices)}

function langFind(goal,id){let card=(goal.vocab||[]).find(c=>c&&c.id===id);if(!card)throw Error('Esa palabra ya no existe.');return card}
function langEvent(goal,type,fields,at){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type,version:LANG_VERSION,...fields,creates_evidence:false,at})}

// Alta de palabras. Rechaza duplicados normalizados (guardados o del mismo lote) y el límite de 3000.
function langAddWords(goal,words,at=now()){
  goal.vocab=Array.isArray(goal.vocab)?goal.vocab:[];
  if(goal.vocab.length+words.length>LANG_VOCAB_MAX)throw Error(`Esta meta ya tiene ${LANG_VOCAB_MAX} palabras; no caben más.`);
  let seen=new Set(goal.vocab.map(c=>langNorm(c.word)));
  let day=dailyDate(at),added=[];
  for(let w of words){
    let key=langNorm(w.word);
    if(!key)throw Error('Una palabra está vacía.');
    if(seen.has(key))throw Error(`La palabra «${w.word}» ya está guardada.`);
    seen.add(key);
    added.push({id:newId('vocab'),word:w.word,translation:w.translation,example:w.example,alts:[...(w.alts||[])],note:w.note||'',level:0,due:day,created_at:at,reviews:[]});
  }
  goal.vocab=[...goal.vocab,...added];
  langEvent(goal,'LANG_WORDS_ADDED',{count:added.length},at);
  return added;
}

// Repaso de una tarjeta. «casi» no registra revisión ni mueve la tarjeta: se vuelve a pedir.
function langReview(goal,cardId,direction,answer,at=now()){
  let card=langFind(goal,cardId),result=langGrade(answer,card,direction);
  if(result==='casi')return result;
  let day=dailyDate(at),next=langSchedule(card,result,day);
  next.reviews=[...(card.reviews||[]),{day,direction,result,unaided:true}].slice(-LANG_REVIEWS_KEEP);
  goal.vocab=goal.vocab.map(c=>c.id===cardId?next:c);
  langEvent(goal,'LANG_REVIEW',{card_id:cardId,direction,result,day},at);
  return result;
}

// Dictado: comparación palabra por palabra con la frase de ejemplo (posición a posición).
function langDictationDiff(expected,typed){
  let exp=langNorm(expected).split(' ').filter(Boolean),got=langNorm(typed).split(' ').filter(Boolean);
  let words=exp.map((e,i)=>({expected:e,typed:got[i]||'',ok:got[i]===e}));
  let missing=Math.max(0,exp.length-got.length),extra=Math.max(0,got.length-exp.length);
  return {ok:missing===0&&extra===0&&words.every(w=>w.ok),words,missing,extra};
}

// Retroalimentación: el paso 1 solo muestra fragmento, tipo y pista (nunca la forma correcta).
function langFeedbackView(errors){return (errors||[]).map(e=>({id:e.id,fragment:e.fragment,type:e.type,hint:e.hint}))}
// El paso 2 da la forma correcta solo para lo que no se resolvió.
function langRecheckMerge(errors,results){
  return (errors||[]).map(e=>{let r=(results||[]).find(x=>x.id===e.id)||{resolved:false};let resolved=r.resolved===true;
    return {id:e.id,fragment:e.fragment,type:e.type,hint:e.hint,resolved,...(resolved?{}:{correct:r.correct})}});
}

// Interfaz: tarjeta en el mapa y página de práctica. Solo para metas con perfil de idiomas.
function langGoto(p,ui={}){langUI={...(langUI||{}),...ui};page=p;render()}
function langGoal(){return store.goals.find(x=>x&&x.id===langUI?.goalId)||g()}
function langCard(goal){
  if(!goal||goal.domain_profile!=='language')return null;
  let box=E('section');box.className='box';
  let m=langMetrics(goal);
  box.append(E('p',`Vocabulario: ${m.total} palabras · dominadas: ${m.dominated} de ${m.total}`));
  box.append(B('Vocabulario y escritura',()=>langGoto('idiomas',{goalId:goal.id}),true));
  return box;
}
function langHighlight(text,errors){
  let out=E('p'),pos=0;
  let marks=errors.map(e=>({e,at:text.indexOf(e.fragment)})).filter(x=>x.at>=0).sort((a,b)=>a.at-b.at);
  for(let {e,at} of marks){
    if(at<pos)continue;
    out.append(text.slice(pos,at));
    let mark=E('u',e.fragment);mark.title=e.type;out.append(mark);
    pos=at+e.fragment.length;
  }
  out.append(text.slice(pos));
  return out;
}
function langSetupBlock(goal){
  let box=block('Idioma y nivel');
  let target=E('input'),native=E('input'),mcer=E('select');
  target.value=goal.language?.target||'';target.placeholder='Idioma meta, p. ej. en';
  native.value=goal.language?.native||'es';native.placeholder='Tu lengua materna';
  for(let level of LANG_MCER){let o=E('option',level||'No lo sé');o.value=level;if((goal.language?.mcer||'')===level)o.selected=true;mcer.append(o)}
  box.append(E('p','Idioma meta'),target,E('p','Lengua materna'),native,E('p','Nivel MCER (si lo sabes)'),mcer);
  box.append(B('Guardar idioma',()=>{try{let t=target.value.trim();if(!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(t))throw Error('Escribe el idioma meta con código, p. ej. en o pt-BR.');goal.language={target:t,native:native.value.trim()||'es',mcer:mcer.value};save();render()}catch(e){note(e.message||String(e),true)}},true));
  return box;
}
function langWordsBlock(goal){
  let box=block('Palabras nuevas por frecuencia');
  let topic=E('input'),band=E('select');topic.placeholder='Tema, p. ej. compras en la tienda';
  for(let i=1;i<=10;i++){let o=E('option',`Banda ${i}`);o.value=String(i);band.append(o)}
  box.append(topic,band);
  let list=E('div');box.append(list);
  if(langUI?.proposal)for(let w of langUI.proposal.words){list.append(E('p',`${w.word} — ${w.translation}`),E('small',w.example))}
  box.append(B('Pedir lote de 12 palabras',()=>task('Preparando palabras…',async()=>{
    let out=await api('/api/lang/words',{goal_id:goal.id,topic:topic.value,band:Number(band.value)});
    langUI={...(langUI||{}),proposal:out};render();
  })));
  if(langUI?.proposal)box.append(B('Guardar este lote',()=>{try{langAddWords(goal,langUI.proposal.words,now());langUI={...langUI,proposal:null};save();render()}catch(e){note(e.message||String(e),true)}}),B('Descartar',()=>{langUI={...langUI,proposal:null};render()},true));
  return box;
}
function langReviewBlock(goal){
  let box=block('Repaso de hoy');
  let today=dailyDate(now());
  let due=(goal.vocab||[]).filter(c=>c.due<=today).slice(0,10);
  if(!due.length){box.append(E('p','No hay palabras para repasar hoy.'));return box}
  let card=due[0],direction=(card.reviews||[]).length%2?'native_to_target':'target_to_native';
  let prompt=direction==='native_to_target'?card.translation:card.word;
  box.append(E('p',`${direction==='native_to_target'?'Escribe en':'Escribe en español'}: ${prompt}`));
  let input=E('input');box.append(input);
  box.append(B('Comprobar',()=>{try{let r=langReview(goal,card.id,direction,input.value,now());save();render();if(r==='casi')note('Casi: solo falla un acento. Escríbela de nuevo; no cuenta como acierto.',true)}catch(e){note(e.message||String(e),true)}}),
    B('Ver respuesta (cuenta como fallo)',()=>{langReview(goal,card.id,direction,'',now());save();render()},true));
  return box;
}
function langWritingBlock(goal){
  let box=block('Escribe y corrige');
  let text=E('textarea');text.maxLength=600;box.append(text);
  let out=E('div');box.append(out);
  box.append(B('Pedir revisión',()=>task('Revisando…',async()=>{
    let res=await api('/api/lang/feedback',{goal_id:goal.id,text:text.value});
    langUI={...(langUI||{}),feedback:{text:text.value,errors:res.errors,step:1}};render();
  })));
  let fb=langUI?.feedback;
  if(fb&&fb.text===text.value&&fb.errors.length){
    out.append(langHighlight(fb.text,fb.errors));
    for(let e of langFeedbackView(fb.errors))out.append(E('p',`${e.fragment}: ${e.type}. ${e.hint}`));
    let corrected=E('textarea');corrected.maxLength=600;corrected.value=fb.text;box.append(E('p','Corrige tu texto, sin ver la respuesta:'),corrected);
    box.append(B('Comprobar mi corrección',()=>task('Comprobando…',async()=>{
      let res=await api('/api/lang/feedback/recheck',{goal_id:goal.id,text:fb.text,corrected:corrected.value,errors:fb.errors});
      let merged=langRecheckMerge(fb.errors,res.results);
      for(let m of merged)out.append(E('p',m.resolved?`✓ ${m.fragment}: resuelto`:`○ ${m.fragment}: forma correcta «${m.correct}»`));
      langEvent(goal,'LANG_FEEDBACK',{errors:fb.errors.length,resolved:merged.filter(m=>m.resolved).length},now());save();
    })));
  }
  return box;
}
function langDictationBlock(goal){
  let box=block('Escucha (dictado)');
  let voices=typeof speechSynthesis!=='undefined'&&speechSynthesis.getVoices?speechSynthesis.getVoices():[];
  if(!langDictationAvailable(goal,voices)){box.append(E('p','Esta actividad necesita una voz del navegador para tu idioma meta, y no hay ninguna en este dispositivo.'));return box}
  let cards=(goal.vocab||[]).filter(c=>c.example);
  let card=cards[(langUI?.dictIndex||0)%cards.length];
  box.append(E('small',LANG_NOTICE));
  let speak=(rate)=>{if(typeof speechSynthesis==='undefined')return;let u=new SpeechSynthesisUtterance(card.example);u.lang=goal.language.target;u.rate=rate;speechSynthesis.speak(u)};
  box.append(B('Escuchar',()=>speak(1)),B('Más lento',()=>speak(0.6),true));
  let input=E('input');box.append(input);
  let result=E('div');box.append(result);
  box.append(B('Comprobar dictado',()=>{let d=langDictationDiff(card.example,input.value);
    result.replaceChildren(E('p',d.ok?'Dictado completo':`${d.words.filter(w=>w.ok).length} de ${d.words.length} palabras correctas`));
    for(let w of d.words)if(!w.ok)result.append(E('p',`Esperaba «${w.expected}», escribiste «${w.typed||'nada'}»`));
    langEvent(goal,'LANG_DICTATION',{card_id:card.id,correct_words:d.words.filter(w=>w.ok).length,total_words:d.words.length},now());save();
  }));
  box.append(B('Otra frase',()=>{langUI={...(langUI||{}),dictIndex:(langUI?.dictIndex||0)+1};render()},true));
  return box;
}
function langView(){
  let goal=langGoal();
  if(!goal||goal.domain_profile!=='language'){page='dashboard';render();return}
  app.replaceChildren();nav();
  let m=langMetrics(goal);
  let head=block('Vocabulario y escritura · '+goal.goal);
  head.append(E('p',`Dominadas: ${m.dominated} de ${m.total} palabras. Dominio = acertadas sin ayuda en 2 repasos en días distintos, el último al menos 7 días después del primero.`));
  head.append(B('Volver al mapa',()=>{page='dashboard';render()},true));
  app.append(head);
  app.append(langSetupBlock(goal));
  if(goal.language?.target){app.append(langWordsBlock(goal),langReviewBlock(goal),langWritingBlock(goal),langDictationBlock(goal))}
}

if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{LANG_VERSION,LANG_VOCAB_MAX,LANG_INTERVALS,LANG_MCER,LANG_ERROR_TYPES,LANG_NOTICE,langNorm,langFold,langAddDays,langGrade,langSchedule,langMastered,langMetrics,langCardAvailable,langVoiceAvailable,langDictationAvailable,langAddWords,langReview,langDictationDiff,langFeedbackView,langRecheckMerge,langCard,langView,setLangUIForTests:v=>{langUI=v;return langUI}});}
