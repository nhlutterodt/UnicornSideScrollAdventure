import { test, expect } from '@playwright/test';

/**
 * Campaign levels: level select, a curated level with weather and a finish
 * line, progress that unlocks the next level, and the new level layers
 * (breakable blocks, star bits, bonus rooms) in the running game.
 */
test.describe('campaign levels', () => {
    let pageErrors;

    test.beforeEach(async ({ page }) => {
        pageErrors = [];
        page.on('pageerror', (error) => pageErrors.push(error.message));
    });

    test.afterEach(() => {
        expect(pageErrors).toEqual([]);
    });

    test('the start screen lists ten levels, with only level 1 open at first', async ({ page }) => {
        await page.goto('/play.html', { waitUntil: 'load' });
        await expect(page.locator('#levelTitle')).toHaveText('Endless Run');
        await expect(page.locator('#levelSelect a.level-chip')).toHaveCount(2); // endless + level 1
        await expect(page.locator('#levelSelect .level-chip.is-locked')).toHaveCount(9);
        await expect(page.locator('#levelSelect a[href="play.html?level=1"]')).toBeVisible();
    });

    test('a locked level falls back to the endless run', async ({ page }) => {
        await page.goto('/play.html?level=7', { waitUntil: 'load' });
        await page.waitForFunction(() => Boolean(window.game && window.game.level));
        await expect(page.locator('#levelTitle')).toHaveText('Endless Run');
        expect(await page.evaluate(() => window.game.level.campaign)).toBeNull();
    });

    test('level 1 runs to its finish line, saves progress and unlocks level 2', async ({ page }) => {
        await page.goto('/play.html?level=1', { waitUntil: 'load' });
        await expect(page.locator('#levelTitle')).toHaveText('Level 1: First Gallop');

        await page.click('[data-action-id="startGame"]');
        const container = page.locator('#gameContainer');
        await expect(container).toHaveAttribute('data-state', 'PLAYING');
        await expect(page.locator('#levelProgress')).toBeVisible();

        const info = await page.evaluate(() => {
            const level = window.game.level;
            return { ...level.getRunInfo(), stage: level.currentStage.name };
        });
        expect(info.campaign.number).toBe(1);
        expect(info.mode).toBe('custom');
        expect(info.stage).toBe('Morning Meadow');
        expect(info.finishAt).toBeGreaterThan(5000);

        // Skip to just before the finish line; the game itself must cross it
        await page.evaluate(() => {
            window.game.player.invincibleTimer = 60;
            window.game.scoreManager.addPoints(12);
            window.game.level.distance = window.game.level.run.finishAt - 150;
        });
        await expect(container).toHaveAttribute('data-state', 'LEVEL_COMPLETE', { timeout: 10000 });
        await expect(page.locator('#levelCompleteName')).toHaveText('Level 1: First Gallop');
        await expect(page.locator('#levelCompleteScore')).toContainText('Score: 12');
        await expect(page.locator('#nextLevelLink')).toHaveAttribute('href', 'play.html?level=2');
        await expect(page.locator('[data-action-id="replayLevel"]')).toBeVisible();

        // Replay works from the level-complete screen
        await page.click('[data-action-id="replayLevel"]');
        await expect(container).toHaveAttribute('data-state', 'PLAYING');
        expect(await page.evaluate(() => window.game.level.distance)).toBeLessThan(2000);

        // Level 2 is now open and loads
        await page.goto('/play.html?level=2', { waitUntil: 'load' });
        await expect(page.locator('#levelTitle')).toHaveText('Level 2: Crystal Crates');
        await expect(page.locator('#levelSelect a.level-chip.is-done')).toHaveCount(1);
        await expect(page.locator('#levelSelect .level-chip.is-locked')).toHaveCount(8);
    });

    test('weather changes the world and shows a banner', async ({ page }) => {
        await page.goto('/play.html', { waitUntil: 'load' });
        await page.evaluate(async () => {
            const { CampaignProgress } = await import('/js/systems/CampaignProgress.js');
            for (let n = 1; n <= 5; n++) CampaignProgress.complete(n, 1);
        });
        await page.goto('/play.html?level=6', { waitUntil: 'load' });
        await expect(page.locator('#levelTitle')).toHaveText('Level 6: Heavy Void');
        await page.click('[data-action-id="startGame"]');

        const before = await page.evaluate(() => window.game.level.worldModifiers.gravityMultiplier);
        await page.evaluate(() => {
            const level = window.game.level;
            window.game.player.invincibleTimer = 60;
            level.distance = level.run.layout.weather.find(front => front.type === 'updraft').at + 5;
        });
        await expect(page.locator('#hudBanner')).toContainText('Updraft');
        const during = await page.evaluate(() => ({
            id: window.game.level.weatherId,
            gravity: window.game.level.worldModifiers.gravityMultiplier
        }));
        expect(during.id).toBe('updraft');
        expect(during.gravity).toBeLessThan(before);
    });

    test('breaking a block scores, and a portal opens a hazard-free bonus room', async ({ page }) => {
        await page.goto('/play.html', { waitUntil: 'load' });
        await page.click('[data-action-id="startGame"]');
        await expect(page.locator('#gameContainer')).toHaveAttribute('data-state', 'PLAYING');

        const result = await page.evaluate(async () => {
            const { entityFactory } = await import('/js/factories/EntityFactory.js');
            const { engineRegistry } = await import('/js/core/Registry.js');
            const game = window.game;
            const scoreBefore = game.scoreManager.getScore();

            const block = entityFactory.create('breakable', 600, 540);
            block.smash('laser');
            const scoreAfterSmash = game.scoreManager.getScore();
            const lootStars = engineRegistry.getByType('item').filter(item => item.itemData && item.itemData.id === 'star_bit').length;

            entityFactory.create('obstacle', 500, 540);
            const portal = entityFactory.create('bonus_portal', 400, 400);
            portal.onCollision(game.player);
            return {
                smashPoints: scoreAfterSmash - scoreBefore,
                lootStars,
                bonus: Boolean(game.level.bonus),
                classicHazards: game.level.getSpawnSettings().classicHazards
            };
        });
        expect(result.smashPoints).toBe(3);
        expect(result.lootStars).toBe(2);
        expect(result.bonus).toBe(true);
        expect(result.classicHazards).toBe(false);

        await expect(page.locator('#hudBanner')).toContainText('Bonus room');
        // The room clears hazards already on screen and fills with star bits
        await expect.poll(() => page.evaluate(async () => {
            const { engineRegistry } = await import('/js/core/Registry.js');
            return {
                obstacles: engineRegistry.getByType('obstacle').length,
                stars: engineRegistry.getByType('item').filter(item => item.itemData && item.itemData.id === 'star_bit').length > 2
            };
        })).toEqual({ obstacles: 0, stars: true });
    });
});
