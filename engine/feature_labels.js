/*
 * feature_labels.js — siting the NAME of a linear feature: the river, the main
 * road, the railway, the canal.
 *
 * CONTRACT. `featureLabels({...})` returns one function, `drawFeatureLabel(f)`.
 * It draws at most one <text> per feature and otherwise refuses, out loud.
 * Extracted from gen_internal.js on 2026-08-27 (OA-129 Phase 3), where
 * extraction 7 had deliberately left it behind: the geometry and the ink went to
 * linear_features.js and this did not, because siting a name reaches into four
 * subsystems the line knows nothing about — the coreBox, the Services panel
 * edge, the footer plate and the auto-label solver.
 *
 * WHICH IS ALSO WHY IT IS BUILT LATE. `AUTOPOS` and `isAuto` do not exist until
 * 900 lines below where the features are drawn, so this factory is called after
 * them rather than beside `linearFeatures()`. A dependency that points FORWARDS
 * is a sign the boundary is in the wrong place; moving the call is the fix, not
 * engineering round it.
 *
 * FOUR GUARDS, AND THE FOURTH IS A DIFFERENT QUESTION FROM THE OTHER THREE. A
 * feature label is placed by hand and has no collision logic of its own, and it
 * is drawn OUTSIDE the map's clip group — so it can land in the town-centre box,
 * in the Services panel, or under the footer plate, and in each case it is
 * painted and then covered. Those three ask whether it can be READ. Wisbech
 * shipped for months with "River Nene" struck across "46 Wisbech - March", and
 * six sheets carried a name at y=196 against a footer plate starting at 195.16.
 *
 * The fourth asks whether it MEANS anything: is the label anywhere near the thing
 * it names? Seven were stranded across the board on 2026-08-16 — Beaconsfield's
 * "A355" 106mm from the A355 on a 190mm frame; Ramsey's "River Nene (Old
 * Course)" 82mm from the river on the very sheet whose write-up records the
 * label as having been moved "onto the river it names". It was moved out of the
 * corner; nothing checked where it landed. A guard on one edge wants all the
 * edges enumerated, and a guard on legibility wants the question about meaning
 * asked beside it.
 *
 * That fourth is a WARNING, not a refusal — the label is legible and the remedy
 * is a judgement about where the feature reads best. 25mm matches
 * quality_metrics.js's featureLabelMaxMm, so the build and the gate agree.
 */
'use strict';

// A ROAD IS NAMED WITH A ROAD SIGN (2026-12-02): its number, bold and black, in a
// white box with a black edge — the plate every British reader knows from a
// non-primary A-road sign. It was the river's blue italic, which the town drafter
// wrote into every feature it drafted, so "A329" read as a stream. The sign is the
// default for type "road"; labelStyle:"text" on a feature asks for plain text back.
const SIGN = { size: 3.0, padX: 0.8, padY: 0.6, edge: 0.3, fill: '#ffffff', ink: '#111111', stroke: '#222222' };
const isSign = f => !!f && (f.labelStyle || (f.type === 'road' ? 'sign' : 'text')) === 'sign';
// Width, height, and the baseline's drop below the box's centre, for one name.
function signGeom(txt, FONT){
  const tw = FONT.textWidth(String(txt), SIGN.size, true), cap = SIGN.size * FONT.CAP_HEIGHT;
  return { w: tw + 2 * SIGN.padX, h: cap + 2 * SIGN.padY, base: cap / 2 };
}
// The sign centred on (cx,cy). esc() is the caller's, so the text is escaped once.
function signSvg(cx, cy, txt, FONT, esc){
  const g = signGeom(txt, FONT);
  return `<rect x="${(cx - g.w / 2).toFixed(2)}" y="${(cy - g.h / 2).toFixed(2)}" width="${g.w.toFixed(2)}" height="${g.h.toFixed(2)}" rx="0.3" fill="${SIGN.fill}" stroke="${SIGN.stroke}" stroke-width="${SIGN.edge}"/>`
    + `<text x="${cx.toFixed(2)}" y="${(cy + g.base).toFixed(2)}" font-family="Arial" font-weight="bold" font-size="${SIGN.size}" text-anchor="middle" fill="${SIGN.ink}">${esc(String(txt))}</text>`;
}

