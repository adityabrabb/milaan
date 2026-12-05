"""Screens for the deck: the app at 1440x900, 2x scale.

Starts signed out (the welcome page), opens the demo shop, then sends
the supplier messages and feeds in three sample replies for the replies
screen. Reset the demo afterwards.
"""
import asyncio
from playwright.async_api import async_playwright

BASE = 'http://localhost:3210'
HIDE = 'nextjs-portal{display:none!important}'


async def shot(page, path, name):
    await page.goto(BASE + path, wait_until='networkidle')
    await page.add_style_tag(content=HIDE)
    await page.wait_for_timeout(400)
    await page.screenshot(path=f'deck/shots/{name}.png')
    print('shot', name)


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='msedge')
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
        page = await ctx.new_page()
        await shot(page, '/start', 'start')
        await page.get_by_role('button', name='Open the demo shop').click()
        await page.wait_for_url(BASE + '/')
        await shot(page, '/', 'overview')
        await shot(page, '/actions?step=books', 'actions')
        await page.goto(BASE + '/actions?step=suppliers')
        await page.get_by_role('button', name='Approve all').click()
        await page.wait_for_url('**sent=*')
        await page.goto(BASE + '/suppliers')
        for i, kind in enumerate(['promise', 'filed', 'dispute']):
            await page.select_option('#replies select', index=i)
            before = page.url
            await page.locator(f'#replies button[value={kind}]').click()
            await page.wait_for_function('u => location.href !== u', arg=before)
            await page.wait_for_load_state('networkidle')
        await page.goto(BASE + '/suppliers', wait_until='networkidle')
        await page.add_style_tag(content=HIDE)
        await page.wait_for_timeout(400)
        await page.screenshot(path='deck/shots/replies.png')
        print('shot replies')
        await b.close()

asyncio.run(main())
