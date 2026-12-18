const {analyze}=require('../analyze.js');
const G=12,N=G*G,T=60;
function rnd(s){return ()=>{s=(s*16807)%2147483647;return s/2147483647}}
const r=rnd(7);
const base=Array.from({length:N},()=>100+40*r());
const facetAngle=Array.from({length:N},()=>r()*2-1);
function genuine(){return Array.from({length:T},(_,t)=>{const tilt=Math.sin(t/T*4*Math.PI);const exp=0.8+0.4*Math.random();return Float32Array.from(base,(b,c)=>{const hit=Math.exp(-((tilt-facetAngle[c])**2)/0.02);return Math.min(255,(b*0.6+400*hit)*exp)})})}
function print(){return Array.from({length:T},(_,t)=>{const exp=0.7+0.6*Math.random();return Float32Array.from(base,b=>b*exp*(1+0.03*(Math.random()-.5)))})}
function glossy(){return Array.from({length:T},(_,t)=>{const x=(t/T)*G;return Float32Array.from(base,(b,c)=>{const cx=c%G,cy=Math.floor(c/G);const g=Math.exp(-((cx-x)**2+(cy-6)**2)/4);return Math.min(255,b+120*g)})})}
function dark(){return print().map(f=>f.map(v=>v/20))}
for(const [k,f] of Object.entries({genuine,print,glossy,dark})){const a=analyze(f());console.log(k,a.verdict,a.active?.toFixed(2),a.glint?.toFixed(2))}
console.log('short',analyze(genuine().slice(0,5)).verdict);
