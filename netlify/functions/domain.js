export function assert(ok,message){if(!ok)throw Object.assign(new Error(message),{status:400})}
export function money(n){return new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(n/100)}
export function quote(lines,products,now=Date.now()){
 assert(Array.isArray(lines)&&lines.length>0&&lines.length<=50,'Carrito inválido');
 const seen=new Set();return lines.map(({id,qty})=>{assert(typeof id==='string'&&/^[\w-]{1,100}$/.test(id)&&!seen.has(id),'Producto duplicado o inválido');seen.add(id);assert(Number.isInteger(qty)&&qty>0&&qty<=100,'Cantidad inválida');const p=products[id];assert(p&&p.active,'Producto no disponible');assert(!p.trackStock||p.stock>=qty,'Stock insuficiente: '+p.name);const price=p.promoPrice>0&&p.promoPrice<p.price&&now>=p.promoStart&&now<p.promoEnd?p.promoPrice:p.price;assert(Number.isSafeInteger(price)&&price>0,'Precio inválido');return {id,qty,name:p.name,price,total:price*qty};});
}
export function message(o){return ['Hola, El Spa de tu Hogar. Quiero realizar el siguiente pedido:',`PEDIDO #${o.id}`,`Cliente: ${o.name}`,`Teléfono: ${o.phone}`,...o.lines.map(l=>`${l.name} × ${l.qty} — ${money(l.total)}`),`Subtotal: ${money(o.subtotal||0)}`,`Envío: ${money(o.shipping||0)}`,`TOTAL: ${money(o.total)}`,`Entrega: ${o.address}`,`Horario: ${o.slotLabel}`,`Pago: ${o.payment}`,`Observaciones: ${o.notes||'Sin observaciones'}`,'¡Muchas gracias!'].join('\n')}
export function points(total, rule, units = 0) {
  if (total < (rule.minimum || 0)) return 0;
  const earned = Math.floor(total / (rule.step || 100000)) * (rule.amount || 0) + units * (rule.perUnit || 0);
  return rule.maximum ? Math.min(earned, rule.maximum) : earned;
}
