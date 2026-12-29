import { connect } from '@here-io/studio';
import './styles.css';

/** @typedef {{ symbol: string, price: string | number, currency: string, source: string }} Quote */

const app = document.querySelector('#app');
if (!(app instanceof HTMLElement)) throw new Error('Widget root is missing.');

const header = document.createElement('header');
header.className = 'widget-header';
const title = document.createElement('h1');
title.textContent = 'Stock quote';
const refreshButton = document.createElement('button');
refreshButton.type = 'button';
refreshButton.className = 'refresh-button';
refreshButton.textContent = 'Refresh';
refreshButton.setAttribute('aria-label', 'Refresh MSFT stock quote');
header.append(title, refreshButton);

const content = document.createElement('main');
content.className = 'widget-body';
const quote = document.createElement('p');
quote.id = 'quote';
quote.className = 'quote-value';
quote.setAttribute('role', 'status');
quote.setAttribute('aria-live', 'polite');
content.append(quote);
app.replaceChildren(header, content);

/** @param {'loading' | 'empty' | 'error' | 'stale' | 'data'} state @param {string} [message] */
function showState(state, message = '') {
  quote.dataset.state = state;
  quote.textContent = message;
}

showState('empty', 'Select Refresh to load the MSFT quote.');

/** @param {unknown} value @returns {Quote | undefined} */
function sanitizeQuote(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const row = /** @type {Record<string, unknown>} */ (value);
  const requiredStrings = [row.symbol, row.currency, row.source];
  if (requiredStrings.some((field) => typeof field !== 'string' || field.trim() === '')) return undefined;
  const priceIsValid = (typeof row.price === 'number' && Number.isFinite(row.price)) ||
    (typeof row.price === 'string' && row.price.trim() !== '' && !['null', 'undefined', 'nan'].includes(row.price.trim().toLowerCase()));
  if (!priceIsValid) return undefined;
  return /** @type {Quote} */ ({
    symbol: /** @type {string} */ (row.symbol),
    price: /** @type {string | number} */ (row.price),
    currency: /** @type {string} */ (row.currency),
    source: /** @type {string} */ (row.source),
  });
}

/** @param {Quote} result */
function renderQuote(result) {
  quote.textContent = `${result.symbol} ${result.price} ${result.currency} ${result.source}`;
  quote.dataset.state = 'data';
}

/** @param {unknown} error */
function showFriendlyError(error) {
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : '';
  quote.setAttribute('data-error-code', code);
  showState('error', 'Unable to load the MSFT quote. Please try again.');
}

async function refreshQuote() {
  quote.textContent = '';
  quote.removeAttribute('data-error-code');
  quote.dataset.state = 'loading';

  try {
    const connectors = await connect();
    const available = await connectors.list();
    const connector = available.find((item) => item.kind === 'rest' && item.name === 'HERE Studio Connector');
    if (!connector) throw new Error('Quote connector is unavailable.');

    const response = await connectors.fetch(connector.connectorId, 'quote', { query: { symbol: 'MSFT' } });
    if (!response.ok) throw new Error(`Quote request failed (${response.status}).`);

    const result = sanitizeQuote(await response.json());
    if (!result) throw new Error('Quote response was invalid.');
    renderQuote(result);
  } catch (error) {
    showFriendlyError(error);
  }
}

function initFdc3() {
  if (typeof window.fdc3 === 'undefined') return;
  let currentTicker = 'MSFT';
  try {
    window.fdc3.addContextListener('fdc3.instrument', (context) => {
      try {
        const ticker = context?.id?.ticker;
        if (typeof ticker !== 'string' || ticker.trim() === '' || ticker === currentTicker) return;
        // This widget is intentionally fixed to MSFT; other incoming instruments do not change its quote query.
        currentTicker = ticker;
      } catch {
        // Ignore malformed context without affecting quote refresh.
      }
    });
  } catch {
    // FDC3 is optional in preview and standalone environments.
  }
}

function broadcastInstrument() {
  if (typeof window.fdc3 === 'undefined') return;
  try {
    window.fdc3.broadcast({ type: 'fdc3.instrument', id: { ticker: 'MSFT' } });
  } catch {
    // Quote refresh remains usable when the broker is unavailable.
  }
}

refreshButton.addEventListener('click', () => {
  broadcastInstrument();
  void refreshQuote();
});

function applyThemeColors() {
  const styles = getComputedStyle(document.documentElement);
  quote.style.color = styles.getPropertyValue('--color-text').trim();
  refreshButton.style.backgroundColor = styles.getPropertyValue('--color-primary').trim();
  refreshButton.style.color = styles.getPropertyValue('--color-primary-foreground').trim();
}

const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
colorScheme.addEventListener('change', applyThemeColors);
const themeObserver = new MutationObserver(applyThemeColors);
themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
applyThemeColors();
initFdc3();
