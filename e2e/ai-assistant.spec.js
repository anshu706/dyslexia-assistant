import { test, expect } from '@playwright/test';

test.describe('Lexi AI Workspace Assistant', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/app.html');
  });

  test('opens drawer and exposes all workspace tools', async ({ page }) => {
    const launcher = page.locator('#btn-lexi-toggle');
    await expect(launcher).toBeVisible();
    await launcher.click();

    const drawer = page.locator('#lexi-drawer');
    await expect(drawer).toBeVisible();

    const tools = await page.evaluate(() => window.DA_Lexi?.getTools?.() || []);
    expect(tools).toContain('switch_view');
    expect(tools).toContain('reader_simplify');
    expect(tools).toContain('writer_set_text');
    expect(tools).toContain('flashcards_create');
    expect(tools).toContain('update_settings');
    expect(tools).toContain('focus_audio_control');
  });

  test('handles Reader, appearance settings, Writer, and Flashcards via natural language', async ({ page }) => {
    await page.locator('#btn-lexi-toggle').click();
    const input = page.locator('#lexi-input');
    const sendBtn = page.locator('#btn-lexi-send');

    // 1. Load sample story + turn on bionic reading + set mint tint in one prompt
    await input.fill('Load sample story, turn on bionic reading, and set tint to mint');
    await sendBtn.click();

    await expect(page.locator('#reader-content')).toContainText('The Secret Garden');
    await expect(page.locator('#tool-bionic')).toHaveClass(/active/);
    await expect(page.locator('#reader-content')).toHaveClass(/tint-mint/);
    await expect(page.locator('.lexi-executed-pill').first()).toBeVisible();

    // 2. Switch to Writer and insert text
    await input.fill('insert: Today I practiced reading with Lexi.');
    await sendBtn.click();

    await expect(page.locator('#view-writer')).toHaveClass(/active/);
    await expect(page.locator('#writer-editor')).toHaveValue(/Today I practiced reading with Lexi\./);

    // 3. Create a flashcard and switch to Flashcards view
    await input.fill('create flashcard phoneme : smallest unit of sound');
    await sendBtn.click();

    await input.fill('switch to flashcards');
    await sendBtn.click();

    await expect(page.locator('#view-flashcards')).toHaveClass(/active/);
    await expect(page.locator('#cards-grid')).toContainText('phoneme');
  });
});
