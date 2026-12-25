"use client";

import { useEffect, useState } from "react";
import gameManifest from "../games.json";

// games.json is the single source of truth for where each game is deployed.
// The CI workflow reads it to check out, build and assemble the games, and to
// poll them for changes; this builds the play links from the same file. Keying
// on the repository, the stable identifier, means renaming a slug moves the
// deployed path and these links together, instead of silently 404ing.
function playPath(repo: string, query = ""): string {
  const entry = gameManifest.find((game) => game.repo === repo);
  if (!entry) throw new Error(`games.json has no entry for ${repo}`);
  return `/${entry.slug}/${query}`;
}
const SUDOKU = "THRD-GH/SodukuCombined";
const KILLER = "THRD-GH/KillerSoduku";
const SOLDUKU = "THRD-GH/Solduku";
const KAKURO = "THRD-GH/Kakuro";

// Real puzzles, lifted from the games' own generators rather than drawn by
// hand: S4-128, XJ5-27 and K6-104 are the ids shown on the cards, and each was
// re-verified here (unique solution; cages tiling the grid with no single-cell
// cage; Solduku's dealt digits conflict-free).
const classicGivens=[0,0,0,0,0,0,0,0,3,0,0,9,0,6,8,0,2,0,8,0,0,0,0,5,0,0,0,0,4,0,0,0,1,0,0,7,0,5,0,0,4,0,0,9,0,0,0,2,3,0,0,0,6,0,0,0,0,5,0,0,0,0,4,0,0,4,9,0,0,2,0,8,0,0,3,0,0,0,1,0,0];
const variantGivens=[8,7,0,0,0,1,0,0,0,0,1,0,0,0,6,0,0,0,0,6,0,3,0,0,0,0,0,4,0,0,0,0,0,0,9,0,0,0,6,0,0,0,1,0,0,0,9,0,0,0,0,0,0,4,0,0,0,0,0,7,0,4,0,0,0,0,0,0,0,0,0,0,0,0,0,4,0,0,0,8,2];
// Irregular nine-cell jigsaw regions replacing the 3x3 boxes, and a colouring
// where no two touching regions share a shade.
const jigsawRegions=[0,0,0,1,1,1,2,2,2,0,0,0,1,1,1,2,2,2,3,0,0,0,1,1,1,2,2,3,3,4,4,4,5,5,2,5,3,3,3,4,4,4,5,5,5,3,6,3,3,4,4,4,5,5,6,6,7,7,7,8,8,8,5,6,6,6,7,7,7,8,8,8,6,6,6,7,7,7,8,8,8];
const jigsawColour=[0,1,0,1,2,3,0,3,0];
const killerCage=[11,21,21,2,2,18,18,18,4,11,11,21,2,2,2,25,18,4,20,20,5,1,1,2,25,19,4,6,6,5,5,1,23,25,19,4,6,9,12,12,17,23,15,15,4,6,9,12,12,17,23,7,7,4,8,8,12,0,0,10,10,7,16,22,8,14,14,14,10,24,24,16,22,22,13,13,3,3,3,3,3];
const killerSum=[17,14,0,30,0,19,0,0,26,0,0,0,0,0,0,17,0,0,7,0,14,14,0,0,0,12,0,21,0,0,0,0,17,0,0,0,0,15,20,0,11,0,9,0,0,0,0,0,0,0,0,14,0,0,16,0,0,9,0,9,0,0,17,12,0,17,0,0,0,13,0,0,0,0,14,0,21,0,0,0,0];
// Two cages filled in, as a player part way through would leave them: 4+8=12
// and 1+5+3=9. Killer has no givens, so every digit on a board is someone’s
// working.
const killerGiven=["","","","","","","","","","","","","","","","","","","","","","","","","","4","","","","","","","","","8","","","","","","","","","","","","","","","","","","","","","","","","","1","5","","","","","","","","3","","","","","","","","","","","",""];
const soldukuGivens=[0,6,5,0,0,0,0,8,3,0,0,0,0,0,0,0,0,4,0,0,0,0,0,8,0,9,0,2,0,8,0,0,0,0,0,0,5,0,0,2,0,0,7,0,0,0,1,0,0,4,0,0,0,0,1,0,7,0,0,9,8,0,0,4,8,0,5,0,3,1,0,0,0,0,0,0,0,6,0,0,0];
// KAM4-1, a medium 12x12 at the fourth belt, straight from Kakuro's generator:
// "#" is a plain black square, "across,down" a clue cell carrying one or both
// totals, "" an empty answer cell and a digit one already written in. The 10
// across is filled in as a player would have it, the rest left to solve.
const kakuroBoard=["#",",12",",34","#","#",",13",",7",",20",",7","#",",10",",26","14,","","","#","15,10","","","","","4,4","","","11,","","","37,3","","","","","","","","","#","19,","","","","8,","","","10,26","1","3","6","#","7,15","","",",13",",16","14,","","","10,3","","","13,","","","9,12","","","#","3,5","","",",35",",5","22,","","","","","","17,","","","","","","#",",28","11,19","","",",20","10,","","","13,4","","","16,","","","8,4","","",",13","#","6,12","","","#","17,","","","","3,3","","","9,11","","","",",13","41,","","","","","","","","","16,","","","6,","","","22,","","","","","#","12,","",""];

