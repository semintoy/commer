import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
  firestoreDatabaseId?: string;
};

const BOOTSTRAPPED_ADMIN_EMAIL = 'semintoy1@gmail.com';
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const VALID_CATEGORIES = [
  'Süpürge Yedek Parça',
  'Robot Süpürge Parçaları',
  'Beyaz Eşya Yedek Parça',
  'Motor & Elektrik Aksamı',
] as const;

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

async function isAuthorizedAdminToken(
  idToken: string
): Promise<{ authorized: boolean; email?: string; reason?: string }> {
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email || decoded.email_verified !== true) {
      return { authorized: false, reason: 'Doğrulanmış e-posta adresi gereklidir.' };
    }
    const email = decoded.email.toLowerCase();
    if (email === BOOTSTRAPPED_ADMIN_EMAIL) {
      return { authorized: true, email };
    }

    // Verify against /authorized_admins/{email} using the caller's own verified ID token (no IAM needed)
    const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
    const checkUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(dbId)}/documents/authorized_admins/${encodeURIComponent(email)}`;

    const res = await fetch(checkUrl, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    });

    if (res.ok) {
      return { authorized: true, email };
    }
    return { authorized: false, reason: 'Bu hesap yetkili yönetici listesinde bulunmuyor.' };
  } catch {
    return { authorized: false, reason: 'Oturum doğrulaması geçersiz veya süresi dolmuş.' };
  }
}

const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    documentSummary: {
      type: 'string',
      description: 'Belgeden okunan kısa özet (tedarikçi, fatura no veya tablo özeti).',
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sku: { type: 'string', description: 'Ürün veya stok kodu. Yoksa NVG-YP-XXXX formatında öner.' },
          barcode: { type: 'string', description: 'Barkod varsa alfanümerik kod, yoksa boş bırak.' },
          name: { type: 'string', description: 'Türkçe anlaşılır ürün adı.' },
          technicalName: { type: 'string', description: 'Teknik kod, ölçü, watt, voltaj veya model kodu.' },
          brandCompatibility: { type: 'string', description: 'Uyumlu marka ve modeller.' },
          category: {
            type: 'string',
            enum: [
              'Süpürge Yedek Parça',
              'Robot Süpürge Parçaları',
              'Beyaz Eşya Yedek Parça',
              'Motor & Elektrik Aksamı',
            ],
          },
          subCategory: { type: 'string', description: 'Uygun alt kategori adı.' },
          description: { type: 'string', description: 'Kısa teknik ürün açıklaması.' },
          stock: { type: 'number', description: 'Belgedeki gelen ürün miktarı (tam sayı, en az 1).' },
          minOrderQty: {
            type: 'number',
            description: 'Önerilen minimum sipariş adedi (torba/kömür gibi sarf malzemelerinde 20-100, motor/şarj istasyonu gibi cihaz parçalarında 1).',
          },
          stepQty: { type: 'number', description: 'Sipariş artış katsayısı (1, 5, 10, 25 veya 50).' },
          saleType: { type: 'string', enum: ['wholesale', 'retail', 'both'] },
          unit: { type: 'string', description: 'Birim: adet, çift, set, koli vb.' },
          wholesalePrice: { type: 'number', description: 'Birim toptan satış fiyatı (TRY, KDV hariç).' },
          retailPrice: { type: 'number', description: 'Birim perakende satış fiyatı (TRY, KDV hariç).' },
          wholesaleMinQty: { type: 'number', description: 'Toptan fiyatın geçerli olacağı minimum adet.' },
          sourceNote: { type: 'string', description: 'Belgedeki orijinal satır/fiyat notu.' },
        },
        required: [
          'name',
          'technicalName',
          'category',
          'subCategory',
          'stock',
          'minOrderQty',
          'saleType',
          'unit',
          'wholesalePrice',
          'retailPrice',
        ],
      },
    },
  },
  required: ['documentSummary', 'items'],
};

const SYSTEM_INSTRUCTION = `Sen Nevcanoğlu Elektrik (toptan ve perakende elektrik, süpürge, robot süpürge ve beyaz eşya yedek parçaları) için çalışan uzman bir stok ve fatura veri çıkarma asistanısın.
Yüklenen fatura, irsaliye, fiş fotoğrafı, PDF veya Excel/CSV ürün listesindeki tüm ürün satırlarını eksiksiz ve doğru şekilde çıkar.
Kurallar:
- Her ürün satırını ayrı bir nesne olarak döndür. Toplam, KDV, ara toplam, kargo veya iskonto özet satırlarını ürün olarak EKLEME.
- Fiyatlar yabancı para birimindeyse (USD/EUR) notta belirt ama TRY tahmini birim fiyat üret ve sourceNote alanında orijinal fiyatı açıkça yaz (yönetici onay ekranında düzeltecek).
- Faturada alış fiyatı varsa wholesalePrice'ı makul satış fiyatı, retailPrice'ı yaklaşık %25-35 üzeri öner ve sourceNote'ta "Alış: X" şeklinde belirt.
- Süpürge torbası, kömür, kondansatör gibi yüksek adetli sarf parçaları için minOrderQty 20-100 arası, motor, pompa, rezistans, robot şarj istasyonu gibi parçalar için minOrderQty 1 öner.
- Sadece geçerli JSON döndür.`;

function sanitizeExtractedItems(rawItems: unknown[]) {
  return rawItems.slice(0, 150).map((entry, idx) => {
    const r = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>;
    const randSuffix = String(Math.floor(1000 + Math.random() * 8999));
    const rawSku = typeof r.sku === 'string' && r.sku.trim().length >= 2 ? r.sku.trim() : `NVG-IMP-${randSuffix}-${idx + 1}`;
    const cleanSku = rawSku.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48);
    const rawBarcode = typeof r.barcode === 'string' ? r.barcode.replace(/[^a-zA-Z0-9_-]/g, '') : '';
    const cleanBarcode = rawBarcode.length >= 6 ? rawBarcode.slice(0, 36) : `8699104${Date.now().toString().slice(-4)}${String(idx + 1).padStart(2, '0')}`;

    const cat =
      typeof r.category === 'string' && (VALID_CATEGORIES as readonly string[]).includes(r.category)
        ? r.category
        : 'Motor & Elektrik Aksamı';

    const stock = Math.max(1, Math.min(1000000, Math.round(Number(r.stock) || 1)));
    const minOrderQty = Math.max(1, Math.min(10000, Math.round(Number(r.minOrderQty) || 1)));
    const saleType = minOrderQty === 1 ? 'both' : 'wholesale';
    const stepQty = Math.max(1, Math.min(1000, Math.round(Number(r.stepQty) || (minOrderQty >= 100 ? 25 : minOrderQty >= 50 ? 10 : 1))));
    const wholesalePrice = Math.max(1, Number((Number(r.wholesalePrice) || 50).toFixed(2)));
    const retailPrice = Math.max(wholesalePrice, Number((Number(r.retailPrice) || wholesalePrice * 1.3).toFixed(2)));
    const wholesaleMinQty = Math.max(minOrderQty, Math.round(Number(r.wholesaleMinQty) || (minOrderQty > 1 ? minOrderQty : 10)));

    return {
      sku: cleanSku,
      barcode: cleanBarcode,
      name: (typeof r.name === 'string' && r.name.trim() ? r.name.trim() : `Yedek Parça #${idx + 1}`).slice(0, 150),
      technicalName: (typeof r.technicalName === 'string' && r.technicalName.trim() ? r.technicalName.trim() : cleanSku).slice(0, 150),
      brandCompatibility: (typeof r.brandCompatibility === 'string' ? r.brandCompatibility.trim() : 'Üniversal').slice(0, 220),
      category: cat,
      subCategory: (typeof r.subCategory === 'string' && r.subCategory.trim() ? r.subCategory.trim() : 'Genel Yedek Parça').slice(0, 75),
      description: (typeof r.description === 'string' && r.description.trim()
        ? r.description.trim()
        : 'Belgeden otomatik aktarılan yedek parça kalemi.'
      ).slice(0, 800),
      stock,
      minOrderQty,
      stepQty,
      saleType,
      unit: (typeof r.unit === 'string' && r.unit.trim() ? r.unit.trim() : 'adet').slice(0, 24),
      wholesalePrice,
      retailPrice,
      wholesaleMinQty,
      sourceNote: (typeof r.sourceNote === 'string' ? r.sourceNote.trim() : '').slice(0, 160),
    };
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));

  app.post('/api/admin/extract-document', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ error: 'Yetkilendirme bilgisi eksik.' });
        return;
      }

      const authCheck = await isAuthorizedAdminToken(token);
      if (!authCheck.authorized) {
        res.status(403).json({ error: authCheck.reason || 'Yetkisiz erişim.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({ error: 'Belge okuma servisi için API anahtarı yapılandırılmamış.' });
        return;
      }

      const { mode, mimeType, base64Data, fileName, rowsText } = req.body as {
        mode?: 'file' | 'spreadsheet_text';
        mimeType?: string;
        base64Data?: string;
        fileName?: string;
        rowsText?: string;
      };

      let interactionInput: unknown;

      if (mode === 'spreadsheet_text') {
        if (typeof rowsText !== 'string' || rowsText.trim().length < 5 || rowsText.length > 120000) {
          res.status(400).json({ error: 'Geçersiz tablo içeriği veya boyut sınırı aşıldı.' });
          return;
        }
        interactionInput = `Dosya: ${String(fileName || 'tablo.xlsx').slice(0, 80)}\n\nAşağıdaki Excel/CSV ürün listesini analiz edip tüm ürün kalemlerini yapılandırılmış JSON olarak çıkar:\n\n${rowsText}`;
      } else {
        if (!mimeType || !ALLOWED_MIME_TYPES.has(mimeType)) {
          res.status(400).json({ error: 'Yalnızca JPG, PNG, WebP veya PDF belgeleri desteklenir.' });
          return;
        }
        if (typeof base64Data !== 'string' || base64Data.length < 20 || base64Data.length > 11_000_000) {
          res.status(400).json({ error: 'Dosya boyutu 8 MB sınırını aşamaz.' });
          return;
        }
        const blockType = mimeType === 'application/pdf' ? 'document' : 'image';
        interactionInput = [
          {
            type: blockType,
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text: `Bu belge (${String(fileName || 'fatura').slice(0, 80)}) Nevcanoğlu Elektrik'e gelen yeni ürünleri içeren bir fatura, fiş veya irsaliyedir. Tüm ürün satırlarını, miktarlarını, kodlarını ve fiyatlarını eksiksiz çıkar.`,
          },
        ];
      }

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: interactionInput as never,
        system_instruction: SYSTEM_INSTRUCTION,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EXTRACTION_SCHEMA,
        },
        store: false,
      });

      const rawText = interaction.output_text?.trim() || '{"documentSummary":"","items":[]}';
      const parsed = JSON.parse(rawText) as { documentSummary?: string; items?: unknown[] };
      const sanitized = sanitizeExtractedItems(Array.isArray(parsed.items) ? parsed.items : []);

      res.json({
        documentSummary: typeof parsed.documentSummary === 'string' ? parsed.documentSummary.slice(0, 300) : '',
        items: sanitized,
      });
    } catch (error) {
      console.error('Extract document error:', error);
      res.status(500).json({ error: 'Belge okunurken bir hata oluştu. Lütfen daha net bir dosya ile tekrar deneyin.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Nevcanoğlu Elektrik server listening on port ${PORT}`);
  });
}

void startServer();
