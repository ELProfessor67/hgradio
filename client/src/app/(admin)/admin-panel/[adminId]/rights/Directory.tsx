/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import ConfirmRemoveDialog from "@/components/ConfirmRemoveDialog";
import { Badge, Card, Field, btn, inputCls } from "@/components/rights/ui";
import { ADMIN_API, AGENCY_CATEGORIES, Agency, SUBMISSION_METHODS, api, fail, fmtDay, ok } from "@/utils/rights";

/*
  The organization directory. Contacts start empty: an admin enters the route
  each organization accepts and marks it verified once checked with them.
  HGC Radio can send letters only through verified routes.
*/

const EMPTY: Partial<Agency> = { name: "", category: "composition_performance", submissionMethod: "unknown", showToArtists: true, sortOrder: 100 };

export default function Directory({ token }: { token?: string }) {
  const [list, setList] = useState<Agency[] | null>(null);
  const [editing, setEditing] = useState<Partial<Agency> | null>(null);
  const [verify, setVerify] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const load = useCallback(async () => {
    try {
      setList((await api<{ agencies: Agency[] }>(`${ADMIN_API}/agencies`, token)).agencies);
    } catch (e: any) {
      fail(e.message);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const body = { ...editing, verified: verify ? true : editing.verifiedAt ? undefined : false };
      await api(editing._id ? `${ADMIN_API}/agencies/${editing._id}` : `${ADMIN_API}/agencies`, token, { method: editing._id ? "PUT" : "POST", body });
      ok("Saved");
      setEditing(null);
      load();
    } catch (e: any) {
      fail(e.message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!editing?._id) return;
    setRemoving(true);
    try {
      await api(`${ADMIN_API}/agencies/${editing._id}`, token, { method: "DELETE" });
      ok("Removed");
      setConfirmRemove(false);
      setEditing(null);
      load();
    } catch (e: any) {
      fail(e.message);
    } finally {
      setRemoving(false);
    }
  };

  const set = (patch: Partial<Agency>) => setEditing((x) => ({ ...x, ...patch }));

  if (editing) {
    const e = editing;
    return (
      <Card title={e._id ? `Edit ${e.name}` : "Add an organization"}>
        <div className="grid md:grid-cols-2 gap-3">
          <Field label="Name *"><input className={inputCls} value={e.name || ""} onChange={(x) => set({ name: x.target.value })} /></Field>
          <Field label="Kind">
            <select className={inputCls} value={e.category} onChange={(x) => set({ category: x.target.value })}>
              {Object.entries(AGENCY_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="What they handle" className="md:col-span-2"><input className={inputCls} value={e.handles || ""} onChange={(x) => set({ handles: x.target.value })} /></Field>
          <Field label="How they accept submissions">
            <select className={inputCls} value={e.submissionMethod} onChange={(x) => set({ submissionMethod: x.target.value })}>
              {Object.entries(SUBMISSION_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Department"><input className={inputCls} value={e.department || ""} onChange={(x) => set({ department: x.target.value })} /></Field>
          <Field label="Email"><input className={inputCls} value={e.email || ""} onChange={(x) => set({ email: x.target.value })} /></Field>
          <Field label="Portal URL"><input className={inputCls} value={e.portalUrl || ""} onChange={(x) => set({ portalUrl: x.target.value })} placeholder="https://" /></Field>
          <Field label="Website"><input className={inputCls} value={e.website || ""} onChange={(x) => set({ website: x.target.value })} placeholder="https://" /></Field>
          <Field label="Mailing address"><input className={inputCls} value={e.mailingAddress || ""} onChange={(x) => set({ mailingAddress: x.target.value })} /></Field>
          <Field label="Instructions for artists" hint="Shown to an artist who sends the letter themselves." className="md:col-span-2">
            <textarea className={`${inputCls} min-h-[70px]`} value={e.instructions || ""} onChange={(x) => set({ instructions: x.target.value })} />
          </Field>
          <Field label="What they require"><textarea className={`${inputCls} min-h-[60px]`} value={e.requirements || ""} onChange={(x) => set({ requirements: x.target.value })} /></Field>
          <Field label="Forms they need"><textarea className={`${inputCls} min-h-[60px]`} value={e.requiredForms || ""} onChange={(x) => set({ requiredForms: x.target.value })} /></Field>
          <Field label="Order in lists"><input type="number" className={inputCls} value={e.sortOrder ?? 100} onChange={(x) => set({ sortOrder: Number(x.target.value) })} /></Field>
          <label className="flex items-center gap-2 text-sm mt-5"><input type="checkbox" checked={e.showToArtists !== false} onChange={(x) => set({ showToArtists: x.target.checked })} /> Shown to artists</label>
        </div>
        <div className="mt-4 border-t border-white/10 pt-3">
          {e.verifiedAt && !verify ? (
            <p className="text-xs text-green-300">Verified {fmtDay(e.verifiedAt)} by {e.verifiedByName}. Changing the email, portal, address or method un-verifies it.</p>
          ) : null}
          <label className="flex items-start gap-2 text-sm mt-2">
            <input type="checkbox" className="mt-1" checked={verify} onChange={(x) => setVerify(x.target.checked)} />
            <span>I checked with this organization that this is the route they accept for these letters (mark verified today).</span>
          </label>
        </div>
        <div className="flex gap-2 mt-4">
          <button className={btn.primary} disabled={saving || !e.name?.trim()} onClick={save}>{saving ? "Saving…" : "Save"}</button>
          <button className={btn.ghost} onClick={() => setEditing(null)}>Cancel</button>
          {e._id && !e.usedBy && <button className={`${btn.ghost} text-red-300 ml-auto`} onClick={() => setConfirmRemove(true)}>Remove from directory</button>}
        </div>
        <ConfirmRemoveDialog
          open={confirmRemove}
          title="Remove this organization?"
          itemName={e.name}
          body="Artists will no longer be able to choose it. No authorization refers to it yet."
          busy={removing}
          onCancel={() => setConfirmRemove(false)}
          onConfirm={remove}
        />
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-gray-400 max-w-[720px]">
          Every organization an artist can choose. Enter the route each one accepts and mark it verified once you have checked it with them; HGC Radio sends letters only through verified routes.
        </p>
        <button className={btn.primary} onClick={() => { setVerify(false); setEditing({ ...EMPTY }); }}>+ Add</button>
      </div>
      {!list ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : (
        <div className="overflow-x-auto border border-white/10">
          <table className="w-full text-sm">
            <thead className="bg-white/5">
              <tr className="text-left text-gray-400">
                <th className="p-3 font-medium">Organization</th>
                <th className="p-3 font-medium">Route</th>
                <th className="p-3 font-medium">Verified</th>
                <th className="p-3 font-medium">Used by</th>
                <th className="p-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a._id} className="border-t border-white/10">
                  <td className="p-3">
                    <p className="text-white">{a.name}{a.showToArtists === false && <span className="text-xs text-gray-500"> (hidden)</span>}</p>
                    <p className="text-xs text-gray-400">{AGENCY_CATEGORIES[a.category]}</p>
                  </td>
                  <td className="p-3 text-xs text-gray-300">{SUBMISSION_METHODS[a.submissionMethod]}{a.email ? ` · ${a.email}` : a.portalUrl ? ` · ${a.portalUrl}` : ""}</td>
                  <td className="p-3">{a.verifiedAt ? <Badge status="approved" label={`Verified ${fmtDay(a.verifiedAt)}`} /> : <Badge status="pending" label="Not verified" />}</td>
                  <td className="p-3 text-gray-300">{a.usedBy || 0}</td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <button className={btn.small} onClick={() => { setVerify(false); setEditing({ ...a }); }}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
