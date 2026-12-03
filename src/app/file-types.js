// What we can open, which editor handles it and what it is saved as.

import { locale, t } from './i18n.js';

// `saveAs` is set for formats x2t reads but cannot write (or that would lose
// content): those documents are saved in the modern equivalent.
//
// TODO(phase 3): our x2t build has no ICU. Until it does, txt and csv cannot be
// written without losing characters, and rtf is not offered at all: files from
// Word, which escape accented letters as 8-bit codes, open with them missing.
const FILE_TYPES = {
  docx: { editor: 'word' },
  doc: { editor: 'word', saveAs: 'docx' },
  odt: { editor: 'word' },
  txt: { editor: 'word', saveAs: 'docx' },
  dotx: { editor: 'word', saveAs: 'docx' },
  ott: { editor: 'word', saveAs: 'odt' },

  xlsx: { editor: 'cell' },
  xls: { editor: 'cell', saveAs: 'xlsx' },
  ods: { editor: 'cell' },
  csv: { editor: 'cell', saveAs: 'xlsx' },
  xltx: { editor: 'cell', saveAs: 'xlsx' },
  ots: { editor: 'cell', saveAs: 'ods' },

  pptx: { editor: 'slide' },
  ppt: { editor: 'slide', saveAs: 'pptx' },
  odp: { editor: 'slide' },
  ppsx: { editor: 'slide', saveAs: 'pptx' },
  potx: { editor: 'slide', saveAs: 'pptx' },
  otp: { editor: 'slide', saveAs: 'odp' },
};

export const extensionOf = (fileName) => fileName.split('.').pop().toLowerCase();

/** 'word' | 'cell' | 'slide' | undefined */
export const editorFor = (fileType) => FILE_TYPES[fileType]?.editor;

/** The format a document opened as `fileType` is written in. */
export const saveTypeFor = (fileType) => FILE_TYPES[fileType]?.saveAs ?? fileType;

/** For <input accept> and file pickers. */
export const OPENABLE_EXTENSIONS = Object.keys(FILE_TYPES).map((ext) => `.${ext}`);

export const replaceExtension = (fileName, ext) => fileName.replace(/\.[^.]+$/, '') + `.${ext}`;

// The formats we write, as the save dialog and downloads describe them.
const WRITTEN_FORMATS = {
  docx: { description: t('Documento de Word'), mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  xlsx: { description: t('Libro de Excel'), mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  pptx: { description: t('Presentación de PowerPoint'), mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  odt: { description: t('Texto OpenDocument'), mime: 'application/vnd.oasis.opendocument.text' },
  ods: { description: t('Hoja de cálculo OpenDocument'), mime: 'application/vnd.oasis.opendocument.spreadsheet' },
  odp: { description: t('Presentación OpenDocument'), mime: 'application/vnd.oasis.opendocument.presentation' },
  pdf: { description: t('Documento PDF'), mime: 'application/pdf' },
};

/** @returns {{ description: string, mime: string, extension: string }} */
export const writtenFormat = (ext) => ({ ...WRITTEN_FORMATS[ext], extension: ext });

// Blank documents shipped with ONLYOFFICE (document-templates/new/<locale>/).
// Both locales must be in deploy/dist-filter.txt.
export const NEW_DOCUMENTS_LOCALE = { es: 'es-ES', en: 'en-US' }[locale];
export const NEW_DOCUMENTS = {
  word: { template: 'new.docx', name: t('Documento.docx') },
  cell: { template: 'new.xlsx', name: t('Hoja de cálculo.xlsx') },
  slide: { template: 'new.pptx', name: t('Presentación.pptx') },
};
