import type { CardTheme } from './cardThemes.ts'

export function Landscape() {
  return <svg className="print-scene" viewBox="0 0 180 94" aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
      <path d="M30 72a60 60 0 0 1 120 0" strokeWidth=".8"/>
      <path d="M34 72a56 56 0 0 1 112 0" strokeDasharray="1 3" strokeWidth=".7"/>
      <circle cx="95" cy="49" r="14.5" fill="#df9d39" stroke="none"/>
      {Array.from({length:17},(_,i)=><path d={i%2?'M95 31v-3':'M95 31v-6'} key={i} stroke="#c18a38" strokeWidth="1"
        transform={'rotate('+(-100+i*12.5)+' 95 49)'}/>)}
      <path d="M16 71 43 62 67 43 84 56 91 54 102 63 124 47 144 64 166 71" fill="#faf4dd"/>
      <path d="m43 62 24-19-10 17 8-4-3 8 12-8-7-13 17 13 7-2 11 9 22-16-6 15 9-5 10 7" strokeWidth="1"/>
      <path d="M17 71Q37 63 55 66T92 67Q130 56 162 71M29 74H151M41 78H92M100 78H139M55 82H72M81 82H128M70 86H111M83 90H97"/>
      {[24,31,39,48,133,141,149,155].map((x,i)=><path key={i} transform={'translate('+x+' 72) scale('+[.6,1,1.25,.75,.9,1.45,1,.65][i]+')'} fill="currentColor" stroke="none"
        d="M0 -21l-4 8h2l-4 6h3l-5 6H-1v2h2v-2h7L3-7h3l-4-6h2Z"/>)}
      <path d="M50 36q4-1 6 2 1-4 6-5m-1-6q3 0 4 2 1-3 4-3M126 31q3 0 5 3 0-4 4-5"/>
      <path d="m17 34 2 6 5 2-5 1-2 6-1-6-6-1 6-2zM159 28l1 4 4 1-4 1-1 4-1-4-4-1 4-1z" stroke="none" fill="#b68539"/>
    </g>
  </svg>
}

// A single viewBox keeps the illustrations interchangeable in the deck, picker
// and small gallery tiles. No external image or font requests are needed.
function Coast() {
  return <>
    <path d="M23 72a68 68 0 0 1 134 0Z" fill="#80d2e5" opacity=".48"/>
    <circle cx="112" cy="38" r="22" fill="#ffbc57"/>
    <path d="M22 44h34m-24-5h16m72-15h39m-23 5h13" stroke="#fffbef" strokeWidth="2" strokeLinecap="round"/>
    <path d="M11 67Q38 59 70 66T135 65L172 66Q160 83 108 88Q43 93 11 67" fill="#329ebe"/>
    <path d="M17 69q24-7 49 2t60-2q24-6 40 2M32 76q20-3 39 1t48-1q21-4 32-2M54 82h31m5 1h23" fill="none" stroke="#fff8d7" strokeWidth="1.6"/>
    <path d="M14 67l14-9 13-3 9-8 24 6 8 7 20 9-49 4Z" fill="#205467"/>
    <path d="M18 65l14-10 10 1 8-9 23 6 5 4-16-1-13 6-12-3z" fill="#409680"/>
    <g stroke="#164159" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M47 56l6-33h12l6 33Z" fill="#fff8e6"/>
      <path d="M51.7 30h14.6l1.5 8H50.3zm-3 16h20.6l1.5 9H47Z" stroke="none" fill="#ef6541"/>
      <path d="M49 23h20v3H49zM53 15h12v8H53z" fill="#ffdb80"/>
      <path d="M50 15l9-7 9 7z" fill="#eb623e"/><path d="M59 9V4m0 14v4m0 20v2m0 6v5" fill="none"/>
      <path d="M131 64V43" fill="none"/><path d="M130 46l-12 15h12zm4 5 7 10h-7z" fill="#fff9e4" stroke="none"/>
      <path d="M117 64h26l-4 4h-18z" fill="#204059" stroke="none"/>
    </g>
    <path d="M79 29q5-2 8 3 2-5 8-5m-11-9q4-1 6 2 2-4 6-4m41 24q3-1 5 2 2-4 5-4" stroke="#204760" strokeWidth="1.6" strokeLinecap="round" fill="none"/>
  </>
}

