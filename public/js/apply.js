(() => {
  const form = document.getElementById("apply");
  const sections = Array.from(form.querySelectorAll("fieldset"));
  const titles = ["Tu identidad","Tu juego","Para el staff"];
  const notes = ["Estos datos aparecen en tu ficha pública cuando se aprueba.","Los equipos usan esta información para buscar jugadores.","Solo el staff puede leer estas respuestas y verificar el pago."];
  const el = id=>document.getElementById(id);
  let step = 0, sending = false;
  const receiptText = state => ({sent:"El comprobante llegó al staff y está en revisión.",pending:"Recibimos el archivo. El envío al canal está pendiente.",sending:"El bot está enviando el comprobante.",retry:"Archivo recibido. El bot reintentará la entrega.",config:"Archivo recibido. El staff tiene que revisar el canal de destino."}[state] || "Todavía no subiste un comprobante.");
  // Progreso de las 7 etapas, calculado a partir de lo que el servidor confirma (nada se da por hecho).
  function renderFlow(user,app){
    const paid=!!(app&&app.paid),rec=!!(app&&app.receipt),sent=rec||paid||!!(app&&["submitted","verified","rejected"].includes(app.paymentState));
    const joined=!!(app&&(app.access==="joined"||app.inviteState==="joined")),ok=!!(app&&app.status==="approved"&&paid);
    const done=[!!user,!!app,!!app&&sent,!!app&&sent,joined,ok||!!(app&&app.status==="rejected"),ok];
    const cur=done.findIndex(x=>!x);
    Array.from(el("flow").children).forEach((li,i)=>{li.className=(done[i]?"done ":"")+(i===cur?"current":"")+(i===5&&app&&app.status==="rejected"?" bad":"");if(i===cur)li.setAttribute("aria-current","step");else li.removeAttribute("aria-current");});
  }
  // Estados separados: postulación, pago, Discord y habilitación competitiva no se mezclan en uno solo.
  function renderChips(app,hasInvite){
    const joined=app.access==="joined"||app.inviteState==="joined",chip=(k,t,c)=>`<li class="${c||""}"><small>${k}</small>${t}</li>`;
    const app_={approved:"Aprobada",pending:"Pendiente de revisión",rejected:"Rechazada"}[app.status]||"Pendiente de revisión";
    const pay=app.paid?"Pago verificado":app.paymentState==="rejected"?"Comprobante rechazado":app.receipt==="sent"?"Comprobante en revisión":app.receipt?"Comprobante enviado (entrega al staff en curso)":"Pago pendiente: falta el comprobante";
    const dis=joined?"Ingreso confirmado":hasInvite?"Invitación disponible · ingreso pendiente":"Discord vinculado · ingreso pendiente";
    el("chips").innerHTML=chip("Postulación",app_,app.status==="approved"?"ok":app.status==="rejected"?"bad":"")+chip("Pago",pay,app.paid?"ok":app.paymentState==="rejected"?"bad":"")+chip("Discord",dis,joined?"ok":"")+chip("Habilitación competitiva",app.status==="approved"&&app.paid?"Habilitado":"Pendiente",app.status==="approved"&&app.paid?"ok":"");
  }
  async function goDiscord(btn,note){
    btn.disabled=true;note.textContent="";
    try{
      let url=window.__inviteUrl;
      if(!url){
        const res=await fetch("/api/recruitment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"reinvite"})});
        const data=await res.json();if(!res.ok)throw new Error(data.error);
        if(data.state==="joined")url="https://discord.com/channels/1550607388267122788";
        else if(data.invite){url=data.invite;window.__inviteUrl=url;el("myInvite").href=url;el("myInvite").hidden=false;}
        else{note.textContent=data.message||"Tu invitación se está preparando. Probá de nuevo en unos segundos.";return;}
      }
      if(!window.open(url,"_blank","noopener,noreferrer"))note.innerHTML='Tu navegador bloqueó la ventana: <a href="'+url.replace(/"/g,"")+'" target="_blank" rel="noopener noreferrer">abrí el Discord acá</a>.';
    }catch(err){note.textContent=err.message;}finally{btn.disabled=false;}
  }
  el("discordGo").addEventListener("click",()=>goDiscord(el("discordGo"),el("inviteNote")));
  el("finalDiscord").addEventListener("click",()=>goDiscord(el("finalDiscord"),el("finalNote")));
  el("finalStatus").addEventListener("click",()=>{el("finalScreen").hidden=true;el("myApplication").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});});
  // Arrastrar y soltar + vista previa del comprobante
  const proof=el("proofPreview"),input=el("laterFile");
  function preview(){
    const f=input.files[0];proof.hidden=!f;proof.textContent="";if(!f)return;
    if(f.type.startsWith("image/")){const img=new Image();img.alt="Vista previa del comprobante";img.src=URL.createObjectURL(f);img.onload=()=>URL.revokeObjectURL(img.src);proof.append(img);}
    const cap=document.createElement("span");cap.textContent=f.name+" · "+Math.max(1,Math.round(f.size/1024))+" KB";proof.append(cap);
  }
  input.addEventListener("change",preview);
  ["dragenter","dragover"].forEach(t=>el("drop").addEventListener(t,e=>{e.preventDefault();el("drop").classList.add("over");}));
  ["dragleave","drop"].forEach(t=>el("drop").addEventListener(t,e=>{e.preventDefault();el("drop").classList.remove("over");}));
  el("drop").addEventListener("drop",e=>{const f=e.dataTransfer&&e.dataTransfer.files[0];if(f){const dt=new DataTransfer();dt.items.add(f);input.files=dt.files;preview();}});
  async function refresh(){
    const response=await fetch("/api/recruitment?identity=1",{cache:"no-store"});
    if(!response.ok)throw new Error("Recargá la página para verificar tu Discord.");
    const {user,application,invite,payment}=await response.json();window.__invite=application;window.__inviteUrl=invite||null;window.__payment=payment||null;
    renderFlow(user,application);
    if(!user)return;
    el("connect").hidden=true;form.hidden=!!application;el("myApplication").hidden=!application;
    form.elements.discord.value=user.username;
    if(!application)return;
    el("success").hidden=true;
    el("myStatus").textContent={approved:"Postulación aprobada",pending:"Pendiente de aprobación",rejected:"Postulación rechazada"}[application.status];
    el("myRiot").textContent=application.riot;
    el("myNotice").textContent=application.access==="joined"?"Jugador incorporado al servidor.":application.paid?"Pago verificado.":application.status==="pending"?"Tu solicitud está en revisión. Mientras tanto ya podés pagar, subir tu comprobante y entrar al Discord.":application.status==="rejected"?"Postulación rechazada.":application.paymentState==="rejected"?"El staff rechazó el comprobante. Podés enviar otro.":receiptText(application.receipt);
    const joined=application.access==="joined"||application.inviteState==="joined";
    el("inviteNote").textContent=joined||invite||application.status==="rejected"?"":(application.inviteNote?application.inviteNote+". ":"")+"Si todavía no entraste al servidor, pedí una invitación nueva: no necesitás haber pagado.";
    el("reinvite").hidden=joined||!application.canReinvite;
    el("myInvite").hidden=!invite;
    if(invite)el("myInvite").href=invite;
    el("paymentUpload").dataset.id=application.id;
    el("paymentUpload").hidden=application.paid || application.status==="rejected";
    const pay=window.__payment;el("payAmount").textContent=pay?"Importe de inscripción vigente: "+new Intl.NumberFormat("es-AR").format(pay.amount)+" "+pay.currency+".":"";
    renderChips(application,!!invite);el("discordGo").hidden=application.status==="rejected";
    el("discordGo").textContent=joined?"Abrir el Discord de ONYX":"Ingresar al Discord oficial";
  }
  if(new URLSearchParams(location.search).has("discord"))el("connectNote").textContent="No pudimos conectar Discord. Volvé a intentar.";
  refresh().catch(err=>el("connectNote").textContent=err.message);
  async function encodeReceipt(file){
    if(!file)return null;
    const read=blob=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(new Error("No pudimos leer el archivo."));r.readAsDataURL(blob);});
    if(file.type==="application/pdf" || /\.pdf$/i.test(file.name)){
      if(file.size>650*1024)throw new Error("El PDF supera los 650 KB. Subí una captura o un PDF más chico.");
      return read(new Blob([file],{type:"application/pdf"}));
    }
    if(!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size>12*1024*1024)throw new Error("Elegí una imagen JPG, PNG o WEBP de hasta 12 MB.");
    if(file.size<=650*1024)return read(file);
    const img=new Image(),url=URL.createObjectURL(file);
    try{
      img.src=url;await img.decode();
      const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");
      for(const width of [2200,1800,1400,1000]){
        const scale=Math.min(1,width/Math.max(img.width,img.height));
        canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
        ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const data=canvas.toDataURL("image/jpeg",.86);if(data.length<890000)return data;
      }
      throw new Error("La imagen sigue siendo muy pesada. Recortá el comprobante y probá de nuevo.");
    }finally{URL.revokeObjectURL(url);}
  }
  el("reinvite").addEventListener("click",async()=>{
    const btn=el("reinvite");btn.disabled=true;el("inviteNote").textContent="Generando tu invitación…";
    try{
      const res=await fetch("/api/recruitment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"reinvite"})});
      const data=await res.json();if(!res.ok)throw new Error(data.error);
      el("inviteNote").textContent=data.invite?"Listo: abrí tu invitación.":data.message||"";
      if(data.invite){el("myInvite").href=data.invite;el("myInvite").hidden=false;}
      else await refresh();
    }catch(err){el("inviteNote").textContent=err.message;}finally{btn.disabled=false;}
  });
  el("paymentUpload").addEventListener("submit",async e=>{
    e.preventDefault();const btn=e.currentTarget.querySelector("button");if(btn.disabled)return;
    btn.disabled=true;el("payStatus").textContent="Enviando…";
    try{
      const receipt=await encodeReceipt(el("laterFile").files[0]);
      const res=await fetch("/api/recruitment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"receipt",method:el("paidVia").value,id:el("paymentUpload").dataset.id,receipt})});
      const data=await res.json();if(!res.ok)throw new Error(data.error);
      el("payStatus").textContent=receiptText(data.receiptState);el("laterFile").value="";preview();await refresh();
      // la animación y la pantalla final aparecen únicamente cuando el servidor confirmó que el comprobante quedó guardado
      if(data.ok){const c=window.__payment&&window.__payment.contact;if(c&&/^https:\/\//.test(c)){el("finalStaff").href=c;el("finalStaff").hidden=false;}el("finalScreen").hidden=false;el("finalScreen").querySelector("h2").focus();}
    }catch(err){el("payStatus").textContent=err.message;}finally{btn.disabled=false;}
  });
  function render() {
    sections.forEach((section,i)=>{section.hidden = section.disabled = i!==step;});
    el("count").textContent = "Paso "+(step+1)+" de 3";
    el("stageTitle").textContent=titles[step]; el("intro").textContent=notes[step];
    form.querySelectorAll(".steps li").forEach((li,i)=>li.classList.toggle("done",i<=step));
    el("prev").hidden = step===0; el("next").textContent=step===2?"Enviar postulación":"Continuar →";
    el("error").textContent=""; el("stageTitle").focus();
  }
  el("prev").addEventListener("click",()=>{if (!sending && step>0) {step--;render();}});
  form.addEventListener("submit",async e=>{
    e.preventDefault(); if (sending || !form.reportValidity()) return;
    if (step<2) {step++;render();return;}
    const answers = Object.fromEntries(Array.from(form.querySelectorAll("[name]"),field=>[field.name,field.value.trim()]));
    answers.pago="No";
    sending=true; el("prev").disabled=el("next").disabled=true; el("next").textContent="Enviando…"; el("error").textContent="";
    try {
      const receipt=null;
      const res=await fetch("/api/recruitment",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"apply",answers,receipt})});
      const data=await res.json().catch(()=>({}));
      if (!res.ok || data.status!=="pending") throw new Error(data.error || "No pudimos confirmar la recepción. Revisá tu conexión y volvé a intentar.");
      form.hidden=true; el("success").hidden=false; el("success").querySelector("h2").focus(); await refresh().catch(()=>{});
    } catch(err) { el("error").textContent=err.message; }
    finally { sending=false; el("prev").disabled=el("next").disabled=false; el("next").textContent="Enviar postulación"; }
  });
  el("share").addEventListener("click",async()=>{
    const url=new URL("postular.html",location.href).href;
    try {await navigator.clipboard.writeText(url);el("copyStatus").textContent="Enlace copiado.";}
    catch {el("copyStatus").textContent=url;}
  });
})();
