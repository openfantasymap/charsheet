/* <agent-card>: AOTM agent ID cards. Source: charsheet src/agent-card/ (scripts/build-agent-card.mjs). */
"use strict";var AgentCard=(()=>{var S=Object.defineProperty;var B=Object.getOwnPropertyDescriptor;var K=Object.getOwnPropertyNames;var V=Object.prototype.hasOwnProperty;var W=(e,a)=>{for(var t in a)S(e,t,{get:a[t],enumerable:!0})},G=(e,a,t,s)=>{if(a&&typeof a=="object"||typeof a=="function")for(let n of K(a))!V.call(e,n)&&n!==t&&S(e,n,{get:()=>a[n],enumerable:!(s=B(a,n))||s.enumerable});return e};var Z=e=>G(S({},"__esModule",{value:!0}),e);var ce={};W(ce,{AgentCardElement:()=>h,CARD_CSS:()=>v,DEFAULT_LABELS:()=>P,agencyName:()=>u,codeFontFamily:()=>y,codeFontName:()=>L,codeGroups:()=>x,defineAgentCard:()=>$,esc:()=>c,fontFaceCss:()=>J,labelsFor:()=>E,pickLang:()=>z,rankName:()=>A,renderCard:()=>R,safeUrl:()=>g,themeCss:()=>k,themeVars:()=>_,tr:()=>m});var P={en:{title:"Agent ID card",name:"Agent name",rank:"Rank",noRank:"Recruit",nicknames:"Also known as",code:"Agent code",honours:"Honours",known:"Known agents",since:"since",back:"If found, return to the agency.",scan:"Scan to check this card",seal:"The seal of {agency}",copy:"Copy the agent code",copied:"Copied",public:"Public card",back_side:"Back of the card"},it:{title:"Tesserino dell\u2019agente",name:"Nome dell\u2019agente",rank:"Grado",noRank:"Recluta",nicknames:"Noto anche come",code:"Codice agente",honours:"Onorificenze",known:"Agenti conosciuti",since:"dal",back:"Se lo trovi, restituiscilo all\u2019agenzia.",scan:"Inquadra per verificare il tesserino",seal:"Il sigillo di {agency}",copy:"Copia il codice agente",copied:"Copiato",public:"Tesserino pubblico",back_side:"Retro del tesserino"}},C={band:"#1e1a15",band_ink:"#f3e7c4",stamp:"#ff8f83",ink:"#1e1a15",paper:"#fffcf5",accent:"#6e520c"},D={band:"#ede6d6",band_ink:"#3a3220",stamp:"#a3231a",ink:"#ede6d6",paper:"#1f2129",accent:"#e2bf5f"};function c(e){return String(e??"").replace(/[&<>"']/g,a=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[a])}function g(e){let a=String(e??"").trim();return/^https?:\/\//i.test(a)||a.startsWith("/")&&!a.startsWith("//")||/^data:image\/(png|webp|jpeg|gif);base64,/i.test(a)?a:""}function T(e,a){return/^#[0-9a-fA-F]{6}$/.test(String(e))?String(e):a}function z(e){return String(e||"").toLowerCase().startsWith("it")?"it":"en"}function x(e){return String(e||"").replace(/[^0-9a-zA-Z]/g,"").toUpperCase().match(/.{1,4}/g)?.join(" ")||""}function E(e,a){return{...P[a],...e?.labels?.[a]||{}}}function m(e,a){return e?.[a]||e?.en||""}function u(e,a){return a==="it"&&e.name_it||e.name}function A(e,a,t){return e?a==="it"&&e.name_it||e.name:t.noRank}function y(e){return e.font?.family&&g(e.font.url)?`"AgentCode-${e.slug.replace(/[^a-z0-9-]/gi,"")}"`:""}function J(e){let a=y(e);return a?`@font-face{font-family:${a};src:url("${c(g(e.font.url))}") format("woff2");font-display:swap}`:""}function _(e){let a=e.colors?.light||C,t=e.colors?.dark||D,s=[];for(let i of Object.keys(C))s.push(`--l-${i}:${T(a[i],C[i])}`,`--d-${i}:${T(t[i],D[i])}`);let n=y(e);return n&&s.push(`--ac-code-font:${n}`,"--ac-code-scale:1.3"),s.join(";")}function N(e){let a=Math.max(0,Math.min(5,Number(e)||0));if(!a)return"";let t=Array.from({length:a},(s,n)=>`<path d="M2 ${3+n*5}l8 5 8-5"/>`).join("");return`<svg class="ac-chev" viewBox="0 0 20 ${8+a*5}" aria-hidden="true">${t}</svg>`}function k(e){return`.ac{${_(e)}}`}function L(e){return y(e).replace(/"/g,"")}function b(e,a,t,s){let n=g(e.seal);if(!n)return`<span class="${s} ac-seal-none" aria-hidden="true"></span>`;let i=a.seal.replace("{agency}",u(e,t));return`<span class="${s}${e.seal_on_disc?" ac-disc":""}"><img src="${c(n)}" alt="${c(i)}" loading="lazy" decoding="async"></span>`}function l(e,a,t=""){return`<div class="ac-field ${t}"><dt>${c(e)}</dt><dd>${a}</dd></div>`}function F(e){return`<span class="ac-code">${c(x(e.code))}</span>`}function Q(e,a){return`<div class="ac-tools"><button type="button" class="ac-copy" part="copy" data-action="copy"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z"/></svg><span>${c(e.copy)}</span></button>${a?`<span class="ac-copied" role="status">${c(e.copied)}</span>`:""}</div>`}function X(e,a,t,s){let n=e.agency,i=A(e.rank,t,a),r=`<span class="ac-rank">${c(i)}</span>${N(e.rank?.order)}`,o=e.nicknames?.length?l(a.nicknames,c(e.nicknames.join(", ")),"ac-nick"):"",d=u(n,t);if(n.layout==="profile"){let f=m(n.description,t);return`<div class="ac-face ac-profile" part="face">
  <header class="ac-office">${b(n,a,t,"ac-seal")}
    <div class="ac-office-text"><p class="ac-org">${c(d)}</p>${f?`<p class="ac-unit">${c(f)}</p>`:""}
      <p class="ac-doc-row"><span class="ac-doc">${c(a.title)}</span><span class="ac-stamp">${c(m(n.stamp,t))}</span></p></div>
  </header>
  <dl class="ac-grid">
    ${l(a.name,c(e.name),"ac-wide ac-name-field")}
    ${l(a.rank,r,o?"":"ac-wide")}
    ${o}
    ${l(a.code,F(e),"ac-wide")}
  </dl>
</div>`}let p=d.length>34&&n.short_name?n.short_name:d;return`<div class="ac-face ac-classic" part="face">
  <div class="ac-band"><span class="ac-band-name">${c(p)}</span><span class="ac-stamp">${c(m(n.stamp,t))}</span></div>
  <div class="ac-body">${b(n,a,t,"ac-seal")}
    <dl class="ac-fields">
      ${l(a.name,c(e.name),"ac-name-field")}
      ${l(a.rank,r)}
      ${o}
      ${l(a.code,F(e))}
    </dl>
  </div>
</div>`}function Y(e,a,t){let s=e.agency,n=m(s.motto,t),i=s.url||"";return`<div class="ac-face ac-back" part="face back">
  <div class="ac-band"><span class="ac-band-name">${c(s.short_name||u(s,t))}</span><span class="ac-back-title">${c(a.title)}</span></div>
  <div class="ac-back-body">
    <div class="ac-qr"><slot name="qr"></slot><span class="ac-scan">${c(a.scan)}</span></div>
    <div class="ac-back-text">
      <p class="ac-back-label">${c(a.code)}</p>
      <p class="ac-code ac-back-code">${c(x(e.code))}</p>
      ${n?`<p class="ac-motto">\u201C${c(n)}\u201D</p>`:""}
      <p class="ac-back-note">${c(a.back)}</p>
      ${i?`<p class="ac-back-url">${c(i.replace(/^https?:\/\//,""))}</p>`:""}
    </div>
  </div>
</div>`}function ee(e,a,t,s){let n=[];return s.copy&&n.push(Q(a,s.copied)),e.honours?.length&&n.push(`<section class="ac-annex-part"><h3>${c(a.honours)}</h3><ul class="ac-list">${e.honours.map(i=>{let r=g(i.icon);return`<li>${r?`<img src="${c(r)}" alt="" width="32" height="32" loading="lazy">`:""}<span class="ac-li-main">${c(t==="it"&&i.name_it||i.name)}</span>${i.acquired?`<span class="ac-li-sub">${c(a.since)} ${c(i.acquired)}</span>`:""}</li>`}).join("")}</ul></section>`),e.known?.length&&n.push(`<section class="ac-annex-part"><h3>${c(a.known)}</h3><ul class="ac-list">${e.known.map(i=>`<li><span class="ac-li-main">${c(i.name)}</span>${i.rank?`<span class="ac-li-sub">${c(t==="it"&&i.rank_it||i.rank)}</span>`:""}</li>`).join("")}</ul></section>`),n.length?`<div class="ac-annex" part="annex">${n.join("")}</div>`:""}function R(e,a={}){let t=a.lang||"en",s=a.size||"full",n=E(e.agency,t),i=e.agency,r=A(e.rank,t,n),o=`${a.side==="back"?n.back_side:n.title}: ${e.name}, ${r}, ${u(i,t)}`,d=a.inlineTheme===!1?"":` style="${c(_(i))}"`,p=`<div class="ac ac-${s}"${d} role="group" aria-label="${c(o)}" lang="${t}">`;if(s==="chip")return`${p}${b(i,n,t,"ac-seal")}<span class="ac-chip-name">${c(e.name)}</span><span class="ac-chip-rank">${c(r)}</span></div>`;if(s==="compact")return`${p}${b(i,n,t,"ac-seal")}<span class="ac-compact-text"><span class="ac-compact-name">${c(e.name)}</span><span class="ac-compact-rank">${c(r)} \xB7 ${c(i.short_name||u(i,t))}</span><span class="ac-code ac-compact-code">${c(x(e.code))}</span></span>${N(e.rank?.order)}</div>`;let f=a.side==="back"?Y(e,n,t):X(e,n,t,a);return`${p}${f}${a.faceOnly||a.side==="back"?"":ee(e,n,t,a)}</div>`}var v=`
:host{display:block;container-type:inline-size;max-width:520px;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;line-height:1.25}
:host([size=chip]){display:inline-block;container-type:normal;max-width:none;vertical-align:middle}
:host([size=compact]){max-width:420px}
:host([hidden]){display:none}
*{box-sizing:border-box}
.ac{--band:var(--l-band);--band_ink:var(--l-band_ink);--stamp:var(--l-stamp);--ink:var(--l-ink);--paper:var(--l-paper);--accent:var(--l-accent);
  --disc:transparent;--disc-bg:var(--band);color:var(--ink);-webkit-print-color-adjust:exact;print-color-adjust:exact}
:host([theme=dark]) .ac{--band:var(--d-band);--band_ink:var(--d-band_ink);--stamp:var(--d-stamp);--ink:var(--d-ink);--paper:var(--d-paper);--accent:var(--d-accent);--disc:#f3e9f8;--disc-bg:#f3e9f8}
@media (prefers-color-scheme:dark){:host(:not([theme=light])) .ac{--band:var(--d-band);--band_ink:var(--d-band_ink);--stamp:var(--d-stamp);--ink:var(--d-ink);--paper:var(--d-paper);--accent:var(--d-accent);--disc:#f3e9f8;--disc-bg:#f3e9f8}}
p{margin:0}dl,dd{margin:0}
.ac-face{position:relative;width:100cqw;aspect-ratio:85.6/54;overflow:hidden;background:var(--paper);border-radius:3.7cqw;
  border:max(1px,.15cqw) solid color-mix(in srgb,var(--ink) 22%,transparent);box-shadow:0 .4cqw 1.6cqw rgba(0,0,0,.14)}
:host([print]) .ac-face{box-shadow:none;border-color:color-mix(in srgb,var(--ink) 14%,transparent)}
.ac-seal{display:grid;place-items:center;flex:none;border-radius:50%;overflow:hidden}
.ac-seal img{display:block;width:100%;height:100%;object-fit:contain}
.ac-seal.ac-disc{background:var(--disc)}
.ac-seal-none{background:color-mix(in srgb,var(--accent) 18%,transparent)}
.ac-field dt{font-weight:700;font-size:max(2.25cqw,9px);letter-spacing:.09em;text-transform:uppercase;opacity:.78}
.ac-field dd{font-weight:600;font-size:3.6cqw;overflow-wrap:anywhere;display:flex;align-items:center;gap:1.2cqw}
.ac-name-field dd{font-weight:800;font-size:5.6cqw;line-height:1.1;color:var(--accent)}
.ac-code{font-family:var(--ac-code-font,ui-monospace),ui-monospace,"Courier New",monospace;letter-spacing:.04em;white-space:nowrap}
.ac-field .ac-code{font-size:calc(3.3cqw * var(--ac-code-scale,1));font-weight:500;white-space:normal;word-spacing:.15em}
.ac-chev{width:2.4cqw;height:auto;flex:none;fill:none;stroke:var(--accent);stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}
.ac-tools{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ac-copy{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:22px;
  border:1px solid color-mix(in srgb,var(--ink) 35%,transparent);color:var(--ink);font:600 14px/1 system-ui,sans-serif}
.ac-copy svg{width:18px;height:18px;fill:currentColor}
.ac-copy:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.ac-copied{font:700 14px/1 system-ui,sans-serif;color:var(--ink)}
.ac-stamp{font:800 2.3cqw/1 ui-monospace,"Courier New",monospace;letter-spacing:.14em;text-transform:uppercase;color:var(--stamp);
  border:.35cqw solid currentColor;border-radius:.7cqw;padding:.7cqw 1.4cqw;transform:rotate(-4deg);white-space:nowrap}
/* classic: the band, the seal beside the data */
.ac-band{display:flex;justify-content:space-between;align-items:center;gap:2cqw;height:11.2cqw;padding:0 4.2cqw;background:var(--band);color:var(--band_ink)}
.ac-band-name{font:700 2.9cqw/1.1 ui-monospace,"Courier New",monospace;letter-spacing:.12em;text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ac-body{display:flex;align-items:center;gap:4.2cqw;height:calc(100% - 11.2cqw);padding:2.6cqw 4.2cqw}
.ac-classic .ac-seal{width:25cqw;height:25cqw}
.ac-fields{display:grid;gap:1.5cqw;min-width:0;flex:1}
/* profile: the seal on its disc, the office, a ruled grid */
.ac-office{display:flex;align-items:center;gap:3cqw;padding:3.4cqw 4.2cqw 2.4cqw;border-bottom:.45cqw solid var(--accent)}
.ac-profile .ac-seal{width:16cqw;height:16cqw;background:var(--band);padding:1cqw}
.ac-profile .ac-seal.ac-disc{background:var(--disc-bg)}
.ac-office-text{min-width:0}
.ac-org{font-weight:800;font-size:3.4cqw;line-height:1.15;color:var(--accent)}
.ac-unit{font-size:2.6cqw;opacity:.8;margin-top:.4cqw}
.ac-doc-row{display:flex;align-items:center;gap:2.4cqw;flex-wrap:wrap;margin-top:1.2cqw}
.ac-doc{font:800 2.2cqw/1 ui-monospace,"Courier New",monospace;letter-spacing:.3em;text-transform:uppercase}
.ac-grid{display:grid;grid-template-columns:1fr 1fr;gap:1.6cqw 4cqw;padding:2.6cqw 4.2cqw}
.ac-grid .ac-field{border-bottom:max(1px,.15cqw) solid color-mix(in srgb,var(--ink) 18%,transparent);padding-bottom:.6cqw;min-width:0}
.ac-wide{grid-column:1/-1}
/* back */
.ac-back .ac-band{height:9cqw}
.ac-back-title{font:700 2.2cqw/1 ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase}
.ac-back-body{display:flex;gap:4cqw;padding:3.6cqw 4.2cqw;height:calc(100% - 9cqw);align-items:center}
.ac-qr{flex:none;width:31cqw;display:grid;justify-items:center;gap:1cqw}
.ac-qr ::slotted(*){display:block;width:31cqw !important;height:31cqw !important;background:#fff;padding:1.4cqw;border-radius:1.4cqw}
.ac-scan{font-size:2cqw;text-align:center;opacity:.8}
.ac-back-text{min-width:0;display:grid;gap:1.4cqw}
.ac-back-label{font-weight:700;font-size:2.25cqw;letter-spacing:.09em;text-transform:uppercase;opacity:.78}
.ac-back-code{font-size:calc(3.6cqw * var(--ac-code-scale,1));white-space:normal;word-spacing:.3em}
.ac-motto{font-style:italic;font-size:3.2cqw;color:var(--accent);font-weight:600}
.ac-back-note{font-size:2.5cqw}
.ac-back-url{font:600 2.3cqw/1.2 ui-monospace,monospace;opacity:.85}
/* narrow screens (a 390 px phone): bigger type, a smaller seal. Not in print. */
@media screen{@container (max-width:440px){
  .ac-field dt{font-size:2.9cqw}
  .ac-field dd{font-size:4.4cqw}
  .ac-name-field dd{font-size:6.6cqw}
  .ac-field .ac-code{font-size:calc(3.7cqw * var(--ac-code-scale,1))}
  .ac-classic .ac-seal{width:19cqw;height:19cqw}
  .ac-body{gap:3.4cqw;padding:2cqw 3.6cqw}
  .ac-fields{gap:1cqw}
  .ac-band-name{font-size:3.4cqw}
  .ac-stamp{font-size:2.8cqw}
  .ac-org{font-size:3.9cqw}
  .ac-unit{font-size:3.1cqw}
  .ac-doc{font-size:2.7cqw}
  .ac-grid{gap:1cqw 3.4cqw;padding:2cqw 3.6cqw}
  .ac-office{padding:2.6cqw 3.6cqw 2cqw}
  .ac-back-code{font-size:calc(4.2cqw * var(--ac-code-scale,1))}
  .ac-motto{font-size:3.8cqw}
  .ac-back-note,.ac-back-url{font-size:3cqw}
  .ac-scan{font-size:2.6cqw}
}}
/* honours and known agents, below the face */
.ac-annex{display:grid;gap:12px;margin-top:14px}
.ac-annex-part h3{margin:0 0 6px;font:700 13px/1.2 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--ink);opacity:.8}
.ac-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.ac-list li{display:flex;align-items:center;gap:10px;padding:8px 10px;background:var(--paper);border:1px solid color-mix(in srgb,var(--ink) 15%,transparent);border-radius:10px;font-size:15px}
.ac-list img{width:32px;height:32px;object-fit:contain;flex:none}
.ac-li-main{font-weight:600;flex:1;min-width:0;overflow-wrap:anywhere}
.ac-li-sub{font-size:13px;opacity:.78}
/* compact and chip */
.ac-compact{display:flex;align-items:center;gap:12px;padding:10px 14px;background:var(--paper);border:1px solid color-mix(in srgb,var(--ink) 18%,transparent);
  border-left:6px solid var(--accent);border-radius:12px}
.ac-compact .ac-seal{width:48px;height:48px}
.ac-compact-text{display:grid;min-width:0;flex:1}
.ac-compact-name{font-weight:800;font-size:16px;color:var(--accent);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ac-compact-rank{font-size:13px}
.ac-compact-code{font-size:12px;opacity:.75;white-space:normal}
.ac-compact .ac-chev{width:16px}
.ac-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px 3px 3px;background:var(--paper);border:1px solid color-mix(in srgb,var(--accent) 45%,transparent);border-radius:999px;font-size:14px;white-space:nowrap}
.ac-chip .ac-seal{width:22px;height:22px}
.ac-chip-name{font-weight:700}
.ac-chip-rank{opacity:.8}
.ac-chip-rank::before{content:"\xB7 "}
.ac-state{font:14px/1.4 system-ui,sans-serif;padding:10px 12px;border:1px dashed currentColor;border-radius:10px;opacity:.8}
`;var ae=["full","compact","chip"],H=typeof document<"u"&&document.currentScript?.src||"",q=new Map;function te(){try{if(H)return new URL("/api/",H).href}catch{}return"/api/"}var M=new Set;function ne(e){let a=L(e.agency),t=g(e.agency.font?.url);if(!(!a||!t||M.has(a)||typeof FontFace>"u")){M.add(a);try{let s=new FontFace(a,`url("${t.replace(/"/g,"%22")}") format("woff2")`,{display:"swap"});document.fonts.add(s),s.load().catch(()=>{})}catch{}}}var j=typeof Document<"u"&&"adoptedStyleSheets"in Document.prototype&&typeof CSSStyleSheet<"u"&&"replaceSync"in CSSStyleSheet.prototype,w,O=new Map;function I(e){if(w||(w=new CSSStyleSheet,w.replaceSync(v)),!e)return[w];let a=k(e.agency),t=O.get(a);return t||(t=new CSSStyleSheet,t.replaceSync(a),O.set(a,t)),[w,t]}function U(e){return j?"":`<style>${v}${e?k(e.agency):""}</style>`}var h=class extends HTMLElement{constructor(){super();this.copied=!1;this.seq=0;this.root=this.attachShadow({mode:"open"}),this.root.addEventListener("click",t=>{t.target?.closest?.("[data-action=copy]")&&this.copyCode()})}set data(t){this.inline=t||void 0,this.update()}get data(){return this.card}connectedCallback(){if(!this.inline){let t=this.querySelector('script[type="application/json"]');if(t?.textContent)try{this.inline=JSON.parse(t.textContent)}catch{}}this.update()}attributeChangedCallback(){this.isConnected&&this.update()}get lang_(){return z(this.getAttribute("lang")||document.documentElement.lang||navigator.language)}async update(){let t=++this.seq;if(this.inline){this.card=this.inline,this.paint();return}let s=(this.getAttribute("agent")||"").trim();if(!s){this.root.innerHTML="";return}let n=(this.getAttribute("api")||te()).replace(/\/?$/,"/"),i=this.getAttribute("agency")||"",r=`${n}agents/${encodeURIComponent(s)}/card${i?`?agency=${encodeURIComponent(i)}`:""}`;q.has(r)||q.set(r,fetch(r,{credentials:"omit",headers:{Accept:"application/json"}}).then(o=>{if(!o.ok)throw Object.assign(new Error("card"),{status:o.status});return o.json()}));try{let o=await q.get(r);if(t!==this.seq)return;this.card=o,this.paint()}catch(o){if(q.delete(r),t!==this.seq)return;this.card=void 0;let d=o?.status||0,p=this.lang_==="it",f=d===404?p?"Nessun tesserino con questo codice.":"No agent card with this code.":p?"Il tesserino non si carica.":"The card could not be loaded.";j&&(this.root.adoptedStyleSheets=I()),this.root.innerHTML=`${U()}<p class="ac-state" role="status">${f}</p>`,this.dispatchEvent(new CustomEvent("agent-card-error",{detail:{status:d},bubbles:!0,composed:!0}))}}paint(){let t=this.card;ne(t);let s=ae.includes(this.getAttribute("size")||"")?this.getAttribute("size"):"full",n=this.getAttribute("side")==="back"?"back":"front";j&&(this.root.adoptedStyleSheets=I(t)),this.root.innerHTML=U(t)+R(t,{size:s,side:n,lang:this.lang_,faceOnly:this.hasAttribute("face-only"),copy:this.hasAttribute("copy")&&s==="full",copied:this.copied,inlineTheme:!1}),this.dispatchEvent(new CustomEvent("agent-card-load",{detail:t,bubbles:!0,composed:!0}))}copyCode(){this.card&&navigator.clipboard?.writeText(this.card.code).then(()=>{this.copied=!0,this.paint(),this.root.querySelector("[data-action=copy]")?.focus(),clearTimeout(this.copiedTimer),this.copiedTimer=window.setTimeout(()=>{this.copied=!1,this.card&&this.paint()},2e3)},()=>{})}};h.observedAttributes=["agent","agency","size","side","lang","theme","api","face-only","copy"];function $(e="agent-card"){typeof customElements<"u"&&!customElements.get(e)&&customElements.define(e,h)}$();return Z(ce);})();