// DARK, measured 2026-08-27 (tools/branch-coverage.feature_labels.js): EVERY FAULT
// PATH OF ALL FOUR GUARDS below is taken by no committed map — the three that
// refuse to draw and the fourth that warns and draws anyway. That is the guards
// WORKING: each was written after a shipped sheet went wrong and the boards were
// then fixed, and a fixed board trips nothing. It also means no byte gate
// certifies any of them — delete a guard and all 20 maps stay byte-identical,
// right up until the next town sites a label badly. test/feature_labels.test.js
// is what stands behind them.
function featureLabels({ out, esc, refuse, warn, featOv, featSegs, isAuto, autoPos,
                         inCore, MX0, MY0, MX1, MY1, FOOTER_SAFE, FOOTER_PLATE_TOP, FONT }){
  function drawFeatureLabel(f){
    const ov=featOv(f), lov=ov.label||{};
    if(ov.hide || lov.hide || !f.labelPos) return;
    // labelPos:"auto" — the position was solved and reserved in the reserve pass, so
    // just draw it. A feature whose auto search found nowhere has no entry and is
    // skipped: it already said so on stderr, and a name printed on top of the map
    // because nothing fitted is worse than the name being absent.
    if(isAuto(f)){
      const got = autoPos[f.key];
      if(!got) return;
      const txt = lov.text!=null?lov.text:f.label;
      if(isSign(f)){ out(signSvg(got.cx, got.cy, txt, FONT, esc)); return; }
      const it = f.labelItalic!==false, sz = f.labelSize||4;
      out(`<text x="${got.x.toFixed(2)}" y="${got.y.toFixed(2)}" font-family="Arial" ${it?'font-style="italic" ':''}font-size="${sz}" text-anchor="middle" fill="${f.labelColor||'#7fb0d8'}">${esc(txt)}</text>`);
      return;
    }
    let x=f.labelPos.x, y=f.labelPos.y;
    x+=(ov.move&&ov.move.dx)||0; y+=(ov.move&&ov.move.dy)||0;               // follow the feature nudge
    if(lov.pos){ x=lov.pos.x; y=lov.pos.y; } else if(lov.offset){ x+=lov.offset.dx; y+=lov.offset.dy; }
    const text=lov.text!=null?lov.text:f.label;
    // coreBox: a feature label is placed by hand (labelPos) and has no collision
    // logic of its own, so one sited on the town centre would print INSIDE the
    // box. Drop it and say so — the fix is to move labelPos, not to hide the river.
    if(inCore([x,y])){
      warn('coreBox: feature label "'+text+'" sits inside the town-centre box and was not '
        +'drawn — move its labelPos (routes.json features[] / overrides internal.features).');
      return;
    }
    // Same trap on the other side of the sheet, and it had actually happened: a
    // feature label is drawn OUTSIDE the map's clip group, so a labelPos right of
    // the frame lands in the Services panel and prints through the route list.
    // Wisbech shipped for months with "River Nene" struck across "46 Wisbech –
    // March" and "A47" adrift in the blank space under the Key. Neither the panel
    // metric (which counts point labels) nor the byte gate can see it, so refuse
    // to draw it and say why — as with coreBox, the fix is the labelPos.
    if(x>MX1+2){
      refuse('panel: feature label "'+text+'" sits at x='+x.toFixed(0)+', right of the map frame '
        +'(x'+MX1+') and inside the Services panel — not drawn. Move its labelPos '
        +'(routes.json features[] / overrides internal.features).');
      return;
    }
    // And the third edge, found 2026-08-15 the same way the Wisbech one was — by
    // asking why a number would not move. Six sheets were shipping a river, canal
    // or railway label sited BELOW the frame, at y=196..200 against a footer plate
    // starting at 195.16: drawn, then covered, so those features went unlabelled
    // and no-one could see why. footerSafe does not help, because a feature label
    // is drawn outside the map's clip group. Refuse it and say so, as above.
    if(FOOTER_SAFE && y>FOOTER_PLATE_TOP-1.5){
      refuse('footer: feature label "'+text+'" sits at y='+y.toFixed(0)+', under the footer plate '
        +'(top y'+FOOTER_PLATE_TOP.toFixed(1)+') where it is painted and then covered — not drawn. '
        +'Move its labelPos (routes.json features[] / overrides internal.features).');
      return;
    }
    // THE FOURTH QUESTION, and the one the three guards above never asked: is the
    // label anywhere near the thing it names? Each of those refuses a label that
    // lands somewhere it cannot be READ; none checks whether it lands somewhere it
    // means anything. Seven were stranded across the board when the sheets were
    // printed on 2026-08-16 — Beaconsfield's "A355" 106mm from the A355 on a 190mm
    // frame, High Wycombe's "Chiltern Main Line" 78mm from its railway, and Ramsey's
    // "River Nene (Old Course)" 82mm from the river on the very sheet whose write-up
    // records the label as having been moved "onto the river it names". It was moved
    // out of the corner; nothing checked where it landed. A guard on one edge wants
    // all the edges enumerated, and a guard on legibility wants the question about
    // meaning asked beside it.
    //
    // A warning, not a refusal: unlike the three above, the label is legible and
    // the remedy is a judgement about where the feature reads best. 25mm matches
    // quality_metrics.js's featureLabelMaxMm so the build and the gate agree.
    {
      // Report the REMEDY, not only the fault, and report it about the ink the READER
      // can see. The guard used to say a label named nothing and leave whoever read it
      // to find the feature by eye on a 297x210 sheet — most of why six towns still
      // carried a stranded label a day after the guard was written.
      //
      // MEASURED INSIDE THE FRAME, because a feature polyline does not stop at the map
      // edge — it is CLIPPED there. Huntingdon's Great Ouse runs on to y=277 on a sheet
      // whose frame ends at 182, so the nearest ink to its label was 28mm below the
      // bottom of the page: the unclipped measure said 29mm and looked survivable, and
      // the reader sees no river within reach of the words at all. The clipped measure
      // is the one that matches the artwork, and the suggested spot has to be a place
      // the feature is actually drawn.
      const inFrame = q => q[0]>=MX0 && q[0]<=MX1 && q[1]>=MY0 && q[1]<=MY1;
      let best = Infinity, nearest = null, anyInk = false, seen = 0;
      const mids = [];
      for(const seg of featSegs(f)){
        const vis = [];
        for(let i=0;i<seg.length-1;i++){
          const a=seg[i], b=seg[i+1], vx=b[0]-a[0], vy=b[1]-a[1], l2=vx*vx+vy*vy;
          anyInk = true;
          // Sample the segment rather than only testing its ends: a long span can cross
          // the frame without either endpoint being inside it.
          const n = Math.max(2, Math.min(64, Math.ceil(Math.hypot(vx,vy)/2)));
          for(let k=0;k<=n;k++){
            const px=a[0]+vx*k/n, py=a[1]+vy*k/n;
            if(!inFrame([px,py])) continue;
            seen++; vis.push([px,py]);
            const d = Math.hypot(px-x, py-y);
            if(d < best){ best = d; nearest = [px,py]; }
          }
        }
        if(vis.length) mids.push(vis[Math.floor(vis.length/2)]);
      }
      const at = p => '('+p[0].toFixed(0)+','+p[1].toFixed(0)+')';
      if(!anyInk)
        refuse('feature: label "'+text+'" has no geometry of its own on this sheet at all — check the features[] key against the drawn data.');
      else if(!seen)
        refuse('feature: label "'+text+'" has geometry, but none of it lands inside the map frame ('+MX0+','+MY0+' to '+MX1+','+MY1.toFixed(0)+') — '
          +'every part of it is clipped away, so the label names nothing that is drawn. Drop it from features[], or check the projection.');
      else if(best > 25)
        refuse('feature: label "'+text+'" at '+at([x,y])+' is '+best.toFixed(0)+'mm from the nearest DRAWN '+(f.key||f.type)+' ink — it names nothing where it sits. '
          +'Inside the frame the ink runs through '+mids.slice(0,4).map(at).join(' ')+(mids.length>4?' …':'')+'; nearest drawn point '+at(nearest)+'. '
          +'Move its labelPos there (routes.json features[] / overrides internal.features).');
    }
    if(isSign(f)){
      // A hand-placed sign keeps the text's anchor convention: (x,y) is where the
      // name's start, middle or end sat on its baseline, so an existing labelPos
      // still lands the number where it was put.
      const g = signGeom(text, FONT), a = lov.anchor||'start';
      const cx = a==='middle' ? x : a==='end' ? x - g.w/2 + SIGN.padX : x + g.w/2 - SIGN.padX;
      out(signSvg(cx, y - g.base, text, FONT, esc));
      return;
    }
    const italic=f.labelItalic!==false, size=f.labelSize||4, anchor=lov.anchor||null;
    out(`<text x="${x}" y="${y}" font-family="Arial" ${italic?'font-style="italic" ':''}font-size="${size}"${anchor?` text-anchor="${anchor}"`:''} fill="${f.labelColor||'#7fb0d8'}">${esc(text)}</text>`);
  }
  return drawFeatureLabel;
}

