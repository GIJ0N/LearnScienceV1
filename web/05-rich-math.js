// ===== rich_content_v1 + latex_coverage_v2: fórmulas legibles (LaTeX acotado -> MathML con nodos DOM) y «Explora la relación» =====
const RICH_VERSION='rich_content_v1',MATHML_NS='http://www.w3.org/1998/Math/MathML',SVG_NS='http://www.w3.org/2000/svg';
const RICH_MAX_TEXT=8000,RICH_MAX_FORMULA=240,RICH_MAX_FORMULAS=24,TEX_MAX_TOKENS=400,TEX_MAX_DEPTH=8,TEX_MAX_NODES=600,TEX_MAX_ROWS=10,TEX_MAX_COLS=10;
const TEX_GREEK=new Map(Object.entries({alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',rho:'ρ',varrho:'ϱ',sigma:'σ',varsigma:'ς',tau:'τ',upsilon:'υ',phi:'φ',varphi:'φ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Upsilon:'Υ',Phi:'Φ',Psi:'Ψ',Omega:'Ω'}));
const TEX_SYMBOLS=new Map(Object.entries({longrightarrow:'⟶',longleftarrow:'⟵',longleftrightarrow:'⟷',rightleftharpoons:'⇌',cdot:'⋅',times:'×',pm:'±',mp:'∓',le:'≤',leq:'≤',ge:'≥',geq:'≥',neq:'≠',ne:'≠',approx:'≈',infty:'∞',to:'→',rightarrow:'→',circ:'°',partial:'∂',ldots:'…',cdots:'…',dots:'…',nabla:'∇',hbar:'ℏ',ell:'ℓ',oint:'∮',iint:'∬',angle:'∠',perp:'⊥',parallel:'∥',mid:'∣',cap:'∩',cup:'∪',emptyset:'∅',varnothing:'∅',neg:'¬',lnot:'¬',land:'∧',lor:'∨',equiv:'≡',in:'∈',notin:'∉',subset:'⊂',subseteq:'⊆',supset:'⊃',supseteq:'⊇',forall:'∀',exists:'∃',Rightarrow:'⇒',Leftarrow:'⇐',Leftrightarrow:'⇔',leftarrow:'←',leftrightarrow:'↔',mapsto:'↦',implies:'⟹',iff:'⟺',propto:'∝',sim:'∼',simeq:'≃',cong:'≅',ll:'≪',gg:'≫',prime:'′',degree:'°',therefore:'∴',because:'∵',star:'⋆',ast:'∗',bullet:'•',div:'÷',backslash:'\\',langle:'⟨',rangle:'⟩',lfloor:'⌊',rfloor:'⌋',lceil:'⌈',rceil:'⌉',vert:'|',Vert:'‖'}));
const TEX_BIGOPS=new Map(Object.entries({sum:'∑',int:'∫',prod:'∏'}));
const TEX_FUNCS=new Set(['sin','cos','tan','ln','log','exp']);
// Operadores con límites: en display el subíndice va debajo (munder); en línea, como subíndice (msub).
const TEX_OPLIM=new Set(['lim','max','min','sup','inf','det','arg']);
const TEX_TEXTCMDS=new Set(['text','mathrm','textrm','textbf']);
const TEX_OPNAME=new Set(['operatorname']);
const TEX_ACCENTS=new Map(Object.entries({bar:'¯',overline:'¯',hat:'^',widehat:'^',tilde:'˜',widetilde:'˜',vec:'→',overrightarrow:'→',dot:'˙',ddot:'¨'}));
const TEX_FONTS=new Map(Object.entries({mathbb:'double-struck',mathcal:'script',mathbf:'bold',boldsymbol:'bold',mathit:'italic',mathsf:'sans-serif',mathrm:'normal',text:'normal',textrm:'normal',textbf:'bold'}));
// Cuerpo de \mathrm, \text... (con \comandos, ^ o _ dentro) o llaves: `{...}` equilibradas, o null.
const texGroup=(s,i)=>{if(s[i]!=='{')return null;let d=0;for(let k=i;k<s.length;k++){let c=s[k];if(c==='\\'){k++;continue}if(c==='{')d++;else if(c==='}'&&--d===0)return {body:s.slice(i+1,k),end:k+1}}return null};
// Contenido de $...$ sin señal que aun así es símbolo: una letra con prima o factorial (`$y'$`, `$n!$`) o una llamada (`$f(x)$`, `$P(A)$`).
const RICH_SYMBOLIC=/^\p{L}(?:'{1,2}|!)?$|^\p{L}\s*\([^()]+\)$/u;
const TEX_DOUBLE={R:'ℝ',N:'ℕ',Z:'ℤ',Q:'ℚ',C:'ℂ',P:'ℙ'};
// Estilos y límites que no cambian la lectura: se ignoran sin romper la fórmula.
const TEX_IGNORED=new Set(['displaystyle','textstyle','scriptstyle','limits','nolimits']);
const TEX_ENV_CMDS=new Set(['begin','end']);
const TEX_DELIM_CMDS=new Set(['langle','rangle','lfloor','rfloor','lceil','rceil','vert','Vert']);
// Entornos: [apertura, cierre, alineación de columnas ('spec' = la del propio entorno)].
const TEX_ENVS={matrix:['','','center'],pmatrix:['(',')','center'],bmatrix:['[',']','center'],vmatrix:['|','|','center'],Bmatrix:['{','}','center'],cases:['{','','left'],aligned:['','','right left'],'align*':['','','right left'],array:['','','spec']};
const TEX_ESC={'|':'‖'};
const TEX_FRAC=new Set(['frac','dfrac','tfrac']);
const TEX_SPACES=new Map([[',','0.17em'],[';','0.28em'],[':','0.22em'],['!','0'],[' ','0.28em'],['quad','1em'],['qquad','2em']]);
function texTokens(s){let t=[],i=0;while(i<s.length){let c=s[i];if(c===' '||c==='\t'||c==='\n'){i++;continue}
 if(c==='\\'){let m=/^[A-Za-z]+/.exec(s.slice(i+1));if(m){let name=m[0];i+=1+name.length;
   if(TEX_ENV_CMDS.has(name)){let e=/^\{([A-Za-z]+\*?)\}/.exec(s.slice(i));if(!e||!Object.prototype.hasOwnProperty.call(TEX_ENVS,e[1]))return null;i+=e[0].length;t.push({k:name,v:e[1]})}
   else if(TEX_OPNAME.has(name)){if(s[i]==='*')i++;while(s[i]===' ')i++;if(s[i]!=='{')return null;let j=s.indexOf('}',i);if(j<0)return null;let body=s.slice(i+1,j);if(!body||/[\\{$]/.test(body))return null;t.push({k:'opname',v:body});i=j+1}
   else if(TEX_TEXTCMDS.has(name)){while(s[i]===' ')i++;let g=texGroup(s,i);if(!g||!g.body||/\$/.test(g.body)||(g.body.match(/\\[A-Za-z]+/g)||[]).some(c=>!TEX_GREEK.has(c.slice(1))&&!TEX_SYMBOLS.has(c.slice(1))))return null;i=g.end;if(!/[\\{}^_]/.test(g.body)){t.push({k:'text',v:g.body});}else{let inner=texTokens(g.body);if(!inner)return null;t.push({k:'cmd',v:name},{k:'{'},...inner,{k:'}'})}}
   else if(name==='SI'){let g1=texGroup(s,i),g2=g1&&texGroup(s,g1.end);if(!g1||!g2)return null;i=g2.end;let a=texTokens(g1.body),b=texTokens(g2.body);if(!a||!b)return null;t.push(...a,{k:'text',v:' '},...b)}
   else if(name==='ce'){let g=texGroup(s,i);if(!g)return null;i=g.end;let plain=texStrip(g.body).replace(/[{}]/g,'').trim();if(!plain)return null;t.push({k:'text',v:plain})}
   else t.push({k:'cmd',v:name})}
  else{let d=s[i+1];if(d==='\\'){t.push({k:'nl'});i+=2}else if(d!==undefined&&',;:! %{}$#&_|'.includes(d)){t.push({k:'esc',v:d});i+=2}else return null}}
 else if(c>='0'&&c<='9'){let m=/^\d+(?:[.,]\d+)?/.exec(s.slice(i));t.push({k:'num',v:m[0]});i+=m[0].length}
 else if((c>='A'&&c<='Z')||(c>='a'&&c<='z')){t.push({k:'id',v:c});i++}
 else if(c==='{'||c==='}'||c==='^'||c==='_'){t.push({k:c});i++}
 else if(c==='&'){t.push({k:'amp'});i++}
 else if("+-=<>/()[]|,;:!.*'".includes(c)){t.push({k:'op',v:c});i++}
 else if(c.charCodeAt(0)>127&&!(c>='\ud800'&&c<='\udfff')){t.push({k:'u',v:c});i++}
 else return null;if(t.length>TEX_MAX_TOKENS)return null}return t}
function texParse(tokens,display){let pos=0,count=0;const fail=()=>{throw new RangeError('tex')},peek=()=>tokens[pos],bump=()=>{if(++count>TEX_MAX_NODES)fail()};
 function seq(stop,depth){if(depth>TEX_MAX_DEPTH)fail();let c=[];for(;;){let tk=peek();if(!tk){if(stop)fail();break}if(tk.k==='}'){if(stop==='}')break;fail()}if(tk.k==='cmd'&&tk.v==='right'){if(stop==='right')break;fail()}c.push(atom(depth))}return {t:'row',c}}
 function group(depth){if(!peek()||peek().k!=='{')fail();pos++;let r=seq('}',depth+1);pos++;return r}
 function arg(depth){let tk=peek();if(!tk)fail();if(tk.k==='{')return group(depth);if(tk.k==='num'&&tk.v.length>1){let extra=texTokens(tk.v.slice(1));if(!extra)fail();tokens.splice(pos,1,{k:'num',v:tk.v[0]},...extra)}return base(depth+1)}
 function atom(depth){let b=base(depth),sub=null,sup=null;for(;;){let tk=peek();if(tk&&tk.k==='cmd'&&TEX_IGNORED.has(tk.v)){pos++;continue}if(tk&&tk.k==='^'){if(sup)fail();pos++;sup=arg(depth)}else if(tk&&tk.k==='_'){if(sub)fail();pos++;sub=arg(depth)}else break}bump();
  if(sub&&!sup&&display&&b.t==='opl')return {t:'under',b,sub};if(sub&&sup)return {t:'subsup',b,sub,sup};if(sup)return {t:'sup',b,sup};if(sub)return {t:'sub',b,sub};return b}
 function delim(){let tk=tokens[pos++];if(!tk)fail();if(tk.k==='op'&&'()[]|.'.includes(tk.v))return tk.v==='.'?'':tk.v;if(tk.k==='esc'&&'{}|'.includes(tk.v))return TEX_ESC[tk.v]||tk.v;if(tk.k==='cmd'&&TEX_DELIM_CMDS.has(tk.v))return TEX_SYMBOLS.get(tk.v);fail()}
 // Celda de una matriz o de un entorno: átomos hasta & , \\ o \end.
 function cell(depth){let c=[];for(;;){let tk=peek();if(!tk)fail();if(tk.k==='amp'||tk.k==='nl'||tk.k==='end')break;c.push(atom(depth))}return {t:'row',c}}
 function arraySpec(){if(!peek()||peek().k!=='{')fail();pos++;let a=[];for(;;){let tk=peek();if(!tk)fail();pos++;if(tk.k==='}')break;let cv=tk.v;if(tk.k==='id'&&'lcr'.includes(cv))a.push(cv==='l'?'left':cv==='r'?'right':'center');else if(tk.k==='op'&&cv==='|'){}else fail()}if(!a.length)fail();return a}
 function env(name,depth){let spec=TEX_ENVS[name],align=spec[2]==='spec'?arraySpec():spec[2].split(' '),rows=[],row=[];
  for(;;){let cl=cell(depth+1);row.push(cl);let tk=peek();if(!tk)fail();
   if(tk.k==='amp'){pos++;continue}
   if(tk.k==='nl'){pos++;rows.push(row);row=[];continue}
   if(tk.k==='end'){if(tk.v!==name)fail();pos++;if(!(rows.length&&row.length===1&&!cl.c.length))rows.push(row);break}
   fail()}
  if(rows.length>TEX_MAX_ROWS||rows.some(r=>r.length>TEX_MAX_COLS))fail();
  let tbl={t:'table',rows,align};return spec[0]||spec[1]?{t:'fenced',open:spec[0],close:spec[1],c:[tbl]}:tbl}
 function command(n,depth){
  if(TEX_FRAC.has(n)){let a=arg(depth),b=arg(depth);return {t:'frac',a,b}}
  if(n==='binom'){let a=arg(depth),b=arg(depth);return {t:'binom',a,b}}
  if(n==='sqrt'){let nx=peek();if(nx&&nx.k==='op'&&nx.v==='['){pos++;let c=[];for(;;){let t2=peek();if(!t2)fail();if(t2.k==='op'&&t2.v===']'){pos++;break}c.push(atom(depth+1))}let body=arg(depth);return {t:'root',idx:{t:'row',c},body}}return {t:'sqrt',body:arg(depth)}}
  if(TEX_ACCENTS.has(n))return {t:'acc',b:arg(depth),ch:TEX_ACCENTS.get(n)};
  if(TEX_FONTS.has(n))return {t:'font',v:TEX_FONTS.get(n),b:arg(depth)};
  if(TEX_GREEK.has(n))return {t:'mi',v:TEX_GREEK.get(n)};if(TEX_SYMBOLS.has(n))return {t:'mo',v:TEX_SYMBOLS.get(n)};if(TEX_BIGOPS.has(n))return {t:'mo',v:TEX_BIGOPS.get(n),big:true};
  if(n==='overset'||n==='stackrel'){let a=arg(depth),b=arg(depth);return {t:'over2',a,b}}
  if(n==='underset'){let a=arg(depth),b=arg(depth);return {t:'under2',a,b}}
  if(n==='xrightarrow'||n==='xleftarrow')return {t:'xarr',ch:n==='xrightarrow'?'→':'←',a:arg(depth)};
  if(TEX_OPLIM.has(n))return {t:'opl',v:n};if(TEX_FUNCS.has(n))return {t:'mi',v:n};if(TEX_SPACES.has(n))return {t:'mspace',w:TEX_SPACES.get(n)};
  if(TEX_IGNORED.has(n))return {t:'row',c:[]};
  if(n==='left'){let open=delim(),inner=seq('right',depth+1);if(!peek()||peek().k!=='cmd'||peek().v!=='right')fail();pos++;let close=delim();return {t:'fenced',open,close,c:inner.c}}
  if(n==='right')fail();
  // Degradación: un comando desconocido se dibuja como su nombre en texto recto, sin barra.
  return {t:'mtext',v:n}}
 function base(depth){if(depth>TEX_MAX_DEPTH)fail();let tk=tokens[pos++];if(!tk)fail();bump();
  switch(tk.k){case 'num':return {t:'mn',v:tk.v};case 'id':return {t:'mi',v:tk.v};case 'u':return /\p{L}/u.test(tk.v)?{t:'mi',v:tk.v}:{t:'mo',v:tk.v};
   case 'op':return {t:'mo',v:tk.v==='-'?'−':tk.v==='*'?'∗':tk.v==='\''?'′':tk.v};case 'text':return {t:'mtext',v:tk.v};case 'opname':return {t:'opl',v:tk.v};
   case 'esc':return TEX_SPACES.has(tk.v)?{t:'mspace',w:TEX_SPACES.get(tk.v)}:{t:'mo',v:TEX_ESC[tk.v]||tk.v};
   case '{':pos--;return group(depth);
   case 'begin':return env(tk.v,depth);
   // ^ o _ sin base (p. ej. `^\circ` tras un espacio): base vacía; el índice se aplica en atom().
   case '^':case '_':pos--;return {t:'row',c:[]};
   case 'cmd':return command(tk.v,depth);
   default:fail()}}
 let root=seq(null,0);return root}
// Aplica una variante (mathvariant) a las hojas de un subárbol; doble trazo usa el carácter propio para R N Z Q C P.
function texFont(n,v){if(!n||typeof n!=='object')return;if(n.t==='mi'||n.t==='mn'){if(n.t==='mi'&&v==='double-struck'&&Object.prototype.hasOwnProperty.call(TEX_DOUBLE,n.v)){n.v=TEX_DOUBLE[n.v];return}n.fv=v;return}
 if(n.t==='table'){n.rows.forEach(r=>r.forEach(c=>texFont(c,v)));return}
 for(const k of ['c','a','b','sub','sup','body','idx']){let x=n[k];if(Array.isArray(x))x.forEach(y=>texFont(y,v));else if(x&&typeof x==='object')texFont(x,v)}}
function texBuild(node,mk){let leaf=(name,text)=>{let e=mk(name);e.textContent=text;return e},wrap=(name,...kids)=>{let e=mk(name);for(let k of kids)e.append(k);return e},row=n=>{let e=mk('mrow');for(let c of n.c)e.append(texBuild(c,mk));return e},B=x=>texBuild(x,mk);
 switch(node.t){case 'row':return row(node);case 'mn':return leaf('mn',node.v);
  case 'mi':{let e=leaf('mi',node.v);if(node.fv)e.setAttribute('mathvariant',node.fv);return e}
  case 'opl':return leaf('mi',node.v);case 'under':return wrap('munder',B(node.b),B(node.sub));
  case 'mo':{let e=leaf('mo',node.v);if(node.big)e.setAttribute('largeop','true');return e}
  case 'mtext':return leaf('mtext',node.v);case 'mspace':{let e=mk('mspace');e.setAttribute('width',node.w);return e}
  case 'frac':return wrap('mfrac',B(node.a),B(node.b));case 'binom':{let f=wrap('mfrac',B(node.a),B(node.b));f.setAttribute('linethickness','0');return wrap('mrow',leaf('mo','('),f,leaf('mo',')'))}
  case 'acc':{let e=wrap('mover',B(node.b),leaf('mo',node.ch));e.setAttribute('accent','true');return e}
  case 'font':texFont(node.b,node.v);return B(node.b);
  case 'table':{let e=mk('mtable'),cols=Math.max(...node.rows.map(r=>r.length)),al=[];for(let i=0;i<cols;i++)al.push(node.align[i%node.align.length]);e.setAttribute('columnalign',al.join(' '));for(let r of node.rows){let tr=mk('mtr');for(let c of r){let td=mk('mtd');td.append(B(c));tr.append(td)}e.append(tr)}return e}
  case 'over2':return wrap('mover',B(node.b),B(node.a));case 'under2':return wrap('munder',B(node.b),B(node.a));case 'xarr':return wrap('mover',leaf('mo',node.ch),B(node.a));
  case 'sqrt':return wrap('msqrt',B(node.body));case 'root':return wrap('mroot',B(node.body),B(node.idx));
  case 'sup':return wrap('msup',B(node.b),B(node.sup));case 'sub':return wrap('msub',B(node.b),B(node.sub));case 'subsup':return wrap('msubsup',B(node.b),B(node.sub),B(node.sup));
  case 'fenced':{let e=mk('mrow');if(node.open)e.append(leaf('mo',node.open));for(let c of node.c)e.append(texBuild(c,mk));if(node.close)e.append(leaf('mo',node.close));return e}}
 throw new RangeError('tex')}
// Devuelve un elemento <math> o null (no soportado, mal balanceado, demasiado largo o sin createElementNS): quien llama muestra el texto degradado, nunca el crudo.
function texToMathML(src,display=false){if(typeof src!=='string'||!src.trim()||src.length>RICH_MAX_FORMULA||typeof document==='undefined'||typeof document.createElementNS!=='function'||/[\p{Cc}\p{Cf}]/u.test(src.replace(/[\t\n]/g,'')))return null;
 try{let tokens=texTokens(src);if(!tokens||!tokens.length)return null;let ast=texParse(tokens,display),mk=name=>document.createElementNS(MATHML_NS,name),math=mk('math'),label=texStrip(src).replace(/[{}]/g,' ').replace(/\s+/g,' ').trim();math.setAttribute('display',display?'block':'inline');math.setAttribute('alttext',label);for(let c of ast.c)math.append(texBuild(c,mk));return math}catch{return null}}
// Degradación de un tramo que no convierte: sin $ envolventes y sin barra de comando (`\frac` -> `frac`); nunca el crudo.
const texStrip=s=>s.replace(/\\\\/g,' ; ').replace(/&/g,' ').replace(/\\([A-Za-z]+)/g,'$1').replace(/\\([%#&_{}|$])/g,'$1').replace(/\\[,;:! ]/g,' ');
function richClose(text,from,display){let i=from;while(i<text.length){let c=text[i];if(c==='\\'){i+=2;continue}if(c==='$'){if(display)return text[i+1]==='$'?i:-1;if(text[i+1]==='$')return -1;return i}if(!display&&c==='\n')return -1;i++}return -1}
// Señal matemática real de una fórmula en línea (espejo de has_math_signal en explore_expr.py): un comando `\`, `^`, `_`, `=`/`<`/`>`, llaves,
// un operador entre operandos, una sola letra o una tupla numérica. `echo $HOME/$USER`, `$x=$y;` o `grep ^a$|^b$` no son fórmulas.
const RICH_SIGNAL=/\\[A-Za-z]|[\^_=<>{}'!|]|[\p{L}\p{N}_)\]}]\s*[+\-*/]\s*[\p{L}\p{N}_(\[\\{]/u,RICH_VAR=/^\s*\p{L}\s*$/u,RICH_NEAR=240;
// Tupla o intervalo numérico entre paréntesis o corchetes: `$(0,0)$`, `$[-1, 2.5]$`. Dos o más números; nada más.
const RICH_TUPLE=/^\s*[(\[]\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)+\s*[)\]]\s*$/u;
const richSignal=src=>RICH_SIGNAL.test(src)||RICH_VAR.test(src)||RICH_TUPLE.test(src),richWord=ch=>ch!==undefined&&/[\p{L}\p{N}]/u.test(ch);
// Segmenta un texto de CONTENIDO (nunca texto del aprendiz). null = no hay nada que interpretar.
// Reglas: no se interpreta entre `backticks`; una fórmula en línea no va pegada a letra/dígito antes del `$` de apertura ni a letra, dígito o `/` tras el de cierre,
// no empieza ni termina en espacio y debe tener señal matemática; `$a$$b$` pegadas se dejan literales; más de 24 fórmulas => todo literal.
// Comandos LaTeX que, sin `$`, indican matemática (misma lista que LATEX_COMMAND_NAMES en learnscience/core.py).
const LATEX_BARE_COMMANDS=new Set(['Delta','Gamma','Lambda','Omega','Phi','Pi','Psi','Sigma','Theta','Xi','Upsilon','alpha','approx','beta','binom','cdot','cdots','chi','circ','cos','delta','dfrac','dots','epsilon','eta','exp','frac','gamma','ge','geq','infty','int','iota','kappa','lambda','ldots','le','left','leq','ln','log','mathbf','mathrm','mp','mu','ne','neq','nu','omega','partial','phi','pi','pm','prod','psi','qquad','quad','rho','right','rightarrow','sigma','sin','sqrt','sum','tan','tau','text','textbf','textrm','tfrac','theta','times','to','upsilon','varepsilon','varphi','varrho','varsigma','vartheta','xi','zeta',
 'nabla','hbar','ell','oint','iint','angle','perp','parallel','mid','cap','cup','emptyset','varnothing','neg','lnot','land','lor','equiv','in','notin','subset','subseteq','supset','supseteq','forall','exists','Rightarrow','Leftarrow','Leftrightarrow','leftarrow','leftrightarrow','mapsto','implies','iff','propto','sim','simeq','cong','ll','gg','prime','degree','therefore','because','star','ast','bullet','div','backslash','langle','rangle','lfloor','rfloor','lceil','rceil','vert','Vert',
 'lim','max','min','sup','inf','det','arg','bar','overline','hat','widehat','tilde','widetilde','vec','overrightarrow','dot','ddot','operatorname','mathbb','mathcal','boldsymbol','mathit','mathsf','displaystyle','textstyle','scriptstyle','limits','nolimits','begin','end','SI','ce','overset','stackrel','underset','xrightarrow','xleftarrow','longrightarrow','longleftarrow','longleftrightarrow','rightleftharpoons']);
// Escapes de símbolo que también indican matemática sin `$` (`50\%`, `\{1,2\}`).
const LATEX_BARE_ESC=new Set(['%','#','&','_','{','}','|',',',';','!',':']);
const bareLatex=text=>{for(const m of text.matchAll(/\\([A-Za-z]+|[%#&_{}|,;!:])/g))if(LATEX_BARE_COMMANDS.has(m[1])||LATEX_BARE_ESC.has(m[1]))return true;return false};
// Tramos matemáticos sin `$` (bare_latex_spans_v1): empiezan en un comando conocido (o en operandos pegados sin espacio) y terminan antes de una palabra de 2+ letras.
const RICH_MATH_WORDS=new Set(['dx','dy','dt','dz','du','dv','dr','ds']),RICH_MATH_OPS='+-=/*()<>|',RICH_CMD_RE=/\\(?:[A-Za-z]+|[^A-Za-z])/y;
const richLetter=ch=>ch!==undefined&&/\p{L}/u.test(ch),richDigit=ch=>ch!==undefined&&/[0-9]/.test(ch),richSpace=ch=>ch!==undefined&&/\s/.test(ch);
const richWordAt=(text,j)=>{let k=j;while(k<text.length&&richLetter(text[k]))k++;return text.slice(j,k)};
// Token matemático en j (sin espacio previo): comando, dígito, operador, letra suelta o diferencial (dx).
const richMathAt=(text,j)=>{let c=text[j];if(c===undefined)return false;if(c==='\\'||richDigit(c)||RICH_MATH_OPS.includes(c))return true;if(richLetter(c)){let w=richWordAt(text,j);return w.length===1||RICH_MATH_WORDS.has(w)}return false};
// Fin exclusivo de un grupo {...} que empieza en i, o -1 si no está balanceado.
const richGroupEnd=(text,i)=>{let d=0;for(let k=i;k<text.length;k++){let c=text[k];if(c==='\\'){k++;continue}if(c==='{')d++;else if(c==='}'&&--d===0)return k+1}return -1};
// Inicio del tramo: el comando, más los operandos pegados sin espacio justo antes (`2\cdot`, `x=\frac`). `f(x) = \frac` no los arrastra.
const richSpanStart=(text,k)=>{let s=k;while(s>0){let c=text[s-1];if(richSpace(c))break;if(richDigit(c)||RICH_MATH_OPS.includes(c)||c==='^'||c==='_'){s--;continue}if(richLetter(c)&&!richLetter(text[s-2])){s--;continue}break}return s};
// Fin exclusivo del tramo que empieza en k (un comando), o -1 si está mal formado (llave sin cerrar, `^` sin argumento).
// Una letra minúscula suelta (la palabra «y», «m» de «60 \mu m y la densidad») solo sigue si después viene un operador, un dígito o el final; una mayúscula (unidad C de ^\circ C) siempre sigue.
const richLoneOk=(text,j)=>{if(!richLetter(text[j]))return true;let w=richWordAt(text,j);if(w.length!==1||/[A-Z]/.test(w))return true;let k=j+1;while(k<text.length&&richSpace(text[k]))k++;return k>=text.length||/[\^_=+\-*/(),0-9]/.test(text[k])};
const richBareSpan=(text,k)=>{let i=k;const arg=j=>{if(text[j]==='{')return richGroupEnd(text,j);if(text[j]==='\\'){RICH_CMD_RE.lastIndex=j;return RICH_CMD_RE.exec(text)?RICH_CMD_RE.lastIndex:-1}return j<text.length?j+1:-1};
 while(i<text.length){let c=text[i];
  if(c==='\\'){let be=/^\\begin\{([A-Za-z]+\*?)\}/.exec(text.slice(i));if(be){let at=text.indexOf('\\end{'+be[1]+'}',i);if(at<0)return -1;i=at+be[1].length+6;continue}
   RICH_CMD_RE.lastIndex=i;if(!RICH_CMD_RE.exec(text))return -1;i=RICH_CMD_RE.lastIndex;continue}
  if(c==='{'){let e=richGroupEnd(text,i);if(e<0)return -1;i=e;continue}
  if(c==='^'||c==='_'){let e=arg(i+1);if(e<0)return -1;i=e;continue}
  if(richDigit(c)||RICH_MATH_OPS.includes(c)){i++;continue}
  if(c===','||c==='.'){if(richMathAt(text,i+1)){i++;continue}return i}
  if(richLetter(c)){let w=richWordAt(text,i);if(w.length===1||RICH_MATH_WORDS.has(w)){i+=w.length;continue}return i}
  if(richSpace(c)){let j=i;while(j<text.length&&richSpace(text[j]))j++;if(richMathAt(text,j)&&richLoneOk(text,j)){i=j;continue}return i}
  return i}
 return i};
const GAP_STATUS_LABELS=new Map([['CONFIRMED','confirmada'],['SUSPECTED','sospechada'],['REJECTED','descartada']]);
// Estado de una laguna para la UI (solo texto visible; el dato interno no cambia).
const gapStatusLabel=status=>GAP_STATUS_LABELS.get(status)||'incierta';
function richParts(text){if(typeof text!=='string'||text.length>RICH_MAX_TEXT||typeof document==='undefined'||typeof document.createElementNS!=='function')return null;
 // \( \) y \[ \] se tratan como $ y $$ (mismas reglas de decisión).
 const delimNorm=text.replace(/\\\(([\s\S]*?)\\\)/g,(m,b)=>'$'+b+'$').replace(/\\\[([\s\S]*?)\\\]/g,(m,b)=>'$$'+b+'$$'),delimChanged=delimNorm!==text;text=delimNorm;
 // Sin `$` solo se convierten tramos que empiezan en un comando LaTeX conocido; el resto queda como texto con sus espacios. Un tramo que no convierte se degrada (sin barra ni $).
 if(text.indexOf('$')<0){if(!bareLatex(text))return null;let out=[],buf='',i=0,pos=0,formulas=0,changed=false,cmd=/\\([A-Za-z]+|[%#&_{}|,;!:])/g;const flush=()=>{if(buf){out.push(typeof document.createTextNode==='function'?document.createTextNode(buf):E('span',buf));buf=''}};
  while(pos<text.length){cmd.lastIndex=pos;let m=cmd.exec(text);if(!m)break;let name=m[1];
   if(!LATEX_BARE_COMMANDS.has(name)&&!LATEX_BARE_ESC.has(name)){buf+=text.slice(i,m.index)+texStrip(m[0]);i=m.index+m[0].length;pos=i;changed=true;continue}
   let e=richBareSpan(text,m.index);if(e<0){buf+=text.slice(i,m.index)+name;i=m.index+m[0].length;pos=i;changed=true;continue}
   let s=Math.max(richSpanStart(text,m.index),i),math=texToMathML(text.slice(s,e),false);
   if(!math){buf+=text.slice(i,s)+texStrip(text.slice(s,e));i=e;pos=e;changed=true;continue}
   if(formulas>=RICH_MAX_FORMULAS)return null;
   buf+=text.slice(i,s);flush();out.push(math);formulas++;i=e;pos=e;changed=true}
  buf+=text.slice(i);flush();return changed?out:null}
 let out=[],buf='',i=0,formulas=0,changed=delimChanged;const flush=()=>{if(buf){out.push(typeof document.createTextNode==='function'?document.createTextNode(buf):E('span',buf));buf=''}};
 while(i<text.length){let c=text[i];
  if(c==='`'){let j=text.indexOf('`',i+1);if(j>0){buf+=text.slice(i,j+1);i=j+1;continue}buf+=c;i++;continue}
  if(c==='\\'&&text[i+1]==='$'){buf+='$';i+=2;changed=true;continue}
  if(c==='\\'&&i+1<text.length){let m=/^\\([A-Za-z]+|[%#&_{}|,;!:])/.exec(text.slice(i));if(m&&(LATEX_BARE_COMMANDS.has(m[1])||LATEX_BARE_ESC.has(m[1]))){let e=richBareSpan(text,i);if(e<=i)e=i+m[0].length;buf+=texStrip(text.slice(i,e));i=e;changed=true;continue}buf+=c+text[i+1];i+=2;continue}
  if(c==='$'){let display=text[i+1]==='$',open=display?2:1,j=richClose(text,i+open,display);
   if(j>=0){let src=text.slice(i+open,j),next=text[j+open],raw=/\\/.test(src),t=src.trim(),sig=richSignal(t),ok=!!t&&!richWord(text[i-1])&&(display?(sig||/\\[%#&_{}|]/.test(src)):(!richWord(next)&&next!=='/'&&(sig||RICH_SYMBOLIC.test(t))));
    let math=ok?texToMathML(t,display):null;
    if(math){if(formulas>=RICH_MAX_FORMULAS)return null;flush();if(display){let wrap=E('span');wrap.className='math-block';wrap.append(math);out.push(wrap)}else out.push(math);formulas++;i=j+open;changed=true;continue}
    if(ok&&!raw){buf+=text.slice(i,j+open);i=j+open;continue}
    if(ok||raw){buf+=raw?texStrip(src):text.slice(i,j+open);changed=changed||raw;i=j+open;continue}}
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
