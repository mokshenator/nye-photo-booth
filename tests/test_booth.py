import io, re, time
import pytest
from PIL import Image
from conftest import PASSCODE, PORT, free_port

ON_PHONE, ON_DRIVE = "Saved on this phone, will upload", "Saved to Drive"

def until(fn, timeout, what):
    end = time.time() + timeout
    while time.time() < end:
        if fn(): return
        time.sleep(0.25)
    raise AssertionError("timed out waiting for: " + what)
def sides(jpeg):
    im = Image.open(io.BytesIO(jpeg)).convert("RGB"); w, h = im.size
    return im.getpixel((w // 10, h // 2)), im.getpixel((w * 9 // 10, h // 2)), im.size
red = lambda p: p[0] > 150 and p[2] < 110
blue = lambda p: p[2] > 150 and p[0] < 110


def test_full_flow(booth, google):
    booth.set_up(google.url); p = booth.page
    beeps = booth.cam("beeps"); t = time.time(); p.tap("#startBtn"); booth.on("count", 2000)
    seen = []
    while p.evaluate("document.body.dataset.screen") == "count":
        n = p.text_content("#number")
        if n and n not in seen: seen.append(n)
        time.sleep(0.05)
    took = time.time() - t; booth.on("edit")
    assert seen == ["5", "4", "3", "2", "1"] and 4.8 < took < 7
    assert booth.cam("beeps") - beeps == 7  # five beeps and the two-note shutter
    assert p.evaluate("document.querySelector('#flash').classList.contains('on')")
    p.tap("[data-bg=deco]"); p.tap("[data-filter=warm]"); p.tap("#frameBtn"); p.tap("#save")
    booth.on("saved"); until(lambda: p.text_content("#saveState") == ON_DRIVE, 15, "Saved to Drive")
    names = sorted(f["name"] for f in google.files)
    assert len(names) == 2 and names[0].endswith("-finished.jpg") and names[1].endswith("-original.jpg")
    state = google.control(); assert state["preflights"] == 0 and state["types"] == ["text/plain;charset=utf-8"] and state["forbidden"] == []
    until(lambda: booth.pending() == [], 5, "local copy deleted after the script confirmed")
    booth.on("start", 9000); assert booth.errors == []

def test_saved_photo_is_not_mirrored(booth, google):
    booth.set_up(google.url); p = booth.page
    assert "matrix(-1" in p.evaluate("getComputedStyle(document.querySelector('#video')).transform")  # preview is mirrored
    booth.shoot(); p.tap("#save"); until(lambda: len(google.files) == 2, 15, "upload")
    for f in google.files:
        left, right, size = sides(google.bytes(f["name"])); assert red(left) and blue(right) and size == (1080, 1920), f["name"]

def test_retake(booth, google):
    booth.set_up(google.url); booth.shoot(); until(lambda: len(booth.pending()) == 1, 5, "safety copy"); first = booth.pending()[0]["id"]
    booth.page.tap("#retake"); booth.on("count", 3000); booth.on("edit", 9000)
    until(lambda: [r["id"] for r in booth.pending()] not in ([], [first]), 5, "new photo replaces the old one"); second = booth.pending()[0]["id"]
    booth.page.tap("#save"); until(lambda: len(google.files) == 2, 15, "upload")
    assert all(second in f["name"] for f in google.files)

def test_idle_photo_is_saved_after_60_seconds(booth, google):
    booth.set_up(google.url); booth.shoot(); time.sleep(20); booth.page.tap("[data-filter=mono]"); touched = time.time()
    while time.time() - touched < 57: assert booth.page.evaluate("document.body.dataset.screen") == "edit"; time.sleep(1)
    booth.on("saved", 8000); assert 58 < time.time() - touched < 65
    booth.on("start", 9000); until(lambda: len(google.files) == 2, 15, "upload")

def test_offline_then_retry(booth, google):
    booth.set_up(google.url); google.mode("offline"); p = booth.page
    booth.shoot(); p.tap("#save"); booth.on("saved"); time.sleep(2)
    assert p.text_content("#saveState") == ON_PHONE and google.files == []
    rec = booth.pending()[0]; assert rec["status"] == "pending" and rec["original"] > 5000 and rec["finished"] > 5000
    booth.on("start", 9000); assert ON_PHONE in p.text_content("#lastSave")
    google.mode("ok"); t = time.time(); until(lambda: len(google.files) == 2, 34, "the automatic retry"); print("retried by itself after", round(time.time() - t), "s")
    until(lambda: ON_DRIVE in p.text_content("#lastSave") and booth.pending() == [], 5, "status and cleanup")

def test_photos_survive_a_reload_and_upload_on_load(booth, google):
    booth.set_up(google.url); google.mode("offline"); booth.shoot(); booth.page.tap("#save"); booth.on("saved")
    booth.on("start", 9000); booth.shoot(); until(lambda: len(booth.pending()) == 2, 5, "second photo's safety copy")  # left on the edit screen
    google.mode("ok"); booth.page.reload(); until(lambda: len(google.files) == 4, 15, "both photos on load"); until(lambda: booth.pending() == [], 5, "cleanup")

def test_upload_when_the_connection_returns(booth, google):
    booth.set_up(google.url); google.mode("offline"); booth.shoot(); booth.page.tap("#save"); booth.on("start", 15000)
    google.mode("ok"); booth.page.evaluate("dispatchEvent(new Event('online'))"); until(lambda: len(google.files) == 2, 5, "upload on reconnect")

def test_no_duplicates_when_the_reply_is_lost(booth, google):
    booth.set_up(google.url); google.mode("lose-reply"); p = booth.page
    booth.shoot(); p.tap("#save"); booth.on("saved"); until(lambda: len(google.files) >= 1, 8, "photo reaches Drive"); time.sleep(1)
    assert p.text_content("#saveState") == ON_PHONE and len(booth.pending()) == 1  # not confirmed, so not deleted
    for _ in range(2): p.evaluate("dispatchEvent(new Event('online'))"); time.sleep(1.5)
    assert google.control()["posts"] >= 3; google.mode("ok"); p.evaluate("dispatchEvent(new Event('online'))")
    until(lambda: booth.pending() == [], 10, "confirmation"); names = [f["name"] for f in google.files]
    assert len(names) == 2 and len(set(names)) == 2

def test_wrong_passcode(booth, google):
    p = booth.page; booth.set_up(google.url); booth.hold()  # on the phone
    booth.unlock("not-the-passcode"); assert p.text_content("#gateNote") == "Wrong passcode" and p.locator("#panel").is_hidden()
    for _ in range(4): booth.unlock("still-not-it")
    assert "Too many tries" in p.text_content("#gateNote"); booth.unlock(); assert p.locator("#panel").is_hidden(); booth.close_host()
    p.reload(); booth.ready(); booth.set_up(google.url, "wrong-on-script")  # at the script
    booth.shoot(); p.tap("#save"); booth.on("start", 15000); posts = google.control()["posts"]
    for _ in range(6): p.evaluate("dispatchEvent(new Event('online'))"); time.sleep(0.3)
    assert google.control()["posts"] == posts and google.files == [] and len(booth.pending()) == 1  # paused, kept, no hammering
    booth.hold(); booth.unlock("wrong-on-script"); p.wait_for_function("document.querySelector('#hostNote').textContent.includes('passcode is wrong')")
    p.fill("#pass", PASSCODE); p.tap("#config button.go"); until(lambda: len(google.files) == 2, 15, "upload after fixing the passcode")

def test_script_rules(google):
    ok = lambda **k: google.post({"passcode": PASSCODE, **k}); import base64
    good = base64.b64encode(b"\xff\xd8\xff" + b"0" * 200 + b"\xff\xd9").decode(); i = "20261231-235959-" + "a" * 32
    up = dict(action="upload", id=i, kind="original")
    assert ok(**up, data=good) == {"ok": True, "id": i, "kind": "original", "duplicate": False}; assert ok(**up, data=good)["duplicate"] is True; assert len(google.files) == 1
    assert ok(**up, data=base64.b64encode(b"\x89PNG" + b"0" * 200).decode())["error"] == "not_jpeg"
    assert ok(**up, data=base64.b64encode(b"\xff\xd8\xff" + b"0" * (10 * 1024 * 1024) + b"\xff\xd9").decode())["error"] == "too_large"
    assert ok(action="upload", id="../../x", kind="original", data=good)["error"] == "bad_request"
    assert ok(action="folder")["url"].startswith("https://drive.google.com/")
    replies = [google.post({"action": "folder", "passcode": f"guess-{n}"}) for n in range(5)]
    assert all("url" not in r for r in replies) and [r["error"] for r in replies] == ["wrong_passcode"] * 4 + ["locked"]
    late = ok(action="folder"); assert late["error"] == "locked" and late["retryAfter"] > 500 and "url" not in late  # even the right one waits
    assert google.control()["forbidden"] == []

def test_host_screen(booth, google):
    booth.set_up(google.url); google.mode("offline"); booth.shoot(); booth.page.tap("#save"); booth.on("start", 15000); p = booth.page
    booth.hold(); assert p.locator("#gate").is_visible(); booth.unlock(); p.wait_for_function("document.querySelector('#pending').textContent === '1'")
    p.tap("#export"); p.evaluate("navigator.canShare = () => false"); p.tap("#exportBox button"); p.wait_for_selector("#exportBox button:has-text('Download 2 pictures')")
    with p.expect_download() as d: p.tap("#exportBox button")
    import zipfile; z = zipfile.ZipFile(d.value.path()); assert z.testzip() is None and len(z.namelist()) == 2; assert len(booth.pending()) == 1
    google.mode("ok"); p.tap("#retry"); p.wait_for_function("document.querySelector('#pending').textContent === '0'"); assert len(google.files) == 2
    p.tap("#test"); p.wait_for_function("document.querySelector('#configNote').textContent.includes('Test upload worked')"); assert len(google.files) == 2
    p.tap("#showQr"); p.wait_for_selector("#qr svg"); p.evaluate("window.open = (u) => { window.__opened = u; return {}; }"); p.tap("#openFolder"); assert p.evaluate("window.__opened").startswith("https://drive.google.com/")

def test_camera_messages_and_restart(make_booth):
    b = make_booth(); b.page.add_init_script("window.__camera.mode = 'blocked'"); b.page.goto(b.app); p = b.page
    p.wait_for_selector("#problem:not([hidden])"); assert "blocked" in p.text_content("#problemTitle"); b.cam("mode = 'ok'"); p.tap("#restart"); b.ready(); assert p.locator("#problem").is_hidden()
    want = p.evaluate("window.__camera.wants.video"); assert want["facingMode"]["ideal"] == "user" and want["width"]["ideal"] >= 3840
    p.tap("#switch"); p.wait_for_function("window.__camera.wants.video.facingMode.ideal === 'environment'"); b.ready(); assert p.evaluate("getComputedStyle(document.querySelector('#video')).transform") == "none"
    p.evaluate("(() => { const t = window.__camera.track; t.stop(); t.dispatchEvent(new Event('ended')); })()"); p.wait_for_selector("#problem:not([hidden])"); assert "stopped" in p.text_content("#problemTitle"); p.tap("#restart"); b.ready(); b.shoot()

def test_wake_lock_returns_with_the_page(booth):
    n = booth.cam("locks"); assert n >= 1; booth.cam("lock.released = true"); booth.page.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); until(lambda: booth.cam("locks") == n + 1, 3, "wake lock")

def test_metrics_never_leave_the_phone(booth):
    r = booth.page.evaluate("""async () => { const u = 'https://odml.pa.googleapis.com/v1/log'; const a = (await fetch(u, { method: 'POST', body: 'x' })).status; const x = new XMLHttpRequest(); x.open('POST', u); await new Promise((ok) => { x.onloadend = ok; x.send('x'); }); return a; }""")
    assert r == 204; booth.shoot(); booth.page.tap("[data-bg=gold]"); booth.page.wait_for_function("document.querySelector('#busy').hidden"); time.sleep(65)
    assert booth.hosts <= {f"localhost:{PORT}", ""}, booth.hosts

def test_own_background(booth, tmp_path):
    f = tmp_path / "mine.png"; Image.new("RGB", (400, 300), (0, 200, 0)).save(f); booth.shoot()
    with booth.page.expect_file_chooser() as c: booth.page.tap("[data-bg=own]")
    c.value.set_files(str(f)); booth.page.wait_for_function("document.querySelector('[data-bg=own]').getAttribute('aria-pressed') === 'true' || document.querySelector('#note').textContent.includes('Nobody')")

@pytest.mark.parametrize("size,camera", [((390, 844), (1080, 1920)), ((375, 553), (1080, 1920)), ((844, 390), (1920, 1080)), ((667, 331), (1920, 1080))])
def test_buttons_are_large_and_on_screen(make_booth, size, camera):
    b = make_booth(size, camera); b.open()
    def fits(sel, tall):
        r = b.page.locator(sel).bounding_box(); assert r["height"] >= tall and r["x"] >= 0 and r["y"] >= 0 and r["x"] + r["width"] <= size[0] + 1 and r["y"] + r["height"] <= size[1] + 1, (sel, r)
    fits("#startBtn", 120); fits("#switch", 48); b.shoot(); fits("#retake", 52); fits("#save", 52); fits("[data-bg=none]", 48); fits("[data-filter=none]", 48)
    r = b.page.locator("#preview").bounding_box(); assert r["height"] > 100; b.page.tap("#save"); b.on("saved"); fits("#next", 60); fits("#savedPhoto", 80)

def test_works_offline_after_first_load(make_booth):
    """Uses its own server, which is then switched off."""
    import threading, serve
    port = free_port(); s = serve.make(port); threading.Thread(target=s.serve_forever, daemon=True).start()
    b = make_booth(workers="allow"); b.app = f"http://localhost:{port}/"; b.open(); p = b.page
    p.wait_for_function("navigator.serviceWorker.controller && navigator.serviceWorker.controller.state === 'activated'", timeout=60000)
    s.shutdown(); s.server_close(); p.reload(); b.ready(); b.shoot(); p.tap("[data-bg=disco]"); p.wait_for_function("document.querySelector('#busy').hidden", timeout=60000)
    assert "aren’t working" not in p.text_content("#note"); p.tap("#save"); b.on("saved")

STUCK = "onmessage = ({ data }) => { if (data.type === 'check') postMessage({ type: 'check', gl: true }); else if (data.type === 'load') postMessage({ type: 'done' }); else for (;;); };"

def test_a_stuck_background_changer_cannot_freeze_the_booth(make_booth, google):
    b = make_booth(); p = b.page; p.route("**/js/segment-worker.js", lambda r: r.fulfill(body=STUCK, content_type="text/javascript")); b.open(warm=False); b.set_up(google.url); b.shoot()
    p.tap("[data-bg=gold]"); assert "Cutting" in p.text_content("#busy"); p.tap("[data-filter=mono]")  # the page still answers
    p.wait_for_function("document.querySelector('#note').textContent.includes('aren’t working')", timeout=75000); p.tap("#save"); b.on("saved"); until(lambda: len(google.files) == 2, 15, "upload")

@pytest.mark.parametrize("delegate", ["gpu", "cpu"])
def test_background_worker_in_chrome(make_booth, pw, delegate):
    """This old test WebKit has no graphics in workers, as real Safari 17+ does, so Chrome checks that path."""
    try: chrome = pw.chromium.launch(channel="chrome")
    except Exception: pytest.skip("Chrome is not installed")
    b = make_booth(browser=chrome); b.app += "?delegate=" + delegate; b.open(); p = b.page
    b.hold(); p.wait_for_function(f"document.querySelector('#engine').textContent === 'Ready ({delegate.upper()})'", timeout=60000); b.close_host()
    b.shoot(); p.tap("[data-bg=deco]"); p.wait_for_function("document.querySelector('#busy').hidden", timeout=40000); assert "working" not in p.text_content("#note"); p.tap("#save"); b.on("saved"); assert b.errors == []; assert b.hosts <= {f"localhost:{PORT}", ""}; chrome.close()

def test_finger_on_the_screen_while_loading(booth):
    """A held touch during the first run once froze the page when the GPU was used there."""
    p = booth.page
    for _ in range(4):
        p.reload(); booth.ready(warm=False); booth.hold(); p.wait_for_function("document.querySelector('#engine').textContent === 'Ready (CPU, on page)'", timeout=30000); booth.close_host()

def test_start_tapped_while_loading(booth):
    for delay in (0, 0.9, 1.5):
        booth.page.reload(); booth.ready(warm=False); time.sleep(delay); booth.page.tap("#startBtn"); booth.on("edit", 20000); assert booth.page.locator("#problem").is_hidden(); booth.page.tap("#save"); booth.on("saved")
