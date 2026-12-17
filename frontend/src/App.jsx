import React, { useState, useEffect, lazy, Suspense } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { Toast } from './components/ui/Toast';

import { Dashboard } from './pages/Dashboard';
import { Inventory } from './pages/Inventory';
import { ProcurementPage as Procurement } from './modules/procurement/pages/ProcurementPage';
import { Sales } from './pages/Sales';
import { Accounts } from './pages/Accounts';
import { Settings } from './pages/Settings';
import { Users } from './pages/Users';
import { useCurrentUser } from './lib/auth/CurrentUserContext';
// Loaded only when the owner opens it, so the charts library stays out of everyone else's first download.
const OwnerPage = lazy(() => import('./modules/owner/pages/OwnerPage').then((m) => ({ default: m.OwnerPage })));
import { DiscoveryPage } from './modules/vendor-discovery';

import { 
  initialInventory, 
  initialPurchaseOrders, 
  initialSalesOrders, 
  initialInvoices, 
  initialUsers 
} from './data/mockData';

export function App() {
  const { role } = useCurrentUser();
  // An admin lands on the Owner console right after signing in; everyone else starts on the dashboard.
  const [currentRoute, setCurrentRoute] = useState(() => (role === 'admin' ? 'owner' : 'dashboard'));
  const [isCollapsed, setIsCollapsed] = useState(() => {
    return localStorage.getItem('aura_sidebar_collapsed') === 'true';
  });
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [toast, setToast] = useState(null);

  // Another page can ask to open a page, e.g. Procurement's "Scan the bill" opens Accounts (lib/billScan.js).
  useEffect(() => {
    const open = (e) => setCurrentRoute(e.detail);
    window.addEventListener('aura:open-page', open);
    return () => window.removeEventListener('aura:open-page', open);
  }, []);

  // Core State
  const [inventory, setInventory] = useState(initialInventory);
  const [purchaseOrders, setPurchaseOrders] = useState(initialPurchaseOrders);
  const [salesOrders, setSalesOrders] = useState(initialSalesOrders);
  const [invoices, setInvoices] = useState(initialInvoices);
  const [usersList, setUsersList] = useState(initialUsers);

  useEffect(() => {
    localStorage.setItem('aura_sidebar_collapsed', isCollapsed);
  }, [isCollapsed]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleUpdatePOStatus = (id, newStatus) => {
    setPurchaseOrders(prev => prev.map(po => po.id === id ? {...po, status: newStatus} : po));
    showToast(`Purchase order ${id} marked as ${newStatus}`);
  };

  const handleAddPO = (newPO) => {
    setPurchaseOrders(prev => [newPO, ...prev]);
    showToast(`Purchase order ${newPO.id} successfully created`);
  };

  const handleCompleteSale = (newOrder) => {
    setSalesOrders(prev => [newOrder, ...prev]);
    showToast(`Sale completed successfully! Order ${newOrder.id} logged.`);
  };

  const handleAddInvoice = (newInv) => {
    setInvoices(prev => [newInv, ...prev]);
    showToast(`Invoice ${newInv.id} extracted & ERP synced`);
  };

  const handleAddUser = (newUser) => {
    setUsersList(prev => [...prev, newUser]);
    showToast(`User ${newUser.name} added successfully`);
  };

  const handleAddItem = (newItem) => {
    setInventory(prev => [newItem, ...prev]);
    showToast(`Item ${newItem.sku} added to inventory`);
  };

  return (
    <div className="min-h-screen bg-page flex">
      {/* Sidebar */}
      <Sidebar 
        currentRoute={currentRoute}
        setCurrentRoute={setCurrentRoute}
        isCollapsed={isCollapsed}
        setIsCollapsed={setIsCollapsed}
        isMobileOpen={isMobileOpen}
        setIsMobileOpen={setIsMobileOpen}
      />

      {/* Main Container */}
      <div className={`flex-1 min-w-0 flex flex-col transition-all duration-300 ${isCollapsed ? 'md:pl-20' : 'md:pl-64'}`}>
        <TopHeader currentRoute={currentRoute} setIsMobileOpen={setIsMobileOpen} />

        <main className="flex-1 p-4 md:px-8 md:pt-4 md:pb-8 max-w-7xl w-full mx-auto">
          {currentRoute === 'dashboard' && <Dashboard purchaseOrders={purchaseOrders} onOpenProcurement={() => setCurrentRoute('procurement')} />}
          
          {currentRoute === 'inventory' && (
            <Inventory 
              inventoryData={inventory} 
              onAddItem={handleAddItem} 
            />
          )}
          
          {currentRoute === 'procurement' && (
            <Procurement 
              purchaseOrders={purchaseOrders} 
              onUpdateStatus={handleUpdatePOStatus} 
              onAddPO={handleAddPO} 
            />
          )}

          {currentRoute === 'discovery' && <DiscoveryPage />}
          
          {currentRoute === 'sales' && (
            <Sales 
              salesOrders={salesOrders} 
              onCompleteSale={handleCompleteSale} 
            />
          )}
          
          {currentRoute === 'accounts' && (
            <Accounts 
              invoices={invoices} 
              onAddInvoice={handleAddInvoice} 
            />
          )}
          
          {currentRoute === 'owner' && (
            <Suspense fallback={<p className="p-6 text-sm text-ink-500">Loading the owner console…</p>}>
              <OwnerPage />
            </Suspense>
          )}

          {currentRoute === 'settings' && <Settings showToast={showToast} />}
          
          {currentRoute === 'users' && (
            <Users 
              usersList={usersList} 
              onAddUser={handleAddUser} 
            />
          )}
        </main>
      </div>

      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}

export default App;