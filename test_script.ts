import { SignPdf } from '@signpdf/signpdf';
import { P12Signer } from '@signpdf/signer-p12';
import { extractSignature } from '@signpdf/utils';
import { PDFDocument } from 'pdf-lib';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import fs from 'fs';
import path from 'path';

async function main() {
  const p12Buffer = fs.readFileSync(path.join(process.cwd(), 'src/assets/test.p12')).catch(() => fs.readFileSync(path.join(process.cwd(), 'test.p12')).catch(() => null));
  // I need to find a test.p12 or create one
  
}
main();
