// import { useEffect, useMemo, useState } from 'react';

// type PlanTier = 'FREE' | 'PRO';
// type AccountStatus = 'ACTIVE' | 'REMOVED';
// type UserRole = 'Recycler' | 'Trader / Supplier' | 'Manufacturer';

// interface PlatformUser {
//   id: string;
//   fullName: string;
//   firmName: string;
//   role: UserRole;
//   mobile: string;
//   city: string;
//   state: string;
//   plan: PlanTier;
//   proExpiresAt: string | null;
//   verified: boolean;
//   status: AccountStatus;
// }

// interface AuditEntry {
//   id: string;
//   timestamp: string;
//   adminName: string;
//   action: string;
//   targetUser: string;
// }

// const API_BASE = 'http://192.168.1.38:4000/api';

// function formatLogTime(iso: string): string {
//   const parsed = new Date(iso);
//   if (Number.isNaN(parsed.getTime())) return iso;
//   return parsed.toLocaleTimeString([], {
//     hour: '2-digit',
//     minute: '2-digit',
//     second: '2-digit',
//   });
// }

// export function App() {
//   const [users, setUsers] = useState<PlatformUser[]>([]);
//   const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [busyUserId, setBusyUserId] = useState<string | null>(null);
//   const [apiError, setApiError] = useState<string | null>(null);

//   const [search, setSearch] = useState('');
//   const [filterPlan, setFilterPlan] = useState<'ALL' | PlanTier | 'REMOVED'>('ALL');
//   const [pinModalUser, setPinModalUser] = useState<PlatformUser | null>(null);
//   const [newPin, setNewPin] = useState('');
//   const [pinError, setPinError] = useState('');

//   const loadDashboard = async () => {
//     try {
//       setApiError(null);
//       const res = await fetch(`${API_BASE}/admin/dashboard`);
//       if (!res.ok) throw new Error('Failed to load dashboard data');
//       const data = await res.json();
//       setUsers(data.users || []);
//       setAuditLog(data.auditLogs || []);
//     } catch {
//       setApiError(
//         'Cannot reach Backend API on http://192.168.1.38:4000. Make sure your backend server is running.'
//       );
//     } finally {
//       setLoading(false);
//     }
//   };

//   useEffect(() => {
//     loadDashboard();
//   }, []);

//   const runUserAction = async (
//     userId: string,
//     endpoint: string,
//     body?: Record<string, unknown>
//   ) => {
//     try {
//       setBusyUserId(userId);
//       setApiError(null);
//       const res = await fetch(`${API_BASE}/admin/users/${userId}/${endpoint}`, {
//         method: 'POST',
//         headers: { 'Content-Type': 'application/json' },
//         body: body ? JSON.stringify(body) : undefined,
//       });
//       const data = await res.json();
//       if (!res.ok) {
//         throw new Error(data.error || 'Action failed');
//       }
//       if (data.user) {
//         setUsers((prev) => prev.map((u) => (u.id === userId ? data.user : u)));
//       }
//       if (data.auditLogs) {
//         setAuditLog(data.auditLogs);
//       }
//     } catch (err) {
//       setApiError(err instanceof Error ? err.message : 'Network error');
//     } finally {
//       setBusyUserId(null);
//     }
//   };

//   const openPinReset = (user: PlatformUser) => {
//     setPinModalUser(user);
//     setNewPin('');
//     setPinError('');
//   };

//   const confirmPinReset = async () => {
//     if (!pinModalUser) return;
//     if (!/^\d{6}$/.test(newPin)) {
//       setPinError('Enter an exact 6-digit numeric PIN');
//       return;
//     }
//     await runUserAction(pinModalUser.id, 'reset-pin', { newPin });
//     setPinModalUser(null);
//     setNewPin('');
//   };

//   const filteredUsers = useMemo(() => {
//     return users.filter((u) => {
//       if (filterPlan === 'PRO' && (u.plan !== 'PRO' || u.status !== 'ACTIVE')) return false;
//       if (filterPlan === 'FREE' && (u.plan !== 'FREE' || u.status !== 'ACTIVE')) return false;
//       if (filterPlan === 'REMOVED' && u.status !== 'REMOVED') return false;

//       const q = search.trim().toLowerCase();
//       if (!q) return true;
//       return (
//         u.fullName.toLowerCase().includes(q) ||
//         u.firmName.toLowerCase().includes(q) ||
//         u.mobile.includes(q) ||
//         u.city.toLowerCase().includes(q)
//       );
//     });
//   }, [users, search, filterPlan]);

