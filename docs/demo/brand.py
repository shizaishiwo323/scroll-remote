"""Export docs/logo.png and docs/social-preview.png (1280x640) from docs/logo.svg."""
import pathlib

from playwright.sync_api import sync_playwright

D = pathlib.Path(__file__).resolve().parents[1]
svg = (D / "logo.svg").read_text()

page = f"""<meta charset=utf-8><style>
html,body{{margin:0;width:1280px;height:640px;background:#070a10;font-family:"PingFang SC","Helvetica Neue",Arial,sans-serif;color:#e6ecf7;overflow:hidden}}
body{{background:radial-gradient(900px 500px at 25% 20%,rgba(242,184,75,.12),transparent 60%),radial-gradient(800px 500px at 90% 90%,rgba(124,196,255,.12),transparent 60%),#070a10;display:flex;align-items:center;padding:0 110px;box-sizing:border-box;gap:70px}}
svg{{width:300px;height:300px;flex:none;filter:drop-shadow(0 20px 50px rgba(124,196,255,.25))}}
h1{{font-size:84px;margin:0 0 18px;letter-spacing:-1px}} h1 b{{color:#f2b84b}}
p{{font-size:34px;margin:0;color:#aab6d3;line-height:1.45}} small{{display:block;margin-top:34px;font:600 22px Menlo,monospace;color:#6b7794}}
</style>{svg}<div><h1>Scroll <b>Remote</b></h1><p>手机遥控的滚动式网页演示<br>Present from your phone. Spin the 3D. Share a link that expires.</p><small>github.com/shizaishiwo323/scroll-remote</small></div>"""

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    pg = b.new_page(viewport={"width": 1280, "height": 640})
    pg.set_content(page)
    pg.screenshot(path=str(D / "social-preview.png"))
    pg2 = b.new_page(viewport={"width": 512, "height": 512})
    pg2.set_content(f"<style>html,body{{margin:0;background:transparent}}svg{{width:512px;height:512px;display:block}}</style>{svg}")
    pg2.screenshot(path=str(D / "logo.png"), omit_background=True)
    b.close()
