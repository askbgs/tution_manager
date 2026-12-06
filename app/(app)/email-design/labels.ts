export const editorLabels = (t: (s: string) => string) => ({
  name: t('Template name'), html: 'HTML', start: t('Start from a ready-made design'), pick: t('Choose… (replaces the HTML)'), preview: t('Preview'),
  words: t('Words you can use'), use: t('Use this design for emails to parents'), save: t('Save template'), saving: t('Saving…'), phone: t('Phone'), desktop: t('Computer'),
  needBody: t('Add {{body}} where the message should go.'), unknown: t('{word} is not a known word. Check the spelling, or use one of the words below.'),
});
