import React, { useState, useEffect, useCallback } from 'react';
import api from './lib/api';
import { Sidebar } from './components/layout/Sidebar';
import { TopHeader } from './components/layout/TopHeader';
import { Toast } from './components/ui/Toast';
import { TrendsPage } from './modules/trends/pages/TrendsPage';
import { ForecastPage } from './modules/forecast/pages/ForecastPage';
import forecastApi from './modules/forecast/forecastApi';
import { Dashboard } from './pages/Dashboard';
import { Inventory } from './pages/Inventory';
import { ProcurementPage as Procurement } from './modules/procurement/pages/ProcurementPage';
import { Sales } from './pages/Sales';
import { Accounts } from './pages/Accounts';
import { Settings } from './pages/Settings';
import { Users } from './pages/Users';

import { 
  initialPurchaseOrders, 
  initialInvoices, 
  initialUsers 
} from './data/mockData';

export function App() {
  const [currentRoute, setCurrentRoute] = useState('dashboard');
  const [isCollapsed, setIsCollapsed] = useState(() => {
    return localStorage.getItem('aura_sidebar_collapsed') === 'true';
  });
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [toast, setToast] = useState(null);

  // Core State
  // Inventory and Sales come from the backend (Supabase). The rest is still demo data.
  const [inventory, setInventory] = useState([]);
  const [inventoryState, setInventoryState] = useState({ loading: true, error: null });
  const [purchaseOrders, setPurchaseOrders] = useState(initialPurchaseOrders);
  // Sales now loads its own data (it has its own date-range filter), so App holds no sales state.
  const [invoices, setInvoices] = useState(initialInvoices);
  const [usersList, setUsersList] = useState(initialUsers);

  const loadInventory = useCallback(async () => {
    setInventoryState({ loading: true, error: null });
    try {
      const data = await api.get('/api/inventory/items');
      setInventory(data.items || []);
      setInventoryState({ loading: false, error: null });
    } catch (err) {
      setInventoryState({ loading: false, error: err.message });
    }
  }, []);


  useEffect(() => {
    if (currentRoute === 'inventory') loadInventory();
  }, [currentRoute, loadInventory]);

  // Warm Demand Forecast in the background so its page opens filled. Never blocks or fails the app.
  useEffect(() => {
    const t = setTimeout(() => forecastApi.prefetch(), 1500);
    return () => clearTimeout(t);
  }, []);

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


  const handleAddInvoice = (newInv) => {
    setInvoices(prev => [newInv, ...prev]);
    showToast(`Invoice ${newInv.id} extracted & ERP synced`);
  };

  const handleAddUser = (newUser) => {
    setUsersList(prev => [...prev, newUser]);
    showToast(`User ${newUser.name} added successfully`);
  };

  // Saves to the database first; the list is reloaded from the backend afterwards.
  const handleAddItem = async (newItem) => {
    try {
      await api.post('/api/inventory/items', newItem);
      await loadInventory();
      showToast(`Item ${newItem.sku} saved to inventory`);
      return true;
    } catch (err) {
      showToast(`Item not saved: ${err.message}`, 'error');
      return false;
    }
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
              loading={inventoryState.loading}
              error={inventoryState.error}
              onRetry={loadInventory}
              onAddItem={handleAddItem} 
            />
          )}

          {currentRoute === 'trends' && <TrendsPage showToast={showToast} />}
          {currentRoute === 'forecast' && <ForecastPage showToast={showToast} />}
          
          {currentRoute === 'procurement' && (
            <Procurement 
              purchaseOrders={purchaseOrders} 
              onUpdateStatus={handleUpdatePOStatus} 
              onAddPO={handleAddPO} 
            />
          )}
          
          {currentRoute === 'sales' && (
            <Sales />
          )}
          
          {currentRoute === 'accounts' && (
            <Accounts 
              invoices={invoices} 
              onAddInvoice={handleAddInvoice} 
            />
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