import { extractSignature } from '@signpdf/utils';
import forge from 'node-forge';

export const getPdfSignatures = (pdfBuffer: Buffer) => {
  try {
    let signatures = [];
    // A PDF can have multiple signatures, but extractSignature only extracts the last one or you can pass an index.
    // Let's just try 1 for now.
    const ext = extractSignature(pdfBuffer, 1);
    const p7Asn1 = forge.asn1.fromDer(ext.signature);
    const msg = forge.pkcs7.messageFromAsn1(p7Asn1);
    
    // In msg, there's `certificates` array.
    const certs = msg.certificates.map(c => {
      const getAttr = (attributes: any[], name: string, shortName: string) => {
        const attr = attributes.find((a: any) => a.name === name || a.shortName === shortName);
        return attr ? attr.value : '';
      };
      return {
        subjectCN: getAttr(c.subject.attributes, 'commonName', 'CN'),
        issuerCN: getAttr(c.issuer.attributes, 'commonName', 'CN'),
        issuerO: getAttr(c.issuer.attributes, 'organizationName', 'O'),
        validFrom: c.validity.notBefore,
        validTo: c.validity.notAfter,
      };
    });
    return certs;
  } catch (err: any) {
    console.error("verify err", err);
    return [];
  }
}
