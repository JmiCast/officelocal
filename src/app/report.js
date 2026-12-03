// "Report a problem", from the editor's bar: what the user writes plus, if
// they leave it ticked, the technical context they can read before sending.

import { t } from './i18n.js';
import { sendReport, technicalContext } from './telemetry.js';

const CLOSE_AFTER_MS = 1500;

/**
 * @param {HTMLDialogElement} dialog
 * @param {() => { editor?: string, format?: string }} documentInfo  the open document
 */
export function setUpReport(dialog, documentInfo) {
  const $ = (selector) => dialog.querySelector(selector);
  const message = $('#report-message');
  const includeContext = $('#report-context');
  const preview = $('#report-context-preview');
  const status = $('#report-status');
  const send = $('#report-send');

  function setStatus(text, kind = '') {
    status.textContent = text;
    status.dataset.kind = kind;
  }

  $('#report-cancel').addEventListener('click', () => dialog.close());
  message.addEventListener('input', () => status.dataset.kind === 'error' && setStatus(''));

  $('#report-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = message.value.trim();
    if (!text) {
      setStatus(t('Cuéntanos qué ha pasado antes de enviarlo.'), 'error');
      message.focus();
      return;
    }
    send.disabled = true;
    setStatus(t('Enviando…'));
    const context = includeContext.checked ? technicalContext(documentInfo()) : null;
    const sent = await sendReport(text, context);
    send.disabled = false;
    if (!sent) {
      setStatus(t('No se ha podido enviar. Comprueba la conexión y vuelve a intentarlo.'), 'error');
      return;
    }
    setStatus(t('Gracias, lo hemos recibido.'), 'done');
    setTimeout(() => dialog.close(), CLOSE_AFTER_MS);
  });

  return {
    open() {
      message.value = '';
      includeContext.checked = true;
      preview.textContent = JSON.stringify(technicalContext(documentInfo()), null, 2);
      setStatus('');
      dialog.showModal();
      message.focus();
    },
  };
}
