"""Record the demo: the real app, driven step by step, with captions.

Run with the dev server on :3210 and a fresh demo (.data removed).
Frames come from the DevTools screencast (video/frames, with their
timestamps); ffmpeg joins them into video/milaan-demo.mp4.
"""
import asyncio, base64, pathlib, shutil, subprocess
from playwright.async_api import async_playwright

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
     box-shadow:0 10px 30px rgba(0,0,0,.25);transition:opacity .25s}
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
  if (!html) { c.style.opacity = 0; return; } c.innerHTML = html; c.style.opacity = 1; };
window.__cur = (x, y) => { const k = document.getElementById('cur');
  k.style.left = x + 'px'; k.style.top = y + 'px'; sessionStorage.setItem('cur', JSON.stringify([x, y])); };
"""


async def cap(page, html):
    await page.evaluate('(h) => window.__cap(h)', html)


async def point(page, locator):
    """Move the drawn cursor to an element, then wait for it to arrive."""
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

        # 1 · the month
        await go(page, '/')
        await page.wait_for_timeout(600)
        await cap(page, 'Milaan is an AI GST firm. This month it matched <b>259 purchase bills</b> against GSTR-2B, the government\'s record.')
        await page.wait_for_timeout(4200)
        await point(page, page.locator('.kpi').nth(0))
        await cap(page, '₹22.7 lakh of credit is safe to claim. <b>₹4.3 lakh is at risk</b>: suppliers who have not filed, or filed different amounts.')
        await page.wait_for_timeout(4200)
        await point(page, page.locator('.cells').nth(1))
        await cap(page, 'Every bill is one cell. Black: fix your books. Red: waiting on the supplier. Blue outline: claim next month.')
        await page.wait_for_timeout(4500)

        # 2 · bills
        await click(page, page.get_by_role('link', name='Fix in your books'))
        await page.wait_for_load_state('networkidle')
        await cap(page, 'Each bill gets a status and the reason: typed GSTINs, tax under the wrong head, bills booked twice.')
        await page.wait_for_timeout(1500)
        await scroll(page, 360)
        await page.wait_for_timeout(2800)

        # 3 · approve book fixes
        await click(page, page.locator('nav a', has_text='Actions'))
        await page.wait_for_load_state('networkidle')
        await cap(page, 'The firm proposes; the owner decides. <b>18 actions</b> wait. Nothing is changed or sent without a yes.')
        await page.wait_for_timeout(3500)
        await click(page, page.locator('.pick-list a').first)
        await page.wait_for_load_state('networkidle')
        await cap(page, 'Here: 28 register fixes, each shown with the old and new value before approval.')
        await page.wait_for_timeout(3800)
        await click(page, page.get_by_role('button', name='Approve and do it'))
        await page.wait_for_load_state('networkidle')
        await page.wait_for_selector('text=Done by owner')
        await page.wait_for_timeout(600)
        await cap(page, 'Approved. The register is edited, the month re-runs, and new work appears.')
        await page.wait_for_timeout(3800)

        # 4 · a supplier follow-up
        await click(page, page.locator('.tabs a').first)
        await page.wait_for_load_state('networkidle')
        follow = page.locator('.pick-list a', has_text='Ask').first
        await click(page, follow)
        await page.wait_for_selector('.messages')
        await page.wait_for_load_state('networkidle')
        await cap(page, 'One follow-up per supplier, in <b>English and Hindi</b>: ask, remind, then hold the GST part of the payment.')
        await page.wait_for_timeout(5500)

        # 5 · the return
        await click(page, page.get_by_role('link', name='GSTR-3B', exact=True))
        await page.wait_for_load_state('networkidle')
        await page.wait_for_selector('#leftout-title')
        await cap(page, 'The GSTR-3B draft: credit set off in the legal order, cash to pay, and every check before filing.')
        await page.wait_for_timeout(4200)
        foot = await page.locator('#leftout-title').locator('xpath=../..').locator('.table-foot').inner_text()
        amount = foot.split('over-claim ')[1].split(' ')[0]
        await point(page, page.locator('#leftout-title'))
        await cap(page, f'Filing straight from the books would over-claim <b>{amount}</b>, the mismatch behind a DRC-01C notice.')
        await page.wait_for_timeout(4500)

        # 6 · reliability
        await click(page, page.get_by_role('link', name='Run log', exact=True))
        await page.wait_for_load_state('networkidle')
        await cap(page, 'Every run is logged step by step. Same inputs give the same run; outside calls retry, then fall back.')
        await page.wait_for_timeout(4500)

        # 7 · evidence
        await click(page, page.get_by_role('link', name='Evidence', exact=True))
        await page.wait_for_load_state('networkidle')
        await cap(page, 'Measured on 17,120 generated bills with known answers: <b>100%</b> on clean months, <b>99.6%</b> on messy ones.')
        await page.wait_for_timeout(5000)

        # 8 · close
        await go(page, '/')
        await cap(page, 'Milaan, the AI GST firm. Matching, chasing and the return are real; sending and filing are simulated.')
        await page.wait_for_timeout(4500)

        await cdp.send('Page.stopScreencast')
        await ctx.close()
        await b.close()
        # concat list with each frame's real duration
        lines = []
        for (path, t), (_, t2) in zip(frames, frames[1:] + [(None, frames[-1][1] + 0.5)]):
            lines.append(f"file '{path.name}'")
            lines.append(f"duration {max(t2 - t, 0.001):.4f}")
        lines.append(f"file '{frames[-1][0].name}'")
        (frames_dir / 'list.txt').write_text(chr(10).join(lines))
        out = HERE / 'milaan-demo.mp4'
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0',
                        '-i', str(frames_dir / 'list.txt'), '-vf', 'fps=30,format=yuv420p',
                        '-c:v', 'libx264', '-crf', '20', '-movflags', '+faststart', str(out)],
                       check=True)
        print(len(frames), 'frames ->', out)

asyncio.run(main())
