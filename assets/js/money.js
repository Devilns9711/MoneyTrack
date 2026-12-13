/* money.js — money is always an integer number of paise. No floating-point parsing. */
(function (MT) {
  'use strict';
  const MAX_PAISE = 1000000000000; // ₹1,000 crore
  // Plain digits, Indian grouping (1,00,000) or western grouping (100,000); max 2 decimals.
  const PATTERN = /^(\d+|\d{1,2}(,\d{2})*,\d{3}|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/;

  MT.money = {
    MAX_PAISE,

    /* "1,234.5" -> 123450. Returns null when the text is not a valid amount. */
    parse(input) {
      const text = String(input == null ? '' : input).trim().replace(/^₹\s*/, '');
      if (!PATTERN.test(text)) return null;
      const [whole, fraction = ''] = text.replace(/,/g, '').split('.');
      const paise = parseInt(whole, 10) * 100 + parseInt((fraction + '00').slice(0, 2), 10);
      return Number.isSafeInteger(paise) && paise <= MAX_PAISE ? paise : null;
    },

    format(paise) {
      const abs = Math.abs(paise);
      const fraction = abs % 100;
      const whole = (abs - fraction) / 100;
      return (paise < 0 ? '−' : '') + '₹' + whole.toLocaleString('en-IN') +
        (fraction ? '.' + String(fraction).padStart(2, '0') : '');
    },

    toInput(paise) {
      const fraction = paise % 100;
      return String((paise - fraction) / 100) + (fraction ? '.' + String(fraction).padStart(2, '0') : '');
    }
  };
})(window.MT);