//   const stats = useMemo(() => {
//     const activeUsers = users.filter((u) => u.status === 'ACTIVE');
//     return {
//       total: users.length,
//       proCount: activeUsers.filter((u) => u.plan === 'PRO').length,
//       verifiedCount: activeUsers.filter((u) => u.verified).length,
//       removedCount: users.filter((u) => u.status === 'REMOVED').length,
//     };
//   }, [users]);

//   return (
//     <div style={styles.page}>
//       {/* Top Bar */}
//       <header style={styles.topBar}>
//         <div>
//           <h1 style={styles.heading}>Plastic Scrap Admin Panel</h1>
//           <p style={styles.subheading}>
//             Connected to Live Backend API • Pro Subscriptions, Verification, PIN Resets & Access Control
//           </p>
//         </div>
//         <div style={styles.topRight}>
//           <button type="button" onClick={loadDashboard} style={styles.refreshBtn}>
//             Refresh Data
//           </button>
//           <span style={styles.envBadge}>API CONNECTED</span>
//         </div>
//       </header>

//       {/* Connection / Error Banner */}
//       {apiError && (
//         <div style={styles.errorBanner}>
//           <span>{apiError}</span>
//           <button type="button" onClick={loadDashboard} style={styles.retryBtn}>
//             Retry
//           </button>
//         </div>
//       )}

//       {/* Summary Cards */}
//       <section style={styles.statsGrid}>
//         <div style={styles.statCard}>
//           <div style={styles.statLabel}>Total Users</div>
//           <div style={styles.statValue}>{stats.total}</div>
//         </div>
//         <div style={styles.statCard}>
//           <div style={styles.statLabel}>Active Pro</div>
//           <div style={{ ...styles.statValue, color: '#1B7F4B' }}>{stats.proCount}</div>
//         </div>
//         <div style={styles.statCard}>
//           <div style={styles.statLabel}>Verified Firms</div>
//           <div style={{ ...styles.statValue, color: '#0F766E' }}>{stats.verifiedCount}</div>
//         </div>
//         <div style={styles.statCard}>
//           <div style={styles.statLabel}>Removed Accounts</div>
//           <div style={{ ...styles.statValue, color: '#B91C1C' }}>{stats.removedCount}</div>
//         </div>
//       </section>

//       {/* Search & Filter Toolbar */}
//       <section style={styles.toolbar}>
//         <input
//           type="text"
//           placeholder="Search by firm, name, mobile, or city..."
//           value={search}
//           onChange={(e) => setSearch(e.target.value)}
//           style={styles.searchInput}
//         />

//         <div style={styles.filterGroup}>
//           {(['ALL', 'PRO', 'FREE', 'REMOVED'] as const).map((tab) => {
//             const active = filterPlan === tab;
//             return (
//               <button
//                 key={tab}
//                 type="button"
//                 onClick={() => setFilterPlan(tab)}
//                 style={{
//                   ...styles.filterBtn,
//                   backgroundColor: active ? '#1B7F4B' : '#FFFFFF',
//                   color: active ? '#FFFFFF' : '#334155',
//                 }}
//               >
//                 {tab === 'ALL'
//                   ? 'All'
//                   : tab === 'PRO'
//                     ? 'Pro Active'
//                     : tab === 'FREE'
//                       ? 'Free'
//                       : 'Removed'}
//               </button>
//             );
//           })}
//         </div>
//       </section>

