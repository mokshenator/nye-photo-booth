"""Countdown and camera arrow, the host's own backgrounds, GIFs and moving backgrounds."""
import base64, io, random, time
import pytest
from PIL import Image, ImageChops, ImageDraw, ImageSequence, ImageStat
from test_booth import until

# Stands in for the people finder, because the pretend camera shows only stripes. "Everyone" is the middle third.
FOUND = """export let status = 'Ready (test)'; export async function warmUp() {}
export async function cutOut(p) { const c = document.createElement('canvas'); c.width = 90; c.height = 160; c.getContext('2d').fillRect(30, 0, 30, 160); return { alpha: c, found: true }; }"""

def with_people(make_booth, **k):
    b = make_booth(**k); b.page.route("**/js/segment.js", lambda r: r.fulfill(body=FOUND, content_type="text/javascript")); b.open(warm=False); return b
def gif(path, frames, **k): frames[0].save(path, save_all=True, append_images=frames[1:], **k); return str(path)
def flat(color, size=(120, 90)): return Image.new("RGB", size, color)
def canvas(page, sel): return Image.open(io.BytesIO(base64.b64decode(page.evaluate("(s) => document.querySelector(s).toDataURL().split(',')[1]", sel)))).convert("RGB")
def differ(a, b): return max(ImageStat.Stat(ImageChops.difference(a, b.resize(a.size))).mean)
def add(b, *files):
    b.hold(); p = b.page
    p.set_input_files("#bgFiles", list(files)); p.wait_for_function("document.querySelector('#bgNote').textContent.startsWith('Added')"); note = p.text_content("#bgNote"); b.close_host(); return note


TALL, WIDE = (1080, 1440), (1440, 1080)
@pytest.mark.parametrize("size,camera,turn,edge", [((440, 956), TALL, 0, "top"), ((440, 754), TALL, 0, "top"), ((375, 553), (1080, 1920), 0, "top"),
    ((956, 440), WIDE, 90, "left"), ((956, 440), WIDE, -90, "right"), ((844, 340), WIDE, 90, "left"), ((667, 331), (1920, 1080), -90, "right")])
def test_arrow_and_countdown_sit_by_the_front_camera(make_booth, size, camera, turn, edge):
    b = make_booth(size, camera, init=f"Object.defineProperty(window, 'orientation', {{ get: () => {turn} }});"); b.open(warm=False); b.page.tap("#startBtn"); b.on("count", 3000); time.sleep(0.7)
    # Measured in one go, because the number is replaced every second.
    m = b.page.evaluate("""() => { const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
      const t = new DOMMatrix(getComputedStyle(document.querySelector('.look svg')).transform);
      return { screen: document.body.dataset.screen, arrow: box('.look svg'), number: box('#number b'), turned: Math.round(Math.atan2(t.b, t.a) * 180 / Math.PI), px: parseFloat(getComputedStyle(document.querySelector('#number')).fontSize) }; }""")
    arrow, number, turned, px = m["arrow"], m["number"], m["turned"], m["px"]; w, h = size; print(size, edge, px)
    assert m["screen"] == "count" and arrow["width"] > 30 and number["width"] > 30
    assert min(size) * 0.25 <= px <= min(size) * 0.44
    for r in (arrow, number): assert r["x"] >= 0 and r["y"] >= 0 and r["x"] + r["width"] <= w and r["y"] + r["height"] <= h
    middle = lambda r: (r["x"] + r["width"] / 2, r["y"] + r["height"] / 2); (ax, ay), (nx, ny) = middle(arrow), middle(number)
    if edge == "top": assert turned == 0 and abs(ax - w / 2) < 3 and abs(nx - w / 2) < 3 and ay < 60 and ay < ny < h * 0.35
    else: assert abs(ay - h / 2) < 12 and abs(ny - h / 2) < 12 and (turned == -90 and ax < 70 and ax < nx < w * 0.3 if edge == "left" else turned == 90 and ax > w - 70 and ax > nx > w * 0.7)

def test_no_arrow_with_the_back_camera(make_booth):
    b = make_booth(); b.open(warm=False); p = b.page; p.tap("#switch"); p.wait_for_function("document.querySelector('#switch').textContent === 'Use front camera'"); b.ready(warm=False)
    p.tap("#startBtn"); b.on("count", 3000); time.sleep(0.5); assert not p.locator(".look").is_visible() and p.locator("#number").is_visible()

