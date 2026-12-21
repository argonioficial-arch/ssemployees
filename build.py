import re, pathlib, sys
src = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')
api = pathlib.Path('app/ui/api.js').read_text().replace("'sx_ses'", "'sx_cli_ses'")
def sub(old, new):
    global src
    assert src.count(old) == 1, (old, src.count(old))
    src = src.replace(old, new)
# 1. Error: 'od' no existe y rompía los clics posteriores (cerrar ventanas, políticas)
src, n = re.subn(r"\n[ \t]*if\(od\)\{[^\n]*\}(?=\n)", "", src); assert n == 1
# 2. Aviso de pago a Supabase
sub("h('cmd','_cart');", "h('cmd','_cart');h('notify_url','https://czsxxznvhxkxapxlygyo.supabase.co/functions/v1/studio-paypal-ipn');")
# 3. Enlace de seguimiento
sub('<li><a href="index.html#contacto">Contacto</a></li>', '<li><a href="seguimiento.html">Mis pedidos</a></li><li><a href="index.html#contacto">Contacto</a></li>')
# 4. Precios desde Supabase (si falla, se quedan los del HTML)
sub("grid();render();resumen();\nconst io", """grid();render();resumen();
async function cargarCatalogo(){
  try{
    const r=await fetch('https://czsxxznvhxkxapxlygyo.supabase.co/rest/v1/studio_catalog?select=slug,price&active=eq.true',{headers:{apikey:'sb_publishable_tTVr7X63HKgMFGWKYtV_-A_H41-HlRg'}});
    if(!r.ok)return;const rows=await r.json();if(!rows.length)return;
    const p=new Map(rows.filter(x=>x.slug).map(x=>[x.slug,Number(x.price)]));
    for(let i=RADIOS.length-1;i>=0;i--){const x=RADIOS[i];p.has(x.id)?x.precio=p.get(x.id):RADIOS.splice(i,1)}
    for(let i=SERVICIOS.length-1;i>=0;i--){const s=SERVICIOS[i];
      if(!p.has(s.id)){SERVICIOS.splice(i,1);continue}
      s.base=p.get(s.id);
      s.extras=s.extras.filter(x=>p.has(s.id+'.'+x.id));s.extras.forEach(x=>x.p=p.get(s.id+'.'+x.id));
      p.has(s.id+'.mant')?s.mant.p=p.get(s.id+'.mant'):s.mant.off=true}
    grid();render();if(SERVICIOS.length)resumen();
    document.querySelectorAll('#mg .card').forEach((el,i)=>el.style.display=SERVICIOS[i].mant.off?'none':'');
    document.querySelectorAll('.rv:not(.on)').forEach(el=>io.observe(el));
  }catch(_){}
}
const io""")
sub("document.querySelectorAll('.rv').forEach(el=>io.observe(el));", "document.querySelectorAll('.rv').forEach(el=>io.observe(el));\ncargarCatalogo();")
sub("$('#omt').textContent=", "const off=!!s.mant.off;$('#om').closest('label').style.display=off?'none':'';if(off)$('#om').checked=false;\n  $('#omt').textContent=")
# El cálculo de 'm' debe leerse después de desmarcar un mantenimiento desactivado
sub("{s,ex,total}=calc(id),m=$('#om').checked;\n  const off", "{s,ex,total}=calc(id);\n  const off")
sub("if(off)$('#om').checked=false;\n", "if(off)$('#om').checked=false;\n  const m=$('#om').checked;\n")
pathlib.Path('web/tienda.html').write_text(src, encoding='utf-8')

