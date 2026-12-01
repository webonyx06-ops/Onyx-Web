import {queue} from "./community-sync.mjs";
import { enqueue } from "./recruit-delivery.mjs";
import { createHash } from "node:crypto";
import { admin } from "./admin.mjs";
import { fields, profile } from "./survey-fields.mjs";
import { splitRiot } from "./valstats.mjs";

export const baseValue = 1500;
export const validId = id => typeof id === "string" && /^(?:\d{15,22}|web_[a-f0-9]{32})$/.test(id);
const norm = value => String(value || "").normalize("NFKC").trim().toLowerCase();
const digest = text => createHash("sha256").update(norm(text)).digest("hex").slice(0,32);
const fail = (status,message) => { throw Object.assign(new Error(message),{status}); };

export function readAnswers(input) {
  const row = {};
  for (const [key,label] of [["discord","Discord"],...fields]) {
    const value = input?.[key] ?? "";
    if (typeof value !== "string" || value.length > (key==="motivo"?600:220)) fail(400,"Revisá el campo "+label+".");
    row[key] = value.trim();
    if (!row[key] && !["dudas","sugerencias"].includes(key)) fail(400,"Completá el campo "+label+".");
  }
  const id = splitRiot(row.riot);
  if (!id || /[\r\n]/.test(row.riot)) fail(400,"Escribí tu Riot ID como Nombre#TAG.");
  row.riot = id.name.trim()+"#"+id.tag;
  if (![row.capitan,row.pago].every(x=>["si","sí","no"].includes(norm(x)))) fail(400,"Elegí Sí o No para capitanía y pago.");
  return row;
}

export async function submitApplication(db, row, discordId, {source=discordId?"discord":"web",receipt=null}={}) {
  const id = discordId || "web_"+digest(row.riot);
  const ref = db.doc("recruits/"+id);
  await db.runTransaction(async tx=>{
    const previous = (await tx.get(ref)).data();
    if (previous?.status === "approved") fail(409,"La ficha ya fue aprobada. Pedile al staff cualquier cambio.");
    // Un formulario anónimo nunca puede editar la solicitud de otra persona.
    if (previous && source==="web") fail(409,"Ya recibimos una solicitud para ese Riot ID. Contactá al staff para corregirla.");
    const priorInvite=discordId && (await tx.get(db.doc("recruitjobs/invite_"+id))).exists;
    const full={...row,...(discordId?{discordId}:{}),pid:previous?.pid,status:"pending"};
    const applicant=await readApplicant(tx,db,full);
    if(discordId && !priorInvite) enqueue(tx,db,"invite",id,discordId);
    const now = Date.now();
    if(receipt)fail(409,"Esperá la aceptación de tu solicitud.");
    const pid=writeApplicant(tx,db,id,full,applicant);
    tx.set(ref,{...row,feeCurrency:"ARS",feeAmount:3000,...(discordId?{discordId}:{}),...(pid?{pid}:{}),...(receipt?{receiptState:"pending",receiptCount:1}:{}),status:"pending",source,updated:now,created:previous?.created || now},{merge:true});
  });
  return id;
}

