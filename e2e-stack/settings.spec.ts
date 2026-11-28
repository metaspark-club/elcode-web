import { expect, test } from '@playwright/test';
import { apiBaseUrl, apiClient, createTestBrand } from './strategy-helpers';
test.afterEach(async ({ page }) => {
  const response = await page.request.get(apiBaseUrl + '/settings');
  expect(response.status()).toBe(200);
  const current: unknown = await response.json();
  if (
    typeof current !== 'object' ||
    current === null ||
    !('revision' in current) ||
    typeof current.revision !== 'number'
  )
    throw new Error('Expected settings revision');
  const restored = await page.request.put(apiBaseUrl + '/settings', {
    data: {
      expected_revision: current.revision,
      timezone: 'Europe/London',
      default_customer_action: 'message',
    },
  });
  expect(restored.status()).toBe(200);
});
test('workspace settings apply in every brand and survive a reload', async ({ page }) => {
  await page.goto('/b/el-os/settings');
  await page.getByLabel('Time zone').selectOption({ label: 'Athens (Europe/Athens)' });
  await page.getByLabel('Default customer action').selectOption({ label: 'Visit' });
  await page.getByRole('button', { name: 'Save defaults' }).click();
  await expect(page.getByText('Saved. These defaults apply to every brand.')).toBeVisible();
  const second = await createTestBrand(apiClient(), 'Settings');
  await page.goto('/b/' + second.slug + '/settings');
  await expect(page.getByLabel('Time zone')).toHaveValue('Europe/Athens');
  await expect(page.getByLabel('Default customer action')).toHaveValue('visit');
  await page.reload();
  await expect(page.getByLabel('Time zone')).toHaveValue('Europe/Athens');
  await expect(page.getByLabel('Default customer action')).toHaveValue('visit');
});
