import json
import subprocess
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent
REPO_ROOT = ROOT.parent / "tnoodle-lib"


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path in ["/", "/index.html"]:
            self.serve_file("index.html", "text/html; charset=utf-8")
            return
        if parsed.path == "/styles.css":
            self.serve_file("styles.css", "text/css; charset=utf-8")
            return
        if parsed.path == "/app.js":
            self.serve_file("app.js", "application/javascript; charset=utf-8")
            return
        if parsed.path == "/api/health":
            self.send_json({"status": "ok"})
            return
        self.send_error(HTTPStatus.NOT_FOUND)

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path != "/api/solve":
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8")
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            self.send_json({"error": "Invalid JSON"}, status=400)
            return

        facelets = (payload.get("facelets") or "").strip()
        if not facelets:
            self.send_json({"error": "A facelet string is required"}, status=400)
            return

        solution = solve_with_backend(facelets)
        self.send_json({"solution": solution})

    def serve_file(self, relative_path: str, content_type: str):
        path = ROOT / relative_path
        if not path.exists():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        data = path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, payload, status=200):
        data = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def solve_with_backend(facelets: str) -> str:
    if not REPO_ROOT.exists():
        return "Solver repo not found. Add the tnoodle-lib repository next to this project."

    script = REPO_ROOT / "scripts" / "solve_4x4.py"
    if script.exists():
        try:
            result = subprocess.run(
                [sys.executable, str(script), facelets],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                timeout=60,
            )
            if result.returncode == 0:
                return result.stdout.strip() or "Solver returned no output."
            return result.stderr.strip() or f"Solver failed with code {result.returncode}."
        except subprocess.TimeoutExpired:
            return "Solver timed out."

    return "Solver wrapper not found."


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 8000), Handler)
    print("Serving Cube Solver Webapp at http://127.0.0.1:8000")
    server.serve_forever()


if __name__ == "__main__":
    main()