function Orbit() {
  return <>
    <circle cx="90" cy="47" r="44" fill="#8269ff" opacity=".12"/>
    <circle cx="90" cy="47" r="38" fill="#a77bff" opacity=".15"/>
    <g transform="rotate(-20 90 47)">
      <ellipse cx="90" cy="47" rx="78" ry="15" stroke="#7cdcf6" strokeWidth=".8" fill="none"/>
      <ellipse cx="90" cy="47" rx="63" ry="11.5" stroke="#baacff" strokeWidth="3" fill="none"/>
      <circle cx="90" cy="47" r="32" fill="#7b67ea"/>
      <path d="M58 47a32 32 0 0 1 63-8q-32-6-63 8" fill="#ae95ff"/>
      <path d="M61 34q29-7 56-4a32 32 0 0 0-56 4" fill="#f0adce"/>
      <path d="M72 21a32 32 0 0 1 32-3q-17-3-32 3" fill="#ffe3bc"/>
      <path d="M58.3 51q22-10 63-11M61 60q23-10 61-12" stroke="#d2bdff" strokeWidth="2.7" fill="none" opacity=".65"/>
      <path d="M59 55a32 32 0 0 0 62-16q-5 28-62 16" fill="#473eb0"/>
      <path d="M12 47a78 15 0 0 0 156 0" stroke="#85edff" fill="none"/>
      <path d="M27 47a63 11.5 0 0 0 126 0" stroke="#efe8ff" strokeWidth="3" fill="none"/>
      <circle cx="150" cy="56.5" r="4.3" fill="#ffc58e"/>
    </g>
    <path d="M33 18l2 8 8 2-8 2-2 8-2-8-8-2 8-2Zm104 41 1.6 6 6 1.6-6 1.6-1.6 6-1.6-6-6-1.6 6-1.6ZM121 6l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z" fill="#fff2cd"/>
    {[[15,42],[61,14],[42,83],[49,12],[158,62],[149,14],[123,82],[144,78],[66,76],[24,49]].map(([x,y],i)=>
      <circle key={i} cx={x} cy={y} r={i%3===0?1.8:.95} fill="#c5eaff"/>)}
  </>
}

function Sakura() {
  return <>
    <circle cx="93" cy="44" r="39" fill="#efadbc" opacity=".18"/>
    <g stroke="#895249" strokeLinecap="round" fill="none">
      <path d="M9 88Q44 74 66 54T114 37Q141 30 158 8" strokeWidth="3"/>
      <path d="M36 76Q50 49 44 33m6 20q0-20 24-33m-2 32q21-4 22-37m12 24q18 2 26 13m-8-19q1-10 10-22M65 56Q97 61 104 73" strokeWidth="1.5"/>
    </g>
    <path fill="#649386" d="M37 75Q15 73 12 60q20-2 25 15M48 53Q26 51 27 39q17-1 21 14M69 52Q57 36 67 26q12 12 2 26M115 35Q103 20 119 13q6 12-4 22M89 61q13 1 15 16-13-2-15-16M136 50q13-9 22-2-10 10-22 2"/>
    {[[48,53,1,14],[68,26,.6,42],[94,42,1.25,15],[103,17,.58,29],[133,30,.83,16],[129,55,.6,0],[72,71,.78,42]].map(([x,y,s,a],i)=>
      <g key={i} transform={'translate('+x+' '+y+') scale('+s+') rotate('+a+')'}>
        {[0,72,144,216,288].map(deg=><path key={deg} d="M0 0Q-15-14-4-19L0-16 4-19Q15-14 0 0" transform={'rotate('+deg+')'} fill={i%2?'#f69fb0':'#ffd2dc'} stroke="#dd758b" strokeWidth=".8"/>)}
        <circle r="5" fill="#d06176"/>
        {[0,72,144,216,288].map(deg=><circle key={deg} cy="-5.5" r="1.6" transform={'rotate('+deg+')'} fill="#f8b24b"/>)}
      </g>)}
    <path d="M164 37q-11-4-6-10 7-1 6 10M117 81q4-11 11-6-1 6-11 6M48 17q-11-1-7-8 6 0 7 8m104 55q10 1 7 8-6 0-7-8" fill="#f598ae"/>
  </>
}

function PaperPlane() {
  return <g strokeLinecap="round" strokeLinejoin="round">
    <path d="M9 37C27 94 84 82 69 60S25 87 100 71" stroke="currentColor" strokeWidth="2" strokeDasharray="4 5" fill="none"/>
    <path d="M50 39 158 9 122 80 95 59 82 73 79 49Z" fill="#6592ef" stroke="#1c467e" strokeWidth="2"/>
    <path d="M50 39 158 9 79 49ZM86 54 158 9 122 80Z" fill="#f8fbff" stroke="#1c467e" strokeWidth="2"/>
    <path d="M86 54 82 73 95 60Z" fill="#234982"/>
    <path d="M119 65l9-18m-65-7 15 4" fill="none" stroke="#85b6f2" strokeWidth="3"/>
    <path d="M36 10l3 8 9 2-8 3-2 10-4-9-9-2 8-4zm120 46 2 6 7 2-6 2-1 7-3-6-6-2 6-2z" fill="#ffcf59" stroke="#bb8125" strokeWidth="1.4"/>
  </g>
}

