/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Card, Field, btn, inputCls } from "@/components/rights/ui";
import { fail, ok } from "@/utils/rights";
import AdCreative from "@/components/ads/AdCreative";
import LoadError from "@/components/ads/LoadError";
import { uploadFile, uploadVideo } from "@/utils/imageUpload";
import { ADMIN_ADS_API, Ad, BUTTON_LABELS, PLACEMENTS, Placement, TEMPLATES, Template, adsApi } from "@/utils/ads";

/*
  The station's own ads. They fill a spot when no paid ad matches the
  listener, cost nothing and have no dates. Media can be uploaded, or be one
  of the site's own files (e.g. /vid1.mp4). If a spot still has room after
  these, the page's original videos fill it.
*/

type Draft = Pick<Ad, "name" | "template" | "mediaUrl" | "mediaType" | "headline" | "body" | "buttonLabel" | "link" | "placements"> & {
  _id?: string;
  houseActive: boolean;
};

const blank = (): Draft => ({
  name: "",
  template: "video",
  mediaUrl: "",
  mediaType: "",
  headline: "",
  body: "",
  buttonLabel: "",
  link: "",
  placements: ["web_strip"],
  houseActive: true,
});

// Only the fields the form edits and the server accepts, not the whole ad (history, payments…)
const toDraft = (a: Ad): Draft => ({
  _id: a._id,
  name: a.name || "",
  template: a.template,
  mediaUrl: a.mediaUrl || "",
  mediaType: a.mediaType || "",
  headline: a.headline || "",
  body: a.body || "",
  buttonLabel: a.buttonLabel || "",
  link: a.link || "",
  placements: a.placements,
  houseActive: a.houseActive !== false,
});

