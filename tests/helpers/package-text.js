// Minimal zip reader for assertions: the visible text of an OOXML or ODF
// package (docx, xlsx, pptx, odt…), tags stripped. No dependencies.
import { inflateRawSync } from 'node:zlib';

const END_OF_CENTRAL_DIRECTORY = Buffer.from([0x50, 0x4b, 0x05, 0x06]);

export function packageText(buffer) {
  const eocd = buffer.lastIndexOf(END_OF_CENTRAL_DIRECTORY);
  if (eocd < 0) throw new Error('not a zip package');
  const entries = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  let xml = '';

  for (let i = 0; i < entries; i++) {
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeader = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;
    if (!name.endsWith('.xml')) continue;

    const dataStart = localHeader + 30 + buffer.readUInt16LE(localHeader + 26) + buffer.readUInt16LE(localHeader + 28);
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    xml += (method === 0 ? raw : inflateRawSync(raw)).toString('utf8');
  }
  return xml.replace(/<[^>]+>/g, '');
}
