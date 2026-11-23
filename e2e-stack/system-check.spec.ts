import { expect, test } from '@playwright/test';

test('succeeds and shows the echoed text', async ({ page }) => {
  const text = `Walking skeleton ${String(Date.now())}`;
  await page.goto('/b/el-os/settings');
  await page.getByLabel('Message').fill(text);
  await page.getByLabel('Scenario').selectOption({ label: 'Success' });
  await page.getByRole('button', { name: 'Run check' }).click();
  const status = page.getByRole('status');
  await expect(status).toContainText('Succeeded');
  await expect(status).toContainText(`Echoed: “${text}”`);
  await expect(page.getByRole('button', { name: 'Run check' })).toBeEnabled();
});

test('shows a plain failure reason', async ({ page }) => {
  await page.goto('/b/el-os/settings');
  await page.getByLabel('Scenario').selectOption({ label: 'AI failure' });
  await page.getByRole('button', { name: 'Run check' }).click();
  const status = page.getByRole('status');
  await expect(status).toContainText('Failed');
  await expect(status).toContainText('The AI service could not complete this request.');
  await expect(status).not.toContainText(/\bat \S+:\d+|Error:|stack/i);
});
