import {
  BookOpen,
  FileText,
  History,
  LayoutDashboard,
  Newspaper,
  Send,
  Settings,
  X,
} from 'lucide-react';

export type NavSection =
  | 'overview'
  | 'materials'
  | 'news'
  | 'compose'
  | 'history'
  | 'settings';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  counts: {
    materials: number;
    news: number;
    draftQueue: number;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Genel Bakış', icon: LayoutDashboard },
  { id: 'materials', label: 'Materyaller', icon: FileText },
  { id: 'news', label: 'Eğitim Haberleri', icon: Newspaper },
  { id: 'compose', label: 'Paylaşım Hazırlama', icon: Send },
  { id: 'history', label: 'Paylaşım Geçmişi', icon: History },
  { id: 'settings', label: 'Ayarlar', icon: Settings },
];

export function Sidebar({
  activeSection,
  onSelectSection,
  counts,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const getCount = (id: NavSection): number | null => {
    if (id === 'materials') return counts.materials;
    if (id === 'news') return counts.news;
    if (id === 'compose') return counts.draftQueue;
    return null;
  };

  const navContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex items-center justify-between px-6 h-16 border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" aria-hidden="true" />
          </div>
          <span className="font-display font-bold text-[15px] tracking-tight text-slate-900 whitespace-nowrap truncate">
            ÖğretmenBüşra
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Menüyü kapat"
          className="lg:hidden p-2 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-6 pt-5 pb-2">
        <p className="text-xs font-medium text-slate-500">Sosyal Medya Merkezi</p>
      </div>

      <nav aria-label="Ana menü" className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const count = getCount(item.id);

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
                isActive
                  ? 'bg-teal-50 text-teal-900'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-teal-700' : 'text-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap truncate">{item.label}</span>
              </span>
              {count !== null && count > 0 && (
                <span
                  className={`text-xs font-mono-tabular shrink-0 ${
                    isActive ? 'text-teal-800 font-medium' : 'text-slate-400'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-6 py-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
        <a
          href="https://ogretmenbusra.com"
          target="_blank"
          rel="noopener noreferrer"
          className="text-slate-700 hover:text-teal-800 font-medium transition-colors block truncate"
        >
          ogretmenbusra.com
        </a>
        <p className="text-slate-400">Yerel Masaüstü Paneli</p>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/35"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full">{navContent}</aside>
        </div>
      )}
    </>
  );
}
