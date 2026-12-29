import json, os, pathlib, secrets, socket, subprocess, threading, time, urllib.request
import playwright, pytest
from playwright.sync_api import sync_playwright
import serve

HERE = pathlib.Path(__file__).parent
PASSCODE = secrets.token_urlsafe(12)  # new for every run, never written down


def free_port():
    with socket.socket() as s: s.bind(("127.0.0.1", 0)); return s.getsockname()[1]

PORT = free_port()  # so that several test runs can go side by side
APP = f"http://localhost:{PORT}/"


@pytest.fixture(scope="session")
def app():
    s = serve.make(PORT); threading.Thread(target=s.serve_forever, daemon=True).start(); yield APP; s.shutdown()


class Google:
    """The real Code.gs, running against a pretend Drive."""
    def __init__(self):
        self.port = free_port(); node = pathlib.Path(playwright.__file__).parent / "driver" / "node"
        self.p = subprocess.Popen([str(node), str(HERE / "fake_google.mjs"), str(self.port)], env={**os.environ, "BOOTH_TEST_PASSCODE": PASSCODE}, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        assert b"ready" in self.p.stdout.readline(); self.url = f"http://localhost:{self.port}/exec"
    def control(self, q=""): return json.load(urllib.request.urlopen(f"http://localhost:{self.port}/control?{q}"))
    def mode(self, m): self.control("mode=" + m)
    @property
    def files(self): return [f for f in self.control()["files"] if not f["trashed"]]
    def bytes(self, name): return urllib.request.urlopen(f"http://localhost:{self.port}/file?name={name}").read()
    def post(self, body): return json.load(urllib.request.urlopen(urllib.request.Request(self.url, json.dumps(body).encode(), {"Content-Type": "text/plain;charset=utf-8"})))


@pytest.fixture(scope="session")
def google_server(): g = Google(); yield g; g.p.kill()

@pytest.fixture
def google(google_server): google_server.control("reset=1"); return google_server

@pytest.fixture(scope="session")
def pw():
    with sync_playwright() as p: yield p

@pytest.fixture(scope="session")
def webkit(pw): b = pw.webkit.launch(); yield b; b.close()


class Booth:
    def __init__(self, page, app): self.page, self.app, self.errors, self.hosts = page, app, [], set()
    def on(self, name, timeout=20000): self.page.wait_for_selector(f"body[data-screen={name}]", timeout=timeout)
    def cam(self, code): return self.page.evaluate("() => window.__camera." + code)
    def open(self, warm=True): self.page.goto(self.app); self.ready(warm)
    def ready(self, warm=True):
        self.page.wait_for_function("document.querySelector('#video').videoWidth > 0")
        if warm:  # one-time library load. A promise counts as true in wait_for_function, so watch a plain value.
            self.page.evaluate("import('./js/segment.js').then((m) => { setInterval(() => { window.__engine = m.status; }, 100); })"); self.page.wait_for_function("(window.__engine || '').startsWith('Ready')", timeout=60000)
    def shoot(self): self.on("start"); self.page.tap("#startBtn"); self.on("count", 3000); self.on("edit", 9000)
    def pending(self):
        return self.page.evaluate("""() => new Promise((ok) => { const r = indexedDB.open('nye-booth'); r.onsuccess = () => { const q = r.result.transaction('photos').objectStore('photos').getAll();
          q.onsuccess = () => { r.result.close(); ok(q.result.map((x) => ({ id: x.id, status: x.status, original: x.original?.byteLength, finished: x.finished?.byteLength, uploaded: x.uploaded }))); }; }; })""")
    def hold(self):
        b = self.page.locator("#badge").bounding_box(); self.page.mouse.move(b["x"] + 30, b["y"] + 30); self.page.mouse.down(); self.page.wait_for_selector("#host:not([hidden])", timeout=15000); self.page.mouse.up()
    def unlock(self, code=PASSCODE): self.page.fill("#gatePass", code); self.page.tap("#gate button.go")
    def close_host(self): self.page.locator("[data-close]:visible").tap()
    def set_up(self, url, code=PASSCODE):
        self.hold()
        if self.page.locator("#gate").is_visible(): self.unlock()
        self.page.fill("#url", url); self.page.fill("#pass", code); self.page.tap("#config button.go"); self.page.wait_for_function("document.querySelector('#configNote').textContent.includes('saved')"); self.close_host()


@pytest.fixture
def make_booth(webkit, app):
    made = []
    def make(size=(390, 844), camera=(1080, 1920), workers="block", init="", browser=None):
        c = (browser or webkit).new_context(viewport={"width": size[0], "height": size[1]}, has_touch=True, is_mobile=True, service_workers=workers)
        page = c.new_page(); b = Booth(page, app); made.append(c)
        page.on("pageerror", lambda e: b.errors.append(str(e))); page.on("request", lambda r: b.hosts.add(r.url.split("/")[2] if "//" in r.url else ""))
        page.on("console", lambda m: b.errors.append(m.text) if m.type == "error" else None)
        page.add_init_script(f"window.__camW={camera[0]};window.__camH={camera[1]};{init}"); page.add_init_script(path=str(HERE / "fake_camera.js"))
        return b
    yield make
    for c in made: c.close()

@pytest.fixture
def booth(make_booth): b = make_booth(); b.open(); return b
