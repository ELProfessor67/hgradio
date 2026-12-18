import { HGC } from "./constants.js";

/*
  The wording of the agreement and the agency letters, kept in one place so a
  music-copyright attorney can review and change it without touching code that
  builds the documents. The blueprint asks for that review before launch.

  Changing any text here changes only documents generated afterwards; every
  signed version keeps the exact bytes it was signed with.
*/

export const AGREEMENT_TITLE = "MUSIC RIGHTS AUTHORIZATION AGREEMENT";

export const agreementIntro = (applicantName) =>
  `This agreement is between the rights holder(s) named below, including ${applicantName || "the applicant"}, and ${HGC.legalName}, operating as ${HGC.operatingName} ("HGC Radio"). It identifies the exact recordings it covers and the uses each rights holder authorizes. Each person signs only for the rights that person owns, controls or is legally authorized to grant.`;

// Section headings and paragraphs, in order. {uses} etc. are filled by the builder.
export const AGREEMENT_TERMS = [
  {
    heading: "Nature of the permission",
    paragraphs: [
      "Each signer voluntarily gives HGC Radio non-exclusive permission for the uses marked \"Granted\" in this agreement, for the recordings listed in the song schedule, within the stated territory and term.",
      "Permission for broadcast and streaming is subject to any licenses and obligations HGC Radio has with music rights organizations. This agreement does not replace those licenses.",
      "Album-store listing and paid downloads or sales are separate permissions. They apply only where marked \"Granted\", and only once HGC Radio has recorded them as cleared for the track.",
    ],
  },
  {
    heading: "Ownership",
    paragraphs: [
      "No ownership passes to HGC Radio. Each rights holder keeps ownership of their musical compositions, songwriting, publishing rights, sound recordings and other intellectual property.",
      "HGC Radio will not sublicense the recordings to anyone else without separate written approval from the rights holders concerned.",
      "A performance or production credit alone does not establish ownership of a composition or a master recording.",
    ],
  },
  {
    heading: "Rights holders and authority",
    paragraphs: [
      "Each signer represents that the ownership information they gave is accurate, and that they own, control or are legally authorized to grant the rights they sign for.",
      "No signer can authorize rights belonging to another songwriter, publisher, label, recording owner or other rights holder unless they have the legal authority to do so. Where further permission is required, that rights holder must give it separately.",
      "Nothing in this agreement releases any signer from obligations to a performing rights organization, publisher or administrator. A signer whose rights are administered by such an organization grants only what that relationship permits.",
    ],
  },
  {
    heading: "Promotion, likeness and artwork",
    paragraphs: [
      "Where \"Artist name, likeness, biography and artwork\" is granted, HGC Radio may use the approved artist name, biography, photographs, likeness and album artwork to promote the recordings, the artist's albums, concerts, ministry and projects.",
    ],
  },
  {
    heading: "Sales, rewards and payments",
    paragraphs: [
      "Revenue share, commissions, payment timing and reporting for store sales follow the HGC Radio artist agreement the artist accepted at registration. HGC Radio keeps a record of every transaction and makes artist statements available.",
      "Ordinary radio listening is not a sale and creates no payable royalty under this agreement, unless a rewards program the artist has joined specifically says otherwise.",
    ],
  },
  {
    heading: "Term, withdrawal and removal",
    paragraphs: [
      "The permission lasts for the stated term. A rights holder may restrict or withdraw it at any time by written notice, including through their HGC Radio account. HGC Radio will stop the withdrawn uses within a reasonable time after receiving notice.",
      "HGC Radio may suspend any recording whose ownership is disputed until the dispute is resolved.",
    ],
  },
  {
    heading: "Warranties and indemnity",
    paragraphs: [
      "Each signer warrants that the recordings, to the extent of the rights they grant, do not infringe anyone else's rights, and accepts the warranties, indemnification, governing law and dispute terms of the HGC Radio artist agreement accepted at registration.",
    ],
  },
  {
    heading: "Electronic signatures and records",
    paragraphs: [
      "Each signer consents to sign and receive this agreement electronically. An electronic signature here has the same effect as a handwritten one. HGC Radio keeps this agreement, every signature, and an audit record of how and when each was made.",
      "Once every required party has signed, this version is locked. Any amendment creates a new version that must be signed again.",
    ],
  },
];

export const NOT_GUARANTEED =
  "HGC Radio does not promise airplay, royalties, sales, contracts or professional opportunities.";

// Agency letters: what each request type asks, in the artist's voice
export const LETTER_BODY = {
  notice: (agencyName) =>
    `I am writing to notify ${agencyName} that I have authorized ${HGC.operatingName}, operated by ${HGC.legalName}, to use the music identified below in the ways described. This is a notice only. It does not ask ${agencyName} to release, waive or change any right it administers on my behalf.`,
  acknowledgment: (agencyName) =>
    `I am writing to inform ${agencyName} that I have authorized ${HGC.operatingName}, operated by ${HGC.legalName}, to use the music identified below in the ways described, and to ask that ${agencyName} acknowledge receipt of this authorization in writing.`,
  consent: (agencyName) =>
    `I have authorized ${HGC.operatingName}, operated by ${HGC.legalName}, to use the music identified below in the ways described. To the extent the consent of ${agencyName} is required for rights it administers on my behalf, I request that consent in writing.`,
  direct_license: (agencyName) =>
    `This letter documents a direct license I have granted to ${HGC.operatingName}, operated by ${HGC.legalName}, for the works identified below, to the extent my agreement with ${agencyName} permits direct licensing. I ask that ${agencyName} note this direct license in my account and tell me if any further step is required.`,
  release: (agencyName) =>
    `I have authorized ${HGC.operatingName}, operated by ${HGC.legalName}, to use the music identified below in the ways described. I request a formal written release from ${agencyName} for those uses, if its rules permit one. I understand that no release exists until ${agencyName} confirms it in writing.`,
};

export const forwardingLine = (signerName) =>
  `${HGC.shortName} is forwarding the enclosed authorization signed by ${signerName}. The letter below is theirs; please reply to them directly.`;

export const LETTER_CLOSING =
  "Please send any reply, question or decision to me at the contact details above. A copy to HGC Radio's records is appreciated. Receipt of this letter is not, by itself, an approval of anything.";
