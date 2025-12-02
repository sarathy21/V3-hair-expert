import React, { useState, useEffect, useMemo } from 'react';
import { app, auth, db, isDemoMode as firebaseDemo } from './firebaseConfig';
import { migrateLocalToFirestore } from './migrateData';
import { 
  collection,
  addDoc,
  onSnapshot,
  query,
  orderBy,
  deleteDoc,
  doc,
  serverTimestamp
} from 'firebase/firestore';
import { signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { 
  Wallet, 
  Smartphone, 
  TrendingDown, 
  Plus, 
  QrCode,
  ChevronLeft,
  ChevronRight,
  Store as StoreIcon,
  X,
  ArrowDown,
  ArrowUp,
  Scissors
} from 'lucide-react';

const STORAGE_KEY = "v3-salon-transactions";
const USERS_KEY = "v3-salon-users";
const CURRENT_USER_KEY = "v3-salon-current-user";

// Helper functions for local storage
const loadTransactions = () => {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    console.error("Error loading transactions:", e);
    return [];
  }
};

const saveTransactions = (transactions) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  } catch (e) {
    console.error("Error saving transactions:", e);
  }
};



export default function SalonManager() {
  const [transactions, setTransactions] = useState(loadTransactions());
  const [loading, setLoading] = useState(false);
  
  // View State
  const [viewMode, setViewMode] = useState('day'); 
  const [currentDate, setCurrentDate] = useState(new Date());
  const [showAddModal, setShowAddModal] = useState(false);

  // --- Users / Simple Login ---
  const [users, setUsers] = useState(loadUsers());
  const [currentUser, setCurrentUser] = useState(loadCurrentUser());
  const [showUserModal, setShowUserModal] = useState(false);
  // Payment filter: 'all' | 'cash' | 'gpay' | 'expense'
  const [paymentFilter, setPaymentFilter] = useState('all');

  // Save transactions & users to localStorage whenever they change
  useEffect(() => {
    saveTransactions(transactions);
  }, [transactions]);

  useEffect(() => {
    saveUsers(users);
  }, [users]);

  useEffect(() => {
    saveCurrentUser(currentUser);
  }, [currentUser]);

  // Ensure a user is selected if available; if no users exist, open user modal
  useEffect(() => {
    if (!currentUser && users.length > 0) {
      setCurrentUser(users[0]);
    }
    if (users.length === 0) {
      setShowUserModal(true);
    }
  }, []);

  // --- Firebase realtime sync (if configured) ---
  useEffect(() => {
    if (firebaseDemo) return;
    let unsubTrans = null;
    let unsubUsers = null;
    let unsubAuth = null;
    setLoading(true);
    try {
      // anonymous auth
      signInAnonymously(auth).catch((e) => console.error('Auth error', e));
      unsubAuth = onAuthStateChanged(auth, (u) => {
        // no-op for now; could set currentUser from auth if needed
      });

      const tq = query(collection(db, 'transactions'), orderBy('date', 'desc'), orderBy('createdAt', 'desc'));
      unsubTrans = onSnapshot(tq, (snap) => {
        const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        setTransactions(data);
        setLoading(false);
      }, (err) => {
        console.error('Transactions snapshot error', err);
        setLoading(false);
      });

      const uq = query(collection(db, 'users'), orderBy('name', 'asc'));
      unsubUsers = onSnapshot(uq, (snap) => {
        const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        setUsers(data);
      }, (err) => console.error('Users snapshot error', err));
    } catch (e) {
      console.error('Firebase sync failed', e);
      setLoading(false);
    }

    return () => {
      try { unsubTrans && unsubTrans(); } catch(_){}
      try { unsubUsers && unsubUsers(); } catch(_){}
      try { unsubAuth && unsubAuth(); } catch(_){}
    };
  }, []);

  // --- Handlers ---
  const handleAddTransaction = async (data) => {
    if (!firebaseDemo && db) {
      try {
        await addDoc(collection(db, 'transactions'), {
          ...data,
          createdAt: serverTimestamp()
        });
        setShowAddModal(false);
        return;
      } catch (e) {
        console.error('Error saving to Firestore:', e);
        alert('Could not save to cloud: ' + e.message);
        return;
      }
    }

    // Demo/local fallback
    const newTransaction = {
      ...data,
      id: Date.now().toString(),
    };
    setTransactions(prev => [newTransaction, ...prev]);
    setShowAddModal(false);
  };

  const handleDelete = async (id) => {
    if (!confirm('Remove this entry?')) return;
    if (!firebaseDemo && db) {
      try {
        await deleteDoc(doc(db, 'transactions', id));
        return;
      } catch (e) {
        console.error('Error deleting from Firestore:', e);
        alert('Could not delete from cloud: ' + e.message);
        return;
      }
    }
    setTransactions(prev => prev.filter(t => t.id !== id));
  };

  // --- Filtering Logic ---
  const filteredData = useMemo(() => {
    const targetStr = viewMode === 'day' 
      ? currentDate.toISOString().split('T')[0] 
      : currentDate.toISOString().slice(0, 7); 

    const filtered = transactions.filter(t => {
      if (!t.date) return false;
      const matchesDate = t.date.startsWith(targetStr);
      let matchesPayment = true;
      if (paymentFilter === 'cash') matchesPayment = t.method === 'cash';
      else if (paymentFilter === 'gpay') matchesPayment = t.method === 'gpay';
      else if (paymentFilter === 'expense') matchesPayment = t.type === 'expense';
      return matchesDate && matchesPayment;
    });
    
    const stats = filtered.reduce((acc, t) => {
      const amt = parseFloat(t.amount) || 0;
      if (t.type === 'income') {
        acc.income += amt;
        if (t.method === 'cash') acc.cash += amt;
        if (t.method === 'gpay') acc.gpay += amt;
      } else {
        acc.expense += amt;
      }
      return acc;
    }, { income: 0, expense: 0, cash: 0, gpay: 0 });

    return { transactions: filtered, stats };
  }, [transactions, viewMode, currentDate, paymentFilter]);

  const shiftDate = (direction) => {
    const newDate = new Date(currentDate);
    if (viewMode === 'day') {
      newDate.setDate(newDate.getDate() + direction);
    } else {
      newDate.setMonth(newDate.getMonth() + direction);
    }
    setCurrentDate(newDate);
  };

  if (loading) return <div className="flex h-screen items-center justify-center bg-gray-50 text-blue-600 font-medium animate-pulse">Loading Salon Business...</div>;

  return (
    <div className="flex flex-col h-screen bg-gray-50 max-w-md mx-auto shadow-2xl overflow-hidden font-sans relative">
      
      {/* Header */}
      <header className="bg-white px-4 py-3 flex justify-between items-center shadow-sm z-10 sticky top-0">
        <div className="flex items-center gap-3">
          <div className="bg-blue-600 p-2 rounded-full text-white">
            <StoreIcon size={20} />
          </div>
          <div>
            <h1 className="font-bold text-gray-800 text-lg leading-tight">V3 hair expert salon shop</h1>
            <div className="flex items-center text-xs text-green-600 font-medium">
              <span className="w-2 h-2 bg-green-500 rounded-full mr-1"></span>
              Open for Business
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowUserModal(true)} className="bg-white text-blue-700 px-3 py-1 rounded-full hover:bg-gray-100 transition-colors text-sm font-medium">
            Staff
          </button>
          <button className="bg-blue-50 text-blue-700 p-2 rounded-full hover:bg-blue-100 transition-colors">
            <QrCode size={20} />
          </button>
        </div>
      </header>

      {/* Blue Summary Card */}
      <div className="bg-blue-600 text-white p-4 pb-12 rounded-b-[2.5rem] shadow-md transition-all duration-300">
        <div className="flex justify-center mb-6">
          <div className="bg-blue-700/50 p-1 rounded-full flex items-center backdrop-blur-sm">
             <button 
              onClick={() => setViewMode('day')}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${viewMode === 'day' ? 'bg-white text-blue-700 shadow-sm' : 'text-blue-100'}`}
            >
              Day View
            </button>
            <button 
              onClick={() => setViewMode('month')}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${viewMode === 'month' ? 'bg-white text-blue-700 shadow-sm' : 'text-blue-100'}`}
            >
              Month View
            </button>
          </div>
        </div>

        <div className="flex justify-center gap-2 mb-4">
          <button onClick={() => setPaymentFilter('all')} className={`px-3 py-1 rounded-full text-sm font-medium ${paymentFilter === 'all' ? 'bg-white text-blue-700' : 'text-blue-100'}`}>All</button>
          <button onClick={() => setPaymentFilter('gpay')} className={`px-3 py-1 rounded-full text-sm font-medium ${paymentFilter === 'gpay' ? 'bg-white text-blue-700' : 'text-blue-100'}`}>GPay</button>
          <button onClick={() => setPaymentFilter('cash')} className={`px-3 py-1 rounded-full text-sm font-medium ${paymentFilter === 'cash' ? 'bg-white text-blue-700' : 'text-blue-100'}`}>Cash</button>
          <button onClick={() => setPaymentFilter('expense')} className={`px-3 py-1 rounded-full text-sm font-medium ${paymentFilter === 'expense' ? 'bg-white text-blue-700' : 'text-blue-100'}`}>Expense</button>
        </div>

        <div className="flex items-center justify-between mb-2 px-2 text-blue-100">
          <button onClick={() => shiftDate(-1)} className="p-1 hover:bg-blue-500/50 rounded-full"><ChevronLeft size={20} /></button>
          <span className="font-medium">
            {viewMode === 'day' 
              ? currentDate.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
              : currentDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
            }
          </span>
          <button onClick={() => shiftDate(1)} className="p-1 hover:bg-blue-500/50 rounded-full"><ChevronRight size={20} /></button>
        </div>

        <div className="text-center mb-4">
          <div className="text-blue-200 text-xs font-medium uppercase tracking-wider mb-1">
            {viewMode === 'day' ? 'Today\'s Collection' : 'Monthly Collection'}
          </div>
          <div className="text-4xl font-bold flex items-center justify-center gap-1">
            <span className="text-2xl opacity-80">₹</span>
            {filteredData.stats.income.toLocaleString()}
          </div>
        </div>

        <div className="flex gap-2 justify-center">
            <div className="bg-blue-500/40 backdrop-blur-md px-3 py-1.5 rounded-lg border border-blue-400/30 flex items-center gap-2">
                <Smartphone size={14} className="text-blue-200"/>
                <span className="text-sm font-bold">₹{filteredData.stats.gpay}</span>
            </div>
            <div className="bg-blue-500/40 backdrop-blur-md px-3 py-1.5 rounded-lg border border-blue-400/30 flex items-center gap-2">
                <Wallet size={14} className="text-amber-200"/>
                <span className="text-sm font-bold">₹{filteredData.stats.cash}</span>
            </div>
            {filteredData.stats.expense > 0 && (
              <div className="bg-red-500/30 backdrop-blur-md px-3 py-1.5 rounded-lg border border-red-400/30 flex items-center gap-2">
                  <TrendingDown size={14} className="text-red-200"/>
                  <span className="text-sm font-bold">-₹{filteredData.stats.expense}</span>
              </div>
            )}
        </div>
      </div>

      {/* Transaction List */}
      <main className="flex-1 -mt-6 px-4 pb-24 overflow-y-auto z-0">
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 min-h-[300px] overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex justify-between items-center bg-gray-50/50">
             <h3 className="font-bold text-gray-700 text-sm">Transactions</h3>
             <span className="text-xs text-gray-400">{filteredData.transactions.length} entries</span>
          </div>

          {filteredData.transactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400">
               <div className="bg-gray-100 p-4 rounded-full mb-3">
                 <StoreIcon size={24} className="opacity-30" />
               </div>
               <p className="text-sm">No payments found</p>
            </div>
          ) : (
            <div>
              {filteredData.transactions.map((t) => (
                <div key={t.id} className="flex items-center justify-between p-4 border-b border-gray-50 hover:bg-gray-50 transition-colors">
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 border-2 ${t.type === 'income' ? 'bg-white border-blue-100' : 'bg-red-50 border-red-100'}`}>
                      {t.type === 'income' ? (
                          <div className="text-xs font-bold text-blue-600 flex flex-col items-center leading-none">
                             {new Date(t.date).getDate()}
                             <span className="text-[9px] uppercase">{new Date(t.date).toLocaleString('default', { month: 'short' })}</span>
                          </div>
                      ) : (
                        <TrendingDown size={16} className="text-red-500" />
                      )}
                    </div>
                    <div>
                      <div className="font-bold text-gray-800 text-sm">{t.description}</div>
                      <div className="text-[10px] text-gray-400 mt-1">{t.createdByName ? `By ${t.createdByName}` : ''}</div>
                      <div className="text-xs text-gray-400 flex items-center gap-1">
                        {t.type === 'income' ? (
                          <>
                            {t.method === 'gpay' ? <Smartphone size={10} /> : <Wallet size={10} />}
                            <span className="capitalize">{t.method}</span>
                          </>
                        ) : 'Shop Expense'}
                        <span className="text-gray-300">•</span>
                        <span>{new Date(t.date).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>
                  
                  <div className="text-right">
                    <div className={`font-bold text-sm ${t.type === 'income' ? 'text-green-600' : 'text-gray-800'}`}>
                      {t.type === 'income' ? '+' : '-'} ₹{t.amount}
                    </div>
                    <button onClick={(e) => { e.stopPropagation(); handleDelete(t.id); }} className="text-[10px] text-red-300 hover:text-red-500 mt-1">
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* FAB */}
      <div className="fixed bottom-6 right-6 z-20">
        <button 
          onClick={() => setShowAddModal(true)}
          className="bg-blue-600 text-white p-4 rounded-2xl shadow-blue-500/40 shadow-xl flex items-center gap-2 hover:scale-105 active:scale-95 transition-all"
        >
          <Plus size={24} />
          <span className="font-bold pr-1">New Entry</span>
        </button>
      </div>

      {/* User Modal */}
      {showUserModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden">
            <div className="p-4 bg-gray-50 border-b border-gray-100 flex justify-between items-center">
              <h3 className="font-bold text-gray-800">Staff Login</h3>
              <button onClick={() => setShowUserModal(false)} className="p-1 bg-gray-200 rounded-full hover:bg-gray-300">
                <X size={16} className="text-gray-600" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div className="text-xs text-gray-500">Select your name (max 5 staff). Tap a name to switch user.</div>
              <div className="grid grid-cols-3 gap-2">
                {users.map((u) => (
                  <div key={u.id} className="relative">
                    <button onClick={() => { setCurrentUser(u); setShowUserModal(false); }} className={`w-full text-left p-3 rounded-lg border ${currentUser?.id === u.id ? 'border-blue-500 bg-blue-50' : 'border-gray-100 bg-gray-50'}`}>
                      <div className="font-bold text-sm">{u.name}</div>
                    </button>
                    <button
                      onClick={async (e) => {
                        e.stopPropagation();
                        if (!confirm(`Delete user '${u.name}'? This will not remove their past entries.`)) return;
                        if (!firebaseDemo && db) {
                          try {
                            await deleteDoc(doc(db, 'users', u.id));
                            if (currentUser?.id === u.id) setCurrentUser(null);
                            return;
                          } catch (err) {
                            console.error('Could not delete user from Firestore', err);
                            alert('Could not delete user: ' + err.message);
                            return;
                          }
                        }
                        setUsers(prev => prev.filter(x => x.id !== u.id));
                        if (currentUser?.id === u.id) setCurrentUser(null);
                      }}
                      className="absolute top-1 right-1 text-red-500 bg-white rounded-full p-1 hover:bg-red-50"
                      title={`Delete ${u.name}`}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M6.28 5.22a.75.75 0 011.06 0L10 7.88l2.66-2.66a.75.75 0 111.06 1.06L11.06 8.94l2.66 2.66a.75.75 0 11-1.06 1.06L10 10l-2.66 2.66a.75.75 0 11-1.06-1.06L8.94 8.94 6.28 6.28a.75.75 0 010-1.06z" clipRule="evenodd" />
                      </svg>
                    </button>
                  </div>
                ))}
                {users.length < 5 && (
                  <AddUserCard onCreate={async (name) => {
                    if (!firebaseDemo && db) {
                      try {
                        const ref = await addDoc(collection(db, 'users'), { name, createdAt: serverTimestamp() });
                        const newUser = { id: ref.id, name };
                        setCurrentUser(newUser);
                        setShowUserModal(false);
                        return;
                      } catch (err) {
                        console.error('Error creating user in Firestore', err);
                        alert('Could not create user: ' + err.message);
                        return;
                      }
                    }
                    const newUser = { id: Date.now().toString(), name };
                    setUsers(prev => [...prev, newUser]);
                    setCurrentUser(newUser);
                    setShowUserModal(false);
                  }} />
                )}
              </div>
              <div className="text-xs text-gray-400">Tip: if you're new, tap "+ Add" to create your user.</div>
              {firebaseDemo && <div className="mt-4 pt-3 border-t border-gray-100">
                <button
                  onClick={async () => {
                    await migrateLocalToFirestore();
                    setShowUserModal(false);
                  }}
                  className="w-full bg-blue-600 text-white py-2 px-3 rounded-lg font-medium hover:bg-blue-700 text-sm"
                >
                  🔄 Migrate Local Data to Cloud
                </button>
                <p className="text-xs text-gray-500 mt-2">Once clicked, all your local transactions and staff will be moved to Firestore.</p>
              </div>}
            </div>
          </div>
        </div>
      )}

      {/* Add Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden animate-in slide-in-from-bottom-10">
            <div className="p-4 bg-gray-50 border-b border-gray-100 flex justify-between items-center">
              <h3 className="font-bold text-gray-800">Add Transaction</h3>
              <button onClick={() => setShowAddModal(false)} className="p-1 bg-gray-200 rounded-full hover:bg-gray-300">
                <X size={16} className="text-gray-600" />
              </button>
            </div>
            <div className="p-4">
               <AddTransactionForm 
                  defaultDate={currentDate.toISOString().split('T')[0]} 
                  onSave={handleAddTransaction} 
                  onCancel={() => setShowAddModal(false)} 
                  users={users}
                  currentUser={currentUser}
                />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Sub Components ---

const AddTransactionForm = ({ onSave, defaultDate, onCancel, users = [], currentUser = null }) => {
  const [type, setType] = useState('income');
  const [method, setMethod] = useState('gpay'); 
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [staffId, setStaffId] = useState(currentUser?.id || (users[0] && users[0].id) || '');

  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!amount) return;
    if (isSaving) return;

    const staff = users.find(u => u.id === staffId) || null;

    const payload = {
      type,
      method: type === 'income' ? method : null,
      amount: parseFloat(amount),
      description: description || (type === 'income' ? 'Customer Service' : 'Expense'),
      date,
      createdBy: staff ? staff.id : (currentUser ? currentUser.id : 'guest'),
      createdByName: staff ? staff.name : (currentUser ? currentUser.name : 'Guest')
    };

    try {
      setIsSaving(true);
      const res = onSave(payload);
      if (res && typeof res.then === 'function') {
        await res;
      }
      // Ensure parent or this form closes the modal
      if (onCancel) onCancel();
    } catch (err) {
      console.error('Save failed in form handler', err);
      alert('Save failed: ' + (err?.message || err));
    } finally {
      setIsSaving(false);
    }
  };

  const quickAmounts = [50, 100, 150, 200, 500];

  const services = [
    { name: "Haircut only", price: 200 },
    { name: "Deep Fade Cut", price: 250 },
    { name: "Kid's Haircut", price: 180 },
    { name: "Hair Cut & Shave", price: 300 },
    { name: "Haircut & Trim Shape", price: 300 },
    { name: "Clean Shave", price: 100 },
    { name: "Trim & Shape", price: 120 },
    { name: "Hair Fixing", price: 400 },
    { name: "Haircut + Fruit Dye + Wash", price: 500 },
    { name: "Haircut + Shave + Dye + Wash", price: 700 },
    { name: "Fruit Dye only + Wash", price: 400 },
    { name: "LOREAL Dye + Wash", price: 600 },
    { name: "Haircut + LOREAL Dye + Wash", price: 1000 },
    { name: "Hair Straightening & Smoothening", price: 3500 },
    { name: "RAAGA De Tan", price: 550 },
    { name: "Ozone De Tan", price: 400 },
    { name: "Head Massage only", price: 300 },
    { name: "Haircut + Head Massage", price: 500 },
    { name: "Haircut + Shave + Head Massage + Hair Wash", price: 750 },
    { name: "Foot Reflexology Massage", price: 1300 },
    { name: "Hair Spa only", price: 700 },
    { name: "Facial Wine", price: 1500 },
    { name: "Groom Facial", price: 2500 },
    { name: "Ozone Groom Facial", price: 3000 }
  ];

  const handleServiceSelect = (e) => {
    const selectedName = e.target.value;
    const service = services.find(s => s.name === selectedName);
    if (service) {
      setAmount(service.price.toString());
      setDescription(service.name);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* Segmented Control */}
      <div className="flex bg-gray-100 p-1 rounded-xl">
        <button
          type="button"
          onClick={() => setType('income')}
          className={`flex-1 py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-all ${type === 'income' ? 'bg-white text-green-700 shadow-sm' : 'text-gray-400'}`}
        >
          <ArrowDown size={16} /> Received
        </button>
        <button
          type="button"
          onClick={() => setType('expense')}
          className={`flex-1 py-2 rounded-lg text-sm font-bold flex items-center justify-center gap-2 transition-all ${type === 'expense' ? 'bg-white text-red-600 shadow-sm' : 'text-gray-400'}`}
        >
           Paid / Expense <ArrowUp size={16} />
        </button>
      </div>

      {type === 'income' && (
        <div className="relative">
          <div className="absolute top-3 left-3 text-gray-400">
            <Scissors size={20} />
          </div>
          <select 
            onChange={handleServiceSelect}
            className="w-full pl-10 pr-4 py-3 bg-blue-50 border border-blue-100 rounded-xl text-sm font-medium text-blue-900 focus:ring-2 focus:ring-blue-500 outline-none appearance-none"
            defaultValue=""
          >
            <option value="" disabled>-- Select Service to Autofill --</option>
            {services.map((s, idx) => (
              <option key={idx} value={s.name}>
                {s.name} - ₹{s.price}
              </option>
            ))}
          </select>
          <div className="absolute top-4 right-4 text-blue-400 pointer-events-none">
            <ChevronRight size={16} className="rotate-90" />
          </div>
        </div>
      )}

      <div className="relative">
        <div className="absolute top-3 left-3 text-gray-400 font-bold text-xl">₹</div>
        <input 
          type="number" 
          value={amount} 
          onChange={(e) => setAmount(e.target.value)} 
          className="w-full pl-8 pr-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-2xl font-bold text-gray-800 focus:ring-2 focus:ring-blue-500 outline-none"
          placeholder="0"
          autoFocus={type === 'expense'} 
          required
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        {quickAmounts.map(amt => (
          <button 
            key={amt}
            type="button"
            onClick={() => setAmount(amt.toString())}
            className="px-3 py-1 bg-gray-100 border border-gray-200 rounded-full text-xs font-semibold text-gray-600 whitespace-nowrap active:bg-blue-100 active:text-blue-700"
          >
            + ₹{amt}
          </button>
        ))}
      </div>

      {type === 'income' && (
        <div className="grid grid-cols-2 gap-3">
          <label className={`border-2 rounded-xl p-3 flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${method === 'gpay' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-gray-100 text-gray-400'}`}>
            <input type="radio" name="method" className="hidden" checked={method === 'gpay'} onChange={() => setMethod('gpay')} />
            <Smartphone size={20} />
            <span className="text-xs font-bold">GPay / UPI</span>
          </label>
          <label className={`border-2 rounded-xl p-3 flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${method === 'cash' ? 'border-amber-500 bg-amber-50 text-amber-700' : 'border-gray-100 text-gray-400'}`}>
            <input type="radio" name="method" className="hidden" checked={method === 'cash'} onChange={() => setMethod('cash')} />
            <Wallet size={20} />
            <span className="text-xs font-bold">Cash</span>
          </label>
        </div>
      )}

      {users && users.length > 0 && (
        <div>
          <label className="text-xs text-gray-500 mb-1 block">Staff</label>
          <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className="w-full border border-gray-200 bg-gray-50 rounded-xl p-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none">
            <option value="">-- Who Performed --</option>
            {users.map(u => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </div>
      )}

      <input 
        type="text" 
        value={description} 
        onChange={(e) => setDescription(e.target.value)} 
        className="w-full border border-gray-200 bg-gray-50 rounded-xl p-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
        placeholder={type === 'income' ? "Description (e.g. Haircut)" : "Item Name (e.g. Tea)"}
      />
      
      <input 
        type="date" 
        value={date} 
        onChange={(e) => setDate(e.target.value)} 
        className="w-full border border-gray-200 bg-gray-50 rounded-xl p-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none"
      />

      <button type="submit" disabled={isSaving} className="w-full bg-blue-600 text-white py-4 rounded-xl font-bold shadow-lg active:scale-95 transition-transform mt-2 disabled:opacity-60">
        {isSaving ? 'Saving...' : 'Save Transaction'}
      </button>
    </form>
  );
};

const loadUsers = () => {
  try {
    const data = localStorage.getItem(USERS_KEY);
    return data ? JSON.parse(data) : [];
  } catch (e) {
    console.error('Error loading users:', e);
    return [];
  }
};

const saveUsers = (users) => {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch (e) {
    console.error('Error saving users:', e);
  }
};

const loadCurrentUser = () => {
  try {
    const data = localStorage.getItem(CURRENT_USER_KEY);
    return data ? JSON.parse(data) : null;
  } catch (e) {
    console.error('Error loading current user:', e);
    return null;
  }
};

const saveCurrentUser = (u) => {
  try {
    if (u) localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(u));
    else localStorage.removeItem(CURRENT_USER_KEY);
  } catch (e) {
    console.error('Error saving current user:', e);
  }
};

// Small helper component to add a new user inline in the modal
const AddUserCard = ({ onCreate }) => {
  const [name, setName] = useState('');
  const handle = (e) => {
    e.preventDefault();
    const v = name.trim();
    if (!v) return;
    onCreate(v);
    setName('');
  };
  return (
    <form onSubmit={handle} className="p-3 rounded-lg border border-dashed border-gray-200 flex items-center gap-2">
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="+ Add" className="px-2 py-1 rounded-md border w-full text-sm" />
      <button className="bg-blue-600 text-white px-3 py-1 rounded-md text-sm">Add</button>
    </form>
  );
};