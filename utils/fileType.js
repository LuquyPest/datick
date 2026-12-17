// The real type of a file, from its content (v12, ROADMAP 4.9). Neither the name nor the type sent by
// the browser or the mail program is trusted: « facture.pdf » may hold a program. No dependency: the
// signatures a help desk meets, the inside of ZIP archives (Office, OpenDocument, Java, Android) and
// plain text. Used for the stored type, the preview in the page and the refused types.

const ascii = (b, from, to) => b.toString('latin1', from, to);
const starts = (b, ...bytes) => b.length >= bytes.length && bytes.every((x, i) => b[i] === x);

// Names in a ZIP archive, from its central directory (at the end of the file)
function zipNames(buf, max = 3000) {
  const names = [];
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) return names;
  let p = buf.readUInt32LE(end + 16);
  while (names.length < max && p + 46 <= buf.length && buf.readUInt32LE(p) === 0x02014b50) {
    const n = buf.readUInt16LE(p + 28);
    names.push(buf.toString('utf8', p + 46, p + 46 + n));
    p += 46 + n + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return names;
}

const OPENDOC = { text: ['odt', 'application/vnd.oasis.opendocument.text'], spreadsheet: ['ods', 'application/vnd.oasis.opendocument.spreadsheet'], presentation: ['odp', 'application/vnd.oasis.opendocument.presentation'] };
function zipKind(buf) {
  const names = new Set(zipNames(buf));
  const under = dir => [...names].some(n => n.startsWith(dir));
  if (names.has('[Content_Types].xml')) {
    if (under('word/')) return { ext: 'docx', type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
    if (under('xl/')) return { ext: 'xlsx', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
    if (under('ppt/')) return { ext: 'pptx', type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
  }
  if (names.has('AndroidManifest.xml')) return { ext: 'apk', type: 'application/vnd.android.package-archive' };
  if (names.has('META-INF/MANIFEST.MF')) return { ext: 'jar', type: 'application/java-archive' };
  // OpenDocument and EPUB: a first entry « mimetype », stored as is
  const head = ascii(buf, 30, 130);
  if (head.startsWith('mimetypeapplication/')) {
    const kind = /^mimetypeapplication\/vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)(?![-\w])/.exec(head)?.[1];
    if (kind) return { ext: OPENDOC[kind][0], type: OPENDOC[kind][1] };
    if (head.startsWith('mimetypeapplication/epub+zip')) return { ext: 'epub', type: 'application/epub+zip' };
  }
  return { ext: 'zip', type: 'application/zip' };
}

// Old Office files, Outlook messages and Windows installers share one container (OLE); the installer
// is told by the class of its root entry
const MSI_CLSID = Buffer.from('84100c0000000000c000000000000046', 'hex');
const OLE_TYPES = { doc: 'application/msword', dot: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint', msg: 'application/vnd.ms-outlook' };
function oleKind(buf, nameExt) {
  const sector = buf.length >= 512 ? 1 << Math.min(buf.readUInt16LE(30), 16) : 0;
  const root = sector ? (buf.readUInt32LE(48) + 1) * sector : 0;
  if (root && root + 96 <= buf.length && buf.subarray(root + 80, root + 96).equals(MSI_CLSID)) return { ext: 'msi', type: 'application/x-msi' };
  return OLE_TYPES[nameExt] ? { ext: nameExt, type: OLE_TYPES[nameExt] } : { ext: 'ole', type: 'application/x-ole-storage' };
}

// Readable text: UTF-8 (or UTF-16 with its mark), without a zero byte. → its beginning, or null
function textOf(buf) {
  const head = buf.subarray(0, 65536);
  if (starts(head, 0xff, 0xfe)) return head.toString('utf16le').slice(1);
  if (starts(head, 0xfe, 0xff)) return Buffer.from(head.subarray(0, head.length & ~1)).swap16().toString('utf16le').slice(1);
  if (head.includes(0)) return null;
  // A character may be cut at the end of the part read
  for (let cut = 0; cut <= (buf.length > head.length ? 3 : 0); cut++) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(head.subarray(0, head.length - cut)); } catch { /* next */ }
  }
  // Old one-byte encodings (Windows-1252): text too, unless it holds control characters
  // eslint-disable-next-line no-control-regex
  return /[\x00-\x08\x0e-\x1a\x1c-\x1f]/.test(head.toString('latin1')) ? null : head.toString('latin1');
}
const TEXT_TYPES = { csv: 'text/csv', json: 'application/json', xml: 'application/xml', md: 'text/markdown', ics: 'text/calendar', vcf: 'text/vcard', eml: 'message/rfc822', css: 'text/css', js: 'text/javascript' };
function textKind(text, nameExt) {
  const s = text.slice(0, 4096).replace(/^\s*(?:<\?xml[^>]*\?>|<!--[\s\S]*?-->|\s)*/i, '');
  if (/^(?:<!doctype\s+svg[^>]*>\s*)?<svg[\s>]/i.test(s)) return { ext: 'svg', type: 'image/svg+xml' };
  if (/^(?:<!doctype\s+html|<(?:html|head|body|script|iframe|meta)[\s>])/i.test(s)) return { ext: 'html', type: 'text/html' };
  if (text.startsWith('#!')) return { ext: 'sh', type: 'text/x-shellscript' };
  return { ext: Object.hasOwn(TEXT_TYPES, nameExt) ? nameExt : 'txt', type: TEXT_TYPES[nameExt] || 'text/plain' };
}

const extOf = name => (/\.([a-z0-9]{1,10})$/i.exec(String(name || '').trim()) || [])[1]?.toLowerCase() || '';
const UNKNOWN = { ext: null, type: 'application/octet-stream' };

// → { ext, type } ; ext null when the content is not recognised. The name only tells apart the files
// that share one content (a .csv and a .txt, a .doc and a .xls)
function detect(buf, name = '') {
  if (!Buffer.isBuffer(buf) || !buf.length) return UNKNOWN;
  const nameExt = extOf(name);
  if (starts(buf, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { ext: 'png', type: 'image/png' };
  if (starts(buf, 0xff, 0xd8, 0xff)) return { ext: 'jpg', type: 'image/jpeg' };
  if (/^GIF8[79]a/.test(ascii(buf, 0, 6))) return { ext: 'gif', type: 'image/gif' };
  if (ascii(buf, 0, 4) === 'RIFF') {
    const kind = ascii(buf, 8, 12);
    if (kind === 'WEBP') return { ext: 'webp', type: 'image/webp' };
    if (kind === 'WAVE') return { ext: 'wav', type: 'audio/wav' };
    if (kind === 'AVI ') return { ext: 'avi', type: 'video/x-msvideo' };
  }
  if (ascii(buf, 0, 5) === '%PDF-') return { ext: 'pdf', type: 'application/pdf' };
  if (starts(buf, 0x50, 0x4b, 3, 4) || starts(buf, 0x50, 0x4b, 5, 6)) return zipKind(buf);
  if (starts(buf, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return oleKind(buf, nameExt);
  // Programs
  if (starts(buf, 0x4d, 0x5a) && buf.subarray(0, 1024).includes(0)) return { ext: 'exe', type: 'application/vnd.microsoft.portable-executable' };
  if (starts(buf, 0x7f, 0x45, 0x4c, 0x46)) return { ext: 'elf', type: 'application/x-executable' };
  if ([0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(buf.length >= 4 ? buf.readUInt32BE(0) : 0)) return { ext: 'elf', type: 'application/x-mach-binary' };
  if (starts(buf, 0xca, 0xfe, 0xba, 0xbe)) return { ext: 'jar', type: 'application/java-vm' };
  if (starts(buf, 0x4c, 0, 0, 0, 0x01, 0x14, 0x02, 0)) return { ext: 'lnk', type: 'application/x-ms-shortcut' };
  // Archives
  if (starts(buf, 0x1f, 0x8b)) return { ext: 'gz', type: 'application/gzip' };
  if (starts(buf, 0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c)) return { ext: '7z', type: 'application/x-7z-compressed' };
  if (ascii(buf, 0, 6) === 'Rar!\x1a\x07') return { ext: 'rar', type: 'application/vnd.rar' };
  // Pictures, sound, video
  if (starts(buf, 0x49, 0x49, 0x2a, 0) || starts(buf, 0x4d, 0x4d, 0, 0x2a)) return { ext: 'tiff', type: 'image/tiff' };
  if (ascii(buf, 0, 2) === 'BM' && buf.length >= 26 && buf.readUInt32LE(6) === 0) return { ext: 'bmp', type: 'image/bmp' };
  if (starts(buf, 0, 0, 1, 0) && nameExt === 'ico') return { ext: 'ico', type: 'image/x-icon' };
  if (ascii(buf, 4, 8) === 'ftyp') {
    const brand = ascii(buf, 8, 12);
    if (/^(heic|heix|hevc|mif1|msf1)$/.test(brand)) return { ext: 'heic', type: 'image/heic' };
    if (brand === 'avif') return { ext: 'avif', type: 'image/avif' };
    if (brand === 'qt  ') return { ext: 'mov', type: 'video/quicktime' };
    if (brand.startsWith('M4A')) return { ext: 'm4a', type: 'audio/mp4' };
    return { ext: 'mp4', type: 'video/mp4' };
  }
  if (starts(buf, 0x1a, 0x45, 0xdf, 0xa3)) return { ext: 'webm', type: 'video/webm' };
  if (ascii(buf, 0, 4) === 'OggS') return { ext: 'ogg', type: 'audio/ogg' };
  if (ascii(buf, 0, 3) === 'ID3' || (buf[0] === 0xff && [0xfb, 0xf3, 0xf2].includes(buf[1]))) return { ext: 'mp3', type: 'audio/mpeg' };
  if (ascii(buf, 0, 5) === '{\\rtf') return { ext: 'rtf', type: 'application/rtf' };
  if (buf.subarray(0, 1024).includes('%PDF-')) return { ext: 'pdf', type: 'application/pdf' }; // a few bytes before the mark: still read as a PDF
  const text = textOf(buf);
  return text === null ? UNKNOWN : textKind(text, nameExt);
}

// Extensions under which the same content runs: refusing one of them refuses the content
const FAMILIES = {
  exe: ['exe', 'dll', 'scr', 'com', 'cpl', 'sys'], msi: ['msi'], jar: ['jar', 'class', 'war'], apk: ['apk'], lnk: ['lnk'],
  elf: ['elf', 'exe', 'sh', 'bin', 'run', 'so'], html: ['html', 'htm', 'hta'], svg: ['svg'], sh: ['sh'],
};
const BINARY = new Set(['exe', 'msi', 'jar', 'apk', 'lnk', 'elf']);
// Names that promise something other than text. « .xls » and « .doc » are not there: many business
// programs write HTML under these names
const NOT_TEXT = new Set(['pdf', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'ico', 'heic', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'zip', 'rar', '7z', 'mp3', 'mp4', 'mov', 'wav', 'webm']);

// A refused type under another name: → its extension (« exe »), or null. A web page or a script inside
// a .txt stays allowed: the name does not lie, and nothing is ever run or shown from here.
function hiddenType(buf, name, blocked) {
  const real = detect(buf, name).ext;
  const family = FAMILIES[real];
  if (!family || !family.some(e => blocked.includes(e))) return null;
  if ((real === 'jar' || real === 'apk') && extOf(name) === 'zip') return null; // it is a ZIP: the name does not lie
  return BINARY.has(real) || NOT_TEXT.has(extOf(name)) ? real : null;
}

// A program under the name of a document, a picture or an archive: → its extension, or null. For what
// the staff sends: they choose their files, only a name that lies is refused
const DOCUMENTS = new Set([...NOT_TEXT, 'doc', 'xls', 'ppt', 'rtf', 'txt', 'csv', 'log', 'eml', 'msg']);
const disguisedProgram = (buf, name) => (DOCUMENTS.has(extOf(name)) ? hiddenType(buf, name, [...BINARY]) : null);

// The only images ever shown in a page
const INLINE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const inlineType = buf => { const { type } = detect(buf); return INLINE.has(type) ? type : null; };

module.exports = { detect, hiddenType, disguisedProgram, inlineType, extOf, INLINE };
