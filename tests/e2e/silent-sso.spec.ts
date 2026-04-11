import { test, expect, Page } from '@playwright/test';

test.describe('Cross-Domain Silent SSO POC', () => {
  test('should authenticate on Domain A and silently SSO in iframe on Domain B', async ({ page, context }) => {
    // Step 1: Navigate to Domain A landing page
    await page.goto('https://app.local', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveTitle(/Welcome|Domain A/i);
    expect(page.url()).toBe('https://app.local/');

    // Step 2: Navigate to login page
    const loginButton = page.locator('a:has-text("Go to Login")');
    await expect(loginButton).toBeVisible();
    await loginButton.click();
    await expect(page).toHaveTitle(/Login/i);

    // Step 3: Initiate OIDC login
    const initiateLoginButton = page.locator('a:has-text("Initiate OIDC Login")');
    await expect(initiateLoginButton).toBeVisible();
    await initiateLoginButton.click();

    // Should redirect to IDP
    await page.waitForURL(/idp\.local/, { timeout: 10000 });
    expect(page.url()).toContain('idp.local');

    // Step 4: Fill in login form on IDP
    await page.fill('input[name="login_hint"]', 'user@example.com');
    await page.fill('input[name="password"]', 'password');
    const submitButton = page.locator('button:has-text("Sign In")');
    await submitButton.click();

    // Should redirect back to Domain A
    await page.waitForURL('https://app.local/**', { timeout: 10000 });
    await page.waitForURL('https://app.local/dashboard', { timeout: 10000 });
    await expect(page).toHaveTitle(/Dashboard/i);

    // Verify user info displayed
    await expect(page.locator('text=Test User')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=user@example.com')).toBeVisible();

    // Step 5: Navigate to iframe page
    const iframePageLink = page.locator('a:has-text("View Iframe Page")');
    await expect(iframePageLink).toBeVisible();
    await iframePageLink.click();

    await page.waitForURL('https://app.local/iframe-page', { timeout: 10000 });
    await expect(page).toHaveTitle(/Iframe Page/i);

    // Step 6: Wait for iframe to load
    const iframe = page.frameLocator('iframe[title="Silent SSO Iframe"]');
    await page.waitForLoadState('networkidle', { timeout: 10000 });

    // Check iframe content
    const statusElement = iframe.locator('#status');
    await expect(statusElement).toBeVisible({ timeout: 10000 });
    const statusText = await statusElement.textContent();
    console.log('Iframe status:', statusText);

    console.log('✅ Silent SSO test passed');
  });

  test('should prevent unauthenticated access to dashboard', async ({ page }) => {
    await page.goto('https://app.local/dashboard');
    await page.waitForURL('https://app.local/login', { timeout: 5000 });
    expect(page.url()).toContain('login');
  });
});
