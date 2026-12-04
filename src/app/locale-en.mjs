// English texts of the shell, keyed by the Spanish text they replace (see
// i18n.js). `.mjs` so that the page generator, which runs in Node, can import
// this file too (scripts/pages).

export default {
  // ------------------------------------------------------------ index.html
  'Editor de documentos en el navegador': 'Document editor in the browser',
  'Abre, edita y guarda documentos de Word, Excel y PowerPoint en el navegador. Sin instalar nada y sin que tus archivos salgan de tu equipo.':
    'Open, edit and save Word, Excel and PowerPoint documents in the browser. Nothing to install, and your files never leave your device.',
  'Editor de documentos': 'Document editor',
  'Edita documentos en tu navegador': 'Edit documents in your browser',
  'Idioma': 'Language',
  'Empezar': 'Get started',

  'Documento': 'Document',
  'Texto, como en Word': 'Text, as in Word',
  'Hoja de cálculo': 'Spreadsheet',
  'Tablas y fórmulas, como en Excel': 'Tables and formulas, as in Excel',
  'Presentación': 'Presentation',
  'Diapositivas, como en PowerPoint': 'Slides, as in PowerPoint',
  'Abrir un archivo': 'Open a file',
  'o arrástralo hasta aquí': 'or drop it here',
  'Word, Excel y PowerPoint (.docx, .xlsx, .pptx, .doc, .xls, .ppt), OpenDocument (.odt, .ods, .odp), .csv y .txt':
    'Word, Excel and PowerPoint (.docx, .xlsx, .pptx, .doc, .xls, .ppt), OpenDocument (.odt, .ods, .odp), .csv and .txt',

  'Editor basado en': 'Editor based on',
  ', de Ascensio System SIA, en una versión modificada (diciembre de 2026). Software libre con licencia AGPL-3.0. ONLYOFFICE es una marca de Ascensio System SIA; este sitio no está afiliado a esa empresa ni cuenta con su respaldo.':
    ', by Ascensio System SIA, in a modified version (December 2026). Free software under the AGPL-3.0 license. ONLYOFFICE is a trademark of Ascensio System SIA; this site is not affiliated with or endorsed by that company.',
  'Basado en ONLYOFFICE de Ascensio System SIA · versión modificada': 'Based on ONLYOFFICE by Ascensio System SIA · modified version',
  'Ver la licencia de ONLYOFFICE': 'See the ONLYOFFICE license',

  'Cerrar el documento': 'Close the document',
  'Cambios sin guardar': 'Unsaved changes',
  'Guardar': 'Save',
  'Guardar como…': 'Save as…',
  'Descargar PDF': 'Download PDF',

  // Rating card
  'Cerrar': 'Close',
  '¿Qué tal ha ido?': 'How did it go?',
  'Bien': 'Good',
  'Regular': 'So-so',
  'Mal': 'Bad',
  'Opcional': 'Optional',
  'Omitir': 'Skip',
  'Enviar': 'Send',
  'Gracias por contárnoslo.': 'Thanks for telling us.',
  '¿Qué ha fallado?': 'What went wrong?',
  '¿Qué mejorarías?': 'What would you improve?',

  // Problem report
  'Reportar un problema': 'Report a problem',
  '¿Qué ha pasado?': 'What happened?',
  'Al guardar la hoja de cálculo sale un error y no se descarga': 'Saving the spreadsheet shows an error and nothing is downloaded',
  'Adjuntar datos técnicos': 'Attach technical details',
  'Ver qué datos se envían': 'See what is sent',
  'Nunca se envía tu documento ni su nombre.': 'Your document and its name are never sent.',
  'Cancelar': 'Cancel',
  'Cuéntanos qué ha pasado antes de enviarlo.': 'Tell us what happened before sending it.',
  'Enviando…': 'Sending…',
  'No se ha podido enviar. Comprueba la conexión y vuelve a intentarlo.': 'It could not be sent. Check your connection and try again.',
  'Gracias, lo hemos recibido.': 'Thanks, we got it.',

  // ---------------------------------------------------------------- main.js
  'Cambiar a modo claro': 'Switch to light mode',
  'Cambiar a modo oscuro': 'Switch to dark mode',
  '«{name}» tiene cambios sin guardar.': '"{name}" has unsaved changes.',
  '¿Quieres descartarlos?': 'Do you want to discard them?',
  'No sabemos abrir «{name}». Formatos admitidos: {formats}.': 'We cannot open "{name}". Supported formats: {formats}.',
  'Abriendo…': 'Opening…',
  'No se pudo abrir «{name}». {reason}': 'Could not open "{name}". {reason}',
  'Guardando…': 'Saving…',
  'Guardado': 'Saved',
  'No se pudo guardar: {reason}': 'Could not save: {reason}',
  'No se pudo crear el PDF: {reason}': 'Could not create the PDF: {reason}',
  'Cambiando el tema…': 'Switching theme…',
  'No se pudo cambiar el tema: {reason}': 'Could not switch theme: {reason}',

  // ------------------------------------------------- editor and file types
  'No se pudo cargar el editor.': 'The editor could not be loaded.',
  'Formato no admitido: .{format}': 'Unsupported format: .{format}',
  'Error del editor {code}: {description}': 'Editor error {code}: {description}',
  'Guardado sustituido por otro.': 'Save replaced by a newer one.',
  'Yo': 'Me',
  'Este navegador no admite service workers, necesarios para editar sin servidor.':
    'This browser does not support service workers, which are needed to edit without a server.',

  'Documentos': 'Documents',
  'Documento de Word': 'Word document',
  'Libro de Excel': 'Excel workbook',
  'Presentación de PowerPoint': 'PowerPoint presentation',
  'Texto OpenDocument': 'OpenDocument text',
  'Texto enriquecido (RTF)': 'Rich Text Format (RTF)',
  'Hoja de cálculo OpenDocument': 'OpenDocument spreadsheet',
  'Presentación OpenDocument': 'OpenDocument presentation',
  'Documento PDF': 'PDF document',
  'Documento.docx': 'Document.docx',
  'Hoja de cálculo.xlsx': 'Spreadsheet.xlsx',
  'Presentación.pptx': 'Presentation.pptx',
};