// The sudoku family: four ways to play the same underlying game, so they share
// one grid and one filter row.
const sudokuGames = [
  { id:"classic", url:playPath(SUDOKU,"?v=S"), eyebrow:"The original", title:"Classic Sudoku", description:"Rows, columns and 3×3 boxes. The hints name the technique that cracks the next cell.", meta:"Classic play · White belt through to 1st Dan", accent:"classic" },
  { id:"variants", url:playPath(SUDOKU,"?v=XJ"), eyebrow:"Five extra rules", title:"Sudoku Variants", description:"Mix X, Jigsaw, Hyper, Percent and Colour in any combination. Every puzzle is generated on the spot and checked for a single solution.", meta:"32 combinations · White belt through to 1st Dan", accent:"coral" },
  { id:"killer", url:playPath(KILLER), eyebrow:"Cage arithmetic", title:"Killer Sudoku", description:"Dashed cages and their sums, and no digits to start you off. Work the short cages first, until the 45 rule opens a box.", meta:"8,200 puzzles · White belt through to 1st Dan", accent:"blue" },
  { id:"solduku", url:playPath(SOLDUKU), eyebrow:"Played from a deck", title:"Solduku", description:"Deal number cards into a real Sudoku grid. Park awkward cards, spend wild jokers and chase suit flushes for bonus points.", meta:"Shareable deals · White belt through to 1st Dan", accent:"gold" },
];

// The collection's other strand: number games that are not sudoku variants, so
// they do not belong in a grid whose whole job is choosing between variations
// of one game. They get their own section, and more will join Kakuro there.
const otherGames = [
  { id:"kakuro", url:playPath(KAKURO), eyebrow:"Cross sums", title:"Kakuro", description:"Runs of digits and the totals they add up to, with no repeats inside a run. The combination table lists which digits can make each total.", meta:"Four board sizes · White belt through to 1st Dan", accent:"green" },
];

// Every game, for the hero stack, the counts and the footer.
const games = [...sudokuGames, ...otherGames];

// A game keeps its number wherever it is shown. Taken from the collection
// rather than from the position in a list that filtering can shorten, which
// used to renumber Killer as 01 the moment you filtered to it.
const numberOf=(game:(typeof games)[number])=>String(games.indexOf(game)+1).padStart(2,"0");

// Which sides of cell i sit on the boundary of its group, so a region or cage
// is outlined once around the whole shape rather than drawn per cell.
function edges(group:number[],i:number):string{
  const r=Math.floor(i/9),c=i%9,out:string[]=[];
  if(r===0||group[i-9]!==group[i])out.push("et");
  if(c===8||group[i+1]!==group[i])out.push("er");
  if(r===8||group[i+9]!==group[i])out.push("eb");
  if(c===0||group[i-1]!==group[i])out.push("el");
  return out.join(" ");
}
// Both main diagonals: i%10 walks the leading one, i%8 the anti-diagonal
// (excluding the two corners, which belong to the leading one).
const onDiagonal=(i:number)=>i%10===0||(i%8===0&&i!==0&&i!==80);


