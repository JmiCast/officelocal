// What the API accepts. Everything else is refused, so the tables only ever
// hold what this file describes.

export const USAGE_EVENTS = {
  visit: [''], // the landing page was shown
  new: ['word', 'cell', 'slide'],
  open: ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'doc', 'xls', 'ppt', 'csv', 'txt'],
  save: ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'],
  pdf: ['word', 'cell', 'slide'],
};

export const ERROR_ACTIONS = ['open', 'save', 'pdf', 'theme', 'editor', 'script'];

export const LIMITS = {
  body: 16 * 1024,
  comment: 1000,
  message: 2000,
  context: 4000,
  errorMessage: 500,
  errorDetail: 2000,
};
