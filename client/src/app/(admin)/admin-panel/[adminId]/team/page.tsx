"use client";

import { useData } from "@/context/Context";
import { FetchLoading } from "@/utils/Loading";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { MdClose } from "react-icons/md";
import { FaPlus } from "react-icons/fa";
import { RiTeamFill } from "react-icons/ri";
import ConfirmRemoveDialog from "@/components/ConfirmRemoveDialog";
import { ADMIN_PERMISSIONS, PermissionKey } from "@/utils/adminPermissions";

/*
  The admin panel team. The super admin adds people here and ticks which
  sections each one may open. A team member signs in at the normal admin
  login and sees only those sections; the backend refuses everything else.
  Turning access off blocks them on their next request.
*/

const API = `${process.env.NEXT_PUBLIC_BACKEND_URL}/api/admin/team`;
const MIN_PASSWORD = 8;

// Same rule as the admin login form, which refuses anything weaker: a
// password that passed here but failed there would lock the member out.
const passwordProblem = (password: string) => {
  if (password.length < MIN_PASSWORD) return `be at least ${MIN_PASSWORD} characters`;
  if (!/[A-Z]/.test(password)) return "include an uppercase letter";
  if (!/\d/.test(password)) return "include a number";
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) return "include a special character, like ! or @";
  return "";
};

const ok = (msg: string) => toast.success(msg, { style: { background: "green", color: "white" } });
const fail = (msg: string) => toast.error(msg, { style: { background: "red", color: "white" } });

const inputCls = "w-full px-3 py-2 bg-[#1b192e] outline-none text-white border border-white/10 focus:border-second/50";
const labelCls = "block mb-1 text-sm text-gray-300";

interface Member {
  _id: string;
  name: string;
  email: string;
  permissions: PermissionKey[];
  teamActive: boolean;
  addedBy: string | null;
  createdAt: string;
}

interface FormState {
  name: string;
  email: string;
  password: string;
  permissions: PermissionKey[];
}

const emptyForm: FormState = { name: "", email: "", password: "", permissions: [] };

const labelOf = (key: string) => ADMIN_PERMISSIONS.find((p) => p.key === key)?.label ?? key;