// A clue cell carries the across total above the diagonal and the down
// total below it, which is the one detail that says kakuro at a glance.
function KakuroCell({value}:{value:string}){
  if(value==="#") return <i className="blk"/>;
  if(value.includes(",")){const [across,down]=value.split(",");return <i className="blk clued">{across&&<b>{across}</b>}{down&&<em>{down}</em>}</i>}
  return <i className={value?"given":""}>{value}</i>;
}
function PlayingCard({rank,suit,className=""}:{rank:string;suit:string;className?:string}){
  const pipPositions:Record<string,number[]>={"2":[1,7],"3":[1,4,7],"4":[0,2,6,8],"5":[0,2,4,6,8]};
  return <i className={className}><span className="card-index"><b>{rank}</b><em>{suit}</em></span><span className="pip-field">{Array.from({length:9},(_,i)=><em key={i}>{pipPositions[rank]?.includes(i)?suit:""}</em>)}</span><span className="card-index card-index-bottom"><b>{rank}</b><em>{suit}</em></span></i>
}
function GamePreview({game,compact=false}:{game:(typeof games)[number];compact?:boolean}){
  if(game.id==="killer") return <div className={`real-preview ${compact?"compact":""}`} aria-hidden="true"><div className="preview-label"><span>K6-104</span><b>★★★★★☆</b></div><div className="real-board killer-real">{killerCage.map((_,i)=><i key={i} className={`${edges(killerCage,i)}${killerGiven[i]?" given":""}`} data-sum={killerSum[i]||""}>{killerGiven[i]}</i>)}</div><div className="preview-bottom"><span>Undo</span><span>Hint</span><span>Sum</span></div></div>;
  if(game.id==="solduku") {const cardsOnDisplay=5;const cardsInDrawPile=Math.max(0,soldukuGivens.filter(n=>!n).length-cardsOnDisplay);return <div className={`real-preview ${compact?"compact":""}`} aria-hidden="true"><div className="preview-label"><span>DEAL 3-18</span><b>1,240 PTS</b></div><div className="solduku-scene"><div className="real-board solduku-real">{soldukuGivens.map((n,i)=><i key={i} className={n?"given":""}>{n||""}</i>)}</div><div className="freecell"><PlayingCard rank="3" suit="♣" className="club"/></div><div className="drawpile"><b>{cardsInDrawPile}</b></div><div className="real-hand"><PlayingCard rank="2" suit="♠" className="spade"/><PlayingCard rank="4" suit="♥" className="heart"/><PlayingCard rank="5" suit="♦" className="diamond"/><i className="joker"><span className="joker-index">JOKER</span><img src="joker-jester.png" alt=""/><span className="joker-ribbon">WILD</span><span className="joker-index joker-index-bottom">JOKER</span></i></div></div></div>}
  if(game.id==="kakuro") return <div className={`real-preview ${compact?"compact":""}`} aria-hidden="true"><div className="preview-label"><span>KAM4-1</span><b>★★★★☆☆</b></div><div className="real-board kakuro-real">{kakuroBoard.map((value,i)=><KakuroCell key={i} value={value}/>)}</div><div className="preview-bottom"><span>Table</span><span>Hint</span><span>Marks</span></div></div>;
  if(game.id==="classic") return <div className={`real-preview ${compact?"compact":""}`} aria-hidden="true"><div className="preview-label"><span>S4-128</span><b>★★★★☆☆</b></div><div className="real-board classic-real">{classicGivens.map((n,i)=><i key={i} className={n?"given":""}>{n||""}</i>)}</div><div className="preview-bottom"><span>Classic 9×9</span><span>Hints</span><span>Notes</span></div></div>;
  return <div className={`real-preview ${compact?"compact":""}`} aria-hidden="true"><div className="preview-label"><span>XJ5-27</span><b>X · Jigsaw</b></div><div className="real-board variant-real">{variantGivens.map((n,i)=><i key={i} className={`rg-${jigsawColour[jigsawRegions[i]]} ${edges(jigsawRegions,i)}${onDiagonal(i)?" diag":""}${n?" given":""}`}>{n||""}</i>)}</div><div className="preview-bottom"><span>X diagonals</span><span>Jigsaw</span><span>Unique</span></div></div>;
}

