import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { runLiveConnectionTest } from '../lib/apiClient';
import { formatTurkishDateTime } from '../lib/formatters';
import type {
  ConnectionTestResult,
  FeedFilterType,
  ServerConfigStatus,
  SyncSettings,
  TelegramConnectionTestResult,
} from '../types/content';

interface SettingsPageProps {
  configStatus: ServerConfigStatus | null;
  telegramTestResult: TelegramConnectionTestResult | null;
  settings: SyncSettings;
  totalItemsCount: number;
  demoItemsCount: number;
  lastSuccessfulSyncAt: string | null;
  onUpdateSettings: (next: SyncSettings) => void;
  onRefreshConfigStatus: () => Promise<void>;
  onTestTelegram: () => Promise<TelegramConnectionTestResult>;
  onLoadDemoData: () => Promise<void>;
  onClearDemoData: () => Promise<void>;
  onClearAllData: () => Promise<void>;
}

export function SettingsPage({
  configStatus,
  telegramTestResult,
  settings,
  totalItemsCount,
  demoItemsCount,
  lastSuccessfulSyncAt,
  onUpdateSettings,
  onRefreshConfigStatus,
  onTestTelegram,
  onLoadDemoData,
  onClearDemoData,
  onClearAllData,
}: SettingsPageProps) {
  const [testingApi, setTestingApi] = useState(false);
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleTestConnection = async () => {
    setTestingApi(true);
    try {
      await onRefreshConfigStatus();
      const result = await runLiveConnectionTest();
      setTestResult(result);
    } catch {
      setTestResult({
        ok: false,
        httpStatus: 502,
        code: 'NETWORK_ERROR',
        message: 'Yerel sunucu test uç noktasına erişilemedi.',
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setTestingApi(false);
    }
  };

  const handleTestTelegram = async () => {
    setTestingTelegram(true);
    try {
      await onRefreshConfigStatus();
      await onTestTelegram();
    } finally {
      setTestingTelegram(false);
    }
  };

  const handleSettingChange = (patch: Partial<SyncSettings>) => {
    onUpdateSettings({ ...settings, ...patch });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const telegramEnvReady = Boolean(
    configStatus?.telegramBotConfigured && configStatus?.telegramChannelConfigured,
  );

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Server-side Environment & Site API Connection Status */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Sunucu Ortam Değişkenleri ve Site API Bağlantısı
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Gizli anahtarlar yalnızca sunucu tarafında okunur; tarayıcıya veya IndexedDB alanına asla gönderilmez.
            </p>
          </div>

          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testingApi}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-teal-700 text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${testingApi ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{testingApi ? 'Test Ediliyor...' : 'API Bağlantısını Test Et'}</span>
          </button>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 pt-4 border-t border-slate-100 text-xs">
          <div className="space-y-1">
            <dt className="text-slate-500 font-mono-tabular">SITE_FEED_URL</dt>
            <dd className="text-slate-900 font-medium">
              {configStatus?.feedUrlConfigured
                ? `Tanımlı (${configStatus.feedHost})`
                : 'Tanımlı değil'}
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="text-slate-500 font-mono-tabular">SOCIAL_FEED_SECRET</dt>
            <dd
              className={`font-medium ${
                configStatus?.feedSecretConfigured ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {configStatus?.feedSecretConfigured
                ? 'Sunucuda tanımlı (değer gizli)'
                : 'Tanımlı değil (.env.local içinde ayarlayın)'}
            </dd>
          </div>

          <div className="space-y-1 pt-3 border-t border-slate-100">
            <dt className="text-slate-500 font-mono-tabular">TELEGRAM_BOT_TOKEN / CHANNEL_ID</dt>
            <dd
              className={`font-medium ${
                telegramEnvReady ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {telegramEnvReady
                ? 'Sunucuda tanımlı (token gizli)'
                : !configStatus?.telegramBotConfigured && !configStatus?.telegramChannelConfigured
                  ? 'İki değişken de tanımlı değil'
                  : !configStatus?.telegramBotConfigured
                    ? 'TELEGRAM_BOT_TOKEN eksik'
                    : 'TELEGRAM_CHANNEL_ID eksik'}
            </dd>
          </div>

          <div className="space-y-1 pt-3 border-t border-slate-100">
            <dt className="text-slate-500">Güvenli Proxy İzinli Alan Adları</dt>
            <dd className="text-slate-800 font-mono-tabular">
              {configStatus?.allowedAssetHosts.join(', ') ||
                'r2.ogretmenbusra.com, ogretmenbusra.com, www.ogretmenbusra.com'}
            </dd>
          </div>
        </dl>

        {testResult && (
          <div
            role="status"
            data-testid="api-test-result"
            className={`p-4 rounded-xl border text-xs space-y-1 ${
              testResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
              )}
              <span>
                {testResult.ok
                  ? `Bağlantı başarılı (HTTP ${testResult.httpStatus})`
                  : `Bağlantı doğrulanamadı (HTTP ${testResult.httpStatus})`}
              </span>
            </div>
            <p className="leading-relaxed">{testResult.message}</p>
            <p className="font-mono-tabular opacity-80">
              Kontrol: {formatTurkishDateTime(testResult.checkedAt)}
              {typeof testResult.latencyMs === 'number' ? ` · ${testResult.latencyMs} ms` : ''}
              {typeof testResult.sampleCount === 'number'
                ? ` · Örnek kayıt: ${testResult.sampleCount}`
                : ''}
            </p>
          </div>
        )}
      </section>

      {/* Dedicated Telegram Bot API Connection & Permission Test Card (FAZ 3) */}
      <section
        data-testid="telegram-settings-card"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Telegram Bot Bağlantısı ve Kanal Yetki Doğrulaması
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Salt okunur kontrol (<code className="font-mono-tabular">getMe</code>,{' '}
              <code className="font-mono-tabular">getChat</code>,{' '}
              <code className="font-mono-tabular">getChatMember</code>). Bu test kanala hiçbir mesaj yayımlamaz.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleTestTelegram()}
            disabled={testingTelegram}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {testingTelegram ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {testingTelegram ? 'Doğrulanıyor...' : 'Telegram Bağlantısını Test Et'}
            </span>
          </button>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-4 pt-4 border-t border-slate-100 text-xs">
          <div className="space-y-1">
            <dt className="text-slate-500">Bağlantı Durumu</dt>
            <dd
              data-testid="telegram-status-value"
              className={`font-semibold ${
                telegramTestResult?.ok
                  ? 'text-emerald-700'
                  : telegramTestResult
                    ? 'text-red-700'
                    : telegramEnvReady
                      ? 'text-slate-800'
                      : 'text-amber-700'
              }`}
            >
              {telegramTestResult
                ? telegramTestResult.ok
                  ? 'Doğrulandı ve Gönderime Hazır'
                  : 'Doğrulanamadı'
                : telegramEnvReady
                  ? 'Ortam değişkenleri hazır (henüz test edilmedi)'
                  : 'Ortam değişkenleri eksik'}
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="text-slate-500">Bot Kullanıcı Adı</dt>
            <dd data-testid="telegram-bot-username" className="text-slate-900 font-mono-tabular font-medium">
              {telegramTestResult?.bot ? `@${telegramTestResult.bot.username}` : '—'}
            </dd>
          </div>

          <div className="space-y-1">
            <dt className="text-slate-500">Hedef Kanal</dt>
            <dd data-testid="telegram-channel-title" className="text-slate-900 font-medium">
              {telegramTestResult?.channel
                ? `${telegramTestResult.channel.title}${
                    telegramTestResult.channel.username
                      ? ` (${telegramTestResult.channel.username})`
                      : ''
                  }`
                : configStatus?.telegramChannelConfigured
                  ? 'Sunucuda tanımlı (test ile doğrulanır)'
                  : 'Tanımlı değil'}
            </dd>
          </div>

          <div className="space-y-1 pt-3 border-t border-slate-100">
            <dt className="text-slate-500">Yönetici Yetkisi</dt>
            <dd data-testid="telegram-admin-status" className="font-medium text-slate-900">
              {telegramTestResult?.permissions
                ? telegramTestResult.permissions.isAdmin
                  ? `Yönetici (${telegramTestResult.permissions.memberStatus})`
                  : `Yönetici değil (${telegramTestResult.permissions.memberStatus})`
                : '—'}
            </dd>
          </div>

          <div className="space-y-1 pt-3 border-t border-slate-100">
            <dt className="text-slate-500">Mesaj Yayınlama (can_post_messages)</dt>
            <dd data-testid="telegram-post-perm" className="font-medium text-slate-900">
              {telegramTestResult?.permissions
                ? telegramTestResult.permissions.canPostMessages
                  ? 'Yetkili'
                  : 'Yetki kapalı'
                : '—'}
            </dd>
          </div>

          <div className="space-y-1 pt-3 border-t border-slate-100">
            <dt className="text-slate-500">Son Bağlantı Testi</dt>
            <dd data-testid="telegram-last-test" className="text-slate-700 font-mono-tabular">
              {telegramTestResult ? formatTurkishDateTime(telegramTestResult.checkedAt) : 'Henüz yapılmadı'}
            </dd>
          </div>
        </dl>

        {!telegramEnvReady && (
          <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900 leading-relaxed">
            <strong>Eksik ortam değişkeni:</strong>{' '}
            {!configStatus?.telegramBotConfigured && !configStatus?.telegramChannelConfigured
              ? 'TELEGRAM_BOT_TOKEN ve TELEGRAM_CHANNEL_ID sunucu ortamında tanımlı değil. Bu değerler eklenmeden Telegram bağlantı testi ve gönderim yapılamaz.'
              : !configStatus?.telegramBotConfigured
                ? 'TELEGRAM_BOT_TOKEN sunucu ortamında tanımlı değil.'
                : 'TELEGRAM_CHANNEL_ID sunucu ortamında tanımlı değil.'}
          </div>
        )}

        {telegramTestResult && (
          <div
            role="status"
            data-testid="telegram-test-result"
            className={`p-4 rounded-xl border text-xs space-y-1.5 ${
              telegramTestResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {telegramTestResult.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
              )}
              <span>
                {telegramTestResult.ok
                  ? 'Telegram Bot API ve kanal yetkileri doğrulandı'
                  : `Telegram testi başarısız (HTTP ${telegramTestResult.httpStatus})`}
              </span>
            </div>
            <p className="leading-relaxed">{telegramTestResult.message}</p>
            <p className="font-mono-tabular opacity-80">
              Adımlar: getMe={telegramTestResult.steps.getMe} · getChat=
              {telegramTestResult.steps.getChat} · getChatMember=
              {telegramTestResult.steps.getChatMember} · can_post_messages=
              {telegramTestResult.steps.canPostMessages}
              {typeof telegramTestResult.latencyMs === 'number'
                ? ` · ${telegramTestResult.latencyMs} ms`
                : ''}
            </p>
          </div>
        )}

        <div className="p-4 rounded-xl bg-slate-900 text-slate-100 text-xs space-y-2">
          <div className="flex items-center gap-2 text-slate-300 font-medium">
            <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" aria-hidden="true" />
            <span>Yerel bilgisayarınızda güvenli kurulum (.env.local)</span>
          </div>
          <p className="text-slate-300 leading-relaxed">
            Proje klasöründe <code className="font-mono-tabular text-teal-300">.env.example</code> dosyasını <code className="font-mono-tabular text-teal-300">.env.local</code> olarak kopyalayıp aşağıdaki anahtarları kendi değerlerinizle doldurduktan sonra sunucuyu yeniden başlatın:
          </p>
          <pre className="font-mono-tabular text-[11px] bg-slate-950/70 p-3 rounded-lg overflow-x-auto text-slate-200">
{`SITE_FEED_URL=https://ogretmenbusra.com/api/social/feed
SOCIAL_FEED_SECRET=buraya_gercek_api_gizli_anahtarinizi_yazin
TELEGRAM_BOT_TOKEN=buraya_botfather_tokenini_yazin
TELEGRAM_CHANNEL_ID=@kanal_adi_veya_-100xxxxxxxxxx
# HOST ve PORT zorunlu değildir (Windows'ta varsayılan: 127.0.0.1:3000)`}
          </pre>
        </div>
      </section>

      {/* Sync Preferences */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Senkronizasyon Tercihleri</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              İçerik çekme limiti ve ilk senkronizasyon arşiv davranışı
            </p>
          </div>
          {savedNotice && (
            <span className="text-xs font-medium text-emerald-700">Kaydedildi</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
          <div className="space-y-1.5">
            <label htmlFor="setting-limit" className="block text-xs font-medium text-slate-700">
              Sayfa Başına İçerik Limiti (1–50)
            </label>
            <input
              id="setting-limit"
              type="number"
              min={1}
              max={50}
              value={settings.pageLimit}
              onChange={(e) => {
                const val = Math.max(1, Math.min(50, Number(e.target.value) || 20));
                handleSettingChange({ pageLimit: val });
              }}
              className="w-full px-3 py-2 text-sm font-mono-tabular bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-teal-600"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="setting-type" className="block text-xs font-medium text-slate-700">
              Varsayılan Akış Türü
            </label>
            <select
              id="setting-type"
              value={settings.defaultFeedType}
              onChange={(e) =>
                handleSettingChange({ defaultFeedType: e.target.value as FeedFilterType })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-teal-600"
            >
              <option value="all">Tümü (Materyal + Haber)</option>
              <option value="material">Yalnızca Materyaller</option>
              <option value="news">Yalnızca Eğitim Haberleri</option>
            </select>
          </div>
        </div>

        <label className="flex items-start gap-3 pt-1 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.archiveInitialSync}
            onChange={(e) => handleSettingChange({ archiveInitialSync: e.target.checked })}
            className="mt-0.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
          />
          <span className="text-xs text-slate-700 leading-relaxed">
            <strong>İlk senkronizasyonda geçmiş içerikleri Arşiv olarak kaydet</strong> — Geçmiş kayıtlar otomatik olarak “Paylaşım Bekliyor” durumuna alınmaz; sonraki senkronizasyonlarda gelen yeni içerikler taslak olarak hazırlanır.
          </span>
        </label>
      </section>

      {/* Local Storage & Explicit Dev Sample Data Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Yerel Depolama (IndexedDB) ve Geliştirme Test Verisi
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Toplam {totalItemsCount} yerel kayıt ({demoItemsCount} örnek test kaydı) · Son senkronizasyon:{' '}
            <span className="font-mono-tabular">{formatTurkishDateTime(lastSuccessfulSyncAt)}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => void onLoadDemoData()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 transition-colors"
          >
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Örnek Geliştirme Verisini Yükle (Gerçek API Değil)</span>
          </button>

          {demoItemsCount > 0 && (
            <button
              type="button"
              onClick={() => void onClearDemoData()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 transition-colors"
            >
              <span>Örnek Veriyi Temizle</span>
            </button>
          )}

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tüm Yerel Verileri Sıfırla</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 p-1.5 rounded-lg bg-red-50 border border-red-200">
              <span className="text-xs text-red-900 px-2">Emin misiniz?</span>
              <button
                type="button"
                onClick={async () => {
                  await onClearAllData();
                  setConfirmReset(false);
                }}
                className="px-3 py-1 text-xs font-medium rounded bg-red-700 text-white hover:bg-red-800"
              >
                Evet, Sıfırla
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1 text-xs font-medium rounded bg-white text-slate-700 border border-slate-200"
              >
                Vazgeç
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
