/* Conceptual axonometric substation: editable SVG, no live telemetry or switching state. */
(function(root){
  "use strict";
  const tr=(hu,en)=>root.GFI18n?.language==="en"?en:hu;
  const P=(x,y,z=0)=>[245+.96*x-.82*y,102+.43*x+.43*y-z];
  const xy=p=>p.map(v=>v.toFixed(1)).join(",");
  const poly=(ps,fill,stroke="#55646f",sw=.8)=>'<polygon points="'+ps.map(xy).join(" ")+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+sw+'" stroke-linejoin="round"/>';
  const line=(ps,col,w=1.5)=>'<polyline points="'+ps.map(xy).join(" ")+'" stroke="'+col+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round" fill="none"/>';
  const seg=(a,b,c,w)=>line([P(...a),P(...b)],c,w);
  const prism=(x,y,z,w,d,h,colors=["#b6c4ca","#71848c","#8e9da4"])=>{
    const a=P(x,y,z),b=P(x+w,y,z),c=P(x+w,y+d,z),e=P(x,y+d,z),
          A=P(x,y,z+h),B=P(x+w,y,z+h),C=P(x+w,y+d,z+h),E=P(x,y+d,z+h);
    return poly([e,c,C,E],colors[1])+poly([b,c,C,B],colors[2])+poly([A,B,C,E],colors[0]);
  };
  const oval=(x,y,z,rx,ry,fill,stroke="#475a65")=>{
    const p=P(x,y,z);return '<ellipse cx="'+p[0]+'" cy="'+p[1]+'" rx="'+rx+'" ry="'+ry+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width=".8"/>';
  };
  const ins=(x,y,z,h=27)=>{
    let s=seg([x,y,z],[x,y,z+h],"#536670",3);
    for(let i=3;i<h;i+=4)s+=oval(x,y,z+i,4.6,2.1,"#d1dce0");
    return s+oval(x,y,z+h,3.8,1.8,"#a2b7c1");
  };
  const steel=(x,y,z,h)=>prism(x,y,z,4,4,h,["#bdc9ce","#647680","#8799a2"]);
  const pad=(x,y,w,d)=>prism(x,y,0,w,d,3,["#d2d7d2","#8b9691","#aab4ae"]);
  const phase=[96,124,152];
  const parts=[
    ["1","Bejövő vezeték és portál","Incoming line and gantry","A portálszerkezet a bejövő vezeték mechanikai megtámasztását adja. A szigetelők választják el a fázisvezetőket a földelt acélszerkezettől.","The gantry supports the incoming line. Insulators separate the phase conductors from the earthed steelwork."],
    ["2","Szakaszoló","Disconnector","Látható szigetelési távolságot biztosító készülék. A rajz nem ábrázol ellenőrzött kapcsolási állapotot.","A device providing a visible isolating distance. The drawing does not represent a verified switching state."],
    ["3","Megszakító","Circuit breaker","Üzemi és zárlati áram megszakítására szolgáló készülék; a működtetés és a védelem nincs részletezve.","Interrupts load and fault current; actuation and protection are not shown in detail."],
    ["4","Áramváltó","Current transformer","Mérési és védelmi célú szekunder jelet szolgáltat; áttétel és pontossági osztály nincs megadva.","Provides a secondary signal for measurement and protection; ratio and accuracy class are unspecified."],
    ["5","Teljesítménytranszformátor","Power transformer","A villamos energia feszültségszintek közötti átalakítása. A hűtőradiátorok és az átvezető szigetelők szemléltető jellegűek.","Transfers electrical energy between voltage levels. Radiators and bushings are illustrative."],
    ["6","Kisebb feszültségű kapcsolóberendezés","Lower-voltage switchgear","A kimenő áramkörök kapcsolása és védelme; a kábelnyomvonal elvi.","Switching and protection of outgoing circuits; the cable route is conceptual."]
  ];
  function group(id,s){const p=parts.find(p=>p[0]===id);return '<g data-iso-part="'+id+'" role="button" tabindex="0" aria-label="'+tr(p[1],p[2])+'">'+s+'</g>';}
  function mark(id,x,y,z){
    const p=P(x,y,z);return '<g pointer-events="none"><circle cx="'+p[0]+'" cy="'+p[1]+'" r="10" fill="#263d4c" stroke="#f4f8fa" stroke-width="1.5"/><text x="'+p[0]+'" y="'+(p[1]+3.7)+'" text-anchor="middle" fill="#fff" font-size="10" font-weight="700">'+id+'</text></g>';
  }
  function scene(){
    let s=prism(20,7,-4,310,234,4,["#d0d8d1","#8a9890","#a4b1a8"]);
    // gravel yard, equipment plinths and perimeter fence
    s+=poly([P(28,15,.2),P(320,15,.2),P(320,230,.2),P(28,230,.2)],"#b8c5bd","#a5b3aa");
    for(let i=0;i<7;i++)s+=seg([30+i*46,10,0],[30+i*46,10,19],"#7e9198",1.3);
    for(let i=0;i<5;i++)s+=seg([325,12+i*54,0],[325,12+i*54,19],"#7e9198",1.3);
    s+=line([P(30,10,18),P(325,10,18),P(325,230,18)],"#80949b",1.4);
    s+=line([P(30,10,9),P(325,10,9),P(325,230,9)],"#80949b",.8);
    let g=pad(72,20,105,24)+steel(72,22,3,112)+steel(177,22,3,112)+prism(72,22,111,109,5,5);
    for(const x of [72,177])for(let z=18;z<100;z+=19)g+=seg([x,22,z],[x+4,26,z+15],"#526871",1);
    phase.forEach(x=>{g+=ins(x,24,91,20)+seg([x,0,110],[x,24,111],"#546775",2)+seg([x,24,91],[x,54,51],"#ba7540",2);});
    s+=group("1",g);
    g=pad(80,48,91,25);
    phase.forEach(x=>{g+=steel(x-2,54,3,18)+ins(x-6,54,21,26)+ins(x+6,63,21,26)+seg([x-6,54,47],[x+6,63,47],"#ac865c",2.5)+seg([x+6,63,47],[x,84,48],"#ba7540",2);});
    s+=group("2",g);
    g=pad(80,78,91,27);
    phase.forEach(x=>{g+=steel(x-2,86,3,19)+prism(x-7,81,22,14,12,8,["#b9c9cf","#677e89","#879fa8"])+ins(x-5,82,30,18)+ins(x+5,91,30,18)+seg([x+5,91,48],[x,115,48],"#ba7540",2);});
    s+=group("3",g);
    g=pad(80,108,91,24);
    phase.forEach(x=>{g+=steel(x-2,116,3,19)+ins(x,116,22,21)+prism(x-6,110,43,12,12,8,["#c5d2d7","#738792","#97a8af"])+seg([x,116,51],[x,153,83],"#ba7540",2);});
    s+=group("4",g);
    g=pad(68,147,122,69)+prism(78,158,3,99,47,51,["#a6bdc2","#627e86","#819ca2"]);
    // finned radiators, tank cover, conservator, bushings
    for(let i=0;i<12;i++)g+=prism(81+i*7.7,205,8,3.5,8,37,["#a2b6bc","#536d77","#779098"]);
    g+=prism(76,156,54,103,51,3,["#bdcbd0","#68848c","#8da4a9"]);
    g+=prism(85,184,57,81,13,9,["#c2d0d1","#749098","#9eb4b9"]);
    phase.forEach(x=>{g+=ins(x,158,57,25)+oval(x,158,82,3.6,1.8,"#c18a56");});
    [105,128,151].forEach(x=>{g+=ins(x,194,57,12);});
    s+=group("5",g);
    // buried outgoing cable, distinguished from overhead phase conductors
    s+=line([P(178,184,0),P(212,184,0),P(228,184,0)],"#426f83",3);
    g=pad(213,148,91,70)+prism(222,157,3,72,48,39,["#c8d4d8","#8e9fa8","#a6b6bd"]);
    g+=prism(219,154,42,78,54,3,["#e0e7e8","#8c9ca3","#b2c1c6"]);
    for(let i=0;i<4;i++){let x=229+i*15;g+=poly([P(x,205,6),P(x+11,205,6),P(x+11,205,34),P(x,205,34)],"#657e89","#48616d");g+=seg([x+2,205.2,28],[x+9,205.2,28],"#a4bbc2",1);}
    s+=group("6",g);
    [[1,72,22,124],[2,81,58,61],[3,80,89,61],[4,80,119,63],[5,175,190,75],[6,295,205,55]].forEach(a=>{s+=mark(String(a[0]),...a.slice(1));});
    return s;
  }
  function mount(host){
    if(!host||host.querySelector(".gfiso-sub"))return;
    const wrap=document.createElement("div");wrap.className="gfiso-sub";
    wrap.style.cssText="margin:12px 0;padding:12px;border:1px solid var(--grid);border-radius:10px";
    const title=document.createElement("h4");title.textContent=tr("Alállomás – térbeli berendezésnézet","Substation – spatial equipment view");wrap.append(title);
    const sv=document.createElementNS("http://www.w3.org/2000/svg","svg");
    sv.setAttribute("viewBox","0 0 610 365");sv.setAttribute("role","group");sv.setAttribute("aria-label",title.textContent);sv.style.cssText="width:100%;height:auto;max-height:430px";
    sv.innerHTML=scene();wrap.append(sv);
    const controls=document.createElement("div");controls.style.cssText="display:flex;flex-wrap:wrap;gap:6px";wrap.append(controls);
    const detail=document.createElement("p");detail.setAttribute("aria-live","polite");detail.style.cssText="min-height:3em;margin:10px 0";wrap.append(detail);
    const note=document.createElement("small");note.textContent=tr("Elvi, nem méretarányos berendezésnézet. Nem valós alállomás, nem üzemi mérés és nem kapcsolási utasítás.","Conceptual equipment view, not to scale. Not a real substation, live measurement or switching instruction.");wrap.append(note);
    function select(id){
      const p=parts.find(p=>p[0]===id);if(!p)return;
      detail.textContent=tr(p[1],p[2])+" – "+tr(p[3],p[4]);
      controls.querySelectorAll("button").forEach(e=>e.setAttribute("aria-pressed",String(e.dataset.id===id)));
      sv.querySelectorAll("[data-iso-part]").forEach(e=>{e.setAttribute("aria-pressed",String(e.dataset.isoPart===id));e.style.opacity=e.dataset.isoPart===id?"1":".82";});
    }
    parts.forEach(p=>{const btn=document.createElement("button");btn.type="button";btn.className="ex-chip";btn.dataset.id=p[0];btn.textContent=p[0]+" · "+tr(p[1],p[2]);btn.onclick=()=>select(p[0]);controls.append(btn);});
    sv.querySelectorAll("[data-iso-part]").forEach(e=>{e.style.cursor="pointer";e.addEventListener("click",()=>select(e.dataset.isoPart));e.addEventListener("keydown",ev=>{if(ev.key==="Enter"||ev.key===" "){ev.preventDefault();select(e.dataset.isoPart);}});});
    select("5");host.append(wrap);
  }
  root.GFIsoSubstation={mount,scene};
  if(typeof module!=="undefined"&&module.exports)module.exports=root.GFIsoSubstation;
})(typeof window!=="undefined"?window:globalThis);
