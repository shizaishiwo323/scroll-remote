"""Record the README demo GIFs from docs/demo/demo.html (needs playwright + Chrome + ffmpeg).

    python docs/demo/render.py            # all four GIFs into docs/
    python docs/demo/render.py frame sync zh 7.5   # one PNG for a quick look
"""
import functools, http.server, pathlib, shutil, subprocess, sys, tempfile, threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
FPS = 10


def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    h.log_message = lambda *a, **k: None
    s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), h)
    threading.Thread(target=s.serve_forever, daemon=True).start()
    return s


def open_page(p, port, scene, lang):
    b = p.chromium.launch(channel="chrome", args=["--use-angle=metal", "--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width": 960, "height": 540})
    pg.goto(f"http://127.0.0.1:{port}/docs/demo/demo.html?scene={scene}&lang={lang}")
    pg.wait_for_function("window.ready === true")
    return b, pg


def gif(p, port, scene, lang):
    b, pg = open_page(p, port, scene, lang)
    dur = pg.evaluate("window.DUR")
    tmp = pathlib.Path(tempfile.mkdtemp())
    n = int(dur * FPS)
    for i in range(n):
        pg.evaluate(f"render({i / FPS})")
        pg.screenshot(path=str(tmp / f"{i:04d}.png"))
    b.close()
    out = ROOT / "docs" / f"demo-{scene}.{lang}.gif"
    vf = "scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(tmp / "%04d.png"), "-vf", vf, "-loop", "0", str(out)], check=True)
    shutil.rmtree(tmp)
    print(out, round(out.stat().st_size / 1e6, 2), "MB")


if __name__ == "__main__":
    srv = serve(); port = srv.server_address[1]
    with sync_playwright() as p:
        if sys.argv[1:2] == ["frame"]:
            _, scene, lang, t = sys.argv[1:5]
            b, pg = open_page(p, port, scene, lang)
            pg.evaluate(f"render({t})"); pg.screenshot(path=f"/tmp/frame_{scene}_{lang}_{t}.png"); b.close()
        else:
            for scene in ("sync", "share"):
                for lang in ("zh", "en"):
                    gif(p, port, scene, lang)
