import QRCode from 'qrcode'; import jsQR from 'jsqr'; import crypto from 'node:crypto';
const ras=(t,e,n)=>{const q=QRCode.create(t,{errorCorrectionLevel:'M'}),N=q.modules.size,m=4,L=(N+m*2)*e,d=new Uint8ClampedArray(L*L*4);
for(let y=0;y<L;y++)for(let x=0;x<L;x++){const mx=Math.floor(x/e)-m,my=Math.floor(y/e)-m;const b=mx>=0&&my>=0&&mx<N&&my<N&&q.modules.get(my,mx);let v=b?20:235;if(n)v=Math.max(0,Math.min(255,v+(Math.random()-.5)*n));const k=(y*L+x)*4;d[k]=d[k+1]=d[k+2]=v;d[k+3]=255;}return{d,L};};
let c={1:0,2:0,3:0},tot=0;
for(let i=0;i<300;i++){const t=`CS1.CS-261210-${crypto.randomBytes(3).toString('hex').toUpperCase()}.${crypto.randomBytes(16).toString('base64url').slice(0,22)}`;tot++;
 for(let f=1;f<=3;f++){const {d,L}=ras(t,4,120);if(jsQR(d,L,L,{inversionAttempts:'dontInvert'})?.data===t){for(let g=f;g<=3;g++)c[g]++;break;}}}
console.log(`QR con ruido: ${tot}. Leídos al 1er cuadro: ${c[1]} (${(c[1]/tot*100).toFixed(1)}%), hasta 2º: ${c[2]}, hasta 3º: ${c[3]} (${(c[3]/tot*100).toFixed(1)}%)`);
