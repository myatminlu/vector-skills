"""Google's Gemini, for the voice of the film: with a service account of Vertex, or with a key of AI Studio.

VERTEX_ENV_FILE   path of an .env file that has GOOGLE_SERVICE_ACCOUNT_JSON (the JSON itself, the same as base64, or the path of the file), and maybe GOOGLE_PROJECT_ID and GOOGLE_LOCATION
GEMINI_API_KEY    a key of AI Studio, used when there is no VERTEX_ENV_FILE

Whose account it is and that it may be used for this film is the user's decision: ask, never look for keys on the computer. The account is read in this process only: never printed, copied or kept in this folder.
"""
import base64, json, os, pathlib, sys
import requests


def _settings(env):
    out = {}
    for line in env.read_text().splitlines():
        k, sep, v = line.partition("=")
        if sep and k.strip() in ("GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_PROJECT_ID", "GOOGLE_LOCATION"):
            v = v.strip()
            if len(v) > 1 and v[0] == v[-1] and v[0] in "'\"":
                v = v[1:-1]
            out[k.strip()] = v
    return out


class Google:
    def __init__(self):
        self.key = self.project = None; f = os.environ.get("VERTEX_ENV_FILE")
        if not f:
            self.key = os.environ.get("GEMINI_API_KEY") or sys.exit('no account for the voice: ask the user for one and set VERTEX_ENV_FILE (an .env with GOOGLE_SERVICE_ACCOUNT_JSON) or GEMINI_API_KEY, or take "engine": "edge" in script/script.json for now')
            return
        import google.auth.transport.requests
        from google.oauth2 import service_account
        env = pathlib.Path(f).expanduser(); s = _settings(env); raw = s.get("GOOGLE_SERVICE_ACCOUNT_JSON") or sys.exit("VERTEX_ENV_FILE has no GOOGLE_SERVICE_ACCOUNT_JSON")
        if raw.lstrip().startswith("{"):
            try:
                info = json.loads(raw)
            except json.JSONDecodeError:
                info = json.loads(raw.replace('\\"', '"'), strict=False)
        elif raw.endswith(".json"):
            p = pathlib.Path(raw).expanduser()
            info = json.loads((p if p.is_absolute() else env.parent / p).read_text())
        else:
            info = json.loads(base64.b64decode(raw))
        self._creds = service_account.Credentials.from_service_account_info(info, scopes=["https://www.googleapis.com/auth/cloud-platform"]); self._ask = google.auth.transport.requests.Request
        self.project = s.get("GOOGLE_PROJECT_ID") or info["project_id"]
        self.location = s.get("GOOGLE_LOCATION") or "global"

    def clean(self, text):
        """An error message without the name of the project or the key."""
        for x in (self.project, self.key):
            if x: text = text.replace(x, "<hidden>")
        return text

    def generate(self, model, body, location=None, version="v1beta1"):
        if self.key:
            return requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", headers={"x-goog-api-key": self.key, "Content-Type": "application/json"}, data=json.dumps(body), timeout=90)
        if not self._creds.valid:
            self._creds.refresh(self._ask())
        loc = location or self.location; host = "https://aiplatform.googleapis.com" if loc == "global" else f"https://{loc}-aiplatform.googleapis.com"
        return requests.post(f"{host}/{version}/projects/{self.project}/locations/{loc}/publishers/google/models/{model}:generateContent",
                             headers={"Authorization": "Bearer " + self._creds.token, "Content-Type": "application/json", "x-goog-user-project": self.project}, data=json.dumps(body), timeout=90)
