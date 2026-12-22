// Loaded before every component test: a browser page (jsdom) and a server that answers nothing.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/', pretendToBeVisual: true });
const w = dom.window;
w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
w.ResizeObserver = class { observe() {} disconnect() {} };
w.IntersectionObserver = class { observe() {} disconnect() {} };
w.Element.prototype.scrollTo = () => {};
w.Element.prototype.scrollIntoView = () => {};
w.otNative = { platform: 'desktop', request: () => new Promise(() => {}) };
for (const k of ['window', 'document', 'location', 'history', 'localStorage', 'Element', 'HTMLElement', 'Node', 'Event', 'KeyboardEvent', 'MouseEvent', 'matchMedia', 'ResizeObserver', 'IntersectionObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'innerWidth', 'innerHeight'])
  Object.defineProperty(globalThis, k, { value: k === 'window' ? w : typeof w[k] === 'function' && !w[k].prototype ? w[k].bind(w) : w[k], configurable: true, writable: true });
Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