export default function HouseAds({ token }: { token?: string }) {
  const [list, setList] = useState<Ad[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [edit, setEdit] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await adsApi<{ ads: Ad[] }>(`${ADMIN_ADS_API}/house`, token);
      setList(d.ads);
      setLoadError("");
    } catch (e: any) {
      fail(e.message);
      // not "no house ads yet" (that invites making them again)
      setLoadError(e.message || "the server didn't answer");
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      const { _id, ...body } = edit;
      await adsApi(_id ? `${ADMIN_ADS_API}/house/${_id}` : `${ADMIN_ADS_API}/house`, token, { method: _id ? "PUT" : "POST", body });
      ok("Saved");
      setEdit(null);
      load();
    } catch (e: any) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (a: Ad) => {
    try {
      await adsApi(`${ADMIN_ADS_API}/house/${a._id}`, token, { method: "PUT", body: { houseActive: !a.houseActive } });
      load();
    } catch (e: any) {
      fail(e.message);
    }
  };

  const remove = async (a: Ad) => {
    if (!window.confirm("Delete this house ad? Its view counts go with it.")) return;
    try {
      await adsApi(`${ADMIN_ADS_API}/house/${a._id}`, token, { method: "DELETE" });
      load();
    } catch (e: any) {
      fail(e.message);
    }
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !edit) return;
    const video = edit.template === "video";
    setBusy(true);
    const url = video ? await uploadVideo(file) : await uploadFile(file);
    setBusy(false);
    if (!url) return fail("Upload failed");
    // the latest form, not the one from before the upload (typing continues meanwhile)
    // and only if the template still takes this kind of file (it may have been switched meanwhile)
    setEdit((p) => (p && (p.template === "video") === video ? { ...p, mediaUrl: url, mediaType: video ? "video" : "image" } : p));
  };

  if (!list && loadError)
    return (
      <LoadError
        message={loadError}
        onRetry={() => {
          setLoadError("");
          load();
        }}
      />
    );
  if (!list) return <p className="text-gray-400 text-sm">Loading…</p>;

  if (edit) {
    const fitting = (Object.keys(PLACEMENTS) as Placement[]).filter((p) => PLACEMENTS[p].templates.includes(edit.template));
    return (
      <div className="grid lg:grid-cols-[1fr,420px] gap-6 items-start">
        <Card title={edit._id ? "Edit house ad" : "New house ad"}>
          <div className="space-y-4">
            <Field label="Name">
              <input className={inputCls} value={edit.name} maxLength={80} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </Field>
            <Field label="Template">
              <select
                className={inputCls}
                value={edit.template}
                onChange={(e) => {
                  const t = e.target.value as Template;
                  setEdit({
                    ...edit,
                    template: t,
                    placements: edit.placements.filter((p) => PLACEMENTS[p].templates.includes(t)),
                    mediaUrl: "",
                    mediaType: "",
                    // banners and spotlights need a button; the list shows "Visit" first, so mean it
                    buttonLabel: t === "video" ? edit.buttonLabel : edit.buttonLabel || "Visit",
                  });
                }}
              >
                {(Object.keys(TEMPLATES) as Template[]).map((t) => <option key={t} value={t}>{TEMPLATES[t].label}</option>)}
              </select>
            </Field>
            <Field label={edit.template === "video" ? "Video" : "Image"} hint="Upload a file, or type the path of one of the site's own files, e.g. /vid1.mp4">
              <input type="file" accept={edit.template === "video" ? "video/*" : "image/*"} onChange={onFile} disabled={busy} className="block text-sm text-gray-300 mb-2" />
              <input
                className={inputCls}
                value={edit.mediaUrl}
                onChange={(e) => setEdit({ ...edit, mediaUrl: e.target.value, mediaType: edit.template === "video" ? "video" : "image" })}
                placeholder="/vid1.mp4"
              />
            </Field>
            {edit.template !== "video" && (
              <Field label="Headline">
                <input className={inputCls} value={edit.headline} maxLength={60} onChange={(e) => setEdit({ ...edit, headline: e.target.value })} />
              </Field>
            )}
            {edit.template === "spotlight" && (
              <Field label="Text">
                <textarea className={inputCls} rows={2} value={edit.body} maxLength={140} onChange={(e) => setEdit({ ...edit, body: e.target.value })} />
              </Field>
            )}
            <Field label="Button">
              <select className={inputCls} value={edit.buttonLabel} onChange={(e) => setEdit({ ...edit, buttonLabel: e.target.value })}>
                {edit.template === "video" && <option value="">No button</option>}
                {BUTTON_LABELS.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </Field>
            <Field label="Link">
              <input className={inputCls} value={edit.link} onChange={(e) => setEdit({ ...edit, link: e.target.value })} placeholder="https://" />
            </Field>
            <div>
              <div className="text-xs font-medium text-gray-300 mb-1">Shows on</div>
              {fitting.map((p) => (
                <label key={p} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={edit.placements.includes(p)}
                    onChange={(e) => setEdit({ ...edit, placements: e.target.checked ? [...edit.placements, p] : edit.placements.filter((x) => x !== p) })}
                  />
                  {PLACEMENTS[p].label}
                </label>
              ))}
            </div>
            <div className="flex gap-2">
              <button type="button" className={btn.primary} onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</button>
              <button type="button" className={btn.ghost} onClick={() => setEdit(null)}>Cancel</button>
            </div>
          </div>
        </Card>
        <div className="space-y-2">
          <div className="text-xs text-gray-400">Preview</div>
          <div className={edit.template === "spotlight" ? "max-w-sm" : ""}><AdCreative ad={edit} preview /></div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm text-gray-400 max-w-2xl">
          House ads fill a spot when no paid ad matches the listener. If a spot still has room, the page&apos;s original videos show, as they did before Ads Manager.
        </p>
        <button type="button" className={btn.primary} onClick={() => setEdit(blank())}>New house ad</button>
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-gray-400">No house ads yet.</p>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {list.map((a) => (
            <Card key={a._id}>
              <div className={a.template === "spotlight" ? "" : ""}><AdCreative ad={a} preview /></div>
              <div className="mt-3 text-sm">
                <div className="text-white">{a.name || a.headline || "House ad"}</div>
                <div className="text-xs text-gray-400">
                  {a.placements.map((p) => PLACEMENTS[p].label).join(", ")} · {a.totals?.views ?? 0} views · {a.totals?.clicks ?? 0} clicks
                </div>
              </div>
              <div className="flex gap-2 mt-3 flex-wrap">
                <button type="button" className={btn.small} onClick={() => setEdit(toDraft(a))}>Edit</button>
                <button type="button" className={btn.small} onClick={() => toggle(a)}>{a.houseActive ? "Turn off" : "Turn on"}</button>
                <button type="button" className={btn.small} onClick={() => remove(a)}>Delete</button>
                {!a.houseActive && <span className="text-xs text-gray-500 self-center">Off</span>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
