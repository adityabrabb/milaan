"""Record the demo: the real app, driven step by step, with a voiceover.

Run with the dev server on :3210 and a fresh demo (.data removed), after
voice.py has written video/vo/*.mp3. Each scene lasts as long as its
spoken line (lines.py); the same line is the caption. Frames come from
the DevTools screencast with their timestamps; ffmpeg joins them, lays
each line at the moment its scene began, and writes video/milaan-demo.mp4.
"""
import asyncio, base64, pathlib, shutil, subprocess, time
from playwright.async_api import async_playwright
from lines import LINES

BASE = 'http://localhost:3210'
HERE = pathlib.Path(__file__).parent
W, H = 1440, 900

INIT = r"""
window.addEventListener('DOMContentLoaded', () => {
  const s = document.createElement('style');
  s.textContent = `
   nextjs-portal{display:none!important}
   #cap{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);
     max-width:1100px;background:#141414;color:#fff;padding:14px 22px;
     border-radius:10px;font:500 22px/1.35 system-ui,sans-serif;z-index:99999;
     box-shadow:0 10px 30px rgba(0,0,0,.25)}
   #cap b{color:#ff8a8a;font-weight:600}
   #cur{position:fixed;width:22px;height:22px;border-radius:50%;
     background:rgba(196,36,42,.85);border:3px solid #fff;z-index:99998;
     pointer-events:none;transform:translate(-50%,-50%);left:-50px;top:-50px;
     box-shadow:0 2px 8px rgba(0,0,0,.3);transition:left .45s ease, top .45s ease}`;
  document.head.appendChild(s);
  const c = document.createElement('div'); c.id = 'cap'; c.style.opacity = 0;
  document.body.appendChild(c);
  const k = document.createElement('div'); k.id = 'cur'; document.body.appendChild(k);
  const last = sessionStorage.getItem('cur');
  if (last) { const [x, y] = JSON.parse(last); k.style.left = x + 'px'; k.style.top = y + 'px'; }
});
window.__cap = (html) => { const c = document.getElementById('cap');
  if (!html) { c.style.opacity = 0; return; } c.innerHTML = html; c.style.opacity = 1;
  // The screencast can drop a page's last paint: paint twice more.
  for (const ms of [150, 400]) setTimeout(() => { c.style.opacity = ms < 200 ? 0.995 : 1; }, ms); };
window.__cur = (x, y) => { const k = document.getElementById('cur');
  k.style.left = x + 'px'; k.style.top = y + 'px'; sessionStorage.setItem('cur', JSON.stringify([x, y])); };
"""


SAID = []      # (key, wall-clock second the line started)
PAD_MS = 250   # breath after each line
GAP_MAX = 0.8  # longest pause between lines, in seconds


def seconds(path):
    out = subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries',
                                   'format=duration', '-of', 'csv=p=0', str(path)])
    return float(out)


async def cap(page, html):
    await page.evaluate('(h) => window.__cap(h)', html)


async def say(page, key, **fmt):
    """Caption a line, mark when it starts, and hold for as long as it is spoken."""
    await cap(page, LINES[key][1].format(**fmt))
    SAID.append((key, time.time()))
    await page.wait_for_timeout(seconds(HERE / 'vo' / f'{key}.mp3') * 1000 + PAD_MS)


async def point(page, locator):
    """Move the drawn cursor to an element, then wait for it to arrive."""
    await locator.scroll_into_view_if_needed()
    box = await locator.bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    await page.evaluate('([x, y]) => window.__cur(x, y)', [x, y])
    await page.wait_for_timeout(700)


async def click(page, locator):
    await point(page, locator)
    await locator.click()


async def go(page, path):
    await page.goto(BASE + path, wait_until='networkidle')
    await page.wait_for_timeout(300)