// Todo postulado figura como jugador libre en la web con los datos de su encuesta, haya pagado o no.
// Queda marcado competitive:false (no se puede fichar) hasta que la solicitud esté aprobada Y el pago verificado.
const ROLES=["Duelista","Iniciador","Controlador","Centinela","Flex","Suplente"];
export async function readApplicant(tx,db,row) {
  const pid=row.pid || "p_"+digest(row.riot);
  const player=(await tx.get(db.doc("players/"+pid))).data() || null;
  const dup=player?false:(await tx.get(db.collection("players").where("ign","==",row.riot))).docs.length>0;
  return {pid,player,dup};
}
export function writeApplicant(tx,db,id,row,{pid,player,dup}) {
  const riot=splitRiot(row.riot); if(!riot)return null;
  if(player){
    if(player.recruitId!==id)return null; // ficha de otra persona o anterior al sistema: no se toca
    tx.update(db.doc("players/"+pid),{recruitment:profile(row),...(player.team?{}:{marketEligible:row.status!=="rejected"})});
  } else {
    if(dup)return null;
    tx.set(db.doc("players/"+pid),{name:riot.name,ign:row.riot,joinedAt:Date.now(),team:null,rank:row.rango,role:ROLES.find(v=>norm(v)===norm(row.principal))||"Flex",value:baseValue,clause:0,recruitment:profile(row),discord:row.discordId||row.discord||null,recruitId:id,competitive:false,marketEligible:true});
  }
  tx.set(db.doc("pubqueue/main"),{paths:admin.firestore.FieldValue.arrayUnion("players/"+pid),at:Date.now()},{merge:true});
  return pid;
}
// Publica como jugadores libres a los postulados anteriores (no rechazados) que todavía no tienen ficha. Idempotente.
export async function backfillApplicants(db) {
  const list=await db.collection("recruits").get(), out={created:[],skipped:0,rejected:0,total:list.docs.length};
  for(const d of list.docs){
    const r=d.data();
    if(r.status==="rejected"){out.rejected++;continue;}
    if(!r.riot||!splitRiot(r.riot)){out.skipped++;continue;}
    const pid=await db.runTransaction(async tx=>{
      const row=(await tx.get(d.ref)).data(); if(!row||row.status==="rejected")return null;
      const st=await readApplicant(tx,db,row), had=!!st.player;
      const got=writeApplicant(tx,db,d.id,row,st);
      if(got && !row.pid)tx.update(d.ref,{pid:got});
      return got && !had?got:null;
    });
    if(pid)out.created.push(pid);else out.skipped++;
  }
  return out;
}

// Habilitación competitiva: solo cuando la solicitud está APROBADA y el pago VERIFICADO (dos procesos separados, en cualquier orden).
async function activatePlayer(tx,db,id,row,recipient,players,player) {
  const riot=splitRiot(row.riot),pid=row.pid || "p_"+digest(row.riot);
  if(players.docs.some(d=>d.id!==pid && (norm(d.data().ign)===norm(row.riot)||d.data().discord===recipient)))fail(409,"Ya existe una ficha con esa identidad.");
  if(player && row.pid!==pid)fail(409,"Ya existe ese jugador.");
  if(!player)tx.set(db.doc("players/"+pid),{name:riot.name,ign:row.riot,joinedAt:Date.now(),team:null,rank:row.rango,role:["Duelista","Iniciador","Controlador","Centinela","Flex","Suplente"].find(v=>norm(v)===norm(row.principal))||"Flex",value:baseValue,clause:0,recruitment:profile(row),discord:recipient,recruitId:id,competitive:true});
  else tx.update(db.doc("players/"+pid),{recruitId:id,discord:recipient,marketEligible:true,competitive:true});
  if(!player?.team)queue(tx,db,"free_"+pid,"free",{rid:id,pid,version:player?.marketVersion||0});
  tx.set(db.doc("pubqueue/main"),{paths:admin.firestore.FieldValue.arrayUnion("players/"+pid),at:Date.now()},{merge:true});
  return pid;
}

