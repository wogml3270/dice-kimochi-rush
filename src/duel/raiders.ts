import type { StageDef } from './model';

type Ctx = CanvasRenderingContext2D;
const ink = '#15121e';
const brass = '#edaa48';
const steel = '#bcd2da';

function plate(c: Ctx, fill: string, coords: number[], width = 3) {
  c.beginPath();
  for (let i = 0; i < coords.length; i += 2) {
    if (i === 0) c.moveTo(coords[i], coords[i + 1]);
    else c.lineTo(coords[i], coords[i + 1]);
  }
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = ink;
  c.lineWidth = width;
  c.stroke();
}

function limb(c: Ctx, x: number, y: number, u: number, v: number, color: string, width: number) {
  c.beginPath();
  c.moveTo(x,y);
  c.lineTo(u,v);
  c.lineWidth = width + 5;
  c.strokeStyle = ink;
  c.stroke();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function weapon(c: Ctx, id: number, tint: string) {
  limb(c, -18, 0, 105, 0, '#914928', 7);
  if (id === 1) {
    plate(c, steel, [54,-39,69,-29,64,-20,95,-10,95,10,64,20,69,29,54,39,48,17,80,0,48,-17]);
    limb(c, 22,-19,22,19,brass,5);
  } else if (id === 2) {
    for (const i of [-1,0,1]) {
      const y = i * 15;
      plate(c, steel, [66,0,81,y-3,102,y-3,100,y-9,122-Math.abs(y),y,100,y+7,102,y+3,76,y+3],2);
    }
  } else if (id === 3) {
    c.translate(95,0);
    for (let i=0; i<8; i++) {
      c.rotate(Math.PI/4);
      plate(c, steel, [12,-7,37,0,12,7],2);
    }
    limb(c,0,0,1,0,'#504764',46);
    limb(c,0,0,1,0,tint,19);
  } else {
    const reach = id === 4 ? 75 : 115;
    for (const sign of id === 4 ? [1,-1] : [1]) {
      c.save();
      c.scale(1,sign);
      plate(c,steel,[12,-8,reach,-10,reach+11,-35,reach+12,0,reach-9,12,12,6]);
      plate(c,tint,[17,-6,reach-2,-8,reach-14,1,15,2],1);
      c.restore();
    }
    limb(c,12,-17,12,17,brass,6);
  }
}

// Local origin is between the boots. Both the weapon and glove share one grip.
export function drawRaider(c: Ctx, stage: StageDef, x: number, y: number, t: number,
                           reach: number, windup: boolean, hurt: boolean, down: boolean) {
  const id = Number(stage.id.slice(7));
  const tint = stage.accent;
  const coat = ['#732e46','#473132','#16566a','#3a2853','#8a3420','#213969'][id];
  const heavy = id % 2 === 1;
  const skin = ['#cf8955','#9e5944','#f1b777','#8c5b51','#c67949','#dfac7d'][id];
  const w = heavy ? 58 : 42;
  c.save();
  c.translate(x,y);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.scale(heavy ? 1.06 : 0.96, [1,0.94,1.07,1.02,0.98,1.12][id]);
  c.rotate(down ? 1.43 : hurt ? 0.19 : windup ? 0.08 : -0.15*reach);
  for(const sign of [-1,1]) {
    const knee = sign * 28 - 9;
    const boot = sign * (40 + reach * 11);
    limb(c,sign*18,-83,knee,-46,coat,30);
    limb(c,knee,-46,boot,-14,'#302935',24);
    plate(c,ink,[boot-12,-21,boot+10,-18,boot+15,-1,boot-32,-1,boot-28,-10]);
    limb(c,knee-10,-39,knee+9,-39,brass,4);
  }
  c.translate(hurt ? 12 : 0,Math.sin(t*3+id)*2+reach*6);
  plate(c,coat,[-w,-158,-9,-175,w,-157,w-9,-103,w+19,-48,8,-68,-34,-61,-w+11,-98]);
  plate(c,'#242031',[-25,-162,21,-160,-4,-86,-25,-95]);
  plate(c,tint,[-w+6,-156,-31,-170,-12,-103,-39,-142,-30,-143]);
  plate(c,tint,[w-4,-157,22,-172,-8,-104,34,-133,25,-137]);
  limb(c,-34,-88,35,-91,ink,13);
  plate(c,brass,[-17,-99,2,-99,2,-80,-17,-80]);
  limb(c,w-11,-143,w+15,-98,coat,28);
  limb(c,w+15,-98,22,-106,skin,23);
  plate(c,brass,[w-35,-158,w-18,-172,w+13,-157,w+12,-134,w-13,-142]);
  c.save();
  c.translate(-10,-188);
  c.rotate(hurt ? 0.25 : -0.05);
  plate(c,skin,[-29,-20,19,-26,27,4,6,28,-25,24,-28,10,-38,8,-29,2]);
  plate(c,heavy?'#dbd6bb':ink,[18,-10,34,1,37,26,16,19,6,38,-29,27,-32,13,-12,16,6,9]);
  plate(c,'#ffffd4',[-29,-6,-10,-2,-17,4,-27,3],2);
  limb(c,-29,-8,-10,-4,ink,3);
  if (heavy) {
    plate(c,coat,[-46,-38,-18,-27,0,-51,19,-26,46,-39,30,-8,-32,-10]);
    plate(c,brass,[-10,-28,0,-40,10,-26,0,-16]);
  } else {
    plate(c,tint,[-33,-13,-24,-32,10,-41,35,-25,48,-39,40,-16,67,-6,21,-6]);
    if (id === 2) plate(c,steel,[-4,-36,29,-64,17,-35,39,-48,27,-25]);
  }
  limb(c,-36,-13,29,-11,tint,6);
  if (id===5) limb(c,-4,-7,5,1,ink,10);
  if (id===4) plate(c,tint,[-32,7,14,4,67,29,8,19,-20,26]);
  c.restore();
  const gx = -68 - reach*52 + (windup ? 25 : 0);
  const gy = -122 - (windup ? 48 : 0);
  limb(c,-w+12,-140,-w-8,-100,coat,29);
  limb(c,-w-8,-100,gx,gy,skin,21);
  c.save();
  c.translate(gx,gy);
  c.rotate(hurt || down ? 2.8 : Math.PI + (windup ? 1.55 : 0.82*(1-reach)));
  weapon(c,id,tint);
  c.restore();
  limb(c,gx-4,gy,gx+3,gy,brass,23);
  c.restore();
}
