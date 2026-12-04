"""Screens for the deck: the app at 1440x900, 2x scale."""
import asyncio, sys
from playwright.async_api import async_playwright

BASE = 'http://localhost:3210'
PAGES = {
    'overview': '/',
    'actions': '/actions?id=A-64c0a8e532bb',
    'return': '/return',
    'evidence': '/evidence',
    'suppliers': '/suppliers',
    'bills': '/bills?group=books',
}

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='msedge')
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=2)
        page = await ctx.new_page()
        for name, path in PAGES.items():
            await page.goto(BASE + path, wait_until='networkidle')
            await page.add_style_tag(content='nextjs-portal{display:none!important}')
            await page.wait_for_timeout(400)
            await page.screenshot(path=f'deck/shots/{name}.png')
            print('shot', name)
        await b.close()

asyncio.run(main())