export async function decideApplication(db,id,action,staff) {
  if (!validId(id)) fail(400,"Solicitud inválida.");
  const ref = db.doc("recruits/"+id);
  return db.runTransaction(async tx=>{
    const row = (await tx.get(ref)).data();
    if (!row) fail(404,"La solicitud ya no existe.");
    if(action==="verify" || action==="denyReceipt"){
      if(!staff.staff)fail(409,"Solo staff.");
      if(row.status==="rejected")fail(409,"La solicitud fue rechazada.");
      if(row.paid && action==="verify")return row.pid || "p_"+digest(row.riot);
      const job=(await tx.get(db.doc("recruitjobs/receipt_"+id))).data();
      if(row.paid || row.receiptState!=="sent" || !job?.hash || job.hash!==staff.receiptHash || row.paymentState==="rejected")fail(409,"Recargá el comprobante vigente antes de decidir.");
      const history=db.collection("paymenthistory").doc();
      if(action==="denyReceipt"){
        tx.update(ref,{paid:false,paymentState:"rejected"});
        tx.set(history,{id,hash:job.hash,method:row.method||null,decision:"rejected",by:staff.uid,at:Date.now()});return null;
      }
      const recipient=row.discordId || (/^\d+$/.test(id)?id:null);
      if(!recipient)fail(409,"Vinculá el Discord antes de verificar.");
      const pid=row.pid || "p_"+digest(row.riot), approved=row.status==="approved";
      const player=(await tx.get(db.doc("players/"+pid))).data();
      const hasInvite=(await tx.get(db.doc("recruitjobs/invite_"+id))).exists;
      const players=approved?await tx.get(db.collection("players")):null;
      tx.set(history,{id,hash:job.hash,method:row.method||null,decision:"verified",by:staff.uid,at:Date.now()});
      // El pago verificado habilita el rol "Pago Verificado"; la ficha pública y el mercado esperan además la aprobación.
      if(approved)await activatePlayer(tx,db,id,row,recipient,players,player);
      tx.update(ref,{...(approved?{pid}:{}),paid:true,flowVersion:2,paymentState:"verified",verifiedBy:staff.u,verifiedAt:Date.now()});
      if(!hasInvite)enqueue(tx,db,"invite",id,recipient);
      queue(tx,db,"roles_"+pid,"roles",{rid:id,pid});
      return pid;
    }
    if (row.status === "approved" && action === "approve") return row.pid || null;
    if (row.status && row.status!=="pending") fail(409,"Otro administrador ya resolvió la solicitud.");
    const review = {reviewedAt:Date.now(),reviewedBy:staff.uid};
    if (action==="reject") {
      tx.update(ref,{...review,status:"rejected"});
      if(row.pid){const pl=(await tx.get(db.doc("players/"+row.pid))).data(); if(pl && pl.recruitId===id && !pl.team)tx.update(db.doc("players/"+row.pid),{marketEligible:false});}
      return null;
    }
    const riot = splitRiot(row.riot);
    if (!riot) fail(400,"El Riot ID de la solicitud necesita una corrección.");
    const pid = "p_"+digest(row.riot), players = await tx.get(db.collection("players"));
    if (players.docs.filter(d=>d.data().recruitId!==id).some(d=>d.id===pid || norm(d.data().ign)===norm(row.riot) ||
      (d.data().recruitment?.discord && norm(d.data().recruitment.discord).replace(/^@/,"")===norm(row.discord).replace(/^@/,"")) ||
      (d.data().discord && [norm(id),norm(row.discord).replace(/^@/,"")].includes(norm(d.data().discord).replace(/^@/,""))))) fail(409,"Ya existe un jugador con esa identidad. Revisá su ficha en Jugadores.");
    let pidOut=null;
    if(row.paid){
      const recipient=row.discordId || (/^\d+$/.test(id)?id:null);
      if(!recipient)fail(409,"Vinculá el Discord antes de aprobar.");
      const player=(await tx.get(db.doc("players/"+pid))).data();
      pidOut=await activatePlayer(tx,db,id,row,recipient,players,player);
      queue(tx,db,"roles_"+pid,"roles",{rid:id,pid});
    }
    tx.update(ref,{...review,status:"approved",flowVersion:2,paymentState:row.paymentState||"pending",...(pidOut?{pid:pidOut}:{})});
    tx.set(db.collection("audit").doc(),{at:Date.now(),uid:staff.uid,u:staff.u,role:staff.role,txt:"Aceptó la postulación de "+row.riot});
    return pidOut;
  });
}