//       {/* Users Table */}
//       <section style={styles.card}>
//         <h2 style={styles.sectionTitle}>User Permissions & Subscriptions</h2>
//         {loading ? (
//           <div style={styles.emptyCell}>Loading users from backend...</div>
//         ) : (
//           <div style={styles.tableWrap}>
//             <table style={styles.table}>
//               <thead>
//                 <tr style={styles.theadRow}>
//                   <th style={styles.th}>User / Firm</th>
//                   <th style={styles.th}>Mobile & City</th>
//                   <th style={styles.th}>Role</th>
//                   <th style={styles.th}>Plan & Expiry</th>
//                   <th style={styles.th}>KYC / Status</th>
//                   <th style={styles.th}>Admin Actions</th>
//                 </tr>
//               </thead>
//               <tbody>
//                 {filteredUsers.map((user) => {
//                   const isRemoved = user.status === 'REMOVED';
//                   const isBusy = busyUserId === user.id;
//                   return (
//                     <tr
//                       key={user.id}
//                       style={{
//                         ...styles.tr,
//                         backgroundColor: isRemoved ? '#FEF2F2' : '#FFFFFF',
//                         opacity: isBusy ? 0.65 : 1,
//                       }}
//                     >
//                       <td style={styles.td}>
//                         <div style={styles.firmText}>{user.firmName}</div>
//                         <div style={styles.subText}>
//                           {user.fullName} • {user.id}
//                         </div>
//                       </td>
//                       <td style={styles.td}>
//                         <div>+91 {user.mobile}</div>
//                         <div style={styles.subText}>
//                           {user.city}, {user.state}
//                         </div>
//                       </td>
//                       <td style={styles.td}>{user.role}</td>
//                       <td style={styles.td}>
//                         <span
//                           style={{
//                             ...styles.badge,
//                             backgroundColor: user.plan === 'PRO' ? '#FEF3C7' : '#E2E8F0',
//                             color: user.plan === 'PRO' ? '#92400E' : '#334155',
//                           }}
//                         >
//                           {user.plan}
//                         </span>
//                         <div style={styles.subText}>
//                           {user.proExpiresAt ? `Expires: ${user.proExpiresAt}` : 'No Pro expiry'}
//                         </div>
//                       </td>
//                       <td style={styles.td}>
//                         <div style={styles.statusStack}>
//                           <span
//                             style={{
//                               ...styles.badge,
//                               backgroundColor: user.verified ? '#DCFCE7' : '#F1F5F9',
//                               color: user.verified ? '#166534' : '#64748B',
//                             }}
//                           >
//                             {user.verified ? 'Verified' : 'Unverified'}
//                           </span>
//                           <span
//                             style={{
//                               ...styles.badge,
//                               backgroundColor: isRemoved ? '#FEE2E2' : '#E0F2FE',
//                               color: isRemoved ? '#991B1B' : '#075985',
//                             }}
//                           >
//                             {user.status}
//                           </span>
//                         </div>
//                       </td>
//                       <td style={styles.td}>
//                         <div style={styles.actionsWrap}>
//                           <button
//                             type="button"
//                             disabled={isBusy}
//                             onClick={() => runUserAction(user.id, 'extend-pro', { days: 30 })}
//                             style={styles.btnPro}
//                           >
//                             +30d Pro
//                           </button>
//                           <button
//                             type="button"
//                             disabled={isBusy}
//                             onClick={() => runUserAction(user.id, 'extend-pro', { days: 90 })}
//                             style={styles.btnPro}
//                           >
//                             +90d Pro
//                           </button>
//                           {user.plan === 'PRO' && !isRemoved && (
//                             <button
//                               type="button"
//                               disabled={isBusy}
//                               onClick={() => runUserAction(user.id, 'downgrade')}
//                               style={styles.btnNeutral}
//                             >
//                               Set Free
//                             </button>
//                           )}
//                           <button
//                             type="button"
//                             disabled={isBusy}
//                             onClick={() => runUserAction(user.id, 'toggle-verify')}
//                             style={styles.btnVerify}
//                           >
//                             {user.verified ? 'Unverify' : 'Verify'}
//                           </button>
//                           <button
//                             type="button"
//                             disabled={isBusy}
//                             onClick={() => openPinReset(user)}
//                             style={styles.btnNeutral}
//                           >
//                             Reset PIN
//                           </button>
//                           <button
//                             type="button"
//                             disabled={isBusy}
//                             onClick={() => runUserAction(user.id, 'toggle-status')}
//                             style={isRemoved ? styles.btnRestore : styles.btnDanger}
//                           >
//                             {isRemoved ? 'Restore User' : 'Remove User'}
//                           </button>
//                         </div>
//                       </td>
//                     </tr>
//                   );
//                 })}
//                 {filteredUsers.length === 0 && (
//                   <tr>
//                     <td colSpan={6} style={styles.emptyCell}>
//                       No users match the current search or filter.
//                     </td>
//                   </tr>
//                 )}
//               </tbody>
//             </table>
//           </div>
//         )}
//       </section>

//       {/* Audit Log */}
//       <section style={styles.card}>
//         <h2 style={styles.sectionTitle}>Admin Audit Log (Live from Backend)</h2>
//         <div style={styles.logList}>
//           {auditLog.map((entry) => (
//             <div key={entry.id} style={styles.logItem}>
//               <span style={styles.logTime}>{formatLogTime(entry.timestamp)}</span>
//               <span style={styles.logAction}>{entry.action}</span>
//               <span style={styles.logTarget}>→ {entry.targetUser}</span>
//             </div>
//           ))}
//         </div>
//       </section>

