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
function langMetrics(goal){let vocab=Array.isArray(goal?.vocab)?goal.vocab:[];return {dominated:vocab.filter(langMastered).length,total:vocab.length,dictation:langDictationMetrics(goal)}}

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

// Dictado: alineación por distancia de edición entre palabras (no posicional). Sustituir cuesta 1; faltar o sobrar, 1 cada una.
function langAlign(exp,got){
  let n=exp.length,m=got.length,d=Array.from({length:n+1},()=>new Array(m+1).fill(0));
  for(let i=0;i<=n;i++)d[i][0]=i;for(let j=0;j<=m;j++)d[0][j]=j;
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)d[i][j]=Math.min(d[i-1][j-1]+(exp[i-1]===got[j-1]?0:1),d[i-1][j]+1,d[i][j-1]+1);
  let i=n,j=m,ops=[];
  while(i>0||j>0){
    if(i>0&&j>0&&d[i][j]===d[i-1][j-1]+(exp[i-1]===got[j-1]?0:1)){let ok=exp[i-1]===got[j-1];ops.push({op:ok?'match':'sub',expected:exp[i-1],typed:got[j-1],ok});i--;j--}
    else if(i>0&&d[i][j]===d[i-1][j]+1){ops.push({op:'missing',expected:exp[i-1],typed:'',ok:false});i--}
    else{ops.push({op:'extra',expected:'',typed:got[j-1],ok:false});j--}
  }
  return ops.reverse();
}
function langDictationDiff(expected,typed){
  let exp=langNorm(expected).split(' ').filter(Boolean),got=langNorm(typed).split(' ').filter(Boolean);
  let words=langAlign(exp,got);
  let correct=words.filter(w=>w.ok).length,missing=words.filter(w=>w.op==='missing').length,extra=words.filter(w=>w.op==='extra').length;
  return {ok:correct===exp.length&&extra===0,words,correct,total:exp.length,missing,extra};
}
function langDictationMetrics(goal){
  let ev=(goal?.events||[]).filter(e=>e&&e.type==='LANG_DICTATION');
  return {sentences:ev.length,correct:ev.reduce((a,e)=>a+(e.correct_words||0),0),total:ev.reduce((a,e)=>a+(e.total_words||0),0)};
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
// Campos de respuesta: sin corrector ni mayúsculas automáticas, con el idioma meta.
function langInput(el,lang){el.spellcheck=false;el.autocapitalize='none';el.autocomplete='off';el.autocorrect='off';el.setAttribute?.('autocorrect','off');el.lang=lang||'';return el}
// Las voces suelen llegar después de la primera lectura: se escucha «voiceschanged» una sola vez y se vuelve a pintar.
let langVoiceWatch=false;
function langVoices(){
  if(typeof speechSynthesis==='undefined'||!speechSynthesis.getVoices)return [];
  let voices=speechSynthesis.getVoices()||[];
  if(!voices.length&&!langVoiceWatch&&speechSynthesis.addEventListener){
    langVoiceWatch=true;
    speechSynthesis.addEventListener('voiceschanged',()=>{if(page==='idiomas')render()},{once:true});
  }
  return voices;
}
function langCard(goal){
  if(!goal||goal.domain_profile!=='language')return null;
  let box=E('section');box.className='box';
  let m=langMetrics(goal);
  box.append(E('p',`Vocabulario: ${m.total} palabras · dominadas: ${m.dominated} de ${m.total}`));
  box.append(E('small',`Dictado: ${m.dictation.correct} de ${m.dictation.total} palabras correctas en ${m.dictation.sentences} frases`));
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
  if(langUI?.proposal)for(let w of langUI.proposal.words){list.append(E('p',`${w.word} — ${w.translation}`),X('small',w.example))}
  box.append(B('Pedir hasta 12 palabras',()=>task('Preparando palabras…',async()=>{
    const at=screenKey();let out=await api('/api/lang/words',{goal_id:goal.id,topic:topic.value,band:Number(band.value)});
    langUI={...(langUI||{}),proposal:out};renderAt(at);
  })));
  if(langUI?.proposal)box.append(B('Guardar este lote',()=>{try{langAddWords(goal,langUI.proposal.words,now());langUI={...langUI,proposal:null};save();render()}catch(e){note(e.message||String(e),true)}}),B('Descartar',()=>{langUI={...langUI,proposal:null};render()},true));
  return box;
}
function langReviewBlock(goal){
  let box=block('Repaso de hoy');
  if(langUI?.reveal){let r=langUI.reveal;box.append(E('p',`Respuesta correcta: ${r.word} = ${r.translation}${r.alts?.length?' (también: '+r.alts.join(', ')+')':''}`))}
  let today=dailyDate(now());
  let due=(goal.vocab||[]).filter(c=>c.due<=today).slice(0,10);
  if(!due.length){box.append(E('p','No hay palabras para repasar hoy.'));return box}
  let card=due[0],direction=(card.reviews||[]).length%2?'native_to_target':'target_to_native';
  let prompt=direction==='native_to_target'?card.translation:card.word;
  box.append(E('p',`${direction==='native_to_target'?'Escribe en '+goal.language.target:'Escribe en '+goal.language.native}: ${prompt}`));
  let input=langInput(E('input'),direction==='native_to_target'?goal.language.target:goal.language.native);box.append(input);
  let reveal=(result)=>({word:card.word,translation:card.translation,alts:card.alts||[],result});
  box.append(B('Comprobar',()=>{try{let r=langReview(goal,card.id,direction,input.value,now());langUI={...(langUI||{}),reveal:r==='fallo'?reveal(r):null};save();render();if(r==='casi')note('Casi: solo falla un acento. Escríbela de nuevo; no cuenta como acierto.',true)}catch(e){note(e.message||String(e),true)}}),
    B('Ver respuesta (cuenta como fallo)',()=>{langReview(goal,card.id,direction,'',now());langUI={...(langUI||{}),reveal:reveal('fallo')};save();render()},true));
  return box;
}
function langWritingBlock(goal){
  let box=block('Escribe y corrige');
  let text=langInput(E('textarea'),goal.language.target);text.maxLength=600;text.value=langUI?.draft||'';const langDp=activeProfile?.profile_id||goal.profile_id,langDk='lang:write:'+goal.id;if(!text.value)text.value=draftLoad(langDp,langDk)||'';
  text.oninput=()=>{langUI={...(langUI||{}),draft:text.value};draftSave(langDp,langDk,text.value)};
  box.append(text);
  let out=E('div');box.append(out);
  box.append(B('Pedir revisión',answerTap('Revisando…',async()=>{const at=screenKey();
    let draft=text.value;
    let res=await api('/api/lang/feedback',{goal_id:goal.id,text:draft});
    langUI={...(langUI||{}),draft,feedback:{text:draft,errors:res.errors,corrected:draft,results:null}};
    renderAt(at);
  })));
  let fb=langUI?.feedback;
  if(fb&&fb.errors.length){
    out.append(langHighlight(fb.text,fb.errors));
    for(let e of langFeedbackView(fb.errors))out.append(X('p',`${e.fragment}: ${e.type}. ${e.hint}`));
    let corrected=langInput(E('textarea'),goal.language.target);corrected.maxLength=600;corrected.value=fb.corrected||fb.text;
    corrected.oninput=()=>{langUI={...langUI,feedback:{...langUI.feedback,corrected:corrected.value}}};
    box.append(E('p','Corrige tu texto, sin ver la respuesta:'),corrected);
    box.append(B('Comprobar mi corrección',answerTap('Comprobando…',async()=>{const at=screenKey();
      let cur=langUI.feedback;
      let res=await api('/api/lang/feedback/recheck',{goal_id:goal.id,text:cur.text,corrected:corrected.value,errors:cur.errors});
      let merged=langRecheckMerge(cur.errors,res.results);
      langEvent(goal,'LANG_FEEDBACK',{errors:cur.errors.length,resolved:merged.filter(m=>m.resolved).length},now());save();
      langUI={...langUI,feedback:{...cur,corrected:corrected.value,results:merged}};
      renderAt(at);
    })));
    if(fb.results)for(let m of fb.results)out.append(E('p',m.resolved?`✓ ${m.fragment}: resuelto`:`○ ${m.fragment}: forma correcta «${m.correct}»`));
  }
  return box;
}
function langDictationBlock(goal){
  let box=block('Escucha (dictado)');
  let voices=langVoices();
  if(!langDictationAvailable(goal,voices)){box.append(E('p','Esta actividad necesita una voz del navegador para tu idioma meta, y no hay ninguna en este dispositivo.'));return box}
  let cards=(goal.vocab||[]).filter(c=>c.example);
  let card=cards[(langUI?.dictIndex||0)%cards.length];
  box.append(E('small',LANG_NOTICE));
  let speak=(rate)=>{if(typeof speechSynthesis==='undefined'||typeof SpeechSynthesisUtterance==='undefined')return;let u=new SpeechSynthesisUtterance(card.example);u.lang=goal.language.target;u.rate=rate;speechSynthesis.speak(u)};
  box.append(B('Escuchar',()=>speak(1)),B('Más lento',()=>speak(0.6),true));
  let input=langInput(E('input'),goal.language.target);box.append(input);
  let result=E('div');box.append(result);
  box.append(B('Comprobar dictado',()=>{let d=langDictationDiff(card.example,input.value);
    result.replaceChildren(E('p',d.ok?'Dictado completo':`${d.correct} de ${d.total} palabras correctas`));
    for(let w of d.words)if(!w.ok)result.append(E('p',w.op==='extra'?`Sobra «${w.typed}»`:w.op==='missing'?`Falta «${w.expected}»`:`Esperaba «${w.expected}», escribiste «${w.typed}»`));
    langEvent(goal,'LANG_DICTATION',{card_id:card.id,correct_words:d.correct,total_words:d.total},now());save();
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
  head.append(E('p',`Dictado: ${m.dictation.correct} de ${m.dictation.total} palabras correctas en ${m.dictation.sentences} frases.`));
  head.append(B('Volver al mapa',()=>{page='dashboard';render()},true));
  app.append(head);
  app.append(langSetupBlock(goal));
  if(goal.language?.target){app.append(langWordsBlock(goal),langReviewBlock(goal),langWritingBlock(goal),langDictationBlock(goal))}
}

if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{LANG_VERSION,LANG_VOCAB_MAX,LANG_INTERVALS,LANG_MCER,LANG_ERROR_TYPES,LANG_NOTICE,langNorm,langFold,langAddDays,langGrade,langSchedule,langMastered,langMetrics,langDictationMetrics,langCardAvailable,langVoiceAvailable,langDictationAvailable,langAddWords,langReview,langDictationDiff,langFeedbackView,langRecheckMerge,langCard,langView,langVoices,langWritingBlock,langReviewBlock,langDictationBlock,langHighlight,setLangUIForTests:v=>{langUI=v;return langUI}});}
