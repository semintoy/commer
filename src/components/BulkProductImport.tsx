import React, { useRef, useState } from 'react';
import { readSheet } from 'read-excel-file/browser';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  CATEGORY_TREE,
  IMG_HEPA_FILTER,
  IMG_MOTOR_CARBON,
  IMG_PUMP_HEATER,
  IMG_ROBOT_DOCK,
  IMG_VACUUM_BAGS,
} from '../data/catalogSeed';
import {
  ExtractedProductDraft,
  ProductWithOptionalPrice,
  SaleType,
} from '../types/ecommerce';
import { formatNumber } from '../utils/format';

interface BulkProductImportProps {
  existingProducts: ProductWithOptionalPrice[];
  onApproveImport: (
    drafts: ExtractedProductDraft[]
  ) => Promise<{ importedCount: number; updatedCount: number }>;
}

const IMAGE_OPTIONS = [
  { label: 'HEPA Filtre', url: IMG_HEPA_FILTER },
  { label: 'Süpürge Torbası', url: IMG_VACUUM_BAGS },
  { label: 'Robot Şarj İstasyonu', url: IMG_ROBOT_DOCK },
  { label: 'Motor & Kömür', url: IMG_MOTOR_CARBON },
  { label: 'Pompa & Rezistans', url: IMG_PUMP_HEATER },
];

