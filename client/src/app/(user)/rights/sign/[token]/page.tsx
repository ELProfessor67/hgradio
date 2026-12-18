/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Breadcrum from "@/components/Breadcrum";
import bg2 from "@/assets/previous-show.jpg";
import { Badge, Card, SignForm, SignPayload, btn, inputCls } from "@/components/rights/ui";
import { RIGHTS_TYPES, RightsType, SIGN_API, api, fail, fmtDate, fmtDay, ok } from "@/utils/rights";

/*
  A co-signer's page, opened from the single-use link in their email. No
  account needed: the link shows the agreement, and a code sent to their
  email confirms it's them before they sign.
*/

interface SignInfo {
  limited?: boolean;
  request: {
    name: string;
    email: string;
    scope: string;
    status: "pending" | "viewed" | "signed" | "declined" | "cancelled" | "expired";
    expiresAt?: string;
    version: number;
    documentHash: string;
    current: boolean;
  };
  application: {
    passportNo: string;
    albumTitle: string;
    albumArtist: string;
    releaseYear?: number;
    applicantName: string;
    territory: string;
    term: string;
    uses: { key: string; label: string; granted: boolean }[];
    tracks: { passportNo: string; trackNo: number; title: string; isrc: string; rights: { name: string; rightsType: RightsType; share: number; mine: boolean }[] }[];
  };
}

const CLOSED: Record<string, string> = {
  signed: "You have signed this agreement. Thank you. The artist and HGC Radio are notified; once everyone has signed, the artist receives the signed copy.",
  declined: "You declined to sign. The artist has been told and can correct the details and send a new request.",
  cancelled: "This request was replaced: the artist changed the agreement. If you are still needed, a new link will be emailed to you.",
  expired: "This link has expired. Ask the artist to send you a new one.",
};

