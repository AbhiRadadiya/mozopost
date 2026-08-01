"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";

const ALL_PERMISSIONS = [
  { group: "Merchants", perms: ["view_merchants","create_merchants","edit_merchants","delete_merchants","approve_merchants"] },
  { group: "Orders", perms: ["view_orders","create_orders","edit_orders","cancel_orders"] },
  { group: "Finance", perms: ["view_wallet","adjust_wallet","export_wallet","view_credit","manage_credit","view_cod","release_cod"] },
  { group: "Disputes", perms: ["view_disputes","resolve_disputes","refund_disputes"] },
  { group: "NDR", perms: ["view_ndr","resolve_ndr"] },
  { group: "Reports", perms: ["view_reports","export_reports"] },
  { group: "Couriers", perms: ["view_couriers","manage_couriers","manage_rate_cards"] },
  { group: "Staff", perms: ["view_staff","manage_staff"] },
  { group: "System", perms: ["view_global_settings","edit_global_settings","view_audit_logs"] },
];

const PERM_COLORS: Record<string, string> = {
  Merchants: "bg-[#EEF2FF] text-[#4F46E5] border-[#C7D2FE]",
  Orders: "bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]",
  Finance: "bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]",
  Disputes: "bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]",
  NDR: "bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]",
  Reports: "bg-[#F5F3FF] text-[#7C3AED] border-[#DDD6FE]",
  Couriers: "bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]",
  Staff: "bg-[#F0FDF4] text-[#166534] border-[#BBF7D0]",
  System: "bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]",
};

