import {clamp,ease} from './world.js'

// A beat is the time from one heel strike to the opposite heel strike.
// A planted boot stays in world space. Only the swinging leg predicts the
// next contact. The stride and the gap between steps both grow with pace.
const {sin,cos,PI,hypot,abs,max,min}=Math
const mix=(a,b,t)=>a+(b-a)*t
const arc=(a,b)=>Math.atan2(sin(b-a),cos(b-a))
const leg=sign=>({
 sign,source:null,goal:null,free:false,age:0,span:1,
 x:0,y:0,z:0,yaw:0,pitch:0,roll:0,rollOff:0,lift:0,stone:false
})
export function createGait(surface,companion=false){
 const feet=[leg(-1),leg(1)]
 const g={feet,beat:0,walk:0,run:0,pace:0,weight:0,impact:0,bow:0,
   steps:0,stepSide:1,stone:false,turn:0,descent:0,hurry:false,slow:false,phase:'air'}
 let x=0,z=0,present=false,stopping=false,idle=0
 const stance=(p,yaw,foot,forward=foot.sign*(companion?-.047:.052),side=.1)=>{
   const w=side*foot.sign,s=sin(yaw),c=cos(yaw)
   const contact=surface.contact(p.x+w*c+forward*s,p.z+w*s-forward*c,yaw+foot.sign*.071)
   // At a narrow edge a neutral stance may overhang the block.
   if(abs(contact.y-p.y)>.34&&abs(forward)<.11)return surface.contact(p.x,p.z,yaw)
   return contact
 }
 function reset(p,yaw){
   for(const foot of feet){
     Object.assign(foot,leg(foot.sign),stance(p,yaw,foot))
   }
   g.x=x=p.x;g.y=p.y;g.z=z=p.z;g.yaw=yaw
   present=true;stopping=true;idle=0
   g.beat=g.walk=g.pace=g.run=g.turn=g.descent=0;g.hurry=false
 }
 function start(foot){
   const {x,y,z,yaw,pitch,roll,stone}=foot
   foot.source={x,y,z,yaw,pitch,roll,stone,turn:0,push:foot.rollOff}
   foot.free=true
 }
 function advance(foot,q,to,high){
   const a=foot.source
   // Rolling across the toes lengthens the push-off. The toe clears
   // the surface before the ankle swings and the heel leads the landing.
   const w=ease(0,1,q)
   foot.goal=to
   const bridge=!!(a.stone||to.stone||foot.stone)
   // Clear the riser before settling vertically onto the lower step.
   const curve=sin(PI*q)
   a.down??=bridge?ease(.017,.14,a.y-to.y):0
   const down=a.down
   const swing=mix(w-.052*g.run*curve*curve,ease(0,.899,q),down)
   foot.x=mix(a.x,to.x,swing);foot.z=mix(a.z,to.z,swing)
   const uphill=bridge?ease(.017,.17,to.y-a.y):0
   const fall=ease(.53-.39*ease(.29,.79,a.y-to.y),1,q)
   const path=mix(a.y,to.y,mix(mix(w,ease(0,.48,q),uphill),fall,down))
   const h=surface.ground(foot.x,foot.z,true)
   const liftArc=sin(PI*(1-(1-q)**(1.48+g.run*.43)))
   // A running heel first folds up behind the robe. Keep the knee
   // lifted through the forward swing so the boot only drops at impact.
   const reach=sin(PI*clamp((q-.354)/.646))
   const lift=liftArc*liftArc*high+curve*curve*((bridge?.098:.21*abs(to.y-a.y))+.066*g.run)
     +.168*g.run*reach*reach
   foot.lift=lift
   foot.y=max(min(path+lift,g.y+.38),h+(bridge?.013:0)*curve)
   if(bridge){
     const s=sin(foot.yaw),c=cos(foot.yaw)
     const pitch=mix(a.pitch,to.pitch,w)
     const edge=d=>surface.ground(foot.x+s*d*cos(pitch),foot.z-c*d*cos(pitch),true)-d*sin(pitch)
     foot.y=max(foot.y,edge(.177),edge(-.065))
   }
   // Unwrap against the last target while reversing. Re-evaluating the
   // shortest arc from the original toe-off can flip a foot at 180°.
   a.turn+=arc(a.yaw+a.turn,to.yaw)
   foot.roll=mix(a.roll,to.roll,w);foot.yaw=a.yaw+a.turn*w
   foot.pitch=mix(a.pitch,to.pitch,w)
 }
 function strike(foot,audible){
   const yaw=foot.yaw+arc(foot.yaw,foot.goal.yaw)
   Object.assign(foot,foot.goal);foot.yaw=yaw
   foot.free=false;foot.lift=0
   if(audible){
     g.steps++;g.stepSide=foot.sign;g.stone=foot.stone
   }
 }
 function settle(p,yaw,dt){
   // Finish the trailing step after the keys are released. Leave a small
   // stagger instead of pulling both boots to the centre at once.
   if(!feet.some(foot=>foot.free)){
     let swing=null
     let far=.048
     for(const foot of feet){
       const b=stance(p,yaw,foot)
       const delta=hypot(foot.x-b.x,foot.z-b.z)
       if(delta>far||abs(arc(foot.yaw,b.yaw))>.18){swing=foot;far=delta}
     }
     if(swing){
       start(swing);swing.age=0;swing.span=clamp(.145+far*.16,.158,.254)
     }
   }
   for(const foot of feet){
     foot.rollOff*=Math.exp(-dt*22)
     if(!foot.free)continue
     foot.age+=dt
     const q=clamp(foot.age/foot.span)
     advance(foot,q,stance(p,yaw,foot),foot.source.y>p.y+.05?.012:.048)
     if(q>=1)strike(foot,idle<.44)
   }
 }
 function tick(p,yaw,dt,turn=0){
   if(!present)reset(p,yaw)
   if(dt<=0)return
   const dx=p.x-x,dz=p.z-z
   const speed=hypot(dx,dz)/dt
   g.x=x=p.x;g.y=p.y;g.z=z=p.z;g.yaw=yaw
   const lerp=(a,b,k)=>mix(a,b,1-Math.exp(-dt*k))
   g.turn=lerp(g.turn,clamp(turn,-1,1),9)
   g.pace=lerp(g.pace,speed,speed>g.pace?16:22)
   const run=.28*ease(1.77,3.24,g.pace)+.72*ease(3.24,7.42,g.pace)
   g.run=run
   const walking=speed>.22||g.pace>.26||abs(turn)>.315
   g.walk=lerp(g.walk,ease(.075,1.35,g.pace),walking?14:10)
   if(!walking){
     idle+=dt
     if(!stopping){
       for(const foot of feet)if(foot.free){
         start(foot);foot.age=0;foot.span=.17
       }
       stopping=true
     }
     if(idle<1.12||speed>.005||feet.some(foot=>foot.free))settle(p,yaw,dt)
     return
   }
   if(stopping||idle>0){
     const s=sin(yaw),c=cos(yaw)
     const behind=(feet[0].x-feet[1].x)*s-(feet[0].z-feet[1].z)*c
     // A new input can arrive while the last heel is still descending.
     // Continue that swing instead of declaring it planted in midair.
     const first=feet[0].free?0:feet[1].free?1:behind>0?1:0
     g.beat=first===0?1.475:.475
     const rear=feet[first],support=feet[1-first]
     if(rear.free){
       start(rear);rear.leaving=1.475;rear.goal=null
     }
     if(support.free){
       support.goal=surface.contact(support.x,support.z,support.yaw)
       strike(support,false)
     }
   }
   idle=0;stopping=false
   const s=sin(yaw)*.47,c=cos(yaw)*.47
   const incline=clamp((surface.ground(p.x+s,p.z-c)-surface.ground(p.x-s,p.z+c))/.53,-1,1)
   const grade=abs(incline)
   const moving=max(speed,g.pace)
   const stairs=surface.stairs(p.x,p.z)||moving>3.7&&surface.stairs(p.x+dx*.225/dt,p.z+dz*.225/dt)
   g.descent=lerp(g.descent,stairs?ease(.06,.61,-incline):0,16)
   const brisk=ease(1.7,3.24,moving),sprint=ease(3.24,7.72,moving)
   const pivot=abs(g.turn)
   const tempo=1.463+.431*min(1.71,moving)+.924*brisk+1.146*sprint+.51*grade+.93*pivot
   // A measured pace takes one tread, a long stride spans two.
   const freq=stairs?clamp(moving*(2-ease(1.74,2.53,moving)),1.97,4.42):tempo*(companion?1.027:1)
   // Bound the planted distance, not the number of animation frames.
   // Faster gaits get an airborne phase instead of dragging the rear foot.
   const support=min(1.10,(.80-.218*grade+.022*sprint)*freq/max(.1,moving))
   const leadShare=.458+(.177+(stairs?.081*brisk:0))*incline
   g.beat=(g.beat+dt*freq)%2
   for(let i=0;i<2;i++){
     const foot=feet[i],phase=(g.beat+i)%2
     // Plant and pivot in place during weight transfer. The boot rolls
     // from heel to toe in the solver without translating the sole.
     const behind=(p.x-foot.x)*sin(yaw)-(p.z-foot.z)*cos(yaw)
     const stretched=hypot(p.x-foot.x,p.z-foot.z)>.5
     const late=(behind>.451-.116*max(0,incline)||stretched)&&phase>.09
     const swing=late||phase>=support||(foot.free&&phase>.26)
     if(!swing){
       if(foot.free)strike(foot,true)
       // Rotate over the ball of the planted foot on a tight turn.
       const turnTo=arc(foot.yaw,yaw+.071*foot.sign)
       const twist=max(0,abs(turnTo)-.39)
       if(twist>0){
         foot.yaw+=Math.sign(turnTo)*min(dt*8.85,twist*(1-Math.exp(-dt*21)))
         if(!foot.stone){
           // The slope is fixed in the world. Its fore/aft and lateral
           // components change as the sole pivots around the contact.
           const ground=surface.contact(foot.x,foot.z,foot.yaw)
           foot.pitch=ground.pitch;foot.roll=ground.roll
         }
       }
       const heel=1-ease(.0,min(.204,support*.41),phase)
       const toe=ease(support-min(.246,support*.52),support,phase)
       foot.rollOff=g.walk*(.146*heel-(.301+.215*run)*toe)
       continue
     }
     if(!foot.free){
       start(foot)
       foot.leaving=late?phase-dt*freq:max(support,phase-dt*freq)
       foot.goal=null
     }
     const q=clamp((phase-foot.leaving)/(2-foot.leaving))
     const remaining=(2-phase)/freq*(1-.43*pivot)
     const lead=min(.62,remaining+leadShare*support/freq*(1-.43*pivot))
     const forecast={x:p.x+dx/dt*lead,z:p.z+dz/dt*lead}
     const stepYaw=yaw+g.turn*min(.24,lead*1.12)
     let goal=stance(forecast,stepYaw,foot,0,.088-.025*run)
     // Don't reach over a ledge or into the next staircase tread sideways.
     const bad=a=>abs(a.y-p.y)>.397+.72*max(0,hypot(a.x-p.x,a.z-p.z)-.42)||a.y<.07
     if(bad(goal)){
       goal=stance(p,yaw,foot,.11,.086)
       if(bad(goal))goal=surface.contact(p.x,p.z,yaw)
     }
     // A braking or reversing input should bend the remaining swing
     // without dragging the heel to a new spot just before impact.
     if(foot.goal){
       const last=foot.goal,d=hypot(goal.x-last.x,goal.z-last.z)
       if(q>(last.stone&&stairs?.60:.898)&&!bad(last))goal=last
       else if(d>dt*(4.77+3.78*run)&&q>.39&&!(goal.stone&&last.stone)){
         const a=dt*(4.77+3.78*run-(2.87+1.77*run)*ease(.49,.87,q))/d
         goal=surface.contact(mix(last.x,goal.x,a),mix(last.z,goal.z,a),goal.yaw)
         if(bad(goal))goal=bad(last)?surface.contact(p.x,p.z,yaw):last
       }
     }
     // A sudden stop or restart can invalidate a locked prediction.
     // Keep the landing point within reach of the expected hip, even
     // when the preceding step had not quite finished settling.
     const cx=p.x+dx/dt*remaining,cz=p.z+dz/dt*remaining
     const err=hypot(goal.x-cx,goal.z-cz)
     const reach=.42-.16*max(0,-incline)+.23*(1-q)
     if(err>reach&&(!goal.stone||err>.506)){
       const trim=reach/err
       const adjusted=surface.contact(mix(cx,goal.x,trim),mix(cz,goal.z,trim),goal.yaw)
       if(!bad(adjusted))goal=adjusted
     }
     advance(foot,q,goal,.065+.216*run)
     const toe=g.walk*mix(-(.301+.215*run),.146,ease(.25,.837,q))-
        (.138+.228*run)*sin(PI*ease(.012,.562,q))
     foot.rollOff=mix(foot.source.push,toe,ease(0,.193,q))
   }
 }
 return Object.assign(g,{reset,tick})
}
