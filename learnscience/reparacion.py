"""Reparación y microtutoría: repaso, contexto micro y enseñanza de reparación."""
from learnscience import core


MICRO_SCHEMA=core.obj_schema({'focus':core.T,'explanation':core.T,'representation':core.T,
 'steps':{'type':'ARRAY','items':core.Q},'transfer':core.Q})
REPAIR_SCHEMA=core.obj_schema({'explanation':core.T,'step':core.Q})

MICRO_SCHEMA=core.obj_schema({'focus':core.T,'explanation':core.T,'representation':core.T,
 'steps':{'type':'ARRAY','items':core.Q},'transfer':core.Q})
REPAIR_SCHEMA=core.obj_schema({'explanation':core.T,'step':core.Q})


GAP_SCHEMA=core.obj_schema({'gap_id':core.T,'node_id':core.T,'concept':core.T,'reason':core.T,'motivating_evidence':core.T,'confidence':{'type':'NUMBER'},'status':core.T})
DIAGNOSTIC_CHECK_SCHEMA=core.obj_schema({'gap_id':core.T,'question':core.REPAIR_DIAGNOSTIC_Q})
REPAIR_ACTIVITIES_SCHEMA=core.obj_schema({'CHECK':core.REPAIR_CHECK_Q,'GUIDED':core.REPAIR_APPLICATION_Q,'INDEPENDENT':core.REPAIR_APPLICATION_Q})
REPAIR_EPISODE_SCHEMA=core.obj_schema({'suspected_gaps':{'type':'ARRAY','items':GAP_SCHEMA},'diagnostic_checks':{'type':'ARRAY','items':DIAGNOSTIC_CHECK_SCHEMA},'repair_activities':REPAIR_ACTIVITIES_SCHEMA,'parent_retest':core.REPAIR_DIAGNOSTIC_Q,'transfer_check':core.REPAIR_TRANSFER_Q,'transfer_novelty_status':core.T,'transfer_novelty_basis':core.T})
REPAIR_DIAGNOSIS_SCHEMA=core.obj_schema({'plan_version':core.T,'suspected_gaps':{'type':'ARRAY','items':GAP_SCHEMA},'diagnostic_checks':{'type':'ARRAY','items':DIAGNOSTIC_CHECK_SCHEMA}})
WORKED_EXAMPLE_SCHEMA=core.obj_schema({'prompt':core.T,'steps':{'type':'ARRAY','items':core.T},'conclusion':core.T})
REPAIR_TEACHING_SCHEMA=core.obj_schema({'plan_version':core.T,'gap_id':core.T,'explanation':core.T,'worked_example':WORKED_EXAMPLE_SCHEMA,'expansion':core.T,'guided_hints':{'type':'ARRAY','items':core.T},'repair_activities':REPAIR_ACTIVITIES_SCHEMA,'independent_retries':{'type':'ARRAY','items':core.REPAIR_APPLICATION_Q},'parent_retest':core.REPAIR_DIAGNOSTIC_Q,'transfer_check':core.REPAIR_TRANSFER_Q,'transfer_novelty_status':core.T,'transfer_novelty_basis':core.T})
REPAIR_TEACHING_VERSION='repair_teaching_v2'
REPAIR_DIMENSION_INSTRUCTION=(' En TODAS las preguntas de reparación incluye obligatoriamente el campo '
    'observable_dimensions como una lista no vacía de nombres exactos de esta lista: '
    'conceptual, recognition, variables, units, equation_manipulation, method_selection, '
    'direct_application, procedure, contextual_application, interpretation o transfer. '
    'Ejemplo de forma válida: {"kind":"explanation","observable_dimensions":["conceptual"]}. '
    'No uses nombres traducidos, no omitas el campo y no añadas dimensiones que la pregunta no observe.')
REPAIR_DIAGNOSTIC_PAIR_INSTRUCTION=(' Para el rol DIAGNOSTIC usa únicamente estas parejas kind → observable_dimensions: '
    'explanation → ["conceptual"], recognition → ["recognition"], '
    'variable_identification → ["variables"], units → ["units"], '
    'equation_manipulation → ["equation_manipulation"], method_selection → ["method_selection"], '
    'application/calculation/problem → ["direct_application"], procedure → ["procedure"]. '
    'No combines una dimensión con un kind que no la observe.')
REPAIR_TEACHING_PAIR_INSTRUCTION=(' Respeta además estas parejas por etapa: '
    'CHECK: explanation → ["conceptual"] o recognition → ["recognition"]; '
    'GUIDED, INDEPENDENT e independent_retries: application/calculation/problem → ["direct_application"] '
    'o procedure → ["procedure"] o ["direct_application"]; '
    'parent_retest: las mismas parejas permitidas para DIAGNOSTIC; '
    'transfer_check: kind "transfer" con observable_dimensions limitada a '
    '["transfer"], ["contextual_application"] o ["interpretation"]. '
    'No uses context_case ni interpretation como kind de transfer_check.')
CONTEXT_SCHEMA=core.obj_schema({'context_id':core.T,'parent_context_id':core.T,'objective':core.T,'concept':core.T,'question':core.Q,'expected_answer':core.T,'mastery_criteria':core.T,'difficulty':{'type':'INTEGER'},'explanation':core.T,'example':core.T})

def repair_kind_dimensions(kind):
    value=core.compact(kind,40).casefold()
    if value in core.TARGETED_ACTIVITY_FAMILIES.values():return {key for key,item in core.TARGETED_ACTIVITY_FAMILIES.items() if item==value}
    if 'transfer' in value:return {'transfer','contextual_application','interpretation'}
    if any(token in value for token in ('recognition','choice','matching','mcq')):return {'recognition'}
    if 'procedure' in value:return {'procedure','direct_application'}
    if any(token in value for token in ('calculation','problem','application','exercise')):return {'direct_application'}
    if any(token in value for token in ('explanation','concept')):return {'conceptual'}
    return set()

def validate_repair_question(question, role):
    dimensions=repair_kind_dimensions(question.get('kind'))
    allowed={'DIAGNOSTIC':{'conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','procedure'},'CHECK':{'conceptual','recognition'},'GUIDED':{'direct_application','procedure'},'INDEPENDENT':{'direct_application','procedure'},'PARENT_RETEST':{'conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','procedure'},'TRANSFER_CHECK':{'contextual_application','interpretation','transfer'}}[role]
    declared=question.get('observable_dimensions')
    if question.get('_invalid_observable_dimensions') or not isinstance(declared,list) or not declared:
        raise ValueError('La actividad de reparación debe declarar observable_dimensions válidas.')
    if not set(declared).issubset(dimensions & allowed):
        raise ValueError('La actividad de reparación declara dimensiones incompatibles con su familia o rol.')
    return question

BETO_VERSION='teach_beto_v1'
BETO_MAX_TURNS=4
BETO_AUDIT_NOTE=('Contexto: la «creencia de Beto» es una idea equivocada PUESTA A PROPÓSITO para que la persona la corrija; NO la señales por ser falsa. '
  'Señala un problema solo si esa creencia en realidad es verdadera, si la «idea correcta» es falsa o imprecisa, o si la apertura revela la idea correcta.')
BETO_MIN_CORRECTED_CHARS=40
BETO_START_SCHEMA=core.obj_schema({'belief':core.T,'correct_idea':core.T,'opening':core.T})
BETO_TURN_SCHEMA=core.obj_schema({'beto_reply':core.T,'status':core.T,'learner_issues':{'type':'ARRAY','items':core.T},'debrief':core.T})
