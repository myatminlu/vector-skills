"""Google's Gemini, for the voice of the film. One of these, given by the user:

GEMINI_API_KEY                   a key of AI Studio (aistudio.google.com, "Get API key"): the quickest
VERTEX_API_KEY                   a key of Google Cloud's Agent Platform (Vertex AI)
GOOGLE_APPLICATION_CREDENTIALS   the path of the JSON file of a service account that may use Vertex AI; GOOGLE_LOCATION when it is not "global"
VERTEX_ENV_FILE                  the path of an .env file that has GOOGLE_SERVICE_ACCOUNT_JSON (the JSON itself, the same as base64, or the path of the file), and maybe GOOGLE_PROJECT_ID and GOOGLE_LOCATION
VIDEO_ACCOUNT                    which of the names above counts, when a computer has more than one set for other work: VIDEO_ACCOUNT=GEMINI_API_KEY. VERTEX_ENV_FILE is a name of this program alone, so it counts before the others

Whose account it is and that it may be used for this film is the user's decision: ask, never look for keys on the computer. The account is read in this process only: never printed, copied or kept in this folder.
"""
import base64, json, os, pathlib, sys

WAYS = ("GEMINI_API_KEY", "VERTEX_API_KEY", "GOOGLE_APPLICATION_CREDENTIALS", "VERTEX_ENV_FILE")
ASK = """no Google account for the voice yet. Ask the user for ONE of these, and let them put it into the environment or a file, not into the chat:
  a key of AI Studio (aistudio.google.com, "Get API key")            GEMINI_API_KEY=...
  a key of Google Cloud's Agent Platform (Vertex AI)                 VERTEX_API_KEY=...
  the JSON file of a service account that may use Vertex AI          GOOGLE_APPLICATION_CREDENTIALS=/path/account.json
A minute of film costs about ten cents (three takes and the listening). Until it is there: "engine": "edge" in script/script.json gives a flat voice to build with, not to publish."""


def way():
    """The way to Google that is set here, or None. Names that other programs use too may lie in the shell for other work: with two of them nobody guesses, for one pays and gets the text."""
    there = [w for w in WAYS if os.environ.get(w)]; said = os.environ.get("VIDEO_ACCOUNT")
    if said: return said if said in there else sys.exit(f"VIDEO_ACCOUNT={said}: " + ("this is not set here" if said in WAYS else "one of " + ", ".join(WAYS)))
    if "VERTEX_ENV_FILE" in there: return "VERTEX_ENV_FILE"
    if len(there) > 1: sys.exit(f"more than one Google account is set here: {', '.join(there)}. Which one is for this film? Ask the user, then VIDEO_ACCOUNT=<that name>")
    return there[0] if there else None


def _settings(env):
    out = {}
    for line in env.read_text("utf-8").splitlines():
        k, sep, v = line.partition("=")
        if sep and k.strip() in ("GOOGLE_SERVICE_ACCOUNT_JSON", "GOOGLE_PROJECT_ID", "GOOGLE_LOCATION"):
            v = v.strip()
            if len(v) > 1 and v[0] == v[-1] and v[0] in "'\"":
                v = v[1:-1]
            out[k.strip()] = v
    return out


def _account(path):
    """The service account behind VERTEX_ENV_FILE, and the settings beside it."""
    env = pathlib.Path(path).expanduser(); s = _settings(env); raw = s.get("GOOGLE_SERVICE_ACCOUNT_JSON") or sys.exit("VERTEX_ENV_FILE has no GOOGLE_SERVICE_ACCOUNT_JSON")
    if raw.lstrip().startswith("{"):
        try: return json.loads(raw), s
        except json.JSONDecodeError: return json.loads(raw.replace('\\"', '"'), strict=False), s
    if raw.endswith(".json"): p = pathlib.Path(raw).expanduser(); return json.loads((p if p.is_absolute() else env.parent / p).read_text("utf-8")), s
    return json.loads(base64.b64decode(raw)), s


class Google:
    def __init__(self):
        self.way = way() or sys.exit(ASK); self.key = self.project = None; at = os.environ[self.way].strip(); print(f"account: {self.way}", flush=True)
        if self.way.endswith("_KEY"): self.key = at; return
        if self.way == "VERTEX_ENV_FILE": info, s = _account(at)
        else: info, s = json.loads(pathlib.Path(at).expanduser().read_text("utf-8")), os.environ
        if info.get("type") != "service_account": sys.exit(f"{self.way}: this is not the JSON file of a service account")
        import google.auth.transport.requests
        from google.oauth2 import service_account
        self._creds = service_account.Credentials.from_service_account_info(info, scopes=["https://www.googleapis.com/auth/cloud-platform"]); self._ask = google.auth.transport.requests.Request
        self.project = s.get("GOOGLE_PROJECT_ID") or info["project_id"]; self.location = s.get("GOOGLE_LOCATION") or "global"

    def clean(self, text):
        """An error message without the name of the project or the key."""
        for x in (self.project, self.key):
            if x: text = text.replace(x, "<hidden>")
        return text

    def address(self, model, location=None, version="v1beta1"):
        if self.way == "GEMINI_API_KEY": return f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
        if self.way == "VERTEX_API_KEY": return f"https://aiplatform.googleapis.com/{version}/publishers/google/models/{model}:generateContent"
        loc = location or self.location; host = "https://aiplatform.googleapis.com" if loc == "global" else f"https://{loc}-aiplatform.googleapis.com"
        return f"{host}/{version}/projects/{self.project}/locations/{loc}/publishers/google/models/{model}:generateContent"

    def who(self):
        if self.key: return {"x-goog-api-key": self.key, "Content-Type": "application/json"}
        if not self._creds.valid: self._creds.refresh(self._ask())
        return {"Authorization": "Bearer " + self._creds.token, "x-goog-user-project": self.project, "Content-Type": "application/json"}

    def generate(self, model, body, location=None, version="v1beta1", limit=90):
        import requests
        return requests.post(self.address(model, location, version), headers=self.who(), data=json.dumps(body), timeout=limit)

    def interact(self, model, text, limit=300):
        """The other door of Vertex, where its music models stand (only with a service account)."""
        import requests
        return requests.post(f"https://aiplatform.googleapis.com/v1/projects/{self.project}/locations/global/interactions", headers=self.who(), data=json.dumps({"model": model, "input": [{"type": "user_input", "content": [{"type": "text", "text": text}]}]}), timeout=limit)