function MiniBoard({game}:{game:(typeof games)[number]}){return <GamePreview game={game} compact/>}
const beltRanks=[
  {rank:"5th Kyū",colour:"White belt",note:"Foundations"},
  {rank:"4th Kyū",colour:"Yellow belt",note:"Developing"},
  {rank:"3rd Kyū",colour:"Green belt",note:"Confident"},
  {rank:"2nd Kyū",colour:"Blue belt",note:"Advanced"},
  {rank:"1st Kyū",colour:"Brown belt",note:"Expert"},
  {rank:"1st Dan",colour:"Black belt",note:"Dan challenge"},
];
function LevelGuideLink(){return <a className="level-guide-link" href="#levels"><span><b>View level guide</b><small>White belt through to 1st Dan</small></span><em aria-hidden="true">↓</em></a>}

// There are no adverts yet, so the two spaces for them stay off the page: a
// visitor should not see an empty box. Set this to true to see where they go.
const SHOW_AD_SPACES=false;
function AdPlaceholder({format,className=""}:{format:string;className?:string}){
  return <aside className={`ad-placeholder ${className}`} aria-label={`Advertisement placeholder, ${format}`}>
    <div className="ad-copy"><span>Advertisement</span><b>Your message here</b><small>{format} placeholder</small></div>
    <button aria-label="Example advertisement button">Learn more</button>
  </aside>;
}

