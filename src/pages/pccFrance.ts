import { Layout } from "../layout/layout"
import { showToast } from "../components/toast"
import { supabase } from "../supabase"
import { current } from "../router"
import { calculateWeeklyPosition, canDispatchQuantity, canReceiveQuantity, validPriceTier, weekStartFor } from "./pccFranceLogic"

type Core = { core:string; stock:number; standardPo:number; extraPo:number; weekly:number; standardPrice:number; extraPrice:number; plannedExtra:number }
type Order = {id:string; date:string; week:string; core:string; type:"Standard"|"Extra"; qty:number; price:number; ref:string}
type Movement = {id:string; date:string; week:string; core:string; qty:number; priceType:"Standard"|"Extra"|"Opening"; price:number; note:string}
type Data = {cores:Core[];orders:Order[];dispatches:Movement[];receipts:Movement[];weekStart:string}
const KEY="cicPccFranceV1"
const today=new Date(); const monday=new Date(today); monday.setDate(today.getDate()-((today.getDay()+6)%7)); const mondayKey=`${monday.getFullYear()}-${String(monday.getMonth()+1).padStart(2,"0")}-${String(monday.getDate()).padStart(2,"0")}`; const defaults:Data={weekStart:mondayKey,cores:[560,552,553,555,860].map(core=>({core:String(core),stock:0,standardPo:0,extraPo:0,weekly:0,standardPrice:0,extraPrice:0,plannedExtra:0})),orders:[],dispatches:[],receipts:[]}
let data:Data=load(), tab="Overview", cloudVersion:string|null=null, cloudStatus = supabase ? "Connecting to shared database…" : "Local browser storage only", saving=false
function load():Data { try { const x=JSON.parse(localStorage.getItem(KEY)||"null"); if(x && Array.isArray(x.cores)) return normalise(x) } catch(error) { console.warn("Could not read PCC France local data",error) } return structuredClone(defaults) }
async function save(){
 if(!supabase){localStorage.setItem(KEY,JSON.stringify(data));cloudStatus="Local browser storage only";return}
 const updatedAt=new Date(Math.max(Date.now(),cloudVersion?Date.parse(cloudVersion)+1:Date.now())).toISOString()
 let result
 if(cloudVersion){
  result=await supabase.from("pcc_france_state").update({data,updated_at:updatedAt}).eq("id","main").eq("updated_at",cloudVersion).select("updated_at").maybeSingle()
  if(!result.error&&!result.data) result.error=new Error("This PCC France record was changed on another device. Reload the page to get the latest shared data before editing again.")
 }else{
  result=await supabase.from("pcc_france_state").upsert({id:"main",data,updated_at:updatedAt},{onConflict:"id"}).select("updated_at").maybeSingle()
 }
 if(result.error){cloudStatus="Cloud sync failed — reload before editing";console.error("PCC France cloud save failed",result.error);showToast("Cloud save failed: "+(result.error.message||String(result.error)),"error");throw result.error}
 cloudVersion=result.data?.updated_at||updatedAt
 try{localStorage.setItem(KEY,JSON.stringify(data))}catch(cacheError){console.warn("PCC France cloud data synced, but local cache could not be written",cacheError)}cloudStatus="Shared database synced"
}
function money(n:number){return new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP"}).format(n||0)}
function qty(v:FormDataEntryValue|null){const n=Number(v);return Number.isSafeInteger(n)&&n>=0?n:0}
function price(v:FormDataEntryValue|null){const n=Number(v);return Number.isFinite(n)&&n>=0?Math.round(n*100)/100:0}
function weekOf(d:string){return weekStartFor(d)}
function stats(c:Core){const shipped=data.dispatches.filter(x=>x.core===c.core&&x.week===weekOf(data.weekStart)).reduce((s,x)=>s+x.qty,0);const position=calculateWeeklyPosition({...c,shipped});return {shipped,...position,po:position.openPo}}
function renderContent():HTMLElement{
 const root=document.createElement("section");root.className="pcc-page";
 const nav=["Overview","Orders","Add Cores","Dispatch","Planning","Adjustments"];
 root.innerHTML=`<div class="pcc-heading"><div><div class="pcc-kicker">CUSTOMER STOCK CONTROL</div><h1>PCC France</h1><p>Core stock · purchase orders · weekly dispatch · production planning</p><small class="pcc-sync-status">${cloudStatus}</small></div>${supabase?`<button type="button" class="pcc-small" data-signout>Sign out</button>`:""}<label>Dispatch week starting <input id="pcc-week" type="date" value="${data.weekStart}"></label></div>
 <div class="pcc-tabs">${nav.map(n=>`<button class="pcc-tab ${tab===n?'active':''}" data-tab="${n}">${n}</button>`).join("")}</div><div id="pcc-body"></div>`;
 const body=root.querySelector<HTMLElement>("#pcc-body")!;
 if(tab==="Overview") body.innerHTML=overview();
 if(tab==="Orders") body.innerHTML=orders();
 if(tab==="Add Cores") body.innerHTML=addCores();
 if(tab==="Dispatch") body.innerHTML=dispatch();
 if(tab==="Planning") body.innerHTML=planning();
 if(tab==="Adjustments") body.innerHTML=adjustments();
 root.addEventListener("click",e=>{const target=e.target as HTMLElement;if(target.closest("[data-signout]")&&supabase){void supabase.auth.signOut().catch(error=>console.warn("PCC France sign-out request failed",error)).then(()=>{cloudStatus="Signed out";const fresh=renderLogin();root.closest(".app-layout")?.replaceWith(fresh)});return}const b=target.closest<HTMLElement>("[data-tab]");if(b){tab=b.dataset.tab!;refresh(root);return}const saveBtn=target.closest<HTMLElement>("[data-save-core]");if(saveBtn){if(saving)return;const rowCheck=saveBtn.closest("tr");if(rowCheck && !Array.from(rowCheck.querySelectorAll<HTMLInputElement>("input")).every(input=>input.reportValidity()))return;if(supabase && cloudStatus!=="Shared database synced"){showToast("Shared database is not connected. No changes were made.","error");return}const before=structuredClone(data);const core=saveBtn.dataset.saveCore!;const c=data.cores.find(x=>x.core===core)!;const row=saveBtn.closest("tr")!;for(const key of ["stock","standardPo","extraPo","weekly","plannedExtra","standardPrice","extraPrice"] as const){const input=row.querySelector<HTMLInputElement>(`[data-field="${key}"]`);if(input)c[key]=key.includes("Price")?price(input.value):qty(input.value)}saving=true;saveBtn.setAttribute("disabled","");void save().then(()=>showToast("Core settings saved","success")).catch(()=>{data=before}).finally(()=>{saving=false;const active=document.querySelector<HTMLElement>(".pcc-page");if(active)refresh(active)})} });
 root.querySelector<HTMLInputElement>("#pcc-week")!.addEventListener("change",e=>{const before=structuredClone(data);data.weekStart=weekOf((e.target as HTMLInputElement).value||data.weekStart);void save().catch(()=>{data=before;const active=document.querySelector<HTMLElement>(".pcc-page");if(active)refresh(active)});refresh(root)});
 root.addEventListener("submit",e=>{e.preventDefault();if(saving)return;const form=e.target as HTMLFormElement;if(!form.reportValidity())return;if(supabase && cloudStatus!=="Shared database synced"){showToast("Shared database is not connected. No changes were made.","error");return}const before=structuredClone(data);const f=new FormData(form);const action=form.dataset.action;const id=crypto.randomUUID();
  if(action==="order"){const core=String(f.get("core"));const type=f.get("type") as "Standard"|"Extra";const quantity=qty(f.get("qty"));const unitPrice=price(f.get("price"));const c=data.cores.find(x=>x.core===core);if(!c||!(["Standard","Extra"] as string[]).includes(type)||quantity<1||!Number.isFinite(unitPrice)||unitPrice<0){showToast("Enter a valid core, order type, whole-number quantity and unit price.","error");return}if(!validPriceTier(type,c.standardPrice,unitPrice)||(type==="Standard"&&c.extraPrice>0&&unitPrice>=c.extraPrice)){showToast(type==="Extra"?`Extra core price must be higher than the standard price (${money(c.standardPrice)}).`:`Standard core price must remain below the extra price (${money(c.extraPrice)}).`,"error");return}data.orders.push({id,date:String(f.get("date")),week:weekOf(String(f.get("date"))),core,type,qty:quantity,price:unitPrice,ref:String(f.get("ref")||"")});if(type==="Standard"){c.standardPo+=quantity;c.standardPrice=unitPrice}else{c.extraPo+=quantity;c.extraPrice=unitPrice}}
  if(action==="receipt"){const core=String(f.get("core"));const quantity=qty(f.get("qty"));const poType=f.get("poType") as "Standard"|"Extra"|"Opening";const c=data.cores.find(x=>x.core===core)!;if(!data.cores.some(x=>x.core===core)||!(["Standard","Extra","Opening"] as string[]).includes(poType)||quantity<1){showToast("Enter a valid core, receipt type and whole-number quantity.","error");return}if(quantity>0 && data.cores.some(x=>x.core===core)){if(poType!=="Opening"){const open=poType==="Standard"?c.standardPo:c.extraPo;if(!canReceiveQuantity(quantity,open)){showToast(`Receipt exceeds open ${poType} PO quantity for core ${core} (${open} remaining).`,"error");return}if(poType==="Standard")c.standardPo-=quantity;else c.extraPo-=quantity}c.stock+=quantity;data.receipts.push({id,date:String(f.get("date")),week:weekOf(String(f.get("date"))),core,qty:quantity,priceType:poType,price:0,note:String(f.get("note")||f.get("ref")||"")})}}
  if(action==="dispatch"){const core=String(f.get("core"));const quantity=qty(f.get("qty"));const c=data.cores.find(x=>x.core===core)!;if(!data.cores.some(x=>x.core===core)||!(["Standard","Extra"] as string[]).includes(String(f.get("priceType")))||quantity<1){showToast("Select a valid core number","error");return}if(!canDispatchQuantity(quantity,c.stock)){showToast("Dispatch quantity exceeds available stock","error");return}if(quantity>0){const priceType=f.get("priceType") as "Standard"|"Extra";data.dispatches.push({id,date:String(f.get("date")),week:weekOf(String(f.get("date"))),core,qty:quantity,priceType,price:priceType==="Standard"?c.standardPrice:c.extraPrice,note:String(f.get("note")||f.get("ref")||"")});c.stock-=quantity}}
  if(action==="saveCore"){const c=data.cores.find(x=>x.core===String(f.get("core")))!;c.weekly=qty(f.get("weekly"));c.plannedExtra=qty(f.get("plannedExtra"));c.standardPrice=price(f.get("standardPrice"));c.extraPrice=price(f.get("extraPrice"));c.stock=qty(f.get("stock"));c.standardPo=qty(f.get("standardPo"));c.extraPo=qty(f.get("extraPo"))}
  saving=true;const submitButton=form.querySelector<HTMLButtonElement>('button[type="submit"],button:not([type])');if(submitButton){submitButton.disabled=true;submitButton.textContent="Saving…"}
  void save().then(()=>showToast("PCC France updated","success")).catch(()=>{data=before}).finally(()=>{saving=false;const active=document.querySelector<HTMLElement>(".pcc-page");if(active)refresh(active)})
 });
 return root
}
function refresh(root:HTMLElement){const fresh=renderContent();root.replaceWith(fresh)}
function overview(){const rows=data.cores.map(c=>{const s=stats(c);return `<tr><td><b>${c.core}</b></td><td>${c.stock}</td><td>${c.standardPo}</td><td>${c.extraPo}</td><td>${c.weekly}</td><td>${c.plannedExtra}</td><td>${s.shipped} / ${s.target}</td><td><div class="pcc-progress"><i style="width:${Math.max(0,Math.min(100,s.progress))}%" role="progressbar" aria-valuenow="${Math.round(s.progress)}" aria-valuemin="0" aria-valuemax="100"></i></div><small>${Math.round(s.progress)}%</small></td><td>${s.make}</td><td>${money(c.standardPrice)} / ${money(c.extraPrice)}</td></tr>`}).join("");const totalStock=data.cores.reduce((s,c)=>s+c.stock,0),totalPo=data.cores.reduce((s,c)=>s+c.standardPo+c.extraPo,0),due=data.cores.reduce((s,c)=>s+c.weekly+c.plannedExtra,0),shipped=data.dispatches.filter(x=>x.week===weekOf(data.weekStart)).reduce((s,x)=>s+x.qty,0);return `<div class="pcc-kpis"><div><small>Physical stock</small><strong>${totalStock}</strong></div><div><small>On purchase order</small><strong>${totalPo}</strong></div><div><small>This week's requirement</small><strong>${due}</strong></div><div><small>Dispatched this week</small><strong>${shipped}</strong></div></div><div class="pcc-card"><h2>Weekly core position</h2><div class="pcc-table-wrap"><table><thead><tr><th>Core</th><th>Stock</th><th>Standard PO left</th><th>Extra PO left</th><th>Weekly req.</th><th>Planned extras</th><th>Dispatched / target</th><th>Progress</th><th>Make recommendation</th><th>Price Std / Extra</th></tr></thead><tbody>${rows}</tbody></table></div><p class="pcc-note">Make recommendation covers the remaining requirement this week plus next week's standard requirement, less physical stock and open PO quantities. Confirm lead times and capacity before scheduling production.</p></div>`}
function orders(){return `<div class="pcc-grid"><form class="pcc-card pcc-form" data-action="order"><h2>Add purchase order</h2>${field("PO date","date",new Date().toISOString().slice(0,10))}${selectCore()}<label>Order type<select name="type"><option>Standard</option><option>Extra</option></select></label>${field("Quantity","number","",'min="1" required')}${field("Unit price (£)","number","",'min="0" step="0.01" required')}${field("PO reference","text") }<button class="pcc-primary">Add order</button></form><div class="pcc-card"><h2>Open order quantities</h2>${data.cores.map(c=>`<div class="pcc-order-row"><b>Core ${c.core}</b><span>Standard: ${c.standardPo}</span><span>Extras: ${c.extraPo}</span></div>`).join("")}<h2 class="pcc-subhead">Order history</h2>${data.orders.slice().reverse().map(o=>`<div class="pcc-history-row"><span>${o.date} · ${o.core} · ${o.type} · ${o.qty} @ ${money(o.price)}</span><b>${money(o.qty*o.price)}</b></div>`).join("")||'<p class="pcc-muted">No orders entered yet.</p>'}</div></div>`}
function addCores(){return `<div class="pcc-grid"><form class="pcc-card pcc-form" data-action="receipt"><h2>Book cores into stock</h2>${field("Date received","date",new Date().toISOString().slice(0,10))}${selectCore()}<label>Received against<select name="poType"><option>Standard</option><option>Extra</option><option value="Opening">Opening stock / no PO</option></select></label>${field("Quantity received","number","",'min="1" required')}${field("Delivery note / reference","text")}<button class="pcc-primary">Book stock in</button></form><div class="pcc-card"><h2>Current stock</h2>${data.cores.map(c=>`<div class="pcc-order-row"><b>Core ${c.core}</b><strong>${c.stock} in stock</strong><span>${c.standardPo+c.extraPo} still on PO</span></div>`).join("")}</div></div>`}
function dispatch(){return `<div class="pcc-grid"><form class="pcc-card pcc-form" data-action="dispatch"><h2>Book weekly dispatch</h2>${field("Dispatch date","date",new Date().toISOString().slice(0,10))}${selectCore()}${field("Quantity dispatched","number","",'min="1" required')}<label>Sales price<select name="priceType"><option>Standard</option><option>Extra</option></select></label>${field("Dispatch note / reference","text")}<button class="pcc-primary">Book dispatch</button></form><div class="pcc-card"><h2>Dispatches this week</h2>${data.dispatches.filter(x=>x.week===weekOf(data.weekStart)).map(x=>`<div class="pcc-history-row"><span>${x.date} · Core ${x.core} · ${x.qty} · ${x.priceType}</span><b>${money(x.qty*x.price)}</b></div>`).join("")||'<p class="pcc-muted">No dispatches recorded for this week.</p>'}<div class="pcc-total">Weekly sales value <b>${money(data.dispatches.filter(x=>x.week===weekOf(data.weekStart)).reduce((s,x)=>s+x.qty*x.price,0))}</b></div></div></div>`}
function planning(){return `<div class="pcc-card"><h2>Production and extra sales plan</h2><p class="pcc-note">Set the weekly customer requirement and any additional cores you intend to sell. The recommendation targets one week of forward cover after this week's requirement.</p><div class="pcc-table-wrap"><table><thead><tr><th>Core</th><th>In stock</th><th>Open PO</th><th>Weekly requirement</th><th>Planned extra sales</th><th>Forward cover target</th><th>Suggested to make</th></tr></thead><tbody>${data.cores.map(c=>{const s=stats(c);return `<tr><td><b>${c.core}</b></td><td>${c.stock}</td><td>${s.po}</td><td>${c.weekly}</td><td>${c.plannedExtra}</td><td>${c.weekly*2+c.plannedExtra}</td><td class="${s.make?'pcc-alert':''}"><b>${s.make}</b></td></tr>`}).join("")}</tbody></table></div><p class="pcc-note">Suggested make quantity = max(0, remaining requirement this week + next week standard requirement − stock − open PO). It is a planning guide, not an automatic production order.</p></div>`}
function adjustments(){return `<div class="pcc-card"><h2>Core settings and stock adjustments</h2><p class="pcc-note">Edit all core values here. Stock and PO balances can be corrected directly; normal receipts, orders and dispatches should be entered in their own tabs to preserve the activity record.</p><div class="pcc-table-wrap"><table><thead><tr><th>Core</th><th>Physical stock</th><th>Standard PO</th><th>Extra PO</th><th>Weekly req.</th><th>Planned extras</th><th>Standard price (£)</th><th>Extra price (£)</th><th></th></tr></thead><tbody>${data.cores.map(c=>`<tr><td><b>${c.core}</b></td>${([ ["stock",c.stock],["standardPo",c.standardPo],["extraPo",c.extraPo],["weekly",c.weekly],["plannedExtra",c.plannedExtra],["standardPrice",c.standardPrice],["extraPrice",c.extraPrice] ] as [string,number][]).map(([k,v])=>`<td><input class="pcc-input" data-field="${k}" type="number" min="0" step="${k.toLowerCase().includes("price")?"0.01":"1"}" value="${v}" required></td>`).join("")}<td><button type="button" class="pcc-small" data-save-core="${c.core}">Save</button></td></tr>`).join("")}</tbody></table></div></div>`}
function field(label:string,type:string,value="",extra=""){const lower=label.toLowerCase();const name=type==="date"?"date":lower.includes("price")?"price":lower.includes("quantity")?"qty":lower.includes("reference")?"ref":"note";const required=type==="date"?"required":"";return `<label>${label}<input name="${name}" type="${type}" value="${value}" ${required} ${extra}></label>`}
function selectCore(){return `<label>Core number<select name="core">${data.cores.map(c=>`<option value="${c.core}">${c.core}</option>`).join("")}</select></label>`}
function renderLogin():HTMLElement {
 const content=document.createElement("section");content.className="pcc-page";
 content.innerHTML=`<div class="pcc-card" style="max-width:460px;margin:40px auto"><h1>PCC France sign in</h1><p class="pcc-note">Sign in with your authorised CIC Supabase account to access shared customer stock records.</p><form id="pcc-login" class="pcc-form"><label>Email address<input name="email" type="email" autocomplete="username" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button class="pcc-primary">Sign in</button><p class="pcc-sync-status" id="pcc-login-status"></p></form></div>`;
 const page=Layout("PCC France",content);
 content.querySelector<HTMLFormElement>("#pcc-login")!.addEventListener("submit",e=>{e.preventDefault();const form=e.currentTarget as HTMLFormElement;const button=form.querySelector<HTMLButtonElement>("button")!;const status=content.querySelector<HTMLElement>("#pcc-login-status")!;button.disabled=true;status.textContent="Signing in…";const values=new FormData(form);void supabase!.auth.signInWithPassword({email:String(values.get("email")),password:String(values.get("password"))}).then(result=>{if(result.error)throw result.error;cloudStatus="Signed in — connecting to shared database";page.replaceWith(renderPccFrance())}).catch(error=>{status.textContent=error instanceof Error?error.message:"Sign in failed";button.disabled=false})});
 return page;
}
export function renderPccFrance(){
 const page=Layout("PCC France",renderContent())
 if(supabase){
  void (async()=>{
   try{
    let session=null;
    try { const sessionResult=await supabase!.auth.getSession(); if(sessionResult.error) throw sessionResult.error; session=sessionResult.data.session }
    catch(sessionError) { console.warn("PCC France session expired or unavailable",sessionError) }
    if(!session){page.replaceWith(renderLogin());return}
    const {data:row,error}=await supabase!.from("pcc_france_state").select("data,updated_at").eq("id","main").maybeSingle()
    if(error) throw error
    if(row?.data){data=normalise(row.data);cloudVersion=row.updated_at||null;localStorage.setItem(KEY,JSON.stringify(data))}
    else {
     const seedVersion=new Date().toISOString();const {error:seedError}=await supabase!.from("pcc_france_state").upsert({id:"main",data,updated_at:seedVersion},{onConflict:"id"})
     if(seedError) throw seedError;cloudVersion=seedVersion
    }
    cloudStatus="Shared database synced"
   }catch(error){
    cloudStatus="Cloud sync unavailable — edits disabled"
    console.error("PCC France cloud connection failed",error)
    showToast("PCC France could not connect to the shared database. Check your sign-in and database setup.","error")
   }
   if(current()==="pccFrance") page.replaceWith(Layout("PCC France",renderContent()))
  })()
 } else {
  cloudStatus="Local browser storage only — configure Supabase for shared records"
 }
 return page
}
function normalise(value:unknown):Data{
 const raw=(value&&typeof value==="object"?value:{}) as Partial<Data>
 const sourceCores=Array.isArray(raw.cores)?raw.cores:[]
 const safeWhole=(value:unknown)=>{const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:0}
 const safePrice=(value:unknown)=>{const n=Number(value);return Number.isFinite(n)&&n>=0?Math.round(n*100)/100:0}
 const cores=defaults.cores.map(base=>{const found=(sourceCores.find(c=>String((c as Partial<Core>)?.core)===base.core)||{}) as Partial<Core>;return {core:base.core,stock:safeWhole(found.stock),standardPo:safeWhole(found.standardPo),extraPo:safeWhole(found.extraPo),weekly:safeWhole(found.weekly),standardPrice:safePrice(found.standardPrice),extraPrice:safePrice(found.extraPrice),plannedExtra:safeWhole(found.plannedExtra)}})
 const validCore=(core:unknown)=>cores.some(c=>c.core===String(core))
 const orders=(Array.isArray(raw.orders)?raw.orders:[]).filter(o=>o&&validCore(o.core)&&(["Standard","Extra"] as unknown[]).includes(o.type)&&safeWhole(o.qty)>0).map(o=>({...o,core:String(o.core),qty:safeWhole(o.qty),price:safePrice(o.price)}))
 const movements=(items:unknown)=>(Array.isArray(items)?items:[]).filter(m=>m&&validCore(m.core)&&safeWhole(m.qty)>0).map(m=>({...m,core:String(m.core),qty:safeWhole(m.qty),price:safePrice(m.price),week:weekOf(String(m.date||m.week||defaults.weekStart))})) as Movement[]
 return {weekStart:weekOf(String(raw.weekStart||defaults.weekStart)),cores,orders,dispatches:movements(raw.dispatches),receipts:movements(raw.receipts)}
}