def gifs(tmp):
    """GIFs with the awkward features: see-through dots, partial frames, every clean-up mode, many colours, line skipping."""
    random.seed(4); out = []
    for dispose in (0, 1, 2, 3):
        frames = []
        for i in range(6):
            im = Image.new("RGBA", (97, 61), (0, 0, 0, 0)); ImageDraw.Draw(im).ellipse((i * 9, i * 4, i * 9 + 40, i * 4 + 30), fill=(40 * i, 255 - 40 * i, 120, 255)); frames.append(im)
        out.append(gif(tmp / f"d{dispose}.gif", frames, duration=70, loop=0, disposal=dispose))
    noisy = [Image.effect_noise((201, 133), 90 + i).convert("RGB") for i in range(3)]; out.append(gif(tmp / "noisy.gif", noisy, duration=50, loop=0))
    out.append(gif(tmp / "lines.gif", [Image.effect_noise((64, 45), 80 + i * 9).convert("P") for i in range(3)], duration=50, loop=0, interlace=1))
    out.append(gif(tmp / "two.gif", [flat((255, 0, 0)), flat((0, 0, 255))], duration=100, loop=0)); return out

def test_gif_reader_matches_pillow(make_booth, tmp_path):
    b = make_booth(); b.open(warm=False)
    for path in gifs(tmp_path):
        want = [f.convert("RGBA") for f in ImageSequence.Iterator(Image.open(path))]; data = base64.b64encode(open(path, "rb").read()).decode()
        got = b.page.evaluate("""async (d) => { const { openGif } = await import('./js/gif.js'); const g = openGif(Uint8Array.from(atob(d), (c) => c.charCodeAt(0))), out = []; let t = 1; g.step(t);
          for (let i = 0; i < g.frames * 2; i++) { out.push(g.image.toDataURL().split(',')[1]); t += 10000; g.step(t); } return out; }""", data)
        assert len(got) == len(want) * 2, path
        for i, f in enumerate(got):  # twice round, so going back to the start is checked too
            a, w = Image.open(io.BytesIO(base64.b64decode(f))).convert("RGBA"), want[i % len(want)]
            black = Image.new("RGBA", w.size, (0, 0, 0, 255)); d = ImageChops.difference(Image.alpha_composite(black, a).convert("RGB"), Image.alpha_composite(black, w).convert("RGB"))
            assert max(hi for _, hi in d.getextrema()) <= 1, (path, i)

def test_damaged_gifs_cannot_hang_the_booth(make_booth, tmp_path):
    b = make_booth(); b.open(warm=False); random.seed(8); good = open(gifs(tmp_path)[4], "rb").read(); bad = [good[:n] for n in (6, 14, 200, 5000)]
    for _ in range(40): x = bytearray(good); [x.__setitem__(random.randrange(6, len(x)), random.randrange(256)) for _ in range(20)]; bad.append(bytes(x))
    t = time.time(); done = b.page.evaluate("""async (all) => { const { openGif } = await import('./js/gif.js'); let n = 0; for (const d of all) { try { const g = openGif(Uint8Array.from(atob(d), (c) => c.charCodeAt(0))); for (let i = 1; i < 6; i++) g.step(i * 1e5); g.close(); } catch {} n++; } return n; }""", [base64.b64encode(x).decode() for x in bad])
    assert done == len(bad) and time.time() - t < 20