function RecordPlayer() {
  return <>
    <rect x="25" y="9" width="130" height="78" rx="9" fill="#362932"/>
    <rect x="25" y="5" width="130" height="77" rx="9" fill="#e55b34" stroke="#4f2c28" strokeWidth="2"/>
    <path d="M26 48h128v16H26z" fill="#ffc754"/><path d="M26 54h128v5H26z" fill="#ffebbb"/>
    <circle cx="76" cy="44" r="35" fill="#201f2b"/>
    {[33,30,28,26,23,21,19].map(r=><circle key={r} cx="76" cy="44" r={r} stroke="#5d4d5d" fill="none" strokeWidth=".8"/>)}
    <path d="M76 44 47 26a34 34 0 0 1 19-14zm0 0 29 18a34 34 0 0 1-19 14z" fill="#f6e7c6" opacity=".26"/>
    <circle cx="76" cy="44" r="13" fill="#efa334"/><circle cx="76" cy="44" r="9" fill="#d24a2a"/>
    <circle cx="76" cy="44" r="2.5" fill="#fff0cf"/>
    <circle cx="133" cy="20" r="8" fill="#302632"/><circle cx="133" cy="20" r="4.5" fill="#fbd3a0"/>
    <path d="M133 20v20l-18 20" stroke="#2d2632" strokeWidth="6" fill="none"/><path d="M133 19v20l-18 20" stroke="#fff6de" strokeWidth="3" fill="none"/>
    <path d="M116 54l5 5-13 13-6-6Z" fill="#342636"/>
    <circle cx="139" cy="72" r="5" fill="#fbe5b7"/><circle cx="139" cy="72" r="2" fill="#55312e"/>
  </>
}

function River() {
  return <>
    <circle cx="114" cy="25" r="15.5" fill="#d55840"/>
    <g fill="currentColor">
      <path opacity=".16" d="M5 55Q38 23 52 34L75 13 89 32 99 25 115 48 126 44 155 62Z"/>
      <path opacity=".28" d="M17 66 38 45 59 21 72 47 80 40 91 54 102 49 115 64 143 37 176 65Z"/>
      <path opacity=".49" d="M0 68 18 59 25 51 32 52 51 30 46 49 53 45 70 61 83 63 86 66ZM103 68Q131 64 142 49L148 54 166 43 180 67Z"/>
      <path d="M26 71q8-3 13-11l11-4 17 6 2 5 12 4ZM42 54v-7h-5q10-4 11-10 1 6 11 10h-5v7m-9-5v5h2v-5m3 0v5h2v-5Z" fillRule="evenodd"/>
      <path d="M11 72h82l-43 2Zm97-2h65l-22 2ZM74 83q15 2 33 0-7 6-22 3ZM114 78l26-1 2 1-15 1ZM25 79h33l-20 1Z"/>
      <path d="M94 82q1-7 4-7l1 8zm-1-7 5-3 3 3Z"/>
    </g>
    <path d="M96 77l14 12M77 30q4 0 7 3 2-4 6-4m-1-10q4 0 6 2 3-3 5-3m42 6q3 0 5 2 1-3 4-3" fill="none" stroke="currentColor" strokeWidth="1.2"/>
  </>
}

function Butterfly() {
  return <>
    {[-1,1].map(side=><g key={side} transform={'translate(90 47) scale('+side+' 1)'} strokeLinejoin="round">
      <path d="M1 4Q30-40 68-42Q77-24 44 4L22 12Z" fill="#276ad9" stroke="#7ae2ff" strokeWidth="2"/>
      <path d="M1 4Q26-36 67-41Q59-12 1 4" fill="#80eaff" opacity=".88"/>
      <path d="M2 7Q60-7 49 18Q32 53 17 35T2 7" fill="#7075e4" stroke="#a8cfff" strokeWidth="2"/>
      <path d="M1 4Q29-15 66-40Q52-11 1 4M4 8Q35 0 46 9Q27 24 4 8" fill="#d1faff" opacity=".66"/>
      <path d="M68-41Q28-32 2 4Q50-5 68-41M2 8Q57 1 43 19Q22 52 2 8" stroke="#fff" fill="none" opacity=".92" strokeWidth="1.5"/>
      <path d="M2 9 44 17 25 37ZM32-24 44-17 3 4Z" fill="#3676e9" opacity=".62"/>
      <path d="M2 3Q3-11 15-20M0 7Q30 29 49 16" fill="none" stroke="currentColor" opacity=".58" strokeWidth="1.5"/>
      <path d="M63 28l2-7 6-2-6-2-2-7-2 7-6 2 6 2z" fill="#99eeff"/>
    </g>)}
    <ellipse cx="90" cy="56" rx="3" ry="14" fill="#2759ae"/>
    <circle cx="90" cy="45" r="4" fill="#70d8ff"/>
  </>
}

const scenes = {glass:Butterfly,coast:Coast,orbit:Orbit,sakura:Sakura,grid:PaperPlane,vinyl:RecordPlayer,ink:River}

export function CardArt({theme}:{theme:CardTheme}) {
  if (theme==='classic') return <Landscape/>
  if (theme==='minimal') return null
  const Scene=scenes[theme]
  return <svg className="print-scene card-art" viewBox="0 0 180 94" aria-hidden="true"><Scene/></svg>
}
