import React, { useState, useEffect } from 'react';
import { File, FileSignature, Key, Download, ChevronLeft, ChevronRight } from 'lucide-react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

export default function App() {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [p12File, setP12File] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [numPages, setNumPages] = useState<number>(1);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [pageSize, setPageSize] = useState({ width: 0, height: 0, originalWidth: 0, originalHeight: 0 });
  const [boxPos, setBoxPos] = useState({ x: 50, y: 50 });
  const boxSize = { width: 180, height: 50 };
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  const [activeTab, setActiveTab] = useState<'firmar' | 'validarPDF' | 'validar'>('firmar');
  const [validationResult, setValidationResult] = useState<any>(null);

  // For verifying PDF
  const [verifyPdfFile, setVerifyPdfFile] = useState<File | null>(null);
  const [verifyingPdf, setVerifyingPdf] = useState(false);
  const [verifyResult, setVerifyResult] = useState<any>(null);

  const handleVerifyPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyPdfFile) {
      setError('Por favor, selecciona un PDF firmado.');
      return;
    }
    
    setVerifyingPdf(true);
    setError(null);
    setVerifyResult(null);

    const formData = new FormData();
    formData.append('pdf', verifyPdfFile);

    try {
      const response = await fetch('/api/verify-pdf', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Error al validar el PDF.');
      }

      setVerifyResult(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setVerifyingPdf(false);
    }
  };

  useEffect(() => {
    if (pdfFile) {
      const url = URL.createObjectURL(pdfFile);
      setPdfUrl(url);
      setPageNumber(1);
      return () => URL.revokeObjectURL(url);
    } else {
      setPdfUrl(null);
    }
  }, [pdfFile]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    setDragOffset({
      x: e.clientX - boxPos.x,
      y: e.clientY - boxPos.y,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    let newX = e.clientX - dragOffset.x;
    let newY = e.clientY - dragOffset.y;

    if (newX < 0) newX = 0;
    if (newX > pageSize.width - boxSize.width) newX = pageSize.width - boxSize.width;
    if (newY < 0) newY = 0;
    if (newY > pageSize.height - boxSize.height) newY = pageSize.height - boxSize.height;

    setBoxPos({ x: newX, y: newY });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleSign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile || !p12File || !password) {
      setError('Por favor, completa todos los campos.');
      return;
    }

    setIsLoading(true);
    setError(null);

    const formData = new FormData();
    formData.append('pdf', pdfFile);
    formData.append('p12', p12File);
    formData.append('password', password);

    // Calculate PDF coordinates for the signature placeholder
    if (pageSize.width > 0 && pageSize.originalWidth > 0) {
      const llx = (boxPos.x / pageSize.width) * pageSize.originalWidth;
      const lly = ((pageSize.height - boxPos.y - boxSize.height) / pageSize.height) * pageSize.originalHeight;
      const urx = ((boxPos.x + boxSize.width) / pageSize.width) * pageSize.originalWidth;
      const ury = ((pageSize.height - boxPos.y) / pageSize.height) * pageSize.originalHeight;
      formData.append('widgetRect', `${llx},${lly},${urx},${ury}`);
      formData.append('pageIndex', (pageNumber - 1).toString());
    }

    try {
      const response = await fetch('/api/sign-pdf', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Error al firmar el documento.');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Signed_${pdfFile.name}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();
      
      alert(
        "¡Documento firmado con éxito!\n\n" +
        "SOBRE LA VALIDACIÓN EN ADOBE ACROBAT:\n" +
        "Te aparecerá 'Al menos una firma presenta problemas' o 'Identidad del firmante no válida'. Esto NO significa que la firma esté mal hecha. " +
        "Ocurre porque Adobe no incluye por defecto los certificados raíz ecuatorianos (Banco Central/Entidad de Certificación) en su lista global AATL.\n\n" +
        "✅ Abre el PDF en FirmaEC del MINTEL y notarás que es 100% válida.\n" +
        "✅ Para que salga verde en Adobe: Debes agregar la 'Entidad de Certificacion' a tus certificados de confianza locales en Adobe."
      );
    } catch (err: any) {
      console.error(err);
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!p12File || !password) {
      setError('Por favor, selecciona un certificado y escribe su contraseña.');
      return;
    }
    
    setIsLoading(true);
    setError(null);
    setValidationResult(null);

    const formData = new FormData();
    formData.append('p12', p12File);
    formData.append('password', password);

    try {
      const response = await fetch('/api/validate-p12', {
        method: 'POST',
        body: formData,
      });

      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Error al validar.');
      }

      setValidationResult(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
      <nav className="h-20 border-b border-slate-200 bg-white flex items-center justify-between px-12 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center text-white font-bold">
            S
          </div>
          <span className="font-bold text-xl tracking-tight uppercase">SignSecure</span>
        </div>
        <div className="hidden sm:flex gap-8 text-sm font-medium text-slate-500 uppercase tracking-widest">
          <span className="text-indigo-600 border-b-2 border-indigo-600">Firma Digital</span>
        </div>
        <div className="w-10 h-10 rounded-full bg-slate-200 border border-slate-300"></div>
      </nav>

      <main className="flex-1 flex flex-col lg:flex-row p-6 lg:p-12 gap-8 lg:gap-12">
        {/* Left Column */}
        <div className="w-full lg:w-1/2 flex flex-col gap-8">
          <div className="flex flex-col gap-2">
            <h1 className="text-4xl font-light text-slate-800 leading-tight">
              Certifica tus documentos <br/>
              <span className="font-semibold">con validez legal</span>
            </h1>
            <p className="text-slate-500 max-w-md">Sube tu archivo PDF y ubica la firma digital arrastrando el cuadro de la derecha.</p>
          </div>

          <div className="flex flex-col gap-8">
            <div className="flex bg-slate-100 p-1 rounded-xl mb-2">
              <button
                type="button"
                className={`flex-1 py-2 text-xs md:text-sm font-bold uppercase tracking-widest rounded-lg transition-colors ${
                  activeTab === 'firmar' ? 'bg-white shadow text-indigo-600' : 'text-slate-500 hover:text-slate-700'
                }`}
                onClick={() => {
                  setActiveTab('firmar');
                  setError(null);
                  setValidationResult(null);
                  setVerifyResult(null);
                }}
              >
                Firmar PDF
              </button>
              <button
                type="button"
                className={`flex-1 py-2 text-xs md:text-sm font-bold uppercase tracking-widest rounded-lg transition-colors ${
                  activeTab === 'validarPDF' ? 'bg-white shadow text-indigo-600' : 'text-slate-500 hover:text-slate-700'
                }`}
                onClick={() => {
                  setActiveTab('validarPDF');
                  setError(null);
                  setValidationResult(null);
                  setVerifyResult(null);
                }}
              >
                Validar PDF
              </button>
              <button
                type="button"
                className={`flex-1 py-2 text-xs md:text-sm font-bold uppercase tracking-widest rounded-lg transition-colors ${
                  activeTab === 'validar' ? 'bg-white shadow text-indigo-600' : 'text-slate-500 hover:text-slate-700'
                }`}
                onClick={() => {
                  setActiveTab('validar');
                  setError(null);
                  setValidationResult(null);
                  setVerifyResult(null);
                }}
              >
                Chequear .p12
              </button>
            </div>

            {error && (
              <div className="bg-red-50 text-red-600 p-4 border border-red-100 rounded-xl text-sm font-medium text-center mb-6">
                {error}
              </div>
            )}
            
            {activeTab === 'firmar' && (
              <form className="flex flex-col gap-8" onSubmit={handleSign}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="relative bg-white p-6 border border-slate-200 rounded-xl shadow-sm flex flex-col items-center justify-center text-center gap-4 hover:border-indigo-400 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-transparent">
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-[0]"
                    title="Subir PDF"
                  />
                  <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center">
                    <File className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">Archivo PDF</p>
                    <p className="text-xs text-slate-400 truncate max-w-[150px] mx-auto">
                      {pdfFile ? pdfFile.name : 'Sube tu documento'}
                    </p>
                  </div>
                </div>

              <div className="relative bg-white p-6 border border-slate-200 rounded-xl shadow-sm flex flex-col items-center justify-center text-center gap-4 hover:border-indigo-400 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-transparent">
                <input
                  type="file"
                  accept=".p12,.pfx"
                  onChange={(e) => setP12File(e.target.files?.[0] || null)}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-[0]"
                  title="Subir certificado"
                />
                <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center">
                  <Key className="w-6 h-6" />
                </div>
                <div>
                  <p className="font-semibold text-sm">Certificado .P12</p>
                  <p className="text-xs text-slate-400 truncate max-w-[150px] mx-auto">
                    {p12File ? p12File.name : 'Seleccionar archivo'}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white p-8 border border-slate-200 rounded-xl shadow-sm flex flex-col gap-6">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-slate-400 tracking-widest block">
                  Contraseña del Certificado
                </label>
                <div className="relative">
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full p-3 pl-10 border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow"
                  />
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <Key className="h-5 w-5 text-slate-400" />
                  </div>
                </div>
              </div>
              
              <button
                type="submit"
                disabled={isLoading || !pdfFile || !p12File || !password}
                className={`w-full py-4 font-bold rounded-lg shadow-lg uppercase tracking-widest text-sm mt-2 transition-all flex items-center justify-center
                  ${isLoading || !pdfFile || !p12File || !password
                    ? 'bg-indigo-300 text-indigo-50 shadow-none cursor-not-allowed'
                    : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-200 hover:shadow-xl'
                  }`}
              >
                {isLoading ? (
                  <>
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Firmando...
                  </>
                ) : (
                  <>
                    Firmar y Descargar
                  </>
                )}
              </button>
            </div>
            
            <div className="bg-blue-50 border border-blue-100 p-4 rounded-xl text-xs text-blue-800 flex flex-col gap-2 mt-4 leading-relaxed">
              <strong className="text-blue-900">Sobre la Validación del PDF:</strong>
              <p>✔ El documento será válido matemáticamente y verificable 100% en la <a href="https://www.firmaelectronica.gob.ec/firmaec.html" target="_blank" rel="noopener noreferrer" className="font-bold underline">aplicación oficial FirmaEC</a>.</p>
              <p>ℹ️ Si lo abres en <b>Adobe Acrobat</b>, te aparecerá "La identidad del firmante no es válida". No te asustes, significa que Adobe no trae instalados de fábrica los certificados raíz de Ecuador (ej. Banco Central/Security Data). Tienes que <a href="https://www.bce.fin.ec/index.php/informacion-firma-electronica" target="_blank" rel="noopener noreferrer" className="underline">configurar adobe</a> o usar FirmaEC.</p>
            </div>
            </form>
            )}

            {activeTab === 'validarPDF' && (
              <form className="flex flex-col gap-8" onSubmit={handleVerifyPdf}>
                <div className="relative bg-white p-6 md:p-12 border-2 border-dashed border-indigo-200 rounded-2xl flex flex-col items-center justify-center text-center gap-4 hover:bg-indigo-50/50 transition-colors">
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => setVerifyPdfFile(e.target.files?.[0] || null)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-[0]"
                    title="Subir PDF a verificar"
                  />
                  <div className="w-16 h-16 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center">
                    <File className="w-8 h-8" />
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-slate-800">Sube el documento PDF a validar</h3>
                    <p className="text-slate-500 text-sm mt-1">Verificaremos si la firma electrónica es original y no ha sido alterada.</p>
                  </div>
                  {verifyPdfFile && (
                    <div className="mt-4 px-4 py-2 bg-white shadow-sm border border-slate-200 rounded-lg text-sm font-medium text-slate-700 flex items-center gap-2">
                      <File className="w-4 h-4 text-indigo-500" />
                      {verifyPdfFile.name}
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={verifyingPdf || !verifyPdfFile}
                  className={`w-full py-4 font-bold rounded-lg shadow-lg uppercase tracking-widest text-sm transition-all flex items-center justify-center
                    ${verifyingPdf || !verifyPdfFile
                      ? 'bg-slate-300 text-slate-50 shadow-none cursor-not-allowed'
                      : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-200 hover:shadow-xl'
                    }`}
                >
                  {verifyingPdf ? 'Validando...' : 'Validar Documento'}
                </button>

                {verifyResult && (
                  <div className={`p-6 rounded-xl border flex flex-col gap-5 ${verifyResult.error ? 'bg-red-50 border-red-200 text-red-900' : (verifyResult.isExpired ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900')}`}>
                    <div className="flex flex-col gap-1 text-center">
                      <h3 className="font-bold text-xl mb-1">
                        {verifyResult.error ? '❌ Firma no válida o alterada' : (verifyResult.isExpired ? '⚠️ Firma válida pero Certificado Expirado' : '✅ Firma Electrónica Válida')}
                      </h3>
                      {!verifyResult.error && (
                        <p className={`font-semibold text-sm mx-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full ${verifyResult.isReliable ? 'bg-emerald-100/80 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                          {verifyResult.isReliable ? (
                            <><span>🛡️</span> Es fiable: Emitida por una Autoridad de Certificación autorizada (ARCOTEL).</>
                          ) : (
                            <><span>⚠️</span> Precaución: Emisor no reconocido en la lista de confianza de Ecuador.</>
                          )}
                        </p>
                      )}
                    </div>
                    {!verifyResult.error && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-y-6 gap-x-4 text-sm bg-white/50 p-4 rounded-lg">
                        <div className="col-span-1 md:col-span-2">
                          <strong className="block opacity-75 text-[10px] uppercase tracking-widest mb-1 text-slate-500">Firmado por (Sujeto)</strong>
                          <span className="font-medium text-base">{verifyResult.subject}</span>
                        </div>
                        <div className="col-span-1 md:col-span-2">
                          <strong className="block opacity-75 text-[10px] uppercase tracking-widest mb-1 text-slate-500">Autoridad Emisora</strong>
                          <span className="font-medium">{verifyResult.issuer}</span>
                        </div>
                        <div>
                          <strong className="block opacity-75 text-[10px] uppercase tracking-widest mb-1 text-slate-500">Vigencia Desde</strong>
                          <span className="font-mono text-xs bg-white px-2 py-1 rounded shadow-sm border border-slate-100">{new Date(verifyResult.validFrom).toLocaleString()}</span>
                        </div>
                        <div>
                          <strong className="block opacity-75 text-[10px] uppercase tracking-widest mb-1 text-slate-500">Vigencia Hasta</strong>
                          <span className="font-mono text-xs bg-white px-2 py-1 rounded shadow-sm border border-slate-100">{new Date(verifyResult.validTo).toLocaleString()}</span>
                        </div>
                      </div>
                    )}
                    {verifyResult.error && (
                      <p className="text-sm bg-white p-3 rounded-lg border border-red-100 text-red-700 font-medium">Motivo: {verifyResult.error}</p>
                    )}
                  </div>
                )}
              </form>
            )}

            {activeTab === 'validar' && (
              <form className="flex flex-col gap-8" onSubmit={handleValidate}>
                <div className="relative bg-white p-6 border border-slate-200 rounded-xl shadow-sm flex flex-col items-center justify-center text-center gap-4 hover:border-indigo-400 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-indigo-500 focus-within:border-transparent">
                  <input
                    type="file"
                    accept=".p12,.pfx"
                    onChange={(e) => setP12File(e.target.files?.[0] || null)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-[0]"
                    title="Subir certificado"
                  />
                  <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center">
                    <Key className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">Certificado .P12</p>
                    <p className="text-xs text-slate-400 truncate max-w-[150px] mx-auto">
                      {p12File ? p12File.name : 'Seleccionar archivo'}
                    </p>
                  </div>
                </div>

                <div className="bg-white p-8 border border-slate-200 rounded-xl shadow-sm flex flex-col gap-6">
                  <div className="space-y-2">
                    <label className="text-xs font-bold uppercase text-slate-400 tracking-widest block">
                      Contraseña del Certificado
                    </label>
                    <div className="relative">
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full p-3 pl-10 border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow"
                      />
                      <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <Key className="h-5 w-5 text-slate-400" />
                      </div>
                    </div>
                  </div>
                  
                  <button
                    type="submit"
                    disabled={isLoading || !p12File || !password}
                    className={`w-full py-4 font-bold rounded-lg shadow-lg uppercase tracking-widest text-sm mt-2 transition-all flex items-center justify-center
                      ${isLoading || !p12File || !password
                        ? 'bg-indigo-300 text-indigo-50 shadow-none cursor-not-allowed'
                        : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-200 hover:shadow-xl'
                      }`}
                  >
                    {isLoading ? 'Validando...' : 'Validar Certificado'}
                  </button>
                </div>

                {validationResult && (
                  <div className={`p-6 rounded-xl border flex flex-col gap-5 ${validationResult.isExpired ? 'bg-red-50 border-red-200 text-red-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'}`}>
                    <div className="flex flex-col gap-1 text-center">
                      <h3 className="font-bold text-xl mb-1">
                        {validationResult.isExpired ? '❌ Certificado Expirado' : '✅ Certificado Válido'}
                      </h3>
                      {!validationResult.isExpired && (
                        <p className={`font-semibold text-sm mx-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full ${validationResult.isReliable ? 'bg-emerald-100/80 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                          {validationResult.isReliable ? (
                            <><span>🛡️</span> Es fiable: Emitido por una entidad autorizada en Ecuador.</>
                          ) : (
                            <><span>⚠️</span> Precaución: Emisor no reconocido en la lista de confianza (ARCOTEL).</>
                          )}
                        </p>
                      )}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-y-6 gap-x-4 text-sm bg-white/50 p-4 rounded-lg">
                      <div className="col-span-1 md:col-span-2">
                        <strong className="block opacity-75 text-[10px] uppercase tracking-widest mb-1 text-slate-500">Titular (Sujeto)</strong>
                        <span className="font-medium text-base">{validationResult.subject}</span>
                      </div>
                      <div className="col-span-1 md:col-span-2">
                        <strong className="block opacity-75 text-[10px] uppercase tracking-widest mb-1 text-slate-500">Emisor (Autoridad)</strong>
                        <span className="font-medium">{validationResult.issuer}</span>
                      </div>
                      <div>
                        <strong className="block opacity-75 text-[10px] uppercase tracking-widest mb-1 text-slate-500">Válido Desde</strong>
                        <span className="font-mono text-xs bg-white px-2 py-1 rounded shadow-sm border border-slate-100">{new Date(validationResult.validFrom).toLocaleString()}</span>
                      </div>
                      <div>
                        <strong className="block opacity-75 text-[10px] uppercase tracking-widest mb-1 text-slate-500">Válido Hasta</strong>
                        <span className="font-mono text-xs bg-white px-2 py-1 rounded shadow-sm border border-slate-100">{new Date(validationResult.validTo).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>

        {/* Right Column: PDF Preview / Document Workspace */}
        <div className="hidden lg:flex w-1/2 flex-col">
          <div className="bg-slate-200 w-full h-full rounded-2xl border-4 border-white shadow-xl flex flex-col overflow-hidden relative">
            <div className="h-12 bg-slate-100 border-b border-slate-300 flex items-center justify-center gap-6 shrink-0 z-10 px-4">
              {pdfUrl && (
                <>
                  <button 
                    disabled={pageNumber <= 1}
                    onClick={() => setPageNumber(p => p - 1)}
                    className="w-8 h-8 rounded hover:bg-slate-200 flex items-center justify-center cursor-pointer text-slate-400 disabled:opacity-50"
                  >
                    <ChevronLeft className="w-5 h-5"/>
                  </button>
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">Página {pageNumber} de {numPages}</span>
                  <button 
                    disabled={pageNumber >= numPages}
                    onClick={() => setPageNumber(p => p + 1)}
                    className="w-8 h-8 rounded hover:bg-slate-200 flex items-center justify-center cursor-pointer text-slate-400 disabled:opacity-50"
                  >
                    <ChevronRight className="w-5 h-5"/>
                  </button>
                </>
              )}
              {!pdfUrl && <span className="text-xs font-bold text-slate-500 uppercase tracking-widest">Vista Previa</span>}
            </div>
            
            <div 
              className="flex-1 bg-slate-300 flex items-center justify-center p-8 overflow-y-auto"
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              {pdfUrl ? (
                <div style={{ position: 'relative', display: 'inline-block' }} className="shadow-2xl bg-white">
                  <Document
                    file={pdfUrl}
                    onLoadSuccess={({ numPages }) => setNumPages(numPages)}
                  >
                    <Page 
                      pageNumber={pageNumber} 
                      width={380}
                      renderTextLayer={false}
                      renderAnnotationLayer={false}
                      onLoadSuccess={(page: any) => {
                        setPageSize({
                          width: page.width || 380,
                          height: page.height || 490,
                          originalWidth: page.originalWidth || page.view[2],
                          originalHeight: page.originalHeight || page.view[3],
                        });
                        setBoxPos({ x: 50, y: 50 }); // Reset box pos on new document/page load
                      }}
                    />
                  </Document>

                  {/* Draggable Signature Placeholder */}
                  {pageSize.width > 0 && (
                    <div
                      style={{
                        position: 'absolute',
                        top: boxPos.y,
                        left: boxPos.x,
                        width: boxSize.width,
                        height: boxSize.height,
                        cursor: isDragging ? 'grabbing' : 'grab',
                      }}
                      className="border-2 border-dashed border-indigo-600 bg-indigo-100/70 rounded flex flex-col items-center justify-center select-none shadow-lg z-10 transition-shadow"
                      onMouseDown={handleMouseDown}
                    >
                      <span className="text-[10px] uppercase font-bold text-indigo-700 tracking-widest px-2 text-center pointer-events-none leading-tight">
                        Ubicación<br />Firma
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="w-[380px] min-h-[490px] bg-white shadow-2xl p-10 relative flex flex-col">
                  {/* Generic Document Placeholder Template */}
                  <div className="h-4 w-3/4 bg-slate-100 mb-4"></div>
                  <div className="h-4 w-full bg-slate-100 mb-4"></div>
                  <div className="h-4 w-full bg-slate-100 mb-4"></div>
                  <div className="h-4 w-5/6 bg-slate-100 mb-4"></div>
                  <div className="h-4 w-full bg-slate-100 mb-4"></div>
                  <div className="h-4 w-1/2 bg-slate-100 mb-12"></div>
                  
                  <div className="h-4 w-full bg-slate-100 mb-4"></div>
                  <div className="h-4 w-full bg-slate-100 mb-4"></div>
                  <div className="h-4 w-full bg-slate-100 mt-auto"></div>

                  <div className="absolute bottom-10 left-10 w-40 h-20 border-2 border-dashed border-slate-300 bg-slate-50/50 rounded flex flex-col items-center justify-center p-2 text-center">
                    <span className="text-[10px] uppercase font-bold text-slate-400 tracking-widest">Firma digital</span>
                    <div className="w-24 h-px bg-slate-200 mt-2"></div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="h-12 bg-white border-t border-slate-200 flex items-center px-6 lg:px-12 justify-between text-[10px] font-bold text-slate-400 uppercase tracking-widest shrink-0">
        <div className="flex gap-4 sm:gap-6">
          <span>Status: {pdfFile && p12File ? 'Listo' : 'Esperando archivos'}</span>
        </div>
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${pdfFile && p12File && password ? 'bg-emerald-500' : 'bg-amber-400'}`}></div>
          <span className="hidden sm:inline">Conexión Segura</span>
        </div>
      </footer>
    </div>
  );
}
