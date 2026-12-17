import React, { useState, useRef, useEffect } from 'react';
import { MapPin, Bell, User, Settings, LogOut, Menu, ChevronDown, Check } from 'lucide-react';
import { useCurrentUser, DEV_ROLE_SWITCHER } from '../../lib/auth/CurrentUserContext';

// The database enum is admin | manager | staff.
const ACTING_ROLES = [
  { id: 'manager', label: 'Manager', profileRole: 'manager' },
  { id: 'staff', label: 'Staff', profileRole: 'staff' },
];

function initialsOf(name) {
  const words = (name || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '??';
  return words.map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

export function TopHeader({ currentRoute, setIsMobileOpen }) {
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [switchError, setSwitchError] = useState(null);
  const [switching, setSwitching] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef(null);
  const { profile, user, actAs, signOut } = useCurrentUser();

  // Nothing renders this header unless someone is signed in, so there is no
  // prototype fallback any more. A blank name means a row with no name set.
  const displayName = user?.name || profile?.full_name || 'Unnamed user';
  const displayRole = profile?.role
    ? profile.role.charAt(0).toUpperCase() + profile.role.slice(1)
    : '';
  const initials = initialsOf(displayName);

  const handleActAs = async (roleId) => {
    setSwitching(true);
    setSwitchError(null);
    const { error } = await actAs(roleId);
    if (error) setSwitchError(error);
    setSwitching(false);
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    // Clears the token locally even if the backend call fails, so a person
    // who asks to sign out always ends up signed out.
    await signOut();
    setShowProfileMenu(false);
    setSigningOut(false);
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const formatTitle = (route) => {
    switch(route) {
      case 'dashboard': return 'Dashboard';
      case 'inventory': return 'Inventory & Stock';
      case 'procurement': return 'Procurement & Purchase Orders';
      case 'owner': return 'Owner console';
      case 'discovery': return 'Find New Suppliers';
      case 'sales': return 'Sales & POS Terminal';
      case 'accounts': return 'Accounts & Invoices';
      case 'settings': return 'System Settings';
      case 'users': return 'User Management';
      default: return 'Dashboard';
    }
  };

  return (
    <header className="sticky top-0 z-30 bg-page/90 backdrop-blur-md h-20 px-4 md:px-8 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button 
          onClick={() => setIsMobileOpen(true)}
          aria-label="Open menu"
          className="md:hidden grid place-items-center w-11 h-11 flex-shrink-0 rounded-2xl bg-white text-ink-700 hover:text-ink-900"
        >
          <Menu className="w-5 h-5" />
        </button>
        <h1 className="text-[17px] leading-tight font-bold text-ink-900 capitalize">
          {formatTitle(currentRoute)}
        </h1>
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        {/* Store, and whether it is connected */}
        <div className="hidden sm:flex items-center gap-2 h-11 px-4 rounded-2xl bg-white text-sm font-semibold text-ink-800">
          <MapPin className="w-4 h-4 text-iris-600" />
          <span>Margao Store #1</span>
          <span className="hidden lg:flex items-center gap-1.5 pl-3 ml-1 border-l border-ink-200 font-medium text-ink-500">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            Connected
          </span>
        </div>

        {/* Notifications */}
        <button aria-label="Notifications" className="relative grid place-items-center w-11 h-11 rounded-2xl bg-white text-ink-700 hover:text-iris-700">
          <Bell className="w-5 h-5" />
          <span className="absolute top-2.5 right-2.5 w-2.5 h-2.5 bg-rose-500 rounded-full border-2 border-white"></span>
        </button>

        {/* User Profile Dropdown */}
        <div className="relative" ref={menuRef}>
          <button 
            onClick={() => setShowProfileMenu(!showProfileMenu)}
            aria-label="Your account"
            aria-expanded={showProfileMenu}
            className="flex items-center gap-2.5 h-11 p-1 md:pr-3 rounded-2xl bg-white outline-none focus-visible:ring-2 focus-visible:ring-iris-400"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-iris-500 to-iris-600 text-white font-bold text-sm flex items-center justify-center">
              {initials}
            </div>
            <div className="hidden md:block text-left">
              <span className="text-sm font-bold text-ink-900 block leading-tight">{displayName}</span>
              <span className="text-xs leading-tight text-ink-500 block">{displayRole}</span>
            </div>
            <ChevronDown className="w-4 h-4 text-ink-400 hidden md:block" />
          </button>

          {showProfileMenu && (
            <div className="absolute right-0 mt-2 w-64 bg-white rounded-3xl shadow-[0_18px_50px_-12px_rgba(40,34,110,0.35)] p-2 z-50">
              <div className="px-3 pt-2 pb-3 mb-1 border-b border-ink-100">
                <p className="font-bold text-ink-900">{displayName}</p>
                <p className="text-[13px] text-ink-500 truncate">{user?.email}</p>
              </div>
              {DEV_ROLE_SWITCHER && (
                <div className="px-3 py-2 mb-1 border-b border-ink-100">
                  <p className="text-xs font-semibold text-amber-700 mb-1">
                    Acting as (dev only)
                  </p>
                  {ACTING_ROLES.map(r => (
                    <button
                      key={r.id}
                      disabled={switching}
                      onClick={() => handleActAs(r.id)}
                      className="w-full flex items-center justify-between px-2 py-1.5 text-sm font-medium text-ink-700 rounded-xl hover:bg-iris-50 disabled:opacity-50"
                    >
                      {r.label}
                      {profile?.role === r.profileRole && <Check className="w-4 h-4 text-iris-600" />}
                    </button>
                  ))}
                  {switchError && <p className="text-xs text-rose-600 mt-1">{switchError}</p>}
                </div>
              )}
              <button className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-sm font-medium text-ink-700 hover:bg-iris-50">
                <User className="w-4 h-4 text-ink-400" /> Profile
              </button>
              <button className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-sm font-medium text-ink-700 hover:bg-iris-50">
                <Settings className="w-4 h-4 text-ink-400" /> Preferences
              </button>
              <div className="border-t border-ink-100 my-1"></div>
              <button 
                onClick={handleSignOut}
                disabled={signingOut}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-sm text-rose-700 hover:bg-rose-50 font-medium disabled:opacity-50"
              >
                <LogOut className="w-4 h-4 text-rose-500" /> {signingOut ? 'Signing out…' : 'Sign out'}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}