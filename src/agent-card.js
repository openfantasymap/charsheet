/* <agent-card>: AOTM agent ID cards. Source: charsheet src/agent-card/ (scripts/build-agent-card.mjs). */
"use strict";var AgentCard=(()=>{var S=Object.defineProperty;var X=Object.getOwnPropertyDescriptor;var Y=Object.getOwnPropertyNames;var ee=Object.prototype.hasOwnProperty;var ae=(e,a)=>{for(var t in a)S(e,t,{get:a[t],enumerable:!0})},te=(e,a,t,c)=>{if(a&&typeof a=="object"||typeof a=="function")for(let i of Y(a))!ee.call(e,i)&&i!==t&&S(e,i,{get:()=>a[i],enumerable:!(c=X(a,i))||c.enumerable});return e};var ne=e=>te(S({},"__esModule",{value:!0}),e);var he={};ae(he,{AgentCardElement:()=>h,CARD_CSS:()=>$,DEFAULT_LABELS:()=>O,agencyName:()=>u,codeFontFamily:()=>T,codeFontName:()=>ce,codeGroups:()=>b,defineAgentCard:()=>C,esc:()=>n,fmtDate:()=>A,fontFaceCss:()=>ie,fontFaces:()=>k,glyphFontFamily:()=>L,labelsFor:()=>I,pickLang:()=>_,rankName:()=>R,renderCard:()=>j,safePath:()=>D,safeUrl:()=>d,themeCss:()=>v,themeVars:()=>P,tr:()=>m});var O={en:{title:"Agent ID card",name:"Agent name",rank:"Rank",noRank:"Recruit",nicknames:"Also known as",code:"Agent code",honours:"Honours",known:"Known agents",since:"since",back:"If found, return to the agency.",scan:"Scan to check this card",seal:"The seal of {agency}",copy:"Copy the agent code",copied:"Copied",public:"Public card",back_side:"Back of the card",codeHidden:"Agent code hidden",tableHonours:"Table honours",tableBy:"given by {gm} at {table}"},it:{title:"Tesserino dell\u2019agente",name:"Nome dell\u2019agente",rank:"Grado",noRank:"Recluta",nicknames:"Noto anche come",code:"Codice agente",honours:"Onorificenze",known:"Agenti conosciuti",since:"dal",back:"Se lo trovi, restituiscilo all\u2019agenzia.",scan:"Inquadra per verificare il tesserino",seal:"Il sigillo di {agency}",copy:"Copia il codice agente",copied:"Copiato",public:"Tesserino pubblico",back_side:"Retro del tesserino",codeHidden:"Codice agente nascosto",tableHonours:"Onorificenze al tavolo",tableBy:"assegnata da {gm} al tavolo \xAB{table}\xBB"}},z={band:"#1e1a15",band_ink:"#f3e7c4",stamp:"#ff8f83",ink:"#1e1a15",paper:"#fffcf5",accent:"#6e520c"},E={band:"#ede6d6",band_ink:"#3a3220",stamp:"#a3231a",ink:"#ede6d6",paper:"#1f2129",accent:"#e2bf5f"};function n(e){return String(e??"").replace(/[&<>"']/g,a=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[a])}function d(e){let a=String(e??"").trim();return/^https?:\/\//i.test(a)||a.startsWith("/")&&!a.startsWith("//")||/^data:(image\/(png|webp|jpeg|gif)|font\/woff2);base64,/i.test(a)?a:""}function N(e,a){return/^#[0-9a-fA-F]{6}$/.test(String(e))?String(e):a}function _(e){return String(e||"").toLowerCase().startsWith("it")?"it":"en"}function b(e){return String(e||"").replace(/[^0-9a-zA-Z]/g,"").toUpperCase().match(/.{1,4}/g)?.join(" ")||""}function I(e,a){return{...O[a],...e?.labels?.[a]||{}}}function m(e,a){return e?.[a]||e?.en||""}function u(e,a){return a==="it"&&e.name_it||e.name}function R(e,a,t){return e?a==="it"&&e.name_it||e.name:t.noRank}function y(e){return String(e.slug||"").replace(/[^a-z0-9-]/gi,"")}function U(e){let a=e.font?.decorative?e.readable_font:e.font;return a?.family&&d(a.url)?a:null}function k(e){let a=[],t=U(e);return t&&a.push({name:`AgentCode-${y(e)}`,url:d(t.url),display:"swap"}),e.font?.decorative&&d(e.font.url)&&a.push({name:`AgentGlyphs-${y(e)}`,url:d(e.font.url),display:"block"}),a}function T(e){return U(e)?`"AgentCode-${y(e)}"`:""}function L(e){return e.font?.decorative&&d(e.font.url)?`"AgentGlyphs-${y(e)}"`:""}function ie(e){return k(e).map(a=>`@font-face{font-family:"${a.name}";src:url("${n(a.url)}") format("woff2");font-display:${a.display}}`).join("")}function P(e){let a=e.colors?.light||z,t=e.colors?.dark||E,c=[];for(let r of Object.keys(z))c.push(`--l-${r}:${N(a[r],z[r])}`,`--d-${r}:${N(t[r],E[r])}`);let i=T(e);i&&c.push(`--ac-code-font:${i}`,"--ac-code-scale:1.3");let s=L(e);return s&&c.push(`--ac-glyph-font:${s}`),c.join(";")}function V(e){let a=Math.max(0,Math.min(5,Number(e)||0));if(!a)return"";let t=Array.from({length:a},(c,i)=>`<path d="M3 ${9+(a-1-i)*5}l7-5 7 5"/>`).join("");return`<svg class="ac-chev" viewBox="0 0 20 ${11+(a-1)*5}" aria-hidden="true">${t}</svg>`}function A(e,a){if(!e)return"";let t=new Date(String(e).slice(0,10)+"T12:00:00Z");if(isNaN(+t))return String(e);try{return new Intl.DateTimeFormat(a==="it"?"it-IT":"en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}).format(t)}catch{return String(e).slice(0,10)}}function v(e){return`.ac{${P(e)}}`}function ce(e){return T(e).replace(/"/g,"")}function D(e){return!e||typeof e.d!="string"||typeof e.viewBox!="string"||e.d.length>2e5||!/^[MLHVCSQTAZmlhvcsqtaz0-9 .,\-]*$/.test(e.d)||!/^0 0 \d{1,6}(\.\d+)? \d{1,6}(\.\d+)?$/.test(e.viewBox)?null:e}function H(e,a,t=""){let c=D(e.code_glyphs);return c?`<svg class="ac-glyphs ${t}" viewBox="${c.viewBox}" role="img" aria-label="${n(a.codeHidden)}" focusable="false"><path d="${c.d}" fill="currentColor"/></svg>`:`<span class="ac-code-hidden ${t}">${n(a.codeHidden)}</span>`}function se(e){return!L(e.agency)||e.code_hidden||!e.code?"":`<div class="ac-mrz" aria-hidden="true">${n(b(e.code))}</div>`}function x(e,a,t,c){let i=d(e.seal);if(!i)return`<span class="${c} ac-seal-none" aria-hidden="true"></span>`;let s=a.seal.replace("{agency}",u(e,t));return`<span class="${c}${e.seal_on_disc?" ac-disc":""}"><img src="${n(i)}" alt="${n(s)}" loading="lazy" decoding="async"></span>`}function g(e,a,t=""){return`<div class="ac-field ${t}"><dt>${n(e)}</dt><dd>${a}</dd></div>`}function M(e,a){return e.code_hidden?H(e,a):`<span class="ac-code">${n(b(e.code))}</span>`}function re(e,a){return`<div class="ac-tools"><button type="button" class="ac-copy" part="copy" data-action="copy"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11v14z"/></svg><span>${n(e.copy)}</span></button>${a?`<span class="ac-copied" role="status">${n(e.copied)}</span>`:""}</div>`}function oe(e,a,t,c){let i=e.agency,s=R(e.rank,t,a),r=`<span class="ac-rank">${n(s)}</span>${V(e.rank?.order)}`,o=e.nicknames?.length?g(a.nicknames,n(e.nicknames.join(", ")),"ac-nick"):"",p=u(i,t),l=se(e),f=l?" ac-has-mrz":"";if(i.layout==="profile"){let B=m(i.description,t);return`<div class="ac-face ac-profile${f}" part="face">
  <header class="ac-office">${x(i,a,t,"ac-seal")}
    <div class="ac-office-text"><p class="ac-org">${n(p)}</p>${B?`<p class="ac-unit">${n(B)}</p>`:""}
      <p class="ac-doc-row"><span class="ac-doc">${n(a.title)}</span><span class="ac-stamp">${n(m(i.stamp,t))}</span></p></div>
  </header>
  <dl class="ac-grid">
    ${g(a.name,n(e.name),"ac-wide ac-name-field")}
    ${g(a.rank,r,o?"":"ac-wide")}
    ${o}
    ${g(a.code,M(e,a),"ac-wide")}
  </dl>${l}
</div>`}let Q=p.length>34&&i.short_name?i.short_name:p;return`<div class="ac-face ac-classic${f}" part="face">
  <div class="ac-band"><span class="ac-band-name">${n(Q)}</span><span class="ac-stamp">${n(m(i.stamp,t))}</span></div>
  <div class="ac-body">${x(i,a,t,"ac-seal")}
    <dl class="ac-fields">
      ${g(a.name,n(e.name),"ac-name-field")}
      ${g(a.rank,r)}
      ${o}
      ${g(a.code,M(e,a))}
    </dl>
  </div>${l}
</div>`}function le(e,a){let t=D(e.qr);if(!t)return'<slot name="qr"></slot>';let[,,c]=t.viewBox.split(" ");return`<svg class="ac-qr-art" viewBox="-2 -2 ${+c+4} ${+c+4}" role="img" aria-label="${n(a.scan)}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${+c+4}" height="${+c+4}" fill="#fff"/><path d="${t.d}" fill="#000"/></svg>`}function de(e,a,t){let c=e.agency,i=m(c.motto,t),s=c.url||"";return`<div class="ac-face ac-back" part="face back">
  <div class="ac-band"><span class="ac-band-name">${n(c.short_name||u(c,t))}</span><span class="ac-back-title">${n(a.title)}</span></div>
  <div class="ac-back-body">
    <div class="ac-qr">${le(e,a)}<span class="ac-scan">${n(a.scan)}</span></div>
    <div class="ac-back-text">
      <p class="ac-back-label">${n(a.code)}</p>
      ${e.code_hidden?`<p class="ac-back-code">${H(e,a)}</p>`:`<p class="ac-code ac-back-code">${n(b(e.code))}</p>`}
      ${i?`<p class="ac-motto">\u201C${n(i)}\u201D</p>`:""}
      <p class="ac-back-note">${n(a.back)}</p>
      ${s?`<p class="ac-back-url">${n(s.replace(/^https?:\/\//,""))}</p>`:""}
    </div>
  </div>
</div>`}function pe(e,a,t,c){let i=[];if(c.copy&&e.code&&!e.code_hidden&&i.push(re(a,c.copied)),e.honours?.length&&i.push(`<section class="ac-annex-part"><h3>${n(a.honours)}</h3><ul class="ac-list">${e.honours.map(s=>{let r=d(s.icon);return`<li>${r?`<img src="${n(r)}" alt="" width="32" height="32" loading="lazy">`:""}<span class="ac-li-main">${n(t==="it"&&s.name_it||s.name)}</span>${s.acquired?`<span class="ac-li-sub">${n(a.since)} ${n(A(s.acquired,t))}</span>`:""}</li>`}).join("")}</ul></section>`),e.table_honours?.length){let s=r=>a.tableBy.replace("{gm}",r.gm||"\u2014").replace("{table}",r.table||"\u2014");i.push(`<section class="ac-annex-part ac-table-part"><h3>${n(a.tableHonours)}</h3><ul class="ac-list">${e.table_honours.map(r=>{let o=d(r.icon);return`<li>${o?`<img src="${n(o)}" alt="" width="32" height="32" loading="lazy">`:""}<span class="ac-li-col"><span class="ac-li-main">${n(t==="it"&&r.name_it||r.name)}</span><span class="ac-li-sub">${n(s(r))}</span></span>${r.acquired?`<span class="ac-li-sub">${n(A(r.acquired,t))}</span>`:""}</li>`}).join("")}</ul></section>`)}return e.known?.length&&i.push(`<section class="ac-annex-part"><h3>${n(a.known)}</h3><ul class="ac-list">${e.known.map(s=>`<li><span class="ac-li-main">${n(s.name)}</span><span class="ac-li-sub">${n(s.rank?t==="it"&&s.rank_it||s.rank:a.noRank)}</span></li>`).join("")}</ul></section>`),i.length?`<div class="ac-annex" part="annex">${i.join("")}</div>`:""}function j(e,a={}){let t=a.lang||"en",c=a.size||"full",i=I(e.agency,t),s=e.agency,r=R(e.rank,t,i),o=`${a.side==="back"?i.back_side:i.title}: ${e.name}, ${r}, ${u(s,t)}`,p=a.inlineTheme===!1?"":` style="${n(P(s))}"`,l=`<div class="ac ac-${c}"${p} role="group" aria-label="${n(o)}" lang="${t}">`;if(c==="chip")return`${l}${x(s,i,t,"ac-seal")}<span class="ac-chip-name">${n(e.name)}</span><span class="ac-chip-rank">${n(r)}</span></div>`;if(c==="compact")return`${l}${x(s,i,t,"ac-seal")}<span class="ac-compact-text"><span class="ac-compact-name">${n(e.name)}</span><span class="ac-compact-rank">${n(r)} \xB7 ${n(s.short_name||u(s,t))}</span>`+(e.code_hidden?H(e,i,"ac-compact-code"):`<span class="ac-code ac-compact-code">${n(b(e.code))}</span>`)+`</span>${V(e.rank?.order)}</div>`;let f=a.side==="back"?de(e,i,t):oe(e,i,t,a);return`${l}${f}${a.faceOnly||a.side==="back"?"":pe(e,i,t,a)}</div>`}var $=`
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
.ac-glyphs{display:block;height:calc(2 * 3.3cqw * 1.25);width:auto;max-width:100%;color:var(--ink)}
.ac-code-hidden{font-style:italic;font-size:.85em;opacity:.8}
.ac-mrz{position:absolute;left:0;right:0;bottom:0;height:6.2cqw;display:flex;align-items:center;justify-content:center;
  border-top:max(1px,.15cqw) solid color-mix(in srgb,var(--ink) 18%,transparent);font-family:var(--ac-glyph-font),monospace;
  font-size:2.3cqw;line-height:1;white-space:pre;overflow:hidden;color:color-mix(in srgb,var(--ink) 80%,transparent);
  -webkit-user-select:none;user-select:none}
.ac-has-mrz .ac-body{height:calc(100% - 11.2cqw - 6.2cqw)}
/* With a cipher line the readable code keeps to one line, so the face still holds four fields. */
.ac-has-mrz .ac-field .ac-code{font-size:calc(2.6cqw * var(--ac-code-scale,1));white-space:nowrap;word-spacing:0}
.ac-chev{width:2.6cqw;height:auto;flex:none;fill:none;stroke:var(--accent);stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;
  padding:.5cqw .6cqw;box-sizing:content-box;border-radius:.6cqw;background:color-mix(in srgb,var(--accent) 14%,transparent)}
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
.ac-qr-art{display:block;width:31cqw;height:31cqw;border-radius:1.4cqw}
.ac-back-code .ac-glyphs{height:calc(2 * 3.6cqw * 1.25)}
.ac-scan{font-size:2cqw;text-align:center;opacity:.8}
.ac-back-text{min-width:0;display:grid;gap:1.4cqw}
.ac-back-label{font-weight:700;font-size:2.25cqw;letter-spacing:.09em;text-transform:uppercase;opacity:.78}
.ac-back-code{font-size:calc(3.6cqw * var(--ac-code-scale,1));white-space:normal;word-spacing:.3em}
.ac-motto{font-style:italic;font-size:3.2cqw;color:var(--accent);font-weight:600}
.ac-back-note{font-size:2.5cqw}
.ac-back-url{font:600 2.3cqw/1.2 ui-monospace,monospace;opacity:.85}
/* narrow screens (a 390 px phone): bigger type, a smaller seal. Not in print, nor in the print preview. */
@media screen{@container (max-width:440px){
  :host(:not([print])) .ac-field dt{font-size:2.9cqw}
  :host(:not([print])) .ac-field dd{font-size:4.4cqw}
  :host(:not([print])) .ac-name-field dd{font-size:6.6cqw}
  :host(:not([print])) .ac-field .ac-code{font-size:calc(3.7cqw * var(--ac-code-scale,1))}
  :host(:not([print])) .ac-classic .ac-seal{width:19cqw;height:19cqw}
  :host(:not([print])) .ac-body{gap:3.4cqw;padding:2cqw 3.6cqw}
  :host(:not([print])) .ac-fields{gap:1cqw}
  :host(:not([print])) .ac-band-name{font-size:3.4cqw}
  :host(:not([print])) .ac-stamp{font-size:2.8cqw}
  :host(:not([print])) .ac-org{font-size:3.9cqw}
  :host(:not([print])) .ac-unit{font-size:3.1cqw}
  :host(:not([print])) .ac-doc{font-size:2.7cqw}
  :host(:not([print])) .ac-grid{gap:1cqw 3.4cqw;padding:2cqw 3.6cqw}
  :host(:not([print])) .ac-office{padding:2.6cqw 3.6cqw 2cqw}
  :host(:not([print])) .ac-back-code{font-size:calc(4.2cqw * var(--ac-code-scale,1))}
  :host(:not([print])) .ac-has-mrz .ac-field .ac-code{font-size:calc(2.8cqw * var(--ac-code-scale,1))}
  :host(:not([print])) .ac-has-mrz .ac-fields{gap:.6cqw}
  :host(:not([print])) .ac-motto{font-size:3.8cqw}
  :host(:not([print])) .ac-back-note, :host(:not([print])) .ac-back-url{font-size:3cqw}
  :host(:not([print])) .ac-scan{font-size:2.6cqw}
}}
/* honours and known agents, below the face */
.ac-annex{display:grid;gap:12px;margin-top:14px}
.ac-annex-part h3{margin:0 0 6px;font:700 13px/1.2 system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:var(--ink);opacity:.8}
.ac-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.ac-list li{display:flex;align-items:center;gap:10px;padding:8px 10px;background:var(--paper);border:1px solid color-mix(in srgb,var(--ink) 15%,transparent);border-radius:10px;font-size:15px}
.ac-list img{width:32px;height:32px;object-fit:contain;flex:none}
.ac-li-main{font-weight:600;flex:1;min-width:0;overflow-wrap:anywhere}
.ac-li-sub{font-size:13px;opacity:.78}
.ac-li-col{display:grid;flex:1;min-width:0;gap:1px}
.ac-li-col .ac-li-main{flex:none}
/* compact and chip */
.ac-compact{display:flex;align-items:center;gap:12px;padding:10px 14px;background:var(--paper);border:1px solid color-mix(in srgb,var(--ink) 18%,transparent);
  border-left:6px solid var(--accent);border-radius:12px}
.ac-compact .ac-seal{width:48px;height:48px}
.ac-compact-text{display:grid;min-width:0;flex:1}
.ac-compact-name{font-weight:800;font-size:16px;color:var(--accent);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ac-compact-rank{font-size:13px}
.ac-compact-code{font-size:12px;opacity:.75;white-space:normal}
svg.ac-compact-code{height:22px;opacity:.85;margin-top:2px}
.ac-compact .ac-chev{width:16px;padding:4px 5px;border-radius:5px}
.ac-chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px 3px 3px;background:var(--paper);border:1px solid color-mix(in srgb,var(--accent) 45%,transparent);border-radius:999px;font-size:14px;white-space:nowrap}
.ac-chip .ac-seal{width:22px;height:22px}
.ac-chip-name{font-weight:700}
.ac-chip-rank{opacity:.8}
.ac-chip-rank::before{content:"\xB7 "}
.ac-state{font:14px/1.4 system-ui,sans-serif;padding:10px 12px;border:1px dashed currentColor;border-radius:10px;opacity:.8}
`;var ge=["full","compact","chip"],K=typeof document<"u"&&document.currentScript?.src||"",q=new Map;function fe(){try{if(K)return new URL("/api/",K).href}catch{}return"/api/"}var G=new Set;function ue(e){if(!(typeof FontFace>"u")){for(let a of k(e.agency))if(!G.has(a.name)){G.add(a.name);try{let t=new FontFace(a.name,`url("${a.url.replace(/"/g,"%22")}") format("woff2")`,{display:a.display});document.fonts.add(t),t.load().catch(()=>{})}catch{}}}}var F=typeof Document<"u"&&"adoptedStyleSheets"in Document.prototype&&typeof CSSStyleSheet<"u"&&"replaceSync"in CSSStyleSheet.prototype,w,Z=new Map;function W(e){if(w||(w=new CSSStyleSheet,w.replaceSync($)),!e)return[w];let a=v(e.agency),t=Z.get(a);return t||(t=new CSSStyleSheet,t.replaceSync(a),Z.set(a,t)),[w,t]}function J(e){return F?"":`<style>${$}${e?v(e.agency):""}</style>`}var h=class extends HTMLElement{constructor(){super();this.copied=!1;this.seq=0;this.root=this.attachShadow({mode:"open"}),this.root.addEventListener("click",t=>{t.target?.closest?.("[data-action=copy]")&&this.copyCode()})}set data(t){this.inline=t||void 0,this.update()}get data(){return this.card}connectedCallback(){if(!this.inline){let t=this.querySelector('script[type="application/json"]');if(t?.textContent)try{this.inline=JSON.parse(t.textContent)}catch{}}this.update()}attributeChangedCallback(){this.isConnected&&this.update()}get lang_(){return _(this.getAttribute("lang")||document.documentElement.lang||navigator.language)}async update(){let t=++this.seq;if(this.inline){this.card=this.inline,this.paint();return}let c=(this.getAttribute("agent")||"").trim();if(!c){this.root.innerHTML="";return}let i=(this.getAttribute("api")||fe()).replace(/\/?$/,"/"),s=this.getAttribute("agency")||"",r=`${i}agents/${encodeURIComponent(c)}/card${s?`?agency=${encodeURIComponent(s)}`:""}`;q.has(r)||q.set(r,fetch(r,{credentials:"omit",headers:{Accept:"application/json"}}).then(o=>{if(!o.ok)throw Object.assign(new Error("card"),{status:o.status});return o.json()}));try{let o=await q.get(r);if(t!==this.seq)return;this.card=o,this.paint()}catch(o){if(q.delete(r),t!==this.seq)return;this.card=void 0;let p=o?.status||0,l=this.lang_==="it",f=p===404?l?"Nessun tesserino con questo codice.":"No agent card with this code.":l?"Il tesserino non si carica.":"The card could not be loaded.";F&&(this.root.adoptedStyleSheets=W()),this.root.innerHTML=`${J()}<p class="ac-state" role="status">${f}</p>`,this.dispatchEvent(new CustomEvent("agent-card-error",{detail:{status:p},bubbles:!0,composed:!0}))}}paint(){let t=this.card;ue(t);let c=ge.includes(this.getAttribute("size")||"")?this.getAttribute("size"):"full",i=this.getAttribute("side")==="back"?"back":"front";F&&(this.root.adoptedStyleSheets=W(t)),this.root.innerHTML=J(t)+j(t,{size:c,side:i,lang:this.lang_,faceOnly:this.hasAttribute("face-only"),copy:this.hasAttribute("copy")&&c==="full",copied:this.copied,inlineTheme:!1}),this.dispatchEvent(new CustomEvent("agent-card-load",{detail:t,bubbles:!0,composed:!0}))}copyCode(){!this.card?.code||this.card.code_hidden||navigator.clipboard?.writeText(this.card.code).then(()=>{this.copied=!0,this.paint(),this.root.querySelector("[data-action=copy]")?.focus(),clearTimeout(this.copiedTimer),this.copiedTimer=window.setTimeout(()=>{this.copied=!1,this.card&&this.paint()},2e3)},()=>{})}};h.observedAttributes=["agent","agency","size","side","lang","theme","api","face-only","copy"];function C(e="agent-card"){typeof customElements<"u"&&!customElements.get(e)&&customElements.define(e,h)}C();return ne(he);})();
