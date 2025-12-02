/**
 * Migration helper: Push localStorage data to Firestore
 * Run this in the browser console or call it from the app when user confirms migration
 * Usage in browser console:
 *   1. Open Developer Tools (F12)
 *   2. Go to Console tab
 *   3. Copy and paste this code, then call: migrateLocalToFirestore()
 */

import { db, isDemoMode } from './firebaseConfig.js';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';

export async function migrateLocalToFirestore() {
  if (isDemoMode) {
    console.error('❌ Firebase not configured. Please add VITE_FIREBASE_* env vars and restart.');
    return;
  }

  try {
    console.log('🔄 Starting migration from localStorage to Firestore...');

    // Migrate transactions
    const transactionsJson = localStorage.getItem('v3-salon-transactions');
    if (transactionsJson) {
      const transactions = JSON.parse(transactionsJson);
      console.log(`📝 Found ${transactions.length} transactions. Migrating...`);

      for (const tx of transactions) {
        await addDoc(collection(db, 'transactions'), {
          type: tx.type || 'income',
          method: tx.method || 'gpay',
          amount: tx.amount || 0,
          description: tx.description || '',
          date: tx.date || new Date().toISOString().split('T')[0],
          createdBy: tx.createdBy || 'unknown',
          createdByName: tx.createdByName || 'Unknown',
          createdAt: serverTimestamp(),
        });
      }
      console.log(`✅ ${transactions.length} transactions migrated.`);
    } else {
      console.log('ℹ️ No transactions found in localStorage.');
    }

    // Migrate users
    const usersJson = localStorage.getItem('v3-salon-users');
    if (usersJson) {
      const users = JSON.parse(usersJson);
      console.log(`👥 Found ${users.length} users. Migrating...`);

      for (const user of users) {
        await addDoc(collection(db, 'users'), {
          name: user.name || 'Unknown',
          createdAt: serverTimestamp(),
        });
      }
      console.log(`✅ ${users.length} users migrated.`);
    } else {
      console.log('ℹ️ No users found in localStorage.');
    }

    console.log('🎉 Migration complete! Firestore is now your source of truth.');
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
  }
}