export default function RolesPage() {
  const [roles, setRoles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selected, setSelected] = useState<any>(null);
  const [editPerms, setEditPerms] = useState<string[]>([]);
  const [showCreate, setShowCreate] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [newRole, setNewRole] = useState({ name: "", displayName: "", description: "" });
  const [createPerms, setCreatePerms] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    try {
      const { data } = await api.get("/super-admin/roles");
      setRoles(data.roles || []);
    } catch (err) { setError(apiErrorMessage(err)); }
    finally { setLoading(false); }
  }

  function startEdit(role: any) {
    setSelected(role);
    setEditPerms(role.permissions || []);
    setShowEditModal(true);
  }

  function togglePerm(perm: string, list: string[], setList: (v: string[]) => void) {
    setList(list.includes(perm) ? list.filter((x) => x !== perm) : [...list, perm]);
  }

  async function savePerms() {
    if (!selected) return;
    setSubmitting(true); setError("");
    try {
      await api.patch(`/super-admin/roles/${selected.id}`, { permissions: editPerms, displayName: selected.display_name, description: selected.description });
      setSuccess("Role updated successfully.");
      setShowEditModal(false); setSelected(null);
      load();
    } catch (err) { setError(apiErrorMessage(err)); }
    finally { setSubmitting(false); }
  }

  async function createRole(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true); setError("");
    try {
      await api.post("/super-admin/roles", { ...newRole, permissions: createPerms });
      setSuccess(`Role "${newRole.displayName}" created successfully.`);
      setNewRole({ name: "", displayName: "", description: "" });
      setCreatePerms([]); setShowCreate(false);
      load();
    } catch (err) { setError(apiErrorMessage(err)); }
    finally { setSubmitting(false); }
  }

  async function deleteRole(id: string) {
    setError("");
    try {
      await api.delete(`/super-admin/roles/${id}`);
      setSuccess("Role deleted."); setDeleteConfirm(null);
      load();
    } catch (err) { setError(apiErrorMessage(err)); }
  }

  return (
    <div className="animate-fade-up mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A]">Roles Management</h1>
          <p className="text-sm text-[#64748B] mt-1">Create and manage custom roles with fine-grained permissions.</p>
        </div>
        <button onClick={() => { setShowCreate((s) => !s); setError(""); }} className="px-5 py-2.5 bg-[#4F46E5] text-white text-sm font-semibold rounded-xl hover:bg-[#4338CA] transition-colors shadow-sm">
          + Create Role
        </button>
      </div>

      {error && <div className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">{error}</div>}
      {success && <div className="p-4 rounded-xl bg-[#F0FDF4] border border-[#A7F3D0] text-sm text-[#065F46]">✓ {success}</div>}

      {showCreate && (
        <div className="bg-white rounded-2xl border border-[#E5E8EF] shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5E8EF] bg-[#F8F9FB]">
            <h2 className="text-sm font-bold text-[#0F172A]">Create New Role</h2>
          </div>
          <form onSubmit={createRole} className="p-6 space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1.5 uppercase tracking-wide">Role Slug *</label>
                <input required value={newRole.name} onChange={(e) => setNewRole((p) => ({ ...p, name: e.target.value.toLowerCase().replace(/\s+/g, "_") }))} placeholder="e.g. billing_manager" className="w-full px-3 py-2.5 text-sm border border-[#E5E8EF] rounded-xl bg-white text-[#0F172A] outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/10 font-mono" />
                <p className="text-[11px] text-[#94A3B8] mt-1">Used internally as identifier</p>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#475569] mb-1.5 uppercase tracking-wide">Display Name *</label>
                <input required value={newRole.displayName} onChange={(e) => setNewRole((p) => ({ ...p, displayName: e.target.value }))} placeholder="e.g. Billing Manager" className="w-full px-3 py-2.5 text-sm border border-[#E5E8EF] rounded-xl bg-white text-[#0F172A] outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/10" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#475569] mb-1.5 uppercase tracking-wide">Description</label>
              <input value={newRole.description} onChange={(e) => setNewRole((p) => ({ ...p, description: e.target.value }))} placeholder="Brief description of this role..." className="w-full px-3 py-2.5 text-sm border border-[#E5E8EF] rounded-xl bg-white text-[#0F172A] outline-none focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/10" />
            </div>
            <div>
              <div className="flex items-center justify-between mb-3">
                <label className="text-xs font-semibold text-[#475569] uppercase tracking-wide">Permissions</label>
                <span className="text-xs text-[#94A3B8] bg-[#F1F5F9] px-2 py-0.5 rounded-full">{createPerms.length} selected</span>
              </div>
              <div className="space-y-3">
                {ALL_PERMISSIONS.map((group) => (
                  <div key={group.group}>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">{group.group}</span>
                      <div className="flex-1 h-px bg-[#F1F5F9]" />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {group.perms.map((perm) => (
                        <button key={perm} type="button" onClick={() => togglePerm(perm, createPerms, setCreatePerms)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${createPerms.includes(perm) ? "bg-[#4F46E5] text-white border-[#4F46E5] shadow-sm" : "bg-white text-[#64748B] border-[#E5E8EF] hover:border-[#4F46E5] hover:text-[#4F46E5]"}`}>
                          {perm.replace(/_/g, " ")}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex gap-3 pt-2 border-t border-[#F1F5F9]">
              <button type="submit" disabled={submitting} className="px-6 py-2.5 bg-[#4F46E5] text-white text-sm font-semibold rounded-xl hover:bg-[#4338CA] transition-colors disabled:opacity-50">
                {submitting ? "Creating..." : "+ Create Role"}
              </button>
              <button type="button" onClick={() => setShowCreate(false)} className="px-6 py-2.5 bg-white border border-[#E5E8EF] text-[#475569] text-sm font-semibold rounded-xl hover:bg-[#F8F9FB] transition-colors">Cancel</button>
            </div>
          </form>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-[#E5E8EF] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5E8EF] bg-[#F8F9FB]">
          <h2 className="text-sm font-bold text-[#0F172A]">All Roles</h2>
        </div>
        {loading ? (
          <div className="py-16 text-center text-sm text-[#94A3B8] animate-pulse">Loading roles...</div>
        ) : roles.length === 0 ? (
          <div className="py-16 text-center">
            <div className="text-4xl mb-3">🛡️</div>
            <div className="text-sm font-semibold text-[#0F172A]">No roles yet</div>
            <p className="text-xs text-[#94A3B8] mt-1">Create your first role to assign to staff members.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#F1F5F9]">
            {roles.map((role: any) => (
              <div key={role.id} className="px-6 py-4 hover:bg-[#F8F9FB] transition-colors">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-sm font-bold text-[#0F172A]">{role.display_name}</span>
                      {role.is_system && <span className="px-2 py-0.5 bg-[#FFF7ED] text-[#C2410C] text-[10px] font-bold rounded-full border border-[#FED7AA]">SYSTEM</span>}
                    </div>
                    <div className="text-[11px] font-mono text-[#94A3B8] mb-1">{role.name}</div>
                    {role.description && <div className="text-xs text-[#64748B] mb-2">{role.description}</div>}
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {(role.permissions || []).slice(0, 6).map((perm: string) => {
                        const grp = ALL_PERMISSIONS.find((g) => g.perms.includes(perm))?.group || "System";
                        return <span key={perm} className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${PERM_COLORS[grp] || PERM_COLORS["System"]}`}>{perm.replace(/_/g, " ")}</span>;
                      })}
                      {(role.permissions || []).length > 6 && <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#F1F5F9] text-[#64748B] border border-[#E5E8EF]">+{(role.permissions || []).length - 6} more</span>}
                      {(role.permissions || []).length === 0 && <span className="text-[11px] text-[#94A3B8] italic">No permissions assigned</span>}
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => startEdit(role)} className="px-3.5 py-1.5 bg-[#EEF2FF] text-[#4F46E5] text-xs font-semibold rounded-lg hover:bg-[#E0E7FF] transition-colors">✏ Edit</button>
                    {!role.is_system && (
                      deleteConfirm === role.id ? (
                        <div className="flex gap-1.5">
                          <button onClick={() => deleteRole(role.id)} className="px-3 py-1.5 bg-[#FEE2E2] text-[#DC2626] text-xs font-semibold rounded-lg hover:bg-[#FECACA] transition-colors">Confirm</button>
                          <button onClick={() => setDeleteConfirm(null)} className="px-3 py-1.5 bg-[#F1F5F9] text-[#64748B] text-xs font-semibold rounded-lg hover:bg-[#E2E8F0] transition-colors">Cancel</button>
                        </div>
                      ) : (
                        <button onClick={() => setDeleteConfirm(role.id)} className="px-3.5 py-1.5 bg-[#FEF2F2] text-[#DC2626] text-xs font-semibold rounded-lg hover:bg-[#FECACA] transition-colors">🗑 Delete</button>
                      )
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showEditModal && selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-[#E5E8EF] bg-[#F8F9FB] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#0F172A]">Edit Role: {selected.display_name}</h2>
                <p className="text-xs text-[#94A3B8] font-mono">{selected.name}</p>
              </div>
              <button onClick={() => { setShowEditModal(false); setSelected(null); }} className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-[#E5E8EF] text-[#64748B] transition-colors">✕</button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-[#475569] uppercase tracking-wide">Permissions</span>
                <span className="text-xs text-[#94A3B8] bg-[#F1F5F9] px-2 py-0.5 rounded-full">{editPerms.length} selected</span>
              </div>
              {ALL_PERMISSIONS.map((group) => (
                <div key={group.group}>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">{group.group}</span>
                    <div className="flex-1 h-px bg-[#F1F5F9]" />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {group.perms.map((perm) => (
                      <button key={perm} onClick={() => togglePerm(perm, editPerms, setEditPerms)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${editPerms.includes(perm) ? "bg-[#4F46E5] text-white border-[#4F46E5] shadow-sm" : "bg-white text-[#64748B] border-[#E5E8EF] hover:border-[#4F46E5] hover:text-[#4F46E5]"}`}>
                        {perm.replace(/_/g, " ")}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="px-6 py-4 border-t border-[#E5E8EF] bg-[#F8F9FB] flex gap-3">
              <button onClick={savePerms} disabled={submitting} className="px-6 py-2.5 bg-[#4F46E5] text-white text-sm font-semibold rounded-xl hover:bg-[#4338CA] transition-colors disabled:opacity-50">
                {submitting ? "Saving..." : "✓ Save Permissions"}
              </button>
              <button onClick={() => { setShowEditModal(false); setSelected(null); }} className="px-6 py-2.5 bg-white border border-[#E5E8EF] text-[#475569] text-sm font-semibold rounded-xl hover:bg-[#F8F9FB] transition-colors">Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