page = """<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mis pedidos · Sintaxis Studio</title><meta name="robots" content="noindex">
<style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#101116;color:#fff;font:16px/1.6 system-ui,sans-serif}main{width:min(760px,100% - 32px);margin:32px auto}a{color:#76a8ff}
.card{background:#171922;border:1px solid #262a37;border-radius:18px;padding:20px;margin-bottom:16px;overflow-wrap:anywhere}input{width:100%;margin:4px 0 12px;padding:11px;border-radius:10px;border:1px solid #262a37;background:#0d0e13;color:#fff;font:inherit}
button{font:inherit;padding:10px 18px;border-radius:99px;border:1px solid #262a37;background:#222637;color:#fff;cursor:pointer;margin:0 6px 6px 0}.p{background:#76a8ff;color:#101116}.mut{color:#9aa3b8}.tag{border:1px solid #76a8ff;border-radius:99px;padding:2px 10px;font-size:13px;display:inline-block}
.steps{display:flex;gap:4px;margin:12px 0}.steps i{flex:1;height:6px;border-radius:9px;background:#262a37}.steps i.on{background:#76a8ff}table{width:100%;border-collapse:collapse}td{padding:6px 0;border-bottom:1px solid #262a37}td+td{text-align:right;white-space:nowrap;padding-left:12px}</style></head>
<body><main><p><a href="tienda.html">← Volver a la tienda</a></p><h1>Mis pedidos</h1><div id="root"></div><p class="mut">¿Dudas? hola@sintaxis.studio</p></main>
<script>
""" + api + """
const root=document.querySelector('#root');
function login(msg=''){
  root.innerHTML=h`<form class="card" id="f"><p>Entra para ver el estado de tus pedidos.</p><label>Email<input name="email" type="email" required autocomplete="username"></label><label>Contraseña<input name="pass" type="password" minlength="8" required autocomplete="current-password"></label><button class="p">Entrar</button><button type="button" id="su">Crear cuenta</button><p role="status">${msg}</p></form>`;
  const f=document.querySelector('#f');
  const run=async fn=>{const d=new FormData(f);try{await fn(d.get('email'),d.get('pass'));api.session?show():login('Revisa tu correo para confirmar la cuenta y luego entra.')}catch(e){f.querySelector('[role=status]').textContent=e.message}};
  f.onsubmit=e=>{e.preventDefault();run(api.login)};
  document.querySelector('#su').onclick=()=>f.reportValidity()&&run(api.signup);
}
async function show(){
  root.innerHTML=h`<p>Cargando…</p>`;
  const out=h`<button id="out">Cerrar sesión</button>`;
  try{
    // Se filtra por la ficha propia (así un miembro del equipo tampoco ve aquí pedidos ajenos).
    const mine=await api.list('studio_clients','select=id&order=id&auth_user_id=eq.'+api.session.user.id);
    let html;
    if(!mine.length) html=h`<div class="card"><p>Tu cuenta (${api.session.user.email}) todavía no está vinculada a ningún cliente. Escríbenos con ese email y la activaremos.</p></div>`;
    else{
      const orders=await api.list('studio_orders','select=*&status=neq.draft&order=number.desc&client_id=in.('+mine.map(c=>c.id)+')');
      const cards=[];
      for(const o of orders){
        const [lines,ups]=await Promise.all([api.list('studio_order_lines','select=*&order=id&order_id=eq.'+o.id),api.list('studio_order_updates','select=*&visible_to_client=eq.true&order=created_at.desc&order_id=eq.'+o.id)]);
        const step=['quote','accepted','in_progress','review','delivered'].indexOf(o.status);
        const base=subtotal(lines);
        cards.push(h`<div class="card"><span class="tag">${ESTADOS[o.status]}</span><h2>#${o.number} · ${o.title}</h2>
          ${step<0?'':h`<div class="steps" aria-hidden="true">${[0,1,2,3,4].map(i=>h`<i class="${i<=step?'on':''}"></i>`)}</div>`}
          <p class="mut">Pago: ${PAGOS[o.payment_status]} · Entrega prevista: ${fecha(o.due_date)}</p>
          <table>${lines.map(l=>h`<tr><td>${l.quantity} × ${l.description}</td><td>${eur(l.quantity*l.unit_price)}</td></tr>`)}</table>
          <p><b>Total${Number(o.tax_rate)?' (IVA incluido)':''}: ${eur(conIva(base,o.tax_rate))}</b></p>
          ${ups.map(u=>h`<p><span class="mut">${fecha(u.created_at)}</span><br>${u.message}</p>`)}</div>`);
      }
      html=cards.length?h`${cards}`:h`<div class="card">Todavía no tienes pedidos.</div>`;
    }
    root.innerHTML=h`${html}${out}`;
  }catch(e){root.innerHTML=h`<div class="card">No se han podido cargar los pedidos: ${e.message}</div>${out}`}
  document.querySelector('#out').onclick=async()=>{await api.logout();login()};
}
api.session?show():login();
</script></body></html>
"""
pathlib.Path('web/seguimiento.html').write_text(page, encoding='utf-8')
