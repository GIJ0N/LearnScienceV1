'use strict';
const KEY='ruta-adaptativa-v4',PROFILE_KEY='ruta-selected-profile-v1', app=document.getElementById('app'),statusEl=document.getElementById('status');
const INTERVALS=[1,3,7,14,30,60,90], DAY=86400000, TEMPORAL_POLICY_VERSION='delayed_review_v1', MIN_DELAY_MS=DAY;
let clock=()=>Date.now();
const now=()=>clock();
const finitePastTimestamp=(value,at=now())=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=at;
let store={goals:[],active:null},activeProfile=null,revision=null,persistQueue=Promise.resolve(),persistenceDirty=false,pendingWrites=0;
let page='profiles',busy=false;
const repairDiagnosisRequests=new Set();
const CRITERION_ASSESSMENT_VERSION='criterion_assessment_v1';
const GOAL_RELATION_VERSION='goal_relation_v1';
const GOAL_RELATION_TYPES=Object.freeze(['prerequisite','shared_principle','application','analogy','related_candidate']);
const GOAL_RELATION_STATES=Object.freeze(['proposed','confirmed','rejected']);
const GOAL_RELATION_LABELS=Object.freeze({prerequisite:'prerrequisito',shared_principle:'principio compartido',application:'aplicación',analogy:'analogía',related_candidate:'posible relación',proposed:'propuesta',confirmed:'confirmada',rejected:'rechazada'});
const goalRelationLabel=k=>GOAL_RELATION_LABELS[k]||'sin clasificar';
let criterionActivityState=null;
const E=(t,s)=>{let e=document.createElement(t);if(s!==undefined)e.textContent=s;return e};
const B=(s,f,alt=false)=>{let b=E('button',s);b.type='button';if(alt)b.className='quiet';b.onclick=f;return b};
const block=(s,variant='')=>{let x=E('section');x.className='box'+(variant?' '+variant:'');x.append(E('h2',s));app.append(x);return x};
const VISUAL_CSS=`
:root{color-scheme:light;--bg:#F3F6F1;--surface:#FFFFFF;--ink:#16211C;--muted:#55655D;--line:#D9E0D6;--go:#1F7A5C;--go-deep:#145C44;--on-go:#FFFFFF;--sun:#8A5A0C;--info:#2F5FD0;--bad:#B93A26;--good-bg:#E3F3EA;--bad-bg:#FBE9E5;--unknown-bg:#EEF0F4;--font-title:ui-rounded,"SF Pro Rounded","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;--font-body:system-ui,"Segoe UI",sans-serif;font-family:var(--font-body);background:var(--bg);color:var(--ink)}
:root[data-theme="dark"]{color-scheme:dark;--bg:#0E1512;--surface:#17211C;--ink:#EEF4EF;--muted:#A7B6AD;--line:#2C3A33;--go:#57C79E;--go-deep:#2F8F6D;--on-go:#08110D;--sun:#F2B33D;--info:#8FB0FF;--bad:#FF9C8A;--good-bg:#16352A;--bad-bg:#3A1C17;--unknown-bg:#222A33}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:var(--bg);color:var(--ink);font-family:var(--font-body);font-size:17px;line-height:1.6}h1,h2,h3{font-family:var(--font-title);font-weight:700;line-height:1.25}main{position:relative;max-width:1240px;margin:auto;padding:24px 32px 64px}main>h1{font-size:clamp(1.55rem,3vw,2.2rem);margin:.35rem 0 0}main>h1+p{margin:.2rem 0;color:var(--muted)}main>.notice{font-size:.85rem;margin:.8rem 0 1rem;max-width:76rem}.box{position:relative;background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:clamp(18px,3vw,30px);margin:18px 0;overflow:hidden}.box h2{font-size:clamp(1.28rem,2.6vw,1.85rem);margin:0 0 .45rem}.box h3{margin:1.35rem 0 .55rem}.box p,.item-prompt{line-height:1.6;max-width:68ch}.box p{color:var(--ink)}.app-nav{position:sticky;top:12px;z-index:20;display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:7px;margin:0 0 14px;border:1px solid var(--line);border-radius:16px;background:var(--surface)}.nav-brand{padding:8px 12px;font-family:var(--font-title);font-weight:700;color:var(--ink);margin-right:auto}.nav-button{background:transparent;color:var(--muted);border:1px solid transparent;border-bottom:1px solid transparent;padding:9px 11px;margin:2px}.nav-button:hover,.nav-button[aria-current="page"]{background:var(--good-bg);color:var(--ink);border-color:var(--line)}.context-strip{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:0 2px 18px;padding:10px 14px;border-left:3px solid var(--go);background:var(--surface);border-radius:4px 12px 12px 4px}.context-strip strong{color:var(--ink)}.context-strip span{color:var(--muted);font-size:.9rem}.status-pill{display:inline-flex;align-items:center;gap:7px;padding:5px 10px;border:1px solid var(--line);border-radius:999px;color:var(--muted);font-size:.78rem}.status-pill:before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor}.status-pill.good{color:var(--go-deep)}.status-pill.warn{color:var(--sun)}.status-pill.bad{color:var(--bad)}
:root[data-theme="dark"] .status-pill.good{color:var(--go)}
button{font:inherit;font-weight:700;min-height:44px;background:var(--go);color:var(--on-go);border:0;border-bottom:4px solid var(--go-deep);border-radius:14px;padding:10px 18px;margin:5px;cursor:pointer;transition:transform .12s ease,border-bottom-width .12s ease}button:hover:not(:disabled){filter:brightness(1.06)}button:active:not(:disabled){transform:translateY(2px);border-bottom-width:2px}:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,[tabindex]:focus-visible{outline:3px solid var(--info);outline-offset:2px}button:disabled{opacity:.5;cursor:not-allowed}.quiet{background:var(--surface);color:var(--ink);border:1px solid var(--line);border-bottom:4px solid var(--line)}.quiet:active:not(:disabled){border-bottom-width:2px}
.field-hint{display:block;margin:4px 0;font-size:.9rem;color:var(--ink)}input,textarea,select{font:inherit;background:var(--surface);color:var(--ink);border:1px solid var(--muted);border-radius:12px;padding:12px 14px;margin:8px 0;width:100%;min-height:44px}textarea{min-height:118px;resize:vertical}label{color:var(--ink)}.notice{color:var(--sun)}.ok{color:var(--go-deep)}.err{color:var(--bad)}small{color:var(--muted)}.two{display:flex;gap:10px;flex-wrap:wrap}.tag{display:inline-block;background:var(--unknown-bg);padding:5px 9px;border-radius:999px;margin:3px}pre{white-space:pre-wrap;font:inherit;background:var(--unknown-bg);border:1px solid var(--line);border-radius:12px;padding:13px}#status{min-height:0;position:sticky;top:78px;z-index:19;width:max-content;max-width:100%;padding:0}#status:not(:empty){padding:8px 12px;margin:0 0 10px;background:var(--surface);border:1px solid currentColor;border-radius:12px}
:root[data-theme="dark"] .ok{color:var(--go)}
.goal-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:24px}.goal-hero .hero-copy{max-width:48rem}.goal-stats{display:grid;grid-template-columns:repeat(3,minmax(96px,1fr));gap:9px;min-width:min(100%,330px)}.stat{padding:13px;border:1px solid var(--line);border-radius:14px;background:var(--unknown-bg)}.stat strong{display:block;font-size:1.3rem;color:var(--ink)}.stat span{font-size:.78rem;color:var(--muted)}.action-row{display:flex;gap:7px;flex-wrap:wrap;margin:16px -5px 0}.activity-panel{max-width:850px;margin-left:auto;margin-right:auto}
.code-editor{width:100%;min-height:44px;box-sizing:border-box;padding:10px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:15px;line-height:1.45}.activity-kicker{color:var(--go-deep);font-size:.8rem;font-weight:700}.criterion-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(250px,.46fr);gap:20px;align-items:start}.criterion-options{display:grid;gap:9px;margin:14px 0}.criterion-option{display:grid;grid-template-columns:auto 1fr;align-items:start;gap:10px;margin:0;padding:13px 14px;border:1px solid var(--line);border-radius:14px;background:var(--surface);cursor:pointer}.criterion-option:hover{border-color:var(--muted)}.criterion-option:has(input:checked){border-color:var(--go);background:var(--good-bg)}.criterion-option input{width:auto;min-height:0;margin:3px 0;accent-color:var(--go)}.criterion-aside{position:sticky;top:92px;padding:16px;border:1px solid var(--line);border-radius:16px;background:var(--unknown-bg)}.criterion-card{padding:13px;margin:10px 0;border:1px solid var(--line);border-left:4px solid var(--muted);border-radius:12px;background:var(--surface)}.criterion-card.satisfied{border-left-color:var(--go)}.criterion-card.partial{border-left-color:var(--sun)}.criterion-card.not-satisfied{border-left-color:var(--bad)}.criterion-card.not-evaluated{border-left-color:var(--info)}.criterion-card strong{display:block}.criterion-card small{display:block;margin-top:4px}.feedback-note{padding:11px 13px;border-radius:12px;background:var(--unknown-bg);border:1px solid var(--line)}
:root[data-theme="dark"] .activity-kicker{color:var(--go)}
.plan-list{list-style:none;margin:0;padding:0}.plan-topic{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--line)}.plan-name{margin:0;flex:1 1 12rem;font-weight:700}.more-practice{margin-top:12px}
.map-panel{padding:0;overflow:visible}.map-panel>h2,.map-panel>.map-intro,.map-panel>.map-warning{margin-left:24px;margin-right:24px}.map-panel>h2{padding-top:24px}.network-workspace{display:grid;grid-template-columns:minmax(0,1fr) 320px;min-height:610px;border-top:1px solid var(--line)}.network-main{min-width:0;background:#06111b}.network-toolbar{display:flex;align-items:center;gap:7px;padding:12px;border-bottom:1px solid var(--line);background:var(--surface)}.network-toolbar input{margin:0;min-width:140px}.network-toolbar button{padding:8px 11px;margin:0}.network-search-state{min-width:8rem;color:var(--muted);font-size:.8rem}.network-viewport{position:relative;min-height:548px;overflow:hidden;touch-action:none;cursor:grab}.network-viewport.is-panning{cursor:grabbing}.network-canvas{display:block;width:100%;height:548px;min-width:620px}.network-edge{stroke:#496172;stroke-width:2;fill:none;opacity:.72}.network-node{cursor:pointer}.network-node .node-halo{opacity:.16}.network-node text{pointer-events:none}.network-node.is-muted{opacity:.2}.network-node.is-selected .node-core{stroke-width:4}.network-details{border-left:1px solid var(--line);padding:20px;background:var(--surface)}.network-details h3{font-size:1.25rem;margin-top:0}.network-details .detail-status{color:var(--go-deep)}.network-dim{padding:10px 0;border-top:1px solid var(--line)}.network-legend{display:flex;gap:8px;flex-wrap:wrap;margin:12px 24px 20px}.legend-item{display:inline-flex;align-items:center;gap:7px;color:var(--muted);font-size:.8rem}.legend-dot{width:9px;height:9px;border-radius:50%}.network-list{margin:0 24px 24px}.network-list summary{cursor:pointer;color:var(--info)}.network-list-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:7px;margin-top:12px}.network-list-grid button{margin:0;text-align:left}.map-warning{color:var(--sun)}
:root[data-theme="dark"] .network-details .detail-status{color:var(--go)}
.schedule-panel p{margin:4px 0}.schedule-list{margin:8px 0 0;padding-left:18px}.schedule-list li{margin:4px 0}.schedule-list span{color:var(--muted,inherit)}
.lesson-progress{margin:0 0 14px}.lesson-stage{margin:0 0 6px;font-weight:700;color:var(--ink)}.lesson-bar{display:flex;gap:6px}.lesson-seg{flex:1;height:8px;border-radius:99px;background:var(--line)}.lesson-seg.is-done{background:var(--go)}.lesson-seg.is-current{background:var(--info)}details.why{margin:10px 0;padding:10px 14px;border:1px solid var(--line);border-radius:14px;background:var(--unknown-bg)}details.why summary{cursor:pointer;font-weight:700;color:var(--ink);min-height:44px;display:flex;align-items:center}details.why p,details.why small{max-width:68ch}.option-card{display:block;width:100%;text-align:left;background:var(--surface);color:var(--ink);border:2px solid var(--line);border-bottom-width:4px;border-radius:14px;margin:6px 0;font-weight:500}.option-card:hover:not(:disabled){border-color:var(--muted);filter:none}.option-card.is-selected{border-color:var(--info);background:var(--unknown-bg);font-weight:700}.verdict{margin:14px 0;padding:14px 16px;border:1px solid var(--line);border-left:6px solid var(--muted);border-radius:14px;color:var(--ink);animation:verdict-in 180ms ease-out}.verdict p{margin:.3rem 0;max-width:68ch}.verdict-head{font-family:var(--font-title);font-weight:700;font-size:1.1rem}.verdict.good{background:var(--good-bg);border-left-color:var(--go)}.verdict.good .verdict-head{color:var(--go-deep)}.verdict.bad{background:var(--bad-bg);border-left-color:var(--bad)}.verdict.bad .verdict-head{color:var(--bad)}.verdict.unknown{background:var(--unknown-bg);border-left-color:var(--muted)}.verdict.unknown .verdict-head{color:var(--ink)}@keyframes verdict-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}.milestone{margin:14px 0;padding:18px;border:2px solid var(--go);border-radius:18px;background:var(--good-bg);color:var(--ink)}.milestone h3{margin:0 0 .4rem}.milestone p{margin:.3rem 0}
:root[data-theme="dark"] .verdict.good .verdict-head{color:var(--go)}
.path-wrap{margin-top:8px}.path-area{margin:0 0 18px}.path-area h3{margin:0 0 8px}.path-area.is-pending{border:2px dashed var(--line);border-radius:14px;padding:12px 14px}.path-area.is-pending h3,.path-area.is-pending p{color:var(--muted)}.path{list-style:none;margin:0;padding:0;position:relative}.path:before,.path:after{content:"";position:absolute;left:13px;top:14px;width:4px;border-radius:2px}.path:before{bottom:14px;background:var(--line)}.path:after{height:0;background:var(--go)}.path.is-drawn:after,.path.is-drawing:after{height:var(--path-fill,0%)}.path.is-drawing:after{animation:path-draw 900ms ease-out}@keyframes path-draw{from{height:0}to{height:var(--path-fill,0%)}}.path-node{position:relative;min-height:44px;padding:6px 0 6px 42px}.path-dot{position:absolute;left:5px;top:12px;width:20px;height:20px;border-radius:50%;background:var(--surface);border:4px solid var(--line)}.path-node.is-done .path-dot{background:var(--go);border-color:var(--go-deep)}.path-node.is-skipped .path-dot{border-style:dashed;border-color:var(--muted)}.path-node.is-review .path-dot{border-color:var(--sun)}.path-node.is-ready .path-dot{border-color:var(--info)}.path-node.is-locked .path-dot{border-style:dotted;border-color:var(--muted)}.path-node.is-next{background:var(--good-bg);border-radius:14px;padding:12px 14px 12px 42px;margin:6px 0}.path-node.is-next .path-dot{left:6px;top:16px;border-color:var(--go-deep);box-shadow:0 0 0 4px var(--good-bg),0 0 0 6px var(--go)}.path-name{margin:0;font-family:var(--font-title);font-weight:700}.path-more>summary,details.more-practice>summary{cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center}.path-node p{margin:.25rem 0}
.nav-streak{display:inline-flex;align-items:center;gap:8px;padding:6px 10px;color:var(--ink);font-weight:700}.streak-dots{display:inline-flex;gap:3px}.streak-dot{width:9px;height:9px;border-radius:50%;background:var(--line);border:1px solid var(--muted)}.streak-dot.is-on{background:var(--go);border-color:var(--go-deep)}.daily-goal{display:flex;align-items:center;gap:16px;flex-wrap:wrap}.ring{--p:0;position:relative;width:88px;height:88px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--go) calc(var(--p) * 1%),var(--line) 0)}.ring-label{display:grid;place-items:center;width:64px;height:64px;border-radius:50%;background:var(--surface);color:var(--ink);font-family:var(--font-title);font-weight:700;font-size:1.3rem}.daily-goal p{margin:0}.daily-goal small{display:block}.target-row{display:flex;gap:6px;flex-wrap:wrap}.target-row .quiet.is-selected{border-color:var(--go);border-bottom-color:var(--go-deep);background:var(--good-bg);font-weight:700}
.nav-links{display:contents}.nav-toggle{display:none}.nav-retry{order:1}
.math-block{display:block;max-width:100%;overflow-x:auto;padding:4px 0;margin:6px 0}math{font-size:1.08em}
.wex-step{display:grid;grid-template-columns:28px minmax(0,1fr);gap:8px;align-items:start;margin:8px 0}.wex-num{font-weight:700;color:var(--info);text-align:right}.wex-slot{border:2px dashed var(--line);border-radius:12px;padding:10px;margin:8px 0}.wex-slot input{display:block;width:100%;min-height:44px;margin:6px 0}.wex-why{grid-column:1/-1;min-width:0;margin:4px 0 8px 36px}.wex-why textarea{width:100%;min-height:88px}
.lesson-example{white-space:pre-wrap;background:var(--unknown-bg);border:1px solid var(--line);border-radius:12px;padding:13px;margin:1em 0;overflow-wrap:anywhere}.explore{border:1px solid var(--line);border-radius:14px;background:var(--unknown-bg);padding:12px 14px;margin:12px 0}.explore-title{font-weight:700;margin:.2rem 0}.explore-slider{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:10px;align-items:center;margin:8px 0}.explore-slider label{font-weight:700}.explore-slider input[type=range]{grid-column:1/-1;width:100%;min-height:44px;margin:0;accent-color:var(--go)}.explore-out{font-weight:700;margin:10px 0;padding:8px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink)}.explore-pred{margin:8px 0;color:var(--ink)}.explore-takeaway{margin:10px 0;padding:8px 12px;border-left:4px solid var(--go);background:var(--surface)}.explore-chart{max-width:100%;overflow:hidden}.explore-svg{display:block;width:100%;max-width:100%;height:auto}.explore-axis{stroke:var(--muted);stroke-width:1.5;fill:none}.explore-curve{stroke:var(--info);stroke-width:2.5;fill:none}.explore-dot{fill:var(--go);stroke:var(--surface);stroke-width:2}.explore-tick{fill:var(--muted);font-size:10px}.explore select{max-width:100%;min-height:44px;margin:4px 0}
@media(max-width:820px){.goal-hero,.criterion-grid,.network-workspace{grid-template-columns:1fr}.app-nav{top:7px}.nav-brand{width:100%;padding-bottom:1px}.goal-stats{grid-template-columns:repeat(3,1fr)}.criterion-aside{position:static}.network-details{border-left:0;border-top:1px solid var(--line)}.network-canvas{min-width:540px}.network-viewport{overflow:auto}.map-panel>h2,.map-panel>.map-intro,.map-panel>.map-warning{margin-left:18px;margin-right:18px}}
@media(max-width:640px){main{margin:0 16px;padding:15px 0 48px}.app-nav{position:static;gap:4px}.nav-brand{width:auto;flex:0 0 auto}.nav-streak{flex:1 1 0;min-width:0;flex-wrap:wrap;padding:6px 4px;gap:2px 6px}.streak-dots{gap:2px}.streak-dot{width:8px;height:8px}.nav-retry{order:0;flex:1 0 100%}.nav-toggle{margin-left:auto;display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px}.nav-links{display:none;flex:1 0 100%;border-top:1px solid var(--line);padding-top:4px}.nav-links.is-open{display:grid;grid-template-columns:1fr 1fr;gap:0 6px}.nav-links .nav-button{width:100%;min-height:44px;margin:2px 0;text-align:left}button,.box>button,.action-row button{width:100%;margin:5px 0}.nav-button{width:auto}.action-row{flex-direction:column;margin:16px 0 0}.goal-stats{grid-template-columns:1fr}.network-toolbar{flex-wrap:wrap}.network-toolbar input{width:100%}.network-canvas{min-width:500px}}
.case-data{margin:6px 0 12px;padding-left:20px}.case-data li{margin:3px 0;overflow-wrap:anywhere}
details.case-stage{margin:10px 0;padding:10px 14px;border:1px solid var(--line);border-radius:14px;background:var(--unknown-bg)}.case-stage summary{cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center}.case-criterion{margin:6px 0}
.case-verdict,.mentor-state{display:inline-block;padding:2px 10px;border-radius:99px;font-weight:700;font-size:.85em;border:1px solid var(--line);color:var(--ink);background:var(--surface)}
.case-verdict.v-cumplido,.mentor-state.s-declared{background:var(--good-bg);color:var(--go-deep)}.case-verdict.v-parcial,.mentor-state.s-observed{background:var(--unknown-bg);color:var(--sun)}
.case-verdict.v-no,.mentor-state.s-expired{background:var(--bad-bg);color:var(--bad)}.case-verdict.v-no_evaluable,.mentor-state.s-none{background:var(--unknown-bg);color:var(--muted)}
:root[data-theme="dark"] .case-verdict.v-cumplido,:root[data-theme="dark"] .mentor-state.s-declared{color:var(--go)}
.mentor-item{border-top:1px solid var(--line);padding:10px 0}.mentor-code{font:700 1.5rem ui-monospace,Consolas,monospace;letter-spacing:.12em;padding:10px 14px;border:2px dashed var(--line);border-radius:12px;display:inline-block;overflow-wrap:anywhere}
@media(max-width:640px){.case-stage{padding:8px 10px}.mentor-code{font-size:1.2rem;letter-spacing:.05em}.case-stage textarea{min-height:140px}}
@media(prefers-reduced-motion:reduce){*,*:before,*:after{scroll-behavior:auto!important;transition:none!important;animation:none!important}}
.reminder-notice{display:flex;align-items:center;gap:8px 12px;flex-wrap:wrap;margin:0 2px 14px;padding:10px 14px;border-left:3px solid var(--sun);background:var(--surface);border-radius:4px 12px 12px 4px}.reminder-notice span{flex:1 1 220px;color:var(--ink)}.reminders-panel label{display:inline-flex;align-items:center;gap:6px;margin:4px 12px 4px 0;min-height:32px}.reminders-panel input[type=checkbox]{width:auto}.reminders-panel input[type=time]{width:auto;min-width:9rem}.reminder-days{display:flex;flex-wrap:wrap;margin:6px 0}.reminder-link{margin:12px 0;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--bg)}.reminder-link input{font-size:.85rem}.reminder-link a{color:var(--info);word-break:break-all}
.store-conflict{order:0;flex:1 0 100%;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 12px;margin:6px 0;border:1px solid var(--sun);border-radius:12px;background:var(--surface)}.store-conflict span{flex:1 1 220px;color:var(--ink);font-weight:700}
body{padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px);padding-top:env(safe-area-inset-top,0px)}main{padding-bottom:calc(64px + env(safe-area-inset-bottom,0px))}.app-nav{top:calc(12px + env(safe-area-inset-top,0px))}#status{top:calc(78px + env(safe-area-inset-top,0px))}
@media(max-width:820px){.app-nav{top:calc(7px + env(safe-area-inset-top,0px))}}
@media(max-width:640px){main{padding-bottom:calc(48px + env(safe-area-inset-bottom,0px))}}
@media(max-width:600px){button,.nav-button,.nav-toggle,summary,.box a,.app-nav a,.reminders-panel label{min-height:44px;min-width:44px}.box a,.app-nav a{display:inline-flex;align-items:center}input,textarea,select,.reminder-link input,.network-toolbar input{font-size:16px}}
.policy-notice{margin:14px 0;padding:14px 16px;border:1px solid var(--sun);border-left:6px solid var(--sun);border-radius:14px;background:var(--surface);color:var(--ink)}.policy-notice p{margin:.3rem 0;max-width:68ch;color:var(--ink)}
.transfer-offer{margin:10px 0;padding:12px 14px;border:1px dashed var(--line);border-radius:14px;background:var(--unknown-bg);color:var(--ink)}
.transfer-offer p{margin:.3rem 0;max-width:68ch}
.closure{margin:14px 0;padding:18px;border:1px solid var(--line);border-radius:18px;background:var(--surface);color:var(--ink)}.closure h3{margin:0 0 .5rem}.closure-ideas{margin:0 0 12px;padding-left:1.7em}.closure-ideas li{max-width:68ch;margin:.4rem 0;padding-left:.3em}.closure-ideas li::marker{font-family:var(--font-title);font-weight:700;color:var(--go-deep)}.closure-chain{margin:12px 0;padding:10px 12px;border:1px solid var(--info);border-radius:14px;max-width:68ch}.closure-chain p{margin:.2rem 0}.closure-chain>div{margin:6px 0;padding:8px 10px;border:1px solid var(--info);border-radius:12px;background:var(--unknown-bg)}.closure-chain>span{display:block;text-align:center;color:var(--info);font-weight:700;line-height:1.4}.closure-links,.closure-explain{margin:12px 0;padding:8px 14px;border:1px solid var(--line);border-radius:14px;background:var(--unknown-bg)}.closure-links summary,.closure-explain summary{cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center}.closure-links p,.closure-explain p{max-width:68ch}.closure-explain textarea{max-width:68ch}.closure small{display:block;color:var(--muted);margin-top:10px}
details.worked-example{margin:12px 0;padding:8px 14px;border:1px solid var(--line);border-radius:14px;background:var(--unknown-bg)}details.worked-example summary{cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center}details.worked-example p{max-width:68ch}
/* lote 1b: resultado de opciones (color + símbolo), menú de estudio «⋯», inicio «Hoy», plegado de «Piensa en voz alta». */
.option-card.is-right{border-color:var(--go);background:var(--good-bg);color:var(--ink);font-weight:700}.option-card.is-wrong{border-color:var(--bad);background:var(--bad-bg);color:var(--ink);font-weight:700}.option-card.is-answer{border-color:var(--go);color:var(--ink);font-weight:700}.option-card:disabled{opacity:1;cursor:default}.option-tag{display:block;margin-top:4px;font-size:.88rem;color:var(--ink)}
details.think-aloud{margin:10px 0;padding:8px 14px;border:1px solid var(--line);border-radius:14px;background:var(--unknown-bg)}details.think-aloud summary{cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center}
.study-panel{position:relative}.box.mission-panel{margin:6px 0;padding-top:12px;padding-bottom:12px}.mission-panel p{margin-top:6px;margin-bottom:6px}.study-panel .activity-kicker{margin:0 0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.study-menu{float:right;margin:0 0 6px 8px;z-index:4}.study-menu>summary{list-style:none;cursor:pointer;min-width:44px;min-height:44px;display:inline-flex;align-items:center;justify-content:center;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink);font-weight:700;font-size:1.25rem}.study-menu>summary::-webkit-details-marker{display:none}.session-close{margin-top:12px;padding-top:0}.session-close h3{margin:0 0 6px}.session-close p,.session-close small{margin:3px 0;line-height:1.35}.session-close>p,.session-close>div{margin:0 0 14px}.session-close .close-group{margin:0 0 14px}.session-close .close-group>p{margin:0 0 4px}.session-close .close-item{margin:0 0 4px}.session-close .close-proof{margin:0}.session-close>:last-child{margin-bottom:0}.session-close .close-hours{display:flex;flex-wrap:wrap;gap:4px}.session-close .close-hours button{flex:1 1 auto;width:auto;margin:2px 0;white-space:nowrap}.session-close .close-actions{display:grid;gap:8px}.box:has(>.session-close){overflow:visible}.session-close>.close-actions{position:sticky;bottom:0;z-index:2;background:var(--surface);padding:8px 0 calc(8px + env(safe-area-inset-bottom,0px))}.close-actions.pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}.session-close .close-actions button{width:100%;margin:0}.session-close .link-quiet{width:auto;background:none;border:0;box-shadow:none;text-decoration:underline;min-height:44px;margin:0;padding:6px 4px}
.study-menu-extras{display:grid;gap:8px}.study-menu[open]{position:absolute;top:12px;right:12px;min-width:min(86vw,300px);padding:8px;border:1px solid var(--line);border-radius:14px;background:var(--surface)}.study-menu[open] button{display:block;width:100%;margin:4px 0;text-align:left}
.hoy{padding:22px}body.study-mode main>h1,body.study-mode main>p{display:none}body.study-mode #status{position:static}.hoy h2{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-size:clamp(1.35rem,4vw,1.8rem);margin:0 0 .35rem}.hoy>p:first-of-type{margin:.2rem 0 .9rem;color:var(--ink);font-size:1.05rem}.hoy>button{min-height:52px;font-size:1.08rem}.hoy-camino{margin:14px 0 6px;padding:12px 14px;border:1px solid var(--line);border-radius:14px;background:var(--unknown-bg)}.hoy-camino p{margin:.2rem 0;max-width:68ch}.hoy-links{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px}.hoy-links button{margin:2px 0}
/* lote 1b2: barra inferior fija de tres pestañas; cabecera mínima; lema solo al crear perfil; color de acierto ≤250 ms; espera discreta. */
main>h1,main>p.intro,main>p.notice{display:none}body.intro-on main>h1,body.intro-on main>p.intro{display:block}
.app-tabs{position:fixed;left:0;right:0;bottom:0;z-index:30;display:flex;gap:6px;padding:6px 10px calc(6px + env(safe-area-inset-bottom,0px));background:var(--surface);border-top:1px solid var(--line)}
.app-tabs button{flex:1 1 0;min-height:48px;margin:0;border-radius:12px;background:transparent;color:var(--ink);font-weight:700}
.app-tabs button[aria-current="page"]{background:var(--go-deep);color:#fff}
main{padding-bottom:calc(72px + env(safe-area-inset-bottom,0px))}
.profile-line{margin:6px 2px 10px;color:var(--muted);font-size:.9em}details.optional{margin:6px 0 10px}details.optional>summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:700}.study-report-slot{display:grid;gap:8px}
.nav-toggle{display:none!important}
.safety-foot{margin:18px 0 0;font-size:.85em;color:var(--muted)}
.ai-mark{display:inline-block;margin-left:6px;padding:0 6px;border-radius:99px;font-size:.75em;font-weight:700;border:1px solid var(--line);color:var(--muted)}
.ai-note{display:none}.unchecked-note{margin:6px 0 10px;font-size:.85em;color:var(--muted)}
.option-card,.verdict{transition:background-color .2s ease,border-color .2s ease,color .2s ease}
.waiting{animation:waitPulse 1.6s ease-in-out infinite}
@keyframes waitPulse{0%,100%{opacity:1}50%{opacity:.55}}
`;
const THEME_KEY='ruta-theme';
function preferredTheme(){let saved=null;try{saved=localStorage.getItem(THEME_KEY)}catch{}if(saved==='light'||saved==='dark')return saved;try{return globalThis.matchMedia?.('(prefers-color-scheme: dark)')?.matches?'dark':'light'}catch{return 'light'}}
function applyTheme(theme){let root=document?.documentElement;if(root){if(root.dataset)root.dataset.theme=theme;else try{root.setAttribute?.('data-theme',theme)}catch{}}return theme}
function toggleTheme(){let next=(document?.documentElement?.dataset?.theme||preferredTheme())==='dark'?'light':'dark';applyTheme(next);try{localStorage.setItem(THEME_KEY,next)}catch{}return next}
function installVisualTheme(){if(!document?.head||document.getElementById?.('ruta-visual-v2'))return false;let style=E('style');style.id='ruta-visual-v2';style.textContent=VISUAL_CSS;document.head.append(style);applyTheme(preferredTheme());return true}
// ===== rich_content_v1 + latex_coverage_v2: fórmulas legibles (LaTeX acotado -> MathML con nodos DOM) y «Explora la relación» =====
const RICH_VERSION='rich_content_v1',MATHML_NS='http://www.w3.org/1998/Math/MathML',SVG_NS='http://www.w3.org/2000/svg';
const RICH_MAX_TEXT=8000,RICH_MAX_FORMULA=240,RICH_MAX_FORMULAS=24,TEX_MAX_TOKENS=400,TEX_MAX_DEPTH=8,TEX_MAX_NODES=600,TEX_MAX_ROWS=10,TEX_MAX_COLS=10;
const TEX_GREEK=new Map(Object.entries({alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ε',zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',iota:'ι',kappa:'κ',lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',rho:'ρ',varrho:'ϱ',sigma:'σ',varsigma:'ς',tau:'τ',upsilon:'υ',phi:'φ',varphi:'φ',chi:'χ',psi:'ψ',omega:'ω',Gamma:'Γ',Delta:'Δ',Theta:'Θ',Lambda:'Λ',Xi:'Ξ',Pi:'Π',Sigma:'Σ',Upsilon:'Υ',Phi:'Φ',Psi:'Ψ',Omega:'Ω'}));
const TEX_SYMBOLS=new Map(Object.entries({longrightarrow:'⟶',longleftarrow:'⟵',longleftrightarrow:'⟷',rightleftharpoons:'⇌',cdot:'⋅',times:'×',pm:'±',mp:'∓',le:'≤',leq:'≤',ge:'≥',geq:'≥',neq:'≠',ne:'≠',approx:'≈',infty:'∞',to:'→',rightarrow:'→',circ:'°',partial:'∂',ldots:'…',cdots:'…',dots:'…',nabla:'∇',hbar:'ℏ',ell:'ℓ',oint:'∮',iint:'∬',angle:'∠',perp:'⊥',parallel:'∥',mid:'∣',cap:'∩',cup:'∪',emptyset:'∅',varnothing:'∅',neg:'¬',lnot:'¬',land:'∧',lor:'∨',equiv:'≡',in:'∈',notin:'∉',subset:'⊂',subseteq:'⊆',supset:'⊃',supseteq:'⊇',forall:'∀',exists:'∃',Rightarrow:'⇒',Leftarrow:'⇐',Leftrightarrow:'⇔',leftarrow:'←',leftrightarrow:'↔',mapsto:'↦',implies:'⟹',iff:'⟺',propto:'∝',sim:'∼',simeq:'≃',cong:'≅',ll:'≪',gg:'≫',prime:'′',degree:'°',therefore:'∴',because:'∵',star:'⋆',ast:'∗',bullet:'•',div:'÷',backslash:'\\',langle:'⟨',rangle:'⟩',lfloor:'⌊',rfloor:'⌋',lceil:'⌈',rceil:'⌉',vert:'|',Vert:'‖'}));
const TEX_BIGOPS=new Map(Object.entries({sum:'∑',int:'∫',prod:'∏'}));
const TEX_FUNCS=new Set(['sin','cos','tan','ln','log','exp']);
// Operadores con límites: en display el subíndice va debajo (munder); en línea, como subíndice (msub).
const TEX_OPLIM=new Set(['lim','max','min','sup','inf','det','arg']);
const TEX_TEXTCMDS=new Set(['text','mathrm','textrm','textbf']);
const TEX_OPNAME=new Set(['operatorname']);
const TEX_ACCENTS=new Map(Object.entries({bar:'¯',overline:'¯',hat:'^',widehat:'^',tilde:'˜',widetilde:'˜',vec:'→',overrightarrow:'→',dot:'˙',ddot:'¨'}));
const TEX_FONTS=new Map(Object.entries({mathbb:'double-struck',mathcal:'script',mathbf:'bold',boldsymbol:'bold',mathit:'italic',mathsf:'sans-serif',mathrm:'normal',text:'normal',textrm:'normal',textbf:'bold'}));
// Cuerpo de \mathrm, \text... (con \comandos, ^ o _ dentro) o llaves: `{...}` equilibradas, o null.
const texGroup=(s,i)=>{if(s[i]!=='{')return null;let d=0;for(let k=i;k<s.length;k++){let c=s[k];if(c==='\\'){k++;continue}if(c==='{')d++;else if(c==='}'&&--d===0)return {body:s.slice(i+1,k),end:k+1}}return null};
// Contenido de $...$ sin señal que aun así es símbolo: una letra con prima o factorial (`$y'$`, `$n!$`) o una llamada (`$f(x)$`, `$P(A)$`).
const RICH_SYMBOLIC=/^\p{L}(?:'{1,2}|!)?$|^\p{L}\s*\([^()]+\)$/u;
const TEX_DOUBLE={R:'ℝ',N:'ℕ',Z:'ℤ',Q:'ℚ',C:'ℂ',P:'ℙ'};
// Estilos y límites que no cambian la lectura: se ignoran sin romper la fórmula.
const TEX_IGNORED=new Set(['displaystyle','textstyle','scriptstyle','limits','nolimits']);
const TEX_ENV_CMDS=new Set(['begin','end']);
const TEX_DELIM_CMDS=new Set(['langle','rangle','lfloor','rfloor','lceil','rceil','vert','Vert']);
// Entornos: [apertura, cierre, alineación de columnas ('spec' = la del propio entorno)].
const TEX_ENVS={matrix:['','','center'],pmatrix:['(',')','center'],bmatrix:['[',']','center'],vmatrix:['|','|','center'],Bmatrix:['{','}','center'],cases:['{','','left'],aligned:['','','right left'],'align*':['','','right left'],array:['','','spec']};
const TEX_ESC={'|':'‖'};
const TEX_FRAC=new Set(['frac','dfrac','tfrac']);
const TEX_SPACES=new Map([[',','0.17em'],[';','0.28em'],[':','0.22em'],['!','0'],[' ','0.28em'],['quad','1em'],['qquad','2em']]);
function texTokens(s){let t=[],i=0;while(i<s.length){let c=s[i];if(c===' '||c==='\t'||c==='\n'){i++;continue}
 if(c==='\\'){let m=/^[A-Za-z]+/.exec(s.slice(i+1));if(m){let name=m[0];i+=1+name.length;
   if(TEX_ENV_CMDS.has(name)){let e=/^\{([A-Za-z]+\*?)\}/.exec(s.slice(i));if(!e||!Object.prototype.hasOwnProperty.call(TEX_ENVS,e[1]))return null;i+=e[0].length;t.push({k:name,v:e[1]})}
   else if(TEX_OPNAME.has(name)){if(s[i]==='*')i++;while(s[i]===' ')i++;if(s[i]!=='{')return null;let j=s.indexOf('}',i);if(j<0)return null;let body=s.slice(i+1,j);if(!body||/[\\{$]/.test(body))return null;t.push({k:'opname',v:body});i=j+1}
   else if(TEX_TEXTCMDS.has(name)){while(s[i]===' ')i++;let g=texGroup(s,i);if(!g||!g.body||/\$/.test(g.body)||(g.body.match(/\\[A-Za-z]+/g)||[]).some(c=>!TEX_GREEK.has(c.slice(1))&&!TEX_SYMBOLS.has(c.slice(1))))return null;i=g.end;if(!/[\\{}^_]/.test(g.body)){t.push({k:'text',v:g.body});}else{let inner=texTokens(g.body);if(!inner)return null;t.push({k:'cmd',v:name},{k:'{'},...inner,{k:'}'})}}
   else if(name==='SI'){let g1=texGroup(s,i),g2=g1&&texGroup(s,g1.end);if(!g1||!g2)return null;i=g2.end;let a=texTokens(g1.body),b=texTokens(g2.body);if(!a||!b)return null;t.push(...a,{k:'text',v:' '},...b)}
   else if(name==='ce'){let g=texGroup(s,i);if(!g)return null;i=g.end;let plain=texStrip(g.body).replace(/[{}]/g,'').trim();if(!plain)return null;t.push({k:'text',v:plain})}
   else t.push({k:'cmd',v:name})}
  else{let d=s[i+1];if(d==='\\'){t.push({k:'nl'});i+=2}else if(d!==undefined&&',;:! %{}$#&_|'.includes(d)){t.push({k:'esc',v:d});i+=2}else return null}}
 else if(c>='0'&&c<='9'){let m=/^\d+(?:[.,]\d+)?/.exec(s.slice(i));t.push({k:'num',v:m[0]});i+=m[0].length}
 else if((c>='A'&&c<='Z')||(c>='a'&&c<='z')){t.push({k:'id',v:c});i++}
 else if(c==='{'||c==='}'||c==='^'||c==='_'){t.push({k:c});i++}
 else if(c==='&'){t.push({k:'amp'});i++}
 else if("+-=<>/()[]|,;:!.*'".includes(c)){t.push({k:'op',v:c});i++}
 else if(c.charCodeAt(0)>127&&!(c>='\ud800'&&c<='\udfff')){t.push({k:'u',v:c});i++}
 else return null;if(t.length>TEX_MAX_TOKENS)return null}return t}
function texParse(tokens,display){let pos=0,count=0;const fail=()=>{throw new RangeError('tex')},peek=()=>tokens[pos],bump=()=>{if(++count>TEX_MAX_NODES)fail()};
 function seq(stop,depth){if(depth>TEX_MAX_DEPTH)fail();let c=[];for(;;){let tk=peek();if(!tk){if(stop)fail();break}if(tk.k==='}'){if(stop==='}')break;fail()}if(tk.k==='cmd'&&tk.v==='right'){if(stop==='right')break;fail()}c.push(atom(depth))}return {t:'row',c}}
 function group(depth){if(!peek()||peek().k!=='{')fail();pos++;let r=seq('}',depth+1);pos++;return r}
 function arg(depth){let tk=peek();if(!tk)fail();if(tk.k==='{')return group(depth);if(tk.k==='num'&&tk.v.length>1){let extra=texTokens(tk.v.slice(1));if(!extra)fail();tokens.splice(pos,1,{k:'num',v:tk.v[0]},...extra)}return base(depth+1)}
 function atom(depth){let b=base(depth),sub=null,sup=null;for(;;){let tk=peek();if(tk&&tk.k==='cmd'&&TEX_IGNORED.has(tk.v)){pos++;continue}if(tk&&tk.k==='^'){if(sup)fail();pos++;sup=arg(depth)}else if(tk&&tk.k==='_'){if(sub)fail();pos++;sub=arg(depth)}else break}bump();
  if(sub&&!sup&&display&&b.t==='opl')return {t:'under',b,sub};if(sub&&sup)return {t:'subsup',b,sub,sup};if(sup)return {t:'sup',b,sup};if(sub)return {t:'sub',b,sub};return b}
 function delim(){let tk=tokens[pos++];if(!tk)fail();if(tk.k==='op'&&'()[]|.'.includes(tk.v))return tk.v==='.'?'':tk.v;if(tk.k==='esc'&&'{}|'.includes(tk.v))return TEX_ESC[tk.v]||tk.v;if(tk.k==='cmd'&&TEX_DELIM_CMDS.has(tk.v))return TEX_SYMBOLS.get(tk.v);fail()}
 // Celda de una matriz o de un entorno: átomos hasta & , \\ o \end.
 function cell(depth){let c=[];for(;;){let tk=peek();if(!tk)fail();if(tk.k==='amp'||tk.k==='nl'||tk.k==='end')break;c.push(atom(depth))}return {t:'row',c}}
 function arraySpec(){if(!peek()||peek().k!=='{')fail();pos++;let a=[];for(;;){let tk=peek();if(!tk)fail();pos++;if(tk.k==='}')break;let cv=tk.v;if(tk.k==='id'&&'lcr'.includes(cv))a.push(cv==='l'?'left':cv==='r'?'right':'center');else if(tk.k==='op'&&cv==='|'){}else fail()}if(!a.length)fail();return a}
 function env(name,depth){let spec=TEX_ENVS[name],align=spec[2]==='spec'?arraySpec():spec[2].split(' '),rows=[],row=[];
  for(;;){let cl=cell(depth+1);row.push(cl);let tk=peek();if(!tk)fail();
   if(tk.k==='amp'){pos++;continue}
   if(tk.k==='nl'){pos++;rows.push(row);row=[];continue}
   if(tk.k==='end'){if(tk.v!==name)fail();pos++;if(!(rows.length&&row.length===1&&!cl.c.length))rows.push(row);break}
   fail()}
  if(rows.length>TEX_MAX_ROWS||rows.some(r=>r.length>TEX_MAX_COLS))fail();
  let tbl={t:'table',rows,align};return spec[0]||spec[1]?{t:'fenced',open:spec[0],close:spec[1],c:[tbl]}:tbl}
 function command(n,depth){
  if(TEX_FRAC.has(n)){let a=arg(depth),b=arg(depth);return {t:'frac',a,b}}
  if(n==='binom'){let a=arg(depth),b=arg(depth);return {t:'binom',a,b}}
  if(n==='sqrt'){let nx=peek();if(nx&&nx.k==='op'&&nx.v==='['){pos++;let c=[];for(;;){let t2=peek();if(!t2)fail();if(t2.k==='op'&&t2.v===']'){pos++;break}c.push(atom(depth+1))}let body=arg(depth);return {t:'root',idx:{t:'row',c},body}}return {t:'sqrt',body:arg(depth)}}
  if(TEX_ACCENTS.has(n))return {t:'acc',b:arg(depth),ch:TEX_ACCENTS.get(n)};
  if(TEX_FONTS.has(n))return {t:'font',v:TEX_FONTS.get(n),b:arg(depth)};
  if(TEX_GREEK.has(n))return {t:'mi',v:TEX_GREEK.get(n)};if(TEX_SYMBOLS.has(n))return {t:'mo',v:TEX_SYMBOLS.get(n)};if(TEX_BIGOPS.has(n))return {t:'mo',v:TEX_BIGOPS.get(n),big:true};
  if(n==='overset'||n==='stackrel'){let a=arg(depth),b=arg(depth);return {t:'over2',a,b}}
  if(n==='underset'){let a=arg(depth),b=arg(depth);return {t:'under2',a,b}}
  if(n==='xrightarrow'||n==='xleftarrow')return {t:'xarr',ch:n==='xrightarrow'?'→':'←',a:arg(depth)};
  if(TEX_OPLIM.has(n))return {t:'opl',v:n};if(TEX_FUNCS.has(n))return {t:'mi',v:n};if(TEX_SPACES.has(n))return {t:'mspace',w:TEX_SPACES.get(n)};
  if(TEX_IGNORED.has(n))return {t:'row',c:[]};
  if(n==='left'){let open=delim(),inner=seq('right',depth+1);if(!peek()||peek().k!=='cmd'||peek().v!=='right')fail();pos++;let close=delim();return {t:'fenced',open,close,c:inner.c}}
  if(n==='right')fail();
  // Degradación: un comando desconocido se dibuja como su nombre en texto recto, sin barra.
  return {t:'mtext',v:n}}
 function base(depth){if(depth>TEX_MAX_DEPTH)fail();let tk=tokens[pos++];if(!tk)fail();bump();
  switch(tk.k){case 'num':return {t:'mn',v:tk.v};case 'id':return {t:'mi',v:tk.v};case 'u':return /\p{L}/u.test(tk.v)?{t:'mi',v:tk.v}:{t:'mo',v:tk.v};
   case 'op':return {t:'mo',v:tk.v==='-'?'−':tk.v==='*'?'∗':tk.v==='\''?'′':tk.v};case 'text':return {t:'mtext',v:tk.v};case 'opname':return {t:'opl',v:tk.v};
   case 'esc':return TEX_SPACES.has(tk.v)?{t:'mspace',w:TEX_SPACES.get(tk.v)}:{t:'mo',v:TEX_ESC[tk.v]||tk.v};
   case '{':pos--;return group(depth);
   case 'begin':return env(tk.v,depth);
   // ^ o _ sin base (p. ej. `^\circ` tras un espacio): base vacía; el índice se aplica en atom().
   case '^':case '_':pos--;return {t:'row',c:[]};
   case 'cmd':return command(tk.v,depth);
   default:fail()}}
 let root=seq(null,0);return root}
// Aplica una variante (mathvariant) a las hojas de un subárbol; doble trazo usa el carácter propio para R N Z Q C P.
function texFont(n,v){if(!n||typeof n!=='object')return;if(n.t==='mi'||n.t==='mn'){if(n.t==='mi'&&v==='double-struck'&&Object.prototype.hasOwnProperty.call(TEX_DOUBLE,n.v)){n.v=TEX_DOUBLE[n.v];return}n.fv=v;return}
 if(n.t==='table'){n.rows.forEach(r=>r.forEach(c=>texFont(c,v)));return}
 for(const k of ['c','a','b','sub','sup','body','idx']){let x=n[k];if(Array.isArray(x))x.forEach(y=>texFont(y,v));else if(x&&typeof x==='object')texFont(x,v)}}
function texBuild(node,mk){let leaf=(name,text)=>{let e=mk(name);e.textContent=text;return e},wrap=(name,...kids)=>{let e=mk(name);for(let k of kids)e.append(k);return e},row=n=>{let e=mk('mrow');for(let c of n.c)e.append(texBuild(c,mk));return e},B=x=>texBuild(x,mk);
 switch(node.t){case 'row':return row(node);case 'mn':return leaf('mn',node.v);
  case 'mi':{let e=leaf('mi',node.v);if(node.fv)e.setAttribute('mathvariant',node.fv);return e}
  case 'opl':return leaf('mi',node.v);case 'under':return wrap('munder',B(node.b),B(node.sub));
  case 'mo':{let e=leaf('mo',node.v);if(node.big)e.setAttribute('largeop','true');return e}
  case 'mtext':return leaf('mtext',node.v);case 'mspace':{let e=mk('mspace');e.setAttribute('width',node.w);return e}
  case 'frac':return wrap('mfrac',B(node.a),B(node.b));case 'binom':{let f=wrap('mfrac',B(node.a),B(node.b));f.setAttribute('linethickness','0');return wrap('mrow',leaf('mo','('),f,leaf('mo',')'))}
  case 'acc':{let e=wrap('mover',B(node.b),leaf('mo',node.ch));e.setAttribute('accent','true');return e}
  case 'font':texFont(node.b,node.v);return B(node.b);
  case 'table':{let e=mk('mtable'),cols=Math.max(...node.rows.map(r=>r.length)),al=[];for(let i=0;i<cols;i++)al.push(node.align[i%node.align.length]);e.setAttribute('columnalign',al.join(' '));for(let r of node.rows){let tr=mk('mtr');for(let c of r){let td=mk('mtd');td.append(B(c));tr.append(td)}e.append(tr)}return e}
  case 'over2':return wrap('mover',B(node.b),B(node.a));case 'under2':return wrap('munder',B(node.b),B(node.a));case 'xarr':return wrap('mover',leaf('mo',node.ch),B(node.a));
  case 'sqrt':return wrap('msqrt',B(node.body));case 'root':return wrap('mroot',B(node.body),B(node.idx));
  case 'sup':return wrap('msup',B(node.b),B(node.sup));case 'sub':return wrap('msub',B(node.b),B(node.sub));case 'subsup':return wrap('msubsup',B(node.b),B(node.sub),B(node.sup));
  case 'fenced':{let e=mk('mrow');if(node.open)e.append(leaf('mo',node.open));for(let c of node.c)e.append(texBuild(c,mk));if(node.close)e.append(leaf('mo',node.close));return e}}
 throw new RangeError('tex')}
// Devuelve un elemento <math> o null (no soportado, mal balanceado, demasiado largo o sin createElementNS): quien llama muestra el texto degradado, nunca el crudo.
function texToMathML(src,display=false){if(typeof src!=='string'||!src.trim()||src.length>RICH_MAX_FORMULA||typeof document==='undefined'||typeof document.createElementNS!=='function'||/[\p{Cc}\p{Cf}]/u.test(src.replace(/[\t\n]/g,'')))return null;
 try{let tokens=texTokens(src);if(!tokens||!tokens.length)return null;let ast=texParse(tokens,display),mk=name=>document.createElementNS(MATHML_NS,name),math=mk('math'),label=texStrip(src).replace(/[{}]/g,' ').replace(/\s+/g,' ').trim();math.setAttribute('display',display?'block':'inline');math.setAttribute('alttext',label);for(let c of ast.c)math.append(texBuild(c,mk));return math}catch{return null}}
// Degradación de un tramo que no convierte: sin $ envolventes y sin barra de comando (`\frac` -> `frac`); nunca el crudo.
const texStrip=s=>s.replace(/\\\\/g,' ; ').replace(/&/g,' ').replace(/\\([A-Za-z]+)/g,'$1').replace(/\\([%#&_{}|$])/g,'$1').replace(/\\[,;:! ]/g,' ');
function richClose(text,from,display){let i=from;while(i<text.length){let c=text[i];if(c==='\\'){i+=2;continue}if(c==='$'){if(display)return text[i+1]==='$'?i:-1;if(text[i+1]==='$')return -1;return i}if(!display&&c==='\n')return -1;i++}return -1}
// Señal matemática real de una fórmula en línea (espejo de has_math_signal en explore_expr.py): un comando `\`, `^`, `_`, `=`/`<`/`>`, llaves,
// un operador entre operandos, una sola letra o una tupla numérica. `echo $HOME/$USER`, `$x=$y;` o `grep ^a$|^b$` no son fórmulas.
const RICH_SIGNAL=/\\[A-Za-z]|[\^_=<>{}'!|]|[\p{L}\p{N}_)\]}]\s*[+\-*/]\s*[\p{L}\p{N}_(\[\\{]/u,RICH_VAR=/^\s*\p{L}\s*$/u,RICH_NEAR=240;
// Tupla o intervalo numérico entre paréntesis o corchetes: `$(0,0)$`, `$[-1, 2.5]$`. Dos o más números; nada más.
const RICH_TUPLE=/^\s*[(\[]\s*-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)+\s*[)\]]\s*$/u;
const richSignal=src=>RICH_SIGNAL.test(src)||RICH_VAR.test(src)||RICH_TUPLE.test(src),richWord=ch=>ch!==undefined&&/[\p{L}\p{N}]/u.test(ch);
// Segmenta un texto de CONTENIDO (nunca texto del aprendiz). null = no hay nada que interpretar.
// Reglas: no se interpreta entre `backticks`; una fórmula en línea no va pegada a letra/dígito antes del `$` de apertura ni a letra, dígito o `/` tras el de cierre,
// no empieza ni termina en espacio y debe tener señal matemática; `$a$$b$` pegadas se dejan literales; más de 24 fórmulas => todo literal.
// Comandos LaTeX que, sin `$`, indican matemática (misma lista que LATEX_COMMAND_NAMES en learnscience/core.py).
const LATEX_BARE_COMMANDS=new Set(['Delta','Gamma','Lambda','Omega','Phi','Pi','Psi','Sigma','Theta','Xi','Upsilon','alpha','approx','beta','binom','cdot','cdots','chi','circ','cos','delta','dfrac','dots','epsilon','eta','exp','frac','gamma','ge','geq','infty','int','iota','kappa','lambda','ldots','le','left','leq','ln','log','mathbf','mathrm','mp','mu','ne','neq','nu','omega','partial','phi','pi','pm','prod','psi','qquad','quad','rho','right','rightarrow','sigma','sin','sqrt','sum','tan','tau','text','textbf','textrm','tfrac','theta','times','to','upsilon','varepsilon','varphi','varrho','varsigma','vartheta','xi','zeta',
 'nabla','hbar','ell','oint','iint','angle','perp','parallel','mid','cap','cup','emptyset','varnothing','neg','lnot','land','lor','equiv','in','notin','subset','subseteq','supset','supseteq','forall','exists','Rightarrow','Leftarrow','Leftrightarrow','leftarrow','leftrightarrow','mapsto','implies','iff','propto','sim','simeq','cong','ll','gg','prime','degree','therefore','because','star','ast','bullet','div','backslash','langle','rangle','lfloor','rfloor','lceil','rceil','vert','Vert',
 'lim','max','min','sup','inf','det','arg','bar','overline','hat','widehat','tilde','widetilde','vec','overrightarrow','dot','ddot','operatorname','mathbb','mathcal','boldsymbol','mathit','mathsf','displaystyle','textstyle','scriptstyle','limits','nolimits','begin','end','SI','ce','overset','stackrel','underset','xrightarrow','xleftarrow','longrightarrow','longleftarrow','longleftrightarrow','rightleftharpoons']);
// Escapes de símbolo que también indican matemática sin `$` (`50\%`, `\{1,2\}`).
const LATEX_BARE_ESC=new Set(['%','#','&','_','{','}','|',',',';','!',':']);
const bareLatex=text=>{for(const m of text.matchAll(/\\([A-Za-z]+|[%#&_{}|,;!:])/g))if(LATEX_BARE_COMMANDS.has(m[1])||LATEX_BARE_ESC.has(m[1]))return true;return false};
// Tramos matemáticos sin `$` (bare_latex_spans_v1): empiezan en un comando conocido (o en operandos pegados sin espacio) y terminan antes de una palabra de 2+ letras.
const RICH_MATH_WORDS=new Set(['dx','dy','dt','dz','du','dv','dr','ds']),RICH_MATH_OPS='+-=/*()<>|',RICH_CMD_RE=/\\(?:[A-Za-z]+|[^A-Za-z])/y;
const richLetter=ch=>ch!==undefined&&/\p{L}/u.test(ch),richDigit=ch=>ch!==undefined&&/[0-9]/.test(ch),richSpace=ch=>ch!==undefined&&/\s/.test(ch);
const richWordAt=(text,j)=>{let k=j;while(k<text.length&&richLetter(text[k]))k++;return text.slice(j,k)};
// Token matemático en j (sin espacio previo): comando, dígito, operador, letra suelta o diferencial (dx).
const richMathAt=(text,j)=>{let c=text[j];if(c===undefined)return false;if(c==='\\'||richDigit(c)||RICH_MATH_OPS.includes(c))return true;if(richLetter(c)){let w=richWordAt(text,j);return w.length===1||RICH_MATH_WORDS.has(w)}return false};
// Fin exclusivo de un grupo {...} que empieza en i, o -1 si no está balanceado.
const richGroupEnd=(text,i)=>{let d=0;for(let k=i;k<text.length;k++){let c=text[k];if(c==='\\'){k++;continue}if(c==='{')d++;else if(c==='}'&&--d===0)return k+1}return -1};
// Inicio del tramo: el comando, más los operandos pegados sin espacio justo antes (`2\cdot`, `x=\frac`). `f(x) = \frac` no los arrastra.
const richSpanStart=(text,k)=>{let s=k;while(s>0){let c=text[s-1];if(richSpace(c))break;if(richDigit(c)||RICH_MATH_OPS.includes(c)||c==='^'||c==='_'){s--;continue}if(richLetter(c)&&!richLetter(text[s-2])){s--;continue}break}return s};
// Fin exclusivo del tramo que empieza en k (un comando), o -1 si está mal formado (llave sin cerrar, `^` sin argumento).
// Una letra minúscula suelta (la palabra «y», «m» de «60 \mu m y la densidad») solo sigue si después viene un operador, un dígito o el final; una mayúscula (unidad C de ^\circ C) siempre sigue.
const richLoneOk=(text,j)=>{if(!richLetter(text[j]))return true;let w=richWordAt(text,j);if(w.length!==1||/[A-Z]/.test(w))return true;let k=j+1;while(k<text.length&&richSpace(text[k]))k++;return k>=text.length||/[\^_=+\-*/(),0-9]/.test(text[k])};
const richBareSpan=(text,k)=>{let i=k;const arg=j=>{if(text[j]==='{')return richGroupEnd(text,j);if(text[j]==='\\'){RICH_CMD_RE.lastIndex=j;return RICH_CMD_RE.exec(text)?RICH_CMD_RE.lastIndex:-1}return j<text.length?j+1:-1};
 while(i<text.length){let c=text[i];
  if(c==='\\'){let be=/^\\begin\{([A-Za-z]+\*?)\}/.exec(text.slice(i));if(be){let at=text.indexOf('\\end{'+be[1]+'}',i);if(at<0)return -1;i=at+be[1].length+6;continue}
   RICH_CMD_RE.lastIndex=i;if(!RICH_CMD_RE.exec(text))return -1;i=RICH_CMD_RE.lastIndex;continue}
  if(c==='{'){let e=richGroupEnd(text,i);if(e<0)return -1;i=e;continue}
  if(c==='^'||c==='_'){let e=arg(i+1);if(e<0)return -1;i=e;continue}
  if(richDigit(c)||RICH_MATH_OPS.includes(c)){i++;continue}
  if(c===','||c==='.'){if(richMathAt(text,i+1)){i++;continue}return i}
  if(richLetter(c)){let w=richWordAt(text,i);if(w.length===1||RICH_MATH_WORDS.has(w)){i+=w.length;continue}return i}
  if(richSpace(c)){let j=i;while(j<text.length&&richSpace(text[j]))j++;if(richMathAt(text,j)&&richLoneOk(text,j)){i=j;continue}return i}
  return i}
 return i};
const GAP_STATUS_LABELS=new Map([['CONFIRMED','confirmada'],['SUSPECTED','sospechada'],['REJECTED','descartada']]);
// Estado de una laguna para la UI (solo texto visible; el dato interno no cambia).
const gapStatusLabel=status=>GAP_STATUS_LABELS.get(status)||'incierta';
function richParts(text){if(typeof text!=='string'||text.length>RICH_MAX_TEXT||typeof document==='undefined'||typeof document.createElementNS!=='function')return null;
 // \( \) y \[ \] se tratan como $ y $$ (mismas reglas de decisión).
 const delimNorm=text.replace(/\\\(([\s\S]*?)\\\)/g,(m,b)=>'$'+b+'$').replace(/\\\[([\s\S]*?)\\\]/g,(m,b)=>'$$'+b+'$$'),delimChanged=delimNorm!==text;text=delimNorm;
 // Sin `$` solo se convierten tramos que empiezan en un comando LaTeX conocido; el resto queda como texto con sus espacios. Un tramo que no convierte se degrada (sin barra ni $).
 if(text.indexOf('$')<0){if(!bareLatex(text))return null;let out=[],buf='',i=0,pos=0,formulas=0,changed=false,cmd=/\\([A-Za-z]+|[%#&_{}|,;!:])/g;const flush=()=>{if(buf){out.push(typeof document.createTextNode==='function'?document.createTextNode(buf):E('span',buf));buf=''}};
  while(pos<text.length){cmd.lastIndex=pos;let m=cmd.exec(text);if(!m)break;let name=m[1];
   if(!LATEX_BARE_COMMANDS.has(name)&&!LATEX_BARE_ESC.has(name)){buf+=text.slice(i,m.index)+texStrip(m[0]);i=m.index+m[0].length;pos=i;changed=true;continue}
   let e=richBareSpan(text,m.index);if(e<0){buf+=text.slice(i,m.index)+name;i=m.index+m[0].length;pos=i;changed=true;continue}
   let s=Math.max(richSpanStart(text,m.index),i),math=texToMathML(text.slice(s,e),false);
   if(!math){buf+=text.slice(i,s)+texStrip(text.slice(s,e));i=e;pos=e;changed=true;continue}
   if(formulas>=RICH_MAX_FORMULAS)return null;
   buf+=text.slice(i,s);flush();out.push(math);formulas++;i=e;pos=e;changed=true}
  buf+=text.slice(i);flush();return changed?out:null}
 let out=[],buf='',i=0,formulas=0,changed=delimChanged;const flush=()=>{if(buf){out.push(typeof document.createTextNode==='function'?document.createTextNode(buf):E('span',buf));buf=''}};
 while(i<text.length){let c=text[i];
  if(c==='`'){let j=text.indexOf('`',i+1);if(j>0){buf+=text.slice(i,j+1);i=j+1;continue}buf+=c;i++;continue}
  if(c==='\\'&&text[i+1]==='$'){buf+='$';i+=2;changed=true;continue}
  if(c==='\\'&&i+1<text.length){let m=/^\\([A-Za-z]+|[%#&_{}|,;!:])/.exec(text.slice(i));if(m&&(LATEX_BARE_COMMANDS.has(m[1])||LATEX_BARE_ESC.has(m[1]))){let e=richBareSpan(text,i);if(e<=i)e=i+m[0].length;buf+=texStrip(text.slice(i,e));i=e;changed=true;continue}buf+=c+text[i+1];i+=2;continue}
  if(c==='$'){let display=text[i+1]==='$',open=display?2:1,j=richClose(text,i+open,display);
   if(j>=0){let src=text.slice(i+open,j),next=text[j+open],raw=/\\/.test(src),t=src.trim(),sig=richSignal(t),ok=!!t&&!richWord(text[i-1])&&(display?(sig||/\\[%#&_{}|]/.test(src)):(!richWord(next)&&next!=='/'&&(sig||RICH_SYMBOLIC.test(t))));
    let math=ok?texToMathML(t,display):null;
    if(math){if(formulas>=RICH_MAX_FORMULAS)return null;flush();if(display){let wrap=E('span');wrap.className='math-block';wrap.append(math);out.push(wrap)}else out.push(math);formulas++;i=j+open;changed=true;continue}
    if(ok&&!raw){buf+=text.slice(i,j+open);i=j+open;continue}
    if(ok||raw){buf+=raw?texStrip(src):text.slice(i,j+open);changed=changed||raw;i=j+open;continue}}
   buf+=display?'$$':'$';i+=open;continue}
  buf+=c;i++}
 flush();return changed?out:null}
// Único punto de pintado de texto de contenido: igual que E(), pero interpreta $...$ y $$...$$. Texto sin `$` queda idéntico a E().
function richInto(el,text){let parts=richParts(text);if(!parts){el.textContent=text;return el}el.textContent='';el.append(...parts);return el}
function X(tag,text,cls){let e=E(tag);if(cls)e.className=cls;if(text===undefined)return e;if(tag==='pre'){e.textContent=text;return e}return richInto(e,text)}
// Recorte de CONTENIDO generado (espejo de clip_rich en explore_expr.py): igual que trim().slice(0,n) salvo que el corte caiga dentro de una fórmula
// abierta a <= 240 caracteres, con delimitador válido y señal matemática; entonces corta antes de ella. Nunca devuelve vacío si el texto no lo era.
// No usar con texto del aprendiz, claves, huellas ni JSON de memoria.
function richClip(value,n){let text=String(value??'').trim();if(text.length<=n)return text;let head=text.slice(0,n);if(head.indexOf('$')<0)return head;let openAt=-1,openDelim='',i=0;while(i<head.length){let c=head[i];if(c==='\\'){i+=2;continue}if(c==='$'){let d=head.slice(i,i+2)==='$$'?'$$':'$';if(openAt<0){openAt=i;openDelim=d}else if(d===openDelim)openAt=-1;i+=d.length;continue}i++}
 if(openAt<0||n-openAt>RICH_NEAR)return head;let tail=head.slice(openAt+openDelim.length);if(openDelim==='$'&&(!tail||/^\s/.test(tail)))return head;if(!richSignal(tail))return head;let cut=head.slice(0,openAt).replace(/\s+$/,'');return cut||head}
// ---- Evaluador seguro de expresiones (sin eval/Function/globales). Debe coincidir con explore_expr.py ----
const EXPLORE_FUNCS=new Map([['sqrt',[1,1,Math.sqrt]],['exp',[1,1,Math.exp]],['ln',[1,1,Math.log]],['log10',[1,1,Math.log10]],['sin',[1,1,Math.sin]],['cos',[1,1,Math.cos]],['tan',[1,1,Math.tan]],['abs',[1,1,Math.abs]],['min',[2,4,Math.min]],['max',[2,4,Math.max]]]);
const EXPLORE_RESERVED=new Set([...EXPLORE_FUNCS.keys(),'constructor','prototype','proto','tostring','valueof','hasownproperty','window','document','globalthis','self','this','eval','function','process','require','import','return','new','class','var','let','const']);
const EXPLORE_NAME=/^[A-Za-z][A-Za-z0-9_]{0,15}$/,EXPLORE_MAX_LEN=200,EXPLORE_MAX_NODES=120,EXPLORE_MAX_DEPTH=24,EXPLORE_MAX_VARS=4,EXPLORE_GRID=5,EXPLORE_STORED_MAX=4000,EXPLORE_SAMPLES=61,EXPLORE_JUMP=0.6,EXPLORE_TOL=1e-6;
const exploreSize=b=>{try{return new TextEncoder().encode(JSON.stringify(b)).length}catch{return Infinity}};
function exploreTokens(text){if(typeof text!=='string'||!text.trim()||text.length>EXPLORE_MAX_LEN)throw new RangeError('expr');let out=[],i=0,num=/^(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/,id=/^[A-Za-z][A-Za-z0-9_]*/;
 while(i<text.length){let c=text[i];if(c===' '||c==='\t'){i++;continue}let rest=text.slice(i),m=num.exec(rest);if(m){out.push(['num',Number(m[0])]);i+=m[0].length;continue}m=id.exec(rest);if(m){out.push(['id',m[0]]);i+=m[0].length;continue}if('+-*/^(),'.includes(c)){out.push([c,c]);i++;continue}throw new RangeError('expr')}return out}
function exploreParse(text,names){let declared=new Set(names||[]),tokens=exploreTokens(text),pos=0,nodes=0,used=new Set();const fail=()=>{throw new RangeError('expr')},peek=()=>pos<tokens.length?tokens[pos][0]:null,take=kind=>{if(pos>=tokens.length||(kind!==undefined&&tokens[pos][0]!==kind))fail();return tokens[pos++]},bump=()=>{if(++nodes>EXPLORE_MAX_NODES)fail()};
 function expr(d){if(d>EXPLORE_MAX_DEPTH)fail();let n=term(d);while(peek()==='+'||peek()==='-'){let op=take()[0];bump();n={t:'bin',op,a:n,b:term(d)}}return n}
 function term(d){let n=unary(d);while(peek()==='*'||peek()==='/'){let op=take()[0];bump();n={t:'bin',op,a:n,b:unary(d)}}return n}
 function unary(d){if(d>EXPLORE_MAX_DEPTH)fail();if(peek()==='-'||peek()==='+'){let op=take()[0];bump();let inner=unary(d+1);return op==='-'?{t:'neg',a:inner}:inner}return power(d)}
 function power(d){let b=atom(d);if(peek()==='^'){take();bump();return {t:'bin',op:'^',a:b,b:unary(d+1)}}return b}
 function atom(d){bump();let k=peek();if(k==='num')return {t:'num',v:take()[1]};if(k==='id'){let name=take()[1];if(peek()==='('){if(!EXPLORE_FUNCS.has(name))fail();take();let args=[expr(d+1)];while(peek()===','){take();args.push(expr(d+1))}take(')');let spec=EXPLORE_FUNCS.get(name);if(args.length<spec[0]||args.length>spec[1])fail();return {t:'call',f:name,args}}if(!declared.has(name))fail();used.add(name);return {t:'var',n:name}}if(k==='('){take();let inner=expr(d+1);take(')');return inner}fail()}
 let tree=expr(0);if(pos!==tokens.length)fail();return {tree,used}}
// env: Map nombre -> número. Devuelve un número (posiblemente no finito).
function exploreEval(t,env){switch(t.t){case 'num':return t.v;case 'var':return Number(env.get(t.n));case 'neg':return -exploreEval(t.a,env);case 'call':return EXPLORE_FUNCS.get(t.f)[2](...t.args.map(a=>exploreEval(a,env)));
 default:{let a=exploreEval(t.a,env),b=exploreEval(t.b,env);if(t.op==='+')return a+b;if(t.op==='-')return a-b;if(t.op==='*')return a*b;if(t.op==='/')return a/b;if(t.op==='^')return Math.pow(a,b);throw new RangeError('expr')}}}
const exploreText=(v,n)=>typeof v==='string'?richClip(v,n):'';
const exploreNum=v=>typeof v==='number'&&Number.isFinite(v);
function exploreCompile(block){let names=block.variables.map(v=>v.name);return exploreParse(block.expression,names).tree}
const exploreTrees=new WeakMap();
function exploreRun(block,env){try{let tree=exploreTrees.get(block);if(!tree){tree=exploreCompile(block);exploreTrees.set(block,tree)}let y=exploreEval(tree,env);return Number.isFinite(y)?y:NaN}catch{return NaN}}
// Contrato local del bloque (espejo de explore_expr.validate_explore). Devuelve una copia limpia o null; nunca lanza.
function exploreValidate(raw){try{if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;let title=exploreText(raw.title,80),promptBefore=exploreText(raw.prompt_before,300),takeaway=exploreText(raw.takeaway,300),expression=typeof raw.expression==='string'?raw.expression.trim():'';
 if(!title||!promptBefore||!takeaway||!expression||!raw.output||typeof raw.output!=='object')return null;let outLabel=exploreText(raw.output.label,60),outUnit=exploreText(raw.output.unit,16);if(!outLabel)return null;
 if(!Array.isArray(raw.variables)||raw.variables.length<1||raw.variables.length>EXPLORE_MAX_VARS)return null;let seen=new Set(),vars=[];
 for(let it of raw.variables){if(!it||typeof it!=='object'||typeof it.name!=='string'||!EXPLORE_NAME.test(it.name)||EXPLORE_RESERVED.has(it.name.toLowerCase())||seen.has(it.name))return null;seen.add(it.name);let label=exploreText(it.label,60),unit=exploreText(it.unit,16);if(!label)return null;
  if(!['min','max','step','value'].every(k=>exploreNum(it[k])))return null;let lo=it.min,hi=it.max,step=it.step,value=it.value;if(!(lo<value&&value<hi)||Math.max(Math.abs(lo),Math.abs(hi))>1e9||!(step>0&&step<=hi-lo)||(hi-lo)/step>1000)return null;let cells=(hi-lo)/step,off=(value-lo)/step;if(Math.abs(cells-Math.floor(cells+0.5))>EXPLORE_TOL||Math.abs(off-Math.floor(off+0.5))>EXPLORE_TOL)return null;vars.push({name:it.name,label,unit,min:lo,max:hi,step,value})}
 let parsed=exploreParse(expression,vars.map(v=>v.name));if(vars.some(v=>!parsed.used.has(v.name)))return null;let tree=parsed.tree,env0=new Map(vars.map(v=>[v.name,v.value]));if(!Number.isFinite(exploreEval(tree,env0)))return null;
 let grids=vars.map(v=>Array.from({length:EXPLORE_GRID},(_,k)=>v.min+(v.max-v.min)*k/(EXPLORE_GRID-1))),points=[new Map()];vars.forEach((v,i)=>{points=points.flatMap(p=>grids[i].map(x=>{let q=new Map(p);q.set(v.name,x);return q}))});
 let ys=points.map(p=>exploreEval(tree,p));if(ys.some(y=>!Number.isFinite(y)))return null;let spread=Math.max(...ys)-Math.min(...ys),scale=Math.max(1,...ys.map(Math.abs));if(spread<=1e-9*scale)return null;
 for(let v of vars){let ys2=Array.from({length:EXPLORE_SAMPLES},(_,k)=>{let q=new Map(env0);q.set(v.name,v.min+(v.max-v.min)*k/(EXPLORE_SAMPLES-1));return exploreEval(tree,q)});if(ys2.some(y=>!Number.isFinite(y)))return null;let sp=Math.max(...ys2)-Math.min(...ys2);if(sp<=1e-9*Math.max(1,...ys2.map(Math.abs)))return null;let jump=0;for(let k=0;k<ys2.length-1;k++)jump=Math.max(jump,Math.abs(ys2[k+1]-ys2[k]));if(jump>EXPLORE_JUMP*sp)return null}
 let clean={title,expression,variables:vars,output:{label:outLabel,unit:outUnit},prompt_before:promptBefore,takeaway};if(exploreSize(clean)>EXPLORE_STORED_MAX)return null;return clean}catch{return null}}
// Candidato a exploración: una fórmula con `=` entre `$…$`, o al menos dos magnitudes con unidad explícita. Un solo número suelto no basta.
const EXPLORE_UNITS='kg|mg|g|mm|cm|km|m|µm|s|ms|min|h|°C|°F|K|%|Ω|V|A|W|N|Pa|kPa|J|kJ|Hz|L|mL|bar|psi|rpm|mol|cal|kcal|m/s|km/h|mph|USD|EUR';
const exploreFailed=new Set(),exploreKey=(goal,n)=>goal.id+':'+n.id;
function exploreCandidate(l){if(!l||typeof l!=='object'||l.explore||l.explore_na===true)return false;let text=String(l.explanation||'')+' '+String(l.example||'');
 if((text.match(/\$[^$]*=[^$]*\$/g)||[]).length)return true;let units=text.match(new RegExp('(?:^|[^\\p{L}\\d])\\d+(?:[.,]\\d+)?\\s?(?:'+EXPLORE_UNITS+')(?![\\p{L}\\d])','gu'));return Boolean(units&&units.length>=2)}
const exploreUi=new Map();
function exploreState(goal,n,l){let key=goal.id+':'+n.id+':'+l.explore.explore_id,s=exploreUi.get(key);if(!s){s={stage:'predict',pred:null,values:new Map(l.explore.variables.map(v=>[v.name,v.value])),chartVar:l.explore.variables[0].name,checked:false};exploreUi.set(key,s)}return s}
function fmtNum(x){if(!Number.isFinite(x))return 'fuera de rango';let a=Math.abs(x);if(a!==0&&(a>=1e7||a<1e-3))return x.toExponential(3);return String(Number(x.toPrecision(5)))}
// Predicción local: solo si el segmento es monótono, no cambia de signo, la variable es positiva y la diferencia es clara. "Queda casi igual" = < 3 % del rango de la salida.
const EXPLORE_SAME=0.03;
function exploreRange(block){let pts=[new Map()];block.variables.forEach(v=>{let g=Array.from({length:EXPLORE_GRID},(_,k)=>v.min+(v.max-v.min)*k/(EXPLORE_GRID-1));pts=pts.flatMap(p=>g.map(x=>{let q=new Map(p);q.set(v.name,x);return q}))});let ys=pts.map(p=>exploreRun(block,p)).filter(Number.isFinite);return ys.length?Math.max(...ys)-Math.min(...ys):0}
function explorePrediction(block){let base=new Map(block.variables.map(v=>[v.name,v.value])),y0=exploreRun(block,base),range=exploreRange(block);if(!Number.isFinite(y0)||!(range>0))return null;let first=null;
 for(let v of block.variables){if(!(v.value>0))continue;let to=v.value*2<=v.max?v.value*2:v.value+(v.max-v.value)/2,seg=[];for(let k=0;k<=24;k++){let env=new Map(base);env.set(v.name,v.value+(to-v.value)*k/24);seg.push(exploreRun(block,env))}
  if(seg.some(y=>!Number.isFinite(y))||Math.min(...seg)<0&&Math.max(...seg)>0)continue;let eps=1e-9*range,up=false,down=false;for(let k=0;k<seg.length-1;k++){let d=seg[k+1]-seg[k];if(d>eps)up=true;if(d<-eps)down=true}if(up&&down)continue;
  let y1=seg[seg.length-1],dir=Math.abs(y1-y0)<EXPLORE_SAME*range?'igual':y1>y0?'sube':'baja',pick={v,to,y0,y1,dir};if(dir!=='igual')return pick;if(!first)first=pick}
 return first}
function exploreEvent(goal,n,l,type,extra={}){goal.events=Array.isArray(goal.events)?goal.events:[];let id=l.explore.explore_id;if(goal.events.some(e=>e&&e.type===type&&e.explore_id===id&&e.node_id===n.id))return false;goal.events.push({type,node_id:n.id,explore_id:id,at:now(),creates_evidence:false,policy_version:RICH_VERSION,...extra});save();return true}
function sv(name,attrs={},text){let e=document.createElementNS(SVG_NS,name);for(let [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e}
function exploreChart(block,st){if(typeof document.createElementNS!=='function')return null;let v=block.variables.find(x=>x.name===st.chartVar)||block.variables[0],W=320,H=190,R=12,T=12,Bm=40,N=60,pts=[];
 for(let k=0;k<=N;k++){let x=v.min+(v.max-v.min)*k/N,env=new Map(st.values);env.set(v.name,x);pts.push([x,exploreRun(block,env)])}
 let fin=pts.filter(p=>Number.isFinite(p[1]));if(!fin.length)return null;let ymin=Math.min(...fin.map(p=>p[1])),ymax=Math.max(...fin.map(p=>p[1]));if(ymin===ymax){ymin-=1;ymax+=1}
 let L=Math.min(120,Math.max(46,Math.ceil(Math.max(fmtNum(ymax).length,fmtNum(ymin).length)*6)+10));
 let sx=x=>L+(x-v.min)/(v.max-v.min)*(W-L-R),sy=y=>T+(1-(y-ymin)/(ymax-ymin))*(H-T-Bm),d='',pen=false;for(let [x,y] of pts){if(!Number.isFinite(y)){pen=false;continue}d+=(pen?'L':'M')+sx(x).toFixed(1)+' '+sy(y).toFixed(1)+' ';pen=true}
 let svg=sv('svg',{viewBox:`0 0 ${W} ${H}`,role:'img','aria-label':`Gráfica de ${block.output.label} frente a ${v.label}`,class:'explore-svg'});svg.append(sv('title',{},`${block.output.label} frente a ${v.label}`));
 svg.append(sv('path',{d:`M${L} ${T}V${H-Bm}H${W-R}`,class:'explore-axis'}),sv('path',{d:d.trim(),class:'explore-curve'}));
 let tick=(x,y,anchor,text)=>sv('text',{x,y,'text-anchor':anchor,class:'explore-tick'},text);svg.append(tick(L-4,T+8,'end',fmtNum(ymax)),tick(L-4,H-Bm,'end',fmtNum(ymin)),tick(L,H-Bm+14,'start',fmtNum(v.min)),tick(W-R,H-Bm+14,'end',fmtNum(v.max)),tick((L+W-R)/2,H-6,'middle',richClip(v.label+(v.unit?' ('+v.unit+')':''),34)));
 let cur=Number(st.values.get(v.name)),cy=exploreRun(block,st.values);if(Number.isFinite(cy))svg.append(sv('circle',{cx:sx(cur).toFixed(1),cy:sy(cy).toFixed(1),r:5,class:'explore-dot'}));return svg}
function exploreView(b,goal,n,l){let block=l.explore,st=exploreState(goal,n,l),box=E('section');box.className='explore';box.setAttribute?.('aria-label','Explora la relación');exploreEvent(goal,n,l,'EXPLORE_VIEWED');
 let outLine=E('p'),chartBox=E('div'),outText=()=>{let y=exploreRun(block,st.values);return Number.isFinite(y)?`${block.output.label}: ${fmtNum(y)}${block.output.unit?' '+block.output.unit:''}`:`${block.output.label}: fuera de rango`};
 outLine.className='explore-out';outLine.setAttribute?.('role','status');outLine.setAttribute?.('aria-live','polite');chartBox.className='explore-chart';
 let refresh=()=>{outLine.textContent=outText();let svg=exploreChart(block,st);if(svg)chartBox.replaceChildren(svg);else chartBox.replaceChildren(E('small','No se pudo dibujar la gráfica en este navegador.'))};
 let draw=()=>{box.replaceChildren(E('h3','Explora la relación'),X('p',block.title,'explore-title'));
  if(st.stage==='predict'){let pk=explorePrediction(block);box.append(E('small','Primero predice; luego compruebas. Es exposición: no cuenta como evidencia ni cambia tu progreso.'),X('p',block.prompt_before));
   if(pk){box.append(E('p',`Si cambias ${pk.v.label} de ${fmtNum(pk.v.value)} a ${fmtNum(pk.to)}${pk.v.unit?' '+pk.v.unit:''} y dejas todo lo demás igual, ¿qué pasa con ${block.output.label}?`));let row=E('div');row.className='action-row';
    for(let [id,label] of [['sube','Sube'],['baja','Baja'],['igual','Queda casi igual']])row.append(B(label,()=>{st.pred={chosen:id,actual:pk.dir,matched:id===pk.dir,variable:pk.v.name,from:pk.v.value,to:pk.to,y0:pk.y0,y1:pk.y1};exploreEvent(goal,n,l,'EXPLORE_PREDICTION',{predicted:id,actual:pk.dir,matched:id===pk.dir,variable:pk.v.name});st.stage='explore';draw()},true));box.append(row)}
   else box.append(E('small','Aquí no hay un cambio simple que predecir con claridad; pasa directo a explorar.'));box.append(B(pk?'Explorar sin predecir':'Explorar',()=>{st.stage='explore';draw()},true));return}
  if(st.pred){let p=st.pred,dirText={sube:'sube',baja:'baja',igual:'casi no cambia'};let fb=X('p',`Tu predicción: ${dirText[p.chosen]}. Al calcular, ${block.output.label} pasó de ${fmtNum(p.y0)} a ${fmtNum(p.y1)} (${dirText[p.actual]}) cuando ${p.variable} fue de ${fmtNum(p.from)} a ${fmtNum(p.to)}. ${p.matched?'Coincide.':'No coincide: mira por qué moviendo los valores.'}`);fb.className='explore-pred';box.append(fb)}
  box.append(X('small','Relación: '+block.output.label+' = '+block.expression));
  for(let v of block.variables){let row=E('div'),id='explore-'+goal.id+'-'+v.name,label=E('label'),val=E('span'),input=E('input');row.className='explore-slider';label.setAttribute?.('for',id);label.textContent=v.label;input.id=id;input.type='range';input.min=String(v.min);input.max=String(v.max);input.step=String(v.step);input.value=String(st.values.get(v.name));input.setAttribute?.('aria-label',v.label);
   let show=()=>{val.textContent=`${fmtNum(Number(st.values.get(v.name)))}${v.unit?' '+v.unit:''}`;input.setAttribute?.('aria-valuetext',val.textContent)};show();
   input.oninput=input.onchange=()=>{let x=Number(input.value);if(!Number.isFinite(x))return;st.values.set(v.name,Math.min(v.max,Math.max(v.min,x)));show();refresh()};row.append(label,val,input);box.append(row)}
  box.append(outLine);if(block.variables.length>1){let sel=E('select'),lab=E('label');lab.textContent='Variable en el eje horizontal';for(let v of block.variables){let o=E('option',v.label);o.value=v.name;sel.append(o)}sel.value=st.chartVar;sel.setAttribute?.('aria-label','Variable en el eje horizontal');sel.onchange=()=>{if(block.variables.some(v=>v.name===sel.value)){st.chartVar=sel.value;refresh()}};box.append(lab,sel)}
  box.append(chartBox);refresh();
  if(st.checked)box.append(X('p',block.takeaway,'explore-takeaway'));else box.append(B('Comprobar',()=>{st.checked=true;draw()},true))};
 draw();b.append(box)}
function requestExplore(goal,n,l){return task('Preparando la exploración…',async()=>{const at=viewKey();let key=exploreKey(goal,n);try{let res=await api('/api/explore',{goal:goal.goal,node:{id:n.id,name:n.name,outcome:n.outcome||''},lesson:{explanation:String(l.explanation||''),example:String(l.example||'')}});if(goal!==g()||goal.session?.node!==n.id||!goal.lessons||goal.lessons[n.id]!==l)return;
 if(res&&res.applicable===false){l.explore_na=true;save();note(res.message||'Este tema no tiene una relación numérica que explorar.');renderAt(at);return}
 let block=res&&res.applicable===true?exploreValidate(res.explore):null;if(!block)throw Error('La exploración recibida no es válida; no se guardó nada.');block.explore_id=newId('explore');l.explore=block;save();renderAt(at)}catch(err){exploreFailed.add(key);throw err}})}
const HUMAN_LABELS={MASTERED:'evidencia inicial suficiente',UNKNOWN:'sin datos',PARTIALLY_UNDERSTOOD:'comprensión parcial',MISCONCEPTION:'idea errónea',PARTIAL:'parcial',CORRECT:'correcto',
 EXPLAIN:'Explicación',CHECK:'Comprobación',GUIDED_PRACTICE:'Práctica guiada',INDEPENDENT_PRACTICE:'Práctica independiente',REVIEW:'Repaso',CONFIRMATION:'Confirmación',DIAGNOSTIC:'Diagnóstico',
 TEACH:'Aprender',COMPREHENSION:'Comprobar que entendiste',GUIDED:'Práctica guiada',INDEPENDENT:'Práctica independiente',CHALLENGE:'Reto',INTEGRATION:'Integrar con la meta',CONTEXT:'Reparación',INTEGRATE_WITH_GOAL:'Integrar con la meta',INDEPENDENT_EVIDENCE:'Evidencia independiente',SPACED_REVIEW:'Repaso espaciado',PROBE_PREREQUISITE:'Explorar un prerrequisito',NOT_EVALUATED:'Sin evaluar',MICRO_TUTOR:'Microlección',SATISFIED:'cumplido',NOT_SATISFIED:'no cumplido',option_choice:'Elección de opción',explanation:'Explicación',deterministic_option_key:'clave local de la opción',provider_semantic:'valoración del modelo',recognition:'reconocimiento',variables:'variables',units:'unidades',equation_manipulation:'manejo de ecuaciones',method_selection:'elección del método',contextual_application:'aplicación en contexto',interpretation:'interpretación',memory:'memoria',self_explanation:'autoexplicación',INTEGRATE:'Integrar con la meta',OPEN:'abierta',DIAGNOSING:'buscando la causa',REPAIRING:'reparando',PARENT_RETEST:'volviendo al problema original',TRANSFER_CHECK:'comprobando que se transfiere',COMPLETED:'completada',conceptual:'comprensión',direct_application:'aplicación directa',procedure:'procedimiento',procedural:'procedimiento',transfer:'transferencia',retention:'retención',discrimination:'discriminación',composition:'composición',independence:'independencia',calibration:'calibración',lack_of_exposure:'falta de exposición al tema',careless:'descuido',prerequisite:'prerrequisito',formula_selection:'elección de la fórmula',variable_identification:'identificación de variables',algebra:'álgebra',arithmetic:'aritmética',application:'aplicación',attention:'atención',none:'ninguna',EVALUATED:'Evaluado',MET:'Cumplido',NOT_MET:'No cumplido'};
const humanLabel=v=>HUMAN_LABELS[v]||String(v??'');const humanReason=text=>String(text||'').replace(/El intento mostró ([a-z_]+)\./g,(m,c)=>'El intento mostró una dificultad de '+humanLabel(c)+'.');
const coverageLabel=status=>humanLabel(status);
const g=()=>store.goals.find(x=>x.id===store.active);
function refreshPersistenceIndicator(){syncUnloadGuard();refreshPersistenceControl();let state=document.getElementById?.('ruta-persistence-state');if(!state||state.id!=='ruta-persistence-state')return;state.textContent=persistenceDirty?'Cambios sin confirmar':pendingWrites?'Guardando…':'Sincronizado';state.className='status-pill '+(persistenceDirty?'bad':pendingWrites?'warn':'good')}
let pendingSave=null;
const STORE_CONFLICT_CODE='STORE_CONFLICT';
let storeConflict=null,confirmedAttemptIds=new Set(),draftsAwaitingSave=new Map(),unloadGuardOn=false;
function attemptIdsIn(value){let ids=new Set();for(let goalItem of Array.isArray(value?.goals)?value.goals:[])for(let ev of Array.isArray(goalItem?.events)?goalItem.events:[])if(ev?.type==='EVIDENCE'&&ev.attempt_id)ids.add(String(ev.attempt_id));return ids}
function unsavedAttemptCount(){let n=0;for(let id of attemptIdsIn(store))if(!confirmedAttemptIds.has(id))n++;return n}
function attemptsSentence(n){return n===1?'Tienes 1 intento sin guardar.':'Tienes '+n+' intentos sin guardar.'}
function conflictMessage(){return 'Otra pestaña guardó cambios de este perfil. '+attemptsSentence(unsavedAttemptCount())}
function markDraftForAttempt(attemptId,profileId,activityId){if(attemptId&&draftKey(profileId,activityId))draftsAwaitingSave.set(String(attemptId),{profileId,activityId})}
function releaseDrafts(ids){for(let id of ids){let d=draftsAwaitingSave.get(id);if(d){draftClear(d.profileId,d.activityId);draftsAwaitingSave.delete(id)}}}
function unloadGuard(event){if(!(persistenceDirty||pendingWrites>0))return undefined;let message='Tienes cambios sin guardar.';event?.preventDefault?.();if(event)event.returnValue=message;return message}
function syncUnloadGuard(){let want=persistenceDirty||pendingWrites>0;if(want===unloadGuardOn)return;if(want)globalThis.addEventListener?.('beforeunload',unloadGuard);else globalThis.removeEventListener?.('beforeunload',unloadGuard);unloadGuardOn=want}
function storeConflictBar(){let bar=E('div');bar.className='store-conflict';bar.setAttribute?.('role','alert');bar.append(E('span',conflictMessage()),B('Descargar cambios no guardados',downloadUnsavedSnapshot,true),B('Recargar desde el disco',()=>task('Recargando el perfil…',reloadFromDisk)));return bar}
function persistenceControl(){if(!persistenceDirty)return null;let control=storeConflict?storeConflictBar():retryControl();control.id='ruta-persistence-control';return control}
function retryControl(){let retry=B('Reintentar guardado',()=>task('Guardando…',save),true);retry.className='quiet nav-button nav-retry';return retry}
function refreshPersistenceControl(){let bar=document.getElementById?.('ruta-nav-bar');if(!bar||bar.id!=='ruta-nav-bar')return;let current=document.getElementById?.('ruta-persistence-control'),next=persistenceControl();if(current&&current.id==='ruta-persistence-control'){if(next)current.replaceWith?.(next);else current.remove?.();return}if(next)bar.append(next)}
function downloadUnsavedSnapshot(){let p=activeProfile||{};downloadJson({kind:'ruta_unsaved_local_snapshot_v1',note:'Cambios de esta pestaña que no llegaron al disco. No es un respaldo y no se importa solo.',profile_id:p.profile_id||null,profile_name:p.name||'',base_revision:revision,exported_at:new Date().toISOString(),store:JSON.parse(JSON.stringify(store))},'ruta-cambios-no-guardados-'+(p.profile_id||'perfil')+'.json');note('Cambios no guardados descargados. La memoria del disco no cambió.')}
async function reloadFromDisk(){if(!activeProfile?.profile_id)return false;let profileId=activeProfile.profile_id,n=unsavedAttemptCount(),question=n===0?'Se descartarán los cambios sin guardar en esta pestaña. ¿Continuar?':n===1?'Se descartará el intento sin guardar en esta pestaña. ¿Continuar?':'Se descartarán los '+n+' intentos sin guardar en esta pestaña. ¿Continuar?';if(!confirm(question))return false;let loaded=await api('/api/profile/load',{profile_id:profileId});activeProfile={profile_id:loaded.profile_id,name:loaded.name,preferences:loaded.preferences};revision=loaded.revision;store=normalizeImportedStore(loaded.store);confirmedAttemptIds=attemptIdsIn(store);draftsAwaitingSave.clear();storeConflict=null;persistenceDirty=false;refreshPersistenceIndicator();render();note('Perfil recargado desde el disco. Los cambios no guardados de esta pestaña se descartaron.');return true}
function save(){if(!activeProfile?.profile_id)return Promise.resolve(false);if(storeConflict&&storeConflict.profileId===activeProfile.profile_id)return Promise.resolve(false);let snapshot=JSON.parse(JSON.stringify(store)),profileId=activeProfile.profile_id;if(pendingSave&&pendingSave.profileId===profileId){pendingSave.snapshot=snapshot;return pendingSave.job}let entry={profileId,snapshot,job:null};pendingWrites+=1;refreshPersistenceIndicator();entry.job=persistQueue.catch(()=>false).then(async()=>{if(pendingSave===entry)pendingSave=null;try{let result=await api('/api/profile/save',{profile_id:profileId,store:entry.snapshot,expected_revision:revision});revision=result.revision;confirmedAttemptIds=attemptIdsIn(entry.snapshot);releaseDrafts(confirmedAttemptIds);pendingWrites-=1;persistenceDirty=false;refreshPersistenceIndicator();if(pendingWrites===0&&statusEl.textContent==='Guardando en segundo plano…')note('');return true}catch(error){pendingWrites-=1;persistenceDirty=true;if(error?.code===STORE_CONFLICT_CODE){storeConflict={profileId};refreshPersistenceIndicator();note(conflictMessage(),true);return false}refreshPersistenceIndicator();note('No se guardó tu progreso: '+(error?.message||String(error))+'. El progreso visible puede diferir del disco.',true);return false}});pendingSave=entry;persistQueue=entry.job;return entry.job}
const flushSave=()=>persistQueue;
function note(s,bad=false){statusEl.textContent=s;statusEl.className=bad?'err':'ok';statusEl.setAttribute?.('aria-live',bad?'assertive':'polite');if(bad)enfocarCampoVacio(s)}
async function api(route,payload={}){let c=new AbortController(),timer=setTimeout(()=>c.abort(),100000),body=withDomainProfile(route,withStartLevel(route,{...payload},store.goals),store.goals);if(activeProfile?.profile_id&&!body.profile_id)body.profile_id=activeProfile.profile_id;try{let r=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:c.signal});let d;try{d=await r.json()}catch{throw Error('El servidor respondió con algo que no es JSON; vuelve a intentarlo.')}if(r.status===401&&d&&d.login_required){setTimeout(()=>globalThis.location?.reload?.(),700);throw Error('Tu sesión terminó; vuelve a iniciar sesión.')}if(!r.ok){let err=Error(d.error||'Error del servidor');if(d.code)err.code=d.code;throw err}return d}catch(e){if(e.name==='AbortError')throw Error('La solicitud tardó demasiado; revisa el servidor antes de repetir.');if(e instanceof TypeError)throw Error('No se pudo contactar al servidor local.');throw e}finally{clearTimeout(timer)}}
// Una acción no se ejecuta si otra está en curso: task() devuelve false y el llamador decide (nunca cuenta como fallo del contenido).
// Un render() pedido mientras la acción corre se aplaza hasta que termina; así una vista que inicia otra petición (p. ej. la lección por pasos) no la pierde.
// Una vista que recibe false de task() (otra acción en curso) llama a markViewPending. Al terminar la acción en curso
// se repinta solo si seguimos en el mismo perfil, página, meta y tema, y no hay un aviso de error que tapar.
let viewPending=null;
function markViewPending(goal,nodeId=null){viewPending={profile:activeProfile?.profile_id||null,page,goal:goal?.id||null,node:nodeId}}
// Lo que tarda puede terminar cuando ya estás en otra pantalla: redibujarla borraría lo que escribes ahí.
// screenKey() identifica la pantalla y viewKey() además la actividad; renderAt() redibuja solo si sigues en la misma.
function screenKey(){return [activeProfile?.profile_id||'',page,g()?.id||''].join('|')}
function viewKey(){const x=g(),s=x?.session;return [screenKey(),s?.mode||'',s?.node||'',...['production','challenge','beto','mixed'].map(k=>x?.[k]?1:0)].join('|')}
function renderAt(at){if(at===screenKey()||at===viewKey())render()}
function repaintDiscarded(){let v=viewPending;viewPending=null;if(!v||statusEl.className==='err')return;let goal=g();if(v.profile!==(activeProfile?.profile_id||null)||v.page!==page||v.goal!==(goal?.id||null)||(v.node!==null&&v.node!==goal?.session?.node))return;render()}
// Lote 2b6 (2b5 5): task() descarta la llamada si otra acción sigue en curso; taskWhenFree() espera a esa acción
// (promesa de fin, sin temporizador) y después la ejecuta, para que un toque no se pierda en silencio.
let taskEnd=null;
async function task(label,fn){if(busy)return false;busy=true;let end;taskEnd=new Promise(r=>end=r);note(label);try{await fn();if(statusEl.textContent===label&&!persistenceDirty)note(pendingWrites===0?'':'Guardando en segundo plano…')}catch(e){note(e?.message||String(e),true);console.error(e)}finally{busy=false;end();repaintDiscarded();scheduleWayOut()}return true}
// Un aviso de validación («Escribe…», «Indica…», «Elige…») dice qué falta: el foco va al campo que falta. Así, tocar otra vez
// el mismo botón no repite el mismo aviso sin efecto. Un selector vacío cuenta como campo que falta.
function enfocarCampoVacio(msg){let m=String(msg?.message??msg??'');let campos=/^Elige\b/.test(m)?[...document.querySelectorAll('select')]:/^(Escribe|Indica)\b/.test(m)?[...document.querySelectorAll('textarea,input')]:[];let campo=campos.find(x=>x.offsetParent!==null&&!x.disabled&&(x.tagName==='SELECT'?!x.value:!String(x.value||'').trim()));campo?.focus?.()}
async function taskWhenFree(label,fn){while(busy&&taskEnd)await taskEnd;return task(label,fn)}
// Lote 2b7 3: un toque de respuesta (Responder, No sé, Seguir otros 5 minutos…) no se pierde mientras otra acción sigue en curso
// y no se envía dos veces: los botones se desactivan al tocar, la llamada espera a la acción en curso y, si falla, vuelven a activarse.
function answerGate(buttons,label,fn){let sending=false;return arg=>{if(sending)return false;sending=true;const list=buttons().filter(Boolean);list.forEach(b=>{b.disabled=true});return taskWhenFree(label,async()=>{try{await fn(arg)}catch(e){list.forEach(b=>{b.disabled=false});throw e}finally{sending=false}})}}
// Lote 2b7 3: botón de respuesta sin función de lista: se usa como onclick (this = el botón). Mismas reglas que answerGate.
function answerTap(label,fn){let sending=false;return function(){if(sending)return false;sending=true;const b=this&&typeof this==='object'&&'disabled' in this?this:null;if(b)b.disabled=true;return taskWhenFree(label,async()=>{try{await fn()}catch(e){if(b)b.disabled=false;throw e}finally{sending=false}})}}
// Ninguna pantalla de estudio puede quedar sin nada que tocar: si pasa un momento, no hay trabajo en curso y fuera de «⋯» no queda
// ningún control útil, se ofrece terminar la sesión. No registra evidencia ni cambia el tema.
const WAY_OUT_MS=1500;let wayOutTimer=null;
function studyHasControls(box){return [...box.querySelectorAll('button,textarea,input,select')].some(x=>!x.disabled&&x.offsetParent!==null&&!x.closest('.study-menu'))}
function ensureWayOut(){
 if(page!=='session'||busy||typeof document.querySelector!=='function')return false;
 const box=document.querySelector('.study-panel');if(!box||studyHasControls(box))return false;
 box.append(E('p','Por ahora no hay nada más que hacer en esta pantalla. Tu avance está guardado.'),B('Seguir con la sesión',()=>{page='session_close';save();render()}));return true}
function scheduleWayOut(){if(page!=='session'||typeof document.querySelector!=='function')return;clearTimeout(wayOutTimer);wayOutTimer=setTimeout(ensureWayOut,WAY_OUT_MS);wayOutTimer?.unref?.()}
let navOpen=false,navPage=null;
// Menú de tres entradas (lote 1b): Hoy · Mi camino · Más. Las páginas antiguas siguen alcanzables desde Mi camino o Más.
const NAV_TAB_OF_PAGE={dashboard:'hoy',camino:'camino',plan:'camino',expert:'camino',report:'camino',home:'metas'};
function nav(){if(navPage!==page){navOpen=false;navPage=page}let bar=E('nav'),brand=E('div','Ruta'),links=E('div'),tabs=E('nav'),tab=NAV_TAB_OF_PAGE[page]||'mas';bar.className='app-nav';brand.className='nav-brand';bar.ariaLabel='Navegación principal';links.id='ruta-nav-links';links.className='nav-links';tabs.className='app-tabs';tabs.ariaLabel='Secciones';bar.append(brand);if(activeProfile){motivationTick();streakNav(bar)}let add=(label,target,action,into)=>{let button=B(label,()=>{action()},true);button.className='quiet nav-button';if(tab===target)button.setAttribute?.('aria-current','page');into.append(button)};if(!activeProfile)add('Perfiles','profiles',()=>{page='profiles';render()},tabs);else if(g()){add('Hoy','hoy',()=>{page='dashboard';render()},tabs);add('Mi camino','camino',()=>{page='camino';render()},tabs);add('Más','mas',()=>{page='mas';render()},tabs)}else{add('Metas','metas',()=>{page='home';render()},tabs);add('Más','mas',()=>{page='mas';render()},tabs)}{let dark=(document?.documentElement?.dataset?.theme||preferredTheme())==='dark',themeButton=B(dark?'Tema: oscuro':'Tema: claro',()=>{toggleTheme();render()},true);themeButton.className='quiet nav-button';themeButton.setAttribute?.('aria-label','Cambiar tema; ahora: '+(dark?'oscuro':'claro'));links.append(themeButton)}if(authActive()){let out=B('Cerrar sesión',()=>task('Cerrando sesión…',logout),true);out.className='quiet nav-button';let all=B('Cerrar todas las sesiones',()=>task('Cerrando sesiones…',logoutAll),true);all.className='quiet nav-button';links.append(out,all)}bar.id='ruta-nav-bar';let control=persistenceControl();if(control)bar.append(control);bar.append(links);app.append(bar);app.append(tabs);if(activeProfile&&(page==='dashboard'||page==='session'))dailyMilestoneView();if(activeProfile&&page==='mas'){let strip=E('div'),goal=g(),state=E('span',persistenceDirty?'Cambios sin confirmar':pendingWrites?'Guardando…':'Sincronizado');strip.className='context-strip';state.id='ruta-persistence-state';state.className='status-pill '+(persistenceDirty?'bad':pendingWrites?'warn':'good');strip.append(E('strong',goal?.goal||'Sin meta activa'),E('span','Perfil: '+activeProfile.name),state);app.append(strip);}if(activeProfile&&page!=='dashboard')reminderNotice()}
function downloadJson(value,name){let url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'})),a=E('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function backup(){if(!activeProfile)throw Error('Selecciona un perfil.');await flushSave();if(persistenceDirty)throw Error('No se puede exportar hasta que la memoria pendiente se guarde.');downloadJson(await api('/api/profile/export',{}),'ruta-respaldo-durable.json')}
function normalizeImportedStore(raw){
 if(!raw||typeof raw!=='object'||!Array.isArray(raw.goals))throw policyError('INVALID_BACKUP','Este archivo no es un respaldo de Ruta v4.');
 let normalized={...raw,goals:raw.goals.map(normalizeGoal)};
 normalized.goal_relations=normalizeGoalRelations(raw.goal_relations,normalized.goals,raw.profile_id||activeProfile?.profile_id||null);
 if(!normalized.goals.some(x=>x.id===normalized.active))normalized.active=normalized.goals[0]?.id||null;
 return normalized
}
function relationEndpointAvailable(endpoint,goals=store.goals){let goal=(goals||[]).find(x=>x?.id===endpoint?.goal_id);return Boolean(goal&&(goal.nodes||[]).some(node=>node?.id===endpoint?.node_id))}
function normalizeGoalRelation(raw,goals,profileId){
 if(!raw||raw.schema_version!==GOAL_RELATION_VERSION)throw policyError('INVALID_GOAL_RELATION','La relación no tiene una versión compatible.');
 let relationId=String(raw.relation_id||'').trim(),relationProfile=String(raw.profile_id||profileId||'').trim(),source={goal_id:String(raw.source?.goal_id||'').trim(),node_id:String(raw.source?.node_id||'').trim()},target={goal_id:String(raw.target?.goal_id||'').trim(),node_id:String(raw.target?.node_id||'').trim()},type=String(raw.type||'').trim(),status=String(raw.status||'').trim(),explanation=String(raw.explanation||'').trim(),provenance=raw.provenance&&typeof raw.provenance==='object'?{...raw.provenance}:null,createdAt=Number(raw.created_at);
 if(!relationId||!relationProfile||relationProfile!==profileId||!source.goal_id||!source.node_id||!target.goal_id||!target.node_id||source.goal_id===target.goal_id)throw policyError('INVALID_GOAL_RELATION','La relación no conserva identidad y extremos inequívocos.');
 if(!GOAL_RELATION_TYPES.includes(type)||!GOAL_RELATION_STATES.includes(status)||!explanation||explanation.length>800||!provenance||!String(provenance.source||'').trim()||!Number.isFinite(createdAt)||createdAt<0)throw policyError('INVALID_GOAL_RELATION','La relación no conserva tipo, estado, procedencia y fecha válidos.');
 let available=relationEndpointAvailable(source,goals)&&relationEndpointAvailable(target,goals);return {...raw,schema_version:GOAL_RELATION_VERSION,relation_id:relationId,profile_id:relationProfile,source,target,type,explanation,provenance,created_at:createdAt,status,endpoint_status:available?'available':'missing'}
}
function normalizeGoalRelations(raw,goals,profileId){let values=Array.isArray(raw)?raw:[],ids=new Set(),result=[];for(let item of values){let relation=normalizeGoalRelation(item,goals,profileId);if(ids.has(relation.relation_id))throw policyError('DUPLICATE_GOAL_RELATION','El respaldo repite un ID de relación.');ids.add(relation.relation_id);result.push(relation)}return result}
function goalRelationCreatesCycle(relations,candidate){if(candidate.type!=='prerequisite')return false;let graph=new Map();for(let relation of [...relations,candidate]){if(relation.type!=='prerequisite'||relation.status==='rejected'||relation.endpoint_status==='missing')continue;if(!graph.has(relation.source.goal_id))graph.set(relation.source.goal_id,new Set());graph.get(relation.source.goal_id).add(relation.target.goal_id)}let start=candidate.target.goal_id,target=candidate.source.goal_id,seen=new Set(),stack=[start];while(stack.length){let current=stack.pop();if(current===target)return true;if(seen.has(current))continue;seen.add(current);for(let next of graph.get(current)||[])stack.push(next)}return false}
function createGoalRelation(input,profileId=activeProfile?.profile_id,goals=store.goals,relations=store.goal_relations||[]){let candidate=normalizeGoalRelation({schema_version:GOAL_RELATION_VERSION,relation_id:String(input?.relation_id||newId('relation')),profile_id:profileId,source:input?.source,target:input?.target,type:input?.type,explanation:input?.explanation,provenance:input?.provenance||{source:'manual'},created_at:input?.created_at??now(),status:input?.status||'proposed'},goals,profileId);if(candidate.endpoint_status!=='available')throw policyError('MISSING_GOAL_RELATION_ENDPOINT','No se puede crear una relación con un extremo inexistente.');let duplicate=relations.some(x=>x.profile_id===candidate.profile_id&&x.type===candidate.type&&x.source.goal_id===candidate.source.goal_id&&x.source.node_id===candidate.source.node_id&&x.target.goal_id===candidate.target.goal_id&&x.target.node_id===candidate.target.node_id&&x.status!=='rejected');if(duplicate)throw policyError('DUPLICATE_GOAL_RELATION','Ya existe una relación activa entre esas habilidades.');if(goalRelationCreatesCycle(relations,candidate))throw policyError('GOAL_RELATION_CYCLE','La relación de prerrequisito crearía un ciclo entre metas.');relations.push(candidate);return candidate}
function setGoalRelationStatus(relationId,status,relations=store.goal_relations||[]){if(!GOAL_RELATION_STATES.includes(status))throw policyError('INVALID_GOAL_RELATION_STATUS','El estado de relación no es válido.');let relation=relations.find(x=>x.relation_id===relationId);if(!relation)throw policyError('MISSING_GOAL_RELATION','La relación ya no existe.');relation.status=status;relation.reviewed_at=now();return relation}
function removeGoalRelationsForGoal(goalId,relations=store.goal_relations||[]){return relations.filter(relation=>relation.source?.goal_id!==goalId&&relation.target?.goal_id!==goalId)}
function goalRelationsForNode(goalId,nodeId,relations=store.goal_relations||[]){return relations.filter(relation=>(relation.source?.goal_id===goalId&&relation.source?.node_id===nodeId)||(relation.target?.goal_id===goalId&&relation.target?.node_id===nodeId))}
function sanitizeDeferrals(v){return Array.isArray(v)?v.filter(d=>d&&typeof d==='object'&&['from_due','to_due','days','at'].every(k=>typeof d[k]==='number'&&Number.isFinite(d[k]))).slice(0,10).map(d=>({...d,reason:typeof d.reason==='string'?d.reason.slice(0,200):''})):[]}
function sanitizeScheduleNote(v){if(!v||typeof v!=='object'||Array.isArray(v))return null;let n={...v};n.reason=typeof n.reason==='string'?n.reason.slice(0,200):'';if(n.due!==undefined&&!(typeof n.due==='number'&&Number.isFinite(n.due)))delete n.due;return n}
function normalizeGoal(raw){
 if(!raw||typeof raw!=='object'||!raw.id)throw policyError('INVALID_GOAL','El respaldo contiene una meta inválida.');
 let nodes=(Array.isArray(raw.nodes)?raw.nodes:[]).filter(x=>x&&x.id).map(n=>({...n,prerequisites:Array.isArray(n.prerequisites)?[...n.prerequisites]:[],probe:n.probe&&typeof n.probe==='object'?{...n.probe}:null}));
 let coverage=(Array.isArray(raw.coverage)?raw.coverage:[]).filter(x=>x&&x.id).map(c=>({...c,prerequisites:Array.isArray(c.prerequisites)?[...c.prerequisites]:[],contexts:Array.isArray(c.contexts)?[...c.contexts]:[],updates:Array.isArray(c.updates)?[...c.updates]:[],dimensions:(Array.isArray(c.dimensions)?c.dimensions:[]).filter(d=>d&&d.id).map(d=>({...d,evidence:Array.isArray(d.evidence)?d.evidence.map(e=>({...e})):[]}))}));
 let learner={};for(let [id,value] of Object.entries(raw.learner&&typeof raw.learner==='object'?raw.learner:{})){let x=value&&typeof value==='object'?value:{};learner[id]={...x,level:Number.isFinite(x.level)?x.level:0,confidence:typeof x.confidence==='string'?x.confidence:'unverified',evidence:Array.isArray(x.evidence)?x.evidence.map(e=>({...e})):[],errors:Array.isArray(x.errors)?x.errors.map(e=>({...e})):[],last:x.last||null}}
 let reviews=(Array.isArray(raw.reviews)?raw.reviews:[]).filter(x=>x&&x.id).map(r=>{let invalidTemporal=['origin_at','last_exposure_at','scheduled_at','presented_at','answered_at'].some(key=>r[key]!==undefined&&r[key]!==null&&!finitePastTimestamp(r[key]));return {...r,step:Number.isFinite(r.step)?r.step:0,history:Array.isArray(r.history)?r.history.map(h=>({...h})):[],question:r.question&&typeof r.question==='object'?{...r.question}:null,target_dimension:Object.prototype.hasOwnProperty.call(REVIEW_ACTIVITY_KINDS,r.target_dimension)?r.target_dimension:null,origin_attempt_id:typeof r.origin_attempt_id==='string'&&r.origin_attempt_id?r.origin_attempt_id:null,origin_at:finitePastTimestamp(r.origin_at)?r.origin_at:null,last_exposure_at:finitePastTimestamp(r.last_exposure_at)?r.last_exposure_at:null,scheduled_at:finitePastTimestamp(r.scheduled_at)?r.scheduled_at:null,presented_at:finitePastTimestamp(r.presented_at)?r.presented_at:null,answered_at:finitePastTimestamp(r.answered_at)?r.answered_at:null,temporal_invalid:r.temporal_invalid===true||invalidTemporal,temporal_policy_version:r.temporal_policy_version||TEMPORAL_POLICY_VERSION,...(r.deferrals!==undefined?{deferrals:sanitizeDeferrals(r.deferrals)}:{}),...(r.schedule_note!==undefined?{schedule_note:sanitizeScheduleNote(r.schedule_note)}:{})}});
 let lessons={};for(let [id,value] of Object.entries(raw.lessons&&typeof raw.lessons==='object'?raw.lessons:{})){let l=value&&typeof value==='object'?value:{};lessons[id]={...l};for(let key of ['check','guided','independent','integration'])lessons[id][key]=l[key]&&typeof l[key]==='object'?{...l[key]}:null;if(l.explore!==undefined){let clean=exploreValidate(l.explore);if(clean){clean.explore_id=typeof l.explore.explore_id==='string'&&l.explore.explore_id&&l.explore.explore_id.length<=80?l.explore.explore_id:newId('explore');lessons[id].explore=clean}else delete lessons[id].explore}if(l.explore_na!==undefined&&typeof l.explore_na!=='boolean')delete lessons[id].explore_na}
 let session=raw.session&&typeof raw.session==='object'?{...raw.session}:{mode:'DIAGNOSTIC',node:null,stack:[],stage:'teach',tries:0};session.mode=session.mode||'DIAGNOSTIC';session.node=session.node||null;session.stack=Array.isArray(session.stack)?[...session.stack]:[];session.tries=Number.isFinite(session.tries)?session.tries:0;session.hints=Number.isFinite(session.hints)?session.hints:0;session.hint_level_max=normalizeHintLevel(session.hint_level_max);
 let repairEpisodes=(Array.isArray(raw.repairEpisodes)?raw.repairEpisodes:[]).filter(x=>x&&x.episode_id).map(normalizeRepairEpisode),pendingRepairDiagnosis=normalizePendingRepairDiagnosis(raw.pending_repair_diagnosis);
 let criterion_draft=raw.criterion_draft&&typeof raw.criterion_draft==='object'?{...raw.criterion_draft,options:Array.isArray(raw.criterion_draft.options)?raw.criterion_draft.options.map(x=>({...x})):[],criteria:Array.isArray(raw.criterion_draft.criteria)?raw.criterion_draft.criteria.map(x=>({...x})):[],selected_option_id:typeof raw.criterion_draft.selected_option_id==='string'?raw.criterion_draft.selected_option_id:'',explanation:typeof raw.criterion_draft.explanation==='string'?raw.criterion_draft.explanation:'',help_used:Math.max(0,Number(raw.criterion_draft.help_used)||0),hint_level_max:normalizeHintLevel(raw.criterion_draft.hint_level_max),status:String(raw.criterion_draft.status||'DRAFT')}:null;
 let normalized={...raw,nodes,coverage,learner,reviews,events:Array.isArray(raw.events)?raw.events.map(e=>({...e})):[],lessons,session,map_updates:Array.isArray(raw.map_updates)?[...raw.map_updates]:[],contextStack:Array.isArray(raw.contextStack)?raw.contextStack.map(x=>({...x,history:Array.isArray(x.history)?x.history.map(h=>({...h})):[]})):[],repairEpisodes,pending_repair_diagnosis:pendingRepairDiagnosis,criterion_draft};if(raw.cases!==undefined)normalized.cases=normalizeCaseIndex(raw.cases);if(raw.case_draft!==undefined)normalized.case_draft=normalizeCaseDraft(raw.case_draft);return reconcileGoalRepairEpisodes(normalized)
}
function reconcileGoalRepairEpisodes(goal){for(let episode of goal.repairEpisodes||[]){let parent=(goal.events||[]).find(event=>event&&event.type==='EVIDENCE'&&event.attempt_id===episode.parent_attempt_id&&event.activity_id===episode.parent_activity_id&&event.node_id===episode.parent_node_id),validParent=parent&&isLearningFailure(parent),checkpoint=episode.attempt_checkpoint,applied=checkpoint&&(goal.events||[]).find(event=>event&&event.type==='EVIDENCE'&&event.attempt_id===checkpoint.attempt_id);if(applied){checkpoint.status='APPLIED';checkpoint.applied_at=checkpoint.applied_at||applied.timestamp||applied.at||null}else if(checkpoint?.status==='APPLYING')checkpoint.status='EVALUATED';if(!validParent&&!['PARTIAL','FAILED','ABANDONED'].includes(episode.status)){episode.status='PARTIAL';episode.close_reason=episode.close_reason||'La reparación importada no conserva el fallo original de ese problema.'}}let pending=goal.pending_repair_diagnosis;if(pending){let parent=(goal.events||[]).find(event=>event&&event.type==='EVIDENCE'&&event.attempt_id===pending.parent_attempt_id&&event.activity_id===pending.parent_activity_id&&event.node_id===pending.parent_node_id);if(!parent||!isLearningFailure(parent))goal.pending_repair_diagnosis=null}return goal}
async function selectProfile(profileId){await flushSave();if(persistenceDirty)throw Error('Guarda o recarga el perfil actual antes de cambiar de perfil.');let loaded=await api('/api/profile/load',{profile_id:profileId});activeProfile={profile_id:loaded.profile_id,name:loaded.name,preferences:loaded.preferences};revision=loaded.revision;store=normalizeImportedStore(loaded.store);confirmedAttemptIds=attemptIdsIn(store);draftsAwaitingSave.clear();storeConflict=null;try{localStorage.setItem(PROFILE_KEY,profileId)}catch{}persistenceDirty=false;page='home';render();return loaded}
async function profilesView(){app.replaceChildren();let box=block('Perfiles locales');box.append(E('p','Cada perfil mantiene metas, sesiones e intentos separados en este equipo. No es una cuenta ni un control de acceso.'));let data;try{data=await api('/api/profiles/list',{})}catch(e){box.append(E('p','No se pudieron leer los perfiles: '+e.message));return}for(let profile of data.profiles||[])box.append(B((activeProfile?.profile_id===profile.profile_id?'✓ ':'')+profile.name,()=>task('Cargando tu progreso…',()=>selectProfile(profile.profile_id))),E('br'));let name=E('input');name.placeholder='Nombre del perfil local';box.append(name,B('Crear perfil',()=>task('Creando perfil local…',async()=>{let created=await api('/api/profile/create',{name:name.value});await selectProfile(created.profile_id)})));if(authActive())box.append(B('Cerrar sesión',()=>task('Cerrando sesión…',logout),true),B('Cerrar todas las sesiones',()=>task('Cerrando sesiones…',logoutAll),true));if(activeProfile)box.append(B('Volver a mis metas',()=>{page='home';render()},true))}
async function importLegacy(){if(!activeProfile)throw Error('Selecciona un perfil vacío.');let raw;try{raw=JSON.parse(localStorage.getItem(KEY))}catch{}if(!raw)throw Error('No hay datos v4 válidos en este navegador.');normalizeImportedStore(raw);if(!confirm('¿Importar una copia de los datos v4 a este perfil? El original del navegador se conservará.'))return;let result=await api('/api/profile/import',{store:raw});await selectProfile(activeProfile.profile_id);note(result.duplicate?'Esta copia ya había sido importada; no se duplicó.':`Importación completa: ${result.counts.goals} metas y ${result.counts.attempts} intentos.`)}
function restoreInput(){let input=E('input');input.type='file';input.accept='.json,application/json';input.onchange=()=>task('Validando y restaurando respaldo…',async()=>{let raw=JSON.parse(await input.files[0].text());if(!confirm('¿Reemplazar la memoria de este perfil con este respaldo durable?'))return;await api('/api/profile/restore',{backup:raw});await selectProfile(activeProfile.profile_id)});return input}
function relationEndpointLabel(endpoint){let goal=store.goals.find(x=>x.id===endpoint?.goal_id),node=goal?.nodes?.find(x=>x.id===endpoint?.node_id);return goal&&node?`${goal.goal} / ${node.name}`:`Referencia ausente: ${endpoint?.goal_id||'?'} / ${endpoint?.node_id||'?'}`}
function openGoalMap(goalId){let goal=store.goals.find(x=>x.id===goalId);if(!goal){note('La meta relacionada ya no está disponible.',true);return false}store.active=goal.id;page='dashboard';render();return true}
function blockingRepairGoal(){return store.goals.find(goal=>topContext(goal)||(goal.pending_repair_diagnosis?.status!=='POSTPONED'&&pendingRepairDiagnosisCurrent(goal,goal.pending_repair_diagnosis)))||null}
function renderGoalConnectionsHome(){
 let box=block('Red de mis metas'),relations=store.goal_relations=Array.isArray(store.goal_relations)?store.goal_relations:[];box.append(E('p','Las conexiones unen habilidades concretas. No fusionan evidencia ni acreditan dominio, transferencia o retención.'));
 for(let goal of store.goals){let count=relations.filter(x=>x.source?.goal_id===goal.id||x.target?.goal_id===goal.id).length,row=E('div');row.className='feedback-note';row.append(E('strong',goal.goal),E('p',`${goal.nodes?.length||0} habilidades · ${count} conexiones explícitas`),B('Explorar mapa',()=>openGoalMap(goal.id),true));box.append(row)}
 if(store.goals.length<2){box.append(E('p','Crea una segunda meta para relacionar habilidades concretas.'));return box}
 let entries=store.goals.flatMap(goal=>(goal.nodes||[]).map(node=>({goal,node,label:`${goal.goal} / ${node.name}`}))),source=E('select'),target=E('select'),type=E('select'),explanation=E('textarea');for(let [index,entry] of entries.entries()){let a=E('option',entry.label),b=E('option',entry.label);a.value=String(index);b.value=String(index);source.append(a);target.append(b)}if(entries.length>1)target.value='1';for(let value of GOAL_RELATION_TYPES){let option=E('option',value);option.value=value;type.append(option)}explanation.placeholder='Explica qué habilidad conecta las metas y por qué.';box.append(E('h3','Proponer una conexión manual'),E('label','Habilidad de origen'),source,E('label','Habilidad de destino'),target,E('label','Tipo de relación'),type,E('label','Explicación revisable'),explanation,B('Proponer conexión',()=>task('Guardando conexión…',async()=>{let before=relations.length,from=entries[Number(source.value)],to=entries[Number(target.value)];createGoalRelation({source:{goal_id:from?.goal.id,node_id:from?.node.id},target:{goal_id:to?.goal.id,node_id:to?.node.id},type:type.value,explanation:explanation.value,provenance:{source:'manual',label:'Creada explícitamente por el usuario'}},activeProfile.profile_id,store.goals,relations);if(!await save()){relations.splice(before);throw Error('No se guardó la conexión; no se aplicó al perfil.')}render()})));
 let list=E('div');list.append(E('h3','Conexiones registradas'));if(!relations.length)list.append(E('p','Todavía no hay conexiones.'));for(let relation of relations){let row=E('div'),other=relation.source.goal_id===store.active?relation.target:relation.source;row.className='feedback-note';row.append(E('strong',`${relation.type} · ${relation.status}`),E('p',`${relationEndpointLabel(relation.source)} → ${relationEndpointLabel(relation.target)}`),X('p',relation.explanation),X('small',`Procedencia: ${relation.provenance?.label||relation.provenance?.source||'no disponible'} · ${relation.endpoint_status==='missing'?'extremo ausente':'extremos disponibles'}`));if(relation.status==='proposed'){row.append(B('Confirmar',()=>task('Confirmando conexión…',async()=>{let prior=relation.status;setGoalRelationStatus(relation.relation_id,'confirmed',relations);if(!await save()){relation.status=prior;throw Error('No se confirmó la conexión porque falló el guardado.')}render()})),B('Rechazar',()=>task('Rechazando conexión…',async()=>{let prior=relation.status;setGoalRelationStatus(relation.relation_id,'rejected',relations);if(!await save()){relation.status=prior;throw Error('No se rechazó la conexión porque falló el guardado.')}render()}),true))}if(relation.endpoint_status!=='missing')row.append(B('Abrir meta relacionada',()=>openGoalMap(other.goal_id),true));list.append(row)}box.append(list);return box
}
function home(){
 if(!activeProfile){page='profiles';profilesView();return}app.replaceChildren();nav();let heading=E('small','Perfil: '+activeProfile.name+' · '+(persistenceDirty?'hay cambios pendientes de guardar':pendingWrites?'guardando tu progreso…':'progreso sincronizado'));heading.className='profile-line';app.append(heading);let b=block('Una meta, no un curso genérico'),name=E('input'),context=E('textarea'),startSel=startLevelSelect(entryPrefill?.start_level),known=E('textarea');known.placeholder='Opcional: qué ya sabes o qué te cuesta (máximo 300 caracteres)';if(entryPrefill?.goal)name.value=entryPrefill.goal;if(entryPrefill?.start_known)known.value=entryPrefill.start_known;entryPrefill=null;name.placeholder='Ej. Entender el tratamiento superficial';context.placeholder='Opcional: experiencia previa, sin información interna';let depth=E('select');for(let [value,text] of DEPTH_OPTIONS){let o=E('option',text);o.value=value;depth.append(o)}depth.value='solido';let more=E('details');more.className='optional';more.append(E('summary','Más detalles (opcional)'),known,context);let ask=t=>{let q=E('p',t);if(q.style)q.style.margin='10px 0 4px';return q};b.append(name,ask('¿Desde dónde empiezas?'),startSel,ask('¿Hasta dónde quieres llegar?'),depth,more,B('Empezar ruta',()=>task('Construyendo solo el mapa inicial…',async()=>{let entryStart={start_level:startSel.value,start_known:known.value.trim()};let entryProblems=entryFormProblems(entryStart);if(entryProblems.length)throw Error(entryProblems[0]);if(name.value.trim().length<5)throw Error('Escribe una meta más concreta.');let depthValue=DEPTH_OPTIONS.some(o=>o[0]===depth.value)?depth.value:'solido';let d=await api('/api/map',{goal:name.value.trim(),context:context.value.trim(),depth:depthValue,...startLevelFields(entryStart)});let goal=goalRecordFromMap(d,{id:uuid(),profile_id:activeProfile.profile_id,goal:name.value.trim(),context:context.value.trim(),nodes:d.nodes,coverage:Array.isArray(d.coverage)?d.coverage:[],depth:d.depth||depthValue,...startLevelFields(entryStart),...(Array.isArray(d.split)&&d.split.length?{split_suggestion:d.split}:{}),map_version:d.map_version||1,...(Array.isArray(d.areas)&&d.areas.length?{areas:d.areas.map(a=>({...a,node_ids:[...(a.node_ids||[])]})),scope:String(d.scope||'')}:{}),map_updates:[],learner:{},lessons:{},reviews:[],events:[],placement:{version:PLACEMENT_VERSION,status:'offered'},session:{profile_id:activeProfile.profile_id,mode:'DIAGNOSTIC',node:null,stack:[],stage:'teach',tries:0}});let previous=store.active;store.goals.push(goal);store.active=goal.id;if(!await save()){store.goals=store.goals.filter(item=>item.id!==goal.id);store.active=previous;throw Error('No se creó la meta porque tu progreso no pudo guardarse.')}page='session';render();requestExpertProfile(goal)})));
 if(store.goals.length){let list=block('Mis metas');for(let x of store.goals)list.append(B(x.goal,()=>openGoalMap(x.id)),B('Eliminar',()=>{if(confirm('¿Eliminar esta meta y sus avances?')){store.goals=store.goals.filter(z=>z.id!==x.id);store.goal_relations=removeGoalRelationsForGoal(x.id);if(store.active===x.id)store.active=null;save();render()}},true),E('br'));renderGoalConnectionsHome()}
}
async function learningView(){if(!activeProfile){page='profiles';render();return}app.replaceChildren();nav();let summary=block('Cobertura actual');for(let goal of store.goals||[]){let parts=(goal.coverage||[]).flatMap(c=>deriveCoverage(c).dimensions.filter(d=>d.required!==false).map(d=>`${c.name||c.id}/${humanLabel(d.name||d.id)}: ${coverageLabel(d.status)}`));summary.append(E('p',goal.goal+': '+(parts.join(' · ')||'sin dimensiones requeridas')))}let box=block('Mi aprendizaje');box.append(E('p','Historial auditable del perfil seleccionado. Cada fila conserva pregunta, respuesta, evaluación, ayuda y dimensiones observadas.'),E('small','Aquí están las respuestas de lecciones, prácticas y repasos. Encuentra el error, Enséñale a Beto, los retos y las confirmaciones se resumen en «Informe».'));try{let data=await api('/api/profile/history',{limit:100});if(!(data.attempts||[]).length){box.append(E('p','Aún no hay intentos registrados.'));return}for(let item of data.attempts){let dims=(item.event?.observed_dimensions||[]).map(humanLabel).join(', ')||'ninguna',q=item.question?.prompt||'Pregunta no disponible en el dato legacy';box.append(E('p',`${humanLabel(item.phase)||'fase desconocida'} · ${humanLabel(item.result||'UNKNOWN')} · ayuda ${item.help_used} · dimensiones ${dims}${Number.isFinite(item.event?.learner_confidence)?` · confianza declarada ${item.event.learner_confidence} %`:''}`),X('p','Pregunta: '+q),E('pre','Respuesta: '+(item.response_text||'')),X('p','Evaluación: '+(item.evaluation?.feedback||(item.event?.criterion_assessment?.criteria||[]).map(c=>humanLabel(c.criterion_id)+': '+humanLabel(c.status)).join(' · ')||(item.evaluation?.error_type?humanLabel(item.evaluation.error_type):'')||'sin detalle')),E('small',item.phase==='REVIEW'&&item.event?.is_independent?'Repaso independiente registrado; la retención requiere evidencia temporal adicional.':'Este intento no acredita retención diferida.'))}}catch(e){box.append(E('p','No se pudo cargar el historial: '+e.message))}}
function preferencesView(){if(!activeProfile){page='profiles';render();return}app.replaceChildren();nav();app.append(dailyTargetBlock());let box=block('Preferencias explícitas'),prefs=activeProfile.preferences||{};let fields=[['engineering_context','Usar contexto de ingeniería'],['concrete_examples','Preferir ejemplos concretos'],['questions_before_explanation','Preguntar antes de explicar']];let controls={};for(let [key,label] of fields){let row=E('label'),input=E('input');input.type='checkbox';input.checked=prefs[key]===true;input.style.width='auto';controls[key]=input;row.append(input,' '+label);box.append(row,E('br'))}box.append(B('Guardar preferencias',()=>task('Guardando preferencias…',async()=>{let result=await api('/api/profile/preferences',{preferences:Object.fromEntries(Object.entries(controls).map(([key,input])=>[key,input.checked]))});activeProfile.preferences=result.preferences;note('Preferencias guardadas.')})));remindersPanel();backupPanel()}
function coverageOf(goal,id){goal.coverage=Array.isArray(goal.coverage)?goal.coverage:[];let c=goal.coverage.find(x=>x.id===id);if(!c){let n=goal.nodes.find(x=>x.id===id)||{name:id,kind:'concept',prerequisites:[]};c={id,name:n.name,kind:n.kind,priority:'important',prerequisites:n.prerequisites||[],contexts:[],status:'UNKNOWN',confidence:0,last_evidence:null,dimensions:[{id:'conceptual',name:'Comprensión',required:true,status:'UNKNOWN',evidence:[]},{id:'direct_application',name:'Aplicación',required:true,status:'UNKNOWN',evidence:[]}],updates:[]};goal.coverage.push(c)}c.dimensions=Array.isArray(c.dimensions)?c.dimensions:[];return c}
function state(goal,id){if(!goal.learner[id])goal.learner[id]={level:0,confidence:'unverified',evidence:[],errors:[],last:null};let s=goal.learner[id];s.evidence=Array.isArray(s.evidence)?s.evidence:[];s.errors=Array.isArray(s.errors)?s.errors:[];coverageOf(goal,id);return s}

// Copia y migración: en «Más» (lote 1b2), para que el inicio de la meta quepa en una pantalla.
function migrationBox(){let toolsBox=E('details');toolsBox.className='box';let tools=E('div');toolsBox.append(E('summary','Copia y migración'),tools);tools.append(B('Exportar respaldo durable',()=>task('Preparando respaldo…',backup),true),B('Importar datos v4 de este navegador',()=>task('Importando copia v4…',importLegacy),true),E('p','Restaurar un respaldo durable en este perfil:'),restoreInput());return toolsBox}
const EVIDENCE_POLICY_VERSION='evidence_policy_v2.1';
// Graded hints: P0 redirect attention .. P5 worked step. null means no hint was used.
const HINT_LADDER_VERSION='graded_hints_v1',HINT_LEVEL_MAX=5,HINT_LEVELS=Object.freeze({LESSON_COMMON_ERROR:2,CRITERION_PRINCIPLE:1,REPAIR_GENERIC:0,MODEL_UNVERIFIED:3});
function normalizeHintLevel(value){if(value===undefined||value===null)return null;let n=typeof value==='number'?value:typeof value==='string'&&value.trim()!==''?Number(value):NaN;if(!Number.isFinite(n))return HINT_LEVEL_MAX;return Math.max(0,Math.min(HINT_LEVEL_MAX,Math.ceil(n)))}
function maxHintLevel(a,b){let x=normalizeHintLevel(a),y=normalizeHintLevel(b);return x===null?y:y===null?x:Math.max(x,y)}
function repairHintLevel(stage,index,packageHints){return stage==='GUIDED'&&Array.isArray(packageHints)&&packageHints.length?Math.min(HINT_LEVEL_MAX,HINT_LEVELS.MODEL_UNVERIFIED+Math.max(0,Math.min(index,packageHints.length-1))):HINT_LEVELS.REPAIR_GENERIC}
function hintBlocksIndependence(event){return Number(event?.help_used??event?.help??0)!==0||(event?.hint_level_max!==undefined&&event?.hint_level_max!==null)}
// Conservative initial evidence, not a scientific or professional expertise threshold.
const MIN_INDEPENDENT_SUCCESSES=2, MAX_CONFIRMATIONS_PER_VISIT=3;
// practice_difficulty_v1: la dificultad es dato de selección, nunca crédito (docs/practice_difficulty_v1.md).
const PRACTICE_DIFFICULTY_VERSION='practice_difficulty_v1',PRACTICE_BANDS=Object.freeze(['base','standard','challenge']);
const DIFFICULTY_WINDOW=5,DIFFICULTY_MIN_SAMPLE=3,DIFFICULTY_UP_RATE=0.85,DIFFICULTY_BASE_EXIT_RATE=0.8,DIFFICULTY_DOWN_RATE=0.5,DIFFICULTY_HYSTERESIS=2;
const DIFFICULTY_PHASES=Object.freeze(['INDEPENDENT','INTEGRATE','CONFIRMATION']),DIFFICULTY_LABELS=Object.freeze({base:'base',standard:'estándar',challenge:'desafío'});
// Un evento sin banda (anterior a esta política o de otra actividad) se trata como estándar; nunca se inventa una banda.
function eventBand(event){return event&&event.difficulty_policy_version===PRACTICE_DIFFICULTY_VERSION&&PRACTICE_BANDS.includes(event.difficulty_band)?event.difficulty_band:'standard'}
// Muestra de la banda: evidencias de práctica con capacidad de independencia, del tema, vigentes, sin UNKNOWN, sin correcciones manuales y sin duplicados.
// Un acierto cuenta solo si fue independiente y sin ayuda; con pista o ayuda cuenta como no acierto (nunca sube la banda).
function difficultySample(goal,nodeId){
 const seen=new Set(),out=[];
 for(const e of effectiveEvidence((goal&&Array.isArray(goal.events)?goal.events:[]).filter(x=>x&&x.type==='EVIDENCE'&&x.node_id===nodeId))){
  const result=resultStatus(e.result??e.status);
  if(e.evidence_role!=='learning'||e.evidence_scope==='repair_episode'||e.corrected===true||e.audit_only===true||!DIFFICULTY_PHASES.includes(e.phase)||result==='UNKNOWN'||!e.attempt_id||seen.has(e.attempt_id))continue;
  seen.add(e.attempt_id);out.push({attempt_id:e.attempt_id,band:eventBand(e),hit:result==='CORRECT'&&e.is_independent===true&&!hintBlocksIndependence(e)})
 }
 return out
}
// Repetición cronológica con histéresis: solo se evalúa un cambio con la muestra mínima y tras DIFFICULTY_HYSTERESIS evidencias nuevas desde el último cambio.
function practiceBandState(goal,nodeId){
 const sample=difficultySample(goal,nodeId);let band='standard',since=Infinity,change=null;
 sample.forEach((_,i)=>{
  since+=1;const win=sample.slice(Math.max(0,i+1-DIFFICULTY_WINDOW),i+1);
  if(win.length<DIFFICULTY_MIN_SAMPLE||since<DIFFICULTY_HYSTERESIS)return;
  const hits=win.filter(x=>x.hit).length,rate=hits/win.length;let next=band;
  if(rate>=(band==='base'?DIFFICULTY_BASE_EXIT_RATE:DIFFICULTY_UP_RATE)&&band!=='challenge')next=PRACTICE_BANDS[PRACTICE_BANDS.indexOf(band)+1];
  else if(rate<=DIFFICULTY_DOWN_RATE&&band!=='base')next=PRACTICE_BANDS[PRACTICE_BANDS.indexOf(band)-1];
  if(next!==band){change={from:band,to:next,hits,total:win.length,index:i};band=next;since=0}
 });
 const win=sample.slice(-DIFFICULTY_WINDOW);
 return {band,change,total:win.length,hits:win.filter(x=>x.hit).length,evidences:sample.length}
}
function nodeSufficientForBand(goal,id){const c=goal&&Array.isArray(goal.coverage)?goal.coverage.find(x=>x&&x.id===id):null;return Boolean(c)&&deriveCoverage(c,{events:goal.events||[]}).mastered===true}
// Banda de la siguiente práctica. purpose: 'lesson' | 'confirmation' | 'production' | 'challenge'.
// El desafío exige suficiencia ya lograda; sin ella la práctica se queda en estándar. «challenge» como propósito (decidido por el selector) pide desafío salvo que el desempeño reciente pida bajar.
function practiceBand(goal,nodeId,purpose='confirmation'){
 const st=practiceBandState(goal,nodeId),enough=nodeSufficientForBand(goal,nodeId);let band=st.band,reason;
 if(purpose==='challenge'){
  band=enough&&st.band!=='base'?'challenge':'standard';
  reason=band==='challenge'?'Ya tienes la evidencia inicial: esta práctica añade una exigencia mayor.':'Nivel estándar: el desafío espera a que tengas la evidencia inicial y un desempeño reciente estable.'
 }else{
  const eff=b=>b==='challenge'&&(!enough||purpose==='lesson')?'standard':b; // banda efectiva de un valor repetido
  if(band==='challenge'&&(!enough||purpose==='lesson')){band='standard';reason=enough?'Vienes acertando con regularidad; el desafío llega como práctica aparte.':'Vienes acertando con regularidad; el desafío se abre cuando tu evidencia inicial esté completa.'}
  else if(st.change&&eff(st.change.to)===band&&eff(st.change.from)!==band&&st.change.index>=st.evidences-DIFFICULTY_WINDOW)reason=st.change.to==='base'||st.change.from==='challenge'?(st.change.hits===0?'bajaste de nivel porque no acertaste ninguna de las últimas '+st.change.total+' sin pistas':'bajaste de nivel porque acertaste solo '+st.change.hits+' de '+st.change.total+' sin pistas'):'subiste porque acertaste '+st.change.hits+' de '+st.change.total+' sin pistas';
  else if(!st.total)reason='Es tu nivel de partida.';
  else if(st.total<DIFFICULTY_MIN_SAMPLE)reason='Aún hay pocas respuestas recientes para cambiar el nivel.';
  else reason='Se mantiene porque tus respuestas recientes están en un punto medio.'
 }
 return {band,reason:reason.charAt(0).toUpperCase()+reason.slice(1),replayed:st.band,total:st.total,hits:st.hits,policy_version:PRACTICE_DIFFICULTY_VERSION}
}
// Precedencia: la profundidad de la lección manda; si el servidor no aplicó la banda pedida, la práctica queda en estándar y se explica.
function lessonDifficultyReason(decision,effective){return effective===decision.band?decision.reason:'La lección ya ajusta el apoyo según tu último intento; la práctica queda en estándar.'}
// Una lección en caché se generó con una banda pedida; si ya cambió (solo al empezar a enseñar, antes de la práctica), se regenera para que el contenido coincida con la etiqueta.
function lessonBandStale(goal,node,lesson){return Boolean(lesson)&&PRACTICE_BANDS.includes(lesson.difficulty_requested)&&lesson.difficulty_requested!==practiceBand(goal,node.id,'lesson').band}
function bandedQuestion(question,lesson,phase){
 if(!question||typeof question!=='object'||!lesson||!PRACTICE_BANDS.includes(lesson.difficulty_band)||!['INDEPENDENT','INTEGRATE'].includes(phase))return question;
 return {...question,difficulty_band:lesson.difficulty_band,difficulty_reason:String(lesson.difficulty_reason||'')}
}
function difficultyLine(band,reason){return E('small','Nivel: '+(DIFFICULTY_LABELS[band]||'estándar')+(reason?' · '+reason:''))}
function confirmationPayload(goal,node,target,band){return {goal:goal.goal,concept:node.name,target_dimension:target,difficulty:PRACTICE_BANDS.includes(band)?band:'standard',previous:confirmationPrompts(goal,node.id).slice(-20)}}
const CONFIRMATION_KINDS=Object.freeze({conceptual:'explanation',recognition:'recognition',variables:'variable_identification',units:'units',equation_manipulation:'equation_manipulation',method_selection:'method_selection',direct_application:'application',contextual_application:'context_case',interpretation:'interpretation',procedure:'procedure',memory:'recall',self_explanation:'self_explanation'});
const REPAIR_POLICY_VERSION='microtutoring_repair_episode_v1';
const REPAIR_TEACHING_VERSION='repair_teaching_v2';
const REPAIR_DIAGNOSIS_RECOVERY_VERSION='repair_diagnosis_recovery_v1';
const REPAIR_LIMITS=Object.freeze({max_depth:4,max_activities:6,max_diagnostics:3,max_parent_retests:2,max_transfer_checks:1});
const ALLOWED_DIMENSIONS=new Set(['conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','contextual_application','interpretation','transfer','procedure','memory','self_explanation']);
const TARGETED_ACTIVITY_FAMILIES=Object.freeze({variable_identification:['variables'],units:['units'],equation_manipulation:['equation_manipulation'],method_selection:['method_selection']});
const REVIEW_ACTIVITY_KINDS=Object.freeze({memory:'recall',variables:'variable_identification',units:'units',equation_manipulation:'equation_manipulation',method_selection:'method_selection'});
const ACTIVITY_ROLES={
 evidence_confirmation:{stage:'CONFIRMATION',dimensions:Object.keys(CONFIRMATION_KINDS),supports_independence:true,supports_transfer:false},
 diagnostic_probe:{stage:'DIAGNOSTIC',dimensions:['conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','procedure','memory','self_explanation'],supports_independence:true,supports_transfer:false},
 comprehension_check:{stage:'COMPREHENSION',dimensions:['conceptual','recognition','self_explanation'],supports_independence:false,supports_transfer:false},
 guided_practice:{stage:'GUIDED',dimensions:['variables','units','equation_manipulation','method_selection','direct_application','procedure'],supports_independence:false,supports_transfer:false},
 independent_practice:{stage:'INDEPENDENT',dimensions:['variables','units','equation_manipulation','method_selection','direct_application','procedure'],supports_independence:true,supports_transfer:false},
 integration:{stage:'INTEGRATE',dimensions:['contextual_application','interpretation','transfer'],supports_independence:true,supports_transfer:true},
 spaced_review:{stage:'REVIEW',dimensions:['conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','contextual_application','interpretation','procedure','memory','self_explanation'],supports_independence:true,supports_transfer:false},
 microtutor_check:{stage:'MICRO_TUTOR',dimensions:['conceptual','recognition'],supports_independence:false,supports_transfer:false},
 microtutor_guided:{stage:'MICRO_TUTOR',dimensions:['direct_application','procedure'],supports_independence:false,supports_transfer:false},
 microtutor_independent:{stage:'MICRO_TUTOR',dimensions:['direct_application','procedure'],supports_independence:true,supports_transfer:false},
 repair_diagnostic:{stage:'MICRO_TUTOR',dimensions:['conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','procedure'],supports_independence:false,supports_transfer:false},
 parent_retest:{stage:'PARENT_RETEST',dimensions:['conceptual','recognition','variables','units','equation_manipulation','method_selection','direct_application','procedure'],supports_independence:true,supports_transfer:false},
 case_stage:{stage:'CASE',dimensions:['contextual_application','interpretation'],supports_independence:true,supports_transfer:false},
 transfer_check:{stage:'TRANSFER_CHECK',dimensions:['contextual_application','interpretation','transfer'],supports_independence:true,supports_transfer:true},
 transfer_probe:{stage:'TRANSFER_PROBE',dimensions:['transfer'],supports_independence:true,supports_transfer:true},
};
const LEARNING_FAILURE_STATUSES=new Set(['PARTIAL','MISCONCEPTION']);
function uniqueDimensions(values){return [...new Set((Array.isArray(values)?values:[]).filter(x=>ALLOWED_DIMENSIONS.has(x)))]}
function kindDimensions(kind){let k=String(kind||'').trim().toLowerCase();if(!k||k==='unknown')return [];if(Object.prototype.hasOwnProperty.call(TARGETED_ACTIVITY_FAMILIES,k))return [...TARGETED_ACTIVITY_FAMILIES[k]];if(/transfer/.test(k))return ['transfer','contextual_application','interpretation'];if(/context|integration|case|scenario/.test(k))return ['contextual_application','interpretation'];if(/interpret/.test(k))return ['interpretation'];if(/recognition|choice|multiple|matching|mcq/.test(k))return ['recognition'];if(/self.?explanation/.test(k))return ['conceptual','self_explanation'];if(/procedure/.test(k))return ['procedure','direct_application'];if(/calculation|problem|application|exercise/.test(k))return ['direct_application'];if(/recall|memory|retrieval/.test(k))return ['memory'];if(/explanation|concept/.test(k))return ['conceptual'];return []}
function uuid(){let c=globalThis.crypto;if(c&&typeof c.randomUUID==='function')return c.randomUUID();if(c&&typeof c.getRandomValues==='function'){let b=c.getRandomValues(new Uint8Array(16));b[6]=0x40|(b[6]&0x0f);b[8]=0x80|(b[8]&0x3f);let h=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20)}return now().toString(36)+'-'+Math.random().toString(36).slice(2)}
function newId(prefix){return prefix+'-'+uuid()}
function policyError(code,message){let error=Error(message);error.code=code;return error}
function normalizeActivityContract(raw={}){raw=raw&&typeof raw==='object'?raw:{};return {activity_id:raw.activity_id||newId('activity'),node_id:raw.node_id||null,stage:raw.stage||'UNKNOWN',kind:raw.kind||'unknown',observable_dimensions:uniqueDimensions(raw.observable_dimensions),supports_independence:raw.supports_independence===true,supports_transfer:raw.supports_transfer===true,variant_id:raw.variant_id||null,is_novel_variant:raw.is_novel_variant===true,help_policy:raw.help_policy||'any_help_blocks_independence',role:raw.role||'unspecified',evidence_scope:raw.evidence_scope==='repair_episode'?'repair_episode':'node',episode_id:raw.episode_id||null,repair_stage:raw.repair_stage||null,question_prompt:String(raw.question_prompt||''),question_reference:String(raw.question_reference||''),difficulty_band:PRACTICE_BANDS.includes(raw.difficulty_band)?raw.difficulty_band:null}}
function activityContract(question={},nodeId,role){
 let source=question&&typeof question==='object'?question:{},explicit=source.activity_contract&&typeof source.activity_contract==='object'?source.activity_contract:{},policy=ACTIVITY_ROLES[role]||{stage:'UNKNOWN',dimensions:[],supports_independence:false,supports_transfer:false};
 let kind=source.kind||'unknown',safeDimensions=kindDimensions(kind).filter(x=>policy.dimensions.includes(x)),requested=Array.isArray(explicit.observable_dimensions)?explicit.observable_dimensions:Array.isArray(source.observable_dimensions)?source.observable_dimensions:safeDimensions,declared=uniqueDimensions(requested).filter(x=>safeDimensions.includes(x));
 let requestedIndependence=Object.prototype.hasOwnProperty.call(explicit,'supports_independence')?explicit.supports_independence===true:true,requestedTransfer=Object.prototype.hasOwnProperty.call(explicit,'supports_transfer')?explicit.supports_transfer===true:source.supports_transfer===true,requestedNovelty=explicit.is_novel_variant===true||source.is_novel_variant===true||Boolean(source.novelty_flags&&Object.values(source.novelty_flags).some(Boolean)),supportsTransfer=policy.supports_transfer===true&&requestedTransfer&&requestedNovelty;
 return normalizeActivityContract({...explicit,activity_id:explicit.activity_id||source.activity_id||newId('activity'),node_id:nodeId,stage:policy.stage,kind,observable_dimensions:declared,supports_independence:policy.supports_independence===true&&requestedIndependence,supports_transfer:supportsTransfer,variant_id:explicit.variant_id||source.variant_id||null,is_novel_variant:supportsTransfer&&requestedNovelty,role,evidence_scope:explicit.evidence_scope||source.evidence_scope,episode_id:explicit.episode_id||source.episode_id,repair_stage:explicit.repair_stage||source.repair_stage,question_prompt:source.prompt,question_reference:source.reference,difficulty_band:source.difficulty_band})
}
function evidenceTargets(activity){return uniqueDimensions(activity&&activity.observable_dimensions)}
function resultStatus(value){return value==='CORRECT'||LEARNING_FAILURE_STATUSES.has(value)||value==='UNKNOWN'?value:'UNKNOWN'}
function isLearningFailure(event){if(event?.counts_as_learning_failure===true)return true;if(event?.counts_as_learning_failure===false)return false;return event?.phase!=='DIAGNOSTIC'&&LEARNING_FAILURE_STATUSES.has(resultStatus(event?.result??event?.status))}
function isContradiction(event){if(event?.activity_kind==='placement_open_production')return false;if(event?.contradicts_sufficiency===true)return true;if(event?.contradicts_sufficiency===false)return false;return LEARNING_FAILURE_STATUSES.has(resultStatus(event?.result??event?.status))}
const PLACEMENT_VERSION='placement_v1',PLACEMENT_BATCH=8,PLACEMENT_HELD_CONFIDENCE=70,PLACEMENT_ACTIVE_STATES=new Set(['offered','active']),PLACEMENT_SKIPPABLE=new Set(['held','inferred_held']);
function placementLimit(goal){return Math.max(40,4*(goal?.placement?.area_id?placementScope(goal):(goal&&goal.nodes)||[]).length)}
function placementAncestors(goal,id){let byId=Object.fromEntries((goal.nodes||[]).map(n=>[n.id,n])),out=new Set(),stack=[...(byId[id]?.prerequisites||[])];while(stack.length){let x=stack.pop();if(!byId[x]||out.has(x)||x===id)continue;out.add(x);stack.push(...(byId[x].prerequisites||[]))}return out}
function placementDescendants(goal,id){let out=new Set(),changed=true;while(changed){changed=false;for(let n of goal.nodes||[]){if(out.has(n.id)||n.id===id)continue;if((n.prerequisites||[]).some(x=>x===id||out.has(x))){out.add(n.id);changed=true}}}return out}
const PLACEMENT_PRODUCTION_VERSION='placement_production_v1',PLACEMENT_PRODUCTION_MAX=3,PLACEMENT_PRODUCTION_KIND='placement_open_production';
function placementProductions(goal){let p=goal&&goal.placement;return p&&Array.isArray(p.productions)?p.productions:[]}
function placementProductionPlan(goal){let order=placementScope(goal).map(n=>n.id),prior=new Set([...(goal.placement?.evidenced_nodes||[]),...(goal.placement?.placed_nodes||[])]),ranked=order.map((id,i)=>({id,i,anc:placementAncestors(goal,id).size})).filter(x=>x.anc>=1&&!prior.has(x.id)).sort((a,b)=>b.anc-a.anc||b.i-a.i).slice(0,PLACEMENT_PRODUCTION_MAX).map(x=>x.id);return {version:PLACEMENT_PRODUCTION_VERSION,status:ranked.length?'planned':'none',node_ids:ranked,items:{}}}
function placementProductionState(goal,id){let p=goal?.placement||{},pr=p.production;if(!pr||pr.status==='none'||!Array.isArray(pr.node_ids)||!pr.node_ids.includes(id))return {demanded:false};if(!(Array.isArray(p.answers)?p.answers:[]).some(a=>a&&a.node_id===id&&a.status==='CORRECT'))return {demanded:false};let list=placementProductions(goal).filter(x=>x&&x.node_id===id);if(!list.length&&Array.isArray(pr.declined_node_ids)&&pr.declined_node_ids.includes(id))return {demanded:true,correct:false,failed:false,pending:false,declined:true};if(!list.length&&pr.status==='skipped')return {demanded:false};return {demanded:true,correct:list.some(x=>x.status==='CORRECT'),failed:list.some(x=>x.status!=='CORRECT'),pending:!list.length}}
function placementProductionBlocked(goal,id){let s=placementProductionState(goal,id);return s.demanded&&(!s.correct||s.failed)}
function probedPlacementStatus(answers){if(!answers.length)return null;let ok=answers.filter(a=>a.status==='CORRECT'),bad=answers.filter(a=>a.status!=='CORRECT'),sure=a=>Number.isFinite(a.learner_confidence)&&a.learner_confidence>=PLACEMENT_HELD_CONFIDENCE;if(ok.length&&bad.length)return 'fragile';if(ok.length)return ok.length>=2||ok.some(sure)?'held':'fragile';return bad.some(a=>a.status==='MISCONCEPTION'&&sure(a))?'misconception':'gap'}
const PLACEMENT_INFERENCE_MIN_CORRECT=2;
// Un tema ya saltado antes de esta prueba ('placed') no se vuelve a preguntar, salvo que falle algo en lo que se apoya ('conflict').
function placementAnswerFailed(goal,id){return (goal.placement?.answers||[]).some(a=>a&&a.node_id===id&&a.status!=='CORRECT')||placementProductionState(goal,id).failed===true}
function placementStatuses(goal){let p=goal.placement||{},answers=Array.isArray(p.answers)?p.answers:[],own={},heldInf=new Set(),gapInf=new Set(),prior=new Set(Array.isArray(p.evidenced_nodes)?p.evidenced_nodes:[]),placed=new Set(Array.isArray(p.placed_nodes)?p.placed_nodes:[]),out={};for(let n of goal.nodes||[]){own[n.id]=probedPlacementStatus(answers.filter(a=>a.node_id===n.id));if(own[n.id]==='held'&&placementProductionBlocked(goal,n.id))own[n.id]='fragile'}let directCorrect=answers.filter(a=>a&&a.status==='CORRECT').length;for(let n of goal.nodes||[]){if(own[n.id]==='held'&&directCorrect>=PLACEMENT_INFERENCE_MIN_CORRECT)for(let a of placementAncestors(goal,n.id))heldInf.add(a);if(own[n.id]==='gap'||own[n.id]==='misconception')for(let d of placementDescendants(goal,n.id))gapInf.add(d)}for(let n of goal.nodes||[]){let id=n.id,mine=own[id];out[id]=mine==='fragile'&&placed.has(id)&&!placementAnswerFailed(goal,id)?'placed':mine==='fragile'&&heldInf.has(id)&&!placementProductionBlocked(goal,id)?'held':mine?mine:prior.has(id)?'evidenced':placed.has(id)?(gapInf.has(id)?'conflict':'placed'):heldInf.has(id)&&gapInf.has(id)?'conflict':heldInf.has(id)?'inferred_held':gapInf.has(id)?'inferred_gap':'unprobed'}return out}
function nextPlacementNode(goal){let st=placementStatuses(goal),order=placementScope(goal).map(n=>n.id),open=order.filter(id=>st[id]==='unprobed'||st[id]==='conflict'),answers=goal.placement?.answers||[];if(open.length){if(!answers.length)return open[open.length-1];let best=null,score=-1;for(let id of open){let anc=[...placementAncestors(goal,id)].filter(x=>open.includes(x)).length,des=[...placementDescendants(goal,id)].filter(x=>open.includes(x)).length,value=Math.min(anc,des);if(value>=score){score=value;best=id}}return best}let fragile=order.filter(id=>st[id]==='fragile'&&!placementProductionBlocked(goal,id)&&answers.filter(a=>a.node_id===id).length<2);return fragile.length?fragile[fragile.length-1]:null}
// Posición del último retiro del salto: lo anterior a él (PLACEMENT_SKIP o CURRICULUM_CONTINUED) deja de valer; los eventos no se borran.
function skipRevokedAt(events,id){return events.findLastIndex(e=>e&&e.type==='PLACEMENT_SKIP_REVOKED'&&e.node_id===id)}
// Hay un salto o continuación sin retirar, aunque ahora algo (un repaso de prerrequisito) lo tenga en pausa.
function standingSkip(goal,id){const events=Array.isArray(goal?.events)?goal.events:[];return events.findLastIndex(e=>e&&(e.type==='PLACEMENT_SKIP'||e.type==='CURRICULUM_CONTINUED')&&e.node_id===id)>skipRevokedAt(events,id)}
function placementSkipped(goal,id){let events=Array.isArray(goal?.events)?goal.events:[],at=events.findLastIndex(e=>e&&e.type==='PLACEMENT_SKIP'&&e.node_id===id),skip=events[at];if(at<0||skipRevokedAt(events,id)>at)return false;let p=goal.placement;if(p?.status==='done'&&Number(p.finished_at)>=skip.at&&(p.summary?.[id]==='gap'||p.summary?.[id]==='misconception'))return false;if(events.some(e=>e&&e.type==='EVIDENCE'&&(e.at||e.timestamp||0)>=skip.at&&e.counts_as_learning_failure===true&&e.node_id===id))return false;return !prerequisiteReviews(goal).some(r=>r.prerequisite===id)}
// ===== entry_level_v1: nivel de partida, meta amplia y oferta prereqHint. Lectura pura salvo los eventos PREREQ_HINT_*; sin evidencia, cobertura ni placementStatuses. =====
const START_LEVELS=Object.freeze([{id:'cero',label:'Desde cero: no conozco el tema'},{id:'escolar',label:'Lo vi en la escuela, pero lo olvidé'},{id:'uso',label:'Lo uso a veces'},{id:'diario',label:'Lo uso a diario y quiero profundizar'}]);
const START_KNOWN_MAX=300,START_ROUTES=Object.freeze(['/api/map','/api/map/expand','/api/lesson','/api/lesson/steps','/api/micro/start']),PREREQ_HINT_VERSION='prereq_hint_v1';
let entryPrefill=null;
const startLevelOf=v=>START_LEVELS.some(x=>x.id===v)?v:null;
function startLevelFields(goal){let level=startLevelOf(goal?.start_level);if(!level)return {};let known=String(goal.start_known??'').trim().slice(0,START_KNOWN_MAX);return known?{start_level:level,start_known:known}:{start_level:level}}
function entryFormProblems(input={}){let out=[];if(!startLevelOf(input.start_level))out.push('Elige desde dónde empiezas.');if(String(input.start_known??'').trim().length>START_KNOWN_MAX)out.push('Lo que ya sabes admite máximo 300 caracteres.');return out}
function withStartLevel(route,body,goals=[]){if(!START_ROUTES.includes(route)||!body||typeof body!=='object'||body.start_level)return body;let goal=(goals||[]).find(g=>g&&body.goal_id&&g.id===body.goal_id)||(goals||[]).find(g=>g&&g.goal===body.goal);if(!goal)return body;return {...body,...startLevelFields(goal)}}
function startLevelSelect(value=''){let sel=E('select');let first=E('option','Elige una opción');first.value='';sel.append(first);for(let x of START_LEVELS){let o=E('option',x.label);o.value=x.id;sel.append(o)}sel.value=startLevelOf(value)||'';return sel}
function prereqAttemptKey(e){return String(e.original_attempt_id||e.attempt_id||e.evidence_id||'')}
// Oferta de un paso previo. Dispara con el último intento de aprendizaje con error_type 'prerequisite' o con los 2 últimos intentos (distintos) «No sé».
function prereqHint(goal,nodeId){
 let events=Array.isArray(goal?.events)?goal.events:[];
 let learn=events.filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===nodeId&&e.evidence_role==='learning');
 if(!learn.length)return null;
 let last=learn.at(-1),order=[];
 for(let e of learn){let k=prereqAttemptKey(e);order=order.filter(x=>x!==k);order.push(k)}
 let lastTwo=order.slice(-2);
 let unknownAttempt=k=>{let evs=learn.filter(e=>prereqAttemptKey(e)===k),st=evs.at(-1);return (st.result??st.status)==='UNKNOWN'};
 let fromError=last.error_type==='prerequisite',fromUnknown=lastTwo.length===2&&lastTwo.every(unknownAttempt);
 if(!fromError&&!fromUnknown)return null;
 let at=Number(last.timestamp??last.at)||0;
 let dismissed=events.filter(e=>e&&(e.type==='PREREQ_HINT_DISMISSED'||e.type==='PREREQ_HINT_TAKEN')&&e.node_id===nodeId).reduce((m,e)=>Math.max(m,Number(e.at)||0),-1);
 if(dismissed>=0&&at<=dismissed)return null;
 if(prerequisiteReviewPending(goal).some(r=>r.source===nodeId))return null;
 let nodes=goal.nodes||[],n=nodes.find(x=>x&&x.id===nodeId);
 let prereqs=(n?.prerequisites||[]).filter(p=>p!==nodeId&&nodes.some(x=>x&&x.id===p));
 if(prereqs.length){let pid=prereqs.find(id=>!settled(goal,id));if(!pid)return null;let name=nodes.find(x=>x.id===pid).name;return {kind:'prerequisite',node_id:nodeId,prerequisite_id:pid,prerequisite_name:name,text:`Parece que falta una base: ${name}`,action:`Estudiar ${name} primero`,keep:'Seguir aquí'}}
 let level=startLevelOf(goal.start_level);
 if(level==='cero'||level==='escolar')return {kind:'basics',node_id:nodeId,action:'Explícamelo desde lo básico',keep:'Seguir aquí'};
 return null;
}
function prereqHintDismiss(goal,nodeId){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'PREREQ_HINT_DISMISSED',node_id:nodeId,hint_version:PREREQ_HINT_VERSION,creates_evidence:false,at:now()});return goal}
function prereqHintTake(goal,nodeId,targetId){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'PREREQ_HINT_TAKEN',node_id:nodeId,origin_node_id:nodeId,target_id:targetId,hint_version:PREREQ_HINT_VERSION,creates_evidence:false,at:now()});if(targetId!==nodeId){goal.session=goal.session||{};goal.session.prereq_return={origin_node_id:nodeId,target_id:targetId}}return goal}
function splitDismiss(goal){if(goal)goal.split_dismissed=true;return goal}
function goalSplitCard(goal,handlers={}){
 let subs=Array.isArray(goal?.split_suggestion)?goal.split_suggestion:[];
 if(!subs.length||goal.split_dismissed===true)return null;
 let box=E('section');box.className='box';
 box.append(E('h3','Tu meta es muy amplia. Te conviene empezar por una parte:'));
 for(let sub of subs){let row=E('div');row.className='feedback-note';row.append(X('strong',sub),B('Crear esta meta',()=>handlers.create?.(sub)));box.append(row)}
 box.append(B('Seguir con la meta completa',()=>handlers.dismiss?.(),true));
 return box;
}
function topicHintCard(goal){
 let sess=goal.session||{},ret=sess.prereq_return;
 let nameOf=id=>(goal.nodes||[]).find(n=>n.id===id)?.name||'tema anterior';
 if(ret&&sess.node===ret.target_id){
  let origin=nameOf(ret.origin_node_id),box=block('Antes de seguir');
  box.append(X('p',settled(goal,ret.target_id)?`Ya tienes la base de «${nameOf(ret.target_id)}».`:`Cuando termines «${nameOf(ret.target_id)}», vuelve a «${origin}».`));
  box.append(B('Volver a '+origin,()=>{sess.prereq_return=null;focusTopic(goal,ret.origin_node_id);page='session';save();render()}));
  return;
 }
 let focus=sess.node?prereqHint(goal,sess.node):null;
 if(!focus)return;
 let box=block('Antes de seguir');
 if(focus.kind==='prerequisite')box.append(X('p',focus.text),B(focus.action,()=>{prereqHintTake(goal,focus.node_id,focus.prerequisite_id);focusTopic(goal,focus.prerequisite_id);page='session';save();render()}),B(focus.keep,()=>{prereqHintDismiss(goal,focus.node_id);save();render()},true));
 else box.append(B(focus.action,()=>{prereqHintTake(goal,focus.node_id,focus.node_id);goal.session.node=focus.node_id;let n=(goal.nodes||[]).find(x=>x.id===focus.node_id);if(n)directFull(goal,n);page='session';save();render()}),B(focus.keep,()=>{prereqHintDismiss(goal,focus.node_id);save();render()},true));
}
function entryCards(goal){
 let card=goalSplitCard(goal,{create:sub=>{entryPrefill={goal:sub,start_level:goal.start_level,start_known:goal.start_known};page='home';render()},dismiss:()=>{splitDismiss(goal);save();render()}});
 if(card)app.append(card);
 if(!startLevelOf(goal.start_level)){let box=E('p');box.className='feedback-note';box.append(B('Indicar desde dónde empiezo',()=>{let sel=startLevelSelect(),bx=E('div');bx.append(sel,B('Guardar nivel',()=>{let v=startLevelOf(sel.value);if(!v){note('Elige una opción.',true);return}goal.start_level=v;save();render()}));box.replaceChildren(bx)},true));app.append(box)}
}
// ===== prerequisite_review_v1: propone revisar un prerrequisito P tras >=2 fallos de aprendizaje de X (error_type=prerequisite). No crea evidencia ni toca aristas. =====
const PREREQ_REVIEW_VERSION='prerequisite_review_v1',PREREQ_REVIEW_MIN_FAILURES=2;
function prqTime(e){return Number(e?.timestamp??e?.at)||0}
// Intentos raíz de fallo de aprendizaje de X con error_type=prerequisite. Solo un acierto independiente en banda standard/challenge reinicia el conteo (practice_difficulty_v1: base no demuestra). Sustituidos por correcciones no cuentan; una corrección cuenta una vez (por su intento original).
function prqFailures(goal,id,cutoff=true){
 let all=(Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&!(e.profile_id&&goal.profile_id&&e.profile_id!==goal.profile_id)),
  byEv=new Map(all.filter(e=>e.evidence_id).map(e=>[e.evidence_id,e])),eff=effectiveEvidence(all).filter(e=>e.audit_only!==true&&e.evidence_scope!=='repair_episode'),
  when=e=>e.correction_of&&byEv.get(e.correction_of)?prqTime(byEv.get(e.correction_of)):prqTime(e),
  lastOk=cutoff?Math.max(0,...eff.filter(e=>e.is_independent===true&&eventBand(e)!=='base'&&resultStatus(e.result??e.status)==='CORRECT').map(when)):-1,seen=new Map();
 for(const e of eff){if(e.evidence_role!=='learning'||e.counts_as_learning_failure!==true||e.error_type!=='prerequisite'||!(when(e)>lastOk))continue;let root=e.original_attempt_id||e.attempt_id;if(root&&!seen.has(root))seen.set(root,when(e))}
 return [...seen].sort((a,b)=>a[1]-b[1]||String(a[0]).localeCompare(String(b[0]))).map(x=>x[0])
}
// P candidatos: solo prerrequisitos directos que YA existen como arista en el mapa de la misma meta y aún sin dominio. No se adivina P ni se crean aristas.
function prqCandidates(goal,id){let ids=new Set((goal.nodes||[]).map(n=>n.id)),n=(goal.nodes||[]).find(x=>x&&x.id===id);return n?[...new Set(n.prerequisites||[])].filter(p=>p!==id&&ids.has(p)&&!settled(goal,p)):[]}
function prqLedger(goal){let active=new Map();for(const e of Array.isArray(goal?.events)?goal.events:[]){if(!e||!e.proposal_id)continue;if(e.type==='PREREQUISITE_REVIEW')active.set(e.proposal_id,e);else if(e.type==='PREREQUISITE_REVIEW_REVOKED')active.delete(e.proposal_id)}return [...active.values()]}
function prerequisiteReviews(goal){let by=new Map((goal?.nodes||[]).map(n=>[n.id,n]));return prqLedger(goal).filter(e=>{let x=by.get(e.source_node_id),p=by.get(e.prerequisite_node_id);return x&&p&&(x.prerequisites||[]).includes(p.id)}).map(e=>({proposal_id:e.proposal_id,source:e.source_node_id,prerequisite:e.prerequisite_node_id,source_name:by.get(e.source_node_id).name,prerequisite_name:by.get(e.prerequisite_node_id).name,attempt_ids:Array.isArray(e.source_attempt_ids)?[...e.source_attempt_ids]:[],at:Number(e.at)||0,action:e.action==='unskip'?'unskip':'check',review_from_due:e.review_from_due??null,review_to_due:e.review_to_due??null}))}
function prqRevisited(goal,r){return (goal.events||[]).some(e=>e&&e.node_id===r.prerequisite&&['EVIDENCE','TEACHING_EXPOSURE','FEEDBACK_EXPOSURE'].includes(e.type)&&prqTime(e)>=r.at)}
// Orden del mapa: posición de X en goal.nodes y, dentro de X, posición de P en X.prerequisites (orden declarado). Nunca `at` ni proposal_id.
function prqMapOrder(goal,r){let nodes=goal.nodes||[],xi=nodes.findIndex(n=>n.id===r.source),x=nodes[xi];return [xi,x?(x.prerequisites||[]).indexOf(r.prerequisite):0]}
// Huérfana (arista borrada): P deja de ser alcanzable por relevant() o sus propios prerrequisitos no están listos => inerte, no se ofrece.
function prqOfferable(goal,r,reach){let p=(goal.nodes||[]).find(n=>n.id===r.prerequisite);return Boolean(p)&&reach.has(p.id)&&(p.prerequisites||[]).every(d=>readyToAdvance(goal,d))}
function prerequisiteReviewPending(goal){let reach=new Set(relevant(goal).map(n=>n.id));return prerequisiteReviews(goal).filter(r=>!prqRevisited(goal,r)&&!settled(goal,r.prerequisite)&&prqOfferable(goal,r,reach)).sort((a,b)=>{let A=prqMapOrder(goal,a),B=prqMapOrder(goal,b);return A[0]-B[0]||A[1]-B[1]})}
function prerequisiteReviewReason(r){return `Vamos a repasar «${r.prerequisite_name}» antes porque «${r.source_name}» depende de «${r.prerequisite_name}».`}
function prqOwnEvidence(goal,id){return effectiveEvidence((goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id)).some(e=>e.audit_only!==true&&e.evidence_role==='learning'&&e.evidence_scope!=='repair_episode')}
// Temas cuyo estado no debe verse «bloqueado» por la revisión: X (con evidencia propia) y sus dependientes transitivos.
function prqShadow(goal,reviews=prerequisiteReviews(goal)){let out=new Set(),deps={};for(const n of goal.nodes||[])for(const d of n.prerequisites||[])(deps[d]=deps[d]||[]).push(n.id);for(const r of reviews){if(!prqOwnEvidence(goal,r.source))continue;let q=[r.source];while(q.length){let id=q.pop();if(out.has(id))continue;out.add(id);q.push(...(deps[id]||[]))}}return out}
// Calcula y registra (sin node_id, sin evidencia) propuestas y revocaciones. Idempotente: se puede llamar tras cada intento.
function prerequisiteReviewSync(goal,at=now()){
 let out={issued:[],revoked:[]};if(!goal||!Array.isArray(goal.nodes))return out;goal.events=Array.isArray(goal.events)?goal.events:[];
 const live=e=>{let x=goal.nodes.find(n=>n.id===e.source_node_id),p=goal.nodes.find(n=>n.id===e.prerequisite_node_id);return Boolean(x&&p&&(x.prerequisites||[]).includes(p.id))};
 for(const e of prqLedger(goal)){if(!live(e))continue;let roots=prqFailures(goal,e.source_node_id,false),ids=Array.isArray(e.source_attempt_ids)?e.source_attempt_ids:[];if(ids.length>=PREREQ_REVIEW_MIN_FAILURES&&ids.every(a=>roots.includes(a)))continue;
  let pid=e.prerequisite_node_id,others=prqLedger(goal).filter(o=>o.proposal_id!==e.proposal_id&&o.prerequisite_node_id===pid&&live(o)),restored=false;
  if(!others.length){let rv=(goal.reviews||[]).find(r=>r&&r.id===pid),cands=[e,...goal.events.filter(o=>o&&o.type==='PREREQUISITE_REVIEW_REVOKED'&&o.prerequisite_node_id===pid&&o.restored===false).map(o=>goal.events.find(q=>q&&q.type==='PREREQUISITE_REVIEW'&&q.proposal_id===o.proposal_id)).filter(Boolean)].filter(c=>Number.isFinite(c.review_to_due)&&Number.isFinite(c.review_from_due)).sort((a,b)=>(Number(a.at)||0)-(Number(b.at)||0));
   for(const c of cands)if(rv&&rv.due===c.review_to_due){rv.due=c.review_from_due;restored=true;break}}
  goal.events.push({type:'PREREQUISITE_REVIEW_REVOKED',proposal_id:e.proposal_id,source_node_id:e.source_node_id,prerequisite_node_id:pid,source_attempt_ids:ids,reason:'correction',restored,at,policy_version:PREREQ_REVIEW_VERSION,creates_evidence:false});out.revoked.push(e.proposal_id)}
 let active=prqLedger(goal);
 for(const x of goal.nodes){
  let mine=active.filter(e=>e.source_node_id===x.id&&live(e));
  // Un P a la vez: mientras la propuesta vigente de X siga sin resolverse (P ni repasado ni con dominio) no se emite otra.
  if(mine.some(e=>!prqRevisited(goal,{prerequisite:e.prerequisite_node_id,at:Number(e.at)||0})&&!settled(goal,e.prerequisite_node_id)))continue;
  // Eventos nuevos: los fallos ya usados por propuestas vigentes de X no se reutilizan para proponer otro P.
  let used=new Set(active.filter(e=>e.source_node_id===x.id).flatMap(e=>Array.isArray(e.source_attempt_ids)?e.source_attempt_ids:[])),fails=prqFailures(goal,x.id).filter(a=>!used.has(a));if(fails.length<PREREQ_REVIEW_MIN_FAILURES)continue;let ids=fails.slice(0,PREREQ_REVIEW_MIN_FAILURES);
  let pid=prqCandidates(goal,x.id).find(c=>!active.some(e=>e.source_node_id===x.id&&e.prerequisite_node_id===c));if(!pid)continue;
  let base=`prq:${x.id}:${pid}:${ids.join('+')}`,prior=goal.events.filter(e=>e&&e.type==='PREREQUISITE_REVIEW'&&e.proposal_id&&e.proposal_id.startsWith(base)).length,skipped=placementSkipped(goal,pid),rv=(goal.reviews||[]).find(r=>r&&r.id===pid),from=null,to=null;
  if(skipped&&rv&&Number.isFinite(rv.due)&&rv.due>at){from=rv.due;to=at;rv.due=at}
  let ev={type:'PREREQUISITE_REVIEW',proposal_id:prior?base+':'+prior:base,source_node_id:x.id,prerequisite_node_id:pid,source_attempt_ids:ids,action:skipped?'unskip':'check',review_from_due:from,review_to_due:to,at,policy_version:PREREQ_REVIEW_VERSION,creates_evidence:false};
  goal.events.push(ev);active.push(ev);out.issued.push(ev.proposal_id)}
 return out
}
function placementPriorEvidence(goal){return (goal.nodes||[]).filter(n=>settled(goal,n.id)||(goal.events||[]).some(e=>e&&e.type==='EVIDENCE'&&e.node_id===n.id&&e.activity_kind!=='placement_multiple_choice'&&e.evidence_role!=='diagnostic')).map(n=>n.id)}
function placementPlaced(goal){const prior=new Set(placementPriorEvidence(goal));return (goal.nodes||[]).filter(n=>!prior.has(n.id)&&curriculumContinued(goal,n.id)).map(n=>n.id)}
function placementHasUnknown(goal){return placementPriorEvidence(goal).length+placementPlaced(goal).length<(goal.nodes||[]).length}
// Solo lo que se preguntó y se falló deja de estar saltado (un tema en duda porque falló otro sigue como estaba): vuelve a la ruta y se retira el repaso que dejó programado el salto si nunca se usó.
const PLACEMENT_REVOKES=new Set(['gap','misconception','fragile']);
function revokePlacementSkips(goal,st,at){const out=[];for(const n of placementScope(goal)){if(!PLACEMENT_REVOKES.has(st[n.id])||!standingSkip(goal,n.id)||settled(goal,n.id))continue;revokeSkip(goal,n.id,st[n.id],at);out.push(n.id)}return out}
function revokeSkip(goal,id,status,at){goal.events.push({type:'PLACEMENT_SKIP_REVOKED',node_id:id,status,at,policy_version:PLACEMENT_VERSION});goal.reviews=(goal.reviews||[]).filter(r=>!(r&&r.id===id&&r.step===0&&!(r.history||[]).length&&!r.origin_attempt_id))}
// Pruebas terminadas antes de este cambio: lo fallado solo consta en su resumen, que la prueba nueva reemplaza. Se deja escrito antes.
function keepOldFailures(goal){const old=goal.placement;if(old?.status!=='done')return;for(const n of goal.nodes||[]){const s=old.summary?.[n.id];if((s==='gap'||s==='misconception')&&standingSkip(goal,n.id)&&!curriculumContinued(goal,n.id)&&!settled(goal,n.id))revokeSkip(goal,n.id,s,Date.now())}}
function startPlacement(goal,areaId=null){goal.events=Array.isArray(goal.events)?goal.events:[];keepOldFailures(goal);goal.placement={version:PLACEMENT_VERSION,status:'active',...(areaId?{area_id:areaId,...(goal.placement?.status==='declined'||goal.placement?.from_start?{from_start:true}:{})}:{}),started_at:Date.now(),answers:[],items:{},evidenced_nodes:placementPriorEvidence(goal),placed_nodes:placementPlaced(goal),productions:[]};goal.placement.production=placementProductionPlan(goal);goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'PLACEMENT_STARTED',...(areaId?{area_id:areaId}:{}),at:Date.now(),policy_version:PLACEMENT_VERSION});save();return goal.placement}
function declinePlacement(goal){goal.placement={...(goal.placement||{}),version:PLACEMENT_VERSION,status:'declined',finished_at:Date.now()};save();page='session';render()}
function placementContract(item){return normalizeActivityContract({activity_id:'activity-'+item.item_id,node_id:item.node_id,stage:'DIAGNOSTIC',kind:'placement_multiple_choice',observable_dimensions:['conceptual'],supports_independence:false,supports_transfer:false,role:'placement_probe',question_prompt:item.prompt,question_reference:''})}
function applyPlacementAnswer(goal,item,result,attemptId,selected,confidence,reasoning=''){let p=goal.placement;if(!p||p.status!=='active')throw policyError('PLACEMENT_INACTIVE','El diagnóstico ya no está activo.');if(!result||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id||result.node_id!==item.node_id)throw policyError('INVALID_PLACEMENT_RESULT','La corrección del diagnóstico no corresponde a la pregunta.');if(p.answers.some(a=>a.attempt_id===attemptId))return false;let conf=selected===null?null:normalizeLearnerConfidence(confidence),text=selected===null?'No sé':((item.options||[]).find(o=>o.id===selected)?.text||String(selected));record(goal,item.node_id,'DIAGNOSTIC',text,{status:result.status,error_type:result.error_type||'none',feedback:String(result.explanation||''),hint:'',evaluator_version:result.evaluator_version||'placement-key-v1',_learner_confidence:conf,_reasoning:reasoning},0,placementContract(item),attemptId);p.answers.push({attempt_id:attemptId,item_id:item.item_id,node_id:item.node_id,status:result.status,learner_confidence:conf,at:Date.now()});if(p.items&&p.items[item.item_id])p.items[item.item_id].used=true;save();return true}
function placementProductionContract(item){return normalizeActivityContract({activity_id:'activity-'+item.item_id,node_id:item.node_id,stage:'DIAGNOSTIC',kind:PLACEMENT_PRODUCTION_KIND,observable_dimensions:['conceptual'],supports_independence:false,supports_transfer:false,role:'placement_production',question_prompt:item.prompt,question_reference:''})}
function applyPlacementProduction(goal,item,result,attemptId,text){let p=goal.placement;if(!p||p.status!=='active')throw policyError('PLACEMENT_INACTIVE','El diagnóstico ya no está activo.');if(!result||!['CORRECT','PARTIAL','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id||result.node_id!==item.node_id)throw policyError('INVALID_PLACEMENT_RESULT','La calificación no corresponde a la pregunta abierta.');if(placementProductions(goal).some(x=>x&&(x.attempt_id===attemptId||x.item_id===item.item_id)))return false;if(!placementProductionState(goal,item.node_id).demanded)throw policyError('PRODUCTION_WITHOUT_CHOICE','La producción solo se pide tras un acierto de opción múltiple en un tema clave.');let prepared=prepareRecord(goal,item.node_id,'DIAGNOSTIC',text,{status:result.status,error_type:result.error_type||'none',feedback:String(result.feedback||''),hint:'',evaluator_version:result.evaluator_version||'placement-production-judge-v1',judge_model:result.judge_model},0,placementProductionContract(item),attemptId);goalTransaction(goal,()=>{let q=goal.placement;q.productions=Array.isArray(q.productions)?q.productions:[];q.productions.push({attempt_id:attemptId,item_id:item.item_id,node_id:item.node_id,status:result.status,at:Date.now()});if(q.production&&q.production.items&&q.production.items[item.item_id])q.production.items[item.item_id].used=true;commitRecord(goal,item.node_id,prepared)});return true}
function applyPlacementProductionUnavailable(goal,item,attemptId,reason){let p=goal.placement;if(!p||p.status!=='active')return false;p.productions=Array.isArray(p.productions)?p.productions:[];if(p.productions.some(x=>x&&(x.attempt_id===attemptId||x.item_id===item.item_id)))return false;p.productions.push({attempt_id:attemptId,item_id:item.item_id,node_id:item.node_id,status:'UNAVAILABLE',reason:String(reason||'error').slice(0,40),at:Date.now()});if(p.production&&p.production.items&&p.production.items[item.item_id])p.production.items[item.item_id].used=true;save();return true}
function placementProductionReason(error){let m=String(error&&error.message||error||'');return /Límite local/.test(m)?'quota':/calificador/i.test(m)?'judge':'error'}
function skipPlacementProductions(goal){let p=goal.placement,pr=p&&p.production;if(!p||p.status!=='active'||!pr||pr.status==='skipped')return false;pr.declined_node_ids=[...new Set([...(Array.isArray(pr.declined_node_ids)?pr.declined_node_ids:[]),...(Array.isArray(pr.node_ids)?pr.node_ids:[]).filter(id=>placementProductionState(goal,id).pending)])];pr.status='skipped';goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'PLACEMENT_PRODUCTION_SKIPPED',at:Date.now(),policy_version:PLACEMENT_PRODUCTION_VERSION});save();return true}
async function fetchPlacementProduction(goal){let p=goal.placement,pr=p.production;pr.status='requested';pr.requested_at=Date.now();save();try{let res=await api('/api/placement/production/items',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,goal:goal.goal,nodes:goal.nodes.map(n=>({id:n.id,name:n.name,outcome:n.outcome,prerequisites:n.prerequisites||[]})),node_ids:pr.node_ids.slice(0,PLACEMENT_PRODUCTION_MAX),diagnostic:String(p.started_at||'')});pr.items=pr.items||{};for(let item of res.items||[])if(item&&item.item_id&&pr.node_ids.includes(item.node_id)&&!Object.values(pr.items).some(x=>x.node_id===item.node_id))pr.items[item.item_id]={item_id:item.item_id,node_id:item.node_id,prompt:String(item.prompt||''),used:false,...(res.content_check?{content_check:res.content_check}:{})};pr.status=Object.keys(pr.items).length?'ready':'unavailable';if(pr.status==='unavailable')pr.error='error'}catch(e){pr.status='unavailable';pr.error=placementProductionReason(e)}save()}
function placementPendingProduction(goal){let p=goal.placement,pr=p&&p.production;if(!p||p.status!=='active'||!pr||pr.status==='skipped'||pr.status==='none'||pr.status==='unavailable'||!Array.isArray(pr.node_ids))return null;let pending=pr.node_ids.filter(id=>placementProductionState(goal,id).pending);if(pr.status==='ready')return pending.find(id=>Object.values(pr.items||{}).some(x=>x.node_id===id&&!x.used))||null;return pending[0]||null}
async function ensurePlacementProduction(goal,nodeId,fetcher=fetchPlacementProduction){let pr=goal.placement.production;if(pr.status==='planned'){let ran=await task('Preparando una pregunta abierta…',()=>fetcher(goal));if(!ran)return 'busy'}if(pr.status==='requested'){pr.status='unavailable';pr.error='error';save()}if(pr.status!=='ready')return null;return Object.values(pr.items||{}).find(x=>x.node_id===nodeId&&!x.used)||null}
function renderPlacementProductionItem(box,goal,item){let attemptId=newId('attempt'),answer=E('textarea'),feedback=E('div'),done=false,controls=[];answer.placeholder='Explícalo con tus palabras (2 a 4 frases).';uncheckedNote(box,item.content_check);box.append(E('small','Acertaste la opción múltiple. Para confirmar que no fue suerte, explícalo ahora con tus palabras. Esto solo decide por dónde empezar; no cuenta como dominio.'));let promptEl=X('h3',item.prompt);promptEl.className='item-prompt';box.append(promptEl);let lock=()=>{for(let c of controls)c.disabled=true;answer.disabled=true},verdict=(cls,head,body)=>{let v=E('div');v.className='verdict '+cls;v.append(E('p',head),X('p',body));return v},send=B('Enviar mi respuesta',answerTap('Calificando tu respuesta…',async()=>{if(done)return;let text=String(answer.value||'').trim();if(!text)throw Error('Escribe tu respuesta o elige seguir solo con opción múltiple.');let result,call=()=>api('/api/placement/production/answer',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:item.item_id,attempt_id:attemptId,answer:text.slice(0,1200)});try{try{result=await call()}catch(e){if(!/tardó demasiado|No se pudo contactar/.test(String(e&&e.message||'')))throw e;result=await call()}}catch(e){done=true;applyPlacementProductionUnavailable(goal,item,attemptId,placementProductionReason(e));lock();feedback.replaceChildren(verdict('unknown','No pude calificar tu respuesta ahora.','El tema queda por confirmar y el diagnóstico sigue.'),B('Siguiente',()=>render()));return}applyPlacementProduction(goal,item,result,attemptId,text);done=true;lock();feedback.replaceChildren(verdict(result.status==='CORRECT'?'good':result.status==='UNKNOWN'?'unknown':'bad',result.status==='CORRECT'?'Lo explicaste bien.':result.status==='UNKNOWN'?'Todavía no se puede confirmar.':'Aún falta afinar esta idea.',String(result.feedback||'')),B('Siguiente',()=>render()))})),skip=B('Seguir solo con opción múltiple',()=>{skipPlacementProductions(goal);render()},true);controls.push(send,skip);box.append(answer,send,skip,feedback);return {attemptId,send,skip,answer}}
function placementStartNode(goal){let st=placementStatuses(goal),first=list=>list.find(n=>!PLACEMENT_SKIPPABLE.has(st[n.id])&&st[n.id]!=='evidenced'&&st[n.id]!=='placed'&&!readyToAdvance(goal,n.id));return (placementArea(goal)&&first(placementScope(goal)))||first(relevant(goal))||null}
function schedulePlacementReviews(goal,skipped){goal.reviews=Array.isArray(goal.reviews)?goal.reviews:[];skipped.forEach((id,i)=>{if(goal.reviews.some(x=>x&&x.id===id))return;let r=schedule(goal,id,null,null);if(r.step===0&&!r.history.length){r.due=now()+DAY*(1+(i%5));goal.events.push({type:'PLACEMENT_REVIEW_SCHEDULED',node_id:id,due:r.due,at:now()})}})}
function finishPlacement(goal,reason='resolved',navigate=true){let p=goal.placement;if(!p||p.status!=='active')return null;p.placed_nodes=p.placed_nodes||placementPlaced(goal);let st=placementStatuses(goal),at=Date.now(),skipped=[];for(const id of p.placed_nodes)if(st[id]==='conflict')st[id]='placed';let revoked=revokePlacementSkips(goal,st,at);for(let n of goal.nodes){if(PLACEMENT_SKIPPABLE.has(st[n.id])&&!settled(goal,n.id)){goal.events.push({type:'PLACEMENT_SKIP',node_id:n.id,basis:st[n.id]==='held'?'probed':'inferred',at,policy_version:PLACEMENT_VERSION});skipped.push(n.id)}}p.status='done';p.finished_at=at;p.reason=reason;p.summary=st;p.skipped=skipped;goal.events.push({type:'PLACEMENT_FINISHED',at,reason,skipped,revoked,policy_version:PLACEMENT_VERSION});schedulePlacementReviews(goal,skipped);let start=placementStartNode(goal);goal.session.mode='DIAGNOSTIC';goal.session.node=null;goal.session.stack=[];if(navigate)p.summary_pending=true;save();if(navigate){page='session';render()}return {start:start?.id||null,skipped,statuses:st}}
function continueAfterPlacement(goal){let p=goal.placement;if(p)p.summary_pending=false;let start=placementStartNode(goal);save();if(start)startPlacementDay(goal,start.id);else{page='dashboard';render()}}
function placementSummary(goal){let st=goal.placement?.summary||{},scope=placementScope(goal),ids=new Set(scope.map(n=>n.id)),area=Boolean(placementArea(goal)),pick=f=>goal.nodes.filter(n=>f(st[n.id])&&(!area||ids.has(n.id)||((st[n.id]==='inferred_held'||st[n.id]==='held')&&(goal.placement?.skipped||[]).includes(n.id))));return {answered:(goal.placement?.answers||[]).length,held:pick(x=>x==='held'),inferred:pick(x=>x==='inferred_held'),learn:pick(x=>['gap','misconception','inferred_gap','fragile','conflict','unprobed'].includes(x)),unconfirmed:goal.nodes.filter(n=>st[n.id]!=='placed'&&placementProductionBlocked(goal,n.id)),evidenced:pick(x=>x==='evidenced'),placed:pick(x=>x==='placed')}}
function placementSummaryView(goal){app.replaceChildren();nav();let sum=placementSummary(goal),start=placementStartNode(goal),b=block('Resultado del diagnóstico · '+(placementArea(goal)?.name||goal.goal),'activity-panel'),list=xs=>xs.map(n=>n.name).join(', ');b.append(E('p',`Respondiste ${sum.answered} pregunta(s). Esto decide por dónde empezar; no cuenta como dominio: lo comprobaremos con práctica y repasos.`));if(sum.held.length)b.append(E('p','Respondiste bien: '+list(sum.held)+'.'));if(sum.inferred.length)b.append(E('p','Probablemente ya lo sabes (deducido, no preguntado): '+list(sum.inferred)+'.'));if(sum.placed.length)b.append(E('p','Ya los habías saltado y siguen fuera de la ruta (no los volví a preguntar): '+list(sum.placed)+'.'));if(sum.unconfirmed.length)b.append(E('p','Acertaste la opción múltiple pero aún no lo confirmaste explicándolo: '+list(sum.unconfirmed)+'. Lo reforzaremos antes de darlo por sabido.'));if(sum.learn.length)b.append(E('p','Vamos a reforzar o aprender: '+list(sum.learn)+'.'));b.append(B(start?`Empezar por «${start.name}»`:'Ver el mapa',()=>continueAfterPlacement(goal)))}
function confidenceSelect(){let select=E('select');for(let [v,t] of [['','¿Qué tan seguro estás? (sin indicar)'],['10','10 % · casi adivinando'],['30','30 %'],['50','50 % · moneda al aire'],['70','70 %'],['90','90 %'],['100','100 % · seguro']]){let o=E('option',t);o.value=v;select.append(o)}return select}
// Lote 1b2 (D4): el título ya dice si acertaste; la opción correcta queda señalada en la pantalla y en el aria del veredicto.
const placementDrafts={};
function placementFeedbackText(result,confidence){if(result.status==='CORRECT')return Number.isFinite(confidence)&&confidence<PLACEMENT_HELD_CONFIDENCE?'Lo marcaste con poca seguridad: lo confirmaremos más adelante.':'';if(result.status==='UNKNOWN')return 'Gracias por decirlo. Lo construiremos desde aquí.';return Number.isFinite(confidence)&&confidence>=PLACEMENT_HELD_CONFIDENCE?'Estabas bastante seguro, así que vale la pena revisar esta idea con calma.':''}
async function fetchPlacementItems(goal,first){let p=goal.placement,st=placementStatuses(goal),order=placementScope(goal).map(n=>n.id),has=id=>Object.values(p.items||{}).some(x=>x.node_id===id&&!x.used),candidates=[first,...order.slice().reverse().filter(id=>id!==first&&['unprobed','conflict','fragile'].includes(st[id]))].filter(id=>!has(id)).slice(0,PLACEMENT_BATCH),avoid=Object.values(p.items||{}).filter(x=>candidates.includes(x.node_id)).map(x=>x.prompt).slice(0,20);let res=await api('/api/placement/items',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,goal:goal.goal,nodes:goal.nodes.map(n=>({id:n.id,name:n.name,outcome:n.outcome,prerequisites:n.prerequisites||[]})),node_ids:candidates,avoid_prompts:avoid});p.items=p.items||{};for(let item of res.items||[])if(item&&item.item_id&&goal.nodes.some(n=>n.id===item.node_id))p.items[item.item_id]={item_id:item.item_id,node_id:item.node_id,prompt:String(item.prompt||''),options:(item.options||[]).map(o=>({id:String(o.id),text:String(o.text)})),used:false,...(res.content_check?{content_check:res.content_check}:{})};save()}
function markPlacementReported(goal,itemId){let it=goal.placement?.items?.[itemId];if(!it)return false;it.used=true;it.reported=true;save();return true}
function renderPlacementItem(box,goal,item,opts={}){let route=opts.route||'/api/placement/answer',apply=opts.apply||applyPlacementAnswer,attemptId=newId('attempt'),selected=null,choices=E('div'),chosen=E('p',''),reasoning=E('textarea'),confidence=confidenceSelect(),feedback=E('div'),buttons=[],more=E('details');reasoning.placeholder='Opcional: piensa en voz alta. ¿Cómo lo razonaste?';more.className='think-aloud';more.append(E('summary','Piensa en voz alta · ¿Qué tan seguro estás?'),reasoning,confidence);let promptEl=X('h3',item.prompt);promptEl.className='item-prompt';promptEl.tabIndex=-1;box.append(promptEl);studyFocusActivity('item:'+item.item_id,promptEl);for(let o of item.options){let button=B('',()=>{selected=o.id;placementDrafts[item.item_id]={...(placementDrafts[item.item_id]||{}),selected:o.id};chosen.textContent='Elegiste: '+o.id;for(let x of buttons){x.className='option-card'+(x===button?' is-selected':'');x.setAttribute?.('aria-pressed',x===button?'true':'false')}},true);richInto(button,`${o.id}) ${o.text}`);button.className='option-card';button.setAttribute?.('aria-pressed','false');buttons.push(button);choices.append(button)}let send=answerGate(()=>[...buttons,submit,dontKnow],'',async choice=>{if(choice!==null&&!choice)throw Error('Elige una opción o «No sé».');let conf=choice===null?null:normalizeLearnerConfidence(confidence.value),why=String(reasoning.value||'').trim().slice(0,1200),result;for(let b of [...buttons,submit,dontKnow])b.disabled=true;feedback.replaceChildren(E('p','Corrigiendo tu respuesta…'));try{result=await api(route,{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:item.item_id,attempt_id:attemptId,selected_option_id:choice,learner_confidence:conf,reasoning:why})}catch(e){if(/ITEM_EXCLUDED/.test(String(e?.message||''))){markPlacementReported(goal,item.item_id);render();note('Esa pregunta fue reportada; te muestro otra.');return}for(let b of [...buttons,submit,dontKnow])b.disabled=false;feedback.replaceChildren();throw e}reasoning.disabled=true;confidence.disabled=true;submit.hidden=true;dontKnow.hidden=true;chosen.hidden=true;more.hidden=true;delete placementDrafts[item.item_id];apply(goal,item,result,attemptId,choice,conf,why);markOptionResult(buttons,item.options,choice,result);let extra=opts.after?opts.after({goal,item,result,attemptId,done:()=>render()}):null;let verdict=verdictPanel({status:result.status,feedback:[placementFeedbackText(result,conf),String(result.explanation||'')].filter(Boolean).join(' ')});verdict.setAttribute?.('aria-label','Respuesta correcta: '+result.correct_option_id);feedback.replaceChildren(verdict,...(result.selected_misconception?[X('p','La opción que elegiste suele venir de esta idea: '+result.selected_misconception)]:[]),extra||B('Siguiente',()=>render()));scrollResultIntoView(feedback)}),submit=B('Responder',()=>send(selected)),dontKnow=B('No sé',()=>send(null),true);const dr=placementDrafts[item.item_id];if(dr&&(dr.reasoning||dr.confidence))more.open=true;if(dr){if(dr.selected!==undefined&&dr.selected!==null){selected=dr.selected;buttons.forEach((x,i)=>{const mine=item.options[i]?.id===selected;x.className='option-card'+(mine?' is-selected':'');x.setAttribute?.('aria-pressed',mine?'true':'false')});chosen.textContent='Elegiste: '+selected}reasoning.value=dr.reasoning||'';if(dr.confidence!==undefined)confidence.value=dr.confidence}
 reasoning.oninput=()=>{placementDrafts[item.item_id]={...(placementDrafts[item.item_id]||{}),reasoning:reasoning.value}};confidence.onchange=()=>{placementDrafts[item.item_id]={...(placementDrafts[item.item_id]||{}),confidence:confidence.value}};
 box.append(choices,chosen,more,submit,dontKnow,feedback);if(!opts.route)reportButton(box,goal,item.node_id,'placement',item.prompt,()=>{markPlacementReported(goal,item.item_id);render()},item.item_id);return {attemptId,submit,dontKnow,choices}}
async function ensurePlacementItem(goal,next,fetcher=fetchPlacementItems){let pick=()=>Object.values(goal.placement?.items||{}).find(x=>x.node_id===next&&!x.used),item=pick();for(let i=0;!item&&i<2;i++){let ran=await task(i?'Reintentando la pregunta de diagnóstico…':'Preparando preguntas de diagnóstico…',()=>fetcher(goal,next));if(!ran)return 'busy';item=pick()}return item}
// Antes de empezar el diagnóstico la pantalla es normal (con barra); durante las preguntas es de estudio.
function offeredBlock(goal){app.replaceChildren();nav();return block('Diagnóstico · '+goal.goal,'activity-panel')}
async function placementSession(goal){let p=goal.placement,b=p.status==='offered'?offeredBlock(goal):studyBlock(goal,placementTitle(goal),{node_id:null,kind:'diagnostic',excerpt:goal.goal});if(p.status==='offered'){b.append(E('p','Antes de enseñarte, veamos qué ya sabes para no repetir lo que dominas y empezar justo donde lo necesitas. Haré las preguntas que hagan falta y cada una se corrige al momento. «No sé» es una respuesta válida y útil.'),E('small','Lo que aciertes aquí solo decide por dónde empezar: no cuenta como dominio; lo comprobaremos al practicar.'),B('Hacer el diagnóstico (recomendado) · unos 5 minutos',()=>{startPlacement(goal);render()}),B('Empezar desde el principio · unos 5 minutos',()=>declinePlacement(goal),true));return}{let prodNode=placementPendingProduction(goal);if(prodNode){let it=await ensurePlacementProduction(goal,prodNode);if(it==='busy'){markViewPending(goal);b.append(E('p','Hay otra acción en curso; la pregunta abierta se prepara en cuanto termine.'));return}if(it){b.append(X('p',`Confirmación abierta · ${(goal.nodes.find(n=>n.id===prodNode)||{}).name||prodNode}`));renderPlacementProductionItem(b,goal,it);b.append(B('Empezar a aprender ya',()=>finishPlacement(goal,'learner_stopped'),true));return}}}let next=nextPlacementNode(goal),answered=(p.answers||[]).length;if(!next||answered>=placementLimit(goal)){finishPlacement(goal,next?'limit':'resolved');return}let st=placementStatuses(goal),scope=placementScope(goal),located=scope.filter(n=>!['unprobed','conflict'].includes(st[n.id])).length;b.append(E('p',`Pregunta ${answered+1} · temas ubicados ${located}/${scope.length}`));let pick=()=>Object.values(p.items||{}).find(x=>x.node_id===next&&!x.used),item=pick();if(!item)item=await ensurePlacementItem(goal,next);if(item==='busy'){markViewPending(goal);b.append(E('p','Hay otra acción en curso; la pregunta se prepara en cuanto termine.'));return}if(!item){b.append(E('p','No pude preparar una pregunta para este tema. Puede ser un fallo pasajero o un límite de uso del modelo; espera un momento y reintenta.'),B('Reintentar',()=>render()))}else{uncheckedNote(b,item.content_check);renderPlacementItem(b,goal,item)}if(answered>=3||p.area_id)b.append(B(p.area_id&&answered<3?'Dejar la comprobación':'Empezar a aprender ya',()=>finishPlacement(goal,'learner_stopped'),true))}
// domain_profiles_v1 (cliente): tipo de tema por meta. Solo cambia la pauta que se envía al servidor y el aviso de
// lo que la app no puede comprobar. No toca evidencia, cobertura, placementStatuses, lecciones ni calendario.
const DOMAIN_VERSION='domain_profiles_v1';
const DOMAIN_ROUTES=Object.freeze(['/api/lesson','/api/lesson/steps','/api/micro/start','/api/lesson/worked','/api/practice/discriminate','/api/practice/produce','/api/map/expand']);
const DOMAIN_PROFILES=Object.freeze([{id:'math',label:'Matemáticas e ideas abstractas'},{id:'science',label:'Física y ciencias'},{id:'engineering',label:'Ingeniería y procesos'},{id:'code',label:'Programación'},{id:'language',label:'Idiomas'},{id:'motor',label:'Instrumentos, oficios y habilidades manuales'},{id:'conceptual',label:'Humanidades, negocios y habilidades blandas'},{id:'general',label:'General'}]);
const DOMAIN_LABELS=Object.freeze(Object.fromEntries(DOMAIN_PROFILES.map(p=>[p.id,p.label])));
const DOMAIN_VERIFY_TEXT=Object.freeze({motor:'la ejecución física',language:'la escucha, el habla y la pronunciación',conceptual:'la conducta en situaciones reales'});
function domainValid(v){return typeof v==='string'&&Object.prototype.hasOwnProperty.call(DOMAIN_LABELS,v)}
function domainProfileOf(goal){return domainValid(goal?.domain_profile)?goal.domain_profile:'general'}
function domainSecondaryOf(v,principal){return typeof v==='string'&&v!==''&&v!=='general'&&v!==principal&&domainValid(v)?v:null}
// Campos guardados al crear la meta desde la respuesta de /api/map. Valores no válidos caen a general / nulo.
function domainFieldsFromMap(d){let p=domainValid(d?.domain_profile)?d.domain_profile:'general';return {domain_profile:p,domain_secondary:domainSecondaryOf(d?.domain_secondary,p)}}
// Registro nuevo de meta: los campos de dominio salen de la respuesta de /api/map (creación única, no un cambio).
function goalRecordFromMap(d,base){return {...base,...domainFieldsFromMap(d)}}
// Añade el perfil solo a las rutas de enseñanza y práctica de una meta con perfil guardado (meta antigua: sin campo).
function withDomainProfile(route,body,goals=[]){if(!DOMAIN_ROUTES.includes(route)||!body||typeof body!=='object'||body.domain_profile!==undefined)return body;let goal=(goals||[]).find(g=>g&&body.goal_id&&g.id===body.goal_id)||(goals||[]).find(g=>g&&g.goal===body.goal);if(!goal||!domainValid(goal.domain_profile))return body;return {...body,domain_profile:goal.domain_profile}}
// Cambio de tipo de tema: evento sin evidencia. Un valor fuera de la lista se rechaza y no cambia nada.
function setDomainProfile(goal,profile,source='learner',at=now()){if(!domainValid(profile))throw Error('Perfil de tema no válido.');goal.domain_profile=profile;goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'DOMAIN_PROFILE_SET',version:DOMAIN_VERSION,profile,source:source==='model'?'model':'learner',creates_evidence:false,at});return goal}
function domainVerifyNotice(profile){let t=DOMAIN_VERIFY_TEXT[profile];return t?`La app no puede comprobar: ${t}. Esto se queda como autoevaluación.`:''}
// Tarjeta del tipo de tema. El botón «Cambiar» aplica setDomainProfile a esta meta y llama handlers.changed(goal).
function domainCard(goal,handlers={}){let p=domainProfileOf(goal);let box=E('section');box.className='box';box.append(E('p',`Tipo de tema: ${DOMAIN_LABELS[p]}`));let notice=domainVerifyNotice(p);if(notice)box.append(E('small',notice));let sel=E('select');for(let o of DOMAIN_PROFILES){let opt=E('option',o.label);opt.value=o.id;if(o.id===p)opt.selected=true;sel.append(opt)}let change=B('Cambiar tipo de tema',()=>{setDomainProfile(goal,sel.value,'learner');handlers.changed?.(goal)},true);change.disabled=true;sel.onchange=()=>{change.disabled=sel.value===p};box.append(sel,change);return box}
const STEP_VERSION='step_lessons_v1',STEP_MAX_REPAIRS=2;
function stepsReady(lesson){return Boolean(lesson&&Array.isArray(lesson.steps)&&lesson.steps.length>=2&&lesson.steps.every(x=>x&&x.step_id&&x.predict&&x.body&&x.check&&x.check.item_id))}
function stepLessonKey(lesson){return stepsReady(lesson)?lesson.steps.map(x=>x.check.item_id).join('|'):null}
function stepState(goal,id){let s=goal.session,key=stepLessonKey(goal.lessons?.[id]);if(!s.step||s.step.version!==STEP_VERSION||s.step.node_id!==id||s.step.lesson_key!==key)s.step={version:STEP_VERSION,node_id:id,lesson_key:key,index:0,stage:'predict',misses:0,repair:null,unresolved:[],misconceptions:[]};return s.step}
function currentStep(goal,id){let l=goal.lessons?.[id],st=stepState(goal,id);return stepsReady(l)?l.steps[st.index]||null:null}
function stepFinished(goal,id){let l=goal.lessons?.[id],st=stepState(goal,id);return stepsReady(l)&&st.index>=l.steps.length}
function activeStepCheck(goal,id){let st=stepState(goal,id);return st.repair?.check||currentStep(goal,id)?.check||null}
function stepPush(goal,event){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({...event,at:Date.now(),policy_version:STEP_VERSION})}
function stepAdvance(goal,id){let st=stepState(goal,id);st.index+=1;st.stage=stepFinished(goal,id)?'done':'predict';st.misses=0;st.repair=null}
function submitStepPrediction(goal,id,text,confidence=null){let st=stepState(goal,id),step=currentStep(goal,id);if(!step||st.stage!=='predict')throw policyError('STALE_STEP','Este paso ya no está activo.');let guess=String(text||'').trim().slice(0,600);stepPush(goal,{type:'PREDICTION',node_id:id,step_id:step.step_id,text:guess,dont_know:guess==='',learner_confidence:guess===''?null:normalizeLearnerConfidence(confidence)});noteTeachingExposure(goal,id,Date.now());st.stage='teach';save();return true}
function openStepCheck(goal,id){let st=stepState(goal,id);if(st.stage!=='teach')throw policyError('STALE_STEP','Este paso ya no está activo.');st.stage='check';save();return true}
function applyStepCheck(goal,id,item,result,attemptId,selected,confidence,reasoning=''){if((goal.events||[]).some(e=>e&&e.type==='STEP_CHECK'&&e.attempt_id===attemptId))return false;let st=stepState(goal,id),step=currentStep(goal,id),expected=activeStepCheck(goal,id);if(!step||st.stage!=='check'||!expected||expected.item_id!==item.item_id)throw policyError('STALE_STEP','Esta comprobación ya no está activa.');if(!result||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id||result.node_id!==id)throw policyError('INVALID_STEP_RESULT','La corrección no corresponde a la comprobación.');let conf=selected===null?null:normalizeLearnerConfidence(confidence);markReviewExposure(goal,id,now());stepPush(goal,{type:'STEP_CHECK',node_id:id,step_id:step.step_id,item_id:item.item_id,attempt_id:attemptId,status:result.status,learner_confidence:conf,calibration_signal:calibrationSignal(result.status,conf),reasoning_text:String(reasoning||'').trim().slice(0,1200),repair:Boolean(st.repair),misses_before:st.misses});if(result.status==='CORRECT'){stepAdvance(goal,id);save();return true}st.misses+=1;st.misconceptions.push(String(result.selected_misconception||'').slice(0,300));st.last_attempt_id=attemptId;st.last_item_id=item.item_id;if(st.misses>STEP_MAX_REPAIRS){markStepUnresolved(goal,id,'max_repairs');return true}st.stage='repair';save();return true}
function markStepUnresolved(goal,id,reason){let st=stepState(goal,id),step=currentStep(goal,id);if(!step)return false;st.unresolved.push(step.step_id);stepPush(goal,{type:'STEP_UNRESOLVED',node_id:id,step_id:step.step_id,reason,misconceptions:st.misconceptions.filter(Boolean)});st.misconceptions=[];stepAdvance(goal,id);save();return true}
function applyStepRepair(goal,id,repair){let st=stepState(goal,id);if(st.stage!=='repair')throw policyError('STALE_STEP','Este paso ya no necesita reparación.');if(!repair||!String(repair.body||'').trim()||!repair.check||!repair.check.item_id)throw policyError('INVALID_STEP_REPAIR','La reparación está incompleta.');st.repair={body:String(repair.body),check:repair.check};st.stage='teach';noteTeachingExposure(goal,id,Date.now());save();return true}
function finishStepLesson(goal,id){if(!stepFinished(goal,id))throw policyError('STEPS_PENDING','Faltan pasos por completar.');dailyStepsDone(goal);let s=goal.session;s.mode='COMPREHENSION';state(goal,id).level=Math.max(1,state(goal,id).level);s.step=null;save();extractLessonGraph(goal,id);render();return true}
// worked_examples_v1 (L4a): inversión por pericia. teachingSupport es pura; freezeTeachingSupport fija la decisión por lección.
// «lean» solo salta la lección por pasos y los ejemplos con huecos. Ninguna función de este bloque crea EVIDENCE ni exposición.
const WEX_VERSION='worked_examples_v1';
// Primera creación de la lección del tema: sobrevive a regeneraciones porque el evento TEACHING_SUPPORT la conserva.
function teachingFirstCreated(goal,id,l){const starts=[...(Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&e.type==='TEACHING_SUPPORT'&&e.node_id===id&&Number.isFinite(e.lesson_created_at)).map(e=>e.lesson_created_at),...[l?.first_created_at,l?.created_at].filter(Number.isFinite)];return starts.length?Math.min(...starts):null}
// Ventana del fallo posterior: desde la primera creación del tema o desde el último acierto, lo que proteja más.
function failureWindowStart(goal,id,l){const first=teachingFirstCreated(goal,id,l),correct=(Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&resultStatus(e.result??e.status)==='CORRECT').map(e=>Number(e.at)).filter(Number.isFinite),starts=[first,...(correct.length?[Math.max(...correct)]:[])].filter(Number.isFinite);return starts.length?Math.min(...starts):0}
// Un único TEACHING_SUPPORT por lección (clave: created_at); si ya existe, se actualiza su decisión y motivos.
function upsertTeachingSupport(goal,id,l,support,reasons){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 const key=Number.isFinite(l?.created_at)?l.created_at:null,found=goal.events.filter(e=>e&&e.type==='TEACHING_SUPPORT'&&e.node_id===id&&(e.lesson_created_at??null)===key).pop();
 if(found){found.support=support;found.reasons=[...reasons];found.updated_at=now();return found}
 const ev={type:'TEACHING_SUPPORT',version:WEX_VERSION,node_id:id,lesson_created_at:key,support,reasons:[...reasons],creates_evidence:false,at:now(),policy_version:WEX_VERSION};
 goal.events.push(ev);return ev;
}
function supportVetoes(goal,id,l){
 const out=[],mode=l?.adaptation_mode;
 if(mode==='repair'||mode==='scaffold')out.push(mode);
 const events=(Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id),last=events.at(-1);
 if(last&&(resultStatus(last.result??last.status)==='UNKNOWN'||last.error_type==='lack_of_exposure'))out.push('ultimo_desconocido');
 const since=failureWindowStart(goal,id,l);
 if(events.some(e=>isLearningFailure(e)&&Number(e.at)>since))out.push('fallo_posterior');
 if(prerequisiteReviews(goal).some(r=>r.source===id||r.prerequisite===id))out.push('prerequisite_review');
 if(l?.support_optin===true)out.push('support_optin');
 const st=goal?.session?.step;if(st&&st.node_id===id&&(Number(st.index)>0||(st.stage&&st.stage!=='predict')))out.push('pasos_iniciados');
 return out;
}
function teachingSupport(goal,id,l){
 const lesson=l||{},reasons=[],vetoes=supportVetoes(goal,id,lesson);
 if(lesson.support===undefined&&!Number.isFinite(lesson.created_at))vetoes.push('legacy_sin_support');
 if(lesson.adaptation_mode==='consolidate')reasons.push('consolidate');
 const placement=placementStatuses(goal||{})[id];
 if(PLACEMENT_SKIPPABLE.has(placement))reasons.push(placement==='held'?'placement_held':'placement_inferred_held');
 if(practiceBandState(goal,id).band==='challenge')reasons.push('challenge_band');
 if(lesson.target_dimension){const cov=(goal?.coverage||[]).find(c=>c.id===id),d=(cov?.dimensions||[]).find(x=>x.id===lesson.target_dimension);if(d&&independentSuccesses(d).length>=1)reasons.push('independent_target')}
 if(vetoes.length)return {support:'full',reasons:vetoes};
 if(reasons.length)return {support:'lean',reasons};
 return {support:'full',reasons:['sin_senal_de_pericia']};
}
function returnToFullSupport(goal,id,reasons=[]){const l=goal?.lessons?.[id];if(!l||(l.support==='full'&&l.support_returned===true))return false;l.support='full';l.support_returned=true;l.support_optin=true;l.support_reasons=[...reasons,'retorno'];upsertTeachingSupport(goal,id,l,'full',l.support_reasons);save();return true}
function freezeTeachingSupport(goal,id,l){
 if(!l||typeof l!=='object')return null;
 if(l.support===undefined){
  const d=teachingSupport(goal,id,l);
  l.support=d.support;l.support_reasons=d.reasons;l.support_at=now();
  if(Number.isFinite(l.created_at))upsertTeachingSupport(goal,id,l,d.support,d.reasons);
  save();return l.support;
 }
 if(l.support==='lean'){const vetoes=supportVetoes(goal,id,l);if(vetoes.length)returnToFullSupport(goal,id,vetoes)}
 return l.support;
}
async function fetchLessonSteps(goal,n,l){let parent=goal.nodes.find(x=>x.id===goal.session.stack?.[goal.session.stack.length-1])?.name||goal.goal,res=await api('/api/lesson/steps',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id,goal:goal.goal,name:n.name,parent,explanation:l.explanation,example:l.example,common_error:l.common_error,target_dimension:l.target_dimension||null,learner_requested:Boolean(l.support_optin||l.support_returned)});if(goal!==g()||goal.session.node!==n.id)return false;if(res&&res.code==='STEPS_NOT_NEEDED'){const vetoed=supportVetoes(goal,n.id,l).length>0||l.support_returned===true||!Number.isFinite(l.created_at);if(vetoed){l.steps=[]}else if(l.support!=='lean'){l.support='lean';l.support_reasons=[...(l.support_reasons||[]).filter(r=>r!=='sin_senal_de_pericia'),'servidor_consolidate'];upsertTeachingSupport(goal,n.id,l,'lean',l.support_reasons)}save();return false}l.steps=Array.isArray(res.steps)?res.steps:[];if(res.content_check)l.steps_check=res.content_check;save();return stepsReady(l)}
async function fetchStepRepair(goal,n,l){let st=stepState(goal,n.id),step=currentStep(goal,n.id),res=await api('/api/lesson/step/repair',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id,item_id:st.last_item_id,attempt_id:st.last_attempt_id,goal:goal.goal,name:n.name,body:st.repair?.body||step?.body||''});if(goal!==g()||goal.session.node!==n.id)return false;return applyStepRepair(goal,n.id,res)}
const FADE_VERSION='faded_examples_v1',FADE_MODES=new Set(['initial','scaffold']);
function fadedAllowed(l){return Boolean(l)&&l.worked===undefined&&l.support!=='lean'&&FADE_MODES.has(l.adaptation_mode)&&l.faded!==null&&!l.faded_skipped&&!l.faded_done}
function fadedValid(res){return Boolean(res&&res.schema_version===FADE_VERSION&&Array.isArray(res.worked?.steps)&&res.worked.steps.length>=3&&res.worked.steps.length<=5&&String(res.worked.prompt||'').trim()&&Array.isArray(res.faded?.steps)&&res.faded.steps.length>=3&&res.faded.steps.length<=5&&String(res.faded.prompt||'').trim()&&res.faded.steps.every(x=>x&&(x.blank===true?x.check&&x.check.item_id&&Array.isArray(x.check.options):typeof x.text==='string'&&x.text.trim()))&&res.faded.steps.filter(x=>x.blank===true).length>=1&&res.faded.steps.filter(x=>x.blank===true).length<=2)}
async function fetchFaded(goal,n,l){try{let res=await api('/api/lesson/faded',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id,goal:goal.goal,name:n.name,explanation:l.explanation,example:l.example});if(goal!==g()||goal.session.node!==n.id)return false;l.faded=fadedValid(res)?res:null;save();return l.faded!==null}catch(e){if(goal===g()&&goal.session.node===n.id){l.faded=null;save()}return false}}
function fadedBlanks(l){return (l?.faded?.faded?.steps||[]).filter(x=>x&&x.blank===true).map(x=>x.check)}
function fadedAnswered(goal,item){return (goal.events||[]).find(e=>e&&e.type==='FADED_STEP'&&e.item_id===item.item_id)||null}
function applyFadedStep(goal,id,item,result,attemptId,selected,confidence){goal.events=Array.isArray(goal.events)?goal.events:[];if(goal.events.some(e=>e&&e.type==='FADED_STEP'&&e.attempt_id===attemptId))return false;if(!result||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id||result.node_id!==id)throw policyError('INVALID_FADED_RESULT','La corrección no corresponde al hueco.');let conf=selected===null?null:normalizeLearnerConfidence(confidence);markReviewExposure(goal,id,now());goal.events.push({type:'FADED_STEP',node_id:id,item_id:item.item_id,attempt_id:attemptId,status:result.status,learner_confidence:conf,at:now(),policy_version:FADE_VERSION});save();return true}
async function fadedStage(b,goal,n,l,force=false){if(l.faded===undefined){b.append(E('p','Preparando un ejemplo con huecos…'));const at=viewKey();let ran=await task('Preparando un ejemplo con huecos…',async()=>{await fetchFaded(goal,n,l)});if(!ran){markViewPending(goal,n.id);b.append(E('p','Hay otra acción en curso; el ejemplo se prepara en cuanto termine.'));return true}if(l.faded===undefined&&goal===g()){l.faded=null;save()}renderAt(at);return true}
 if(!(force?Boolean(l.faded)&&!l.faded_skipped&&!l.faded_done:fadedAllowed(l))||!l.faded)return false;
 if(!l.faded_exposed){l.faded_exposed=true;noteTeachingExposure(goal,n.id,Date.now());save()}
 let f=l.faded;b.append(E('h3','Un ejemplo resuelto'),X('p',f.worked.prompt));uncheckedNote(b,f.content_check);f.worked.steps.forEach((t,i)=>b.append(X('p',(i+1)+'. '+t)));
 b.append(E('h3','Ahora tú: completa los huecos'),E('small','Es práctica con apoyo: no cuenta como dominio. Puedes saltarla.'),X('p',f.faded.prompt));
 let pending=null,blankNo=0;f.faded.steps.forEach((st,i)=>{if(st.blank!==true){b.append(X('p',(i+1)+'. '+st.text));return}blankNo++;let done=fadedAnswered(goal,st.check);if(done){b.append(E('p',(i+1)+'. Hueco '+blankNo+': '+({CORRECT:'acertaste',MISCONCEPTION:'no coincidió',UNKNOWN:'sin respuesta'})[done.status]))}else if(!pending){pending=st.check;b.append(E('p',(i+1)+'. Hueco '+blankNo+' (responde abajo)'))}else b.append(E('p',(i+1)+'. Hueco '+blankNo+' (después)'))});
 if(pending)renderPlacementItem(b,goal,pending,{route:'/api/lesson/faded/answer',apply:(g1,it,result,attemptId,selected,conf)=>applyFadedStep(g1,n.id,it,result,attemptId,selected,conf)});
 else b.append(E('p','Completaste el ejemplo con huecos.'),B('Continuar',()=>{l.faded_done=true;save();render()}));
 b.append(B('Saltar ejemplo',()=>{l.faded_skipped=true;save();render()},true));return true}
// worked_examples_v1 (L4b): ejemplo resuelto con gemelos, «¿Por qué este paso?» y escalera de huecos.
// Ningún paso de este bloque crea EVIDENCE, TRUST, cobertura ni ancla. Los huecos son FADED_STEP con worked_version (no cuentan para racha).
const WEX_LADDER_MAX=3,WEX_NEED=r=>r===2?2:1;
const workedInFlight=new Set();
// Un conjunto por lección: undefined (sin pedir), null (no disponible) u objeto. Lecciones con faded definido siguen el flujo antiguo.
function workedAllowed(l){if(!l||l.support==='lean'||!FADE_MODES.has(l.adaptation_mode))return false;if(l.worked===undefined)return l.faded===undefined;return Boolean(l.worked)&&!l.worked_skipped&&!l.worked_done}
function workedValid(res){const w=res&&res.worked,t=res&&res.twins;const whys=Array.isArray(w&&w.steps)?w.steps.filter(s=>s&&s.why):[];return Boolean(res&&res.schema_version===WEX_VERSION&&res.set_id&&w&&String(w.prompt||'').trim()&&Array.isArray(w.steps)&&w.steps.length>=3&&w.steps.length<=5&&w.steps.every(s=>s&&String(s.text||'').trim())&&whys.length>=2&&whys.length<=3&&whys.every(s=>Array.isArray(s.why.options)&&s.why.options.length>=3&&s.why.options.length<=4)&&Array.isArray(t)&&t.length>=3&&t.length<=4&&t.every(x=>x&&Number.isInteger(x.index)&&String(x.prompt||'').trim()))}
// Pura: solo mira los FADED_STEP del conjunto y los cierres ya registrados. Una apertura completa tiene 2 huecos en peldaño 2 y 1 en los demás.
function workedLadder(goal,set){
 const ends=(goal?.events||[]).filter(e=>e&&e.type==='WORKED_LADDER_END'&&e.set_id===set?.set_id);
 if(ends.length){const e=ends.at(-1);return {rung:Number(e.final_rung)||1,state:e.reason}}
 const evs=(goal?.events||[]).filter(e=>e&&e.type==='FADED_STEP'&&e.worked_version===WEX_VERSION&&e.set_id===set?.set_id);
 const groups=[];for(const e of evs){const k=e.twin_index+'|'+e.rung,last=groups.at(-1);if(last&&last.key===k)last.items.push(e);else groups.push({key:k,rung:Number(e.rung)||1,items:[e]})}
 let rung=1,streak=0;
 for(const g of groups){
  if(g.items.length<WEX_NEED(g.rung))break;
  if(g.items.slice(0,WEX_NEED(g.rung)).every(x=>x.status==='CORRECT')){if(g.rung>=WEX_LADDER_MAX)return {rung:WEX_LADDER_MAX,state:'solo_correct'};rung=g.rung+1;streak=0;continue}
  if(g.rung===1){streak+=1;if(streak>=2)return {rung:1,state:'needs_teaching'}}else streak=0;
  rung=Math.max(1,g.rung-1);
 }
 return {rung,state:'continue'};
}
// «¿Por qué este paso?»: abierto tras dos aciertos de menú seguidos (ítems distintos); vuelve al menú tras «Dije otra cosa».
function whyMode(goal,nodeId){
 const seen=new Set(),ev=[];for(const e of goal?.events||[]){if(!e||e.type!=='WORKED_WHY'||e.node_id!==nodeId||!e.item_id||seen.has(e.item_id))continue;seen.add(e.item_id);ev.push(e)}
 const last=ev.at(-1);if(!last)return 'menu';
 if(last.mode==='open')return last.self_match==='no'?'menu':'open';
 const two=ev.slice(-2);return two.length===2&&two.every(e=>e.mode==='menu'&&e.status==='CORRECT')?'open':'menu';
}
function applyWorkedBlank(goal,setId,opening,item,result,attemptId,selected,conf){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 if(goal.events.some(e=>e&&e.type==='FADED_STEP'&&(e.attempt_id===attemptId||e.item_id===item.item_id)))return false;
 if(!result||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id)throw policyError('INVALID_FADED_RESULT','La corrección no corresponde al hueco.');
 goal.events.push({type:'FADED_STEP',node_id:item.node_id,item_id:item.item_id,attempt_id:attemptId,status:result.status,learner_confidence:selected===null?null:normalizeLearnerConfidence(conf),at:now(),policy_version:FADE_VERSION,
  worked_version:WEX_VERSION,set_id:setId,twin_index:opening.twin_index,rung:opening.rung,blank_kind:opening.blank_kind,step_index:opening.step_index??null});
 const sw=goal.session?.worked;if(sw&&sw.set_id===setId)(sw.results=sw.results||{})[item.item_id]={status:result.status,step_text:result.step_text||null,correct_value:result.correct_value??null,correct_unit:result.correct_unit??null,correct_order:result.correct_order||null,explanation:result.explanation||null};
 save();return true;
}
function applyWorkedWhy(goal,nodeId,p){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 if(goal.events.some(e=>e&&e.type==='WORKED_WHY'&&e.item_id===p.item_id))return false;
 goal.events.push({type:'WORKED_WHY',version:WEX_VERSION,node_id:nodeId,set_id:p.set_id??null,step_index:p.step_index??null,item_id:p.item_id,attempt_id:p.attempt_id??null,mode:p.mode,status:p.status??null,self_match:p.self_match??null,text:p.text?String(p.text).slice(0,600):null,creates_evidence:false,at:now()});
 save();return true;
}
function workedEnd(goal,id,l,reason,rung){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 if(!goal.events.some(e=>e&&e.type==='WORKED_LADDER_END'&&e.set_id===(l.worked?.set_id??null)))goal.events.push({type:'WORKED_LADDER_END',version:WEX_VERSION,node_id:id,set_id:l.worked?.set_id??null,reason,final_rung:rung,creates_evidence:false,at:now()});
 l.worked_done=true;save();return true;
}
// Dos fallos seguidos en peldaño 1: la lección vuelve a ser paso a paso (apoyo completo, pedido por el sistema).
function workedNeedsTeaching(goal,id,l){workedEnd(goal,id,l,'needs_teaching',1);returnToFullSupport(goal,id,['needs_teaching']);return true}
async function workedOpen(goal,n,l,rung){
 const set=l.worked;if(!set||!Array.isArray(set.twins))return false;
 const used=new Set(l.worked_opened||[]),index=set.twins.map(t=>t.index).find(i=>!used.has(i));
 if(index===undefined){workedEnd(goal,n.id,l,'exhausted',rung);return false}
 let view=null;try{view=await api('/api/lesson/worked/open',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,set_id:set.set_id,index,rung})}catch(e){note('No pude preparar este gemelo ahora; intenta de nuevo.',true);return false}
 if(goal!==g()||!view||view.set_id!==set.set_id)return false;
 l.worked_opened=[...used,index];goal.session.worked={set_id:set.set_id,index,rung:Number(view.rung)||rung,view,results:{}};save();return true;
}
// «Ya puedo solo»: registra el salto y abre el problema solo (peldaño 3) del siguiente gemelo.
async function workedSelfSkip(goal,id,l){
 if(!l.worked)return false;const lad=workedLadder(goal,l.worked);if(lad.state!=='continue')return false;
 goal.events.push({type:'WORKED_LADDER_END',version:WEX_VERSION,node_id:id,set_id:l.worked.set_id,reason:'self_skip',final_rung:lad.rung,creates_evidence:false,at:now()});save();
 return workedOpen(goal,{id},l,3);
}
async function fetchWorked(goal,n,l){
 const key=goal.id+':'+n.id;if(workedInFlight.has(key))return false;workedInFlight.add(key);
 try{
  const avoid=['check','guided','independent','integration'].map(k=>l[k]&&l[k].prompt).filter(Boolean);
  const res=await api('/api/lesson/worked',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id,goal:goal.goal,name:n.name,explanation:l.explanation,example:l.example,avoid,target_dimension:l.target_dimension||null,learner_requested:Boolean(l.support_optin||l.support_returned)});
  if(goal!==g()||goal.session.node!==n.id)return false;
  l.worked=res&&res.code!=='WORKED_NOT_NEEDED'&&workedValid(res)?res:null;save();return l.worked!==null;
 }catch(e){if(goal===g()&&goal.session.node===n.id){l.worked=null;save()}return false}
 finally{workedInFlight.delete(key)}
}
function workedRenderBlank(b,goal,n,l,sw,item){
 const set=l.worked,opening={twin_index:sw.index,rung:sw.rung,blank_kind:item.blank_kind,step_index:item.step_index??null};
 const apply=(g1,it,result,attemptId,selected,conf)=>applyWorkedBlank(g1,set.set_id,opening,it,result,attemptId,selected,conf);
 if(item.blank_kind==='choice')return renderPlacementItem(b,goal,item,{route:'/api/lesson/worked/answer',apply});
 if(item.blank_kind==='numeric')return renderWorkedNumeric(b,goal,item,apply);
 return renderWorkedOrdering(b,goal,item,apply);
}
function workedSend(goal,item,body){return api('/api/lesson/worked/answer',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:item.item_id,...body})}
function renderWorkedNumeric(b,goal,item,apply){
 const attemptId=newId('attempt'),slot=E('div'),feedback=E('div'),value=E('input'),unit=E('input');slot.className='wex-slot';
 value.inputMode='decimal';value.placeholder='Valor';value.setAttribute?.('aria-label','Valor del resultado');unit.placeholder='Unidad';unit.setAttribute?.('aria-label','Unidad');feedback.setAttribute?.('aria-live','polite');
 const send=answerGate(()=>[submit,unknown,value,unit],'Corrigiendo…',async answered=>{let result;try{result=await workedSend(goal,item,{attempt_id:attemptId,value:answered?value.value:'',unit:answered?unit.value:''})}catch(e){throw e}
  for(const x of [submit,unknown,value,unit])x.disabled=true;apply(goal,item,result,attemptId,answered&&value.value!==''?value.value:null,null);
  feedback.replaceChildren(E('p',({CORRECT:'Correcto.',MISCONCEPTION:'No coincidió.',UNKNOWN:'Sin respuesta.'})[result.status]||''),X('p','Resultado: '+result.correct_value+' '+result.correct_unit),X('p',String(result.step_text||'')),B('Siguiente',()=>render()))});
 const submit=B('Responder',()=>send(true)),unknown=B('No sé',()=>send(false),true);
 slot.append(X('p',item.prompt),value,unit,submit,unknown);b.append(slot,feedback);
}
function renderWorkedOrdering(b,goal,item,apply){
 const attemptId=newId('attempt'),picked=[],feedback=E('div'),slot=E('div'),shown=X('p','Orden: 0 de '+item.steps.length);slot.className='wex-slot';feedback.setAttribute?.('aria-live','polite');
 const cards=item.steps.map(st=>{const x=B(st.text,()=>{if(picked.includes(st.id))return;picked.push(st.id);x.disabled=true;shown.textContent='Orden: '+picked.length+' de '+item.steps.length});x.className='option-card';return x});
 const send=answerGate(()=>[...cards,submit,unknown],'Corrigiendo…',async order=>{let result;try{result=await workedSend(goal,item,{attempt_id:attemptId,order})}catch(e){throw e}
  for(const x of [...cards,submit,unknown])x.disabled=true;apply(goal,item,result,attemptId,order,null);
  feedback.replaceChildren(E('p',({CORRECT:'Orden correcto.',MISCONCEPTION:'El orden no coincide.',UNKNOWN:'Sin respuesta.'})[result.status]||''),X('p',(result.correct_order||[]).map(x=>x.text).join(' → ')),B('Siguiente',()=>render()))});
 const submit=B('Responder',()=>send(picked.length===item.steps.length?picked.slice():null)),unknown=B('No sé',()=>send(null),true);
 slot.append(X('p',item.prompt),...cards,shown,submit,unknown);b.append(slot,feedback);
}
function whyBlock(goal,nodeId,step,setId,index){
 const box=E('div');box.className='wex-why';const why=step.why;
 if(goal.events.some(e=>e&&e.type==='WORKED_WHY'&&e.item_id===why.item_id)){box.append(E('small','Ya respondiste este porqué.'));return box}
 if(whyMode(goal,nodeId)==='menu'){
  box.append(B('¿Por qué este paso?',()=>{box.replaceChildren();renderPlacementItem(box,goal,{...why,node_id:nodeId},{route:'/api/lesson/worked/why',apply:(g1,it,result,attemptId)=>applyWorkedWhy(g1,nodeId,{set_id:setId,step_index:index,item_id:it.item_id,attempt_id:attemptId,mode:'menu',status:result.status})})},true));
  return box;
 }
 const ta=E('textarea'),feedback=E('div'),attemptId=newId('attempt');ta.placeholder='Escribe con tus palabras por qué se hace este paso (1 a 600 caracteres).';ta.maxLength=600;feedback.setAttribute?.('aria-live','polite');
 const submit=B('Comparar con la explicación',answerTap('Guardando…',async()=>{const at=screenKey();const text=String(ta.value||'').trim();if(!text){note('Escribe algo antes de comparar.',true);return}
  const res=await api('/api/lesson/worked/why/open',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:why.item_id,attempt_id:attemptId,text});ta.disabled=true;submit.disabled=true;
  const self=(label,match)=>B(label,()=>{applyWorkedWhy(goal,nodeId,{set_id:setId,step_index:index,item_id:why.item_id,attempt_id:attemptId,mode:'open',self_match:match,text});renderAt(at)},match==='no');
  feedback.replaceChildren(X('p',String(res.explanation||'')),E('p','¿Qué dijiste frente a esta explicación?'),self('Dije lo mismo','si'),self('En parte','parcial'),self('Dije otra cosa','no'))}));
 box.append(ta,submit,feedback);return box;
}
function workedOpeningBlanks(b,goal,sw){
 const v=sw.view;b.append(E('h3','Ahora tú: completa el gemelo'),E('small','Es práctica con apoyo: no cuenta como dominio.'),X('p',v.prompt));
 v.steps.forEach((st,i)=>b.append(st.blank?E('p',(i+1)+'. Hueco'):X('p',(i+1)+'. '+st.text)));
 let pending=null;
 v.blanks.forEach((bl,i)=>{const done=fadedAnswered(goal,bl);if(done)b.append(E('p','Hueco '+(i+1)+': '+({CORRECT:'acertaste',MISCONCEPTION:'no coincidió',UNKNOWN:'sin respuesta'})[done.status]));else if(!pending)pending=bl;else b.append(E('p','Hueco '+(i+1)+' (después)'))});
 return pending;
}
function workedSolutions(b,sw){
 b.append(E('h3','Así se resuelve el gemelo'));
 sw.view.blanks.forEach(bl=>{const r=(sw.results||{})[bl.item_id];if(!r)return;if(bl.blank_kind==='numeric')b.append(X('p','Resultado: '+r.correct_value+' '+r.correct_unit));if(r.step_text)b.append(X('p',String(r.step_text)));if(r.explanation)b.append(X('p',String(r.explanation)));if(Array.isArray(r.correct_order))b.append(X('p',r.correct_order.map(x=>x.text).join(' → ')))});
}
async function workedStage(b,goal,n,l,force=false){
 if(l.worked===undefined&&l.faded===undefined){b.append(E('p','Preparando un ejemplo resuelto…'));const at=viewKey();let ran=await task('Preparando un ejemplo resuelto…',async()=>{await fetchWorked(goal,n,l)});if(!ran){markViewPending(goal,n.id);b.append(E('p','Hay otra acción en curso; el ejemplo se prepara en cuanto termine.'));return true}if(l.worked===undefined&&goal===g()){l.worked=null;save()}renderAt(at);return true}
 if(!(force?Boolean(l.worked)&&!l.worked_skipped&&!l.worked_done:workedAllowed(l))||!l.worked)return false;
 const set=l.worked,today=dailyDate();
 if(!l.worked_exposed){l.worked_exposed=true;noteTeachingExposure(goal,n.id,Date.now())}
 else if(l.worked_day&&l.worked_day!==today)recordFormativeExposure(goal,n.id,'worked_example',set.set_id+':'+today);
 l.worked_day=today;save();
 b.append(E('h3','Un ejemplo resuelto'),E('small','Es práctica con apoyo: no cuenta como dominio.'),X('p',set.worked.prompt));uncheckedNote(b,set.content_check);
 set.worked.steps.forEach((st,i)=>{const row=E('div');row.className='wex-step';const num=E('span',String(i+1));num.className='wex-num';row.append(num,X('p',st.text));if(st.why)row.append(whyBlock(goal,n.id,st,set.set_id,i));b.append(row)});
 const sw=goal.session.worked&&goal.session.worked.set_id===set.set_id?goal.session.worked:null;
 if(sw){
  const pending=workedOpeningBlanks(b,goal,sw);
  if(pending){workedRenderBlank(b,goal,n,l,sw,pending);b.append(B('Saltar ejemplos',()=>{l.worked_skipped=true;goal.session.worked=null;save();render()},true));return true}
  workedSolutions(b,sw);
  if(!sw.solved){sw.solved=true;recordFormativeExposure(goal,n.id,'worked_examples',set.set_id+':'+sw.index);save()}
 }
 const lad=workedLadder(goal,set);
 if(lad.state==='needs_teaching'){workedNeedsTeaching(goal,n.id,l);render();return true}
 if(lad.state!=='continue'){workedEnd(goal,n.id,l,lad.state,lad.rung);b.append(E('p','Terminamos este ejemplo. Ahora lo intentas por tu cuenta.'),B('Continuar',()=>{l.worked_done=true;save();render()}))}
 else{b.append(B(sw?'Siguiente gemelo':'Probar un gemelo',async()=>{await workedOpen(goal,n,l,lad.rung);render()}));b.append(B('Ya puedo solo',async()=>{await workedSelfSkip(goal,n.id,l);render()},true))}
 b.append(B('Saltar ejemplos',()=>{l.worked_skipped=true;goal.session.worked=null;save();render()},true));
 return true;
}
// worked_examples_v1 (L4b) fin
const DIRECT_VERSION='direct_teaching_v1',DIRECT_PHASES=new Set(['COMPREHENSION','GUIDED','INDEPENDENT','INTEGRATE','REVIEW']);
function directQuestion(goal,id,phase){let l=goal.lessons&&goal.lessons[id],q=phase==='COMPREHENSION'?l?.check:phase==='GUIDED'?l?.guided:phase==='INDEPENDENT'?l?.independent:phase==='INTEGRATE'?l?.integration:phase==='REVIEW'?(goal.reviews||[]).find(r=>r&&r.id===id)?.question:null;if(!q||typeof q!=='object'||!String(q.prompt||'').trim())return null;return {prompt:String(q.prompt),reference:String(q.reference||''),kind:String(q.kind||'')}}
function directWanted(event,result,phase){return Boolean(event&&event.result==='UNKNOWN'&&result&&result.error_type==='lack_of_exposure'&&DIRECT_PHASES.has(phase))}
const LADDER_VERSION='teaching_ladder_v1',LADDER_MAX=3,LADDER_STEP_MAX=2,LADDER_CAP_REASON='Llevas varios intentos en esta pregunta. Mejor vemos cómo se responde y la retomamos más adelante.';
function ladderMap(s){if(!s.ladder||typeof s.ladder!=='object'||Array.isArray(s.ladder))s.ladder={};return s.ladder}
function ladderKey(id,q){return id+'|'+q.prompt}
function ladderRung(goal,id,q){let e=ladderMap(goal.session)[ladderKey(id,q)];return e&&Number.isFinite(e.rung)?e.rung:0}
function ladderEntry(goal,id,q){let m=ladderMap(goal.session),k=ladderKey(id,q),e=m[k];if(!e||typeof e!=='object')e=m[k]={rung:0,avoid:[],via:null,model_shown:false};if(!Number.isFinite(e.rung))e.rung=0;if(!Array.isArray(e.avoid))e.avoid=[];return e}
function ladderMaxFor(phase){return DIRECT_PHASES.has(phase)?LADDER_MAX:LADDER_STEP_MAX}
function ladderHelp(goal,d){let s=goal.session;if(!DIRECT_PHASES.has(d.phase))return;let r=Number(d.rung)||1;if(d.status==='prereq')r=Math.min(r,2);s.hints=Math.max(Number(s.hints)||0,r);if(r>=3)s.hint_level_max=maxHintLevel(s.hint_level_max,HINT_LEVEL_MAX)}
function ladderLog(goal,id,rung,trigger){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'TEACHING_LADDER',node_id:id,rung,trigger,at:now()})}
function ladderReschedule(goal,d,e){if(!DIRECT_PHASES.has(d.phase)||d.phase==='REVIEW'||e.rescheduled)return false;e.rescheduled=true;schedule(goal,d.node_id,null,null);lapseReview(goal,d.node_id,now());return true}
const LADDER_SHOWN_CAP=300,ladderNorm=t=>String(t||'').toLowerCase().replace(/[^a-z0-9áéíóúüñ]+/g,' ').trim();
function ladderShownKey(id,prompt){return id+'|'+ladderNorm(prompt)}
function ladderShownLevel(goal,id,prompt){let m=goal&&goal.ladder_shown;if(!m||typeof m!=='object'||Array.isArray(m))return 0;let v=Number(m[ladderShownKey(id,prompt)]);return Number.isFinite(v)?Math.max(0,Math.min(LADDER_MAX,v)):0}
function ladderMarkShown(goal,id,prompt,level){if(!goal.ladder_shown||typeof goal.ladder_shown!=='object'||Array.isArray(goal.ladder_shown))goal.ladder_shown={};let m=goal.ladder_shown,k=ladderShownKey(id,prompt),prev=Number(m[k])||0;delete m[k];m[k]=Math.max(prev,level);let keys=Object.keys(m);while(keys.length>LADDER_SHOWN_CAP)delete m[keys.shift()]}
function ladderCommit(goal,d){let e=ladderEntry(goal,d.node_id,d.question),rung=Number(d.rung)||1;e.rung=Math.max(e.rung,rung);if(d.status==='prereq')e.via='prereq';ladderMarkShown(goal,d.node_id,d.question.prompt,d.status==='prereq'?Math.min(rung,2):rung);if(rung<3&&d.package&&Array.isArray(d.package.steps))e.avoid=[...e.avoid,...d.package.steps.map(x=>String(x.body||'').slice(0,450))].slice(-6);if(rung===3&&d.status==='ready'){e.via='answer';e.model_shown=true;ladderReschedule(goal,d,e);ladderRegenerate(goal,d)}ladderHelp(goal,d);ladderLog(goal,d.node_id,rung,d.trigger||'no_se')}
function ladderCan3b(goal,id,e,max=LADDER_MAX){if(max<LADDER_MAX||e.rung!==3||e.via!=='prereq'||e.model_shown)return false;let dep=prerequisite(goal,id);return !dep||dep===id}
function openDirect(goal,id,phase,q,attemptId,opts={}){let s=goal.session;if(topContext(goal)||!q||!String(q.prompt||'').trim())return false;
 let e=ladderEntry(goal,id,q),max=ladderMaxFor(phase),next=opts.jump3?3:Math.max(e.rung+1,opts.minRung||1),trigger=opts.trigger||'no_se',
 base={version:DIRECT_VERSION,node_id:id,phase,question_prompt:q.prompt,source_attempt_id:attemptId||null,stage:0,question:q,trigger,misconception:String(opts.misconception||'').slice(0,300),reason:opts.reason||null};
 if(e.rung>=max&&ladderCan3b(goal,id,e,max))next=3;
 if(next>max||(e.rung>=max&&!ladderCan3b(goal,id,e,max))){s.direct={...base,rung:max,status:'exhausted'};if(e.via==='prereq')ladderReschedule(goal,s.direct,e);save();render();return true}
 if(next===3){let dep=prerequisite(goal,id);if(dep&&dep!==id){s.direct={...base,rung:3,status:'prereq',dep};ladderCommit(goal,s.direct);save();render();return true}}
 s.direct_prompts=Array.isArray(s.direct_prompts)?s.direct_prompts:[];let key=id+'|'+q.prompt;if(!s.direct_prompts.includes(key))s.direct_prompts.push(key);
 s.direct={...base,rung:next,status:'pending',package:undefined,avoid:next===2?[...(Array.isArray(opts.avoid)?opts.avoid:[]),...e.avoid].map(x=>String(x).slice(0,450)).slice(-6):[]};
 if(next===1){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'DIRECT_TEACHING',node_id:id,phase,source_attempt_id:attemptId||null,at:now()})}
 save();render();return true}
function ladderAdvance(goal,trigger,opts={}){let d=goal.session.direct;if(!d||!d.question)return false;return openDirect(goal,d.node_id,d.phase,d.question,d.source_attempt_id,{trigger,...opts})}
function ladderCapOffer(goal,id,phase,event,result){if(!DIRECT_PHASES.has(phase)||topContext(goal))return false;if(!(isLearningFailure(event)||directWanted(event,result,phase)))return false;let q=directQuestion(goal,id,phase);if(!q)return false;if(ladderRung(goal,id,q)>=LADDER_MAX&&!ladderCan3b(goal,id,ladderEntry(goal,id,q)))return false;return openDirect(goal,id,phase,q,event.attempt_id,{trigger:'attempt_cap',jump3:true,reason:LADDER_CAP_REASON,misconception:event.result==='UNKNOWN'?'':result&&result.feedback})}
function ladderRegenerate(goal,d){let id=d.node_id;if(d.phase==='REVIEW'){let r=(goal.reviews||[]).find(x=>x&&x.id===id);if(r&&r.question&&r.question.prompt===d.question_prompt)r.question=null}else if(goal.lessons)delete goal.lessons[id]}
function ladderRelearn(goal,n){let d=goal.session.direct;if(d&&d.status==='ready'&&d.rung===3)ladderRegenerate(goal,d);goal.session.direct=null;startTeach(goal,n.id)}
function stepOtherWay(goal,n,step){let q={prompt:String(step.check.prompt),reference:'',kind:'explanation'};return openDirect(goal,n.id,'STEP',q,null,{trigger:'step_unresolved',minRung:2,avoid:[String(step.body||'').slice(0,450)]})}
// Lote 2 (reparación corta): el primer fallo de una idea en la visita abre la enseñanza directa (con su comprobación local);
// el segundo ofrece «Trabajarlo a fondo» o «Seguir y volver otro día». Un fallo de prerrequisito sigue el flujo existente.
const SHORT_REPAIR_PHASES=new Set(['COMPREHENSION','GUIDED','INDEPENDENT','INTEGRATE']);
function shortRepairApplies(phase,event){return Boolean(event)&&SHORT_REPAIR_PHASES.has(phase)&&event.error_type!=='prerequisite'}
// Lote 2b2 D: el segundo fallo de la misma idea en la visita cuenta, sea cual sea la etapa (clave: el tema).
function startShortRepair(goal,id,phase,answer,result,event){
 let s=goal.session;s.hints=Math.max(Number(s.hints)||0,1);s.short_fails=s.short_fails&&typeof s.short_fails==='object'?s.short_fails:{};let key=id,n=(Number(s.short_fails[key])||0)+1;s.short_fails[key]=n;
 s.short_offer={node_id:id,phase,offer:n>=2,answer:String(answer||'').slice(0,1800),result:{status:event.result,error_type:event.error_type||'none',feedback:String(result?.feedback||'').slice(0,600)},event:{attempt_id:event.attempt_id,activity_id:event.activity_id||null,node_id:id,result:event.result,error_type:event.error_type||'none',help_used:Number(event.help_used)||0}};
 if(n>=2){save();render();return true}
 let q=directQuestion(goal,id,phase);if(!q)return false;
 return openDirect(goal,id,phase,q,event.attempt_id,{trigger:'first_error',misconception:result?.feedback})
}
function shortOffer(b,goal){let x=goal.session.short_offer;b.append(E('h3','Esta idea te costó dos veces'),E('p','Podemos trabajarla a fondo, unos 5 minutos con explicación y práctica, o seguir y volver otro día.'),B('Trabajarlo a fondo (unos 5 minutos)',()=>{let o=goal.session.short_offer;if(!o){render();return}goal.session.short_offer=null;save();openIntervention(goal,o.node_id,o.phase,o.answer,o.result,o.event)}),B('Seguir y volver otro día',()=>{goal.session.short_offer=null;save();dailyTurn(goal,()=>continuePending(goal))},true));return x}
function startDirect(goal,id,phase,event){let q=directQuestion(goal,id,phase);if(!q)return false;return openDirect(goal,id,phase,q,event.attempt_id,{trigger:'no_se'})}
const STUCK_VERSION='stuck_exits_v1';
function abandonRepairEpisode(goal,episode,reason='La persona abandonó la reparación.'){return closeRepairEpisode(goal,episode,'ABANDONED',reason)}
function markStuck(goal,episode,kind='diagnosis'){let q=episode&&episode.parent_question,snap=episode&&episode.parent_context_snapshot||{},node=episode&&(episode.parent_node_id||snap.node);if(!q||!String(q.prompt||'').trim()||!node||topContext(goal))return false;goal.session.stuck={version:STUCK_VERSION,node_id:node,phase:snap.mode||goal.session.mode,question_prompt:String(q.prompt),question:{prompt:String(q.prompt),reference:String(q.reference||''),kind:String(q.kind||'')},kind,episode_id:episode.episode_id,source_attempt_id:episode.parent_attempt_id||null,at:now()};save();return true}
function stuckClose(goal,episode,reason,kind='diagnosis'){let closed=closeRepairEpisode(goal,episode,'PARTIAL',reason);markStuck(goal,episode,kind);return closed}
function stuckRespond(goal,accepted,otherWay=false){let s=goal.session,st=s.stuck;if(!st)return false;goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'STUCK_OFFER',node_id:st.node_id,episode_id:st.episode_id,accepted:Boolean(accepted),...(otherWay?{other_way:true}:{}),at:now()});s.stuck=null;if(accepted)return openDirect(goal,st.node_id,st.phase,st.question,st.source_attempt_id,otherWay?{trigger:'repair_partial',minRung:2}:{trigger:'repair_partial'});save();render();return true}
function stuckOffer(b,goal){let st=goal.session.stuck,box=E('div');box.append(X('p',st.kind==='repair'?'La reparación no terminó de resolver esto. ¿Te lo enseño paso a paso?':'El diagnóstico no encontró la causa. ¿Te lo enseño paso a paso?'),X('small','Sobre: '+st.question_prompt),B('Enséñamelo',()=>stuckRespond(goal,true)),B('Explícamelo de otra forma',()=>stuckRespond(goal,true,true),true),B('Ahora no',()=>stuckRespond(goal,false),true));b.append(box);return box}
function teachToCheck(goal,n,l){l.faded_requested=false;l.worked_requested=false;let s=goal.session;s.mode='COMPREHENSION';state(goal,n.id).level=Math.max(1,state(goal,n.id).level);save();extractLessonGraph(goal,n.id);render()}
function directValid(res){return Boolean(res&&res.schema_version===DIRECT_VERSION&&Array.isArray(res.needs)&&res.needs.length>=1&&res.needs.length<=3&&Array.isArray(res.steps)&&res.steps.length>=2&&res.steps.length<=4&&res.steps.every(x=>x&&String(x.body||'').trim())&&res.worked&&String(res.worked.prompt||'').trim()&&Array.isArray(res.worked.steps)&&res.worked.steps.length>=2&&res.worked.steps.length<=5&&res.check&&res.check.item_id&&Array.isArray(res.check.options))}
function ladderAnswerValid(res){return Boolean(res&&res.schema_version===DIRECT_VERSION&&res.rung===3&&String(res.model_answer||'').trim()&&Array.isArray(res.why)&&res.why.length>=2&&res.why.length<=4&&res.why.every(x=>typeof x==='string'&&x.trim()))}
async function fetchDirect(goal,n){let d=goal.session.direct,rung=Number(d.rung)||1;if(!d||d.package)return Boolean(d&&d.status==='ready');try{let payload={profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id,goal:goal.goal,name:n.name,question:d.question};if(rung>1){payload.rung=rung;if(rung===2)payload.avoid=(Array.isArray(d.avoid)?d.avoid:[]).map(x=>String(x).slice(0,450)).slice(-6);if(d.misconception)payload.misconception=String(d.misconception).slice(0,300)}let res=await api('/api/teach/direct',payload);if(goal!==g()||goal.session.direct!==d)return false;if(!(rung===3?ladderAnswerValid(res):directValid(res)&&(rung===1||res.rung===rung))){d.status='failed';save();return false}d.package=res;d.status='ready';ladderCommit(goal,d);save();return true}catch(e){if(goal===g()&&goal.session.direct===d){d.status='failed';save()}return false}}
function applyDirectCheck(goal,id,item,result,attemptId,selected,confidence){goal.events=Array.isArray(goal.events)?goal.events:[];if(goal.events.some(e=>e&&e.type==='DIRECT_CHECK'&&e.attempt_id===attemptId))return false;if(!result||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id||result.node_id!==id)throw policyError('INVALID_DIRECT_RESULT','La corrección no corresponde a la comprobación.');let conf=selected===null?null:normalizeLearnerConfidence(confidence);markReviewExposure(goal,id,now());goal.events.push({type:'DIRECT_CHECK',node_id:id,item_id:item.item_id,attempt_id:attemptId,status:result.status,learner_confidence:conf,at:now(),policy_version:DIRECT_VERSION});let cur=goal.session.direct;if(cur&&cur.node_id===id&&cur.package&&cur.package.check&&cur.package.check.item_id===item.item_id&&result.status==='MISCONCEPTION')cur.check_misconception=String(result.selected_misconception||'').slice(0,300);save();return true}
// Lote 2b (1): tras la explicación corta no vuelve la pregunta fallada; sigue con la etapa siguiente. Lo no demostrado queda
// pendiente (se comprueba con otra pregunta). Ayuda y evidencia no cambian: lo que venga después cuenta con ayuda.
const SHORT_NEXT_PHASE={COMPREHENSION:'GUIDED',GUIDED:'INDEPENDENT',INDEPENDENT:'INTEGRATE'};
// Lote 2f 10: tras un repaso fallado la explicación no vuelve a ese repaso: el botón dice «Seguir» (va al siguiente paso).
function returnLabel(d){if(d&&d.trigger==='first_error')return 'Seguir con el tema';if(d&&d.trigger==='review_failed')return 'Seguir';return 'Volver a la pregunta'}
function shortRepairNext(goal,d){let s=goal.session,next=SHORT_NEXT_PHASE[d.phase];s.direct=null;s.hints=Math.max(Number(s.hints)||0,1);
 if(next&&directQuestion(goal,d.node_id,next)){s.node=d.node_id;s.mode=next;s.target_dimension=null;save();render();return true}
 schedule(goal,d.node_id);s.node=null;s.mode='DIAGNOSTIC';s.target_dimension=null;save();page='dashboard';render();return true}
function directReturn(goal){let s=goal.session,d=s.direct;if(d&&d.trigger==='first_error'&&SHORT_REPAIR_PHASES.has(d.phase)){shortRepairNext(goal,d);return}s.direct=null;
// Lote 2f 10: tras la explicación de un repaso fallado, ese repaso ya está hecho: pasa al siguiente de hoy (o al cierre), sin repetirlo.
if(d&&d.trigger==='review_failed'){const cur=dailyToday(goal)?dailyCurrent(goal):null;if(cur&&cur.kind==='review'&&cur.node_id===d.node_id&&cur.status==='pending'){cur.status='done';dailyAdvance(goal.daily)}s.mode='DIAGNOSTIC';s.node=null;save();if(dailyToday(goal)){dailyNext(goal);return}page='dashboard';render();return}
if(!d||DIRECT_PHASES.has(d.phase))s.hints=Math.max(Number(s.hints)||0,Math.max(1,Math.min(2,Number(d&&d.rung)||1)));save();render()}
function directFull(goal,n){returnToFullSupport(goal,n.id);let d=goal.session.direct;if(d&&d.question&&ladderRung(goal,n.id,d.question)>=1)return openDirect(goal,n.id,d.phase,d.question,d.source_attempt_id,{trigger:'direct_full'});goal.session.direct=null;startTeach(goal,n.id)}
// Lote 2b4 4: «Seguir con otro tema» pasa por dailyTurn si hay sesión de hoy. Deja el tema pendiente (no lo reabre en modo aprender): si no hay otro tema, la sesión va al cierre.
// Lote 5b 4: si no queda otro tema pendiente, «Seguir con otro tema» cierra la sesión (no deja en Hoy «Sin temas siguientes»).
function otherTopicLeft(goal,id){const next=selectTutorAction(goal,now(),{reselect:true});return Boolean(next&&next.node_id&&next.node_id!==id)}
function directOther(goal){let d=goal.session.direct,id=d&&d.node_id||goal.session.node;if(d&&d.status==='ready'&&d.rung===3)ladderRegenerate(goal,d);goal.session.direct=null;if(!otherTopicLeft(goal,id)){continuePending(goal);page='session_close';save();render();return}dailyTurn(goal,()=>continuePending(goal))}
async function directTeachingView(b,goal,n){
 let s=goal.session,d=s.direct,rung=Number(d.rung)||1;b.append(E('h3',rung===2?'Te lo explico de otra forma':rung===3&&d.status==='prereq'?'Primero conviene: '+(goal.nodes.find(x=>x.id===d.dep)?.name||'un tema previo'):rung===3&&d.status!=='exhausted'?'Respuesta comentada':'Vamos a construirlo'),X('small','Tu pregunta: '+d.question_prompt));
 if(d.reason)b.append(X('p',d.reason));
 if(d.status==='exhausted'){b.append(E('p','Ya probamos varias formas de explicarlo. La pregunta queda para repasarla más adelante.'),B('Seguir con otro tema',()=>directOther(goal)));return}
 if(d.status==='prereq'){b.append(E('p','Este tema se apoya en uno que aún no está firme. Verlo primero suele destrabar esta pregunta.'),B('Ir a ese tema',()=>{s.direct=null;s.hints=0;s.hint_level_max=null;save();startTeach(goal,n.id)}),B('Seguir con otro tema',()=>directOther(goal),true));return}
 if(d.status==='pending'){let label=rung===2?'Preparando otra explicación…':rung===3?'Preparando la respuesta comentada…':'Preparando una explicación corta…';b.append(E('p',label));const at=viewKey();let ran=await task(label,async()=>{await fetchDirect(goal,n)});if(!ran){markViewPending(goal,n.id);b.append(E('p','Hay otra acción en curso; esta explicación se prepara en cuanto termine.'));return}if(goal===g()&&s.direct===d&&d.status==='pending'){d.status='failed';save()}if(goal===g()&&s.direct===d&&d.status==='failed')note(rung===1?'No pude preparar la explicación ahora.':'No pude preparar este apoyo ahora.',true);renderAt(at);return}
 if(d.status==='failed'||!d.package){b.append(E('p',rung===1?'No pude preparar la explicación ahora.':'No pude preparar este apoyo ahora.'));if(d.trigger==='first_error'&&s.short_offer&&s.short_offer.node_id===n.id){let o=s.short_offer;b.append(B('Trabajarlo a fondo (unos 5 minutos)',()=>{s.short_offer=null;s.direct=null;save();openIntervention(goal,o.node_id,o.phase,o.answer,o.result,o.event)}),B('Seguir y volver otro día',()=>{s.short_offer=null;s.direct=null;save();dailyTurn(goal,()=>continuePending(goal))},true),B('Reintentar',()=>{d.status='pending';d.package=undefined;save();render()},true));return}
 if(rung===1)b.append(B('Ver la lección completa',()=>directFull(goal,n)),B('Reintentar',()=>{d.status='pending';d.package=undefined;save();render()},true));else b.append(B('Reintentar',()=>{d.status='pending';d.package=undefined;save();render()}),B('Seguir con otro tema',()=>directOther(goal),true));return}
 let pk=d.package;uncheckedNote(b,pk.content_check);
 if(rung===3){if(!d.exposed){d.exposed=true;noteTeachingExposure(goal,n.id,now());save()}b.append(E('h3','La respuesta'),X('p',pk.model_answer),E('h3','Por qué'));pk.why.forEach((t,i)=>b.append(X('p',(i+1)+'. '+t)));b.append(E('small','Leer la respuesta es exposición, no dominio. Esta pregunta se repasará más adelante.'),B('Seguir con otro tema',()=>directOther(goal)),B('Ver la lección de nuevo',()=>ladderRelearn(goal,n),true));return}
 let stage=Math.max(0,Number(d.stage)||0),total=pk.steps.length,go=to=>{d.stage=to;save();render()};
 if(stage>=1&&!d.exposed){d.exposed=true;noteTeachingExposure(goal,n.id,now());save()}
 if(stage===0){b.append(E('h3','Lo que hace falta para responder'));pk.needs.forEach(x=>b.append(X('p','• '+x)));b.append(B('Empezar',()=>go(1)));return}
 if(stage<=total){b.append(E('h3','Paso '+stage+' de '+total),X('p',pk.steps[stage-1].body),B('Siguiente',()=>go(stage+1)));return}
 if(stage===total+1){b.append(E('h3','Un ejemplo parecido'),X('p',pk.worked.prompt));pk.worked.steps.forEach((t,i)=>b.append(X('p',(i+1)+'. '+t)));b.append(B('Siguiente',()=>go(total+2)));return}
 let lesson=goal.lessons&&goal.lessons[n.id];if(rung===2&&d.fade_open&&lesson&&lesson.worked&&typeof lesson.worked==='object'&&await workedStage(b,goal,n,lesson,true))return;if(rung===2&&d.fade_open&&lesson&&lesson.faded&&typeof lesson.faded==='object'&&await fadedStage(b,goal,n,lesson,true))return;
 let canClimb=ladderRung(goal,n.id,d.question)<ladderMaxFor(d.phase),other=()=>B('Explícamelo de otra forma',()=>ladderAdvance(goal,'check_failed',{misconception:d.check_misconception}),true),
  fade=()=>rung===2&&lesson&&((lesson.worked&&typeof lesson.worked==='object'&&!lesson.worked_done&&!lesson.worked_skipped)||(lesson.faded&&typeof lesson.faded==='object'&&!lesson.faded_done&&!lesson.faded_skipped))?[E('p','Si quieres, practica con un ejemplo con huecos antes de volver.'),B('Probar un ejemplo con huecos',()=>{d.fade_open=true;save();render()},true)]:[];
 b.append(E('h3','Comprueba una idea'),E('small','Es práctica con apoyo: no cuenta como dominio.'));
 let done=(goal.events||[]).find(e=>e&&e.type==='DIRECT_CHECK'&&e.item_id===pk.check.item_id);
 if(done){b.append(E('p',({CORRECT:'Acertaste la comprobación.',MISCONCEPTION:'La comprobación no coincidió.',UNKNOWN:'La comprobación quedó sin respuesta.'})[done.status]||''),...fade(),B(returnLabel(d),()=>directReturn(goal)));if(done.status==='MISCONCEPTION'&&canClimb)b.append(other())}
 else{const skip=B('Saltar la comprobación',()=>directReturn(goal),true);renderPlacementItem(b,goal,pk.check,{route:'/api/teach/direct/answer',apply:(g1,it,result,attemptId,selected,conf)=>applyDirectCheck(g1,n.id,it,result,attemptId,selected,conf),after:({result})=>{skip.remove?.();let box=E('div');box.append(...fade(),B(returnLabel(d),()=>directReturn(goal)));if(result&&result.status==='MISCONCEPTION'&&canClimb)box.append(other());return box}});b.append(skip)}
}
async function stepLessonView(b,goal,n,l){let st=stepState(goal,n.id),total=l.steps.length,more=()=>b.append(B('Ver la explicación completa',()=>{l.steps_skipped=true;goal.session.step=null;save();render()},true));groundingBadge(b,l);sourcesOffer(b,goal,n);if(st.stage==='done'||st.index>=total){if(workedAllowed(l)){if(await workedStage(b,goal,n,l))return}if(fadedAllowed(l)){if(await fadedStage(b,goal,n,l))return}let skipped=st.unresolved.length;b.append(E('h3','Terminamos las ideas de este tema'),E('p',skipped?`Hay ${skipped} idea(s) que aún no quedaron firmes. No pasa nada: las volveremos a comprobar al practicar.`:'Cada idea quedó comprobada. Ahora lo intentas por tu cuenta.'));if(skipped&&!topContext(goal))st.unresolved.slice(0,2).forEach(sid=>{let step=(l.steps||[]).find(x=>x&&x.step_id===sid);if(!step||!step.check||!String(step.check.prompt||'').trim()||ladderRung(goal,n.id,{prompt:String(step.check.prompt)})>=LADDER_STEP_MAX)return;b.append(X('small','Idea: '+richClip(step.check.prompt,160)),B('Explícame esto de otra forma',()=>stepOtherWay(goal,n,step),true))});b.append(B('Ahora lo intento',()=>finishStepLesson(goal,n.id)));return}
 let step=currentStep(goal,n.id);studyFocusActivity('step:'+n.id+':'+st.index+':'+st.stage+':'+(st.repair?'r':'p'),null);if(b.stageEl)b.stageEl.textContent=`${n.name} · ${lessonProgress(goal,n.id).current_label} · paso ${st.index+1} de ${total}${st.repair?' · otra forma de verlo':''}`;
 if(st.stage==='predict'){let guess=E('textarea'),conf=confidenceSelect(),sure=E('details');sure.className='think-aloud';sure.append(E('summary','¿Qué tan seguro estás?'),conf);guess.placeholder='Tu intuición, aunque no estés seguro.';b.append(X('h3',step.predict.prompt),guess,sure,B('Ver el paso',()=>{submitStepPrediction(goal,n.id,guess.value,conf.value);render()}),B('No sé; muéstramelo',()=>{submitStepPrediction(goal,n.id,'',null);render()},true));more();return}
 if(st.stage==='teach'){if(st.repair)b.append(X('p',st.repair.body));else b.append(E('small','Así se resuelve lo que anticipabas:'),X('p',step.resolution),X('p',step.body));b.append(B('Comprobar que quedó claro',()=>{openStepCheck(goal,n.id);render()}));more();return}
 if(st.stage==='check'){let item=activeStepCheck(goal,n.id);renderPlacementItem(b,goal,item,{route:'/api/lesson/step/answer',apply:(g1,it,result,attemptId,selected,conf,why)=>applyStepCheck(g1,n.id,it,result,attemptId,selected,conf,why)});return}
 if(st.stage==='repair'){const at=viewKey();let ok=false,ran=await task('Preparando otra forma de explicarlo…',async()=>{ok=await fetchStepRepair(goal,n,l)});if(!ran){markViewPending(goal,n.id);b.append(E('p','Hay otra acción en curso; la otra explicación llega en cuanto termine.'));return}if(ok){renderAt(at);return}b.append(E('p','No pude preparar otra explicación ahora.'),B('Reintentar',()=>render()),B('Seguir de todos modos',()=>{markStepUnresolved(goal,n.id,'repair_unavailable');render()},true));more()}}
const MIXED_VERSION='spaced_practice_v1',MIXED_MAX=4,MIXED_MIN=2,COMPOSE_MAX=3,REVIEW_FRAGILE_CONFIDENCE=50,REVIEW_COMMITTED_CONFIDENCE=70;
function nextReviewStep(step,pass,helpUsed=0,confidence=null){let cur=Math.max(0,Math.min(INTERVALS.length-1,Number.isInteger(step)?step:0)),c=normalizeLearnerConfidence(confidence);if(pass){if((Number(helpUsed)||0)>0)return cur;if(c!==null&&c<REVIEW_FRAGILE_CONFIDENCE)return cur;return Math.min(INTERVALS.length-1,cur+1)}if(c!==null&&c>=REVIEW_COMMITTED_CONFIDENCE)return 0;return Math.floor(cur/2)}
function lapseReview(goal,id,at){let r=(goal.reviews||[]).find(x=>x&&x.id===id);if(!r)return false;let ns=nextReviewStep(r.step,false,0,null),due=at+INTERVALS[ns]*DAY;if(ns>=r.step&&r.due<=due)return false;r.step=Math.min(r.step,ns);r.due=Math.min(r.due,due);return true}
// adaptive_schedule_v1: intervalo por tema, factor personal, crédito jerárquico (solo fechas) y tope diario. Ver docs/adaptive_schedule_v1.md.
const SCHEDULE_VERSION='adaptive_schedule_v1',SCHEDULE_DEFAULT_MAX_DAYS=180,SCHEDULE_MIN_NODE=2,SCHEDULE_MIN_PERSONAL=20,SCHEDULE_WINDOW=60,SCHEDULE_TARGET=0.875,SCHEDULE_FACTOR_MIN=0.6,SCHEDULE_FACTOR_MAX=1.6,SCHEDULE_STRETCH_MIN=0.5,SCHEDULE_STRETCH_MAX=2,CREDIT_FRACTION=0.5,CREDIT_MAX_DAYS=14,CREDIT_MAX_PER_CYCLE=2,CREDIT_PAST_DAYS=3,CREDIT_AHEAD_DAYS=7,SCHEDULE_RECOVERY=1.12,SCHEDULE_GROWTH_FLOOR=0.3,SCHEDULE_NODE_WINDOW=12,SCHEDULE_AGING_DAYS=14;
const schedClamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x)),schedRound2=x=>Math.round(x*100)/100,schedNum=x=>String(schedRound2(x)).replace('.',',');
function scheduleConfig(goal){let c=goal&&goal.schedule_config&&typeof goal.schedule_config==='object'?goal.schedule_config:{},int=(v,lo,hi,d)=>Number.isInteger(v)&&v>=lo&&v<=hi?v:d,target=(()=>{try{return dailyTarget()}catch(e){return DEFAULT_DAILY_TARGET}})();return {max_days:int(c.max_days,30,365,SCHEDULE_DEFAULT_MAX_DAYS),daily_cap:int(c.daily_cap,1,50,schedClamp(Math.round(target/2),3,10))}}
// Repasos válidos para el modelo: diferidos, sin ayuda, no UNKNOWN, no auditoría, vigentes tras correcciones, un intento una sola vez. `extra` permite incluir un evento aún no guardado.
function scheduleEntries(goal,extra=null){
 let list=(Array.isArray(goal?.events)?goal.events:[]).concat(extra?[extra]:[]).filter(e=>e&&typeof e==='object'&&e.type==='EVIDENCE'&&e.phase==='REVIEW'&&e.node_id&&!e.audit_only);
 let seen=new Set(),out=[];
 effectiveEvidence(list).forEach((e,i)=>{
  let st=resultStatus(e.result??e.status),id=typeof e.attempt_id==='string'&&e.attempt_id?e.attempt_id:null,at=Number(e.timestamp??e.at);
  if(st==='UNKNOWN'||!id||e.temporal_classification!=='DELAYED_RETRIEVAL_OBSERVED'||!Number.isFinite(at)||(Number(e.help_used)||0)>0||seen.has(id))return;
  seen.add(id);
  let sched=Number(e.due_at)-Number(e.last_exposure_at),delay=Number(e.delay_ms_from_last_exposure),L=Number.isFinite(sched)&&sched>0&&Number.isFinite(delay)&&delay>0?delay/sched:1;
  out.push({id,node_id:e.node_id,at,i,pass:st==='CORRECT',conf:normalizeLearnerConfidence(e.learner_confidence),late:schedClamp(L,0.5,2),delay_days:Number.isFinite(delay)?Math.round(delay/DAY):null,state:e.review_schedule_state||null})});
 return out.sort((a,b)=>a.at-b.at||a.i-b.i)
}
function scheduleNodeModel(entries){
 let stretch=1,diff=0.5,n=entries.length;
 for(const e of entries.slice(-SCHEDULE_NODE_WINDOW)){
  if(e.pass){if(e.conf!==null&&e.conf<REVIEW_FRAGILE_CONFIDENCE)continue;let g=1+0.1*Math.max(SCHEDULE_GROWTH_FLOOR,1-diff)*e.late;if(stretch<1)g=Math.max(g,SCHEDULE_RECOVERY);stretch*=g;diff=Math.max(0,diff-0.1)}
  else{stretch*=0.8;diff=Math.min(1,diff+0.2)}
  stretch=schedClamp(stretch,SCHEDULE_STRETCH_MIN,SCHEDULE_STRETCH_MAX)}
 return {n,active:n>=SCHEDULE_MIN_NODE,stretch:n>=SCHEDULE_MIN_NODE?Math.round(stretch*1000)/1000:1,difficulty:n?schedRound2(diff):null}
}
function schedulePersonal(goal,extra=null){
 let xs=scheduleEntries(goal,extra).filter(e=>e.state==='AT_DUE'||e.state==='AFTER_DUE').slice(-SCHEDULE_WINDOW),n=xs.length,c=xs.filter(e=>e.pass).length;
 if(n<SCHEDULE_MIN_PERSONAL)return {factor:1,n,correct:c,rate:n?c/n:null,active:false,needed:SCHEDULE_MIN_PERSONAL};
 let rate=c/n;return {factor:schedRound2(schedClamp(1+2*(rate-SCHEDULE_TARGET),SCHEDULE_FACTOR_MIN,SCHEDULE_FACTOR_MAX)),n,correct:c,rate,active:true,needed:SCHEDULE_MIN_PERSONAL}
}
function scheduleInterval(goal,id,step,extra=null){
 let cfg=scheduleConfig(goal),cur=Math.max(0,Math.min(INTERVALS.length-1,Number.isInteger(step)?step:0)),base=INTERVALS[cur],all=scheduleEntries(goal,extra),node=scheduleNodeModel(all.filter(e=>e.node_id===id)),pers=schedulePersonal(goal,extra);
 return {days:schedClamp(Math.round(base*node.stretch*pers.factor),1,cfg.max_days),base_days:base,stretch:node.stretch,difficulty:node.difficulty,node_reviews:node.n,personal_factor:pers.factor,personal_reviews:pers.n}
}
function scheduleReasonText(event,sched,step){
 let days=sched.days,delay=Number.isFinite(Number(event.delay_ms_from_last_exposure))?Math.round(Number(event.delay_ms_from_last_exposure)/DAY):null,res=event.result==='CORRECT',help=(Number(event.help_used)||0)>0,conf=normalizeLearnerConfidence(event.learner_confidence),extra=sched.personal_factor!==1?` (ajuste personal ×${schedNum(sched.personal_factor)})`:'';
 if(!res)return `Fallaste: el siguiente repaso baja a ${days} ${days===1?'día':'días'}${extra}.`;
 if(help)return `Acertaste con ayuda: no alarga; se repite en ${days} ${days===1?'día':'días'}${extra}.`;
 if(conf!==null&&conf<REVIEW_FRAGILE_CONFIDENCE)return `Acertaste con poca seguridad: mismo intervalo, ${days} ${days===1?'día':'días'}${extra}.`;
 return `Acertaste${event.temporal_classification==='DELAYED_RETRIEVAL_OBSERVED'&&delay!==null&&delay!==undefined?` tras ${delay} ${delay===1?'día':'días'}`:''} → ${days} ${days===1?'día':'días'}${extra}.`
}
// Fija la próxima fecha tras un repaso respondido (el evento ya está o se añade virtualmente) y deja la nota de motivo.
function scheduleAfterReview(goal,id,r,event){
 let sched=scheduleInterval(goal,id,r.step,event);r.due=event.timestamp+sched.days*DAY;r.deferrals=[];
 r.schedule_note={version:SCHEDULE_VERSION,attempt_id:event.attempt_id||null,due:r.due,interval_days:sched.days,base_days:sched.base_days,stretch:sched.stretch,personal_factor:sched.personal_factor,reason:scheduleReasonText(event,sched,r.step)};
 return sched
}
// Crédito implícito: SOLO retrasa la fecha de prerrequisitos directos de la misma meta. No toca evidencia, cobertura, peldaño ni historial.
function creditEligible(event){if(!event||event.result!=='CORRECT'||event.phase!=='REVIEW'||event.temporal_classification!=='DELAYED_RETRIEVAL_OBSERVED'||(Number(event.help_used)||0)>0||event.audit_only)return false;let conf=normalizeLearnerConfidence(event.learner_confidence);return conf===null||conf>=REVIEW_FRAGILE_CONFIDENCE}
function creditPrerequisites(goal,id,event){
 let applied=[];
 if(!creditEligible(event))return applied;
 let node=(goal.nodes||[]).find(n=>n&&n.id===id),ids=new Set((goal.nodes||[]).map(n=>n.id)),at=event.timestamp,cfg=scheduleConfig(goal);
 if(!node||!event.attempt_id||!Number.isFinite(at))return applied;
 goal.events=Array.isArray(goal.events)?goal.events:[];
 for(const pid of [...new Set(node.prerequisites||[])].sort()){
  if(pid===id||!ids.has(pid))continue;
  let p=(goal.reviews||[]).find(x=>x&&x.id===pid);if(!p||!Number.isFinite(p.due)||p.due<at-CREDIT_PAST_DAYS*DAY||p.due>at+CREDIT_AHEAD_DAYS*DAY)continue;
  p.deferrals=Array.isArray(p.deferrals)?p.deferrals:[];
  if(p.deferrals.some(d=>d&&d.source_attempt_id===event.attempt_id)||p.deferrals.length>=CREDIT_MAX_PER_CYCLE)continue;
  let from=p.deferrals.length?p.deferrals[0].from_due:p.due,ref=Number.isFinite(p.last_exposure_at)?p.last_exposure_at:Number.isFinite(p.scheduled_at)?p.scheduled_at:from-DAY,orig=Math.max(1,Math.round((from-ref)/DAY)),used=p.deferrals.reduce((s,d)=>s+(Number(d.days)||0),0),days=Math.min(CREDIT_MAX_DAYS,Math.floor(CREDIT_FRACTION*orig),orig-used);
  let newDue=Math.max(p.due,at)+days*DAY;if((newDue-ref)/DAY>cfg.max_days)days=Math.floor(cfg.max_days-(Math.max(p.due,at)-ref)/DAY);
  if(!(days>=1))continue;newDue=Math.max(p.due,at)+days*DAY;
  let name=node.name||id,rec={at,source_node_id:id,source_attempt_id:event.attempt_id,from_due:p.due,to_due:newDue,days,reason:`Aplazado ${days} ${days===1?'día':'días'} porque practicaste «${name}», que depende de este tema.`};
  p.deferrals.push(rec);p.due=newDue;
  goal.events.push({type:'REVIEW_DEFERRED',review_node_id:pid,source_node_id:id,source_attempt_id:event.attempt_id,from_due:rec.from_due,to_due:rec.to_due,days,at,policy_version:SCHEDULE_VERSION,creates_evidence:false});
  applied.push({...rec,review_node_id:pid})}
 return applied
}
// Una corrección manual que deja de ser un acierto válido revoca los aplazamientos que ese intento concedió.
function revokeDeferrals(goal,sourceAttempt,at=now()){
 let out=[];goal.events=Array.isArray(goal.events)?goal.events:[];
 for(const p of goal.reviews||[]){
  if(!p||!Array.isArray(p.deferrals))continue;
  let idx=p.deferrals.findIndex(d=>d&&d.source_attempt_id===sourceAttempt);if(idx<0)continue;
  let d=p.deferrals[idx],delta=d.to_due-d.from_due;p.deferrals.splice(idx,1);
  if(Number.isFinite(p.due)&&p.due>=d.to_due){p.due-=delta;for(const later of p.deferrals.slice(idx)){later.from_due-=delta;later.to_due-=delta}}
  goal.events.push({type:'REVIEW_DEFERRAL_REVOKED',review_node_id:p.id,source_node_id:d.source_node_id,source_attempt_id:sourceAttempt,from_due:d.from_due,to_due:d.to_due,days:d.days,at,policy_version:SCHEDULE_VERSION,creates_evidence:false});
  out.push(p.id)}
 return out
}
const TEMPORAL_COPY_FIELDS=['temporal_classification','temporal_policy_version','delay_ms_from_origin','delay_ms_from_last_exposure','last_exposure_at','due_at','review_schedule_state','exposure_before_response'];
function reviewCorrectionSync(goal,id,originalEvent,correctedEvent,originalAttempt){
 if(!originalEvent||!correctedEvent||originalEvent.phase!=='REVIEW')return;
 let entry=(goal.events||[]).find(x=>x&&x.type==='EVIDENCE'&&x.attempt_id===correctedEvent.attempt_id);
 for(const k of TEMPORAL_COPY_FIELDS)if(originalEvent[k]!==undefined){correctedEvent[k]=originalEvent[k];if(entry)entry[k]=originalEvent[k]}
 if(!creditEligible(entry||correctedEvent))revokeDeferrals(goal,originalAttempt);
 let r=(goal.reviews||[]).find(x=>x&&x.id===id);if(r&&r.schedule_note&&r.schedule_note.attempt_id===originalAttempt)delete r.schedule_note
}
function reviewOriginalDue(r){let d=Array.isArray(r?.deferrals)?r.deferrals:[],last=d.at(-1);return d.length&&last&&d[0]&&Number.isFinite(d[0].from_due)&&last.to_due===r.due?d[0].from_due:r?.due}
function studyFocus(goal){try{let s=goal.session||{};return s.node&&s.mode&&s.mode!=='DIAGNOSTIC'?s.node:(nextNode(goal)||{}).id||null}catch(e){return null}}
function reviewIntervalDays(r){let ref=Number.isFinite(r?.last_exposure_at)?r.last_exposure_at:Number.isFinite(r?.scheduled_at)?r.scheduled_at:null;return ref===null||!Number.isFinite(r?.due)?1:Math.max(1,(r.due-ref)/DAY)}
// Cola del día: nada se pierde ni se reescribe; solo se decide cuáles se ofrecen hoy.
function reviewQueue(goal,at=now(),opts={}){
 let cfg=scheduleConfig(goal),ids=new Set((goal.nodes||[]).map(n=>n.id)),due=(goal.reviews||[]).filter(r=>r&&ids.has(r.id)&&Number.isFinite(r.due)&&r.due<=at),
  day=dailyDate(at),done=new Set(effectiveEvidence((goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.phase==='REVIEW'&&!e.audit_only)).filter(e=>e.attempt_id&&resultStatus(e.result??e.status)!=='UNKNOWN'&&Number.isFinite(Number(e.timestamp))&&dailyDate(Number(e.timestamp))===day).map(e=>e.attempt_id)),
  remaining=Math.max(0,cfg.daily_cap-done.size),focusId=opts.focus!==undefined?opts.focus:studyFocus(goal),focusNode=focusId?(goal.nodes||[]).find(n=>n.id===focusId):null,boost=new Set(focusNode?focusNode.prerequisites||[]:[]),
  byDue=(a,b)=>a.due-b.due||String(a.id).localeCompare(String(b.id)),
  score=r=>(at-r.due)/(reviewIntervalDays(r)*DAY)+(at-r.due)/(SCHEDULE_AGING_DAYS*DAY),
  ordered=[...due].sort((a,b)=>boost.has(b.id)-boost.has(a.id)||score(b)-score(a)||byDue(a,b)),overflow=due.length>remaining,
  todayRs=overflow?ordered.slice(0,remaining).sort(byDue):[...due].sort(byDue),todaySet=new Set(todayRs.map(r=>r.id)),
  later=ordered.filter(r=>!todaySet.has(r.id)).map((r,i)=>({id:r.id,estimated_for:dailyDate(at+(1+Math.floor(i/Math.max(1,cfg.daily_cap)))*DAY)}));
 return {version:SCHEDULE_VERSION,cap:cfg.daily_cap,done_today:done.size,remaining,due_total:due.length,today:todayRs.map(r=>r.id),later,ordered:ordered.map(r=>r.id),offer:remaining>0?(overflow?ordered:todayRs).map(r=>r.id):[]}
}
function queueText(q){let n=q.due_total,m=q.today.length;if(!n)return 'No hay repasos vencidos.';return `${n} ${n===1?'repaso vencido':'repasos vencidos'}; hoy ${m===1?'va':'van'} ${m}`+(q.later.length?` (${q.later.length} ${q.later.length===1?'queda pendiente':'quedan pendientes'} para los días siguientes, según prioridad y sin fecha comprometida)`:'')+(q.done_today?` · ya hiciste ${q.done_today} hoy`:'')+'.'}
function personalText(p){return p.active?`Ajuste personal de repasos: ×${schedNum(p.factor)}, calculado con ${p.n} repasos vencidos (${Math.round(p.rate*100)} % de acierto; objetivo 85–90 %).`:`Ajuste personal de repasos: aún ninguno (×1), ${p.n} de ${p.needed} repasos vencidos necesarios.`}
function reviewReasonText(r){
 if(!r)return '';let last=Array.isArray(r.deferrals)&&r.deferrals.length?r.deferrals.at(-1):null;if(last&&last.reason&&last.to_due===r.due)return last.reason;
 let h=Array.isArray(r.history)?r.history.at(-1):null,n=r.schedule_note&&typeof r.schedule_note==='object'?r.schedule_note:null;if(n&&h&&n.attempt_id&&n.attempt_id===h.attempt_id&&n.reason&&n.due===r.due)return n.reason;
 return h?`Repaso programado según tu escalera (${Math.round(reviewIntervalDays(r))} días).`:'Primer repaso: poco después de aprenderlo.'
}
function upcomingReviews(goal,at=now(),limit=5){let names=new Map((goal.nodes||[]).map(n=>[n.id,n.name||n.id]));return (goal.reviews||[]).filter(r=>r&&names.has(r.id)&&Number.isFinite(r.due)&&r.due>at).sort((a,b)=>a.due-b.due||String(a.id).localeCompare(String(b.id))).slice(0,limit).map(r=>({id:r.id,name:names.get(r.id),due:r.due,reason:reviewReasonText(r)}))}
function scheduleSummary(goal,at=now()){let q=reviewQueue(goal,at);return {version:SCHEDULE_VERSION,personal:schedulePersonal(goal),due_total:q.due_total,today:q.today.length,later:q.later.length,cap:q.cap}}
function schedulePanel(box,goal){
 let q=reviewQueue(goal,now(),{focus:goal.session&&goal.session.mode!=='DIAGNOSTIC'?goal.session.node:null}),panel=E('section');panel.className='schedule-panel';panel.setAttribute?.('aria-label','Calendario de repasos');
 panel.append(E('p',queueText(q)),E('p',personalText(schedulePersonal(goal))));
 let up=upcomingReviews(goal);if(up.length){let list=E('ul');list.className='schedule-list';for(let u of up){let li=E('li');li.append(X('strong',u.name),X('span',' · '+new Date(u.due).toLocaleDateString('es-MX')+' · '+u.reason));list.append(li)}panel.append(list)}
 box.append(panel)
}
function mixedCandidates(goal,at=now(),confusable=null){let seen=new Set(),pool=[];for(let n of goal.nodes){let r=(goal.reviews||[]).find(x=>x&&x.id===n.id),exposed=lastExposure(goal,n.id)>0;if(!exposed||!(r||verified(goal,n.id)))continue;if(seen.has(n.id))continue;seen.add(n.id);pool.push({id:n.id,due:r&&r.due<=at?r.due:null,exposure:lastExposure(goal,n.id)})}pool.sort((a,b)=>(confusable?(confusable.has(a.id)?0:1)-(confusable.has(b.id)?0:1):0)||(a.due===null)-(b.due===null)||(a.due??0)-(b.due??0)||a.exposure-b.exposure||String(a.id).localeCompare(String(b.id)));return pool.slice(0,MIXED_MAX).map(x=>x.id)}
// contrast_interleave_v1: el contraste es exposición formativa. Solo cambia el orden de la práctica intercalada.
const CONTRAST_VERSION='contrast_interleave_v1';
function contrastNodeIds(goal){let ids=new Set();for(const e of goal?.events||[]){if(!e||e.type!=='CONTRAST_SHOWN')continue;if(e.node_id)ids.add(e.node_id);if(e.confused_node_id)ids.add(e.confused_node_id)}return ids}
function contrastEvents(goal,item,attemptId,at=now()){let pairs=Array.isArray(item?.contrast)?item.contrast.filter(p=>p&&p.pair_id):[];if(!pairs.length)return [];let done=new Set((goal?.events||[]).filter(e=>e&&e.type==='CONTRAST_SHOWN'&&e.attempt_id===attemptId).map(e=>e.pair_id));return pairs.filter(p=>!done.has(p.pair_id)).map(p=>({type:'CONTRAST_SHOWN',version:CONTRAST_VERSION,node_id:item.node_id,pair_id:p.pair_id,confused_node_id:p.confused_node_id,confused_ref:p.confused_ref,attempt_id:attemptId,at,creates_evidence:false}))}
function orderDiscriminationItems(items,nodeIds){let rank=id=>{let i=nodeIds.indexOf(id);return i<0?99:i};return items.map((x,i)=>[x,i]).sort((a,b)=>rank(a[0].node_id)-rank(b[0].node_id)||a[1]-b[1]).map(([x])=>x)}
function contrastAfter({goal,item,attemptId,done}){let names=(item.contrast||[]).filter(p=>p&&p.pair_id).map(p=>(goal.nodes||[]).find(n=>n.id===p.confused_node_id)?.name||p.confused_node_id);if(!names.length)return null;let evs=contrastEvents(goal,item,attemptId,now());if(evs.length){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push(...evs);save()}let box=E('div');box.append(E('small','Compara con: '+[...new Set(names)].join(', ')+'. Es exposición formativa: no cuenta como dominio.'),B('Siguiente',done));return box}
function mixedAvailable(goal){return !goal.mixed&&!goal.beto&&!goal.challenge&&!goal.production&&mixedCandidates(goal).length>=MIXED_MIN}
const ERROR_HUNT_MAX=3;
function errorHuntAvailable(goal){return !goal.mixed&&!goal.beto&&!goal.challenge&&!goal.production&&mixedCandidates(goal).length>=1}
function compositionChains(goal,at=now()){let chains=Array.isArray(goal.graph?.chains)?goal.graph.chains.filter(c=>c&&c.chain_id&&c.node_id):[];if(!chains.length)return [];let order=mixedCandidates({...goal,nodes:goal.nodes.filter(n=>chains.some(c=>c.node_id===n.id))},at),rank=id=>{let i=order.indexOf(id);return i<0?99:i};return [...chains].filter(c=>lastExposure(goal,c.node_id)>0).sort((a,b)=>rank(a.node_id)-rank(b.node_id)||String(a.chain_id).localeCompare(String(b.chain_id))).filter((c,i,a)=>a.findIndex(x=>x.node_id===c.node_id)===i).slice(0,COMPOSE_MAX).map(c=>c.chain_id)}
function compositionAvailable(goal){return !goal.mixed&&!goal.beto&&!goal.challenge&&!goal.production&&compositionChains(goal).length>=1}
function startMixed(goal,kind='discrimination',src=null){if(kind==='confirm'){if(!src||!src.node_id||!src.source_attempt_id)throw policyError('MIXED_UNAVAILABLE','Falta el origen de la confirmación.');if((goal.events||[]).some(e=>e&&e.type==='CONFIRMATION'&&e.confirms_attempt_id===src.source_attempt_id))throw policyError('ALREADY_CONFIRMED','Esa práctica ya tiene confirmación.');goal.mixed={version:MIXED_VERSION,kind,id:newId('mixed'),node_ids:[src.node_id],items:null,index:0,results:[],status:'active',source_type:src.source_type,source_attempt_id:src.source_attempt_id};save();return goal.mixed}if(kind==='error_hunt'){let ids=mixedCandidates(goal).slice(0,ERROR_HUNT_MAX);if(!ids.length)throw policyError('MIXED_UNAVAILABLE','Aún no hay un tema aprendido para buscar un error.');goal.mixed={version:MIXED_VERSION,kind,id:newId('mixed'),node_ids:ids,items:null,index:0,results:[],status:'active'};save();return goal.mixed}if(kind==='composition'){let chain_ids=compositionChains(goal);if(!chain_ids.length)throw policyError('MIXED_UNAVAILABLE','Aún no hay cadenas de razonamiento para componer.');goal.mixed={version:MIXED_VERSION,kind,id:newId('mixed'),chain_ids,node_ids:chain_ids.map(id=>goal.graph.chains.find(c=>c.chain_id===id).node_id),items:null,index:0,results:[],status:'active'};save();return goal.mixed}let ids=mixedCandidates(goal,now(),contrastNodeIds(goal));if(ids.length<MIXED_MIN)throw policyError('MIXED_UNAVAILABLE','Aún no hay suficientes temas aprendidos para intercalar.');goal.mixed={version:MIXED_VERSION,kind:'discrimination',id:newId('mixed'),node_ids:ids,items:null,index:0,results:[],status:'active'};save();return goal.mixed}
function applyDiscrimination(goal,item,result,attemptId,selected,confidence,reasoning=''){let m=goal.mixed;if(!m||m.status!=='active'||!Array.isArray(m.items))throw policyError('STALE_MIXED','Esta práctica ya no está activa.');goal.events=Array.isArray(goal.events)?goal.events:[];let confirming=m.kind==='confirm',evType=confirming?'CONFIRMATION':m.kind==='composition'?'COMPOSITION':'DISCRIMINATION',hunted=m.kind==='error_hunt';if(goal.events.some(e=>e&&(e.type==='DISCRIMINATION'||e.type==='COMPOSITION'||e.type==='CONFIRMATION')&&e.attempt_id===attemptId))return false;let expected=m.items[m.index];if(!expected||expected.item_id!==item.item_id)throw policyError('STALE_MIXED','Esta pregunta ya no está activa.');if(!result||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(result.status)||result.item_id!==item.item_id||result.node_id!==item.node_id)throw policyError('INVALID_MIXED_RESULT','La corrección no corresponde a la pregunta.');let conf=selected===null?null:normalizeLearnerConfidence(confidence),at=now();markReviewExposure(goal,item.node_id,at);goal.events.push({type:evType,...(m.kind==='composition'?{chain_id:item.chain_id||null}:{}),...(hunted?{variant:'error_hunt'}:{}),...(confirming?{confirms_type:m.source_type,confirms_attempt_id:m.source_attempt_id}:{}),node_id:item.node_id,item_id:item.item_id,attempt_id:attemptId,session_id:m.id,status:result.status,confusion:String(result.selected_misconception||'').slice(0,300),learner_confidence:conf,calibration_signal:calibrationSignal(result.status,conf),reasoning_text:String(reasoning||'').trim().slice(0,1200),at,policy_version:MIXED_VERSION});m.results.push({item_id:item.item_id,node_id:item.node_id,status:result.status});if(result.status!=='CORRECT')lapseReview(goal,item.node_id,at);m.index+=1;if(m.index>=m.items.length)m.status='done';save();return true}
function lessonMaterial(l){return [l?.explanation,l?.example,l?.common_error,...(Array.isArray(l?.steps)?l.steps.flatMap(x=>[x.resolution,x.body]):[])].filter(Boolean).join(' ').slice(0,4000)}
function lessonRef(text){let h=0;for(let i=0;i<text.length;i++)h=(h*31+text.charCodeAt(i))|0;return 'l'+(h>>>0).toString(36)+'-'+text.length}
function graphState(goal){if(!goal.graph||typeof goal.graph!=='object')goal.graph={chains:[],extracted:{}};goal.graph.chains=Array.isArray(goal.graph.chains)?goal.graph.chains:[];goal.graph.extracted=goal.graph.extracted&&typeof goal.graph.extracted==='object'?goal.graph.extracted:{};return goal.graph}
function applyGraphExtraction(goal,nodeId,ref,res){let gr=graphState(goal),chains=Array.isArray(res?.chains)?res.chains.filter(c=>c&&c.chain_id&&c.node_id===nodeId&&Array.isArray(c.premises)&&c.premises.length>=2):[];for(let c of chains)if(!gr.chains.some(x=>x.chain_id===c.chain_id))gr.chains.push({chain_id:c.chain_id,node_id:c.node_id});gr.extracted[nodeId]=ref;save();return chains.length}
function extractLessonGraph(goal,id){try{let l=goal.lessons?.[id],n=goal.nodes.find(x=>x.id===id),material=lessonMaterial(l);if(!l||!n||!material||typeof fetch!=='function')return Promise.resolve(false);let ref=lessonRef(material);if(graphState(goal).extracted[id]===ref)return Promise.resolve(false);return api('/api/graph/extract',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:id,goal:goal.goal,name:n.name,material,lesson_ref:ref}).then(res=>{if(!store.goals.includes(goal))return false;applyGraphExtraction(goal,id,ref,res);return true}).catch(()=>false)}catch(e){return Promise.resolve(false)}}
function endMixed(goal){let m=goal.mixed;goal.mixed=null;let b=dailyCurrent(goal),was=b;if(m&&b&&b.kind==='mixed'&&m.status==='done'&&(m.kind===b.variant||(m.kind==='discrimination'&&b.variant==='discrimination')))dailyMark(goal,'mixed');save();dailyTurn(goal,()=>render(),was)}
async function fetchMixedItems(goal){let m=goal.mixed,nodes=m.node_ids.map(id=>goal.nodes.find(n=>n.id===id)).filter(Boolean).map(n=>({id:n.id,name:n.name,outcome:n.outcome})),comp=m.kind==='composition',hunt=m.kind==='error_hunt',conf=m.kind==='confirm',res=await api(comp?'/api/practice/compose':hunt?'/api/practice/error':conf?'/api/practice/confirm':'/api/practice/discriminate',conf?{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,goal:goal.goal,node:nodes[0],source_type:m.source_type}:comp?{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,goal:goal.goal,chain_ids:m.chain_ids}:{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,goal:goal.goal,nodes});if(goal!==g()||goal.mixed!==m)return false;m.content_check=res.content_check||null;m.items=Array.isArray(res.items)?res.items.filter(x=>x&&x.item_id&&m.node_ids.includes(x.node_id)&&(!comp||m.chain_ids.includes(x.chain_id))):[];if(!comp&&!hunt&&!conf)m.items=orderDiscriminationItems(m.items,m.node_ids);if(m.items.length<(comp||hunt||conf?1:MIXED_MIN)){m.items=null;return false}save();return true}
function applyErrorFix(goal,item,result,attemptId,text){let m=goal.mixed;if(!m||m.kind!=='error_hunt'||!Array.isArray(m.items)||!m.items.some(x=>x&&x.item_id===item.item_id))throw policyError('STALE_MIXED','Esta corrección ya no corresponde a una actividad activa.');if(!result||!['CORRECT','PARTIAL','MISCONCEPTION'].includes(result.status)||result.item_id!==item.item_id||result.node_id!==item.node_id)throw policyError('INVALID_MIXED_RESULT','La calificación no corresponde a la corrección.');goal.events=Array.isArray(goal.events)?goal.events:[];if(goal.events.some(e=>e&&e.type==='ERROR_FIX'&&e.attempt_id===attemptId))return false;markReviewExposure(goal,item.node_id,now());goal.events.push({type:'ERROR_FIX',node_id:item.node_id,item_id:item.item_id,attempt_id:attemptId,session_id:m.id,status:result.status,answer_text:String(text||'').trim().slice(0,600),provisional:true,at:now(),policy_version:'error_hunt_v1'});save();return true}
function errorFixPanel(ctx){let {goal,item,result,attemptId,done}=ctx;if(!result?.needs_fix)return null;let panel=E('div'),text=E('textarea'),out=E('div'),fixAttempt=newId('attempt');text.placeholder='Escribe cómo quedaría ese paso, ya corregido.';panel.append(E('h3','Ahora corrígelo'),E('p','Escribe el paso tal como debería quedar. Lo califico con una rúbrica; esta calificación es provisional y no cuenta como dominio.'),text,B('Comprobar mi corrección',answerTap('Revisando tu corrección…',async()=>{let answer=text.value.trim();if(answer.length<4)throw Error('Escribe cómo quedaría el paso corregido.');let r=await api('/api/practice/error/fix',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:item.item_id,attempt_id:fixAttempt,diagnosis_attempt_id:attemptId,answer});applyErrorFix(goal,item,r,fixAttempt,answer);text.disabled=true;out.replaceChildren(E('p',({CORRECT:'Tu corrección arregla el error.',PARTIAL:'Vas bien, pero falta algo.',MISCONCEPTION:'Todavía queda el error o aparece otro.'})[r.status]||''),X('p',String(r.feedback||'')),E('p','Paso corregido de referencia: '+String(r.correct_step||'')),B('Siguiente',()=>done()))})),B('Saltar la corrección',()=>done(),true),out);return panel}
const PROD_VERSION='local_production_v1';
function productionAvailable(goal){return !goal.production&&!goal.mixed&&!goal.beto&&!goal.challenge&&mixedCandidates(goal).length>=1}
function startProduction(goal,opts={}){
 if(opts.purpose==='delayed'){let nodeId=opts.node_id;if(!awaitingDelayed(goal,nodeId)||!delayedReady(goal,nodeId,now()))throw policyError('DELAYED_NOT_DUE','Este tema se confirma otro día.');if(!(goal.nodes||[]).some(x=>x.id===nodeId))throw policyError('DELAYED_NODE','Ese tema ya no está en el mapa.');if(goal.production)throw policyError('PRODUCTION_ACTIVE','Ya hay una práctica de cálculo en curso.');goal.production={version:PROD_VERSION,id:newId('prod'),node_id:nodeId,kind:null,item:null,status:'active',result:null,unavailable:false,purpose:'delayed',retry:opts.retry===true};save();return goal.production}
 if(opts.purpose==='anchor'){let nodeId=opts.node_id,need=anchorNeed(goal,nodeId)||anchorSuggest(goal,nodeId);if(!need||(opts.source_attempt_id&&need!==opts.source_attempt_id))throw policyError('ANCHOR_NOT_NEEDED','Falta una respuesta escrita comprobada para este tema.');if(!(goal.nodes||[]).some(x=>x.id===nodeId))throw policyError('ANCHOR_NODE','Ese tema ya no está en el mapa.');if(anchorCooling(goal,nodeId))throw policyError('ANCHOR_COOLING','Repasa este tema antes de volver a intentarlo.');if(goal.production)throw policyError('PRODUCTION_ACTIVE','Ya hay una práctica de cálculo en curso.');goal.production={version:PROD_VERSION,id:newId('prod'),node_id:nodeId,kind:null,item:null,status:'active',result:null,unavailable:false,purpose:'anchor',anchor_for_attempt_id:need,retry:opts.retry===true};save();return goal.production}
 let ids=mixedCandidates(goal);if(!ids.length)throw policyError('PRODUCTION_UNAVAILABLE','Aún no hay un tema aprendido para practicar cálculo.');if(goal.production)throw policyError('PRODUCTION_ACTIVE','Ya hay una práctica de cálculo en curso.');goal.production={version:PROD_VERSION,id:newId('prod'),node_id:ids[0],kind:null,item:null,status:'active',result:null,unavailable:false};save();return goal.production}
function endProduction(goal){let p=goal.production;goal.production=null;let was=dailyCurrent(goal);if(p&&p.status==='done')dailyMark(goal,'produce');save();dailyTurn(goal,()=>render(),was)}
async function fetchProduction(goal){if(goal.production&&goal.production.purpose==='transfer')return fetchTransferProbe(goal);let p=goal.production,n=goal.nodes.find(x=>x.id===p.node_id);if(!n)return false;let decision=p.purpose==='anchor'||p.purpose==='delayed'?{band:'standard',reason:p.purpose==='anchor'?'Práctica de ancla: dificultad estándar.':'Confirmación de otro día: dificultad estándar.'}:practiceBand(goal,n.id,'production'),base={profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,goal:goal.goal,node:{id:n.id,name:n.name,outcome:n.outcome||''},difficulty_band:decision.band,purpose:p.purpose||'practice'};p.unavailable=false;for(let kind of ['numeric','ordering']){let res;try{res=await api('/api/practice/produce',{...base,kind})}catch(e){if(String(e&&e.message||'').includes('PRODUCTION_NOT_APPLICABLE'))continue;throw e}if(goal!==g()||goal.production!==p)return false;let steps=Array.isArray(res?.steps)?res.steps.filter(x=>x&&x.id&&String(x.text||'').trim()):[];if(res&&res.item_id&&res.node_id===p.node_id&&res.kind===kind&&String(res.prompt||'').trim()&&(kind==='numeric'||steps.length>=(p.purpose==='anchor'||p.purpose==='delayed'?4:3))){p.kind=kind;p.content_check=res.content_check||null;p.item={item_id:res.item_id,kind,expected_unit:kind==='numeric'?String(res.expected_unit||'').slice(0,16):null,difficulty_band:PRACTICE_BANDS.includes(res.difficulty_band)?res.difficulty_band:decision.band,difficulty_reason:decision.reason,prompt:richClip(res.prompt,800),steps:kind==='ordering'?steps.map(x=>({id:String(x.id),text:String(x.text).slice(0,200)})):null};save();return true}return false}if(p.purpose==='anchor'||p.purpose==='delayed')recordAnchorUnavailable(goal,p.node_id,{retryUsed:p.retry===true,at:now()});p.unavailable=true;return false}
function productionAnswerText(p,answer){return p.kind==='numeric'?String(answer.value??'')+' '+String(answer.unit||''):(answer.order||[]).map(id=>p.item.steps.find(x=>x.id===id)?.text||id).join(' → ')}
function applyProductionResult(goal,res,attemptId,answerText,confidence=null){let p=goal.production;if(p&&p.status==='done'&&p.result)return false;if(!p||p.status!=='active'||!p.item)throw policyError('STALE_PRODUCTION','Esta práctica ya no está activa.');if(!res||res.schema_version!==PROD_VERSION||res.item_id!==p.item.item_id||res.node_id!==p.node_id||!['CORRECT','MISCONCEPTION','UNKNOWN'].includes(res.status))throw policyError('INVALID_PRODUCTION_RESULT','La corrección no corresponde a esta práctica.');let transfer=p.purpose==='transfer',numeric=p.kind==='numeric',activity=activityContract({prompt:p.item.prompt,reference:'[clave privada en el servidor]',kind:transfer?(numeric?'transfer_calculation':'transfer_procedure'):numeric?'calculation':'procedure',observable_dimensions:[transfer?'transfer':numeric?'direct_application':'procedure'],difficulty_band:p.item.difficulty_band,supports_transfer:transfer,is_novel_variant:transfer},p.node_id,transfer?'transfer_probe':'independent_practice'),conf=res.status==='UNKNOWN'?null:normalizeLearnerConfidence(confidence),prepared=prepareRecord(goal,p.node_id,'INDEPENDENT',answerText,{status:res.status,error_type:res.error_type||'none',evaluator_version:'local-production-v1',_learner_confidence:conf},0,activity,attemptId);prepared.event.evaluator_trust='deterministic';prepared.event.purpose=p.purpose||'practice';prepared.event.production_kind=p.kind||null;if(p.kind==='ordering')prepared.event.ordering_steps=Array.isArray(p.item?.steps)?p.item.steps.length:0;if(p.anchor_for_attempt_id)prepared.event.anchor_for_attempt_id=p.anchor_for_attempt_id;if(transfer){prepared.event.transfer_probe_version=TRANSFER_VERSION;prepared.event.context_family=p.item?.context_family||null}goalTransaction(goal,()=>{commitRecord(goal,p.node_id,prepared);if(res.status==='CORRECT'&&p.purpose==='anchor'&&eventBand(prepared.event)!=='base')createTrustAnchor(goal,p.node_id,'PRODUCTION',attemptId,now(),{basis:p.kind,steps:p.item?.steps?.length,purpose:'anchor'});p.status='done';p.result={status:res.status,error_type:res.error_type||'none',solution:richClip(res.solution||'',900),correct_value:res.correct_value??null,correct_unit:String(res.correct_unit||''),correct_order:Array.isArray(res.correct_order)?res.correct_order.map(x=>String(x.text||'').slice(0,200)):null}});save();return true}
async function productionSession(goal){let p=goal.production,n=goal.nodes.find(x=>x.id===p.node_id),box=studyBlock(goal,'Práctica de cálculo · '+(n?.name||goal.goal),{node_id:p.node_id||null,kind:'produce',excerpt:n?.name||goal.goal});if(!n){box.append(E('p','Ese tema ya no está en el mapa.'),B('Salir',()=>endProduction(goal)));return}
if(!p.item){box.append(E('p','Preparando tu práctica…'));const at=viewKey();let ok=false,ran=await task('Preparando tu práctica…',async()=>{ok=await fetchProduction(goal)});if(!ran){markViewPending(goal);box.append(E('p','Hay otra acción en curso; la práctica se prepara en cuanto termine.'));return}if(viewKey()!==at)return;if(ok){render();return}if(p.unavailable){note('Este tema no admite este tipo de práctica.');endProduction(goal);return}box.append(E('p','No pude preparar la práctica ahora. No se registró nada.'),B('Reintentar',()=>render()),B('Salir',()=>endProduction(goal),true));return}
box.append(E('small','Se corrige aquí, sin modelo ni pistas.'),' ');if(PRACTICE_BANDS.includes(p.item.difficulty_band))box.append(difficultyLine(p.item.difficulty_band,p.item.difficulty_reason));uncheckedNote(box,p.content_check);box.append(X('p',p.item.prompt));
if(p.status==='done'&&p.result){let r=p.result;box.append(E('h3',r.status==='CORRECT'?'Correcto':r.status==='UNKNOWN'?'Sin respuesta; no cuenta como evidencia':'No coincide'));if(r.status==='MISCONCEPTION')box.append(E('p',({units:'El número está bien, pero la unidad no coincide.',arithmetic:'El resultado no coincide (se tolera un 2 %).',procedure:'El orden no es el correcto.'})[r.error_type]||'Revisa tu respuesta.'));box.append(X('p',p.kind==='numeric'?'Resultado: '+r.correct_value+' '+r.correct_unit:'Orden correcto: '+(r.correct_order||[]).map((t,i)=>(i+1)+'. '+t).join(' · ')),X('p','Desarrollo: '+r.solution),goal.session?.confirmation?.purpose==='test'&&goal.session.node===p.node_id?B('Seguir con la prueba',()=>endProduction(goal)):B('Volver al mapa',()=>{page='dashboard';endProduction(goal)}));return}
let attemptId=newId('attempt'),conf=E('input');conf.type='number';conf.min='0';conf.max='100';conf.placeholder='Confianza 0–100 (opcional)';
let submit=async answer=>{let payload={profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:p.item.item_id,attempt_id:attemptId,...answer};if(conf.value!==''&&answer.unknown!==true)payload.learner_confidence=Number(conf.value);delete payload.unknown;let res=await api('/api/practice/produce/answer',payload);applyProductionResult(goal,res,attemptId,answer.unknown===true?'No sé':productionAnswerText(p,answer),conf.value===''?null:Number(conf.value));render()};
if(p.kind==='numeric'){let value=E('input'),unit=E('input');value.inputMode='decimal';value.placeholder='Resultado (puedes usar coma decimal)';unit.placeholder='Unidad (por ejemplo kg/m²)';box.append(value,unit,conf,B('Comprobar',answerTap('Comprobando…',async()=>{if(!value.value.trim())throw Error('Escribe un número o usa «No sé».');await submit({value:value.value.trim(),unit:unit.value.trim()})})),B('No sé',answerTap('Comprobando…',()=>submit({unknown:true})),true),B('Salir sin responder',()=>endProduction(goal),true));return}
let order=p.item.steps.map(x=>x.id),list=E('div'),draw=()=>{list.replaceChildren();order.forEach((id,i)=>{let row=E('div'),text=p.item.steps.find(x=>x.id===id).text;row.append(E('p',(i+1)+'. '+text),B('Subir',()=>{if(i>0){[order[i-1],order[i]]=[order[i],order[i-1]];draw()}},true),B('Bajar',()=>{if(i<order.length-1){[order[i+1],order[i]]=[order[i],order[i+1]];draw()}},true));list.append(row)})};draw();box.append(E('small','Ordena los pasos: usa «Subir» y «Bajar».'),list,conf,B('Comprobar orden',answerTap('Comprobando…',()=>submit({order:[...order]}))),B('No sé',answerTap('Comprobando…',()=>submit({unknown:true})),true),B('Salir sin responder',()=>endProduction(goal),true))}
const BETO_VERSION='teach_beto_v1',BETO_MAX_TURNS=4,BETO_STATUS={CORRECTED:'CORRECT',PARTIAL:'PARTIAL',PERSISTS:'MISCONCEPTION'};
const CHALLENGE_VERSION='real_world_challenges_v1',CHALLENGE_STATUS={SUPPORTED:'CORRECT',PARTIAL:'PARTIAL',NOT_SUPPORTED:'MISCONCEPTION'};
function challengeAvailable(goal){return !goal.challenge&&!goal.beto&&!goal.mixed&&!goal.production&&mixedCandidates(goal).length>=1}
function startChallenge(goal){let ids=mixedCandidates(goal);if(!ids.length)throw policyError('CHALLENGE_UNAVAILABLE','Aún no hay un tema aprendido para un reto.');if(goal.challenge)throw policyError('CHALLENGE_ACTIVE','Ya hay un reto en curso.');goal.challenge={version:CHALLENGE_VERSION,id:newId('chal'),node_id:ids[0],item_id:null,stage:'prepare',status:'active',pub:null,commit_attempt_id:null,prediction:'',confidence:null,task:null,note:'',summary:null};save();return goal.challenge}
const PHOTO_MAX=2,PHOTO_MAX_BYTES=1000000,PHOTO_TYPES=['image/jpeg','image/png','image/webp'],PHOTO_NOTICE='Las fotos se envían a Gemini (Google) solo para valorar este informe y no se guardan. No incluyas personas ni datos personales.';
function validatePhotoPayload(list){if(list==null)return [];if(!Array.isArray(list)||list.length>PHOTO_MAX)throw Error('Puedes adjuntar hasta 2 fotos.');for(let ph of list){if(!ph||!PHOTO_TYPES.includes(ph.mime)||typeof ph.data!=='string'||Math.floor(ph.data.length*3/4)>PHOTO_MAX_BYTES)throw Error('Una foto no es válida o pesa demasiado (máximo 1 MB).')}return list}
async function preparePhotos(files){let arr=Array.from(files||[]);if(arr.length>PHOTO_MAX)throw Error('Puedes adjuntar hasta 2 fotos.');let out=[];for(let f of arr){let bmp=await createImageBitmap(f),k=Math.min(1,1024/Math.max(bmp.width,bmp.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(bmp.width*k));c.height=Math.max(1,Math.round(bmp.height*k));c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);out.push({mime:'image/jpeg',data:c.toDataURL('image/jpeg',0.8).replace(/^data:image\/jpeg;base64,/,'')})}return validatePhotoPayload(out)}
function endChallenge(goal){goal.challenge=null;save();render()}
async function fetchChallenge(goal){let c=goal.challenge,n=goal.nodes.find(x=>x.id===c.node_id);if(!n)return false;let res=await api('/api/challenge/start',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,goal:goal.goal,node:{id:n.id,name:n.name,outcome:n.outcome||''}});if(goal!==g()||goal.challenge!==c)return false;if(!res||!res.item_id||res.node_id!==c.node_id||!String(res.title||'').trim()||!String(res.prediction_prompt||'').trim())return false;c.item_id=res.item_id;c.content_check=res.content_check||null;c.pub={title:String(res.title).slice(0,90),scenario:String(res.scenario||'').slice(0,500),prediction_prompt:String(res.prediction_prompt).slice(0,300),minutes:Number(res.minutes)||20};c.stage='prediction';save();return true}
function applyChallengeCommit(goal,res,attemptId){let c=goal.challenge;if(!c||c.status!=='active'||c.stage!=='prediction')throw policyError('STALE_CHALLENGE','Este reto ya no espera una predicción.');if(!res||res.item_id!==c.item_id||res.node_id!==c.node_id||res.stage!=='commit'||!Array.isArray(res.steps)||!Array.isArray(res.evidence_fields))throw policyError('INVALID_CHALLENGE_RESULT','La respuesta no corresponde a este reto.');c.prediction=String(res.prediction||'').slice(0,600);c.confidence=Number(res.confidence);c.commit_attempt_id=attemptId;c.task={materials:(res.materials||[]).slice(0,6).map(x=>String(x).slice(0,100)),steps:res.steps.slice(0,6).map(x=>String(x).slice(0,300)),evidence_fields:res.evidence_fields.slice(0,3).map(f=>({id:String(f.id).slice(0,30),label:String(f.label).slice(0,120)})),safety_note:String(res.safety_note||'').slice(0,240)};recordFormativeExposure(goal,c.node_id,'CHALLENGE',c.item_id,now());c.stage='doing';save();return true}
function applyChallengeReport(goal,res,attemptId){let c=goal.challenge;if(!c||c.status!=='active'||c.stage!=='doing')throw policyError('STALE_CHALLENGE','Este reto ya no espera un informe.');if(!res||res.item_id!==c.item_id||res.node_id!==c.node_id||res.stage!=='report'||!['SUPPORTED','PARTIAL','NOT_SUPPORTED','INSUFFICIENT'].includes(res.status))throw policyError('INVALID_CHALLENGE_RESULT','La valoración no corresponde a este reto.');let at=now();if(res.status==='INSUFFICIENT'){c.note=String(res.feedback||'').slice(0,700);save();return 'INSUFFICIENT'}goal.events=Array.isArray(goal.events)?goal.events:[];if(goal.events.some(e=>e&&e.type==='CHALLENGE_REPORT'&&e.attempt_id===attemptId))return false;markReviewExposure(goal,c.node_id,at);goal.events.push({type:'CHALLENGE_REPORT',node_id:c.node_id,item_id:c.item_id,attempt_id:attemptId,status:CHALLENGE_STATUS[res.status],prediction_match:res.prediction_match,prediction_confidence:c.confidence,provisional:true,at,policy_version:CHALLENGE_VERSION});c.summary={status:res.status,prediction_match:res.prediction_match,feedback:String(res.feedback||'').slice(0,700),next_step:String(res.next_step||'').slice(0,400)};c.status='done';c.stage='done';if(res.status==='NOT_SUPPORTED')lapseReview(goal,c.node_id,at);save();return true}
async function challengeSession(goal){let c=goal.challenge,n=goal.nodes.find(x=>x.id===c.node_id),box=studyBlock(goal,'Reto del mundo real · '+(n?.name||goal.goal),{node_id:c.node_id||null,kind:'challenge',excerpt:n?.name||goal.goal});if(!n){box.append(E('p','Ese tema ya no está en el mapa.'),B('Salir',()=>endChallenge(goal)));return}
if(c.stage==='prepare'){box.append(E('p','Preparando tu reto…'));const at=viewKey();let ok=false,ran=await task('Preparando tu reto…',async()=>{ok=await fetchChallenge(goal)});if(!ran){markViewPending(goal);box.append(E('p','Hay otra acción en curso; el reto se prepara en cuanto termine.'));return}if(ok){renderAt(at);return}box.append(E('p','No pude preparar el reto ahora. No se registró nada.'),B('Reintentar',()=>render()),B('Salir',()=>endChallenge(goal),true));return}
box.append(E('small','Un reto se hace fuera de la app. Lo que cuentes es autoinformado: es una práctica y no cuenta como dominio.'),X('h3',c.pub.title),X('p',c.pub.scenario),X('small','Tiempo estimado: '+c.pub.minutes+' min'));uncheckedNote(box,c.content_check);
if(c.stage==='prediction'){let pred=E('textarea'),conf=E('input'),attemptId=newId('attempt');conf.type='number';conf.min='0';conf.max='100';conf.placeholder='Confianza 0–100';pred.placeholder='Tu predicción, antes de ver los pasos…';box.append(X('p',c.pub.prediction_prompt),pred,conf,E('small','Al bloquear tu predicción verás los pasos. No podrás cambiarla.'),B('Bloquear predicción y ver los pasos',answerTap('Guardando tu predicción…',async()=>{const at=screenKey();let prediction=pred.value.trim(),confidence=Number(conf.value);if(prediction.length<15)throw Error('Escribe tu predicción con tus palabras antes de ver los pasos.');if(conf.value===''||!(confidence>=0&&confidence<=100))throw Error('Indica tu confianza de 0 a 100.');let res=await api('/api/challenge/commit',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:c.item_id,attempt_id:attemptId,prediction,confidence});applyChallengeCommit(goal,res,attemptId);renderAt(at)})),B('Lo haré después',()=>{page='dashboard';render()},true),B('Descartar reto',()=>endChallenge(goal),true));return}
if(c.stage==='doing'){let t=c.task;box.append(E('p','Tu predicción (bloqueada): '+c.prediction+' · confianza '+c.confidence+'%'));if(t.safety_note)box.append(X('small','Precaución: '+t.safety_note));box.append(E('h3','Materiales'),X('p',t.materials.join(', ')),E('h3','Pasos'));t.steps.forEach((s,i)=>box.append(E('p',(i+1)+'. '+s)));let inputs={};box.append(E('h3','Lo que observaste'));for(let f of t.evidence_fields){let inp=E('textarea');inp.placeholder=f.label;inputs[f.id]=inp;box.append(X('small',f.label),inp)}let refl=E('textarea'),attemptId=newId('attempt');refl.placeholder='¿Coincidió con tu predicción? ¿Por qué?';box.append(E('small','Reflexión'),refl);let photos=[],photoInput=E('input'),photoState=E('p','Sin fotos');photoInput.type='file';photoInput.accept='image/*';photoInput.multiple=true;photoInput.onchange=async()=>{try{photos=await preparePhotos(photoInput.files);photoState.textContent=photos.length?photos.length+' foto(s) lista(s)':'Sin fotos'}catch(e){photos=[];photoState.textContent='Sin fotos';note(e.message,true)}};box.append(E('small','Fotos opcionales (máximo 2)'),photoInput,E('small',PHOTO_NOTICE),photoState);if(c.note)box.append(E('p','Aún no alcanza para valorar: '+c.note));box.append(B('Enviar mi informe',answerTap('Valorando tu informe…',async()=>{const at=screenKey();let evidence={};for(let f of t.evidence_fields)evidence[f.id]=inputs[f.id].value.trim();let res=await api('/api/challenge/report',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:c.item_id,attempt_id:attemptId,prediction_attempt_id:c.commit_attempt_id,evidence,reflection:refl.value.trim(),photos});photos=[];photoInput.value='';applyChallengeReport(goal,res,attemptId);c.report_attempt_id=attemptId;rememberChallengeReport(goal,c,attemptId,evidence,refl.value.trim(),res);renderAt(at)})),B('Lo haré después',()=>{page='dashboard';render()},true),B('Descartar reto',()=>endChallenge(goal),true));return}
let sm=c.summary||{};box.append(E('h3',sm.status==='SUPPORTED'?'Tu predicción se sostuvo':sm.status==='PARTIAL'?'Coincidencia parcial':'Lo observado no respaldó tu predicción'),X('p',sm.feedback||''));if(sm.next_step)box.append(E('p','Siguiente paso: '+sm.next_step));if(sm.status==='NOT_SUPPORTED')box.append(E('small','Adelanté el repaso de este tema.'));if(sm.status==='SUPPORTED'||sm.status==='PARTIAL'){let last=[...(goal.events||[])].reverse().find(e=>e&&e.type==='CHALLENGE_REPORT'&&e.node_id===c.node_id),cb=last&&confirmButton(goal,c.node_id,'CHALLENGE_REPORT',last.attempt_id,()=>{goal.challenge=null});if(cb)box.append(cb)}if(sm.status==='SUPPORTED'||sm.status==='PARTIAL'||sm.status==='NOT_SUPPORTED')box.append(B('Pedir validación a un mentor',()=>{startMentor(goal,{kind:'challenge',attempt_id:c.report_attempt_id});page='mentor';goal.challenge=null;save();render()},true));box.append(B('Volver al mapa',()=>{page='dashboard';endChallenge(goal)}))}
function betoAvailable(goal){return !goal.beto&&!goal.mixed&&!goal.challenge&&!goal.production&&mixedCandidates(goal).length>=1}
function startBeto(goal){let ids=mixedCandidates(goal);if(!ids.length)throw policyError('BETO_UNAVAILABLE','Aún no hay un tema aprendido para enseñarle a Beto.');if(goal.beto)throw policyError('BETO_ACTIVE','Ya hay una conversación con Beto en curso.');goal.beto={version:BETO_VERSION,id:newId('beto'),node_id:ids[0],item_id:null,opening:'',turns:[],status:'active',max_turns:BETO_MAX_TURNS,summary:null};save();return goal.beto}
const CONFIRM_NOTE='Se califica localmente con una clave privada: si aciertas sin ayuda, cuenta para tu nivel.';
function confirmButton(goal,nodeId,type,attemptId,leave){if(!attemptId||(goal.events||[]).some(e=>e&&e.type==='CONFIRMATION'&&e.confirms_attempt_id===attemptId))return null;let h=E('div');h.append(B('Confirmar con una pregunta nueva',()=>{leave();startMixed(goal,'confirm',{node_id:nodeId,source_type:type,source_attempt_id:attemptId});page='session';save();render()}),E('small',CONFIRM_NOTE));return h}
function endBeto(goal){goal.beto=null;save();render()}
async function fetchBeto(goal){let b=goal.beto,n=goal.nodes.find(x=>x.id===b.node_id);if(!n)return false;let res=await api('/api/beto/start',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,goal:goal.goal,node:{id:n.id,name:n.name,outcome:n.outcome||''}});if(goal!==g()||goal.beto!==b)return false;if(!res||!res.item_id||res.node_id!==b.node_id||!String(res.opening||'').trim())return false;b.item_id=res.item_id;b.content_check=res.content_check||null;b.opening=String(res.opening).slice(0,600);b.max_turns=Math.min(BETO_MAX_TURNS,Number(res.max_turns)||BETO_MAX_TURNS);b.turns=[{role:'beto',text:b.opening}];save();return true}
function applyBetoTurn(goal,result,attemptId,message){let b=goal.beto;if(!b||b.status!=='active'||!b.item_id)throw policyError('STALE_BETO','Esta conversación con Beto ya no está activa.');if(b.turns.some(t=>t&&t.attempt_id===attemptId))return false;if(!result||result.item_id!==b.item_id||result.node_id!==b.node_id||!BETO_STATUS[result.status]||typeof result.beto_reply!=='string')throw policyError('INVALID_BETO_RESULT','La respuesta de Beto no corresponde a esta conversación.');let learnerTurns=b.turns.filter(t=>t.role==='learner').length;if(result.turn!==learnerTurns+1||learnerTurns>=b.max_turns)throw policyError('STALE_BETO','Esta respuesta no corresponde al turno actual.');let at=now();b.turns.push({role:'learner',text:String(message||'').trim().slice(0,900),attempt_id:attemptId,at},{role:'beto',text:result.beto_reply.slice(0,600),status:result.status,at});recordFormativeExposure(goal,b.node_id,'BETO',b.id,at);if(result.final){b.status='done';b.summary={status:result.status,turns:result.turn,correct_idea:String(result.correct_idea||'').slice(0,300),issues:(Array.isArray(result.learner_issues)?result.learner_issues:[]).slice(0,3).map(x=>String(x).slice(0,200)),debrief:String(result.debrief||'').slice(0,700)};goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'BETO_SESSION',node_id:b.node_id,item_id:b.item_id,session_id:b.id,status:BETO_STATUS[result.status],turns:result.turn,provisional:true,at,policy_version:BETO_VERSION});if(result.status!=='CORRECTED')lapseReview(goal,b.node_id,at)}save();return true}
async function betoSession(goal){let b=goal.beto,n=goal.nodes.find(x=>x.id===b.node_id),box=studyBlock(goal,'Enséñale a Beto · '+(n?.name||goal.goal),{node_id:b.node_id||null,kind:'beto',excerpt:n?.name||goal.goal});if(!n){box.append(E('p','Ese tema ya no está en el mapa.'),B('Salir',()=>endBeto(goal)));return}if(!b.item_id){box.append(E('p','Preparando a Beto…'));const at=viewKey();let ok=false;await task('Preparando a Beto…',async()=>{ok=await fetchBeto(goal)});if(ok){renderAt(at);return}box.append(E('p','No pude preparar la actividad ahora. No se registró nada.'),B('Reintentar',()=>render()),B('Salir',()=>endBeto(goal),true));return}uncheckedNote(box,b.content_check);studyIntro(box,'Práctica: no cuenta como dominio.','Beto cree algo equivocado sobre este tema. Explícaselo con tus palabras hasta que lo entienda. Lo que pase aquí es una práctica: no cuenta como dominio.');for(let t of b.turns)box.append(E('p',(t.role==='beto'?'Beto: ':'Tú: ')+t.text));if(b.status==='done'){let sm=b.summary||{};box.append(E('h3',sm.status==='CORRECTED'?'Beto lo entendió':sm.status==='PARTIAL'?'Beto entendió una parte':'Beto no quedó convencido'),E('p',sm.debrief||''),E('p','La idea correcta era: '+(sm.correct_idea||'')));if((sm.issues||[]).length)box.append(E('p','Para reforzar: '+sm.issues.join(' · ')));if(sm.status!=='CORRECTED')box.append(E('small','Adelanté el repaso de este tema.'));if(sm.status==='CORRECTED'){let cb=confirmButton(goal,b.node_id,'BETO_SESSION',b.id,()=>{goal.beto=null});if(cb)box.append(cb)}box.append(reportBetoButton(goal,b),B('Volver al mapa',()=>{page='dashboard';endBeto(goal)}));return}let learnerTurns=b.turns.filter(t=>t.role==='learner').length,text=E('textarea'),attemptId=newId('attempt');text.placeholder='Explícale a Beto con tus palabras…';box.append(E('small',`Intercambio ${learnerTurns+1} de ${b.max_turns}`),text,B('Enviar a Beto',answerTap('Beto está pensando…',async()=>{const at=screenKey();let message=text.value.trim();if(message.length<8)throw Error('Explícale algo a Beto con tus palabras.');let history=b.turns.map(t=>({role:t.role,text:t.text})),res=await api('/api/beto/turn',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:b.item_id,attempt_id:attemptId,message,history});applyBetoTurn(goal,res,attemptId,message);renderAt(at)})),B('Salir sin terminar',()=>endBeto(goal),true))}
function reportBetoButton(goal,b){let holder=E('div');reportButton(holder,goal,b.node_id,'question',b.opening);return holder}
async function mixedSession(goal){let m=goal.mixed,b=studyBlock(goal,(m.kind==='composition'?'Práctica de composición · ':m.kind==='error_hunt'?'Encuentra el error · ':m.kind==='confirm'?'Confirmación · ':'Práctica intercalada · ')+goal.goal,{node_id:m.node_id||null,kind:'mixed',excerpt:goal.goal});if(!m.items){b.append(X('p',m.kind==='composition'?'Preparando problemas que encadenan varias ideas…':m.kind==='error_hunt'?'Preparando una solución con un error escondido…':'Preparando preguntas que mezclan lo que ya aprendiste…'));const at=viewKey();let ok=false;await task('Preparando práctica intercalada…',async()=>{ok=await fetchMixedItems(goal)});if(ok){renderAt(at);return}b.append(E('p','No pude preparar la práctica ahora. No se registró nada.'),B('Reintentar',()=>render()),B('Salir',()=>endMixed(goal),true));return}if(m.status==='done'||m.index>=m.items.length){let right=m.results.filter(x=>x.status==='CORRECT').length,wrong=m.results.filter(x=>x.status!=='CORRECT');b.append(E('h3','Práctica terminada'),X('p',m.kind==='composition'?`Resolviste bien ${right} de ${m.results.length}.`:m.kind==='error_hunt'?`Diagnosticaste bien ${right} de ${m.results.length} solución(es).`:m.kind==='confirm'?(right?'Acertaste la pregunta de confirmación.':'No acertaste esta vez; adelanté el repaso del tema.'):`Distinguiste bien ${right} de ${m.results.length}.`),X('small',m.kind==='confirm'?'Si acertaste sin ayuda, esto cuenta como evidencia de tu nivel en este tema.':'Esto no cambia tu dominio: sirve para decidir qué repasar antes.'));if(wrong.length)b.append(X('p','Conviene repasar pronto: '+[...new Set(wrong.map(x=>goal.nodes.find(n=>n.id===x.node_id)?.name||x.node_id))].join(', ')+'.'));b.append(B('Volver al mapa',()=>{page='dashboard';endMixed(goal)}));if(m.kind==='error_hunt'){let fx=[...(goal.events||[])].reverse().find(e=>e&&e.type==='ERROR_FIX'&&e.session_id===m.id&&e.status==='CORRECT'),cb=fx&&confirmButton(goal,fx.node_id,'ERROR_FIX',fx.attempt_id,()=>{goal.mixed=null});if(cb)b.append(cb)}return}b.append(X('small',m.kind==='composition'?`Problema ${m.index+1} de ${m.items.length} · usa varias ideas juntas`:m.kind==='error_hunt'?`Solución ${m.index+1} de ${m.items.length} · puede tener un error o estar bien`:m.kind==='confirm'?'Una pregunta nueva sobre el mismo tema · se califica localmente':`Pregunta ${m.index+1} de ${m.items.length} · ¿cuál idea aplica aquí?`));uncheckedNote(b,m.content_check);renderPlacementItem(b,goal,m.items[m.index],{route:m.kind==='composition'?'/api/practice/compose/answer':m.kind==='error_hunt'?'/api/practice/error/answer':m.kind==='confirm'?'/api/practice/confirm/answer':'/api/practice/discriminate/answer',apply:applyDiscrimination,...(m.kind==='error_hunt'?{after:errorFixPanel}:m.kind==='discrimination'?{after:contrastAfter}:{})})}
const EXPERT_VERSION='expert_panel_v1.1',EXPERT_LAYERS=Object.freeze([
 {id:'comprehension',name:'Comprensión',next:'Resuelve la comprobación de comprensión del tema.'},
 {id:'independence',name:'Independencia',next:'Resuelve dos actividades distintas sin pistas.'},
 {id:'retention',name:'Retención',next:'Haz un repaso sin ayuda pasados al menos 30 días desde la última exposición.'},
 {id:'discrimination',name:'Discriminación',next:'Acierta dos preguntas de práctica intercalada seguidas de un acierto.'},
 {id:'composition',name:'Composición',next:'Acierta dos problemas de composición, el último acertado.'},
 {id:'transfer',name:'Transferencia',next:'Acierta sin ayuda una variante nueva del problema.'},
 {id:'calibration',name:'Calibración',next:'Indica tu confianza en al menos 4 respuestas seguras o dudosas y que coincida con el resultado.'}]),
 EXPERT_STALE_DAYS=60,EXPERT_RETENTION_MET_DAYS=30,EXPERT_RETENTION_PARTIAL_DAYS=7,EXPERT_REVALIDATE_ACTION='Haz un repaso para revalidar',CALIBRATION_HIGH=70,CALIBRATION_LOW=40,CALIBRATION_MET_RATE=0.75,CALIBRATION_MET_N=4,CALIBRATION_PARTIAL_N=2;
function expertOutcome(e){if(!e||typeof e!=='object')return null;if(e.type==='EVIDENCE'){if(e.evidence_role==='evaluation')return null;let r=resultStatus(e.result??e.status);return r==='CORRECT'?true:r==='UNKNOWN'?null:false}if(['STEP_CHECK','DISCRIMINATION','COMPOSITION','CONFIRMATION'].includes(e.type))return e.status==='CORRECT'?true:e.status==='MISCONCEPTION'?false:null;return null}
function expertConfidenceEvents(goal,id=null){return (goal.events||[]).filter(e=>e&&(id===null||e.node_id===id)&&expertOutcome(e)!==null&&Number.isFinite(e.learner_confidence)&&e.learner_confidence>=0&&e.learner_confidence<=100)}
function calibrationSummary(goal,id=null){let items=expertConfidenceEvents(goal,id).map(e=>({c:e.learner_confidence,ok:expertOutcome(e)})),high=items.filter(x=>x.c>=CALIBRATION_HIGH),low=items.filter(x=>x.c<=CALIBRATION_LOW),decisive=high.length+low.length,aligned=high.filter(x=>x.ok).length+low.filter(x=>!x.ok).length,band=(a,b)=>{let xs=items.filter(x=>x.c>=a&&x.c<=b);return {from:a,to:b,n:xs.length,correct:xs.filter(x=>x.ok).length,accuracy:xs.length?xs.filter(x=>x.ok).length/xs.length:null}};return {answered:items.length,decisive,aligned,rate:decisive?aligned/decisive:null,overconfident:high.filter(x=>!x.ok).length,underconfident:low.filter(x=>x.ok).length,bands:[band(0,39),band(40,69),band(70,100)]}}
function expertAt(e){let t=Number(e&&(e.timestamp??e.at));return Number.isFinite(t)&&t>0?t:0}
function expertLast(xs){return Math.max(0,...xs.map(expertAt))}
function expertLayers(goal,id){let ev=(goal.events||[]).filter(e=>e&&e.node_id===id),anchored=trustAnchored(goal,id),learn=ev.filter(e=>e.type==='EVIDENCE'&&e.evidence_role==='learning'&&!(e.trust_policy_version&&e.evaluator_trust==='model_single'&&!anchored)),status=(met,partial)=>met?'met':partial?'partial':'none',last=xs=>xs[xs.length-1],out={},lastAt={};
 let comp=learn.filter(e=>e.phase==='COMPREHENSION'&&resultStatus(e.result??e.status)!=='UNKNOWN');let cconf=ev.filter(e=>e.type==='CONFIRMATION'&&['BETO_SESSION','ERROR_FIX'].includes(e.confirms_type)&&e.status!=='UNKNOWN');out.comprehension=status(comp.some(e=>resultStatus(e.result??e.status)==='CORRECT')||cconf.some(e=>e.status==='CORRECT'),comp.length>0||cconf.length>0);lastAt.comprehension=expertLast([...comp.filter(e=>resultStatus(e.result??e.status)==='CORRECT'),...cconf.filter(e=>e.status==='CORRECT')]);
 let ind=learn.filter(e=>e.is_independent===true&&resultStatus(e.result??e.status)==='CORRECT'&&eventBand(e)!=='base'),indActs=new Set(ind.map(e=>e.case_id||e.activity_id||e.evidence_id));out.independence=status(indActs.size>=2&&delayedConfirmed((goal.coverage||[]).find(c=>c.id===id)||{dimensions:[]},goal.events||[]),indActs.size>=1);lastAt.independence=expertLast(ind);
 let rev=learn.filter(e=>e.phase==='REVIEW'&&resultStatus(e.result??e.status)==='CORRECT'&&(Number(e.help_used)||0)===0),delay=Math.max(0,...rev.map(e=>Number(e.delay_ms_from_last_exposure)||0));out.retention=status(delay>=EXPERT_RETENTION_MET_DAYS*DAY,delay>=EXPERT_RETENTION_PARTIAL_DAYS*DAY);lastAt.retention=expertLast(rev);
 for(let [layer,type] of [['discrimination','DISCRIMINATION'],['composition','COMPOSITION']]){let xs=ev.filter(e=>e.type===type&&expertOutcome(e)!==null),ok=xs.filter(e=>expertOutcome(e)).length;out[layer]=status(ok>=2&&expertOutcome(last(xs)),ok>=1);lastAt[layer]=expertLast(xs.filter(e=>expertOutcome(e)))}
 let novel=learn.filter(e=>transferProbeEvent(e)&&resultStatus(e.result??e.status)==='CORRECT');let tconf=ev.filter(e=>e.type==='CONFIRMATION'&&e.confirms_type==='CHALLENGE_REPORT'&&e.status==='CORRECT'),tsrc=c=>ev.find(e=>e.type==='CHALLENGE_REPORT'&&e.attempt_id===c.confirms_attempt_id);out.transfer=status(novel.some(e=>e.is_independent===true)||tconf.some(c=>tsrc(c)?.status==='CORRECT'),novel.length>0||tconf.some(c=>tsrc(c)?.status==='PARTIAL'));lastAt.transfer=expertLast([...novel.filter(e=>e.is_independent===true),...tconf.filter(c=>tsrc(c)?.status==='CORRECT')]);
 let cal=calibrationSummary(goal,id);out.calibration=status(cal.decisive>=CALIBRATION_MET_N&&cal.rate>=CALIBRATION_MET_RATE,cal.decisive>=CALIBRATION_PARTIAL_N);lastAt.calibration=expertLast(expertConfidenceEvents(goal,id));
 for(let l of EXPERT_LAYERS)if(out[l.id]==='met'&&lastAt[l.id]>0&&now()-lastAt[l.id]>EXPERT_STALE_DAYS*DAY)out[l.id]='stale';
 let met=EXPERT_LAYERS.filter(l=>out[l.id]==='met').length,gap=EXPERT_LAYERS.find(l=>out[l.id]!=='met')||null,label=met===0?(Object.values(out).some(v=>v==='partial'||v==='stale')?'Iniciando':'Sin medir'):met<=2?'Base':met<=4?'Competente':met<=6?'Sólido':'Experto (según la evidencia registrada)';
 return {version:EXPERT_VERSION,node_id:id,layers:out,met,total:EXPERT_LAYERS.length,label,next:gap?{layer:gap.id,name:gap.name,action:out[gap.id]==='stale'?EXPERT_REVALIDATE_ACTION:gap.next}:null,last_at:lastAt,calibration:cal}}
function expertPanel(goal){return goal.nodes.map(n=>({node:n,...expertLayers(goal,n.id)}))}
function expertMark(v){return v==='met'?'●':v==='partial'?'◐':v==='stale'?'↻':'○'}
function expertLayerText(v,name){return `${expertMark(v)} ${name}${v==='stale'?' · Por revalidar':''}`}
const REPORT_VERSION='usage_report_v1',REPORT_MIN_N=3,REPORT_MODALITIES=[
['learning','Práctica de la ruta',e=>e.type==='EVIDENCE'&&e.evidence_role==='learning'&&e.phase!=='REVIEW',e=>resultStatus(e.result??e.status)==='CORRECT',false],
['review','Repasos',e=>e.type==='EVIDENCE'&&e.phase==='REVIEW',e=>resultStatus(e.result??e.status)==='CORRECT',false],
['step_check','Lección por pasos',e=>e.type==='STEP_CHECK',e=>e.status==='CORRECT',false],
['discrimination','Distinguir ideas',e=>e.type==='DISCRIMINATION'&&e.variant!=='error_hunt',e=>e.status==='CORRECT',false],
['error_hunt','Encuentra el error',e=>e.type==='DISCRIMINATION'&&e.variant==='error_hunt',e=>e.status==='CORRECT',false],
['composition','Composición',e=>e.type==='COMPOSITION',e=>e.status==='CORRECT',false],
['confirmation','Confirmación local',e=>e.type==='CONFIRMATION',e=>e.status==='CORRECT',false],
['error_fix','Corrección escrita',e=>e.type==='ERROR_FIX',e=>e.status==='CORRECT',true],
['beto','Enséñale a Beto',e=>e.type==='BETO_SESSION',e=>e.status==='CORRECT',true],
['challenge','Retos del mundo real',e=>e.type==='CHALLENGE_REPORT',e=>e.status==='CORRECT',true]],
REPORT_RETENTION=[['lt1d','Menos de 1 día',0,1],['d1_3','1 a 3 días',1,3],['d3_7','3 a 7 días',3,7],['d7_21','1 a 3 semanas',7,21],['gt21d','Más de 3 semanas',21,Infinity]];
// Tiempo hasta dominar (usage_report_v1): se deriva de lo ya registrado; no crea ni cambia evidencia.
// Empieza en el primer estudio del tema (el diagnóstico no cuenta) y acaba en la primera respuesta con la que la cobertura
// ya bastaba. «confirmed» exige además el acierto de otro día. Solo entran temas que hoy siguen con evidencia suficiente.
const STUDY_GAP_MS=10*60000,STUDY_START_TYPES=new Set(['TEACHING_EXPOSURE','CONTENT_EXPOSURE','STEP_CHECK','DIRECT_TEACHING','EVIDENCE']);
function studyMinutes(events,id,from,to){let total=0,prev=null;for(const e of events){if(prev!==null&&e.t>from&&e.t<=to&&e.id===id&&e.t-prev<=STUDY_GAP_MS)total+=e.t-prev;prev=e.t}return Math.round(total/60000)}
function masteryTimes(goal){
 const stamp=e=>Number(e?.timestamp??e?.at)||0,all=(Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&typeof e==='object'&&stamp(e)>0),
  line=all.map(e=>({t:stamp(e),id:e.node_id||null})).sort((a,b)=>a.t-b.t),out=[];
 for(const n of Array.isArray(goal?.nodes)?goal.nodes:[]){
  const c=(goal.coverage||[]).find(x=>x&&x.id===n.id);if(!c||!settled(goal,n.id)||(c.dimensions||[]).some(d=>(d?.evidence||[]).some(e=>!stamp(e))))continue;// sin fecha no se inventa un tiempo
  const mine=all.filter(e=>e.node_id===n.id),starts=mine.filter(e=>STUDY_START_TYPES.has(e.type)&&e.evidence_role!=='diagnostic'&&e.phase!=='DIAGNOSTIC').map(stamp);if(!starts.length)continue;
  const from=Math.min(...starts),at=t=>deriveCoverage({...c,dimensions:(c.dimensions||[]).map(d=>({...d,evidence:(d.evidence||[]).filter(e=>stamp(e)<=t)}))},{events:all.filter(e=>stamp(e)<=t)});
  let enough=null,confirmed=null;
  for(const t of [...new Set(mine.map(stamp))].filter(t=>t>=from).sort((a,b)=>a-b)){const r=at(t);if(enough===null&&r.total>0&&r.done===r.total)enough=t;if(r.mastered){confirmed=t;break}}
  if(enough===null)continue;
  out.push({node_id:n.id,name:String(n.name||''),answers:mine.filter(e=>e.type==='EVIDENCE'&&stamp(e)>=from&&stamp(e)<=enough).length,minutes:studyMinutes(line,n.id,from,enough),days_to_enough:(enough-from)/DAY,days_to_confirmed:confirmed===null?null:(confirmed-from)/DAY});
 }
 return out
}
function median(xs){if(!xs.length)return null;const s=[...xs].sort((a,b)=>a-b),m=Math.floor(s.length/2);return s.length%2?s[m]:(s[m-1]+s[m])/2}
function masterySummary(goal){const topics=masteryTimes(goal),conf=topics.map(t=>t.days_to_confirmed).filter(x=>x!==null);return {topics,n:topics.length,median_minutes:median(topics.map(t=>t.minutes)),median_answers:median(topics.map(t=>t.answers)),median_days:median(topics.map(t=>t.days_to_enough)),confirmed_n:conf.length,median_days_confirmed:median(conf)}}
function masteryLines(m){
 if(!m.n)return ['Tiempo por tema: aún no hay temas con evidencia suficiente.'];
 const mins=x=>x<1?'menos de 1 min':`${Math.round(x)} min`,dur=d=>d<1?'menos de un día':`${Math.round(d)} ${Math.round(d)===1?'día':'días'}`,L=['Tiempo por tema (minutos activos estimados; no cuenta pausas de más de 10 minutos):'];
 if(m.n>=REPORT_MIN_N)L.push(`  Lo típico: ${mins(m.median_minutes)} y ${Math.round(m.median_answers)} respuestas hasta tener evidencia suficiente`+(m.confirmed_n>=REPORT_MIN_N?`; confirmado en ${dur(m.median_days_confirmed)}.`:'.'));
 for(const t of m.topics.slice(-8))L.push(`  ${t.name}: ${mins(t.minutes)}, ${t.answers} ${t.answers===1?'respuesta':'respuestas'}, `+(t.days_to_confirmed===null?'falta confirmarlo otro día':'confirmado en '+dur(t.days_to_confirmed)));
 return L
}
function usageReport(goal,now=Date.now()){let events=Array.isArray(goal?.events)?goal.events.filter(e=>e&&typeof e==='object'):[],reviews=Array.isArray(goal?.reviews)?goal.reviews:[],ts=e=>Number(e?.timestamp??e?.at)||null,times=events.filter(e=>e.type!=='MISSION_SKIPPED'&&!(e.type==='MISSION_VERDICT'&&e.verdict==='not_done')).map(ts).filter(Boolean),// lote 3d 9: «Ahora no» y «No pude hacerla» no son días activos
rate=(c,n)=>n>=REPORT_MIN_N?c/n:null,
days=new Set(times.map(t=>new Date(t).toISOString().slice(0,10))),
modalities=REPORT_MODALITIES.map(([id,label,pick,ok,provisional])=>{let xs=events.filter(pick);return {id,label,n:xs.length,correct:xs.filter(ok).length,provisional}}).filter(m=>m.n>0),
rev=events.filter(e=>e.type==='EVIDENCE'&&e.phase==='REVIEW'),clean=rev.filter(e=>(Number(e.help_used)||0)===0),
retention=REPORT_RETENTION.map(([id,label,from,to])=>{let xs=clean.filter(e=>{let d=Number(e.delay_ms_from_last_exposure)||0;return d>=from*DAY&&d<to*DAY}),c=xs.filter(e=>resultStatus(e.result??e.status)==='CORRECT').length;return {id,label,n:xs.length,correct:c,rate:rate(c,xs.length)}}),
learn=events.filter(e=>e.type==='EVIDENCE'&&e.evidence_role==='learning'),helped=learn.filter(e=>(Number(e.help_used)||0)>0),
expert={};for(let r of Array.isArray(goal?.nodes)?expertPanel(goal):[])expert[r.label]=(expert[r.label]||0)+1;
return {version:REPORT_VERSION,generated_at:now,goal:String(goal?.goal||''),
period:{first:times.length?Math.min(...times):null,last:times.length?Math.max(...times):null,active_days:days.size,events_last_7_days:times.filter(t=>t>=now-7*DAY).length},
modalities,retention,retention_with_help:rev.length-clean.length,calibration:calibrationSummary(goal),
independence:{learning:learn.length,with_help:helped.length,rate_with_help:rate(helped.length,learn.length)},
expert,reviews:(()=>{let live=reviews.filter(r=>r&&(!Array.isArray(goal?.nodes)||goal.nodes.some(n=>n&&n.id===r.id)));return {due:live.filter(r=>Number(r.due)<=now).length,overdue_3d:live.filter(r=>Number(r.due)<=now-3*DAY).length,total:live.length}})(),
content_flags:(Array.isArray(goal?.flagged_content)?goal.flagged_content:[]).length,schedule:goal&&Array.isArray(goal.nodes)?scheduleSummary(goal,now):null,mastery:masterySummary(goal)}}
function reportLines(rep){let pct=r=>r===null?'':` (${Math.round(r*100)} %)`,fmt=t=>t?new Date(t).toLocaleDateString('es-MX'):'—',L=[];
L.push(`Informe de uso · ${rep.goal}`,`Días activos: ${rep.period.active_days} · Eventos en los últimos 7 días: ${rep.period.events_last_7_days} · Primera: ${fmt(rep.period.first)} · Última: ${fmt(rep.period.last)}`);
L.push('Retención:');for(let r of rep.retention)L.push(`  ${r.label}: `+(r.n===0?'sin repasos todavía':r.rate===null?`${r.n} respuestas (aún pocas)`:`${r.correct} de ${r.n}${pct(r.rate)}`));
L.push(`  Repasos con ayuda (no cuentan): ${rep.retention_with_help}`);
let cal=rep.calibration;L.push(cal.decisive?`Calibración: coincidió en ${cal.aligned} de ${cal.decisive} respuestas decisivas (${Math.round(cal.rate*100)} %).`:'Calibración: aún no hay respuestas con confianza clara (≥ 70 % o ≤ 40 %).');
L.push(`Independencia: respuestas con ayuda ${rep.independence.with_help} de ${rep.independence.learning}${pct(rep.independence.rate_with_help)}`);
if(rep.mastery)L.push(...masteryLines(rep.mastery));L.push('Modalidades:');if(!rep.modalities.length)L.push('  Aún sin registros.');for(let m of rep.modalities)L.push(`  ${m.label}: ${m.correct} de ${m.n} correctas`+(m.provisional?' · provisional, no cuenta como dominio':''));
L.push('Nivel por tema: '+(Object.entries(rep.expert).map(([k,v])=>`${k}: ${v} ${v===1?'tema':'temas'}`).join(' · ')||'sin temas'));
L.push(`Pendiente: repasos vencidos ${rep.reviews.due} (más de 3 días: ${rep.reviews.overdue_3d}) · Contenidos reportados: ${rep.content_flags}`);if(rep.schedule){let sc=rep.schedule;L.push(`Calendario: ${sc.due_total} vencidos, hoy ${sc.today}${sc.later?` (${sc.later} se reparten en días siguientes)`:''} · `+personalText(sc.personal))}return L}
function reportView(){let goal=g();if(!goal){page='home';render();return}app.replaceChildren();nav();let rep=usageReport(goal),b=block('Informe de uso · '+goal.goal),sec=(title,lines)=>{let s=block(title);for(let l of lines)s.append(E('p',l))},L=reportLines(rep);
b.append(E('p','Resumen de lo registrado en esta meta. Solo lectura: no cambia tu progreso.'));
let i1=L.findIndex(x=>x==='Retención:'),i2=L.findIndex(x=>x.startsWith('Calibración:')),i3=L.findIndex(x=>x.startsWith('Independencia:')),i4=L.findIndex(x=>x==='Modalidades:'),i5=L.findIndex(x=>x.startsWith('Nivel por tema:'));
sec('Actividad',[L[1]]);sec('Retención: ¿recuerdas con el tiempo?',L.slice(i1+1,i2).map(x=>x.trim()));sec('Calibración',[L[i2].replace(/^Calibración: /,'')]);sec('Independencia',[L[i3].replace(/^Independencia: /,'')]);sec('¿Cuánto tardas por tema?',L.slice(i3+1,i4).map(x=>x.trim().replace(/^Tiempo por tema \((.*)\):$/,(_,t)=>t[0].toUpperCase()+t.slice(1)+'.').replace(/^Tiempo por tema: a/,'A')));
sec('Modalidades',L.slice(i4+1,i5).map(x=>x.trim()));sec('Nivel por tema',[L[i5].replace(/^Nivel por tema: /,'')]);sec('Pendiente',[L[L.length-1].replace(/^Pendiente: /,'')]);
usageCostBlock();modelsBlock();let actions=block('Compartir');actions.append(B('Descargar informe (JSON)',()=>downloadReport(goal)),B('Copiar resumen',()=>copyReport(goal),true))}
function modelRoleLines(m){let name=x=>typeof x==='string'&&x?x:'no válido';if(!m||typeof m!=='object')return {lines:[],warnings:[]};let lines=['Genera el contenido: '+name(m.generate),'Audita el contenido: '+name(m.audit),'Califica tus respuestas: '+name(m.judge)],warnings=[];if(Array.isArray(m.errors)&&m.errors.length)warnings.push('Hay una variable de modelo no válida; ese rol no funcionará hasta corregirla.');if(m.generate&&m.generate===m.judge&&m.generate===m.audit)warnings.push('El mismo modelo genera, audita y califica: un error puede pasar dos veces.');else{if(m.generate&&m.generate===m.judge)warnings.push('El mismo modelo genera y califica: un error puede pasar dos veces.');if(m.generate&&m.generate===m.audit)warnings.push('El mismo modelo genera y audita: un error puede pasar dos veces.')}if(m.roles_configurable===false)warnings.push('Con este proveedor no se pueden separar los roles.');return {lines,warnings}}
function modelsBlock(){let box=block('Modelos de IA');box.style.display='none';api('/api/models',{}).then(res=>{let info=modelRoleLines(res);if(!info.lines.length)return;for(let l of info.lines)box.append(E('p',l));for(let w of info.warnings){let n=E('p',w);n.className='feedback-note';box.append(n)}box.style.display=''}).catch(()=>{})}
function usageCostRows(days){let by=new Map();for(let r of Array.isArray(days)?days:[]){if(!r||typeof r.route!=='string')continue;let t=by.get(r.route)||{route:r.route,calls:0,input_tokens:0,output_tokens:0,thinking_tokens:0};for(let k of ['calls','input_tokens','output_tokens','thinking_tokens'])t[k]+=Number(r[k])||0;by.set(r.route,t)}return [...by.values()].sort((a,b)=>b.calls-a.calls)}
function usageCostBlock(){let box=block('Costo de IA (7 días)');box.style.display='none';api('/api/usage/summary',{days:7}).then(res=>{let rows=usageCostRows(res?.days);if(!rows.length)return;let table=E('table'),head=E('tr');for(let h of ['Ruta','Llamadas','Entrada','Salida','Razonamiento']){let th=E('th',h);th.style.textAlign='left';th.style.paddingRight='12px';head.append(th)}table.append(head);for(let r of rows){let tr=E('tr');for(let v of [r.route,r.calls,r.input_tokens,r.output_tokens,r.thinking_tokens]){let td=E('td',String(v));td.style.paddingRight='12px';tr.append(td)}table.append(tr)}box.append(E('small','Tokens que informa el proveedor; solo lectura.'),table);box.style.display=''}).catch(()=>{})}
function downloadReport(goal){try{let blob=new Blob([JSON.stringify(usageReport(goal),null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='informe-'+(goal.id||'meta')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}catch(e){note('No pude descargar el informe en este navegador.',true)}}
async function copyReport(goal){try{await navigator.clipboard.writeText(reportLines(usageReport(goal)).join('\n'));note('Resumen copiado.')}catch(e){note('No pude copiar; usa «Descargar informe».',true)}}
const EXPERT_PROFILE_VERSION='expert_profile_v1',EXPERT_PROFILE_RISKS=['low','medium','high'],EXPERT_DEMONSTRATED_LAYERS=5,HIGH_RISK_NOTE='Esta competencia tiene consecuencias reales. La app registra tu aprendizaje; no certifica que puedas ejercerla sin supervisión.';
function applyExpertProfile(goal,res){
 const areaIds=new Set(goalAreas(goal).map(a=>a.id)),list=res&&Array.isArray(res.competencies)?res.competencies:[];
 if(!res||res.schema_version!==EXPERT_PROFILE_VERSION||list.length<4||list.length>8)throw policyError('INVALID_EXPERT_PROFILE','El perfil de experto no cumple el contrato.');
 const names=new Set();
 for(const c of list){if(!c||typeof c.id!=='string'||!String(c.name||'').trim()||!String(c.criterion||'').trim()||!EXPERT_PROFILE_RISKS.includes(c.risk)||!Array.isArray(c.area_ids)||!c.area_ids.length||c.area_ids.some(id=>!areaIds.has(id))||names.has(c.id))throw policyError('INVALID_EXPERT_PROFILE','Una competencia del perfil es inválida.');names.add(c.id)}
 if(goal.expert_profile)return false;
 goal.expert_profile={version:EXPERT_PROFILE_VERSION,competencies:list.map(c=>({id:c.id,name:String(c.name).slice(0,120),criterion:String(c.criterion).slice(0,220),risk:c.risk,area_ids:[...c.area_ids]})),generated_at:now(),...(res.content_check?{content_check:res.content_check}:{})};
 save();return true
}
function requestExpertProfile(goal){
 try{const areas=goalAreas(goal);if(goal.expert_profile||!areas.length||typeof fetch!=='function')return Promise.resolve(false);
  return api('/api/goal/expert-profile',{goal:goal.goal,depth:goal.depth||'',areas:areas.map(a=>({id:a.id,name:a.name,outcome:a.outcome||''}))}).then(res=>{if(!store.goals.includes(goal))return false;return applyExpertProfile(goal,res)}).catch(()=>false)}catch(e){return Promise.resolve(false)}
}
function competencyState(goal,comp){
 const areas=goalAreas(goal),mine=comp.area_ids.map(id=>areas.find(a=>a.id===id)),opened=mine.filter(a=>a&&a.status==='expanded'),unopened=mine.length-opened.length,ids=[...new Set(opened.flatMap(a=>Array.isArray(a.node_ids)?a.node_ids:[]))].filter(id=>goal.nodes.some(n=>n.id===id)),rows=ids.map(id=>expertLayers(goal,id)),labels={};
 for(const r of rows)labels[r.label]=(labels[r.label]||0)+1;
 const started=rows.some(r=>Object.values(r.layers).some(v=>v!=='none')),demonstrated=unopened===0&&rows.length>0&&rows.every(r=>r.met>=EXPERT_DEMONSTRATED_LAYERS);
 return {state:demonstrated?'Demostrada':started?'En curso':'Sin medir',topics:rows.length,labels,unopened}
}
function addExternalValidation(goal,competencyId,input={}){
 const comp=goal.expert_profile?.competencies?.find(c=>c.id===competencyId);if(!comp)throw policyError('INVALID_COMPETENCY','La competencia no existe en este perfil.');
 const by=String(input.by||'').trim().slice(0,120),date=String(input.date||'').trim().slice(0,20),note=String(input.note||'').trim().slice(0,400);
 if(!by||!date)throw policyError('INVALID_VALIDATION','Indica quién validó y en qué fecha.');
 goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'EXTERNAL_VALIDATION',competency_id:competencyId,by,date,note,at:now()});save();return true
}
function expertProfileBlock(box,goal){
 const profile=goal.expert_profile;
 if(!profile){if(goalAreas(goal).length)box.append(B('Definir qué es ser experto aquí',()=>task('Definiendo las competencias…',async()=>{const at=screenKey();if(await requestExpertProfile(goal)){renderAt(at)}else note('No se pudo definir el perfil ahora; inténtalo más tarde.',true)}),true));return false}
 box.append(E('p','Competencias propuestas por el modelo para esta meta: revísalas; no son una norma oficial.'));uncheckedNote(box,profile.content_check);
 for(const comp of profile.competencies){
  const st=competencyState(goal,comp);
  box.append(X('p',`${comp.name} · ${st.state}`),X('small',comp.criterion),X('p',`Temas abiertos: ${st.topics}`+(st.topics?' · '+Object.entries(st.labels).map(([k,v])=>`${k}: ${v}`).join(', '):'')+(st.unopened?` · ${st.unopened} ${st.unopened===1?'área sin abrir':'áreas sin abrir'}`:'')));
  if(comp.risk==='high'){
   box.append(E('p',HIGH_RISK_NOTE));
   for(const v of (goal.events||[]).filter(e=>e&&e.type==='EXTERNAL_VALIDATION'&&e.competency_id===comp.id))box.append(E('small',`Validación externa registrada: ${v.by} · ${v.date}${v.note?' · '+v.note:''}`));
   const by=E('input'),date=E('input'),extra=E('input');by.placeholder='Quién validó';date.placeholder='Fecha (AAAA-MM-DD)';extra.placeholder='Nota';
   box.append(E('p','Validación externa'),by,date,extra,B('Registrar validación externa',()=>{try{addExternalValidation(goal,comp.id,{by:by.value,date:date.value,note:extra.value});render()}catch(e){note(e?.message||String(e),true)}},true))
  }
 }
 return true
}
function expertView(){let goal=g();if(!goal){page='home';render();return}app.replaceChildren();nav();let b=block('Nivel experto · '+goal.goal),cal=calibrationSummary(goal),rows=expertPanel(goal);b.append(E('p','Lectura de la evidencia registrada en cada tema, no una certificación. ○ sin medir · ◐ indicios · ● cumplida. Que falte un dato significa «aún no medido».'));let c=block('Calibración: ¿tu confianza predice tus aciertos?');c.append(E('p',cal.decisive?`Coincidió en ${cal.aligned} de ${cal.decisive} respuestas decisivas (${Math.round(cal.rate*100)} %).`:'Aún no hay respuestas con confianza clara (≥ 70 % o ≤ 40 %).'),E('small',`Sobreconfianza: ${cal.overconfident} · Infraconfianza: ${cal.underconfident}`));for(let band of cal.bands)c.append(E('p',`Confianza ${band.from}–${band.to} %: `+(band.n?`${band.correct} de ${band.n} correctas (${Math.round(band.accuracy*100)} %)`:'sin respuestas')));expertProfileBlock(block('Qué significa ser experto aquí'),goal);for(let r of rows){let box=block(`${r.node.name} · ${r.label} (${r.met}/${r.total})`);box.append(X('p',EXPERT_LAYERS.map(l=>expertLayerText(r.layers[l.id],l.name)).join('   ')));if(r.next)box.append(E('small','Siguiente: '+r.next.action));authenticLine(box,goal,r.node.id)}b.append(B('Validaciones de mentores',()=>{page='mentor';render()},true),B('Volver al mapa',()=>{page='dashboard';render()},true))}
// ---- authentic_performance_v1: caso largo (A) y validación de un mentor (B). Contrato: docs/authentic_performance_v1.md ----
const CASE_VERSION='authentic_case_v1',CASE_EVALUATOR='case-judge-v1',CASE_MIN_TOPICS=3,CASE_PICK_MAX=4,CASE_MIN_ANSWER=25,CASE_MAX_ANSWER=1500,MENTOR_VERSION='authentic_performance_v1',MENTOR_CODE_RE=/^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/;
const CASE_KIND_LABEL=Object.freeze({diagnose:'Diagnosticar la causa',measure:'Decidir qué medir',act:'Proponer la acción',justify:'Justificar con el principio',side_effect:'Prever un efecto secundario'});
const CASE_KIND_DIMENSION=Object.freeze({diagnose:'interpretation',measure:'contextual_application',act:'contextual_application',justify:'interpretation',side_effect:'interpretation'});
const CASE_VERDICT_LABEL=Object.freeze({cumplido:'Cumplido',parcial:'Parcial',no:'No cumplido',no_evaluable:'No evaluable'});
const CASE_VERDICT_CLASS=Object.freeze({cumplido:'v-cumplido',parcial:'v-parcial',no:'v-no',no_evaluable:'v-no_evaluable'});
const CASE_STATUS_LABEL=Object.freeze({ACTIVE:'En curso',FINISHED:'Terminado',ABANDONED:'Abandonado',CLOSED_MODEL_VIEWED:'Cerrado al ver la respuesta modelo'});
const CASE_NODE_STATUS=['CORRECT','PARTIAL','MISCONCEPTION','UNKNOWN'];
const MENTOR_SCALE=Object.freeze([[0,'No lo hace'],[1,'Con ayuda'],[2,'Solo'],[3,'Lo enseña a otros']]);
const MENTOR_STATE_TEXT=Object.freeze({none:'Sin validar',unverified:'Declarado, sin verificar en esta instalación',declared:'Validado por mentor (declarado)',observed:'Revisado por mentor con observaciones (declarado)',expired:'Vencido'});
const CASE_FORBIDDEN_KEYS=new Set(['rubric','private','description','typical_errors','irrelevant_labels','ambiguity','criteria_private']);
// Temas con evidencia propia (la misma regla que el servidor): al menos un EVIDENCE de aprendizaje con resultado distinto de UNKNOWN. Más reciente primero.
function caseEvidencedNodes(goal){const last=new Map(),ids=new Set((goal.nodes||[]).map(n=>n.id));for(const e of goal.events||[]){if(e&&e.type==='EVIDENCE'&&e.evidence_role==='learning'&&ids.has(e.node_id)&&e.audit_only!==true&&['CORRECT','PARTIAL','MISCONCEPTION'].includes(resultStatus(e.result??e.status)))last.set(e.node_id,Math.max(last.get(e.node_id)||0,expertAt(e)))}return [...last.entries()].sort((a,b)=>b[1]-a[1]).map(x=>x[0])}
// Elige 3 o 4 temas: el más reciente y los conectados con él por prerrequisitos; si faltan, los demás por recencia.
function casePick(goal){const ids=caseEvidencedNodes(goal);if(ids.length<CASE_MIN_TOPICS)return [];const by=new Map(goal.nodes.map(n=>[n.id,n])),linked=(a,b)=>(by.get(a)?.prerequisites||[]).includes(b)||(by.get(b)?.prerequisites||[]).includes(a),seed=ids[0],rest=ids.slice(1),ordered=[seed,...rest.filter(i=>linked(seed,i)),...rest.filter(i=>!linked(seed,i))];return ordered.slice(0,Math.min(CASE_PICK_MAX,ordered.length))}
function caseList(goal){goal.cases=Array.isArray(goal.cases)?goal.cases:[];return goal.cases}
function caseActiveEntry(goal){return caseList(goal).find(c=>c&&c.status==='ACTIVE')||null}
function caseAvailable(goal){return Boolean(goal&&(caseActiveEntry(goal)||caseEvidencedNodes(goal).length>=CASE_MIN_TOPICS))}
function caseHasForbidden(value,depth=0){if(depth>8||!value||typeof value!=='object')return false;if(Array.isArray(value))return value.some(v=>caseHasForbidden(v,depth+1));return Object.keys(value).some(k=>CASE_FORBIDDEN_KEYS.has(k)||caseHasForbidden(value[k],depth+1))}
// Copia saneada de lo que manda el servidor: lista blanca, sin rúbrica ni respuesta modelo (que nunca deben llegar aquí). Devuelve null si no es válido.
function caseClean(raw,goal=null){
 if(!raw||typeof raw!=='object'||raw.schema_version!==CASE_VERSION||typeof raw.case_id!=='string'||!raw.case_id||!CASE_STATUS_LABEL[raw.status]||caseHasForbidden(raw))return null;
 if(goal&&raw.goal_id!==goal.id)return null;
 const str=(v,n)=>String(v??'').slice(0,n),stage=s=>s&&typeof s==='object'&&Number.isInteger(s.index)&&CASE_KIND_LABEL[s.kind]?{index:s.index,kind:s.kind,prompt:str(s.prompt,500)}:null;
 const done=(Array.isArray(raw.stages_done)?raw.stages_done:[]).map(s=>{let b=stage(s);if(!b||typeof s.attempt_id!=='string')return null;return {...b,answer:str(s.answer,CASE_MAX_ANSWER),help_used:Number(s.help_used)>0?1:0,dont_know:s.dont_know===true,attempt_id:str(s.attempt_id,120),
  criteria:(Array.isArray(s.criteria)?s.criteria:[]).filter(c=>c&&CASE_VERDICT_LABEL[c.verdict]).map(c=>({id:str(c.id,40),label:str(c.label,80),verdict:c.verdict,quote:str(c.quote,160),comment:str(c.comment,260)})),feedback:str(s.feedback,600),
  node_results:(Array.isArray(s.node_results)?s.node_results:[]).filter(n=>n&&typeof n.node_id==='string'&&CASE_NODE_STATUS.includes(n.status)).map(n=>({node_id:n.node_id,status:n.status})),observable_dimension:str(s.observable_dimension,40),evidence_eligible:s.evidence_eligible===true,
  evaluator_version:str(s.evaluator_version,40),judge_model:judgeModelName(s.judge_model),graded_at:Number(s.graded_at)||0}}).filter(Boolean);
 return {schema_version:CASE_VERSION,case_id:raw.case_id.slice(0,120),goal_id:str(raw.goal_id,120),status:raw.status,title:str(raw.title,100),situation:str(raw.situation,1200),data:(Array.isArray(raw.data)?raw.data:[]).slice(0,10).map(d=>({label:str(d&&d.label,60),value:str(d&&d.value,80)})),
  topics:(Array.isArray(raw.topics)?raw.topics:[]).slice(0,5).map(t=>({node_id:str(t&&t.node_id,100),name:str(t&&t.name,90)})),node_ids:(Array.isArray(raw.node_ids)?raw.node_ids:[]).slice(0,5).map(String),stage_count:Number(raw.stage_count)||0,stages_done:done,current_stage:stage(raw.current_stage),
  model_viewed:raw.model_viewed===true,grounding:raw.grounding&&typeof raw.grounding==='object'?{status:str(raw.grounding.status,20),citations:(Array.isArray(raw.grounding.citations)?raw.grounding.citations:[]).slice(0,6).map(c=>({title:str(c&&c.title,120),quote:str(c&&c.quote,160)}))}:null,created_at:Number(raw.created_at)||0}
}
function caseSyncIndex(goal,view){
 if(!view)return false;const list=caseList(goal),entry={case_id:view.case_id,title:view.title,status:view.status,node_ids:[...view.node_ids],stage_count:view.stage_count,created_at:view.created_at||now()},i=list.findIndex(c=>c&&c.case_id===view.case_id);
 if(i>=0)list[i]={...list[i],...entry};else list.unshift(entry);if(list.length>50)list.length=50;return true
}
// Evidencia de una etapa calificada: SOLO sin ayuda y con veredicto válido (no «No sé», ni «no evaluable»); un EVIDENCE por tema con criterios en la etapa.
// Rol `case_stage` (fase CASE): soporta independencia, no transferencia; dimensión fija por tipo de etapa. Es calificación del modelo: respeta el ancla local.
function caseStageEvidence(goal,caseId,res){
 const out=[];
 if(!res||typeof res!=='object'||res.evidence_eligible!==true||Number(res.help_used)!==0||res.dont_know===true||typeof res.attempt_id!=='string'||!res.attempt_id)return out;
 const dim=CASE_KIND_DIMENSION[res.kind];if(!dim||res.observable_dimension!==dim)return out;
 for(const nr of Array.isArray(res.node_results)?res.node_results:[]){
  if(!nr||!goal.nodes.some(n=>n.id===nr.node_id)||!['CORRECT','PARTIAL','MISCONCEPTION'].includes(nr.status))continue;
  const question={prompt:String(res.prompt||''),reference:'',kind:'case_'+res.kind,observable_dimensions:[dim],activity_contract:{activity_id:`case:${caseId}:stage-${res.index}`,supports_independence:true,supports_transfer:false}};
  const contract=activityContract(question,nr.node_id,'case_stage'),attemptId=`${res.attempt_id}#${nr.node_id}`;
  try{
   const prepared=prepareRecord(goal,nr.node_id,'CASE',res.answer,{status:nr.status,feedback:res.feedback,error_type:nr.status==='CORRECT'?'none':'application',evaluator_version:CASE_EVALUATOR,judge_model:res.judge_model},0,contract,attemptId);
   prepared.event.case_id=caseId;prepared.event.case_stage=res.index;if(out.length)prepared.event.study_counted=false;
   out.push(goalTransaction(goal,()=>commitRecord(goal,nr.node_id,prepared)))
  }catch(e){if(e&&e.code==='DUPLICATE_ATTEMPT')continue;throw e}
 }
 return out
}
// Reconciliación idempotente: si el cliente cayó entre «el servidor calificó» y «el cliente registró», lo que falte se registra; lo ya registrado se rechaza como duplicado.
function caseReconcile(goal,view){let n=0;if(!view)return n;for(const s of view.stages_done){try{n+=caseStageEvidence(goal,view.case_id,{...s,evidence_eligible:s.evidence_eligible&&s.help_used===0,answer:s.answer}).length}catch(e){if(e&&e.code==='ATTEMPT_COLLISION'){caseUI.conflicts=(caseUI.conflicts||0)+1;continue}throw e}}caseSyncIndex(goal,view);return n}
// El índice local sigue al historial del servidor: tras restaurar en otra instalación, los casos que ya no existen aquí desaparecen y los que sí existen se agregan.
function caseSyncWithHistory(goal,history){const ids=new Set(history.map(h=>h.case_id)),list=caseList(goal);for(let i=list.length-1;i>=0;i--)if(!ids.has(list[i].case_id))list.splice(i,1);for(const h of history)if(!list.some(c=>c.case_id===h.case_id))list.push({case_id:h.case_id,title:h.title,status:h.status,node_ids:[...h.node_ids],stage_count:0,created_at:0});else{const c=list.find(x=>x.case_id===h.case_id);c.status=h.status;c.title=h.title||c.title}}
let caseUI={goal_id:null,view:null,history:[],loaded:false,model:null,confirmClose:false};
function caseReset(goal){caseUI={goal_id:goal?goal.id:null,view:null,history:[],loaded:false,model:null,confirmClose:false}}
function caseDraft(goal,view){const d=goal.case_draft;return d&&d.case_id===view.case_id&&view.current_stage&&d.stage===view.current_stage.index?d:null}
function caseSaveDraft(goal,view,text,help){if(!view.current_stage)return;const d=caseDraft(goal,view)||{case_id:view.case_id,stage:view.current_stage.index,attempt_id:newId('attempt')};goal.case_draft={...d,text:String(text||'').slice(0,CASE_MAX_ANSWER),external_help:help===true};save()}
async function caseRefresh(goal,caseId=''){const res=await api('/api/case/state',{goal_id:goal.id,...(caseId?{case_id:caseId}:{})});caseUI.view=caseClean(res&&res.case,goal);caseUI.history=(Array.isArray(res&&res.history)?res.history:[]).filter(h=>h&&typeof h.case_id==='string'&&CASE_STATUS_LABEL[h.status]).slice(0,50).map(h=>({case_id:h.case_id,title:String(h.title||'').slice(0,100),status:h.status,node_ids:(Array.isArray(h.node_ids)?h.node_ids:[]).map(String)}));caseUI.loaded=true;caseSyncWithHistory(goal,caseUI.history);if(caseUI.view){caseReconcile(goal,caseUI.view);if(caseUI.view.status!=='ACTIVE')goal.case_draft=null}
 for(const h of caseUI.history.slice(0,10)){if(caseUI.view&&h.case_id===caseUI.view.case_id)continue;try{const other=caseClean((await api('/api/case/state',{goal_id:goal.id,case_id:h.case_id})).case,goal);if(other)caseReconcile(goal,other)}catch(e){/* se reintenta en el siguiente refresco: lo ya registrado no se duplica */}}
 save();return caseUI.view}
async function caseStart(goal,picked=null){const ids=picked||casePick(goal);if(ids.length<CASE_MIN_TOPICS)throw policyError('CASE_UNAVAILABLE','Un caso integra al menos 3 temas con evidencia propia.');if(caseActiveEntry(goal)&&caseUI.view&&caseUI.view.status==='ACTIVE')throw policyError('CASE_ACTIVE','Ya tienes un caso activo.');
 const res=await api('/api/case',{goal_id:goal.id,goal:goal.goal,node_ids:ids}),view=caseClean(res,goal);if(!view||view.status!=='ACTIVE'||!view.current_stage)throw Error('El caso llegó incompleto; no se registró nada.');caseUI.view=view;caseUI.loaded=true;caseUI.model=null;caseUI.confirmClose=false;caseSyncIndex(goal,view);goal.case_draft=null;save();return view}
async function caseSubmitStage(goal,view,text,help){
 const stage=view.current_stage;if(!stage)throw policyError('CASE_CLOSED','Este caso no espera más respuestas.');text=String(text||'').trim();
 if(text.length<CASE_MIN_ANSWER&&!/^no\s+s[eé]\W*$/i.test(text))throw Error(`Escribe una respuesta de al menos ${CASE_MIN_ANSWER} caracteres, o usa «No sé».`);
 const draft=caseDraft(goal,view)||{attempt_id:newId('attempt')};goal.case_draft={case_id:view.case_id,stage:stage.index,attempt_id:draft.attempt_id,text:text.slice(0,CASE_MAX_ANSWER),external_help:help===true};save();
 let res;try{res=await api('/api/case/stage',{goal_id:goal.id,case_id:view.case_id,stage:stage.index,attempt_id:draft.attempt_id,answer:text,external_help:help===true})}catch(e){if(/CASE_STAGE_CONFLICT|CASE_CLOSED|CASE_STAGE_ORDER/.test(e&&e.message||'')){await caseRefresh(goal,view.case_id)}throw e}
 const next=caseClean(res&&res.case,goal);if(!next||!res.stage_result)throw Error('La calificación llegó incompleta; no se registró nada.');
 const sr=next.stages_done.find(s=>s.index===stage.index);if(!sr)throw Error('La calificación no corresponde a esta etapa.');
 const recorded=caseStageEvidence(goal,next.case_id,sr);goal.case_draft=null;caseUI.view=next;caseSyncIndex(goal,next);save();return {view:next,stage:sr,evidence:recorded.length}
}
function caseVerdictChip(v){const s=E('span',CASE_VERDICT_LABEL[v]||v);s.className='case-verdict '+(CASE_VERDICT_CLASS[v]||'v-no_evaluable');return s}
function caseStageBlock(parent,s,open=false){const d=E('details'),sm=X('summary',`Etapa ${s.index+1} · ${CASE_KIND_LABEL[s.kind]}`);d.className='case-stage';if(open)d.open=true;d.append(sm,X('p',s.prompt),E('small','Tu respuesta:'),E('p',s.answer));if(s.help_used)d.append(E('small','Declaraste ayuda externa: esta etapa no cuenta como evidencia.'));if(s.dont_know)d.append(E('small','Dijiste «No sé»: no cuenta como evidencia.'));
 for(const c of s.criteria){const row=E('p');row.className='case-criterion';row.append(caseVerdictChip(c.verdict),E('span',' '),X('span',c.label));d.append(row);if(c.quote)d.append(E('small','Tu frase: «'+c.quote+'» '));if(c.comment)d.append(X('small',c.comment))}
 if(s.feedback)d.append(X('p',s.feedback));parent.append(d)}
function caseSummaryLines(view,goal){const by=new Map();for(const s of view.stages_done)for(const n of s.node_results){const r=by.get(n.node_id)||{CORRECT:0,PARTIAL:0,MISCONCEPTION:0,UNKNOWN:0};r[n.status]++;by.set(n.node_id,r)}return view.node_ids.map(id=>{const name=(view.topics.find(t=>t.node_id===id)||{}).name||goal.nodes.find(n=>n.id===id)?.name||id,r=by.get(id)||{CORRECT:0,PARTIAL:0,MISCONCEPTION:0,UNKNOWN:0};return `${name}: ${r.CORRECT} acierto(s), ${r.PARTIAL} parcial(es), ${r.MISCONCEPTION} fallo(s), ${r.UNKNOWN} sin veredicto`})}
function caseActiveScreen(b,goal,view){
 const total=view.stage_count,done=view.stages_done.length,idx=view.current_stage?view.current_stage.index:done,bar=E('div'),stageLine=X('p',`Etapa ${idx+1} de ${total} · ${view.current_stage?CASE_KIND_LABEL[view.current_stage.kind]:''}`);bar.className='lesson-bar';for(let i=0;i<total;i++){const seg=E('span');seg.className='lesson-seg'+(i<done?' is-done':i===done?' is-current':'');bar.append(seg)}
 const prog=E('div');prog.className='lesson-progress';stageLine.className='lesson-stage';prog.append(stageLine,bar);b.append(prog,E('small','Puedes salir y volver otro día: tu caso queda guardado.'));
 b.append(X('h3',view.title),X('p',view.situation));const list=E('ul');list.className='case-data';for(const d of view.data)list.append(X('li',`${d.label}: ${d.value}`));b.append(E('small','Datos del caso (no todos son necesarios):'),list);
 if(view.topics.length)b.append(X('small','Temas que integra: '+view.topics.map(t=>t.name).join(', ')));
 if(view.grounding&&view.grounding.status==='cited')for(const c of view.grounding.citations)b.append(E('small',`Fuente: ${c.title} — «${c.quote}»`));
 for(const s of view.stages_done)caseStageBlock(b,s);
 const stage=view.current_stage;if(!stage)return;uncheckedNote(b,view.content_check);const draft=caseDraft(goal,view),ta=E('textarea'),help=E('input'),label=E('label');ta.value=draft?draft.text:'';ta.placeholder='Tu respuesta, con tus palabras y sin ayuda. Explica qué decides y por qué.';ta.maxLength=CASE_MAX_ANSWER;ta.rows=7;help.type='checkbox';help.checked=draft?draft.external_help===true:false;label.append(help,E('span',' Usé apuntes, otra persona u otra IA en esta etapa (se califica, pero no cuenta como evidencia)'));
 ta.oninput=()=>caseSaveDraft(goal,view,ta.value,help.checked);help.onchange=()=>caseSaveDraft(goal,view,ta.value,help.checked);
 b.append(X('h3',stage.prompt),ta,label,E('small','No verás la etapa siguiente ni los criterios hasta calificar esta.'));
 b.append(B('Calificar esta etapa',answerTap('Calificando tu respuesta…',async()=>{const at=screenKey();let out;try{out=await caseSubmitStage(goal,view,ta.value,help.checked)}catch(e){if(!/CASE_STAGE_CONFLICT|CASE_CLOSED|CASE_STAGE_ORDER/.test(e?.message||''))throw e;renderAt(at);note('Este caso cambió en otra pantalla. Esto es lo que quedó guardado.',true);return}note(out.evidence?'Etapa calificada. Se registró evidencia de '+out.evidence+' tema(s) que cuenta como una sola observación del caso.':'Etapa calificada. No se registró evidencia de esta etapa.');renderAt(at)})),B('Guardar y salir',()=>{caseSaveDraft(goal,view,ta.value,help.checked);page='dashboard';render()},true));
 if(caseUI.confirmClose){b.append(E('p','Ver la respuesta modelo cierra este caso: no podrás seguir respondiéndolo ni reintentarlo para ganar evidencia. Lo ya calificado se conserva.'),B('Sí, cerrar el caso y ver la respuesta modelo',()=>task('Abriendo la respuesta modelo…',async()=>{await caseShowModel(goal,view,true);render()})),B('Seguir con el caso',()=>{caseUI.confirmClose=false;render()},true))}
 else b.append(B('Ver la respuesta modelo (cierra el caso)',()=>{caseUI.confirmClose=true;render()},true));
 b.append(B('Abandonar este caso',()=>task('Abandonando…',async()=>{const res=await api('/api/case/abandon',{goal_id:goal.id,case_id:view.case_id}),next=caseClean(res&&res.case,goal);if(next){caseUI.view=next;caseSyncIndex(goal,next)}goal.case_draft=null;save();render()}),true))
}
async function caseShowModel(goal,view,close){const res=await api('/api/case/model',{goal_id:goal.id,case_id:view.case_id,...(close?{confirm_close:true}:{})}),next=caseClean(res&&res.case,goal);if(!next||!Array.isArray(res.stages))throw Error('La respuesta modelo llegó incompleta.');caseUI.model=res.stages.slice(0,5).map(s=>({index:Number(s.index)||0,kind:CASE_KIND_LABEL[s.kind]?s.kind:'diagnose',prompt:String(s.prompt||'').slice(0,500),model_answer:String(s.model_answer||'').slice(0,700),commentary:String(s.commentary||'').slice(0,500)}));caseUI.view=next;caseUI.confirmClose=false;caseSyncIndex(goal,next);goal.case_draft=null;save();return next}
function caseModelScreen(b,goal,view){b.append(X('h3','Respuesta modelo comentada · '+view.title),E('small','Es una forma razonada de resolverlo, no la única. Verla no cambia la evidencia ya registrada y cierra este caso.'));for(const s of caseUI.model){const d=E('details');d.className='case-stage';d.open=true;d.append(X('summary',`Etapa ${s.index+1} · ${CASE_KIND_LABEL[s.kind]}`),X('p',s.prompt),E('small','Respuesta modelo'),X('p',s.model_answer),E('small','Por qué'),X('p',s.commentary));const mine=view.stages_done.find(x=>x.index===s.index);if(mine)d.append(E('small','Tu respuesta:'),E('p',mine.answer));b.append(d)}b.append(B('Volver al caso',()=>{caseUI.model=null;render()},true))}
function caseHome(b,goal){
 const ids=caseEvidencedNodes(goal);b.append(E('p','Un caso práctico es un problema auténtico de varias decisiones que integra varios temas que ya practicaste. Tú respondes cada etapa con tus palabras y se califica contra criterios que no ves de antemano.'),E('small','Cuenta como desempeño de aplicación e interpretación solo si respondes sin ayuda; no concede dominio por sí solo y su calificación del modelo necesita una confirmación local.'));
 if(ids.length<CASE_MIN_TOPICS){b.append(E('p',`Aún no hay suficientes temas con evidencia propia (${ids.length} de ${CASE_MIN_TOPICS}). Practica más temas de esta meta y vuelve.`));return}
 const pick=casePick(goal);b.append(X('p','Temas que integraría: '+pick.map(id=>goal.nodes.find(n=>n.id===id)?.name||id).join(', ')),B('Empezar un caso',()=>task('Preparando tu caso…',async()=>{const at=screenKey();await caseStart(goal);renderAt(at)})))
}
async function caseViewPage(){
 const goal=g();if(!goal){page='home';render();return}if(caseUI.goal_id!==goal.id)caseReset(goal);const b=studyBlock(goal,'Caso práctico · '+goal.goal);
 if(!caseUI.loaded){b.append(E('p','Buscando tu caso…'));const at=screenKey();let ran=await task('Cargando tu caso…',async()=>{const id=caseBrowse===goal.id?'':expertToday(goal,'case_stage')?.case_id||'';try{await caseRefresh(goal,id)}catch(e){if(!id||!/no existe/.test(e?.message||''))throw e;await caseRefresh(goal)}});if(!ran){markViewPending(goal);b.append(E('p','Hay otra acción en curso; tu caso se carga en cuanto termine.'));return}if(caseUI.loaded){renderAt(at);return}b.append(E('p','No pude leer el caso ahora. No se perdió nada.'),B('Reintentar',()=>render()),B('Volver al mapa',()=>{page='dashboard';render()},true));if(expertToday(goal,'case_stage'))b.append(B('Seguir con la ruta',()=>expertToLearn(goal),true));return}
 const view=caseUI.view;if(caseUI.conflicts)b.append(E('small',`${caseUI.conflicts} etapa(s) tienen un identificador de intento en conflicto y no se registraron como evidencia.`));
 if(view&&caseUI.model){caseModelScreen(b,goal,view);return}
 if(caseTodayScreen(b,goal,view))return;
 if(view&&view.status==='ACTIVE'){caseActiveScreen(b,goal,view);b.append(B('Volver al mapa',()=>{page='dashboard';render()},true));return}
 if(view){b.append(X('h3',view.title),E('p','Estado: '+CASE_STATUS_LABEL[view.status]),X('p',view.situation));for(const s of view.stages_done)caseStageBlock(b,s);
  if(view.stages_done.length){b.append(E('h3','Resumen por tema'));for(const line of caseSummaryLines(view,goal))b.append(E('p',line));b.append(E('small','Cada etapa sin ayuda y con veredicto válido cuenta como una sola observación del caso para sus temas. Un fallo evaluable cuenta como cualquier otro.'))}
  if(view.status==='FINISHED'||view.model_viewed)b.append(B(view.model_viewed?'Ver la respuesta modelo otra vez':'Ver la respuesta modelo comentada',()=>task('Abriendo la respuesta modelo…',async()=>{await caseShowModel(goal,view,false);render()}),true));
  if(view.status==='FINISHED')b.append(B('Pedir validación a un mentor',()=>{startMentor(goal,{kind:'case',id:view.case_id});page='mentor';render()}));
  b.append(B('Empezar otro caso',()=>{caseUI.view=null;caseUI.model=null;render()},true),B('Volver al mapa',()=>{page='dashboard';render()},true));return}
 caseHome(b,goal);
 if(caseUI.history.length){const h=block('Tus casos anteriores');for(const c of caseUI.history)h.append(E('p',`${c.title} · ${CASE_STATUS_LABEL[c.status]}`),B('Abrir',()=>task('Abriendo…',async()=>{await caseRefresh(goal,c.case_id);render()}),true))}
 b.append(B('Validaciones de mentores',()=>{page='mentor';render()},true),B('Volver al mapa',()=>{page='dashboard';render()},true))
}
// ---- B. Validación de un mentor: atestación declarada, capa propia. Nunca es EVIDENCE: no toca cobertura, independencia, racha ni calendario. ----
function mentorEvents(goal){return (goal&&Array.isArray(goal.events)?goal.events:[]).filter(e=>e&&(e.type==='MENTOR_ATTESTATION'||e.type==='MENTOR_ATTESTATION_REVISION'))}
function mentorValues(raw,levelKeys=null){
 const name=String(raw&&raw.mentor_name||'').trim(),role=String(raw&&raw.mentor_role||'').trim(),date=String(raw&&raw.date||'').trim(),comment=String(raw&&raw.comment||'').trim(),levels=raw&&raw.levels&&typeof raw.levels==='object'?raw.levels:null;
 if(name.length<2||name.length>80)throw policyError('INVALID_MENTOR','Escribe el nombre del mentor (2 a 80 caracteres).');if(role.length<2||role.length>80)throw policyError('INVALID_MENTOR','Escribe el rol del mentor (2 a 80 caracteres).');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T12:00:00Z'))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)throw policyError('INVALID_MENTOR','La fecha debe tener el formato AAAA-MM-DD.');
 if(comment.length>400)throw policyError('INVALID_MENTOR','El comentario admite hasta 400 caracteres.');
 const keys=levels?Object.keys(levels):[];if(!keys.length||keys.length>8||keys.some(k=>!/^[a-z0-9_]{1,40}$/.test(k)||!Number.isInteger(levels[k])||levels[k]<0||levels[k]>3))throw policyError('INVALID_MENTOR','Captura un nivel de 0 a 3 por criterio.');
 if(levelKeys&&(keys.length!==levelKeys.length||levelKeys.some(k=>!keys.includes(k))))throw policyError('INVALID_MENTOR','Los niveles deben cubrir los mismos criterios de la atestación.');
 return {mentor_name:name,mentor_role:role,date,levels:Object.fromEntries(keys.map(k=>[k,levels[k]])),comment}
}
function mentorAdd(goal,attestation){
 const a=attestation&&typeof attestation==='object'?attestation:null;if(!a||a.type!=='MENTOR_ATTESTATION'||typeof a.attestation_id!=='string'||!a.attestation_id||a.code_verified!==true||a.declared_by!=='learner')throw policyError('INVALID_MENTOR','El registro del mentor no es válido.');
 if(!MENTOR_CODE_RE.test(String(a.code||'')))throw policyError('INVALID_MENTOR','El código de verificación no es válido.');
 const ids=Array.isArray(a.node_ids)?a.node_ids.map(String):[];if(!ids.length||ids.some(id=>!goal.nodes.some(n=>n.id===id)))throw policyError('INVALID_MENTOR','La validación apunta a temas que no están en esta meta.');
 goal.events=Array.isArray(goal.events)?goal.events:[];if(mentorEvents(goal).some(e=>e.type==='MENTOR_ATTESTATION'&&e.attestation_id===a.attestation_id))return false;
 const values=mentorValues(a),event={type:'MENTOR_ATTESTATION',attestation_id:a.attestation_id.slice(0,120),source:{kind:a.source&&a.source.kind==='challenge'?'challenge':'case',id:String(a.source&&a.source.id||'').slice(0,120),...(a.source&&a.source.attempt_id?{attempt_id:String(a.source.attempt_id).slice(0,120)}:{})},node_ids:ids,...values,code:a.code,content_digest:String(a.content_digest||''),declared_by:'learner',code_verified:true,...(typeof a.attestation_mac==='string'&&/^[0-9a-f]{64}$/.test(a.attestation_mac)?{attestation_mac:a.attestation_mac}:{}),goal_id:goal.id,at:Number.isFinite(a.at)?a.at:now(),policy_version:MENTOR_VERSION};
 goal.events.push(event);save();return true
}
// Edición/anulación: nunca se borra ni se sobrescribe; se agrega una revisión y el estado vigente se deriva del ledger.
function mentorRevise(goal,attestationId,action,input={}){
 const cur=mentorAttestations(goal).find(a=>a.id===attestationId);if(!cur)throw policyError('INVALID_MENTOR','La atestación no existe.');if(cur.voided)throw policyError('MENTOR_VOIDED','Esa atestación ya está anulada.');
 const base={type:'MENTOR_ATTESTATION_REVISION',revision_id:newId('mrev'),attestation_id:attestationId,action,at:now(),policy_version:MENTOR_VERSION},reason=String(input.reason||'').trim();
 if(action==='void'){if(reason.length<3||reason.length>300)throw policyError('INVALID_MENTOR','Anular exige un motivo (3 a 300 caracteres).');Object.assign(base,{reason})}
 else if(action==='edit'){Object.assign(base,mentorValues(input,Object.keys(cur.levels)));if(reason){if(reason.length<3||reason.length>300)throw policyError('INVALID_MENTOR','El motivo admite de 3 a 300 caracteres.');base.reason=reason}}
 else throw policyError('INVALID_MENTOR','Acción desconocida.');
 goal.events.push(base);save();return base
}
function mentorAttestations(goal){
 const map=new Map(),order=[];
 for(const e of mentorEvents(goal)){
  if(e.type==='MENTOR_ATTESTATION'){if(map.has(e.attestation_id))continue;map.set(e.attestation_id,{id:e.attestation_id,source:e.source||{},node_ids:Array.isArray(e.node_ids)?[...e.node_ids]:[],mentor_name:e.mentor_name,mentor_role:e.mentor_role,date:e.date,levels:{...(e.levels||{})},comment:e.comment||'',code:e.code,registered_at:Number(e.at)||0,verified:e.code_verified===true,voided:false,void_reason:'',history:[]});order.push(e.attestation_id);continue}
  const a=map.get(e.attestation_id);if(!a||a.voided)continue;
  if(e.action==='void'){a.history.push({action:'void',at:e.at,reason:e.reason||''});a.voided=true;a.void_reason=e.reason||''}
  else if(e.action==='edit'){a.history.push({action:'edit',at:e.at,reason:e.reason||'',before:{mentor_name:a.mentor_name,mentor_role:a.mentor_role,date:a.date,levels:{...a.levels},comment:a.comment}});Object.assign(a,{mentor_name:e.mentor_name,mentor_role:e.mentor_role,date:e.date,levels:{...(e.levels||{})},comment:e.comment||''})}
 }
 return order.map(id=>map.get(id))
}
// La vigencia cuenta desde la fecha más antigua entre la declarada y la del registro: una fecha inventada hacia delante no la alarga.
// Una fecha declarada posterior al registro (+1 día) o un registro en el futuro no son creíbles: la validación se trata como vencida, nunca como eterna.
function mentorEffectiveAt(a){const declared=Date.parse(String(a.date)+'T12:00:00Z'),reg=Number(a.registered_at);if(!Number.isFinite(declared)||!Number.isFinite(reg)||reg<=0||declared>reg+DAY)return NaN;return Math.min(declared,reg)}
function mentorLine(a){if(a.verified===false)return `Declarado por ti, sin verificar en esta instalación: ${a.mentor_name}, ${a.mentor_role}, ${a.date}`;return `Validado por ${a.mentor_name}, ${a.mentor_role}, ${a.date} (declarado por ti)`}
function mentorStateOf(a,at=now()){if(a.voided)return 'voided';const eff=mentorEffectiveAt(a);if(!Number.isFinite(eff)||Number(a.registered_at)>at+DAY||at-eff>EXPERT_STALE_DAYS*DAY)return 'expired';if(a.verified===false)return 'unverified';const levels=Object.values(a.levels);return levels.length>0&&levels.every(v=>v>=2)?'declared':'observed'}
function mentorNodeState(goal,nodeId,at=now()){
 const items=mentorAttestations(goal).filter(a=>!a.voided&&a.node_ids.includes(nodeId));if(!items.length)return {state:'none',label:MENTOR_STATE_TEXT.none,attestation:null,line:''};
 const rank=x=>(x.verified!==false?1e15:0)+(Number.isFinite(mentorEffectiveAt(x))?mentorEffectiveAt(x):-1e14),best=[...items].sort((x,y)=>rank(y)-rank(x))[0],state=mentorStateOf(best,at);
 return {state,label:MENTOR_STATE_TEXT[state],attestation:best,line:mentorLine(best)}
}
function rememberChallengeReport(goal,c,attemptId,evidence,reflection,res){
 if(!c||!res||res.status==='INSUFFICIENT'||!c.item_id||!c.commit_attempt_id)return false;goal.challenge_reports=Array.isArray(goal.challenge_reports)?goal.challenge_reports:[];
 if(goal.challenge_reports.some(r=>r&&r.attempt_id===attemptId))return false;goal.challenge_reports.unshift({item_id:c.item_id,node_id:c.node_id,title:String(c.pub&&c.pub.title||'').slice(0,90),commit_attempt_id:c.commit_attempt_id,attempt_id:attemptId,evidence:Object.fromEntries(Object.entries(evidence||{}).slice(0,3).map(([k,v])=>[String(k).slice(0,30),String(v).slice(0,500)])),reflection:String(reflection||'').slice(0,900),at:now()});if(goal.challenge_reports.length>10)goal.challenge_reports.length=10;save();return true
}
let mentorUI={goal_id:null,source:null,pack:null,notice:'',editing:null,voiding:null};
function startMentor(goal,source){mentorUI={goal_id:goal.id,source,pack:null,notice:'',editing:null,voiding:null}}
function mentorSourceForRequest(goal,src){if(!src)return null;if(src.kind==='case')return {kind:'case',id:src.id};const r=(goal.challenge_reports||[]).find(x=>x&&x.attempt_id===src.attempt_id);return r?{kind:'challenge',id:r.item_id,attempt_id:r.attempt_id,commit_attempt_id:r.commit_attempt_id,evidence:r.evidence,reflection:r.reflection}:null}
async function mentorRequestPackage(goal,src){const source=mentorSourceForRequest(goal,src);if(!source)throw Error('No encuentro la fuente de ese paquete.');const pack=await api('/api/mentor/package',{goal_id:goal.id,source});if(!pack||typeof pack.html!=='string'||typeof pack.text!=='string'||!MENTOR_CODE_RE.test(String(pack.code||''))||!Array.isArray(pack.criteria)||!pack.criteria.length)throw Error('El paquete llegó incompleto.');mentorUI.pack={...pack,request:source,criteria:pack.criteria.map(c=>({id:String(c.id),text:String(c.text)})),node_ids:(pack.node_ids||[]).map(String)};return mentorUI.pack}
function mentorDownload(pack){const url=URL.createObjectURL(new Blob([pack.html],{type:'text/html;charset=utf-8'})),a=E('a');a.href=url;a.download=String(pack.filename||'validacion-mentor.html').replace(/[^A-Za-z0-9._-]/g,'-');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function mentorCopy(pack){if(typeof navigator!=='undefined'&&navigator.clipboard&&navigator.clipboard.writeText){await navigator.clipboard.writeText(pack.text);return true}return false}
async function mentorRegister(goal,pack,form){
 const levels={};for(const c of pack.criteria){const raw=form.levels[c.id],v=raw===''||raw==null?NaN:Number(raw);if(!Number.isInteger(v)||v<0||v>3)throw Error('Captura un nivel para cada criterio.');levels[c.id]=v}
 const res=await api('/api/mentor/register',{goal_id:goal.id,source:pack.request,attestation_id:newId('mentor'),mentor_name:form.name,mentor_role:form.role,date:form.date,levels,comment:form.comment,code:form.code});
 if(!res||!res.attestation)throw Error('El registro llegó incompleto.');mentorAdd(goal,res.attestation);return res
}
function mentorForm(parent,goal,pack){
 const name=E('input'),role=E('input'),date=E('input'),comment=E('textarea'),code=E('input'),selects={};name.placeholder='Nombre del mentor';role.placeholder='Rol del mentor (por ejemplo, ingeniero de calidad)';date.type='date';date.value=new Date(now()).toISOString().slice(0,10);comment.placeholder='Comentario del mentor (opcional)';code.placeholder='Código de verificación que devolvió el mentor';
 parent.append(E('h3','Registrar lo que dictaminó el mentor'),E('small','Captura lo que el mentor te devolvió. Es una atestación declarada por ti: la app no verifica quién es el mentor.'),name,role,date);
 for(const c of pack.criteria){const row=E('div'),sel=E('select'),blank=E('option','Elige un nivel');blank.value='';sel.append(blank);row.append(E('small',c.text));for(const [n,t] of MENTOR_SCALE){const o=E('option',`${n} · ${t}`);o.value=String(n);sel.append(o)}selects[c.id]=sel;row.append(sel);parent.append(row)}
 parent.append(comment,code,B('Registrar validación (declarada)',()=>task('Verificando el código…',async()=>{const levels={};for(const c of pack.criteria)levels[c.id]=selects[c.id].value;await mentorRegister(goal,pack,{name:name.value,role:role.value,date:date.value,comment:comment.value,code:code.value,levels});mentorUI.pack=null;mentorUI.notice='Validación registrada como declarada por ti.';render()})))
}
function mentorListBlock(goal){
 const b=block('Validaciones registradas');b.append(E('small','Siempre se muestran como declaradas por ti. No cuentan como evidencia, dominio ni cobertura.'));const items=mentorAttestations(goal);if(!items.length)b.append(E('p','Aún no hay validaciones.'));
 for(const a of items){const box=E('div');box.className='mentor-item';const state=mentorStateOf(a),chip=E('span',state==='voided'?'Anulada':MENTOR_STATE_TEXT[state]);chip.className='mentor-state '+(state==='declared'?'s-declared':state==='observed'?'s-observed':state==='expired'?'s-expired':'s-none');
  box.append(chip,E('p',mentorLine(a)),X('small','Temas: '+a.node_ids.map(id=>goal.nodes.find(n=>n.id===id)?.name||id).join(', ')+' · Niveles: '+Object.entries(a.levels).map(([k,v])=>`${k.replace(/^c_/,'')} ${v}`).join(', ')));if(a.comment)box.append(E('small','Comentario: '+a.comment));if(a.voided)box.append(E('small','Motivo de la anulación: '+a.void_reason));
  for(const h of a.history)box.append(X('small',(h.action==='void'?'Anulada':'Editada')+' el '+new Date(h.at).toISOString().slice(0,10)+(h.reason?' · '+h.reason:'')+(h.before?` · antes: ${h.before.mentor_name}, ${h.before.mentor_role}, ${h.before.date}`:'')));
  if(!a.voided){
   if(mentorUI.editing===a.id){const name=E('input'),role=E('input'),date=E('input'),comment=E('textarea'),reason=E('input'),sels={};name.value=a.mentor_name;role.value=a.mentor_role;date.value=a.date;comment.value=a.comment;reason.placeholder='Motivo de la edición (opcional)';box.append(name,role,date);for(const k of Object.keys(a.levels)){const sel=E('input');sel.type='number';sel.min='0';sel.max='3';sel.value=String(a.levels[k]);sels[k]=sel;box.append(E('small','Nivel · '+k.replace(/^c_/,'')),sel)}box.append(comment,reason,B('Guardar edición',()=>{try{const levels={};for(const k of Object.keys(sels))levels[k]=Number(sels[k].value);mentorRevise(goal,a.id,'edit',{mentor_name:name.value,mentor_role:role.value,date:date.value,levels,comment:comment.value,reason:reason.value});mentorUI.editing=null;render()}catch(e){note(e&&e.message||String(e),true)}}),B('Cancelar',()=>{mentorUI.editing=null;render()},true))}
   else if(mentorUI.voiding===a.id){const reason=E('input');reason.placeholder='Motivo (obligatorio)';box.append(reason,B('Confirmar anulación',()=>{try{mentorRevise(goal,a.id,'void',{reason:reason.value});mentorUI.voiding=null;render()}catch(e){note(e&&e.message||String(e),true)}}),B('Cancelar',()=>{mentorUI.voiding=null;render()},true))}
   else box.append(B('Editar',()=>{mentorUI.editing=a.id;mentorUI.voiding=null;render()},true),B('Anular',()=>{mentorUI.voiding=a.id;mentorUI.editing=null;render()},true))}
  b.append(box)}
}
function mentorView(){
 const goal=g();if(!goal){page='home';render();return}app.replaceChildren();nav();if(mentorUI.goal_id!==goal.id)startMentor(goal,null);
 const b=block('Validación de un mentor · '+goal.goal,'activity-panel');
 b.append(E('p','Un mentor es una persona real que ve lo que hiciste y dictamina lo que observa. Generas un paquete para compartir (archivo o texto), el mentor llena su hoja y te devuelve un código; tú registras lo que dictaminó.'),E('small','Importante: esto es una atestación declarada por ti, no una certificación. La app no verifica quién es el mentor y no impide validarte a ti mismo. El paquete no incluye la rúbrica ni la respuesta modelo.'));
 if(mentorUI.notice)b.append(E('p',mentorUI.notice));
 if(mentorUI.pack){const pack=mentorUI.pack;b.append(X('h3','Paquete: '+pack.title),E('p','Código de verificación:'));const code=E('p',pack.code);code.className='mentor-code';b.append(code,B('Descargar paquete (HTML)',()=>mentorDownload(pack)),B('Copiar como texto',()=>task('Copiando…',async()=>{note(await mentorCopy(pack)?'Texto copiado.':'Tu navegador no permitió copiar; descarga el archivo.')}),true),B('Descartar este paquete',()=>{mentorUI.pack=null;render()},true));mentorForm(b,goal,pack)}
 else{if(!mentorUI.synced){mentorUI.synced=true;caseRefresh(goal).then(()=>{if(page==='mentor')render()}).catch(()=>{})}const finished=caseList(goal).filter(c=>c&&c.status==='FINISHED'&&(!caseUI.loaded||caseUI.history.some(h=>h.case_id===c.case_id))),reports=(goal.challenge_reports||[]).filter(r=>r&&r.attempt_id);b.append(E('h3','¿Qué quieres que valide?'));if(!finished.length&&!reports.length)b.append(E('p','Aún no tienes un caso terminado ni un reto del mundo real con informe.'));
  for(const c of finished)b.append(X('p','Caso: '+c.title),B('Generar paquete de este caso',()=>task('Preparando el paquete…',async()=>{await mentorRequestPackage(goal,{kind:'case',id:c.case_id});render()}),true));
  for(const r of reports)b.append(X('p','Reto: '+(r.title||'sin título')),B('Generar paquete de este reto',()=>task('Preparando el paquete…',async()=>{await mentorRequestPackage(goal,{kind:'challenge',attempt_id:r.attempt_id});render()}),true))}
 b.append(B('Volver al caso práctico',()=>{page='case';render()},true),B('Volver al mapa',()=>{page='dashboard';render()},true));mentorListBlock(goal)
}
function authenticLine(box,goal,nodeId){const st=mentorNodeState(goal,nodeId),row=E('p'),chip=X('span',st.label);chip.className='mentor-state '+(st.state==='declared'?'s-declared':st.state==='observed'?'s-observed':st.state==='expired'||st.state==='unverified'?'s-expired':'s-none');row.append(E('span','Desempeño auténtico (ejercer): '),chip);box.append(row);if(st.attestation)box.append(E('small',st.line+' · declarada, no verificada; no cuenta en las 7 capas ni concede dominio.'))}
function normalizeCaseIndex(list){return (Array.isArray(list)?list:[]).filter(c=>c&&typeof c==='object'&&typeof c.case_id==='string'&&c.case_id).slice(0,50).map(c=>({case_id:c.case_id.slice(0,120),title:String(c.title||'').slice(0,100),status:CASE_STATUS_LABEL[c.status]?c.status:'ACTIVE',node_ids:(Array.isArray(c.node_ids)?c.node_ids:[]).map(String).slice(0,5),stage_count:Number(c.stage_count)||0,created_at:Number(c.created_at)||0}))}
function normalizeCaseDraft(d){return d&&typeof d==='object'&&typeof d.case_id==='string'&&Number.isInteger(d.stage)?{case_id:d.case_id.slice(0,120),stage:d.stage,attempt_id:typeof d.attempt_id==='string'&&d.attempt_id?d.attempt_id.slice(0,120):newId('attempt'),text:String(d.text||'').slice(0,1500),external_help:d.external_help===true}:null}
const stepsUnavailable=new Set();
const DEPTH_OPTIONS=[['curiosidad','Curiosidad: entender lo esencial'],['solido','Sólido: usarlo con confianza'],['profesional','Profesional: resolver problemas reales'],['experto','Experto: dominio profundo']];
const MAP_AREAS_VERSION='map_areas_v1',AREA_AUTO_EXPAND_REMAINING=2,AREA_RETRY_MS=600000,expandingAreas=new Set(),expandFailures=new Map();
function goalAreas(goal){return Array.isArray(goal?.areas)?goal.areas.filter(a=>a&&a.id&&a.name):[]}
function pendingAreas(goal){return goalAreas(goal).filter(a=>a.status!=='expanded')}
function incompleteTopics(goal){let open=new Set(goalAreas(goal).filter(a=>a.status==='expanded').flatMap(a=>Array.isArray(a.node_ids)?a.node_ids:[]));return goal.nodes.filter(n=>open.has(n.id)&&!settled(goal,n.id)&&!curriculumContinued(goal,n.id))}
function shouldAutoExpand(goal){return pendingAreas(goal).length>0&&incompleteTopics(goal).length<=AREA_AUTO_EXPAND_REMAINING}
function areaEstimate(goal){let areas=goalAreas(goal);return areas.reduce((t,a)=>t+(a.status==='expanded'?(a.node_ids||[]).length:Number(a.estimated_topics)||8),0)}
function applyAreaExpansion(goal,areaId,res){let area=goalAreas(goal).find(a=>a.id===areaId);if(!area)throw policyError('INVALID_AREA','El área no pertenece a esta meta.');if(area.status==='expanded')return false;let nodes=Array.isArray(res?.nodes)?res.nodes:[],coverage=Array.isArray(res?.coverage)?res.coverage:[];if(res?.area_id!==areaId||nodes.length<4)throw policyError('INVALID_AREA_EXPANSION','La expansión no corresponde al área pedida.');let existing=new Set(goal.nodes.map(n=>n.id)),fresh=new Set();for(let n of nodes){if(!n||typeof n.id!=='string'||!n.id.startsWith(areaId+'-')||existing.has(n.id)||fresh.has(n.id))throw policyError('INVALID_AREA_EXPANSION','La expansión trae identidades inválidas o repetidas.');fresh.add(n.id)}for(let n of nodes)if(!Array.isArray(n.prerequisites)||n.prerequisites.some(d=>d===n.id||(!existing.has(d)&&!fresh.has(d))))throw policyError('INVALID_AREA_EXPANSION','La expansión trae prerrequisitos inexistentes.');if(coverage.some(c=>!c||!fresh.has(c.id)))throw policyError('INVALID_AREA_EXPANSION','La cobertura no corresponde a los temas nuevos.');goal.nodes.push(...nodes.map(n=>({...n,prerequisites:[...n.prerequisites],probe:n.probe&&typeof n.probe==='object'?{...n.probe}:null})));goal.coverage=Array.isArray(goal.coverage)?goal.coverage:[];goal.coverage.push(...coverage);area.status='expanded';area.node_ids=nodes.map(n=>n.id);if(res.content_check)area.content_check=res.content_check;goal.map_updates=Array.isArray(goal.map_updates)?goal.map_updates:[];goal.map_updates.push({type:'AREA_EXPANDED',area_id:areaId,added:nodes.length,at:Date.now()});save();return true}
async function expandArea(goal,areaId){let key=goal.id+':'+areaId,area=goalAreas(goal).find(a=>a.id===areaId);if(!area||area.status==='expanded'||expandingAreas.has(key))return false;let failed=expandFailures.get(key);if(failed&&Date.now()-failed<AREA_RETRY_MS)return false;expandingAreas.add(key);try{let res=await api('/api/map/expand',{goal:goal.goal,context:goal.context||'',area_id:areaId,areas:goalAreas(goal).map(a=>({id:a.id,name:a.name,outcome:a.outcome||''})),existing_nodes:goal.nodes.map(n=>({id:n.id,name:n.name,outcome:n.outcome||''})),depth:goal.depth||'experto'});if(!store.goals.includes(goal))return false;let done=applyAreaExpansion(goal,areaId,res);expandFailures.delete(key);return done}catch(e){expandFailures.set(key,Date.now());return false}finally{expandingAreas.delete(key)}}
function maybeExpandArea(goal){if(!shouldAutoExpand(goal))return Promise.resolve(false);return expandArea(goal,pendingAreas(goal)[0].id).then(done=>{if(done&&goal===g())note('Se abrió una nueva área del mapa.');return done})}
function areaCheckNote(box,goal,a){const names=(Array.isArray(a.content_check?.flagged)?a.content_check.flagged:[]).map(id=>goal.nodes.find(n=>n.id===id)?.name).filter(Boolean);if(names.length)box.append(E('p','La revisión automática encontró dudas en: '+names.join(', ')+'.'));else if(Number(a.content_check?.issues)>0)box.append(E('p','La revisión automática encontró dudas en esta área.'));else uncheckedNote(box,a.content_check)}
function renderAreas(box,goal){let areas=goalAreas(goal);if(!areas.length)return;box.append(E('p',`${goal.scope||''} ✓ verificada · ≈ saltada por diagnóstico, sin comprobar. ${areas.filter(a=>a.status==='expanded').length} de ${areas.length} áreas abiertas · ${goal.nodes.length} temas ahora · ≈${areaEstimate(goal)} en total.`.trim()));for(let a of areas){let open=a.status==='expanded',done=open&&(a.node_ids||[]).length&&(a.node_ids||[]).every(id=>settled(goal,id)),approx=open&&!done&&(a.node_ids||[]).length&&(a.node_ids||[]).every(id=>settled(goal,id)||curriculumContinued(goal,id)),line=X('p',`${done?'✓':approx?'≈':open?'→':'○'} ${a.name}${open?` · ${(a.node_ids||[]).length} temas`:` · ≈${a.estimated_topics||8} temas (sin abrir)`}`);box.append(line);if(open)areaCheckNote(box,goal,a);if(!open)box.append(areaOpenButton(goal,a));if(areaProbeAvailable(goal,a))box.append(areaProbeButton(goal,a,'Comprobar qué ya sé: '+a.name))}}
function areaOpenButton(goal,a){return B('Abrir ahora',()=>task('Abriendo el área…',async()=>{const at=screenKey();expandFailures.delete(goal.id+':'+a.id);let ok=await expandArea(goal,a.id);if(!ok)throw Error('No se pudo abrir el área ahora; reintenta en un momento.');renderAt(at)}),true)}
const STUDY_PLAN_VERSION='study_plan_v1',PLAN_STATE_TEXT={done:'Hecho',skipped:'Saltado por diagnóstico',review:'Repaso pendiente',ready:'Listo para empezar',locked:'Te conviene esperar'};
function studyPlan(goal,at){
 at=Number.isFinite(at)?at:now();
 const nodes=relevant(goal),byId=Object.fromEntries((goal.nodes||[]).map(n=>[n.id,n])),order=nodes.map(n=>n.id),dependents={};
 const prqAll=prerequisiteReviews(goal),prqP=new Set(prqAll.map(r=>r.prerequisite)),shadow=prqShadow(goal,prqAll),pendingPrq=prerequisiteReviewPending(goal);
 for(const n of goal.nodes||[])for(const d of n.prerequisites||[])(dependents[d]=dependents[d]||[]).push(n.id);
 const ref=id=>({id,name:byId[id].name}),topic=n=>{
  const missing=(n.prerequisites||[]).filter(d=>byId[d]&&!readyToAdvance(goal,d)).map(ref),due=learningState(goal,n.id,at).review_due,
   blocking=shadow.has(n.id)?missing.filter(m=>!shadow.has(m.id)&&!prqP.has(m.id)):missing,
   pr=pendingPrq.find(r=>r.prerequisite===n.id),
   state=settled(goal,n.id)?'done':placementSkipped(goal,n.id)?'skipped':due&&!pr?'review':blocking.length?'locked':'ready';
  return {node_id:n.id,name:n.name,state,missing,review_reason:pr?prerequisiteReviewReason(pr):null,unlocks:(dependents[n.id]||[]).filter(id=>byId[id]).sort((a,b)=>order.indexOf(a)-order.indexOf(b)).slice(0,3).map(ref),review_due:Boolean(due),continued:(goal.events||[]).some(e=>e&&e.type==='CURRICULUM_CONTINUED'&&e.node_id===n.id)}};
 const topics=nodes.map(topic),areas=goalAreas(goal),groups=[];
 if(areas.length){const used=new Set();for(const a of areas){if(a.status==='expanded'){const ids=Array.isArray(a.node_ids)?a.node_ids:[],ts=topics.filter(t=>ids.includes(t.node_id));ts.forEach(t=>used.add(t.node_id));groups.push({area_id:a.id,name:a.name,status:'open',topics:ts})}else groups.push({area_id:a.id,name:a.name,status:'pending',estimated_topics:Number(a.estimated_topics)||8,topics:[]})}
  const rest=topics.filter(t=>!used.has(t.node_id));if(rest.length)groups.push({area_id:'other',name:'Otros temas',status:'open',topics:rest})}
 else groups.push({area_id:'route',name:'Ruta',status:'open',topics});
 let decision=null;try{decision=selectTutorAction(goal,at,{reselect:true})}catch{decision=null}
 const known=new Set(topics.map(t=>t.node_id));let next=decision&&decision.node_id&&known.has(decision.node_id)?{node_id:decision.node_id,reason:String(decision.reason||'')}:null;
 if(!next){const first=topics.find(t=>t.state==='ready');if(first)next={node_id:first.node_id,reason:'Es el primer tema de la ruta que ya puedes empezar.'}}
 const remaining=topics.filter(t=>t.state!=='done'&&t.state!=='skipped').length+groups.filter(x=>x.status==='pending').reduce((t,x)=>t+x.estimated_topics,0);
 return {version:STUDY_PLAN_VERSION,next,remaining,groups};
}
const planNames=list=>list.map(x=>x.name).join(', ');
function planCanStart(goal){let blocker=blockingRepairGoal();return !(blocker&&blocker.id!==goal.id)}
// Lote 2d 8: elegir un tema a mano lo vuelve el bloque de aprendizaje de hoy (node_id y started_at; sin steps_done_at anterior).
// Lote 2f 2: el tema elegido a mano (Mi camino) pasa a ser el bloque learn de hoy. Si el bloque ya terminó
// («Dejar este tema»), vuelve a estar pendiente, siempre que no haya un bloque pendiente anterior que saltar.
function setTodayLearnTopic(goal,id){const d=dailyToday(goal);if(!d||!Array.isArray(d.plan))return false;const plan=d.plan;let i=plan.findIndex(x=>x&&x.kind==='learn'&&x.status==='pending');
 if(i<0){for(let k=plan.length-1;k>=0;k--)if(plan[k]&&plan[k].kind==='learn'){i=k;break}if(i<0)return false;if(plan.slice(0,i).some(x=>x&&x.status==='pending'))return false;plan[i].status='pending';d.index=i}
 const b=plan[i];b.node_id=id;b.started_at=now();delete b.steps_done_at;delete b.learn_end;save();return true}
// Lote 2f 2: «Retomar habilidad» limpia la enseñanza pendiente del tema que se deja y pasa el tema elegido a ser el de hoy.
function focusTopic(goal,id){clearTeachingFor(goal,goal.session?.node);setTodayLearnTopic(goal,id);chooseNext(goal,{focus:id,reselect:true,newVisit:true})}
function planOverride(goal,t){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'PLAN_OVERRIDE',node_id:t.node_id,missing:t.missing.map(x=>x.id),at:now()});focusTopic(goal,t.node_id)}
function planHeader(box,goal,plan,canStart=true,primary=true){
 const t=plan.next&&plan.groups.flatMap(x=>x.topics).find(x=>x.node_id===plan.next.node_id);
 if(t){box.append(X('p','Te recomiendo seguir con: '+t.name),X('p','Por qué: '+humanReason(plan.next.reason)));if(canStart)box.append(B('Empezar lo recomendado',()=>chooseNext(goal,{reselect:true,newVisit:true}),!primary))}
 else box.append(E('p','Por ahora no hay un tema recomendado: revisa los pendientes o abre otra área.'));
 box.append(E('small',`Quedan ≈${plan.remaining} temas en el plan. El orden es una recomendación: puedes elegir otro tema.`));
}
function planTopicLabel(t){let label=PLAN_STATE_TEXT[t.state];if((t.state==='done'||t.state==='skipped')&&t.review_due)label+=' · '+PLAN_STATE_TEXT.review;if(t.continued&&t.state!=='done')label+=' · seguiste con pendientes';return label}
function planTopicBody(box,goal,t,canStart,withStart=true){
 const holder=E('div');
 if(t.missing.length&&t.state!=='done'&&t.state!=='skipped')box.append(E('p','Necesitas antes: '+planNames(t.missing)));
 if(t.unlocks.length)box.append(E('p','Te prepara para: '+planNames(t.unlocks)));
 if((t.state==='done'||t.state==='review')&&closureAvailable(goal,t.node_id)&&!awaitingDelayed(goal,t.node_id))box.append(B('Ideas clave del tema',()=>openTopicClosure(goal,t.node_id,'path','plan'),true));
 if(withStart&&canStart&&t.state!=='done'){
  if(t.state==='locked'&&t.missing.length)box.append(B('Estudiar este tema',()=>holder.replaceChildren(E('p','Te conviene primero: '+planNames(t.missing)),B('Ir a '+t.missing[0].name,()=>focusTopic(goal,t.missing[0].id)),B('Aprender este de todos modos',()=>planOverride(goal,t),true)),true));
  else box.append(B('Estudiar este tema',()=>focusTopic(goal,t.node_id),true))
 }
 box.append(holder);return holder;
}
function planRow(goal,t,canStart=true){
 const li=E('li'),name=X('p',t.name);li.className='plan-topic is-'+t.state;name.className='plan-name';
 li.append(name,E('small',planTopicLabel(t)));if(t.review_reason)li.append(X('small',t.review_reason));planTopicBody(li,goal,t,canStart);return li;
}
let pathDrawn=false;
function pathNode(goal,t,isNext,canStart,reason,primary=true){
 const li=E('li'),dot=E('span'),label=planTopicLabel(t);li.className='path-node is-'+t.state+(isNext?' is-next':'');dot.className='path-dot';dot.setAttribute?.('aria-hidden','true');
 if(isNext){const name=X('p',t.name);name.className='path-name';li.append(dot,name,E('small',label+' · es el siguiente paso'));if(t.review_reason&&!reason)li.append(X('p',t.review_reason));planTopicBody(li,goal,t,canStart,false);if(canStart)li.append(B('Seguir: '+t.name,()=>chooseNext(goal,{reselect:true,newVisit:true}),!primary))}
 else{const det=E('details');det.className='path-more';det.append(X('summary',t.name+' · '+label));if(t.review_reason)det.append(X('small',t.review_reason));planTopicBody(det,goal,t,canStart);li.append(dot,det)}
 const related=caseRelatedLine(goal,t.id);if(related)li.append(related);// case_log_v1: enlace a los casos del tema (sin efecto en progreso)
 return li;
}
function pathView(box,plan,goal,canStart=true,primary=true){
 const wrap=E('div'),nextId=plan.next&&plan.next.node_id;wrap.className='path-wrap';
 const ordered=[...plan.groups.filter(x=>x.status!=='pending'),...plan.groups.filter(x=>x.status==='pending')];
 for(const grp of ordered){
  const sec=E('section');sec.className='path-area'+(grp.status==='pending'?' is-pending':'');sec.append(X('h3',grp.name));
  if(grp.status==='pending'){sec.append(E('p',`≈${grp.estimated_topics} temas · se abre al terminar el área anterior`));const area=goalAreas(goal).find(a=>a.id===grp.area_id);if(area){sec.append(areaOpenButton(goal,area));if(canStart&&areaProbeAvailable(goal,area))sec.append(areaProbeButton(goal,area))}wrap.append(sec);continue}
  if(!grp.topics.length){sec.append(E('p','Esta área aún no tiene temas.'));wrap.append(sec);continue}
  const ol=E('ol'),idx=grp.topics.findIndex(t=>t.node_id===nextId);ol.className='path';
  grp.topics.forEach(t=>ol.append(pathNode(goal,t,t.node_id===nextId,canStart,plan.next&&plan.next.reason,primary)));
  if(idx>=0){ol.style?.setProperty?.('--path-fill',Math.round((idx+0.5)/grp.topics.length*100)+'%');ol.className+=pathDrawn?' is-drawn':' is-drawing';pathDrawn=true}
  sec.append(ol);wrap.append(sec)}
 box.append(wrap);return wrap;
}
function planView(){
 let goal=g();if(!goal){page='home';render();return}app.replaceChildren();nav();
 const plan=studyPlan(goal,now()),canStart=planCanStart(goal),b=block('Plan de estudios');b.append(E('p',goal.goal));planHeader(b,goal,plan,canStart);
 if(!canStart)b.append(E('small','Hay una reparación pendiente en otra meta: puedes mirar el plan, pero debes volver a ella antes de empezar otro tema.'));
 for(const grp of plan.groups){const box=block(grp.name);
  if(grp.status==='pending'){box.append(E('p',`≈${grp.estimated_topics} temas · se abre al terminar el área anterior`));const area=goalAreas(goal).find(a=>a.id===grp.area_id);if(area)box.append(areaOpenButton(goal,area));continue}
  if(!grp.topics.length){box.append(E('p','Esta área aún no tiene temas.'));continue}
  const ol=E('ol');ol.className='plan-list';grp.topics.forEach(t=>ol.append(planRow(goal,t,canStart)));box.append(ol)}
}
function planSummary(box,goal,canStart=true){
 const plan=studyPlan(goal,now());planHeader(box,goal,plan,canStart);
 const pending=plan.groups.flatMap(x=>x.topics).filter(t=>t.state!=='done'&&t.state!=='skipped').slice(0,4);
 if(pending.length){const ol=E('ol');ol.className='plan-list';pending.forEach(t=>ol.append(planRow(goal,t,canStart)));box.append(ol)}else box.append(E('p','No quedan temas pendientes en las áreas abiertas.'));
 box.append(B('Ver el plan completo',()=>{page='plan';render()},true));
}
const LEARNER_SIGNAL_VERSION='learner-signals-v1';
function normalizeLearnerConfidence(value){if(value===null||value===undefined||value==='')return null;let n=Number(value);return Number.isFinite(n)&&n>=0&&n<=100?Math.round(n):null}
function calibrationSignal(result,confidence){if(confidence===null||confidence===undefined)return null;if(result==='CORRECT')return confidence>=70?'solid':confidence<=40?'fragile':'tentative';if(result==='PARTIAL'||result==='MISCONCEPTION')return confidence>=70?'committed_misconception':confidence<=40?'honest_gap':'uncertain_error';return null}
function learnerSignals(assessment={},result){let confidence=normalizeLearnerConfidence(assessment?._learner_confidence);return {learner_confidence:confidence,reasoning_text:String(assessment?._reasoning||'').trim().slice(0,1200),calibration_signal:calibrationSignal(result,confidence),learner_signal_version:LEARNER_SIGNAL_VERSION}}
function activityEvidence(activity,assessment={},help=0,meta={}){let contract=normalizeActivityContract(activity),rawStatus=assessment&&assessment.status,result=resultStatus(rawStatus),corrected=meta.corrected===true,hintLevel=normalizeHintLevel(meta.hint_level_max),helpUsed=Math.max(0,Number(help)||0,hintLevel===null?0:1),diagnostic=contract.stage==='DIAGNOSTIC'||contract.role==='diagnostic_probe'||contract.role==='repair_diagnostic',auditOnly=meta.audit_only===true,timestamp=meta.timestamp||now(),production=contract.role==='placement_production'&&contract.kind===PLACEMENT_PRODUCTION_KIND,challengeOk=contract.difficulty_band==='challenge'&&meta.sufficient_before===true,recordedBand=contract.difficulty_band==='challenge'&&!challengeOk?'standard':contract.difficulty_band,challengeFail=challengeOk,contradiction=!auditOnly&&!production&&!challengeFail&&LEARNING_FAILURE_STATUSES.has(result),failure=contradiction&&!diagnostic;return {evidence_id:meta.evidence_id||newId('evidence'),attempt_id:meta.attempt_id||newId('attempt'),activity_id:contract.activity_id,node_id:contract.node_id,phase:contract.stage,activity_kind:contract.kind,result,status:result,raw_result:rawStatus==null?null:String(rawStatus),help_used:helpUsed,help:helpUsed,hint_level_max:hintLevel,hint_ladder_version:HINT_LADDER_VERSION,is_independent:!auditOnly&&result==='CORRECT'&&contract.supports_independence&&helpUsed===0&&hintLevel===null&&!corrected,independent:!auditOnly&&result==='CORRECT'&&contract.supports_independence&&helpUsed===0&&hintLevel===null&&!corrected,is_novel_variant:!auditOnly&&contract.supports_transfer&&contract.is_novel_variant,varied:!auditOnly&&contract.supports_transfer&&contract.is_novel_variant,observed_dimensions:auditOnly?[]:evidenceTargets(contract),error_type:assessment?.error_type||'none',error:assessment?.error_type||'none',feedback:String(assessment?.feedback||''),hint:String(assessment?.hint||''),counts_as_learning_failure:failure,contradicts_sufficiency:contradiction,evidence_role:auditOnly?'evaluation':diagnostic?'diagnostic':'learning',evidence_scope:contract.evidence_scope,episode_id:contract.episode_id,repair_stage:contract.repair_stage,evaluator_version:assessment?.evaluator_version||(corrected?'user-correction-v1':'gemini-eval-v1'),evaluator_trust:/^(local-|placement-key)/.test(String(assessment?.evaluator_version||''))?'deterministic':corrected?'user':'model_single',trust_policy_version:TRUST_POLICY_VERSION,decision:meta.decision||(auditOnly?'superseded':corrected?'corrected':'accepted'),corrected,original_result:resultStatus(meta.original_result??rawStatus),corrected_result:corrected?result:null,actor:meta.actor||(corrected?'user':'evaluator'),source:meta.source||(corrected?'manual_correction':'evaluation'),correction_of:meta.correction_of||null,original_attempt_id:meta.original_attempt_id||null,timestamp,at:timestamp,policy_version:production?PLACEMENT_PRODUCTION_VERSION:EVIDENCE_POLICY_VERSION,question:{prompt:contract.question_prompt,reference:contract.question_reference,kind:contract.kind,observable_dimensions:[...contract.observable_dimensions]},...(recordedBand?{difficulty_band:recordedBand,difficulty_policy_version:PRACTICE_DIFFICULTY_VERSION}:{})}}
const TRUST_POLICY_VERSION='open_answer_trust_v1';
const HARDENING_VERSION='evidence_hardening_v1';
// delayed_mastery_v1: dominio solo con un acierto escrito calificado localmente, por tu cuenta, en otro día local
// y al menos 8 h después de la última exposición de enseñanza. La referencia sale del ledger al leer; no se guarda ningún campo auxiliar.
const DELAYED_VERSION='delayed_mastery_v1',DELAYED_MIN_GAP_MS=8*3600000,TEACHING_REF_TYPES=Object.freeze(['TEACHING_EXPOSURE','FORMATIVE_EXPOSURE']);
const ANCHOR_UNAVAILABLE_NOTE='Este tema aún no tiene una práctica escrita que pueda corregirse sin el modelo. Por ahora esas respuestas quedan por confirmar y puedes seguir con la ruta.';
const FUTURE_MARGIN_MS=5*60000; // C6: un instante más de unos minutos adelantado no cuenta como evidencia ni exposición.
function eventTime(e){let t=Number(e&&(e.timestamp??e.at));return Number.isFinite(t)&&t>0&&t<=now()+FUTURE_MARGIN_MS?t:null}
// Solo la producción escrita calificada localmente confirma lo diferido: ni la clave de colocación ni el modelo.
// R2 (D2): solo una producción escrita numeric, u ordering de al menos 4 pasos, confirma lo diferido. Sin esos campos (legado) no confirma.
function writtenDeterministic(e){return e.evaluator_trust==='deterministic'&&((/^local-production/.test(String(e.evaluator_version||''))&&(e.production_kind==='numeric'||(e.production_kind==='ordering'&&Number(e.ordering_steps)>=4)))||(e.production_kind==='code_tests'&&e.evaluator_version==='code-tests-v1'&&Number(e.code_cases)>=4))}
// Referencia de un acierto: la última exposición de enseñanza anterior a él; si no hay ninguna, la evidencia más antigua del tema (sin TRUST).
function delayedReference(c,events,at){
 let ref=null;
 for(const e of events||[]){if(!e||e.node_id!==c.id||!TEACHING_REF_TYPES.includes(e.type))continue;const t=eventTime(e);if(t!==null&&t<at&&(ref===null||t>ref))ref=t}
 if(ref!==null)return ref;
 for(const d of c.dimensions||[])for(const x of d.evidence||[]){if(!x||x.type==='TRUST')continue;const t=eventTime(x);if(t!==null&&(ref===null||t<ref))ref=t}
 return ref
}
// Otro día local que además ha pasado el mínimo de 8 h. La fecha es la local del aprendiz.
function otherLocalDay(ref,at){return ref!==null&&at>ref&&at-ref>=DELAYED_MIN_GAP_MS&&dailyDate(at)!==dailyDate(ref)}
function delayedConfirmed(c,events,opts={}){
 for(const d of (c?.dimensions||[]).filter(x=>x&&x.required!==false))
  for(const s of independentSuccesses(d,{acceptLegacyAnchors:opts.acceptLegacyAnchors===true})){
   if(!writtenDeterministic(s))continue;const at=eventTime(s);
   if(at!==null&&otherLocalDay(delayedReference(c,events,at),at))return true
  }
 return false
}
const EXPOSURE_TYPES=Object.freeze(['EVIDENCE','TEACHING_EXPOSURE','FEEDBACK_EXPOSURE','FORMATIVE_EXPOSURE','CONTENT_EXPOSURE','DISCRIMINATION','COMPOSITION','CONFIRMATION','ERROR_FIX','CHALLENGE_REPORT','BETO_SESSION','DIRECT_CHECK','STEP_CHECK','FADED_STEP']);
// evidence_hardening_v1: único predicado de ancla dura. Los marcadores sin versión o sin origen PRODUCTION se degradan al leer.
function isHardAnchor(m){return Boolean(m&&m.type==='TRUST'&&m.status==='CORRECT'&&m.source==='PRODUCTION'&&m.anchor_policy_version===HARDENING_VERSION)}
function independentSuccesses(d,opts={}){
 const evidence=Array.isArray(d?.evidence)?d.evidence:[],superseded=new Set(evidence.map(x=>x.correction_of).filter(Boolean));
 const effective=evidence.filter(x=>!superseded.has(x.evidence_id)&&x.decision!=='superseded');
 let lastFailure=-1;for(let i=0;i<effective.length;i++)if(isContradiction(effective[i]))lastFailure=i;
 const anchored=effective.slice(lastFailure+1).some(x=>isHardAnchor(x)||Boolean(opts.acceptLegacyAnchors&&x.type==='TRUST'&&x.status==='CORRECT')),attempts=new Set(),activities=new Set(),prompts=new Set(),cases=new Set(),successes=[];
 for(const event of effective.slice(lastFailure+1)){
  if(event.type==='TRUST')continue;
  if(eventBand(event)==='base')continue; // practice_difficulty_v1: una práctica base no suma para suficiencia
  if(!opts.ignoreTrust&&event.trust_policy_version&&event.evaluator_trust==='model_single'&&!anchored)continue;
  const prompt=normalizedQuestion(event.question?.prompt);
  if(event.activity_kind==='placement_open_production'||resultStatus(event.result??event.status)!=='CORRECT'||event.is_independent!==true||event.corrected===true||hintBlocksIndependence(event)||event.evidence_scope==='repair_episode'||!event.observed_dimensions?.includes(d.id)||!event.attempt_id||!prompt)continue;
  if(attempts.has(event.attempt_id)||prompts.has(prompt)||(event.activity_id&&activities.has(event.activity_id))||(event.case_id&&cases.has(event.case_id)))continue;
  if(event.case_id)cases.add(event.case_id);attempts.add(event.attempt_id);prompts.add(prompt);if(event.activity_id)activities.add(event.activity_id);successes.push(event);
 }
 return successes
}
function sufficient(d,opts={}){
 const successes=independentSuccesses(d,opts);
 // transfer_probe_v1 (L2b): solo un sondeo escrito, determinista y emitido por el servidor acredita transferencia.
 // La novedad declarada en INTEGRATE ya no basta; legacyTransfer solo se usa para medir el impacto del aviso.
 if(d.id==='transfer')return successes.filter(x=>transferProbeEvent(x)||(opts.legacyTransfer===true&&x.is_novel_variant===true)).length>=MIN_INDEPENDENT_SUCCESSES;
 if(successes.length<MIN_INDEPENDENT_SUCCESSES)return false;
 if(d.id==='memory')return successes.some(event=>{if(event.phase!=='REVIEW'||event.retention_eligible===false||!Number.isFinite(event.timestamp))return false;const prior=(d.evidence||[]).slice(0,(d.evidence||[]).indexOf(event)).filter(e=>e.type!=='TRUST'),last=Math.max(0,...prior.map(e=>Number(e.timestamp)||0));return last>0&&event.timestamp-last>=DAY&&successes.some(e=>e!==event&&Number.isFinite(e.timestamp)&&e.timestamp<event.timestamp)});
 return true
}
function deriveCoverage(c={},opts={}){let dimensions=(Array.isArray(c.dimensions)?c.dimensions:[]).map(d=>{let evidence=Array.isArray(d.evidence)?d.evidence:[],mastered=sufficient(d,opts),hasCorrect=evidence.some(x=>x.type!=='TRUST'&&resultStatus(x.result??x.status)==='CORRECT'),hasFailure=evidence.some(isContradiction);return {id:d.id,name:d.name||d.id,required:d.required!==false,status:mastered?'MASTERED':hasCorrect?'PARTIALLY_UNDERSTOOD':hasFailure?'LEARNING':'UNKNOWN',mastered}});let required=dimensions.filter(d=>d.required),done=required.filter(d=>d.mastered).length,delayedOk=opts.legacyDelayed===true||(Array.isArray(opts.events)&&delayedConfirmed(c,opts.events,opts)),mastered=required.length>0&&done===required.length&&delayedOk;return {dimensions,done,total:required.length,confidence:required.length?done/required.length:0,delayed:delayedOk?'confirmed':'pending',status:mastered?'MASTERED':done||dimensions.some(d=>d.status==='PARTIALLY_UNDERSTOOD')?'PARTIALLY_UNDERSTOOD':dimensions.some(d=>d.status==='LEARNING')?'LEARNING':'UNKNOWN',mastered}}
function syncCoverage(c,events){let derived=deriveCoverage(c,{events:Array.isArray(events)?events:[]});for(let result of derived.dimensions){let d=c.dimensions.find(x=>x.id===result.id);if(d)d.status=result.status}c.confidence=derived.confidence;c.status=derived.status;return derived}
function updateCoverage(goal,id,event){let c=coverageOf(goal,id);for(let target of event.observed_dimensions){let d=c.dimensions.find(x=>x.id===target);if(!d)continue;d.evidence=Array.isArray(d.evidence)?d.evidence:[];d.evidence.push(event)}c.last_evidence=event.timestamp;return syncCoverage(c,goal.events)}
function trustAnchored(goal,nodeId,opts={}){let c=(goal.coverage||[]).find(x=>x.id===nodeId);return Boolean(c&&(c.dimensions||[]).some(d=>{let ev=effectiveEvidence(d.evidence||[]),last=-1;ev.forEach((x,i)=>{if(x.type!=='TRUST'&&isContradiction(x))last=i});return ev.slice(last+1).some(x=>isHardAnchor(x)||Boolean(opts.acceptLegacyAnchors&&x.type==='TRUST'&&x.status==='CORRECT'))}))}
function createTrustAnchor(goal,nodeId,source,attemptId,at=now(),meta={}){
 // evidence_hardening_v1: solo una producción calificada localmente (numeric u ordering con 4 pasos) ancla. Nada más.
 let basis=meta&&meta.basis,steps=Number(meta&&meta.steps);
 if(source!=='PRODUCTION'||meta?.purpose!=='anchor'||!['numeric','ordering'].includes(basis)||(basis==='ordering'&&!(steps>=4)))return false;
 goal.events=Array.isArray(goal.events)?goal.events:[];
 if(goal.events.some(e=>e&&e.type==='TRUST_ANCHOR'&&e.source_attempt_id===attemptId&&e.node_id===nodeId))return false;
 let c=coverageOf(goal,nodeId),anchor={anchor_basis:basis,anchor_policy_version:HARDENING_VERSION,...(basis==='ordering'?{ordering_steps:steps}:{})};
 goal.events.push({type:'TRUST_ANCHOR',node_id:nodeId,source,source_attempt_id:attemptId,...anchor,at,policy_version:HARDENING_VERSION});
 for(let d of c.dimensions){d.evidence=Array.isArray(d.evidence)?d.evidence:[];d.evidence.push({type:'TRUST',status:'CORRECT',source,source_attempt_id:attemptId,timestamp:at,...anchor})}
 syncCoverage(c,goal.events);return true
}
function anchorNeed(goal,nodeId){
 let c=(goal.coverage||[]).find(x=>x.id===nodeId);if(!c||trustAnchored(goal,nodeId))return null;
 for(let d of c.dimensions||[]){if(d.required===false)continue;let all=independentSuccesses(d,{ignoreTrust:true});if(all.length>=MIN_INDEPENDENT_SUCCESSES&&independentSuccesses(d).length<MIN_INDEPENDENT_SUCCESSES){let last=all.at(-1);if(last&&last.attempt_id)return last.attempt_id}}
 return null
}
const ANCHOR_PHASES=new Set(['INDEPENDENT','INTEGRATE','REVIEW','CASE']);
function anchorSuggest(goal,nodeId){
 if(!(goal.coverage||[]).some(c=>c.id===nodeId)||trustAnchored(goal,nodeId))return null;
 const evs=effectiveEvidence((goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===nodeId&&e.evidence_role==='learning'&&e.evidence_scope!=='repair_episode')).filter(e=>resultStatus(e.result??e.status)!=='UNKNOWN'),last=evs.at(-1);
 if(!last||eventBand(last)==='base'||resultStatus(last.result??last.status)!=='CORRECT'||!last.trust_policy_version||last.evaluator_trust!=='model_single'||!ANCHOR_PHASES.has(last.phase)||!last.attempt_id)return null;
 return last.attempt_id // evidence_hardening_v1: una confirmación de opción múltiple no ancla; el tema sigue pidiendo una respuesta escrita
}
// evidence_hardening_v1: la exposición formativa no crea evidencia ni toca el calendario; solo marca el repaso abierto.
function markReviewExposure(goal,nodeId,at=now()){let r=(goal.reviews||[]).find(x=>x&&x.id===nodeId);if(!r)return null;r.last_exposure_at=at;if(r.question&&!r.answered_at)r.exposure_before_response=true;return r}
function recordFormativeExposure(goal,nodeId,source,refId,at=now()){
 if(!goal||!nodeId||!refId)return null;goal.events=Array.isArray(goal.events)?goal.events:[];
 if(goal.events.some(e=>e&&e.type==='FORMATIVE_EXPOSURE'&&e.source===source&&e.ref_id===String(refId)&&e.node_id===nodeId))return null;
 goal.events.push({type:'FORMATIVE_EXPOSURE',node_id:nodeId,exposure_kind:source,source,ref_id:String(refId),evidence:false,exposure_version:HARDENING_VERSION,at});
 markReviewExposure(goal,nodeId,at);return true
}
function anchorUnavailableEvent(goal,nodeId){return (goal.events||[]).find(e=>e&&e.type==='ANCHOR_UNAVAILABLE'&&e.node_id===nodeId)||null}
function recordAnchorUnavailable(goal,nodeId,opts={}){
 goal.events=Array.isArray(goal.events)?goal.events:[];let ex=anchorUnavailableEvent(goal,nodeId);
 if(ex){if(opts.retryUsed===true)ex.retry_used=true;return ex}
 let ev={type:'ANCHOR_UNAVAILABLE',node_id:nodeId,kinds:['numeric','ordering'],retry_used:opts.retryUsed===true,at:opts.at??now(),policy_version:HARDENING_VERSION};goal.events.push(ev);return ev
}
// Tras un fallo de ancla el tema se enfría hasta una nueva exposición de enseñanza o 24 h.
function anchorCooling(goal,nodeId,at=now()){
 let fails=(goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===nodeId&&e.purpose==='anchor'&&['MISCONCEPTION','PARTIAL'].includes(resultStatus(e.result??e.status)));
 if(!fails.length)return false;let last=Math.max(...fails.map(e=>Number(e.timestamp??e.at)||0));
 if(at-last>=DAY)return false;
 return !(goal.events||[]).some(e=>e&&e.type==='TEACHING_EXPOSURE'&&e.node_id===nodeId&&(Number(e.at??e.timestamp)||0)>last)
}
// evidence_hardening_v1: el aviso L1 mide solo su propio cambio, así que la regla de otro día se deja fuera en ambos lados.
function hardeningImpact(goal){
 const events=goal.events||[];
 return (goal.coverage||[]).filter(c=>deriveCoverage(c,{acceptLegacyAnchors:true,legacyDelayed:true,events}).mastered&&!deriveCoverage(c,{legacyDelayed:true,events}).mastered).map(c=>impactRow(goal,c,{legacyDelayed:true,events}))
}
// delayed_mastery_v1: temas que estaban cerrados con la regla anterior y ahora quedan por confirmar otro día.
function delayedImpact(goal){
 const events=goal.events||[];
 return (goal.coverage||[]).filter(c=>deriveCoverage(c,{legacyDelayed:true,events}).mastered&&!deriveCoverage(c,{events}).mastered).map(c=>impactRow(goal,c,{events}))
}
function impactRow(goal,c,opts){return {node_id:c.id,name:(goal.nodes||[]).find(n=>n.id===c.id)?.name||c.id,pending_dimensions:deriveCoverage(c,opts).dimensions.filter(d=>d.required&&!d.mastered).map(d=>d.id)}}
// «Seguir con la ruta»: una decisión curricular por tema afectado y un solo acuse por versión. Idempotente; no modifica evidencia.
function acknowledgePolicyNotice(goal,at=now(),version=HARDENING_VERSION){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 if(goal.events.some(e=>e&&e.type==='POLICY_NOTICE_ACK'&&e.policy_version===version))return {written:0,acknowledged:true};
 // transfer_probe_v1: el aviso L3 deja un CURRICULUM_CONTINUED por tema afectado, como L1 y L2, para que el botón no quede muerto.
 const impact=version===TRANSFER_VERSION?transferImpact(goal):version===DELAYED_VERSION?delayedImpact(goal):hardeningImpact(goal);
 let written=0;
 for(let t of impact){
  if(goal.events.some(e=>e&&e.type==='CURRICULUM_CONTINUED'&&e.node_id===t.node_id&&e.policy_version===version&&e.source==='POLICY_NOTICE'))continue;
  goal.events.push({type:'CURRICULUM_CONTINUED',node_id:t.node_id,pending_dimensions:t.pending_dimensions,at,policy_version:version,source:'POLICY_NOTICE'});written++
 }
 goal.events.push({type:'POLICY_NOTICE_ACK',policy_version:version,at});
 return {written,acknowledged:true}
}
// Un aviso a la vez: primero L1 si no se ha acusado; después L2. Acusar L1 no silencia L2.
function policyNoticeView(goal){
 const acked=version=>(goal.events||[]).some(e=>e&&e.type==='POLICY_NOTICE_ACK'&&e.policy_version===version);
 const l1=acked(HARDENING_VERSION)?[]:hardeningImpact(goal),l2=acked(DELAYED_VERSION)?[]:delayedImpact(goal),l3=acked(TRANSFER_VERSION)?[]:transferImpact(goal);
 if(!l1.length&&!l2.length&&!l3.length)return null;
 const useL1=l1.length>0,useL2=!useL1&&l2.length>0,impact=useL1?l1:useL2?l2:l3,version=useL1?HARDENING_VERSION:useL2?DELAYED_VERSION:TRANSFER_VERSION;
 const unavailable=impact.filter(t=>anchorUnavailableEvent(goal,t.node_id)).length;
 let text;
 if(version===TRANSFER_VERSION)text='Cambiamos otra regla: la aplicación a situaciones nuevas ya no se da por buena con preguntas del propio tutor. En '+impact.length+' tema(s) se comprobará con un problema nuevo en otro contexto. No se borró nada. Puedes seguir con la ruta.';
 else if(unavailable===impact.length)text=ANCHOR_UNAVAILABLE_NOTE;
 else{
  const base=useL1?'Cambiamos una regla para que tu progreso sea más confiable. Una pregunta de opción múltiple ya no basta para confirmar las respuestas escritas que calificó el tutor, porque se puede acertar adivinando. En '+impact.length+' tema(s) que tenías cerrados, algunas respuestas vuelven a estar “por confirmar”. No se borró nada. Para recuperarlos, resuelve un problema escrito corto (un cálculo o poner pasos en orden). Si prefieres, sigue con la ruta.':'Cambiamos otra regla para que tu progreso sea más confiable. Ahora un tema queda aprendido solo cuando lo resuelves bien por tu cuenta otro día, no solo el mismo día en que lo estudiaste. En '+impact.length+' tema(s) que tenías cerrados, todo pasó el mismo día, así que quedan “por confirmar”. No se borró nada. Te pondremos un problema escrito corto mañana; si lo resuelves sin ayuda, el tema vuelve a quedar cerrado. Puedes seguir con la ruta.';
  text=base+(unavailable?' En '+unavailable+' de ellos: '+ANCHOR_UNAVAILABLE_NOTE:'');
 }
 let box=E('div');box.className='policy-notice';box.setAttribute?.('role','status');
 box.append(E('p',text));
 box.append(B('Seguir con la ruta',()=>{acknowledgePolicyNotice(goal,now(),version);save();render()},true));
 return box
}
// transfer_probe_v1 (L2b): la transferencia se acredita solo con un sondeo escrito, determinista y emitido por el servidor,
// en otro contexto. El cliente solo registra lo emitido; el tope y la reutilización también los cuenta el servidor.
const TRANSFER_VERSION='transfer_probe_v1',TRANSFER_PER_NODE_LIMIT=4,TRANSFER_VALVE_MS=7*DAY;
const TRANSFER_UNAVAILABLE_NOTE='Este tema aún no tiene un problema escrito que se pueda corregir sin el modelo. La transferencia queda pendiente y puedes seguir con la ruta.';
const TRANSFER_BLOCK_TEXT=Object.freeze({TRANSFER_BUSY:'Termina la actividad en curso antes de comprobar la transferencia.',TRANSFER_NOT_DUE:'La transferencia se comprueba cuando el tema ya está confirmado otro día.',TRANSFER_TODAY:'Ya hiciste un sondeo de transferencia de este tema hoy. Puedes intentarlo mañana.',TRANSFER_COOLING:'Fallaste el último sondeo de transferencia. Vuelve a estudiar el tema o espera 24 horas.',TRANSFER_LIMIT:'Este tema ya tiene 4 sondeos de transferencia. Vuelve a estudiarlo para volver a comprobarlo.'});
// Único predicado de sondeo acreditado: versión transfer_probe_v1 y corrección determinista.
function transferProbeEvent(e){return Boolean(e&&e.transfer_probe_version===TRANSFER_VERSION&&e.evaluator_trust==='deterministic')}
function transferIssued(goal,nodeId){return (goal.events||[]).filter(e=>e&&e.type==='TRANSFER_PROBE_ISSUED'&&e.node_id===nodeId)}
function transferUnavailableEvents(goal,nodeId){return (goal.events||[]).filter(e=>e&&e.type==='TRANSFER_UNAVAILABLE'&&e.node_id===nodeId)}
function transferResetAt(goal,nodeId){return Math.max(0,...(goal.events||[]).filter(e=>e&&e.type==='TEACHING_EXPOSURE'&&e.node_id===nodeId).map(e=>Number(e.at??e.timestamp)||0))}
// Motivo por el que no se puede emitir un sondeo ahora (null si se puede). Orden fijo: primero lo que bloquea la actividad.
function transferBlock(goal,nodeId,at=now()){
 if((goal.production&&goal.production.status!=='done')||goal.mixed||goal.beto||goal.challenge||(goal.contextStack||[]).length)return 'TRANSFER_BUSY';
 const c=(goal.coverage||[]).find(x=>x&&x.id===nodeId),transferDim=c?(c.dimensions||[]).find(d=>d&&d.id==='transfer'):null;
 if(!c||!transferDim)return 'TRANSFER_NOT_DUE';
 const events=goal.events||[],r=deriveCoverage(c,{events}),others=(c.dimensions||[]).filter(d=>d&&d.id!=='transfer'&&d.required!==false);
 if(r.delayed!=='confirmed'||others.some(d=>!sufficient(d,{events}))||sufficient(transferDim,{events}))return 'TRANSFER_NOT_DUE';
 const reset=transferResetAt(goal,nodeId),issued=transferIssued(goal,nodeId).map(e=>Number(e.at)||0);
 if(issued.some(t=>dailyDate(t)===dailyDate(at)))return 'TRANSFER_TODAY';
 const failures=events.filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===nodeId&&e.transfer_probe_version===TRANSFER_VERSION&&['MISCONCEPTION','PARTIAL'].includes(resultStatus(e.result??e.status))).map(e=>Number(e.timestamp??e.at)||0).filter(t=>t>reset);
 if(failures.length&&at-Math.max(...failures)<DAY)return 'TRANSFER_COOLING';
 if(issued.filter(t=>t>reset).length>=TRANSFER_PER_NODE_LIMIT&&issued.length&&at-Math.max(...issued)<TRANSFER_VALVE_MS)return 'TRANSFER_LIMIT';
 return null
}
function startTransferProbe(goal,nodeId,opts={}){
 const block=transferBlock(goal,nodeId,now());
 if(block)throw policyError(block,TRANSFER_BLOCK_TEXT[block]||'No se puede comprobar la transferencia ahora.');
 if(opts.retry===true){const last=transferUnavailableEvents(goal,nodeId).at(-1);if(!last||last.retry_used===true)throw policyError('TRANSFER_UNAVAILABLE_RETRY_USED','Ya usaste el reintento de este tema.')}
 goal.production={version:PROD_VERSION,id:newId('prod'),node_id:nodeId,kind:null,item:null,status:'active',result:null,unavailable:false,purpose:'transfer',retry:opts.retry===true};
 save();return goal.production
}
// Sondeo emitido por el servidor. Banda standard forzada en el cliente; sin ancla. Se registra una vez por elemento emitido.
async function fetchTransferProbe(goal){
 const p=goal.production;if(!p||p.purpose!=='transfer')return false;
 const n=(goal.nodes||[]).find(x=>x.id===p.node_id);if(!n)return false;
 p.unavailable=false;
 let res;
 try{res=await api('/api/practice/transfer',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:n.id})}
 catch(e){
  if(String(e&&e.message||'').includes('TRANSFER_UNAVAILABLE')){recordTransferUnavailable(goal,p.node_id,{retryUsed:p.retry===true,at:now()});p.unavailable=true;save();return false}
  throw e
 }
 if(goal.production!==p)return false;
 const steps=Array.isArray(res?.steps)?res.steps.filter(x=>x&&x.id&&String(x.text||'').trim()):[];
 if(res&&res.item_id&&res.node_id===p.node_id&&res.transfer_probe_version===TRANSFER_VERSION&&(res.kind==='numeric'||res.kind==='ordering')&&String(res.prompt||'').trim()&&(res.kind==='numeric'||steps.length>=4)){
  p.kind=res.kind;p.content_check=res.content_check||null;
  p.item={item_id:res.item_id,kind:res.kind,expected_unit:res.kind==='numeric'?String(res.expected_unit||'').slice(0,16):null,difficulty_band:'standard',difficulty_reason:'Sondeo de transferencia: dificultad estándar.',prompt:richClip(res.prompt,800),steps:res.kind==='ordering'?steps.map(x=>({id:String(x.id),text:String(x.text).slice(0,200)})):null,context_family:String(res.context_family||'').slice(0,40)};
  if(!transferIssued(goal,p.node_id).some(e=>e.item_id===res.item_id))goal.events.push({type:'TRANSFER_PROBE_ISSUED',node_id:p.node_id,item_id:res.item_id,context_family:p.item.context_family,at:now(),policy_version:TRANSFER_VERSION});
  save();return true
 }
 p.unavailable=true;return false
}
// Un registro por intento no disponible; el reintento fallido queda registrado una sola vez (retry_used true).
function recordTransferUnavailable(goal,nodeId,opts={}){
 goal.events=Array.isArray(goal.events)?goal.events:[];
 const last=transferUnavailableEvents(goal,nodeId).at(-1);
 if(last&&(opts.retryUsed!==true||last.retry_used===true))return last;
 const ev={type:'TRANSFER_UNAVAILABLE',node_id:nodeId,retry_used:opts.retryUsed===true,at:opts.at??now(),policy_version:TRANSFER_VERSION};goal.events.push(ev);return ev
}
// Temas que solo fallan la transferencia con la regla anterior (novedad de integración) y ahora quedan por sondear.
function transferImpact(goal){
 const events=goal.events||[];
 return (goal.coverage||[]).filter(c=>deriveCoverage(c,{legacyTransfer:true,events}).mastered&&!deriveCoverage(c,{events}).mastered).map(c=>impactRow(goal,c,{events}))
}
// Oferta visible de transferencia (D5): si el tema no admite un sondeo escrito, queda pendiente y se puede seguir con la ruta.
function transferOffer(goal,nodeId){
 const c=(goal.coverage||[]).find(x=>x&&x.id===nodeId),transferDim=c?(c.dimensions||[]).find(d=>d&&d.id==='transfer'):null;
 if(!transferDim||sufficient(transferDim,{events:goal.events||[]}))return null;
 const h=E('div');h.className='transfer-offer';h.setAttribute?.('role','group');
 const un=transferUnavailableEvents(goal,nodeId).at(-1);
 // Solo hay línea si el sondeo es ofrecible, está topado o no hay práctica escrita posible; en los demás casos el tema no la muestra.
 if(un){
  h.append(E('small','Transferencia pendiente: no hay una práctica escrita posible para este tema.'),E('p',TRANSFER_UNAVAILABLE_NOTE));
  if(un.retry_used!==true)h.append(B('Intentar de nuevo',()=>{startTransferProbe(goal,nodeId,{retry:true});page='session';render()},true));
  h.append(transferContinueButton(goal,nodeId));
  return h
 }
 const block=transferBlock(goal,nodeId,now());
 if(block&&block!=='TRANSFER_LIMIT')return null;
 h.append(E('small','Transferencia: comprobar con un problema nuevo en otro contexto.'));
 if(block){h.append(E('small',TRANSFER_BLOCK_TEXT[block]));return h}
 h.append(B('Comprobar transferencia',()=>{startTransferProbe(goal,nodeId);page='session';render()},true));
 return h
}
// Salida visible: deja constancia de que la transferencia queda pendiente, una sola vez por tema. No es evidencia.
function transferContinueButton(goal,nodeId){
 return B('Seguir con la ruta',()=>{if(!(goal.events||[]).some(e=>e&&e.type==='CURRICULUM_CONTINUED'&&e.node_id===nodeId&&e.source==='TRANSFER_PENDING')){goal.events.push({type:'CURRICULUM_CONTINUED',node_id:nodeId,pending_dimensions:['transfer'],at:now(),policy_version:TRANSFER_VERSION,source:'TRANSFER_PENDING'})}save();render()},true)
}
function milestoneUnaidedText(n){return n===0?'Aún sin aciertos por tu cuenta en esta visita':n===1?'1 acierto sin ayuda en esta visita':n+' aciertos sin ayuda en esta visita'}
function anchorOffer(goal,nodeId){if(goal.mixed||goal.beto||goal.challenge||goal.production||(goal.contextStack||[]).length)return null;if(anchorCooling(goal,nodeId))return null;let missing=anchorNeed(goal,nodeId),attemptId=missing||anchorSuggest(goal,nodeId);if(!attemptId)return null;let unavailable=anchorUnavailableEvent(goal,nodeId);if(unavailable&&unavailable.retry_used===true){let note=E('div');note.append(E('small',ANCHOR_UNAVAILABLE_NOTE));return note}let h=E('div');h.append(...(missing?[E('p','Falta una respuesta escrita comprobada')]:[]),B(unavailable?'Intentar de nuevo':'Resuelve un problema escrito',()=>{startProduction(goal,{node_id:nodeId,purpose:'anchor',source_attempt_id:attemptId,retry:Boolean(unavailable)});page='session';save();render()}),E('small',CONFIRM_NOTE),E('small','Si fallas, cuenta como contradicción y el tema vuelve a repaso.'));return h}
function attemptDisposition(goal,attemptId,activity,nodeId){if(!attemptId)return 'new';let events=Array.isArray(goal?.events)?goal.events:[],prior=events.find(x=>x&&x.type==='EVIDENCE'&&x.attempt_id===attemptId);if(!prior)return 'new';let sameNode=!prior.node_id||!nodeId||prior.node_id===nodeId,sameActivity=!prior.activity_id||!activity?.activity_id||prior.activity_id===activity.activity_id;return sameNode&&sameActivity?'duplicate':'collision'}
function wasAttemptApplied(goal,attemptId,activity=null,nodeId=null){return attemptDisposition(goal,attemptId,activity,nodeId)!=='new'}
function reviewTemporalData(review,event,help=0){
 let at=event?.timestamp,invalidTemporal=review?.temporal_invalid===true||['origin_at','last_exposure_at','scheduled_at','presented_at','answered_at'].some(key=>review&&review[key]!==undefined&&review[key]!==null&&!finitePastTimestamp(review[key],at)),origin=!invalidTemporal&&finitePastTimestamp(review?.origin_at,at)?review.origin_at:null,last=!invalidTemporal&&review&&Object.prototype.hasOwnProperty.call(review,'last_exposure_at')?(finitePastTimestamp(review.last_exposure_at,at)?review.last_exposure_at:null):origin,reference=invalidTemporal?null:(last??origin),elapsedOrigin=origin===null?null:at-origin,elapsedLast=reference===null?null:at-reference,helpExposed=help>0||review?.exposure_before_response===true,classification=helpExposed||reference===null||elapsedLast<0?'DELAY_UNVERIFIABLE':elapsedLast<MIN_DELAY_MS?'PRACTICE_IMMEDIATE':'DELAYED_RETRIEVAL_OBSERVED',due=reviewOriginalDue(review),scheduleState=typeof due==='number'&&Number.isFinite(due)?at<due?'BEFORE_DUE':at===due?'AT_DUE':'AFTER_DUE':'UNKNOWN';return {temporal_classification:classification,temporal_policy_version:review?.temporal_policy_version||TEMPORAL_POLICY_VERSION,origin_attempt_id:review?.origin_attempt_id||null,origin_at:origin,last_exposure_at:last,scheduled_at:review?.scheduled_at??null,due_at:typeof due==='number'&&Number.isFinite(due)?due:null,presented_at:review?.presented_at??null,answered_at:at,delay_ms_from_origin:elapsedOrigin,delay_ms_from_last_exposure:elapsedLast,review_schedule_state:scheduleState,exposure_before_response:helpExposed}
}
const JUDGE_MODEL_RE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
function judgeModelName(v){return typeof v==='string'&&JUDGE_MODEL_RE.test(v)&&!v.includes('..')?v:null}
function prepareRecord(goal,id,phase,answer,assessment={},help=0,activity=null,attemptId=null){
 if(!goal||typeof goal!=='object'||!Array.isArray(goal.nodes)||!goal.nodes.some(n=>n&&n.id===id))throw policyError('INVALID_NODE','El resultado no corresponde a un nodo válido.');
 if(!assessment||typeof assessment!=='object')throw policyError('INVALID_RESULT','El resultado de evaluación es inválido.');
 let contract=activity?normalizeActivityContract(activity):normalizeActivityContract({node_id:id,stage:phase,kind:'legacy_unspecified',observable_dimensions:['conceptual'],role:'legacy_unspecified'}),resolvedAttempt=attemptId||assessment._attempt_id;
 {let shown=contract.evidence_scope==='repair_episode'?0:ladderShownLevel(goal,id,contract.question_prompt);if(shown>0){help=Math.max(Number(help)||0,shown);if(shown>=3)assessment={...assessment,_hint_level_max:maxHintLevel(assessment._hint_level_max,HINT_LEVEL_MAX)}}}
 if(!resolvedAttempt)throw policyError('INVALID_ATTEMPT','El resultado no contiene attempt_id.');
 if(contract.node_id&&contract.node_id!==id)throw policyError('ACTIVITY_NODE_MISMATCH','La actividad pertenece a otro nodo.');
 if(contract.difficulty_band==='challenge'&&!nodeSufficientForBand(goal,id))contract={...contract,difficulty_band:'standard'}; // practice_difficulty_v1: sin suficiencia previa el desafío se registra como estándar
 let disposition=attemptDisposition(goal,resolvedAttempt,contract,id);if(disposition==='duplicate')throw policyError('DUPLICATE_ATTEMPT','Este intento ya fue aplicado.');if(disposition==='collision')throw policyError('ATTEMPT_COLLISION','El attempt_id ya pertenece a otro nodo o actividad.');
 let event=activityEvidence(contract,assessment,help,{attempt_id:resolvedAttempt,corrected:assessment._corrected===true,original_result:assessment._original_status??assessment.status,audit_only:assessment._audit_only===true,actor:assessment._actor,source:assessment._source,decision:assessment._decision,correction_of:assessment._correction_of,original_attempt_id:assessment._original_attempt_id,hint_level_max:assessment._hint_level_max,sufficient_before:nodeSufficientForBand(goal,id)});event.answer=String(answer||'').slice(0,1800);Object.assign(event,learnerSignals(assessment,event.result));{let jm=assessment._source==='manual_correction'||assessment._actor==='user'?null:judgeModelName(assessment.judge_model);if(jm)event.judge_model=jm}if(phase==='REVIEW'){const last=lastExposure(goal,id,resolvedAttempt);event.retention_policy_version=RETENTION_POLICY_VERSION;event.previous_exposure_at=last||null;event.retention_eligible=last>0&&event.timestamp-last>=DAY;let review=(goal.reviews||[]).find(x=>x&&x.id===id);if(review)Object.assign(event,reviewTemporalData(review,event,help))}return {contract,event}
}
function commitRecord(goal,id,prepared){let event={...prepared.event,profile_id:goal.profile_id||activeProfile?.profile_id||null};if(event.phase==='REVIEW'){let review=(goal.reviews||[]).find(x=>x&&x.id===id);if(review)Object.assign(event,reviewTemporalData(review,event,event.help_used));}if(!goal.learner||typeof goal.learner!=='object')goal.learner={};if(!Array.isArray(goal.events))goal.events=[];if(event.evidence_scope!=='repair_episode'){let s=state(goal,id);s.last=event.timestamp;s.evidence.push(event);if(event.counts_as_learning_failure)s.errors.push({at:event.timestamp,type:event.error_type||'unknown',phase:event.phase,attempt_id:event.attempt_id});updateCoverage(goal,id,event)}goal.events.push({type:'EVIDENCE',...event});if(event.node_id&&event.evidence_scope!=='repair_episode')prerequisiteReviewSync(goal,event.timestamp||now());save();return event}
function record(goal,id,phase,answer,assessment={},help=0,activity=null,attemptId=null){let prepared=prepareRecord(goal,id,phase,answer,assessment,help,activity,attemptId);return goalTransaction(goal,()=>commitRecord(goal,id,prepared))}
function cloneData(value,fallback=null){try{return JSON.parse(JSON.stringify(value))}catch{return fallback}}
function restoreGoal(goal,snapshot){for(let key of Object.keys(goal))delete goal[key];Object.assign(goal,snapshot);return goal}
function goalTransaction(goal,commit){let snapshot=cloneData(goal,null);if(!snapshot)throw policyError('INVALID_STATE','El estado no puede prepararse para una actualización atómica.');try{return commit()}catch(error){restoreGoal(goal,snapshot);save();throw error}}
function normalizedQuestion(value){return String(value||'').normalize('NFKC').toLowerCase().replace(/[^a-z0-9áéíóúüñ]+/gi,' ').trim().replace(/\s+/g,' ')}
function normalizeGap(raw,index=0){raw=raw&&typeof raw==='object'?raw:{};let status=['SUSPECTED','CONFIRMED','REJECTED'].includes(raw.status)?raw.status:'SUSPECTED';return {gap_id:String(raw.gap_id||`gap-${index+1}`),node_id:raw.node_id||null,concept:String(raw.concept||'Idea por determinar'),reason:String(raw.reason||''),motivating_evidence:String(raw.motivating_evidence||raw.evidence||''),confidence:Number.isFinite(Number(raw.confidence))?Math.max(0,Math.min(1,Number(raw.confidence))):0,status}}
function normalizeEpisodeQuestion(raw={},createId=false){let q=raw&&typeof raw==='object'?raw:{};return {...q,prompt:String(q.prompt||''),reference:String(q.reference||''),kind:String(q.kind||'unknown'),activity_id:q.activity_id||(createId?newId('activity'):null)}}
function normalizeWorkedExample(raw={}){raw=raw&&typeof raw==='object'?raw:{};return {prompt:String(raw.prompt||''),steps:(Array.isArray(raw.steps)?raw.steps:[]).map(x=>String(x||'')).filter(Boolean).slice(0,5),conclusion:String(raw.conclusion||'')}}
function normalizeTeachingProgress(raw={}){raw=raw&&typeof raw==='object'?raw:{};return {content_opened:raw.content_opened===true,check_started:raw.check_started===true,skipped_explanation:raw.skipped_explanation===true,explanation_shown_at:Number.isFinite(raw.explanation_shown_at)?raw.explanation_shown_at:null,example_shown_at:Number.isFinite(raw.example_shown_at)?raw.example_shown_at:null,expansion_shown_at:Number.isFinite(raw.expansion_shown_at)?raw.expansion_shown_at:null,paused_at:Number.isFinite(raw.paused_at)?raw.paused_at:null}}
function normalizeRepairCheckpoint(raw={}){if(!raw||typeof raw!=='object'||!raw.attempt_id)return null;let evaluation=raw.evaluation&&typeof raw.evaluation==='object'?{status:resultStatus(raw.evaluation.status),error_type:String(raw.evaluation.error_type||'none'),feedback:String(raw.evaluation.feedback||''),hint:String(raw.evaluation.hint||'')}:null,status=['EVALUATING','EVALUATED','APPLYING','APPLIED'].includes(raw.status)?raw.status:'EVALUATING';if(status==='EVALUATED'&&!evaluation)status='EVALUATING';return {attempt_id:String(raw.attempt_id),activity_id:String(raw.activity_id||''),stage:String(raw.stage||''),response_text:String(raw.response_text||''),help_used:Math.max(0,Number(raw.help_used)||0),hint_level_max:normalizeHintLevel(raw.hint_level_max),status,evaluation,created_at:Number.isFinite(raw.created_at)?raw.created_at:null,evaluated_at:Number.isFinite(raw.evaluated_at)?raw.evaluated_at:null,applied_at:Number.isFinite(raw.applied_at)?raw.applied_at:null}}
function normalizeTeachingPackage(raw=null){if(!raw||typeof raw!=='object')return null;let activities=raw.repair_activities&&typeof raw.repair_activities==='object'?raw.repair_activities:{},retries=Array.isArray(raw.independent_retries)?raw.independent_retries:[];return {package_id:raw.package_id||null,plan_version:raw.plan_version||REPAIR_TEACHING_VERSION,gap_id:raw.gap_id||null,explanation:String(raw.explanation||''),worked_example:normalizeWorkedExample(raw.worked_example),expansion:String(raw.expansion||''),guided_hints:(Array.isArray(raw.guided_hints)?raw.guided_hints:[]).map(x=>String(x||'')).filter(Boolean).slice(0,3),repair_activities:{CHECK:activities.CHECK?normalizeEpisodeQuestion(activities.CHECK):null,GUIDED:activities.GUIDED?normalizeEpisodeQuestion(activities.GUIDED):null,INDEPENDENT:activities.INDEPENDENT?normalizeEpisodeQuestion(activities.INDEPENDENT):null},independent_retries:retries.slice(0,1).map(x=>normalizeEpisodeQuestion(x)),parent_retest:raw.parent_retest&&typeof raw.parent_retest==='object'?normalizeEpisodeQuestion(raw.parent_retest.question||raw.parent_retest):null,transfer_check:raw.transfer_check&&typeof raw.transfer_check==='object'?{question:normalizeEpisodeQuestion(raw.transfer_check.question||raw.transfer_check),novelty_status:raw.transfer_check.novelty_status||raw.transfer_novelty_status||'INDETERMINATE',novelty_basis:String(raw.transfer_check.novelty_basis||raw.transfer_novelty_basis||'')}:null}}
function repairEvidenceHas(episode,stage,predicate=()=>true){return (Array.isArray(episode?.repair_evidence)?episode.repair_evidence:[]).some(event=>event?.repair_stage===stage&&predicate(event))}
function correctIndependent(event){return event?.result==='CORRECT'&&event?.is_independent===true&&!hintBlocksIndependence(event)}
function repairTransferNovelty(episode){let transfer=episode?.transfer_check,diagnostics=Array.isArray(episode?.diagnostic_checks)?episode.diagnostic_checks:[],retries=Array.isArray(episode?.independent_retries)?episode.independent_retries:[],sources=[episode?.parent_question,...diagnostics.map(x=>x?.question),episode?.repair_activities?.CHECK,episode?.repair_activities?.GUIDED,episode?.repair_activities?.INDEPENDENT,...retries,episode?.parent_retest?.question],question=transfer?.question,relations=sources.map(source=>repairActivityRelation(source,question,episode?.episode_id||'')),completeSources=diagnostics.length>0&&sources.every(source=>source&&typeof source==='object');let confirmed=transfer?.novelty_status==='CONFIRMED'&&String(transfer?.novelty_basis||'').trim()&&normalizedQuestion(question?.prompt)&&completeSources&&relations.length>0&&relations.every(relation=>relation==='DISTINCT');return {confirmed:Boolean(confirmed),relations}}
function repairCompletionEvidence(episode){let novelty=repairTransferNovelty(episode),repair=repairEvidenceHas(episode,'INDEPENDENT',correctIndependent),parent=(episode?.parent_retest?.attempts||[]).some(correctIndependent),transfer=novelty.confirmed&&(episode?.transfer_check?.attempts||[]).some(event=>correctIndependent(event)&&event.is_novel_variant===true);return {repair,parent,transfer,novelty,complete:repair&&parent&&transfer}}
function reconcileRepairEpisode(episode,raw={}){
 let knownVersion=episode.plan_version===REPAIR_POLICY_VERSION||episode.plan_version===REPAIR_TEACHING_VERSION;if(!knownVersion){episode.unsupported_plan_version=true;return episode}
 let novelty=repairTransferNovelty(episode);if(episode.transfer_check&&!novelty.confirmed){episode.transfer_check.novelty_status='INDETERMINATE';episode.transfer_check.reason=episode.transfer_check.reason||'No se pudo demostrar novedad significativa al reconciliar la reparación.'}
 let completion=repairCompletionEvidence(episode),overDiagnosticLimit=(Array.isArray(raw.suspected_gaps)&&raw.suspected_gaps.length>REPAIR_LIMITS.max_diagnostics)||(Array.isArray(raw.diagnostic_checks)&&raw.diagnostic_checks.length>REPAIR_LIMITS.max_diagnostics),hasCheck=repairEvidenceHas(episode,'CHECK',event=>event.result==='CORRECT'),hasGuided=repairEvidenceHas(episode,'GUIDED',event=>event.result==='CORRECT'),hasIndependent=completion.repair,hasParent=completion.parent,hasTransfer=completion.transfer;
 if(overDiagnosticLimit){episode.status='PARTIAL';episode.close_reason=episode.close_reason||'La reparación importada excede el máximo de diagnósticos.';return episode}
 if(episode.status==='COMPLETED'&&!(hasIndependent&&hasParent&&hasTransfer)){episode.status='PARTIAL';episode.close_reason=episode.close_reason||'La reparación importada no contiene toda la evidencia requerida para COMPLETED.';return episode}
 if(['PARTIAL','FAILED','ABANDONED','COMPLETED'].includes(episode.status))return episode;
 if(episode.status==='OPEN')episode.status='DIAGNOSING';
 episode.diagnostic_index=Math.min(episode.diagnostic_index,episode.diagnostic_checks.length);
 if(episode.status==='DIAGNOSING'){episode.stage='DIAGNOSTIC';return episode}
 if(!episode.selected_gap||episode.diagnostic_index<episode.diagnostic_checks.length){episode.status='DIAGNOSING';episode.stage='DIAGNOSTIC';return episode}
 if(episode.status==='REPAIRING'){if(episode.activity_count>=REPAIR_LIMITS.max_activities){episode.status='PARTIAL';episode.close_reason=episode.close_reason||'La reparación importada alcanzó el máximo de actividades de reparación.';return episode}if(episode.plan_version===REPAIR_TEACHING_VERSION&&!episode.teaching_package){episode.stage='TEACH';episode.teaching_status=episode.teaching_status==='ERROR'?'ERROR':'PENDING';return episode}if(episode.plan_version===REPAIR_TEACHING_VERSION&&!hasCheck&&episode.stage==='TEACH'&&episode.teaching_progress.check_started!==true)return episode;episode.stage=!hasCheck?'CHECK':!hasGuided?'GUIDED':'INDEPENDENT';return episode}
 if(!hasIndependent){episode.status='REPAIRING';episode.stage=!hasCheck?'CHECK':!hasGuided?'GUIDED':'INDEPENDENT';return episode}
 if(episode.status==='PARENT_RETEST'){episode.stage='PARENT_RETEST';return episode}
 if(!hasParent){episode.status='PARENT_RETEST';episode.stage='PARENT_RETEST';return episode}
 if(!novelty.confirmed){episode.status='PARTIAL';episode.close_reason=episode.close_reason||'La transferencia importada quedó INDETERMINATE al reconciliar su novedad.';return episode}
 episode.status='TRANSFER_CHECK';episode.stage='TRANSFER_CHECK';return episode
}
function normalizeRepairEpisode(raw={}){
 let suspected=(Array.isArray(raw.suspected_gaps)?raw.suspected_gaps:[]).slice(0,REPAIR_LIMITS.max_diagnostics).map(normalizeGap),activities=raw.repair_activities&&typeof raw.repair_activities==='object'?raw.repair_activities:{};
 let diagnostics=(Array.isArray(raw.diagnostic_checks)?raw.diagnostic_checks:[]).slice(0,REPAIR_LIMITS.max_diagnostics).map((x,i)=>{let item=x&&typeof x==='object'?x:{};return {...item,gap_id:item.gap_id||suspected[i]?.gap_id||null,question:normalizeEpisodeQuestion(item.question||item),evidence:Array.isArray(item.evidence)?item.evidence.map(e=>({...e})):[]}});
 let repair={};for(let stage of ['CHECK','GUIDED','INDEPENDENT'])repair[stage]=activities[stage]?normalizeEpisodeQuestion(activities[stage]):null;
 let planVersion=raw.plan_version||REPAIR_POLICY_VERSION,teachingPackage=normalizeTeachingPackage(raw.teaching_package),episode={...raw,episode_id:raw.episode_id||newId('repair'),parent_activity_id:raw.parent_activity_id||null,parent_attempt_id:raw.parent_attempt_id||null,parent_node_id:raw.parent_node_id||null,parent_question:cloneData(raw.parent_question,{}),parent_response:String(raw.parent_response||''),parent_evaluation:cloneData(raw.parent_evaluation,{}),parent_help_used:Math.max(0,Number(raw.parent_help_used)||0),parent_context_snapshot:cloneData(raw.parent_context_snapshot,{}),suspected_gaps:suspected,diagnostic_checks:diagnostics,diagnostic_index:Math.max(0,Number(raw.diagnostic_index)||0),selected_gap:raw.selected_gap?normalizeGap(raw.selected_gap):null,plan_version:planVersion,plan_gap_id:raw.plan_gap_id||teachingPackage?.gap_id||null,teaching_package:teachingPackage,teaching_status:['PENDING','LOADING','READY','ERROR'].includes(raw.teaching_status)?raw.teaching_status:(teachingPackage?'READY':'PENDING'),teaching_progress:normalizeTeachingProgress(raw.teaching_progress),independent_retries:(Array.isArray(raw.independent_retries)?raw.independent_retries:teachingPackage?.independent_retries||[]).slice(0,1).map(x=>normalizeEpisodeQuestion(x)),independent_index:Math.max(0,Number(raw.independent_index)||0),attempt_checkpoint:normalizeRepairCheckpoint(raw.attempt_checkpoint),repair_activities:repair,repair_evidence:Array.isArray(raw.repair_evidence)?raw.repair_evidence.map(e=>({...e})):[],parent_retest:raw.parent_retest&&typeof raw.parent_retest==='object'?{...raw.parent_retest,question:normalizeEpisodeQuestion(raw.parent_retest.question||raw.parent_retest),attempts:Array.isArray(raw.parent_retest.attempts)?raw.parent_retest.attempts.map(e=>({...e})):[]}:null,transfer_check:raw.transfer_check&&typeof raw.transfer_check==='object'?{...raw.transfer_check,question:normalizeEpisodeQuestion(raw.transfer_check.question||raw.transfer_check),attempts:Array.isArray(raw.transfer_check.attempts)?raw.transfer_check.attempts.map(e=>({...e})):[]}:null,status:['OPEN','DIAGNOSING','REPAIRING','PARENT_RETEST','TRANSFER_CHECK','COMPLETED','PARTIAL','FAILED','ABANDONED'].includes(raw.status)?raw.status:'OPEN',stage:raw.stage||'DIAGNOSTIC',activity_count:Math.max(0,Number(raw.activity_count)||0),current_help_used:Math.max(0,Number(raw.current_help_used)||0),current_hint_level_max:normalizeHintLevel(raw.current_hint_level_max),hint_history:Array.isArray(raw.hint_history)?raw.hint_history.map(x=>({...x})):[],created_at:typeof raw.created_at==='number'&&Number.isFinite(raw.created_at)?raw.created_at:null,closed_at:raw.closed_at||null,close_reason:raw.close_reason||null,context_history:Array.isArray(raw.context_history)?raw.context_history.map(x=>({...x})):[],policy_version:raw.policy_version||REPAIR_POLICY_VERSION,limits:{...(raw.limits&&typeof raw.limits==='object'?raw.limits:{}),...REPAIR_LIMITS}};
 return reconcileRepairEpisode(episode,raw)
}
function repairEpisodes(goal){if(!Array.isArray(goal.repairEpisodes))goal.repairEpisodes=[];return goal.repairEpisodes}
function repairEpisode(goal,episodeId){return repairEpisodes(goal).find(x=>x&&x.episode_id===episodeId)||null}
function normalizePendingRepairDiagnosis(raw){
 if(!raw||typeof raw!=='object'||raw.version!==REPAIR_DIAGNOSIS_RECOVERY_VERSION||!raw.request_id||!raw.parent_attempt_id||!raw.parent_activity_id||!raw.parent_node_id||!raw.goal_id||!raw.profile_id)return null;
 let status=['PENDING','REQUESTING','ERROR','POSTPONED'].includes(raw.status)?raw.status:'ERROR';if(status==='REQUESTING')status='ERROR';
 return {...raw,version:REPAIR_DIAGNOSIS_RECOVERY_VERSION,status,error:status==='ERROR'?(String(raw.error||'La solicitud anterior se interrumpió antes de confirmar el diagnóstico.')):null,parent_question:cloneData(raw.parent_question,{}),parent_evaluation:cloneData(raw.parent_evaluation,{}),parent_context_snapshot:cloneData(raw.parent_context_snapshot,{}),request:cloneData(raw.request,{}),persistence_confirmed:raw.persistence_confirmed===true,created_at:Number.isFinite(raw.created_at)?raw.created_at:null,updated_at:Number.isFinite(raw.updated_at)?raw.updated_at:null}
}
function pendingRepairDiagnosisCurrent(goal,pending){return Boolean(goal&&pending&&goal.pending_repair_diagnosis===pending&&store.active===goal.id&&activeProfile?.profile_id===pending.profile_id&&goal.id===pending.goal_id&&pending.parent_attempt_id===goal.pending_repair_diagnosis?.parent_attempt_id)}
function createPendingRepairDiagnosis(goal,id,phase,answer,result,event){
 let current=goal.pending_repair_diagnosis;if(current?.parent_attempt_id===event.attempt_id)return current;
 let q=originalQuestion(goal,id,phase),node=goal.nodes.find(x=>x.id===id),nearby=(node?.prerequisites||[]).map(pid=>goal.nodes.find(x=>x.id===pid)).filter(Boolean).map(x=>({id:x.id,name:x.name,outcome:x.outcome,kind:x.kind})),snapshot={mode:goal.session.mode,node:goal.session.node,stack:[...(goal.session.stack||[])],stage:goal.session.stage,tries:goal.session.tries},decision=nextIntervention(goal,id,phase,result),at=now();
 current={version:REPAIR_DIAGNOSIS_RECOVERY_VERSION,request_id:newId('repair-diagnosis'),profile_id:goal.profile_id||activeProfile?.profile_id||null,goal_id:goal.id,parent_activity_id:event.activity_id,parent_attempt_id:event.attempt_id,parent_node_id:id,parent_phase:phase,parent_question:cloneData(q,{}),parent_response:String(answer||''),parent_evaluation:{status:event.result,error_type:event.error_type,feedback:result.feedback||''},parent_help_used:event.help_used,parent_context_snapshot:snapshot,decision,request:{operation:'diagnose',plan_version:REPAIR_TEACHING_VERSION,question:cloneData(q,{}),answer:String(answer||''),feedback:result.feedback,error_type:result.error_type,parent_node_id:id,nearby_prerequisites:nearby},status:'PENDING',error:null,persistence_confirmed:false,created_at:at,updated_at:at};goal.pending_repair_diagnosis=current;return current
}
function restoreGoalSnapshot(goal,snapshot){for(let key of Object.keys(goal))delete goal[key];Object.assign(goal,snapshot);return goal}
async function retryRepairDiagnosis(goal,options={}){
 let pending=goal?.pending_repair_diagnosis;if(!pending)throw policyError('MISSING_REPAIR_DIAGNOSIS','No hay un diagnóstico de reparación pendiente.');let key=pending.request_id;if(repairDiagnosisRequests.has(key))return {duplicate:true};if(!pendingRepairDiagnosisCurrent(goal,pending))return {stale:true};
 let persist=typeof options.persist==='function'?options.persist:save,diagnose=typeof options.diagnose==='function'?options.diagnose:payload=>api('/api/context/create',payload);repairDiagnosisRequests.add(key);
 try{
  let allowed=canPushContext(goal,{});if(!allowed.ok)throw policyError(allowed.reason,'No se puede abrir otro contexto de reparación.');
  pending.status='REQUESTING';pending.error=null;pending.updated_at=now();pending.persistence_confirmed=false;
  if(await persist()===false){pending.status='ERROR';pending.error='No se pudo guardar la preparación del diagnóstico. El estado visible no está garantizado después de recargar.';pending.updated_at=now();throw policyError('REPAIR_DIAGNOSIS_NOT_SAVED',pending.error)}
  pending.persistence_confirmed=true;let plan;
  try{plan=await diagnose(cloneData(pending.request,{}));prepareRepairPlan(plan,pending.parent_question,'repair-diagnosis-preview')}
  catch(error){if(pendingRepairDiagnosisCurrent(goal,pending)){pending.status='ERROR';pending.error=error?.message||String(error);pending.updated_at=now();let stored=await persist();pending.persistence_confirmed=stored!==false;if(stored===false)pending.error+=' El error visible no pudo guardarse y puede perderse al recargar.'}throw error}
  if(!pendingRepairDiagnosisCurrent(goal,pending))return {stale:true};
  let snapshot=cloneData(goal,{}),episode;
  try{episode=createRepairEpisode(goal,{activity_id:pending.parent_activity_id,attempt_id:pending.parent_attempt_id,node_id:pending.parent_node_id,question:pending.parent_question,response:pending.parent_response,evaluation:pending.parent_evaluation,help_used:pending.parent_help_used,context_snapshot:pending.parent_context_snapshot},plan);pushContext(goal,{context_id:newId('context'),episode_id:episode.episode_id,parent_context_id:null,status:'ACTIVE',history:[]},false);goal.events.push({type:'REPAIR_EPISODE_OPENED',episode_id:episode.episode_id,parent_attempt_id:pending.parent_attempt_id,parent_node_id:pending.parent_node_id,decision:pending.decision,at:now()});goal.pending_repair_diagnosis=null;if(await persist()===false){restoreGoalSnapshot(goal,snapshot);goal.pending_repair_diagnosis.status='ERROR';goal.pending_repair_diagnosis.error='El diagnóstico fue válido, pero no se pudo guardar. No se abrió la reparación y la recuperación tras recargar no está garantizada.';goal.pending_repair_diagnosis.persistence_confirmed=false;throw policyError('REPAIR_DIAGNOSIS_NOT_SAVED',goal.pending_repair_diagnosis.error)}return {episode}}
  catch(error){if(goal.pending_repair_diagnosis===null||repairEpisodes(goal).length!==repairEpisodes(snapshot).length)restoreGoalSnapshot(goal,snapshot);if(goal.pending_repair_diagnosis){goal.pending_repair_diagnosis.status='ERROR';goal.pending_repair_diagnosis.error=error?.message||String(error);goal.pending_repair_diagnosis.updated_at=now()}throw error}
 }finally{repairDiagnosisRequests.delete(key)}
}
async function postponeRepairDiagnosis(goal,persist=save){let pending=goal?.pending_repair_diagnosis;if(!pending)return false;if(repairDiagnosisRequests.has(pending.request_id))return false;pending.status='POSTPONED';pending.error=null;pending.updated_at=now();let stored=await persist();pending.persistence_confirmed=stored!==false;if(stored===false){pending.error='La pausa solo está visible en esta sesión y puede perderse al recargar.';return false}return true}
function repairQuestionFingerprint(question,episodeId=''){let q=question&&typeof question==='object'?question:{},context=q.episode_id||q.context_id||episodeId||null;return JSON.stringify({activity_id:q.activity_id||null,prompt:normalizedQuestion(q.prompt),kind:String(q.kind||'unknown').trim().toLowerCase(),episode_id:context,parent_activity_id:q.parent_activity_id||null})}
function repairActivityRelation(a,b,episodeId=''){if(!a||!b)return 'INDETERMINATE';let left={activity_id:a.activity_id||null,prompt:normalizedQuestion(a.prompt),kind:String(a.kind||'').trim().toLowerCase(),episode_id:a.episode_id||a.context_id||episodeId||null,parent_activity_id:a.parent_activity_id||null},right={activity_id:b.activity_id||null,prompt:normalizedQuestion(b.prompt),kind:String(b.kind||'').trim().toLowerCase(),episode_id:b.episode_id||b.context_id||episodeId||null,parent_activity_id:b.parent_activity_id||null};if(left.activity_id&&right.activity_id&&left.activity_id===right.activity_id)return 'EQUIVALENT';if(!left.prompt||!right.prompt)return 'INDETERMINATE';if(left.prompt===right.prompt)return 'EQUIVALENT';if(!left.kind||!right.kind||left.kind==='unknown'||right.kind==='unknown')return 'INDETERMINATE';return 'DISTINCT'}
function equivalentRepairActivity(a,b,episodeId=''){return repairActivityRelation(a,b,episodeId)==='EQUIVALENT'}
function prepareRepairPlan(plan,parentQuestion,episodeId){
 plan=plan&&typeof plan==='object'?plan:{};let planVersion=plan.plan_version||REPAIR_POLICY_VERSION;if(![REPAIR_POLICY_VERSION,REPAIR_TEACHING_VERSION].includes(planVersion))throw policyError('UNKNOWN_REPAIR_PLAN_VERSION','La versión del plan de reparación no es compatible.');let rawGaps=Array.isArray(plan.suspected_gaps)?plan.suspected_gaps:[],rawDiagnostics=Array.isArray(plan.diagnostic_checks)?plan.diagnostic_checks:[];if(rawGaps.length>REPAIR_LIMITS.max_diagnostics||rawDiagnostics.length>REPAIR_LIMITS.max_diagnostics)throw policyError('DIAGNOSTIC_LIMIT','El plan excede el máximo de tres diagnósticos.');let suspected=rawGaps.map((x,i)=>({...normalizeGap(x,i),status:'SUSPECTED'}));if(!suspected.length)suspected=[normalizeGap({gap_id:'gap-1',concept:'Idea relacionada',reason:'La evaluación de la pregunta que falló requiere una comprobación acotada.',motivating_evidence:'Fallo de la pregunta que falló',confidence:0,status:'SUSPECTED'},0)];if(new Set(suspected.map(x=>x.gap_id)).size!==suspected.length)throw policyError('DUPLICATE_GAP','El diagnóstico repite una idea dentro de la reparación.');
 let diagnosticChecks=rawDiagnostics.map((item,i)=>{let raw=item&&typeof item==='object'?item:{},question=normalizeEpisodeQuestion(raw.question||raw,true);return {gap_id:raw.gap_id||suspected[i]?.gap_id||suspected[0].gap_id,question,evidence:[]}});
 if(!diagnosticChecks.length)diagnosticChecks=[{gap_id:suspected[0].gap_id,question:normalizeEpisodeQuestion(plan.check||{},true),evidence:[]}];if(diagnosticChecks.some(x=>!normalizedQuestion(x.question.prompt)))throw policyError('INVALID_REPAIR_PLAN','El diagnóstico no contiene todas las comprobaciones requeridas.');if(planVersion===REPAIR_TEACHING_VERSION&&diagnosticChecks.some(x=>!Array.isArray(x.question.observable_dimensions)||!x.question.observable_dimensions.length||!activityContract(x.question,null,'repair_diagnostic').observable_dimensions.length))throw policyError('INVALID_REPAIR_PLAN','Una comprobación diagnóstica declara un contrato incompatible.');
 if(planVersion===REPAIR_TEACHING_VERSION)return {plan_version:planVersion,suspected_gaps:suspected,diagnostic_checks:diagnosticChecks,repair_activities:{CHECK:null,GUIDED:null,INDEPENDENT:null},independent_retries:[],parent_retest:null,transfer_check:null,teaching_package:null,teaching_status:'PENDING'};
 let source=plan.repair_activities&&typeof plan.repair_activities==='object'?plan.repair_activities:{CHECK:plan.check,GUIDED:plan.guided,INDEPENDENT:plan.independent},repair={};for(let stage of ['CHECK','GUIDED','INDEPENDENT'])repair[stage]=normalizeEpisodeQuestion(source[stage]||{},true);
 let required=[...diagnosticChecks.map(x=>x.question),repair.CHECK,repair.GUIDED,repair.INDEPENDENT];if(required.some(q=>!normalizedQuestion(q.prompt)))throw policyError('INVALID_REPAIR_PLAN','La microtutoría no contiene todas las actividades requeridas.');
 let parent=normalizeEpisodeQuestion(parentQuestion||{},true),seen=[];for(let q of [parent,...required]){if(seen.some(prev=>repairActivityRelation(prev,q,episodeId)!=='DISTINCT'))throw policyError('DUPLICATE_REPAIR_ACTIVITY','La microtutoría repite una actividad equivalente o no aporta datos suficientes para demostrar diferencia.');seen.push(q)}
 let parentRetest=normalizeEpisodeQuestion(plan.parent_retest||{},true),transfer=normalizeEpisodeQuestion(plan.transfer_check||{},true),parentRelations=seen.map(q=>repairActivityRelation(q,parentRetest,episodeId));if(!normalizedQuestion(parentRetest.prompt))throw policyError('INVALID_PARENT_RETEST','Falta el reintento de la pregunta que falló.');if(parentRelations.includes('EQUIVALENT'))throw policyError('DUPLICATE_PARENT_RETEST','El reintento debe ser una actividad nueva respecto del padre y de la reparación.');if(parentRelations.includes('INDETERMINATE'))throw policyError('INDETERMINATE_PARENT_RETEST','No hay datos suficientes para distinguir el reintento de la pregunta que falló y de la reparación.');if(plan.transfer_novelty_status==='CONFIRMED'&&(!normalizedQuestion(transfer.prompt)||!String(plan.transfer_novelty_basis||'').trim()))throw policyError('INVALID_TRANSFER_CHECK','La transferencia confirmada requiere pregunta y fundamento de novedad.');
 let transferRelations=seen.concat(parentRetest).map(q=>repairActivityRelation(q,transfer,episodeId)),noveltyStatus=plan.transfer_novelty_status==='CONFIRMED'&&String(plan.transfer_novelty_basis||'').trim()&&normalizedQuestion(transfer.prompt)&&transferRelations.every(relation=>relation==='DISTINCT')?'CONFIRMED':'INDETERMINATE';
 return {plan_version:planVersion,suspected_gaps:suspected,diagnostic_checks:diagnosticChecks,repair_activities:repair,parent_retest:{question:parentRetest,attempts:[]},transfer_check:{question:transfer,attempts:[],novelty_status:noveltyStatus,novelty_basis:String(plan.transfer_novelty_basis||''),reason:noveltyStatus==='CONFIRMED'?null:'No se pudo demostrar novedad significativa.'}}
}
function prepareTeachingPackage(raw,episode){
 raw=raw&&typeof raw==='object'?raw:{};if(raw.plan_version!==REPAIR_TEACHING_VERSION)throw policyError('UNKNOWN_REPAIR_PLAN_VERSION','El paquete de enseñanza no usa repair_teaching_v2.');if(!episode?.selected_gap||episode.selected_gap.status!=='CONFIRMED')throw policyError('UNCONFIRMED_REPAIR_GAP','No hay una idea confirmada suficiente para generar enseñanza.');if(raw.gap_id!==episode.selected_gap.gap_id)throw policyError('REPAIR_GAP_MISMATCH','El paquete no corresponde a la idea seleccionada.');let value=normalizeTeachingPackage({...raw,package_id:raw.package_id||newId('teaching')});if(!value.explanation.trim()||!value.expansion.trim()||!value.worked_example.prompt.trim()||!value.worked_example.conclusion.trim()||!value.worked_example.steps.length)throw policyError('INCOMPLETE_REPAIR_TEACHING','El paquete no contiene explicación, ejemplo resuelto y ampliación completos.');if(!value.guided_hints.length)throw policyError('INCOMPLETE_REPAIR_TEACHING','El paquete no contiene pistas guiadas pertinentes.');
 let repair={};for(let stage of ['CHECK','GUIDED','INDEPENDENT'])repair[stage]=normalizeEpisodeQuestion(value.repair_activities[stage]||{},true);let retries=value.independent_retries.map(x=>normalizeEpisodeQuestion(x,true));if(!retries.length)throw policyError('INCOMPLETE_REPAIR_TEACHING','Falta una actividad independiente alternativa para retirar ayuda.');let parentRetest=normalizeEpisodeQuestion(value.parent_retest||{},true),transfer=normalizeEpisodeQuestion(value.transfer_check?.question||value.transfer_check||{},true),questions=[...episode.diagnostic_checks.map(x=>x.question),repair.CHECK,repair.GUIDED,repair.INDEPENDENT,...retries,parentRetest,transfer];if(questions.some(q=>!normalizedQuestion(q.prompt)||!normalizedQuestion(q.reference)||!kindDimensions(q.kind).length))throw policyError('INVALID_REPAIR_TEACHING_ACTIVITY','El paquete contiene una actividad incompleta o de familia desconocida.');let roleQuestions=[[repair.CHECK,'microtutor_check'],[repair.GUIDED,'microtutor_guided'],[repair.INDEPENDENT,'microtutor_independent'],...retries.map(q=>[q,'microtutor_independent']),[parentRetest,'parent_retest'],[transfer,'transfer_check']];if(roleQuestions.some(([q,role])=>!Array.isArray(q.observable_dimensions)||!q.observable_dimensions.length||!activityContract(q,episode.parent_node_id,role).observable_dimensions.length))throw policyError('INVALID_REPAIR_TEACHING_ACTIVITY','El paquete declara una familia o dimensión incompatible con su rol.');
 let seen=[normalizeEpisodeQuestion(episode.parent_question||{},true)];for(let q of questions){if(seen.some(prev=>repairActivityRelation(prev,q,episode.episode_id)!=='DISTINCT'))throw policyError('DUPLICATE_REPAIR_ACTIVITY','El paquete repite una actividad o no permite demostrar su diferencia.');seen.push(q)}let exampleTexts=[value.worked_example.prompt,value.worked_example.conclusion,...value.worked_example.steps].map(normalizedQuestion).filter(Boolean),protectedAnswers=[episode.parent_question?.reference,repair.INDEPENDENT.reference,...retries.map(x=>x.reference)].flat().map(normalizedQuestion).filter(Boolean);if(exampleTexts.includes(normalizedQuestion(episode.parent_question?.prompt))||protectedAnswers.some(answer=>exampleTexts.includes(answer)))throw policyError('REPAIR_EXAMPLE_LEAK','El ejemplo copia el pregunta que falló o revela una respuesta protegida.');let blockedHints=[repair.GUIDED.reference,repair.INDEPENDENT.reference,...retries.map(x=>x.reference),episode.parent_question?.reference].map(normalizedQuestion).filter(Boolean);if(value.guided_hints.some(h=>blockedHints.includes(normalizedQuestion(h))))throw policyError('REPAIR_HINT_LEAK','Una pista reproduce una respuesta protegida.');
 let transferRelations=seen.slice(0,-1).map(q=>repairActivityRelation(q,transfer,episode.episode_id)),noveltyStatus=value.transfer_check?.novelty_status==='CONFIRMED'&&String(value.transfer_check?.novelty_basis||'').trim()&&transferRelations.every(x=>x==='DISTINCT')?'CONFIRMED':'INDETERMINATE';return {...value,repair_activities:repair,independent_retries:retries,parent_retest:parentRetest,transfer_check:{question:transfer,novelty_status:noveltyStatus,novelty_basis:String(value.transfer_check?.novelty_basis||''),reason:noveltyStatus==='CONFIRMED'?null:'No se pudo demostrar novedad significativa.'}}
}
function attachRepairTeachingPackage(episode,raw){let value=prepareTeachingPackage(raw,episode);episode.plan_gap_id=value.gap_id;episode.teaching_package=value;episode.teaching_status='READY';episode.teaching_progress=normalizeTeachingProgress(episode.teaching_progress);episode.repair_activities=value.repair_activities;episode.independent_retries=value.independent_retries;episode.independent_index=0;episode.parent_retest={question:value.parent_retest,attempts:[]};episode.transfer_check={...value.transfer_check,attempts:[]};episode.stage='TEACH';return episode}
function createRepairEpisode(goal,parent,plan={}){
 if(!goal||!Array.isArray(goal.nodes)||!goal.nodes.some(n=>n.id===parent?.node_id))throw policyError('INVALID_NODE','La reparación no corresponde a un nodo válido.');let original=(Array.isArray(goal.events)?goal.events:[]).find(x=>x&&x.type==='EVIDENCE'&&x.attempt_id===parent?.attempt_id&&x.activity_id===parent?.activity_id&&x.node_id===parent?.node_id);if(!original)throw policyError('MISSING_PARENT_EVIDENCE','La reparación requiere la evidencia original de la pregunta que falló.');if(!isLearningFailure(original))throw policyError('INVALID_PARENT_EVIDENCE','Solo un fallo de aprendizaje de la pregunta que falló puede abrir un episodio.');let episodeId=newId('repair'),prepared=prepareRepairPlan(plan,parent.question,episodeId),created=normalizeRepairEpisode({episode_id:episodeId,parent_activity_id:parent.activity_id,parent_attempt_id:parent.attempt_id,parent_node_id:parent.node_id,parent_question:cloneData(parent.question,{}),parent_response:parent.response,parent_evaluation:cloneData(parent.evaluation,{}),parent_help_used:parent.help_used,parent_context_snapshot:cloneData(parent.context_snapshot,{}),...prepared,status:'DIAGNOSING',stage:'DIAGNOSTIC',created_at:now(),policy_version:REPAIR_POLICY_VERSION});repairEpisodes(goal).push(created);return created
}
function selectRepairGap(episode){let confirmed=episode.suspected_gaps.find(x=>x.status==='CONFIRMED'),uncertain=episode.suspected_gaps.filter(x=>x.status!=='REJECTED').sort((a,b)=>b.confidence-a.confidence);episode.selected_gap=cloneData(confirmed||uncertain[0]||null,null);return episode.selected_gap}
function episodeActivity(episode){
 if(!episode)return null;let role,question,phase;
 if(episode.status==='DIAGNOSING'){let check=episode.diagnostic_checks[episode.diagnostic_index];if(!check)return null;role='repair_diagnostic';question=check.question;phase='DIAGNOSTIC'}
 else if(episode.status==='REPAIRING'){phase=episode.stage;if(phase==='TEACH')return null;role=phase==='CHECK'?'microtutor_check':phase==='GUIDED'?'microtutor_guided':'microtutor_independent';question=phase==='INDEPENDENT'&&episode.independent_index>0?episode.independent_retries?.[episode.independent_index-1]:episode.repair_activities[phase]}
 else if(episode.status==='PARENT_RETEST'){phase='PARENT_RETEST';role='parent_retest';question=episode.parent_retest?.question}
 else if(episode.status==='TRANSFER_CHECK'){phase='TRANSFER_CHECK';role='transfer_check';question=episode.transfer_check?.question}else return null;
 if(!question||!question.activity_id)return null;let source={...question,activity_contract:null,activity_id:question.activity_id,episode_id:episode.episode_id,repair_stage:phase,evidence_scope:episode.status==='DIAGNOSING'||episode.status==='REPAIRING'?'repair_episode':'node'};if(role==='transfer_check'){source.supports_transfer=episode.transfer_check.novelty_status==='CONFIRMED';source.is_novel_variant=source.supports_transfer;source.novelty_flags=source.supports_transfer?{meaningful_context_change:true}:{};source.observable_dimensions=['transfer']}
 return {phase,role,question,activity:activityContract(source,episode.parent_node_id,role)}
}
function closeRepairEpisode(goal,episode,status,reason){if(episode.closed_at)return episode;if(status==='COMPLETED'&&!repairCompletionEvidence(episode).complete){status='PARTIAL';reason='La reparación no contiene toda la evidencia requerida para COMPLETED.'}let at=now();episode.status=status;episode.closed_at=at;episode.close_reason=reason||null;goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'REPAIR_EPISODE_CLOSED',episode_id:episode.episode_id,status,reason:reason||null,at});while(topContext(goal)?.episode_id===episode.episode_id)popContext(goal,status,reason);save();return episode}
function transitionRepairEpisode(goal,episode,event){
 episode.current_help_used=0;episode.current_hint_level_max=null;
 if(episode.status==='DIAGNOSING'){let check=episode.diagnostic_checks[episode.diagnostic_index];check.evidence.push(event);let gap=episode.suspected_gaps.find(x=>x.gap_id===check.gap_id);if(gap){if(event.result==='CORRECT')gap.status='REJECTED';else if(LEARNING_FAILURE_STATUSES.has(event.result))gap.status='CONFIRMED'}episode.diagnostic_index++;if(episode.diagnostic_index>=episode.diagnostic_checks.length||episode.diagnostic_index>=REPAIR_LIMITS.max_diagnostics){let selected=selectRepairGap(episode);if(!selected)return stuckClose(goal,episode,'No fue posible seleccionar una idea prioritaria.');if(episode.plan_version===REPAIR_TEACHING_VERSION&&selected.status!=='CONFIRMED')return stuckClose(goal,episode,'El diagnóstico terminó incierto; no hay base suficiente para enseñar una idea como confirmada.');episode.status='REPAIRING';episode.stage=episode.plan_version===REPAIR_TEACHING_VERSION?'TEACH':'CHECK';episode.teaching_status=episode.plan_version===REPAIR_TEACHING_VERSION?'PENDING':episode.teaching_status}return episode}
 if(episode.status==='REPAIRING'){episode.activity_count++;episode.repair_evidence.push(event);if(event.result==='CORRECT'){if(episode.stage==='CHECK')episode.stage='GUIDED';else if(episode.stage==='GUIDED')episode.stage='INDEPENDENT';else if(event.is_independent===true){episode.status='PARENT_RETEST';episode.stage='PARENT_RETEST'}}else if(episode.plan_version===REPAIR_TEACHING_VERSION&&episode.stage==='CHECK'&&episode.teaching_progress.content_opened!==true){episode.stage='TEACH';episode.teaching_progress.check_started=false;episode.teaching_progress.skipped_explanation=false}if(episode.plan_version===REPAIR_TEACHING_VERSION&&episode.status==='REPAIRING'&&episode.stage==='INDEPENDENT'&&event.repair_stage==='INDEPENDENT'&&!(event.result==='CORRECT'&&event.is_independent===true)){if(episode.independent_index<episode.independent_retries.length)episode.independent_index++;else return stuckClose(goal,episode,'La práctica independiente no se demostró sin ayuda y no queda otra actividad distinta dentro del paquete.','repair')}if(episode.activity_count>=REPAIR_LIMITS.max_activities&&episode.status==='REPAIRING')return stuckClose(goal,episode,'Se alcanzó el máximo de actividades de reparación.','repair');return episode}
 if(episode.status==='PARENT_RETEST'){episode.parent_retest.attempts.push(event);if(correctIndependent(event)){episode.status='TRANSFER_CHECK';episode.stage='TRANSFER_CHECK';if(episode.transfer_check?.novelty_status!=='CONFIRMED'||!normalizedQuestion(episode.transfer_check?.question?.prompt))return closeRepairEpisode(goal,episode,'PARTIAL','El reintento padre fue correcto, pero la transferencia quedó INDETERMINATE porque no se pudo demostrar una variante novedosa.')}else if(episode.parent_retest.attempts.length>=REPAIR_LIMITS.max_parent_retests)return stuckClose(goal,episode,'La pregunta que falló siguió sin resolverse de forma independiente tras dos reintentos.','repair');return episode}
 if(episode.status==='TRANSFER_CHECK'){episode.transfer_check.attempts.push(event);if(episode.transfer_check.novelty_status!=='CONFIRMED')return closeRepairEpisode(goal,episode,'PARTIAL','La novedad de la variante quedó indeterminada.');let completed=event.result==='CORRECT'&&event.is_independent===true&&event.is_novel_variant===true;return closeRepairEpisode(goal,episode,completed?'COMPLETED':'PARTIAL',completed?'Reparación, reintento padre y transferencia verificados.':'La variante no aportó evidencia independiente, novedosa y correcta.')}
 return episode
}
function validateRepairTransition(goal,result,prepared){let episode=repairEpisode(goal,result?._episode_id);if(!episode)throw policyError('INVALID_REPAIR_EPISODE','No existe esa reparación.');let current=episodeActivity(episode);if(!current||current.phase!==result._repair_stage||prepared.contract.activity_id!==current.activity.activity_id||prepared.contract.episode_id!==episode.episode_id||prepared.contract.repair_stage!==current.phase||prepared.contract.evidence_scope!==current.activity.evidence_scope)throw policyError('INVALID_REPAIR_STAGE','El resultado no corresponde a la etapa activa de la reparación.');if(episode.status==='REPAIRING'&&episode.activity_count>=REPAIR_LIMITS.max_activities)throw policyError('REPAIR_LIMIT','La reparación alcanzó su límite de actividades.');if(episode.status==='PARENT_RETEST'&&episode.parent_retest.attempts.length>=REPAIR_LIMITS.max_parent_retests)throw policyError('PARENT_RETEST_LIMIT','La reparación alcanzó su límite de reintentos.');if(episode.status==='TRANSFER_CHECK'&&episode.transfer_check.attempts.length>=REPAIR_LIMITS.max_transfer_checks)throw policyError('TRANSFER_LIMIT','La reparación alcanzó su límite de transferencia.');return episode}
function nextIntervention(goal,id,phase,result){let e=result?.error_type||'none',c=coverageOf(goal,id);if(result?.status==='CORRECT')return phase==='INTEGRATE'?'SPACED_REVIEW':'ADVANCE';if(e==='prerequisite')return 'PREREQUISITE';if(['algebra','arithmetic','units','formula_selection','variable_identification'].includes(e))return 'TARGETED_MICRO';if(e==='conceptual')return 'EXPLAIN_THEN_MICRO';if(e==='memory')return 'RETRIEVAL_REPAIR';if(e==='transfer'||e==='application')return 'CONTEXTUAL_PRACTICE';return c.status==='LEARNING'?'GUIDED_REPAIR':'TARGETED_MICRO'}
// Lote 2f 13: si la lección ya no existe (p. ej. tras «Volver a aprender esta habilidad») no hay pregunta original: undefined, sin excepción.
function originalQuestion(goal,id,phase){let l=goal.lessons?.[id];return phase==='COMPREHENSION'?l?.check:phase==='GUIDED'?l?.guided:phase==='INTEGRATE'?l?.integration:l?.independent}
function openIntervention(goal,id,phase,answer,result,event,question=null){
 let q=question||originalQuestion(goal,id,phase),node=goal.nodes.find(x=>x.id===id),nearby=(node?.prerequisites||[]).map(pid=>goal.nodes.find(x=>x.id===pid)).filter(Boolean).map(x=>({id:x.id,name:x.name,outcome:x.outcome,kind:x.kind}));
 let decision=nextIntervention(goal,id,phase,result);rememberDecision(goal,{...selectTutorAction(goal,Date.now(),{focus:id,reselect:true}),action:'REPAIR',node_id:id,reason:'El intento mostró '+(event.error_type?'una dificultad de '+humanLabel(event.error_type):'una dificultad')+'. Reparamos ese punto y después volveremos al problema original.'});
 let pending=createPendingRepairDiagnosis(goal,id,phase,answer,result,event);pending.request.question=q;pending.request.nearby_prerequisites=nearby;pending.decision=decision;
 return task('Preparando una intervención específica…',async()=>{const at=screenKey();let allowed=canPushContext(goal,{});if(!allowed.ok)throw policyError(allowed.reason,'No se puede abrir otro contexto de reparación.');try{let outcome=await retryRepairDiagnosis(goal);if(outcome?.episode)renderAt(at)}catch(error){renderAt(at);throw error}})
}
const verified=(goal,id)=>deriveCoverage(coverageOf(goal,id),{events:goal.events||[]}).mastered;
// Todas las requeridas suficientes, pero falta el acierto de otro día: queda por confirmar, no bloquea la ruta.
function awaitingDelayed(goal,id){const c=(goal?.coverage||[]).find(x=>x&&x.id===id);if(!c)return false;const r=deriveCoverage(c,{events:goal.events||[]});return r.total>0&&r.done===r.total&&!r.mastered}
function settled(goal,id){return verified(goal,id)||awaitingDelayed(goal,id)}
// C1: único punto de escritura de TEACHING_EXPOSURE. El evento no cambia: tipo, tema, instante y versión de política.
function noteTeachingExposure(goal,id,at){goal.events.push({type:'TEACHING_EXPOSURE',node_id:id,at,policy_version:RETENTION_POLICY_VERSION});return goal.events.at(-1)}
// C2: el botón solo lleva a una comprobación si el tema no espera confirmación y le falta alguna dimensión.
function canOfferEvidenceCheck(goal,id){let c=(goal.coverage||[]).find(x=>x&&x.id===id);if(!c||settled(goal,id))return false;let r=deriveCoverage(c,{events:goal.events||[]});return r.total===0||r.done<r.total}
// Una confirmación ya es posible en `at`: el próximo acierto tendría como referencia la última exposición y ya cumple el día y las 8 h.
function delayedReady(goal,id,at=now()){const c=(goal?.coverage||[]).find(x=>x&&x.id===id);return Boolean(c)&&otherLocalDay(delayedReference(c,goal.events||[],at),at)}
function curriculumContinued(goal,id){return placementSkipped(goal,id)||(goal.events||[]).findLastIndex(event=>event.type==='CURRICULUM_CONTINUED'&&event.node_id===id)>skipRevokedAt(goal.events||[],id)}
function readyToAdvance(goal,id){return verified(goal,id)||curriculumContinued(goal,id)||awaitingDelayed(goal,id)}
function pendingEvidenceDimensions(goal,id){return coverageOf(goal,id).dimensions.filter(d=>d.required!==false&&!sufficient(d))}
function confirmationTarget(goal,id){let pending=pendingEvidenceDimensions(goal,id).filter(d=>CONFIRMATION_KINDS[d.id]&&(d.id!=='memory'||independentSuccesses(d).length===0));return (pending.find(d=>independentSuccesses(d).length)||pending[0])?.id||null}
function confirmationPrompts(goal,id){
 const lesson=goal.lessons?.[id]||{},node=goal.nodes.find(n=>n.id===id);
 return [...new Set([node?.probe?.prompt,...['check','guided','independent','integration'].map(key=>lesson[key]?.prompt),...(goal.events||[]).filter(e=>e.type==='EVIDENCE'&&e.node_id===id).map(e=>e.question?.prompt)].filter(Boolean))]
}
function startConfirmation(goal,id,purpose=null){
 if(topContext(goal)){note('Primero termina o abandona la reparación que ya está abierta.',true);return false}
 goal.session.node=id;goal.session.mode='CONFIRMATION';goal.session.confirmation={node_id:id,attempts:0,question:null,target_dimension:null,...(purpose?{purpose}:{})};goal.session.hints=0;goal.session.hint_level_max=null;
 save();page='session';render();return true
}
// Cierre de INTEGRATE con confirmación diferida pendiente: no escribe CURRICULUM_CONTINUED, para que el selector lo reofrezca otro día.
function finishAwaitingDelayed(goal,id){if(goal.session.node!==id||!['CONFIRMATION','INTEGRATE'].includes(goal.session.mode))throw policyError('STALE_PRACTICE','Esta práctica ya no está activa.');goal.session.confirmation=null;nextAfterLesson(goal)}
function finishPractice(goal,id){
 if(goal.session.node!==id||!['CONFIRMATION','INTEGRATE'].includes(goal.session.mode))throw policyError('STALE_PRACTICE','Esta práctica ya no está activa.');
 const pending=pendingEvidenceDimensions(goal,id).map(d=>d.id);
 goal.events.push({type:'CURRICULUM_CONTINUED',node_id:id,pending_dimensions:pending,at:Date.now(),policy_version:EVIDENCE_POLICY_VERSION});
 schedule(goal,id);goal.session.confirmation=null;nextAfterLesson(goal)
}
function acceptConfirmation(goal,id,question,target,difficulty=null){
 if(!question||question.kind!==CONFIRMATION_KINDS[target]||question.observable_dimensions?.length!==1||question.observable_dimensions[0]!==target)throw policyError('INVALID_CONFIRMATION','La comprobación no observa la dimensión pendiente.');
 const fingerprint=normalizedQuestion(question.prompt);
 if(!fingerprint||!String(question.reference||'').trim()||confirmationPrompts(goal,id).some(prompt=>normalizedQuestion(prompt)===fingerprint))throw policyError('REPEATED_CONFIRMATION','La comprobación repite una pregunta anterior o está incompleta.');
 return {prompt:String(question.prompt),reference:String(question.reference||''),kind:question.kind,observable_dimensions:[target],activity_id:newId('activity'),...(difficulty&&PRACTICE_BANDS.includes(difficulty.band)?{difficulty_band:difficulty.band,difficulty_reason:String(difficulty.reason||'')}:{})}
}
async function confirmationView(box,goal,node){
 let pending=pendingEvidenceDimensions(goal,node.id),s=goal.session,c=s.confirmation;
 if(!c||c.node_id!==node.id)c=s.confirmation={node_id:node.id,attempts:0,question:null,target_dimension:null};
 const test=c.purpose==='test';if(test){if(quickTestStep(box,goal,node))return}else{
 box.append(E('p','Un acierto no basta: buscamos dos respuestas independientes en preguntas distintas por dimensión. Es evidencia inicial, no certificación de expertise.'),X('p','Pendiente: '+(pending.map(d=>d.name||d.id).join(', ')||'ninguna dimensión')));
 box.append(B('Continuar la ruta con pendientes visibles',()=>{closureFromPractice(goal,node.id,'continued',lastEvidenceEvent(goal));finishPractice(goal,node.id)},true),B('Volver a aprender esta habilidad',()=>{delete goal.lessons[node.id];s.confirmation=null;s.mode='TEACH';save();render()},true));
 if(c.purpose==='delayed'){
  const leave=B('Seguir',()=>{s.confirmation=null;s.mode='DIAGNOSTIC';s.node=null;save();render()},true);
  if(verified(goal,node.id)){box.append(E('p','Confirmado: lo resolviste sin ayuda en otro día. El tema queda aprendido.'),leave,B('Ideas clave del tema',()=>openTopicClosure(goal,node.id,'delayed_confirmed','session'),true));return}
  if(!awaitingDelayed(goal,node.id)){box.append(E('p','Este tema ya no necesita confirmación otro día.'),leave);return}
  if(!delayedReady(goal,node.id,now())){box.append(E('p','Se confirma otro día. Puedes seguir con la ruta.'));return}
  if(anchorUnavailableEvent(goal,node.id)){box.append(E('p',ANCHOR_UNAVAILABLE_NOTE));return}
  box.append(B('Resolver un problema escrito corto',()=>{startProduction(goal,{node_id:node.id,purpose:'delayed'});page='session';render()},true));
  return;
 }
 if(c.purpose==='challenge'&&c.attempts>=1){box.append(E('p','Desafío terminado. Puedes continuar; este intento no certifica transferencia ni expertise.'));return}
 if(!pending.length&&c.purpose!=='challenge'){box.append(E('p','La evidencia inicial requerida ya es suficiente. Los repasos y la transferencia se comprueban por separado.'));return}
 if(c.attempts>=MAX_CONFIRMATIONS_PER_VISIT){box.append(E('p','Terminamos las tres comprobaciones de esta visita. Puedes continuar y volver desde la cobertura, sin marcar dominio.'),B('Continuar',()=>dailyTurn(goal,()=>continuePending(goal)),true));return}
 }
 const target=test?quickTestTarget(goal,node.id):c.purpose==='challenge'?c.target_dimension:confirmationTarget(goal,node.id);
 if(!target){box.append(E('p','Lo pendiente requiere un repaso diferido o una evaluación de transferencia. Puedes continuar; no se acredita por repetir ahora.'));return}
 if(!c.question||c.target_dimension!==target){
  const loading=box.appendChild(E('p',test?'Preparando una pregunta…':'Preparando una comprobación independiente…'));let generated=false;
  const at=viewKey(),ran=await task('Preparando evidencia adicional…',async()=>{
   const decision=practiceBand(goal,node.id,c.purpose==='challenge'?'challenge':'confirmation'),response=await api('/api/confirmation',confirmationPayload(goal,node,target,decision.band));
   // A paused or changed session must not accept a late generation response.
   if(goal!==g()||s.mode!=='CONFIRMATION'||s.confirmation!==c)return;
   c.question=acceptConfirmation(goal,node.id,response.question,target,{band:PRACTICE_BANDS.includes(response.difficulty_band)?response.difficulty_band:decision.band,reason:decision.reason});c.target_dimension=target;generated=true;save();renderAt(at)
  });
  if(!ran){markViewPending(goal,node.id);loading.textContent='Hay otra acción en curso; la comprobación se prepara en cuanto termine.';if(test)quickTestExits(box,goal,node.id);return}
  if(!generated){loading.textContent='No se pudo preparar una comprobación válida. Tu evidencia se conserva.';box.append(B('Reintentar comprobación',()=>render(),true));if(test)quickTestExits(box,goal,node.id)}return
 }
 renderQuestion(box,c.question,node.id,'CONFIRMATION','evidence_confirmation');
 if(test)box.append(B('No sé; enséñamelo',()=>quickTestToTeach(goal,node.id),true))
}
// The outer loop chooses an activity; existing lesson/repair transitions are the inner loop.
const TUTOR_POLICY_VERSION='adaptive_tutor_v1', RETENTION_POLICY_VERSION='retrieval_gap_v1';
const MAX_NODE_ATTEMPTS=6, MAX_AUTOMATIC_REVIEWS=1;
function effectiveEvidence(events=[]){const superseded=new Set(events.map(e=>e.correction_of).filter(Boolean));return events.filter(e=>!superseded.has(e.evidence_id)&&e.decision!=='superseded')}
function lastExposure(goal,id,ignoreAttempt=null){return Math.max(0,...(goal.events||[]).filter(e=>e.node_id===id&&(!ignoreAttempt||e.for_attempt_id!==ignoreAttempt)&&EXPOSURE_TYPES.includes(e.type)).map(e=>Number(e.timestamp??e.at)||0))}
function learningState(goal,id,now){
 const coverage=(goal.coverage||[]).find(c=>c.id===id),dimensions=(coverage?.dimensions||[{id:'conceptual',required:true,evidence:[]},{id:'direct_application',required:true,evidence:[]}]).filter(d=>d.required!==false).map(d=>{
  // transfer_probe_v1 (L2b): un sondeo de transferencia fallido no es dificultad observada del tema: no dispara REPAIR ni PREREQUISITE.
  const events=effectiveEvidence(d.evidence||[]).filter(e=>e.type!=='TRUST'&&e.evidence_scope!=='repair_episode'),successes=independentSuccesses(d),last=events.filter(e=>e.transfer_probe_version!==TRANSFER_VERSION&&resultStatus(e.result??e.status)!=='UNKNOWN').at(-1),enough=sufficient(d);
  const difficulty=Boolean(last&&isContradiction(last)),assisted=events.some(e=>e.result==='CORRECT'&&!e.is_independent),positive=events.some(e=>e.result==='CORRECT');
  return {id:d.id,sufficient:enough,independent_successes:successes.length,assisted,positive,difficulty,
   state:enough?'SUFFICIENT':difficulty?'RECENT_DIFFICULTY':d.id==='memory'&&successes.length?'DELAYED_RETRIEVAL_NEEDED':successes.length?'INDEPENDENT_CHECK_NEEDED':positive?'ASSISTED_PERFORMANCE':'INSUFFICIENT_OBSERVATIONS',
   evidence_ids:events.map(e=>e.evidence_id||e.attempt_id).filter(Boolean)};
 });
 const review=(goal.reviews||[]).find(r=>r.id===id),exposure=lastExposure(goal,id);
 // selector_confidence_v1: the last effective learning result is a failure given with high declared confidence (new-style events only).
 const lastLearning=effectiveEvidence((goal.events||[]).filter(e=>e&&e.node_id===id&&e.type==='EVIDENCE'&&e.evidence_role==='learning'&&e.evidence_scope!=='repair_episode'&&e.transfer_probe_version!==TRANSFER_VERSION&&!(eventBand(e)==='challenge'&&resultStatus(e.result??e.status)!=='CORRECT'))).filter(e=>resultStatus(e.result??e.status)!=='UNKNOWN').at(-1),committed=Boolean(lastLearning&&lastLearning.learner_signal_version&&lastLearning.calibration_signal==='committed_misconception'&&resultStatus(lastLearning.result??lastLearning.status)!=='CORRECT');
 const dimsSufficient=dimensions.length>0&&dimensions.every(d=>d.sufficient),delayedOk=dimsSufficient&&delayedConfirmed(coverage||{dimensions:[]},goal.events||[]);return {node_id:id,committed_misconception:committed,committed_at:committed?Number(lastLearning.timestamp)||0:0,dimensions,dims_sufficient:dimsSufficient,delayed_confirmed:delayedOk,delayed_ready:dimsSufficient&&!delayedOk&&delayedReady(goal,id,now),sufficient:dimsSufficient&&delayedOk,review_due:Boolean(review&&Number.isFinite(review.due)&&review.due<=now),review_due_at:review?.due??null,last_exposure:exposure};
}
// Lote 2 (pulido 3): el motivo de repaso se dice en llano, con los días desde la última vez (sin jerga de exposición).
// Lote 2 (límite por visita): al llegar al límite con aciertos en esta visita, el cierre dice qué queda; no se pasa al siguiente tema en silencio.
function visitCapClosure(goal,id,event){let s=goal.session,since=Number(s.visit_at)||0,correct=(goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&resultStatus(e.result??e.status)==='CORRECT'&&Number(e.timestamp??e.at)>=since);if(!correct.length)return false;s.visit_close={node_id:id,correct:correct.length,unaided:correct.some(e=>e.is_independent===true&&!(Number(e.help_used)>0)),opened_at:Date.now()};save();render();return true}
function visitCloseView(b,goal){let c=goal.session.visit_close,n=goal.nodes.find(x=>x.id===c.node_id);b.append(E('h3','Por hoy llegamos al límite de esta visita'),X('p',(n?n.name+': ':'')+(c.unaided?'lo resolviste sin ayuda al menos una vez.':'lo resolviste con apoyo.')+' Falta confirmarlo otro día.'),B('Seguir con otro tema',()=>{goal.session.visit_close=null;save();dailyTurn(goal,()=>continuePending(goal))}));return b}
function reviewAgoReason(goal,id,at){const last=lastExposure(goal,id);if(!(last>0))return 'Toca repasarlo: todavía no hay una vez registrada.';const days=Math.floor((at-last)/86400000);return 'Toca repasarlo: la última vez fue '+(days<1?'hace menos de un día.':'hace '+days+(days===1?' día.':' días.'))}
function selectTutorAction(goal,now,options={}){
 const s=goal.session||{},models=goal.nodes.map(n=>learningState(goal,n.id,now)),model=id=>models.find(m=>m.node_id===id),budget=s.adaptive||{};
 const decision=(action,id,reason,target=null,purpose=null)=>({policy_version:TUTOR_POLICY_VERSION,...(purpose?{purpose}:{}),evidence_policy_version:EVIDENCE_POLICY_VERSION,action,node_id:id,target_dimension:target,reason,
  after:'Después revisaremos el resultado; puedes continuar con pendientes sin declarar dominio.',
  inputs:{now,focus:options.focus||null,models,curricular_order:relevant(goal).map(n=>n.id),prerequisites:goal.nodes.map(n=>({id:n.id,prerequisites:[...(n.prerequisites||[])]})),mode:s.mode,active_context:goal.contextStack?.at(-1)?.context_id||null,visit_node:budget.node_id||null,attempts:budget.attempts||0,reviews:budget.reviews||0,challenged:[...(budget.challenged||[])],continued:(goal.events||[]).filter(e=>e.type==='CURRICULUM_CONTINUED').map(e=>e.node_id)}});
 if(goal.contextStack?.length)return decision('RESUME_REPAIR',s.node,'Hay una reparación activa: retomamos su etapa y después el problema original.');
 if(!options.reselect&&s.node&&s.mode!=='DIAGNOSTIC')return decision('RESUME',s.node,'Retomamos la actividad pendiente, conservando las ayudas y los intentos.');
 const focused=goal.nodes.find(n=>n.id===options.focus),waiting=n=>model(n.id).dims_sufficient&&!model(n.id).delayed_confirmed,selectorDone=id=>placementSkipped(goal,id)||(goal.events||[]).some((e,i,all)=>e&&e.type==='CURRICULUM_CONTINUED'&&e.node_id===id&&i>skipRevokedAt(all,id)&&(e.source!=='POLICY_NOTICE'||!(model(id)?.dims_sufficient&&!model(id)?.delayed_confirmed))),pending=relevant(goal).find(n=>!model(n.id).sufficient&&!selectorDone(n.id)&&!(waiting(n)&&!model(n.id).delayed_ready)),dueDelayed=focused?null:relevant(goal).find(n=>waiting(n)&&model(n.id).delayed_ready&&!selectorDone(n.id));
 const committedNode=focused?null:relevant(goal).filter(n=>model(n.id).committed_misconception&&!model(n.id).sufficient&&!curriculumContinued(goal,n.id)).sort((a,b)=>model(b.id).committed_at-model(a.id).committed_at||String(a.id).localeCompare(String(b.id)))[0];
 let node=focused||committedNode||dueDelayed||pending;
 if(node&&budget.node_id===node.id&&(budget.attempts||0)>=MAX_NODE_ATTEMPTS)return decision('CONTINUE',node.id,'Esta visita ya tuvo seis intentos. Conviene continuar y recuperar lo pendiente después.');
 if(!focused){const pr=prerequisiteReviewPending(goal)[0];if(pr){const rv=(goal.reviews||[]).find(r=>r&&r.id===pr.prerequisite&&Number.isFinite(r.due)&&r.due<=now),seen=(goal.events||[]).some(e=>e&&e.node_id===pr.prerequisite&&['EVIDENCE','TEACHING_EXPOSURE'].includes(e.type));return decision(rv?'REVIEW':seen?'PREREQUISITE':'INTRODUCE',pr.prerequisite,prerequisiteReviewReason(pr))}}
 if(!focused&&(budget.reviews||0)<MAX_AUTOMATIC_REVIEWS){
  const due=reviewQueue(goal,now,{focus:options.focus||undefined}).offer.map(id=>(goal.reviews||[]).find(r=>r&&r.id===id)).find(r=>r&&model(r.id)?.review_due&&(!model(r.id).last_exposure||now-model(r.id).last_exposure>=DAY));
  if(due)return decision('REVIEW',due.id,reviewAgoReason(goal,due.id,now));
 }
 if(!node){const wait=relevant(goal).find(n=>waiting(n)&&!selectorDone(n.id));if(wait)return decision('CONTINUE',wait.id,'Este tema se confirma otro día.',null,'wait')}
 if(!node){node=relevant(goal).find(n=>model(n.id).sufficient&&!(budget.challenged||[]).includes(n.id));if(!node)return decision('CONTINUE',null,'No quedan actividades automáticas útiles ahora. Las dimensiones pendientes siguen disponibles en la ruta.')}
 // Only graph prerequisites with observed difficulty justify corrective descent.
 const dep=(node.prerequisites||[]).find(id=>model(id)?.dimensions.some(d=>d.difficulty)&&!curriculumContinued(goal,id));
 if(dep)return decision('PREREQUISITE',dep,'Un prerrequisito del grafo presenta una dificultad observada; lo reforzamos antes de esta habilidad.',model(dep).dimensions.find(d=>d.difficulty).id);
 const m=model(node.id),difficulty=m.dimensions.find(d=>d.difficulty);
 if(difficulty||model(node.id).committed_misconception)return decision('REPAIR',node.id,model(node.id).committed_misconception?'Respondiste con mucha seguridad algo incorrecto: lo revisamos antes de avanzar.':'El resultado reciente contradice la evidencia en '+difficulty.id+'. Necesitas una intervención sobre ese error.',difficulty?difficulty.id:null);
 if(m.dims_sufficient&&!m.delayed_confirmed){if(m.delayed_ready){const target=m.dimensions.find(d=>CONFIRMATION_KINDS[d.id]&&d.id!=='memory')?.id||m.dimensions[0]?.id||null;return decision('CONFIRM',node.id,'Ya resolviste este tema con evidencia suficiente; falta confirmarlo con un problema escrito otro día, sin ayuda.',target,'delayed')}return decision('CONTINUE',node.id,'Este tema se confirma otro día.',null,'wait')}
 const check=m.dimensions.find(d=>!d.sufficient&&d.independent_successes&&CONFIRMATION_KINDS[d.id]&&d.id!=='memory');
 if(check)return decision('CONFIRM',node.id,'Ya hay un acierto independiente en '+check.id+'; falta comprobarlo con otra pregunta sin repetir la explicación.',check.id);
 if(m.sufficient){const target=m.dimensions.find(d=>CONFIRMATION_KINDS[d.id]);return target&&!(budget.challenged||[]).includes(node.id)?decision('CHALLENGE',node.id,'La evidencia inicial es suficiente. Probaremos una restricción o justificación más exigente, sin atribuir transferencia.',target.id):decision('CONTINUE',node.id,'Ya existe evidencia inicial suficiente; continuamos sin repetir los fundamentos.')}
 const assisted=m.dimensions.find(d=>!d.sufficient&&d.assisted&&!d.independent_successes);
 if(assisted)return decision('SCAFFOLD',node.id,'Has respondido con apoyo en '+assisted.id+'. Pasaremos a práctica gradual antes de comprobar independencia.',assisted.id);
 const remaining=m.dimensions.filter(d=>!d.sufficient);
 if(remaining.every(d=>d.state==='DELAYED_RETRIEVAL_NEEDED'||d.id==='transfer'))return decision('CONTINUE',node.id,'Lo pendiente requiere tiempo o una evaluación de transferencia; repetir ahora no lo demostraría.');
 const seen=(goal.events||[]).some(e=>e.node_id===node.id&&['EVIDENCE','TEACHING_EXPOSURE'].includes(e.type));
 return decision(seen?'TEACH':'INTRODUCE',node.id,seen?'Todavía no hay evidencia independiente suficiente: trabajaremos una idea y un ejemplo.':'Introducimos una habilidad nueva. Puedes demostrar conocimientos previos o pedir enseñanza desde cero.',remaining[0]?.id||null)
}
function rememberDecision(goal,decision){const event={type:'TUTOR_DECISION',decision_id:newId('decision'),at:decision.inputs.now,...decision};goal.events.push(event);goal.session.tutor_decision=event;return event}
function chooseNext(goal,options={}){
 if(options.newVisit&&!topContext(goal)){goal.session.adaptive={...(goal.session.adaptive||{}),node_id:options.focus||null,attempts:0};goal.session.direct_prompts=[];goal.session.ladder={};goal.session.short_fails={};goal.session.short_offer=null;goal.session.visit_at=Date.now();goal.session.visit_close=null}
 const decision=selectTutorAction(goal,Date.now(),options),s=goal.session;
 if(decision.action==='RESUME'){if(!s.tutor_decision)rememberDecision(goal,decision);save();page='session';render();return decision}
 rememberDecision(goal,decision);
 const previous=s.adaptive||{};
 s.adaptive={...previous,policy_version:TUTOR_POLICY_VERSION,node_id:decision.node_id,attempts:previous.node_id===decision.node_id?previous.attempts||0:0,reviews:previous.reviews||0,challenged:previous.challenged||[]};
 s.node=decision.node_id;s.hints=0;s.hint_level_max=null;s.direct=null;s.stuck=null;s.target_dimension=decision.target_dimension;
 if(decision.action==='RESUME_REPAIR')s.mode='CONTEXT';
 else if(decision.action==='CONTINUE'){if(decision.purpose==='wait'){waitForDelayed(goal);return decision}continuePending(goal);return decision}
 else if(['CONFIRM','CHALLENGE'].includes(decision.action)){
  s.mode='CONFIRMATION';s.confirmation={node_id:s.node,attempts:0,question:null,target_dimension:decision.target_dimension,purpose:decision.purpose==='delayed'?'delayed':decision.action==='CHALLENGE'?'challenge':'confirmation'};
  if(decision.action==='CHALLENGE')s.adaptive.challenged=[...new Set([...s.adaptive.challenged,s.node])];
 }else if(decision.action==='REVIEW'){s.mode='REVIEW';s.adaptive.reviews+=1}
 else if(decision.action==='INTRODUCE')s.mode=goal.start_level==='cero'&&(goal.placement?.status==='declined'||goal.placement?.from_start===true)?'TEACH':'DIAGNOSTIC';
 else {s.mode=decision.action==='SCAFFOLD'?'GUIDED':'TEACH';if(['REPAIR','PREREQUISITE'].includes(decision.action))delete goal.lessons[s.node]}
 save();page='session';render();return decision
}
// Lote 2d 4: esperar la confirmación cierra el bloque de aprendizaje de hoy (no queda un «Empezar» que vuelve a decidir lo mismo)
// y el plan pasa al siguiente destino: el siguiente bloque o el cierre. Sin sesión de hoy, vuelve a Hoy con el aviso.
function waitForDelayed(goal){goal.session.node=null;goal.session.mode='DIAGNOSTIC';goal.session.target_dimension=null;dailyLearnEnd(goal,'waiting');save();if(dailyToday(goal))dailyNext(goal);else{page='dashboard';render()}note('Este tema queda por confirmar otro día.');return true}
// Lote 2f 2: al dejar un tema se limpian sus objetos de enseñanza (direct, short_offer, visit_close, stuck).
function clearTeachingFor(goal,id){const s=goal&&goal.session;if(!s||!id)return false;let changed=false;for(const k of ['direct','short_offer','visit_close','stuck'])if(s[k]&&s[k].node_id===id){s[k]=null;changed=true}return changed}
function continuePending(goal){
 if(topContext(goal))return false;
 const id=goal.session.node;if(id){goal.events.push({type:'CURRICULUM_CONTINUED',node_id:id,pending_dimensions:pendingEvidenceDimensions(goal,id).map(d=>d.id),at:Date.now(),policy_version:TUTOR_POLICY_VERSION});schedule(goal,id);clearTeachingFor(goal,id)}
 goal.session.confirmation=null;goal.session.mode='DIAGNOSTIC';goal.session.node=null;goal.session.target_dimension=null;dailyLearnEnd(goal,'left');save();if(dailyBlockEnded(goal)){dailyNext(goal);return true}page='dashboard';render();return true
}
function tutorExplanation(box,goal){const d=goal.session.tutor_decision;if(!d||d.node_id!==goal.session.node)return;box.append(E('p','Ahora te conviene: '+({CONFIRM:'comprobar',CHALLENGE:'un desafío',REVIEW:'recuperar lo aprendido',REPAIR:'reparar un error',PREREQUISITE:'reforzar un prerrequisito',SCAFFOLD:'practicar con apoyo gradual',TEACH:'aprender con un ejemplo',INTRODUCE:'explorar una habilidad',RESUME_REPAIR:'retomar la reparación',GUIDED:'practicar con apoyo',INDEPENDENT:'intentar sin ayuda',INTEGRATE:'integrar lo aprendido'}[d.action]||'continuar')+(d.target_dimension?' · '+humanLabel(d.target_dimension):'')),X('p','Por qué: '+humanReason(d.reason)),E('small',d.after))}

function pendingActivityDimension(goal,id){let c=coverageOf(goal,id);return (c.dimensions||[]).find(d=>d.required!==false&&Object.values(TARGETED_ACTIVITY_FAMILIES).some(values=>values.includes(d.id))&&!sufficient(d))?.id||null}
function pendingReviewDimension(goal,id){let c=coverageOf(goal,id);return (c.dimensions||[]).find(d=>d.required!==false&&Object.prototype.hasOwnProperty.call(REVIEW_ACTIVITY_KINDS,d.id)&&!sufficient(d))?.id||null}
function pendingReview(goal,id){return (goal.reviews||[]).find(r=>r&&r.id===id&&r.origin_attempt_id&&r.target_dimension&&Object.prototype.hasOwnProperty.call(REVIEW_ACTIVITY_KINDS,r.target_dimension)&&!sufficient((coverageOf(goal,id).dimensions||[]).find(d=>d.id===r.target_dimension)||{id:r.target_dimension,evidence:[]}))||null}
function hasPendingReview(goal,id){return Boolean(pendingReview(goal,id))}
function relevant(goal){let nodes=goal.nodes,byId=Object.fromEntries(nodes.map(n=>[n.id,n]));let out=[];let open=new Set(nodes.map(n=>n.id));while(open.size){let ready=nodes.filter(n=>open.has(n.id)&&n.prerequisites.every(d=>!open.has(d)||!byId[d]));if(!ready.length)break;ready.sort((a,b)=>a.level-b.level);for(let n of ready){out.push(n);open.delete(n.id)}}return out}
function nextNode(goal){return relevant(goal).find(n=>!readyToAdvance(goal,n.id)&&!hasPendingReview(goal,n.id))||null}
function masteredCount(goal){return goal.nodes.filter(n=>verified(goal,n.id)).length}
function nextLearningAction(goal){let s=goal.session;if(s.mode==='TEACH')return 'EXPLAIN';if(s.mode==='COMPREHENSION')return 'CHECK';if(s.mode==='GUIDED')return 'GUIDED_PRACTICE';if(s.mode==='INDEPENDENT')return 'INDEPENDENT_PRACTICE';if(s.mode==='INTEGRATE')return 'INTEGRATE_WITH_GOAL';if(s.mode==='CONFIRMATION')return 'INDEPENDENT_EVIDENCE';if(s.mode==='REVIEW')return 'SPACED_REVIEW';return 'PROBE_PREREQUISITE'}
function prerequisite(goal,id,visited=new Set()){if(visited.has(id))return null;visited.add(id);let n=goal.nodes.find(n=>n.id===id);if(!n)return null;for(let dep of n.prerequisites){let prior=prerequisite(goal,dep,visited);if(prior)return prior;if(!readyToAdvance(goal,dep))return dep}return null}
function progressDiscrepancy(goal,id){let learner=goal?.learner?.[id]||{},progress=deriveCoverage((Array.isArray(goal?.coverage)?goal.coverage:[]).find(x=>x&&x.id===id)||{},{events:goal?.events||[]}),level=Number.isFinite(learner.level)?learner.level:0;return {node_id:id,legacy_level:level,derived_status:progress.status,inconsistent:(level>0&&progress.status==='UNKNOWN')||(level<3&&progress.mastered)}}
function derivedStartMode(goal,id){let c=(Array.isArray(goal.coverage)?goal.coverage:[]).find(x=>x&&x.id===id),progress=deriveCoverage(c||{},{events:goal.events||[]});if(progress.mastered)return 'DIAGNOSTIC';let conceptual=progress.dimensions.find(x=>x.id==='conceptual'),direct=progress.dimensions.find(x=>x.id==='direct_application'||x.id==='procedure');if(conceptual?.mastered&&direct&&!direct.mastered)return 'GUIDED';if(conceptual?.mastered)return 'COMPREHENSION';return 'TEACH'}
function startTeach(goal,id){let s=goal.session,dep=prerequisite(goal,id);if(dep&&dep!==id){if(!s.stack.includes(id))s.stack.push(id);id=dep}let discrepancy=progressDiscrepancy(goal,id),mode=derivedStartMode(goal,id);s.node=id;s.mode=mode;rememberDecision(goal,{...selectTutorAction(goal,Date.now(),{focus:id,reselect:true}),action:'TEACH',node_id:id,reason:'Necesitas una explicación y un ejemplo adaptados a los intentos registrados antes de seguir practicando.'});s.stage='teach';s.tries=0;s.target_dimension=pendingActivityDimension(goal,id);if(discrepancy.inconsistent){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'PROGRESS_DISCREPANCY',at:Date.now(),...discrepancy})}save();page=mode==='DIAGNOSTIC'?'dashboard':'session';render()}
function nextAfterLesson(goal,currentId=null){let s=goal.session;if(currentId&&hasPendingReview(goal,currentId)){s.mode='DIAGNOSTIC';s.node=null;s.tries=0;s.target_dimension=null;s.pending_review_node=currentId;page='dashboard';save();render();return}let prev=s.stack.pop();s.node=null;s.tries=0;s.target_dimension=null;if(prev&&!settled(goal,prev)){startTeach(goal,prev);return}s.mode='DIAGNOSTIC';save();render()}
function lessonRequest(goal,node){let s=goal.session||{},parent=s.stack?.[s.stack.length-1],p=goal.nodes.find(x=>x.id===parent),target=Object.values(TARGETED_ACTIVITY_FAMILIES).some(values=>values.includes(s.target_dimension))?s.target_dimension:pendingActivityDimension(goal,node.id);return {profile_id:goal.profile_id||activeProfile?.profile_id||null,goal_id:goal.id,node_id:node.id,goal:goal.goal,name:node.name,outcome:node.outcome||'',parent:p?.name||goal.goal,target_dimension:target||null,difficulty_band:practiceBand(goal,node.id,'lesson').band}}
function schedule(goal,id,originEvent=null,targetDimension=null){goal.reviews=Array.isArray(goal.reviews)?goal.reviews:[];if(goal.reviews.some(x=>x&&x.id===id))return goal.reviews.find(x=>x.id===id);let at=originEvent&&finitePastTimestamp(originEvent.timestamp)?originEvent.timestamp:now(),target=Object.prototype.hasOwnProperty.call(REVIEW_ACTIVITY_KINDS,targetDimension)?targetDimension:null;let review={id,due:at+DAY,step:0,question:null,history:[],origin_attempt_id:originEvent?.attempt_id||null,origin_at:finitePastTimestamp(originEvent?.timestamp,at)?originEvent.timestamp:null,last_exposure_at:finitePastTimestamp(originEvent?.timestamp,at)?originEvent.timestamp:null,scheduled_at:now(),presented_at:null,answered_at:null,target_dimension:target,temporal_policy_version:TEMPORAL_POLICY_VERSION,exposure_before_response:false};goal.reviews.push(review);save();return review}
function startBrief(goal){goal.reviews=Array.isArray(goal.reviews)?goal.reviews:[];let q=reviewQueue(goal,now()),first=q.today[0]||q.ordered[0],due=first&&goal.reviews.find(r=>r.id===first),node=due&&goal.nodes.find(n=>n.id===due.id);goal.session.brief_mode=true;if(due&&node){goal.session.mode='REVIEW';goal.session.node=node.id;goal.session.brief_reason='Hay un repaso vencido; lo priorizamos por su efecto en la retención.';save();page='session';render()}else{node=nextNode(goal);if(!node){goal.session.brief_mode=false;note('No hay una actividad pendiente para la sesión breve.');return}goal.session.brief_reason='Elegimos la siguiente habilidad pendiente de la ruta.';startTeach(goal,node.id)}}
function pauseBrief(goal){goal.session.brief_mode=false;goal.session.brief_paused_at=Date.now();save();page='dashboard';render()}
function normalizeCriterionActivity(raw){
 if(!raw||raw.schema_version!==CRITERION_ASSESSMENT_VERSION||raw.type!=='multiple_choice_explanation'||raw.phase!=='INDEPENDENT')throw policyError('INVALID_CRITERION_ACTIVITY','La actividad de criterios es incompatible.');
 let options=Array.isArray(raw.options)?raw.options:[],ids=new Set();if(options.length<2||options.length>6)throw policyError('INVALID_CRITERION_ACTIVITY','La actividad debe tener entre dos y seis opciones.');options=options.map(option=>{let id=String(option?.id||'').trim(),text=String(option?.text||'').trim();if(!id||!text||ids.has(id))throw policyError('INVALID_CRITERION_ACTIVITY','Las opciones deben tener IDs únicos y texto.');ids.add(id);return {id,text}});
 let criteria=Array.isArray(raw.criteria)?raw.criteria:[];if(!criteria.length||!criteria.some(x=>x?.criterion_id==='option_choice'&&x.observable_dimension==='recognition')||!criteria.some(x=>x?.criterion_id==='explanation'&&x.observable_dimension==='conceptual'))throw policyError('INVALID_CRITERION_ACTIVITY','La rúbrica debe separar elección y explicación.');
 return {schema_version:CRITERION_ASSESSMENT_VERSION,activity_id:String(raw.activity_id||''),type:raw.type,phase:raw.phase,prompt:String(raw.prompt||''),options,criteria:criteria.map(x=>({criterion_id:String(x.criterion_id),observable_dimension:String(x.observable_dimension),required:x.required===true,description:String(x.description||'')})),required_criteria:Array.isArray(raw.required_criteria)?raw.required_criteria.map(String):[],help:{enabled:raw.help?.enabled===true,critical:raw.help?.critical===true},variant:String(raw.variant||''),context:String(raw.context||'')}
}
async function requestCriterionActivity(goal){
 if(topContext(goal)||(goal?.pending_repair_diagnosis?.status!=='POSTPONED'&&pendingRepairDiagnosisCurrent(goal,goal.pending_repair_diagnosis)))throw policyError('ACTIVE_REPAIR_CONTEXT','Termina, pausa o pospone la reparación pendiente antes de iniciar otra actividad.');
 if(goal?.criterion_draft&&['DRAFT','EVALUATING','EVALUATION_PENDING'].includes(goal.criterion_draft.status))throw policyError('CRITERION_DRAFT_PENDING','Hay una actividad de criterios pendiente; continúa esa actividad antes de iniciar otra.');
 let node=(goal.nodes||[]).find(x=>x.id===goal.session?.node)||relevant(goal)[0];if(!node)throw policyError('NO_CRITERION_NODE','No hay una habilidad disponible para practicar.');
 let activity=await api('/api/criteria/activity',{goal:goal.goal,concept:node.name,goal_id:goal.id,node_id:node.id});criterionActivityState={activity,node_id:node.id,profile_id:activeProfile?.profile_id,goal_id:goal.id,request_id:newId('criterion-request'),help_used:0,hint_level_max:null,submitted:false,assessment:null};goal.criterion_draft={schema_version:CRITERION_ASSESSMENT_VERSION,profile_id:activeProfile?.profile_id,goal_id:goal.id,node_id:node.id,activity_id:activity.activity_id,activity,selected_option_id:'',explanation:'',help_used:0,hint_level_max:null,status:'DRAFT',attempt_id:null,assessment:null};goal.session.mode='CRITERIA';goal.session.node=node.id;save();page='criteria';render();return criterionActivityState
}
function resumeCriterionActivity(goal){let draft=goal?.criterion_draft;if(!draft?.activity||draft.goal_id!==goal.id||draft.profile_id!==activeProfile?.profile_id)return false;if(draft.status==='EVALUATING')draft.status='EVALUATION_PENDING';criterionActivityState={activity:draft.activity,node_id:draft.node_id,profile_id:draft.profile_id,goal_id:draft.goal_id,request_id:newId('criterion-resume'),help_used:draft.help_used||0,hint_level_max:normalizeHintLevel(draft.hint_level_max),hint_text:String(draft.hint_text||'').slice(0,400),submitted:draft.status==='EVALUATED',assessment:draft.assessment||null};page='criteria';render();return true}
let criterionDraftTimer=null;
function saveCriterionDraft(goal,activityState,controls,status='DRAFT'){if(!goal||!activityState)return;goal.criterion_draft={...(goal.criterion_draft||{}),schema_version:CRITERION_ASSESSMENT_VERSION,profile_id:activeProfile?.profile_id,goal_id:goal.id,node_id:activityState.node_id,activity_id:activityState.activity.activity_id,activity:activityState.activity,selected_option_id:controls?.selected_option_id||goal.criterion_draft?.selected_option_id||'',explanation:controls?.explanation!==undefined?controls.explanation:(goal.criterion_draft?.explanation||''),help_used:Number(activityState.help_used)||0,hint_level_max:normalizeHintLevel(activityState.hint_level_max),hint_text:String(activityState.hint_text||goal.criterion_draft?.hint_text||'').slice(0,400),status,attempt_id:goal.criterion_draft?.attempt_id||null,assessment:activityState.assessment||goal.criterion_draft?.assessment||null};if(criterionDraftTimer)clearTimeout(criterionDraftTimer);criterionDraftTimer=setTimeout(()=>save(),500)}
function criterionQuestion(goal,assessment){let act=[goal?.criterion_draft?.activity,criterionActivityState?.activity].find(a=>a&&a.activity_id===assessment.activity_id);return act&&act.prompt?{prompt:String(act.prompt).slice(0,800),activity_id:act.activity_id}:null}
function recordCriterionAssessment(goal,nodeId,answer,assessment){
 if(!goal||!assessment||assessment.schema_version!==CRITERION_ASSESSMENT_VERSION||!assessment.attempt_id)return false;
 goal.criterion_assessments=Array.isArray(goal.criterion_assessments)?goal.criterion_assessments:[];if(goal.criterion_assessments.some(x=>x.attempt_id===assessment.attempt_id))return false;
 let existing=(goal.events||[]).find(x=>x?.type==='EVIDENCE'&&x.attempt_id===assessment.attempt_id);if(existing)return false;
 let observed=(assessment.criteria||[]).filter(x=>x.status==='SATISFIED').map(x=>x.observable_dimension).filter((x,i,a)=>x&&a.indexOf(x)===i),event={type:'EVIDENCE',attempt_id:assessment.attempt_id,evidence_id:newId('evidence'),activity_id:assessment.activity_id,node_id:nodeId,phase:'INDEPENDENT',answer:String(answer?.explanation||''),selected_option_id:String(answer?.selected_option_id||''),result:assessment.overall,status:assessment.overall,help_used:Math.max(0,Number(assessment.help_used)||0,normalizeHintLevel(assessment.hint_level_max)===null?0:1),hint_level_max:normalizeHintLevel(assessment.hint_level_max),hint_ladder_version:HINT_LADDER_VERSION,is_independent:assessment.independent===true&&Number(assessment.help_used||0)===0&&normalizeHintLevel(assessment.hint_level_max)===null,observed_dimensions:observed,evidence_scope:'node',criterion_assessment:assessment,question:criterionQuestion(goal,assessment),timestamp:Date.now(),counts_as_learning_failure:['PARTIAL','MISCONCEPTION','INCORRECT'].includes(assessment.overall)};
 goal.criterion_assessments.push(assessment);goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push(event);if(observed.length)updateCoverage(goal,nodeId,event);save();return true
}
function criterionView(){
 let goal=g();if(goal&&!criterionActivityState?.activity&&goal.criterion_draft?.activity)resumeCriterionActivity(goal);if(!goal||!criterionActivityState?.activity){page='dashboard';render();return}
 app.replaceChildren();nav();let box=block('Práctica: elección y explicación','activity-panel'),activity=criterionActivityState.activity,draft=goal.criterion_draft||{},skill=(goal.nodes||[]).find(x=>x.id===criterionActivityState.node_id)?.name||criterionActivityState.node_id,kicker=E('p','Actividad principal · '+humanLabel(activity.phase)),grid=E('div'),primary=E('div'),aside=E('aside');kicker.className='activity-kicker';grid.className='criterion-grid';aside.className='criterion-aside';box.prepend?.(kicker);primary.append(E('p','Habilidad: '+skill));aside.append(E('h3','Cómo se evalúa'),E('p','La opción se corrige con una clave validada. Tu explicación se juzga por separado y conserva su procedencia.'),E('p','Acertar una opción no demuestra producción libre. Si un criterio no puede evaluarse, queda como «sin evaluar», no como incorrecto.'));
 if(criterionActivityState.assessment){let assessment=criterionActivityState.assessment;primary.append(E('h3','Resultado por criterio'));for(let criterion of assessment.criteria||[]){let card=E('article'),status=String(criterion.status||'NOT_EVALUATED'),method=String(criterion.evaluation_method||criterion.method||'sin método declarado');card.className='criterion-card '+status.toLowerCase().replaceAll('_','-');card.append(E('strong',`${humanLabel(criterion.criterion_id)} · ${humanLabel(status)}`),E('p',criterion.observation||'Sin observación adicional.'),E('small',`Dimensión: ${criterion.observable_dimension?humanLabel(criterion.observable_dimension):'no declarada'} · Método: ${humanLabel(method)}`));primary.append(card);if(status==='NOT_EVALUATED'){let note=E('p','Este criterio quedó sin evaluar y no produjo evidencia positiva.');note.className='feedback-note';primary.append(note)}}let overall=E('p','Resultado global: '+humanLabel(assessment.overall));overall.className='status-pill '+(assessment.overall==='CORRECT'?'good':assessment.overall==='UNKNOWN'?'warn':'bad');primary.append(overall,B('Volver a la ruta',()=>{page='dashboard';render()},true));grid.append(primary,aside);box.append(grid);return}
 if(draft.status==='UNAVAILABLE'){primary.append(E('p','Esta actividad no conserva su contrato privado después de restaurarse. La respuesta se mantiene, pero no se creó evidencia.'),B('Solicitar una actividad nueva',()=>task('Preparando actividad…',()=>requestCriterionActivity(goal))),B('Volver a la ruta',()=>{page='dashboard';render()},true));grid.append(primary,aside);box.append(grid);return}
 let draftState=E('span',draft.status==='EVALUATION_PENDING'?'Evaluación pendiente de recuperación':draft.status==='EVALUATING'?'Evaluando respuesta':'Borrador guardable');draftState.className='status-pill '+(draft.status==='EVALUATION_PENDING'?'warn':'');primary.append(draftState,X('h3',activity.prompt));let options=E('div');options.className='criterion-options';for(let option of activity.options){let label=E('label'),input=document.createElement('input');label.className='criterion-option';input.type='radio';input.name='criterion-option';input.value=option.id;if(option.id===draft.selected_option_id)input.checked=true;input.onchange=()=>saveCriterionDraft(goal,criterionActivityState,{selected_option_id:input.value,explanation:explanation.value},'DRAFT');label.append(input,X('span',option.text));options.append(label)}primary.append(options);let explanationLabel=E('label','Explica tu decisión'),explanation=E('textarea');explanationLabel.setAttribute?.('for','criterion-explanation');explanation.id='criterion-explanation';explanation.placeholder='Describe el principio o razonamiento que justifica tu elección.';explanation.value=draft.explanation||'';explanation.oninput=()=>saveCriterionDraft(goal,criterionActivityState,{selected_option_id:Array.from(options.querySelectorAll('input')).find(x=>x.checked)?.value||'',explanation:explanation.value},'DRAFT');primary.append(explanationLabel,explanation);let feedback=E('div');if(criterionActivityState.help_used>0){let helped=E('p','Ayuda usada: esta respuesta no podrá acreditar independencia.');helped.className='feedback-note';feedback.append(helped);if(criterionActivityState.hint_text){let shown=X('p',criterionActivityState.hint_text);shown.className='feedback-note';feedback.append(shown)}}let hint=B('Necesito una pista',()=>{{criterionActivityState.help_used+=1;criterionActivityState.hint_level_max=maxHintLevel(criterionActivityState.hint_level_max,HINT_LEVELS.CRITERION_PRINCIPLE);saveCriterionDraft(goal,criterionActivityState,{selected_option_id:Array.from(options.querySelectorAll('input')).find(x=>x.checked)?.value||'',explanation:explanation.value},'DRAFT');criterionActivityState.hint_text=activity.help?.critical?'Pista: identifica qué principio hace que una opción sea válida, sin revelar la respuesta. Esta ayuda queda registrada.':'Pista: relee el enunciado y pregúntate qué idea o criterio distingue la opción válida de las demás antes de elegir. Esta ayuda queda registrada.';let used=E('p','Ayuda usada: esta respuesta no podrá acreditar independencia.'),helped=X('p',criterionActivityState.hint_text);used.className='feedback-note';helped.className='feedback-note';feedback.replaceChildren(used,helped);if(goal.criterion_draft){goal.criterion_draft.hint_text=criterionActivityState.hint_text;save()}}},true);let submit=B('Evaluar respuesta',answerTap('Evaluando por criterio…',async()=>{const at=screenKey();if(criterionActivityState.submitted)return;let selected=Array.from(options.querySelectorAll('input')).find(x=>x.checked)?.value||'';if(!selected||!explanation.value.trim())throw policyError('INCOMPLETE_CRITERION_RESPONSE','Selecciona una opción y explica tu decisión.');let requestState=criterionActivityState,requestId=requestState.request_id,attemptId=goal.criterion_draft?.attempt_id||newId('attempt');let currentRequest=()=>activeProfile?.profile_id===requestState.profile_id&&g()===goal&&criterionActivityState===requestState&&requestState.request_id===requestId&&goal.criterion_draft?.activity_id===activity.activity_id&&goal.criterion_draft?.attempt_id===attemptId;criterionActivityState.submitted=true;submit.disabled=true;saveCriterionDraft(goal,criterionActivityState,{selected_option_id:selected,explanation:explanation.value.trim()},'EVALUATING');goal.criterion_draft.attempt_id=attemptId;if(criterionDraftTimer){clearTimeout(criterionDraftTimer);criterionDraftTimer=null}let result;try{if(!await save())throw Error('El intento no está confirmado en disco; conserva la respuesta y reintenta el guardado.');if(!currentRequest())return;result=await api('/api/criteria/evaluate',{profile_id:criterionActivityState.profile_id,goal_id:criterionActivityState.goal_id,activity_id:activity.activity_id,selected_option_id:selected,explanation:explanation.value.trim(),criterion_description:activity.criteria.find(x=>x.criterion_id==='explanation')?.description||'',help_used:criterionActivityState.help_used,hint_level_max:criterionActivityState.hint_level_max,attempt_id:attemptId})}catch(error){if(!currentRequest())return;criterionActivityState.submitted=false;submit.disabled=false;let unavailable=String(error?.message||'').includes('CRITERION_ACTIVITY_UNAVAILABLE');saveCriterionDraft(goal,criterionActivityState,{selected_option_id:selected,explanation:explanation.value.trim()},unavailable?'UNAVAILABLE':'EVALUATION_PENDING');throw error}if(!currentRequest())return;recordCriterionAssessment(goal,criterionActivityState.node_id,{selected_option_id:selected,explanation:explanation.value.trim()},{...result});criterionActivityState.assessment=result;goal.criterion_draft.status='EVALUATED';goal.criterion_draft.attempt_id=attemptId;goal.criterion_draft.assessment=result;save();renderAt(at)}));let actions=E('div');actions.className='action-row';actions.append(submit,hint,B('Volver a la ruta',()=>{page='dashboard';render()},true));primary.append(actions,feedback);grid.append(primary,aside);box.append(grid)
}
function pendingRepairDiagnosisPanel(box,goal){let pending=goal.pending_repair_diagnosis;if(!pending)return false;let message=pending.status==='POSTPONED'?'La preparación de la reparación está pausada.':pending.status==='ERROR'?'No se pudo preparar el diagnóstico de reparación.':'El diagnóstico de reparación está pendiente.';box.append(E('h3','Reparación pendiente'),E('p',message),E('p','Tu respuesta y su evaluación ya están conservadas; reintentar no vuelve a enviarla como un intento nuevo.'));if(pending.error)box.append(E('p',pending.error));if(pending.persistence_confirmed!==true)box.append(E('p','Este estado no está confirmado en disco y podría cambiar después de recargar.'));box.append(B('Reintentar diagnóstico',()=>task('Reintentando solo el diagnóstico…',async()=>{const at=screenKey();try{let outcome=await retryRepairDiagnosis(goal);if(outcome?.episode)renderAt(at)}catch(error){renderAt(at);throw error}})),B('Seguir con la sesión',()=>task('Siguiendo con la sesión…',async()=>{let stored=await postponeRepairDiagnosis(goal);if(!stored)throw Error(goal.pending_repair_diagnosis?.error||'No se pudo guardar la pausa.');dailyTurn(goal,()=>continuePending(goal));render()}),true),B('Posponer',()=>task('Pausando la reparación…',async()=>{let stored=await postponeRepairDiagnosis(goal);page='dashboard';render();if(!stored)throw Error(goal.pending_repair_diagnosis?.error||'No se pudo guardar la pausa.')}),true));return true}
function evidenceMapSnapshot(goal={}){
 const seen=new Set(),warnings=[],nodes=(Array.isArray(goal.nodes)?goal.nodes:[]).filter(node=>{if(!node||!node.id||seen.has(node.id)){warnings.push('Hay nodos sin identidad única; no se dibujan.');return false}seen.add(node.id);return true}).map(node=>{
  const coverage=(goal.coverage||[]).find(item=>item.id===node.id),progress=deriveCoverage(coverage||{},{events:goal.events||[]});
  return {id:node.id,name:String(node.name||node.id),outcome:String(node.outcome||''),prerequisites:[...new Set(Array.isArray(node.prerequisites)?node.prerequisites:[])],current:goal.session?.node===node.id,has_contract:Boolean(coverage?.dimensions?.length),status:progress.status,dimensions:progress.dimensions.map(d=>{
   const source=coverage.dimensions.find(item=>item.id===d.id);
   return {...d,independent_attempt_ids:independentSuccesses(source).map(event=>event.attempt_id)}
  }),attempts:(Array.isArray(goal.events)?goal.events:[]).filter(event=>event.type==='EVIDENCE'&&event.node_id===node.id).map(event=>({attempt_id:event.attempt_id||null,result:resultStatus(event.result??event.status),phase:event.phase||'UNKNOWN',help_used:Number(event.help_used??event.help??0)||0,scope:event.evidence_scope||'legacy',observed_dimensions:[...(Array.isArray(event.observed_dimensions)?event.observed_dimensions:[])]}))}
 });
 const edges=[];for(const node of nodes)for(const dep of node.prerequisites){if(seen.has(dep)&&dep!==node.id)edges.push({from:dep,to:node.id});else warnings.push('Hay un prerrequisito inválido en '+node.name+'.')}
 const depth=new Map(),visiting=new Set(),byId=new Map(nodes.map(node=>[node.id,node]));let cycle=false;
 function level(id){if(depth.has(id))return depth.get(id);if(visiting.has(id)){cycle=true;return 0}visiting.add(id);let result=0;for(const dep of byId.get(id).prerequisites)if(seen.has(dep)&&dep!==id)result=Math.max(result,level(dep)+1);visiting.delete(id);depth.set(id,result);return result}
 for(const node of nodes)level(node.id);
 if(cycle)warnings.push('El mapa contiene un ciclo; se muestra una lista sin inferir una ruta.');
 const rows=new Map();nodes.forEach((node,index)=>{node.column=cycle?0:depth.get(node.id);node.row=cycle?index:(rows.get(node.column)||0);rows.set(node.column,node.row+1)});
 return {nodes,edges:cycle?[]:edges,warnings:[...new Set(warnings)],policy_version:EVIDENCE_POLICY_VERSION}
}
function evidenceMapLabel(node){return !node.has_contract?'Sin contrato de evidencia':node.status==='MASTERED'?'Evidencia inicial suficiente':node.status==='UNKNOWN'?'Sin evidencia suficiente':node.status==='LEARNING'?'Dificultad registrada':'Evidencia parcial'}
function evidenceNetworkLayout(snapshot,width=1000,height=560){let columns=new Map();for(const node of snapshot.nodes){let column=Number.isFinite(node.column)?node.column:0;if(!columns.has(column))columns.set(column,[]);columns.get(column).push(node)}let ordered=[...columns.keys()].sort((a,b)=>a-b),maxColumn=Math.max(1,...ordered),positions=new Map();for(const column of ordered){let layer=columns.get(column),x=100+(width-200)*(column/maxColumn);layer.forEach((node,index)=>{let y=layer.length===1?height/2:82+(height-164)*(index/(layer.length-1));positions.set(node.id,{x,y})})}return {width,height,nodes:snapshot.nodes.map(node=>({...node,...positions.get(node.id)})),edges:snapshot.edges.map(edge=>({...edge,from_point:positions.get(edge.from),to_point:positions.get(edge.to)})).filter(edge=>edge.from_point&&edge.to_point)}}
function renderEvidenceMap(box,goal){
 const snapshot=evidenceMapSnapshot(goal),detail=E('aside'),controls=E('div'),intro=E('p','Explora cómo se conectan las habilidades de esta meta. Las líneas representan prerrequisitos registrados, no dominio ni similitud inferida.');box.className+=' map-panel';intro.className='map-intro';box.append(intro);
 for(const warning of snapshot.warnings){let warning=E('p',warning);warning.className='map-warning';box.append(warning)}
 if(!snapshot.nodes.length){box.append(E('p','Todavía no hay habilidades en este mapa.'));return snapshot}
 const colors={MASTERED:'#8ee0b4',PARTIALLY_UNDERSTOOD:'#ffd38a',LEARNING:'#ff9b9b',UNKNOWN:'#8fa5b7'},buttons=new Map(),nodeViews=new Map();let drawing=null;
 function select(node){
  for(const [id,button] of buttons)button.ariaPressed=String(id===node.id);
  for(const [id,view] of nodeViews){let muted=view.getAttribute?.('class')?.includes('is-muted');view.setAttribute?.('class','network-node'+(muted?' is-muted':'')+(id===node.id?' is-selected':''))}
   let status=E('p',evidenceMapLabel(node)+(node.current?' · Habilidad de la sesión actual.':''));status.className='detail-status';detail.replaceChildren(E('span','Detalle de habilidad'),X('h3',node.name),X('p',node.outcome),status);if(closureAvailable(goal,node.id)&&!awaitingDelayed(goal,node.id))detail.append(B('Ideas clave del tema',()=>openTopicClosure(goal,node.id,'map','dashboard'),true));
  detail.append(X('p','Prerrequisitos: '+(node.prerequisites.map(id=>snapshot.nodes.find(n=>n.id===id)?.name||id).join(', ')||'ninguno registrado')+'.'));
  if(!node.has_contract)detail.append(E('p','No se inventa cobertura para los datos antiguos que no conservan un contrato.'));
   for(const dim of node.dimensions){let row=E('div');row.className='network-dim';row.append(X('strong',humanLabel(dim.name||dim.id)),E('p',`${dim.required?'Requerida':'Opcional'} · ${dim.mastered?'suficiente según la política vigente':'pendiente'} · ${dim.independent_attempt_ids.length} comprobaciones independientes admisibles.`));if(dim.independent_attempt_ids.length)row.append(E('small','Intentos: '+dim.independent_attempt_ids.join(', ')));detail.append(row)}
  detail.append(E('p','La suficiencia no certifica expertise. Leer este mapa no aporta evidencia.'));
  if(node.attempts.length){let history=E('details');history.append(E('summary',`Registros de la habilidad (${node.attempts.length})`));for(const event of node.attempts)history.append(E('p',`${event.attempt_id||'Sin ID'} · ${event.phase} · ${event.result} · ayudas: ${event.help_used} · alcance: ${event.scope} · dimensiones: ${event.observed_dimensions.map(humanLabel).join(', ')||'ninguna declarada'}.`));detail.append(history)}else detail.append(E('p','No hay intentos registrados para esta habilidad.'));
  let connections=goalRelationsForNode(goal.id,node.id);if(connections.length){detail.append(E('h3','Conexiones con otras metas'));for(let relation of connections){let outgoing=relation.source.goal_id===goal.id&&relation.source.node_id===node.id,other=outgoing?relation.target:relation.source,row=E('div');row.className='network-dim';row.append(E('strong',`${goalRelationLabel(relation.type)} · ${goalRelationLabel(relation.status)}`),X('p',relation.explanation),X('small',`${outgoing?'Hacia':'Desde'} ${relationEndpointLabel(other)} · procedencia: ${relation.provenance?.label||relation.provenance?.source||'no disponible'}`));if(relation.endpoint_status!=='missing')row.append(B('Explorar meta relacionada',()=>openGoalMap(other.goal_id),true));else row.append(E('p','El extremo relacionado no está disponible; no se reasigna por nombre ni por ID local.'));detail.append(row)}}
 }
 // Native SVG is sufficient for the small, real curriculum graph and avoids a runtime dependency.
 let workspace=E('div'),main=E('div'),toolbar=E('div'),viewport=E('div'),search=E('input'),searchState=E('span'),legend=E('div'),list=E('details'),listGrid=E('div');workspace.className='network-workspace';main.className='network-main';toolbar.className='network-toolbar';viewport.className='network-viewport';detail.className='network-details';detail.ariaLive='polite';search.type='search';search.placeholder='Buscar habilidad';search.setAttribute?.('aria-label','Buscar habilidad en el mapa');searchState.className='network-search-state';list.className='network-list';listGrid.className='network-list-grid';list.append(E('summary','Alternativa de lista accesible'),listGrid);
 if(typeof document.createElementNS==='function'&&snapshot.nodes.length<=40){
  const svg=(tag,attributes={})=>{const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value] of Object.entries(attributes))el.setAttribute(key,String(value));return el},layout=evidenceNetworkLayout(snapshot),scene=svg('g'),defs=svg('defs'),marker=svg('marker',{id:'ruta-arrow',viewBox:'0 0 10 10',refX:8,refY:5,markerWidth:6,markerHeight:6,orient:'auto-start-reverse'}),arrow=svg('path',{d:'M 0 0 L 10 5 L 0 10 z',fill:'#627d8f'});marker.append(arrow);defs.append(marker);drawing=svg('svg',{viewBox:`0 0 ${layout.width} ${layout.height}`,role:'img','aria-label':'Red de prerrequisitos. También está disponible como lista.',class:'network-canvas'});drawing.append(defs,scene);
  for(const edge of layout.edges){let x1=edge.from_point.x+46,x2=edge.to_point.x-46,y1=edge.from_point.y,y2=edge.to_point.y,curve=Math.max(55,(x2-x1)*.44);scene.append(svg('path',{d:`M ${x1} ${y1} C ${x1+curve} ${y1}, ${x2-curve} ${y2}, ${x2} ${y2}`,class:'network-edge','marker-end':'url(#ruta-arrow)','data-relation':'prerequisite'}))}
  for(const node of layout.nodes){let group=svg('g',{class:'network-node',transform:`translate(${node.x} ${node.y})`,tabindex:0,role:'button','aria-label':texStrip(String(node.name||'')).replace(/[{}$]/g,'')+', '+evidenceMapLabel(node),'data-node-id':node.id}),title=svg('title'),halo=svg('circle',{class:'node-halo',r:48,fill:colors[node.status]||colors.UNKNOWN}),core=svg('circle',{class:'node-core',r:34,fill:'#0b1d2a',stroke:colors[node.status]||colors.UNKNOWN,'stroke-width':2}),name=svg('text',{x:0,y:58,fill:'#eaf3f7','font-size':12,'text-anchor':'middle'}),badge=svg('text',{x:0,y:5,fill:colors[node.status]||colors.UNKNOWN,'font-size':16,'font-weight':750,'text-anchor':'middle'});title.textContent=node.name+' · '+evidenceMapLabel(node);name.textContent=node.name.length>27?node.name.slice(0,26)+'…':node.name;badge.textContent=node.status==='MASTERED'?'✓':node.status==='UNKNOWN'?'○':'→';group.onclick=()=>select(node);group.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault?.();select(node)}};group.append(title,halo,core,badge,name);nodeViews.set(node.id,group);scene.append(group)}
  let transform={x:0,y:0,scale:1},drag=null,botonesZoom=null;const update=()=>{scene.setAttribute('transform',`translate(${transform.x} ${transform.y}) scale(${transform.scale})`);if(botonesZoom){let [alejar,acercar,centrar]=botonesZoom;alejar.disabled=transform.scale<=.55;acercar.disabled=transform.scale>=2.2;centrar.disabled=transform.x===0&&transform.y===0&&transform.scale===1}},zoom=delta=>{transform.scale=Math.max(.55,Math.min(2.2,transform.scale+delta));update()},reset=()=>{transform={x:0,y:0,scale:1};update()};drawing.onwheel=event=>{event.preventDefault?.();zoom(event.deltaY<0?.12:-.12)};viewport.onpointerdown=event=>{drag={x:event.clientX,y:event.clientY,originX:transform.x,originY:transform.y};viewport.className='network-viewport is-panning';viewport.setPointerCapture?.(event.pointerId)};viewport.onpointermove=event=>{if(!drag)return;transform.x=drag.originX+(event.clientX-drag.x);transform.y=drag.originY+(event.clientY-drag.y);update()};viewport.onpointerup=event=>{drag=null;viewport.className='network-viewport';viewport.releasePointerCapture?.(event.pointerId)};viewport.append(drawing);let bAlejar=B('−',()=>zoom(-.16),true),bAcercar=B('+',()=>zoom(.16),true),bCentrar=B('Centrar',reset,true);botonesZoom=[bAlejar,bAcercar,bCentrar];update();toolbar.append(search,bAlejar,bAcercar,bCentrar,searchState);main.append(toolbar,viewport)
 }else{search.disabled=true;searchState.textContent='Vista de lista para mapas amplios';main.append(toolbar,E('p','Este mapa amplio se muestra como lista para conservar su legibilidad.'))}
 controls.ariaLabel='Habilidades del mapa';for(const node of snapshot.nodes){const button=B(node.name,()=>select(node),true);button.ariaPressed='false';buttons.set(node.id,button);listGrid.append(button)}
 search.oninput=()=>{let term=search.value.trim().toLocaleLowerCase(),matches=snapshot.nodes.filter(node=>node.name.toLocaleLowerCase().includes(term));searchState.textContent=term?`${matches.length} coincidencia${matches.length===1?'':'s'}`:'';for(const [id,view] of nodeViews){let match=!term||matches.some(node=>node.id===id),selected=view.getAttribute?.('class')?.includes('is-selected');view.setAttribute?.('class','network-node'+(match?'':' is-muted')+(selected?' is-selected':''))}if(matches.length===1)select(matches[0])};search.onkeydown=event=>{if(event.key==='Enter'){let match=snapshot.nodes.find(node=>node.name.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()));if(match)select(match)}};
 for(const [label,color] of [['Evidencia suficiente',colors.MASTERED],['Evidencia parcial',colors.PARTIALLY_UNDERSTOOD],['Dificultad',colors.LEARNING],['Pendiente',colors.UNKNOWN]]){let item=E('span'),dot=E('span');item.className='legend-item';dot.className='legend-dot';dot.style=dot.style||{};dot.style.background=color;item.append(dot,E('span',label));legend.append(item)}legend.className='network-legend';workspace.append(main,detail);box.append(workspace,legend,list);select(snapshot.nodes.find(node=>node.current)||snapshot.nodes[0]);return snapshot
}
// expert_today_v1: el caso práctico y la misión entran solos en la sesión de hoy cuando un área va avanzada
// (docs/expert_today_v1.md). Solo decide CUÁNDO; cada actividad conserva su contrato y su evidencia.
const EXPERT_TODAY_VERSION='expert_today_v1',AREA_READY_SHARE=.7,AREA_READY_MIN=3,CASE_EVERY_DAYS=3,CASE_LATE_DAYS=5,CASE_SNOOZE_DAYS=3,MISSION_EVERY_DAYS=7,MISSION_LATE_DAYS=10;
// Áreas abiertas con al menos 3 temas; una meta sin áreas cuenta como una sola.
function expertAreas(goal){const areas=goalAreas(goal);const list=areas.length?areas.filter(a=>a.status==='expanded'):[{id:'meta',name:goal.goal,node_ids:(goal.nodes||[]).map(n=>n.id)}];const real=new Set((goal.nodes||[]).map(n=>n.id));return list.map(a=>({id:a.id,name:a.name,node_ids:(a.node_ids||[]).filter(id=>real.has(id))})).filter(a=>a.node_ids.length>=AREA_READY_MIN)}
// Tema avanzado: con evidencia suficiente, ubicado por el diagnóstico, o dejado «por confirmar» con su última respuesta propia acertada.
// «Seguir con otro tema» sin haber acertado no cuenta.
function topicAdvanced(goal,id){if(settled(goal,id)||placementSkipped(goal,id))return true;if(!curriculumContinued(goal,id))return false;const last=(goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&e.evidence_role==='learning'&&e.audit_only!==true&&resultStatus(e.result??e.status)!=='UNKNOWN').at(-1);return Boolean(last)&&resultStatus(last.result??last.status)==='CORRECT'}
function areaShare(goal,area){return area.node_ids.filter(id=>topicAdvanced(goal,id)).length/area.node_ids.length}
function readyAreas(goal){return expertAreas(goal).filter(a=>areaShare(goal,a)>=AREA_READY_SHARE)}
// Temas del caso de un área: los suyos con respuestas propias; si no llegan a 3, se completan con otros de la meta.
function casePickFor(goal,area){const ids=caseEvidencedNodes(goal),own=ids.filter(id=>area.node_ids.includes(id));if(own.length<2||ids.length<CASE_MIN_TOPICS)return [];return (own.length>=CASE_MIN_TOPICS?own:[...own,...ids.filter(id=>!own.includes(id))]).slice(0,own.length>=CASE_MIN_TOPICS?CASE_PICK_MAX:CASE_MIN_TOPICS)}
// Un área ya tuvo su caso si se lo programó Hoy y ya no está en curso, o si otro caso cerrado integró 2 o más de sus temas.
function areaHadCase(goal,area){const active=(goal.cases||[]).find(c=>c&&c.status==='ACTIVE')?.case_id;return (goal.area_cases||[]).some(x=>x&&x.area_id===area.id&&x.case_id!==active&&(goal.cases||[]).some(c=>c&&c.case_id===x.case_id))||(goal.cases||[]).some(c=>c&&c.status!=='ACTIVE'&&(c.node_ids||[]).filter(id=>area.node_ids.includes(id)).length>=2)}
function caseAreaNext(goal){return readyAreas(goal).find(a=>!areaHadCase(goal,a)&&casePickFor(goal,a).length>=CASE_MIN_TOPICS)||null}
function lastExpertEventAt(goal,test){return (goal.events||[]).reduce((m,e)=>e&&test(e)?Math.max(m,Number(e.timestamp??e.at)||0):m,0)}
// Ofrecer cuenta como turno aunque no se responda: saltarlo o salir no deja a la persona sin temas nuevos.
function expertOffered(goal,kind){return Number(goal.expert_offered?.[kind])||0}
function expertPlanned(goal,plan,at){const b=plan.find(x=>x.kind==='case_stage'||x.kind==='mission');if(b)goal.expert_offered={...(goal.expert_offered||{}),[b.kind]:at}}
function caseLastStage(goal){return Math.max(expertOffered(goal,'case_stage'),lastExpertEventAt(goal,e=>e.type==='EXPERT_STAGE_DONE'),lastExpertEventAt(goal,e=>e.type==='EVIDENCE'&&e.case_id))}
function missionLast(goal){return Math.max(expertOffered(goal,'mission'),lastExpertEventAt(goal,e=>e.type==='MISSION_SKIPPED'),...(goal.missions||[]).map(r=>Number(r?.created_at)||0))}
function daysApart(from,at){return from?dailyDayNumber(at)-dailyDayNumber(from):Infinity}
// Desde cuándo espera: permite que, con repasos todos los días, el caso y la misión no queden fuera para siempre.
function expertTouch(goal,at=now()){if(!goal.expert_since&&((goal.cases||[]).some(c=>c&&c.status==='ACTIVE')||readyAreas(goal).length))goal.expert_since=at}
function caseTurn(goal,at=now(),opts={}){
 if(Number(goal.expert_snooze)>at)return null;
 const last=caseLastStage(goal),every=opts.intensive?1:CASE_EVERY_DAYS;if(daysApart(last,at)<every)return null;
 const active=(goal.cases||[]).find(c=>c&&c.status==='ACTIVE'),area=active?null:caseAreaNext(goal);if(!active&&!area)return null;
 if(active&&!(goal.area_cases||[]).some(x=>x&&x.case_id===active.case_id)&&!readyAreas(goal).length)return null;// un caso pedido en «Más» no desplaza la ruta antes de tiempo
 return {kind:'case_stage',case_id:active?active.case_id:null,area_id:area?area.id:null,status:'pending',late:daysApart(last||Number(goal.expert_since)||at,at)>=CASE_LATE_DAYS}
}
// Tema de la misión: de un área avanzada, con aciertos propios, sin misión previa si es posible y el más reciente.
function missionAreaTopic(goal){const ids=new Set(readyAreas(goal).flatMap(a=>a.node_ids)),used=new Set((goal.missions||[]).map(r=>r&&r.node_id)),own=caseEvidencedNodes(goal).filter(id=>ids.has(id)&&topicAdvanced(goal,id));return own.find(id=>!used.has(id))||own[0]||null}
function missionTurn(goal,at=now()){
 const node_id=missionAreaTopic(goal);if(!node_id||missionOpen(goal,at))return null;
 const last=missionLast(goal);if(daysApart(last,at)<MISSION_EVERY_DAYS)return null;
 return {kind:'mission',node_id,status:'pending',late:daysApart(last||Number(goal.expert_since)||at,at)>=MISSION_LATE_DAYS}
}
// Qué ocupa el hueco de hoy. Con dos repasos vencidos solo entra si ya lleva días esperando (y entonces queda un repaso).
function expertSlot(goal,at,due,opts={}){
 const clean=({late,...b})=>b,fits=x=>x&&(due<=1||x.late);
 const m=missionTurn(goal,at);if(m?.late)return clean(m);// la que lleva 10 días esperando va primero
 const c=opts.lowQuota?null:caseTurn(goal,at,opts);if(fits(c))return clean(c);
 if(fits(m)&&(opts.intensive||dailyDayNumber(at)%2===1))return clean(m);// los días pares son de práctica variada
 return null
}
// ----- Dentro de la sesión -----
function expertToday(goal,kind){const b=goal&&dailyToday(goal)?dailyCurrent(goal):null;return b&&b.kind===kind&&b.status==='pending'?b:null}
// El caso no puede seguir hoy (o la persona lo deja para otro día): la sesión continúa con el tema de la ruta.
function expertToLearn(goal){const d=dailyToday(goal),b=dailyCurrent(goal);if(!d||!b){save();page='dashboard';render();return true}if(b.did)expertStageDone(goal,b);b.status='skipped';
 // El repaso que se apartó para hacerle sitio vuelve.
 const had=new Set(d.plan.filter(x=>x.kind==='review').map(x=>x.node_id)),back=d.intensive?[]:dailyDueReviews(goal).filter(r=>!had.has(r.id)).slice(0,Math.max(0,DAILY_MAX_REVIEWS-had.size));if(back.length){d.plan.splice(d.index+1,0,...back.map(r=>({kind:'review',node_id:r.id,status:'pending'})));d.extra_due=Math.max(0,(Number(d.extra_due)||0)-back.length)}
 if(!d.plan.slice(d.index+1).some(x=>x.kind==='learn'))d.plan.push({kind:'learn',status:'pending'});dailyAdvance(d);save();return dailyNext(goal)}
// «Más → Caso práctico» abre tus casos aunque hoy toque una etapa; un caso activo se sigue como la etapa de hoy.
let caseBrowse=null;
function caseOpenAll(goal){caseBrowse=goal.id;page='case';render()}
function caseTodayRun(goal,b){
 caseBrowse=null;if(b.case_id&&caseUI.view&&caseUI.view.case_id!==b.case_id)caseReset(goal);
 const area=b.area_id?expertAreas(goal).find(a=>a.id===b.area_id):null,active=caseActiveEntry(goal);
 if(!active&&!b.case_id&&!(area&&casePickFor(goal,area).length>=CASE_MIN_TOPICS))return expertToLearn(goal);
 b.started_at=b.started_at||now();save();page='case';render();return true
}
function caseTodaySnooze(goal){goal.expert_snooze=now()+CASE_SNOOZE_DAYS*DAY;goal.events.push({type:'EXPERT_STAGE_SNOOZED',at:now(),creates_evidence:false,policy_version:EXPERT_TODAY_VERSION});return expertToLearn(goal)}
function expertStageDone(goal,b){goal.events.push({type:'EXPERT_STAGE_DONE',case_id:b.case_id||null,at:now(),creates_evidence:false,policy_version:EXPERT_TODAY_VERSION})}
function caseTodayFinish(goal,b){expertStageDone(goal,b);dailyMark(goal,'case_stage');save();return dailyNext(goal)}
// Pantalla del caso cuando es el bloque de hoy. Devuelve false si no lo es: se pinta la pantalla de siempre.
function caseTodayScreen(box,goal,view){
 const b=expertToday(goal,'case_stage');if(!b||(caseBrowse===goal.id&&view?.status!=='ACTIVE'))return false;
 const mine=view&&(view.status==='ACTIVE'||view.case_id===b.case_id)?view:null;
 const later=()=>B('Hoy no; seguir con la ruta',()=>caseTodaySnooze(goal),true);
 if(!mine&&b.case_id){box.append(E('p','Este caso ya no está disponible.'),B('Seguir con la ruta',()=>expertToLearn(goal)),B('Ver mis casos prácticos',()=>caseOpenAll(goal),true));return true}
 if(!mine){
  const area=expertAreas(goal).find(a=>a.id===b.area_id),pick=area?casePickFor(goal,area):[];
  if(pick.length<CASE_MIN_TOPICS){box.append(E('p','Este caso ya no está disponible.'),B('Seguir con la ruta',()=>expertToLearn(goal)));return true}
  box.append(X('h3','Ya puedes usar junto lo de «'+area.name+'»'),E('p','Es un caso con varias decisiones. Hoy respondes solo la primera, con tus palabras; las demás, otros días.'),X('p','Integra: '+pick.map(id=>goal.nodes.find(n=>n.id===id)?.name||id).join(', ')+'.'));
  box.append(B('Empezar el caso',()=>task('Preparando tu caso…',async()=>{const at=screenKey(),made=await caseStart(goal,pick).catch(async e=>{if(!/CASE_ACTIVE/.test(e?.message||''))throw e;const v=await caseRefresh(goal);if(v?.status!=='ACTIVE')throw e;return v});/* se creó antes y la respuesta se perdió */goal.area_cases=[...(goal.area_cases||[]),{area_id:area.id,case_id:made.case_id,at:now()}];b.case_id=made.case_id;b.from=0;save();renderAt(at)})),later());return true
 }
 const count=mine.stages_done.length;if(b.case_id!==mine.case_id||!Number.isInteger(b.from)){b.case_id=mine.case_id;b.from=count;save()}
 if(count>b.from){
  for(const s of mine.stages_done.slice(b.from))caseStageBlock(box,s,true);
  if(mine.status==='ACTIVE')box.append(E('p',`Etapa ${count} de ${mine.stage_count} lista. Tu caso queda guardado y seguimos otro día.`),B('Listo con el caso por hoy',()=>caseTodayFinish(goal,b)),B('Hacer otra etapa ahora',()=>{b.from=count;b.did=true;save();render()},true));
  else{box.append(E('h3',mine.status==='FINISHED'?'Terminaste el caso ✓':'El caso quedó cerrado'));for(const line of caseSummaryLines(mine,goal))box.append(E('p',line));box.append(B('Seguir',()=>caseTodayFinish(goal,b)),E('small','En Más → Caso práctico puedes ver la respuesta modelo y pedir la opinión de un mentor.'))}
  return true
 }
 if(mine.status!=='ACTIVE'){box.append(E('p','Este caso quedó cerrado: '+CASE_STATUS_LABEL[mine.status].toLowerCase()+'.'),B('Seguir con la ruta',()=>expertToLearn(goal)));return true}
 caseActiveScreen(box,goal,mine);box.append(b.did?B('Listo con el caso por hoy',()=>caseTodayFinish(goal,b),true):later());return true
}
function missionBlockDone(goal,b){const since=Number(b.started_at)||Infinity;return (goal.missions||[]).some(r=>r&&Math.max(Number(r.created_at)||0,Number(r.predicted_at)||0,Number(r.verdict_at)||0)>=since&&(r.status!=='open'||(r.predicted!==null&&r.predicted!==undefined)))||(goal.events||[]).some(e=>e&&e.type==='MISSION_SKIPPED'&&Number(e.at)>=since)}
function missionTodayRun(goal,b){const open=missionOpen(goal);if(open&&missionResumeStep(open)!=='predict')return false;b.started_at=b.started_at||now();save();missionGoto(goal,open?'predict':missionPlace(goal)?'offer':'place',open?open.id:null);return true}
// Única salida de las pantallas de misión: si era el bloque de hoy y ya se respondió, sigue la sesión; si no, Hoy.
function missionExit(goal){const b=expertToday(goal,'mission');if(b&&missionBlockDone(goal,b)){dailySync(goal);save();return dailyNext(goal)}missionUI=null;page='dashboard';render();return true}
// Línea de Hoy en un día de caso.
function expertHoyLine(goal,reviews,at=now()){
 const d=dailyToday(goal,at);let b=null;
 if(d)b=d.plan.find(x=>x.kind==='case_stage'&&x.status==='pending')||null;
 else if(!(goal.contextStack||[]).length&&!hoyInProgress(goal)){const due=dailyDueReviews(goal,at).length,low=briefInfo[goal.id]?.calls_left;if(caseReviewDue(goal,at)[0]&&due<=1)return '';b=expertSlot(goal,at,Math.min(due,DAILY_MAX_REVIEWS),{lowQuota:Number.isFinite(low)&&low<=DAILY_QUOTA_MARGIN})}
 if(!b||b.kind!=='case_stage')return '';
 const active=(goal.cases||[]).find(c=>c&&c.status==='ACTIVE'),area=expertAreas(goal).find(a=>a.id===b.area_id),what=active?`una etapa de tu caso «${active.title}»`:area?`un caso para usar junto lo de «${area.name}»`:'';
 return what?(reviews?'Hoy: un repaso y ':'Hoy: ')+what:''
}
// fast_track_v1: avanzar más rápido sin conceder dominio (docs/fast_track_v1.md).
// 1) Prueba por área: el diagnóstico de siempre, limitado a los temas de un área.
// 2) «Ponme a prueba»: comprobaciones de un tema sin pasar por la lección; al primer fallo, se enseña.
// 3) Sesión intensiva: un plan más largo para hoy, solo si se pide.
const FAST_VERSION='fast_track_v1',QUICK_TEST_MAX=6,INTENSIVE_REVIEWS=4,INTENSIVE_LEARN=2,INTENSIVE_CALLS=40;
// ----- Prueba por área -----
function placementArea(goal){const id=goal?.placement?.area_id;return id?goalAreas(goal).find(a=>a.id===id)||null:null}
// Temas que el diagnóstico en curso pregunta y resume: los del área, o toda la meta si no se eligió una.
function placementScope(goal){const area=placementArea(goal),ids=area?new Set(area.node_ids||[]):null;return ids?relevant(goal).filter(n=>ids.has(n.id)):relevant(goal)}
function placementTitle(goal){const area=placementArea(goal);return 'Diagnóstico · '+(area?area.name:goal.goal)}
function areaUnknownTopics(goal,area){const prior=new Set(placementPriorEvidence(goal));return (area.node_ids||[]).filter(id=>goal.nodes.some(n=>n.id===id)&&!prior.has(id)&&!curriculumContinued(goal,id))}
function fastBlocked(goal){const other=blockingRepairGoal();return Boolean(topContext(goal)||(other&&other.id!==goal.id)||hoyBlockedByPractice(goal)||PLACEMENT_ACTIVE_STATES.has(goal.placement?.status))}
function areaProbeAvailable(goal,area){return Boolean(area)&&!fastBlocked(goal)&&(area.status!=='expanded'||areaUnknownTopics(goal,area).length>=2)}
function startAreaProbe(goal,areaId){const area=goalAreas(goal).find(a=>a.id===areaId);if(!area||area.status!=='expanded'||!areaProbeAvailable(goal,area))return false;dismissAreaProbe(goal,areaId);clearTeachingFor(goal,goal.session?.node);startPlacement(goal,areaId);page='session';render();return true}
function areaProbeButton(goal,area,label='Comprobar qué ya sé'){
 return B(area.status==='expanded'?label:'Ya la conozco: abrir y comprobar',()=>{
  if(area.status==='expanded'){startAreaProbe(goal,area.id);return}
  const at=screenKey();
  return task('Abriendo el área…',async()=>{expandFailures.delete(goal.id+':'+area.id);if(!await expandArea(goal,area.id))throw Error('No se pudo abrir el área ahora; reintenta en un momento.')}).then(ok=>{if(ok&&goal===g()&&at===screenKey())startAreaProbe(goal,area.id)})
 },true)
}
function dismissAreaProbe(goal,areaId){goal.area_probe_seen=[...new Set([...(Array.isArray(goal.area_probe_seen)?goal.area_probe_seen:[]),areaId])]}
// Oferta única en Hoy: cuando lo siguiente de la ruta estrena un área (no la primera, que ya tuvo el diagnóstico inicial).
function areaProbeOffer(goal,nextId){
 const area=goalAreas(goal).find(a=>a.status==='expanded'&&(a.node_ids||[]).includes(nextId));
 if(!area||area.id===goalAreas(goal)[0]?.id||(goal.area_probe_seen||[]).includes(area.id)||!areaProbeAvailable(goal,area)||areaUnknownTopics(goal,area).length<(area.node_ids||[]).length)return null;
 const box=E('div');box.className='feedback-note';
 box.append(X('p',`Empiezas un área nueva: ${area.name}. Si ya la conoces, unas preguntas te dejan saltar lo que sabes.`),areaProbeButton(goal,area),B('No, enséñame',()=>{dismissAreaProbe(goal,area.id);save();render()},true));
 return box
}
// ----- Ponme a prueba -----
// Siguiente dimensión que se puede comprobar ahora: las que tienen menos de dos aciertos propios, cuenten ya o esperen el problema escrito.
function quickTestTarget(goal,id){return pendingEvidenceDimensions(goal,id).find(d=>CONFIRMATION_KINDS[d.id]&&d.id!=='memory'&&independentSuccesses(d,{ignoreTrust:true}).length<MIN_INDEPENDENT_SUCCESSES)?.id||null}
function canQuickTest(goal,id){return Boolean((goal.nodes||[]).some(n=>n.id===id)&&(goal.coverage||[]).some(c=>c&&c.id===id)&&!settled(goal,id)&&quickTestTarget(goal,id)&&!fastBlocked(goal))}
function confirmationLimit(c){return c?.purpose==='test'?QUICK_TEST_MAX:MAX_CONFIRMATIONS_PER_VISIT}
function startQuickTest(goal,id){
 if(!canQuickTest(goal,id)){note('Este tema no se puede poner a prueba ahora.',true);return false}
 const s=goal.session;clearTeachingFor(goal,s.node);setTodayLearnTopic(goal,id);
 Object.assign(s,{adaptive:{...(s.adaptive||{}),node_id:id,attempts:0},direct_prompts:[],ladder:{},short_fails:{},short_offer:null,visit_close:null,visit_at:now(),target_dimension:null,tries:0});
 goal.events.push({type:'QUICK_TEST_STARTED',node_id:id,at:now(),policy_version:FAST_VERSION});
 return startConfirmation(goal,id,'test')
}
function quickTestToTeach(goal,id){goal.session.confirmation=null;goal.session.target_dimension=null;goal.events.push({type:'QUICK_TEST_ENDED',node_id:id,outcome:'teach',at:now(),policy_version:FAST_VERSION});startTeach(goal,id);if(goal.session.mode!=='TEACH'){goal.session.mode='TEACH';page='session';save();render()}note('Aquí hay algo que aprender: lo vemos juntos.');return true}
// En sesión intensiva, acertar la pregunta inicial lleva a la prueba en vez de a la lección.
function probeToTest(goal,id){return intensiveToday(goal)&&canQuickTest(goal,id)&&startQuickTest(goal,id)}
function quickTestFailed(event,result){return isLearningFailure(event)||(event.result==='UNKNOWN'&&result?.error_type==='lack_of_exposure')}
function quickTestEnd(goal,id,outcome){
 const late=!dailyToday(goal)&&dailyEndedAtMidnight(goal);goal.events.push({type:'QUICK_TEST_ENDED',node_id:id,outcome,at:now(),policy_version:FAST_VERSION});if(dailyToday(goal))dailyLearnEnd(goal,'closed');
 const next=()=>{if(outcome==='pending')continuePending(goal);else if(awaitingDelayed(goal,id)){schedule(goal,id,lastEvidenceEvent(goal),pendingReviewDimension(goal,id));finishAwaitingDelayed(goal,id)}else finishPractice(goal,id)};
 next();if(late){page='session_close';save();render()}// empezada antes de medianoche: termina en su cierre, no abre otro tema
}
// Salir sin terminar: el tema queda como estaba (ni aprendido ni «continuado»).
function quickTestLeave(goal){const s=goal.session;goal.events.push({type:'QUICK_TEST_ENDED',node_id:s.node,outcome:'left',at:now(),policy_version:FAST_VERSION});s.confirmation=null;s.mode='DIAGNOSTIC';s.node=null;s.target_dimension=null;if(dailyToday(goal))dailyLearnEnd(goal,'left');page='dashboard';save();render();return true}
function quickTestExits(box,goal,id){box.append(B('Ver la lección',()=>quickTestToTeach(goal,id),true),B('Dejar la prueba',()=>quickTestLeave(goal),true))}
// Pinta el estado de la prueba. Devuelve true si no toca generar otra pregunta.
function quickTestStep(box,goal,node){
 const c=goal.session.confirmation,id=node.id;c.started_at=c.started_at||now();
 const written=(goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&e.purpose==='anchor'&&Number(e.timestamp)>=c.started_at).at(-1);
 if(written&&resultStatus(written.result??written.status)!=='CORRECT'){quickTestToTeach(goal,id);return true}
 if(settled(goal,id)){box.append(E('h3','Prueba superada ✓'),E('p',verified(goal,id)?'Lo resolviste sin ayuda. No necesitas la lección.':'Lo resolviste sin ayuda y no necesitas la lección. Falta confirmarlo otro día.'),B('Seguir',()=>quickTestEnd(goal,id,'passed')));return true}
 // Un solo intento de problema escrito por prueba: se corrige en el servidor sin modelo y sostiene las respuestas abiertas.
 if(!c.written_tried&&!goal.production&&!anchorCooling(goal,id)&&!anchorUnavailableEvent(goal,id)){const need=anchorNeed(goal,id);if(need){c.written_tried=true;startProduction(goal,{node_id:id,purpose:'anchor',source_attempt_id:need});render();return true}}
 if(c.attempts>=QUICK_TEST_MAX||!quickTestTarget(goal,id)){
  if(!(goal.events||[]).some(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&Number(e.timestamp)>=c.started_at&&resultStatus(e.result??e.status)==='CORRECT')){quickTestToTeach(goal,id);return true}// sin ningún acierto no hay nada que confirmar
  box.append(E('h3','Prueba terminada'),E('p','Todavía falta evidencia para darlo por aprendido. Queda por confirmar en los repasos y puedes seguir con la ruta.'),B('Seguir',()=>quickTestEnd(goal,id,'pending')),B('Ver la lección',()=>quickTestToTeach(goal,id),true));return true}
 box.append(E('small','Ponme a prueba: sin explicación previa. Si algo falla, te lo enseño.'));return false
}
// ----- Sesión intensiva -----
function intensiveToday(goal,at=now()){return dailyToday(goal,at)?.intensive===true}
function intensivePlan(goal,at=now(),opts={}){
 const plan=dailyDueReviews(goal,at).slice(0,INTENSIVE_REVIEWS).map(r=>({kind:'review',node_id:r.id,status:'pending'})),caseDue=caseReviewDue(goal,at)[0];
 if(caseDue)plan.push({kind:'case_review',case_id:caseDue.id,status:'pending'});
 const slot=expertSlot(goal,at,0,{...opts,intensive:true});if(slot)plan.push(slot);
 if(!opts.lowQuota){
  const variants=[['discrimination',mixedAvailable],['composition',compositionAvailable],['error_hunt',errorHuntAvailable]].filter(([,ok])=>ok(goal)).map(([v])=>v);
  if(variants.length)plan.push({kind:'mixed',variant:variants[(dailyDayNumber(at)+(Number(opts.round)||1))%variants.length],status:'pending'});
  if(productionAvailable(goal))plan.push({kind:'produce',node_id:mixedCandidates(goal,at)[0],status:'pending'});
 }
 for(let i=0;i<(opts.lowQuota?1:INTENSIVE_LEARN);i++)plan.push({kind:'learn',status:'pending'});
 return plan
}
function makeIntensive(goal,at=now(),opts={}){
 expertTouch(goal,at);
 const prev=dailyToday(goal,at),round=prev?(Number(prev.round)||1)+1:1,plan=intensivePlan(goal,at,{...opts,round});expertPlanned(goal,plan,at);
 goal.events.push({type:'SESSION_PLAN',date:dailyDate(at),plan:plan.map(b=>b.kind),at,policy_version:DAILY_VERSION,round,intensive:true});
 goal.daily={version:DAILY_VERSION,date:dailyDate(at),plan,index:0,low_quota:Boolean(opts.lowQuota),intensive:true,started_at:at,round,extra_due:Math.max(0,dailyDueReviews(goal,at).length-INTENSIVE_REVIEWS)};
 save();return goal.daily
}
function intensiveOffered(goal){return !fastBlocked(goal)&&!teachingOpen(goal)&&!(dailyToday(goal)&&dailyCurrent(goal))}
function startIntensive(goal){
 if(!intensiveOffered(goal)){page='session';render();return Promise.resolve(false)}
 return task('Preparando tu sesión…',async()=>{const health=await fetchHealth();makeIntensive(goal,now(),{lowQuota:dailyLowQuota(health)})}).then(ok=>{if(!ok||goal!==g())return false;if(!dailyRun(goal)){page='session';render()}return true})
}
function intensiveButton(goal){return B('Intensivo · unos 20 min',()=>startIntensive(goal),true)}
function intensiveQuotaText(left){return Number.isFinite(left)&&left>0&&left<INTENSIVE_CALLS?`Quedan ${left} llamadas a la IA hoy; quizá no alcancen para una sesión intensiva completa.`:''}
// Opciones tras responder: la elegida se marca en verde (acierto) o rojo (fallo) con símbolo y texto; la correcta se señala.
function markOptionResult(buttons,options,choice,result){const key=result?.correct_option_id??null,ok=result?.status==='CORRECT';buttons.forEach((x,i)=>{const id=options[i]?.id,mine=choice!==null&&choice!==undefined&&id===choice;let tag='';if(mine&&ok){x.className='option-card is-right';tag='✓ Tu respuesta, correcta'}else if(mine){x.className='option-card is-wrong';tag='✗ Tu respuesta'}else if(id===key){x.className='option-card is-answer';tag='✓ La correcta'}else x.className='option-card';x.disabled=true;x.setAttribute?.('aria-pressed',mine?'true':'false');if(tag){let t=E('span',tag);t.className='option-tag';x.append(t)}})}
const DAILY_VERSION='daily_session_v1',DAILY_MAX_REVIEWS=2,DAILY_LEARN_ANSWERS=3,DAILY_QUOTA_MARGIN=4,DAILY_LABELS={resume_repair:'Continuar la reparación abierta',review:'Repaso guardado',mixed:'Práctica variada',produce:'Práctica de cálculo',learn:'Siguiente paso de la ruta',case_review:'Repasa tu caso',case_stage:'Una etapa de tu caso práctico',mission:'Misión en la vida real'};
function dailyDate(at=now()){let d=new Date(at),p=x=>String(x).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())}
function dailyDayNumber(at){let d=new Date(at);return Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/DAY)}
function dailyLowQuota(health){return Boolean(health)&&Number.isFinite(Number(health.daily_limit))&&Number.isFinite(Number(health.calls_today))&&Number(health.calls_today)>=Number(health.daily_limit)-DAILY_QUOTA_MARGIN}
function backupStatusText(info){if(!info||info.has_backup!==true||info.recent!==true||typeof info.last_at!=='string')return 'Sin copia reciente';let d=new Date(info.last_at);if(!Number.isFinite(d.getTime()))return 'Sin copia reciente';let p=n=>String(n).padStart(2,'0');return 'Última copia: '+d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+' '+p(d.getHours())+':'+p(d.getMinutes())+(info.verified===true?' · verificada':'')}
function backupPanel(){const box=block('Copia de seguridad'),line=E('p','Cargando…');line.setAttribute?.('role','status');box.append(line,E('small','Se hace sola al iniciar el servidor, una vez al día, en una carpeta fuera del repositorio. Restaurar es un paso manual (docs/backup_v1.md).'));(async()=>{let info=null;try{let r=await fetch('/api/backup/status');info=r&&r.ok?await r.json():null}catch(e){info=null}line.textContent=backupStatusText(info)})()}
async function fetchHealth(){try{let r=await fetch('/api/health');return r&&r.ok?await r.json():null}catch(e){return null}}
// Lote 2b2 B: plan de unos 5 minutos. Hasta 2 repasos vencidos (los que sobran se dicen sin culpa, en extra_due);
// un hueco para práctica (mixta o de cálculo en días pares, o el repaso de caso) solo si hay como máximo un repaso;
// y siempre el avance del tema. Como máximo 3 bloques.
function dailyDueReviews(goal,at=now()){const ids=new Set((goal.nodes||[]).map(n=>n.id));return reviewQueue(goal,at).offer.map(id=>(goal.reviews||[]).find(r=>r&&r.id===id)).filter(r=>r&&ids.has(r.id)&&r.due<=at)}
function buildDailyPlan(goal,at=now(),opts={}){
 if((goal.contextStack||[]).length)return [{kind:'resume_repair',status:'pending'}];
 if(opts.placementStart)return [{kind:'learn',status:'pending'}];// lote 2b3 1: el primer día empieza en el tema del diagnóstico
 const plan=[],due=dailyDueReviews(goal,at).slice(0,DAILY_MAX_REVIEWS),reviewBlock=r=>({kind:'review',node_id:r.id,status:'pending'});
 const caseDue=caseReviewDue(goal,at)[0],slot=caseDue&&due.length<=1?null:expertSlot(goal,at,due.length,opts);
 // expert_today_v1: una etapa de caso ya ocupa la sesión corta (sustituye al tema nuevo); la misión es breve y lo conserva.
 if(slot)return [...due.slice(0,1).map(reviewBlock),slot,...(slot.kind==='mission'?[{kind:'learn',status:'pending'}]:[])];
 for(const r of due)plan.push(reviewBlock(r));
 if(caseDue&&due.length<=1)plan.push({kind:'case_review',case_id:caseDue.id,status:'pending'});// case_log_v1: ocupa el hueco de práctica; no llama al modelo
 else if(!caseDue&&due.length<=1&&dailyDayNumber(at)%2===0&&!opts.lowQuota){
  let variant=null;
  if(dailyDayNumber(at)%3===0&&errorHuntAvailable(goal))variant='error_hunt';else if(compositionAvailable(goal))variant='composition';else if(mixedAvailable(goal))variant='discrimination';
  if(variant)plan.push({kind:'mixed',variant,status:'pending'});
  else if(productionAvailable(goal))plan.push({kind:'produce',node_id:mixedCandidates(goal,at)[0],status:'pending'});
 }
 plan.push({kind:'learn',status:'pending'});
 return plan
}
function ensureDaily(goal,at=now(),opts={}){
 const date=dailyDate(at);if(goal.daily&&goal.daily.version===DAILY_VERSION&&goal.daily.date===date)return goal.daily;
 expertTouch(goal,at);const plan=buildDailyPlan(goal,at,opts);expertPlanned(goal,plan,at);goal.events=Array.isArray(goal.events)?goal.events:[];
 goal.events.push({type:'SESSION_PLAN',date,plan:plan.map(b=>b.kind),at,policy_version:DAILY_VERSION});
 goal.daily={version:DAILY_VERSION,date,plan,index:0,low_quota:Boolean(opts.lowQuota),started_at:at,round:1,extra_due:Math.max(0,dailyDueReviews(goal,at).length-plan.filter(b=>b.kind==='review').length)};return goal.daily
}
// Lote 2b3 1: «Empezar por» del diagnóstico crea la sesión de hoy con el tema elegido como bloque de aprendizaje
// (started_at en ese momento) y abre ese tema. Al terminarlo, dailyNext lleva al cierre de sesión, no a Hoy.
function startPlacementDay(goal,id){if(!dailyToday(goal))ensureDaily(goal,now(),{placementStart:true});const b=dailyCurrent(goal);if(b&&b.kind==='learn'&&b.status==='pending'){b.node_id=id;b.started_at=now()}save();startTeach(goal,id)}
function dailyToday(goal,at=now()){return goal.daily&&goal.daily.version===DAILY_VERSION&&goal.daily.date===dailyDate(at)?goal.daily:null}
function dailyCurrent(goal){let d=goal.daily;return d&&d.plan?d.plan[d.index]||null:null}
// Lote 2d 1: ¿hay trabajo de enseñanza abierto? Mientras lo haya, el plan de hoy no avanza: primero se pinta la
// explicación, luego la pregunta nueva, y solo entonces el siguiente bloque o el cierre. Un objeto obsoleto
// (nodo borrado, oferta sin efecto, explicación de otro bloque) se limpia aquí y no bloquea el plan.
function teachingOpen(goal){
 const s=goal&&goal.session;if(!s)return false;
 const ids=new Set((goal.nodes||[]).map(n=>n.id)),gone=id=>Boolean(id)&&!ids.has(id);let changed=false;
 const drop=key=>{s[key]=null;changed=true};
 // Lote 2f 1: un objeto de enseñanza es obsoleto solo si su nodo no existe o ya no es el de la sesión (s.node).
 // Nunca se compara con el bloque del plan: el tema que se retoma desde Mi camino puede no ser el bloque de hoy.
 const stale=o=>Boolean(o)&&(gone(o.node_id)||o.node_id!==s.node);
 if(s.direct&&(stale(s.direct)||s.direct.status==='repeat'||!String(s.direct.question?.prompt||'').trim()))drop('direct');
 if(s.short_offer&&stale(s.short_offer))drop('short_offer');
 if(s.visit_close&&stale(s.visit_close))drop('visit_close');
 if(s.stuck&&stale(s.stuck))drop('stuck');
 if(s.mode==='CONFIRMATION'&&s.confirmation&&gone(s.confirmation.node_id)){s.confirmation=null;s.mode='DIAGNOSTIC';changed=true}
  if(changed)save();
 if((goal.contextStack||[]).at(-1))return true;// sin efectos: topContext crearía la pila
 if(s.direct||(s.short_offer&&s.short_offer.offer)||s.visit_close||(s.stuck&&s.stuck.phase===s.mode))return true;
 if(s.mode==='CONFIRMATION'&&s.confirmation)return true;
 const pending=goal.pending_repair_diagnosis;if(pending&&pending.status!=='POSTPONED'&&pendingRepairDiagnosisCurrent(goal,pending))return true;
 return false
}
function dailyAdvance(d){while(d.index<d.plan.length&&d.plan[d.index].status!=='pending')d.index+=1}
function dailyMark(goal,kind,ok=true){let d=goal.daily,b=dailyCurrent(goal);if(!d||!b||b.kind!==kind||b.status!=='pending'||!ok)return false;b.status='done';dailyAdvance(d);return true}
function dailySkip(goal){let d=goal.daily,b=dailyCurrent(goal);if(!d||!b||b.status!=='pending')return false;b.status='skipped';dailyAdvance(d);save();return true}
function dailySync(goal,at=now()){
 const d=dailyToday(goal,at);if(!d)return false;if(teachingOpen(goal))return false;let changed=false;
 for(let guard=0;guard<d.plan.length;guard++){const b=dailyCurrent(goal);if(!b||b.status!=='pending')break;let done=false;
  if(b.kind==='review'){const r=(goal.reviews||[]).find(x=>x&&x.id===b.node_id);done=!r||r.due>at;if(r&&done&&(r.deferrals||[]).length&&(r.deferrals||[]).at(-1).to_due===r.due&&(r.deferrals||[]).some(x=>x&&x.at>=(d.started_at||0))&&!(r.answered_at>=(d.started_at||0))){b.status='skipped';b.note='deferred';dailyAdvance(d);changed=true;continue}}
  else if(b.kind==='case_review')done=caseReviewAnsweredToday(goal,b.case_id,at)||!caseReviewPending(goal,b.case_id,at)||caseReviewedToday(goal,at);
  else if(b.kind==='case_stage')done=false;// la cierra la persona en su pantalla
  else if(b.kind==='mission')done=missionBlockDone(goal,b);
  else if(b.kind==='resume_repair')done=!topContext(goal);
  else if(b.kind==='learn')done=Boolean(b.learn_end)||(b.steps_done_at?dailyLearnAnswers(goal,b,b.steps_done_at)>=1:(Boolean(b.started_at)&&dailyLearnAnswers(goal,b)>=(!d.intensive&&dailyTaughtToday(goal,d)?1:DAILY_LEARN_ANSWERS)));
  if(!done)break;b.status='done';dailyAdvance(d);changed=true}
 return changed
}
// El bloque de aprendizaje termina por una señal guardada en el bloque: tema cerrado, «Dejar este tema» o «Seguir y volver otro día»,
// la primera respuesta calificada tras terminar los pasos (lote 2b5 1), o tres respuestas de aprendizaje si no hubo pasos.
// Lote 2b5 1: UNKNOWN (no sé, evaluación incierta) nunca cuenta como respuesta del bloque.
function dailyLearnAnswers(goal,b,since=b.started_at){return (goal.events||[]).filter(e=>e&&e.type==='EVIDENCE'&&e.evidence_role==='learning'&&e.node_id===b.node_id&&Number(e.timestamp)>=since&&resultStatus(e.result??e.status)!=='UNKNOWN').length}
// Lote 2b5 1: terminar los pasos NO cierra el bloque; queda la marca y «Ahora lo intento» abre la pregunta.
// Lote 6 (punto 14 de la segunda revisión, decisión de producto): si hoy un repaso falló y hubo que enseñarlo, la sesión ya gastó
// su tiempo en la enseñanza. El bloque de aprendizaje termina con la primera respuesta calificada desde que empezó (UNKNOWN no cuenta).
function dailyTaughtToday(goal,d){const since=Number(d&&d.started_at)||0;return (goal.reviews||[]).some(r=>r&&(r.history||[]).some(h=>h&&h.pass===false&&Number(h.at)>=since))}
function dailyStepsDone(goal,at=now()){const b=dailyCurrent(goal);if(b&&b.kind==='learn'&&b.status==='pending'&&!b.steps_done_at)b.steps_done_at=at;return Boolean(b&&b.steps_done_at)}
function dailyLearnEnd(goal,reason){const b=dailyCurrent(goal);if(b&&b.kind==='learn'&&b.status==='pending'&&!b.learn_end)b.learn_end=reason;return Boolean(b&&b.learn_end)}
// ¿Terminó el bloque en curso por sus señales? Si sí, devuelve true y el plan avanza (sin ejecutar nada).
function dailyBlockEnded(goal,at=now()){const before=dailyCurrent(goal);if(!before||teachingOpen(goal))return false;dailySync(goal,at);return dailyCurrent(goal)!==before}
// Lote 2b2 B: «Seguir otros 5 minutos» arma otra ronda corta el mismo día: hasta 2 repasos vencidos y el avance del tema.
function dailyMore(goal,at=now()){if(teachingOpen(goal))return dailyToday(goal,at);const d=dailyToday(goal,at),round=(Number(d&&d.round)||1)+1;const plan=[...dailyDueReviews(goal,at).slice(0,DAILY_MAX_REVIEWS).map(r=>({kind:'review',node_id:r.id,status:'pending'})),{kind:'learn',status:'pending'}];goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'SESSION_PLAN',date:dailyDate(at),plan:plan.map(b=>b.kind),at,policy_version:DAILY_VERSION,round});goal.daily={version:DAILY_VERSION,date:dailyDate(at),plan,index:0,low_quota:Boolean(d&&d.low_quota),started_at:at,round,extra_due:Math.max(0,dailyDueReviews(goal,at).length-DAILY_MAX_REVIEWS)};save();return goal.daily}
function dailySummary(goal,at=now()){
 const d=dailyToday(goal,at);if(!d)return null;const since=d.started_at||0,evs=goal.events||[];
 const correct=evs.filter(e=>e&&((e.type==='EVIDENCE'&&Number(e.timestamp)>=since)||(['COMPOSITION','CONFIRMATION'].includes(e.type)&&Number(e.at)>=since))&&resultStatus(e.result??e.status)==='CORRECT').length;
 const next=(goal.reviews||[]).map(r=>r&&r.due).filter(x=>Number.isFinite(x)&&x>at).sort((a,b)=>a-b)[0];
 return {reviews_done:d.plan.filter(b=>b.kind==='review'&&b.status==='done').length,correct,skipped:d.plan.filter(b=>b.status==='skipped').length,next_review:next?dailyDate(next):null}
}
function dailyRun(goal){
 // Lote 2d 10: nunca se ejecuta el plan de otro día (un plan de ayer no se continúa).
 if(!dailyToday(goal))return false;
 const b=dailyCurrent(goal);if(!b||b.status!=='pending')return false;
 const go=()=>{page='session';render();return true};
 if(b.kind==='resume_repair')return go();
 if(teachingOpen(goal))return go();
 if(b.kind==='case_review'){if(!caseReviewPending(goal,b.case_id,now())){dailySync(goal);save();render();return false}bitacoraUI={goalId:goal.id,caseId:b.case_id,phase:'ask',answer:''};page='bitacora_review';render();return true}
 if(b.kind==='review'){if(!(goal.reviews||[]).some(r=>r&&r.id===b.node_id)){dailySync(goal);save();render();return false}goal.session.mode='REVIEW';goal.session.node=b.node_id;b.started_at=now();save();return go()}
 if(b.kind==='case_stage')return caseTodayRun(goal,b);
 if(b.kind==='mission')return missionTodayRun(goal,b);
 if(b.kind==='mixed'){const ok=b.variant==='error_hunt'?errorHuntAvailable(goal):b.variant==='composition'?compositionAvailable(goal):mixedAvailable(goal);if(!ok){note('Esta práctica ya no está disponible; la saltamos.',true);return false}startMixed(goal,b.variant==='discrimination'?'discrimination':b.variant);return go()}
 if(b.kind==='produce'){if(!productionAvailable(goal)){note('Esta práctica ya no está disponible; la saltamos.',true);return false}startProduction(goal);return go()}
 if(b.kind==='learn'){b.started_at=now();save();chooseNext(goal);b.node_id=goal.session?.node||null;return true}
 return false
}
// Lote 2b2 A: un solo destino al terminar una actividad de la sesión de hoy. dailyTurn decide: si el bloque en curso
// (`was`) ya quedó hecho, pasa a dailyNext; si sigue pendiente, la actividad continúa como antes (fallback).
function dailyNext(goal,at=now()){
 for(let guard=0;guard<12;guard++){
  if(teachingOpen(goal)){page='session';render();return true}
  dailySync(goal,at);const cur=dailyCurrent(goal);if(!cur)break;
  if(dailyRun(goal))return true;
  if(topContext(goal)){page='session';render();return true}
  if(dailyCurrent(goal)===cur&&cur.status==='pending')dailySkip(goal)
 }
 page='session_close';save();render();return true
}
// Lote 2f 8: una sesión empezada antes de medianoche (dentro de su ventana) termina en su cierre; su respuesta de después
// de medianoche no abre otro tema ni crea un plan nuevo.
function dailyEndedAtMidnight(goal,at=now()){const d=goal.daily;return Boolean(d)&&d.version===DAILY_VERSION&&d.date!==dailyDate(at)&&Number(d.started_at)>0&&at-Number(d.started_at)<=CLOSE_SESSION_WINDOW_MS}
function dailyTurn(goal,fallback,was=dailyCurrent(goal)){
 if(!dailyToday(goal)){if(!teachingOpen(goal)&&dailyEndedAtMidnight(goal)){page='session_close';save();render();return true}return fallback()}
 if(teachingOpen(goal))return fallback();
 dailySync(goal);
 if(was&&dailyCurrent(goal)!==was)return dailyNext(goal);
 return fallback()
}
function dailyPanel(box,goal,opts={}){
 const d=dailyToday(goal);if(!d)return false;
 box.append(E('small',streakText(streak(store,now(),dailyTarget()))));const motorDue=motorReminderDue(goal,now());if(motorDue){const mf=motorFind(goal,motorDue);box.append(E('small','Sugerencia: una habilidad manual retenida lleva 30 días sin práctica; una prueba en frío la confirma (autodeclarado).'));box.append(B('Hacer prueba en frío',()=>{try{motorReminderAct(goal,now(),'cold');save();motorGoto(mf.node_id,motorDue,'cold')}catch(e){note(e.message||String(e),true)}},true));box.append(B('Descartar',()=>{try{motorReminderAct(goal,now(),'dismiss');save();render()}catch(e){note(e.message||String(e),true)}},true))}
 if(d.low_quota)box.append(E('p','Hoy queda poca cuota: solo repasos guardados y lectura.'));
 d.plan.forEach((b,i)=>{const mark=b.status==='done'?'✓':b.status==='skipped'?'↷':i===d.index?'→':'○';box.append(X('p',`${mark} ${DAILY_LABELS[b.kind]||b.kind}${b.variant?' ('+humanLabel(b.variant)+')':''}`))});
 const b=dailyCurrent(goal);
 if(b&&!opts.blocked){box.append(B(teachingOpen(goal)?'Continuar la explicación':'Empezar: '+(DAILY_LABELS[b.kind]||b.kind),()=>task('Abriendo tu sesión…',async()=>{dailyRun(goal)}),true),B('Saltar bloque',()=>{dailySkip(goal);render()},true))}
 else if(!b){hoyDayDone(box,goal)}
 return true
}
// Ruta recorrida: no queda tema que enseñar hoy. Sigue el bloque pendiente (repaso o práctica) o el cierre; nunca una pantalla sin salida.
function routeDone(goal){
 const b=dailyCurrent(goal);
 if(b&&b.kind!=='learn'&&b.route_done_at!==goal.daily.date){b.route_done_at=goal.daily.date;save();if(dailyRun(goal))return}
 if(b&&b.kind!=='learn')dailySkip(goal);
 dailyLearnEnd(goal,'route_done');
 if(dailyToday(goal))dailyNext(goal);else{page='session_close';save();render()}
 note('Ya recorriste los temas de esta ruta. Lo pendiente se confirma en los repasos.')
}
async function session(){let goal=g();if(!goal){page='home';render();return}maybeExpandArea(goal);let s=goal.session;
// Lote 2f 13: el modo CRITERIA (práctica por criterios) solo vive en su página. Si la persona sale de ella, la sesión
// vuelve a enseñanza; nunca pinta una pregunta con esa fase (antes: «La fase no corresponde al contrato de la actividad»).
if(s.mode==='CRITERIA'){s.mode='TEACH';save()}if(!topContext(goal)&&!milestoneActive(goal)&&!closureActive(goal)&&dailyBlockEnded(goal)){save();dailyNext(goal);return}if(goal.placement?.summary_pending&&!topContext(goal)){placementSummaryView(goal);return}if(goal.placement&&PLACEMENT_ACTIVE_STATES.has(goal.placement.status)&&!topContext(goal)){await placementSession(goal);return}if(goal.challenge&&goal.challenge.status&&!topContext(goal)){await challengeSession(goal);return}if(goal.beto&&goal.beto.status&&!topContext(goal)){await betoSession(goal);return}if(goal.production&&goal.production.status&&!topContext(goal)){await productionSession(goal);return}if(goal.mixed&&goal.mixed.status&&!topContext(goal)){await mixedSession(goal);return}if(s.mode==='DIAGNOSTIC'&&(!s.tutor_decision||s.tutor_decision.node_id!==s.node)){chooseNext(goal,{reselect:true});return}app.replaceChildren();studyPut=null;setStudyMode(false);topicHintCard(goal);let b=E('section'),action=nextLearningAction(goal);b.className='box activity-panel study-panel';app.append(b);let studyMenuEl=studyMenu(goal);b.studyMenu=studyMenuEl;b.append(studyMenuEl);studyPut=studyMenuEl;setStudyMode(true);if((milestoneActive(goal)||closureActive(goal))&&!topContext(goal)){topicClosureScreen(b,goal);return}let why=E('details'),attachWhy=()=>{if(why.children.length>1&&!why.attached){why.attached=true;studyMenuEl.put(why)}};why.className='why';why.append(E('summary','Por qué esta actividad'));if(s.brief_mode)b.append(E('p','Sesión breve: '+(s.brief_reason||'continuar el punto pendiente de mayor prioridad.')),B('Pausar y volver a la ruta',()=>pauseBrief(goal),true));
if(pendingRepairDiagnosisPanel(b,goal))return;
tutorExplanation(why,goal);
if(s.mode==='DIAGNOSTIC'){let n=goal.nodes.find(n=>n.id===s.node)||nextNode(goal);if(!n){routeDone(goal);return}s.node=n.id;save();lessonProgressView(b,goal,n);attachWhy();let p=b.appendChild(X('p',`Antes de avanzar, veamos si ya conoces «${n.name}». Si nunca lo has visto, te lo enseño.`));renderQuestion(b,n.probe,n.id,'DIAGNOSTIC','diagnostic_probe');b.append(B('No sé; enséñamelo',()=>{let activity=activityContract(n.probe,n.id,'diagnostic_probe');record(goal,n.id,'DIAGNOSTIC','No sé',{status:'UNKNOWN',error_type:'lack_of_exposure'},0,activity,newId('attempt'));startTeach(goal,n.id)},true));if(canQuickTest(goal,n.id))b.append(B('Ya lo sé: ponme a prueba',()=>startQuickTest(goal,n.id),true));return}
let n=goal.nodes.find(x=>x.id===s.node);if(!n){s.mode='DIAGNOSTIC';render();return}let coverage=coverageOf(goal,n.id),progress=deriveCoverage(coverage,{events:goal.events||[]});lessonProgressView(b,goal,n);void action;why.append(E('p',`Cobertura: ${coverageLabel(progress.status)} · ${progress.dimensions.filter(d=>d.required).map(d=>humanLabel(d.name)+': '+coverageLabel(d.status)).join(', ')}`));attachWhy();{let offer=anchorOffer(goal,n.id);if(offer)b.append(offer)}if(s.direct&&(s.direct.status==='repeat'||!s.direct.question||!String(s.direct.question.prompt||'').trim())){s.direct=null;save()}if(s.direct&&s.direct.node_id===n.id){await directTeachingView(b,goal,n);return}if(s.short_offer&&s.short_offer.offer&&s.short_offer.node_id===n.id){shortOffer(b,goal);return}if(s.visit_close&&s.visit_close.node_id===n.id){visitCloseView(b,goal);return}if(s.stuck&&s.stuck.node_id===n.id&&s.stuck.phase===s.mode)stuckOffer(b,goal);if(s.mode==='REVIEW'){await reviewView(b,goal,n);return}if(s.mode==='CONFIRMATION'){await confirmationView(b,goal,n);return}
let request=lessonRequest(goal,n),targetDimension=request.target_dimension,lesson=goal.lessons[n.id];if(!s.target_dimension&&targetDimension)s.target_dimension=targetDimension;if(!lesson||(targetDimension&&lesson.target_dimension!==targetDimension)||(s.mode==='TEACH'&&lessonBandStale(goal,n,lesson))){let loading=b.appendChild(E('p','Preparando solo esta microlección…')),generated=false,failure='';const at=viewKey(),ran=await task('',async()=>{const response=await api('/api/lesson',{...request,reported:(goal.flagged_content||[]).filter(f=>f.node_id===n.id).slice(-2).map(f=>f.note||f.excerpt).filter(Boolean)});if(goal!==g()||s.node!==n.id)return;{const decision=practiceBand(goal,n.id,'lesson');response.difficulty_reason=PRACTICE_BANDS.includes(response.difficulty_band)?lessonDifficultyReason(decision,response.difficulty_band):'';response.first_created_at=teachingFirstCreated(goal,n.id,goal.lessons[n.id])??now();response.created_at=now();goal.lessons[n.id]=response}generated=true;save()});if(!ran){markViewPending(goal,n.id);loading.textContent='Hay otra acción en curso. Pulsa «Reintentar microlección» en un momento.';b.append(B('Reintentar microlección',()=>render(),true));return}if(generated){renderAt(at);return}if(!generated){failure=statusEl.className==='err'?statusEl.textContent:'';loading.textContent='No se pudo preparar una actividad válida.';if(failure)b.append(E('small','Motivo: '+failure));b.append(B('Reintentar microlección',()=>render(),true))}return}
let l=goal.lessons[n.id];
if(s.mode==='TEACH'){freezeTeachingSupport(goal,n.id,l);if(canQuickTest(goal,n.id))studyMenuEl.put(B('Ya lo sé: ponme a prueba',()=>startQuickTest(goal,n.id),true))}
let stepsKey=goal.id+':'+n.id;if(s.mode==='TEACH'&&!l.steps_skipped&&!stepsUnavailable.has(stepsKey)&&l.support!=='lean'){if(l.steps===undefined){let ok=false;b.append(E('p','Preparando la lección paso a paso…'));const at=viewKey(),ranSteps=await task('Preparando la lección por pasos…',async()=>{ok=await fetchLessonSteps(goal,n,l)});if(!ranSteps){markViewPending(goal,n.id);b.append(E('p','Hay otra acción en curso; la lección por pasos se prepara en cuanto termine.'),B('Reintentar',()=>render(),true));return}if(!ok&&l.support!=='lean'&&l.steps===undefined){stepsUnavailable.add(stepsKey);note('No pude preparar la lección por pasos; te muestro la explicación completa.',true)}renderAt(at);return}if(stepsReady(l)){await stepLessonView(b,goal,n,l);return}}
if(s.mode==='TEACH'){if(l.worked_requested){if(workedAllowed(l)){if(await workedStage(b,goal,n,l))return}teachToCheck(goal,n,l);return}if(l.faded_requested){if(fadedAllowed(l)){if(await fadedStage(b,goal,n,l))return}teachToCheck(goal,n,l);return}noteTeachingExposure(goal,n.id,Date.now());save();if(l.memory_reason)why.append(E('small','Por qué se eligió: '+l.memory_reason));if(l.adaptation_reason)why.append(E('p','Adaptación: '+l.adaptation_reason));attachWhy();b.append(E('h3','Una idea a la vez'),X('p',l.explanation));if(l.support==='lean'){let det=E('details');det.className='worked-example';det.append(E('summary','Ver un ejemplo resuelto'),X('div',l.example,'lesson-example'));b.append(det,B('Prefiero ir paso a paso',()=>{l.support='full';l.support_optin=true;l.support_reasons=['opt_in'];save();render()},true))}else b.append(E('p','Ejemplo'),X('div',l.example,'lesson-example'));b.append(X('p',`Error habitual: ${l.common_error}`));if(l.explore)exploreView(b,goal,n,l);else if(exploreFailed.has(exploreKey(goal,n)))b.append(E('small','No se pudo preparar una exploración para este tema; puedes continuar sin ella.'));else if(exploreCandidate(l))b.append(B('Explorar con valores',()=>requestExplore(goal,n,l),true));groundingBadge(b,l);sourcesOffer(b,goal,n);reportButton(b,goal,n.id,'lesson',`${l.explanation} ${l.example}`,()=>regenerateLesson(goal,n));b.append(B('Ahora lo intento',()=>{if(workedAllowed(l)&&!l.worked_exposed){l.worked_requested=true;save();render();return}if(fadedAllowed(l)&&!l.faded_exposed){l.faded_requested=true;save();render();return}teachToCheck(goal,n,l)}));if(stepsUnavailable.has(stepsKey)&&l.steps===undefined)b.append(B('Probar la lección por pasos',()=>{stepsUnavailable.delete(stepsKey);render()},true));return}
let phase=s.mode,question=phase==='COMPREHENSION'?l.check:phase==='GUIDED'?l.guided:(phase==='INDEPENDENT'||phase==='CHALLENGE')?l.independent:l.integration,role=phase==='COMPREHENSION'?'comprehension_check':phase==='GUIDED'?'guided_practice':(phase==='INDEPENDENT'||phase==='CHALLENGE')?'independent_practice':'integration';
uncheckedNote(b,l.content_check);renderQuestion(b,bandedQuestion(question,l,phase),n.id,phase,role);reportButton(b,goal,n.id,'question',question?.prompt,()=>regenerateLesson(goal,n));
if(phase==='GUIDED')b.append(B('Dame una pista',async()=>{let level=Math.min(3,(s.hints||0)+1),x=b.appendChild(E('p','Preparando la pista…')),hint=null;try{hint=(await api('/api/hint',{goal:goal.goal,name:n.name,question,level,previous:(s.hint_texts||[]).slice(-3)})).hint}catch{}richInto(x,'Pista (cuenta como ayuda): '+(hint||'Vuelve a leer la pregunta, identifica qué dato o idea te falta y prueba el primer paso.'));if(hint)s.hint_texts=[...(s.hint_texts||[]),hint].slice(-5);s.hints=(s.hints||0)+1;s.hint_level_max=maxHintLevel(s.hint_level_max,hint?HINT_LEVELS.MODEL_UNVERIFIED:HINT_LEVELS.REPAIR_GENERIC);save()},true));
if(phase==='COMPREHENSION')b.append(B('No lo entendí; vuelve al ejemplo',()=>{returnToFullSupport(goal,n.id);if(openDirect(goal,n.id,'COMPREHENSION',directQuestion(goal,n.id,'COMPREHENSION'),null,{trigger:'not_understood'}))return;s.mode='TEACH';save();render()},true));
}
function reportButton(box,goal,nodeId,kind,excerpt,onSent,itemId=''){let holder=E('div'),open=B('Esto está mal',()=>{open.disabled=true;let why=E('textarea');why.placeholder='Opcional: ¿qué está mal?';holder.append(why,B('Enviar reporte',async()=>{let sent=false;await task('Enviando reporte…',async()=>{let text=why.value.trim().slice(0,200);await api('/api/content/report',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:nodeId,kind,item_id:itemId,excerpt:String(excerpt||'').slice(0,600),note:text});goal.flagged_content=[...(goal.flagged_content||[]),{node_id:nodeId,kind,excerpt:String(excerpt||'').slice(0,200),note:text,at:Date.now()}].slice(-30);save();holder.replaceChildren(E('small','Reporte guardado. Gracias: se usará para revisar este contenido.'));sent=true});if(sent&&onSent)onSent()},true))},true);if(studyPut&&studyPut.report){studyPut.report(open,holder);return}box.append(open,holder)}
const SOURCES_VERSION='grounded_sources_v1',SOURCES_NOTICE='El texto se envía a Gemini (Google) para preparar tus lecciones. No pegues información confidencial de tu empresa sin permiso.';
function sourceScope(goal){return {profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id}}
async function fetchSources(goal){const res=await api('/api/sources/list',sourceScope(goal));const list=Array.isArray(res?.sources)?res.sources:[];if(store.goals.includes(goal)){goal.sources_count=list.length;save()}return list}
async function addSource(goal,input){const res=await api('/api/sources/add',{...sourceScope(goal),title:String(input?.title||'').trim(),source_date:String(input?.source_date||'').trim(),text:String(input?.text||'')});if(!res||!res.source||!res.source.source_id)throw policyError('INVALID_SOURCE','La respuesta de la fuente es inválida.');return res}
async function removeSource(goal,sourceId){await api('/api/sources/delete',{...sourceScope(goal),source_id:sourceId});return true}
// content_trust_v1: el contenido que salió sin la segunda revisión lo dice. Sin dato (contenido anterior) no se afirma nada.
const UNCHECKED_TEXT='Sin revisar: esto no pasó por la segunda revisión automática. Si algo no cuadra, compruébalo.',PARTIAL_TEXT='Revisado solo en parte: era demasiado largo para la revisión automática.',FLAGGED_TEXT='La revisión automática encontró dudas aquí. Compruébalo antes de confiar en la respuesta.';
function uncheckedNote(box,...checks){const c=checks.filter(x=>x&&typeof x==='object');const text=c.some(x=>x.doubt===true)?FLAGGED_TEXT:c.some(x=>x.checked===false)?UNCHECKED_TEXT:c.some(x=>x.checked==='partial')?PARTIAL_TEXT:'';if(!text)return null;const p=E('p',text);p.className='unchecked-note';box.append(p);return p}
// La pregunta que trae el mapa para un tema se revisó con su área. Si la duda no señala un tema concreto, vale para todos.
function nodeCheck(goal,id){const c=goalAreas(goal).find(a=>Array.isArray(a.node_ids)&&a.node_ids.includes(id))?.content_check;if(!c||typeof c!=='object')return null;const flagged=Array.isArray(c.flagged)?c.flagged:[];return {checked:c.checked,doubt:flagged.includes(id)||(Number(c.issues)>0&&!flagged.length)}}
function flaggedNote(box,goal,id,phase){if(phase==='DIAGNOSTIC')uncheckedNote(box,nodeCheck(goal,id))}
// Actividad guardada que sustituye a un repaso fallido: conserva la revisión de su lección o la de su área.
function savedCheck(goal,id,question){const l=goal.lessons?.[id];return l&&l.independent===question?l.content_check||null:nodeCheck(goal,id)}
function groundingBadge(box,lesson){
 uncheckedNote(box,lesson?.content_check,lesson?.steps_check);
 const gr=lesson&&lesson.grounding;if(!gr||typeof gr!=='object')return null;
 if(gr.status==='cited'&&Array.isArray(gr.citations)&&gr.citations.length){
  const seen=new Set(),names=[];for(const c of gr.citations){const key=c.source_id||c.title;if(seen.has(key))continue;seen.add(key);names.push(`${c.title}${c.source_date?' ('+c.source_date+')':''}`)}
  const wrap=E('div'),det=E('details');det.append(E('summary','Ver citas'),...gr.citations.map(c=>E('p',`«${c.quote}» — ${c.title}`)));wrap.append(E('p','Con fuente: '+names.join('; ')),det);box.append(wrap);return wrap
 }
 const p=E('p',gr.status==='uncited'?'Sin fuente en este punto':'Generado por el modelo: verifícalo');p.className='ai-note';box.append(p);return p
}
function regenerateWithSources(goal,n){const l=goal.lessons?.[n.id];if(!l)return false;delete goal.lessons[n.id];goal.session.mode='TEACH';save();render();note('Preparo otra versión de esta lección con tus fuentes.');return true}
function sourcesOffer(box,goal,n){
 const l=goal.lessons?.[n.id];if(!l||!(goal.sources_count>0))return null;const status=l.grounding?.status;if(status==='cited')return null;
 const b=B('Regenerar con mis fuentes',()=>regenerateWithSources(goal,n),true);box.append(b);return b
}
async function sourcesView(){
 const goal=g();if(!goal){page='home';render();return}
 app.replaceChildren();nav();const b=block('Fuentes · '+goal.goal);
 b.append(E('p','Pega texto de tus apuntes, normas o fichas técnicas. Las lecciones nuevas se apoyarán en él y citarán el fragmento. Solo texto pegado (sin PDF, fotos ni enlaces).'),E('small',SOURCES_NOTICE));
 const title=E('input'),date=E('input'),text=E('textarea');title.placeholder='Título (3 a 120 caracteres)';date.placeholder='Fecha de la fuente (opcional, AAAA-MM-DD)';text.placeholder='Pega aquí el texto (200 a 200 000 caracteres)';
 b.append(title,date,text,B('Añadir fuente',()=>task('Guardando la fuente…',async()=>{const res=await addSource(goal,{title:title.value,source_date:date.value,text:text.value});note(res.duplicate?'Esa fuente ya estaba guardada.':'Fuente guardada. Las lecciones ya preparadas no cambian: puedes regenerarlas desde cada lección.');render()})));
 const list=block('Fuentes de esta meta');let sources=[];
 try{sources=await fetchSources(goal)}catch(e){list.append(E('p','No se pudo leer la lista de fuentes: '+(e?.message||String(e))));return}
 if(!sources.length)list.append(E('p','Aún no hay fuentes.'));
 for(const x of sources){list.append(E('p',`${x.title}${x.source_date?' · '+x.source_date:''} · ${x.chars<1000?x.chars+' caracteres':Math.round(x.chars/1000)+' mil caracteres'}`),B('Borrar',()=>task('Borrando…',async()=>{if(!confirm('¿Borrar esta fuente?'))return;await removeSource(goal,x.source_id);render()}),true))}
}
function regenerateLesson(goal,n){delete goal.lessons[n.id];goal.session.mode='TEACH';save();render();note('Reporte guardado. Preparo otra versión de esta lección sin ese error.')}
const LESSON_STAGES=[['TEACH','Aprender'],['COMPREHENSION','Comprobar'],['GUIDED','Con apoyo'],['INDEPENDENT','Por tu cuenta'],['INTEGRATE','Aplicar']];
function lessonProgress(goal,nodeId){const mode=goal?.session?.mode,idx=LESSON_STAGES.findIndex(x=>x[0]===mode);if(idx<0){const label=HUMAN_LABELS[mode]||'Actividad';return {stages:[{id:mode||'OTHER',label,state:'current'}],current_label:label}}return {stages:LESSON_STAGES.map(([id,label],i)=>({id,label,state:i<idx?'done':i===idx?'current':'todo'})),current_label:LESSON_STAGES[idx][1]}}
function lessonProgressView(box,goal,n){const p=lessonProgress(goal,n?.id),wrap=E('div'),bar=E('div'),text=E('p'),label=E('span',(n?n.name+' · ':'')+p.current_label);text.append(label);wrap.className='lesson-progress';wrap.setAttribute?.('role','group');wrap.setAttribute?.('aria-label','Progreso de la lección');text.className='lesson-stage';bar.className='lesson-bar';for(const st of p.stages){const seg=E('span');seg.className='lesson-seg is-'+st.state;seg.title=st.label+': '+({done:'hecha',current:'ahora',todo:'pendiente'}[st.state]);bar.append(seg)}wrap.append(text,bar);box.stageEl=label;
 // Lote 1b2 (D5): el aviso «Generado por el modelo» sale de la línea y queda en «⋯»; aquí solo «IA» con texto completo accesible.
 const lesson=n&&goal&&goal.lessons?goal.lessons[n.id]:null;if(lesson&&lesson.grounding?.status!=='cited'){const ia=E('span','IA');ia.className='ai-mark';ia.setAttribute?.('aria-label','Generado por el modelo: verifícalo');ia.title='Generado por el modelo: verifícalo';text.append(ia);if(box.studyMenu)box.studyMenu.put(E('small','Generado por el modelo: verifícalo'))}
 box.append(wrap);return wrap}
function verdictInfo(status){const st=resultStatus(status);if(st==='CORRECT')return {cls:'good',head:'Correcto'};if(st==='PARTIAL')return {cls:'bad',head:'Casi: falta una parte'};if(LEARNING_FAILURE_STATUSES.has(st))return {cls:'bad',head:'No es correcto'};return {cls:'unknown',head:'Sin evaluar'}}
function verdictPanel(assessment){const info=verdictInfo(assessment?.status),panel=E('div'),head=E('p',info.head);panel.className='verdict '+info.cls;panel.setAttribute?.('role','status');head.className='verdict-head';panel.append(head,X('p',assessment.feedback));if(assessment.hint)panel.append(X('p',`Pista: ${assessment.hint}`));return panel}
// Borradores de respuesta con razonamiento y confianza (lote 2d, punto 9).
// Lote 2d 9: el borrador guarda también el razonamiento y la confianza (formato 2, JSON). Un borrador antiguo, en texto plano, se lee como respuesta.
const DRAFT_FORMAT=2;
function draftReadFields(profileId,activityId){const raw=draftLoad(profileId,activityId);if(!raw)return {text:'',reasoning:'',confidence:''};try{const o=JSON.parse(raw);if(o&&typeof o==='object'&&o.v===DRAFT_FORMAT)return {text:String(o.text||''),reasoning:String(o.reasoning||''),confidence:String(o.confidence||'')}}catch{}return {text:raw,reasoning:'',confidence:''}}
function draftWriteFields(profileId,activityId,f){let text=String(f.text||'').slice(0,1800),reasoning=String(f.reasoning||'').slice(0,1200);const confidence=String(f.confidence??'');if(!text.trim()&&!reasoning.trim()&&!confidence)return draftSave(profileId,activityId,'');let json=JSON.stringify({v:DRAFT_FORMAT,text,reasoning,confidence});while(json.length>DRAFT_MAX&&(text||reasoning)){if(reasoning.length>=text.length)reasoning=reasoning.slice(0,-20);else text=text.slice(0,-20);json=JSON.stringify({v:DRAFT_FORMAT,text,reasoning,confidence})}return draftSave(profileId,activityId,json)}
function bindDraftFields(field,reasoning,confidence,profileId,activityId){const saved=draftReadFields(profileId,activityId);if(saved.text)field.value=saved.text;if(saved.reasoning)reasoning.value=saved.reasoning;if(saved.confidence&&confidence)confidence.value=saved.confidence;const save=()=>draftWriteFields(profileId,activityId,{text:field.value,reasoning:reasoning.value,confidence:confidence?confidence.value:''});field.oninput=save;reasoning.oninput=save;if(confidence)confidence.onchange=save;return saved}
// Lote 2b2 C (session_close_v1): toda sesión termina en su pantalla de cierre: lo que ya puedes hacer (con su prueba),
// lo recordado tras varios días, qué viene mañana y cuándo volver. Solo lee lo registrado hoy: no llama al modelo,
// no califica y no crea evidencia ni exposición. «¿Cuándo?» usa el recordatorio existente (/api/reminders).
const SESSION_CLOSE_VERSION='session_close_v1',CLOSE_SNOOZE_MS=7*86400000,CLOSE_DAY_MS=86400000,CLOSE_RECALL_MIN_DAYS=3,CLOSE_DAYS=[0,1,2,3,4,5,6],CLOSE_TIMES=['13:00','20:00'];
// Lote 2d 5 c: lo de hoy en el cierre cuenta desde el inicio de la sesión (su started_at) si cruzó medianoche; la racha sigue por día local.
const CLOSE_SESSION_WINDOW_MS=6*3600000;
function closeSince(goal,at=now()){const day=localDayStart(at),started=Number(goal.daily?.started_at);return Number.isFinite(started)&&started>0&&at-started<=CLOSE_SESSION_WINDOW_MS?Math.min(day,started):day}
function closeToday(goal,at=now()){const since=closeSince(goal,at);return (goal.events||[]).filter(e=>e&&e.node_id&&e.type==='EVIDENCE'&&!e.audit_only&&!e.correction_of&&Number(e.timestamp??e.at)>=since)}
// Lote 2b4 1a: lo que ubicó el diagnóstico no es dominio: sus aciertos no son logros ni «con apoyo».
// Lote 2b4 1e: «con al menos una respuesta hoy» = cualquier respuesta de estudio de hoy (misma regla que la racha).
// Lote 2d 7: una corrección aceptada (evidencia de hoy que corrige la evaluación) cuenta como respuesta del día, sin acreditar
// independencia: no entra en closeToday, así que no es logro ni «sin ayuda». Un «No sé» corregido sigue sin contar.
function closeCorrectionToday(e,since){return Boolean(e)&&e.type==='EVIDENCE'&&Boolean(e.correction_of)&&e.audit_only!==true&&e.study_counted!==false&&resultStatus(e.result??e.status)!=='UNKNOWN'&&Number(e.timestamp??e.at)>=since}
function closeAnsweredToday(goal,at=now()){const since=localDayStart(at);return (goal.events||[]).some(e=>(isStudyAnswer(e)||closeCorrectionToday(e,since)||(e&&e.type==='MISSION_REPORTED'))&&Number(e.timestamp??e.at)>=since)}
function closeLearning(goal,at=now()){return closeToday(goal,at).filter(e=>e.evidence_role!=='diagnostic'&&e.evidence_role!=='evaluation')}
function closeCorrect(goal,at=now()){return closeLearning(goal,at).filter(e=>resultStatus(e.result??e.status)==='CORRECT')}
// Lote 2d 5 b: por tema, el último resultado de hoy decide. Logro = el último es un acierto; si no, «Vas avanzando en».
function closeRichItems(goal,at=now()){
 const byNode=new Map();for(const e of closeLearning(goal,at)){const list=byNode.get(e.node_id)||[];list.push(e);byNode.set(e.node_id,list)}
 const out=[];
 for(const [id,evs] of byNode){
  const ordered=[...evs].sort((a,b)=>Number(a.timestamp??a.at)-Number(b.timestamp??b.at)),ok=ordered.filter(e=>resultStatus(e.result??e.status)==='CORRECT');
  const n=(goal.nodes||[]).find(x=>x.id===id);if(!ok.length||!n)continue;
  out.push({node_id:id,text:n.outcome||n.name,unaided:ok.some(e=>e.is_independent===true&&!(Number(e.help_used)>0)),achieved:resultStatus(ordered.at(-1).result??ordered.at(-1).status)==='CORRECT',confirmed:verified(goal,id)});
 }
 return out
}
// Lo que ya puedes hacer: temas cuyo último resultado de hoy es un acierto. Sin ayuda primero; máximo tres. No llama al modelo.
function closeAchievements(goal,at=now()){return closeRichItems(goal,at).filter(x=>x.achieved).map(x=>({text:x.text,unaided:x.unaided})).sort((a,b)=>Number(b.unaided)-Number(a.unaided)).slice(0,3)}
function closeCanDo(goal,at=now()){return closeAchievements(goal,at).map(x=>x.text)}
// Prueba honesta para el pie: «sin ayuda» si hubo un acierto independiente; si no, «con apoyo». Siempre queda por confirmar otro día.
const CLOSE_PROOF_UNAIDED='Lo resolviste sin ayuda una vez; falta confirmarlo otro día.',CLOSE_PROOF_SUPPORTED='Lo resolviste con apoyo; falta confirmarlo otro día.';
// Lote 2f 8: sin ningún tema resuelto hoy (la última respuesta de cada tema falló), la frase no dice que se resolvió.
const CLOSE_PROOF_NONE='Hoy aún no hay un acierto que confirmar.';
function closeProof(goal,at=now()){const ok=closeCorrect(goal,at);if(!ok.length)return 'Hoy no hubo aciertos que probar: falta confirmarlo otro día.';return ok.some(e=>e.is_independent===true&&!(Number(e.help_used)>0))?CLOSE_PROOF_UNAIDED:CLOSE_PROOF_SUPPORTED}
// Lo recordaste N días después: un repaso de hoy, acertado sin ayuda, con ≥3 días desde la última exposición (dato real del repaso).
function closeRecall(goal,at=now()){
 const since=localDayStart(at);let best=null;
 for(const r of goal.reviews||[]){if(!r||!Array.isArray(r.history))continue;
  for(const h of r.history){if(!h||h.pass!==true||!(Number(h.at)>=since)||Number(h.help_used)>0)continue;
   const days=Math.floor(Number(h.delay_ms_from_last_exposure)/CLOSE_DAY_MS);
   if(Number.isFinite(days)&&days>=CLOSE_RECALL_MIN_DAYS&&(!best||days>best.days)){const n=(goal.nodes||[]).find(x=>x.id===r.id);best={days,name:n?.name||''}}}}
 return best
}
// Mañana: el repaso programado NO muestra su pregunta (arruinaría la prueba de memoria); se nombra el tema. Si el siguiente
// tema ya tiene una predicción guardada, se usa esa. No se califica ni cuenta como exposición.
function closeTomorrow(goal,at=now()){
 const finMañana=localDayAfter(localDayAfter(at)),r=(goal.reviews||[]).filter(x=>x&&Number.isFinite(x.due)&&x.due<finMañana).sort((a,b)=>a.due-b.due)[0];
 if(r){const n=(goal.nodes||[]).find(x=>x.id===r.id);return {review:true,topic:n?.name||'un repaso'}}
 const next=nextNode(goal);if(!next)return null;
 const l=goal.lessons&&goal.lessons[next.id],pred=l&&String(l.prediction_prompt||'').trim();
 return pred?{prediction:pred}:{topic:next.name}
}
function closeTomorrowText(t){if(!t)return 'Mañana: lo siguiente de tu ruta.';if(t.review)return 'Mañana: repasamos «'+t.topic+'».';if(t.prediction)return 'Mañana: '+t.prediction;return 'Mañana: seguimos con '+t.topic+'.'}
function closeSnoozed(at=now()){return (Number(store.motivation?.reminder_snooze_until)||0)>at}
function closeSnooze(at=now()){store.motivation={...(store.motivation&&typeof store.motivation==='object'?store.motivation:{}),version:MOTIVATION_VERSION,reminder_snooze_until:at+CLOSE_SNOOZE_MS};save()}
// Lote 2d 2: guardar la hora NO avisa por sí sola; prepara un calendario que hay que añadir. Por eso el texto solo dice
// «Falta un paso» cuando el enlace se acaba de crear en esta visita; si ya existía, dice «si ya lo añadiste».
let closeCalendar=null;// {profile, path, date}: enlace creado al elegir hora en este día
const closeHM=(h,m)=>String(h).padStart(2,'0')+':'+String(m??0).padStart(2,'0');
function closeWhenBlock(box,goal,at=now(),terminar=null){
 box.append(E('small','Cuándo: cargando…'));
 const guardar=async hora=>{await taskWhenFree('Guardando el recordatorio…',async()=>{try{const d=await api('/api/reminders/save',reminderPayload(hora,CLOSE_DAYS,false));if(d&&d.link_path&&activeProfile){reminderLink={profile:activeProfile.profile_id,path:d.link_path};closeCalendar={profile:activeProfile.profile_id,path:d.link_path,date:dailyDate(at)}}render()}catch(e){box.replaceChildren(E('p','No pude guardar el recordatorio desde aquí.'),E('small','O pon una alarma en tu teléfono a las '+hora+'.'))}})};
 api('/api/reminders/get',{}).then(d=>{box.replaceChildren();const st=d&&d.settings;
  if(d&&d.configured&&st&&st.enabled){
   const cuando=closeHM(st.hour,st.minute),fresco=closeCalendar&&closeCalendar.profile===activeProfile?.profile_id&&closeCalendar.date===dailyDate(at)?closeCalendar:null;
   if(fresco){
    // Lote 2e C: con «Añadir a mi calendario» el principal es ese; «Terminar» pasa a secundario.
    if(terminar)terminar.className='quiet';
    const u=reminderUrls(fresco.path);
    box.append(E('p','Falta un paso: añade el calendario para que tu iPhone te avise.'),B('Añadir a mi calendario',()=>{globalThis.location.href=u.webcal||u.url}),E('p','Solo funciona si tu teléfono puede ver el servidor.'));
   }else{
    box.append(E('p',`Recordatorio puesto a las ${cuando} en tu calendario, si ya lo añadiste.`));
    const no=B('No me llega',()=>{page='preferences';render()},true);no.className='quiet link-quiet';box.append(no);
   }
   box.append(E('small',`O pon una alarma en tu teléfono a las ${cuando}.`));
   return
  }
  if(closeSnoozed(at)){box.append(E('small','Sin recordatorio por ahora.'));return}
  box.append(E('p','¿A qué hora vuelves?'));
  const fila=E('div');fila.className='close-hours';for(const hora of CLOSE_TIMES)fila.append(B(hora,()=>guardar(hora),true));
  fila.append(B('Otra hora',()=>{const hoy=E('input');hoy.type='time';box.append(hoy,B('Guardar hora',()=>{if(hoy.value)guardar(hoy.value)},true))},true));box.append(fila);
  box.append(E('small','O pon una alarma en tu teléfono a la hora que elijas.'));
  const ahora=B('Ahora no',()=>{closeSnooze(at);render()},true);ahora.className='quiet link-quiet';const lineaAhora=E('p');lineaAhora.append(ahora);box.append(lineaAhora);
 }).catch(()=>{box.replaceChildren(E('small','No se pudo leer el recordatorio. Pon la alarma en tu teléfono.'))});
 return box
}
function closeAchievementLines(sec,goal,at){
 // expert_today_v1: una etapa con ayuda declarada o «No sé» no deja evidencia, pero el día sí tuvo trabajo.
 const stage=(goal.events||[]).filter(e=>e&&e.type==='EXPERT_STAGE_DONE'&&Number(e.at)>=closeSince(goal,at)).at(-1);
 if(stage){const c=(goal.cases||[]).find(x=>x&&x.case_id===stage.case_id);sec.append(X('p',c?`Avanzaste en tu caso «${c.title}».`:'Avanzaste en tu caso práctico.'));if(!closeLearning(goal,at).length)return}
 // Lote 2b6: máximo dos líneas de logro; si hay más, «y N más». Lote 2d 5 a/b: sin aciertos de hoy, lo dice el texto de hoy;
 // «Lo que ya puedes hacer» solo con un logro sin ayuda; lo demás va a «Vas avanzando en».
 const all=closeRichItems(goal,at),logros=all.filter(x=>x.achieved);
 if(!all.length){
  const learn=closeLearning(goal,at);
  // Lote 2f 9: un tema solo enseñado hoy, o respondido con «No sé», se nombra como visto y queda para mañana.
  const visto=(id)=>{const n=(goal.nodes||[]).find(x=>x.id===id);sec.append(X('p',`Hoy viste ${n?.name||goal.goal}. Mañana lo intentas.`))};
  const expo=(goal.events||[]).filter(e=>e&&e.type==='TEACHING_EXPOSURE'&&Number(e.at)>=localDayStart(at)).at(-1);
  if(!learn.length&&!closeAnsweredToday(goal,at)&&expo){visto(expo.node_id);return}
  if(learn.length&&learn.every(e=>resultStatus(e.result??e.status)==='UNKNOWN')){visto(learn.at(-1).node_id);return}
  if(!learn.length&&closeAnsweredToday(goal,at)){const corr=(goal.events||[]).filter(e=>closeCorrectionToday(e,localDayStart(at))).sort((a,b)=>Number(a.timestamp??a.at)-Number(b.timestamp??b.at)).at(-1),n=(goal.nodes||[]).find(x=>x.id===corr?.node_id);sec.append(X('p',`Hoy trabajaste en ${n?.name||goal.goal}.`));return}
  if(!learn.length){const b=(goal.daily?.plan||[]).find(x=>x&&x.kind==='learn'&&x.node_id),next=nextNode(goal),id=b?.node_id||goal.session?.node||next?.id,n=(goal.nodes||[]).find(x=>x.id===id);sec.append(X('p',`Hoy no respondiste preguntas. Cuando quieras, seguimos con ${n?.name||goal.goal}.`));return}
  const last=[...learn].sort((a,b)=>Number(a.timestamp??a.at)-Number(b.timestamp??b.at)).at(-1),n=(goal.nodes||[]).find(x=>x.id===last.node_id);
  sec.append(X('p',`Hoy trabajaste en ${n?.name||goal.goal}.`));return
 }
 const mostrar=[...logros.filter(x=>x.unaided),...logros.filter(x=>!x.unaided),...all.filter(x=>!x.achieved)].slice(0,2);
 const sinAyuda=mostrar.filter(x=>x.achieved&&x.unaided),avanzo=mostrar.filter(x=>!(x.achieved&&x.unaided));
 // Lote 2e C: «y N más» va en el primer grupo de logros, junto a la lista y antes de la frase de prueba.
 let pendienteMas=all.length>mostrar.length?all.length-mostrar.length:0;
 if(sinAyuda.length){const grupo=E('div');grupo.className='close-group';grupo.append(E('p','Lo que ya puedes hacer:'));for(const x of sinAyuda)grupo.append(X('p',`✓ ${x.text} · sin ayuda`,'close-item'));if(pendienteMas){grupo.append(E('p',`y ${pendienteMas} más`));pendienteMas=0}grupo.append(Object.assign(E('p',sinAyuda.every(x=>x.confirmed)?'Lo confirmaste otro día.':CLOSE_PROOF_UNAIDED),{className:'close-proof'}));sec.append(grupo)}
 if(avanzo.length){const grupo=E('div');grupo.className='close-group';grupo.append(E('p','Vas avanzando en:'));for(const x of avanzo)grupo.append(X('p',`${x.text} · ${x.achieved||!x.unaided?'con apoyo':'sin ayuda antes de la última respuesta'}`,'close-item'));if(pendienteMas){grupo.append(E('p',`y ${pendienteMas} más`));pendienteMas=0}grupo.append(Object.assign(E('p',avanzo.some(x=>x.achieved)?CLOSE_PROOF_SUPPORTED:CLOSE_PROOF_NONE),{className:'close-proof'}));sec.append(grupo)}
 if(pendienteMas)sec.append(E('p',`y ${pendienteMas} más`));
}
function placedProvenToday(goal,at=now()){const since=localDayStart(at),shown=new Set(closeCorrect(goal,at).map(e=>e.node_id));return new Set((goal.events||[]).filter(e=>e&&e.type==='PLACEMENT_SKIP'&&e.basis==='probed'&&Number(e.at)>=since&&!shown.has(e.node_id)).map(e=>e.node_id)).size}
// Pantalla de cierre (página session_close): ordenada de arriba abajo; cabe en 390×844 con tres logros.
function sessionCloseCard(box,goal,at=now()){
 briefRefillSoon(goal);
 if(closeAnsweredToday(goal,at))markSessionClosed(at);// lote 2d 6: solo una respuesta propia de hoy cierra el día (un «No sé» no)
 const sec=E('section'),rec=closeRecall(goal,at),extra=Number(goal.daily?.extra_due)||0;
 const answered=closeAnsweredToday(goal,at);sec.className='session-close';sec.append(E('h3',answered?'Listo por hoy ✓':'Sesión terminada'));
 if(rec)sec.append(E('p',`Lo recordaste ${rec.days} días después`),E('p',`${rec.name}, sin ayuda.`));
 closeAchievementLines(sec,goal,at);
 const placed=placedProvenToday(goal,at);if(placed>0)sec.append(E('p',`El diagnóstico ubicó ${placed} ${placed===1?'tema que parece que ya conoces; lo confirmaremos en los repasos.':'temas que parece que ya conoces; los confirmaremos en los repasos.'}`));
 sec.append(E('p',closeTomorrowText(closeTomorrow(goal,at))));
 if(extra>0)sec.append(E('p',extra===1?'Queda 1 repaso para otro día.':`Quedan ${extra} repasos para otro día.`));
 const terminar=B('Terminar',()=>{page='dashboard';render()});const when=E('div');sec.append(when);closeWhenBlock(when,goal,at,terminar);
 const acciones=E('div');acciones.className='close-actions';acciones.append(terminar,seguirOtroMas(goal));sec.append(acciones);
 // Lote 4 supervisión B: la oferta de misión va debajo de «Terminar» y «Seguir otros 5 minutos», como línea discreta.
 missionOfferLine(sec,goal,at);
 box.append(sec);return sec
}
// Lote 2b7 3: «Seguir otros 5 minutos» espera a la acción en curso y no se duplica con dos toques.
function seguirOtroMas(goal){const b=B('Seguir otros 5 minutos',null,true),go=answerGate(()=>[b],'',()=>{dailyMore(goal);dailyNext(goal)});b.onclick=()=>go();return b}
// Hoy cuando la sesión ya está cerrada: «Listo por hoy ✓», lo de mañana y «Seguir otros 5 minutos».
function hoyDayDone(box,goal,at=now()){
 if(closeAnsweredToday(goal,at))markSessionClosed(at);// lote 2d 6: solo una respuesta propia de hoy cierra el día (un «No sé» no)
 box.append(E('p',closeAnsweredToday(goal,at)?'Listo por hoy ✓':'Sesión terminada'),E('p',closeTomorrowText(closeTomorrow(goal,at))),seguirOtroMas(goal));
 return box
}
// Página propia de cierre (render): pantalla de estudio, sin barra de pestañas; «Hasta mañana» vuelve a Hoy.
function sessionClosePage(){const goal=g();if(!goal){page='home';render();return}app.replaceChildren();setStudyMode(true);const box=E('section');box.className='box activity-panel study-panel';app.append(box);sessionCloseCard(box,goal)}
const MOTIVATION_VERSION='motivation_v1',MIN_STUDY_ANSWERS=3,DAILY_TARGETS=Object.freeze([5,10,20]),DEFAULT_DAILY_TARGET=10;
const localDayStart=ts=>{const d=new Date(ts);return new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime()};
const localDayAfter=ts=>{const d=new Date(ts);return new Date(d.getFullYear(),d.getMonth(),d.getDate()+1).getTime()};
const localDayBefore=ts=>{const d=new Date(ts);return new Date(d.getFullYear(),d.getMonth(),d.getDate()-1).getTime()};
function studyEventTime(e){const t=Number(e&&(e.timestamp??e.at));return Number.isFinite(t)?t:null}
// Una respuesta de estudio es algo que la persona contestó: acierto o fallo, una vez por ítem (study_effort_v1).
// No cuentan «No sé» (UNKNOWN), lecturas, auditorías ni correcciones. Solo alimenta racha y meta diaria: no crea evidencia.
const STUDY_ANSWER_TYPES=Object.freeze(['DIRECT_CHECK','STEP_CHECK','DISCRIMINATION','COMPOSITION','CONFIRMATION']);
function isStudyAnswer(e){if(!e||typeof e!=='object')return false;const status=resultStatus(e.result??e.status);if(status==='UNKNOWN')return false;if(e.type==='EVIDENCE'){if(e.audit_only===true||e.study_counted===false||e.correction_of)return false;if(e.evidence_role==='diagnostic')return true;return e.evidence_role==='learning'&&e.error_type!=='lack_of_exposure'}if(e.type==='FADED_STEP')return true;return STUDY_ANSWER_TYPES.includes(e.type)}
// Cada respuesta cuenta una vez: la clave es el ítem (o el intento) dentro de cada meta.
function studyAnswerEvents(source){const out=[];for(const goal of (source&&source.goals)||[]){const seen=new Set();for(const e of (goal&&goal.events)||[]){if(!isStudyAnswer(e))continue;const key=e.item_id||e.attempt_id||null;if(key){if(seen.has(key))continue;seen.add(key)}out.push(e)}}return out}
function studyAnswers(store,dayStart,dayEnd){let n=0;for(const e of studyAnswerEvents(store)){const t=studyEventTime(e);if(t!==null&&t>=dayStart&&t<dayEnd)n++}return n}
function studyAnswerDays(store){const days=new Map();for(const e of studyAnswerEvents(store)){const t=studyEventTime(e);if(t===null)continue;const k=localDayStart(t);days.set(k,(days.get(k)||0)+1)}return days}
function dailyTarget(source=store){const t=source&&source.motivation&&Number(source.motivation.target);return DAILY_TARGETS.includes(t)?t:DEFAULT_DAILY_TARGET}
function setDailyTarget(target){const t=Number(target);if(!DAILY_TARGETS.includes(t))return false;store.motivation={...(store.motivation&&typeof store.motivation==='object'?store.motivation:{}),version:MOTIVATION_VERSION,target:t};save();return true}
// Lote 2 (día cumplido): cerrar una sesión también cuenta el día. Los días ya contados no cambian: solo se suman días.
function closedSessionDays(source){const list=Array.isArray(source?.motivation?.closed_days)?source.motivation.closed_days:[];return new Set(list.map(Number).filter(Number.isFinite))}
function markSessionClosed(at=now()){const k=localDayStart(at),list=Array.isArray(store.motivation?.closed_days)?store.motivation.closed_days:[];if(list.includes(k))return false;store.motivation={...(store.motivation&&typeof store.motivation==='object'?store.motivation:{}),version:MOTIVATION_VERSION,closed_days:[...list,k].slice(-400)};save();return true}
// Racha: un día cuenta con al menos MIN_STUDY_ANSWERS respuestas; se admite un día sin estudio por cada 7 (dos huecos a menos de 7 días la rompen). Hoy sin estudiar todavía no es un hueco.
function streak(source,at,target){
 at=Number.isFinite(at)?at:now();target=DAILY_TARGETS.includes(Number(target))?Number(target):DEFAULT_DAILY_TARGET;
 const days=studyAnswerDays(source),today=localDayStart(at),todayCount=days.get(today)||0,closed=closedSessionDays(source),counted=k=>(days.get(k)||0)>=MIN_STUDY_ANSWERS||closed.has(k);
 const first=[...new Set([...days.keys(),...closed])].filter(k=>k<=today&&counted(k)).sort((a,b)=>a-b)[0];let run=0,best=0,lastGap=-Infinity;// Lote 3d 4: un día cerrado sin respuestas también empieza la racha
 if(first!==undefined){let d=first,idx=0;while(d<=today){if(counted(d)){run++;best=Math.max(best,run)}else if(d!==today&&run>0){if(idx-lastGap>=7)lastGap=idx;else{run=0;lastGap=-Infinity}}d=localDayAfter(d);idx++}}
 const week=[];let d=today;for(let i=0;i<7;i++){week.unshift(counted(d));d=localDayBefore(d)}
 return {version:MOTIVATION_VERSION,today:todayCount,target,today_done:todayCount>=target,current:run,best,week};
}
let dailyMilestone=null;
function dailyKey(at){return String(localDayStart(at))}
// Registra (una vez por día) que se cumplió la meta. El panel se ve hasta la siguiente respuesta; nada se pierde ni se castiga.
function motivationTick(at=now()){if(!activeProfile?.profile_id||!dailyTargetOn())return false;// Lote 2b4 3: sin meta encendida no hay hito.
const info=streak(store,at,dailyTarget());if(!info.today_done||(store.motivation&&store.motivation.celebrated_day===dailyKey(at)))return false;store.motivation={...(store.motivation&&typeof store.motivation==='object'?store.motivation:{}),version:MOTIVATION_VERSION,target:dailyTarget(),celebrated_day:dailyKey(at)};dailyMilestone={day:dailyKey(at),answers:info.today};save();return true}
function dailyMilestoneActive(at=now()){if(!dailyMilestone||dailyMilestone.day!==dailyKey(at))return false;const start=localDayStart(at);return studyAnswers(store,start,localDayAfter(start))===dailyMilestone.answers}
function streakText(info){return 'Racha: '+info.current+(info.current===1?' día':' días')}
function streakNav(bar){const info=streak(store,now(),dailyTarget()),wrap=E('span'),dots=E('span'),names=['hace 6 días','hace 5 días','hace 4 días','hace 3 días','hace 2 días','ayer','hoy'];wrap.className='nav-streak';wrap.setAttribute?.('role','img');wrap.setAttribute?.('aria-label',streakText(info)+'. Últimos 7 días con constancia: '+info.week.map((on,i)=>names[i]+(on?' sí':' no')).join(', '));dots.className='streak-dots';info.week.forEach((on,i)=>{const dot=E('i');dot.className='streak-dot'+(on?' is-on':'');dot.title=names[i]+(on?': estudiaste':': sin estudio');dots.append(dot)});wrap.append(E('span',streakText(info)),dots);bar.append(wrap);return wrap}
// Lote 2b2 E: la meta de respuestas (5/10/20) es opcional. Apagada para perfiles nuevos; conservada para quien ya la cambió
// (si había una meta guardada y no hay marca explícita, sigue encendida). Vive en Preferencias, no en Hoy ni en Mi camino.
function dailyTargetOn(source=store){const m=source&&source.motivation;if(!m||typeof m!=='object')return false;if(typeof m.target_on==='boolean')return m.target_on;return DAILY_TARGETS.includes(Number(m.target))&&Number(m.target)!==DEFAULT_DAILY_TARGET}
function dailyTargetBlock(){
 const on=dailyTargetOn(),box=block('Meta de respuestas (opcional)');
 if(!on){box.append(E('p','Apagada. Hoy y Mi camino no muestran contadores de respuestas.'),B('Activar la meta',()=>{store.motivation={...(store.motivation&&typeof store.motivation==='object'?store.motivation:{}),version:MOTIVATION_VERSION,target_on:true,target:dailyTarget()};save();render()},true));return box}
 const info=streak(store,now(),dailyTarget()),t=DAILY_TARGETS,next=t[(t.indexOf(dailyTarget())+1)%t.length];
 box.append(E('p',`Hoy llevas ${Math.min(info.today,info.target)} de ${info.target} respuestas (meta de ${info.target} al día).`));
 box.append(B('Cambiar a '+next+' respuestas',()=>{store.motivation={...store.motivation,version:MOTIVATION_VERSION,target_on:true,target:next};save();render()},true),B('Apagar la meta',()=>{store.motivation={...store.motivation,version:MOTIVATION_VERSION,target_on:false};save();render()},true));
 return box
}
function dailyMilestoneView(){if(!dailyMilestoneActive())return false;const panel=E('section');panel.className='milestone';panel.setAttribute?.('role','status');panel.append(E('h3','Meta de hoy cumplida'),E('p',dailyMilestone.answers+(dailyMilestone.answers===1?' respuesta hoy':' respuestas hoy')));app.append(panel);return true}
let milestone=null;
function makeMilestone(goal,id,event){if(!event||event.result!=='CORRECT')return null;const events=Array.isArray(goal.events)?goal.events:[];let from=0;for(const e of events)if(e&&e.type==='TEACHING_EXPOSURE'&&e.node_id===id&&typeof e.at==='number')from=Math.max(from,e.at);const seenAttempts=new Set(),unaided=effectiveEvidence(events.filter(e=>e&&e.type==='EVIDENCE'&&e.node_id===id)).filter(e=>{if(resultStatus(e.result??e.status)!=='CORRECT'||e.is_independent!==true||hintBlocksIndependence(e)||e.corrected===true||!e.attempt_id||seenAttempts.has(e.attempt_id)||(Number(e.timestamp??e.at)||0)<from)return false;seenAttempts.add(e.attempt_id);return true}).length,review=(goal.reviews||[]).find(r=>r&&r.id===id),node=goal.nodes.find(x=>x.id===id);return {goal_id:goal.id,node_id:id,attempt_id:event.attempt_id,awaiting_delayed:awaitingDelayed(goal,id),name:node?.name||id,supported:Number(event.help_used)>0,unaided,next_review:review&&Number.isFinite(review.due)?review.due:null,next_reason:review?reviewReasonText(review):''}}
// Lote 6 (decisión de producto): «Repaso hecho» con solo «Seguir» no se pinta si el plan de hoy ya tiene otro bloque pendiente.
// El repaso sigue registrado y su próxima fecha se ve en Hoy.
function reviewMilestoneSkippable(goal,m){if(!m||m.awaiting_delayed)return false;const d=dailyToday(goal);return Boolean(d)&&d.plan.slice(d.index+1).some(b=>b&&b.status==='pending')}
function milestoneActive(goal){if(!milestone||milestone.goal_id!==goal?.id)return false;const last=(Array.isArray(goal.events)?goal.events:[]).filter(e=>e&&e.type==='EVIDENCE').pop();return Boolean(last&&last.attempt_id===milestone.attempt_id)}
function milestoneView(box){if(!milestone)return false;const panel=milestonePanel(milestone);panel.append(B('Seguir',()=>{milestone=null;render()}));box.append(panel);return true}
const DRAFT_PREFIX='ls-draft:',DRAFT_MAX=4000;
function draftKey(profileId,activityId){return profileId&&activityId?DRAFT_PREFIX+String(profileId)+':'+String(activityId):null}
function draftActivityId(question,nodeId,phase){const q=question&&typeof question==='object'?question:{},explicit=q.activity_contract&&q.activity_contract.activity_id||q.activity_id;if(explicit)return String(explicit);const prompt=String(q.prompt||'');let hash=0;for(let i=0;i<prompt.length;i++)hash=(hash*31+prompt.charCodeAt(i))>>>0;return nodeId&&prompt?String(nodeId)+':'+String(phase)+':'+hash.toString(36):null}
function draftLoad(profileId,activityId){const k=draftKey(profileId,activityId);if(!k)return '';try{const v=localStorage.getItem(k);return typeof v==='string'?v:''}catch{return ''}}
function draftSave(profileId,activityId,text){const k=draftKey(profileId,activityId);if(!k)return false;try{const t=String(text==null?'':text);if(t.trim())localStorage.setItem(k,t.slice(0,DRAFT_MAX));else localStorage.removeItem(k);return true}catch{return false}}
function draftClear(profileId,activityId){const k=draftKey(profileId,activityId);if(!k)return false;try{localStorage.removeItem(k);return true}catch{return false}}
function bindDraft(field,profileId,activityId){const saved=draftLoad(profileId,activityId);if(saved)field.value=saved;field.oninput=()=>{draftSave(profileId,activityId,field.value)};return saved}
// Vista de estudio (lote 1b): la actividad nueva empieza arriba con el encabezado enfocado; repintar la misma no mueve nada.
let studyFocusKey=null;
function studyFocusActivity(key,heading){if(!key||key===studyFocusKey)return;studyFocusKey=key;const go=()=>{try{globalThis.scrollTo?.(0,0)}catch{}try{heading?.focus?.({preventScroll:true})}catch{}};if(typeof globalThis.setTimeout==='function')setTimeout(go,0);else go()}
// El resultado se lleva a la vista con «Siguiente» incluido; con movimiento reducido no hay desplazamiento animado.
// Al repintar la misma actividad la página se vacía un instante y el navegador la sube: se devuelve a donde estaba.
function keepStudyScroll(){const key=studyFocusKey,y=Number(globalThis.scrollY)||0;if(!key||y<=0||typeof globalThis.setTimeout!=='function')return;setTimeout(()=>{if(studyFocusKey===key)try{globalThis.scrollTo?.(0,y)}catch{}},0)}
function scrollResultIntoView(el){try{const reduce=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;el?.scrollIntoView?.({block:'end',behavior:reduce?'auto':'smooth'})}catch{}}
function renderQuestion(box,question,id,phase,role='unspecified'){
 if(!question||typeof question!=='object'||!String(question.prompt||'').trim()){box.append(E('p','La actividad no está disponible porque sus datos están incompletos.'));return {ok:false,error:'INVALID_QUESTION'}}
 let goal=g(),answer=E('textarea'),feedback=E('div'),activity=activityContract(question,id,role),attemptId=newId('attempt');flaggedNote(box,goal,id,phase);let heading=X('h3',question.prompt);heading.tabIndex=-1;box.append(heading);if(question.example_overlap===true)box.append(E('small','Se parece al ejemplo: cuenta como práctica, no como prueba sin ayuda.'));if(DIFFICULTY_PHASES.includes(phase)&&PRACTICE_BANDS.includes(question.difficulty_band))box.append(difficultyLine(question.difficulty_band,question.difficulty_reason));
 answer.placeholder='Tu idea y por qué. No hace falta que sea perfecta.';const draftProfile=activeProfile?.profile_id||goal.profile_id||null,draftActivity=draftActivityId(question,id,phase);studyFocusActivity(draftActivity,heading);let reasoning=E('textarea'),confidence=confidenceSelect(),more=E('details');more.className='think-aloud';more.append(E('summary','Piensa en voz alta · ¿Qué tan seguro estás?'),reasoning,confidence);{const saved=bindDraftFields(answer,reasoning,confidence,draftProfile,draftActivity);if(saved.reasoning||saved.confidence)more.open=true}reasoning.placeholder='Opcional: piensa en voz alta. ¿Cómo lo razonaste? ¿Qué dudas tienes?';
 let run=answerGate(()=>[submit,dontKnow],'',async raw=>{
  let text=String(raw||'').trim();if(!text)throw Error('Escribe una idea o elige «No sé».');let reasoningText=String(reasoning.value||'').trim().slice(0,1200),learnerConfidence=normalizeLearnerConfidence(confidence.value);
  submit.disabled=true;dontKnow.disabled=true;feedback.replaceChildren(Object.assign(E('p','Analizando tu respuesta… puede tardar unos segundos. Lo escrito se queda aquí.'),{className:'waiting'}));let assessment;try{assessment=await api('/api/evaluate',{question,answer:text,phase,attempt_id:attemptId,activity,reasoning:reasoningText,learner_confidence:learnerConfidence})}catch(e){submit.disabled=false;dontKnow.disabled=false;feedback.replaceChildren();throw e}markDraftForAttempt(attemptId,draftProfile,draftActivity);if(goal!==g()||goal.session.node!==id||goal.session.mode!==phase)return;answer.disabled=true;submit.disabled=true;dontKnow.disabled=true;reasoning.disabled=true;confidence.disabled=true;submit.hidden=true;dontKnow.hidden=true;more.hidden=true;
  if(assessment.feedback||assessment.hint){goal.events.push({type:'FEEDBACK_EXPOSURE',node_id:id,for_attempt_id:attemptId,at:Date.now(),policy_version:RETENTION_POLICY_VERSION});save()}
  submit.className='quiet';feedback.replaceChildren(verdictPanel(assessment));scrollResultIntoView(feedback);
  let result=changes=>({...assessment,...changes,_attempt_id:attemptId,_activity:activity,_original_status:assessment.status,_learner_confidence:learnerConfidence,_reasoning:reasoningText});
   let correctionId=newId('attempt'),decisionApplied=false,run=fn=>{if(decisionApplied){note('Esta decisión ya fue aplicada. Inicia una nueva corrección si es necesario.',true);return false}try{let applied=fn();if(applied){decisionApplied=true;continueButton.disabled=true;correctionButton.disabled=true}return applied}catch(e){if(e?.code==='DUPLICATE_ATTEMPT'||e?.code==='ATTEMPT_COLLISION'){note(e.message,true);return false}throw e}},continueButton=B('Continuar',()=>run(()=>applyResult(goal,id,phase,text,result({_corrected:false,_decision:'accepted'})))),correctionButton=B('Corregir evaluación',()=>run(()=>{let ok=confirm('¿Tu respuesta demuestra comprensión?');return applyManualCorrection(goal,id,phase,text,result({_corrected:false,_decision:'superseded'}),ok?'CORRECT':'PARTIAL',correctionId)}),true);
  feedback.append(continueButton,correctionButton);
 }),submit=B('Responder',()=>run(answer.value)),dontKnow=B('No sé',()=>run('No sé'),true);box.append(answer,more,submit,...(DIRECT_PHASES.has(phase)?[dontKnow]:[]),feedback);return {ok:true,answer,reasoning,confidence,submit,dontKnow,feedback,activity,attemptId}
}
function validateTransition(goal,id,phase,result,prepared){
 if(!goal.session||typeof goal.session!=='object')throw policyError('INVALID_SESSION','La sesión asociada al resultado es inválida.');
 let expected={DIAGNOSTIC:'DIAGNOSTIC',COMPREHENSION:'COMPREHENSION',GUIDED:'GUIDED',INDEPENDENT:'INDEPENDENT',CHALLENGE:'INDEPENDENT',CONFIRMATION:'CONFIRMATION',INTEGRATE:'INTEGRATE',REVIEW:'REVIEW',MICRO_TUTOR:'MICRO_TUTOR',PARENT_RETEST:'PARENT_RETEST',TRANSFER_CHECK:'TRANSFER_CHECK'}[phase];if(!expected||prepared.contract.stage!==expected)throw policyError('INVALID_PHASE','La fase no corresponde al contrato de la actividad.');
 if(result._episode_id)return {review:null,episode:validateRepairTransition(goal,result,prepared)};
 if(phase==='CONFIRMATION'){
  const c=goal.session.confirmation,q=c?.question;
  if(goal.session.mode!=='CONFIRMATION'||goal.session.node!==id||c?.node_id!==id||c.attempts>=confirmationLimit(c)||!q||prepared.contract.activity_id!==q.activity_id||prepared.contract.question_prompt!==q.prompt||prepared.contract.role!=='evidence_confirmation'||prepared.contract.evidence_scope!=='node'||prepared.contract.supports_transfer||prepared.contract.observable_dimensions.length!==1||prepared.contract.observable_dimensions[0]!==c.target_dimension)throw policyError('STALE_CONFIRMATION','La comprobación ya no está activa o su contrato no coincide.');
  return {review:null,confirmation:true}
 }
 let event=prepared.event,review=null;if(phase==='REVIEW'){if(!Array.isArray(goal.reviews))throw policyError('INVALID_REVIEW','No existe el estado de repaso requerido.');review=goal.reviews.find(x=>x&&x.id===id);if(goal!==g()||goal.session.mode!=='REVIEW'||goal.session.node!==id||!review||prepared.contract.question_prompt!==review.question?.prompt||!review.question||typeof review.question!=='object'||!String(review.question.prompt||'').trim()||!Array.isArray(review.history))throw policyError('INVALID_REVIEW','No existe un repaso válido para este resultado.')}
 if(isLearningFailure(event)&&phase!=='DIAGNOSTIC'&&phase!=='REVIEW'){let l=goal.lessons&&goal.lessons[id],q=l&&(phase==='COMPREHENSION'?l.check:phase==='GUIDED'?l.guided:phase==='INTEGRATE'?l.integration:l.independent);if(!q||typeof q!=='object')throw policyError('INVALID_ACTIVITY_REFERENCE','No existe la actividad original necesaria para intervenir.')}
 return {review}
}
// Lote 2 (límite de la visita): solo cuentan los intentos de práctica; reparación, enseñanza directa y confirmación no gastan el límite.
function countsTowardBudget(validated){return !(validated&&(validated.episode||validated.confirmation))}
function commitTransition(goal,id,phase,answer,result,event,validated){
 milestone=null;closure=null;let s=goal.session,st=state(goal,id);s.hints=0;s.hint_level_max=null;if(event.result==='CORRECT'){s.short_offer=null;if(s.short_fails)delete s.short_fails[id]}if(s.stuck&&s.stuck.node_id===id)s.stuck=null;if(s.adaptive){if(phase!=='REVIEW'){s.adaptive.reviews=0;if(countsTowardBudget(validated))s.adaptive.attempts=(s.adaptive.attempts||0)+1}}st.confidence=verified(goal,id)?'verified':'unverified';
 if(validated.episode){let episode=transitionRepairEpisode(goal,validated.episode,event);st.confidence=verified(goal,id)?'verified':'unverified';save();render();return Boolean(episode)}
 if(s.adaptive?.attempts>=MAX_NODE_ATTEMPTS&&phase!=='REVIEW'){if(ladderCapOffer(goal,id,phase,event,result))return true;if(visitCapClosure(goal,id,event))return true;dailyTurn(goal,()=>chooseNext(goal,{focus:id,reselect:true}));return true}
 if(validated.confirmation){
  const question=s.confirmation.question;s.confirmation.attempts+=1;s.confirmation.question=null;
  if(s.confirmation.purpose==='test'&&quickTestFailed(event,result))return quickTestToTeach(goal,id);
  if(isLearningFailure(event)){save();openIntervention(goal,id,phase,answer,result,event,question);return true}
  goal.events.push({type:'TUTOR_DECISION',at:Date.now(),node_id:id,decision:event.result==='CORRECT'?'CHECK_REMAINING_EVIDENCE':'OFFER_NEW_CHECK_OR_TEACHING',attempt_id:event.attempt_id,policy_version:EVIDENCE_POLICY_VERSION});
  save();render();return true
 }
 if(directWanted(event,result,phase)&&startDirect(goal,id,phase,event))return true;
 if(phase==='REVIEW'){if(event.result==='UNKNOWN'){save();note('Evaluación incierta: el calendario no cambió. Puedes reintentar o continuar.',true);render();return true}let r=validated.review,was=r.question;if(milestone)milestone.review=true;r.history.push({at:event.timestamp,prompt:was.prompt,pass:event.result==='CORRECT',attempt_id:event.attempt_id,temporal_classification:event.temporal_classification||'DELAY_UNVERIFIABLE',delay_ms_from_origin:event.delay_ms_from_origin,delay_ms_from_last_exposure:event.delay_ms_from_last_exposure,help_used:event.help_used});r.step=nextReviewStep(r.step,event.result==='CORRECT',event.help_used,event.learner_confidence);r.answered_at=event.timestamp;r.last_exposure_at=finitePastTimestamp(event.timestamp,event.timestamp)?event.timestamp:null;scheduleAfterReview(goal,id,r,event);creditPrerequisites(goal,id,event);r.scheduled_at=event.timestamp;r.question=null;r.exposure_before_response=false;s.mode='DIAGNOSTIC';s.node=null;save();if(event.result!=='CORRECT'){s.mode='REVIEW';s.node=id;if(openDirect(goal,id,'REVIEW',was,event.attempt_id,{trigger:'review_failed',misconception:result&&result.feedback}))return true;s.mode='DIAGNOSTIC';s.node=null;if(goal.lessons)delete goal.lessons[id];startTeach(goal,id)}else{milestone=makeMilestone(goal,id,event);if(milestone)milestone.review=true;if(reviewMilestoneSkippable(goal,milestone))milestone=null;dailyTurn(goal,()=>chooseNext(goal,{reselect:true}))}return true}
 if(phase==='DIAGNOSTIC'){if(event.result==='CORRECT'){st.level=Math.max(st.level,3);dailyTurn(goal,()=>probeToTest(goal,id)||chooseNext(goal,{focus:id,reselect:true}))}else startTeach(goal,id);return true}
 if(event.result==='UNKNOWN'){save();note('No se pudo determinar el resultado; el intento quedó registrado sin penalización.',true);render();return true}
 if(isLearningFailure(event)&&shortRepairApplies(phase,event)&&startShortRepair(goal,id,phase,answer,result,event))return true;
 if(isLearningFailure(event)){let decision=nextIntervention(goal,id,phase,{...result,status:event.result});goal.events.push({type:'TUTOR_DECISION',at:Date.now(),id,phase,decision,error:event.error_type||'none',attempt_id:event.attempt_id});save();openIntervention(goal,id,phase,answer,{...result,status:event.result},event);return true}
 s.tries=0;if(phase==='CHALLENGE'){st.level=5;s.mode='INTEGRATE'}else if(phase==='COMPREHENSION'){st.level=Math.max(st.level,3);s.mode='GUIDED'}else if(phase==='GUIDED'){st.level=Math.max(st.level,4);s.mode='INDEPENDENT'}else if(phase==='INDEPENDENT'){st.level=Math.max(st.level,5);s.mode='INTEGRATE'}else if(phase==='INTEGRATE'){st.level=6;st.confidence=verified(goal,id)?'verified':'unverified';let pending=pendingReviewDimension(goal,id);schedule(goal,id,event,pending);if(!verified(goal,id)){if(awaitingDelayed(goal,id)){milestone=makeMilestone(goal,id,event);closureFromPractice(goal,id,'awaiting_delayed',event);finishAwaitingDelayed(goal,id);return true}startConfirmation(goal,id);return true}milestone=makeMilestone(goal,id,event);closureFromPractice(goal,id,'completed',event);finishPractice(goal,id);return true}if(s.adaptive){rememberDecision(goal,{...selectTutorAction(goal,Date.now(),{focus:id,reselect:true}),action:s.mode,reason:s.mode==='INDEPENDENT'?'La práctica con apoyo salió bien; retiramos la ayuda para comprobar qué puedes hacer por tu cuenta.':s.mode==='GUIDED'?'La comprensión inicial permite practicar con apoyo antes de retirar la ayuda.':'Hay desempeño independiente inicial; lo aplicaremos dentro de la meta.'})}save();render();return true
}
function applyResult(goal,id,phase,answer,result){if(!result||typeof result!=='object'||!result._activity||!result._attempt_id)throw policyError('INVALID_RESULT','El resultado está incompleto y no puede aplicarse.');let activity=result._activity,attemptId=result._attempt_id,help=result._episode_id?Math.max(0,Number(result._help_used)||0):Number(goal?.session?.hints)||0,hintLevel=result._episode_id?normalizeHintLevel(result._hint_level_max):normalizeHintLevel(goal?.session?.hint_level_max),prepared=prepareRecord(goal,id,phase,answer,{...result,_hint_level_max:hintLevel},help,activity,attemptId),validated=validateTransition(goal,id,phase,result,prepared);return goalTransaction(goal,()=>{let event=commitRecord(goal,id,prepared);return commitTransition(goal,id,phase,answer,result,event,validated)})}
function applyManualCorrection(goal,id,phase,answer,assessment,correctedStatus,correctionId=newId('attempt')){
 if(!assessment||typeof assessment!=='object'||!assessment._activity||!assessment._attempt_id)throw policyError('INVALID_RESULT','La evaluación original está incompleta.');let activity=assessment._activity,originalAttempt=assessment._attempt_id,contract=normalizeActivityContract(activity),disposition=attemptDisposition(goal,originalAttempt,contract,id);if(disposition==='collision')throw policyError('ATTEMPT_COLLISION','El intento original pertenece a otro nodo o actividad.');
 let expected={DIAGNOSTIC:'DIAGNOSTIC',COMPREHENSION:'COMPREHENSION',GUIDED:'GUIDED',INDEPENDENT:'INDEPENDENT',CHALLENGE:'INDEPENDENT',CONFIRMATION:'CONFIRMATION',INTEGRATE:'INTEGRATE',REVIEW:'REVIEW'}[phase];if(!expected||contract.stage!==expected)throw policyError('INVALID_PHASE','La fase no corresponde al contrato de la actividad.');
 let prior=Array.isArray(goal?.events)?goal.events.find(x=>x&&x.type==='EVIDENCE'&&x.attempt_id===originalAttempt):null,originalPrepared=null;if(!prior)originalPrepared=prepareRecord(goal,id,phase,answer,{...assessment,_audit_only:true,_actor:'evaluator',_source:'evaluation',_decision:'superseded',_hint_level_max:normalizeHintLevel(goal?.session?.hint_level_max)},Number(goal?.session?.hints)||0,activity,originalAttempt);
 let originalEvent=prior||originalPrepared.event,corrected={...assessment,status:resultStatus(correctedStatus),_attempt_id:correctionId,_corrected:true,_original_status:originalEvent.result??assessment.status,_correction_of:originalEvent.evidence_id,_original_attempt_id:originalAttempt,_actor:'user',_source:'manual_correction',_decision:'corrected',_hint_level_max:normalizeHintLevel(goal?.session?.hint_level_max)},correctedPrepared=prepareRecord(goal,id,phase,answer,corrected,Number(goal?.session?.hints)||0,activity,correctionId),validated=prior?null:validateTransition(goal,id,phase,corrected,correctedPrepared);
 return goalTransaction(goal,()=>{if(originalPrepared)commitRecord(goal,id,originalPrepared);let event=commitRecord(goal,id,correctedPrepared);if(prior){reviewCorrectionSync(goal,id,prior,event,originalAttempt);let st=state(goal,id);st.confidence=verified(goal,id)?'verified':'unverified';save();return true}return commitTransition(goal,id,phase,answer,corrected,event,validated)})
}
function validReviewQuestion(question,target){if(!target)return Boolean(question&&typeof question==='object'&&String(question.prompt||'').trim());let expected=REVIEW_ACTIVITY_KINDS[target];return Boolean(question&&question.kind===expected&&Array.isArray(question.observable_dimensions)&&question.observable_dimensions.length===1&&question.observable_dimensions[0]===target)}
// Lote 2b4 2: sin origen ni exposición (repaso del diagnóstico) no se inventa fecha; el texto dice quién lo ubicó.
// Lote 2f 12: finitePastTimestamp solo dice si es válida; la fecha es el propio valor (antes se usaba el booleano como fecha = 499519 h).
const validPastAt=v=>finitePastTimestamp(v)&&Number(v)>0?Number(v):null;
function temporalText(review,opts={}){let origin=validPastAt(review?.origin_at),last=validPastAt(review?.last_exposure_at),due=typeof review?.due==='number'&&Number.isFinite(review.due)?review.due:null;if(!origin&&!last&&opts.placed===true)return 'Lo ubicó el diagnóstico; ahora comprobamos si lo recuerdas.';if(!origin&&!last)return 'No se puede calcular el repaso: falta una fecha de origen válida.';let reference=last??origin,delay=now()-reference;if(delay<0)return 'No se puede calcular el repaso: la fecha registrada es futura.';let hours=value=>{let h=Math.max(0,now()-value)/3600000;return h<48?`${Math.round(h)} h`:`${Math.round(h/24)} días`},interval=last&&origin&&last!==origin?`${hours(origin)} desde el intento de origen · ${hours(last)} desde la última exposición conocida`:`${hours(reference)} desde ${last?'la última exposición conocida':'el intento de origen'}`,state=due===null?'vencimiento no disponible':now()<due?'antes del vencimiento':now()===due?'en el vencimiento':'después del vencimiento';return `Repaso programado · ${interval} · ${state}`}
async function reviewView(box,goal,n){let r=goal.reviews.find(x=>x.id===n.id);if(!r){goal.session.mode='DIAGNOSTIC';render();return}if(!r.question){let loading=box.appendChild(E('p','Preparando el repaso…')),generated=false;const at=viewKey(),ran=await task('Preparando el repaso…',async()=>{try{let d=await api('/api/review',{goal:goal.goal,concept:n.name,level:r.step,previous:r.history.slice(-3).map(x=>x.prompt).join('; '),previous_questions:confirmationPrompts(goal,n.id).slice(-20),target_dimension:r.target_dimension||null,origin_attempt_id:r.origin_attempt_id||null,origin_at:r.origin_at||null,due_at:r.due||null});if(goal!==g()||goal.session.mode!=='REVIEW'||goal.session.node!==n.id)return;if(r.target_dimension&&d.target_dimension!==r.target_dimension)throw Error('El servidor devolvió una dimensión de repaso incompatible.');if(!validReviewQuestion(d.question,r.target_dimension))throw Error('La actividad de repaso no cumple el contrato dirigido.');r.question=d.question;r.content_check=d.content_check||null;r.presented_at=now();r.temporal_policy_version=d.temporal_policy_version||TEMPORAL_POLICY_VERSION;save();generated=true}catch(e){if(goal!==g())return;let fallback=goal.lessons[n.id]?.independent||n.probe;if(validReviewQuestion(fallback,r.target_dimension)){r.question=fallback;r.content_check=savedCheck(goal,n.id,fallback);r.presented_at=now();r.question_source='cached';save();note(e.message+' Se reutilizó una actividad compatible guardada.',true);generated=true}else note(e.message+' Reintenta este repaso para solicitar otra actividad.',true)}});if(!ran){markViewPending(goal,n.id);loading.textContent='Hay otra acción en curso; el repaso se prepara en cuanto termine.';box.append(B('Reintentar repaso',()=>render(),true));return}if(viewKey()!==at)return;if(generated){render();return}loading.remove();box.append(E('p','No se pudo preparar un repaso compatible; no se registró evidencia.'),B('Reintentar repaso',()=>{r.question=null;render()},true));return}box.append(E('small',temporalText(r,{placed:(goal.events||[]).some(e=>e&&e.type==='PLACEMENT_REVIEW_SCHEDULED'&&e.node_id===n.id)})));if(r.history.length||(r.deferrals||[]).length)box.append(E('small',reviewReasonText(r)));uncheckedNote(box,r.content_check);let ui=renderQuestion(box,r.question,n.id,'REVIEW','spaced_review');if(!ui.ok)return;box.append(B('No recuerdo; volvamos a aprenderlo',()=>{let seen=r.question;r.due=now()+DAY;r.step=0;r.question=null;r.exposure_before_response=true;r.last_exposure_at=now();save();if(openDirect(goal,n.id,'REVIEW',seen,null,{trigger:'not_remember'}))return;if(goal.lessons)delete goal.lessons[n.id];startTeach(goal,n.id)},true))}


// Context stack: the top context alone is evaluated. Parents remain paused.
function repairCanRequestHint(stage){return ['CHECK','GUIDED','INDEPENDENT'].includes(stage)}
function registerRepairHint(episode,stage,source='requested',level=HINT_LEVEL_MAX){if(!episode||episode.closed_at||!repairCanRequestHint(stage))return false;let hintLevel=normalizeHintLevel(level);if(hintLevel===null)hintLevel=HINT_LEVEL_MAX;episode.current_help_used=Math.max(0,Number(episode.current_help_used)||0)+1;episode.current_hint_level_max=maxHintLevel(episode.current_hint_level_max,hintLevel);episode.hint_history=Array.isArray(episode.hint_history)?episode.hint_history:[];episode.hint_history.push({stage,source,level:hintLevel,at:now()});return true}
function contextStack(goal){if(!Array.isArray(goal.contextStack))goal.contextStack=[];return goal.contextStack}
function topContext(goal){let s=contextStack(goal);return s[s.length-1]}
function canPushContext(goal,ctx){let stack=contextStack(goal);if(stack.length>=REPAIR_LIMITS.max_depth)return {ok:false,reason:'MAX_DEPTH'};if(ctx?.episode_id&&ctx?.gap_id&&stack.some(x=>x.episode_id===ctx.episode_id&&x.gap_id===ctx.gap_id))return {ok:false,reason:'DUPLICATE_GAP'};return {ok:true,reason:null}}
function pushContext(goal,ctx,persist=true){let allowed=canPushContext(goal,ctx);if(!allowed.ok){let episode=ctx?.episode_id?repairEpisode(goal,ctx.episode_id):null,reason=allowed.reason==='MAX_DEPTH'?'Se alcanzó la profundidad máxima de cuatro contextos.':'Esta idea ya está abierta en esta reparación.';if(episode&&!episode.closed_at)closeRepairEpisode(goal,episode,'PARTIAL',reason);throw policyError(allowed.reason,reason)}let s=contextStack(goal),parent=topContext(goal),copy={...(ctx||{}),history:Array.isArray(ctx?.history)?ctx.history.map(x=>({...x})):[]};if(parent){parent.status='PAUSED';copy.parent_context_id=parent.context_id}copy.status='ACTIVE';s.push(copy);goal.session.mode='CONTEXT';if(persist)save();return copy}
function popContext(goal,outcome='PARTIAL',reason=null){let s=contextStack(goal),child=s.pop(),episode=child?.episode_id?repairEpisode(goal,child.episode_id):null,at=now();goal.events=Array.isArray(goal.events)?goal.events:[];if(child){child.status=String(outcome);child.closed_at=at;child.close_reason=reason||null;if(episode){episode.context_history.push(cloneData(child,{}));goal.events.push({type:'REPAIR_CONTEXT_CLOSED',episode_id:episode.episode_id,context_id:child.context_id,status:String(outcome),reason:reason||null,at})}else goal.events.push({type:'CONTEXT_RECOVERY',context_id:child.context_id||null,status:String(outcome),reason:reason||'Contexto sin episodio auditable.',at})}let parent=topContext(goal);if(episode&&!parent&&!episode.closed_at){let terminal=['PARTIAL','FAILED','ABANDONED'].includes(String(outcome))?String(outcome):'PARTIAL';episode.status=terminal;episode.closed_at=at;episode.close_reason=reason||'El contexto raíz se cerró sin un resultado final del episodio.';goal.events.push({type:'REPAIR_EPISODE_CLOSED',episode_id:episode.episode_id,status:terminal,reason:episode.close_reason,source:'pop_context',at})}if(parent){parent.status='RETURNING';parent.history=parent.history||[];parent.history.push({child:child?.context_id,status:String(outcome),reason:reason||null});goal.session.mode='CONTEXT'}else if(episode){let snapshot=episode.parent_context_snapshot||{};goal.session.mode=snapshot.mode||'DIAGNOSTIC';goal.session.node=snapshot.node||episode.parent_node_id||null;goal.session.stack=Array.isArray(snapshot.stack)?[...snapshot.stack]:[];goal.session.stage=snapshot.stage||goal.session.stage;goal.session.tries=Number.isFinite(snapshot.tries)?snapshot.tries:0}else goal.session.mode=child?.resume_mode||'DIAGNOSTIC';save();return child}
function recordRepairExposure(goal,episode,kind,contentId){if(!goal||!episode||!contentId)return null;goal.events=Array.isArray(goal.events)?goal.events:[];let existing=goal.events.find(x=>x?.type==='CONTENT_EXPOSURE'&&x.episode_id===episode.episode_id&&x.content_id===contentId);if(existing)return existing;let at=now(),nodeId=episode.selected_gap?.node_id&&goal.nodes.some(x=>x.id===episode.selected_gap.node_id)?episode.selected_gap.node_id:null,review=nodeId?(goal.reviews||[]).find(x=>x&&x.id===nodeId):null,event={type:'CONTENT_EXPOSURE',episode_id:episode.episode_id,gap_id:episode.selected_gap?.gap_id||null,node_id:nodeId,review_node_id:review?nodeId:null,content_id:contentId,exposure_kind:kind,at,evidence:false};goal.events.push(event);if(review){review.last_exposure_at=at;if(review.question&&!review.answered_at)review.exposure_before_response=true}save();return event}
function beginRepairCheck(goal,episode,skip=false){if(!episode?.teaching_package)throw policyError('MISSING_REPAIR_TEACHING','La enseñanza específica todavía no está preparada.');episode.teaching_progress=normalizeTeachingProgress(episode.teaching_progress);episode.teaching_progress.check_started=true;episode.teaching_progress.skipped_explanation=skip===true;episode.stage='CHECK';save();render();return episode}
function openRepairTeaching(goal,episode){let p=episode.teaching_progress=normalizeTeachingProgress(episode.teaching_progress);p.content_opened=true;p.paused_at=null;recordRepairExposure(goal,episode,'explanation',`${episode.teaching_package.package_id}:explanation`);recordRepairExposure(goal,episode,'worked_example',`${episode.teaching_package.package_id}:example`);p.explanation_shown_at=p.explanation_shown_at||now();p.example_shown_at=p.example_shown_at||now();save();render();return episode}
function showRepairExpansion(goal,episode){let p=episode.teaching_progress=normalizeTeachingProgress(episode.teaching_progress);recordRepairExposure(goal,episode,'expanded_explanation',`${episode.teaching_package.package_id}:expansion`);p.expansion_shown_at=p.expansion_shown_at||now();save();render();return episode}
function pauseRepairEpisode(goal,episode){let ctx=topContext(goal);if(!ctx||ctx.episode_id!==episode.episode_id)return false;ctx.status='PAUSED';episode.teaching_progress=normalizeTeachingProgress(episode.teaching_progress);episode.teaching_progress.paused_at=now();page='dashboard';save();render();return true}
function resumeRepairEpisode(goal,episode){let ctx=topContext(goal);if(!ctx||ctx.episode_id!==episode.episode_id)return false;ctx.status='ACTIVE';episode.teaching_progress=normalizeTeachingProgress(episode.teaching_progress);episode.teaching_progress.paused_at=null;goal.session.mode='CONTEXT';page='session';save();render();return true}
async function requestRepairTeaching(goal,episode){if(episode.plan_version!==REPAIR_TEACHING_VERSION||episode.selected_gap?.status!=='CONFIRMED')throw policyError('UNCONFIRMED_REPAIR_GAP','Aún no está claro qué falta reforzar.');episode.teaching_status='LOADING';save();try{let raw=await api('/api/context/create',{operation:'teach',plan_version:REPAIR_TEACHING_VERSION,episode_id:episode.episode_id,selected_gap:episode.selected_gap,parent_question:episode.parent_question,parent_response:episode.parent_response,parent_evaluation:episode.parent_evaluation,diagnostic_checks:episode.diagnostic_checks.map(x=>({gap_id:x.gap_id,question:x.question,evidence:x.evidence.map(e=>({result:e.result,error_type:e.error_type,answer:e.answer}))}))});attachRepairTeachingPackage(episode,raw);save();render();return episode}catch(error){episode.teaching_status='ERROR';save();throw error}}
function beginRepairCheckpoint(episode,current,response){let prior=episode.attempt_checkpoint;if(prior&&prior.status!=='APPLIED'&&prior.activity_id===current.activity.activity_id&&prior.stage===current.phase)return prior;let checkpoint={attempt_id:newId('attempt'),activity_id:current.activity.activity_id,stage:current.phase,response_text:String(response||''),help_used:Math.max(0,Number(episode.current_help_used)||0),hint_level_max:normalizeHintLevel(episode.current_hint_level_max),status:'EVALUATING',evaluation:null,created_at:now(),evaluated_at:null,applied_at:null};episode.attempt_checkpoint=checkpoint;save();return checkpoint}
function storeRepairCheckpointEvaluation(episode,attemptId,evaluation){let checkpoint=episode?.attempt_checkpoint;if(!checkpoint||checkpoint.attempt_id!==attemptId)throw policyError('INVALID_REPAIR_CHECKPOINT','La evaluación no corresponde al intento pendiente.');checkpoint.evaluation={status:resultStatus(evaluation?.status),error_type:String(evaluation?.error_type||'none'),feedback:String(evaluation?.feedback||''),hint:String(evaluation?.hint||'')};checkpoint.status='EVALUATED';checkpoint.evaluated_at=now();save();return checkpoint}
async function evaluateRepairCheckpoint(goal,episode,current,response=null){let checkpoint=episode.attempt_checkpoint;if(!checkpoint||checkpoint.status==='APPLIED'||checkpoint.activity_id!==current.activity.activity_id||checkpoint.stage!==current.phase){if(!String(response||'').trim())throw policyError('EMPTY_REPAIR_RESPONSE','Escribe una respuesta.');checkpoint=beginRepairCheckpoint(episode,current,response)}let result=await api('/api/context/step',{context:{context_id:topContext(goal)?.context_id,episode_id:episode.episode_id,status:'ACTIVE',question:current.question,stage:current.phase},answer:checkpoint.response_text});storeRepairCheckpointEvaluation(episode,checkpoint.attempt_id,result);render();return checkpoint}
function applyRepairCheckpoint(goal,episode){let checkpoint=episode?.attempt_checkpoint;if(checkpoint?.status==='APPLIED')return true;if(!checkpoint||!['EVALUATED','APPLYING'].includes(checkpoint.status)||!checkpoint.evaluation)throw policyError('INVALID_REPAIR_CHECKPOINT','No hay una evaluación lista para aplicar.');let applied=(goal.events||[]).find(x=>x?.type==='EVIDENCE'&&x.attempt_id===checkpoint.attempt_id);if(applied){checkpoint.status='APPLIED';checkpoint.applied_at=applied.timestamp||applied.at||now();save();return true}let current=episodeActivity(episode);if(!current||current.activity.activity_id!==checkpoint.activity_id||current.phase!==checkpoint.stage)throw policyError('INVALID_REPAIR_CHECKPOINT','La etapa activa ya no corresponde al intento pendiente.');checkpoint.status='APPLYING';save();let ok=applyResult(goal,episode.parent_node_id,current.activity.stage,checkpoint.response_text,{...checkpoint.evaluation,_activity:current.activity,_attempt_id:checkpoint.attempt_id,_episode_id:episode.episode_id,_repair_stage:current.phase,_help_used:checkpoint.help_used,_hint_level_max:checkpoint.hint_level_max});checkpoint.status='APPLIED';checkpoint.applied_at=now();save();return ok}
function contextScreen(box,goal,details=null){
 let ctx=topContext(goal);if(!ctx){let reason='La sesión indicaba CONTEXT sin un contexto activo.',activeStatuses=new Set(['OPEN','DIAGNOSING','REPAIRING','PARENT_RETEST','TRANSFER_CHECK']),orphaned=repairEpisodes(goal).filter(x=>x&&!x.closed_at&&activeStatuses.has(x.status));for(let episode of orphaned)closeRepairEpisode(goal,episode,'ABANDONED',reason);goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type:'CONTEXT_RECOVERY',context_id:null,episode_ids:orphaned.map(x=>x.episode_id),status:'ABANDONED',reason,at:now()});goal.session.mode='DIAGNOSTIC';save();render();return}let episode=repairEpisode(goal,ctx.episode_id);if(!episode){popContext(goal,'ABANDONED','El contexto antiguo no tenía una reparación registrada.');render();return}studyFocusActivity('repair:'+episode.episode_id+':'+episode.status+':'+(episode.stage||'')+':'+(episode.activity_count||0),null);if(episode.unsupported_plan_version){box.append(E('p',`La versión ${episode.plan_version} se conservó, pero esta aplicación no puede ejecutarla.`),B('Dejar este refuerzo',()=>{abandonRepairEpisode(goal,episode,'Versión de reparación desconocida.');render()},true));return}if(ctx.status==='PAUSED'){box.append(E('p','Esta reparación está pausada y conserva su etapa.'),B('Reanudar reparación',()=>resumeRepairEpisode(goal,episode)));return}if(episode.status==='REPAIRING'&&episode.stage==='TEACH'){box.append(E('p',`Reparación en curso · explicación específica`),E('p',`Lo que falta reforzar: ${episode.selected_gap?.concept||'sin seleccionar'} (${gapStatusLabel(episode.selected_gap?.status)})`));if(!episode.teaching_package){box.append(E('p',episode.teaching_status==='ERROR'?'No se pudo preparar una explicación compatible. Puedes reintentarlo sin registrar evidencia.':'Ya está elegido lo que falta reforzar. Falta preparar su explicación.'),B(episode.teaching_status==='ERROR'?'Reintentar explicación':'Preparar explicación',()=>task('Preparando la explicación de lo que falta…',()=>requestRepairTeaching(goal,episode))));return}let teaching=episode.teaching_package,progress=episode.teaching_progress=normalizeTeachingProgress(episode.teaching_progress);if(!progress.content_opened){box.append(E('p','Puedes comprobar primero si ya dominas esta pieza o revisar una explicación breve.'),B('Ver explicación y ejemplo',()=>openRepairTeaching(goal,episode)),B('Creo que ya lo entiendo; comprobarlo',()=>beginRepairCheck(goal,episode,true),true),B('Pausar y volver después',()=>pauseRepairEpisode(goal,episode),true));return}recordRepairExposure(goal,episode,'explanation',`${teaching.package_id}:explanation`);recordRepairExposure(goal,episode,'worked_example',`${teaching.package_id}:example`);box.append(E('h3','Explicación breve'),X('p',teaching.explanation),E('h3','Ejemplo resuelto distinto'),X('p',teaching.worked_example.prompt));let steps=E('ol');for(let step of teaching.worked_example.steps)steps.append(X('li',step));box.append(steps,X('p',teaching.worked_example.conclusion));if(progress.expansion_shown_at)box.append(E('h3','Otra explicación'),X('p',teaching.expansion));else box.append(B('Explícamelo de otra manera',()=>showRepairExpansion(goal,episode),true));box.append(B('Comprobar esta idea',()=>beginRepairCheck(goal,episode,false)),B('Pausar y volver después',()=>pauseRepairEpisode(goal,episode),true));return}let current=episodeActivity(episode);if(!current){if(!episode.closed_at)closeRepairEpisode(goal,episode,'PARTIAL','No existe una actividad válida para la etapa actual.');else while(topContext(goal)?.episode_id===episode.episode_id)popContext(goal,episode.status||'PARTIAL','El contexto activo apuntaba a un episodio ya cerrado.');render();return}
 let labels={DIAGNOSTIC:'Diagnóstico breve',CHECK:'Comprobación del prerrequisito',GUIDED:'Práctica guiada',INDEPENDENT:'Intento independiente',PARENT_RETEST:'Reintento del problema original',TRANSFER_CHECK:'Variante de transferencia'};
 /* Lote 2 (pulido 2): en la tarjeta solo una línea y la pregunta; el contexto va en «⋯ → Por qué esta actividad». */let sink=details||box;sink.append(E('p',`Reparación en curso · ${humanLabel(episode.status)}`),X('p',`La pregunta que falló: ${episode.parent_question?.prompt||'sin texto'}`));if(episode.selected_gap)sink.append(E('p',`Lo que falta reforzar: ${episode.selected_gap.concept} (${gapStatusLabel(episode.selected_gap.status)})`));sink.append(E('p',labels[current.phase]||current.phase));box.append(E('p','Reforcemos esto antes de seguir'),X('p',current.question.prompt));
 if(episode.plan_version!==REPAIR_TEACHING_VERSION){let ans=E('textarea'),feedback=E('div'),attemptId=newId('attempt'),submitted=false;ans.placeholder='Explica tu razonamiento.';box.append(ans);function hint(){if(submitted)return;if(registerRepairHint(episode,current.phase,'requested',HINT_LEVELS.REPAIR_GENERIC)){feedback.append(E('p','Pista registrada: vuelve al principio, identifica el dato relevante y explica el siguiente paso.'));save()}}let button=B('Evaluar esta etapa',answerTap('Evaluando tu respuesta…',async()=>{if(submitted)return;let text=ans.value.trim();if(!text)throw Error('Escribe una respuesta.');submitted=true;button.disabled=true;ans.disabled=true;let r;try{r=await api('/api/context/step',{context:{context_id:ctx.context_id,episode_id:episode.episode_id,status:'ACTIVE',question:current.question,stage:current.phase},answer:text})}catch(error){submitted=false;button.disabled=false;ans.disabled=false;throw error}feedback.replaceChildren(X('p',r.feedback||''));if(r.hint)feedback.append(X('p',`Pista del evaluador: ${r.hint}`));let applied=false,continueButton=B('Continuar',()=>{if(applied)return false;let priorStage=current.phase,ok=applyResult(goal,episode.parent_node_id,current.activity.stage,text,{...r,_activity:current.activity,_attempt_id:attemptId,_episode_id:episode.episode_id,_repair_stage:current.phase,_help_used:episode.current_help_used,_hint_level_max:episode.current_hint_level_max});if(ok){applied=true;continueButton.disabled=true;if(String(r.hint||'').trim()&&!episode.closed_at&&episode.stage===priorStage){registerRepairHint(episode,priorStage,'evaluator_feedback',HINT_LEVELS.MODEL_UNVERIFIED);save()}}return ok});feedback.append(continueButton)}));box.append(button);if(repairCanRequestHint(current.phase))box.append(B('Dame una pista',hint,true));box.append(B('Dejar este refuerzo',()=>{if(submitted)return;closeRepairEpisode(goal,episode,'ABANDONED','El usuario abandonó el episodio.');render()},true),feedback);return}
 let feedback=E('div'),checkpoint=episode.attempt_checkpoint,checkpointHere=checkpoint&&checkpoint.activity_id===current.activity.activity_id&&checkpoint.stage===current.phase&&checkpoint.status!=='APPLIED';if(checkpointHere){box.append(E('pre','Respuesta pendiente: '+checkpoint.response_text));if(checkpoint.evaluation){recordRepairExposure(goal,episode,'evaluation_feedback',`${checkpoint.attempt_id}:feedback`);feedback.append(X('p',checkpoint.evaluation.feedback||''));if(checkpoint.evaluation.hint){recordRepairExposure(goal,episode,'evaluator_hint',`${checkpoint.attempt_id}:hint`);feedback.append(X('p',`Pista del evaluador: ${checkpoint.evaluation.hint}`))}feedback.append(B('Continuar',()=>{let priorStage=current.phase,ok=applyRepairCheckpoint(goal,episode);if(ok&&checkpoint.evaluation.hint&&!episode.closed_at&&episode.stage===priorStage){registerRepairHint(episode,priorStage,'evaluator_feedback',HINT_LEVELS.MODEL_UNVERIFIED);save()}if(ok)render();return ok}))}else feedback.append(E('p','La respuesta quedó guardada antes de evaluar.'),B('Reintentar evaluación',answerTap('Evaluando tu respuesta…',()=>evaluateRepairCheckpoint(goal,episode,current))));box.append(feedback)}else{let ans=E('textarea');ans.placeholder='Explica tu razonamiento.';box.append(ans,B('Evaluar esta etapa',answerTap('Evaluando tu respuesta…',()=>evaluateRepairCheckpoint(goal,episode,current,ans.value.trim()))));if(repairCanRequestHint(current.phase))box.append(B('Dame una pista',()=>{let index=Math.max(0,Number(episode.current_help_used)||0),text=current.phase==='GUIDED'?(episode.teaching_package?.guided_hints?.[Math.min(index,(episode.teaching_package?.guided_hints?.length||1)-1)]||'Identifica el dato relevante y explica el siguiente paso.'):'Vuelve al principio, identifica el dato relevante y explica el siguiente paso.';if(registerRepairHint(episode,current.phase,'requested',repairHintLevel(current.phase,index,episode.teaching_package?.guided_hints))){recordRepairExposure(goal,episode,'requested_hint',`${current.activity.activity_id}:hint:${index}`);feedback.append(X('p','Pista: '+text));save()}} ,true));box.append(feedback)}box.append(B('Dejar este refuerzo',()=>{if(episode.attempt_checkpoint?.status==='EVALUATING')return;closeRepairEpisode(goal,episode,'ABANDONED','El usuario abandonó el episodio.');render()},true))
}
// Lote 1b: tres pantallas. «Hoy» (una pantalla con el botón principal), «Mi camino» (camino, áreas, mapa,
// cobertura y progreso) y «Más» (prácticas sueltas, casos, herramientas y cuenta). Nada se borra: cambia de sitio.
// Ver docs/validation.md (lote 1b) y tests/browser_flow.test.js.
// Quién escribe en el menú de estudio: el «Esto está mal» de cada actividad va dentro de «⋯».
let studyPut=null;
// Durante el estudio se ocultan el título, el subtítulo y el aviso general de la cabecera (el aviso de error sigue).
function setStudyMode(on){try{document?.body?.classList?.toggle('study-mode',Boolean(on))}catch{}}
const HOY_OPEN=t=>t.state!=='done'&&t.state!=='skipped';
// Hay una sesión de hoy empezada, o un tema a medias en el que se trabajó hoy (no cuenta lo de ayer).
function hoyInProgress(goal){if(dailyToday(goal))return true;if(!goal.session?.node||!goal.session.mode||goal.session.mode==='DIAGNOSTIC')return false;const today=dailyDate(now());return (goal.events||[]).some(e=>{const t=Number(e&&(e.at??e.timestamp));return Number.isFinite(t)&&t>0&&dailyDate(t)===today})}
// Una práctica abierta (o una reparación) se continúa en la sesión; un bloque del plan que ya no puede ejecutarse
// (p. ej. una práctica terminada sin cerrar, que bloquea las demás) se salta y se sigue con el siguiente.
function hoyBlockedByPractice(goal){return Boolean((goal.mixed&&goal.mixed.status&&goal.mixed.status!=='done')||(goal.beto&&goal.beto.status&&goal.beto.status!=='done')||(goal.production&&goal.production.status==='active')||(goal.challenge&&goal.challenge.status==='active'))}
function hoyStart(goal){
 if(!dailyToday(goal)&&hoyInProgress(goal)){page='session';render();return}
 if(dailyToday(goal)){dailySync(goal);save();if(topContext(goal)||hoyBlockedByPractice(goal)){page='session';render();return}for(let guard=0;guard<10&&dailyCurrent(goal);guard++){const cur=dailyCurrent(goal);if(dailyRun(goal))return;if(dailyCurrent(goal)===cur&&cur.status==='pending'){dailySkip(goal);save()}}if(!dailyCurrent(goal)){page='session_close';render();return}page='session';render();return}
 task('Preparando tu sesión…',async()=>{const health=await fetchHealth();ensureDaily(goal,now(),{lowQuota:dailyLowQuota(health)});dailySync(goal);save()}).then(ok=>{if(!ok)return;if(goal!==g())return;if(dailyRun(goal))return;page='session';render()});
}
function dashboard(){
 let goal=g();if(!goal){page='home';render();return}
 maybeExpandArea(goal);goal.reviews=Array.isArray(goal.reviews)?goal.reviews:[];
 app.replaceChildren();nav();const tarjetaMision=missionReportCard(app,goal);
 const blocker=blockingRepairGoal(),blockedByOther=Boolean(blocker&&blocker.id!==goal.id),activeRepair=Boolean(topContext(goal)||(goal.pending_repair_diagnosis?.status!=='POSTPONED'&&pendingRepairDiagnosisCurrent(goal,goal.pending_repair_diagnosis))),plan=studyPlan(goal,now()),offered=goal.placement?.status==='offered';
 const reviewsToday=reviewQueue(goal,now()).ordered.length,topic=plan.next?goal.nodes.find(n=>n.id===plan.next.node_id):null;
 const card=E('section');card.className='box hoy';
 card.append(E('h2',goal.goal));
 let line;const caseLine=blockedByOther||activeRepair||offered?'':expertHoyLine(goal,reviewsToday);
 if(blockedByOther)line=`La reparación pendiente de «${blocker.goal}» se conserva. Vuelve a ella antes de empezar otra práctica`;
 else if(activeRepair)line='Hay una reparación a medias. La siguiente acción la continúa';
 else if(offered)line='Antes de enseñarte, veamos qué ya sabes en unas pocas preguntas';
 else if(caseLine)line=caseLine;
 else line=(reviewsToday?`${reviewsToday} ${reviewsToday===1?'repaso':'repasos'} y seguimos con `:'Seguimos con ')+(topic?topic.name:'tu ruta');
 // Lote 2b2 C: con el plan de hoy terminado, Hoy dice «Listo por hoy ✓», lo de mañana y «Seguir otros 5 minutos».
 // Lote 2b7 1: en ese estado no se dice «Seguimos con X» encima de «Listo por hoy ✓».
 const dayDone=!blockedByOther&&!activeRepair&&Boolean(dailyToday(goal))&&!dailyCurrent(goal);
 if(!dayDone)card.append(E('p',line));
 if(dayDone)hoyDayDone(card,goal);
 let primary;
 if(dayDone)primary=null;
 else if(blockedByOther)primary=B('Volver a la reparación de '+blocker.goal,()=>openGoalMap(blocker.id));
 else if(activeRepair)primary=B('Seguir donde ibas',()=>{page='session';render()});
 else if(offered)primary=B('Hacer el diagnóstico (recomendado) · unos 5 minutos',()=>{startPlacement(goal);page='session';render()});
 else if(!hoyInProgress(goal))primary=B('Empezar · unos 5 minutos',()=>hoyStart(goal));
 else primary=B(dailyToday(goal)&&!dailyCurrent(goal)?'Seguir aprendiendo':'Continuar',()=>hoyStart(goal));
 // Lote 2c: sin llamadas de hoy, Hoy ofrece las preguntas rápidas o dice que vuelva mañana (nunca un error).
 const quota=(!dayDone&&!blockedByOther&&!activeRepair&&!offered)?briefQuotaView(goal):{};
 if(quota.hidePrimary)primary=null;
 if(quota.primary)primary=quota.primary;
 if(quota.line)card.append(E('p',quota.line));
 if(primary)card.append(primary);
 const probe=!dayDone&&!caseLine&&!quota.line&&!offered&&!activeRepair&&!blockedByOther&&topic?areaProbeOffer(goal,topic.id):null;if(probe)card.append(probe);
 const resume=missionResumeButton(goal,now());if(resume&&!tarjetaMision)card.append(resume);
 if(offered&&!blockedByOther)card.append(B('Empezar desde el principio · unos 5 minutos',()=>declinePlacement(goal),true));
 const flat=plan.groups.flatMap(x=>x.topics),idx=plan.next?flat.findIndex(t=>t.node_id===plan.next.node_id):-1,cur=idx>=0?flat[idx]:flat.find(HOY_OPEN)||null,nxt=flat.slice(idx+1).find(HOY_OPEN)||null,done=flat.filter(t=>!HOY_OPEN(t)).length;
 const way=E('div');way.className='hoy-camino';
 way.append(E('small',`Camino · ${done} de ${flat.length} temas`),E('p',cur?`Ahora: ${cur.name}`:'Ruta completa por ahora'),E('p',nxt?`Después: ${nxt.name}`:'Sin temas siguientes'),B('Ver mi camino',()=>{page='camino';render()},true));
 card.append(way);
 const links=E('div');links.className='hoy-links';
 // Lote 2e 15 c: sin cuota, el botón principal de arriba ya dice lo que hay; este enlace no llevaría a nada.
 if(!activeRepair&&!blockedByOther&&!offered&&!quota.line){links.append(B('Tengo prisa',()=>briefStart(goal),true));if(intensiveOffered(goal)&&(dayDone||!hoyInProgress(goal)))links.append(intensiveButton(goal))}
 if(CASE_RECOMMENDED_PROFILES.includes(domainProfileOf(goal)))links.append(B('Registrar un caso',()=>caseQuickGoto(goal.id),true));// Lote 3d 7: siempre el caso rápido; «Completar» lleva al largo
 if(links.children.length)card.append(links);
 if(Array.from(links.children).some(x=>x.textContent.startsWith('Intensivo'))){const t=intensiveQuotaText(briefInfo[goal.id]?.calls_left);if(t)card.append(E('small',t))}
 app.append(card);
 const notice=policyNoticeView(goal);if(notice)app.append(notice);app.append(safetyFoot());
}
// Aviso de seguridad y confidencialidad: texto pequeño al pie de Hoy y de Más (lote 1b, D1).
const SAFETY_TEXT='Usa ejemplos no confidenciales. Verifica cualquier decisión técnica o de seguridad con procedimientos autorizados; este tutor puede equivocarse.';
function safetyFoot(){const p=E('p',SAFETY_TEXT);p.className='safety-foot';return p}
function caminoView(){
 let goal=g();if(!goal){page='home';render();return}
 maybeExpandArea(goal);goal.reviews=Array.isArray(goal.reviews)?goal.reviews:[];
 app.replaceChildren();nav();
 const blocker=blockingRepairGoal(),blockedByOther=Boolean(blocker&&blocker.id!==goal.id),activeRepair=Boolean(topContext(goal)||(goal.pending_repair_diagnosis?.status!=='POSTPONED'&&pendingRepairDiagnosisCurrent(goal,goal.pending_repair_diagnosis))),plan=studyPlan(goal,now());
 entryCards(goal);
 {const box=block('Tu camino');{const line=missionCaminoLine(goal);if(line)box.append(line)}planHeader(box,goal,plan,!blockedByOther,false);pathView(box,plan,goal,!blockedByOther,false);box.append(B('Ver el plan completo',()=>{page='plan';render()},true))}
 if(goalAreas(goal).length)renderAreas(block('Áreas de la meta'),goal);
 renderEvidenceMap(block('Mapa de habilidades y evidencia'),goal);
 let list=block('Cobertura del objetivo');
 for(let n of relevant(goal)){let c=coverageOf(goal,n.id),progress=deriveCoverage(c,{events:goal.events||[]}),mark=progress.mastered?'✓':progress.status==='UNKNOWN'?'○':'→';list.append(E('p',`${mark} ${n.name} · ${coverageLabel(progress.status)} · ${progress.dimensions.filter(d=>d.required).map(d=>humanLabel(d.name||d.id)+': '+coverageLabel(d.status)).join(', ')} · ${n.outcome}`));if(!activeRepair&&!blockedByOther){list.append(B('Retomar habilidad: '+n.name,()=>focusTopic(goal,n.id),true));if(canQuickTest(goal,n.id)&&!lastExposure(goal,n.id))list.append(B('Ponme a prueba: '+n.name,()=>startQuickTest(goal,n.id),true));else if(canOfferEvidenceCheck(goal,n.id))list.append(B('Comprobar evidencia: '+n.name,()=>startConfirmation(goal,n.id),true));let offer=anchorOffer(goal,n.id);if(offer)list.append(offer);let tOffer=transferOffer(goal,n.id);if(tOffer)list.append(tOffer)}}
 if(!blockedByOther&&goal.reviews.length)schedulePanel(block('Calendario de repasos'),goal);
 if(!blockedByOther&&dailyToday(goal))dailyPanel(block('Sesión de hoy'),goal);
 {const prog=block('Progreso');prog.append(E('p','Tu nivel y el informe de lo que has demostrado, cada uno en su pantalla.'),B('Nivel experto',()=>{page='expert';render()},true),B('Informe',()=>{page='report';render()},true));
  if(activeRepair&&!blockedByOther){let ctx=topContext(goal),ep=ctx&&ctx.episode_id?repairEpisode(goal,ctx.episode_id):null;if(ep&&!ep.closed_at)prog.append(B('Dejar este refuerzo',()=>{abandonRepairEpisode(goal,ep);render()},true))}}
}
function practiceBox(goal){
 const box=block('Prácticas sueltas');
 const blocker=blockingRepairGoal(),blockedByOther=Boolean(blocker&&blocker.id!==goal.id),activeRepair=Boolean(topContext(goal)||(goal.pending_repair_diagnosis?.status!=='POSTPONED'&&pendingRepairDiagnosisCurrent(goal,goal.pending_repair_diagnosis)));
 if(blockedByOther||activeRepair){box.append(E('p','Para proteger el contexto activo, las prácticas sueltas están disponibles después de pausar o cerrar la reparación.'));return box}
 const rq=reviewQueue(goal,now()),due=rq.ordered;
 if((goal.mixed&&goal.mixed.status&&goal.mixed.status!=='done')||(goal.beto&&goal.beto.status&&goal.beto.status!=='done')||(goal.production&&goal.production.status==='active'))box.append(B('Continuar la práctica en curso',()=>{page='session';render()}),E('small','Termina o sal de la práctica en curso para ver las demás (Encuentra el error, Beto, retos…).'));
 if(!PLACEMENT_ACTIVE_STATES.has(goal.placement?.status)&&placementHasUnknown(goal))box.append(B('Diagnosticar lo que ya sé',()=>{startPlacement(goal);page='session';render()},true));
 if(goal.criterion_draft?.activity)box.append(B(goal.criterion_draft.status==='EVALUATED'?'Ver resultado de criterios':'Continuar opción + explicación',()=>resumeCriterionActivity(goal)));
 if(compositionAvailable(goal))box.append(B('Práctica de composición',()=>{startMixed(goal,'composition');page='session';render()},true));
 if(mixedAvailable(goal))box.append(B('Práctica intercalada',()=>{startMixed(goal);page='session';render()},true));
 if(errorHuntAvailable(goal))box.append(B('Encuentra el error',()=>{startMixed(goal,'error_hunt');page='session';render()},true));
 if(betoAvailable(goal))box.append(B('Enséñale a Beto',()=>{startBeto(goal);page='session';render()},true));
 if(challengeAvailable(goal))box.append(B('Retos del mundo real',()=>{startChallenge(goal);page='session';render()},true));
 if(caseAvailable(goal))box.append(B(caseActiveEntry(goal)?'Continuar el caso práctico':'Caso práctico',()=>caseOpenAll(goal),true));
 if(productionAvailable(goal))box.append(B('Práctica de cálculo',()=>{startProduction(goal);page='session';render()},true));
 if(goal.challenge&&goal.challenge.status==='active')box.append(B('Continuar el reto',()=>{page='session';render()},true),E('small','Termina o descarta el reto para ver las demás prácticas.'));
 box.append(B('Practicar opción + explicación',()=>task('Preparando actividad de criterios…',()=>requestCriterionActivity(goal))),B(`Repasar (${due.length})`,()=>{if(!due.length){note('Aún no hay repasos pendientes.');return}goal.session.mode='REVIEW';goal.session.node=rq.offer[0]||due[0].id;save();page='session';render()},due.length===0));
 return box
}
function masView(){
 let goal=g();app.replaceChildren();nav();
 if(goal){const notice=policyNoticeView(goal);if(notice)app.append(notice);app.append(practiceBox(goal));app.append(caseLogCard(goal));app.append(missionPlaceCard(goal));app.append(domainCard(goal,{changed:()=>{save();render()}}));app.append(sysModelCard(goal));{let lc=langCard(goal);if(lc)app.append(lc)}if(goal.domain_profile==='motor'||(Array.isArray(goal.motor_log)&&goal.motor_log.length))app.append(motorCard(goal));{let cc=codeCard(goal);if(cc)app.append(cc)}}
 const ajustes=block('Ajustes y cuenta');
 if(goal)ajustes.append(B('Fuentes',()=>{page='sources';render()},true),B('Caso práctico',()=>caseOpenAll(goal),true));
 ajustes.append(B('Preferencias',()=>{page='preferences';render()},true),B('Aprendizaje',()=>{page='learning';render()},true),B('Perfiles',()=>{page='profiles';render()},true),B('Metas',()=>{page='home';render()},true),B('Exportar respaldo',()=>task('Preparando respaldo…',backup),true));
 if(authActive())ajustes.append(B('Cerrar sesión',()=>task('Cerrando sesión…',logout),true));
 app.append(migrationBox());app.append(safetyFoot());
}
// Pantalla de estudio (lote 1b): durante una lección no hay menú ni tarjeta de meta; «⋯» reúne las salidas y los porqués.
// Lote 2d 3: el «⋯» describe la actividad que se ve, no la sesión: act = {node_id, kind, excerpt}. En práctica variada,
// cálculo, reto, Beto y diagnóstico no hay «Dejar este tema»; hay «Salir de la práctica» (guarda y va a Hoy).
const PRACTICE_ACTIVITY_KINDS=new Set(['mixed','produce','challenge','beto','diagnostic']);
const REPORT_KIND_OF={learn:'lesson',mixed:'question',produce:'question',challenge:'question',beto:'question',diagnostic:'placement',mission:'mission'};
function studyMenu(goal,act=null){
 const menu=E('details'),summary=E('summary','⋯'),salir=B('Salir a Hoy',()=>{page='dashboard';render()},true);
 const extras=E('div'),report=E('div');
 extras.className='study-menu-extras';report.className='study-report-slot';
 menu.className='study-menu';summary.setAttribute?.('aria-label','Opciones de esta actividad');menu.salir=salir;menu.append(summary,extras,report,salir);
 menu.put=(...xs)=>{extras.append(...xs)};
 // «Esto está mal» toma el tipo de la actividad abierta (pregunta, lección…): reportButton lo sustituye.
 menu.report=(...xs)=>{report.replaceChildren(...xs)};
 if(act&&PRACTICE_ACTIVITY_KINDS.has(act.kind))menu.put(B('Salir de la práctica',()=>{save();page='dashboard';render()},true));
 else if(goal.session?.confirmation?.purpose==='test'&&goal.session.mode==='CONFIRMATION'&&!topContext(goal))menu.put(B('Dejar la prueba',()=>quickTestLeave(goal),true));
 else if(goal.session?.node&&!topContext(goal)&&goal.session.mode!=='CONFIRMATION')menu.put(B('Dejar este tema por ahora',()=>continuePending(goal),true));
 menu.report(...studyReportButton(goal,act));
 return menu
}
// Pantalla de estudio para cualquier actividad (R2): sin barra de pestañas, con «⋯» (salidas y «Esto está mal»).
// Lote 2 (pulido 4): el texto explicativo de una práctica queda en una línea; el resto va en «⋯».
function studyIntro(box,short,full){box.append(E('small',short));if(box.studyMenu)box.studyMenu.put(E('small',full))}
function studyBlock(goal,label='',act=null){app.replaceChildren();studyPut=null;setStudyMode(false);const box=E('section'),menu=studyMenu(goal,act);box.className='box activity-panel study-panel';box.studyMenu=menu;box.append(menu);if(label){const k=E('p',label);k.className='activity-kicker';box.append(k)}app.append(box);studyPut=menu;setStudyMode(true);return box}
// «Esto está mal» de la actividad abierta: reporta el tema y su lección, sea cual sea la forma de la actividad.
function studyReportButton(goal,act=null){
 const holder=E('div'),nodeId=act?(act.node_id||null):(goal.session?.node||null),lesson=!act&&nodeId?goal.lessons?.[nodeId]:null,excerpt=act?String(act.excerpt||'').slice(0,600):String(lesson?.explanation||'').slice(0,600),kind=act?(REPORT_KIND_OF[act.kind]||'lesson'):'lesson';
 const open=B('Esto está mal',()=>{open.disabled=true;const why=E('textarea');why.placeholder='Opcional: ¿qué está mal?';holder.append(why,B('Enviar reporte',()=>task('Enviando reporte…',async()=>{const text=why.value.trim().slice(0,200);await api('/api/content/report',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:nodeId,kind,item_id:'',excerpt,note:text});goal.flagged_content=[...(goal.flagged_content||[]),{node_id:nodeId,kind,excerpt:excerpt.slice(0,200),note:text,at:Date.now()}].slice(-30);save();holder.replaceChildren(E('small','Reporte guardado. Gracias: se usará para revisar este contenido.'))}),true))},true);
 return [open,holder]
}
// Lote 2c «Tengo prisa» (brief_quick_v1): tres preguntas de opción múltiple sin esperar al modelo.
// La clave vive en el servidor: /api/brief/next no la envía y /api/brief/answer la revela solo tras responder.
// La sesión rápida no llama al modelo, no crea evidencia, no mueve repasos ni cobertura. Sí marca el día como cerrado (racha).
// La reserva se rellena con UNA llamada al cerrar una sesión normal (solo si queda cuota); si falla, nadie lo ve.
const BRIEF_VERSION='brief_quick_v1',BRIEF_PICK_UI=3,BRIEF_KEY_PREFIX='ruta.brief.asked.';
let briefState=null;
const briefInfo={};
function briefLoadInfo(goal){
 if(!goal)return;
 api('/api/brief/status',{goal_id:goal.id}).then(d=>{briefInfo[goal.id]={reserve:Number(d.reserve)||0,calls_left:Number(d.calls_left),can_refill:d.can_refill===true,at:now()};if(page==='dashboard')render()}).catch(()=>{const old=briefInfo[goal.id];briefInfo[goal.id]=old&&!old.failed&&dailyDate(old.at)===dailyDate(now())?{...old,at:now(),loading:false}:{reserve:0,calls_left:null,can_refill:false,at:now(),failed:true}});
}
// Hoy: sin llamadas de hoy, el botón principal ofrece las preguntas rápidas o dice que vuelva mañana. Nunca muestra un error.
// Lote 2e 13: el botón dice cuántas preguntas hay de verdad («1 pregunta rápida» si solo hay una).
function briefLabel(n){return (n===1?'1 pregunta rápida':n+' preguntas rápidas')+' (sin gastar llamadas)'}
function briefQuotaView(goal){
 const info=briefInfo[goal.id];
 if(info===undefined){briefInfo[goal.id]=null;briefLoadInfo(goal);return {}}
 // Lote 2f 6: la cuota y la reserva se piden de nuevo cuando cambia el día; la vista de hoy muestra el dato de hoy.
  // También tras un minuto: lo gastado al estudiar cambia la cuenta, y los avisos de cuota dependen de ella.
 if(info&&!info.loading&&(dailyDate(info.at)!==dailyDate(now())||now()-info.at>60000)){info.loading=true;briefLoadInfo(goal)}
 if(!info||info.failed||!(info.calls_left===0)||expertToday(goal,'mission'))return {};// la misión de hoy no usa la IA
 if(info.reserve>=1)return {primary:B(briefLabel(Math.min(info.reserve,BRIEF_PICK_UI)),()=>briefStart(goal)),line:'Hoy ya se usó el límite gratis de la IA; mañana se renueva.',hidePrimary:false};
 return {line:'Por hoy ya no hay llamadas; vuelve mañana.',hidePrimary:true};
}
// Al cerrar una sesión normal: una sola petición al día y solo si hace falta reserva. Sin espera ni error visible.
function briefRefillSoon(goal){
 if(!goal||!Array.isArray(goal.nodes))return;
 const day=dailyDate(now()),key=BRIEF_KEY_PREFIX+goal.id+'.'+day;
 try{if(localStorage.getItem(key))return;localStorage.setItem(key,'1')}catch{}
 const taught=Object.keys(goal.lessons||{}).filter(id=>goal.nodes.some(n=>n.id===id)).slice(0,6);
 if(!taught.length)return;
 api('/api/brief/refill',{goal_id:goal.id,goal:goal.goal,node_ids:taught,nodes:goal.nodes.map(n=>({id:n.id,name:n.name,outcome:n.outcome,prerequisites:Array.isArray(n.prerequisites)?n.prerequisites:[]}))}).then(()=>briefLoadInfo(goal)).catch(()=>{});
}
function briefStart(goal){
 briefState={goal_id:goal.id,status:'loading',items:[],index:0,results:[]};
 page='rapida';render();
 api('/api/brief/next',{goal_id:goal.id}).then(d=>{
  if(!briefState||briefState.goal_id!==goal.id)return;
  const items=Array.isArray(d.items)?d.items.slice(0,BRIEF_PICK_UI):[];
  briefState={...briefState,status:items.length?'ready':'none',items};
  if(page==='rapida')render();
 }).catch(()=>{if(briefState&&briefState.goal_id===goal.id){briefState={...briefState,status:'none'};if(page==='rapida')render()}});
}
function briefAnswerView(box,goal,item){
 let chosen=null,feedback=E('div'),send=null;
 const options=item.options.map(o=>{const b=B('',()=>{chosen=o.id;options.forEach(x=>{x.className='option-card'+(x===b?' is-selected':'')});send.disabled=false},true);richInto(b,`${o.id}) ${o.text}`);b.className='option-card';return b});
 send=B('Responder',answerTap('',async()=>{
  const res=await api('/api/brief/answer',{goal_id:goal.id,item_id:item.item_id,selected_option_id:chosen});
  // Lote 2e 15 b: la correcta en verde con ✓ y la elegida fallada, igual que en el resto de preguntas; el veredicto es el título.
  markOptionResult(options,item.options,chosen,res);send.hidden=true;
  const ok=res.status==='CORRECT';
  feedback.replaceChildren(E('h3',ok?'Correcto.':'No coincide.'));
  if(!ok&&res.why)feedback.append(X('p','Idea a revisar: '+res.why));
  if(res.explanation)feedback.append(X('p',res.explanation));
  briefState.results.push({item_id:item.item_id,status:res.status});
  const last=briefState.index>=briefState.items.length-1;
  feedback.append(B(last?'Ver el cierre':'Siguiente',()=>{briefState.index+=1;render()}));
 }));
 send.disabled=true;
 box.append(X('h3',item.prompt),...options,send,feedback);
}
function briefClose(goal,box){
 const at=now(),correct=briefState.results.filter(r=>r.status==='CORRECT').length,total=briefState.results.length;
 markSessionClosed(at);
 briefLoadInfo(goal); // Lote 2f 6: tras una sesión rápida Hoy muestra la reserva que queda, no la de antes.
 box.append(E('h3','Sesión rápida terminada'),E('p',`${correct} de ${total} ${correct===1?'correcta':'correctas'}.`),E('p','No cuenta como prueba de dominio ni cambia tus repasos.'),E('p',closeTomorrowText(closeTomorrow(goal,at))));
 const when=E('div');box.append(when);closeWhenBlock(when,goal,at);
 box.append(B('Terminar',()=>{briefState=null;page='dashboard';render()}));
}
function briefPage(){
 const goal=g();if(!goal||!briefState||briefState.goal_id!==goal.id){page='dashboard';render();return}
 app.replaceChildren();setStudyMode(true);
 const box=E('section');box.className='box activity-panel study-panel';app.append(box);
 if(briefState.status==='loading'){box.append(E('p','Preparando tres preguntas…'));return}
 if(briefState.status==='none'){
  box.append(E('h3','Hoy no tengo preguntas guardadas'),E('p','Puedes hacer una sesión normal de unos 5 minutos.'),B('Empezar · unos 5 minutos',()=>{briefState=null;hoyStart(goal)}),B('Volver a Hoy',()=>{briefState=null;page='dashboard';render()},true));
  return;
 }
 if(briefState.index>=briefState.items.length){briefClose(goal,box);return}
 const item=briefState.items[briefState.index];
 box.append(E('small',`Pregunta ${briefState.index+1} de ${briefState.items.length}`));
 briefAnswerView(box,goal,item);
}
// Lote 2f 6: al volver a la pestaña, Hoy vuelve a pedir la cuota y la reserva (p. ej. tras cambiar de día mientras la app estaba abierta).
if(typeof document!=='undefined'&&document&&typeof document.addEventListener==='function')document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')return;const goal=typeof g==='function'?g():null;if(goal&&page==='dashboard')briefLoadInfo(goal)});
// topic_closure_v1 BEGIN
const TOPIC_CLOSURE_VERSION='topic_closure_v1',CLOSURE_MAX_IDEAS=7,CLOSURE_MIN_IDEAS=2,CLOSURE_LESSON_STEP_IDEAS=5,CLOSURE_EXPLANATION_SENTENCES=3,CLOSURE_MAX_CHAINS=3,CLOSURE_TEXT_MAX=600;
const CLOSURE_SOURCES=Object.freeze(['path','map','review_milestone','delayed_confirmed']),CLOSURE_REPASO_TEXT='Tienes un repaso pendiente de este tema. Recordar sin mirar es lo que lo fija; después verás el resumen.';
const CLOSURE_NOTE='Resumen automático de lo que se enseñó. No cambia tu progreso ni cuenta como práctica.';
let closure=null,closurePage=null;
const closureCache=new WeakMap();
function setClosureForTests(value){closure=value||null;return closure}
function setMilestoneForTests(value){milestone=value||null;return milestone}
function lastEvidenceEvent(goal){return (Array.isArray(goal?.events)?goal.events:[]).filter(e=>e&&e.type==='EVIDENCE').pop()||null}
// Solo tras un acierto (CORRECT) el cierre puede aparecer; cualquier otro resultado no abre nada.
function closureFromPractice(goal,id,kind,event){if(!goal||!id||!event||!event.attempt_id||event.result!=='CORRECT')return null;dailyLearnEnd(goal,'closed');closure={goal_id:goal.id,node_id:id,kind,last_attempt_id:event.attempt_id,closure_id:newId('closure')};return closure}
function closureActive(goal){if(!closure||!goal||closure.goal_id!==goal.id||!closure.last_attempt_id)return false;const last=lastEvidenceEvent(goal);return Boolean(last&&last.attempt_id===closure.last_attempt_id)}
function closureAvailable(goal,id){return Boolean((goal&&goal.lessons&&goal.lessons[id])||(goal&&goal.graph&&goal.graph.extracted&&goal.graph.extracted[id]))}
function topicClosureBlock(goal,id){
 if(!goal||!id)return null;
 if(awaitingDelayed(goal,id))return CLOSURE_REPASO_TEXT;
 const r=(Array.isArray(goal.reviews)?goal.reviews:[]).find(x=>x&&x.id===id);
 if(r&&Number.isFinite(r.due)&&r.due-now()<DAY)return CLOSURE_REPASO_TEXT;
 const s=goal.session||{};
 if(s.node===id&&['REVIEW','CONFIRMATION','TRANSFER_CHECK'].includes(s.mode))return CLOSURE_REPASO_TEXT;
 // Aproximación: un sondeo de transferencia emitido sin respuesta posterior también bloquea.
 const issued=transferIssued(goal,id);
 if(issued.length){const last=Math.max(...issued.map(e=>Number(e.at)||0));if(!(goal.events||[]).some(e=>e&&e.type==='EVIDENCE'&&e.node_id===id&&Number(e.timestamp??e.at)>last))return CLOSURE_REPASO_TEXT}
 return null;
}
function closureSentences(text){const s=String(text==null?'':text).replace(/\s+/g,' ').trim(),out=[];let cur='',math=false;for(let i=0;i<s.length;i++){const c=s[i];cur+=c;if(c==='$')math=!math;else if(!math&&(c==='.'||c==='!'||c==='?')&&(i+1>=s.length||s[i+1]===' ')){out.push(cur.trim());cur=''}}if(cur.trim())out.push(cur.trim());return out.filter(Boolean)}
function closureLessonIdeas(lesson){
 if(!lesson||typeof lesson!=='object')return [];
 const steps=Array.isArray(lesson.steps)?lesson.steps:[];
 const fromSteps=steps.map(x=>closureSentences(x&&(x.resolution||x.body))[0]||null).filter(Boolean).slice(0,CLOSURE_LESSON_STEP_IDEAS);
 const base=fromSteps.length?fromSteps:closureSentences(lesson.explanation).slice(0,CLOSURE_EXPLANATION_SENTENCES);
 return base.map((text,i)=>({text,number:i+1,prop_id:null,lesson_ref:null}));
}
function closureGraphIdeas(goal,nodeId,payload){
 const props=payload.propositions.filter(p=>p&&typeof p.prop_id==='string'&&typeof p.statement==='string'&&p.statement.trim());
 const byId=new Map(props.map(p=>[p.prop_id,p]));
 const chainsIn=(Array.isArray(payload.chains)?payload.chains:[]).filter(c=>c&&c.node_id===nodeId&&Array.isArray(c.premises)&&c.premises.length>=2&&c.premises.length<=3&&typeof c.conclusion==='string');
 const inChains=new Set(chainsIn.flatMap(c=>[...c.premises,c.conclusion]));
 const topic=[...new Map(props.filter(p=>(Array.isArray(p.node_ids)&&p.node_ids.includes(nodeId))||inChains.has(p.prop_id)).map(p=>[p.prop_id,p])).values()];
 const ref=goal?.graph?.extracted?.[nodeId]||null;
 const conclusions=new Set(chainsIn.map(c=>c.conclusion)),premises=new Set(chainsIn.flatMap(c=>c.premises));
 const inRef=p=>ref&&Array.isArray(p.lesson_refs)&&p.lesson_refs.includes(ref)?0:1;
 const role=p=>conclusions.has(p.prop_id)?0:premises.has(p.prop_id)?1:2;
 const shown=topic.map((p,i)=>({p,i})).sort((a,b)=>inRef(a.p)-inRef(b.p)||role(a.p)-role(b.p)||a.i-b.i).map(x=>x.p).slice(0,CLOSURE_MAX_IDEAS);
 if(shown.length<CLOSURE_MIN_IDEAS)return null;
 const numberOf=new Map(shown.map((p,i)=>[p.prop_id,i+1]));
 const goalNodes=new Set((goal.nodes||[]).map(n=>n.id));
 const ideas=shown.map((p,i)=>({prop_id:p.prop_id,text:p.statement.trim(),number:i+1,lesson_ref:ref&&Array.isArray(p.lesson_refs)&&p.lesson_refs.includes(ref)?ref:(Array.isArray(p.lesson_refs)?p.lesson_refs[0]||null:null)}));
 const chains=chainsIn.filter(c=>[...c.premises,c.conclusion].every(x=>numberOf.has(x))).slice(0,CLOSURE_MAX_CHAINS).map((c,k)=>({chain_id:String(c.chain_id||k),premises:c.premises.map(x=>numberOf.get(x)),conclusion:numberOf.get(c.conclusion),premise_texts:c.premises.map(x=>byId.get(x).statement.trim()),conclusion_text:byId.get(c.conclusion).statement.trim()}));
 const shared=shown.map(p=>({prop_id:p.prop_id,text:p.statement.trim(),number:numberOf.get(p.prop_id),nodes:[...new Set(Array.isArray(p.node_ids)?p.node_ids:[])].filter(x=>x!==nodeId&&goalNodes.has(x))})).filter(s=>s.nodes.length);
 return {source:'graph',ideas,chains,shared};
}
// Función pura: fuente grafo (si hay al menos dos ideas del tema), si no lección; si no hay nada, «none».
function closureIdeas(goal,nodeId,payload,lesson){
 const graph=payload&&typeof payload==='object'&&Array.isArray(payload.propositions)?closureGraphIdeas(goal,nodeId,payload):null;
 if(graph)return graph;
 const ideas=closureLessonIdeas(lesson);
 if(ideas.length)return {source:'lesson',ideas,chains:[],shared:[]};
 return {source:'none',ideas:[],chains:[],shared:[]};
}
function fetchClosureGraph(goal,nodeId){
 let perGoal=closureCache.get(goal);if(!perGoal){perGoal=new Map();closureCache.set(goal,perGoal)}
 if(perGoal.has(nodeId))return Promise.resolve(perGoal.get(nodeId));
 return api('/api/graph/get',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,node_id:nodeId}).then(res=>{const ok=res&&Array.isArray(res.propositions)?res:null;perGoal.set(nodeId,ok);return ok}).catch(()=>{perGoal.set(nodeId,null);return null});
}
function joinNames(list){if(list.length<=1)return list.join('');return list.slice(0,-1).join(', ')+' y '+list[list.length-1]}
function closureLinks(goal,nodeId,out){
 const d=E('details');d.className='closure-links';d.append(E('summary','Conexiones'));
 const names=id=>(goal.nodes.find(n=>n.id===id)||{}).name||id;
 const node=goal.nodes.find(n=>n.id===nodeId)||{};
 const chains=out.chains||[];
 chains.forEach(c=>{const nums=c.premises.map(String);const sentence=c.premises.length===2?nums.join(' y '):nums.slice(0,-1).join(', ')+' y '+nums[nums.length-1];
  const box=E('div');box.className='closure-chain';box.append(E('p','Juntas, las ideas '+sentence+' llevan a la '+c.conclusion));
  c.premise_texts.forEach(t=>box.append(X('div',t)));box.append(E('span','↓'));box.append(X('div',c.conclusion_text));d.append(box)});
 const prereq=(Array.isArray(node.prerequisites)?node.prerequisites:[]).filter(id=>goal.nodes.some(n=>n.id===id));
 if(prereq.length)d.append(E('p','Se apoya en: '+joinNames(prereq.map(names))));
 const unlocks=goal.nodes.filter(n=>Array.isArray(n.prerequisites)&&n.prerequisites.includes(nodeId)).map(n=>n.name||n.id);
 if(unlocks.length)d.append(E('p','Te prepara para: '+joinNames(unlocks)));
 (out.shared||[]).forEach(s=>d.append(E('p','La idea '+s.number+' también aparece en «'+s.nodes.map(names).join(', ')+'»')));
 return d;
}
function closureBody(goal,nodeId,payload,lesson){
 const out=closureIdeas(goal,nodeId,payload,lesson),wrap=E('div');
 if(out.source==='none'){wrap.append(E('p','No hay un resumen guardado de este tema.'));return wrap}
 const ol=E('ol');ol.className='closure-ideas';out.ideas.forEach(i=>ol.append(X('li',i.text)));wrap.append(ol);
 if(out.source==='lesson'&&lesson&&lesson.common_error)wrap.append(X('p','Error habitual: '+String(lesson.common_error)));
 wrap.append(closureLinks(goal,nodeId,out),E('small',CLOSURE_NOTE));
 return wrap;
}
function saveTopicExplanation(goal,id,text,closureId,source){
 const t=String(text==null?'':text).trim().slice(0,CLOSURE_TEXT_MAX);
 if(!t||!goal)return false;
 goal.events=Array.isArray(goal.events)?goal.events:[];
 goal.events.push({version:TOPIC_CLOSURE_VERSION,type:'TOPIC_SELF_EXPLANATION',node_id:id,closure_id:String(closureId||''),source:source==='reopen'?'reopen':'closure',text:t,at:now(),creates_evidence:false});
 save();return true;
}
function explainBox(goal,id,ctx){
 const owner=goal.profile_id||activeProfile?.profile_id,ex=E('details'),field=E('textarea'),msg=E('p'),btn=B('Guardar mi explicación',()=>{const text=field.value.trim();if(!text){msg.textContent='Escribe una explicación antes de guardar.';return}saveTopicExplanation(goal,id,text,ctx.closure_id,ctx.explain_source||'closure');draftClear(owner,'closure:'+id);field.disabled=true;btn.disabled=true;msg.textContent='Guardada. Compárala con las ideas de arriba: ¿te faltó alguna?'},true);
 ex.className='closure-explain';ex.append(E('summary','Explícalo con tus palabras'));field.placeholder='Escribe con tus palabras qué explica este tema.';bindDraft(field,owner,'closure:'+id);
 ex.append(field,btn,msg);return ex;
}
function closureCard(goal,id,ctx){
 const lesson=goal.lessons?.[id],n=goal.nodes.find(x=>x.id===id),sec=E('section');
 sec.className='closure';sec.append(X('h3','Ideas clave de «'+(n?.name||'este tema')+'»'));
 const body=E('div');sec.append(body);
 const cached=closureCache.get(goal)?.get(id);
 if(cached!==undefined){body.append(closureBody(goal,id,cached,lesson))}
 else{body.append(E('p','Cargando las ideas…'));fetchClosureGraph(goal,id).then(payload=>{body.replaceChildren(closureBody(goal,id,payload,lesson))}).catch(()=>{})}
 sec.append(explainBox(goal,id,ctx));
 return sec;
}
function milestonePanel(m){const panel=E('section');panel.className='milestone';panel.setAttribute?.('role','status');panel.append(E('h3',m.review?'Repaso hecho':m.awaiting_delayed?'Por confirmar otro día':m.supported?'Completado con apoyo':'Tema completado'),X('p',m.name),E('p',m.awaiting_delayed?'Lo resolviste hoy. Para darlo por aprendido falta acertarlo por tu cuenta otro día; te pondremos un repaso corto.':milestoneUnaidedText(m.unaided)),E('p',m.next_review?'Próximo repaso: '+new Date(m.next_review).toLocaleDateString('es-MX'):'Próximo repaso: aún sin fecha'),...(m.next_reason?[E('small',m.next_reason)]:[]));return panel}
function topicClosureScreen(box,goal){
 const active=closureActive(goal),m=milestoneActive(goal)?milestone:null;
 if(m)box.append(milestonePanel(m));
 if(active)box.append(closureCard(goal,closure.node_id,{closure_id:closure.closure_id,source:closure.kind,explain_source:'closure'}));
 else if(m&&m.node_id&&closureAvailable(goal,m.node_id)&&!topicClosureBlock(goal,m.node_id))box.append(B('Ideas clave del tema',()=>openTopicClosure(goal,m.node_id,'review_milestone','session'),true));
 box.append(B('Seguir',()=>{milestone=null;closure=null;dailyTurn(goal,()=>render())}));
}
// Reabrir: no escribe nada al pintar; el evento TOPIC_CLOSURE_OPENED solo se guarda al abrir el resumen.
function openTopicClosure(goal,id,source,back='session'){
 if(!goal||!id||!CLOSURE_SOURCES.includes(source))return false;
 if(!topicClosureBlock(goal,id)){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({version:TOPIC_CLOSURE_VERSION,type:'TOPIC_CLOSURE_OPENED',node_id:id,source,at:now(),creates_evidence:false});save()}
 closurePage={goal_id:goal.id,node_id:id,back:['session','plan','dashboard'].includes(back)?back:'session',source,closure_id:newId('closure')};
 page='closure';render();return true;
}
function topicClosurePage(){
 const cp=closurePage,goal=cp?store.goals.find(x=>x&&x.id===cp.goal_id):null;
 if(!goal){closurePage=null;page='home';render();return}
 app.replaceChildren();nav();
 const box=block(goal.goal),back=()=>{page=cp.back||'session';closurePage=null;render()};
 box.append(B('Volver',back,true));
 const blocked=topicClosureBlock(goal,cp.node_id);
 if(blocked){box.append(E('p',blocked));return}
 box.append(closureCard(goal,cp.node_id,{closure_id:cp.closure_id,source:cp.source,explain_source:'reopen'}));
}
// topic_closure_v1 END
const RESTORABLE_PAGES=new Set(['session','dashboard','camino','mas','plan','expert','learning','criteria','report','sources','case','mentor']);
let renderedPage=null;
function render(){studyPut=null;setStudyMode(false);try{document?.body?.classList?.toggle('intro-on',page==='profiles')}catch{};if(renderedPage!==page){renderedPage=page;try{globalThis.scrollTo?.(0,0)}catch{}}else keepStudyScroll();scheduleWayOut();if(!persistenceDirty)note('');try{if(activeProfile?.profile_id)localStorage.setItem('ruta.page.'+activeProfile.profile_id,RESTORABLE_PAGES.has(page)?page:'home')}catch{}if(page==='profiles')profilesView();else if(page==='home')home();else if(page==='learning')learningView();else if(page==='preferences')preferencesView();else if(page==='dashboard')dashboard();else if(page==='camino')caminoView();else if(page==='mas')masView();else if(page==='expert')expertView();else if(page==='report')reportView();else if(page==='sources')sourcesView();else if(page==='plan')planView();else if(page==='case')caseViewPage();else if(page==='mentor')mentorView();else if(page==='criteria')criterionView();else if(page==='closure')topicClosurePage();else if(page==='session_close')sessionClosePage();else if(page==='mision')missionPage();else if(page==='caso_rapido')caseQuickView();else if(page==='rapida')briefPage();else if(page==='bitacora')bitacoraView();else if(page==='bitacora_form')bitacoraFormView();else if(page==='bitacora_view')bitacoraDetailView();else if(page==='bitacora_review')caseReviewView();else if(page==='sistema')sysModelView();else if(page==='idiomas')langView();else if(page==='motor')motorPracticeView();else if(page==='codigo')codeView();else if(g()?.session?.mode==='CONTEXT'){let box=studyBlock(g()),why=E('details');why.className='why';why.append(E('summary','Por qué esta actividad'));tutorExplanation(why,g());box.studyMenu.put(why);contextScreen(box,g(),why)}else session()}
function setClockForTests(fn){clock=typeof fn==='function'?fn:()=>Date.now();return clock}
function setStoreForTests(value){store=value;page='session';return store}
function setProfileForTests(value,currentRevision=1){activeProfile=value;revision=currentRevision;return activeProfile}
function resolveInitialNavigation(){
 let goal=store&&Array.isArray(store.goals)?store.goals.find(x=>x&&x.id===store.active):null;
 if(!goal||goal.session?.mode!=='CONTEXT')return {page:'home',context:'none'};
 let stack=Array.isArray(goal.contextStack)?goal.contextStack:[],top=stack[stack.length-1],episode=top?.episode_id&&Array.isArray(goal.repairEpisodes)?goal.repairEpisodes.find(x=>x&&x.episode_id===top.episode_id):null;
 let activeStatuses=new Set(['OPEN','DIAGNOSING','REPAIRING','PARENT_RETEST','TRANSFER_CHECK']),valid=Boolean(top&&top.context_id&&top.episode_id&&episode&&!episode.closed_at&&activeStatuses.has(episode.status)&&(!top.status||['ACTIVE','PAUSED','RETURNING'].includes(top.status)));
 return {page:'session',context:valid?'active':'recover'}
}
// hosting_ready_v1: inicio de sesión opcional (solo botón de salida), recordatorios por calendario suscribible y aviso al abrir. Nada de esto es evidencia ni cuenta para la racha.
let authInfo=null,reminderNoticeDismissed=false,reminderLink=null;
async function loadAuthInfo(){try{const r=await fetch('/api/auth/status');authInfo=r&&r.ok?await r.json():null}catch(e){authInfo=null}return authInfo}
function authActive(){return Boolean(authInfo&&authInfo.auth==='required')}
function setPageForTests(value){page=value}
function getStoreForTests(){return store}
function setAuthForTests(value){authInfo=value;reminderNoticeDismissed=false;reminderLink=null}
async function logoutAll(){if(!confirm('Se cerrarán TODAS las sesiones abiertas, también en tus otros dispositivos. ¿Continuar?'))return;try{await flushSave()}catch(e){}try{await api('/api/logout/all',{})}catch(e){}globalThis.location?.reload?.()}
async function logout(){try{await flushSave()}catch(e){}try{await api('/api/logout',{})}catch(e){}globalThis.location?.reload?.()}
function reminderNoticeInfo(at=now()){try{if(!activeProfile||reminderNoticeDismissed||page!=='home')return null;const goal=g();if(!goal||!Array.isArray(goal.reviews)||!goal.reviews.length)return null;const q=reviewQueue(goal,at);if(!q.due_total)return null;const start=localDayStart(at);if(studyAnswers(store,start,localDayAfter(start))>0)return null;return {due:q.due_total}}catch(e){return null}}
function reminderNotice(){const info=reminderNoticeInfo();if(!info)return false;const bar=E('div');bar.className='reminder-notice';bar.setAttribute?.('role','status');bar.append(E('span',`Tienes ${info.due} ${info.due===1?'repaso vencido':'repasos vencidos'} y hoy aún no has estudiado.`));if(page!=='dashboard')bar.append(B('Ver repasos',()=>{page='dashboard';render()},true));bar.append(B('Ahora no',()=>{reminderNoticeDismissed=true;render()},true));app.append(bar);return true}
const REMINDER_DAY_NAMES=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
function reminderUrls(path){const origin=globalThis.location?.origin||'';const url=origin+path;/* por HTTPS solo se ofrece https://; webcal:// puede degradar a http */return {url,webcal:/^https:/i.test(origin)?null:url.replace(/^https?:/,'webcal:')}}
function reminderPayload(time,days,hide){let tz='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(e){}return {time,days,hide_goal_name:hide,timezone:tz,utc_offset_minutes:-new Date(now()).getTimezoneOffset()}}
function remindersPanel(){
 const box=block('Recordatorios','reminders-panel'),status=E('p','Cargando…'),form=E('div'),linkArea=E('div');status.setAttribute?.('role','status');
 box.append(E('p','Recibe un aviso diario y los repasos pendientes en el calendario de tu teléfono. Es solo un recordatorio: no cuenta como estudio ni para la racha.'),E('small','Aviso honesto: el calendario del teléfono solo se actualiza si puede alcanzar este servidor (PC encendida y Tailscale activo, o un servidor alojado).'),status,form,linkArea);
 const time=E('input');time.type='time';time.value='20:00';time.setAttribute?.('aria-label','Hora del recordatorio');
 const days=REMINDER_DAY_NAMES.map((name,i)=>{const row=E('label'),input=E('input');input.type='checkbox';input.checked=true;row.append(input,name);return {row,input,i}});
 const daysRow=E('div');daysRow.className='reminder-days';daysRow.append(...days.map(d=>d.row));
 const hideRow=E('label'),hide=E('input');hide.type='checkbox';hide.checked=false;hideRow.append(hide,'Ocultar el nombre de la meta en el calendario');
 const timeRow=E('label');timeRow.append('Hora: ',time);
 const read=()=>({time:time.value,days:days.filter(d=>d.input.checked).map(d=>d.i),hide:hide.checked});
 const show=(data)=>{
  const settings=data&&data.settings;linkArea.replaceChildren();
  if(settings){time.value=String(settings.hour).padStart(2,'0')+':'+String(settings.minute??0).padStart(2,'0');days.forEach(d=>{d.input.checked=(settings.days||[]).includes(d.i)});hide.checked=settings.hide_goal_name===true}
  const on=Boolean(data&&data.has_link&&settings&&settings.enabled);
  status.textContent=on?'Recordatorios activos.':'Recordatorios desactivados.';
  const mine=reminderLink&&reminderLink.profile===activeProfile?.profile_id?reminderLink.path:null;
  if(on&&mine){const u=reminderUrls(mine),field=E('div'),input=E('input');field.className='reminder-link';input.value=u.url;input.readOnly=true;input.setAttribute?.('aria-label','Enlace del calendario');const open=u.webcal?E('a','Suscribirme (webcal)'):null;if(open)open.href=u.webcal;
   field.append(E('p','Tu enlace privado (solo se muestra ahora; quien lo tenga ve tus recordatorios):'),input,...(open?[open,E('br')]:[]),B('Copiar enlace',async()=>{try{await navigator.clipboard.writeText(u.url);note('Enlace copiado.')}catch(e){input.select?.();note('Copia el enlace manualmente.',true)}},true),B('Descargar .ics',()=>{const a=E('a');a.href=mine;a.download='ruta-recordatorios.ics';a.click()},true),E('p',u.webcal?'En iPhone: toca «Suscribirme», o ve a Ajustes → Calendario → Cuentas → Añadir cuenta → Otra → Añadir calendario suscrito y pega el enlace.':'En iPhone: copia el enlace y ve a Ajustes → Calendario → Cuentas → Añadir cuenta → Otra → Añadir calendario suscrito; pégalo allí.'));linkArea.append(field)}
  else if(on)linkArea.append(E('small','Ya hay un enlace activo; por seguridad no se vuelve a mostrar. Si lo perdiste, regenera uno (el anterior deja de funcionar).'));
  actions.replaceChildren();
  actions.append(B(on?'Guardar cambios':'Activar recordatorios',()=>task('Guardando recordatorios…',async()=>{const v=read(),d=await api('/api/reminders/save',reminderPayload(v.time,v.days,v.hide));if(d.link_path)reminderLink={profile:activeProfile.profile_id,path:d.link_path};show(d)})));
  if(on)actions.append(B('Regenerar enlace',()=>{if(!confirm('El enlace anterior dejará de funcionar. ¿Continuar?'))return;task('Regenerando enlace…',async()=>{const d=await api('/api/reminders/regenerate',{});reminderLink={profile:activeProfile.profile_id,path:d.link_path};show(d)})},true),B('Desactivar',()=>task('Desactivando…',async()=>{const d=await api('/api/reminders/disable',{});reminderLink=null;show(d)}),true))
 };
 const actions=E('div');form.append(timeRow,daysRow,hideRow,actions);
 const ready=(async()=>{try{show(await api('/api/reminders/get',{}))}catch(e){status.textContent='No se pudo cargar los recordatorios: '+(e?.message||e)}})();
 return {box,ready};
}
async function bootstrap(){await loadAuthInfo();let selected=null;try{selected=localStorage.getItem(PROFILE_KEY)}catch{}if(selected){let saved=null;try{saved=localStorage.getItem('ruta.page.'+selected)}catch{}try{await selectProfile(selected);if(RESTORABLE_PAGES.has(saved)&&g()){page=saved;render()}return}catch{}}page='profiles';render()}
installVisualTheme();
if(typeof module!=='undefined'&&module.exports){module.exports={returnLabel,pendingRepairDiagnosisPanel,originalQuestion,openIntervention,dailyTargetOn,dailyTargetBlock,setMilestoneForTests,sessionCloseCard,closeAnsweredToday,placedProvenToday,temporalText,closeAchievements,closeRecall,closeTomorrowText,hoyDayDone,dailyTurn,dailyNext,dailyMore,dailyLearnEnd,dailyStepsDone,dailyBlockEnded,dailyDueReviews,dailyLearnAnswers,sessionClosePage,streak,markSessionClosed,closeCanDo,closeProof,closeTomorrow,closeSnoozed,closeSnooze,CLOSE_SNOOZE_MS,shortRepairApplies,startShortRepair,shortOffer,applyResult,activityContract,countsTowardBudget,milestonePanel,visitCapClosure,hoyStart,hoyBlockedByPractice,dailyCurrent,dailySkip,contrastNodeIds,contrastEvents,orderDiscriminationItems,CONTRAST_VERSION,TEACHING_REF_TYPES,workedAllowed,workedLadder,whyMode,applyWorkedBlank,applyWorkedWhy,workedNeedsTeaching,workedSelfSkip,workedStage,isStudyAnswer,teachingSupport,freezeTeachingSupport,returnToFullSupport,supportVetoes,TOPIC_CLOSURE_VERSION,lastExposure,closureBody,setClosureForTests,closureFromPractice,closureActive,closureAvailable,topicClosureBlock,closureIdeas,fetchClosureGraph,saveTopicExplanation,openTopicClosure,topicClosureScreen,topicClosurePage,TRANSFER_VERSION,transferBlock,startTransferProbe,fetchTransferProbe,transferImpact,transferProbeEvent,transferOffer,prqCandidates,renderAreas,eventTime,noteTeachingExposure,canOfferEvidenceCheck,DELAYED_VERSION,DELAYED_MIN_GAP_MS,ANCHOR_UNAVAILABLE_NOTE,delayedConfirmed,delayedImpact,awaitingDelayed,settled,delayedReady,policyNoticeView,anchorOffer,finishAwaitingDelayed,HARDENING_VERSION,EXPOSURE_TYPES,isHardAnchor,hardeningImpact,acknowledgePolicyNotice,recordFormativeExposure,recordAnchorUnavailable,anchorCooling,milestoneUnaidedText,DRAFT_PREFIX,persistenceControl,reloadFromDisk,downloadUnsavedSnapshot,markDraftForAttempt,unsavedAttemptCount,syncUnloadGuard,draftActivityId,draftKey,draftLoad,draftSave,draftClear,bindDraft,VISUAL_CSS,PREREQ_REVIEW_VERSION,PREREQ_REVIEW_MIN_FAILURES,prqFailures,prerequisiteReviews,prerequisiteReviewPending,prerequisiteReviewReason,prerequisiteReviewSync,prqShadow,PRACTICE_DIFFICULTY_VERSION,PRACTICE_BANDS,DIFFICULTY_WINDOW,DIFFICULTY_MIN_SAMPLE,DIFFICULTY_UP_RATE,DIFFICULTY_BASE_EXIT_RATE,DIFFICULTY_DOWN_RATE,DIFFICULTY_HYSTERESIS,eventBand,difficultySample,practiceBandState,practiceBand,lessonDifficultyReason,lessonBandStale,bandedQuestion,difficultyLine,confirmationPayload,nodeSufficientForBand,backupStatusText,caseShowModel,CASE_VERSION,CASE_KIND_DIMENSION,CASE_KIND_LABEL,caseEvidencedNodes,casePick,caseAvailable,caseClean,caseSyncIndex,caseStageEvidence,caseReconcile,caseSubmitStage,caseStart,caseRefresh,get caseUI(){return caseUI},caseReset,caseSummaryLines,caseViewPage,mentorAdd,mentorRevise,mentorAttestations,mentorNodeState,mentorStateOf,mentorEffectiveAt,mentorLine,mentorRegister,mentorRequestPackage,mentorView,startMentor,get mentorUI(){return mentorUI},rememberChallengeReport,normalizeCaseIndex,normalizeCaseDraft,authenticLine,MENTOR_STATE_TEXT,independentSuccesses,isStudyAnswer,studyAnswers,learningView,RICH_VERSION,exploreFailed,exploreKey,exploreSize,exploreRange,richSignal,texTokens,texToMathML,richParts,richInto,X,richClip,exploreParse,exploreEval,exploreValidate,explorePrediction,exploreCandidate,exploreView,exploreChart,exploreRun,exploreEvent,requestExplore,exploreUi,MOTIVATION_VERSION,MIN_STUDY_ANSWERS,DAILY_TARGETS,studyAnswers,streak,dailyTarget,setDailyTarget,motivationTick,dailyMilestoneActive,getDailyMilestone:()=>dailyMilestone,clearDailyMilestone:()=>{dailyMilestone=null},streakText,pathView,pathNode,planTopicLabel,planTopicBody,lessonProgress,lessonProgressView,verdictInfo,verdictPanel,makeMilestone,milestoneActive,milestoneView,getMilestone:()=>milestone,clearMilestone:()=>{milestone=null},VISUAL_CSS,THEME_KEY,preferredTheme,applyTheme,toggleTheme,installVisualTheme,STUDY_PLAN_VERSION,PLAN_STATE_TEXT,studyPlan,planView,planRow,planSummary,planHeader,planOverride,areaOpenButton,teachToCheck,dashboard,STUCK_VERSION,transitionRepairEpisode,markStuck,stuckClose,stuckRespond,stuckOffer,abandonRepairEpisode,openDirect,LADDER_VERSION,ladderShownLevel,ladderMarkShown,ladderMap,ladderEntry,ladderRung,ladderCapOffer,ladderAdvance,ladderRelearn,stepOtherWay,directFull,directOther,ladderAnswerValid,DIRECT_VERSION,DIRECT_PHASES,directWanted,startDirect,directQuestion,directValid,fetchDirect,applyDirectCheck,directReturn,directTeachingView,anchorSuggest,anchorOffer,stepLessonView,humanLabel,humanReason,uuid,newId,home,SOURCES_VERSION,SOURCES_NOTICE,fetchSources,addSource,removeSource,groundingBadge,sourcesOffer,regenerateWithSources,sourcesView,EXPERT_PROFILE_VERSION,applyExpertProfile,requestExpertProfile,competencyState,addExternalValidation,expertProfileBlock,endProduction,DAILY_VERSION,buildDailyPlan,ensureDaily,dailyToday,dailyCurrent,dailyMark,dailySkip,dailySync,dailySummary,dailyRun,dailyPanel,dailyDate,dailyLowQuota,TRUST_POLICY_VERSION,trustAnchored,createTrustAnchor,anchorNeed,independentSuccesses,sufficient,fadedAllowed,fetchFaded,applyFadedStep,fadedStage,FADE_VERSION,productionAvailable,startProduction,applyProductionResult,fetchProduction,PROD_VERSION,expertMark,expertLayerText,EXPERT_STALE_DAYS,reportButton,ensurePlacementItem,validatePhotoPayload,PHOTO_NOTICE,markPlacementReported,confirmButton,usageReport,masteryTimes,masteryLines,uncheckedNote,areaCheckNote,nodeCheck,savedCheck,humanReason,criterionQuestion,challengeAvailable,startChallenge,applyChallengeCommit,applyChallengeReport,CHALLENGE_STATUS,betoAvailable,startBeto,applyBetoTurn,BETO_MAX_TURNS,applyErrorFix,errorHuntAvailable,ERROR_HUNT_MAX,humanLabel,coverageLabel,gapStatusLabel,DEPTH_OPTIONS,RESTORABLE_PAGES,PLACEMENT_INFERENCE_MIN_CORRECT,placementSummary,continueAfterPlacement,stepsUnavailable,MAP_AREAS_VERSION,goalAreas,pendingAreas,incompleteTopics,shouldAutoExpand,areaEstimate,applyAreaExpansion,expandArea,maybeExpandArea,EXPERT_VERSION,EXPERT_LAYERS,expertOutcome,calibrationSummary,expertLayers,expertPanel,expertView,compositionChains,compositionAvailable,applyGraphExtraction,extractLessonGraph,lessonMaterial,lessonRef,graphState,MIXED_VERSION,nextReviewStep,lapseReview,SCHEDULE_VERSION,scheduleConfig,scheduleEntries,scheduleNodeModel,schedulePersonal,scheduleInterval,scheduleAfterReview,creditPrerequisites,ladderReschedule,creditEligible,revokeDeferrals,reviewCorrectionSync,reviewOriginalDue,studyFocus,sanitizeDeferrals,sanitizeScheduleNote,reviewQueue,queueText,personalText,reviewReasonText,upcomingReviews,scheduleSummary,schedulePanel,mixedCandidates,mixedAvailable,startMixed,applyDiscrimination,endMixed,STEP_VERSION,STEP_MAX_REPAIRS,stepsReady,stepState,currentStep,stepFinished,activeStepCheck,submitStepPrediction,openStepCheck,applyStepCheck,markStepUnresolved,applyStepRepair,finishStepLesson,PLACEMENT_VERSION,placementLimit,placementAncestors,placementDescendants,probedPlacementStatus,placementStatuses,nextPlacementNode,placementSkipped,placementPriorEvidence,startPlacement,declinePlacement,placementContract,applyPlacementAnswer,isLearningFailure,isContradiction,PLACEMENT_PRODUCTION_VERSION,placementProductionPlan,placementProductionState,placementProductionBlocked,placementProductionContract,applyPlacementProduction,applyPlacementProductionUnavailable,placementProductionReason,skipPlacementProductions,fetchPlacementProduction,placementPendingProduction,ensurePlacementProduction,renderPlacementProductionItem,placementStartNode,finishPlacement,placementFeedbackText,renderPlacementItem,curriculumContinued,readyToAdvance,normalizeLearnerConfidence,calibrationSignal,learnerSignals,LEARNER_SIGNAL_VERSION,HINT_LADDER_VERSION,HINT_LEVELS,normalizeHintLevel,maxHintLevel,repairHintLevel,hintBlocksIndependence,normalizeRepairCheckpoint,correctIndependent,normalizeGoalRelation,normalizeGoalRelations,createGoalRelation,setGoalRelationStatus,removeGoalRelationsForGoal,goalRelationsForNode,goalRelationCreatesCycle,relationEndpointAvailable,evidenceMapSnapshot,evidenceNetworkLayout,renderEvidenceMap,normalizeCriterionActivity,recordCriterionAssessment,criterionView,requestCriterionActivity,learningState,selectTutorAction,chooseNext,continuePending,lastExposure,TUTOR_POLICY_VERSION,MAX_NODE_ATTEMPTS,independentSuccesses,pendingEvidenceDimensions,confirmationTarget,confirmationPrompts,startConfirmation,finishPractice,acceptConfirmation,confirmationView,readyToAdvance,MIN_INDEPENDENT_SUCCESSES,MAX_CONFIRMATIONS_PER_VISIT,CONFIRMATION_KINDS,normalizeImportedStore,normalizeGoal,normalizeActivityContract,activityContract,kindDimensions,pendingActivityDimension,pendingReviewDimension,pendingReview,hasPendingReview,lessonRequest,session,evidenceTargets,activityEvidence,sufficient,deriveCoverage,updateCoverage,attemptDisposition,wasAttemptApplied,prepareRecord,record,verified,nextNode,masteredCount,progressDiscrepancy,derivedStartMode,startTeach,renderQuestion,applyResult,applyManualCorrection,normalizeRepairEpisode,normalizePendingRepairDiagnosis,createPendingRepairDiagnosis,retryRepairDiagnosis,postponeRepairDiagnosis,pendingRepairDiagnosisCurrent,prepareRepairPlan,prepareTeachingPackage,attachRepairTeachingPackage,createRepairEpisode,repairEpisode,repairEpisodes,episodeActivity,closeRepairEpisode,repairQuestionFingerprint,repairActivityRelation,equivalentRepairActivity,repairCanRequestHint,registerRepairHint,recordRepairExposure,beginRepairCheck,openRepairTeaching,showRepairExpansion,pauseRepairEpisode,resumeRepairEpisode,beginRepairCheckpoint,storeRepairCheckpointEvaluation,applyRepairCheckpoint,contextStack,canPushContext,pushContext,popContext,contextScreen,setClockForTests,setStoreForTests,setProfileForTests,resolveInitialNavigation,save,flushSave,startBrief,pauseBrief,schedule,EVIDENCE_POLICY_VERSION,REPAIR_POLICY_VERSION,REPAIR_TEACHING_VERSION,REPAIR_DIAGNOSIS_RECOVERY_VERSION,TEMPORAL_POLICY_VERSION,REPAIR_LIMITS,TARGETED_ACTIVITY_FAMILIES,REVIEW_ACTIVITY_KINDS,GOAL_RELATION_VERSION,GOAL_RELATION_TYPES,GOAL_RELATION_STATES,modelRoleLines,judgeModelName,loadAuthInfo,authActive,setAuthForTests,setPageForTests,profilesView,getStoreForTests,api,logout,logoutAll,reminderNoticeInfo,reminderNotice,remindersPanel,reminderUrls,reminderPayload,nav,preferencesView}}else bootstrap();
if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{readyAreas,casePickFor,ensureDaily,expertPlanned,caseOpenAll,areaHadCase,caseTurn,missionTurn,expertSlot,expertHoyLine,caseTodayScreen,caseTodaySnooze,missionExit,setCaseUIForToday:v=>{caseUI={...caseUI,...v};return caseUI},placementScope,placementSummary,startAreaProbe,areaProbeAvailable,areaProbeOffer,canQuickTest,startQuickTest,quickTestTarget,quickTestStep,quickTestToTeach,quickTestLeave,startPlacement,finishPlacement,placementHasUnknown,placementSkipped,curriculumContinued,intensivePlan,makeIntensive,intensiveToday,intensiveOffered,confirmationLimit,draftReadFields,draftWriteFields,focusTopic,setTodayLearnTopic,clearTeachingFor,continuePending,waitForDelayed,studyMenu,studyReportButton,api,task,taskWhenFree,answerGate,answerTap,seguirOtroMas,briefStart,briefPage,briefQuotaView,briefRefillSoon,briefLoadInfo,briefInfo,get briefState(){return briefState},setBriefStateForTests:v=>{briefState=v},caminoView,masView,chooseNext,DOMAIN_PROFILES,DOMAIN_LABELS,domainProfileOf,domainFieldsFromMap,goalRecordFromMap,withDomainProfile,setDomainProfile,domainVerifyNotice,domainCard,START_LEVELS,entryFormProblems,startLevelFields,withStartLevel,prereqHint,prereqHintDismiss,prereqHintTake,goalSplitCard,splitDismiss,topicHintCard,getPageForTests:()=>page});}
// case_log_v1 (cliente): bitácora de casos reales por meta, repaso espaciado del propio caso y debrief guiado.
// Todo es formativo: nada de esto crea EVIDENCE, cobertura, placementStatuses, lecciones ni cambia el calendario de temas.
// Los mutadores no guardan ni pintan: la pantalla llama a save() y render() después.
const CASE_LOG_VERSION='case_log_v1',CASE_LOG_MAX=60,CASE_LOG_HARD_MAX=200,CASE_ARCHIVE_BATCH=10,CASE_LOG_NODES_MAX=5;
const CASE_LOG_LIMITS=Object.freeze({title:120,symptom:1000,context:600,expected:600,hypotheses:600,tests:1000,root_cause:600,action:600,would_change:600});
const CASE_DEBRIEF_LIMITS=Object.freeze({question:200,answer:600,lesson:160});
const CASE_REVIEW_OFFSETS=Object.freeze([3,10,30]),CASE_REVIEW_NO_DAYS=3;
const CASE_REVIEW_RESULTS=Object.freeze({lo_recorde:'Lo recordé',parcial:'Parcial',no:'No'});
const CASE_RECOMMENDED_PROFILES=Object.freeze(['engineering','science','conceptual']);
const CASE_LOG_NOTICE='No escribas nombres de personas, clientes ni datos confidenciales. Se guarda en tu servidor. Solo se envía a la IA si después eliges «Profundizar con el tutor».';
const CASE_FIELD_LABELS=Object.freeze([['title','Título del caso'],['symptom','Qué se observó (síntoma)'],['context','Contexto: línea, producto, condiciones'],['expected','Qué esperaba que pasara'],['hypotheses','Hipótesis que consideré'],['tests','Pruebas que hice y qué salió'],['root_cause','Causa raíz'],['action','Acción o solución'],['would_change','Qué haría distinto']]);
let bitacoraUI=null;

function caseLogList(goal){return Array.isArray(goal?.case_log)?goal.case_log:[]}
// Activos: los que cuentan para el límite de 60 y entran en repaso. Archivados: fuera del límite y del repaso, pero visibles.
function caseLogActive(goal){return caseLogList(goal).filter(r=>r&&!r.archived)}
function caseLogArchived(goal){return caseLogList(goal).filter(r=>r&&r.archived)}
function caseLogDay(at){return dailyDate(at)}
// Suma días a una fecha local YYYY-MM-DD sin pasar por la hora del día (sin saltos por cambio de horario).
function caseDateAdd(day,n){let [y,m,d]=day.split('-').map(Number),t=new Date(Date.UTC(y,m-1,d+n));return t.getUTCFullYear()+'-'+String(t.getUTCMonth()+1).padStart(2,'0')+'-'+String(t.getUTCDate()).padStart(2,'0')}
function caseLogEvent(goal,type,fields,at){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type,version:CASE_LOG_VERSION,...fields,creates_evidence:false,at})}
function caseFind(goal,id){let rec=caseLogList(goal).find(r=>r&&r.id===id);if(!rec)throw Error('Ese caso ya no existe.');return rec}
// Validación de un formulario. Devuelve los campos limpios; lanza un Error en español si algo no cumple.
function caseLogClean(input,goal){
  const label=Object.fromEntries(CASE_FIELD_LABELS);
  const out={};
  for(const [key,max] of Object.entries(CASE_LOG_LIMITS)){
    const value=String(input?.[key]??'').trim();
    if(value.length>max)throw Error(`${label[key]} no puede pasar de ${max} caracteres.`);
    out[key]=value;
  }
  if(!out.title)throw Error('El título es obligatorio.');
  if(!out.symptom)throw Error('El síntoma es obligatorio: qué se observó.');
  const raw=[...new Set(Array.isArray(input?.node_ids)?input.node_ids:[])];
  if(raw.length>CASE_LOG_NODES_MAX)throw Error(`Elige como máximo ${CASE_LOG_NODES_MAX} temas relacionados.`);
  const known=new Set((goal?.nodes||[]).map(n=>n.id));
  out.node_ids=raw.filter(id=>typeof id==='string'&&known.has(id));
  out.root_cause_unknown=input?.root_cause_unknown===true;
  if(out.root_cause_unknown)out.root_cause='';
  return out;
}
// Repaso: solo si hay causa raíz registrada. Primer repaso a los 3 días del registro.
function caseReviewStart(fields,at){return fields.root_cause?{registered:caseLogDay(at),done:0,due:caseDateAdd(caseLogDay(at),CASE_REVIEW_OFFSETS[0]),retired:false}:null}
function caseLogAdd(goal,input,at=now()){
  if(caseLogActive(goal).length>=CASE_LOG_MAX)throw Error(`Esta meta ya tiene ${CASE_LOG_MAX} casos activos; usa «Archivar casos antiguos» o borra alguno antes de registrar otro.`);
  const fields=caseLogClean(input,goal);
  const rec={id:newId('case'),created_at:at,updated_at:at,...fields,origin:input?.origin==='mission'?'mission':null,archived:false,archived_at:null,debrief:null,review:caseReviewStart(fields,at)};
  goal.case_log=[...caseLogList(goal),rec];
  caseLogEvent(goal,'CASE_LOGGED',{case_id:rec.id},at);
  return rec;
}
function caseLogEdit(goal,id,input,at=now()){
  const old=caseFind(goal,id),fields=caseLogClean(input,goal);
  const rec={...old,...fields,origin:old.origin==='mission'?'mission':null,updated_at:at,review:fields.root_cause?(old.review||caseReviewStart(fields,at)):null};
  goal.case_log=caseLogList(goal).map(r=>r.id===id?rec:r);
  caseLogEvent(goal,'CASE_EDITED',{case_id:id},at);
  return rec;
}
// Borrar exige confirmación explícita (la pantalla pregunta antes).
function caseLogDelete(goal,id,opts={},at=now()){
  if(opts?.confirmed!==true)throw Error('Confirma el borrado para quitar este caso.');
  caseFind(goal,id);
  goal.case_log=caseLogList(goal).filter(r=>r.id!==id);
  caseLogEvent(goal,'CASE_DELETED',{case_id:id},at);
  return true;
}
function caseRelatedCount(goal,nodeId){return caseLogActive(goal).filter(r=>Array.isArray(r.node_ids)&&r.node_ids.includes(nodeId)).length}
// Archivar: marca los activos más antiguos (por fecha de registro). Restaurar exige hueco en el límite de activos.
function caseLogArchiveOld(goal,at=now(),count=CASE_ARCHIVE_BATCH){
  let victims=caseLogActive(goal).sort((a,b)=>(a.created_at||0)-(b.created_at||0)).slice(0,count);
  if(!victims.length)throw Error('No hay casos activos que archivar.');
  for(let v of victims){v.archived=true;v.archived_at=at;v.updated_at=at;caseLogEvent(goal,'CASE_ARCHIVED',{case_id:v.id},at)}
  return victims.map(v=>v.id);
}
function caseLogRestore(goal,id,at=now()){
  let rec=caseFind(goal,id);
  if(!rec.archived)throw Error('Ese caso no está archivado.');
  if(caseLogActive(goal).length>=CASE_LOG_MAX)throw Error(`Ya tienes ${CASE_LOG_MAX} casos activos; archiva alguno antes de restaurar este.`);
  rec.archived=false;rec.archived_at=null;rec.updated_at=at;
  caseLogEvent(goal,'CASE_RESTORED',{case_id:id},at);
  return rec;
}
function caseReviewedToday(goal,at=now()){let day=caseLogDay(at);return (goal?.events||[]).some(e=>e&&e.type==='CASE_REVIEWED'&&caseLogDay(Number(e.at))===day)}
function caseReviewAnsweredToday(goal,caseId,at=now()){let day=caseLogDay(at);return (goal?.events||[]).some(e=>e&&e.type==='CASE_REVIEWED'&&e.case_id===caseId&&caseLogDay(Number(e.at))===day)}
function caseReviewPending(goal,caseId,at=now()){let rec=caseLogList(goal).find(r=>r.id===caseId),r=rec?.review;return Boolean(r&&!rec.archived&&!r.retired&&r.due&&r.due<=caseLogDay(at))}
// Como máximo un repaso de caso por día (local). Devuelve la lista con a lo sumo un caso.
function caseReviewDue(goal,at=now()){
  if(caseReviewedToday(goal,at))return [];
  let today=caseLogDay(at);
  return caseLogActive(goal).filter(r=>r.review&&!r.review.retired&&r.review.due&&r.review.due<=today).sort((a,b)=>a.review.due<b.review.due?-1:a.review.due>b.review.due?1:0).slice(0,1);
}
// Autoevaluación: «Lo recordé» y «Parcial» avanzan el calendario; «No» vuelve a +3 días; tras 3 repasos se retira.
function caseReviewAnswer(goal,id,result,at=now()){
  const rec=caseFind(goal,id),r=rec.review;
  if(!r||rec.archived||r.retired||!r.due||r.due>caseLogDay(at))throw Error('Este caso no tiene repaso pendiente.');
  if(!Object.prototype.hasOwnProperty.call(CASE_REVIEW_RESULTS,result))throw Error('Resultado de repaso no válido.');
  if(caseReviewedToday(goal,at))throw Error('Ya hiciste un repaso de caso hoy.');
  let today=caseLogDay(at);
  r.done+=1;
  if(r.done>=CASE_REVIEW_OFFSETS.length){r.retired=true;r.due=null}
  else if(result==='no')r.due=caseDateAdd(today,CASE_REVIEW_NO_DAYS);
  else{let sched=caseDateAdd(r.registered,CASE_REVIEW_OFFSETS[r.done]);r.due=sched>today?sched:caseDateAdd(today,1)}
  caseLogEvent(goal,'CASE_REVIEWED',{case_id:id,result},at);
  return rec;
}
// Debrief: 2 o 3 preguntas (servidor), respuestas opcionales y lecciones (servidor, solo con lo escrito por el aprendiz).
function caseDebriefQuestions(goal,id,questions,at=now()){
  const rec=caseFind(goal,id);
  if(rec.debrief)throw Error('Este caso ya tiene debrief.');
  const qs=(Array.isArray(questions)?questions:[]).map(x=>String(x??'').trim());
  if(qs.length<2||qs.length>3)throw Error('El debrief debe traer de 2 a 3 preguntas.');
  for(const q of qs){if(!q)throw Error('Una pregunta del debrief llegó vacía.');if(q.length>CASE_DEBRIEF_LIMITS.question)throw Error(`Cada pregunta del debrief puede tener máximo ${CASE_DEBRIEF_LIMITS.question} caracteres.`)}
  if(new Set(qs.map(q=>q.toLowerCase())).size!==qs.length)throw Error('Las preguntas del debrief deben ser distintas.');
  rec.debrief={questions:qs,answers:[],lessons:[],closed:false};rec.updated_at=at;
  caseLogEvent(goal,'CASE_DEBRIEF_QUESTIONS',{case_id:id,count:qs.length},at);
  return rec;
}
function caseDebriefAnswers(goal,id,answers,at=now()){
  const rec=caseFind(goal,id),d=rec.debrief;
  if(!d||d.closed)throw Error('Este debrief ya está cerrado o no existe.');
  const list=(Array.isArray(answers)?answers:[]).map(x=>String(x??'').trim());
  if(list.length>d.questions.length)throw Error('Hay más respuestas que preguntas.');
  for(const a of list)if(a.length>CASE_DEBRIEF_LIMITS.answer)throw Error(`Cada respuesta puede tener máximo ${CASE_DEBRIEF_LIMITS.answer} caracteres.`);
  d.answers=d.questions.map((_,i)=>list[i]||'');
  rec.updated_at=at;
  caseLogEvent(goal,'CASE_DEBRIEF_ANSWERED',{case_id:id,answered:d.answers.filter(Boolean).length},at);
  return rec;
}
function caseDebriefLessons(goal,id,lessons,at=now()){
  const rec=caseFind(goal,id),d=rec.debrief;
  if(!d||d.closed)throw Error('Este debrief ya está cerrado o no existe.');
  const list=(Array.isArray(lessons)?lessons:[]).map(x=>String(x??'').trim());
  if(list.length<2||list.length>4)throw Error('El cierre debe traer de 2 a 4 lecciones.');
  for(const l of list){if(!l)throw Error('Una lección llegó vacía.');if(l.length>CASE_DEBRIEF_LIMITS.lesson)throw Error(`Cada lección puede tener máximo ${CASE_DEBRIEF_LIMITS.lesson} caracteres.`)}
  d.lessons=list;d.closed=true;rec.updated_at=at;
  caseLogEvent(goal,'CASE_DEBRIEF_CLOSED',{case_id:id,lessons:list.length},at);
  return rec;
}
// Peticiones al servidor. El caso viaja como dato; el servidor valida perfil, meta y cada respuesta del modelo.
function caseLogPayload(goal,rec){
  return {goal_id:goal.id,domain_profile:domainProfileOf(goal),case:{id:rec.id,origin:rec.origin==='mission'?'mission':null,title:rec.title,symptom:rec.symptom,context:rec.context,expected:rec.expected,hypotheses:rec.hypotheses,tests:rec.tests,root_cause:rec.root_cause,action:rec.action,would_change:rec.would_change,node_ids:[...(rec.node_ids||[])]}};
}
async function caseDebriefRequest(goal,rec){let d=await api('/api/case-log/debrief',caseLogPayload(goal,rec));if(!Array.isArray(d?.questions))throw Error('El tutor no devolvió preguntas.');return d.questions}
async function caseCloseRequest(goal,rec,questions,answers){let d=await api('/api/case-log/close',{...caseLogPayload(goal,rec),questions:[...questions],answers:[...answers]});if(!Array.isArray(d?.lessons))throw Error('El tutor no devolvió lecciones.');return d.lessons}

// Pantallas. Cada una pinta desde la meta guardada; las acciones llaman a save() y render().
function caseLogGoal(){return store.goals.find(x=>x&&x.id===bitacoraUI?.goalId)||g()}
function caseLogGoto(p,ui={}){bitacoraUI={...(bitacoraUI||{}),...ui};page=p;render()}
function caseLogCard(goal){
  let box=E('section');box.className='box';
  box.append(E('p',`Mis casos reales: ${caseLogActive(goal).length}`));
  if(CASE_RECOMMENDED_PROFILES.includes(domainProfileOf(goal)))box.append(E('small','Recomendado para tu tipo de tema: registra los incidentes reales que vivas.'));
  box.append(B('Mis casos',()=>caseLogGoto('bitacora',{goalId:goal.id,node:null,query:''}),true),B('Registrar un caso real',()=>caseQuickGoto(goal.id),true));
  return box;
}
function caseRelatedLine(goal,nodeId){
  let n=caseRelatedCount(goal,nodeId);
  if(!n)return null;
  return B(`Casos relacionados: ${n}`,()=>caseLogGoto('bitacora',{goalId:goal.id,node:nodeId,query:''}),true);
}
function bitacoraView(){
  let goal=caseLogGoal();if(!goal){page='home';render();return}
  let ui=bitacoraUI||{};
  app.replaceChildren();nav();
  let box=block('Mis casos reales · '+goal.goal);
  box.append(E('small',CASE_LOG_NOTICE));
  box.append(B('Registrar un caso real',()=>caseQuickGoto(goal.id)),B('Volver',()=>{page='dashboard';render()},true));// Lote 3d 7: el caso rápido
  let q=E('input');q.placeholder='Buscar en título, síntoma o causa';q.value=ui.query||'';
  let sel=E('select');let all=E('option','Todos los temas');all.value='';sel.append(all);
  for(let n of goal.nodes||[]){let o=E('option',n.name);o.value=n.id;if(ui.node===n.id)o.selected=true;sel.append(o)}
  let list=E('div');
  let draw=()=>{
    list.replaceChildren();
    let text=q.value.trim().toLowerCase(),node=sel.value;
    let rows=caseLogActive(goal).filter(r=>(!node||(r.node_ids||[]).includes(node))&&(!text||`${r.title} ${r.symptom} ${r.root_cause}`.toLowerCase().includes(text)))
      .sort((a,b)=>(b.created_at||0)-(a.created_at||0));
    if(!rows.length)list.append(E('p',caseLogActive(goal).length?'Ningún caso coincide con el filtro.':'Aún no tienes casos activos.'));
    for(let r of rows){
      let row=E('p',`${caseLogDay(r.created_at)} · ${r.title}${r.review&&!r.review.retired?' · repaso: '+r.review.due:''}`);
      list.append(row,B('Abrir',()=>caseLogGoto('bitacora_view',{goalId:goal.id,caseId:r.id})));
    }
  };
  q.addEventListener('input',()=>{bitacoraUI={...bitacoraUI,query:q.value};draw()});
  sel.addEventListener('change',()=>{bitacoraUI={...bitacoraUI,node:sel.value||null};draw()});
  box.append(q,sel,list);draw();
  if(caseLogActive(goal).length>=CASE_LOG_MAX)box.append(E('p',`Tienes ${CASE_LOG_MAX} casos activos, el máximo.`),B('Archivar casos antiguos',()=>{try{caseLogArchiveOld(goal,now());save();render()}catch(e){note(e.message||String(e),true)}}));
  let trimmed=(goal.events||[]).filter(e=>e&&e.type==='CASE_TRIMMED').reduce((n,e)=>n+Number(e.removed||0),0);
  if(trimmed)box.append(E('small',`Se recortaron ${trimmed} casos archivados antiguos para respetar el total de ${CASE_LOG_HARD_MAX}.`));
  let archived=caseLogArchived(goal).sort((a,b)=>(b.created_at||0)-(a.created_at||0));
  box.append(E('p',`Archivados (${archived.length})`));
  if(!archived.length)box.append(E('small','No tienes casos archivados.'));
  for(let r of archived)box.append(E('small',`${caseLogDay(r.created_at)} · ${r.title}`),B('Abrir',()=>caseLogGoto('bitacora_view',{goalId:goal.id,caseId:r.id}),true),B('Restaurar',()=>{try{caseLogRestore(goal,r.id,now());save();render()}catch(e){note(e.message||String(e),true)}},true));
}
function bitacoraFormView(){
  let goal=caseLogGoal();if(!goal){page='home';render();return}
  let ui=bitacoraUI||{},existing=ui.caseId?caseLogList(goal).find(r=>r.id===ui.caseId):null;
  app.replaceChildren();nav();
  let box=block(existing?'Editar caso':'Registrar un caso real');
  box.append(E('small',CASE_LOG_NOTICE));
  let fields={};
  for(let [key,text] of CASE_FIELD_LABELS){
    let el=E(key==='title'?'input':'textarea');el.value=existing?.[key]||ui.prefill?.[key]||'';el.maxLength=CASE_LOG_LIMITS[key];fields[key]=el;
    box.append(E('p',text),el);
  }
  let unknown=E('input');unknown.type='checkbox';unknown.checked=Boolean(existing?.root_cause_unknown||ui.prefill?.root_cause_unknown);
  box.append(E('p','La causa raíz no se encontró'),unknown);
  let picks=[];
  box.append(E('p','Temas relacionados (máximo '+CASE_LOG_NODES_MAX+')'));
  for(let n of goal.nodes||[]){let c=E('input');c.type='checkbox';c.value=n.id;c.checked=(existing?.node_ids||[]).includes(n.id);picks.push(c);box.append(X('small',n.name),c)}
  // Sin título o sin síntoma el botón queda deshabilitado (son obligatorios): no repite el mismo aviso al tocarlo.
  const guardarCaso=B('Guardar caso',()=>{
    try{
      let input={node_ids:picks.filter(c=>c.checked).map(c=>c.value),root_cause_unknown:unknown.checked};
      for(let key of Object.keys(CASE_LOG_LIMITS))input[key]=fields[key].value;
      input.origin=ui.prefill?.origin==='mission'?'mission':null;
      let rec=existing?caseLogEdit(goal,existing.id,input):caseLogAdd(goal,input);
      save();caseLogGoto('bitacora_view',{goalId:goal.id,caseId:rec.id});
    }catch(e){note(e.message||String(e),true)}
  });
  const faltaCaso=E('small');faltaCaso.className='field-hint';
  const sincronizarGuardarCaso=()=>{const sinTitulo=!fields.title.value.trim(),sinSintoma=!fields.symptom.value.trim();guardarCaso.disabled=sinTitulo||sinSintoma;faltaCaso.textContent=sinTitulo?'Falta: escribe el título.':sinSintoma?'Falta: escribe qué se observó.':''};
  for(const key of ['title','symptom'])fields[key].addEventListener('input',sincronizarGuardarCaso);
  sincronizarGuardarCaso();
  box.append(faltaCaso,guardarCaso,B('Cancelar',()=>caseLogGoto(existing?'bitacora_view':'bitacora',{goalId:goal.id}),true));
}
// Confirmación propia antes de enviar: muestra qué texto del caso sale a Gemini. Nada sale hasta «Enviar al tutor».
function caseDebriefConfirm(goal,rec){
  const panel=E('div');panel.className='close-actions';
  panel.append(E('p','Esto envía el texto de tu caso a Gemini (Google).'),E('p','Se enviará exactamente esto:'));
  for(const [key,label] of CASE_FIELD_LABELS)if(rec[key])panel.append(E('small',label+': '+rec[key]));
  const temas=(rec.node_ids||[]).map(id=>(goal.nodes||[]).find(n=>n.id===id)?.name).filter(Boolean);
  if(temas.length)panel.append(E('small','Temas relacionados: '+temas.join('; ')));
  panel.append(B('Enviar al tutor',async()=>{try{let qs=await caseDebriefRequest(goal,rec);caseDebriefQuestions(goal,rec.id,qs,now());save();render()}catch(e){note(e.message||String(e),true)}}),B('Cancelar',()=>render(),true));
  return panel;
}
function caseDebriefPanel(box,goal,rec){
  let d=rec.debrief;
  if(!d){
    if(rec.origin==='mission'){box.append(E('small','Este caso viene de una misión: no se envía a la IA.'));return}
    box.append(E('small','El tutor hace 2 o 3 preguntas sobre el caso. Tu caso ya está guardado aunque esto falle.'));
    const go=B('Profundizar con el tutor',()=>{go.remove();box.append(caseDebriefConfirm(goal,rec))});
    box.append(go);
    return;
  }
  box.append(E('p','Debrief'));
  if(!d.closed){
    let inputs=d.questions.map((q,i)=>{let a=E('textarea');a.value=d.answers[i]||'';a.maxLength=CASE_DEBRIEF_LIMITS.answer;const ddp=activeProfile?.profile_id||goal.profile_id,ddk='bitacora:debrief:'+rec.id+':'+i;if(!d.answers[i])a.value=draftLoad(ddp,ddk)||'';a.oninput=()=>draftSave(ddp,ddk,a.value);box.append(E('p',q),a);return a});
    box.append(B('Guardar respuestas',()=>{try{caseDebriefAnswers(goal,rec.id,inputs.map(a=>a.value),now());save();render()}catch(e){note(e.message||String(e),true)}},true));
    box.append(B('Cerrar debrief',async()=>{
      try{
        let lessons=await caseCloseRequest(goal,rec,d.questions,inputs.map(a=>a.value.trim()));
        caseDebriefAnswers(goal,rec.id,inputs.map(a=>a.value),now());
        caseDebriefLessons(goal,rec.id,lessons,now());save();render();
      }catch(e){note(e.message||String(e),true)}
    }));
    return;
  }
  box.append(E('p','Lecciones para la próxima vez:'));
  for(let l of d.lessons)box.append(E('p','· '+l));
  box.append(E('small','Las causas marcadas como «posible» no las confirmaste tú.'));
}
function bitacoraDetailView(){
  let goal=caseLogGoal(),rec=goal&&caseLogList(goal).find(r=>r.id===bitacoraUI?.caseId);
  if(!goal||!rec){caseLogGoto('bitacora',{caseId:null});return}
  app.replaceChildren();nav();
  let box=block(rec.title);
  box.append(B('Volver a mis casos',()=>caseLogGoto('bitacora',{caseId:null}),true));
  for(let [key,text] of CASE_FIELD_LABELS.slice(1))if(rec[key])box.append(E('p',`${text}: ${rec[key]}`));
  let names=(rec.node_ids||[]).map(id=>(goal.nodes||[]).find(n=>n.id===id)?.name).filter(Boolean);
  if(names.length)box.append(E('small','Temas: '+names.join(', ')));
  if(rec.review)box.append(E('small',rec.review.retired?'Repaso completado.':'Próximo repaso: '+rec.review.due));
  box.append(B('Editar',()=>caseLogGoto('bitacora_form',{goalId:goal.id,caseId:rec.id}),true));
  box.append(B('Borrar caso',()=>{if(!confirm('¿Borrar este caso? Se quita de tu bitácora.'))return;try{caseLogDelete(goal,rec.id,{confirmed:true});save();caseLogGoto('bitacora',{caseId:null})}catch(e){note(e.message||String(e),true)}},true));
  caseDebriefPanel(box,goal,rec);
}
function caseReviewView(){
  let ui=bitacoraUI||{},goal=caseLogGoal(),rec=goal&&caseLogList(goal).find(r=>r.id===ui.caseId);
  if(!goal||!rec){page='session';render();return}
  let box=studyBlock(goal,'Repasa tu caso');
  if(ui.phase!=='compare'){
    box.append(E('p','Síntoma: '+rec.symptom));
    if(rec.context)box.append(E('p','Contexto: '+rec.context));
    box.append(E('p','¿Cuál fue la causa y qué revisarías primero?'));
    let a=E('textarea');a.maxLength=CASE_DEBRIEF_LIMITS.answer;a.value=ui.answer||'';const bdp=activeProfile?.profile_id||goal.profile_id,bdk='bitacora:answer:'+rec.id;if(!ui.answer)a.value=draftLoad(bdp,bdk)||'';a.oninput=()=>draftSave(bdp,bdk,a.value);box.append(a);
    box.append(B('Ver mi registro original',()=>{bitacoraUI={...bitacoraUI,phase:'compare',answer:a.value};render()}));
    return;
  }
  box.append(E('p','Tu respuesta: '+(ui.answer||'(sin escribir)')));
  box.append(E('p','Causa raíz registrada: '+(rec.root_cause||'no se encontró')));
  if(rec.action)box.append(E('p','Acción: '+rec.action));
  if(rec.would_change)box.append(E('p','Qué harías distinto: '+rec.would_change));
  box.append(E('p','¿Lo recordaste?'));
  for(let key of Object.keys(CASE_REVIEW_RESULTS))box.append(B(CASE_REVIEW_RESULTS[key],()=>{
    try{caseReviewAnswer(goal,rec.id,key,now());dailySync(goal);save();bitacoraUI=null;page='session';render()}catch(e){note(e.message||String(e),true)}
  },key!=='lo_recorde'));
}

function setBitacoraUIForTests(value){bitacoraUI=value;return bitacoraUI}
if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{caseDebriefPanel,CASE_LOG_VERSION,CASE_LOG_MAX,CASE_LOG_LIMITS,CASE_DEBRIEF_LIMITS,CASE_REVIEW_OFFSETS,CASE_REVIEW_RESULTS,caseLogList,caseLogActive,caseLogArchived,caseLogArchiveOld,caseLogRestore,caseLogClean,caseLogAdd,caseLogEdit,caseLogDelete,caseRelatedCount,caseReviewDue,caseReviewAnswer,caseReviewedToday,caseReviewAnsweredToday,caseReviewPending,caseDebriefQuestions,caseDebriefAnswers,caseDebriefLessons,caseDebriefRequest,caseCloseRequest,caseLogPayload,caseLogCard,caseRelatedLine,buildDailyPlan,ensureDaily,dailySync,dailyRun,dailyDate,bitacoraView,bitacoraFormView,bitacoraDetailView,caseReviewView,setBitacoraUIForTests});}
// system_model_v1 (cliente): modelo causal del sistema por meta y preguntas «¿qué pasa si…?».
// El modelo lo propone el tutor, pero su clave es «del modelo»: nada de esto crea EVIDENCE, cobertura, repasos ni calendario.
// Las predicciones son comprensión del sistema (práctica): se registran como SYSTEM_PREDICTION con creates_evidence:false.
// Las funciones de cadenas, claves y registro son puras (sin DOM) para que los tests de Node las lean de app.js.
const SYSTEM_MODEL_VERSION='system_model_v1',SYS_MAX_PREDICTIONS=8,SYS_CHAIN_MAX=3,SYS_NOTE_MAX=200;
const SYS_OPTIONS=Object.freeze(['sube','baja','no cambia','depende']);
const SYS_TYPE_ORDER=Object.freeze(['entrada','proceso','resultado','calidad','costo']);
const SYS_TYPE_LABEL=Object.freeze({entrada:'Entradas',proceso:'Proceso',resultado:'Resultados',calidad:'Calidad',costo:'Costos'});
const SYS_NOTICE='Modelo general del proceso, propuesto por el tutor. Si tu planta no funciona así, márcalo: esa relación deja de usarse en las preguntas.';
const SYS_PRACTICE_NOTICE='Comprensión del sistema (práctica): no cuenta como dominio del tema.';
let sysUI=null;

function sysModel(goal){return goal&&goal.system_model&&goal.system_model.schema_version===SYSTEM_MODEL_VERSION?goal.system_model:null}
function sysRelKey(r){return `${r.from}>${r.to}`}
function sysFlaggedKeys(model){return new Set((model?.flags||[]).map(f=>`${f.from}>${f.to}`))}
function sysActiveRelations(model){let off=sysFlaggedKeys(model);return (model?.relations||[]).filter(r=>!off.has(sysRelKey(r)))}
function sysVar(model,id){return (model?.variables||[]).find(v=>v.id===id)||null}
function sysIsResult(v){return v&&(v.type==='resultado'||v.type==='calidad')}

// Cadenas dirigidas de 1 a SYS_CHAIN_MAX relaciones no marcadas, sin repetir variables.
// sign es el producto de los signos de todas las relaciones de la cadena: un signo intermedio cuenta.
function sysChains(model,fromId){
  let rels=sysActiveRelations(model).filter(r=>r.incierta!==true),out=[];  // inciertas: nunca entran en una pregunta
  function walk(vars,chainRels){
    if(chainRels.length>0)out.push({vars:[...vars],rels:[...chainRels],sign:chainRels.reduce((s,r)=>s*(r.sign==='-'?-1:1),1)>0?'+':'-'});
    if(chainRels.length>=SYS_CHAIN_MAX)return;
    for(let r of rels){
      if(r.from!==vars.at(-1)||vars.includes(r.to))continue;
      walk([...vars,r.to],[...chainRels,r]);
    }
  }
  walk([fromId],[]);
  return out;
}

// Pregunta para una variable de origen y una de resultado. Null si no hay cadena (p. ej., todas las relaciones están marcadas).
// Clave: si las cadenas hacia el destino tienen signos opuestos, «depende»; si no, el signo común.
function sysQuestionFor(model,sourceId,targetId){
  let source=sysVar(model,sourceId),target=sysVar(model,targetId);
  if(!source||!target||!sysIsResult(target)||sourceId===targetId)return null;
  let chains=sysChains(model,sourceId).filter(c=>c.vars.at(-1)===targetId);
  if(!chains.length)return null;
  let signs=new Set(chains.map(c=>c.sign));
  let key=signs.size>1?'depende':chains[0].sign==='+'?'sube':'baja';
  let id=`${sourceId}>${targetId}|`+chains.map(c=>c.rels.map(sysRelKey).join('+')).join(',');
  return {id,source:{id:source.id,name:source.name},target:{id:target.id,name:target.name},chains,key,options:[...SYS_OPTIONS],
    prompt:`Si ${source.name} sube, ¿qué pasa con ${target.name}?`,
    explanation:chains.map(c=>c.vars.map(id=>sysVar(model,id)?.name||id).join(' → ')+' · '+c.rels.map(r=>r.note).join(' · ')).join(' || ')};
}

// Primera pregunta disponible en orden del modelo; pick elige otro origen o destino de forma determinista.
function sysAllQuestions(model){
  let sources=(model?.variables||[]).filter(v=>v.type==='entrada'||v.type==='proceso');
  let out=[];
  for(let s of sources)for(let t of (model?.variables||[]).filter(sysIsResult)){let q=sysQuestionFor(model,s.id,t.id);if(q)out.push(q)}
  return out;
}
function sysQuestion(model,pick=0){
  let all=sysAllQuestions(model);
  if(!all.length)return null;
  return all[((pick%all.length)+all.length)%all.length];
}

// Diagnóstico: un síntoma de un modo de falla y cuatro variables. Una es del modo (la clave); las otras tres no.
function sysDiagnosticQuestion(model,modeIndex,pick=0){
  let mode=(model?.failure_modes||[])[modeIndex];
  if(!mode)return null;
  let inMode=mode.variables.filter(id=>sysVar(model,id));
  let outside=(model.variables||[]).map(v=>v.id).filter(id=>!mode.variables.includes(id));
  if(!inMode.length||outside.length<3)return null;
  let correct=inMode[((pick%inMode.length)+inMode.length)%inMode.length];
  let start=((pick%outside.length)+outside.length)%outside.length;
  let distract=[0,1,2].map(i=>outside[(start+i)%outside.length]);
  let ids=[...distract];ids.splice(((pick%4)+4)%4,0,correct);
  return {id:`diag:${modeIndex}:${ids.join(',')}`,mode:mode.name,symptom:mode.symptom,options:ids.map(id=>({id,name:sysVar(model,id).name})),key:correct};
}

// Vista agrupada por tipo, en orden fijo. Siempre devuelve los cinco tipos.
function sysColumns(model){let cols={};for(let t of SYS_TYPE_ORDER)cols[t]=(model?.variables||[]).filter(v=>v.type===t);return cols}

function sysAccuracy(goal){
  let ev=(goal?.events||[]).filter(e=>e&&e.type==='SYSTEM_PREDICTION');
  let correct=ev.filter(e=>e.correct===true).length;
  return {total:ev.length,correct,rate:ev.length?Math.round(100*correct/ev.length):null};
}

function sysEvent(goal,type,fields,at=now()){
  goal.events=Array.isArray(goal.events)?goal.events:[];
  goal.events.push({type,version:SYSTEM_MODEL_VERSION,...fields,creates_evidence:false,at});
}

// Marca una relación como «En mi planta no es así». La nota es obligatoria y de máximo 200 caracteres.
function sysFlagRelation(goal,fromId,toId,noteText,at=now()){
  let model=sysModel(goal);
  if(!model)throw Error('Este tema aún no tiene modelo del sistema.');
  let rel=model.relations.find(r=>r.from===fromId&&r.to===toId);
  if(!rel)throw Error('Esa relación no existe en el modelo.');
  let note=String(noteText??'').trim();
  if(!note)throw Error('Escribe una nota breve sobre por qué no aplica en tu planta.');
  if(note.length>SYS_NOTE_MAX)throw Error(`La nota puede tener máximo ${SYS_NOTE_MAX} caracteres.`);
  model.flags=Array.isArray(model.flags)?model.flags:[];
  if(model.flags.some(f=>f.from===fromId&&f.to===toId))throw Error('Esa relación ya está marcada.');
  model.flags.push({from:fromId,to:toId,note,at});
  sysEvent(goal,'SYSTEM_MODEL_FLAG',{from:fromId,to:toId},at);
  return model.flags.at(-1);
}

// Regenerar: sustituye el modelo y descarta las marcas del anterior (la pantalla pide confirmación antes).
function sysSetModel(goal,model,at=now()){
  goal.system_model={...model,schema_version:SYSTEM_MODEL_VERSION,flags:[]};
  sysEvent(goal,'SYSTEM_MODEL_CREATED',{relations:model.relations.length,variables:model.variables.length},at);
  return goal.system_model;
}

// Límite de 8 preguntas por día local, contado desde los eventos guardados (reentrar en la pantalla no lo reinicia).
function sysPredictionsToday(goal,at=now()){
  let day=dailyDate(at);
  return (goal?.events||[]).filter(e=>e&&e.type==='SYSTEM_PREDICTION'&&dailyDate(Number(e.at))===day).length;
}
function sysCanAsk(goal,at=now()){return sysPredictionsToday(goal,at)<SYS_MAX_PREDICTIONS}
// Una pregunta respondida hoy no se responde otra vez ni cuenta dos veces.
function sysAnsweredToday(goal,question,at=now()){
  let day=dailyDate(at);
  return (goal?.events||[]).some(e=>e&&e.type==='SYSTEM_PREDICTION'&&e.question_id===question?.id&&dailyDate(Number(e.at))===day);
}
function sysCheckAnswer(goal,question,answer,at){
  if(!question)throw Error('Falta la pregunta.');
  if(!question.options.some(o=>o===answer||o.id===answer))throw Error('Esa opción no existe en la pregunta.');
  if(sysAnsweredToday(goal,question,at))throw Error('Ya respondiste esta pregunta hoy.');
  if(!sysCanAsk(goal,at))throw Error(`Ya hiciste ${SYS_MAX_PREDICTIONS} preguntas hoy.`);
}

// Registra una respuesta a «¿qué pasa si…?». Cuenta una vez por pregunta y día.
function sysRecordPrediction(goal,question,answer,at=now()){
  if(!SYS_OPTIONS.includes(answer))throw Error('Esa opción no existe en la pregunta.');
  sysCheckAnswer(goal,question,answer,at);
  let first=question.chains[0];
  sysEvent(goal,'SYSTEM_PREDICTION',{question_id:question.id,source:question.source.id,target:question.target.id,chain:first.rels.map(sysRelKey),
    answer,key:question.key,correct:answer===question.key},at);
  return goal.events.at(-1);
}

// Diagnóstico registrado: misma regla que las predicciones (no crea evidencia).
function sysDiagnosticEvent(goal,question,answerId,at=now()){
  if(!question)throw Error('Falta la pregunta.');
  sysCheckAnswer(goal,question,answerId,at);
  sysEvent(goal,'SYSTEM_PREDICTION',{question_id:question.id,mode:question.mode,answer:answerId,key:question.key,correct:answerId===question.key},at);
  return goal.events.at(-1);
}

// Pantalla: tarjeta desde el tema y vista del modelo. Solo textContent y createElement: el texto del modelo nunca se interpreta como HTML.
function sysGoal(){return store?.goals?.find(x=>x&&x.id===sysUI?.goalId)||g()}
function sysModelCard(goal){
  let box=E('section');box.className='box';
  let m=sysModel(goal);
  box.append(E('p',m?`Modelo del sistema: ${m.variables.length} variables, ${m.relations.length} relaciones`:'Modelo del sistema: aún no generado'));
  box.append(B('Ver modelo del sistema',()=>{sysUI={goalId:goal.id,question:null,diag:null};page='sistema';render()},true));
  return box;
}
function sysRelationLine(model,rel){
  let flagged=sysFlaggedKeys(model).has(sysRelKey(rel));
  let to=sysVar(model,rel.to)?.name||rel.to;
  let text=`${rel.sign==='+'?'Aumenta':'Disminuye'} → ${to} (${rel.delay}): ${rel.note}`;
  let line=E('p',flagged?'Marcada como no aplicable en tu planta: '+text:text);
  if(flagged)line.style.textDecoration='line-through';
  return line;
}
function sysModelView(){
  let goal=sysGoal();
  if(!goal){page='home';render();return}
  if(!sysUI||sysUI.goalId!==goal.id)sysUI={goalId:goal.id,question:null,diag:null};
  app.replaceChildren();nav();
  let box=block('Modelo del sistema · '+goal.goal);
  box.append(E('small',SYS_NOTICE));
  let model=sysModel(goal);
  let acc=sysAccuracy(goal);
  let canAsk=sysCanAsk(goal);
  if(acc.total)box.append(E('small',`${SYS_PRACTICE_NOTICE} Aciertos: ${acc.correct} de ${acc.total}.`));
  if(!model){
    box.append(B('Generar modelo del sistema',async()=>{
      note('Generando el modelo del sistema…');
      try{
        let m=await api('/api/system-model',{goal_id:goal.id,profile_id:activeProfile?.profile_id});
        sysSetModel(goal,m);save();note('Modelo guardado.');render();
      }catch(e){note(e.message||String(e),true)}
    }));
    box.append(B('Volver',()=>{page='dashboard';render()},true));
    app.append(box);return;
  }
  let cols=sysColumns(model);
  let grid=E('div');grid.style.display='grid';grid.style.gridTemplateColumns='repeat(auto-fit,minmax(14rem,1fr))';grid.style.gap='0.75rem';
  for(let t of SYS_TYPE_ORDER){
    let col=E('section');col.append(E('h3',SYS_TYPE_LABEL[t]));
    for(let v of cols[t]){
      let vb=E('div');vb.append(X('strong',v.name+(v.unit?` (${v.unit})`:'')));
      for(let r of model.relations.filter(x=>x.from===v.id))vb.append(sysRelationLine(model,r));
      for(let r of model.relations.filter(x=>x.from===v.id)){
        if(sysFlaggedKeys(model).has(sysRelKey(r)))continue;
        let input=E('input');input.placeholder='Por qué no aplica (máx. 200)';input.maxLength=SYS_NOTE_MAX;
        vb.append(input,B('En mi planta no es así',()=>{
          try{sysFlagRelation(goal,r.from,r.to,input.value);save();render()}catch(e){note(e.message,true)}
        },true));
      }
      col.append(vb);
    }
    grid.append(col);
  }
  box.append(grid);
  if(model.failure_modes?.length){
    box.append(E('h3','Modos de falla'));
    for(let f of model.failure_modes)box.append(X('p',`${f.name}: ${f.symptom}`));
  }
  let askBtn=B('¿Qué pasa si…?',()=>{sysUI={...sysUI,question:sysQuestion(model,sysPredictionsToday(goal)),diag:null};render()});askBtn.disabled=!canAsk;box.append(askBtn);
  if(sysUI.question){
    let q=sysUI.question;
    box.append(X('p',q.prompt));
    if(sysAnsweredToday(goal,q)){box.append(X('p','Ya respondiste esta pregunta hoy. Respuesta: '+q.key+'.'));box.append(X('small',q.explanation))}
    else if(!canAsk)box.append(E('small',`Llegaste al máximo de ${SYS_MAX_PREDICTIONS} preguntas hoy.`));
    else for(let o of q.options)box.append(B(o,()=>{
      try{let ev=sysRecordPrediction(goal,q,o);save();sysUI={...sysUI,lastFeedback:ev.correct?'Acertaste.':`La respuesta era: ${q.key}.`};render()}
      catch(e){note(e.message,true)}
    },true));
    if(sysUI.lastFeedback&&sysAnsweredToday(goal,q))box.append(E('p',sysUI.lastFeedback));
  }
  for(let i=0;i<(model.failure_modes||[]).length;i++){
    let db=B(`Diagnosticar: ${model.failure_modes[i].name}`,()=>{sysUI={...sysUI,diag:sysDiagnosticQuestion(model,i,sysPredictionsToday(goal)),question:null,lastFeedback:null};render()},true);
    db.disabled=!canAsk;box.append(db);
  }
  if(sysUI.diag){
    let dq=sysUI.diag;
    box.append(X('p',`Síntoma: ${dq.symptom}. ¿Qué variable revisarías primero?`));
    if(sysAnsweredToday(goal,dq))box.append(E('p','Ya respondiste este diagnóstico hoy.'));
    else if(!canAsk)box.append(E('small',`Llegaste al máximo de ${SYS_MAX_PREDICTIONS} preguntas hoy.`));
    else for(let o of dq.options)box.append(B(o.name,()=>{
      try{let ev=sysDiagnosticEvent(goal,dq,o.id);save();sysUI={...sysUI,lastFeedback:ev.correct?'Esa variable pertenece al modo de falla.':'Esa variable no pertenece a este modo de falla.'};render()}
      catch(e){note(e.message,true)}
    },true));
    if(sysUI.lastFeedback&&sysAnsweredToday(goal,dq))box.append(E('p',sysUI.lastFeedback));
  }
  box.append(E('small',`Preguntas de hoy: ${sysPredictionsToday(goal)} de ${SYS_MAX_PREDICTIONS}.`));
  box.append(B('Regenerar modelo',()=>{
    if(!confirm('Regenerar reemplaza el modelo actual y descarta las marcas. ¿Continuar?'))return;
    api('/api/system-model',{goal_id:goal.id,profile_id:activeProfile?.profile_id}).then(m=>{sysSetModel(goal,m);save();render()}).catch(e=>note(e.message||String(e),true));
  },true));
  box.append(B('Volver',()=>{page='dashboard';render()},true));
  app.append(box);
}

if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{SYSTEM_MODEL_VERSION,SYS_MAX_PREDICTIONS,SYS_CHAIN_MAX,SYS_OPTIONS,SYS_TYPE_ORDER,sysModel,sysChains,sysQuestionFor,sysQuestion,sysDiagnosticQuestion,sysDiagnosticEvent,sysColumns,sysAccuracy,sysFlagRelation,sysSetModel,sysRecordPrediction,sysActiveRelations,sysModelCard,sysModelView,sysAllQuestions,sysPredictionsToday,sysCanAsk,sysAnsweredToday});}
// code_practice_v1 (cliente): práctica de código calificada en el servidor con casos ejecutados. Solo textContent y createElement.
const CODE_VERSION='code_practice_v1',CODE_EVALUATOR='code-tests-v1';
const CODE_RUN_NOTE='Ejecuta código en tu PC: actívalo solo si eres el único que usa este servidor. Para activarlo, el dueño del servidor define LEARNSCIENCE_CODE_RUN=1 al arrancarlo.';
const CODE_KIND_LABELS={predict:'Predecir la salida',parsons:'Ordenar las líneas',write:'Escribir la función'};
let codeUI={goalId:null,nodeId:null,kind:null,item:null,result:null,answer:null};
// Salida: se compara sin espacios finales ni saltos sobrantes; cualquier otra diferencia cuenta.
function codeOutputMatches(expected,got){const norm=s=>String(s??'').replace(/\r\n/g,'\n').split('\n').map(x=>x.replace(/\s+$/,'')).join('\n').replace(/\n+$/,'');return norm(expected)===norm(got)}
// Parsons: cada línea aparece una vez, y la sangría es un entero de 0 a 3. El servidor decide si el orden pasa.
function codeParsonsOrder(ids,picks){
 const bad=()=>policyError('CODE_ORDER','Cada línea debe aparecer exactamente una vez.');
 if(!Array.isArray(picks)||picks.length!==ids.length)throw bad();
 const seen=new Set();
 return picks.map(p=>{const id=p&&p.id,indent=p&&p.indent;if(!ids.includes(id)||seen.has(id))throw bad();seen.add(id);if(!Number.isInteger(indent)||indent<0||indent>3)throw policyError('CODE_INDENT','La sangría debe ser de 0 a 3.');return {id,indent}})
}
// Sangría del editor: añade o quita cuatro espacios al inicio de la línea donde está el cursor.
function codeIndentText(value,pos,delta){
 const text=String(value??''),start=text.lastIndexOf('\n',Math.max(0,pos-1))+1;
 if(delta>0)return {text:text.slice(0,start)+'    '+text.slice(start),pos:pos+4};
 const lead=(text.slice(start).match(/^ {0,4}/)||[''])[0].length;
 return {text:text.slice(0,start)+text.slice(start+lead),pos:Math.max(start,pos-lead)}
}
// Evidencia: solo escritura, primera respuesta, sin ayuda y todos los casos. Entra por el registro local existente.
// Cada ítem tiene su propio enunciado y id: la deduplicación de éxitos por enunciado no los une.
function codeEvidenceEvent(goal,node,res,attemptId,answerText,confidence,item){
 if(!res||res.evidence_eligible!==true||res.status!=='CORRECT'||(res.help_used||0)>0||!(Number(res.code_cases)>=4))return null;
 const itemId=String(item?.item_id||res.item_id||attemptId),prompt=String(item?.prompt||'Escribir una función verificada con casos')+' ['+itemId+']';
 const activity=activityContract({prompt,activity_id:'code-'+itemId,reference:'[casos privados en el servidor]',kind:'procedure',observable_dimensions:['procedure'],difficulty_band:'standard'},node.id,'independent_practice');
 const prepared=prepareRecord(goal,node.id,'INDEPENDENT',answerText,{status:'CORRECT',error_type:'none',evaluator_version:CODE_EVALUATOR,_learner_confidence:normalizeLearnerConfidence(confidence)},0,activity,attemptId);
 prepared.event.evaluator_trust='deterministic';prepared.event.purpose='practice';prepared.event.production_kind='code_tests';prepared.event.code_practice_version=CODE_VERSION;prepared.event.code_cases=Number(res.code_cases);
 return prepared
}
function applyCodeResult(goal,node,res,attemptId,answerText,confidence,item){
 const prepared=codeEvidenceEvent(goal,node,res,attemptId,answerText,confidence,item);
 if(!prepared)return false;
 goalTransaction(goal,()=>commitRecord(goal,node.id,prepared));save();return true
}
// Estado de ejecución del servidor: se pregunta una vez. Sin ejecución no se ofrece la práctica, solo el aviso.
let codeRunState=null,codeRunChecking=false;
// Consulta directa (sin api()): no toca el estado de la tienda y solo vuelve a pintar si la pantalla de la meta sigue abierta.
function codeRunCheck(){
 if(codeRunState!==null||codeRunChecking)return;
 codeRunChecking=true;
 const settle=enabled=>{codeRunState=enabled;codeRunChecking=false;if(page==='dashboard'||page==='codigo')render()};
 fetch('/api/code/status',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(r=>r.json()).then(d=>settle(!!(d&&d.enabled===true))).catch(()=>settle(false));
}
// Entrada desde el mapa: solo navega; no crea nada.
function codeCard(goal){
 const box=E('section');box.className='box';
 codeRunCheck();
 if(codeRunState===null)return box;
 if(codeRunState!==true){box.append(E('p','La práctica de código está apagada en este servidor.'),E('small',CODE_RUN_NOTE));return box}
 box.append(E('p','Práctica de código: predecir una salida, ordenar líneas o escribir una función. Se corrige ejecutando casos en el servidor.'));
 box.append(B('Practicar código',()=>{codeUI={goalId:goal.id,nodeId:null,kind:null,item:null,result:null,answer:null,attemptId:null};page='codigo';render()},true));
 return box
}
function codeGoal(){return store?.goals?.find(x=>x&&x.id===codeUI?.goalId)||g()}
function codeView(){
 const goal=codeGoal();
 if(!goal){page='home';render();return}
 app.replaceChildren();nav();
 const box=block('Práctica de código · '+goal.goal,'activity-panel');
 box.append(E('small',CODE_RUN_NOTE));
 codeRunCheck();
 if(codeRunState!==true){box.append(E('p',codeRunState===null?'Comprobando la práctica de código…':'La práctica de código está apagada en este servidor.'),B('Volver',()=>{page='dashboard';render()},true));return}
 if(!codeUI.nodeId){
  box.append(E('p','Elige un tema:'));
  for(const n of (goal.nodes||[]).slice(0,12))box.append(B(n.name,()=>{codeUI={...codeUI,nodeId:n.id,kind:null,item:null,result:null};render()},true));
  box.append(B('Volver',()=>{page='dashboard';render()},true));
  return
 }
 const node=(goal.nodes||[]).find(n=>n&&n.id===codeUI.nodeId);
 if(!node){codeUI={goalId:goal.id,nodeId:null,kind:null,item:null,result:null,answer:null};render();return}
 if(!codeUI.kind){
  box.append(E('p','Tema: '+node.name));
  for(const kind of ['predict','parsons','write'])box.append(B(CODE_KIND_LABELS[kind],()=>task('Preparando tu práctica…',async()=>{
   const at=screenKey(),item=await api('/api/code/item',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,goal:goal.goal,node:{id:node.id,name:node.name,outcome:node.outcome||''},kind});
   codeUI={...codeUI,kind,item,result:null,answer:null,attemptId:newId('attempt')};renderAt(at)
  }),true));
  box.append(B('Cambiar de tema',()=>{codeUI={...codeUI,nodeId:null};render()},true));
  return
 }
 if(codeUI.result){codeResultView(box,goal,node);return}
 codeItemView(box,goal,node)
}
function codeItemView(box,goal,node){
 const item=codeUI.item;
 box.append(E('h3',CODE_KIND_LABELS[codeUI.kind]));
 box.append(X('p',item.prompt||''));
 box.append(E('small','Esta versión no da pistas. El resultado crea evidencia solo si escribes la función sin ayuda y pasan todos los casos.'));
 const attemptId=codeUI.attemptId||(codeUI.attemptId=newId('attempt'));
 const send=(payload,answerText)=>task('Comprobando…',async()=>{
  const at=screenKey(),res=await api('/api/code/check',{profile_id:goal.profile_id||activeProfile?.profile_id,goal_id:goal.id,item_id:item.item_id,attempt_id:attemptId,...payload});
  applyCodeResult(goal,node,res,attemptId,answerText,null,item);
  codeUI={...codeUI,result:res,answer:answerText};renderAt(at)
 });
 if(codeUI.kind==='predict'){
  box.append(X('pre',item.code));
  const out=E('textarea');out.rows=4;out.setAttribute('spellcheck','false');out.setAttribute('aria-label','Salida esperada, línea por línea');out.placeholder='Escribe la salida exacta, línea por línea';box.append(out);
  box.append(B('Comprobar',()=>{if(!out.value.trim()){note('Escribe la salida o usa «No sé».',true);return}send({output:out.value},out.value)}));
  box.append(B('No sé',()=>send({unknown:true},'No sé'),true));
 } else if(codeUI.kind==='parsons'){
  const ids=item.lines.map(x=>x.id),texts={};item.lines.forEach(x=>{texts[x.id]=x.text});
  let picks=ids.map(id=>({id,indent:0}));
  const list=E('div');
  const draw=()=>{list.replaceChildren();picks.forEach((p,i)=>{const row=E('div');row.append(X('pre','    '.repeat(p.indent)+texts[p.id]),B('Subir',()=>{if(i>0){[picks[i-1],picks[i]]=[picks[i],picks[i-1]];draw()}},true),B('Bajar',()=>{if(i<picks.length-1){[picks[i+1],picks[i]]=[picks[i],picks[i+1]];draw()}},true),B('⇥',()=>{if(p.indent<3)p.indent+=1;draw()},true),B('⇤',()=>{if(p.indent>0)p.indent-=1;draw()},true));list.append(row)})};
  draw();box.append(E('small','Ordena las líneas y elige la sangría con ⇥ y ⇤. Sin indentar, la función no se ejecuta.'),list);
  for(const t of (item.visible_tests||[]))box.append(E('small',`Caso: ${item.function}(${(t.args||[]).join(', ')}) debe dar ${t.expected}`));
  box.append(B('Comprobar orden',()=>{let order;try{order=codeParsonsOrder(ids,picks)}catch(e){note(e.message,true);return}send({order},JSON.stringify(order))}));
  box.append(B('No sé',()=>send({unknown:true},'No sé'),true));
 } else {
  const area=E('textarea');area.className='code-editor';area.setAttribute('spellcheck','false');area.setAttribute('aria-label','Código de la función');area.value=`def ${item.function}():\n    `;
  area.rows=10;
  box.append(X('pre',`Firma: ${item.function}(...)`));
  box.append(area);
  const shift=delta=>{const r=codeIndentText(area.value,area.selectionStart||0,delta);area.value=r.text;area.selectionStart=area.selectionEnd=r.pos;area.focus?.()};
  box.append(B('⇥ Sangrar',()=>shift(1),true),B('⇤ Quitar sangría',()=>shift(-1),true));
  for(const t of (item.visible_cases||[]))box.append(E('small',`Caso visible: ${item.function}(${(t.args||[]).join(', ')}) debe dar ${t.expected}`));
  if(item.hidden_count)box.append(E('small',`Hay ${item.hidden_count} casos ocultos.`));
  box.append(B('Comprobar',()=>{if(!area.value.trim()){note('Escribe la función antes de comprobar.',true);return}send({code:area.value},area.value)}));
  box.append(B('No sé',()=>send({unknown:true},'No sé'),true));
 }
 box.append(B('Salir sin responder',()=>{codeUI={...codeUI,kind:null,item:null};render()},true));
}
function codeResultView(box,goal,node){
 const r=codeUI.result;
 box.append(E('h3',r.status==='CORRECT'?'Correcto':r.status==='UNKNOWN'?'Sin respuesta; no cuenta como evidencia':'No coincide'));
 if(r.retry)box.append(E('small','Reintento: se corrige para practicar; no cambia tu primer resultado ni crea evidencia.'));
 else if(r.evidence_eligible)box.append(E('small','Cuenta como evidencia: escribiste la función sin ayuda y pasaron todos los casos.'));
 else if(codeUI.kind!=='write')box.append(E('small','Esta práctica no crea evidencia de dominio en esta versión.'));
 if(typeof r.passed==='number')box.append(E('p',`Casos que pasan: ${r.passed} de ${r.total}.`));
 if(r.run_error)box.append(E('p',r.run_error==='TIMEOUT'?'Tu programa tardó demasiado y se detuvo. Revisa si algún ciclo no termina.':'Tu programa se cerró de golpe antes de terminar.'));
 for(const c of (r.visible_results||[]))box.append(E('p',`Caso visible: ${codeUI.item.function}(${(c.args||[]).join(', ')}) esperaba ${c.expected}; obtuviste ${c.error?'un error ('+c.error+')':String(c.got)}.`));
 if(r.hidden_count)box.append(E('small',`Casos ocultos sin mostrar: ${r.hidden_count}.`));
 if(r.correct_output!==undefined&&r.correct_output!==null)box.append(E('p','Salida real del programa:'),X('pre',r.correct_output));
 if(Array.isArray(r.correct_order))box.append(E('p','Orden correcto:'),X('pre',r.correct_order.map(x=>x.text).join('\n')));
 box.append(B('Otra práctica de este tema',()=>{codeUI={...codeUI,kind:null,item:null,result:null,answer:null};render()},true));
 box.append(B('Volver al mapa',()=>{page='dashboard';render()},true));
}

if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{CODE_VERSION,CODE_EVALUATOR,CODE_RUN_NOTE,codeOutputMatches,codeParsonsOrder,codeIndentText,codeEvidenceEvent,applyCodeResult,codeCard,codeView,writtenDeterministic});}
// language_practice_v1 (cliente): vocabulario con repaso espaciado, escritura con autocorrección, dictado y métricas.
// Todo es formativo: nada de esto crea EVIDENCE, cobertura, placementStatuses ni lecciones. Cada registro queda como
// evento LANG_* con creates_evidence:false. La calificación de palabras y dictado es determinista y vive aquí;
// el servidor solo propone palabras y señala errores (idiomas.py).
const LANG_VERSION='language_practice_v1',LANG_VOCAB_MAX=3000,LANG_INTERVALS=Object.freeze([1,3,7,14,30]),LANG_REVIEWS_KEEP=60;
const LANG_MCER=Object.freeze(['','A1','A2','B1','B2','C1','C2']);
const LANG_ERROR_TYPES=Object.freeze(['concordancia','tiempo verbal','preposición','vocabulario','ortografía','orden']);
const LANG_NOTICE='Esto practica escucha con voz sintética; no reemplaza voces reales. La app no puede comprobar tu pronunciación.';
let langUI=null;

// Normalización base: sin mayúsculas, sin signos, espacios colapsados. Los acentos se conservan.
function langNorm(text){return String(text??'').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
// Para detectar «casi»: igual que langNorm pero sin acentos.
function langFold(text){return langNorm(text).normalize('NFD').replace(/\p{M}/gu,'')}
function langAddDays(day,n){let [y,m,d]=String(day).split('-').map(Number),t=new Date(Date.UTC(y,m-1,d+n));return t.getUTCFullYear()+'-'+String(t.getUTCMonth()+1).padStart(2,'0')+'-'+String(t.getUTCDate()).padStart(2,'0')}
function langDayDiff(a,b){let [ya,ma,da]=a.split('-').map(Number),[yb,mb,db]=b.split('-').map(Number);return Math.round((Date.UTC(yb,mb-1,db)-Date.UTC(ya,ma-1,da))/86400000)}

// Calificación: «ok» acierto; «casi» solo falla un acento (no cuenta como acierto y se avisa); «fallo» en otro caso.
// español→meta: solo la palabra. meta→español: la traducción o sus alternativas.
function langGrade(answer,card,direction){
  let expected=direction==='native_to_target'?[card.word]:[card.translation,...(card.alts||[])];
  let typed=langNorm(answer);
  if(!typed)return 'fallo';
  if(expected.some(e=>langNorm(e)===typed))return 'ok';
  if(expected.some(e=>langFold(e)===langFold(answer)))return 'casi';
  return 'fallo';
}

// Leitner: acierto sube de nivel y programa el siguiente repaso; fallo vuelve al nivel 0 (repaso a 1 día); «casi» no cambia nada.
function langSchedule(card,result,day){
  if(result==='casi')return {...card};
  if(result==='ok'){let level=Math.min((card.level||0)+1,LANG_INTERVALS.length-1);return {...card,level,due:langAddDays(day,LANG_INTERVALS[level])}}
  return {...card,level:0,due:langAddDays(day,LANG_INTERVALS[0])};
}

// Dominio: 2 aciertos sin ayuda en días distintos, y el último al menos 7 días después del primero.
function langMastered(card){
  let days=[...new Set((card.reviews||[]).filter(r=>r.result==='ok'&&r.unaided).map(r=>r.day))].sort();
  return days.length>=2&&langDayDiff(days[0],days[days.length-1])>=7;
}
function langMetrics(goal){let vocab=Array.isArray(goal?.vocab)?goal.vocab:[];return {dominated:vocab.filter(langMastered).length,total:vocab.length,dictation:langDictationMetrics(goal)}}

function langCardAvailable(goal){return Boolean(goal?.domain_profile==='language'&&goal.language?.target&&Array.isArray(goal.vocab)&&goal.vocab.length)}
function langVoiceAvailable(lang,voices){
  let base=String(lang||'').toLowerCase().split('-')[0];
  return Array.isArray(voices)&&voices.some(v=>String(v?.lang||'').toLowerCase().split(/[-_]/)[0]===base);
}
function langDictationAvailable(goal,voices){return langCardAvailable(goal)&&langVoiceAvailable(goal.language.target,voices)}

function langFind(goal,id){let card=(goal.vocab||[]).find(c=>c&&c.id===id);if(!card)throw Error('Esa palabra ya no existe.');return card}
function langEvent(goal,type,fields,at){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type,version:LANG_VERSION,...fields,creates_evidence:false,at})}

// Alta de palabras. Rechaza duplicados normalizados (guardados o del mismo lote) y el límite de 3000.
function langAddWords(goal,words,at=now()){
  goal.vocab=Array.isArray(goal.vocab)?goal.vocab:[];
  if(goal.vocab.length+words.length>LANG_VOCAB_MAX)throw Error(`Esta meta ya tiene ${LANG_VOCAB_MAX} palabras; no caben más.`);
  let seen=new Set(goal.vocab.map(c=>langNorm(c.word)));
  let day=dailyDate(at),added=[];
  for(let w of words){
    let key=langNorm(w.word);
    if(!key)throw Error('Una palabra está vacía.');
    if(seen.has(key))throw Error(`La palabra «${w.word}» ya está guardada.`);
    seen.add(key);
    added.push({id:newId('vocab'),word:w.word,translation:w.translation,example:w.example,alts:[...(w.alts||[])],note:w.note||'',level:0,due:day,created_at:at,reviews:[]});
  }
  goal.vocab=[...goal.vocab,...added];
  langEvent(goal,'LANG_WORDS_ADDED',{count:added.length},at);
  return added;
}

// Repaso de una tarjeta. «casi» no registra revisión ni mueve la tarjeta: se vuelve a pedir.
function langReview(goal,cardId,direction,answer,at=now()){
  let card=langFind(goal,cardId),result=langGrade(answer,card,direction);
  if(result==='casi')return result;
  let day=dailyDate(at),next=langSchedule(card,result,day);
  next.reviews=[...(card.reviews||[]),{day,direction,result,unaided:true}].slice(-LANG_REVIEWS_KEEP);
  goal.vocab=goal.vocab.map(c=>c.id===cardId?next:c);
  langEvent(goal,'LANG_REVIEW',{card_id:cardId,direction,result,day},at);
  return result;
}

// Dictado: alineación por distancia de edición entre palabras (no posicional). Sustituir cuesta 1; faltar o sobrar, 1 cada una.
function langAlign(exp,got){
  let n=exp.length,m=got.length,d=Array.from({length:n+1},()=>new Array(m+1).fill(0));
  for(let i=0;i<=n;i++)d[i][0]=i;for(let j=0;j<=m;j++)d[0][j]=j;
  for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)d[i][j]=Math.min(d[i-1][j-1]+(exp[i-1]===got[j-1]?0:1),d[i-1][j]+1,d[i][j-1]+1);
  let i=n,j=m,ops=[];
  while(i>0||j>0){
    if(i>0&&j>0&&d[i][j]===d[i-1][j-1]+(exp[i-1]===got[j-1]?0:1)){let ok=exp[i-1]===got[j-1];ops.push({op:ok?'match':'sub',expected:exp[i-1],typed:got[j-1],ok});i--;j--}
    else if(i>0&&d[i][j]===d[i-1][j]+1){ops.push({op:'missing',expected:exp[i-1],typed:'',ok:false});i--}
    else{ops.push({op:'extra',expected:'',typed:got[j-1],ok:false});j--}
  }
  return ops.reverse();
}
function langDictationDiff(expected,typed){
  let exp=langNorm(expected).split(' ').filter(Boolean),got=langNorm(typed).split(' ').filter(Boolean);
  let words=langAlign(exp,got);
  let correct=words.filter(w=>w.ok).length,missing=words.filter(w=>w.op==='missing').length,extra=words.filter(w=>w.op==='extra').length;
  return {ok:correct===exp.length&&extra===0,words,correct,total:exp.length,missing,extra};
}
function langDictationMetrics(goal){
  let ev=(goal?.events||[]).filter(e=>e&&e.type==='LANG_DICTATION');
  return {sentences:ev.length,correct:ev.reduce((a,e)=>a+(e.correct_words||0),0),total:ev.reduce((a,e)=>a+(e.total_words||0),0)};
}

// Retroalimentación: el paso 1 solo muestra fragmento, tipo y pista (nunca la forma correcta).
function langFeedbackView(errors){return (errors||[]).map(e=>({id:e.id,fragment:e.fragment,type:e.type,hint:e.hint}))}
// El paso 2 da la forma correcta solo para lo que no se resolvió.
function langRecheckMerge(errors,results){
  return (errors||[]).map(e=>{let r=(results||[]).find(x=>x.id===e.id)||{resolved:false};let resolved=r.resolved===true;
    return {id:e.id,fragment:e.fragment,type:e.type,hint:e.hint,resolved,...(resolved?{}:{correct:r.correct})}});
}

// Interfaz: tarjeta en el mapa y página de práctica. Solo para metas con perfil de idiomas.
function langGoto(p,ui={}){langUI={...(langUI||{}),...ui};page=p;render()}
function langGoal(){return store.goals.find(x=>x&&x.id===langUI?.goalId)||g()}
// Campos de respuesta: sin corrector ni mayúsculas automáticas, con el idioma meta.
function langInput(el,lang){el.spellcheck=false;el.autocapitalize='none';el.autocomplete='off';el.autocorrect='off';el.setAttribute?.('autocorrect','off');el.lang=lang||'';return el}
// Las voces suelen llegar después de la primera lectura: se escucha «voiceschanged» una sola vez y se vuelve a pintar.
let langVoiceWatch=false;
function langVoices(){
  if(typeof speechSynthesis==='undefined'||!speechSynthesis.getVoices)return [];
  let voices=speechSynthesis.getVoices()||[];
  if(!voices.length&&!langVoiceWatch&&speechSynthesis.addEventListener){
    langVoiceWatch=true;
    speechSynthesis.addEventListener('voiceschanged',()=>{if(page==='idiomas')render()},{once:true});
  }
  return voices;
}
function langCard(goal){
  if(!goal||goal.domain_profile!=='language')return null;
  let box=E('section');box.className='box';
  let m=langMetrics(goal);
  box.append(E('p',`Vocabulario: ${m.total} palabras · dominadas: ${m.dominated} de ${m.total}`));
  box.append(E('small',`Dictado: ${m.dictation.correct} de ${m.dictation.total} palabras correctas en ${m.dictation.sentences} frases`));
  box.append(B('Vocabulario y escritura',()=>langGoto('idiomas',{goalId:goal.id}),true));
  return box;
}
function langHighlight(text,errors){
  let out=E('p'),pos=0;
  let marks=errors.map(e=>({e,at:text.indexOf(e.fragment)})).filter(x=>x.at>=0).sort((a,b)=>a.at-b.at);
  for(let {e,at} of marks){
    if(at<pos)continue;
    out.append(text.slice(pos,at));
    let mark=E('u',e.fragment);mark.title=e.type;out.append(mark);
    pos=at+e.fragment.length;
  }
  out.append(text.slice(pos));
  return out;
}
function langSetupBlock(goal){
  let box=block('Idioma y nivel');
  let target=E('input'),native=E('input'),mcer=E('select');
  target.value=goal.language?.target||'';target.placeholder='Idioma meta, p. ej. en';
  native.value=goal.language?.native||'es';native.placeholder='Tu lengua materna';
  for(let level of LANG_MCER){let o=E('option',level||'No lo sé');o.value=level;if((goal.language?.mcer||'')===level)o.selected=true;mcer.append(o)}
  box.append(E('p','Idioma meta'),target,E('p','Lengua materna'),native,E('p','Nivel MCER (si lo sabes)'),mcer);
  box.append(B('Guardar idioma',()=>{try{let t=target.value.trim();if(!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(t))throw Error('Escribe el idioma meta con código, p. ej. en o pt-BR.');goal.language={target:t,native:native.value.trim()||'es',mcer:mcer.value};save();render()}catch(e){note(e.message||String(e),true)}},true));
  return box;
}
function langWordsBlock(goal){
  let box=block('Palabras nuevas por frecuencia');
  let topic=E('input'),band=E('select');topic.placeholder='Tema, p. ej. compras en la tienda';
  for(let i=1;i<=10;i++){let o=E('option',`Banda ${i}`);o.value=String(i);band.append(o)}
  box.append(topic,band);
  let list=E('div');box.append(list);
  if(langUI?.proposal)for(let w of langUI.proposal.words){list.append(E('p',`${w.word} — ${w.translation}`),X('small',w.example))}
  box.append(B('Pedir hasta 12 palabras',()=>task('Preparando palabras…',async()=>{
    const at=screenKey();let out=await api('/api/lang/words',{goal_id:goal.id,topic:topic.value,band:Number(band.value)});
    langUI={...(langUI||{}),proposal:out};renderAt(at);
  })));
  if(langUI?.proposal)box.append(B('Guardar este lote',()=>{try{langAddWords(goal,langUI.proposal.words,now());langUI={...langUI,proposal:null};save();render()}catch(e){note(e.message||String(e),true)}}),B('Descartar',()=>{langUI={...langUI,proposal:null};render()},true));
  return box;
}
function langReviewBlock(goal){
  let box=block('Repaso de hoy');
  if(langUI?.reveal){let r=langUI.reveal;box.append(E('p',`Respuesta correcta: ${r.word} = ${r.translation}${r.alts?.length?' (también: '+r.alts.join(', ')+')':''}`))}
  let today=dailyDate(now());
  let due=(goal.vocab||[]).filter(c=>c.due<=today).slice(0,10);
  if(!due.length){box.append(E('p','No hay palabras para repasar hoy.'));return box}
  let card=due[0],direction=(card.reviews||[]).length%2?'native_to_target':'target_to_native';
  let prompt=direction==='native_to_target'?card.translation:card.word;
  box.append(E('p',`${direction==='native_to_target'?'Escribe en '+goal.language.target:'Escribe en '+goal.language.native}: ${prompt}`));
  let input=langInput(E('input'),direction==='native_to_target'?goal.language.target:goal.language.native);box.append(input);
  let reveal=(result)=>({word:card.word,translation:card.translation,alts:card.alts||[],result});
  box.append(B('Comprobar',()=>{try{let r=langReview(goal,card.id,direction,input.value,now());langUI={...(langUI||{}),reveal:r==='fallo'?reveal(r):null};save();render();if(r==='casi')note('Casi: solo falla un acento. Escríbela de nuevo; no cuenta como acierto.',true)}catch(e){note(e.message||String(e),true)}}),
    B('Ver respuesta (cuenta como fallo)',()=>{langReview(goal,card.id,direction,'',now());langUI={...(langUI||{}),reveal:reveal('fallo')};save();render()},true));
  return box;
}
function langWritingBlock(goal){
  let box=block('Escribe y corrige');
  let text=langInput(E('textarea'),goal.language.target);text.maxLength=600;text.value=langUI?.draft||'';const langDp=activeProfile?.profile_id||goal.profile_id,langDk='lang:write:'+goal.id;if(!text.value)text.value=draftLoad(langDp,langDk)||'';
  text.oninput=()=>{langUI={...(langUI||{}),draft:text.value};draftSave(langDp,langDk,text.value)};
  box.append(text);
  let out=E('div');box.append(out);
  box.append(B('Pedir revisión',answerTap('Revisando…',async()=>{const at=screenKey();
    let draft=text.value;
    let res=await api('/api/lang/feedback',{goal_id:goal.id,text:draft});
    langUI={...(langUI||{}),draft,feedback:{text:draft,errors:res.errors,corrected:draft,results:null}};
    renderAt(at);
  })));
  let fb=langUI?.feedback;
  if(fb&&fb.errors.length){
    out.append(langHighlight(fb.text,fb.errors));
    for(let e of langFeedbackView(fb.errors))out.append(X('p',`${e.fragment}: ${e.type}. ${e.hint}`));
    let corrected=langInput(E('textarea'),goal.language.target);corrected.maxLength=600;corrected.value=fb.corrected||fb.text;
    corrected.oninput=()=>{langUI={...langUI,feedback:{...langUI.feedback,corrected:corrected.value}}};
    box.append(E('p','Corrige tu texto, sin ver la respuesta:'),corrected);
    box.append(B('Comprobar mi corrección',answerTap('Comprobando…',async()=>{const at=screenKey();
      let cur=langUI.feedback;
      let res=await api('/api/lang/feedback/recheck',{goal_id:goal.id,text:cur.text,corrected:corrected.value,errors:cur.errors});
      let merged=langRecheckMerge(cur.errors,res.results);
      langEvent(goal,'LANG_FEEDBACK',{errors:cur.errors.length,resolved:merged.filter(m=>m.resolved).length},now());save();
      langUI={...langUI,feedback:{...cur,corrected:corrected.value,results:merged}};
      renderAt(at);
    })));
    if(fb.results)for(let m of fb.results)out.append(E('p',m.resolved?`✓ ${m.fragment}: resuelto`:`○ ${m.fragment}: forma correcta «${m.correct}»`));
  }
  return box;
}
function langDictationBlock(goal){
  let box=block('Escucha (dictado)');
  let voices=langVoices();
  if(!langDictationAvailable(goal,voices)){box.append(E('p','Esta actividad necesita una voz del navegador para tu idioma meta, y no hay ninguna en este dispositivo.'));return box}
  let cards=(goal.vocab||[]).filter(c=>c.example);
  let card=cards[(langUI?.dictIndex||0)%cards.length];
  box.append(E('small',LANG_NOTICE));
  let speak=(rate)=>{if(typeof speechSynthesis==='undefined'||typeof SpeechSynthesisUtterance==='undefined')return;let u=new SpeechSynthesisUtterance(card.example);u.lang=goal.language.target;u.rate=rate;speechSynthesis.speak(u)};
  box.append(B('Escuchar',()=>speak(1)),B('Más lento',()=>speak(0.6),true));
  let input=langInput(E('input'),goal.language.target);box.append(input);
  let result=E('div');box.append(result);
  box.append(B('Comprobar dictado',()=>{let d=langDictationDiff(card.example,input.value);
    result.replaceChildren(E('p',d.ok?'Dictado completo':`${d.correct} de ${d.total} palabras correctas`));
    for(let w of d.words)if(!w.ok)result.append(E('p',w.op==='extra'?`Sobra «${w.typed}»`:w.op==='missing'?`Falta «${w.expected}»`:`Esperaba «${w.expected}», escribiste «${w.typed}»`));
    langEvent(goal,'LANG_DICTATION',{card_id:card.id,correct_words:d.correct,total_words:d.total},now());save();
  }));
  box.append(B('Otra frase',()=>{langUI={...(langUI||{}),dictIndex:(langUI?.dictIndex||0)+1};render()},true));
  return box;
}
function langView(){
  let goal=langGoal();
  if(!goal||goal.domain_profile!=='language'){page='dashboard';render();return}
  app.replaceChildren();nav();
  let m=langMetrics(goal);
  let head=block('Vocabulario y escritura · '+goal.goal);
  head.append(E('p',`Dominadas: ${m.dominated} de ${m.total} palabras. Dominio = acertadas sin ayuda en 2 repasos en días distintos, el último al menos 7 días después del primero.`));
  head.append(E('p',`Dictado: ${m.dictation.correct} de ${m.dictation.total} palabras correctas en ${m.dictation.sentences} frases.`));
  head.append(B('Volver al mapa',()=>{page='dashboard';render()},true));
  app.append(head);
  app.append(langSetupBlock(goal));
  if(goal.language?.target){app.append(langWordsBlock(goal),langReviewBlock(goal),langWritingBlock(goal),langDictationBlock(goal))}
}

if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{LANG_VERSION,LANG_VOCAB_MAX,LANG_INTERVALS,LANG_MCER,LANG_ERROR_TYPES,LANG_NOTICE,langNorm,langFold,langAddDays,langGrade,langSchedule,langMastered,langMetrics,langDictationMetrics,langCardAvailable,langVoiceAvailable,langDictationAvailable,langAddWords,langReview,langDictationDiff,langFeedbackView,langRecheckMerge,langCard,langView,langVoices,langWritingBlock,langReviewBlock,langDictationBlock,langHighlight,setLangUIForTests:v=>{langUI=v;return langUI}});}
// motor_practice_v1 (cliente): práctica de habilidades manuales. Todo es autodeclarado: la app no puede ver la ejecución.
// Nada de esto crea EVIDENCE, cobertura, ancla, placementStatuses, lecciones ni calendario de temas.
// Las funciones puras no guardan ni pintan: la pantalla llama a save() y render() después.
const MOTOR_VERSION='motor_practice_v1',MOTOR_LOG_MAX=1000,MOTOR_NOTE_MAX=400,MOTOR_SAFETY_MIN=20,MOTOR_SAFETY_MAX=400;
const MOTOR_CHECK_MIN=3,MOTOR_CHECK_MAX=6,MOTOR_PLAN_MAX=4,MOTOR_SUMMARY_EVERY=3,MOTOR_COLD_DAYS=2,MOTOR_RETAIN_DAYS=30,MOTOR_PHOTO_MAX_BYTES=1000000;
const MOTOR_METRICS=Object.freeze(['bpm','repeticiones','tiempo','precision','mm','si_no']);
const MOTOR_METRIC_LABEL=Object.freeze({bpm:'ritmo (bpm)',repeticiones:'repeticiones limpias',tiempo:'tiempo (s)',precision:'precisión (%)',mm:'error (mm)',si_no:'sí o no'});
// Dirección: en bpm, repeticiones y precisión se mejora al subir; en tiempo y mm, al bajar; en si_no la meta es «si».
const MOTOR_METRIC_DIRECTION=Object.freeze({bpm:'max',repeticiones:'max',precision:'max',tiempo:'min',mm:'min',si_no:'si'});
const MOTOR_SELF_VALUES=Object.freeze(['si','a_veces','no']);
const MOTOR_SELF_LABEL=Object.freeze({si:'Sí',a_veces:'A veces',no:'No'});
const MOTOR_MODES=Object.freeze(['bloque','variable']);
const MOTOR_PHOTO_TYPES=Object.freeze(['image/jpeg','image/png','image/webp']);
// Palabras clave de riesgo sobre texto normalizado (minúsculas, sin acentos). Idéntica a MOTOR_DANGER_RE de learnscience/motor.py.
const MOTOR_DANGER_RE=/sierr|soldad|electri|electrost|quim|acido|altura|andamio|esmeril|amoladora|taladr|rectificad|cortador|cuchill|\btorno\b|fresadora|horno|curado|pistola|solvente|thinner|disolvente|inflamab|\bgas\b|alta tension|voltaje|compresor|aire comprimido|(pintura|recubrimiento)s? (en )?polvo/;
const MOTOR_NOTICE='La app no puede comprobar la ejecución física. Lo que registras aquí es autodeclarado y no cuenta como dominio verificado.';
let motorUI={nodeId:null,exId:null,form:null,assess:[],draft:{},photo:null,comment:null,error:'',acked:null};

function motorFold(text){return String(text??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()}
function motorDangerous(...texts){return MOTOR_DANGER_RE.test(texts.map(motorFold).join(' '))}
function motorDaysBetween(a,b){const p=d=>{let [y,m,x]=d.split('-').map(Number);return Date.UTC(y,m-1,x)};return Math.round((p(b)-p(a))/86400000)}
function motorTarget(metric,value){
  if(metric==='si_no'){if(value!=='si')throw Error('La meta de sí o no debe ser «si».');return 'si'}
  if(typeof value==='boolean')throw Error('La meta numérica debe ser positiva.');
  const n=typeof value==='string'?Number(value.trim().replace(',','.')):typeof value==='number'?value:NaN;
  if(!Number.isFinite(n)||n<=0)throw Error('La meta numérica debe ser positiva.');
  return n;
}
function motorChecklist(raw){
  if(!Array.isArray(raw)||raw.length<MOTOR_CHECK_MIN||raw.length>MOTOR_CHECK_MAX)throw Error('La lista de verificación debe tener de 3 a 6 puntos.');
  const items=raw.map(x=>typeof x==='string'?x.trim():'');
  if(items.some(x=>x.length<8||x.length>140))throw Error('Cada punto de la lista debe medir de 8 a 140 caracteres.');
  if(new Set(items.map(motorFold)).size!==items.length)throw Error('Los puntos de la lista no pueden repetirse.');
  return items;
}
function motorSigns(raw){
  if(raw==null||(Array.isArray(raw)&&raw.length===0))return [];
  if(!Array.isArray(raw)||raw.length>4||raw.some(x=>typeof x!=='string'||x.trim().length<3||x.trim().length>120))throw Error('Las señales de error deben ser de 0 a 4 textos de máximo 120 caracteres.');
  return raw.map(x=>x.trim());
}
// Validador de un ejercicio editado por el aprendiz. Las mismas reglas que el servidor; el tema sirve para detectar riesgo.
function motorExerciseClean(input,{topic=''}={}){
  const name=String(input?.name??'').trim();
  if(name.length<3||name.length>80)throw Error('El nombre del ejercicio debe tener de 3 a 80 caracteres.');
  const metric=input?.goal?.metric;
  if(!MOTOR_METRICS.includes(metric))throw Error('La métrica debe ser una de: '+MOTOR_METRICS.join(', ')+'.');
  const target=motorTarget(metric,input.goal.target);
  const checklist=motorChecklist(input.checklist),signs=motorSigns(input.error_signs);
  const safety=input.safety==null?'':String(input.safety).trim();
  if(safety.length>MOTOR_SAFETY_MAX)throw Error('La nota de seguridad es demasiado larga (máximo 400 caracteres).');
  const dangerous=input.dangerous===true||motorDangerous(topic,name,...checklist);
  if(dangerous&&safety.length<MOTOR_SAFETY_MIN)throw Error('Este tema tiene riesgo: la nota de seguridad es obligatoria (mínimo 20 caracteres).');
  return {id:String(input.id||newId('mx')).slice(0,40),name,goal:{metric,target},checklist,error_signs:signs,safety,dangerous};
}
// Cumple la meta según la dirección de la métrica. Un valor ausente nunca cumple.
function motorMet(exercise,value){
  const metric=exercise.goal.metric;
  if(metric==='si_no')return value==='si';
  if(value==null||!Number.isFinite(Number(value)))return false;
  return MOTOR_METRIC_DIRECTION[metric]==='max'?Number(value)>=exercise.goal.target:Number(value)<=exercise.goal.target;
}
function motorScore(exercise,value){
  if(exercise.goal.metric==='si_no')return value==='si'?1:0;
  return Number(value);
}
function motorPlanSet(goal,nodeId,exercises,at=now(),topic=''){
  if(!Array.isArray(exercises)||exercises.length<1||exercises.length>MOTOR_PLAN_MAX)throw Error('El plan debe tener de 1 a 4 ejercicios.');
  const node=(goal.nodes||[]).find(n=>n.id===nodeId);
  const clean=exercises.map(x=>motorExerciseClean(x,{topic:topic||node?.name||''}));
  goal.motor_plans=(Array.isArray(goal.motor_plans)?goal.motor_plans:[]).filter(p=>p.node_id!==nodeId);
  goal.motor_plans.push({node_id:nodeId,exercises:clean,created_at:at});
  goal.events=Array.isArray(goal.events)?goal.events:[];
  goal.events.push({type:'MOTOR_PLAN_SAVED',version:MOTOR_VERSION,node_id:nodeId,exercise_ids:clean.map(x=>x.id),creates_evidence:false,at});
  return clean;
}
function motorPlanFor(goal,nodeId){return (goal.motor_plans||[]).find(p=>p.node_id===nodeId)?.exercises||[]}
function motorFind(goal,exId){
  for(const p of goal.motor_plans||[]){const ex=(p.exercises||[]).find(x=>x.id===exId);if(ex)return {exercise:ex,node_id:p.node_id}}
  throw Error('Ese ejercicio ya no existe en esta meta.');
}
function motorTrimLog(goal){if(Array.isArray(goal.motor_log)&&goal.motor_log.length>MOTOR_LOG_MAX)goal.motor_log=goal.motor_log.slice(-MOTOR_LOG_MAX)}
function motorAppend(goal,entry){goal.motor_log=[...(Array.isArray(goal.motor_log)?goal.motor_log:[]),entry];motorTrimLog(goal);return entry}
function motorEvent(goal,fields,at){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({version:MOTOR_VERSION,...fields,creates_evidence:false,at})}
function motorLogFor(goal,exId){return (Array.isArray(goal.motor_log)?goal.motor_log:[]).filter(e=>e&&e.exercise_id===exId).sort((a,b)=>a.at-b.at)}
function motorSessions(goal,exId){return motorLogFor(goal,exId).filter(e=>!e.cold)}
function motorLastEntry(goal,exId){const all=motorLogFor(goal,exId);return all.length?all[all.length-1]:null}
function motorMetricValue(exercise,raw){
  if(exercise.goal.metric==='si_no'){if(raw!=='si'&&raw!=='no')throw Error('Marca si lo lograste (sí) o no (no).');return raw}
  const n=typeof raw==='string'?Number(raw.trim().replace(',','.')):raw;
  if(typeof raw==='boolean'||raw===''||raw==null||!Number.isFinite(n)||n<0)throw Error('Escribe el valor de la métrica como número.');
  return n;
}
function motorMinutes(raw){const n=Number(raw);if(!Number.isInteger(n)||n<1||n>600)throw Error('Los minutos deben ser un número entero de 1 a 600.');return n}
function motorAssessment(exercise,raw){
  if(!Array.isArray(raw)||raw.length!==exercise.checklist.length)throw Error('Marca cada punto de la lista antes de ver el resumen.');
  if(raw.some(v=>!MOTOR_SELF_VALUES.includes(v)))throw Error('Cada punto se marca como sí, a veces o no.');
  return [...raw];
}
// Sesión de bloque o variable. La autoevaluación es obligatoria y se guarda antes de cualquier resumen.
function motorRecordSession(goal,exId,input,at=now()){
  const {exercise,node_id}=motorFind(goal,exId);
  const minutes=motorMinutes(input?.minutes);
  if(!MOTOR_MODES.includes(input?.mode))throw Error('El modo debe ser bloque o variable.');
  const value=motorMetricValue(exercise,input?.metric_value);
  const self=motorAssessment(exercise,input?.self_assessment);
  const entry={id:newId('mot'),exercise_id:exId,node_id,date:dailyDate(at),at,mode:input.mode,cold:false,minutes,metric_value:value,self_assessment:self,notes:String(input.notes||'').trim().slice(0,MOTOR_NOTE_MAX)};
  motorAppend(goal,entry);
  motorEvent(goal,{type:'MOTOR_SESSION',exercise_id:exId,node_id,mode:input.mode},at);
  return entry;
}
// Prueba en frío: al menos dos días naturales desde la última entrada del ejercicio; una sola ejecución.
function motorColdAvailable(goal,exId,at=now()){
  const last=motorLastEntry(goal,exId);
  return Boolean(last)&&motorDaysBetween(dailyDate(last.at),dailyDate(at))>=MOTOR_COLD_DAYS;
}
function motorRecordCold(goal,exId,input,at=now()){
  const {exercise,node_id}=motorFind(goal,exId);
  if(!motorColdAvailable(goal,exId,at))throw Error('Aún no pasan dos días desde la última sesión de este ejercicio.');
  const value=motorMetricValue(exercise,input?.metric_value);
  const entry={id:newId('mot'),exercise_id:exId,node_id,date:dailyDate(at),at,mode:'frio',cold:true,minutes:null,metric_value:value,self_assessment:[],notes:''};
  motorAppend(goal,entry);
  motorEvent(goal,{type:'MOTOR_COLD_TEST',exercise_id:exId,node_id},at);
  return entry;
}
function motorRetention(goal,exId){
  const colds=motorLogFor(goal,exId).filter(e=>e.cold);
  if(!colds.length)return null;
  const {exercise}=motorFind(goal,exId);
  return motorMet(exercise,colds[colds.length-1].metric_value)?'retenido':'no_retenido';
}
// Sugerencia de progresión sin modelo: se basa solo en la métrica y en el modo de las últimas sesiones.
function motorSuggest(goal,exId){
  const sessions=motorSessions(goal,exId);
  if(!sessions.length)return null;
  const {exercise}=motorFind(goal,exId);
  const last=sessions[sessions.length-1].mode;
  const met=e=>motorMet(exercise,e.metric_value);
  if(last==='bloque'){
    const tail=sessions.slice(-3);
    return tail.length===3&&tail.every(e=>e.mode==='bloque'&&met(e))?{action:'variable'}:null;
  }
  const tail3=sessions.slice(-3),tail2=sessions.slice(-2);
  if(tail3.length===3&&tail3.every(e=>e.mode==='variable'&&met(e)))return {action:'subir_meta'};
  if(tail2.length===2&&tail2.every(e=>e.mode==='variable'&&!met(e)))return {action:'bloque'};
  return null;
}
// Resumen cada 3 sesiones de un ejercicio. Solo aparece después de guardar la sesión (la autoevaluación ya está).
function motorSummary(goal,exId){
  const sessions=motorSessions(goal,exId),n=sessions.length;
  if(!n||n%MOTOR_SUMMARY_EVERY!==0)return null;
  const {exercise}=motorFind(goal,exId);
  const scores=sessions.map(e=>motorScore(exercise,e.metric_value));
  const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
  const last3=scores.slice(-3),prev3=scores.slice(-6,-3);
  let trend='sin_base';
  if(prev3.length===3){
    const diff=avg(last3)-avg(prev3);
    trend=Math.abs(diff)<1e-9?'estable':(MOTOR_METRIC_DIRECTION[exercise.goal.metric]==='min'?diff<0:diff>0)?'mejora':'empeora';
  }
  const tail=sessions.slice(-3);
  const unmet=exercise.checklist.map((_,i)=>i).filter(i=>tail.filter(e=>e.self_assessment[i]==='no').length>=2);
  return {count:n,trend,unmet,suggestion:motorSuggest(goal,exId)};
}
// Recordatorio: un ejercicio retenido con 30 días o más sin práctica. Como máximo uno por día local.
function motorReminderDue(goal,at=now()){
  const today=dailyDate(at);
  if(goal.motor_reminded===today)return null;
  for(const p of goal.motor_plans||[])for(const ex of p.exercises||[]){
    if(motorRetention(goal,ex.id)!=='retenido')continue;
    const last=motorLastEntry(goal,ex.id);
    if(last&&motorDaysBetween(dailyDate(last.at),today)>=MOTOR_RETAIN_DAYS)return ex.id;
  }
  return null;
}
// Registrar el recordatorio solo tras una acción explícita («Hacer prueba en frío» o «Descartar»). Pintar nunca lo registra.
function motorReminderAct(goal,at=now(),action='dismiss'){
  const exId=motorReminderDue(goal,at);
  if(!exId)throw Error('No hay recordatorio pendiente para hoy.');
  if(!['cold','dismiss'].includes(action))throw Error('Acción de recordatorio desconocida.');
  goal.motor_reminded=dailyDate(at);
  motorEvent(goal,{type:'MOTOR_REMINDER',exercise_id:exId,action},at);
  return exId;
}
// La nota de seguridad se confirma antes de empezar cuando el ejercicio es de riesgo.
function motorStartAllowed(exercise,acknowledged){
  if(exercise.dangerous&&(!acknowledged||!exercise.safety))return false;
  return true;
}
// Solo la huella sha256 de la foto llega al almacén. Los bytes nunca se guardan.
function motorPhotoRecorded(goal,exId,shaList,at=now()){
  const {node_id}=motorFind(goal,exId);
  if(!Array.isArray(shaList)||shaList.length<1||shaList.length>2)throw Error('Adjunta una foto para registrar su huella.');
  if(shaList.some(h=>typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h)))throw Error('La huella de la foto no es válida.');
  const event={type:'MOTOR_PHOTO',version:MOTOR_VERSION,exercise_id:exId,node_id,photo_sha256:[...shaList],creates_evidence:false,at};
  goal.events=Array.isArray(goal.events)?goal.events:[];
  goal.events.push(event);
  return event;
}
function motorPhotoAllowed(mime,size){return MOTOR_PHOTO_TYPES.includes(mime)&&size>0&&size<=MOTOR_PHOTO_MAX_BYTES}

// Pantalla: un tema, sus ejercicios, la sesión, la prueba en frío y el comentario de foto.
// El borrador de un formulario vive en motorUI: así sobrevive a los re-renders de los botones de la lista.
function motorGoto(nodeId=null,exId=null,form=null){motorUI={nodeId,exId,form,assess:[],draft:{},photo:null,comment:null,error:'',acked:null};page='motor';render()}
function motorStatusText(goal,exId){
  const r=motorRetention(goal,exId);
  if(r==='retenido')return 'Retenido (autodeclarado)';
  if(r==='no_retenido')return 'No retenido (autodeclarado)';
  return 'Sin prueba en frío';
}
function motorChart(exercise,sessions){
  if(typeof document?.createElementNS!=='function'||sessions.length<2)return null;
  const NS='http://www.w3.org/2000/svg',W=320,H=160,L=44,R=12,T=12,BOT=28;
  const svg=document.createElementNS(NS,'svg');
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svg.setAttribute('style','max-width:100%;height:auto');
  const vals=sessions.map(e=>motorScore(exercise,e.metric_value));
  const lo=Math.min(...vals),hi=Math.max(...vals),span=hi-lo||1;
  const x=i=>L+i*((W-L-R)/Math.max(1,vals.length-1));
  const y=v=>T+(H-T-BOT)*(1-(v-lo)/span);
  const el=(tag,attrs)=>{const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
  const label=(tx,ty,str,anchor='start')=>{const t=el('text',{x:tx,y:ty,'font-size':10,fill:'#c5d1e0','text-anchor':anchor});t.textContent=str;return t};
  svg.append(el('line',{x1:L,y1:T,x2:L,y2:H-BOT,stroke:'#617591'}),el('line',{x1:L,y1:H-BOT,x2:W-R,y2:H-BOT,stroke:'#617591'}));
  svg.append(label(L-4,T+8,String(hi),'end'),label(L-4,H-BOT,String(lo),'end'));
  svg.append(label(L,H-8,sessions[0].date),label(W-R,H-8,sessions[sessions.length-1].date,'end'));
  svg.append(el('polyline',{points:vals.map((v,i)=>`${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '),fill:'none',stroke:'#7fb3ff'}));
  return svg;
}
function motorExerciseCard(goal,ex){
  const box=E('section');box.className='box';
  box.append(X('h2',ex.name));
  box.append(E('p',`Meta: ${MOTOR_METRIC_LABEL[ex.goal.metric]} ${ex.goal.metric==='si_no'?'sí':ex.goal.target}`));
  if(ex.safety){const s=E('p',`Seguridad: ${ex.safety}`);s.className='notice';box.append(s)}
  box.append(E('small','Lista de verificación:'));
  for(const item of ex.checklist)box.append(E('p',`• ${item}`));
  if(ex.error_signs.length)box.append(E('small','Señales de error: '+ex.error_signs.join('; ')));
  box.append(E('p',motorStatusText(goal,ex.id)));
  const sessions=motorSessions(goal,ex.id);
  const minutes=sessions.reduce((a,e)=>a+(Number(e.minutes)||0),0);
  box.append(E('small',`Práctica registrada: ${sessions.length} sesiones · ${minutes} min (autodeclarado)`));
  const chart=motorChart(ex,sessions);if(chart)box.append(chart);
  const sum=motorSummary(goal,ex.id);
  if(sum){
    const trendText={mejora:'mejora',empeora:'empeora',estable:'estable',sin_base:'sin base de comparación'}[sum.trend];
    box.append(E('p',`Resumen: tendencia ${trendText}.`));
    if(sum.unmet.length)box.append(E('small','Puntos que suelen fallar: '+sum.unmet.map(i=>ex.checklist[i]).join('; ')));
    if(sum.suggestion)box.append(E('small',({variable:'Sugerencia: pasar a práctica variable.',subir_meta:'Sugerencia: subir la meta.',bloque:'Sugerencia: volver a práctica por bloques.'})[sum.suggestion.action]));
  }
  // Ejercicio de riesgo sin reconocer la nota: ninguna acción aparece hasta confirmarla.
  if(!motorStartAllowed(ex,motorUI.acked===ex.id)){
    box.append(B('Leí la nota de seguridad',()=>{motorUI={...motorUI,acked:ex.id};render()}));
    return box;
  }
  if(motorUI.exId===ex.id&&motorUI.form){motorFormBlock(box,goal,ex);return box}
  box.append(B('Registrar sesión',()=>motorGoto(motorUI.nodeId,ex.id,'session'),true));
  const coldBtn=B('Prueba en frío',()=>motorGoto(motorUI.nodeId,ex.id,'cold'),true);
  coldBtn.disabled=!motorColdAvailable(goal,ex.id,now());
  box.append(coldBtn);
  if(coldBtn.disabled)box.append(E('small','La prueba en frío se habilita dos días después de la última sesión.'));
  box.append(B('Pedir comentario de foto',()=>motorGoto(motorUI.nodeId,ex.id,'photo'),true));
  box.append(B('Editar',()=>motorGoto(motorUI.nodeId,ex.id,'edit'),true));
  return box;
}
function motorFormBlock(box,goal,ex){
  const f=motorUI.form,d=motorUI.draft||{};
  const field=(tag,value,placeholder)=>{const el=E(tag);if(tag==='input')el.type='text';el.value=value??'';el.placeholder=placeholder||'';return el};
  if(f==='session'){
    const min=field('input',d.minutes??'15','Minutos');min.type='number';min.setAttribute('inputmode','decimal');
    const mode=E('select');for(const m of MOTOR_MODES){const o=E('option',m);o.value=m;if(d.mode===m)o.selected=true;mode.append(o)}
    const val=field('input',d.metric_value??'',ex.goal.metric==='si_no'?'si o no':MOTOR_METRIC_LABEL[ex.goal.metric]);
    if(ex.goal.metric!=='si_no'){val.type='number';val.setAttribute('inputmode','decimal')}
    const notes=E('textarea');notes.value=d.notes??'';notes.placeholder='Notas (opcional)';if(!d.notes)notes.value=draftLoad(activeProfile?.profile_id,'motor:notes:'+(ex.id||ex.name||'ejercicio'))||'';notes.oninput=()=>draftSave(activeProfile?.profile_id,'motor:notes:'+(ex.id||ex.name||'ejercicio'),notes.value);
    const keep=()=>({minutes:min.value,mode:mode.value,metric_value:val.value,notes:notes.value});
    box.append(E('small','Minutos'),min,E('small','Modo'),mode,E('small','Valor de la métrica'),val,notes);
    box.append(E('p','Antes de ver el resumen, marca cada punto de la lista:'));
    ex.checklist.forEach((item,i)=>{
      box.append(E('p',item));
      for(const v of MOTOR_SELF_VALUES)box.append(B(MOTOR_SELF_LABEL[v]+(motorUI.assess[i]===v?' ✓':''),()=>{motorUI.draft=keep();motorUI.assess[i]=v;render()},motorUI.assess[i]!==v));
    });
    box.append(B('Guardar sesión',()=>{
      try{motorRecordSession(goal,ex.id,{...keep(),self_assessment:motorUI.assess},now());save();motorUI={...motorUI,form:null,assess:[],draft:{},error:''};render()}
      catch(e){motorUI={...motorUI,draft:keep(),error:e.message||String(e)};render()}
    }));
  }else if(f==='cold'){
    const val=field('input',d.metric_value??'',MOTOR_METRIC_LABEL[ex.goal.metric]);
    if(ex.goal.metric!=='si_no')val.type='number';
    box.append(E('p','Una sola ejecución, sin calentamiento.'),val);
    box.append(B('Registrar prueba en frío',()=>{try{motorRecordCold(goal,ex.id,{metric_value:val.value},now());save();motorUI={...motorUI,form:null,error:''};render()}catch(e){motorUI={...motorUI,error:e.message||String(e)};render()}}));
  }else if(f==='photo'){
    const file=E('input');file.type='file';file.accept=MOTOR_PHOTO_TYPES.join(',');
    file.addEventListener('change',()=>{
      const chosen=file.files&&file.files[0];
      if(!chosen||!motorPhotoAllowed(chosen.type,chosen.size)){motorUI={...motorUI,photo:null,error:'Elige una foto JPEG, PNG o WEBP de máximo 1 MB.'};render();return}
      const reader=new FileReader();
      reader.onload=()=>{const url=String(reader.result||'');motorUI={...motorUI,photo:{mime:chosen.type,data:url.slice(url.indexOf(',')+1)},error:''};render()};
      reader.readAsDataURL(chosen);
    });
    box.append(E('small','La foto se envía solo al pulsar «Pedir comentario». No se guarda; solo queda su huella.'),file);
    box.append(B('Pedir comentario',()=>{
      if(!motorUI.photo){motorUI={...motorUI,error:'Elige una foto antes de pedir el comentario.'};render();return}
      const photo=motorUI.photo;motorUI={...motorUI,photo:null};
      api('/api/motor/photo',{goal_id:goal.id,exercise:{name:ex.name,checklist:ex.checklist},photos:[photo]}).then(out=>{
        motorPhotoRecorded(goal,ex.id,out.photo_sha256,now());save();motorUI={...motorUI,comment:out,error:''};render();
      }).catch(e=>{motorUI={...motorUI,error:e.message||String(e)};render()});
    }));
    if(motorUI.comment){box.append(E('p',motorUI.comment.comment));box.append(E('small','No se puede juzgar por foto: '+motorUI.comment.cannot_judge))}
  }else if(f==='edit'){
    const name=field('input',ex.name,'Nombre');
    const target=field('input',String(ex.goal.target),'Meta');
    const checks=E('textarea');checks.value=ex.checklist.join('\n');
    const safety=E('textarea');safety.value=ex.safety||'';
    box.append(E('small','Nombre'),name,E('small','Meta'),target,E('small','Lista (un punto por línea)'),checks,E('small','Nota de seguridad'),safety);
    box.append(B('Guardar cambios',()=>{
      try{
        const edited={id:ex.id,name:name.value,goal:{metric:ex.goal.metric,target:ex.goal.metric==='si_no'?'si':target.value},checklist:checks.value.split('\n').map(x=>x.trim()).filter(Boolean),error_signs:ex.error_signs,safety:safety.value,dangerous:ex.dangerous===true};
        const plan=motorPlanFor(goal,motorUI.nodeId).map(x=>x.id===ex.id?edited:x);
        motorPlanSet(goal,motorUI.nodeId,plan,now());save();motorUI={...motorUI,form:null,error:''};render();
      }catch(e){motorUI={...motorUI,error:e.message||String(e)};render()}
    }));
  }
  if(motorUI.error)box.append(E('p',motorUI.error));
  box.append(B('Cancelar',()=>{motorUI={...motorUI,form:null,assess:[],draft:{},photo:null,error:''};render()},true));
}
function motorPracticeView(){
  const goal=g();
  if(!goal){page='home';render();return}
  app.replaceChildren();nav();
  const head=block('Práctica de habilidades manuales');
  head.append(E('p',goal.goal));
  head.append(E('p',MOTOR_NOTICE));
  if(!motorUI.nodeId){
    const pick=block('Elige un tema');
    for(const n of goal.nodes||[])pick.append(B(`${n.name}${motorPlanFor(goal,n.id).length?' · plan guardado':''}`,()=>motorGoto(n.id,null,null),true));
    pick.append(B('Volver',()=>{page='dashboard';render()},true));
    return;
  }
  const node=(goal.nodes||[]).find(n=>n.id===motorUI.nodeId);
  if(!node){motorGoto(null);return}
  const box=block(`Tema: ${node.name}`);
  const exercises=motorPlanFor(goal,node.id);
  if(!exercises.length){
    box.append(E('p','Aún no hay plan para este tema.'));
    box.append(B('Crear plan de práctica',()=>{
      api('/api/motor/plan',{goal_id:goal.id,node_id:node.id,domain_profile:goal.domain_profile||'general'}).then(out=>{
        motorPlanSet(goal,node.id,out.exercises,now(),node.name);save();render();
      }).catch(e=>{motorUI={...motorUI,error:e.message||String(e)};render()});
    }));
  }
  if(motorUI.error&&!motorUI.form)box.append(E('p',motorUI.error));
  for(const ex of exercises)app.append(motorExerciseCard(goal,ex));
  const nav2=block('Volver');
  nav2.append(B('Otro tema',()=>motorGoto(null,null,null),true));
  nav2.append(B('Volver al panel',()=>{page='dashboard';render()},true));
}
// Líneas del panel de la meta: práctica registrada y retención autodeclarada, separadas del dominio verificado.
function motorPanelLines(goal){
  const plans=(goal.motor_plans||[]).flatMap(p=>p.exercises||[]);
  const sessions=(Array.isArray(goal.motor_log)?goal.motor_log:[]).filter(e=>e&&!e.cold);
  const minutes=sessions.reduce((a,e)=>a+(Number(e.minutes)||0),0);
  const retained=plans.filter(ex=>motorRetention(goal,ex.id)==='retenido').length;
  return [`Práctica registrada: ${sessions.length} sesiones · ${minutes} min (autodeclarado)`,
          `Retenido (autodeclarado): ${retained} de ${plans.length} ejercicios`,
          'Dominio verificado: no cambia con la práctica manual.'];
}
// Tarjeta de entrada en el panel de la meta: siempre disponible, con el aviso de lo que la app no puede comprobar.
function motorCard(goal){
  const box=E('section');box.className='box';
  box.append(E('p','Práctica de habilidades manuales'));
  for(const line of motorPanelLines(goal))box.append(E('small',line));
  box.append(E('small',MOTOR_NOTICE));
  box.append(B('Practicar una habilidad',()=>motorGoto(null,null,null),true));
  return box;
}

function setMotorUIForTests(value){motorUI=value;return motorUI}
if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{MOTOR_VERSION,MOTOR_LOG_MAX,MOTOR_METRICS,MOTOR_METRIC_DIRECTION,motorDangerous,motorExerciseClean,motorPlanSet,motorPlanFor,motorMet,motorRecordSession,motorRecordCold,motorColdAvailable,motorSummary,motorSuggest,motorRetention,motorReminderDue,motorReminderAct,motorStartAllowed,motorPhotoRecorded,motorPhotoAllowed,motorTrimLog,motorDaysBetween,motorPracticeView,motorCard,motorPanelLines,motorStatusText,motorExerciseCard,motorChart,setMotorUIForTests});}
// field_mission_v1 (cliente): misiones cortas para aplicar lo aprendido.
// Una misión nunca crea evidencia, cobertura, repasos ni calendario de temas: solo eventos MISSION_* con creates_evidence:false.
// Lote 3c: la misión no llama al modelo. Todo su texto (también la etiqueta del tema) se pinta con textContent.
// El plan, la predicción y el reporte se quedan en el PC.
const MISSION_VERSION='field_mission_v1',MISSION_PLACES=['trabajo','casa','ninguno'];
const MISSION_PLACE_LABELS={trabajo:'En mi trabajo',casa:'En casa o en la calle',ninguno:'Todavía en ningún lado'};
const MISSION_PLACE_QUESTION='¿Dónde usarás esto?';
const MISSION_WORKPLACE_TEXT='Solo mira, pregunta, lee o explica. No toques ni ajustes nada. Sigue las reglas de tu planta, también sobre el uso del teléfono. Anótalo al salir.';
const MISSION_DONE_QUESTION={observar:'¿Qué viste?',leer_dato:'¿Qué encontraste?',preguntar:'¿Qué te dijo?',explicar:'¿Cómo te fue?'};const MISSION_PHONE_TEXT='Puedes contarlo al salir.',MISSION_NO_NAMES='No escribas nombres ni datos confidenciales. Lo que escribes no se envía a la IA.';
const MISSION_VERDICT_LABELS={as_expected:'Pasó lo que esperaba',partly:'En parte',different:'Fue distinto',not_done:'No pude hacerla'};
const MISSION_DAY_MS=86400000,MISSION_EXPIRE_MS=14*MISSION_DAY_MS,MISSION_OFFER_GAP_MS=3*MISSION_DAY_MS,MISSION_MAX={plan:120,predict:400,report:600,why:300};
let missionUI=null;// {goalId, recId, step: place|offer|predict|do|report|compare, offer: {node_id,place,mission,changes}|null}
function missionList(goal){if(!Array.isArray(goal.missions))goal.missions=[];return goal.missions}
function missionOpen(goal,at=now()){for(let r of missionList(goal))if(r.status==='open'&&r.expires_at&&at>r.expires_at)r.status='closed';return missionList(goal).find(r=>r.status==='open')||null}
function missionEvent(goal,type,nodeId,at=now(),extra={}){goal.events=Array.isArray(goal.events)?goal.events:[];goal.events.push({type,version:MISSION_VERSION,node_id:nodeId||null,creates_evidence:false,at,...extra})}
function missionPlace(goal){return MISSION_PLACES.includes(goal.mission_place)?goal.mission_place:null}
function missionTopic(goal){const today=expertToday(goal,'mission')?.node_id,fixed=today&&(goal.nodes||[]).find(n=>n.id===today);if(fixed)return fixed;const learned=(goal.events||[]).filter(e=>e&&e.node_id&&e.type==='EVIDENCE'&&!e.audit_only);const id=learned.length?learned[learned.length-1].node_id:goal.session?.node;return (goal.nodes||[]).find(n=>n.id===id)||(goal.nodes||[])[0]||null}
function missionLabel(place){return place==='trabajo'?'Misión de planta':'Misión'}
function missionGoto(goal,step,recId=null){missionUI={goalId:goal.id,recId,step,offer:null,loading:false};page='mision';render()}
async function missionFetch(goal,node,place,avoid='',changes=0){return api('/api/mission/create',{profile_id:activeProfile?.profile_id,goal_id:goal.id,node_id:node.id,place,avoid,changes})}
async function missionLoadOffer(goal,changed=false){
  const node=missionTopic(goal),place=missionPlace(goal),prev=missionUI?.offer?.changes||0,avoid=missionUI?.offer?.mission?.mode||'';
  if(!node){page='dashboard';render();return}
  if(missionUI)missionUI.offer=null;
  render();
  const at=screenKey(),ran=await taskWhenFree('Preparando la misión…',async()=>{const res=await missionFetch(goal,node,place,changed?avoid:'',prev+(changed?1:0));if(missionUI?.goalId!==goal.id)return;missionUI.offer={node_id:node.id,place,mission:res.mission,changes:prev+(changed?1:0)}});
  if(missionUI){missionUI.loading=false;missionUI.failed=!missionUI.offer}
  renderAt(at);
}
function missionAccept(goal){
  const o=missionUI?.offer;if(!o)return;
  const at=now(),rec={id:newId('mission'),node_id:o.node_id,place:o.place,status:'open',mission:o.mission,created_at:at,expires_at:at+MISSION_EXPIRE_MS,plan:null,predicted:null,predicted_at:null,observed:null,observed_at:null,verdict:null,verdict_at:null,why:null,saved_case:false,shown_day:null};
  missionList(goal).push(rec);missionEvent(goal,'MISSION_STARTED',o.node_id,at,{mission_id:rec.id});
  missionUI={goalId:goal.id,recId:rec.id,step:'predict',offer:null,loading:false};save();render();
}
function missionSetVerdict(goal,rec,verdict){rec.verdict=verdict;rec.verdict_at=now();rec.status='done';missionEvent(goal,'MISSION_VERDICT',rec.node_id,now(),{mission_id:rec.id,verdict});save()}
function missionOfferLine(sec,goal,at=now()){
  if(missionOpen(goal,at))return;
  if(!closeCorrect(goal,at).length)return;// un día con fallo sin acierto no ofrece misión
  const last=missionList(goal).slice(-1)[0];if(last&&at-(Number(last.created_at)||0)<MISSION_OFFER_GAP_MS)return;
  const day=localDayStart(at);if((goal.events||[]).some(e=>e&&e.type==='MISSION_SKIPPED'&&Number(e.at)>=day))return;
  const oferta=B('Ver misión · 5 min',()=>missionGoto(goal,missionPlace(goal)?'offer':'place'),true);oferta.className='quiet';if(oferta.style)oferta.style.margin='0 0 2px';sec.append(oferta);
}
function missionReportCard(box,goal,at=now()){
  const rec=missionList(goal).find(r=>r.status==='open'&&r.observed===null&&r.predicted!==null&&Number(r.created_at)<localDayStart(at)&&r.shown_day!==dailyDate(at));
  if(!rec)return null;
  const card=E('section');card.className='box';card.append(E('h3','¿Cómo te fue en tu misión?'),E('p','Si no te da tiempo, sáltala. Puedes contarlo cuando quieras.'));
  card.append(B('Contarlo',()=>missionGoto(goal,'report',rec.id)),B('Saltar',()=>{rec.shown_day=dailyDate(at);save();render()},true));
  box.append(card);return card;
}
function missionCaminoLine(goal){
  const n=missionList(goal).filter(r=>r.observed&&r.verdict!=='not_done').length;if(!n)return null;// lote 3d 9: «No pude hacerla» no cuenta como uso
  return E('p',`Usado en la vida real: ${n} ${n===1?'vez':'veces'}, según tú`);
}
// Lote 3d 2: la misión abierta se retoma desde Hoy el mismo día y los siguientes, en el paso que falta.
function missionResumeStep(rec,at=now()){
  if(rec.predicted===null||rec.predicted===undefined)return 'predict';
  if(rec.observed===null||rec.observed===undefined)return Number(rec.created_at)<localDayStart(at)?'report':'do';
  return 'compare';
}
function missionResumeButton(goal,at=now()){
  const rec=missionOpen(goal,at);if(!rec)return null;
  const step=missionResumeStep(rec,at);
  return B('Misión en curso: '+rec.mission.title,()=>missionGoto(goal,step,rec.id),true);
}
// «Dejar esta misión»: queda cerrada, sin culpa y sin evidencia. No es un veredicto ni cuenta como práctica.
function missionLeave(goal,rec){rec.status='closed';save()}
// Lote 3d, punto 4: guardar el reporte es actividad del día (racha). Solo esta acción marca el día de la misión.
function missionSaveReport(goal,rec,text,at){rec.observed=String(text).slice(0,MISSION_MAX.report);rec.observed_at=at;missionEvent(goal,'MISSION_REPORTED',rec.node_id,at,{mission_id:rec.id});markSessionClosed(at)}
function missionLeaveButton(goal,rec){return B('Dejar esta misión',()=>{missionLeave(goal,rec);missionExit(goal)},true)}
function missionPlaceCard(goal){
  const box=E('section');box.className='box';const p=missionPlace(goal);
  box.append(E('p',MISSION_PLACE_QUESTION+' '+(p?MISSION_PLACE_LABELS[p]:'Sin elegir')));
  for(const place of MISSION_PLACES){const elegido=p===place;const b=B(MISSION_PLACE_LABELS[place],()=>{goal.mission_place=place;save();render()},true);b.setAttribute?.('aria-pressed',elegido?'true':'false');b.disabled=elegido;box.append(b)}
  return box;
}
function missionPlaceScreen(box,goal){
  box.append(E('h3',MISSION_PLACE_QUESTION));
  for(const place of MISSION_PLACES)box.append(B(MISSION_PLACE_LABELS[place],()=>{goal.mission_place=place;missionUI.step='offer';save();render()},true));
  if(expertToday(goal,'mission'))box.append(B('Ahora no',()=>{missionEvent(goal,'MISSION_SKIPPED',missionTopic(goal)?.id);save();missionExit(goal)},true));
}
// Lote 3d 5: si el lugar de la meta o el de la misión es trabajo, manda el más estricto: la instrucción se recompone
// (observar y leer_dato dicen «sin tocar nada» dentro del texto) y el aviso fijo se ve.
function missionCopy(goal,place,mission){
  const trabajo=place==='trabajo'||missionPlace(goal)==='trabajo';
  let text=String(mission.observe||'');
  if(!trabajo)return {text,trabajo};
  // Misma regla que misiones.py: en trabajo, «Anota» pasa a «Recuerda»; observar y leer_dato llevan la frase de seguridad; preguntar y explicar empiezan con la pausa.
  text=text.replace(/\bAnota /g,'Recuerda ');
  const lower=text.charAt(0).toLowerCase()+text.slice(1);
  if((mission.mode==='observar'||mission.mode==='leer_dato')&&!text.includes('sin tocar nada'))text='Desde donde se permite estar y sin tocar nada, '+lower;
  else if((mission.mode==='preguntar'||mission.mode==='explicar')&&!text.startsWith('En una pausa'))text='En una pausa y fuera de la zona de riesgo, '+lower;
  return {text,trabajo};
}
function missionOfferScreen(box,goal){
  const o=missionUI.offer;
  if(!o){box.append(E('p',missionUI.failed?'No se pudo preparar la misión ahora.':'Preparando la misión…'));if(missionUI.failed)box.append(B('Reintentar',()=>{missionUI.failed=false;missionUI.loading=true;missionLoadOffer(goal)},true),B('Ahora no',()=>{missionEvent(goal,'MISSION_SKIPPED',missionTopic(goal)?.id);save();missionExit(goal)},true));return}
  box.append(E('h3',`Son ${o.mission.minutes} minutos`));
  box.append(E('p',o.mission.title));
  const copy=missionCopy(goal,o.place,o.mission);box.append(E('p',copy.text));
  if(copy.trabajo)box.append(E('p',MISSION_WORKPLACE_TEXT));
  box.append(B('La hago',()=>missionAccept(goal)));
  if(o.changes<1)box.append(B('Otra',()=>{missionUI.loading=true;missionUI.failed=false;missionLoadOffer(goal,true)},true));
  box.append(B('Ahora no',()=>{missionEvent(goal,'MISSION_SKIPPED',o.node_id);save();missionExit(goal)},true));
}
function missionPredictScreen(box,goal,rec){
  const titulo=E('h3','Antes de hacerla, predice');if(titulo.style)titulo.style.margin='8px 0 4px';box.append(titulo);
  const plan=E('textarea'),predict=E('textarea');
  plan.placeholder='Una frase, en tus palabras (obligatorio).';plan.maxLength=MISSION_MAX.plan;plan.value=rec.plan||'';
  predict.placeholder='Escribe lo que crees que pasará (obligatorio).';predict.maxLength=MISSION_MAX.predict;predict.value=rec.predicted||'';
  // Lote 3d 1 y 4b: la instrucción completa y el aviso de trabajo van aquí; el espaciado y las cajas son lo justo para que quepa.
  const para=t=>{const q=E('p',t);if(q.style){q.style.lineHeight='1.45';q.style.margin='8px 0'}return q};
  const copy=missionCopy(goal,rec.place,rec.mission);const instr=[para(copy.text)];if(copy.trabajo)instr.push(para(MISSION_WORKPLACE_TEXT));
  // Las cajas empiezan con una fila y crecen con el texto (como el caso rápido): la pantalla cabe sin perder lo que se escribe.
  const grow=ta=>{if(ta.style&&ta.scrollHeight){ta.style.height='auto';ta.style.height=ta.scrollHeight+'px'}};
  for(const ta of [plan,predict]){ta.rows=1;if(ta.style)ta.style.minHeight='48px';ta.addEventListener('input',()=>grow(ta))}
  const ask=t=>{const q=para(t);if(q.style)q.style.margin='4px 0 0';return q};for(const ta of [plan,predict])if(ta.style)ta.style.margin='6px 0';
  box.append(...instr,ask(rec.mission.plan_q),plan,ask(rec.mission.predict_q),predict);
  for(const ta of [plan,predict])grow(ta);
  for(const ta of [plan,predict])ta.addEventListener('input',()=>{if(statusEl?.textContent?.startsWith('Escribe tu'))note('')});
  box.append(B('Guardar mi predicción',()=>{
    const p1=String(plan.value||'').trim(),p2=String(predict.value||'').trim();
    if(!p1){note('Escribe tu plan para seguir.',true);return}
    if(!p2){note('Escribe tu predicción para seguir.',true);return}
    rec.plan=p1.slice(0,MISSION_MAX.plan);rec.predicted=p2.slice(0,MISSION_MAX.predict);rec.predicted_at=now();
    missionEvent(goal,'MISSION_PREDICTED',rec.node_id,now(),{mission_id:rec.id});missionUI.step='do';save();render();
  }));
  box.append(B('Ahora no',()=>{missionSetVerdict(goal,rec,'not_done');missionExit(goal)},true));
}
function missionDoScreen(box,goal,rec){
  box.append(E('h3',rec.mission.title));
  const copy=missionCopy(goal,rec.place,rec.mission);box.append(E('p',copy.text));
  box.append(E('p',rec.mission.report));
  if(copy.trabajo)box.append(E('p',MISSION_WORKPLACE_TEXT));
  box.append(E('small',(copy.trabajo?'':MISSION_PHONE_TEXT+' ')+MISSION_NO_NAMES));
  const fila=E('div');fila.className='close-actions';fila.append(B('Ya la hice · '+(MISSION_DONE_QUESTION[rec.mission.mode]||'¿Qué viste?'),()=>{missionUI.step='report';render()}));const salida=E('div');salida.className='close-actions pair';salida.append(B(expertToday(goal,'mission')?'Seguir con la sesión':'Volver a Hoy',()=>missionExit(goal),true),missionLeaveButton(goal,rec));box.append(fila,salida);
}
function missionReportScreen(box,goal,rec){
  box.append(E('h3','¿Cómo te fue en tu misión?'));
  if(missionCopy(goal,rec.place,rec.mission).trabajo)box.append(E('p',MISSION_WORKPLACE_TEXT));
  const ta=E('textarea');ta.placeholder='Lo que viste, con tus palabras.';ta.maxLength=MISSION_MAX.report;ta.value=rec.observed||'';box.append(ta);
  box.append(E('small',MISSION_NO_NAMES));
  box.append(B('Guardar lo que viste',()=>{const text=String(ta.value||'').trim();if(!text){note('Escribe algo de lo que viste para guardarlo.',true);return}missionSaveReport(goal,rec,text,now());missionUI.step='compare';save();render()}));
  box.append(B(expertToday(goal,'mission')?'Seguir con la sesión':'Volver a Hoy',()=>missionExit(goal),true),missionLeaveButton(goal,rec));
}
function missionCompareScreen(box,goal,rec){
  box.append(E('h3','Lo que predijiste y lo que viste'));
  box.append(E('p','Tu plan: '+(rec.plan||'—')),E('p','Predijiste: '+(rec.predicted||'—')),E('p','Viste: '+(rec.observed||'todavía no lo escribiste')));
  box.append(E('p','¿Qué pasó?'));
  for(const [key,label] of Object.entries(MISSION_VERDICT_LABELS)){const chosen=rec.verdict===key,b=B((chosen?'✓ ':'')+label,()=>{missionSetVerdict(goal,rec,key);render()},!chosen);b.setAttribute?.('aria-pressed',chosen?'true':'false');box.append(b)}
  if(rec.verdict==='partly'||rec.verdict==='different'){
    const why=E('textarea');why.placeholder='Opcional: ¿qué crees que lo explica?';why.maxLength=MISSION_MAX.why;why.value=rec.why||'';box.append(why);
    box.append(B('Guardar explicación',()=>{rec.why=String(why.value||'').trim().slice(0,MISSION_MAX.why)||null;save();render()},true));
    // Lote 3d 8: toma también lo escrito en la explicación aunque no se haya guardado (y lo deja guardado).
    box.append(B('Guardar como caso',()=>{const typed=String(why.value||'').trim().slice(0,MISSION_MAX.why);if(typed&&typed!==rec.why){rec.why=typed;save()}const what=('Esperaba: '+String(rec.predicted||'—').replace(/[.\s]+$/,'')+'. Vi: '+String(rec.observed||'—').replace(/[.\s]+$/,'')).slice(0,CASE_LOG_LIMITS.symptom);caseQuickGoto(goal.id,{missionId:rec.id,prefill:{what,why:typed||rec.why||''}})}));// lote 3d 9: el prellenado cabe en 1000
  }
  if(rec.verdict){box.append(E('p','Guardado: '+MISSION_VERDICT_LABELS[rec.verdict]+'.'))}
  const listo=B('Listo',()=>missionExit(goal));listo.disabled=!rec.verdict;box.append(listo);
}
function missionPage(){
  const goal=g();
  if(!goal||!missionUI||missionUI.goalId!==goal.id){page='dashboard';render();return}
  if(missionUI.step==='offer'&&!missionPlace(goal))missionUI.step='place';
  const rec=missionUI.recId?missionList(goal).find(r=>r.id===missionUI.recId):null;
  // lote 3d 9: «Esto está mal» en una misión reporta la misión (no una lección): el tipo es «mission» y el texto, su instrucción.
  const src=rec?rec.mission:missionUI.offer?.mission||null;
  const act={kind:'mission',node_id:rec?rec.node_id:(missionUI.offer?.node_id||missionTopic(goal)?.id||null),excerpt:src?String(src.observe||''):''};
  const box=studyBlock(goal,missionLabel(rec?rec.place:missionPlace(goal)),act);box.classList?.add('mission-panel');
  if(missionUI.step==='place'){missionPlaceScreen(box,goal);return}
  if(missionUI.step==='offer'){
    if(!missionUI.offer&&!missionUI.loading&&!missionUI.failed){missionUI.loading=true;missionLoadOffer(goal)}
    missionOfferScreen(box,goal);return;
  }
  if(!rec){page='dashboard';render();return}
  if(missionUI.step==='predict'){missionPredictScreen(box,goal,rec);return}
  if(missionUI.step==='do'){missionDoScreen(box,goal,rec);return}
  if(missionUI.step==='report'){missionReportScreen(box,goal,rec);return}
  missionCompareScreen(box,goal,rec);
}
function missionSetUIForTests(value){missionUI=value;page='mision';return missionUI}
if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{missionSetUIForTests,MISSION_VERSION,MISSION_PLACES,MISSION_VERDICT_LABELS,missionList,missionOpen,missionEvent,missionPlace,missionTopic,missionGoto,missionAccept,missionSetVerdict,missionOfferLine,missionReportCard,missionCaminoLine,missionPlaceCard,missionPage,missionLoadOffer,missionOfferScreen,missionPredictScreen,dailyDate,missionResumeButton,missionResumeStep,missionLeave,missionSaveReport,streak,missionCopy,missionReportScreen,missionCompareScreen,usageReport,studyReportButton,missionUIForTests:()=>missionUI});}
// Caso rápido (lote 3 C): dos campos, «¿Qué pasó?» y «¿Qué crees que lo causó?» (o «No sé todavía»).
// Guarda con caseLogAdd (case_log_v1): un caso con causa entra al repaso existente. «Completar» abre el formulario
// completo con lo escrito. No llama al modelo y no sale del PC; no crea evidencia ni cobertura.
const CASE_QUICK_NOT_SURE='No sé todavía';
let caseQuickUI=null;// {goalId, prefill: {what, why}, missionId}
function caseQuickGoto(goalId,opts={}){caseQuickUI={goalId,prefill:opts.prefill||{},missionId:opts.missionId||null};page='caso_rapido';render()}
// Título corto: hasta 80 caracteres, sin cortar una palabra (lote 3d 9b).
function titleOf(text){return text.length<=80?text:text.slice(0,80).replace(/\s+\S*$/,'')+'…'}
function caseQuickFields(what,why,origin=null){
  const unknown=why.trim()===CASE_QUICK_NOT_SURE;
  return {title:titleOf(what.trim()),symptom:what.trim(),root_cause:unknown?'':why.trim(),root_cause_unknown:unknown,node_ids:[],origin:origin==='mission'?'mission':null};
}
function caseQuickView(){
  const goal=store.goals.find(x=>x&&x.id===caseQuickUI?.goalId);
  if(!goal){page='home';render();return}
  const box=studyBlock(goal,'Caso rápido');
  box.append(E('small','No escribas nombres ni datos confidenciales. Se guarda en tu servidor. Solo se envía a la IA si después eliges «Profundizar con el tutor».'));
  const what=E('textarea'),why=E('textarea');
  what.maxLength=CASE_LOG_LIMITS.symptom;why.maxLength=CASE_LOG_LIMITS.root_cause;
  for(const ta of [what,why])if(ta.style)ta.style.minHeight='52px';
  what.placeholder='Qué pasó, en una o dos frases.';why.placeholder='Qué crees que lo causó.';
  what.value=caseQuickUI.prefill?.what||'';why.value=caseQuickUI.prefill?.why||'';
  const grow=ta=>{if(ta.style&&ta.scrollHeight){ta.style.height='auto';ta.style.height=ta.scrollHeight+'px'}};
  for(const ta of [what,why])ta.addEventListener('input',()=>grow(ta));
  box.append(E('p','¿Qué pasó?'),what);
  const causa=E('div');causa.className='close-actions';const marcaNoSe=()=>nosé.setAttribute?.('aria-pressed',why.value.trim()===CASE_QUICK_NOT_SURE?'true':'false');const nosé=B(CASE_QUICK_NOT_SURE,()=>{why.value=why.value.trim()===CASE_QUICK_NOT_SURE?'':CASE_QUICK_NOT_SURE;marcaNoSe();why.dispatchEvent?.(new Event('input'))},true);marcaNoSe();causa.append(E('p','¿Qué crees que lo causó?'),nosé);
  box.append(causa,why);
  for(const ta of [what,why])grow(ta);// el texto prellenado cabe sin barra de desplazamiento
  const save_=()=>{
    const w=what.value.trim(),c=why.value.trim();
    if(!w){note('Escribe qué pasó para guardar el caso.',true);return null}
    if(!c){note('Escribe qué crees que lo causó, o «No sé todavía».',true);return null}
    const fields=caseQuickFields(w,c,caseQuickUI.missionId?'mission':null);
    const rec=caseLogAdd(goal,fields);
    if(caseQuickUI.missionId){
      const mission=missionList(goal).find(r=>r.id===caseQuickUI.missionId);
      if(mission){mission.saved_case=true;missionEvent(goal,'MISSION_CASE_SAVED',mission.node_id,now(),{mission_id:mission.id,case_id:rec.id})}
    }
    return rec;
  };
  // Sin qué pasó o sin causa (ni «No sé todavía») el botón no puede guardar: queda deshabilitado, no repite el mismo aviso.
  const guardar=B('Guardar caso',()=>{try{const rec=save_();if(rec){save();caseLogGoto('bitacora_view',{goalId:goal.id,caseId:rec.id})}}catch(e){note(e.message||String(e),true)}});
  const falta=E('small');falta.className='field-hint';
  const sincronizarGuardar=()=>{const sinQue=!what.value.trim(),sinCausa=!why.value.trim();guardar.disabled=sinQue||sinCausa;falta.textContent=sinQue?'Falta: escribe qué pasó.':sinCausa?'Falta: escribe qué crees que lo causó, o «No sé todavía».':''};
  for(const ta of [what,why])ta.addEventListener('input',sincronizarGuardar);
  sincronizarGuardar();
  box.append(falta,guardar);
  const row=E('div');row.className='close-actions pair';
  row.append(B('Completar',()=>{
    const w=what.value.trim(),c=why.value.trim();
    bitacoraUI={goalId:goal.id,caseId:null,prefill:{title:w.slice(0,80),symptom:w,root_cause:c===CASE_QUICK_NOT_SURE?'':c,root_cause_unknown:c===CASE_QUICK_NOT_SURE,origin:caseQuickUI.missionId?'mission':null}};
    page='bitacora_form';render();
  },true),B('Cancelar',()=>{page='dashboard';render()},true));
  box.append(row);
}
if(typeof module!=='undefined'&&module.exports){Object.assign(module.exports,{caseQuickGoto,caseQuickFields,CASE_QUICK_NOT_SURE,caseQuickStateForTests:()=>caseQuickUI});}
