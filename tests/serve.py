"""Serves the app folder for the tests, with the same file types GitHub Pages uses."""
import functools, http.server, pathlib, sys
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json", ".tflite": "application/octet-stream"}
    protocol_version = "HTTP/1.1"
    def log_message(self, *a): pass
def make(port):
    root = str(pathlib.Path(__file__).resolve().parent.parent)
    return http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(H, directory=root))
if __name__ == "__main__": make(int(sys.argv[1])).serve_forever()
