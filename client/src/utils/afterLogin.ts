/*
  Someone who came from "Advertise with us" carries ?next=ads through login or
  sign-up and lands on their Ads page. Only known words are accepted, never an
  address, so a crafted link can't send anyone elsewhere after they log in.
*/
const wantsAds = () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("next") === "ads";

export const afterLogin = (userId: string) => `/dashboard/${userId}${wantsAds() ? "/ads" : ""}`;
export const registerPath = () => (wantsAds() ? "/registation?next=ads" : "/albums/sell-album?openForm=true");
