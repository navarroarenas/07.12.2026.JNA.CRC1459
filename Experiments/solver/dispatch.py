"""Browser entry point. Identical routing to V16 server.py /api/v2/solve."""
import json
from transport_v2 import solve as transport
from soi_tm import solve as tm
from quantum_v2 import solve as quantum

def solve_json(payload):
    s=json.loads(payload)
    fn=quantum if s.get('experiment')=='superradiance' else tm if s.get('geometry')=='soi' else transport
    return json.dumps(fn(s), allow_nan=False, separators=(',',':'))
