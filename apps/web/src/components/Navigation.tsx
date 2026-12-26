import { Brain, Glasses, MapPin, ScanFace, Users } from 'lucide-react';

export type AppTab = 'scan' | 'people' | 'events' | 'practice' | 'wearable';

interface NavigationProps {
  activeTab: AppTab;
  onChange: (tab: AppTab) => void;
  dueCount: number;
  glassesConnected: boolean;
}

const NAV_ITEMS: Array<{
  id: AppTab;
  label: string;
  icon: typeof ScanFace;
}> = [
  { id: 'scan', label: 'Scan', icon: ScanFace },
  { id: 'people', label: 'People', icon: Users },
  { id: 'events', label: 'Events', icon: MapPin },
  { id: 'practice', label: 'Practice', icon: Brain },
  { id: 'wearable', label: 'Glasses', icon: Glasses },
];

export function Navigation({
  activeTab,
  onChange,
  dueCount,
  glassesConnected,
}: NavigationProps) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800/80 bg-[#0d1018]/95 backdrop-blur-lg">
      <div className="mx-auto grid max-w-2xl grid-cols-5 px-2 py-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChange(item.id)}
              className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium transition ${
                isActive
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon className="h-5 w-5" />
                {item.id === 'practice' && dueCount > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-slate-950">
                    {dueCount > 99 ? '99+' : dueCount}
                  </span>
                )}
                {item.id === 'wearable' && glassesConnected && (
                  <span className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#0d1018]" />
                )}
              </div>
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