const Page = () => {
  const { userData } = useData();
  const token = (userData as { token?: string })?.token ?? "";

  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  const [pendingRemove, setPendingRemove] = useState<Member | null>(null);
  const [removing, setRemoving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const call = useCallback(
    async (url: string, init: RequestInit = {}) => {
      const res = await fetch(url, {
        ...init,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers || {}) },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || "Something went wrong");
      return data;
    },
    [token]
  );

  const fetchTeam = useCallback(async () => {
    if (!token) return;
    try {
      const data = await call(API);
      setMembers(data.members || []);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Failed to load the team");
    } finally {
      setLoading(false);
    }
  }, [call, token]);

  useEffect(() => {
    fetchTeam();
  }, [fetchTeam]);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (m: Member) => {
    setEditing(m);
    setForm({ name: m.name, email: m.email, password: "", permissions: [...m.permissions] });
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
  };

  const togglePermission = (key: PermissionKey) =>
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(key) ? f.permissions.filter((k) => k !== key) : [...f.permissions, key],
    }));

  const allTicked = form.permissions.length === ADMIN_PERMISSIONS.length;
  const toggleAll = () =>
    setForm((f) => ({ ...f, permissions: allTicked ? [] : ADMIN_PERMISSIONS.map((p) => p.key) }));

  const formError = (() => {
    if (!form.name.trim()) return "Enter a name.";
    if (!editing && !/^\S+@\S+\.\S+$/.test(form.email.trim())) return "Enter a valid email.";
    if ((!editing || form.password) && passwordProblem(form.password))
      return `${editing ? "New password" : "Password"} must ${passwordProblem(form.password)}.`;
    if (form.permissions.length === 0) return "Tick at least one section.";
    return "";
  })();

  const save = async () => {
    if (formError) return fail(formError);
    setSaving(true);
    try {
      if (editing) {
        const body: Record<string, unknown> = { name: form.name.trim(), permissions: form.permissions };
        if (form.password) body.password = form.password;
        await call(`${API}/${editing._id}`, { method: "PATCH", body: JSON.stringify(body) });
        ok(`${form.name.trim()} updated`);
      } else {
        await call(API, {
          method: "POST",
          body: JSON.stringify({
            name: form.name.trim(),
            email: form.email.trim(),
            password: form.password,
            permissions: form.permissions,
          }),
        });
        ok(`${form.name.trim()} added. They can sign in at the admin login with this email and password.`);
      }
      setFormOpen(false);
      fetchTeam();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (m: Member) => {
    setTogglingId(m._id);
    try {
      await call(`${API}/${m._id}`, { method: "PATCH", body: JSON.stringify({ teamActive: !m.teamActive }) });
      ok(m.teamActive ? `${m.name}'s access is turned off` : `${m.name}'s access is back on`);
      fetchTeam();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Failed to update");
    } finally {
      setTogglingId(null);
    }
  };

  const remove = async () => {
    if (!pendingRemove) return;
    setRemoving(true);
    try {
      await call(`${API}/${pendingRemove._id}`, { method: "DELETE" });
      ok(`${pendingRemove.name} removed from the team`);
      setPendingRemove(null);
      fetchTeam();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Failed to remove");
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className="text-white p-4 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-second">
            <RiTeamFill size={24} />
            <h3 className="text-3xl font-bold">Team</h3>
          </div>
          <p className="text-gray-400 mt-2">
            Add people to the admin panel and choose which sections each one can open. You stay the super admin.
          </p>
        </div>
        <button
          onClick={openAdd}
          className="flex items-center gap-2 bg-second/20 hover:bg-second/30 text-second px-4 py-2 font-medium"
        >
          <FaPlus size={12} /> Add team member
        </button>
      </div>

      {loading ? (
        <FetchLoading />
      ) : members.length === 0 ? (
        <div className="border border-white/10 bg-white/[0.03] p-8 text-center text-gray-400">
          No team members yet. Add one to share the work, for example someone who only approves albums.
        </div>
      ) : (
        <div className="overflow-x-auto border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/[0.04] text-gray-300 text-left">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Can open</th>
                <th className="px-4 py-3 font-medium">Access</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m._id} className="border-t border-white/5 align-top">
                  <td className="px-4 py-3">
                    <div className="font-medium">{m.name}</div>
                    <div className="text-gray-400">{m.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {m.permissions.map((k) => (
                        <span key={k} className="px-2 py-0.5 text-xs bg-second/10 border border-second/30 text-second">
                          {labelOf(k)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {m.teamActive ? (
                      <span className="px-2 py-0.5 text-xs bg-emerald-500/15 border border-emerald-400/30 text-emerald-300">On</span>
                    ) : (
                      <span className="px-2 py-0.5 text-xs bg-white/10 border border-white/20 text-gray-400">Off</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2 flex-wrap">
                      <button onClick={() => openEdit(m)} className="px-3 py-1 bg-white/5 hover:bg-white/10 border border-white/10">
                        Edit
                      </button>
                      <button
                        onClick={() => toggleActive(m)}
                        disabled={togglingId === m._id}
                        className="px-3 py-1 bg-white/5 hover:bg-white/10 border border-white/10 disabled:opacity-50"
                      >
                        {m.teamActive ? "Turn off" : "Turn on"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {formOpen && (
        <div className="fixed inset-0 z-[80] bg-black/70 flex items-start justify-center px-3 py-8 overflow-y-auto" onClick={closeForm}>
          <div className="bg-[#16142a] w-full max-w-2xl p-6 border border-white/10" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-xl font-semibold text-second">{editing ? `Edit ${editing.name}` : "Add team member"}</h3>
              <button onClick={closeForm} aria-label="Close" className="text-2xl text-gray-400 hover:text-white">
                <MdClose />
              </button>
            </div>

            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Name *</label>
                  <input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Email {editing ? "" : "*"}</label>
                  <input
                    type="email"
                    value={form.email}
                    disabled={Boolean(editing)}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className={`${inputCls} disabled:opacity-60`}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={labelCls}>{editing ? "New password (leave empty to keep the current one)" : "Password *"}</label>
                  <input
                    type="text"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder={`${MIN_PASSWORD}+ characters, with A-Z, 0-9 and a symbol`}
                    className={inputCls}
                  />
                  <p className="text-xs text-gray-500 mt-1">Share it with them privately. They sign in at the admin login page.</p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-gray-300">Sections they can open *</span>
                  <button type="button" onClick={toggleAll} className="text-xs text-second hover:underline">
                    {allTicked ? "Untick all" : "Tick all"}
                  </button>
                </div>
                <div className="grid gap-2">
                  {ADMIN_PERMISSIONS.map((p) => {
                    const on = form.permissions.includes(p.key);
                    return (
                      <label
                        key={p.key}
                        className={`flex items-start gap-3 p-3 border cursor-pointer transition-colors ${
                          on ? "border-second/40 bg-second/10" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.06]"
                        }`}
                      >
                        <input type="checkbox" checked={on} onChange={() => togglePermission(p.key)} className="mt-1 accent-[#66FCF1]" />
                        <span>
                          <span className="block font-medium">{p.label}</span>
                          <span className="block text-sm text-gray-400">{p.description}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <p className="text-xs text-gray-500 mt-2">
                  Payouts, withdrawals, love gifts, BMI, all users, settings and the team itself stay with you only.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                {editing ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFormOpen(false);
                      setPendingRemove(editing);
                    }}
                    className="text-sm text-red-300 hover:text-red-200"
                  >
                    Remove from team
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <button onClick={closeForm} className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10">
                    Cancel
                  </button>
                  <button
                    onClick={save}
                    disabled={saving}
                    className="px-4 py-2 bg-second/20 hover:bg-second/30 text-second font-medium disabled:opacity-50"
                  >
                    {saving ? "Saving…" : editing ? "Save changes" : "Add member"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmRemoveDialog
        open={Boolean(pendingRemove)}
        title="Remove this team member?"
        itemName={pendingRemove ? `${pendingRemove.name} (${pendingRemove.email})` : ""}
        body="Their account is deleted and they can no longer sign in to the admin panel."
        warning="To keep the account but stop access for now, use Turn off instead."
        busy={removing}
        onCancel={() => setPendingRemove(null)}
        onConfirm={remove}
      />
    </div>
  );
};

export default Page;
