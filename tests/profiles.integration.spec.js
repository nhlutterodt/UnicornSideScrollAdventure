import { test, expect } from '@playwright/test';

/**
 * Character and level profiles, end to end: what a player designs in the
 * editors must be what the game plays, survive a reload, and never be able
 * to stop the game from starting.
 */

const SPARKLE = { body: 'blue', mane: 'cyan', accessory: 'crown', trail: 'glitter' };
const DEFAULT_OUTFIT = { body: 'pink', mane: 'gold', accessory: 'none', trail: 'rainbow' };

function trackPageErrors(page) {
    const errors = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    return errors;
}

async function openGame(page) {
    await page.goto('/play.html', { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.game && window.game.player));
}

const playerOutfit = (page) => page.evaluate(() => ({ ...window.game.player.outfit }));

async function pickOutfit(page, outfit) {
    await page.locator(`#bodyColors [data-name="${outfit.body}"]`).click();
    await page.locator(`#maneColors [data-name="${outfit.mane}"]`).click();
    await page.locator(`.acc-item[data-acc="${outfit.accessory}"]`).click();
    await page.locator(`.acc-item[data-trail="${outfit.trail}"]`).click();
}

async function expectOutfitShown(page, outfit) {
    const preview = page.locator('#unicornPreview');
    for (const [field, value] of Object.entries(outfit)) {
        await expect(preview).toHaveAttribute(`data-${field}`, value);
    }
    await expect(page.locator(`#bodyColors [data-name="${outfit.body}"]`)).toHaveClass(/active/);
    await expect(page.locator(`#maneColors [data-name="${outfit.mane}"]`)).toHaveClass(/active/);
    await expect(page.locator(`.acc-item[data-acc="${outfit.accessory}"]`)).toHaveClass(/active/);
    await expect(page.locator(`.acc-item[data-trail="${outfit.trail}"]`)).toHaveClass(/active/);
    await expect(page.locator('#bodyColors .active, #maneColors .active')).toHaveCount(2);
    await expect(page.locator('.acc-item.active')).toHaveCount(2);
}

test.describe('character profiles', () => {
    test('a saved outfit survives reload and is worn in the game, on every run', async ({ page }) => {
        const pageErrors = trackPageErrors(page);

        await page.goto('/customize.html');
        await pickOutfit(page, SPARKLE);
        await page.getByLabel('Profile Name').fill('Sparkle');
        await page.getByRole('button', { name: 'Save As' }).click();
        await expect(page.getByLabel('Profiles')).toHaveValue('Sparkle');

        await page.reload();
        await expect(page.getByLabel('Profiles')).toHaveValue('Sparkle');
        await expectOutfitShown(page, SPARKLE);

        await openGame(page);
        expect(await playerOutfit(page)).toEqual(SPARKLE);

        await page.click('[data-action-id="startGame"]');
        await expect(page.locator('#gameContainer')).toHaveAttribute('data-state', 'PLAYING');
        expect(await playerOutfit(page)).toEqual(SPARKLE);

        // A second run builds a new player: it must wear the same outfit
        await page.evaluate(() => window.game.start());
        expect(await playerOutfit(page)).toEqual(SPARKLE);

        expect(pageErrors).toEqual([]);
    });

    test('Reset to Default restores the original outfit, and deleting falls back to it', async ({ page }) => {
        page.on('dialog', (dialog) => dialog.accept());

        await page.goto('/customize.html');
        // Edits auto-save into the active (default) profile
        await pickOutfit(page, SPARKLE);
        await page.getByLabel('Profile Name').fill('Sparkle');
        await page.getByRole('button', { name: 'Save As' }).click();

        await page.getByLabel('Profiles').selectOption('default');
        await page.getByRole('button', { name: 'Load', exact: true }).click();
        await pickOutfit(page, { ...SPARKLE, body: 'peach' });

        await page.getByRole('button', { name: 'Reset to Default' }).click();
        await expectOutfitShown(page, DEFAULT_OUTFIT);

        await page.reload();
        await expectOutfitShown(page, DEFAULT_OUTFIT);

        // The named profile is untouched; delete it while it is active
        await page.getByLabel('Profiles').selectOption('Sparkle');
        await page.getByRole('button', { name: 'Load', exact: true }).click();
        await expectOutfitShown(page, SPARKLE);
        await page.getByRole('button', { name: 'Delete' }).click();
        await expectOutfitShown(page, DEFAULT_OUTFIT);

        await openGame(page);
        expect(await playerOutfit(page)).toEqual(DEFAULT_OUTFIT);
    });

    test('Randomize highlights the options it picked', async ({ page }) => {
        await page.goto('/customize.html');
        await page.getByRole('button', { name: 'Randomize' }).click();

        const shown = await page.locator('#unicornPreview').evaluate((el) => ({
            body: el.dataset.body,
            mane: el.dataset.mane,
            accessory: el.dataset.accessory,
            trail: el.dataset.trail
        }));
        await expectOutfitShown(page, shown);
    });
});