function guessImageForCategory(category: string, name: string): string {
  const lower = `${category} ${name}`.toLowerCase();
  if (lower.includes('torba') || lower.includes('s-bag')) return IMG_VACUUM_BAGS;
  if (lower.includes('şarj') || lower.includes('sarj') || lower.includes('robot') || lower.includes('dock')) {
    return IMG_ROBOT_DOCK;
  }
  if (lower.includes('filtre') || lower.includes('hepa')) return IMG_HEPA_FILTER;
  if (lower.includes('pompa') || lower.includes('rezistans') || lower.includes('ısıtıcı') || lower.includes('ntc')) {
    return IMG_PUMP_HEATER;
  }
  return IMG_MOTOR_CARBON;
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function parseNumericCell(val: unknown, fallback: number): number {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (typeof val !== 'string') return fallback;
  const cleaned = val
    .replace(/[^\d.,-]/g, '')
    .replace(/\.(?=\d{3}(?:[.,]|$))/g, '')
    .replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

function tryDirectSpreadsheetMapping(
  rows: readonly (readonly unknown[])[],
  existingProducts: ProductWithOptionalPrice[]
): ExtractedProductDraft[] | null {
  if (rows.length < 2) return null;
  const headers = rows[0].map((c) => normalizeHeaderKey(String(c ?? '')));

  const findCol = (aliases: string[]) =>
    headers.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));

  const nameIdx = findCol(['urunadi', 'urun', 'parcaadi', 'aciklama', 'productname', 'name', 'malzeme']);
  if (nameIdx === -1) return null;

  const skuIdx = findCol(['sku', 'stokkodu', 'urunkodu', 'kod', 'code']);
  const techIdx = findCol(['teknikad', 'teknikkod', 'technical', 'modelkodu']);
  const barcodeIdx = findCol(['barkod', 'ean', 'barcode']);
  const brandIdx = findCol(['marka', 'uyumlu', 'brand', 'model']);
  const catIdx = findCol(['kategori', 'anakategori', 'category']);
  const subCatIdx = findCol(['altkategori', 'subcategory', 'grup']);
  const stockIdx = findCol(['stok', 'miktar', 'adet', 'qty', 'quantity']);
  const minQtyIdx = findCol(['minsiparis', 'minadet', 'minorder', 'minimum']);
  const retailIdx = findCol(['perakende', 'satisfiyat', 'retail', 'fiyat', 'birimfiyat']);
  const wholesaleIdx = findCol(['toptan', 'wholesale', 'bayifiyat', 'alisfiyat']);
  const wholesaleMinIdx = findCol(['toptanmin', 'kademe', 'wholesalemin']);
  const unitIdx = findCol(['birim', 'unit']);

  const mapped: ExtractedProductDraft[] = [];

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((cell) => cell === null || String(cell).trim() === '')) continue;
    const rawName = String(row[nameIdx] ?? '').trim();
    if (rawName.length < 2) continue;

    const rawSku = skuIdx >= 0 && row[skuIdx] ? String(row[skuIdx]).trim() : `NVG-XLS-${1000 + r}`;
    const matched = existingProducts.find((p) => p.sku.toLowerCase() === rawSku.toLowerCase());
    const rawCat = catIdx >= 0 && row[catIdx] ? String(row[catIdx]).trim() : '';
    const validCat =
      CATEGORY_TREE.find((c) => c.name.toLowerCase() === rawCat.toLowerCase())?.name ||
      (rawName.toLowerCase().includes('robot')
        ? 'Robot Süpürge Parçaları'
        : rawName.toLowerCase().includes('torba') || rawName.toLowerCase().includes('filtre')
        ? 'Süpürge Yedek Parça'
        : rawName.toLowerCase().includes('rezistans') || rawName.toLowerCase().includes('pompa')
        ? 'Beyaz Eşya Yedek Parça'
        : 'Motor & Elektrik Aksamı');

    const rawSubCat =
      subCatIdx >= 0 && row[subCatIdx]
        ? String(row[subCatIdx]).trim()
        : CATEGORY_TREE.find((c) => c.name === validCat)?.subCategories[0] || 'Genel Yedek Parça';

    const stock = Math.max(1, Math.round(parseNumericCell(stockIdx >= 0 ? row[stockIdx] : 10, 10)));
    const minOrderQty = Math.max(1, Math.round(parseNumericCell(minQtyIdx >= 0 ? row[minQtyIdx] : 1, 1)));
    const wholesalePrice = parseNumericCell(
      wholesaleIdx >= 0 ? row[wholesaleIdx] : retailIdx >= 0 ? row[retailIdx] : 100,
      100
    );
    const retailPrice = parseNumericCell(
      retailIdx >= 0 ? row[retailIdx] : wholesalePrice * 1.3,
      Number((wholesalePrice * 1.3).toFixed(2))
    );
    const wholesaleMinQty = Math.max(
      minOrderQty,
      Math.round(parseNumericCell(wholesaleMinIdx >= 0 ? row[wholesaleMinIdx] : minOrderQty > 1 ? minOrderQty : 10, 10))
    );

    const saleType: SaleType = minOrderQty === 1 ? 'both' : 'wholesale';

    mapped.push({
      tempId: `xls-${Date.now()}-${r}`,
      selected: true,
      sku: rawSku,
      barcode:
        barcodeIdx >= 0 && row[barcodeIdx]
          ? String(row[barcodeIdx]).replace(/[^a-zA-Z0-9_-]/g, '')
          : `8699104${Date.now().toString().slice(-4)}${String(r).padStart(2, '0')}`,
      name: rawName,
      technicalName: techIdx >= 0 && row[techIdx] ? String(row[techIdx]).trim() : rawSku,
      brandCompatibility: brandIdx >= 0 && row[brandIdx] ? String(row[brandIdx]).trim() : 'Üniversal',
      category: validCat,
      subCategory: rawSubCat,
      description: `${rawName} — Excel tablosundan aktarılan stok kalemi.`,
      imageUrl: guessImageForCategory(validCat, rawName),
      stock,
      minOrderQty,
      stepQty: minOrderQty >= 100 ? 25 : minOrderQty >= 50 ? 10 : 1,
      saleType,
      unit: unitIdx >= 0 && row[unitIdx] ? String(row[unitIdx]).trim() : 'adet',
      retailPrice: Math.max(wholesalePrice, retailPrice),
      wholesalePrice,
      wholesaleMinQty,
      sourceNote: `Tablo Satır ${r + 1}`,
      mergeMode: matched ? 'add_stock' : 'new',
      matchedProductId: matched?.id,
    });
  }

  return mapped.length > 0 ? mapped : null;
}