/*
 * autoFeatureSiting — labelPos:"auto". Moved here from gen_internal.js on 2026-12-02,
 * where it pushed the generator past its line ceiling, and where it never belonged:
 * this file's header already says siting a feature's name is its job. The three ink
 * stamps stay in the generator because they read the SVG built so far; they arrive
 * as functions so each is still stamped once, lazily, on first use.
 */
function autoFeatureSiting({ featSegs, featStyle, FONT, LAB, inCore, overlaps,
                             autoInk, autoInkBut, autoRouteInk, MX0, MY0, MX1, MY1 }){
  function autoFeatureLabel(f, txt, sz){
    // Anchors of every point label still waiting to be placed (v1 has no queue, so the
    // crowding term simply falls away and the other three preferences decide).
    const QANCH = (LAB && LAB.items ? LAB.items : []).filter(it=>it.at).map(it=>it.at);
    const SAMPLE = 1.0;                     // mm between candidate anchors along the ink
    const inFrame = q => q[0]>=MX0 && q[0]<=MX1 && q[1]>=MY0 && q[1]<=MY1;
    // Resample every segment and cut it into maximal runs that stay inside the frame.
    const runs = [];
    for(const seg of featSegs(f)){
      let cur = [];
      for(let i=0;i<seg.length-1;i++){
        const a=seg[i], b=seg[i+1], vx=b[0]-a[0], vy=b[1]-a[1], L=Math.hypot(vx,vy);
        const n = Math.max(1, Math.ceil(L/SAMPLE));
        for(let k=0;k<n;k++){
          const q=[a[0]+vx*k/n, a[1]+vy*k/n];
          if(inFrame(q)) cur.push(q); else { if(cur.length>1) runs.push(cur); cur=[]; }
        }
      }
      if(cur.length>1) runs.push(cur);
    }
    if(!runs.length) return null;
    const runLen = r => { let L=0; for(let i=1;i<r.length;i++) L+=Math.hypot(r[i][0]-r[i-1][0], r[i][1]-r[i-1][1]); return L; };
    const longest = rs => rs.reduce((a,b)=> runLen(b)>runLen(a) ? b : a);
    // NAME THE INK THE READER CAN SEE (2026-12-02). The longest run of the feature's
    // GEOMETRY can lie wholly under a bus route — Wokingham's A321 runs south under
    // route 121 — and the name then sat by a stretch with no road showing, 80mm from
    // the amber that did. So cut the runs wherever route ink covers the feature and
    // try the longest stretch left in view first; the whole geometry is the fallback.
    const RI = autoRouteInk();
    const seen = [];
    for(const r of runs){
      let cur = [];
      for(const q of r){
        if(RI.any([q[0]-0.3, q[1]-0.3, q[0]+0.3, q[1]+0.3])){ if(cur.length>1) seen.push(cur); cur=[]; }
        else cur.push(q);
      }
      if(cur.length>1) seen.push(cur);
    }
    const order = seen.length ? [longest(seen), longest(runs)] : [longest(runs)];
    for(const run of order){ const got = siteAlong(f, txt, sz, run, QANCH); if(got) return got; }
    return null;
  }
  function siteAlong(f, txt, sz, run, QANCH){
    const SAMPLE = 1.0;
    const sign = isSign(f), sg = sign ? signGeom(txt, FONT) : null;
    const w = sign ? sg.w : FONT.textWidth(txt, sz, false), mid = (run.length-1)/2;
    // Clear of the feature's OWN stroke, not of an arbitrary 2.4mm: a river band is
    // 3mm of ink and the first cut put the name's x-height straight through it, so
    // "River Nene (Old Course)" read with a stripe across the middle word.
    const fw = ((featStyle(f)||{}).width||1);
    const CLR = sign ? fw/2 + sg.h/2 + 0.4 : fw/2 + sz*0.45 + 0.6;
    // A sign tries the road itself first — rung -1, distance 0 — on an occupancy
    // that leaves out the road's own casing; failing that, it steps off like a name.
    const ink = sign ? autoInkBut((featStyle(f)||{}).stroke) : autoInk();
    let best = null;
    for(let i=0;i<run.length;i++){
      const a = run[Math.max(0,i-2)], b = run[Math.min(run.length-1,i+2)];
      const dx=b[0]-a[0], dy=b[1]-a[1], L=Math.hypot(dx,dy) || 1;
      const nx=-dy/L, ny=dx/L;                              // unit normal to the ink
      const vert = Math.abs(dy/L);                          // 0 = across the page, 1 = up it
      // Eight rungs, not four. The ladder has to be able to step a name right off a
      // WIDE dark feature: a chequer railway is 2.6mm of casing under a 3mm label box,
      // so the first few rungs are still on it and the ink test rejects them all —
      // Beaconsfield's "Chiltern Main Line" simply vanished with a short ladder.
      for(let oi=(sign?-1:0); oi<8; oi++){
        const d = oi<0 ? 0 : CLR + oi*1.6;
        for(const side of (oi<0 ? [1] : [-1, 1])){
          const px = run[i][0] + nx*d*side, py = run[i][1] + ny*d*side;
          const cx = px, cy = sign ? py : py + sz*0.35;
          const box = sign ? [px-w/2-0.4, py-sg.h/2-0.4, px+w/2+0.4, py+sg.h/2+0.4]
                           : [cx-w/2-0.5, cy-sz*FONT.CAP_HEIGHT-0.5, cx+w/2+0.5, cy+sz*FONT.DESCENDER+0.5];
          if(box[0]<MX0+1 || box[2]>MX1-1 || box[1]<MY0+1 || box[3]>MY1-1) continue;
          if(inCore([cx,cy]) || inCore([box[0],box[1]]) || inCore([box[2],box[3]])) continue;
          if(overlaps(box)) continue;
          const cov = ink.ink.cover(box);
          if(cov > 0) continue;
          // Fourth preference, and the one the first cut lacked: keep OUT OF THE WAY of
          // the point labels that have not been solved yet. This box is reserved, so
          // wherever it lands a stop or POI name loses its first choice — Huntingdon
          // dropped "Child and Family Centre" and two others to gain one river name.
          // The queue is right here (LAB.items are added, not yet solved), so prefer a
          // stretch of the feature with nothing waiting to be named near it.
          // Counting the anchors the box would SIT ON matters more than distance to the
          // nearest one: a stop or POI whose anchor falls inside the reserved box has lost
          // its own spot and its neighbours' fallbacks at once, which is how Beaconsfield
          // paid for two correct feature names with "Waitrose" and "St Michael's Hall".
          let sits = 0, near = Infinity;
          for(const a of QANCH){
            if(a[0]>=box[0]-3 && a[0]<=box[2]+3 && a[1]>=box[1]-3 && a[1]<=box[3]+3) sits++;
            near = Math.min(near, Math.hypot(a[0]-cx, a[1]-cy));
          }
          const crowd = sits*14 + (near===Infinity ? 0 : Math.max(0, 14-near)*0.8);
          // An upright sign reads the same on a road at any angle, so only a name pays
          // for a steep stretch.
          const score = Math.abs(i-mid)*SAMPLE*0.2 + (sign?0:vert*25) + oi*2 + crowd;
          if(!best || score < best.score) best = { x:cx, y:cy, cx:px, cy:py, anchor:'middle', box, score };
        }
      }
    }
    return best;
  }
  return autoFeatureLabel;
}

module.exports = { featureLabels, autoFeatureSiting, SIGN, isSign, signGeom, signSvg };
