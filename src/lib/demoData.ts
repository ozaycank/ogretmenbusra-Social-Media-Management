import type { FeedItem } from '../types/content';

/**
 * Explicitly labeled development/testing sample items strictly conforming to
 * the real ogretmenbusra.com /api/social/feed contract.
 * Never shown automatically as live API data.
 */
export const DEMO_SAMPLE_FEED_ITEMS: FeedItem[] = [
  {
    id: 'demo_material_125',
    type: 'material',
    slug: 'a-sesi-etkinligi',
    title: '1. Sınıf Türkçe A Sesi Okuma ve Yazma Etkinliği',
    summary:
      'İlk okuma yazma döneminde A sesini tanıma, hece oluşturma ve görsel eşleştirme alıştırmalarını içeren yazdırılabilir çalışma sayfası.',
    publishedAt: '2026-12-25T09:00:00.000Z',
    updatedAt: '2026-12-25T09:15:00.000Z',
    badges: {
      class: '1. Sınıf',
      lesson: 'Türkçe',
      topic: 'İlk Okuma Yazma',
    },
    urls: {
      canonical: 'https://ogretmenbusra.com/materyal/a-sesi-etkinligi',
    },
    asset: {
      downloadUrl: 'https://r2.ogretmenbusra.com/uploads/a-sesi.pdf',
      fileName: 'a-sesi-etkinligi.pdf',
      mimeType: 'application/pdf',
    },
  },
  {
    id: 'demo_material_124',
    type: 'material',
    slug: 'kesirlerle-toplama-calisma-kagidi',
    title: '4. Sınıf Matematik Paydaları Eşit Kesirlerle Toplama Çalışma Kâğıdı',
    summary:
      'Modelleme destekli kesir toplama etkinlikleri, problem çözme bölümü ve öğretmen cevap anahtarı bir arada.',
    publishedAt: '2026-12-24T13:30:00.000Z',
    updatedAt: '2026-12-24T13:30:00.000Z',
    badges: {
      class: '4. Sınıf',
      lesson: 'Matematik',
      topic: 'Kesirler',
    },
    urls: {
      canonical: 'https://ogretmenbusra.com/materyal/kesirlerle-toplama-calisma-kagidi',
    },
    asset: {
      downloadUrl: 'https://r2.ogretmenbusra.com/uploads/kesirler-toplama-seti.zip',
      fileName: 'kesirler-toplama-seti.zip',
      mimeType: 'application/zip',
    },
  },
  {
    id: 'demo_material_123',
    type: 'material',
    slug: 'maddenin-halleri-deney-foyu',
    title: '3. Sınıf Fen Bilimleri Maddenin Halleri Sınıf İçi Deney Föyü',
    summary:
      'Katı, sıvı ve gaz maddelerin günlük yaşamdaki örneklerini gözlemlemeye yönelik düzenlenebilir Word etkinlik föyü.',
    publishedAt: '2026-12-23T10:15:00.000Z',
    updatedAt: '2026-12-24T08:40:00.000Z',
    badges: {
      class: '3. Sınıf',
      lesson: 'Fen Bilimleri',
      topic: 'Maddeyi Tanıyalım',
    },
    urls: {
      canonical: 'https://ogretmenbusra.com/materyal/maddenin-halleri-deney-foyu',
    },
    asset: {
      downloadUrl: 'https://r2.ogretmenbusra.com/uploads/maddenin-halleri-foyu.docx',
      fileName: 'maddenin-halleri-foyu.docx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    },
  },
  {
    id: 'demo_material_122',
    type: 'material',
    slug: 'sinif-kurallari-afisi',
    title: 'İlkokul Sınıf Kuralları ve Nezaket İfadeleri Duvar Afişi',
    summary:
      'Sınıf panosu için yüksek çözünürlüklü, sade ve okunaklı illüstrasyonlu görsel poster.',
    publishedAt: '2026-12-21T16:00:00.000Z',
    updatedAt: '2026-12-21T16:00:00.000Z',
    badges: {
      class: '2. Sınıf',
      lesson: 'Hayat Bilgisi',
      topic: 'Okulumuzda Hayat',
    },
    urls: {
      canonical: 'https://ogretmenbusra.com/materyal/sinif-kurallari-afisi',
    },
    asset: {
      downloadUrl: 'https://r2.ogretmenbusra.com/uploads/sinif-kurallari-afisi.jpg',
      fileName: 'sinif-kurallari-afisi.jpg',
      mimeType: 'image/jpeg',
    },
  },
  {
    id: 'demo_news_48',
    type: 'news',
    slug: 'yariyil-tatili-takvimi-aciklandi',
    title: '2026–2027 Eğitim Öğretim Yılı Yarıyıl ve Ara Tatil Takvimi',
    summary:
      'İlkokul ve ortaokul kademeleri için dönem sonu değerlendirme haftası, karne günü ve ikinci dönem başlangıç tarihleri derlendi.',
    publishedAt: '2026-12-25T07:45:00.000Z',
    updatedAt: '2026-12-25T08:10:00.000Z',
    badges: {
      class: null,
      lesson: null,
      topic: 'MEB Takvim',
    },
    urls: {
      canonical: 'https://ogretmenbusra.com/haber/yariyil-tatili-takvimi-aciklandi',
    },
    asset: {
      downloadUrl: 'https://r2.ogretmenbusra.com/news/yariyil-takvimi-kapak.jpg',
      fileName: 'yariyil-takvimi-kapak.jpg',
      mimeType: 'image/jpeg',
    },
  },
  {
    id: 'demo_news_47',
    type: 'news',
    slug: 'ilkokul-okuma-senligi-onerileri',
    title: 'İlkokul Öğretmenleri İçin Dönem Sonu Okuma Şenliği Rehberi',
    summary:
      'Velilerin de katılabileceği pratik okuma istasyonları, rozet fikirleri ve kitap değerlendirme kartı önerileri.',
    publishedAt: '2026-12-22T11:20:00.000Z',
    updatedAt: '2026-12-22T11:20:00.000Z',
    badges: {
      class: null,
      lesson: 'Türkçe',
      topic: 'Sınıf Etkinlikleri',
    },
    urls: {
      canonical: 'https://ogretmenbusra.com/haber/ilkokul-okuma-senligi-onerileri',
    },
    asset: null,
  },
];