def test_host_adds_backgrounds_for_everyone(make_booth, google, tmp_path):
    b = with_people(make_booth); p = b.page; b.set_up(google.url); b.hold(); b.unlock(); b.close_host() if p.locator("#panel").is_visible() else None
    green = tmp_path / "green.png"; flat((0, 200, 0), (400, 300)).save(green); moving = gif(tmp_path / "party.gif", [flat((255, 0, 255)), flat((255, 255, 0))], duration=200, loop=0); (tmp_path / "bad.jpg").write_bytes(b"not a picture")
    b.hold(); b.unlock(); p.set_input_files("#bgFiles", [str(green), moving, str(tmp_path / "bad.jpg")]); p.wait_for_function("document.querySelector('#bgNote').textContent.startsWith('Added')")
    assert p.text_content("#bgNote") == "Added 2, 1 moving. 1 couldn’t be opened." and p.locator("#bgList > div").count() == 2; b.close_host()
    p.reload(); b.ready(warm=False); tiles = p.locator("[data-bg^=lib-]"); until(lambda: tiles.count() == 2, 5, "tiles after a reload")
    b.shoot(); tiles.nth(0).tap(); until(lambda: canvas(p, "#preview").getpixel((40, 600))[1] > 150, 8, "the green picture"); assert canvas(p, "#preview").getpixel((40, 600))[0] < 60
    tiles.nth(1).tap(); seen = set(); end = time.time() + 6
    while time.time() < end and len(seen) < 2: c = canvas(p, "#preview").getpixel((40, 600)); seen |= {"pink"} if c[2] > 150 and c[1] < 90 else {"yellow"} if c[1] > 150 and c[2] < 90 else set()
    assert seen == {"pink", "yellow"}; p.tap("#save"); until(lambda: len(google.files) == 2, 15, "upload")
    done = Image.open(io.BytesIO(google.bytes([f["name"] for f in google.files if "finished" in f["name"]][0]))); assert done.format == "JPEG" and done.size == (1080, 1920); r, g, bl = done.convert("RGB").getpixel((60, 900)); assert r > 200 and (g > 200) != (bl > 200)
    b.on("start", 9000); b.hold(); b.unlock(); p.locator("#bgList button").first.tap(); until(lambda: p.locator("#bgList > div").count() == 1, 5, "removal"); b.close_host(); until(lambda: tiles.count() == 1, 5, "tile gone"); assert b.errors == []

def test_guest_can_use_a_gif(make_booth, tmp_path):
    b = with_people(make_booth); p = b.page; f = gif(tmp_path / "g.gif", [flat((255, 0, 255)), flat((255, 255, 0))], duration=150, loop=0); b.shoot(); p.set_input_files("#ownFile", f)
    p.wait_for_function("document.querySelector('[data-bg=own]').getAttribute('aria-pressed') === 'true'"); time.sleep(0.5); a = canvas(p, "#preview"); until(lambda: differ(a, canvas(p, "#preview")) > 20, 5, "movement"); p.tap("#save"); b.on("saved"); assert b.errors == []

@pytest.mark.parametrize("name", ["m-fireworks", "m-confetti", "m-lights", "m-snow"])
def test_moving_backgrounds(make_booth, name):
    b = with_people(make_booth); p = b.page; b.shoot(); p.tap(f"[data-bg={name}]"); time.sleep(1); a = canvas(p, "#preview"); time.sleep(0.8); c = canvas(p, "#preview")
    assert differ(a, c) > 0.15; w, h = a.size; middle = (w * 5 // 12, 0, w * 7 // 12, h); assert differ(a.crop(middle), c.crop(middle)) < 1  # the people stay still
    # The saved photo is the moment that was on the screen, at full size.
    p.evaluate("""(() => { const v = document.querySelector('#save'); v.addEventListener('click', () => { const c = document.querySelector('#preview'), k = window.__last = document.createElement('canvas'); k.id = 'last'; k.width = c.width; k.height = c.height; k.getContext('2d').drawImage(c, 0, 0); k.hidden = true; document.body.append(k); }, true); })()""")
    p.tap("#save"); b.on("saved"); still, saved = canvas(p, "#last"), canvas(p, "#savedPhoto"); near, far = differ(still, saved), differ(a, saved); print(name, round(near, 2), round(far, 2)); assert near < 1.5
    first = canvas(p, "#savedPhoto"); time.sleep(0.5); assert differ(first, canvas(p, "#savedPhoto")) == 0 and b.errors == []

def test_filters_frame_and_retake_while_moving(make_booth):
    b = with_people(make_booth); p = b.page; b.shoot(); p.tap("[data-bg=m-confetti]")
    for f in ("mono", "glam", "warm"): p.tap(f"[data-filter={f}]"); time.sleep(0.6)
    p.tap("#frameBtn"); p.tap("[data-filter=mono]"); time.sleep(1); r, g, bl = canvas(p, "#preview").getpixel((40, 500)); assert abs(r - g) < 4 and abs(g - bl) < 4
    p.tap("[data-bg=gold]"); time.sleep(1); x = canvas(p, "#preview"); time.sleep(0.5); assert differ(x, canvas(p, "#preview")) == 0  # still ones do not move
    p.tap("[data-bg=m-lights]"); time.sleep(0.5); p.tap("#retake"); b.on("count", 3000); b.on("edit", 9000); time.sleep(1); assert b.errors == []
