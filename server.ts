import express from 'express';
import multer from 'multer';
import { P12Signer } from '@signpdf/signer-p12';
import { SignPdf } from '@signpdf/signpdf';
import { pdflibAddPlaceholder } from '@signpdf/placeholder-pdf-lib';
import { extractSignature } from '@signpdf/utils';
import { createServer as createViteServer } from 'vite';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import path from 'path';
import QRCode from 'qrcode';
import forge from 'node-forge';

function extractCN(p12Buffer: Buffer, password: string): string {
  try {
    const p12Asn1 = forge.asn1.fromDer(p12Buffer.toString('binary'));
    const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, password);
    const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag];
    if (certBags && certBags.length > 0) {
      const cert = certBags[0].cert;
      const cnAttr = cert.subject.attributes.find((a: any) => a.name === 'commonName' || a.shortName === 'CN');
      if (cnAttr) return cnAttr.value;
    }
  } catch (e) {
    console.error("Error extracting CN", e);
  }
  return "USUARIO DESCONOCIDO";
}

export async function startServer() {
  const app = express();
  const PORT = 3000;

  // Use memory storage for multer
  const storage = multer.memoryStorage();
  const upload = multer({ storage: storage });

  app.post('/api/sign-pdf', upload.fields([{ name: 'pdf', maxCount: 1 }, { name: 'p12', maxCount: 1 }]), async (req: any, res: any) => {
    try {
      const files = req.files as { pdf: Express.Multer.File[], p12: Express.Multer.File[] };
      const password = req.body.password;
      const widgetRectStr = req.body.widgetRect; // e.g. "llx,lly,urx,ury"
      const pageIndex = req.body.pageIndex ? parseInt(req.body.pageIndex, 10) : 0;

      if (!files || !files.pdf || !files.pdf.length || !files.p12 || !files.p12.length) {
         return res.status(400).json({ error: 'Faltan archivos PDF o P12' });
      }
      if (!password) {
         return res.status(400).json({ error: 'Falta la contraseña del certificado' });
      }

      let widgetRect = [0, 0, 0, 0];
      if (widgetRectStr) {
        const parts = widgetRectStr.split(',').map((x: string) => parseFloat(x));
        if (parts.length === 4 && parts.every((n: number) => !isNaN(n))) {
          widgetRect = parts;
        }
      }

      const pdfBuffer = files.pdf[0].buffer;
      const p12Buffer = files.p12[0].buffer;

      // Validate the P12 early
      let signer;
      try {
        signer = new P12Signer(p12Buffer, { passphrase: password });
      } catch (err: any) {
        return res.status(400).json({ error: 'Contraseña incorrecta o certificado inválido' });
      }

      // Add placeholder.
      const pdfDoc = await PDFDocument.load(pdfBuffer);
      const pages = pdfDoc.getPages();
      const targetPage = pages[Math.min(pageIndex, pages.length - 1)] || pages[0];

      const commonName = extractCN(p12Buffer, password);

      // Draw visual signature representation if widgetRect is set (llx lly urx ury)
      if (widgetRect[2] > widgetRect[0] && widgetRect[3] > widgetRect[1]) {
        const width = widgetRect[2] - widgetRect[0];
        const height = widgetRect[3] - widgetRect[1];

        const dateStr = new Date().toLocaleString();

        const qrBuffer = await QRCode.toBuffer(`Firmado electrónicamente por:\n${commonName}\nFecha: ${dateStr}\nValidar con FirmaEC`, {
          type: 'png',
          margin: 0,
          errorCorrectionLevel: 'M'
        });
        const qrImage = await pdfDoc.embedPng(qrBuffer);

        const helveticaFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

        const boxX = widgetRect[0];
        const boxY = widgetRect[1];

        // QR Code geometry
        const qrSize = Math.min(height * 0.9, 60);
        const padding = (height - qrSize) / 2;

        targetPage.drawImage(qrImage, {
          x: boxX + padding,
          y: boxY + padding,
          width: qrSize,
          height: qrSize,
        });

        const textX = boxX + padding + qrSize + 10;
        const textY = boxY + height - padding - 5; // Start near top

        targetPage.drawText('Firmado electrónicamente por:', {
          x: textX,
          y: textY,
          font: helveticaFont,
          size: 6,
          color: rgb(0, 0, 0),
        });

        targetPage.drawText(commonName.toUpperCase(), {
          x: textX,
          y: textY - 10,
          font: helveticaBold,
          size: 8,
          color: rgb(0, 0, 0),
        });

        targetPage.drawText('Validar únicamente con FirmaEC', {
          x: textX,
          y: textY - 20,
          font: helveticaFont,
          size: 5,
          color: rgb(0.4, 0.4, 0.4),
        });
      }

      pdflibAddPlaceholder({
        pdfDoc: pdfDoc,
        pdfPage: targetPage,
        reason: 'Firmado electrónicamente',
        contactInfo: 'Aplicación de firma',
        name: commonName.toUpperCase(),
        location: 'Ecuador',
        subFilter: 'ETSI.CAdES.detached',
        signatureLength: 32768, // P12 signatures can be large, allocate enough space
        widgetRect: widgetRect as [number, number, number, number],
      });

      const pdfBytesWithPlaceholder = await pdfDoc.save({ useObjectStreams: false });
      const pdfBufferWithPlaceholder = Buffer.from(pdfBytesWithPlaceholder);

      // Execute signing using signpdf
      const signPdf = new SignPdf();
      let signedPdf;
      try {
        signedPdf = await signPdf.sign(pdfBufferWithPlaceholder, signer);
      } catch (err: any) {
        console.error("Signing error:", err);
        return res.status(400).json({ error: 'Fallo al firmar. Verifica tu certificado o contraseña.' });
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="signed_${files.pdf[0].originalname}"`);
      res.send(Buffer.from(signedPdf));
    } catch (error: any) {
      console.error('Error signing PDF:', error);
      res.status(500).json({ error: error.message || 'Error al firmar el PDF' });
    }
  });

  app.post('/api/validate-p12', upload.fields([{ name: 'p12', maxCount: 1 }]), async (req: any, res: any) => {
    try {
      const files = req.files as { p12: Express.Multer.File[] };
      const password = req.body.password;

      if (!files || !files.p12 || !files.p12.length) {
         return res.status(400).json({ error: 'Falta el archivo P12' });
      }
      if (!password) {
         return res.status(400).json({ error: 'Falta la contraseña del certificado' });
      }

      const p12Buffer = files.p12[0].buffer;

      // Extract using node-forge
      const p12Asn1 = forge.asn1.fromDer(p12Buffer.toString('binary'));
      const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, password);
      const certBags = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag];
      
      if (!certBags || certBags.length === 0) {
        return res.status(400).json({ error: 'El archivo P12 no contiene un certificado válido' });
      }

      const cert = certBags[0].cert;

      const getAttr = (attributes: any[], name: string, shortName: string) => {
        const attr = attributes.find((a: any) => a.name === name || a.shortName === shortName);
        return attr ? attr.value : '';
      };

      const subjectCN = getAttr(cert.subject.attributes, 'commonName', 'CN');
      const issuerCN = getAttr(cert.issuer.attributes, 'commonName', 'CN');
      const issuerO = getAttr(cert.issuer.attributes, 'organizationName', 'O');
      const issuerOU = getAttr(cert.issuer.attributes, 'organizationalUnitName', 'OU');
      
      const validFrom = cert.validity.notBefore;
      const validTo = cert.validity.notAfter;
      
      const isExpired = new Date() > validTo;
      
      const issuerInfo = `${issuerCN} ${issuerO} ${issuerOU}`.toUpperCase();
      
      const trustedCAs = [
        'BANCO CENTRAL',
        'SECURITY DATA',
        'CONSEJO DE LA JUDICATURA',
        'ANF ',
        'UANATACA',
        'ECLIPSOFT',
        'DATIL'
      ];
      
      const isReliable = trustedCAs.some(ca => issuerInfo.includes(ca));

      res.json({
        valid: true,
        subject: subjectCN,
        issuer: issuerCN || issuerO,
        validFrom: validFrom,
        validTo: validTo,
        isExpired: isExpired,
        isReliable: isReliable,
        message: isExpired ? "El certificado ha expirado." : "Certificado válido y contraseña correcta."
      });
    } catch (error: any) {
      console.error('Error validating P12:', error);
      res.status(400).json({ error: 'Contraseña incorrecta o archivo P12 inválido', details: error.message });
    }
  });

function extractLastSignature(pdf: Buffer) {
  let byteRangePos = pdf.lastIndexOf('/ByteRange [');
  if (byteRangePos === -1) {
    throw new Error('Failed to locate ByteRange.');
  }

  const byteRangeEnd = pdf.indexOf(']', byteRangePos);
  if (byteRangeEnd === -1) {
    throw new Error('Failed to locate the end of the ByteRange.');
  }

  const byteRange = pdf.subarray(byteRangePos, byteRangeEnd + 1).toString();
  const matches = /\/ByteRange \[(\d+) +(\d+) +(\d+) +(\d+) *\]/.exec(byteRange);
  if (matches === null) {
    throw new Error('Failed to parse the ByteRange.');
  }

  const ByteRange = matches.slice(1).map(Number);
  const signatureHex = pdf.subarray(ByteRange[0] + ByteRange[1] + 1, ByteRange[2]).toString('binary').replace(/(?:00|>|<)+$/g, '').replace(/^</, '');
  const signature = Buffer.from(signatureHex, 'hex').toString('binary');
  
  return { signature };
}

  app.post('/api/verify-pdf', upload.fields([{ name: 'pdf', maxCount: 1 }]), async (req: any, res: any) => {
    try {
      const files = req.files as { pdf: Express.Multer.File[] };
      if (!files || !files.pdf || !files.pdf.length) {
         return res.status(400).json({ error: 'Falta el archivo PDF' });
      }

      const pdfBuffer = files.pdf[0].buffer;
      
      // Try to extract signature
      let ext;
      try {
        ext = extractLastSignature(pdfBuffer);
      } catch (err: any) {
        console.error("extractSignature error:", err);
        return res.status(400).json({ error: 'El archivo no contiene una firma electrónica válida o está corrupto. Detalles: ' + err.message });
      }

      const p7Asn1 = forge.asn1.fromDer(ext.signature);
      const msg = forge.pkcs7.messageFromAsn1(p7Asn1);
      
      const certs = msg.certificates || [];
      if (certs.length === 0) {
         return res.status(400).json({ error: 'No se encontraron certificados en la firma.' });
      }
      
      // The first cert is usually the signer's certificate in standard PKCS7, but sometimes it depends.
      // We will look for the one matching the SignerInfo if possible, or just return the first one.
      const cert = certs[0];
      
      const getAttr = (attributes: any[], name: string, shortName: string) => {
        const attr = attributes.find((a: any) => a.name === name || a.shortName === shortName);
        return attr ? attr.value : '';
      };

      const subjectCN = getAttr(cert.subject.attributes, 'commonName', 'CN');
      const issuerCN = getAttr(cert.issuer.attributes, 'commonName', 'CN');
      const issuerO = getAttr(cert.issuer.attributes, 'organizationName', 'O');
      const issuerOU = getAttr(cert.issuer.attributes, 'organizationalUnitName', 'OU');
      
      const validFrom = cert.validity.notBefore;
      const validTo = cert.validity.notAfter;
      
      const isExpired = new Date() > validTo;
      
      const issuerInfo = `${issuerCN} ${issuerO} ${issuerOU}`.toUpperCase();
      
      const trustedCAs = [
        'BANCO CENTRAL',
        'SECURITY DATA',
        'CONSEJO DE LA JUDICATURA',
        'ANF ',
        'UANATACA',
        'ECLIPSOFT',
        'DATIL'
      ];
      
      const isReliable = trustedCAs.some(ca => issuerInfo.includes(ca));

      res.json({
        valid: true,
        subject: subjectCN,
        issuer: issuerCN || issuerO,
        validFrom: validFrom,
        validTo: validTo,
        isExpired: isExpired,
        isReliable: isReliable,
        message: "Firma detectada."
      });
    } catch (error: any) {
      console.error('Error verifying PDF:', error);
      res.status(500).json({ error: 'Error al verificar el PDF', details: error.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