export const BulkProductImport: React.FC<BulkProductImportProps> = ({
  existingProducts,
  onApproveImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [docSummary, setDocSummary] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [drafts, setDrafts] = useState<ExtractedProductDraft[]>([]);
  const [saving, setSaving] = useState(false);

  const downloadCsvTemplate = () => {
    const header = [
      'Stok Kodu',
      'Barkod',
      'Urun Adi',
      'Teknik Kod',
      'Uyumlu Marka Model',
      'Ana Kategori',
      'Alt Kategori',
      'Stok',
      'Min Siparis',
      'Birim',
      'Toptan Fiyat',
      'Perakende Fiyat',
      'Toptan Kademe Adedi',
    ].join(';');

    const rows = [
      'NVG-TB-2050;8699104020505;Rowenta Silence Force Sentetik Toz Torbasi;HYG-PLUS-ZR2005;Rowenta RO64, RO68, RO74;Süpürge Yedek Parça;Toz Torbaları;5000;100;adet;9.50;14.00;100',
      'NVG-RB-2088;8699104020888;Xiaomi Roborock Q Revo Sarj Istasyonu;CDZ-QREVO-20V;Roborock Q Revo, Q Revo S;Robot Süpürge Parçaları;Şarj İstasyonları;35;1;adet;1250.00;1690.00;5',
      'NVG-PM-5190;8699104051905;Beko 35W Bakir Sargili Tahliye Pompasi;PMP-35W-3VIDA-CU;Beko, Arcelik, Altus;Beyaz Eşya Yedek Parça;Tahliye Pompaları;400;1;adet;210.00;295.00;15',
    ];

    const csvContent = `\uFEFF${header}\n${rows.join('\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'nevcanoglu-urun-aktarim-sablonu.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const callServerExtractor = async (bodyPayload: Record<string, unknown>) => {
    const user = auth.currentUser;
    if (!user) throw new Error('Yetkili yönetici oturumu bulunamadı.');
    const token = await user.getIdToken();

    const response = await fetch('/api/admin/extract-document', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(bodyPayload),
    });

    const data = (await response.json()) as {
      error?: string;
      documentSummary?: string;
      items?: Array<{
        sku: string;
        barcode: string;
        name: string;
        technicalName: string;
        brandCompatibility: string;
        category: string;
        subCategory: string;
        description: string;
        stock: number;
        minOrderQty: number;
        stepQty: number;
        saleType: SaleType;
        unit: string;
        wholesalePrice: number;
        retailPrice: number;
        wholesaleMinQty: number;
        sourceNote?: string;
      }>;
    };

    if (!response.ok) {
      throw new Error(data.error || 'Belge işlenemedi.');
    }

    setDocSummary(data.documentSummary || '');
    const nextDrafts: ExtractedProductDraft[] = (data.items || []).map((item, idx) => {
      const matched = existingProducts.find(
        (p) => p.sku.toLowerCase() === item.sku.toLowerCase()
      );
      return {
        tempId: `ext-${Date.now()}-${idx}`,
        selected: true,
        sku: item.sku,
        barcode: item.barcode,
        name: item.name,
        technicalName: item.technicalName,
        brandCompatibility: item.brandCompatibility,
        category: item.category,
        subCategory: item.subCategory,
        description: item.description,
        imageUrl: guessImageForCategory(item.category, item.name),
        stock: item.stock,
        minOrderQty: item.minOrderQty,
        stepQty: item.stepQty,
        saleType: item.saleType,
        unit: item.unit,
        retailPrice: item.retailPrice,
        wholesalePrice: item.wholesalePrice,
        wholesaleMinQty: item.wholesaleMinQty,
        sourceNote: item.sourceNote,
        mergeMode: matched ? 'add_stock' : 'new',
        matchedProductId: matched?.id,
      };
    });

    if (nextDrafts.length === 0) {
      throw new Error('Belgeden ürün satırı çıkarılamadı. Daha net bir görsel, PDF veya tablo yüklemeyi deneyin.');
    }
    setDrafts(nextDrafts);
  };

  const handleFile = async (file: File) => {
    setError('');
    setSuccessMsg('');
    setDocSummary('');
    setProcessing(true);

    try {
      const lowerName = file.name.toLowerCase();

      // 1. Excel (.xlsx)
      if (lowerName.endsWith('.xlsx')) {
        setStatusNote('Excel tablosu okunuyor...');
        const rawRows = await readSheet(file);
        const directMapped = tryDirectSpreadsheetMapping(rawRows, existingProducts);
        if (directMapped) {
          setDocSummary(`${file.name} — ${directMapped.length} satır Excel tablosundan doğrudan okundu.`);
          setDrafts(directMapped);
        } else {
          setStatusNote('Özel sütun yapılı Excel tablosu otomatik çözümleniyor...');
          const textTable = rawRows
            .slice(0, 120)
            .map((r) => r.map((c) => String(c ?? '').trim()).join(' | '))
            .join('\n');
          await callServerExtractor({
            mode: 'spreadsheet_text',
            fileName: file.name,
            rowsText: textTable,
          });
        }
        return;
      }

      // 2. CSV / TSV
      if (lowerName.endsWith('.csv') || lowerName.endsWith('.tsv') || lowerName.endsWith('.txt')) {
        setStatusNote('CSV / metin listesi okunuyor...');
        const text = await file.text();
        const lines = text
          .replace(/^\uFEFF/, '')
          .split(/\r?\n/)
          .filter((l) => l.trim().length > 0);
        const firstLine = lines[0] || '';
        const delimiter = firstLine.includes(';') ? ';' : firstLine.includes('\t') ? '\t' : ',';
        const rows = lines.map((line) => parseCsvLine(line, delimiter));
        const directMapped = tryDirectSpreadsheetMapping(rows, existingProducts);
        if (directMapped) {
          setDocSummary(`${file.name} — ${directMapped.length} satır CSV dosyasından doğrudan okundu.`);
          setDrafts(directMapped);
        } else {
          setStatusNote('Liste sütunları otomatik eşleştiriliyor...');
          await callServerExtractor({
            mode: 'spreadsheet_text',
            fileName: file.name,
            rowsText: lines.slice(0, 120).join('\n'),
          });
        }
        return;
      }

      // 3. Invoice / Receipt Photo or PDF
      const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
      if (!allowedMime.includes(file.type)) {
        throw new Error('Desteklenen formatlar: Excel (.xlsx), CSV, PDF, JPG, PNG veya WebP.');
      }
      if (file.size > 8 * 1024 * 1024) {
        throw new Error('Dosya boyutu 8 MB sınırını aşamaz.');
      }

      setStatusNote('Fatura / fiş üzerindeki ürün kalemleri ve adetler otomatik çıkarılıyor...');
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const commaIdx = result.indexOf(',');
          resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Dosya okunamadı.'));
        reader.readAsDataURL(file);
      });

      await callServerExtractor({
        mode: 'file',
        fileName: file.name,
        mimeType: file.type,
        base64Data,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dosya işlenirken bir hata oluştu.');
    } finally {
      setProcessing(false);
      setStatusNote('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateDraft = (tempId: string, patch: Partial<ExtractedProductDraft>) => {
    setDrafts((prev) =>
      prev.map((row) => (row.tempId === tempId ? { ...row, ...patch } : row))
    );
  };

  const removeDraft = (tempId: string) => {
    setDrafts((prev) => prev.filter((row) => row.tempId !== tempId));
  };

  const addBlankDraftRow = () => {
    const rand = Math.floor(1000 + Math.random() * 8999);
    setDrafts((prev) => [
      ...prev,
      {
        tempId: `manual-${Date.now()}`,
        selected: true,
        sku: `NVG-YP-${rand}`,
        barcode: `869910409${rand}`,
        name: '',
        technicalName: '',
        brandCompatibility: 'Üniversal',
        category: CATEGORY_TREE[0].name,
        subCategory: CATEGORY_TREE[0].subCategories[0],
        description: 'Konteyner stoğu yedek parça.',
        imageUrl: IMG_HEPA_FILTER,
        stock: 100,
        minOrderQty: 1,
        stepQty: 1,
        saleType: 'both',
        unit: 'adet',
        retailPrice: 150,
        wholesalePrice: 110,
        wholesaleMinQty: 10,
        sourceNote: 'Manuel Satır',
        mergeMode: 'new',
      },
    ]);
  };

  const handleApproveAll = async () => {
    setError('');
    setSuccessMsg('');
    const selectedRows = drafts.filter((d) => d.selected);
    if (selectedRows.length === 0) {
      setError('Onaylamak için en az bir satırı işaretleyin.');
      return;
    }
    const invalidRow = selectedRows.find((r) => r.name.trim().length < 3);
    if (invalidRow) {
      setError(`"${invalidRow.sku}" kodlu satırda ürün adı en az 3 karakter olmalıdır.`);
      return;
    }

    setSaving(true);
    try {
      const result = await onApproveImport(drafts);
      setSuccessMsg(
        `Onay tamamlandı: ${result.importedCount} yeni ürün eklendi, ${result.updatedCount} mevcut ürün stoğu/fiyatı güncellendi.`
      );
      setDrafts([]);
      setDocSummary('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ürünler kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const selectedCount = drafts.filter((d) => d.selected).length;
  const totalIncomingUnits = drafts
    .filter((d) => d.selected)
    .reduce((acc, d) => acc + (Number(d.stock) || 0), 0);

  return (
    <div className="space-y-6">
      {/* Upload Dropzone Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#11161F] font-display">
              Excel, Fatura veya Fişten Otomatik Ürün Aktarımı
            </h2>
            <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
              Konteyner çeki listesi, tedarikçi Excel (.xlsx / .csv) tablosu, PDF fatura veya telefonla çekilmiş fiş fotoğrafını yükleyin. Sistem tüm kalemleri otomatik ayıklar; siz fiyatları ve minimum sipariş adetlerini kontrol edip onayladıktan sonra kataloğa aktarılır.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadCsvTemplate}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#11161F] bg-[#F6F7F9] hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Örnek Excel / CSV Şablonu
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) void handleFile(dropped);
          }}
          className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
            dragging
              ? 'border-[#D95D1E] bg-[#D95D1E]/5'
              : 'border-slate-300 bg-[#F6F7F9] hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv,.tsv,.pdf,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
            }}
          />

          {processing ? (
            <div className="py-4 space-y-2.5">
              <Loader2 className="w-8 h-8 text-[#D95D1E] animate-spin mx-auto" />
              <p className="text-sm font-semibold text-[#11161F]">{statusNote || 'Belge analiz ediliyor...'}</p>
              <p className="text-xs text-slate-500">Satırlar kontrol tablosuna aktarılıyor, lütfen bekleyin.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-center gap-4 text-slate-500">
                <FileSpreadsheet className="w-7 h-7 text-emerald-700" />
                <FileText className="w-7 h-7 text-[#D95D1E]" />
                <Upload className="w-7 h-7 text-[#11161F]" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#11161F]">
                  Dosyayı buraya sürükleyin veya bilgisayarınızdan seçin
                </p>
                <p className="text-xs text-slate-500">
                  Excel (.xlsx), CSV · PDF Fatura / İrsaliye · JPG / PNG Fiş Fotoğrafı (Maks. 8 MB)
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-[#11161F] hover:bg-slate-800 rounded-lg transition-colors"
                >
                  Dosya Seç (Excel / PDF / Fotoğraf)
                </button>
                <button
                  type="button"
                  onClick={addBlankDraftRow}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Boş Satır Ekle
                </button>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-4 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2.5 p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}
      </div>

      {/* Review & Approval Staging Table */}
      {drafts.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-[#F6F7F9] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-0.5">
              <h3 className="text-base font-bold text-[#11161F] font-display">
                Kontrol ve Onay Tablosu ({selectedCount} / {drafts.length} kalem seçili)
              </h3>
              <p className="text-xs text-slate-600 tabular-nums">
                {docSummary ? `${docSummary} · ` : ''}
                Onaylandığında toplam <strong className="text-[#11161F]">{formatNumber(totalIncomingUnits)}</strong> birim stok kataloğa işlenecek.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={addBlankDraftRow}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" />
                Satır Ekle
              </button>
              <button
                type="button"
                onClick={() => setDrafts([])}
                className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-rose-700"
              >
                Listeyi Temizle
              </button>
              <button
                type="button"
                disabled={saving || selectedCount === 0}
                onClick={() => void handleApproveAll()}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" />
                {saving
                  ? 'Kataloğa Aktarılıyor...'
                  : `Seçilenleri Onayla ve Aktar (${selectedCount})`}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-3 w-10">
                    <input
                      type="checkbox"
                      checked={selectedCount === drafts.length && drafts.length > 0}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setDrafts((prev) => prev.map((d) => ({ ...d, selected: checked })));
                      }}
                      className="accent-[#D95D1E]"
                      aria-label="Tümünü seç"
                    />
                  </th>
                  <th className="py-3 px-3 font-semibold min-w-[230px]">Ürün Adı &amp; Teknik Kod</th>
                  <th className="py-3 px-3 font-semibold min-w-[140px]">SKU / Barkod</th>
                  <th className="py-3 px-3 font-semibold min-w-[170px]">Kategori &amp; Görsel</th>
                  <th className="py-3 px-3 font-semibold min-w-[155px]">Stok &amp; Min. Adet</th>
                  <th className="py-3 px-3 font-semibold min-w-[175px]">Toptan / Perakende (TL)</th>
                  <th className="py-3 px-3 w-10 text-right">Sil</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {drafts.map((row) => (
                  <tr key={row.tempId} className={row.selected ? 'bg-white' : 'bg-slate-50/70 opacity-60'}>
                    <td className="py-3 px-3 align-top pt-4">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) => updateDraft(row.tempId, { selected: e.target.checked })}
                        className="accent-[#D95D1E]"
                      />
                    </td>

                    <td className="py-3 px-3 align-top space-y-1.5">
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => updateDraft(row.tempId, { name: e.target.value })}
                        placeholder="Ürün adı *"
                        className="w-full px-2.5 py-1.5 font-medium text-[#11161F] border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        value={row.technicalName}
                        onChange={(e) => updateDraft(row.tempId, { technicalName: e.target.value })}
                        placeholder="Teknik kod / ölçü"
                        className="w-full px-2.5 py-1 font-mono text-[11px] text-slate-600 border border-slate-200 rounded-md"
                      />
                      <input
                        type="text"
                        value={row.brandCompatibility}
                        onChange={(e) => updateDraft(row.tempId, { brandCompatibility: e.target.value })}
                        placeholder="Uyumlu marka/modeller"
                        className="w-full px-2.5 py-1 text-[11px] text-slate-600 border border-slate-200 rounded-md"
                      />
                      {row.sourceNote && (
                        <p className="text-[10px] text-slate-500">Kaynak: {row.sourceNote}</p>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top space-y-1.5">
                      <input
                        type="text"
                        value={row.sku}
                        onChange={(e) => updateDraft(row.tempId, { sku: e.target.value })}
                        placeholder="SKU"
                        className="w-full px-2 py-1.5 font-mono text-[11px] border border-slate-300 rounded-md"
                      />
                      <input
                        type="text"
                        value={row.barcode}
                        onChange={(e) => updateDraft(row.tempId, { barcode: e.target.value })}
                        placeholder="Barkod"
                        className="w-full px-2 py-1 font-mono text-[11px] text-slate-600 border border-slate-200 rounded-md"
                      />
                      {row.matchedProductId && (
                        <select
                          value={row.mergeMode}
                          onChange={(e) =>
                            updateDraft(row.tempId, {
                              mergeMode: e.target.value as ExtractedProductDraft['mergeMode'],
                            })
                          }
                          className="w-full px-2 py-1 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md"
                        >
                          <option value="add_stock">Mevcut SKU: Stoğa Ekle</option>
                          <option value="overwrite">Mevcut SKU: Üzerine Yaz</option>
                          <option value="new">Yeni SKU Olarak Aç</option>
                        </select>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top space-y-1.5">
                      <select
                        value={row.category}
                        onChange={(e) => {
                          const nextCat = e.target.value;
                          const branch = CATEGORY_TREE.find((c) => c.name === nextCat);
                          updateDraft(row.tempId, {
                            category: nextCat,
                            subCategory: branch ? branch.subCategories[0] : row.subCategory,
                          });
                        }}
                        className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-md text-[11px]"
                      >
                        {CATEGORY_TREE.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={row.subCategory}
                        onChange={(e) => updateDraft(row.tempId, { subCategory: e.target.value })}
                        className="w-full px-2 py-1 text-[11px] border border-slate-200 rounded-md"
                      />
                      <select
                        value={row.imageUrl}
                        onChange={(e) => updateDraft(row.tempId, { imageUrl: e.target.value })}
                        className="w-full px-2 py-1 bg-white border border-slate-200 rounded-md text-[11px]"
                      >
                        {IMAGE_OPTIONS.map((opt) => (
                          <option key={opt.url} value={opt.url}>
                            Görsel: {opt.label}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="py-3 px-3 align-top space-y-1.5">
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="block text-[10px] text-slate-500">Gelen Stok</label>
                          <input
                            type="number"
                            min={1}
                            value={row.stock}
                            onChange={(e) => updateDraft(row.tempId, { stock: Math.max(1, Number(e.target.value) || 1) })}
                            className="w-full px-2 py-1 font-mono border border-slate-300 rounded-md tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500">Min. Sipariş</label>
                          <input
                            type="number"
                            min={1}
                            value={row.minOrderQty}
                            onChange={(e) => {
                              const nextMin = Math.max(1, Number(e.target.value) || 1);
                              updateDraft(row.tempId, {
                                minOrderQty: nextMin,
                                saleType: nextMin === 1 ? 'both' : 'wholesale',
                                stepQty: nextMin >= 100 ? 25 : nextMin >= 50 ? 10 : 1,
                                wholesaleMinQty: nextMin === 1 ? Math.max(10, row.wholesaleMinQty) : nextMin,
                              });
                            }}
                            className="w-full px-2 py-1 font-mono border border-slate-300 rounded-md tabular-nums"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {[1, 10, 50, 100].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              updateDraft(row.tempId, {
                                minOrderQty: preset,
                                saleType: preset === 1 ? 'both' : 'wholesale',
                                stepQty: preset >= 100 ? 25 : preset >= 50 ? 10 : 1,
                                wholesaleMinQty: preset === 1 ? Math.max(10, row.wholesaleMinQty) : preset,
                              })
                            }
                            className={`px-1.5 py-0.5 font-mono text-[10px] rounded border transition-colors ${
                              row.minOrderQty === preset
                                ? 'bg-[#11161F] text-white border-[#11161F]'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-[#D95D1E]'
                            }`}
                          >
                            {preset === 1 ? '1 (Prk)' : preset}
                          </button>
                        ))}
                      </div>
                      <p
                        className={`text-[10px] font-medium ${
                          row.minOrderQty === 1 ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        {row.minOrderQty === 1
                          ? 'Perakendeye Açık (1+ adet)'
                          : `Toptan · Min. ${row.minOrderQty} ${row.unit}`}
                      </p>
                    </td>

                    <td className="py-3 px-3 align-top space-y-1.5">
                      <div className="grid grid-cols-2 gap-1.5">
                        <div>
                          <label className="block text-[10px] text-slate-500">Toptan TL</label>
                          <input
                            type="number"
                            step="0.01"
                            min={0.01}
                            value={row.wholesalePrice}
                            onChange={(e) =>
                              updateDraft(row.tempId, {
                                wholesalePrice: Math.max(0.01, Number(e.target.value) || 0.01),
                              })
                            }
                            className="w-full px-2 py-1 font-mono border border-slate-300 rounded-md tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500">Perakende TL</label>
                          <input
                            type="number"
                            step="0.01"
                            min={0.01}
                            value={row.retailPrice}
                            onChange={(e) =>
                              updateDraft(row.tempId, {
                                retailPrice: Math.max(0.01, Number(e.target.value) || 0.01),
                              })
                            }
                            className="w-full px-2 py-1 font-mono border border-slate-300 rounded-md tabular-nums"
                          />
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] text-slate-500 whitespace-nowrap">Toptan Kademe:</span>
                        <input
                          type="number"
                          min={1}
                          value={row.wholesaleMinQty}
                          onChange={(e) =>
                            updateDraft(row.tempId, {
                              wholesaleMinQty: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-16 px-2 py-0.5 font-mono text-[11px] border border-slate-200 rounded-md tabular-nums"
                        />
                        <span className="text-[10px] text-slate-500">{row.unit}+</span>
                      </div>
                    </td>

                    <td className="py-3 px-3 align-top pt-4 text-right">
                      <button
                        type="button"
                        onClick={() => removeDraft(row.tempId)}
                        className="p-1 text-slate-400 hover:text-rose-700"
                        title="Satırı kaldır"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
