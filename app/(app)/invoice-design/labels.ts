export const invoiceLabels = (t: (s: string) => string) => ({
  name: t('Design name'), html: 'HTML', start: t('Start from a ready-made design'), pick: t('Choose… (replaces the HTML)'), preview: t('Preview'),
  words: t('Words you can use'), use: t('Use this design for invoices'), save: t('Save design'), saving: t('Saving…'),
  needPaid: t('Add {{paid}} (the amount paid) somewhere in the design.'), unknown: t('{word} is not a known word. Check the spelling, or use one of the words below.'),
  full: t('Paid in full'), part: t('Part paid'), sections: t('Show only when something is still owed (e.g. the next due date), or only when paid in full'),
});
