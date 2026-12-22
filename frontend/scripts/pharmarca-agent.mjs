import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const baseURL = process.env.APP_URL || 'http://127.0.0.1:5173';
await mkdir('test-results', { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

await page.goto(baseURL, { waitUntil: 'networkidle' });
await page.getByRole('button', { name: 'AI agent center' }).click();
await page.getByPlaceholder(/Paste a deviation/i).fill(
  'Batch B-104: Reactor R-201 temperature excursion during heating on 12 March 2026. Heating stopped.'
);
await page.getByRole('button', { name: /10\. Playwright evidence/ }).click();
await page.getByRole('button', { name: /Run selected agent/ }).click();
await page.waitForTimeout(1500);
await page.screenshot({ path: 'test-results/pharmarca-agent.png', fullPage: true });

const title = await page.title();
console.log(JSON.stringify({
  url: page.url(),
  title,
  screenshot: 'frontend/test-results/pharmarca-agent.png',
  agentCenterVisible: await page.getByRole('heading', { name: 'AI Agent Center' }).isVisible(),
}));

await browser.close();
