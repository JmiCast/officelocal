// The :) :| :( card on the landing page, after closing a document. Never after
// the first document, at most once a day, and not for a month after an answer.

import { t } from './i18n.js';
import { sendRating } from './telemetry.js';

const CLOSED_KEY = 'officelocal:documents-closed';
const SHOWN_KEY = 'officelocal:rating-shown'; // YYYY-MM-DD
const ANSWERED_KEY = 'officelocal:rating-answered'; // YYYY-MM-DD
const QUIET_DAYS = 30;
const THANKS_MS = 4000;
const QUESTIONS = { 1: t('¿Qué ha fallado?'), 2: t('¿Qué mejorarías?') };

const today = () => new Date().toISOString().slice(0, 10);
const daysSince = (date) => (Date.now() - Date.parse(date)) / 86_400_000;

/** @param {HTMLElement} card */
export function setUpRating(card) {
  const $ = (selector) => card.querySelector(selector);
  const faces = $('.faces');
  const form = $('#rating-form');
  const comment = $('#rating-comment');
  const thanks = $('#rating-thanks');
  let score = null;

  function finish(withComment) {
    sendRating(score, withComment ? comment.value.trim() : '');
    localStorage.setItem(ANSWERED_KEY, today());
    faces.hidden = true;
    form.hidden = true;
    thanks.hidden = false;
    setTimeout(() => (card.hidden = true), THANKS_MS);
  }

  for (const button of card.querySelectorAll('[data-score]')) {
    button.addEventListener('click', () => {
      score = Number(button.dataset.score);
      if (score === 3) return finish(false);
      $('#rating-question').textContent = QUESTIONS[score];
      faces.hidden = true;
      form.hidden = false;
      comment.focus();
    });
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    finish(true);
  });
  $('#rating-skip').addEventListener('click', () => finish(false));
  $('#rating-close').addEventListener('click', () => (card.hidden = true));

  return {
    /** Call when the user closes a document and is back on the landing page. */
    afterClose() {
      card.hidden = true; // whatever it showed last time is over
      const closed = Number(localStorage.getItem(CLOSED_KEY) ?? 0) + 1;
      localStorage.setItem(CLOSED_KEY, String(closed));
      const answered = localStorage.getItem(ANSWERED_KEY);
      if (closed < 2 || localStorage.getItem(SHOWN_KEY) === today()) return;
      if (answered && daysSince(answered) < QUIET_DAYS) return;

      localStorage.setItem(SHOWN_KEY, today());
      score = null;
      comment.value = '';
      faces.hidden = false;
      form.hidden = true;
      thanks.hidden = true;
      card.hidden = false;
    },
  };
}
