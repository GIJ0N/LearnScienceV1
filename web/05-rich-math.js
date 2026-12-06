// ===== rich_content_v1: fórmulas legibles (LaTeX acotado -> MathML con nodos DOM) y «Explora la relación» =====
const RICH_VERSION='rich_content_v1',MATHML_NS='http://www.w3.org/1998/Math/MathML',SVG_NS='http://www.w3.org/2000/svg';
const RICH_MAX_TEXT=8000,RICH_MAX_FORMULA=240,RICH_MAX_FORMULAS=24,TEX_MAX_TOKENS=400,TEX_MAX_DEPTH=8,TEX_MAX_NODES=600;
const TEX_GREEK=new Map(Object.entries({alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',phi:'φ',varphi:'φ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Phi:'Φ',Psi:'Ψ',Omega:'Ω'}));
const TEX_SYMBOLS=new Map(Object.entries({cdot:'⋅',times:'×',pm:'±',mp:'∓',le:'≤',leq:'≤',ge:'≥',geq:'≥',neq:'≠',ne:'≠',approx:'≈',infty:'∞',to:'→',rightarrow:'→',circ:'°',partial:'∂',ldots:'…',cdots:'…',dots:'…'}));
const TEX_BIGOPS=new Map(Object.entries({sum:'∑',int:'∫',prod:'∏'}));
const TEX_FUNCS=new Set(['sin','cos','tan','ln','log','exp']);
const TEX_TEXTCMDS=new Set(['text','mathrm','textrm','mathbf','textbf']);
const TEX_FRAC=new Set(['frac','dfrac','tfrac']);
const TEX_SPACES=new Map([[',','0.17em'],[';','0.28em'],[':','0.22em'],['!','0'],[' ','0.28em'],['quad','1em'],['qquad','2em']]);
function texTokens(s){let t=[],i=0;while(i<s.length){let c=s[i];if(c===' '||c==='\t'||c==='\n'){i++;continue}
 if(c==='\\'){let m=/^[A-Za-z]+/.exec(s.slice(i+1));if(m){let name=m[0];i+=1+name.length;if(TEX_TEXTCMDS.has(name)){while(s[i]===' ')i++;if(s[i]!=='{')return null;let j=s.indexOf('}',i);if(j<0)return null;let body=s.slice(i+1,j);if(!body||/[\\{$]/.test(body))return null;t.push({k:'text',v:body});i=j+1}else t.push({k:'cmd',v:name})}else{let d=s[i+1];if(d===undefined||!',;:! %{}$'.includes(d))return null;t.push({k:'esc',v:d});i+=2}}
 else if(c>='0'&&c<='9'){let m=/^\d+(?:[.,]\d+)?/.exec(s.slice(i));t.push({k:'num',v:m[0]});i+=m[0].length}
 else if((c>='A'&&c<='Z')||(c>='a'&&c<='z')){t.push({k:'id',v:c});i++}
 else if(c==='{'||c==='}'||c==='^'||c==='_'){t.push({k:c});i++}
 else if('+-=<>/()[]|,;:!.*'.includes(c)){t.push({k:'op',v:c});i++}
 else if(c.charCodeAt(0)>127&&!(c>='\ud800'&&c<='\udfff')){t.push({k:'u',v:c});i++}
 else return null;if(t.length>TEX_MAX_TOKENS)return null}return t}
function texParse(tokens){let pos=0,count=0;const fail=()=>{throw new RangeError('tex')},peek=()=>tokens[pos],bump=()=>{if(++count>TEX_MAX_NODES)fail()};
 function seq(stop,depth){if(depth>TEX_MAX_DEPTH)fail();let c=[];for(;;){let tk=peek();if(!tk){if(stop)fail();break}if(tk.k==='}'){if(stop==='}')break;fail()}if(tk.k==='cmd'&&tk.v==='right'){if(stop==='right')break;fail()}c.push(atom(depth))}return {t:'row',c}}
 function group(depth){if(!peek()||peek().k!=='{')fail();pos++;let r=seq('}',depth+1);pos++;return r}
 function arg(depth){let tk=peek();if(!tk)fail();if(tk.k==='{')return group(depth);if(tk.k==='num'&&tk.v.length>1){let extra=texTokens(tk.v.slice(1));if(!extra)fail();tokens.splice(pos,1,{k:'num',v:tk.v[0]},...extra)}return base(depth+1)}
 function atom(depth){let b=base(depth),sub=null,sup=null;for(;;){let tk=peek();if(tk&&tk.k==='^'){if(sup)fail();pos++;sup=arg(depth)}else if(tk&&tk.k==='_'){if(sub)fail();pos++;sub=arg(depth)}else break}bump();if(sub&&sup)return {t:'subsup',b,sub,sup};if(sup)return {t:'sup',b,sup};if(sub)return {t:'sub',b,sub};return b}
 function delim(){let tk=tokens[pos++];if(!tk)fail();if(tk.k==='op'&&'()[]|.'.includes(tk.v))return tk.v==='.'?'':tk.v;if(tk.k==='esc'&&(tk.v==='{'||tk.v==='}'))return tk.v;fail()}
 function base(depth){if(depth>TEX_MAX_DEPTH)fail();let tk=tokens[pos++];if(!tk)fail();bump();
  switch(tk.k){case 'num':return {t:'mn',v:tk.v};case 'id':return {t:'mi',v:tk.v};case 'u':return /\p{L}/u.test(tk.v)?{t:'mi',v:tk.v}:{t:'mo',v:tk.v};
   case 'op':return {t:'mo',v:tk.v==='-'?'−':tk.v==='*'?'∗':tk.v};case 'text':return {t:'mtext',v:tk.v};
   case 'esc':return TEX_SPACES.has(tk.v)?{t:'mspace',w:TEX_SPACES.get(tk.v)}:{t:'mo',v:tk.v};
   case '{':pos--;return group(depth);
   case 'cmd':{let n=tk.v;
    if(TEX_FRAC.has(n)){let a=arg(depth),b=arg(depth);return {t:'frac',a,b}}
    if(n==='sqrt'){let nx=peek();if(nx&&nx.k==='op'&&nx.v==='['){pos++;let c=[];for(;;){let t2=peek();if(!t2)fail();if(t2.k==='op'&&t2.v===']'){pos++;break}c.push(atom(depth+1))}let body=arg(depth);return {t:'root',idx:{t:'row',c},body}}return {t:'sqrt',body:arg(depth)}}
    if(TEX_GREEK.has(n))return {t:'mi',v:TEX_GREEK.get(n)};if(TEX_SYMBOLS.has(n))return {t:'mo',v:TEX_SYMBOLS.get(n)};if(TEX_BIGOPS.has(n))return {t:'mo',v:TEX_BIGOPS.get(n),big:true};
    if(TEX_FUNCS.has(n))return {t:'mi',v:n};if(TEX_SPACES.has(n))return {t:'mspace',w:TEX_SPACES.get(n)};
    if(n==='left'){let open=delim(),inner=seq('right',depth+1);if(!peek()||peek().k!=='cmd'||peek().v!=='right')fail();pos++;let close=delim();return {t:'fenced',open,close,c:inner.c}}
    fail()}
   default:fail()}}
 let root=seq(null,0);return root}
function texBuild(node,mk){let leaf=(name,text)=>{let e=mk(name);e.textContent=text;return e},wrap=(name,...kids)=>{let e=mk(name);for(let k of kids)e.append(k);return e},row=n=>{let e=mk('mrow');for(let c of n.c)e.append(texBuild(c,mk));return e};
 switch(node.t){case 'row':return row(node);case 'mn':return leaf('mn',node.v);case 'mi':return leaf('mi',node.v);case 'mo':{let e=leaf('mo',node.v);if(node.big)e.setAttribute('largeop','true');return e}
  case 'mtext':return leaf('mtext',node.v);case 'mspace':{let e=mk('mspace');e.setAttribute('width',node.w);return e}
  case 'frac':return wrap('mfrac',texBuild(node.a,mk),texBuild(node.b,mk));case 'sqrt':return wrap('msqrt',texBuild(node.body,mk));case 'root':return wrap('mroot',texBuild(node.body,mk),texBuild(node.idx,mk));
  case 'sup':return wrap('msup',texBuild(node.b,mk),texBuild(node.sup,mk));case 'sub':return wrap('msub',texBuild(node.b,mk),texBuild(node.sub,mk));case 'subsup':return wrap('msubsup',texBuild(node.b,mk),texBuild(node.sub,mk),texBuild(node.sup,mk));
  case 'fenced':{let e=mk('mrow');if(node.open)e.append(leaf('mo',node.open));for(let c of node.c)e.append(texBuild(c,mk));if(node.close)e.append(leaf('mo',node.close));return e}}
 throw new RangeError('tex')}
// Devuelve un elemento <math> o null (no soportado, mal balanceado, demasiado largo o sin createElementNS): quien llama muestra el texto original.
function texToMathML(src,display=false){if(typeof src!=='string'||!src.trim()||src.length>RICH_MAX_FORMULA||typeof document==='undefined'||typeof document.createElementNS!=='function'||/[\p{Cc}\p{Cf}]/u.test(src.replace(/[\t\n]/g,'')))return null;
 try{let tokens=texTokens(src);if(!tokens||!tokens.length)return null;let ast=texParse(tokens),mk=name=>document.createElementNS(MATHML_NS,name),math=mk('math'),label=src.trim();math.setAttribute('display',display?'block':'inline');math.setAttribute('alttext',label);for(let c of ast.c)math.append(texBuild(c,mk));return math}catch{return null}}
function richClose(text,from,display){let i=from;while(i<text.length){let c=text[i];if(c==='\\'){i+=2;continue}if(c==='$'){if(display)return text[i+1]==='$'?i:-1;if(text[i+1]==='$')return -1;return i}if(!display&&c==='\n')return -1;i++}return -1}
// Señal matemática real de una fórmula en línea (espejo de has_math_signal en explore_expr.py): un comando `\`, `^`, `_`, `=`/`<`/`>`, llaves,
// un operador entre operandos, una sola letra o una tupla numérica. `echo $HOME/$USER`, `$x=$y;` o `grep ^a$|^b$` no son fórmulas.
const RICH_SIGNAL=/\\[A-Za-z]|[\^_=<>{}]|[\p{L}\p{N}_)\]}]\s*[+\-*/]\s*[\p{L}\p{N}_(\[\\{]/u,RICH_VAR=/^\s*\p{L}\s*$/u,RICH_NEAR=240;
// Tupla o intervalo numérico entre paréntesis o corchetes: `$(0,0)$`, `$[-1, 2.5]$`. Dos o más números; nada más.
const RICH_TUPLE=/^\s*[(\[]\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)+\s*[)\]]\s*$/u;
const richSignal=src=>RICH_SIGNAL.test(src)||RICH_VAR.test(src)||RICH_TUPLE.test(src),richWord=ch=>ch!==undefined&&/[\p{L}\p{N}]/u.test(ch);
// Segmenta un texto de CONTENIDO (nunca texto del aprendiz). null = no hay nada que interpretar.
// Reglas: no se interpreta entre `backticks`; una fórmula en línea no va pegada a letra/dígito antes del `$` de apertura ni a letra, dígito o `/` tras el de cierre,
// no empieza ni termina en espacio y debe tener señal matemática; `$a$$b$` pegadas se dejan literales; más de 24 fórmulas => todo literal.
// Comandos LaTeX que, sin `$`, indican matemática (misma lista que LATEX_COMMAND_NAMES en app_legacy.py).
const LATEX_BARE_COMMANDS=new Set(['Delta','Gamma','Lambda','Omega','Phi','Pi','Psi','Sigma','Theta','Xi','alpha','approx','beta','cdot','cdots','chi','circ','cos','delta','dfrac','dots','epsilon','eta','exp','frac','gamma','ge','geq','infty','int','iota','kappa','lambda','ldots','le','left','leq','ln','log','mathbf','mathrm','mp','mu','ne','neq','nu','omega','partial','phi','pi','pm','prod','psi','qquad','quad','rho','right','rightarrow','sigma','sin','sqrt','sum','tan','tau','text','textbf','textrm','tfrac','theta','times','to','varepsilon','varphi','vartheta','xi','zeta']);
const bareLatex=text=>{for(const m of text.matchAll(/\\([A-Za-z]+)/g))if(LATEX_BARE_COMMANDS.has(m[1]))return true;return false};
// Tramos matemáticos sin `$` (bare_latex_spans_v1): empiezan en un comando conocido (o en operandos pegados sin espacio) y terminan antes de una palabra de 2+ letras.
const RICH_MATH_WORDS=new Set(['dx','dy','dt','dz','du','dv','dr','ds']),RICH_MATH_OPS='+-=/*()<>|',RICH_CMD_RE=/\\(?:[A-Za-z]+|[^A-Za-z])/y;
const richLetter=ch=>ch!==undefined&&/\p{L}/u.test(ch),richDigit=ch=>ch!==undefined&&/[0-9]/.test(ch),richSpace=ch=>ch!==undefined&&/\s/.test(ch);
const richWordAt=(text,j)=>{let k=j;while(k<text.length&&richLetter(text[k]))k++;return text.slice(j,k)};
// Token matemático en j (sin espacio previo): comando, dígito, operador, letra suelta o diferencial (dx).
const richMathAt=(text,j)=>{let c=text[j];if(c===undefined)return false;if(c==='\\'||richDigit(c)||RICH_MATH_OPS.includes(c))return true;if(richLetter(c)){let w=richWordAt(text,j);return w.length===1||RICH_MATH_WORDS.has(w)}return false};
// Fin exclusivo de un grupo {...} que empieza en i, o -1 si no está balanceado.
const richGroupEnd=(text,i)=>{let d=0;for(let k=i;k<text.length;k++){let c=text[k];if(c==='\\'){k++;continue}if(c==='{')d++;else if(c==='}'&&--d===0)return k+1}return -1};
// Inicio del tramo: el comando, más los operandos pegados sin espacio justo antes (`2\cdot`, `x=\frac`). `f(x) = \frac` no los arrastra.
const richSpanStart=(text,k)=>{let s=k;while(s>0){let c=text[s-1];if(richSpace(c))break;if(richDigit(c)||RICH_MATH_OPS.includes(c)){s--;continue}if(richLetter(c)&&!richLetter(text[s-2])){s--;continue}break}return s};
// Fin exclusivo del tramo que empieza en k (un comando), o -1 si está mal formado (llave sin cerrar, `^` sin argumento).
const richBareSpan=(text,k)=>{let i=k;const arg=j=>{if(text[j]==='{')return richGroupEnd(text,j);if(text[j]==='\\'){RICH_CMD_RE.lastIndex=j;return RICH_CMD_RE.exec(text)?RICH_CMD_RE.lastIndex:-1}return j<text.length?j+1:-1};
 while(i<text.length){let c=text[i];
  if(c==='\\'){RICH_CMD_RE.lastIndex=i;if(!RICH_CMD_RE.exec(text))return -1;i=RICH_CMD_RE.lastIndex;continue}
  if(c==='{'){let e=richGroupEnd(text,i);if(e<0)return -1;i=e;continue}
  if(c==='^'||c==='_'){let e=arg(i+1);if(e<0)return -1;i=e;continue}
  if(richDigit(c)||RICH_MATH_OPS.includes(c)){i++;continue}
  if(c===','||c==='.'){if(richMathAt(text,i+1)){i++;continue}return i}
  if(richLetter(c)){let w=richWordAt(text,i);if(w.length===1||RICH_MATH_WORDS.has(w)){i+=w.length;continue}return i}
  if(richSpace(c)){let j=i;while(j<text.length&&richSpace(text[j]))j++;if(richMathAt(text,j)){i=j;continue}return i}
  return i}
 return i};
const GAP_STATUS_LABELS=new Map([['CONFIRMED','confirmada'],['SUSPECTED','sospechada'],['REJECTED','descartada']]);
// Estado de una laguna para la UI (solo texto visible; el dato interno no cambia).
const gapStatusLabel=status=>GAP_STATUS_LABELS.get(status)||'incierta';
function richParts(text){if(typeof text!=='string'||text.length>RICH_MAX_TEXT||typeof document==='undefined'||typeof document.createElementNS!=='function')return null;
 // Sin `$` solo se convierten tramos que empiezan en un comando LaTeX conocido; el resto queda como texto con sus espacios. Un tramo que no convierte queda literal.
 if(text.indexOf('$')<0){if(!bareLatex(text))return null;let out=[],buf='',i=0,pos=0,formulas=0,changed=false,cmd=/\\([A-Za-z]+)/g;const flush=()=>{if(buf){out.push(typeof document.createTextNode==='function'?document.createTextNode(buf):E('span',buf));buf=''}};
  while(pos<text.length){cmd.lastIndex=pos;let m=cmd.exec(text);if(!m)break;
   if(!LATEX_BARE_COMMANDS.has(m[1])){pos=m.index+m[0].length;continue}
   let e=richBareSpan(text,m.index);if(e<0){pos=m.index+m[0].length;continue}
   let s=Math.max(richSpanStart(text,m.index),i),math=texToMathML(text.slice(s,e),false);
   if(!math){pos=e;continue}
   if(formulas>=RICH_MAX_FORMULAS)return null;
   buf+=text.slice(i,s);flush();out.push(math);formulas++;i=e;pos=e;changed=true}
  buf+=text.slice(i);flush();return changed?out:null}
 let out=[],buf='',i=0,formulas=0,changed=false;const flush=()=>{if(buf){out.push(typeof document.createTextNode==='function'?document.createTextNode(buf):E('span',buf));buf=''}};
 while(i<text.length){let c=text[i];
  if(c==='`'){let j=text.indexOf('`',i+1);if(j>0){buf+=text.slice(i,j+1);i=j+1;continue}buf+=c;i++;continue}
  if(c==='\\'&&text[i+1]==='$'){buf+='$';i+=2;changed=true;continue}
  if(c==='\\'&&i+1<text.length){buf+=c+text[i+1];i+=2;continue}
  if(c==='$'){let display=text[i+1]==='$',open=display?2:1,j=richClose(text,i+open,display);
   if(j>=0){let src=text.slice(i+open,j),next=text[j+open],ok=src.trim()&&!richWord(text[i-1])&&(display||(!/^\s/.test(src)&&!/\s$/.test(src)&&!richWord(next)&&next!=='/'))&&richSignal(src);
    let math=ok?texToMathML(src,display):null;
    if(math){if(formulas>=RICH_MAX_FORMULAS)return null;flush();if(display){let wrap=E('span');wrap.className='math-block';wrap.append(math);out.push(wrap)}else out.push(math);formulas++;i=j+open;changed=true;continue}
    if(ok){buf+=text.slice(i,j+open);i=j+open;continue}}
   buf+=display?'$$':'$';i+=open;continue}
  buf+=c;i++}
 flush();return changed?out:null}
// Único punto de pintado de texto de contenido: igual que E(), pero interpreta $...$ y $$...$$. Texto sin `$` queda idéntico a E().
function richInto(el,text){let parts=richParts(text);if(!parts){el.textContent=text;return el}el.textContent='';el.append(...parts);return el}
function X(tag,text,cls){let e=E(tag);if(cls)e.className=cls;if(text===undefined)return e;if(tag==='pre'){e.textContent=text;return e}return richInto(e,text)}
// Recorte de CONTENIDO generado (espejo de clip_rich en explore_expr.py): igual que trim().slice(0,n) salvo que el corte caiga dentro de una fórmula
// abierta a <= 240 caracteres, con delimitador válido y señal matemática; entonces corta antes de ella. Nunca devuelve vacío si el texto no lo era.
// No usar con texto del aprendiz, claves, huellas ni JSON de memoria.
function richClip(value,n){let text=String(value??'').trim();if(text.length<=n)return text;let head=text.slice(0,n);if(head.indexOf('$')<0)return head;let openAt=-1,openDelim='',i=0;while(i<head.length){let c=head[i];if(c==='\\'){i+=2;continue}if(c==='$'){let d=head.slice(i,i+2)==='$$'?'$$':'$';if(openAt<0){openAt=i;openDelim=d}else if(d===openDelim)openAt=-1;i+=d.length;continue}i++}
 if(openAt<0||n-openAt>RICH_NEAR)return head;let tail=head.slice(openAt+openDelim.length);if(openDelim==='$'&&(!tail||/^\s/.test(tail)))return head;if(!richSignal(tail))return head;let cut=head.slice(0,openAt).replace(/\s+$/,'');return cut||head}
