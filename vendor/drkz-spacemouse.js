/* DRKZ SpaceMouse client (kit) — pattern INTEGRATION-LOCK.md.
   Un'unica implementazione del lock per TUTTE le app web drkz.org.
   L'hub gira su mba (spacemouse-hub, 8990); le pagine https NON chiamano
   127.0.0.1 direttamente (mixed-content bloccato da Safari): usano il proxy
   same-origin /api/spacemouse/ dell'nginx che le serve (vedi doc).

   Uso minimo:
     const sm = new DrkzSpacemouse({page:'nome-app'});
     sm.status(document.getElementById('smstatus'));   // chip: libero/attivo/in uso
     sm.onFrame(f => camera.apply(f.t, f.r));            // 6DOF RAW continuo (solo se lock nostro)
     sm.onSteps(s => menu.move(s));                      // PASSI DISCRETI {dy,dx,dry,btnSel,btnHome}

   Il lock: id univoco per pagina; acquire su focus/pointerdown + rinnovo ogni
   1.5 s (TTL hub 3 s); release su blur/hidden/beforeunload(keepalive).
   Frame processati SOLO quando frame.lock === nostro id.

   Discrete steps (per liste/colonne): accumulo con dead-zone e resto; ogni
   passo = 1 unità di navigazione. Costanti in config, ritoccabili per app. */
(function(){
  const CFG={
    base:'/api/spacemouse/',   // proxy same-origin; override per test diretti
    tickMs:40,                 // frequenza di campionamento per gli step
    dz:18,                     // dead zone (sotto: accumulo decade)
    decay:0.75,                // decadimento accumulo sotto dead-zone
    steps:{ty:280,tx:620,ry:900}, // unità per passo (riga / avanti-indietro / vista)
    renewMs:1500,
  };
  class DrkzSpacemouse{
    constructor(o={}){
      this.base=o.base||CFG.base;
      this.page=o.page||'drkz-app';
      this.tickMs=o.tickMs||CFG.tickMs;
      this.dz=o.dz??CFG.dz;
      this.decay=o.decay??CFG.decay;
      this.steps=Object.assign({},CFG.steps,o.steps||{});
      this.id=(o.client||'drkz-'+location.hostname.split('.')[0])+'-'+(crypto.randomUUID?crypto.randomUUID():Date.now()+Math.random().toString(36).slice(2));
      this.holder=null;this.mine=false;this.online=false;this.btnPrev=0;
      this.last={t:[0,0,0],r:[0,0,0],b:0};
      this.acc={tx:0,ty:0,ry:0};
      this._cbs={frame:[],steps:[],gain:[],lose:[]};
      this._statusEl=null;
      this._start();
    }
    onFrame(cb){this._cbs.frame.push(cb);return this;}
    onSteps(cb){this._cbs.steps.push(cb);return this;}
    onGain(cb){this._cbs.gain.push(cb);return this;}
    onLose(cb){this._cbs.lose.push(cb);return this;}
    status(el){this._statusEl=el;this._ui();return this;}
    _fire(k,...a){for(const cb of this._cbs[k])try{cb(...a);}catch(e){}}
    _start(){
      try{
        const es=new EventSource(this.base+'events');
        es.onopen=()=>{this.online=true;this._ui();};
        es.onerror=()=>{if(!this.holder){this.online=false;this._ui();}};
        es.onmessage=ev=>{try{const f=JSON.parse(ev.data);this.online=true;
          this.holder=f.lock||null;
          const mineNow=this.holder===this.id;
          if(mineNow)this.last={t:f.t||[0,0,0],r:f.r||[0,0,0],b:f.b||0};
          if(mineNow&&this.last.t.length&&this._cbs.frame.length)
            this._fire('frame',this.last);
          if(mineNow&&!this.mine){this.mine=true;this._fire('gain');}
          if(!mineNow&&this.mine){this.mine=false;this._lose();this._fire('lose');}
          this._ui();}catch(e){}};
      }catch(e){this.online=false;}
      window.addEventListener('focus',()=>this.acquire());
      document.addEventListener('pointerdown',()=>this.acquire());
      setInterval(()=>{
        if(document.hasFocus()&&!document.hidden)this.acquire();
        else if(this.mine)this.release();
      },CFG.renewMs);
      window.addEventListener('blur',()=>{if(this.mine)this.release();});
      document.addEventListener('visibilitychange',()=>{if(document.hidden&&this.mine)this.release();});
      window.addEventListener('beforeunload',()=>{
        if(this.mine)fetch(this.base+'release',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client:this.id}),keepalive:true});
      });
      setInterval(()=>this._tick(),this.tickMs);
      this._ui();
    }
    async acquire(){
      try{
        const r=await fetch(this.base+'acquire',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client:this.id,page:this.page})});
        const d=await r.json();this.holder=d.holder||null;
        if(d.ok&&this.holder===this.id&&!this.mine){this.mine=true;this._fire('gain');}
        if(!d.ok&&this.mine&&d.holder!==this.id){this.mine=false;this._lose();this._fire('lose');}
        this._ui();
      }catch(e){}
    }
    async release(){
      try{await fetch(this.base+'release',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client:this.id})});}catch(e){}
      if(this.mine){this.mine=false;this._lose();this._fire('lose');}
      this._ui();
    }
    _lose(){this.last={t:[0,0,0],r:[0,0,0],b:0};this.acc={tx:0,ty:0,ry:0};}
    _acc(k,v,step){
      if(Math.abs(v)>this.dz)this.acc[k]+=v;else this.acc[k]*=this.decay;
      let n=0;
      while(this.acc[k]>=step){this.acc[k]-=step;n++;}
      while(this.acc[k]<=-step){this.acc[k]+=step;n--;}
      return n;
    }
    _tick(){
      if(!this.mine)return;
      const dy=this._acc('ty',this.last.t[1]||0,this.steps.ty);
      const dx=this._acc('tx',this.last.t[0]||0,this.steps.tx);
      const dry=this._acc('ry',this.last.r[1]||0,this.steps.ry);
      const b=this.last.b||0;
      const btnSel=!!(b&1)&&!(this.btnPrev&1);
      const btnHome=!!(b&2)&&!(this.btnPrev&2);
      this.btnPrev=b;
      if(dy||dx||dry||btnSel||btnHome)
        this._fire('steps',{dy,dx,dry,btnSel,btnHome});
    }
    _ui(){
      const el=this._statusEl;if(!el)return;
      if(!this.online){el.textContent='spacemouse offline';el.className='smchip off';return;}
      el.className='smchip'+(this.mine?' on':'');
      el.textContent='spacemouse: '+(this.mine?'attivo':(this.holder?('in uso: '+String(this.holder).slice(0,22)):'libero'));
    }
  }
  window.DrkzSpacemouse=DrkzSpacemouse;
})();
