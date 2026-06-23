const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

/**
 * Main function to run the web archiver.
 * This script navigates to a URL, triggers lazy-loaded content via scrolling,
 * and then identifies and interacts with UI elements like tabs and accordions
 * to capture different visual states of the page.
 */
async function run() {
    // 1. Target URL handling: passed via command-line argument
    const url = process.argv[2];

    if (!url) {
        console.error('Error: No target URL provided.');
        console.error('Usage: node index.js <target-url>');
        process.exit(1);
    }

    // Ensure output directory exists
    const outputDir = path.join(__dirname, 'output');
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir);
    }

    // Initialize Playwright browser
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({
        viewport: { width: 1280, height: 800 }
    });
    const page = await context.newPage();

    try {
        console.log(`Navigating to: ${url}`);
        // Navigate and wait for DOM content to be loaded
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

        // Capture the final URL in case of redirects for navigation detection later
        const baseTargetUrl = page.url();

        // 3-second fallback to allow dynamic content/scripts to initialize
        console.log('Waiting for dynamic content (3s fallback)...');
        await page.waitForTimeout(3000);

        // 2. Navigation & Lazy Loading: Systematic scrolling strategy
        console.log('Starting gradual scroll to trigger lazy loading...');
        await gradualScroll(page);

        // Return to the absolute top of the page before starting interactions
        console.log('Scrolling back to top...');
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(1000);

        // 3. Initial Capture: High-resolution PNG and PDF of the default state
        console.log('Capturing initial state...');
        await captureState(page, '00', 'initial_state', outputDir);

        // 4. Interactive Element Handling
        console.log('Identifying interactive elements...');
        // We use a CSS selector string to query elements by index later to avoid stale handles
        const interactiveSelector = [
            '[role="tab"]',
            '[aria-haspopup="true"]',
            '[aria-expanded="false"]',
            'button:not([type="submit"])',
            '[class*="tab" i]', '[id*="tab" i]',
            '[class*="accordion" i]', '[id*="accordion" i]',
            '[class*="dropdown" i]', '[id*="dropdown" i]',
            '[class*="collapse" i]', '[id*="collapse" i]'
        ].join(', ');

        // Get a stable list of identifiers or count
        // Note: Using a locator and loop by index is safer against DOM changes and navigations
        const locator = page.locator(interactiveSelector);
        const count = await locator.count();
        console.log(`Found ${count} potential interactive elements.`);

        // Process each identified element one by one
        for (let i = 0; i < count; i++) {
            const indexLabel = (i + 1).toString().padStart(2, '0');
            const element = locator.nth(i);

            try {
                // Basic visibility and type filtering
                if (!(await element.isVisible())) continue;

                const isNavigationLink = await element.evaluate(node => {
                    if (node.tagName.toLowerCase() !== 'a') return false;
                    const href = node.getAttribute('href');
                    return href && href !== '#' && !href.startsWith('javascript:');
                });
                if (isNavigationLink) continue;

                // Extract text for dynamic filename generation
                let textContent = await element.evaluate(el => el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || 'element');
                const cleanName = sanitizeFilename(textContent.trim().substring(0, 30));

                console.log(`[${indexLabel}/${count}] Interacting with: "${textContent.trim().substring(0, 50)}"`);

                // Programmatically click the element
                await element.click({ timeout: 5000 }).catch(e => console.log(`   Click failed: ${e.message}`));

                // Wait for the new content to render (2s buffer)
                await page.waitForTimeout(2000);

                // 5. Avoiding Navigation: Detect if clicking moved us to a new page
                const currentUrl = page.url();
                if (currentUrl !== baseTargetUrl && !currentUrl.startsWith(baseTargetUrl + '#')) {
                    console.log('   Navigation detected, returning to original page...');
                    await page.goBack({ waitUntil: 'domcontentloaded' });
                    await page.waitForTimeout(2000);
                    // Re-scroll or wait might be needed here, but keeping it simple
                    continue;
                }

                // 6. Capture State: Take screenshot and PDF of the state *after* interaction
                await captureState(page, indexLabel, cleanName || 'state', outputDir);

                // 7. Overlays/Modals: Attempt to dismiss after capture
                await handleModals(page);

            } catch (err) {
                console.error(`   Error processing element ${indexLabel}: ${err.message}`);
            }
        }

    } catch (error) {
        console.error(`An error occurred during execution: ${error.message}`);
    } finally {
        await browser.close();
        console.log('Archiving process complete. Check the /output directory.');
    }
}

/**
 * Implements a gradual "scroll, wait, scroll" loop to trigger lazy-loaded assets.
 */
async function gradualScroll(page) {
    await page.evaluate(async () => {
        await new Promise((resolve) => {
            let totalHeight = 0;
            const distance = 500;
            const timer = setInterval(() => {
                const scrollHeight = document.body.scrollHeight;
                window.scrollBy(0, distance);
                totalHeight += distance;

                if (totalHeight >= scrollHeight) {
                    clearInterval(timer);
                    resolve();
                }
            }, 200);
        });
    });
}

/**
 * Captures a full-page PNG and a screen-emulated PDF of the current page state.
 */
async function captureState(page, index, name, outputDir) {
    const fileNameBase = `${index}_${name}`;

    try {
        await page.screenshot({
            path: path.join(outputDir, `${fileNameBase}.png`),
            fullPage: true
        });

        await page.emulateMedia({ media: 'screen' });
        await page.pdf({
            path: path.join(outputDir, `${fileNameBase}.pdf`),
            format: 'A4',
            printBackground: true,
            margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' }
        });

        console.log(`   Saved: ${fileNameBase}.png & ${fileNameBase}.pdf`);
    } catch (e) {
        console.error(`   Failed to capture state ${index}: ${e.message}`);
    }
}

/**
 * Attempts to close modals/overlays by looking for common "close" selectors
 * or pressing the Escape key as a fallback.
 */
async function handleModals(page) {
    const closeSelectors = [
        '.close', '[class*="close" i]', '.modal-close',
        '[aria-label*="close" i]', '[title*="close" i]',
        'button:has-text("Close")', 'button:has-text("×")'
    ];

    let dismissed = false;

    for (const selector of closeSelectors) {
        try {
            const closeButton = page.locator(selector).first();
            if (await closeButton.isVisible()) {
                console.log('   Modal detected, attempting to close...');
                await closeButton.click({ timeout: 2000 });
                dismissed = true;
                await page.waitForTimeout(500);
                break;
            }
        } catch (e) {}
    }

    if (!dismissed) {
        await page.keyboard.press('Escape');
    }
}

/**
 * Sanitizes strings for use as safe filenames by removing special characters.
 */
function sanitizeFilename(name) {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
}

run();
