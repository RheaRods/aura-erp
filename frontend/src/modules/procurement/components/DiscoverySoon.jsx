import React from 'react';
import { Radar } from 'lucide-react';
import { Button } from './ui';
import { navigateTo } from '@/modules/vendor-discovery/navigation';

/**
 * The place for the supplier discovery module (Akancha's). The button opens her page.
 * What it finds comes in as suppliers with source = 'discovered', which the app
 * already keeps apart from the store's own suppliers.
 * (Still called DiscoverySoon so SuppliersTab and NoSellerYet need no change.)
 */
export default function DiscoverySoon() {
  return (
    <div className="flex items-start gap-4 rounded-[24px] border-2 border-dashed border-iris-200 bg-iris-50 p-5">
      <span className="grid place-items-center w-11 h-11 flex-shrink-0 rounded-2xl bg-white text-iris-600"><Radar className="w-5 h-5" /></span>
      <div>
        <p className="text-[17px] font-bold text-ink-900">Find new suppliers</p>
        <p className="mt-1 text-sm text-ink-600">Search the web for suppliers of this item. The ones it finds are kept apart from yours, and you decide who is added.</p>
        <Button variant="primary" className="mt-3" onClick={() => navigateTo('discovery')}><Radar className="w-4 h-4" /> Open supplier search</Button>
      </div>
    </div>
  );
}