//       {/* Reset PIN Modal */}
//       {pinModalUser && (
//         <div style={styles.modalBackdrop}>
//           <div style={styles.modalCard}>
//             <h3 style={styles.modalTitle}>Reset 6-Digit PIN</h3>
//             <p style={styles.modalSub}>
//               Target: <strong>{pinModalUser.firmName}</strong> (+91 {pinModalUser.mobile})
//             </p>
//             <input
//               type="text"
//               inputMode="numeric"
//               maxLength={6}
//               placeholder="Enter new 6-digit PIN"
//               value={newPin}
//               onChange={(e) => {
//                 setNewPin(e.target.value.replace(/\D/g, ''));
//                 setPinError('');
//               }}
//               style={styles.pinInput}
//             />
//             {pinError && <div style={styles.errorText}>{pinError}</div>}
//             <div style={styles.modalActions}>
//               <button
//                 type="button"
//                 onClick={() => setPinModalUser(null)}
//                 style={styles.btnNeutral}
//               >
//                 Cancel
//               </button>
//               <button type="button" onClick={confirmPinReset} style={styles.btnPro}>
//                 Save New PIN
//               </button>
//             </div>
//           </div>
//         </div>
//       )}
//     </div>
//   );
// }

// const styles: Record<string, React.CSSProperties> = {
//   page: {
//     minHeight: '100vh',
//     backgroundColor: '#F1F5F9',
//     padding: '24px',
//     fontFamily: 'system-ui, -apple-system, sans-serif',
//     color: '#0F172A',
//   },
//   topBar: {
//     display: 'flex',
//     justifyContent: 'space-between',
//     alignItems: 'center',
//     flexWrap: 'wrap',
//     gap: '12px',
//     marginBottom: '20px',
//   },
//   topRight: { display: 'flex', alignItems: 'center', gap: '10px' },
//   heading: { margin: 0, fontSize: '24px', fontWeight: 700, color: '#1B7F4B' },
//   subheading: { margin: '4px 0 0', fontSize: '13px', color: '#475569' },
//   refreshBtn: {
//     backgroundColor: '#FFFFFF',
//     color: '#0F172A',
//     border: '1px solid #CBD5E1',
//     borderRadius: '8px',
//     padding: '7px 12px',
//     fontSize: '12px',
//     fontWeight: 600,
//     cursor: 'pointer',
//   },
//   envBadge: {
//     backgroundColor: '#1B7F4B',
//     color: '#FFFFFF',
//     fontSize: '12px',
//     fontWeight: 700,
//     padding: '6px 12px',
//     borderRadius: '999px',
//   },
//   errorBanner: {
//     display: 'flex',
//     justifyContent: 'space-between',
//     alignItems: 'center',
//     gap: '12px',
//     backgroundColor: '#FEF2F2',
//     color: '#991B1B',
//     border: '1px solid #FECACA',
//     borderRadius: '10px',
//     padding: '12px 16px',
//     marginBottom: '16px',
//     fontSize: '13px',
//     fontWeight: 600,
//   },
//   retryBtn: {
//     backgroundColor: '#DC2626',
//     color: '#FFFFFF',
//     border: 'none',
//     borderRadius: '6px',
//     padding: '6px 12px',
//     fontSize: '12px',
//     fontWeight: 600,
//     cursor: 'pointer',
//   },
//   statsGrid: {
//     display: 'grid',
//     gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
//     gap: '14px',
//     marginBottom: '18px',
//   },
//   statCard: {
//     backgroundColor: '#FFFFFF',
//     borderRadius: '10px',
//     padding: '16px',
//     border: '1px solid #E2E8F0',
//   },
//   statLabel: { fontSize: '12px', fontWeight: 600, color: '#64748B' },
//   statValue: { fontSize: '26px', fontWeight: 700, marginTop: '6px' },
//   toolbar: {
//     display: 'flex',
//     justifyContent: 'space-between',
//     alignItems: 'center',
//     flexWrap: 'wrap',
//     gap: '12px',
//     marginBottom: '16px',
//   },
//   searchInput: {
//     minWidth: '260px',
//     flex: '1 1 280px',
//     padding: '10px 14px',
//     borderRadius: '8px',
//     border: '1px solid #CBD5E1',
//     backgroundColor: '#FFFFFF',
//     fontSize: '14px',
//   },
//   filterGroup: { display: 'flex', gap: '8px', flexWrap: 'wrap' },
//   filterBtn: {
//     padding: '8px 14px',
//     borderRadius: '8px',
//     border: '1px solid #CBD5E1',
//     fontSize: '13px',
//     fontWeight: 600,
//     cursor: 'pointer',
//   },
//   card: {
//     backgroundColor: '#FFFFFF',
//     borderRadius: '12px',
//     padding: '18px',
//     border: '1px solid #E2E8F0',
//     marginBottom: '18px',
//   },
//   sectionTitle: { margin: '0 0 14px', fontSize: '17px', fontWeight: 700 },
//   tableWrap: { overflowX: 'auto' },
//   table: { width: '100%', borderCollapse: 'collapse', textAlign: 'left' },
//   theadRow: { borderBottom: '2px solid #E2E8F0' },
//   th: { padding: '10px 12px', fontSize: '12px', color: '#475569', fontWeight: 700 },
//   tr: { borderBottom: '1px solid #E2E8F0' },
//   td: { padding: '12px', verticalAlign: 'top', fontSize: '13px' },
//   firmText: { fontWeight: 700, color: '#0F172A' },
//   subText: { fontSize: '12px', color: '#64748B', marginTop: '3px' },
//   badge: {
//     display: 'inline-block',
//     padding: '3px 8px',
//     borderRadius: '6px',
//     fontSize: '11px',
//     fontWeight: 700,
//   },
//   statusStack: { display: 'flex', flexDirection: 'column', gap: '5px', alignItems: 'flex-start' },
//   actionsWrap: { display: 'flex', flexWrap: 'wrap', gap: '6px' },
//   btnPro: {
//     backgroundColor: '#1B7F4B',
//     color: '#FFFFFF',
//     border: 'none',
//     borderRadius: '6px',
//     padding: '6px 10px',
//     fontSize: '12px',
//     fontWeight: 600,
//     cursor: 'pointer',
//   },
//   btnVerify: {
//     backgroundColor: '#0F766E',
//     color: '#FFFFFF',
//     border: 'none',
//     borderRadius: '6px',
//     padding: '6px 10px',
//     fontSize: '12px',
//     fontWeight: 600,
//     cursor: 'pointer',
//   },
//   btnNeutral: {
//     backgroundColor: '#F1F5F9',
//     color: '#1E293B',
//     border: '1px solid #CBD5E1',
//     borderRadius: '6px',
//     padding: '6px 10px',
//     fontSize: '12px',
//     fontWeight: 600,
//     cursor: 'pointer',
//   },
//   btnDanger: {
//     backgroundColor: '#DC2626',
//     color: '#FFFFFF',
//     border: 'none',
//     borderRadius: '6px',
//     padding: '6px 10px',
//     fontSize: '12px',
//     fontWeight: 600,
//     cursor: 'pointer',
//   },
//   btnRestore: {
//     backgroundColor: '#2563EB',
//     color: '#FFFFFF',
//     border: 'none',
//     borderRadius: '6px',
//     padding: '6px 10px',
//     fontSize: '12px',
//     fontWeight: 600,
//     cursor: 'pointer',
//   },
//   emptyCell: { textAlign: 'center', padding: '24px', color: '#64748B' },
//   logList: { display: 'flex', flexDirection: 'column', gap: '8px' },
//   logItem: {
//     display: 'flex',
//     flexWrap: 'wrap',
//     gap: '8px',
//     fontSize: '13px',
//     padding: '8px 10px',
//     backgroundColor: '#F8FAFC',
//     borderRadius: '8px',
//     border: '1px solid #E2E8F0',
//   },
//   logTime: { color: '#64748B', fontFamily: 'monospace' },
//   logAction: { fontWeight: 600 },
//   logTarget: { color: '#1B7F4B' },
//   modalBackdrop: {
//     position: 'fixed',
//     inset: 0,
//     backgroundColor: 'rgba(15, 23, 42, 0.5)',
//     display: 'flex',
//     alignItems: 'center',
//     justifyContent: 'center',
//     padding: '16px',
//   },
//   modalCard: {
//     backgroundColor: '#FFFFFF',
//     borderRadius: '12px',
//     padding: '20px',
//     width: '100%',
//     maxWidth: '380px',
//   },
//   modalTitle: { margin: '0 0 6px', fontSize: '18px', fontWeight: 700 },
//   modalSub: { margin: '0 0 14px', fontSize: '13px', color: '#475569' },
//   pinInput: {
//     width: '100%',
//     boxSizing: 'border-box',
//     padding: '10px 12px',
//     fontSize: '16px',
//     borderRadius: '8px',
//     border: '1px solid #CBD5E1',
//   },
//   errorText: { color: '#DC2626', fontSize: '12px', marginTop: '6px' },
//   modalActions: {
//     display: 'flex',
//     justifyContent: 'flex-end',
//     gap: '8px',
//     marginTop: '16px',
//   },
// };

// export default App;


import { AuthProvider } from "./auth/AuthContext";
import AppRoutes from "./routes/AppRoutes";

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}