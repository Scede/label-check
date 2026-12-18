const L=require('../analyze.js');
let seed=1;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const gauss=()=>Math.sqrt(-2*Math.log(rnd()+1e-9))*Math.cos(2*Math.PI*rnd());
const nc=L.CODE_N**2;
function path(full=true,n=300){ // wandering sweep that visits the 8 directions (or half of them)
  const pts=[];const targets=L.SYMBOLS.filter((_,k)=>full||k<4);const order=[[0,0],...targets.flatMap(t=>[t,[0,0]])];
  for(let i=0;i<order.length-1;i++){const [a,b]=[order[i],order[i+1]];const m=Math.floor(n/order.length);
    for(let j=0;j<m;j++){const f=j/m;pts.push([a[0]+(b[0]-a[0])*f*1.25,a[1]+(b[1]-a[1])*f*1.25])}}
  return pts;}
function render(model,{full=true,sensorNoise=1,levelOff=[0,0]}={}){
  const diffuse=Array.from({length:nc},()=>0.3+0.3*rnd());
  return path(full).map(([vx,vy])=>{
    const exp=0.7+0.6*rnd();
    const cells=Float32Array.from({length:nc},(_,c)=>exp*255*Math.min(1,model(c,vx-levelOff[0],vy-levelOff[1],diffuse[c])*(1+0.05*gauss())));
    return {ax:vx+sensorNoise*gauss(),ay:vy+sensorNoise*gauss(),cells};});}
const lobe=(t,vx,vy,s=3)=>Math.exp(-((vx-t[0])**2+(vy-t[1])**2)/(2*s*s));
const code=L.codeFromName('Lumenco demo A');const tilts=L.tiltsForCode(code);
const otherTilts=L.tiltsForCode(L.codeFromName('someone else'));
const randTilts=tilts.map((t,c)=>L.CORNERS.includes(c)?[0,0]:[(rnd()*2-1)*20,(rnd()*2-1)*20]);
const foilPeaks=Array.from({length:nc},()=>Array.from({length:3},()=>[(rnd()*2-1)*20,(rnd()*2-1)*20]));
function rotTilts(k,tw){const N=6,out=new Array(36);const a=(k*90+tw)*Math.PI/180;
 for(let i=0;i<36;i++){let x=i%N,y=Math.floor(i/N);for(let j=0;j<k;j++){const t=x;x=N-1-y;y=t}
  const [tx,ty]=tilts[i];out[y*N+x]=[tx*Math.cos(a)-ty*Math.sin(a),tx*Math.sin(a)+ty*Math.cos(a)]}return out}
const rt1=rotTilts(1,8),rt3=rotTilts(3,-10);
const models={
 genuine_turned_90_plus8:(c,x,y,d)=>d*0.4+1.2*lobe(rt1[c],x,y),
 genuine_turned_270_minus10:(c,x,y,d)=>d*0.4+1.2*lobe(rt3[c],x,y),
 genuine:(c,x,y,d)=>d*0.4+1.2*lobe(tilts[c],x,y),
 clone_moulded:(c,x,y,d)=>d*0.4+1.0*lobe(tilts[c],x,y,3.5),
 print:(c,x,y,d)=>d,
 glossy_print:(c,x,y,d)=>{const cx=c%6,cy=Math.floor(c/6);return d+0.8*Math.exp(-((cx-2.5-x/6)**2+(cy-2.5-y/6)**2)/2)},
 foil:(c,x,y,d)=>d*0.4+foilPeaks[c].reduce((a,p)=>a+0.6*lobe(p,x,y,8),0),
 lookalike_random:(c,x,y,d)=>d*0.4+1.2*lobe(randTilts[c],x,y),
 other_lumenco_design:(c,x,y,d)=>d*0.4+1.2*lobe(otherTilts[c],x,y),
 all_flat_mirrors:(c,x,y,d)=>d*0.4+1.2*lobe([0,0],x,y),
};
const known={'Lumenco demo A':code};

const rows=[];
for(const [k,m] of Object.entries(models)){
  const v={};for(let r=0;r<20;r++){const res=L.verifyCode(render(m,{levelOff:[(rnd()*2-1)*3,(rnd()*2-1)*3]}),known);v[res.verdict]=(v[res.verdict]||0)+1;v.maxMatch=Math.max(v.maxMatch||0,+(res.match||0).toFixed(2))}
  rows.push([k,JSON.stringify(v)]);}
const v={};for(let r=0;r<20;r++){const res=L.verifyCode(render(models.genuine,{full:false}),known);v[res.verdict]=(v[res.verdict]||0)+1}
rows.push(['genuine_half_sweep',JSON.stringify(v)]);
const v2={};for(let r=0;r<20;r++){const res=L.verifyCode(render(models.genuine,{sensorNoise:2.5}),known);v2[res.verdict]=(v2[res.verdict]||0)+1}
rows.push(['genuine_noisy_sensor',JSON.stringify(v2)]);
for(const r of rows)console.log(r.join('  '));
const one=L.verifyCode(render(models.genuine),known);console.log('genuine detail',one.match,one.wrong,one.unread,one.cover);