test.describe('level profiles', () => {
    test('a procedural level saved in Level Studio is the level the game runs', async ({ page }) => {
        const pageErrors = trackPageErrors(page);

        await page.goto('/level-customize.html');
        // The studio attaches its listeners after its config has loaded; a click before that is lost
        await page.waitForFunction(() => Boolean(window.levelStudio));
        await page.locator('.acc-item[data-bg="night"]').click();
        await page.locator('.layout-mode[data-mode="procedural"]').click();
        await page.locator('#seedInput').fill('rainbow');
        await page.locator('#seedInput').press('Tab');
        await page.getByLabel('Profile Name').fill('Night Run');
        await page.getByRole('button', { name: 'Save As' }).click();
        await expect(page.getByLabel('Profiles')).toHaveValue('Night Run');

        await page.reload();
        await expect(page.getByLabel('Profiles')).toHaveValue('Night Run');
        await expect(page.locator('.layout-mode[data-mode="procedural"]')).toHaveAttribute('aria-pressed', 'true');

        await page.getByRole('link', { name: /Play this level/ }).click();
        await page.waitForFunction(() => Boolean(window.game && window.game.level));

        const first = await page.evaluate(() => ({
            run: window.game.level.getRunInfo(),
            bg: window.game.level.userCustomization.bg,
            stage: window.game.level.currentStage.name
        }));
        expect(first.run.mode).toBe('procedural');
        expect(first.run.trackActive).toBe(true);
        expect(first.bg).toBe('night');
        expect(first.stage).toMatch(/^Custom /);

        // Same named seed, same level on the next run
        await page.click('[data-action-id="startGame"]');
        await expect(page.locator('#gameContainer')).toHaveAttribute('data-state', 'PLAYING');
        const second = await page.evaluate(() => window.game.level.getRunInfo());
        expect(second).toEqual(first.run);

        expect(pageErrors).toEqual([]);
    });
});

test.describe('corrupt saved data cannot break startup', () => {
    // Saved through the game's own Storage module, so the stored envelope is
    // valid and only the payloads are wrong. (Unparseable JSON is covered by
    // the unit tests in js/utils/Logger.test.js and js/profiles/ProfileStore.test.js.)
    const CORRUPT = {
        characterProfiles: 'garbage',
        activeCharacterProfile: { id: 7 },
        levelProfiles: ['not', 'a', 'profile', 'map'],
        activeLevelProfile: 42
    };

    test.beforeEach(async ({ page }) => {
        await page.goto('/study-guide.html');
        await page.evaluate(async (entries) => {
            const { Storage } = await import('/js/systems/Storage.js');
            for (const [key, value] of Object.entries(entries)) {
                Storage.save(key, value);
            }
        }, CORRUPT);
    });

    test('the game boots with the default outfit and an endless level', async ({ page }) => {
        const pageErrors = trackPageErrors(page);

        await openGame(page);
        expect(await playerOutfit(page)).toEqual(DEFAULT_OUTFIT);
        expect(await page.evaluate(() => window.game.level.getRunInfo().mode)).toBe('endless');

        await page.click('[data-action-id="startGame"]');
        await expect(page.locator('#gameContainer')).toHaveAttribute('data-state', 'PLAYING');
        expect(pageErrors).toEqual([]);
    });

    test('both editors open on the default profile and can save again', async ({ page }) => {
        const pageErrors = trackPageErrors(page);

        await page.goto('/customize.html');
        await expect(page.getByLabel('Profiles')).toHaveValue('default');
        await expectOutfitShown(page, DEFAULT_OUTFIT);
        await pickOutfit(page, SPARKLE);
        await page.reload();
        await expectOutfitShown(page, SPARKLE);

        await page.goto('/level-customize.html');
        await expect(page.getByLabel('Profiles')).toHaveValue('default');
        await expect(page.locator('.layout-mode[data-mode="endless"]')).toHaveAttribute('aria-pressed', 'true');

        expect(pageErrors).toEqual([]);
    });
});