export default function SignPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "";
  const [info, setInfo] = useState<SignInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [declineCode, setDeclineCode] = useState("");
  const [pdfUrl, setPdfUrl] = useState("");
  const [pdfFailed, setPdfFailed] = useState(false);
  const [pdfTry, setPdfTry] = useState(0);

  const load = useCallback(async () => {
    try {
      setInfo(await api<SignInfo>(`${SIGN_API}/${token}`, undefined));
    } catch (e: any) {
      setError(e.message);
    }
  }, [token]);

  useEffect(() => {
    if (token) load();
  }, [token, load]);

  // The PDF is fetched once and shown inline, so what they read is exactly what they sign
  useEffect(() => {
    if (!info || !token || info.limited) return;
    let url = "";
    setPdfFailed(false);
    fetch(`${SIGN_API}/${token}/document`)
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((b) => {
        url = URL.createObjectURL(b);
        setPdfUrl(url);
      })
      .catch(() => setPdfFailed(true));
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [info?.request.version, token, pdfTry]); // eslint-disable-line react-hooks/exhaustive-deps

  const sendCode = async () => {
    try {
      await api(`${SIGN_API}/${token}/code`, undefined, { method: "POST" });
      ok(`Code sent to ${info?.request.email}`);
    } catch (e: any) {
      fail(e.message);
      throw e;
    }
  };

  const sign = async (p: SignPayload) => {
    setBusy(true);
    try {
      await api(`${SIGN_API}/${token}`, undefined, { method: "POST", body: p });
      ok("Signed. Thank you.");
      await load();
    } catch (e: any) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  };

  const decline = async () => {
    setBusy(true);
    try {
      await api(`${SIGN_API}/${token}/decline`, undefined, { method: "POST", body: { reason, code: declineCode.trim() } });
      ok("The artist has been told.");
      await load();
    } catch (e: any) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  };

  const r = info?.request;
  const a = info?.application;
  const open = r && (r.status === "pending" || r.status === "viewed") && r.current;

  return (
    <div>
      <Breadcrum mainTitle="HGC Radio" subTitle="Sign a music authorization" />
      <div className="relative z-20 min-h-screen bg-no-repeat bg-cover text-white" style={{ backgroundImage: `url(${bg2.src})` }}>
        <div className="absolute inset-0 bg-black/75 z-[-1]" />
        <div className="max-w-[900px] mx-auto py-8 px-3 space-y-5">
          {error ? (
            <Card>
              <p className="text-white font-semibold mb-1">This link can&apos;t be opened</p>
              <p className="text-sm text-gray-300">{error}</p>
            </Card>
          ) : !info || !r || !a ? (
            <p className="text-gray-400">Loading…</p>
          ) : (
            <>
              <Card>
                <p className="text-sm text-gray-400">Hallelujah Gospel Choice Radio (HGC Radio) · Record {a.passportNo}</p>
                <h1 className="text-2xl font-semibold text-white mt-1">Hello {r.name},</h1>
                <p className="text-sm text-gray-200 mt-2">
                  {a.applicantName} listed you as an owner of music on the album <b>{a.albumTitle}</b>{a.releaseYear ? ` (${a.releaseYear})` : ""} and asks you to sign the
                  authorization that lets HGC Radio use it. You sign only for your own share. Nothing here transfers ownership.
                </p>
                <div className="mt-3 flex items-center gap-3 flex-wrap">
                  <Badge status={r.status} label={r.status === "viewed" ? "Waiting for your signature" : r.status[0].toUpperCase() + r.status.slice(1)} />
                  {open && r.expiresAt && <span className="text-xs text-gray-400">Link valid until {fmtDay(r.expiresAt)}</span>}
                </div>
                {!open && CLOSED[r.status] && <p className="text-sm text-gray-200 mt-3">{CLOSED[r.status]}</p>}
                {!open && !CLOSED[r.status] && !r.current && <p className="text-sm text-gray-200 mt-3">{CLOSED.cancelled}</p>}
              </Card>

              {!info.limited && (<>
              <Card title="What you sign for">
                <p className="text-sm text-gray-200">{r.scope}</p>
                <div className="mt-3 space-y-2">
                  {a.tracks.map((t) => (
                    <div key={t.passportNo} className="text-sm">
                      <p className="text-white">{t.trackNo}. {t.title} <span className="text-xs text-gray-500">{t.passportNo}{t.isrc ? ` · ${t.isrc}` : ""}</span></p>
                      <p className="text-xs text-gray-400">
                        {t.rights.map((x, i) => (
                          <span key={i} className={x.mine ? "text-second" : ""}>
                            {i > 0 && " · "}
                            {x.name}: {RIGHTS_TYPES[x.rightsType]} {x.share}%{x.mine ? " (you)" : ""}
                          </span>
                        ))}
                      </p>
                    </div>
                  ))}
                </div>
              </Card>

              <Card title="Permissions HGC Radio receives">
                <ul className="text-sm space-y-1">
                  {a.uses.map((u) => (
                    <li key={u.key} className={u.granted ? "text-green-300" : "text-gray-500"}>{u.granted ? "✓" : "✗"} {u.label}</li>
                  ))}
                </ul>
                <p className="text-xs text-gray-400 mt-2">{a.territory} · {a.term} · non-exclusive</p>
              </Card>

              <Card title="The agreement" action={pdfUrl ? <a href={pdfUrl} download={`${a.passportNo}-agreement-v${r.version}.pdf`} className={btn.small}>Download PDF</a> : null}>
                {pdfUrl ? (
                  <iframe src={pdfUrl} title="Agreement" className="w-full h-[560px] bg-white" />
                ) : pdfFailed ? (
                  <div className="text-sm text-red-300 space-y-2">
                    <p>The agreement could not be loaded. You can sign only after reading it.</p>
                    <button type="button" className={btn.ghost} onClick={() => setPdfTry((n) => n + 1)}>Try again</button>
                  </div>
                ) : (
                  <p className="text-sm text-gray-400">Loading the document…</p>
                )}
                <p className="text-[11px] text-gray-500 mt-2 break-all">Version {r.version} · fingerprint SHA-256 {r.documentHash}</p>
              </Card>

              </>)}

              {open && (
                <Card title="Sign">
                  {pdfUrl ? (
                    <SignForm email={r.email} defaultName={r.name} onSendCode={sendCode} onSign={sign} busy={busy} />
                  ) : (
                    <p className="text-sm text-gray-400">The signing steps appear once the agreement above has loaded.</p>
                  )}
                  <div className="border-t border-white/10 mt-6 pt-4">
                    {!declining ? (
                      <button className="text-sm text-gray-400 hover:text-red-300 underline" onClick={() => setDeclining(true)}>
                        Something is wrong — I don&apos;t want to sign this
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-sm text-gray-200">Tell the artist what&apos;s wrong, for example a wrong share or a song you don&apos;t own. They can correct it and send a new request.</p>
                        <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} placeholder="What needs to change" />
                        <p className="text-xs text-gray-400">To decline, confirm it&apos;s you with the 6-digit code from your email (use &quot;Email me a code&quot; above).</p>
                        <input
                          className={`${inputCls} max-w-[160px] tracking-[0.3em] text-center`}
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="000000"
                          value={declineCode}
                          onChange={(e) => setDeclineCode(e.target.value.replace(/\D/g, ""))}
                          aria-label="Code from the email, to decline"
                        />
                        <div className="flex gap-2">
                          <button className={btn.danger} disabled={busy || !/^\d{6}$/.test(declineCode)} onClick={decline}>Decline to sign</button>
                          <button className={btn.ghost} onClick={() => setDeclining(false)}>Cancel</button>
                        </div>
                      </div>
                    )}
                  </div>
                </Card>
              )}

              <p className="text-[11px] text-gray-500">
                Questions about the shares or songs? Contact {a.applicantName}, who asked you to sign. Signing records the time ({fmtDate(new Date().toISOString())} now),
                your IP address and the document&apos;s fingerprint, to prove the signature is yours.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
