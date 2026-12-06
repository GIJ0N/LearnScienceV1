"""Fuentes de estudio (grounded sources): fragmentos y citas validadas."""
from learnscience import comun, core


SOURCE_VERSION='grounded_sources_v1'
SOURCE_MIN_CHARS=200
SOURCE_MAX_CHARS=200000
SOURCE_MAX_PER_GOAL=20
SOURCE_CHUNK_MAX=1200
SOURCE_MIN_SCORE=2
SOURCE_STOPWORDS=frozenset('para como pero porque cuando donde entre sobre desde hasta este esta estos estas esto esos esas ese esa aquel aquella cual cuales todo toda todos todas otro otra otros otras mismo misma tambien entonces ademas segun cada tiene tienen puede pueden hacer sido siendo muy mas menos with that this from have into'.split())

def _split_sentences(text):
    import re as _re
    return [x.strip() for x in _re.split(r'(?<=[.!?])\s+',text) if x.strip()]

def _chunk_text(text):
    """Deterministic chunking: paragraphs merged up to SOURCE_CHUNK_MAX; a longer paragraph is cut by sentences."""
    import re as _re
    paragraphs=[p.strip() for p in _re.split(r'\n\s*\n',str(text or '')) if p.strip()]
    pieces=[]
    for p in paragraphs:
        if len(p)<=SOURCE_CHUNK_MAX:pieces.append(p);continue
        current=''
        for sentence in _split_sentences(p):
            while len(sentence)>SOURCE_CHUNK_MAX:
                if current:pieces.append(current);current=''
                pieces.append(sentence[:SOURCE_CHUNK_MAX]);sentence=sentence[SOURCE_CHUNK_MAX:]
            if current and len(current)+1+len(sentence)>SOURCE_CHUNK_MAX:pieces.append(current);current=sentence
            else:current=(current+' '+sentence).strip()
        if current:pieces.append(current)
    chunks=[];buffer=''
    for piece in pieces:
        if buffer and len(buffer)+2+len(piece)>SOURCE_CHUNK_MAX:chunks.append(buffer);buffer=piece
        else:buffer=(buffer+'\n\n'+piece) if buffer else piece
    if buffer:chunks.append(buffer)
    return chunks

def add_source(data):
    import hashlib as _hl
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100)
    title=str(data.get('title') or '').strip();source_date=core.compact(data.get('source_date'),20)
    text=data.get('text') if isinstance(data.get('text'),str) else ''
    text=text.replace('\r\n','\n').strip()
    if not profile_id or not goal_id:raise ValueError('Falta perfil o meta para la fuente.')
    if not 3<=len(title)<=120:raise ValueError('El título de la fuente debe tener de 3 a 120 caracteres.')
    if len(text)<SOURCE_MIN_CHARS:raise ValueError('El texto de la fuente es demasiado corto (mínimo %d caracteres).'%SOURCE_MIN_CHARS)
    if len(text)>SOURCE_MAX_CHARS:raise ValueError('El texto de la fuente es demasiado largo (máximo %d caracteres).'%SOURCE_MAX_CHARS)
    digest=_hl.sha256(text.encode('utf-8')).hexdigest()
    chunks=[(c,comun._norm_statement(c)) for c in _chunk_text(text)]
    source,created=core.memory().add_source(profile_id,goal_id,title,source_date,digest,len(text),chunks,SOURCE_MAX_PER_GOAL)
    return {'schema_version':SOURCE_VERSION,'source':source,'duplicate':not created}

def list_sources(data):
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100)
    if not profile_id or not goal_id:raise ValueError('Falta perfil o meta.')
    return {'schema_version':SOURCE_VERSION,'sources':core.memory().list_sources(profile_id,goal_id)}

def delete_source(data):
    profile_id=core.compact(data.get('profile_id'),80);goal_id=core.compact(data.get('goal_id'),100);source_id=core.compact(data.get('source_id'),100)
    if not profile_id or not goal_id or not source_id:raise ValueError('Falta perfil, meta o fuente.')
    return core.memory().delete_source(profile_id,goal_id,source_id)

def find_source_chunks(profile_id,goal_id,query,k=4):
    """Deterministic retrieval, no model: distinct query words (4+ letters, no stopwords) present in the fragment; score >= 2."""
    if not profile_id or not goal_id or not hasattr(core.memory(),'source_chunks_for_goal'):return []
    words={w for w in comun._norm_statement(query).split() if len(w)>=4 and w not in SOURCE_STOPWORDS}
    if not words:return []
    scored=[]
    for c in core.memory().source_chunks_for_goal(profile_id,goal_id):
        score=len(words & set(c['norm'].split()))
        if score>=SOURCE_MIN_SCORE:scored.append((-score,c['source_id'],c['chunk_index'],c))
    scored.sort(key=lambda x:(x[0],x[1],x[2]))
    return [dict(x[3],score=-x[0]) for x in scored[:k]]

def _validated_citations(raw_citations,chunks):
    """Keep only citations whose quote (20-160 chars normalized) is a substring of the cited fragment."""
    by_ref={'F%d'%i:c for i,c in enumerate(chunks,1)};out=[];seen=set()
    for item in (raw_citations if isinstance(raw_citations,list) else []):
        if not isinstance(item,dict):continue
        chunk=by_ref.get(str(item.get('source') or '').strip().upper())
        quote=core.compact(item.get('quote'),160);norm=comun._norm_statement(quote)
        if not chunk or len(norm)<20 or norm not in chunk['norm']:continue
        key=(chunk['source_id'],norm)
        if key in seen:continue
        seen.add(key);out.append({'source_id':chunk['source_id'],'title':chunk['title'],'source_date':chunk['source_date'],'quote':quote})
    return out[:6]
