/**
 * Alex's settings for the shared feedback report button (assets/js/components/feedback-report.js,
 * synced from cursor-sites-shared/feedback/). Loaded before it. Spec:
 * cursor-sites-shared/feedback/FEEDBACK_REPORT.md; plan: docs/plans/feedback-reports.md.
 */
var FeedbackReportConfig = {
  cachePrefix: 'alex-shell-',
  accountEvent: 'alex-account-change',
  ready: function () {
    return typeof AccountSession !== 'undefined' && AccountSession.ready ? AccountSession.ready() : null;
  },
  /** Keep in step with mayReport() in supabase/functions/alex-api/feedback.ts. */
  canReport: function () {
    return typeof AccountSession !== 'undefined' && AccountSession.isAdmin();
  },
  submit: function (payload) {
    return ApiClient.post('submitFeedback', payload);
  },
  /** The Reports page. */
  reportsUrl: function () {
    return AppConfig.pageUrl('feedback.html');
  },
  /** The dialog uses Alex's account dialog, field and button styles. */
  ui: {
    card: 'account-dialog__card feedback-dialog__card',
    head: 'account-dialog__head',
    title: 'account-dialog__title',
    aside: 'account-dialog__aside',
    body: 'account-dialog__body',
    hint: 'account-dialog__hint',
    error: 'account-dialog__error',
    actions: 'account-dialog__actions',
    field: 'field',
    label: 'field__label',
    input: 'field__input',
    button: 'btn',
    primary: 'btn--save',   // Send report changes data: gold (feedback-2026-12-19 item 9)
    quiet: 'btn--quiet',
    small: 'btn--small'
  }
};
