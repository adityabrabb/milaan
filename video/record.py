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
        await page.wait_for_timeout(600)
        await cap(page, 'Milaan is an AI GST firm. A business signs up with its name and <b>GSTIN</b> and gets an access code; anyone can open the demo shop.')
        await page.wait_for_timeout(4800)
        await click(page, page.get_by_role('button', name='Open the demo shop'))
        await page.wait_for_url('**/')
        await page.wait_for_load_state('networkidle')

        # 1 · the month
        await cap(page, 'The month is <b>four steps</b>. Every bill was checked against GSTR-2B, the government’s record. The red card is what to do next.')
        await page.wait_for_timeout(4800)
        await point(page, page.locator('.ringed'))
        await cap(page, '₹22.8 lakh of credit is safe to claim. <b>₹4.4 lakh is at risk</b>, mostly from suppliers who have not filed, or filed different amounts.')
        await page.wait_for_timeout(4200)
        await point(page, page.locator('.cells').nth(1))
        await cap(page, 'Every bill is one cell. Black: fix your books. Red: waiting on the supplier. Blue outline: claim next month.')
        await page.wait_for_timeout(4200)
        await point(page, page.locator('.morning'))
        await cap(page, 'Each morning the owner gets a short note in <b>English and Hindi</b>: what waits for them, what is at risk, days left.')
        await page.wait_for_timeout(4200)

        # 2 · fix the books
        await click(page, page.locator('.step.current .btn.primary'))
        await page.wait_for_load_state('networkidle')
        await cap(page, 'Fix your books: Milaan drafted the corrections. Each shows the old and new value before you say yes.')
        await page.wait_for_timeout(4200)
        await click(page, page.get_by_role('button', name='Approve and do it'))
        await page.wait_for_selector('.done-notice, .step-done')
        await page.wait_for_load_state('networkidle')
        await cap(page, 'Approved and stamped. The register is edited, the month re-runs, and the next item opens.')
        await page.wait_for_timeout(3800)

        # 3 · chase suppliers
        await go(page, '/actions?step=suppliers')
        await cap(page, 'Chase suppliers: one message each, in <b>English and Hindi</b>. Ask, remind, then hold the GST part of the payment.')
        await page.wait_for_timeout(4800)
        await click(page, page.get_by_role('button', name='Approve all'))
        await page.wait_for_url('**sent=*')
        await page.wait_for_load_state('networkidle')
        await cap(page, 'Sent (simulated). Now the firm waits for answers.')
        await page.wait_for_timeout(2600)

        # 4 · supplier replies, read by Gemini
        await go(page, '/suppliers')
        await cap(page, 'Suppliers write back, often in Hinglish. <b>Gemini reads each reply</b>; the reading is checked before anything changes.')
        await page.wait_for_timeout(3600)
        for i, kind, line in [
            (0, 'promise', 'A promise to file by a date: <b>no reminder until then</b>.'),
            (1, 'dispute', '"Not our bill": <b>reminders stop</b> and the owner decides.'),
        ]:
            await page.select_option('#replies select', index=i)
            before = page.url
            await click(page, page.locator(f'#replies button[value={kind}]'))
            await page.wait_for_function('u => location.href !== u', arg=before)
            await page.wait_for_load_state('networkidle')
            await point(page, page.locator('.reply.fresh'))
            await cap(page, line)
            await page.wait_for_timeout(4200)

        # 5 · the return
        await go(page, '/return')
        await page.wait_for_selector('#leftout-title')
        await cap(page, 'The GSTR-3B draft: credit set off in the legal order, cash to pay, and every check before filing.')
        await page.wait_for_timeout(4200)
        await point(page, page.get_by_text('Reverse charge on purchases'))
        await cap(page, 'It applies the rules small firms miss: <b>reverse charge</b>, credit reversed on bills unpaid after 180 days (rule 37), and the 30 November time limit.')
        await page.wait_for_timeout(5000)
        foot = await page.locator('#leftout-title').locator('xpath=../..').locator('.table-foot').inner_text()
        amount = foot.split('over-claim ')[1].split(' ')[0]
        await point(page, page.locator('#leftout-title'))
        await cap(page, f'Filing straight from the books would over-claim <b>{amount}</b>, the mismatch behind a DRC-01C notice.')
        await page.wait_for_timeout(4500)

        # 5b · the sales side
        await go(page, '/sales')
        await cap(page, 'Sales become <b>GSTR-1</b>, ready to upload, and the same totals fill GSTR-3B. Quarterly filers get a PMT-06 challan instead.')
        await page.wait_for_timeout(4800)

        # 6 · runs on its own
        await click(page, page.get_by_role('link', name='Run log', exact=True))
        await page.wait_for_load_state('networkidle')
        await cap(page, 'Every morning Milaan re-runs <b>every client’s month</b> on its own. Each run is logged; outside calls retry, then fall back.')
        await page.wait_for_timeout(4500)

        # 7 · evidence
        await click(page, page.get_by_role('link', name='Evidence', exact=True))
        await page.wait_for_load_state('networkidle')
        await cap(page, 'Measured on 17,120 generated bills with known answers: <b>100%</b> on clean months, <b>99.6%</b> on messy ones.')
        await page.wait_for_timeout(5000)

        # 8 · close
        await go(page, '/')
        await cap(page, 'Milaan, the AI GST firm. Sign-up, matching, chasing, replies, GSTR-1 and the return are real; sending and filing are simulated.')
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
