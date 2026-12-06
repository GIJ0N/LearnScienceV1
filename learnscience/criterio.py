"""Actividades por criterio (criterion_*): contrato, huella y evaluación."""
import hashlib
import json

_CRITERION_PRIVATE = {}

def _criterion_fingerprint(profile_id, goal_id, activity_id, attempt_id, selected, explanation, help_used, rubric_version, contract_digest, hint_level_max=None):
    payload={'profile_id':profile_id,'goal_id':goal_id,'activity_id':activity_id,'attempt_id':attempt_id,'selected_option_id':selected,'explanation':explanation,'help_used':help_used,'rubric_version':rubric_version,'contract_digest':contract_digest}
    if hint_level_max is not None: payload['hint_level_max']=hint_level_max  # absent key keeps legacy fingerprints stable
    return hashlib.sha256(json.dumps(payload,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
