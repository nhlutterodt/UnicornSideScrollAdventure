/**
 * ButtonFeedback.js
 * Briefly swaps a button's label and adds a highlight class, then restores it.
 */

/**
 * @param {HTMLElement|null} btn - Button to flash (no-op if null)
 * @param {string} text - Temporary label
 * @param {Object} [options]
 * @param {string} [options.className='is-saved'] - Temporary class
 * @param {number} [options.durationMs=1500] - How long before restoring
 * @param {string} [options.restoreText] - Label to restore (defaults to the current label)
 */
export function flashButton(btn, text, { className = 'is-saved', durationMs = 1500, restoreText } = {}) {
    if (!btn) return;
    const original = restoreText !== undefined ? restoreText : btn.innerText;
    btn.innerText = text;
    btn.classList.add(className);
    setTimeout(() => {
        btn.innerText = original;
        btn.classList.remove(className);
    }, durationMs);
}
