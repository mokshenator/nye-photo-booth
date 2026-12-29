"""Draws the home screen icons (needs Playwright)."""
import pathlib
from playwright.sync_api import sync_playwright
out = pathlib.Path(__file__).resolve().parent.parent / "icons"
ticks = "".join(f'<line x1="100" y1="{22 if i else 20}" x2="100" y2="{31 if i else 42}" stroke-width="{4 if i else 9}" transform="rotate({i*30} 100 100)"/>' for i in range(12))
svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" style="display:block"><rect width="200" height="200" fill="#11122b"/><circle cx="100" cy="100" r="88" fill="#f5d58f"/><circle cx="100" cy="100" r="83" fill="#11122b"/><circle cx="100" cy="100" r="77" fill="#ff6152"/><g stroke="#2a0703" stroke-linecap="round" fill="none">{ticks}</g><rect x="58" y="80" width="84" height="56" rx="10" fill="#2a0703"/><path d="M82 82l7-13h22l7 13z" fill="#2a0703"/><circle cx="100" cy="108" r="18" fill="#f5d58f"/><circle cx="100" cy="108" r="10" fill="#2a0703"/></svg>'
with sync_playwright() as p:
    b = p.webkit.launch()
    for n in (180, 192, 512):
        pg = b.new_page(viewport={"width": n, "height": n}); pg.set_content(f"<style>body{{margin:0}}</style>{svg}"); pg.screenshot(path=str(out / f"icon-{n}.png"))
    b.close()
