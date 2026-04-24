const forge = require('node-forge');
const fs = require('fs');
const { PDFDocument } = require('pdf-lib');
const { pdflibAddPlaceholder } = require('@signpdf/placeholder-pdf-lib');
const { SignPdf } = require('@signpdf/signpdf');
const { P12Signer } = require('@signpdf/signer-p12');
const { extractSignature } = require('@signpdf/utils');

async function go() {
  const keys = forge.pki.rsa.generateKeyPair(1024);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01';
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 1);
  var attrs = [{name:'commonName',value:'Test'}];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  
  const p12Asn1 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], 'password');
  const p12Der = forge.asn1.toDer(p12Asn1).getBytes();
  const p12Buffer = Buffer.from(p12Der, 'binary');
  
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([500, 500]);
  
  pdflibAddPlaceholder({
    pdfDoc, pdfPage: page, signatureLength: 32768
  });
  let pdfBuffer = Buffer.from(await pdfDoc.save());
  const signer = new P12Signer(p12Buffer, { passphrase: 'password' });
  const signPdf = new SignPdf();
  let signedPdf = await signPdf.sign(pdfBuffer, signer);
  console.log("Signed PDF size:", signedPdf.length);
  
  // NOW SIGN IT AGAIN
  const pdfDoc2 = await PDFDocument.load(signedPdf);
  pdflibAddPlaceholder({
    pdfDoc: pdfDoc2, pdfPage: pdfDoc2.getPages()[0], signatureLength: 32768
  });
  let pdfBuffer2 = Buffer.from(await pdfDoc2.save());
  let signedPdf2 = await signPdf.sign(pdfBuffer2, signer);
  console.log("Double Signed PDF size:", signedPdf2.length);

  try {
    const ext = extractSignature(signedPdf2, 1);
    console.log("Extracted signature 1!");
  } catch(e) {
    console.error("Error extracting 1:", e.message);
  }
}
go().catch(console.error);
