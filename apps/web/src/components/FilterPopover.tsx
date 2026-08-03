import { useState, useRef, useEffect } from 'react';

export interface FilterState {
  startDate: string;
  endDate: string;
  courierId: string;
  paymentMode: string;
}

interface Courier {
  id: string;
  name: string;
}

interface FilterPopoverProps {
  couriers: Courier[];
  filters: FilterState;
  setFilters: (val: React.SetStateAction<FilterState>) => void;
  onApply: () => void;
  showPaymentMode?: boolean;
  hideCourier?: boolean;
}

export function FilterPopover({ couriers, filters, setFilters, onApply, showPaymentMode = false, hideCourier = false }: FilterPopoverProps) {
  const [open, setOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  // Format date range for display
  const displayDate = () => {
    if (!filters.startDate && !filters.endDate) return 'All Dates';
    if (filters.startDate && filters.endDate) return `${filters.startDate} - ${filters.endDate}`;
    if (filters.startDate) return `From ${filters.startDate}`;
    return `Until ${filters.endDate}`;
  };

  return (
    <div className="relative" ref={popoverRef}>
      <div className="flex items-center gap-2.5">
        <div 
          onClick={() => setOpen(!open)}
          className="bg-white border border-[#E2D4B8] rounded-lg px-3.5 py-2 text-xs font-mono-nb text-[#6B7556] shadow-sm cursor-pointer hover:bg-gray-50"
        >
          {displayDate()}
        </div>
        <button
          onClick={() => setOpen(!open)}
          className="bg-white border border-[#E2D4B8] rounded-lg px-3.5 py-2 text-xs font-medium text-[#2F3A22] hover:border-[#D8CBAE] transition-colors shadow-sm cursor-pointer"
        >
          {open ? 'Hide Filter' : '+ Add Filter'}
        </button>
      </div>

      {open && (
        <div className="absolute right-0 top-12 mt-1 w-72 bg-white rounded-lg shadow-xl border border-gray-200 p-4 z-50">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Start Date</label>
              <input 
                type="date" 
                value={filters.startDate}
                onChange={(e) => setFilters(prev => ({ ...prev, startDate: e.target.value }))}
                className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:outline-none focus:border-[#546B41]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">End Date</label>
              <input 
                type="date" 
                value={filters.endDate}
                onChange={(e) => setFilters(prev => ({ ...prev, endDate: e.target.value }))}
                className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:outline-none focus:border-[#546B41]"
              />
            </div>
            
            {!hideCourier && (
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Courier</label>
                <select
                  value={filters.courierId}
                  onChange={(e) => setFilters(prev => ({ ...prev, courierId: e.target.value }))}
                  className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:outline-none focus:border-[#546B41]"
                >
                  <option value="">All Couriers</option>
                  {couriers.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            )}

            {showPaymentMode && (
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Payment Mode</label>
                <select
                  value={filters.paymentMode}
                  onChange={(e) => setFilters(prev => ({ ...prev, paymentMode: e.target.value }))}
                  className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:outline-none focus:border-[#546B41]"
                >
                  <option value="">All Modes</option>
                  <option value="prepaid">Prepaid</option>
                  <option value="cod">COD</option>
                </select>
              </div>
            )}

            <div className="flex gap-2 justify-end pt-2">
              <button
                onClick={() => {
                  setFilters({ startDate: '', endDate: '', courierId: '', paymentMode: '' });
                }}
                className="px-3 py-1.5 text-xs text-gray-600 hover:text-gray-900 border border-transparent"
              >
                Clear
              </button>
              <button
                onClick={() => {
                  setOpen(false);
                  onApply();
                }}
                className="px-4 py-1.5 text-xs bg-[#EDF0E4] border border-[#CBD7B5] text-[#546B41] font-medium rounded hover:bg-[#E0E7CE] transition-colors"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
