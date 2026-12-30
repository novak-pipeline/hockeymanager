/**
 * TEXT REVIEW PAGE (Max, 2026-12-30: "i'll try to review all of them manually if possible to flag any"). Collects every written line in the
 * engine (each pool's variants, each decision scene with its answers and phone lines), fills the slots with example words and writes one
 * page that opens in a browser: by speaker, a flag and a note per line, "Save my flags" gives a file back.
 *
 *   TR_RUN=1 TR_OUT=<file.html> npx vitest run src/engine/story/textReview.harness.test.ts
 */
import { expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { DECISION_EVENTS, decisionOptions, sceneHeadline } from './decisionEvents'
import { SCENE_CALLS } from '../phone/sceneCalls'

/** Who is talking, by the file the pool lives in. */
const WHO: Array<[RegExp, string]> = [
  [/phone\/(playerCall)/, 'Phone: calls with your players'], [/phone\/(prospectCall)/, 'Phone: calls with prospects'], [/phone\/(coach)/, 'Phone: your coach'],
  [/phone\/callVoice/, 'Phone: how calls sound'], [/phone\/|tradeTexts/, 'Phone: texts'],
  [/deadlineRoom/, 'Meetings: deadline day'], [/boardRoom|boardMail/, 'Meetings: owner and board'], [/playoffRoom/, 'Meetings: playoffs'],
  [/scoutRoom|preDraft|scoutEye|scoutClues|scoutReveal|scoutSplits|scoutTrips|myGuy|draftAdvice/, 'Scouts and the draft'], [/draftGrade/, 'News: draft grades'],
  [/meetingTake|staffRoom|staffMeeting/, 'Meetings: your staff'], [/staffDeal|staffBio|adviser|retiree|retirementTalk/, 'Staff and former players'],
  [/liveStory|gameWhy|numberNight|beatPools|arcPools|storylines|soulPools|tentpoles|wire|recordChase|tradeTalk|voices/, 'News and the Feed'],
  [/numbers\//, 'Your analyst'], [/biography|hallPlaque|tradeTree|officeCopy/, 'Biographies, office and the Hall'], [/wrapped/, 'Wrapped'],
  [/inboxBeats|frontOfficeMail|consequence|moodReactions|gmVisits|rebuildPlan/, 'Inbox'],
]
const whoOf = (f: string): string => WHO.find(([re]) => re.test(f))?.[1] ?? 'Everything else'

const SLOTS: Record<string, string> = {
  name: 'Al Moss', last: 'Moss', first: 'Al', player: 'Al Moss', man: 'Al Moss', target: 'Ty Brandt', star: 'Ty Brandt', kid: 'Eli Novik', vet: 'Dale Ross', mate: 'Ty Brandt', goalie: 'Per Lindahl', captain: 'Dale Ross',
  club: 'Harbour', Club: 'Harbour', team: 'Harbour', nick: 'Harbour', clubShort: 'Harbour', teamShort: 'Harbour', opp: 'Peaks', oppNick: 'Peaks', oppShort: 'Peaks', foe: 'Peaks', rival: 'Peaks', city: 'Boston', league: 'AHL',
  age: '24', gp: '41', games: '41', g: '14', goals: '14', a: '19', pts: '33', points: '33', n: 'four', N: 'Four', score: '4-2', final: '4-2', us: '4', them: '2', ourGoals: '4', theirGoals: '2', shots: '31', saves: '29', record: '22-14-5',
  streak: 'five', rank: '8th', pos: 'center', role: 'second-line center', line: 'second line', coach: 'Karl Brink', gm: 'Jon Weir', agm: 'Sam Orr', agent: 'Lee Tan', scout: 'Finn Dahl', year: '2027', season: '2026-27', date: 'January 12',
  years: 'three', cap: '$4.2 million', aav: '$4.2 million', ask: '$4.2 million', injury: 'knee sprain', careerGp: '312', pick: 'a second-round pick', event: 'the World Juniors',
}

type Line = { who: string; group: string; id: string; text: string; when: string }

it.skipIf(!process.env.TR_RUN)('writes the review page', async () => {
  // (Vite's own; the engine's types don't include it)
  const mods = (import.meta as unknown as { glob: (p: string[]) => Record<string, () => Promise<unknown>> }).glob(['./**/*.ts', '../phone/*.ts', '../career/*.ts', '../league/*.ts'])
  const lines: Line[] = [], ids = new Set<string>()
  const add = (l: Line): void => { const k = `${l.id}|${l.text}`; if (l.text && !ids.has(k)) { ids.add(k); lines.push(l) } }
  for (const [f, load] of Object.entries(mods)) {
    if (/\.test\.|harness/.test(f)) continue
    let m: unknown
    try { m = await load() } catch { continue }
    const seen = new Set<unknown>()
    const walk = (x: unknown, d: number): void => {
      if (!x || typeof x !== 'object' || d > 6 || seen.has(x)) return
      seen.add(x)
      const v = x as { id?: unknown; text?: unknown; text2?: unknown; conditions?: Record<string, unknown> }
      if (typeof v.text === 'string' && typeof v.id === 'string') {
        const when = Object.entries(v.conditions ?? {}).map(([k, y]) => `${k} ${String(y)}`).join(', ')
        const group = v.id.replace(/[.#:-]?\w{1,3}$/, '')
        add({ who: whoOf(f), group, id: v.id, text: v.text, when })
        if (typeof v.text2 === 'string') add({ who: whoOf(f), group, id: `${v.id}/2`, text: v.text2, when })
        return
      }
      for (const y of Array.isArray(x) ? x : x instanceof Map ? x.values() : Object.values(x)) walk(y, d + 1)
    }
    walk({ ...(m as object) }, 0)
  }
  for (const ev of DECISION_EVENTS) {
    const at = (part: string, text: string): void => add({ who: 'Decisions: he comes to see you', group: ev.id, id: `${ev.id}/${part}`, text, when: part.split(':')[0]! })
    at('headline', sceneHeadline(ev)); at('scene', ev.scene)
    const call = SCENE_CALLS[ev.id]
    if (call) [call.say, ...(call.more ?? [])].forEach((s, i) => at(`phone:${i}`, s))
    for (const o of decisionOptions(ev)) { at(`answer:${o.id}`, call?.you?.[o.id] ?? o.label); at(`result:${o.id}`, o.outcome) }
  }
  expect(lines.length).toBeGreaterThan(5000)
  const order = [...new Set([...WHO.map((w) => w[1]), 'Decisions: he comes to see you', 'Everything else'])]
  lines.sort((a, b) => order.indexOf(a.who) - order.indexOf(b.who) || (a.group < b.group ? -1 : a.group > b.group ? 1 : 0))
  const json = JSON.stringify({ slots: SLOTS, lines: lines.map((l) => [l.who, l.group, l.id, l.text, l.when]) }).replace(/</g, '\\u003c')
  writeFileSync(process.env.TR_OUT ?? 'text-review.html', PAGE.replace('/*DATA*/', () => json))
  console.log(`${lines.length} lines, ${new Set(lines.map((l) => l.who)).size} speakers`)
}, 120_000)

const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Text review</title>
<style>
:root{--bg:#10151d;--ink:#e9eef5;--dim:#94a2b5;--line:#263140;--acc:#f2b33d;--bad:#ff7d6b}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
header{position:sticky;top:0;z-index:2;background:#0c1118;border-bottom:1px solid var(--line);padding:12px 24px;display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center}
h1{font-size:18px;margin:0 8px 0 0}button,select,input{font:inherit;color:inherit;background:#1a2431;border:1px solid var(--line);border-radius:6px;padding:6px 12px}
button{cursor:pointer}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--acc);outline-offset:1px}
.pri{background:var(--acc);color:#1b1303;border-color:var(--acc);font-weight:700}
#count{margin-left:auto;color:var(--dim)}main{max-width:980px;margin:0 auto;padding:16px 24px 80px}
.l{display:grid;grid-template-columns:1fr auto;gap:4px 16px;padding:9px 0;border-top:1px solid var(--line)}
.l p{margin:0;overflow-wrap:anywhere}.l small{color:var(--dim)}.l mark{background:none;color:#b9d8f5}
.l.bad{border-left:3px solid var(--bad);padding-left:12px}.l.bad .f{background:var(--bad);color:#200;border-color:var(--bad);font-weight:700}
.l input{grid-column:1/-1;width:100%}#more{display:block;margin:24px auto}
</style>
<header><h1>Text review</h1><select id="who" aria-label="Who is talking"></select>
<select id="mode" aria-label="How much"><option value="few">Quick round: 40 lines</option><option value="all">Every line</option><option value="bad">Only my flags</option></select>
<input id="q" type="search" placeholder="Find words" aria-label="Find words"><button class="pri" id="save">Save my flags</button><span id="count"></span></header>
<main id="out"></main>
<script>
const D=/*DATA*/;const K='dhm-text-review';let F={};try{F=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
const $=i=>document.getElementById(i),whos=[...new Set(D.lines.map(l=>l[0]))];let shown=150;
whos.forEach(w=>{const o=document.createElement('option');o.value=w;o.textContent=w+' ('+D.lines.filter(l=>l[0]===w).length+')';$('who').append(o)});
const key=l=>l[2]+'|'+l[3],keep=()=>{try{localStorage.setItem(K,JSON.stringify(F))}catch(e){}tally()};
function tally(){$('count').textContent=Object.keys(F).length+' flagged'}
function fill(p,t){let k=0;t.replace(/\\{([^{}]+)\\}/g,(m,s,i)=>{p.append(t.slice(k,i));const e=document.createElement('mark');e.textContent=D.slots[s]||s.replace(/^.*[.:]/,'');p.append(e);k=i+m.length;return m});p.append(t.slice(k))}
function list(){const m=$('mode').value,q=$('q').value.toLowerCase(),w=$('who').value,step=Math.max(1,D.lines.filter(l=>l[0]===w).length/40);let i=-1;
 return D.lines.filter(l=>{if(m==='bad')return F[key(l)]!==undefined;if(q)return l[3].toLowerCase().includes(q);if(l[0]!==w)return false;i++;return m==='all'||Math.floor(i/step)!==Math.floor((i-1)/step)})}
function draw(){const all=list(),out=$('out');out.textContent='';
 all.slice(0,shown).forEach(l=>{const d=document.createElement('div'),p=document.createElement('p'),b=document.createElement('button'),s=document.createElement('small');d.className='l';p.title=l[2];fill(p,l[3]);if(l[4]){s.textContent=' '+l[4];p.append(s)}
  b.className='f';const n=document.createElement('input');n.placeholder='What is wrong with it (optional)';n.setAttribute('aria-label','Note');
  const set=()=>{const on=F[key(l)]!==undefined;d.classList.toggle('bad',on);b.textContent=on?'Flagged':'Flag';b.setAttribute('aria-pressed',on);if(on){n.value=F[key(l)];d.append(n)}else n.remove()};
  b.onclick=()=>{if(F[key(l)]===undefined)F[key(l)]='';else delete F[key(l)];keep();set();if(F[key(l)]!==undefined)n.focus()};n.oninput=()=>{F[key(l)]=n.value;keep()};
  d.append(p,b);out.append(d);set()});
 if(!all.length){const p=document.createElement('p');p.textContent=$('mode').value==='bad'?'Nothing flagged yet.':'No line has those words.';out.append(p)}
 if(all.length>shown){const b=document.createElement('button');b.id='more';b.textContent='Show more ('+(all.length-shown)+' left)';b.onclick=()=>{shown+=150;const y=scrollY;draw();scrollTo(0,y)};out.append(b)}tally()}
const again=()=>{shown=150;draw();scrollTo(0,0)};$('who').onchange=()=>{$('q').value='';again()};$('mode').onchange=again;$('q').oninput=again;
$('save').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(Object.entries(F).map(([k,note])=>({line:k,note})),null,1)],{type:'application/json'}));a.download='text-flags.json';a.click()};
draw()
</script></html>`