export default function Home() {
  const [active,setActive]=useState("all");
  const visible=sudokuGames.filter(game=>active==="all"||game.id===active);
  // Its own state, so filtering one section leaves the other as it was.
  const [activeOther,setActiveOther]=useState("all");
  const visibleOther=otherGames.filter(game=>activeOther==="all"||game.id===activeOther);
  // Keeps the page on the device, so that it opens without a connection as the games do.
  // Only the published page has the worker: scripts/build-pages.mjs writes it.
  useEffect(()=>{if(process.env.NODE_ENV==="production")navigator.serviceWorker?.register("./sw.js").catch(()=>{})},[]);
  return <main>
    <header className="site-header" id="top">
      <a className="wordmark" href="#top" aria-label="DanDoku home"><span className="word-dan">Dan</span><span className="word-doku">Doku</span></a>
      <nav aria-label="Main navigation"><a href="#games">Sudoku</a><a href="#other">Other games</a><a href="#levels">Level guide</a><a href="#about">About</a></nav>
      <a className="header-cta" href="#games">Choose a game</a>
    </header>

    <section className="hero">
      <div className="hero-copy">
        <p className="hero-label">Sudoku and other number games</p>
        <h1>Sudoku,<br/><span>however you like&nbsp;it.</span></h1>
        <p className="intro">Five games on one difficulty ladder. Start at any belt, no account needed.</p>
        <div className="hero-actions"><a className="primary" href="#games">Browse the games <span>↓</span></a><span className="offline-note"><b>●</b> Plays offline</span></div>
      </div>
      <div className="game-stack" aria-label="Preview of the five games">
        {games.map(game=>{const solo=otherGames.some(other=>other.id===game.id);return <a key={game.id} className={`stack-card stack-${game.id}`} href={solo?`#game-${game.id}`:"#games"} onClick={()=>setActive(solo?"all":game.id)} aria-label={solo?`Jump to ${game.title}`:`Show ${game.title} in the collection`}><span>{numberOf(game)}</span><b>{game.id==="variants"?"Variants":game.id==="killer"?"Killer":game.title.replace(" Sudoku","")}</b><GamePreview game={game}/></a>})}
      </div>
    </section>

    <section className="quick-strip" aria-label="Collection summary"><span><b>{games.length}</b> ways to play</span><span><b>{beltRanks.length}</b> ranks · White belt through to 1st Dan</span><span><b>✓</b> free to play</span></section>

    {SHOW_AD_SPACES&&<div className="ad-wrap ad-leaderboard"><AdPlaceholder format="970 × 90"/></div>}

    <section className="collection" id="games">
      <div className="section-heading"><div><p className="kicker">The collection</p><h2>Pick your puzzle</h2></div><p>Every game plays offline and keeps your place. Each one runs from white belt to 1st Dan.</p></div>
      <div className="filters" aria-label="Filter games"><button className={active==="all"?"active":""} aria-pressed={active==="all"} onClick={()=>setActive("all")}>All Sudoku</button>{sudokuGames.map(game=><button key={game.id} className={active===game.id?"active":""} aria-pressed={active===game.id} onClick={()=>setActive(game.id)}>{game.title}</button>)}<a className="filter-jump" href="#other">Other number games <span aria-hidden="true">↓</span></a></div>
      <div className="game-grid">{visible.map(game=><article className={`game-card ${game.accent}`} id={`game-${game.id}`} key={game.id}><div className="card-number">{numberOf(game)}</div><MiniBoard game={game}/><div className="card-copy"><p className="eyebrow">{game.eyebrow}</p><h3>{game.title}</h3><p>{game.description}</p><LevelGuideLink/><div className="card-foot"><span>{game.meta}</span><a className="play-now" href={game.url} aria-label={`Play ${game.title}`}>Play now <b>↗</b></a></div></div></article>)}</div>
      {SHOW_AD_SPACES&&<div className="ad-wrap ad-native"><AdPlaceholder format="Responsive native banner"/></div>}
    </section>

    <section className="other-games" id="other">
      <div className="section-heading"><div><p className="kicker">Other number games</p><h2>More to solve.</h2></div><p>Puzzles with their own rules, graded on the same six belts.</p></div>
      <div className="filters" aria-label="Filter other number games"><button className={activeOther==="all"?"active":""} aria-pressed={activeOther==="all"} onClick={()=>setActiveOther("all")}>All</button>{otherGames.map(game=><button key={game.id} className={activeOther===game.id?"active":""} aria-pressed={activeOther===game.id} onClick={()=>setActiveOther(game.id)}>{game.title}</button>)}</div>
      {visibleOther.map(game=><article className={`feature-card ${game.accent}`} id={`game-${game.id}`} key={game.id}>
        <div className="card-number">{numberOf(game)}</div>
        <MiniBoard game={game}/>
        <div className="card-copy">
          <p className="eyebrow">{game.eyebrow}</p>
          <h3>{game.title}</h3>
          <p>{game.description}</p>
          <LevelGuideLink/>
          <div className="card-foot"><span>{game.meta}</span><a className="play-now" href={game.url} aria-label={`Play ${game.title}`}>Play now <b>↗</b></a></div>
        </div>
      </article>)}
    </section>

    <section className="levels" id="levels">
      <div className="levels-heading"><div><p className="kicker">The level system</p><h2>White belt through<br/>to 1st Dan.</h2></div><p>Every game has the same six-step difficulty ladder. The guide keeps the Kyū rank names so you can see exactly where each belt sits. Move up whenever you like.</p></div>
      <div className="level-grid">{beltRanks.map((belt,index)=><article className="level-rank" key={belt.rank}><i className={`level-colour belt-${index}`} aria-hidden="true"/><span>{belt.colour}</span><b>{belt.rank}</b><small>{belt.note}</small></article>)}</div>
      <a className="levels-play-link" href="#games">Choose a game <span>↑</span></a>
    </section>

    <section className="about" id="about"><div><p className="kicker">In every game</p><h2>Find your level.<br/>Earn your Dan.</h2></div><div className="about-list"><p><b>Six belts</b><span>The same ladder in every game, from white belt to 1st Dan.</span></p><p><b>Hints that explain</b><span>Each one names the technique and shows the reasoning.</span></p><p><b>Progress saved</b><span>Stop half way and carry on later, on the same device.</span></p></div></section>
    <footer>
      <div className="footer-main"><a className="wordmark" href="#top" aria-label="DanDoku home"><span className="word-dan">Dan</span><span className="word-doku">Doku</span></a><p>Classic · Variants · Killer Sudoku · Solduku · Kakuro</p><span suppressHydrationWarning>© {new Date().getFullYear()}</span></div>
      <p className="privacy-note"><b>No tracking.</b> DanDoku does not collect personal data, run analytics or use tracking cookies. Your game progress stays on your device.</p>
    </footer>
  </main>;
}