async def scroll(page, dy, steps=30):
    for _ in range(steps):
        await page.mouse.wheel(0, dy / steps)
        await page.wait_for_timeout(33)


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='msedge')
        ctx = await b.new_context(viewport={'width': W, 'height': H})
        await ctx.add_init_script(INIT)
        page = await ctx.new_page()
        frames_dir = HERE / 'frames'
        shutil.rmtree(frames_dir, ignore_errors=True)
        frames_dir.mkdir()
        frames = []
        cdp = await ctx.new_cdp_session(page)

        def on_frame(ev):
            n = len(frames)
            path = frames_dir / f'f{n:05d}.jpg'
            path.write_bytes(base64.b64decode(ev['data']))
            frames.append((path, ev['metadata']['timestamp']))
            asyncio.ensure_future(cdp.send('Page.screencastFrameAck', {'sessionId': ev['sessionId']}))

        cdp.on('Page.screencastFrame', on_frame)
        await cdp.send('Page.startScreencast', {'format': 'jpeg', 'quality': 90,
                                                'maxWidth': W, 'maxHeight': H})

        # 0 · the front door
        await go(page, '/start')
        await page.wait_for_timeout(400)
        await say(page, 'start')
        await click(page, page.get_by_role('button', name='Open the demo shop'))
        await page.wait_for_url('**/')
        await page.wait_for_load_state('networkidle')

        # 1 · the month
        await point(page, page.locator('.ringed'))
        await say(page, 'month')
        await point(page, page.locator('.morning'))
        await say(page, 'note')

        # 2 · fix the books
        await page.evaluate('window.scrollTo(0, 0)')
        await click(page, page.locator('.step.current .btn.primary'))
        await page.get_by_role('button', name='Approve and do it').wait_for()
        await page.wait_for_timeout(300)
        await say(page, 'fix')
        await click(page, page.get_by_role('button', name='Approve and do it'))
        await page.wait_for_selector('.done-notice, .step-done')
        await page.wait_for_load_state('networkidle')
        await page.wait_for_timeout(1200)

        # 3 · chase suppliers
        await go(page, '/actions?step=suppliers')
        await say(page, 'chase')
        await click(page, page.get_by_role('button', name='Approve all'))
        await page.wait_for_url('**sent=*')
        await page.wait_for_load_state('networkidle')

        # 4 · a supplier reply, read by Gemini
        await go(page, '/suppliers')
        await page.select_option('#replies select', index=0)
        before = page.url
        await click(page, page.locator('#replies button[value=promise]'))
        await page.wait_for_function('u => location.href !== u', arg=before)
        await page.wait_for_load_state('networkidle')
        await point(page, page.locator('.reply.fresh'))
        await say(page, 'reply')

        # 5 · the return
        await go(page, '/return')
        await page.wait_for_selector('#leftout-title')
        await point(page, page.get_by_text('Reverse charge on purchases'))
        await say(page, 'return')
        foot = await page.locator('#leftout-title').locator('xpath=../..').locator('.table-foot').inner_text()
        amount = foot.split('over-claimed ')[1].split(' ')[0]
        await point(page, page.locator('#leftout-title'))
        await say(page, 'overclaim', amount=amount)

        # 6 · the sales side
        await go(page, '/sales')
        await say(page, 'sales')

        # 7 · evidence
        await click(page, page.get_by_role('link', name='Evidence', exact=True))
        await page.wait_for_load_state('networkidle')
        await say(page, 'evidence')

        # 8 · close
        await go(page, '/')
        await say(page, 'close')
        await page.wait_for_timeout(600)

        await cdp.send('Page.stopScreencast')
        await ctx.close()
        await b.close()
        # ----- Spoken lines play at 1x; the clicks and page loads between
        # them are fast-forwarded to at most GAP_MAX seconds each.
        t0 = frames[0][1]
        spans = [(at - t0, at - t0 + seconds(HERE / 'vo' / f'{k}.mp3') + PAD_MS / 1000)
                 for k, at in SAID]
        cuts, last = [], 0.0
        for a, b in spans:
            cuts.append((last, a, min(a - last, GAP_MAX) / max(a - last, 1e-6)))
            cuts.append((a, b, 1.0))
            last = b
        cuts.append((last, float('inf'), 1.0))

        def warp(t):
            """Purpose: map a recorded second to its second in the cut video."""
            out = 0.0
            for a, b, k in cuts:
                if t <= a:
                    break
                out += (min(t, b) - a) * k
            return out

        # ----- Hold the last frame until the last line has been spoken.
        end = t0 + spans[-1][1] + 0.6
        frames = [f for f in frames if f[1] < end]
        lines = []
        for (path, t), (_, t2) in zip(frames, frames[1:] + [(None, end)]):
            lines.append(f"file '{path.name}'")
            lines.append(f"duration {max(warp(t2 - t0) - warp(t - t0), 0.001):.4f}")
        lines.append(f"file '{frames[-1][0].name}'")
        (frames_dir / 'list.txt').write_text(chr(10).join(lines))
        out = HERE / 'milaan-demo.mp4'
        inputs, chains = [], []
        for n, (key, at) in enumerate(SAID):
            inputs += ['-i', str(HERE / 'vo' / f'{key}.mp3')]
            ms = max(int(warp(at - t0) * 1000), 0)
            chains.append(f'[{n + 1}:a]adelay={ms}|{ms}[a{n}]')
        mix = ''.join(f'[a{n}]' for n in range(len(SAID)))
        graph = ';'.join(chains) + f';{mix}amix=inputs={len(SAID)}:normalize=0[aout]'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0',
                        '-i', str(frames_dir / 'list.txt'), *inputs,
                        '-filter_complex', graph, '-map', '0:v', '-map', '[aout]',
                        '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '20',
                        '-c:a', 'aac', '-b:a', '160k',
                        # ----- concat holds the last frame twice: cut there.
                        '-t', f'{warp(end - t0):.3f}',
                        '-movflags', '+faststart', str(out)],
                       check=True)
        print(len(frames), 'frames ->', out)

asyncio.run(main())
