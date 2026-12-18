/*
  Signing invitations and one-time codes go through the same mail relay the
  site already uses for OTPs (mail.hgdjlive.com). It takes one recipient, a
  subject and a message: no attachments, CC or Reply-To. That is why agency
  letters are not emailed from here; an admin or the artist sends them through
  the organization's own channel and the send is recorded.

  Never throws. Returns whether the relay accepted the message, which is stored
  so the artist and admin can see an invite that didn't go out, and every
  signing link can also be copied and sent by hand.
*/
const RELAY = "https://mail.hgdjlive.com/send-email";

export const siteUrl = () => (process.env.SITE_URL || process.env.FRONTEND_URL || "https://hgcradio.org").replace(/\/+$/, "");

export const sendRightsMail = async ({ to, subject, message }) => {
  if (!to) return false;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const resp = await fetch(RELAY, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: to, subject, message }),
        signal: AbortSignal.timeout(15000),
      });
      if (resp.ok) return true;
      console.error(`[rights] mail relay answered ${resp.status} for "${subject}"`);
    } catch (err) {
      console.error(`[rights] mail attempt ${attempt} failed:`, err?.cause?.code || err?.message || err);
    }
  }
  return false;
};

export const inviteMessage = ({ signerName, applicantName, albumTitle, scope, link, expiresAt }) =>
  [
    `Hello ${signerName},`,
    "",
    `${applicantName} has asked you to sign the HGC Radio music rights authorization for the album "${albumTitle}".`,
    "",
    scope,
    "",
    `Review and sign here: ${link}`,
    "",
    `The link is for you only and works until ${new Date(expiresAt).toUTCString()}. You will confirm a code sent to this email address before signing. You can also decline.`,
    "",
    "HGC Radio (Hallelujah Gospel Choice Radio)",
  ].join("\n");

export const codeMessage = (code) =>
  `Your HGC Radio signing code is ${code}. It expires in 10 minutes. If you did not ask to sign a music rights authorization, ignore this email.`;
