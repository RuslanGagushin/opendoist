/** Whether the keys are a Mac's: ⌘ and ⌥ instead of Ctrl and Alt. */
export const isMac = /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? '⌘' : 'Ctrl';
export const ALT = isMac ? '⌥' : 'Alt';
